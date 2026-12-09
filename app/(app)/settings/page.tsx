import { SettingsView } from "@/components/settings/settings-view";
import { DatabaseRequired } from "@/components/shell/database-required";
import { getRepository, isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";

export const runtime = "nodejs";

export const metadata = { title: "設定" };

export default async function SettingsPage() {
  if (!isDemoMode() && !isDatabaseConfigured()) return <DatabaseRequired />;

  const [settings, rules] = await Promise.all([
    loadAppSettings(),
    getRepository().listFilterRules(),
  ]);

  return (
    <SettingsView initialSettings={settings} initialRules={rules} demo={isDemoMode()} />
  );
}
