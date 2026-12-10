import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { MailSendError, sendNow } from "@/lib/mail/send-now";
import { rateLimit } from "@/lib/rate-limit";
import { sendEmailSchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const limit = rateLimit(`send:${user.email}`, 20, 60_000);
  if (!limit.ok) return apiError("rate_limited", 429);

  const parsed = await parseBody(request, sendEmailSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { email, demo } = await sendNow(parsed.data);
    await recordAuditForRequest(user, request, "mail.sent", {
      emailId: email.id,
      from: email.from.address,
      to: email.to.map((entry) => entry.address),
      subject: email.subject,
      mode: parsed.data.mode ?? "normal",
      demo,
      resendId: email.resendId,
    });
    return apiOk({ email, demo });
  } catch (error) {
    if (error instanceof MailSendError) {
      return apiError(error.code, error.status);
    }
    console.error("[send] failed", error);
    return apiError(error instanceof Error ? error.message : "send_failed", 502);
  }
}

export const maxDuration = 30;
