"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { LogOut, Menu, Search, Settings, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { signOutAction } from "@/app/actions/auth";
import { useAppData } from "@/components/shell/app-data";
import { useAi } from "@/components/ai/provider";
import { cn } from "@/lib/cn";

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { user } = useAppData();
  const { open: aiOpen, toggle: toggleAi } = useAi();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable ||
        target?.tagName === "SELECT";
      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const term = query.trim();
    const target = pathname.startsWith("/ai") ? "/mail/inbox" : pathname;
    router.push(term ? `${target}?q=${encodeURIComponent(term)}` : target);
  }

  function submitAi() {
    const term = query.trim();
    if (!term) return;
    const target = pathname.startsWith("/ai") ? "/mail/inbox" : pathname;
    const params = new URLSearchParams(target === pathname ? window.location.search : "");
    params.set("q", term);
    params.set("ai", "1");
    params.delete("page");
    router.push(`${target}?${params.toString()}`);
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-white px-3 sm:gap-3 sm:px-4">
      <button
        type="button"
        onClick={onMenu}
        aria-label="メニューを開く"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink lg:hidden"
      >
        <Menu size={17} strokeWidth={1.5} />
      </button>

      <form onSubmit={submit} className="relative min-w-0 flex-1 sm:max-w-[380px]">
        <Search
          size={13}
          strokeWidth={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
        />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="メールを検索"
          placeholder="検索 — 「先週の請求書」もAIで"
          className="h-8 w-full rounded-[4px] border border-line bg-white pl-8 pr-[70px] text-[11.5px] text-ink outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400"
        />
        <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {query.trim() ? (
            <button
              type="button"
              onClick={submitAi}
              aria-label="AI検索"
              title="自然言語でAI検索"
              className="flex h-6 items-center gap-1 rounded-[3px] border border-line bg-white px-1.5 text-[9px] text-zinc-500 transition-colors hover:bg-selected hover:text-ink"
            >
              <Sparkles size={10} strokeWidth={1.5} />
              AI
            </button>
          ) : (
            <span className="pointer-events-none pr-1 text-[9px] uppercase tracking-[0.1em] text-zinc-300">
              /
            </span>
          )}
        </span>
      </form>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        {pathname.startsWith("/ai") ? null : (
          <button
            type="button"
            onClick={toggleAi}
            aria-label="Sena AI"
            aria-pressed={aiOpen}
            title="Sena AI"
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-[3px] px-2 text-[10.5px] transition-colors",
              aiOpen
                ? "bg-selected text-ink"
                : "text-zinc-500 hover:bg-selected hover:text-ink",
            )}
          >
            <Sparkles size={14} strokeWidth={1.5} />
            <span className="hidden sm:inline">AI</span>
          </button>
        )}

        <Link
          href="/settings"
          aria-label="設定"
          className="flex h-8 w-8 items-center justify-center rounded-[3px] text-zinc-400 transition-colors hover:bg-selected hover:text-ink"
        >
          <Settings size={15} strokeWidth={1.5} />
        </Link>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="アカウントメニュー"
            className="ml-0.5 flex h-[26px] w-[26px] items-center justify-center rounded-full border border-line text-[10px] font-medium uppercase text-zinc-600 transition-colors hover:bg-hover"
          >
            {user.name.slice(0, 1) || "S"}
          </button>

          <AnimatePresence>
            {menuOpen ? (
              <motion.div
                role="menu"
                initial={{ opacity: 0, y: -4, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -3 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                className="absolute right-0 top-full z-50 mt-2 w-[248px] rounded-[5px] border border-line bg-white p-1.5"
              >
                <div className="px-2.5 py-2">
                  <p className="truncate text-[11.5px] text-ink">{user.email}</p>
                  <p className="mt-0.5 text-[9px] uppercase tracking-[0.16em] text-zinc-400">
                    signed in with google
                  </p>
                </div>
                <div className="my-1 border-t border-line" />
                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-8 items-center gap-2 rounded-[3px] px-2.5 text-[11.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
                >
                  <Settings size={13} strokeWidth={1.5} />
                  詳細設定
                </Link>
                <form action={signOutAction}>
                  <button
                    type="submit"
                    className="flex h-8 w-full items-center gap-2 rounded-[3px] px-2.5 text-left text-[11.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
                  >
                    <LogOut size={13} strokeWidth={1.5} />
                    サインアウト
                  </button>
                </form>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}
