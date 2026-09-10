import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, createUserClient,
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

    let campaignId: string | null = null;
    let jobId: string | null = null;
    try {
      const body = await req.json();
      campaignId = body?.campaign_id ?? null;
      jobId = body?.job_id ?? null;
    } catch {
      // optional body
    }

    const supabase = createServiceClient();
    kickWorker({ supabase, userId: user.id, campaignId, jobId });

    return jsonResponse({ ok: true });
  } catch (err) {
    console.error(err);
    return errorResponse(err instanceof Error ? err.message : 'Internal error', 500);
  }
});
