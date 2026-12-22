# Structured data audit and target design

Site: https://www.wildlifeuniverse.org (static, built from `src/templates/*.mjs` into `docs/`)
Audit date: 2026-12-22. Scope: JSON-LD only. No project file other than this note was edited.

How to read the labels used below:

- **RICH** = Google documents a Search feature that consumes this markup (a visual result, badge or documented signal).
- **HINT** = valid schema.org, helps machines understand the page, earns no Google result.
- **DEAD** = Google no longer uses it.

What was actually run, and what was not, is listed in section 9. Nothing here claims a public validator passed.

---

## 1. Top findings (most important first)

1. **FAQPage markup is dead in Google and is 82% of the JSON-LD bytes.** Google announced on 8 May 2026 that FAQ rich results stop appearing from 7 May 2026, and removed the documentation on 15 June 2026 (the old doc URL now 301-redirects to the changelog, checked with curl). It was already limited to "well-known, authoritative government and health websites" in Aug 2023. 671 of 673 articles emit it: average 7,992 of 9,710 JSON-LD characters per article. Remove it. The visible `<details>` FAQ stays.
2. **Nothing is connected.** No `@id` anywhere, no `@graph`. The Organization on the home page, the `publisher` inside each article, and the `isPartOf` WebSite in 122 other pages are separate anonymous entities. The `isPartOf` WebSite uses `https://www.wildlifeuniverse.org` (no slash) while the home WebSite uses `https://www.wildlifeuniverse.org/` so even by URL they differ.
3. **The biggest unclaimed Google feature is image licence metadata** (Licensable badge in Google Images). The build already holds credit data for all 673 covers (646 have a photographer or licence, 564 have a licence URL), the site shows it in the hero and on `/credits/`, but no `creditText`, `license` or `acquireLicensePage` is emitted.
4. **WebSite `SearchAction` is dead** (sitelinks search box removed Nov 2024) and its target `/search/` is `noindex` and `Disallow`ed in robots.txt. WebSite also lacks `alternateName`, which is what Google's "site name" feature reads.
5. **Article images do not follow Google's ratio advice.** Two images per article: a 1200x630 crop (1.9:1) and the native-ratio 1280 WebP (portrait for 183 of the 633 self-hosted covers). Google recommends 16x9, 4x3 and 1x1 at 50K pixels or more. 18 articles list only one image (17 hotlinked iNaturalist files, plus `aloe-vera`).
6. **Small defects:** 2 articles emit `"keywords":""`; 12 articles put a breadcrumb item on a `noindex` label page; licence URLs in the data are inconsistent (473 lack the trailing slash that creativecommons.org 301s to, 20 end in `/deed.xx`, 3 are `http://`; 7 photographer names end in a stray dot or space, for example "Mike Peel .", and 4 carry a `[1]` footnote marker).
7. **No VideoObject, and that is correct today.** 11 of the 12 YouTube "documentaries" belong to Netflix, BBC Earth, DW and others, load only on click, and sit in a carousel on the home page, which Google does not treat as a watch page. Only "AFRICA WILDLIFE" is the owner's. See 5.9.
8. **Everything that does exist is syntactically fine.** All 2,263 JSON-LD blocks in the 872 built HTML files parse. All 2,127 distinct URLs inside the JSON-LD return 200 on production, including the author URL `/team/`.

Recommended target in one line: one `@graph` per page with stable ids `#org`, `#website`, `#logo`, `/team/#team`, and per page `#webpage`, `#article`, `#breadcrumb`, `#primaryimage`; Article authored by the editorial-team Organization (child of `#org`), published by `#org`; ImageObjects carrying `creditText`, `license`, `acquireLicensePage`; FAQPage and SearchAction removed; Organization with `sameAs` and `contactPoint` on home, about and contact.

---

## 2. What the site emits today

Counts come from parsing every `docs/**/*.html` (872 files, 784 indexable). Code locations in brackets.

| Block | Pages | Source |
|---|---|---|
| Article | 673 | `src/templates/article.mjs:134-140` |
| BreadcrumbList | 795 | article.mjs:141-145, listing.mjs:71, 212, static.mjs:29 |
| FAQPage | 671 | article.mjs:146 |
| CollectionPage (+ItemList) | 111 | listing.mjs:70, 211 |
| WebPage | 9 | static.mjs:28 (team, advertise, 5 legal, credits, sitemap) |
| AboutPage / ContactPage | 1 / 1 | static.mjs:28 |
| WebSite + Organization | 1 (home) | home.mjs:315-316 |
| none | 76 | 404, offline, `/newsletter/`, `/search/` (all `noindex`) and 72 meta-refresh redirect stubs under `/insects/cnidaria/`, `/insects/porifera/` |

Helper: `ldJson()` in `src/templates/layout.mjs:7` does `JSON.stringify(obj).replace(/</g, '\\u003c')` and `layout.mjs:122` loops `jsonld.map(ldJson)`. It already accepts any object, so an `@graph` needs no change there.

### 2.1 Home `/` (two separate blocks)

```json
{"@context":"https://schema.org","@type":"WebSite","name":"Wildlife Universe","url":"https://www.wildlifeuniverse.org/",
 "potentialAction":{"@type":"SearchAction","target":"https://www.wildlifeuniverse.org/search/?q={search_term_string}","query-input":"required name=search_term_string"}}
{"@context":"https://schema.org","@type":"Organization","name":"Wildlife Universe","url":"https://www.wildlifeuniverse.org/","logo":"https://www.wildlifeuniverse.org/img/icon-512.png",
 "sameAs":["https://www.facebook.com/wildlifeuniverse","https://www.instagram.com/wildlifeuniiverse/","https://www.threads.com/@wildlifeuniiverse","https://www.youtube.com/@wildlifeuniverse","https://www.tiktok.com/@wildlifeuniverse"]}
```

No `@id`, no ContactPoint, no `alternateName`, no WebPage node, no video markup even though the page carries 12 YouTube films and 6 shorts.

### 2.2 Category `/animals/` and sub-category `/insects/lepidoptera/`

`CollectionPage` (name, url, description, inLanguage, `isPartOf` anonymous WebSite) with `mainEntity` `ItemList` (`numberOfItems` = whole list, 204; `itemListElement` = the 24 on this page, each `ListItem` with position, url, name) plus a `BreadcrumbList` (Home, Animals). `/insects/lepidoptera/` has the same shape with one list item. Note: **`/insects/lepidoptera/` is `noindex,follow` (fewer than 3 articles) but still emits JSON-LD**; 12 listing pages do (10 insect labels, `/birds/song/`, `/posts/why-questions/`).

### 2.3 Article `/insects/lepidoptera/monarch-butterfly/` (same shape for the elephant and baobab pages)

```json
{"@context":"https://schema.org","@type":"Article","headline":"Monarch Butterfly",
 "description":"Eastern monarchs fly thousands of kilometres ...",
 "image":["https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-og.jpg","https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-1280.webp"],
 "datePublished":"2026-12-19T18:01:00.000Z","dateModified":"2026-12-19T18:01:00.000Z",
 "mainEntityOfPage":{"@type":"WebPage","@id":"https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/"},
 "articleSection":"Insects","inLanguage":"en","isAccessibleForFree":true,"wordCount":2701,
 "author":{"@type":"Organization","name":"Wildlife Universe Editorial Team","url":"https://www.wildlifeuniverse.org/team/"},
 "publisher":{"@type":"Organization","name":"Wildlife Universe","logo":{"@type":"ImageObject","url":"https://www.wildlifeuniverse.org/img/icon-512.png"}},
 "keywords":"monarch butterfly, Danaus plexippus, migration, ..."}
```

Then a 4-level `BreadcrumbList` (Home, Insects, Lepidoptera, Monarch Butterfly), then `FAQPage` with 5 questions. The visible page has the byline "By Wildlife Universe Editorial Team", a `<time datetime>` equal to `datePublished`, the breadcrumb, the FAQ in `<details>`, the cover credit in the hero, and a "Written by" box linking `/team/`. Markup and page agree.

### 2.4 Static pages

`/about/` `AboutPage`, `/contact/` `ContactPage`, `/team/`, `/legal/*`, `/credits/`, `/advertise/`, `/sitemap/` `WebPage`; each with `isPartOf` anonymous WebSite and a 2-item BreadcrumbList. None links the page to the Organization. `/contact/` has no `contactPoint` although the email is its main content. `/newsletter/`, `/search/`, `/404.html`: `noindex`, no JSON-LD (correct).

---

## 3. Current Google and schema.org position (checked 2026-12-22)

| Topic | What the source says | Consequence here |
|---|---|---|
| Article | "There are no required properties"; recommended: author, author.name, author.url, dateModified, datePublished, headline, image. Article, NewsArticle and BlogPosting are all supported. Author type: Person or Organization; "only specify the name of the author" in `author.name`; `author.url` should be a page that "uniquely identifies the author", internal profile pages should use ProfilePage markup, `sameAs` is an alternative. Dates need timezone. Images: crawlable, supported format, "multiple high-resolution images ... 16x9, 4x3, and 1x1", minimum 50K pixels. Headline: no limit, "concise ... long titles may be truncated". Google "does not guarantee" a feature. No mention of wordCount, keywords, articleSection, inLanguage, isAccessibleForFree, publisher. | Keep Article (RICH-lite: title text, image and date presentation). Organisation author is allowed. Add image ratios. Other properties are HINT. |
| Organization | No required properties. Recommended: name, url, logo (min 112x112, crawlable, supported format), sameAs, contactPoint, legalName, foundingDate, address. Put it "on your home page or a single page about your organization"; not needed on every page. | Full node on home, `/about/`, `/contact/`; compact node elsewhere (needed only to make references resolve). |
| WebSite and site names | `WebSite` with `name`, `url` (home page, canonical), optional `alternateName` (and the lowercase domain as fallback). Rich Results Test does not support it; use the Schema Markup Validator. | Add `alternateName: "wildlifeuniverse.org"`. RICH (site name in results, not guaranteed). |
| Sitelinks search box | Removed: "no longer available in Google Search results" (changelog, Nov 2024); docs removed. | Drop `SearchAction`. DEAD. |
| BreadcrumbList | Needs `itemListElement` with at least two ListItems, each `item`, `name`, `position`; `item` optional on the last. Desktop only since 22 Jan 2025 ("they only appear on desktop search results, not mobile"). | Keep. RICH (desktop). Avoid items that point to `noindex` pages. |
| FAQPage | Aug 2023: "only be shown for well-known, authoritative government and health websites"; "there's no need to proactively remove it" and "not ... a ranking change". 8 May 2026: "This feature will no longer appear in Google Search starting May 7, 2026". 15 June 2026: documentation removed, "no longer shown in Google Search results". Search Console report and Rich Results Test support dropped in June 2026, API in Aug 2026 (secondary source: seroundtable.com). | Remove from templates. DEAD. Content stays on the page. |
| ItemList / Carousel | Carousel needs ItemList "in combination with" Course list, Movie, Recipe or Restaurant; at least two ListItems, same type, `position` and `url`. Articles are not listed. | The category ItemList is HINT only. Keep it small. |
| VideoObject | Required: name, thumbnailUrl, uploadDate. Recommended: contentUrl, embedUrl, duration, description, creator or author (added 24 Sep 2026). "must be added to a page where users can watch the video". Video SEO: the "watch page" must be indexed, its "main purpose is to show users a single video"; "a video category page that lists multiple videos of equal prominence" is not one; don't rely on a user action to load the video. | See 5.9. |
| Image licence metadata | `ImageObject` with `contentUrl` plus at least one of `creator`, `creditText`, `copyrightNotice`, `license`; recommended `acquireLicensePage`; `license` required for the Licensable badge; add on every page where the image appears; structured data wins over IPTC. Not addressed: third-party images. | Emit for the 564 covers with a licence URL, creditText for the rest. RICH (Images badge, not guaranteed). |
| ProfilePage | For "an author page on a news site", "About Me page on a blog", etc.; `mainEntity` Person or Organization; `name` required. | Optional on `/team/`. Low value, no guaranteed visual result. |
| Speakable | Beta, US, English, Google Home, news framing. | Do not add. |
| Dataset | Only used by Dataset Search, "not Google Search" (clarified 5 Nov 2025). | Do not add; the site has no downloadable datasets. |
| Taxon / Bioschemas | schema.org Taxon is in the "new" area (V30.1); properties childTaxon, parentTaxon, taxonRank, hasDefinedTerm (+ Thing). Bioschemas Taxon profile 1.0 requires name, taxonRank, @id, dct:conformsTo; recommends sameAs, scientificName, parentTaxon, url. Neither schema.org nor Bioschemas nor Google's gallery mentions a Google result for it. | Optional HINT, see 5.3. |
| 2025-2026 removals | Practice problem (Jan 2026), course info, estimated salary, learning video, special announcement, vehicle listing (Sep 2025), FAQ (May-Jun 2026), sitelinks search box (Nov 2024), HowTo (2023). Search gallery now lists 25 features: Article, Breadcrumb, Carousel, Course list, Dataset, Discussion forum, Education Q&A, Employer aggregate rating, Event, Image metadata, Job posting, Local business, Math solver, Movie, Organization, Product, Profile page, Q&A, Recipe, Review snippet, Software app, Speakable, Subscription and paywalled content, Vacation rental, Video. | The relevant survivors for this site: Article, Breadcrumb, Organization, Image metadata, site names, (Video later). |
| General rules | "Don't mark up content that is not visible to readers"; markup must be "a true representation of the page"; JSON-LD recommended; image URLs must be crawlable; `@id` can link related items; spam leads to a manual action that removes eligibility (not ranking). | Every property below maps to visible content. |

---

## 4. Property-by-property verdict on what is emitted now

V = valid, R = recommended (keep), W = wrong or defective, I = valid but ignored by Google (HINT).

| Where | Property | Verdict | Note |
|---|---|---|---|
| Article | `@type: Article` | V, R | Right type: not news, not a blog stream. |
| | `headline` | V, R | `p.title.slice(0,110)`; longest in corpus 89, none cut. Equals the H1. |
| | `description` | V, I | |
| | `image` (2 URL strings) | V, W-ish | Absolute https, crawlable, WebP/JPEG supported, all return 200. No 16x9/4x3/1x1. 17 are hotlinked `inaturalist-open-data.s3.amazonaws.com/.../large.jpg`; one article (`aloe-vera`) has no og crop. |
| | `datePublished`, `dateModified` | V, R | ISO 8601 with `Z`. Match the visible `<time>`; "Last updated" shows only when the day differs. 10 new articles have equal dates (fine). Keep `updated` for real edits only. |
| | `mainEntityOfPage {WebPage,@id}` | V, R | Becomes a reference to `#webpage`. |
| | `articleSection` | V, I | Top category only ("Insects"), not label. |
| | `inLanguage` | V, I | |
| | `isAccessibleForFree: true` | V, I | Only meaningful with paywalls. Drop. |
| | `wordCount` | V, I | Counts the article body, excludes hero and FAQ. 2,316 to 8,394. |
| | `author` Organization, name "Wildlife Universe Editorial Team", url `/team/` | V, R | `/team/` returns 200 and states the byline policy. Lacks `@id`. Name matches the visible byline. |
| | `publisher` Organization (name, logo ImageObject url only) | V, W-ish | Google has no publisher feature. Not linked to the home Organization (no url, no `@id`). Logo is 512x512 RGBA PNG, over the 112x112 minimum. |
| | `keywords` comma string | V, I | A string is valid (schema.org Text). 2 articles emit `""`: `/birds/song/superb-starling/`, `/posts/why-questions/why-elephants-do-wallowing/`. |
| BreadcrumbList (all) | `ListItem` position, name, item | V, R | 12 article trails contain a label page that is `noindex`. |
| FAQPage | all | V syntax, DEAD | Content is visible, so no spam issue; simply no longer used. |
| CollectionPage | type, name, url, description, inLanguage | V, I | |
| | `isPartOf` WebSite `url` without slash | W | Separate entity from the home WebSite. |
| | `mainEntity ItemList`, `numberOfItems` = whole list, `itemListElement` = this page | V, I | schema.org says `numberOfItems` may cover the whole multi-page list. `ListItem.name` is allowed. |
| /redlist/ CollectionPage | no description; name identical on pages 2+ | W (minor) | |
| Home WebSite | `name`, `url` | V, R | |
| | `SearchAction` + `query-input` string | V syntax, DEAD | Target is robots-blocked and `noindex`. |
| Home Organization | `name`, `url`, `logo` (URL string), `sameAs` x5 | V, R | No `@id`, `contactPoint`. Handles: Instagram and Threads use `wildlifeuniiverse` (two i), Facebook, YouTube, TikTok use `wildlifeuniverse`. All 5 return 200 to curl, which proves little (login walls answer 200). |
| Static pages | `AboutPage`, `ContactPage`, `WebPage` | V, I | Not tied to Organization. |

### URL validation (task 3)

Run on 2026-12-22 against production with `curl -s -o /dev/null -w "%{http_code}"` plus content type and size.

- 2,127 distinct URLs collected from every `url`, `item`, `@id`, `logo`, `target` and `image` value across all JSON-LD, minus the `{search_term_string}` template.
- Result: **2,127 of 2,127 returned 200.** Content types: 798 `text/html`, 672 `image/jpeg`, 656 `image/webp`, 1 `image/png` (the logo). Classes: 798 pages, 1,312 own images, 17 iNaturalist images.
- `https://www.wildlifeuniverse.org/team/` (author url): 200.
- Also 200: `/legal/eeat/`, `/legal/fact-checking/`, `/credits/`, `/about/`, `/search/`; a made-up path returns 404.
- Social URLs (sameAs): 200 each, not proof the accounts exist.
- Licence URLs: `https://creativecommons.org/licenses/by-sa/4.0` (as stored) answers 301 to the version with the trailing slash; the slash version answers 200.

---

## 5. Target JSON-LD design

### 5.0 Rules

- One `<script type="application/ld+json">` per page holding one `@graph`. Nodes are defined once and referenced as `{"@id": ...}`.
- Stable ids (all built from `site.url`, which has no trailing slash):

| Node | `@id` |
|---|---|
| Organization | `https://www.wildlifeuniverse.org/#org` |
| Logo ImageObject | `https://www.wildlifeuniverse.org/#logo` |
| WebSite | `https://www.wildlifeuniverse.org/#website` |
| Editorial team (Organization, child of `#org`) | `https://www.wildlifeuniverse.org/team/#team` |
| Per page | `<canonical URL>#webpage`, `#article`, `#breadcrumb`, `#itemlist`, `#primaryimage`, `#ogimage` |

- Full Organization (sameAs, contactPoint, policies) on home, `/about/`, `/contact/`. A compact Organization (id, name, url, logo) on every other indexable page so references resolve inside the page.
- Author is the editorial-team node, not `#org`, because the visible byline is "Wildlife Universe Editorial Team" and Google asks for the author's own name. `parentOrganization` links it to `#org`. If the owner prefers one entity, set `author` to `{"@id": "…/#org"}`; that is also valid but the name then differs from the byline.
- No JSON-LD on `noindex` pages (matches what `static.mjs` already does).
- No value is invented. Every value below comes from `content/site.json`, the page data, or a page that shows it.
- Fallback if the Rich Results Test does not pick up `author` or `image` through `@id` references: inline those nodes inside the Article (same `@id`, full properties). Google's guidelines say it understands nested or separate items, and the `@id` pattern is the common graph form, but I could not run the test (section 9).

### 5.1 Home `/` (RICH: Organization, site name. HINT: WebPage)

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.wildlifeuniverse.org/#org",
      "name": "Wildlife Universe",
      "url": "https://www.wildlifeuniverse.org/",
      "logo": {
        "@type": "ImageObject",
        "@id": "https://www.wildlifeuniverse.org/#logo",
        "url": "https://www.wildlifeuniverse.org/img/icon-512.png",
        "contentUrl": "https://www.wildlifeuniverse.org/img/icon-512.png",
        "width": 512,
        "height": 512
      },
      "description": "Species profiles, conservation stories and travel guides covering animals, plants, birds, insects and invertebrates, with IUCN Red List status on every threatened species.",
      "email": "info@wildlifeuniverse.org",
      "sameAs": [
        "https://www.facebook.com/wildlifeuniverse",
        "https://www.instagram.com/wildlifeuniiverse/",
        "https://www.threads.com/@wildlifeuniiverse",
        "https://www.youtube.com/@wildlifeuniverse",
        "https://www.tiktok.com/@wildlifeuniverse"
      ],
      "contactPoint": {
        "@type": "ContactPoint",
        "contactType": "customer support",
        "email": "info@wildlifeuniverse.org",
        "availableLanguage": "English"
      },
      "publishingPrinciples": "https://www.wildlifeuniverse.org/legal/eeat/",
      "correctionsPolicy": "https://www.wildlifeuniverse.org/legal/fact-checking/"
    },
    {
      "@type": "WebSite",
      "@id": "https://www.wildlifeuniverse.org/#website",
      "url": "https://www.wildlifeuniverse.org/",
      "name": "Wildlife Universe",
      "alternateName": "wildlifeuniverse.org",
      "description": "Species profiles, conservation stories and travel guides covering animals, plants, birds, insects and invertebrates, with IUCN Red List status on every threatened species.",
      "inLanguage": "en",
      "publisher": { "@id": "https://www.wildlifeuniverse.org/#org" }
    },
    {
      "@type": "WebPage",
      "@id": "https://www.wildlifeuniverse.org/#webpage",
      "url": "https://www.wildlifeuniverse.org/",
      "name": "Wildlife Universe: animals, plants, birds, insects and invertebrates",
      "description": "Species profiles, conservation stories and travel guides covering animals, plants, birds, insects and invertebrates, with IUCN Red List status on every threatened species.",
      "inLanguage": "en",
      "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
      "about": { "@id": "https://www.wildlifeuniverse.org/#org" }
    }
  ]
}
```

Notes: `SearchAction` removed (DEAD). `contactPoint`, `policies` are on `/contact/` and `/about/` visibly (email, the two policy links). `contactType` is free text; "customer support" mirrors Google's examples: owner to confirm (Q5). `foundingDate`, `legalName` are left out until the owner answers (Q2, Q3). No VideoObject or ItemList for the films (see 5.9).

### 5.2 Category listing `/animals/` (HINT only; page 2 and later use the same shape with `offset`)

```json
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": "https://www.wildlifeuniverse.org/#org", "name": "Wildlife Universe", "url": "https://www.wildlifeuniverse.org/",
      "logo": { "@type": "ImageObject", "@id": "https://www.wildlifeuniverse.org/#logo", "url": "https://www.wildlifeuniverse.org/img/icon-512.png", "contentUrl": "https://www.wildlifeuniverse.org/img/icon-512.png", "width": 512, "height": 512 } },
    { "@type": "WebSite", "@id": "https://www.wildlifeuniverse.org/#website", "url": "https://www.wildlifeuniverse.org/", "name": "Wildlife Universe", "inLanguage": "en", "publisher": { "@id": "https://www.wildlifeuniverse.org/#org" } },
    {
      "@type": "CollectionPage",
      "@id": "https://www.wildlifeuniverse.org/animals/#webpage",
      "url": "https://www.wildlifeuniverse.org/animals/",
      "name": "Animals: Mammals, Reptiles, Amphibians & Fish",
      "description": "Explore in-depth animal profiles covering mammals, reptiles, amphibians and fish, with habitat, behaviour and IUCN Red List conservation status from Wildlife Universe.",
      "inLanguage": "en",
      "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
      "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/animals/#breadcrumb" },
      "mainEntity": { "@id": "https://www.wildlifeuniverse.org/animals/#itemlist" }
    },
    {
      "@type": "ItemList",
      "@id": "https://www.wildlifeuniverse.org/animals/#itemlist",
      "numberOfItems": 204,
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "url": "https://www.wildlifeuniverse.org/animals/amphibians/midwife-toad/", "name": "Midwife Toad" },
        { "@type": "ListItem", "position": 2, "url": "https://www.wildlifeuniverse.org/animals/amphibians/painted-reed-frog/", "name": "Painted Reed Frog" }
      ]
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://www.wildlifeuniverse.org/animals/#breadcrumb",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://www.wildlifeuniverse.org/" },
        { "@type": "ListItem", "position": 2, "name": "Animals", "item": "https://www.wildlifeuniverse.org/animals/" }
      ]
    }
  ]
}
```

(The real output lists all 24 items of the page; two are shown here to keep the note readable. The generator I ran produced all 24.)

- BreadcrumbList: RICH (desktop). CollectionPage and ItemList: HINT. Google's Carousel feature does not cover articles, so do not expect a carousel.
- Sub-category with 3 or more articles (`/animals/mammals/`): identical, with a third breadcrumb item (Home, Animals, Mammals) and `name` "Mammals: Animals".
- **`/insects/lepidoptera/` and every listing that is `noindex`: emit no JSON-LD** (`noindex` is `list.length < 3` at label level, `listing.mjs:54,68`). Google ignores `noindex` pages; the 12 blocks are noise.
- `/redlist/` pages: same shape without ItemList (or with the species on that page), add the missing `description`, give pages 2+ the same `name` as their `<title>`.

### 5.3 Article (monarch; the elephant and baobab pages are the same shape)

RICH: Article (title, image, date), BreadcrumbList (desktop), ImageObject licence metadata (Licensable badge, not guaranteed), Organization. HINT: WebPage, `about` Taxon, `keywords`, `wordCount`, `articleSection`. DEAD and removed: FAQPage.

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://www.wildlifeuniverse.org/#org",
      "name": "Wildlife Universe",
      "url": "https://www.wildlifeuniverse.org/",
      "logo": {
        "@type": "ImageObject",
        "@id": "https://www.wildlifeuniverse.org/#logo",
        "url": "https://www.wildlifeuniverse.org/img/icon-512.png",
        "contentUrl": "https://www.wildlifeuniverse.org/img/icon-512.png",
        "width": 512,
        "height": 512
      }
    },
    {
      "@type": "Organization",
      "@id": "https://www.wildlifeuniverse.org/team/#team",
      "name": "Wildlife Universe Editorial Team",
      "url": "https://www.wildlifeuniverse.org/team/",
      "parentOrganization": { "@id": "https://www.wildlifeuniverse.org/#org" }
    },
    {
      "@type": "WebSite",
      "@id": "https://www.wildlifeuniverse.org/#website",
      "url": "https://www.wildlifeuniverse.org/",
      "name": "Wildlife Universe",
      "inLanguage": "en",
      "publisher": { "@id": "https://www.wildlifeuniverse.org/#org" }
    },
    {
      "@type": "WebPage",
      "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#webpage",
      "url": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/",
      "name": "Monarch Butterfly (Danaus plexippus): Migration and Status",
      "description": "Eastern monarchs fly thousands of kilometres to forests none of them has seen. See how they find the way and which monarchs are Vulnerable.",
      "inLanguage": "en",
      "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
      "primaryImageOfPage": { "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#primaryimage" },
      "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#breadcrumb" },
      "datePublished": "2026-12-19T18:01:00.000Z",
      "dateModified": "2026-12-19T18:01:00.000Z"
    },
    {
      "@type": "Article",
      "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#article",
      "mainEntityOfPage": { "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#webpage" },
      "headline": "Monarch Butterfly",
      "description": "Eastern monarchs fly thousands of kilometres to forests none of them has seen. See how they find the way and which monarchs are Vulnerable.",
      "image": [
        { "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#primaryimage" },
        { "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#ogimage" }
      ],
      "datePublished": "2026-12-19T18:01:00.000Z",
      "dateModified": "2026-12-19T18:01:00.000Z",
      "author": { "@id": "https://www.wildlifeuniverse.org/team/#team" },
      "publisher": { "@id": "https://www.wildlifeuniverse.org/#org" },
      "articleSection": "Insects",
      "inLanguage": "en",
      "wordCount": 2701,
      "keywords": "monarch butterfly, Danaus plexippus, migration, milkweed, Lepidoptera, Nymphalidae, butterflies, insects, Least Concern, Vulnerable, migratory subspecies, overwintering, pollinators",
      "about": { "@type": "Taxon", "name": "Danaus plexippus", "taxonRank": "species", "alternateName": "Monarch Butterfly" }
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#breadcrumb",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://www.wildlifeuniverse.org/" },
        { "@type": "ListItem", "position": 2, "name": "Insects", "item": "https://www.wildlifeuniverse.org/insects/" },
        { "@type": "ListItem", "position": 3, "name": "Monarch Butterfly", "item": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/" }
      ]
    },
    {
      "@type": "ImageObject",
      "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#primaryimage",
      "url": "https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-1280.webp",
      "contentUrl": "https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-1280.webp",
      "caption": "Monarch Butterfly",
      "creditText": "Mike Peel, CC BY-SA 4.0, via Wikimedia Commons",
      "license": "https://creativecommons.org/licenses/by-sa/4.0/",
      "acquireLicensePage": "https://commons.wikimedia.org/wiki/File:At_Mariposario_del_Drago_2022_019.jpg"
    },
    {
      "@type": "ImageObject",
      "@id": "https://www.wildlifeuniverse.org/insects/lepidoptera/monarch-butterfly/#ogimage",
      "url": "https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-og.jpg",
      "contentUrl": "https://www.wildlifeuniverse.org/img/covers/monarch-butterfly-og.jpg",
      "width": 1200,
      "height": 630,
      "caption": "Monarch Butterfly",
      "creditText": "Mike Peel, CC BY-SA 4.0, via Wikimedia Commons",
      "license": "https://creativecommons.org/licenses/by-sa/4.0/",
      "acquireLicensePage": "https://commons.wikimedia.org/wiki/File:At_Mariposario_del_Drago_2022_019.jpg"
    }
  ]
}
```

This block is the exact output of the prototype builder in section 7, run on the real `monarch-butterfly` record. In `article.mjs` use `coverAlt(p)` for `caption` (it gives "Monarch Butterfly (Danaus plexippus)" style text); the prototype used the title.

Per-property decisions:

- **Breadcrumb has three items here, not four**, because `/insects/lepidoptera/` is `noindex`. The visible breadcrumb on the page is unchanged. 12 articles are affected (10 insects, 1 song bird, 1 posts label). The Google breadcrumb doc does not require markup to mirror the visible trail.
- **`headline`** stays the common name (H1). Keep the `.slice(0, 110)` guard.
- **Dates**: keep as they are. Never touch `updated` without a content change.
- **Images**: Phase 1 (JSON-LD only) lists the two existing renditions. Phase 2 (build step, section 7.4) adds `-16x9.jpg` (1280x720), `-4x3.jpg` (1200x900), `-1x1.jpg` (1200x1200) and lists them first, each as its own ImageObject with the same credit. Do not set `width`/`height` on the 1280 WebP unless read from the file (the stored ratio is rounded and is off by one pixel for the monarch file).
- **Licence fields** only when the data supports them:
  - `creditText` = "photographer, licence name, via source", cleaned ("Mike Peel ." becomes "Mike Peel"). Emitted for 646 of 673 articles.
  - `license` + `acquireLicensePage` only when a licence URL exists (564). The 91 "Public domain" and 6 GFDL entries: public domain has no URL in the data, so `creditText` only unless the owner approves the Public Domain Mark URL (Q7); GFDL URL is present.
  - `creator` is not emitted: the data cannot tell a person from an organisation ("NOAA Photo Library", "USFWS Mountain-Prairie", "MDC Seamarc Maldives" sit beside personal names). `creditText` satisfies Google's "at least one of" rule. Add `creator` later only with a reviewed `artistType` field.
  - 52 covers have no photographer recorded; 17 of those are iNaturalist photos that also have no licence in the data. With neither a photographer nor a licence URL there is nothing true to say, so no credit fields are emitted (27 articles; the image stays a plain reference).
  - For birds, mammals, plants and reptiles the visible hero is often a cut-out derived from the cover. The cut-out URL is not marked up; the cover is. Add the cut-out only if the owner wants it in Images with licence data.
- **`about` Taxon** (HINT only; 619 of 673 articles have a binomial). It describes the species shown in the hero (visible scientific name). `taxonRank: "species"` is only written when `p.scientific` matches `^[A-Z][a-z-]+ [a-z-]+$`; subspecies ("Panthera tigris tigris"), families and orders get no `about`. Taxon is flagged "new" on schema.org, so confirm the Schema Markup Validator accepts it (not run). Skip this property entirely if you prefer a smaller payload: nothing in Google depends on it.
- **FAQPage removed.** Average JSON-LD per article: 9,710 characters now (7,992 of them FAQ); 4,430 with the target graph and no FAQ (measured on all 673 articles by the prototype). If the owner wants the FAQ kept for non-Google readers, it is harmless but does nothing in Google.
- **Plants and animals**: identical template. The only differences are values (`articleSection` "Plants"/"Animals", breadcrumb labels, credit). Real output for these two pages was generated and passed the same checks: `/animals/mammals/asian-elephant/` (credit "Yathin S Krishnappa, CC BY-SA 3.0, via Wikimedia Commons", licence `.../by-sa/3.0/`) and `/plants/trees/african-baobab/` (credit "Ferdinand Reus from Arnhem, Holland, CC BY-SA 2.0, via Wikimedia Commons").

### 5.4 About `/about/` (RICH: Organization. HINT: AboutPage)

Graph = full Organization (same as 5.1), compact WebSite, then:

```json
{
  "@type": "AboutPage",
  "@id": "https://www.wildlifeuniverse.org/about/#webpage",
  "url": "https://www.wildlifeuniverse.org/about/",
  "name": "About",
  "description": "Wildlife Universe publishes species profiles, conservation stories and travel guides on animals, plants, birds, insects and invertebrates.",
  "inLanguage": "en",
  "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
  "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/about/#breadcrumb" },
  "about": { "@id": "https://www.wildlifeuniverse.org/#org" }
}
```

plus a 2-item BreadcrumbList (`/about/#breadcrumb`: Home, About). The page links `/legal/eeat/` and `/legal/fact-checking/` in the text, which is what `publishingPrinciples` and `correctionsPolicy` in the Organization point to (HINT).

### 5.5 Team `/team/` (HINT, optional ProfilePage)

This is the URL the Article `author` points to. Google's Article page says an internal author profile should use ProfilePage markup, and ProfilePage allows an Organization as `mainEntity`.

```json
{ "@type": "Organization", "@id": "https://www.wildlifeuniverse.org/team/#team", "name": "Wildlife Universe Editorial Team", "url": "https://www.wildlifeuniverse.org/team/", "parentOrganization": { "@id": "https://www.wildlifeuniverse.org/#org" } },
{ "@type": "ProfilePage", "@id": "https://www.wildlifeuniverse.org/team/#webpage", "url": "https://www.wildlifeuniverse.org/team/", "name": "Editorial team",
  "description": "How bylines work on Wildlife Universe and how to pitch a story.", "inLanguage": "en",
  "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
  "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/team/#breadcrumb" },
  "mainEntity": { "@id": "https://www.wildlifeuniverse.org/team/#team" } }
```

with compact Organization and WebSite and a 2-item breadcrumb (Home, Editorial team). Google's doc does not say whether organisation-bylined pages benefit; no visible result is promised. If unsure, use plain `WebPage` instead.

### 5.6 Contact `/contact/` (HINT; ContactPoint feeds the Organization signal)

Full Organization (it carries the `contactPoint` whose email is the page's main content), compact WebSite, then:

```json
{ "@type": "ContactPage", "@id": "https://www.wildlifeuniverse.org/contact/#webpage", "url": "https://www.wildlifeuniverse.org/contact/", "name": "Contact",
  "description": "How to contact the Wildlife Universe team.", "inLanguage": "en",
  "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
  "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/contact/#breadcrumb" } }
```

plus breadcrumb (Home, Contact).

### 5.7 Legal `/legal/privacy/` and the other policy pages, `/credits/`, `/advertise/`, `/sitemap/` (HINT)

Compact Organization, compact WebSite, `WebPage` node, 2-item breadcrumb. Policy pages show "Last updated 22 December 2026" (`UPDATED` in `static.mjs:6`), so `dateModified` can be added there, derived from that constant:

```json
{ "@type": "WebPage", "@id": "https://www.wildlifeuniverse.org/legal/privacy/#webpage", "url": "https://www.wildlifeuniverse.org/legal/privacy/",
  "name": "Privacy policy", "description": "What this site collects, why, and the choices you have.", "inLanguage": "en",
  "isPartOf": { "@id": "https://www.wildlifeuniverse.org/#website" },
  "breadcrumb": { "@id": "https://www.wildlifeuniverse.org/legal/privacy/#breadcrumb" },
  "dateModified": "2026-12-22" }
```

### 5.8 Newsletter, search, 404, offline

`/newsletter/`, `/search/`, `/404.html`, `/offline.html` are `noindex`. Emit nothing (as today). Do not add `SearchAction` anywhere.

### 5.9 Videos: why nothing is marked up, and the one case that could be

Facts: `content/videos.json` has 12 YouTube films in `section: documentaries` and 6 TikTok shorts (self-hosted MP4 in `/media/shorts/`). 11 films are other channels' work (Netflix x3, BBC Earth, DW Documentary, Cornell Lab of Ornithology, Pangolin.Africa, Real Wild, "Free Documentary - Nature" x3); only `WW0ibGA57jw` "AFRICA WILDLIFE" (channel "Wildlife Universe", 2,812 s, uploaded 2021-04-04) is the owner's. They sit in a home-page carousel, and the iframe (`youtube-nocookie.com/embed/...`) is created in `site.js` only after a click.

- Google's video indexing wants a **watch page** whose "main purpose is to show users a single video"; a page listing "multiple videos of equal prominence" does not qualify, and Google advises against relying on a user action to load the video. The home page fails both. VideoObject there would be a HINT at best, so do not add it.
- Marking up other people's films as the site's own content would misrepresent them; with the new `creator` property it would be accurate but pointless without a watch page.
- Only if the owner wants "AFRICA WILDLIFE" to rank in video results: create a dedicated page (for example `/films/africa-wildlife/`) with the player visible on load, a short text, and this node (RICH if indexed, not guaranteed). Values are from `videos.json`; `uploadDate` has no time or timezone in the data, so the exact timestamp must come from YouTube Studio (Q9):

```json
{
  "@type": "VideoObject",
  "@id": "https://www.wildlifeuniverse.org/films/africa-wildlife/#video",
  "name": "Africa Wildlife",
  "description": "Explore the natural wilderness of Africa and its many wild animal species.",
  "thumbnailUrl": "https://i.ytimg.com/vi/WW0ibGA57jw/hqdefault.jpg",
  "uploadDate": "2021-04-04",
  "duration": "PT46M52S",
  "embedUrl": "https://www.youtube.com/embed/WW0ibGA57jw",
  "creator": { "@id": "https://www.wildlifeuniverse.org/#org" }
}
```

`PT46M52S` is 2,812 seconds. The page embeds the nocookie host; whether Google matches `youtube.com/embed` markup to a `youtube-nocookie.com` iframe is not documented in what I read, so check in URL Inspection after publishing. The 6 shorts have `contentUrl` MP4 files and could get the same treatment on their own pages; same watch-page rule.

### 5.10 Do not add

| Markup | Reason |
|---|---|
| FAQPage | DEAD since 7 May 2026. |
| SearchAction | DEAD; target is `noindex` and blocked. |
| HowTo, Review, AggregateRating, Product, Event, Recipe, LocalBusiness | No such content. |
| Dataset | Dataset Search only; no downloadable data. |
| Speakable | Beta, US English, news framing. |
| Person authors | Policy is one organisation byline (see `/team/`). Do not invent people. |
| VideoObject on home | Not a watch page; mostly third-party films. |
| `NewsMediaOrganization`, `Periodical` types | The site calls itself "an independent publication"; "Organization" is accurate. |
| ItemList carousel hopes | Google's carousel does not cover articles. |

---

## 6. Questions for the owner (values not in the repo)

1. **Social profiles.** Are the five `sameAs` URLs correct and yours? Instagram and Threads use `wildlifeuniiverse` (two i), the other three `wildlifeuniverse`. Typo in `content/site.json` or the real handles? Any other official profile (X, LinkedIn, Pinterest, Wikidata or Wikipedia entry)?
2. **Legal name.** Is "Wildlife Universe" the legal name, or is there a registered entity (for `legalName`)? The terms say only "the operator's jurisdiction".
3. **Founding date.** Do you want `foundingDate` published? (Nothing in the site states one.)
4. **Logo.** Is `img/icon-512.png` (the elephant in a circle) your official logo and licensed for this use? Is there a wordmark or square logo you prefer in Google? (Google needs at least 112x112, crawlable.)
5. **Contact point.** OK to publish `info@wildlifeuniverse.org` as `contactPoint` (already on `/contact/`)? Is "customer support" the right `contactType` label, or something like "editorial"? Is "reply within two business days" still true (not marked up, only on the page)?
6. **Author entity.** Keep "Wildlife Universe Editorial Team" as a separate child organisation (recommended) or make the author `#org` itself?
7. **Image licences.** Confirm you want the licence of third-party CC photos published as `license` (statement of the photo's own terms; this is what enables the Licensable badge). For the 91 "Public domain" covers: add the Public Domain Mark URL (`https://creativecommons.org/publicdomain/mark/1.0/`), or leave without `license`?
8. **Missing credit data.** 52 covers have no photographer recorded (17 of them iNaturalist photos, which also lack a licence in the data). Fill from the iNaturalist API / Commons, or accept no licence block for them? (Self-hosting the 17 iNaturalist images would also give them og crops and ratio crops.)
9. **Films.** Do you want a watch page for your own "AFRICA WILDLIFE" film (and, later, your own shorts)? If so, the exact YouTube upload timestamp.
10. **FAQ.** Confirm removing FAQPage (recommended) or keeping it for non-Google readers.
11. **Image crops.** Approve generating three extra crops per cover (about 1,900 files, roughly 100 MB estimated from the 52 KB size of one existing og crop; `docs/` holds 7,194 files and 924 MB now; check Cloudflare's current file-count limit for Workers static assets before adding them, I did not verify it).

---

## 7. Where to change the code

### 7.1 New file `src/lib/jsonld.mjs`

This is the tested prototype (I ran it against all 673 real posts; see section 9). Only the import line differs from the test copy.

```js
import { site, absolute } from './data.mjs';

export const ID = {
  org: `${site.url}/#org`,
  website: `${site.url}/#website`,
  logo: `${site.url}/#logo`,
  team: `${site.url}/team/#team`,
};
export const at = (path, frag) => `${absolute(path)}#${frag}`;
export const graph = (...nodes) => ({ '@context': 'https://schema.org', '@graph': nodes.flat().filter(Boolean) });

export function orgNode({ full = false } = {}) {
  const logoUrl = absolute('/img/icon-512.png');
  const n = {
    '@type': 'Organization', '@id': ID.org, name: site.name, url: `${site.url}/`,
    logo: { '@type': 'ImageObject', '@id': ID.logo, url: logoUrl, contentUrl: logoUrl, width: 512, height: 512 },
  };
  if (!full) return n;
  return {
    ...n,
    description: site.description,
    email: site.email,
    sameAs: site.social.map((s) => s.href),
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: site.email, availableLanguage: 'English' },
    publishingPrinciples: absolute('/legal/eeat/'),
    correctionsPolicy: absolute('/legal/fact-checking/'),
  };
}
export const teamNode = () => ({ '@type': 'Organization', '@id': ID.team, name: site.byline, url: absolute('/team/'), parentOrganization: { '@id': ID.org } });
export const websiteNode = ({ full = false } = {}) => ({
  '@type': 'WebSite', '@id': ID.website, url: `${site.url}/`, name: site.name,
  ...(full && { alternateName: new URL(site.url).hostname.replace(/^www\./, ''), description: site.description }),
  inLanguage: 'en', publisher: { '@id': ID.org },
});
export function webPageNode({ type = 'WebPage', path, name, description, primaryImage, breadcrumb = true, extra = {} }) {
  return {
    '@type': type, '@id': at(path, 'webpage'), url: absolute(path), name, ...(description && { description }), inLanguage: 'en',
    isPartOf: { '@id': ID.website },
    ...(primaryImage && { primaryImageOfPage: { '@id': primaryImage } }),
    ...(breadcrumb && { breadcrumb: { '@id': at(path, 'breadcrumb') } }),
    ...extra,
  };
}
export const breadcrumbNode = (path, trail) => ({
  '@type': 'BreadcrumbList', '@id': at(path, 'breadcrumb'),
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: absolute(t.href) })),
});
export function itemListNode(path, { total, offset = 0, items }) {
  return {
    '@type': 'ItemList', '@id': at(path, 'itemlist'), numberOfItems: total,
    itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: offset + i + 1, url: absolute(p.url), name: p.title })),
  };
}

// "Mike Peel ." -> "Mike Peel"
const tidy = (s) => String(s || '').replace(/\s*\[\d+\]\s*$/, '').replace(/[\s.]+$/, '').trim();
// cc URLs come as http://, with /deed.en or without the trailing slash: use the canonical https form with a slash
const licenseUrl = (u) => {
  if (!u) return '';
  u = u.replace(/^http:\/\//, 'https://');
  if (/^https:\/\/creativecommons\.org\//.test(u)) u = u.replace(/\/deed\.[a-z-]+$/i, '').replace(/\/?$/, '/');
  return u;
};
// url must be absolute. credit = cover(p).credit ({ by, license, licenseUrl, href, source }) or null.
export function imageNode({ id, url, width, height, caption, credit }) {
  const n = { '@type': 'ImageObject', '@id': id, url, contentUrl: url, ...(width && { width, height }), ...(caption && { caption }) };
  const by = tidy(credit?.by), lic = licenseUrl(credit?.licenseUrl);
  if (by || lic) {
    n.creditText = [by, credit.license, credit.source && `via ${credit.source}`].filter(Boolean).join(', ');
    if (lic) { n.license = lic; if (credit.href) n.acquireLicensePage = credit.href; }
  }
  return n;
}
```

Caveat in `tidy`: it strips a final "." so a name such as "J. Smith Jr." would lose its period; harmless for `creditText`, but review the 7 affected names if it matters.

### 7.2 Call sites

| File and lines | Change |
|---|---|
| `src/templates/article.mjs:133-146` | Replace the `ld` array by one graph (below). Delete the FAQPage line (146). Keep `trail` (line 129) for the visible breadcrumb; build a separate `ldTrail`. Add `import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, imageNode } from '../lib/jsonld.mjs';` and `postsIn` is already imported. |
| `src/templates/home.mjs:314-317` | `jsonld: [graph(orgNode({ full: true }), websiteNode({ full: true }), webPageNode({ path: '/', name: <the title string passed to page()>, description: site.description, breadcrumb: false, extra: { about: { '@id': ID.org } } }))]` |
| `src/templates/listing.mjs:69-72` (`listingPage`) | `jsonld: noindexNow ? [] : [graph(orgNode(), websiteNode(), webPageNode({ type: 'CollectionPage', path: pagePath(base, pageNo), name: t, description: desc, extra: { mainEntity: { '@id': at(pagePath(base, pageNo), 'itemlist') } } }), itemListNode(pagePath(base, pageNo), { total: list.length, offset: from, items: slice }), breadcrumbNode(pagePath(base, pageNo), trail))]` where `noindexNow` is the same expression already passed as `noindex:` (line 68). `from` is already in scope. |
| `src/templates/listing.mjs:210-213` (Red List) | Same graph without ItemList (or with the page's species); add `description`; use the page's own title as `name`. |
| `src/templates/static.mjs:27-30` | Per kind: `about` -> `AboutPage` + `orgNode({full:true})` + `about: {@id: ID.org}`; `contact` -> `ContactPage` + full org; `team` -> `ProfilePage` + `teamNode()` + `mainEntity: {@id: ID.team}`; `legal` -> add `dateModified` from `UPDATED` (`new Date(UPDATED + ' UTC').toISOString().slice(0,10)`, tested in Node 24); everything else plain `WebPage`. Keep `noindex ? [] : ...`. |
| `src/templates/layout.mjs:7, 122` | No change. |
| `content/site.json` | Add only after the owner answers: `org.legalName`, `org.foundingDate`; correct `social` if a handle is wrong. |
| `src/lib/data.mjs:41` | Optional: also normalise `licenseUrl` for local and story covers (`imageNode` already does it at output time). |

Article graph for `article.mjs` (replaces lines 133-146):

```js
const labelIndexable = label && postsIn(p.category, label.slug).length >= 3;   // label pages with fewer than 3 articles are noindex (listing.mjs)
const ldTrail = [{ name: 'Home', href: '/' }, { name: cat.name, href: cat.url }, ...(labelIndexable ? [{ name: label.name, href: label.url }] : []), { name: p.title, href: p.url }];
const imgs = [
  imageNode({ id: at(p.url, 'primaryimage'), url: c.local ? absolute(c.src(1280)) : c.src(1280), caption: alt, credit: c.credit }),
  c.og && imageNode({ id: at(p.url, 'ogimage'), url: absolute(c.og), width: 1200, height: 630, caption: alt, credit: c.credit }),
].filter(Boolean);
const title = p.metaTitle ? p.metaTitle.replace(/\s*\|\s*Wildlife Universe$/i, '') : p.title;   // the same string passed to page()
const isBinomial = p.scientific && /^[A-Z][a-z-]+ [a-z-]+$/.test(p.scientific.trim());
const ld = [graph(
  orgNode(), teamNode(), websiteNode(),
  webPageNode({ path: p.url, name: title, description: p.description || p.excerpt, primaryImage: imgs[0]['@id'], extra: { datePublished: isoDate(p.published), dateModified: isoDate(p.updated || p.published) } }),
  {
    '@type': 'Article', '@id': at(p.url, 'article'), mainEntityOfPage: { '@id': at(p.url, 'webpage') },
    headline: p.title.slice(0, 110), description: p.description || p.excerpt,
    image: imgs.map((i) => ({ '@id': i['@id'] })),
    datePublished: isoDate(p.published), dateModified: isoDate(p.updated || p.published),
    author: { '@id': ID.team }, publisher: { '@id': ID.org },
    articleSection: cat.name, inLanguage: 'en', wordCount: stripTags(body).split(/\s+/).filter(Boolean).length,
    ...(p.tags.length && { keywords: p.tags.join(', ') }),
    ...(isBinomial && { about: { '@type': 'Taxon', name: p.scientific.trim(), taxonRank: 'species', alternateName: p.title } }),
  },
  breadcrumbNode(p.url, ldTrail), ...imgs,
)];
```

### 7.3 Data fixes found on the way

- `keywords:""` on 2 articles: fixed by the `p.tags.length &&` guard above.
- `/insects/*` label crumbs: fixed by `labelIndexable`.
- Licence URL variants: fixed in `imageNode`.

### 7.4 Optional phase 2: three ratio crops

`tools/self-host-covers.mjs:122` already makes the og crop with ffmpeg:

```js
if (og) await run('ffmpeg', ['-v','error','-y','-i',src,'-vf','scale=1200:630:force_original_aspect_ratio=increase:flags=lanczos,crop=1200:630:(iw-1200)/2:(ih-630)*0.3','-q:v','7','-frames:v','1', join(OUT, `${slug}-og.jpg`)]);
```

Add three more calls with the same pattern (`1280x720`, `1200x900`, `1200x1200`), record `crops: true` in `content/local-covers.json`, expose `c.crops` from `cover()` (`data.mjs:162-171`), and list the three ImageObjects first in `imgs`. Use `content/cover-focus.json` for the vertical offset where it exists (the `0.3` factor above is the fixed default for og). Portrait covers (183 at a ratio below 1) crop hardest; check a few by eye.

---

## 8. Test plan

### 8.1 Offline (no network)

1. `node build.mjs`.
2. Run the checker below on `docs/`: `node tools/check-jsonld.mjs docs` (save as `tools/check-jsonld.mjs`; zero dependencies). It parses every JSON-LD block; resolves every `{"@id"}` reference inside the page; rejects empty values, `http://` URLs, creativecommons URLs without the trailing slash; checks Article (headline length, ISO 8601 dates with timezone, modified not before published, image and author present), BreadcrumbList (two or more items, positions), `ImageObject` URL, page `url` equal to `<link rel="canonical">`; and flags any indexable page without JSON-LD.
3. Expected on the current site: 2 problems (the two empty `keywords`). Expected after the change: 0.
4. Spot-check counts after the build: `grep -c FAQPage` over `docs` is 0; no `SearchAction`; `/insects/lepidoptera/index.html` has no `ld+json`.
5. Liveness (needs network): re-run the curl sweep (code in 8.3) on the new URL set. The change adds no new URLs except `#fragment` ids.

```js
#!/usr/bin/env node
// Offline JSON-LD check for the built site. Usage: node tools/check-jsonld.mjs [docs-dir]   (zero dependencies)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DOCS = resolve(process.argv[2] || 'docs');
const SITE = 'https://www.wildlifeuniverse.org';
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.html$/.test(f) && files.push(p); } })(DOCS);

const problems = [], stats = { pages: 0, indexable: 0, withLd: 0, blocks: 0, nodes: 0 };
const bad = (file, msg) => problems.push(`${file.slice(DOCS.length)}: ${msg}`);
const walkObj = (o, fn, path = '') => { if (Array.isArray(o)) o.forEach((v, i) => walkObj(v, fn, `${path}[${i}]`)); else if (o && typeof o === 'object') { fn(o, path); for (const [k, v] of Object.entries(o)) walkObj(v, fn, `${path}.${k}`); } };
const TZ = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;

for (const file of files) {
  const html = readFileSync(file, 'utf8'); stats.pages++;
  const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
  const refresh = /http-equiv="refresh"/i.test(html);
  const canonical = (/<link rel="canonical" href="([^"]*)"/.exec(html) || [])[1];
  const raws = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!noindex && !refresh) stats.indexable++;
  if (raws.length) stats.withLd++;
  if (!raws.length) { if (!noindex && !refresh) bad(file, 'indexable page without JSON-LD'); continue; }
  const blocks = [];
  for (const r of raws) { try { blocks.push(JSON.parse(r)); } catch (e) { bad(file, `invalid JSON: ${e.message}`); } }
  stats.blocks += blocks.length;
  const nodes = blocks.flatMap((b) => (Array.isArray(b['@graph']) ? b['@graph'] : [b]));
  stats.nodes += nodes.length;
  const ids = new Map();
  walkObj(nodes, (o) => { if (o['@id'] && Object.keys(o).length > 1) { if (ids.has(o['@id']) && ids.get(o['@id']) !== o) bad(file, `@id defined twice: ${o['@id']}`); ids.set(o['@id'], o); } });
  walkObj(nodes, (o, path) => {
    if (Object.keys(o).length === 1 && o['@id'] && !ids.has(o['@id'])) bad(file, `unresolved @id reference ${o['@id']} at ${path}`);
    for (const [k, v] of Object.entries(o)) {
      if (v === '' || v === null || v === undefined) bad(file, `empty "${k}" at ${path}`);
      if (typeof v === 'string' && /^http:\/\//.test(v)) bad(file, `http:// URL in "${k}": ${v}`);
      if (typeof v === 'string' && v.startsWith(SITE) && /\s/.test(v)) bad(file, `whitespace in URL ${v}`);
      if (typeof v === 'string' && /creativecommons\.org\/licenses/.test(v) && !v.endsWith('/')) bad(file, `licence URL without trailing slash: ${v}`);
    }
  });
  for (const n of nodes) {
    const t = [].concat(n['@type']);
    if (t.includes('Article')) {
      if (!n.headline || n.headline.length > 110) bad(file, `headline length ${n.headline && n.headline.length}`);
      for (const k of ['datePublished', 'dateModified']) if (!TZ.test(n[k] || '')) bad(file, `${k} not ISO 8601 with timezone: ${n[k]}`);
      if (n.dateModified < n.datePublished) bad(file, 'dateModified before datePublished');
      if (!n.image || !n.image.length) bad(file, 'Article without image');
      if (!n.author) bad(file, 'Article without author');
    }
    if (t.includes('BreadcrumbList')) {
      const it = n.itemListElement || [];
      if (it.length < 2) bad(file, 'BreadcrumbList with fewer than 2 items');
      it.forEach((x, i) => { if (x.position !== i + 1 || !x.name || !x.item) bad(file, `breadcrumb item ${i + 1} incomplete`); });
    }
    if (t.includes('ImageObject') && !(n.contentUrl || n.url)) bad(file, 'ImageObject without contentUrl/url');
    if (t.some((x) => /Page$/.test(x)) && n.url && canonical && n.url !== canonical) bad(file, `page url ${n.url} differs from canonical ${canonical}`);
  }
}
console.log(JSON.stringify(stats));
console.log(`problems: ${problems.length}`);
const byMsg = {};
for (const p of problems) { const m = p.replace(/^[^:]*: /, '').replace(/https?:\/\/\S+/g, '<url>').replace(/\d+/g, 'N'); (byMsg[m] ||= []).push(p); }
for (const [m, list] of Object.entries(byMsg)) console.log(`  ${list.length} x ${m}   e.g. ${list[0].slice(0, 140)}`);
process.exitCode = problems.length ? 1 : 0;
```

### 8.2 Public validators (manual, after deploy; not run for this note)

Test these URLs, one per template:

| Template | URL | Tool | What to look for |
|---|---|---|---|
| Home | `https://www.wildlifeuniverse.org/` | Schema Markup Validator (validator.schema.org) | Organization, WebSite, WebPage parse with no errors; `alternateName` accepted. Rich Results Test does not support site names. |
| Article (insect) | `/insects/lepidoptera/monarch-butterfly/` | Rich Results Test (search.google.com/test/rich-results) | Detected: Article, Breadcrumbs, Image metadata. Confirm `author`, `image` and `publisher` resolve through the `@id` references (if not, use the inline fallback in 5.0). Then Schema Markup Validator for `Taxon`. |
| Article (animal) | `/animals/mammals/asian-elephant/` | Rich Results Test | Image metadata with licence. |
| Article (plant) | `/plants/trees/african-baobab/` | Rich Results Test | Same. |
| Article with no licence URL | one of the 91 public-domain covers | Rich Results Test | `creditText` only, no warning about missing `license`. |
| Category | `/animals/` | Schema Markup Validator | CollectionPage, ItemList, BreadcrumbList. No rich result expected. |
| About, Contact | `/about/`, `/contact/` | Schema Markup Validator | AboutPage and ContactPage link to `#org`; ContactPoint valid. |
| Team | `/team/` | Rich Results Test | ProfilePage detected (optional feature). |
| After deploy | any of the above | Search Console URL Inspection (Test live URL) | Googlebot sees the same JSON-LD; request indexing for the home and one article. Allow days for recrawl (image licence docs say "several days"). |

Search Console: watch the Breadcrumbs enhancement report; do not expect or wait for an FAQ report (being removed). A "Merchant" or "Review" report is irrelevant here.

### 8.3 Liveness sweep (what I ran)

```bash
# urls.txt = distinct url/item/@id/logo/image values extracted from the built JSON-LD
cat urls.txt | xargs -P 8 -I{} sh -c 'c=$(curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}" --max-time 25 "{}"); echo "$c {}"' > curl-results.txt
awk '{print $1}' curl-results.txt | sort | uniq -c        # 2127 x 200
```

---

## 9. What was run, what was not

Run, with output read:

- Python JSON parse of every `<script type="application/ld+json">` in all 872 built HTML files: 2,263 blocks, 0 parse errors; type counts as in section 2.
- Curl on 2,127 distinct JSON-LD URLs plus 12 extra URLs (section 4): all 200 except the deliberate 404 test.
- The checker in 8.1 on the current `docs/`: 872 pages, 784 indexable, 2 problems (empty `keywords`).
- The prototype builder (7.1 plus the call-site logic) on all 673 posts and on 10 sample pages (home, monarch, elephant, baobab, `/animals/`, `/animals/mammals/`, about, team, contact, privacy), reading the real `content/` data through `src/lib/data.mjs` (read only). 0 problems from my own checks (round trip, unresolved references, duplicate ids, unexpected hosts, licence URLs, Article dates, breadcrumbs). Size: 9,710 characters of JSON-LD per article before, 4,430 after (7,992 of the 9,710 were FAQ).
- The 8.1 checker on those 10 sample pages written into a temp folder: 0 problems; a negative control (one broken `@id`, one empty value) produced exactly 2 problems.

Not run:

- Google Rich Results Test, Schema Markup Validator, URL Inspection, Search Console: they need a browser or a Google account. Section 8.2 lists what to test.
- Whether Google resolves `author`, `publisher` and `image` through `@id` references in a graph exactly as it does inline nodes. This is the common graph pattern and Google's guidelines say it understands separate items, but it is untested here; the inline fallback is in 5.0.
- Whether the social accounts exist and match the handles (login walls return 200).
- Whether `Taxon` is accepted without warning by the Schema Markup Validator.

Caveat on sources: the Google pages were read through a page-to-text summariser, so quoted wording is as returned; I cross-checked the FAQ end date against three sources (the changelog page, seroundtable.com, and the 301 redirect of the old FAQ doc URL, observed with curl). Re-read the Article, Organization and image-licence pages before relying on exact phrases.

---

## 10. Sources consulted

Google Search Central:

- https://developers.google.com/search/docs/appearance/structured-data/article
- https://developers.google.com/search/docs/appearance/structured-data/search-gallery
- https://developers.google.com/search/docs/appearance/structured-data/organization
- https://developers.google.com/search/docs/appearance/structured-data/breadcrumb
- https://developers.google.com/search/docs/appearance/structured-data/faqpage (301 to the changelog entry "removing-faq-rich-result")
- https://developers.google.com/search/updates (2025 and 2026 entries)
- https://developers.google.com/search/blog/2023/08/howto-faq-changes
- https://developers.google.com/search/docs/appearance/structured-data/video
- https://developers.google.com/search/docs/appearance/video
- https://developers.google.com/search/docs/appearance/structured-data/image-license-metadata
- https://developers.google.com/search/docs/appearance/structured-data/sitelinks-searchbox
- https://developers.google.com/search/docs/appearance/site-names
- https://developers.google.com/search/docs/appearance/structured-data/carousel
- https://developers.google.com/search/docs/appearance/structured-data/speakable
- https://developers.google.com/search/docs/appearance/structured-data/dataset
- https://developers.google.com/search/docs/appearance/structured-data/profile-page
- https://developers.google.com/search/docs/appearance/structured-data/sd-policies

Vocabularies and other:

- https://schema.org/Organization, https://schema.org/ImageObject, https://schema.org/Taxon (V30.1, 2026-09-16)
- https://bioschemas.org/profiles/Taxon/1.0-RELEASE
- https://www.seroundtable.com/google-drops-faq-rich-results-41298.html (secondary, for the Search Console and API dates)
- A web search on the FAQ deprecation returned several news write-ups that agree on 7 May 2026; only the Google pages and seroundtable were used for facts.

Project files read: `content/site.json`, `content/videos.json`, `content/posts.json`, `content/covers.json`, `content/local-covers.json`, `src/templates/{layout,article,home,listing,static,reader}.mjs`, `src/lib/data.mjs`, `tools/self-host-covers.mjs`, `docs/robots.txt`, `docs/sitemap.xml`, `wrangler.jsonc`.
