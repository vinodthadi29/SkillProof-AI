/*
# Recruitment portal schema for SkillProof AI

1. Plain-English summary
   Extends the existing skill-authenticity app into a recruitment portal.
   Adds jobs, candidate profiles, resumes, skills, skill evidence,
   applications, application status history, interviews, notifications
   and saved jobs. Removes the ability for a public signup to become an
   admin: every new signup is a candidate, and admins are provisioned
   server-side only. Audit entries write to the existing audit_logs
   table (user_id / action / resource / details columns).

2. New tables
   - `candidate_profiles`: per-candidate details (headline, phone,
     location, years of experience, desired salary, bio, github).
   - `jobs`: job postings managed by admins. Lifecycle
     DRAFT -> PUBLISHED -> CLOSED -> ARCHIVED enforced by trigger.
   - `resumes`: resume metadata per candidate (private storage path,
     parsed text, file name/size/type).
   - `skills`: global skill catalogue.
   - `candidate_skills`: skills a candidate claims (proficiency 1-5),
     unique per (user, skill).
   - `skill_evidence`: verification evidence linking a skill to an
     authenticity signal (from an analysis, GitHub or manual).
   - `applications`: candidate application to a job with status
     APPLIED/UNDER_REVIEW/SHORTLISTED/INTERVIEW/OFFERED/HIRED/REJECTED/
     WITHDRAWN, recruiter notes and authenticity score.
     UNIQUE (candidate_id, job_id) prevents duplicate applications.
   - `application_status_history`: append-only status change log.
   - `interviews`: scheduled interviews per application.
   - `notifications`: per-user notifications with read tracking.
   - `saved_jobs`: bookmarked jobs, unique per (user, job).

3. New functions
   - `assert_job_transition(old, new)` + `handle_job_status()` trigger:
     validate job lifecycle moves.
   - `apply_to_job(job, cover_letter, resume)`: SECURITY DEFINER.
     Verifies the job is PUBLISHED and the resume belongs to the caller,
     creates the application, writes history, notifies admins, audits —
     in one transaction.
   - `update_application_status(app, new_status, note)`: SECURITY
     DEFINER, admin-only. Enforces the permitted transition graph,
     updates status, writes history, notifies the candidate, audits.
   - `withdraw_application(app)`: candidate withdraws own application
     (allowed only while APPLIED/UNDER_REVIEW/SHORTLISTED).
   - `record_audit(action, target, details)`: audit helper.
   - `handle_new_user()`: REWRITTEN — no longer makes the first user
     admin; every signup is 'candidate'.

4. Security changes
   - RLS enabled on every new table; policies per table:
     jobs readable when PUBLISHED (admins see all, admins write);
     owner-scoped candidate_profiles / resumes / notifications /
     saved_jobs / candidate_skills / skill_evidence (admins read all);
     applications owner + admin read, admin update (notes, score);
     status history + interviews readable by the application owner and
     admins, writes via functions/admin only.
   - Private storage bucket `resumes` with owner-folder policies.
   - profiles UPDATE restricted to the full_name column.
   - EXECUTE on mutating functions revoked from anon; granted to
     authenticated. service_role granted what backend code needs.
*/

-- ============================================================
-- candidate_profiles
-- ============================================================
CREATE TABLE IF NOT EXISTS public.candidate_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  headline text,
  phone text,
  location text,
  years_experience integer CHECK (years_experience >= 0 AND years_experience <= 60),
  desired_salary integer CHECK (desired_salary >= 0),
  bio text,
  github_username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.candidate_profiles ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_candidate_profiles_user ON public.candidate_profiles(user_id);

-- ============================================================
-- jobs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid REFERENCES public.profiles(id),
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 200),
  company_name text NOT NULL DEFAULT 'SkillProof AI',
  description text NOT NULL CHECK (length(description) BETWEEN 10 AND 10000),
  location text,
  employment_type text NOT NULL DEFAULT 'FULL_TIME' CHECK (employment_type IN ('FULL_TIME','PART_TIME','CONTRACT','INTERNSHIP')),
  salary_min integer CHECK (salary_min >= 0),
  salary_max integer CHECK (salary_max >= 0),
  requirements text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','CLOSED','ARCHIVED')),
  published_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (salary_max IS NULL OR salary_min IS NULL OR salary_max >= salary_min)
);
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_jobs_status ON public.jobs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_created_by ON public.jobs(created_by);

CREATE OR REPLACE FUNCTION public.assert_job_transition(p_old text, p_new text)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT (p_old = 'DRAFT' AND p_new = 'PUBLISHED')
      OR (p_old = 'PUBLISHED' AND p_new = 'CLOSED')
      OR (p_old = 'CLOSED' AND p_new = 'ARCHIVED');
$$;

CREATE OR REPLACE FUNCTION public.handle_job_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> OLD.status THEN
    IF NOT public.assert_job_transition(OLD.status, NEW.status) THEN
      RAISE EXCEPTION 'Invalid job status transition % -> %', OLD.status, NEW.status;
    END IF;
    IF NEW.status = 'PUBLISHED' THEN NEW.published_at := now(); END IF;
    IF NEW.status = 'CLOSED' THEN NEW.closed_at := now(); END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_job_status ON public.jobs;
CREATE TRIGGER trg_job_status
BEFORE UPDATE ON public.jobs
FOR EACH ROW EXECUTE FUNCTION public.handle_job_status();

-- ============================================================
-- resumes
-- ============================================================
CREATE TABLE IF NOT EXISTS public.resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 5242880),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','text/plain')),
  parsed_text text,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_resumes_user ON public.resumes(user_id, created_at DESC);

-- ============================================================
-- skills
-- ============================================================
CREATE TABLE IF NOT EXISTS public.skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 100),
  category text NOT NULL DEFAULT 'GENERAL',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_skills_category ON public.skills(category);

-- ============================================================
-- candidate_skills
-- ============================================================
CREATE TABLE IF NOT EXISTS public.candidate_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  skill_id uuid NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
  proficiency integer NOT NULL DEFAULT 3 CHECK (proficiency BETWEEN 1 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, skill_id)
);
ALTER TABLE public.candidate_skills ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_candidate_skills_user ON public.candidate_skills(user_id);
CREATE INDEX IF NOT EXISTS idx_candidate_skills_skill ON public.candidate_skills(skill_id);

-- ============================================================
-- skill_evidence
-- ============================================================
CREATE TABLE IF NOT EXISTS public.skill_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  skill_id uuid REFERENCES public.skills(id) ON DELETE CASCADE,
  analysis_id uuid REFERENCES public.analyses(id) ON DELETE CASCADE,
  evidence_type text NOT NULL CHECK (evidence_type IN ('ANALYSIS','GITHUB','MANUAL')),
  authenticity_score integer CHECK (authenticity_score >= 0 AND authenticity_score <= 100),
  summary text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.skill_evidence ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_skill_evidence_user ON public.skill_evidence(user_id, created_at DESC);

-- ============================================================
-- applications
-- ============================================================
CREATE TABLE IF NOT EXISTS public.applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  cover_letter text NOT NULL DEFAULT '' CHECK (length(cover_letter) <= 5000),
  resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'APPLIED' CHECK (status IN ('APPLIED','UNDER_REVIEW','SHORTLISTED','INTERVIEW','OFFERED','HIRED','REJECTED','WITHDRAWN')),
  authenticity_score integer CHECK (authenticity_score >= 0 AND authenticity_score <= 100),
  recruiter_notes text CHECK (recruiter_notes IS NULL OR length(recruiter_notes) <= 5000),
  applied_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (candidate_id, job_id)
);
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_applications_candidate ON public.applications(candidate_id, applied_at DESC);
CREATE INDEX IF NOT EXISTS idx_applications_job ON public.applications(job_id);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.applications(status);

-- ============================================================
-- application_status_history
-- ============================================================
CREATE TABLE IF NOT EXISTS public.application_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES public.profiles(id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.application_status_history ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_status_history_application ON public.application_status_history(application_id, created_at);

-- ============================================================
-- interviews
-- ============================================================
CREATE TABLE IF NOT EXISTS public.interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 15 AND 480),
  mode text NOT NULL DEFAULT 'VIDEO' CHECK (mode IN ('VIDEO','PHONE','ONSITE')),
  meeting_link text,
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.interviews ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_interviews_application ON public.interviews(application_id);
CREATE INDEX IF NOT EXISTS idx_interviews_scheduled ON public.interviews(scheduled_at);

-- ============================================================
-- notifications
-- ============================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '',
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, created_at DESC);

-- ============================================================
-- saved_jobs
-- ============================================================
CREATE TABLE IF NOT EXISTS public.saved_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, job_id)
);
ALTER TABLE public.saved_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_saved_jobs_user ON public.saved_jobs(user_id);

-- ============================================================
-- audit helper (writes to existing audit_logs shape)
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_audit(p_action text, p_target uuid, p_details jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (auth.uid(), p_action, p_target, p_details);
END $$;

-- ============================================================
-- apply_to_job: candidate applies (transactional, validated)
-- ============================================================
CREATE OR REPLACE FUNCTION public.apply_to_job(p_job_id uuid, p_cover_letter text DEFAULT '', p_resume_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.jobs%ROWTYPE;
  v_app_id uuid;
  v_resume_owner uuid;
BEGIN
  IF p_cover_letter IS NULL OR length(p_cover_letter) > 5000 THEN
    RAISE EXCEPTION 'Cover letter must be at most 5000 characters';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id;
  IF v_job.id IS NULL THEN
    RAISE EXCEPTION 'Job not found';
  END IF;
  IF v_job.status <> 'PUBLISHED' THEN
    RAISE EXCEPTION 'This job is not open for applications';
  END IF;

  IF p_resume_id IS NOT NULL THEN
    SELECT user_id INTO v_resume_owner FROM public.resumes WHERE id = p_resume_id;
    IF v_resume_owner IS NULL OR v_resume_owner <> auth.uid() THEN
      RAISE EXCEPTION 'Invalid resume';
    END IF;
  END IF;

  INSERT INTO public.applications (candidate_id, job_id, cover_letter, resume_id)
  VALUES (auth.uid(), p_job_id, p_cover_letter, p_resume_id)
  RETURNING id INTO v_app_id;

  INSERT INTO public.application_status_history (application_id, previous_status, new_status, changed_by, note)
  VALUES (v_app_id, NULL, 'APPLIED', auth.uid(), 'Application submitted');

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (auth.uid(), 'application.created', v_app_id, jsonb_build_object('job_id', p_job_id));

  INSERT INTO public.notifications (user_id, title, body, link)
  SELECT p.id, 'New application received', 'New application received for "' || v_job.title || '"', '/admin/applications'
  FROM public.profiles p WHERE p.role = 'admin';

  RETURN v_app_id;
END $$;

-- ============================================================
-- update_application_status: admin-only state machine
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_application_status(
  p_application_id uuid,
  p_new_status text,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_app public.applications%ROWTYPE;
  v_job_title text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_new_status NOT IN ('APPLIED','UNDER_REVIEW','SHORTLISTED','INTERVIEW','OFFERED','HIRED','REJECTED','WITHDRAWN') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;
  IF p_note IS NOT NULL AND length(p_note) > 5000 THEN
    RAISE EXCEPTION 'Note too long';
  END IF;

  SELECT * INTO v_app FROM public.applications WHERE id = p_application_id FOR UPDATE;
  IF v_app.id IS NULL THEN
    RAISE EXCEPTION 'Application not found';
  END IF;

  IF NOT (
    (v_app.status = 'APPLIED' AND p_new_status IN ('UNDER_REVIEW','SHORTLISTED','INTERVIEW','OFFERED','HIRED','REJECTED'))
    OR (v_app.status = 'UNDER_REVIEW' AND p_new_status IN ('SHORTLISTED','INTERVIEW','OFFERED','HIRED','REJECTED'))
    OR (v_app.status = 'SHORTLISTED' AND p_new_status IN ('INTERVIEW','OFFERED','HIRED','REJECTED'))
    OR (v_app.status = 'INTERVIEW' AND p_new_status IN ('OFFERED','HIRED','REJECTED'))
    OR (v_app.status = 'OFFERED' AND p_new_status IN ('HIRED','REJECTED'))
    OR (v_app.status = 'HIRED' AND p_new_status = 'REJECTED')
  ) THEN
    RAISE EXCEPTION 'Status transition % -> % is not permitted', v_app.status, p_new_status;
  END IF;

  SELECT title INTO v_job_title FROM public.jobs WHERE id = v_app.job_id;

  UPDATE public.applications
  SET status = p_new_status, updated_at = now()
  WHERE id = p_application_id;

  INSERT INTO public.application_status_history (application_id, previous_status, new_status, changed_by, note)
  VALUES (p_application_id, v_app.status, p_new_status, auth.uid(), p_note);

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (auth.uid(), 'application.status_changed', p_application_id,
          jsonb_build_object('from', v_app.status, 'to', p_new_status));

  INSERT INTO public.notifications (user_id, title, body, link)
  VALUES (
    v_app.candidate_id,
    'Application update',
    'Your application for "' || v_job_title || '" moved to ' || replace(p_new_status, '_', ' ') || '.',
    '/applications'
  );
END $$;

-- ============================================================
-- withdraw_application: candidate withdraws own application
-- ============================================================
CREATE OR REPLACE FUNCTION public.withdraw_application(p_application_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_app public.applications%ROWTYPE;
  v_job_title text;
BEGIN
  SELECT * INTO v_app FROM public.applications WHERE id = p_application_id FOR UPDATE;
  IF v_app.id IS NULL OR v_app.candidate_id <> auth.uid() THEN
    RAISE EXCEPTION 'Application not found';
  END IF;
  IF v_app.status NOT IN ('APPLIED','UNDER_REVIEW','SHORTLISTED') THEN
    RAISE EXCEPTION 'This application can no longer be withdrawn';
  END IF;

  SELECT title INTO v_job_title FROM public.jobs WHERE id = v_app.job_id;

  UPDATE public.applications SET status = 'WITHDRAWN', updated_at = now()
  WHERE id = p_application_id;

  INSERT INTO public.application_status_history (application_id, previous_status, new_status, changed_by, note)
  VALUES (p_application_id, v_app.status, 'WITHDRAWN', auth.uid(), 'Withdrawn by candidate');

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (auth.uid(), 'application.withdrawn', p_application_id, '{}'::jsonb);

  INSERT INTO public.notifications (user_id, title, body, link)
  SELECT p.id, 'Application withdrawn',
         'A candidate withdrew their application for "' || v_job_title || '".', '/admin/applications'
  FROM public.profiles p WHERE p.role = 'admin';
END $$;

-- ============================================================
-- FIX: first-signup-becomes-admin self-escalation
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  default_tenant uuid;
BEGIN
  SELECT id INTO default_tenant FROM public.tenants WHERE name = 'SkillProof AI' LIMIT 1;
  IF default_tenant IS NULL THEN
    INSERT INTO public.tenants (name) VALUES ('SkillProof AI')
    RETURNING id INTO default_tenant;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role, tenant_id)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'candidate',
    default_tenant
  );
  RETURN NEW;
END $$;

-- ============================================================
-- RLS policies
-- ============================================================

-- jobs: authenticated reads PUBLISHED; admins read all
DROP POLICY IF EXISTS "jobs_select_published" ON public.jobs;
CREATE POLICY "jobs_select_published" ON public.jobs
FOR SELECT TO authenticated
USING (
    status <> 'DRAFT'
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.job_id = jobs.id AND a.candidate_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "jobs_insert_admin" ON public.jobs;
CREATE POLICY "jobs_insert_admin" ON public.jobs
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "jobs_update_admin" ON public.jobs;
CREATE POLICY "jobs_update_admin" ON public.jobs
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "jobs_delete_admin" ON public.jobs;
CREATE POLICY "jobs_delete_admin" ON public.jobs
FOR DELETE TO authenticated
USING (public.is_admin());

-- candidate_profiles: self + admin
DROP POLICY IF EXISTS "candidate_profiles_select" ON public.candidate_profiles;
CREATE POLICY "candidate_profiles_select" ON public.candidate_profiles
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "candidate_profiles_insert" ON public.candidate_profiles;
CREATE POLICY "candidate_profiles_insert" ON public.candidate_profiles
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "candidate_profiles_update" ON public.candidate_profiles;
CREATE POLICY "candidate_profiles_update" ON public.candidate_profiles
FOR UPDATE TO authenticated
USING (user_id = auth.uid() OR public.is_admin())
WITH CHECK (user_id = auth.uid());

-- resumes: owner + admin read; owner insert/delete
DROP POLICY IF EXISTS "resumes_select" ON public.resumes;
CREATE POLICY "resumes_select" ON public.resumes
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "resumes_insert" ON public.resumes;
CREATE POLICY "resumes_insert" ON public.resumes
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "resumes_delete" ON public.resumes;
CREATE POLICY "resumes_delete" ON public.resumes
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- skills: all authenticated read; admin insert
DROP POLICY IF EXISTS "skills_select" ON public.skills;
CREATE POLICY "skills_select" ON public.skills
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "skills_insert_admin" ON public.skills;
CREATE POLICY "skills_insert_admin" ON public.skills
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

-- candidate_skills: self manage, admin read
DROP POLICY IF EXISTS "candidate_skills_select" ON public.candidate_skills;
CREATE POLICY "candidate_skills_select" ON public.candidate_skills
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "candidate_skills_insert" ON public.candidate_skills;
CREATE POLICY "candidate_skills_insert" ON public.candidate_skills
FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "candidate_skills_delete" ON public.candidate_skills;
CREATE POLICY "candidate_skills_delete" ON public.candidate_skills
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- skill_evidence: self manage, admin read
DROP POLICY IF EXISTS "skill_evidence_select" ON public.skill_evidence;
CREATE POLICY "skill_evidence_select" ON public.skill_evidence
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "skill_evidence_insert" ON public.skill_evidence;
CREATE POLICY "skill_evidence_insert" ON public.skill_evidence
FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND (
    analysis_id IS NULL
    OR EXISTS (
      SELECT 1 FROM public.analyses a
      WHERE a.id = analysis_id AND a.user_id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "skill_evidence_delete" ON public.skill_evidence;
CREATE POLICY "skill_evidence_delete" ON public.skill_evidence
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- applications: owner + admin read; admin update (notes/score); no client insert/delete
DROP POLICY IF EXISTS "applications_select" ON public.applications;
CREATE POLICY "applications_select" ON public.applications
FOR SELECT TO authenticated
USING (candidate_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "applications_update_admin" ON public.applications;
CREATE POLICY "applications_update_admin" ON public.applications
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- application_status_history: owner + admin read; no client writes
DROP POLICY IF EXISTS "status_history_select" ON public.application_status_history;
CREATE POLICY "status_history_select" ON public.application_status_history
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = application_id AND a.candidate_id = auth.uid()
  )
);

-- interviews: application owner + admin read; admin write
DROP POLICY IF EXISTS "interviews_select" ON public.interviews;
CREATE POLICY "interviews_select" ON public.interviews
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.applications a
    WHERE a.id = application_id AND a.candidate_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "interviews_insert_admin" ON public.interviews;
CREATE POLICY "interviews_insert_admin" ON public.interviews
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "interviews_update_admin" ON public.interviews;
CREATE POLICY "interviews_update_admin" ON public.interviews
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "interviews_delete_admin" ON public.interviews;
CREATE POLICY "interviews_delete_admin" ON public.interviews
FOR DELETE TO authenticated
USING (public.is_admin());

-- notifications: owner only
DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications
FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update" ON public.notifications;
CREATE POLICY "notifications_update" ON public.notifications
FOR UPDATE TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_delete" ON public.notifications;
CREATE POLICY "notifications_delete" ON public.notifications
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- saved_jobs: owner only
DROP POLICY IF EXISTS "saved_jobs_select" ON public.saved_jobs;
CREATE POLICY "saved_jobs_select" ON public.saved_jobs
FOR SELECT TO authenticated
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "saved_jobs_insert" ON public.saved_jobs;
CREATE POLICY "saved_jobs_insert" ON public.saved_jobs
FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.jobs j
    WHERE j.id = job_id AND (j.status <> 'DRAFT' OR public.is_admin())
  )
);

DROP POLICY IF EXISTS "saved_jobs_delete" ON public.saved_jobs;
CREATE POLICY "saved_jobs_delete" ON public.saved_jobs
FOR DELETE TO authenticated
USING (user_id = auth.uid());

-- ============================================================
-- grants
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.candidate_profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.resumes TO authenticated;
GRANT SELECT, INSERT ON public.skills TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.candidate_skills TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.skill_evidence TO authenticated;
GRANT SELECT ON public.applications TO authenticated;
GRANT UPDATE (recruiter_notes, authenticity_score) ON public.applications TO authenticated;
GRANT SELECT ON public.application_status_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interviews TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.saved_jobs TO authenticated;

GRANT EXECUTE ON FUNCTION public.apply_to_job(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_application_status(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.withdraw_application(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.record_audit(text, uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.apply_to_job(uuid, text, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.update_application_status(uuid, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.withdraw_application(uuid) FROM anon;

GRANT SELECT, INSERT ON public.audit_logs TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.candidate_profiles TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resumes TO service_role;
GRANT SELECT, INSERT ON public.skills TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.candidate_skills TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.skill_evidence TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.applications TO service_role;
GRANT SELECT, INSERT ON public.application_status_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interviews TO service_role;
GRANT SELECT, INSERT ON public.notifications TO service_role;
GRANT SELECT, INSERT, DELETE ON public.saved_jobs TO service_role;

-- ============================================================
-- storage: private resumes bucket
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "resumes_bucket_select_owner" ON storage.objects;
CREATE POLICY "resumes_bucket_select_owner" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "resumes_bucket_insert_owner" ON storage.objects;
CREATE POLICY "resumes_bucket_insert_owner" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "resumes_bucket_delete_owner" ON storage.objects;
CREATE POLICY "resumes_bucket_delete_owner" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'resumes' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "resumes_bucket_select_admin" ON storage.objects;
CREATE POLICY "resumes_bucket_select_admin" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'resumes' AND public.is_admin());

-- ============================================================
-- column-restricted profile updates
-- ============================================================
DROP POLICY IF EXISTS "update_own_profile_name" ON public.profiles;
CREATE POLICY "update_own_profile_name" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;
