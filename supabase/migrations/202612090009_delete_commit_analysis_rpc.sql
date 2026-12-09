-- Migration: 202612090009_delete_commit_analysis_rpc.sql
-- Safely deletes a single analyzed commit's snapshot, graph, diagrams, quality score, and job record for the owning user.

CREATE OR REPLACE FUNCTION public.delete_analysis_commit_data(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_snapshot_id uuid;
  v_job_id uuid;
  v_repo_id uuid;
  v_gnn_path text;
BEGIN
  IF v_uid IS NULL OR NOT public.current_user_active() THEN
    RETURN jsonb_build_object('deleted', false);
  END IF;

  -- Resolve whether caller passed an analysis_snapshots.id or analysis_jobs.id
  SELECT s.id, s.job_id, s.repository_id
    INTO v_snapshot_id, v_job_id, v_repo_id
  FROM public.analysis_snapshots s
  WHERE (s.id = p_id OR s.job_id = p_id) AND s.user_id = v_uid
  LIMIT 1;

  IF v_job_id IS NULL THEN
    SELECT j.id, j.repository_id
      INTO v_job_id, v_repo_id
    FROM public.analysis_jobs j
    WHERE j.id = p_id AND j.user_id = v_uid
    LIMIT 1;
  END IF;

  IF v_snapshot_id IS NULL AND v_job_id IS NULL THEN
    RETURN jsonb_build_object('deleted', false);
  END IF;

  IF v_snapshot_id IS NOT NULL THEN
    SELECT g.gnn_export_path INTO v_gnn_path
    FROM public.graph_snapshots g
    WHERE g.analysis_snapshot_id = v_snapshot_id
    LIMIT 1;
  END IF;

  -- Transaction-local bypass for immutable snapshot delete triggers
  PERFORM set_config('app.deleting_repo', 'true', true);

  IF v_snapshot_id IS NOT NULL THEN
    UPDATE public.commit_comparisons
    SET base_snapshot_id = CASE WHEN base_snapshot_id = v_snapshot_id THEN NULL ELSE base_snapshot_id END,
        head_snapshot_id = CASE WHEN head_snapshot_id = v_snapshot_id THEN NULL ELSE head_snapshot_id END,
        status = 'waiting_for_analysis'::public.comparison_status
    WHERE base_snapshot_id = v_snapshot_id OR head_snapshot_id = v_snapshot_id;

    DELETE FROM public.analysis_snapshots WHERE id = v_snapshot_id AND user_id = v_uid;
  END IF;

  IF v_job_id IS NOT NULL THEN
    DELETE FROM public.analysis_jobs WHERE id = v_job_id AND user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'deleted', true,
    'repository_id', v_repo_id,
    'snapshot_id', v_snapshot_id,
    'job_id', v_job_id,
    'gnn_export_path', v_gnn_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_analysis_commit_data(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_analysis_commit_data(uuid) TO authenticated;
