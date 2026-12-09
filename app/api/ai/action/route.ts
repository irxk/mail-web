import { z } from "zod";
import { apiError, apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";
import { rateLimit } from "@/lib/rate-limit";
import { AiNotConfiguredError, aiErrorCode, isAiConfigured, isQuotaError } from "@/lib/ai/model";
import { markAiQuotaExceeded, reserveAiCall } from "@/lib/ai/usage";
import {
  generateReplyDraft,
  getOrAnalyzeEmail,
  learnStyleProfile,
  summarizeAttachments,
  summarizeThread,
  translateEmail,
} from "@/lib/ai/insight";
import { aiSearch } from "@/lib/ai/search";
import { createDraftRecord } from "@/lib/mail/draft-create";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const actionSchema = z.object({
  action: z.enum([
    "summarize",
    "thread",
    "translate",
    "reply",
    "spam",
    "attachments",
    "search",
    "learn-style",
  ]),
  emailId: z.string().max(200).optional(),
  language: z.string().max(30).optional(),
  instruction: z.string().max(1000).optional(),
  query: z.string().max(500).optional(),
  folder: z.enum(["inbox", "starred", "sent", "drafts", "spam", "trash"]).optional(),
  mailbox: z.string().max(320).nullable().optional(),
  saveDraft: z.boolean().optional(),
  refresh: z.boolean().optional(),
});

function replySubject(subject: string): string {
  return /^re\s*:/i.test(subject) ? subject : `Re: ${subject}`;
}

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  if (!isAiConfigured()) return apiError("ai_not_configured", 503);

  const limit = rateLimit(`ai:action:${guard.user.email}`, 30, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("invalid_json", 400);
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) return apiError("validation_error", 422);
  const input = parsed.data;

  const settings = await loadAppSettings();
  const repo = getRepository();
  const needsEmail = ["summarize", "thread", "translate", "reply", "spam", "attachments"].includes(
    input.action,
  );
  if (needsEmail && !input.emailId) return apiError("email_id_required", 422);
  if (input.action === "search" && !input.query?.trim()) {
    return apiError("query_required", 422);
  }

  const email = input.emailId ? await repo.getEmail(input.emailId) : null;
  if (needsEmail && !email) return apiError("not_found", 404);

  let reservation = await reserveAiCall(settings.ai, "interactive");
  if (!reservation.ok) {
    return apiError(
      reservation.reason === "quota" ? "ai_quota_exceeded" : "ai_disabled",
      reservation.reason === "quota" ? 429 : 503,
    );
  }

  try {
    switch (input.action) {
      case "summarize":
      case "spam": {
        const insight = await getOrAnalyzeEmail(
          email!,
          settings.ai,
          Boolean(input.refresh),
        );
        if (input.action === "spam" && insight.spamVerdict !== "clean") {
          const reasons = insight.spamReasons.length
            ? insight.spamReasons
            : [`AI判定: ${insight.spamVerdict} (${insight.spamConfidence}%)`];
          await repo.updateEmail(email!.id, {
            spamScore: Math.max(email!.spamScore, insight.spamConfidence),
            spamReasons: Array.from(new Set([...email!.spamReasons, ...reasons])),
          });
        }
        return apiOk({ insight });
      }

      case "thread": {
        const thread = await repo.getThread(email!.threadId);
        const summary = await summarizeThread(thread.length ? thread : [email!], settings.ai);
        return apiOk({ summary });
      }

      case "translate": {
        const target = input.language?.trim() || "日本語";
        const translation = await translateEmail(email!, target, settings.ai);
        return apiOk({ translation, target });
      }

      case "reply": {
        const thread = await repo.getThread(email!.threadId);
        const text = await generateReplyDraft(
          email!,
          thread.length ? thread : [email!],
          settings.ai,
          input.instruction,
        );
        const subject = replySubject(email!.subject);
        let draftId: string | null = null;
        if (input.saveDraft) {
          const draft = await createDraftRecord({
            from: email!.mailbox,
            to: [email!.from.address],
            subject,
            text,
            threadId: email!.threadId,
            inReplyTo: email!.messageId,
            references: email!.messageId
              ? [...email!.references, email!.messageId].slice(-50)
              : email!.references,
          });
          draftId = draft.id;
        }
        return apiOk({ subject, text, draftId });
      }

      case "attachments": {
        const summary = await summarizeAttachments(email!, settings.ai);
        if (summary) {
          const cached = await repo.getEmailAi(email!.id);
          if (cached) {
            await repo.saveEmailAi({ ...cached, attachmentSummary: summary });
          }
        }
        return apiOk({ attachmentSummary: summary });
      }

      case "search": {
        const result = await aiSearch(input.query!, settings.ai, {
          folder: input.folder ?? "inbox",
          mailbox: input.mailbox ?? null,
        });
        return apiOk({ result });
      }

      case "learn-style": {
        const profile = await learnStyleProfile(settings.ai);
        return apiOk({ profile });
      }
    }
  } catch (error) {
    if (isQuotaError(error)) {
      await markAiQuotaExceeded();
      return apiError("ai_quota_exceeded", 429);
    }
    if (error instanceof AiNotConfiguredError) {
      return apiError("ai_not_configured", 503);
    }
    console.error("[ai] action failed", input.action, error);
    const code = aiErrorCode(error);
    return apiError(code, code === "ai_not_configured" ? 503 : 502);
  }
}
