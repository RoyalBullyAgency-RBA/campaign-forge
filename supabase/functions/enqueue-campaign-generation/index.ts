import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, createUserClient,
  ASSET_TITLES, writeLog, logActivity, enqueueNotification,
  getAssetTypesForChannels,
} from '../_shared/utils.ts';
import { kickWorker } from '../_shared/kickWorker.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return errorResponse('Unauthorized', 401);

    const userClient = createUserClient(authHeader);
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return errorResponse('Unauthorized', 401);

    const { campaign_id } = await req.json();
    if (!campaign_id) return errorResponse('campaign_id required');

    // Verify campaign belongs to user
    const { data: campaign, error: campErr } = await userClient
      .from('campaigns').select('*').eq('id', campaign_id).single();
    if (campErr || !campaign) return errorResponse('Campaign not found', 404);

    const supabase = createServiceClient();

    // Block generation when a pinned People Profile is no longer available.
    if (campaign.people_profile_access_status === 'revoked') {
      return errorResponse(
        'The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.',
        409,
      );
    }
    const channelMix = Array.isArray(campaign.channel_mix) ? campaign.channel_mix as string[] : [];
    const assetTypes = getAssetTypesForChannels(channelMix);
    const idempotencyKey = `campaign_generate_full:${campaign_id}:v${campaign.current_version_number}`;

    // Idempotency check
    const { data: existing } = await supabase
      .from('automation_jobs')
      .select('id, status')
      .eq('idempotency_key', idempotencyKey)
      .in('status', ['queued', 'running'])
      .maybeSingle();

    if (existing) {
      kickWorker({ supabase, userId: user.id, campaignId: campaign_id, jobId: existing.id });
      return jsonResponse({ message: 'Generation already in progress', job_id: existing.id });
    }

    // Remove any terminal old jobs with the same idempotency key
    // so the unique constraint does not block a re-run
    await supabase
      .from('automation_jobs')
      .delete()
      .eq('idempotency_key', idempotencyKey)
      .in('status', ['succeeded', 'completed', 'failed', 'cancelled', 'dead_letter']);

    // Update campaign status
    await supabase.from('campaigns').update({ status: 'queued' }).eq('id', campaign_id);

    // Create placeholder assets
    const assetInserts = assetTypes.map((type) => ({
      campaign_id,
      asset_type: type,
      title: ASSET_TITLES[type],
      status: 'queued',
      content: {},
      text_content: null,
      version_number: campaign.current_version_number,
    }));

    // Delete this version's queued/draft assets. Rows in any other status stay,
    // so the insert below can duplicate them (#12).
    await supabase.from('campaign_assets')
      .delete()
      .eq('campaign_id', campaign_id)
      .eq('version_number', campaign.current_version_number)
      .in('status', ['queued', 'draft']);

    await supabase.from('campaign_assets').insert(assetInserts);

    // Enqueue the master job
    const { data: job, error: jobErr } = await supabase.from('automation_jobs').insert([{
      user_id: user.id,
      campaign_id,
      job_type: 'campaign_generate_full',
      idempotency_key: idempotencyKey,
      status: 'queued',
      payload: {
        campaign_id,
        version_number: campaign.current_version_number,
        asset_types: [...assetTypes],
        channel_mix: channelMix,
      },
    }]).select().single();

    if (jobErr) throw jobErr;

    await writeLog(supabase, {
      userId: user.id, campaignId: campaign_id, jobId: job.id,
      eventType: 'generation_enqueued', message: `Full campaign generation enqueued (v${campaign.current_version_number})`,
    });

    await logActivity(supabase, {
      actorUserId: user.id, entityType: 'campaign', entityId: campaign_id,
      action: 'generation_started', campaignId: campaign_id,
    });

    // Notify user
    const { data: profile } = await supabase.from('profiles').select('email, full_name').eq('id', user.id).single();
    if (profile) {
      await enqueueNotification(supabase, {
        userId: user.id,
        recipientEmail: profile.email,
        notificationType: 'generation_started',
        campaignId: campaign_id,
        campaignName: campaign.name,
        userName: profile.full_name ?? undefined,
      });
    }

    kickWorker({ supabase, userId: user.id, campaignId: campaign_id, jobId: job.id });

    return jsonResponse({ message: 'Generation enqueued', job_id: job.id });
  } catch (err) {
    console.error(err);
    return errorResponse(err.message ?? 'Internal error', 500);
  }
});
