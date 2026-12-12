import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

const ART = /^https:\/\/(i\.scdn\.co|[a-z0-9-]+\.sndcdn\.com|i\.ytimg\.com)\/.*/i;

export default defineConfig(({ command, mode, isPreview }) => ({
  // GitHub Pages project site. IndexedDB is shared by all paths on this origin.
  base: command === 'build' || isPreview ? '/nava/' : '/',
  server: { port: 5491, strictPort: true },
  preview: { port: 4491, strictPort: true },
  define: {
    __APP_VERSION__: JSON.stringify(
      process.env.GITHUB_SHA ? `${pkg.version}+${process.env.GITHUB_SHA.slice(0, 7)}` : pkg.version,
    ),
  },
  plugins: [
    svelte(),
    {
      // GitHub Pages cannot send headers; a meta CSP limits where the page can talk to.
      name: 'csp',
      apply: 'build',
      transformIndexHtml: (html: string) =>
        html.replace(
          '<head>',
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${[
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: https://i.scdn.co https://*.sndcdn.com https://i.ytimg.com",
            "frame-src https://w.soundcloud.com https://www.youtube-nocookie.com https://open.spotify.com https://embed.music.apple.com",
            "form-action 'none'",
            // The receiver on the NAS: its Tailscale name (iPhone, anywhere) and its QuickConnect name, which a
            // Mac on home Wi-Fi points at the NAS with one /etc/hosts line (no Tailscale there). Wildcard keeps the id out of this public repo.
            "connect-src 'self' https://itunes.apple.com https://soundcloud.com https://www.youtube.com https://open.spotify.com https://ds220plus.taild1d1f7.ts.net https://*.direct.quickconnect.to",
            "object-src 'none'",
            "base-uri 'self'",
          ].join('; ')}" />`,
        ),
    },
    ...(mode === 'test'
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            pwaAssets: { preset: 'minimal-2023', image: 'public/logo.svg' },
            manifest: {
              name: 'Nava',
              short_name: 'Nava',
              description: 'A private listening companion.',
              lang: 'en-GB',
              theme_color: '#14110f',
              background_color: '#14110f',
              display: 'standalone',
              categories: ['music', 'lifestyle'],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
              navigateFallback: 'index.html',
              runtimeCaching: [
                {
                  urlPattern: ART,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'nava-artwork',
                    expiration: { maxEntries: 2000, maxAgeSeconds: 60 * 60 * 24 * 180, purgeOnQuotaError: true },
                    cacheableResponse: { statuses: [0, 200] },
                  },
                },
              ],
            },
          }),
        ]),
  ],
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
  },
}));
