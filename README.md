# CareerMind – AI Career Agent

## Project Introduction

CareerMind is an AI-powered student career management platform that helps students track skills, plan learning roadmaps, build and analyze ATS-friendly resumes, practice AI mock interviews, and manage campus placements—paired with a dedicated portal for college administrators.

## Key Features

- **Student Portal**: Dashboard, My Profile, My Skills, Career Explorer, Placement Opportunities, Training & Events, Learning Roadmap, Resume Builder & Analyzer (PyMuPDF + Google Gemini), Mock Interviews (SSE streaming + voice controls), Application Tracker, Achievements, and Notifications.
- **Admin Portal**: Admin Dashboard, Student Management (with authenticated Resume PDF viewer), Placement Management, and Training & Event Management.
- **Role-Based Access**: Supabase JWT authentication with verified `student` and `admin` role guards across routes and API endpoints.

## Technology Stack

- **Frontend**: React 19, Vite 8, React Router 7, Lucide React, `@supabase/supabase-js`
- **Backend**: FastAPI, Uvicorn, Pydantic v2, `httpx`, `python-dotenv`
- **Database, Auth & Storage**: Supabase (PostgreSQL, Auth, Private Storage)
- **AI & PDF Processing**: Google Gemini (`google-genai`), PyMuPDF (`pymupdf`)

## System Architecture

```mermaid
flowchart TB
    Users["Students & College Administrators"]

    subgraph FE["Frontend (React 19 + Vite)"]
        AuthUI["Login / Signup & Role-Based Routing"]
        StudentUI["Student Portal (12 Modules)"]
        AdminUI["Admin Portal (Admin Dashboard · Student Management · Placement Management · Training & Event Management)"]
        AuthUI --> StudentUI
        AuthUI --> AdminUI
    end

    subgraph BE["Backend (FastAPI)"]
        Routes["Authenticated API Routes & JWT Guards"]
        Services["Domain Services & Async Resume Job Worker"]
        Routes --> Services
    end

    subgraph Ext["External Services & Processing"]
        Supa[("Supabase (Auth, PostgreSQL & Storage)")]
        Gemini["Google Gemini AI (google-genai)"]
        PyMuPDF["PyMuPDF (Extraction & ATS PDF Export)"]
    end

    Users --> AuthUI
    AuthUI -->|"Auth & user_roles"| Supa
    StudentUI -->|"Bearer JWT (HTTP / SSE)"| Routes
    AdminUI -->|"Bearer JWT (HTTP)"| Routes
    Services --> Supa
    Services --> Gemini
    Services --> PyMuPDF

    classDef user fill:#f8fafc,stroke:#94a3b8,color:#0f172a
    classDef fe fill:#eef2ff,stroke:#818cf8,color:#1e1b4b
    classDef be fill:#ecfdf5,stroke:#34d399,color:#064e3b
    classDef ext fill:#fff7ed,stroke:#fb923c,color:#7c2d12
    class Users user
    class AuthUI,StudentUI,AdminUI fe
    class Routes,Services be
    class Supa,Gemini,PyMuPDF ext
```

## Project Structure
```text
Career/
├── frontend/     # React + Vite web application (Student & Admin Portals)
├── backend/      # FastAPI REST/SSE API, PyMuPDF parser, Gemini integration, SQL & tests
└── README.md     # Root project overview
```

## Getting Started
Prerequisites: **Node.js 18+**, **Python 3.11+**, a **Supabase** project, and a **Google Gemini API key**. Configure `backend/.env` and `frontend/.env` using each README, then run:
```bash
# Backend (http://127.0.0.1:8000)
cd backend && python -m venv .venv && .\.venv\Scripts\Activate.ps1 && pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

# Frontend (http://localhost:5173)
cd frontend && npm install && npm run dev
```

## Documentation
- [Frontend Documentation](frontend/README.md)
- [Backend Documentation](backend/README.md)

## Future Enhancements
*Planned improvements (not yet implemented):*
- Automated CSV/PDF institutional export workflows for placement coordinators.
- Persistent job queue backing (e.g., Redis) for distributed resume analysis scaling.
- Frontend route code-splitting for smaller initial bundle sizes.
