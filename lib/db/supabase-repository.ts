import { getSupabaseAdmin } from "@/lib/supabase/client";
import type {
  AiSearchPlan,
  AttachmentMeta,
  AuditLogEntry,
  AuthResults,
  CleanupCandidate,
  CleanupQuery,
  EmailAiInsight,
  EmailRecord,
  EmailSummary,
  FilterRule,
  MailAddress,
  MailCounts,
} from "@/lib/types";
import { MAILBOXES } from "@/config/mailboxes";
import type { ExportQuery, Repository } from "@/lib/db/repository";

type Row = Record<string, unknown>;

const SUMMARY_COLUMNS = [
  "id",
  "thread_id",
  "mailbox",
  "folder",
  "direction",
  "status",
  "from_address",
  "from_name",
  "to_addresses",
  "cc_addresses",
  "subject",
  "snippet",
  "is_read",
  "is_starred",
  "is_draft",
  "spam_score",
  "tags",
  "plus_tag",
  "attachments",
  "received_at",
  "sent_at",
  "created_at",
  "updated_at",
  "delete_after",
].join(",");

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function nullableStr(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function bool(value: unknown): boolean {
  return value === true;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" ? value : fallback;
}

function iso(value: unknown, fallback: string | null = null): string | null {
  return typeof value === "string" ? value : fallback;
}

function parseAddress(value: unknown): MailAddress {
  if (typeof value === "string") return { address: value };
  if (value && typeof value === "object") {
    const row = value as Row;
    const address = str(row.address);
    return address ? { address, name: nullableStr(row.name) ?? undefined } : { address: "" };
  }
  return { address: "" };
}

function parseAddresses(value: unknown): MailAddress[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseAddress).filter((entry) => entry.address.length > 0);
}

function parseAttachments(value: unknown): AttachmentMeta[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is AttachmentMeta => {
    return Boolean(entry && typeof entry === "object" && typeof (entry as Row).storagePath === "string");
  });
}

function parseTags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function parseAuth(value: unknown): AuthResults | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Row;
  return {
    spf: (str(row.spf, "none") as AuthResults["spf"]) ?? "none",
    dkim: (str(row.dkim, "none") as AuthResults["dkim"]) ?? "none",
    dmarc: (str(row.dmarc, "none") as AuthResults["dmarc"]) ?? "none",
  };
}

function toRecord(row: Row): EmailRecord {
  const createdAt = iso(row.created_at) ?? new Date().toISOString();
  return {
    id: str(row.id),
    threadId: str(row.thread_id),
    mailbox: str(row.mailbox),
    folder: str(row.folder, "inbox") as EmailRecord["folder"],
    direction: str(row.direction, "inbound") as EmailRecord["direction"],
    status: str(row.status, "received") as EmailRecord["status"],
    from: parseAddress({
      address: row.from_address,
      name: row.from_name,
    }),
    to: parseAddresses(row.to_addresses),
    cc: parseAddresses(row.cc_addresses),
    bcc: parseAddresses(row.bcc_addresses),
    replyTo: nullableStr(row.reply_to),
    subject: str(row.subject),
    snippet: str(row.snippet),
    textBody: str(row.text_body),
    htmlBody: str(row.html_body),
    isRead: bool(row.is_read),
    isStarred: bool(row.is_starred),
    isDraft: bool(row.is_draft),
    spamScore: num(row.spam_score),
    spamReasons: parseTags(row.spam_reasons),
    authResults: parseAuth(row.auth_results),
    tags: parseTags(row.tags),
    plusTag: nullableStr(row.plus_tag),
    attachments: parseAttachments(row.attachments),
    messageId: nullableStr(row.message_id),
    inReplyTo: nullableStr(row.in_reply_to),
    references: parseTags(row.references_list),
    receivedAt: iso(row.received_at) ?? createdAt,
    sentAt: iso(row.sent_at),
    createdAt,
    updatedAt: iso(row.updated_at) ?? createdAt,
    trashedAt: iso(row.trashed_at),
    deleteAfter: iso(row.delete_after),
    rawHeaders: (row.raw_headers as Record<string, string> | null) ?? null,
    resendId: nullableStr(row.resend_id),
    error: nullableStr(row.error),
  };
}

function toSummary(row: Row): EmailSummary {
  const record = toRecord(row);
  const {
    textBody: _textBody,
    htmlBody: _htmlBody,
    rawHeaders: _rawHeaders,
    attachments,
    bcc: _bcc,
    references: _references,
    authResults: _authResults,
    ...rest
  } = record;
  return {
    ...rest,
    hasAttachments: attachments.length > 0,
    attachmentCount: attachments.length,
  };
}

function addressJson(list: MailAddress[] | undefined): MailAddress[] {
  return (list ?? []).map((entry) => ({
    address: entry.address,
    ...(entry.name ? { name: entry.name } : {}),
  }));
}

function emailToRow(email: EmailRecord): Row {
  return {
    id: email.id,
    thread_id: email.threadId,
    mailbox: email.mailbox,
    folder: email.folder,
    direction: email.direction,
    status: email.status,
    from_address: email.from.address,
    from_name: email.from.name ?? null,
    to_addresses: addressJson(email.to),
    cc_addresses: addressJson(email.cc),
    bcc_addresses: addressJson(email.bcc),
    reply_to: email.replyTo ?? null,
    subject: email.subject,
    snippet: email.snippet,
    text_body: email.textBody,
    html_body: email.htmlBody,
    is_read: email.isRead,
    is_starred: email.isStarred,
    is_draft: email.isDraft,
    spam_score: email.spamScore,
    spam_reasons: email.spamReasons ?? [],
    auth_results: email.authResults ?? null,
    tags: email.tags ?? [],
    plus_tag: email.plusTag ?? null,
    attachments: email.attachments ?? [],
    message_id: email.messageId ?? null,
    in_reply_to: email.inReplyTo ?? null,
    references_list: email.references ?? [],
    received_at: email.receivedAt,
    sent_at: email.sentAt ?? null,
    created_at: email.createdAt,
    updated_at: email.updatedAt,
    trashed_at: email.trashedAt ?? null,
    delete_after: email.deleteAfter ?? null,
    raw_headers: email.rawHeaders ?? null,
    resend_id: email.resendId ?? null,
    error: email.error ?? null,
  };
}

function patchToRow(patch: Partial<EmailRecord>): Row {
  const row: Row = {};
  const set = (key: string, value: unknown) => {
    row[key] = value;
  };
  if (patch.mailbox !== undefined) set("mailbox", patch.mailbox);
  if (patch.folder !== undefined) set("folder", patch.folder);
  if (patch.status !== undefined) set("status", patch.status);
  if (patch.from !== undefined) {
    set("from_address", patch.from.address);
    set("from_name", patch.from.name ?? null);
  }
  if (patch.to !== undefined) set("to_addresses", addressJson(patch.to));
  if (patch.cc !== undefined) set("cc_addresses", addressJson(patch.cc));
  if (patch.bcc !== undefined) set("bcc_addresses", addressJson(patch.bcc));
  if (patch.replyTo !== undefined) set("reply_to", patch.replyTo ?? null);
  if (patch.subject !== undefined) set("subject", patch.subject);
  if (patch.snippet !== undefined) set("snippet", patch.snippet);
  if (patch.textBody !== undefined) set("text_body", patch.textBody);
  if (patch.htmlBody !== undefined) set("html_body", patch.htmlBody);
  if (patch.isRead !== undefined) set("is_read", patch.isRead);
  if (patch.isStarred !== undefined) set("is_starred", patch.isStarred);
  if (patch.isDraft !== undefined) set("is_draft", patch.isDraft);
  if (patch.spamScore !== undefined) set("spam_score", patch.spamScore);
  if (patch.spamReasons !== undefined) set("spam_reasons", patch.spamReasons);
  if (patch.authResults !== undefined) set("auth_results", patch.authResults);
  if (patch.tags !== undefined) set("tags", patch.tags);
  if (patch.plusTag !== undefined) set("plus_tag", patch.plusTag);
  if (patch.attachments !== undefined) set("attachments", patch.attachments);
  if (patch.messageId !== undefined) set("message_id", patch.messageId);
  if (patch.inReplyTo !== undefined) set("in_reply_to", patch.inReplyTo);
  if (patch.references !== undefined) set("references_list", patch.references);
  if (patch.receivedAt !== undefined) set("received_at", patch.receivedAt);
  if (patch.sentAt !== undefined) set("sent_at", patch.sentAt);
  if (patch.updatedAt !== undefined) set("updated_at", patch.updatedAt);
  if (patch.trashedAt !== undefined) set("trashed_at", patch.trashedAt);
  if (patch.deleteAfter !== undefined) set("delete_after", patch.deleteAfter);
  if (patch.resendId !== undefined) set("resend_id", patch.resendId);
  if (patch.error !== undefined) set("error", patch.error);
  return row;
}

function sanitizeSearchTerm(input: string): string {
  return input.replace(/[,()*%\\]/g, " ").replace(/\s+/g, " ").trim();
}

function ruleFromRow(row: Row): FilterRule {
  return {
    id: str(row.id),
    name: str(row.name),
    enabled: bool(row.enabled),
    match: str(row.match_mode, "all") === "any" ? "any" : "all",
    conditions: (row.conditions as FilterRule["conditions"]) ?? {},
    actions: (row.actions as FilterRule["actions"]) ?? [],
    priority: num(row.priority, 100),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

function auditFromRow(row: Row): AuditLogEntry {
  return {
    id: str(row.id),
    type: str(row.type),
    actor: str(row.actor),
    ip: nullableStr(row.ip),
    userAgent: nullableStr(row.user_agent),
    detail: (row.detail as Record<string, unknown>) ?? {},
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

function insightFromRow(row: Row): EmailAiInsight {
  return {
    emailId: str(row.email_id),
    summary: str(row.summary),
    keyPoints: parseTags(row.key_points),
    tags: parseTags(row.tags),
    category: str(row.category, "other") as EmailAiInsight["category"],
    priority: str(row.priority, "normal") as EmailAiInsight["priority"],
    language: str(row.language, "ja"),
    spamVerdict: str(row.spam_verdict, "clean") as EmailAiInsight["spamVerdict"],
    spamConfidence: num(row.spam_confidence),
    spamReasons: parseTags(row.spam_reasons),
    attachmentSummary: nullableStr(row.attachment_summary),
    model: str(row.model),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
  };
}

function insightToRow(insight: EmailAiInsight): Row {
  return {
    email_id: insight.emailId,
    summary: insight.summary,
    key_points: insight.keyPoints,
    tags: insight.tags,
    category: insight.category,
    priority: insight.priority,
    language: insight.language,
    spam_verdict: insight.spamVerdict,
    spam_confidence: insight.spamConfidence,
    spam_reasons: insight.spamReasons,
    attachment_summary: insight.attachmentSummary,
    model: insight.model,
    created_at: insight.createdAt,
    updated_at: insight.updatedAt,
  };
}

function createRepository(): Repository {
  const db = () => getSupabaseAdmin();
  // null = untried, false = RPC not installed yet (retry once a minute)
  let countsRpcAvailable: boolean | null = null;
  let countsRpcCheckedAt = 0;
  const COUNTS_RPC_RETRY_MS = 60_000;

  return {
    kind: "supabase",

    async listEmails(query) {
      const from = (query.page - 1) * query.pageSize;
      const to = from + query.pageSize - 1;
      let request = db()
        .from("emails")
        .select(SUMMARY_COLUMNS, { count: "exact" });

      if (query.folder === "starred") {
        request = request.eq("is_starred", true).neq("folder", "trash");
      } else {
        request = request.eq("folder", query.folder);
      }
      if (query.mailbox) request = request.eq("mailbox", query.mailbox.toLowerCase());
      if (query.q && query.q.trim()) {
        const term = sanitizeSearchTerm(query.q);
        if (term) {
          request = request.or(
            `subject.ilike.%${term}%,snippet.ilike.%${term}%,from_address.ilike.%${term}%,from_name.ilike.%${term}%`,
          );
        }
      }

      request =
        query.folder === "drafts"
          ? request.order("updated_at", { ascending: false })
          : request.order("received_at", { ascending: false });

      const { data, error, count } = await request.range(from, to);
      if (error) throw new Error(`listEmails: ${error.message}`);
      return {
        items: ((data ?? []) as unknown as Row[]).map(toSummary),
        total: count ?? 0,
      };
    },

    async searchEmails(plan) {
      let request = db()
        .from("emails")
        .select(SUMMARY_COLUMNS)
        .order("received_at", { ascending: false })
        .limit(Math.min(100, Math.max(1, plan.limit)));

      if (plan.folder === "starred") {
        request = request.eq("is_starred", true).neq("folder", "trash");
      } else {
        request = request.eq("folder", plan.folder);
      }
      if (plan.mailbox) request = request.eq("mailbox", plan.mailbox.toLowerCase());
      if (plan.unreadOnly) request = request.eq("is_read", false);
      if (plan.starredOnly) request = request.eq("is_starred", true);
      if (plan.dateFrom) request = request.gte("received_at", plan.dateFrom);
      if (plan.dateTo) request = request.lte("received_at", plan.dateTo);

      const keywords = sanitizeSearchTerm(plan.keywords);
      if (keywords) {
        request = request.or(
          `subject.ilike.%${keywords}%,snippet.ilike.%${keywords}%,text_body.ilike.%${keywords}%,from_address.ilike.%${keywords}%,from_name.ilike.%${keywords}%`,
        );
      }
      if (plan.subject) {
        request = request.ilike("subject", `%${sanitizeSearchTerm(plan.subject)}%`);
      }
      if (plan.from) {
        const sender = sanitizeSearchTerm(plan.from);
        request = request.or(`from_address.ilike.%${sender}%,from_name.ilike.%${sender}%`);
      }

      const { data, error } = await request;
      if (error) throw new Error(`searchEmails: ${error.message}`);
      let items = ((data ?? []) as unknown as Row[]).map(toSummary);
      if (plan.hasAttachment) {
        items = items.filter((item) => item.hasAttachments);
      }
      return { items: items.slice(0, plan.limit), total: items.length };
    },

    async getEmail(id) {
      const { data, error } = await db().from("emails").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(`getEmail: ${error.message}`);
      return data ? toRecord(data as Row) : null;
    },

    async getThread(threadId) {
      const { data, error } = await db()
        .from("emails")
        .select("*")
        .eq("thread_id", threadId)
        .order("received_at", { ascending: true })
        .limit(200);
      if (error) throw new Error(`getThread: ${error.message}`);
      return ((data ?? []) as Row[]).map(toRecord);
    },

    async insertEmail(email) {
      const { data, error } = await db()
        .from("emails")
        .insert(emailToRow(email))
        .select("*")
        .single();
      if (error) throw new Error(`insertEmail: ${error.message}`);
      return toRecord(data as Row);
    },

    async updateEmail(id, patch) {
      const row = patchToRow({ ...patch, updatedAt: patch.updatedAt ?? new Date().toISOString() });
      const { data, error } = await db()
        .from("emails")
        .update(row)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(`updateEmail: ${error.message}`);
      return data ? toRecord(data as Row) : null;
    },

    async updateEmails(ids, patch) {
      if (!ids.length) return 0;
      const row = patchToRow({ ...patch, updatedAt: patch.updatedAt ?? new Date().toISOString() });
      const { data, error } = await db().from("emails").update(row).in("id", ids).select("id");
      if (error) throw new Error(`updateEmails: ${error.message}`);
      return (data ?? []).length;
    },

    async deleteEmails(ids) {
      if (!ids.length) return 0;
      const { data, error } = await db().from("emails").delete().in("id", ids).select("id");
      if (error) throw new Error(`deleteEmails: ${error.message}`);
      return (data ?? []).length;
    },

    async findByMessageId(mailbox, messageId) {
      if (!messageId) return false;
      const { data, error } = await db()
        .from("emails")
        .select("id")
        .eq("mailbox", mailbox.toLowerCase())
        .eq("message_id", messageId)
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`findByMessageId: ${error.message}`);
      return Boolean(data);
    },

    async findThreadIdByMessageId(mailbox, messageId) {
      if (!messageId) return null;
      const { data, error } = await db()
        .from("emails")
        .select("thread_id")
        .eq("mailbox", mailbox.toLowerCase())
        .eq("message_id", messageId)
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data ? str((data as Row).thread_id, "") || null : null;
    },

    async getEmailAi(emailId) {
      const { data, error } = await db()
        .from("email_ai")
        .select("*")
        .eq("email_id", emailId)
        .maybeSingle();
      if (error) {
        // The AI table is optional: the app works before supabase/ai.sql is run.
        if (!["42P01", "PGRST205", "PGRST204"].includes(error.code ?? "")) {
          console.warn("[ai] getEmailAi failed", error.message);
        }
        return null;
      }
      return data ? insightFromRow(data as Row) : null;
    },

    async saveEmailAi(insight) {
      const { error } = await db()
        .from("email_ai")
        .upsert(insightToRow(insight), { onConflict: "email_id" });
      if (error && !["42P01", "PGRST205", "PGRST204"].includes(error.code ?? "")) {
        console.warn("[ai] saveEmailAi failed", error.message);
      }
    },

    async getCounts() {
      // One RPC (single table scan) instead of 10 parallel HEAD requests.
      // Falls back to the legacy queries until supabase/fix-permissions.sql
      // (which installs the function) has been applied.
      const now = Date.now();
      if (countsRpcAvailable !== false || now - countsRpcCheckedAt > COUNTS_RPC_RETRY_MS) {
        countsRpcCheckedAt = now;
        const rpc = await db().rpc("sena_mail_counts");
        if (!rpc.error && rpc.data) {
          countsRpcAvailable = true;
          const raw = rpc.data as Record<string, unknown>;
          const byMailbox = (raw.inboxByMailbox ?? {}) as Record<string, unknown>;
          const counts: MailCounts = {
            inbox: num(raw.inbox),
            inboxByMailbox: {},
            starred: num(raw.starred),
            sent: num(raw.sent),
            drafts: num(raw.drafts),
            spam: num(raw.spam),
            trash: num(raw.trash),
          };
          MAILBOXES.forEach((mailbox) => {
            counts.inboxByMailbox[mailbox.address] = num(byMailbox[mailbox.address]);
          });
          return counts;
        }
        const code = (rpc.error as { code?: string } | null)?.code;
        if (code === "PGRST202") countsRpcAvailable = false;
      }

      const base = () => db().from("emails").select("id", { count: "exact", head: true });
      const [inbox, starred, sent, drafts, spam, trash, ...perMailbox] = await Promise.all([
        base().eq("folder", "inbox").eq("is_read", false),
        base().eq("is_starred", true).neq("folder", "trash"),
        base().eq("folder", "sent"),
        base().eq("folder", "drafts"),
        base().eq("folder", "spam").eq("is_read", false),
        base().eq("folder", "trash"),
        ...MAILBOXES.map((mailbox) =>
          base()
            .eq("folder", "inbox")
            .eq("mailbox", mailbox.address)
            .eq("is_read", false),
        ),
      ]);

      const counts: MailCounts = {
        inbox: inbox.count ?? 0,
        inboxByMailbox: {},
        starred: starred.count ?? 0,
        sent: sent.count ?? 0,
        drafts: drafts.count ?? 0,
        spam: spam.count ?? 0,
        trash: trash.count ?? 0,
      };
      MAILBOXES.forEach((mailbox, index) => {
        counts.inboxByMailbox[mailbox.address] = perMailbox[index]?.count ?? 0;
      });
      return counts;
    },

    async findCleanupCandidates(query: CleanupQuery) {
      let request = db()
        .from("emails")
        .select("id,mailbox,folder,subject,received_at,trashed_at")
        .in("folder", query.folders);
      if (query.mailbox) request = request.eq("mailbox", query.mailbox.toLowerCase());
      request = query.byTrashedAt
        ? request.lt("trashed_at", query.before)
        : request.lt("received_at", query.before);
      const { data, error } = await request.limit(2000);
      if (error) throw new Error(`findCleanupCandidates: ${error.message}`);
      return ((data ?? []) as Row[]).map(
        (row): CleanupCandidate => ({
          id: str(row.id),
          mailbox: str(row.mailbox),
          folder: str(row.folder, "inbox") as CleanupCandidate["folder"],
          subject: str(row.subject),
          receivedAt: iso(row.received_at) ?? new Date().toISOString(),
        }),
      );
    },

    async exportEmails(query: ExportQuery) {
      let request = db()
        .from("emails")
        .select("*")
        .order("received_at", { ascending: true })
        .limit(query.limit);
      if (query.mailbox) request = request.eq("mailbox", query.mailbox.toLowerCase());
      if (query.from) request = request.gte("received_at", query.from);
      if (query.to) request = request.lte("received_at", query.to);
      const { data, error } = await request;
      if (error) throw new Error(`exportEmails: ${error.message}`);
      return ((data ?? []) as Row[]).map(toRecord);
    },

    async listSettings() {
      const { data, error } = await db().from("app_settings").select("key,value");
      if (error) throw new Error(`listSettings: ${error.message}`);
      const result: Record<string, unknown> = {};
      for (const row of (data ?? []) as Row[]) {
        result[str(row.key)] = row.value;
      }
      return result;
    },

    async setSetting(key, value) {
      const { error } = await db()
        .from("app_settings")
        .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw new Error(`setSetting: ${error.message}`);
    },

    async listFilterRules() {
      const { data, error } = await db()
        .from("filter_rules")
        .select("*")
        .order("priority", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw new Error(`listFilterRules: ${error.message}`);
      return ((data ?? []) as Row[]).map(ruleFromRow);
    },

    async createFilterRule(input) {
      const { data, error } = await db()
        .from("filter_rules")
        .insert({
          name: input.name,
          enabled: input.enabled,
          match_mode: input.match,
          conditions: input.conditions,
          actions: input.actions,
          priority: input.priority,
        })
        .select("*")
        .single();
      if (error) throw new Error(`createFilterRule: ${error.message}`);
      return ruleFromRow(data as Row);
    },

    async updateFilterRule(id, patch) {
      const row: Row = {};
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.enabled !== undefined) row.enabled = patch.enabled;
      if (patch.match !== undefined) row.match_mode = patch.match;
      if (patch.conditions !== undefined) row.conditions = patch.conditions;
      if (patch.actions !== undefined) row.actions = patch.actions;
      if (patch.priority !== undefined) row.priority = patch.priority;
      const { data, error } = await db()
        .from("filter_rules")
        .update(row)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw new Error(`updateFilterRule: ${error.message}`);
      return data ? ruleFromRow(data as Row) : null;
    },

    async deleteFilterRule(id) {
      const { error } = await db().from("filter_rules").delete().eq("id", id);
      if (error) throw new Error(`deleteFilterRule: ${error.message}`);
    },

    async logAudit(entry) {
      const { error } = await db().from("audit_logs").insert({
        type: entry.type,
        actor: entry.actor,
        ip: entry.ip ?? null,
        user_agent: entry.userAgent ?? null,
        detail: entry.detail ?? {},
      });
      if (error) console.error("[audit] insert failed", error.message);
    },

    async listAudit(limit, type) {
      let request = db().from("audit_logs").select("*").order("created_at", { ascending: false }).limit(limit);
      if (type) request = request.eq("type", type);
      const { data, error } = await request;
      if (error) throw new Error(`listAudit: ${error.message}`);
      return ((data ?? []) as Row[]).map(auditFromRow);
    },

    async lastAuditAt(type, actor) {
      const { data, error } = await db()
        .from("audit_logs")
        .select("created_at")
        .eq("type", type)
        .eq("actor", actor)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data ? iso((data as Row).created_at) : null;
    },

    async recordAutoreply(mailbox, recipient) {
      const { error } = await db()
        .from("autoreply_log")
        .insert({ mailbox: mailbox.toLowerCase(), recipient: recipient.toLowerCase() });
      if (error) console.error("[autoreply] log failed", error.message);
    },

    async lastAutoreplyAt(mailbox, recipient) {
      const { data, error } = await db()
        .from("autoreply_log")
        .select("sent_at")
        .eq("mailbox", mailbox.toLowerCase())
        .eq("recipient", recipient.toLowerCase())
        .order("sent_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) return null;
      return data ? iso((data as Row).sent_at) : null;
    },
  };
}

let instance: Repository | null = null;
export function getSupabaseRepository(): Repository {
  if (!instance) instance = createRepository();
  return instance;
}
