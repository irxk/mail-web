import { NextResponse } from "next/server";
import { isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { getAllowedEmails } from "@/lib/auth/allowlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public liveness probe. Never returns secrets. */
export async function GET() {
  const demo = isDemoMode();
  const configured = isDatabaseConfigured();
  const ready = demo || configured;

  return NextResponse.json(
    {
      ok: ready,
      app: "sena-mail",
      mode: demo ? "demo" : configured ? "supabase" : "unconfigured",
      databaseConfigured: configured,
      allowlistConfigured: getAllowedEmails().length > 0,
      time: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: { "cache-control": "no-store" },
    },
  );
}
