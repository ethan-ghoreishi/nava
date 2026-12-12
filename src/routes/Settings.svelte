<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { setKv } from '../lib/db';
  import { cleanToken, DEFAULT_URL, health, webhookUrl, type Health, type ReceiverSettings } from '../lib/receiver';
  import { syncNow } from '../lib/actions';
  import { exportAll, importExport } from '../lib/backup';
  import { copy, errorText, toast } from '../lib/ui.svelte';
  import { ago, dateText, monthText, plural } from '../lib/format';

  const snap = $derived(store.snap);
  let url = $state('');
  let token = $state('');
  let editing = $state(false);
  let checking = $state(false);
  let status = $state<{ tone: 'ok' | 'error'; text: string; detail?: string } | null>(null);
  let hook = $state('');
  let persisted = $state<boolean | null>(null);

  $effect(() => {
    if (!editing) {
      url = snap.receiver?.url ?? DEFAULT_URL;
      token = snap.receiver?.token ?? '';
    }
  });
  $effect(() => {
    const r = snap.receiver;
    if (r) webhookUrl(r).then((u) => (hook = u));
    else hook = '';
  });
  $effect(() => {
    navigator.storage?.persisted?.().then((p) => (persisted = p), () => {});
  });

  function describe(h: Health): typeof status {
    if (h.service !== 'nava') return { tone: 'error', text: 'That is not a Nava receiver.' };
    if (h.tokenSet === false) return { tone: 'error', text: 'The receiver has no token yet.', detail: 'Run the NAS deploy again: it creates one.' };
    if (!h.authed) return { tone: 'error', text: 'The NAS refused this token.', detail: 'Copy it again from nava-config.php on the NAS web share (web/nava/).' };
    if (!h.writable)
      return {
        tone: 'error',
        text: "Connected, but the receiver can't write its data folder.",
        detail: `In DSM: Control Panel → Shared Folder → create “nava-data”, and give the http group Read/Write.${h.openBasedir ? ` Web Station's PHP limits folders to: ${h.openBasedir}. Add /volume1/nava-data there.` : ''}`,
      };
    return { tone: 'ok', text: 'Connected. The receiver can store your listening.' };
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const s: ReceiverSettings = { url: url.trim(), token: cleanToken(token) };
    if (!/^https:\/\//.test(s.url)) {
      status = { tone: 'error', text: 'The address must start with https://' };
      return;
    }
    checking = true;
    try {
      const h = await health(s);
      status = describe(h);
      if (status?.tone !== 'ok') return;
      await setKv('receiver', s);
      editing = false;
      await syncNow(true);
    } catch (err) {
      status = { tone: 'error', text: errorText(err) };
    } finally {
      checking = false;
    }
  }

  async function check() {
    if (!snap.receiver) return;
    checking = true;
    try {
      status = describe(await health(snap.receiver));
    } catch (err) {
      status = { tone: 'error', text: errorText(err) };
    } finally {
      checking = false;
    }
  }

  const lastCaptured = $derived(snap.world.plays.findLast((p) => p.source !== 'manual'));
  const gaps = $derived([...snap.coverage.gaps].sort());

  async function download() {
    const blob = await exportAll();
    const name = `nava-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    // On a phone the share sheet saves it to Files or iCloud Drive; elsewhere, a download.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
      }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  async function upload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const r = await importExport(await f.text());
      toast(`Added ${plural(r.ws, 'play record')} and ${plural(r.events, 'event')}${r.rejected.length ? `. Skipped ${r.rejected.length} unreadable or duplicate rows. ${r.rejected.slice(0, 5).join(', ')}${r.rejected.length > 5 ? '…' : ''}` : ''}`, r.rejected.length ? 'error' : 'ok');
    } catch (err) {
      toast(errorText(err), 'error');
    }
  }
</script>

<h1>Settings</h1>

<section class="section stack" aria-labelledby="capture">
  <h2 id="capture">Capture</h2>
  <p class="muted">Web Scrobbler, in Safari, sends what you play to Nava's receiver on your NAS. Each device reads it from there.</p>

  {#if !snap.receiver || editing}
    <form class="card stack" onsubmit={save}>
      <div>
        <label for="url">NAS receiver address</label>
        <input id="url" type="url" required disabled={checking} bind:value={url} oninput={() => (editing = true)} autocomplete="off" spellcheck="false" />
        <p class="small muted break">iPhone: the Tailscale address above. A Mac at home without Tailscale: https://<em>your-id</em>.direct.quickconnect.to/nava/nava.php</p>
      </div>
      <div>
        <label for="token">Token (from nava-config.php on the NAS)</label>
        <input id="token" type="password" disabled={checking} bind:value={token} oninput={() => (editing = true)} autocomplete="off" autocapitalize="off" spellcheck="false" required />
      </div>
      <div class="row">
        <button class="primary" disabled={checking}>{checking ? 'Checking…' : 'Save and test'}</button>
        {#if snap.receiver}<button type="button" class="ghost" onclick={() => (editing = false)}>Cancel</button>{/if}
      </div>
    </form>
  {:else}
    <div class="card stack">
      <p class="small muted break">{snap.receiver.url}</p>
      <div class="row">
        <button onclick={check} disabled={checking}>{checking ? 'Checking…' : 'Test connection'}</button>
        <button class="ghost" onclick={() => (editing = true)}>Change</button>
      </div>
    </div>
  {/if}

  {#if status}
    <div class="card" role="status" class:bad={status.tone === 'error'}>
      <p><strong>{status.text}</strong></p>
      {#if status.detail}<p class="small">{status.detail}</p>{/if}
    </div>
  {/if}

  {#if hook}
    <div class="card stack">
      <h3>Web Scrobbler webhook</h3>
      <p class="small">In Web Scrobbler's settings on this device: <strong>Accounts</strong> → <strong>Webhook</strong>. Application name: <strong>Nava</strong>. API URL: paste this. Then <strong>Add Webhook</strong>.</p>
      <input type="password" readonly value={hook} aria-label="Webhook URL" onfocus={(e) => e.currentTarget.select()} />
      <div class="row"><button class="primary" onclick={() => copy(hook, 'Webhook URL copied')}>Copy webhook URL</button></div>
      <p class="small muted">The webhook can send listening events. It cannot read your history. It follows this device's address, so copy it on the iPhone for the iPhone and on the Mac for the Mac. Keep Tailscale on (on-demand) on the iPhone: Web Scrobbler doesn't resend a play the NAS missed.</p>
    </div>
  {/if}
</section>

<section class="section stack" aria-labelledby="health">
  <h2 id="health">Capture health</h2>
  <dl class="card facts">
    <dt>Last play captured</dt>
    <dd dir="auto">{lastCaptured ? `${lastCaptured.artist} – ${lastCaptured.title}, ${ago(lastCaptured.at)}` : 'none yet'}</dd>
    <dt>Captured since</dt>
    <dd>{snap.coverage.start ? `${dateText(snap.coverage.start)} (${plural(snap.world.plays.filter((p) => p.source !== 'manual').length, 'play')})` : '—'}</dd>
    <dt>Months with too little captured</dt>
    <dd>{gaps.length ? gaps.map((m) => monthText(new Date(`${m}-15`).getTime())).join(', ') : 'none'}{gaps.length ? '. Insights skip these.' : ''}</dd>
    <dt>Last sync</dt>
    <dd>{snap.lastSync ? ago(snap.lastSync.at) : 'never'}{snap.syncError ? ` · ${snap.syncError}` : ''}</dd>
    <dt>Not yet on the NAS</dt>
    <dd>{snap.pending ? plural(snap.pending, 'change') : 'nothing'}</dd>
    {#if snap.refused}
      <dt>Refused by the receiver</dt>
      <dd>{plural(snap.refused, 'change')}, kept on this device and in exports</dd>
    {/if}
    {#if snap.skipped}
      <dt>Unreadable or incomplete on the NAS</dt>
      <dd>{plural(snap.skipped, 'record')}. Check the NAS logs before relying on this copy.</dd>
    {/if}
    {#if snap.world.unreadable}
      <dt>Couldn't read</dt>
      <dd>{plural(snap.world.unreadable, 'record')}, kept as they arrived</dd>
    {/if}
  </dl>
  <div class="row"><button onclick={() => syncNow(true)}>Sync now</button></div>
</section>

<section class="section stack" aria-labelledby="backup">
  <h2 id="backup">Backup</h2>
  <p class="muted">Export saves the plays and changes on this device, including private notes and raw webhooks. Keep a separate copy somewhere private. It excludes your receiver settings.</p>
  <div class="row">
    <button onclick={download}>Export everything</button>
    <label class="btn">Import a file<input class="sr-only" type="file" accept="application/json,.json" onchange={upload} /></label>
  </div>
  <p class="small muted">Import adds missing rows by ID. Imported changes sync to the NAS. Imported webhooks stay on this device.</p>
</section>

<section class="section" aria-labelledby="about">
  <h2 id="about">About</h2>
  <p class="small muted">
    Nava {__APP_VERSION__}. Nava stores your history and notes on this device and your configured NAS. Searches, Find preview and Explore send track details or search terms to Apple. Links, artwork and players contact their providers. Nava has no analytics.
    {persisted === false ? "This browser hasn't promised to keep Nava's data; add Nava to the Home Screen and keep exports." : ''}
  </p>
</section>

<style>
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.4rem 1rem; margin: 0; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  @media (max-width: 480px) {
    .facts { grid-template-columns: 1fr; }
    .facts dd { margin-bottom: 0.4rem; }
  }
  .bad { border-color: var(--danger); }
  .break { overflow-wrap: anywhere; }
  label.btn { display: inline-flex; margin: 0; color: var(--text); font-size: inherit; }
</style>
