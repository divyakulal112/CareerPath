
import os
from pathlib import Path
from dotenv import load_dotenv
from supabase import create_client

# Find the backend folder
BASE_DIR = Path(__file__).resolve().parents[2]

# Load backend/.env when present locally (Render injects OS env vars directly)
load_dotenv(BASE_DIR / ".env")

SUPABASE_URL = (os.getenv("SUPABASE_URL") or "").strip().strip('"').strip("'")
SUPABASE_KEY = (
    (os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "")
    .strip()
    .strip('"')
    .strip("'")
)

if not SUPABASE_URL or not SUPABASE_KEY:
    missing = [
        name
        for name, val in (
            ("SUPABASE_URL", SUPABASE_URL),
            ("SUPABASE_KEY", SUPABASE_KEY),
        )
        if not val
    ]
    raise ValueError(
        f"Supabase credentials are missing: {', '.join(missing)}. "
        "Set them in backend/.env (local) or Render Environment Variables."
    )

supabase = create_client(
    SUPABASE_URL,
    SUPABASE_KEY,
)

print("Supabase client initialized successfully!")
