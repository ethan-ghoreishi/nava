<script lang="ts">
  import { onMount } from 'svelte';
  import Dexie from 'dexie';
  import { route, section } from './lib/router.svelte';
  import { toast, errorText, ui } from './lib/ui.svelte';
  import { store } from './lib/store.svelte';
  import { syncNow } from './lib/actions';
  import Player from './components/Player.svelte';
  import Toast from './components/Toast.svelte';
  import Now from './routes/Now.svelte';
  import Library from './routes/Library.svelte';
  import Settings from './routes/Settings.svelte';
  import Track from './routes/Track.svelte';
  import Describe from './routes/Describe.svelte';
  import Seed from './routes/Seed.svelte';
  import Lab from './routes/Lab.svelte';
  import Explore from './routes/Explore.svelte';

  function decode(value: string) {
    try { return decodeURIComponent(value); } catch { return ''; }
  }

  const tabs = [
    { href: '#/', path: '/', label: 'Now', icon: 'M4 12c2-5 4-5 6 0s4 5 6 0 4-5 4-5' },
    { href: '#/library', path: '/library', label: 'Library', icon: 'M5 4h3v16H5zM10 4h3v16h-3zM15 5l3-1 3 15-3 1z' },
    { href: '#/lab', path: '/lab', label: 'Lab', icon: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 14h9' },
    { href: '#/explore', path: '/explore', label: 'Explore', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15.5 8.5l-2 5-5 2 2-5z' },
  ];

  /** 'page' on the tab itself; 'true' on the tab a track page was opened from */
  const current = (p: string) => (section.tab !== p ? undefined : route.path === p ? 'page' : 'true');
  const names: Record<string, string> = { '/': 'Now', '/library': 'Library', '/settings': 'Settings', '/seed': 'Songs that made you', '/lab': 'Lab', '/explore': 'Explore' };
  $effect(() => {
    document.title = names[route.path] ? `${names[route.path]} · Nava` : 'Nava';
  });

  const pending = $derived(store.snap.receiver ? store.snap.pending : 0);
  $effect(() => {
    if (!pending) return;
    const timer = setTimeout(() => syncNow(), 300);
    return () => clearTimeout(timer);
  });

  onMount(() => {
    navigator.storage?.persist?.().catch(() => {});
    syncNow();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      store.tick();
      syncNow();
    };
    // While open, pick up what Web Scrobbler sends (now playing, new plays) without a reload.
    const tick = setInterval(() => {
      store.tick();
      if (document.visibilityState === 'visible') syncNow();
    }, 60_000);
    document.addEventListener('visibilitychange', onVisible);
    addEventListener('online', onVisible);
    // A storage failure not caught where it happened is a save that did not happen: never silent.
    const onFail = (e: PromiseRejectionEvent) => {
      if (e.reason instanceof Dexie.DexieError) toast(`Not saved: ${errorText(e.reason)}`, 'error');
    };
    addEventListener('unhandledrejection', onFail);
    return () => {
      removeEventListener('unhandledrejection', onFail);
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      removeEventListener('online', onVisible);
    };
  });
</script>

<a class="skip" href="#main" onclick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>

<header>
  <div class="inner">
    <a class="brand" href="#/" aria-label="Nava, now">
      <svg viewBox="0 0 512 512" width="28" height="28" aria-hidden="true">
        <path d="M132 236a124 124 0 0 0 248 0" fill="none" stroke="var(--accent)" stroke-width="44" stroke-linecap="round" />
        <circle cx="256" cy="148" r="30" fill="var(--warm)" />
      </svg>
      <span>Nava</span>
    </a>
    <nav class="top" aria-label="Main">
      {#each tabs as t}
        <a href={t.href} aria-current={current(t.path)}>{t.label}</a>
      {/each}
    </nav>
    <a class="btn icon ghost gear" href="#/settings" aria-label="Settings" aria-current={current('/settings')}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M19.09 10.26 L21.48 10.47 L21.48 13.53 L19.09 13.74 L18.24 15.79 L19.78 17.62 L17.62 19.78 L15.79 18.24 L13.74 19.09 L13.53 21.48 L10.47 21.48 L10.26 19.09 L8.21 18.24 L6.38 19.78 L4.22 17.62 L5.76 15.79 L4.91 13.74 L2.52 13.53 L2.52 10.47 L4.91 10.26 L5.76 8.21 L4.22 6.38 L6.38 4.22 L8.21 5.76 L10.26 4.91 L10.47 2.52 L13.53 2.52 L13.74 4.91 L15.79 5.76 L17.62 4.22 L19.78 6.38 L18.24 8.21Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6" /></svg>
    </a>
  </div>
</header>

<main id="main" tabindex="-1">
  {#if ui.storageError}
    <div class="card" role="alert">
      <p><strong>Nava can't read its data just now.</strong> {ui.storageError} Reload before making more changes.</p>
      <button class="primary" onclick={() => location.reload()}>Reload</button>
    </div>
  {/if}
  {#if route.path === '/'}
    <Now />
  {:else if route.path === '/library'}
    <Library />
  {:else if route.path === '/settings'}
    <Settings />
  {:else if route.path === '/lab'}
    <Lab />
  {:else if route.path === '/explore'}
    <Explore />
  {:else if route.path === '/seed'}
    <Seed />
  {:else if route.path.startsWith('/describe/')}
    {#key `${route.path}?${route.params}`}
      <Describe id={decode(route.path.slice(10))} params={route.params} />
    {/key}
  {:else if route.path.startsWith('/t/')}
    {#key route.path}
      <Track id={decode(route.path.slice(3))} />
    {/key}
  {:else}
    <div class="empty">That page doesn't exist. <a href="#/">Go to Now</a></div>
  {/if}
</main>

<nav class="bottom" aria-label="Main" style:--tabs={tabs.length}>
  {#each tabs as t}
    <a href={t.href} aria-current={current(t.path)}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={t.icon} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
      <span>{t.label}</span>
    </a>
  {/each}
</nav>

<Player />
<Toast />

<style>
  .skip { position: absolute; left: -9999px; }
  .skip:focus { left: 1rem; top: 1rem; z-index: 50; background: var(--surface); padding: 0.5rem 1rem; border-radius: 8px; }
  header {
    position: sticky; top: 0; z-index: 20;
    background: var(--bg);
    border-bottom: 1px solid var(--line);
    padding-top: env(safe-area-inset-top);
    padding-left: env(safe-area-inset-left);
    padding-right: env(safe-area-inset-right);
  }
  .inner { max-width: 860px; margin: 0 auto; padding: 0.6rem 1rem; display: flex; align-items: center; gap: 1.5rem; }
  .brand { display: flex; align-items: center; gap: 0.5rem; text-decoration: none; color: var(--text); font-family: var(--serif); font-size: 1.35rem; font-weight: 600; }
  .top { display: flex; gap: 0.25rem; flex: 1; }
  .top a { color: var(--muted); text-decoration: none; padding: 0.4rem 0.8rem; border-radius: 999px; }
  .top a[aria-current] { color: var(--text); background: var(--surface-2); }
  .gear { margin-left: auto; color: var(--muted); }
  .gear[aria-current] { color: var(--accent); background: var(--surface-2); }
  main {
    position: relative; max-width: 860px; margin: 0 auto; outline: none;
    padding: 1.25rem calc(1rem + env(safe-area-inset-right)) calc(var(--player-h) + 3rem) calc(1rem + env(safe-area-inset-left));
  }
  .bottom { display: none; }
  @media (max-width: 720px) {
    .top { display: none; }
    main { padding-bottom: calc(var(--bottom) + var(--player-h) + 2rem); }
    .bottom {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 20;
      display: grid; grid-template-columns: repeat(var(--tabs), 1fr);
      background: var(--surface); border-top: 1px solid var(--line);
      padding-bottom: env(safe-area-inset-bottom);
      padding-left: env(safe-area-inset-left);
      padding-right: env(safe-area-inset-right);
    }
    .bottom a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; height: var(--nav-h); color: var(--muted); text-decoration: none; font-size: 0.75rem; }
    .bottom a[aria-current] { color: var(--accent); }
  }
</style>
