# Sena Mail — setup guide

End-to-end setup for a production deployment of `sena.me` on free tiers. Every
step is independent; the app boots in demo mode without any of them.

Estimated time: 45–60 minutes.

---

## 0. Prerequisites

- Node.js 20+ and npm
- Accounts: GitHub, Vercel, Supabase, Resend, Cloudflare, Google
- The domain `senaf.me` managed by Cloudflare DNS
- Ability to edit DNS records (MX, TXT, CNAME)

---

## 1. Local demo (optional first look)

```bash
npm install
```

`.env.local`:

```ini
DEMO_MODE=true
AUTH_DEV_BYPASS=true
AUTH_SECRET=local-dev-secret-change-me
```

```bash
npm run dev
```

Open <http://localhost:3000>. You are signed in as the allowlisted owner and see
seeded mail. No Google/Resend/Supabase keys are involved.

> `AUTH_DEV_BYPASS` is ignored when `NODE_ENV=production`. Never enable it on
> Vercel.

---

## 2. Supabase (database + attachments)

1. Create a project at <https://supabase.com> (free tier).
2. Open **SQL Editor** and run the entire [`supabase/migration.sql`](../supabase/migration.sql).
   This creates `emails`, `filter_rules`, `audit_logs`, `app_settings`,
   `autoreply_log`, `webhook_events`, indexes, RLS, `service_role` grants and
   the private `mail-attachments` bucket.
   For an older database created before the grants were added, run
   [`supabase/fix-permissions.sql`](../supabase/fix-permissions.sql) once.
3. Go to **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role** key → `SUPABASE_SERVICE_ROLE_KEY` (server-only — never
     expose it with `NEXT_PUBLIC_`)
4. Confirm **Storage → mail-attachments** exists and is private.

The app runs with RLS enabled and no public policies; the service role bypasses
RLS on the server only.

### AI assistant (optional, free tier)

1. Get a free API key at <https://aistudio.google.com/apikey>.
2. In **SQL Editor**, run [`supabase/ai.sql`](../supabase/ai.sql). It creates the
   `email_ai` cache table used for summaries, tags and spam verdicts. Without it
   the app still works, but analyses are not cached.
3. Add `GEMINI_API_KEY` to Vercel (and `.env.local` for local testing).
4. Open **Settings → Sena AI** and confirm the status shows `connected`.

The assistant uses `gemini-2.5-flash` for interactive work and
`gemini-3.5-flash-lite` for background classification. The app enforces daily
request caps (defaults: 150 interactive / 200 background) and automatically
pauses when the free quota is exhausted.

Sending is approval-gated: the model can prepare a complete message, but it is
only delivered after you approve the card in the AI panel. The same applies to
trash, spam reports, permanent deletion and filter creation. The model can also
ask multiple-choice questions (`askQuestion`) when a recipient, sender or tone is
unclear.

The **AI** item in the sidebar opens `/ai`, a multi-task workspace. Each tab is an
independent chat with its own context; tabs keep streaming when you switch away.
Tasks and their last 40 messages are kept in `localStorage` on the device.

### Optional: verify tables

```sql
select table_name from information_schema.tables
where table_schema = 'public'
order by table_name;
```

---

## 3. Google OAuth

1. <https://console.cloud.google.com> → create/select a project.
2. **APIs & Services → OAuth consent screen** → External → fill in the app name
   and support email. Add `s.funakoshi2012@gmail.com` as a test user while the
   app is in testing mode.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - Authorized JavaScript origins:
     - `http://localhost:3000`
     - `https://mail.senaf.me`
   - Authorized redirect URIs:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://mail.senaf.me/api/auth/callback/google`
4. Copy **Client ID** → `AUTH_GOOGLE_ID`, **Client secret** → `AUTH_GOOGLE_SECRET`.

Set the allowlist explicitly (recommended):

```ini
ALLOWED_GOOGLE_EMAILS=s.funakoshi2012@gmail.com
```

If it is missing or blank, the app falls back to exactly that address — it never
opens access.

### Access denied screen

Signing in with any other Google account is rejected in the `signIn` callback
and lands on `/denied` (white, no data). Attempts are audited as `auth.denied`.

---

## 4. Resend (outbound)

1. Create an account at <https://resend.com>.
2. **Domains → Add domain** → `senaf.me`.
3. Add the records Resend shows in Cloudflare DNS:

   | Type | Name | Value |
   | --- | --- | --- |
   | TXT | `resend._domainkey` | DKIM public key (from Resend) |
   | MX | `send` | `feedback-smtp.<region>.amazonses.com` (priority 10) |
   | TXT | `send` | `v=spf1 include:amazonses.com ~all` |

   If `senaf.me` already has an SPF record, **merge** the include instead of
   creating a second TXT record:

   ```txt
   v=spf1 include:_spf.mx.cloudflare.net include:amazonses.com ~all
   ```

4. Wait for Resend to show **Verified**.
5. **API Keys → Create** → copy to `RESEND_API_KEY`.

### DMARC (recommended)

Add a TXT record at `_dmarc`:

```txt
v=DMARC1; p=quarantine; rua=mailto:info@senaf.me; adkim=s; aspf=s; pct=100
```

Start with `p=none` if you want reports before enforcement. Since all legitimate
mail is sent through Resend (DKIM) or Cloudflare (inbound only), `p=quarantine`
is usually safe.

The app sends `From: "Display Name" <help@senaf.me>` dynamically and keeps
`Reply-To` configurable per mailbox.

---

## 5. Cloudflare Email Routing (inbound)

1. Cloudflare dashboard → select `senaf.me` → **Email → Email Routing**.
2. Click **Enable Email Routing**. Cloudflare adds the MX records automatically:

   ```txt
   MX  senaf.me  route1.mx.cloudflare.net  (priority 21)
   MX  senaf.me  route2.mx.cloudflare.net  (priority 48)
   MX  senaf.me  route3.mx.cloudflare.net  (priority 86)
   ```

   Remove any conflicting MX records from another provider.

3. Cloudflare also adds a TXT SPF record. Keep a single SPF record; merge includes
   as shown in step 4.

Do **not** create normal forwarding destinations for these addresses — the
Worker needs the raw message.

---

## 6. Cloudflare Email Worker

```bash
cd worker/email-router
npm install
npx wrangler login
```

`wrangler.toml` already points at:

```toml
SENA_INBOUND_URL = "https://mail.senaf.me/api/webhooks/inbound-email"
```

If you deploy the app elsewhere, edit that value.

Generate a secret and store it in **both** places (same value):

```bash
openssl rand -hex 32
npx wrangler secret put INBOUND_WEBHOOK_SECRET
```

In Vercel, add the same value as `INBOUND_WEBHOOK_SECRET`.

Deploy:

```bash
npx wrangler deploy
```

Then in **Email Routing → Routes**:

- Add a route for each configured address (`help`, `info`, `hello`, `noreply`)
  → action **Send to a Worker** → `sena-mail-inbound`.
- Or set **Catch-all** → **Send to a Worker** → `sena-mail-inbound`. The app then
  applies the catch-all policy from Settings → ルーティング.

### How the Worker signs requests

```
x-sena-timestamp: 1750000000
x-sena-signature: sha256=<hex HMAC-SHA256 of `${timestamp}.${body}`>
```

The app accepts a matching `x-sena-token` shared secret as an alternative and
rejects timestamps older than 5 minutes. Invalid attempts are audited as
`webhook.invalid`.

### Sizes

Defaults in `wrangler.toml`:

- message > 25 MB → rejected at the edge
- attachment > 10 MB → forwarded as metadata (`truncated: true`)
- total attachments > 20 MB → remaining attachments become metadata only

---

## 7. Vercel (app)

1. Push this repository to GitHub (the project is not a git repo yet):

   ```bash
   git init
   git add .
   git commit -m "Sena Mail"
   git remote add origin <your-repo-url>
   git push -u origin main
   ```

2. <https://vercel.com/new> → import the repo. Framework is auto-detected.
3. **Settings → Environment Variables** — add every production value:

   ```ini
   AUTH_SECRET=<openssl rand -base64 32>
   AUTH_GOOGLE_ID=...
   AUTH_GOOGLE_SECRET=...
   ALLOWED_GOOGLE_EMAILS=s.funakoshi2012@gmail.com

   RESEND_API_KEY=re_...
   INBOUND_WEBHOOK_SECRET=<same as Worker>
   CRON_SECRET=<openssl rand -hex 32>

   SUPABASE_URL=https://<project>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=...
   SUPABASE_ATTACHMENTS_BUCKET=mail-attachments

   # Optional AI assistant (free Gemini tier)
   GEMINI_API_KEY=...

   DEMO_MODE=false
   # Do NOT set AUTH_DEV_BYPASS in production.
   # DEMO_MODE is ignored in production regardless of its value.
   ```

4. Add the domain `mail.senaf.me` in **Settings → Domains** and create the CNAME
   Vercel asks for in Cloudflare DNS (set it to **DNS only**, grey cloud, so
   Vercel can issue TLS).
5. `vercel.json` の `regions` で関数を **東京 (`hnd1`)** に固定しています。
   Supabase が `ap-northeast-1` にあるため、DB 往復は約 10ms になります。
   Hobby プランは 1 リージョンのみ選択可能です。**`nrt1` は Vercel の
   リージョンコードではない**ため、指定するとデプロイが設定検証で即失敗
   します（Vercel の東京は `hnd1`）。Supabase を別リージョンに置く場合は
   同じ値ではなく、そのリージョンに合わせてください。
   ダッシュボードの Function Region を変更する場合も、必ず 1 つだけ選択して
   ください（2つ以上だと Hobby ではデプロイが拒否されます）。
6. Deploy.

### Cron

[`vercel.json`](../vercel.json) schedules:

```json
{ "path": "/api/cron/cleanup-noreply", "schedule": "0 18 * * *" }
```

That is 03:00 JST. Vercel Cron sends `Authorization: Bearer $CRON_SECRET`
automatically when the env var exists. On the Hobby plan a job may run at most
once per day; for hourly cleanup, point an external scheduler
(e.g. cron-job.org) at the same URL with the same bearer token.

Manual runs:

```bash
# Preview (authenticated session or cron secret)
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://mail.senaf.me/api/cron/cleanup-noreply?preview=1"

# Execute
curl -X POST -H "Authorization: Bearer $CRON_SECRET" \
  "https://mail.senaf.me/api/cron/cleanup-noreply"
```

---

## 8. Verification checklist

- [ ] `GET /api/health` returns `{ ok: true, mode: "supabase" }`
- [ ] Google sign-in works for the owner; another account lands on `/denied`
- [ ] Sidebar shows unread counts and all four addresses
- [ ] **Compose** sends mail via Resend; the message appears in **Sent**
- [ ] The sent message shows `from <mailbox>` in the Sent list
- [ ] Mail sent to `help@senaf.me` appears in Inbox within a few seconds
- [ ] Worker logs show `delivered`; invalid signature returns 401
- [ ] HTML mail renders without remote images loading
- [ ] Attachment download works and returns `Content-Disposition: attachment`
- [ ] **noreply で送信** preserves To and `Re:`, and appends the footer
- [ ] Draft autosaves, manual save works, reopening a draft restores it
- [ ] Spam score/reasons show; "迷惑メールではない" moves to Inbox
- [ ] Trash restore / permanent delete work
- [ ] Settings save and persist after reload
- [ ] Filter rules reorder by priority and apply on inbound
- [ ] Export downloads JSON and EML ZIP; audit log shows `export.run`
- [ ] Cleanup preview shows counts; execute moves/deletes as configured
- [ ] Audit log records logins, sends, settings changes and cleanup
- [ ] **AI** button in the topbar opens the assistant; it can search, summarise,
      translate, tag and create a reply draft
- [ ] Settings → Sena AI shows `connected`; the daily counters increase
- [ ] New inbound mail gets an AI summary within a few seconds (background)
- [ ] AI can send mail only after the approval card is approved; denying leaves it unsent

---

## 9. Troubleshooting

### "データベースが未設定です" screen

`SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing in the production
environment. Set both in Vercel and redeploy. `DEMO_MODE=true` is intentionally
ignored in production builds, so demo data can never appear on the live site.

### "DEMO" badge in the sidebar (local only)

Expected while running `npm run dev` with `DEMO_MODE=true`. The badge never
appears in a production build.

### `MissingSecret` in Vercel logs

Vercel の本番環境に `AUTH_SECRET` がありません（または空文字）。

1. `openssl rand -base64 32` で値を生成する。
2. Vercel → Project → **Settings → Environment Variables** で
   `AUTH_SECRET` を **Production** に追加する。
   Development にだけ追加しても本番には効きません。
3. 同じ画面で `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` /
   `ALLOWED_GOOGLE_EMAILS` も Production に入っていることを確認する。
4. **Deployments → 最新 → Redeploy**。環境変数の変更は既存デプロイへ
   自動反映されません。

設定が不足している場合、ログイン画面は `認証が未設定です` を表示し、
`/api/health` は `authConfigured: false` を返します（500 エラーの連発を防ぎます）。

### `Application error` after login / `permission denied for table emails`

`service_role` にテーブル権限がありません（RLS のバイパスだけでは足りません）。
Supabase → **SQL Editor** で [`supabase/fix-permissions.sql`](../supabase/fix-permissions.sql)
を実行するか、次を実行してください。

```sql
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
```

同じファイルにはサイドバー集計用の `sena_mail_counts()` 関数も含まれます。
ページ移動のたびに 10 本のクエリを投げていた箇所が 1 本になります。
再デプロイは不要です。ページを再読み込みしてください。

### Sign-in loops or `Configuration` error

- Redirect URI must match exactly, including scheme and `/api/auth/callback/google`.
- `AUTH_SECRET` must be set in production.
- `trustHost` is enabled; make sure the custom domain is attached.

### Inbound mail is accepted but nothing appears

1. Worker logs (`wrangler tail` or Cloudflare → Workers → Logs) — look for
   `delivery failed` and the HTTP status.
2. `INBOUND_WEBHOOK_SECRET` must be identical in the Worker secret and Vercel.
3. Check `/api/audit?type=webhook.invalid` for `bad_signature` / `stale_timestamp`.
4. Ensure the sender address resolves to one of the configured mailboxes or a
   catch-all policy that accepts it.
5. Spam scoring may have filed it under **迷惑メール**.

### Outbound mail lands in spam

- Confirm Resend domain is **Verified** (DKIM + SPF).
- Publish a DMARC record.
- Keep `From` on `@senaf.me`; the app already does this.
- Avoid sending bulk mail; this is a personal/support mailbox.

### Attachments fail to upload

- The `mail-attachments` bucket must exist and be private.
- The service role key must have Storage permissions.
- Attachments over the Worker limit arrive as metadata only (`truncated: true`).

### Vercel Cron returns 401

`CRON_SECRET` must be set in Vercel and the request must send
`Authorization: Bearer <value>`. Vercel injects this automatically for its own
cron; manual calls need the header.

### `AUTH_DEV_BYPASS` does nothing

It is intentionally disabled when `NODE_ENV=production`. Use real Google OAuth.

---

### AI says "未設定" / AI panel is empty

`GEMINI_API_KEY` is missing in the production environment, or the deployment was
not redeployed after adding it. Set it in **Settings → Environment Variables**
for **Production**, then redeploy. Check `GET /api/ai/status` while signed in:
`configured: true` means the key is visible to the server.

If `supabase/ai.sql` has not been run, the assistant still answers, but insights
are not cached and the inline summary block stays empty until you press **要約**
again. Run the SQL once.

### AI quota exceeded

The free Gemini tier has per-minute and per-day limits. The app stops calling the
provider for 30 minutes after a quota error and shows a Japanese notice. You can
lower the daily caps in **Settings → Sena AI**, wait for the Pacific-time reset,
or add billing to the Google project.

### Inbound mail bounces with `550 5.1.1 Address does not exist`

Cloudflare Email Routing has no active route for that recipient, so the mail is
rejected before it reaches the Worker. This is **not** an app error.

1. Cloudflare dashboard → `senaf.me` → **Email → Email Routing → Routes**.
2. Either add a route for every address in `config/mailboxes.ts`, or enable
   **Catch-all** → **Send to a Worker** → `sena-mail-inbound`.
3. Make sure the route is **Enabled** (a disabled catch-all still returns
   `550 5.1.1`).
4. If you use plus tags (`help+amazon@senaf.me`), enable
   **Email Routing → Settings → Subaddressing**.
5. Confirm `senaf.me` MX points to `route1.mx.cloudflare.net`,
   `route2.mx.cloudflare.net`, and `route3.mx.cloudflare.net`.

### Inbound mail is accepted but the webhook returns 500

Check the Worker logs (`npx wrangler tail sena-mail-inbound`) and the Vercel
function logs. A `500` with `require() of ES Module ... htmlparser2` means the
`sanitize-html` dependency is too new for the Vercel Node runtime; this repo pins
`sanitize-html@2.17.5` (CommonJS `htmlparser2`) for that reason.

## 10. Free-tier notes

- **Vercel Hobby**: 1 cron/day; serverless function duration is capped — exports
  are limited to 5,000 messages and 60 s.
- **Supabase Free**: 500 MB database + 1 GB storage. Retention settings and
  attachment limits keep this bounded.
- **Resend Free**: 3,000 emails/month, 100/day — plenty for a personal domain.
- **Cloudflare Email Routing**: free inbound routing; Workers Free includes
  100,000 requests/day.
- **Google Gemini Free**: interactive and background models on the free tier.
  Daily caps in **Settings → Sena AI** keep usage inside the free allowance;
  no billing account is required.

No paid add-ons are required.
