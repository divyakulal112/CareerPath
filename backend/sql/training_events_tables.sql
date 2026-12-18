-- CareerMind Phase 6: Training & Event Management Schema & RLS Policies
-- Review carefully and execute manually in the Supabase SQL Editor.
-- Preserves all existing student and placement tables untouched.

-- 1. Campus training sessions, workshops, seminars, and career events
CREATE TABLE IF NOT EXISTS public.training_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) >= 2),
  description text,
  category text NOT NULL DEFAULT 'Workshop'
    CHECK (
      category IN (
        'Workshop',
        'Technical Training',
        'Seminar',
        'Webinar',
        'Placement Training',
        'Career Guidance',
        'Other'
      )
    ),
  speaker text,
  event_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  venue_or_link text,
  is_online boolean NOT NULL DEFAULT false,
  max_capacity integer NOT NULL DEFAULT 100
    CHECK (max_capacity >= 1 AND max_capacity <= 10000),
  registration_deadline timestamptz,
  requires_approval boolean NOT NULL DEFAULT false,
  target_all_students boolean NOT NULL DEFAULT true,
  target_courses text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'Draft'
    CHECK (status IN ('Draft', 'Published', 'Cancelled', 'Completed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_events_time_order CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_training_events_status_date
  ON public.training_events (status, event_date);

CREATE INDEX IF NOT EXISTS idx_training_events_category
  ON public.training_events (category);

-- 2. Student registrations and admin-recorded attendance for training events
CREATE TABLE IF NOT EXISTS public.training_event_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.training_events(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  registration_status text NOT NULL DEFAULT 'Registered'
    CHECK (registration_status IN ('Pending', 'Registered', 'Approved', 'Rejected', 'Cancelled')),
  attendance_status text
    CHECK (attendance_status IS NULL OR attendance_status IN ('Present', 'Absent')),
  attendance_marked_at timestamptz,
  attendance_marked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_event_registrations_event_profile_unique UNIQUE (event_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_training_registrations_event_status
  ON public.training_event_registrations (event_id, registration_status);

CREATE INDEX IF NOT EXISTS idx_training_registrations_profile
  ON public.training_event_registrations (profile_id);

-- 3. Enable Row Level Security
ALTER TABLE public.training_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_event_registrations ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies: training_events
DROP POLICY IF EXISTS "Admins manage training events" ON public.training_events;
CREATE POLICY "Admins manage training events"
ON public.training_events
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

DROP POLICY IF EXISTS "Students read published or registered training events" ON public.training_events;
CREATE POLICY "Students read published or registered training events"
ON public.training_events
FOR SELECT
TO authenticated
USING (
  status IN ('Published', 'Completed')
  OR EXISTS (
    SELECT 1
    FROM public.training_event_registrations reg
    JOIN public.student_profiles p ON p.id = reg.profile_id
    WHERE reg.event_id = training_events.id
      AND p.user_id = auth.uid()
  )
);

-- 5. RLS Policies: training_event_registrations
-- Attendance and approval updates are strictly restricted to admins; student actions run through verified FastAPI endpoints.
DROP POLICY IF EXISTS "Admins manage training registrations" ON public.training_event_registrations;
CREATE POLICY "Admins manage training registrations"
ON public.training_event_registrations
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

DROP POLICY IF EXISTS "Students read own training registrations" ON public.training_event_registrations;
CREATE POLICY "Students read own training registrations"
ON public.training_event_registrations
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = training_event_registrations.profile_id
      AND p.user_id = auth.uid()
  )
);
