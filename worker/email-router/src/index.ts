/**
 * Sena Mail — Cloudflare Email Worker
 * ─────────────────────────────────────────────────────────────
 * Cloudflare Email Routing hands us the raw MIME message. We parse it,
 * collect envelope/header/auth/attachment data and POST a signed JSON
 * document to the Next.js app:
 *
 *   POST ${SENA_INBOUND_URL}
 *   x-sena-timestamp: <unix seconds>
 *   x-sena-signature: sha256=<hex hmac of `${timestamp}.${body}`>
 *
 * The app rejects mismatches, stale timestamps (> 5 min) and oversized
 * bodies before parsing a single byte of mail.
 */

import PostalMime, { type Attachment, type Email, type Header } from "postal-mime";

interface Env {
  INBOUND_WEBHOOK_SECRET: string;
  SENA_INBOUND_URL: string;
  MAX_MESSAGE_BYTES?: string;
  ATTACHMENT_LIMIT_BYTES?: string;
  MAX_TOTAL_ATTACHMENT_BYTES?: string;
}

type AuthValue = "pass" | "fail" | "neutral" | "none" | "softfail" | "temperror" | "permerror" | "policy";

interface OutboundAttachment {
  filename: string;
  contentType: string;
  size: number;
  contentBase64?: string;
  truncated?: boolean;
}

interface AuthResults {
  spf?: AuthValue;
  dkim?: AuthValue;
  dmarc?: AuthValue;
}

const DEFAULT_MAX_MESSAGE = 25 * 1024 * 1024;
const DEFAULT_ATTACHMENT_LIMIT = 10 * 1024 * 1024;
const DEFAULT_TOTAL_ATTACHMENT_LIMIT = 20 * 1024 * 1024;
const MAX_TEXT = 2_000_000;
const MAX_HTML = 4_000_000;

function envInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function headerValue(headers: Header[], key: string): string | undefined {
  const target = key.toLowerCase();
  const matches = headers.filter((header) => header.key.toLowerCase() === target);
  if (!matches.length) return undefined;
  return matches.map((header) => header.value.trim()).filter(Boolean).join("; ");
}

/** Remove CR/LF so header injection can never survive the round-trip. */
function clean(value: string | undefined | null, max: number): string | undefined {
  if (!value) return undefined;
  const normalized = value.replace(/[\r\n]+/g, " ").trim();
  if (!normalized) return undefined;
  return normalized.length > max ? normalized.slice(0, max) : normalized;
}

function parseAuthResults(raw: string | undefined): AuthResults | undefined {
  if (!raw) return undefined;
  const result: AuthResults = {};
  const known: AuthValue[] = [
    "pass",
    "fail",
    "neutral",
    "none",
    "softfail",
    "temperror",
    "permerror",
    "policy",
  ];
  const matches = raw.matchAll(/\b(spf|dkim|dmarc)\s*=\s*([a-z]+)/gi);
  for (const match of matches) {
    const key = match[1].toLowerCase() as keyof AuthResults;
    const value = match[2].toLowerCase();
    if (known.includes(value as AuthValue)) result[key] = value as AuthValue;
  }
  return Object.keys(result).length ? result : undefined;
}

function bytesOf(content: Attachment["content"]): Uint8Array {
  if (typeof content === "string") return new TextEncoder().encode(content);
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) {
    return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
  }
  return new Uint8Array(0);
}

/** Chunked so large attachments never blow the call stack. */
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function truncate(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

function collectRawHeaders(headers: Header[]): Record<string, string> {
  const result: Record<string, string> = {};
  let count = 0;
  for (const header of headers) {
    if (count >= 60) break;
    const key = header.key.toLowerCase();
    if (key in result) continue;
    const value = clean(header.value, 4000);
    if (!value) continue;
    result[key] = value;
    count += 1;
  }
  return result;
}

function collectAttachments(
  attachments: Attachment[],
  limitBytes: number,
  totalLimitBytes: number,
): { attachments: OutboundAttachment[]; bytes: number } {
  const result: OutboundAttachment[] = [];
  let total = 0;

  for (const attachment of attachments.slice(0, 50)) {
    const bytes = bytesOf(attachment.content);
    const size = bytes.byteLength;
    const base: OutboundAttachment = {
      filename: clean(attachment.filename ?? "attachment", 500) ?? "attachment",
      contentType: clean(attachment.mimeType, 255) ?? "application/octet-stream",
      size,
    };

    if (size > limitBytes || total + size > totalLimitBytes) {
      result.push({ ...base, truncated: true });
      continue;
    }

    total += size;
    result.push({ ...base, contentBase64: toBase64(bytes) });
  }

  return { attachments: result, bytes: total };
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function buildPayload(message: ForwardableEmailMessage, email: Email, rawSize: number, env: Env) {
  const headers = email.headers ?? [];
  const authHeader = headerValue(headers, "authentication-results");
  const authenticationResults = parseAuthResults(authHeader);
  const attachmentLimit = envInt(env.ATTACHMENT_LIMIT_BYTES, DEFAULT_ATTACHMENT_LIMIT);
  const totalLimit = envInt(env.MAX_TOTAL_ATTACHMENT_BYTES, DEFAULT_TOTAL_ATTACHMENT_LIMIT);
  const { attachments } = collectAttachments(email.attachments ?? [], attachmentLimit, totalLimit);

  return {
    envelopeFrom: clean(message.from, 320) ?? "",
    envelopeTo: [clean(message.to, 320) ?? ""].filter(Boolean),
    headers: {
      from: clean(headerValue(headers, "from"), 2000),
      to: clean(headerValue(headers, "to"), 4000),
      cc: clean(headerValue(headers, "cc"), 4000),
      replyTo: clean(headerValue(headers, "reply-to"), 2000),
      subject: clean(email.subject ?? headerValue(headers, "subject"), 2000),
      messageId: clean(headerValue(headers, "message-id"), 2000),
      inReplyTo: clean(headerValue(headers, "in-reply-to"), 4000),
      references: clean(headerValue(headers, "references"), 8000),
      date: clean(headerValue(headers, "date"), 200),
      authResults: clean(authHeader, 4000),
      authenticationResults,
      raw: collectRawHeaders(headers),
    },
    text: truncate(email.text, MAX_TEXT),
    html: truncate(email.html, MAX_HTML),
    rawSize,
    attachments,
  };
}

async function deliver(env: Env, body: string): Promise<void> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await hmacHex(env.INBOUND_WEBHOOK_SECRET, `${timestamp}.${body}`);

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(env.SENA_INBOUND_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sena-timestamp": timestamp,
          "x-sena-signature": `sha256=${signature}`,
          "user-agent": "SenaMail-InboundWorker/1.0",
        },
        body,
      });

      if (response.ok) return;

      const detail = await response.text().catch(() => "");
      lastError = new Error(`HTTP ${response.status}: ${detail.slice(0, 300)}`);

      // Only retry transient failures.
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
  }

  throw lastError instanceof Error ? lastError : new Error("ingest_failed");
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    if (!env.INBOUND_WEBHOOK_SECRET || !env.SENA_INBOUND_URL) {
      console.error("[sena-mail] missing INBOUND_WEBHOOK_SECRET or SENA_INBOUND_URL");
      message.setReject("Sena Mail is not configured");
      return;
    }

    const maxMessage = envInt(env.MAX_MESSAGE_BYTES, DEFAULT_MAX_MESSAGE);
    if (message.rawSize > maxMessage) {
      console.warn("[sena-mail] oversized message rejected", {
        from: message.from,
        to: message.to,
        rawSize: message.rawSize,
      });
      message.setReject("Message too large");
      return;
    }

    let email: Email;
    let rawSize: number;
    try {
      const buffer = await new Response(message.raw).arrayBuffer();
      rawSize = buffer.byteLength;
      email = await PostalMime.parse(buffer);
    } catch (error) {
      console.error("[sena-mail] parse failed", error);
      throw error;
    }

    const payload = buildPayload(message, email, rawSize, env);
    const body = JSON.stringify(payload);

    try {
      await deliver(env, body);
      console.log("[sena-mail] delivered", {
        to: message.to,
        subject: payload.headers.subject,
        bytes: body.length,
        attachments: payload.attachments.length,
      });
    } catch (error) {
      console.error("[sena-mail] delivery failed", {
        to: message.to,
        subject: payload.headers.subject,
        error: error instanceof Error ? error.message : String(error),
      });
      // Surfacing the failure makes it visible in Workers logs / Email
      // Routing analytics. Configure alerting on the Worker if needed.
      throw error;
    }
  },
} satisfies ExportedHandler<Env>;
