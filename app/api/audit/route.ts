import { apiOk } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100)));
  const type = url.searchParams.get("type") ?? undefined;
  const entries = await getRepository().listAudit(limit, type || undefined);
  return apiOk({ entries });
}

export const preferredRegion = "nrt1";
