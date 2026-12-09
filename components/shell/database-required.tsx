export function DatabaseRequired() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 py-16 text-center">
      <p className="text-[10px] uppercase tracking-[0.24em] text-zinc-400">configuration required</p>
      <h1 className="mt-4 text-[22px] font-medium tracking-[-0.03em] text-ink">
        データベースが未設定です
      </h1>
      <p className="mt-3 max-w-[420px] text-[12px] leading-6 text-muted">
        本番環境では Supabase が必要です。デモデータはローカル開発専用のため、本番では表示されません。
      </p>

      <div className="mt-8 w-full max-w-[460px] rounded-[4px] border border-line bg-white p-5 text-left">
        <p className="text-[10px] uppercase tracking-[0.18em] text-zinc-400">必要な環境変数</p>
        <ul className="mt-3 space-y-2 font-mono text-[11.5px] leading-5 text-zinc-600">
          <li>SUPABASE_URL</li>
          <li>SUPABASE_SERVICE_ROLE_KEY</li>
        </ul>
        <p className="mt-4 text-[11px] leading-5 text-muted">
          Vercel の Environment Variables に設定して再デプロイしてください。手順は
          <span className="mx-1 font-mono text-[11px] text-zinc-600">docs/SETUP.md</span>
          を参照してください。
        </p>
      </div>

      <p className="mt-6 text-[11px] leading-5 text-zinc-400">
        ローカルで UI を確認する場合のみ{" "}
        <span className="font-mono text-zinc-600">DEMO_MODE=true npm run dev</span>
      </p>
    </main>
  );
}
