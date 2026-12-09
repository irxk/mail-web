import { NextResponse } from "next/server";
import { isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { getAllowedEmails, isAuthConfigured } from "@/lib/auth/allowlist";
import { isAiConfigured } from "@/lib/ai/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public liveness probe. Never returns secrets. */
export async function GET() {
  const demo = isDemoMode();
  const databaseConfigured = isDatabaseConfigured();
  const authConfigured = isAuthConfigured();
  const ready = demo || (databaseConfigured && authConfigured);

  return NextResponse.json(
    {
      ok: ready,
      app: "sena-mail",
      mode: demo ? "demo" : databaseConfigured ? "supabase" : "unconfigured",
      databaseConfigured,
      authConfigured,
      aiConfigured: isAiConfigured(),
      allowlistConfigured: getAllowedEmails().length > 0,
      time: new Date().toISOString(),
    },
    {
      status: ready ? 200 : 503,
      headers: { "cache-control": "no-store" },
    },
  );
}

