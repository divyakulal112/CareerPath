# CareerMind – ASP.NET Core 10 Docker Deployment Readiness Report

> **Project:** `backend-dotnet/CareerMind.Api/`  
> **Date:** 2026-12-27  
> **Scope:** Phase 1 of deployment preparation (`Dockerfile`, `.dockerignore`, Linux PDF dependency audit, publish verification).

---

## 1. Files Created

1. `backend-dotnet/CareerMind.Api/Dockerfile` — Multi-stage production Dockerfile (framework-dependent Release build + non-root Linux runtime).
2. `backend-dotnet/CareerMind.Api/.dockerignore` — Excludes `.git/`, `**/bin/`, `**/obj/`, `.env`, `.env.*` (keeping `.env.example`), `secrets.json`, `.venv/`, `node_modules/`, test results, IDE files, and markdown/scratch files while **retaining** `appsettings.json`.
3. `backend-dotnet/CareerMind.Api/DockerDeploymentReadinessReport.md` — This report.

---

## 2. Base Image Versions

| Stage | Base Image | Purpose |
|---|---|---|
| **Build** | `mcr.microsoft.com/dotnet/sdk:10.0` | Restores NuGet packages and publishes framework-dependent `Release` output (`/p:UseAppHost=false`) |
| **Runtime** | `mcr.microsoft.com/dotnet/aspnet:10.0` | Minimal Linux ASP.NET Core 10 runtime running as built-in non-root user `app` (UID `1654`) |

- Exposes port `8080` (`ENV ASPNETCORE_ENVIRONMENT=Production`, `PORT=8080`, `EXPOSE 8080`).
- `Program.cs` automatically reads the hosting provider's `PORT` environment variable and binds `http://0.0.0.0:{PORT}` whenever `ASPNETCORE_URLS` is not explicitly set.

---

## 3. Verified NuGet Linux Native Binaries & Installed System Dependencies

### Native `.so` Binaries Verified in `dotnet publish -c Release` (`runtimes/linux-x64/native/`)
- `libquestpdf_skia.so` & `libquestpdf_qpdf.so` — from `QuestPDF 2026.9.2` (also includes `linux-arm64` and `linux-musl-x64`)
- `libSkiaSharp.so` — from `SkiaSharp.NativeAssets.Linux.NoDependencies 4.159.0` (pulled transitively by `PDFtoImage 6.1.0`)
- `libpdfium.so` — from `bblanchon.PDFium.Linux 160.0.8193` (pulled transitively by `PDFtoImage 6.1.0`)

### Linux Packages Installed via `apt-get` in Runtime Stage
| Package | Why Required |
|---|---|
| `fontconfig`, `libfontconfig1` | System font discovery and `fc-cache` used by PDFium, SkiaSharp, and QuestPDF |
| `libfreetype6` | Glyph rasterization and hinting for SkiaSharp, PDFium, and QuestPDF |
| `libharfbuzz0b` | Text shaping for QuestPDF/SkiaSharp layouts |
| `fonts-dejavu-core`, `fonts-liberation` | Standard Linux fallback fonts so PDFium renders student-uploaded PDFs containing unembedded standard fonts (Helvetica/Arial/Times) without missing-glyph boxes |
| `ca-certificates` | Up-to-date TLS root certificates for outbound HTTPS calls to Supabase Auth/Storage, Google Gemini, and Youth4Work |

*(Note: Because `PDFtoImage 6.1.0` uses `SkiaSharp.NativeAssets.Linux.NoDependencies`, `libgdiplus` is not required by SkiaSharp itself.)*

---

## 4. Docker Build & Local Publish Results

| Check | Result | Details |
|---|---|---|
| **Local `dotnet publish` (Stage 1 parity)** | **Passed (0 errors)** | Executed `dotnet publish CareerMind.Api.csproj -c Release --no-restore /p:UseAppHost=false`; confirmed all 4 Linux `.so` binaries (`libpdfium.so`, `libquestpdf_qpdf.so`, `libquestpdf_skia.so`, `libSkiaSharp.so`) are present in `runtimes/linux-x64/native/`. |
| **Local `docker build`** | **Not Run (Docker unavailable)** | `docker` CLI / Docker Desktop is not installed on this Windows machine (`Get-Command docker` and `C:\Program Files\Docker\Docker\resources\bin\docker.exe` both absent). |

---

## 5. Container Runtime & Linux PDF Verification Results

- **Container startup (`GET /health`, `GET /api/health/database`)**: **Not yet verified** (Docker unavailable locally).
- **Linux PDF generation (`POST /api/resumes/export-pdf`)**: **Not yet verified inside Linux container** (verified on Windows in `Phase6ResumeAndAiTests`).
- **Linux PDF-to-PNG rendering (`GET /api/admin/students/{id}/resumes/{id}/pdf/pages/1`)**: **Not yet verified inside Linux container** (verified on Windows in `Phase7InterviewAndAdminTests`).

> **Important:** Linux PDF support is **NOT** claimed as verified until the container is built and tested on a Docker host or cloud build environment.

---

## 6. Exact Verification Commands (Run Once Docker or Cloud Build Is Available)

Run from the repository root (`Career/`):

```bash
# 1. Build the production Docker image (no secrets in build args)
docker build -t careermind-api:verify backend-dotnet/CareerMind.Api

# 2. Start container on port 8080 using safe runtime env vars (never bake secrets into image)
docker run --rm -p 8080:8080 \
  -e ASPNETCORE_ENVIRONMENT=Production \
  -e PORT=8080 \
  -e "ConnectionStrings__Supabase=<YOUR_TEST_NPGSQL_CONNECTION_STRING>" \
  -e "Supabase__AuthIssuer=https://<YOUR_PROJECT_REF>.supabase.co/auth/v1" \
  -e "Supabase__Audience=authenticated" \
  -e "ALLOWED_ORIGINS=http://localhost:5173,https://career-path-fawn.vercel.app" \
  careermind-api:verify
```

In a second terminal, verify liveness, database connectivity, PDF export, and PNG rendering:

```bash
# 3. Liveness check (expected: 200 OK)
curl -i http://localhost:8080/health

# 4. Read-only DB check (expected: 200 OK with {"status":"Healthy","database":"Connected"})
curl -i http://localhost:8080/api/health/database

# 5. Linux QuestPDF export check (replace <STUDENT_JWT> with a test student token; expected: 200 OK + %PDF- header)
curl -sS -D - -o /tmp/test_export.pdf \
  -H "Authorization: Bearer <STUDENT_JWT>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Linux Verify","template":"modern","content":{"personal":{"full_name":"Test Student","email":"test@example.com"},"skills":["Python","SQL"]}}' \
  http://localhost:8080/api/resumes/export-pdf
head -c 5 /tmp/test_export.pdf

# 6. Linux PDFtoImage/PDFium PNG page preview check (replace <ADMIN_JWT>, <PROFILE_ID>, <RECORD_ID>; expected: 200 OK + image/png)
curl -sS -D - -o /tmp/test_page1.png \
  -H "Authorization: Bearer <ADMIN_JWT>" \
  "http://localhost:8080/api/admin/students/<PROFILE_ID>/resumes/<RECORD_ID>/pdf/pages/1?record_kind=resume&zoom=1.0"
file /tmp/test_page1.png
```

---

## 7. Remaining Blockers Before Production Cutover

1. **Linux container build & smoke test**: Must build `Dockerfile` on a machine with Docker (or Render's Docker builder) and verify `/health`, `/api/health/database`, `POST /api/resumes/export-pdf`, and `GET /api/admin/students/{id}/resumes/{id}/pdf/pages/1` inside the Linux container.
2. **Production cloud hosting configuration**: Provision the single-instance (`instances = 1`) Docker Web Service with the environment variables from `.env.example` before switching `VITE_API_BASE_URL` in Vercel.

---

## Safeguard Confirmations
- Original Python FastAPI backend (`backend/`): **Untouched**.
- React frontend (`frontend/`): **Untouched**.
- Live Supabase database schema & data: **Untouched**.
- Real credentials/secrets: **None read, printed, or committed**.
