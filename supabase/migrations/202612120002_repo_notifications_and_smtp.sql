-- Repository Alert Notifications & Admin Gmail SMTP Configuration
-- Supports per-repository recipient & checkpoint rules, encrypted Gmail SMTP credentials,
-- delivery history with idempotency per snapshot, and admin audit trail integration.

ALTER TYPE public.admin_action ADD VALUE IF NOT EXISTS 'email_settings_updated';
ALTER TYPE public.admin_action ADD VALUE IF NOT EXISTS 'email_test_sent';

-- 1. Platform-wide Gmail / SMTP configuration (singleton row id = 1, encrypted password)
CREATE TABLE IF NOT EXISTS public.platform_email_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  provider text NOT NULL DEFAULT 'gmail' CHECK (provider IN ('gmail', 'smtp')),
  enabled boolean NOT NULL DEFAULT false,
  sender_name text NOT NULL DEFAULT 'GitUni Alerts',
  smtp_host text NOT NULL DEFAULT 'smtp.gmail.com',
  smtp_port integer NOT NULL DEFAULT 465 CHECK (smtp_port BETWEEN 1 AND 65535),
  smtp_secure boolean NOT NULL DEFAULT true,
  smtp_user text NOT NULL DEFAULT '',
  smtp_pass_enc bytea,
  smtp_pass_iv bytea,
  smtp_pass_auth_tag bytea,
  smtp_pass_key_version smallint NOT NULL DEFAULT 1,
  smtp_pass_hint text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_tested_at timestamptz,
  last_test_status text CHECK (last_test_status IS NULL OR last_test_status IN ('ok', 'error')),
  last_test_error text
);

ALTER TABLE public.platform_email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_email_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_email_settings FROM PUBLIC, anon, authenticated;

-- 2. Per-repository notification recipient & checkpoint rules
CREATE TABLE IF NOT EXISTS public.repo_notification_settings (
  repository_id uuid PRIMARY KEY REFERENCES public.repositories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  recipient_name text NOT NULL DEFAULT '',
  recipient_role text NOT NULL DEFAULT 'Team Lead',
  recipient_email text NOT NULL DEFAULT '',
  notify_secrets_exposed boolean NOT NULL DEFAULT true,
  notify_no_secrets boolean NOT NULL DEFAULT false,
  notify_score_above boolean NOT NULL DEFAULT false,
  score_above_threshold integer NOT NULL DEFAULT 70 CHECK (score_above_threshold BETWEEN 1 AND 100),
  notify_score_below boolean NOT NULL DEFAULT true,
  score_below_threshold integer NOT NULL DEFAULT 50 CHECK (score_below_threshold BETWEEN 1 AND 100),
  notify_layer_violations boolean NOT NULL DEFAULT false,
  notify_circular_deps boolean NOT NULL DEFAULT false,
  notify_critical_findings boolean NOT NULL DEFAULT false,
  notify_on_every_analysis boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_repo_notification_settings_user
  ON public.repo_notification_settings (user_id);

ALTER TABLE public.repo_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repo_notification_settings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS repo_notification_settings_owner_all ON public.repo_notification_settings;
CREATE POLICY repo_notification_settings_owner_all
  ON public.repo_notification_settings
  FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.repositories r
      WHERE r.id = repository_id AND r.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.repositories r
      WHERE r.id = repository_id AND r.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  );

-- 3. Repository notification delivery log (idempotent per repository + snapshot)
CREATE TABLE IF NOT EXISTS public.repo_notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES public.repositories(id) ON DELETE CASCADE,
  snapshot_id uuid REFERENCES public.analysis_snapshots(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  commit_sha text,
  branch text,
  recipient_name text NOT NULL,
  recipient_role text NOT NULL,
  recipient_email text NOT NULL,
  triggered_rules text[] NOT NULL DEFAULT ARRAY[]::text[],
  is_test boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('sent', 'failed')),
  error_message text,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_repo_notification_logs_unique_snapshot
  ON public.repo_notification_logs (repository_id, snapshot_id)
  WHERE snapshot_id IS NOT NULL AND is_test = false;

CREATE INDEX IF NOT EXISTS idx_repo_notification_logs_repo_sent
  ON public.repo_notification_logs (repository_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_repo_notification_logs_sent
  ON public.repo_notification_logs (sent_at DESC);

ALTER TABLE public.repo_notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repo_notification_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS repo_notification_logs_owner_select ON public.repo_notification_logs;
CREATE POLICY repo_notification_logs_owner_select
  ON public.repo_notification_logs
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.account_status = 'active'
    )
  );

-- 4. Public read-only status helper for authenticated users (returns boolean only, never credentials)
CREATE OR REPLACE FUNCTION public.is_platform_email_configured()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_email_settings
    WHERE id = 1
      AND enabled = true
      AND length(btrim(smtp_user)) > 0
      AND smtp_pass_enc IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_email_configured() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_email_configured() TO authenticated;

-- 5. Admin RPCs (curated non-secret view + audit writer)
CREATE OR REPLACE FUNCTION public.admin_get_email_settings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.platform_email_settings%ROWTYPE;
  v_logs jsonb;
BEGIN
  PERFORM public.admin_assert();

  SELECT * INTO v_row FROM public.platform_email_settings WHERE id = 1;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'repo_label', public._admin_repo_label(r.id, r.full_name, r.is_private),
    'branch', l.branch,
    'commit_short', CASE WHEN l.commit_sha IS NOT NULL THEN left(l.commit_sha, 7) ELSE NULL END,
    'recipient_role', l.recipient_role,
    'recipient_email_masked', public._admin_mask_email(l.recipient_email),
    'triggered_rules', l.triggered_rules,
    'is_test', l.is_test,
    'status', l.status,
    'error_message', l.error_message,
    'sent_at', l.sent_at
  ) ORDER BY l.sent_at DESC), '[]'::jsonb)
  INTO v_logs
  FROM (
    SELECT * FROM public.repo_notification_logs ORDER BY sent_at DESC LIMIT 20
  ) l
  JOIN public.repositories r ON r.id = l.repository_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'configured', false,
      'enabled', false,
      'provider', 'gmail',
      'sender_name', 'GitUni Alerts',
      'smtp_host', 'smtp.gmail.com',
      'smtp_port', 465,
      'smtp_secure', true,
      'smtp_user', '',
      'has_password', false,
      'password_hint', NULL,
      'updated_at', NULL,
      'last_tested_at', NULL,
      'last_test_status', NULL,
      'last_test_error', NULL,
      'recent_deliveries', v_logs
    );
  END IF;

  RETURN jsonb_build_object(
    'configured', (length(btrim(v_row.smtp_user)) > 0 AND v_row.smtp_pass_enc IS NOT NULL),
    'enabled', v_row.enabled,
    'provider', v_row.provider,
    'sender_name', v_row.sender_name,
    'smtp_host', v_row.smtp_host,
    'smtp_port', v_row.smtp_port,
    'smtp_secure', v_row.smtp_secure,
    'smtp_user', v_row.smtp_user,
    'has_password', (v_row.smtp_pass_enc IS NOT NULL),
    'password_hint', v_row.smtp_pass_hint,
    'updated_at', v_row.updated_at,
    'last_tested_at', v_row.last_tested_at,
    'last_test_status', v_row.last_test_status,
    'last_test_error', v_row.last_test_error,
    'recent_deliveries', v_logs
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_email_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_email_settings() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_email_audit(
  p_action text,
  p_meta jsonb DEFAULT '{}'::jsonb,
  p_ctx jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_label text;
BEGIN
  PERFORM public.admin_assert();

  IF p_action NOT IN ('email_settings_updated', 'email_test_sent') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_FILTER' USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(username::text, left(id::text, 8)) INTO v_actor_label
  FROM public.profiles WHERE id = auth.uid();

  RETURN public._admin_audit_write(
    'admin_ui', auth.uid(), COALESCE(v_actor_label, left(auth.uid()::text, 8)),
    p_action::public.admin_action, 'system', NULL, 'platform_email_settings', 'gmail_smtp',
    NULL, NULL, '{}'::jsonb, '{}'::jsonb, p_ctx, COALESCE(p_meta, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_email_audit(text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_email_audit(text, jsonb, jsonb) TO authenticated;
