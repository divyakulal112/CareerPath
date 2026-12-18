import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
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
    <main className="auth-shell">
      <div className="auth-split-card">
        <AuthShowcasePanel
          eyebrow="STUDENT ONBOARDING"
          heading="Build Your Future With Clarity."
          description="Create your student account to organize your academic profile, track technical skills, and map out career milestones."
          highlights={[
            "Student Workspace",
            "Skill Inventory",
            "Guided Milestones",
          ]}
        />

        <section className="auth-form-panel" aria-label="Create student account">
          <div className="auth-card">
            <span className="auth-student-badge">
              <GraduationCap size={14} aria-hidden="true" />
              Student Account Registration
            </span>

            <div className="auth-card-header">
              <h2>Create Your Account</h2>
              <p>
                Public registration is available for student accounts only.
              </p>
            </div>

            <form className="auth-form" onSubmit={handleSignup}>
              <div className="auth-field">
                <label htmlFor="signupFullName">Full Name</label>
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

              <div className="auth-field">
                <label htmlFor="signupEmail">Email Address</label>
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

              <div className="auth-field">
                <label htmlFor="signupPassword">Password</label>
                <div className="auth-input-wrap">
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
                    {showPassword ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <small className="auth-field-hint">
                  Use at least 8 characters.
                </small>
              </div>

              <div className="auth-field">
                <label htmlFor="signupConfirmPassword">Confirm Password</label>
                <div className="auth-input-wrap">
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
                    {showConfirmPassword ? (
                      <EyeOff size={16} aria-hidden="true" />
                    ) : (
                      <Eye size={16} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <p className="auth-feedback auth-error" role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              {message && (
                <p className="auth-feedback auth-success" role="status">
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
                    Create Account
                    <ArrowRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <p className="auth-footer-link">
              Already have an account? <Link to="/login">Login</Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
