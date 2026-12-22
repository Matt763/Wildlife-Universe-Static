# SEO audit 04: content and strategy

Snapshot date: 22 Dec 2026. Lane: content-SEO strategist (one of four audit lanes).
Scope: https://www.wildlifeuniverse.org, 798 built pages (673 articles, 125 other pages), read from `docs/`, `content/`, `src/templates/`, `notes/`.
Nothing in the project was edited. This file is the only thing created.

Owner rules this plan keeps: no invented claims in page copy, byline stays "Wildlife Universe Editorial Team", no analytics beyond Cloudflare Web Analytics, HTML/CSS/JS only. Every suggested rewrite below uses only data already in the site (`posts.json`, the fact-check logs, the article text). No new species facts are proposed anywhere in this file.

How to read the numbers: every figure marked "scripted" was computed over all 673 articles (or all 798 pages) by a script, not by eye. The 51 sampled articles (Appendix A) were read in full for judgement calls. The rewrite and fact-check pipeline is still running (65 articles had no rewrite log and 421 logs had no online fact-check marker on 22 Dec), so counts will move; re-run before acting on any single number.

---

## 0. The ten highest-impact items

| # | Item | Why (source) | Effort |
|---|---|---|---|
| 1 | Make the "Sources & Attribution" lists real hyperlinks, and make the lead-in "We checked the facts in this article against these public sources" true or soften it. Today 0 of 673 sources lists contain a link, 402 have no article-specific source, and only 123 rewrite logs say FACTCHECKED: yes. | Google: trust is the most important E-E-A-T element; external links that cite sources help establish trustworthiness (helpful-content page; links-crawlable page, section 1.2 and 1.8). | Medium. Needs owner decision (section 7, D1). |
| 2 | Fix visible dates and byline. 663 articles share one `updated` date (4 Jul 2026) although rewrites and fact-checks ran 8 to 14 Dec 2026. Mammals, reptiles, amphibians and plants (423 articles) show no byline or date near the top. | Google publication-dates guidance: show the date prominently, keep markup consistent with the visible date (section 1.7). | Low to medium. |
| 3 | Rewrite, fact-check or remove the 6,711 legacy FAQ answers. They bypassed the rewrite brief and fact-check, 63% contain em or en dashes, many carry precise unsourced numbers, and FAQ rich results stopped showing on 7 May 2026. | Google FAQ documentation and 2026 changelog (section 1.5); scaled-content policy (section 1.1). | High (content). |
| 4 | Resolve duplicates and cannibalisation: merge okarito-kiwi into rowi (one 301), re-angle or merge african-safari-experience-2, disambiguate duplicate sponge H1s, cross-link the 5 unlinked profile-and-story pairs. | Google spam policies (thin or repetitive pages), SEO starter guide (section 1.1, 1.8). | Low to medium. Owner HOLD on kiwis. |
| 5 | Title and description rules: common name first, intent words searchers use (facts, habitat, diet, status), retire generic tails ("Complete Guide" and 26 more tails on 216 articles), fix 26 Latin-first titles, rewrite the 167 "Explore/Discover/Learn" descriptions and the 142 descriptions with dashes. | Google title-link and snippet pages (section 1.7). | Low (scripted apply via `tools/apply-meta.py`). |
| 6 | Finish the rewrite queue in priority order: the 11 "IUCN Redlist" label profiles (none has a Physical characteristics or Diet section), the 65 articles with no rewrite log (63 plants plus okarito-kiwi and rowi), then the 421 logs awaiting online fact-check. | Scaled-content policy and the November 2026 core update write-ups (section 1.1, secondary sources). | High. |
| 7 | Replace category and label intro copy that describes content the site does not have (e.g. the Birds intro describes raptors, songbirds and "banding studies"; the site has Basal 51, Waterfowl 30, Song 1). Give every indexable label page real, specific intro text and plain-language H1s ("Mammals", not "Basal"). | No invented claims (owner rule); Google people-first guidance (section 1.2). | Low. |
| 8 | Add a visible, sourced "Quick facts" block and make the taxonomy card and "Also in this genus" and "Related species" modules work on all species pages (272 of 589 articles with a classification list currently get no card). | Internal linking and chunk-friendly structure (sections 1.3, 1.8); supports snippet-style answers. | Medium (template). |
| 9 | Image and Discover hygiene: ImageObject markup with creator, credit and licence from `covers.json`, an image sitemap, replace `og-default.jpg` on 17 articles, add descriptive alt text and file names to the 188 in-body AI illustrations (67 have alt equal to a section heading), stop linking tags to the disallowed `/search/`. | Google image, Discover and image-licence pages (section 1.4, 1.6). | Medium. |
| 10 | Distribution and measurement: IndexNow key file plus a build-time ping script (Cloudflare Crawler Hints will not fire for this Worker-served site), Bing Webmaster Tools (import from Search Console), Search Console AI reporting. Do not spend effort on `llms.txt`. | IndexNow docs, Cloudflare Crawler Hints docs, Google AI optimisation guide, Ahrefs study (section 1.3, 1.9). | Low. |

---

## 1. Part A: current guidance (2026) and what it means here

Primary Google pages are cited with URLs. Third-party reporting is labelled "secondary". Anything that is practitioner folklore rather than a Google statement is labelled "heuristic".

### 1.1 Spam policies, scaled content, site reputation, expired domains

- Spam policies: https://developers.google.com/search/docs/essentials/spam-policies
  - Scaled content abuse: generating many pages primarily to manipulate rankings without adding value for users. The policy text names "using generative AI tools or other similar tools to generate many pages without adding value for users" as an example. The method of production is not the test; the lack of value is.
  - Site reputation abuse: third-party content hosted on a site to exploit the host's ranking signals, with little or no first-party oversight. Not applicable to this site as long as every page is the owner's own. See risk R7 for the one place to confirm (tourism posts).
  - Expired domain abuse: not applicable unless the domain was bought after expiry and repurposed. The owner should confirm that is not the case (one line, section 7, D14).
- Search Essentials: https://developers.google.com/search/docs/essentials (technical, spam and key best practices; eligibility, not ranking).
- Quality rater guidelines (Jan 2025 revision, secondary summary): raters are told to give the lowest rating where all or nearly all main content is auto- or AI-generated with little added value. https://searchengineland.com/google-quality-raters-content-ai-generated-lowest-quality-454161
- Core update reporting for 2026 (secondary, percentages unverified, treat as direction only):
  - Marie Haynes, Search Engine Journal, 9 Dec 2026: the November 2026 core update hit scaled and commodity content; pages that answered immediately survived better; recovery is reported to take months. https://searchenginejournal.com/november-core-update-hit-scaled-and-commodity-content-patterns-from-30-sites/600622
  - Glenn Gabe, 10 June 2026, May 2026 core update (21 May to 2 June): scaled low-quality AI content was hit, and losses in Google carried into AI Overviews and other AI platforms. https://www.gsqi.com/marketing-blog/core-roars-back-google-may-2026-core-update-analysis/
  - Reporting on the March 2026 update is inconsistent (spam vs core). Not relied on here.

What it means here: this is a 673-article, 3.49 million word site written with AI assistance (disclosed in `/legal/eeat/` as "may be used"). That is exactly the profile the policy and the 2026 updates examine. The defence is not hiding the process; it is demonstrable per-page value (verified facts, sources a reader can open, a unique angle, original structure per species) and honest labelling. Sections 3 and 5 turn this into actions.

### 1.2 People-first content and E-E-A-T for nature and science

- Creating helpful content: https://developers.google.com/search/docs/fundamentals/creating-helpful-content
  - Framed as Who, How and Why. Google asks whether it is clear who created the content, how it was created, and why. For automation or AI, disclose where readers would reasonably ask "how was this created?". Bylines are encouraged where readers expect them. Fabricated creator profiles are deception.
  - Trust is described as the most important of the E-E-A-T elements. E-E-A-T is not itself a ranking factor; it is the framework the quality systems try to reflect.
  - Warning signs listed: content produced in volume with little effort, unreviewed generative AI text, changing dates to look fresh.
- Nature and science specifics (my reading, not a Google rule): the signals a reader and a rater can check are (a) named or clearly described accountable body, (b) sources that can be opened (IUCN assessment, a peer-reviewed paper, a national park or agency page), (c) an "as of" date for status and population figures, (d) a visible correction route, (e) first-hand material where it exists.
- Org bylines are allowed: Google's Article structured data page accepts an Organization as `author` and asks that `author.url` identify the author uniquely (https://developers.google.com/search/docs/appearance/structured-data/article). The site already does this (`/team/`). The weakness is not the Organization byline; it is that `/team/` names no people and there is no corrections log.

### 1.3 AI Overviews, AI Mode, generative citation, llms.txt

- AI optimisation guide: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
  - No special markup, structured data, `llms.txt` or Markdown version is required. No ideal page length; chunking text for AI is not required. Being indexed and snippet-eligible is the eligibility condition. Google recommends unique, non-commodity content, first-hand experience, accuracy and freshness, and good images and video. Spam policies, including scaled content abuse, apply.
- AI features and your website: https://developers.google.com/search/docs/appearance/ai-features (query fan-out; Search Console reporting for generative AI performance).
- Older blog (21 May 2025), flagged by Google as potentially outdated: https://developers.google.com/search/blog/2025/05/succeeding-in-ai-search
- `llms.txt` (be sceptical):
  - Google's guide says Google Search ignores it. SERoundtable, 16 June 2026: https://www.seroundtable.com/google-llms-txt-files-hurt-help-41512.html
  - Mueller, June 2025, "no AI system currently uses llms.txt": https://www.seroundtable.com/google-llms-txt-39607.html
  - Ahrefs study, 15 June 2026: 28% of 137K domains publish one; 97% of those received zero requests in May 2026; retrieval bots barely fetch it. https://www.ahrefs.com/blog/llmstxt-study/
  - Verdict: no evidence any search or answer engine uses it. Skip it. If the owner wants it for goodwill, it is a 20-minute static file and costs nothing, but it should not appear in any plan as a growth lever.
- Heuristic (not a Google statement): answer-first intros and clear question-and-answer sections make a page easier to quote. Google's own guide says "optimizing for generative AI search is optimizing for the search experience", so the practical test is the same as for people: does the first screen answer the query.

### 1.4 Discover (evergreen nature content)

- Discover documentation: https://developers.google.com/search/docs/appearance/google-discover
  - Large, representative image at least 1200 px wide (over 300,000 pixels) and `max-image-preview:large` (already present on indexable pages). Do not use a logo as the preview image. Avoid clickbait titles. Older, helpful content can appear. Discover has its own manual actions.
- February 2026 Discover core update (first Discover-only update): favoured local relevance, less sensational or clickbait content, more original, in-depth, timely content from expert sites. https://developers.google.com/search/blog/2026/02/discover-core-update
- Fit with this site: 655 of 673 articles have a 1200x630 `-og.jpg` (good). 17 articles fall back to the generic `/img/og-default.jpg` (a site-wide image, which defeats the "representative image" rule) and 1 uses a 1280 px webp. 150 articles have a hero source photo under 1200 px wide (94 under 800 px), so the og image for those pages may be upscaled; check a sample for blur before relying on it for Discover. The old-style description openers ("Discover the Deodar Cedar ...", "Willow Oak ... is a botanical marvel") are the clickbait-adjacent wording Google says to avoid.

### 1.5 Structured data: FAQ, Article, breadcrumbs

- FAQ: https://developers.google.com/search/docs/appearance/structured-data/faqpage. FAQ rich results stopped showing from 7 May 2026 (Google documentation entry of 15 June 2026 citing the May 2026 changelog; also https://www.seroundtable.com/google-drops-faq-rich-results-41298.html). The 2023 restriction to government and health sites came first: https://developers.google.com/search/blog/2023/08/howto-faq-changes. The markup is harmless but produces no visible result. It is about 9 KB of JSON-LD per page (sampled 80 pages, average 9,024 bytes, against an average page of about 97 KB).
- Article: https://developers.google.com/search/docs/appearance/structured-data/article. Already emitted correctly (Organization author with url, `dateModified`).
- Breadcrumb: https://developers.google.com/search/docs/appearance/structured-data/breadcrumb. Already emitted on articles and listings. Shown on desktop.
- The visible FAQ section is still useful to readers and for query coverage. The question is quality, not markup (section 3, F3).

### 1.6 Image SEO

- Google Images guidance: https://developers.google.com/search/docs/appearance/google-images. `<img src>` elements, descriptive file names, alt text "the most important attribute", images near relevant text, stable URLs, AVIF and WebP supported.
- Image licence metadata: https://developers.google.com/search/docs/appearance/structured-data/image-license-metadata. ImageObject needs `contentUrl` plus at least one of `creator`, `creditText`, `copyrightNotice` or `license`; `license` is required for the Licensable badge; `acquireLicensePage` is recommended; the markup goes on the page where the image appears (or use IPTC embedded metadata).
- Image sitemaps: https://developers.google.com/search/docs/crawling-indexing/sitemaps/image-sitemaps. `image:image` and `image:loc`, up to 1000 images per URL. Google removed the caption, title, licence and geo tags from the extension.
- Site facts: hero images are real Wikimedia Commons photos with licences recorded in `covers.json` (601 entries: CC BY-SA 3.0 176, CC BY-SA 4.0 154, public domain 83, CC BY 2.0 54, others). Per-article credit lines were removed by the owner; credits live on `/credits/` (742 rows). The page has no ImageObject credit or licence markup and the sitemap has no image extension, so no machine-readable credit exists anywhere. The 26 articles with in-body images (188 figures) use AI illustrations, all captioned "AI-generated illustration", with file names like `bulk-1778382910819-a5g1pn.webp` and alt text copied from the nearest heading (67 of 188 have alt identical to an H2, e.g. alt "Introduction", alt "Scientific Classification").

### 1.7 Titles, descriptions, dates, sitemaps

- Title links: https://developers.google.com/search/docs/appearance/title-link. No length limit, but long titles are truncated; titles should be unique and avoid boilerplate; Google rewrites titles that do not describe the page; the first `<h1>` is a signal for the main title.
- Snippets: https://developers.google.com/search/docs/appearance/snippet. Unique descriptions; for database-driven sites Google may generate snippets from page data.
- Publication dates: https://developers.google.com/search/docs/appearance/publication-dates. Show the date visibly and prominently with a label; `datePublished` and `dateModified` should match the visible date.
- Sitemap `lastmod`: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap. Used only if consistently and verifiably accurate; `priority` and `changefreq` are ignored.
- Heuristic: about 60 characters for titles and 150 to 160 for descriptions are editing targets, not Google rules (truncation is by pixel width).

### 1.8 Internal links, clusters, breadcrumbs, URLs, pagination

- Crawlable links: https://developers.google.com/search/docs/crawling-indexing/links-crawlable. Descriptive anchor text; every important page needs at least one link to it; external links that cite sources help establish trustworthiness.
- URL structure: https://developers.google.com/search/docs/crawling-indexing/url-structure. The site's `/<category>/<label>/<slug>/` is clean and stable; keep it.
- Pagination: https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading. `rel=prev/next` is no longer used; each page needs its own URL and a self-referencing canonical, never canonical to page 1; paginated pages may share titles and descriptions. The site already does self-canonical pagination (24 per page, `/animals/` has 9 pages), so nothing to fix.
- SEO starter guide: https://developers.google.com/search/docs/fundamentals/seo-starter-guide.
- Topic clusters: no Google page prescribes a "pillar and cluster" structure; it is a heuristic. What Google does state is that links help discovery and context. For taxonomy-heavy content like this, genus, family and habitat clusters are a natural, honest way to give pages context (section 2.8).

### 1.9 Bing and IndexNow

- IndexNow: https://www.indexnow.org/documentation and https://www.indexnow.org/faq. Free. A key file `<key>.txt` at the site root proves ownership. Submit one URL by GET or up to 10,000 by POST. Submit only changed, new or deleted URLs. Participating engines include Bing, Naver, Seznam, Yandex, Yep and Amazon; Google does not participate.
- Cloudflare Crawler Hints (https://developers.cloudflare.com/cache/advanced-configuration/crawler-hints/) sends IndexNow hints only for cache-MISS events on cached content. HTML is not cached by default, no hint is sent where a Worker route matches, and moved or deleted pages are not reported. This site is a Cloudflare Worker with static assets, so Crawler Hints is not a dependable route.
- Practical route for this static site: put `<key>.txt` in `docs/` (copied as a static asset), and add a build-step script (Node, no dependencies) that diffs the new `docs/` sitemap against the previous build and POSTs changed URLs. No third-party script is added to pages, so the "no analytics beyond Cloudflare Web Analytics" rule is untouched.
- Bing Webmaster Tools AI Performance report (public preview 10 Feb 2026; Intents, Topics and Citation Share added June 2026): https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview and https://blogs.bing.com/search/June-2026/New-AI-Visibility-Insights-in-Bing-Webmaster-Tools-Intents-Topics-Citation-Share-Compare. Sites can be imported from Search Console. Verify by DNS TXT record rather than a meta tag or script, so no page change is needed.
- Cloudflare Workers static assets support a `_redirects` file with real 301s (limit 2,000 static rules): https://developers.cloudflare.com/workers/static-assets/redirects/. The 72 existing redirects are meta-refresh stubs with noindex and canonical. Real 301s pass signals more reliably and are the right tool for the merges in F4. (Technical lane to confirm the Worker config.)

### 1.10 Keyword, title and intent patterns for species pages

Evidence from three live SERP checks only (hellbender, dhole, spicebush): results were Smithsonian National Zoo, National Wildlife Federation, state wildlife agencies, USFWS, extension services, National Geographic, Animal Diversity Web, San Diego Zoo and Wikipedia. Head terms for well-known species are held by authoritative institutions. Realistic targets are long-tail and angle queries, comparisons, travel and "where to see" queries, plant and invertebrate niches, and completeness across a taxon (genus, family, habitat). Heuristics (not Google statements, not measured on this site):

- Intent types for a species page: informational "what is / facts", "where does it live", "what does it eat", "how long does it live", "is it dangerous", "is it endangered", and comparison "X vs Y". Transactional intent mostly does not apply, except tourism posts ("where to see X").
- People Also Ask and featured snippets are generated by Google from the page, cannot be marked up, and can be controlled with `nosnippet` and `max-snippet` (https://developers.google.com/search/docs/appearance/featured-snippets). A short, direct definition near the top and question-style H2 or H3 headings with a one or two sentence answer first are the usual formats; table and list answers suit comparisons and "types of".
- Measured on this site's FAQ questions (scripted): lifespan 79%, habitat 77%, status 72%, diet 67%, danger 48%, compare 43%, speed or ability 24%, size 20%, naming 17%. Size and naming are the two high-intent gaps.

### 1.11 Not verified

- Third-party core-update percentages. No Search Console data for this site was available to me, so I cannot say which queries or pages are currently winning or losing. Baseline it before changing anything large (section 7, D15).
- Whether Google treats the `/legal/eeat/` wording as sufficient disclosure. Google gives no template.

---

## 2. Part B: what the site looks like today

### 2.1 Method

- Parsed all 798 built pages into one table (title, description, canonical, robots, H1, H2/H3, intro, FAQ, tables, images, sources, links, rail modules).
- Read 51 articles in full across all five categories plus the Posts category (Appendix A), and all listing pages, the home page and `/about/ /team/ /contact/ /credits/ /legal/eeat/ /legal/fact-checking/`.
- Cross-checked against `content/posts.json`, `content/categories.json`, `content/site.json`, `content/covers.json`, `content/redirects.json`, `notes/rewrite-log/*.md` (608 logs), and `notes/specs/2026-12-08-article-rewrite-brief.md`.
- Text overlap between same-species pairs used 6-gram Jaccard similarity.

### 2.2 Corpus (scripted)

| Fact | Value |
|---|---|
| Pages parsed | 798 (673 articles, 125 other) |
| Articles by category | plants 243, animals 204, birds 82, posts 73, invertebrates 61, insects 10 |
| Words | 3,485,863; median article 5,124 to 5,300 words (about 22 minutes) |
| H2 per article | median 16; none below 9 |
| noindex pages | 14: `/birds/song/`, 10 insect-order listings, `/posts/why-questions/`, `/newsletter/`, `/search/` |
| Duplicate titles / duplicate descriptions | 0 / 0 (good) |
| Rewrite logs | 608 logs; 65 articles with no log (63 plants, okarito-kiwi, rowi) |
| Fact-check marker | FACTCHECKED yes 123, partial 51, no 13, none recorded 421 |
| Logged corrections | about 184 "corrected to" lines across 126 logs; about 352 "confirmed" lines |
| Fact-check URLs recorded in logs | 429 URLs across 152 logs (en.wikipedia.org 36, datazone.birdlife.org 18, iucn.org 11, fws.gov 10, pmc.ncbi.nlm.nih.gov 10, iucnredlist.org 9, nationalgeographic.com 9, guinnessworldrecords.com 6) |

### 2.3 Titles and descriptions (scripted unless noted)

- Titles over 60 characters: 151 (22%); over 65: 66; over 70: 0 (the builder caps at 70). Only 9 titles carry "| Wildlife Universe".
- Generic tails: 27 repeated tails cover 216 articles. "Complete Guide" 39, "Complete Species Guide" 23, "Biology & Conservation" 21, "Biology, Ecology & Conservation" 19, and so on. 122 titles say Complete, Species Guide or Profile.
- Word presence in titles: ecology 209, guide 198, biology 169, conservation 126, facts 44, habitat 35, status 8, lifespan 1, diet 0. The words searchers use for species (facts, habitat, diet, lifespan, status) are rare; the words the site uses (ecology, biology) are academic. Heuristic, verify in Search Console.
- 430 titles contain "(Latin name)" after the common name (good pattern). 26 titles start with the Latin binomial instead of the common name, e.g. `hippopotamus` "Hippopotamus amphibius: Biology, Ecology & Conservation", `calendula` "Calendula officinalis: Botany, Ecology & Medicinal Uses", and several sponge pages.
- Spelling: "Behavior" 35 titles, "Behaviour" 21 titles. One spelling per site.
- Odd title: `habitat-restoration-techniques` is "Habitat Restoration Techniques | Wildlife Universe": the bare topic name plus the brand, with no hook or intent words, although its description is a good rewritten one.
- Descriptions: median 152 characters; 156 over 155; 42 over 160 (plants 117 of 243 over 155). 167 open with Explore, Discover or Learn; 142 contain an em or en dash (the rewrite brief bans dashes and those openers). 583 of 600 species descriptions contain the common name.
- Best pattern on the site (the 10 insect articles and rewritten pages): the description states one concrete finding from the article, then what the page covers. Example (insects): "In field tests, pollinators flew to orchid mantises more often than to real flowers. See how this mantis hunts and why females dwarf males." (139 characters, no dash). Weak old-style examples: `willow-oak` "Willow Oak (Quercus phellos) is a botanical marvel...", `deodar-cedar-2` "Discover the Deodar Cedar... Read the full guide.", `okarito-kiwi` "An in-depth ornithological portrait... remarkable conservation programme".
- Home page: title 68 characters, description 171 characters, visible H1 is `sr-only` (hidden), 25 H2s. Home-card excerpts for unrewritten articles still carry old wording, e.g. `gemmifera-acropora`: "...a photosymbiotic ecosystem engineer whose nematocyst-armed...".

### 2.4 Headings and intros

- Every article has exactly one H1, and it is the common name only (good for matching queries; but compare section 2.9 for duplicate H1s).
- Template sameness (scripted): 528 of 600 species articles contain all five fixed H2s (Scientific Classification, Physical characteristics, Threats and conservation, Unique and rare facts, Conclusion). 593 of 600 have an H2 literally called "Introduction". All 22 conservation posts share one 11-H2 skeleton ("The problem / Root causes / The impact / The science behind it / A real-world case study ..."). 22 of 50 tourism posts use "... at a glance". Generic H2 counts: Sources & Attribution 673, Conclusion 672, Introduction 628, Scientific Classification 589, Physical characteristics 557, Unique and rare facts 513, Threats and conservation 506. 57 articles still have the old "&" and Title-Case H2 style.
- Section order differs by layout (scripted): "Sources & Attribution" comes before "Conclusion" in birds (81 of 81 that have both), insects (10), invertebrates (61) and plants (242 of 243), 394 articles in all; in animals (204) and posts (73) "Conclusion" comes first.
- Intros: median 43 words, hook-first. In species articles, 409 first sentences name the species without an "is a / an" definition; 114 have one. The best rewritten pages (insects, tiger, elephants) open with a specific, checkable fact and name the species and its group within the first two sentences. That is the pattern to keep and to make universal.
- The 11 articles labelled "IUCN Redlist" (tiger, amur-leopard, cross-river-gorilla, african-forest-elephant, hawksbill-turtle, javan-rhinoceros, kakapo, philippine-eagle, saola, sumatran-orangutan, addax) use analysis-style H2s ("Population dynamics", "Genetic diversity concerns", "Future extinction risk modelling"). None of the 11 has a Physical characteristics or Diet H2 (scripted), and only tiger has a breeding section ("Population and breeding"). These are some of the highest-demand species on the site and the least complete as profiles.
- Key facts: only mammals and herps show a "Quick facts" bar (habitat, IUCN status, genus, reading time). There is no sized key-facts block (size, weight, lifespan, diet, range) on any layout. The rail "At a glance" card has IUCN, scientific name, group, habitat, reading time and Updated.
- Taxonomy: 589 articles have a classification list; the taxonomy card ("Also in this genus") renders for only about 317 because the parser misses rows such as Superorder, Division, Common Names, Authority. 272 articles therefore lose the card and its cluster links.

### 2.5 FAQ (scripted)

- 671 of 673 articles have a FAQ (missing: `superb-starling`, `why-elephants-do-wallowing`). 6,711 Q&As; median answer 98 words (47% over 100); average sentence length 23 words.
- 4,234 of 6,711 answers (63%) contain em or en dashes. They live in `posts.json`, were outside the rewrite brief, and only 6 rewrite logs mention "faq".
- Example of the quality risk (flag for verification, not a verdict): `african-bush-elephant` FAQ says the largest ever was "shot in Angola in 1974" and "weighed approximately 10,400 kilograms". Smithsonian Archives record the famous Fenykovi bull as shot on 13 Nov 1955 in the Cuando River region of Angola (https://siarchives.si.edu/collections/siris_sic_818); a secondary report (IFLScience) says Guinness attributes the record to a different Angolan bull shot in Nov 1974. The FAQ may be conflating two records. It also says "100 to 500 people per year" with no source. `king-eider` FAQ gives population, dive-depth and migration-distance ranges and a navigation sentence ("Earth's magnetic field, solar compass, star patterns, and learned coastal landmarks") with no source.
- Question openers repeat ("How does the...", "What does the...", "What is the difference...", "How long does a..."). Only 7 exact-duplicate questions across pages (fine).

### 2.6 Sources, dates, E-E-A-T surfaces

- Sources: every article has a "Sources & Attribution" section, but 0 of 673 contain a hyperlink (0 external links in prose overall). 402 of 673 list no article-specific source, only database names. Wikipedia is listed in 665, IUCN about 579, EOL 569, iNaturalist 549, GBIF 469, ITIS about 580. The lead-in "We checked the facts in this article against these public sources:" is on all of them; the rewrite brief tells writers to keep names without links and keep that line.
- Dates: all 663 older articles share one `published` month (May 2026, spread over 4 to 30 May) and one `updated` date (2026-07-04). The 10 insect articles are published 2026-12-19 with `updated` equal to `published`, so they show no "Last updated" note. The sitemap has `<loc>` only (no `lastmod`).
- Byline and date visibility (scripted, checked within the first 3,500 characters after the H1): "Editorial Team" appears near the top in birds (82 of 82), insects (10), invertebrates (61), posts (73), fish (13) and the IUCN Redlist label (11). It is absent in mammals (0 of 71), reptiles (0 of 72), amphibians (0 of 37) and plants (0 of 243), 423 articles in all (confirmed by eye on `dhole`). On those pages the date appears only in the rail "Updated" and the bottom note.
- Policy pages: `/legal/eeat/` (updated 22 Dec 2026) says "Drafting tools, including AI assistance, may be used, and the editorial team is responsible". `/legal/fact-checking/` says species facts are checked against public references. `/team/` names no people ("Individual authors are not named on the page"). There is no corrections log, only a mailto per article. `/about/` and `/team/` have generic titles ("About | Wildlife Universe", "Editorial team | Wildlife Universe"). No legal or about page contains medical-advice wording (searched `/legal/*` and `/about/` for "medical advice", "not medical", "health professional", "physician": no match).
- Health wording: 417 of 673 articles mention medicinal, antibacterial or similar uses in body text (loose pattern, includes "cure"); only 9 contain a medical-advice style disclaimer sentence; 28 titles or descriptions use health words. Examples in descriptions: `feverfew` "...proven use in migraine prevention", `lemongrass` "...cuisine, medicine, and ecosystems", `ginger` "...5,000-year medicinal history". These are claims about human health on a site with no linked medical source (see R8).

### 2.7 Images (scripted)

- Hero: cutout image per article with alt "Common name (Scientific name)" and a `-665.webp` or `-1280.webp` file named from the slug (good). Decorative habitat plate has `alt=""` and `aria-hidden` (correct).
- In-body: 26 articles (24 animals, 1 bird, 1 post) have figures, 188 in total, 17 to 18 per article on the biggest pages (polar-bear, cheetah, giant-panda, mountain-gorilla, reticulated-python, king-cobra, galapagos-giant-tortoise, gila-monster, chinese-giant-salamander). All 188 are captioned "AI-generated illustration" (honest). None has a descriptive caption. File names are `bulk-<timestamp>-<id>.webp`. 67 have alt equal to an H2 heading. Alt text that says "Scientific Classification" for an illustration does not describe the image.
- Open Graph: 655 articles use `/img/covers/<slug>-og.jpg` at 1200x630. 17 use `/img/og-default.jpg`: variegated-tinamou, flower-pot-coral and 15 sponge pages (mediterranean-sponge, raspberry-sponge, red-boring-sponge, red-sea-sponge, strawberry-sponge-2, touch-me-not-sponge, warty-sea-sponge, wood-sponge-2, black-sponge-2, boot-sponge, boring-sponge, common-bath-sponge-3, encrusting-purple-sponge-2, fire-sponge, frill-sponge). 36 covers have an empty `artist` field in `covers.json`.
- `max-image-preview:large` is set on all indexable pages (good for Discover).

### 2.8 Internal linking and clusters (scripted)

- Prose links: median 4 per article (range 0 to 10), about one per 1,200 words. 1,718 prose links go to indexable articles, 867 of them cross-category. 338 of 673 articles receive no prose link from another article (only 4 have zero inbound links from any page, because of the rail and listings). Lowest inbound: superb-starling, periodical-cicada, lord-howe-island-stick-insect, why-elephants-do-wallowing, ocean-pollution.
- Over-concentrated exact anchors: "protected areas" to `/posts/conservation/protected-areas-work/` 250 times; "Apis mellifera" to western-honey-bee 71; "invasive species" to silent-invaders 65; "red foxes" to red-fox 60. Not a penalty by itself, but it spends link slots on one generic page instead of species-specific context.
- Tag links: each article has about 13 tags that link to `/search/?q=`. `/search/` is Disallow in robots.txt and noindex, so the tags are a crawl dead end and carry no topical value.
- Profile and story pairs: 25 pairs; 20 linked in at least one direction. Not linked: gray-wolf and gray-wolf-3, african-bush-elephant and elephant-population-recovery, grizzly-bear and grizzly-bear-3, bengal-tiger and tiger-reserves-in-india, hippopotamus and hippopotamus-3.
- Cluster supply from the classification lists (so no new facts needed): genus groups of 2 or more: 72 (193 articles), 13 with 4 or more (Quercus 6, Crypturellus 6, Anas 6, Pinus 5, Panthera 5, Apteryx 5, Acer 5, Viburnum 4, Naja 4, Ilex 4, Haliclona 4, Dendrocygna 4). Family groups of 2 or more: 93 (447 articles), 38 with 4 or more (Anatidae 30, Rosaceae 20, Pinaceae 19, Phasianidae 17, Tinamidae 13, Cupressaceae 13, Viperidae 11, Fagaceae 11, Lamiaceae 10, Ericaceae 10, Asteraceae 10, Oleaceae 9). Order groups of 4 or more: 41 (Squamata 50, Rosales 34, Anseriformes 30, Carnivora 29, Anura 28, Galliformes 26, Lamiales 25, Pinales 20). The `scientific` field gives different genus counts (Panthera 10, Gorilla 7, Crypturellus 7, Anas 7, Quercus 7, Prunus 6) because it includes posts with mismatched values; use one canonical source (section 4, T6).
- Gaps in coverage visible from the text (species named in italics in 5 or more articles with no profile of their own, counts are articles that mention them, not search demand): Odocoileus virginianus 34, Bombus terrestris 23, Ursus americanus 20, Turdus migratorius 19, Sus scrofa 18, Bombycilla cedrorum 18, Falco peregrinus 17, Procyon lotor 17, Turdus merula 15, Catharus guttatus 13, Buteo jamaicensis 12, Felis catus 12, Corvus corax 11. Batrachochytrium dendrobatidis (chytrid fungus) is mentioned in 34 articles and has no explainer.

### 2.9 Duplicates and cannibalisation

Text overlap between same-species pairs is near zero (6-gram Jaccard 0.004 or lower), so there is no copied body text. The risk is intent overlap: several pages compete for the same species query, and the numbered `-2` to `-5` slugs (69 slugs end in `-N`) hide which page is the profile.

| Cluster | Pages | Problem | Recommendation |
|---|---|---|---|
| Okarito kiwi | `okarito-kiwi` (5,133 words, unrewritten, old style) and `rowi` (7,625 words, unrewritten); both Apteryx rowi | Same species under two names, no rewrite logs, owner HOLD | Merge into one page, title "Rowi (Okarito Kiwi): Apteryx rowi ..." with both names in H1 or first sentence; 301 the other. Owner decision D2. |
| African safari | `african-safari-experience` ("A Complete Guide to Your First Journey") and `african-safari-experience-2` ("From Budget to Luxury") | Share the title head "The African Safari Experience:" | Re-angle one (first-timer vs budget) or merge; make each title distinct. D3. |
| Sponge duplicate H1s | `red-sponge-2` and `red-sponge-3` (Halichondria bowerbanki vs Haliclona tumorosa); `common-bath-sponge-2` and `-3` (Spongia officinalis vs Hippospongia communis) | Identical H1, only the title parenthetical differs | Make H1 carry the distinguishing name or Latin binomial. |
| Gorilla | mountain-gorilla (profile), mountain-gorilla-5 (conservation), mountain-gorilla-3 (Uganda trek), mountain-gorilla-4 (Rwanda trek), protected-areas-work (generic, tagged Gorilla beringei beringei) | 5 pages, one query family | Keep; make titles intent-distinct, link all four to the profile and back; fix the mismatched `scientific` on protected-areas-work. |
| Polar bear | polar-bear, polar-bear-3 (Churchill), arctic-wilderness | Same | Same as above. |
| Tiger | `tiger` (label "IUCN Redlist"), `bengal-tiger` (Mammals), `tiger-reserves-in-india` | Two species-level pages that overlap in query intent | Make the roles explicit: species-wide vs subspecies/regional, cross-link both ways, state it in the first paragraph. D4. |
| Same-species pairs | cheetah / cheetah-5, red-panda / red-panda-2, moose-2 / moose-5, gray-wolf / gray-wolf-3, capybara / capybara-3, hippopotamus / hippopotamus-3, jaguar / jaguar-3, meerkat-2 / meerkat-4, grizzly-bear / grizzly-bear-3, lion / lion-walking-safari-zambia, komodo-dragon / komodo-national-park, asian-elephant / elephant-sanctuaries-..., african-bush-elephant / elephant-population-recovery, african-wild-dog-2 / african-painted-dog, black-footed-ferret / black-footed-ferret-2 | Mostly profile plus travel or conservation story; a few are two profiles of one species | Check each pair: where one is a true second profile (red-panda-2, black-footed-ferret-2, african-wild-dog-2 vs african-painted-dog, moose-2 vs moose-5), merge or differentiate. |
| Also tagged the same species | manta-rays and raja-ampat (Mobula alfredi); orangutan, orangutan-rehabilitation-centers-borneo, habitat-loss-and-wildlife (Pongo pygmaeus) | Mismatched `scientific` field on generic Posts articles creates false groupings and wrong taxonomy cards | Clear `scientific` on generic stories. |
| Why Questions | `/posts/why-questions/` holds one article and is noindex | Fine as is; the article is reachable from elsewhere | Leave noindex until there are at least 4 articles. |

### 2.10 Listing pages, home, static pages

- 111 listing pages carry CollectionPage and BreadcrumbList JSON-LD. Pagination: 24 per page, self-canonical, titles "..., page 2", same description on every page of a series (acceptable per Google). No ItemList markup (no benefit claimed).
- Category pages: H1 is a tagline ("Animals of every kind", "Birds of every feather", "Plants"). `/animals/` has the 235-word intro from `categories.json`; label pages (e.g. `/animals/mammals/`, `/birds/basal/`, `/insects/coleoptera/`) have only a one-line tagline from `site.json`. Label H1s are the bare taxon: "Basal", "Song", "Coleoptera", "Porifera", "Cnidaria". Titles read "Mammals: Animals | Wildlife Universe"; the H2 reads "Mammals: Animals: articles".
- Category intros in `categories.json` describe content that does not exist:
  - Animals: rewilding European bison, Sumatran rhinos, parrotfish and a "documentary crew ... six-month shoot". No such pages.
  - Plants: sundews, lianas, wisteria, strangler figs, epiphytes (none); rhododendron (only japanese-azalea).
  - Birds: Coastal, Raptors, Land birds, Songbirds sections and Cooper's hawk, sandhill cranes, warblers, thrushes, finches, corvids, woodpeckers, parrots, plus "field research, banding studies". The site has Basal 51, Waterfowl 30, Song 1. "Basal" holds guans, grouse, pheasants, quail, tinamous, kiwis, ratites, hoatzin, which is a confusing label for readers.
  - Posts: five strands (How Questions, Why Questions, Tourism, Conservation, Articles). The site has Tourism 50, Conservation 22, Why 1, and no How or Articles.
  - Insects and invertebrates intros are accurate and in the new style.
- Insects: 10 articles, one per order. The 10 order pages are noindex,follow (sound: they would be one-article listings). 72 old `/insects/porifera|cnidaria/` URLs are meta-refresh stubs.
- Home: about 6,162 words, 25 H2s, the visible H1 is hidden with `sr-only`. A visible one-line value statement (what the site is, what it covers, how it is checked) would help both readers and the Who/How/Why test.
- `/redlist/` is paginated (60 per page) with counts CR 34, EN 40, VU 48, NT 31, LC 273, DD 1, NE 173, taken from the site's own `iucn` field.
- Static pages: `/about/` says the Editorial Team writes the articles and that AI illustrations are labelled (good). `/contact/` and `/credits/` (about 14.9k words) are fine. `/team/` names no people.

---

## 3. Deliverable 1: prioritised on-page fixes

Each fix gives the rule, a concrete example from this site, and how to apply it. P0 means do first; P1 next; P2 when convenient. "Scripted" means the existing tooling (`tools/apply-meta.py`, `tools/check-rewrite.py`) can apply or check it.

### P0

**F1. Real, specific, clickable sources.**
- Rule: every article's Sources list names at least the article-specific sources actually used, and each is a link to the page. The lead-in line says "checked" only if the log says FACTCHECKED: yes; otherwise use neutral wording such as "Sources and references for this article:".
- Evidence: 0 of 673 linked; 402 database names only; 429 URLs already recorded across 152 fact-check logs (e.g. IUCN, BirdLife DataZone, USFWS, NPS, NOAA, CITES, UNESCO WHC, PubMed Central). That is ready-made source data.
- How: parse the "## Fact check" URL lines from `notes/rewrite-log/<slug>.md` into a `sources` array in `posts.json` (or a separate `content/sources.json`); the builder renders them as links. For database entries, generate deterministic search or taxon links from the `scientific` field (IUCN Red List species search, GBIF species match, iNaturalist taxa search, POWO for plants, WorldRegisterOfMarineSpecies for marine) at build time, not by hand.
- Conflict: the rewrite brief says to keep sources as plain text. Owner decision D1. In-article prose links stay internal-only; this only changes the Sources section.

**F2. Visible byline and honest dates on every layout.**
- Rule: under the H1 on every layout show "By Wildlife Universe Editorial Team", "Published <date>", "Updated <date>", and, where true, "Facts checked <date>". `dateModified` and the visible "Updated" must be the same value. Do not touch dates to look fresh; set them to when the change really happened.
- Evidence: 663 articles share `updated: 2026-07-04` although they were rewritten 8 to 14 Dec 2026 (rewrite logs carry dates). Mammals, reptiles, amphibians and plants (423 articles) show no byline or date near the top. Insects show no "Last updated" because `updated` equals `published`.
- How: add `rewrittenOn` and `factCheckedOn` to `posts.json` (written by `tools/apply-meta.py` from the logs). `updated` is set to the rewrite date for rewritten articles. Sitemap `lastmod` takes the same value (Google uses `lastmod` only if verifiably accurate, so omit it for pages whose date is unknown).

**F3. FAQ: rewrite, fact-check or remove.**
- Rule: each answer is 30 to 60 words, answer-first, no dashes, only claims that appear (with a source) in the article body or its fact-check log. Delete any FAQ answer that cannot be traced to a source. Add the missing high-intent questions: size (20% coverage) and naming or "also called" (17%) first.
- Evidence: 6,711 answers, median 98 words, 63% with dashes, outside the rewrite and fact-check process. Examples to verify before they stay: `african-bush-elephant` ("shot in Angola in 1974 ... approximately 10,400 kilograms", "100 to 500 people per year"), `king-eider` (navigation sentence, population range).
- How: extend `tools/check-rewrite.py` to lint FAQ entries (dash check, length, no number without a log reference). Start with the top 100 most visible articles, then work down. If time is short, hide the FAQ block (and its JSON-LD) for articles not yet reviewed rather than leave unverified numbers on the page.

**F4. Resolve duplicates and cannibalisation (section 2.9).**
- Rule: one species, one profile page; every other page about that species has a title and first paragraph that name its different job and links to the profile. Merges use a real 301.
- Example titles: profile "Dhole (Cuon alpinus): ..." vs story "Where to see ... in ..." must not share the same lead words. For the kiwi merge, use "Rowi (Okarito Kiwi): Apteryx rowi ..." and keep both names in the intro.
- How: `content/redirects.json` and (preferably) a real 301 in `_redirects`; update autolink targets; check the rewritten page still contains the unique facts of both source pages (only those present in the existing text).

**F5. Category and label intro copy must match the catalogue.**
- Rule: every sentence in a category or label intro names only things the site has. Prefer a computed sentence: "N species profiles, of which X are listed Endangered or worse" generated from `posts.json`, followed by 2 to 3 hand-written sentences about what is actually covered.
- Example fixes: Birds intro should describe Basal (51), Waterfowl (30), Song (1) and what those labels mean; Plants intro should drop sundews, lianas, wisteria, strangler figs, epiphytes; Animals intro should drop European bison, Sumatran rhino and parrotfish; Posts intro should describe Tourism and Conservation only.
- Label page H1: use the plain English name plus the taxon: "Beetles (Coleoptera)", "Sponges (Porifera)", "Waterfowl", "Early-branching birds: tinamous, kiwis, cassowaries, pheasants and relatives (Basal)". Owner decision D8 on renaming `Basal`.

**F6. Titles and descriptions (scripted).**
- Title rule: `{Common name} ({Latin binomial}): {specific hook or intent words}` in 60 characters or fewer where possible, hard cap 70. The tail must be true of the page and not repeated across more than a handful of pages. Where the article has a distinctive angle (as in the insect articles: "Flower Disguise", "Swarms and Phases"), use it; otherwise use the standard intent tail "Facts, Habitat & Status" (only if the page has Habitat and status sections, which 598 of 600 species pages do).
- Examples (no new facts, only reordering and tails):
  - `hippopotamus` "Hippopotamus amphibius: Biology, Ecology & Conservation" becomes "Hippopotamus (Hippopotamus amphibius): Facts, Habitat & Status".
  - `calendula` "Calendula officinalis: Botany, Ecology & Medicinal Uses" becomes "Calendula (Calendula officinalis): Botany, Ecology & Uses" (drops the medical claim from the title until sourced).
  - `warty-sea-sponge` "Warty Sea Sponge (Haliclona viscosa): Complete Guide" becomes "Warty Sea Sponge (Haliclona viscosa): Biology & Habitat".
  - `meerkat-2` ("Meerkat (Suricata suricatta): Complete Species Guide") and `three-toed-sloth` ("Three-toed Sloth (Bradypus variegatus): Complete Guide") were rewritten and have good, specific descriptions, but kept the old generic title tail; the title is the part left behind. Replace each tail with a hook taken from that page's own description or H2s.
  - `deodar-cedar-2` "Deodar Cedar: Sacred Giant of the Himalayan Forests" has no Latin binomial; add it for consistency with the other 430 titles.
  - `habitat-restoration-techniques` "Habitat Restoration Techniques | Wildlife Universe" becomes a descriptive title with the topic angle.
- Description rule: 120 to 155 characters, one sentence stating a checkable fact from the article plus a second saying what the page covers; no Explore, Discover or Learn opener; no dashes; common name present. Apply to the 167 old-style and 142 dash descriptions and the 156 over 155.
- One spelling: choose British or American ("Behaviour" or "Behavior") and normalise the 56 titles.

**F7. Complete the 11 "IUCN Redlist" label profiles.** Add the standard profile sections (Physical characteristics, Diet, Reproduction, Habitat and range) using the same rewrite and fact-check workflow so these species have a complete profile and not only a risk analysis. The `tiger` page currently has H2s such as "Population and breeding", "Will tigers survive? Modelling the ...", "IUCN Red List analysis", but no Physical characteristics or Diet section (scripted); the other ten have no physical, diet or breeding H2 at all.

**F8. Work the rewrite queue by value.** Order: (1) the 11 above, (2) okarito-kiwi / rowi merge and rewrite, (3) the 63 plants with no log, (4) the 421 articles awaiting online fact-check, highest-traffic first (use Search Console once available). Rewrite status is a trust signal as well as a quality one: on a site where most pages are old-style and a minority are new-style, the old-style pages drag the sitewide quality assessment.

### P1

**F9. Quick facts block (sourced).** Rule: show only fields that have a source and date; hide empty fields. Today available without new research: scientific name, IUCN status (with "assessed year" only if the fact-check log has it), group, habitat (from the habitat mapping), reading time. Size, weight, lifespan, diet and range need to come from the fact-check logs or a verified source; do not auto-extract from FAQ text. Example: `dhole` has the IUCN status (EN) and habitat but no lifespan or size in any structured field.

**F10. Taxonomy card and cluster links on all species pages.** Make the parser tolerant of Superorder, Division, Common Names, Authority, Subfamily rows so the card and "Also in this genus" render on the 272 articles without them. Add a family-level fallback when a genus has only one article.

**F11. Fix tag links.** Tags currently link to `/search/?q=` (13 per page, disallowed). Link a tag only when it maps to a real hub (taxon, habitat, status, label); otherwise render as plain text.

**F12. Diversify autolink anchors.** Cap one target at, say, 60 inbound exact-match anchors; for "protected areas" prefer species-specific context links where a species-specific article exists. Raise the 0-inbound floor: the 338 articles with no prose inbound link should get at least one from a same-genus, same-family or same-habitat neighbour.

**F13. Images.**
- In-body AI illustrations: alt text must describe the picture (e.g. "AI-generated illustration of ..." only if what the image shows is correct), or be empty if purely decorative. Do not use the H2 text. File names should reflect content, not `bulk-<timestamp>`. Owner to check each AI illustration for species accuracy before publishing it (see R9).
- `og-default.jpg` on 17 articles: generate a `<slug>-og.jpg` or use the species cutout on a branded background.
- Heroes under 1200 px source width (150): check that the og crop is not upscaled blur; prefer a higher-resolution Commons original where one exists (`covers.json` stores the `original` URL).

**F14. Intent coverage in FAQ and H2s.** Add or surface sections for the intents the site under-serves: size (20%), naming (17%), speed or ability (24%). Use real question H2s only where the page answers them in its first sentences.

### P2

**F15. Latin-first titles** (26 pages): put the common name first.
**F16. Home page:** add a visible H1 and a two-sentence statement of what the site is and how it checks facts (no new claims; draw from `/about/` and `/legal/fact-checking/`).
**F17. `/team/`, `/about/` titles:** "Editorial team and how we work | Wildlife Universe", "About Wildlife Universe: species profiles and conservation stories".
**F18. Section order:** birds, insects, invertebrates and plants put "Sources & Attribution" before "Conclusion" (394 articles); animals and posts put "Conclusion" first. Pick one order (Conclusion, then Sources, is the usual convention) and apply it at template level, not by hand.
**F19. Medical wording:** see R8; add a short neutral line to plant pages that discuss medicinal use.

---

## 4. Deliverable 2: template-level change list

What the builder should generate automatically so the 673 articles do not have to be hand-edited. File hints refer to `src/templates/` and `build.mjs`.

| # | Change | Where | Notes |
|---|---|---|---|
| T1 | Article meta line under H1 on all layouts: By <byline>, Published <date>, Updated <date>, Facts checked <date> (only when `factCheckedOn` exists) | `reader.mjs` and hero layouts (03*-hero-*.css) | Same string feeds `dateModified`. |
| T2 | "Quick facts" block, fields rendered only if present: scientific name, group, IUCN status (+ year if known), habitat, range, size, lifespan, diet, each with a source id | `reader-rail.mjs` and a new component | New optional `facts` object per post; empty fields not rendered. |
| T3 | "Sources" block with links, grouped "Species databases" (generated from `scientific`) and "Article sources" (from `sources` array); lead-in text depends on `factChecked` | `article.mjs`, `reader.mjs` | Needs D1. |
| T4 | "How this page was made" line: one fixed sentence tied to the policy page (drafting with AI assistance, review by the editorial team, facts checked on <date> against listed sources) | `reader.mjs` | Only claim what the logs show. Link to `/legal/fact-checking/`. |
| T5 | "Related species" module generated by taxonomy: same genus, else same family, else same order or habitat, max 6, different from rail "More like this" | `reader-rail.mjs`, `src/lib/data.mjs` | Needs one canonical taxonomy field (T6). |
| T6 | Canonical taxonomy: parse the Scientific Classification list tolerantly (all rank names) into `genus`, `family`, `order`, `class`, `common names` fields at build time; use it for taxonomy card, related species, hub pages | `src/lib/data.mjs` | Fixes the 272-article gap; stops posts with mismatched `scientific` from forming false groups. |
| T7 | Genus and family hub pages (indexable only if at least 4 members and with a computed intro; otherwise noindex,follow) | new `hub.mjs` | See opportunity O3. Avoid thin pages. |
| T8 | Category and label intros: computed counts and IUCN breakdown plus hand-written copy per label; plain-language H1 and `<title>` ("Mammals: species profiles", not "Mammals: Animals") | `listing.mjs`, `site.json` | Fix "Mammals: Animals: articles" H2. |
| T9 | Tags: link only when mapped to a hub; plain text otherwise | `reader.mjs` | Removes 13 dead-end links per page. |
| T10 | ImageObject JSON-LD for hero and in-body images with `contentUrl`, `creator`, `creditText`, `license` (URL from `covers.json`), `acquireLicensePage` (the file's source page) | `article.mjs` | Machine-readable credit, no visible credit line needed. |
| T11 | Image sitemap extension (`image:image`, `image:loc`) for hero images | `build.mjs` sitemap writer | Up to 1000 per URL allowed. |
| T12 | Sitemap `lastmod` from `updated` for pages where it is verified; omit otherwise | `build.mjs` | Google ignores `lastmod` that is not reliably accurate. |
| T13 | FAQ: render visible FAQ only for reviewed articles (`faqReviewed: true`); keep JSON-LD optional behind the same flag | `article.mjs`, `reader.mjs` | Cuts about 9 KB per page where the FAQ is unreviewed. |
| T14 | Title builder: Latin-first guard (common name must lead); warn if tail is in the "generic tail" list; one spelling table (Behaviour/Behavior) | `layout.mjs` `seoTitle()` and `tools/check-rewrite.py` | Make it a build warning. |
| T15 | Autolink: cap per-target inbound anchors, prefer same-taxon targets, never use search URLs | `src/lib/autolink.mjs` | |
| T16 | One section order for all layouts (Conclusion, then Sources); today birds, insects, invertebrates and plants differ from animals and posts | build reorder or per-layout template | |
| T17 | Medical-use note on plant pages where the article discusses medicinal use (match on H2 or tag) | `reader.mjs` | One neutral sentence, owner-approved wording (D10). |
| T18 | Redirects: write real 301s to `docs/_redirects` from `content/redirects.json`; keep meta-refresh as a fallback only | `build.mjs` | 72 existing redirects, plus future merges. |
| T19 | IndexNow: `docs/<key>.txt` and `tools/indexnow.mjs` called after deploy; diff of old and new sitemap decides URLs; submit deleted and merged URLs too | `build.mjs`, new tool | See section 1.9. |
| T20 | `robots.txt`: keep `Disallow: /search/`; add nothing for AI bots until the owner decides (D12) | `docs/robots.txt` source | |

---

## 5. Deliverable 3: risks under Google's spam policies, and mitigations

| ID | Risk | Evidence on this site | Policy or guidance | Mitigation |
|---|---|---|---|---|
| R1 | Scaled content abuse. An AI-assisted corpus of 673 articles can be judged "many pages without adding value". | 3.49M words; 528 of 600 species pages share the same five template H2s; all 22 conservation posts share one 11-H2 skeleton; 63% of FAQ answers have dashes (an AI-tell). Only 123 articles (18%) have a logged FACTCHECKED: yes. | Spam policies, scaled content abuse; November 2026 core update reporting (secondary). | (1) Prove value per page: sources, dates, verified facts, unique angle per species (F1, F2, F7). (2) Vary structure by species from what is truly known, not from a template (keep the five fixed H2s only where useful). (3) Prune or merge pages that do not add a unique job (F4). (4) Finish the rewrite and fact-check queue (F8). (5) Disclose process honestly (T4). |
| R2 | Unverifiable assurance. "We checked the facts in this article against these public sources" appears on every article. | Only 123 logs record a completed online fact-check, 51 partial, 13 no, 421 none. 0 sources are links. | Helpful-content: trust is most important; do not mislead about how content was made. | Tie the sentence to `factCheckedOn`; otherwise neutral wording (T3). Owner to confirm `/legal/fact-checking/` describes what is actually done (D5). |
| R3 | Identical, stale and inconsistent dates. | 663 articles share `updated 2026-07-04`; real rewrite was 8 to 14 Dec 2026; visible date missing near the top for most layouts. | Publication-dates guidance: visible date, consistent markup; avoid changing dates to look fresh. | F2, T1, T12. Set `updated` from the rewrite log date; never bulk-bump it. |
| R4 | Thin, repetitive or cannibalising pages. | 23 binomials with 52 articles; okarito-kiwi and rowi are the same species; 69 `-N` slugs; two sponge pairs with duplicate H1s. | Spam policies (low-value or duplicate pages); SEO starter guide (one topic one page). | F4, section 2.9, D2, D3, D4. |
| R5 | Inaccurate FAQ content. | 6,711 unreviewed answers, some with precise unsourced numbers (elephant record, king eider navigation sentence). | Helpful-content (accuracy, trust is the most important E-E-A-T element). | F3, T13. Pull unreviewed FAQ from the page until reviewed. |
| R6 | AI disclosure is thin. | `/legal/eeat/`: "Drafting tools, including AI assistance, may be used". AI illustrations are labelled. No per-article process line. | Helpful-content "How" question. | T4: a precise, true line per article; keep `/legal/eeat/` in step. Do not claim human review of every fact unless the logs show it (D5). |
| R7 | Site reputation abuse (third-party content on the host). | Not seen. The 50 Tourism posts read as editorial. | Spam policies, site reputation abuse. | Owner to confirm no Tourism post is sponsored, partner-supplied or affiliate (D13). If any is, label it and keep it under editorial control; do not host others' content to borrow the domain's ranking. |
| R8 | Health claims on plant pages without a linked medical source or disclaimer. | 417 articles discuss medicinal or similar uses (loose pattern); 9 have a disclaimer sentence; descriptions such as feverfew "...proven use in migraine prevention". No legal page has medical wording. | Google's guidance on trust and accuracy; health is a sensitive topic area in the quality rater guidelines (secondary knowledge, not re-verified in this audit). | Remove "proven", "cure", "treats" language unless backed by a named clinical or regulator source in the Sources list; add the neutral note (T17); put the claim and its source on the same page. |
| R9 | AI illustrations that mis-draw a species. | 188 in-body AI illustrations in 26 articles, captioned honestly, alt text generic or equal to an H2. | Google image guidance (alt must describe the image); helpful-content (accuracy). | Owner reviews each, removes any that show wrong anatomy, fixes alt (F13). Prefer real photos where a licence exists. |
| R10 | Image attribution compliance. | Photo credit lines removed per owner decision; credits only on `/credits/` (742 rows); 330 of 601 covers are CC BY-SA, 54 CC BY 2.0. | Not an SEO policy, a licence matter. | Owner to confirm each licence is satisfied by a credits page link (not verified in this audit; legal, not SEO). Add machine-readable credit with ImageObject (T10). |
| R11 | Expired-domain history. | Unknown. | Spam policies, expired domain abuse. | Owner confirms the domain was not bought after lapsing (D14). |
| R12 | Redirect stubs instead of 301s. | 72 meta-refresh stubs (noindex plus canonical). | Google's redirect documentation recommends server-side redirects for permanent moves (not re-fetched in this audit; the technical lane should confirm). | T18. |
| R13 | Competing against institutions that Google already trusts on head species terms. | SERP check: Smithsonian, NWF, USFWS, National Geographic, ADW, Wikipedia. | Core-update reporting: commodity content loses. | Compete on completeness within a taxon, comparisons, travel, plants and invertebrates, and sources the reader can open; do not chase head terms with generic profiles. |
| R14 | Overstated authority. Org byline and `/team/` naming no people. | `/team/`: "Individual authors are not named." | Google accepts organisation authors; fabricated profiles are deception. | Never invent staff. Options in D6: name a real editor or reviewer, or keep the org byline and add a corrections log (O9). |

---

## 6. Deliverable 4: ten content opportunities from existing data

All ten use data already in the site. No statistic below comes from outside; every figure to be shown on a new page must be computed from `posts.json` or taken from a logged, sourced fact-check. Where a number is not yet verified it is marked.

**O1. Complete profiles for the 11 "IUCN Redlist" species.** Tiger, amur-leopard, cross-river-gorilla, african-forest-elephant, hawksbill-turtle, javan-rhinoceros, kakapo, philippine-eagle, saola, sumatran-orangutan, addax. These are widely searched species whose pages currently lack the basic profile sections (F7). Reuse the standard profile sections, fact-check, and add the "Quick facts" block. Move them to taxon labels so the URL `/animals/iucn-redlist/` stops being a content bucket (D8).

**O2. Kiwi hub and comparison table.** The Apteryx genus has 5 articles (including the duplicate rowi pair). After the merge (D2), build one comparison table of the kiwi species the site covers with columns taken from `posts.json` (common name, scientific name, IUCN status) and a link to each profile. Add facts such as range only from the logged fact-check data.

**O3. Genus and family hubs.** From the classification data: 13 genera and 38 families with 4 or more articles (Anatidae 30, Rosaceae 20, Pinaceae 19, Phasianidae 17, Tinamidae 13, Cupressaceae 13, Viperidae 11, Fagaceae 11). Each hub: computed species list with IUCN status, a short hand-written intro explaining what links the group (only from existing article text), and links down to the profiles and up to the order. Index only hubs with 4 or more members and an intro; noindex,follow the rest.

**O4. "X vs Y" comparison pages from the FAQ.** The FAQ contains 162 "difference between" questions; 27 name two species that both have profiles on the site. Pairs: whooper vs trumpeter swan; perentie vs Komodo dragon; greater vs lesser scaup; saffron vs turmeric; emerald tree boa vs green tree python; American crocodile vs alligator; Lady Amherst's vs golden pheasant; bonobo vs chimpanzee; California vs Gambel's quail; green vs Indian peafowl; white-handed gibbon vs siamang; dromedary vs Bactrian camel; white vs black rhinoceros; jaguar vs leopard; winter jasmine vs forsythia; wax myrtle vs bayberry; hinoki cypress vs Japanese cedar; English vs black walnut; horse chestnut vs sweet chestnut; green ash vs white ash; red oak vs white oak. Build a comparison table from both profiles' existing, checked statements; ship only the pairs where both pages are rewritten and fact-checked. Highest likely search value: jaguar vs leopard, white vs black rhinoceros, American crocodile vs alligator, bonobo vs chimpanzee, dromedary vs Bactrian camel, red oak vs white oak (heuristic, verify in Search Console).

**O5. Red List status hubs.** `/redlist/` already lists species by status (CR 34, EN 40, VU 48, NT 31, LC 273, DD 1, NE 173, from the site's `iucn` field). Split Critically Endangered, Endangered and Vulnerable (122 species) into their own indexable pages with an intro that explains the category in plain words and a link to the IUCN criteria. Risk: thin duplicates of `/redlist/`; keep `/redlist/` as the overview and make each status page a different cut (by group within status). Verify the 10 insect articles' statuses before listing them (some rest on secondary sources).

**O6. Habitat hubs.** The mappings already exist: mammals rainforest 15, savanna 11, wetland-river 7; reptiles rainforest 16, wetland-river 16, desert 11; amphibians wetland-river 18, rainforest 10. Habitat names in use: African savanna, Tropical rainforest, River and wetland, Desert, Temperate woodland, Prairie and steppe, High mountains, Northern forest, Arctic ice and tundra, Eucalyptus forest, Australian outback, Open ocean, Mountain cloud forest, Rocky coast, Bamboo forest. A hub per habitat that lists the species the site covers, with a hand-written intro grounded in the articles. These are site-internal classifications, so show "as covered by Wildlife Universe" and do not claim completeness for the habitat.

**O7. "Where to see it" links between 50 Tourism posts and species profiles.** 25 profile and story pairs exist; 5 are unlinked in either direction (section 2.8). Add a "Where to see it" box on profiles that has a tourism or park story, and a "Meet the species" box on each tourism post. Optionally a Tourism hub by country or park, built from the posts' own content. No new claims: boxes are links plus the post's own first sentence.

**O8. Conservation successes hub.** 22 conservation posts share one skeleton. A hub that groups them by problem (habitat loss, reintroduction, corridors, protected areas) and links each to the species profiles it mentions gives users a path through the topic and gives each post inbound links (some have almost none). Intro copy only from existing posts.

**O9. Public corrections and changes page.** The rewrite logs record about 184 "corrected to ..." lines across 126 logs and about 352 "confirmed" lines. A page "Corrections and updates" listing, per article, what was changed and when, written from the logs, is rare in this niche and directly supports trust (section 1.2). Verify each line against the log before publishing; publish aggregate counts only after counting again, because the pipeline is still running. Owner decision D7.

**O10. Profile gap list and a chytrid explainer.** Species discussed inside many articles with no profile of their own (section 2.8): Odocoileus virginianus (34 articles mention it), Bombus terrestris (23), Ursus americanus (20), Turdus migratorius (19), Sus scrofa (18), Bombycilla cedrorum (18), Falco peregrinus (17), Procyon lotor (17). Mention counts are not search demand; rank by Search Console impressions before writing. Separately, an explainer on amphibian chytrid fungus (Batrachochytrium dendrobatidis appears in 34 articles) would anchor those 34 pages with one internal link target and would give the amphibian cluster a central page.

---

## 7. Deliverable 5: decisions for the owner

| ID | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Link the Sources lists? The rewrite brief says sources stay plain text. | (a) link them; (b) leave plain | (a). Prose links stay internal-only; only the Sources section links out. Without links the "checked" claim cannot be verified by a reader. |
| D2 | okarito-kiwi and rowi are the same species (Apteryx rowi). Merge? (HOLD in memory) | merge with 301 / keep both and differentiate | Merge into one page, both names in the title, one 301. |
| D3 | african-safari-experience and -2 overlap | merge / re-angle / keep | Re-angle (first-timer vs budget to luxury) or merge. |
| D4 | tiger vs bengal-tiger vs tiger-reserves-in-india roles | keep with explicit roles / merge | Keep with explicit roles and cross-links. |
| D5 | How the fact-check is described publicly | keep "checked" wording / tie to status | Tie to status. Confirm `/legal/fact-checking/` and the author-box line ("editor checks the facts") are literally true. |
| D6 | Named editor or reviewer on `/team/` (byline stays the editorial team) | name a real person (with the person's consent) / org only | Optional. `content/books.json` lists a named author for the East African "Beat Wildlife Behaviours" book series. If the owner is that author and wants to be named as editor on `/team/` only, that adds a checkable Experience signal without changing article bylines. Never name anyone who has not agreed. |
| D7 | Publish a corrections and updates page from the logs | yes / no | Yes, after a verified count. |
| D8 | Relabel "Basal" and move the "IUCN Redlist" label species into taxon sections, with redirects | yes / no | Yes, but after F5 and with real 301s (T18). |
| D9 | FAQ: rewrite everything, rewrite the top articles and hide the rest, or remove | | Rewrite the top articles first and hide unreviewed FAQ blocks. |
| D10 | Wording of a medical-information note on plant pages | | One line: general information about the plant, not medical advice, see a qualified professional for health decisions. |
| D11 | Photo credit display | keep credits page only / restore short on-page credit / ImageObject only | Add ImageObject metadata (T10); confirm licence compliance (R10). |
| D12 | AI crawlers in robots.txt (none blocked now) and `llms.txt` | allow / block selected / do nothing | Do nothing about `llms.txt`. Decide on bots as a business question; blocking does not affect Google Search ranking. |
| D13 | Are any Tourism posts sponsored, partner-written or affiliate? | | If yes, label and review (site reputation abuse risk). |
| D14 | Was wildlifeuniverse.org acquired after expiring? | | Confirm no (expired domain abuse). |
| D15 | Set up Search Console and Bing Webmaster Tools baselines before large changes | | Yes: DNS verification (no script), export 16 months of queries and pages, then change things in batches and compare. |
| D16 | Real 301s via `_redirects` instead of meta-refresh stubs | | Yes. |
| D17 | Date policy: set `updated` to the real rewrite date | | Yes (F2). Never bulk-bump dates. |
| D18 | The 10 insect articles are unreviewed by the owner and some IUCN statuses rest on secondary sources | | Owner review before they count in any status hub (O5). |

---

## Appendix A: sampled articles (51, read in full)

Selection: stratified across all categories and labels, including top-demand species, old-style and new-style pages, the unrewritten kiwi pair, the IUCN-label pages, a generic Posts story, the single Why Questions article, and all insect types in different orders. Table values are scripted from the built pages.

| Category/label | Slug | Title chars | Desc chars | Words | FAQ | Prose links | Sources | IUCN | Flags |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| animals/mammals | three-toed-sloth | 54 | 154 | 5497 | 11 | 5 | 7 | LC | generic title tail; sources unlinked |
| animals/mammals | dhole | 54 | 147 | 5629 | 10 | 7 | 9 | EN | no taxonomy card; sources unlinked |
| animals/mammals | maned-wolf | 52 | 153 | 6774 | 11 | 7 | 7 | NT | sources unlinked |
| animals/mammals | meerkat-2 | 52 | 143 | 6125 | 12 | 4 | 7 | LC | generic title tail; sources unlinked |
| animals/reptiles | spectacled-caiman | 61 | 148 | 6318 | 10 | 7 | 7 | LC | title>60; sources unlinked |
| animals/reptiles | eastern-box-turtle | 63 | 145 | 6077 | 11 | 3 | 9 | VU | title>60; sources unlinked |
| animals/reptiles | nile-monitor | 57 | 155 | 5464 | 12 | 4 | 7 | LC | sources unlinked |
| animals/amphibians | dyeing-poison-dart-frog | 55 | 147 | 5491 | 10 | 2 | 8 | LC | sources unlinked |
| animals/amphibians | hellbender | 52 | 150 | 6260 | 10 | 2 | 6 | NT | sources unlinked |
| animals/fish | giant-oarfish | 50 | 153 | 5478 | 11 | 2 | 6 | NE | sources unlinked |
| animals/fish | ocean-sunfish | 53 | 154 | 6023 | 12 | 2 | 6 | VU | sources unlinked |
| animals/iucn-redlist | philippine-eagle | 53 | 151 | 5128 | 11 | 5 | 6 | CR | no taxonomy card; sources unlinked |
| animals/iucn-redlist | sumatran-orangutan | 51 | 147 | 5602 | 10 | 5 | 7 | CR | no taxonomy card; sources unlinked |
| plants/trees | japanese-cedar-2 | 53 | 154 | 4393 | 10 | 4 | 7 | NT | old-style desc; dash in desc; generic title tail; no taxonomy card; sources unlinked |
| plants/trees | willow-oak | 52 | 157 | 7818 | 10 | 10 | 8 | LC | generic title tail; no taxonomy card; sources unlinked |
| plants/trees | deodar-cedar-2 | 51 | 158 | 4030 | 12 | 4 | 7 | LC | old-style desc; no taxonomy card; sources unlinked |
| plants/trees | black-mulberry | 50 | 155 | 4475 | 11 | 3 | 7 | NE | old-style desc; dash in desc; generic title tail; no taxonomy card; sources unlinked |
| plants/shrubs | spicebush | 53 | 158 | 4559 | 12 | 3 | 7 | LC | no taxonomy card; sources unlinked |
| plants/shrubs | sweetbay-magnolia | 55 | 154 | 4265 | 11 | 3 | 7 | LC | generic title tail; no taxonomy card; sources unlinked |
| plants/shrubs | gooseberry | 53 | 157 | 4773 | 9 | 8 | 7 | NE | old-style desc; dash in desc; sources unlinked |
| plants/herbs | calendula | 55 | 151 | 4185 | 10 | 3 | 7 | NE | no taxonomy card; sources unlinked |
| plants/herbs | saffron | 54 | 157 | 5244 | 10 | 2 | 7 | NE | old-style desc; dash in desc; no taxonomy card; sources unlinked |
| plants/herbs | aloe-vera | 50 | 157 | 5070 | 9 | 1 | 7 | NE | generic title tail; no taxonomy card; sources unlinked |
| birds/basal | hoatzin | 51 | 145 | 4913 | 10 | 3 | 7 | LC | generic title tail; no taxonomy card; sources unlinked |
| birds/basal | dwarf-cassowary | 52 | 148 | 4497 | 12 | 4 | 9 | LC | generic title tail; no taxonomy card; sources unlinked |
| birds/basal | yellow-legged-tinamou-2 | 53 | 154 | 4461 | 12 | 3 | 7 | NT | no taxonomy card; sources unlinked |
| birds/basal | southern-cassowary | 51 | 154 | 5099 | 10 | 2 | 7 | VU | no taxonomy card; sources unlinked |
| birds/waterfowl | greylag-goose | 57 | 135 | 5404 | 11 | 3 | 7 | LC | no taxonomy card; sources unlinked |
| birds/waterfowl | gadwall | 58 | 154 | 5628 | 10 | 5 | 10 | LC | no taxonomy card; sources unlinked |
| birds/waterfowl | green-winged-teal | 61 | 146 | 3330 | 11 | 6 | 7 | LC | title>60; no taxonomy card; sources unlinked |
| birds/song | superb-starling | 55 | 147 | 2406 | 0 | 1 | 8 | LC | no taxonomy card; sources unlinked |
| insects/mantodea | orchid-mantis | 52 | 139 | 2404 | 5 | 1 | 12 | NE | sources unlinked; no Last updated |
| insects/orthoptera | desert-locust | 56 | 155 | 2469 | 5 | 1 | 12 | LC | sources unlinked; no Last updated |
| insects/coleoptera | goliath-beetle | 54 | 155 | 2476 | 5 | 1 | 11 | NE | sources unlinked; no Last updated |
| insects/lepidoptera | monarch-butterfly | 58 | 139 | 2701 | 5 | 1 | 13 | LC | sources unlinked; no Last updated |
| invertebrates/porifera | warty-sea-sponge | 52 | 156 | 4378 | 10 | 2 | 7 | NE | dash in desc; generic title tail; no taxonomy card; sources unlinked |
| invertebrates/porifera | purple-sponge-2 | 59 | 171 | 4137 | 10 | 4 | 7 | NE | old-style desc; dash in desc; desc>160; no taxonomy card; sources unlinked |
| invertebrates/porifera | colonial-sponge | 61 | 173 | 4297 | 12 | 2 | 10 | NE | old-style desc; title>60; desc>160; sources unlinked |
| invertebrates/cnidaria | pipe-organ-coral | 56 | 177 | 4561 | 12 | 3 | 7 | NT | old-style desc; desc>160; no taxonomy card; sources unlinked |
| invertebrates/cnidaria | green-sea-anemone | 65 | 151 | 4028 | 12 | 2 | 7 | NE | old-style desc; title>60; no taxonomy card; sources unlinked |
| posts/tourism | serengeti | 66 | 135 | 3575 | 6 | 8 | 6 | NE | title>60; sources unlinked |
| posts/tourism | arctic-wilderness | 51 | 145 | 3502 | 6 | 5 | 10 | VU | sources unlinked |
| posts/tourism | mountain-gorilla-3 | 65 | 144 | 4076 | 6 | 2 | 13 | EN | title>60; sources unlinked |
| posts/conservation | wildlife-corridors | 62 | 148 | 4988 | 6 | 5 | 8 | NE | title>60; sources unlinked |
| posts/conservation | species-reintroduction | 64 | 151 | 4852 | 6 | 9 | 19 | NE | title>60; sources unlinked |
| posts/conservation | habitat-loss-and-wildlife | 59 | 153 | 4764 | 6 | 10 | 10 | CR | sources unlinked |
| posts/why-questions | why-elephants-do-wallowing | 54 | 148 | 2446 | 0 | 2 | 15 | - | sources unlinked |
| birds/basal | okarito-kiwi | 62 | 179 | 5133 | 10 | 5 | 8 | VU | old-style desc; dash in desc; title>60; desc>160; no taxonomy card; sources unlinked |
| birds/basal | rowi | 51 | 152 | 7625 | 10 | 5 | 8 | VU | no taxonomy card; sources unlinked |
| animals/iucn-redlist | tiger | 50 | 151 | 4755 | 10 | 2 | 7 | EN | no taxonomy card; sources unlinked |
| animals/mammals | african-bush-elephant | 53 | 152 | 3923 | 12 | 6 | 9 | EN | sources unlinked |

Key observations from the sample:
- All 51 have exactly one H1, a unique title and a unique description; none has a linked source.
- New-style pages (insects, tiger, african-bush-elephant, serengeti, wildlife-corridors, etc.) have concrete first sentences and descriptions with a single checkable fact. Old-style pages (okarito-kiwi, rowi, warty-sea-sponge, purple-sponge-2, colonial-sponge, pipe-organ-coral, green-sea-anemone) open with scene-setting or abstract claims and have 151 to 179 character descriptions starting "Explore"/"Discover"/"An in-depth".
- The sponge, coral and anemone pages in the sample share largely the same H2 sequence (Evolutionary history and adaptations, Biological systems and function, Behaviour and survival strategies, Feeding ecology, Interaction with other species, Environmental interaction, Reproduction and life cycle, ...), the clearest example of template sameness (R1).
- Tourism and Conservation posts use their own repeated skeletons (Conservation: The problem, Root causes, The impact, The science behind it, A real-world case study ...).

## Appendix B: reproducibility

Scripts used were run from the session scratchpad (outside the project) and are not saved in the repo: a page extractor (`extract.py`, 798 pages to a JSON table), and analysis scripts for titles and descriptions, headings, FAQ, sources and dates, links, duplicates (6-gram Jaccard), taxonomy grouping, image figures, and rewrite-log statistics. If the owner wants them kept, they can be placed under `tools/` as audit scripts; they only read `docs/`, `content/` and `notes/`. Figures should be re-run after the next full build, because the rewrite and fact-check pipeline is changing the corpus daily.

## Appendix C: source list (consolidated)

Google Search Central: spam-policies, creating-helpful-content, essentials, ai-optimization-guide, ai-features, google-discover, 2026/02 discover-core-update blog, faqpage, 2023/08 howto-faq-changes, article, breadcrumb, google-images, image-license-metadata, image-sitemaps, title-link, snippet, publication-dates, build-sitemap, links-crawlable, url-structure, pagination-and-incremental-page-loading, seo-starter-guide, featured-snippets (all under https://developers.google.com/search/docs/ or /blog/ as cited above).
Secondary: Search Engine Land (quality raters and AI content), SEJ (Marie Haynes, Dec 2026), GSQi (Glenn Gabe, June 2026), SERoundtable (llms.txt, FAQ rich results), Ahrefs (llms.txt study), IFLScience (elephant record).
IndexNow: https://www.indexnow.org/documentation, https://www.indexnow.org/faq.
Cloudflare: https://developers.cloudflare.com/cache/advanced-configuration/crawler-hints/, https://developers.cloudflare.com/workers/static-assets/redirects/.
Bing: Webmaster blog posts of Feb and June 2026 (URLs in section 1.9).
Smithsonian Institution Archives record on the Fenykovi elephant: https://siarchives.si.edu/collections/siris_sic_818.
