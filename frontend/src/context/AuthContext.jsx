import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { supabase, supabaseConfigError } from "../lib/supabase";

const AuthContext = createContext(null);
const VALID_ROLES = new Set(["student", "admin"]);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(supabase));
  const [roleState, setRoleState] = useState({
    userId: null,
    role: null,
    error: null,
  });
  const [roleCheckPending, setRoleCheckPending] = useState(false);

  const fetchUserRole = useCallback(async (userId) => {
    if (!supabase) {
      return {
        role: null,
        error: supabaseConfigError || "Supabase is not configured.",
      };
    }

    if (!userId) {
      return { role: null, error: "User ID is missing." };
    }

    try {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("id", userId)
        .single();

      if (error || !data) {
        return {
          role: null,
          error: "Your account role could not be verified.",
        };
      }

      if (!VALID_ROLES.has(data.role)) {
        return {
          role: null,
          error: "Your account has an unrecognized role.",
        };
      }

      return { role: data.role, error: null };
    } catch (err) {
      return {
        role: null,
        error: err?.message || "Failed to retrieve your account role.",
      };
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      return undefined;
    }

    let mounted = true;

    async function loadSession() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!mounted) {
          return;
        }

        if (error) {
          console.error("Session loading failed:", error.message);
        } else {
          setSession(data.session);
          setUser(data.session?.user ?? null);
        }
      } catch (err) {
        if (mounted) {
          console.error("Session loading failed:", err?.message || err);
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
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

  useEffect(() => {
    if (!supabase || !user?.id) {
      return undefined;
    }

    let active = true;

    async function loadVerifiedRole() {
      const { role: verifiedRole, error: verifiedError } = await fetchUserRole(
        user.id
      );
      if (active) {
        setRoleState({
          userId: user.id,
          role: verifiedRole,
          error: verifiedError,
        });
      }
    }

    loadVerifiedRole();

    return () => {
      active = false;
    };
  }, [user?.id, fetchUserRole]);

  const roleLoading = Boolean(supabase && user?.id && roleState.userId !== user.id);
  const role = user?.id && roleState.userId === user.id ? roleState.role : null;
  const authError =
    user?.id && roleState.userId === user.id ? roleState.error : null;

  const signUp = async (email, password, options) => {
    if (!supabase) {
      return { data: null, error: new Error(supabaseConfigError) };
    }
    return await supabase.auth.signUp(
      options ? { email, password, options } : { email, password }
    );
  };

  const resendVerificationEmail = async (email, emailRedirectTo) => {
    if (!supabase) {
      return { data: null, error: new Error(supabaseConfigError) };
    }
    return await supabase.auth.resend({
      type: "signup",
      email,
      options: emailRedirectTo ? { emailRedirectTo } : undefined,
    });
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
    const result = await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setRoleState({ userId: null, role: null, error: null });
    return result;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        role,
        loading,
        roleLoading,
        authError,
        roleCheckPending,
        setRoleCheckPending,
        fetchUserRole,
        configError: supabaseConfigError,
        signUp,
        resendVerificationEmail,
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
