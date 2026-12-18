# CareerMind – AI Career Agent (Frontend)

## Project Overview

The CareerMind frontend is a React + Vite single-page application delivering a unified Dark Premium SaaS workspace for students and college administrators. It authenticates users via Supabase Auth and communicates with the FastAPI backend using verified Bearer JWT tokens.

## Key Features

- **Authentication & Role Routing**: Student and Administrator login, student signup, password reset, and role-verified route guards (`ProtectedRoute`, `PublicOnlyRoute`).
- **Student Portal**: Dashboard, My Profile, My Skills, Career Explorer, Placement Opportunities, Training & Events, Learning Roadmap, Resume Builder & Analyzer (with ATS PDF export and Gemini AI critique), Mock Interviews (SSE streaming + voice controls), Application Tracker, Achievements, and Notifications.
- **Admin Portal**: Admin Dashboard, Student Management (with authenticated Resume PDF viewer), Placement Management, and Training & Event Management.

## Technology Stack

- **Core**: React 19, Vite 8, React Router 7
- **Auth & Icons**: `@supabase/supabase-js`, `lucide-react`
- **Styling & Quality**: Modular CSS with global dark design tokens (`src/index.css`), ESLint 10

## Frontend Architecture

```mermaid
flowchart TB
    subgraph Core["Application Core & Routing"]
        Entry["main.jsx (AuthProvider)"] --> Router["App.jsx (BrowserRouter)"]
        Router --> Guards["ProtectedRoute / PublicOnlyRoute"]
    end

    subgraph Auth["Authentication Layer"]
        AuthPages["Login & Signup Pages"]
        AuthCtx["AuthContext (Session & Role State)"]
    end

    subgraph Student["Student Portal"]
        SLayout["Layout (Sidebar + Topbar)"]
        SModules["Dashboard · Profile · Skills · Career Explorer · Placements · Training · Roadmap · Resume · Interviews · Applications · Achievements · Notifications"]
        SLayout --> SModules
    end

    subgraph Admin["Admin Portal"]
        ALayout["AdminLayout (AdminSidebar + Topbar)"]
        AModules["Admin Dashboard · Student Management · Placement Management · Training & Event Management"]
        ALayout --> AModules
    end

    subgraph Shared["Reusable UI & API Services"]
        Components["Shared Components & Dark Design Tokens"]
        ApiService["services/api.js (authenticatedFetch)"]
        SupaClient["lib/supabase.js"]
    end

    subgraph External["Backend Services"]
        FastAPI[("FastAPI Backend (127.0.0.1:8000)")]
        SupaAuth[("Supabase Auth & user_roles")]
    end

    Guards --> AuthPages
    Guards --> SLayout
    Guards --> ALayout
    AuthPages --> AuthCtx
    AuthCtx --> SupaClient
    SModules --> Components
    AModules --> Components
    SModules --> ApiService
    AModules --> ApiService
    SupaClient -->|"Auth & Role Lookup"| SupaAuth
    ApiService -->|"Bearer JWT (HTTP / SSE)"| FastAPI

    classDef core fill:#eef2ff,stroke:#818cf8,color:#1e1b4b
    classDef auth fill:#f5f3ff,stroke:#a78bfa,color:#2e1065
    classDef student fill:#ecfdf5,stroke:#34d399,color:#064e3b
    classDef admin fill:#fff7ed,stroke:#fb923c,color:#7c2d12
    classDef shared fill:#f0f9ff,stroke:#38bdf8,color:#0c4a6e
    classDef ext fill:#f8fafc,stroke:#94a3b8,color:#0f172a

    class Entry,Router,Guards core
    class AuthPages,AuthCtx auth
    class SLayout,SModules student
    class ALayout,AModules admin
    class Components,ApiService,SupaClient shared
    class FastAPI,SupaAuth ext
```

## Project Structure

```text
frontend/
├── index.html
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx              # Root mount with AuthProvider
    ├── App.jsx               # Route definitions (Auth, Student, Admin)
    ├── index.css             # Global dark SaaS design tokens
    ├── context/              # AuthContext (session & role state)
    ├── lib/                  # Supabase browser client
    ├── config/               # Student & Admin sidebar navigation configs
    ├── services/             # Authenticated FastAPI client (api.js)
    ├── components/           # Layout, auth, admin, resume, interview, and domain UI
    ├── pages/                # Auth, Student, and Admin page views
    ├── styles/               # Feature-scoped dark stylesheets
    └── utils/                # Date, profile, skill, roadmap, and resume helpers
```

## Environment Setup

Create `frontend/.env` with your **public** Supabase credentials (never use a secret or service-role key in browser code):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-supabase-anon-key
```

The frontend connects to the local FastAPI backend at `http://127.0.0.1:8000` (configured in `src/services/api.js`).

## Installation & Running

Prerequisites: Node.js 18+ and npm 9+.

```bash
cd frontend
npm install
npm run dev
```

The development server runs at `http://localhost:5173`.

## Production Build

```bash
cd frontend
npm run build      # Output production bundle to frontend/dist
npm run preview    # Preview production build at http://localhost:4173
npm run lint       # Run ESLint across src/
```
