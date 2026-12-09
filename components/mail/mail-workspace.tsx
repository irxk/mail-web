"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Mail, Star, Paperclip } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAILBOXES, getMailbox } from "@/config/mailboxes";
import { useAppData } from "@/components/shell/app-data";
import { useToast } from "@/components/shell/toast";
import { useComposer } from "@/components/compose/provider";
import { useAi } from "@/components/ai/provider";
import { MailDetail } from "@/components/mail/mail-detail";
import { cn } from "@/lib/cn";
import { formatListDate, folderLabel } from "@/lib/format";
import type { EmailRecord, EmailSummary, FolderView, ListDensity } from "@/lib/types";

interface WorkspaceProps {
  folder: FolderView;
  address: string | null;
  query: string;
  aiSearch: boolean;
  page: number;
  pageSize: number;
  density: ListDensity;
  shortcutsEnabled: boolean;
  items: EmailSummary[];
  total: number;
  noreplyRetentionHours: number;
}

function buildHref(
  folder: FolderView,
  options: { address?: string | null; q?: string; page?: number },
): string {
  const params = new URLSearchParams();
  if (options.address) params.set("address", options.address);
  if (options.q) params.set("q", options.q);
  if (options.page && options.page > 1) params.set("page", String(options.page));
  const search = params.toString();
  return `/mail/${folder}${search ? `?${search}` : ""}`;
}

export function MailWorkspace({
  folder,
  address,
  query,
  aiSearch,
  page,
  pageSize,
  density,
  shortcutsEnabled,
  items,
  total,
  noreplyRetentionHours,
}: WorkspaceProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { counts } = useAppData();
  const { toast } = useToast();
  const composer = useComposer();
  const { setContext: setAiContext } = useAi();

  const [list, setList] = useState<EmailSummary[]>(items);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<EmailRecord | null>(null);
  const [thread, setThread] = useState<EmailRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setList(items);
  }, [items]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    setAiContext({
      emailId: selected?.id,
      subject: selected?.subject,
      folder,
      mailbox: selected?.mailbox ?? address,
    });
  }, [address, folder, selected?.id, selected?.mailbox, selected?.subject, setAiContext]);

  const openEmail = useCallback(
    async (id: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSelectedId(id);
      setLoading(true);
      setDetailError(null);
      try {
        const response = await fetch(`/api/emails/${id}?thread=1`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = (await response.json()) as {
          ok?: boolean;
          email?: EmailRecord;
          thread?: EmailRecord[];
          error?: string;
        };
        if (!response.ok || !data.email) throw new Error(data.error ?? "not_found");
        setSelected(data.email);
        setThread(data.thread?.length ? data.thread : [data.email]);
        if (!data.email.isRead) {
          setList((prev) =>
            prev.map((entry) => (entry.id === data.email!.id ? { ...entry, isRead: true } : entry)),
          );
          void fetch(`/api/emails/${id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "read" }),
          }).then(() => router.refresh());
        }
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setDetailError("メッセージを読み込めませんでした");
        setSelected(null);
        setThread([]);
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  const openSummary = useCallback(
    async (summary: EmailSummary) => {
      if (folder === "drafts") {
        try {
          const response = await fetch(`/api/emails/${summary.id}`, { cache: "no-store" });
          const data = (await response.json()) as { email?: EmailRecord };
          if (data.email) composer.openDraft(data.email);
          else toast("下書きを開けませんでした", "error");
        } catch {
          toast("下書きを開けませんでした", "error");
        }
        return;
      }
      await openEmail(summary.id);
    },
    [composer, folder, openEmail, toast],
  );

  const closeDetail = useCallback(() => {
    abortRef.current?.abort();
    setSelectedId(null);
    setSelected(null);
    setThread([]);
    setLoading(false);
  }, []);

  const toggleStar = useCallback(
    async (id: string, nextStarred: boolean) => {
      setList((prev) =>
        prev.map((entry) => (entry.id === id ? { ...entry, isStarred: nextStarred } : entry)),
      );
      setSelected((prev) => (prev && prev.id === id ? { ...prev, isStarred: nextStarred } : prev));
      setThread((prev) =>
        prev.map((entry) => (entry.id === id ? { ...entry, isStarred: nextStarred } : entry)),
      );
      const response = await fetch(`/api/emails/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: nextStarred ? "star" : "unstar" }),
      });
      if (!response.ok) {
        toast("更新できませんでした", "error");
        router.refresh();
        return;
      }
      router.refresh();
    },
    [router, toast],
  );

  const runAction = useCallback(
    async (action: string, close: boolean) => {
      if (!selected) return;
      const response = await fetch(`/api/emails/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; deleted?: boolean };
      if (!response.ok) {
        toast("操作できませんでした", "error");
        return;
      }
      if (action === "star" || action === "unstar") {
        const nextStarred = action === "star";
        setSelected((prev) => (prev ? { ...prev, isStarred: nextStarred } : prev));
        setThread((prev) =>
          prev.map((entry) => (entry.id === selected.id ? { ...entry, isStarred: nextStarred } : entry)),
        );
        setList((prev) =>
          prev.map((entry) => (entry.id === selected.id ? { ...entry, isStarred: nextStarred } : entry)),
        );
        router.refresh();
        return;
      }
      const messages: Record<string, string> = {
        trash: "ゴミ箱へ移動しました",
        restore: "復元しました",
        delete: "完全に削除しました",
        "to-inbox": "受信トレイへ戻しました",
        "report-spam": "迷惑メールとして報告しました",
        read: "既読にしました",
        unread: "未読にしました",
      };
      toast(messages[action] ?? "更新しました");
      if (close) closeDetail();
      router.refresh();
    },
    [closeDetail, router, selected, toast],
  );

  const latest = thread.length ? thread[thread.length - 1] : selected;

  useEffect(() => {
    if (!shortcutsEnabled || composer.isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const currentIndex = selectedId ? list.findIndex((entry) => entry.id === selectedId) : -1;
      if (event.key === "j" || event.key === "k") {
        event.preventDefault();
        if (!list.length) return;
        const nextIndex =
          event.key === "j"
            ? Math.min(list.length - 1, currentIndex + 1)
            : Math.max(0, currentIndex <= 0 ? 0 : currentIndex - 1);
        const candidate = list[nextIndex];
        if (candidate) void openSummary(candidate);
        return;
      }
      if (event.key === "Enter" && !selectedId && list[0]) {
        event.preventDefault();
        void openSummary(list[0]);
        return;
      }
      if (event.key === "Escape") {
        closeDetail();
        return;
      }
      if (event.key === "c") {
        event.preventDefault();
        composer.openNew();
        return;
      }
      if (!selected) return;
      if (event.key === "s") {
        event.preventDefault();
        void toggleStar(selected.id, !selected.isStarred);
        return;
      }
      if (event.key === "Delete" || event.key === "#") {
        event.preventDefault();
        void runAction("trash", true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    closeDetail,
    composer,
    list,
    openSummary,
    runAction,
    selected,
    selectedId,
    shortcutsEnabled,
    toggleStar,
  ]);

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const showAddressTabs = folder !== "drafts";
  const countsFor = folder === "inbox" ? counts.inboxByMailbox : null;

  return (
    <div className="relative flex h-full min-h-0 bg-white">
      <section
        aria-label={`${folderLabel(folder)}の一覧`}
        className="flex h-full min-h-0 w-full flex-col border-line lg:w-[380px] lg:shrink-0 lg:border-r xl:w-[410px]"
      >
        <div className="shrink-0 border-b border-line px-4 pb-0 pt-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="text-[15px] font-medium tracking-tight">{folderLabel(folder)}</h1>
            <span className="text-[10px] tabular-nums text-zinc-400">
              {total} {total === 1 ? "message" : "messages"}
            </span>
          </div>

          {showAddressTabs ? (
            <div className="no-scrollbar mt-3 flex items-center gap-0.5 overflow-x-auto pb-0">
              <AddressTab
                href={buildHref(folder, { q: query })}
                active={!address}
                label="すべて"
                count={folder === "inbox" ? undefined : undefined}
              />
              {MAILBOXES.map((mailbox) => (
                <AddressTab
                  key={mailbox.address}
                  href={buildHref(folder, { address: mailbox.address, q: query })}
                  active={address === mailbox.address}
                  label={mailbox.local}
                  count={countsFor?.[mailbox.address]}
                />
              ))}
            </div>
          ) : (
            <div className="h-3" />
          )}
        </div>

        {query ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-hover px-4 py-2">
            <p className="min-w-0 truncate text-[10.5px] text-muted">
              {aiSearch ? (
                <span className="mr-1.5 rounded-[2px] border border-ink px-1 py-[1px] text-[8px] uppercase tracking-[0.08em] text-ink">
                  ai search
                </span>
              ) : null}
              「{query}」の検索結果 — {total} 件
            </p>
            <Link
              href={buildHref(folder, { address })}
              className="shrink-0 text-[10px] text-zinc-500 underline decoration-zinc-300 underline-offset-2 hover:text-ink"
            >
              解除
            </Link>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.length === 0 ? (
            <EmptyList folder={folder} query={query} />
          ) : (
            <ul>
              {list.map((summary, index) => (
                <motion.li
                  key={summary.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(index * 0.012, 0.12),
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <MailRow
                    summary={summary}
                    folder={folder}
                    selected={selectedId === summary.id}
                    density={density}
                    onOpen={() => void openSummary(summary)}
                    onStar={() => void toggleStar(summary.id, !summary.isStarred)}
                  />
                </motion.li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex h-10 shrink-0 items-center justify-between border-t border-line px-4">
          <span className="text-[10px] tabular-nums text-zinc-400">
            {start}–{end} / {total}
          </span>
          <div className="flex items-center gap-1">
            <PagerLink
              href={buildHref(folder, { address, q: query, page: page - 1 })}
              disabled={page <= 1}
              label="前のページ"
              direction="prev"
            />
            <span className="px-1 text-[10px] tabular-nums text-zinc-400">
              {page} / {totalPages}
            </span>
            <PagerLink
              href={buildHref(folder, { address, q: query, page: page + 1 })}
              disabled={page >= totalPages}
              label="次のページ"
              direction="next"
            />
          </div>
        </div>
      </section>

      <section className="hidden min-h-0 min-w-0 flex-1 lg:flex">
        <DetailSlot
          loading={loading}
          error={detailError}
          email={selected}
          thread={thread}
          folder={folder}
          noreplyRetentionHours={noreplyRetentionHours}
          onClose={closeDetail}
          onAction={(action) => void runAction(action, true)}
          onStar={() => selected && void toggleStar(selected.id, !selected.isStarred)}
          onReply={() => latest && composer.openReply(latest)}
          onNoreplyClose={() => latest && composer.openNoreplyClose(latest)}
          mobile={false}
        />
      </section>

      <AnimatePresence>
        {selectedId ? (
          <motion.section
            key="mobile-detail"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 z-30 flex min-h-0 flex-col bg-white lg:hidden"
          >
            <DetailSlot
              loading={loading}
              error={detailError}
              email={selected}
              thread={thread}
              folder={folder}
              noreplyRetentionHours={noreplyRetentionHours}
              onClose={closeDetail}
              onAction={(action) => void runAction(action, true)}
              onStar={() => selected && void toggleStar(selected.id, !selected.isStarred)}
              onReply={() => latest && composer.openReply(latest)}
              onNoreplyClose={() => latest && composer.openNoreplyClose(latest)}
              mobile
            />
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function AddressTab({
  href,
  active,
  label,
  count,
}: {
  href: string;
  active: boolean;
  label: string;
  count?: number;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "relative flex h-7 shrink-0 items-center gap-1 rounded-[3px] px-2.5 text-[10.5px] transition-colors",
        active ? "text-ink" : "text-zinc-500 hover:text-ink",
      )}
      aria-current={active ? "page" : undefined}
    >
      {active ? (
        <motion.span
          layoutId="address-tab-active"
          className="absolute inset-0 rounded-[3px] bg-selected"
          transition={{ type: "spring", stiffness: 520, damping: 44 }}
        />
      ) : null}
      <span className="relative z-10">{label}</span>
      {typeof count === "number" && count > 0 ? (
        <span className="relative z-10 text-[9px] tabular-nums text-zinc-400">{count}</span>
      ) : null}
    </Link>
  );
}

function MailRow({
  summary,
  folder,
  selected,
  density,
  onOpen,
  onStar,
}: {
  summary: EmailSummary;
  folder: FolderView;
  selected: boolean;
  density: ListDensity;
  onOpen: () => void;
  onStar: () => void;
}) {
  const fromLabel = summary.from.name || summary.from.address.split("@")[0];
  const toLabel =
    summary.to[0]?.name || summary.to[0]?.address?.split("@")[0] || "(宛先なし)";
  const displaySender = folder === "sent" || folder === "drafts" ? toLabel : fromLabel;
  const mailboxLocal = getMailbox(summary.mailbox)?.local ?? summary.mailbox;
  const compact = density === "compact";
  const aiTags = summary.tags
    .filter(
      (tag) =>
        tag.startsWith("ai:") &&
        !tag.startsWith("ai:priority:") &&
        !tag.startsWith("ai:spam:") &&
        tag !== "ai:draft",
    )
    .slice(0, 2);
  const aiHighPriority = summary.tags.includes("ai:priority:high");
  const showMeta =
    summary.plusTag ||
    summary.hasAttachments ||
    (folder === "spam" && summary.spamScore > 0) ||
    aiTags.length > 0 ||
    aiHighPriority;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group relative flex cursor-pointer gap-2.5 border-b border-line/70 px-4 transition-colors duration-150",
        compact ? "py-2.5" : "py-3.5",
        selected ? "bg-selected" : "hover:bg-hover",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-[7px] h-[5px] w-[5px] shrink-0 rounded-full",
          summary.isRead ? "bg-transparent" : "bg-ink",
        )}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[12px]",
              summary.isRead ? "text-zinc-600" : "font-medium text-ink",
            )}
          >
            {displaySender}
          </span>
          {folder === "sent" || folder === "drafts" ? (
            <span className="shrink-0 text-[9px] uppercase tracking-[0.06em] text-zinc-400">
              {folder === "drafts" ? "draft" : `from ${mailboxLocal}`}
            </span>
          ) : summary.mailbox !== "noreply@senaf.me" ? (
            <span className="shrink-0 text-[9px] uppercase tracking-[0.06em] text-zinc-300">
              {mailboxLocal}
            </span>
          ) : null}
          <span className="shrink-0 text-[9.5px] tabular-nums text-zinc-400">
            {formatListDate(summary.receivedAt)}
          </span>
          <button
            type="button"
            aria-label={summary.isStarred ? "スターを外す" : "スターを付ける"}
            onClick={(event) => {
              event.stopPropagation();
              onStar();
            }}
            className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-zinc-300 transition-colors hover:bg-white hover:text-ink"
          >
            <Star
              size={13}
              strokeWidth={1.5}
              fill={summary.isStarred ? "currentColor" : "none"}
              className={summary.isStarred ? "text-ink" : ""}
            />
          </button>
        </div>
        <p
          className={cn(
            "mt-0.5 truncate text-[12px]",
            summary.isRead ? "text-zinc-700" : "font-medium text-ink",
          )}
        >
          {summary.subject || "(件名なし)"}
        </p>
        {!compact ? (
          <p className="mt-0.5 line-clamp-1 text-[10.5px] leading-4 text-zinc-400">
            {summary.snippet || " "}
          </p>
        ) : null}
        {showMeta ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {aiHighPriority ? (
              <span className="rounded-[2px] border border-ink px-1 py-[1px] text-[8px] uppercase tracking-[0.06em] text-ink">
                要対応
              </span>
            ) : null}
            {aiTags.map((tag) => (
              <span key={tag} className="text-[9px] text-zinc-400">
                #{tag.slice(3)}
              </span>
            ))}
            {summary.plusTag ? (
              <span className="text-[9px] text-zinc-400">#{summary.plusTag}</span>
            ) : null}
            {summary.hasAttachments ? (
              <span className="flex items-center gap-0.5 text-[9px] text-zinc-400">
                <Paperclip size={9} strokeWidth={1.5} />
                {summary.attachmentCount}
              </span>
            ) : null}
            {folder === "spam" && summary.spamScore > 0 ? (
              <span className="text-[9px] tabular-nums text-zinc-400">score {summary.spamScore}</span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function PagerLink({
  href,
  disabled,
  label,
  direction,
}: {
  href: string;
  disabled: boolean;
  label: string;
  direction: "prev" | "next";
}) {
  const className = cn(
    "flex h-6 w-6 items-center justify-center rounded-[3px] text-[11px] transition-colors",
    disabled ? "pointer-events-none text-zinc-300" : "text-zinc-500 hover:bg-selected hover:text-ink",
  );
  if (disabled) {
    return (
      <span aria-hidden="true" className={className}>
        {direction === "prev" ? "←" : "→"}
      </span>
    );
  }
  return (
    <Link href={href} aria-label={label} className={className}>
      {direction === "prev" ? "←" : "→"}
    </Link>
  );
}

function DetailSlot({
  loading,
  error,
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
}: {
  loading: boolean;
  error: string | null;
  email: EmailRecord | null;
  thread: EmailRecord[];
  folder: FolderView;
  noreplyRetentionHours: number;
  onClose: () => void;
  onAction: (action: string) => void;
  onStar: () => void;
  onReply: () => void;
  onNoreplyClose: () => void;
  mobile: boolean;
}) {
  if (loading) {
    return (
      <div className="flex h-full w-full flex-col">
        <div className="border-b border-line px-6 py-5">
          <div className="h-3 w-2/3 animate-pulse rounded bg-selected" />
          <div className="mt-3 h-2 w-1/3 animate-pulse rounded bg-selected" />
        </div>
        <div className="space-y-3 px-6 py-6">
          {[90, 100, 80, 95, 60].map((width, index) => (
            <div
              key={index}
              className="h-2 animate-pulse rounded bg-selected"
              style={{ width: `${width}%` }}
            />
          ))}
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[12px] text-muted">{error}</p>
        <button
          type="button"
          onClick={onClose}
          className="h-8 rounded-[4px] border border-line px-3 text-[11px] hover:bg-hover"
        >
          閉じる
        </button>
      </div>
    );
  }
  if (!email) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
        <Mail size={22} strokeWidth={1} className="text-zinc-300" aria-hidden="true" />
        <p className="mt-4 text-[12px] text-zinc-400">メッセージを選択してください</p>
        <p className="mt-1 text-[10px] text-zinc-300">j / k で移動、Enter で開く</p>
      </div>
    );
  }
  return (
    <MailDetail
      email={email}
      thread={thread}
      folder={folder}
      noreplyRetentionHours={noreplyRetentionHours}
      onClose={onClose}
      onAction={onAction}
      onStar={onStar}
      onReply={onReply}
      onNoreplyClose={onNoreplyClose}
      mobile={mobile}
    />
  );
}

function EmptyList({ folder, query }: { folder: FolderView; query: string }) {
  const message = query
    ? "一致するメールはありません。"
    : folder === "drafts"
      ? "下書きはありません。"
      : folder === "sent"
        ? "送信済みのメールはありません。"
        : folder === "spam"
          ? "迷惑メールはありません。"
          : folder === "trash"
            ? "ゴミ箱は空です。"
            : folder === "starred"
              ? "スター付きのメールはありません。"
              : "受信トレイは空です。";
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 text-center">
      <Mail size={20} strokeWidth={1} className="text-zinc-300" aria-hidden="true" />
      <p className="mt-4 text-[11.5px] text-zinc-400">{message}</p>
    </div>
  );
}
