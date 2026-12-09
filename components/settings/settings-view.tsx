"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Clock,
  Database,
  FileText,
  Filter,
  Mail,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { AppSettings, FilterRule } from "@/lib/types";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/shell/toast";
import { MailboxSection } from "@/components/settings/sections/mailboxes";
import { RoutingSection } from "@/components/settings/sections/routing";
import { SpamSection } from "@/components/settings/sections/spam";
import { LifecycleSection } from "@/components/settings/sections/lifecycle";
import { InterfaceSection } from "@/components/settings/sections/interface";
import { DataSection } from "@/components/settings/sections/data";
import { AuditSection } from "@/components/settings/sections/audit";
import { AiSection } from "@/components/settings/sections/ai";

type TabKey =
  | "mailboxes"
  | "routing"
  | "spam"
  | "lifecycle"
  | "interface"
  | "ai"
  | "data"
  | "audit";

const TABS: { key: TabKey; label: string; icon: typeof Mail }[] = [
  { key: "mailboxes", label: "アドレス", icon: Mail },
  { key: "routing", label: "ルーティング", icon: Filter },
  { key: "spam", label: "迷惑メール", icon: ShieldAlert },
  { key: "lifecycle", label: "データ保持", icon: Clock },
  { key: "interface", label: "操作・送信", icon: SlidersHorizontal },
  { key: "ai", label: "Sena AI", icon: Sparkles },
  { key: "data", label: "バックアップ", icon: Database },
  { key: "audit", label: "監査ログ", icon: FileText },
];

export function SettingsView({
  initialSettings,
  initialRules,
  demo,
}: {
  initialSettings: AppSettings;
  initialRules: FilterRule[];
  demo: boolean;
}) {
  const { toast } = useToast();
  const [tab, setTab] = useState<TabKey>("mailboxes");
  const [settings, setSettings] = useState<AppSettings>(initialSettings);
  const [rules, setRules] = useState<FilterRule[]>(initialRules);

  async function saveSection(section: keyof AppSettings, value: unknown): Promise<boolean> {
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ section, value }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        settings?: AppSettings;
        message?: string;
        error?: string;
      };
      if (!response.ok || !data.settings) {
        throw new Error(data.message || data.error || "保存に失敗しました");
      }
      setSettings(data.settings);
      toast("設定を保存しました");
      return true;
    } catch (error) {
      toast(error instanceof Error ? error.message : "保存に失敗しました", "error");
      return false;
    }
  }

  return (
    <div className="flex h-full min-h-0 bg-white">
      <aside className="hidden w-[196px] shrink-0 border-r border-line py-6 lg:block">
        <p className="px-5 pb-3 text-[8.5px] uppercase tracking-[0.22em] text-zinc-400">
          settings
        </p>
        <nav aria-label="設定" className="px-2">
          <ul className="space-y-[1px]">
            {TABS.map((entry) => {
              const Icon = entry.icon;
              const active = tab === entry.key;
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    onClick={() => setTab(entry.key)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex h-8 w-full items-center gap-2.5 rounded-[4px] px-2.5 text-left text-[11.5px] transition-colors",
                      active ? "text-ink" : "text-zinc-500 hover:bg-hover hover:text-ink",
                    )}
                  >
                    {active ? (
                      <motion.span
                        layoutId="settings-tab-active"
                        className="absolute inset-0 rounded-[4px] bg-selected"
                        transition={{ type: "spring", stiffness: 520, damping: 44 }}
                      />
                    ) : null}
                    <Icon
                      size={13}
                      strokeWidth={1.5}
                      className={cn("relative z-10", active ? "text-ink" : "text-zinc-400")}
                    />
                    <span className="relative z-10">{entry.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-6 px-5">
          <Link
            href="/mail/inbox"
            className="flex items-center gap-1.5 text-[10.5px] text-zinc-400 transition-colors hover:text-ink"
          >
            <ArrowLeft size={12} strokeWidth={1.5} />
            メールに戻る
          </Link>
          {demo ? (
            <p className="mt-4 rounded-[3px] border border-line px-2 py-1 text-[8.5px] uppercase tracking-[0.1em] text-zinc-400">
              demo data
            </p>
          ) : null}
        </div>
      </aside>

      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[900px] px-4 pb-10 pt-6 sm:px-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[20px] font-medium tracking-[-0.03em]">設定</h1>
              <p className="mt-1 text-[10.5px] text-muted">
                メールボックス・ルーティング・迷惑メール判定・保持期間を管理します。
              </p>
            </div>
            <Link
              href="/mail/inbox"
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-[4px] border border-line px-3 text-[10.5px] text-zinc-500 transition-colors hover:bg-hover hover:text-ink lg:hidden"
            >
              <ArrowLeft size={12} strokeWidth={1.5} />
              戻る
            </Link>
          </div>

          <div className="no-scrollbar -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-line px-4 pb-2 lg:hidden">
            {TABS.map((entry) => {
              const active = tab === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => setTab(entry.key)}
                  className={cn(
                    "relative shrink-0 rounded-[3px] px-2.5 py-1.5 text-[10.5px] transition-colors",
                    active ? "bg-selected text-ink" : "text-zinc-500 hover:text-ink",
                  )}
                >
                  {entry.label}
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            >
              {tab === "mailboxes" ? (
                <MailboxSection
                  value={settings.mailboxes}
                  onSave={(value) => saveSection("mailboxes", value)}
                />
              ) : null}
              {tab === "routing" ? (
                <RoutingSection
                  value={settings.routing}
                  rules={rules}
                  onRulesChange={setRules}
                  onSave={(value) => saveSection("routing", value)}
                />
              ) : null}
              {tab === "spam" ? (
                <SpamSection value={settings.spam} onSave={(value) => saveSection("spam", value)} />
              ) : null}
              {tab === "lifecycle" ? (
                <LifecycleSection
                  value={settings.lifecycle}
                  onSave={(value) => saveSection("lifecycle", value)}
                />
              ) : null}
              {tab === "interface" ? (
                <InterfaceSection value={settings.ui} onSave={(value) => saveSection("ui", value)} />
              ) : null}
              {tab === "ai" ? (
                <AiSection value={settings.ai} onSave={(value) => saveSection("ai", value)} />
              ) : null}
              {tab === "data" ? <DataSection /> : null}
              {tab === "audit" ? <AuditSection /> : null}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
