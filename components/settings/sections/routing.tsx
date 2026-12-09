"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MAILBOXES } from "@/config/mailboxes";
import type {
  FilterAction,
  FilterActionType,
  FilterConditions,
  FilterMatchMode,
  FilterRule,
  RoutingSettings,
} from "@/lib/types";
import { Field, SaveBar, Select, TextInput, Toggle, inputClass } from "@/components/settings/primitives";
import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/cn";

interface Props {
  value: RoutingSettings;
  rules: FilterRule[];
  onRulesChange: (rules: FilterRule[]) => void;
  onSave: (value: RoutingSettings) => Promise<boolean>;
}

interface DraftRule {
  id: string | null;
  name: string;
  enabled: boolean;
  match: FilterMatchMode;
  conditions: FilterConditions;
  actions: FilterAction[];
  priority: number;
}

const EMPTY_RULE: DraftRule = {
  id: null,
  name: "",
  enabled: true,
  match: "all",
  conditions: {},
  actions: [{ type: "move", folder: "inbox" }],
  priority: 100,
};

const ACTION_LABELS: Record<FilterActionType, string> = {
  move: "移動",
  star: "スター",
  mark_read: "既読",
  mark_spam: "迷惑メール",
};

export function RoutingSection({ value, rules, onRulesChange, onSave }: Props) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<RoutingSettings>(value);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [editor, setEditor] = useState<DraftRule | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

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

  function toggleCard(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function persistRule(rule: DraftRule) {
    if (!rule.name.trim()) {
      toast("ルール名を入力してください", "error");
      return;
    }
    const hasCondition = Object.values(rule.conditions).some((entry) => entry?.trim());
    if (!hasCondition) {
      toast("条件を 1 つ以上入力してください", "error");
      return;
    }
    try {
      const body = {
        name: rule.name.trim(),
        enabled: rule.enabled,
        match: rule.match,
        conditions: Object.fromEntries(
          Object.entries(rule.conditions).filter(([, entry]) => entry?.trim()),
        ),
        actions: rule.actions,
        priority: rule.priority,
      };
      const response = await fetch(
        rule.id ? `/api/settings/filters/${rule.id}` : "/api/settings/filters",
        {
          method: rule.id ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const data = (await response.json()) as { ok?: boolean; rule?: FilterRule; error?: string };
      if (!response.ok || !data.rule) throw new Error(data.error ?? "保存に失敗しました");
      const saved = data.rule;
      onRulesChange(
        rule.id ? rules.map((entry) => (entry.id === saved.id ? saved : entry)) : [...rules, saved],
      );
      setEditor(null);
      toast("フィルタールールを保存しました");
    } catch (error) {
      toast(error instanceof Error ? error.message : "保存に失敗しました", "error");
    }
  }

  async function removeRule(id: string) {
    try {
      const response = await fetch(`/api/settings/filters/${id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete_failed");
      onRulesChange(rules.filter((entry) => entry.id !== id));
      toast("ルールを削除しました");
    } catch {
      toast("ルールを削除できませんでした", "error");
    }
  }

  async function toggleRule(rule: FilterRule) {
    try {
      const response = await fetch(`/api/settings/filters/${rule.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !rule.enabled }),
      });
      const data = (await response.json()) as { rule?: FilterRule };
      if (!response.ok || !data.rule) throw new Error("update_failed");
      onRulesChange(rules.map((entry) => (entry.id === data.rule!.id ? data.rule! : entry)));
    } catch {
      toast("更新できませんでした", "error");
    }
  }

  const aggregateTarget = draft.catchAll.target ?? MAILBOXES[0]?.address ?? "";

  return (
    <div>
      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">アドレス拡張</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            info+amazon@senaf.me のような +タグ付きアドレスを、info@ と同じ受信箱へ振り分けます。
          </p>
        </header>
        <div className="px-4">
          <Field label="+タグを受け付ける" hint="無効にすると +tag 付きの宛先は一覧から外れます。">
            <Toggle
              label="+タグを受け付ける"
              checked={draft.plusTagEnabled}
              onChange={(next) => setDraft({ ...draft, plusTagEnabled: next })}
            />
          </Field>
          <Field label="+タグを表示" hint="一覧に控えめな #tag ラベルを表示します。">
            <Toggle
              label="+タグを表示"
              checked={draft.showPlusTag}
              disabled={!draft.plusTagEnabled}
              onChange={(next) => setDraft({ ...draft, showPlusTag: next })}
            />
          </Field>
        </div>
      </section>

      <section className="mb-4 rounded-[5px] border border-line bg-white">
        <header className="border-b border-line px-4 py-3">
          <h3 className="text-[12px] font-medium tracking-tight">キャッチオール</h3>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            設定済みアドレス以外（unknown@senaf.me など）に届いたメールの扱いです。
          </p>
        </header>
        <div className="px-4">
          <Field label="未定義アドレス">
            <Select
              ariaLabel="キャッチオールの扱い"
              value={draft.catchAll.mode}
              className="max-w-[340px]"
              onChange={(event) => {
                const mode = event.target.value as RoutingSettings["catchAll"]["mode"];
                setDraft({
                  ...draft,
                  catchAll: {
                    mode,
                    target:
                      mode === "aggregate"
                        ? draft.catchAll.target ?? MAILBOXES[0]?.address ?? null
                        : null,
                  },
                });
              }}
            >
              <option value="reject">拒否する</option>
              <option value="aggregate">指定アドレスへ集約</option>
              <option value="spam">迷惑メールへ</option>
            </Select>
          </Field>
          {draft.catchAll.mode === "aggregate" ? (
            <Field label="集約先" hint="config/mailboxes.ts に定義されたアドレスのみ選択できます。">
              <Select
                ariaLabel="キャッチオール集約先"
                value={aggregateTarget}
                className="max-w-[340px]"
                onChange={(event) =>
                  setDraft({ ...draft, catchAll: { ...draft.catchAll, target: event.target.value } })
                }
              >
                {MAILBOXES.map((mailbox) => (
                  <option key={mailbox.address} value={mailbox.address}>
                    {mailbox.address}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
      </section>

      <section className="rounded-[5px] border border-line bg-white">
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
          <div>
            <h3 className="text-[12px] font-medium tracking-tight">フィルタールール</h3>
            <p className="mt-0.5 text-[10px] leading-4 text-muted">
              受信時に上から順に評価され、最初に一致したルールのアクションが適用されます。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditor({ ...EMPTY_RULE })}
            className="flex h-7 shrink-0 items-center gap-1 rounded-[4px] border border-line px-2.5 text-[10.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
          >
            <Plus size={12} strokeWidth={1.5} />
            追加
          </button>
        </header>

        <div className="divide-y divide-line">
          {rules.length === 0 ? (
            <p className="px-4 py-8 text-center text-[11px] text-zinc-400">
              フィルタールールはありません。
            </p>
          ) : (
            [...rules]
              .sort((a, b) => a.priority - b.priority)
              .map((rule) => {
                const open = expanded.has(rule.id);
                return (
                  <div key={rule.id}>
                    <div className="flex items-center gap-2 px-4 py-2.5">
                      <Toggle
                        label={`${rule.name} を有効化`}
                        checked={rule.enabled}
                        onChange={() => void toggleRule(rule)}
                      />
                      <button
                        type="button"
                        onClick={() => toggleCard(rule.id)}
                        aria-expanded={open}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-[11.5px] font-medium">{rule.name}</p>
                        <p className="mt-0.5 truncate text-[9.5px] text-zinc-400">
                          {describeRule(rule)}
                        </p>
                      </button>
                      <span className="shrink-0 text-[9px] tabular-nums text-zinc-400">
                        {rule.priority}
                      </span>
                      <button
                        type="button"
                        aria-label="編集"
                        onClick={() =>
                          setEditor({
                            id: rule.id,
                            name: rule.name,
                            enabled: rule.enabled,
                            match: rule.match,
                            conditions: { ...rule.conditions },
                            actions: rule.actions.map((action) => ({ ...action })),
                            priority: rule.priority,
                          })
                        }
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-zinc-400 hover:bg-selected hover:text-ink"
                      >
                        <Pencil size={12} strokeWidth={1.5} />
                      </button>
                      <button
                        type="button"
                        aria-label="削除"
                        onClick={() => void removeRule(rule.id)}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-zinc-400 hover:bg-selected hover:text-ink"
                      >
                        <Trash2 size={12} strokeWidth={1.5} />
                      </button>
                      <ChevronDown
                        size={12}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className={cn(
                          "shrink-0 text-zinc-300 transition-transform",
                          open ? "rotate-180" : "",
                        )}
                      />
                    </div>
                    <AnimatePresence initial={false}>
                      {open ? (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className="overflow-hidden bg-hover"
                        >
                          <dl className="grid gap-1 px-4 py-3 text-[10px] text-zinc-500 sm:grid-cols-[110px_1fr]">
                            <dt className="uppercase tracking-[0.1em] text-zinc-400">条件</dt>
                            <dd>
                              {describeConditions(rule.conditions, rule.match)}
                            </dd>
                            <dt className="uppercase tracking-[0.1em] text-zinc-400">動作</dt>
                            <dd>
                              {rule.actions
                                .map(
                                  (action) =>
                                    `${ACTION_LABELS[action.type]}${
                                      action.folder ? ` → ${action.folder}` : ""
                                    }`,
                                )
                                .join(" / ")}
                            </dd>
                          </dl>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                );
              })
          )}
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />

      <RuleEditor
        draft={editor}
        onClose={() => setEditor(null)}
        onSave={(rule) => void persistRule(rule)}
      />
    </div>
  );
}

function describeRule(rule: FilterRule): string {
  return `${rule.match === "all" ? "すべて" : "いずれか"}一致 — ${describeConditions(
    rule.conditions,
    rule.match,
  )}`;
}

function describeConditions(conditions: FilterConditions, match: FilterMatchMode): string {
  const parts: string[] = [];
  if (conditions.fromDomain) parts.push(`from: ${conditions.fromDomain}`);
  if (conditions.subjectKeyword) parts.push(`件名: ${conditions.subjectKeyword}`);
  if (conditions.bodyKeyword) parts.push(`本文: ${conditions.bodyKeyword}`);
  if (conditions.toTag) parts.push(`tag: ${conditions.toTag}`);
  return parts.length ? parts.join(match === "all" ? " かつ " : " または ") : "条件なし";
}

function RuleEditor({
  draft,
  onClose,
  onSave,
}: {
  draft: DraftRule | null;
  onClose: () => void;
  onSave: (rule: DraftRule) => void;
}) {
  const [local, setLocal] = useState<DraftRule | null>(draft);

  useEffect(() => {
    setLocal(draft);
  }, [draft]);

  if (!local) return null;

  function updateCondition(key: keyof FilterConditions, value: string) {
    setLocal({ ...local!, conditions: { ...local!.conditions, [key]: value } });
  }

  function updateAction(index: number, patch: Partial<FilterAction>) {
    setLocal({
      ...local!,
      actions: local!.actions.map((action, current) =>
        current === index ? { ...action, ...patch } : action,
      ),
    });
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-hover p-0 sm:items-center sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        role="dialog"
        aria-label={local.id ? "ルールを編集" : "ルールを追加"}
        className="flex max-h-[calc(100dvh-1rem)] w-full max-w-[560px] flex-col rounded-t-[8px] border border-line bg-white sm:rounded-[6px]"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
          <h3 className="text-[12px] font-medium">{local.id ? "ルールを編集" : "ルールを追加"}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 hover:bg-selected hover:text-ink"
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <input
              aria-label="ルール名"
              value={local.name}
              onChange={(event) => setLocal({ ...local, name: event.target.value })}
              placeholder="ルール名 — 例: 問い合わせをスター"
              className={inputClass}
            />
            <Toggle
              label="ルールを有効化"
              checked={local.enabled}
              onChange={(next) => setLocal({ ...local, enabled: next })}
            />
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">条件</p>
            <div className="flex items-center gap-1">
              {(["all", "any"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLocal({ ...local, match: mode })}
                  className={cn(
                    "h-6 rounded-[3px] px-2 text-[10px] transition-colors",
                    local.match === mode
                      ? "bg-selected text-ink"
                      : "text-zinc-500 hover:text-ink",
                  )}
                >
                  {mode === "all" ? "すべて一致" : "いずれか一致"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <LabeledInput
              label="送信元ドメイン"
              placeholder="example.com"
              value={local.conditions.fromDomain ?? ""}
              onChange={(value) => updateCondition("fromDomain", value)}
            />
            <LabeledInput
              label="宛先 +タグ"
              placeholder="amazon"
              value={local.conditions.toTag ?? ""}
              onChange={(value) => updateCondition("toTag", value)}
            />
            <LabeledInput
              label="件名キーワード"
              placeholder="請求"
              value={local.conditions.subjectKeyword ?? ""}
              onChange={(value) => updateCondition("subjectKeyword", value)}
            />
            <LabeledInput
              label="本文キーワード"
              placeholder="見積"
              value={local.conditions.bodyKeyword ?? ""}
              onChange={(value) => updateCondition("bodyKeyword", value)}
            />
          </div>

          <p className="mt-6 text-[10px] uppercase tracking-[0.14em] text-zinc-400">動作</p>
          <div className="mt-2 space-y-2">
            {local.actions.map((action, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <Select
                  ariaLabel="動作の種類"
                  value={action.type}
                  className="w-[130px]"
                  onChange={(event) =>
                    updateAction(index, {
                      type: event.target.value as FilterActionType,
                      folder: event.target.value === "move" ? (action.folder ?? "inbox") : undefined,
                    })
                  }
                >
                  {(Object.keys(ACTION_LABELS) as FilterActionType[]).map((type) => (
                    <option key={type} value={type}>
                      {ACTION_LABELS[type]}
                    </option>
                  ))}
                </Select>
                {action.type === "move" ? (
                  <Select
                    ariaLabel="移動先"
                    value={action.folder ?? "inbox"}
                    className="w-[130px]"
                    onChange={(event) =>
                      updateAction(index, {
                        folder: event.target.value as FilterAction["folder"],
                      })
                    }
                  >
                    <option value="inbox">受信トレイ</option>
                    <option value="spam">迷惑メール</option>
                    <option value="trash">ゴミ箱</option>
                  </Select>
                ) : null}
                {local.actions.length > 1 ? (
                  <button
                    type="button"
                    aria-label="動作を削除"
                    onClick={() =>
                      setLocal({
                        ...local,
                        actions: local.actions.filter((_, current) => current !== index),
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 hover:bg-selected hover:text-ink"
                  >
                    <Trash2 size={12} strokeWidth={1.5} />
                  </button>
                ) : null}
              </div>
            ))}
            {local.actions.length < 5 ? (
              <button
                type="button"
                onClick={() =>
                  setLocal({ ...local, actions: [...local.actions, { type: "star" }] })
                }
                className="flex h-7 items-center gap-1 rounded-[3px] border border-line px-2 text-[10px] text-zinc-500 hover:bg-hover hover:text-ink"
              >
                <Plus size={11} strokeWidth={1.5} />
                動作を追加
              </button>
            ) : null}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <span className="text-[10.5px] text-zinc-500">優先度</span>
            <input
              type="number"
              min={0}
              max={9999}
              value={local.priority}
              onChange={(event) =>
                setLocal({ ...local, priority: Math.max(0, Number(event.target.value) || 0) })
              }
              className={inputClass + " max-w-[110px] tabular-nums"}
            />
            <span className="text-[9.5px] text-zinc-400">小さいほど先に評価されます</span>
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-[4px] border border-line px-3.5 text-[11px] text-zinc-600 hover:bg-hover hover:text-ink"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={() => onSave(local)}
            className="h-8 rounded-[4px] bg-ink px-4 text-[11px] font-medium text-white hover:opacity-85"
          >
            保存
          </button>
        </footer>
      </motion.div>
    </div>
  );
}

function LabeledInput({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[9.5px] text-zinc-400">{label}</span>
      <TextInput
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
