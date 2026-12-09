import { createHmac, timingSafeEqual } from "node:crypto";

export interface WebhookVerification {
  ok: boolean;
  reason?: string;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) {
    // Compare a dummy value to keep timing roughly constant.
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

export function computeSignature(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
}

/**
 * Cloudflare Email Worker signs `${timestamp}.${rawBody}` with HMAC-SHA256.
 * A replay window of 5 minutes keeps old captures useless.
 */
export function verifyInboundWebhook(
  request: Request,
  body: string,
  secret: string | undefined,
): WebhookVerification {
  if (!secret) {
    return { ok: false, reason: "secret_not_configured" };
  }

  const timestamp = request.headers.get("x-sena-timestamp") ?? "";
  const signatureHeader = request.headers.get("x-sena-signature") ?? "";
  const token = request.headers.get("x-sena-token") ?? "";

  if (!timestamp && !token) return { ok: false, reason: "missing_auth_headers" };

  if (token && safeEqual(token, secret)) {
    return { ok: true };
  }

  if (!timestamp || !signatureHeader) return { ok: false, reason: "missing_signature" };

  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber)) return { ok: false, reason: "invalid_timestamp" };
  const ageSeconds = Math.abs(Date.now() / 1000 - timestampNumber);
  if (ageSeconds > 300) return { ok: false, reason: "stale_timestamp" };

  const signature = signatureHeader.replace(/^sha256=/i, "").trim().toLowerCase();
  const expected = computeSignature(secret, timestamp, body);
  if (!safeEqual(signature, expected)) return { ok: false, reason: "bad_signature" };

  return { ok: true };
}

export function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  return safeEqual(token, secret);
}
