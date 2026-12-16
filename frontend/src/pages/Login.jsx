import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AuthShowcasePanel from "../components/auth/AuthShowcasePanel";
import { getDashboardPathForRole } from "../utils/authRoutes";
import { useAuth } from "../context/AuthContext";
import { supabase, supabaseConfigError } from "../lib/supabase";
import "../styles/auth.css";

const REMEMBERED_EMAIL_KEY = "careermind_remembered_email";

function getRememberedEmail() {
  if (typeof window === "undefined" || !window.localStorage) {
    return "";
  }
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

export default function Login() {
  const { signIn, signOut, fetchUserRole, setRoleCheckPending } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState("student");
  const [email, setEmail] = useState(() => getRememberedEmail());
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(getRememberedEmail()));
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    setInfoMessage("");
    setLoading(true);
    setRoleCheckPending(true);

    try {
      if (!supabase) {
        throw new Error(supabaseConfigError || "Supabase is not configured.");
      }

      if (typeof window !== "undefined" && window.localStorage) {
        try {
          if (rememberMe && email.trim()) {
            window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim());
          } else {
            window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
          }
        } catch {
          // Ignore storage errors for optional email preference
        }
      }

      const { data, error: loginError } = await signIn(email.trim(), password);

      if (loginError) throw loginError;

      const userId = data?.user?.id;
      const { role: verifiedRole, error: roleError } = await fetchUserRole(userId);

      if (roleError || !verifiedRole) {
        await signOut();
        throw new Error(roleError || "Your account role could not be verified.");
      }

      if (verifiedRole !== role) {
        await signOut();
        throw new Error(`This account is not registered as a ${role}.`);
      }

      navigate(getDashboardPathForRole(verifiedRole), { replace: true });
    } catch (err) {
      setError(err.message || "Login failed.");
    } finally {
      setRoleCheckPending(false);
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    setError("");
    setInfoMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address above to receive a password reset link.");
      return;
    }

    if (!supabase) {
      setError(supabaseConfigError || "Supabase is not configured.");
      return;
    }

    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: `${window.location.origin}/login`,
        }
      );

      if (resetError) throw resetError;

      setInfoMessage(
        "If an account exists for this email, a password reset link has been sent."
      );
    } catch (err) {
      setError(err.message || "Unable to send password reset email.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-split-card">
        <AuthShowcasePanel
          eyebrow="AI-POWERED CAREER GUIDANCE"
          heading="Your Career Journey Starts Here."
          description="Discover your strengths, track your skills, and build an actionable roadmap tailored to your ambitions with CareerMind."
        />

        <section className="auth-form-panel" aria-label="Sign in form">
          <div className="auth-card">
            <div className="auth-card-header">
              <h2>Welcome Back!</h2>
              <p>Sign in to continue building your CareerMind workspace.</p>
            </div>

            <div className="auth-role-section">
              <span className="auth-role-label">Sign in as</span>
              <div className="role-options" role="group" aria-label="Account role">
                <button
                  type="button"
                  onClick={() => setRole("student")}
                  className={`role-option-btn ${role === "student" ? "active" : ""}`}
                  aria-pressed={role === "student"}
                >
                  <span className="role-dot" aria-hidden="true" />
                  Student
                </button>

                <button
                  type="button"
                  onClick={() => setRole("admin")}
                  className={`role-option-btn ${role === "admin" ? "active" : ""}`}
                  aria-pressed={role === "admin"}
                >
                  <span className="role-dot" aria-hidden="true" />
                  College Administrator
                </button>
              </div>
            </div>

            <form className="auth-form" onSubmit={handleLogin}>
              <div className="auth-field">
                <label htmlFor="loginEmail">Email Address</label>
                <input
                  id="loginEmail"
                  type="email"
                  autoComplete="email"
                  placeholder="you@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="loginPassword">Password</label>
                <div className="auth-input-wrap">
                  <input
                    id="loginPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    required
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <div className="auth-options-row">
                <label className="auth-checkbox-label">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={loading}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  className="auth-text-action"
                  onClick={handleForgotPassword}
                  disabled={loading}
                >
                  Forgot password?
                </button>
              </div>

              {error && (
                <p className="auth-feedback auth-error" role="alert">
                  {error}
                </p>
              )}

              {infoMessage && (
                <p className="auth-feedback auth-info" role="status">
                  {infoMessage}
                </p>
              )}

              <button
                type="submit"
                className="auth-submit-btn"
                disabled={loading}
              >
                {loading ? "Signing in..." : "Login"}
              </button>
            </form>

            <p className="auth-footer-link">
              New student? <Link to="/signup">Create an account</Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
