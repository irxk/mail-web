-- ─────────────────────────────────────────────────────────────
--  Sena Mail — Supabase schema
--  Run in Supabase SQL Editor (or `supabase db push`).
--  All access goes through the server using the service role key,
--  so RLS is enabled with no public policies.
-- ─────────────────────────────────────────────────────────────

create extension if not exists pgcrypto;

-- ── Emails ───────────────────────────────────────────────────
create table if not exists public.emails (
  id                text primary key,
  thread_id         text not null,
  mailbox           text not null,
  folder            text not null default 'inbox'
                    check (folder in ('inbox', 'sent', 'drafts', 'spam', 'trash')),
  direction         text not null default 'inbound'
                    check (direction in ('inbound', 'outbound')),
  status            text not null default 'received'
                    check (status in ('received', 'queued', 'sent', 'failed')),

  from_address      text not null,
  from_name         text,
  to_addresses      jsonb not null default '[]'::jsonb,
  cc_addresses      jsonb not null default '[]'::jsonb,
  bcc_addresses     jsonb not null default '[]'::jsonb,
  reply_to          text,

  subject           text not null default '',
  snippet           text not null default '',
  text_body         text not null default '',
  html_body         text not null default '',

  is_read           boolean not null default false,
  is_starred        boolean not null default false,
  is_draft          boolean not null default false,

  spam_score        integer not null default 0,
  spam_reasons      jsonb not null default '[]'::jsonb,
  auth_results      jsonb,

  tags              jsonb not null default '[]'::jsonb,
  plus_tag          text,
  attachments       jsonb not null default '[]'::jsonb,

  message_id        text,
  in_reply_to       text,
  references_list   jsonb not null default '[]'::jsonb,

  received_at       timestamptz not null default now(),
  sent_at           timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  trashed_at        timestamptz,
  delete_after      timestamptz,

  raw_headers       jsonb,
  resend_id         text,
  error             text
);

create index if not exists emails_folder_received_idx
  on public.emails (folder, received_at desc);
create index if not exists emails_mailbox_folder_idx
  on public.emails (mailbox, folder, received_at desc);
create index if not exists emails_starred_idx
  on public.emails (is_starred, received_at desc)
  where is_starred = true;
create index if not exists emails_thread_idx
  on public.emails (thread_id, received_at asc);
create index if not exists emails_message_id_idx
  on public.emails (mailbox, message_id);
create index if not exists emails_delete_after_idx
  on public.emails (delete_after)
  where delete_after is not null;
create index if not exists emails_trashed_at_idx
  on public.emails (trashed_at)
  where trashed_at is not null;

-- Optional full-text search over subject/body (the app also uses ILIKE).
create index if not exists emails_search_idx
  on public.emails
  using gin (to_tsvector('simple', coalesce(subject, '') || ' ' || coalesce(snippet, '')));

-- ── Filter rules ─────────────────────────────────────────────
create table if not exists public.filter_rules (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  enabled     boolean not null default true,
  match_mode  text not null default 'all' check (match_mode in ('all', 'any')),
  conditions  jsonb not null default '{}'::jsonb,
  actions     jsonb not null default '[]'::jsonb,
  priority    integer not null default 100,
  created_at  timestamptz not null default now()
);

create index if not exists filter_rules_priority_idx
  on public.filter_rules (priority asc, created_at asc);

-- ── Audit log ────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  type        text not null,
  actor       text not null,
  ip          text,
  user_agent  text,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);
create index if not exists audit_logs_type_actor_idx
  on public.audit_logs (type, actor, created_at desc);

-- ── Settings (one row per section) ───────────────────────────
create table if not exists public.app_settings (
  key         text primary key
              check (key in ('mailboxes', 'spam', 'lifecycle', 'ui', 'routing')),
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ── Autoreply cooldown ledger ────────────────────────────────
create table if not exists public.autoreply_log (
  id         bigserial primary key,
  mailbox    text not null,
  recipient  text not null,
  sent_at    timestamptz not null default now()
);

create index if not exists autoreply_log_lookup_idx
  on public.autoreply_log (mailbox, recipient, sent_at desc);

-- ── Inbound webhook event ledger (optional, useful for debugging) ──
create table if not exists public.webhook_events (
  id          bigserial primary key,
  status      text not null default 'received',
  reason      text,
  ip          text,
  bytes       integer,
  created_at  timestamptz not null default now()
);

create index if not exists webhook_events_created_idx
  on public.webhook_events (created_at desc);

-- ── Lock down public access ──────────────────────────────────
-- The app uses the service role key, which bypasses RLS.
-- No anon/authenticated policies = no direct client access.
alter table public.emails          enable row level security;
alter table public.filter_rules    enable row level security;
alter table public.audit_logs      enable row level security;
alter table public.app_settings    enable row level security;
alter table public.autoreply_log   enable row level security;
alter table public.webhook_events  enable row level security;

-- ── Server-side privileges ───────────────────────────────────
-- RLS bypass is not enough: service_role still needs table grants.
-- Explicit grants keep this working even when the project's default
-- privileges are not the Supabase defaults.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

-- ── Sidebar counts RPC ───────────────────────────────────────
-- The app used to send 10 separate HEAD requests per navigation.
-- One scan returns every folder/mailbox count in a single round trip.
create or replace function public.sena_mail_counts()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'inbox', count(*) filter (where folder = 'inbox' and is_read = false),
    'starred', count(*) filter (where is_starred = true and folder <> 'trash'),
    'sent', count(*) filter (where folder = 'sent'),
    'drafts', count(*) filter (where folder = 'drafts'),
    'spam', count(*) filter (where folder = 'spam' and is_read = false),
    'trash', count(*) filter (where folder = 'trash'),
    'inboxByMailbox', coalesce((
      select jsonb_object_agg(t.mailbox, t.c)
      from (
        select mailbox, count(*) as c
        from public.emails
        where folder = 'inbox' and is_read = false
        group by mailbox
      ) t
    ), '{}'::jsonb)
  )
  from public.emails;
$$;

grant execute on function public.sena_mail_counts() to service_role;

-- ── Attachments bucket ───────────────────────────────────────
-- Private bucket. The app uploads with the service role and serves
-- downloads through signed URLs / a guarded route.
insert into storage.buckets (id, name, public)
values ('mail-attachments', 'mail-attachments', false)
on conflict (id) do nothing;
-- Sena Mail — AI analysis cache.
-- Run this once in the Supabase SQL editor (after the base schema).
-- The app degrades gracefully if this table is missing, but summaries and
-- automatic classification are only persisted when it exists.

create table if not exists public.email_ai (
  email_id text primary key references public.emails(id) on delete cascade,
  summary text not null default '',
  key_points text[] not null default '{}',
  tags text[] not null default '{}',
  category text not null default 'other',
  priority text not null default 'normal',
  language text not null default 'ja',
  spam_verdict text not null default 'clean',
  spam_confidence integer not null default 0,
  spam_reasons text[] not null default '{}',
  attachment_summary text,
  model text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists email_ai_updated_at_idx on public.email_ai (updated_at desc);
create index if not exists email_ai_priority_idx on public.email_ai (priority);

alter table public.email_ai enable row level security;

-- The app uses the service role key on the server only.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.email_ai to service_role;
