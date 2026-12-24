import { html, raw, esc, attr } from '../lib/html.mjs';

// AVIF first (about half the bytes of the WebP at the same look); the img keeps size, alt and loading and is the fallback.
// c is a cover() result, or any object with avifSrcset(widths); photo objects from heroes carry the finished string in .avif.
export const avifCover = (c, widths, sizes, img) => (c.avifSrcset ? html`<picture><source type="image/avif" srcset="${c.avifSrcset(widths)}" sizes="${sizes}">${img}</picture>` : img);
export const avifPhoto = (photo, sizes, img) => (photo.avif ? html`<picture><source type="image/avif" srcset="${photo.avif}" sizes="${sizes}">${img}</picture>` : img);

// ---------- a photograph that keeps its animal in view (styles/03h-hero-fit.css) ----------
// The hero sizes and places the photograph so the animal fits the part of the frame that text leaves free: on a phone a wide animal is
// shown whole across the screen, not as the middle strip of a photograph that was scaled up to the screen's height.
// photo: { src, srcset, avif, fog, ratio, subject: { cx, cy, cw, ch, top } | null, nw } from heroPhoto() in lib/data.mjs.
// The numbers go to the stylesheet as custom properties: --ia width / height, --cx --cy centre of the animal, --cw --ch its size,
// --ct its top edge (all fractions of the photograph), --nw the widest file, --fl the least share of the frame's width it may take,
// --keep:1 when a hand-set box must be seen whole (the stylesheet's own value lets the lower part of a tall animal go under the text).
const fitFloor = (ia) => (ia >= 1.3 ? 1 : ia >= 1 ? 0.72 : 0.5);   // a tall photograph may stand as a card in a wide frame, a wide one always spans it
// How wide the browser will draw it, per shape of screen, so it fetches a file that is sharp at that width (100vw is far too little on
// a phone, where the photograph is two to three screens wide). frame: the box the photograph lives in as a share of the screen,
// { fw, fh } on a wide screen and { pfw, pfh } on a tall one.
export function fitSizes(photo, { fw = 1, fh = 1, pfw = fw, pfh = fh } = {}) {
  const ia = photo.ratio || 1.5, f = photo.subject;
  const at = (hw, cap, w0, h0) => {
    const cover = Math.max(100 * w0, hw * h0 * 100 * ia);
    const w = f ? Math.max(100 * w0 * fitFloor(ia), Math.min(cover, (100 * w0) / f.cw)) : cover;
    return `${Math.min(cap, Math.ceil(w / 5) * 5)}vw`;
  };
  // a phone at three device pixels per CSS pixel would otherwise ask for a file of 3,000 px and more: 170vw is about 2,000 px there
  return `(max-aspect-ratio: 1/2) ${at(2.25, 170, pfw, pfh)}, (max-aspect-ratio: 2/3) ${at(2, 170, pfw, pfh)}, (max-aspect-ratio: 1/1) ${at(1.5, 170, pfw, pfh)}, (max-aspect-ratio: 3/2) ${at(1, 200, fw, fh)}, ${at(0.667, 200, fw, fh)}`;
}
// the frames of the three layouts whose photograph does not fill the whole hero
export const FIT_FRAME = { bird: { fw: 0.64, fh: 1, pfw: 1, pfh: 0.56 }, mirror: { fw: 1, fh: 0.64, pfw: 1, pfh: 0.6 }, full: {} };
export function fitPhoto(photo, { alt = '', cls = '', focus = null, fog = true, hidden = false, eager = true, frame = FIT_FRAME.full } = {}) {
  const ia = photo.ratio || 1.5, f = photo.subject;
  const style = `--ia:${Math.round(ia * 1000) / 1000};` + (f ? `--cx:${f.cx};--cy:${f.cy};--cw:${f.cw};--ch:${f.ch};--ct:${f.top};${f.whole ? '--keep:1;' : ''}` : focus != null ? `--cy:${focus};` : '')
    + (photo.nw ? `--nw:${photo.nw};` : '') + `--fl:${fitFloor(ia)};`;
  const sizes = fitSizes(photo, frame);
  const img = html`<img class="fit__img" src="${photo.src}" srcset="${photo.srcset}" sizes="${sizes}" alt="${hidden ? '' : alt}"${hidden ? raw(' aria-hidden="true"') : ''} width="1920" height="${Math.round(1920 / ia)}" decoding="async"${raw(eager ? ' fetchpriority="high"' : ' loading="lazy"')}>`;
  return html`<div class="fit${f ? ' fit--subject' : ''}${cls ? ` ${cls}` : ''}" style="${style}">${fog && photo.fog ? html`<img class="fit__fog" src="${photo.fog}" alt="" aria-hidden="true" width="480" height="${Math.round(480 / ia)}" decoding="async">` : ''}${photo.avif ? html`<picture><source type="image/avif" srcset="${photo.avif}" sizes="${sizes}">${img}</picture>` : img}</div>`;
}
import { site, images, cutouts, categories, cover, plainExcerpt, fmtDate, labelOf, catBySlug, hasStatus, redListUrl, mammalCutouts, plantCutouts, reptileCutouts, amphibianCutouts, habitats, mammalHabitat, storyThemes } from '../lib/data.mjs';
import { titleWidth, boldWidth, widestLine } from '../lib/titlewidth.mjs';
import { BRAND, BRAND_LIT, isGold, noGold, brandOn } from '../lib/palette.mjs';

export const icon = (name, extra = '') => html`<svg class="icon ${extra}" aria-hidden="true" focusable="false"><use href="/assets/icons.svg#${name}"/></svg>`;
// The newsletter sign-up. site.js sends it to the Worker in newsletter-worker/ (data-endpoint); with no endpoint set it is shown switched off.
export function newsletterForm(id) {
  const endpoint = (site.newsletter && site.newsletter.endpoint) || '';
  return html`<form class="nl" data-newsletter data-endpoint="${endpoint}" data-ts="${(site.turnstile && site.turnstile.siteKey) || ''}" novalidate>
    <label class="sr-only" for="${id}-email">Email address</label>
    <div class="nl__field">${icon('mail')}<input id="${id}-email" class="nl__input" type="email" name="email" placeholder="Your email address" autocomplete="email" inputmode="email" maxlength="254" required ${endpoint ? '' : 'disabled'}><button class="nl__btn" type="submit" ${endpoint ? '' : 'disabled'}>Subscribe</button></div>
    <input class="nl__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <p class="nl__msg" role="status" aria-live="polite">${endpoint ? '' : 'Email sign-up opens soon.'}</p>
  </form>`;
}

export const iucnInfo = (code) => site.iucn[code];

// ---------- header, menu, footer ----------
// The seven destinations of the side rail (home page, large screens) and the pill menu (the ☰ button).
// `key` is what page() passes as `current`: 'home' on the home page, a category slug inside a category.
const NAV_ICONS = { animals: 'paw', plants: 'leaf', birds: 'bird', insects: 'butterfly', invertebrates: 'shell', posts: 'binoculars' };
export const navItems = () => [{ key: 'home', name: 'Home', href: '/' }, ...categories.map((c) => ({ key: c.slug, name: c.name, href: c.url, icon: NAV_ICONS[c.slug] || 'leaf' }))];
// aria-current: "page" on the destination itself, "true" anywhere inside it
const navCurrent = (item, current, path) => (item.key !== current ? '' : path === item.href ? 'page' : 'true');
const navGlyph = (item) => (item.key === 'home'
  ? html`<img class="pill__mark" src="/img/icon-192.png" width="192" height="192" alt="" loading="lazy">`
  : icon(item.icon));
const HEADER_LINKS = [{ name: 'About', href: '/about/' }, { name: 'Advertise', href: '/advertise/' }, { name: 'RSS feed', href: '/rss.xml' }];

// Header menu on large screens: the four main sections first (clear site-wide links for search engines and readers), 
const HEADER_NAV = [{ name: 'Animals', href: '/animals/' }, { name: 'Plants', href: '/plants/' }, { name: 'Birds', href: '/birds/' }, { name: 'Insects', href: '/insects/' }, { name: 'Invertebrates', href: '/invertebrates/' }, { name: 'Articles', href: '/posts/' }];

// ink: the hero under the header is a photograph in daylight (the field plate of mammals and the Animals pages), so until the page is
// scrolled the header is set in dark ink and shows the logo drawn for light grounds
export function header(current = '', path = '', rail = false, reading = false, ink = false) {
  const nav = (reading ? HEADER_NAV : HEADER_LINKS).map((l) => html`<a href="${l.href}"${attr('aria-current', reading ? (path.startsWith(l.href) ? (path === l.href ? 'page' : 'true') : '') : (path === l.href ? 'page' : ''))}>${l.name}</a>`);
  return html`<header class="site-header${ink ? ' site-header--ink' : ''}" data-header>
  <div class="site-header__bar">
    <div class="site-header__left">
      <a class="icon-btn menu-btn${rail ? ' menu-btn--rail' : ''}${reading ? ' menu-btn--wide' : ''}" href="/sitemap/" data-menu aria-label="Open menu" aria-controls="menu" aria-haspopup="dialog">${icon('menu')}</a>
      <nav class="primary-nav${reading ? ' primary-nav--sections' : ''}" aria-label="Site">${nav}</nav>
    </div>
    <a class="logo" href="/" aria-label="${site.name}, home"><img class="logo__white" src="/img/logo-white.webp" width="300" height="79" alt="${site.name}" fetchpriority="high">${ink ? html`<img class="logo__ink" src="/img/logo-ink.webp" width="300" height="79" alt="" aria-hidden="true" fetchpriority="high">` : ''}</a>
    <div class="site-header__right">
      <a class="icon-btn" href="/search/" data-search-open aria-haspopup="dialog" aria-label="Search">${icon('search')}</a>
      <button class="icon-btn theme-btn" type="button" data-theme-toggle data-mode="light" aria-label="Colour theme: light. Press to change.">${icon('sun', 'i-sun')}${icon('moon', 'i-moon')}</button>
      <ul class="social-list">${site.social.map((s) => html`<li><a href="${s.href}" rel="noopener" target="_blank" aria-label="${s.name}">${icon(s.icon, s.icon === 'instagram' || s.icon === 'youtube' ? '' : 'icon--fill')}</a></li>`)}</ul>
    </div>
  </div>
</header>`;
}

// Glass rail over the hero of the pages it links to (home and the five category pages), large screens only
// (hidden below 1080px by CSS). The page's own item is lit. Names show on hover and focus.
export function sideRail(current = '', path = '') {
  return html`<nav class="rail-nav" aria-label="Sections">
    <ul class="pill pill--glass">${navItems().map((it, i) => html`<li style="--i:${i}"><a class="pill__item${it.key === 'home' ? ' pill__item--mark' : ''}" href="${it.href}"${attr('aria-current', navCurrent(it, current, path))}>${navGlyph(it)}<span class="pill__tip">${it.name}</span></a></li>`)}</ul>
  </nav>`;
}

// The ☰ menu: a dark pill with the names beside it; the section being read sits in the filled circle.
export function menu(current = '', path = '') {
  return html`<dialog id="menu" class="menu" aria-label="Site menu">
  <div class="menu__inner">
    <nav aria-label="Sections">
      <ul class="pill pill--dark">
        <li class="pill__close-row" style="--i:0"><button class="pill__item pill__close" type="button" data-menu-close aria-label="Close menu">${icon('close')}</button></li>
        ${navItems().map((it, i) => { const cur = navCurrent(it, current, path); return html`<li style="--i:${i + 1}"><a class="pill__item${it.key === 'home' ? ' pill__item--mark' : ''}" href="${it.href}"${attr('aria-current', cur)}>${navGlyph(it)}<span class="pill__label">${it.name}</span></a></li>`; })}
      </ul>
    </nav>
    <p class="menu__extra">${HEADER_LINKS.map((l) => html`<a href="${l.href}">${l.name}</a>`)}</p>
  </div>
</dialog>`;
}

export function footer() {
  return html`<footer class="site-footer">
  <div class="wrap footer__grid">
    <div class="footer__brand">
      <img src="/img/logo-white.webp" width="300" height="79" alt="${site.name}" loading="lazy">
      <p>Species profiles, conservation stories and travel guides covering animals, plants, birds, insects and invertebrates.</p>
      <div class="footer__social">${site.social.map((s) => html`<a href="${s.href}" rel="noopener" target="_blank" aria-label="${s.name}">${icon(s.icon, s.icon === 'instagram' || s.icon === 'youtube' ? '' : 'icon--fill')}</a>`)}</div>
    </div>
    <nav class="footer__group" aria-label="Categories"><h2>Categories</h2><ul>${categories.map((c) => html`<li><a href="${c.url}">${c.name}</a></li>`)}<li><a href="/redlist/">IUCN Red List</a></li></ul></nav>
    <nav class="footer__group" aria-label="Site"><h2>Site</h2><ul>
      <li><a href="/about/">About</a></li><li><a href="/team/">Editorial team</a></li><li><a href="/contact/">Contact</a></li><li><a href="/advertise/">Advertise</a></li><li><a href="/sitemap/">Site map</a></li><li><a href="/rss.xml">RSS feed</a></li></ul></nav>
    <nav class="footer__group" aria-label="Legal"><h2>Legal</h2><ul>
      <li><a href="/legal/privacy/">Privacy policy</a></li><li><a href="/legal/terms/">Terms of service</a></li><li><a href="/legal/cookies/">Cookies</a></li>${adsLive() ? html`<li><a href="/legal/cookies/#choice" data-cookie-choices>Cookie choices</a></li>` : ''}<li><a href="/legal/eeat/">Editorial policy</a></li><li><a href="/legal/fact-checking/">Fact-checking</a></li><li><a href="/credits/">Photo credits</a></li></ul></nav>
  </div>
  <div class="wrap footer__bar"><span>© ${new Date().getUTCFullYear()} ${site.name}. All rights reserved.</span><span>Photo credits are on the <a href="/credits/">credits page</a>.</span></div>
</footer>
<button class="to-top" type="button" data-to-top aria-label="Back to top">${icon('arrow-up')}</button>`;
}

// ---------- hero ----------
const picSources = (key, { mobile, ext }) => {
  const m = images[key];
  if (mobile) return [...m.mobile.widths, ...(ext === 'avif' ? m.mobile.avifWidths || [] : [])].map((w) => `/img/${key}-m-${w}.${ext} ${w}w`).join(', ');
  // sections/* photographs also have a 4K AVIF that has no WebP twin (tools/section-covers.py)
  return [...m.widths, ...(ext === 'avif' ? m.avifWidths || [] : [])].map((w) => `/img/${key}-${w}.${ext} ${w}w`).join(', ');
};

export function localPictures(key, alt, { eager }) {
  const m = images[key];
  const lastW = m.widths[m.widths.length - 1];
  const mid = m.widths.includes(1920) ? 1920 : lastW;
  const bg = html`<picture>
    <source type="image/avif" media="(max-aspect-ratio: 7/8)" srcset="${picSources(key, { mobile: true, ext: 'avif' })}" sizes="100vw">
    <source type="image/webp" media="(max-aspect-ratio: 7/8)" srcset="${picSources(key, { mobile: true, ext: 'webp' })}" sizes="100vw">
    <source type="image/avif" srcset="${picSources(key, { ext: 'avif' })}" sizes="100vw">
    <source type="image/webp" srcset="${picSources(key, { ext: 'webp' })}" sizes="100vw">
    <img class="hero__bg" src="/img/${key}-${mid}.webp" alt="${alt}" width="${m.w}" height="${m.h}" decoding="async"${raw(eager ? ' fetchpriority="high"' : ' loading="lazy"')}>
  </picture>`;
  const cut = m.cut
    ? html`<picture>
    <source media="(max-aspect-ratio: 7/8)" srcset="/img/${key}-m-cut.webp">
    <img class="hero__cut" src="/img/${key}-cut.webp" alt="" aria-hidden="true" width="${Math.min(1920, m.w)}" height="${Math.round((Math.min(1920, m.w) * m.h) / m.w)}" decoding="async">
  </picture>`
    : '';
  return { bg, cut };
}

export const photoCreditLine = (key) => {
  const c = photoCreditsFor(key);
  if (!c) return '';
  return html`Photo${c.note ? ` (${c.note})` : ''}: <a href="${c.page}" rel="noopener" target="_blank">${c.artist}</a>, <a href="${c.licenseUrl || c.page}" rel="noopener" target="_blank">${c.license}</a> via Wikimedia Commons`;
};
import { adsLive } from '../lib/ads.mjs';
import { photoCredits, birdCutouts, videoTitle } from '../lib/data.mjs';
const photoCreditsFor = (key) => photoCredits[key] || null;

export const coverCreditLine = (c, { note = '' } = {}) => {
  if (!c?.credit) return '';
  const cr = c.credit;
  const notes = [c.shows && `shows ${c.shows}`, note].filter(Boolean).join(', ');
  const what = notes ? `Photo (${notes})` : 'Photo';
  if (cr.source === 'Wikimedia Commons') {
    return html`${what}: <a href="${cr.href}" rel="noopener" target="_blank">${cr.by || 'Wikimedia Commons'}</a>${cr.license ? html`, <a href="${cr.licenseUrl || cr.href}" rel="noopener" target="_blank">${cr.license}</a>` : ''} via Wikimedia Commons`;
  }
  const by = cr.by ? html`${cr.by}, ` : '';
  const lic = cr.license ? html`<a href="${cr.licenseUrl || cr.href}" rel="noopener" target="_blank">${cr.license}</a> ` : '';
  return html`${what}: ${by}${lic}via <a href="${cr.href}" rel="noopener" target="_blank">${cr.source}</a>`;
};

// ---------- cut-out hero: a transparent cut-out of the subject on a deep colour ground with a serif headline ----------
// A "cut" describes one cut-out: { url(h), heights, widths, ratio, alt }.
export const BIRD_SIZES = '(min-width: 1000px) 58vw, 92vw';
export const cutFor = (key) => {
  const c = cutouts[key];
  return { url: (h) => `/img/cutouts/${key}-${h}.webp`, heights: c.heights, widths: c.widths, ratio: c.ratio, alt: c.alt, theme: c.theme || null, bleed: c.bleed || '', bleedS: c.bleedS || '', bottom: c.bottom || '', maxh: c.maxh || '' };
};
export const articleCut = (slug, alt) => {
  const c = birdCutouts[slug];
  if (!c?.ok) return null;
  return { url: (h) => `/img/cutouts/birds/${slug}-${h}.webp`, heights: c.heights, widths: c.widths, ratio: c.ratio, alt, theme: c };
};
export const cutSrcset = (cut) => cut.heights.map((h, i) => `${cut.url(h)} ${cut.widths[i]}w`).join(', ');
export const birdSrcset = (key) => cutSrcset(cutFor(key));
export function birdPicture(cut, { eager = false } = {}) {
  // the plain src is the size nearest 900 px tall; srcset lets the browser choose
  const k = cut.heights.reduce((best, h, i) => (Math.abs(h - 900) < Math.abs(cut.heights[best] - 900) ? i : best), 0);
  return html`<picture class="bird__pic"><img class="bird__img" src="${cut.url(cut.heights[k])}" srcset="${cutSrcset(cut)}" sizes="${BIRD_SIZES}" alt="${cut.alt}" width="${cut.widths[k]}" height="${cut.heights[k]}" decoding="async"${raw(eager ? ' fetchpriority="high"' : ' loading="lazy"')}></picture>`;
}
// the accent sets the first line of the headline, the ring and the dot; a gold or yellow one from the photograph becomes the site green (lib/palette.mjs)
export const themeStyle = (t, ratio) => (t ? `--b-bg:${t.ground};--b-deep:${t.deep};--b-glow:${t.glow};--b-accent:${noGold(t.accent, brandOn(t.ground))};` : '') + (ratio ? `--r:${ratio};` : '');


// ---------- wild hero (mammals) and glass hero (plants) ----------
export const WILD_SIZES = '(min-width: 900px) 62vw, 112vw';
const hashOf = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const cutOf = (table, dir, slug, alt) => {
  const c = table[slug];
  if (!c?.ok || !c.heights) return null;
  return { url: (h) => `/img/cutouts/${dir}/${slug}-${h}.webp`, heights: c.heights, widths: c.widths, ratio: c.ratio, alt, theme: c };
};
export const mammalCut = (slug, alt) => cutOf(mammalCutouts, 'mammals', slug, alt);
export const plantCut = (slug, alt) => cutOf(plantCutouts, 'plants', slug, alt);
export const herpCut = (slug, alt) => cutOf(reptileCutouts, 'reptiles', slug, alt) || cutOf(amphibianCutouts, 'amphibians', slug, alt);
export const commonName = (t) => String(t).replace(/\s*\([^)]*\)\s*$/, '').trim();
// the habitat photograph that stands behind a mammal: one of the plates of its habitat, chosen by name so a page never changes
export function plateFor(slug, habitat = mammalHabitat[slug]) {
  const h = habitats[habitat];
  if (!h?.plates?.length) return null;
  const pl = h.plates[hashOf(slug) % h.plates.length];
  const at = (w) => `/img/habitats/${pl.id}-${w}.webp`;
  const mid = pl.widths.includes(1920) ? 1920 : pl.widths[pl.widths.length - 1];
  return { ...pl, habitat, name: h.name, src: at(mid), srcset: pl.widths.map((w) => `${at(w)} ${w}w`).join(', '), avif: pl.widths.map((w) => `/img/habitats/${pl.id}-${w}.avif ${w}w`).join(', ') };
}
export const plateCreditLine = (pl) => (pl ? html`Habitat: <a href="${pl.page}" rel="noopener" target="_blank">${pl.artist}</a>, <a href="${pl.licenseUrl || pl.page}" rel="noopener" target="_blank">${pl.license}</a> via Wikimedia Commons` : '');
export const imgPreload = ({ srcset, sizes, type = 'image/webp' }) => html`<link rel="preload" as="image" type="${type}" imagesrcset="${srcset}" imagesizes="${sizes}" fetchpriority="high">`;
export const fontPreload = (file) => html`<link rel="preload" href="/fonts/${file}.woff2" as="font" type="font/woff2" crossorigin>`;

// "Common bottlenose dolphin" -> ["Common bottlenose", "dolphin"]: one line when short, else the most even split
export function nameLines(t, short = 11) {
  const w = t.trim().split(/\s+/);
  if (w.length < 2 || t.length <= short) return [t.trim(), ''];
  let best = null;
  for (let k = 1; k < w.length; k++) {
    const a = w.slice(0, k).join(' '), b = w.slice(k).join(' ');
    const m = Math.max(a.length, b.length);
    if (!best || m < best.m) best = { a, b, m };
  }
  return [best.a, best.b];
}
const nbSpan = (t) => esc(t).replace(/(\S+-\S+)/g, '<span class="nb">$1</span>');
const lineSpans = (lines) => raw(lines.filter(Boolean).map((l) => `<span class="line">${nbSpan(l)}</span>`).join(' '));
const sciLines = (sci) => { const w = String(sci || '').trim().split(/\s+/).filter(Boolean); return w.length < 2 ? [w.join(' ')] : [w[0], w.slice(1).join(' ')]; };

// advance widths of Anton (em, measured in the browser at 1000px): the headline CSS divides the room by n * 0.43, so n is the widest line in "0.43 em" units
const ANTON = { 0: .494, 1: .331, 2: .494, 3: .494, 4: .494, 5: .494, 6: .494, 7: .494, 8: .494, 9: .494, a: .483, b: .501, c: .491, d: .498, e: .488, f: .28, g: .504, h: .505, i: .243, j: .263, k: .491, l: .248, m: .758, n: .499, o: .497, p: .501, q: .498, r: .347, s: .475, t: .305, u: .499, v: .461, w: .696, x: .459, y: .461, z: .386, '-': .311, "'": .214, ' ': .234, '.': .229 };
export const antonUnits = (lines) => Math.max(...lines.map((l) => [...l.toLowerCase()].reduce((a, ch) => a + (ANTON[ch] ?? 0.5) + 0.004, 0)), 1.2) * 1.025 / 0.43;

function wildSlide({ s, i, credit }) {
  const lines = (s.headline || nameLines(s.title)).filter(Boolean);
  const n = Math.round(antonUnits(lines) * 100) / 100;
  const cut = s.cut || null;
  const th = cut ? (s.theme || {}) : {};   // a full-bleed photo keeps the default warm headline
  const pair = th.lo && th.hi ? [th.lo, th.hi] : (s.plate?.accentLo ? [s.plate.accentLo, s.plate.accentHi] : null);
  const grad = pair ? (isGold(pair[0]) || isGold(pair[1]) ? `--w-lo:${BRAND};--w-hi:${BRAND_LIT};` : `--w-lo:${pair[0]};--w-hi:${pair[1]};`) : '';
  const style = grad + (cut ? `--r:${cut.ratio};` : '') + `--n:${n};` + (s.pf || s.plate?.focus ? `--pf:${s.pf || s.plate.focus};` : '') + (s.bottom ? `--bottom:${s.bottom};` : '');
  const k = cut ? cut.heights.reduce((best, h, j) => (Math.abs(h - 900) < Math.abs(cut.heights[best] - 900) ? j : best), 0) : 0;
  const back = s.plate || s.photo;
  const backImg = back ? html`<div class="wild__plate">${avifPhoto(back, '100vw', html`<img src="${back.src}" srcset="${back.srcset}" sizes="100vw" alt="${cut ? '' : (s.alt || '')}"${cut ? raw(' aria-hidden="true"') : ''} width="1920" height="${Math.round(1920 / (back.ratio || (back.w && back.h ? back.w / back.h : 1.5)))}" decoding="async" fetchpriority="high">`)}</div>` : '';
  const pic = cut ? html`<picture class="wild__pic"><img class="wild__img" src="${cut.url(cut.heights[k])}" srcset="${cutSrcset(cut)}" sizes="${WILD_SIZES}" alt="${cut.alt}" width="${cut.widths[k]}" height="${cut.heights[k]}" decoding="async" fetchpriority="high"></picture>` : '';
  const sub = s.sci ? html`<p class="wild__sub">${raw(sciLines(s.sci).map((w) => `<span>${esc(w)}</span>`).join(' '))}</p>` : '';
  const chips = (s.status || s.tag) ? html`<p class="wild__chips">${s.tag ? html`<a href="${s.tag.href}">${s.tag.label}</a>` : ''}${s.status ? html`<a href="${redListUrl(s.status.code)}" title="IUCN Red List status"><i style="--c:${s.status.color}"></i>${s.status.name}</a>` : ''}</p>` : '';
  const cls = `slide slide--wild${cut ? '' : ' slide--wild-photo'}${s.float ? ' slide--wild-float' : ''} is-active`;
  return html`<section class="${cls}" id="slide-${s.id}" style="${style}">
    ${backImg}
    <div class="wild__shade" aria-hidden="true"></div>
    <h1 class="wild__title">${lineSpans(lines)}</h1>
    ${cut ? html`<div class="wild__shadow" aria-hidden="true"></div>` : ''}
    ${pic}
    <p class="wild__side" aria-hidden="true">${s.side || site.name}</p>
    <span class="wild__corner" aria-hidden="true"></span>
    <div class="wild__copy">
      <span class="wild__rule" aria-hidden="true"></span>
      ${sub}${chips}
      ${s.text ? html`<p class="wild__text">${s.text}</p>` : ''}
      ${s.cta ? html`<a class="wild__go" href="${s.cta.href}"><span class="wild__ring">${icon('arrow-right')}</span><span>${s.cta.label}</span></a>` : ''}
    </div>
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}

// advance widths of Libre Baskerville 400 capitals (em, measured in the browser at 1000px)
const BASK_UP = { A: .772, B: .767, C: .802, D: .884, E: .726, F: .67, G: .87, H: .925, I: .415, J: .394, K: .779, L: .727, M: 1.09, N: .902, O: .946, P: .687, Q: .948, R: .788, S: .645, T: .803, U: .861, V: .784, W: 1.176, X: .818, Y: .733, Z: .77, ' ': .287, '-': .463, "'": .215, 0: .714, 1: .446, 2: .616, 3: .616, 4: .585, 5: .568, 6: .643, 7: .502, 8: .606, 9: .643 };
const ATLAS_LS = 0.01;   // letter-spacing in em, the same value as .atlas__title
const baskEm = (line) => [...String(line).toUpperCase()].reduce((a, ch) => a + (BASK_UP[ch] ?? 0.8) + ATLAS_LS, 0);
// every letter is its own piece so the name can rise from behind the animal one letter after another (--i is its turn)
function letterLines(lines) {
  let n = 0;
  return raw(lines.map((l) => `<span class="line">${String(l).split(' ').map((w) => `<span class="nb">${[...w].map((ch) => `<span class="ch" style="--i:${n++}">${esc(ch)}</span>`).join('')}</span>`).join(' ')}</span>`).join(' '));
}

// Field plate hero (mammals and the Animals pages): the habitat photograph in daylight, the animal standing in the middle of it, the Latin
// name in small type and the common name in large serif capitals that rise from behind the animal, one pill button at the foot.
function atlasSlide({ s, i, credit }) {
  const lines = (s.headline || nameLines(s.title)).filter(Boolean);
  const u = Math.round(Math.max(...lines.map(baskEm)) * 100) / 100;
  const cut = s.cut || null;
  // a long, low animal (a hippopotamus, a tiger at full stretch) is as wide as its name, so the letters stand less deep behind it
  const style = (cut ? `--r:${cut.ratio};` : '') + `--u:${u};--L:${lines.length};` + (cut && cut.ratio >= 1.7 ? '--sink:0.16;' : '') + (s.pf || s.plate?.focus ? `--pf:${s.pf || s.plate.focus};` : '');
  const k = cut ? cut.heights.reduce((best, h, j) => (Math.abs(h - 900) < Math.abs(cut.heights[best] - 900) ? j : best), 0) : 0;
  const back = s.plate || s.photo;
  // with a cut-out the habitat plate fills the frame; without one the animal's own photograph does, placed so the animal stands under the name
  const backImg = !back ? '' : !cut && s.photo ? fitPhoto(s.photo, { alt: s.alt || '', cls: 'atlas__photo' })
    : html`<div class="atlas__plate">${avifPhoto(back, '100vw', html`<img src="${back.src}" srcset="${back.srcset}" sizes="100vw" alt="${cut ? '' : (s.alt || '')}"${cut ? raw(' aria-hidden="true"') : ''} width="1920" height="${Math.round(1920 / (back.ratio || (back.w && back.h ? back.w / back.h : 1.5)))}" decoding="async" fetchpriority="high">`)}</div>`;
  const pic = cut ? html`<picture class="atlas__pic"><img class="atlas__img" src="${cut.url(cut.heights[k])}" srcset="${cutSrcset(cut)}" sizes="${WILD_SIZES}" alt="${cut.alt}" width="${cut.widths[k]}" height="${cut.heights[k]}" decoding="async" fetchpriority="high"></picture>` : '';
  const over = s.over || (s.sci ? html`<em>${s.sci}</em>` : '');
  const cls = `slide slide--atlas${cut ? '' : ' slide--atlas-photo'}${s.float ? ' slide--atlas-float' : ''} is-active`;
  return html`<section class="${cls}" id="slide-${s.id}" style="${style}">
    ${backImg}
    <div class="atlas__grade" aria-hidden="true"></div>
    <div class="atlas__head">
      ${over ? html`<p class="atlas__over">${over}</p>` : ''}
      <h1 class="atlas__title" aria-label="${lines.join(' ')}"><span aria-hidden="true">${letterLines(lines)}</span></h1>
    </div>
    ${cut ? html`<div class="atlas__shadow" aria-hidden="true"></div>` : ''}
    ${pic}
    ${s.cta ? html`<a class="atlas__go" href="${s.cta.href}"><i aria-hidden="true">${icon('arrow-right')}</i><span>${s.cta.label}</span></a>` : ''}
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}

// ---------- mirror hero (reptiles, amphibians): a dark habitat, wide translucent capitals behind the animal, its reflection in still water ----------
// advance widths of Montserrat 800 (em, measured in the browser at 1000px)
const MONT_UP = { A: .786, B: .769, C: .73, D: .826, E: .672, F: .642, G: .77, H: .806, I: .339, J: .557, K: .752, L: .61, M: .954, N: .806, O: .846, P: .737, Q: .846, R: .74, S: .647, T: .635, U: .786, V: .766, W: 1.184, X: .737, Y: .693, Z: .679, ' ': .291, '-': .388, 0: .685, 1: .405, 2: .599, 3: .603, 4: .7, 5: .607, 6: .649, 7: .632, 8: .669, 9: .649 };
const MIRROR_LS = 0.02;   // letter-spacing in em
const montEm = (line) => [...line.toUpperCase()].reduce((a, ch) => a + (MONT_UP[ch] ?? 0.74) + MIRROR_LS, 0);
// split a name into one to three lines so the capitals come out as large as possible on a 1440 x 900 screen
export function mirrorLines(title) {
  const w = String(title).trim().split(/\s+/).filter(Boolean);
  if (!w.length) return [''];
  const capH = 0.62 * (900 * 0.64 - 70);      // room for the block of lines above the waterline
  let best = null;
  const tryLines = (lines) => {
    const u = Math.max(...lines.map(montEm)) * 1.02;
    const fs = Math.min((1440 - 80) / u, capH / (0.92 * lines.length), 300);
    if (!best || fs > best.fs * 1.04) best = { lines, fs };      // fewer lines win a near tie
  };
  tryLines([w.join(' ')]);
  for (let a = 1; a < w.length; a++) {
    tryLines([w.slice(0, a).join(' '), w.slice(a).join(' ')]);
    for (let b = a + 1; b < w.length; b++) tryLines([w.slice(0, a).join(' '), w.slice(a, b).join(' '), w.slice(b).join(' ')]);
  }
  return best.lines;
}

function mirrorSlide({ s, i, credit }) {
  const lines = (s.headline || mirrorLines(s.title)).filter(Boolean);
  const u = Math.round(Math.max(...lines.map(montEm)) * 1.02 * 100) / 100;
  const cut = s.cut || null;
  const style = (cut ? `--r:${cut.ratio};` : '') + `--u:${u};--L:${lines.length};` + (s.plate?.focus ? `--pf:${s.plate.focus};` : '');
  const k = cut ? cut.heights.reduce((best, h, j) => (Math.abs(h - 900) < Math.abs(cut.heights[best] - 900) ? j : best), 0) : 0;
  const back = s.plate || s.photo;
  const backW = back?.ratio || (back?.w && back?.h ? back.w / back.h : 1.5);
  // the scene is drawn twice: once upright, once upside down under the waterline as the reflection
  const scene = (ghost) => html`<div class="mirror__scene"${ghost ? raw(' aria-hidden="true"') : ''}>
      ${!back ? '' : !cut && s.photo ? fitPhoto(s.photo, { alt: s.alt || '', cls: 'mirror__photo', hidden: ghost, eager: !ghost, frame: FIT_FRAME.mirror })
        : html`<div class="mirror__plate">${avifPhoto(back, '100vw', html`<img src="${back.src}" srcset="${back.srcset}" sizes="100vw" alt="${!ghost && !cut ? (s.alt || '') : ''}"${ghost || cut ? raw(' aria-hidden="true"') : ''} width="1920" height="${Math.round(1920 / backW)}" decoding="async"${ghost ? '' : raw(' fetchpriority="high"')}>`)}</div>`}
      <div class="mirror__grade"></div>
      ${ghost ? html`<div class="mirror__title">${lineSpans(lines)}</div>` : html`<h1 class="mirror__title">${lineSpans(lines)}</h1>`}
      ${cut ? html`<picture class="mirror__pic"><img class="mirror__img" src="${cut.url(cut.heights[k])}" srcset="${cutSrcset(cut)}" sizes="${WILD_SIZES}" alt="${ghost ? '' : cut.alt}"${ghost ? raw(' aria-hidden="true"') : ''} width="${cut.widths[k]}" height="${cut.heights[k]}" decoding="async"${ghost ? '' : raw(' fetchpriority="high"')}></picture>` : ''}
    </div>`;
  const eyebrow = (s.eyebrow || []).filter(Boolean);
  const cells = (s.stats || []).map((t) => html`<li class="mirror__cell"><span class="mirror__k">${t.k}</span><b class="mirror__v">${t.dot ? html`<i style="--c:${t.dot}"></i>` : ''}${t.v}</b></li>`);
  const more = s.more ? html`<li class="mirror__cell mirror__cell--next"><a href="${s.more.href}"><span>${s.more.label}</span>${icon('arrow-right')}</a></li>` : '';
  const cls = `slide slide--mirror${cut ? '' : ' slide--mirror-photo'}${s.float ? ' slide--mirror-float' : ''}${cells.length || more ? '' : ' slide--mirror-nobar'} is-active`;
  return html`<section class="${cls}" id="slide-${s.id}" style="${style}">
    <svg class="mirror__defs" width="0" height="0" aria-hidden="true" focusable="false"><filter id="mirror-ripple" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.003 0.055" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="22" xChannelSelector="R" yChannelSelector="G"/></filter></svg>
    <div class="mirror__stage">${scene(false)}</div>
    <div class="mirror__water" aria-hidden="true"><div class="mirror__flip">${scene(true)}</div><div class="mirror__sheen"></div></div>
    <div class="mirror__edge" aria-hidden="true"></div>
    ${eyebrow.length ? html`<p class="mirror__eyebrow">${raw(eyebrow.map((e) => `<span>${esc(e)}</span>`).join('<i>/</i>'))}</p>` : ''}
    <div class="mirror__copy">
      ${s.sci ? html`<p class="mirror__sub"><em>${s.sci}</em></p>` : ''}
      ${s.text ? html`<p class="mirror__text">${s.text}</p>` : ''}
      ${s.cta ? html`<a class="mirror__go" href="${s.cta.href}"><span>${s.cta.label}</span>${icon('arrow-right')}</a>` : ''}
    </div>
    ${cells.length || more ? html`<ul class="mirror__bar" aria-label="Quick facts">${cells}${more}</ul>` : ''}
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}

function glassSlide({ s, i, credit }) {
  const lines = (s.headline || nameLines(s.title, 9)).filter(Boolean);
  const n = Math.max(...lines.map((l) => l.length), 4);
  const cut = s.cut || null;
  const t = s.theme || {};
  // --tw: the widest line of the title in em, with 3% to spare; the stylesheet divides the room it has by it
  const tw = (Math.max(...lines.map(boldWidth), 2.4) * 1.03).toFixed(2);
  const style = (t.ground ? `--g-ground:${t.ground};--g-deep:${t.deep};--g-glow:${t.glow};--g-accent:${noGold(t.accent, brandOn(t.ground))};` : '') + (cut ? `--r:${cut.ratio};` : '') + `--n:${n};--tw:${tw};`;
  const k = cut ? cut.heights.reduce((best, h, j) => (Math.abs(h - 900) < Math.abs(cut.heights[best] - 900) ? j : best), 0) : 0;
  const bg = s.bg ? html`<div class="glass__bg" aria-hidden="true"><img src="${s.bg}" alt="" width="960" height="640" decoding="async" fetchpriority="high"></div>` : '';
  const art = cut
    ? html`<picture class="glass__pic"><img class="glass__img" src="${cut.url(cut.heights[k])}" srcset="${cutSrcset(cut)}" sizes="(min-width: 900px) 42vw, 80vw" alt="${cut.alt}" width="${cut.widths[k]}" height="${cut.heights[k]}" decoding="async" fetchpriority="high"></picture>`
    : s.photo ? html`<div class="glass__photo">${avifPhoto(s.photo, '(min-width: 900px) 40vw, 90vw', html`<img${s.photoFocus ? raw(` style="object-position:${esc(s.photoFocus)}"`) : ''} src="${s.photo.src}" srcset="${s.photo.srcset}" sizes="(min-width: 900px) 40vw, 90vw" alt="${s.alt || ''}" width="1200" height="${Math.round(1200 / (s.photo.ratio || 1.5))}" decoding="async" fetchpriority="high">`)}</div>` : '';
  const pills = html`<div class="glass__pills">
      ${s.cta ? html`<a class="glass__primary" href="${s.cta.href}">${s.cta.label}${icon('arrow-right')}</a>` : ''}
      ${s.tag ? html`<a href="${s.tag.href}">${s.tag.label}</a>` : ''}
      ${s.status ? html`<a href="${redListUrl(s.status.code)}" title="IUCN Red List status"><i style="--c:${s.status.color}"></i>${s.status.name}</a>` : ''}
    </div>`;
  return html`<section class="slide slide--glass${cut ? '' : ' slide--glass-photo'} is-active" id="slide-${s.id}" style="${style}">
    ${bg}
    <div class="glass__veil" aria-hidden="true"></div>
    <div class="glass__panel" aria-hidden="true"></div>
    ${art}
    <div class="glass__copy">
      <p class="glass__eyebrow">${s.kicker}</p>
      <h1 class="glass__title">${lineSpans(lines)}</h1>
      <div class="glass__info">
        ${s.sci ? html`<p class="glass__name"><em>${s.sci}</em></p>` : ''}
        <span class="glass__rule" aria-hidden="true"></span>
        ${s.text ? html`<p class="glass__text">${s.text}</p>` : ''}
      </div>
      ${pills}
    </div>
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}


// ---------- story hero (Posts section): the photograph on top, a deep gradient taken from its own colours underneath ----------
// the headline, a short intro and two buttons grow out of the gradient; the photograph melts into a blurred copy of itself on the way down
const storyTitle = (t) => {
  const s = String(t || '').trim();
  const k = s.indexOf(': ');
  const up = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  return k > 8 ? [up(s.slice(0, k)), s.slice(k + 2)] : [up(s), ''];
};
function storySlide({ s, i, credit }) {
  const t = s.theme || {};
  // the accent fills the primary button and the chip's dot. A picture with no colour of its own, or a gold or yellow one, gets the site green with white text
  const green = !t.accent || isGold(t.accent) || t.accent.toLowerCase() === BRAND;
  const ink = t.ink || '#08150e';
  const style = `--s-deep:${t.deep || '#0c241a'};--s-mid:${t.mid || '#15402c'};--s-accent:${green ? BRAND : t.accent};--s-ink:${ink};--s-on:${green ? '#fff' : ink};--f:${s.focus ?? t.focus ?? 0.5};`;
  const [lead, sub] = s.headline || storyTitle(s.title);
  // --t3: the widest of the title's lines when it is set in three, in em and with 5% to spare (see .story__title)
  const fit = `--t3:${Math.max(4, widestLine(lead, 3) * 1.05).toFixed(2)};`;
  let photo = '', fog = '';
  if (s.photo) {
    photo = fitPhoto(s.photo, { alt: s.alt || '', cls: 'story__fit', focus: s.focus ?? t.focus ?? null, fog: false });
    fog = html`<img src="${s.photo.fog || s.photo.src}" alt="" width="640" height="${Math.round(640 / (s.photo.ratio || 1.5))}" decoding="async" aria-hidden="true">`;
  } else if (s.image) {
    photo = localPictures(s.image, s.alt || '', { eager: true }).bg;
    fog = html`<img src="/img/${s.image}-1280.webp" alt="" width="640" height="400" decoding="async" aria-hidden="true">`;
  }
  const h = (s.level || 'h1');
  return html`<section class="slide slide--story is-active" id="slide-${s.id}" style="${style}${fit}">
    <div class="story__photo">${photo}</div>
    <div class="story__fog" aria-hidden="true">${fog}</div>
    <div class="story__grad" aria-hidden="true"></div>
    <div class="story__copy">
      ${s.tag ? html`<a class="story__chip" href="${s.tag.href}"><i aria-hidden="true"></i>${s.tag.label}</a>` : (s.kicker ? html`<p class="story__chip story__chip--plain"><i aria-hidden="true"></i>${s.kicker}</p>` : '')}
      ${raw(`<${h} class="story__title"><span class="story__lead">${esc(lead)}</span>${sub ? ` <span class="story__sub">${esc(sub)}</span>` : ''}</${h}>`)}
      ${s.text ? html`<p class="story__text">${s.text}</p>` : ''}
      ${s.meta ? html`<p class="story__meta">${s.meta}</p>` : ''}
    </div>
    <div class="story__actions">
      ${s.cta ? html`<a class="story__primary" href="${s.cta.href}">${s.cta.label}${icon('arrow-right')}</a>` : ''}
      ${s.ghost ? html`<a class="story__ghost" href="${s.ghost.href}">${s.ghost.label}</a>` : ''}
    </div>
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}

function sliderNav(slides, i, s) {
  const n = slides.length;
  const nextS = slides[(i + 1) % n], prevS = slides[(i - 1 + n) % n];
  return html`<div class="hero__nav" role="group" aria-label="Choose slide">
    <button class="arrow" type="button" data-go="prev" aria-label="Previous slide: ${prevS.title}">${icon('arrow-left')}</button>
    <span class="is-current">${s.title}</span>
    <button class="next-title" type="button" data-go="next" aria-label="Next slide: ${nextS.title}">${nextS.title}</button>
    <button class="arrow" type="button" data-go="next" aria-hidden="true" tabindex="-1">${icon('arrow-right')}</button>
    <button class="arrow pause" type="button" data-pause aria-pressed="false" aria-label="Pause automatic slide change">${icon('pause', 'i-pause')}${icon('play', 'i-play')}</button>
  </div>`;
}

function birdSlide({ s, i, slides, slider, variant, credit }) {
  const n = slides.length;
  const eager = i === 0;
  const [lead, rest] = s.headline || [s.title, ''];
  const tag = variant === 'article' || (!slider && variant !== 'slider') ? 'h1' : 'h2';
  const cut = s.cut || (s.cutout ? cutFor(s.cutout) : null);
  let art = '';
  if (cut) {
    const pic = birdPicture(cut, { eager });
    art = slider && !eager ? html`<template data-cut>${pic}</template>` : pic;
  } else if (s.photo) {
    // no clean cut-out for this photo: the photograph sits on the same ground and fades into it
    art = html`<div class="bird__photo">${fitPhoto(s.photo, { alt: s.alt || '', fog: false, frame: FIT_FRAME.bird })}</div>`;
  }
  // the longest line sets the type size (--n), and a hyphenated word never breaks across lines
  const style = themeStyle(s.theme || cut?.theme, cut?.ratio) + (cut?.bleed ? `--bleed:${cut.bleed};` : '') + (cut?.bleedS ? `--bleed-s:${cut.bleedS};` : '') + (cut?.bottom ? `--bottom:${cut.bottom};` : '') + (cut?.maxh ? `--maxh:${cut.maxh};` : '') + `--n:${Math.max(lead.length, rest.length)};`;
  const nb = (t) => esc(t).replace(/(\S+-\S+)/g, '<span class="nb">$1</span>');
  const title = raw(`<${tag} class="bird__title"><span class="bird__lead">${nb(lead)}</span>${rest ? ` <span class="bird__rest">${nb(rest)}</span>` : ''}</${tag}>`);
  const inPage = s.cta && s.cta.href.startsWith('#');
  const go = s.cta ? html`<a class="bird__go${inPage ? ' bird__go--down' : ''}" href="${s.cta.href}"><span class="bird__ring">${icon('arrow-right')}</span><span class="bird__go-label">${s.cta.label}</span></a>` : '';
  const dots = slider ? html`<div class="bird__dots" role="group" aria-label="Choose slide">${slides.map((x, k) => html`<button class="bird__dot" type="button" data-go-to="${k}" aria-label="Go to slide ${k + 1}: ${x.title}"${k === i ? raw(' aria-current="true"') : ''}></button>`)}</div>` : '';
  const cls = `slide slide--bird${s.sci ? ' slide--bird-article' : ''}${!cut && s.photo ? ' slide--bird-photo' : ''}${i === 0 ? ' is-active' : ''}`;
  return html`<section class="${cls}" id="slide-${s.id}"${style ? attr('style', style) : ''}${slider ? raw(` aria-roledescription="slide" aria-label="${esc(s.title)}, ${i + 1} of ${n}"`) : ''}>
    <div class="bird__ground" aria-hidden="true"></div>
    <p class="bird__side" aria-hidden="true">${s.side || `${s.title} · ${site.name}`}</p>
    ${art}
    <div class="bird__copy">
      ${title}
      ${s.sci ? html`<p class="bird__sci">${s.sci}</p>` : ''}
      ${s.kicker ? html`<p class="bird__kicker">${s.kicker}</p>` : ''}
      ${s.meta ? html`<p class="bird__meta">${s.meta}</p>` : ''}
      ${s.text ? html`<p class="bird__text">${s.text}</p>` : ''}
      ${go}
    </div>
    ${dots}
    ${slider ? html`<div class="bird__foot">${sliderNav(slides, i, s)}</div>` : ''}
    ${credit ? html`<p class="hero__credit">${credit}</p>` : ''}
  </section>`;
}

/**
 * slides: [{ id, image | photo, alt, kicker, title, text, cta, focus, layout, credit, extra }]
 * variant: 'slider' | 'section' | 'article' | 'page'
 */
export function hero({ slides, variant = 'section', label = '', compact = false }) {
  const n = slides.length;
  const slider = variant === 'slider' && n > 1;
  const items = slides.map((s, i) => {
    if ((s.layout || 'poster') === 'bird') return birdSlide({ s, i, slides, slider, variant, credit: s.credit });
    if (s.layout === 'wild') return wildSlide({ s, i, credit: s.credit });
    if (s.layout === 'glass') return glassSlide({ s, i, credit: s.credit });
    if (s.layout === 'story') return storySlide({ s, i, credit: s.credit });
    if (s.layout === 'atlas') return atlasSlide({ s, i, credit: s.credit });
    if (s.layout === 'mirror') return mirrorSlide({ s, i, credit: s.credit });
    const eager = i === 0;
    const layout = s.layout || 'poster';
    const tw = titleWidth(s.title).toFixed(3);
    let bg, cut = '', lazyTemplates = false;
    if (s.image) {
      const pics = localPictures(s.image, s.alt || '', { eager: eager });
      bg = pics.bg;
      cut = layout === 'poster' ? pics.cut : '';
      lazyTemplates = slider && !eager;
    } else {
      bg = fitPhoto(s.photo, { alt: s.alt || '', cls: 'hero__fit', focus: s.focus ?? null });
    }
    const credit = s.credit ? html`<p class="hero__credit">${s.credit}</p>` : '';
    const lockup = html`<div class="hero__lockup">
        ${s.kicker ? html`<p class="hero__kicker">${s.kicker}</p>` : ''}
        ${variant === 'article' || (!slider && variant !== 'slider') ? html`<h1 class="hero__title">${s.title}</h1>` : html`<h2 class="hero__title">${s.title}</h2>`}
        ${s.extra || ''}
      </div>`;
    const foot = html`<div class="hero__foot">
        ${s.text ? html`<p class="hero__text">${s.text}</p>` : ''}
        ${s.cta ? html`<a class="btn btn--light hero__cta" href="${s.cta.href}"${attr('data-video', s.cta.video)}${attr('data-video-title', videoTitle(s.cta.video))}${s.cta.video ? raw(' rel="noopener" target="_blank"') : ''}>${s.cta.label}${s.cta.video ? icon('play') : icon('arrow-right')}</a>` : ''}
        ${slider ? sliderNav(slides, i, s) : ''}
      </div>`;
    const fStyle = `--f:${s.focus ?? 0.5};--tw:${tw}`;
    const bgBlock = lazyTemplates ? html`<template data-bg>${bg}</template>` : bg;
    const cutBlock = lazyTemplates && cut ? html`<template data-cut>${cut}</template>` : cut;
    const body = layout === 'caption'
      ? html`<div class="hero__shade"></div><div class="hero__stack">${lockup}${foot}</div>`
      : html`${lockup}${cutBlock}<div class="hero__shade"></div><div class="hero__stack">${foot}</div>`;
    return html`<section class="slide slide--${layout}${i === 0 ? ' is-active' : ''}" id="slide-${s.id}" style="${fStyle}"${slider ? raw(` aria-roledescription="slide" aria-label="${esc(s.title)}, ${i + 1} of ${n}"`) : ''}>
      ${bgBlock}${layout === 'caption' ? cutBlock : ''}${body}${credit}
    </section>`;
  });
  return html`<div class="hero hero--${variant}${compact ? ' hero--compact' : ''}"${slider ? raw(' data-hero-slider role="region" aria-roledescription="carousel" aria-label="Featured stories"') : ''}${label ? attr('aria-label', label) : ''}>${items}</div>`;
}

// ---------- cards ----------
const badge = (code) => (code && iucnInfo(code) ? html`<span class="badge badge--${code.toLowerCase()}" style="--c:${iucnInfo(code).color}" title="${iucnInfo(code).name}">${code}</span>` : '');
const ph = (p) => (p.palette?.[1] ? `--ph:${p.palette[1]}` : '');
const SIZES_CARD = '(min-width: 1100px) 380px, (min-width: 640px) 46vw, 92vw';

export function postCard(p, { showBadge = true } = {}) {
  const c = cover(p);
  const l = labelOf(p);
  const cat = catBySlug[p.category];
  return html`<article class="card">
    <a class="card__media" href="${p.url}" tabindex="-1" aria-hidden="true" style="${ph(p)}">${avifCover(c, [330, 500, 960], SIZES_CARD, html`<img src="${c.src(500)}"${attr('srcset', c.srcset([330, 500, 960]))} sizes="${SIZES_CARD}" alt="" width="500" height="313" loading="lazy" decoding="async">`)}${showBadge && hasStatus(p) ? badge(p.iucn) : ''}</a>
    <div class="card__body">
      <p class="card__kicker">${l ? html`<a href="${l.url}">${l.name}</a>` : html`<a href="${cat.url}">${cat.name}</a>`}</p>
      <h3 class="card__title"><a href="${p.url}">${p.title}</a></h3>
      <p class="card__excerpt">${plainExcerpt(p, 170)}</p>
      <p class="card__meta"><time datetime="${p.published}">${fmtDate(p.date)}</time><span aria-hidden="true">·</span><span>${p.minutes} min read</span></p>
    </div>
  </article>`;
}

export function circle(p) {
  const c = cover(p);
  return html`<a class="circle" href="${p.url}"><span class="circle__img" style="${ph(p)}"><img src="${c.src(330)}" alt="" width="168" height="168" loading="lazy" decoding="async"></span><span class="circle__title">${p.title}</span></a>`;
}

export function tallCard(p) {
  const c = cover(p);
  return html`<a class="tall" href="${p.url}" style="${ph(p)}">${avifCover(c, [330, 500, 960], '(min-width: 1100px) 280px, (min-width: 640px) 30vw, 46vw', html`<img src="${c.src(500)}"${attr('srcset', c.srcset([330, 500, 960]))} sizes="(min-width: 1100px) 280px, (min-width: 640px) 30vw, 46vw" alt="" width="500" height="667" loading="lazy" decoding="async">`)}
    <span class="tall__body"><b class="tall__title">${p.title}</b>${p.scientific ? html`<i class="tall__sub">${p.scientific}</i>` : ''}<span class="tall__more">Read profile</span></span></a>`;
}

// Page numbers shown around the current page (reach = neighbours on each side), always with the first and last page.
// A gap of exactly one page shows that page instead of an ellipsis, so "..." never hides a single number.
export function pageItems(cur, total, reach) {
  const show = new Set([1, total]);
  for (let n = cur - reach; n <= cur + reach; n++) if (n >= 1 && n <= total) show.add(n);
  const arr = [...show].sort((x, y) => x - y);
  const out = [];
  arr.forEach((n, i) => {
    if (i) { const gap = n - arr[i - 1]; if (gap === 2) out.push(arr[i - 1] + 1); else if (gap > 2) out.push('\u2026'); }
    out.push(n);
  });
  return out;
}

// Numbered pages with Previous and Next. Three number lists sit in the markup and CSS shows one: 5 numbers wide on desktop, 3 on phones,
// and only the current one between first and last on the narrowest screens, so the row never wraps or runs off the screen.
// Plain links work without JavaScript; site.js swaps the list in place when it can. from/to/total feed the "Articles 25 to 48 of 243" note.
export function pager({ page, pages, href, from, to, total, label = 'Articles', name = 'Pagination' }) {
  if (pages <= 1) return '';
  const list = (reach, cls) => html`<ul class="page-list ${cls}">${pageItems(page, pages, reach).map((n) => (n === '\u2026'
    ? html`<li class="page-gap" aria-hidden="true">\u2026</li>`
    : n === page
      ? html`<li><span class="page-num is-current" aria-current="page" aria-label="Page ${n}, current page">${n}</span></li>`
      : html`<li><a class="page-num" href="${href(n)}" aria-label="Page ${n}">${n}</a></li>`))}</ul>`;
  const prev = page > 1
    ? html`<a class="page-btn page-prev" href="${href(page - 1)}" rel="prev">${icon('arrow-left')}<span>Previous</span></a>`
    : html`<span class="page-btn page-prev is-disabled" aria-disabled="true">${icon('arrow-left')}<span>Previous</span></span>`;
  const next = page < pages
    ? html`<a class="page-btn page-next" href="${href(page + 1)}" rel="next"><span>Next</span>${icon('arrow-right')}</a>`
    : html`<span class="page-btn page-next is-disabled" aria-disabled="true"><span>Next</span>${icon('arrow-right')}</span>`;
  const note = `Page ${page} of ${pages}${total ? ` \u00b7 ${label} ${from} to ${to} of ${total}` : ''}`;
  return html`<nav class="pagination" aria-label="${name}">
    <div class="pagination-bar">${prev}${list(2, 'page-list-full')}${list(1, 'page-list-compact')}${list(0, 'page-list-mini')}${next}</div>
    <p class="pagination-note" role="status" aria-live="polite">${note}</p>
  </nav>`;
}

export const crumbs = (trail) => html`<nav aria-label="Breadcrumb"><ol class="crumbs wrap">${trail.map((t, i) => html`<li>${i < trail.length - 1 ? html`<a href="${t.href}">${t.name}</a>` : html`<span aria-current="page">${t.name}</span>`}</li>`)}</ol></nav>`;

export const sectionHead = ({ eyebrow, title, link, lead, action }) => html`<div class="section__head"><div>${eyebrow ? html`<p class="eyebrow">${eyebrow}</p>` : ''}<h2 class="section__title">${title}</h2>${lead ? html`<p class="section__lead">${lead}</p>` : ''}</div>${link ? html`<a class="link-arrow" href="${link.href}">${link.label}${icon('arrow-right')}</a>` : ''}${action || ''}</div>`;
// "Follow on TikTok": opens the account on TikTok (the app on phones), where the visitor taps Follow. No site can follow for them.
export const followTikTok = (handle, label = 'Follow on TikTok', cls = 'btn btn--solid follow-tt') => html`<a class="${cls}" href="https://www.tiktok.com/@${handle}" target="_blank" rel="noopener" data-follow>${icon('tiktok')}<span>${label}</span></a>`;
