import { recordAudit } from "@/lib/audit";
import { apiError, apiOk } from "@/lib/api";
import { isDemoMode } from "@/lib/db";
import { ingestInboundEmail } from "@/lib/mail/inbound";
import { rateLimit } from "@/lib/rate-limit";
import { inboundPayloadSchema } from "@/lib/settings/schema";
import { verifyInboundWebhook } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 30 * 1024 * 1024;

/**
 * Cloudflare Email Worker → here.
 * HMAC signature (or shared token) + 5-minute replay window is mandatory.
 * Invalid POSTs are rejected before a single byte of mail is parsed.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY) {
    return apiError("payload_too_large", 413);
  }

  const ip =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const limit = rateLimit(`webhook:${ip}`, 240, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  const body = await request.text();
  if (body.length > MAX_BODY) return apiError("payload_too_large", 413);

  const secret = process.env.INBOUND_WEBHOOK_SECRET;
  const verification = verifyInboundWebhook(request, body, secret);
  if (!verification.ok) {
    await recordAudit({
      type: "webhook.invalid",
      actor: "anonymous",
      ip,
      userAgent: request.headers.get("user-agent"),
      detail: { reason: verification.reason, bytes: body.length },
    });
    return apiError("invalid_signature", 401, { reason: verification.reason });
  }

  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return apiError("invalid_json", 400);
  }

  const parsed = inboundPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return apiError("validation_error", 422, {
      issues: parsed.error.issues.map((issue) => issue.path.join(".")),
    });
  }

  try {
    const result = await ingestInboundEmail(parsed.data);
    if (result.status === "stored" && result.emailId) {
      const emailId = result.emailId;
      const hasAiKey = Boolean(
        process.env.GEMINI_API_KEY ||
          process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
          process.env.GOOGLE_API_KEY,
      );
      if (hasAiKey) {
        // Imported lazily so a platform/runtime issue with `after` can never
        // break mail delivery. The email is already stored at this point.
        try {
          const { after } = await import("next/server");
          after(async () => {
            const { classifyInboundEmail } = await import("@/lib/ai/background");
            await classifyInboundEmail(emailId);
          });
        } catch (error) {
          console.warn("[webhook] background AI scheduling skipped", error);
        }
      }
    }
    return apiOk({ status: result.status, emailId: result.emailId, folder: result.folder });
  } catch (error) {
    console.error("[webhook] ingest failed", error);
    // Non-2xx asks the Email Worker to retry.
    return apiError("ingest_failed", 500, { demo: isDemoMode() });
  }
}

