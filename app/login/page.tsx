import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthorizedUser } from "@/lib/auth/guard";
import { LoginPanel } from "@/components/auth/login-panel";

export const metadata = { title: "サインイン" };

export default async function LoginPage() {
  const user = await getAuthorizedUser();
  if (user) redirect("/mail/inbox");

  return (
    <main className="flex min-h-dvh flex-col bg-white">
      <div className="flex flex-1 items-center justify-center px-6 py-16">
        <LoginPanel />
      </div>
      <footer className="flex flex-col items-center gap-1 border-t border-line px-6 py-6 text-[10px] uppercase tracking-[0.22em] text-zinc-400 sm:flex-row sm:justify-between">
        <span>senaf.me — private mail</span>
        <Link href="https://senaf.me" className="transition-colors hover:text-ink">
          senaf.me
        </Link>
      </footer>
    </main>
  );
}
