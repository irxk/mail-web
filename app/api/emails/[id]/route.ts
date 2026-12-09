import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { saveSettingsSection, loadAppSettings } from "@/lib/settings/load";
import { emailActionSchema } from "@/lib/settings/schema";
import type { EmailRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const repo = getRepository();
  const email = await repo.getEmail(id);
  if (!email) return apiError("not_found", 404);

  const url = new URL(request.url);
  if (url.searchParams.get("thread") === "1") {
    const thread = await repo.getThread(email.threadId);
    return apiOk({ email, thread });
  }
  return apiOk({ email });
}

export async function PATCH(request: Request, context: RouteContext) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const { id } = await context.params;
  const repo = getRepository();
  const email = await repo.getEmail(id);
  if (!email) return apiError("not_found", 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("invalid_json", 400);
  }
  const parsed = emailActionSchema.safeParse(body);
  if (!parsed.success) return apiError("validation_error", 422);

  const settings = await loadAppSettings();
  const now = new Date().toISOString();
  const trashDays = settings.lifecycle.trashRetentionDays;
  const deleteAfter = trashDays
    ? new Date(Date.now() + trashDays * 24 * 60 * 60 * 1000).toISOString()
    : null;
  const action = parsed.data.action;

  if (action === "delete") {
    await repo.deleteEmails([email.id]);
    await recordAuditForRequest(user, request, "mail.deleted", {
      emailId: email.id,
      subject: email.subject,
      mailbox: email.mailbox,
      permanent: true,
    });
    return apiOk({ deleted: true });
  }

  let patch: Partial<EmailRecord> = {};
  let spamUpdate: { allow?: boolean; block?: boolean } = {};

  switch (action) {
    case "read":
      patch = { isRead: true };
      break;
    case "unread":
      patch = { isRead: false };
      break;
    case "star":
      patch = { isStarred: true };
      break;
    case "unstar":
      patch = { isStarred: false };
      break;
    case "trash":
      if (email.folder === "trash") return apiOk({ email });
      patch = {
        folder: "trash",
        trashedAt: now,
        deleteAfter,
      };
      break;
    case "restore":
      patch = {
        folder: email.direction === "outbound" ? "sent" : "inbox",
        trashedAt: null,
        deleteAfter: null,
      };
      break;
    case "to-inbox":
      patch = {
        folder: "inbox",
        trashedAt: null,
        deleteAfter: null,
      };
      spamUpdate = { allow: true };
      break;
    case "report-spam":
      patch = {
        folder: "spam",
        trashedAt: null,
        deleteAfter: null,
        spamScore: 100,
        spamReasons: Array.from(new Set([...email.spamReasons, "手動で迷惑メール報告"])),
        isRead: true,
      };
      spamUpdate = { block: true };
      break;
  }

  if (spamUpdate.allow || spamUpdate.block) {
    const sender = email.from.address.toLowerCase();
    const allowlist = settings.spam.allowlist.filter(
      (entry) => entry.toLowerCase() !== sender,
    );
    const blocklist = settings.spam.blocklist.filter(
      (entry) => entry.toLowerCase() !== sender,
    );
    if (spamUpdate.allow) allowlist.push(sender);
    if (spamUpdate.block) blocklist.push(sender);
    await saveSettingsSection("spam", {
      ...settings.spam,
      allowlist: Array.from(new Set(allowlist)),
      blocklist: Array.from(new Set(blocklist)),
    });
    await recordAuditForRequest(user, request, "mail.spam", {
      emailId: email.id,
      sender,
      action: spamUpdate.allow ? "allow" : "block",
    });
  }

  const updated = await repo.updateEmail(email.id, patch);
  return apiOk({ email: updated });
}

export const preferredRegion = "nrt1";
