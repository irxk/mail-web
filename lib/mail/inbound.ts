import {
  MAIL_DOMAIN,
  getMailbox,
  isRegisteredAddress,
  normalizeEmail,
  parseAddressList,
} from "@/config/mailboxes";
import { recordAudit } from "@/lib/audit";
import { getRepository } from "@/lib/db";
import { putAttachment, attachmentPath } from "@/lib/storage";
import { loadAppSettings } from "@/lib/settings/load";
import { getMailboxSettings, isNoreplyAddress } from "@/lib/settings/defaults";
import { evaluateFilters } from "@/lib/mail/filters";
import { sanitizeInboundHtml } from "@/lib/mail/sanitize";
import {
  deliverMessage,
  noreplyFooterFor,
  replySubject,
  mailboxSignature,
} from "@/lib/mail/send";
import { matchesSenderRule, parseAuthenticationResults, evaluateSpam } from "@/lib/mail/spam";
import { inboundAllowed, routeInbound } from "@/lib/mail/routing";
import { newId, nowIso, plainTextFromHtml, snippetFrom } from "@/lib/utils";
import type {
  AttachmentMeta,
  AuthResults,
  EmailRecord,
  InboundPayload,
  MailAddress,
} from "@/lib/types";

export interface IngestResult {
  status: "stored" | "dropped" | "duplicate";
  emailId?: string;
  folder?: string;
  reason?: string;
}

function normalizeAuth(payload: InboundPayload): AuthResults {
  const structured = payload.headers.authenticationResults;
  if (structured) {
    return {
      spf: structured.spf ?? "none",
      dkim: structured.dkim ?? "none",
      dmarc: structured.dmarc ?? "none",
    };
  }
  return parseAuthenticationResults(payload.headers.authResults);
}

function isAutomatedSender(address: string): boolean {
  const local = address.split("@")[0]?.toLowerCase() ?? "";
  return (
    isRegisteredAddress(address) ||
    /(^|[._-])(no-?reply|do-?not-?reply|mailer-daemon|bounce|postmaster)/.test(local)
  );
}

function parseDate(value: string | undefined): string {
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return nowIso();
}

async function saveAttachments(
  emailId: string,
  payload: InboundPayload,
): Promise<AttachmentMeta[]> {
  const incoming = payload.attachments ?? [];
  const result: AttachmentMeta[] = [];
  const MAX_FILE = 10 * 1024 * 1024;
  let total = 0;

  for (const item of incoming) {
    if (!item.contentBase64) {
      result.push({
        id: newId(),
        filename: item.filename,
        contentType: item.contentType,
        size: item.size,
        storagePath: "",
        truncated: true,
      });
      continue;
    }
    if (total + item.size > 18 * 1024 * 1024) {
      result.push({
        id: newId(),
        filename: item.filename,
        contentType: item.contentType,
        size: item.size,
        storagePath: "",
        truncated: true,
      });
      continue;
    }
    if (item.size > MAX_FILE) {
      result.push({
        id: newId(),
        filename: item.filename,
        contentType: item.contentType,
        size: item.size,
        storagePath: "",
        truncated: true,
      });
      continue;
    }
    try {
      const buffer = Buffer.from(item.contentBase64, "base64");
      const path = attachmentPath(emailId, item.filename);
      const stored = await putAttachment(path, buffer, item.contentType);
      total += buffer.byteLength;
      result.push({
        id: newId(),
        filename: item.filename,
        contentType: item.contentType,
        size: buffer.byteLength,
        storagePath: stored ? path : "",
        truncated: !stored,
      });
    } catch (error) {
      console.error("[inbound] attachment failed", error);
      result.push({
        id: newId(),
        filename: item.filename,
        contentType: item.contentType,
        size: item.size,
        storagePath: "",
        truncated: true,
      });
    }
  }
  return result;
}

/**
 * Inbound pipeline:
 * signature (route level) → route/catch-all → blocklist → spam score →
 * filters → attachment storage → persistence → auto-reply → audit.
 */
export async function ingestInboundEmail(payload: InboundPayload): Promise<IngestResult> {
  const repo = getRepository();
  const settings = await loadAppSettings();
  const route = routeInbound(payload.envelopeTo, settings.routing);

  if (route.status === "rejected" || !route.mailbox) {
    await recordAudit({
      type: "mail.rejected",
      actor: "worker",
      detail: { to: payload.envelopeTo, reason: route.reason ?? "unroutable" },
    });
    return { status: "dropped", reason: route.reason ?? "unroutable" };
  }

  const mailboxConfig = getMailbox(route.mailbox);
  const mailboxSettings = getMailboxSettings(settings, route.mailbox);
  if (!mailboxConfig || !mailboxSettings) {
    return { status: "dropped", reason: "unknown_mailbox" };
  }

  if (!inboundAllowed(route.mailbox, mailboxSettings.mode, mailboxConfig.isNoreply)) {
    await recordAudit({
      type: "mail.rejected",
      actor: "worker",
      detail: { to: route.recipient, reason: "mailbox_not_receiving", mailbox: route.mailbox },
    });
    return { status: "dropped", reason: "mailbox_not_receiving" };
  }

  const from: MailAddress =
    parseAddressList(payload.headers.from ?? "")[0] ?? {
      address: normalizeEmail(payload.envelopeFrom || "unknown@unknown.invalid"),
    };
  const to: MailAddress[] = parseAddressList(payload.headers.to ?? "");
  const cc: MailAddress[] = parseAddressList(payload.headers.cc ?? "");
  const replyTo = parseAddressList(payload.headers.replyTo ?? "")[0]?.address ?? null;
  const subject = payload.headers.subject?.trim() || "(件名なし)";
  const text = (payload.text ?? "").trim() || plainTextFromHtml(payload.html ?? "");
  const auth = normalizeAuth(payload);
  const spam = evaluateSpam({
    from: from.address,
    subject,
    text,
    html: payload.html,
    auth,
    settings: settings.spam,
  });

  const blockedByRule = settings.spam.blocklist.some((rule) =>
    matchesSenderRule(from.address, rule),
  );
  if (blockedByRule) {
    await recordAudit({
      type: "mail.rejected",
      actor: "worker",
      detail: { from: from.address, subject, reason: "blocklist" },
    });
    return { status: "dropped", reason: "blocklist" };
  }

  const messageId =
    payload.headers.messageId?.trim() || `<${newId()}@${MAIL_DOMAIN}>`;
  if (await repo.findByMessageId(route.mailbox, messageId)) {
    return { status: "duplicate" };
  }

  const filterOutcome = evaluateFilters(await repo.listFilterRules(), {
    from: from.address,
    subject,
    text,
    plusTag: route.plusTag,
  });

  let folder: EmailRecord["folder"] =
    route.status === "spam" || spam.isSpam || filterOutcome.markSpam ? "spam" : "inbox";
  if (!spam.isSpam && !filterOutcome.markSpam && filterOutcome.folder) {
    if (["inbox", "spam", "trash"].includes(filterOutcome.folder)) {
      folder = filterOutcome.folder;
    }
  }

  // Inbound to noreply follows its own policy independent of spam.
  const noreplyMailbox = mailboxConfig.isNoreply || isNoreplyAddress(route.mailbox);
  const noreplyPolicy = mailboxSettings.noreplyInbound;
  let noreplyAutoGuidance = false;
  if (noreplyMailbox && folder === "inbox") {
    if (noreplyPolicy === "trash") folder = "trash";
    else if (noreplyPolicy === "autoreply") noreplyAutoGuidance = true;
  }

  const emailId = newId();
  const attachments = await saveAttachments(emailId, payload);
  const now = nowIso();
  const tags: string[] = [];
  if (route.plusTag) tags.push(route.plusTag);
  if (route.catchAll) tags.push("catch-all");
  if (filterOutcome.matchedRules.length) tags.push(...filterOutcome.matchedRules.map((id) => `rule:${id}`));

  const record: EmailRecord = {
    id: emailId,
    threadId: payload.headers.inReplyTo ? `thread-${messageId}` : `thread-${messageId}`,
    mailbox: route.mailbox,
    folder,
    direction: "inbound",
    status: "received",
    from,
    to: to.length ? to : payload.envelopeTo.map((address) => ({ address })),
    cc,
    bcc: [],
    replyTo,
    subject,
    snippet: snippetFrom(text, payload.html),
    textBody: text,
    htmlBody: sanitizeInboundHtml(payload.html, text),
    isRead: filterOutcome.markRead,
    isStarred: filterOutcome.star,
    isDraft: false,
    spamScore: spam.score,
    spamReasons: spam.reasons,
    authResults: auth,
    tags,
    plusTag: route.plusTag,
    attachments,
    messageId,
    inReplyTo: payload.headers.inReplyTo?.trim() || null,
    references: (payload.headers.references ?? "")
      .split(/\s+/)
      .map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 100),
    receivedAt: parseDate(payload.headers.date),
    sentAt: null,
    createdAt: now,
    updatedAt: now,
    trashedAt: folder === "trash" ? now : null,
    deleteAfter: null,
    rawHeaders: payload.headers.raw ?? null,
    resendId: null,
    error: null,
  };

  // Threading: reuse the thread of the referenced message when possible.
  if (record.inReplyTo) {
    const parentThread = await repo
      .findThreadIdByMessageId(route.mailbox, record.inReplyTo)
      .catch(() => null);
    if (parentThread) record.threadId = parentThread;
  }

  try {
    await repo.insertEmail(record);
  } catch (error) {
    console.error("[inbound] insert failed", error);
    return { status: "dropped", reason: "insert_failed" };
  }

  await recordAudit({
    type: "mail.inbound",
    actor: "worker",
    detail: {
      emailId,
      mailbox: route.mailbox,
      from: from.address,
      subject,
      folder,
      spamScore: spam.score,
      spamReasons: spam.reasons,
      plusTag: route.plusTag,
      catchAll: route.catchAll,
      auth,
      attachments: attachments.map((a) => ({
        filename: a.filename,
        size: a.size,
        truncated: Boolean(a.truncated),
      })),
    },
  });

  // Auto-reply (explicit noreply guidance or configured autoresponder).
  const shouldAutoReply =
    folder !== "spam" &&
    folder !== "trash" &&
    !isAutomatedSender(from.address) &&
    (noreplyAutoGuidance || mailboxSettings.autoreply.enabled);

  if (shouldAutoReply) {
    const cooldownMs = Math.max(1, mailboxSettings.autoreply.cooldownHours) * 60 * 60 * 1000;
    const last = await repo.lastAutoreplyAt(route.mailbox, from.address);
    if (!last || Date.now() - new Date(last).getTime() > cooldownMs) {
      try {
        const guidance = noreplyAutoGuidance;
        const autoSubject = guidance
          ? replySubject(subject)
          : mailboxSettings.autoreply.subject.trim() || replySubject(subject);
        const autoBody = guidance
          ? `このメールアドレスは送信専用のため、返信を受け付けておりません。\nお問い合わせは help@${MAIL_DOMAIN} までお寄せください。`
          : mailboxSettings.autoreply.body;
        await deliverMessage({
          fromAddress: route.mailbox,
          fromName: mailboxSettings.displayName,
          to: [from],
          subject: autoSubject,
          text: autoBody,
          signature: mailboxSignature(mailboxSettings),
          footer: guidance ? noreplyFooterFor(settings.ui, mailboxConfig) : undefined,
          replyTo: mailboxSettings.replyTo || undefined,
          inReplyTo: messageId,
          references: [messageId],
        });
        await repo.recordAutoreply(route.mailbox, from.address);
        await recordAudit({
          type: "autoreply.sent",
          actor: route.mailbox,
          detail: { to: from.address, subject: autoSubject, guidance },
        });
      } catch (error) {
        console.error("[inbound] auto-reply failed", error);
      }
    }
  }

  return { status: "stored", emailId, folder };
}
