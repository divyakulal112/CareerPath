-- CareerMind Phase 4: Placement Management Schema & RLS Policies
-- Review carefully and execute manually in the Supabase SQL Editor.
-- Preserves existing public.student_applications and all student portal tables untouched.

-- 1. Companies participating in campus placements
CREATE TABLE IF NOT EXISTS public.placement_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) >= 2),
  description text,
  website text,
  location text,
  industry text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_placement_companies_name_lower
  ON public.placement_companies (lower(name));

-- 2. Campus placement drives linked to companies
CREATE TABLE IF NOT EXISTS public.placement_drives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.placement_companies(id) ON DELETE RESTRICT,
  job_title text NOT NULL CHECK (char_length(btrim(job_title)) >= 2),
  job_description text,
  location text,
  salary_package text,
  eligible_courses text[] NOT NULL DEFAULT '{}',
  eligible_graduation_years integer[] NOT NULL DEFAULT '{}',
  min_profile_completion_pct integer NOT NULL DEFAULT 0
    CHECK (min_profile_completion_pct >= 0 AND min_profile_completion_pct <= 100),
  require_resume boolean NOT NULL DEFAULT false,
  required_skills text[] NOT NULL DEFAULT '{}',
  application_deadline timestamptz,
  status text NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'Closed', 'Cancelled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_placement_drives_company_status
  ON public.placement_drives (company_id, status);

CREATE INDEX IF NOT EXISTS idx_placement_drives_status_deadline
  ON public.placement_drives (status, application_deadline);

-- 3. Student applications for campus placement drives (separate from student_applications)
CREATE TABLE IF NOT EXISTS public.placement_drive_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id uuid NOT NULL REFERENCES public.placement_drives(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'Applied'
    CHECK (status IN ('Applied', 'Shortlisted', 'Interview', 'Selected', 'Rejected')),
  notes text,
  applied_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT placement_drive_applications_drive_profile_unique UNIQUE (drive_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_placement_drive_apps_drive_status
  ON public.placement_drive_applications (drive_id, status);

CREATE INDEX IF NOT EXISTS idx_placement_drive_apps_profile
  ON public.placement_drive_applications (profile_id);

-- 4. Traceable audit log of every application status change
CREATE TABLE IF NOT EXISTS public.placement_application_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.placement_drive_applications(id) ON DELETE CASCADE,
  from_status text
    CHECK (from_status IS NULL OR from_status IN ('Applied', 'Shortlisted', 'Interview', 'Selected', 'Rejected')),
  to_status text NOT NULL
    CHECK (to_status IN ('Applied', 'Shortlisted', 'Interview', 'Selected', 'Rejected')),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_placement_app_history_app_changed
  ON public.placement_application_status_history (application_id, changed_at DESC);

-- 5. Enable Row Level Security on all new tables
ALTER TABLE public.placement_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_drives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_drive_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_application_status_history ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies: placement_companies
DROP POLICY IF EXISTS "Admins manage placement companies" ON public.placement_companies;
CREATE POLICY "Admins manage placement companies"
ON public.placement_companies
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
);

DROP POLICY IF EXISTS "Authenticated users read placement companies" ON public.placement_companies;
CREATE POLICY "Authenticated users read placement companies"
ON public.placement_companies
FOR SELECT
TO authenticated
USING (true);

-- 7. RLS Policies: placement_drives
DROP POLICY IF EXISTS "Admins manage placement drives" ON public.placement_drives;
CREATE POLICY "Admins manage placement drives"
ON public.placement_drives
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
);

DROP POLICY IF EXISTS "Students read open placement drives" ON public.placement_drives;
CREATE POLICY "Students read open placement drives"
ON public.placement_drives
FOR SELECT
TO authenticated
USING (
  status = 'Open'
  OR EXISTS (
    SELECT 1
    FROM public.placement_drive_applications a
    JOIN public.student_profiles p ON p.id = a.profile_id
    WHERE a.drive_id = placement_drives.id
      AND p.user_id = auth.uid()
  )
);

-- 8. RLS Policies: placement_drive_applications
-- Students may only READ their own applications; they cannot modify status or records.
DROP POLICY IF EXISTS "Admins manage placement drive applications" ON public.placement_drive_applications;
CREATE POLICY "Admins manage placement drive applications"
ON public.placement_drive_applications
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
);

DROP POLICY IF EXISTS "Students view own placement drive applications" ON public.placement_drive_applications;
CREATE POLICY "Students view own placement drive applications"
ON public.placement_drive_applications
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = placement_drive_applications.profile_id
      AND p.user_id = auth.uid()
  )
);

-- 9. RLS Policies: placement_application_status_history
-- Audit history is admin-writable only; students may only read history for their own applications.
DROP POLICY IF EXISTS "Admins manage placement status history" ON public.placement_application_status_history;
CREATE POLICY "Admins manage placement status history"
ON public.placement_application_status_history
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.id = auth.uid() AND r.role = 'admin'
  )
);

DROP POLICY IF EXISTS "Students view own placement status history" ON public.placement_application_status_history;
CREATE POLICY "Students view own placement status history"
ON public.placement_application_status_history
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.placement_drive_applications a
    JOIN public.student_profiles p ON p.id = a.profile_id
    WHERE a.id = placement_application_status_history.application_id
      AND p.user_id = auth.uid()
  )
);
