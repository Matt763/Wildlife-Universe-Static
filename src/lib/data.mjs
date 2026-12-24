// Loads everything under content/ once and derives the lookups the templates need.
import { readFileSync, existsSync } from 'node:fs';
import { cleanArtist } from './artist.mjs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTags } from './sanitize.mjs';
import { cmsEntries, withCms } from './cms-overlay.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => JSON.parse(readFileSync(join(ROOT, 'content', f), 'utf8'));

export const site = read('site.json');
export const images = read('images.json');
export const photoCredits = read('photo-credits.json');
// transparent cut-outs (bird heroes), made by tools/cutout-bird.py
export const cutouts = read('cutouts.json');
// one transparent cut-out and colour theme per bird article, made by tools/cutout-articles.py
export const birdCutouts = existsSync(join(ROOT, 'content', 'bird-cutouts.json')) ? read('bird-cutouts.json') : {};
// mammal and plant article heroes: cut-outs made by tools/cutout-articles.py (+ tools/grade-mammals.py), habitat plates, species -> habitat
const optional = (f, fallback) => (existsSync(join(ROOT, 'content', f)) ? read(f) : fallback);
export const mammalCutouts = optional('mammal-cutouts.json', {});
export const plantCutouts = optional('plant-cutouts.json', {});
export const habitats = optional('habitats.json', {});
// story posts (Posts section): gradient colours taken from each photograph, and the high-resolution self-hosted covers (tools/story-covers.py)
export const storyThemes = optional('story-themes.json', {});
export const storyCovers = optional('story-covers.json', {});
const mammalMap = optional('mammal-habitats.json', { species: {}, float: [] });
export const mammalHabitat = mammalMap.species;
export const mammalFloat = new Set(mammalMap.float || []);   // swimmers: no shadow under them
// reptiles and amphibians: the mirror hero (tools/cutout-articles.py reptiles|amphibians + tools/grade-mammals.py --group)
export const reptileCutouts = optional('reptile-cutouts.json', {});
export const amphibianCutouts = optional('amphibian-cutouts.json', {});
const reptileMap = optional('reptile-habitats.json', { species: {}, float: [] });
const amphibianMap = optional('amphibian-habitats.json', { species: {}, float: [] });
export const herpHabitat = { ...reptileMap.species, ...amphibianMap.species };
// a few species wear a habitat plate from another continent; this keeps the printed habitat name true
export const herpHabitatName = { ...(reptileMap.names || {}), ...(amphibianMap.names || {}) };
// where a plant cover is cropped when its frame is shorter than the photo (object-position)
export const coverFocus = optional('cover-focus.json', {});
export const herpFloat = new Set([...(reptileMap.float || []), ...(amphibianMap.float || [])]);
export const covers = existsSync(join(ROOT, 'content', 'covers.json')) ? read('covers.json') : {};
for (const c of Object.values(covers)) if (c.licenseUrl) c.licenseUrl = c.licenseUrl.replace(/^http:\/\//, 'https://');

// Credit names: wiki markup out, hand-written fixes (content/artist-fixes.json, keyed by Commons file name) in.
const artistFixes = optional('artist-fixes.json', {});
for (const [file, c] of Object.entries(covers)) if (c && !c.missing) c.artist = artistFixes[file] ?? cleanArtist(c.artist);
const tidyArtists = (o) => {
  if (Array.isArray(o)) o.forEach(tidyArtists);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === 'artist' && typeof v === 'string') o[k] = cleanArtist(v); else tidyArtists(v); }
};
tidyArtists(photoCredits); tidyArtists(images); tidyArtists(habitats);
const rawCategories = read('categories.json');
const cmsFacts = cmsEntries(join(ROOT, 'content', 'cms'));
const inCms = new Set(cmsFacts.map((e) => e.slug));
const rawPosts = withCms(read('posts.json'), cmsFacts); // posts written in the admin app lie over the list
export const videos = read('videos.json');
export const booksData = read('books.json'); // the Beat Wildlife Behaviours series for the home page shelf
// A film's title for its player ("AFRICA WILDLIFE" -> "Africa Wildlife"), looked up by its YouTube id; '' when unknown.
// A film's display title: titles typed in capitals ("AFRICA WILDLIFE") become "Africa Wildlife"; any other title is kept as written ("DW", "Okavango").
export const filmTitle = (t) => (t && t === t.toUpperCase() ? t.replace(/\b(\w)(\w*)/g, (m, a, b) => a + b.toLowerCase()) : t || '');
export const videoTitle = (id) => {
  const v = id && videos.find((x) => x.videoId === id);
  return v ? filmTitle(v.title) : '';
};

export const labelSlug = (l) => String(l).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
export const postUrl = (p) => (p.label ? `/${p.category}/${labelSlug(p.label)}/${p.slug}/` : `/${p.category}/${p.slug}/`);
export const absolute = (path) => site.url + path;

// "Gila Monster (Heloderma suspectum)" -> title "Gila Monster", scientific "Heloderma suspectum"
function splitTitle(p) {
  const m = /^(.*?)\s*\(([^()]+)\)\s*$/.exec(p.title);
  if (!m) return { title: p.title, scientific: p.scientific };
  const inner = m[2].trim();
  const binomial = /^[A-Z][a-z-]+ [a-z-]+/.test(inner);
  if (binomial || (p.scientific && inner.toLowerCase() === p.scientific.toLowerCase())) return { title: m[1], scientific: p.scientific || inner };
  return { title: p.title, scientific: p.scientific };
}
// Reading time is counted from the article as it is now (about 230 words a minute for plain English), not taken from the import,
// so it stays right when an article is rewritten. Tables, figures and the sources list are not counted.
function readingMinutes(slug, fallback) {
  const f = join(ROOT, 'content', 'posts', `${slug}.html`);
  if (!existsSync(f)) return fallback;
  const body = readFileSync(f, 'utf8').split(/<h2[^>]*>[^<]*(?:Sources|References)\b/i)[0].replace(/<(table|figure)[\s\S]*?<\/\1>/g, ' ');
  const words = body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 230));
}
// date of the rewrite (content/sources.json, from the rewrite logs): the 'updated' date of a rewritten article, never earlier than its published date.
// A post published again in the admin app after its rewrite keeps that later date.
const sourceLog = optional('sources.json', {});
const rewrittenAt = (p) => { const on = sourceLog[p.slug]?.on; if (!on) return p.updated; const t = `${on}T12:00:00.000Z`; return t > p.published && !(p.updated > t) ? t : p.updated; };
export const posts = rawPosts.map((p) => ({ ...p, ...splitTitle(p), url: postUrl(p), date: new Date(p.published), updated: rewrittenAt(p), rewritten: Boolean(sourceLog[p.slug]), fromCms: inCms.has(p.slug), minutes: readingMinutes(p.slug, p.minutes) }));
export const bySlug = Object.fromEntries(posts.map((p) => [p.slug, p]));

// Only labels that have articles are listed; empty ones stay out of menus and lists.
export const categories = rawCategories.map((c) => {
  const own = posts.filter((p) => p.category === c.slug);
  const labels = c.labels
    .map((l) => ({ ...l, category: c.slug, url: `/${c.slug}/${l.slug}/`, count: own.filter((p) => p.label && labelSlug(p.label) === l.slug).length, info: site.labelInfo[`${c.slug}/${l.slug}`] || {} }))
    .filter((l) => l.count > 0);
  return { ...c, url: `/${c.slug}/`, count: own.length, labels, info: site.categoryInfo[c.slug] };
});
export const catBySlug = Object.fromEntries(categories.map((c) => [c.slug, c]));
export const postsIn = (category, label) => posts.filter((p) => p.category === category && (!label || labelSlug(p.label) === label));

export const labelOf = (p) => catBySlug[p.category]?.labels.find((l) => labelSlug(p.label) === l.slug);

// ----- IUCN -----
export const IUCN_ORDER = ['EX', 'EW', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NE'];
// Travel and conservation stories in the Posts section carry stray status codes from the old site.
// A status only makes sense on a species profile.
export const hasStatus = (p) => Boolean(p.iucn) && p.category !== 'posts';
export const iucnGroups = Object.fromEntries(IUCN_ORDER.map((code) => [code, posts.filter((p) => hasStatus(p) && p.iucn === code)]));
export const threatened = (p) => hasStatus(p) && ['CR', 'EN', 'VU'].includes(p.iucn);

// ----- pagination -----
// Pages of `per` items. A last page with fewer than `minTail` items is folded into the one before it, so a list never ends on a page
// holding one or two cards (thin pages are weak pages for readers and for search). span(p) gives the [from, to) range of page p.
export function paginate(n, per, minTail = 6) {
  let pages = Math.max(1, Math.ceil(n / per));
  if (pages > 1 && n - (pages - 1) * per < minTail) pages--;
  return { pages, span: (p) => [(p - 1) * per, p === pages ? n : p * per] };
}

// The Red List page holds every profile that has a status, grouped by status, and is cut into pages like the other lists.
// A group that runs over a page break continues on the next page; its anchor (#lc) sits on the page where it starts.
export const RL_PER = 60;
let rlCache = null;
export function redListPlan() {
  if (rlCache) return rlCache;
  const codes = IUCN_ORDER.filter((c) => iucnGroups[c].length);
  const flat = codes.flatMap((c) => iucnGroups[c].map((p, k) => ({ c, p, k })));
  const { pages, span } = paginate(flat.length, RL_PER);
  const out = [];
  for (let i = 1; i <= pages; i++) {
    const [from, to] = span(i);
    const groups = [];
    for (const it of flat.slice(from, to)) {
      let g = groups[groups.length - 1];
      if (!g || g.c !== it.c) { g = { c: it.c, start: it.k, list: [] }; groups.push(g); }
      g.list.push(it.p);
    }
    out.push({ from, to, groups });
  }
  rlCache = { total: flat.length, codes, pages: out };
  return rlCache;
}
// Where a status group starts: the Red List page that holds it, plus its anchor.
export function redListUrl(code) {
  const { pages } = redListPlan();
  const i = Math.max(0, pages.findIndex((pg) => pg.groups.some((g) => g.c === code && g.start === 0)));
  return `${i ? `/redlist/page/${i + 1}/` : '/redlist/'}#${code.toLowerCase()}`;
}

// ----- cover images -----
const WIKI_WIDTHS = [330, 500, 960, 1280, 1920];
export function commonsName(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'upload.wikimedia.org') return null;
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return parts.includes('thumb') ? parts[parts.length - 2] : parts[parts.length - 1];
  } catch { return null; }
}

// A cover as a hero needs it: the files, a small copy for the blurred backdrop, and where its animal stands (see fitPhoto in components.mjs)
export const heroPhoto = (c, widths = [800, 1280, 1920]) => ({ src: c.src(1920), srcset: c.srcset(widths), avif: c.avifSrcset ? c.avifSrcset(widths) : null, fog: c.local ? c.src(480) : null, ratio: c.ratio, subject: c.subject || null, nw: c.width || 0 });

// Returns { src(w), srcset(widths), credit } for a post's cover.
// Self-hosted covers (static/img/covers/<slug>-<width>.webp) with their own credit; used instead of a hot-linked Commons thumbnail.
const localCovers = optional('local-covers.json', {});
// where the animal stands in each photograph (tools/cover-subjects.py), as the box a hero must keep in view:
// halfway between the body ("core") and everything the model found ("box"), so a snout stays in and a long tail may run off the screen
const coverSubjects = optional('cover-subjects.json', {});
export function subjectOf(key) {
  const e = coverSubjects[key];
  const hand = e?.by === 'hand' && e.box?.length === 4;      // a box set after looking at the photograph (see tools/cover-subjects.py)
  if (!hand && (!e?.ok || !(e.area >= 0.02))) return null;
  const [x0, y0, x1, y1] = hand ? e.box : e.core.map((v, i) => v + (e.box[i] - v) * 0.5);
  const r = (v) => Math.round(v * 1000) / 1000;
  // the top is the subject's real top, not the trimmed one: what stands above the bulk of an animal is nearly always its head
  // (a tinamou's on its thin neck), and a hero that puts "the top" under its text band must not leave the head inside the band
  // `whole` on a hand-set box: all of the box must fit the clear part of the screen, not only its upper part. For the animal whose
  // head is not at the top of what the photograph shows of it (a jellyfish swimming down, its bell under its trailing arms)
  return { cx: r((x0 + x1) / 2), cy: r((y0 + y1) / 2), cw: r(Math.max(0.18, x1 - x0)), ch: r(Math.max(0.18, y1 - y0)), top: r(hand ? y0 : Math.min(y0, e.box[1])), ...(hand && e.whole ? { whole: true } : {}) };
}
// A few covers show a relative because no free photograph of the species exists: `coverShows` says which animal is in the picture,
// and it is printed in the credit under the hero.
export function cover(p) {
  const c = coverOf(p);
  if (p.coverShows) c.shows = p.coverShows;
  return c;
}
function coverOf(p) {
  const lc = localCovers[p.slug];
  if (lc?.widths?.length && !(p.category === 'posts' && storyCovers[p.slug]?.widths?.length)) {
    const pick = (w) => lc.widths.find((s) => s >= w) ?? lc.widths[lc.widths.length - 1];
    const file = (s) => `/img/covers/${p.slug}-${s}.webp`;
    const cm = covers[commonsName(p.cover) || ''];
    const credit = lc.credit || (cm && !cm.missing ? { by: cm.artist, license: cm.license, licenseUrl: cm.licenseUrl, href: cm.page, source: 'Wikimedia Commons' } : null);
    return { src: (w) => file(pick(w)), srcset: (widths) => [...new Set(widths.map(pick))].map((s) => `${file(s)} ${s}w`).join(', '), ratio: lc.ratio, credit, local: true, og: lc.og ? `/img/covers/${p.slug}-og.jpg` : null, width: lc.w, height: lc.h, subject: subjectOf(`covers/${p.slug}`),
      avifSrcset: lc.avif ? (widths) => [...new Set(widths.map(pick))].map((s) => `/img/covers/${p.slug}-${s}.avif ${s}w`).join(', ') : null };
  }
  // Story posts: a curated, self-hosted high-resolution photo (tools/story-covers.py) with its own credit.
  const sc = p.category === 'posts' ? storyCovers[p.slug] : null;
  if (sc?.widths?.length) {
    const sizes = sc.widths;
    const pick = (w) => sizes.find((s) => s >= w) ?? sizes[sizes.length - 1];
    // AVIF goes up to 3840 px; the WebP fallback stops at 1920 px (tools/story-covers.py does not write larger WebP files)
    const at = (w, ext) => (ext === 'webp' ? Math.min(pick(w), 1920) : pick(w));
    const file = (w, ext) => `/img/stories/${p.slug}-${at(w, ext)}.${ext}`;
    const set = (widths, ext) => [...new Set(widths.map((w) => at(w, ext)))].map((s) => `/img/stories/${p.slug}-${s}.${ext} ${s}w`).join(', ');
    return { src: (w) => file(w, 'webp'), srcset: (widths) => set(widths, 'webp'), avifSrcset: (widths) => set(widths, 'avif'), ratio: sc.ratio, credit: sc.credit, local: true, og: `/img/stories/${p.slug}-og.jpg`, width: sizes[sizes.length - 1], subject: subjectOf(`stories/${p.slug}`) };
  }
  const url = p.cover;
  const name = commonsName(url);
  const meta = name && covers[name];
  if (meta && !meta.missing && meta.thumb) {
    const sizes = WIKI_WIDTHS.filter((w) => w <= meta.w);
    const pick = (w) => sizes.find((s) => s >= w) ?? sizes[sizes.length - 1];
    const at = (w) => meta.thumb.replace('{w}', pick(w));
    return {
      src: sizes.length ? at : () => meta.original,
      srcset: (widths) => (sizes.length ? [...new Set(widths.map(pick))].map((s) => `${meta.thumb.replace('{w}', s)} ${s}w`).join(', ') : ''),
      ratio: meta.w / meta.h,
      credit: { by: meta.artist, license: meta.license, licenseUrl: meta.licenseUrl, href: meta.page, source: 'Wikimedia Commons' },
    };
  }
  if (meta && !meta.missing) {
    return { src: () => meta.original, srcset: () => '', ratio: meta.w / meta.h, credit: { by: meta.artist, license: meta.license, licenseUrl: meta.licenseUrl, href: meta.page, source: 'Wikimedia Commons' } };
  }
  const flickr = /live\.staticflickr\.com\/\d+\/(\d+)_/.exec(url);
  if (flickr) return { src: () => url, srcset: () => '', ratio: 1.5, credit: { href: `https://www.flickr.com/photo.gne?id=${flickr[1]}`, source: 'Flickr' } };
  const inat = /inaturalist-open-data\.s3\.amazonaws\.com\/photos\/(\d+)\/[a-z]+\.(jpe?g|png)$/i.exec(url);
  if (inat) {
    const base = url.replace(/\/[a-z]+\.(jpe?g|png)$/i, ''), ext = inat[2].toLowerCase();
    return {
      src: (w) => `${base}/${w <= 240 ? 'small' : w <= 500 ? 'medium' : 'large'}.${ext}`,
      srcset: () => '',
      ratio: 1.33,
      credit: { href: `https://www.inaturalist.org/photos/${inat[1]}`, source: 'iNaturalist' },
    };
  }
  return { src: () => url, srcset: () => '', ratio: 1.5, credit: null };
}

// ----- search index (small, loaded only on the search page) -----
export function searchIndex() {
  return posts.map((p) => {
    const c = cover(p);
    return [p.title, p.scientific, `${catBySlug[p.category]?.name || p.category}${p.label ? ' · ' + p.label : ''}`, p.url, hasStatus(p) ? p.iucn : '', p.tags.slice(0, 6).join(' '), c.src(120)];
  });
}

export const plainExcerpt = (p, n = 150) => {
  const t = stripTags(p.excerpt);
  return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t;
};
// Two or three whole sentences from the excerpt for a hero. The stored excerpts are cut off mid-sentence,
// so only sentences that end properly are used; the meta description (always whole) is the fallback.
export function heroText(p, max = 240) {
  const sentences = stripTags(p.excerpt).split(/(?<=[.!?])\s+/).filter((x) => /[.!?]$/.test(x));
  let out = '';
  for (const x of sentences) {
    if ((out + ' ' + x).trim().length > max) break;
    out = (out + ' ' + x).trim();
  }
  return out || stripTags(p.description || '');
}
// Days are the days of Dar es Salaam, where the site is written: a post published at 01:00 there is that day's post, not yesterday's.
// Moments before the admin app published here (24 Dec 2026) keep the UTC day their pages have always shown.
const DAR_FROM = Date.parse('2026-12-23T21:00:00Z');
const zoneOf = (at) => (new Date(at).getTime() >= DAR_FROM ? 'Africa/Dar_es_Salaam' : 'UTC');
/** The day (YYYY-MM-DD) of a moment. */
export const dayOf = (at) => new Date(new Date(at).getTime() + (zoneOf(at) === 'UTC' ? 0 : 3 * 3600e3)).toISOString().slice(0, 10); // UTC+3 all year
export const fmtDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: zoneOf(d) }).format(d);
