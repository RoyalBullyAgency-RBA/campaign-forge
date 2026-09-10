-- Fix Phase 1: canonical vocabulary + atomic OAuth + atomic disconnect.

-- ── 1. Normalise existing rows to canonical values ──────────────────────
-- Facebook Page platform label
UPDATE public.meta_accounts       SET platform = 'facebook_page' WHERE platform = 'facebook';
UPDATE public.social_post_targets SET platform = 'facebook_page' WHERE platform = 'facebook';

-- Credential kinds
UPDATE public.meta_credentials SET credential_kind = 'facebook_user' WHERE credential_kind = 'user';
UPDATE public.meta_credentials SET credential_kind = 'facebook_page' WHERE credential_kind = 'page';

-- Attempt outcomes
UPDATE public.social_publish_attempts SET outcome = 'succeeded' WHERE outcome = 'success';
UPDATE public.social_publish_attempts SET outcome = 'retry'     WHERE outcome = 'transient';
UPDATE public.social_publish_attempts SET outcome = 'failed'    WHERE outcome = 'permanent';

-- Account status: 'reconnect_required' is not allowed on accounts. Coerce to
-- 'permission_missing' so it is visible in the UI as needing owner action.
UPDATE public.meta_accounts SET status = 'permission_missing' WHERE status = 'reconnect_required';

-- ── 2. Uniqueness on publish attempts (one row per target + attempt) ────
-- Deduplicate any legacy rows first (keep the earliest per (target, attempt)).
DELETE FROM public.social_publish_attempts a
 USING public.social_publish_attempts b
 WHERE a.target_id = b.target_id
   AND a.attempt_number = b.attempt_number
   AND a.created_at > b.created_at;

CREATE UNIQUE INDEX IF NOT EXISTS ux_social_publish_attempts_target_attempt
  ON public.social_publish_attempts (target_id, attempt_number);

-- Owner/team can read their own attempts (defensive; edge fns use service role).
DROP POLICY IF EXISTS "attempts_select_via_target" ON public.social_publish_attempts;
CREATE POLICY "attempts_select_via_target"
  ON public.social_publish_attempts
  FOR SELECT
  TO authenticated
  USING (public.can_read_social_post(target_id, auth.uid()));
-- (existing "social_publish_attempts select via target" policy stays; both are OR-combined.)

-- ── 3. Atomic OAuth state consumption ───────────────────────────────────
-- Single UPDATE ... RETURNING guarantees only one caller can consume a row.
-- Service role only; frontend / anon must never call it.
CREATE OR REPLACE FUNCTION public.consume_meta_oauth_state(_state_hash text)
RETURNS TABLE (
  state_hash text,
  user_id uuid,
  team_id uuid,
  return_path text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.meta_oauth_states s
     SET used_at = now()
   WHERE s.state_hash = _state_hash
     AND s.used_at IS NULL
     AND s.expires_at > now()
  RETURNING s.state_hash, s.user_id, s.team_id, s.return_path, s.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_meta_oauth_state(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_meta_oauth_state(text) TO service_role;

-- ── 4. Atomic local Meta disconnect ─────────────────────────────────────
-- Wipes credentials, cancels not-yet-published targets, marks accounts and
-- connection as disconnected in ONE transactional statement so a partial
-- failure leaves nothing behind.
CREATE OR REPLACE FUNCTION public.meta_disconnect_local(_connection_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF _connection_id IS NULL THEN
    RAISE EXCEPTION 'connection_id required';
  END IF;

  -- 1. Delete every credential first — this is the security-critical bit.
  DELETE FROM public.meta_credentials
   WHERE connection_id = _connection_id;

  -- 2. Cancel every pending target that would try to use this connection.
  UPDATE public.social_post_targets t
     SET status = 'cancelled',
         locked_at = NULL,
         locked_by = NULL,
         updated_at = v_now
   WHERE t.status IN ('scheduled','retry_wait','publishing')
     AND t.meta_account_id IN (
       SELECT id FROM public.meta_accounts WHERE connection_id = _connection_id
     );

  -- 3. Mark all destinations for this connection revoked & unselected.
  UPDATE public.meta_accounts
     SET status = 'revoked',
         can_publish = false,
         is_selected = false,
         last_validated_at = v_now,
         updated_at = v_now
   WHERE connection_id = _connection_id;

  -- 4. Mark the connection itself disconnected.
  UPDATE public.meta_connections
     SET status = 'disconnected',
         disconnected_at = v_now,
         granted_scopes = ARRAY[]::text[],
         declined_scopes = ARRAY[]::text[],
         token_expires_at = NULL,
         updated_at = v_now
   WHERE id = _connection_id;
END;
$$;

REVOKE ALL ON FUNCTION public.meta_disconnect_local(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meta_disconnect_local(uuid) TO service_role;
