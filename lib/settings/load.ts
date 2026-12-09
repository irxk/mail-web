import { MAILBOXES } from "@/config/mailboxes";
import { getRepository } from "@/lib/db";
import { resolveSettings, type StoredSettings } from "@/lib/settings/defaults";
import {
  aiSettingsSchema,
  lifecycleSettingsSchema,
  mailboxSettingsListSchema,
  routingSettingsSchema,
  spamSettingsSchema,
  uiSettingsSchema,
} from "@/lib/settings/schema";
import type { AppSettings, MailboxSettings } from "@/lib/types";
import { z } from "zod";

export type SettingsSection = keyof AppSettings;

/**
 * Settings are read by the layout AND the page on every navigation. A short
 * in-process cache (plus request-level dedupe) removes a Supabase round-trip
 * without making edits feel stale: saving clears it immediately.
 */
const SETTINGS_TTL_MS = 10_000;
let settingsCache: { at: number; value: StoredSettings } | null = null;
let settingsInflight: Promise<StoredSettings> | null = null;

export function clearSettingsCache(): void {
  settingsCache = null;
  settingsInflight = null;
}

export async function loadStoredSettings(): Promise<StoredSettings> {
  const now = Date.now();
  if (settingsCache && now - settingsCache.at < SETTINGS_TTL_MS) {
    return settingsCache.value;
  }
  if (settingsInflight) return settingsInflight;

  settingsInflight = getRepository()
    .listSettings()
    .then((stored) => {
      settingsCache = { at: Date.now(), value: stored as StoredSettings };
      return stored as StoredSettings;
    })
    .finally(() => {
      settingsInflight = null;
    });

  return settingsInflight;
}

export async function loadAppSettings(): Promise<AppSettings> {
  return resolveSettings(await loadStoredSettings());
}

function normalizeMailboxes(list: MailboxSettings[]): MailboxSettings[] {
  const known = new Set(MAILBOXES.map((mailbox) => mailbox.address));
  const seen = new Set<string>();
  const result: MailboxSettings[] = [];

  for (const entry of list) {
    const address = entry.address.trim().toLowerCase();
    if (!known.has(address) || seen.has(address)) continue;
    seen.add(address);
    const config = MAILBOXES.find((mailbox) => mailbox.address === address)!;
    const mode = config.isNoreply ? "send_only" : entry.mode;
    result.push({
      ...entry,
      address,
      mode,
      replyTo: entry.replyTo?.trim() ? entry.replyTo.trim().toLowerCase() : null,
    });
  }

  // Keep every configured mailbox present, even if a client omitted one.
  for (const config of MAILBOXES) {
    if (seen.has(config.address)) continue;
    const fallback = resolveSettings({}).mailboxes.find((m) => m.address === config.address);
    if (fallback) result.push(fallback);
  }

  return result.sort(
    (a, b) =>
      MAILBOXES.findIndex((mailbox) => mailbox.address === a.address) -
      MAILBOXES.findIndex((mailbox) => mailbox.address === b.address),
  );
}

export function validateSection(section: SettingsSection, value: unknown): AppSettings[SettingsSection] {
  switch (section) {
    case "mailboxes": {
      const parsed = mailboxSettingsListSchema.parse(value);
      const normalized = normalizeMailboxes(parsed);
      const known = new Set(MAILBOXES.map((mailbox) => mailbox.address));
      if (!normalized.every((entry) => known.has(entry.address))) {
        throw new Error("Unknown mailbox address");
      }
      return normalized;
    }
    case "spam":
      return spamSettingsSchema.parse(value);
    case "lifecycle":
      return lifecycleSettingsSchema.parse(value);
    case "ui":
      return uiSettingsSchema.parse(value);
    case "routing": {
      const parsed = routingSettingsSchema.parse(value);
      if (parsed.catchAll.mode === "aggregate") {
        const target = parsed.catchAll.target?.toLowerCase() ?? "";
        if (!MAILBOXES.some((mailbox) => mailbox.address === target)) {
          throw new Error("Catch-all aggregate target must be a configured mailbox");
        }
        parsed.catchAll.target = target;
      } else {
        parsed.catchAll.target = null;
      }
      return parsed;
    }
    case "ai":
      return aiSettingsSchema.parse(value);
    default: {
      const never: never = section;
      throw new Error(`Unknown settings section: ${String(never)}`);
    }
  }
}

export async function saveSettingsSection(section: SettingsSection, value: unknown): Promise<void> {
  const parsed = validateSection(section, value);
  await getRepository().setSetting(section, parsed);
  clearSettingsCache();
}

export function zodErrorMessage(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues
      .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
      .join(", ");
  }
  return error instanceof Error ? error.message : "Invalid settings";
}
