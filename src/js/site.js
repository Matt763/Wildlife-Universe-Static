/* Wildlife Universe: the only script on the site. No libraries, no build-time framework. */
(() => {
  'use strict';
  const doc = document;

  // Content protection (deters casual copying; it cannot stop screenshots or developer tools). Typing fields are left alone.
  const typing = (t) => t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]');
  doc.addEventListener('contextmenu', (e) => { if (!typing(e.target) && e.target.closest && e.target.closest('img, picture, video')) e.preventDefault(); });
  doc.addEventListener('dragstart', (e) => { if (!typing(e.target) && e.target.closest && e.target.closest('img, picture, a')) e.preventDefault(); });
  doc.addEventListener('selectstart', (e) => { if (!typing(e.target)) e.preventDefault(); });
  doc.addEventListener('copy', (e) => { if (!typing(e.target) && !typing(doc.activeElement)) e.preventDefault(); });
  // topic chips are buttons, not links, so crawlers do not follow thousands of search URLs that robots.txt blocks
  doc.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-q]'); if (b) location.href = '/search/?q=' + encodeURIComponent(b.dataset.q); });
  const root = doc.documentElement;
  const $ = (s, c = doc) => c.querySelector(s);
  const $$ = (s, c = doc) => [...c.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Save-Data or a 2G link (flag set in the head, before first paint): no autoplay, no speculative prerender, lighter effects (CSS .lite)
  const lite = root.classList.contains('lite');
  const conn = navigator.connection || {};

  /* ---------- page views, and "on the site now": a reader is reported only after a person has done something on the page ---------- */
  (() => {
    const api = doc.currentScript && doc.currentScript.dataset.here;
    let off = false;
    try {
      // #stats-off leaves this browser out (the team's own visits); #stats-on counts it again
      if (location.hash === '#stats-off') localStorage.setItem('wu-uncounted', '1');
      if (location.hash === '#stats-on') localStorage.removeItem('wu-uncounted');
      off = localStorage.getItem('wu-uncounted') === '1';
    } catch (e) {}
    const ua = navigator.userAgent;
    if (!api || off || navigator.webdriver || (/bot\b|crawl|spider|headless|\+https?:/i.test(ua) && !/cubot/i.test(ua))) return;
    const say = (to) => { try { navigator.sendBeacon(api + to, JSON.stringify({ p: location.pathname })); } catch (e) {} };
    // one page view, once the page is really on screen (a page the browser only prepares ahead stays hidden until it is opened)
    let shown = false;
    const view = () => { if (!shown && doc.visibilityState === 'visible') { shown = true; say('/v1/view'); } };
    view();
    doc.addEventListener('visibilitychange', view);
    const opened = Date.now();
    let used = 0, sent = 0, times = 0;
    const report = () => {
      const t = Date.now();
      if (!used || times > 7 || doc.visibilityState !== 'visible' || t - opened < 5000 || used < sent || (times && t - sent < 240000)) return;
      sent = t;
      times++;
      say('/v1/here');
    };
    const touched = (e) => { if (e.isTrusted !== false) { used = Date.now(); report(); } };
    for (const k of ['touchstart', 'pointerdown', 'keydown', 'wheel', 'mousemove']) doc.addEventListener(k, touched, { passive: true });
    setTimeout(report, 5100);
  })();

  /* the URL wildcard is written \u002a so that no tool can mistake slash-star inside a string for a comment */
  /* ---------- speculative prerender on hover/tap; skipped on lite connections, gentler on 3G ---------- */
  if (!lite && window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    const rules = doc.createElement('script');
    rules.type = 'speculationrules';
    rules.textContent = JSON.stringify({ prerender: [{ where: { and: [{ href_matches: '/\u002a' }, { not: { href_matches: ['/search/\u002a', '/assets/\u002a', '/rss.xml', '/sw.js'] } }] }, eagerness: conn.effectiveType === '3g' ? 'conservative' : 'moderate' }] });
    doc.head.append(rules);
  }

  /* ---------- service worker: repeat visits come from the device, bad networks fall back to the last copy ---------- */
  if ('serviceWorker' in navigator) {
    addEventListener('load', () => (window.requestIdleCallback || setTimeout)(() => navigator.serviceWorker.register('/sw.js').catch(() => {})));
  }

  /* ---------- photographs that are still on their way get a quiet skeleton (CSS: .is-loading), then fade in ----------
     Hero images are skipped (they are the LCP element); the plant photo card is the one hero piece that is not. */
  const watchImages = (scope = doc) => {
    $$('img', scope).forEach((img) => {
      if (img.complete || img.dataset.skel) return;
      if (img.closest('.site-header, .site-footer, dialog') || (img.closest('.slide') && !img.closest('.glass__photo'))) return;
      img.dataset.skel = '1';
      const lazy = img.loading === 'lazy';
      img.classList.add('is-loading');
      const done = (ok) => { img.classList.remove('is-loading'); if (ok && lazy) img.classList.add('is-in'); };
      img.addEventListener('load', () => done(true), { once: true });
      img.addEventListener('error', () => done(false), { once: true });
    });
  };
  watchImages();

  /* ---------- theme: system -> light -> dark ---------- */
  const themeBtn = $('[data-theme-toggle]');
  if (themeBtn) {
    const MODES = ['light', 'dark'];
    const LABEL = { light: 'light', dark: 'dark' };
    let mode = 'light';
    try { mode = localStorage.getItem('wu-theme') || 'light'; } catch (e) {}
    if (!MODES.includes(mode)) mode = 'light';
    const paint = () => {
      themeBtn.dataset.mode = mode;
      themeBtn.setAttribute('aria-label', `Colour theme: ${LABEL[mode]}. Press to change.`);
      root.dataset.theme = mode;
    };
    paint();
    themeBtn.addEventListener('click', () => {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      try { localStorage.setItem('wu-theme', mode); } catch (e) {}
      paint();
    });
  }

  /* ---------- the lamp on the glass of site and legal pages (src/styles/05f-page-glass.css; article pages have theirs in reader.js) ---------- */
  const pglass = document.querySelector('[data-pglass]');
  if (pglass && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const lamps = [...pglass.querySelectorAll('.page .prose, .panel, .onpage')].map((panel) => { const l = document.createElement('i'); l.className = 'gl-light'; l.setAttribute('aria-hidden', 'true'); panel.append(l); return l; });   // appended: these pages style their first child
    let lx = 0, ly = 0, lf = 0;
    const lampMove = () => {
      lf = 0;
      const boxes = lamps.map((l) => l.getBoundingClientRect());
      lamps.forEach((l, i) => {
        const r = boxes[i], near = r.width > 0 && lx > r.left - 260 && lx < r.right + 260 && ly > r.top - 260 && ly < r.bottom + 260;
        l.classList.toggle('is-near', near);
        if (near) { l.style.setProperty('--lx', `${lx - r.left}px`); l.style.setProperty('--ly', `${ly - r.top}px`); }
      });
    };
    addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; lx = e.clientX; ly = e.clientY; pglass.classList.add('is-lit'); if (!lf) lf = requestAnimationFrame(lampMove); }, { passive: true });
    addEventListener('scroll', () => { if (pglass.classList.contains('is-lit') && !lf) lf = requestAnimationFrame(lampMove); }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => pglass.classList.remove('is-lit'));
  }

  /* ---------- header turns solid after the first scroll ---------- */
  const header = $('[data-header]');
  const toTop = $('[data-to-top]');
  const footer = $('.site-footer');
  const progress = $('[data-progress]');
  const article = $('.article');
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const y = scrollY;
    if (header) header.classList.toggle('is-solid', y > 24);
    if (toTop) toTop.classList.toggle('is-on', y > 900 && !(footer && footer.getBoundingClientRect().top < innerHeight - 72));
    if (progress && article) {
      const r = article.getBoundingClientRect();
      const total = r.height - innerHeight * 0.6;
      progress.style.transform = `scaleX(${Math.min(1, Math.max(0, -r.top / Math.max(total, 1)))})`;
    }
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  if (toTop) toTop.addEventListener('click', () => scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' }));

  /* ---------- side rail and pill menu: one liquid highlight per pill ----------
     A drop sits on the item for the page being read and flows to whichever item the pointer, a finger or the keyboard is on.
     Its two ends are separate springs: the leading end is stiff, the trailing end soft, so the drop stretches as it travels and
     settles with a small wobble, and it narrows a little while stretched, as a drop of water would. Movement can be interrupted
     at any point. Reduced motion: the drop jumps, with no travel. Without this script each pill shows a plain circle (CSS). */
  const fluidPill = (pill) => {
    const items = $$('a.pill__item', pill);
    if (!items.length) return null;
    const blob = doc.createElement('li');
    blob.className = 'pill__blob';
    blob.setAttribute('aria-hidden', 'true');
    pill.prepend(blob);
    pill.classList.add('is-fluid');
    const home = items.find((a) => a.hasAttribute('aria-current')) || null;
    let target = home, top = 0, bot = 0, vTop = 0, vBot = 0, x = 0, shown = 0, vShown = 0, raf = 0, last = 0, placed = false;
    // layout position inside the pill, summed up the offsetParent chain: the entrance animations put transforms on the list
    // items, which makes each item its link's offsetParent (and its own offsetTop 0), and getBoundingClientRect would include
    // those moving transforms. This walk gives the resting position either way.
    const at = (el) => {
      let t = 0, l = 0, e = el;
      while (e && e !== pill) { t += e.offsetTop; l += e.offsetLeft; e = e.offsetParent; }
      return { t, l };
    };
    const goal = () => { if (!target) return null; const o = at(target); return { t: o.t, b: o.t + target.offsetHeight, x: o.l }; };
    const size = () => (target ? Math.min(target.offsetHeight, target.offsetWidth) : 0);
    const paint = () => {
      const h = Math.max(bot - top, 1), d = size() || h;
      const sx = Math.max(0.74, Math.min(1, Math.sqrt(d / h)));
      const sc = 0.5 + 0.5 * Math.max(0, Math.min(1.08, shown)); // grows in from half size when it first appears
      blob.style.transform = `translate3d(${x}px, ${top}px, 0) scale(${(sx * sc).toFixed(3)}, ${sc.toFixed(3)})`;
      blob.style.height = `${h}px`;
      blob.style.width = `${d}px`;
      blob.style.opacity = Math.max(0, Math.min(1, shown)).toFixed(3);
    };
    const step = (now) => {
      const dt = Math.min(0.032, (now - (last || now)) / 1000 || 0.016);
      last = now;
      const g = goal();
      if (g) {
        const down = g.t > top + 0.5;
        const kLead = 340, cLead = 29, kTrail = 135, cTrail = 18.5; // damping ratio about 0.8: one soft overshoot
        const [kT, cT] = down ? [kTrail, cTrail] : [kLead, cLead];
        const [kB, cB] = down ? [kLead, cLead] : [kTrail, cTrail];
        vTop += (kT * (g.t - top) - cT * vTop) * dt; top += vTop * dt;
        vBot += (kB * (g.b - bot) - cB * vBot) * dt; bot += vBot * dt;
        x = g.x;
      }
      const want = target ? 1 : 0;
      vShown += (260 * (want - shown) - 30 * vShown) * dt; shown += vShown * dt;
      paint();
      const g2 = goal();
      const still = Math.abs(vTop) + Math.abs(vBot) + Math.abs(vShown) < 0.6 && (!g2 || Math.abs(g2.t - top) + Math.abs(g2.b - bot) < 0.4) && Math.abs(want - shown) < 0.01;
      if (still) { if (g2) { top = g2.t; bot = g2.b; } shown = want; paint(); raf = 0; last = 0; return; }
      raf = requestAnimationFrame(step);
    };
    const snap = () => {
      const g = goal();
      if (g) { top = g.t; bot = g.b; x = g.x; }
      vTop = vBot = vShown = 0; shown = target ? 1 : 0; placed = true; paint();
    };
    const go = (a) => {
      items.forEach((i) => i.classList.toggle('is-under', i === a));
      if (a === target && raf) return;
      const from = target;
      target = a;
      if (!placed || !pill.offsetHeight) { snap(); return; }
      if (!from && a) { const g = goal(); top = g.t; bot = g.b; x = g.x; vTop = vBot = 0; } // appears where it is wanted, then grows in
      if (reduceMotion.matches) { snap(); return; }
      if (!raf) raf = requestAnimationFrame(step);
    };
    items.forEach((a) => {
      a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') go(a); });
      a.addEventListener('pointerdown', () => go(a));
      a.addEventListener('focus', () => { if (a.matches(':focus-visible')) go(a); });
    });
    pill.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pill.contains(doc.activeElement)) go(home); });
    pill.addEventListener('focusout', (e) => { if (!pill.contains(e.relatedTarget)) go(home); });
    if ('ResizeObserver' in window) new ResizeObserver(() => { if (pill.offsetHeight) { if (raf) return; snap(); } }).observe(pill);
    go(home);
    return { reset: () => { target = home; items.forEach((i) => i.classList.toggle('is-under', i === home)); snap(); } };
  };
  $$('.rail-nav .pill').forEach(fluidPill);

  /* ---------- the ☰ menu: a modal dialog holding the dark pill ---------- */
  const menu = $('#menu');
  if (menu && typeof menu.showModal === 'function') {
    const menuPill = fluidPill($('.pill', menu));
    $$('[data-menu]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      menu.showModal();
      if (menuPill) menuPill.reset();
    }));
    $$('[data-menu-close]').forEach((b) => b.addEventListener('click', () => menu.close()));
    menu.addEventListener('click', (e) => { if (e.target === menu || e.target.classList.contains('menu__inner')) menu.close(); });
  }

  /* ---------- video: every YouTube film plays here, on this site, in Plyr (/vendor/plyr/, Plyr 3.8.5, the same files as the owner's
     other site). Plyr's files load on the first press on play, or a moment before when a pointer or keyboard focus reaches a play
     button; YouTube is contacted only then, at its no-cookie address. The TikTok shorts are files on this site, played in Plyr too. */
  let plyrLoad = null;
  const loadPlyr = () => {
    if (plyrLoad) return plyrLoad;
    plyrLoad = new Promise((resolve, reject) => {
      const v = '?v=3.8.5', css = doc.createElement('link'), js = doc.createElement('script');
      const cssDone = new Promise((ok) => { css.onload = css.onerror = ok; });
      css.rel = 'stylesheet'; css.href = '/vendor/plyr/plyr.css' + v;
      js.src = '/vendor/plyr/plyr.min.js' + v; js.async = true;
      js.onload = () => { if (window.Plyr) cssDone.then(() => resolve(window.Plyr)); else { plyrLoad = null; reject(new Error('Plyr missing')); } };
      js.onerror = () => { plyrLoad = null; reject(new Error('Plyr did not load')); };
      doc.head.append(css, js);
    });
    return plyrLoad;
  };
  const warmPlyr = (e) => { if (e.target.closest && e.target.closest('a[data-video]:not([data-video^="tiktok:"]), [data-dflow-play]')) loadPlyr().catch(() => {}); };
  ['pointerover', 'focusin', 'touchstart'].forEach((ev) => doc.addEventListener(ev, warmPlyr, { passive: true }));
  // The plain YouTube player, for the rare case Plyr's own files cannot load: the film still plays here.
  const ytFrame = (id, title) => {
    const f = doc.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&modestbranding=1`;
    f.title = title;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    return f;
  };
  // The loading look of the owner's other site (my-site): the film's picture stays, a little dimmed; the play disc folds its triangle
  // away, shrinks to a dot and soft waves spread out from it until the first moving frame, when the dot flares and everything fades.
  // It goes up the moment play is pressed, before Plyr's own files have arrived, so there is never an empty black box.
  const startLoader = (box, poster) => {
    const el = doc.createElement('div');
    el.className = 'vload';
    el.setAttribute('aria-hidden', 'true');
    if (poster) {
      const img = doc.createElement('img');
      img.className = 'vload__still'; img.alt = ''; img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      img.addEventListener('load', () => img.classList.add('is-in'), { once: true });
      img.src = poster;
      if (img.complete && img.naturalWidth) img.classList.add('is-in'); // the card's picture is already here: no fade
      el.append(img);
    }
    const waves = doc.createElement('span');
    waves.className = 'vload__waves';
    waves.innerHTML = '<i></i><i></i><i></i><b></b>'; // fixed markup, no text from anywhere
    el.append(waves);
    box.classList.add('is-starting');
    box.append(el);
    let over = false;
    return {
      el,
      done: () => {
        if (over) return; over = true;
        box.classList.remove('is-starting');
        el.classList.add('is-done');
        setTimeout(() => el.remove(), reduceMotion.matches ? 0 : 600);
      },
    };
  };
  // One YouTube film in Plyr, filling box. say(state) hears 'ready', 'playing' and 'failed'. Resolves to { player, stop }.
  const playYouTube = (box, id, title, say = () => {}, poster = `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`) => {
    const ld = startLoader(box, poster);
    return loadPlyr().then((Plyr) => playIn(Plyr, box, id, title, say, ld), (err) => { ld.done(); throw err; });
  };
  const playIn = (Plyr, box, id, title, say, ld) => {
    const holder = doc.createElement('div');
    holder.className = 'plyr__video-embed';
    holder.setAttribute('data-plyr-provider', 'youtube');
    holder.setAttribute('data-plyr-embed-id', id);
    box.replaceChildren(holder, ld.el);
    const player = new Plyr(holder, {
      iconUrl: '/vendor/plyr/plyr.svg', blankVideo: '', title, ratio: '16:9',
      controls: ['play-large', 'play', 'progress', 'current-time', 'duration', 'mute', 'volume', 'settings', 'fullscreen'],
      settings: ['speed'], // YouTube cannot be driven for Plyr's captions or quality rows (the owner's other site found both broken)
      speed: { selected: 1, options: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] },
      keyboard: { focused: true, global: false },
      tooltips: { controls: true, seek: true },
      fullscreen: { enabled: true, fallback: true, iosNative: true },
      storage: { enabled: false }, // the privacy page promises one stored value (the theme); Plyr would add volume and speed
      resetOnEnd: true,
      youtube: { noCookie: true, rel: 0, showinfo: 0, iv_load_policy: 3, modestbranding: 1 },
      // Plyr asks noembed.com for the title and shape once YouTube is ready, and throws when that fails; this same-site file says 16:9
      urls: { youtube: { sdk: 'https://www.youtube.com/iframe_api', api: '/vendor/plyr/youtube-oembed.json?v={0}' } },
    });
    let ready = false;
    const keepTitle = () => { const f = $('iframe', box); if (f && f.getAttribute('title') !== title) f.setAttribute('title', title); };
    const mo = window.MutationObserver ? new MutationObserver(keepTitle) : null;
    if (mo) mo.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
    // YouTube can refuse a film, or its player may never arrive on a blocked or very poor connection: say so, never leave a dead box
    const note = () => {
      if (ready || $('.video-note', box)) return;
      const p = doc.createElement('p');
      p.className = 'video-note';
      p.setAttribute('role', 'status');
      const a = doc.createElement('a');
      a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
      a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Watch it on YouTube';
      p.append('This film could not be played here. ', a);
      box.append(p);
      ld.done();
      say('failed');
    };
    const late = setTimeout(note, 20000);
    let lift = 0;
    player.on('error', note);
    player.once('ready', () => {
      ready = true; clearTimeout(late); keepTitle(); say('ready');
      const n = $('.video-note', box); if (n) n.remove();
      try { const r = player.play(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* the big play button stays */ }
      lift = setTimeout(ld.done, 2500); // the browser refused autoplay: lift the waves so the big play button can be pressed
    });
    player.on('playing', () => { clearTimeout(lift); ld.done(); say('playing'); });
    return {
      player,
      stop: () => { clearTimeout(late); clearTimeout(lift); if (mo) mo.disconnect(); try { player.destroy(); } catch (err) { /* already gone */ } box.classList.remove('is-starting'); box.replaceChildren(); },
    };
  };

  // One short film from this site's own files, in Plyr, upright. At the end it offers Follow on TikTok and Watch again.
  // say(state) hears 'ready', 'playing' and 'failed'. Resolves to { player, stop }.
  const playFile = (box, src, title, still, post, follow, say = () => {}) => {
    const ld = startLoader(box, still);
    return loadPlyr().then((Plyr) => {
      const v = doc.createElement('video');
      v.setAttribute('playsinline', '');
      v.preload = 'auto';
      if (still) v.poster = still;
      v.src = src;
      box.replaceChildren(v, ld.el);
      const player = new Plyr(v, {
        iconUrl: '/vendor/plyr/plyr.svg', blankVideo: '', title, ratio: '9:16',
        controls: ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'settings', 'pip', 'fullscreen'], // pip: pop the video out; it keeps playing outside the browser window
        settings: ['speed'], speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 2] },
        keyboard: { focused: true, global: false }, tooltips: { controls: true, seek: true },
        fullscreen: { enabled: true, fallback: true, iosNative: true }, storage: { enabled: false },
      });
      let lift = 0, end = null;
      // Native picture-in-picture (own files only: a page cannot pop a YouTube film out, and YouTube's rules forbid trying). Chrome and Edge on
      // the desktop open it by themselves when the tab is hidden while the video plays, if the media session offers that action; the pop-out
      // button in the control bar is the dependable way everywhere else. The lock-screen card gets the title and the still.
      const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
      const armPip = () => {
        if (!ms) return;
        try { ms.metadata = new MediaMetadata({ title, artist: 'Wildlife Universe', artwork: still ? [{ src: new URL(still, location.href).href }] : [] }); } catch (err) { /* no card */ }
        try { ms.setActionHandler('enterpictureinpicture', () => (v.paused || doc.pictureInPictureElement ? undefined : v.requestPictureInPicture())); } catch (err) { /* this browser has no such action */ }
      };
      const disarmPip = () => { if (ms) try { ms.setActionHandler('enterpictureinpicture', null); } catch (err) { /* no such action */ } };
      v.addEventListener('play', armPip); v.addEventListener('pause', disarmPip); v.addEventListener('ended', disarmPip);
      doc.addEventListener('visibilitychange', () => { if (doc.hidden && !v.paused && !doc.pictureInPictureElement && doc.pictureInPictureEnabled && v.isConnected) v.requestPictureInPicture().catch(() => { /* the browser wants a click: the pop-out button is the way */ }); });
      const note = () => {
        if ($('.video-note', box)) return;
        const p = doc.createElement('p');
        p.className = 'video-note';
        p.setAttribute('role', 'status');
        p.append('This video could not be played here. ');
        if (post) { const a = doc.createElement('a'); a.href = post; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Watch it on TikTok'; p.append(a); }
        box.append(p);
        ld.done();
        say('failed');
      };
      const hideEnd = () => { if (end) { end.remove(); end = null; } };
      const showEnd = () => {
        if (end || !follow) return;
        const hadFocus = box.contains(doc.activeElement);
        end = doc.createElement('div');
        end.className = 'short-end';
        end.setAttribute('role', 'group');
        end.setAttribute('aria-label', 'Video ended');
        const p = doc.createElement('p');
        const who = follow.closest('.player__follow') && $('.player__who b', follow.closest('.player__follow'));
        p.textContent = `${who ? who.textContent : 'Wildlife Universe'} on TikTok`;
        const f = follow.cloneNode(true);
        f.className = 'btn btn--solid';
        const label = $('span', f); if (label) label.textContent = 'Follow on TikTok';
        const again = doc.createElement('button');
        again.type = 'button'; again.className = 'btn btn--light'; again.textContent = 'Watch again';
        again.addEventListener('click', () => { hideEnd(); player.restart(); const r = player.play(); if (r && r.catch) r.catch(() => {}); });
        end.append(p, f, again);
        box.append(end);
        if (hadFocus) f.focus({ preventScroll: true });
      };
      player.on('error', note);
      player.once('ready', () => {
        say('ready');
        try {
          const r = player.play();
          if (r && r.then) r.then(null, () => { clearTimeout(lift); ld.done(); }); // autoplay refused: the big play button is the way in
        } catch (err) { ld.done(); }
        lift = setTimeout(ld.done, 12000); // a very slow line: let Plyr's own buffering show instead of the waves
      });
      player.on('playing', () => { clearTimeout(lift); ld.done(); hideEnd(); say('playing'); });
      player.on('ended', showEnd);
      return {
        player,
        stop: () => {
          clearTimeout(lift); hideEnd();
          try { v.pause(); v.removeAttribute('src'); v.load(); } catch (err) { /* gone */ } // stop the download too, not only the sound
          try { player.destroy(); } catch (err) { /* already gone */ }
          box.classList.remove('is-starting'); box.replaceChildren();
        },
      };
    }, (err) => { ld.done(); throw err; });
  };
  // The browser's own player, for the rare case Plyr's files cannot load: the short still plays here.
  const fileFrame = (src, title, still) => {
    const v = doc.createElement('video');
    v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'auto';
    if (still) v.poster = still;
    v.setAttribute('aria-label', title);
    v.src = src;
    return v;
  };

  const dlg = $('#player');
  if (dlg && typeof dlg.showModal === 'function') {
    const frame = $('.player__frame', dlg), followBar = $('.player__follow', dlg), follow = followBar && $('a', followBar);
    let current = null, turn = 0;
    const stop = () => { turn++; if (current) { current.stop(); current = null; } frame.classList.remove('is-loading'); frame.replaceChildren(); };
    doc.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-video]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      stop();
      const v = a.dataset.video, my = turn;
      const title = a.dataset.videoTitle || (a.getAttribute('aria-label') || '').replace(/^Play:?\s*/, '') || 'Video';
      frame.classList.add('is-loading');
      if (followBar) followBar.hidden = !(v.startsWith('file:') || v.startsWith('tiktok:'));
      if (v.startsWith('file:')) {
        const src = v.slice(5);
        dlg.classList.add('player--tall');
        playFile(frame, src, title, a.dataset.still, a.dataset.tiktok, follow, () => { if (my === turn) frame.classList.remove('is-loading'); })
          .then((h) => { if (my === turn) current = h; else h.stop(); })
          .catch(() => {
            if (my !== turn) return;
            frame.replaceChildren(fileFrame(src, title, a.dataset.still));
            frame.classList.remove('is-loading');
          });
      } else if (v.startsWith('tiktok:')) {
        const f = doc.createElement('iframe');
        f.src = `https://www.tiktok.com/player/v1/${encodeURIComponent(v.slice(7))}?autoplay=1&music_info=1&description=1`;
        f.title = title;
        f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        f.allowFullscreen = true;
        f.referrerPolicy = 'strict-origin-when-cross-origin';
        f.addEventListener('load', () => frame.classList.remove('is-loading'), { once: true });
        frame.replaceChildren(f);
        dlg.classList.add('player--tall');
      } else {
        dlg.classList.remove('player--tall');
        playYouTube(frame, v, title, (s) => { if (my === turn) frame.classList.remove('is-loading'); })
          .then((h) => { if (my === turn) current = h; else h.stop(); })
          .catch(() => {
            if (my !== turn) return;
            const f = ytFrame(v, title);
            f.addEventListener('load', () => frame.classList.remove('is-loading'), { once: true });
            frame.replaceChildren(f);
          });
      }
      dlg.showModal();
    });
    dlg.addEventListener('close', stop);
    $('[data-player-close]', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }

  /* ---------- Shorts row, after Netflix's browse rows. When the shorts all fit it stays a still row. When they do not, the arrows (or a
     swipe) move it by a screenful and it loops: after the last short the first comes round again. Copies of the shorts sit before and
     after the real ones; the copies are hidden from screen readers and skipped by the Tab key (as Slick does). Once a scroll has
     settled (scrollend, or a pause in scroll events where scrollend is missing) the row jumps by whole sets of shorts, with snapping
     off for that instant; the picture is the same, so the jump cannot be seen and the row never runs out. Arrow presses made while the
     row is moving wait and are replayed when it settles (Chrome's carousel guidance). Nothing moves by itself. ---------- */
  const srow = $('[data-srow]');
  if (srow) {
    const track = $('[data-srow-track]', srow), prevB = $('[data-srow-prev]', srow), nextB = $('[data-srow-next]', srow);
    const status = $('[data-srow-status]', srow), meter = $('.srow__meter', srow), ticks = meter ? $$('i', meter) : [];
    const real = $$('.srow__item', track), n = real.length;
    const titles = real.map((li) => (($('b', li) || {}).textContent || '').trim());
    let looping = false, copies = 0, first = 0, moving = false, queued = 0, safety = 0, idle = 0, announce = false, perNow = 0, pin = -1, anchor = 0;
    const per = () => parseFloat(getComputedStyle(srow).getPropertyValue('--per')) || 2;
    // exact (sub-pixel) positions: card widths are rarely whole pixels, and whole-pixel steps would drift over many cards
    const leftOf = (el) => el.getBoundingClientRect().left;
    const step = () => (track.children.length > 1 ? leftOf(track.children[1]) - leftOf(track.children[0]) : 0);
    const pad = () => parseFloat(getComputedStyle(track).paddingLeft) || 0;
    const posOf = (k) => { const c = track.children, it = c[Math.max(0, Math.min(c.length - 1, k))]; return it ? leftOf(it) - leftOf(track) + track.scrollLeft - pad() : 0; };
    const shown = () => { const s = step(); return s ? Math.max(1, Math.min(n, Math.floor((track.clientWidth - 2 * pad() + (s - real[0].getBoundingClientRect().width)) / s + 0.02))) : 1; };
    const at = () => { const s = step(); return s ? Math.round((track.scrollLeft - posOf(0)) / s) : 0; };
    const mod = (k) => ((k % n) + n) % n;
    // an instant jump, with snapping off and the row held still for two frames (Safari can flicker otherwise)
    const jump = (left) => {
      track.style.scrollSnapType = 'none';
      track.style.overflowX = 'hidden';
      track.scrollTo({ left, behavior: 'instant' });
      track.style.scrollSnapType = '';
      requestAnimationFrame(() => requestAnimationFrame(() => { track.style.overflowX = ''; }));
    };
    const update = () => {
      const view = shown();
      ticks.forEach((t, i) => t.classList.toggle('is-on', looping && mod(i - first) < view));
      if (announce && status) {
        announce = false;
        const last = mod(first + view - 1);
        status.textContent = view > 1 ? `Showing ${titles[first]} to ${titles[last]}` : `Showing ${titles[first]}`;
      }
    };
    // keep the scroll position inside the real set; called once a scroll has settled, or at once near the far ends
    const settle = () => {
      clearTimeout(safety);
      if (!looping) { moving = false; return; }
      const s = step();
      if (!s) return;
      const k = at(), view = shown(), inView = (i) => i >= k && i < k + view;
      // a real card that has focus, or that was just handed over from a copy (below), stays put while it is on screen: a jump would
      // swap it for a copy and leave the focus off screen. There is room enough either side of it.
      if (pin >= 0 && !inView(pin)) pin = -1;
      const f = track.contains(doc.activeElement) ? doc.activeElement.closest('.srow__item') : null;
      const held = pin >= 0 || (f && !f.hasAttribute('data-clone') && inView([...track.children].indexOf(f)));
      if (!held && (k < copies || k >= copies + n)) jump(posOf(copies + mod(k - copies)));
      anchor = at();
      first = mod(anchor - copies);
      moving = false;
      update();
      if (queued) { const q = queued; queued = 0; go(q); }
    };
    const go = (dir) => {
      if (!looping) return;
      if (moving) { queued = Math.max(-2, Math.min(2, queued + dir)); return; }
      const s = step();
      if (!s) return;
      pin = -1;
      moving = true;
      announce = true;
      track.scrollTo({ left: posOf(at() + dir * shown()), behavior: reduceMotion.matches ? 'instant' : 'smooth' });
      safety = setTimeout(settle, 1200); // in case no scrollend comes (nothing to scroll, or an old browser)
    };
    const build = () => {
      $$('[data-clone]', track).forEach((c) => c.remove());
      perNow = per();
      pin = -1;
      looping = n >= 3 && n > perNow + 0.01 && !!step();
      if (looping) {
        // room for a page each way, and for a hard fling on a touch screen (a fling cannot be wrapped mid-flight without stopping it)
        copies = Math.max(2 * Math.ceil(perNow) + 2, (matchMedia('(pointer: coarse)').matches ? 6 : 3) * Math.ceil(perNow));
        const copy = (i) => {
          const c = real[mod(i)].cloneNode(true);
          c.setAttribute('data-clone', '');
          c.setAttribute('aria-hidden', 'true');
          ['role', 'aria-roledescription', 'aria-label'].forEach((a) => c.removeAttribute(a));
          $$('a, button', c).forEach((el) => { el.tabIndex = -1; });
          return c;
        };
        const before = doc.createDocumentFragment(), after = doc.createDocumentFragment();
        for (let j = 0; j < copies; j++) { before.append(copy(j - copies)); after.append(copy(j)); }
        track.prepend(before);
        track.append(after);
      }
      real.forEach((li, i) => {
        if (looping) { li.setAttribute('role', 'group'); li.setAttribute('aria-roledescription', 'slide'); li.setAttribute('aria-label', `${i + 1} of ${n}`); }
        else ['role', 'aria-roledescription', 'aria-label'].forEach((a) => li.removeAttribute(a));
      });
      if (looping) srow.setAttribute('aria-roledescription', 'carousel'); else srow.removeAttribute('aria-roledescription');
      [prevB, nextB, meter].forEach((el) => { if (el) el.hidden = !looping; });
      anchor = looping ? copies + first : 0;
      jump(posOf(anchor));
      update();
    };
    if (prevB) prevB.addEventListener('click', () => go(-1));
    if (nextB) nextB.addEventListener('click', () => go(1));
    // a copy that is clicked hands over to its real short: the row jumps so the real card sits exactly where the copy was (the same
    // picture, so nothing visibly moves), and the real card plays, so focus comes back to it, not to a copy hidden from screen readers
    track.addEventListener('click', (e) => {
      const li = e.target.closest('[data-clone]');
      if (!li || !looping || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = [...track.children].indexOf(li), r = copies + mod(t - copies), link = $('a', track.children[r]);
      if (!link) return;
      e.preventDefault();
      e.stopPropagation();
      pin = r;
      jump(track.scrollLeft + posOf(r) - posOf(t));
      anchor = at();
      link.focus({ preventScroll: true });
      link.click();
    }, true);
    if ('onscrollend' in window) track.addEventListener('scrollend', settle);
    track.addEventListener('scroll', () => {
      if (!looping) return;
      if (!('onscrollend' in window)) { clearTimeout(idle); idle = setTimeout(settle, 150); }
      // a long fling close to either end: wrap at once rather than hit the end
      const s = step(), k = s ? track.scrollLeft / s : 0;
      if (!moving && s && (k < 1 || k > track.children.length - Math.ceil(perNow) - 1)) settle();
    }, { passive: true });
    // set the row up once it has been laid out (sections far off screen are skipped by content-visibility, so their width reads 0 until
    // they come near; the resize watcher sees that moment, the intersection watcher is a second chance), then again on any width change
    let seen = false, lastW = 0;
    const ready = () => {
      if (!track.clientWidth) return;
      if (!seen) { seen = true; build(); lastW = track.clientWidth; return; }
      if (track.clientWidth === lastW) return;
      lastW = track.clientWidth;
      if (per() !== perNow) build(); else if (looping) jump(posOf(anchor));
      update();
    };
    if (window.IntersectionObserver) new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) ready(); }, { rootMargin: '400px 0px' }).observe(srow);
    else ready();
    if (window.ResizeObserver) new ResizeObserver(ready).observe(track);
  }

  /* ---------- "Originals": the documentaries cover flow, as on the old site. The centre film plays in its own card, in Plyr; arrows,
     a swipe, the arrow keys or a click on a side film bring that film to the centre, and moving on stops the one that was playing. ---------- */
  const dflow = $('[data-dflow]');
  if (dflow) {
    const items = $$('[data-dflow-item]', dflow);
    const prevB = $('[data-dflow-prev]', dflow), nextB = $('[data-dflow-next]', dflow), status = $('[data-dflow-status]', dflow);
    const titleOf = (it) => ($('h3', it) || {}).textContent || 'Film';
    const SPREAD = [0, 0.69, 1.12, 1.5]; // the old site's 550 / 900 / 1200 px for an 800 px card
    let cur = Math.min(items.length - 1, Math.max(0, Number(dflow.getAttribute('data-start')) || 0));
    let playing = null, handle = null, turn = 0, mini = null;
    // Every card ships YouTube's light 480 px still. Only the film in the centre swaps up to the 640 or 1280 px one (when YouTube has
    // it, listed in data-thumbs at build time), once its own still has loaded, so the row stays light and nothing loads early.
    const sharpen = (it) => {
      const img = $('img[data-yt]', it);
      if (!img || lite || img.dataset.sharp || !(img.complete && img.naturalWidth)) return;
      const has = (img.getAttribute('data-thumbs') || '').split(' '), need = it.offsetWidth * (window.devicePixelRatio || 1);
      const f = need > 640 && has.includes('maxres') ? 'maxresdefault' : need > 480 && has.includes('sd') ? 'sddefault' : '';
      if (!f) return;
      img.dataset.sharp = '1';
      const hi = `https://i.ytimg.com/vi/${encodeURIComponent(img.getAttribute('data-yt'))}/${f}.jpg`, pre = new Image();
      pre.onload = () => { if (pre.naturalWidth > 120) { img.removeAttribute('srcset'); img.src = hi; } }; // 120 px is YouTube's "no picture" stand-in
      pre.src = hi;
    };
    items.forEach((it) => { const img = $('img[data-yt]', it); if (img) img.addEventListener('load', () => { if (it.classList.contains('is-center')) sharpen(it); }, { once: true }); });
    const layout = () => {
      const w = items[cur].offsetWidth;
      items.forEach((it, i) => {
        const off = i - cur, abs = Math.min(Math.abs(off), 3);
        it.style.setProperty('--x', `${Math.round(Math.sign(off) * SPREAD[abs] * w)}px`);
        it.style.setProperty('--s', String(1 - abs * 0.12));
        it.style.setProperty('--o', String([1, 1, 0.85, 0][abs])); // the old site faded side films on a dark page; on this light band a fade reads as washed-out grey, so they stay solid and are dimmed (CSS)
        it.style.setProperty('--z', String(30 - abs));
        it.classList.toggle('is-center', off === 0);
        it.setAttribute('aria-hidden', off === 0 ? 'false' : 'true');
        $('[data-dflow-play]', it).tabIndex = off === 0 ? 0 : -1;
      });
      if (prevB) prevB.hidden = cur === 0;
      if (nextB) nextB.hidden = cur === items.length - 1;
      sharpen(items[cur]);
    };
    const stop = () => {
      turn++;
      exitTheater(true);
      if (mini) { mini.destroy(); mini = null; }
      if (handle) { handle.stop(); handle = null; }
      if (playing) {
        $$('.dflow__player', playing).forEach((p) => p.remove());
        playing.classList.remove('is-playing', 'is-starting');
        const l = $('[data-dflow-label]', playing); if (l) l.textContent = 'Watch now';
        playing = null;
      }
    };
    const go = (n) => {
      n = Math.max(0, Math.min(items.length - 1, n));
      if (n === cur) return;
      const before = doc.activeElement;
      stop();
      cur = n;
      layout();
      if (status) status.textContent = `${titleOf(items[cur])}, film ${cur + 1} of ${items.length}`;
      // an arrow that has just hidden itself cannot keep focus (the browser drops it to the page): hand it to the film now in the centre
      if (before && before.hidden && dflow.contains(before)) $('[data-dflow-play]', items[cur]).focus({ preventScroll: true });
    };
    /* Theater mode: YouTube's wide "theater" stage plus the "lights off" idea of dimming everything but the film. The playing film
       grows out of its card to the middle of a dark screen, as large as the window allows at 16:9. A button in Plyr's control bar,
       the T key (as on YouTube), Escape, the "Exit theater" button or a click on the dark area switch it. The player is lifted into
       the browser's top layer as a popover and never moved in the page, because a moved YouTube frame would reload and restart. */
    const canTheater = 'popover' in HTMLElement.prototype && typeof HTMLElement.prototype.showPopover === 'function';
    const ICON_ENTER = '<svg class="wu-ico-enter" aria-hidden="true" focusable="false" viewBox="0 0 18 18"><rect x="1.25" y="3.75" width="15.5" height="10.5" rx="1.75" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    const ICON_EXIT = '<svg class="wu-ico-exit" aria-hidden="true" focusable="false" viewBox="0 0 18 18"><rect x="3.75" y="5.25" width="10.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    let theater = null;
    const theaterTip = (btn, on) => { const t = $('.plyr__tooltip', btn); if (t) t.textContent = on ? 'Exit theater mode (t)' : 'Theater mode (t)'; };
    const addTheaterButton = (box) => {
      const bar = $('.plyr__controls', box);
      if (!canTheater || !bar || $('.wu-theater', bar)) return;
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'plyr__controls__item plyr__control wu-theater';
      btn.setAttribute('aria-label', 'Theater mode');
      btn.setAttribute('aria-pressed', 'false');
      btn.innerHTML = `${ICON_ENTER}${ICON_EXIT}<span class="plyr__tooltip" aria-hidden="true"></span>`; // fixed markup
      theaterTip(btn, false);
      btn.addEventListener('click', () => (theater ? exitTheater() : enterTheater()));
      bar.insertBefore(btn, $('[data-plyr="fullscreen"]', bar));
    };
    const enterTheater = () => {
      if (theater || !playing || !canTheater) return;
      const it = playing, box = $('.dflow__player', it), pl = box && $(':scope > .plyr', box), btn = box && $('.wu-theater', box);
      if (!pl || !btn) return;
      if (mini) mini.off(); // the film leaves its corner window for the stage
      const title = titleOf(it), from = pl.getBoundingClientRect();
      const bar = doc.createElement('div');
      bar.className = 'theater__bar';
      const h = doc.createElement('p');
      h.className = 'theater__title';
      h.textContent = title;
      const exit = doc.createElement('button');
      exit.type = 'button';
      exit.className = 'theater__exit';
      exit.innerHTML = '<span>Exit theater</span><kbd>Esc</kbd>'; // fixed markup
      exit.addEventListener('click', () => exitTheater());
      bar.append(h, exit);
      box.prepend(bar); // a new sibling before the player: the player itself is not moved
      // YouTube's frame takes no focus or clicks while in theater: Tab could otherwise slip into it, and from there Escape and T never reach this page
      const frame = $('iframe', pl);
      if (frame) frame.inert = true;
      box.setAttribute('popover', 'manual');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', `${title}, theater mode`);
      box.showPopover();
      doc.documentElement.classList.add('is-theater');
      btn.setAttribute('aria-pressed', 'true');
      theaterTip(btn, true);
      if (!box.contains(doc.activeElement)) btn.focus({ preventScroll: true });
      // the film grows out of its card to its place on the stage
      const to = pl.getBoundingClientRect();
      if (!reduceMotion.matches && pl.animate && to.width) {
        pl.animate([
          { transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` },
          { transformOrigin: '0 0', transform: 'none' },
        ], { duration: 460, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
      }
      // while the film plays, the bar and the pointer step back after a moment of stillness; any movement brings them back
      const wake = (e) => {
        box.classList.remove('is-idle');
        clearTimeout(t.idle);
        t.idle = setTimeout(() => { if (theater === t && !bar.contains(doc.activeElement)) box.classList.add('is-idle'); }, 2500);
        if (e && e.type === 'pointermove' && !pl.contains(e.target)) pl.dispatchEvent(new MouseEvent('mousemove')); // Plyr's controls wake too
      };
      const onClick = (e) => { if (!e.target.closest('.plyr, button')) exitTheater(); }; // the dark area, as on "lights off" pages
      // the page behind stays exactly where it was: focus moving between the controls could otherwise scroll it under the stage
      const y = window.scrollY, x = window.scrollX;
      const pin = () => { if (window.scrollY !== y || window.scrollX !== x) window.scrollTo({ left: x, top: y, behavior: 'instant' }); };
      const t = { it, box, pl, btn, bar, frame, idle: 0, wake, onClick, pin };
      window.addEventListener('scroll', pin);
      box.addEventListener('pointermove', wake);
      box.addEventListener('keydown', wake);
      box.addEventListener('click', onClick);
      theater = t;
      wake();
      if (status) status.textContent = `${title}, theater mode. Press Escape to leave.`;
    };
    function exitTheater(instant) {
      if (!theater) return;
      const t = theater;
      theater = null;
      const { it, box, pl, btn, bar, frame } = t;
      clearTimeout(t.idle);
      box.removeEventListener('pointermove', t.wake);
      box.removeEventListener('keydown', t.wake);
      box.removeEventListener('click', t.onClick);
      const back = !doc.activeElement || doc.activeElement === doc.body || bar.contains(doc.activeElement);
      const done = () => {
        if (box.matches(':popover-open')) box.hidePopover();
        // the pin holds until the film is back in its card: a focus call during the Escape press may have started a smooth scroll
        window.removeEventListener('scroll', t.pin);
        t.pin();
        ['popover', 'role', 'aria-modal', 'aria-label'].forEach((a) => box.removeAttribute(a));
        box.classList.remove('is-idle', 'is-leaving');
        bar.remove();
        if (frame) frame.inert = false;
        doc.documentElement.classList.remove('is-theater');
        btn.setAttribute('aria-pressed', 'false');
        theaterTip(btn, false);
        if (back && btn.isConnected) btn.focus({ preventScroll: true });
        if (mini) mini.recheck();
      };
      if (instant || reduceMotion.matches || !pl.animate) { done(); return; }
      const from = pl.getBoundingClientRect();
      doc.documentElement.classList.remove('is-theater'); // unlock first, so the card is measured where it will really be
      const card = $('.dflow__card', it), to = card ? card.getBoundingClientRect() : null;
      if (!to || !from.width) { done(); return; }
      // the film shrinks back into its card while the lights come up
      box.classList.add('is-leaving');
      const a = pl.animate([
        { transformOrigin: '0 0', transform: 'none' },
        { transformOrigin: '0 0', transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})` },
      ], { duration: 360, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
      a.onfinish = () => { a.cancel(); done(); }; // clear the motion before closing: the browser puts focus back on closing, and would scroll to a still-moved button
      if (status) status.textContent = `${titleOf(it)}, back in the list of films.`;
    }
    // T switches theater mode while a film is open here (not while typing); Escape leaves it; Tab stays inside it
    doc.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !canTheater) return;
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      if ((e.key === 't' || e.key === 'T') && !e.repeat && playing && handle) {
        const a = doc.activeElement, r = dflow.getBoundingClientRect();
        const here = theater || dflow.contains(a) || ((!a || a === doc.body) && r.bottom > 0 && r.top < innerHeight);
        if (!here) return;
        e.preventDefault();
        if (theater) exitTheater(); else enterTheater();
        return;
      }
      if (theater && e.key === 'Tab') {
        const list = $$('a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])', theater.box).filter((n) => n.getClientRects().length);
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        const to = (n) => { e.preventDefault(); n.focus({ preventScroll: true }); };
        if (!theater.box.contains(doc.activeElement)) to(first);
        else if (e.shiftKey && doc.activeElement === first) to(last);
        else if (!e.shiftKey && doc.activeElement === last) to(first);
      }
    });
    // Escape belongs to theater mode: it is caught on the way down, before Plyr's own controls see it (they would use it up), except
    // while Plyr's settings menu is open, which Escape closes first
    doc.addEventListener('keydown', (e) => {
      if (!theater || e.key !== 'Escape' || e.altKey || e.ctrlKey || e.metaKey) return;
      if ($('.plyr__menu__container:not([hidden])', theater.box)) return;
      e.preventDefault();
      e.stopPropagation();
      exitTheater();
    }, true);
    doc.addEventListener('focusin', (e) => { if (theater && !theater.box.contains(e.target)) theater.btn.focus({ preventScroll: true }); });

    /* Mini player (picture-in-picture inside the page): once a film has been started and the reader scrolls past it, it keeps playing in a
       small window in the corner. It goes back into its card when the reader scrolls up to it, the film ends, or the close button is
       pressed (which also pauses it). Like theater mode it uses the browser's top layer (a popover on the player box), so the film is never
       moved in the page and YouTube's frame does not reload. Drag the window (or use the move button and the arrow keys); every drag has a
       one-tap alternative (next corner, small or large). The position is kept only while the page is open: nothing is stored. */
    const MINI_ICONS = {
      move: '<path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="M12 2v20"/>',
      size: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
      corner: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="12" y="12" width="6" height="6" rx="1"/>',
      back: '<path d="m18 15-6-6-6 6"/>',
      close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    };
    const attachMini = (box, player, it, inTheater, filmId, filmTitle) => {
      if (!canTheater || !window.IntersectionObserver) return { off() {}, recheck() {}, destroy() {} };
      const MARGIN = 12, TOP = 64, BOTTOM = 84; // below the site header, above the back-to-top button
      let on = false, started = false, dismissed = false, full = false, large = false, custom = null;
      const vw = () => doc.documentElement.clientWidth, vh = () => window.innerHeight;
      const small = () => (vw() <= 640 ? Math.min(260, Math.round(vw() * 0.64)) : 360);
      const big = () => Math.min(vw() - 2 * MARGIN, vw() <= 640 ? vw() - 2 * MARGIN : 640);
      const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      const place = () => {
        const w = custom ? custom.w : large ? big() : small(), h = Math.round(w * 9 / 16);
        const l = clampTo(custom ? custom.l : vw() - w - MARGIN, MARGIN, Math.max(MARGIN, vw() - w - MARGIN));
        const t = clampTo(custom ? custom.t : vh() - h - BOTTOM, TOP, Math.max(TOP, vh() - h - MARGIN));
        box.style.setProperty('--ml', `${l}px`); box.style.setProperty('--mt', `${t}px`); box.style.setProperty('--mw', `${w}px`);
        return { l, t, w, h };
      };
      const cur = () => { const r = box.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
      const tools = doc.createElement('div');
      tools.className = 'vmini__tools';
      const tool = (label, icon, fn, cls) => {
        const b = doc.createElement('button');
        b.type = 'button'; b.className = `vmini__btn ${cls || ''}`; b.setAttribute('aria-label', label); b.title = label;
        b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icon}</svg>`; // fixed markup
        if (fn) b.addEventListener('click', fn);
        tools.append(b);
        return b;
      };
      const grip = tool('Move the video: drag it, or use the arrow keys. Double-click to put it back in the corner.', MINI_ICONS.move, null, 'vmini__grip');
      tool('Switch between a small and a large video', MINI_ICONS.size, () => { custom = null; large = !large; place(); });
      tool('Move the video to the next corner', MINI_ICONS.corner, () => {
        const c = cur(), w = c.w, h = c.h, L = MARGIN, R = vw() - w - MARGIN, T = TOP, B = vh() - h - BOTTOM;
        const spots = [[L, T], [R, T], [R, B], [L, B]];
        let best = 0, bd = Infinity;
        spots.forEach((p, i) => { const d = Math.hypot(p[0] - c.l, p[1] - c.t); if (d < bd) { bd = d; best = i; } });
        const n = spots[(best + 1) % 4];
        custom = { l: n[0], t: n[1], w }; place();
      });
      tool('Back to the film in the page', MINI_ICONS.back, () => it.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' }));
      tool('Close the mini player and pause', MINI_ICONS.close, () => { try { player.pause(); } catch (err) { /* not ready yet */ } dismissed = true; set(false); });
      // the player's own keys (arrows seek, double-click is full screen) must not fire from these buttons
      ['dblclick', 'keydown', 'keyup'].forEach((t) => tools.addEventListener(t, (e) => e.stopPropagation()));
      // Pop out of the browser (Chrome and Edge, Document Picture-in-Picture): a small always-on-top window that keeps playing when the browser is
      // minimized or another app is in front. A page cannot lift a YouTube frame out of the page (it would reload), so the same official embed
      // is opened in that window from the current second and the one in the page is paused. The player and its controls stay YouTube's own.
      let popped = null;
      const popOut = async () => {
        if (popped || !filmId || !('documentPictureInPicture' in window)) return;
        let at = 0; try { at = Math.floor(player.currentTime || 0); } catch (err) { /* not ready */ }
        try {
          const w = await window.documentPictureInPicture.requestWindow({ width: 480, height: 270 });
          popped = w;
          w.document.title = filmTitle || 'Video';
          w.document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
          const f = w.document.createElement('iframe');
          f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(filmId)}?autoplay=1&start=${at}&rel=0&playsinline=1&modestbranding=1`;
          f.title = filmTitle || 'Video';
          f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
          f.allowFullscreen = true;
          f.referrerPolicy = 'strict-origin-when-cross-origin';
          f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
          w.document.body.append(f);
          try { player.pause(); } catch (err) { /* nothing to pause */ }
          dismissed = true; set(false);
          w.addEventListener('pagehide', () => { popped = null; dismissed = false; });
        } catch (err) { popped = null; /* refused: it needs a click, and another window may already be open */ }
      };
      if ('documentPictureInPicture' in window && filmId) {
        tool('Pop the video out. It keeps playing when you minimize the browser.', '<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/>', popOut, 'vmini__pop');
        const addPop = () => {
          const bar = $('.plyr__controls', box);
          if (!bar || $('.wu-pop', bar)) return;
          const b = doc.createElement('button');
          b.type = 'button'; b.className = 'plyr__controls__item plyr__control wu-pop';
          b.setAttribute('aria-label', 'Pop out (keeps playing when the browser is minimized)'); b.title = 'Pop out';
          b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/></svg>'; // fixed markup
          b.addEventListener('click', popOut);
          bar.insertBefore(b, $('[data-plyr="fullscreen"]', bar));
        };
        addPop(); player.on('ready', addPop);
      }
      box.append(tools);
      grip.addEventListener('keydown', (e) => {
        const st = e.shiftKey ? 80 : 24, d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
        if (!d) return;
        e.preventDefault();
        const c = cur(); custom = { l: c.l + d[0], t: c.t + d[1], w: c.w }; place();
      });
      grip.addEventListener('dblclick', () => { custom = null; place(); });
      // drag the window by its picture (a few pixels first, so a tap is still a tap) or by the move button
      let drag = null, swallow = false;
      box.addEventListener('pointerdown', (e) => {
        if (!on || (e.pointerType === 'mouse' && e.button !== 0) || (e.target.closest('.plyr__controls') && !e.target.closest('.vmini__grip')) || (e.target.closest('.vmini__btn') && !e.target.closest('.vmini__grip'))) return;
        const c = cur();
        drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, c, moved: false };
      });
      box.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.moved) {
          if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (e.pointerType === 'mouse' ? 4 : 8)) return;
          drag.moved = true; box.classList.add('is-dragging');
          try { box.setPointerCapture(e.pointerId); } catch (err) { /* fine without */ }
        }
        custom = { l: drag.c.l + e.clientX - drag.sx, t: drag.c.t + e.clientY - drag.sy, w: drag.c.w }; place();
      });
      const drop = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (drag.moved) { swallow = true; setTimeout(() => { swallow = false; }, 350); } // the click that ends a drag is not a tap
        box.classList.remove('is-dragging'); drag = null;
      };
      box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
      box.addEventListener('click', (e) => { if (on && swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
      const onResize = () => { if (on) place(); };
      window.addEventListener('resize', onResize);
      function set(next) {
        if (next === on) return;
        if (next) {
          box.classList.add('is-mini');
          box.setAttribute('popover', 'manual');
          box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Mini video player');
          place();
          try { box.showPopover(); } catch (err) { box.classList.remove('is-mini'); box.removeAttribute('popover'); return; }
        } else {
          if (box.matches(':popover-open')) box.hidePopover();
          ['popover', 'role', 'aria-label'].forEach((a) => box.removeAttribute(a));
          box.classList.remove('is-mini', 'is-dragging');
        }
        on = next;
      }
      const io = new IntersectionObserver((entries) => {
        const r = entries[entries.length - 1].intersectionRatio;
        if (r >= 0.5) { dismissed = false; set(false); }
        else if (r < 0.15 && started && !dismissed && !full && !inTheater()) set(true);
      }, { threshold: [0, 0.15, 0.5] });
      io.observe(it);
      player.on('play', () => { started = true; });
      player.on('ended', () => { started = false; set(false); });
      player.on('enterfullscreen', () => { full = true; set(false); });
      player.on('exitfullscreen', () => { full = false; io.unobserve(it); io.observe(it); });
      return {
        off: () => set(false),
        recheck: () => { io.unobserve(it); io.observe(it); }, // look at the position again
        destroy: () => { try { if (popped) popped.close(); } catch (err) { /* gone */ } io.disconnect(); window.removeEventListener('resize', onResize); set(false); tools.remove(); },
      };
    };

    const play = (it) => {
      if (playing === it) return;
      stop();
      const card = $('[data-dflow-play]', it), id = card.getAttribute('data-dflow-play'), title = titleOf(it), my = turn;
      const hadFocus = doc.activeElement === card;
      const box = doc.createElement('div');
      box.className = 'dflow__player';
      it.append(box);
      it.classList.add('is-playing', 'is-starting');
      const l = $('[data-dflow-label]', it); if (l) l.textContent = 'Loading…';
      playing = it;
      const settle = () => { if (my !== turn) return; it.classList.remove('is-starting'); if (l) l.textContent = 'Watch now'; };
      playYouTube(box, id, title, (s) => {
        settle();
        if (s === 'ready' && my === turn) addTheaterButton(box);
        if (s === 'ready' && hadFocus) { const b = $('.plyr__controls [data-plyr="play"]', box) || $('.plyr', box); if (b) b.focus({ preventScroll: true }); }
      }, ($('img', card) || {}).currentSrc || undefined) // the card's own picture, already on screen, stays under the waves
        .then((h) => { if (my === turn) { handle = h; mini = attachMini(box, h.player, it, () => !!theater, id, title); } else h.stop(); })
        .catch(() => {
          if (my !== turn) return;
          const f = ytFrame(id, title);
          f.addEventListener('load', settle, { once: true });
          box.replaceChildren(f);
        });
    };
    dflow.addEventListener('click', (e) => {
      const card = e.target.closest('[data-dflow-play]');
      if (!card || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      if (dragged) return; // the end of a swipe is not a click
      const i = items.indexOf(card.closest('[data-dflow-item]'));
      if (i !== cur) go(i); else play(items[i]);
    });
    if (prevB) prevB.addEventListener('click', () => go(cur - 1));
    if (nextB) nextB.addEventListener('click', () => go(cur + 1));
    dflow.addEventListener('keydown', (e) => {
      if (items.length < 2 || e.target.closest('.dflow__player') || e.altKey || e.ctrlKey || e.metaKey) return; // inside the player the arrows seek
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        go(cur + (e.key === 'ArrowLeft' ? -1 : 1));
        $('[data-dflow-play]', items[cur]).focus({ preventScroll: true });
      }
    });
    // Swipe or drag sideways: the cards follow the finger (held back, as on the old site) and 50 px is enough to move on.
    let x0 = null, y0 = 0, dx = 0, dragged = false, pid = null;
    dflow.addEventListener('dragstart', (e) => e.preventDefault());
    if (items.length > 1) {
      dflow.addEventListener('pointerdown', (e) => {
        if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('.dflow__player, .dflow__nav')) return;
        x0 = e.clientX; y0 = e.clientY; dx = 0; dragged = false; pid = e.pointerId;
      });
      dflow.addEventListener('pointermove', (e) => {
        if (x0 === null || e.pointerId !== pid) return;
        dx = e.clientX - x0;
        if (!dragged) {
          if (Math.abs(e.clientY - y0) > Math.abs(dx) && Math.abs(e.clientY - y0) > 8) { x0 = null; return; } // the page is being scrolled
          if (Math.abs(dx) < 8) return;
          dragged = true;
          dflow.classList.add('is-dragging');
          try { dflow.setPointerCapture(pid); } catch (err) { /* fine without */ }
        }
        dflow.style.setProperty('--drag', `${Math.round(dx * 0.4)}px`);
      });
      const end = (e) => {
        if (x0 === null || (e && e.pointerId !== pid)) return;
        x0 = null;
        dflow.classList.remove('is-dragging');
        dflow.style.removeProperty('--drag');
        if (dragged && Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
        setTimeout(() => { dragged = false; }, 0); // after the click that ends the drag has been ignored
      };
      dflow.addEventListener('pointerup', end);
      dflow.addEventListener('pointercancel', end);
    }
    layout();
    requestAnimationFrame(() => requestAnimationFrame(() => dflow.classList.add('is-ready')));
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(dflow);
    else window.addEventListener('resize', layout, { passive: true });
  }

  /* ---------- Books shelf: a cover flow (the old site's BooksSection). The middle book starts in the centre; arrows, a swipe, the arrow
     keys or a click on a side cover bring another to the centre. Only the centre book's details can be reached (the others are inert). ---------- */
  const bflow = $('[data-bflow]');
  if (bflow) {
    const items = $$('[data-bflow-item]', bflow);
    const prevB = $('[data-bflow-prev]', bflow), nextB = $('[data-bflow-next]', bflow), status = $('[data-bflow-status]', bflow);
    const SPREAD = [0, 1.08, 1.8, 2.35];
    let cur = Math.min(items.length - 1, Math.max(0, Number(bflow.getAttribute('data-start')) || 0));
    const nameOf = (it) => `Volume ${(($('.binfo__vol', it) || {}).textContent || '').replace(/^Volume\s+/, '').split(' ')[0]}: ${($('h3', it) || {}).textContent || ''}`;
    const layout = () => {
      const w = items[cur].offsetWidth;
      items.forEach((it, i) => {
        const off = i - cur, abs = Math.min(Math.abs(off), 3);
        it.style.setProperty('--x', `${Math.round(Math.sign(off) * SPREAD[abs] * w)}px`);
        it.style.setProperty('--s', String(1 - abs * 0.1));
        it.style.setProperty('--o', String([1, 1, 0.85, 0][abs]));
        it.style.setProperty('--z', String(30 - abs));
        it.classList.toggle('is-center', off === 0);
        it.setAttribute('aria-hidden', off === 0 ? 'false' : 'true');
        const info = $('[data-binfo]', it);
        if (info) info.inert = off !== 0;
      });
      bflow.style.setProperty('--glow', items[cur].getAttribute('data-glow') || '');
      if (prevB) prevB.hidden = cur === 0;
      if (nextB) nextB.hidden = cur === items.length - 1;
    };
    const go = (n) => {
      n = Math.max(0, Math.min(items.length - 1, n));
      if (n === cur) return;
      const before = doc.activeElement;
      cur = n;
      layout();
      if (status) status.textContent = `${nameOf(items[cur])}, book ${cur + 1} of ${items.length}`;
      if (before && before.hidden && bflow.contains(before)) bflow.focus({ preventScroll: true }); // an arrow that hid itself cannot keep focus
    };
    let x0 = null, y0 = 0, dx = 0, dragged = false, pid = null;
    bflow.addEventListener('dragstart', (e) => e.preventDefault());
    bflow.addEventListener('click', (e) => {
      if (dragged) return;
      const it = e.target.closest('[data-bflow-item]');
      if (it && !e.target.closest('a, button')) go(items.indexOf(it));
    });
    if (prevB) prevB.addEventListener('click', () => go(cur - 1));
    if (nextB) nextB.addEventListener('click', () => go(cur + 1));
    bflow.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(cur + (e.key === 'ArrowLeft' ? -1 : 1)); }
    });
    bflow.addEventListener('pointerdown', (e) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('.bflow__nav, a, button')) return;
      x0 = e.clientX; y0 = e.clientY; dx = 0; dragged = false; pid = e.pointerId;
    });
    bflow.addEventListener('pointermove', (e) => {
      if (x0 === null || e.pointerId !== pid) return;
      dx = e.clientX - x0;
      if (!dragged) {
        if (Math.abs(e.clientY - y0) > Math.abs(dx) && Math.abs(e.clientY - y0) > 8) { x0 = null; return; } // the page is being scrolled
        if (Math.abs(dx) < 8) return;
        dragged = true;
        bflow.classList.add('is-dragging');
        try { bflow.setPointerCapture(pid); } catch (err) { /* fine without */ }
      }
      bflow.style.setProperty('--drag', `${Math.round(dx * 0.4)}px`);
    });
    const end = (e) => {
      if (x0 === null || (e && e.pointerId !== pid)) return;
      x0 = null;
      bflow.classList.remove('is-dragging');
      bflow.style.removeProperty('--drag');
      if (dragged && Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
      setTimeout(() => { dragged = false; }, 0); // after the click that ends a drag has been ignored
    };
    bflow.addEventListener('pointerup', end);
    bflow.addEventListener('pointercancel', end);
    layout();
    requestAnimationFrame(() => requestAnimationFrame(() => bflow.classList.add('is-ready')));
    if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(bflow);
    else window.addEventListener('resize', layout, { passive: true });
  }

  /* ---------- hero slider ---------- */
  const hero = $('[data-hero-slider]');
  if (hero) {
    const slides = $$('.slide', hero);
    let index = 0;
    let timer = 0;
    let paused = false;
    const INTERVAL = 9000;
    let run = () => {};
    const setPaused = (v) => {
      paused = v;
      $$('[data-pause]', hero).forEach((b) => {
        b.setAttribute('aria-pressed', v);
        b.setAttribute('aria-label', v ? 'Resume automatic slide change' : 'Pause automatic slide change');
      });
      if (v) clearInterval(timer); else run();
    };

    // Extra slides ship as <template>s so only the first photo is downloaded up front.
    const load = (slide) => {
      $$('template[data-bg], template[data-cut]', slide).forEach((t) => {
        const frag = t.content;
        $$('img', frag).forEach((img) => { img.loading = 'eager'; img.removeAttribute('fetchpriority'); });
        t.replaceWith(frag);
      });
    };
    const show = (to, user) => {
      to = (to + slides.length) % slides.length;
      if (to === index) return;
      load(slides[to]);
      slides[index].classList.remove('is-active');
      slides[index].setAttribute('aria-hidden', 'true');
      index = to;
      slides[index].classList.add('is-active');
      slides[index].removeAttribute('aria-hidden');
      load(slides[(index + 1) % slides.length]);
      hero.dispatchEvent(new CustomEvent('hero:change', { detail: { index } }));
      if (user) setPaused(true);
      const id = slides[index].id;
      if (user && id) history.replaceState(null, '', `#${id}`);
    };
    slides.forEach((s, i) => { if (i) s.setAttribute('aria-hidden', 'true'); });
    hero.addEventListener('hero:go', (e) => show(e.detail.index, true));
    hero.addEventListener('click', (e) => {
      const b = e.target.closest('[data-go]');
      const dot = e.target.closest('[data-go-to]');
      if (b) show(index + (b.dataset.go === 'next' ? 1 : -1), true);
      else if (dot) show(Number(dot.dataset.goTo), true);
      else if (e.target.closest('[data-pause]')) setPaused(!paused);
    });
    hero.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') show(index + 1, true);
      else if (e.key === 'ArrowLeft') show(index - 1, true);
    });
    // swipe
    let x0 = null, y0 = 0;
    hero.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { x0 = e.clientX; y0 = e.clientY; } }, { passive: true });
    hero.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) show(index + (dx < 0 ? 1 : -1), true);
    }, { passive: true });
    hero.addEventListener('pointercancel', () => { x0 = null; });

    // fetch the next slide once the page is idle, then deep-link and autoplay
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
    const start = () => {
      if (!lite) idle(() => load(slides[1] || slides[0]));
      const wanted = slides.findIndex((s) => '#' + s.id === location.hash);
      if (wanted > 0) show(wanted, true);
      if (reduceMotion.matches || lite) return;
      let visible = true;
      run = () => { clearInterval(timer); if (!paused && visible && !doc.hidden) timer = setInterval(() => show(index + 1), INTERVAL); };
      new IntersectionObserver(([en]) => { visible = en.isIntersecting; run(); }, { threshold: 0.35 }).observe(hero);
      doc.addEventListener('visibilitychange', run);
      hero.addEventListener('pointerenter', () => clearInterval(timer));
      hero.addEventListener('pointerleave', run);
      hero.addEventListener('focusin', () => clearInterval(timer));
      run();
    };
    document.readyState === 'complete' ? start() : addEventListener('load', start, { once: true });
  }

  /* ---------- the cards under the home hero: a coverflow that follows the hero and drives it ----------
     Built from the plain list of links (which stays in the page for no-script visitors). The centre card is the
     current slide; the ones beside it are smaller, dimmer and blurred; the row loops. */
  const flow = $('[data-flow]');
  if (flow && hero) {
    const track = $('[data-flow-track]', flow);
    const list = $('[data-flow-src]', track);
    const srcs = $$('.slide-card', list);
    const count = srcs.length;
    if (count > 1) {
      const SIDE = 0.82, GAP = 0.08, RATIO = 1.38;
      const dots = $$('[data-flow-dot]', flow);
      const cards = new Map();
      let cw = 0, side = 3, v = 0, heroIdx = 0, swiped = false;
      const mod = (n) => ((n % count) + count) % count;
      const goHero = (i) => hero.dispatchEvent(new CustomEvent('hero:go', { detail: { index: mod(i) } }));
      // after a keyboard move the card that had focus is no longer the live one: put focus on the new live card's button
      const refocus = () => { const c = $('.fcard.is-active .fcard__cta', track); if (c) c.focus({ preventScroll: true }); };
      const titleOf = (s) => $('b', s).textContent;

      const make = (vi) => {
        const s = srcs[mod(vi)];
        const el = doc.createElement('div');
        el.className = `${s.className} fcard`;
        const style = s.getAttribute('style');
        if (style) el.setAttribute('style', style);
        const m = $('picture', s) || $('img', s);
        const media = m.cloneNode(true);
        (media.tagName === 'IMG' ? [media] : $$('img', media)).forEach((img) => { img.classList.remove('is-loading', 'is-in'); delete img.dataset.skel; img.draggable = false; });
        const text = doc.createElement('div');
        text.className = 'fcard__text';
        const b = doc.createElement('b'); b.textContent = titleOf(s);
        const sm = doc.createElement('small'); sm.textContent = $('small', s).textContent;
        const cta = doc.createElement('a');
        cta.className = 'fcard__cta';
        cta.href = s.dataset.ctaHref || s.href;
        cta.textContent = s.dataset.cta || 'Explore';
        if (s.dataset.ctaVideo) cta.dataset.video = s.dataset.ctaVideo;
        if (s.dataset.ctaVideoTitle) cta.dataset.videoTitle = s.dataset.ctaVideoTitle;
        text.append(b, sm, cta);
        el.append(media, text);
        watchImages(el);
        el.addEventListener('click', () => {
          if (swiped) { swiped = false; return; }
          if (!el.classList.contains('is-active')) goHero(mod(vi));
        });
        el.addEventListener('keydown', (e) => {
          if (e.target === el && (e.key === 'Enter' || e.key === ' ') && !el.classList.contains('is-active')) { e.preventDefault(); goHero(mod(vi)); refocus(); }
        });
        return el;
      };

      const posX = (o) => {
        if (!o) return 0;
        const a = Math.abs(o);
        let d = cw / 2 + cw * GAP + (cw * SIDE) / 2;
        if (a > 1) d += (a - 1) * (cw * SIDE + cw * GAP);
        return o > 0 ? d : -d;
      };

      const render = () => {
        const want = new Set();
        for (let i = v - side; i <= v + side; i++) want.add(i);
        cards.forEach((el, vi) => {
          if (want.has(vi)) return;
          cards.delete(vi);
          el.classList.add('is-out');
          setTimeout(() => el.remove(), 520);
        });
        want.forEach((vi) => {
          let el = cards.get(vi);
          const fresh = !el;
          if (fresh) { el = make(vi); cards.set(vi, el); el.classList.add('is-new'); track.append(el); }
          const o = vi - v, a = Math.abs(o), active = !o, edge = a === side;
          const dup = a > Math.floor(count / 2);   // the same slide is nearer on the other side
          el.style.setProperty('--x', `${posX(o)}px`);
          el.style.setProperty('--s', active ? 1 : SIDE);
          el.style.setProperty('--z', active ? 20 : edge ? 5 : 10);
          el.style.setProperty('--ov', active ? 0 : edge ? 0.75 : 0.45);
          el.style.setProperty('--bl', active ? '0px' : edge ? '3px' : '1.5px');
          el.classList.toggle('is-active', active);
          if (active) { el.removeAttribute('role'); el.removeAttribute('aria-label'); el.setAttribute('aria-current', 'true'); }
          else { el.setAttribute('role', 'button'); el.setAttribute('aria-label', `Go to: ${titleOf(srcs[mod(vi)])}`); el.removeAttribute('aria-current'); }
          el.setAttribute('aria-hidden', dup ? 'true' : 'false');
          el.tabIndex = active || dup ? -1 : 0;
          $('.fcard__cta', el).tabIndex = active ? 0 : -1;
          if (fresh) { void el.offsetWidth; el.classList.remove('is-new'); }
        });
        dots.forEach((d, i) => d.toggleAttribute('aria-current', i === mod(v)));
      };

      const fit = () => {
        const W = track.clientWidth;
        side = W < 640 ? 1 : W < 1024 ? 2 : 3;
        cw = Math.min(W / (2 * (0.5 + side * GAP + (side - 0.5) * SIDE)), Math.max(120, (innerHeight - 160) / RATIO));   // on a short (landscape) screen the cards must not outgrow it
        track.style.setProperty('--cw', `${cw}px`);
        track.classList.toggle('is-narrow', cw < 190);
        track.style.setProperty('--ch', `${Math.round(cw * RATIO)}px`);
      };

      hero.addEventListener('hero:change', (e) => {
        heroIdx = e.detail.index;
        let diff = heroIdx - mod(v);              // the shorter way round
        if (diff > count / 2) diff -= count; else if (diff < -count / 2) diff += count;
        v += diff;
        render();
      });
      $('[data-flow-prev]', flow).addEventListener('click', () => goHero(heroIdx - 1));
      $('[data-flow-next]', flow).addEventListener('click', () => goHero(heroIdx + 1));
      dots.forEach((d, i) => d.addEventListener('click', () => goHero(i)));
      track.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); goHero(heroIdx + 1); refocus(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); goHero(heroIdx - 1); refocus(); }
      });
      let x0 = null;
      track.addEventListener('pointerdown', (e) => { x0 = e.clientX; swiped = false; }, { passive: true });
      track.addEventListener('pointerup', (e) => {
        if (x0 === null) return;
        const dx = e.clientX - x0;
        x0 = null;
        if (Math.abs(dx) > 48) { swiped = true; goHero(heroIdx + (dx < 0 ? 1 : -1)); }
      }, { passive: true });
      track.addEventListener('pointercancel', () => { x0 = null; });

      fit();
      list.hidden = true;
      $$('[data-flow-prev], [data-flow-next], [data-flow-dots]', flow).forEach((x) => { x.hidden = false; });
      flow.classList.add('is-flow');
      render();
      if ('ResizeObserver' in window) {
        let first = true;
        new ResizeObserver(() => {
          if (first) { first = false; return; }
          track.classList.add('is-resizing');
          fit(); render();
          requestAnimationFrame(() => requestAnimationFrame(() => track.classList.remove('is-resizing')));
        }).observe(track);
      }
    }
  }

  /* ---------- bird hero: the cut-out drifts against the page as the pointer moves (mouse only) ---------- */
  const birdSlide = $('.slide--bird, .slide--wild, .slide--glass');
  const birdHero = birdSlide && birdSlide.closest('.hero');
  if (birdHero && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let frame = 0;
    const move = (e) => {
      if (reduceMotion.matches || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const r = birdHero.getBoundingClientRect();
        birdHero.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        birdHero.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    };
    const rest = () => { birdHero.style.removeProperty('--px'); birdHero.style.removeProperty('--py'); };
    birdHero.addEventListener('pointermove', move, { passive: true });
    birdHero.addEventListener('pointerleave', rest);
    reduceMotion.addEventListener('change', rest);
  }

  /* ---------- spotlight: changes on hover or focus, and by itself every few seconds with a slow fade ---------- */
  const spot = $('[data-spot]');
  if (spot) {
    // A different set on every page load, from the pool the page carries (the six visible without scripts are only the default):
    // one bird, one plant, two animals and one more species from anywhere, shuffled, then one recovery story last. Unchosen items are dropped.
    (() => {
      const all = $$('[data-spot-item]', spot), li = $$('[data-spot-row]', spot).map((r) => r.parentElement);
      if (all.length < 8 || li.length !== all.length) return;
      const rnd = (n) => { if (window.crypto && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return Math.floor((a[0] / 4294967296) * n); } return Math.floor(Math.random() * n); };
      const draw = (list, k) => { const left = list.slice(), out = []; while (out.length < k && left.length) out.push(left.splice(rnd(left.length), 1)[0]); return out; };
      const idx = all.map((_, i) => i), cat = (i) => all[i].getAttribute('data-cat'), of = (c) => idx.filter((i) => cat(i) === c);
      const chosen = [...draw(of('birds'), 1), ...draw(of('plants'), 1), ...draw(of('animals'), 2)];
      chosen.push(...draw(idx.filter((i) => cat(i) !== 'story' && !chosen.includes(i)), 1));
      const order = [...draw(chosen, chosen.length), ...draw(of('story'), 1)];
      const stage = all[0].parentElement, list = li[0].parentElement, pause = $('[data-spot-pause]', spot);
      order.forEach((i, n) => {
        const it = all[i], row = li[i], a = $('[data-spot-row]', row);
        it.hidden = false; row.hidden = false;
        it.classList.toggle('is-active', n === 0);
        it.setAttribute('aria-hidden', n === 0 ? 'false' : 'true');
        a.classList.toggle('is-active', n === 0);
        if (n === 0) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        $('.spot__num', row).textContent = String(n + 1).padStart(2, '0');
        stage.insertBefore(it, pause);
        list.appendChild(row);
      });
      idx.filter((i) => !order.includes(i)).forEach((i) => { all[i].remove(); li[i].remove(); });
    })();
    const items = $$('[data-spot-item]', spot);
    const rows = $$('[data-spot-row]', spot);
    const pauseBtn = $('[data-spot-pause]', spot);
    const DWELL = 5500;
    let cur = 0, timer = 0, token = 0, paused = false, visible = false, over = false, focused = false;
    // same rules as the hero slider: nothing moves by itself on lite connections or with reduced motion, only while on screen, and never while the pointer or focus is inside
    const canRun = () => !reduceMotion.matches && !lite && !paused && visible && !over && !focused && !doc.hidden && items.length > 1;
    // wait until the next photograph is loaded and decoded, so the fade never starts on an empty frame
    const ready = (img) => {
      if (!img) return Promise.resolve();
      const loaded = img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); });
      return Promise.race([loaded.then(() => (img.decode ? img.decode().catch(() => {}) : 0)), new Promise((r) => setTimeout(r, 2500))]);
    };
    const tick = () => {
      const mine = ++token;
      clearTimeout(timer);
      if (!canRun()) return;
      timer = setTimeout(() => {
        ready(items[(cur + 1) % items.length].querySelector('img')).then(() => { if (mine !== token) return; if (canRun()) set(cur + 1, true); else tick(); });
      }, DWELL);
    };
    const set = (i, byTimer) => {
      const n = (i + items.length) % items.length;
      if (n !== cur) {
        spot.classList.toggle('is-auto', Boolean(byTimer));
        items.forEach((el, k) => { el.classList.toggle('is-active', k === n); el.setAttribute('aria-hidden', k === n ? 'false' : 'true'); });
        rows.forEach((el, k) => { el.classList.toggle('is-active', k === n); if (k === n) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
        cur = n;
      }
      tick();
    };
    rows.forEach((r, i) => { r.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') set(i); }); r.addEventListener('focus', () => set(i)); });
    if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => { visible = en.isIntersecting; tick(); }, { threshold: 0.35 }).observe($('.spot__stage', spot));
    doc.addEventListener('visibilitychange', tick);
    reduceMotion.addEventListener('change', tick);
    spot.addEventListener('pointerenter', () => { over = true; tick(); });
    spot.addEventListener('pointerleave', () => { over = false; tick(); });
    // only keyboard focus holds it still: a mouse click leaves focus on the button, and that must not stop it from running again
    spot.addEventListener('focusin', (e) => { let kb = true; try { kb = e.target.matches(':focus-visible'); } catch (err) { /* older browsers: treat any focus as keyboard */ } focused = kb; tick(); });
    spot.addEventListener('focusout', (e) => { if (!spot.contains(e.relatedTarget)) { focused = false; tick(); } });
    if (pauseBtn) pauseBtn.addEventListener('click', () => {
      paused = !paused;
      pauseBtn.toggleAttribute('data-paused', paused);
      pauseBtn.setAttribute('aria-label', paused ? 'Resume automatic species change' : 'Pause automatic species change');
      if (!paused) focused = false; // asking it to resume must resume, even while the button still has keyboard focus
      tick();
    });
  }

  /* ---------- pagination: numbered pages swap in place; without this script they are plain links that load the next page ---------- */
  const pgNav = $('nav.pagination');
  // the ads manager may put one slot between the cards and the page numbers: look past it
  const beforeNav = (nav) => { const el = nav && nav.previousElementSibling; return el && el.hasAttribute('data-ads-slot') ? el.previousElementSibling : el; };
  const pgGrid = pgNav && beforeNav(pgNav) && beforeNav(pgNav).hasAttribute('data-paged') ? beforeNav(pgNav) : null;
  if (pgGrid && window.fetch && window.DOMParser && history.pushState) {
    const cache = new Map();
    const bare = (u) => { const x = new URL(u, location.href); x.hash = ''; return x.href; };
    const fetchPage = (u) => {
      const k = bare(u);
      if (!cache.has(k)) {
        const p = fetch(k, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then((t) => new DOMParser().parseFromString(t, 'text/html'));
        p.catch(() => cache.delete(k));
        cache.set(k, p);
      }
      return cache.get(k);
    };
    const partsOf = (d) => {
      const nav = d.querySelector('nav.pagination');
      const grid = beforeNav(nav);
      return nav && grid && grid.hasAttribute('data-paged') ? { nav, grid, heading: d.querySelector('#articles > .wrap > h2.sr-only') } : null;
    };
    const copy = (target, source) => target.replaceChildren(...Array.from(source.childNodes, (c) => doc.importNode(c, true)));
    const headerBottom = () => { const h = $('.site-header'); return h ? Math.round(h.getBoundingClientRect().bottom) : 0; };
    const syncHead = (d) => {
      if (d.title) doc.title = d.title;
      ['link[rel="canonical"]|href', 'meta[name="description"]|content', 'meta[name="robots"]|content', 'meta[property="og:url"]|content', 'meta[property="og:title"]|content', 'meta[property="og:description"]|content', 'meta[name="twitter:title"]|content', 'meta[name="twitter:description"]|content'].forEach((pair) => {
        const [sel, at] = pair.split('|');
        const a = $(sel), b = d.querySelector(sel);
        if (a && b) a.setAttribute(at, b.getAttribute(at));
      });
    };
    const warmNext = () => { if (lite) return; (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => { const nx = $('a.page-next', pgNav); if (nx) fetchPage(nx.href).catch(() => {}); }); };
    let busy = false, queued = null, pushed = false;
    const go = (href, push) => {
      if (busy) { queued = [href, push]; return; }
      busy = true;
      const slow = setTimeout(() => pgGrid.classList.add('is-waiting'), 150);
      pgGrid.setAttribute('aria-busy', 'true');
      fetchPage(href).then((next) => {
        const n = partsOf(next);
        if (!n) throw new Error('unexpected page');
        clearTimeout(slow);
        pgGrid.classList.remove('is-waiting');
        const fx = !reduceMotion.matches && !lite;
        const above = pgGrid.getBoundingClientRect().top < headerBottom() + 8; // the reader is scrolled below the start of the list
        if (fx) pgGrid.classList.add('pg-out');
        return new Promise((r) => setTimeout(r, fx ? 170 : 0)).then(() => {
          pgGrid.classList.remove('pg-out');
          if (push) {
            if (!pushed) { history.replaceState({ pg: 1 }, '', location.href); pushed = true; }
            history.pushState({ pg: 1 }, '', bare(href));
          }
          syncHead(next);
          copy(pgGrid, n.grid);
          const bar = $('.pagination-bar', pgNav), nb = $('.pagination-bar', n.nav), note = $('.pagination-note', pgNav), nn = $('.pagination-note', n.nav), h2 = $('#articles > .wrap > h2.sr-only');
          if (bar && nb) copy(bar, nb);
          if (note && nn) note.textContent = nn.textContent;
          if (h2 && n.heading) h2.textContent = n.heading.textContent;
          watchImages(pgGrid);
          if (fx) {
            Array.from(pgGrid.children).forEach((c, i) => c.style.setProperty('--i', Math.min(i, 8)));
            pgGrid.classList.add('pg-in');
            pgNav.classList.add('is-updating');
            setTimeout(() => { pgGrid.classList.remove('pg-in'); pgNav.classList.remove('is-updating'); }, 900);
          }
          // keyboard and screen reader users land on the first new card; the page scrolls back to the start of the list
          const ae = doc.activeElement;
          if (push && (!ae || ae === doc.body || pgNav.contains(ae))) { const f = $('a[href]:not([tabindex="-1"])', pgGrid); if (f) f.focus({ preventScroll: true }); }
          if (above) window.scrollTo({ top: Math.max(0, pgGrid.getBoundingClientRect().top + window.scrollY - headerBottom() - 24), behavior: fx ? 'smooth' : 'instant' });
          warmNext();
        });
      }).catch(() => { location.href = href; }).then(() => {
        clearTimeout(slow);
        busy = false;
        pgGrid.removeAttribute('aria-busy');
        pgGrid.classList.remove('is-waiting');
        if (queued) { const q = queued; queued = null; go(q[0], q[1]); }
      });
    };
    doc.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest ? e.target.closest('nav.pagination a.page-num, nav.pagination a.page-btn') : null;
      if (!a || a.target === '_blank' || new URL(a.href, location.href).origin !== location.origin) return;
      e.preventDefault();
      go(a.href, true);
    });
    window.addEventListener('popstate', (e) => { if (e.state && e.state.pg) go(location.href, false); });
    if (!lite) {
      ['pointerenter', 'focusin', 'touchstart'].forEach((ev) => pgNav.addEventListener(ev, (e) => { const a = e.target.closest ? e.target.closest('a.page-num, a.page-btn') : null; if (a) fetchPage(a.href).catch(() => {}); }, { capture: true, passive: true }));
      warmNext();
    }
  }

  /* ---------- home card sections ("Latest posts", "Latest tourism", "Latest conservation"): each one pages on its own.
     The pages are already in the document, so switching is instant and needs no network ---------- */
  $$('[data-lsection]').forEach((sec) => {
    const lpages = $$('[data-lpage]', sec), lnavs = $$('[data-lnav]', sec);
    if (lpages.length < 2 || lnavs.length !== lpages.length) return;
    const status = $('[data-lstatus]', sec), pre = '#' + sec.id + '-';
    let cur = 1, busy = false, pending = 0;
    const hb = () => { const h = $('.site-header'); return h ? Math.round(h.getBoundingClientRect().bottom) : 0; };
    const show = (n, quiet, kind) => {
      if (busy) { pending = n; return; }
      if (n === cur || !lpages[n - 1]) return;
      busy = true;
      const from = lpages[cur - 1], to = lpages[n - 1], fx = !quiet && !reduceMotion.matches && !lite;
      const above = from.getBoundingClientRect().top < hb() + 8;
      if (fx) from.classList.add('pg-out');
      setTimeout(() => {
        from.classList.remove('pg-out', 'is-on');
        to.classList.add('is-on');
        lnavs[cur - 1].classList.remove('is-on');
        lnavs[n - 1].classList.add('is-on');
        cur = n;
        watchImages(to);
        if (fx) {
          Array.from(to.children).forEach((c, i) => c.style.setProperty('--i', Math.min(i, 8)));
          to.classList.add('pg-in');
          setTimeout(() => to.classList.remove('pg-in'), 900);
        }
        const note = $('.pagination-note', lnavs[n - 1]);
        if (status && note) status.textContent = note.textContent;
        if (!quiet) {
          const same = kind && $(kind + ':not(.is-disabled)', lnavs[n - 1]);
          const target = same || $('a[href]:not([tabindex="-1"])', to);
          if (target) target.focus({ preventScroll: true });
          if (above) window.scrollTo({ top: Math.max(0, to.getBoundingClientRect().top + window.scrollY - hb() - 24), behavior: fx ? 'smooth' : 'instant' });
        }
        busy = false;
        if (pending) { const q = pending; pending = 0; show(q, quiet, kind); }
      }, fx ? 170 : 0);
    };
    sec.addEventListener('click', (e) => {
      const a = e.target.closest ? e.target.closest('[data-lnav] a.page-num, [data-lnav] a.page-btn') : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      show(Number(a.getAttribute('href').slice(pre.length)), false, a.classList.contains('page-next') ? '.page-next' : a.classList.contains('page-prev') ? '.page-prev' : '');
    });
    const jump = location.hash.startsWith(pre) ? Number(location.hash.slice(pre.length)) : 0;
    if (jump > 1) show(jump, true);
  });

  /* ---------- Red List: a link such as /redlist/#lc goes on to the page that holds that group ---------- */
  const rlKey = $('[data-rl-map]');
  if (rlKey && location.hash.length > 1) {
    try {
      const id = location.hash.slice(1), to = JSON.parse(rlKey.getAttribute('data-rl-map'))[id];
      if (to && !doc.getElementById(id)) location.replace(to);
    } catch (err) { /* no map: stay on this page */ }
  }

  /* ---------- IUCN red list: pick a status, its species open below; pick it again to close ---------- */
  $$('[data-iucn]').forEach((box) => {
    const tabs = $$('[data-tab]', box);
    const hint = $('[data-hint]', box);
    const idle = hint ? hint.textContent : '';
    const FADE = reduceMotion.matches ? 0 : 220;
    let open = null, timer = 0;
    const panelOf = (t) => doc.getElementById(t.getAttribute('aria-controls'));
    const mark = (t) => tabs.forEach((x) => x.setAttribute('aria-expanded', x === t ? 'true' : 'false'));
    const show = (t) => {
      const p = panelOf(t);
      open = t; mark(t);
      if (hint) hint.textContent = `Showing ${t.dataset.label} species - select it again to close`;
      p.classList.add('is-open');
      p.querySelector('[data-car]')?.dispatchEvent(new Event('car:sync'));
      timer = setTimeout(() => p.classList.add('is-shown'), 20);
    };
    const hide = (t, done) => {
      const p = panelOf(t);
      p.classList.remove('is-shown');
      timer = setTimeout(() => { p.classList.remove('is-open'); if (done) done(); }, FADE);
    };
    const close = () => {
      if (!open) return;
      const t = open; open = null; mark(null);
      if (hint) hint.textContent = idle;
      hide(t);
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => {
        clearTimeout(timer);
        if (open === t) return close();
        if (!open) return show(t);
        const prev = open; open = null;
        hide(prev, () => show(t));
      });
      t.addEventListener('keydown', (e) => {
        const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (k === undefined) return;
        e.preventDefault();
        tabs[(k + tabs.length) % tabs.length].focus();
      });
    });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !open) return;
      const t = open; clearTimeout(timer); close(); t.focus();
    });
    // the sideways row of each panel: arrows and edge fades follow how far it has scrolled
    $$('[data-car]', box).forEach((car) => {
      const track = $('.rail', car);
      const sync = () => {
        car.classList.toggle('can-left', track.scrollLeft > 8);
        car.classList.toggle('can-right', track.scrollLeft < track.scrollWidth - track.clientWidth - 8);
      };
      const by = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      $('[data-car-prev]', car).addEventListener('click', () => by(-1));
      $('[data-car-next]', car).addEventListener('click', () => by(1));
      track.addEventListener('scroll', sync, { passive: true });
      car.addEventListener('car:sync', sync);
      if ('ResizeObserver' in window) new ResizeObserver(sync).observe(track);
    });
  });

  /* ---------- table of contents highlight ---------- */
  const tocLinks = $$('.toc a');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    const map = new Map(tocLinks.map((a) => [a.hash.slice(1), a]));
    const heads = [...map.keys()].map((id) => doc.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        tocLinks.forEach((a) => a.removeAttribute('aria-current'));
        map.get(en.target.id)?.setAttribute('aria-current', 'true');
      });
    }, { rootMargin: '-12% 0px -78% 0px' });
    heads.forEach((h) => io.observe(h));
  }

  /* ---------- copy link ---------- */
  doc.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const url = b.dataset.copy;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ url });
      else await navigator.clipboard.writeText(url);
      const old = b.getAttribute('aria-label');
      const done = b.dataset.copyDone || 'Link copied';
      b.setAttribute('aria-label', done);
      b.classList.add('is-done');
      const box = b.closest('.rshare, .rcite');
      const note = box && box.querySelector('[data-copy-note]');
      if (note) note.textContent = done;
      setTimeout(() => { b.setAttribute('aria-label', old); b.classList.remove('is-done'); if (note) note.textContent = ''; }, 2000);
    } catch (err) { /* dismissed share sheet or blocked clipboard: nothing to do */ }
  });

  /* ---------- search pop-up: the header icon, Ctrl or Cmd + K, or "/" ---------- */
  (() => {
    const modal = $('#search-modal');
    if (!modal) return; // the /search/ page has its own box
    const input = $('#search-input'), results = $('#search-results');
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const reduced = () => reduceMotion.matches;
    let data = null, loading = null, opener = null, timer = 0, closeTimer = 0;
    const load = () => loading || (loading = fetch('/search-index.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((rows) => { data = rows.map((r) => ({ r, title: norm(r[0]), sci: norm(r[1] || ''), cat: norm(r[2]), tags: norm(r[5] || '') })); return data; })
      .catch((e) => { loading = null; throw e; }));
    const rank = (q) => {
      const words = norm(q).split(/\s+/).filter(Boolean), hits = [];
      for (const d of data) {
        let score = 0;
        for (const w of words) {
          const s = d.title.startsWith(w) ? 12 : d.title.includes(' ' + w) ? 9 : d.title.includes(w) ? 7 : d.sci.includes(w) ? 6 : d.tags.includes(w) ? 3 : d.cat.includes(w) ? 2 : 0;
          if (!s) { score = 0; break; }
          score += s;
        }
        if (score) hits.push([score, d.r]);
      }
      return hits.sort((a, b) => b[0] - a[0] || a[1][0].length - b[1][0].length).map((h) => h[1]); // equal scores: the shorter title (the species itself) first
    };
    const mark = (text, q) => {
      const words = norm(q).split(/\s+/).filter(Boolean);
      if (!words.length) return esc(text);
      const flat = norm(text);
      if (flat.length !== text.length) return esc(text); // accents change the length: skip the highlight rather than mark the wrong letters
      const on = new Array(text.length).fill(false);
      for (const w of words) { let i = flat.indexOf(w); while (i > -1) { for (let k = i; k < i + w.length; k++) on[k] = true; i = flat.indexOf(w, i + w.length); } }
      let o = '', open = false;
      for (let i = 0; i < text.length; i++) { if (on[i] !== open) { o += open ? '</mark>' : '<mark>'; open = on[i]; } o += esc(text[i]); }
      return o + (open ? '</mark>' : '');
    };
    const draw = () => {
      const q = input.value.trim();
      results.scrollTop = 0;
      if (!data) { results.innerHTML = '<p class="search-hint">Loading...</p>'; return; }
      if (!q) { results.innerHTML = `<p class="search-hint">Start typing to search ${data.length} articles.</p>`; return; }
      const hits = rank(q), shown = hits.slice(0, 6);
      if (!shown.length) { results.innerHTML = `<p class="search-hint">Nothing found for \u201c${esc(q)}\u201d. Try a common name, a scientific name or a category.</p>`; return; }
      results.innerHTML = shown.map((r) => `<a class="result" href="${esc(r[3])}"><img src="${esc(r[6])}" alt="" width="56" height="56" loading="lazy" decoding="async"><span><strong>${mark(r[0], q)}</strong><small>${r[1] ? `<i>${mark(r[1], q)}</i> · ` : ''}${esc(r[2])}</small></span><span></span></a>`).join('')
        + `<a class="search-all" href="/search/?q=${encodeURIComponent(q)}">See all ${hits.length} result${hits.length === 1 ? '' : 's'} for \u201c${esc(q)}\u201d</a>`;
    };
    const open = (from) => {
      clearTimeout(closeTimer);
      modal.classList.remove('is-closing');
      opener = doc.activeElement;
      const was = modal.hidden;
      modal.hidden = false;
      root.classList.add('search-open');
      const panel = $('.search-panel', modal), fr = from && from.getBoundingClientRect ? from.getBoundingClientRect() : null;
      if (panel) panel.style.setProperty('--so', fr && fr.width ? `${fr.left + fr.width / 2 - panel.offsetLeft}px ${fr.top + fr.height / 2 - panel.offsetTop}px` : '50% 0');
      if (was && !reduced()) { modal.classList.remove('is-open'); void modal.offsetWidth; requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.add('is-open'))); } else modal.classList.add('is-open');
      setTimeout(() => input.focus({ preventScroll: true }), was && !reduced() ? 140 : 0);
      draw();
      load().then(draw).catch(() => { results.innerHTML = '<p class="search-hint">Search is not available right now. Try again in a moment.</p>'; });
    };
    const close = () => {
      if (modal.hidden || modal.classList.contains('is-closing')) return;
      modal.classList.remove('is-open'); modal.classList.add('is-closing');
      root.classList.remove('search-open');
      if (opener && opener.focus) opener.focus();
      closeTimer = setTimeout(() => { modal.hidden = true; modal.classList.remove('is-closing'); }, reduced() ? 0 : 300);
    };
    $$('[data-search-open]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); open(b); }));
    $$('[data-search-close]').forEach((b) => b.addEventListener('click', close));
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(draw, 80); });
    // a first touch or hover on the icon starts the download, so the list is ready when the pop-up opens
    $$('[data-search-open]').forEach((b) => ['pointerenter', 'focus'].forEach((ev) => b.addEventListener(ev, () => { load().catch(() => {}); }, { once: true })));
    modal.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        const f = $$('input, button, a[href]', modal).filter((n) => n.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = $$('.result, .search-all', results);
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(doc.activeElement);
        if (e.key === 'ArrowDown') items[(i + 1) % items.length].focus(); else if (i <= 0) input.focus(); else items[i - 1].focus();
      }
    });
    doc.addEventListener('keydown', (e) => {
      const a = doc.activeElement, typing = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (modal.hidden) open(); else close(); }
      else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
      else if (e.key === 'Escape') close();
    });
  })();

  /* ---------- search page ---------- */
  const out = $('#results');
  if (out) {
    const input = $('#q');
    const count = $('#count');
    const IUCN = { EX: ['Extinct', '#111'], EW: ['Extinct in the Wild', '#542344'], CR: ['Critically Endangered', '#cc3333'], EN: ['Endangered', '#cc6633'], VU: ['Vulnerable', '#cc9900'], NT: ['Near Threatened', '#7a8a1a'], LC: ['Least Concern', '#2e7d32'], DD: ['Data Deficient', '#6b6b6b'], NE: ['Not Evaluated', '#6b6b6b'] };
    let data = null, failed = false, urlTimer = 0;
    // rows shaped like .result, shown while the index downloads and a query is waiting
    const skeletonRows = (n = 6) => Array.from({ length: n }, (_, i) => `<div class="result result--skel" aria-hidden="true"><i class="skel skel--circle"></i><span><b class="skel skel--line" style="width:${[46, 38, 52, 34, 44, 40][i % 6]}%"></b><b class="skel skel--line skel--sm" style="width:${[28, 34, 24, 30, 26, 32][i % 6]}%"></b></span><i class="skel skel--pill"></i></div>`).join('');
    const showPending = () => { out.setAttribute('aria-busy', 'true'); out.innerHTML = skeletonRows(); count.textContent = 'Loading articles'; };
    const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const load = fetch('/search-index.json').then((r) => r.json()).then((rows) => {
      data = rows.map((r) => ({ r, title: norm(r[0]), sci: norm(r[1] || ''), cat: norm(r[2]), tags: norm(r[5] || '') }));
    }).catch(() => { failed = true; out.removeAttribute('aria-busy'); out.replaceChildren(); count.textContent = 'Search is not available right now. Try again in a moment.'; });
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const run = () => {
      const q = norm(input.value.trim());
      // the address bar follows the box only when the person pauses, so each keystroke is not counted as a page view by the analytics
      clearTimeout(urlTimer);
      urlTimer = setTimeout(() => { const url = new URL(location.href); q ? url.searchParams.set('q', input.value.trim()) : url.searchParams.delete('q'); history.replaceState(null, '', url); }, 1500);
      if (!data) { if (q && !failed) showPending(); return; }
      out.removeAttribute('aria-busy');
      if (!q) { out.replaceChildren(); count.textContent = ''; return; }
      const words = q.split(/\s+/);
      const hits = [];
      for (const d of data) {
        let score = 0;
        for (const w of words) {
          const s = d.title.startsWith(w) ? 12 : d.title.includes(' ' + w) ? 9 : d.title.includes(w) ? 7 : d.sci.includes(w) ? 6 : d.tags.includes(w) ? 3 : d.cat.includes(w) ? 2 : 0;
          if (!s) { score = 0; break; }
          score += s;
        }
        if (score) hits.push([score, d.r]);
      }
      hits.sort((a, b) => b[0] - a[0] || a[1][0].length - b[1][0].length);
      const shown = hits.slice(0, 60);
      count.textContent = hits.length ? `${hits.length} result${hits.length === 1 ? '' : 's'}${hits.length > shown.length ? `, showing the best ${shown.length}` : ''}` : '';
      out.innerHTML = shown.length
        ? shown.map(([, r]) => `<a class="result" href="${esc(r[3])}"><img src="${esc(r[6])}" alt="" width="56" height="56" loading="lazy" decoding="async"><span><strong>${esc(r[0])}</strong><small>${r[1] ? `<i>${esc(r[1])}</i> · ` : ''}${esc(r[2])}</small></span>${r[4] && IUCN[r[4]] ? `<span class="result__status" style="--c:${IUCN[r[4]][1]}" title="${IUCN[r[4]][0]}">${r[4]}</span>` : '<span></span>'}</a>`).join('')
        : `<p class="empty">Nothing found for “${esc(input.value.trim())}”. Try a common name, a scientific name or a category.</p>`;
      watchImages(out);
    };
    if (matchMedia('(pointer: fine)').matches) input.focus();
    const q0 = new URL(location.href).searchParams.get('q');
    if (q0) { input.value = q0; showPending(); }
    load.then(run);
    input.addEventListener('input', run);
    $('form.search').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  }

  // ---- the Follow along scene (home page): its panels rise in the first time it comes into view ----
  // The panels are hidden only by a class this script sets, and only when it can also take it away again, so nothing stays hidden
  // without the script, on lite connections, for reduced motion, or when the scene is already on screen.
  (function () {
    const scene = $('[data-follow-scene]');
    if (!scene || lite || reduceMotion.matches || !('IntersectionObserver' in window)) return;
    if (scene.getBoundingClientRect().top < innerHeight) return;
    const show = () => { scene.classList.remove('is-waiting'); io.disconnect(); };
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) show(); }, { threshold: 0.15 });
    scene.classList.add('is-waiting');
    io.observe($('.follow__inner', scene) || scene);   // the panels themselves: on a phone they sit below the photograph
    scene.addEventListener('focusin', show, { once: true });   // a keyboard can reach a field before the scene has scrolled far enough
  })();

  // ---- newsletter: the sign-up form, and the /newsletter/ page that the links in our emails open ----
  // The Worker in newsletter-worker/ keeps the list and sends the emails; the site itself stays static.
  (() => {
    const say = {
      email: 'Email looks incorrect.',
      rate: 'Too many tries. Try again in an hour.',
      busy: 'Too many sign-ups today. Try again tomorrow.',
      off: 'Sign-up is not available right now.',
      fail: 'Could not sign you up right now. Try again later.',
      check: 'The security check did not finish. Please try again.',
    };

  /* ---------- Cloudflare Turnstile: a free, cookie-less check that a person is posting. The script loads only when someone starts typing. ---------- */
  var tsApi = null;
  function tsLoad() {
    if (tsApi) return tsApi;
    tsApi = new Promise(function (ok, no) {
      if (window.turnstile) return ok(window.turnstile);
      var s = doc.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
      s.onload = function () { ok(window.turnstile); }; s.onerror = function () { tsApi = null; no(new Error('check')); };
      doc.head.appendChild(s);
    });
    return tsApi;
  }
  // returns { prepare(), token(), reset() } for one form; the widget stays invisible unless Cloudflare needs to ask something
  function tsFor(form, siteKey) {
    var box = null, id = null, tok = '', waiters = [];
    function done(t) { tok = t || ''; if (tok) waiters.splice(0).forEach(function (w) { w(tok); }); }
    function prepare() {
      if (!siteKey || id !== null) return;
      id = -1;
      tsLoad().then(function (t) {
        box = doc.createElement('div'); box.className = 'ts-box'; form.appendChild(box);
        id = t.render(box, { sitekey: siteKey, appearance: 'interaction-only', callback: done, 'expired-callback': function () { tok = ''; }, 'error-callback': function () { tok = ''; } });
      }, function () { id = null; });
    }
    function token() {
      if (!siteKey) return Promise.resolve('');
      prepare();
      if (tok) return Promise.resolve(tok);
      return new Promise(function (ok, no) { waiters.push(ok); setTimeout(function () { no(new Error('check')); }, 20000); });
    }
    function reset() { tok = ''; try { if (window.turnstile && typeof id === 'string') window.turnstile.reset(id); } catch (e) { /* the next try renders again */ } }
    form.addEventListener('focusin', prepare, { once: true });
    form.addEventListener('pointerdown', prepare, { once: true });
    return { prepare: prepare, token: token, reset: reset };
  }
    const call = async (endpoint, path, data) => {
      try {
        const r = await fetch(endpoint + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        let j = {}; try { j = await r.json(); } catch (e) { /* no body */ }
        return { status: r.status, ...j };
      } catch (e) { return { status: 0, error: 'net' }; }
    };
    $$('form[data-newsletter]').forEach((form) => {
      const endpoint = form.dataset.endpoint;
      const msg = $('.nl__msg', form);
      const input = $('.nl__input', form);
      const btn = $('.nl__btn', form);
      const set = (state, text) => { form.dataset.state = state; msg.textContent = text || ''; };
      const check = tsFor(form, form.dataset.ts || '');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!endpoint || form.dataset.state === 'sending') return;
        const email = input.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { set('error', say.email); input.focus(); return; }
        set('sending', 'Sending…'); btn.disabled = true;
        let tt = '';
        try { tt = await check.token(); } catch (err) { btn.disabled = false; set('error', say.check); return; }
        const r = await call(endpoint, '/v1/subscribe', { email, website: $('.nl__hp', form).value, tt });
        check.reset();
        btn.disabled = false;
        if (r.ok) { set('sent', 'Check your inbox. We sent a link to confirm your address.'); doc.dispatchEvent(new CustomEvent('wu:subscribed')); return; }
        set('error', r.error === 'email' ? say.email : say[r.error] || say.fail);
      });
      input.addEventListener('input', () => { if (form.dataset.state === 'error') set('idle', ''); });
    });

    const page = $('[data-nl-page]');
    if (!page) return;
    const title = $('[data-nl-title]', page), text = $('[data-nl-text]', page), signup = $('[data-nl-signup]', page);
    const show = (t, p) => { title.textContent = t; text.textContent = p; };
    addEventListener('hashchange', () => { if (/^#[cu]=/.test(location.hash)) location.reload(); });   // a second email link opened in this same tab
    const code = /^#([cu])=([\w.-]+)$/.exec(location.hash);
    history.replaceState(null, '', location.pathname);          // the code leaves the address bar and the history
    const endpoint = ($('form[data-newsletter]', page) || {}).dataset && $('form[data-newsletter]', page).dataset.endpoint;
    if (!code) {
      show('Subscribe to our newsletter', 'Get an email when new articles are published, at most once a day.');
      signup.hidden = false;
      doc.addEventListener('wu:subscribed', () => { show('Check your inbox', 'We sent a link to confirm your address.'); });
      return;
    }
    if (!endpoint) { show('Not available', 'This page cannot reach the newsletter service right now.'); return; }
    show(code[1] === 'c' ? 'Confirming…' : 'Unsubscribing…', 'One moment.');
    call(endpoint, code[1] === 'c' ? '/v1/confirm' : '/v1/unsubscribe', { token: code[2] }).then((r) => {
      if (code[1] === 'c' && r.ok) show('You are subscribed', 'Thanks for confirming. We will email you when new articles are published.');
      else if (code[1] === 'c' && r.state === 'gone') { show('You unsubscribed earlier', 'To get the emails again, sign up below.'); signup.hidden = false; }
      else if (code[1] === 'u' && r.ok) { show('You are unsubscribed', 'We will not email you again. Changed your mind? Sign up again below.'); signup.hidden = false; }
      else if (r.status === 400) show('Link is invalid or expired', 'Ask for a new link by signing up again.'), (signup.hidden = false);
      else show('Something went wrong', 'Try the link again in a few minutes.');
    });
  })();
})();
