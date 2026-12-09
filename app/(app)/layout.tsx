import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { DatabaseRequired } from "@/components/shell/database-required";
import { getAuthorizedUser } from "@/lib/auth/guard";
import { getRepository, isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";

// Run next to the user and the Tokyo Supabase project. Vercel Hobby cannot
// pin serverless functions to a non-default region reliably, but edge
// functions execute at the nearest PoP (Japan -> hnd1 -> ~10ms DB hop).
export const runtime = "edge";

export default async function MailAppLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthorizedUser();
  if (!user) redirect("/login");

  if (!isDemoMode() && !isDatabaseConfigured()) {
    return <DatabaseRequired />;
  }

  const repo = getRepository();
  const [counts, settings] = await Promise.all([repo.getCounts(), loadAppSettings()]);

  return (
    <AppShell
      data={{
        user,
        counts,
        settings: { ui: settings.ui, mailboxes: settings.mailboxes },
        demo: isDemoMode(),
      }}
    >
      {children}
    </AppShell>
  );
}

