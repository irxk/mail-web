/**
 * ─────────────────────────────────────────────────────────────
 *  Sena Mail — mailbox source of truth
 * ─────────────────────────────────────────────────────────────
 *  Add / remove / rename a mailbox here and the whole app follows:
 *  sidebar filters, sender select, routing, signatures, settings UI.
 *
 *  Runtime-editable values (display name, signature, mode, autoreply…)
 *  live in the database and are layered on top of these defaults.
 *  See `lib/settings/defaults.ts`.
 */

export const MAIL_DOMAIN = "senaf.me";
export const APP_NAME = "Sena Mail";
export const APP_URL = "https://mail.senaf.me";

export type MailboxRole = "support" | "general" | "hello" | "noreply";

/** send_receive = 送受信 / receive_only = 受信専用 / send_only = 送信専用 */
export type MailboxMode = "send_receive" | "receive_only" | "send_only";

export interface MailboxConfig {
  /** Full address, lowercase. This is the canonical identifier. */
  address: string;
  /** Local part (used by the Email Worker / routing). */
  local: string;
  /** Short label shown in the UI. */
  label: string;
  /** Default display name used in the From header. */
  displayName: string;
  role: MailboxRole;
  /** Human readable purpose, shown in settings. */
  purpose: string;
  /** Default send/receive capability. Overridable per mailbox in settings. */
  defaultMode: MailboxMode;
  /** Default signature prepended at send time (editable in settings). */
  defaultSignature: string;
  /** Optional Reply-To default. */
  defaultReplyTo?: string;
  /** Whether this is the dedicated no-reply identity. */
  isNoreply: boolean;
  /** Sort order in every list. */
  order: number;
  /** +tag addressing enabled by default for this mailbox. */
  supportsPlusTags: boolean;
}

const SIGNATURE_FOOTER = "Sena / senaf.me";

export const MAILBOXES: readonly MailboxConfig[] = [
  {
    address: `help@${MAIL_DOMAIN}`,
    local: "help",
    label: "help",
    displayName: "Sena Help",
    role: "support",
    purpose: "サポート・お問い合わせ対応",
    defaultMode: "send_receive",
    defaultSignature: `お問い合わせいただきありがとうございます。\n\n—\nSena Help\nhelp@${MAIL_DOMAIN}\n${SIGNATURE_FOOTER}`,
    isNoreply: false,
    order: 10,
    supportsPlusTags: true,
  },
  {
    address: `info@${MAIL_DOMAIN}`,
    local: "info",
    label: "info",
    displayName: "Sena Info",
    role: "general",
    purpose: "一般連絡・重要なお知らせ",
    defaultMode: "send_receive",
    defaultSignature: `ご連絡ありがとうございます。\n\n—\nSena Info\ninfo@${MAIL_DOMAIN}\n${SIGNATURE_FOOTER}`,
    isNoreply: false,
    order: 20,
    supportsPlusTags: true,
  },
  {
    address: `hello@${MAIL_DOMAIN}`,
    local: "hello",
    label: "hello",
    displayName: "Sena",
    role: "hello",
    purpose: "カジュアルな窓口・ご挨拶",
    defaultMode: "send_receive",
    defaultSignature: `お便りありがとうございます。\n\n—\nSena\nhello@${MAIL_DOMAIN}\n${SIGNATURE_FOOTER}`,
    isNoreply: false,
    order: 30,
    supportsPlusTags: true,
  },
  {
    address: `noreply@${MAIL_DOMAIN}`,
    local: "noreply",
    label: "noreply",
    displayName: "Sena",
    role: "noreply",
    purpose: "送信専用の通知・クローズ連絡",
    defaultMode: "send_only",
    defaultSignature: `—\nSena\n${SIGNATURE_FOOTER}`,
    isNoreply: true,
    order: 40,
    supportsPlusTags: false,
  },
] as const;

/** The mailbox used by the “返信不要としてクローズ” flow. */
export const NOREPLY_MAILBOX =
  MAILBOXES.find((m) => m.isNoreply) ?? MAILBOXES[MAILBOXES.length - 1];

/** Address used as the fallback recipient for catch-all aggregation. */
export const DEFAULT_AGGREGATE_MAILBOX = MAILBOXES[0].address;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function getMailbox(address: string | null | undefined): MailboxConfig | null {
  if (!address) return null;
  const normalized = normalizeEmail(address);
  return MAILBOXES.find((m) => m.address === normalized) ?? null;
}

export function getMailboxByRole(role: MailboxRole): MailboxConfig | null {
  return MAILBOXES.find((m) => m.role === role) ?? null;
}

export function isRegisteredAddress(address: string | null | undefined): boolean {
  return getMailbox(address) !== null;
}

export function modeCanSend(mode: MailboxMode): boolean {
  return mode === "send_receive" || mode === "send_only";
}

export function modeCanReceive(mode: MailboxMode): boolean {
  return mode === "send_receive" || mode === "receive_only";
}

export function modeLabel(mode: MailboxMode): string {
  switch (mode) {
    case "send_receive":
      return "送受信可能";
    case "receive_only":
      return "受信専用";
    case "send_only":
      return "送信専用";
  }
}

/**
 * Resolve `info+amazon@senaf.me` → `{ mailbox: info, tag: "amazon" }`.
 * Unknown local parts return `mailbox: null` so catch-all policy applies.
 * Tag casing is preserved for display but normalized for matching.
 */
export function resolveLocalAddress(raw: string): {
  mailbox: MailboxConfig | null;
  tag: string | null;
  local: string;
} {
  const normalized = normalizeEmail(raw).replace(/^.*<|>.*$/g, "").trim();
  const at = normalized.lastIndexOf("@");
  const localRaw = at === -1 ? normalized : normalized.slice(0, at);
  const [local, ...tagParts] = localRaw.split("+");
  const tag = tagParts.length ? tagParts.join("+") : null;
  const mailbox = MAILBOXES.find((m) => m.local === local) ?? null;
  return { mailbox, tag, local };
}

/** Addresses that can be chosen as From. */
export function sendableMailboxes(): readonly MailboxConfig[] {
  return MAILBOXES.filter((m) => modeCanSend(m.defaultMode));
}

/** Split `a@x, B <b@y>` into normalized address objects. */
export function parseAddressList(input: string): { address: string; name?: string }[] {
  return input
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*?)<([^>]+)>$/);
      if (match) {
        const name = match[1].trim().replace(/^["']|["']$/g, "");
        return { address: normalizeEmail(match[2]), ...(name ? { name } : {}) };
      }
      return { address: normalizeEmail(part) };
    })
    .filter((entry) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(entry.address));
}

export function formatAddress(entry: { address: string; name?: string } | null | undefined): string {
  if (!entry) return "";
  return entry.name ? `${entry.name} <${entry.address}>` : entry.address;
}
