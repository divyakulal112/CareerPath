-- CareerMind Resume Builder & Resume Analyzer schema and RLS policies
-- Run this script in the Supabase SQL Editor.

-- 1. Resumes table (structured resume builder drafts & uploaded resume metadata)
CREATE TABLE IF NOT EXISTS public.resumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  template text NOT NULL DEFAULT 'classic',
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_type text NOT NULL DEFAULT 'builder',
  storage_path text,
  file_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Saved resume analysis results
CREATE TABLE IF NOT EXISTS public.resume_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  resume_id uuid REFERENCES public.resumes(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  storage_path text,
  extracted_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  missing_sections text[] NOT NULL DEFAULT '{}',
  unclear_items text[] NOT NULL DEFAULT '{}',
  suggestions text[] NOT NULL DEFAULT '{}',
  target_role text,
  career_match jsonb,
  ai_feedback_status text NOT NULL DEFAULT 'unconfigured',
  gemini_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.resume_analyses
  ADD COLUMN IF NOT EXISTS gemini_analysis jsonb;

-- 3. Enable Row Level Security
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resume_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students manage own resumes" ON public.resumes;
CREATE POLICY "Students manage own resumes"
ON public.resumes FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = resumes.profile_id AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = resumes.profile_id AND p.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Students manage own resume analyses" ON public.resume_analyses;
CREATE POLICY "Students manage own resume analyses"
ON public.resume_analyses FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = resume_analyses.profile_id AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.student_profiles p
    WHERE p.id = resume_analyses.profile_id AND p.user_id = auth.uid()
  )
);

-- 4. Private Storage Bucket for uploaded PDF resumes
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('resumes', 'resumes', false, 5242880, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Students access own resume files" ON storage.objects;
CREATE POLICY "Students access own resume files"
ON storage.objects FOR ALL
TO authenticated
USING (
  bucket_id = 'resumes'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'resumes'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
