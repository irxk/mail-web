import { apiError, apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { runCleanup } from "@/lib/mail/cleanup";
import { rateLimit } from "@/lib/rate-limit";
import { verifyCronSecret } from "@/lib/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Periodic cleanup endpoint.
 *
 *   GET  + Authorization: Bearer CRON_SECRET  → run now (cron trigger)
 *   GET  (authenticated session)              → preview only
 *   POST (session or cron secret)             → run now
 */
async function authorize(request: Request): Promise<{ ok: true; viaCron: boolean } | { ok: false; response: Response }> {
  if (verifyCronSecret(request)) return { ok: true, viaCron: true };
  const guard = await requireApiUser(request);
  if (!guard.ok) return { ok: false, response: guard.response };
  return { ok: true, viaCron: false };
}

export async function GET(request: Request) {
  const auth = await authorize(request);
  if (!auth.ok) return auth.response;

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("cf-connecting-ip") ??
    "local";
  if (!rateLimit(`cleanup:${ip}`, 60, 60_000).ok) return apiError("rate_limited", 429);

  const url = new URL(request.url);
  const wantsPreview = url.searchParams.get("preview") === "1";
  const runNow = auth.viaCron || (!wantsPreview && url.searchParams.get("run") === "1");
  const result = await runCleanup({ preview: !runNow });
  return apiOk({ cleanup: result });
}

export async function POST(request: Request) {
  const auth = await authorize(request);
  if (!auth.ok) return auth.response;

  const limit = rateLimit("cleanup:execute", 5, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  const result = await runCleanup({ preview: false });
  return apiOk({ cleanup: result });
}

export const preferredRegion = "nrt1";
