-- Migration: 202612090004_module3_static_analysis.sql
-- Module 3: Source Code Parsing and Static Analysis
-- Enforces FR5.1-FR5.9, ER-06, ER-07, RL-STORE-01..06, REL-2, SEC-1.

DO $$ BEGIN
  CREATE TYPE public.finding_severity AS ENUM ('info', 'low', 'medium', 'high', 'critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.parse_file_status AS ENUM ('ok', 'partial', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Immutable analysis snapshots (1:1 with completed analysis_jobs)
CREATE TABLE IF NOT EXISTS public.analysis_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE REFERENCES public.analysis_jobs(id) ON DELETE CASCADE,
  repository_id uuid NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  commit_sha text NOT NULL,
  branch text NOT NULL,
  commit_message_first_line text,
  commit_authored_at timestamptz,
  is_private boolean NOT NULL DEFAULT false,
  extractor_version text NOT NULL DEFAULT '1.0.0',
  config_id uuid REFERENCES public.analysis_configs(id),
  config_hash text NOT NULL,
  file_count integer NOT NULL DEFAULT 0,
  analyzed_file_count integer NOT NULL DEFAULT 0,
  skipped_file_count integer NOT NULL DEFAULT 0,
  parse_failure_count integer NOT NULL DEFAULT 0,
  too_small boolean NOT NULL DEFAULT false,
  repo_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  workspace_info jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT analysis_snapshots_sha_fmt CHECK (commit_sha ~ '^[0-9a-f]{40}$')
);

CREATE INDEX IF NOT EXISTS idx_analysis_snapshots_repo_created
  ON public.analysis_snapshots (repository_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_analysis_snapshots_user
  ON public.analysis_snapshots (user_id, completed_at DESC);

-- 2. Per-file static analysis metrics (HO-02)
CREATE TABLE IF NOT EXISTS public.file_metrics (
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  path text NOT NULL,
  folder text NOT NULL DEFAULT '',
  ext text NOT NULL,
  workspace_package text NOT NULL DEFAULT '.',
  is_test boolean NOT NULL DEFAULT false,
  is_config boolean NOT NULL DEFAULT false,
  is_barrel boolean NOT NULL DEFAULT false,
  is_entry_point boolean NOT NULL DEFAULT false,
  directive text NOT NULL DEFAULT 'none',
  role text NOT NULL DEFAULT 'other',
  content_hash text NOT NULL,
  loc integer NOT NULL DEFAULT 0,
  sloc integer NOT NULL DEFAULT 0,
  comment_lines integer NOT NULL DEFAULT 0,
  blank_lines integer NOT NULL DEFAULT 0,
  function_count integer NOT NULL DEFAULT 0,
  class_count integer NOT NULL DEFAULT 0,
  component_count integer NOT NULL DEFAULT 0,
  export_count integer NOT NULL DEFAULT 0,
  import_count integer NOT NULL DEFAULT 0,
  cc_avg double precision NOT NULL DEFAULT 0,
  cc_max integer NOT NULL DEFAULT 0,
  cc_sum integer NOT NULL DEFAULT 0,
  cognitive_avg double precision NOT NULL DEFAULT 0,
  cognitive_max integer NOT NULL DEFAULT 0,
  max_nesting integer NOT NULL DEFAULT 0,
  longest_function_loc integer NOT NULL DEFAULT 0,
  max_params integer NOT NULL DEFAULT 0,
  max_statements integer NOT NULL DEFAULT 0,
  max_nested_callbacks integer NOT NULL DEFAULT 0,
  halstead_n1 integer NOT NULL DEFAULT 0,
  halstead_n2 integer NOT NULL DEFAULT 0,
  halstead_total_n1 integer NOT NULL DEFAULT 0,
  halstead_total_n2 integer NOT NULL DEFAULT 0,
  halstead_volume double precision NOT NULL DEFAULT 0,
  halstead_difficulty double precision NOT NULL DEFAULT 0,
  halstead_effort double precision NOT NULL DEFAULT 0,
  maintainability_index double precision NOT NULL DEFAULT 100,
  comment_ratio double precision NOT NULL DEFAULT 0,
  duplication_ratio double precision NOT NULL DEFAULT 0,
  any_count integer NOT NULL DEFAULT 0,
  ts_ignore_count integer NOT NULL DEFAULT 0,
  ts_expect_error_count integer NOT NULL DEFAULT 0,
  non_null_count integer NOT NULL DEFAULT 0,
  hooks_used text[] NOT NULL DEFAULT '{}',
  props_count_max integer NOT NULL DEFAULT 0,
  fan_in integer NOT NULL DEFAULT 0,
  fan_out integer NOT NULL DEFAULT 0,
  instability double precision NOT NULL DEFAULT 0,
  cbo integer NOT NULL DEFAULT 0,
  depth_from_entry integer,
  lcom4_max integer,
  wmc_max integer,
  has_matching_test boolean NOT NULL DEFAULT false,
  parse_status public.parse_file_status NOT NULL DEFAULT 'ok',
  PRIMARY KEY (snapshot_id, path)
);

-- 3. Extracted symbols (functions, components, hooks, classes, interfaces, types, enums)
CREATE TABLE IF NOT EXISTS public.code_symbols (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  path text NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  start_line integer NOT NULL,
  end_line integer NOT NULL,
  start_col integer NOT NULL DEFAULT 0,
  exported boolean NOT NULL DEFAULT false,
  loc integer NOT NULL DEFAULT 0,
  cc integer NOT NULL DEFAULT 1,
  cognitive integer NOT NULL DEFAULT 0,
  params integer NOT NULL DEFAULT 0,
  statements integer NOT NULL DEFAULT 0,
  max_nesting integer NOT NULL DEFAULT 0,
  parent_symbol text,
  extends_name text,
  implements_names text[] NOT NULL DEFAULT '{}',
  members jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_code_symbols_snapshot_path
  ON public.code_symbols (snapshot_id, path);

-- 4. Code smells (Module 3) & architectural findings (Module 4) (HO-04)
CREATE TABLE IF NOT EXISTS public.findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  source_module smallint NOT NULL CHECK (source_module IN (3, 4)),
  rule_id text NOT NULL,
  category text NOT NULL,
  severity public.finding_severity NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  path text,
  line_start integer,
  line_end integer,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_findings_snapshot_sev
  ON public.findings (snapshot_id, severity, category);

-- 5. Extracted database schema entities, fields & relations (for ER diagrams & M8)
CREATE TABLE IF NOT EXISTS public.schema_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  orm text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'model',
  source_path text NOT NULL,
  start_line integer NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_schema_entities_snapshot
  ON public.schema_entities (snapshot_id);

CREATE TABLE IF NOT EXISTS public.schema_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_id uuid NOT NULL REFERENCES public.schema_entities(id) ON DELETE CASCADE,
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  name text NOT NULL,
  data_type text NOT NULL,
  is_pk boolean NOT NULL DEFAULT false,
  is_nullable boolean NOT NULL DEFAULT false,
  is_unique boolean NOT NULL DEFAULT false,
  is_list boolean NOT NULL DEFAULT false,
  default_expr text,
  line integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.schema_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  from_entity text NOT NULL,
  to_entity text NOT NULL,
  from_fields text[] NOT NULL DEFAULT '{}',
  to_fields text[] NOT NULL DEFAULT '{}',
  cardinality text NOT NULL DEFAULT '1:N',
  kind text NOT NULL DEFAULT 'orm_relation',
  source_path text NOT NULL,
  line integer NOT NULL DEFAULT 1
);

-- 6. Snapshot ownership helper & RL-STORE-02 immutability trigger
CREATE OR REPLACE FUNCTION public.owns_snapshot(p_snapshot_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.analysis_snapshots s
    WHERE s.id = p_snapshot_id
      AND s.user_id = auth.uid()
      AND public.current_user_active()
  );
$$;

CREATE OR REPLACE FUNCTION public.prevent_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(current_setting('app.deleting_repo', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Completed analysis snapshots are immutable and cannot be modified or deleted directly (RL-STORE-02)'
    USING ERRCODE = '42501';
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'analysis_snapshots',
    'file_metrics',
    'code_symbols',
    'findings',
    'schema_entities',
    'schema_fields',
    'schema_relations'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_immutable_%s ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_immutable_%s BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.prevent_snapshot_mutation()',
      t, t
    );
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS analysis_snapshots_owner_select ON public.analysis_snapshots;
CREATE POLICY analysis_snapshots_owner_select ON public.analysis_snapshots
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_active());

DROP POLICY IF EXISTS file_metrics_owner_select ON public.file_metrics;
CREATE POLICY file_metrics_owner_select ON public.file_metrics
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));

DROP POLICY IF EXISTS code_symbols_owner_select ON public.code_symbols;
CREATE POLICY code_symbols_owner_select ON public.code_symbols
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));

DROP POLICY IF EXISTS findings_owner_select ON public.findings;
CREATE POLICY findings_owner_select ON public.findings
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));

DROP POLICY IF EXISTS schema_entities_owner_select ON public.schema_entities;
CREATE POLICY schema_entities_owner_select ON public.schema_entities
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));

DROP POLICY IF EXISTS schema_fields_owner_select ON public.schema_fields;
CREATE POLICY schema_fields_owner_select ON public.schema_fields
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));

DROP POLICY IF EXISTS schema_relations_owner_select ON public.schema_relations;
CREATE POLICY schema_relations_owner_select ON public.schema_relations
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));
