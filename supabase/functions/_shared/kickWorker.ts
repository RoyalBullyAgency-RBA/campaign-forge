// Shared helper to invoke the automation-worker Edge Function from server-side code.
// NEVER use the anon/publishable key — always service role or INTERNAL_FUNCTION_SECRET.

import { getInternalCallToken } from './internalAuth.ts';

// deno-lint-ignore no-explicit-any
declare const EdgeRuntime: any;

type SupabaseLike = {
  from: (table: string) => {
    // deno-lint-ignore no-explicit-any
    insert: (rows: any) => PromiseLike<any>;
  };
};


async function logKick(
  supabase: SupabaseLike | null | undefined,
  ok: boolean,
  details?: { userId?: string | null; campaignId?: string | null; jobId?: string | null; error?: string },
) {
  if (!supabase) return;
  try {
    await supabase.from('generation_logs').insert({
      user_id: details?.userId ?? null,
      campaign_id: details?.campaignId ?? null,
      automation_job_id: details?.jobId ?? null,
      level: ok ? 'info' : 'error',
      event_type: ok ? 'worker_kicked' : 'worker_kick_failed',
      message: ok
        ? 'Queue worker invoked after enqueue/resume'
        : `Worker kick failed: ${details?.error ?? 'unknown error'}`,
      metadata: {},
    });
  } catch (err) {
    console.error('[kickWorker] failed to write log', err);
  }
}

export function kickWorker(opts?: {
  supabase?: SupabaseLike;
  userId?: string | null;
  campaignId?: string | null;
  jobId?: string | null;
}): void {
  const baseUrl = Deno.env.get('SUPABASE_URL');
  const token = getInternalCallToken() || Deno.env.get('INTERNAL_FUNCTION_SECRET') || '';

  if (!baseUrl || !token) {
    console.error('[kickWorker] missing SUPABASE_URL or internal token');
    void logKick(opts?.supabase, false, { ...opts, error: 'missing SUPABASE_URL or internal token' });
    return;
  }

  const task = (async () => {
    try {
      const res = await fetch(`${baseUrl}/functions/v1/automation-worker`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ kicked_at: new Date().toISOString() }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.error(`[kickWorker] worker returned ${res.status}: ${text}`);
        await logKick(opts?.supabase, false, { ...opts, error: `status ${res.status}` });
      } else {
        // Drain body to avoid resource leak
        await res.text().catch(() => '');
        await logKick(opts?.supabase, true, opts);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[kickWorker] error', msg);
      await logKick(opts?.supabase, false, { ...opts, error: msg });
    }
  })();

  // Don't block the caller's response
  if (typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function') {
    try {
      EdgeRuntime.waitUntil(task);
    } catch {
      // ignore — task will still execute
    }
  }
}
