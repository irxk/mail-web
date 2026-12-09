import {
  MAILBOXES,
  NOREPLY_MAILBOX,
  type MailboxConfig,
  type MailboxMode,
} from "@/config/mailboxes";
import type {
  AiSettings,
  AppSettings,
  LifecycleSettings,
  MailboxSettings,
  RoutingSettings,
  SpamSettings,
  UiSettings,
} from "@/lib/types";

export const DEFAULT_NOREPLY_FOOTER =
  "※このメールアドレスは送信専用のため、返信いただいてもお答えできません。";

export function createMailboxSettings(config: MailboxConfig): MailboxSettings {
  return {
    address: config.address,
    displayName: config.displayName,
    mode: config.defaultMode,
    signature: config.defaultSignature,
    replyTo: config.defaultReplyTo ?? null,
    autoreply: {
      enabled: false,
      subject: `【自動返信】${config.displayName} へのお問い合わせ`,
      body:
        `このメールは ${config.address} の自動返信です。\n` +
        `内容を確認のうえ、順次ご返信いたします。\n\n` +
        `—\n${config.displayName}`,
      cooldownHours: 24,
    },
    noreplyInbound: "trash",
  };
}

export const DEFAULT_MAILBOX_SETTINGS: MailboxSettings[] = MAILBOXES.map(createMailboxSettings).sort(
  (a, b) => mailboxOrder(a.address) - mailboxOrder(b.address),
);

function mailboxOrder(address: string): number {
  return MAILBOXES.find((m) => m.address === address)?.order ?? 999;
}

export const DEFAULT_SPAM_SETTINGS: SpamSettings = {
  enabled: true,
  threshold: 55,
  spfFailScore: 15,
  dkimFailScore: 20,
  dmarcFailScore: 25,
  keywords: [
    { value: "当選", score: 12 },
    { value: "無料プレゼント", score: 12 },
    { value: "至急", score: 8 },
    { value: "アカウント停止", score: 15 },
    { value: "verify your account", score: 15 },
    { value: "urgent payment", score: 15 },
    { value: "暗証番号", score: 12 },
    { value: "未払い", score: 10 },
  ],
  suspiciousTlds: ["xyz", "top", "click", "loan", "work", "gq", "tk", "cf", "buzz"],
  allowlist: [],
  blocklist: [],
};

export const DEFAULT_LIFECYCLE_SETTINGS: LifecycleSettings = {
  noreplyRetentionHours: 72,
  noreplyAction: "trash",
  inboxRetentionDays: null,
  sentRetentionDays: null,
  spamRetentionDays: 90,
  trashRetentionDays: 30,
};

export const DEFAULT_UI_SETTINGS: UiSettings = {
  sendDelaySeconds: 3,
  confirmExternal: true,
  noreplyFooter: DEFAULT_NOREPLY_FOOTER,
  pageSize: 25,
  density: "comfortable",
  shortcutsEnabled: true,
};

export const DEFAULT_ROUTING_SETTINGS: RoutingSettings = {
  plusTagEnabled: true,
  showPlusTag: true,
  catchAll: { mode: "reject", target: null },
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: true,
  autoClassify: true,
  autoDraftReplies: false,
  learnStyle: true,
  includeBodies: true,
  language: "ja",
  dailyLimit: 150,
  backgroundDailyLimit: 200,
  model: "gemini-2.5-flash",
};

export const DEFAULT_SETTINGS: AppSettings = {
  mailboxes: DEFAULT_MAILBOX_SETTINGS,
  spam: DEFAULT_SPAM_SETTINGS,
  lifecycle: DEFAULT_LIFECYCLE_SETTINGS,
  ui: DEFAULT_UI_SETTINGS,
  routing: DEFAULT_ROUTING_SETTINGS,
  ai: DEFAULT_AI_SETTINGS,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deep merge where arrays and primitives from `override` replace defaults. */
export function deepMerge<T>(base: T, override: unknown): T {
  if (override === undefined || override === null) return base;
  if (!isPlainObject(base) || !isPlainObject(override)) return override as T;
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    result[key] = key in base ? deepMerge((base as Record<string, unknown>)[key], value) : value;
  }
  return result as T;
}

/**
 * Mailboxes are merged by address so newly added entries in
 * `config/mailboxes.ts` show up immediately, even with old DB rows.
 */
export function mergeMailboxSettings(stored: unknown): MailboxSettings[] {
  const list = Array.isArray(stored) ? stored : [];
  const merged = MAILBOXES.map((config) => {
    const override = list.find(
      (entry) =>
        isPlainObject(entry) &&
        typeof entry.address === "string" &&
        entry.address.toLowerCase() === config.address,
    );
    return deepMerge(createMailboxSettings(config), override);
  });
  return merged.sort(
    (a, b) =>
      MAILBOXES.findIndex((m) => m.address === a.address) -
      MAILBOXES.findIndex((m) => m.address === b.address),
  );
}

export interface StoredSettings {
  mailboxes?: unknown;
  spam?: unknown;
  lifecycle?: unknown;
  ui?: unknown;
  routing?: unknown;
  ai?: unknown;
}

/** Layer DB-stored values over config defaults. */
export function resolveSettings(stored: StoredSettings | null | undefined): AppSettings {
  return {
    mailboxes: mergeMailboxSettings(stored?.mailboxes),
    spam: deepMerge(DEFAULT_SPAM_SETTINGS, stored?.spam),
    lifecycle: deepMerge(DEFAULT_LIFECYCLE_SETTINGS, stored?.lifecycle),
    ui: deepMerge(DEFAULT_UI_SETTINGS, stored?.ui),
    routing: deepMerge(DEFAULT_ROUTING_SETTINGS, stored?.routing),
    ai: deepMerge(DEFAULT_AI_SETTINGS, stored?.ai),
  };
}

export function getMailboxSettings(
  settings: AppSettings,
  address: string,
): MailboxSettings | null {
  const normalized = address.trim().toLowerCase();
  return settings.mailboxes.find((m) => m.address === normalized) ?? null;
}

/** Safe mode lookup with config fallback. */
export function effectiveMode(settings: AppSettings, address: string): MailboxMode {
  return getMailboxSettings(settings, address)?.mode ?? "receive_only";
}

export function isNoreplyAddress(address: string): boolean {
  return address.trim().toLowerCase() === NOREPLY_MAILBOX.address;
}
