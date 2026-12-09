-- Migration: 202612090003_module2_github_repos_jobs.sql
-- Module 2: GitHub Integration and Repository Management
-- Enforces FR2.3, FR2.4, FR4.1-FR4.9, ER-03..06, ER-22, ER-23, SEC-1, SEC-3, SEC-6, REL-2/3/5/6.

DO $$ BEGIN
  CREATE TYPE public.github_connection_status AS ENUM ('active', 'revoked', 'disconnected', 'error');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.repo_validation_status AS ENUM ('pending', 'accepted', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.analysis_job_status AS ENUM ('pending', 'processing', 'completed', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.analysis_job_trigger AS ENUM ('initial', 'reanalysis', 'comparison', 'retry');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.job_event_level AS ENUM ('info', 'warn', 'error');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.comparison_status AS ENUM ('waiting_for_analysis', 'ready', 'incompatible', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Server-only encrypted GitHub OAuth connections (never directly readable by clients)
CREATE TABLE IF NOT EXISTS public.github_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  github_user_id bigint UNIQUE,
  github_login text,
  github_avatar_url text,
  scopes text[] NOT NULL DEFAULT '{}',
  private_access_granted boolean NOT NULL DEFAULT false,
  access_token_enc bytea,
  token_iv bytea,
  token_auth_tag bytea,
  token_key_version integer NOT NULL DEFAULT 1,
  status public.github_connection_status NOT NULL DEFAULT 'disconnected',
  connected_at timestamptz,
  last_validated_at timestamptz,
  disconnected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Safe client-readable surface for GitHub connection metadata (excludes token ciphertext)
CREATE OR REPLACE VIEW public.github_connections_public AS
SELECT
  gc.id,
  gc.user_id,
  gc.github_user_id,
  gc.github_login,
  gc.github_avatar_url,
  gc.scopes,
  gc.private_access_granted,
  gc.status,
  gc.connected_at,
  gc.last_validated_at,
  gc.disconnected_at
FROM public.github_connections gc
WHERE gc.user_id = auth.uid()
  AND public.current_user_active();

-- 2. Imported repositories
CREATE TABLE IF NOT EXISTS public.repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  github_repo_id bigint NOT NULL,
  full_name text NOT NULL,
  owner_login text NOT NULL,
  name text NOT NULL,
  html_url text NOT NULL,
  is_private boolean NOT NULL DEFAULT false,
  is_fork boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  default_branch text NOT NULL DEFAULT 'main',
  description text,
  primary_language text,
  size_kb integer NOT NULL DEFAULT 0,
  validation_status public.repo_validation_status NOT NULL DEFAULT 'pending',
  validation_code text,
  validation_message text,
  validation_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  archived_at timestamptz,
  last_commit_sha text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT repositories_owner_gh_unique UNIQUE (owner_user_id, github_repo_id),
  CONSTRAINT repositories_html_url_https CHECK (html_url ~ '^https://github\.com/'),
  CONSTRAINT repositories_last_sha_format CHECK (last_commit_sha IS NULL OR last_commit_sha ~ '^[0-9a-f]{40}$')
);

CREATE INDEX IF NOT EXISTS idx_repositories_owner_created
  ON public.repositories (owner_user_id, created_at DESC);

-- 3. Cached repository commits
CREATE TABLE IF NOT EXISTS public.repository_commits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  sha text NOT NULL,
  branch_hint text,
  message_first_line text NOT NULL,
  author_name text,
  authored_at timestamptz,
  parents text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT repository_commits_repo_sha_unique UNIQUE (repository_id, sha),
  CONSTRAINT repository_commits_sha_format CHECK (sha ~ '^[0-9a-f]{40}$'),
  CONSTRAINT repository_commits_msg_len CHECK (char_length(message_first_line) <= 200)
);

-- 4. Versioned analysis configs (immutable snapshots reference this)
CREATE TABLE IF NOT EXISTS public.analysis_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  version text NOT NULL,
  config jsonb NOT NULL,
  config_hash text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Analysis jobs queue (safe columns broadcastable via Realtime)
CREATE TABLE IF NOT EXISTS public.analysis_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  commit_sha text NOT NULL,
  branch text NOT NULL,
  status public.analysis_job_status NOT NULL DEFAULT 'pending',
  stage text NOT NULL DEFAULT 'queued',
  progress smallint NOT NULL DEFAULT 0,
  trigger public.analysis_job_trigger NOT NULL DEFAULT 'initial',
  parent_job_id uuid REFERENCES public.analysis_jobs(id) ON DELETE SET NULL,
  attempt smallint NOT NULL DEFAULT 1,
  failure_code text,
  failure_message text,
  is_retriable boolean NOT NULL DEFAULT false,
  worker_id text,
  heartbeat_at timestamptz,
  queued_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  stage_timings jsonb NOT NULL DEFAULT '{}'::jsonb,
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  extractor_version text NOT NULL DEFAULT '1.0.0',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT analysis_jobs_sha_format CHECK (commit_sha ~ '^[0-9a-f]{40}$'),
  CONSTRAINT analysis_jobs_progress_range CHECK (progress BETWEEN 0 AND 100),
  CONSTRAINT analysis_jobs_attempt_range CHECK (attempt BETWEEN 1 AND 3),
  CONSTRAINT analysis_jobs_failed_requires_code CHECK (status <> 'failed' OR failure_code IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_user_created
  ON public.analysis_jobs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_repo_created
  ON public.analysis_jobs (repository_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_queue_poll
  ON public.analysis_jobs (status, queued_at ASC)
  WHERE status IN ('pending', 'processing');

-- M2-F29: Prevent duplicate active jobs for the same (repository, commit_sha)
CREATE UNIQUE INDEX IF NOT EXISTS idx_analysis_jobs_active_unique
  ON public.analysis_jobs (repository_id, commit_sha)
  WHERE status IN ('pending', 'processing');

-- 6. Server-only failure diagnostics (never exposed to clients or Realtime; M13 admin later)
CREATE TABLE IF NOT EXISTS public.analysis_job_diagnostics (
  job_id uuid PRIMARY KEY REFERENCES public.analysis_jobs(id) ON DELETE CASCADE,
  diagnostic jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Sanitized job events
CREATE TABLE IF NOT EXISTS public.analysis_job_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.analysis_jobs(id) ON DELETE CASCADE,
  ts timestamptz NOT NULL DEFAULT now(),
  stage text NOT NULL,
  level public.job_event_level NOT NULL DEFAULT 'info',
  code text,
  message text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_analysis_job_events_job_ts
  ON public.analysis_job_events (job_id, ts ASC);

-- 8. Two-commit comparisons (M2-F23)
CREATE TABLE IF NOT EXISTS public.commit_comparisons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  repository_id uuid NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  base_commit_sha text NOT NULL,
  head_commit_sha text NOT NULL,
  base_snapshot_id uuid,
  head_snapshot_id uuid,
  status public.comparison_status NOT NULL DEFAULT 'waiting_for_analysis',
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commit_comparisons_distinct_shas CHECK (base_commit_sha <> head_commit_sha),
  CONSTRAINT commit_comparisons_base_sha_fmt CHECK (base_commit_sha ~ '^[0-9a-f]{40}$'),
  CONSTRAINT commit_comparisons_head_sha_fmt CHECK (head_commit_sha ~ '^[0-9a-f]{40}$'),
  CONSTRAINT commit_comparisons_unique_pair UNIQUE (repository_id, base_commit_sha, head_commit_sha, user_id)
);

-- 9. Helper functions & DB-level SEC-6 validation guard
CREATE OR REPLACE FUNCTION public.owns_repository(p_repo_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.repositories r
    WHERE r.id = p_repo_id
      AND r.owner_user_id = auth.uid()
      AND public.current_user_active()
  );
$$;

CREATE OR REPLACE FUNCTION public.enforce_accepted_repo_for_job()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status public.repo_validation_status;
  v_owner uuid;
BEGIN
  SELECT validation_status, owner_user_id
  INTO v_status, v_owner
  FROM public.repositories
  WHERE id = NEW.repository_id;

  IF v_status IS NULL THEN
    RAISE EXCEPTION 'Repository does not exist' USING ERRCODE = '23503';
  END IF;
  IF v_status <> 'accepted' THEN
    RAISE EXCEPTION 'Cannot create analysis job for unvalidated or rejected repository (SEC-6)'
      USING ERRCODE = '23514';
  END IF;
  IF v_owner <> NEW.user_id THEN
    RAISE EXCEPTION 'Job user_id must match repository owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_analysis_jobs_require_accepted_repo ON public.analysis_jobs;
CREATE TRIGGER trg_analysis_jobs_require_accepted_repo
  BEFORE INSERT ON public.analysis_jobs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_accepted_repo_for_job();

-- 10. Worker queue RPCs (atomic SKIP LOCKED claiming, heartbeat, stale reaper)
CREATE OR REPLACE FUNCTION public.claim_next_job(p_worker_id text)
RETURNS SETOF public.analysis_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_job_id uuid;
BEGIN
  SELECT id INTO v_job_id
  FROM public.analysis_jobs
  WHERE status = 'pending'
  ORDER BY queued_at ASC
  FOR UPDATE SKIP LOCKED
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

CREATE OR REPLACE FUNCTION public.heartbeat_job(
  p_job_id uuid,
  p_worker_id text,
  p_stage text,
  p_progress smallint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.analysis_jobs
  SET
    heartbeat_at = now(),
    stage = p_stage,
    progress = GREATEST(0, LEAST(100, p_progress))
  WHERE id = p_job_id
    AND worker_id = p_worker_id
    AND status = 'processing';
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
    AND attempt >= 3;
  GET DIAGNOSTICS v_failed = ROW_COUNT;

  RETURN v_reset + v_failed;
END;
$$;

-- Owner-confirmed hard delete (prepares session flag for future snapshot immutability triggers)
CREATE OR REPLACE FUNCTION public.delete_repository_data(p_repo_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_privileged boolean := (v_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin'));
  v_deleted integer := 0;
BEGIN
  PERFORM set_config('app.deleting_repo', 'true', true);
  IF v_is_privileged THEN
    DELETE FROM public.repositories WHERE id = p_repo_id;
  ELSE
    DELETE FROM public.repositories
    WHERE id = p_repo_id
      AND owner_user_id = auth.uid()
      AND public.current_user_active();
  END IF;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

-- 11. Row Level Security & Least-Privilege Grants
ALTER TABLE public.github_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.github_connections FORCE ROW LEVEL SECURITY;

ALTER TABLE public.repositories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repositories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.repository_commits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repository_commits FORCE ROW LEVEL SECURITY;

ALTER TABLE public.analysis_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_configs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.analysis_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_jobs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.analysis_job_diagnostics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_job_diagnostics FORCE ROW LEVEL SECURITY;

ALTER TABLE public.analysis_job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_job_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.commit_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commit_comparisons FORCE ROW LEVEL SECURITY;

-- Strict revocations: token ciphertext & internal diagnostics NEVER accessible to clients
REVOKE ALL ON public.github_connections FROM anon, authenticated;
REVOKE ALL ON public.analysis_job_diagnostics FROM anon, authenticated;
REVOKE ALL ON public.repositories FROM anon;
REVOKE ALL ON public.repository_commits FROM anon;
REVOKE ALL ON public.analysis_configs FROM anon;
REVOKE ALL ON public.analysis_jobs FROM anon;
REVOKE ALL ON public.analysis_job_events FROM anon;
REVOKE ALL ON public.commit_comparisons FROM anon;

REVOKE INSERT, DELETE ON public.repositories FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.repository_commits FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.analysis_configs FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.analysis_jobs FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.analysis_job_events FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.commit_comparisons FROM authenticated;

REVOKE EXECUTE ON FUNCTION public.claim_next_job(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.heartbeat_job(uuid, text, text, smallint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reap_stale_jobs(integer) FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.github_connections_public TO authenticated;
GRANT SELECT, UPDATE (archived_at) ON public.repositories TO authenticated;
GRANT SELECT ON public.repository_commits TO authenticated;
GRANT SELECT ON public.analysis_configs TO authenticated;
GRANT SELECT ON public.analysis_jobs TO authenticated;
GRANT SELECT ON public.analysis_job_events TO authenticated;
GRANT SELECT ON public.commit_comparisons TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_repository_data(uuid) TO authenticated;

-- RLS Policies
DROP POLICY IF EXISTS repositories_owner_select ON public.repositories;
CREATE POLICY repositories_owner_select ON public.repositories
  FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() AND public.current_user_active());

DROP POLICY IF EXISTS repositories_owner_update ON public.repositories;
CREATE POLICY repositories_owner_update ON public.repositories
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid() AND public.current_user_active())
  WITH CHECK (owner_user_id = auth.uid() AND public.current_user_active());

DROP POLICY IF EXISTS repository_commits_owner_select ON public.repository_commits;
CREATE POLICY repository_commits_owner_select ON public.repository_commits
  FOR SELECT TO authenticated
  USING (public.owns_repository(repository_id));

DROP POLICY IF EXISTS analysis_configs_read_active ON public.analysis_configs;
CREATE POLICY analysis_configs_read_active ON public.analysis_configs
  FOR SELECT TO authenticated
  USING (is_active = true AND public.current_user_active());

DROP POLICY IF EXISTS analysis_jobs_owner_select ON public.analysis_jobs;
CREATE POLICY analysis_jobs_owner_select ON public.analysis_jobs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_active());

DROP POLICY IF EXISTS analysis_job_events_owner_select ON public.analysis_job_events;
CREATE POLICY analysis_job_events_owner_select ON public.analysis_job_events
  FOR SELECT TO authenticated
  USING (
    level IN ('info', 'warn')
    AND EXISTS (
      SELECT 1 FROM public.analysis_jobs j
      WHERE j.id = job_id
        AND j.user_id = auth.uid()
        AND public.current_user_active()
    )
  );

DROP POLICY IF EXISTS commit_comparisons_owner_select ON public.commit_comparisons;
CREATE POLICY commit_comparisons_owner_select ON public.commit_comparisons
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_active());

-- Default active analysis config v1.0.0
INSERT INTO public.analysis_configs (name, version, config, config_hash, is_active)
VALUES (
  'default',
  '1.0.0',
  '{"thresholds":"1.0.0","layers":"1.0.0","violations":"1.0.0","roles":"1.0.0"}'::jsonb,
  'gituni-default-config-v1-0-0',
  true
)
ON CONFLICT (config_hash) DO NOTHING;

-- Enable Realtime for analysis_jobs status updates (M2-F30)
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.analysis_jobs;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
