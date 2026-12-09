import Link from "next/link";
import { DeniedPanel } from "@/components/auth/denied-panel";

export const metadata = { title: "アクセス拒否" };

export default function DeniedPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 py-16">
      <DeniedPanel />
      <Link
        href="/login"
        className="mt-10 text-[11px] text-zinc-400 underline decoration-zinc-200 underline-offset-4 transition-colors hover:text-ink"
      >
        サインイン画面へ戻る
      </Link>
    </main>
  );
}
