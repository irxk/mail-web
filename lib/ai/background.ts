import { getRepository } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";
import { analyzeEmail, generateReplyDraft, mergeAiTags } from "@/lib/ai/insight";
import { reserveAiCall, markAiQuotaExceeded } from "@/lib/ai/usage";
import { isQuotaError } from "@/lib/ai/model";
import { createDraftRecord } from "@/lib/mail/draft-create";
import type { EmailRecord } from "@/lib/types";

const QUESTION =
  /(教えて|ください|でしょうか|ますか|いかが|確認|見積|請求|対応|返信|ご連絡|お願い|ご対応|できますか|\?|？)/i;

async function perhapsDraftReply(email: EmailRecord): Promise<void> {
  if (email.direction !== "inbound" || email.folder !== "inbox") return;
  if (!QUESTION.test(`${email.subject}\n${email.textBody}`)) return;
  if (email.from.address.endsWith("@senaf.me")) return;

  const repo = getRepository();
  const drafts = await repo.listEmails({ folder: "drafts", page: 1, pageSize: 30 });
  if (drafts.items.some((item) => item.threadId === email.threadId)) return;

  const settings = await loadAppSettings();
  const reservation = await reserveAiCall(settings.ai, "background");
  if (!reservation.ok) return;

  const thread = await repo.getThread(email.threadId);
  const text = await generateReplyDraft(
    email,
    thread.length ? thread : [email],
    settings.ai,
    undefined,
    "background",
  );
  const subject = /^re\s*:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`;
  await createDraftRecord({
    from: email.mailbox,
    to: [email.from.address],
    subject,
    text,
    threadId: email.threadId,
    inReplyTo: email.messageId,
    references: email.messageId
      ? [...email.references, email.messageId].slice(-50)
      : email.references,
  });
}

/**
 * Runs after the inbound webhook has already answered. Never throws: a failed
 * background job must not cause the mail worker to retry the message.
 */
export async function classifyInboundEmail(emailId: string): Promise<void> {
  try {
    const settings = await loadAppSettings();
    if (!settings.ai.enabled || !settings.ai.autoClassify) return;

    const reservation = await reserveAiCall(settings.ai, "background");
    if (!reservation.ok) return;

    const repo = getRepository();
    const email = await repo.getEmail(emailId);
    if (!email) return;

    const insight = await analyzeEmail(email, settings.ai, "background");
    await repo.saveEmailAi(insight);
    await repo.updateEmail(email.id, { tags: mergeAiTags(email.tags, insight) });

    if (settings.ai.autoDraftReplies) {
      await perhapsDraftReply(email);
    }
  } catch (error) {
    if (isQuotaError(error)) {
      await markAiQuotaExceeded();
      console.warn("[ai] background quota exceeded; pausing AI briefly");
      return;
    }
    console.error("[ai] background classification failed", error);
  }
}
