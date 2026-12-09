import { redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { DatabaseRequired } from "@/components/shell/database-required";
import { getAuthorizedUser } from "@/lib/auth/guard";
import { recordLoginOnce } from "@/lib/audit";
import { getRepository, isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";

export default async function MailAppLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthorizedUser();
  if (!user) redirect("/login");

  if (!isDemoMode() && !isDatabaseConfigured()) {
    return <DatabaseRequired />;
  }

  await recordLoginOnce(user);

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
