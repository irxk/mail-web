import { sanitizeInboundHtml } from "@/lib/mail/sanitize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true, html: sanitizeInboundHtml("<p>hello</p>", "hello") });
}
