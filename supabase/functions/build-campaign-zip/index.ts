import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { zipSync } from 'https://esm.sh/fflate@0.8.2';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, writeLog, logActivity, enqueueNotification,
} from '../_shared/utils.ts';
import { assertInternalAuth } from '../_shared/internalAuth.ts';

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  try {
    const { job_id, job } = await req.json();
    if (!job) return errorResponse('job required');

    const supabase = createServiceClient();
    const campaignId = job.payload.campaign_id ?? job.campaign_id;
    const versionNumber = job.payload.version_number ?? 1;
    const userId = job.user_id;

    // Update campaign zip status to building
    await supabase.from('campaigns').update({ latest_zip_status: 'building' }).eq('id', campaignId);

    await writeLog(supabase, {
      userId, campaignId, jobId: job_id,
      eventType: 'zip_building', message: `Building ZIP for v${versionNumber}...`,
    });

    // Load campaign with relations
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*, avatars(*), products(*)')
      .eq('id', campaignId)
      .single();

    if (!campaign) throw new Error('Campaign not found');

    // Load completed assets
    const { data: assets } = await supabase.from('campaign_assets')
      .select('*')
      .eq('campaign_id', campaignId)
      .eq('status', 'completed');

    if (!assets || assets.length === 0) {
      throw new Error('No completed assets to bundle');
    }

    // Load campaign inputs
    const { data: inputs } = await supabase.from('campaign_inputs')
      .select('*')
      .eq('campaign_id', campaignId);

    const encoder = new TextEncoder();
    const files: Record<string, Uint8Array> = {};

    // --- 1. Campaign summary ---
    const avatar = campaign.avatars as any;
    const product = campaign.products as any;
    // Safe People Profile metadata only — the six source Markdown files are
    // deliberately never included in campaign exports.
    let peopleProfile: Record<string, unknown> | null = null;
    if ((campaign as any).people_profile_version_id) {
      const { data: ver } = await supabase
        .from('people_profile_versions')
        .select('id, version, schema_version, published_at, imported_at, people_profile_id')
        .eq('id', (campaign as any).people_profile_version_id)
        .maybeSingle();
      if (ver) {
        const { data: pp } = await supabase
          .from('people_profiles')
          .select('display_name, availability')
          .eq('id', ver.people_profile_id)
          .maybeSingle();
        peopleProfile = {
          display_name: pp?.display_name ?? null,
          pinned_version: ver.version,
          schema_version: ver.schema_version,
          published_at: ver.published_at,
          imported_at: ver.imported_at,
          availability: pp?.availability ?? null,
          access_status: (campaign as any).people_profile_access_status,
          note: 'Source profile documents are intentionally excluded from campaign exports.',
        };
      }
    }

    const summary = {
      campaign: {
        name: campaign.name,
        objective: campaign.objective,
        channels: campaign.channel_mix,
        status: campaign.status,
        version: versionNumber,
        generation_mode: campaign.generation_mode,
        created_at: campaign.created_at,
        notes: campaign.notes,
      },
      avatar: avatar ? {
        name: avatar.name,
        industry: avatar.industry,
        audience_type: avatar.audience_type,
        demographics: avatar.demographics,
        psychographics: avatar.psychographics,
        pain_points: avatar.pain_points,
        desires: avatar.desires,
        objections: avatar.objections,
        buying_triggers: avatar.buying_triggers,
        tone_preferences: avatar.tone_preferences,
      } : null,
      product: product ? {
        name: product.name,
        category: product.category,
        description: product.description,
        key_features: product.key_features,
        benefits: product.benefits,
        pricing: product.pricing,
        usp: product.usp,
        offer_details: product.offer_details,
        brand_voice: product.brand_voice,
        call_to_action: product.call_to_action,
      } : null,
      people_profile: peopleProfile,
    };

    files['campaign-summary.json'] = encoder.encode(JSON.stringify(summary, null, 2));

    // --- 2. Text assets as individual files ---
    for (const asset of assets) {
      const folder = `assets/${asset.asset_type}`;
      if (asset.text_content) {
        const ext = asset.asset_type === 'metadata' ? 'json' : 'md';
        files[`${folder}/${sanitize(asset.title)}_v${asset.version_number}.${ext}`] =
          encoder.encode(asset.text_content);
      }
      // Asset metadata
      files[`${folder}/_meta.json`] = encoder.encode(JSON.stringify({
        asset_type: asset.asset_type,
        title: asset.title,
        status: asset.status,
        version: asset.version_number,
        created_at: asset.created_at,
        updated_at: asset.updated_at,
      }, null, 2));
    }

    // --- 3. Download file-based assets from storage ---
    for (const asset of assets) {
      if (asset.file_path) {
        try {
          const { data: fileData } = await supabase.storage
            .from('campaign-assets')
            .download(asset.file_path);
          if (fileData) {
            const buf = new Uint8Array(await fileData.arrayBuffer());
            const ext = asset.file_path.split('.').pop() ?? 'bin';
            files[`assets/${asset.asset_type}/${sanitize(asset.title)}.${ext}`] = buf;
          }
        } catch { /* skip files that fail to download */ }
      }
    }

    // --- 4. Download campaign input files ---
    if (inputs && inputs.length > 0) {
      for (const inp of inputs) {
        try {
          const { data: fileData } = await supabase.storage
            .from('campaign-inputs')
            .download(inp.file_path);
          if (fileData) {
            const buf = new Uint8Array(await fileData.arrayBuffer());
            files[`inputs/${inp.input_type}/${inp.file_name}`] = buf;
          }
        } catch { /* skip */ }
      }
    }

    // --- 5. Manifest ---
    const manifest = {
      campaign_id: campaignId,
      version: versionNumber,
      exported_at: new Date().toISOString(),
      asset_count: assets.length,
      input_count: inputs?.length ?? 0,
      people_profile: peopleProfile,
      file_count: Object.keys(files).length,
      assets: assets.map(a => ({
        type: a.asset_type,
        title: a.title,
        status: a.status,
        version: a.version_number,
        has_text: !!a.text_content,
        has_file: !!a.file_path,
      })),
    };
    files['manifest.json'] = encoder.encode(JSON.stringify(manifest, null, 2));

    // --- Build ZIP ---
    const zipped = zipSync(files, { level: 6 });
    const zipBlob = new Blob([zipped], { type: 'application/zip' });

    const campaignSlug = sanitize(campaign.name).substring(0, 40);
    const zipPath = `${userId}/${campaignId}/${campaignSlug}_v${versionNumber}.zip`;

    const { error: uploadErr } = await supabase.storage
      .from('campaign-zips')
      .upload(zipPath, zipBlob, { upsert: true, contentType: 'application/zip' });

    if (uploadErr) throw uploadErr;

    // Update campaign
    await supabase.from('campaigns').update({
      latest_zip_path: zipPath,
      latest_zip_status: 'ready',
    }).eq('id', campaignId);

    await writeLog(supabase, {
      userId, campaignId, jobId: job_id,
      eventType: 'zip_ready',
      message: `ZIP export ready (v${versionNumber}, ${Object.keys(files).length} files, ${(zipped.byteLength / 1024).toFixed(0)} KB)`,
    });

    await logActivity(supabase, {
      actorUserId: userId, entityType: 'campaign', entityId: campaignId,
      action: 'export_ready', campaignId,
      metadata: { version: versionNumber, file_count: Object.keys(files).length, size_bytes: zipped.byteLength },
    });

    // Notify user
    const { data: profile } = await supabase.from('profiles').select('email, full_name').eq('id', userId).single();
    const { data: campaignData } = await supabase.from('campaigns').select('name').eq('id', campaignId).single();
    if (profile) {
      await enqueueNotification(supabase, {
        userId,
        recipientEmail: profile.email,
        notificationType: 'zip_ready',
        campaignId,
        campaignName: campaignData?.name,
        userName: profile.full_name ?? undefined,
      });
    }

    return jsonResponse({ success: true, zip_path: zipPath, file_count: Object.keys(files).length, size_bytes: zipped.byteLength });
  } catch (err) {
    console.error(err);

    // Try to mark zip as failed
    try {
      const { job } = await req.clone().json().catch(() => ({ job: null }));
      if (job?.payload?.campaign_id) {
        const supabase = createServiceClient();
        await supabase.from('campaigns').update({ latest_zip_status: 'failed' }).eq('id', job.payload.campaign_id);
      }
    } catch { /* best effort */ }

    return errorResponse(err.message ?? 'Internal error', 500);
  }
});

function sanitize(name: string): string {
  return name.replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_').toLowerCase();
}
