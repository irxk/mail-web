import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthRequired } from "@/components/auth/auth-required";
import { getAuthorizedUser } from "@/lib/auth/guard";
import { isAuthConfigured } from "@/lib/auth/allowlist";
import { LoginPanel } from "@/components/auth/login-panel";

export const metadata = { title: "サインイン" };
// Auth configuration is read from the runtime environment, so this page must
// never be cached with a build-time decision baked in.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (process.env.NODE_ENV === "production" && !isAuthConfigured()) {
    return <AuthRequired />;
  }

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

export const preferredRegion = "nrt1";
