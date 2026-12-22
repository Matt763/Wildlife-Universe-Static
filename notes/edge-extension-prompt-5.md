# Edge extension, round five: can Google and Bing reach the site? (read-only checks)

Paste everything below the line into the Edge agent. It works in the owner's signed-in browser. It must NOT change any setting, delete anything or submit any form except the "Test live URL" and "Request indexing" buttons named below. If a step needs a change, stop and report it.

---

You are checking the live site https://www.wildlifeuniverse.org for search-engine access. The site runs on Cloudflare (Workers static assets, free plan) with Bot Fight Mode on. We need proof that Googlebot and Bingbot are not being challenged or blocked, and a view of how Google sees the site after a large SEO update (22 December 2026). Report facts exactly as shown on screen. Do not guess. If a screen is not available, say so.

## A. Google Search Console (property for wildlifeuniverse.org; use the Domain property if there is one, otherwise the www URL-prefix property)

1. URL Inspection: inspect each URL below. For each one, record: "URL is on Google" or not, "Page indexing" status and reason, "Crawl allowed?", "Page fetch" result, "Indexing allowed?", "User-declared canonical" and "Google-selected canonical", the date of the last crawl, and whether "Rich results" or "Breadcrumbs" or "Article" items are detected.
   - https://www.wildlifeuniverse.org/
   - https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/
   - https://www.wildlifeuniverse.org/animals/mammals/meerkat-2/
   - https://www.wildlifeuniverse.org/birds/basal/rowi/
   - https://www.wildlifeuniverse.org/animals/
2. For the first three URLs press "TEST LIVE URL". Record: "URL is available to Google" yes or no, the HTTP response code, and under "View tested page" > "More info" whether any resource shows "Blocked" or "Other error". This is the key test: a Cloudflare challenge page would show here as a failed fetch or a 403.
3. Old address test: inspect https://www.wildlifeuniverse.org/birds/basal/okarito-kiwi/ . Expected: it redirects (301) to /birds/basal/rowi/. Record what Google reports ("Page with redirect" is the good answer).
4. Press "REQUEST INDEXING" on these four only: the home page, the monarch butterfly page, the meerkat-2 page, the rowi page. Record the message shown.
5. Sitemaps: open Sitemaps. Record the status, "Last read" date and "Discovered pages" for https://www.wildlifeuniverse.org/sitemap.xml . If it is older than 22 December 2026, press nothing, just report the date.
6. Pages (Page indexing report): record the counts for "Indexed" and "Not indexed" and the full list of "Why pages aren't indexed" reasons with their counts. Click any reason that shows more than 5 pages and copy 3 example URLs for it. Say especially whether any reason mentions "Blocked by robots.txt", "Server error (5xx)", "Soft 404", "Redirect error", "Duplicate" or "Crawled, currently not indexed".
7. Experience > Core Web Vitals (mobile and desktop): record the counts of Good, Need improvement and Poor URLs, or "not enough data".
8. Enhancements: list every report shown (for example Breadcrumbs, FAQ, Sitelinks searchbox) with its valid and invalid counts. FAQ and Sitelinks searchbox markup was removed on purpose, so a drop to zero there is expected.
9. Security and manual actions: record whether "Manual actions" and "Security issues" say "No issues detected".
10. Settings > Crawl stats: record total crawl requests of the last 90 days, the response breakdown (by response: 200, 301, 404, 403, 5xx) and the average response time. A large share of 403 or 5xx would be a problem: report the numbers.

## B. Cloudflare dashboard (zone wildlifeuniverse.org) READ ONLY

1. Security > Events (or Security Analytics): set the filter to the last 7 days, then look for requests from Googlebot, Bingbot, "Verified bot" categories. Record how many were Allowed, Challenged (Managed or JS Challenge) or Blocked and which rule did it (Bot Fight Mode, WAF custom rule names).
2. Security > Bots: confirm Bot Fight Mode is ON and note whether "Verified bots" are listed as allowed. (Cloudflare's Bot Fight Mode normally lets verified search bots through; we want to see it confirmed in the events.)
3. Security > WAF > Custom rules: list the rule names and their actions. Do not edit.
4. Caching > Configuration: record "Browser Cache TTL" and "Crawler Hints" state. Do not change.
5. Analytics & Logs > Web Analytics (site wildlifeuniverse.org): record visits and page views for the last 7 days, and the top 5 pages.

## C. Bing Webmaster Tools (if the owner is signed in)

1. Open the site wildlifeuniverse.org. Record the sitemap status for /sitemap.xml and the count of submitted URLs.
2. URL Submission or IndexNow: we sent 783 URLs by IndexNow on 22 December 2026 (the key file is https://www.wildlifeuniverse.org/42f36dc1c82f4554041d66b863c4d084.txt). If the IndexNow tab shows submissions, record the counts and any errors.
3. Site Explorer or "Crawl information": record any crawl errors.

## Report format

Reply with three headed sections (A, B, C). For every numbered step write: the step number, what you saw (copy exact wording and numbers), and PASS, FAIL or NOT AVAILABLE. Finish with a list titled "Problems found" ordered by seriousness. Do not include any password, token, cookie or email address in your report.
