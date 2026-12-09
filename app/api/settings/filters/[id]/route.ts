import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { filterRulePatchSchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const { id } = await context.params;
  const parsed = await parseBody(request, filterRulePatchSchema);
  if (!parsed.ok) return parsed.response;

  const rule = await getRepository().updateFilterRule(id, parsed.data);
  if (!rule) return apiError("not_found", 404);

  await recordAuditForRequest(user, request, "filter.update", {
    action: "update",
    ruleId: rule.id,
    name: rule.name,
  });
  return apiOk({ rule });
}

export async function DELETE(request: Request, context: RouteContext) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const { id } = await context.params;
  const repo = getRepository();
  const existing = (await repo.listFilterRules()).find((rule) => rule.id === id);
  if (!existing) return apiError("not_found", 404);

  await repo.deleteFilterRule(id);
  await recordAuditForRequest(user, request, "filter.update", {
    action: "delete",
    ruleId: id,
    name: existing.name,
  });
  return apiOk({ deleted: true });
}

export const preferredRegion = "nrt1";
