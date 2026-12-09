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
