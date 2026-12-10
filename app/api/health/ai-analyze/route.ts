import { analyzeEmail } from "@/lib/ai/insight";
import { aiErrorCode } from "@/lib/ai/model";
import { getRepository } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const emailId = new URL(request.url).searchParams.get("emailId") ?? "";
  if (!emailId) return Response.json({ ok: false, error: "email_id_required" }, { status: 422 });
  try {
    const email = await getRepository().getEmail(emailId);
    if (!email) return Response.json({ ok: false, error: "not_found" }, { status: 404 });
    const settings = await loadAppSettings();
    const insight = await analyzeEmail(email, settings.ai);
    return Response.json({ ok: true, insight });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: aiErrorCode(error),
        message: error instanceof Error ? error.message.slice(0, 800) : String(error),
      },
      { status: 500 },
    );
  }
}
