-- Fix NOT FOUND check in public.admin_get_email_settings():
-- The subsequent aggregate query into v_logs always returns 1 row and overwrote FOUND=true.
-- Check v_row.id IS NULL instead so uninitialized settings return clean defaults.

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

  IF v_row.id IS NULL THEN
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
