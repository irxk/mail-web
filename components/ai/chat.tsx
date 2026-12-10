"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import {
  Check,
  HelpCircle,
  Loader2,
  PenLine,
  Send,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AiUiContext } from "@/components/ai/provider";
import { useComposer } from "@/components/compose/provider";
import { cn } from "@/lib/cn";

export interface AiChatProps {
  context: AiUiContext;
  initialMessages?: UIMessage[];
  request?: { id: number; prompt: string } | null;
  onRequestConsumed?: () => void;
  onMessagesChange?: (messages: UIMessage[]) => void;
  onStatusChange?: (status: "idle" | "streaming" | "error") => void;
  onFirstUserText?: (text: string) => void;
  emptyState?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  disabledMessage?: string;
  className?: string;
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
  sendEmail: "メールを送信",
  trashEmail: "ゴミ箱へ移動",
  reportSpam: "迷惑メールとして報告",
  deleteEmail: "完全に削除",
  askQuestion: "確認",
  updateEmail: "メールを更新",
  getCounts: "件数を確認",
  createFilterRule: "フィルタを作成",
};

function toolName(part: { type: string }): string {
  return part.type.startsWith("tool-") ? part.type.slice(5) : part.type;
}

export function AiChat({
  context,
  initialMessages,
  request,
  onRequestConsumed,
  onMessagesChange,
  onStatusChange,
  onFirstUserText,
  emptyState,
  placeholder = "Sena AI に依頼…",
  disabled = false,
  disabledMessage,
  className,
}: AiChatProps) {
  const composer = useComposer();
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titledRef = useRef(false);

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

  const {
    messages,
    sendMessage,
    status: chatStatus,
    error,
    stop,
    addToolApprovalResponse,
    addToolOutput,
  } = useChat({
    transport,
    messages: initialMessages,
    sendAutomaticallyWhen: ({ messages }) =>
      lastAssistantMessageIsCompleteWithApprovalResponses({ messages }) ||
      lastAssistantMessageIsCompleteWithToolCalls({ messages }),
  });

  useEffect(() => {
    if (!request) return;
    void sendMessage({ text: request.prompt });
    onRequestConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  useEffect(() => {
    if (!onMessagesChange) return;
    const timer = setTimeout(() => onMessagesChange(messages), 350);
    return () => clearTimeout(timer);
  }, [messages, onMessagesChange]);

  useEffect(() => {
    onStatusChange?.(
      chatStatus === "error" ? "error" : chatStatus === "ready" ? "idle" : "streaming",
    );
  }, [chatStatus, onStatusChange]);

  useEffect(() => {
    if (titledRef.current || !onFirstUserText) return;
    const firstUser = messages.find((message) => message.role === "user");
    if (!firstUser) return;
    const text = messageText(firstUser).trim();
    if (!text) return;
    titledRef.current = true;
    onFirstUserText(text);
  }, [messages, onFirstUserText]);

  const busy = chatStatus === "streaming" || chatStatus === "submitted";
  const pendingActions = messages.reduce((count, message) => {
    return (
      count +
      message.parts.filter((part) => {
        if (!part.type.startsWith("tool-")) return false;
        const state = (part as unknown as { state?: string }).state;
        return (
          state === "approval-requested" ||
          (part.type === "tool-askQuestion" && state === "input-available")
        );
      }).length
    );
  }, 0);

  function send(text: string) {
    const value = text.trim();
    if (!value || busy || disabled) return;
    setInput("");
    void sendMessage({ text: value });
  }

  function approve(approvalId: string, approved: boolean) {
    void addToolApprovalResponse({
      id: approvalId,
      approved,
      reason: approved ? "ユーザーが承認しました" : "ユーザーが拒否しました",
    });
  }

  function answerQuestion(toolCallId: string, answer: string) {
    void addToolOutput({
      state: "output-available",
      tool: "askQuestion",
      toolCallId,
      output: { answer },
    });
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
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center">{emptyState}</div>
        ) : (
          <div className="space-y-5">
            {messages.map((message) => (
              <Message
                key={message.id}
                message={message}
                onOpenReply={openReply}
                onApproval={approve}
                onAnswer={answerQuestion}
              />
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

      {pendingActions > 0 ? (
        <div className="shrink-0 border-t border-line bg-white px-4 py-2 text-[10px] leading-4 text-zinc-500">
          <span className="mr-1 rounded-[2px] border border-ink px-1 py-[1px] text-[8px] uppercase tracking-[0.08em] text-ink">
            action
          </span>
          確認待ちが {pendingActions} 件あります。上のカードを承認または却下してください。
        </div>
      ) : null}

      <div className="shrink-0 border-t border-line px-3 py-3">
        <div className="flex items-end gap-2 rounded-[5px] border border-line px-2.5 py-2 focus-within:border-zinc-400">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder={disabled ? disabledMessage ?? "AI の設定待ちです" : placeholder}
            disabled={disabled}
            aria-label="Sena AI へのメッセージ"
            className="max-h-32 min-h-[22px] flex-1 resize-none overflow-y-auto whitespace-pre-wrap bg-transparent text-[12px] leading-5 outline-none placeholder:text-zinc-400 disabled:opacity-60"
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
              disabled={!input.trim() || disabled}
              aria-label="送信"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] bg-ink text-white transition-opacity hover:opacity-85 disabled:opacity-30"
            >
              <Send size={12} strokeWidth={1.5} />
            </button>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[9px] text-zinc-400">
          <span>Enterで送信 · Shift+Enterで改行 · 送信は承認制</span>
        </div>
      </div>
    </div>
  );
}

export function messageText(message: UIMessage): string {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("\n");
}

function Message({
  message,
  onOpenReply,
  onApproval,
  onAnswer,
}: {
  message: UIMessage;
  onOpenReply: (text: string) => void;
  onApproval: (approvalId: string, approved: boolean) => void;
  onAnswer: (toolCallId: string, answer: string) => void;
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
          "max-w-full break-words text-[12px] leading-6",
          isUser
            ? "rounded-[5px] border border-line bg-hover px-3 py-2 text-ink"
            : "w-full space-y-1.5 text-zinc-700",
        )}
      >
        {message.parts.map((part, index) => {
          if (part.type === "text") {
            return (
              <p
                key={`${message.id}-${index}`}
                className="whitespace-pre-wrap text-[12px] leading-6"
              >
                {part.text}
              </p>
            );
          }
          if (!part.type.startsWith("tool-")) return null;
          const tool = part as unknown as ToolPartView;
          const name = toolName(part);

          if (tool.state === "approval-requested") {
            return (
              <ApprovalCard
                key={`${message.id}-${index}`}
                part={tool}
                onApproval={onApproval}
              />
            );
          }
          if (name === "askQuestion" && tool.state === "input-available") {
            return (
              <QuestionCard
                key={`${message.id}-${index}`}
                part={tool}
                onAnswer={onAnswer}
              />
            );
          }
          return <ToolLine key={`${message.id}-${index}`} part={tool} name={name} />;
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

interface ToolPartView {
  type: string;
  state?:
    | "input-streaming"
    | "input-available"
    | "approval-requested"
    | "approval-responded"
    | "output-available"
    | "output-error"
    | "output-denied";
  toolCallId?: string;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  errorText?: string;
  approval?: { id?: string; approved?: boolean; reason?: string; requestReason?: string };
}

function ToolLine({ part, name }: { part: ToolPartView; name: string }) {
  const done = part.state === "output-available";
  const denied = part.state === "output-denied";
  const failed = part.state === "output-error";
  const label = TOOL_LABELS[name] ?? `ツール: ${name}`;
  return (
    <p className="flex items-start gap-1.5 text-[10px] leading-4 text-zinc-400">
      {done || denied || failed ? (
        <Check size={10} strokeWidth={1.5} className="mt-[3px] shrink-0" />
      ) : (
        <Loader2 size={10} strokeWidth={1.5} className="mt-[3px] shrink-0 animate-spin" />
      )}
      <span>
        {label}
        {done ? " · 完了" : denied ? " · 拒否しました" : failed ? " · 失敗" : " · 実行中"}
        {failed && part.errorText ? ` (${part.errorText.slice(0, 160)})` : ""}
      </span>
    </p>
  );
}

function ApprovalCard({
  part,
  onApproval,
}: {
  part: ToolPartView;
  onApproval: (approvalId: string, approved: boolean) => void;
}) {
  const name = toolName(part);
  const input = part.input ?? {};
  const approvalId = part.approval?.id;
  const isSend = name === "sendEmail";
  const title = TOOL_LABELS[name] ?? name;

  return (
    <div className="rounded-[5px] border border-ink/25 bg-white">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <ShieldAlert size={12} strokeWidth={1.5} className="shrink-0 text-ink" />
        <span className="text-[10px] font-medium text-ink">承認が必要</span>
        <span className="ml-auto shrink-0 text-[8.5px] uppercase tracking-[0.12em] text-zinc-400">
          {title}
        </span>
      </div>

      {isSend ? <SendPreview input={input} /> : <GenericPreview name={name} input={input} />}

      {part.approval?.requestReason ? (
        <p className="px-3 pb-2 text-[9.5px] leading-4 text-zinc-400">
          {part.approval.requestReason}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5 border-t border-line px-3 py-2">
        <button
          type="button"
          disabled={!approvalId}
          onClick={() => approvalId && onApproval(approvalId, true)}
          className="flex h-7 items-center gap-1.5 rounded-[4px] bg-ink px-2.5 text-[10px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
        >
          <Check size={11} strokeWidth={1.5} />
          {isSend ? "承認して送信" : "承認して実行"}
        </button>
        <button
          type="button"
          disabled={!approvalId}
          onClick={() => approvalId && onApproval(approvalId, false)}
          className="flex h-7 items-center gap-1.5 rounded-[4px] border border-line px-2.5 text-[10px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
        >
          <X size={11} strokeWidth={1.5} />
          却下
        </button>
      </div>
    </div>
  );
}

function SendPreview({ input }: { input: Record<string, unknown> }) {
  const from = valueText(input.from) || "（現在のメールボックス）";
  const to = valueText(input.to);
  const cc = valueText(input.cc);
  const subject = valueText(input.subject);
  const text = valueText(input.text);
  return (
    <div className="space-y-1 px-3 py-2.5">
      <PreviewRow label="From" value={from} />
      <PreviewRow label="To" value={to || "(未指定)"} />
      {cc ? <PreviewRow label="Cc" value={cc} /> : null}
      <PreviewRow label="件名" value={subject || "(件名なし)"} />
      <div className="mt-2 border-t border-line pt-2">
        <p className="text-[8.5px] uppercase tracking-[0.14em] text-zinc-400">body</p>
        <p className="mt-1 max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-5 text-zinc-700">
          {text || "(本文なし)"}
        </p>
        <p className="mt-1 text-[9px] text-zinc-400">
          署名・noreply フッターは送信時に自動で付与されます。
        </p>
      </div>
    </div>
  );
}

function GenericPreview({
  name,
  input,
}: {
  name: string;
  input: Record<string, unknown>;
}) {
  const subject = valueText(input.subject);
  const emailId = valueText(input.emailId);
  const nameValue = valueText(input.name);
  return (
    <div className="space-y-1 px-3 py-2.5">
      {subject ? <PreviewRow label="件名" value={subject} /> : null}
      {nameValue ? <PreviewRow label="名前" value={nameValue} /> : null}
      {emailId && !subject ? <PreviewRow label="メールID" value={emailId} /> : null}
      {!subject && !nameValue && !emailId ? (
        <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-4 text-zinc-600">
          {JSON.stringify(input, null, 2)}
        </pre>
      ) : null}
      {name !== "trashEmail" && name !== "deleteEmail" ? (
        <p className="pt-1 text-[9.5px] text-zinc-400">
          この操作を実行してよいか確認してください。
        </p>
      ) : (
        <p className="pt-1 text-[9.5px] text-zinc-400">
          対象をもう一度確認してください。
        </p>
      )}
    </div>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex gap-2 text-[10.5px] leading-5">
      <span className="w-10 shrink-0 text-[9px] uppercase tracking-[0.1em] text-zinc-400">
        {label}
      </span>
      <span className="min-w-0 flex-1 break-words text-zinc-700">{value}</span>
    </p>
  );
}

function QuestionCard({
  part,
  onAnswer,
}: {
  part: ToolPartView;
  onAnswer: (toolCallId: string, answer: string) => void;
}) {
  const input = (part.input ?? {}) as {
    question?: string;
    options?: string[];
    allowFreeText?: boolean;
    context?: string;
  };
  const [freeText, setFreeText] = useState("");
  const toolCallId = part.toolCallId ?? "";
  const options = Array.isArray(input.options) ? input.options : [];

  return (
    <div className="rounded-[5px] border border-line bg-white">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <HelpCircle size={12} strokeWidth={1.5} className="shrink-0 text-zinc-500" />
        <span className="text-[10px] font-medium text-ink">確認</span>
      </div>
      <div className="px-3 py-2.5">
        <p className="whitespace-pre-wrap text-[11.5px] leading-5 text-zinc-700">
          {input.question || "どれにしますか？"}
        </p>
        {input.context ? (
          <p className="mt-1 text-[10px] leading-4 text-zinc-400">{input.context}</p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {options.map((option) => (
            <button
              key={option}
              type="button"
              disabled={!toolCallId}
              onClick={() => onAnswer(toolCallId, option)}
              className="h-7 rounded-[4px] border border-line bg-white px-2.5 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
            >
              {option}
            </button>
          ))}
        </div>
        {input.allowFreeText ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const value = freeText.trim();
              if (!value || !toolCallId) return;
              onAnswer(toolCallId, value);
              setFreeText("");
            }}
            className="mt-2 flex gap-1.5"
          >
            <input
              value={freeText}
              onChange={(event) => setFreeText(event.target.value)}
              placeholder="自由入力"
              className="h-8 min-w-0 flex-1 rounded-[4px] border border-line px-2 text-[11px] outline-none focus:border-zinc-400"
            />
            <button
              type="submit"
              disabled={!freeText.trim() || !toolCallId}
              className="h-8 shrink-0 rounded-[4px] bg-ink px-2.5 text-[10px] text-white disabled:opacity-30"
            >
              回答
            </button>
          </form>
        ) : null}
      </div>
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

function valueText(value: unknown): string {
  if (Array.isArray(value)) return value.map((entry) => String(entry)).join(", ");
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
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
