import { Resend } from "resend";
import { MAIL_DOMAIN, formatAddress, type MailboxConfig } from "@/config/mailboxes";
import { isDemoMode } from "@/lib/db";
import type { MailAddress, MailboxSettings } from "@/lib/types";
import { escapeHtml, newId, textToHtml } from "@/lib/utils";

export function replySubject(subject: string): string {
  const trimmed = subject.trim();
  if (/^re\s*:/i.test(trimmed)) return trimmed;
  return `Re: ${trimmed || "(件名なし)"}`;
}

export function composeBody(text: string, signature?: string, footer?: string): string {
  const parts = [text.trimEnd()];
  if (signature?.trim()) parts.push(signature.trim());
  if (footer?.trim() && !text.includes(footer.trim())) parts.push(footer.trim());
  return parts.filter(Boolean).join("\n\n");
}

function fromHeader(name: string, address: string): string {
  const safeName = name.replace(/["\r\n]/g, "").trim();
  return safeName ? `"${safeName}" <${address}>` : address;
}

export interface DeliverInput {
  fromAddress: string;
  fromName: string;
  to: MailAddress[];
  cc?: MailAddress[];
  bcc?: MailAddress[];
  subject: string;
  text: string;
  signature?: string;
  footer?: string;
  replyTo?: string | null;
  inReplyTo?: string | null;
  references?: string[];
}

export interface DeliverResult {
  messageId: string;
  textBody: string;
  htmlBody: string;
  resendId: string | null;
  demo: boolean;
}

/**
 * Single delivery path for replies, new messages and auto-replies.
 * Resend is optional in demo mode; in production a missing key is an error.
 */
export async function deliverMessage(input: DeliverInput): Promise<DeliverResult> {
  const textBody = composeBody(input.text, input.signature, input.footer);
  const htmlBody = textToHtml(textBody);
  const messageId = `<${newId()}@${MAIL_DOMAIN}>`;
  const headers: Record<string, string> = {};
  if (input.inReplyTo) headers["In-Reply-To"] = input.inReplyTo;
  if (input.references?.length) headers["References"] = input.references.join(" ");

  const apiKey = process.env.RESEND_API_KEY;
  if (isDemoMode()) {
    return { messageId, textBody, htmlBody, resendId: null, demo: true };
  }
  if (!apiKey) {
    // Local development can exercise the full flow without sending real mail.
    // Production must never silently pretend to deliver.
    if (process.env.NODE_ENV !== "production") {
      return { messageId, textBody, htmlBody, resendId: null, demo: true };
    }
    throw new Error("RESEND_API_KEY is not configured");
  }

  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from: fromHeader(input.fromName, input.fromAddress),
    to: input.to.map((entry) => formatAddress(entry)),
    ...(input.cc?.length ? { cc: input.cc.map((entry) => formatAddress(entry)) } : {}),
    ...(input.bcc?.length ? { bcc: input.bcc.map((entry) => formatAddress(entry)) } : {}),
    replyTo: input.replyTo || undefined,
    subject: input.subject,
    text: textBody,
    html: htmlBody,
    ...(Object.keys(headers).length ? { headers } : {}),
  });

  if (error) {
    throw new Error(`Resend: ${error.message}`);
  }

  return {
    messageId,
    textBody,
    htmlBody,
    resendId: data?.id ?? null,
    demo: false,
  };
}

export function noreplyFooterFor(
  settings: { noreplyFooter: string },
  mailbox: MailboxConfig | null,
): string | undefined {
  return mailbox?.isNoreply ? settings.noreplyFooter : undefined;
}

export function mailboxSignature(mailboxSettings: MailboxSettings | null): string | undefined {
  return mailboxSettings?.signature?.trim() || undefined;
}

export function autoReplyBody(originalSubject: string, body: string): string {
  return body.trim() || `「${originalSubject}」について、内容を確認のうえ順次ご返信いたします。`;
}

export function htmlEscape(value: string): string {
  return escapeHtml(value);
}
