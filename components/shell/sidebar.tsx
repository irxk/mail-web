"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  FileText,
  Inbox,
  PenLine,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { MAILBOXES } from "@/config/mailboxes";
import { useAppData } from "@/components/shell/app-data";
import { useComposer } from "@/components/compose/provider";
import { cn } from "@/lib/cn";
import type { MailCounts } from "@/lib/types";

interface FolderDef {
  key: string;
  label: string;
  icon: LucideIcon;
}

const FOLDERS: FolderDef[] = [
  { key: "inbox", label: "受信トレイ", icon: Inbox },
  { key: "starred", label: "スター付き", icon: Star },
  { key: "sent", label: "送信済み", icon: Send },
  { key: "drafts", label: "下書き", icon: FileText },
  { key: "spam", label: "迷惑メール", icon: ShieldAlert },
  { key: "trash", label: "ゴミ箱", icon: Trash2 },
];

function badgeValue(key: string, counts: MailCounts): number {
  switch (key) {
    case "inbox":
      return counts.inbox;
    case "starred":
      return counts.starred;
    case "drafts":
      return counts.drafts;
    case "spam":
      return counts.spam;
    case "trash":
      return counts.trash;
    default:
      return 0;
  }
}

export function Sidebar({
  variant,
  onNavigate,
  onClose,
}: {
  variant: "desktop" | "mobile";
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const { counts, demo, user } = useAppData();
  const { openNew } = useComposer();
  const activeLayoutId = variant === "desktop" ? "nav-active" : "nav-active-mobile";
  const aiLayoutId = variant === "desktop" ? "ai-active" : "ai-active-mobile";
  const aiActive = pathname === "/ai" || pathname.startsWith("/ai/");

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
        <Link href="/mail/inbox" onClick={onNavigate} className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-[22px] w-[22px] items-center justify-center rounded-[3px] border border-ink text-[10px] font-semibold"
          >
            S
          </span>
          <span>
            <span className="block text-[12.5px] font-semibold leading-none tracking-tight">
              Sena Mail
            </span>
            <span className="mt-1 block text-[8.5px] uppercase leading-none tracking-[0.22em] text-zinc-400">
              senaf.me
            </span>
          </span>
        </Link>
        <div className="flex items-center gap-1.5">
          {demo ? (
            <span className="rounded-[2px] border border-line px-1 py-[2px] text-[8px] uppercase tracking-[0.12em] text-zinc-400">
              demo
            </span>
          ) : null}
          {variant === "mobile" ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="メニューを閉じる"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-500 hover:bg-selected"
            >
              <X size={15} strokeWidth={1.5} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            openNew();
          }}
          className="group flex h-9 w-full items-center gap-2 rounded-[4px] border border-line bg-white px-3 text-[12px] font-medium transition-colors duration-150 hover:border-zinc-300 hover:bg-hover"
        >
          <PenLine size={14} strokeWidth={1.5} className="text-zinc-500" />
          新規作成
          <span className="ml-auto text-[9px] uppercase tracking-[0.1em] text-zinc-300">c</span>
        </button>
      </div>

      <div className="shrink-0 px-2 pt-3">
        <Link
          href="/ai"
          onClick={onNavigate}
          aria-current={aiActive ? "page" : undefined}
          className={cn(
            "relative flex h-9 items-center gap-2.5 rounded-[4px] px-2.5 text-[12px] transition-colors duration-150",
            aiActive ? "text-ink" : "text-zinc-600 hover:bg-hover hover:text-ink",
          )}
        >
          {aiActive ? (
            <motion.span
              layoutId={aiLayoutId}
              className="absolute inset-0 rounded-[4px] bg-selected"
              transition={{ type: "spring", stiffness: 520, damping: 44 }}
            />
          ) : null}
          <Sparkles
            size={14}
            strokeWidth={1.5}
            className={cn("relative z-10", aiActive ? "text-ink" : "text-zinc-400")}
            aria-hidden="true"
          />
          <span className="relative z-10 flex-1">Sena AI</span>
          <span className="relative z-10 rounded-[2px] border border-line px-1 py-[1px] text-[8px] uppercase tracking-[0.1em] text-zinc-400">
            workspace
          </span>
        </Link>
      </div>

      <nav aria-label="フォルダ" className="mt-2 shrink-0 px-2">
        <ul className="space-y-[1px]">
          {FOLDERS.map((folder) => {
            const href = `/mail/${folder.key}`;
            const active = pathname === href;
            const count = badgeValue(folder.key, counts);
            const Icon = folder.icon;
            return (
              <li key={folder.key}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-8 items-center gap-2.5 rounded-[4px] px-2.5 text-[12px] transition-colors duration-150",
                    active ? "text-ink" : "text-zinc-600 hover:bg-hover hover:text-ink",
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId={activeLayoutId}
                      className="absolute inset-0 rounded-[4px] bg-selected"
                      transition={{ type: "spring", stiffness: 520, damping: 44 }}
                    />
                  ) : null}
                  <Icon
                    size={14}
                    strokeWidth={1.5}
                    className={cn("relative z-10", active ? "text-ink" : "text-zinc-400")}
                    aria-hidden="true"
                  />
                  <span className="relative z-10 flex-1">{folder.label}</span>
                  {count > 0 ? (
                    <span
                      className={cn(
                        "relative z-10 text-[10px] tabular-nums",
                        active ? "text-ink" : "text-zinc-400",
                      )}
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-2">
        <p className="px-2.5 pb-2 text-[8.5px] uppercase tracking-[0.22em] text-zinc-400">
          addresses
        </p>
        <ul className="space-y-[1px]">
          {MAILBOXES.map((mailbox) => {
            const unread = counts.inboxByMailbox[mailbox.address] ?? 0;
            return (
              <li key={mailbox.address}>
                <Link
                  href={`/mail/inbox?address=${encodeURIComponent(mailbox.address)}`}
                  onClick={onNavigate}
                  title={mailbox.purpose}
                  className="group flex h-[30px] items-center gap-2 rounded-[4px] px-2.5 text-[11.5px] text-zinc-600 transition-colors duration-150 hover:bg-hover hover:text-ink"
                >
                  <span
                    aria-hidden="true"
                    className="w-1 select-none text-center text-[10px] text-zinc-300"
                  >
                    {mailbox.isNoreply ? "×" : "+"}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{mailbox.local}</span>
                  {unread > 0 ? (
                    <span className="text-[10px] tabular-nums text-zinc-400">{unread}</span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="shrink-0 border-t border-line px-3 py-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line text-[9px] font-medium uppercase text-zinc-500"
          >
            {user.name.slice(0, 1) || "S"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[10.5px] text-ink">{user.email}</p>
            <p className="text-[8.5px] uppercase tracking-[0.16em] text-zinc-400">owner</p>
          </div>
          <Link
            href="/settings"
            aria-label="設定"
            className="flex h-7 w-7 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
          >
            <Settings size={14} strokeWidth={1.5} />
          </Link>
        </div>
      </div>
    </div>
  );
}
