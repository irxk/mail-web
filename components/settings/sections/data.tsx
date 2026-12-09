"use client";

import { motion } from "framer-motion";
import { Download, FileArchive, FileJson, Loader2 } from "lucide-react";
import { useState } from "react";
import { MAILBOXES } from "@/config/mailboxes";
import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/cn";

type ExportFormat = "json" | "eml";
type ExportScope = "all" | "mailbox";

export function DataSection() {
  const { toast } = useToast();
  const [format, setFormat] = useState<ExportFormat>("json");
  const [scope, setScope] = useState<ExportScope>("all");
  const [mailbox, setMailbox] = useState(MAILBOXES[0]?.address ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [running, setRunning] = useState(false);
  const [last, setLast] = useState<{ filename: string; bytes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runExport() {
    setRunning(true);
    setError(null);
    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          format,
          scope,
          mailbox: scope === "mailbox" ? mailbox : undefined,
          from: from || undefined,
          to: to || undefined,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "export_failed");
      }
      const disposition = response.headers.get("content-disposition") ?? "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] ?? `sena-mail-export.${format === "json" ? "json" : "zip"}`;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setLast({ filename, bytes: blob.size });
      toast("エクスポートを作成しました");
    } catch (err) {
      const message =
        err instanceof Error && err.message === "rate_limited"
          ? "エクスポートが多すぎます。少し待ってからお試しください。"
          : "エクスポートに失敗しました";
      setError(message);
      toast(message, "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">メールのエクスポート</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            最大 5,000 件を書き出します。JSON はメタデータ込み、EML は ZIP 形式です。
          </p>
        </header>

        <div className="px-4 py-4">
          <p className="mb-2 text-[10px] uppercase tracking-[0.14em] text-zinc-400">形式</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <FormatCard
              active={format === "json"}
              onClick={() => setFormat("json")}
              icon={<FileJson size={16} strokeWidth={1.25} />}
              title="JSON"
              description="全フィールドを含むバックアップ。再取り込み・解析向け。"
            />
            <FormatCard
              active={format === "eml"}
              onClick={() => setFormat("eml")}
              icon={<FileArchive size={16} strokeWidth={1.25} />}
              title="EML (ZIP)"
              description="1 通 = 1 .eml。他のメールソフトで開ける標準形式。"
            />
          </div>

          <p className="mb-2 mt-6 text-[10px] uppercase tracking-[0.14em] text-zinc-400">範囲</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <ScopeCard
              active={scope === "all"}
              onClick={() => setScope("all")}
              title="すべてのアドレス"
              description="senaf.me の全メールボックス。"
            />
            <ScopeCard
              active={scope === "mailbox"}
              onClick={() => setScope("mailbox")}
              title="アドレスを指定"
              description="1 つのメールボックスだけを書き出す。"
            />
          </div>

          {scope === "mailbox" ? (
            <motion.div initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }}>
              <p className="mb-2 mt-4 text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                メールボックス
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MAILBOXES.map((entry) => (
                  <button
                    key={entry.address}
                    type="button"
                    onClick={() => setMailbox(entry.address)}
                    className={cn(
                      "h-7 rounded-[4px] border px-2.5 text-[10.5px] transition-colors",
                      mailbox === entry.address
                        ? "border-ink bg-selected text-ink"
                        : "border-line text-zinc-500 hover:bg-hover hover:text-ink",
                    )}
                  >
                    {entry.address}
                  </button>
                ))}
              </div>
            </motion.div>
          ) : null}

          <p className="mb-2 mt-6 text-[10px] uppercase tracking-[0.14em] text-zinc-400">
            期間（任意）
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[9.5px] text-zinc-400">開始日</span>
              <input
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
                className="h-9 w-full rounded-[4px] border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-zinc-400"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[9.5px] text-zinc-400">終了日</span>
              <input
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
                className="h-9 w-full rounded-[4px] border border-line bg-white px-2.5 text-[12px] text-ink outline-none focus:border-zinc-400"
              />
            </label>
          </div>

          {error ? <p className="mt-3 text-[10.5px] text-ink">{error}</p> : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-[10px] text-zinc-400">
              実行は監査ログに記録されます。
            </p>
            <button
              type="button"
              onClick={() => void runExport()}
              disabled={running}
              className="flex h-8 items-center gap-2 rounded-[4px] bg-ink px-4 text-[11px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              {running ? (
                <Loader2 size={12} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <Download size={12} strokeWidth={1.5} />
              )}
              エクスポート
            </button>
          </div>

          {last ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-[4px] border border-line bg-hover px-3 py-2">
              <span className="min-w-0 truncate text-[10.5px] text-zinc-600">
                {last.filename}
              </span>
              <span className="shrink-0 text-[9.5px] tabular-nums text-zinc-400">
                {(last.bytes / 1024).toFixed(1)} KB
              </span>
            </div>
          ) : null}
        </div>
      </section>

      <section className="rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">データの扱い</h3>
        </header>
        <div className="px-4 py-4">
          <ul className="space-y-2.5 text-[10.5px] leading-5 text-muted">
            <li className="flex gap-2">
              <span aria-hidden="true" className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-zinc-300" />
              添付ファイルは EML に含まれません。JSON には添付メタデータ（ファイル名・サイズ）が含まれます。
            </li>
            <li className="flex gap-2">
              <span aria-hidden="true" className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-zinc-300" />
              エクスポートは許可されたアカウントのセッションでのみ実行できます。
            </li>
            <li className="flex gap-2">
              <span aria-hidden="true" className="mt-[7px] h-[3px] w-[3px] shrink-0 rounded-full bg-zinc-300" />
              書き出したファイルには個人情報が含まれます。安全な場所に保管してください。
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}

function FormatCard({
  active,
  onClick,
  icon,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-start gap-2.5 rounded-[4px] border px-3 py-2.5 text-left transition-colors",
        active ? "border-ink bg-selected" : "border-line hover:bg-hover",
      )}
    >
      <span className="mt-0.5 shrink-0 text-zinc-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[11.5px] font-medium">{title}</span>
        <span className="mt-0.5 block text-[9.5px] leading-4 text-zinc-400">{description}</span>
      </span>
    </button>
  );
}

function ScopeCard({
  active,
  onClick,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-[4px] border px-3 py-2.5 text-left transition-colors",
        active ? "border-ink bg-selected" : "border-line hover:bg-hover",
      )}
    >
      <span className="block text-[11.5px] font-medium">{title}</span>
      <span className="mt-0.5 block text-[9.5px] leading-4 text-zinc-400">{description}</span>
    </button>
  );
}
