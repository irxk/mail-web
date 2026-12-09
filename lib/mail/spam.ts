import type { AuthResults, SpamSettings } from "@/lib/types";

const AUTH_VALUES: AuthResults["spf"][] = [
  "pass",
  "fail",
  "neutral",
  "none",
  "softfail",
  "temperror",
  "permerror",
  "policy",
];

function pick(value: string | undefined, fallback: AuthResults["spf"]): AuthResults["spf"] {
  if (!value) return fallback;
  const normalized = value.toLowerCase().trim() as AuthResults["spf"];
  return AUTH_VALUES.includes(normalized) ? normalized : fallback;
}

/** Extract SPF / DKIM / DMARC from an Authentication-Results header. */
export function parseAuthenticationResults(header: string | undefined): AuthResults {
  const result: AuthResults = { spf: "none", dkim: "none", dmarc: "none" };
  if (!header) return result;

  const spfMatches = [...header.matchAll(/\bspf\s*=\s*([a-z]+)/gi)].map((m) => m[1]);
  const dkimMatches = [...header.matchAll(/\bdkim\s*=\s*([a-z]+)/gi)].map((m) => m[1]);
  const dmarcMatches = [...header.matchAll(/\bdmarc\s*=\s*([a-z]+)/gi)].map((m) => m[1]);

  if (spfMatches.length) result.spf = pick(spfMatches[0], "none");
  if (dmarcMatches.length) result.dmarc = pick(dmarcMatches[0], "none");
  if (dkimMatches.length) {
    result.dkim = dkimMatches.some((value) => value.toLowerCase() === "pass")
      ? "pass"
      : pick(dkimMatches[0], "none");
  }
  return result;
}

function normalizeRule(rule: string): string {
  return rule.trim().toLowerCase().replace(/^\*\./, "").replace(/^@/, "@");
}

/**
 * Matches: exact address (a@b.com), domain (b.com), domain suffix (@b.com),
 * or wildcard (*@b.com). Entries without "@" also match subdomains.
 */
export function matchesSenderRule(senderAddress: string, rule: string): boolean {
  const sender = senderAddress.trim().toLowerCase();
  if (!sender.includes("@")) return false;
  const senderDomain = sender.split("@").pop() ?? "";
  const normalized = normalizeRule(rule);
  if (!normalized) return false;

  if (normalized.startsWith("*@")) {
    return senderDomain === normalized.slice(2);
  }
  if (normalized.startsWith("@")) {
    const domain = normalized.slice(1);
    return senderDomain === domain || senderDomain.endsWith(`.${domain}`);
  }
  if (normalized.includes("@")) {
    return sender === normalized;
  }
  return senderDomain === normalized || senderDomain.endsWith(`.${normalized}`);
}

export function isAllowlisted(sender: string, settings: SpamSettings): boolean {
  return settings.allowlist.some((rule) => matchesSenderRule(sender, rule));
}

export function isBlocked(sender: string, settings: SpamSettings): boolean {
  return settings.blocklist.some((rule) => matchesSenderRule(sender, rule));
}

export interface SpamEvaluation {
  score: number;
  reasons: string[];
  isSpam: boolean;
  allowlisted: boolean;
  blocked: boolean;
}

export interface SpamInput {
  from: string;
  subject: string;
  text: string;
  html?: string;
  auth?: AuthResults | null;
  settings: SpamSettings;
}

/**
 * Deterministic, explainable scoring. Every point is shown in the UI so
 * false positives can be tuned from `/settings → 迷惑メール`.
 */
export function evaluateSpam(input: SpamInput): SpamEvaluation {
  const { settings } = input;
  if (!settings.enabled) {
    return { score: 0, reasons: [], isSpam: false, allowlisted: false, blocked: false };
  }

  const blocked = isBlocked(input.from, settings);
  const allowlisted = isAllowlisted(input.from, settings);

  if (allowlisted) {
    return { score: 0, reasons: ["許可リストに登録済み"], isSpam: false, allowlisted, blocked };
  }
  if (blocked) {
    return {
      score: 100,
      reasons: ["ブロックリストに一致"],
      isSpam: true,
      allowlisted,
      blocked,
    };
  }

  let score = 0;
  const reasons: string[] = [];

  const auth = input.auth;
  if (auth?.spf === "fail" || auth?.spf === "softfail" || auth?.spf === "permerror") {
    score += settings.spfFailScore;
    reasons.push(`SPF 認証失敗 (+${settings.spfFailScore})`);
  }
  if (auth?.dkim === "fail" || auth?.dkim === "permerror") {
    score += settings.dkimFailScore;
    reasons.push(`DKIM 認証失敗 (+${settings.dkimFailScore})`);
  }
  if (auth?.dmarc === "fail" || auth?.dmarc === "permerror") {
    score += settings.dmarcFailScore;
    reasons.push(`DMARC 認証失敗 (+${settings.dmarcFailScore})`);
  }

  const domain = input.from.split("@").pop()?.toLowerCase() ?? "";
  const tld = domain.split(".").pop() ?? "";
  if (domain && settings.suspiciousTlds.map((value) => value.toLowerCase()).includes(tld)) {
    score += 15;
    reasons.push(`怪しいTLD .${tld} (+15)`);
  }

  const haystack = `${input.subject}\n${input.text}`.toLowerCase();
  for (const keyword of settings.keywords) {
    const value = keyword.value.trim().toLowerCase();
    if (!value) continue;
    if (haystack.includes(value)) {
      score += keyword.score;
      reasons.push(`禁止キーワード「${keyword.value}」 (+${keyword.score})`);
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const isSpam = score >= settings.threshold;
  if (isSpam) reasons.push(`スコア ${score} ≥ 閾値 ${settings.threshold}`);
  return { score, reasons, isSpam, allowlisted, blocked };
}
