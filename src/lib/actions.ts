import { setKv } from './db';
import { getReceiver, ReceiverError, sync, type SyncResult } from './receiver';
import { toast } from './ui.svelte';

/** Sync now, keeping the outcome where Settings and Now can show it. Quiet unless asked to report. */
export async function syncNow(report = false): Promise<SyncResult | undefined> {
  if (!(await getReceiver())) {
    if (report) toast('Add the NAS address and token in Settings first.', 'error');
    return;
  }
  try {
    const r = await sync();
    await setKv('syncError', null);
    if (report && r.refused) toast('Some changes were refused. Check Capture health.', 'error');
    else if (report) toast(r.pulledWs || r.pulledEvents || r.pushed ? `Synced: ${r.pulledWs} from Web Scrobbler, ${r.pulledEvents} from other devices, ${r.pushed} sent` : 'Up to date');
    return r;
  } catch (e) {
    const message = e instanceof ReceiverError ? e.message : e instanceof Error ? e.message : 'Sync failed.';
    await setKv('syncError', message);
    if (report) toast(message, 'error');
  }
}
