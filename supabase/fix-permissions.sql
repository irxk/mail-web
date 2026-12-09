-- ─────────────────────────────────────────────────────────────
--  Sena Mail — one-off fix for existing databases
--
--  Run this in Supabase → SQL Editor if the app reports:
--     permission denied for table emails
--     hint: GRANT SELECT ON public.emails TO service_role;
--
--  It also installs the `sena_mail_counts()` RPC used by the sidebar
--  (one query instead of ten). Safe to run more than once.
-- ─────────────────────────────────────────────────────────────

grant usage on schema public to service_role;

grant select, insert, update, delete
  on all tables in schema public
  to service_role;

grant usage, select
  on all sequences in schema public
  to service_role;

-- Future tables created by the current role inherit the same grants.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;

-- ── Sidebar counts RPC ───────────────────────────────────────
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
