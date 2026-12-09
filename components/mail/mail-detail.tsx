"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  ChevronDown,
  Clock,
  Download,
  Inbox,
  Paperclip,
  Reply,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatAddress, getMailbox } from "@/config/mailboxes";
import type { EmailRecord, FolderView } from "@/lib/types";
import { cn } from "@/lib/cn";
import { formatBytes, formatDateTime, folderLabel } from "@/lib/format";
import { AiAssist } from "@/components/mail/ai-assist";

interface MailDetailProps {
  email: EmailRecord;
  thread: EmailRecord[];
  folder: FolderView;
  noreplyRetentionHours: number;
  onClose: () => void;
  onAction: (action: string) => void;
  onStar: () => void;
  onReply: () => void;
  onNoreplyClose: () => void;
  mobile: boolean;
}

export function MailDetail({
  email,
  thread,
  folder,
  noreplyRetentionHours,
  onClose,
  onAction,
  onStar,
  onReply,
  onNoreplyClose,
  mobile,
}: MailDetailProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set([email.id]));
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setExpanded(new Set([email.id]));
    setConfirmDelete(false);
  }, [email.id]);

  const messages = thread.length ? thread : [email];
  const latest = messages[messages.length - 1];
  const isSpam = folder === "spam" || email.folder === "spam";
  const isTrash = folder === "trash";
  const isNoreply = email.mailbox === "noreply@senaf.me";
  const canReply = !isTrash;

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white">
      <header className="shrink-0 border-b border-line px-4 pb-3 pt-3 sm:px-6 sm:pt-4">
        <div className="flex items-start gap-2.5">
          {mobile ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="一覧へ戻る"
              className="-ml-1 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-zinc-500 hover:bg-selected hover:text-ink"
            >
              <ArrowLeft size={16} strokeWidth={1.5} />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-medium leading-[1.35] tracking-[-0.025em] sm:text-[19px]">
              {email.subject || "(件名なし)"}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9.5px] uppercase tracking-[0.08em] text-zinc-400">
              <span>{folderLabel(folder)}</span>
              <span aria-hidden="true">·</span>
              <span>{messages.length} messages</span>
              <span aria-hidden="true">·</span>
              <span>{getMailbox(email.mailbox)?.local ?? email.mailbox}</span>
              {email.plusTag ? <span>#{email.plusTag}</span> : null}
              {email.spamScore > 0 ? (
                <span className="text-zinc-500">spam {email.spamScore}</span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <IconAction
              label={email.isStarred ? "スターを外す" : "スターを付ける"}
              onClick={onStar}
            >
              <Star
                size={15}
                strokeWidth={1.5}
                fill={email.isStarred ? "currentColor" : "none"}
              />
            </IconAction>
            {!isTrash ? (
              <IconAction label="ゴミ箱へ移動" onClick={() => onAction("trash")}>
                <Trash2 size={15} strokeWidth={1.5} />
              </IconAction>
            ) : null}
            <IconAction label="閉じる" onClick={onClose}>
              <X size={15} strokeWidth={1.5} />
            </IconAction>
          </div>
        </div>

        {isTrash ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-line bg-hover px-3 py-2">
            <span className="text-[10.5px] text-muted">
              {email.deleteAfter
                ? `完全削除予定: ${formatDateTime(email.deleteAfter)}`
                : "このメールはゴミ箱にあります"}
            </span>
            <div className="flex gap-1.5">
              <SmallButton onClick={() => onAction("restore")}>
                <RotateCcw size={12} strokeWidth={1.5} />
                復元
              </SmallButton>
              <SmallButton onClick={() => setConfirmDelete(true)}>
                <Trash2 size={12} strokeWidth={1.5} />
                完全削除
              </SmallButton>
            </div>
          </div>
        ) : null}

        {isSpam ? (
          <div className="mt-3 rounded-[4px] border border-line bg-hover px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[10.5px] text-zinc-600">
                <ShieldCheck size={13} strokeWidth={1.5} className="text-zinc-400" />
                <span className="tabular-nums">迷惑メールスコア {email.spamScore} / 100</span>
              </div>
              <div className="flex gap-1.5">
                <SmallButton onClick={() => onAction("to-inbox")}>
                  <Inbox size={12} strokeWidth={1.5} />
                  迷惑メールではない
                </SmallButton>
                <SmallButton onClick={() => onAction("report-spam")}>
                  <Ban size={12} strokeWidth={1.5} />
                  ブロックリストへ
                </SmallButton>
              </div>
            </div>
            {email.spamReasons.length ? (
              <p className="mt-1.5 text-[10px] leading-4 text-zinc-400">
                {email.spamReasons.join("  /  ")}
              </p>
            ) : null}
          </div>
        ) : null}

        {isNoreply ? (
          <div className="mt-3 flex items-start gap-2 rounded-[4px] border border-line bg-hover px-3 py-2 text-[10px] leading-4 text-muted">
            <Clock size={12} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zinc-400" />
            <span>
              送信専用アドレスに関連するメールです。保持期間は
              <span className="mx-1 font-medium text-ink">{noreplyRetentionHours}時間</span>
              に短縮され、期限後は設定に従って自動整理されます。
            </span>
          </div>
        ) : null}

        {confirmDelete ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-ink px-3 py-2">
            <span className="text-[10.5px]">完全に削除します。この操作は取り消せません。</span>
            <div className="flex gap-1.5">
              <SmallButton onClick={() => setConfirmDelete(false)}>キャンセル</SmallButton>
              <SmallButton
                onClick={() => {
                  setConfirmDelete(false);
                  onAction("delete");
                }}
              >
                削除する
              </SmallButton>
            </div>
          </div>
        ) : null}

        <AiAssist email={latest} thread={messages} />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {messages.map((message, index) => {
          const open = expanded.has(message.id);
          const isLatest = index === messages.length - 1;
          return (
            <article key={message.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() => toggle(message.id)}
                aria-expanded={open}
                className={cn(
                  "flex w-full items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-hover sm:px-6",
                  open ? "" : "items-center",
                )}
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line text-[9px] font-medium uppercase text-zinc-500"
                >
                  {(message.from.name || message.from.address).slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-[12px] font-medium text-ink">
                      {message.from.name || message.from.address.split("@")[0]}
                    </span>
                    <span className="text-[10px] text-zinc-400">{message.from.address}</span>
                    {message.direction === "outbound" ? (
                      <span className="rounded-[2px] border border-line px-1 py-[1px] text-[8px] uppercase tracking-[0.08em] text-zinc-400">
                        sent
                      </span>
                    ) : null}
                    {isLatest ? null : (
                      <span className="ml-auto text-[9.5px] tabular-nums text-zinc-400">
                        {formatDateTime(message.receivedAt)}
                      </span>
                    )}
                  </span>
                  {!open ? (
                    <span className="mt-1 block truncate text-[11px] text-zinc-400">
                      {message.snippet}
                    </span>
                  ) : (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] text-zinc-400">
                      <span>{formatDateTime(message.receivedAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        宛先: {message.to.map((entry) => entry.address).join(", ")}
                      </span>
                    </span>
                  )}
                </span>
                <ChevronDown
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className={cn(
                    "mt-1 shrink-0 text-zinc-400 transition-transform duration-200",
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
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 pb-6 sm:px-6">
                      {message.cc.length ? (
                        <p className="mb-2 text-[9.5px] text-zinc-400">
                          Cc: {message.cc.map((entry) => formatAddress(entry)).join(", ")}
                        </p>
                      ) : null}

                      {message.authResults ? (
                        <div className="mb-4 flex flex-wrap items-center gap-1.5">
                          <AuthChip label="SPF" value={message.authResults.spf} />
                          <AuthChip label="DKIM" value={message.authResults.dkim} />
                          <AuthChip label="DMARC" value={message.authResults.dmarc} />
                          {message.plusTag ? (
                            <span className="rounded-[2px] border border-line px-1.5 py-[2px] text-[8.5px] uppercase tracking-[0.08em] text-zinc-400">
                              tag {message.plusTag}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {isNoreply && message.direction === "inbound" ? (
                        <div className="mb-4 flex items-center gap-2 border-l border-ink pl-3 text-[10px] text-muted">
                          <span>このメールは noreply@senaf.me 宛てに届いた返信です。</span>
                        </div>
                      ) : null}

                      {message.htmlBody ? (
                        <div
                          className="mail-body"
                          dangerouslySetInnerHTML={{ __html: message.htmlBody }}
                        />
                      ) : (
                        <div className="whitespace-pre-wrap text-[14.5px] leading-[1.8] text-zinc-700">
                          {message.textBody || message.snippet}
                        </div>
                      )}

                      {message.attachments.length ? (
                        <div className="mt-6 border-t border-line pt-4">
                          <p className="text-[8.5px] uppercase tracking-[0.18em] text-zinc-400">
                            attachments
                          </p>
                          <ul className="mt-2 space-y-1.5">
                            {message.attachments.map((attachment) => {
                              const available = Boolean(attachment.storagePath) && !attachment.truncated;
                              const content = (
                                <>
                                  <Paperclip
                                    size={13}
                                    strokeWidth={1.5}
                                    className="shrink-0 text-zinc-400"
                                  />
                                  <span className="min-w-0 flex-1 truncate text-[11px]">
                                    {attachment.filename}
                                  </span>
                                  <span className="shrink-0 text-[9.5px] tabular-nums text-zinc-400">
                                    {formatBytes(attachment.size)}
                                  </span>
                                  {available ? (
                                    <Download
                                      size={13}
                                      strokeWidth={1.5}
                                      className="shrink-0 text-zinc-400"
                                    />
                                  ) : (
                                    <span className="shrink-0 text-[9px] text-zinc-400">
                                      取得不可
                                    </span>
                                  )}
                                </>
                              );
                              return (
                                <li key={attachment.id}>
                                  {available ? (
                                    <a
                                      href={`/api/attachments/${message.id}/${attachment.id}`}
                                      className="flex items-center gap-2.5 rounded-[4px] border border-line px-3 py-2 transition-colors hover:bg-hover"
                                    >
                                      {content}
                                    </a>
                                  ) : (
                                    <div className="flex items-center gap-2.5 rounded-[4px] border border-line px-3 py-2 text-zinc-400">
                                      {content}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </article>
          );
        })}
      </div>

      <footer className="shrink-0 border-t border-line bg-white px-3 py-2.5 sm:px-4">
        {canReply ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onReply}
                className="flex h-8 items-center gap-1.5 rounded-[4px] bg-ink px-3.5 text-[11px] font-medium text-white transition-opacity hover:opacity-85"
              >
                <Reply size={13} strokeWidth={1.5} />
                返信
              </button>
              {!isNoreply && latest.direction === "inbound" ? (
                <button
                  type="button"
                  onClick={onNoreplyClose}
                  className="flex h-8 items-center gap-1.5 rounded-[4px] border border-line px-3 text-[11px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
                >
                  <Ban size={12} strokeWidth={1.5} />
                  返信不要としてクローズ
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {!isSpam ? (
                <button
                  type="button"
                  onClick={() => onAction("report-spam")}
                  className="flex h-7 items-center gap-1 text-[9.5px] text-zinc-400 transition-colors hover:text-ink"
                >
                  <AlertCircle size={11} strokeWidth={1.5} />
                  迷惑メールとして報告
                </button>
              ) : null}
              <span className="hidden text-[9px] text-zinc-300 sm:inline">
                {isNoreply ? "noreply — send only" : `to ${latest.from.address}`}
              </span>
            </div>
          </div>
        ) : (
          <p className="py-1 text-[10px] text-zinc-400">
            ゴミ箱のメールからは返信できません。復元してから操作してください。
          </p>
        )}
      </footer>
    </div>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
    >
      {children}
    </button>
  );
}

function SmallButton({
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
      className="flex h-7 items-center gap-1.5 rounded-[3px] border border-line bg-white px-2.5 text-[10px] text-zinc-600 transition-colors hover:bg-selected hover:text-ink"
    >
      {children}
    </button>
  );
}

function AuthChip({ label, value }: { label: string; value: string }) {
  const pass = value === "pass";
  return (
    <span
      className={cn(
        "rounded-[2px] border px-1.5 py-[2px] text-[8.5px] uppercase tracking-[0.06em]",
        pass ? "border-line text-zinc-400" : "border-zinc-300 text-ink",
      )}
    >
      {label} <span className="font-medium">{value}</span>
    </span>
  );
}
