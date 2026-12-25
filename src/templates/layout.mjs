import { html, raw, esc, attr } from '../lib/html.mjs';
import { site, absolute, images } from '../lib/data.mjs';
import { sideRail, header, menu, footer, cutFor, cutSrcset, BIRD_SIZES } from './components.mjs';
import { adsHead, adsScript, adsVerify } from '../lib/ads.mjs';

export const assetPaths = { css: '/assets/site.css', js: '/assets/site.js' };

const ldJson = (obj) => raw(`<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`);

// Matches the <source media> rules used in the hero so the browser fetches the right file early.
function heroPreload(key) {
  const m = images[key];
  const set = (mobile) => (mobile ? [...m.mobile.widths, ...(m.mobile.avifWidths || [])].map((w) => `/img/${key}-m-${w}.avif ${w}w`) : [...m.widths, ...(m.avifWidths || [])].map((w) => `/img/${key}-${w}.avif ${w}w`)).join(', ');
  return html`<link rel="preload" as="image" type="image/avif" media="(max-aspect-ratio: 7/8)" imagesrcset="${set(true)}" imagesizes="100vw" fetchpriority="high">
<link rel="preload" as="image" type="image/avif" media="(min-aspect-ratio: 7/8)" imagesrcset="${set(false)}" imagesizes="100vw" fetchpriority="high">`;
}

// The cut-out hero is a transparent photo plus a serif headline: fetch both before the stylesheet asks.
const birdPreload = (x) => html`${x && x !== true ? html`<link rel="preload" as="image" type="image/webp" imagesrcset="${cutSrcset(typeof x === 'string' ? cutFor(x) : x)}" imagesizes="${BIRD_SIZES}" fetchpriority="high">` : ''}
<link rel="preload" href="/fonts/libre-baskerville-latin-400.woff2" as="font" type="font/woff2" crossorigin>`;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// <title>: brand when it fits; search results show about 60 characters, so long names lose the brand first,
// and past 70 characters the descriptor after the colon goes too ("Reindeer (Rangifer tarandus)").
export function seoTitle(raw, home = false) {
  const t = clean(raw);
  if (home) return t;
  const branded = `${t} | ${site.name}`;
  if (branded.length <= 62) return branded;
  if (t.length <= 70) return t;
  const head = t.split(/:\s/)[0];
  if (head !== t && head.length >= 18) return head.length + site.name.length + 3 <= 62 ? `${head} | ${site.name}` : head;
  return t;
}

// Meta description: one clean sentence or two, no longer than a result snippet shows (about 155 characters).
// Order of preference: the whole text; whole sentences of a useful length; the text with its asides taken out
// (scientific names in brackets, then dashed asides); a cut at a clause; and only then a cut mid-sentence with an ellipsis.
function fitDescription(d, max) {
  if (d.length <= max) return d;
  const cut = d.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return sentence >= 100 ? cut.slice(0, sentence + 1) : '';
}
export function seoDescription(raw, max = 158, ellipsis = true) {
  const d = clean(raw);
  if (d.length <= max) return d;
  const tidy = (t) => t.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  const noBrackets = tidy(d.replace(/\s*\([^()]{2,60}\)/g, ''));
  const noAsides = tidy(noBrackets.replace(/\s+[\u2014\u2013]\s+[^\u2014\u2013.]{3,90}?\s+[\u2014\u2013]\s+/g, ' ').replace(/,\s+(and|but)\s+/g, ', $1 '));
  for (const t of [d, noBrackets, noAsides]) { const f = fitDescription(t, max); if (f) return f; }
  // still too long: a complete sentence of up to 200 characters beats one we cut ourselves (search engines trim long snippets cleanly)
  for (const t of [noBrackets, noAsides]) if (t.length <= 200 && /[.!?]$/.test(t)) return t;
  for (const t of [noBrackets, noAsides]) if (t.length <= 199 && !/[.!?]$/.test(t)) return t + '.';
  const cut = noBrackets.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (sentence >= 60) return cut.slice(0, sentence + 1);
  const word = cut.lastIndexOf(' ');
  return cut.slice(0, word > 90 ? word : max - 1).replace(/[\s,;:\u2013\u2014-]+$/, '') + (ellipsis ? '\u2026' : '.');
}

// Size hint for og:image, read from the file name when it carries one (1280px-x.jpg, x-1280.webp, x-og.jpg, og-default.jpg).
function ogSize(src, ratio) {
  if (/(?:-og|og-default)\.jpg$/.test(src)) return { w: 1200, h: 630 };
  const m = /\/(\d+)px-[^/]*$/.exec(src) || /-(\d{3,4})\.(?:webp|jpe?g|png|avif)$/.exec(src);
  if (!m || !ratio) return null;
  const w = +m[1];
  return { w, h: Math.round(w / ratio) };
}

export function page({ title, description, path, image, imageAlt = '', imageRatio = 0, ogType = 'website', published = '', modified = '', section = '', tags = [], current = '', main, jsonld = [], preloadHero = '', preloadBird = '', noindex = false, hero = '', after = '', home = false, preloadImg = null, preconnect = [], preloadExtra = '', rail = false, ads = null }) {
  const fullTitle = seoTitle(title, home);
  // very short descriptions (policy and utility pages) get one line of site context so every snippet says what the page belongs to
  const base = clean(description);
  const desc = seoDescription(base.length < 90 && !noindex ? `${base.replace(/[.\s]+$/, '')}. Species profiles, conservation stories and travel guides on animals, plants, birds, insects and invertebrates.` : base);
  const url = absolute(path);
  const img = image ? (image.startsWith('http') ? image : absolute(image)) : absolute('/img/og-default.jpg');
  const size = ogSize(img, imageRatio);
  const alt = clean(imageAlt) || clean(title);
  return '<!doctype html>\n' + html`<html lang="en" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${fullTitle}</title>
<meta name="description" content="${desc}">
<link rel="canonical" href="${url}">
${noindex ? raw('<meta name="robots" content="noindex,follow">') : raw('<meta name="robots" content="index,follow,max-image-preview:large">')}
<meta property="og:site_name" content="${site.name}">
<meta property="og:locale" content="en_US">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${fullTitle}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img}">
${size ? html`<meta property="og:image:width" content="${size.w}">
<meta property="og:image:height" content="${size.h}">
` : ''}<meta property="og:image:alt" content="${alt}">
${ogType === 'article' ? html`${published ? html`<meta property="article:published_time" content="${published}">
` : ''}${modified ? html`<meta property="article:modified_time" content="${modified}">
` : ''}${section ? html`<meta property="article:section" content="${section}">
` : ''}${tags.slice(0, 6).map((t) => html`<meta property="article:tag" content="${t}">
`)}` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${fullTitle}">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${img}">
<meta name="twitter:image:alt" content="${alt}">
<meta name="theme-color" content="#0b120d">
<link rel="icon" href="/img/favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/rss+xml" title="${site.name}" href="/rss.xml">
<link rel="preload" href="/fonts/montserrat-latin-var.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/inter-latin-var.woff2" as="font" type="font/woff2" crossorigin>
${preloadHero ? heroPreload(preloadHero) : ''}
${preloadBird ? birdPreload(preloadBird) : ''}
${preloadImg ? html`<link rel="preload" as="image"${preloadImg.type ? raw(` type="${preloadImg.type}"`) : ''} imagesrcset="${preloadImg.srcset}" imagesizes="${preloadImg.sizes || '100vw'}" fetchpriority="high">` : ''}
${preloadExtra}
<script>document.documentElement.className="js";try{var t=localStorage.getItem("wu-theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}try{var n=navigator.connection;if(n&&(n.saveData||/(^|-)2g$/.test(n.effectiveType||"")))document.documentElement.classList.add("lite")}catch(e){}</script>
${preconnect.map((h) => html`<link rel="preconnect" href="${h}">`)}
<link rel="stylesheet" href="__CSS__">${adsHead(ads, path)}${adsVerify()}
${rail || home ? raw('<style>@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style><script>addEventListener("pagereveal",function(e){if(e.viewTransition)document.documentElement.classList.add("vt-in")})</script>') : ''}
${jsonld.map(ldJson)}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${header(home ? 'home' : current, path, rail || home, ogType === 'article', String(hero).includes('slide--atlas'))}
${rail || home ? html`<div class="rail-host">${hero}${sideRail(home ? 'home' : current, path)}</div>` : hero}
<main id="main">${main}</main>
${footer()}
${menu(home ? 'home' : current, path)}
${path === '/search/' ? '' : raw(`<div class="search-modal" id="search-modal" role="dialog" aria-modal="true" aria-label="Search" hidden>
<div class="search-backdrop" data-search-close></div>
<div class="search-panel">
<form class="search-form" action="/search/" method="get" role="search">
<svg class="icon" aria-hidden="true" focusable="false"><use href="/assets/icons.svg#search"/></svg>
<input type="search" name="q" id="search-input" placeholder="Search animals, plants, birds..." autocomplete="off" aria-label="Search the site">
<button type="button" class="search-esc" data-search-close aria-label="Close search">Esc</button>
</form>
<div class="search-results" id="search-results" aria-live="polite"></div>
</div>
</div>`)}
${after}
<script src="__JS__" defer${site.engage && site.engage.endpoint ? raw(` data-here="${esc(site.engage.endpoint)}"`) : ''}></script>${adsScript(ads, path)}
${site.analytics && site.analytics.token ? raw(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${esc(site.analytics.token)}"}'></script>`) : ''}
</body>
</html>
`;
}
