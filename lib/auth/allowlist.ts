/**
 * Single source of truth for who may sign in.
 *
 * `ALLOWED_GOOGLE_EMAILS` is authoritative. When it is missing/blank the
 * fallback is exactly the owner's address — never an open door.
 */
export const FALLBACK_ALLOWED_EMAIL = "s.funakoshi2012@gmail.com";

/**
 * Parse a comma / whitespace separated allowlist.
 * Duplicates and casing noise are removed.
 */
export function getAllowedEmails(): string[] {
  const raw = process.env.ALLOWED_GOOGLE_EMAILS;
  const source = raw && raw.trim().length > 0 ? raw : FALLBACK_ALLOWED_EMAIL;
  const emails = source
    .split(/[,\s]+/)
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value));
  return Array.from(new Set(emails));
}

export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAllowedEmails().includes(email.trim().toLowerCase());
}

export function isDevAuthBypass(): boolean {
  return process.env.AUTH_DEV_BYPASS === "true" && process.env.NODE_ENV !== "production";
}

/**
 * Auth.js cannot issue sessions without these three values. Checked by the
 * middleware, the login page and `/api/health` so a missing Vercel env var
 * shows a setup screen instead of a `MissingSecret` crash.
 */
export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.AUTH_SECRET?.trim() &&
      process.env.AUTH_GOOGLE_ID?.trim() &&
      process.env.AUTH_GOOGLE_SECRET?.trim(),
  );
}
