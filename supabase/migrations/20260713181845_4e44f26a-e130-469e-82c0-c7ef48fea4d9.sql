BEGIN;

REVOKE INSERT, UPDATE, DELETE ON public.social_posts         FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.social_post_targets  FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.meta_connections     FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.meta_accounts        FROM anon, authenticated;
REVOKE ALL                     ON public.meta_credentials    FROM anon, authenticated;

GRANT SELECT ON public.social_posts         TO authenticated;
GRANT SELECT ON public.social_post_targets  TO authenticated;
GRANT SELECT ON public.meta_connections     TO authenticated;
GRANT SELECT ON public.meta_accounts        TO authenticated;

GRANT ALL ON public.social_posts        TO service_role;
GRANT ALL ON public.social_post_targets TO service_role;
GRANT ALL ON public.meta_connections    TO service_role;
GRANT ALL ON public.meta_accounts       TO service_role;
GRANT ALL ON public.meta_credentials    TO service_role;

CREATE OR REPLACE FUNCTION public.social_post_cancel(p_post_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.social_posts;
  v_cancelled uuid[] := ARRAY[]::uuid[];
  v_skipped   uuid[] := ARRAY[]::uuid[];
  v_in_flight int := 0;
  v_now timestamptz := now();
  v_new_parent text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_manage_social_post(p_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_post FROM public.social_posts WHERE id = p_post_id FOR UPDATE;
  IF v_post.id IS NULL THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_post.status IN ('published','cancelled') THEN
    RAISE EXCEPTION 'Post is already %', v_post.status USING ERRCODE = '55000';
  END IF;

  WITH updated AS (
    UPDATE public.social_post_targets
       SET status = 'cancelled',
           locked_at = NULL,
           locked_by = NULL,
           updated_at = v_now
     WHERE social_post_id = p_post_id
       AND status IN ('scheduled','retry_wait','failed')
    RETURNING id
  )
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]) INTO v_cancelled FROM updated;

  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]),
         count(*) FILTER (WHERE status = 'publishing')::int
    INTO v_skipped, v_in_flight
    FROM public.social_post_targets
   WHERE social_post_id = p_post_id
     AND status NOT IN ('cancelled','published');

  IF v_in_flight = 0 THEN
    IF EXISTS (SELECT 1 FROM public.social_post_targets
                WHERE social_post_id = p_post_id
                  AND status = 'published') THEN
      v_new_parent := 'partially_published';
    ELSE
      v_new_parent := 'cancelled';
    END IF;
    UPDATE public.social_posts
       SET status = v_new_parent,
           cancelled_at = CASE WHEN v_new_parent = 'cancelled'
                               THEN COALESCE(cancelled_at, v_now) ELSE cancelled_at END,
           updated_at = v_now,
           updated_by = v_uid
     WHERE id = p_post_id;
  ELSE
    v_new_parent := v_post.status;
  END IF;

  RETURN jsonb_build_object(
    'post_id', p_post_id,
    'cancelled_target_ids', to_jsonb(v_cancelled),
    'skipped_target_ids',   to_jsonb(v_skipped),
    'in_flight_count',      v_in_flight,
    'parent_status',        v_new_parent
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.social_post_reschedule(
  p_post_id uuid,
  p_new_utc timestamptz,
  p_new_tz  text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.social_posts;
  v_now timestamptz := now();
  v_updated_targets int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_manage_social_post(p_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;
  IF p_new_utc IS NULL OR p_new_utc < v_now + interval '60 seconds' THEN
    RAISE EXCEPTION 'New time must be at least 60 seconds in the future' USING ERRCODE = '22023';
  END IF;
  IF p_new_tz IS NULL OR length(trim(p_new_tz)) = 0 THEN
    RAISE EXCEPTION 'Timezone is required' USING ERRCODE = '22023';
  END IF;
  BEGIN
    PERFORM v_now AT TIME ZONE p_new_tz;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Invalid IANA timezone: %', p_new_tz USING ERRCODE = '22023';
  END;

  SELECT * INTO v_post FROM public.social_posts WHERE id = p_post_id FOR UPDATE;
  IF v_post.id IS NULL THEN
    RAISE EXCEPTION 'Post not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_post.status NOT IN ('scheduled','failed','partially_published') THEN
    RAISE EXCEPTION 'Cannot reschedule a % post', v_post.status USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM public.social_post_targets
             WHERE social_post_id = p_post_id AND status = 'publishing') THEN
    RAISE EXCEPTION 'Some destinations are currently publishing' USING ERRCODE = '55000';
  END IF;

  UPDATE public.social_posts
     SET scheduled_at = p_new_utc,
         scheduled_timezone = p_new_tz,
         status = CASE WHEN status = 'failed' THEN 'scheduled' ELSE status END,
         updated_at = v_now,
         updated_by = v_uid,
         last_error = NULL
   WHERE id = p_post_id;

  WITH upd AS (
    UPDATE public.social_post_targets
       SET next_attempt_at = p_new_utc,
           status = CASE WHEN status IN ('failed','retry_wait') THEN 'scheduled' ELSE status END,
           last_error = NULL,
           updated_at = v_now
     WHERE social_post_id = p_post_id
       AND status IN ('scheduled','retry_wait','failed')
    RETURNING id
  )
  SELECT count(*)::int INTO v_updated_targets FROM upd;

  RETURN jsonb_build_object(
    'post_id', p_post_id,
    'scheduled_at', p_new_utc,
    'scheduled_timezone', p_new_tz,
    'targets_updated', v_updated_targets
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.social_post_target_retry(p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_target public.social_post_targets;
  v_post_id uuid;
  v_post public.social_posts;
  v_now timestamptz := now();
  v_new_parent text;
  v_published_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target FROM public.social_post_targets WHERE id = p_target_id FOR UPDATE;
  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Target not found' USING ERRCODE = 'P0002';
  END IF;
  v_post_id := v_target.social_post_id;
  IF NOT public.can_manage_social_post(v_post_id, v_uid) THEN
    RAISE EXCEPTION 'Not authorized to manage this post' USING ERRCODE = '42501';
  END IF;
  IF v_target.status <> 'failed' THEN
    RAISE EXCEPTION 'Only failed targets can be retried (current: %)', v_target.status USING ERRCODE = '55000';
  END IF;

  UPDATE public.social_post_targets
     SET status = 'scheduled',
         next_attempt_at = v_now,
         locked_at = NULL,
         locked_by = NULL,
         last_error = NULL,
         meta_error_code = NULL,
         meta_error_subcode = NULL,
         attempt_count = 0,
         updated_at = v_now
   WHERE id = p_target_id;

  SELECT * INTO v_post FROM public.social_posts WHERE id = v_post_id FOR UPDATE;
  SELECT count(*)::int INTO v_published_count
    FROM public.social_post_targets
   WHERE social_post_id = v_post_id AND status = 'published';

  IF v_post.status IN ('failed') THEN
    v_new_parent := CASE WHEN v_published_count > 0 THEN 'partially_published' ELSE 'scheduled' END;
    UPDATE public.social_posts
       SET status = v_new_parent,
           last_error = NULL,
           updated_at = v_now,
           updated_by = v_uid
     WHERE id = v_post_id;
  ELSE
    v_new_parent := v_post.status;
  END IF;

  RETURN jsonb_build_object(
    'target_id', p_target_id,
    'target_status', 'scheduled',
    'parent_status', v_new_parent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.social_post_cancel(uuid)                       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.social_post_reschedule(uuid, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.social_post_target_retry(uuid)                 FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.social_post_cancel(uuid)                        TO authenticated;
GRANT EXECUTE ON FUNCTION public.social_post_reschedule(uuid, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.social_post_target_retry(uuid)                  TO authenticated;

COMMIT;