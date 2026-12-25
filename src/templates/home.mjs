import { html, raw, esc, attr } from '../lib/html.mjs';
import { site, absolute, redListUrl, posts, categories, catBySlug, postsIn, hasStatus, iucnGroups, IUCN_ORDER, videos, booksData, videoTitle, filmTitle, bySlug, cover, images, plainExcerpt } from '../lib/data.mjs';
import { hero, icon, pager, postCard, circle, tallCard, avifCover, sectionHead, followTikTok, photoCreditLine, iucnInfo, cutFor, themeStyle, newsletterForm } from './components.mjs';
import { page } from './layout.mjs';
import { adsFor, adSlot } from '../lib/ads.mjs';
import { noGold } from '../lib/palette.mjs';
import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, itemListNode } from '../lib/jsonld.mjs';

const latest = (list, n) => list.slice(0, n);

// Every article was published on the same few days, so a plain "newest" cut is all one kind of animal.
// This takes the newest from each sub-section in turn so the rails show variety.
function mixed(list, n, key = (p) => p.label) {
  const groups = new Map();
  for (const p of list) { const k = key(p) || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const queues = [...groups.values()].sort((a, b) => b.length - a.length);
  const out = [];
  for (let i = 0; out.length < n && queues.some((q) => q.length > i); i++) for (const q of queues) if (q[i] && out.length < n) out.push(q[i]);
  return out;
}

function railSection({ id, eyebrow, title, items, link, alt = false }) {
  return html`<section class="section${alt ? ' section--alt' : ''}" id="${id}"><div class="wrap wrap--circles">
    ${sectionHead({ eyebrow, title, link })}
    <div class="rail" tabindex="0" role="region" aria-label="${title}">${items.map(circle)}</div>
  </div></section>`;
}

function cardSection({ id, eyebrow, title, items, link, alt = false, lead }) {
  return html`<section class="section${alt ? ' section--alt' : ''}" id="${id}"><div class="wrap">
    ${sectionHead({ eyebrow, title, link, lead })}
    <div class="grid grid--3">${items.map((p) => postCard(p))}</div>
  </div></section>`;
}

// The card sections that page in place ("Latest posts", "Latest tourism", "Latest conservation"): the newest 24 posts as 4 pages of 6.
// All the pages are in the document (so switching needs no network, which is what slow connections want) and without JavaScript they
// simply show one after another; site.js shows one page at a time and reveals the pager. Page ids are "<section id>-<n>", so a link such
// as /#tourism-3 opens that page.
const HOME_PER = 6, HOME_PAGES = 4;
function pagedSection({ id, eyebrow, title, list, link, alt = false, label = 'Posts' }) {
  const items = list.slice(0, HOME_PER * HOME_PAGES);
  const pages = Math.ceil(items.length / HOME_PER);
  const idx = Array.from({ length: pages }, (_, k) => k);
  return html`<section class="section${alt ? ' section--alt' : ''}" id="${id}" data-lsection><div class="wrap">
    ${sectionHead({ eyebrow, title, link })}
    <div data-lpages>${idx.map((k) => html`<div class="grid grid--3${k ? '' : ' is-on'}" id="${id}-${k + 1}" data-lpage>${items.slice(k * HOME_PER, (k + 1) * HOME_PER).map((p) => postCard(p))}</div>`)}</div>
    ${pages > 1 ? idx.map((k) => html`<div class="pg-local${k ? '' : ' is-on'}" data-lnav>${pager({ page: k + 1, pages, href: (n) => `#${id}-${n}`, from: k * HOME_PER + 1, to: Math.min((k + 1) * HOME_PER, items.length), total: items.length, label, name: `${title}, pages` })}</div>`) : ''}
    <p class="sr-only" role="status" aria-live="polite" data-lstatus></p>
  </div></section>`;
}
const latestSection = () => pagedSection({ id: 'latest', eyebrow: 'Fresh', title: 'Latest posts', list: posts, alt: true, link: { href: '/latest/', label: 'All latest posts' } });

// The old "Most Popular" list relied on live visitor counts. A static site has none,
// so this picks one striking, well-illustrated profile per category instead.
function spotlight() {
  // content/site.json: "spotlightSpecies" is the fixed default set (what crawlers and visitors without scripts see, and the first paint);
  // "spotlightPool" is everything site.js may pick from, at random on each page load. Every pool entry is an Endangered or Critically
  // Endangered species with a sharp photograph (checked by eye), or a recovery story.
  // Unchosen items are hidden, so they cost no image downloads; site.js removes them.
  const pool = site.spotlightPool || {};
  const sp = (slug) => (bySlug[slug] && hasStatus(bySlug[slug]) ? bySlug[slug] : null);
  const defaults = (site.spotlightSpecies || []).map(sp).filter(Boolean).slice(0, 5);
  const stories = (pool.stories || []).map((s) => bySlug[s]).filter(Boolean);
  const have = new Set(defaults.map((p) => p.slug));
  const items = [
    ...defaults.map((p) => ({ p, cat: p.category, on: true })),
    ...stories.slice(0, 1).map((p) => ({ p, cat: 'story', on: true })),
    ...['animals', 'birds', 'plants'].flatMap((c) => (pool[c] || []).map(sp).filter((p) => p && !have.has(p.slug)).map((p) => ({ p, cat: c, on: false }))),
    ...stories.slice(1).map((p) => ({ p, cat: 'story', on: false })),
  ];
  const kinds = ['animals', 'birds', 'plants'].filter((c) => items.some((x) => x.cat === c));
  const lead = `Endangered ${kinds.length > 1 ? `${kinds.slice(0, -1).join(', ')} and ${kinds.at(-1)}` : kinds[0] || 'species'}${stories.length ? ', plus one recovery story' : ''}.`;
  return html`<section class="section section--alt" id="spotlight"><div class="wrap wrap--spot">
    ${sectionHead({ eyebrow: 'Worth a closer look', title: 'Species in the spotlight', lead })}
    <div class="spot" data-spot>
      <div class="spot__stage">${items.map(({ p, cat, on }, i) => {
        const c = cover(p);
        return html`<a class="spot__item${i === 0 ? ' is-active' : ''}" href="${p.url}" data-spot-item data-cat="${cat}"${on ? '' : raw(' hidden')} tabindex="-1" aria-hidden="${i === 0 ? 'false' : 'true'}">
          ${avifCover(c, [500, 960, 1280], '(min-width: 820px) 58vw, 94vw', html`<img src="${c.src(960)}"${attr('srcset', c.srcset([500, 960, 1280]))} sizes="(min-width: 820px) 58vw, 94vw" alt="" width="960" height="600" loading="lazy" decoding="async">`)}
          <span class="spot__caption"><span class="eyebrow">${hasStatus(p) ? iucnInfo(p.iucn).name : 'Conservation'}</span><h3>${p.title}</h3><p>${plainExcerpt(p, 190)}</p></span>
        </a>`;
      })}<button class="spot__pause" type="button" data-spot-pause aria-label="Pause automatic species change">${icon('pause', 'i-pause')}${icon('play', 'i-play')}</button></div>
      <ol class="spot__list">${items.map(({ p, on }, i) => html`<li${on ? '' : raw(' hidden')}><a class="spot__row${i === 0 ? ' is-active' : ''}" href="${p.url}" data-spot-row${i === 0 ? ' aria-current="true"' : ''}><span class="spot__num">${String(i + 1).padStart(2, '0')}</span><span><strong>${p.title}</strong><small>${[p.scientific, hasStatus(p) ? iucnInfo(p.iucn).name : ''].filter(Boolean).join(' · ') || catBySlug[p.category].name}</small></span></a></li>`)}</ol>
    </div>
  </div></section>`;
}

// The site has no readership data (it is static and runs no analytics), so "popular" is an editor's list:
// the slugs in content/site.json "popularPosts". Swap them for the real top posts when there are figures.
function popular() {
  const items = (site.popularPosts || []).map((s) => bySlug[s]).filter(Boolean).slice(0, 6);
  if (items.length < 3) return '';
  const sizes = (i) => (i === 0 ? '(min-width: 1024px) 46vw, 100vw' : i <= 2 ? '(min-width: 1024px) 23vw, 50vw' : i <= 4 ? '(min-width: 1024px) 46vw, 50vw' : '(min-width: 1024px) 46vw, 100vw');
  return html`<section class="section section--dark" id="popular"><div class="wrap">
    ${sectionHead({ eyebrow: 'Travel and conservation', title: 'Popular posts', lead: 'Wildlife travel guides and conservation stories to start with.', link: { href: '/posts/', label: 'All posts' } })}
    <div class="pop">${items.map((p, i) => {
      const c = cover(p);
      const w = i <= 2 && i > 0 ? [330, 500, 960] : [330, 500, 960, 1280];
      const [head, ...rest] = p.title.split(/:\s+/);
      const dek = rest.join(': ');
      return html`<a class="pop__tile pop__tile--${i + 1}" href="${p.url}">
        ${avifCover(c, w, sizes(i), html`<img src="${c.src(960)}"${attr('srcset', c.srcset(w))} sizes="${sizes(i)}" alt="" width="960" height="640" loading="lazy" decoding="async">`)}
        <span class="pop__body"><h3 class="pop__title">${dek ? head : p.title}</h3>${dek ? html`<span class="pop__dek">${dek}</span>` : ''}<span class="pop__meta"><span class="pop__tag">${p.label}</span><span class="pop__time">${p.minutes} min read</span></span></span>
        <span class="pop__go" aria-hidden="true">${icon('arrow-right')}</span>
      </a>`;
    })}</div>
  </div></section>`;
}

function redList() {
  const codes = IUCN_ORDER.filter((c) => iucnGroups[c].length);
  const panel = (c) => {
    const info = iucnInfo(c), n = iucnGroups[c].length;
    return html`<div class="iucn__panel" role="region" id="panel-${c}" aria-labelledby="tab-${c}" style="--c:${info.color}" data-panel>
      <div class="iucn__head">
        <span class="iucn__badge">${c}</span><h3 class="iucn__title">${info.name} species</h3><span class="iucn__count">${n} species</span>
        <a class="link-arrow" href="${redListUrl(c)}">See all ${n}${icon('arrow-right')}</a>
      </div>
      <p class="iucn__desc">${info.desc}</p>
      <div class="iucn__car" data-car>
        <button class="iucn__nav iucn__nav--prev" type="button" data-car-prev aria-label="Scroll left" tabindex="-1">${icon('arrow-left')}</button>
        <button class="iucn__nav iucn__nav--next" type="button" data-car-next aria-label="Scroll right" tabindex="-1">${icon('arrow-right')}</button>
        <div class="rail" tabindex="0" role="region" aria-label="${info.name} species">${iucnGroups[c].slice(0, 14).map(circle)}</div>
      </div>
    </div>`;
  };
  return html`<section class="section section--dark iucn" id="redlist"><div class="wrap wrap--circles" data-iucn>
    ${sectionHead({ eyebrow: 'IUCN Red List', title: 'How threatened is it?', lead: 'Every species profile carries its conservation status. Pick a category to see the species.', link: { href: '/redlist/', label: 'Full Red List' } })}
    <div class="iucn__tabs" role="group" aria-label="IUCN status">${codes.map((c) => html`<button class="iucn__tab" type="button" id="tab-${c}" aria-controls="panel-${c}" aria-expanded="false" style="--c:${iucnInfo(c).color}" data-tab="${c}" data-label="${iucnInfo(c).name}"><b>${c}</b><small>${iucnGroups[c].length} species</small></button>`)}</div>
    <p class="iucn__hint" aria-live="polite" data-hint>Select a conservation status above to explore species</p>
    ${codes.map(panel)}
  </div></section>`;
}

// The owner's TikTok shorts, saved on this site (static/media/shorts/, fetched with yt-dlp, re-encoded to 576 x 1024 H.264) so they
// play here in Plyr, in the player dialog. Without JavaScript a card opens the video file itself. A short without a file falls back to
// TikTok's own player. The Follow button opens the account on TikTok. When the shorts do not all fit on screen the row becomes a
// Netflix-style carousel that pages by a screenful and loops (site.js, [data-srow]); without JavaScript it is a plain scrolling row.
export const tiktokHandle = () => (videos.find((v) => v.section === 'shorts' && v.handle) || {}).handle || '';
function shortsSection() {
  const shorts = videos.filter((v) => v.section === 'shorts');
  if (!shorts.length) return '';
  const handle = tiktokHandle();
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const spoken = (s) => `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`;
  return html`<section class="section" id="shorts"><div class="wrap">
    ${sectionHead({ eyebrow: 'From our TikTok', title: 'Wildlife shorts', lead: 'Short films of about two to three minutes, to watch right here.', action: handle ? followTikTok(handle) : '' })}
  </div>
  <div class="srow" data-srow role="region" aria-label="Wildlife shorts">
    <div class="srow__meter" aria-hidden="true" hidden>${shorts.map(() => html`<i></i>`)}</div>
    <div class="srow__stage">
      <button class="srow__nav srow__nav--prev" type="button" data-srow-prev aria-label="Previous shorts" hidden>${icon('arrow-left')}</button>
      <button class="srow__nav srow__nav--next" type="button" data-srow-next aria-label="Next shorts" hidden>${icon('arrow-right')}</button>
      <ul class="srow__track" data-srow-track>${shorts.map((v, i) => {
      const p = v.poster ? bySlug[v.poster] : null;
      const c = p ? cover(p) : null;
      const img = c ? html`<img src="${c.src(500)}" alt="" width="500" height="780" loading="lazy" decoding="async">`
        : v.card ? html`<img src="${v.card}" alt="" width="500" height="778" loading="lazy" decoding="async">` : '';
      const post = `https://www.tiktok.com/@${v.handle}/video/${v.videoId}`;
      return html`<li class="srow__item" data-i="${i}">${v.src
        ? html`<a class="short" href="${v.src}" data-video="file:${v.src}" data-still="${v.still || ''}" data-tiktok="${post}" data-video-title="${v.title}" aria-label="Play: ${v.title}, ${spoken(v.seconds)}">${img}<span class="short__play">${icon('play')}</span><span class="short__body"><b>${v.title}</b><small>${clock(v.seconds)}</small></span></a>`
        : html`<a class="short" href="${post}" data-video="tiktok:${v.videoId}" rel="noopener" target="_blank" aria-label="Play: ${v.title}">${img}<span class="short__play">${icon('play')}</span><span class="short__body"><b>${v.title}</b><small>Watch on TikTok</small></span></a>`}</li>`;
    })}</ul>
    </div>
    <p class="sr-only" role="status" aria-live="polite" data-srow-status></p>
  </div></section>`;
}

// "Originals" works like the old site's documentaries cover flow (components/posts/DocumentariesSection.jsx): up to 8 films, the middle
// one starts in the centre and the others sit beside it, smaller and darker. Arrows, a swipe, the arrow keys or a click on a side film bring
// it to the centre; a click on the centre film plays it there, inside the card, and moving to another film stops it (site.js).
// Without JavaScript each card is a plain link to the film on YouTube. YouTube only has a 480px thumbnail for these films.
export function docSection(list = videos) {
  const docs = list.filter((v) => v.section === 'documentaries' && v.provider === 'youtube' && v.videoId).slice(0, 12);
  if (!docs.length) return '';
  // the cover flow opens on the featured film (the site's own), else on the middle one
  const n = docs.length, f = docs.findIndex((d) => d.featured), start = f >= 0 ? f : Math.floor(n / 2);
  const name = filmTitle;
  const yt = (id, f) => `https://i.ytimg.com/vi/${id}/${f}.jpg`;
  const mins = (sec) => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  const meta = (d) => [d.channel, d.seconds ? mins(d.seconds) : ''].filter(Boolean).join(' · ');
  return html`<section class="section section--alt" id="documentaries"><div class="wrap wrap--docs">
    ${sectionHead({ eyebrow: 'Watch', title: 'Wildlife documentaries', lead: n > 1 ? 'Full-length wildlife films, each 30 minutes or longer, to watch right here without leaving the page.' : 'A wildlife film to watch right here, without leaving the page.' })}
  </div>
  <div class="dflow${n > 1 ? ' dflow--multi' : ''}" data-dflow data-start="${start}" role="region" aria-roledescription="carousel" aria-label="Documentaries">
    ${n > 1 ? html`<button class="dflow__nav dflow__nav--prev" type="button" data-dflow-prev aria-label="Previous film">${icon('arrow-left')}</button>` : ''}
    <ul class="dflow__track">${docs.map((d, i) => html`<li class="dflow__item${i === start ? ' is-center' : ''}" data-dflow-item role="group" aria-roledescription="slide" aria-label="${i + 1} of ${n}">
      <a class="dflow__card" href="https://www.youtube.com/watch?v=${d.videoId}" data-dflow-play="${d.videoId}" rel="noopener" target="_blank" aria-label="Play ${name(d.title)}${meta(d) ? `, ${meta(d).replace(' · ', ', ')}` : ''}" draggable="false">
        <img src="${yt(d.videoId, 'hqdefault')}" srcset="${yt(d.videoId, 'mqdefault')} 320w, ${yt(d.videoId, 'hqdefault')} 480w" sizes="(min-width: 1067px) 800px, 75vw" alt="" data-yt="${d.videoId}" data-thumbs="${(d.thumbs || []).join(' ')}" width="480" height="360" loading="lazy" decoding="async" draggable="false">
        <span class="dflow__play" aria-hidden="true">${icon('play')}<span data-dflow-label>Watch now</span></span>
        <div class="dflow__text">${meta(d) ? html`<p class="dflow__meta">${meta(d)}</p>` : ''}<h3>${name(d.title)}</h3>${d.description ? html`<p>${d.description}</p>` : ''}</div>
      </a>
    </li>`)}</ul>
    ${n > 1 ? html`<button class="dflow__nav dflow__nav--next" type="button" data-dflow-next aria-label="Next film">${icon('arrow-right')}</button>` : ''}
    <p class="sr-only" role="status" aria-live="polite" data-dflow-status></p>
  </div></section>`;
}

// The Books shelf: a cover flow like the old site's BooksSection (components/posts/BooksSection.jsx), for the ten volumes of Beat Wildlife
// Behaviours. The site is static and cannot take payment or send files, so a book is only sold through a hosted checkout: set `buyUrl` on
// a book in content/books.json and its button turns into "Buy"; until then it says "Coming soon". The PDFs are never on this site.
// Without JavaScript the covers are a plain scrolling row; site.js ([data-bflow]) makes the cover flow.
export function booksSection() {
  const { books, price, currency, author, series, tagline } = booksData;
  if (!books || !books.length) return '';
  const n = books.length, start = Math.floor(n / 2);
  const total = books.reduce((s, b) => s + b.species, 0);
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(price);
  return html`<section class="section section--dark books" id="books"><div class="wrap">
    ${sectionHead({ eyebrow: 'Library', title: series, lead: `A ten-volume field series on the wild animals and plants of East Africa, ${total} species in all. Each volume is a digital PDF at ${money}.` })}
  </div>
  <div class="bflow" data-bflow data-start="${start}" role="region" aria-roledescription="carousel" aria-label="Books" tabindex="0" style="--glow: ${noGold(books[start].glow)}">
    <button class="bflow__nav bflow__nav--prev" type="button" data-bflow-prev aria-label="Previous book">${icon('arrow-left')}</button>
    <ul class="bflow__track">${books.map((b, i) => {
      const label = `${series}, Volume ${b.volume}: ${b.name}`;
      const buy = b.buyUrl
        ? html`<a class="btn btn--solid bbtn" href="${b.buyUrl}" target="_blank" rel="noopener">Buy for ${money}</a>`
        : html`<button class="btn btn--light bbtn" type="button" disabled aria-disabled="true">Coming soon</button>`;
      return html`<li class="bflow__item${i === start ? ' is-center' : ''}" data-bflow-item data-glow="${noGold(b.glow)}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${n}">
      <div class="bcover" role="img" aria-label="Cover of ${label}">
        <img src="/img/books/${b.key}-480.webp" srcset="/img/books/${b.key}-480.webp 480w, /img/books/${b.key}-800.webp 800w" sizes="(min-width: 700px) 300px, 60vw" alt="" width="480" height="720" loading="lazy" decoding="async" draggable="false">
        <span class="bcover__top" aria-hidden="true"><i>East African species</i><b>Beat Wildlife<br>Behaviours</b><em>${tagline}</em></span>
        <span class="bcover__foot" aria-hidden="true"><i>Volume ${b.volume} &middot; ${b.name}</i><b>${author}</b></span>
      </div>
      <div class="binfo" data-binfo>
        <p class="binfo__vol">Volume ${b.volume} of ${n}</p>
        <h3>${b.name}</h3>
        <p class="binfo__strap">${b.strap}.</p>
        <p class="binfo__meta">${b.species} species &middot; Digital PDF &middot; ${money}</p>
        ${buy}
      </div>
    </li>`;
    })}</ul>
    <button class="bflow__nav bflow__nav--next" type="button" data-bflow-next aria-label="Next book">${icon('arrow-right')}</button>
    <p class="sr-only" role="status" aria-live="polite" data-bflow-status></p>
  </div>
  <div class="wrap"><p class="books__note">${books.some((b) => !b.buyUrl) ? html`The books are not on sale yet. To hear when they are, write to <a href="mailto:${site.email}">${site.email}</a>.` : ''} Cover photographs are credited on the <a href="/credits/#book-covers">credits page</a>.</p></div></section>`;
}

// The page's closing scene: one photograph from edge to edge (tools/follow-photo.mjs) with the animal on the right, and the section's
// contents in two frosted panels on the left. On phones the face goes on top and the panels follow underneath (src/styles/04e-follow.css).
// --fa and --fk hand the crop's shape to the stylesheet, which keeps the panels clear of the face at every width.
function followSection() {
  const f = images.follow;
  const set = (name, widths, ext) => widths.map((w) => `/img/follow/${name}-${w}.${ext} ${w}w`).join(', ');
  // beside the panels the picture is drawn a little wider than the window; in the band above them on tablets, up to one and a half times
  const sizes = '(max-width: 1023px) 150vw, 106vw';
  const links = [...site.social.map((s) => ({ ...s, out: true, cls: s.icon === 'instagram' || s.icon === 'youtube' ? '' : 'icon--fill' })), { name: 'RSS', href: '/rss.xml', icon: 'rss', cls: '' }];
  return html`<section class="follow" data-follow-scene aria-labelledby="follow-title" style="--fa:${Math.round((f.wide.w / f.wide.h) * 1000) / 1000};--fk:${f.clear}">
  <picture class="follow__bg">
    <source media="(max-width: 599px)" type="image/avif" srcset="${set('tall', f.tall.avif, 'avif')}" sizes="100vw">
    <source media="(max-width: 599px)" type="image/webp" srcset="${set('tall', f.tall.webp, 'webp')}" sizes="100vw">
    <source type="image/avif" srcset="${set('wide', f.wide.avif, 'avif')}" sizes="${sizes}">
    <source type="image/webp" srcset="${set('wide', f.wide.webp, 'webp')}" sizes="${sizes}">
    <img src="/img/follow/wide-1920.webp" alt="" width="${f.wide.w}" height="${f.wide.h}" loading="lazy" decoding="async">
  </picture>
  <div class="follow__inner">
    <div class="follow__panel">
      <p class="eyebrow">Stay in touch</p><h2 class="section__title" id="follow-title">Follow along</h2>
      <p class="follow__lead">Find us on social media, add the RSS feed to any feed reader, or get new articles by email.</p>
      <ul class="follow__list" role="list">${links.map((l) => html`<li><a href="${l.href}"${raw(l.out ? ' rel="noopener" target="_blank"' : '')}><span class="follow__ic">${icon(l.icon, l.cls)}</span><span class="follow__name">${l.name}</span></a></li>`)}</ul>
    </div>
    <div class="follow__panel follow__news">
      <h3>Get new articles by email</h3>
      <p class="follow__sub">One email when new articles are published, at most once a day. Unsubscribe whenever you like.</p>
      ${newsletterForm('nl-home')}
      <p class="nl__fine">We use your address only for this email. <a href="/legal/privacy/#newsletter">Privacy</a></p>
    </div>
  </div>
  <p class="follow__credit">${f.caption}. ${photoCreditLine('follow')}</p>
</section>`;
}

export function homePage() {
  const insectPosts = postsIn('insects');
  const invertebratePosts = postsIn('invertebrates');
  const slides = site.slides.map((s) => ({ ...s, credit: photoCreditLine(s.cutout || s.image) }));
  const heroHtml = html`<h1 class="sr-only">${site.name}: animals, plants, birds, insects and invertebrates</h1>${hero({ slides, variant: 'slider' })}`;
  const howWhy = posts.filter((p) => /^(how|why)\b/i.test(p.title) || /^(how|why)/i.test(p.label));

  // The ads manager: one banner under the collections and at most two further down, each between two sections.
  const ad = adsFor('home');
  const main = html`
  <section class="cards-row" aria-label="Featured collections" data-flow><div class="flow">
    <div class="flow__track" data-flow-track>
      <button class="flow__arrow flow__arrow--prev" type="button" data-flow-prev aria-label="Previous collection" hidden>${icon('arrow-left')}</button>
      <button class="flow__arrow flow__arrow--next" type="button" data-flow-next aria-label="Next collection" hidden>${icon('arrow-right')}</button>
      <div class="cards-row__list" data-flow-src>${site.slides.map((s) => {
        const m = images[s.image];
        const cta = html`${attr('data-cta', s.cta.label)}${attr('data-cta-href', s.cta.href)}${attr('data-cta-video', s.cta.video || '')}${attr('data-cta-video-title', videoTitle(s.cta.video))}`;
        if (s.layout === 'bird') {
          const c = cutFor(s.cutout), h = Math.min(...c.heights), w = c.widths[c.heights.indexOf(h)];
          return html`<a class="slide-card slide-card--bird" href="${s.cta.href}"${attr('style', themeStyle(c.theme))}${cta}><img src="${c.url(h)}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async"><span><b>${s.title}</b><small>${s.kicker}</small></span></a>`;
        }
        return html`<a class="slide-card" href="${s.cta.video ? '/animals/' : s.cta.href}"${cta}><picture><source type="image/avif" srcset="/img/${s.image}-m-640.avif"><img src="/img/${s.image}-m-640.webp" alt="" width="${m.mobile.w}" height="${m.mobile.h}" loading="lazy" decoding="async"></picture><span><b>${s.title}</b><small>${s.cardLabel || s.kicker}</small></span></a>`;
      })}</div>
    </div>
    <div class="flow__dots" data-flow-dots role="group" aria-label="Choose a collection" hidden>${site.slides.map((s, i) => html`<button type="button" data-flow-dot="${i}" aria-label="${s.title}"></button>`)}</div>
  </div></section>
  ${adSlot(ad, 'homeTop')}
  ${latestSection()}

  ${railSection({ id: 'animals', eyebrow: 'Animal kingdom', title: 'Explore latest animals', items: mixed(postsIn('animals'), 14), link: { href: '/animals/', label: 'All animals' } })}
  ${popular()}
  ${spotlight()}
  ${adSlot(ad, 'homeMid', 0)}
  ${insectPosts.length ? railSection({ id: 'insects', eyebrow: 'Insect world', title: 'Explore latest insects', items: mixed(insectPosts, 14), link: { href: '/insects/', label: 'All insects' } }) : ''}
  <section class="section" id="plants"><div class="wrap">
    ${sectionHead({ eyebrow: 'Flora', title: 'Latest plants', link: { href: '/plants/', label: 'All plants' } })}
    <div class="grid grid--4">${mixed(postsIn('plants'), 8).map(tallCard)}</div>
  </div></section>
  ${redList()}
  ${railSection({ id: 'birds', eyebrow: 'Avian kingdom', title: 'Explore latest birds', items: mixed(postsIn('birds'), 14), link: { href: '/birds/', label: 'All birds' }, alt: true })}
  <section class="section" id="categories"><div class="wrap">
    ${sectionHead({ eyebrow: 'Browse', title: 'Explore our categories' })}
    <div class="cat-grid">${categories.map((c) => html`<a class="cat-card" href="${c.url}" style="--accent-c:${noGold(c.info.accent)}"><picture><img src="/img/${c.info.image}-card-800.webp" srcset="/img/${c.info.image}-card-480.webp 480w, /img/${c.info.image}-card-800.webp 800w" sizes="(min-width: 1000px) 33vw, 94vw" alt="" width="800" height="500" loading="lazy" decoding="async"></picture><span class="cat-card__body"><span class="cat-card__name">${c.name}</span><span class="cat-card__text">${c.info.cardText}</span><span class="cat-card__count">${c.count} articles</span></span></a>`)}</div>
  </div></section>
  ${adSlot(ad, 'homeMid', 1)}
  ${howWhy.length >= 3 ? cardSection({ id: 'insights', eyebrow: 'Insights', title: 'Why & how', items: latest(howWhy, 4), alt: true, link: { href: '/posts/why-questions/', label: 'All questions' } }) : ''}
  ${railSection({ id: 'invertebrates', eyebrow: 'Invertebrate realm', title: 'Explore latest invertebrates', items: mixed(invertebratePosts, 14), link: { href: '/invertebrates/', label: 'All invertebrates' }, alt: true })}
  ${shortsSection()}
  ${pagedSection({ id: 'tourism', eyebrow: 'Travel', title: 'Latest tourism', list: postsIn('posts', 'tourism'), link: { href: '/posts/tourism/', label: 'All travel guides' }, alt: true, label: 'Travel guides' })}
  ${adSlot(ad, 'homeMid', 2)}
  ${docSection()}
  ${booksSection()}
  ${pagedSection({ id: 'conservation', eyebrow: 'Protecting wildlife', title: 'Latest conservation', list: postsIn('posts', 'conservation'), link: { href: '/posts/conservation/', label: 'All conservation stories' }, label: 'Stories' })}
  ${followSection()}`;

  const after = html`<dialog class="player" id="player" aria-label="Video player"><button class="player__close" type="button" data-player-close aria-label="Close video">${icon('close')}</button><div class="player__frame"></div>${tiktokHandle() ? html`<div class="player__follow" hidden><p class="player__who">${icon('tiktok')}<span><b>${site.name}</b><small>@${tiktokHandle()} on TikTok</small></span></p>${followTikTok(tiktokHandle(), 'Follow', 'btn btn--solid player__follow-btn')}</div>` : ''}</dialog>`;
  return page({
    ads: ad,
    home: true,
    title: `${site.name}: animals, plants, birds, insects and invertebrates`,
    description: site.description,
    path: '/',
    image: '/img/og-default.jpg',
    preloadHero: site.slides[0].image,
    hero: heroHtml,
    main,
    after,
    jsonld: [graph(orgNode({ full: true }), websiteNode({ full: true }), webPageNode({ path: '/', name: `${site.name}: animals, plants, birds, insects and invertebrates`, description: site.description, breadcrumb: false, extra: { about: { '@id': ID.org } } }))],
  });
}
