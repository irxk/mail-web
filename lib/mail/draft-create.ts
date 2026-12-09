import { getMailbox, modeCanSend, normalizeEmail, MAILBOXES } from "@/config/mailboxes";
import { getRepository } from "@/lib/db";
import { getMailboxSettings } from "@/lib/settings/defaults";
import { loadAppSettings } from "@/lib/settings/load";
import { newId, nowIso, snippetFrom, textToHtml } from "@/lib/utils";
import type { EmailRecord, MailAddress } from "@/lib/types";

export interface DraftInput {
  from?: string | null;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  threadId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
}

function pickSender(settings: Awaited<ReturnType<typeof loadAppSettings>>, preferred?: string | null) {
  const candidate = preferred ? normalizeEmail(preferred) : "";
  const preferredSettings = candidate ? getMailboxSettings(settings, candidate) : null;
  if (candidate && getMailbox(candidate) && preferredSettings && modeCanSend(preferredSettings.mode)) {
    return { address: candidate, mailboxSettings: preferredSettings };
  }
  for (const mailbox of MAILBOXES) {
    const entry = getMailboxSettings(settings, mailbox.address);
    if (entry && modeCanSend(entry.mode)) {
      return { address: mailbox.address, mailboxSettings: entry };
    }
  }
  throw new Error("送信可能なメールボックスがありません");
}

/** Creates a draft only. Sending always requires the owner's explicit action. */
export async function createDraftRecord(input: DraftInput): Promise<EmailRecord> {
  const settings = await loadAppSettings();
  const { address, mailboxSettings } = pickSender(settings, input.from);
  const repo = getRepository();
  const now = nowIso();
  const to: MailAddress[] = input.to
    .map((value) => normalizeEmail(value))
    .filter(Boolean)
    .map((value) => ({ address: value }));
  const cc: MailAddress[] = (input.cc ?? [])
    .map((value) => normalizeEmail(value))
    .filter(Boolean)
    .map((value) => ({ address: value }));
  const bcc: MailAddress[] = (input.bcc ?? [])
    .map((value) => normalizeEmail(value))
    .filter(Boolean)
    .map((value) => ({ address: value }));

  const record: EmailRecord = {
    id: newId(),
    threadId: input.threadId || `thread-${newId()}`,
    mailbox: address,
    folder: "drafts",
    direction: "outbound",
    status: "queued",
    from: { address, name: mailboxSettings.displayName },
    to,
    cc,
    bcc,
    replyTo: mailboxSettings.replyTo ?? null,
    subject: input.subject.slice(0, 998),
    snippet: snippetFrom(input.text),
    textBody: input.text,
    htmlBody: textToHtml(input.text),
    isRead: true,
    isStarred: false,
    isDraft: true,
    spamScore: 0,
    spamReasons: [],
    authResults: null,
    tags: ["ai:draft"],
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

  return repo.insertEmail(record);
}
