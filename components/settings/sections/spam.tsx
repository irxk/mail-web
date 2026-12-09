"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { SpamKeywordRule, SpamSettings } from "@/lib/types";
import {
  Field,
  SaveBar,
  TagListEditor,
  Toggle,
  inputClass,
} from "@/components/settings/primitives";
import { cn } from "@/lib/cn";

interface Props {
  value: SpamSettings;
  onSave: (value: SpamSettings) => Promise<boolean>;
}

export function SpamSection({ value, onSave }: Props) {
  const [draft, setDraft] = useState<SpamSettings>(value);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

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

  function updateKeyword(index: number, patch: Partial<SpamKeywordRule>) {
    setDraft({
      ...draft,
      keywords: draft.keywords.map((entry, current) =>
        current === index ? { ...entry, ...patch } : entry,
      ),
    });
  }

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">判定</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            スコアがしきい値以上になったメールは迷惑メールへ振り分けられます。判定理由はメール詳細に表示されます。
          </p>
        </header>
        <div className="px-4">
          <Field label="迷惑メール判定" hint="無効にするとキーワード・認証スコアは評価されません。">
            <Toggle
              label="迷惑メール判定"
              checked={draft.enabled}
              onChange={(next) => setDraft({ ...draft, enabled: next })}
            />
          </Field>

          <Field
            label="しきい値"
            hint="0–100。低いほど厳しくなります（推奨: 50–60）。"
            htmlFor="spam-threshold"
          >
            <div className={cn("max-w-[420px]", !draft.enabled && "opacity-50")}>
              <div className="flex items-center gap-3">
                <input
                  id="spam-threshold"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={draft.threshold}
                  disabled={!draft.enabled}
                  onChange={(event) =>
                    setDraft({ ...draft, threshold: Number(event.target.value) })
                  }
                  className="h-1 flex-1 appearance-none rounded-full bg-selected accent-zinc-900"
                />
                <span className="w-10 shrink-0 text-right text-[13px] tabular-nums">
                  {draft.threshold}
                </span>
              </div>
              <div className="mt-1 flex justify-between text-[9px] text-zinc-300">
                <span>0 — 厳しい</span>
                <span>100 — 緩い</span>
              </div>
            </div>
          </Field>
        </div>
      </section>

      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">認証結果の重み</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            SPF / DKIM / DMARC が fail した場合に加算されるスコアです。
          </p>
        </header>
        <div className="grid gap-3 px-4 py-4 sm:grid-cols-3">
          <ScoreInput
            label="SPF fail"
            value={draft.spfFailScore}
            disabled={!draft.enabled}
            onChange={(score) => setDraft({ ...draft, spfFailScore: score })}
          />
          <ScoreInput
            label="DKIM fail"
            value={draft.dkimFailScore}
            disabled={!draft.enabled}
            onChange={(score) => setDraft({ ...draft, dkimFailScore: score })}
          />
          <ScoreInput
            label="DMARC fail"
            value={draft.dmarcFailScore}
            disabled={!draft.enabled}
            onChange={(score) => setDraft({ ...draft, dmarcFailScore: score })}
          />
        </div>
      </section>

      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">キーワード</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            件名・本文に含まれていた場合に加算されるスコアです。
          </p>
        </header>
        <div className="px-4">
          {draft.keywords.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-zinc-400">キーワードはありません。</p>
          ) : (
            <ul className="divide-y divide-line">
              {draft.keywords.map((keyword, index) => (
                <li key={`${keyword.value}-${index}`} className="flex items-center gap-2 py-2">
                  <input
                    aria-label="キーワード"
                    value={keyword.value}
                    onChange={(event) => updateKeyword(index, { value: event.target.value })}
                    className={inputClass + " h-8 flex-1"}
                  />
                  <input
                    aria-label="スコア"
                    type="number"
                    min={0}
                    max={100}
                    value={keyword.score}
                    onChange={(event) =>
                      updateKeyword(index, {
                        score: Math.min(100, Math.max(0, Number(event.target.value) || 0)),
                      })
                    }
                    className={inputClass + " h-8 w-[74px] tabular-nums"}
                  />
                  <button
                    type="button"
                    aria-label="キーワードを削除"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        keywords: draft.keywords.filter((_, current) => current !== index),
                      })
                    }
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-zinc-400 hover:bg-selected hover:text-ink"
                  >
                    <Trash2 size={12} strokeWidth={1.5} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() =>
              setDraft({ ...draft, keywords: [...draft.keywords, { value: "", score: 10 }] })
            }
            className="my-3 flex h-7 items-center gap-1 rounded-[3px] border border-line px-2.5 text-[10px] text-zinc-500 hover:bg-hover hover:text-ink"
          >
            <Plus size={11} strokeWidth={1.5} />
            キーワードを追加
          </button>
        </div>
      </section>

      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">ドメイン評価</h3>
        </header>
        <div className="px-4">
          <Field
            label="疑わしい TLD"
            hint="末尾が一致する送信元ドメインへ加点します（例: xyz, top）。"
          >
            <TagListEditor
              values={draft.suspiciousTlds}
              onChange={(next) => setDraft({ ...draft, suspiciousTlds: next })}
              placeholder="xyz"
              description="ドットなしの TLD を入力してください。"
            />
          </Field>
        </div>
      </section>

      <section className="rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">許可・拒否リスト</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            許可リストは判定をスキップします。拒否リストは受信時点で破棄されます。
          </p>
        </header>
        <div className="px-4">
          <Field label="許可リスト" hint="メールアドレスまたはドメイン（@example.com）。">
            <TagListEditor
              values={draft.allowlist}
              onChange={(next) => setDraft({ ...draft, allowlist: next })}
              placeholder="partner@example.com"
            />
          </Field>
          <Field label="拒否リスト" hint="ここに一致する送信元は受信せず破棄します。">
            <TagListEditor
              values={draft.blocklist}
              onChange={(next) => setDraft({ ...draft, blocklist: next })}
              placeholder="spam@example.com"
            />
          </Field>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />
    </div>
  );
}

function ScoreInput({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (score: number) => void;
}) {
  return (
    <label className={cn("block", disabled && "opacity-50")}>
      <span className="mb-1 block text-[9.5px] text-zinc-400">{label}</span>
      <input
        type="number"
        min={0}
        max={100}
        value={value}
        disabled={disabled}
        onChange={(event) =>
          onChange(Math.min(100, Math.max(0, Number(event.target.value) || 0)))
        }
        className={inputClass + " tabular-nums"}
      />
    </label>
  );
}
