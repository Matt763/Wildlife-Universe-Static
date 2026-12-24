# Reactions and comments (Cloudflare Worker + D1)

Under every article the site shows four reactions (Like, Amazed, Sad, Angry) and a comment area (replies, likes on comments, edit and delete by the author).
The Worker stores them in a Cloudflare D1 database. It is free at this site's size (Workers Free: 100,000 requests a day; D1 Free: 5 GB, 5 million row reads a day).
It is the same design as the owner's other site (Mayobe Bros), without e-mail addresses, reply e-mails and the visit counter.

**Until the Worker is deployed and its address is in `content/site.json` (`engage.endpoint`), the two sections stay hidden and nothing is broken.**

## What it does

- A comment that passes the automatic screen (`src/moderation.js`: English + Swahili abusive words, scam lines, phone numbers, shouting, names that look like the team) is published at once.
  A flagged one is held ("pending") and only its writer sees it, in their own browser, until you approve it. Nothing is ever deleted by the screen.
  Links and e-mail addresses are refused outright. Wildlife words the lists would flag (cock-of-the-rock, great tits, jackass) are removed in `wordlists/exclude.json`.
- No e-mail addresses, no accounts. A visitor is a random id kept in their browser. A comment gets a secret that only its author's browser keeps (the Worker stores its SHA-256).
- Edit for 30 minutes after posting, until someone replies (`EDIT_WINDOW_MINUTES` to change). Delete any time: a comment with replies stays as "This comment was deleted." and loses name, text and codes.
- Limits per visitor network (a salted hash that changes every day; raw addresses are never stored): 5 comments an hour, 60 reactions and 120 comment likes per 10 minutes. A daily cron deletes the expired counters.
- Only articles listed in the site's own `/data/slugs.json` (written by `node build.mjs`) can get comments or reactions.
- Optional: if the secret `RESEND_API_KEY` is set (together with `OWNER_EMAIL` and `MAIL_FROM` in `wrangler.jsonc`), you get a plain-text e-mail when a comment is held (at most 20 a day).

## Deploy (once; needs the owner's Cloudflare login)

```bash
cd engage-worker
npx wrangler d1 create wildlife-engage                      # prints a database_id: paste it into wrangler.jsonc
npx wrangler d1 migrations apply wildlife-engage --remote
openssl rand -base64 48 | npx wrangler secret put HASH_SALT
openssl rand -base64 36 | tee ../.admin-token | npx wrangler secret put ADMIN_TOKEN   # .admin-token is git-ignored: it is your moderation key
npx wrangler secret put RESEND_API_KEY                      # optional: only for the "comment held" e-mail
npx wrangler deploy                                         # prints https://wildlife-engage.<account>.workers.dev (the site uses api-engage.wildlifeuniverse.org)
```

Then make sure `engage.endpoint` in `content/site.json` is that address, run `node build.mjs`, and push.
`ALLOWED_ORIGINS` in `wrangler.jsonc` must list every address the site is served from (www, bare domain, the github.io preview).

## Moderating

```bash
node tools/comments.mjs list                    # comments waiting for review, with the reason
node tools/comments.mjs approve 3 4             # publish
node tools/comments.mjs spam 5                  # hide (replies too)
node tools/comments.mjs delete 6                # remove for good
node tools/comments.mjs reply 1 "Thank you!"    # a reply from the team, with a Team badge
```

The Mayobe Bros Admin app does the same from its Comments screen. Its CMS Worker calls this Worker with the same `ADMIN_TOKEN`:
`GET /v1/admin/comments/feed?since=<id>` (what is new, as an excerpt with no name) and `GET /v1/admin/comments/inbox?view=pending|needs_reply|all` (the list; "needs reply" is a published question with no Team reply), then `POST /v1/admin/comments/:id` and `POST /v1/admin/reply` as above. The shapes are at the top of `src/comment-feed.js`. No migration is needed for them.
The app's reactions figures come from `GET /v1/admin/post-stats?limit=<1..200>` (default 100): `{ "totals": { "comments", "like", "amazed", "sad", "angry" }, "posts": [{ "slug", "comments", "like", "amazed", "sad", "angry" }] }`. `totals` are the sums of every article; `posts` are the articles with at least one reaction or comment, most reactions first, then most comments, then by slug. Any other `limit` answers 400. It sends counters only, nothing about readers, and needs no migration.
Admin calls are limited per caller and ten minutes: 20 wrong tokens, after which even the right token waits for the next ten minutes, and 600 calls with the right token.
When a comment is held, the e-mail to you now starts with "Open the admin app and choose Comments to approve, hide or delete it."

`"AUTO_APPROVE": "false"` in `wrangler.jsonc` (then `npx wrangler deploy`) holds every comment, for example during a spam wave.
Fix a false alarm by adding the word to `wordlists/exclude.json`, a miss to `wordlists/extra.json`, then `node engage-worker/build-wordlist.mjs` and deploy.

## Tests and local trial

```bash
node --no-warnings --test engage-worker/test/*.test.mjs          # runs the real Worker against a SQLite copy of D1 (52 tests)
node engage-worker/dev/server.mjs 8789                           # the Worker on this computer with a pretend database (and a pretend Resend)
```

## Readers on the site now (added 2026-12-24)

For the admin app: how many people are reading, on which pages, and how many real readers each finished day had (`src/presence.js`).

- A page reports itself (`POST /v1/here`, its path only) after a person has touched, clicked, typed or scrolled on it for at least 5 seconds, and about every 4 minutes while they stay (`src/js/site.js`). Loading a page alone reports nothing, so most programs are never counted. Named crawlers, verified bots and server-rental networks are answered and ignored.
- No address is stored: a hash of network, browser, `HASH_SALT` and the day. Rows go after the day ends; only the number per day is kept (400 days).
- The team's own browsers: open any page with `#stats-off` at the end of its address (`#stats-on` counts it again).
- To put it live, in this order: `npx wrangler d1 migrations apply wildlife-engage --remote` (adds `migrations/0003_presence.sql`), deploy this Worker, then deploy the site so pages carry the new script and the privacy text.
- Free plan of D1: 100,000 written rows a day; one reader costs one row write per report.

## Known limits

- The Swahili word list is from published sources and a model's knowledge, not from a native-speaker review. Ask a Swahili speaker to check it when you can.
- A name with letters outside the Latin alphabet (Cyrillic, Arabic, CJK) is held for review, because look-alike letters are a way to pass for the team.
- Not tried on Cloudflare itself yet: the tests prove the logic on a local SQLite copy of D1. After the first deploy, post one comment, edit it, hide it with `tools/comments.mjs spam`, and check the count.
- Reaction counts are not shown on the article cards of the category pages (the Worker has `GET /v1/stats?slugs=` ready for that).

## Very busy articles

An article can hold far more comments than a page should draw, so the listing is built to stay the same speed at any size:

- `GET /v1/posts/:slug?rl=3` sends 20 conversations with at most 3 replies each, plus `replyCount`. The next page is asked for with `?before=<cursor>`, which names the last conversation shown, so page 5,000 costs the same as page 1 and a comment posted meanwhile cannot repeat or hide one. `?offset=N` still works for pages already open in a browser.
- `GET /v1/comments/:id/replies?after=<cursor>` sends the rest of one conversation, 20 replies at a time.
- `migrations/0002_busy_articles.sql` adds the two indexes these listings walk. Apply it before deploying this version: `npx wrangler d1 migrations apply wildlife-engage --remote`.
- The page side is in `src/js/engage.js`: it adds only the new conversations when "Show more comments" is pressed, folds replies, shortens large numbers, and still works with a Worker that sends whole conversations.

Tried locally with 128,406 comments in the SQLite copy (100,500 conversations, one with 640 replies): no answer was larger than 5 KB, and the deepest page took the same time as the first. Not tried on Cloudflare's D1 itself.
