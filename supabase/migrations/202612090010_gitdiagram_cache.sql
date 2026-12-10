-- Migration: 202612090010_gitdiagram_cache.sql
-- Persists GitDiagram-style interactive System Architecture diagrams per analyzed commit snapshot.

CREATE TABLE IF NOT EXISTS public.snapshot_gitdiagrams (
  analysis_snapshot_id uuid PRIMARY KEY REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  mermaid_code text NOT NULL,
  explanation text NOT NULL DEFAULT '',
  node_paths jsonb NOT NULL DEFAULT '{}'::jsonb,
  model text NOT NULL DEFAULT 'deterministic',
  generator_version text NOT NULL DEFAULT '1.0.0',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.snapshot_gitdiagrams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS snapshot_gitdiagrams_owner_select ON public.snapshot_gitdiagrams;
CREATE POLICY snapshot_gitdiagrams_owner_select ON public.snapshot_gitdiagrams
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(analysis_snapshot_id));
