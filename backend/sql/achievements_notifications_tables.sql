-- CareerMind Achievements & Notifications schema and RLS policies
-- Safe to run on existing databases: does not modify existing tables or insert sample data.
-- Run this script in the Supabase SQL Editor.

-- 1. Student achievements table (earned milestones derived from real activity)
CREATE TABLE IF NOT EXISTS public.student_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  achievement_key text NOT NULL CHECK (
    char_length(trim(achievement_key)) >= 2
    AND char_length(achievement_key) <= 100
  ),
  category text NOT NULL CHECK (
    category IN ('Profile', 'Skills', 'Roadmap', 'Resume', 'Applications', 'Interviews')
  ),
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb,
  CONSTRAINT student_achievements_profile_key_unique UNIQUE (profile_id, achievement_key)
);

-- 2. Student notifications table (real event alerts, deadline reminders, and milestone notices)
CREATE TABLE IF NOT EXISTS public.student_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  notification_type text NOT NULL CHECK (
    notification_type IN ('achievement', 'deadline', 'interview', 'application', 'resume', 'system')
  ),
  title text NOT NULL CHECK (
    char_length(trim(title)) >= 1
    AND char_length(title) <= 200
  ),
  message text NOT NULL CHECK (
    char_length(trim(message)) >= 1
    AND char_length(message) <= 1000
  ),
  action_url text CHECK (
    action_url IS NULL
    OR (
      left(action_url, 1) = '/'
      AND position('//' IN action_url) = 0
      AND char_length(action_url) <= 255
    )
  ),
  dedupe_key text CHECK (
    dedupe_key IS NULL
    OR (
      char_length(trim(dedupe_key)) >= 1
      AND char_length(dedupe_key) <= 160
    )
  ),
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_notifications_read_at_consistency CHECK (
    is_read = true OR read_at IS NULL
  )
);

-- 3. Indexes for common student queries and notification deduplication
CREATE INDEX IF NOT EXISTS idx_student_achievements_profile_unlocked
  ON public.student_achievements (profile_id, unlocked_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_notifications_profile_read_created
  ON public.student_notifications (profile_id, is_read, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_notifications_profile_dedupe_unique
  ON public.student_notifications (profile_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- 4. Enable Row Level Security
ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_notifications ENABLE ROW LEVEL SECURITY;

-- 5. Authenticated student ownership policies
DROP POLICY IF EXISTS "Students manage own achievements" ON public.student_achievements;
CREATE POLICY "Students manage own achievements"
ON public.student_achievements FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = student_achievements.profile_id
      AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = student_achievements.profile_id
      AND p.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Students manage own notifications" ON public.student_notifications;
CREATE POLICY "Students manage own notifications"
ON public.student_notifications FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = student_notifications.profile_id
      AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = student_notifications.profile_id
      AND p.user_id = auth.uid()
  )
);
