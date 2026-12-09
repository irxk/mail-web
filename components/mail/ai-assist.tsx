"use client";

import { Loader2, Languages, MessagesSquare, Paperclip, PenLine, ShieldAlert, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useComposer } from "@/components/compose/provider";
import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/cn";
import type { EmailAiInsight, EmailRecord } from "@/lib/types";

type Action = "summarize" | "reply" | "translate" | "attachments" | "spam" | "thread";

interface ThreadSummary {
  summary: string;
  decisions: string[];
  openQuestions: string[];
  actionItems: string[];
}

const CATEGORY_LABELS: Record<string, string> = {
  inquiry: "問い合わせ",
  support: "サポート",
  invoice: "請求・領収書",
  notification: "通知",
  newsletter: "配信",
  personal: "個人",
  transaction: "取引",
  spam: "迷惑",
  other: "その他",
};

const VERDICT_LABELS: Record<string, string> = {
  clean: "問題なし",
  suspicious: "要注意",
  spam: "迷惑メール",
  phishing: "フィッシングの疑い",
};

export function AiAssist({ email, thread }: { email: EmailRecord; thread: EmailRecord[] }) {
  const composer = useComposer();
  const { toast } = useToast();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [insight, setInsight] = useState<EmailAiInsight | null>(null);
  const [threadSummary, setThreadSummary] = useState<ThreadSummary | null>(null);
  const [translation, setTranslation] = useState<{ text: string; target: string } | null>(null);
  const [attachmentSummary, setAttachmentSummary] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);

  const hasAttachments = email.attachments.length > 0;
  const target = useMemo(
    () =>
      /[\u3040-\u30ff\u4e00-\u9fff]/.test(`${email.subject} ${email.textBody}`)
        ? "English"
        : "日本語",
    [email.subject, email.textBody],
  );

  useEffect(() => {
    setInsight(null);
    setThreadSummary(null);
    setTranslation(null);
    setAttachmentSummary(null);
    let cancelled = false;
    fetch(`/api/ai/insight?emailId=${encodeURIComponent(email.id)}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { ok?: boolean; insight?: EmailAiInsight | null; configured?: boolean }) => {
        if (cancelled || !data.ok) return;
        setConfigured(Boolean(data.configured));
        if (data.insight) setInsight(data.insight);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [email.id]);

  async function run(action: Action) {
    if (busy) return;
    setBusy(action);
    try {
      const response = await fetch("/api/ai/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          emailId: email.id,
          language: target,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        insight?: EmailAiInsight;
        summary?: ThreadSummary;
        text?: string;
        translation?: string;
        target?: string;
        attachmentSummary?: string | null;
      };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "ai_failed");

      if (action === "summarize" || action === "spam") {
        if (data.insight) setInsight(data.insight);
        if (action === "spam" && data.insight) {
          toast(
            `AI判定: ${VERDICT_LABELS[data.insight.spamVerdict] ?? data.insight.spamVerdict}`,
          );
        }
      } else if (action === "reply" && data.text) {
        composer.openAiReply(email, data.text);
        toast("AI が返信下書きを作成しました");
      } else if (action === "translate" && data.translation) {
        setTranslation({ text: data.translation, target: data.target ?? target });
      } else if (action === "attachments") {
        if (data.attachmentSummary) setAttachmentSummary(data.attachmentSummary);
        else toast("要約できる添付がありません", "error");
      } else if (action === "thread" && data.summary) {
        setThreadSummary(data.summary);
      }
    } catch (error) {
      const code = error instanceof Error ? error.message : "ai_failed";
      if (code === "ai_not_configured") {
        setConfigured(false);
        toast("AI が未設定です。GEMINI_API_KEY を設定してください。", "error");
      } else if (code === "ai_quota_exceeded") {
        toast("無料枠の上限に達しました。少し待ってください。", "error");
      } else {
        toast("AI の実行に失敗しました", "error");
      }
    } finally {
      setBusy(null);
    }
  }

  if (configured === false) return null;

  return (
    <div className="mt-3">
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto">
        <span className="mr-1 shrink-0 text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">
          ai
        </span>
        <ActionButton
          icon={Sparkles}
          label="要約"
          busy={busy === "summarize"}
          onClick={() => void run("summarize")}
        />
        <ActionButton
          icon={PenLine}
          label="返信案"
          busy={busy === "reply"}
          onClick={() => void run("reply")}
        />
        <ActionButton
          icon={MessagesSquare}
          label="スレッド要約"
          busy={busy === "thread"}
          onClick={() => void run("thread")}
        />
        <ActionButton
          icon={Languages}
          label={`翻訳 (${target})`}
          busy={busy === "translate"}
          onClick={() => void run("translate")}
        />
        {hasAttachments ? (
          <ActionButton
            icon={Paperclip}
            label="添付要約"
            busy={busy === "attachments"}
            onClick={() => void run("attachments")}
          />
        ) : null}
        <ActionButton
          icon={ShieldAlert}
          label="迷惑判定"
          busy={busy === "spam"}
          onClick={() => void run("spam")}
        />
      </div>

      {insight ? (
        <div className="mt-2 rounded-[4px] border border-line bg-hover px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">
              ai summary
            </span>
            <Chip>{CATEGORY_LABELS[insight.category] ?? insight.category}</Chip>
            <Chip>{insight.priority === "high" ? "優先: 高" : insight.priority === "low" ? "優先: 低" : "優先: 通常"}</Chip>
            {insight.spamVerdict !== "clean" ? (
              <Chip>{VERDICT_LABELS[insight.spamVerdict] ?? insight.spamVerdict}</Chip>
            ) : null}
            {insight.tags.slice(0, 5).map((tag) => (
              <Chip key={tag}>#{tag}</Chip>
            ))}
          </div>
          <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-5 text-zinc-700">
            {insight.summary}
          </p>
          {insight.keyPoints.length ? (
            <ul className="mt-1.5 space-y-0.5">
              {insight.keyPoints.map((point) => (
                <li key={point} className="flex gap-1.5 text-[10px] leading-4 text-muted">
                  <span aria-hidden="true" className="text-zinc-300">
                    ·
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {insight.attachmentSummary ? (
            <p className="mt-1.5 border-t border-line pt-1.5 text-[10px] leading-4 text-muted">
              添付: {insight.attachmentSummary}
            </p>
          ) : null}
        </div>
      ) : null}

      {threadSummary ? (
        <ResultBlock title="thread summary" onClose={() => setThreadSummary(null)}>
          <p className="whitespace-pre-wrap text-[11px] leading-5 text-zinc-700">
            {threadSummary.summary}
          </p>
          {threadSummary.actionItems.length ? (
            <ul className="mt-1.5 space-y-0.5">
              {threadSummary.actionItems.map((item) => (
                <li key={item} className="text-[10px] leading-4 text-muted">
                  ・{item}
                </li>
              ))}
            </ul>
          ) : null}
          {threadSummary.openQuestions.length ? (
            <p className="mt-1.5 text-[10px] leading-4 text-zinc-400">
              未回答: {threadSummary.openQuestions.join(" / ")}
            </p>
          ) : null}
        </ResultBlock>
      ) : null}

      {translation ? (
        <ResultBlock
          title={`translation · ${translation.target}`}
          onClose={() => setTranslation(null)}
        >
          <p className="whitespace-pre-wrap text-[11px] leading-5 text-zinc-700">
            {translation.text}
          </p>
        </ResultBlock>
      ) : null}

      {attachmentSummary ? (
        <ResultBlock title="attachment summary" onClose={() => setAttachmentSummary(null)}>
          <p className="whitespace-pre-wrap text-[11px] leading-5 text-zinc-700">
            {attachmentSummary}
          </p>
        </ResultBlock>
      ) : null}
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-[2px] border border-line bg-white px-1.5 py-[1px] text-[8.5px] text-zinc-500">
      {children}
    </span>
  );
}

function ActionButton({
  icon: Icon,
  label,
  busy,
  onClick,
}: {
  icon: typeof Sparkles;
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={cn(
        "flex h-6 shrink-0 items-center gap-1 rounded-[3px] px-1.5 text-[9.5px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink",
        busy ? "opacity-60" : "",
      )}
    >
      {busy ? (
        <Loader2 size={10} strokeWidth={1.5} className="animate-spin" />
      ) : (
        <Icon size={10} strokeWidth={1.5} />
      )}
      {label}
    </button>
  );
}

function ResultBlock({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-2 rounded-[4px] border border-line px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">{title}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="flex h-5 w-5 items-center justify-center rounded-[2px] text-zinc-400 hover:bg-selected hover:text-ink"
        >
          <X size={10} strokeWidth={1.5} />
        </button>
      </div>
      <div className="mt-1 max-h-64 overflow-y-auto">{children}</div>
    </div>
  );
}
