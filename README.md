# Sena Mail

A private, white-only webmail client for **senaf.me**, built to run on free-tier
infrastructure. No mailbox provider, no tracking, no dark mode.

- **Next.js 15 (App Router) + React 19 + TypeScript**
- **Tailwind CSS 4** — pure `#FFFFFF`, 1px `#E4E4E7`, typography-only UI
- **Framer Motion** — 150–250 ms transitions, shared-layout folder indicator
- **Auth.js (NextAuth v5) + Google OAuth** — allowlist enforced everywhere
- **Resend** for outbound mail
- **Cloudflare Email Routing + Email Worker** for inbound mail
- **Supabase** (Postgres + private Storage) or a seeded in-memory demo
- **Sena AI** — Google Gemini free tier (summaries, reply drafts, NL search, tagging, spam/phishing, translation)

---

## Features

| Area | What you get |
| --- | --- |
| Mailboxes | `help@`, `info@`, `hello@`, `noreply@senaf.me` — defined only in `config/mailboxes.ts` |
| Folders | Inbox (per-address filters + unread counts), Starred, Sent, Drafts, Spam, Trash |
| Reading | Threaded conversation view, sanitised HTML, remote images blocked, attachment downloads |
| Writing | From selector, Cc/Bcc, signatures, autosaved drafts, send-delay undo, external-domain confirmation |
| noreply close | One click turns any reply into a `noreply@` message, preserving To and `Re:` subject, with an editable Japanese footer |
| Spam | Explainable score (auth failures, keywords, suspicious TLDs), allow/block lists, "not spam" / "report spam" |
| Routing | Plus-tags (`info+amazon@`), catch-all (reject / aggregate / spam), ordered filter rules |
| Lifecycle | 72 h noreply retention (configurable), per-folder retention, manual preview/execute, cron |
| Settings | Per-mailbox name/mode/signature/autoreply + cooldown, spam weights, UI density, page size, shortcuts |
| Sena AI | Right-side panel + a multi-task AI workspace (`/ai`): parallel tabs for summaries, reply drafts, approval-gated sending, natural-language search, auto tagging/priority, spam & phishing verdicts, translation, PDF/text attachment summaries, style learning |
| Data | JSON export and EML-in-ZIP export (max 5,000 messages), audit log for logins/sends/settings/cleanup |
| Demo | `DEMO_MODE=true` on a local dev server runs the UI on seeded in-memory data; never used in production |

Everything is monochrome: white background, `#FAFAFA` hover, `#F4F4F5` selected,
`#E4E4E7` borders. No shadows, gradients, colours, blur or dark mode.

---

## Architecture

```
                    ┌──────────────────────────────┐
   Google OAuth ───▶│  Auth.js allowlist gate      │
                    └──────────────┬───────────────┘
                                   │ session + allowlist re-check
                                   ▼
  Browser ──────────▶  Next.js App Router (Vercel)
                         │        │            │
             ┌───────────┘        │            └────────────┐
             ▼                    ▼                         ▼
      Supabase Postgres     Resend API              Supabase Storage
      emails / settings     outbound mail           attachments (private)
      audit / filters
             ▲
             │ signed HMAC POST
  Cloudflare Email Worker ◀── Email Routing ◀── sender
```

- Every repository call sits behind `lib/db/repository.ts`, so the demo and
  Supabase adapters share the same business logic.
- Every API route re-validates the session **and** the allowlisted email. The
  middleware is convenience, not the security boundary.
- Mutation endpoints also reject cross-origin requests (`lib/auth/guard.ts`).

---

## Quick start (demo — no keys required)

```bash
npm install
```

Create `.env.local`:

```ini
DEMO_MODE=true
AUTH_DEV_BYPASS=true
AUTH_SECRET=local-dev-secret-change-me
```

```bash
npm run dev
# http://localhost:3000  → redirects to /mail/inbox
```

`AUTH_DEV_BYPASS` and `DEMO_MODE` are ignored when `NODE_ENV=production`.
A production build always requires Supabase; if the credentials are missing the
app shows a white setup screen instead of any demo mail.

Demo seed data includes inbox/drafts/sent/spam/trash messages, a starred thread,
one attachment, two filter rules, audit entries and one expired noreply message
so the cleanup preview has something to show.

---

## Production setup

The full walkthrough is in **[docs/SETUP.md](docs/SETUP.md)**. Short version:

1. **Supabase** — create a project, run [`supabase/migration.sql`](supabase/migration.sql),
   copy `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.
2. **Google OAuth** — create a Web OAuth client, add
   `https://mail.senaf.me/api/auth/callback/google` as a redirect URI, set
   `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`, and keep
   `ALLOWED_GOOGLE_EMAILS=s.funakoshi2012@gmail.com`.
3. **Resend** — verify `senaf.me` (SPF + DKIM + DMARC), create an API key,
   set `RESEND_API_KEY`.
4. **Cloudflare Email Routing** — enable routing for `senaf.me`, route the four
   addresses (or catch-all) to the Email Worker.
5. **Email Worker** — `cd worker/email-router && npm install && npx wrangler secret put INBOUND_WEBHOOK_SECRET && npx wrangler deploy`.
6. **Vercel** — import the repo, add all env vars, set `CRON_SECRET`, deploy to
   `mail.senaf.me`.
7. **Verify** — `GET /api/health`, sign in, send a test, send mail to
   `help@senaf.me`, check Spam/Settings/audit.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `AUTH_SECRET` | yes | JWT signing secret (`openssl rand -base64 32`) |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | yes | Google OAuth client |
| `ALLOWED_GOOGLE_EMAILS` | recommended | Authoritative allowlist; falls back to `s.funakoshi2012@gmail.com` only |
| `RESEND_API_KEY` | yes (prod) | Outbound mail |
| `INBOUND_WEBHOOK_SECRET` | yes | HMAC/shared secret between Worker and app |
| `CRON_SECRET` | yes | Bearer token for cleanup endpoint |
| `SUPABASE_URL` | yes (prod) | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes (prod) | Server-only key |
| `SUPABASE_ATTACHMENTS_BUCKET` | no | Defaults to `mail-attachments` |
| `DEMO_MODE` | local only | `true` enables seeded in-memory data on a dev server; ignored in production |
| `AUTH_DEV_BYPASS` | local only | Skips OAuth in development; ignored in production |

See [`.env.example`](.env.example).

---

## Mail behaviour

### Folders

| Folder | Source | Notes |
| --- | --- | --- |
| Inbox | `folder = inbox` | Address tabs + unread badge per mailbox |
| Starred | `is_starred = true` | Excludes trash |
| Sent | `folder = sent` | Shows the recipient and `from <mailbox>` |
| Drafts | `folder = drafts` | Autosave 1.6 s after edits; manual save button |
| Spam | `folder = spam` | Score and reasons; "not spam" moves to inbox |
| Trash | `folder = trash` | Restore, permanent delete, `deleteAfter` shown |

### noreply close flow

From any message: **返信不要としてクローズ**.

- From becomes `noreply@senaf.me` (locked).
- To stays the original sender; subject is `Re: …`.
- The footer
  `※このメールアドレスは送信専用のため、返信いただいてもお答えできません。`
  is appended (editable in Settings → 操作・送信).
- A `送信専用` label appears in the composer.

Inbound mail to `noreply@` (someone replying anyway) follows
Settings → アドレス → noreply 宛ての受信: `trash` / `autoreply` / `keep`.

### Retention

Defaults:

| Group | Retention | Action |
| --- | --- | --- |
| noreply | 72 hours | trash (configurable) |
| Inbox | unlimited | — |
| Sent | unlimited | — |
| Spam | 90 days | permanent delete |
| Trash | 30 days | permanent delete |

Runs via `GET /api/cron/cleanup-noreply` with `Authorization: Bearer $CRON_SECRET`
(Vercel Cron), or manually from Settings → データ保持 (preview + execute).

---

## API

All routes require an authenticated, allowlisted session unless noted.

| Method | Route | Purpose |
| --- | --- | --- |
| `*` | `/api/auth/[...nextauth]` | Auth.js handlers |
| `POST` | `/api/webhooks/inbound-email` | Signed inbound mail (public, HMAC) |
| `POST` | `/api/send` | Send or noreply-close |
| `GET`/`POST` | `/api/drafts` | List / upsert drafts |
| `GET` | `/api/emails/[id]` | Read message (+ `?thread=1`) |
| `PATCH` | `/api/emails/[id]` | read/unread, star, trash, restore, delete, to-inbox, report-spam |
| `GET` | `/api/attachments/[emailId]/[attachmentId]` | Guarded download (`nosniff`, attachment disposition) |
| `GET`/`PUT` | `/api/settings` | Load / save one settings section |
| `GET`/`POST` | `/api/settings/filters` | List / create filter rules |
| `PATCH`/`DELETE` | `/api/settings/filters/[id]` | Update / delete a rule |
| `GET` | `/api/audit` | Audit log (`?limit=&type=`) |
| `POST` | `/api/export` | JSON or EML ZIP export |
| `GET`/`POST` | `/api/cron/cleanup-noreply` | Preview / execute cleanup |
| `GET` | `/api/health` | Public liveness probe |

---

## Project structure

```
app/
  (app)/mail/[folder]/     mail workspace (server shell + client list/detail)
  (app)/settings/          tabbed settings
  api/                     route handlers
  login/ denied/           white auth screens
components/
  compose/                 composer + state provider
  mail/                    list, detail, workspace
  settings/                sections + primitives
  shell/                   sidebar, topbar, toasts, providers
config/mailboxes.ts        ← the only place mailboxes are defined
lib/
  auth/                    allowlist, NextAuth config, API guard
  db/                      Repository interface + Supabase/demo adapters
  mail/                    inbound, send, spam, filters, routing, cleanup, sanitize
  settings/                defaults, zod schemas, load/save
supabase/migration.sql     database + bucket
worker/email-router/       Cloudflare Email Worker
docs/SETUP.md              step-by-step deployment
```

---

## Scripts

```bash
npm run dev        # development server
npm run build      # production build
npm run start      # run the build
npm run typecheck  # tsc --noEmit
```

Worker:

```bash
cd worker/email-router
npm run typecheck
npm run deploy
```

---

## Security model

- Google identity is verified by Auth.js; `signIn` rejects unverified or
  non-allowlisted accounts.
- Middleware redirects/401s early, but **every** handler and server page calls
  `getAuthorizedUser()` / `requireApiUser()` again.
- Inbound webhooks require a valid HMAC or shared token and a timestamp within
  ±5 minutes; invalid attempts are audited.
- HTML is sanitised with `sanitize-html`; remote images are replaced with a
  notice. Downloads force `Content-Disposition: attachment` and `nosniff`.
- Service-role Supabase access never reaches the browser. RLS is enabled with no
  public policies.
- Exports and cleanup are rate-limited and audited.

---

## License

Private project for `senaf.me`. No license granted.
