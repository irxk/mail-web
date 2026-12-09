"use client";

import { motion } from "framer-motion";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { LifecycleSettings } from "@/lib/types";
import type { CleanupResult } from "@/lib/mail/cleanup";
import {
  Field,
  SaveBar,
  Select,
  Toggle,
  inputClass,
} from "@/components/settings/primitives";
import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";

interface Props {
  value: LifecycleSettings;
  onSave: (value: LifecycleSettings) => Promise<boolean>;
}

export function LifecycleSection({ value, onSave }: Props) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<LifecycleSettings>(value);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [cleanup, setCleanup] = useState<CleanupResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirmRun, setConfirmRun] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(value), [draft, value]);

  async function save() {
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    setStatus(ok ? "saved" : "error");
  }

  async function loadPreview() {
    setPreviewing(true);
    try {
      const response = await fetch("/api/cron/cleanup-noreply?preview=1", {
        cache: "no-store",
      });
      const data = (await response.json()) as { cleanup?: CleanupResult; error?: string };
      if (!response.ok || !data.cleanup) throw new Error(data.error ?? "preview_failed");
      setCleanup(data.cleanup);
    } catch {
      toast("プレビューを取得できませんでした", "error");
    } finally {
      setPreviewing(false);
    }
  }

  async function execute() {
    setRunning(true);
    setConfirmRun(false);
    try {
      const response = await fetch("/api/cron/cleanup-noreply", { method: "POST" });
      const data = (await response.json()) as { cleanup?: CleanupResult; error?: string };
      if (!response.ok || !data.cleanup) throw new Error(data.error ?? "cleanup_failed");
      setCleanup(data.cleanup);
      toast(
        `整理を実行しました — ゴミ箱 ${data.cleanup.trashed} 件 / 完全削除 ${data.cleanup.deleted} 件`,
      );
    } catch {
      toast("整理を実行できませんでした", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">noreply の保持期間</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            noreply@senaf.me に関連するメールは、通常より短い期間で自動整理されます。
          </p>
        </header>
        <div className="px-4">
          <Field
            label="保持する時間"
            hint="1–8760 時間。既定は 72 時間です。"
            htmlFor="noreply-retention"
          >
            <div className="flex items-center gap-2">
              <input
                id="noreply-retention"
                type="number"
                min={1}
                max={8760}
                value={draft.noreplyRetentionHours}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    noreplyRetentionHours: Math.min(
                      8760,
                      Math.max(1, Number(event.target.value) || 1),
                    ),
                  })
                }
                className={inputClass + " max-w-[110px] tabular-nums"}
              />
              <span className="text-[11px] text-zinc-500">時間</span>
              <span className="text-[9.5px] text-zinc-400">
                ≈ {(draft.noreplyRetentionHours / 24).toFixed(1)} 日
              </span>
            </div>
          </Field>
          <Field label="期限後の動作">
            <Select
              ariaLabel="期限後の動作"
              value={draft.noreplyAction}
              className="max-w-[300px]"
              onChange={(event) =>
                setDraft({
                  ...draft,
                  noreplyAction: event.target.value as LifecycleSettings["noreplyAction"],
                })
              }
            >
              <option value="trash">ゴミ箱へ移動</option>
              <option value="delete">完全に削除</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">フォルダ別の保持</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            期限を過ぎたメールは自動整理されます。「無制限」は削除しません。
          </p>
        </header>
        <div className="px-4">
          <DaysField
            label="通常メール（受信トレイ）"
            value={draft.inboxRetentionDays}
            onChange={(days) => setDraft({ ...draft, inboxRetentionDays: days })}
          />
          <DaysField
            label="送信済み"
            value={draft.sentRetentionDays}
            onChange={(days) => setDraft({ ...draft, sentRetentionDays: days })}
          />
          <DaysField
            label="迷惑メール"
            value={draft.spamRetentionDays}
            hint="期限後に完全削除されます。"
            onChange={(days) => setDraft({ ...draft, spamRetentionDays: days })}
          />
          <DaysField
            label="ゴミ箱"
            value={draft.trashRetentionDays}
            hint="ゴミ箱へ移動した日時から数えます。"
            onChange={(days) => setDraft({ ...draft, trashRetentionDays: days })}
          />
        </div>
      </section>

      <section className="rounded-[5px] border border-line bg-white">
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
          <div>
            <h3 className="text-[12px] font-medium tracking-tight">手動クリーンアップ</h3>
            <p className="mt-0.5 text-[10px] leading-4 text-muted">
              保存済みの設定で期限切れのメールを確認・整理します。通常は cron が実行します。
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => void loadPreview()}
              disabled={previewing || running}
              className="flex h-7 items-center gap-1.5 rounded-[3px] border border-line px-2.5 text-[10px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink disabled:opacity-50"
            >
              {previewing ? (
                <Loader2 size={11} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <RefreshCw size={11} strokeWidth={1.5} />
              )}
              確認
            </button>
            <button
              type="button"
              onClick={() => setConfirmRun(true)}
              disabled={previewing || running || dirty}
              title={dirty ? "先に設定を保存してください" : undefined}
              className="flex h-7 items-center gap-1.5 rounded-[3px] bg-ink px-2.5 text-[10px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-40"
            >
              {running ? (
                <Loader2 size={11} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <Trash2 size={11} strokeWidth={1.5} />
              )}
              実行
            </button>
          </div>
        </header>

        <div className="px-4 py-3">
          {confirmRun ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-ink px-3 py-2">
              <span className="text-[10.5px]">
                期限切れのメールを整理します。完全削除は取り消せません。
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmRun(false)}
                  className="h-6 rounded-[3px] border border-line px-2 text-[10px] hover:bg-hover"
                >
                  キャンセル
                </button>
                <button
                  type="button"
                  onClick={() => void execute()}
                  className="h-6 rounded-[3px] bg-ink px-2.5 text-[10px] font-medium text-white"
                >
                  実行する
                </button>
              </div>
            </div>
          ) : null}

          {cleanup ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-[10px] text-zinc-400">
                  {cleanup.preview ? "プレビュー" : "実行結果"} —{" "}
                  {formatDateTime(cleanup.generatedAt)}
                </p>
                <p className="text-[10px] tabular-nums text-zinc-500">
                  対象 {cleanup.total} 件
                  {cleanup.preview
                    ? ""
                    : ` / ゴミ箱 ${cleanup.trashed} / 削除 ${cleanup.deleted}`}
                </p>
              </div>
              <ul className="divide-y divide-line rounded-[4px] border border-line">
                {cleanup.groups.map((group) => (
                  <li
                    key={group.key}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="text-[11px] text-zinc-600">{group.label}</span>
                    <span className="flex items-center gap-2 text-[9.5px] text-zinc-400">
                      <span className="tabular-nums">{group.count} 件</span>
                      <span
                        className={cn(
                          "rounded-[2px] border px-1.5 py-[1px] uppercase tracking-[0.06em]",
                          group.action === "delete"
                            ? "border-zinc-300 text-ink"
                            : group.action === "trash"
                              ? "border-line text-zinc-500"
                              : "border-line text-zinc-300",
                        )}
                      >
                        {group.action === "delete"
                          ? "削除"
                          : group.action === "trash"
                            ? "ゴミ箱"
                            : "保持"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </motion.div>
          ) : (
            <p className="py-2 text-center text-[10.5px] text-zinc-400">
              「確認」を押すと期限切れの件数を表示します。
            </p>
          )}
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />
    </div>
  );
}

function DaysField({
  label,
  value,
  hint,
  onChange,
}: {
  label: string;
  value: number | null;
  hint?: string;
  onChange: (value: number | null) => void;
}) {
  const unlimited = value === null;
  return (
    <Field label={label} hint={hint}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2">
          <Toggle
            label={`${label} を無制限にする`}
            checked={unlimited}
            onChange={(next) => onChange(next ? null : 30)}
          />
          <span className="text-[10px] text-zinc-500">無制限</span>
        </div>
        <div className={cn("flex items-center gap-2", unlimited && "opacity-40")}>
          <input
            type="number"
            min={1}
            max={3650}
            value={value ?? ""}
            disabled={unlimited}
            aria-label={`${label} の保持日数`}
            onChange={(event) =>
              onChange(
                event.target.value === ""
                  ? null
                  : Math.min(3650, Math.max(1, Number(event.target.value) || 1)),
              )
            }
            className={inputClass + " max-w-[100px] tabular-nums"}
          />
          <span className="text-[10px] text-zinc-500">日</span>
        </div>
      </div>
    </Field>
  );
}
