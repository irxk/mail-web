import { getRepository } from "@/lib/db";
import type { AiSettings, AiUsage } from "@/lib/types";
import { isAiConfigured } from "@/lib/ai/model";

export type AiCallKind = "interactive" | "background";

export type ReserveResult =
  | { ok: true; usage: AiUsage }
  | { ok: false; reason: "not_configured" | "disabled" | "quota" };

const USAGE_KEY = "ai.usage";

/** Google's free quota resets at midnight Pacific time. */
export function aiDayKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function emptyUsage(): AiUsage {
  return {
    day: aiDayKey(),
    interactive: 0,
    background: 0,
    tokensIn: 0,
    tokensOut: 0,
    quotaExceededAt: null,
  };
}

export async function loadAiUsage(): Promise<AiUsage> {
  try {
    const stored = await getRepository().listSettings();
    const raw = stored[USAGE_KEY];
    if (raw && typeof raw === "object") {
      const value = raw as Partial<AiUsage>;
      if (value.day === aiDayKey()) {
        return {
          day: value.day,
          interactive: Number(value.interactive) || 0,
          background: Number(value.background) || 0,
          tokensIn: Number(value.tokensIn) || 0,
          tokensOut: Number(value.tokensOut) || 0,
          quotaExceededAt:
            typeof value.quotaExceededAt === "string" ? value.quotaExceededAt : null,
        };
      }
    }
  } catch {
    // Usage tracking must never block the assistant.
  }
  return emptyUsage();
}

async function saveUsage(usage: AiUsage): Promise<void> {
  try {
    await getRepository().setSetting(USAGE_KEY, usage);
  } catch {
    // Ignore.
  }
}

/**
 * Reserves one request before the provider call so a burst can never exceed
 * the free daily allowance. Failed calls still count; that is intentional.
 */
export async function reserveAiCall(
  settings: Pick<AiSettings, "enabled" | "dailyLimit" | "backgroundDailyLimit">,
  kind: AiCallKind,
): Promise<ReserveResult> {
  if (!isAiConfigured()) return { ok: false, reason: "not_configured" };
  if (!settings.enabled) return { ok: false, reason: "disabled" };

  const usage = await loadAiUsage();
  if (usage.quotaExceededAt) {
    const age = Date.now() - new Date(usage.quotaExceededAt).getTime();
    if (age < 30 * 60 * 1000) return { ok: false, reason: "quota" };
    usage.quotaExceededAt = null;
  }

  const limit = kind === "background" ? settings.backgroundDailyLimit : settings.dailyLimit;
  const used = kind === "background" ? usage.background : usage.interactive;
  if (limit <= 0 || used >= limit) return { ok: false, reason: "quota" };

  if (kind === "background") usage.background += 1;
  else usage.interactive += 1;
  await saveUsage(usage);
  return { ok: true, usage };
}

export async function recordAiTokens(
  kind: AiCallKind,
  tokens: { input?: number; output?: number },
): Promise<void> {
  if (!tokens.input && !tokens.output) return;
  const usage = await loadAiUsage();
  usage.tokensIn += tokens.input ?? 0;
  usage.tokensOut += tokens.output ?? 0;
  void kind;
  await saveUsage(usage);
}

/** Extra model calls made by a multi-step tool loop. */
export async function addAiUsage(kind: AiCallKind, amount = 1): Promise<void> {
  if (amount <= 0) return;
  const usage = await loadAiUsage();
  if (kind === "background") usage.background += amount;
  else usage.interactive += amount;
  await saveUsage(usage);
}

export async function markAiQuotaExceeded(): Promise<void> {
  const usage = await loadAiUsage();
  usage.quotaExceededAt = new Date().toISOString();
  await saveUsage(usage);
}
