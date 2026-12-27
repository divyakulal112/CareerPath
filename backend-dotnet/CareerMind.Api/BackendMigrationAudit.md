# CareerMind – FastAPI to ASP.NET Core 10 Backend Migration Audit

> **Audit Mode:** Strictly read-only inspection of `backend/` (Python FastAPI), `frontend/` (React 19 + Vite), `backend-dotnet/CareerMind.Api/` (ASP.NET Core 10), and the live Supabase PostgreSQL schema (`DatabaseSchemaReport.md`).
> **Scope:** Backend migration only — CareerMind is an existing, working application. No existing files, database tables, or records were modified.

---

## 1. Executive Summary

| Metric | FastAPI (`backend/`) | ASP.NET Core 10 (`backend-dotnet/CareerMind.Api/`) | Status |
| :--- | :---: | :---: | :--- |
| **Total API Endpoints** | **90** (89 in routers + `/api/db-health`) | **1** (`/api/health/database` — new) | **0 / 90** FastAPI endpoints migrated |
| **Supabase Tables Mapped** | 18 (via Supabase REST client) | **18 / 18** (via EF Core 10 + Npgsql) | **Complete** |
| **Database Connectivity** | Supabase HTTPS REST API | Direct PostgreSQL Session Pooler (`SELECT 1` verified) | **Complete** |
| **Auth & RBAC (`student` / `admin`)** | Supabase Bearer JWT + `user_roles` | Not yet configured | **Missing** |
| **CORS & Global Exception Handling** | Configured (`ALLOWED_ORIGINS`, `{ detail }`) | Not yet configured | **Missing** |
| **JSON Contract (`snake_case`)** | Native Pydantic `snake_case` | Defaults to `camelCase` | **Must configure** |
| **External Integrations** | Supabase Storage, Gemini AI, PyMuPDF, Youth4Work | None yet | **Missing** |

---

## 2. What Is Already Implemented & Must Be Reused

### Keep Untouched (Existing Working System)
- **React 19 + Vite Frontend (`frontend/`):** 12 Student pages, 4 Admin pages, Supabase Auth UI (`Login.jsx`, `Signup.jsx`, `AuthContext.jsx`), and single API client (`frontend/src/services/api.js` using `VITE_API_BASE_URL`).
- **Supabase Database (18 tables in `public`) & Supabase Auth (`auth.users`) & Storage:** Existing production schema and data remain the single source of truth — **no new tables, no migrations**.
- **Original FastAPI Backend (`backend/`):** Remains untouched as the reference implementation and production fallback until full .NET parity is verified.

### Reusable Foundation Already Built in `backend-dotnet/CareerMind.Api/`
- Clean single-project layered folder structure: `Controllers/`, `Models/`, `DTOs/`, `Services/`, `Interfaces/`, `Data/`, `Middleware/`, `Repositories/`, `Validators/`.
- Live Supabase PostgreSQL connection via Npgsql 10 + EF Core 10 reading `ConnectionStrings:Supabase` from `.NET User Secrets` (Session Pooler, `SSL Mode=Require`).
- All **18 EF Core entity classes** in `Models/` (with `PlacementDrive` cleanly named) and complete Fluent API configuration in `Data/CareerMindDbContext.cs` (18 `DbSet<>`, 17 intra-`public` FK relationships, 6 `jsonb` columns, native `List<string>`/`List<int>` arrays, `DateOnly`/`TimeOnly`).
- Read-only `GET /api/health/database` (`HealthController.cs`) with `NpgsqlConnectionStringBuilder` validation and `SELECT 1`.
- Verified live schema documentation (`DatabaseSchemaReport.md`) and `.NET 10` OpenAPI (`/openapi/v1.json`).

---

## 3. Existing Student & Admin Functionality

### Student Portal (12 Frontend Pages → 57 FastAPI Endpoints)
1. **Dashboard (`/dashboard`):** Aggregates profile, skills, career goals, roadmap tasks, applications, notifications, and placement deadlines.
2. **My Profile (`/profile`):** View, create, update, and delete student profile (`student_profiles`).
3. **My Skills (`/skills`):** Full CRUD for skills inventory & proficiency levels (`student_skills`).
4. **Career Explorer (`/career-explorer`):** Role recommendations & opportunity matching (`GET /api/career`, `GET /api/opportunities` via Youth4Work).
5. **Learning Roadmap (`/learning-roadmap`):** Career goals CRUD (`career_goals`) + roadmap tasks CRUD (`roadmap_tasks`).
6. **Resume Builder & AI Analyzer (`/resume`):** Resume drafts CRUD (`resumes`), PDF export, PDF upload to Supabase Storage, PyMuPDF text extraction + deterministic checks, synchronous & asynchronous Gemini AI contextual analysis + job polling, target-role matching, and saved analysis history (`resume_analyses`).
7. **Mock Interviews (`/mock-interviews`):** AI/structured interview session creation (standard & SSE streaming), answer submission with AI evaluation, session completion, and history (`interview_sessions`, `interview_answers`).
8. **Application Tracker (`/applications`):** External job/internship application tracking CRUD (`student_applications`).
9. **Placement Opportunities (`/placement-opportunities`):** Browse open campus placement drives, view eligibility/details, apply, and track placement application status (`placement_drives`, `placement_drive_applications`).
10. **Training & Events (`/training-events`):** Browse published events, view details, register, cancel, and view personal registrations (`training_events`, `training_event_registrations`).
11. **Achievements (`/achievements`):** Automatic milestone evaluation and unlocked badges (`student_achievements`).
12. **Notifications (`/notifications`):** List notifications, mark single/all as read, delete (`student_notifications`).

### Admin Portal (4 Frontend Pages → 29 FastAPI Endpoints)
1. **Admin Dashboard (`/admin`):** Platform-wide KPIs and overview metrics (`GET /api/admin/overview`, `GET /api/admin/placements`).
2. **Student Management (`/admin/students`):** Student directory, individual student detail view, and secure in-app resume PDF preview (stream PDF, metadata, and per-page rendered PNGs).
3. **Placement Management (`/admin/placements`):** Placement summary, companies CRUD, placement drives CRUD & status transitions, drive eligibility checks, drive applications management, and auditable status history (`placement_companies`, `placement_drives`, `placement_drive_applications`, `placement_application_status_history`).
4. **Training & Event Management (`/admin/training-events`):** Training dashboard, events CRUD & status transitions, registration approval/rejection, attendance marking, summary reports, and CSV export (`training_events`, `training_event_registrations`).

---

## 4. Supabase Authentication & Role Handling

### How It Works Today (React + FastAPI)
1. **Login / Signup:** Handled directly between React (`AuthContext.jsx`) and Supabase Auth (`signInWithPassword`, `signUp`). Neither backend handles passwords or issues JWTs.
2. **Frontend Requests:** `frontend/src/services/api.js` attaches `Authorization: Bearer <supabase_access_token>` to every protected request and automatically refreshes the session once on `401`.
3. **Backend Verification (`backend/app/core/auth.py`):**
   - Validates the Bearer JWT via `supabase.auth.get_user(token)` (returns `401` with `WWW-Authenticate: Bearer` if missing/invalid/expired).
   - Queries `public.user_roles` by `id = user.id` (returns `503` if lookup fails, `403` if no valid `student` or `admin` role exists).
   - Enforces route-level guards: `require_student` (`role == "student"`) and `require_admin` (`role == "admin"`).

### What Must Be Implemented in ASP.NET Core 10
- **JWT Bearer Authentication** (`Microsoft.AspNetCore.Authentication.JwtBearer`) validating Supabase-issued tokens (issuer `https://<project-ref>.supabase.co/auth/v1`, audience `authenticated`, signature via Supabase JWKS or JWT secret) **or** a verified token-introspection handler.
- **Role Claims Transformation** querying `CareerMindDbContext.UserRoles` (`id == userId`) to attach `ClaimTypes.Role` (`student` / `admin`) and enforce `[Authorize(Policy = "Student")]` and `[Authorize(Policy = "Admin")]`.
- **Mandatory Ownership Enforcement:** Because EF Core connects as `postgres` (which **bypasses Supabase RLS**), every student service/repository **must** resolve `student_profiles.id` from the authenticated `user_id` and filter every read/write/delete by `profile_id`!

---

## 5. Complete FastAPI Endpoint Inventory & .NET Migration Status (90 Endpoints)

### 5.1 System & Public (4 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | `health` | Not migrated |
| `GET` | `/health` | Public | `health` | Not migrated |
| `GET` | `/api/db-health` | Public | `main.py` | Partial (`.NET` has `GET /api/health/database`) |
| `GET` | `/api/career` | Public | `career` | Not migrated |

### 5.2 Student Profile & Skills (11 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/profiles/me` | Student | `profiles` | Not migrated |
| `POST` | `/api/profiles` | Student | `profiles` | Not migrated |
| `PATCH` | `/api/profiles/me` | Student | `profiles` | Not migrated |
| `GET` | `/api/profiles/{profile_id}` | Student | `profiles` | Not migrated |
| `PATCH` | `/api/profiles/{profile_id}` | Student | `profiles` | Not migrated |
| `DELETE` | `/api/profiles/{profile_id}` | Student | `profiles` | Not migrated |
| `GET` | `/api/skills/me` | Student | `skills` | Not migrated |
| `GET` | `/api/skills/{profile_id}` | Student | `skills` | Not migrated |
| `POST` | `/api/skills` | Student | `skills` | Not migrated |
| `PATCH` | `/api/skills/{skill_id}` | Student | `skills` | Not migrated |
| `DELETE` | `/api/skills/{skill_id}` | Student | `skills` | Not migrated |

### 5.3 Career Goals & Learning Roadmap (8 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/goals/me` | Student | `career_goals` | Not migrated |
| `POST` | `/api/goals` | Student | `career_goals` | Not migrated |
| `PATCH` | `/api/goals/{goal_id}` | Student | `career_goals` | Not migrated |
| `DELETE` | `/api/goals/{goal_id}` | Student | `career_goals` | Not migrated |
| `GET` | `/api/roadmap-tasks/me` | Student | `career_goals` | Not migrated |
| `POST` | `/api/roadmap-tasks` | Student | `career_goals` | Not migrated |
| `PATCH` | `/api/roadmap-tasks/{task_id}` | Student | `career_goals` | Not migrated |
| `DELETE` | `/api/roadmap-tasks/{task_id}` | Student | `career_goals` | Not migrated |

### 5.4 Applications, Opportunities, Achievements & Notifications (10 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/applications/me` | Student | `applications` | Not migrated |
| `POST` | `/api/applications` | Student | `applications` | Not migrated |
| `PATCH` | `/api/applications/{application_id}` | Student | `applications` | Not migrated |
| `DELETE` | `/api/applications/{application_id}` | Student | `applications` | Not migrated |
| `GET` | `/api/opportunities` | Student | `opportunities` | Not migrated |
| `GET` | `/api/achievements/me` | Student | `achievements` | Not migrated |
| `GET` | `/api/notifications/me` | Student | `notifications` | Not migrated |
| `PATCH` | `/api/notifications/read-all` | Student | `notifications` | Not migrated |
| `PATCH` | `/api/notifications/{notification_id}/read` | Student | `notifications` | Not migrated |
| `DELETE` | `/api/notifications/{notification_id}` | Student | `notifications` | Not migrated |

### 5.5 Resumes & AI Resume Analysis (12 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/resumes/me` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes` | Student | `resumes` | Not migrated |
| `PATCH` | `/api/resumes/{resume_id}` | Student | `resumes` | Not migrated |
| `DELETE` | `/api/resumes/{resume_id}` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes/export-pdf` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes/analyze` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes/analyze-async` | Student | `resumes` | Not migrated |
| `GET` | `/api/resumes/analyze/jobs/{job_id}` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes/match-role` | Student | `resumes` | Not migrated |
| `GET` | `/api/resumes/analyses/me` | Student | `resumes` | Not migrated |
| `POST` | `/api/resumes/analyses` | Student | `resumes` | Not migrated |
| `DELETE` | `/api/resumes/analyses/{analysis_id}` | Student | `resumes` | Not migrated |

### 5.6 Mock Interviews (7 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/interviews/sessions` | Student | `interviews` | Not migrated |
| `POST` | `/api/interviews/sessions/stream` | Student | `interviews` | Not migrated |
| `GET` | `/api/interviews/sessions/me` | Student | `interviews` | Not migrated |
| `GET` | `/api/interviews/sessions/{session_id}` | Student | `interviews` | Not migrated |
| `POST` | `/api/interviews/sessions/{session_id}/answers` | Student | `interviews` | Not migrated |
| `PATCH` | `/api/interviews/sessions/{session_id}/complete` | Student | `interviews` | Not migrated |
| `DELETE` | `/api/interviews/sessions/{session_id}` | Student | `interviews` | Not migrated |

### 5.7 Student Placements & Training Events (9 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/placements/drives` | Student | `student_placements` | Not migrated |
| `GET` | `/api/placements/drives/{drive_id}` | Student | `student_placements` | Not migrated |
| `POST` | `/api/placements/drives/{drive_id}/apply` | Student | `student_placements` | Not migrated |
| `GET` | `/api/placements/applications/me` | Student | `student_placements` | Not migrated |
| `GET` | `/api/training-events` | Student | `student_training_events` | Not migrated |
| `GET` | `/api/training-events/registrations/me` | Student | `student_training_events` | Not migrated |
| `GET` | `/api/training-events/{event_id}` | Student | `student_training_events` | Not migrated |
| `POST` | `/api/training-events/{event_id}/register` | Student | `student_training_events` | Not migrated |
| `PATCH` | `/api/training-events/{event_id}/cancel` | Student | `student_training_events` | Not migrated |

### 5.8 Admin Overview & Student Management (7 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/overview` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/students` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/students/{profile_id}` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/students/{profile_id}/resumes/{record_id}/pdf` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/students/{profile_id}/resumes/{record_id}/pdf/meta` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/students/{profile_id}/resumes/{record_id}/pdf/pages/{page_number}` | Admin | `admin` | Not migrated |
| `GET` | `/api/admin/placements` | Admin | `admin` | Not migrated |

### 5.9 Admin Placement Management (12 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/placement-management/summary` | Admin | `admin_placements` | Not migrated |
| `GET` | `/api/admin/placement-management/companies` | Admin | `admin_placements` | Not migrated |
| `POST` | `/api/admin/placement-management/companies` | Admin | `admin_placements` | Not migrated |
| `PATCH` | `/api/admin/placement-management/companies/{company_id}` | Admin | `admin_placements` | Not migrated |
| `GET` | `/api/admin/placement-management/drives` | Admin | `admin_placements` | Not migrated |
| `POST` | `/api/admin/placement-management/drives` | Admin | `admin_placements` | Not migrated |
| `PATCH` | `/api/admin/placement-management/drives/{drive_id}` | Admin | `admin_placements` | Not migrated |
| `PATCH` | `/api/admin/placement-management/drives/{drive_id}/status` | Admin | `admin_placements` | Not migrated |
| `GET` | `/api/admin/placement-management/drives/{drive_id}/applications` | Admin | `admin_placements` | Not migrated |
| `POST` | `/api/admin/placement-management/drives/{drive_id}/applications` | Admin | `admin_placements` | Not migrated |
| `PATCH` | `/api/admin/placement-management/applications/{application_id}/status` | Admin | `admin_placements` | Not migrated |
| `GET` | `/api/admin/placement-management/drives/{drive_id}/eligibility` | Admin | `admin_placements` | Not migrated |

### 5.10 Admin Training & Event Management (10 Endpoints)
| Method | Path | Auth | FastAPI Module | .NET Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/training-events/dashboard` | Admin | `admin_training_events` | Not migrated |
| `GET` | `/api/admin/training-events` | Admin | `admin_training_events` | Not migrated |
| `POST` | `/api/admin/training-events` | Admin | `admin_training_events` | Not migrated |
| `PATCH` | `/api/admin/training-events/{event_id}` | Admin | `admin_training_events` | Not migrated |
| `PATCH` | `/api/admin/training-events/{event_id}/status` | Admin | `admin_training_events` | Not migrated |
| `GET` | `/api/admin/training-events/{event_id}/registrations` | Admin | `admin_training_events` | Not migrated |
| `PATCH` | `/api/admin/training-events/registrations/{registration_id}/decision` | Admin | `admin_training_events` | Not migrated |
| `PATCH` | `/api/admin/training-events/registrations/{registration_id}/attendance` | Admin | `admin_training_events` | Not migrated |
| `GET` | `/api/admin/training-events/reports/summary` | Admin | `admin_training_events` | Not migrated |
| `GET` | `/api/admin/training-events/reports/export` | Admin | `admin_training_events` | Not migrated |

---

## 6. Database Operations Status (18 Tables)

| Table | EF Core Entity & Mapping | Repository / Service CRUD in .NET |
| :--- | :---: | :---: |
| `user_roles` | Mapped (`UserRole`) | Pending (needed in Phase 1 Auth) |
| `student_profiles` | Mapped (`StudentProfile`) | Pending |
| `student_skills` | Mapped (`StudentSkill`) | Pending |
| `career_goals` | Mapped (`CareerGoal`) | Pending |
| `roadmap_tasks` | Mapped (`RoadmapTask`) | Pending |
| `student_applications` | Mapped (`StudentApplication`) | Pending |
| `student_achievements` | Mapped (`StudentAchievement`) | Pending |
| `student_notifications` | Mapped (`StudentNotification`) | Pending |
| `resumes` | Mapped (`Resume`) | Pending (+ Supabase Storage) |
| `resume_analyses` | Mapped (`ResumeAnalysis`) | Pending (+ PDF/Gemini) |
| `interview_sessions` | Mapped (`InterviewSession`) | Pending (+ Gemini/SSE) |
| `interview_answers` | Mapped (`InterviewAnswer`) | Pending |
| `placement_companies` | Mapped (`PlacementCompany`) | Pending |
| `placement_drives` | Mapped (`PlacementDrive`) | Pending |
| `placement_drive_applications` | Mapped (`PlacementDriveApplication`) | Pending |
| `placement_application_status_history` | Mapped (`PlacementApplicationStatusHistory`) | Pending |
| `training_events` | Mapped (`TrainingEvent`) | Pending |
| `training_event_registrations` | Mapped (`TrainingEventRegistration`) | Pending |

---

## 7. Key Differences Between FastAPI and ASP.NET Core 10

| Area | FastAPI (`backend/`) | ASP.NET Core 10 (`CareerMind.Api`) | Migration Action Needed |
| :--- | :--- | :--- | :--- |
| **Database Access** | `supabase-py` REST client over HTTPS (PostgREST) | Direct EF Core 10 + Npgsql over PostgreSQL Session Pooler | Enforce `user_id`/`profile_id` ownership in every service (bypasses RLS) |
| **JSON Casing** | `snake_case` by default (Pydantic) | `camelCase` by default (`System.Text.Json`) | Configure `JsonNamingPolicy.SnakeCaseLower` globally so React works unchanged |
| **Error Shape** | `{ "detail": "..." }` (`HTTPException`) | RFC 9110 `ProblemDetails` (`{ title, detail, status }`) | Keep `detail` populated in `GlobalExceptionMiddleware` (`api.js` reads `body.detail` first!) |
| **PDF Processing** | `pymupdf` (text extraction, PDF generation, PNG page rendering) | Not yet installed | Use `UglyToad.PdfPig` (extraction) + `QuestPDF` (export) + PDF-to-image option for admin preview |
| **Gemini AI** | `google-genai` Python SDK (`gemini-3.5-flash-lite`, 45 s timeout, no `ThinkingConfig`) | Not yet implemented | Typed `HttpClient` calling Gemini REST API with identical model, timeout, structured JSON, and error classification |
| **Async Resume Jobs** | In-memory job store + FastAPI `BackgroundTasks` | Not yet implemented | `Channel<T>` + `BackgroundService` + thread-safe `ConcurrentDictionary` job store |
| **Mock Interview Streaming** | FastAPI `StreamingResponse` (`text/event-stream`) | Not yet implemented | ASP.NET Core SSE (`Results.Stream` / `Response.WriteAsync` with `text/event-stream`) |
| **Health Endpoint Path** | `/`, `/health`, `/api/db-health` | `/api/health/database` | Add `/`, `/health`, and `/api/db-health` aliases for full compatibility |

---

## 8. Recommended Migration Order

Migrate in incremental, testable vertical slices — keeping FastAPI running until each slice passes parity checks against the existing React frontend:

1. **Phase 1 — Core API Foundation & Security:**
   - Global `snake_case` JSON serialization, CORS (`localhost:5173`, `localhost:4173`, `ALLOWED_ORIGINS`), `GlobalExceptionMiddleware` (`{ detail }`), and `/`, `/health`, `/api/db-health`.
   - Supabase JWT Bearer authentication + `user_roles` lookup + `Student` / `Admin` authorization policies + `ICurrentUserService` helper.
2. **Phase 2 — Core Student CRUD (Dashboard Unblock):**
   - `ProfilesController` (`/api/profiles/*`), `SkillsController` (`/api/skills/*`), `CareerGoalsController` (`/api/goals/*`, `/api/roadmap-tasks/*`), `ApplicationsController` (`/api/applications/*`).
3. **Phase 3 — Engagement & Discovery:**
   - `AchievementsController` (`/api/achievements/me`), `NotificationsController` (`/api/notifications/*`), `CareerController` (`/api/career`), `OpportunitiesController` (`/api/opportunities` via Youth4Work typed `HttpClient`).
4. **Phase 4 — Student & Admin Placements:**
   - `StudentPlacementsController` (`/api/placements/*`) and `AdminPlacementsController` (`/api/admin/placement-management/*`, `GET /api/admin/placements`).
5. **Phase 5 — Student & Admin Training Events:**
   - `StudentTrainingEventsController` (`/api/training-events/*`) and `AdminTrainingEventsController` (`/api/admin/training-events/*`, including CSV export).
6. **Phase 6 — Resumes, PDF Processing, Storage & Gemini AI:**
   - Supabase Storage client, PDF extraction/export, `GeminiClient` (`gemini-3.5-flash-lite`), `BackgroundService` async resume-analysis queue, `ResumesController` (`/api/resumes/*`).
7. **Phase 7 — Mock Interviews & Admin Dashboard / Student Directory:**
   - `InterviewsController` (`/api/interviews/sessions/*` including SSE stream) and `AdminController` (`/api/admin/overview`, `/api/admin/students/*` including admin resume PDF preview).
8. **Phase 8 — Parity Verification & Cutover:**
   - Automated tests (`xunit` + `WebApplicationFactory`), side-by-side response verification with React frontend against `http://localhost:5092`, then deployment cutover.
