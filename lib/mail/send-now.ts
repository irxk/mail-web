import {
  NOREPLY_MAILBOX,
  getMailbox,
  modeCanSend,
  normalizeEmail,
} from "@/config/mailboxes";
import { getRepository } from "@/lib/db";
import { deliverMessage, replySubject } from "@/lib/mail/send";
import { getMailboxSettings } from "@/lib/settings/defaults";
import { loadAppSettings } from "@/lib/settings/load";
import { newId, nowIso, snippetFrom } from "@/lib/utils";
import type { EmailRecord, MailAddress } from "@/lib/types";

export class MailSendError extends Error {
  constructor(
    public code: string,
    public status = 422,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "MailSendError";
  }
}

export interface SendNowInput {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  threadId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  draftId?: string | null;
  mode?: "normal" | "noreply-close";
}

export interface SendNowResult {
  email: EmailRecord;
  demo: boolean;
}

/**
 * The single send path used by the HTTP API and the AI assistant. Both must
 * apply the same mailbox-mode, draft and noreply rules.
 */
export async function sendNow(input: SendNowInput): Promise<SendNowResult> {
  const settings = await loadAppSettings();
  const mode = input.mode ?? "normal";
  const fromAddress =
    mode === "noreply-close" ? NOREPLY_MAILBOX.address : normalizeEmail(input.from);
  const config = getMailbox(fromAddress);
  const mailboxSettings = getMailboxSettings(settings, fromAddress);

  if (!config || !mailboxSettings) throw new MailSendError("unknown_sender");
  if (!modeCanSend(mailboxSettings.mode)) throw new MailSendError("mailbox_not_sendable");
  if (!input.to.length) throw new MailSendError("recipients_required");

  const repo = getRepository();
  const draft = input.draftId ? await repo.getEmail(input.draftId) : null;
  if (draft && (!draft.isDraft || draft.folder !== "drafts")) {
    throw new MailSendError("invalid_draft");
  }

  const subject =
    mode === "noreply-close" && !/^re\s*:/i.test(input.subject.trim())
      ? replySubject(input.subject)
      : input.subject.trim();
  if (!subject) throw new MailSendError("subject_required");

  const to: MailAddress[] = input.to.map((address) => ({ address: normalizeEmail(address) }));
  const cc: MailAddress[] = (input.cc ?? []).map((address) => ({ address: normalizeEmail(address) }));
  const bcc: MailAddress[] = (input.bcc ?? []).map((address) => ({
    address: normalizeEmail(address),
  }));
  const threadId = input.threadId || draft?.threadId || `thread-${newId()}`;
  const references = input.references?.length ? input.references : draft?.references ?? [];
  const inReplyTo = input.inReplyTo ?? draft?.inReplyTo ?? null;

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

  return { email: record, demo: delivered.demo };
}
