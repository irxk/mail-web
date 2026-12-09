import Link from "next/link";

export const metadata = { title: "ページが見つかりません" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 text-center">
      <p className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">404 — not found</p>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.03em]">
        ページが見つかりません
      </h1>
      <p className="mt-3 max-w-[320px] text-[12px] leading-6 text-muted">
        URL が変更されたか、削除された可能性があります。
      </p>
      <Link
        href="/mail/inbox"
        className="mt-8 flex h-9 items-center rounded-[4px] border border-line px-4 text-[11.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
      >
        受信トレイへ戻る
      </Link>
    </main>
  );
}
