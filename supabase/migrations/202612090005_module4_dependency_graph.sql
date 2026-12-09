-- Migration: 202612090005_module4_dependency_graph.sql
-- Module 4: Code Relationship Extraction and Graph Construction
-- Enforces FR6.1-FR6.7, ER-08, ER-09, RL-STORE-01..08, SEC-1, SEC-3.

DO $$ BEGIN
  CREATE TYPE public.graph_node_kind AS ENUM ('file', 'external_package', 'db_model');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.graph_layer AS ENUM ('presentation', 'state', 'logic', 'data', 'api', 'shared', 'unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.graph_execution_zone AS ENUM ('client', 'server', 'shared', 'unknown');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.graph_edge_type AS ENUM (
    'imports_runtime', 'imports_type', 'imports_dynamic', 'reexports',
    'calls', 'renders', 'uses_hook', 'extends', 'implements',
    'api_call', 'server_action_call', 'context_use', 'db_access',
    'external_use', 'route_wraps'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.graph_unresolved_kind AS ENUM (
    'dynamic_import_nonliteral', 'api_call_unmatched', 'api_call_ambiguous',
    'call_unresolved', 'alias_unresolved', 'require_nonliteral', 'other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Graph snapshots (1:1 with analysis_snapshots)
CREATE TABLE IF NOT EXISTS public.graph_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_snapshot_id uuid NOT NULL UNIQUE REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  schema_version text NOT NULL DEFAULT '1.0.0',
  graph_hash text NOT NULL,
  node_count integer NOT NULL DEFAULT 0,
  edge_count integer NOT NULL DEFAULT 0,
  unresolved_count integer NOT NULL DEFAULT 0,
  repo_vector jsonb NOT NULL DEFAULT '{}'::jsonb,
  normalization_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  gnn_export_path text,
  gnn_export_sha256 text,
  depcruise_report jsonb NOT NULL DEFAULT '{}'::jsonb,
  analysis_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  layer_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_graph_snapshots_analysis
  ON public.graph_snapshots (analysis_snapshot_id);

-- 2. Graph nodes (file, external_package, db_model)
CREATE TABLE IF NOT EXISTS public.graph_nodes (
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  id text NOT NULL,
  kind public.graph_node_kind NOT NULL DEFAULT 'file',
  path text NOT NULL,
  label text NOT NULL,
  folder text NOT NULL DEFAULT '',
  loc integer NOT NULL DEFAULT 0,
  function_count integer NOT NULL DEFAULT 0,
  export_count integer NOT NULL DEFAULT 0,
  import_count integer NOT NULL DEFAULT 0,
  is_test boolean NOT NULL DEFAULT false,
  is_config boolean NOT NULL DEFAULT false,
  is_barrel boolean NOT NULL DEFAULT false,
  is_entry_point boolean NOT NULL DEFAULT false,
  directive text NOT NULL DEFAULT 'none',
  execution_zone public.graph_execution_zone NOT NULL DEFAULT 'unknown',
  role text NOT NULL DEFAULT 'other',
  layer public.graph_layer NOT NULL DEFAULT 'unknown',
  layer_confidence double precision NOT NULL DEFAULT 0,
  layer_reason text NOT NULL DEFAULT '',
  layer_conflict_note text,
  community_id integer,
  features_raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  features_norm jsonb NOT NULL DEFAULT '{}'::jsonb,
  violation_count integer NOT NULL DEFAULT 0,
  violation_score integer NOT NULL DEFAULT 0,
  in_cycle boolean NOT NULL DEFAULT false,
  cycle_ids integer[] NOT NULL DEFAULT '{}',
  is_hub boolean NOT NULL DEFAULT false,
  is_god boolean NOT NULL DEFAULT false,
  is_dead boolean NOT NULL DEFAULT false,
  exports_db_client boolean NOT NULL DEFAULT false,
  server_only_markers text[] NOT NULL DEFAULT '{}',
  workspace_package text NOT NULL DEFAULT '.',
  PRIMARY KEY (graph_snapshot_id, id)
);

CREATE INDEX IF NOT EXISTS idx_graph_nodes_layer
  ON public.graph_nodes (graph_snapshot_id, layer);

-- 3. Graph dependency edges
CREATE TABLE IF NOT EXISTS public.graph_edges (
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  id text NOT NULL,
  source_id text NOT NULL,
  target_id text NOT NULL,
  type public.graph_edge_type NOT NULL,
  weight integer NOT NULL DEFAULT 1 CHECK (weight >= 1),
  is_type_only boolean NOT NULL DEFAULT false,
  is_dynamic boolean NOT NULL DEFAULT false,
  via_barrel boolean NOT NULL DEFAULT false,
  crosses_folder boolean NOT NULL DEFAULT false,
  crosses_feature boolean NOT NULL DEFAULT false,
  crosses_server_client boolean NOT NULL DEFAULT false,
  is_violation boolean NOT NULL DEFAULT false,
  violation_type text,
  severity public.finding_severity,
  violation_reason text,
  is_estimated boolean NOT NULL DEFAULT false,
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (graph_snapshot_id, id),
  CONSTRAINT graph_edges_merge_key_unique UNIQUE (
    graph_snapshot_id, source_id, target_id, type, is_type_only, is_dynamic, via_barrel
  )
);

CREATE INDEX IF NOT EXISTS idx_graph_edges_source
  ON public.graph_edges (graph_snapshot_id, source_id);

CREATE INDEX IF NOT EXISTS idx_graph_edges_target
  ON public.graph_edges (graph_snapshot_id, target_id);

-- 4. Folder containment hierarchy (strictly separate from dependency edges)
CREATE TABLE IF NOT EXISTS public.graph_folders (
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  path text NOT NULL,
  parent_path text,
  depth integer NOT NULL DEFAULT 0,
  file_count integer NOT NULL DEFAULT 0,
  total_file_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (graph_snapshot_id, path)
);

-- 5. Unresolved relationship candidates (Principle 2: never promoted to verified edges)
CREATE TABLE IF NOT EXISTS public.graph_unresolved (
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  id text NOT NULL,
  source_id text NOT NULL,
  kind public.graph_unresolved_kind NOT NULL,
  expression_text text NOT NULL CHECK (char_length(expression_text) <= 120),
  reason text NOT NULL,
  file text NOT NULL,
  line integer NOT NULL DEFAULT 1,
  PRIMARY KEY (graph_snapshot_id, id)
);

-- 6. Runtime strongly connected cycles
CREATE TABLE IF NOT EXISTS public.graph_cycles (
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  cycle_id integer NOT NULL,
  size integer NOT NULL CHECK (size >= 1),
  node_ids text[] NOT NULL DEFAULT '{}',
  path text[] NOT NULL DEFAULT '{}',
  edge_ids text[] NOT NULL DEFAULT '{}',
  through_barrel boolean NOT NULL DEFAULT false,
  includes_dynamic boolean NOT NULL DEFAULT false,
  PRIMARY KEY (graph_snapshot_id, cycle_id)
);

-- 7. Immutable two-commit graph diffs
CREATE TABLE IF NOT EXISTS public.graph_diffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  head_graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  compatible boolean NOT NULL,
  incompatible_reason text,
  diff jsonb NOT NULL DEFAULT '{}'::jsonb,
  diff_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT graph_diffs_pair_unique UNIQUE (base_graph_snapshot_id, head_graph_snapshot_id)
);

-- 8. Ownership helper & immutability + forced RLS across all 7 graph tables
CREATE OR REPLACE FUNCTION public.owns_graph_snapshot(p_graph_snapshot_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.graph_snapshots g
    JOIN public.analysis_snapshots s ON s.id = g.analysis_snapshot_id
    WHERE g.id = p_graph_snapshot_id
      AND s.user_id = auth.uid()
      AND public.current_user_active()
  );
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'graph_snapshots',
    'graph_nodes',
    'graph_edges',
    'graph_folders',
    'graph_unresolved',
    'graph_cycles',
    'graph_diffs'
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

DROP POLICY IF EXISTS graph_snapshots_owner_select ON public.graph_snapshots;
CREATE POLICY graph_snapshots_owner_select ON public.graph_snapshots
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(analysis_snapshot_id));

DROP POLICY IF EXISTS graph_nodes_owner_select ON public.graph_nodes;
CREATE POLICY graph_nodes_owner_select ON public.graph_nodes
  FOR SELECT TO authenticated
  USING (public.owns_graph_snapshot(graph_snapshot_id));

DROP POLICY IF EXISTS graph_edges_owner_select ON public.graph_edges;
CREATE POLICY graph_edges_owner_select ON public.graph_edges
  FOR SELECT TO authenticated
  USING (public.owns_graph_snapshot(graph_snapshot_id));

DROP POLICY IF EXISTS graph_folders_owner_select ON public.graph_folders;
CREATE POLICY graph_folders_owner_select ON public.graph_folders
  FOR SELECT TO authenticated
  USING (public.owns_graph_snapshot(graph_snapshot_id));

DROP POLICY IF EXISTS graph_unresolved_owner_select ON public.graph_unresolved;
CREATE POLICY graph_unresolved_owner_select ON public.graph_unresolved
  FOR SELECT TO authenticated
  USING (public.owns_graph_snapshot(graph_snapshot_id));

DROP POLICY IF EXISTS graph_cycles_owner_select ON public.graph_cycles;
CREATE POLICY graph_cycles_owner_select ON public.graph_cycles
  FOR SELECT TO authenticated
  USING (public.owns_graph_snapshot(graph_snapshot_id));

DROP POLICY IF EXISTS graph_diffs_owner_select ON public.graph_diffs;
CREATE POLICY graph_diffs_owner_select ON public.graph_diffs
  FOR SELECT TO authenticated
  USING (
    public.owns_graph_snapshot(base_graph_snapshot_id)
    AND public.owns_graph_snapshot(head_graph_snapshot_id)
  );

-- 9. Private Supabase Storage bucket for write-once GNN exports (HO-01, RL-STORE-08)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('graph-exports', 'graph-exports', false, 52428800, ARRAY['application/gzip', 'application/json', 'application/octet-stream'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS graph_exports_owner_read ON storage.objects;
CREATE POLICY graph_exports_owner_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'graph-exports'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.current_user_active()
  );
