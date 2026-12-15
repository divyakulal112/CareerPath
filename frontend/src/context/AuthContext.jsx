import { createContext, useContext, useEffect, useState } from "react";
import { supabase, supabaseConfigError } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(supabase));

  useEffect(() => {
    if (!supabase) {
      return undefined;
    }

    let mounted = true;

    async function loadSession() {
      const { data, error } = await supabase.auth.getSession();

      if (mounted) {
        if (error) {
          console.error("Session loading failed:", error.message);
        } else {
          setSession(data.session);
          setUser(data.session?.user ?? null);
        }

        setLoading(false);
      }
    }

    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signUp = async (email, password) => {
    if (!supabase) {
      return { data: null, error: new Error(supabaseConfigError) };
    }
    return await supabase.auth.signUp({ email, password });
  };

  const signIn = async (email, password) => {
    if (!supabase) {
      return { data: null, error: new Error(supabaseConfigError) };
    }
    return await supabase.auth.signInWithPassword({ email, password });
  };

  const signOut = async () => {
    if (!supabase) {
      return { error: new Error(supabaseConfigError) };
    }
    return await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        configError: supabaseConfigError,
        signUp,
        signIn,
        signOut,
      }}
    >
      {supabaseConfigError && (
        <div
          className="status-banner status-error"
          role="alert"
          style={{ margin: "12px 20px 0" }}
        >
          {supabaseConfigError}
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
