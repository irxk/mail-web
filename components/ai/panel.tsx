"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Languages,
  Maximize2,
  PenLine,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Tags,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AiChat } from "@/components/ai/chat";
import { useAi } from "@/components/ai/provider";

interface AiStatus {
  configured: boolean;
  enabled: boolean;
  model: string;
  dailyLimit: number;
  backgroundDailyLimit: number;
  usage: { interactive: number; background: number };
}

export function AiPanel() {
  const { open, setOpen, context, request, clearRequest, ask } = useAi();
  const router = useRouter();
  const [status, setStatus] = useState<AiStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetch("/api/ai/status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { ok?: boolean } & AiStatus) => {
        if (!cancelled && data.ok) setStatus(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open]);

  const notConfigured = status ? !status.configured || !status.enabled : false;
  const quotaLeft = status ? Math.max(0, status.dailyLimit - status.usage.interactive) : null;

  function openFullPage() {
    const params = new URLSearchParams();
    if (context.emailId) params.set("emailId", context.emailId);
    if (context.subject) params.set("subject", context.subject);
    if (context.folder) params.set("folder", context.folder);
    if (context.mailbox) params.set("mailbox", context.mailbox);
    setOpen(false);
    router.push(`/ai${params.toString() ? `?${params.toString()}` : ""}`);
  }

  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          key="ai-panel"
          initial={{ x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 24, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          aria-label="Sena AI"
          className="fixed bottom-0 left-0 right-0 top-14 z-40 flex flex-col border-line bg-white sm:left-auto sm:w-[392px] sm:border-l"
        >
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
            <Sparkles size={14} strokeWidth={1.5} className="text-zinc-400" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium leading-none tracking-tight">Sena AI</p>
              <p className="mt-1 truncate text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                {status?.configured ? status.model : "gemini · free tier"}
              </p>
            </div>
            <button
              type="button"
              onClick={openFullPage}
              aria-label="AIタブで開く"
              title="AIタブで開く"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
            >
              <Maximize2 size={13} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="AIパネルを閉じる"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
            >
              <X size={15} strokeWidth={1.5} />
            </button>
          </header>

          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2">
            <p className="min-w-0 truncate text-[10px] text-zinc-500">
              <span className="uppercase tracking-[0.14em] text-zinc-400">context</span>
              <span className="mx-1.5 text-zinc-300">/</span>
              {context.emailId
                ? context.subject || "選択中のメール"
                : `${context.folder ?? "inbox"}${context.mailbox ? ` · ${context.mailbox}` : ""}`}
            </p>
            {quotaLeft !== null ? (
              <span className="shrink-0 text-[9px] tabular-nums text-zinc-400">
                今日 {quotaLeft} / {status?.dailyLimit}
              </span>
            ) : null}
          </div>

          {notConfigured ? (
            <div className="shrink-0 border-b border-line bg-hover px-4 py-2.5 text-[10px] leading-4 text-zinc-500">
              {status && !status.enabled ? (
                <>AI は設定で無効になっています。設定 → Sena AI で有効にしてください。</>
              ) : (
                <>
                  AI はまだ有効化されていません。Vercel の環境変数に
                  <span className="mx-1 font-medium text-ink">GEMINI_API_KEY</span>
                  を追加して再デプロイしてください。無料枠で動作します。
                </>
              )}
            </div>
          ) : null}

          <AiChat
            context={context}
            request={request}
            onRequestConsumed={clearRequest}
            disabled={notConfigured}
            disabledMessage="AI の設定待ちです"
            emptyState={
              <PanelEmptyState hasEmail={Boolean(context.emailId)} ask={ask} />
            }
          />
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

function PanelEmptyState({
  hasEmail,
  ask,
}: {
  hasEmail: boolean;
  ask: (prompt: string) => void;
}) {
  return (
    <>
      <div className="flex h-9 w-9 items-center justify-center rounded-[5px] border border-line">
        <Sparkles size={15} strokeWidth={1.25} />
      </div>
      <h2 className="mt-4 text-[14px] font-medium tracking-tight">
        メールの仕事を任せてください
      </h2>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        検索・要約・返信下書き・仕分け・翻訳まで、実際のメールを読んで実行します。送信は必ず承認制です。
      </p>
      <div className="mt-5 flex flex-wrap gap-1.5">
        {hasEmail ? (
          <>
            <QuickAction
              icon={Sparkles}
              onClick={() => ask("このメールを3行で要約して。重要ポイントと必要な対応も教えて。")}
            >
              要約
            </QuickAction>
            <QuickAction
              icon={PenLine}
              onClick={() =>
                ask("このメールへの返信下書きを作成して。宛先は差出人、件名は Re: のまま。")
              }
            >
              返信案
            </QuickAction>
            <QuickAction
              icon={Send}
              onClick={() =>
                ask("このメールへの返信を作成し、sendEmail で送信してください。送信前に必ず承認を求めてください。")
              }
            >
              返信を送信
            </QuickAction>
            <QuickAction
              icon={ShieldAlert}
              onClick={() =>
                ask("このメールが迷惑メールかフィッシングかを判定して。根拠も示して。")
              }
            >
              迷惑判定
            </QuickAction>
            <QuickAction
              icon={Languages}
              onClick={() => ask("このメールを日本語に翻訳して。")}
            >
              翻訳
            </QuickAction>
            <QuickAction
              icon={Tags}
              onClick={() => ask("このメールに適切なタグを付けて、優先度も判定して。")}
            >
              タグ付け
            </QuickAction>
          </>
        ) : (
          <>
            <QuickAction
              icon={Search}
              onClick={() => ask("未返信の問い合わせメールを探して。")}
            >
              未返信を検索
            </QuickAction>
            <QuickAction
              icon={Send}
              onClick={() =>
                ask(
                  "新しいメールを送りたいです。まず askQuestion で宛先・件名・本文の希望を確認して、内容を提示してから sendEmail で承認を求めてください。",
                )
              }
            >
              メールを送る
            </QuickAction>
          </>
        )}
        <QuickAction
          icon={Search}
          onClick={() => ask("先週届いた請求書・領収書を検索して。")}
        >
          請求書を検索
        </QuickAction>
      </div>
    </>
  );
}

function QuickAction({
  icon: Icon,
  onClick,
  children,
}: {
  icon: typeof Sparkles;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-[4px] border border-line px-2.5 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
    >
      <Icon size={11} strokeWidth={1.5} />
      {children}
    </button>
  );
}
