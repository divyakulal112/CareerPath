import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  User,
} from "lucide-react";
import AuthShowcasePanel from "../components/auth/AuthShowcasePanel";
import { useAuth } from "../context/AuthContext";
import {
  DEFAULT_EMAIL_COOLDOWN_SEC,
  RATE_LIMIT_COOLDOWN_SEC,
  formatAuthSignupError,
  getAuthRedirectUrl,
  getRemainingCooldownSec,
  isEmailRateLimitError,
  isExistingUserSignupResponse,
  startEmailCooldown,
} from "../utils/authEmailHelpers";
import "../styles/auth.css";

const VERIFY_COOLDOWN_KEY = "signup_verify";

export default function Signup() {
  const { signUp, resendVerificationEmail } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(() =>
    getRemainingCooldownSec(VERIFY_COOLDOWN_KEY)
  );

  const submitInFlightRef = useRef(false);
  const resendInFlightRef = useRef(false);

  useEffect(() => {
    if (resendCooldownSec <= 0) return undefined;
    const timerId = window.setInterval(() => {
      setResendCooldownSec(getRemainingCooldownSec(VERIFY_COOLDOWN_KEY));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [resendCooldownSec]);

  const hasMinLength = password.length >= 8;
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  async function handleSignup(e) {
    e.preventDefault();
    if (submitInFlightRef.current || loading) return;

    setError("");
    setMessage("");

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please check and try again.");
      return;
    }

    if (
      pendingVerificationEmail &&
      pendingVerificationEmail.toLowerCase() === trimmedEmail.toLowerCase()
    ) {
      setMessage(
        "A verification email was already requested for this address. Check your inbox or use the resend button below once the cooldown ends."
      );
      return;
    }

    submitInFlightRef.current = true;
    setLoading(true);

    try {
      const { data, error: signUpError } = await signUp(trimmedEmail, password, {
        emailRedirectTo: getAuthRedirectUrl("/login"),
        data: {
          full_name: trimmedName,
        },
      });

      if (signUpError) throw signUpError;

      if (isExistingUserSignupResponse(data)) {
        setError(
          "An account with this email already exists. Please sign in instead, or use Forgot password on the login page."
        );
        return;
      }

      if (data?.session) {
        setMessage("Account created successfully! Please log in.");
        navigate("/login");
      } else {
        setPendingVerificationEmail(trimmedEmail);
        setResendCooldownSec(
          startEmailCooldown(VERIFY_COOLDOWN_KEY, DEFAULT_EMAIL_COOLDOWN_SEC)
        );
        setMessage(
          `Account created for ${trimmedEmail}. A verification email request has been submitted—please check your inbox and spam folder. Delivery may take a few minutes.`
        );
      }
    } catch (err) {
      if (isEmailRateLimitError(err)) {
        setResendCooldownSec(
          startEmailCooldown(VERIFY_COOLDOWN_KEY, RATE_LIMIT_COOLDOWN_SEC)
        );
      }
      setError(formatAuthSignupError(err, "Signup failed."));
    } finally {
      submitInFlightRef.current = false;
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    if (
      !pendingVerificationEmail ||
      resendInFlightRef.current ||
      resending ||
      resendCooldownSec > 0
    ) {
      return;
    }

    resendInFlightRef.current = true;
    setResending(true);
    setError("");
    setMessage("");

    try {
      const { error: resendError } = await resendVerificationEmail(
        pendingVerificationEmail,
        getAuthRedirectUrl("/login")
      );

      if (resendError) throw resendError;

      setResendCooldownSec(
        startEmailCooldown(VERIFY_COOLDOWN_KEY, DEFAULT_EMAIL_COOLDOWN_SEC)
      );
      setMessage(
        `Verification email request submitted for ${pendingVerificationEmail}. Please check your inbox and spam folder—delivery may take a few minutes.`
      );
    } catch (err) {
      if (isEmailRateLimitError(err)) {
        setResendCooldownSec(
          startEmailCooldown(VERIFY_COOLDOWN_KEY, RATE_LIMIT_COOLDOWN_SEC)
        );
      }
      setError(
        formatAuthSignupError(
          err,
          "Unable to resend verification email. Please try again shortly."
        )
      );
    } finally {
      resendInFlightRef.current = false;
      setResending(false);
    }
  }

  return (
    <main className="auth-viewport">
      <AuthShowcasePanel
        eyebrow="STUDENT ONBOARDING"
        headingLead="Build your future with"
        headingAccent="precision."
        description="Create your student account to organize your academic profile, track technical skills, and unlock AI-guided career milestones."
      />

      <section className="auth-form-stage" aria-label="Create student account">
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
          <span className="auth-student-badge auth-enter-item" style={{ "--enter-delay": "70ms" }}>
            <GraduationCap size={13} aria-hidden="true" />
            Student Account Registration
          </span>

          <div className="auth-card-header auth-enter-item" style={{ "--enter-delay": "120ms" }}>
            <h2>Create your account</h2>
            <p>Public registration is available for student accounts only.</p>
          </div>

          <form className="auth-form" onSubmit={handleSignup}>
            <div className="auth-field auth-enter-item" style={{ "--enter-delay": "170ms" }}>
              <label htmlFor="signupFullName">Full Name</label>
              <div className="auth-input-wrap has-leading">
                <User size={15} className="auth-input-icon" aria-hidden="true" />
                <input
                  id="signupFullName"
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>
            </div>

            <div className="auth-field auth-enter-item" style={{ "--enter-delay": "220ms" }}>
              <label htmlFor="signupEmail">Email Address</label>
              <div className="auth-input-wrap has-leading">
                <Mail size={15} className="auth-input-icon" aria-hidden="true" />
                <input
                  id="signupEmail"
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
              <label htmlFor="signupPassword">Password</label>
              <div className="auth-input-wrap has-leading has-trailing">
                <Lock size={15} className="auth-input-icon" aria-hidden="true" />
                <input
                  id="signupPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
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

            <div className="auth-field auth-enter-item" style={{ "--enter-delay": "320ms" }}>
              <label htmlFor="signupConfirmPassword">Confirm Password</label>
              <div className="auth-input-wrap has-leading has-trailing">
                <Lock size={15} className="auth-input-icon" aria-hidden="true" />
                <input
                  id="signupConfirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  title={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                >
                  <span
                    key={showConfirmPassword ? "visible" : "hidden"}
                    className="auth-toggle-icon-anim"
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={15} aria-hidden="true" />
                    ) : (
                      <Eye size={15} aria-hidden="true" />
                    )}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Password Requirements */}
            <ul className="auth-req-list" aria-label="Password requirements">
              <li className={hasMinLength ? "is-met" : ""}>
                {hasMinLength ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Circle size={10} aria-hidden="true" />
                )}
                <span>At least 8 characters</span>
              </li>
              <li className={passwordsMatch ? "is-met" : ""}>
                {passwordsMatch ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Circle size={10} aria-hidden="true" />
                )}
                <span>Passwords match</span>
              </li>
            </ul>

            {error && (
              <p className="auth-feedback auth-error cm-pop-enter" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {message && (
              <p className="auth-feedback auth-success cm-pop-enter" role="status">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{message}</span>
              </p>
            )}

            {pendingVerificationEmail && (
              <div className="auth-resend-box cm-pop-enter" role="region" aria-label="Resend verification email">
                <p>
                  Didn&apos;t receive the verification link for{" "}
                  <strong>{pendingVerificationEmail}</strong>?
                </p>
                <button
                  type="button"
                  className="auth-resend-btn"
                  onClick={handleResendVerification}
                  disabled={resending || resendCooldownSec > 0}
                >
                  {resending ? (
                    <>
                      <Loader2 size={14} className="auth-spin" aria-hidden="true" />
                      Sending verification email...
                    </>
                  ) : resendCooldownSec > 0 ? (
                    <>
                      <RefreshCw size={14} aria-hidden="true" />
                      Resend available in {resendCooldownSec}s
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
              disabled={
                loading ||
                (Boolean(pendingVerificationEmail) &&
                  pendingVerificationEmail.toLowerCase() ===
                    email.trim().toLowerCase())
              }
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="auth-spin" aria-hidden="true" />
                  Creating account...
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight size={15} className="auth-btn-arrow" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="auth-footer-link">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
