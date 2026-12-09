import Link from "next/link";

export function AuthRequired() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 py-16 text-center">
      <p className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">configuration required</p>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.03em] text-ink">
        認証が未設定です
      </h1>
      <p className="mt-3 max-w-[420px] text-[12px] leading-6 text-muted">
        Google サインインに必要な環境変数が本番環境に設定されていません。
      </p>

      <div className="mt-8 w-full max-w-[460px] rounded-[4px] border border-line bg-white p-5 text-left">
        <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">必要な環境変数</p>
        <ul className="mt-3 space-y-2 font-mono text-[11.5px] leading-5 text-zinc-600">
          <li>AUTH_SECRET</li>
          <li>AUTH_GOOGLE_ID</li>
          <li>AUTH_GOOGLE_SECRET</li>
          <li>ALLOWED_GOOGLE_EMAILS</li>
        </ul>
        <p className="mt-4 text-[11px] leading-5 text-muted">
          Vercel の Environment Variables で <span className="text-zinc-600">Production</span>{" "}
          に追加し、再デプロイしてください。環境変数の追加は既存デプロイには反映されません。
        </p>
      </div>

      <p className="mt-6 text-[11px] leading-5 text-zinc-400">
        <Link href="/api/health" className="font-mono text-zinc-600 transition-colors hover:text-ink">
          /api/health
        </Link>{" "}
        で設定状態を確認できます
      </p>
    </main>
  );
}
