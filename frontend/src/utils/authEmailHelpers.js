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
  const status = Number(err.status || err.code || 0);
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

export function formatAuthEmailError(err, fallbackMessage) {
  if (isEmailRateLimitError(err)) {
    return "Email rate limit exceeded. Please wait a few minutes before requesting another email, and check your inbox or spam folder for the previous link.";
  }
  if (isEmailNotConfirmedError(err)) {
    return "Your email address is not verified yet. Please open the verification link in your inbox, or request a new verification email below.";
  }
  return err?.message || fallbackMessage;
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
