/* Wildlife Universe: article reading area. Loaded on article pages only, after site.js.
   1. the contents bar names the section you are in and sticks under the header,
   2. the reading progress in the contents bar, and the side panel: cards lined up beside the article, as tall as the article,
   3. "Listen to this article": reads the article aloud with the voices already on the reader's device. Nothing is sent anywhere.
      Speech is cut into short sentences and queued a few ahead, because some voices stop after about 15 seconds of one long text.
      If the browser has no speech support the Listen buttons simply stay hidden. */
(() => {
  'use strict';
  const doc = document;
  const root = doc.documentElement;
  const reader = doc.querySelector('[data-reader]');
  if (!reader) return;
  const $ = (s, c = reader) => c.querySelector(s);
  const $$ = (s, c = reader) => [...c.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const cssPx = (name, fallback) => {
    const probe = doc.createElement('div');
    probe.style.cssText = `position:absolute;visibility:hidden;height:var(${name}, ${fallback}px)`;
    doc.body.appendChild(probe);
    const h = probe.getBoundingClientRect().height || fallback;
    probe.remove();
    return h;
  };
  // layout numbers are measured when the layout changes (load, resize), never inside the scroll handler
  let HH = 72, LINE = 160;
  const headerH = () => HH;

  const body = $('[data-reader-body]');
  const links = $$('.rtoc a');
  const tocBox = $('.reader__toc');
  const details = $('[data-toc-details]');
  const nowEl = $('[data-toc-now]');
  const ring = $('[data-ring]');

  /* ---------- contents: current section, sticky bar ---------- */
  const heads = links.map((a) => doc.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean);
  let current = '';
  const measure = () => {
    HH = cssPx('--header', 72);
    // a heading counts as reached once it is within a little of where a contents link scrolls it to
    // (the page's scroll-padding plus the heading's scroll-margin), so a click always highlights the link it used
    const pad = parseFloat(getComputedStyle(doc.documentElement).scrollPaddingTop) || HH;
    const margin = heads[0] ? parseFloat(getComputedStyle(heads[0]).scrollMarginTop) || 0 : 0;
    LINE = pad + margin + 24;
  };
  const setCurrent = (id) => {
    if (id === current) return;
    current = id;
    links.forEach((a) => { const on = a.hash.slice(1) === id; a.classList.toggle('is-current', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    const a = links.find((x) => x.hash.slice(1) === id);
    if (nowEl) { nowEl.textContent = a ? a.textContent : ''; nowEl.hidden = !a; }
    if (details && details.open) showCurrentInList();
  };
  // the contents is a bar that sticks under the header, then lets go at the end of the article
  // when the list is open it is scrolled so the section you are in is in view
  const showCurrentInList = () => {
    const list = details && details.querySelector('ol'), a = links.find((x) => x.classList.contains('is-current'));
    if (!a || !list) return;
    const lr = a.getBoundingClientRect(), or = list.getBoundingClientRect();
    if (lr.top < or.top + 8 || lr.bottom > or.bottom - 8) list.scrollTop += lr.top - or.top - or.height / 3;
  };
  const setBar = (r, end) => {
    if (!tocBox) return;
    if (!r) { tocBox.classList.remove('is-stuck', 'is-past'); return; }
    const under = parseFloat(getComputedStyle(tocBox).top) || HH + 8;   // where the bar sticks: the stylesheet decides
    tocBox.classList.toggle('is-stuck', r.top <= under + 1);
    const past = end < under + r.height + 40;
    tocBox.classList.toggle('is-past', past);
    if (past && details && details.open) details.open = false;
  };
  if (details) {
    details.open = false;
    details.dataset.ready = '';
    details.addEventListener('toggle', () => { if (details.open) showCurrentInList(); });
    details.addEventListener('click', (e) => { if (e.target.closest('a')) details.open = false; });
    doc.addEventListener('click', (e) => { if (details.open && !details.contains(e.target)) details.open = false; });
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && details.open) { details.open = false; details.querySelector('summary').focus(); } });
  }

  /* ---------- progress ring ---------- */
  const pctEl = ring && $('[data-ring-pct]', ring);
  const leftEl = ring && $('[data-ring-left]', ring);
  const minutes = leftEl ? parseInt(leftEl.textContent, 10) || 5 : 5;
  const setProgress = (r) => {
    if (!ring || !r) return;
    const total = r.height - innerHeight * 0.6;
    const p = clamp((HH - r.top) / Math.max(total, 1), 0, 1);
    const pct = Math.round(p * 100);
    pctEl.textContent = `${pct}%`;
    leftEl.textContent = pct >= 98 ? 'Finished' : pct < 2 ? `${minutes} min read` : `${Math.max(1, Math.ceil(minutes * (1 - p)))} min left`;
  };
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    // all the reads first, then the writes, so the browser lays the page out once per frame
    let id = '';
    for (const h of heads) { if (h.getBoundingClientRect().top <= LINE) id = h.id; else break; }
    const bodyRect = body ? body.getBoundingClientRect() : null;
    const barRect = tocBox ? tocBox.getBoundingClientRect() : null;
    if (heads.length) setCurrent(id);
    setBar(barRect, bodyRect ? bodyRect.bottom : 0);
    setProgress(bodyRect);
  };
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => { measure(); queue(); }, { passive: true });
  addEventListener('load', () => { measure(); queue(); });

  // The lamp on the glass (src/styles/05e-reader-alive.css): with a mouse, the rim of each panel near the pointer catches a light.
  // One small element per panel carries it, so moving the light restyles those few elements and nothing inside the article.
  if (reader.classList.contains('reader--glass') && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const lights = [...reader.querySelectorAll('.reader__sheet, .reader__end, [data-card]')].map((panel) => {
      const l = doc.createElement('i'); l.className = 'gl-light'; l.setAttribute('aria-hidden', 'true'); panel.prepend(l); return l;
    });
    let px = 0, py = 0, lit = 0;
    const REACH = 260;   // px: how far from a panel the pointer still lights its rim
    const move = () => {
      lit = 0;
      const boxes = lights.map((l) => l.getBoundingClientRect());   // read everything first, then write
      lights.forEach((l, i) => {
        const r = boxes[i];
        const near = r.width > 0 && px > r.left - REACH && px < r.right + REACH && py > r.top - REACH && py < r.bottom + REACH;
        l.classList.toggle('is-near', near);
        if (near) { l.style.setProperty('--lx', `${px - r.left}px`); l.style.setProperty('--ly', `${py - r.top}px`); }
      });
    };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; px = e.clientX; py = e.clientY; reader.classList.add('is-lit'); if (!lit) lit = requestAnimationFrame(move); }, { passive: true });
    addEventListener('scroll', () => { if (reader.classList.contains('is-lit') && !lit) lit = requestAnimationFrame(move); }, { passive: true });
    doc.documentElement.addEventListener('pointerleave', () => reader.classList.remove('is-lit'));
  }
  measure();
  onScroll();

  /* ---------- side panel: every card gets a stretch of the column beside its section ---------- */
  // Each card knows which section it belongs to (data-anchor). From 1180px wide the cards are placed top-down, each one at the height of its
  // section (pushed down when the one above is still in the way), and every card gets a lane that runs to the next card. The lanes add up to
  // exactly the height of the article, so the panel is as tall as the post however long it is. A pinned card stays in view while its lane is
  // on screen, then the next card takes over. A card taller than the room under the contents bar is pinned higher, beside the bar, where the column is
  // empty; one taller than the screen under the header is not pinned at all, because its foot would stay below the screen. Cards that cannot fit are left out (the core ones always come first in a short article).
  // An ad of the ads manager ([data-ad-lane]) IS its own lane and is never moved: taking a frame out of the page and putting it back loads it
  // again. The cards are put back around it. While its slot is empty it takes no room; once the ad is there the panel is laid out again.
  const stack = $('[data-cards]');
  const main = $('.reader__main');
  if (stack && main) {
    const wide = matchMedia('(min-width: 1180px)');
    const tall = matchMedia('(min-height: 640px)');
    const cards = $$('[data-card]', stack);
    const order = $$('[data-card], [data-ad-lane]', stack);   // cards and ads as the page has them
    const ads = order.filter((c) => c.hasAttribute('data-ad-lane'));
    const adHeight = (l) => { const s = l.querySelector('[data-ads-slot]'); return s ? s.getBoundingClientRect().height : 0; };
    const GAP = 24;
    let io = null, lanes = [], lastH = 0, lastAds = '', timer = 0;
    const flat = () => {
      if (io) { io.disconnect(); io = null; }
      cards.forEach((c) => { c.hidden = false; c.classList.remove('is-in'); c.removeAttribute('data-reveal'); c.style.transitionDelay = ''; });
      let next = null;   // from the last to the first, so every card lands in front of the one after it and no ad has to move
      for (let i = order.length - 1; i >= 0; i--) { if (!ads.includes(order[i])) stack.insertBefore(order[i], next); next = order[i]; }
      ads.forEach((l) => { l.className = 'rad'; l.removeAttribute('style'); l.firstElementChild.className = 'rad__stick'; l.firstElementChild.removeAttribute('style'); });
      lanes.forEach((l) => l.remove());
      lanes = [];
      stack.classList.remove('is-laned');
    };
    const lay = () => {
      flat();
      lastAds = ads.map(adHeight).join();
      if (!wide.matches) return;
      const box = main.getBoundingClientRect();
      const H = box.height;
      lastH = H;
      // all the reads first
      const info = order.map((c) => {
        const a = c.dataset.anchor && doc.getElementById(c.dataset.anchor);
        const ad = ads.includes(c);
        return { c, ad, h: ad ? adHeight(c) : c.getBoundingClientRect().height, y: a ? Math.max(0, a.getBoundingClientRect().top - box.top - 12) : 0 };
      }).filter((it) => !it.ad || it.h > 0);
      // two neighbouring pinned cards share a lane when they fit on screen together, so the column is fuller and the lanes more even
      const avail = innerHeight - (HH + 88) - GAP;
      const room = innerHeight - (HH + 16) - GAP;
      const units = [];
      for (const it of info) {
        const last = units[units.length - 1];
        const pinned = it.ad || it.c.dataset.pin === '1';
        if (last && pinned && last.pin && !it.ad && !last.ad && last.cards.length < 2 && tall.matches && it.y - last.y < innerHeight * 1.2 && last.h + GAP + it.h <= avail) { last.cards.push(it); last.h += GAP + it.h; }
        else units.push({ cards: [it], y: it.y, h: it.h, pin: pinned, ad: it.ad });
      }
      // an ad on the page is always shown: the cards leave it its room
      const adRoom = (i) => units.slice(i + 1).reduce((t, u) => t + (u.ad ? u.h + GAP : 0), 0);
      const placed = [];
      let end = 0;
      for (const [i, u] of units.entries()) {
        const left = H - u.h - adRoom(i);
        const t = u.ad ? Math.max(end, Math.min(u.y, left)) : Math.max(u.y, end);
        if (!u.ad && t > left) { u.cards.forEach((it) => { it.c.hidden = true; }); continue; }
        placed.push({ ...u, t });
        end = t + u.h + GAP;
      }
      // then the writes
      stack.classList.add('is-laned');
      let before = null;
      for (let i = placed.length - 1; i >= 0; i--) {
        const u = placed[i];
        const nextT = placed[i + 1] ? placed[i + 1].t : H;
        const lane = u.ad ? u.cards[0].c : doc.createElement('div');
        lane.className = `${u.ad ? 'rad ' : ''}rlane${i === placed.length - 1 ? ' is-last' : ''}`;
        lane.style.height = `${Math.max(nextT - (i === 0 ? 0 : u.t), u.h)}px`;
        if (i === 0 && u.t > 0) lane.style.paddingTop = `${u.t}px`;
        const holder = u.ad ? lane.firstElementChild : doc.createElement('div');
        const stays = !u.ad || !!lane.querySelector('[data-ads-slot="sideEnd"]'); // of the ads only the last spot stays in view
        const pinned = stays && u.pin && tall.matches && u.h <= room && nextT - u.t > u.h + 2 * GAP;
        holder.className = pinned ? 'rstick is-pinned' : 'rstick';
        if (pinned && u.h > avail) holder.style.top = `${innerHeight - u.h - GAP}px`;
        if (!u.ad) {
          u.cards.forEach((it) => holder.append(it.c));
          lane.append(holder);
          stack.insertBefore(lane, before);
          lanes.unshift(lane);
        }
        before = lane;
      }
      // reveal: cards fade in as their lane comes into view (those already in view just show)
      const show = (lane) => lane.querySelectorAll('.rcard').forEach((c, k) => { c.style.transitionDelay = `${k * 0.12}s`; c.classList.add('is-in'); });
      if ('IntersectionObserver' in window) {
        io = new IntersectionObserver((es) => es.forEach((e) => {
          if (e.isIntersecting) { show(e.target); io.unobserve(e.target); }
        }), { rootMargin: '0px 0px -8% 0px' });
        lanes.forEach((l) => {
          const r = l.getBoundingClientRect();
          if (r.top < innerHeight * 0.92 && r.bottom > 0) l.querySelectorAll('.rcard').forEach((c) => c.classList.add('is-in'));
          else { l.querySelectorAll('.rcard').forEach((c) => c.setAttribute('data-reveal', '')); io.observe(l); }
        });
      }
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(lay, 160); };
    lay();
    wide.addEventListener('change', lay);
    tall.addEventListener('change', lay);
    addEventListener('resize', later, { passive: true });
    addEventListener('load', later);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(later);
    // images and opened questions change the height of the article
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (wide.matches && Math.abs(main.getBoundingClientRect().height - lastH) > 2) later(); }).observe(main);
    // an ad that appears or gives up its place (src/js/ads.js)
    if (ads.length && 'ResizeObserver' in window) {
      const seen = new ResizeObserver(() => { if (wide.matches && ads.map(adHeight).join() !== lastAds) later(); });
      $$('[data-ads-slot]', stack).forEach((s) => seen.observe(s));
    }
  }

  /* ---------- listen to this article ---------- */
  const player = $('[data-listen-player]');
  const buttons = $$('[data-listen], [data-listen-proxy]');
  const text = body;   // the article and its questions
  if (!player || !text || !buttons.length || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  const synth = window.speechSynthesis;
  const q = (s) => $(s, player);
  const fill = q('[data-lp-fill]'), track = q('[data-lp-track]'), labelEl = q('[data-lp-label]'), subEl = q('[data-lp-sub]'), statusEl = q('[data-lp-status]');
  const toggleBtn = q('[data-lp="toggle"]'), speedBtn = q('[data-lp="speed"]');
  const mainBtn = $('[data-listen]');

  const RATES = [0.85, 1, 1.15, 1.3, 1.5, 1.75];
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* storage may be blocked */ } return null; };
  let rate = parseFloat(store('wu-listen-rate')) || 1;
  if (!RATES.includes(rate)) rate = 1;

  /* the best English voice the device has */
  let voice = null;
  const score = (v) => {
    const n = v.name || '';
    let s = 0;
    if (/natural|neural/i.test(n)) s += 60;
    if (/premium|enhanced|siri/i.test(n)) s += 45;
    if (/online/i.test(n)) s += 15;
    if (/google/i.test(n)) s += 30;
    if (/espeak|festival|mbrola|flite/i.test(n)) s -= 60;
    if (v.localService) s += 6;
    if (v.default) s += 3;
    const l = (v.lang || '').replace('_', '-');
    if (/^en-GB/i.test(l)) s += 12; else if (/^en-US/i.test(l)) s += 10; else if (/^en-(ZA|AU|IN|IE)/i.test(l)) s += 7; else if (/^en/i.test(l)) s += 4; else s -= 30;
    return s;
  };
  const pickVoice = () => {
    const all = synth.getVoices();
    if (all.length) voice = all.slice().sort((a, b) => score(b) - score(a))[0];
  };
  pickVoice();
  if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', pickVoice);

  /* what to read: the title, then every heading, paragraph, list item and question, in order */
  let S = null;           // sentences: { t: text, b: block index }
  let B = null;           // blocks: { el, section }
  let wordsTotal = 0;
  let SPLIT = null, SPLIT2 = null;
  try { SPLIT = new RegExp('(?<=[.!?…]["”’)]*)\\s+(?=[A-Z0-9"“‘(])'); SPLIT2 = new RegExp('(?<=[,;:—–])\\s+'); } catch (e) { SPLIT = /(?<=\.)\s+/; SPLIT2 = /\s+/; }
  const spoken = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('sup, script, style, .sr-only').forEach((n) => n.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  const ownLi = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('ul, ol, sup').forEach((n) => n.remove());
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  const pieces = (t) => {
    const out = [];
    for (const s of t.split(SPLIT)) {
      if (s.length <= 230) { out.push(s); continue; }
      let cur = '';
      for (const part of s.split(SPLIT2)) {
        if (cur && (cur + ' ' + part).length > 200) { out.push(cur); cur = part; } else cur = cur ? `${cur} ${part}` : part;
      }
      if (cur) out.push(cur);
    }
    return out.filter((x) => /[\p{L}\p{N}]/u.test(x));
  };
  const build = () => {
    B = []; S = []; wordsTotal = 0;
    const title = doc.querySelector('h1');
    if (title) B.push({ el: null, section: '', t: title.textContent.replace(/\s+/g, ' ').trim() });
    let section = '';
    for (const el of $$('h2, h3, p, li, summary', text)) {
      if (el.closest('.table-wrap, figure, nav')) continue;
      if (el.tagName === 'P' && el.closest('li')) continue;
      const t = el.tagName === 'LI' ? ownLi(el) : spoken(el);
      if (t.length < 2) continue;
      if (el.tagName === 'H2') section = t;
      B.push({ el, section, t: el.tagName === 'H2' || el.tagName === 'H3' ? `${t}.` : t });
    }
    B.forEach((blk, bi) => { blk.start = S.length; for (const t of pieces(blk.t)) S.push({ t, b: bi }); wordsTotal += blk.t.split(' ').length; });
  };
  const approxMin = () => Math.max(1, Math.round(wordsTotal / (160 * rate)));

  /* state */
  let state = 'idle';     // idle | playing | paused
  let idx = 0;            // sentence being spoken
  let queued = 0;         // next sentence to hand to the engine
  let gen = 0;            // bumps on every restart so late callbacks from an old queue are ignored
  let stamp = 0;          // last sign of life from the engine
  let startedAt = 0, heard = false;
  const keep = [];        // utterances must stay referenced or some engines drop them
  let lastScrollGesture = 0;
  ['wheel', 'touchmove'].forEach((ev) => addEventListener(ev, () => { lastScrollGesture = Date.now(); }, { passive: true }));

  const say = (msg) => { statusEl.textContent = ''; setTimeout(() => { statusEl.textContent = msg; }, 30); };
  const paint = () => {
    const playing = state === 'playing';
    player.dataset.state = state;
    mainBtn && (mainBtn.dataset.state = state === 'idle' ? 'idle' : playing ? 'playing' : 'paused');
    const lbl = mainBtn && $('[data-listen-label]', mainBtn);
    if (lbl) lbl.textContent = state === 'idle' ? 'Listen' : playing ? 'Pause' : 'Resume';
    const t = mainBtn && $('[data-listen-time]', mainBtn);
    if (t) t.textContent = S ? `${approxMin()} min` : '';
    const px = $('[data-listen-proxy]');
    if (px) { px.dataset.state = state; px.setAttribute('aria-label', state === 'idle' ? 'Listen to this article' : playing ? 'Pause listening' : 'Resume listening'); }
    toggleBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    labelEl.textContent = playing ? 'Listening' : 'Paused';
  };
  let curEl = null;
  const mark = () => {
    if (!S || !S[idx]) return;
    const blk = B[S[idx].b];
    subEl.textContent = blk.section || (doc.querySelector('h1') || {}).textContent || '';
    const pct = Math.round((idx / S.length) * 100);
    fill.style.transform = `scaleX(${idx / S.length})`;
    track.setAttribute('aria-valuenow', pct);
    if (curEl !== blk.el) {
      if (curEl) curEl.classList.remove('is-reading');
      curEl = blk.el;
      if (curEl) {
        curEl.classList.add('is-reading');
        const d = curEl.closest('details');
        const r = curEl.getBoundingClientRect();
        const top = headerH() + 90, bottom = innerHeight - 150;
        if (!d && Date.now() - lastScrollGesture > 4000 && (r.top < top || r.bottom > bottom)) curEl.scrollIntoView({ block: 'center', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }
    }
  };
  const unmark = () => { if (curEl) curEl.classList.remove('is-reading'); curEl = null; };

  const fail = (msg) => { stop(true); say(msg); mainBtn && mainBtn.setAttribute('title', msg); };
  const pump = (my) => {
    while (my === gen && state === 'playing' && queued < S.length && queued - idx < 3) {
      const i = queued++;
      const u = new SpeechSynthesisUtterance(S[i].t);
      if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = doc.documentElement.lang || 'en';
      u.rate = rate;
      u.onstart = () => { if (my !== gen) return; heard = true; stamp = Date.now(); idx = i; mark(); pump(my); };
      u.onend = () => { if (my !== gen) return; stamp = Date.now(); if (i >= S.length - 1) finish(); else { idx = Math.max(idx, i + 1); pump(my); } };
      u.onerror = (e) => { if (my !== gen || e.error === 'canceled' || e.error === 'interrupted') return; if (e.error === 'not-allowed' || e.error === 'synthesis-unavailable' || e.error === 'language-unavailable' || e.error === 'voice-unavailable') fail('This device has no voice that can read the article aloud.'); };
      keep.push(u); if (keep.length > 12) keep.shift();
      synth.speak(u);
    }
  };
  const run = (from) => {
    if (!S) build();
    gen++;
    synth.cancel();
    idx = clamp(from, 0, S.length - 1);
    queued = idx;
    state = 'playing';
    heard = false; startedAt = stamp = Date.now();
    root.classList.add('has-player');
    player.hidden = false;
    paint(); mark(); say('Listening to the article');
    // a short pause lets cancel() finish; some engines drop speak() calls made in the same tick
    const my = gen;
    setTimeout(() => pump(my), 60);
  };
  const pause = () => { if (state !== 'playing') return; gen++; synth.cancel(); state = 'paused'; paint(); say('Paused'); };
  const resume = () => run(idx);
  function stop(silent) {
    gen++; synth.cancel(); state = 'idle'; unmark();
    // closing the player from inside it would leave focus on a hidden button, so hand it back to Listen
    const hadFocus = player.contains(doc.activeElement);
    player.hidden = true; root.classList.remove('has-player');
    if (hadFocus && mainBtn) mainBtn.focus();
    if (!silent) say('Stopped');
    paint();
  }
  function finish() { gen++; state = 'idle'; unmark(); fill.style.transform = 'scaleX(1)'; setTimeout(() => stop(true), 900); say('Finished reading'); }

  const jump = (dir) => {
    if (!S) return;
    const b = S[idx].b;
    let to = dir > 0 ? Math.min(B.length - 1, b + 1) : (idx - B[b].start > 1 ? b : Math.max(0, b - 1));
    run(B[to].start);
  };
  const setRate = (r) => {
    rate = r; store('wu-listen-rate', String(r));
    speedBtn.textContent = `${r}×`;
    speedBtn.setAttribute('aria-label', `Reading speed: ${r} times. Press to change.`);
    if (state === 'playing') run(idx); else paint();
  };

  // watchdog: an engine that goes quiet mid-article (or never starts) is restarted at the sentence it was on
  setInterval(() => {
    if (state !== 'playing') return;
    const now = Date.now();
    if (!heard && now - startedAt > 5000) { if (!synth.getVoices().length) fail('This device has no voice that can read the article aloud.'); else run(idx); return; }
    const limit = 4500 + (S[idx] ? S[idx].t.length * 110 : 0) / rate;
    if (heard && now - stamp > limit && !synth.speaking) run(idx);
  }, 1500);

  buttons.forEach((b) => b.hidden = false);
  if (tocBox && $('[data-listen-proxy]')) tocBox.classList.add('has-listen');
  speedBtn.textContent = `${rate}×`;
  buttons.forEach((b) => b.addEventListener('click', () => { if (state === 'playing') pause(); else if (state === 'paused') resume(); else run(0); }));
  toggleBtn.addEventListener('click', () => { if (state === 'playing') pause(); else resume(); });
  player.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lp]');
    if (!b) return;
    const k = b.dataset.lp;
    if (k === 'prev') jump(-1);
    else if (k === 'next') jump(1);
    else if (k === 'close') stop();
    else if (k === 'speed') setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]);
  });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'idle' && !(details && details.open)) stop(); });
  addEventListener('pagehide', () => synth.cancel());
  // a first estimate for the button before anyone presses it
  try { build(); paint(); } catch (e) { buttons.forEach((b) => b.hidden = true); }
})();
