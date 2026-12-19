const COOLDOWN_PREFIX = "careermind_email_cooldown_";

export const DEFAULT_EMAIL_COOLDOWN_SEC = 60;
export const RATE_LIMIT_COOLDOWN_SEC = 180;

/**
 * Resolve the absolute redirect URL for Supabase auth emails (signup confirmation
 * and password reset). Prefers VITE_SITE_URL when set, otherwise falls back to
 * the live browser origin so production links always point to the deployed site.
 */
export function getAuthRedirectUrl(path = "/login") {
  const configuredSiteUrl = (import.meta.env.VITE_SITE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const origin =
    configuredSiteUrl ||
    (typeof window !== "undefined" && window.location?.origin
      ? window.location.origin.replace(/\/+$/, "")
      : "");

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return origin ? `${origin}${normalizedPath}` : normalizedPath;
}

export function isEmailRateLimitError(err) {
  if (!err) return false;
  const status = Number(err.status || 0);
  const code = String(err.code || "").toLowerCase();
  const message = String(err.message || "").toLowerCase();

  return (
    status === 429 ||
    code.includes("over_email_send_rate_limit") ||
    code.includes("over_request_rate_limit") ||
    message.includes("rate limit") ||
    message.includes("too many requests") ||
    message.includes("for security purposes, you can only request this after")
  );
}

export function isEmailNotConfirmedError(err) {
  if (!err) return false;
  const code = String(err.code || "").toLowerCase();
  const message = String(err.message || "").toLowerCase();
  return (
    code === "email_not_confirmed" ||
    message.includes("email not confirmed")
  );
}

export function isServerError(err) {
  if (!err) return false;
  const status = Number(err.status || 0);
  const code = String(err.code || "").toLowerCase();
  return status >= 500 || code === "unexpected_failure";
}

/**
 * Supabase returns HTTP 200 with an empty `identities` array when signup is
 * attempted for an email that is already registered (when email enumeration
 * protection is enabled) and does NOT send a new verification email.
 */
export function isExistingUserSignupResponse(data) {
  return Boolean(
    data?.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
  );
}

/**
 * Format Signup & Resend errors with honest, specific classification.
 */
export function formatAuthSignupError(err, fallbackMessage = "Signup failed.") {
  if (!err) return fallbackMessage;

  if (isEmailRateLimitError(err)) {
    return "Email rate limit exceeded. Please wait a few minutes before requesting another email, and check your inbox or spam folder for the previous link.";
  }

  const code = String(err.code || "").toLowerCase();
  const message = String(err.message || "").toLowerCase();

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already exists")
  ) {
    return "An account with this email already exists. Please sign in instead, or use Forgot password if you need to recover access.";
  }

  if (
    message.includes("error sending confirmation email") ||
    message.includes("error sending magic link") ||
    message.includes("error sending recovery email") ||
    message.includes("smtp")
  ) {
    return "We couldn't send the verification email due to a server email configuration issue. Please try again later or contact the administrator.";
  }

  if (message.includes("database error saving new user")) {
    return "Registration could not be completed due to a temporary server database error. Please try again shortly.";
  }

  if (isServerError(err)) {
    return "Temporary authentication server error (500). Your account was not created—please try again shortly.";
  }

  return err.message || fallbackMessage;
}

/**
 * Format Login errors with distinct messages for invalid credentials,
 * unverified email, account not found, rate limits, and 5xx server errors.
 */
export function formatAuthLoginError(err, fallbackMessage = "Login failed.") {
  if (!err) return fallbackMessage;

  if (isEmailRateLimitError(err)) {
    return "Too many login or email requests. Please wait a few minutes before trying again.";
  }

  if (isEmailNotConfirmedError(err)) {
    return "Your email address is not verified yet. Open the verification link in your inbox, or request a new verification email below.";
  }

  const code = String(err.code || "").toLowerCase();
  const message = String(err.message || "").toLowerCase();

  if (code === "user_not_found" || message.includes("user not found")) {
    return "No account was found for this email address. Please check the email or create a new student account.";
  }

  if (
    code === "invalid_credentials" ||
    code === "invalid_grant" ||
    message.includes("invalid login credentials")
  ) {
    return "Incorrect email or password. Double-check your credentials, or create an account if you haven't registered yet.";
  }

  if (code === "user_banned" || message.includes("banned")) {
    return "This account is currently disabled. Please contact your administrator.";
  }

  if (isServerError(err)) {
    return "Temporary authentication server error. Please wait a moment and try signing in again.";
  }

  return err.message || fallbackMessage;
}

export function formatAuthEmailError(err, fallbackMessage) {
  return formatAuthSignupError(err, fallbackMessage);
}

/**
 * Read Supabase auth redirect error parameters (e.g. expired verification link)
 * from URL hash or query string without exposing tokens.
 */
export function parseAuthCallbackErrorFromUrl() {
  if (typeof window === "undefined") return null;

  const sources = [];
  if (window.location.hash && window.location.hash.length > 1) {
    sources.push(new URLSearchParams(window.location.hash.slice(1)));
  }
  if (window.location.search && window.location.search.length > 1) {
    sources.push(new URLSearchParams(window.location.search.slice(1)));
  }

  for (const params of sources) {
    const errorCode = (params.get("error_code") || "").toLowerCase();
    const error = (params.get("error") || "").toLowerCase();
    const description = params.get("error_description") || "";

    if (errorCode || error) {
      if (
        errorCode === "otp_expired" ||
        description.toLowerCase().includes("expired") ||
        description.toLowerCase().includes("invalid")
      ) {
        return {
          isExpiredLink: true,
          message:
            "Your verification or reset link has expired or was already used. Enter your email and sign in, or request a new verification email.",
        };
      }
      return {
        isExpiredLink: false,
        message:
          description.replace(/\+/g, " ") ||
          "Authentication link could not be verified. Please try again.",
      };
    }
  }

  return null;
}

export function getRemainingCooldownSec(actionKey) {
  if (typeof window === "undefined" || !window.localStorage) return 0;
  try {
    const raw = window.localStorage.getItem(`${COOLDOWN_PREFIX}${actionKey}`);
    const expiresAt = Number(raw || 0);
    if (!expiresAt || Number.isNaN(expiresAt)) return 0;
    const remaining = Math.ceil((expiresAt - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  } catch {
    return 0;
  }
}

export function startEmailCooldown(actionKey, seconds = DEFAULT_EMAIL_COOLDOWN_SEC) {
  const safeSeconds = Math.max(1, Number(seconds) || DEFAULT_EMAIL_COOLDOWN_SEC);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(
        `${COOLDOWN_PREFIX}${actionKey}`,
        String(Date.now() + safeSeconds * 1000)
      );
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  }
  return safeSeconds;
}
