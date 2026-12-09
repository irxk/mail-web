import { getMailbox, normalizeEmail } from "@/config/mailboxes";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { getMailboxSettings } from "@/lib/settings/defaults";
import { loadAppSettings } from "@/lib/settings/load";
import { draftSchema } from "@/lib/settings/schema";
import { newId, nowIso, snippetFrom, textToHtml } from "@/lib/utils";
import type { EmailRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Create or update a draft. Autosave calls this with the returned id. */
export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const parsed = await parseBody(request, draftSchema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const fromAddress = normalizeEmail(input.from);
  const config = getMailbox(fromAddress);
  if (!config) return apiError("unknown_sender", 422);

  const settings = await loadAppSettings();
  const mailboxSettings = getMailboxSettings(settings, fromAddress);
  if (!mailboxSettings) return apiError("unknown_sender", 422);

  const hasContent =
    input.text.trim() || input.subject.trim() || input.to.length > 0 || (input.cc?.length ?? 0) > 0;
  if (!input.id && !hasContent) return apiOk({ skipped: true, id: null });

  const repo = getRepository();
  const now = nowIso();
  const to = input.to.map((address) => ({ address: normalizeEmail(address) }));
  const cc = (input.cc ?? []).map((address) => ({ address: normalizeEmail(address) }));
  const bcc = (input.bcc ?? []).map((address) => ({ address: normalizeEmail(address) }));

  if (input.id) {
    const existing = await repo.getEmail(input.id);
    if (!existing || !existing.isDraft || existing.folder !== "drafts") {
      return apiError("draft_not_found", 404);
    }
    const updated = await repo.updateEmail(existing.id, {
      mailbox: fromAddress,
      from: { address: fromAddress, name: mailboxSettings.displayName },
      to,
      cc,
      bcc,
      subject: input.subject,
      textBody: input.text,
      htmlBody: textToHtml(input.text),
      snippet: snippetFrom(input.text),
      updatedAt: now,
    });
    return apiOk({ id: updated?.id ?? existing.id });
  }

  const record: EmailRecord = {
    id: newId(),
    threadId: input.threadId || `thread-${newId()}`,
    mailbox: fromAddress,
    folder: "drafts",
    direction: "outbound",
    status: "queued",
    from: { address: fromAddress, name: mailboxSettings.displayName },
    to,
    cc,
    bcc,
    replyTo: mailboxSettings.replyTo ?? null,
    subject: input.subject,
    snippet: snippetFrom(input.text),
    textBody: input.text,
    htmlBody: textToHtml(input.text),
    isRead: true,
    isStarred: false,
    isDraft: true,
    spamScore: 0,
    spamReasons: [],
    authResults: null,
    tags: [],
    plusTag: null,
    attachments: [],
    messageId: null,
    inReplyTo: input.inReplyTo ?? null,
    references: input.references ?? [],
    receivedAt: now,
    sentAt: null,
    createdAt: now,
    updatedAt: now,
    trashedAt: null,
    deleteAfter: null,
    rawHeaders: null,
    resendId: null,
    error: null,
  };

  const saved = await repo.insertEmail(record);
  return apiOk({ id: saved.id });
}

export const preferredRegion = "nrt1";
