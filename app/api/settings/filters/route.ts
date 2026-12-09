import { recordAuditForRequest } from "@/lib/audit";
import { apiError, apiOk, parseBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/guard";
import { getRepository } from "@/lib/db";
import { filterRuleInputSchema } from "@/lib/settings/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const rules = await getRepository().listFilterRules();
  return apiOk({ rules });
}

export async function POST(request: Request) {
  const guard = await requireApiUser(request);
  if (!guard.ok) return guard.response;
  const { user } = guard;

  const parsed = await parseBody(request, filterRuleInputSchema);
  if (!parsed.ok) return parsed.response;

  const rule = await getRepository().createFilterRule(parsed.data);
  await recordAuditForRequest(user, request, "filter.update", {
    action: "create",
    ruleId: rule.id,
    name: rule.name,
  });
  return apiOk({ rule }, 201);
}

export const preferredRegion = "nrt1";
