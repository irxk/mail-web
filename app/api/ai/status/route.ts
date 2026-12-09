import { apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { loadAppSettings } from "@/lib/settings/load";
import { isAiConfigured } from "@/lib/ai/model";
import { loadAiUsage } from "@/lib/ai/usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const [settings, usage] = await Promise.all([loadAppSettings(), loadAiUsage()]);
  return apiOk({
    configured: isAiConfigured(),
    enabled: settings.ai.enabled,
    model: settings.ai.model,
    autoClassify: settings.ai.autoClassify,
    learnStyle: settings.ai.learnStyle,
    dailyLimit: settings.ai.dailyLimit,
    backgroundDailyLimit: settings.ai.backgroundDailyLimit,
    usage,
  });
}
