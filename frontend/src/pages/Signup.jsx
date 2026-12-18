import { useState } from "react";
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
  User,
} from "lucide-react";
import AuthShowcasePanel from "../components/auth/AuthShowcasePanel";
import { useAuth } from "../context/AuthContext";
import "../styles/auth.css";

export default function Signup() {
  const { signUp } = useAuth();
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

  const hasMinLength = password.length >= 8;
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  async function handleSignup(e) {
    e.preventDefault();
    setError("");
    setMessage("");

    if (fullName.trim().length < 2) {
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

    setLoading(true);

    try {
      const { data, error: signUpError } = await signUp(email.trim(), password, {
        data: {
          full_name: fullName.trim(),
        },
      });

      if (signUpError) throw signUpError;

      if (data?.session) {
        setMessage("Account created successfully! Please log in.");
        navigate("/login");
      } else {
        setMessage(
          "Account created! Please check your email to verify your account."
        );
      }
    } catch (err) {
      setError(err.message || "Signup failed.");
    } finally {
      setLoading(false);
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

            <button
              type="submit"
              className="auth-submit-btn"
              disabled={loading}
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
