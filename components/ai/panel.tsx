"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { AnimatePresence, motion } from "framer-motion";
import {
  Languages,
  Loader2,
  PenLine,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Tags,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAi } from "@/components/ai/provider";
import { useComposer } from "@/components/compose/provider";
import { cn } from "@/lib/cn";

interface AiStatus {
  configured: boolean;
  enabled: boolean;
  model: string;
  dailyLimit: number;
  backgroundDailyLimit: number;
  usage: { interactive: number; background: number };
}

const TOOL_LABELS: Record<string, string> = {
  searchMail: "メールを検索",
  readEmail: "メールを読む",
  readThread: "スレッドを読む",
  analyzeEmail: "メールを解析",
  summarizeThread: "スレッドを要約",
  translateEmail: "翻訳",
  summarizeAttachments: "添付を要約",
  createReplyDraft: "返信下書きを作成",
  createDraft: "下書きを作成",
  updateEmail: "メールを更新",
  getCounts: "件数を確認",
  createFilterRule: "フィルタを作成",
};

function toolName(part: { type: string }): string {
  return part.type.startsWith("tool-") ? part.type.slice(5) : part.type;
}

export function AiPanel() {
  const { open, setOpen, context, request, clearRequest } = useAi();
  const composer = useComposer();
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<AiStatus | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/ai/chat",
        body: {
          context: {
            emailId: context.emailId,
            folder: context.folder,
            mailbox: context.mailbox,
          },
        },
      }),
    [context.emailId, context.folder, context.mailbox],
  );

  const { messages, sendMessage, status: chatStatus, error, stop } = useChat({ transport });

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

  useEffect(() => {
    if (!request) return;
    void sendMessage({ text: request.prompt });
    clearRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 160);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const busy = chatStatus === "streaming" || chatStatus === "submitted";
  const notConfigured = status ? !status.configured || !status.enabled : false;
  const quotaLeft = status ? Math.max(0, status.dailyLimit - status.usage.interactive) : null;

  function send(text: string) {
    const value = text.trim();
    if (!value || busy) return;
    setInput("");
    void sendMessage({ text: value });
  }

  function quick(prompt: string) {
    send(prompt);
  }

  function openReply(text: string) {
    if (!context.emailId) return;
    void fetch(`/api/emails/${context.emailId}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { email?: Parameters<typeof composer.openAiReply>[0] }) => {
        if (data.email) composer.openAiReply(data.email, text);
      })
      .catch(() => undefined);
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
              onClick={() => setOpen(false)}
              aria-label="AIパネルを閉じる"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
            >
              <X size={15} strokeWidth={1.5} />
            </button>
          </header>

          <div className="shrink-0 border-b border-line px-4 py-2">
            <p className="truncate text-[10px] text-zinc-500">
              <span className="uppercase tracking-[0.14em] text-zinc-400">context</span>
              <span className="mx-1.5 text-zinc-300">/</span>
              {context.emailId
                ? context.subject || "選択中のメール"
                : `${context.folder ?? "inbox"}${context.mailbox ? ` · ${context.mailbox}` : ""}`}
            </p>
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

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col justify-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-[5px] border border-line">
                  <Sparkles size={15} strokeWidth={1.25} />
                </div>
                <h2 className="mt-4 text-[14px] font-medium tracking-tight">
                  メールの仕事を任せてください
                </h2>
                <p className="mt-1.5 text-[11px] leading-5 text-muted">
                  検索・要約・返信下書き・仕分け・翻訳まで、実際のメールを読んで実行します。送信は行いません。
                </p>
                <div className="mt-5 flex flex-wrap gap-1.5">
                  {context.emailId ? (
                    <>
                      <QuickAction icon={Sparkles} onClick={() => quick("このメールを3行で要約して。重要ポイントと必要な対応も教えて。")}>
                        要約
                      </QuickAction>
                      <QuickAction icon={PenLine} onClick={() => quick("このメールへの返信下書きを作成して。宛先は差出人、件名は Re: のまま。")}>
                        返信案
                      </QuickAction>
                      <QuickAction icon={ShieldAlert} onClick={() => quick("このメールが迷惑メールかフィッシングかを判定して。根拠も示して。")}>
                        迷惑判定
                      </QuickAction>
                      <QuickAction icon={Languages} onClick={() => quick("このメールを日本語に翻訳して。")}>
                        翻訳
                      </QuickAction>
                      <QuickAction icon={Tags} onClick={() => quick("このメールに適切なタグを付けて、優先度も判定して。")}>
                        タグ付け
                      </QuickAction>
                    </>
                  ) : (
                    <QuickAction icon={Search} onClick={() => quick("未返信の問い合わせメールを探して。")}>
                      未返信を検索
                    </QuickAction>
                  )}
                  <QuickAction icon={Search} onClick={() => quick("先週届いた請求書・領収書を検索して。")}>
                    請求書を検索
                  </QuickAction>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {messages.map((message) => (
                  <Message key={message.id} message={message} onOpenReply={openReply} />
                ))}
                {busy ? (
                  <p className="flex items-center gap-2 text-[10px] text-zinc-400">
                    <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />
                    考えています…
                  </p>
                ) : null}
              </div>
            )}
          </div>

          {error ? (
            <div className="shrink-0 border-t border-line bg-hover px-4 py-2 text-[10px] leading-4 text-zinc-600">
              {humanizeAiError(error)}
            </div>
          ) : null}

          <div className="shrink-0 border-t border-line px-3 py-3">
            <div className="flex items-end gap-2 rounded-[5px] border border-line px-2.5 py-2 focus-within:border-zinc-400">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send(input);
                  }
                }}
                rows={1}
                placeholder={notConfigured ? "AI の設定待ちです" : "Sena AI に依頼…"}
                disabled={notConfigured}
                aria-label="Sena AI へのメッセージ"
                className="max-h-32 min-h-[22px] flex-1 resize-none bg-transparent text-[12px] leading-5 outline-none placeholder:text-zinc-400 disabled:opacity-60"
              />
              {busy ? (
                <button
                  type="button"
                  onClick={() => stop()}
                  aria-label="生成を停止"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-zinc-500 hover:bg-selected hover:text-ink"
                >
                  <Square size={12} strokeWidth={1.5} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => send(input)}
                  disabled={!input.trim() || notConfigured}
                  aria-label="送信"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] bg-ink text-white transition-opacity hover:opacity-85 disabled:opacity-30"
                >
                  <Send size={12} strokeWidth={1.5} />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[9px] text-zinc-400">
              <span>下書きのみ · 送信は承認制</span>
              {quotaLeft !== null ? (
                <span className="tabular-nums">
                  今日 {quotaLeft} / {status?.dailyLimit}
                </span>
              ) : null}
            </div>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

function Message({
  message,
  onOpenReply,
}: {
  message: UIMessage;
  onOpenReply: (text: string) => void;
}) {
  const isUser = message.role === "user";
  const replyText = extractReply(message);

  return (
    <div className={cn("flex flex-col", isUser ? "items-end" : "items-start")}>
      <span className="mb-1.5 text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">
        {isUser ? "you" : "sena ai"}
      </span>
      <div
        className={cn(
          "max-w-full whitespace-pre-wrap break-words text-[12px] leading-6",
          isUser
            ? "rounded-[5px] border border-line bg-hover px-3 py-2 text-ink"
            : "text-zinc-700",
        )}
      >
        {message.parts.map((part, index) => {
          if (part.type === "text") {
            return <span key={`${message.id}-${index}`}>{part.text}</span>;
          }
          if (part.type.startsWith("tool-")) {
            const name = toolName(part);
            const state = (part as unknown as { state?: string }).state;
            return (
              <span
                key={`${message.id}-${index}`}
                className="my-1 flex items-center gap-1.5 text-[10px] text-zinc-400"
              >
                <Loader2
                  size={10}
                  strokeWidth={1.5}
                  className={state === "output-available" ? "opacity-0" : "animate-spin"}
                />
                {TOOL_LABELS[name] ?? `ツール: ${name}`}
                {state === "output-available" ? " · 完了" : " · 実行中"}
              </span>
            );
          }
          return null;
        })}
      </div>
      {replyText ? (
        <button
          type="button"
          onClick={() => onOpenReply(replyText)}
          className="mt-2 flex h-7 items-center gap-1.5 rounded-[4px] border border-line px-2.5 text-[10px] text-zinc-600 hover:bg-hover hover:text-ink"
        >
          <PenLine size={11} strokeWidth={1.5} />
          返信を開く
        </button>
      ) : null}
    </div>
  );
}

function extractReply(message: UIMessage): string | null {
  for (const part of message.parts) {
    if (part.type !== "tool-createReplyDraft") continue;
    const output = (part as unknown as { output?: { text?: string } }).output;
    if (output && typeof output.text === "string" && output.text.trim()) return output.text;
  }
  return null;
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

function humanizeAiError(error: Error): string {
  const message = error.message ?? "";
  if (/503|not configured|GEMINI|API key|api_key_invalid/i.test(message)) {
    return "AI が未設定か、APIキーが無効です。Vercel の GEMINI_API_KEY を確認してください。";
  }
  if (/429|quota|rate/i.test(message)) {
    return "無料枠の上限に達しました。少し待つか、設定で上限を確認してください。";
  }
  return "AI の応答に失敗しました。もう一度お試しください。";
}
