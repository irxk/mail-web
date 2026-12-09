import {
  NOREPLY_MAILBOX,
  getMailbox,
  modeCanSend,
  normalizeEmail,
} from "@/config/mailboxes";
import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { deliverMessage, replySubject } from "@/lib/mail/send";
import { rateLimit } from "@/lib/rate-limit";
import { getMailboxSettings } from "@/lib/settings/defaults";
import { loadAppSettings } from "@/lib/settings/load";
import { sendEmailSchema } from "@/lib/settings/schema";
import { newId, nowIso, snippetFrom } from "@/lib/utils";
import type { EmailRecord, MailAddress } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const limit = rateLimit(`send:${user.email}`, 20, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  const parsed = await parseBody(request, sendEmailSchema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  const settings = await loadAppSettings();
  const mode = input.mode ?? "normal";
  const fromAddress =
    mode === "noreply-close" ? NOREPLY_MAILBOX.address : normalizeEmail(input.from);
  const config = getMailbox(fromAddress);
  const mailboxSettings = getMailboxSettings(settings, fromAddress);

  if (!config || !mailboxSettings) {
    return apiError("unknown_sender", 422);
  }
  if (!modeCanSend(mailboxSettings.mode)) {
    return apiError("mailbox_not_sendable", 422);
  }

  const repo = getRepository();
  const draft = input.draftId ? await repo.getEmail(input.draftId) : null;
  if (draft && (!draft.isDraft || draft.folder !== "drafts")) {
    return apiError("invalid_draft", 422);
  }

  const subject =
    mode === "noreply-close" && !/^re\s*:/i.test(input.subject.trim())
      ? replySubject(input.subject)
      : input.subject.trim();

  const to: MailAddress[] = input.to.map((address) => ({ address: normalizeEmail(address) }));
  const cc: MailAddress[] = (input.cc ?? []).map((address) => ({ address: normalizeEmail(address) }));
  const bcc: MailAddress[] = (input.bcc ?? []).map((address) => ({ address: normalizeEmail(address) }));
  const threadId = input.threadId || draft?.threadId || `thread-${newId()}`;
  const references = input.references?.length ? input.references : draft?.references ?? [];
  const inReplyTo = input.inReplyTo ?? draft?.inReplyTo ?? null;

  try {
    const delivered = await deliverMessage({
      fromAddress,
      fromName: mailboxSettings.displayName,
      to,
      cc,
      bcc,
      subject,
      text: input.text,
      signature: mailboxSettings.signature,
      footer: config.isNoreply ? settings.ui.noreplyFooter : undefined,
      replyTo: mailboxSettings.replyTo || undefined,
      inReplyTo,
      references,
    });

    const now = nowIso();
    const record: EmailRecord = {
      id: newId(),
      threadId,
      mailbox: fromAddress,
      folder: "sent",
      direction: "outbound",
      status: "sent",
      from: { address: fromAddress, name: mailboxSettings.displayName },
      to,
      cc,
      bcc,
      replyTo: mailboxSettings.replyTo ?? null,
      subject,
      snippet: snippetFrom(delivered.textBody),
      textBody: delivered.textBody,
      htmlBody: delivered.htmlBody,
      isRead: true,
      isStarred: false,
      isDraft: false,
      spamScore: 0,
      spamReasons: [],
      authResults: null,
      tags: mode === "noreply-close" ? ["noreply-close"] : [],
      plusTag: null,
      attachments: [],
      messageId: delivered.messageId,
      inReplyTo,
      references,
      receivedAt: now,
      sentAt: now,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      deleteAfter: null,
      rawHeaders: null,
      resendId: delivered.resendId,
      error: null,
    };

    await repo.insertEmail(record);
    if (draft) await repo.deleteEmails([draft.id]);

    await recordAuditForRequest(user, request, "mail.sent", {
      emailId: record.id,
      from: fromAddress,
      to: to.map((entry) => entry.address),
      subject,
      mode,
      demo: delivered.demo,
      resendId: delivered.resendId,
    });

    return apiOk({ email: record, demo: delivered.demo });
  } catch (error) {
    console.error("[send] failed", error);
    return apiError(error instanceof Error ? error.message : "send_failed", 502);
  }
}

export const maxDuration = 30;

export const preferredRegion = "nrt1";
