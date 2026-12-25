// The reading area of an article: everything under the hero.
// Layout after the Mayobe Bros post page: breadcrumbs, a contents card on the left that follows you down the page, the article in the middle with
// a Share + Listen row, a side panel on the right, then tags, share, author, previous / next and more to read.
// Colours come from the animal's hero (src/lib/palette.mjs); see 05b-reader.css.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { html, raw, attr } from '../lib/html.mjs';
import { site, postsIn, bySlug, fmtDate, ROOT } from '../lib/data.mjs';
import { icon, postCard, sectionHead } from './components.mjs';
import { readerTheme } from '../lib/palette.mjs';
import { railArea, thumb, NBSP, LIST } from './reader-rail.mjs';
import { adSlot, sideSlots } from '../lib/ads.mjs';

// ---------- share ----------
function shareBar(url, title, { label = 'Share', end = false } = {}) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title);
  return html`<div class="rshare${end ? ' rshare--end' : ''}">
    <span class="rshare__label">${icon('share')}<span>${label}</span></span>
    <span class="rshare__btns">
      <a href="https://www.facebook.com/sharer/sharer.php?u=${u}" rel="noopener" target="_blank" aria-label="Share on Facebook">${icon('facebook', 'icon--fill')}</a>
      <a href="https://www.threads.com/intent/post?text=${t}&amp;url=${u}" rel="noopener" target="_blank" aria-label="Share on Threads">${icon('threads', 'icon--fill')}</a>
      <a href="https://wa.me/?text=${t}%20${u}" rel="noopener" target="_blank" aria-label="Share on WhatsApp">${icon('whatsapp')}</a>
      <button type="button" data-copy="${url}" aria-label="Copy link">${icon('link')}</button>
    </span>
    <span class="rshare__note" data-copy-note role="status" aria-live="polite"></span>
  </div>`;
}

// ---------- what to read next ----------
// the curated related list first, then articles from the same group that share the most tags, then the rest of the group
function readingPool(p, label) {
  const group = (label ? postsIn(p.category, label.slug) : postsIn(p.category)).filter((x) => x.slug !== p.slug);
  const mine = new Set(p.tags.map((t) => t.toLowerCase()));
  const shared = (x) => x.tags.reduce((n, t) => n + (mine.has(t.toLowerCase()) ? 1 : 0), 0);
  const ranked = group.map((x, i) => ({ x, i, s: shared(x) })).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.x);
  return [...p.related.map((s) => bySlug[s]).filter(Boolean), ...ranked].filter((x, i, a) => x && x.slug !== p.slug && a.indexOf(x) === i);
}

// ---------- listen to this article ----------
const listenButton = () => html`<button class="rlisten" type="button" data-listen hidden aria-controls="listen-player" title="Listen to this article">
    <span class="rlisten__ico">${icon('headphones', 'i-head')}<span class="eq" aria-hidden="true"><i></i><i></i><i></i></span></span>
    <span class="rlisten__text"><span data-listen-label>Listen</span><span class="rlisten__long"> to this article</span><span class="rlisten__time" data-listen-time></span></span>
  </button>`;

const listenPlayer = () => html`<div class="rplayer" id="listen-player" data-listen-player role="region" aria-label="Listen to this article" hidden>
    <div class="rplayer__track" data-lp-track role="progressbar" aria-label="Listening progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span data-lp-fill></span></div>
    <div class="rplayer__row">
      <button type="button" class="rplayer__btn" data-lp="prev" aria-label="Previous paragraph">${icon('skip-back')}</button>
      <button type="button" class="rplayer__btn rplayer__main" data-lp="toggle" aria-label="Pause">${icon('pause', 'i-pause')}${icon('play', 'i-play')}</button>
      <button type="button" class="rplayer__btn" data-lp="next" aria-label="Next paragraph">${icon('skip-forward')}</button>
      <div class="rplayer__info"><p class="rplayer__label" data-lp-label>Listening</p><p class="rplayer__sub" data-lp-sub></p></div>
      <button type="button" class="rplayer__btn rplayer__speed" data-lp="speed" aria-label="Reading speed: 1 times">1×</button>
      <button type="button" class="rplayer__btn" data-lp="close" aria-label="Stop listening and close the player">${icon('close')}</button>
    </div>
    <p class="sr-only" role="status" aria-live="polite" data-lp-status></p>
  </div>`;

// ---------- previous / next ----------
function pnCard(x, dir, label, cat) {
  if (!x) return '';
  return html`<a class="rpn rpn--${dir}" href="${x.url}" rel="${dir}">
    ${thumb(x, '(min-width: 700px) 360px, 90vw')}
    <span class="rpn__shade" aria-hidden="true"></span>
    <span class="rpn__body"><span class="rpn__dir">${dir === 'prev' ? icon('arrow-left') : ''}${dir === 'prev' ? 'Previous' : 'Next'}<span class="rpn__long"> article</span>${dir === 'next' ? icon('arrow-right') : ''}</span><strong>${x.title}</strong><span class="rpn__meta">${(label || cat).name} · ${x.minutes}\u00a0min\u00a0read</span></span>
  </a>`;
}

// ---------- reactions and comments (src/js/engage.js talks to engage-worker/; with no endpoint in site.json nothing is shown) ----------
const REACTIONS = [['like', 'thumb', 'Like'], ['amazed', 'wow', 'Amazed'], ['sad', 'sad', 'Sad'], ['angry', 'angry', 'Angry']];
const engageEndpoint = () => (site.engage && site.engage.endpoint) || '';
function reactionsBlock(p) {
  if (!engageEndpoint()) return '';
  return html`<section class="eng-react" data-engage="react" data-slug="${p.slug}" data-endpoint="${engageEndpoint()}" aria-labelledby="eng-react-h" hidden>
    <div class="eng-react__head"><h2 id="eng-react-h">What did you think?</h2><p class="eng-react__total" data-total aria-live="polite"></p></div>
    <div class="eng-react__row" role="group" aria-label="Reactions">
      ${REACTIONS.map(([k, ic, label]) => html`<button class="eng-react__btn" type="button" data-r="${k}" aria-pressed="false"><span class="eng-react__ico">${icon(ic)}</span><span class="eng-react__lbl">${label}</span><b class="eng-react__n" data-n>0</b></button>`)}
    </div>
    <p class="eng-react__note" data-note role="status"></p>
  </section>`;
}
function commentsBlock(p) {
  if (!engageEndpoint()) return '';
  return html`<section class="eng-comments" id="comments" data-engage="comments" data-slug="${p.slug}" data-endpoint="${engageEndpoint()}" data-ts="${(site.turnstile && site.turnstile.siteKey) || ''}" aria-labelledby="eng-h" hidden>
    <h2 id="eng-h" tabindex="-1">Comments <span class="eng-comments__count" data-count>(0)</span></h2>
    <p class="eng-comments__intro">Share what you saw, ask a question or point out a mistake. Please be kind, and leave out links.</p>
    <form class="eng-form" novalidate>
      <div class="eng-field"><label for="eng-name">Name</label><input id="eng-name" name="name" type="text" maxlength="50" autocomplete="nickname" required></div>
      <div class="eng-field"><label for="eng-body">Your comment</label><textarea id="eng-body" name="body" rows="4" maxlength="1500" required></textarea><span class="eng-field__count" data-chars aria-hidden="true">0 / 1500</span></div>
      <input class="eng-form__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <input type="hidden" name="parent" value="">
      <p class="eng-form__fine">Your name and comment are shown to everyone. We do not ask for your email address. A screening tool checks every comment, and some wait for a person to read them. <a href="/legal/privacy/#comments">How we handle comments</a>.</p>
      <div class="eng-form__actions"><button class="eng-form__send" type="submit">${icon('send')}<span>Post comment</span></button><button class="eng-form__cancel" type="button" data-cancel hidden>Cancel reply</button></div>
      <p class="eng-form__status" role="status" aria-live="polite" data-status></p>
    </form>
    <div class="eng-list" data-list></div>
    <button class="eng-comments__more" type="button" data-more hidden>Show more comments</button>
  </section>`;
}

// ---------- the whole area ----------
// the hero of mammals, reptiles, amphibians and plants has no byline line, so the reading area states it
// Questions and answers show on an article only when it has "faqOk": true in posts.json (answers rewritten from the checked article text), or for every article when site.json has "faq": true.
const showFaq = (p) => (site.faq === true || p.faqOk === true) && p.faq.length > 0;
const needsByline = (p, label) => p.category === 'plants' || (p.category === 'animals' && ['mammals', 'reptiles', 'amphibians'].includes(label && label.slug));
// ---------- the glass reading area ----------
// The reading area is set in frosted glass over a soft copy of the article's own photograph (owner, 2026-12-23): styles in
// src/styles/05d-reader-glass.css, backdrops made by tools/ambient.py. Everything it adds hangs on the class reader--glass, so
// "readerGlass": false in content/site.json brings back the plain paper reading area exactly as it was, with no other change.
const GLASS = site.readerGlass !== false;
const ambientOf = (p) => (GLASS && ['', '-d'].every((v) => existsSync(join(ROOT, 'static', 'img', 'ambient', `${p.slug}${v}.webp`))) ? `--rd-amb:url(/img/ambient/${p.slug}.webp);--rd-amb-d:url(/img/ambient/${p.slug}-d.webp);` : '');
// the article and what belongs to it (byline, share and listen, notes) lie on one sheet; reactions, author and comments on the next
const sheet = (inner) => (GLASS ? html`<div class="reader__sheet">${inner}</div>` : inner);

// `ad` is the article's plan from the ads manager (src/lib/ads.mjs), or nothing. Its slots: one above the article, some between
// its paragraphs (placed when the page is made, never stored in the article), one under it. The side panel carries none: its cards
// are laid out by reader.js against the sections of the text.
export function readerArea({ p, body, toc, cat, label, url, status, updated, trail, ad = null }) {
  const theme = readerTheme(p);
  const pool = readingPool(p, label);
  const group = label ? postsIn(p.category, label.slug) : postsIn(p.category);
  const at = group.findIndex((x) => x.slug === p.slug);
  const older = at > 0 ? group[at - 1] : null;
  const newer = at >= 0 && at < group.length - 1 ? group[at + 1] : null;
  // the three under the article come after the side panel's first list, so they are not the same articles
  const keep = pool.slice(1 + LIST, 4 + LIST).length === 3 ? pool.slice(1 + LIST, 4 + LIST) : pool.slice(0, 3);
  const items = [...toc, ...(showFaq(p) ? [{ id: 'faq-h', text: 'Frequently asked questions' }] : [])];
  const hasToc = items.length >= 3;
  const topics = p.tags.slice(0, 8);

  return html`<div class="reader${GLASS ? ' reader--glass' : ''}${hasToc ? '' : ' reader--no-toc'}" data-reader style="${theme.style}${ambientOf(p)}">
    ${GLASS ? html`<div class="reader__amb" aria-hidden="true"><div class="reader__amb-pin"></div></div>` : ''}
    <div id="profile" class="profile-anchor"></div>
    <nav class="wrap reader__crumbs" aria-label="Breadcrumb"><ol>${trail.map((t, i) => html`<li>${i < trail.length - 1 ? html`<a href="${t.href}">${t.name}</a>` : html`<span aria-current="page">${t.name}</span>`}</li>`)}</ol></nav>
  ${hasToc ? html`<aside class="reader__toc" aria-label="Contents">
    <nav class="rtoc">
      <details class="rtoc__box" data-toc-details open>
        <summary><span class="rtoc__ico">${icon('list')}</span><span class="rtoc__text"><span class="rtoc__label">In this article</span><span class="rtoc__now" data-toc-now aria-hidden="true" hidden></span></span><span class="rtoc__prog" data-ring aria-hidden="true"><span class="rtoc__left" data-ring-left>${p.minutes}${NBSP}min read</span><span class="rtoc__pct" data-ring-pct>0%</span></span></summary>
        <ol>${items.map((t) => html`<li><a href="#${t.id}">${t.text}</a></li>`)}</ol>
      </details>
    </nav>
    <button class="rtoc__listen" type="button" data-listen-proxy hidden aria-label="Listen to this article">${icon('headphones')}</button>
  </aside>` : ''}
    <div class="wrap reader__layout">
      <div class="reader__main">
        ${adSlot(ad, 'postTop')}${sheet(html`${needsByline(p, label) ? html`<p class="rmeta">By <a href="/team/">${site.byline}</a><span class="sep" aria-hidden="true">·</span>Published <time datetime="${p.published}">${fmtDate(p.date)}</time>${updated ? html`<span class="sep" aria-hidden="true">·</span>Updated <time datetime="${p.updated}">${fmtDate(new Date(p.updated))}</time>` : ''}</p>` : ''}
        <div class="reader__tools">${shareBar(url, p.title)}${listenButton()}</div>
        ${p.coverShows ? html`<p class="rnote rnote--photo">The photograph at the top of this page shows ${p.coverShows}. Its photographer and licence are on the <a href="/credits/">credits page</a>.</p>` : ''}
        <article class="article" data-reader-body>
          <div class="prose" id="article">${raw(ad ? ad.inText(body) : body)}</div>
          ${showFaq(p) ? html`<section class="faq prose" aria-labelledby="faq-h"><h2 id="faq-h">Frequently asked questions</h2>${p.faq.map((f) => html`<details><summary>${f.q}</summary><p>${raw(f.a)}</p></details>`)}</section>` : ''}
        </article>
        ${p.category === 'plants' ? html`<p class="rnote">What this article says about how people use a plant is general information, not medical advice. Ask a doctor or pharmacist before using any plant or plant product for your health, and never eat a wild plant you have not identified for certain. See our <a href="/legal/terms/">terms</a>.</p>` : ''}`)}${adSlot(ad, 'postEnd')}
        <div class="reader__end">
          ${reactionsBlock(p)}
          ${topics.length ? html`<div class="rtags"><span>${icon('tag')} Tags</span>${topics.map((t) => html`<button type="button" class="tagbtn" data-q="${t}">${t}</button>`)}</div>` : ''}
          ${shareBar(url, p.title, { label: 'Found this useful? Share it', end: true })}
          <div class="rauthor">
            <img src="/img/icon-192.png" width="72" height="72" alt="" loading="lazy" decoding="async">
            <div>
              <p class="rauthor__name">Written by <a href="/team/">${site.byline}</a></p>
              <p>Articles are produced by our editorial team. An editor checks the facts and takes responsibility for what is published, under our <a href="/legal/fact-checking/">fact-checking policy</a>.</p>
              <a class="rauthor__more" href="/team/">About the team${icon('arrow-right')}</a>
            </div>
          </div>
          <p class="rnote">Spotted a mistake? <a href="mailto:${site.email}?subject=${encodeURIComponent('Correction: ' + p.title)}">Email us a correction</a> and we will fix it. See our <a href="/legal/eeat/">editorial policy</a>.${updated ? html` Last updated ${fmtDate(new Date(p.updated))}.` : ''}</p>
          ${older || newer ? html`<nav class="rpns${older && newer ? '' : ' rpns--one'}" aria-label="Previous and next articles">${pnCard(older, 'prev', label, cat)}${pnCard(newer, 'next', label, cat)}</nav>` : ''}
          ${commentsBlock(p)}
        </div>
      </div>
      ${railArea({ p, body, items, cat, label, status, updated, pool, url, ads: sideSlots(ad) })}
    </div>
    ${keep.length ? html`<section class="section reader__more"><div class="wrap">${sectionHead({ eyebrow: 'Keep reading', title: label ? `More in ${label.name}` : `More in ${cat.name}`, link: { href: (label || cat).url, label: `All ${(label || cat).name.toLowerCase()}` } })}<div class="grid grid--3">${keep.map((x) => postCard(x))}</div></div></section>` : ''}
    <div class="progress" data-progress aria-hidden="true"></div>
    <button class="to-top" type="button" data-to-top aria-label="Back to top">${icon('arrow-up')}</button>
    ${listenPlayer()}
  </div>`;
}
