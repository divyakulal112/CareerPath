import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import AuthShowcasePanel from "../components/auth/AuthShowcasePanel";
import { getDashboardPathForRole } from "../utils/authRoutes";
import { useAuth } from "../context/AuthContext";
import { supabase, supabaseConfigError } from "../lib/supabase";
import {
  DEFAULT_EMAIL_COOLDOWN_SEC,
  RATE_LIMIT_COOLDOWN_SEC,
  formatAuthEmailError,
  formatAuthLoginError,
  getAuthRedirectUrl,
  getRemainingCooldownSec,
  isEmailNotConfirmedError,
  isEmailRateLimitError,
  parseAuthCallbackErrorFromUrl,
  startEmailCooldown,
} from "../utils/authEmailHelpers";
import "../styles/auth.css";

const REMEMBERED_EMAIL_KEY = "careermind_remembered_email";
const VERIFY_COOLDOWN_KEY = "signup_verify";
const RESET_COOLDOWN_KEY = "password_reset";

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
  const {
    signIn,
    signOut,
    resendVerificationEmail,
    fetchUserRole,
    setRoleCheckPending,
  } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState("student");
  const [email, setEmail] = useState(() => getRememberedEmail());
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(getRememberedEmail()));
  const [error, setError] = useState(
    () => parseAuthCallbackErrorFromUrl()?.message || ""
  );
  const [infoMessage, setInfoMessage] = useState(() => {
    if (typeof window === "undefined") return "";
    const hashParams = new URLSearchParams(
      window.location.hash ? window.location.hash.slice(1) : ""
    );
    const queryParams = new URLSearchParams(window.location.search || "");
    const authType = (
      hashParams.get("type") ||
      queryParams.get("type") ||
      ""
    ).toLowerCase();
    const hasError = Boolean(parseAuthCallbackErrorFromUrl());
    if (!hasError && (authType === "signup" || authType === "email")) {
      return "Email verification link detected. Completing sign-in—if you are not redirected automatically, sign in with your credentials below.";
    }
    return "";
  });
  const [loading, setLoading] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState("");
  const [resendingVerify, setResendingVerify] = useState(false);
  const [verifyCooldownSec, setVerifyCooldownSec] = useState(() =>
    getRemainingCooldownSec(VERIFY_COOLDOWN_KEY)
  );
  const [resetCooldownSec, setResetCooldownSec] = useState(() =>
    getRemainingCooldownSec(RESET_COOLDOWN_KEY)
  );

  const loginInFlightRef = useRef(false);
  const resetInFlightRef = useRef(false);
  const resendInFlightRef = useRef(false);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      parseAuthCallbackErrorFromUrl() &&
      window.history?.replaceState
    ) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (verifyCooldownSec <= 0 && resetCooldownSec <= 0) return undefined;
    const timerId = window.setInterval(() => {
      setVerifyCooldownSec(getRemainingCooldownSec(VERIFY_COOLDOWN_KEY));
      setResetCooldownSec(getRemainingCooldownSec(RESET_COOLDOWN_KEY));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [verifyCooldownSec, resetCooldownSec]);

  async function handleLogin(e) {
    e.preventDefault();
    if (loginInFlightRef.current || loading) return;

    setError("");
    setInfoMessage("");
    setUnverifiedEmail("");
    loginInFlightRef.current = true;
    setLoading(true);
    setRoleCheckPending(true);

    try {
      if (!supabase) {
        throw new Error(supabaseConfigError || "Supabase is not configured.");
      }

      const trimmedEmail = email.trim();

      if (typeof window !== "undefined" && window.localStorage) {
        try {
          if (rememberMe && trimmedEmail) {
            window.localStorage.setItem(REMEMBERED_EMAIL_KEY, trimmedEmail);
          } else {
            window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
          }
        } catch {
          // Ignore storage errors for optional email preference
        }
      }

      const { data, error: loginError } = await signIn(trimmedEmail, password);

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
      if (isEmailNotConfirmedError(err)) {
        setUnverifiedEmail(email.trim());
      }
      setError(formatAuthLoginError(err, "Login failed."));
    } finally {
      loginInFlightRef.current = false;
      setRoleCheckPending(false);
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    if (
      !unverifiedEmail ||
      resendInFlightRef.current ||
      resendingVerify ||
      verifyCooldownSec > 0
    ) {
      return;
    }

    resendInFlightRef.current = true;
    setResendingVerify(true);
    setError("");
    setInfoMessage("");

    try {
      const { error: resendError } = await resendVerificationEmail(
        unverifiedEmail,
        getAuthRedirectUrl("/login")
      );

      if (resendError) throw resendError;

      setVerifyCooldownSec(
        startEmailCooldown(VERIFY_COOLDOWN_KEY, DEFAULT_EMAIL_COOLDOWN_SEC)
      );
      setInfoMessage(
        `Verification email request submitted for ${unverifiedEmail}. Please check your inbox and spam folder—delivery may take a few minutes depending on your email provider.`
      );
    } catch (err) {
      if (isEmailRateLimitError(err)) {
        setVerifyCooldownSec(
          startEmailCooldown(VERIFY_COOLDOWN_KEY, RATE_LIMIT_COOLDOWN_SEC)
        );
      }
      setError(
        formatAuthEmailError(
          err,
          "Unable to resend verification email. Please try again shortly."
        )
      );
    } finally {
      resendInFlightRef.current = false;
      setResendingVerify(false);
    }
  }

  async function handleForgotPassword() {
    if (resetInFlightRef.current || loading || resetCooldownSec > 0) return;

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

    resetInFlightRef.current = true;
    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: getAuthRedirectUrl("/login"),
        }
      );

      if (resetError) throw resetError;

      setResetCooldownSec(
        startEmailCooldown(RESET_COOLDOWN_KEY, DEFAULT_EMAIL_COOLDOWN_SEC)
      );
      setInfoMessage(
        "Password reset request submitted. If an account exists for this email and email delivery is configured, a reset link will arrive shortly."
      );
    } catch (err) {
      if (isEmailRateLimitError(err)) {
        setResetCooldownSec(
          startEmailCooldown(RESET_COOLDOWN_KEY, RATE_LIMIT_COOLDOWN_SEC)
        );
      }
      setError(
        formatAuthEmailError(err, "Unable to send password reset email.")
      );
    } finally {
      resetInFlightRef.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="auth-viewport">
      <AuthShowcasePanel
        eyebrow="AI CAREER WORKSPACE"
        headingLead="Navigate your career with"
        headingAccent="clarity."
        description="Discover your strengths, track technical skills, and accelerate placement readiness in one intelligent workspace."
      />

      <section className="auth-form-stage" aria-label="Sign in form">
        {/* Compact Brand Header for Mobile / Tablet */}
        <div className="auth-mobile-brand">
          <span className="auth-logo-mark" aria-hidden="true">
            CM
          </span>
          <span className="auth-logo-text">
            Career<span>Mind.</span>
          </span>
        </div>

        <div className="auth-glass-card auth-card-enter">
          <div className="auth-card-header auth-enter-item" style={{ "--enter-delay": "90ms" }}>
            <span className="auth-card-kicker">SIGN IN</span>
            <h2>Welcome back</h2>
            <p>Enter your credentials to access your CareerMind workspace.</p>
          </div>

          <div className="auth-role-section auth-enter-item" style={{ "--enter-delay": "150ms" }}>
            <span className="auth-role-label">Workspace role</span>
            <div
              className={`role-segmented ${role === "admin" ? "is-admin" : ""}`.trim()}
              role="group"
              aria-label="Account role"
            >
              <span className="role-segmented-slider" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setRole("student")}
                className={`role-option-btn ${role === "student" ? "active" : ""}`}
                aria-pressed={role === "student"}
              >
                <GraduationCap size={15} className="role-option-icon" aria-hidden="true" />
                Student
              </button>

              <button
                type="button"
                onClick={() => setRole("admin")}
                className={`role-option-btn ${role === "admin" ? "active" : ""}`}
                aria-pressed={role === "admin"}
              >
                <ShieldCheck size={15} className="role-option-icon" aria-hidden="true" />
                Administrator
              </button>
            </div>
          </div>

          <form className="auth-form" onSubmit={handleLogin}>
            <div className="auth-field auth-enter-item" style={{ "--enter-delay": "210ms" }}>
              <label htmlFor="loginEmail">Email Address</label>
              <div className="auth-input-wrap has-leading">
                <Mail size={15} className="auth-input-icon" aria-hidden="true" />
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
            </div>

            <div className="auth-field auth-enter-item" style={{ "--enter-delay": "270ms" }}>
              <label htmlFor="loginPassword">Password</label>
              <div className="auth-input-wrap has-leading has-trailing">
                <Lock size={15} className="auth-input-icon" aria-hidden="true" />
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
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  <span
                    key={showPassword ? "visible" : "hidden"}
                    className="auth-toggle-icon-anim"
                  >
                    {showPassword ? (
                      <EyeOff size={15} aria-hidden="true" />
                    ) : (
                      <Eye size={15} aria-hidden="true" />
                    )}
                  </span>
                </button>
              </div>
            </div>

            <div className="auth-options-row auth-enter-item" style={{ "--enter-delay": "330ms" }}>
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
                disabled={loading || resetCooldownSec > 0}
              >
                {resetCooldownSec > 0
                  ? `Reset available in ${resetCooldownSec}s`
                  : "Forgot password?"}
              </button>
            </div>

            {error && (
              <p className="auth-feedback auth-error cm-pop-enter" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {infoMessage && (
              <p className="auth-feedback auth-info cm-pop-enter" role="status">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{infoMessage}</span>
              </p>
            )}

            {unverifiedEmail && (
              <div className="auth-resend-box cm-pop-enter" role="region" aria-label="Resend verification email">
                <p>
                  Need a fresh verification link for{" "}
                  <strong>{unverifiedEmail}</strong>?
                </p>
                <button
                  type="button"
                  className="auth-resend-btn"
                  onClick={handleResendVerification}
                  disabled={resendingVerify || verifyCooldownSec > 0}
                >
                  {resendingVerify ? (
                    <>
                      <Loader2 size={14} className="auth-spin" aria-hidden="true" />
                      Sending verification email...
                    </>
                  ) : verifyCooldownSec > 0 ? (
                    <>
                      <RefreshCw size={14} aria-hidden="true" />
                      Resend available in {verifyCooldownSec}s
                    </>
                  ) : (
                    <>
                      <RefreshCw size={14} aria-hidden="true" />
                      Resend verification email
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="auth-spin" aria-hidden="true" />
                  Signing in...
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight size={15} className="auth-btn-arrow" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="auth-footer-link">
            New student? <Link to="/signup">Create an account</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
