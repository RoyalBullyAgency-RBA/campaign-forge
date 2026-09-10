import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, nextRunAfter, writeLog, enqueueNotification, reconcileCampaignStatus, sanitizeUpstreamError,
} from '../_shared/utils.ts';
import { assertInternalAuth } from '../_shared/internalAuth.ts';
import { kickWorker } from '../_shared/kickWorker.ts';

const WORKER_ID = crypto.randomUUID();
const MAX_JOBS_PER_RUN = 2;

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  try {
    const supabase = createServiceClient();
    const results: Array<{ jobId: string; status: string; error?: string }> = [];

    for (let i = 0; i < MAX_JOBS_PER_RUN; i++) {
      // Atomic pick: grab one job that's ready
      const { data: jobs } = await supabase.rpc('pick_next_job', { worker_id: WORKER_ID });

      const job = Array.isArray(jobs) ? jobs[0] : jobs;
      if (!job) break;

      try {
        // Check if this is a campaign-related job
        const isCampaignJob = job.job_type.startsWith('campaign_');
        
        // Skip campaign jobs where campaign_id is missing (orphaned) or campaign was deleted
        if (isCampaignJob) {
          if (!job.campaign_id) {
            await supabase.from('automation_jobs').update({
              status: 'succeeded', locked_at: null, locked_by: null,
              attempts: job.attempts + 1,
              last_error: 'Skipped: orphaned job with no campaign_id',
            }).eq('id', job.id);
            results.push({ jobId: job.id, status: 'skipped' });
            continue;
          }

          const { data: campaign } = await supabase
            .from('campaigns')
            .select('status')
            .eq('id', job.campaign_id)
            .single();

          // Campaign was deleted or doesn't exist
          if (!campaign) {
            await supabase.from('automation_jobs').update({
              status: 'succeeded', locked_at: null, locked_by: null,
              attempts: job.attempts + 1,
              last_error: 'Skipped: campaign deleted',
            }).eq('id', job.id);
            results.push({ jobId: job.id, status: 'skipped' });
            continue;
          }

          // Skip most job types if campaign already failed
          // Allow image generation to continue for completed campaigns
          const skipOnFailed = !['email_notification', 'campaign_generate_images', 'campaign_regenerate_image'].includes(job.job_type);
          if (skipOnFailed && campaign.status === 'failed') {
            await supabase.from('automation_jobs').update({
              status: 'succeeded', locked_at: null, locked_by: null,
              attempts: job.attempts + 1,
              last_error: `Skipped: campaign already ${campaign.status}`,
            }).eq('id', job.id);

            await writeLog(supabase, {
              userId: job.user_id, campaignId: job.campaign_id, jobId: job.id,
              eventType: 'job_skipped', message: `Skipped ${job.job_type}: campaign already ${campaign.status}`,
            });

            results.push({ jobId: job.id, status: 'skipped' });
            continue;
          }
        }

        await writeLog(supabase, {
          userId: job.user_id, campaignId: job.campaign_id, jobId: job.id,
          eventType: 'job_started', message: `Processing ${job.job_type} (attempt ${job.attempts + 1})`,
        });

        // Dispatch by job type
        const baseUrl = Deno.env.get('SUPABASE_URL')!;
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
        let targetFn = '';
        if (job.job_type === 'campaign_generate_images' || job.job_type === 'campaign_regenerate_image') {
          targetFn = 'generate-campaign-images';
        } else if (job.job_type.startsWith('campaign_generate') || job.job_type === 'campaign_regenerate_asset') {
          targetFn = 'generate-campaign-asset';
        } else if (job.job_type === 'campaign_build_zip') {
          targetFn = 'build-campaign-zip';
        } else if (job.job_type === 'email_notification') {
          targetFn = 'send-notification';
        } else if (job.job_type === 'custom_asset_image') {
          targetFn = 'generate-custom-asset-images';
        } else if (job.job_type === 'ai_chat_image') {
          targetFn = 'generate-ai-chat-images';
        } else if (job.job_type === 'standalone_asset_image') {
          targetFn = 'generate-standalone-asset-images';
        } else {
          throw new Error(`Unknown job_type: ${job.job_type}`);
        }

        // These target functions read top-level payload fields directly.
        const fnBody = (job.job_type === 'custom_asset_image' || job.job_type === 'ai_chat_image' || job.job_type === 'standalone_asset_image')
          ? { ...(job.payload ?? {}), job_id: job.id }
          : { job_id: job.id, job };


        const fnRes = await fetch(`${baseUrl}/functions/v1/${targetFn}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${serviceKey}`,
          },
          body: JSON.stringify(fnBody),
        });

        if (fnRes.status === 202) {
          // Partial completion — re-queue immediately so remaining work continues
          await supabase.from('automation_jobs').update({
            status: 'queued', locked_at: null, locked_by: null,
            attempts: job.attempts + 1,
            last_error: null,
            run_after: new Date().toISOString(),
          }).eq('id', job.id);

          await writeLog(supabase, {
            userId: job.user_id, campaignId: job.campaign_id, jobId: job.id,
            eventType: 'job_partial', message: `${job.job_type} partial completion, re-queued for remaining work`,
          });

          results.push({ jobId: job.id, status: 'partial_requeued' });
        } else if (!fnRes.ok) {
          const errText = await fnRes.text();
          throw new Error(sanitizeUpstreamError(fnRes.status, errText, `${targetFn} failed. Please try again.`));
        } else {
          // Mark succeeded
          await supabase.from('automation_jobs').update({
            status: 'succeeded', locked_at: null, locked_by: null,
            attempts: job.attempts + 1,
            last_error: null,
          }).eq('id', job.id);

          if (job.campaign_id && job.job_type !== 'email_notification') {
            await reconcileCampaignStatus(supabase, job.campaign_id);
          }

          await writeLog(supabase, {
            userId: job.user_id, campaignId: job.campaign_id, jobId: job.id,
            eventType: 'job_succeeded', message: `${job.job_type} completed`,
          });

          results.push({ jobId: job.id, status: 'succeeded' });
        }
      } catch (err) {
        const errorMessage = getErrorMessage(err);
        const attempts = job.attempts + 1;
        const isDeadLetter = attempts >= job.max_attempts;

        await supabase.from('automation_jobs').update({
          status: isDeadLetter ? 'dead_letter' : 'queued',
          locked_at: null,
          locked_by: null,
          attempts,
          last_error: errorMessage,
          run_after: isDeadLetter ? new Date().toISOString() : nextRunAfter(attempts),
        }).eq('id', job.id);

        if (job.campaign_id && !isDeadLetter && job.job_type !== 'email_notification') {
          await reconcileCampaignStatus(supabase, job.campaign_id);
        }

        await writeLog(supabase, {
          userId: job.user_id, campaignId: job.campaign_id, jobId: job.id,
          eventType: isDeadLetter ? 'job_dead_letter' : 'job_failed_retry',
          message: `${job.job_type} failed: ${errorMessage}`,
          level: 'error',
          metadata: { attempt: attempts, max: job.max_attempts },
        });

        // If dead-lettered and it was a campaign job, mark campaign failed + notify
        if (isDeadLetter && job.campaign_id) {
          await supabase.from('campaigns').update({ status: 'failed' }).eq('id', job.campaign_id);

          // Fetch user email for failure notification
          const { data: profile } = await supabase.from('profiles').select('email, full_name').eq('id', job.user_id).single();
          const { data: campaign } = await supabase.from('campaigns').select('name').eq('id', job.campaign_id).single();
          if (profile) {
            await enqueueNotification(supabase, {
              userId: job.user_id,
              recipientEmail: profile.email,
              notificationType: 'generation_failed',
              campaignId: job.campaign_id,
              campaignName: campaign?.name,
              userName: profile.full_name ?? undefined,
              errorMessage: errorMessage,
            });
          }
        }

        results.push({ jobId: job.id, status: isDeadLetter ? 'dead_letter' : 'retry', error: errorMessage });
      }
    }

    // If there's more queued work that's ready to run, self-kick another worker run.
    const hasPartial = results.some((r) => r.status === 'partial_requeued' || r.status === 'retry');
    let moreReady = hasPartial;
    if (!moreReady) {
      const { count } = await supabase
        .from('automation_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'queued')
        .lte('run_after', new Date().toISOString());
      moreReady = (count ?? 0) > 0;
    }
    if (moreReady) {
      kickWorker({ supabase });
    }

    return jsonResponse({ processed: results.length, results });
  } catch (err) {
    const errorMessage = getErrorMessage(err);
    console.error(err);
    return errorResponse(errorMessage || 'Internal error', 500);
  }
});
