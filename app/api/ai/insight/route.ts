import { apiError, apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { isAiConfigured } from "@/lib/ai/model";
import { loadAppSettings } from "@/lib/settings/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Returns the cached AI analysis only. It never calls the provider. */
export async function GET(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const emailId = new URL(request.url).searchParams.get("emailId") ?? "";
  if (!emailId) return apiError("email_id_required", 422);

  const insight = await getRepository().getEmailAi(emailId);
  const settings = await loadAppSettings();
  return apiOk({ insight, configured: isAiConfigured() && settings.ai.enabled });
}
