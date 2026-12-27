# CareerMind – Supabase PostgreSQL Database Schema Report

> **Inspection Mode:** Strictly read-only (`SET TRANSACTION READ ONLY`) against the live Supabase PostgreSQL instance configured in `.NET User Secrets`.
> **Safety:** No tables, columns, constraints, indexes, policies, or records were created, modified, or deleted. No credentials or connection strings are included in this report.

## 1. Database Overview

- **Engine:** `PostgreSQL 17.12 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit`
- **Schemas discovered:** 8 (application data lives exclusively in `public`; authentication users live in Supabase-managed `auth.users`)
- **Application tables (`public`):** 18
- **Total columns (`public`):** 183
- **Constraints (`public`):** 80 total — 18 Primary Keys, 24 Foreign Keys, 4 Unique Constraints, 34 Check Constraints
- **Indexes (`public`):** 42
- **Custom PostgreSQL Enums (`public`):** 0 (domain values are enforced via `CHECK` constraints on `text` columns)
- **Views (`public`):** 0
- **User-defined Triggers (`public`):** 0

## 2. Database Schemas

| Schema | Owner | Table Count | Role |
| :--- | :--- | :---: | :--- |
| `auth` | `supabase_admin` | 27 | Supabase Auth (stores `auth.users` referenced by 7 foreign keys) |
| `extensions` | `postgres` | 0 | PostgreSQL extensions installed by Supabase |
| `graphql` | `supabase_admin` | 0 | Supabase pg_graphql internal schema |
| `graphql_public` | `supabase_admin` | 0 | Supabase GraphQL public exposure schema |
| `public` | `pg_database_owner` | 18 | CareerMind application tables (all 18 project tables) |
| `realtime` | `supabase_admin` | 3 | Supabase Realtime internal tables |
| `storage` | `supabase_admin` | 10 | Supabase Storage (bucket/object metadata for uploaded resumes) |
| `vault` | `supabase_admin` | 1 | Supabase Vault secrets extension |

## 3. Mapping to CareerMind Application Modules

| CareerMind Module | Tables | Portal | Purpose |
| :--- | :--- | :--- | :--- |
| **Authentication & RBAC** | `user_roles` (→ `auth.users`) | Shared | Maps each Supabase Auth user UUID to verified `student` or `admin` role. |
| **Student Profile & Onboarding** | `student_profiles` | Student / Admin | Core student identity, academic details, career preferences, and root parent for student-owned records. |
| **Skills Inventory** | `student_skills` | Student / Admin | Tracks student skills, proficiency levels, and categories. |
| **Career Goals & Learning Roadmap** | `career_goals`, `roadmap_tasks` | Student | Stores target career roles and milestone/task checklists per goal. |
| **Resume Builder & AI Analyzer** | `resumes`, `resume_analyses` | Student / Admin | Stores uploaded/built resume metadata, Supabase Storage paths, PyMuPDF deterministic checks, and Gemini AI analysis results. |
| **Application Tracker** | `student_applications` | Student | Tracks external job/internship applications and pipeline statuses. |
| **Mock Interviews** | `interview_sessions`, `interview_answers` | Student | Stores AI/structured mock interview sessions, personas, questions, answers, and evaluations. |
| **Achievements & Gamification** | `student_achievements` | Student | Tracks unlocked student milestones with per-profile deduplication (`profile_id`, `achievement_key`). |
| **Notifications** | `student_notifications` | Student | In-app notifications with read tracking, action links, and deduplication keys. |
| **Placement Management** | `placement_companies`, `placement_drives`, `placement_drive_applications`, `placement_application_status_history` | Admin & Student | Campus placement companies, drives, student applications, and auditable status transitions. |
| **Training & Events** | `training_events`, `training_event_registrations` | Admin & Student | Workshops/seminars, capacity & schedule rules, student registrations, and attendance tracking. |

## 4. Relationships & Entity Relationship Diagram

### Key Structural Patterns
- **Central Hub (`student_profiles`):** 10 student-domain tables reference `student_profiles(id)` with `ON DELETE CASCADE`.
- **Auth Integration (`auth.users`):** 7 foreign keys cross from `public` into Supabase's `auth.users(id)`:
  - **1:1 (enforced by PK):** `user_roles(id) -> auth.users(id)` (`ON DELETE CASCADE`).
  - **1:1 / 1:N user-to-profile:** `student_profiles(user_id) -> auth.users(id)` (`ON DELETE CASCADE`).
  - **Audit / Admin references (`ON DELETE SET NULL`):** `placement_companies(created_by)`, `placement_drives(created_by)`, `placement_application_status_history(changed_by)`, `training_events(created_by)`, and `training_event_registrations(attendance_marked_by)`.
- **Many-to-Many Join Tables (with composite `UNIQUE` constraints):**
  - `placement_drive_applications` joins `placement_drives` ↔ `student_profiles` (`UNIQUE (drive_id, profile_id)`).
  - `training_event_registrations` joins `training_events` ↔ `student_profiles` (`UNIQUE (event_id, profile_id)`).
- **Delete Semantics:** `placement_drives(company_id) -> placement_companies(id)` uses `ON DELETE RESTRICT` (prevents deleting a company that still has drives); `resume_analyses(resume_id) -> resumes(id)` uses `ON DELETE SET NULL` (preserves analysis history if a resume is deleted).

```mermaid
erDiagram
    AUTH_USERS ||--o| user_roles : "id -> id"
    AUTH_USERS ||--o{ student_profiles : "user_id"
    student_profiles ||--o{ student_skills : "profile_id"
    student_profiles ||--o{ career_goals : "profile_id"
    career_goals ||--o{ roadmap_tasks : "goal_id"
    student_profiles ||--o{ resumes : "profile_id"
    student_profiles ||--o{ resume_analyses : "profile_id"
    resumes |o--o{ resume_analyses : "resume_id"
    student_profiles ||--o{ student_applications : "profile_id"
    student_profiles ||--o{ interview_sessions : "profile_id"
    interview_sessions ||--o{ interview_answers : "session_id"
    student_profiles ||--o{ student_achievements : "profile_id"
    student_profiles ||--o{ student_notifications : "profile_id"
    placement_companies ||--o{ placement_drives : "company_id"
    placement_drives ||--o{ placement_drive_applications : "drive_id"
    student_profiles ||--o{ placement_drive_applications : "profile_id"
    placement_drive_applications ||--o{ placement_application_status_history : "application_id"
    training_events ||--o{ training_event_registrations : "event_id"
    student_profiles ||--o{ training_event_registrations : "profile_id"
```

## 5. Important Constraints, Types & Security Observations

### 5.1 Foreign Keys (All 24)

| Table | Column(s) | References | On Delete / Definition |
| :--- | :--- | :--- | :--- |
| `career_goals` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `interview_answers` | `session_id` | `public.interview_sessions(id)` | `FOREIGN KEY (session_id) REFERENCES interview_sessions(id) ON DELETE CASCADE` |
| `interview_sessions` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `placement_application_status_history` | `application_id` | `public.placement_drive_applications(id)` | `FOREIGN KEY (application_id) REFERENCES placement_drive_applications(id) ON DELETE CASCADE` |
| `placement_application_status_history` | `changed_by` | `auth.users(id)` | `FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `placement_companies` | `created_by` | `auth.users(id)` | `FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `placement_drive_applications` | `drive_id` | `public.placement_drives(id)` | `FOREIGN KEY (drive_id) REFERENCES placement_drives(id) ON DELETE CASCADE` |
| `placement_drive_applications` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `placement_drives` | `company_id` | `public.placement_companies(id)` | `FOREIGN KEY (company_id) REFERENCES placement_companies(id) ON DELETE RESTRICT` |
| `placement_drives` | `created_by` | `auth.users(id)` | `FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `resume_analyses` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `resume_analyses` | `resume_id` | `public.resumes(id)` | `FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL` |
| `resumes` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `roadmap_tasks` | `goal_id` | `public.career_goals(id)` | `FOREIGN KEY (goal_id) REFERENCES career_goals(id) ON DELETE CASCADE` |
| `student_achievements` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `student_applications` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `student_notifications` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `student_profiles` | `user_id` | `auth.users(id)` | `FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE` |
| `student_skills` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `training_event_registrations` | `attendance_marked_by` | `auth.users(id)` | `FOREIGN KEY (attendance_marked_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `training_event_registrations` | `event_id` | `public.training_events(id)` | `FOREIGN KEY (event_id) REFERENCES training_events(id) ON DELETE CASCADE` |
| `training_event_registrations` | `profile_id` | `public.student_profiles(id)` | `FOREIGN KEY (profile_id) REFERENCES student_profiles(id) ON DELETE CASCADE` |
| `training_events` | `created_by` | `auth.users(id)` | `FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL` |
| `user_roles` | `id` | `auth.users(id)` | `FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE` |

### 5.2 Unique Constraints (All 4)

| Table | Constraint Name | Definition |
| :--- | :--- | :--- |
| `interview_answers` | `interview_answers_session_question_order_unique` | `UNIQUE (session_id, question_order)` |
| `placement_drive_applications` | `placement_drive_applications_drive_profile_unique` | `UNIQUE (drive_id, profile_id)` |
| `student_achievements` | `student_achievements_profile_key_unique` | `UNIQUE (profile_id, achievement_key)` |
| `training_event_registrations` | `training_event_registrations_event_profile_unique` | `UNIQUE (event_id, profile_id)` |

### 5.3 PostgreSQL Data Types → .NET 10 / Npgsql Mapping Notes

| PostgreSQL Type | Column Count | Recommended .NET 10 / EF Core Mapping |
| :--- | :---: | :--- |
| `text` | 77 | `string` |
| `uuid` | 41 | `Guid` |
| `timestamp with time zone` | 31 | `DateTimeOffset` (or UTC `DateTime` with Npgsql) |
| `text[]` | 8 | `string[]` or `List<string>` (native Npgsql array mapping) |
| `integer` | 7 | `int` |
| `jsonb` | 6 | `JsonDocument` or `string` with `.HasColumnType("jsonb")` |
| `boolean` | 6 | `bool` |
| `date` | 4 | `DateOnly` |
| `time without time zone` | 2 | `TimeOnly` |
| `integer[]` | 1 | `int[]` or `List<int>` (native Npgsql array mapping) |

### 5.4 Row Level Security (RLS) Status

- **All 18 `public` tables have RLS enabled (`relrowsecurity = true`)** and none use `FORCE ROW LEVEL SECURITY` (`relforcerowsecurity = false`).
- **Direct EF Core implication:** Connecting as `postgres` bypasses RLS, so ASP.NET Core services **must** enforce `user_id` / `profile_id` ownership and `student`/`admin` role authorization in application code.
- **Notable observation:** `student_skills` has RLS enabled (`true`) with **0 RLS policies** (the remaining 17 tables have 1–4 policies each). This works for backend service-role / `postgres` access, while blocking direct anon/authenticated PostgREST access.

## 6. Table-by-Table Schema Reference (`public`)

### `career_goals`
- **Columns:** 9 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | YES | — | FK → `public.student_profiles(id)` |
| 3 | `target_role` | `text` | NO | — | — |
| 4 | `industry` | `text` | YES | — | — |
| 5 | `description` | `text` | YES | — | — |
| 6 | `target_date` | `date` | YES | — | — |
| 7 | `priority` | `text` | YES | `'Medium'::text` | — |
| 8 | `status` | `text` | YES | `'Not Started'::text` | — |
| 9 | `created_at` | `timestamp with time zone` | YES | `now()` | — |

**Indexes:**
- `career_goals_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX career_goals_pkey ON public.career_goals USING btree (id)`

### `interview_answers`
- **Columns:** 12 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 4

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `session_id` | `uuid` | NO | — | FK → `public.interview_sessions(id)` |
| 3 | `question_order` | `integer` | NO | — | — |
| 4 | `question_text` | `text` | NO | — | — |
| 5 | `question_category` | `text` | YES | — | — |
| 6 | `answer_text` | `text` | YES | — | — |
| 7 | `feedback_status` | `text` | NO | `'pending'::text` | — |
| 8 | `feedback` | `jsonb` | YES | — | — |
| 9 | `answered_at` | `timestamp with time zone` | YES | — | — |
| 10 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 11 | `is_follow_up` | `boolean` | NO | `false` | — |
| 12 | `parent_question_order` | `integer` | YES | — | — |

**Unique Constraints:**
- `interview_answers_session_question_order_unique`: `UNIQUE (session_id, question_order)`

**Check Constraints:**
- `interview_answers_feedback_status_check`: `CHECK (feedback_status = ANY (ARRAY['pending'::text, 'evaluated'::text, 'ai_unavailable'::text]))`
- `interview_answers_question_order_check`: `CHECK (question_order >= 1 AND question_order <= 50)`
- `interview_answers_question_text_check`: `CHECK (char_length(TRIM(BOTH FROM question_text)) >= 5)`

**Indexes:**
- `interview_answers_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX interview_answers_pkey ON public.interview_answers USING btree (id)`
- `interview_answers_session_question_order_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX interview_answers_session_question_order_unique ON public.interview_answers USING btree (session_id, question_order)`
- `idx_interview_answers_parent_order` (btree): `CREATE INDEX idx_interview_answers_parent_order ON public.interview_answers USING btree (session_id, parent_question_order) WHERE (parent_question_order IS NOT NULL)`
- `idx_interview_answers_session_order` (btree): `CREATE INDEX idx_interview_answers_session_order ON public.interview_answers USING btree (session_id, question_order)`

### `interview_sessions`
- **Columns:** 12 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `target_role` | `text` | NO | — | — |
| 4 | `interview_type` | `text` | NO | `'Mixed'::text` | — |
| 5 | `difficulty` | `text` | NO | `'Intermediate'::text` | — |
| 6 | `status` | `text` | NO | `'In Progress'::text` | — |
| 7 | `total_questions` | `integer` | NO | `0` | — |
| 8 | `answered_questions` | `integer` | NO | `0` | — |
| 9 | `overall_feedback` | `jsonb` | YES | — | — |
| 10 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 11 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |
| 12 | `persona` | `text` | NO | `'Technical Lead'::text` | — |

**Check Constraints:**
- `interview_sessions_check`: `CHECK (answered_questions >= 0 AND answered_questions <= total_questions)`
- `interview_sessions_difficulty_check`: `CHECK (difficulty = ANY (ARRAY['Beginner'::text, 'Intermediate'::text, 'Advanced'::text]))`
- `interview_sessions_interview_type_check`: `CHECK (interview_type = ANY (ARRAY['Technical'::text, 'Behavioral'::text, 'HR'::text, 'Managerial'::text, 'Mixed'::text]))`
- `interview_sessions_persona_check`: `CHECK (persona = ANY (ARRAY['HR Recruiter'::text, 'Technical Lead'::text, 'Hiring Manager'::text]))`
- `interview_sessions_status_check`: `CHECK (status = ANY (ARRAY['In Progress'::text, 'Completed'::text]))`
- `interview_sessions_target_role_check`: `CHECK (char_length(TRIM(BOTH FROM target_role)) >= 2)`
- `interview_sessions_total_questions_check`: `CHECK (total_questions >= 0 AND total_questions <= 50)`

**Indexes:**
- `interview_sessions_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX interview_sessions_pkey ON public.interview_sessions USING btree (id)`
- `idx_interview_sessions_profile_created` (btree): `CREATE INDEX idx_interview_sessions_profile_created ON public.interview_sessions USING btree (profile_id, created_at DESC)`
- `idx_interview_sessions_profile_status` (btree): `CREATE INDEX idx_interview_sessions_profile_status ON public.interview_sessions USING btree (profile_id, status)`

### `placement_application_status_history`
- **Columns:** 7 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 2

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `application_id` | `uuid` | NO | — | FK → `public.placement_drive_applications(id)` |
| 3 | `from_status` | `text` | YES | — | — |
| 4 | `to_status` | `text` | NO | — | — |
| 5 | `changed_by` | `uuid` | YES | — | FK → `auth.users(id)` |
| 6 | `note` | `text` | YES | — | — |
| 7 | `changed_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `placement_application_status_history_from_status_check`: `CHECK (from_status IS NULL OR (from_status = ANY (ARRAY['Applied'::text, 'Shortlisted'::text, 'Interview'::text, 'Selected'::text, 'Rejected'::text])))`
- `placement_application_status_history_to_status_check`: `CHECK (to_status = ANY (ARRAY['Applied'::text, 'Shortlisted'::text, 'Interview'::text, 'Selected'::text, 'Rejected'::text]))`

**Indexes:**
- `placement_application_status_history_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX placement_application_status_history_pkey ON public.placement_application_status_history USING btree (id)`
- `idx_placement_app_history_app_changed` (btree): `CREATE INDEX idx_placement_app_history_app_changed ON public.placement_application_status_history USING btree (application_id, changed_at DESC)`

### `placement_companies`
- **Columns:** 9 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 2

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `name` | `text` | NO | — | — |
| 3 | `description` | `text` | YES | — | — |
| 4 | `website` | `text` | YES | — | — |
| 5 | `location` | `text` | YES | — | — |
| 6 | `industry` | `text` | YES | — | — |
| 7 | `created_by` | `uuid` | YES | — | FK → `auth.users(id)` |
| 8 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 9 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `placement_companies_name_check`: `CHECK (char_length(btrim(name)) >= 2)`

**Indexes:**
- `placement_companies_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX placement_companies_pkey ON public.placement_companies USING btree (id)`
- `idx_placement_companies_name_lower` (btree): `CREATE INDEX idx_placement_companies_name_lower ON public.placement_companies USING btree (lower(name))`

### `placement_drive_applications`
- **Columns:** 7 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 4

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `drive_id` | `uuid` | NO | — | FK → `public.placement_drives(id)` |
| 3 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 4 | `status` | `text` | NO | `'Applied'::text` | — |
| 5 | `notes` | `text` | YES | — | — |
| 6 | `applied_at` | `timestamp with time zone` | NO | `now()` | — |
| 7 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Unique Constraints:**
- `placement_drive_applications_drive_profile_unique`: `UNIQUE (drive_id, profile_id)`

**Check Constraints:**
- `placement_drive_applications_status_check`: `CHECK (status = ANY (ARRAY['Applied'::text, 'Shortlisted'::text, 'Interview'::text, 'Selected'::text, 'Rejected'::text]))`

**Indexes:**
- `placement_drive_applications_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX placement_drive_applications_pkey ON public.placement_drive_applications USING btree (id)`
- `placement_drive_applications_drive_profile_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX placement_drive_applications_drive_profile_unique ON public.placement_drive_applications USING btree (drive_id, profile_id)`
- `idx_placement_drive_apps_drive_status` (btree): `CREATE INDEX idx_placement_drive_apps_drive_status ON public.placement_drive_applications USING btree (drive_id, status)`
- `idx_placement_drive_apps_profile` (btree): `CREATE INDEX idx_placement_drive_apps_profile ON public.placement_drive_applications USING btree (profile_id)`

### `placement_drives`
- **Columns:** 16 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `company_id` | `uuid` | NO | — | FK → `public.placement_companies(id)` |
| 3 | `job_title` | `text` | NO | — | — |
| 4 | `job_description` | `text` | YES | — | — |
| 5 | `location` | `text` | YES | — | — |
| 6 | `salary_package` | `text` | YES | — | — |
| 7 | `eligible_courses` | `text[]` | NO | `'{}'::text[]` | — |
| 8 | `eligible_graduation_years` | `integer[]` | NO | `'{}'::integer[]` | — |
| 9 | `min_profile_completion_pct` | `integer` | NO | `0` | — |
| 10 | `require_resume` | `boolean` | NO | `false` | — |
| 11 | `required_skills` | `text[]` | NO | `'{}'::text[]` | — |
| 12 | `application_deadline` | `timestamp with time zone` | YES | — | — |
| 13 | `status` | `text` | NO | `'Open'::text` | — |
| 14 | `created_by` | `uuid` | YES | — | FK → `auth.users(id)` |
| 15 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 16 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `placement_drives_job_title_check`: `CHECK (char_length(btrim(job_title)) >= 2)`
- `placement_drives_min_profile_completion_pct_check`: `CHECK (min_profile_completion_pct >= 0 AND min_profile_completion_pct <= 100)`
- `placement_drives_status_check`: `CHECK (status = ANY (ARRAY['Open'::text, 'Closed'::text, 'Cancelled'::text]))`

**Indexes:**
- `placement_drives_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX placement_drives_pkey ON public.placement_drives USING btree (id)`
- `idx_placement_drives_company_status` (btree): `CREATE INDEX idx_placement_drives_company_status ON public.placement_drives USING btree (company_id, status)`
- `idx_placement_drives_status_deadline` (btree): `CREATE INDEX idx_placement_drives_status_deadline ON public.placement_drives USING btree (status, application_deadline)`

### `resume_analyses`
- **Columns:** 13 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `resume_id` | `uuid` | YES | — | FK → `public.resumes(id)` |
| 4 | `file_name` | `text` | NO | — | — |
| 5 | `storage_path` | `text` | YES | — | — |
| 6 | `extracted_data` | `jsonb` | NO | `'{}'::jsonb` | — |
| 7 | `missing_sections` | `text[]` | NO | `'{}'::text[]` | — |
| 8 | `unclear_items` | `text[]` | NO | `'{}'::text[]` | — |
| 9 | `suggestions` | `text[]` | NO | `'{}'::text[]` | — |
| 10 | `target_role` | `text` | YES | — | — |
| 11 | `career_match` | `jsonb` | YES | — | — |
| 12 | `ai_feedback_status` | `text` | NO | `'unconfigured'::text` | — |
| 13 | `created_at` | `timestamp with time zone` | NO | `now()` | — |

**Indexes:**
- `resume_analyses_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX resume_analyses_pkey ON public.resume_analyses USING btree (id)`

### `resumes`
- **Columns:** 10 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `title` | `text` | NO | — | — |
| 4 | `template` | `text` | NO | `'classic'::text` | — |
| 5 | `content` | `jsonb` | NO | `'{}'::jsonb` | — |
| 6 | `source_type` | `text` | NO | `'builder'::text` | — |
| 7 | `storage_path` | `text` | YES | — | — |
| 8 | `file_name` | `text` | YES | — | — |
| 9 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 10 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Indexes:**
- `resumes_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX resumes_pkey ON public.resumes USING btree (id)`

### `roadmap_tasks`
- **Columns:** 8 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `goal_id` | `uuid` | YES | — | FK → `public.career_goals(id)` |
| 3 | `title` | `text` | NO | — | — |
| 4 | `description` | `text` | YES | — | — |
| 5 | `category` | `text` | YES | — | — |
| 6 | `duration` | `text` | YES | — | — |
| 7 | `status` | `text` | YES | `'Not Started'::text` | — |
| 8 | `created_at` | `timestamp with time zone` | YES | `now()` | — |

**Indexes:**
- `roadmap_tasks_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX roadmap_tasks_pkey ON public.roadmap_tasks USING btree (id)`

### `student_achievements`
- **Columns:** 6 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `achievement_key` | `text` | NO | — | — |
| 4 | `category` | `text` | NO | — | — |
| 5 | `unlocked_at` | `timestamp with time zone` | NO | `now()` | — |
| 6 | `metadata` | `jsonb` | YES | — | — |

**Unique Constraints:**
- `student_achievements_profile_key_unique`: `UNIQUE (profile_id, achievement_key)`

**Check Constraints:**
- `student_achievements_achievement_key_check`: `CHECK (char_length(TRIM(BOTH FROM achievement_key)) >= 2 AND char_length(achievement_key) <= 100)`
- `student_achievements_category_check`: `CHECK (category = ANY (ARRAY['Profile'::text, 'Skills'::text, 'Roadmap'::text, 'Resume'::text, 'Applications'::text, 'Interviews'::text]))`

**Indexes:**
- `student_achievements_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX student_achievements_pkey ON public.student_achievements USING btree (id)`
- `student_achievements_profile_key_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX student_achievements_profile_key_unique ON public.student_achievements USING btree (profile_id, achievement_key)`
- `idx_student_achievements_profile_unlocked` (btree): `CREATE INDEX idx_student_achievements_profile_unlocked ON public.student_achievements USING btree (profile_id, unlocked_at DESC)`

### `student_applications`
- **Columns:** 17 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `external_opportunity_id` | `text` | YES | — | — |
| 4 | `source` | `text` | NO | `'Manual'::text` | — |
| 5 | `source_url` | `text` | YES | — | — |
| 6 | `title` | `text` | NO | — | — |
| 7 | `company` | `text` | YES | — | — |
| 8 | `location` | `text` | YES | — | — |
| 9 | `opportunity_type` | `text` | YES | — | — |
| 10 | `work_mode` | `text` | YES | — | — |
| 11 | `skills` | `text[]` | NO | `'{}'::text[]` | — |
| 12 | `status` | `text` | NO | `'Saved'::text` | — |
| 13 | `applied_date` | `date` | YES | — | — |
| 14 | `deadline_date` | `date` | YES | — | — |
| 15 | `notes` | `text` | YES | — | — |
| 16 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 17 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `student_applications_status_check`: `CHECK (status = ANY (ARRAY['Saved'::text, 'Applied'::text, 'Assessment'::text, 'Interview'::text, 'Offer'::text, 'Rejected'::text, 'Withdrawn'::text]))`

**Indexes:**
- `student_applications_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX student_applications_pkey ON public.student_applications USING btree (id)`
- `student_applications_unique_external` (UNIQUE, btree): `CREATE UNIQUE INDEX student_applications_unique_external ON public.student_applications USING btree (profile_id, source, external_opportunity_id) WHERE (external_opportunity_id IS NOT NULL)`
- `student_applications_profile_idx` (btree): `CREATE INDEX student_applications_profile_idx ON public.student_applications USING btree (profile_id)`

### `student_notifications`
- **Columns:** 10 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 3 | `notification_type` | `text` | NO | — | — |
| 4 | `title` | `text` | NO | — | — |
| 5 | `message` | `text` | NO | — | — |
| 6 | `action_url` | `text` | YES | — | — |
| 7 | `dedupe_key` | `text` | YES | — | — |
| 8 | `is_read` | `boolean` | NO | `false` | — |
| 9 | `read_at` | `timestamp with time zone` | YES | — | — |
| 10 | `created_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `student_notifications_action_url_check`: `CHECK (action_url IS NULL OR "left"(action_url, 1) = '/'::text AND POSITION(('//'::text) IN (action_url)) = 0 AND char_length(action_url) <= 255)`
- `student_notifications_dedupe_key_check`: `CHECK (dedupe_key IS NULL OR char_length(TRIM(BOTH FROM dedupe_key)) >= 1 AND char_length(dedupe_key) <= 160)`
- `student_notifications_message_check`: `CHECK (char_length(TRIM(BOTH FROM message)) >= 1 AND char_length(message) <= 1000)`
- `student_notifications_notification_type_check`: `CHECK (notification_type = ANY (ARRAY['achievement'::text, 'deadline'::text, 'interview'::text, 'application'::text, 'resume'::text, 'system'::text]))`
- `student_notifications_read_at_consistency`: `CHECK (is_read = true OR read_at IS NULL)`
- `student_notifications_title_check`: `CHECK (char_length(TRIM(BOTH FROM title)) >= 1 AND char_length(title) <= 200)`

**Indexes:**
- `student_notifications_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX student_notifications_pkey ON public.student_notifications USING btree (id)`
- `idx_student_notifications_profile_dedupe_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX idx_student_notifications_profile_dedupe_unique ON public.student_notifications USING btree (profile_id, dedupe_key) WHERE (dedupe_key IS NOT NULL)`
- `idx_student_notifications_profile_read_created` (btree): `CREATE INDEX idx_student_notifications_profile_read_created ON public.student_notifications USING btree (profile_id, is_read, created_at DESC)`

### `student_profiles`
- **Columns:** 9 | **RLS Enabled:** `True` (4 policies) | **Indexes:** 2

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `full_name` | `text` | NO | — | — |
| 3 | `course` | `text` | YES | — | — |
| 4 | `specialization` | `text` | YES | — | — |
| 5 | `graduation_year` | `integer` | YES | — | — |
| 6 | `target_role` | `text` | YES | — | — |
| 7 | `interests` | `text[]` | YES | — | — |
| 8 | `created_at` | `timestamp with time zone` | YES | `now()` | — |
| 9 | `user_id` | `uuid` | YES | — | FK → `auth.users(id)` |

**Indexes:**
- `student_profiles_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX student_profiles_pkey ON public.student_profiles USING btree (id)`
- `student_profiles_user_id_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX student_profiles_user_id_unique ON public.student_profiles USING btree (user_id) WHERE (user_id IS NOT NULL)`

### `student_skills`
- **Columns:** 7 | **RLS Enabled:** `True` (0 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `profile_id` | `uuid` | YES | — | FK → `public.student_profiles(id)` |
| 3 | `skill_name` | `text` | NO | — | — |
| 4 | `category` | `text` | NO | — | — |
| 5 | `proficiency` | `text` | NO | — | — |
| 6 | `description` | `text` | YES | — | — |
| 7 | `created_at` | `timestamp with time zone` | YES | `now()` | — |

**Indexes:**
- `student_skills_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX student_skills_pkey ON public.student_skills USING btree (id)`

### `training_event_registrations`
- **Columns:** 9 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 4

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `event_id` | `uuid` | NO | — | FK → `public.training_events(id)` |
| 3 | `profile_id` | `uuid` | NO | — | FK → `public.student_profiles(id)` |
| 4 | `registration_status` | `text` | NO | `'Registered'::text` | — |
| 5 | `attendance_status` | `text` | YES | — | — |
| 6 | `attendance_marked_at` | `timestamp with time zone` | YES | — | — |
| 7 | `attendance_marked_by` | `uuid` | YES | — | FK → `auth.users(id)` |
| 8 | `registered_at` | `timestamp with time zone` | NO | `now()` | — |
| 9 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Unique Constraints:**
- `training_event_registrations_event_profile_unique`: `UNIQUE (event_id, profile_id)`

**Check Constraints:**
- `training_event_registrations_attendance_status_check`: `CHECK (attendance_status IS NULL OR (attendance_status = ANY (ARRAY['Present'::text, 'Absent'::text])))`
- `training_event_registrations_registration_status_check`: `CHECK (registration_status = ANY (ARRAY['Pending'::text, 'Registered'::text, 'Approved'::text, 'Rejected'::text, 'Cancelled'::text]))`

**Indexes:**
- `training_event_registrations_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX training_event_registrations_pkey ON public.training_event_registrations USING btree (id)`
- `training_event_registrations_event_profile_unique` (UNIQUE, btree): `CREATE UNIQUE INDEX training_event_registrations_event_profile_unique ON public.training_event_registrations USING btree (event_id, profile_id)`
- `idx_training_registrations_event_status` (btree): `CREATE INDEX idx_training_registrations_event_status ON public.training_event_registrations USING btree (event_id, registration_status)`
- `idx_training_registrations_profile` (btree): `CREATE INDEX idx_training_registrations_profile ON public.training_event_registrations USING btree (profile_id)`

### `training_events`
- **Columns:** 19 | **RLS Enabled:** `True` (2 policies) | **Indexes:** 3

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| 2 | `title` | `text` | NO | — | — |
| 3 | `description` | `text` | YES | — | — |
| 4 | `category` | `text` | NO | `'Workshop'::text` | — |
| 5 | `speaker` | `text` | YES | — | — |
| 6 | `event_date` | `date` | NO | — | — |
| 7 | `start_time` | `time without time zone` | NO | — | — |
| 8 | `end_time` | `time without time zone` | NO | — | — |
| 9 | `venue_or_link` | `text` | YES | — | — |
| 10 | `is_online` | `boolean` | NO | `false` | — |
| 11 | `max_capacity` | `integer` | NO | `100` | — |
| 12 | `registration_deadline` | `timestamp with time zone` | YES | — | — |
| 13 | `requires_approval` | `boolean` | NO | `false` | — |
| 14 | `target_all_students` | `boolean` | NO | `true` | — |
| 15 | `target_courses` | `text[]` | NO | `'{}'::text[]` | — |
| 16 | `status` | `text` | NO | `'Draft'::text` | — |
| 17 | `created_by` | `uuid` | YES | — | FK → `auth.users(id)` |
| 18 | `created_at` | `timestamp with time zone` | NO | `now()` | — |
| 19 | `updated_at` | `timestamp with time zone` | NO | `now()` | — |

**Check Constraints:**
- `training_events_category_check`: `CHECK (category = ANY (ARRAY['Workshop'::text, 'Technical Training'::text, 'Seminar'::text, 'Webinar'::text, 'Placement Training'::text, 'Career Guidance'::text, 'Other'::text]))`
- `training_events_max_capacity_check`: `CHECK (max_capacity >= 1 AND max_capacity <= 10000)`
- `training_events_status_check`: `CHECK (status = ANY (ARRAY['Draft'::text, 'Published'::text, 'Cancelled'::text, 'Completed'::text]))`
- `training_events_time_order`: `CHECK (end_time > start_time)`
- `training_events_title_check`: `CHECK (char_length(btrim(title)) >= 2)`

**Indexes:**
- `training_events_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX training_events_pkey ON public.training_events USING btree (id)`
- `idx_training_events_category` (btree): `CREATE INDEX idx_training_events_category ON public.training_events USING btree (category)`
- `idx_training_events_status_date` (btree): `CREATE INDEX idx_training_events_status_date ON public.training_events USING btree (status, event_date)`

### `user_roles`
- **Columns:** 3 | **RLS Enabled:** `True` (1 policies) | **Indexes:** 1

| # | Column | PostgreSQL Type | Nullable | Default | Keys |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `id` | `uuid` | NO | — | PK, FK → `auth.users(id)` |
| 2 | `role` | `text` | NO | — | — |
| 3 | `created_at` | `timestamp with time zone` | YES | `now()` | — |

**Check Constraints:**
- `user_roles_role_check`: `CHECK (role = ANY (ARRAY['student'::text, 'admin'::text]))`

**Indexes:**
- `user_roles_pkey` (PRIMARY, btree): `CREATE UNIQUE INDEX user_roles_pkey ON public.user_roles USING btree (id)`

