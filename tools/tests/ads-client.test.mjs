// js/ads.js in a small stand-in for the browser: nothing loads before Accept, one unit per screen, one banner at a time,
// the network's own tag, empty slots removed, no start while prerendered, and the cookie notice of a site that has none.
//   node --no-warnings --test tools/tests/ads-client.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// the same test file serves both sites: Mayobe Bros keeps the script in js/, Wildlife Universe in src/js/
const FILE = [path.resolve(HERE, '..', '..', 'js', 'ads.js'), path.resolve(HERE, '..', '..', 'src', 'js', 'ads.js')].find((f) => fs.existsSync(f));
const SRC = fs.readFileSync(FILE, 'utf8');

const K1 = '0123456789abcdef0123456789abcdef', K2 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', K3 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const HOST = 'www.highperformanceformat.com';
const AB = (key, size, host = HOST) => `adsterra:banner:${host}:${key}:${size}`;
const AN = (key) => `adsterra:native:native.example.com:${key}`;
const CB = (zone, size) => `adcash:banner:${zone}:${size}`;
const CONSENT_KEY = 'site-cookie-consent';

function browser({ stored = {}, wide = false, screen = 390, prerendering = false, visibility = 'visible', observer = true, attrs = {}, storageBlocked = false } = {}) {
  const timers = [];
  let now = 0;
  const state = { prerendering, visibility };
  class El {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.parentNode = null; this.style = {}; this.hidden = false; this.listeners = {}; this.classes = new Set(); this.clientWidth = 0; this.textContent = ''; this.id = ''; }
    get classList() { const c = this.classes; return { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x) }; }
    set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get className() { return [...this.classes].join(' '); }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    hasAttribute(k) { return k in this.attrs; }
    appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); if (c.tagName === 'SCRIPT') scripts.push(c); return c; }
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
    click() { for (const f of this.listeners.click || []) f({ target: this, preventDefault() {} }); }
    closest(sel) { const a = /^\[([a-z-]+)\]$/.exec(sel)[1]; for (let n = this; n; n = n.parentNode) if (n.hasAttribute && n.hasAttribute(a)) return n; return null; }
    focus() { this.focused = true; }
    get inPage() { for (let n = this; n; n = n.parentNode) if (n === body || n === head) return true; return false; }
  }
  const scripts = [];
  const head = new El('head'), body = new El('body');
  const walk = (root, fn) => { for (const c of root.children) { if (c instanceof El) { fn(c); walk(c, fn); } } };
  const me = new El('script');
  me.attrs = { 'data-consent-key': CONSENT_KEY, 'data-consent-event': 'mb:consent', 'data-content-event': 'mb:content', ...attrs };
  for (const k of Object.keys(me.attrs)) if (me.attrs[k] === null) delete me.attrs[k];
  const docListeners = {};
  const document = {
    currentScript: me, head, body, documentElement: { clientWidth: screen },
    get prerendering() { return state.prerendering; },
    get visibilityState() { return state.visibility; },
    createElement: (t) => new El(t),
    createTextNode: (text) => ({ nodeType: 3, text }),
    getElementById: (id) => { let hit = null; for (const r of [head, body]) walk(r, (n) => { if (!hit && n.id === id) hit = n; }); return hit; },
    querySelectorAll: (sel) => { assert.equal(sel, '[data-ads-slot]'); const out = []; walk(body, (n) => { if (n.hasAttribute('data-ads-slot')) out.push(n); }); return out; },
    addEventListener: (t, f) => { (docListeners[t] = docListeners[t] || []).push(f); },
    removeEventListener: (t, f) => { docListeners[t] = (docListeners[t] || []).filter((x) => x !== f); },
  };
  const fire = (t, e = {}) => { for (const f of [...(docListeners[t] || [])]) f(e); };
  const store = { ...stored };
  const observed = new Set();
  let ioCallback = null, ioOptions = null;
  class IO { constructor(cb, opts) { ioCallback = cb; ioOptions = opts; } observe(el) { observed.add(el); } unobserve(el) { observed.delete(el); } }
  const window = {
    localStorage: {
      getItem: (k) => { if (storageBlocked) throw new Error('blocked'); return k in store ? store[k] : null; },
      setItem: (k, v) => { if (storageBlocked) throw new Error('blocked'); store[k] = String(v); },
      removeItem: (k) => { if (storageBlocked) throw new Error('blocked'); delete store[k]; },
    },
    matchMedia: (q) => { assert.equal(q, '(min-width: 800px)'); return { matches: wide }; },
  };
  if (observer) window.IntersectionObserver = IO;
  const setTimeoutFake = (fn, ms) => { timers.push({ at: now + (ms || 0), fn }); };
  const tick = (ms) => {
    const end = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      now = due.at;
      due.fn();
    }
    now = end;
  };
  const slot = (name, { phone, desktop, room = 0, parent = body } = {}) => {
    const s = new El('div');
    s.className = `ad-slot ad-slot--${name}`;
    s.setAttribute('data-ads-slot', name);
    if (phone) s.setAttribute('data-phone', phone);
    if (desktop) s.setAttribute('data-desktop', desktop);
    s.hidden = true;
    const label = new El('span'); label.className = 'ad-slot__label';
    const box = new El('div'); box.className = 'ad-slot__box';
    s.children.push(label, box); label.parentNode = s; box.parentNode = s;
    const holder = new El('div'); holder.clientWidth = room; parent.appendChild(holder);
    holder.appendChild(s);
    s.box = box;
    return s;
  };
  const run = () => { vm.runInNewContext(SRC, { window, document, setTimeout: setTimeoutFake }, { filename: FILE }); };
  const come = (...els) => ioCallback(els.map((target) => ({ target, isIntersecting: true })));
  // what a network script does when it arrives: Adsterra's invoke.js reads atOptions, deletes it, and puts a frame beside itself
  const arrive = (script, { fill = true } = {}) => {
    if (/invoke\.js$/.test(script.src) && !script.attrs.async) { script.saw = { ...window.atOptions }; delete window.atOptions; }
    if (fill && script.parentNode && script.parentNode !== head && script.parentNode !== body) {
      const container = script.parentNode.children.find((c) => /^container-/.test(c.id));
      (container || script.parentNode).appendChild(new El(container ? 'a' : 'iframe'));
    }
    if (script.onload) script.onload();
  };
  return { window, document, head, body, me, store, scripts, observed, slot, run, tick, fire, come, arrive, state, El, get io() { return ioOptions; }, timers };
}
const srcs = (b) => b.scripts.map((s) => s.src);

test('nothing of a network is requested before the reader accepted: no choice yet, or "rejected"', () => {
  for (const stored of [{}, { [CONSENT_KEY]: 'rejected' }, { [CONSENT_KEY]: 'yes' }, { 'another-key': 'accepted' }]) {
    const b = browser({ stored, attrs: { 'data-auto-popunder': `adsterra:popunder:pop.example.com:ab/cd/ef/${K1}.js`, 'data-auto-autotag': 'adcash:autotag:abc1defg23' } });
    const s1 = b.slot('postTop', { phone: AB(K1, '320x50') }), s2 = b.slot('postText', { phone: CB('1234567', '300x250') });
    b.run();
    b.tick(60000);
    assert.deepEqual(b.scripts, [], JSON.stringify(stored));
    assert.equal(b.window.atOptions, undefined);
    assert.equal(s1.hidden && s2.hidden, true, 'the slots stay hidden');
    assert.ok(s1.inPage && s2.inPage);
    assert.equal(b.observed.size, 0);
    assert.equal(b.head.children.length + b.body.children.filter((c) => c.tagName === 'SCRIPT').length, 0);
  }
});

test('accepted: the first slot starts at once with the network\'s own tag; the others wait, taking no room, until the reader is near', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' } });
  const s1 = b.slot('postTop', { phone: AB(K1, '320x50'), desktop: AB(K2, '728x90') });
  const s2 = b.slot('postText', { phone: AB(K2, '300x250') });
  const s3 = b.slot('postEnd', { phone: AB(K3, '300x250') });
  b.run();
  assert.deepEqual(srcs(b), [`//${HOST}/${K1}/invoke.js`]);
  assert.deepEqual(JSON.parse(JSON.stringify(b.window.atOptions)), { key: K1, format: 'iframe', height: 50, width: 320, params: {} });
  const sc = b.scripts[0];
  assert.equal(sc.parentNode, s1.box, 'the script stands inside the slot, where the tag would be pasted');
  assert.equal(sc.type, 'text/javascript');
  assert.deepEqual(sc.attrs, {}, 'no attribute the tag does not have');
  assert.equal(s1.hidden, false);
  assert.deepEqual([s1.box.style.width, s1.box.style.minHeight], ['320px', '50px'], 'the banner\'s own size is reserved, so the page moves once');
  assert.equal(s1.classList.contains('is-filled'), false, 'the label waits for the ad');
  for (const s of [s2, s3]) { assert.equal(s.hidden, false); assert.ok(s.classList.contains('is-armed')); assert.equal(s.box.children.length, 0); assert.ok(b.observed.has(s)); }
  assert.equal(b.io.rootMargin, '100% 0px', 'about one screen ahead');
  b.arrive(sc);
  b.tick(600);
  assert.ok(s1.classList.contains('is-filled'));
  assert.deepEqual(JSON.parse(JSON.stringify(sc.saw)), { key: K1, format: 'iframe', height: 50, width: 320, params: {} });
  assert.equal(b.scripts.length, 1, 'the others still wait for the reader');
});

test('banners load strictly one after another: the next atOptions is set only after the previous script answered', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' } });
  const s1 = b.slot('postTop', { phone: AB(K1, '320x50') }), s2 = b.slot('postText', { phone: AB(K2, '300x250') }), s3 = b.slot('postText', { phone: AB(K3, '300x250') });
  b.run();
  b.come(s2, s3);
  assert.equal(b.scripts.length, 1, 'the second waits although the reader is already there');
  assert.equal(b.window.atOptions.key, K1);
  assert.equal(b.observed.size, 0);
  b.tick(1000);
  assert.equal(b.scripts.length, 1);
  b.arrive(b.scripts[0]);
  assert.equal(b.scripts.length, 1, 'not in the same breath');
  b.tick(60);
  assert.equal(b.scripts.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(b.window.atOptions)), { key: K2, format: 'iframe', height: 250, width: 300, params: {} });
  assert.equal(b.scripts[1].parentNode, s2.box);
  assert.equal(s2.classList.contains('is-armed'), false);
  b.arrive(b.scripts[1]);
  b.tick(60);
  assert.equal(b.scripts.length, 3);
  assert.equal(b.window.atOptions.key, K3);
  b.arrive(b.scripts[2]);
  assert.deepEqual(b.scripts.map((s) => s.saw.key), [K1, K2, K3], 'each script read its own options');
  b.tick(20000);
  for (const s of [s1, s2, s3]) assert.ok(s.inPage && s.classList.contains('is-filled'));
});

test('one slow or failing banner never blocks the rest', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false }); // no IntersectionObserver: all slots queue at once
  const s1 = b.slot('postTop', { phone: AB(K1, '320x50') }), s2 = b.slot('postText', { phone: AB(K2, '300x250') }), s3 = b.slot('postEnd', { phone: AB(K3, '300x250') });
  b.run();
  assert.equal(b.scripts.length, 1);
  b.tick(3900);
  assert.equal(b.scripts.length, 1, 'still within its time');
  b.tick(200);
  assert.equal(b.scripts.length, 2, 'the silent one is passed after four seconds');
  b.scripts[1].onerror();
  assert.equal(s2.inPage, false, 'a script the browser could not load (an ad blocker): the slot goes at once');
  assert.equal(b.scripts.length, 3, 'and the next starts');
  b.arrive(b.scripts[2]);
  b.tick(20000);
  assert.equal(s1.inPage, false, 'nothing came for the first: removed, no gap and no lonely label');
  assert.ok(s3.inPage && s3.classList.contains('is-filled'));
});

test('a slot that stays empty is removed; one that was filled late is kept', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false });
  const empty = b.slot('postTop', { phone: AB(K1, '320x50') }), late = b.slot('postEnd', { phone: AB(K2, '300x250') });
  b.run();
  b.arrive(b.scripts[0], { fill: false });
  b.tick(100);
  b.arrive(b.scripts[1], { fill: false });
  b.tick(5000);
  assert.ok(empty.inPage && late.inPage, 'still within the nine seconds');
  late.box.appendChild(new b.El('iframe'));
  b.tick(5000);
  assert.equal(empty.inPage, false);
  assert.ok(late.inPage && late.classList.contains('is-filled') && !late.classList.contains('is-loading'));
});

test('phone or desktop, never both: the screen decides which unit a slot runs', () => {
  for (const wide of [false, true]) {
    const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, wide, screen: wide ? 1280 : 390, observer: false });
    const both = b.slot('postTop', { phone: AB(K1, '320x50'), desktop: AB(K2, '728x90') });
    const side = b.slot('postSide', { desktop: AB(K3, '160x600') });
    b.run();
    b.arrive(b.scripts[0]); b.tick(100);
    for (const s of b.scripts.slice(1)) { b.arrive(s); b.tick(100); }
    assert.deepEqual(srcs(b), wide ? [`//${HOST}/${K2}/invoke.js`, `//${HOST}/${K3}/invoke.js`] : [`//${HOST}/${K1}/invoke.js`]);
    assert.equal(both.box.style.width, wide ? '728px' : '320px');
    assert.equal(side.inPage, wide, 'a sidebar slot has nothing for phones: it is removed there');
    assert.equal(b.scripts.filter((s) => s.parentNode === both.box).length, 1);
  }
});

test('a fixed banner never overflows: 320 px fits a 320 px screen through the gutters; a desktop unit too wide for its column gives way to the phone unit', () => {
  const phone = browser({ stored: { [CONSENT_KEY]: 'accepted' }, screen: 320, observer: false });
  const a = phone.slot('postTop', { phone: AB(K1, '320x50'), room: 288 }), t = phone.slot('postText', { phone: AB(K2, '300x250'), room: 288 });
  phone.run();
  assert.ok(a.inPage && t.inPage);
  assert.equal(a.box.style.width, '320px');
  const tiny = browser({ stored: { [CONSENT_KEY]: 'accepted' }, screen: 280, observer: false });
  const gone = tiny.slot('postTop', { phone: AB(K1, '320x50'), room: 248 });
  tiny.run();
  assert.equal(gone.inPage, false, 'narrower than the banner: nothing rather than a sideways scroll');
  assert.deepEqual(tiny.scripts, []);
  const tablet = browser({ stored: { [CONSENT_KEY]: 'accepted' }, wide: true, screen: 820, observer: false });
  const narrowCol = tablet.slot('postText', { phone: AB(K1, '300x250'), desktop: AB(K2, '468x60'), room: 400 });
  const noPhone = tablet.slot('postSide', { desktop: AB(K3, '300x250'), room: 200 });
  tablet.run();
  assert.deepEqual(srcs(tablet), [`//${HOST}/${K1}/invoke.js`]);
  assert.equal(narrowCol.box.style.width, '300px');
  assert.equal(noPhone.inPage, false);
});

test('Adsterra native banner: its script with async and data-cfasync, then its container; the same unit only once a page', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false });
  const n1 = b.slot('postEnd', { phone: AN(K1) }), n2 = b.slot('pageEnd', { phone: AN(K1) });
  b.run();
  const sc = b.scripts[0];
  assert.equal(sc.src, `//native.example.com/${K1}/invoke.js`);
  assert.deepEqual(sc.attrs, { async: 'async', 'data-cfasync': 'false' });
  assert.deepEqual(n1.box.children.map((c) => [c.tagName, c.id]), [['SCRIPT', ''], ['DIV', `container-${K1}`]]);
  assert.equal(b.window.atOptions, undefined, 'a native banner has no atOptions');
  assert.equal(n1.box.style.width, undefined, 'it takes the width of its column');
  b.arrive(sc);
  b.tick(100);
  assert.equal(n2.inPage, false, 'two containers with one id would break the page');
  assert.equal(b.scripts.length, 1);
  b.tick(20000);
  assert.ok(n1.inPage && n1.classList.contains('is-filled'));
});

test('Adcash banner: the library once, in the head, then aclib.runBanner with the zone and this slot', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false });
  const c1 = b.slot('postText', { phone: CB('1234567', '300x250') }), c2 = b.slot('postEnd', { phone: CB('7654321', '320x50') });
  b.run();
  assert.deepEqual(srcs(b), ['//acscdn.com/script/aclib.js']);
  const lib = b.scripts[0];
  assert.equal(lib.parentNode, b.head);
  assert.equal(lib.id, 'aclib');
  assert.equal(lib.type, 'text/javascript');
  const calls = [];
  b.window.aclib = { runBanner: (o) => { calls.push({ ...o }); b.document.getElementById(o.renderIn.slice(1)).appendChild(new b.El('iframe')); } };
  lib.onload();
  b.tick(100);
  assert.deepEqual(calls, [{ zoneId: '1234567', renderIn: '#ad-box-1' }, { zoneId: '7654321', renderIn: '#ad-box-2' }]);
  assert.equal(c1.box.id, 'ad-box-1');
  assert.equal(b.scripts.length, 1, 'the library is asked for once');
  b.tick(20000);
  assert.ok(c1.inPage && c2.inPage && c1.classList.contains('is-filled'));
  // the library never comes: the slots go
  const f = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false });
  const x = f.slot('postText', { phone: CB('1234567', '300x250') });
  f.run();
  f.scripts[0].onerror();
  assert.equal(x.inPage, false);
});

test('automatic formats: Popunder in the head, Social Bar at the end of the body, AutoTag through the library; all after Accept', () => {
  const attrs = { 'data-auto-popunder': `adsterra:popunder:pop.example.com:ab/cd/ef/${K1}.js`, 'data-auto-socialbar': `adsterra:socialbar:bar.example.com:12/34/56/${K2}.js`, 'data-auto-autotag': 'adcash:autotag:abc1defg23' };
  const b = browser({ attrs });
  b.slot('postTop', { phone: AB(K3, '320x50') });
  b.run();
  b.tick(5000);
  assert.deepEqual(b.scripts, [], 'nothing before Accept');
  b.store[CONSENT_KEY] = 'accepted';
  b.fire('mb:consent', { detail: 'accepted' });
  const pop = b.scripts.find((s) => /pop\.example/.test(s.src)), bar = b.scripts.find((s) => /bar\.example/.test(s.src)), lib = b.scripts.find((s) => s.id === 'aclib');
  assert.equal(pop.src, `//pop.example.com/ab/cd/ef/${K1}.js`);
  assert.equal(pop.parentNode, b.head);
  assert.equal(bar.src, `//bar.example.com/12/34/56/${K2}.js`);
  assert.equal(bar.parentNode, b.body);
  assert.equal(b.body.lastElementChild, bar);
  for (const s of [pop, bar]) { assert.equal(s.type, 'text/javascript'); assert.deepEqual(s.attrs, {}); }
  const calls = [];
  b.window.aclib = { runAutoTag: (o) => calls.push(['autotag', { ...o }]) };
  lib.onload();
  assert.deepEqual(calls, [['autotag', { zoneId: 'abc1defg23' }]]);
  assert.equal(b.scripts.filter((s) => /pop\.example|bar\.example/.test(s.src)).length, 2, 'one of each a page');

  const c = browser({ stored: { [CONSENT_KEY]: 'accepted' }, attrs: { 'data-auto-popunder': 'adcash:pop:7654321', 'data-auto-socialbar': 'adcash:inpagepush:7654322:3' } });
  c.run();
  const got = [];
  c.window.aclib = { runPop: (o) => got.push(['pop', { ...o }]), runInPagePush: (o) => got.push(['push', { ...o }]) };
  c.scripts[0].onload();
  assert.deepEqual(got, [['pop', { zoneId: '7654321' }], ['push', { zoneId: '7654322', maxAds: 3 }]]);
  assert.equal(c.scripts.length, 1);
});

test('what the page carries is checked again: a value that is not exactly a unit loads nothing', () => {
  const bad = [
    'adsterra:banner:evil.example/x:' + K1 + ':300x250', `adsterra:banner:EVIL.example:${K1}:300x250`, `adsterra:banner:127.0.0.1:${K1}:300x250`, `adsterra:banner:${HOST}:${K1.toUpperCase()}:300x250`,
    `adsterra:banner:${HOST}:${K1}:301x250`, `adsterra:banner:${HOST}:${K1}:300x250:extra`, `adsterra:banner:${HOST}:${K1}`, `adsense:banner:${HOST}:${K1}:300x250`, 'javascript:alert(1)',
    `adsterra:native:${HOST}:${K1}:300x250`, 'adcash:banner:abc:300x250', 'adcash:banner:1234567:9x9', `adsterra:popunder:${HOST}:ab/cd/ef/${K1}.js`, '', ':::::',
  ];
  for (const spec of bad) {
    const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, observer: false });
    const s = b.slot('postTop', { phone: spec });
    b.run();
    b.tick(20000);
    assert.deepEqual(b.scripts, [], spec);
    assert.equal(s.inPage, false, `${spec}: removed`);
    assert.equal(b.window.atOptions, undefined);
  }
  const autos = [
    ['data-auto-popunder', `adsterra:socialbar:pop.example.com:ab/cd/ef/${K1}.js`], ['data-auto-popunder', `adsterra:popunder:pop.example.com:../cd/ef/${K1}.js`], ['data-auto-popunder', `adsterra:popunder:pop.example.com:8080:ab/cd/ef/${K1}.js`],
    ['data-auto-socialbar', `adsterra:popunder:pop.example.com:ab/cd/ef/${K1}.js`], ['data-auto-autotag', 'adcash:autotag:ABC1DEFG23'], ['data-auto-autotag', 'adcash:pop:7654321'], ['data-auto-popunder', 'adcash:autotag:abc1defg23'],
    ['data-auto-socialbar', 'adcash:inpagepush:7654321:x'], ['data-auto-popunder', 'https://evil.example/x.js'],
  ];
  for (const [k, v] of autos) {
    const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, attrs: { [k]: v } });
    b.run();
    b.tick(20000);
    assert.deepEqual(b.scripts, [], `${k}=${v}`);
  }
});

test('the site\'s cookie notice: Accept starts the ads on the page that is open; a later "no" stops every load that has not begun', () => {
  const b = browser();
  const s1 = b.slot('postTop', { phone: AB(K1, '320x50') }), s2 = b.slot('postText', { phone: AB(K2, '300x250') }), s3 = b.slot('postEnd', { phone: AB(K3, '300x250') });
  b.run();
  b.fire('mb:consent', { detail: 'accepted' });
  assert.deepEqual(b.scripts, [], 'the event alone is not enough: the stored choice must say accepted');
  b.store[CONSENT_KEY] = 'accepted';
  b.fire('mb:consent', { detail: 'accepted' });
  assert.equal(b.scripts.length, 1);
  b.come(s2, s3);
  b.store[CONSENT_KEY] = 'rejected';
  b.fire('mb:consent', { detail: 'rejected' });
  b.arrive(b.scripts[0]);
  b.tick(30000);
  assert.equal(b.scripts.length, 1, 'no new load after the reader said no');
  assert.equal(s2.box.children.length + s3.box.children.length, 0);
  // and the next page reads the stored choice
  const next = browser({ stored: { [CONSENT_KEY]: 'rejected' } });
  next.slot('postTop', { phone: AB(K1, '320x50') });
  next.run();
  next.tick(30000);
  assert.deepEqual(next.scripts, []);
  assert.ok(s1.inPage);
});

test('ads never start in a page that is only prerendered, or in a tab the reader has not opened', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' }, prerendering: true, attrs: { 'data-auto-autotag': 'adcash:autotag:abc1defg23' } });
  const s = b.slot('postTop', { phone: AB(K1, '320x50') });
  b.run();
  b.tick(60000);
  assert.deepEqual(b.scripts, [], 'prerendered by a hover: nothing');
  assert.equal(s.hidden, true);
  b.state.prerendering = false;
  b.fire('prerenderingchange');
  assert.equal(b.scripts.length, 2, 'opened: the first slot and the library start');

  const h = browser({ stored: { [CONSENT_KEY]: 'accepted' }, visibility: 'hidden' });
  h.slot('postTop', { phone: AB(K1, '320x50') });
  h.run();
  h.tick(60000);
  assert.deepEqual(h.scripts, []);
  h.fire('visibilitychange');
  assert.deepEqual(h.scripts, [], 'still hidden');
  h.state.visibility = 'visible';
  h.fire('visibilitychange');
  assert.equal(h.scripts.length, 1);
  h.fire('visibilitychange');
  assert.equal(h.scripts.length, 1, 'once');
});

test('after part of the page was swapped in place, new slots are picked up; before Accept they are not', () => {
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' } });
  b.slot('listTop', { phone: AB(K1, '320x50') });
  b.run();
  b.arrive(b.scripts[0]);
  b.tick(100);
  const fresh = b.slot('listEnd', { phone: AB(K2, '300x250') });
  b.fire('mb:content', { detail: {} });
  assert.ok(b.observed.has(fresh) && fresh.classList.contains('is-armed'));
  b.come(fresh);
  assert.equal(b.scripts.length, 2);
  b.fire('mb:content', {});
  assert.equal(b.scripts.length, 2, 'a slot is handled once');
  const off = browser();
  off.run();
  off.slot('listTop', { phone: AB(K1, '320x50') });
  off.fire('mb:content', {});
  assert.deepEqual(off.scripts, []);
});

/* ------------------------------------------------------------------ the notice this script shows on a site that has none */
const NOTICE = { 'data-consent-event': null, 'data-content-event': null, 'data-notice': '', 'data-cookie-href': '/legal/cookies/', 'data-privacy-href': '/legal/privacy/' };
const noticeOf = (b) => b.document.getElementById('ads-consent');
const textOf = (el) => [el.textContent, ...el.children.map((c) => (c.children ? textOf(c) : c.text || ''))].join('');

test('own notice: shown only when no choice is stored, with Decline, Accept and both policy links; nothing loads while it waits', () => {
  const b = browser({ attrs: NOTICE });
  const s = b.slot('postTop', { phone: AB(K1, '320x50') });
  b.run();
  assert.equal(noticeOf(b), null, 'not in the first second');
  b.tick(1300);
  const n = noticeOf(b);
  assert.ok(n && n.parentNode === b.body);
  assert.equal(n.attrs.role, 'region');
  assert.match(textOf(n), /advertis/i);
  assert.match(textOf(n), /If you decline, no advertising code is loaded/);
  const buttons = [], links = [];
  const walk = (el) => { for (const c of el.children) { if (!c.tagName) continue; if (c.tagName === 'BUTTON') buttons.push(c); if (c.tagName === 'A') links.push(c); walk(c); } };
  walk(n);
  assert.deepEqual(buttons.map((x) => [x.textContent, x.type]), [['Decline', 'button'], ['Accept', 'button']]);
  assert.deepEqual(links.map((x) => [x.textContent, x.attrs.href]), [['Cookie policy', '/legal/cookies/'], ['Privacy policy', '/legal/privacy/']]);
  b.tick(60000);
  assert.deepEqual(b.scripts, []);
  buttons[1].click();
  assert.equal(b.store[CONSENT_KEY], 'accepted');
  assert.equal(noticeOf(b), null);
  assert.equal(b.scripts.length, 1, 'Accept starts the ads on this page');
  assert.equal(s.hidden, false);
});

test('own notice: Decline is remembered and loads nothing; a stored choice shows no notice; the footer link opens it again', () => {
  const b = browser({ attrs: NOTICE });
  b.slot('postTop', { phone: AB(K1, '320x50') });
  const link = new b.El('button'); link.setAttribute('data-cookie-choices', ''); b.body.appendChild(link);
  b.run();
  b.tick(1300);
  const decline = noticeOf(b).children[0].children[2].children[0];
  assert.equal(decline.textContent, 'Decline');
  decline.click();
  assert.equal(b.store[CONSENT_KEY], 'rejected');
  assert.equal(noticeOf(b), null);
  b.tick(60000);
  assert.deepEqual(b.scripts, []);
  // "Cookie choices" in the footer: the choice is cleared and the notice comes back, with focus
  let prevented = false;
  b.fire('click', { target: link, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(CONSENT_KEY in b.store, false);
  assert.ok(noticeOf(b) && noticeOf(b).focused);
  b.fire('click', { target: link, preventDefault() {} });
  assert.equal(b.body.children.filter((c) => c.id === 'ads-consent').length, 1, 'one notice at a time');
  noticeOf(b).children[0].children[2].children[1].click();
  assert.equal(b.scripts.length, 1);
  b.fire('click', { target: b.body, preventDefault() { throw new Error('a click elsewhere is left alone'); } });

  for (const choice of ['accepted', 'rejected']) {
    const again = browser({ attrs: NOTICE, stored: { [CONSENT_KEY]: choice } });
    again.run();
    again.tick(60000);
    assert.equal(noticeOf(again), null, `${choice}: no notice on the next page`);
  }
  const pre = browser({ attrs: NOTICE, prerendering: true });
  pre.run();
  pre.tick(60000);
  assert.equal(noticeOf(pre), null, 'no notice in a prerendered page');
  const mb = browser();
  mb.run();
  mb.tick(60000);
  assert.equal(noticeOf(mb), null, 'a site with its own notice gets none from this script');
});

test('own notice: with storage blocked the choice still holds for the page that is open', () => {
  const b = browser({ attrs: NOTICE, storageBlocked: true });
  b.slot('postTop', { phone: AB(K1, '320x50') });
  b.run();
  b.tick(1300);
  noticeOf(b).children[0].children[2].children[1].click();
  assert.equal(b.scripts.length, 1);
});

test('the script itself: no HTML strings, no document.write, no eval, no frame of ours, one global flag', () => {
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|createElement\('iframe'\)|srcdoc/);
  assert.doesNotMatch(code, /https?:\/\//, 'every address is the tag\'s own //host/path');
  assert.doesNotMatch(code, /\/\*/, 'no slash-star outside the comments (the Wildlife build strips comments by line)');
  const b = browser({ stored: { [CONSENT_KEY]: 'accepted' } });
  b.slot('postTop', { phone: AB(K1, '320x50') });
  b.run();
  b.run();
  assert.equal(b.scripts.length, 1, 'loaded twice by mistake, it runs once');
  const none = browser();
  none.document.currentScript = null;
  none.run();
  assert.equal(none.window.__adsManager, undefined);
});
