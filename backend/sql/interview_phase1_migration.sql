-- CareerMind Mock Interview Phase 1 (Conversational Engine & Personas) additive migration
-- Safe to run on existing databases: preserves all interview_sessions and interview_answers rows.
-- Run this script in the Supabase SQL Editor.

-- 1. Add interviewer persona to interview_sessions
ALTER TABLE public.interview_sessions
  ADD COLUMN IF NOT EXISTS persona text NOT NULL DEFAULT 'Technical Lead';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'interview_sessions_persona_check'
  ) THEN
    ALTER TABLE public.interview_sessions
      ADD CONSTRAINT interview_sessions_persona_check
      CHECK (persona IN ('HR Recruiter', 'Technical Lead', 'Hiring Manager'));
  END IF;
END $$;

-- 2. Add follow-up tracking columns to interview_answers
ALTER TABLE public.interview_answers
  ADD COLUMN IF NOT EXISTS is_follow_up boolean NOT NULL DEFAULT false;

ALTER TABLE public.interview_answers
  ADD COLUMN IF NOT EXISTS parent_question_order integer;

CREATE INDEX IF NOT EXISTS idx_interview_answers_parent_order
  ON public.interview_answers (session_id, parent_question_order)
  WHERE parent_question_order IS NOT NULL;
