import { generateObject, generateText } from "ai";
import { z } from "zod";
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
    const model = aiModel(settings.ai);
    const text = await generateText({
      model,
      prompt: "Reply with exactly: OK",
      maxOutputTokens: 10,
      maxRetries: 0,
    });
    const object = await generateObject({
      model,
      schema: z.object({
        summary: z.string(),
        tags: z.array(z.string()),
      }),
      prompt: "Return summary 'probe' and tags ['ai'].",
      maxRetries: 0,
    });
    const background = await generateObject({
      model: aiModel(settings.ai, "background"),
      schema: z.object({
        summary: z.string(),
        tags: z.array(z.string()),
      }),
      prompt: "Return summary 'probe' and tags ['ai'].",
      maxRetries: 0,
    });
    return Response.json({
      ok: true,
      text: text.text,
      object: object.object,
      background: background.object,
      model: settings.ai.model,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: aiErrorCode(error),
        message: error instanceof Error ? error.message.slice(0, 500) : String(error),
      },
      { status: 500 },
    );
  }
}
