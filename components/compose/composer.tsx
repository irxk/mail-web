"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  Minus,
  Paperclip,
  Save,
  Send,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MAILBOXES,
  NOREPLY_MAILBOX,
  getMailbox,
  modeCanSend,
  modeLabel,
} from "@/config/mailboxes";
import { useAppData } from "@/components/shell/app-data";
import { useToast } from "@/components/shell/toast";
import type { ComposerState } from "@/components/compose/types";
import { formatAddress } from "@/config/mailboxes";
import { cn } from "@/lib/cn";

interface ComposerProps {
  state: ComposerState;
  onPatch: (patch: Partial<ComposerState>) => void;
  onClose: () => void;
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function parseRecipients(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[,;\n]+/)
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

function humanizeError(code: string): string {
  switch (code) {
    case "unauthorized":
      return "セッションが切れました。再読み込みしてください。";
    case "rate_limited":
      return "送信回数が多すぎます。少し待ってからお試しください。";
    case "mailbox_not_sendable":
      return "このアドレスからは送信できません。";
    case "unknown_sender":
      return "送信元アドレスが無効です。";
    default:
      return code || "送信に失敗しました。";
  }
}

export function ComposerPanel({ state, onPatch, onClose }: ComposerProps) {
  const router = useRouter();
  const { settings } = useAppData();
  const { toast } = useToast();

  const [touched, setTouched] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [confirmExternal, setConfirmExternal] = useState(false);

  const draftIdRef = useRef<string | null>(state.draftId);
  const sentRef = useRef(false);
  const sendingRef = useRef(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const mailboxSettings = settings.mailboxes.find((entry) => entry.address === state.from) ?? null;
  const isNoreply = state.from === NOREPLY_MAILBOX.address;
  const signature = mailboxSettings?.signature?.trim() || "";
  const footer = isNoreply ? settings.ui.noreplyFooter.trim() : "";
  const isLocked = state.mode === "noreply-close";

  const sendable = useMemo(() => {
    return MAILBOXES.filter((mailbox) => {
      const entry = settings.mailboxes.find((item) => item.address === mailbox.address);
      return entry ? modeCanSend(entry.mode) : modeCanSend(mailbox.defaultMode);
    });
  }, [settings.mailboxes]);

  const externalDomains = useMemo(() => {
    const all = [
      ...parseRecipients(state.to),
      ...parseRecipients(state.cc),
      ...parseRecipients(state.bcc),
    ];
    return Array.from(
      new Set(
        all
          .map((address) => address.split("@")[1] ?? "")
          .filter((domain) => domain && domain !== "senaf.me"),
      ),
    );
  }, [state.to, state.cc, state.bcc]);

  const title =
    state.mode === "noreply-close"
      ? "返信不要としてクローズ"
      : state.mode === "reply"
        ? "返信"
        : state.mode === "draft"
          ? "下書きを編集"
          : "新規メッセージ";

  useEffect(() => {
    if (!state.open) return;
    const timer = setTimeout(() => bodyRef.current?.focus(), 120);
    return () => clearTimeout(timer);
  }, [state.open]);

  const patch = useCallback(
    (next: Partial<ComposerState>) => {
      setTouched(true);
      onPatch(next);
    },
    [onPatch],
  );

  const saveDraft = useCallback(
    async (manual: boolean) => {
      if (sendingRef.current) return;
      const to = parseRecipients(state.to);
      const cc = parseRecipients(state.cc);
      const bcc = parseRecipients(state.bcc);
      const hasContent =
        state.text.trim() || state.subject.trim() || to.length > 0 || cc.length > 0 || bcc.length > 0;
      if (!hasContent) {
        if (manual) toast("下書きにする内容がありません", "error");
        return;
      }
      setSavingDraft(true);
      try {
        const response = await fetch("/api/drafts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: draftIdRef.current,
            from: state.from,
            to,
            cc,
            bcc,
            subject: state.subject,
            text: state.text,
            threadId: state.threadId,
            inReplyTo: state.inReplyTo,
            references: state.references,
          }),
        });
        const data = (await response.json()) as { id?: string; ok?: boolean; error?: string };
        if (!response.ok || !data.id) throw new Error(data.error ?? "draft_failed");
        draftIdRef.current = data.id;
        setSavedAt(new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }));
        if (manual) toast("下書きを保存しました");
      } catch {
        if (manual) toast("下書きを保存できませんでした", "error");
      } finally {
        setSavingDraft(false);
      }
    },
    [state.bcc, state.cc, state.from, state.inReplyTo, state.references, state.subject, state.text, state.threadId, state.to, toast],
  );

  useEffect(() => {
    if (!state.open || !touched || sending || sentRef.current) return;
    const timer = setTimeout(() => {
      void saveDraft(false);
    }, 1600);
    return () => clearTimeout(timer);
  }, [saveDraft, sending, state.open, touched]);

  const sendNow = useCallback(async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    sentRef.current = true;
    try {
      const to = parseRecipients(state.to);
      const cc = parseRecipients(state.cc);
      const bcc = parseRecipients(state.bcc);
      const response = await fetch("/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          from: state.from,
          to,
          cc,
          bcc,
          subject: state.subject,
          text: state.text,
          threadId: state.threadId,
          inReplyTo: state.inReplyTo,
          references: state.references,
          draftId: draftIdRef.current,
          mode: state.mode === "noreply-close" ? "noreply-close" : "normal",
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok) throw new Error(humanizeError(data.error ?? "send_failed"));
      toast(isNoreply ? "noreply で送信しました" : "送信しました");
      setSending(false);
      sendingRef.current = false;
      onClose();
      router.refresh();
    } catch (err) {
      sentRef.current = false;
      sendingRef.current = false;
      setSending(false);
      setError(err instanceof Error ? err.message : "送信に失敗しました");
    }
  }, [isNoreply, onClose, router, state.bcc, state.cc, state.from, state.inReplyTo, state.mode, state.references, state.subject, state.text, state.threadId, state.to, toast]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      void sendNow();
      return;
    }
    const timer = setTimeout(() => {
      setCountdown((current) => (current === null ? null : current - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, sendNow]);

  const validate = useCallback((): string | null => {
    const to = parseRecipients(state.to);
    const cc = parseRecipients(state.cc);
    const bcc = parseRecipients(state.bcc);
    if (to.length === 0) return "宛先を入力してください。";
    const invalid = [...to, ...cc, ...bcc].find((address) => !EMAIL_PATTERN.test(address));
    if (invalid) return `メールアドレスの形式が正しくありません: ${invalid}`;
    if (!state.subject.trim()) return "件名を入力してください。";
    if (!mailboxSettings) return "送信元アドレスが無効です。";
    if (!modeCanSend(mailboxSettings.mode)) return "このアドレスからは送信できません。";
    return null;
  }, [mailboxSettings, state.bcc, state.cc, state.subject, state.to]);

  const beginSend = useCallback(() => {
    const message = validate();
    if (message) {
      setError(message);
      return;
    }
    setError(null);
    if (settings.ui.confirmExternal && externalDomains.length > 0) {
      setConfirmExternal(true);
      return;
    }
    if (settings.ui.sendDelaySeconds > 0) {
      setCountdown(settings.ui.sendDelaySeconds);
      setCollapsed(false);
    } else {
      void sendNow();
    }
  }, [externalDomains.length, sendNow, settings.ui.confirmExternal, settings.ui.sendDelaySeconds, validate]);

  const confirmAndSend = useCallback(() => {
    setConfirmExternal(false);
    if (settings.ui.sendDelaySeconds > 0) {
      setCountdown(settings.ui.sendDelaySeconds);
    } else {
      void sendNow();
    }
  }, [sendNow, settings.ui.sendDelaySeconds]);

  const requestClose = useCallback(() => {
    if (sendingRef.current) return;
    setCountdown(null);
    if (touched && !sentRef.current) void saveDraft(false);
    onClose();
  }, [onClose, saveDraft, touched]);

  const selectedMailbox = getMailbox(state.from);

  return (
    <AnimatePresence>
      {state.open ? (
        collapsed ? (
          <motion.button
            key="collapsed"
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setCollapsed(false)}
            className="fixed bottom-5 right-5 z-[60] flex w-[300px] items-center gap-3 rounded-[5px] border border-line bg-white px-3.5 py-2.5 text-left transition-colors hover:bg-hover"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium">
                {state.subject || "（件名なし）"}
              </span>
              <span className="mt-0.5 block truncate text-[10px] text-zinc-400">
                下書き — {state.to || "宛先未設定"}
              </span>
            </span>
            <span
              role="button"
              tabIndex={0}
              aria-label="閉じる"
              onClick={(event) => {
                event.stopPropagation();
                requestClose();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.stopPropagation();
                  requestClose();
                }
              }}
              className="p-1 text-zinc-400 hover:text-ink"
            >
              <X size={14} strokeWidth={1.5} />
            </span>
          </motion.button>
        ) : (
          <motion.section
            key="composer"
            role="dialog"
            aria-label={title}
            initial={{ opacity: 0, y: 18, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.995 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-[60] flex h-dvh w-full flex-col bg-white sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(690px,calc(100dvh-3rem))] sm:w-[600px] sm:rounded-[6px] sm:border sm:border-line"
          >
            <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <h2 className="truncate text-[12px] font-medium tracking-tight">{title}</h2>
                {isNoreply ? (
                  <motion.span
                    initial={{ opacity: 0, y: -2 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-[3px] border border-line px-1.5 py-[2px] text-[9px] uppercase tracking-[0.12em] text-zinc-500"
                  >
                    送信専用
                  </motion.span>
                ) : null}
              </div>
              <div className="flex items-center gap-1">
                {savedAt ? (
                  <span className="mr-1 hidden text-[10px] tabular-nums text-zinc-400 sm:inline">
                    下書き保存 {savedAt}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  aria-label="最小化"
                  className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink"
                >
                  <Minus size={15} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label="閉じる"
                  className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink"
                >
                  <X size={15} strokeWidth={1.5} />
                </button>
              </div>
            </header>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-11 items-center gap-3 border-b border-line px-4">
                <span className="w-10 shrink-0 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                  From
                </span>
                <div className="relative min-w-0 flex-1">
                  <select
                    aria-label="送信元"
                    value={state.from}
                    disabled={isLocked || sending}
                    onChange={(event) => patch({ from: event.target.value })}
                    className="h-9 w-full appearance-none bg-transparent pr-7 text-[12.5px] text-ink outline-none disabled:opacity-70"
                  >
                    {isLocked ? (
                      <option value={NOREPLY_MAILBOX.address}>
                        {NOREPLY_MAILBOX.address}
                      </option>
                    ) : (
                      sendable.map((mailbox) => (
                        <option key={mailbox.address} value={mailbox.address}>
                          {mailbox.address}
                          {" — "}
                          {modeLabel(
                            settings.mailboxes.find((item) => item.address === mailbox.address)
                              ?.mode ?? mailbox.defaultMode,
                          )}
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-zinc-400"
                  />
                </div>
                {selectedMailbox?.isNoreply ? (
                  <span className="shrink-0 text-[9px] uppercase tracking-[0.14em] text-zinc-400">
                    no reply
                  </span>
                ) : null}
              </div>

              <div className="flex min-h-11 items-center gap-3 border-b border-line px-4">
                <span className="w-10 shrink-0 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                  To
                </span>
                <input
                  aria-label="宛先"
                  value={state.to}
                  disabled={sending}
                  onChange={(event) => patch({ to: event.target.value })}
                  placeholder="name@example.com"
                  className="h-9 min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => patch({ showCcBcc: !state.showCcBcc })}
                  className="shrink-0 text-[10px] uppercase tracking-[0.1em] text-zinc-400 transition-colors hover:text-ink"
                >
                  Cc / Bcc
                </button>
              </div>

              <AnimatePresence initial={false}>
                {state.showCcBcc ? (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="flex min-h-10 items-center gap-3 border-b border-line px-4">
                      <span className="w-10 shrink-0 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                        Cc
                      </span>
                      <input
                        aria-label="Cc"
                        value={state.cc}
                        disabled={sending}
                        onChange={(event) => patch({ cc: event.target.value })}
                        className="h-8 min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                      />
                    </div>
                    <div className="flex min-h-10 items-center gap-3 border-b border-line px-4">
                      <span className="w-10 shrink-0 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                        Bcc
                      </span>
                      <input
                        aria-label="Bcc"
                        value={state.bcc}
                        disabled={sending}
                        onChange={(event) => patch({ bcc: event.target.value })}
                        className="h-8 min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                      />
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <div className="flex min-h-11 items-center gap-3 border-b border-line px-4">
                <span className="w-10 shrink-0 text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                  Sub
                </span>
                <input
                  aria-label="件名"
                  value={state.subject}
                  disabled={sending}
                  onChange={(event) => patch({ subject: event.target.value })}
                  placeholder="件名"
                  className="h-9 min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                />
              </div>

              <textarea
                ref={bodyRef}
                aria-label="本文"
                value={state.text}
                disabled={sending}
                onChange={(event) => patch({ text: event.target.value })}
                placeholder="本文を入力…"
                spellCheck={false}
                className="min-h-[140px] flex-1 resize-none bg-white px-4 py-4 text-[13px] leading-6 text-ink outline-none"
              />

              {signature || footer ? (
                <div className="max-h-[150px] shrink-0 overflow-y-auto border-t border-line px-4 py-3">
                  {signature ? (
                    <div className="whitespace-pre-wrap text-[11px] leading-5 text-zinc-400">
                      {signature}
                    </div>
                  ) : null}
                  {footer ? (
                    <div className="mt-2 border-t border-line pt-2 whitespace-pre-wrap text-[10.5px] leading-5 text-zinc-400">
                      {footer}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <footer className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-t border-line px-3">
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void saveDraft(true)}
                    disabled={savingDraft || sending}
                    className="flex items-center gap-1.5 rounded-[3px] px-2 py-1.5 text-[11px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink disabled:opacity-50"
                  >
                    <Save size={13} strokeWidth={1.5} />
                    下書き
                  </button>
                  <span className="hidden items-center gap-1 text-[10px] text-zinc-300 sm:flex">
                    <Paperclip size={11} strokeWidth={1.5} />
                    添付は受信のみ
                  </span>
                  {error ? (
                    <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-ink">
                      <AlertCircle size={12} strokeWidth={1.5} className="shrink-0" />
                      <span className="max-w-[180px] truncate">{error}</span>
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={beginSend}
                  disabled={sending || countdown !== null}
                  className="flex h-8 shrink-0 items-center gap-2 rounded-[4px] bg-ink px-4 text-[11.5px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50"
                >
                  <Send size={13} strokeWidth={1.5} />
                  {isNoreply ? "noreply で送信" : "送信"}
                </button>
              </footer>
            </div>

            <AnimatePresence>
              {countdown !== null ? (
                <motion.div
                  key="countdown"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white px-8 text-center"
                >
                  <span className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">
                    sending in
                  </span>
                  <motion.span
                    key={countdown}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className="mt-2 text-[64px] font-light leading-none tabular-nums tracking-tight"
                  >
                    {countdown}
                  </motion.span>
                  <p className="mt-4 text-[12px] text-muted">
                    {isNoreply ? "noreply で送信します。" : "送信を予約しました。"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCountdown(null)}
                    className="mt-7 h-9 rounded-[4px] border border-line px-4 text-[11.5px] transition-colors hover:bg-hover"
                  >
                    送信を取り消す
                  </button>
                </motion.div>
              ) : null}

              {confirmExternal ? (
                <motion.div
                  key="confirm"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white px-8 text-center"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line">
                    <Send size={16} strokeWidth={1.25} />
                  </span>
                  <h3 className="mt-5 text-[15px] font-medium tracking-tight">
                    外部ドメイン宛てです
                  </h3>
                  <p className="mt-2 max-w-[300px] text-[11.5px] leading-5 text-muted">
                    以下のドメインに送信します。送信元が
                    <span className="mx-1 font-medium text-ink">{state.from}</span>
                    であることを確認してください。
                  </p>
                  <ul className="mt-4 flex flex-wrap justify-center gap-1.5">
                    {externalDomains.map((domain) => (
                      <li
                        key={domain}
                        className="rounded-[3px] border border-line px-2 py-1 text-[10.5px] text-zinc-600"
                      >
                        {domain}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-7 flex w-full max-w-[280px] gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmExternal(false)}
                      className="h-9 flex-1 rounded-[4px] border border-line text-[11.5px] transition-colors hover:bg-hover"
                    >
                      戻る
                    </button>
                    <button
                      type="button"
                      onClick={confirmAndSend}
                      className="h-9 flex-1 rounded-[4px] bg-ink text-[11.5px] font-medium text-white transition-opacity hover:opacity-85"
                    >
                      送信する
                    </button>
                  </div>
                </motion.div>
              ) : null}

              {sending ? (
                <motion.div
                  key="sending"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white"
                >
                  <Loader2 size={20} strokeWidth={1.25} className="animate-spin" />
                  <p className="mt-4 text-[11px] text-muted">送信中…</p>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </motion.section>
        )
      ) : null}
    </AnimatePresence>
  );
}
