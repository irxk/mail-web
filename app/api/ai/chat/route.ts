import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { apiError, apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";
import { aiModel, isAiConfigured, isQuotaError } from "@/lib/ai/model";
import { reserveAiCall, markAiQuotaExceeded, addAiUsage } from "@/lib/ai/usage";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import { contextBlock } from "@/lib/ai/insight";
import { createMailTools } from "@/lib/ai/tools";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  if (!isAiConfigured()) return apiError("ai_not_configured", 503);

  const limit = rateLimit(`ai:chat:${guard.user.email}`, 20, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  let body: {
    messages?: UIMessage[];
    context?: { emailId?: string; folder?: string; mailbox?: string };
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiError("invalid_json", 400);
  }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
  if (!messages.length) return apiError("messages_required", 422);

  const settings = await loadAppSettings();
  const reservation = await reserveAiCall(settings.ai, "interactive");
  if (!reservation.ok) {
    return apiError(
      reservation.reason === "not_configured"
        ? "ai_not_configured"
        : reservation.reason === "disabled"
          ? "ai_disabled"
          : "ai_quota_exceeded",
      reservation.reason === "quota" ? 429 : 503,
    );
  }

  const repo = getRepository();
  let currentEmail = null;
  if (body.context?.emailId) {
    currentEmail = await repo.getEmail(body.context.emailId).catch(() => null);
  }

  const system = buildSystemPrompt(
    settings.ai,
    new Date(),
    currentEmail ? contextBlock(currentEmail, settings.ai) : null,
  );

  try {
    const result = streamText({
      model: aiModel(settings.ai, "interactive"),
      system,
      messages: await convertToModelMessages(messages),
      tools: createMailTools({
        settings: settings.ai,
        folder: body.context?.folder ?? currentEmail?.folder ?? null,
        mailbox: body.context?.mailbox ?? currentEmail?.mailbox ?? null,
        userEmail: guard.user.email,
      }),
      toolApproval: {
        sendEmail: {
          type: "user-approval",
          reason: "メールを送信します。宛先・件名・本文を確認して承認してください。",
        },
        trashEmail: { type: "user-approval", reason: "ゴミ箱へ移動します。" },
        reportSpam: {
          type: "user-approval",
          reason: "迷惑メールへ移動し、送信者をブロックします。",
        },
        deleteEmail: {
          type: "user-approval",
          reason: "完全に削除します。この操作は取り消せません。",
        },
        createFilterRule: {
          type: "user-approval",
          reason: "自動振り分けルールを作成します。",
        },
      },
      experimental_toolApprovalSecret: process.env.AUTH_SECRET,
      stopWhen: stepCountIs(7),
      onStepFinish: async (step) => {
        // The first model call was already reserved above. Tool loops make
        // additional calls; count them so the free daily quota stays honest.
        if (step.stepNumber > 0) {
          await addAiUsage("interactive", 1);
        }
      },
      onError: async ({ error }) => {
        if (isQuotaError(error)) await markAiQuotaExceeded();
        console.error("[ai] chat stream failed", error);
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    if (isQuotaError(error)) {
      await markAiQuotaExceeded();
      return apiError("ai_quota_exceeded", 429);
    }
    console.error("[ai] chat failed", error);
    return apiError("ai_failed", 502);
  }
}
