// What a page prints for the ads manager, shared by both websites. No dependencies and no Node-only APIs.
//
// The same file lives in the Mayobe Bros site (scripts/lib/ads-render.mjs) and in Wildlife Universe (src/lib/ads-render.mjs).
// The two copies must stay byte-identical: each site's tests pin this file's SHA-256, so change both together.
//
// adsPlan(setting, pageKind) answers, for one page: which slots it prints, where the in-text ones go, which automatic
// formats run, and which script hosts the page's policy has to name. With ads off for that page every answer is empty,
// so the page comes out exactly as it did before the ads manager existed.
import { PLACEMENTS, PAGE_KINDS, AUTO_SLOTS, ADCASH_LIB_HOST, ADCASH_VAST_HOST, checkAds } from './ads-config.mjs';

// The only wording Adcash allows next to its ads is "advertisements" or "sponsored links"; Google's rule for AdSense is the same.
export const AD_LABEL = 'Advertisements';
// Automatic formats (Social Bar, Popunder, AutoTag) never run on these page kinds, whatever the switches say.
const NO_AUTO = ['legal'];
// How many "homeMid" slots a home page may ask for: with "homeTop" that is at most three ads on the page.
export const HOME_MID_MAX = 2;

/* ------------------------------------------------------------------ a unit as one short attribute value */
// Only characters from the checked fields (a-z 0-9 . - / x :), so the value needs no escaping in HTML. js/ads.js reads it back.
export function unitSpec(u) {
  if (!u) return '';
  if (u.network === 'adsterra' && u.format === 'banner') return `adsterra:banner:${u.host}:${u.path}:${u.key}:${u.width}x${u.height}`;
  if (u.network === 'adsterra' && u.format === 'native') return `adsterra:native:${u.host}:${u.path}:${u.key}`;
  if (u.network === 'adcash' && u.format === 'banner') return `adcash:banner:${u.zone}:${u.width}x${u.height}`;
  return '';
}
export function autoSpec(t) {
  if (!t) return '';
  if (t.network === 'adsterra') return `adsterra:${t.format}:${t.host}:${t.path}`;
  if (t.network === 'adcash') return `adcash:${t.format}:${t.zone}${t.format === 'inpagepush' && t.maxAds ? `:${t.maxAds}` : ''}`;
  return '';
}
// the VAST tag of the video adverts: "adcash:vast:ZONE" or "adsterra:vast:HOST:PATH:KEY" (js/ads-video.js builds the address from it)
export function videoSpec(t) {
  if (!t || t.format !== 'vast') return '';
  if (t.network === 'adcash') return `adcash:vast:${t.zone}`;
  if (t.network === 'adsterra') return `adsterra:vast:${t.host}:${t.path}:${t.key}`;
  return '';
}
// A video of the site's own in a page's HTML: a <video> that the player takes (not a background film marked data-no-plyr).
// A YouTube video is an embed, not a <video>, and never gets an advert.
export const hasOwnVideo = (html) => /<video\b(?![^>]*\sdata-no-plyr\b)[^>]*>/i.test(String(html || ''));
const SAFE = /^[a-z0-9.:/x-]+$/;

/* ------------------------------------------------------------------ where the in-text ads go */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea']);
const BLOCKISH = /<(?:div|ul|ol|dl|table|figure|blockquote|pre|h[1-6]|video|audio|iframe|section|aside|details|form|hr|picture|img)\b/i;
const wordsIn = (html) => { const t = html.replace(/<[^>]*>/g, ' ').replace(/&[a-z0-9#]+;/gi, ' ').trim(); return t ? t.split(/\s+/).length : 0; };

// The top-level pieces of an article's HTML, in order: [{ start, end, tag, kind, words, text }], or null when the markup does not
// nest properly (then nothing is inserted: a wrong guess could land inside a table or a box).
// kind: 'p' a paragraph of words, 'h' a heading, 'other' everything else (lists, tables, quotes, code, figures, videos, cards, boxes, bare text).
export function topBlocks(html) {
  const blocks = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  const stack = [];
  let start = -1, openTag = '', openAttrs = '', last = 0, m;
  const close = (end) => {
    const piece = html.slice(start, end);
    const inner = piece.replace(/^<[^>]*>/, '').replace(/<\/[^>]*>$/, '');
    const words = wordsIn(piece);
    let kind = 'other';
    if (/^h[1-6]$/.test(openTag)) kind = 'h';
    else if (openTag === 'p' && words > 0 && !/<(?:img|video|iframe|picture)\b/i.test(inner)) kind = 'p';
    // a paragraph the editor aligned: <div style="text-align:center"><p>...</p></div>
    else if (openTag === 'div' && /^\s*style\s*=\s*"text-align:\s*(?:left|right|center|justify);?"\s*$/.test(openAttrs) && words > 0 && !BLOCKISH.test(inner)) kind = 'p';
    blocks.push({ start, end, tag: openTag, kind, words, text: piece.replace(/<[^>]*>/g, ' ').trim() });
    start = -1;
  };
  while ((m = re.exec(html))) {
    if (!stack.length) {
      const between = html.slice(last, m.index);
      if (between.trim()) blocks.push({ start: last, end: m.index, tag: '#text', kind: 'other', words: wordsIn(between), text: between.trim() });
    }
    last = re.lastIndex;
    if (!m[2]) continue; // a comment
    const tag = m[2].toLowerCase();
    const closing = m[1] === '/';
    const selfClosed = VOID.has(tag) || /\/\s*$/.test(m[3]);
    if (closing) {
      if (!stack.length || stack[stack.length - 1] !== tag) return null;
      stack.pop();
      if (!stack.length) close(re.lastIndex);
      continue;
    }
    if (!stack.length) { start = m.index; openTag = tag; openAttrs = m[3]; }
    if (selfClosed) { if (!stack.length) close(re.lastIndex); continue; }
    stack.push(tag);
    if (RAW.has(tag)) { // its text is not markup: jump to its end tag
      const endRe = new RegExp(`</${tag}\\s*>`, 'i');
      const found = endRe.exec(html.slice(re.lastIndex));
      if (!found) return null;
      re.lastIndex += found.index;
    }
  }
  if (stack.length) return null;
  if (html.slice(last).trim()) blocks.push({ start: last, end: html.length, tag: '#text', kind: 'other', words: wordsIn(html.slice(last)), text: html.slice(last).trim() });
  return blocks;
}

// How many in-text ads an article of that many words may carry: short articles get fewer, very long ones at most eight.
export function inTextCount(words) {
  if (!(words >= 200)) return 0;
  if (words < 1000) return Math.floor(words / 200);
  return Math.min(8, 5 + Math.floor((words - 1000) / 500));
}

// The least distance between two in-text ads, in words (they are also always at least two paragraphs apart).
export const IN_TEXT_MIN_WORDS = 120;

// Where the in-text ads go: the offsets in `html` after which one is inserted.
//   - the first after the 2nd paragraph, the rest spread evenly over what is left, at least two paragraphs and IN_TEXT_MIN_WORDS words apart
//   - only between two paragraphs, or between a paragraph and the heading of the next section: never inside, directly before or directly
//     after a list, table, quote, code block, figure, video, PDF card or callout, never directly after a heading, never after a paragraph
//     that ends with a colon (it introduces what follows), and never after the last paragraph
//   - no more than inTextCount(words) of them
export function inTextOffsets(html) {
  const blocks = topBlocks(String(html || ''));
  if (!blocks) return [];
  const total = blocks.reduce((n, b) => n + b.words, 0);
  const want = inTextCount(total);
  if (!want) return [];
  let lastPara = -1;
  blocks.forEach((b, i) => { if (b.kind === 'p') lastPara = i; });
  const spots = [];
  let paras = 0, words = 0;
  blocks.forEach((b, i) => {
    words += b.words;
    if (b.kind !== 'p') return;
    paras += 1;
    const next = blocks[i + 1];
    if (paras < 2 || i >= lastPara || !next || (next.kind !== 'p' && next.kind !== 'h') || /:\s*$/.test(b.text)) return;
    spots.push({ at: b.end, paras, words });
  });
  if (!spots.length) return [];
  const picked = [spots[0]];
  const stride = Math.max(IN_TEXT_MIN_WORDS, (total - spots[0].words) / want);
  for (const s of spots) {
    if (picked.length >= want) break;
    const prev = picked[picked.length - 1];
    if (s.words >= prev.words + stride && s.paras >= prev.paras + 2) picked.push(s);
  }
  return picked.map((s) => s.at);
}

// The article with `slot` (a piece of HTML) inserted at every in-text place. The stored article is never changed: this runs when the page is printed.
export function placeInText(html, slot) {
  const src = String(html || '');
  if (!slot) return src;
  const at = inTextOffsets(src);
  if (!at.length) return src;
  let out = '', from = 0;
  for (const i of at) { out += `${src.slice(from, i)}\n${slot}`; from = i; }
  return out + src.slice(from);
}

/* ------------------------------------------------------------------ one page's plan */
const checked = new WeakMap();
const valid = (setting) => {
  if (!setting || typeof setting !== 'object') return false;
  if (!checked.has(setting)) checked.set(setting, checkAds(setting).ok);
  return checked.get(setting);
};

// pageKind: 'post', 'home', 'listing', 'page' or 'legal'; anything else (search, 404, status and app pages) never has ads.
// Ads are on for a page only when the setting is valid, the master switch is on and that page kind's switch is on.
export function adsPlan(setting, pageKind) {
  const on = PAGE_KINDS.includes(pageKind) && valid(setting) && setting.on === true && setting.pages[pageKind] === true;
  const used = [];
  const unitsOf = (name) => {
    const where = PLACEMENTS[name];
    const pair = on && where && where.page === pageKind ? setting.units[name] : null;
    const phone = pair ? unitSpec(pair.phone) : '', desktop = pair ? unitSpec(pair.desktop) : '';
    return phone || desktop ? { name, phone, desktop, pair } : null;
  };
  // The empty, hidden slot for one placement, or '' when nothing is set for it (then the page holds nothing of it at all).
  const slot = (name) => {
    const u = unitsOf(name);
    if (!u || (u.phone && !SAFE.test(u.phone)) || (u.desktop && !SAFE.test(u.desktop))) return '';
    used.push(u);
    return `<div class="ad-slot ad-slot--${name}" data-ads-slot="${name}"${u.phone ? ` data-phone="${u.phone}"` : ''}${u.desktop ? ` data-desktop="${u.desktop}"` : ''} data-no-listen hidden><span class="ad-slot__label">${AD_LABEL}</span><div class="ad-slot__box"></div></div>`;
  };
  const auto = [];
  if (on && !NO_AUTO.includes(pageKind)) {
    for (const name of Object.keys(AUTO_SLOTS)) {
      const a = setting.auto[name];
      const spec = a && a.on === true ? autoSpec(a.tag) : '';
      if (spec && SAFE.test(spec)) auto.push({ name, spec, tag: a.tag });
    }
  }
  // Video adverts: articles only, with the master switch, the article switch and their own switch on, and a tag.
  const v = on && pageKind === 'post' && setting.video.on === true ? setting.video : null;
  const vSpec = v ? videoSpec(v.tag) : '';
  let videoInUse = false;
  return {
    on,
    slot,
    // Tell the plan what the page's article holds: true (once) when it has a video of the site's own and video adverts are on.
    // Only then does the page load js/ads-video.js and get the wider policy; a page without such a video stays as it is.
    useVideo: (html) => { if (vSpec && SAFE.test(vSpec) && hasOwnVideo(html)) videoInUse = true; return videoInUse; },
    get videoActive() { return videoInUse; },
    // data attributes for the ads-video script tag
    videoAttrs: () => (videoInUse ? ` data-tag="${vSpec}" data-skip-after="${v.skipAfter}" data-every-minutes="${v.everyMinutes}" data-per-visit="${v.perVisit}" data-min-seconds="${v.minSeconds}"` : ''),
    // the host the VAST tag is fetched from (what connect-src has to name first)
    videoHost: () => (videoInUse ? (v.tag.network === 'adcash' ? ADCASH_VAST_HOST : v.tag.host) : ''),
    // the article's HTML with the in-text slots in place (posts only)
    inText: (html) => { const s = slot('postText'); if (!s) return html; const out = placeInText(html, s); if (out === html) used.pop(); return out; },
    // true once the page holds a slot or runs an automatic format: it then needs js/ads.js, the ads stylesheet and the wider policy
    get active() { return used.length > 0 || auto.length > 0; },
    get used() { return used.map((u) => u.name); },
    auto,
    // data attributes for the ads script tag: the automatic formats this page runs
    autoAttrs: () => auto.map((a) => ` data-auto-${a.name.toLowerCase()}="${a.spec}"`).join(''),
    // the script hosts the page's own tags name (https only): what a Content-Security-Policy has to list for them
    scriptHosts: () => {
      const hosts = new Set();
      const add = (t) => { if (t && t.network === 'adsterra') hosts.add(t.host); if (t && t.network === 'adcash') hosts.add(ADCASH_LIB_HOST); };
      for (const u of used) { add(u.pair.phone); add(u.pair.desktop); }
      for (const a of auto) add(a.tag);
      return [...hosts].sort();
    },
    // An automatic format's loader runs in the page itself and fetches more scripts from hosts the networks do not publish.
    get loadsUnknownScripts() { return auto.length > 0; },
  };
}

/* ------------------------------------------------------------------ the whole site */
// The networks whose code some page of the site really loads with this setting: [] when ads are off, else 'Adsterra' and/or 'Adcash'.
// A site uses it to decide whether a cookie notice is needed and what its privacy and cookie pages have to say.
export function adNetworks(setting) {
  if (!valid(setting) || setting.on !== true) return [];
  const found = new Set();
  const add = (t) => { if (t) found.add(t.network === 'adcash' ? 'Adcash' : 'Adsterra'); };
  for (const [name, where] of Object.entries(PLACEMENTS)) {
    const pair = setting.pages[where.page] === true ? setting.units[name] : null;
    if (pair) { add(pair.phone); add(pair.desktop); }
  }
  if (PAGE_KINDS.some((k) => setting.pages[k] === true && !NO_AUTO.includes(k))) {
    for (const name of Object.keys(AUTO_SLOTS)) { const a = setting.auto[name]; if (a && a.on === true) add(a.tag); }
  }
  if (setting.pages.post === true && setting.video.on === true) add(setting.video.tag);
  return [...found].sort().reverse(); // Adsterra, then Adcash
}
export const adsAnywhere = (setting) => adNetworks(setting).length > 0;
// The networks a privacy or cookie page fails to name although the site loads them: [] when the page is honest (or ads are off).
export const undisclosed = (setting, text) => adNetworks(setting).filter((n) => !String(text || '').toLowerCase().includes(n.toLowerCase()));
// true when the setting plays video adverts before the site's own videos (the legal pages then have to say so)
export const videoAdsOn = (setting) => valid(setting) && setting.on === true && setting.pages.post === true && setting.video.on === true && !!setting.video.tag;
