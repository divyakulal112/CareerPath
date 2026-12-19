import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

function getSupabaseConfigError() {
  if (!supabaseUrl || !supabaseAnonKey) {
    return "Supabase configuration is missing. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public anon/publishable key) in frontend/.env and restart Vite.";
  }

  if (supabaseAnonKey.startsWith("sb_secret_")) {
    return "Invalid frontend Supabase key: a secret key cannot be used in browser code. Replace VITE_SUPABASE_ANON_KEY in frontend/.env with your public anon/publishable key.";
  }

  return null;
}

export const supabaseConfigError = getSupabaseConfigError();

export const supabase = supabaseConfigError
  ? null
  : createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
