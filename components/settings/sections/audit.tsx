"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { AuditLogEntry } from "@/lib/types";
import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";

const TYPE_GROUPS: { key: string; label: string }[] = [
  { key: "", label: "すべて" },
  { key: "auth.login", label: "ログイン" },
  { key: "auth.denied", label: "拒否" },
  { key: "mail.inbound", label: "受信" },
  { key: "mail.rejected", label: "受信拒否" },
  { key: "mail.sent", label: "送信" },
  { key: "mail.deleted", label: "削除" },
  { key: "mail.spam", label: "迷惑メール" },
  { key: "settings.update", label: "設定" },
  { key: "filter.update", label: "フィルター" },
  { key: "export.run", label: "エクスポート" },
  { key: "cleanup.run", label: "クリーンアップ" },
  { key: "webhook.invalid", label: "Webhook 不正" },
];

const TYPE_LABELS: Record<string, string> = Object.fromEntries(
  TYPE_GROUPS.filter((entry) => entry.key).map((entry) => [entry.key, entry.label]),
);

export function AuditSection() {
  const { toast } = useToast();
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(
    async (nextType: string) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "200" });
        if (nextType) params.set("type", nextType);
        const response = await fetch(`/api/audit?${params.toString()}`, { cache: "no-store" });
        const data = (await response.json()) as { entries?: AuditLogEntry[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "audit_failed");
        setEntries(data.entries ?? []);
      } catch {
        toast("監査ログを取得できませんでした", "error");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void load(type);
  }, [load, type]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <section className="rounded-[5px] border border-line bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h3 className="text-[12px] font-medium tracking-tight">監査ログ</h3>
            <p className="mt-0.5 text-[10px] leading-4 text-muted">
              ログイン・受信・送信・設定変更・クリーンアップの履歴です（最新 200 件）。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load(type)}
            disabled={loading}
            className="flex h-7 items-center gap-1.5 rounded-[3px] border border-line px-2.5 text-[10px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
          >
            {loading ? (
              <Loader2 size={11} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <RefreshCw size={11} strokeWidth={1.5} />
            )}
            更新
          </button>
        </header>

        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line px-4 py-2">
          {TYPE_GROUPS.map((group) => (
            <button
              key={group.key || "all"}
              type="button"
              onClick={() => setType(group.key)}
              className={cn(
                "h-6 shrink-0 rounded-[3px] px-2 text-[10px] transition-colors",
                type === group.key
                  ? "bg-selected text-ink"
                  : "text-zinc-500 hover:bg-hover hover:text-ink",
              )}
            >
              {group.label}
            </button>
          ))}
        </div>

        {loading && entries.length === 0 ? (
          <p className="px-4 py-10 text-center text-[11px] text-zinc-400">読み込み中…</p>
        ) : entries.length === 0 ? (
          <p className="px-4 py-10 text-center text-[11px] text-zinc-400">
            該当するログはありません。
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {entries.map((entry) => {
              const open = expanded.has(entry.id);
              const detail = Object.entries(entry.detail ?? {});
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => toggle(entry.id)}
                    aria-expanded={open}
                    className="flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors hover:bg-hover"
                  >
                    <span className="mt-0.5 shrink-0 rounded-[2px] border border-line px-1.5 py-[1px] text-[8.5px] uppercase tracking-[0.06em] text-zinc-500">
                      {TYPE_LABELS[entry.type] ?? entry.type}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] text-zinc-600">
                        {summarize(entry)}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[9px] text-zinc-400">
                        <span>{formatDateTime(entry.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{entry.actor}</span>
                        {entry.ip ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{entry.ip}</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                    <ChevronDown
                      size={12}
                      strokeWidth={1.5}
                      className={cn(
                        "mt-1 shrink-0 text-zinc-300 transition-transform",
                        open ? "rotate-180" : "",
                      )}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {open ? (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        className="overflow-hidden bg-hover"
                      >
                        <div className="px-4 py-3">
                          {detail.length ? (
                            <dl className="grid gap-x-4 gap-y-1 text-[10px] sm:grid-cols-[160px_1fr]">
                              {detail.map(([key, value]) => (
                                <div key={key} className="contents">
                                  <dt className="text-zinc-400">{key}</dt>
                                  <dd className="break-all text-zinc-600">
                                    {formatDetail(value)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            <p className="text-[10px] text-zinc-400">詳細はありません。</p>
                          )}
                          {entry.userAgent ? (
                            <p className="mt-2 break-all text-[9px] text-zinc-400">
                              UA: {entry.userAgent}
                            </p>
                          ) : null}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function summarize(entry: AuditLogEntry): string {
  const detail = entry.detail ?? {};
  switch (entry.type) {
    case "auth.login":
      return "ログインしました";
    case "auth.denied":
      return "許可されていないアカウントのアクセス";
    case "mail.inbound": {
      const subject = typeof detail.subject === "string" ? detail.subject : "";
      const mailbox = typeof detail.mailbox === "string" ? detail.mailbox : "";
      return `${mailbox} に受信${subject ? ` — ${subject}` : ""}`;
    }
    case "mail.rejected": {
      const reason = typeof detail.reason === "string" ? detail.reason : "";
      return `受信を拒否${reason ? ` — ${reason}` : ""}`;
    }
    case "mail.sent": {
      const subject = typeof detail.subject === "string" ? detail.subject : "";
      return `送信${subject ? ` — ${subject}` : ""}`;
    }
    case "mail.deleted": {
      const id = typeof detail.id === "string" ? detail.id : "";
      return `メールを削除${id ? ` — ${id.slice(0, 8)}` : ""}`;
    }
    case "settings.update":
      return `${typeof detail.section === "string" ? detail.section : "設定"} を更新`;
    case "filter.update":
      return `フィルター ${typeof detail.action === "string" ? detail.action : "更新"}${
        typeof detail.name === "string" ? ` — ${detail.name}` : ""
      }`;
    case "export.run":
      return `エクスポート ${typeof detail.format === "string" ? detail.format : ""} (${
        typeof detail.count === "number" ? detail.count : 0
      } 件)`;
    case "cleanup.run":
      return `クリーンアップ — 削除 ${
        typeof detail.deleted === "number" ? detail.deleted : 0
      } / ゴミ箱 ${typeof detail.trashed === "number" ? detail.trashed : 0}`;
    case "webhook.invalid":
      return "Webhook の検証に失敗";
    default:
      return entry.type;
  }
}

function formatDetail(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
