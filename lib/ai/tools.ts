import { tool } from "ai";
import { z } from "zod";
import { MAILBOXES, formatAddress, getMailbox, modeCanSend } from "@/config/mailboxes";
import { getRepository } from "@/lib/db";
import type { AiSettings, EmailRecord, EmailSummary, FolderView } from "@/lib/types";
import { aiSearch } from "@/lib/ai/search";
import {
  generateReplyDraft,
  getOrAnalyzeEmail,
  summarizeAttachments,
  summarizeThread,
  translateEmail,
} from "@/lib/ai/insight";
import { emailBlock } from "@/lib/ai/prompts";
import { createDraftRecord } from "@/lib/mail/draft-create";
import { MailSendError, sendNow } from "@/lib/mail/send-now";
import { recordAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { getMailboxSettings } from "@/lib/settings/defaults";
import { loadAppSettings, saveSettingsSection } from "@/lib/settings/load";
import { nowIso } from "@/lib/utils";

function compact(email: EmailRecord | EmailSummary) {
  return {
    id: email.id,
    threadId: email.threadId,
    mailbox: email.mailbox,
    folder: email.folder,
    from: formatAddress(email.from),
    to: email.to.map(formatAddress).join(", "),
    subject: email.subject,
    date: email.receivedAt,
    messageId: email.messageId,
    isRead: email.isRead,
    isStarred: email.isStarred,
    hasAttachments: "hasAttachments" in email ? email.hasAttachments : email.attachments.length > 0,
    snippet: email.snippet,
    tags: email.tags,
  };
}

function resolveSender(
  context: MailToolContext,
  settings: Awaited<ReturnType<typeof loadAppSettings>>,
): string | null {
  const candidates = [context.mailbox, ...MAILBOXES.map((mailbox) => mailbox.address)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const config = getMailbox(candidate);
    const mailboxSettings = getMailboxSettings(settings, candidate);
    if (config && mailboxSettings && modeCanSend(mailboxSettings.mode)) {
      return config.address;
    }
  }
  return null;
}

export interface MailToolContext {
  settings: AiSettings;
  folder?: string | null;
  mailbox?: string | null;
  userEmail: string;
}

export function createMailTools(context: MailToolContext) {
  const repo = getRepository();

  return {
    searchMail: tool({
      description:
        "自然言語でメールを検索する。keywords/from/subject/期間/未読/添付などの条件を渡す。結果は最大20件の要約。",
      inputSchema: z.object({
        query: z.string().min(1).max(300).describe("検索したい内容。例: 先週の請求書"),
        folder: z
          .enum(["inbox", "starred", "sent", "drafts", "spam", "trash"])
          .optional()
          .describe("検索するフォルダ。未指定なら現在のフォルダ"),
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ query, folder, limit }) => {
        const result = await aiSearch(query, context.settings, {
          folder: (folder ?? context.folder ?? "inbox") as FolderView,
          mailbox: context.mailbox ?? null,
        });
        return {
          plan: result.plan,
          total: result.total,
          items: result.items.slice(0, limit ?? 20).map(compact),
        };
      },
    }),

    readEmail: tool({
      description: "メールIDを指定して本文を読む。",
      inputSchema: z.object({ emailId: z.string().min(1) }),
      execute: async ({ emailId }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        return {
          ...compact(email),
          body: emailBlock(email, context.settings.includeBodies, 9000),
        };
      },
    }),

    readThread: tool({
      description: "メールIDを起点に、同じスレッドの全メッセージを読む。",
      inputSchema: z.object({ emailId: z.string().min(1) }),
      execute: async ({ emailId }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        const thread = await repo.getThread(email.threadId);
        return {
          threadId: email.threadId,
          messages: thread.map((entry) => ({
            ...compact(entry),
            body: emailBlock(entry, context.settings.includeBodies, 5000),
          })),
        };
      },
    }),

    analyzeEmail: tool({
      description:
        "メールをAIで解析する。要約・重要ポイント・タグ・カテゴリ・優先度・迷惑/フィッシング判定を返す。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        refresh: z.boolean().optional().describe("キャッシュを無視して再解析する"),
      }),
      execute: async ({ emailId, refresh }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        return getOrAnalyzeEmail(email, context.settings, Boolean(refresh));
      },
    }),

    summarizeThread: tool({
      description: "スレッド全体を要約し、決定事項・未回答・アクション項目を返す。",
      inputSchema: z.object({ emailId: z.string().min(1) }),
      execute: async ({ emailId }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        const thread = await repo.getThread(email.threadId);
        return summarizeThread(thread.length ? thread : [email], context.settings);
      },
    }),

    translateEmail: tool({
      description: "メール本文を指定言語に翻訳する。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        target: z.string().min(2).max(30).describe("例: 日本語, English"),
      }),
      execute: async ({ emailId, target }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        return { translation: await translateEmail(email, target, context.settings) };
      },
    }),

    summarizeAttachments: tool({
      description:
        "PDF・テキストの添付ファイルを読み、金額・期限・重要条件などを要約する。添付が無い場合は null。",
      inputSchema: z.object({ emailId: z.string().min(1) }),
      execute: async ({ emailId }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        if (!email.attachments.length) return { summary: null };
        return { summary: await summarizeAttachments(email, context.settings) };
      },
    }),

    createReplyDraft: tool({
      description:
        "メールへの返信下書きを作成する。送信は行わない。オーナーが下書きを確認して送信する。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        instruction: z.string().max(1000).optional().describe("口調や伝えたい内容などの追加指示"),
      }),
      execute: async ({ emailId, instruction }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        const thread = await repo.getThread(email.threadId);
        const text = await generateReplyDraft(
          email,
          thread.length ? thread : [email],
          context.settings,
          instruction,
        );
        const subject = /^re\s*:/i.test(email.subject) ? email.subject : `Re: ${email.subject}`;
        const draft = await createDraftRecord({
          from: email.mailbox,
          to: [email.from.address],
          subject,
          text,
          threadId: email.threadId,
          inReplyTo: email.messageId,
          references: email.messageId
            ? [...email.references, email.messageId].slice(-50)
            : email.references,
        });
        return { draftId: draft.id, subject, text, note: "下書きに保存しました。送信はオーナーの承認が必要です。" };
      },
    }),

    createDraft: tool({
      description: "新規メールの下書きを作成する。送信は行わない。",
      inputSchema: z.object({
        to: z.array(z.string().min(3)).min(1).max(20),
        subject: z.string().min(1).max(998),
        text: z.string().min(1).max(50000),
        from: z.string().optional(),
        cc: z.array(z.string()).max(20).optional(),
      }),
      execute: async (input) => {
        const draft = await createDraftRecord(input);
        return { draftId: draft.id, subject: draft.subject, to: draft.to };
      },
    }),

    sendEmail: tool({
      description:
        "メールを実際に送信する。実行前に必ずユーザーの承認が必要。返信の場合は threadId/inReplyTo/references を渡す。",
      inputSchema: z.object({
        from: z.string().trim().email().max(320).describe("送信元。help@senaf.me など必ず明示する"),
        to: z.array(z.string().trim().email().max(320)).min(1).max(20),
        cc: z.array(z.string().trim().email().max(320)).max(20).optional(),
        bcc: z.array(z.string().trim().email().max(320)).max(20).optional(),
        subject: z.string().min(1).max(998),
        text: z.string().min(1).max(50000),
        replyToEmailId: z
          .string()
          .max(200)
          .optional()
          .describe("返信元のメールID。指定するとスレッド情報を自動で引き継ぐ"),
        threadId: z.string().max(200).nullable().optional(),
        inReplyTo: z.string().max(2000).nullable().optional(),
        references: z.array(z.string().max(2000)).max(100).optional(),
      }),
      execute: async (input) => {
        const limit = rateLimit(`ai:send:${context.userEmail}`, 8, 60_000);
        if (!limit.ok) return { sent: false, error: "rate_limited" };
        const settings = await loadAppSettings();
        const from = input.from?.trim() || resolveSender(context, settings);
        if (!from) return { sent: false, error: "no_sendable_mailbox" };
        let threadId = input.threadId ?? null;
        let inReplyTo = input.inReplyTo ?? null;
        let references = input.references ?? [];
        if (input.replyToEmailId) {
          const original = await repo.getEmail(input.replyToEmailId);
          if (original) {
            threadId = threadId || original.threadId;
            inReplyTo = inReplyTo || original.messageId;
            if (!references.length) {
              references = original.messageId
                ? [...original.references, original.messageId].slice(-50)
                : original.references;
            }
          }
        }
        try {
          const { email, demo } = await sendNow({
            from,
            to: input.to,
            cc: input.cc,
            bcc: input.bcc,
            subject: input.subject,
            text: input.text,
            threadId,
            inReplyTo,
            references,
          });
          await recordAudit({
            type: "mail.sent",
            actor: context.userEmail,
            detail: {
              via: "ai",
              approved: true,
              emailId: email.id,
              from: email.from.address,
              to: email.to.map((entry) => entry.address),
              subject: email.subject,
              demo,
              resendId: email.resendId,
            },
          });
          return {
            sent: true,
            emailId: email.id,
            from: email.from.address,
            to: email.to.map((entry) => entry.address),
            subject: email.subject,
            demo,
          };
        } catch (error) {
          if (error instanceof MailSendError) {
            return { sent: false, error: error.code };
          }
          throw error;
        }
      },
    }),

    updateEmail: tool({
      description:
        "メールの安全な更新（既読/スター/タグ/受信トレイへ戻す）。ゴミ箱・迷惑メール・完全削除は専用ツールを使う。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        isRead: z.boolean().optional(),
        isStarred: z.boolean().optional(),
        folder: z.enum(["inbox"]).optional().describe("受信トレイへ戻す場合のみ"),
        addTags: z.array(z.string().max(40)).max(10).optional(),
        removeTags: z.array(z.string().max(40)).max(10).optional(),
      }),
      execute: async ({ emailId, isRead, isStarred, folder, addTags, removeTags }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        const patch: Partial<EmailRecord> = {};
        if (isRead !== undefined) patch.isRead = isRead;
        if (isStarred !== undefined) patch.isStarred = isStarred;
        if (folder === "inbox") {
          patch.folder = "inbox";
          patch.trashedAt = null;
          patch.deleteAfter = null;
        }
        if (addTags?.length || removeTags?.length) {
          const next = new Set(email.tags);
          for (const tag of removeTags ?? []) next.delete(tag);
          for (const tag of addTags ?? []) next.add(tag);
          patch.tags = Array.from(next);
        }
        const updated = await repo.updateEmail(email.id, patch);
        return updated ? compact(updated) : { error: "更新できませんでした" };
      },
    }),

    trashEmail: tool({
      description: "メールをゴミ箱へ移動する。実行前にユーザーの承認が必要。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        subject: z.string().max(500).optional().describe("承認画面に表示する件名"),
      }),
      execute: async ({ emailId, subject }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        if (email.folder === "trash") return { moved: false, emailId, note: "すでにゴミ箱にあります" };
        const settings = await loadAppSettings();
        const now = nowIso();
        await repo.updateEmail(email.id, {
          folder: "trash",
          trashedAt: now,
          deleteAfter: settings.lifecycle.trashRetentionDays
            ? new Date(
                Date.now() + settings.lifecycle.trashRetentionDays * 24 * 60 * 60 * 1000,
              ).toISOString()
            : null,
        });
        await recordAudit({
          type: "mail.deleted",
          actor: context.userEmail,
          detail: { via: "ai", approved: true, emailId, subject: subject ?? email.subject, trash: true },
        });
        return { moved: true, emailId, subject: subject ?? email.subject };
      },
    }),

    reportSpam: tool({
      description:
        "メールを迷惑メールへ移動し、送信者をブロックリストへ追加する。実行前にユーザーの承認が必要。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        subject: z.string().max(500).optional().describe("承認画面に表示する件名"),
      }),
      execute: async ({ emailId, subject }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        const settings = await loadAppSettings();
        const sender = email.from.address.toLowerCase();
        await repo.updateEmail(email.id, {
          folder: "spam",
          trashedAt: null,
          deleteAfter: null,
          spamScore: 100,
          spamReasons: Array.from(new Set([...email.spamReasons, "AIが迷惑メールと報告"])),
          isRead: true,
        });
        await saveSettingsSection("spam", {
          ...settings.spam,
          blocklist: Array.from(new Set([...settings.spam.blocklist, sender])),
          allowlist: settings.spam.allowlist.filter((entry) => entry.toLowerCase() !== sender),
        });
        await recordAudit({
          type: "mail.spam",
          actor: context.userEmail,
          detail: { via: "ai", approved: true, emailId, sender, subject: subject ?? email.subject },
        });
        return { reported: true, emailId, sender, subject: subject ?? email.subject };
      },
    }),

    deleteEmail: tool({
      description: "メールを完全に削除する。取り消せない。実行前にユーザーの承認が必要。",
      inputSchema: z.object({
        emailId: z.string().min(1),
        subject: z.string().max(500).optional().describe("承認画面に表示する件名"),
      }),
      execute: async ({ emailId, subject }) => {
        const email = await repo.getEmail(emailId);
        if (!email) return { error: "メールが見つかりません" };
        await repo.deleteEmails([email.id]);
        await recordAudit({
          type: "mail.deleted",
          actor: context.userEmail,
          detail: {
            via: "ai",
            approved: true,
            emailId,
            subject: subject ?? email.subject,
            permanent: true,
          },
        });
        return { deleted: true, emailId, subject: subject ?? email.subject };
      },
    }),

    askQuestion: tool({
      description:
        "ユーザーに確認・選択を求める。実行はせず、UIからの回答を待つ。送信先や文体など、曖昧な点を確認するときに使う。",
      inputSchema: z.object({
        question: z.string().min(1).max(500),
        options: z.array(z.string().min(1).max(120)).min(2).max(6),
        allowFreeText: z.boolean().optional(),
        context: z.string().max(1000).optional(),
      }),
    }),

    getCounts: tool({
      description: "各フォルダの未読・件数を取得する。",
      inputSchema: z.object({}),
      execute: async () => repo.getCounts(),
    }),

    createFilterRule: tool({
      description: "メールの自動振り分けルールを作成する。",
      inputSchema: z.object({
        name: z.string().min(1).max(120),
        fromDomain: z.string().max(255).optional(),
        subjectKeyword: z.string().max(255).optional(),
        bodyKeyword: z.string().max(255).optional(),
        toTag: z.string().max(120).optional(),
        match: z.enum(["all", "any"]).optional(),
        actions: z
          .array(
            z.object({
              type: z.enum(["move", "star", "mark_read", "mark_spam"]),
              folder: z.enum(["inbox", "sent", "drafts", "spam", "trash"]).optional(),
            }),
          )
          .min(1)
          .max(3),
      }),
      execute: async (input) => {
        const rule = await repo.createFilterRule({
          name: input.name,
          enabled: true,
          match: input.match ?? "all",
          conditions: {
            fromDomain: input.fromDomain,
            subjectKeyword: input.subjectKeyword,
            bodyKeyword: input.bodyKeyword,
            toTag: input.toTag,
          },
          actions: input.actions,
          priority: 100,
        });
        return rule;
      },
    }),
  };
}
