import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, createUserClient, writeLog, logActivity,
} from '../_shared/utils.ts';
import { kickWorker } from '../_shared/kickWorker.ts';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return errorResponse('Unauthorized', 401);

    const userClient = createUserClient(authHeader);
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return errorResponse('Unauthorized', 401);

    const { campaign_id, asset_type, user_instructions } = await req.json();
    if (!campaign_id || !asset_type) return errorResponse('campaign_id and asset_type required');

    // Verify ownership
    const { data: campaign } = await userClient.from('campaigns').select('*').eq('id', campaign_id).single();
    if (!campaign) return errorResponse('Campaign not found', 404);

    const supabase = createServiceClient();

    // Block generation when a pinned People Profile is no longer available.
    if (campaign.people_profile_access_status === 'revoked') {
      return errorResponse(
        'The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.',
        409,
      );
    }

    // Read current asset's conversation_history before resetting
    const { data: currentAsset } = await supabase.from('campaign_assets')
      .select('id, content')
      .eq('campaign_id', campaign_id)
      .eq('asset_type', asset_type)
      .eq('version_number', campaign.current_version_number)
      .single();

    const conversationHistory = (currentAsset?.content as any)?.conversation_history ?? null;

    // Atomically increment the version number using an optimistic lock.
    // If another request already incremented it, the WHERE clause matches zero rows and
    // newVersionData will be null — we surface a conflict error instead of creating duplicates.
    const { data: newVersionData } = await supabase
      .from('campaigns')
      .update({ current_version_number: campaign.current_version_number + 1 })
      .eq('id', campaign_id)
      .eq('current_version_number', campaign.current_version_number)
      .select('current_version_number')
      .single();

    if (!newVersionData) {
      return errorResponse('Campaign was modified concurrently — please try again', 409);
    }
    const newVersionNumber = newVersionData.current_version_number;

    const idempotencyKey = `campaign_regenerate_asset:${campaign_id}:${asset_type}:v${newVersionNumber}:${Date.now()}`;

    const { data: job, error: jobErr } = await supabase.from('automation_jobs').insert([{
      user_id: user.id,
      campaign_id,
      job_type: 'campaign_regenerate_asset',
      idempotency_key: idempotencyKey,
      status: 'queued',
      payload: {
        campaign_id,
        asset_id: currentAsset?.id ?? null,
        asset_type,
        version_number: newVersionNumber,
        asset_types: [asset_type],
        conversation_history: conversationHistory,
        user_instructions: user_instructions || null,
      },
    }]).select().single();

    if (jobErr) throw jobErr;

    // Reset asset status with new version number
    await supabase.from('campaign_assets')
      .update({ status: 'queued', text_content: null, content: {}, version_number: newVersionNumber })
      .eq('campaign_id', campaign_id)
      .eq('asset_type', asset_type)
      .eq('version_number', newVersionNumber - 1);

    // Update campaign status to regenerating
    await supabase.from('campaigns')
      .update({ status: 'generating' })
      .eq('id', campaign_id);

    await writeLog(supabase, {
      userId: user.id, campaignId: campaign_id, jobId: job.id,
      eventType: 'regenerate_enqueued', message: `Regeneration of ${asset_type} enqueued`,
    });

    kickWorker({ supabase, userId: user.id, campaignId: campaign_id, jobId: job.id });

    return jsonResponse({ message: 'Regeneration enqueued', job_id: job.id });
  } catch (err) {
    console.error(err);
    return errorResponse(getErrorMessage(err) || 'Internal error', 500);
  }
});
