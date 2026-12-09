import { z } from "zod";

const emailSchema = z.string().trim().email().max(320);
const shortText = (max: number) => z.string().trim().max(max);

export const mailboxModeSchema = z.enum(["send_receive", "receive_only", "send_only"]);
export const noreplyInboundSchema = z.enum(["trash", "autoreply", "keep"]);

export const autoresponderSchema = z.object({
  enabled: z.boolean(),
  subject: shortText(300),
  body: shortText(8000),
  cooldownHours: z.number().int().min(1).max(24 * 90),
});

export const mailboxSettingsSchema = z.object({
  address: emailSchema,
  displayName: z.string().trim().min(1).max(120),
  mode: mailboxModeSchema,
  signature: z.string().max(10000),
  replyTo: z.union([emailSchema, z.literal(""), z.null()]).optional(),
  autoreply: autoresponderSchema,
  noreplyInbound: noreplyInboundSchema,
});

export const mailboxSettingsListSchema = z.array(mailboxSettingsSchema).min(1).max(50);

export const spamKeywordSchema = z.object({
  value: z.string().trim().min(1).max(160),
  score: z.number().int().min(0).max(100),
});

export const spamSettingsSchema = z.object({
  enabled: z.boolean(),
  threshold: z.number().int().min(0).max(100),
  spfFailScore: z.number().int().min(0).max(100),
  dkimFailScore: z.number().int().min(0).max(100),
  dmarcFailScore: z.number().int().min(0).max(100),
  keywords: z.array(spamKeywordSchema).max(200),
  suspiciousTlds: z
    .array(z.string().trim().min(1).max(64).regex(/^[a-z0-9.-]+$/i))
    .max(200),
  allowlist: z.array(z.string().trim().min(1).max(320)).max(500),
  blocklist: z.array(z.string().trim().min(1).max(320)).max(500),
});

const nullableDays = z.union([z.number().int().min(1).max(3650), z.null()]);

export const lifecycleSettingsSchema = z.object({
  noreplyRetentionHours: z.number().int().min(1).max(24 * 365),
  noreplyAction: z.enum(["trash", "delete"]),
  inboxRetentionDays: nullableDays,
  sentRetentionDays: nullableDays,
  spamRetentionDays: nullableDays,
  trashRetentionDays: nullableDays,
});

export const uiSettingsSchema = z.object({
  sendDelaySeconds: z.number().int().min(0).max(30),
  confirmExternal: z.boolean(),
  noreplyFooter: z.string().max(4000),
  pageSize: z.number().int().min(5).max(100),
  density: z.enum(["comfortable", "compact"]),
  shortcutsEnabled: z.boolean(),
});

export const routingSettingsSchema = z.object({
  plusTagEnabled: z.boolean(),
  showPlusTag: z.boolean(),
  catchAll: z.object({
    mode: z.enum(["reject", "aggregate", "spam"]),
    target: z.union([emailSchema, z.literal(""), z.null()]),
  }),
});

export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  autoClassify: z.boolean(),
  autoDraftReplies: z.boolean(),
  learnStyle: z.boolean(),
  includeBodies: z.boolean(),
  language: z.string().trim().min(2).max(16),
  dailyLimit: z.number().int().min(0).max(2000),
  backgroundDailyLimit: z.number().int().min(0).max(2000),
  model: z.string().trim().min(2).max(120),
});

export const settingsSectionSchema = z.enum([
  "mailboxes",
  "spam",
  "lifecycle",
  "ui",
  "routing",
  "ai",
]);

export const settingsPatchSchema = z.object({
  section: settingsSectionSchema,
  value: z.unknown(),
});

export const filterRuleInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  match: z.enum(["all", "any"]).default("all"),
  conditions: z
    .object({
      fromDomain: z.string().trim().max(255).optional(),
      subjectKeyword: z.string().trim().max(255).optional(),
      bodyKeyword: z.string().trim().max(255).optional(),
      toTag: z.string().trim().max(120).optional(),
    })
    .default({}),
  actions: z
    .array(
      z.object({
        type: z.enum(["move", "star", "mark_read", "mark_spam"]),
        folder: z.enum(["inbox", "sent", "drafts", "spam", "trash"]).optional(),
      }),
    )
    .min(1)
    .max(5),
  priority: z.number().int().min(0).max(9999).default(100),
});

export const filterRulePatchSchema = filterRuleInputSchema.partial();

export const filterRuleIdSchema = z.string().uuid();

export const sendEmailSchema = z.object({
  from: emailSchema,
  to: z.array(emailSchema).min(1).max(50),
  cc: z.array(emailSchema).max(50).optional(),
  bcc: z.array(emailSchema).max(50).optional(),
  subject: z.string().trim().min(1).max(998),
  text: z.string().max(500000),
  threadId: z.string().max(200).nullable().optional(),
  inReplyTo: z.string().max(2000).nullable().optional(),
  references: z.array(z.string().max(2000)).max(100).optional(),
  draftId: z.string().max(200).nullable().optional(),
  mode: z.enum(["normal", "noreply-close"]).optional(),
});

export const draftSchema = z.object({
  id: z.string().max(200).nullable().optional(),
  from: emailSchema,
  to: z.array(emailSchema).max(50).default([]),
  cc: z.array(emailSchema).max(50).optional(),
  bcc: z.array(emailSchema).max(50).optional(),
  subject: z.string().max(998).default(""),
  text: z.string().max(500000).default(""),
  threadId: z.string().max(200).nullable().optional(),
  inReplyTo: z.string().max(2000).nullable().optional(),
  references: z.array(z.string().max(2000)).max(100).optional(),
});

export const inboundAttachmentSchema = z.object({
  filename: z.string().max(500).default("attachment"),
  contentType: z.string().max(255).default("application/octet-stream"),
  size: z.number().int().min(0).max(50 * 1024 * 1024),
  contentBase64: z.string().max(20 * 1024 * 1024).optional(),
  truncated: z.boolean().optional(),
});

const authValue = z.enum([
  "pass",
  "fail",
  "neutral",
  "none",
  "softfail",
  "temperror",
  "permerror",
  "policy",
]);

export const inboundPayloadSchema = z.object({
  envelopeFrom: z.string().max(320).default(""),
  envelopeTo: z.array(z.string().max(320)).min(1).max(100),
  headers: z.object({
    from: z.string().max(2000).optional(),
    to: z.string().max(4000).optional(),
    cc: z.string().max(4000).optional(),
    replyTo: z.string().max(2000).optional(),
    subject: z.string().max(2000).optional(),
    messageId: z.string().max(2000).optional(),
    inReplyTo: z.string().max(4000).optional(),
    references: z.string().max(8000).optional(),
    date: z.string().max(200).optional(),
    authResults: z.string().max(4000).optional(),
    authenticationResults: z
      .object({
        spf: authValue.optional(),
        dkim: authValue.optional(),
        dmarc: authValue.optional(),
      })
      .optional(),
    raw: z.record(z.string(), z.string()).optional(),
  }),
  text: z.string().max(2_000_000).optional(),
  html: z.string().max(4_000_000).optional(),
  rawSize: z.number().int().min(0).max(100 * 1024 * 1024).optional(),
  attachments: z.array(inboundAttachmentSchema).max(50).optional(),
});

export const emailActionSchema = z.object({
  action: z.enum([
    "read",
    "unread",
    "star",
    "unstar",
    "trash",
    "restore",
    "delete",
    "to-inbox",
    "report-spam",
  ]),
});

export const bulkEmailActionSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
  action: emailActionSchema.shape.action,
});

export const exportQuerySchema = z.object({
  format: z.enum(["json", "eml"]),
  scope: z.enum(["all", "mailbox"]).default("all"),
  mailbox: z.string().max(320).optional(),
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
});

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  type: z.string().max(64).optional(),
});

export const cleanupPreviewSchema = z.object({
  preview: z.coerce.boolean().optional(),
});
