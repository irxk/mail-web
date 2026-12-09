import { getRepository } from "@/lib/db";
import type { AuditLogEntry } from "@/lib/types";
import type { AuthorizedUser } from "@/lib/auth/guard";

export type AuditInput = Omit<AuditLogEntry, "id" | "createdAt">;

/** Audit writes must never take down the request they describe. */
export async function recordAudit(entry: AuditInput): Promise<void> {
  try {
    await getRepository().logAudit(entry);
  } catch (error) {
    console.error("[audit] failed", error);
  }
}

export async function recordAuditForRequest(
  user: AuthorizedUser,
  request: Request,
  type: string,
  detail: Record<string, unknown>,
): Promise<void> {
  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null;
  await recordAudit({
    type,
    actor: user.email,
    ip,
    userAgent: request.headers.get("user-agent"),
    detail,
  });
}

/**
 * One login audit per hour per account (JWT sessions don't expose a stable
 * session id, and logging on every render would be noise).
 */
export async function recordLoginOnce(user: AuthorizedUser): Promise<void> {
  try {
    const repo = getRepository();
    const last = await repo.lastAuditAt("auth.login", user.email);
    if (last && Date.now() - new Date(last).getTime() < 60 * 60 * 1000) return;
    await repo.logAudit({
      type: "auth.login",
      actor: user.email,
      ip: null,
      userAgent: "server session",
      detail: { provider: "google" },
    });
  } catch (error) {
    console.error("[audit] login log failed", error);
  }
}
