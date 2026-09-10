import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, writeLog,
} from '../_shared/utils.ts';
import { assertInternalAuth } from '../_shared/internalAuth.ts';

// Detect whether an outbound email provider is configured.
// Currently no provider is wired into this project; if one is added later
// (Resend, Brevo, Mailgun, Lovable Emails, etc.), check its secret here
// and implement the actual send below.
function getEmailProvider(): string | null {
  if (Deno.env.get('RESEND_API_KEY')) return 'resend';
  if (Deno.env.get('BREVO_API_KEY')) return 'brevo';
  if (Deno.env.get('MAILGUN_CONNECTION_KEY')) return 'mailgun';
  return null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  let parsedBody: any = null;
  try {
    parsedBody = await req.json();
    const { job_id, job } = parsedBody;
    if (!job) return errorResponse('job payload required');

    const supabase = createServiceClient();
    const payload = job.payload as {
      notification_id: string;
      user_id: string;
      notification_type: string;
      recipient_email: string;
      subject: string;
      body: string;
      campaign_id?: string;
    };

    const { notification_id, user_id, notification_type, recipient_email, subject } = payload;

    if (!notification_id || !recipient_email) {
      throw new Error('Missing notification_id or recipient_email');
    }

    const provider = getEmailProvider();

    if (!provider) {
      // No provider configured — be honest: do NOT mark as sent.
      // Mark the notification as failed with a clear log, but return success
      // so the worker doesn't retry this forever. Once a provider secret is
      // added, future jobs will send normally.
      const reason = 'No email provider configured (missing RESEND_API_KEY / BREVO_API_KEY / MAILGUN_CONNECTION_KEY)';
      console.warn(`[send-notification] ${reason} — notification ${notification_id} for ${recipient_email}`);

      await supabase.from('email_notifications')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', notification_id);

      await writeLog(supabase, {
        userId: user_id,
        campaignId: payload.campaign_id ?? undefined,
        jobId: job_id,
        level: 'warn',
        eventType: 'notification_skipped',
        message: `Email notification "${notification_type}" to ${recipient_email} not sent: ${reason}`,
      });

      return jsonResponse({
        success: true,
        skipped: true,
        reason,
        notification_id,
      });
    }

    // Provider hook — implement actual send when wiring up a provider.
    // Throwing here forces the job to retry/dead-letter rather than
    // silently claiming the email was delivered.
    throw new Error(`Email provider "${provider}" detected but send is not implemented`);

    // When implemented, on success:
    // await supabase.from('email_notifications')
    //   .update({ status: 'sent', updated_at: new Date().toISOString() })
    //   .eq('id', notification_id);
    //
    // await writeLog(supabase, {
    //   userId: user_id,
    //   campaignId: payload.campaign_id ?? undefined,
    //   jobId: job_id,
    //   eventType: 'notification_sent',
    //   message: `Email notification "${notification_type}" sent to ${recipient_email}`,
    // });
    //
    // await logActivity(supabase, {
    //   actorUserId: user_id,
    //   entityType: 'notification',
    //   entityId: notification_id,
    //   action: 'notification_sent',
    //   campaignId: payload.campaign_id ?? undefined,
    //   metadata: { notification_type, recipient_email, subject },
    // });
    //
    // return jsonResponse({ success: true, notification_id });
  } catch (err) {
    console.error(err);

    const notification_id = parsedBody?.job?.payload?.notification_id;
    if (notification_id) {
      try {
        const supabase = createServiceClient();
        await supabase.from('email_notifications')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', notification_id);
      } catch (_) { /* best effort */ }
    }

    return errorResponse((err as Error).message ?? 'Failed to send notification', 500);
  }
});
