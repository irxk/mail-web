import JSZip from "jszip";
import { NextResponse } from "next/server";
import { recordAuditForRequest } from "@/lib/audit";
import { apiError, parseBody } from "@/lib/api";
import { getMailbox } from "@/config/mailboxes";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { buildEml, emlFilename, exportFilename } from "@/lib/export";
import { rateLimit } from "@/lib/rate-limit";
import { exportQuerySchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function parseDateBoundary(value: string | undefined, endOfDay: boolean): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+09:00`).toISOString();
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  if (!rateLimit(`export:${user.email}`, 5, 60_000).ok) return apiError("rate_limited", 429);

  const parsed = await parseBody(request, exportQuerySchema);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;

  if (input.scope === "mailbox") {
    if (!input.mailbox || !getMailbox(input.mailbox)) return apiError("unknown_mailbox", 422);
  }

  const repo = getRepository();
  const emails = await repo.exportEmails({
    mailbox: input.scope === "mailbox" ? input.mailbox : null,
    from: parseDateBoundary(input.from, false) ?? null,
    to: parseDateBoundary(input.to, true) ?? null,
    limit: 5000,
  });

  await recordAuditForRequest(user, request, "export.run", {
    format: input.format,
    scope: input.scope,
    mailbox: input.mailbox ?? null,
    from: input.from ?? null,
    to: input.to ?? null,
    count: emails.length,
  });

  if (input.format === "json") {
    const payload = {
      generatedAt: new Date().toISOString(),
      generator: "Sena Mail",
      domain: "senaf.me",
      scope: input.scope,
      mailbox: input.mailbox ?? null,
      from: input.from ?? null,
      to: input.to ?? null,
      count: emails.length,
      emails,
    };
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFilename("json")}"`,
        "cache-control": "no-store",
      },
    });
  }

  const zip = new JSZip();
  for (const email of emails) {
    zip.file(emlFilename(email), buildEml(email));
  }
  if (emails.length === 0) {
    zip.file(
      "README.txt",
      "Sena Mail: no messages matched this export range.\r\n",
    );
  }
  const data = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${exportFilename("eml")}"`,
      "cache-control": "no-store",
    },
  });
}

export const preferredRegion = "nrt1";
