"use client";

import { useEffect, useMemo, useState } from "react";
import type { ListDensity, UiSettings } from "@/lib/types";
import { Field, SaveBar, Select, TextArea, Toggle, inputClass } from "@/components/settings/primitives";

interface Props {
  value: UiSettings;
  onSave: (value: UiSettings) => Promise<boolean>;
}

export function InterfaceSection({ value, onSave }: Props) {
  const [draft, setDraft] = useState<UiSettings>(value);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(value), [draft, value]);
  const footerValid = draft.noreplyFooter.trim().length > 0;

  async function save() {
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    setStatus(ok ? "saved" : "error");
  }

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">送信</h3>
        </header>
        <div className="px-4">
          <Field
            label="送信遅延"
            hint="送信ボタンを押してから実際に送るまでの猶予です。0 で即時送信。"
            htmlFor="send-delay"
          >
            <div className="flex items-center gap-2">
              <input
                id="send-delay"
                type="number"
                min={0}
                max={30}
                value={draft.sendDelaySeconds}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    sendDelaySeconds: Math.min(30, Math.max(0, Number(event.target.value) || 0)),
                  })
                }
                className={inputClass + " max-w-[90px] tabular-nums"}
              />
              <span className="text-[11px] text-zinc-500">秒</span>
            </div>
          </Field>

          <Field
            label="外部ドメインの確認"
            hint="senaf.me 以外の宛先がある場合、送信前に確認画面を表示します。"
          >
            <Toggle
              label="外部ドメインの確認"
              checked={draft.confirmExternal}
              onChange={(next) => setDraft({ ...draft, confirmExternal: next })}
            />
          </Field>

          <Field
            label="noreply フッター"
            hint="noreply で送信するとき、本文末尾に自動で付与されます。編集できます。"
            htmlFor="noreply-footer"
          >
            <div>
              <TextArea
                id="noreply-footer"
                rows={3}
                value={draft.noreplyFooter}
                onChange={(event) => setDraft({ ...draft, noreplyFooter: event.target.value })}
                className="text-[11.5px]"
              />
              <div className="mt-2 rounded-[4px] border border-line bg-hover px-3 py-2">
                <p className="text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">
                  preview
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[10.5px] leading-5 text-zinc-500">
                  {draft.noreplyFooter.trim() || "（空 — 送信時に付与されません）"}
                </p>
              </div>
              {!footerValid ? (
                <p className="mt-1.5 text-[9.5px] text-zinc-500">
                  空欄の場合、noreply のフッターは付与されません。
                </p>
              ) : null}
            </div>
          </Field>
        </div>
      </section>

      <section className="rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">表示と操作</h3>
        </header>
        <div className="px-4">
          <Field label="1 ページの件数" htmlFor="page-size">
            <Select
              ariaLabel="1 ページの件数"
              value={String(draft.pageSize)}
              className="max-w-[180px]"
              onChange={(event) => setDraft({ ...draft, pageSize: Number(event.target.value) })}
            >
              {[10, 20, 25, 50, 75, 100].map((size) => (
                <option key={size} value={size}>
                  {size} 件
                </option>
              ))}
            </Select>
          </Field>

          <Field label="一覧の密度">
            <Select
              ariaLabel="一覧の密度"
              value={draft.density}
              className="max-w-[220px]"
              onChange={(event) =>
                setDraft({ ...draft, density: event.target.value as ListDensity })
              }
            >
              <option value="comfortable">ゆったり（プレビュー付き）</option>
              <option value="compact">コンパクト</option>
            </Select>
          </Field>

          <Field
            label="キーボードショートカット"
            hint="j / k 移動、Enter で開く、s スター、c 新規作成、Delete でゴミ箱。"
          >
            <Toggle
              label="キーボードショートカット"
              checked={draft.shortcutsEnabled}
              onChange={(next) => setDraft({ ...draft, shortcutsEnabled: next })}
            />
          </Field>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />
    </div>
  );
}
