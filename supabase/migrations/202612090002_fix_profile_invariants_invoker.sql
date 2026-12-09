-- Migration: 202612090002_fix_profile_invariants_invoker.sql
-- Fix: enforce_profile_invariants must be SECURITY INVOKER so current_user reflects
-- the calling PostgREST role ('authenticated' vs 'service_role'/'postgres').

CREATE OR REPLACE FUNCTION public.enforce_profile_invariants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_privileged boolean := (
    v_jwt_role = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin', 'service_role')
  );
BEGIN
  NEW.updated_at := now();

  IF NOT v_is_privileged THEN
    IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
      RAISE EXCEPTION 'account_status cannot be modified by standard users'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.category IS NOT NULL AND NEW.category IS DISTINCT FROM OLD.category THEN
      RAISE EXCEPTION 'profile category is immutable once set'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.affiliation_verified IS TRUE THEN
      RAISE EXCEPTION 'affiliation_verified cannot be set by users'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
