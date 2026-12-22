# Technical SEO audit: wildlifeuniverse.org

Audit date 2026-12-22. Scope: every HTML file in `docs/` (872 files) plus about 140 live `curl` requests to https://www.wildlifeuniverse.org. Nothing was fixed or edited; this note and `tools/seo-audit.mjs` are the only new files.

Re-run: `export PATH="$HOME/tools/node-v24.22.2-linux-x64/bin:$PATH"; node tools/seo-audit.mjs` (about 50 s; `--no-live` skips curl). It prints a summary and writes `notes/seo/01-technical.json` (every affected URL per issue class, under `issues.<key>.all`). I tested the checks on a deliberately broken fixture site (missing title/canonical, duplicate titles, broken link, noindex page in sitemap, bad JSON-LD, orphan, dangling redirect stub): every planted fault was reported.

Note for whoever applies the fixes: `src/templates/article.mjs` and `layout.mjs` were being edited by another session while I worked (the structured-data work in `notes/seo/02-structured-data.md`), so line numbers below are approximate. Search for the named symbol.

## 0. Verdict

The site is technically clean at the HTML level. Across 784 indexable pages I found no missing or duplicate titles, no missing canonicals, no broken internal links or images, no orphans, no noindex page in the sitemap, no sitemap URL missing from `docs/`, no JSON-LD parse error, and every page has exactly one h1. The old-site URL set is fully covered: all 663 published posts of the old Next.js site resolve (0 lost).

**No P0 (indexing-breaking) issue was found.** The ranking and performance risk sits in five places:

| # | Finding | Scale |
|---|---|---|
| P1-1 | Old URLs are `noindex` meta-refresh pages answering HTTP 200, not 301s | 72 pages (63 old-site URLs depend on them) |
| P1-2 | Every article links 13 tags to `/search/?q=...`, which robots.txt disallows | 8,723 links, 671 pages, 3,372 distinct blocked URLs |
| P1-3 | `Cache-Control: max-age=0, must-revalidate` on hashed CSS/JS and all 6,097 images | whole site |
| P1-4 | Freshness signals are wrong or absent: 663 articles share `dateModified` 2026-07-04, sitemap has no `lastmod` | 663 articles, 784 sitemap URLs |
| P1-5 | Hero and cover images are heavy at large/hi-DPI sizes (19 files over 1 MB) | 294 referenced files over 400 KB |

Everything else is P2 polish.

## 1. Google guidance used (checked 2026-12-22, not from memory)

- Essentials and technical requirements: https://developers.google.com/search/docs/essentials and https://developers.google.com/search/docs/essentials/technical (200 status, crawlable, indexable content).
- Redirects: https://developers.google.com/search/docs/crawling-indexing/301-redirects. Server-side 301/308 is recommended "whenever possible"; 0-second meta refresh is read as permanent ("Google Search interprets instant `meta refresh` redirects as permanent redirects"); 302/303/307 are temporary.
- Canonicalisation: https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls (absolute canonical URLs, redirects and rel=canonical are strong signals, sitemap is a weaker one, do not use noindex to pick a canonical).
- Sitemaps: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap (50 MB / 50,000 URLs; `lastmod` used only "if it's consistently and verifiably" accurate; `priority` and `changefreq` ignored).
- Titles and snippets: https://developers.google.com/search/docs/appearance/title-link and https://developers.google.com/search/docs/appearance/snippet. **Google states there is no length limit** for titles or descriptions; they are truncated to the device width. The 20/65 and 70/165 character thresholds in this audit are display heuristics, not rules, and are ranked P2.
- robots meta and X-Robots-Tag: https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag ("If indexing or serving rules must be followed, the URLs containing those rules cannot be disallowed from crawling").
- Links: https://developers.google.com/search/docs/crawling-indexing/links-crawlable (crawlable `<a href>`, descriptive anchor text, "click here" and "read more" named as bad).
- Images: https://developers.google.com/search/docs/appearance/google-images (alt text, `<img>` with `src` fallback, AVIF/WebP supported).
- Article markup: https://developers.google.com/search/docs/appearance/structured-data/article (author as Person or Organization with url, ISO 8601 dates with time zone).
- **FAQ rich results are retired**: https://developers.google.com/search/docs/appearance/structured-data/faqpage now states the feature "is no longer shown in Google Search results" (deprecation notice dated May 2026, effective 7 May 2026). Secondary coverage: https://searchengineland.com/google-to-no-longer-support-faq-rich-results-476957 and https://www.seroundtable.com/google-drops-faq-rich-results-41298.html.
- Sitelinks search box removed (Oct to Nov 2024): https://developers.google.com/search/blog/2024/10/sitelinks-search-box
- Cloudflare Workers static assets (the host here): `_redirects` https://developers.cloudflare.com/workers/static-assets/redirects/ (301 supported, 2,000 static + 100 dynamic rules, redirects run before headers), `_headers` https://developers.cloudflare.com/workers/static-assets/headers/ (default `Cache-Control: public, max-age=0, must-revalidate`, 100 rules, one splat per pattern), `html_handling` https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/ (the `/folder` to `/folder/` redirect is a 307).

## 2. Results by area (all executed; counts are from `01-technical.json`)

Page population: 872 HTML files = 600 species articles, 73 story articles, 1 home, 6 category listings, 26 label listings, 77 paginated listings, 2 utility listings (`/latest/`, `/redlist/`), 12 static pages, `/search/`, `/404.html`, `/offline.html`, and 72 redirect pages. 784 are indexable; 88 are noindex (72 redirect pages, 10 insect-order label pages and `/birds/song/` and `/posts/why-questions/` which have fewer than 3 articles, `/newsletter/`, `/search/`, `/404.html`, `/offline.html`).

| Area | Result |
|---|---|
| 1 Titles | missing 0, duplicate 0, under 20 chars 0, over 65 chars **67** (median 54, max 70). Pagination titles carry "page N". |
| 2 Descriptions | missing 0, under 70 chars 0, over 165 chars **79** (max 198), duplicates **17 pages in 5 groups** (paginated pages share page 1's text). |
| 3 Canonical | missing 0, multiple 0, not absolute `https://www.` 0, not self-referencing 0 (indexable), canonical not in sitemap 0, canonical target missing from `docs/` 0. Paginated pages are self-canonical (correct). 72 redirect pages canonicalise to the new URL (all target pages exist, no chains). |
| 4 Headings | pages without exactly one h1: 0; level skips 0; empty headings 0. h1 equals the title stem on 10 pages; "odd" (almost no shared words) on 17 category/listing pages, e.g. `/animals/` h1 "Animals of every kind" vs title "Animals: Mammals, Reptiles, Amphibians & Fish" (fine, ranked P2). Home h1 is now the first heading. |
| 5 Images | 20,388 `<img>`. No alt attribute: 0. Empty alt: 17,798, nearly all decorative (aria-hidden hero layers, duplicate card thumbnails inside aria-hidden links). Linked image with no accessible name: 0. Missing width/height: 0. First content image lazy: 0. Files missing on disk: 0. See P1-5 for weight. |
| 6 Internal links | 113,791 anchors: 79,477 internal, 19,108 external, 14,519 fragment-only. Broken 0; missing trailing slash 0; `http://` 0; non-www 0; `/index.html` 0; links to redirect pages 0; generic anchor text ("read more", "click here") 0; empty-name links 0. Orphans 0. Median inbound links per page 22. Pages with under 3 contextual inbound links 19 (14 are `page/2` or `page/3` of small listings such as `/animals/mammals/page/2/`; the rest are `/about/`, `/contact/`, `/sitemap/`, and `/legal/cookies/` and `/legal/terms/`, which are linked only from the footer and are fine). Click depth from home: average 1.88, max 8 (see P2-3). External links using `http://`: 0. |
| 7 Sitemap, robots, RSS | 784 URLs, 66,686 bytes, well formed, no duplicates, none missing from `docs/`, no noindex or redirect pages listed, every indexable page listed (0 missing), every `<loc>` equals the page canonical. No `lastmod` (0 of 784), no image extension, no `priority`/`changefreq` (good: Google ignores them). `robots.txt`: `Allow: /`, `Disallow: /search/`, absolute Sitemap line, CSS/JS/images not blocked; live copy identical. RSS: 40 items, valid RFC 822 dates, newest first, `atom:link rel=self`, links all resolve; 8 items have no `<enclosure>` image (conservation posts without `-og.jpg`). |
| 8 Structured data | Blocks per page: article 3 (Article + BreadcrumbList + FAQPage; 1 species and 1 story page have no FAQPage), listing 2 (CollectionPage + BreadcrumbList), home 2 (Organization + WebSite), static 0 to 2 (WebPage/AboutPage/ContactPage + BreadcrumbList; `/newsletter/` none), search/404/offline none. **0 parse errors in 6,748 KB of JSON-LD.** Article blocks have headline, image, dates (ISO), author (Organization with url `/team/`), publisher logo; every Article image exists on disk. Detail and target design are in `notes/seo/02-structured-data.md`. |
| 9 Head tags | `<html lang="en">` on 800 of 800 non-redirect pages; viewport correct everywhere (no zoom lock); hreflang none (correct for one language). OG and Twitter tags complete on all indexable pages. `og:url` equals canonical everywhere. All 666 distinct og:image files exist; declared width/height match the real files; none under 1200 px; one is WebP (`/plants/herbs/aloe-vera/`). 102 pages share `/img/og-default.jpg`. og:image:alt weak on 131 pages (equals the page title, e.g. `/about/` "About"). Favicon, apple-touch-icon, manifest icons all exist. |
| 10 Old-URL pages | 72, see P1-1. |
| 11 Thin and duplicate | Articles under 600 words: **0** (species min 2,399, median 6,360; stories min 2,446, median 4,723). Listings with fewer than 5 items: 0 (the 12 label pages with 1 or 2 articles are already noindex). Identical first 300 words: 0. Near-duplicate opening text (5-word shingles, Jaccard 0.5 or more) among articles and static pages: 0. Same h1 on two pages: 2 pairs (see P2-5). Listing item-set overlap: 24 pairs (see P2-2). |
| 12 Live | See section 4. |

## 3. Findings, ranked

### P0: none found

What I checked that would be P0, all clear: canonical missing/wrong, broken internal links, sitemap listing noindex/404/redirect URLs, JSON-LD that fails to parse, non-200 on 15 sample URLs, `X-Robots-Tag` on any sampled response (none), 404 page returning 200 (it returns 404). One thing I cannot verify from here: that Googlebot is never challenged by Cloudflare Bot Fight Mode. The live HTML contains Cloudflare's injected `/cdn-cgi/challenge-platform/.../jsd/main.js` script (only difference from `docs/index.html`). Verified bots are normally exempt, but confirm once with Search Console, URL Inspection, Test live URL, on a species page.

### P1-1. Old URLs are meta-refresh pages, HTTP 200, and noindex

- What: 72 files written by the "Old addresses" loop in `build.mjs`. Each is `<meta name="robots" content="noindex,follow"><link rel="canonical" href="NEW"><meta http-equiv="refresh" content="0; url=NEW">`. Live check of 3 of them: HTTP 200, no `Location`, body contains the refresh. There is no `_redirects` file in `docs/`.
- Count: 72 pages: `/insects/porifera/` 54 (sponge articles and the label), `/insects/cnidaria/` 15, `/insects/page/2..4/` 3 (these map to `/invertebrates/`, the category, not to a page 2). Using the old project's database backup I confirmed 663 published old URLs and 0 lost; 61 old article URLs and 2 old label URLs are served only by these stubs.
- Examples: `/insects/porifera/` to `/invertebrates/porifera/`; `/insects/cnidaria/acropora-coral/` to `/invertebrates/cnidaria/acropora-coral/`; `/insects/cnidaria/brain-coral/`; `/insects/cnidaria/lions-mane-jellyfish/`; `/insects/porifera/common-bath-sponge-2/`; `/insects/page/2/`.
- Why it matters: Google does read a 0-second meta refresh as permanent and the canonical points the right way, so consolidation will mostly work. But Google's own doc says a server-side redirect "has the highest chance of being interpreted correctly", other crawlers and link checkers see only a 200 page, and `noindex` on a page that is also the source of a redirect adds a contradicting instruction (the canonical doc advises against using noindex to steer canonical selection and against conflicting canonical signals).
- Fix: serve real 301s from Cloudflare. In `build.mjs`, replace the stub-writing loop with a `_redirects` file written from `content/redirects.json`; write both the slash and no-slash form, because `html_handling: auto-trailing-slash` only redirects `/x` to `/x/` when a folder exists:
  ```js
  const rules = redirects.flatMap((r) => [`${r.from} ${r.to} 301`, `${r.from.replace(/\/$/, '')} ${r.to} 301`]);
  write('_redirects', rules.join('\n') + '\n');   // 144 lines, limit is 2,000 static rules
  ```
  Ship `_redirects` first with the stubs still present, check `curl -sI https://www.wildlifeuniverse.org/insects/porifera/` shows `301` and `location: /invertebrates/porifera/` (redirects run before assets), then stop writing the stubs. If stubs are kept for any reason, remove `noindex` from them. Map `/insects/page/N/` to `/invertebrates/page/N/` where that page exists.
- Where: `build.mjs` (comment "Old addresses (content/redirects.json ...)" and the `for (const r of ... redirects.json)` block, about lines 113 to 122); source data `content/redirects.json`.

### P1-2. Tag chips link to a robots-blocked, noindex search page

- What: every article prints about 8 tags in `.rtags` and 5 more in the side-rail "topics" card as `<a href="/search/?q=Elephants">`. `/search/` is `Disallow`ed in `robots.txt` and also `noindex`.
- Count: 8,723 links (5,368 in main, 3,355 in the rail) on 671 pages, 3,372 distinct `/search/?q=...` URLs.
- Examples: `/animals/amphibians/african-clawed-frog/` links `/search/?q=African%20clawed%20frog`, `/search/?q=Xenopus%20laevis`, `/search/?q=amphibians`, `/search/?q=chytrid%20fungus`.
- Why it matters: 13 of the roughly 104 internal links on a typical article page (an eighth; the African bush elephant page has 104, 57 distinct targets) go to URLs Google may not crawl, so that link weight is lost and the chips add no topical signal. Because the URLs are blocked, Google cannot read the `noindex`; heavily linked ones can surface in Search Console as "Indexed, though blocked by robots.txt" (the robots-meta doc quote above).
- Fix, in order of effort: (a) render the chips as non-link elements (a `<button data-q>` or `<span>`), and let `src/js/reader.js` navigate to `/search/?q=...` on click, so no crawlable link points at the blocked URL. (b) Better: build `/topics/<slug>/` hub pages for tags used on 4 or more articles (indexable, in the sitemap, linked from each article), which also fixes thin contextual linking to category-level concepts. Keep `Disallow: /search/`. If Search Console already shows blocked-but-indexed `/search/?q=` URLs, allow crawling for a few weeks (so the noindex is read), then re-block.
- Where: `src/templates/reader.mjs` (`rtags` line, `topics.map(... /search/?q= ...)`), `src/templates/reader-rail.mjs` (`const topics = [ ... p.tags.map((t) => [t, `/search/?q=...`])`), `src/js/reader.js` for the click handler.

### P1-3. No long-lived caching on anything except fonts

- What (live headers): `/`, CSS, JS, `icons.svg`, WebP, AVIF and JPG all return `Cache-Control: public, max-age=0, must-revalidate` (Cloudflare's default). Fonts return `public, max-age=31536000, immutable` and `sw.js` `no-cache`, so `docs/_headers` works; it just has no rules for the rest. Example: `/assets/site.c64ff2a4c3.css`, `/assets/site.0fa9d42674.js`, `/img/habitats/wetland-river-11-1280.avif`.
- Count: the hashed bundles (`site.*`, `reader.*`, `engage.*`), 6,097 image files (745 MB), `/media/*`, `/vendor/*`.
- Why it matters: each repeat view and each new page re-validates every asset (a conditional request per file). That costs round trips on the hero image path, which is what Largest Contentful Paint measures. Compression is fine (HTML, CSS, JS, SVG, JSON served as brotli or gzip).
- Fix: add to `static/_headers` (copied into `docs/_headers` by `build.mjs`; max 100 rules):
  ```
  /assets/site.*
    Cache-Control: public, max-age=31536000, immutable
  /assets/reader.*
    Cache-Control: public, max-age=31536000, immutable
  /assets/engage.*
    Cache-Control: public, max-age=31536000, immutable
  /img/*
    Cache-Control: public, max-age=604800, stale-while-revalidate=86400
  /media/*
    Cache-Control: public, max-age=604800
  /vendor/*
    Cache-Control: public, max-age=2592000
  ```
  Keep `/assets/icons.svg` and HTML revalidating (not hashed). Image names are not content-hashed, so use 7 days now; move to one year only after adding hashes to image file names.
- Where: `static/_headers`.

### P1-4. Freshness signals: identical `dateModified`, no `lastmod`

- What: 663 of 673 articles have `dateModified` 2026-07-04 (the other 10: 2026-12-19). But the rewrite is documented in 608 entries in `notes/rewrite-log/`, and the article files in `content/posts/` carry modification times of 8, 13, 14, 18 and 19 December. The sitemap has 0 `lastmod` values (the `build.mjs` comment says they were dropped because all dates were equal). `datePublished` takes only 19 distinct dates (219 articles on 2026-05-29).
- Why it matters: after a rewrite of this size you want Google to recrawl quickly. Google uses `lastmod` and `dateModified` only when "consistently and verifiably" accurate; today the page says "not modified since July", so there is no recrawl nudge. Do not invent dates: set them only to the real rewrite date.
- Fix: write the real rewrite date into `updated` in `content/posts.json` for each rewritten article (wherever the rewrite workflow writes `content/posts.json`), emit `<lastmod>` in the sitemap (articles: `updated || published`; listings and category pages: newest item date on that page; home: newest article), and keep `dateModified`/`article:modified_time` tied to the same field.
  ```js
  // build.mjs, sitemap map(): articlePage() must return { path, html, lastmod: (p.updated || p.published).slice(0, 10) }
  `<url><loc>${esc(absolute(p.path))}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`
  ```
- Where: `content/posts.json` (`updated`), `build.mjs` (comment "no <lastmod>" and the `urls` map), `src/templates/article.mjs` (`dateModified: isoDate(p.updated || p.published)`), `src/templates/listing.mjs` (return a `lastmod` per page).

### P1-5. Image weight at large and hi-DPI sizes

- What: 294 distinct image files over 400 KB are referenced by pages (151 WebP, 143 AVIF); 19 of them are 1 MB or more (largest `/img/sections/reptiles-3840.avif` 1,633 KB, `/img/habitats/boreal-forest-6-2560.webp` 1,477 KB, `/img/sections/herbs-3840.avif` 1,432 KB, `/img/stories/grizzly-bear-3-3840.avif` 1,357 KB). Distribution of the variants actually chosen by `sizes="100vw"`: habitat `-2560.avif` median 452 KB (p95 887 KB, 19 of 38 over 400 KB); story `-3840.avif` median 628 KB (p95 1,242 KB, 62 of 73 over 400 KB); section `-3840.avif` median 387 KB; cover `-1280.webp` median 150 KB (55 of 472 over 400 KB). The plain `<img src>` fallback (the WebP 1920) is over 400 KB on 184 pages (194 page/file pairs), which only old browsers use, so the real exposure is the AVIF `srcset` on large or retina screens.
- Anomaly: `/img/covers/thornyleaf-elaeagnus-800.webp` is 453 KB at 800 px (its `-1280.webp` is 1,072 KB) and is the `src` fallback of its card image on 23 pages; its 480 px variant is 162 KB against a typical 30 KB.
- Examples (default `src` over 400 KB): `/animals/amphibians/american-bullfrog/` (`wetland-river-5-1920.webp` 539 KB), `/animals/amphibians/fire-salamander/` (`temperate-woodland-9-1920.webp` 728 KB), `/animals/amphibians/golden-poison-frog/` (`rainforest-8-1920.webp` 691 KB).
- Why: these are the Largest Contentful Paint images on the hero of every article and listing. Google's image guidance notes images are "often the largest contributor to overall page size".
- Fix: cap bytes per variant in the image pipeline (suggested ceilings: 1280 to 150 KB, 1920 to 300 KB, 2560 to 500 KB, 3840 to 800 KB; re-encode AVIF at higher CRF for the 38 habitat plates and 73 story covers, which sit behind a dark grade where artefacts do not show). For habitat plates, which are darkened background layers, drop the 2560 candidate from the srcset and use the 1280 as the fallback `src`. Re-encode `thornyleaf-elaeagnus`.
- Where: `tools/build-images.mjs`, `tools/story-covers.py` (`build`), `tools/section-covers.py`, `tools/self-host-covers.mjs`, `tools/prep-habitats.py`; `srcset` widths in `src/templates/article.mjs` (`c.srcset([960, 1920, 2560, 3840])`) and `src/templates/listing.mjs` (`const widths = [960, 1920, 2560, 3840]`); `<img>` markup in `src/templates/components.mjs` (`avifPhoto`, `backImg`).

### P2-1. Trailing-slash and index redirects are 307 (temporary); `/404` answers 200

- What (live): `/animals` and `/animals/mammals` redirect with **307** to the slash form (one hop, correct target); `/animals/index.html` 307; `/index.html` 307; `/animals//` 307; `/404.html` 307 to `/404`, which answers 200 (the page is `noindex`, canonical `/404.html`); `/Animals/` is 404. http to https, apex to www: **single 301 hop** everywhere tested (`http://wildlifeuniverse.org/`, `https://wildlifeuniverse.org/`, `http://www.wildlifeuniverse.org/`, and a deep path). A genuinely missing path returns **404** with the site's 404 page and no `X-Robots-Tag`.
- Why: Google treats 307 as temporary. No internal link or sitemap URL uses the no-slash form (0 found), so this only affects external links written without a slash.
- Fix: this is Cloudflare's built-in `html_handling: auto-trailing-slash` behaviour; every redirect it issues is a 307 (Cloudflare docs), so changing the setting does not make them permanent. If it matters, add explicit 301 rules to `_redirects` for the top-level paths people link to (`/animals /animals/ 301`, and so on for the 5 categories, `/about`, `/contact`, `/team`); `_redirects` rules run before asset handling, but confirm with `curl -sI` after deploy. The `/404` path answering 200 is harmless (noindex).
- Where: `build.mjs` (the same `_redirects` file as P1-1), `wrangler.jsonc` (`html_handling`).

### P2-2. Listing pages that repeat the same items

- What: 24 pairs of listing pages share 80 to 100 percent of their 24 article cards: `/birds/` and `/birds/waterfowl/` (100%), `/plants/` and `/plants/herbs/` (100%), `/posts/` and `/posts/conservation/` (92%), `/animals/page/7/` and `/latest/page/26/` (92%), `/plants/trees/page/2/` and `/latest/page/21/` (92%), `/posts/page/2/` and `/posts/tourism/` (85%).
- Why: with a category listed in label order or date order, page 1 of the first label equals page 1 of its category. Google may fold them and show one. Low harm, but the category hub is the page you want ranking for "birds".
- Fix: sort category pages differently from label pages (for example one lead article per label first, then the rest), or give each category page a curated "start here" block above the grid so its main text differs; accept `/latest/` as a pure archive.
- Where: `src/templates/listing.mjs` (`categoryPages`, list ordering before `listingPage`), `src/lib/data.mjs` (`paginate`, `postsIn`).

### P2-3. Deep pagination (click depth)

- What: average depth 1.88, but 23 pages are more than 3 clicks from the home page, all paginated listings: `/latest/page/6/` to `/latest/page/25/` (up to 8 clicks, `/latest/page/14/` to `/17/`), `/animals/page/6/`, `/plants/page/6/` and `/7/`. The pager links first pages, current plus or minus 2, and the last page, so each click advances about two pages. All of these are in the sitemap, so they are discoverable anyway.
- Fix: add jump targets to the pager (for example pages 5, 10, 20 or a +10 link), or raise `PER_PAGE` for `/latest/` to 48 (14 pages instead of 28).
- Where: `src/templates/components.mjs` (`pageItems`, `pager`), `src/templates/listing.mjs` (`PER_PAGE`, `latestPages`).

### P2-4. FAQ rich results are retired, and other schema leftovers

- What: 671 pages carry FAQPage JSON-LD (6,711 questions, 5.1 MB of raw JSON-LD across the site, about 7.8 KB per page, on top of the same text visible in the FAQ section). Google stopped showing FAQ rich results on 7 May 2026 (sources in section 1); the markup is still valid but earns nothing in Google. The home `WebSite` block carries a `SearchAction` for a feature Google removed in November 2024 (and its target `/search/?q=` is disallowed). 97 articles declare a `wordCount` that understates the visible words by more than 25% (for example `/animals/amphibians/olm/` 5,523 vs 6,955). 84 `CollectionPage` blocks list 24 `ItemList` entries but declare `numberOfItems` of the whole category (204 on `/animals/`).
- Fix: keep the visible FAQ sections (useful to readers); drop the FAQPage block (saves about 5 MB of HTML in total) or keep it for other consumers, owner's choice. Remove `potentialAction` from the home WebSite. Compute `wordCount` from the rendered article text. See `notes/seo/02-structured-data.md` for the full target design.
- Where: `src/templates/article.mjs` (`'@type': 'FAQPage'`), `src/templates/home.mjs` (`potentialAction`), `src/templates/listing.mjs` (`numberOfItems`).

### P2-5. Slug leftovers and same-name species

- What: 69 article URLs end in `-2` or `-3` although no base page exists (for example `/animals/mammals/moose-2/`, `/animals/mammals/african-wild-dog-2/`, `/birds/basal/ostrich-3/`, `/plants/trees/lychee-2/`, `/animals/fish/electric-eel-2/`). Two pairs share an h1: `/invertebrates/porifera/common-bath-sponge-2/` and `-3` ("Common Bath Sponge", Spongia officinalis vs Hippospongia communis), `/invertebrates/porifera/red-sponge-2/` and `-3` ("Red Sponge", two different species).
- Fix: rename the 69 slugs once `_redirects` is live (P1-1), adding a 301 from each old slug; make the two h1 pairs unique by including the scientific name. Do not rename before the redirect file exists.
- Where: `content/posts.json` (`slug`), `content/redirects.json`.

### P2-6. Title, description and alt polish

- 67 titles over 65 characters (max 70), mostly species titles without the brand, for example `/animals/reptiles/african-spurred-tortoise/` (70: "African Spurred Tortoise (Centrochelys sulcata): Sahel's Giant Reptile"); the builder's `seoTitle()` already drops the brand to fit 62 and Google will simply truncate. 79 descriptions over 165 characters (max 198), mostly paginated listings (`/animals/page/2/` to `/9/` are 180).
- 17 pages (5 groups) share a description: page 1 and `page/2..N` of `/plants/trees/` (5), `/birds/` (4), `/animals/mammals/` (3), `/animals/reptiles/` (3), `/invertebrates/porifera/` (2). `listingPage()` appends " Page N of M." to the description, but `page()` in `layout.mjs` then runs `seoDescription()` again on the result, and the sentence-boundary trim drops the suffix. Fix: pass the final string through without re-trimming (or put the suffix in the title only).
- 131 pages have a weak `og:image:alt` that repeats the page title (`/about/` "About", `/animals/mammals/` "Mammals: Animals"); 102 pages share `/img/og-default.jpg`. Fix: give listing and static pages a real description of their hero photo (the alt already exists on the slide, `heroSlide.alt`, pass it as `imageAlt`).
- Where: `src/templates/listing.mjs` (`listingPage`, `desc`), `src/templates/layout.mjs` (`page()`, `seoDescription`, `imageAlt`).

### P2-7. Image attribute tuning

- 169 article pages mark 3 images `fetchpriority="high"` (the header logo, the habitat plate and the cut-out) plus 2 preloads; the 8 KB logo competes with the hero for priority. 206 pages have extra non-lazy images after the first (the stacked hero layers; intentional). 673 pages repeat one empty-alt `/img/icon-192.png` and ~180 repeat a decorative habitat photo in the rail (`.rhab__img`, empty alt, lazy); acceptable as decoration.
- Fix: remove `fetchpriority="high"` from the logo.
- Where: `src/templates/components.mjs` (`<a class="logo"><img ... fetchpriority="high">`, line about 44).

### P2-8. Content depth signals (not code)

- 647 of 673 articles contain no image in the article body (hero only; only 26 source files in `content/posts/` contain an `<img>`). Pages are text-heavy (median 6,360 words) with no inline photos, which limits image-search presence and scannability. Adding 2 to 3 captioned figures per article, using the licensed Commons photos already credited on `/credits/`, is the largest content lever outside this audit.
- Insects holds about 10 articles in 10 single-article order pages, all noindex (`/insects/blattodea/` and so on). They are correctly kept out of the index, but the category is thin next to Animals (204 articles).

### P2-9. Old site routes that now return 404

From the old Next.js app (`../Wildlife.Universe/app`): `/author/` and `/author/<slug>/` (and `/author/<slug>/rss.xml`), `/<category>/rss.xml`, `/rss` (the new feed is `/rss.xml`), `/legal/team` (now `/team/`), `/posts-sitemap.xml`, `/category-sitemap.xml`, `/image-sitemap.xml`, `/video-sitemap.xml`, `/news-sitemap.xml`, `/authoritative-sitemap.xml`, `/sitemaps/<category>/<page>`; 12 old label pages, none of which had a published article (`/birds/coastal/`, `/birds/raptors/`, `/birds/land/`, `/insects/arthropoda/`, `/insects/mollusca/`, `/plants/vines/`, `/posts/how-questions/`, `/posts/articles/` and four more). Legacy `/posts/<slug>` and bare `/<category>/<slug>` forms were 308-redirected by the old middleware; they now 404. In Search Console, remove the old sitemap submissions and check Pages, Not found (404) for any of these with impressions; add `_redirects` lines only for ones that have links or traffic (for example `/rss /rss.xml 301`, `/legal/team /team/ 301`).

### P2-10. Small items

- HSTS: `docs/_headers` sets `max-age=31536000`, the live header is `max-age=15552000` (a Cloudflare zone setting wins). Not an SEO factor; relevant only for HSTS preload.
- Heavy HTML: `/credits/` 387 KB and `/` 264 KB (70 cards); everything else under 130 KB (median 93 KB). Both compress to a few tens of KB.
- RSS: 8 conservation posts have no `<enclosure>` image because `static/img/covers/<slug>-og.jpg` does not exist for them (`build.mjs`, `rssImage`).
- `/redlist/#lc` style links (about 1,574, from every species page) point to ids that do not exist on `/redlist/`; a script (`data-rl-map` in `src/js/site.js`) forwards them, and the audit counts them as handled. Crawlers ignore fragments, so no SEO effect.
- `docs/` contains 7,194 files; Cloudflare Workers Free allows 20,000 files per Worker version and 25 MiB per file (https://developers.cloudflare.com/workers/platform/limits/, fetched today), so there is room, but the 6,097 image files are the part that grows.
- `/favicon.ico` returns 404 (live). Google uses the `<link rel="icon">` (a 48 px PNG, present), but many other clients still request `/favicon.ico`; add a copy to `static/` if you want quiet logs.

## 4. Live checks (curl, 2026-12-22, generic user agent)

15 sample pages (home, 3 listings, 6 species articles across all 5 categories, 1 story, `/latest/`, `/about/`, `/legal/privacy/`, `/search/`, one old redirect page): all **HTTP 200, 0 hops, no `X-Robots-Tag`**, content-type `text/html`, `Cache-Control: public, max-age=0, must-revalidate`, `cf-cache-status: HIT`.

| Asset | Cache-Control | Encoding when `Accept-Encoding: br, gzip` |
|---|---|---|
| HTML (`/`) | `public, max-age=0, must-revalidate` | br (33 KB for a 264 KB page) |
| CSS `/assets/site.c64ff2a4c3.css` | same | br |
| JS `/assets/site.0fa9d42674.js` | same | br |
| WebP, AVIF, JPG | same | none (already compressed) |
| Font `anton-latin-400.woff2` | `public, max-age=31536000, immutable` | none |
| `icons.svg`, `manifest.webmanifest`, `sitemap.xml`, `robots.txt`, `rss.xml`, `search-index.json` | same as HTML | br |
| `sw.js` | `no-cache` | br |

Redirect chain checks (no `-L`, each hop followed by hand):

| Request | Result |
|---|---|
| `http://www.wildlifeuniverse.org/` | 301 to `https://www.wildlifeuniverse.org/`, then 200 (1 hop) |
| `http://wildlifeuniverse.org/` | 301 to `https://www.wildlifeuniverse.org/` (1 hop, protocol and host in one step) |
| `https://wildlifeuniverse.org/` | 301 to `https://www.wildlifeuniverse.org/` (1 hop) |
| `http://` and `https://` apex `/animals/mammals/` | 301 to `https://www.wildlifeuniverse.org/animals/mammals/` (1 hop) |
| `https://www.wildlifeuniverse.org/animals` and `/animals/mammals` | 307 to the slash form (1 hop) |
| `/animals/index.html`, `/index.html`, `/animals//`, `/sitemap`, `/404.html` | 307 (1 hop) |
| `/Animals/`, `/rss` | 404 |
| `/this-page-does-not-exist-xyz/`, same without slash, `/img/not-a-file-xyz.webp` | **404**, body is the site's 404 page, no `X-Robots-Tag` |
| `/insects/cnidaria/acropora-coral/`, `/brain-coral/`, `/flower-pot-coral/` | 200 with meta refresh (P1-1) |

Live `robots.txt` and `sitemap.xml` are byte-identical to `docs/`. The live home page equals `docs/index.html` except for one Cloudflare-injected script before `</body>`.

## 5. Checks that ran and found nothing

(P-levels are the audit's default for that class.)
P0: missing or multiple `<title>`, missing canonical, multiple canonicals, non-absolute or non-www canonical, canonical target not in `docs/`, broken internal link, missing image file, sitemap URL not in `docs/`, non-canonical sitemap URL, noindex or redirect page in sitemap, JSON-LD parse error, redirect page whose target is missing.
P1: duplicate titles, missing descriptions, canonical not self, canonical not in sitemap, wrong h1 count, empty headings, images without alt attribute, linked images without a name, first content image lazy-loaded, no-trailing-slash/`http://`/non-www internal links, links to redirect pages, empty-name links, orphans, sitemap duplicates, sitemap/canonical mismatch, indexable page missing from sitemap, JSON-LD without `@context`, Article properties missing, broken Article image URLs, date order, breadcrumb inconsistencies, missing `lang`, bad viewport, `og:url` mismatch, missing og:image file, redirect page without canonical or with the wrong one, redirect chains, articles under 600 words, identical or near-identical article openings, mixed content.
P2: short titles, short descriptions, heading skips, `/index.html` links, generic anchor text, hreflang (none), missing OG/Twitter tags, wrong og:image dimensions, og:image under 1200 px, listings under 5 items, missing width/height, FAQ text not visible on the page, pages without JSON-LD (other than the utility pages).

## 6. What was not verified

- Search Console data (indexed, excluded, crawl stats), Core Web Vitals field data, and whether Googlebot is served the same HTML (Cloudflare Bot Fight Mode). Run URL Inspection on one article, one listing and one old URL.
- Rich Results Test and Schema.org validator on live URLs (see `notes/seo/02-structured-data.md` section 8).
- Real LCP and total transfer per page (the image findings are file sizes, not measured loads).
- Backlinks to old URLs (needed to decide how many legacy redirects are worth adding).
- Duplicate-content tests treated listing cards as items, not text; article shingle tests used the first 300 words of the article body only.
