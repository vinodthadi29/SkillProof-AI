/*
# SkillProof AI - Core Schema

1. New Tables
- `tenants`: organizations using the platform (name, plan, created_at).
- `profiles`: one row per user, linked to auth.users. Holds role
  ('candidate' | 'admin'), full name and org membership.
- `analyses`: one row per skill-authenticity analysis. Stores submitted
  inputs (resume text, github username, project explanation, behavioral
  consent), the final Skill Authenticity Score, risk category,
  per-component scores and model version.
- `analysis_signals`: explainability records per analysis - one row per ML
  feature signal (component, name, value, impact in points, evidence text,
  severity). Powers the "Why this score" panel.
- `audit_logs`: security/usage log of key events (role changes, analyses).

2. Functions & Triggers
- `is_admin()`: SECURITY DEFINER helper used by RLS policies.
- `handle_new_user()` + trigger on auth.users: creates a profile row on
  signup. The very first user becomes 'admin', everyone else 'candidate'.
  All users join the default 'SkillProof AI' tenant.

3. Security
- RLS enabled on every table.
- profiles: self can read own row; admins can read all. No client inserts
  or updates (trigger + edge function handle writes).
- analyses / analysis_signals: owner-scoped reads for candidates, full
  reads for admins. Writes only via the ml-infer edge function
  (service_role).
- audit_logs: admin-only reads.
- service_role granted the privileges the edge functions need.
*/

-- ============ tenants ============
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','pro','enterprise')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

-- ============ profiles ============
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id),
  email text NOT NULL,
  full_name text,
  role text NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_profiles_tenant ON public.profiles(tenant_id);

-- ============ analyses ============
CREATE TABLE IF NOT EXISTS public.analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id),
  resume_text text NOT NULL,
  github_username text,
  project_explanation text NOT NULL,
  behavioral_consent boolean NOT NULL DEFAULT false,
  score integer NOT NULL CHECK (score >= 0 AND score <= 100),
  risk_category text NOT NULL CHECK (risk_category IN ('authentic','likely_authentic','uncertain','high_risk')),
  component_scores jsonb NOT NULL,
  model_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.analyses ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_analyses_user ON public.analyses(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analyses_tenant ON public.analyses(tenant_id, created_at DESC);

-- ============ analysis_signals ============
CREATE TABLE IF NOT EXISTS public.analysis_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_id uuid NOT NULL REFERENCES public.analyses(id) ON DELETE CASCADE,
  component text NOT NULL CHECK (component IN ('resume','semantic','github','behavioral')),
  signal_name text NOT NULL,
  value real NOT NULL DEFAULT 0,
  impact real NOT NULL DEFAULT 0,
  evidence text NOT NULL DEFAULT '',
  severity text NOT NULL DEFAULT 'neutral' CHECK (severity IN ('positive','neutral','warning','critical')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.analysis_signals ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_signals_analysis ON public.analysis_signals(analysis_id);

-- ============ audit_logs ============
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  action text NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============ admin helper ============
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============ new-user trigger ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  default_tenant uuid;
  is_first_user boolean;
BEGIN
  SELECT id INTO default_tenant FROM public.tenants WHERE name = 'SkillProof AI' LIMIT 1;
  IF default_tenant IS NULL THEN
    INSERT INTO public.tenants (name) VALUES ('SkillProof AI')
    RETURNING id INTO default_tenant;
  END IF;

  SELECT NOT EXISTS (SELECT 1 FROM public.profiles) INTO is_first_user;

  INSERT INTO public.profiles (id, email, full_name, role, tenant_id)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    CASE WHEN is_first_user THEN 'admin' ELSE 'candidate' END,
    default_tenant
  );
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ RLS policies ============
DROP POLICY IF EXISTS "authenticated_read_tenants" ON public.tenants;
CREATE POLICY "authenticated_read_tenants" ON public.tenants
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "read_own_profile" ON public.profiles;
CREATE POLICY "read_own_profile" ON public.profiles
FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "admins_read_all_profiles" ON public.profiles;
CREATE POLICY "admins_read_all_profiles" ON public.profiles
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "read_own_analyses" ON public.analyses;
CREATE POLICY "read_own_analyses" ON public.analyses
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "admins_read_all_analyses" ON public.analyses
;
CREATE POLICY "admins_read_all_analyses" ON public.analyses
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "read_own_analysis_signals" ON public.analysis_signals;
CREATE POLICY "read_own_analysis_signals" ON public.analysis_signals
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.analyses a WHERE a.id = analysis_id AND a.user_id = auth.uid())
);

DROP POLICY IF EXISTS "admins_read_all_analysis_signals" ON public.analysis_signals;
CREATE POLICY "admins_read_all_analysis_signals" ON public.analysis_signals
FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "admins_read_audit_logs" ON public.audit_logs;
CREATE POLICY "admins_read_audit_logs" ON public.audit_logs
FOR SELECT TO authenticated USING (public.is_admin());

-- ============ grants ============
GRANT SELECT ON public.tenants TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT ON public.analyses TO authenticated;
GRANT SELECT ON public.analysis_signals TO authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;

GRANT SELECT, UPDATE ON public.profiles TO service_role;
GRANT SELECT ON public.tenants TO service_role;
GRANT INSERT, SELECT ON public.analyses TO service_role;
GRANT INSERT, SELECT ON public.analysis_signals TO service_role;
GRANT INSERT, SELECT ON public.audit_logs TO service_role;
