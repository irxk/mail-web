import { ingestInboundEmail } from "@/lib/mail/inbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ ok: true, hasIngest: typeof ingestInboundEmail === "function" });
}
