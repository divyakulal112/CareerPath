# CareerMind – Final FastAPI to ASP.NET Core 10 Migration Parity Report

> **Scope:** Complete endpoint-by-endpoint and cross-cutting contract verification comparing the original Python FastAPI backend (`backend/`) against the migrated ASP.NET Core 10 Web API (`backend-dotnet/CareerMind.Api/`) and React 19 frontend (`frontend/src/services/api.js`).

---

## 1. Executive Summary

| Metric | FastAPI (`backend/`) | ASP.NET Core 10 (`CareerMind.Api`) | Parity Status |
| :--- | :---: | :---: | :--- |
| **Total API Endpoints** | **90** | **90** (+1 `.NET`-only `/api/health/database`) | **100% Route & Contract Parity** |
| **Supabase Tables Mapped** | 18 (REST client) | 18 (EF Core 10 + Npgsql, zero migrations) | **100% Schema Parity** |
| **JSON Naming Policy** | `snake_case` | Global `JsonNamingPolicy.SnakeCaseLower` | **Verified** |
| **Auth & Role Resolution** | Supabase Bearer JWT + `public.user_roles` | JWT Bearer (OIDC/JWKS `ES256`/`RS256`) + anti-spoofing `SupabaseRoleClaimsTransformation` reading `public.user_roles` | **Verified** |
| **Error Shape (`{ detail }`)** | `{ "detail": "..." }` | `GlobalExceptionMiddleware` + custom `InvalidModelStateResponseFactory` returning `{ "detail": "...", "error": { ... } }` | **Verified (Fixed in Phase 8)** |
| **CORS & Download Headers** | Explicit origins + credentials | Explicit origins + `WithExposedHeaders("Content-Disposition")` before HTTPS redirection | **Verified (Fixed in Phase 8)** |
| **Streaming & Async Jobs** | NDJSON interview stream + background resume jobs | Unbuffered `application/x-ndjson` stream + `Channel<T>` `BackgroundService` job queue | **Verified** |
| **External Integrations** | Supabase Storage, Gemini (`gemini-3.5-flash-lite`), Youth4Work, PyMuPDF | Typed `HttpClient`s (Storage, Gemini, Youth4Work), `PdfPig`, `QuestPDF`, `PDFtoImage` | **Verified** |

---

## 2. Compatibility Gaps Identified & Resolved in Phase 8 (Part 2)

1. **CORS `Content-Disposition` exposure**: Added `.WithExposedHeaders("Content-Disposition")` in `Program.cs` so React can read filenames on cross-origin PDF (`POST /api/resumes/export-pdf`, `GET /api/admin/students/{id}/resumes/{id}/pdf`) and CSV (`GET /api/admin/training-events/reports/export`) downloads.
2. **CORS middleware ordering & proxy HTTPS handling**: Moved `app.UseCors(...)` ahead of `app.UseHttpsRedirection()`, added `UseForwardedHeaders(XForwardedFor | XForwardedProto)`, and guarded `UseHttpsRedirection()` so reverse-proxy deployments (Render/containers) and local HTTP (`http://localhost:5092`) never break CORS preflight `OPTIONS` requests.
3. **Model validation error format**: Added `InvalidModelStateResponseFactory` in `Program.cs` returning `{ detail, error: { code: "VALIDATION_ERROR", message, errors } }` so `frontend/src/services/api.js`'s `parseErrorMessage()` displays exact field validation messages instead of generic fallback text.
4. **Partial `extracted_data` deserialization**: Added default parameter values to `ExtractedContactDto` and `ExtractedResumeDataDto` so `POST /api/resumes/analyses` tolerates omitted optional nested fields just like FastAPI/Pydantic.
5. **Cloud `PORT` binding**: Added automatic `http://0.0.0.0:{PORT}` binding in `Program.cs` when `PORT` is set and `ASPNETCORE_URLS` is not overridden.

---

## 3. Complete 90-Endpoint Parity Matrix

### 3.1 System & Public (4 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 1 | `GET` | `/` | Public | `HealthController` | JSON status envelope, `200 OK` |
| 2 | `GET` | `/health` | Public | `HealthController` | JSON health envelope, `200 OK` |
| 3 | `GET` | `/api/db-health` | Public | `HealthController` | Read-only `SELECT 1`, `200 OK` / `503` |
| 4 | `GET` | `/api/career` | Public | `CareerController` | Career role catalog & recommendations, `200 OK` |

### 3.2 Student Profiles & Skills (11 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 5 | `GET` | `/api/profiles/me` | Student | `ProfilesController` | Owned profile lookup (`200` / `404`) |
| 6 | `POST` | `/api/profiles` | Student | `ProfilesController` | Create/upsert profile (`201`), syncs technical skills |
| 7 | `PATCH` | `/api/profiles/me` | Student | `ProfilesController` | Partial update owned profile (`200`) |
| 8 | `GET` | `/api/profiles/{profileId}` | Student | `ProfilesController` | Ownership verified (`403` cross-student) |
| 9 | `PATCH` | `/api/profiles/{profileId}` | Student | `ProfilesController` | Ownership verified (`403` cross-student) |
| 10 | `DELETE` | `/api/profiles/{profileId}` | Student | `ProfilesController` | Ownership verified (`403` cross-student) |
| 11 | `GET` | `/api/skills/me` | Student | `SkillsController` | Lists owned student skills (`200`) |
| 12 | `GET` | `/api/skills/{profileId}` | Student | `SkillsController` | Ownership verified (`403` cross-student) |
| 13 | `POST` | `/api/skills` | Student | `SkillsController` | Validates & creates owned skill (`201`) |
| 14 | `PATCH` | `/api/skills/{skillId}` | Student | `SkillsController` | Ownership verified (`403`/`404`) |
| 15 | `DELETE` | `/api/skills/{skillId}` | Student | `SkillsController` | Ownership verified (`403`/`404`) |

### 3.3 Career Goals & Roadmap Tasks (8 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 16 | `GET` | `/api/goals/me` | Student | `CareerGoalsController` | Owned goals with task progress (`200`) |
| 17 | `POST` | `/api/goals` | Student | `CareerGoalsController` | Creates owned career goal (`201`) |
| 18 | `PATCH` | `/api/goals/{goalId}` | Student | `CareerGoalsController` | Ownership verified (`403`/`404`) |
| 19 | `DELETE` | `/api/goals/{goalId}` | Student | `CareerGoalsController` | Ownership verified (`403`/`404`) |
| 20 | `GET` | `/api/roadmap-tasks/me` | Student | `CareerGoalsController` | Owned roadmap tasks (`200`) |
| 21 | `POST` | `/api/roadmap-tasks` | Student | `CareerGoalsController` | Validates goal ownership & creates task (`201`) |
| 22 | `PATCH` | `/api/roadmap-tasks/{taskId}` | Student | `CareerGoalsController` | Ownership verified (`403`/`404`) |
| 23 | `DELETE` | `/api/roadmap-tasks/{taskId}` | Student | `CareerGoalsController` | Ownership verified (`403`/`404`) |

### 3.4 Applications, Opportunities, Achievements & Notifications (10 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 24 | `GET` | `/api/applications/me` | Student | `ApplicationsController` | Owned applications (`200`) |
| 25 | `POST` | `/api/applications` | Student | `ApplicationsController` | Creates owned application (`201`) |
| 26 | `PATCH` | `/api/applications/{applicationId}` | Student | `ApplicationsController` | Ownership verified (`403`/`404`) |
| 27 | `DELETE` | `/api/applications/{applicationId}` | Student | `ApplicationsController` | Ownership verified (`403`/`404`) |
| 28 | `GET` | `/api/opportunities` | Student | `OpportunitiesController` | Youth4Work `HttpClient` + `SAFE_SKILL_ALIASES` scoring (`200`) |
| 29 | `GET` | `/api/achievements/me` | Student | `AchievementsController` | Evaluates milestones & returns unlocked badges (`200`) |
| 30 | `GET` | `/api/notifications/me` | Student | `NotificationsController` | Owned notifications + unread count (`200`) |
| 31 | `PATCH` | `/api/notifications/read-all` | Student | `NotificationsController` | Marks all owned notifications read (`200`) |
| 32 | `PATCH` | `/api/notifications/{notificationId}/read` | Student | `NotificationsController` | Ownership verified (`403`/`404`) |
| 33 | `DELETE` | `/api/notifications/{notificationId}` | Student | `NotificationsController` | Ownership verified (`403`/`404`) |

### 3.5 Resumes, PDF Processing, Storage & Gemini AI (12 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 34 | `GET` | `/api/resumes/me` | Student | `ResumesController` | Lists owned resume drafts (`200`) |
| 35 | `POST` | `/api/resumes` | Student | `ResumesController` | Creates owned resume draft (`201`) |
| 36 | `PATCH` | `/api/resumes/{resumeId}` | Student | `ResumesController` | Ownership verified (`403`/`404`) |
| 37 | `DELETE` | `/api/resumes/{resumeId}` | Student | `ResumesController` | Ownership verified + storage cleanup (`200`) |
| 38 | `POST` | `/api/resumes/export-pdf` | Student | `ResumesController` | `QuestPDF` A4 PDF + `Content-Disposition: attachment` |
| 39 | `POST` | `/api/resumes/analyze` | Student | `ResumesController` | Multipart PDF validation, `PdfPig`, Storage, Gemini (`200`) |
| 40 | `POST` | `/api/resumes/analyze-async` | Student | `ResumesController` | SHA-256 deduplicated background job (`202 Accepted`) |
| 41 | `GET` | `/api/resumes/analyze/jobs/{jobId}` | Student | `ResumesController` | `202` in-flight / `200` terminal, `no-store`, `403` cross-student |
| 42 | `POST` | `/api/resumes/match-role` | Student | `ResumesController` | Deterministic rubric match (`200`) |
| 43 | `GET` | `/api/resumes/analyses/me` | Student | `ResumesController` | Lists owned saved analyses (`200`) |
| 44 | `POST` | `/api/resumes/analyses` | Student | `ResumesController` | Persists saved analysis (`201`) |
| 45 | `DELETE` | `/api/resumes/analyses/{analysisId}` | Student | `ResumesController` | Ownership verified + storage cleanup (`200`) |

### 3.6 Mock Interviews & Streaming (7 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 46 | `POST` | `/api/interviews/sessions` | Student | `InterviewsController` | Creates/retries session + Gemini opening (`201`) |
| 47 | `POST` | `/api/interviews/sessions/stream` | Student | `InterviewsController` | Unbuffered `application/x-ndjson` (`status`/`delta`/`done`/`error`) + disconnect cancellation |
| 48 | `GET` | `/api/interviews/sessions/me` | Student | `InterviewsController` | Lists owned sessions (`200`) |
| 49 | `GET` | `/api/interviews/sessions/{sessionId}` | Student | `InterviewsController` | Ordered Q&A + feedback (`200` / `404` cross-student) |
| 50 | `POST` | `/api/interviews/sessions/{sessionId}/answers` | Student | `InterviewsController` | Independent Gemini evaluation + follow-up/next main (`200`/`400`/`404`/`409`) |
| 51 | `PATCH` | `/api/interviews/sessions/{sessionId}/complete` | Student | `InterviewsController` | Marks completed + Gemini overall summary (`200`) |
| 52 | `DELETE` | `/api/interviews/sessions/{sessionId}` | Student | `InterviewsController` | Ownership verified (`200`/`404`) |

### 3.7 Student Placements & Training Events (9 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 53 | `GET` | `/api/placements/drives` | Student | `StudentPlacementsController` | Open/eligible drives + eligibility flags (`200`) |
| 54 | `GET` | `/api/placements/drives/{driveId}` | Student | `StudentPlacementsController` | Drive detail + eligibility breakdown (`200`/`404`) |
| 55 | `POST` | `/api/placements/drives/{driveId}/apply` | Student | `StudentPlacementsController` | Eligibility + duplicate check + status history (`201`/`400`/`409`) |
| 56 | `GET` | `/api/placements/applications/me` | Student | `StudentPlacementsController` | Student's placement applications (`200`) |
| 57 | `GET` | `/api/training-events` | Student | `StudentTrainingEventsController` | Published events + registration status (`200`) |
| 58 | `GET` | `/api/training-events/registrations/me` | Student | `StudentTrainingEventsController` | Owned event registrations (`200`) |
| 59 | `GET` | `/api/training-events/{eventId}` | Student | `StudentTrainingEventsController` | Event detail (`200`/`404`) |
| 60 | `POST` | `/api/training-events/{eventId}/register` | Student | `StudentTrainingEventsController` | Capacity + duplicate + deadline checks (`201`/`400`/`409`) |
| 61 | `PATCH` | `/api/training-events/{eventId}/cancel` | Student | `StudentTrainingEventsController` | Cancels owned registration (`200`/`404`) |

### 3.8 Admin Overview, Directory & Resume PDF Preview (7 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 62 | `GET` | `/api/admin/overview` | Admin | `AdminController` | Platform-wide readiness KPIs (`200`) |
| 63 | `GET` | `/api/admin/students` | Admin | `AdminController` | Filtered, paginated directory + filter facets (`200`) |
| 64 | `GET` | `/api/admin/students/{profileId}` | Admin | `AdminController` | Student readiness detail (`200`/`404`) |
| 65 | `GET` | `/api/admin/students/{profileId}/resumes/{recordId}/pdf` | Admin | `AdminController` | Ownership verified, `inline`/`attachment`, `no-store`, `nosniff` |
| 66 | `GET` | `/api/admin/students/{profileId}/resumes/{recordId}/pdf/meta` | Admin | `AdminController` | `{ filename, page_count }` via `PdfPig` (`200`/`404`) |
| 67 | `GET` | `/api/admin/students/{profileId}/resumes/{recordId}/pdf/pages/{pageNumber}` | Admin | `AdminController` | `image/png` via `PDFtoImage`, zoom `0.5..2.5` (`200`/`404`/`502`) |
| 68 | `GET` | `/api/admin/placements` | Admin | `AdminPlacementsController` | Funnel, cohorts, top skills (`200`) |

### 3.9 Admin Placement Management (12 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 69 | `GET` | `/api/admin/placement-management/summary` | Admin | `AdminPlacementsController` | Placement KPIs (`200`) |
| 70 | `GET` | `/api/admin/placement-management/companies` | Admin | `AdminPlacementsController` | Companies list (`200`) |
| 71 | `POST` | `/api/admin/placement-management/companies` | Admin | `AdminPlacementsController` | Create company (`201`) |
| 72 | `PATCH` | `/api/admin/placement-management/companies/{companyId}` | Admin | `AdminPlacementsController` | Update company (`200`/`404`) |
| 73 | `GET` | `/api/admin/placement-management/drives` | Admin | `AdminPlacementsController` | Drives list with filters (`200`) |
| 74 | `POST` | `/api/admin/placement-management/drives` | Admin | `AdminPlacementsController` | Create drive (`201`) |
| 75 | `PATCH` | `/api/admin/placement-management/drives/{driveId}` | Admin | `AdminPlacementsController` | Update drive (`200`/`404`) |
| 76 | `PATCH` | `/api/admin/placement-management/drives/{driveId}/status` | Admin | `AdminPlacementsController` | Validated drive status transition (`200`/`400`) |
| 77 | `GET` | `/api/admin/placement-management/drives/{driveId}/applications` | Admin | `AdminPlacementsController` | Drive applicants list (`200`) |
| 78 | `POST` | `/api/admin/placement-management/drives/{driveId}/applications` | Admin | `AdminPlacementsController` | Admin enroll student in drive (`201`/`409`) |
| 79 | `PATCH` | `/api/admin/placement-management/applications/{applicationId}/status` | Admin | `AdminPlacementsController` | Validated transition + audit history + notification (`200`) |
| 80 | `GET` | `/api/admin/placement-management/drives/{driveId}/eligibility` | Admin | `AdminPlacementsController` | Eligible student evaluation (`200`) |

### 3.10 Admin Training & Event Management (10 Endpoints)
| # | Method | Route | Auth | Controller | Parity Verified |
|---|---|---|---|---|---|
| 81 | `GET` | `/api/admin/training-events/dashboard` | Admin | `AdminTrainingEventsController` | Training KPIs (`200`) |
| 82 | `GET` | `/api/admin/training-events` | Admin | `AdminTrainingEventsController` | Events list with filters (`200`) |
| 83 | `POST` | `/api/admin/training-events` | Admin | `AdminTrainingEventsController` | Create event (`201`) |
| 84 | `PATCH` | `/api/admin/training-events/{eventId}` | Admin | `AdminTrainingEventsController` | Update event (`200`/`404`) |
| 85 | `PATCH` | `/api/admin/training-events/{eventId}/status` | Admin | `AdminTrainingEventsController` | Validated status transition (`200`/`400`) |
| 86 | `GET` | `/api/admin/training-events/{eventId}/registrations` | Admin | `AdminTrainingEventsController` | Event registrations list (`200`) |
| 87 | `PATCH` | `/api/admin/training-events/registrations/{registrationId}/decision` | Admin | `AdminTrainingEventsController` | Approve/reject + notification (`200`) |
| 88 | `PATCH` | `/api/admin/training-events/registrations/{registrationId}/attendance` | Admin | `AdminTrainingEventsController` | Mark attendance (`200`) |
| 89 | `GET` | `/api/admin/training-events/reports/summary` | Admin | `AdminTrainingEventsController` | Training analytics report (`200`) |
| 90 | `GET` | `/api/admin/training-events/reports/export` | Admin | `AdminTrainingEventsController` | Formula-injection-safe `text/csv` attachment (`200`) |
