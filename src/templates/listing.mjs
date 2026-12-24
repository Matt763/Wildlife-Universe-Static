import { html, raw, esc, attr } from '../lib/html.mjs';
import { site, absolute, paginate, redListPlan, redListUrl, posts, categories, catBySlug, postsIn, iucnGroups, IUCN_ORDER, cover, heroPhoto, covers, labelSlug, plainExcerpt, hasStatus, bySlug, mammalCutouts, mammalFloat, reptileCutouts, amphibianCutouts, herpHabitat, herpHabitatName, herpFloat, storyThemes, storyCovers, images } from '../lib/data.mjs';
import { hero, fitSizes, icon, commonName, postCard, pager, crumbs, sectionHead, photoCreditLine, coverCreditLine, iucnInfo, mammalCut, herpCut, mirrorLines, plateFor, plateCreditLine, imgPreload, fontPreload, cutSrcset, WILD_SIZES } from './components.mjs';
import { page, seoDescription } from './layout.mjs';
import { adsFor, adSlot } from '../lib/ads.mjs';
import { noGold } from '../lib/palette.mjs';
import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, itemListNode } from '../lib/jsonld.mjs';

export const PER_PAGE = 24;

// A wide Commons photo from the section's newest articles, used when a label has no photo of its own.
function labelPhoto(list) {
  for (const p of list) {
    const c = cover(p);
    if (c.ratio >= 1.35 && c.credit?.source === 'Wikimedia Commons' && c.srcset([1920]) .includes('1920')) return { p, c };
  }
  return null;
}

// Stories (the Posts section): the hero is one of its own high-resolution covers under the gradient taken from that photograph
function storyFeature(slug, { title, text, kicker = 'Stories' }) {
  const p = posts.find((x) => x.category === 'posts' && x.slug === slug);
  const c = p && cover(p);
  if (!c?.local) return null;
  const widths = [960, 1920, 2560, 3840];
  const photo = heroPhoto(c, widths);
  const th = storyThemes[slug] || null;
  return {
    slide: { layout: 'story', headline: [title, ''], photo, alt: p.coverCaption || p.title, theme: th, focus: th?.focus, kicker, text, cta: { label: 'Browse stories', href: '#articles' }, credit: coverCreditLine(c), imageForOg: c.og || c.src(1280) },
    preload: imgPreload({ srcset: photo.avif, sizes: fitSizes(photo), type: 'image/avif' }),
  };
}

export const pagePath = (base, n) => (n === 1 ? base : `${base}page/${n}/`);

function listingPage({ base, pageNo, list, heroSlide, title, description, current, trail, intro = '', chips = '', tiles = '', jsonName, preloadHero, preloadBird = '', preloadExtra = '', rail = false }) {
  const { pages, span } = paginate(list.length, PER_PAGE);
  const [from, to] = span(pageNo);
  const slice = list.slice(from, to);
  // The ads manager's two slots stand outside the grid, so paging in place (src/js/site.js) keeps them: it swaps the cards only,
  // and it looks past the slot between the cards and the page numbers.
  const ad = adsFor('listing');
  const main = html`
    ${crumbs(trail)}${adSlot(ad, 'listTop')}
    <section class="section section--tight" id="articles"><div class="wrap">
      <h2 class="sr-only">${title}: articles${pageNo > 1 ? `, page ${pageNo} of ${pages}` : ''}</h2>
      ${chips}
      ${pageNo === 1 ? tiles : ''}
      ${pageNo === 1 && intro ? html`<div class="intro" style="margin-top:28px">${intro}</div>` : ''}
      <div class="grid grid--3" data-paged style="margin-top:${chips || intro ? '36px' : '0'}">${slice.map((p) => postCard(p))}</div>${adSlot(ad, 'listEnd')}
      ${pager({ page: pageNo, pages, href: (n) => `${pagePath(base, n)}#articles`, from: from + 1, to, total: list.length })}
    </div></section>`;
  const t = pageNo > 1 ? `${title}, page ${pageNo}` : title;
  const suffix = pageNo > 1 ? ` Page ${pageNo} of ${pages}.` : '';
  const desc = pageNo > 1 ? seoDescription(description, 158 - suffix.length, false).replace(/\.+$/, '.') + suffix : seoDescription(description);
  const needsCommons = slice.some((p) => !cover(p).local);
  const hasPrev = pageNo > 1, hasNext = pageNo < pages;
  return {
    path: pagePath(base, pageNo),
    noindex: list.length < 3 && base.split('/').filter(Boolean).length === 2,
    html: page({
      ads: ad,
      title: t,
      description: desc,
      path: pagePath(base, pageNo),
      image: heroSlide.imageForOg,
      current,
      preloadHero,
      preloadBird,
      preloadExtra,
      preconnect: needsCommons ? ['https://thumb.wikimedia.org'] : [],
      hero: hero({ slides: [heroSlide], variant: 'section' }),
      rail,
      main,
      noindex: list.length < 3 && pageNo === 1 && base.split('/').filter(Boolean).length === 2,
      jsonld: (list.length < 3 && pageNo === 1 && base.split('/').filter(Boolean).length === 2) ? [] : [graph(
        orgNode(), websiteNode(),
        webPageNode({ type: 'CollectionPage', path: pagePath(base, pageNo), name: t, description: desc, extra: { mainEntity: { '@id': at(pagePath(base, pageNo), 'itemlist') } } }),
        itemListNode(pagePath(base, pageNo), { total: list.length, offset: from, items: slice.map((p) => ({ url: p.url, title: p.title })) }),
        breadcrumbNode(pagePath(base, pageNo), trail),
      )],
    }),
  };
}

// The picture that stands for a label: its own photograph (tools/section-covers.py), or, in Posts, the cover of its featured story.
function labelTileImage(l) {
  const i = l.info || {};
  if (i.image && images[i.image]?.card) return { src: `/img/${i.image}-card-800.webp`, srcset: `/img/${i.image}-card-480.webp 480w, /img/${i.image}-card-800.webp 800w, /img/${i.image}-card-1280.webp 1280w` };
  const sc = i.feature && storyCovers[i.feature];
  if (sc?.widths?.includes(960)) return { src: `/img/stories/${i.feature}-960.webp`, srcset: `/img/stories/${i.feature}-480.webp 480w, /img/stories/${i.feature}-960.webp 960w` };
  return null;
}

// One photo tile per section (label) on a category page, the same card as the home page's category cards.
function labelTiles(cat) {
  const tiles = cat.labels.map((l) => ({ l, img: labelTileImage(l) })).filter((t) => t.img);
  if (tiles.length < 2) return '';
  const tileVw = tiles.length === 5 ? 50 : Math.round(100 / Math.min(tiles.length, 4));   // the widest a tile gets, for the browser's choice of file
  return html`<div class="ltiles ltiles--${tiles.length}" role="list" aria-label="${cat.name} sections with photographs">${tiles.map(({ l, img }) => html`<a class="cat-card ltile" role="listitem" href="${l.url}" style="--accent-c:${noGold(cat.info.accent)}"><picture><img src="${img.src}" srcset="${img.srcset}" sizes="(min-width: 1000px) ${tileVw}vw, (min-width: 640px) 46vw, 94vw" alt="" width="800" height="500" loading="lazy" decoding="async"></picture><span class="cat-card__body"><span class="cat-card__name">${l.name}</span><span class="cat-card__count">${l.count} ${l.count === 1 ? 'article' : 'articles'}</span></span></a>`)}</div>`;
}

export function categoryPages(cat) {
  const list = postsIn(cat.slug);
  const info = cat.info;
  const pagesTotal = paginate(list.length, PER_PAGE).pages;
  const out = [];
  const chips = html`<div class="chips" role="list" aria-label="${cat.name} sections"><a class="chip" role="listitem" href="${cat.url}" aria-current="page">All<small>${cat.count}</small></a>${cat.labels.map((l) => html`<a class="chip" role="listitem" href="${l.url}">${l.name}<small>${l.count}</small></a>`)}</div>`;
  for (let n = 1; n <= pagesTotal; n++) {
    const slide = {
      id: cat.slug, image: info.image, alt: info.alt, kicker: info.kicker, title: cat.name, text: info.text,
      cta: { label: 'Browse articles', href: '#articles' }, focus: info.focus, layout: info.layout,
      credit: photoCreditLine(info.cutout || info.image), imageForOg: `/img/og-default.jpg`,
    };
    if (info.cutout) Object.assign(slide, { cutout: info.cutout, headline: info.headline });
    const sf = info.feature ? storyFeature(info.feature, { title: cat.name, text: info.text, kicker: info.kicker }) : null;
    if (sf) Object.assign(slide, sf.slide);
    // a category can be headed like its mammals (content/site.json "atlas": a species slug): that animal standing in its habitat, the
    // category's name in capitals behind it
    const af = info.atlas && bySlug[info.atlas];
    const acut = af && mammalCut(af.slug, `${commonName(af.title)}, cut out`);
    const aplate = acut && plateFor(af.slug);
    let atlasPreload = '';
    if (acut) {
      delete slide.cutout;
      Object.assign(slide, {
        layout: 'atlas', headline: [cat.name, ''], cut: acut, plate: aplate, float: mammalFloat.has(af.slug), alt: '', over: info.kicker,
        credit: html`${coverCreditLine(cover(af), { note: `${commonName(af.title)}, cut out` })}${aplate ? html`. ${plateCreditLine(aplate)}` : ''}`,
      });
      atlasPreload = html`${fontPreload('libre-baskerville-latin-400')}${aplate ? imgPreload({ srcset: aplate.avif, sizes: '100vw', type: 'image/avif' }) : ''}${imgPreload({ srcset: cutSrcset(acut), sizes: WILD_SIZES })}`;
    }
    out.push(listingPage({
      base: cat.url, pageNo: n, list, heroSlide: slide, preloadExtra: acut ? atlasPreload : sf ? sf.preload : '', title: cat.seoTitle?.replace(/\s*\|\s*Wildlife Universe$/, '') || cat.name,
      description: cat.seoDescription || info.text, current: cat.slug,
      trail: [{ name: 'Home', href: '/' }, { name: cat.name, href: cat.url }],
      chips, tiles: labelTiles(cat), intro: raw(cat.description), rail: true, preloadHero: acut || info.cutout || sf ? '' : info.image, preloadBird: acut ? '' : info.cutout || '',
    }));
  }
  return out;
}

export function labelPages(cat, label) {
  const list = postsIn(cat.slug, label.slug);
  const pagesTotal = paginate(list.length, PER_PAGE).pages;
  const info = label.info || {};
  const out = [];
  const chips = html`<div class="chips" role="list" aria-label="${cat.name} sections"><a class="chip" role="listitem" href="${cat.url}">All<small>${cat.count}</small></a>${cat.labels.map((l) => html`<a class="chip" role="listitem" href="${l.url}"${attr('aria-current', l.slug === label.slug ? 'page' : '')}>${l.name}<small>${l.count}</small></a>`)}</div>`;
  const found = info.image && images[info.image] ? null : labelPhoto(list);
  for (let n = 1; n <= pagesTotal; n++) {
    let extra = '', heroKey = '';
    const slide = {
      id: `${cat.slug}-${label.slug}`, kicker: cat.name, title: label.name, text: info.text || '',
      cta: { label: 'Browse articles', href: '#articles' }, layout: 'caption', imageForOg: '/img/og-default.jpg', focus: 0.4,
    };
    // a section can borrow the wild hero of one of its species (Mammals: a lion in front of the savanna)
    const feat = info.feature && bySlug[info.feature];
    const sf = info.feature && cat.slug === 'posts' ? storyFeature(info.feature, { title: label.name, text: info.text || '', kicker: cat.name }) : null;
    const herp = feat && feat.category === 'animals' && (feat.label === 'Reptiles' || feat.label === 'Amphibians');
    const fcut = feat && (herp ? herpCut(feat.slug, `${feat.title}, cut out`) : mammalCut(feat.slug, `${feat.title}, cut out`));
    const fplate = fcut && (herp ? plateFor(feat.slug, herpHabitat[feat.slug]) : plateFor(feat.slug));
    if (fcut && herp) {
      Object.assign(slide, {
        layout: 'mirror', title: label.name, headline: mirrorLines(label.name), cut: fcut, plate: fplate, float: herpFloat.has(feat.slug), alt: '',
        eyebrow: [cat.name, herpHabitatName[feat.slug] || fplate?.name], sci: feat.scientific, text: info.text || '', cta: { label: 'Browse articles', href: '#articles' }, credit: html`${coverCreditLine(cover(feat), { note: `${feat.title}, cut out` })}${fplate ? html`. ${plateCreditLine(fplate)}` : ''}`,
      });
      extra = html`${fplate ? imgPreload({ srcset: fplate.avif, sizes: '100vw', type: 'image/avif' }) : ''}${imgPreload({ srcset: cutSrcset(fcut), sizes: WILD_SIZES })}`;
    } else if (fcut) {
      Object.assign(slide, {
        layout: 'atlas', title: label.name, headline: [label.name, ''], cut: fcut, plate: fplate, theme: mammalCutouts[feat.slug], float: mammalFloat.has(feat.slug), alt: '',
        over: cat.name, cta: { label: 'Browse articles', href: '#articles' }, credit: html`${coverCreditLine(cover(feat), { note: `${feat.title}, cut out` })}${fplate ? html`. ${plateCreditLine(fplate)}` : ''}`,
      });
      extra = html`${fontPreload('libre-baskerville-latin-400')}${fplate ? imgPreload({ srcset: fplate.avif, sizes: '100vw', type: 'image/avif' }) : ''}${imgPreload({ srcset: cutSrcset(fcut), sizes: WILD_SIZES })}`;
    }
    // stories: the section is headed with one of its own covers
    else if (sf) { Object.assign(slide, sf.slide); extra = sf.preload; }
    // every section has a photograph of its own (tools/section-covers.py): never the category's cut-out or another section's picture
    else if (info.image && images[info.image]) {
      Object.assign(slide, { image: info.image, alt: info.alt || '', focus: info.focus ?? images[info.image].f ?? 0.4, credit: photoCreditLine(info.image) });
      if (images[info.image].og) slide.imageForOg = `/img/${info.image}-og.jpg`;
      heroKey = info.image;
    }
    // a section with no photograph of its own yet falls back to the category's cut-out hero, headed with the section name
    else if (cat.info.cutout) Object.assign(slide, { layout: 'bird', cutout: cat.info.cutout, headline: [label.name, ''], kicker: `${cat.name} section`, credit: photoCreditLine(cat.info.cutout) });
    else if (found) Object.assign(slide, { photo: heroPhoto(found.c, [960, 1280, 1920]), alt: found.p.title, credit: coverCreditLine(found.c) });
    else Object.assign(slide, { image: cat.info.image, alt: cat.info.alt, credit: photoCreditLine(cat.info.image) });
    out.push(listingPage({
      base: label.url, pageNo: n, list, heroSlide: slide, title: `${label.name}: ${cat.name}`,
      description: info.text ? `${info.text.replace(/[.\s]+$/, '')}. ${label.count} ${label.count === 1 ? 'article' : 'articles'} in ${cat.name} on ${site.name}, each with photo credits.` : `${label.count} ${label.count === 1 ? 'article' : 'articles'} about ${label.name.toLowerCase()} in ${cat.name} on ${site.name}, each with photo credits.`,
      current: cat.slug,
      trail: [{ name: 'Home', href: '/' }, { name: cat.name, href: cat.url }, { name: label.name, href: label.url }],
      chips, preloadHero: heroKey, preloadBird: fcut || heroKey ? '' : (cat.info.cutout || ''), preloadExtra: extra,
    }));
  }
  return out;
}

export function latestPages() {
  const pagesTotal = paginate(posts.length, PER_PAGE).pages;
  const out = [];
  for (let n = 1; n <= pagesTotal; n++) {
    const slide = { id: 'latest', image: 'sections/site-latest', alt: 'A sea turtle hatchling crossing wet sand towards the sea at sunrise', kicker: 'New on the site', title: 'Latest', text: 'Every article, newest first.', focus: 0.56, layout: 'caption', credit: photoCreditLine('sections/site-latest'), imageForOg: '/img/og-default.jpg' };
    out.push(listingPage({ base: '/latest/', pageNo: n, list: posts, heroSlide: slide, title: 'Latest articles', description: `Every ${site.name} article, newest first: species profiles on animals, plants, birds, insects and invertebrates, plus conservation stories and travel guides.`, current: '', trail: [{ name: 'Home', href: '/' }, { name: 'Latest', href: '/latest/' }], preloadHero: 'sections/site-latest' }));
  }
  return out;
}

// The Red List: every profile with a status, grouped by status, cut into pages of RL_PER. The key at the top links each status to the page
// that holds it (redListUrl); /redlist/#lc style links from elsewhere are sent on by site.js when the group is on another page.
export function redListPages() {
  const { total, codes, pages } = redListPlan();
  const map = Object.fromEntries(codes.map((c) => [c.toLowerCase(), redListUrl(c)]));
  const slide = { id: 'redlist', image: 'crane', alt: 'A crowned crane standing in short grass beside a lake', kicker: 'IUCN Red List', title: 'Red List', text: 'Every species profile on the site, grouped by conservation status.', layout: 'caption', focus: 0.5, credit: '' };
  const item = (p) => html`<a class="rl-item" href="${p.url}"><img src="${cover(p).src(120)}" alt="" width="52" height="52" loading="lazy" decoding="async"><span><strong>${p.title.replace(/\s*\(.*$/, '')}</strong><small>${p.scientific || catBySlug[p.category].name}</small></span></a>`;
  return pages.map((pg, i) => {
    const n = i + 1;
    const path = pagePath('/redlist/', n);
    const main = html`
    ${crumbs([{ name: 'Home', href: '/' }, { name: 'Red List', href: '/redlist/' }])}
    <section class="section section--tight" id="articles"><div class="wrap">
      <h2 class="sr-only">Red List species${n > 1 ? `, page ${n} of ${pages.length}` : ''}</h2>
      ${n === 1 ? html`<div class="intro"><p>The IUCN Red List sorts species by how likely they are to disappear. The groups below follow its categories, from Critically Endangered to Least Concern. Profiles marked Not Evaluated have not been assessed yet.</p></div>` : ''}
      <nav class="rl-key"${attr('data-rl-map', JSON.stringify(map))} style="margin-top:${n === 1 ? '24px' : '0'}" aria-label="Jump to a category">${codes.map((c) => html`<a href="${redListUrl(c)}" style="--c:${iucnInfo(c).color}"><b></b>${iucnInfo(c).name} (${iucnGroups[c].length})</a>`)}</nav>
      <div data-paged>${pg.groups.map((g) => {
        const all = iucnGroups[g.c].length, cont = g.start > 0, end = g.start + g.list.length;
        return html`<section class="rl-group"${cont ? '' : attr('id', g.c.toLowerCase())} style="--c:${iucnInfo(g.c).color}">
        <div class="rl-group__head"><b>${g.c}</b><div><h2>${iucnInfo(g.c).name}${cont ? html` <small>continued</small>` : ''}</h2><span>${all} species${cont || end < all ? ` \u00b7 showing ${g.start + 1 === end ? end : `${g.start + 1} to ${end}`}` : ''}</span></div></div>
        <div class="rl-list">${g.list.map(item)}</div>
      </section>`;
      })}</div>
      ${pager({ page: n, pages: pages.length, href: (k) => `${pagePath('/redlist/', k)}#articles`, from: pg.from + 1, to: pg.to, total, label: 'Species' })}
    </div></section>`;
    const suffix = n > 1 ? ` Page ${n} of ${pages.length}.` : '';
    return { path, html: page({ title: n > 1 ? `IUCN Red List species, page ${n}` : 'IUCN Red List species', description: `${total} species profiles grouped by IUCN Red List status, from Critically Endangered to Least Concern.${suffix}`, path, hero: hero({ slides: [slide], variant: 'section' }), main, preloadHero: 'crane', jsonld: [
      graph(orgNode(), websiteNode(), webPageNode({ type: 'CollectionPage', path, name: n > 1 ? `IUCN Red List species, page ${n}` : 'IUCN Red List species', description: `${total} species profiles grouped by IUCN Red List status, from Critically Endangered to Least Concern.` }), breadcrumbNode(path, [{ name: 'Home', href: '/' }, { name: 'Red List', href: '/redlist/' }])),
    ] }) };
  });
}

export function searchPage() {
  const slide = { id: 'search', image: 'sections/site-search', alt: 'Three meerkats standing upright on red sand, keeping watch', kicker: 'Find a species', title: 'Search', focus: 0.12, layout: 'caption', credit: photoCreditLine('sections/site-search') };
  const main = html`<section class="section section--tight"><div class="wrap" style="max-width:820px">
    <form class="search" role="search" action="/search/" method="get">${icon('search')}<label class="sr-only" for="q">Search ${posts.length} articles</label><input id="q" name="q" type="search" placeholder="Search species" autocomplete="off" spellcheck="false" enterkeyhint="search"></form>
    <p class="results__count" id="count" aria-live="polite"></p>
    <div class="results" id="results"></div>
    <noscript><p class="empty">Search needs JavaScript. You can browse by <a href="/sitemap/" style="text-decoration:underline">category</a> instead.</p></noscript>
  </div></section>`;
  return { path: '/search/', html: page({ title: 'Search', description: `Search ${posts.length} articles on animals, plants, birds, insects and invertebrates.`, path: '/search/', hero: hero({ slides: [slide], variant: 'page', compact: true }), main, noindex: true, preloadHero: 'sections/site-search' }) };
}
