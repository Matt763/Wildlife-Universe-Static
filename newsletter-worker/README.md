# Wildlife Universe newsletter

The site is static, so the list lives in one small Cloudflare Worker (free plan) with a D1 database. Emails are sent through Resend.

**What readers get**
1. They type an address in "Stay in touch" on the home page. A confirmation email arrives (double opt-in); nothing else is sent until they press its link.
2. A welcome email follows. Every email carries an Unsubscribe link and the one-click `List-Unsubscribe` header.
3. Every morning at 07:00 UTC the Worker reads `https://www.wildlifeuniverse.org/rss.xml`. If articles appeared that it has not seen, it sends **one** email listing them (up to 6 with picture and summary, the rest counted). No new article, no email. The first run only records what is already online, so nobody gets the old archive.

Publishing needs no extra step: push the new `docs/` to GitHub as usual and the next morning's run notices the new articles.

## One-time setup
Done on 2026-12-22: D1 database `wildlife-news` created and migrated, Worker deployed at https://wildlife-news.mattmclean763.workers.dev, `TOKEN_SECRET` set. Still open: Resend domain and key (step 1, plus the `RESEND_API_KEY` secret), then `NEWSLETTER_SEND`. `notes/edge-extension-prompt.md` is a ready prompt for a browser agent that does the account-side steps (GitHub Pages, DNS, Resend, search engines).
1. **Resend** (resend.com, free plan: 100 emails a day, 3,000 a month). Add the domain `wildlifeuniverse.org`, add the DNS records Resend shows (SPF and DKIM) at your DNS host, wait for "Verified", then create an API key with *Sending access*.
2. **Cloudflare**, from this folder (`cd newsletter-worker`):
   ```
   npx wrangler login
   npx wrangler d1 create wildlife-news          # copy the database_id into wrangler.jsonc
   npx wrangler d1 migrations apply wildlife-news --remote
   npx wrangler secret put RESEND_API_KEY        # paste the Resend key
   npx wrangler secret put TOKEN_SECRET          # paste a long random string: openssl rand -base64 48
   npx wrangler deploy
   ```
3. Check `API_ORIGIN` in `wrangler.jsonc` equals the address `wrangler deploy` prints, and `endpoint` in `content/site.json` ("newsletter") equals it too. Rebuild the site (`node build.mjs`) and publish.
4. Try it with your own address on the live site: confirm, and open the welcome email.
5. When you are happy, set `NEWSLETTER_SEND` to `"true"` in `wrangler.jsonc` and run `npx wrangler deploy` again. Until then the daily job records new articles but sends nothing.

## The admin app (Subscribers)
The Mayobe Bros Admin app shows and manages the list through its CMS Worker, which calls four routes of this Worker with the secret `ADMIN_TOKEN` (`Authorization: Bearer ...`). They are server to server: no `Origin` is needed and no CORS headers are sent. Until `ADMIN_TOKEN` is set, every one of them answers 401. The shapes are at the top of `src/admin.js`.
- `GET /v1/admin/newsletter/people?view=active|pending|unsubscribed|all&q=&before=&limit=`: the list, newest first, 50 a page (100 at most), with the counts.
- `GET /v1/admin/newsletter/feed?since=<ms>`: how many readers confirmed on the site since the app last looked.
- `POST /v1/admin/newsletter/add`: up to 50 addresses put on the list by hand (`source` is `manual` or `import`). They are active at once, with no confirmation email. With `welcome: true` (5 addresses at most) each gets one "You are subscribed" email that says the team added the address; it has the usual Unsubscribe link and counts toward `DAILY_EMAIL_LIMIT`. A reader who unsubscribed stays out unless the request says `again: true`.
- `POST /v1/admin/newsletter/people/:id` with `{ "action": "unsubscribe" }` (no email is sent) or `{ "action": "remove" }` (the row is erased).

Per caller and ten minutes: 20 wrong tokens, after which even the right token waits for the next ten minutes, and 600 calls with the right token.

To switch it on, from this folder. Apply the migration **before** the deploy: the new code writes the new columns, the public unsubscribe included.
```
npx wrangler d1 migrations apply wildlife-news --remote   # 0002_admin.sql: the columns source and unsubscribed_at
npx wrangler secret put ADMIN_TOKEN                        # 16 or more random characters (openssl rand -base64 36); the CMS Worker is given the same value
npx wrangler deploy
```

## Limits to know
- Resend free: 100 emails a day. `DAILY_EMAIL_LIMIT` (90) keeps a margin; a bigger list is finished over several runs or days. A paid Resend plan lifts it.
- Cloudflare free: plenty (one cron trigger used of five; a batch of 90 emails is one request).
- Privacy: only the address, status, how it came onto the list (`site`, `manual` or `import`) and dates are stored; no IP addresses, no open or click tracking. The privacy page says so (`/legal/privacy/#newsletter`); change both together.

## Test it on your computer (no accounts, no network)
```
node --no-warnings --test newsletter-worker/test/newsletter.test.mjs   # runs the real Worker against a SQLite copy of D1 and a pretend Resend (25 tests)
node newsletter-worker/dev/server.mjs        # the real Worker code, a pretend database, a pretend Resend (default port 8788)
```
`GET /__emails` shows every email "sent", `POST /__cron` runs the daily job (the body may be a replacement rss.xml), `POST /__reset` empties it. The page talks to the live endpoint address, so redirect it in your browser test (see how the end-to-end test did it in the session notes) or temporarily set `endpoint` in `content/site.json` to `http://localhost:8788` and add `http://localhost:4173` to the test server's allowed origins (already set).
