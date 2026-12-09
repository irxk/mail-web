import { notFound } from "next/navigation";
import { getMailbox, normalizeEmail } from "@/config/mailboxes";
import { MailWorkspace } from "@/components/mail/mail-workspace";
import { DatabaseRequired } from "@/components/shell/database-required";
import { getRepository, isDatabaseConfigured, isDemoMode } from "@/lib/db";
import { folderLabel } from "@/lib/format";
import { loadAppSettings } from "@/lib/settings/load";
import type { FolderView } from "@/lib/types";

export const runtime = "nodejs";

const FOLDERS: FolderView[] = ["inbox", "starred", "sent", "drafts", "spam", "trash"];

interface PageProps {
  params: Promise<{ folder: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Pick<PageProps, "params">) {
  const { folder } = await params;
  return {
    title: FOLDERS.includes(folder as FolderView) ? folderLabel(folder) : "メール",
  };
}

function single(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function MailFolderPage({ params, searchParams }: PageProps) {
  const { folder } = await params;
  if (!FOLDERS.includes(folder as FolderView)) notFound();
  if (!isDemoMode() && !isDatabaseConfigured()) return <DatabaseRequired />;

  const query = await searchParams;
  const addressParam = single(query.address);
  const address = addressParam && getMailbox(addressParam) ? normalizeEmail(addressParam) : null;
  const q = single(query.q).slice(0, 200);
  const aiSearch = single(query.ai) === "1" && Boolean(q);
  const page = Math.max(1, Number.parseInt(single(query.page), 10) || 1);

  const settings = await loadAppSettings();
  const repo = getRepository();
  const result =
    aiSearch && q
      ? await (async () => {
          const [{ reserveAiCall }, { fallbackPlan, parseSearchPlan }] = await Promise.all([
            import("@/lib/ai/usage"),
            import("@/lib/ai/search"),
          ]);
          const reservation = await reserveAiCall(settings.ai, "interactive").catch(() => null);
          const plan = reservation?.ok
            ? await parseSearchPlan(q, settings.ai, { folder: folder as FolderView, mailbox: address })
            : fallbackPlan(q, { folder: folder as FolderView, mailbox: address });
          return repo.searchEmails({ ...plan, limit: settings.ui.pageSize });
        })()
      : await repo.listEmails({
          folder: folder as FolderView,
          mailbox: address,
          q: q || null,
          page,
          pageSize: settings.ui.pageSize,
        });

  return (
    <MailWorkspace
      folder={folder as FolderView}
      address={address}
      query={q}
      aiSearch={aiSearch}
      page={page}
      pageSize={settings.ui.pageSize}
      density={settings.ui.density}
      shortcutsEnabled={settings.ui.shortcutsEnabled}
      items={result.items}
      total={result.total}
      noreplyRetentionHours={settings.lifecycle.noreplyRetentionHours}
    />
  );
}
