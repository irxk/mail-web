import type { MailboxMode } from "@/config/mailboxes";

export type FolderView = "inbox" | "starred" | "sent" | "drafts" | "spam" | "trash";
export type EmailFolder = "inbox" | "sent" | "drafts" | "spam" | "trash";
export type EmailDirection = "inbound" | "outbound";
export type EmailStatus = "received" | "queued" | "sent" | "failed";
export type NoreplyInboundMode = "trash" | "autoreply" | "keep";

export interface MailAddress {
  address: string;
  name?: string;
}

export type AuthResultValue =
  | "pass"
  | "fail"
  | "neutral"
  | "none"
  | "softfail"
  | "temperror"
  | "permerror"
  | "policy";

export interface AuthResults {
  spf: AuthResultValue;
  dkim: AuthResultValue;
  dmarc: AuthResultValue;
}

export interface AttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  /** Storage key inside the configured bucket (or demo memory store). */
  storagePath: string;
  /** True when the incoming worker had to omit the payload because of size limits. */
  truncated?: boolean;
}

export interface EmailRecord {
  id: string;
  threadId: string;
  mailbox: string;
  folder: EmailFolder;
  direction: EmailDirection;
  status: EmailStatus;

  from: MailAddress;
  to: MailAddress[];
  cc: MailAddress[];
  bcc: MailAddress[];
  replyTo?: string | null;

  subject: string;
  snippet: string;
  textBody: string;
  htmlBody: string;

  isRead: boolean;
  isStarred: boolean;
  isDraft: boolean;

  spamScore: number;
  spamReasons: string[];
  authResults?: AuthResults | null;

  tags: string[];
  plusTag: string | null;
  attachments: AttachmentMeta[];

  messageId: string | null;
  inReplyTo: string | null;
  references: string[];

  receivedAt: string;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
  trashedAt: string | null;
  /** ISO timestamp for scheduled permanent deletion. */
  deleteAfter: string | null;

  rawHeaders?: Record<string, string> | null;
  resendId?: string | null;
  error?: string | null;
}

export type EmailSummary = Omit<
  EmailRecord,
  | "textBody"
  | "htmlBody"
  | "rawHeaders"
  | "attachments"
  | "bcc"
  | "references"
  | "authResults"
> & {
  hasAttachments: boolean;
  attachmentCount: number;
};

export interface MailCounts {
  inbox: number;
  inboxByMailbox: Record<string, number>;
  starred: number;
  sent: number;
  drafts: number;
  spam: number;
  trash: number;
}

export interface EmailListQuery {
  folder: FolderView;
  mailbox?: string | null;
  q?: string | null;
  page: number;
  pageSize: number;
}

export interface EmailListResult {
  items: EmailSummary[];
  total: number;
}

export interface CleanupQuery {
  before: string;
  mailbox?: string | null;
  folders: EmailFolder[];
  /** Trash retention is measured from trashed_at, not received_at. */
  byTrashedAt?: boolean;
}

export interface CleanupCandidate {
  id: string;
  mailbox: string;
  folder: EmailFolder;
  subject: string;
  receivedAt: string;
}

/* ── Settings ─────────────────────────────────────────────── */

export interface AutoreplySettings {
  enabled: boolean;
  subject: string;
  body: string;
  /** Minimum hours between automatic replies to the same sender. */
  cooldownHours: number;
}

export interface MailboxSettings {
  address: string;
  displayName: string;
  mode: MailboxMode;
  signature: string;
  replyTo?: string | null;
  autoreply: AutoreplySettings;
  noreplyInbound: NoreplyInboundMode;
}

export interface SpamKeywordRule {
  value: string;
  score: number;
}

export interface SpamSettings {
  enabled: boolean;
  /** 0–100. Scores >= threshold are filed as spam. */
  threshold: number;
  spfFailScore: number;
  dkimFailScore: number;
  dmarcFailScore: number;
  keywords: SpamKeywordRule[];
  suspiciousTlds: string[];
  allowlist: string[];
  blocklist: string[];
}

export interface LifecycleSettings {
  noreplyRetentionHours: number;
  noreplyAction: "trash" | "delete";
  inboxRetentionDays: number | null;
  sentRetentionDays: number | null;
  spamRetentionDays: number | null;
  trashRetentionDays: number | null;
}

export type ListDensity = "comfortable" | "compact";

/* ── AI assistant ─────────────────────────────────────────────────────────── */

export type AiCategory =
  | "inquiry"
  | "support"
  | "invoice"
  | "notification"
  | "newsletter"
  | "personal"
  | "transaction"
  | "spam"
  | "other";

export type AiPriority = "high" | "normal" | "low";
export type AiSpamVerdict = "clean" | "suspicious" | "spam" | "phishing";

export interface EmailAiInsight {
  emailId: string;
  summary: string;
  keyPoints: string[];
  tags: string[];
  category: AiCategory;
  priority: AiPriority;
  language: string;
  spamVerdict: AiSpamVerdict;
  spamConfidence: number;
  spamReasons: string[];
  attachmentSummary: string | null;
  model: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiSettings {
  enabled: boolean;
  /** Classify and summarise new mail in the background. */
  autoClassify: boolean;
  /** Prepare a reply draft automatically for direct questions. */
  autoDraftReplies: boolean;
  /** Learn the owner's writing style from sent mail. */
  learnStyle: boolean;
  /** Allow message bodies and attachments to be sent to the AI provider. */
  includeBodies: boolean;
  /** Preferred language for summaries and drafts. */
  language: string;
  /** Requests per day for interactive use. */
  dailyLimit: number;
  /** Requests per day for automatic background work. */
  backgroundDailyLimit: number;
  /** Provider model id. */
  model: string;
}

export interface AiSearchPlan {
  keywords: string;
  from: string | null;
  subject: string | null;
  mailbox: string | null;
  folder: FolderView;
  unreadOnly: boolean;
  starredOnly: boolean;
  hasAttachment: boolean;
  dateFrom: string | null;
  dateTo: string | null;
  tags: string[];
  limit: number;
}

export interface AiSearchResult {
  plan: AiSearchPlan;
  items: EmailSummary[];
  total: number;
}

export interface AiUsage {
  day: string;
  interactive: number;
  background: number;
  tokensIn: number;
  tokensOut: number;
  quotaExceededAt: string | null;
}

export interface UiSettings {
  sendDelaySeconds: number;
  confirmExternal: boolean;
  noreplyFooter: string;
  pageSize: number;
  density: ListDensity;
  shortcutsEnabled: boolean;
}

export interface RoutingSettings {
  plusTagEnabled: boolean;
  /** Show the tag as a subtle label in the list. */
  showPlusTag: boolean;
  catchAll: {
    mode: "reject" | "aggregate" | "spam";
    target: string | null;
  };
}

export interface AppSettings {
  mailboxes: MailboxSettings[];
  spam: SpamSettings;
  lifecycle: LifecycleSettings;
  ui: UiSettings;
  routing: RoutingSettings;
  ai: AiSettings;
}

/* ── Filters ──────────────────────────────────────────────── */

export type FilterMatchMode = "all" | "any";

export interface FilterConditions {
  fromDomain?: string;
  subjectKeyword?: string;
  bodyKeyword?: string;
  toTag?: string;
}

export type FilterActionType = "move" | "star" | "mark_read" | "mark_spam";

export interface FilterAction {
  type: FilterActionType;
  /** Required for `move`. */
  folder?: EmailFolder;
}

export interface FilterRule {
  id: string;
  name: string;
  enabled: boolean;
  match: FilterMatchMode;
  conditions: FilterConditions;
  actions: FilterAction[];
  priority: number;
  createdAt: string;
}

/* ── Audit / operational ──────────────────────────────────── */

export type AuditType =
  | "auth.login"
  | "auth.denied"
  | "mail.inbound"
  | "mail.rejected"
  | "mail.sent"
  | "mail.deleted"
  | "mail.spam"
  | "settings.update"
  | "filter.update"
  | "export.run"
  | "cleanup.run"
  | "webhook.invalid"
  | "autoreply.sent";

export interface AuditLogEntry {
  id: string;
  type: AuditType | string;
  actor: string;
  ip?: string | null;
  userAgent?: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface InboundAttachment {
  filename: string;
  contentType: string;
  size: number;
  contentBase64?: string;
  truncated?: boolean;
}

export interface InboundPayload {
  envelopeFrom: string;
  envelopeTo: string[];
  headers: {
    from?: string;
    to?: string;
    cc?: string;
    replyTo?: string;
    subject?: string;
    messageId?: string;
    inReplyTo?: string;
    references?: string;
    date?: string;
    authResults?: string;
    authenticationResults?: {
      spf?: AuthResults["spf"];
      dkim?: AuthResults["dkim"];
      dmarc?: AuthResults["dmarc"];
    };
    raw?: Record<string, string>;
  };
  text?: string;
  html?: string;
  rawSize?: number;
  attachments?: InboundAttachment[];
}

export interface SendEmailInput {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  threadId?: string | null;
  inReplyTo?: string | null;
  references?: string[];
  draftId?: string | null;
  mode?: "normal" | "noreply-close";
}
