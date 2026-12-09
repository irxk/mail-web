"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Lock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { MAILBOXES, modeLabel } from "@/config/mailboxes";
import type { MailboxSettings, NoreplyInboundMode } from "@/lib/types";
import {
  Field,
  SaveBar,
  Select,
  TextArea,
  TextInput,
  Toggle,
  inputClass,
} from "@/components/settings/primitives";
import { cn } from "@/lib/cn";

interface Props {
  value: MailboxSettings[];
  onSave: (value: MailboxSettings[]) => Promise<boolean>;
}

export function MailboxSection({ value, onSave }: Props) {
  const [draft, setDraft] = useState<MailboxSettings[]>(value);
  const [expanded, setExpanded] = useState<Set<string>>(new Set([value[0]?.address ?? ""]));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(value), [draft, value]);

  function update(address: string, patch: Partial<MailboxSettings>) {
    setDraft((prev) => prev.map((entry) => (entry.address === address ? { ...entry, ...patch } : entry)));
  }

  function toggleCard(address: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(address)) next.delete(address);
      else next.add(address);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    setStatus(ok ? "saved" : "error");
  }

  return (
    <div>
      <div className="mb-4 rounded-[5px] border border-line bg-hover px-4 py-3">
        <p className="text-[10.5px] leading-5 text-muted">
          アドレスの追加・削除は <code className="text-[10px] text-ink">config/mailboxes.ts</code>{" "}
          で行います。表示名・署名・送信可否・自動返信はここから即時変更できます。
        </p>
      </div>

      <div className="space-y-3">
        {draft.map((mailbox) => {
          const config = MAILBOXES.find((entry) => entry.address === mailbox.address);
          const open = expanded.has(mailbox.address);
          return (
            <section key={mailbox.address} className="overflow-hidden rounded-[5px] border border-line bg-white">
              <button
                type="button"
                onClick={() => toggleCard(mailbox.address)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-hover"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium">{mailbox.address}</span>
                    <span className="rounded-[2px] border border-line px-1.5 py-[1px] text-[8.5px] uppercase tracking-[0.08em] text-zinc-400">
                      {config?.isNoreply ? "送信専用" : modeLabel(mailbox.mode)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[9.5px] text-zinc-400">
                    {mailbox.displayName} — {config?.purpose}
                  </p>
                </div>
                {config?.isNoreply ? (
                  <Lock size={12} strokeWidth={1.5} className="shrink-0 text-zinc-300" />
                ) : null}
                <ChevronDown
                  size={14}
                  strokeWidth={1.5}
                  className={cn(
                    "shrink-0 text-zinc-400 transition-transform duration-200",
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
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden border-t border-line"
                  >
                    <div className="px-4">
                      <Field label="表示名" hint="From ヘッダーに表示される名前です。" htmlFor={`name-${mailbox.address}`}>
                        <TextInput
                          id={`name-${mailbox.address}`}
                          value={mailbox.displayName}
                          onChange={(event) => update(mailbox.address, { displayName: event.target.value })}
                          maxLength={120}
                        />
                      </Field>

                      <Field
                        label="送信可否"
                        hint={
                          config?.isNoreply
                            ? "noreply は常に送信専用です。"
                            : "受信専用にすると送信元の選択肢から外れます。"
                        }
                        htmlFor={`mode-${mailbox.address}`}
                      >
                        {config?.isNoreply ? (
                          <div className="flex h-9 items-center gap-2 rounded-[4px] border border-line bg-hover px-2.5 text-[11.5px] text-zinc-500">
                            <Lock size={12} strokeWidth={1.5} />
                            送信専用（固定）
                          </div>
                        ) : (
                          <Select
                            value={mailbox.mode}
                            ariaLabel="送信可否"
                            className="max-w-[280px]"
                            onChange={(event) =>
                              update(mailbox.address, {
                                mode: event.target.value as MailboxSettings["mode"],
                              })
                            }
                          >
                            <option value="send_receive">送受信可能</option>
                            <option value="receive_only">受信専用</option>
                            <option value="send_only">送信専用</option>
                          </Select>
                        )}
                      </Field>

                      <Field label="Reply-To" hint="空欄なら From と同じアドレスに返信されます。">
                        <TextInput
                          value={mailbox.replyTo ?? ""}
                          placeholder="任意 — 例: help@senaf.me"
                          onChange={(event) =>
                            update(mailbox.address, { replyTo: event.target.value || null })
                          }
                        />
                      </Field>

                      <Field label="デフォルト署名" hint="送信時に本文の末尾へ自動挿入されます。">
                        <TextArea
                          value={mailbox.signature}
                          rows={5}
                          onChange={(event) => update(mailbox.address, { signature: event.target.value })}
                          className="font-mono text-[11px]"
                        />
                      </Field>

                      {config?.isNoreply ? (
                        <Field
                          label="noreply 宛ての受信"
                          hint="外部から返信が届いたときの扱いを指定します。"
                        >
                          <Select
                            value={mailbox.noreplyInbound}
                            className="max-w-[320px]"
                            onChange={(event) =>
                              update(mailbox.address, {
                                noreplyInbound: event.target.value as NoreplyInboundMode,
                              })
                            }
                          >
                            <option value="trash">ゴミ箱へ移動</option>
                            <option value="autoreply">自動返信で案内して受信</option>
                            <option value="keep">そのまま受信</option>
                          </Select>
                        </Field>
                      ) : null}

                      <div className="border-b border-line py-3.5">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-[11.5px] font-medium">自動返信</p>
                            <p className="mt-1 text-[9.5px] leading-4 text-zinc-400">
                              同じ相手にはクールダウン時間内に再送しません。
                            </p>
                          </div>
                          <Toggle
                            checked={mailbox.autoreply.enabled}
                            label="自動返信"
                            onChange={(next) =>
                              update(mailbox.address, {
                                autoreply: { ...mailbox.autoreply, enabled: next },
                              })
                            }
                          />
                        </div>
                        <AnimatePresence initial={false}>
                          {mailbox.autoreply.enabled ? (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-4 space-y-2.5">
                                <TextInput
                                  aria-label="自動返信の件名"
                                  value={mailbox.autoreply.subject}
                                  placeholder="自動返信の件名"
                                  onChange={(event) =>
                                    update(mailbox.address, {
                                      autoreply: { ...mailbox.autoreply, subject: event.target.value },
                                    })
                                  }
                                />
                                <TextArea
                                  aria-label="自動返信の本文"
                                  value={mailbox.autoreply.body}
                                  rows={5}
                                  placeholder="自動返信の本文"
                                  onChange={(event) =>
                                    update(mailbox.address, {
                                      autoreply: { ...mailbox.autoreply, body: event.target.value },
                                    })
                                  }
                                />
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-zinc-400">クールダウン</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={2160}
                                    value={mailbox.autoreply.cooldownHours}
                                    onChange={(event) =>
                                      update(mailbox.address, {
                                        autoreply: {
                                          ...mailbox.autoreply,
                                          cooldownHours: Math.max(
                                            1,
                                            Number(event.target.value) || 1,
                                          ),
                                        },
                                      })
                                    }
                                    className={inputClass + " max-w-[90px] tabular-nums"}
                                  />
                                  <span className="text-[10px] text-zinc-400">時間</span>
                                </div>
                              </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                      </div>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </section>
          );
        })}
      </div>

      <SaveBar dirty={dirty} saving={saving} status={status} onSave={() => void save()} />
    </div>
  );
}
