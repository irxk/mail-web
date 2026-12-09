import { NOREPLY_MAILBOX } from "@/config/mailboxes";
import { recordAudit } from "@/lib/audit";
import { getRepository } from "@/lib/db";
import { loadAppSettings } from "@/lib/settings/load";
import type { CleanupCandidate, EmailFolder } from "@/lib/types";

export interface CleanupGroup {
  key: string;
  label: string;
  count: number;
  cutoff: string | null;
  action: "trash" | "delete" | "keep";
  retentionDays: number | null;
}

export interface CleanupResult {
  preview: boolean;
  generatedAt: string;
  groups: CleanupGroup[];
  total: number;
  trashed: number;
  deleted: number;
  retention: {
    noreplyHours: number;
    noreplyAction: "trash" | "delete";
  };
}

function isoDaysAgo(days: number | null): string | null {
  if (!days || days <= 0) return null;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

/**
 * Deletion lifecycle for every folder:
 *
 *  noreply  → after N hours: trash or permanent delete (configured)
 *  inbox    → after N days: trash
 *  sent     → after N days: trash
 *  spam     → after N days: permanent delete
 *  trash    → after N days: permanent delete (measured from trashed_at)
 *
 * `null` means unlimited retention. All runs are audited.
 */
export async function runCleanup(options: { preview?: boolean } = {}): Promise<CleanupResult> {
  const repo = getRepository();
  const settings = await loadAppSettings();
  const lifecycle = settings.lifecycle;
  const preview = options.preview === true;
  const now = new Date().toISOString();

  const noreplyCutoff = isoHoursAgo(lifecycle.noreplyRetentionHours);
  const inboxCutoff = isoDaysAgo(lifecycle.inboxRetentionDays);
  const sentCutoff = isoDaysAgo(lifecycle.sentRetentionDays);
  const spamCutoff = isoDaysAgo(lifecycle.spamRetentionDays);
  const trashCutoff = isoDaysAgo(lifecycle.trashRetentionDays);

  const [noreply, inbox, sent, spam, trash] = await Promise.all([
    repo.findCleanupCandidates({
      before: noreplyCutoff,
      mailbox: NOREPLY_MAILBOX.address,
      folders: ["inbox", "sent", "spam"],
    }),
    inboxCutoff
      ? repo.findCleanupCandidates({ before: inboxCutoff, folders: ["inbox"] })
      : Promise.resolve([]),
    sentCutoff
      ? repo.findCleanupCandidates({ before: sentCutoff, folders: ["sent"] })
      : Promise.resolve([]),
    spamCutoff
      ? repo.findCleanupCandidates({ before: spamCutoff, folders: ["spam"] })
      : Promise.resolve([]),
    trashCutoff
      ? repo.findCleanupCandidates({ before: trashCutoff, folders: ["trash"], byTrashedAt: true })
      : Promise.resolve([]),
  ]);

  const groups: CleanupGroup[] = [
    {
      key: "noreply",
      label: "noreply 保持期間",
      count: noreply.length,
      cutoff: noreplyCutoff,
      action: lifecycle.noreplyAction,
      retentionDays: null,
    },
    {
      key: "inbox",
      label: "通常メール",
      count: inbox.length,
      cutoff: inboxCutoff,
      action: inboxCutoff ? "trash" : "keep",
      retentionDays: lifecycle.inboxRetentionDays,
    },
    {
      key: "sent",
      label: "送信済み",
      count: sent.length,
      cutoff: sentCutoff,
      action: sentCutoff ? "trash" : "keep",
      retentionDays: lifecycle.sentRetentionDays,
    },
    {
      key: "spam",
      label: "迷惑メール",
      count: spam.length,
      cutoff: spamCutoff,
      action: spamCutoff ? "delete" : "keep",
      retentionDays: lifecycle.spamRetentionDays,
    },
    {
      key: "trash",
      label: "ゴミ箱",
      count: trash.length,
      cutoff: trashCutoff,
      action: trashCutoff ? "delete" : "keep",
      retentionDays: lifecycle.trashRetentionDays,
    },
  ];

  const allCandidates = new Map<string, { candidate: CleanupCandidate; action: "trash" | "delete" }>();
  const add = (list: CleanupCandidate[], action: "trash" | "delete") => {
    for (const candidate of list) {
      if (!allCandidates.has(candidate.id)) allCandidates.set(candidate.id, { candidate, action });
    }
  };
  add(noreply, lifecycle.noreplyAction);
  add(inbox, "trash");
  add(sent, "trash");
  add(spam, "delete");
  add(trash, "delete");

  const result: CleanupResult = {
    preview,
    generatedAt: now,
    groups,
    total: allCandidates.size,
    trashed: 0,
    deleted: 0,
    retention: {
      noreplyHours: lifecycle.noreplyRetentionHours,
      noreplyAction: lifecycle.noreplyAction,
    },
  };

  if (preview) return result;

  const trashIds: string[] = [];
  const deleteIds: string[] = [];
  for (const entry of allCandidates.values()) {
    if (entry.action === "trash") trashIds.push(entry.candidate.id);
    else deleteIds.push(entry.candidate.id);
  }

  const deleteAfter = isoDaysAgo(-(lifecycle.trashRetentionDays ?? 0));
  for (let index = 0; index < trashIds.length; index += 200) {
    const chunk = trashIds.slice(index, index + 200);
    result.trashed += await repo.updateEmails(chunk, {
      folder: "trash" as EmailFolder,
      trashedAt: now,
      deleteAfter: lifecycle.trashRetentionDays ? deleteAfter : null,
    });
  }

  for (let index = 0; index < deleteIds.length; index += 200) {
    const chunk = deleteIds.slice(index, index + 200);
    result.deleted += await repo.deleteEmails(chunk);
  }

  await recordAudit({
    type: "cleanup.run",
    actor: "cron",
    detail: {
      total: result.total,
      trashed: result.trashed,
      deleted: result.deleted,
      groups: groups.map((group) => ({ key: group.key, count: group.count })),
      settings: lifecycle,
    },
  });

  return result;
}
