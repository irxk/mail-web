import type {
  AiSearchPlan,
  AuditLogEntry,
  CleanupCandidate,
  CleanupQuery,
  EmailAiInsight,
  EmailListQuery,
  EmailListResult,
  EmailRecord,
  FilterRule,
  MailCounts,
} from "@/lib/types";

export interface ExportQuery {
  mailbox?: string | null;
  from?: string | null;
  to?: string | null;
  limit: number;
}

/**
 * Storage boundary. Both the demo (in-memory) and Supabase adapters
 * implement this interface, so all business logic above is identical.
 */
export interface Repository {
  readonly kind: "demo" | "supabase";

  listEmails(query: EmailListQuery): Promise<EmailListResult>;
  /** Natural-language search with structured filters (AI assistant). */
  searchEmails(plan: AiSearchPlan): Promise<EmailListResult>;
  getEmail(id: string): Promise<EmailRecord | null>;
  getThread(threadId: string): Promise<EmailRecord[]>;
  insertEmail(email: EmailRecord): Promise<EmailRecord>;
  updateEmail(id: string, patch: Partial<EmailRecord>): Promise<EmailRecord | null>;
  updateEmails(ids: string[], patch: Partial<EmailRecord>): Promise<number>;
  deleteEmails(ids: string[]): Promise<number>;
  findByMessageId(mailbox: string, messageId: string): Promise<boolean>;
  findThreadIdByMessageId(mailbox: string, messageId: string): Promise<string | null>;

  /** Cached AI analysis for one message. */
  getEmailAi(emailId: string): Promise<EmailAiInsight | null>;
  saveEmailAi(insight: EmailAiInsight): Promise<void>;

  getCounts(): Promise<MailCounts>;
  findCleanupCandidates(query: CleanupQuery): Promise<CleanupCandidate[]>;
  exportEmails(query: ExportQuery): Promise<EmailRecord[]>;

  listSettings(): Promise<Record<string, unknown>>;
  setSetting(key: string, value: unknown): Promise<void>;

  listFilterRules(): Promise<FilterRule[]>;
  createFilterRule(input: Omit<FilterRule, "id" | "createdAt">): Promise<FilterRule>;
  updateFilterRule(id: string, patch: Partial<FilterRule>): Promise<FilterRule | null>;
  deleteFilterRule(id: string): Promise<void>;

  logAudit(entry: Omit<AuditLogEntry, "id" | "createdAt">): Promise<void>;
  listAudit(limit: number, type?: string): Promise<AuditLogEntry[]>;
  lastAuditAt(type: string, actor: string): Promise<string | null>;

  recordAutoreply(mailbox: string, recipient: string): Promise<void>;
  lastAutoreplyAt(mailbox: string, recipient: string): Promise<string | null>;
}
