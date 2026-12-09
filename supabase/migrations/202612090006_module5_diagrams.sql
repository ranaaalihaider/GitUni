-- Migration: 202612090006_module5_diagrams.sql
-- Module 5: Automatic Diagram Generation and Visualization
-- Enforces FR6.4, FR6.5, FR6.8, FR6.9, RL-STORE-02, RL-STORE-05, SEC-1, SEC-3.

DO $$ BEGIN
  CREATE TYPE public.diagram_type AS ENUM (
    'folder_structure',
    'dependency',
    'component_module',
    'component_composition',
    'route_structure',
    'class',
    'call',
    'er',
    'layered_architecture',
    'circular_dependency',
    'server_client_boundary',
    'api_data_flow'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.diagram_status AS ENUM ('available', 'unavailable', 'failed', 'needs_input', 'incompatible');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.diagram_export_format AS ENUM ('svg', 'png', 'mermaid', 'dot');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Immutable cached diagram definitions (RL-STORE-05)
CREATE TABLE IF NOT EXISTS public.diagram_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  graph_snapshot_id uuid NOT NULL REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  compare_graph_snapshot_id uuid REFERENCES public.graph_snapshots(id) ON DELETE CASCADE,
  diagram_type public.diagram_type NOT NULL,
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  options_hash text NOT NULL,
  generator_version text NOT NULL DEFAULT '1.0.0',
  status public.diagram_status NOT NULL,
  unavailable_code text,
  unavailable_reason text,
  failure_reason text,
  definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  definition_hash text NOT NULL,
  estimated boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_diagram_definitions_cache_key
  ON public.diagram_definitions (
    graph_snapshot_id,
    COALESCE(compare_graph_snapshot_id, '00000000-0000-0000-0000-000000000000'::uuid),
    diagram_type,
    options_hash,
    generator_version
  );

CREATE INDEX IF NOT EXISTS idx_diagram_definitions_snapshot
  ON public.diagram_definitions (graph_snapshot_id, diagram_type);

-- 2. Diagram export audit log (no raw file content persisted)
CREATE TABLE IF NOT EXISTS public.diagram_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diagram_id uuid NOT NULL REFERENCES public.diagram_definitions(id) ON DELETE CASCADE,
  format public.diagram_export_format NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  byte_size integer NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_diagram_exports_diagram
  ON public.diagram_exports (diagram_id, created_at DESC);

-- 3. Immutability triggers & forced owner-only RLS
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['diagram_definitions', 'diagram_exports'] LOOP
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

DROP POLICY IF EXISTS diagram_definitions_owner_select ON public.diagram_definitions;
CREATE POLICY diagram_definitions_owner_select ON public.diagram_definitions
  FOR SELECT TO authenticated
  USING (
    public.owns_graph_snapshot(graph_snapshot_id)
    AND (compare_graph_snapshot_id IS NULL OR public.owns_graph_snapshot(compare_graph_snapshot_id))
  );

DROP POLICY IF EXISTS diagram_exports_owner_select ON public.diagram_exports;
CREATE POLICY diagram_exports_owner_select ON public.diagram_exports
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    AND public.current_user_active()
    AND EXISTS (
      SELECT 1 FROM public.diagram_definitions d
      WHERE d.id = diagram_id AND public.owns_graph_snapshot(d.graph_snapshot_id)
    )
  );
