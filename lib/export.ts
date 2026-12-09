import { formatAddress } from "@/config/mailboxes";
import type { EmailRecord } from "@/lib/types";

function encodeHeader(value: string): string {
  const cleaned = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(cleaned)) return cleaned;
  return `=?UTF-8?B?${Buffer.from(cleaned, "utf8").toString("base64")}?=`;
}

function encodeAddress(address: { address: string; name?: string }): string {
  if (!address.name) return address.address;
  return `${encodeHeader(address.name)} <${address.address}>`;
}

function base64Lines(value: string): string {
  const encoded = Buffer.from(value, "utf8").toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

/** Reconstruct an RFC 822-ish EML from stored fields (attachments excluded). */
export function buildEml(email: EmailRecord): string {
  const boundary = `sena-${email.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20)}`;
  const headers: string[] = [
    `Date: ${new Date(email.receivedAt).toUTCString()}`,
    `From: ${encodeAddress(email.from)}`,
    `To: ${email.to.map(encodeAddress).join(", ") || email.mailbox}`,
  ];
  if (email.cc.length) headers.push(`Cc: ${email.cc.map(encodeAddress).join(", ")}`);
  if (email.replyTo) headers.push(`Reply-To: ${email.replyTo}`);
  headers.push(`Subject: ${encodeHeader(email.subject)}`);
  if (email.messageId) headers.push(`Message-ID: ${email.messageId}`);
  if (email.inReplyTo) headers.push(`In-Reply-To: ${email.inReplyTo}`);
  if (email.references.length) headers.push(`References: ${email.references.join(" ")}`);
  headers.push("MIME-Version: 1.0");
  headers.push(`X-Sena-Mailbox: ${email.mailbox}`);
  headers.push(`X-Sena-Folder: ${email.folder}`);
  headers.push(`X-Sena-Spam-Score: ${email.spamScore}`);
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const body = [
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.textBody || ""),
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(email.htmlBody || `<pre>${email.textBody}</pre>`),
    `--${boundary}--`,
    "",
  ].join("\r\n");

  return `${headers.join("\r\n")}\r\n\r\n${body}`;
}

export function emlFilename(email: EmailRecord): string {
  const date = new Date(email.receivedAt).toISOString().slice(0, 10);
  const subject = email.subject
    .replace(/[\\/:*?"<>|\r\n]+/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return `${date}_${subject || "mail"}_${email.id.slice(0, 8)}.eml`;
}

export function exportFilename(format: "json" | "eml"): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
  return format === "json" ? `sena-mail-${stamp}.json` : `sena-mail-${stamp}.zip`;
}

export function formatAddressForExport(address: { address: string; name?: string }): string {
  return formatAddress(address);
}
