# CareerMind – AI Career Agent (Backend)

## Backend Overview

The CareerMind backend is a FastAPI service powering authenticated student career workflows and college administrator operations. It integrates Supabase (PostgreSQL, Auth, Storage), PyMuPDF for PDF text extraction and ATS resume rendering, and Google Gemini (`google-genai`) for contextual resume critiques and dynamic mock interviews.

## Technology Stack

- **API & Validation**: FastAPI, Uvicorn, Pydantic v2, `python-multipart`
- **Database & Auth**: Supabase (`supabase`), `python-dotenv`, `httpx`
- **PDF & AI**: PyMuPDF (`pymupdf`), Google Gen AI SDK (`google-genai`)

## Backend Architecture

```mermaid
flowchart TB
    subgraph API["API Layer"]
        App["FastAPI App (app/main.py)"] --> MW["CORS Middleware & Exception Handlers"]
    end

    subgraph Auth["Authentication & Authorization"]
        Guards["JWT Verification (require_student / require_admin)"]
    end

    subgraph Routes["API Routes & Validation"]
        SRoutes["Student Routes (profiles, skills, goals, resumes, interviews, placements, events, applications, achievements, notifications)"]
        ARoutes["Admin Routes (admin, admin_placements, admin_training_events)"]
        Schemas["Pydantic Schemas (app/schemas/)"]
    end

    subgraph Services["Service Layer"]
        Domain["Domain Services (app/services/)"]
        JobMgr["Async Resume Job Manager (resume_jobs.py)"]
    end

    subgraph Integrations["External Integrations & Processing"]
        SupaDB[("Supabase PostgreSQL")]
        SupaStorage[("Supabase Private Storage")]
        PyMuPDF["PyMuPDF Parser & PDF Renderer (pymupdf)"]
        Gemini["Google Gemini Provider (google-genai)"]
    end

    MW --> Guards
    Guards --> SRoutes
    Guards --> ARoutes
    SRoutes --> Schemas
    ARoutes --> Schemas
    SRoutes --> Domain
    ARoutes --> Domain
    SRoutes --> JobMgr
    Domain --> SupaDB
    Domain --> SupaStorage
    Domain --> PyMuPDF
    Domain --> Gemini
    JobMgr --> PyMuPDF
    JobMgr --> SupaStorage
    JobMgr --> Gemini

    classDef api fill:#eef2ff,stroke:#818cf8,color:#1e1b4b
    classDef auth fill:#f5f3ff,stroke:#a78bfa,color:#2e1065
    classDef routes fill:#f0f9ff,stroke:#38bdf8,color:#0c4a6e
    classDef svc fill:#ecfdf5,stroke:#34d399,color:#064e3b
    classDef ext fill:#fff7ed,stroke:#fb923c,color:#7c2d12

    class App,MW api
    class Guards auth
    class SRoutes,ARoutes,Schemas routes
    class Domain,JobMgr svc
    class SupaDB,SupaStorage,PyMuPDF,Gemini ext
```

## Resume Analysis Workflow

```mermaid
sequenceDiagram
    autonumber
    participant C as React Client
    participant A as FastAPI (/api/resumes)
    participant P as PyMuPDF Parser
    participant W as Async Job Worker
    participant S as Supabase Storage
    participant G as Google Gemini

    C->>A: POST /api/resumes/analyze-async (PDF + target_role)
    A->>P: Validate PDF & extract text + structural checks
    A->>W: Enqueue deduplicated job (SHA-256 fingerprint)
    A-->>C: 202 Accepted (job_id + PyMuPDF results)
    par Background Execution
        W->>S: Upload PDF to private resumes bucket
    and
        W->>G: Request structured JSON critique (thinking_budget=0)
    end
    loop Status Polling
        C->>A: GET /api/resumes/analyze/jobs/{job_id}
        A-->>C: 202 Accepted (queued / processing, no-store)
    end
    G-->>W: Critique result or classified failure
    C->>A: GET /api/resumes/analyze/jobs/{job_id}
    A-->>C: 200 OK (completed / failed + preserved PyMuPDF checks)
```

## Project Structure

```text
backend/
├── requirements.txt
├── sql/                      # Supabase PostgreSQL schema & migration scripts
├── tests/                    # Automated unittest suite (57 tests)
└── app/
    ├── main.py               # FastAPI factory, CORS, /api/db-health
    ├── core/                 # Config loader, JWT/role auth, exception handlers
    ├── database/             # Supabase client initialization
    ├── ai/providers/         # BaseAIProvider & GeminiAIProvider
    ├── api/                  # Central router & 16 domain route modules
    ├── schemas/              # Pydantic models & structured Gemini schemas
    └── services/             # Domain services, PyMuPDF parser, async job manager
```

## Environment Configuration

Create `backend/.env` with placeholder values replaced by your own credentials:

```env
APP_NAME=CareerMind API
ENVIRONMENT=development
DEBUG=true
HOST=127.0.0.1
PORT=8000
ALLOWED_ORIGINS=http://localhost:5173
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_KEY=your-supabase-backend-key
AI_PROVIDER=gemini
AI_API_KEY=your-google-gemini-api-key
AI_MODEL=gemini-3.8-flash
AI_REQUEST_TIMEOUT_MS=45000
```

Run the SQL scripts in `backend/sql/` in your Supabase SQL Editor and create a private Storage bucket named `resumes`.

## Installation & Running

Prerequisites: Python 3.11+.

```bash
cd backend
python -m venv .venv
# Windows: .\.venv\Scripts\Activate.ps1  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

## API Documentation

- **Swagger UI**: `http://127.0.0.1:8000/docs`
- **ReDoc**: `http://127.0.0.1:8000/redoc`
- **Health Checks**: `GET /health` and `GET /api/db-health`

## Testing

```bash
cd backend
python -m unittest discover -s tests -v
```
