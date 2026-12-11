-- Fix nested aggregate in public.admin_job_summary (PostgreSQL 42803).
-- Wraps GROUP BY worker_id in a subquery before jsonb_agg so both active and empty worker sets work cleanly.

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
    'worker_short', w.worker_short,
    'last_heartbeat_age_s', w.last_heartbeat_age_s,
    'jobs', w.jobs
  ) ORDER BY w.last_heartbeat_age_s ASC), '[]'::jsonb)
  INTO v_workers
  FROM (
    SELECT
      left(worker_id, 16) AS worker_short,
      GREATEST(0, ROUND(EXTRACT(EPOCH FROM (now() - MAX(COALESCE(heartbeat_at, started_at)))))::int) AS last_heartbeat_age_s,
      COUNT(*)::int AS jobs
    FROM public.analysis_jobs
    WHERE worker_id IS NOT NULL
      AND COALESCE(heartbeat_at, started_at) >= now() - interval '15 minutes'
    GROUP BY worker_id
  ) w;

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
