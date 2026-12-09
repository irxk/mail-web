"use client";

import Link from "next/link";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 py-16 text-center">
      <p className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">server error</p>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.03em] text-ink">
        読み込みに失敗しました
      </h1>
      <p className="mt-3 max-w-[420px] text-[12px] leading-6 text-muted">
        サーバー側でエラーが発生しました。時間をおいて再試行してください。
      </p>

      {error.digest ? (
        <p className="mt-4 font-mono text-[11px] text-zinc-400">digest: {error.digest}</p>
      ) : null}

      <div className="mt-8 flex items-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="flex h-9 items-center rounded-[4px] border border-line px-4 text-[11.5px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
        >
          再試行
        </button>
        <Link
          href="/api/health"
          className="flex h-9 items-center rounded-[4px] border border-line px-4 font-mono text-[11px] text-zinc-600 transition-colors hover:bg-hover hover:text-ink"
        >
          /api/health
        </Link>
      </div>
    </main>
  );
}
