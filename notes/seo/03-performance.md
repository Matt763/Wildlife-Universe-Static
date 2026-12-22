# 03 - Performance and Core Web Vitals audit

Date: 2026-12-22. Site: https://www.wildlifeuniverse.org (Cloudflare Workers static assets, built from `src/` and `build.mjs` into `docs/`).
Auditor rule: only numbers that a tool returned are reported. Anything else is marked NOT MEASURED or ESTIMATE.

## 0. What could and could not be measured

| Item | Status |
|---|---|
| PageSpeed Insights API (keyless) | BLOCKED. Three attempts (about 13:30 EAT, then two more with a 60 s gap) all returned HTTP 429 `RESOURCE_EXHAUSTED`, metric `pagespeedonline.googleapis.com/default`, `quota_limit: defaultPerDayPerProject`, `quota_limit_value: "0"`. The shared keyless project has a quota of 0 per day, so waiting does not help. A free Google Cloud API key, or pagespeed.web.dev in a browser, is needed. Raw error: `/tmp/claude-1000/s/185023916950/scratchpad/psi/home-mobile.json`. |
| Lighthouse scores (performance, SEO, accessibility, best practices) | NOT MEASURED. No PSI, no Lighthouse installed, no installs allowed. |
| CrUX field data (real users) | NOT MEASURED. The CrUX API answered 403 `PERMISSION_DENIED` without a key. No field LCP, INP or CLS exists in this report. |
| Lab data | MEASURED with Chromium 157 (Playwright build) driven by puppeteer-core. This is NOT Lighthouse. Profile "mobile": viewport 412x823, DPR 1.75, Slow-4G shaping (1.6 Mbps down, 750 kbps up, 150 ms RTT) and 4x CPU slowdown, cold browser, service worker bypassed. Profile "desktop": 1350x940, 10 Mbps, 40 ms RTT, no CPU slowdown. Median of 3 runs per page unless stated. The machine reaches the Cloudflare Johannesburg edge (`cf-ray ...-JNB`), TTFB 650-1080 ms. |
| Lab caveat | CDP shapes bandwidth in the browser, so the server's HTTP/3 prioritisation is not exercised. Contention between the hero photo, fonts and lazy images is probably worse in this lab than on a real link. |
| INP | NOT MEASURABLE in lab. A scripted sample of clicks (theme toggle, menu open/close, Escape) is given in section 1 as an indication only. |
| Early Hints | NOT CONFIRMED. `curl -v --http2` on `/` and on the monarch page showed no `103` and no `Link` header. |
| Raw data | `/tmp/claude-1000/s/185023916950/scratchpad/lab/out/*.json` and `.../lab/*.cjs` (measure, srv, cov, bf). The scratchpad can be cleared by a reboot. |

## 1. Lab results (mobile profile, medians of 3)

Cold cache, `Cache-Control` as currently served live. `TBT~` is the sum of (long task - 50 ms) between FCP and load+3 s, an approximation.

| Page | TTFB ms | FCP ms | LCP ms (element) | CLS | TBT~ ms | `load` event | Wire KB / requests | DOM elements |
|---|---|---|---|---|---|---|---|---|
| `/` | 774 | 2204 | 2236 (logo img x2, hero text x1) | 0 / 0.0063 / 0 | 186 | 23.3 s | 1201 / 188 (158 are icons.svg) | 3601 |
| `/animals/` | 710 | 2084 | 4904 (bird cut-out `animals-lion-624.webp`, 3/3 runs) | 0 | 130 | 8.0 s | 788 / 55 (31 icons) | 743 |
| `/insects/lepidoptera/` | 851 | 2184 | 2184 (logo) | 0 | 154 | 5.6 s | 330 / 40 (23 icons) | 277 |
| `/insects/lepidoptera/monarch-butterfly/` | 1076 | 2592 | 2592 (logo x2, H1 x1) | 0 | 112 | 15.9 s | 327 / 85 (68 icons) | 813 |
| `/animals/mammals/bengal-tiger/` | 846 | 2644 (1808-5120) | 3524 (atlas cut-out img x2, text x1) | 0 to 0.0001 | 154 | 13.6 s | 536 / 97 (75 icons) | 1179 |
| `/plants/trees/african-baobab/` | 671 | 2432 | 3628 (hero photo `african-baobab-1280.avif`, 3/3 runs) | 0 | 172 | 13.0 s | 564 / 90 (72 icons) | 1019 |
| `/newsletter/` (noindex) | 919 | 2056 | 2056 (hero photo `snake-m-1080.avif`) | 0 | 156 | 5.1 s | 256 / 39 (23 icons) | 238 |

Desktop profile (medians of 3): `/` FCP 1164, LCP 1180 (logo), TBT~ 0, `load` 21.3 s, 1210 KB, 198 requests. Monarch FCP 1224, LCP 1224, `load` 9.4 s, 347 KB, 85 requests. CLS 0 on all desktop runs.

Scripted interaction sample (largest single event duration per run, mobile 4x CPU, ms): home 48/48/48, animals 128/64/120, lepidoptera 88/40/48, monarch 56/48/56, tiger 824/72/72, baobab 64/80/256, newsletter 40/40/40. The 824 and 256 are single outliers. This is not INP; no field INP exists.

CLS while scrolling the whole page (scripted, about 1,500 CSS px/s, mobile profile, one run each): home 0, `/animals/` 0, desktop home 0. Articles: monarch **0.0647**, baobab **0.1405**, tiger **0.1642** (repeated: 0.1642 again). In every case the shift is a single event near the bottom of the page, sources `DIV.rtags`, `DIV.rshare rshare--end` (and `DIV.rauthor`). Cause in section 2, fix 4.

Other measured facts:
- bfcache works: `/animals/` -> article -> Back gave `pageshow.persisted === true`. No `unload` listener in `src/js/*.js`; no `no-store` header.
- CSS coverage right after load (Chromium coverage, 179 KB bundle): mobile 25% used on `/`, 8% `/animals/`, 7% lepidoptera, 16% monarch, 22% tiger, 21% baobab, 6% newsletter. Desktop 26/10/7/18/23/21/6%. `site.js` (84 KB): 20-32% executed by load.
- Service worker install fetches the shell (CSS, site.js, reader.js, 4 fonts, icons, offline page) after `load` and idle. It is bypassed in my runs, so first-visit numbers are not affected by it.

## 2. Findings, ranked

### 1. Hashed assets and images are revalidated on every use; one external sprite is fetched 158 times in series (HIGH, measured)

Live headers today (curl, 14:19 EAT): `/assets/*.css`, `/assets/*.js`, `/assets/icons.svg`, `/img/*.avif`, `/img/*.webp` all return `cache-control: public, max-age=0, must-revalidate`. Only `/fonts/*` is `max-age=31536000, immutable` and `/sw.js` is `no-cache`. HTML correctly stays `max-age=0, must-revalidate` (Cloudflare edge: `cf-cache-status: HIT`).

Two measured consequences:

1. **Sprite storm.** Every icon is `<svg><use href="/assets/icons.svg#name">` (`src/templates/components.mjs:10`, `src/js/engage.js:86`). Chrome revalidates the sprite once per `<use>`, one request after another. Home has 158 `<use>` and made 158 requests to `/assets/icons.svg`, finishing at about the time of the `load` event. The pattern is linear in the number of icons: 23 icons -> `load` 5.1-5.6 s, 31 -> 8.0 s, 68-75 -> 13-16 s, 158 -> 21-23 s (mobile). Unthrottled desktop, my link: 158 requests, last one done at 21.3 s. The page paints and works earlier (FCP/LCP are not delayed, no CLS because icon boxes are sized), but the tab stays "loading", the service worker is only registered after `load` (`src/js/site.js:23-25`), Cloudflare's RUM beacon posted at 23.3 s on home (one run), and icons far down the document appear late.
2. **Preload does not match the image.** On `/animals/` the preloaded cut-out `animals-lion-624.webp` (157 KB) was downloaded twice (157,395 B and 157,360 B); on the tiger page the `<img>` re-requested it and got a 304. The `<img>` cannot reuse the preloaded copy because the response is already stale. The second download is what finished at 4.85 s and set LCP.

Local A/B (my server serving `docs/` unchanged, only the headers differ, mobile profile, 2 runs, HTTP/1.1, no compression, so absolute times are higher than live):

| Page | Headers as live | Headers as pending in `static/_headers` |
|---|---|---|
| `/` `load` | 29.0 s | 6.8 s |
| `/animals/` LCP / `load` / KB / duplicate image | 4442 ms / 7.9 s / 1037 / yes | 2846 ms / 4.6 s / 877 / no |
| tiger `load` | 13.9 s | 4.0 s (immutable-everything variant) |
| monarch `load` | not run | 2.9 s |

**State of the repo (14:19 EAT):** `static/_headers` was edited during this audit and now contains `/assets/*` -> `public, max-age=31536000, immutable`, `/img/*` -> `public, max-age=604800, stale-while-revalidate=86400`, `/data/*` -> `max-age=3600`. `docs/_headers` and the live site still have the old file, so this is NOT deployed. The "pending" column above used exactly those values. That edit fixes finding 1 once built and deployed (`node build.mjs && npx wrangler deploy`).

**Required companion change (risk if skipped):** `/assets/icons.svg` has no hash in its name. With `immutable` for a year, an edited sprite would never reach browsers (the service worker also serves `/assets/*` cache-first, `src/js/sw.js` fetch handler). Hash it like the CSS and JS:
- `build.mjs` near lines 37-60: read `static/assets/icons.svg`, write `assets/icons.<hash>.svg`, and stop shipping the unhashed copy (it is copied by `cpSync(static)` at line 27).
- `src/templates/components.mjs:10`: emit a token (for example `__ICONS__#name`) and add `.replace(/__ICONS__/g, '/' + iconsName)` to `minHtml` in `build.mjs` (line 66, next to `__CSS__`).
- `src/js/engage.js:86`: same replacement when the file is minified (like `ejs`, line 57).
- `build.mjs:150` (service-worker shell list) must list the hashed name.
- Alternative: inline the sprite once per page (about 10.5 KB raw, `icons.svg` was 4.1 KB on the wire per fetch) and use `<use href="#name">`. That removes the request entirely but adds bytes to every HTML file and loses cross-page caching. The hashed file is better here.

### 2. Article hero photos are sent at 1280 px on phones; the 800 px files already exist (MEDIUM-HIGH, measured file sizes)

`src/templates/article.mjs:60` and `:116` build `c.srcset([960, 1280, 1920])` and `c.avifSrcset([960, 1280, 1920])`. `src/lib/data.mjs:165` picks the smallest existing file that is >= the requested width, and the ladder is 480/800/1280/1920, so 960 maps to 1280 and the 800w file is never offered. A 412 px phone at DPR 1.75 needs about 721 px, so 800 would be enough.

Measured file sizes: baobab 1280.avif 230,875 B vs 800.avif 83,664 B; tiger 166,878 vs 70,352; monarch 24,467 vs 12,882. Across 471 covers the median is 82,830 B (1280.avif) vs 37,273 B (800.avif), ratio 0.45. The baobab glass layout (`components.mjs:359-362`, `sizes="(min-width: 900px) 40vw, 90vw"`) lists only one candidate, 1280w, so every phone downloads 231 KB for the image that is its LCP element (lab LCP 3.5-3.7 s).
Fix: use `[800, 1280, 1920]` in `article.mjs:60,116` (and any other `[960, ...]` list). No new images needed. Re-measure LCP after the change; the LCP gain is NOT measured, only the file sizes are.

### 3. Late reveal of reactions and comments shifts the end of every article (MEDIUM, measured in lab; field unknown)

`src/templates/reader.mjs:70` and `:80` output `.eng-react` and `.eng-comments` with the `hidden` attribute (`display:none`, `src/styles/05c-engage.css:2`). `src/js/engage.js` observes the area with `rootMargin: 700px` (line 412), waits for the Worker's answer, then sets `hidden = false` (lines 154, 205). On a quick scroll the reveal happens on screen and pushes tags, share row and author box down: CLS 0.065 / 0.14 / 0.164 on three articles. A slow reader may never see it, so field CLS may be lower; this is a lab result.
Fix: reserve the height before the answer arrives (a `min-height` or `contain-intrinsic-size` placeholder on `.eng-react` and `.eng-comments`, shown instead of `hidden`), and raise the observer margin so loading starts earlier. If the Worker is off (`site.engage.endpoint` empty) nothing is rendered, so no placeholder is needed there. Target CLS < 0.1 (good threshold). Re-test with the scripted scroll.

### 4. Category cut-out hero (`/animals/`) is the slowest LCP measured (MEDIUM)

LCP 4.88-5.01 s in all 3 runs, element `img.bird__img` (`animals-lion-624.webp`, 157,360 B as a WebP of 624 px width). Part of this is the duplicate download (finding 1); the local fix moved lab LCP to 2.85 s but that run is uncompressed HTTP/1.1, so re-measure live. After deploying fix 1, check whether a smaller cut-out (AVIF with alpha, or a narrower file) is still needed. Size gain of AVIF alpha is NOT MEASURED. Template: `src/templates/components.mjs:161` (`bird__img`), preload in `src/templates/layout.mjs:18`. The same reasoning applies to the tiger atlas cut-out (`bengal-tiger-470.webp`, 117,307 B).

### 5. Full-viewport hero photos are not LCP candidates; LCP is really FCP on those pages (INFORMATION, measured and documented)

web.dev lists "elements that cover the full viewport" as excluded from LCP. Confirmed locally: a 100vw x 100vh image produced no LCP entry, 99vh did. On home and on full-bleed article heroes (`.hero__bg` is `inset:0` in a `100svh` hero, `src/styles/03-hero.css:3-5`) the reported LCP is the header logo or the hero text. Lab LCP on those pages is therefore 1.2 s (desktop) to 2.2-2.6 s (mobile), equal to FCP. Consequences:
- The levers on those pages are FCP: HTML TTFB, render-blocking CSS (42 KB on the wire, FCP followed CSS arrival at 1.9-2.3 s), and two preloaded fonts.
- The hero photo still matters for what the visitor sees and for Speed Index (NOT MEASURED, no Lighthouse). On home mobile the 156 KB `elephants-m-1080.avif` finished at 5.36-5.48 s in the lab, after 13 lazy images (about 455 KB) had started in parallel. The preload is right (AVIF, `imagesrcset`, `fetchpriority=high`, matches the `<picture>` sources).
- Do not remove the hero preloads on the strength of the LCP number. A framed or cut-out hero (baobab, tiger, animals) IS an LCP candidate, so those pages are where the image work in findings 2 and 4 counts.

### 6. Smaller items (LOW, measured or read from source)

- Unused preconnect: `src/templates/home.mjs:310` adds `<link rel="preconnect" href="https://thumb.wikimedia.org">` but the home page contains no Wikimedia URL and the lab saw no request to that host. Remove it (the listing code at `src/templates/listing.mjs:64` already conditions its own on `needsCommons`).
- `engage.js` (about 7.2-7.5 KB on the wire) loads on every article at page load although its UI is below the fold (`src/templates/article.mjs:163`, `defer`). It could be injected when the same IntersectionObserver fires. Saving is small, parse cost is on the main thread.
- Two font preloads on every page (`layout.mjs:112-113`): Montserrat variable 38.7 KB and Inter variable 48.8 KB, both High priority, plus Libre Baskerville or Anton on pages that use them. Fonts are already self-hosted woff2, latin subset, `font-display: swap`, with metric-matched fallbacks (`src/styles/01-base.css:2-10`), so there is no CLS from fonts. Inter covers weight 100-900; a narrower weight axis could shrink it (NOT MEASURED).
- One 183.6 KB stylesheet on every page, render-blocking, no inline critical CSS (only a few bytes for `@view-transition`). Coverage after load is 6-26%. Per-page-type bundles (hero files `03-hero` and `03b-03g` about 82 KB of source, reader `05b/05c` about 46 KB, home sections `04*`) would cut bytes on category, article and utility pages, but `build.mjs:37-40` concatenates every file. Gain NOT MEASURED. Rank this after findings 1-3: caching already makes the stylesheet a one-time cost per visitor once it is immutable.
- Third parties: Cloudflare Web Analytics `beacon.min.js` (10.5 KB, h2, a second origin, `defer`, `layout.mjs:133`) and `cloudflareinsights.com/cdn-cgi/rum`. Cloudflare also injects its own `/cdn-cgi/challenge-platform/.../main.js` (17-19 KB) plus a small XHR, which is not in the repo's HTML. Cloudflare's docs say JS detections are always on with Bot Fight Mode and cannot be disabled there. YouTube is a facade (no iframe in the HTML; thumbnails from `i.ytimg.com`, `youtube-nocookie` iframe created on click, `site.js:203`; Plyr loaded on demand from `/vendor/plyr/`). Turnstile loads only when someone starts typing in a form (`site.js` `tsLoad`, `engage.js:20`).
- Header logo has `fetchpriority="high"` (`components.mjs:44`): 8-9 KB, harmless, and it is the lab LCP element on several pages only because the hero photo is excluded.
- `<script src=... defer>` sits at the end of `<body>` (`layout.mjs:132`). Requests for it started at about 0.85 s in the lab, the same time as other resources, so moving it to `<head>` would not help measurably.
- DOM size: home has 3,601 elements (70 cards, 158 `<use>`); articles 813-1179. `content-visibility:auto` is already applied to `.section` and the footer (`04-sections.css:335`, phone placeholder 1100 px in `07-perf.css:5`), which is the right tool.
- Compression: HTML 270 KB raw -> 33.4 KB brotli (live), CSS 183.6 KB raw -> 42.0 KB on the wire in Chrome (zstd; local `brotli -q 11` gives 30.5 KB), `site.js` 85.6 KB -> 27.8 KB. Cloudflare picks the encoding; nothing to change except shrinking the files. HTTP/3 is on (`alt-svc: h3`, Chrome used `h3` for most requests, curl `--http3` returned 200).
- Speculation rules exist already (`src/js/site.js:15-20`): prerender, `eagerness: moderate` (conservative on 3g), skipped for Save-Data/2G. Per Chrome docs, moderate on desktop means 200 ms hover and on mobile 500 ms after scrolling stops, with a cap of 2 prerenders. The code does not check `document.prerendering` (hero slider autoplay and the beacon run in a prerendered page). Impact NOT MEASURED. Consider adding `/cdn-cgi/*` to the exclusion list.
- View transitions: `@view-transition { navigation: auto }` is emitted only on home and "rail" pages (`layout.mjs:121`), with no `blocking="render"`, which is the safe choice. Chrome skips a transition that takes longer than 4 s.
- Early Hints: not observed. Cloudflare builds hints from `Link: <...>; rel=preload` response headers (not from the HTML), on HTTP/2 and 3, and the setting is in the dashboard (Speed > Optimization > Content Optimization). `_headers` can set `Link` headers, but the CSS file name changes with every build, so the build would have to write that rule. Gain NOT MEASURED. Low priority.

## 3. Image, font and preload inventory (local files, `docs/`)

- Formats: hero and cards ship AVIF with WebP fallback in `<picture>`; `docs/img` is 759 MB, 163 top-level files plus subfolders. Hero ladders: desktop 1280/1920/2560, phone 640/1080, cards 480/800, covers 480/800/1280/1920.
- Home markup: 293 `<img>` (288 `loading="lazy"`, 289 `decoding="async"`, 4 `fetchpriority`), 123 `<picture>`, no `<iframe>`. All images carry width and height, which is why scroll CLS is 0 on home and category pages.
- Home hero request set on a phone (measured): `elephants-m-1080.avif` 156 KB High, `elephants-m-cut.webp` 60 KB Medium (the cut-out layer, WebP with alpha), logo 9 KB, then 13 lazy images (455 KB in total, among them `elephants-m-640.avif` 48 KB and `kingfisher-800.webp` 84 KB) starting at about 2.1 s. A 800 px phone rung (between 640 and 1080) would suit DPR 1.75 phones, 721 px needed; the size gain is NOT MEASURED. Ladder lives in `content/images.json` (`mobile.widths`) and is produced by `tools/build-images.mjs`.
- Preloads per page: 2 fonts always; home 2 (media-split AVIF hero, only one fetches); article 1 hero AVIF; bird/mammal heroes 1 WebP cut-out plus a font. No page preloads more than it uses; the only mismatch seen is the stale-cache duplicate in finding 1.

## 4. Research (2026), with sources

- Thresholds, measured at the 75th percentile, split mobile and desktop: LCP good <= 2.5 s, poor > 4.0 s; INP good <= 200 ms, poor > 500 ms; CLS good <= 0.1, poor > 0.25 (session window: gaps under 1 s, max 5 s, worst window counts). https://web.dev/articles/vitals , https://web.dev/articles/lcp , https://web.dev/articles/inp , https://web.dev/articles/cls
- Ranking: Google Search says page experience "aligns with what our core ranking systems seek to reward" and "highly recommend[s]" good Core Web Vitals; it does not call it a ranking factor and gives no weight against relevance. https://developers.google.com/search/docs/appearance/core-web-vitals
- LCP exclusions in Chromium: opacity 0, full-viewport elements, low-entropy placeholders. https://web.dev/articles/lcp . LCP time split guide: about 40% TTFB, under 10% load delay, about 40% load duration, under 10% render delay; never lazy-load the LCP image; `fetchpriority="high"` on at most one or two images. https://web.dev/articles/optimize-lcp
- `fetchpriority`: preload fixes discovery, `fetchpriority` fixes priority; Google Flights test 2.6 s -> 1.9 s LCP; use `low` for off-screen carousel images. https://web.dev/articles/fetch-priority
- Lazy loading: do not lazy-load images likely in the first viewport; give width and height; Chrome loads lazy images within 1250 px on 4G and 2500 px on 3G or slower. https://web.dev/articles/browser-level-image-lazy-loading
- Responsive images: `srcset` with `w` descriptors plus `sizes`; the browser picks the smallest candidate that covers CSS width x DPR; keep a plain `<img>` fallback inside `<picture>`. https://web.dev/articles/responsive-images . Formats: WebP and AVIF supported by all modern browsers, use a fallback. https://web.dev/articles/choose-the-right-image-format
- `content-visibility: auto` with `contain-intrinsic-size: auto <len>`; web.dev reports 232 ms -> 30 ms render time in its demo; Baseline since 2025-09-15. https://web.dev/articles/content-visibility
- bfcache: avoid `unload`, `Cache-Control: no-store` can block it, test in DevTools Application > Back-forward Cache, `NotRestoredReasons` API. https://web.dev/articles/bfcache
- Speculation rules: `moderate` and `eager` limits (mobile 2 prerender), blocked on Save-Data and low battery, prerender in Chrome and Edge 109+, other engines listed as recent. https://developer.chrome.com/docs/web-platform/prerender-pages
- Cross-document view transitions: same-origin, opt in with `@view-transition`, Chrome 126+, Safari 18.2+, Firefox 162 (as listed), skipped after 4 s; avoid `blocking="render"` unless measured. https://developer.chrome.com/docs/web-platform/view-transitions/cross-document
- Cloudflare: Workers static assets default to `public, max-age=0, must-revalidate` and `_headers` rules merge by pattern (do not set the same header in two matching rules; Cache-Control values would be joined with a comma) https://developers.cloudflare.com/workers/static-assets/headers/ ; Early Hints https://developers.cloudflare.com/cache/advanced-configuration/early-hints/ ; JavaScript detections https://developers.cloudflare.com/bots/additional-configurations/javascript-detections/
- No official page found that documents Chrome re-fetching an external SVG sprite per `<use>` when the response is stale. The sprite behaviour in finding 1 is my own lab reproduction (live and local A/B), not a cited rule.

## 5. Fix list in order, with expected effect

1. Deploy the cache rules now in `static/_headers` (`/assets/*` immutable, `/img/*` 7 days + SWR), after hashing the sprite (item 2). Effect (local A/B, mobile profile): home `load` 29.0 s -> 6.8 s, `/animals/` duplicate 157 KB download gone, LCP 4.4 -> 2.8 s there; repeat visits stop revalidating every file. Field effect NOT MEASURED.
2. Hash `icons.svg` (`build.mjs` ~37-66 and 150, `components.mjs:10`, `engage.js:86`). Prevents a year-long stale sprite when item 1 ships.
3. Offer the 800 px ladder rung in article heroes: `article.mjs:60` and `:116` -> `[800, 1280, 1920]`. Saves 147 KB on the baobab hero (231 KB -> 84 KB) and 45 KB on the median cover (83 KB -> 37 KB).
4. Reserve space for reactions and comments (`reader.mjs:70,80`, `05c-engage.css:2`, `engage.js:412`). Lab CLS 0.065-0.164 on article ends -> aim under 0.1.
5. Re-measure `/animals/` and tiger after 1; then slim the cut-out hero (`components.mjs:161`, `layout.mjs:18`).
6. Remove the unused Wikimedia preconnect on home (`home.mjs:310`).
7. Defer `engage.js` until the reaction area nears the viewport (`article.mjs:163`).
8. Optional: per-page-type CSS bundles (`build.mjs:37-40`), a 800 px phone rung for the home hero (`content/images.json`), and Early Hints through `Link` headers written by the build.

Re-run after deploy: `node measure.cjs <url> mobile 3 out.json` in the scratchpad lab folder, or PSI once a key exists, and compare with section 1. Obtain real-user numbers from Search Console's Core Web Vitals report or CrUX once the site has enough traffic.
