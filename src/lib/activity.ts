import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export async function logActivity(params: {
  actorUserId: string;
  entityType: string;
  entityId?: string;
  action: string;
  campaignId?: string;
  subjectUserId?: string;
  metadata?: Record<string, Json>;
}) {
  const { error } = await supabase.from("activity_logs").insert([{
    actor_user_id: params.actorUserId,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    action: params.action,
    campaign_id: params.campaignId ?? null,
    subject_user_id: params.subjectUserId ?? null,
    metadata: (params.metadata ?? {}) as Json,
  }]);
  if (error) {
    console.error("[logActivity] Failed to write activity log:", error.message);
  }
}
