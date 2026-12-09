# Sena Mail — inbound Email Worker

A Cloudflare Email Worker that receives mail for `senaf.me` via Email
Routing, parses MIME, and forwards it to Sena Mail's signed webhook.

## How it works

```
sender ──▶ Cloudflare Email Routing ──▶ this Worker ──POST (HMAC)──▶ /api/webhooks/inbound-email
```

- `postal-mime` parses the raw message.
- Envelope (`message.from` / `message.to`), headers, `Authentication-Results`
  (SPF/DKIM/DMARC) and attachments are collected.
- Attachments above the configured limits are forwarded as metadata only
  (`truncated: true`) instead of being silently dropped.
- The JSON body is signed with HMAC-SHA256 over `${timestamp}.${body}`.

## Setup

```bash
cd worker/email-router
npm install

# Point at your deployment (or use the default in wrangler.toml)
# SENA_INBOUND_URL = "https://mail.senaf.me/api/webhooks/inbound-email"

npx wrangler secret put INBOUND_WEBHOOK_SECRET   # same value as the Next.js app
npx wrangler deploy
```

Then in **Cloudflare dashboard → Email → Email Routing → Routes**:

1. Enable Email Routing for `senaf.me`.
2. Add the MX/SPF records Cloudflare suggests (do not add a second SPF record —
   merge `include:` entries into the existing one).
3. Set **Catch-all** (or per-address routes) to **Send to a Worker** and pick
   `sena-mail-inbound`.
4. Keep the route for every mailbox you configured in
   `config/mailboxes.ts` (`help`, `info`, `hello`, `noreply`).

> Email Routing only accepts mail for addresses/routes that exist. If you use
> catch-all to the Worker, the app applies its own catch-all policy from
> Settings → ルーティング.

## Local development

```bash
npx wrangler dev
```

`wrangler dev` exposes a local endpoint where you can POST a raw `.eml`.
For a full round-trip, run the Next.js app with `DEMO_MODE=true` and point
`SENA_INBOUND_URL` at `http://localhost:3000/api/webhooks/inbound-email`.

## Limits (wrangler.toml)

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAX_MESSAGE_BYTES` | 25 MB | Larger messages are rejected. |
| `ATTACHMENT_LIMIT_BYTES` | 10 MB | Single attachment forwarded as metadata above this. |
| `MAX_TOTAL_ATTACHMENT_BYTES` | 20 MB | Total forwarded attachment payload. |

## Failure handling

- Transient HTTP 5xx / 429 responses are retried 3 times.
- Permanent 4xx responses are not retried.
- A final failure throws so it appears in Workers logs and Email Routing
  analytics. Consider adding an alert (Workers → Observability) or an R2
  dead-letter copy if you need guaranteed delivery.
