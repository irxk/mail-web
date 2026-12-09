import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { readAttachment } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ emailId: string; attachmentId: string }>;
}

function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "'");
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function safeContentType(type: string): string {
  const lower = type.toLowerCase();
  if (
    lower.includes("html") ||
    lower.includes("svg") ||
    lower.includes("xml") ||
    lower.includes("javascript")
  ) {
    return "application/octet-stream";
  }
  return type || "application/octet-stream";
}

export async function GET(request: Request, context: RouteContext) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const { emailId, attachmentId } = await context.params;
  const repo = getRepository();
  const email = await repo.getEmail(emailId);
  if (!email) return apiError("not_found", 404);

  const attachment = email.attachments.find((entry) => entry.id === attachmentId);
  if (!attachment || !attachment.storagePath) return apiError("attachment_unavailable", 404);

  const result = await readAttachment(attachment.storagePath);
  if (!result) return apiError("attachment_unavailable", 404);

  if (result.kind === "url") {
    return NextResponse.redirect(result.url, { status: 302 });
  }

  return new NextResponse(new Uint8Array(result.data), {
    status: 200,
    headers: {
      "content-type": safeContentType(attachment.contentType || result.contentType),
      "content-length": String(result.data.byteLength),
      "content-disposition": contentDisposition(attachment.filename),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox; default-src 'none'",
    },
  });
}

export const preferredRegion = "nrt1";
