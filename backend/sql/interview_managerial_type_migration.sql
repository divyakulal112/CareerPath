-- CareerMind Mock Interview additive migration: support 'Managerial' interview_type
-- Safe to run on existing databases: preserves all interview_sessions and interview_answers rows.
-- Run this script in the Supabase SQL Editor.

ALTER TABLE public.interview_sessions
  DROP CONSTRAINT IF EXISTS interview_sessions_interview_type_check;

ALTER TABLE public.interview_sessions
  ADD CONSTRAINT interview_sessions_interview_type_check
  CHECK (interview_type IN ('Technical', 'Behavioral', 'HR', 'Managerial', 'Mixed'));
