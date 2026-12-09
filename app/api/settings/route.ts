import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { isDemoMode } from "@/lib/db";
import { loadAppSettings, saveSettingsSection, zodErrorMessage } from "@/lib/settings/load";
import { settingsPatchSchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const settings = await loadAppSettings();
  return apiOk({ settings, demo: isDemoMode() });
}

export async function PUT(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const parsed = await parseBody(request, settingsPatchSchema);
  if (!parsed.ok) return parsed.response;

  try {
    await saveSettingsSection(parsed.data.section, parsed.data.value);
    const settings = await loadAppSettings();
    await recordAuditForRequest(user, request, "settings.update", {
      section: parsed.data.section,
    });
    return apiOk({ settings, section: parsed.data.section });
  } catch (error) {
    return apiError("invalid_settings", 422, { message: zodErrorMessage(error) });
  }
}

export const preferredRegion = "nrt1";
