"use client";

import {
  ArrowRight,
  CircleAlert,
  Loader2,
  PenLine,
  Plus,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiChat } from "@/components/ai/chat";
import type { AiUiContext } from "@/components/ai/provider";
import { cn } from "@/lib/cn";
import type { UIMessage } from "ai";

interface AiTask {
  id: string;
  title: string;
  context: AiUiContext;
  createdAt: number;
}

interface AiStatus {
  configured: boolean;
  enabled: boolean;
  model: string;
  dailyLimit: number;
  usage: { interactive: number; background: number };
}

const TASKS_KEY = "sena.ai.tasks.v1";
const ACTIVE_KEY = "sena.ai.active.v1";
const MESSAGES_PREFIX = "sena.ai.messages.v1.";

function taskMessagesKey(id: string) {
  return `${MESSAGES_PREFIX}${id}`;
}

function loadTasks(): AiTask[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TASKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is AiTask =>
        Boolean(entry && typeof entry === "object" && typeof (entry as AiTask).id === "string"),
    );
  } catch {
    return [];
  }
}

function loadTaskMessages(id: string): UIMessage[] | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(taskMessagesKey(id));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as UIMessage[]) : undefined;
  } catch {
    return undefined;
  }
}

function saveTaskMessages(id: string, messages: UIMessage[]) {
  if (typeof window === "undefined") return;
  try {
    const trimmed = messages.slice(-40);
    window.localStorage.setItem(taskMessagesKey(id), JSON.stringify(trimmed));
  } catch {
    // Storage can be full; the live session keeps working.
  }
}

function titleFromText(text: string): string {
  const cleaned = text
    .replace(/[#>*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 34 ? `${cleaned.slice(0, 34)}…` : cleaned || "新しい作業";
}

function newTask(context: AiUiContext, title?: string): AiTask {
  return {
    id: crypto.randomUUID(),
    title: title || (context.subject ? context.subject.slice(0, 34) : "新しい作業"),
    context,
    createdAt: Date.now(),
  };
}

export function AiWorkspace({ initialContext }: { initialContext?: AiUiContext }) {
  const [tasks, setTasks] = useState<AiTask[]>([]);
  const [activeId, setActiveId] = useState("");
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, "idle" | "streaming" | "error">>({});
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const stored = loadTasks();
    if (initialContext && (initialContext.emailId || initialContext.subject || initialContext.folder)) {
      const task = newTask(
        initialContext,
        initialContext.subject ? `メール: ${initialContext.subject.slice(0, 28)}` : "選択中のメール",
      );
      setTasks([...stored, task]);
      setActiveId(task.id);
    } else if (stored.length) {
      setTasks(stored);
      const saved = window.localStorage.getItem(ACTIVE_KEY);
      setActiveId(stored.some((task) => task.id === saved) ? (saved as string) : stored[0].id);
    }
    setHydrated(true);
  }, [initialContext]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore storage failures.
    }
  }, [tasks, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(ACTIVE_KEY, activeId);
    } catch {
      // Ignore storage failures.
    }
  }, [activeId, hydrated]);

  useEffect(() => {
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
  }, []);

  const create = useCallback(
    (context: AiUiContext = { folder: "inbox" }, prompt?: string, title?: string) => {
      const task = newTask(context, title);
      setTasks((prev) => [...prev, task]);
      setActiveId(task.id);
      if (prompt) setPrompts((prev) => ({ ...prev, [task.id]: prompt }));
      return task.id;
    },
    [],
  );

  const remove = useCallback((id: string) => {
    setTasks((prev) => {
      const next = prev.filter((task) => task.id !== id);
      setActiveId((current) => {
        if (current !== id) return current;
        const index = prev.findIndex((task) => task.id === id);
        return next[Math.min(index, next.length - 1)]?.id ?? "";
      });
      return next;
    });
    setStatuses((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setPrompts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      window.localStorage.removeItem(taskMessagesKey(id));
    } catch {
      // Ignore.
    }
  }, []);

  const updateTitle = useCallback((id: string, text: string) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id && (task.title === "新しい作業" || task.title.startsWith("メール:"))
          ? { ...task, title: titleFromText(text) }
          : task,
      ),
    );
  }, []);

  const updateStatus = useCallback(
    (id: string, next: "idle" | "streaming" | "error") => {
      setStatuses((prev) => (prev[id] === next ? prev : { ...prev, [id]: next }));
    },
    [],
  );

  const activeTask = tasks.find((task) => task.id === activeId) ?? null;
  const disabled = status ? !status.configured || !status.enabled : false;
  const quotaLeft = status ? Math.max(0, status.dailyLimit - status.usage.interactive) : null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={15} strokeWidth={1.5} className="text-zinc-400" />
            <h1 className="text-[17px] font-medium tracking-[-0.02em]">Sena AI</h1>
            <span className="rounded-[2px] border border-line px-1.5 py-[1px] text-[8px] uppercase tracking-[0.12em] text-zinc-400">
              workspace
            </span>
          </div>
          <p className="mt-1 text-[10.5px] text-muted">
            複数の作業をタブで並行実行できます。送信・削除・フィルタ作成は承認制です。
          </p>
        </div>
        <div className="flex items-center gap-3 text-[9.5px] text-zinc-400">
          {quotaLeft !== null ? (
            <span className="tabular-nums">
              今日 {quotaLeft} / {status?.dailyLimit}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => create({ folder: "inbox" })}
            className="flex h-8 items-center gap-1.5 rounded-[4px] bg-ink px-3 text-[10.5px] font-medium text-white transition-opacity hover:opacity-85"
          >
            <Plus size={12} strokeWidth={1.5} />
            新しい作業
          </button>
        </div>
      </header>

      {status && (!status.configured || !status.enabled) ? (
        <div className="shrink-0 border-b border-line bg-hover px-4 py-2 text-[10px] leading-4 text-zinc-500 sm:px-6">
          {status.enabled
            ? "AI が未設定です。Vercel の GEMINI_API_KEY を Production に追加して再デプロイしてください。"
            : "AI は設定で無効です。設定 → Sena AI で有効にしてください。"}
        </div>
      ) : null}

      {!hydrated ? (
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <Loader2 size={16} strokeWidth={1.5} className="animate-spin text-zinc-300" />
        </div>
      ) : tasks.length === 0 ? (
        <WorkspaceEmpty create={create} disabled={disabled} />
      ) : (
        <>
          <div className="no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-3 py-2">
            {tasks.map((task) => {
              const active = task.id === activeId;
              const state = statuses[task.id] ?? "idle";
              return (
                <div
                  key={task.id}
                  className={cn(
                    "group relative flex h-8 shrink-0 items-center rounded-[4px] border text-[10.5px] transition-colors",
                    active
                      ? "border-line bg-selected text-ink"
                      : "border-transparent text-zinc-500 hover:bg-hover hover:text-ink",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(task.id)}
                    className="flex h-full min-w-0 max-w-[220px] items-center gap-1.5 pl-2.5 pr-1.5 text-left"
                    title={task.title}
                  >
                    {state === "streaming" ? (
                      <Loader2 size={10} strokeWidth={1.5} className="shrink-0 animate-spin" />
                    ) : state === "error" ? (
                      <CircleAlert size={10} strokeWidth={1.5} className="shrink-0" />
                    ) : (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-[5px] w-[5px] shrink-0 rounded-full",
                          active ? "bg-ink" : "bg-zinc-300",
                        )}
                      />
                    )}
                    <span className="truncate">{task.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      remove(task.id);
                    }}
                    aria-label={`${task.title} を閉じる`}
                    className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] text-zinc-400 opacity-0 transition-opacity hover:bg-white hover:text-ink group-hover:opacity-100"
                  >
                    <X size={10} strokeWidth={1.5} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => create({ folder: "inbox" })}
              aria-label="新しい作業"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] text-zinc-400 transition-colors hover:bg-hover hover:text-ink"
            >
              <Plus size={13} strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-1.5">
            <p className="min-w-0 truncate text-[9.5px] text-zinc-400">
              <span className="uppercase tracking-[0.14em]">context</span>
              <span className="mx-1.5 text-zinc-300">/</span>
              {activeTask?.context.emailId
                ? activeTask.context.subject || "選択中のメール"
                : `${activeTask?.context.folder ?? "inbox"}${
                    activeTask?.context.mailbox ? ` · ${activeTask.context.mailbox}` : ""
                  }`}
            </p>
            {activeTask?.context.emailId ? (
              <span className="shrink-0 text-[9px] text-zinc-300">メールに紐づいています</span>
            ) : null}
          </div>

          <div className="relative min-h-0 flex-1">
            {tasks.map((task) => (
              <TaskPane
                key={task.id}
                task={task}
                active={task.id === activeId}
                initialPrompt={prompts[task.id]}
                disabled={disabled}
                onTitle={updateTitle}
                onStatus={updateStatus}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TaskPane({
  task,
  active,
  initialPrompt,
  disabled,
  onTitle,
  onStatus,
}: {
  task: AiTask;
  active: boolean;
  initialPrompt?: string;
  disabled: boolean;
  onTitle: (id: string, text: string) => void;
  onStatus: (id: string, status: "idle" | "streaming" | "error") => void;
}) {
  const [request, setRequest] = useState<{ id: number; prompt: string } | null>(() =>
    initialPrompt ? { id: Date.now(), prompt: initialPrompt } : null,
  );

  const onMessagesChange = useCallback(
    (messages: UIMessage[]) => saveTaskMessages(task.id, messages),
    [task.id],
  );
  const onStatusChange = useCallback(
    (next: "idle" | "streaming" | "error") => onStatus(task.id, next),
    [onStatus, task.id],
  );
  const onFirstUserText = useCallback(
    (text: string) => onTitle(task.id, text),
    [onTitle, task.id],
  );

  function ask(prompt: string) {
    setRequest({ id: Date.now(), prompt });
  }

  return (
    <div className={cn("absolute inset-0 flex min-h-0", active ? "" : "hidden")}>
      <AiChat
        context={task.context}
        initialMessages={loadTaskMessages(task.id)}
        request={request}
        onRequestConsumed={() => setRequest(null)}
        onMessagesChange={onMessagesChange}
        onStatusChange={onStatusChange}
        onFirstUserText={onFirstUserText}
        disabled={disabled}
        emptyState={<TaskEmptyState hasEmail={Boolean(task.context.emailId)} ask={ask} />}
      />
    </div>
  );
}

function WorkspaceEmpty({
  create,
  disabled,
}: {
  create: (context: AiUiContext, prompt?: string, title?: string) => string;
  disabled: boolean;
}) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-[720px]">
        <div className="flex h-10 w-10 items-center justify-center rounded-[5px] border border-line">
          <Sparkles size={17} strokeWidth={1.25} />
        </div>
        <h2 className="mt-5 text-[20px] font-medium tracking-[-0.03em]">
          作業ごとにAIタブを開く
        </h2>
        <p className="mt-2 max-w-[560px] text-[11.5px] leading-6 text-muted">
          要約・返信・検索・翻訳を同時に走らせられます。タブを切り替えても処理は止まりません。
          送信や削除は承認カードで確認してから実行します。
        </p>
        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <PresetCard
            icon={PenLine}
            title="メールを書く"
            description="宛先・件名・本文をAIが質問しながら組み立てます"
            disabled={disabled}
            onClick={() =>
              create(
                { folder: "inbox" },
                "新しいメールを送りたいです。まず askQuestion で宛先・件名・本文の希望を確認して、内容を提示してから sendEmail で承認を求めてください。",
                "メールを書く",
              )
            }
          />
          <PresetCard
            icon={Sparkles}
            title="受信トレイを要約"
            description="未読メールを重要度順に整理し、必要な対応を抽出"
            disabled={disabled}
            onClick={() =>
              create(
                { folder: "inbox" },
                "受信トレイの未読メールを要約して。重要度の高い順に、必要な対応も教えて。",
                "受信トレイを要約",
              )
            }
          />
          <PresetCard
            icon={Search}
            title="未返信を検索"
            description="問い合わせのうち、まだ返信していないものを探す"
            disabled={disabled}
            onClick={() =>
              create(
                { folder: "inbox" },
                "未返信の問い合わせメールを探して。返信が必要な順に並べて。",
                "未返信を検索",
              )
            }
          />
          <PresetCard
            icon={Send}
            title="返信を送る"
            description="メールを開いた状態からAIタブに移ると、その文脈で作業できます"
            disabled={disabled}
            onClick={() =>
              create(
                { folder: "inbox" },
                "返信が必要なメールを探して、返信案を提示して。送信は承認を求めてください。",
                "返信を送る",
              )
            }
          />
        </div>
        <p className="mt-5 flex items-center gap-1.5 text-[9.5px] text-zinc-400">
          <ArrowRight size={11} strokeWidth={1.5} />
          メール画面のAIパネル右上の拡大ボタンから、そのメールを文脈にしたタブを開けます。
        </p>
      </div>
    </div>
  );
}

function TaskEmptyState({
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
      <h2 className="mt-4 text-[14px] font-medium tracking-tight">このタブで何をしますか？</h2>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        このタブは独立して動きます。別のタブで長い要約を走らせたまま、ここで返信を書けます。
      </p>
      <div className="mt-5 flex flex-wrap gap-1.5">
        {hasEmail ? (
          <>
            <QuickAction onClick={() => ask("このメールを3行で要約して。重要ポイントと必要な対応も教えて。")}>
              要約
            </QuickAction>
            <QuickAction onClick={() => ask("このメールへの返信を作成し、sendEmail で送信してください。送信前に承認を求めてください。")}>
              返信を送信
            </QuickAction>
            <QuickAction onClick={() => ask("このメールを日本語に翻訳して。")}>
              翻訳
            </QuickAction>
          </>
        ) : (
          <>
            <QuickAction onClick={() => ask("未返信の問い合わせメールを探して。")}>
              未返信を検索
            </QuickAction>
            <QuickAction onClick={() => ask("先週届いた請求書・領収書を検索して。")}>
              請求書を検索
            </QuickAction>
            <QuickAction onClick={() => ask("新しいメールを送りたいです。まず askQuestion で宛先・件名・本文を確認してください。")}>
              メールを書く
            </QuickAction>
          </>
        )}
      </div>
    </>
  );
}

function PresetCard({
  icon: Icon,
  title,
  description,
  disabled,
  onClick,
}: {
  icon: typeof Sparkles;
  title: string;
  description: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group flex items-start gap-3 rounded-[5px] border border-line bg-white px-4 py-3.5 text-left transition-colors hover:bg-hover disabled:opacity-50"
    >
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-line text-zinc-500">
        <Icon size={13} strokeWidth={1.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[10px] leading-4 text-zinc-400">{description}</span>
      </span>
      <ArrowRight
        size={13}
        strokeWidth={1.5}
        className="mt-1 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-500"
      />
    </button>
  );
}

function QuickAction({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-[4px] border border-line px-2.5 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
    >
      {children}
    </button>
  );
}
