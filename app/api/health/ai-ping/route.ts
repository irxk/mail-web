import { generateText } from "ai";
import { aiErrorCode, aiModel, isAiConfigured } from "@/lib/ai/model";
import { loadAppSettings } from "@/lib/settings/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isAiConfigured()) {
    return Response.json({ ok: false, error: "ai_not_configured" }, { status: 503 });
  }
  try {
    const settings = await loadAppSettings();
    const result = await generateText({
      model: aiModel(settings.ai),
      prompt: "Reply with exactly: OK",
      maxOutputTokens: 10,
      maxRetries: 0,
    });
    return Response.json({ ok: true, text: result.text, model: settings.ai.model });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: aiErrorCode(error),
        message: error instanceof Error ? error.message.slice(0, 300) : String(error),
      },
      { status: 500 },
    );
  }
}
