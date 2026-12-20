/**
 * Resolve the absolute redirect URL for Supabase password reset emails.
 * Prefers VITE_SITE_URL when set, otherwise falls back to the live browser origin.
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
 * attempted for an already-registered email.
 */
export function isExistingUserSignupResponse(data) {
  return Boolean(
    data?.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
  );
}

/**
 * Format Signup errors clearly without fabricating success.
 */
export function formatAuthSignupError(err, fallbackMessage = "Signup failed.") {
  if (!err) return fallbackMessage;

  if (isEmailRateLimitError(err)) {
    return "Too many registration attempts. Please wait a few minutes and try again.";
  }

  const code = String(err.code || "").toLowerCase();
  const message = String(err.message || "").toLowerCase();

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already exists")
  ) {
    return "An account with this email already exists. Please sign in instead.";
  }

  if (message.includes("database error saving new user")) {
    return "Registration could not be completed due to a server database error. Please try again shortly.";
  }

  if (isServerError(err)) {
    return "Temporary authentication server error. Your account was not created—please try again shortly.";
  }

  return err.message || fallbackMessage;
}

/**
 * Format Login errors with distinct messages for invalid credentials,
 * legacy unconfirmed accounts, account not found, rate limits, and 5xx errors.
 */
export function formatAuthLoginError(err, fallbackMessage = "Login failed.") {
  if (!err) return fallbackMessage;

  if (isEmailRateLimitError(err)) {
    return "Too many login attempts. Please wait a few minutes before trying again.";
  }

  if (isEmailNotConfirmedError(err)) {
    return "This account was created before email confirmation was disabled and is still unconfirmed. Please contact your administrator or sign up with a different email.";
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

/**
 * Format password-reset email errors honestly (including when SMTP / email delivery is unavailable).
 */
export function formatPasswordResetError(
  err,
  fallbackMessage = "Unable to send password reset email."
) {
  if (!err) return fallbackMessage;

  if (isEmailRateLimitError(err)) {
    return "Password reset email rate limit reached. Please wait a few minutes before trying again.";
  }

  const message = String(err.message || "").toLowerCase();
  if (
    message.includes("error sending recovery email") ||
    message.includes("error sending") ||
    message.includes("smtp") ||
    isServerError(err)
  ) {
    return "Password reset email delivery is currently unavailable on the server. Please contact your administrator for assistance.";
  }

  return err.message || fallbackMessage;
}
