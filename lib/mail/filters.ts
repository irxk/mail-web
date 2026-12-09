import type { EmailFolder, FilterRule } from "@/lib/types";

export interface FilterContext {
  from: string;
  subject: string;
  text: string;
  plusTag: string | null;
}

export interface FilterOutcome {
  matchedRules: string[];
  folder: EmailFolder | null;
  star: boolean;
  markRead: boolean;
  markSpam: boolean;
}

function domainOf(address: string): string {
  return address.split("@").pop()?.toLowerCase() ?? "";
}

function conditionMatches(rule: FilterRule, context: FilterContext): boolean | null {
  const results: boolean[] = [];
  const { conditions } = rule;

  if (conditions.fromDomain?.trim()) {
    const target = conditions.fromDomain.trim().toLowerCase().replace(/^@/, "");
    const domain = domainOf(context.from);
    results.push(domain === target || domain.endsWith(`.${target}`));
  }
  if (conditions.subjectKeyword?.trim()) {
    results.push(
      context.subject.toLowerCase().includes(conditions.subjectKeyword.trim().toLowerCase()),
    );
  }
  if (conditions.bodyKeyword?.trim()) {
    results.push(context.text.toLowerCase().includes(conditions.bodyKeyword.trim().toLowerCase()));
  }
  if (conditions.toTag?.trim()) {
    results.push((context.plusTag ?? "").toLowerCase() === conditions.toTag.trim().toLowerCase());
  }

  if (results.length === 0) return null;
  return rule.match === "any" ? results.some(Boolean) : results.every(Boolean);
}

/**
 * Rules run in priority order. A later `move` wins, and any matching
 * `mark_spam` makes the message spam regardless of destination.
 */
export function evaluateFilters(rules: FilterRule[], context: FilterContext): FilterOutcome {
  const outcome: FilterOutcome = {
    matchedRules: [],
    folder: null,
    star: false,
    markRead: false,
    markSpam: false,
  };

  const sorted = [...rules]
    .filter((rule) => rule.enabled)
    .sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));

  for (const rule of sorted) {
    const matched = conditionMatches(rule, context);
    if (!matched) continue;
    outcome.matchedRules.push(rule.id);
    for (const action of rule.actions) {
      switch (action.type) {
        case "move":
          if (action.folder) outcome.folder = action.folder;
          break;
        case "star":
          outcome.star = true;
          break;
        case "mark_read":
          outcome.markRead = true;
          break;
        case "mark_spam":
          outcome.markSpam = true;
          break;
      }
    }
  }

  return outcome;
}
