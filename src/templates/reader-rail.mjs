// The side panel of an article: a set of cards, each one tied to a part of the article.
// Everything in a card is real: the article's own text (fun facts, quotes, classification), its IUCN status, its habitat and the
// other articles on the site. Nothing is invented. Which section a card belongs to is decided here; where it ends up on screen is decided
// in the browser (src/js/reader.js), which gives every card a stretch of the column beside its section so that the panel is exactly
// as tall as the article and each card stays in view while you read the part it belongs to.
import { html, attr, raw } from '../lib/html.mjs';
import { site, cover, fmtDate, dayOf, posts, hasStatus, habitats, mammalHabitat, herpHabitat, IUCN_ORDER } from '../lib/data.mjs';
import { icon, plateFor } from './components.mjs';

export const NBSP = ' ';
const SOCIAL_FILL = new Set(['facebook', 'threads', 'whatsapp', 'tiktok']);
// how many articles a list in the panel shows at most (the owner asked for six on 2026-12-23)
export const LIST = 6;
const hashOf = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------- pictures for the cards ----------
export const thumb = (x, sizes = '(min-width: 1180px) 320px, 90vw') => {
  const c = cover(x);
  return html`<img src="${c.src(500)}"${attr('srcset', c.srcset([330, 500, 960]))} sizes="${sizes}" alt="" width="500" height="313" loading="lazy" decoding="async">`;
};
export const mini = (x) => {
  const c = cover(x);
  return html`<img src="${c.src(330)}" alt="" width="96" height="64" loading="lazy" decoding="async">`;
};

// ---------- reading the article's own markup ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…' };
const plain = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENTITIES[e.toLowerCase()] ?? m;
}).replace(/\s+/g, ' ').trim();
const clip = (t, n) => {
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > n * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};

// the "Scientific Classification" list: [{ rank, value }]
function classification(body) {
  const m = body.match(/<h2[^>]*>[^<]*Scientific Classification[^<]*<\/h2>\s*<ul>([\s\S]*?)<\/ul>/i);
  if (!m) return [];
  return [...m[1].matchAll(/<li>\s*(?:<p>)?\s*<strong>([A-Za-z]+):?<\/strong>:?\s*([\s\S]*?)(?:<\/p>)?\s*<\/li>/g)]
    .map(([, rank, v]) => ({ rank, value: plain(v) })).filter((r) => r.value);
}

// callout boxes in the article (fun facts, quotes), each with the section it sits in
function callouts(body, cls) {
  const heads = [...body.matchAll(/<h2 id="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => ({ at: m.index, id: m[1], text: plain(m[2]) }));
  return [...body.matchAll(new RegExp(`<blockquote class="${cls}">([\\s\\S]*?)<\\/blockquote>`, 'g'))].map((m) => ({
    inner: m[1], sec: [...heads].reverse().find((h) => h.at < m.index) || null,
  }));
}
const funFacts = (body) => callouts(body, 'wu-funfact').map(({ inner, sec }) => {
  const label = plain((inner.match(/<strong>([\s\S]*?)<\/strong>/) || [])[1] || 'Did you know?');
  return { label, text: clip(plain(inner.replace(/<strong>[\s\S]*?<\/strong>/, '')), 340), sec };
}).filter((f) => f.text.length > 40);
const quotes = (body) => callouts(body, 'wu-inspiration').map(({ inner, sec }) => {
  const ps = [...inner.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1]));
  return { text: (ps[0] || '').replace(/^["“]+|["”]+$/g, '').trim(), by: (ps[1] || '').replace(/^[—–-]\s*/, ''), sec };
}).filter((q) => q.text.length > 20);

// ---------- IUCN ----------
const MEANING = {
  EX: 'No reasonable doubt that the last individual has died.',
  EW: 'Survives only in captivity or cultivation, or as a population living well outside its past range.',
  CR: 'Facing an extremely high risk of extinction in the wild.',
  EN: 'Facing a very high risk of extinction in the wild.',
  VU: 'Facing a high risk of extinction in the wild.',
  NT: 'Close to qualifying for a threatened category, or likely to in the near future.',
  LC: 'Assessed, and not close to a threatened category. Widespread and abundant species are included.',
  DD: 'Not enough information to judge its risk of extinction.',
  NE: 'Not yet assessed against the Red List criteria.',
};

// ---------- the cards ----------
function habitatName(p) {
  const key = mammalHabitat[p.slug] || herpHabitat[p.slug];
  return key ? habitats[key]?.name || '' : '';
}

function glance(p, cat, label, status, updated) {
  const isStory = p.category === 'posts';
  const hab = habitatName(p);
  const rows = [
    status && { k: 'IUCN status', v: html`<a class="rglance__status" href="/redlist/#${p.iucn.toLowerCase()}"><i style="--c:${status.color}" aria-hidden="true"></i>${status.name}</a>` },
    !isStory && p.scientific && { k: 'Scientific name', v: html`<em translate="no">${p.scientific}</em>` },
    { k: isStory ? 'Section' : 'Group', v: html`<a href="${(label || cat).url}">${(label || cat).name}</a>` },
    hab && { k: 'Habitat', v: hab },
    { k: 'Reading time', v: `${p.minutes}${NBSP}min` },
    { k: updated ? 'Updated' : 'Published', v: html`<time datetime="${updated ? p.updated : p.published}">${fmtDate(new Date(updated ? p.updated : p.published))}</time>` },
  ].filter(Boolean);
  return html`<p class="rmod__eyebrow">${icon('leaf')} ${isStory ? 'About this story' : 'At a glance'}</p>
    <h2 class="rmod__title" id="rc-glance">${p.title}</h2>
    <dl>${rows.map((r) => html`<div><dt>${r.k}</dt><dd>${r.v}</dd></div>`)}</dl>
    <a class="rglance__more" href="${(label || cat).url}">All ${(label || cat).name.replace(/\b[A-Z][a-z]+\b/g, (w) => w.toLowerCase())}${icon('arrow-right')}</a>`;
}

const listItems = (items) => html`<ul class="rul">${items.map((x) => html`<li><a href="${x.url}">${mini(x)}<span><b>${x.title}</b><em>${x.minutes}${NBSP}min${NBSP}read</em></span></a></li>`)}</ul>`;

function scale(p, status) {
  const code = p.iucn;
  return html`<p class="rmod__eyebrow">${icon('shield')} Conservation status</p>
    <h2 class="rmod__title" id="rc-status">Where it sits on the Red List</h2>
    <ol class="rscale" aria-hidden="true">${IUCN_ORDER.map((c) => html`<li${attr('class', c === code ? 'is-on' : '')} style="--c:${site.iucn[c].color}"></li>`)}</ol>
    <p class="rscale__now"><i style="--c:${status.color}" aria-hidden="true"></i><strong>${status.name}</strong></p>
    <p class="rscale__text">${MEANING[code]}</p>
    <p class="rcard__src">Wording follows the <a href="https://www.iucnredlist.org/resources/categories-and-criteria" rel="noopener" target="_blank">IUCN Red List categories</a>.</p>
    <a class="rcard__more" href="/redlist/#${code.toLowerCase()}">All ${status.name.toLowerCase()} species${icon('arrow-right')}</a>`;
}

function ladder(ranks, kin) {
  return html`<p class="rmod__eyebrow">${icon('layers')} Classification</p>
    <h2 class="rmod__title" id="rc-taxonomy">Where it fits in the tree of life</h2>
    <ol class="rtax">${ranks.map((r, i) => {
    const [name, ...rest] = r.value.split(/ (?=\()/);
    const latin = r.rank === 'Genus' || r.rank === 'Species';
    return html`<li style="--i:${i}"><span>${r.rank}</span><b translate="no"${attr('class', latin ? 'is-latin' : '')}>${name}</b>${rest.length ? html` <small>${rest.join(' ')}</small>` : ''}</li>`;
  })}</ol>
    ${kin.length ? html`<p class="rcard__src">Also in this genus on ${site.name}:</p><ul class="rkin">${kin.map((x) => html`<li><a href="${x.url}">${x.title}</a></li>`)}</ul>` : ''}`;
}

function habitatCard(p, key, mates) {
  const plate = plateFor(p.slug, key);
  const h = habitats[key];
  const w = (plate?.widths || []).find((x) => x >= 960) || (plate?.widths || [])[0];
  return html`${plate ? html`<img class="rhab__img" src="/img/habitats/${plate.id}-${w}.webp" alt="" width="${plate.w}" height="${plate.h}" loading="lazy" decoding="async">` : ''}
    <p class="rmod__eyebrow">${icon('pin')} Habitat</p>
    <h2 class="rmod__title" id="rc-habitat">${h.name}</h2>
    ${mates.length ? html`<p class="rcard__src">Also found here:</p>${listItems(mates)}` : ''}`;
}

const factCard = (f, id) => html`<p class="rmod__eyebrow">${icon('bulb')} ${f.label}</p>
    <h2 class="sr-only" id="${id}">${f.label}</h2>
    <p class="rfact__text">${f.text}</p>
    ${f.sec ? html`<a class="rcard__more" href="#${f.sec.id}">Find it in ${f.sec.text}${icon('arrow-right')}</a>` : ''}`;

const quoteCard = (q) => html`<p class="rmod__eyebrow">${icon('quote')} In their words</p>
    <h2 class="sr-only" id="rc-quote">A quotation</h2>
    <blockquote class="rquote"><p>“${q.text}”</p>${q.by ? html`<footer>${q.by}</footer>` : ''}</blockquote>
    ${q.sec ? html`<a class="rcard__more" href="#${q.sec.id}">Back to ${q.sec.text}${icon('arrow-right')}</a>` : ''}`;

function helpCard(p) {
  const birds = p.category === 'birds';
  const sci = p.scientific ? encodeURIComponent(p.scientific) : '';
  return html`<p class="rmod__eyebrow">${icon('heart')} How you can help</p>
    <h2 class="rmod__title" id="rc-help">Three things to do next</h2>
    <ol class="rhelp">
      <li><b>Log what you see.</b> Sightings add to the records that scientists use. ${birds ? html`<a href="https://ebird.org/" rel="noopener" target="_blank">eBird</a>` : html`<a href="https://www.inaturalist.org/" rel="noopener" target="_blank">iNaturalist</a>`} is free to join.</li>
      <li><b>Read what is working.</b> <a href="/posts/conservation/">Our conservation stories</a> follow recoveries and the people behind them.</li>
      ${sci ? html`<li><b>Check the official record.</b> <a href="https://www.iucnredlist.org/search?query=${sci}&amp;searchType=species" rel="noopener" target="_blank">Search the IUCN Red List</a> for the latest assessment.</li>` : ''}
    </ol>`;
}

function citeCard(p, updated) {
  const at = updated ? p.updated : p.published;
  const [year, , day] = dayOf(at).split('-');
  const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(new Date(dayOf(at)));
  const citation = `${site.byline}. (${year}, ${month} ${Number(day)}). ${p.title}. ${site.name}. ${site.url}${p.url}`;
  return html`<p class="rmod__eyebrow">${icon('quote')} Cite this article</p>
    <h2 class="sr-only" id="rc-cite">Cite this article</h2>
    <p class="rcite__text" translate="no">${citation}</p>
    <div class="rcite"><button type="button" class="rcite__copy" data-copy="${citation}" data-copy-done="Citation copied" aria-label="Copy citation">${icon('copy')}<span>Copy citation</span></button><span class="rcite__note" data-copy-note role="status" aria-live="polite"></span></div>`;
}

const topicsCard = (topics) => html`<h2 class="rmod__title rmod__title--sm" id="rc-topics">${icon('tag')} Topics</h2><div class="rchips">${topics.map(([n, h]) => (h.startsWith('/search/') ? html`<button type="button" class="tagbtn" data-q="${n}">${n}</button>` : html`<a href="${h}">${n}</a>`))}</div>`;

const followCard = () => html`<h2 class="rmod__title" id="rc-follow">Follow</h2>
    <a class="rfollow__rss" href="/rss.xml">${icon('rss')}<span>Follow with RSS<small>New articles in your feed reader</small></span></a>
    <div class="rfollow__social">${site.social.map((s) => html`<a href="${s.href}" rel="noopener" target="_blank" aria-label="${s.name}" title="${s.name}">${icon(s.icon, SOCIAL_FILL.has(s.icon) ? 'icon--fill' : '')}</a>`)}</div>`;

// ---------- the whole panel ----------
// items: the article's sections [{ id, text }]; pool: other articles to suggest, best first
// ads: the ads manager's spots in this panel, [{ spot, slot }] (src/lib/ads.mjs sideSlots), [] while there are none. On phones and tablets only
// the rank 1 cards show, one below the other, so each ad has a rank 1 card of its own above it: no two ads ever stand together there.
const AD_AT = { top: 0, middle: 0.45, low: 0.75, end: 1 };
function withAds(ordered, ads, n) {
  if (!ads.length) return ordered;
  const core = ordered.flatMap((c, i) => (c.rank === 1 ? [i] : []));
  const last = core.length - 1;
  const part = (c) => c.at / Math.max(n - 1, 1);
  const hosts = { top: 0, end: last };
  const upTo = (f) => core.reduce((best, at, k) => (part(ordered[at]) <= f ? k : best), 0);
  hosts.middle = Math.max(1, Math.min(last - 2, upTo(AD_AT.middle)));
  hosts.low = Math.max(hosts.middle + 1, Math.min(last - 1, upTo(AD_AT.low)));
  const after = new Map(); // index of the card an ad follows -> the ad (a panel with only three core cards has no "low": "end" takes the card)
  for (const a of ads) {
    let at = core[hosts[a.spot]];
    // on a large display the rank 2 cards between two core cards show too: the ad moves down past those of the sections above it
    if (a.spot !== 'top') while (at + 1 < ordered.length && ordered[at + 1].rank !== 1 && part(ordered[at + 1]) <= AD_AT[a.spot]) at++;
    after.set(at, a);
  }
  const out = [];
  ordered.forEach((c, i) => {
    out.push(c);
    const a = after.get(i);
    if (a) out.push({ kind: 'ad', slot: a.slot, at: a.spot === 'top' ? -1 : Math.max(c.at, Math.round(AD_AT[a.spot] * Math.max(n - 1, 0))) });
  });
  return out;
}

export function railArea({ p, body, items, cat, label, status, updated, pool, url, ads = [] }) {
  const n = items.length;
  const find = (re) => items.findIndex((t) => re.test(t.text));
  const slot = (re, frac) => { const i = re ? find(re) : -1; return i >= 0 ? i : Math.round(frac * Math.max(n - 1, 0)); };
  const group = (label || cat).name;
  const byHash = (a, b) => hashOf(p.slug + a.slug) - hashOf(p.slug + b.slug);
  const pick = (list, k) => [...list].sort(byHash).slice(0, k);
  // the lists share one panel, so an article already listed goes to the back of the queue for the lists that come after
  const seen = new Set();
  const note = (list) => { list.forEach((x) => seen.add(x.slug)); return list; };
  const fresh = (list, k) => note([...list].sort((a, b) => seen.has(a.slug) - seen.has(b.slug) || byHash(a, b)).slice(0, k));
  const cards = [];
  // kind, section it belongs to (-1 = the top of the panel), rank (1 = also shown under the article on phones and tablets), pin (stays in view), content
  const add = (kind, at, rank, pin, inner, cls = '') => cards.push({ kind, at, rank, pin, cls, inner });

  // the pool, best first: 0 is Read next, then More like this, three for the row under the article (reader.mjs), Meet more and Keep exploring
  const next = pool[0];
  if (next) seen.add(next.slug);
  if (next) add('next', -1, 1, 0, html`<a href="${next.url}">${thumb(next)}<span class="rnext__shade" aria-hidden="true"></span><span class="rnext__body"><span class="rnext__kicker" id="rc-next">${icon('arrow-right')} Read next</span><strong>${next.title}</strong><span class="rnext__meta">${group} · ${next.minutes}${NBSP}min${NBSP}read</span></span></a>`, 'rnext');
  add('glance', -1, 1, 0, glance(p, cat, label, status, updated), 'rglance');

  const ranks = classification(body);
  const genus = (p.scientific || '').split(' ')[0];
  const kin = genus ? pick(posts.filter((x) => x.slug !== p.slug && (x.scientific || '').split(' ')[0] === genus), 3) : [];
  if (ranks.length >= 4) add('taxonomy', slot(/classification/i, 0.08), 2, 1, ladder(ranks, kin), 'rtaxcard');

  const more = note(pool.slice(1, 1 + LIST));
  const more2 = note(pool.slice(4 + LIST, 4 + 2 * LIST));
  const more3 = note(pool.slice(4 + 2 * LIST, 4 + 3 * LIST));
  if (more.length) add('more', slot(null, 0.14), 1, 1, html`<h2 class="rmod__title rmod__title--sm" id="rc-more">More like this</h2>${listItems(more)}`, 'rlist');

  const hkey = mammalHabitat[p.slug] || herpHabitat[p.slug];
  if (hkey && habitats[hkey]) {
    const mates = fresh(posts.filter((x) => x.slug !== p.slug && (mammalHabitat[x.slug] || herpHabitat[x.slug]) === hkey), LIST);
    add('habitat', slot(/habitat|distribution/i, 0.2), 2, 1, habitatCard(p, hkey, mates), 'rhab');
  }

  // fun facts and quotations from the article itself, placed a few sections away from where they appear in the text
  const secIndex = (s) => (s ? items.findIndex((t) => t.id === s.id) : -1);
  const away = (s, fallback) => { const i = secIndex(s); return i < 0 ? fallback : i >= 4 ? i - 3 : Math.min(n - 2, i + 4); };
  const facts = funFacts(body);
  if (facts[0]) add('fact1', Math.max(1, away(facts[0].sec, slot(null, 0.27))), 2, 1, factCard(facts[0], 'rc-fact1'), 'rfact');
  if (more2.length) add('more2', slot(null, 0.36), 2, 1, html`<h2 class="rmod__title rmod__title--sm" id="rc-more2">Meet more ${group.toLowerCase()}</h2>${listItems(more2)}`, 'rlist');
  const qs = quotes(body);
  if (qs[0]) add('quote', Math.max(1, away(qs[0].sec, slot(null, 0.44))), 2, 1, quoteCard(qs[0]), 'rquotecard');
  if (facts[1]) add('fact2', Math.max(1, away(facts[1].sec, slot(null, 0.52))), 2, 1, factCard(facts[1], 'rc-fact2'), 'rfact');
  if (more3.length) add('more3', slot(null, 0.6), 2, 1, html`<h2 class="rmod__title rmod__title--sm" id="rc-more3">Keep exploring</h2>${listItems(more3)}`, 'rlist');

  if (status) add('status', slot(/threat|conserv/i, 0.68), 1, 1, scale(p, status), 'rstatus');
  if (status) {
    const same = fresh(posts.filter((x) => hasStatus(x) && x.iucn === p.iucn && x.category === p.category && x.slug !== p.slug), LIST);
    if (same.length) add('same', slot(/red list/i, 0.75), 2, 1, html`<h2 class="rmod__title rmod__title--sm" id="rc-same">Also ${status.name.toLowerCase()}</h2>${listItems(same)}<a class="rcard__more" href="/redlist/#${p.iucn.toLowerCase()}">All ${status.name.toLowerCase()} species${icon('arrow-right')}</a>`, 'rlist');
  }
  add('help', slot(/human|relationship/i, 0.82), 2, 1, helpCard(p), 'rhelpcard');
  add('cite', slot(/source/i, 1), 2, 1, citeCard(p, updated), 'rcitecard');

  const topics = [
    [cat.name, cat.url],
    ...(label ? [[label.name, label.url]] : []),
    ...p.tags.map((t) => [t, `/search/?q=${encodeURIComponent(t)}`]),
  ].filter(([nm], i, a) => a.findIndex(([m]) => m.toLowerCase() === nm.toLowerCase()) === i).slice(0, 7);
  add('topics', slot(null, 0.9), 1, 1, topicsCard(topics), 'rtopics');
  add('follow', Math.max(n - 1, 0), 1, 1, followCard(), 'rfollow');

  // document order = section order (the order the browser lines them up in); ties keep the order above
  const ordered = cards.map((c, i) => ({ ...c, i })).sort((a, b) => a.at - b.at || a.i - b.i);
  // data-ads-column: the browser side of the ads manager (src/js/ads.js) asks whether this panel stands beside the text and still has room
  let k = 0;
  return html`<aside class="reader__rail" aria-label="More from ${site.name}" data-rail${ads.length ? raw(' data-ads-column=".reader__main" data-ads-items="[data-card]"') : ''}>
    <div class="rcards" data-cards>${withAds(ordered, ads, n).map((c) => (c.slot ? html`<div class="rad" data-ad-lane${attr('data-anchor', c.at >= 0 ? items[Math.min(c.at, n - 1)]?.id : '')}><div class="rad__stick">${c.slot}</div></div>` : html`<section class="rmod rcard${c.cls ? ' ' + c.cls : ''}" style="--i:${k++}" data-card data-kind="${c.kind}" data-rank="${c.rank}" data-pin="${c.pin}"${attr('data-anchor', c.at >= 0 ? items[Math.min(c.at, n - 1)]?.id : '')} aria-labelledby="rc-${c.kind}">${c.inner}</section>`))}</div>
  </aside>`;
}
