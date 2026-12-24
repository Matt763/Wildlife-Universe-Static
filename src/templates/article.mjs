import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { html, raw, esc, attr } from '../lib/html.mjs';
import { ROOT, site, absolute, posts, postsIn, catBySlug, labelOf, cover, heroPhoto, fmtDate, dayOf, bySlug, hasStatus, birdCutouts, mammalCutouts, plantCutouts, mammalFloat, reptileCutouts, amphibianCutouts, herpHabitat, herpHabitatName, herpFloat, coverFocus, heroText, storyThemes, habitats, mammalHabitat } from '../lib/data.mjs';
import { stripTags } from '../lib/sanitize.mjs';
import { linkArticle } from '../lib/autolink.mjs';
import { hero, fitSizes, FIT_FRAME, icon, postCard, crumbs, coverCreditLine, sectionHead, iucnInfo, articleCut, mammalCut, plantCut, herpCut, commonName, plateFor, plateCreditLine, nameLines, imgPreload, fontPreload, cutSrcset, WILD_SIZES } from './components.mjs';
import { page } from './layout.mjs';
import { enhanceSources } from '../lib/sources.mjs';
import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, imageNode } from '../lib/jsonld.mjs';
import { readerArea } from './reader.mjs';
import { adsFor } from '../lib/ads.mjs';
import { postVideos } from '../lib/post-video.mjs';

const sourceLog = existsSync(join(ROOT, 'content', 'sources.json')) ? JSON.parse(readFileSync(join(ROOT, 'content', 'sources.json'), 'utf8')) : {};
const slugify = (s) => stripTags(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section';

// Adds ids to h2 headings and returns the table of contents.
function withIds(body) {
  // a few imported articles open with h3 questions and have no h2 before them: promote that leading run so the outline has no gap under the h1
  const h2At = body.search(/<h2[\s>]/), h3At = body.search(/<h3[\s>]/);
  if (h3At !== -1 && (h2At === -1 || h3At < h2At)) {
    const head = h2At === -1 ? body : body.slice(0, h2At);
    body = head.replace(/<h3(\s|>)/g, '<h2$1').replace(/<\/h3>/g, '</h2>') + (h2At === -1 ? '' : body.slice(h2At));
  }
  const used = new Set();
  const toc = [];
  const out = body.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner) => {
    let id = slugify(inner), n = 2;
    while (used.has(id)) id = `${slugify(inner)}-${n++}`;
    used.add(id);
    toc.push({ id, text: stripTags(inner) });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { body: out, toc };
}

// "Black-bellied Whistling-Duck" -> accent line "Black-bellied", white line "Whistling-Duck"
const splitName = (t) => { const w = t.trim().split(/\s+/); return w.length < 2 ? [t, ''] : [w.slice(0, -1).join(' '), w[w.length - 1]]; };

// Descriptive alt text for the cover: "Common midwife toad (Alytes obstetricans)", not the source label stored in coverCaption.
function coverAlt(p) {
  if (p.coverAlt) return p.coverAlt;   // the photograph shows something other than the article's own species
  const m = /^Wikipedia\/Wikimedia Commons\s+\u2014\s+\u201c([^\u201d]+)\u201d$/.exec(p.coverCaption || '');
  const name = m ? m[1].trim() : p.title.replace(/\s*\([^)]*\)\s*$/, '');
  return p.scientific && !name.toLowerCase().includes(p.scientific.toLowerCase()) ? `${name} (${p.scientific})` : name;
}
const isoDate = (d) => { const t = new Date(d); return Number.isNaN(+t) ? undefined : t.toISOString(); };

// (the share buttons live in reader.mjs)
// source: the article's body, for a test; the build reads it from content/posts/.
export function articlePage(p, source) {
  const cat = catBySlug[p.category];
  const label = labelOf(p);
  const c = cover(p);
  // a video of the site's own is checked and printed by post-video.mjs; an article without one comes back untouched
  const vid = postVideos(source === undefined ? readFileSync(join(ROOT, 'content', 'posts', `${p.slug}.html`), 'utf8') : source);
  if (vid.dropped) console.warn(`content/posts/${p.slug}.html: ${vid.dropped} piece${vid.dropped > 1 ? 's' : ''} of video or audio markup left out (not the shape src/lib/post-video.mjs allows)`);
  const raw0 = vid.html;
  const { body, toc } = withIds(enhanceSources(linkArticle(raw0, p).body, p, sourceLog[p.slug]));
  const url = absolute(p.url);
  const status = hasStatus(p) ? iucnInfo(p.iucn) : null;
  const same = (label ? postsIn(p.category, label.slug) : postsIn(p.category)).filter((x) => x.slug !== p.slug);
  const related = [...p.related.map((s) => bySlug[s]).filter(Boolean), ...same].filter((x, i, a) => x.slug !== p.slug && a.indexOf(x) === i).slice(0, 3);
  const updated = p.updated && dayOf(p.updated) > dayOf(p.published);

  const metaLine = html`<span>By ${site.byline}</span><span class="sep">·</span><time datetime="${p.published}">${fmtDate(p.date)}</time><span class="sep">·</span><span>${p.minutes} min read</span>`;
  const kicker = `${cat.name}${label ? ` · ${label.name}` : ''}`;
  const photo = heroPhoto(c);
  const alt = coverAlt(p);
  // Birds get the cut-out hero in the colours of the bird; photos that do not cut out cleanly keep the photograph on the same ground
  const isBird = p.category === 'birds';
  const cut = isBird ? articleCut(p.slug, alt) : null;
  // Mammals get the wild hero (habitat photograph, tall name behind the animal); plants get the glass hero
  const isMammal = p.category === 'animals' && p.label === 'Mammals';
  const isPlant = p.category === 'plants';
  const isHerp = p.category === 'animals' && (p.label === 'Reptiles' || p.label === 'Amphibians');
  const mcut = isMammal ? mammalCut(p.slug, alt) : null;
  const pcut = isPlant ? plantCut(p.slug, alt) : null;
  const hcut = isHerp ? herpCut(p.slug, alt) : null;
  const plate = mcut ? plateFor(p.slug) : hcut ? plateFor(p.slug, herpHabitat[p.slug]) : null;
  const pTheme = isPlant ? plantCutouts[p.slug] : null;
  const statusChip = status ? { code: p.iucn, name: status.name, color: status.color } : null;
  // a mammal whose cover would not cut out cleanly can be cut from another photograph (tools/alt-source.py): credit that one
  const altSrc = isMammal && mcut ? mammalCutouts[p.slug]?.source : isHerp && hcut ? (reptileCutouts[p.slug] || amphibianCutouts[p.slug])?.source : null;
  const cutCredit = altSrc
    ? html`Photo (cut out): <a href="${altSrc.page}" rel="noopener" target="_blank">${altSrc.artist}</a>, ${altSrc.licenseUrl ? html`<a href="${altSrc.licenseUrl}" rel="noopener" target="_blank">${altSrc.license}</a>` : altSrc.license} via ${altSrc.via || 'Wikimedia Commons'}`
    : coverCreditLine(c, { note: 'cut out' });
  let slide;
  if (isBird) {
    slide = {
      id: 'article', layout: 'bird', title: p.title, headline: splitName(p.title), cut, photo: cut ? null : photo, alt, theme: birdCutouts[p.slug] || null,
      sci: p.scientific ? html`<em>${p.scientific}</em>` : '', kicker, meta: metaLine, side: kicker,
      cta: { label: 'Read the profile', href: '#profile' }, credit: coverCreditLine(c, cut ? { note: 'cut out' } : {}),
    };
  } else if (isMammal) {
    // the field plate hero: the animal in its habitat, the Latin name, the common name in capitals behind it, one button
    slide = {
      id: 'article', layout: 'atlas', title: p.title, headline: nameLines(p.title), cut: mcut, plate, photo: mcut ? null : photo, alt, theme: mammalCutouts[p.slug] || null,
      sci: p.scientific, float: mammalFloat.has(p.slug),
      cta: { label: 'Read the profile', href: '#profile' }, credit: mcut ? html`${cutCredit}${plate ? html`. ${plateCreditLine(plate)}` : ''}` : coverCreditLine(c),
    };
  } else if (isHerp) {
    const habName = herpHabitatName[p.slug] || plate?.name || habitats[herpHabitat[p.slug]]?.name || '';
    const genus = String(p.scientific || '').trim().split(/\s+/)[0];
    slide = {
      id: 'article', layout: 'mirror', title: commonName(p.title), cut: hcut, plate, photo: hcut ? null : photo, alt,
      sci: p.scientific, text: heroText(p, 170), float: herpFloat.has(p.slug), eyebrow: [p.label, habName],
      stats: [habName && { k: 'Habitat', v: habName }, status && { k: 'IUCN status', v: status.name, dot: status.color }, genus && { k: 'Genus', v: html`<em>${genus}</em>` }, p.minutes && { k: 'Reading time', v: `${p.minutes} min` }].filter(Boolean),
      more: { label: `All ${p.label.toLowerCase()}`, href: label.url },
      cta: { label: 'Read the profile', href: '#profile' }, credit: hcut ? html`${cutCredit}${plate ? html`. ${plateCreditLine(plate)}` : ''}` : coverCreditLine(c),
    };
  } else if (isPlant) {
    slide = {
      id: 'article', layout: 'glass', title: p.title, headline: nameLines(p.title, 9), cut: pcut, photo: pcut ? null : photo, photoFocus: coverFocus[p.slug], alt, theme: pTheme,
      bg: pTheme ? `/img/cutouts/plants/${p.slug}-bg.webp` : null, sci: p.scientific, kicker, tag: { label: label.name, href: label.url }, status: statusChip, text: heroText(p, 260),
      cta: { label: 'Read the profile', href: '#profile' }, credit: coverCreditLine(c, pcut ? { note: 'cut out' } : {}),
    };
  } else if (p.category === 'posts') {
    slide = {
      id: 'article', layout: 'story', title: p.title, alt,
      photo: c.local ? heroPhoto(c, [960, 1920, 2560, 3840]) : photo, theme: storyThemes[p.slug] || null, focus: storyThemes[p.slug]?.focus,
      tag: label ? { label: label.name, href: label.url } : null, kicker, text: heroText(p, 190), meta: metaLine,
      cta: { label: 'Read the story', href: '#profile' }, ghost: label ? { label: `More ${label.name.toLowerCase()} stories`, href: label.url } : { label: 'All stories', href: cat.url },
      credit: coverCreditLine(c),
    };
  } else {
    slide = {
      id: 'article', photo, alt, kicker, title: p.title, layout: 'caption', focus: 0.4,
      credit: coverCreditLine(c), extra: html`<p class="hero__meta">${p.scientific ? html`<em>${p.scientific}</em><span class="sep">·</span>` : ''}${metaLine}</p>`,
    };
  }
  const usedCut = cut || mcut || pcut;
  const extraPreload = html`${isMammal ? fontPreload('libre-baskerville-latin-400') : ''}${isMammal && plate ? imgPreload({ srcset: plate.avif, sizes: '100vw', type: 'image/avif' }) : ''}${isMammal && mcut ? imgPreload({ srcset: cutSrcset(mcut), sizes: WILD_SIZES }) : ''}${isPlant && pTheme ? imgPreload({ srcset: `/img/cutouts/plants/${p.slug}-bg.webp 960w`, sizes: '100vw' }) : ''}${isPlant && pcut ? imgPreload({ srcset: cutSrcset(pcut), sizes: '(min-width: 900px) 42vw, 80vw' }) : ''}${isPlant ? fontPreload('libre-baskerville-latin-400') : ''}`;

  const trail = [{ name: 'Home', href: '/' }, { name: cat.name, href: cat.url }, ...(label ? [{ name: label.name, href: label.url }] : []), { name: slide.title, href: p.url }];
  // the reading area (src/templates/reader.mjs), coloured from this article's hero
  const ad = adsFor('post');
  if (vid.count) ad.useVideo(body); // an advert may play before a video of the site's own (src/js/ads-video.js)
  const main = readerArea({ p, body, toc, cat, label, url, status, updated, trail, ad });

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

  return {
    path: p.url,
    html: page({
      ads: ad,
      title: p.metaTitle ? p.metaTitle.replace(/\s*\|\s*Wildlife Universe$/i, '') : p.title,
      description: p.description || p.excerpt, path: p.url, image: c.og || (c.local || /wikimedia/.test(c.src(1280)) ? c.src(1280) : '/img/og-default.jpg'), imageAlt: alt, imageRatio: c.og ? 0 : c.ratio, ogType: 'article', published: isoDate(p.published), modified: isoDate(p.updated || p.published), section: cat.name, tags: p.tags, current: p.category,
      hero: hero({ slides: [slide], variant: 'article' }), main, after: raw(`${vid.count ? '<link rel="stylesheet" href="__PVCSS__"><script src="__PVJS__" defer></script>' : ''}<script src="__RJS__" defer></script>${site.engage && site.engage.endpoint ? '<script src="__EJS__" defer></script>' : ''}`), jsonld: ld, preloadBird: isBird ? (cut || true) : '', preloadExtra: extraPreload, preloadImg: usedCut || isPlant || !slide.photo ? null : { srcset: slide.photo.avif || slide.photo.srcset, type: slide.photo.avif ? 'image/avif' : '', sizes: fitSizes(slide.photo, isBird ? FIT_FRAME.bird : isHerp ? FIT_FRAME.mirror : FIT_FRAME.full) }, preconnect: c.local ? [] : [new URL(c.src(1280)).origin],
    }),
  };
}
