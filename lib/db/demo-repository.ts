import { MAILBOXES, NOREPLY_MAILBOX } from "@/config/mailboxes";
import { putDemoAttachment } from "@/lib/storage";
import type {
  AiSearchPlan,
  AuditLogEntry,
  CleanupCandidate,
  EmailAiInsight,
  EmailRecord,
  EmailSummary,
  FilterRule,
  MailCounts,
} from "@/lib/types";
import type { ExportQuery, Repository } from "@/lib/db/repository";

interface AutoreplyEntry {
  mailbox: string;
  recipient: string;
  sentAt: string;
}

interface DemoState {
  emails: EmailRecord[];
  settings: Record<string, unknown>;
  rules: FilterRule[];
  audit: AuditLogEntry[];
  autoreplies: AutoreplyEntry[];
  ai: Map<string, EmailAiInsight>;
}

const globalStore = globalThis as typeof globalThis & {
  __senaDemoState?: DemoState;
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return hoursAgo(days * 24);
}

function toSummary(email: EmailRecord): EmailSummary {
  const {
    textBody: _text,
    htmlBody: _html,
    rawHeaders: _headers,
    attachments,
    bcc: _bcc,
    references: _references,
    authResults: _auth,
    ...rest
  } = email;
  return {
    ...rest,
    hasAttachments: attachments.length > 0,
    attachmentCount: attachments.length,
  };
}

function buildSeedEmails(): EmailRecord[] {
  const now = new Date().toISOString();
  const base = (
    partial: Partial<EmailRecord> & Pick<EmailRecord, "id" | "mailbox" | "folder" | "from" | "subject">,
  ): EmailRecord => {
    const direction =
      partial.direction ?? (partial.folder === "sent" ? "outbound" : "inbound");
    const record: EmailRecord = {
      threadId: partial.threadId ?? `thread-${partial.id}`,
      direction,
      status: partial.status ?? (direction === "outbound" ? "sent" : "received"),
      to: [{ address: partial.mailbox }],
      cc: [],
      bcc: [],
      replyTo: null,
      snippet: partial.snippet ?? partial.textBody?.slice(0, 140) ?? "",
      textBody: "",
      htmlBody: "",
      isRead: true,
      isStarred: false,
      isDraft: false,
      spamScore: 0,
      spamReasons: [],
      authResults: { spf: "pass", dkim: "pass", dmarc: "pass" },
      tags: [],
      plusTag: null,
      attachments: [],
      messageId: `<${partial.id}@senaf.me>`,
      inReplyTo: null,
      references: [],
      receivedAt: now,
      sentAt: null,
      createdAt: now,
      updatedAt: now,
      trashedAt: null,
      deleteAfter: null,
      rawHeaders: null,
      resendId: null,
      error: null,
      ...partial,
    };
    if (!record.snippet) record.snippet = record.textBody.slice(0, 140);
    return record;
  };

  const emails: EmailRecord[] = [
    base({
      id: "demo-help-1",
      threadId: "thread-help-billing",
      mailbox: "help@senaf.me",
      folder: "inbox",
      from: { name: "Mika Tanaka", address: "mika.tanaka@example.jp" },
      to: [{ address: "help@senaf.me" }],
      subject: "Proプランの請求について",
      snippet:
        "先月アップグレードしたProプランの請求金額について確認させてください。請求書PDFも添付しています。",
      textBody:
        "Sena サポートご担当者さま\n\n先月アップグレードしたProプランの請求金額について確認させてください。\n年間プランへ切り替えた場合の差額と、次回の請求日もあわせて知りたいです。\n\n添付の請求書もご確認をお願いします。\n\n田中 美佳",
      htmlBody:
        "<p>Sena サポートご担当者さま</p><p>先月アップグレードしたProプランの請求金額について確認させてください。年間プランへ切り替えた場合の差額と、次回の請求日もあわせて知りたいです。</p><p>添付の請求書もご確認をお願いします。</p><p>田中 美佳</p>",
      isRead: false,
      receivedAt: hoursAgo(2),
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
      attachments: [
        {
          id: "att-demo-1",
          filename: "invoice-2026-11.txt",
          contentType: "text/plain",
          size: 248,
          storagePath: "demo/invoice-2026-11.txt",
        },
      ],
      rawHeaders: { "x-demo": "true" },
    }),
    base({
      id: "demo-help-2",
      threadId: "thread-help-shipping",
      mailbox: "help@senaf.me",
      folder: "inbox",
      from: { name: "配送通知", address: "no-reply@shipping.example.com" },
      subject: "お荷物のお届け予定日のお知らせ",
      snippet: "お荷物の配達予定日は12月10日です。ご都合の良い時間帯をご指定ください。",
      textBody:
        "お客さま\n\nお荷物の配達予定日は12月10日です。\nご都合の良い時間帯を下記URLよりご指定ください。\n\n※本メールは送信専用です。",
      isRead: false,
      receivedAt: hoursAgo(5),
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(5),
    }),
    base({
      id: "demo-info-1",
      threadId: "thread-info-github",
      mailbox: "info@senaf.me",
      folder: "inbox",
      from: { name: "GitHub", address: "noreply@github.com" },
      subject: "[GitHub] A new sign-in to your account",
      snippet: "A new sign-in to your GitHub account was detected. If this was you, no action is required.",
      textBody:
        "Hi sena,\n\nA new sign-in to your GitHub account was detected from a new device.\n\nIf this was you, no action is required. If not, please secure your account immediately.\n\n— GitHub",
      isRead: false,
      isStarred: true,
      receivedAt: hoursAgo(8),
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(8),
      plusTag: "github",
      tags: ["github"],
    }),
    base({
      id: "demo-info-2",
      threadId: "thread-info-cloudflare",
      mailbox: "info@senaf.me",
      folder: "inbox",
      from: { name: "Cloudflare", address: "billing@cloudflare.com" },
      subject: "Your invoice for November 2026 is available",
      snippet: "Your invoice for November 2026 is now available in the Cloudflare dashboard.",
      textBody:
        "Your invoice for November 2026 is now available.\n\nAmount: $0.00\nPlan: Free\n\nThank you for using Cloudflare.",
      isRead: true,
      receivedAt: hoursAgo(20),
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(20),
    }),
    base({
      id: "demo-info-3",
      threadId: "thread-info-receipt",
      mailbox: "info@senaf.me",
      folder: "inbox",
      from: { name: "Stripe", address: "receipts@stripe.com" },
      subject: "領収書: Sena Mail ドメイン更新",
      snippet: "ドメイン更新のお支払いが完了しました。領収書を添付します。",
      textBody: "お支払いが完了しました。\n金額: ¥1,200\n内容: ドメイン更新（senaf.me）",
      isRead: true,
      isStarred: true,
      receivedAt: daysAgo(2),
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    }),
    base({
      id: "demo-hello-1",
      threadId: "thread-hello-ken",
      mailbox: "hello@senaf.me",
      folder: "inbox",
      from: { name: "佐藤 健", address: "ken.sato@example.com" },
      to: [{ address: "hello@senaf.me" }],
      subject: "はじめまして",
      snippet: "先日の勉強会でお話しした佐藤です。Sena Mailのデザインがとても好きで、一度ご挨拶できればと思いました。",
      textBody:
        "はじめまして、佐藤です。\n\n先日の勉強会でお話しした者です。Sena Mailのミニマルなデザインがとても好きで、一度ご挨拶できればと思いました。\n\n近いうちにお茶でもいかがでしょうか。\n\n佐藤 健",
      isRead: true,
      isStarred: true,
      receivedAt: daysAgo(1),
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    }),
    base({
      id: "demo-hello-2",
      threadId: "thread-hello-photo",
      mailbox: "hello@senaf.me",
      folder: "inbox",
      from: { name: "Yuki", address: "yuki@example.net" },
      subject: "写真の件",
      snippet: "先日お話ししていた写真、まとめて送ります。気に入ったものがあれば教えてください。",
      textBody:
        "お疲れさまです！\n\n先日お話ししていた写真、まとめて送ります。気に入ったものがあれば教えてください。\n\nYuki",
      isRead: false,
      receivedAt: hoursAgo(30),
      createdAt: hoursAgo(30),
      updatedAt: hoursAgo(30),
    }),
    base({
      id: "demo-noreply-1",
      threadId: "thread-noreply-bounce",
      mailbox: "noreply@senaf.me",
      folder: "inbox",
      from: { name: "Mail Delivery Subsystem", address: "mailer-daemon@googlemail.com" },
      to: [{ address: "noreply@senaf.me" }],
      subject: "Delivery Status Notification (Failure)",
      snippet: "Your message could not be delivered to one or more recipients.",
      textBody:
        "Your message could not be delivered.\n\nAddress not found: old-contact@example.org\n\nThis is an automated message.",
      isRead: true,
      receivedAt: hoursAgo(50),
      createdAt: hoursAgo(50),
      updatedAt: hoursAgo(50),
      authResults: { spf: "pass", dkim: "fail", dmarc: "pass" },
      spamScore: 20,
      spamReasons: ["DKIM 認証失敗 (+20)"],
    }),
    base({
      id: "demo-spam-1",
      threadId: "thread-spam-1",
      mailbox: "help@senaf.me",
      folder: "spam",
      from: { name: "Lucky Winner", address: "prize@lucky-draw.xyz" },
      subject: "【当選】100万円分のギフトカードが当たりました",
      snippet: "おめでとうございます！あなたは100万円分のギフトカードに当選しました。今すぐ受け取ってください。",
      textBody:
        "おめでとうございます！\n\nあなたは100万円分のギフトカードに当選しました。\n今すぐ下記リンクから受け取ってください。\n\n※24時間以内に手続きが必要です。",
      isRead: false,
      receivedAt: hoursAgo(12),
      createdAt: hoursAgo(12),
      updatedAt: hoursAgo(12),
      spamScore: 92,
      spamReasons: [
        "禁止キーワード「当選」 (+12)",
        "禁止キーワード「無料プレゼント」 (+12)",
        "怪しいTLD .xyz (+15)",
        "SPF 認証失敗 (+15)",
        "DMARC 認証失敗 (+25)",
      ],
      authResults: { spf: "fail", dkim: "pass", dmarc: "fail" },
    }),
    base({
      id: "demo-spam-2",
      threadId: "thread-spam-2",
      mailbox: "info@senaf.me",
      folder: "spam",
      from: { name: "Account Security", address: "security@verify-account.click" },
      subject: "Verify your account immediately",
      snippet: "We detected unusual activity. Verify your account immediately to avoid suspension.",
      textBody:
        "We detected unusual activity on your account.\nVerify your account immediately to avoid suspension.\n\nClick here: https://example.click/verify",
      isRead: false,
      receivedAt: daysAgo(1),
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
      spamScore: 78,
      spamReasons: [
        "禁止キーワード「verify your account」 (+15)",
        "怪しいTLD .click (+15)",
        "DKIM 認証失敗 (+20)",
        "DMARC 認証失敗 (+25)",
      ],
      authResults: { spf: "pass", dkim: "fail", dmarc: "fail" },
    }),
    base({
      id: "demo-sent-1",
      threadId: "thread-help-billing",
      mailbox: "help@senaf.me",
      folder: "sent",
      from: { name: "Sena Help", address: "help@senaf.me" },
      to: [{ name: "Mika Tanaka", address: "mika.tanaka@example.jp" }],
      subject: "Re: Proプランの請求について",
      snippet: "お問い合わせありがとうございます。Proプランの請求についてご案内します。",
      textBody:
        "田中さま\n\nお問い合わせありがとうございます。\nProプランの年間一括払いへの切り替えは、設定画面からいつでも可能です。日割り差額は次回請求時に調整されます。\n\nご不明な点があればお知らせください。\n\n—\nSena Help\nhelp@senaf.me",
      isRead: true,
      receivedAt: hoursAgo(1),
      sentAt: hoursAgo(1),
      createdAt: hoursAgo(1),
      updatedAt: hoursAgo(1),
      inReplyTo: "<demo-help-1@senaf.me>",
      references: ["<demo-help-1@senaf.me>"],
    }),
    base({
      id: "demo-sent-2",
      threadId: "thread-noreply-maintenance",
      mailbox: "noreply@senaf.me",
      folder: "sent",
      from: { name: "Sena", address: "noreply@senaf.me" },
      to: [{ address: "hello@senaf.me" }],
      subject: "【重要】定期メンテナンスのお知らせ",
      snippet: "12月12日 02:00〜04:00 にメンテナンスを実施します。",
      textBody:
        "いつもSena Mailをご利用いただきありがとうございます。\n\n12月12日 02:00〜04:00 にメンテナンスを実施します。\nこの間、一時的に接続しづらくなる場合があります。\n\n※このメールアドレスは送信専用のため、返信いただいてもお答えできません。",
      isRead: true,
      receivedAt: hoursAgo(80),
      sentAt: hoursAgo(80),
      createdAt: hoursAgo(80),
      updatedAt: hoursAgo(80),
    }),
    base({
      id: "demo-draft-1",
      threadId: "thread-draft-report",
      mailbox: "info@senaf.me",
      folder: "drafts",
      direction: "outbound",
      status: "queued",
      from: { name: "Sena Info", address: "info@senaf.me" },
      to: [{ address: "team@example.org" }],
      subject: "12月の活動報告",
      snippet: "12月の活動報告をまとめています。",
      textBody:
        "お世話になっております。\n\n12月の活動報告をまとめました。\n\n・Sena Mail の受信基盤を Cloudflare Email Routing へ移行\n・独自ドメインの DKIM / DMARC を設定\n・",
      isDraft: true,
      isRead: true,
      receivedAt: hoursAgo(4),
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(4),
    }),
    base({
      id: "demo-draft-2",
      threadId: "thread-draft-party",
      mailbox: "hello@senaf.me",
      folder: "drafts",
      direction: "outbound",
      status: "queued",
      from: { name: "Sena", address: "hello@senaf.me" },
      to: [{ address: "yuki@example.net" }],
      subject: "忘年会の件",
      snippet: "忘年会の日程について相談させてください。",
      textBody: "お疲れさまです。\n\n忘年会の日程について相談させてください。\n12月の第3週あたりはいかがでしょうか。",
      isDraft: true,
      isRead: true,
      receivedAt: daysAgo(1),
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    }),
    base({
      id: "demo-trash-1",
      threadId: "thread-trash-newsletter",
      mailbox: "info@senaf.me",
      folder: "trash",
      from: { name: "Weekly Digest", address: "digest@newsletter.example.com" },
      subject: "今週のテックニュースまとめ",
      snippet: "今週注目されたテックニュースをまとめてお届けします。",
      textBody: "今週のテックニュースまとめ\n\n1. Web標準の最新動向\n2. 開発ツールのアップデート",
      isRead: true,
      receivedAt: daysAgo(40),
      createdAt: daysAgo(40),
      updatedAt: daysAgo(40),
      trashedAt: daysAgo(5),
      deleteAfter: daysAgo(-25),
    }),
    base({
      id: "demo-trash-2",
      threadId: "thread-trash-old",
      mailbox: "help@senaf.me",
      folder: "trash",
      from: { name: "Old Service", address: "info@old-service.example" },
      subject: "サービス終了のお知らせ",
      snippet: "平素よりご利用いただきありがとうございました。",
      textBody: "サービス終了のお知らせ\n\n平素よりご利用いただきありがとうございました。",
      isRead: true,
      receivedAt: daysAgo(120),
      createdAt: daysAgo(120),
      updatedAt: daysAgo(120),
      trashedAt: daysAgo(35),
      deleteAfter: daysAgo(5),
    }),
  ];

  return emails;
}

function buildSeedRules(): FilterRule[] {
  return [
    {
      id: "rule-receipt-star",
      name: "領収書メールをスター",
      enabled: true,
      match: "any",
      conditions: { subjectKeyword: "領収書" },
      actions: [{ type: "star" }],
      priority: 10,
      createdAt: daysAgo(30),
    },
    {
      id: "rule-xyz-spam",
      name: ".xyz ドメインを迷惑メールへ",
      enabled: true,
      match: "all",
      conditions: { fromDomain: "xyz" },
      actions: [{ type: "mark_spam" }],
      priority: 20,
      createdAt: daysAgo(30),
    },
  ];
}

function buildSeedAudit(): AuditLogEntry[] {
  return [
    {
      id: "audit-1",
      type: "auth.login",
      actor: "s.funakoshi2012@gmail.com",
      ip: "203.0.113.10",
      userAgent: "Demo seed",
      detail: { provider: "google" },
      createdAt: hoursAgo(3),
    },
    {
      id: "audit-2",
      type: "mail.inbound",
      actor: "worker",
      ip: "Cloudflare Email Worker",
      userAgent: null,
      detail: { subject: "Proプランの請求について", folder: "inbox" },
      createdAt: hoursAgo(2),
    },
    {
      id: "audit-3",
      type: "cleanup.run",
      actor: "cron",
      ip: null,
      userAgent: null,
      detail: { mode: "preview", noreplyCandidates: 1 },
      createdAt: hoursAgo(12),
    },
  ];
}

function initState(): DemoState {
  const emails = buildSeedEmails();
  putDemoAttachment(
    "demo/invoice-2026-11.txt",
    new TextEncoder().encode(
      "Sena Mail — Demo invoice\n\nPlan: Pro (monthly)\nAmount: ¥1,200\nDate: 2026-11-30\n\nThis is a demo attachment.",
    ),
    "text/plain",
  );
  // A network-free demo attachment so the viewer works offline.
  return {
    emails,
    settings: {},
    rules: buildSeedRules(),
    audit: buildSeedAudit(),
    autoreplies: [],
    ai: new Map(),
  };
}

function getState(): DemoState {
  if (!globalStore.__senaDemoState) globalStore.__senaDemoState = initState();
  return globalStore.__senaDemoState;
}

function matchesQuery(email: EmailRecord, q: string): boolean {
  const term = q.toLowerCase();
  return (
    email.subject.toLowerCase().includes(term) ||
    email.snippet.toLowerCase().includes(term) ||
    email.textBody.toLowerCase().includes(term) ||
    email.from.address.toLowerCase().includes(term) ||
    (email.from.name ?? "").toLowerCase().includes(term) ||
    email.to.some((entry) => entry.address.toLowerCase().includes(term))
  );
}

function createRepository(): Repository {
  return {
    kind: "demo",

    async listEmails(query) {
      const state = getState();
      let rows = state.emails.filter((email) => {
        if (query.folder === "starred") return email.isStarred && email.folder !== "trash";
        return email.folder === query.folder;
      });
      if (query.mailbox) {
        rows = rows.filter((email) => email.mailbox === query.mailbox?.toLowerCase());
      }
      if (query.q && query.q.trim()) {
        rows = rows.filter((email) => matchesQuery(email, query.q!.trim()));
      }
      rows.sort((a, b) => {
        const aTime = query.folder === "drafts" ? a.updatedAt : a.receivedAt;
        const bTime = query.folder === "drafts" ? b.updatedAt : b.receivedAt;
        return bTime.localeCompare(aTime);
      });
      const total = rows.length;
      const start = (query.page - 1) * query.pageSize;
      const items = rows.slice(start, start + query.pageSize).map((email) => clone(toSummary(email)));
      return { items, total };
    },

    async searchEmails(plan) {
      const rows = getState().emails.filter((email) => {
        if (plan.folder === "starred") {
          if (!email.isStarred || email.folder === "trash") return false;
        } else if (email.folder !== plan.folder) {
          return false;
        }
        if (plan.mailbox && email.mailbox !== plan.mailbox.toLowerCase()) return false;
        if (plan.unreadOnly && email.isRead) return false;
        if (plan.starredOnly && !email.isStarred) return false;
        if (plan.hasAttachment && email.attachments.length === 0) return false;
        if (plan.dateFrom && email.receivedAt < plan.dateFrom) return false;
        if (plan.dateTo && email.receivedAt > plan.dateTo) return false;
        if (plan.keywords.trim() && !matchesQuery(email, plan.keywords.trim())) return false;
        if (
          plan.subject &&
          !email.subject.toLowerCase().includes(plan.subject.toLowerCase())
        ) {
          return false;
        }
        if (plan.from) {
          const term = plan.from.toLowerCase();
          if (
            !email.from.address.toLowerCase().includes(term) &&
            !(email.from.name ?? "").toLowerCase().includes(term)
          ) {
            return false;
          }
        }
        return true;
      });
      rows.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
      const items = rows.slice(0, plan.limit).map((email) => clone(toSummary(email)));
      return { items, total: rows.length };
    },

    async getEmail(id) {
      const email = getState().emails.find((entry) => entry.id === id);
      return email ? clone(email) : null;
    },

    async getThread(threadId) {
      return clone(
        getState()
          .emails.filter((email) => email.threadId === threadId)
          .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt)),
      );
    },

    async insertEmail(email) {
      const state = getState();
      state.emails = state.emails.filter((entry) => entry.id !== email.id);
      state.emails.push(clone(email));
      return clone(email);
    },

    async updateEmail(id, patch) {
      const state = getState();
      const index = state.emails.findIndex((entry) => entry.id === id);
      if (index === -1) return null;
      state.emails[index] = {
        ...state.emails[index],
        ...clone(patch),
        updatedAt: patch.updatedAt ?? new Date().toISOString(),
      };
      return clone(state.emails[index]);
    },

    async updateEmails(ids, patch) {
      const state = getState();
      let updated = 0;
      const idSet = new Set(ids);
      state.emails = state.emails.map((email) => {
        if (!idSet.has(email.id)) return email;
        updated += 1;
        return {
          ...email,
          ...clone(patch),
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        };
      });
      return updated;
    },

    async deleteEmails(ids) {
      const state = getState();
      const idSet = new Set(ids);
      const before = state.emails.length;
      state.emails = state.emails.filter((email) => !idSet.has(email.id));
      return before - state.emails.length;
    },

    async findByMessageId(mailbox, messageId) {
      return getState().emails.some(
        (email) =>
          email.mailbox === mailbox.toLowerCase() &&
          email.messageId !== null &&
          email.messageId === messageId,
      );
    },

    async findThreadIdByMessageId(mailbox, messageId) {
      return (
        getState().emails.find(
          (email) =>
            email.mailbox === mailbox.toLowerCase() && email.messageId === messageId,
        )?.threadId ?? null
      );
    },

    async getEmailAi(emailId) {
      const insight = getState().ai.get(emailId);
      return insight ? clone(insight) : null;
    },

    async saveEmailAi(insight) {
      getState().ai.set(insight.emailId, clone(insight));
    },

    async getCounts() {
      const state = getState();
      const counts: MailCounts = {
        inbox: 0,
        inboxByMailbox: Object.fromEntries(MAILBOXES.map((mailbox) => [mailbox.address, 0])),
        starred: 0,
        sent: 0,
        drafts: 0,
        spam: 0,
        trash: 0,
      };
      for (const email of state.emails) {
        if (email.folder === "inbox" && !email.isRead) {
          counts.inbox += 1;
          counts.inboxByMailbox[email.mailbox] = (counts.inboxByMailbox[email.mailbox] ?? 0) + 1;
        }
        if (email.isStarred && email.folder !== "trash") counts.starred += 1;
        if (email.folder === "sent") counts.sent += 1;
        if (email.folder === "drafts") counts.drafts += 1;
        if (email.folder === "spam" && !email.isRead) counts.spam += 1;
        if (email.folder === "trash") counts.trash += 1;
      }
      return counts;
    },

    async findCleanupCandidates({ before, mailbox, folders, byTrashedAt }) {
      return getState()
        .emails.filter((email) => {
          if (!folders.includes(email.folder)) return false;
          if (mailbox && email.mailbox !== mailbox.toLowerCase()) return false;
          const stamp = byTrashedAt ? email.trashedAt : email.receivedAt;
          return Boolean(stamp && stamp < before);
        })
        .map(
          (email): CleanupCandidate => ({
            id: email.id,
            mailbox: email.mailbox,
            folder: email.folder,
            subject: email.subject,
            receivedAt: email.receivedAt,
          }),
        );
    },

    async exportEmails(query: ExportQuery) {
      return clone(
        getState()
          .emails.filter((email) => {
            if (query.mailbox && email.mailbox !== query.mailbox.toLowerCase()) return false;
            if (query.from && email.receivedAt < query.from) return false;
            if (query.to && email.receivedAt > query.to) return false;
            return true;
          })
          .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
          .slice(0, query.limit),
      );
    },

    async listSettings() {
      return clone(getState().settings);
    },

    async setSetting(key, value) {
      getState().settings[key] = clone(value);
    },

    async listFilterRules() {
      return clone(
        [...getState().rules].sort(
          (a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt),
        ),
      );
    },

    async createFilterRule(input) {
      const rule: FilterRule = {
        ...clone(input),
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      getState().rules.push(rule);
      return clone(rule);
    },

    async updateFilterRule(id, patch) {
      const state = getState();
      const index = state.rules.findIndex((rule) => rule.id === id);
      if (index === -1) return null;
      state.rules[index] = { ...state.rules[index], ...clone(patch) };
      return clone(state.rules[index]);
    },

    async deleteFilterRule(id) {
      const state = getState();
      state.rules = state.rules.filter((rule) => rule.id !== id);
    },

    async logAudit(entry) {
      getState().audit.unshift({
        ...entry,
        detail: clone(entry.detail ?? {}),
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      });
      if (getState().audit.length > 1000) getState().audit.length = 1000;
    },

    async listAudit(limit, type) {
      return clone(
        getState()
          .audit.filter((entry) => (type ? entry.type === type : true))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, limit),
      );
    },

    async lastAuditAt(type, actor) {
      const entry = getState()
        .audit.filter((item) => item.type === type && item.actor === actor)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return entry?.createdAt ?? null;
    },

    async recordAutoreply(mailbox, recipient) {
      getState().autoreplies.push({
        mailbox: mailbox.toLowerCase(),
        recipient: recipient.toLowerCase(),
        sentAt: new Date().toISOString(),
      });
    },

    async lastAutoreplyAt(mailbox, recipient) {
      const entry = getState()
        .autoreplies.filter(
          (item) =>
            item.mailbox === mailbox.toLowerCase() && item.recipient === recipient.toLowerCase(),
        )
        .sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
      return entry?.sentAt ?? null;
    },
  };
}

let instance: Repository | null = null;
export function getDemoRepository(): Repository {
  if (!instance) instance = createRepository();
  return instance;
}
