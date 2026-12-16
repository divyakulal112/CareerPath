-- CareerMind Mock Interview & Interview Preparation schema and RLS policies
-- Run this script in the Supabase SQL Editor.

-- 1. Interview sessions table
CREATE TABLE IF NOT EXISTS public.interview_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  target_role text NOT NULL CHECK (char_length(trim(target_role)) >= 2),
  interview_type text NOT NULL DEFAULT 'Mixed' CHECK (
    interview_type IN ('Technical', 'Behavioral', 'HR', 'Mixed')
  ),
  difficulty text NOT NULL DEFAULT 'Intermediate' CHECK (
    difficulty IN ('Beginner', 'Intermediate', 'Advanced')
  ),
  status text NOT NULL DEFAULT 'In Progress' CHECK (
    status IN ('In Progress', 'Completed')
  ),
  total_questions integer NOT NULL DEFAULT 0 CHECK (total_questions >= 0 AND total_questions <= 50),
  answered_questions integer NOT NULL DEFAULT 0 CHECK (
    answered_questions >= 0 AND answered_questions <= total_questions
  ),
  overall_feedback jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Interview answers table
CREATE TABLE IF NOT EXISTS public.interview_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  question_order integer NOT NULL CHECK (question_order >= 1 AND question_order <= 50),
  question_text text NOT NULL CHECK (char_length(trim(question_text)) >= 5),
  question_category text,
  answer_text text,
  feedback_status text NOT NULL DEFAULT 'pending' CHECK (
    feedback_status IN ('pending', 'evaluated', 'ai_unavailable')
  ),
  feedback jsonb,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT interview_answers_session_question_order_unique UNIQUE (session_id, question_order)
);

-- 3. Indexes for common student queries
CREATE INDEX IF NOT EXISTS idx_interview_sessions_profile_created
  ON public.interview_sessions (profile_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_interview_sessions_profile_status
  ON public.interview_sessions (profile_id, status);

CREATE INDEX IF NOT EXISTS idx_interview_answers_session_order
  ON public.interview_answers (session_id, question_order ASC);

-- 4. Enable Row Level Security
ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interview_answers ENABLE ROW LEVEL SECURITY;

-- 5. Authenticated student ownership policies
DROP POLICY IF EXISTS "Students manage own interview sessions" ON public.interview_sessions;
CREATE POLICY "Students manage own interview sessions"
ON public.interview_sessions FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = interview_sessions.profile_id
      AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.student_profiles p
    WHERE p.id = interview_sessions.profile_id
      AND p.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Students manage own interview answers" ON public.interview_answers;
CREATE POLICY "Students manage own interview answers"
ON public.interview_answers FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.interview_sessions s
    JOIN public.student_profiles p ON p.id = s.profile_id
    WHERE s.id = interview_answers.session_id
      AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.interview_sessions s
    JOIN public.student_profiles p ON p.id = s.profile_id
    WHERE s.id = interview_answers.session_id
      AND p.user_id = auth.uid()
  )
);
