-- Migration: 202612090001_module1_auth_profiles.sql
-- Module 1: User Authentication, Role and Profile Management
-- Enforces FR1.1-FR1.7, FR2.1-FR2.7, ER-01, ER-02, ER-24, SEC-2, SEC-3, SEC-4, SEC-7, CON-15.

CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;

DO $$ BEGIN
  CREATE TYPE public.profile_category AS ENUM ('student', 'developer', 'recruiter');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.profile_visibility AS ENUM ('private', 'public');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.account_status AS ENUM ('active', 'disabled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('system_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.auth_event_type AS ENUM (
    'signup',
    'signin_ok',
    'signin_fail',
    'oauth_denied',
    'reset_requested',
    'reset_completed',
    'signout',
    'github_connected',
    'github_disconnected',
    'github_revoked'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Universities (self-declared student affiliation list; verified always false in Phase 1)
CREATE TABLE IF NOT EXISTS public.universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name extensions.citext NOT NULL UNIQUE,
  country text,
  is_user_submitted boolean NOT NULL DEFAULT false,
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT universities_name_length CHECK (char_length(name::text) BETWEEN 2 AND 160),
  CONSTRAINT universities_unverified_phase1 CHECK (NOT verified)
);

-- 2. User profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username extensions.citext UNIQUE,
  display_name text,
  bio text,
  headline text,
  location text,
  website_url text,
  skills text[] NOT NULL DEFAULT '{}',
  category public.profile_category,
  onboarding_completed boolean NOT NULL DEFAULT false,
  university_id uuid REFERENCES public.universities(id) ON DELETE SET NULL,
  affiliation_verified boolean NOT NULL DEFAULT false,
  profile_visibility public.profile_visibility NOT NULL DEFAULT 'private',
  share_university boolean NOT NULL DEFAULT false,
  share_github boolean NOT NULL DEFAULT false,
  share_skills boolean NOT NULL DEFAULT false,
  leaderboard_opt_in boolean NOT NULL DEFAULT false,
  account_status public.account_status NOT NULL DEFAULT 'active',
  avatar_url text,
  github_login_cache text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_format CHECK (
    username IS NULL OR (
      char_length(username::text) BETWEEN 3 AND 30
      AND username::text ~ '^[a-z0-9](?:[a-z0-9_-]{1,28}[a-z0-9])$'
      AND lower(username::text) NOT IN (
        'admin', 'api', 'auth', 'compare', 'dashboard', 'docs',
        'forgot-password', 'gituni', 'help', 'login', 'onboarding',
        'privacy', 'profile', 'register', 'repositories', 'reset-password',
        'settings', 'support', 'terms', 'u', 'verify-email'
      )
    )
  ),
  CONSTRAINT profiles_display_name_len CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 80),
  CONSTRAINT profiles_bio_len CHECK (bio IS NULL OR char_length(bio) <= 500),
  CONSTRAINT profiles_headline_len CHECK (headline IS NULL OR char_length(headline) <= 120),
  CONSTRAINT profiles_location_len CHECK (location IS NULL OR char_length(location) <= 80),
  CONSTRAINT profiles_website_https CHECK (website_url IS NULL OR website_url ~ '^https://[^\s]+$'),
  CONSTRAINT profiles_skills_cap CHECK (cardinality(skills) <= 30),
  CONSTRAINT profiles_onboarding_complete_fields CHECK (
    NOT onboarding_completed OR (category IS NOT NULL AND username IS NOT NULL)
  ),
  CONSTRAINT profiles_university_students_only CHECK (
    university_id IS NULL OR category = 'student'
  ),
  CONSTRAINT profiles_affiliation_unverified_phase1 CHECK (NOT affiliation_verified),
  CONSTRAINT profiles_leaderboard_no_recruiters CHECK (
    NOT leaderboard_opt_in OR category IN ('student', 'developer')
  )
);

-- 3. Separate administrative roles table (never writable or readable by standard clients)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

-- 4. Sanitized security event audit log (never stores tokens, passwords, or other users' emails)
CREATE TABLE IF NOT EXISTS public.auth_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event public.auth_event_type NOT NULL,
  ip_hash text,
  email_hash text,
  user_agent_family text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_events_user_created
  ON public.auth_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_events_rate_limit
  ON public.auth_events (event, email_hash, ip_hash, created_at DESC);

-- 5. Security-definer helper functions
CREATE OR REPLACE FUNCTION public.current_user_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'system_admin'
      AND p.account_status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.get_my_account_status()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.account_status::text
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

-- 6. New-user provisioning trigger (never trusts role/admin/status from raw_user_meta_data)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_cat text;
  v_category public.profile_category := NULL;
  v_display text;
  v_avatar text;
BEGIN
  v_raw_cat := lower(trim(COALESCE(NEW.raw_user_meta_data ->> 'category', '')));
  IF v_raw_cat IN ('student', 'developer', 'recruiter') THEN
    v_category := v_raw_cat::public.profile_category;
  END IF;

  v_display := NULLIF(left(trim(COALESCE(
    NEW.raw_user_meta_data ->> 'display_name',
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'name',
    ''
  )), 80), '');

  v_avatar := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', '')), '');
  IF v_avatar IS NOT NULL AND v_avatar !~ '^https://avatars\.githubusercontent\.com/' THEN
    v_avatar := NULL;
  END IF;

  INSERT INTO public.profiles (id, display_name, category, avatar_url)
  VALUES (NEW.id, v_display, v_category, v_avatar)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7. Profile invariants trigger (category immutability once set, account_status protected)
CREATE OR REPLACE FUNCTION public.enforce_profile_invariants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := current_setting('request.jwt.claim.role', true);
  v_is_privileged boolean := (v_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin'));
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

DROP TRIGGER IF EXISTS trg_profiles_invariants ON public.profiles;
CREATE TRIGGER trg_profiles_invariants
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_invariants();

-- 8. Public profile surface (only opted-in fields of active, public, onboarded profiles)
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  p.username::text AS username,
  p.display_name,
  p.category,
  p.bio,
  p.headline,
  p.location,
  p.website_url,
  p.avatar_url,
  CASE WHEN p.share_skills THEN p.skills ELSE '{}'::text[] END AS skills,
  CASE WHEN p.share_university AND p.category = 'student' THEN u.name::text ELSE NULL END AS university_name,
  p.affiliation_verified,
  CASE WHEN p.share_github THEN p.github_login_cache ELSE NULL END AS github_login,
  p.created_at
FROM public.profiles p
LEFT JOIN public.universities u ON u.id = p.university_id
WHERE p.profile_visibility = 'public'
  AND p.account_status = 'active'
  AND p.onboarding_completed = true
  AND p.username IS NOT NULL;

-- 9. Row Level Security & Least-Privilege Grants
ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.universities FORCE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.auth_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_roles FROM anon, authenticated;
REVOKE ALL ON public.auth_events FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.auth_events FROM authenticated;
REVOKE ALL ON public.profiles FROM anon;
REVOKE INSERT, DELETE ON public.profiles FROM authenticated;
REVOKE ALL ON public.universities FROM anon;
REVOKE UPDATE, DELETE ON public.universities FROM authenticated;

GRANT SELECT ON public.public_profiles TO anon, authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT ON public.universities TO authenticated;
GRANT SELECT ON public.auth_events TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_account_status() TO authenticated;

-- Policies: profiles
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() AND public.current_user_active());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() AND public.current_user_active())
  WITH CHECK (id = auth.uid() AND public.current_user_active());

-- Policies: universities
DROP POLICY IF EXISTS universities_select_active ON public.universities;
CREATE POLICY universities_select_active ON public.universities
  FOR SELECT TO authenticated
  USING (public.current_user_active());

DROP POLICY IF EXISTS universities_insert_submitted ON public.universities;
CREATE POLICY universities_insert_submitted ON public.universities
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_active()
    AND is_user_submitted = true
    AND verified = false
  );

-- Policies: auth_events (owner read-only; server inserts via service role)
DROP POLICY IF EXISTS auth_events_select_own ON public.auth_events;
CREATE POLICY auth_events_select_own ON public.auth_events
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_active());
