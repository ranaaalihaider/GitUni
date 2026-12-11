-- Migration: 202612110001_module13_platform_admin.sql
-- Module 13: Platform Administration (FE-1..FE-4, FR13.1..FR13.4, ER-25..ER-28, BO-10)
-- Enforces TD-13 (allow-listed SECURITY DEFINER RPCs under caller JWT), SECR-40..SECR-58, RL-ADM-01..22.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TYPE public.auth_event_type ADD VALUE IF NOT EXISTS 'admin_access_denied';

DO $$ BEGIN
  CREATE TYPE public.admin_action AS ENUM (
    'user_disabled',
    'user_enabled',
    'user_email_revealed',
    'job_diagnostic_viewed',
    'diagnostic_guard_triggered',
    'audit_exported',
    'admin_role_granted',
    'admin_role_revoked',
    'auth_sync_retried'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Append-only, tamper-evident administrative audit log (no FKs so audit survives account deletions)
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL CHECK (source IN ('admin_ui', 'sql', 'system')),
  actor_user_id uuid,
  actor_label text NOT NULL,
  action public.admin_action NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('user', 'job', 'role', 'audit')),
  target_user_id uuid,
  target_id text,
  target_label text,
  reason_code text,
  reason_text text CHECK (reason_text IS NULL OR char_length(reason_text) <= 500),
  before_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  request_id text,
  ip_hash text,
  user_agent_family text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash text NOT NULL DEFAULT 'GENESIS',
  row_hash text NOT NULL DEFAULT ''
);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_audit_log FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_admin_audit_created_seq
  ON public.admin_audit_log (created_at DESC, seq DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_target_created
  ON public.admin_audit_log (target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor_created
  ON public.admin_audit_log (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_action_created
  ON public.admin_audit_log (action, created_at DESC);

-- Operational indexes for admin monitoring (ADM-PER-1..4)
CREATE INDEX IF NOT EXISTS idx_analysis_jobs_created_id
  ON public.analysis_jobs (created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_analysis_jobs_status_finished
  ON public.analysis_jobs (status, finished_at DESC);
CREATE INDEX IF NOT EXISTS idx_analysis_jobs_failed_code
  ON public.analysis_jobs (failure_code) WHERE status = 'failed';
CREATE INDEX IF NOT EXISTS idx_profiles_created_id
  ON public.profiles (created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_profiles_status_created
  ON public.profiles (account_status, created_at DESC);

-- 2. Hash-chain and immutability helpers/triggers for admin_audit_log
CREATE OR REPLACE FUNCTION public._admin_compute_audit_hash(
  p_prev_hash text,
  p_id uuid,
  p_seq bigint,
  p_created_at timestamptz,
  p_source text,
  p_actor_user_id uuid,
  p_actor_label text,
  p_action public.admin_action,
  p_target_type text,
  p_target_user_id uuid,
  p_target_id text,
  p_target_label text,
  p_reason_code text,
  p_reason_text text,
  p_before_state jsonb,
  p_after_state jsonb,
  p_request_id text,
  p_ip_hash text,
  p_user_agent_family text,
  p_meta jsonb
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT encode(
    extensions.digest(
      convert_to(
        COALESCE(p_prev_hash, 'GENESIS') || '|' || jsonb_build_object(
          'id', p_id,
          'seq', p_seq,
          'created_at', to_char(p_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'source', p_source,
          'actor_user_id', p_actor_user_id,
          'actor_label', p_actor_label,
          'action', p_action::text,
          'target_type', p_target_type,
          'target_user_id', p_target_user_id,
          'target_id', p_target_id,
          'target_label', p_target_label,
          'reason_code', p_reason_code,
          'reason_text', p_reason_text,
          'before_state', COALESCE(p_before_state, '{}'::jsonb),
          'after_state', COALESCE(p_after_state, '{}'::jsonb),
          'request_id', p_request_id,
          'ip_hash', p_ip_hash,
          'user_agent_family', p_user_agent_family,
          'meta', COALESCE(p_meta, '{}'::jsonb)
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
$$;

CREATE OR REPLACE FUNCTION public._admin_audit_chain_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('admin_audit_chain'));
  SELECT row_hash INTO v_prev
  FROM public.admin_audit_log
  ORDER BY seq DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(v_prev, 'GENESIS');
  NEW.row_hash := public._admin_compute_audit_hash(
    NEW.prev_hash, NEW.id, NEW.seq, NEW.created_at, NEW.source,
    NEW.actor_user_id, NEW.actor_label, NEW.action, NEW.target_type,
    NEW.target_user_id, NEW.target_id, NEW.target_label,
    NEW.reason_code, NEW.reason_text, NEW.before_state, NEW.after_state,
    NEW.request_id, NEW.ip_hash, NEW.user_agent_family, NEW.meta
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_chain ON public.admin_audit_log;
CREATE TRIGGER trg_admin_audit_chain
  BEFORE INSERT ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public._admin_audit_chain_before_insert();

CREATE OR REPLACE FUNCTION public._admin_audit_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_log is append-only' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_no_update_delete ON public.admin_audit_log;
CREATE TRIGGER trg_admin_audit_no_update_delete
  BEFORE UPDATE OR DELETE ON public.admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION public._admin_audit_immutable();

DROP TRIGGER IF EXISTS trg_admin_audit_no_truncate ON public.admin_audit_log;
CREATE TRIGGER trg_admin_audit_no_truncate
  BEFORE TRUNCATE ON public.admin_audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public._admin_audit_immutable();

-- 3. Internal-only audit writer
CREATE OR REPLACE FUNCTION public._admin_audit_write(
  p_source text,
  p_actor_user_id uuid,
  p_actor_label text,
  p_action public.admin_action,
  p_target_type text,
  p_target_user_id uuid,
  p_target_id text,
  p_target_label text,
  p_reason_code text,
  p_reason_text text,
  p_before_state jsonb,
  p_after_state jsonb,
  p_ctx jsonb,
  p_meta jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.admin_audit_log (
    source, actor_user_id, actor_label, action, target_type,
    target_user_id, target_id, target_label,
    reason_code, reason_text, before_state, after_state,
    request_id, ip_hash, user_agent_family, meta
  )
  VALUES (
    p_source, p_actor_user_id, p_actor_label, p_action, p_target_type,
    p_target_user_id, p_target_id, p_target_label,
    p_reason_code, p_reason_text,
    COALESCE(p_before_state, '{}'::jsonb),
    COALESCE(p_after_state, '{}'::jsonb),
    NULLIF(COALESCE(p_ctx->>'request_id', ''), ''),
    NULLIF(COALESCE(p_ctx->>'ip_hash', ''), ''),
    NULLIF(COALESCE(p_ctx->>'ua_family', ''), ''),
    COALESCE(p_meta, '{}'::jsonb)
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public._admin_audit_write(text, uuid, text, public.admin_action, text, uuid, text, text, text, text, jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- 4. Trigger auditing direct SQL/script role grants & revokes on user_roles
CREATE OR REPLACE FUNCTION public.audit_user_roles_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_role text;
  v_action public.admin_action;
  v_username text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_uid := NEW.user_id;
    v_role := NEW.role::text;
    v_action := 'admin_role_granted';
  ELSE
    v_uid := OLD.user_id;
    v_role := OLD.role::text;
    v_action := 'admin_role_revoked';
  END IF;

  SELECT COALESCE(p.username::text, left(v_uid::text, 8)) INTO v_username
  FROM public.profiles p WHERE p.id = v_uid;

  PERFORM public._admin_audit_write(
    'sql',
    NULL,
    'sql:' || current_user,
    v_action,
    'role',
    v_uid,
    v_uid::text,
    COALESCE(v_username, left(v_uid::text, 8)),
    NULL,
    NULL,
    CASE WHEN TG_OP = 'DELETE' THEN jsonb_build_object('role', v_role) ELSE '{}'::jsonb END,
    CASE WHEN TG_OP = 'INSERT' THEN jsonb_build_object('role', v_role) ELSE '{}'::jsonb END,
    '{}'::jsonb,
    jsonb_build_object('role', v_role)
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_user_roles ON public.user_roles;
CREATE TRIGGER trg_audit_user_roles
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.audit_user_roles_change();

-- 5. Close foundation gaps G-3 & G-4 in queue functions
CREATE OR REPLACE FUNCTION public.claim_next_job(p_worker_id text)
RETURNS SETOF public.analysis_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_job_id uuid;
BEGIN
  SELECT j.id INTO v_job_id
  FROM public.analysis_jobs j
  WHERE j.status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = j.user_id AND p.account_status = 'active'
    )
  ORDER BY j.queued_at ASC
  FOR UPDATE OF j SKIP LOCKED
  LIMIT 1;

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.analysis_jobs
  SET
    status = 'processing',
    stage = 'retrieving',
    progress = 5,
    worker_id = p_worker_id,
    started_at = COALESCE(started_at, now()),
    heartbeat_at = now()
  WHERE id = v_job_id
  RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.reap_stale_jobs(p_stale_seconds integer DEFAULT 120)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reset integer := 0;
  v_failed integer := 0;
  v_rec record;
BEGIN
  UPDATE public.analysis_jobs
  SET
    status = 'pending',
    stage = 'queued',
    progress = 0,
    attempt = attempt + 1,
    worker_id = NULL,
    heartbeat_at = NULL
  WHERE status = 'processing'
    AND heartbeat_at < now() - make_interval(secs => p_stale_seconds)
    AND attempt < 3;
  GET DIAGNOSTICS v_reset = ROW_COUNT;

  FOR v_rec IN
    UPDATE public.analysis_jobs
    SET
      status = 'failed',
      stage = 'failed',
      failure_code = 'WORKER_LOST',
      failure_message = 'Analysis worker stopped responding. You can safely retry this analysis.',
      is_retriable = true,
      finished_at = now()
    WHERE status = 'processing'
      AND heartbeat_at < now() - make_interval(secs => p_stale_seconds)
      AND attempt >= 3
    RETURNING id, attempt, worker_id, extractor_version
  LOOP
    v_failed := v_failed + 1;
    INSERT INTO public.analysis_job_diagnostics (job_id, diagnostic)
    VALUES (
      v_rec.id,
      jsonb_build_object(
        'schema', 'job_diagnostic/1',
        'failure_code', 'WORKER_LOST',
        'stage', 'processing',
        'error_class', 'TimeoutError',
        'retriable', true,
        'attempt', v_rec.attempt,
        'max_attempts', 3,
        'occurred_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'worker', jsonb_build_object(
          'id', COALESCE(left(v_rec.worker_id, 24), 'unknown'),
          'extractor_version', COALESCE(v_rec.extractor_version, '1.0.0')
        ),
        'message', 'Worker heartbeat expired past stale threshold.',
        'redaction', jsonb_build_object('rules_hit', 0, 'guard_hit', false, 'truncated', false)
      )
    )
    ON CONFLICT (job_id) DO NOTHING;

    INSERT INTO public.analysis_job_events (job_id, stage, level, code, message, data)
    VALUES (
      v_rec.id,
      'failed',
      'error',
      'WORKER_LOST',
      'Analysis worker stopped responding. You can safely retry this analysis.',
      jsonb_build_object('code', 'WORKER_LOST', 'stale_seconds', p_stale_seconds)
    );
  END LOOP;

  RETURN v_reset + v_failed;
END;
$$;

-- 6. Pure masking / authority helpers
CREATE OR REPLACE FUNCTION public._admin_mask_email(p_email text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_at integer;
  v_local text;
  v_domain text;
  v_prefix text;
BEGIN
  IF p_email IS NULL OR btrim(p_email) = '' THEN
    RETURN '***';
  END IF;
  v_at := position('@' IN p_email);
  IF v_at <= 1 THEN
    RETURN '***';
  END IF;
  v_local := left(p_email, v_at - 1);
  v_domain := substring(p_email FROM v_at + 1);
  v_prefix := CASE WHEN char_length(v_local) <= 1 THEN v_local ELSE left(v_local, 2) END;
  RETURN v_prefix || '***@' || v_domain;
END;
$$;

CREATE OR REPLACE FUNCTION public._admin_repo_label(
  p_repo_id uuid,
  p_full_name text,
  p_is_private boolean
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_is_private THEN 'private · ' || left(p_repo_id::text, 8)
    ELSE COALESCE(p_full_name, left(p_repo_id::text, 8))
  END;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_assert()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assert() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assert() TO authenticated;

-- 7. User administration RPCs (FE-1)
CREATE OR REPLACE FUNCTION public.admin_user_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_res jsonb;
BEGIN
  PERFORM public.admin_assert();

  SELECT jsonb_build_object(
    'total', COUNT(*),
    'active', COUNT(*) FILTER (WHERE p.account_status = 'active'),
    'disabled', COUNT(*) FILTER (WHERE p.account_status = 'disabled'),
    'unverified', COUNT(*) FILTER (WHERE u.email_confirmed_at IS NULL),
    'onboarding_incomplete', COUNT(*) FILTER (WHERE NOT p.onboarding_completed),
    'admins', COUNT(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'system_admin'
    )),
    'by_category', jsonb_build_object(
      'student', COUNT(*) FILTER (WHERE p.category = 'student'),
      'developer', COUNT(*) FILTER (WHERE p.category = 'developer'),
      'recruiter', COUNT(*) FILTER (WHERE p.category = 'recruiter'),
      'none', COUNT(*) FILTER (WHERE p.category IS NULL)
    ),
    'new_7d', COUNT(*) FILTER (WHERE p.created_at >= now() - interval '7 days'),
    'new_30d', COUNT(*) FILTER (WHERE p.created_at >= now() - interval '30 days'),
    'github_active', COUNT(*) FILTER (WHERE EXISTS (
      SELECT 1 FROM public.github_connections gc WHERE gc.user_id = p.id AND gc.status = 'active'
    ))
  ) INTO v_res
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_user_stats() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_users(
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_admin boolean DEFAULT NULL,
  p_verified boolean DEFAULT NULL,
  p_github text DEFAULT NULL,
  p_sort text DEFAULT 'created_at',
  p_dir text DEFAULT 'desc',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_search text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_sort text := COALESCE(NULLIF(btrim(p_sort), ''), 'created_at');
  v_dir text := lower(COALESCE(NULLIF(btrim(p_dir), ''), 'desc'));
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_size integer := COALESCE(p_page_size, 25);
  v_total bigint;
  v_items jsonb;
BEGIN
  PERFORM public.admin_assert();

  IF v_size < 1 OR v_size > 100 THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF v_sort NOT IN ('created_at', 'last_sign_in_at', 'username', 'jobs_failed_30d') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF v_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('active', 'disabled') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_category IS NOT NULL AND p_category NOT IN ('student', 'developer', 'recruiter', 'none') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_github IS NOT NULL AND p_github NOT IN ('active', 'revoked', 'disconnected', 'error', 'none') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;

  WITH base AS (
    SELECT
      p.id,
      p.username::text AS username,
      p.display_name,
      p.category::text AS category,
      p.account_status::text AS account_status,
      (
        SELECT a.created_at FROM public.admin_audit_log a
        WHERE a.target_user_id = p.id AND a.action IN ('user_disabled', 'user_enabled')
        ORDER BY a.seq DESC LIMIT 1
      ) AS status_changed_at,
      EXISTS (
        SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'system_admin'
      ) AS is_admin,
      u.email AS raw_email,
      public._admin_mask_email(u.email) AS email_masked,
      (u.email_confirmed_at IS NOT NULL) AS email_verified,
      p.onboarding_completed,
      COALESCE(gc.status::text, 'none') AS github_status,
      COALESCE(gc.private_access_granted, false) AS private_access_granted,
      p.created_at,
      u.last_sign_in_at,
      (SELECT COUNT(*)::int FROM public.repositories r WHERE r.owner_user_id = p.id) AS repo_count,
      (SELECT COUNT(*)::int FROM public.analysis_jobs j WHERE j.user_id = p.id) AS jobs_total,
      (
        SELECT COUNT(*)::int FROM public.analysis_jobs j
        WHERE j.user_id = p.id AND j.status = 'failed' AND j.created_at >= now() - interval '30 days'
      ) AS jobs_failed_30d
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    LEFT JOIN public.github_connections gc ON gc.user_id = p.id
  ),
  filtered AS (
    SELECT * FROM base b
    WHERE (p_status IS NULL OR b.account_status = p_status)
      AND (
        p_category IS NULL
        OR (p_category = 'none' AND b.category IS NULL)
        OR b.category = p_category
      )
      AND (p_admin IS NULL OR b.is_admin = p_admin)
      AND (p_verified IS NULL OR b.email_verified = p_verified)
      AND (p_github IS NULL OR b.github_status = p_github)
      AND (
        v_search IS NULL
        OR (
          CASE
            WHEN position('@' IN v_search) > 0 THEN lower(COALESCE(b.raw_email, '')) = lower(v_search)
            ELSE lower(COALESCE(b.username, '')) LIKE lower(v_search) || '%'
              OR lower(COALESCE(b.display_name, '')) LIKE lower(v_search) || '%'
          END
        )
      )
  ),
  paged AS (
    SELECT * FROM filtered
    ORDER BY
      CASE WHEN v_sort = 'created_at' AND v_dir = 'desc' THEN created_at END DESC NULLS LAST,
      CASE WHEN v_sort = 'created_at' AND v_dir = 'asc' THEN created_at END ASC NULLS LAST,
      CASE WHEN v_sort = 'last_sign_in_at' AND v_dir = 'desc' THEN last_sign_in_at END DESC NULLS LAST,
      CASE WHEN v_sort = 'last_sign_in_at' AND v_dir = 'asc' THEN last_sign_in_at END ASC NULLS LAST,
      CASE WHEN v_sort = 'username' AND v_dir = 'desc' THEN lower(COALESCE(username, '')) END DESC NULLS LAST,
      CASE WHEN v_sort = 'username' AND v_dir = 'asc' THEN lower(COALESCE(username, '')) END ASC NULLS LAST,
      CASE WHEN v_sort = 'jobs_failed_30d' AND v_dir = 'desc' THEN jobs_failed_30d END DESC NULLS LAST,
      CASE WHEN v_sort = 'jobs_failed_30d' AND v_dir = 'asc' THEN jobs_failed_30d END ASC NULLS LAST,
      id DESC
    LIMIT v_size OFFSET (v_page - 1) * v_size
  )
  SELECT
    (SELECT COUNT(*) FROM filtered),
    COALESCE(
      (
        SELECT jsonb_agg(jsonb_build_object(
          'id', id,
          'username', username,
          'display_name', display_name,
          'category', category,
          'account_status', account_status,
          'status_changed_at', status_changed_at,
          'is_admin', is_admin,
          'email_masked', email_masked,
          'email_verified', email_verified,
          'onboarding_completed', onboarding_completed,
          'github_status', github_status,
          'private_access_granted', private_access_granted,
          'created_at', created_at,
          'last_sign_in_at', last_sign_in_at,
          'repo_count', repo_count,
          'jobs_total', jobs_total,
          'jobs_failed_30d', jobs_failed_30d
        ))
        FROM paged
      ),
      '[]'::jsonb
    )
  INTO v_total, v_items;

  RETURN jsonb_build_object(
    'items', v_items,
    'page', v_page,
    'page_size', v_size,
    'total', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users(text, text, text, boolean, boolean, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, boolean, boolean, text, text, text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_user(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
BEGIN
  PERFORM public.admin_assert();

  SELECT jsonb_build_object(
    'id', p.id,
    'username', p.username::text,
    'display_name', p.display_name,
    'category', p.category::text,
    'account_status', p.account_status::text,
    'status_changed_at', (
      SELECT a.created_at FROM public.admin_audit_log a
      WHERE a.target_user_id = p.id AND a.action IN ('user_disabled', 'user_enabled')
      ORDER BY a.seq DESC LIMIT 1
    ),
    'is_admin', EXISTS (
      SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role = 'system_admin'
    ),
    'email_masked', public._admin_mask_email(u.email),
    'email_verified', (u.email_confirmed_at IS NOT NULL),
    'onboarding_completed', p.onboarding_completed,
    'github_status', COALESCE(gc.status::text, 'none'),
    'private_access_granted', COALESCE(gc.private_access_granted, false),
    'created_at', p.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'repo_count', (SELECT COUNT(*)::int FROM public.repositories r WHERE r.owner_user_id = p.id),
    'jobs_total', (SELECT COUNT(*)::int FROM public.analysis_jobs j WHERE j.user_id = p.id),
    'jobs_failed_30d', (
      SELECT COUNT(*)::int FROM public.analysis_jobs j
      WHERE j.user_id = p.id AND j.status = 'failed' AND j.created_at >= now() - interval '30 days'
    ),
    'recent_auth_events', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'event', ae.event::text,
        'created_at', ae.created_at,
        'user_agent_family', ae.user_agent_family
      ))
      FROM (
        SELECT event, created_at, user_agent_family
        FROM public.auth_events
        WHERE user_id = p.id
        ORDER BY created_at DESC
        LIMIT 20
      ) ae
    ), '[]'::jsonb),
    'job_counts', (
      SELECT jsonb_build_object(
        'pending', COUNT(*) FILTER (WHERE status = 'pending'),
        'processing', COUNT(*) FILTER (WHERE status = 'processing'),
        'completed', COUNT(*) FILTER (WHERE status = 'completed'),
        'failed', COUNT(*) FILTER (WHERE status = 'failed')
      )
      FROM public.analysis_jobs WHERE user_id = p.id
    ),
    'admin_actions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', a.id,
        'seq', a.seq,
        'created_at', a.created_at,
        'source', a.source,
        'actor_label', a.actor_label,
        'action', a.action::text,
        'target_type', a.target_type,
        'target_label', a.target_label,
        'reason_code', a.reason_code,
        'reason_text', a.reason_text,
        'before_state', a.before_state,
        'after_state', a.after_state,
        'meta', a.meta
      ))
      FROM (
        SELECT * FROM public.admin_audit_log
        WHERE target_user_id = p.id
        ORDER BY seq DESC
        LIMIT 20
      ) a
    ), '[]'::jsonb)
  ) INTO v_item
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  LEFT JOIN public.github_connections gc ON gc.user_id = p.id
  WHERE p.id = p_user_id;

  IF v_item IS NULL THEN
    RAISE EXCEPTION 'ADMIN_TARGET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  RETURN v_item;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reveal_user_email(
  p_user_id uuid,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_target_label text;
  v_actor_label text;
BEGIN
  PERFORM public.admin_assert();

  SELECT u.email, COALESCE(p.username::text, left(p.id::text, 8))
  INTO v_email, v_target_label
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_user_id;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'ADMIN_TARGET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = auth.uid();

  PERFORM public._admin_audit_write(
    'admin_ui', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
    'user_email_revealed', 'user', p_user_id, p_user_id::text, v_target_label,
    NULL, NULL, '{}'::jsonb, '{}'::jsonb, p_ctx, '{}'::jsonb
  );

  RETURN jsonb_build_object('email', v_email);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reveal_user_email(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reveal_user_email(uuid, jsonb) TO authenticated;

-- 8. Account enable/disable RPC (FE-2)
CREATE OR REPLACE FUNCTION public.admin_set_account_status(
  p_target uuid,
  p_new_status public.account_status,
  p_reason_code text,
  p_reason_text text,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_label text;
  v_target_username text;
  v_prev public.account_status;
  v_is_target_admin boolean;
  v_clean_reason text;
  v_cancelled integer := 0;
  v_audit_id uuid;
  v_allowed_codes text[] := ARRAY[
    'policy_violation', 'abuse_or_spam', 'security_concern', 'user_request',
    'inactive_cleanup', 'reinstated_after_review', 'error_correction', 'other'
  ];
BEGIN
  PERFORM public.admin_assert();

  IF p_target = v_actor THEN
    RAISE EXCEPTION 'ADMIN_SELF_ACTION_FORBIDDEN' USING ERRCODE = 'P0001';
  END IF;

  IF p_reason_code IS NULL OR NOT (p_reason_code = ANY(v_allowed_codes)) THEN
    RAISE EXCEPTION 'ADMIN_REASON_INVALID' USING ERRCODE = 'P0001';
  END IF;

  v_clean_reason := btrim(regexp_replace(COALESCE(p_reason_text, ''), '[[:cntrl:]]', ' ', 'g'));
  IF char_length(v_clean_reason) < 10 OR char_length(v_clean_reason) > 500 THEN
    RAISE EXCEPTION 'ADMIN_REASON_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  SELECT p.account_status, COALESCE(p.username::text, left(p.id::text, 8))
  INTO v_prev, v_target_username
  FROM public.profiles p
  WHERE p.id = p_target
  FOR UPDATE;

  IF v_prev IS NULL THEN
    RAISE EXCEPTION 'ADMIN_TARGET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_target AND ur.role = 'system_admin'
  ) INTO v_is_target_admin;

  IF v_is_target_admin THEN
    RAISE EXCEPTION 'ADMIN_TARGET_PROTECTED' USING ERRCODE = 'P0001';
  END IF;

  IF v_prev = p_new_status THEN
    RETURN jsonb_build_object(
      'changed', false,
      'previous', v_prev::text,
      'current', v_prev::text,
      'cancelled_jobs', 0,
      'audit_id', NULL
    );
  END IF;

  UPDATE public.profiles
  SET account_status = p_new_status
  WHERE id = p_target;

  IF p_new_status = 'disabled' THEN
    UPDATE public.analysis_jobs
    SET
      status = 'failed',
      stage = 'failed',
      failure_code = 'ACCOUNT_DISABLED',
      failure_message = 'Analysis cancelled because the account was disabled.',
      is_retriable = true,
      finished_at = now()
    WHERE user_id = p_target AND status = 'pending';
    GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  END IF;

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = v_actor;

  v_audit_id := public._admin_audit_write(
    'admin_ui',
    v_actor,
    COALESCE(v_actor_label, left(v_actor::text, 8)),
    CASE WHEN p_new_status = 'disabled' THEN 'user_disabled'::public.admin_action ELSE 'user_enabled'::public.admin_action END,
    'user',
    p_target,
    p_target::text,
    v_target_username,
    p_reason_code,
    v_clean_reason,
    jsonb_build_object('account_status', v_prev::text),
    jsonb_build_object('account_status', p_new_status::text),
    p_ctx,
    jsonb_build_object('cancelled_jobs', v_cancelled)
  );

  RETURN jsonb_build_object(
    'changed', true,
    'previous', v_prev::text,
    'current', p_new_status::text,
    'cancelled_jobs', v_cancelled,
    'audit_id', v_audit_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_account_status(uuid, public.account_status, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_account_status(uuid, public.account_status, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_auth_sync_retry(
  p_target uuid,
  p_outcome text,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_label text;
  v_target_label text;
  v_status text;
  v_audit_id uuid;
BEGIN
  PERFORM public.admin_assert();

  IF p_outcome NOT IN ('ok', 'failed') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;

  SELECT p.account_status::text, COALESCE(p.username::text, left(p.id::text, 8))
  INTO v_status, v_target_label
  FROM public.profiles p WHERE p.id = p_target;

  IF v_status IS NULL THEN
    RAISE EXCEPTION 'ADMIN_TARGET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = auth.uid();

  v_audit_id := public._admin_audit_write(
    'admin_ui', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
    'auth_sync_retried', 'user', p_target, p_target::text, v_target_label,
    NULL, NULL, '{}'::jsonb, jsonb_build_object('account_status', v_status),
    p_ctx, jsonb_build_object('auth_sync', p_outcome)
  );

  RETURN jsonb_build_object('audit_id', v_audit_id, 'account_status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_auth_sync_retry(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_auth_sync_retry(uuid, text, jsonb) TO authenticated;

-- 9. Job monitoring & failure inspection RPCs (FE-3 & FE-4)
CREATE OR REPLACE FUNCTION public.admin_job_summary(
  p_window_hours integer DEFAULT 24,
  p_stale_seconds integer DEFAULT 120,
  p_stuck_minutes integer DEFAULT 15,
  p_backlog_minutes integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_win integer := GREATEST(1, LEAST(720, COALESCE(p_window_hours, 24)));
  v_stale integer := GREATEST(10, COALESCE(p_stale_seconds, 120));
  v_stuck integer := GREATEST(1, COALESCE(p_stuck_minutes, 15));
  v_backlog integer := GREATEST(1, COALESCE(p_backlog_minutes, 10));
  v_pending integer;
  v_processing integer;
  v_completed integer;
  v_failed integer;
  v_oldest_pending numeric;
  v_stale_count integer;
  v_stuck_count integer;
  v_failed_win integer;
  v_completed_win integer;
  v_failure_rate numeric;
  v_p50 numeric;
  v_p90 numeric;
  v_retriable_failed integer;
  v_worker_lost_win integer;
  v_recent_worker_activity boolean;
  v_workers jsonb;
  v_health text;
BEGIN
  PERFORM public.admin_assert();

  SELECT
    COUNT(*) FILTER (WHERE status = 'pending'),
    COUNT(*) FILTER (WHERE status = 'processing'),
    COUNT(*) FILTER (WHERE status = 'completed'),
    COUNT(*) FILTER (WHERE status = 'failed'),
    EXTRACT(EPOCH FROM (now() - MIN(queued_at) FILTER (WHERE status = 'pending'))),
    COUNT(*) FILTER (
      WHERE status = 'processing'
        AND heartbeat_at IS NOT NULL
        AND heartbeat_at < now() - make_interval(secs => v_stale)
    ),
    COUNT(*) FILTER (
      WHERE (status = 'processing' AND started_at IS NOT NULL AND started_at < now() - make_interval(mins => v_stuck))
         OR (status = 'pending' AND queued_at < now() - make_interval(mins => v_backlog))
    ),
    COUNT(*) FILTER (WHERE status = 'failed' AND finished_at >= now() - make_interval(hours => v_win)),
    COUNT(*) FILTER (WHERE status = 'completed' AND finished_at >= now() - make_interval(hours => v_win)),
    COUNT(*) FILTER (WHERE status = 'failed' AND is_retriable),
    COUNT(*) FILTER (WHERE status = 'failed' AND failure_code = 'WORKER_LOST' AND finished_at >= now() - make_interval(hours => v_win))
  INTO
    v_pending, v_processing, v_completed, v_failed,
    v_oldest_pending, v_stale_count, v_stuck_count,
    v_failed_win, v_completed_win, v_retriable_failed, v_worker_lost_win
  FROM public.analysis_jobs;

  SELECT
    percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000.0),
    percentile_cont(0.9) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000.0)
  INTO v_p50, v_p90
  FROM public.analysis_jobs
  WHERE status = 'completed'
    AND started_at IS NOT NULL
    AND finished_at IS NOT NULL
    AND finished_at >= now() - make_interval(hours => v_win);

  SELECT EXISTS (
    SELECT 1 FROM public.analysis_jobs
    WHERE (heartbeat_at IS NOT NULL AND heartbeat_at >= now() - make_interval(secs => v_stale))
       OR (started_at IS NOT NULL AND started_at >= now() - make_interval(secs => v_stale))
  ) INTO v_recent_worker_activity;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'worker_short', left(worker_id, 16),
    'last_heartbeat_age_s', GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - MAX(COALESCE(heartbeat_at, started_at)))))::int),
    'jobs', COUNT(*)::int
  )), '[]'::jsonb)
  INTO v_workers
  FROM public.analysis_jobs
  WHERE worker_id IS NOT NULL
    AND COALESCE(heartbeat_at, started_at) >= now() - interval '15 minutes'
  GROUP BY worker_id;

  v_failure_rate := CASE
    WHEN (v_completed_win + v_failed_win) > 0
    THEN ROUND((v_failed_win::numeric / (v_completed_win + v_failed_win)::numeric), 4)
    ELSE 0
  END;

  IF v_pending > 0 AND NOT v_recent_worker_activity THEN
    v_health := 'down';
  ELSIF v_stale_count > 0
     OR COALESCE(v_oldest_pending, 0) > (v_backlog * 60)
     OR ((v_completed_win + v_failed_win) >= 10 AND v_failure_rate > 0.30) THEN
    v_health := 'degraded';
  ELSE
    v_health := 'healthy';
  END IF;

  RETURN jsonb_build_object(
    'window_hours', v_win,
    'counts', jsonb_build_object(
      'pending', v_pending,
      'processing', v_processing,
      'completed', v_completed,
      'failed', v_failed
    ),
    'oldest_pending_age_s', CASE WHEN v_oldest_pending IS NULL THEN NULL ELSE GREATEST(0, ROUND(v_oldest_pending)::int) END,
    'stale_count', v_stale_count,
    'stuck_count', v_stuck_count,
    'failed_window', v_failed_win,
    'completed_window', v_completed_win,
    'failure_rate', v_failure_rate,
    'duration_p50_ms', CASE WHEN v_p50 IS NULL THEN NULL ELSE ROUND(v_p50)::bigint END,
    'duration_p90_ms', CASE WHEN v_p90 IS NULL THEN NULL ELSE ROUND(v_p90)::bigint END,
    'retriable_failed', v_retriable_failed,
    'worker_lost_window', v_worker_lost_win,
    'workers_inferred', v_workers,
    'health', v_health
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_job_summary(integer, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_job_summary(integer, integer, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_jobs(
  p_status text DEFAULT NULL,
  p_stage text DEFAULT NULL,
  p_trigger text DEFAULT NULL,
  p_failure_code text DEFAULT NULL,
  p_user text DEFAULT NULL,
  p_repo text DEFAULT NULL,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_flag text DEFAULT NULL,
  p_sort text DEFAULT 'created_at',
  p_dir text DEFAULT 'desc',
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_stale_seconds integer DEFAULT 120,
  p_stuck_minutes integer DEFAULT 15
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sort text := COALESCE(NULLIF(btrim(p_sort), ''), 'created_at');
  v_dir text := lower(COALESCE(NULLIF(btrim(p_dir), ''), 'desc'));
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_size integer := COALESCE(p_page_size, 25);
  v_stale integer := GREATEST(10, COALESCE(p_stale_seconds, 120));
  v_stuck integer := GREATEST(1, COALESCE(p_stuck_minutes, 15));
  v_user_q text := NULLIF(btrim(COALESCE(p_user, '')), '');
  v_repo_q text := NULLIF(btrim(COALESCE(p_repo, '')), '');
  v_total bigint;
  v_items jsonb;
BEGIN
  PERFORM public.admin_assert();

  IF v_size < 1 OR v_size > 100 THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF v_sort NOT IN ('created_at', 'queued_at', 'finished_at', 'duration_ms', 'status') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF v_dir NOT IN ('asc', 'desc') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'processing', 'completed', 'failed') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_trigger IS NOT NULL AND p_trigger NOT IN ('initial', 'reanalysis', 'comparison', 'retry') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;
  IF p_flag IS NOT NULL AND p_flag NOT IN ('stale', 'stuck') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;

  WITH base AS (
    SELECT
      j.id,
      j.status::text AS status,
      j.stage,
      j.progress,
      j.trigger::text AS trigger,
      j.attempt,
      j.branch,
      left(j.commit_sha, 7) AS commit_short,
      r.id AS repo_id,
      left(r.id::text, 8) AS repo_id_short,
      public._admin_repo_label(r.id, r.full_name, r.is_private) AS repo_label,
      r.is_private,
      j.user_id,
      p.username::text AS username,
      j.queued_at,
      j.started_at,
      j.finished_at,
      j.created_at,
      CASE
        WHEN j.started_at IS NOT NULL THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (j.started_at - j.queued_at)) * 1000.0)::bigint)
        WHEN j.status = 'pending' THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - j.queued_at)) * 1000.0)::bigint)
        ELSE NULL
      END AS queue_wait_ms,
      CASE
        WHEN j.started_at IS NOT NULL AND j.finished_at IS NOT NULL THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (j.finished_at - j.started_at)) * 1000.0)::bigint)
        WHEN j.started_at IS NOT NULL AND j.status = 'processing' THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - j.started_at)) * 1000.0)::bigint)
        ELSE NULL
      END AS duration_ms,
      CASE WHEN j.worker_id IS NOT NULL THEN left(j.worker_id, 16) ELSE NULL END AS worker_short,
      CASE
        WHEN j.status = 'processing' AND j.heartbeat_at IS NOT NULL
        THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - j.heartbeat_at)))::int)
        ELSE NULL
      END AS heartbeat_age_s,
      (
        j.status = 'processing'
        AND j.heartbeat_at IS NOT NULL
        AND j.heartbeat_at < now() - make_interval(secs => v_stale)
      ) AS is_stale,
      (
        (j.status = 'processing' AND j.started_at IS NOT NULL AND j.started_at < now() - make_interval(mins => v_stuck))
        OR (j.status = 'pending' AND j.queued_at < now() - interval '10 minutes')
      ) AS is_stuck,
      j.is_retriable,
      j.failure_code,
      j.failure_message
    FROM public.analysis_jobs j
    JOIN public.repositories r ON r.id = j.repository_id
    LEFT JOIN public.profiles p ON p.id = j.user_id
  ),
  filtered AS (
    SELECT * FROM base b
    WHERE (p_status IS NULL OR b.status = p_status)
      AND (p_stage IS NULL OR b.stage = p_stage)
      AND (p_trigger IS NULL OR b.trigger = p_trigger)
      AND (p_failure_code IS NULL OR b.failure_code = p_failure_code)
      AND (p_from IS NULL OR b.created_at >= p_from)
      AND (p_to IS NULL OR b.created_at <= p_to)
      AND (p_flag IS NULL OR (p_flag = 'stale' AND b.is_stale) OR (p_flag = 'stuck' AND b.is_stuck))
      AND (
        v_user_q IS NULL
        OR b.user_id::text = v_user_q
        OR lower(COALESCE(b.username, '')) LIKE lower(v_user_q) || '%'
      )
      AND (
        v_repo_q IS NULL
        OR b.repo_id::text = v_repo_q
        OR b.repo_id_short = lower(v_repo_q)
        OR (NOT b.is_private AND lower(b.repo_label) LIKE '%' || lower(v_repo_q) || '%')
      )
  ),
  paged AS (
    SELECT * FROM filtered
    ORDER BY
      CASE WHEN v_sort = 'created_at' AND v_dir = 'desc' THEN created_at END DESC NULLS LAST,
      CASE WHEN v_sort = 'created_at' AND v_dir = 'asc' THEN created_at END ASC NULLS LAST,
      CASE WHEN v_sort = 'queued_at' AND v_dir = 'desc' THEN queued_at END DESC NULLS LAST,
      CASE WHEN v_sort = 'queued_at' AND v_dir = 'asc' THEN queued_at END ASC NULLS LAST,
      CASE WHEN v_sort = 'finished_at' AND v_dir = 'desc' THEN finished_at END DESC NULLS LAST,
      CASE WHEN v_sort = 'finished_at' AND v_dir = 'asc' THEN finished_at END ASC NULLS LAST,
      CASE WHEN v_sort = 'duration_ms' AND v_dir = 'desc' THEN duration_ms END DESC NULLS LAST,
      CASE WHEN v_sort = 'duration_ms' AND v_dir = 'asc' THEN duration_ms END ASC NULLS LAST,
      CASE WHEN v_sort = 'status' AND v_dir = 'desc' THEN status END DESC NULLS LAST,
      CASE WHEN v_sort = 'status' AND v_dir = 'asc' THEN status END ASC NULLS LAST,
      id DESC
    LIMIT v_size OFFSET (v_page - 1) * v_size
  )
  SELECT
    (SELECT COUNT(*) FROM filtered),
    COALESCE(
      (
        SELECT jsonb_agg(jsonb_build_object(
          'id', id,
          'status', status,
          'stage', stage,
          'progress', progress,
          'trigger', trigger,
          'attempt', attempt,
          'branch', branch,
          'commit_short', commit_short,
          'repo', jsonb_build_object('id_short', repo_id_short, 'label', repo_label, 'is_private', is_private),
          'user', jsonb_build_object('id', user_id, 'username', username),
          'queued_at', queued_at,
          'started_at', started_at,
          'finished_at', finished_at,
          'queue_wait_ms', queue_wait_ms,
          'duration_ms', duration_ms,
          'worker_short', worker_short,
          'heartbeat_age_s', heartbeat_age_s,
          'is_stale', is_stale,
          'is_stuck', is_stuck,
          'is_retriable', is_retriable,
          'failure_code', failure_code,
          'failure_message', failure_message
        ))
        FROM paged
      ),
      '[]'::jsonb
    )
  INTO v_total, v_items;

  RETURN jsonb_build_object(
    'items', v_items,
    'page', v_page,
    'page_size', v_size,
    'total', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_jobs(text, text, text, text, text, text, timestamptz, timestamptz, text, text, text, integer, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_jobs(text, text, text, text, text, text, timestamptz, timestamptz, text, text, text, integer, integer, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_job(
  p_job_id uuid,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row record;
  v_diag jsonb;
  v_events jsonb;
  v_chain jsonb;
  v_has_snap boolean;
  v_repo_label text;
  v_actor_label text;
  v_recently_audited boolean;
BEGIN
  PERFORM public.admin_assert();

  SELECT
    j.*,
    r.id AS r_id,
    r.full_name AS r_full_name,
    r.is_private AS r_is_private,
    p.username::text AS u_username
  INTO v_row
  FROM public.analysis_jobs j
  JOIN public.repositories r ON r.id = j.repository_id
  LEFT JOIN public.profiles p ON p.id = j.user_id
  WHERE j.id = p_job_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ADMIN_TARGET_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  v_repo_label := public._admin_repo_label(v_row.r_id, v_row.r_full_name, v_row.r_is_private);

  SELECT d.diagnostic INTO v_diag
  FROM public.analysis_job_diagnostics d
  WHERE d.job_id = p_job_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'ts', e.ts,
    'stage', e.stage,
    'level', e.level::text,
    'code', e.code,
    'message', e.message,
    'data', e.data
  ) ORDER BY e.ts ASC), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT ts, stage, level, code, message, data
    FROM public.analysis_job_events
    WHERE job_id = p_job_id
    ORDER BY ts ASC
    LIMIT 200
  ) e;

  SELECT EXISTS (
    SELECT 1 FROM public.analysis_snapshots s WHERE s.job_id = p_job_id
  ) INTO v_has_snap;

  WITH RECURSIVE lineage AS (
    SELECT id, parent_job_id, 0 AS depth FROM public.analysis_jobs WHERE id = p_job_id
    UNION ALL
    SELECT j.id, j.parent_job_id, l.depth + 1
    FROM public.analysis_jobs j
    JOIN lineage l ON j.id = l.parent_job_id
    WHERE l.depth < 10
  ),
  children AS (
    SELECT id FROM public.analysis_jobs WHERE parent_job_id = p_job_id LIMIT 10
  ),
  combined AS (
    SELECT id FROM lineage
    UNION
    SELECT id FROM children
  )
  SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) INTO v_chain FROM combined;

  -- Audit diagnostic view with 10-minute dedupe per (actor, job)
  SELECT EXISTS (
    SELECT 1 FROM public.admin_audit_log a
    WHERE a.actor_user_id = auth.uid()
      AND a.action = 'job_diagnostic_viewed'
      AND a.target_id = p_job_id::text
      AND a.created_at >= now() - interval '10 minutes'
  ) INTO v_recently_audited;

  IF NOT v_recently_audited THEN
    SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
    FROM public.profiles WHERE id = auth.uid();

    PERFORM public._admin_audit_write(
      'admin_ui', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
      'job_diagnostic_viewed', 'job', v_row.user_id, p_job_id::text,
      v_repo_label || ' · ' || left(p_job_id::text, 8),
      NULL, NULL, '{}'::jsonb, '{}'::jsonb, p_ctx,
      jsonb_build_object('status', v_row.status::text, 'failure_code', v_row.failure_code)
    );
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status::text,
    'stage', v_row.stage,
    'progress', v_row.progress,
    'trigger', v_row.trigger::text,
    'attempt', v_row.attempt,
    'branch', v_row.branch,
    'commit_short', left(v_row.commit_sha, 7),
    'repo', jsonb_build_object('id_short', left(v_row.r_id::text, 8), 'label', v_repo_label, 'is_private', v_row.r_is_private),
    'user', jsonb_build_object('id', v_row.user_id, 'username', v_row.u_username),
    'queued_at', v_row.queued_at,
    'started_at', v_row.started_at,
    'finished_at', v_row.finished_at,
    'queue_wait_ms', CASE
      WHEN v_row.started_at IS NOT NULL THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_row.started_at - v_row.queued_at)) * 1000.0)::bigint)
      WHEN v_row.status = 'pending' THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - v_row.queued_at)) * 1000.0)::bigint)
      ELSE NULL
    END,
    'duration_ms', CASE
      WHEN v_row.started_at IS NOT NULL AND v_row.finished_at IS NOT NULL THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_row.finished_at - v_row.started_at)) * 1000.0)::bigint)
      WHEN v_row.started_at IS NOT NULL AND v_row.status = 'processing' THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - v_row.started_at)) * 1000.0)::bigint)
      ELSE NULL
    END,
    'worker_short', CASE WHEN v_row.worker_id IS NOT NULL THEN left(v_row.worker_id, 16) ELSE NULL END,
    'heartbeat_age_s', CASE
      WHEN v_row.status = 'processing' AND v_row.heartbeat_at IS NOT NULL
      THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - v_row.heartbeat_at)))::int)
      ELSE NULL
    END,
    'is_stale', (v_row.status = 'processing' AND v_row.heartbeat_at IS NOT NULL AND v_row.heartbeat_at < now() - interval '120 seconds'),
    'is_stuck', (
      (v_row.status = 'processing' AND v_row.started_at IS NOT NULL AND v_row.started_at < now() - interval '15 minutes')
      OR (v_row.status = 'pending' AND v_row.queued_at < now() - interval '10 minutes')
    ),
    'is_retriable', v_row.is_retriable,
    'failure_code', v_row.failure_code,
    'failure_message', v_row.failure_message,
    'parent_job_id', v_row.parent_job_id,
    'retry_chain', v_chain,
    'stage_timings', COALESCE(v_row.stage_timings, '{}'::jsonb),
    'snapshot_persisted', v_has_snap,
    'events', v_events,
    'diagnostic', v_diag,
    'diagnostic_status', CASE WHEN v_diag IS NOT NULL THEN 'present' ELSE 'missing_legacy' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_job(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_job(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_guard_event(
  p_job_id uuid,
  p_rules_hit integer,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_label text;
BEGIN
  PERFORM public.admin_assert();

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = auth.uid();

  PERFORM public._admin_audit_write(
    'system', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
    'diagnostic_guard_triggered', 'job', NULL, p_job_id::text, left(p_job_id::text, 8),
    NULL, NULL, '{}'::jsonb, '{}'::jsonb, p_ctx,
    jsonb_build_object('rules_hit', GREATEST(1, COALESCE(p_rules_hit, 1)))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_guard_event(uuid, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_guard_event(uuid, integer, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_failure_breakdown(p_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(90, COALESCE(p_days, 7)));
  v_by_code jsonb;
  v_by_stage jsonb;
  v_by_day jsonb;
BEGIN
  PERFORM public.admin_assert();

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'code', failure_code,
    'count', cnt,
    'retriable', retriable
  )), '[]'::jsonb)
  INTO v_by_code
  FROM (
    SELECT
      COALESCE(failure_code, 'UNKNOWN') AS failure_code,
      COUNT(*)::int AS cnt,
      BOOL_OR(is_retriable) AS retriable
    FROM public.analysis_jobs
    WHERE status = 'failed' AND created_at >= now() - make_interval(days => v_days)
    GROUP BY COALESCE(failure_code, 'UNKNOWN')
    ORDER BY cnt DESC
    LIMIT 20
  ) c;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'stage', stage,
    'count', cnt
  )), '[]'::jsonb)
  INTO v_by_stage
  FROM (
    SELECT stage, COUNT(*)::int AS cnt
    FROM public.analysis_jobs
    WHERE status = 'failed' AND created_at >= now() - make_interval(days => v_days)
    GROUP BY stage
    ORDER BY cnt DESC
  ) s;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'day', to_char(d.day, 'YYYY-MM-DD'),
    'failed', COALESCE(j.failed_cnt, 0),
    'completed', COALESCE(j.completed_cnt, 0)
  ) ORDER BY d.day ASC), '[]'::jsonb)
  INTO v_by_day
  FROM generate_series(
    date_trunc('day', now() - make_interval(days => v_days - 1)),
    date_trunc('day', now()),
    interval '1 day'
  ) AS d(day)
  LEFT JOIN (
    SELECT
      date_trunc('day', created_at) AS day,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_cnt,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_cnt
    FROM public.analysis_jobs
    WHERE created_at >= date_trunc('day', now() - make_interval(days => v_days - 1))
    GROUP BY 1
  ) j ON j.day = d.day;

  RETURN jsonb_build_object(
    'by_code', v_by_code,
    'by_stage', v_by_stage,
    'by_day', v_by_day
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_failure_breakdown(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_failure_breakdown(integer) TO authenticated;

-- 10. Audit log viewer, CSV export, and chain verification RPCs
CREATE OR REPLACE FUNCTION public.admin_list_audit(
  p_action text DEFAULT NULL,
  p_actor uuid DEFAULT NULL,
  p_target_user uuid DEFAULT NULL,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_page integer := GREATEST(1, COALESCE(p_page, 1));
  v_size integer := COALESCE(p_page_size, 25);
  v_total bigint;
  v_items jsonb;
BEGIN
  PERFORM public.admin_assert();

  IF v_size < 1 OR v_size > 100 THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;

  WITH filtered AS (
    SELECT * FROM public.admin_audit_log a
    WHERE (p_action IS NULL OR a.action::text = p_action)
      AND (p_actor IS NULL OR a.actor_user_id = p_actor)
      AND (p_target_user IS NULL OR a.target_user_id = p_target_user)
      AND (p_from IS NULL OR a.created_at >= p_from)
      AND (p_to IS NULL OR a.created_at <= p_to)
  ),
  paged AS (
    SELECT * FROM filtered
    ORDER BY seq DESC
    LIMIT v_size OFFSET (v_page - 1) * v_size
  )
  SELECT
    (SELECT COUNT(*) FROM filtered),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'seq', seq,
        'created_at', created_at,
        'source', source,
        'actor_label', actor_label,
        'action', action::text,
        'target_type', target_type,
        'target_label', target_label,
        'reason_code', reason_code,
        'reason_text', reason_text,
        'before_state', before_state,
        'after_state', after_state,
        'meta', meta
      ) ORDER BY seq DESC)
      FROM paged
    ), '[]'::jsonb)
  INTO v_total, v_items;

  RETURN jsonb_build_object(
    'items', v_items,
    'page', v_page,
    'page_size', v_size,
    'total', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_audit(text, uuid, uuid, timestamptz, timestamptz, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_audit(text, uuid, uuid, timestamptz, timestamptz, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_export_audit(
  p_action text DEFAULT NULL,
  p_actor uuid DEFAULT NULL,
  p_target_user uuid DEFAULT NULL,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 10000,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := GREATEST(1, LEAST(10000, COALESCE(p_limit, 10000)));
  v_total bigint;
  v_rows jsonb;
  v_actor_label text;
BEGIN
  PERFORM public.admin_assert();

  WITH filtered AS (
    SELECT * FROM public.admin_audit_log a
    WHERE (p_action IS NULL OR a.action::text = p_action)
      AND (p_actor IS NULL OR a.actor_user_id = p_actor)
      AND (p_target_user IS NULL OR a.target_user_id = p_target_user)
      AND (p_from IS NULL OR a.created_at >= p_from)
      AND (p_to IS NULL OR a.created_at <= p_to)
  ),
  capped AS (
    SELECT * FROM filtered ORDER BY seq DESC LIMIT v_limit
  )
  SELECT
    (SELECT COUNT(*) FROM filtered),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'seq', seq,
        'created_at', created_at,
        'source', source,
        'actor_label', actor_label,
        'action', action::text,
        'target_type', target_type,
        'target_label', target_label,
        'reason_code', reason_code,
        'reason_text', reason_text,
        'before_state', before_state,
        'after_state', after_state,
        'meta', meta
      ) ORDER BY seq DESC)
      FROM capped
    ), '[]'::jsonb)
  INTO v_total, v_rows;

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = auth.uid();

  PERFORM public._admin_audit_write(
    'admin_ui', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
    'audit_exported', 'audit', NULL, NULL, 'audit_csv',
    NULL, NULL, '{}'::jsonb, '{}'::jsonb, p_ctx,
    jsonb_build_object('exported_rows', LEAST(v_total, v_limit), 'truncated', (v_total > v_limit))
  );

  RETURN jsonb_build_object(
    'rows', v_rows,
    'total', v_total,
    'truncated', (v_total > v_limit)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_export_audit(text, uuid, uuid, timestamptz, timestamptz, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_export_audit(text, uuid, uuid, timestamptz, timestamptz, integer, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_verify_audit_chain()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rec record;
  v_expected_prev text := 'GENESIS';
  v_expected_hash text;
  v_checked integer := 0;
BEGIN
  PERFORM public.admin_assert();

  FOR v_rec IN
    SELECT * FROM public.admin_audit_log ORDER BY seq ASC
  LOOP
    v_checked := v_checked + 1;
    v_expected_hash := public._admin_compute_audit_hash(
      v_expected_prev, v_rec.id, v_rec.seq, v_rec.created_at, v_rec.source,
      v_rec.actor_user_id, v_rec.actor_label, v_rec.action, v_rec.target_type,
      v_rec.target_user_id, v_rec.target_id, v_rec.target_label,
      v_rec.reason_code, v_rec.reason_text, v_rec.before_state, v_rec.after_state,
      v_rec.request_id, v_rec.ip_hash, v_rec.user_agent_family, v_rec.meta
    );

    IF v_rec.prev_hash <> v_expected_prev OR v_rec.row_hash <> v_expected_hash THEN
      RETURN jsonb_build_object(
        'ok', false,
        'checked', v_checked,
        'first_bad_seq', v_rec.seq
      );
    END IF;
    v_expected_prev := v_rec.row_hash;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'checked', v_checked,
    'first_bad_seq', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_verify_audit_chain() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_audit_chain() TO authenticated;
