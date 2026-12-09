"use client";

import { useEffect, useMemo, useState } from "react";
import type { AiSettings } from "@/lib/types";
import { Field, SaveBar, Select, Toggle, inputClass } from "@/components/settings/primitives";
import { useToast } from "@/components/shell/toast";

interface Props {
  value: AiSettings;
  onSave: (value: AiSettings) => Promise<boolean>;
}

interface AiStatus {
  configured: boolean;
  usage: { interactive: number; background: number; tokensIn: number; tokensOut: number };
  dailyLimit: number;
  backgroundDailyLimit: number;
}

export function AiSection({ value, onSave }: Props) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<AiSettings>(value);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<AiStatus | null>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ai/status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { ok?: boolean } & AiStatus) => {
        if (!cancelled && data.ok) setLive(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(value), [draft, value]);

  async function save() {
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    setStatus(ok ? "saved" : "error");
  }

  async function learnStyle() {
    setBusy(true);
    try {
      const response = await fetch("/api/ai/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "learn-style" }),
      });
      const data = (await response.json()) as { ok?: boolean; profile?: string; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "failed");
      toast("送信メールから文体を学習しました");
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      toast(
        code === "ai_not_configured"
          ? "GEMINI_API_KEY を設定してください"
          : code === "ai_quota_exceeded"
            ? "無料枠の上限に達しました"
            : "文体の学習に失敗しました",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">Sena AI</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            Google Gemini の無料枠で動きます。上限を超えた日は自動で停止し、翌日また使えます。
          </p>
        </header>
        <div className="px-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3">
            <div className="text-[10px] text-zinc-500">
              {live ? (
                live.configured ? (
                  <span>
                    接続済み · 今日 {live.usage.interactive} / {live.dailyLimit} 回（対話） ·{" "}
                    {live.usage.background} / {live.backgroundDailyLimit} 回（自動）
                  </span>
                ) : (
                  <span>未接続 — Vercel に GEMINI_API_KEY を追加してください</span>
                )
              ) : (
                <span>接続状態を確認中…</span>
              )}
            </div>
            <span
              className={
                live?.configured
                  ? "rounded-[2px] border border-ink px-1.5 py-[2px] text-[8.5px] uppercase tracking-[0.1em] text-ink"
                  : "rounded-[2px] border border-line px-1.5 py-[2px] text-[8.5px] uppercase tracking-[0.1em] text-zinc-400"
              }
            >
              {live?.configured ? "connected" : "not configured"}
            </span>
          </div>

          <Field label="AI を有効にする" hint="オフにすると、すべての AI 機能と自動処理が停止します。">
            <Toggle
              label="AI を有効にする"
              checked={draft.enabled}
              onChange={(next) => setDraft({ ...draft, enabled: next })}
            />
          </Field>

          <Field
            label="受信時に自動解析"
            hint="新着メールを安いモデルで要約・分類・タグ付けします。開いた瞬間に結果が表示されます。"
          >
            <Toggle
              label="受信時に自動解析"
              checked={draft.autoClassify}
              onChange={(next) => setDraft({ ...draft, autoClassify: next })}
            />
          </Field>

          <Field
            label="返信下書きも自動作成"
            hint="問い合わせ・質問メールにだけ下書きを用意します。送信は必ず手動です。"
          >
            <Toggle
              label="返信下書きも自動作成"
              checked={draft.autoDraftReplies}
              onChange={(next) => setDraft({ ...draft, autoDraftReplies: next })}
            />
          </Field>

          <Field
            label="本文を AI に送る"
            hint="要約・返信・翻訳の品質に必要です。オフにすると件名と差出人だけを扱います。"
          >
            <Toggle
              label="本文を AI に送る"
              checked={draft.includeBodies}
              onChange={(next) => setDraft({ ...draft, includeBodies: next })}
            />
          </Field>

          <Field
            label="文体を学習"
            hint="過去の送信メールから言い回しを抽出し、返信下書きに反映します。"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Toggle
                label="文体を学習"
                checked={draft.learnStyle}
                onChange={(next) => setDraft({ ...draft, learnStyle: next })}
              />
              <button
                type="button"
                onClick={() => void learnStyle()}
                disabled={busy || !live?.configured}
                className="h-8 rounded-[4px] border border-line px-3 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
              >
                {busy ? "学習中…" : "今すぐ学習"}
              </button>
            </div>
          </Field>

          <Field label="優先言語" htmlFor="ai-language">
            <Select
              ariaLabel="優先言語"
              value={draft.language}
              className="max-w-[200px]"
              onChange={(event) => setDraft({ ...draft, language: event.target.value })}
            >
              <option value="ja">日本語</option>
              <option value="en">English</option>
              <option value="zh">中文</option>
              <option value="ko">한국어</option>
            </Select>
          </Field>

          <Field
            label="1日の上限"
            hint="無料枠を超えないための安全弁です。0 にするとその種類の AI 呼び出しを停止します。"
          >
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-[10.5px] text-zinc-500">
                対話
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={draft.dailyLimit}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      dailyLimit: Math.min(2000, Math.max(0, Number(event.target.value) || 0)),
                    })
                  }
                  className={inputClass + " h-8 w-[88px] tabular-nums"}
                />
              </label>
              <label className="flex items-center gap-2 text-[10.5px] text-zinc-500">
                自動処理
                <input
                  type="number"
                  min={0}
                  max={2000}
                  value={draft.backgroundDailyLimit}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      backgroundDailyLimit: Math.min(
                        2000,
                        Math.max(0, Number(event.target.value) || 0),
                      ),
                    })
                  }
                  className={inputClass + " h-8 w-[88px] tabular-nums"}
                />
              </label>
            </div>
          </Field>

          <Field
            label="モデル"
            hint="通常は gemini-2.5-flash のままで高速・高品質です。自動処理は flash-lite を使います。"
            htmlFor="ai-model"
          >
            <input
              id="ai-model"
              value={draft.model}
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              className={inputClass + " max-w-[260px] font-mono text-[11px]"}
            />
          </Field>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />
    </div>
  );
}
