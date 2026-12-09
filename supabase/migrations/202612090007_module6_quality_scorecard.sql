-- Migration: 202612090007_module6_quality_scorecard.sql
-- Weighted Static-Analysis Quality Scorecard (1-100) + Cached AI Executive Summary

DO $$ BEGIN
  CREATE TYPE public.quality_grade AS ENUM ('good', 'average', 'bad');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.snapshot_quality_scores (
  snapshot_id uuid PRIMARY KEY REFERENCES public.analysis_snapshots(id) ON DELETE CASCADE,
  overall_score integer NOT NULL CHECK (overall_score >= 1 AND overall_score <= 100),
  grade public.quality_grade NOT NULL,
  evaluator_version text NOT NULL DEFAULT '1.0.0',
  scorecard jsonb NOT NULL DEFAULT '{}'::jsonb,
  ai_summary text,
  ai_model text,
  summary_generated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_snapshot_quality_scores_grade
  ON public.snapshot_quality_scores (grade, overall_score DESC);

ALTER TABLE public.snapshot_quality_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.snapshot_quality_scores FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.snapshot_quality_scores FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.snapshot_quality_scores FROM authenticated;
GRANT SELECT ON public.snapshot_quality_scores TO authenticated;

DROP POLICY IF EXISTS snapshot_quality_scores_owner_select ON public.snapshot_quality_scores;
CREATE POLICY snapshot_quality_scores_owner_select ON public.snapshot_quality_scores
  FOR SELECT TO authenticated
  USING (public.owns_snapshot(snapshot_id));
