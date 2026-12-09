import { generateObject } from "ai";
import { z } from "zod";
import { MAILBOXES } from "@/config/mailboxes";
import { getRepository } from "@/lib/db";
import type { AiSearchPlan, AiSearchResult, AiSettings, FolderView } from "@/lib/types";
import { aiModel } from "@/lib/ai/model";
import { SEARCH_SYSTEM, searchPrompt } from "@/lib/ai/prompts";

const FOLDERS: FolderView[] = ["inbox", "starred", "sent", "drafts", "spam", "trash"];

const planSchema = z.object({
  keywords: z.string().max(200),
  from: z.string().max(320).nullable(),
  subject: z.string().max(300).nullable(),
  mailbox: z.string().max(320).nullable(),
  folder: z.enum(["inbox", "starred", "sent", "drafts", "spam", "trash"]),
  unreadOnly: z.boolean(),
  starredOnly: z.boolean(),
  hasAttachment: z.boolean(),
  dateFrom: z.string().max(40).nullable(),
  dateTo: z.string().max(40).nullable(),
  tags: z.array(z.string().max(40)).max(6),
});

function isoDate(value: string | null, endOfDay: boolean): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const jst = `${raw}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+09:00`;
    const parsed = new Date(jst);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizePlan(
  raw: z.infer<typeof planSchema>,
  fallback: Partial<AiSearchPlan>,
): AiSearchPlan {
  const folder = FOLDERS.includes(raw.folder) ? raw.folder : "inbox";
  const mailbox = MAILBOXES.find(
    (entry) => entry.address === (raw.mailbox ?? "").trim().toLowerCase(),
  );
  return {
    keywords: (raw.keywords ?? "").trim().slice(0, 200),
    from: raw.from?.trim() || null,
    subject: raw.subject?.trim() || null,
    mailbox: mailbox?.address ?? fallback.mailbox ?? null,
    folder,
    unreadOnly: Boolean(raw.unreadOnly),
    starredOnly: Boolean(raw.starredOnly),
    hasAttachment: Boolean(raw.hasAttachment),
    dateFrom: isoDate(raw.dateFrom, false),
    dateTo: isoDate(raw.dateTo, true),
    tags: Array.isArray(raw.tags) ? raw.tags.map((tag) => tag.trim()).filter(Boolean).slice(0, 6) : [],
    limit: 20,
  };
}

export function fallbackPlan(query: string, fallback: Partial<AiSearchPlan> = {}): AiSearchPlan {
  return {
    keywords: query.slice(0, 200),
    from: null,
    subject: null,
    mailbox: fallback.mailbox ?? null,
    folder: fallback.folder ?? "inbox",
    unreadOnly: false,
    starredOnly: false,
    hasAttachment: false,
    dateFrom: null,
    dateTo: null,
    tags: [],
    limit: 20,
  };
}

export async function parseSearchPlan(
  query: string,
  settings: AiSettings,
  fallback: Partial<AiSearchPlan> = {},
): Promise<AiSearchPlan> {
  try {
    const result = await generateObject({
      model: aiModel(settings, "interactive"),
      schema: planSchema,
      system: SEARCH_SYSTEM,
      prompt: searchPrompt(query, new Date(), {
        folder: fallback.folder ?? null,
        mailbox: fallback.mailbox ?? null,
      }),
    });
    return normalizePlan(result.object, fallback);
  } catch {
    return fallbackPlan(query, fallback);
  }
}

export async function aiSearch(
  query: string,
  settings: AiSettings,
  fallback: Partial<AiSearchPlan> = {},
): Promise<AiSearchResult> {
  const plan = await parseSearchPlan(query, settings, fallback);
  const result = await getRepository().searchEmails(plan);
  return { plan, items: result.items, total: result.total };
}
