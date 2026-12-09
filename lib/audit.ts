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


