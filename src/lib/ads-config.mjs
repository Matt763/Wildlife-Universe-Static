// The ads manager's rules, shared by both websites, the CMS server and the admin app. No dependencies and no Node-only APIs.
//
// The same file lives in the Mayobe Bros site (scripts/lib/ads-config.mjs) and in Wildlife Universe (src/lib/ads-config.mjs).
// The two copies must stay byte-identical: each site's tests pin this file's SHA-256, so change both together.
//
// What is stored is the key "ads" of a site's settings file: only fields, never HTML (see adsDefaults() for the whole shape).
// A network's tag is pasted once, parseTag() turns it into fields, checkAds() refuses anything that is not exactly such fields,
// and the page later runs the network's own tag again from them (js/ads.js). AdSense is a separate, older setting ("adsense").

/* ------------------------------------------------------------------ the closed lists */
// The fixed banner sizes of each network (none is responsive). Adsterra's help page lists these six; Adcash's are the display
// sizes its panel offers (it has no 320x50: its phone strip is 300x100).
export const AD_SIZES = {
  adsterra: ['160x300', '160x600', '300x250', '320x50', '468x60', '728x90'],
  adcash: ['120x600', '160x600', '250x250', '300x100', '300x250', '336x280', '468x60', '728x90'],
};

// The kinds of page that can carry ads, each with its own switch in "pages". Search, 404, status, maintenance and app pages have none.
export const PAGE_KINDS = ['post', 'home', 'listing', 'page', 'legal'];

// Every place an ad can stand. `page` is the switch that governs it; `phone` and `desktop` are the banner sizes that fit there
// (an empty list: nothing may be set for that screen; a unit must also be one of its own network's sizes); `native` says whether
// an Adsterra native banner may stand there. Nothing wider than 300 px goes on a phone, except the 320x50 strip.
const TOP = { phone: ['320x50', '300x100'], desktop: ['728x90', '468x60'], native: false };
const END = { phone: ['300x250', '250x250', '320x50', '300x100'], desktop: ['300x250', '336x280', '250x250', '728x90', '468x60'], native: true };
export const PLACEMENTS = {
  postTop: { page: 'post', ...TOP },
  postText: { page: 'post', phone: ['300x250', '250x250', '320x50', '300x100'], desktop: ['300x250', '336x280', '250x250', '468x60'], native: false },
  postEnd: { page: 'post', ...END },
  postSide: { page: 'post', phone: [], desktop: ['160x600', '120x600', '160x300', '300x250'], native: false },
  homeTop: { page: 'home', ...TOP },
  homeMid: { page: 'home', ...END },
  listTop: { page: 'listing', ...TOP },
  listEnd: { page: 'listing', ...END },
  pageEnd: { page: 'page', ...END },
  legalEnd: { page: 'legal', ...END },
};

// The three automatic formats and the tag formats each accepts.
export const AUTO_SLOTS = {
  socialBar: ['adsterra:socialbar', 'adcash:inpagepush'],
  popunder: ['adsterra:popunder', 'adcash:pop'],
  autotag: ['adcash:autotag'],
};

export const ADCASH_LIB_HOST = 'acscdn.com';

// Video adverts before the site's own videos (never before a YouTube video: YouTube's rules forbid it). The tag is a VAST address.
// Adcash's in-stream tag is https://youradexchange.com/video/select.php?r=<zone>; an Adsterra one is https://HOST/PATH?key=<key>.
export const ADCASH_VAST_HOST = 'youradexchange.com';
export const ADCASH_VAST_PATH = 'video/select.php';
// The numbers of "video", each a whole number within [least, most]; `first` is what a new setting starts with.
//   skipAfter     seconds until "Skip advert" appears (an advert longer than 31 s can always be skipped by 5 s, whatever this says)
//   everyMinutes  at least this long between two adverts for one reader; 0 = no such limit
//   perVisit      at most this many adverts in one visit (one browser tab's session)
//   minSeconds    no advert before a video shorter than this
export const VIDEO_LIMITS = {
  skipAfter: { least: 0, most: 15, first: 5 },
  everyMinutes: { least: 0, most: 1440, first: 10 },
  perVisit: { least: 1, most: 20, first: 3 },
  minSeconds: { least: 0, most: 3600, first: 60 },
};
export const MAX_TAG_LENGTH = 2000;

// The setting with everything off. A new object each time, so no caller can change another's copy.
export function adsDefaults() {
  const units = {};
  for (const name of Object.keys(PLACEMENTS)) units[name] = { phone: null, desktop: null };
  return {
    on: false,
    pages: { post: false, home: false, listing: false, page: false, legal: false },
    units,
    auto: { socialBar: { on: false, tag: null }, popunder: { on: false, tag: null }, autotag: { on: false, tag: null } },
    video: { on: false, tag: null, skipAfter: VIDEO_LIMITS.skipAfter.first, everyMinutes: VIDEO_LIMITS.everyMinutes.first, perVisit: VIDEO_LIMITS.perVisit.first, minSeconds: VIDEO_LIMITS.minSeconds.first },
  };
}

/* ------------------------------------------------------------------ single values */
const KEY_RE = /^[a-f0-9]{32}$/;
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
// A script path as the network gave it: one to five parts of lower-case letters, digits, dot and dash, each starting with a letter or digit.
const PATH_RE = /^[a-z0-9][a-z0-9.-]{0,63}(?:\/[a-z0-9][a-z0-9.-]{0,63}){0,4}$/;
export const MAX_PATH_LENGTH = 120;
// the last part of a Popunder or Social Bar address: the unit's key, with or without ".js"
const AUTO_LAST_RE = /^[a-f0-9]{32}(?:\.js)?$/;
const ZONE_NUM_RE = /^[0-9]{4,12}$/;
const ZONE_AUTO_RE = /^[a-z0-9]{10}$/;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// '' when the key is a 32-character lower-case hex key, else the reason.
export function checkKey(key) {
  if (typeof key !== 'string') return 'the key must be text';
  return KEY_RE.test(key) ? '' : 'the key must be 32 characters, only 0-9 and a-f in lower case';
}

// '' when `host` is a plain lower-case DNS name (no scheme, port, user name, path, IP address or international form), else the reason.
export function checkHost(host) {
  if (typeof host !== 'string') return 'the host must be text';
  if (host.length < 4 || host.length > 253) return 'the host must be 4 to 253 characters';
  if (!HOST_RE.test(host)) return 'the host must be a plain lower-case domain name such as www.example.com (no port, user name, path or IP address)';
  if (host.split('.').some((label) => label.startsWith('xn--'))) return 'international (xn--) host names are not accepted';
  return '';
}

// '' when `path` is a script path we are willing to request (what follows the host: "22/<key>", "<key>/invoke.js", "ab/cd/ef/<key>.js"),
// else the reason. No query, no fragment, no "..", no upper case, nothing that needs escaping.
export function checkPath(path) {
  if (typeof path !== 'string') return 'the path must be text';
  if (!path || path.length > MAX_PATH_LENGTH) return `the path must be 1 to ${MAX_PATH_LENGTH} characters`;
  if (path.includes('..')) return 'the path must not contain ".."';
  return PATH_RE.test(path) ? '' : 'the path may only hold lower-case letters, digits, dot and dash, in at most five parts divided by /';
}
// the unit's key must be one whole part of its script path ("22/<key>" or "<key>/invoke.js")
const keyInPath = (key, path) => (path.split('/').includes(key) ? '' : 'the script path must contain the same key as the unit');
const autoPath = (path) => checkPath(path) || (AUTO_LAST_RE.test(path.split('/').pop()) ? '' : 'the path must end in the unit\'s 32-character key (with or without .js)');

const sizeOf = (u) => `${u.width}x${u.height}`;
const onlyKeys = (obj, keys) => { const extra = Object.keys(obj).filter((k) => !keys.includes(k)); return extra.length ? `unknown field "${extra[0]}"` : ''; };
const missingKey = (obj, keys) => { const m = keys.find((k) => !(k in obj)); return m ? `"${m}" is missing` : ''; };

// One banner or native unit, as stored. '' when it is good, else the reason. With a placement and a screen it must also fit there.
export function checkUnit(u, placement = '', device = '') {
  if (!isObject(u)) return 'a unit must be an object or null';
  const where = placement ? PLACEMENTS[placement] : null;
  if (placement && !where) return `unknown placement "${placement}"`;
  if (device && device !== 'phone' && device !== 'desktop') return `unknown screen "${device}"`;
  const fits = (size) => {
    const own = AD_SIZES[u.network];
    if (!own.includes(size)) return `the size must be one of ${own.join(', ')}`;
    if (where && device && !where[device].includes(size)) {
      const can = where[device].filter((x) => own.includes(x));
      return can.length ? `${size} does not fit here; use ${can.join(' or ')}` : `nothing of this network can be shown here on a ${device}`;
    }
    return '';
  };
  const whole = (n) => Number.isInteger(n) && n > 0;
  if (u.network === 'adsterra' && u.format === 'banner') {
    const bad = onlyKeys(u, ['network', 'format', 'key', 'host', 'path', 'width', 'height']) || missingKey(u, ['key', 'host', 'path', 'width', 'height']) || checkKey(u.key) || checkHost(u.host) || checkPath(u.path) || keyInPath(u.key, u.path);
    if (bad) return bad;
    if (!whole(u.width) || !whole(u.height)) return 'width and height must be whole numbers';
    return fits(sizeOf(u));
  }
  if (u.network === 'adsterra' && u.format === 'native') {
    const bad = onlyKeys(u, ['network', 'format', 'key', 'host', 'path']) || missingKey(u, ['key', 'host', 'path']) || checkKey(u.key) || checkHost(u.host) || checkPath(u.path) || keyInPath(u.key, u.path);
    if (bad) return bad;
    if (where && !where.native) return 'a native banner does not fit here';
    if (where && device && !where[device].length) return `nothing can be shown here on a ${device}`;
    return '';
  }
  if (u.network === 'adcash' && u.format === 'banner') {
    const bad = onlyKeys(u, ['network', 'format', 'zone', 'width', 'height']) || missingKey(u, ['zone', 'width', 'height']);
    if (bad) return bad;
    if (typeof u.zone !== 'string' || !ZONE_NUM_RE.test(u.zone)) return 'the zone id must be 4 to 12 digits, as text';
    if (!whole(u.width) || !whole(u.height)) return 'width and height must be whole numbers';
    return fits(sizeOf(u));
  }
  return 'a unit must be an Adsterra banner, an Adsterra native banner or an Adcash banner';
}

// One automatic tag, as stored, for one of the three automatic formats. '' when it is good, else the reason.
export function checkAutoTag(t, slot) {
  const accepts = AUTO_SLOTS[slot];
  if (!accepts) return `unknown automatic format "${slot}"`;
  if (!isObject(t)) return 'a tag must be an object or null';
  const kind = `${t.network}:${t.format}`;
  if (typeof t.network !== 'string' || typeof t.format !== 'string' || !accepts.includes(kind)) return `this place takes ${accepts.join(' or ')}`;
  if (t.network === 'adsterra') {
    const bad = onlyKeys(t, ['network', 'format', 'host', 'path']) || missingKey(t, ['host', 'path']) || checkHost(t.host);
    if (bad) return bad;
    return autoPath(t.path);
  }
  if (t.format === 'autotag') {
    const bad = onlyKeys(t, ['network', 'format', 'zone']) || missingKey(t, ['zone']);
    if (bad) return bad;
    return typeof t.zone === 'string' && ZONE_AUTO_RE.test(t.zone) ? '' : 'the AutoTag zone id must be 10 lower-case letters and digits';
  }
  const keys = t.format === 'inpagepush' ? ['network', 'format', 'zone', 'maxAds'] : ['network', 'format', 'zone'];
  const bad = onlyKeys(t, keys) || missingKey(t, ['zone']);
  if (bad) return bad;
  if (typeof t.zone !== 'string' || !ZONE_NUM_RE.test(t.zone)) return 'the zone id must be 4 to 12 digits, as text';
  if ('maxAds' in t && !(Number.isInteger(t.maxAds) && t.maxAds >= 1 && t.maxAds <= 20)) return 'maxAds must be a whole number from 1 to 20';
  return '';
}

// The VAST tag of the video adverts, as stored. '' when it is good, else the reason.
export function checkVideoTag(t) {
  if (!isObject(t)) return 'a tag must be an object or null';
  if (t.format !== 'vast' || (t.network !== 'adcash' && t.network !== 'adsterra')) return 'the video tag must be an Adcash or an Adsterra VAST tag';
  if (t.network === 'adcash') {
    const bad = onlyKeys(t, ['network', 'format', 'zone']) || missingKey(t, ['zone']);
    if (bad) return bad;
    return typeof t.zone === 'string' && ZONE_NUM_RE.test(t.zone) ? '' : 'the zone id must be 4 to 12 digits, as text';
  }
  return onlyKeys(t, ['network', 'format', 'host', 'path', 'key']) || missingKey(t, ['host', 'path', 'key']) || checkHost(t.host) || checkPath(t.path) || checkKey(t.key);
}

/* ------------------------------------------------------------------ the whole setting */
// Strict: unknown fields, wrong types and bad values are refused, each with its own reason, keyed by where it is
// ("units.postTop.phone", "auto.popunder.tag", ...). Returns { ok, errors }.
export function checkAds(value) {
  const errors = {};
  const bad = (where, reason) => { if (reason && !(where in errors)) errors[where] = reason; };
  if (!isObject(value)) return { ok: false, errors: { ads: 'the ads setting must be an object' } };
  let json = '';
  try { json = JSON.stringify(value); } catch { json = ''; }
  if (!json) return { ok: false, errors: { ads: 'the ads setting cannot be saved as JSON' } };
  if (/[<>]/.test(json)) bad('ads', 'the ads setting must not contain < or >');
  bad('ads', onlyKeys(value, ['on', 'pages', 'units', 'auto', 'video']));
  for (const k of ['on', 'pages', 'units', 'auto', 'video']) if (!(k in value)) bad(k, 'missing');

  if ('on' in value && typeof value.on !== 'boolean') bad('on', 'must be true or false');

  if ('pages' in value) {
    if (!isObject(value.pages)) bad('pages', 'must be an object');
    else {
      bad('pages', onlyKeys(value.pages, PAGE_KINDS));
      for (const k of PAGE_KINDS) {
        if (!(k in value.pages)) bad(`pages.${k}`, 'missing');
        else if (typeof value.pages[k] !== 'boolean') bad(`pages.${k}`, 'must be true or false');
      }
    }
  }

  if ('units' in value) {
    if (!isObject(value.units)) bad('units', 'must be an object');
    else {
      for (const [name, pair] of Object.entries(value.units)) {
        const at = `units.${name}`;
        if (!Object.prototype.hasOwnProperty.call(PLACEMENTS, name)) { bad(at, 'unknown placement'); continue; }
        if (!isObject(pair)) { bad(at, 'must be an object with "phone" and "desktop"'); continue; }
        bad(at, onlyKeys(pair, ['phone', 'desktop']));
        for (const device of ['phone', 'desktop']) {
          if (!(device in pair)) bad(`${at}.${device}`, 'missing (use null for nothing)');
          else if (pair[device] !== null) bad(`${at}.${device}`, checkUnit(pair[device], name, device));
        }
      }
    }
  }

  if ('auto' in value) {
    if (!isObject(value.auto)) bad('auto', 'must be an object');
    else {
      bad('auto', onlyKeys(value.auto, Object.keys(AUTO_SLOTS)));
      for (const slot of Object.keys(AUTO_SLOTS)) {
        const at = `auto.${slot}`;
        const a = value.auto[slot];
        if (!(slot in value.auto)) { bad(at, 'missing'); continue; }
        if (!isObject(a)) { bad(at, 'must be an object with "on" and "tag"'); continue; }
        bad(at, onlyKeys(a, ['on', 'tag']));
        if (typeof a.on !== 'boolean') bad(`${at}.on`, 'must be true or false');
        if (!('tag' in a)) bad(`${at}.tag`, 'missing (use null for nothing)');
        else if (a.tag !== null) bad(`${at}.tag`, checkAutoTag(a.tag, slot));
        else if (a.on === true) bad(`${at}.tag`, 'it is switched on but has no tag');
      }
    }
  }

  if ('video' in value) {
    const v = value.video;
    if (!isObject(v)) bad('video', 'must be an object');
    else {
      bad('video', onlyKeys(v, ['on', 'tag', ...Object.keys(VIDEO_LIMITS)]));
      if (typeof v.on !== 'boolean') bad('video.on', 'must be true or false');
      if (!('tag' in v)) bad('video.tag', 'missing (use null for nothing)');
      else if (v.tag !== null) bad('video.tag', checkVideoTag(v.tag));
      else if (v.on === true) bad('video.tag', 'it is switched on but has no tag');
      for (const [k, lim] of Object.entries(VIDEO_LIMITS)) {
        if (!(k in v)) bad(`video.${k}`, 'missing');
        else if (!Number.isInteger(v[k]) || v[k] < lim.least || v[k] > lim.most) bad(`video.${k}`, `must be a whole number from ${lim.least} to ${lim.most}`);
      }
    }
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

/* ------------------------------------------------------------------ a pasted tag -> fields */
const no = (error) => ({ ok: false, error });
const yes = (tag) => ({ ok: true, tag });

// <script ...>...</script> and <div ...>...</div>, one after another with only white space between. Anything else is not a tag we know.
function elementsOf(text) {
  const out = [];
  let rest = text.trim();
  while (rest) {
    const m = /^<(script|div)((?:\s+[a-zA-Z][a-zA-Z-]*(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))?)*)\s*>([^<]*)<\/\1\s*>/.exec(rest);
    if (!m) return null;
    const attrs = {};
    const re = /\s+([a-zA-Z][a-zA-Z-]*)(?:\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'))?/g;
    let a;
    while ((a = re.exec(m[2]))) {
      const name = a[1].toLowerCase();
      if (name in attrs) return null; // the same attribute twice
      attrs[name] = a[2] ?? a[3] ?? '';
    }
    out.push({ tag: m[1], attrs, body: m[3].trim() });
    rest = rest.slice(m[0].length).trim();
  }
  return out;
}

// The attributes a network's script line may carry besides its address: a closed list, each with the only values we accept.
// None of them changes what is loaded. `allowed` adds the ones that belong to that line ('src', and 'id' for the Adcash library).
const HARMLESS = {
  type: (v) => v === 'text/javascript',
  async: (v) => v === '' || v === 'async',
  'data-cfasync': (v) => v === 'false',
  fetchpriority: (v) => v === 'high',
};
const attrsWithin = (el, allowed) => Object.keys(el.attrs).every((k) => allowed.includes(k) || (k in HARMLESS && HARMLESS[k](el.attrs[k])));

// "//host/path" or "https://host/path" -> { host, path }, or the reason it is refused.
function srcParts(src) {
  if (typeof src !== 'string' || !src) return { error: 'the script has no address' };
  if (/^http:/i.test(src)) return { error: 'the script address must be https, not http' };
  const m = /^(?:https:)?\/\/([^/?#\s]+)\/([^?#\s]+)$/.exec(src);
  if (!m) return { error: 'the script address must look like //host/path (no query, no fragment)' };
  const bad = checkHost(m[1]) || checkPath(m[2]);
  return bad ? { error: bad } : { host: m[1], path: m[2] };
}

// 'key' : 'value' pairs of a small object literal: quoted text, a whole number, or {} ; nothing else.
function pairsOf(body, quotedNames) {
  const out = {};
  let rest = body.trim();
  while (rest) {
    const name = quotedNames ? /^(['"])([a-zA-Z]+)\1\s*:\s*/.exec(rest) : /^(?:(['"])([a-zA-Z]+)\1|([a-zA-Z]+))\s*:\s*/.exec(rest);
    if (!name) return null;
    const key = name[2] || name[3];
    if (key in out) return null;
    rest = rest.slice(name[0].length);
    const val = /^(?:(['"])([^'"<>\\]*)\1|([0-9]{1,12})|(\{\s*\}))\s*(?:,\s*|$)/.exec(rest);
    if (!val) return null;
    out[key] = val[4] ? {} : val[3] !== undefined ? Number(val[3]) : val[2];
    rest = rest.slice(val[0].length);
  }
  return out;
}

function adcashCall(code) {
  const m = /^aclib\.(runBanner|runAutoTag|runPop|runInPagePush)\(\s*\{([^{}]*)\}\s*\)\s*;?$/.exec(code.trim());
  if (!m) return no('this is not an Adcash call we know (aclib.runBanner, runAutoTag, runPop or runInPagePush with one { ... })');
  const p = pairsOf(m[2], false);
  if (!p) return no('the Adcash call may only hold zoneId, renderIn and maxAds, as plain values');
  const format = { runBanner: 'banner', runAutoTag: 'autotag', runPop: 'pop', runInPagePush: 'inpagepush' }[m[1]];
  const allowed = format === 'banner' ? ['zoneId', 'renderIn'] : format === 'inpagepush' ? ['zoneId', 'maxAds'] : ['zoneId'];
  const extra = Object.keys(p).find((k) => !allowed.includes(k));
  if (extra) return no(`aclib.${m[1]} does not take "${extra}" here`);
  if (!('zoneId' in p)) return no('the Adcash call has no zoneId');
  const zone = String(p.zoneId);
  if (typeof p.zoneId === 'object') return no('the zoneId must be text or a number');
  if (format === 'autotag' ? !ZONE_AUTO_RE.test(zone) : !ZONE_NUM_RE.test(zone)) return no(format === 'autotag' ? 'an AutoTag zoneId is 10 lower-case letters and digits' : 'the zoneId must be 4 to 12 digits');
  if ('renderIn' in p && !(typeof p.renderIn === 'string' && /^#[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(p.renderIn))) return no('renderIn must be an element id such as #banner');
  const tag = { network: 'adcash', format, zone };
  if ('maxAds' in p) {
    if (!(Number.isInteger(p.maxAds) && p.maxAds >= 1 && p.maxAds <= 20)) return no('maxAds must be a whole number from 1 to 20');
    tag.maxAds = p.maxAds;
  }
  return yes(tag);
}

// Turns a pasted network tag into fields, or says why not. Only the exact shapes the two networks hand out are accepted:
//   Adsterra banner        <script>atOptions = { 'key', 'format': 'iframe', 'height', 'width', 'params': {} };</script>
//                          <script data-cfasync="false" src="https://HOST/22/KEY"></script>      (older: src="//HOST/KEY/invoke.js")
//   Adsterra native        <script async fetchpriority="high" data-cfasync="false" src="https://HOST/21/KEY"></script><div id="container-KEY"></div>
//   Adsterra Popunder and  <script data-cfasync="false" src="https://HOST/14/KEY"></script>      (older: src='//HOST/a/b/c/KEY.js')
//   Social Bar             the two look the same, so the caller says which one it is: parseTag(text, 'popunder') or parseTag(text, 'socialbar')
//   Adcash                 aclib.runBanner / runAutoTag / runPop / runInPagePush({ zoneId: '...' }), bare or in a <script> (a banner's
//                          script may stand in one plain <div>), with or without the library line
//                          <script id="aclib" type="text/javascript" src="//acscdn.com/script/aclib.js"></script> before it
// The address is kept as given (host and path), so the page later asks for exactly the file the network named. A script line may also
// carry type="text/javascript", async, data-cfasync="false" and fetchpriority="high"; these are dropped, nothing else is tolerated.
//   Video (VAST) address   https://youradexchange.com/video/select.php?r=ZONE (Adcash) or https://HOST/PATH?key=KEY (Adsterra): the bare
//                          address, https only, with that one parameter and nothing after it
// Anything more (another script, an event handler, an attribute it does not know, other text) is a refusal: nothing is ignored.
// Returns { ok: true, tag } or { ok: false, error }.
export function parseTag(text, as = '') {
  if (typeof text !== 'string') return no('paste the tag as text');
  if (text.length > MAX_TAG_LENGTH) return no(`the tag is too long (more than ${MAX_TAG_LENGTH} characters)`);
  if (/[^\t\n\r\x20-\x7e]/.test(text)) return no('the tag holds characters that are not plain letters, digits or punctuation');
  let t = text.trim();
  if (!t) return no('nothing was pasted');
  if (as && as !== 'popunder' && as !== 'socialbar') return no('the second argument must be "popunder" or "socialbar"');

  if (/^aclib\./.test(t)) return adcashCall(t);

  // ---- a video advert's VAST address
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) {
    if (!/^https:\/\//.test(t)) return no('a video tag address must start with https://');
    const m = /^https:\/\/([^/?#\s]+)\/([^?#\s]+)\?([a-z]+)=([A-Za-z0-9]+)$/.exec(t);
    if (!m) return no('a video tag address must look like https://HOST/PATH?r=ZONE (Adcash) or https://HOST/PATH?key=KEY (Adsterra), with nothing after it');
    const [, host, path, name, value] = m;
    if (host === ADCASH_VAST_HOST) {
      if (path !== ADCASH_VAST_PATH || name !== 'r') return no(`an Adcash video tag is https://${ADCASH_VAST_HOST}/${ADCASH_VAST_PATH}?r=<zone id>`);
      return ZONE_NUM_RE.test(value) ? yes({ network: 'adcash', format: 'vast', zone: value }) : no('the zone id must be 4 to 12 digits');
    }
    if (name !== 'key') return no('this video tag address is not one we know: Adcash uses ?r=<zone id>, Adsterra ?key=<key>');
    const bad = checkHost(host) || checkPath(path) || checkKey(value);
    return bad ? no(bad) : yes({ network: 'adsterra', format: 'vast', host, path, key: value });
  }

  // Adcash hands its banner code out inside one plain <div>: the div goes, the script in it stays
  let wrapped = 0;
  t = t.replace(/<div>\s*(<script\b[^<>]*>[^<]*<\/script\s*>)\s*<\/div>/g, (_, inner) => { wrapped += 1; return inner; });
  if (wrapped > 1) return no('paste one Adcash zone at a time');

  const els = elementsOf(t);
  if (!els || !els.length) return no('this is not a tag we know: only the script and div lines the network gives, with nothing added');
  const scripts = els.filter((x) => x.tag === 'script');
  const divs = els.filter((x) => x.tag === 'div');
  if (!scripts.length) return no('the tag has no script line');

  // ---- Adcash: [library] + call
  const isLib = (x) => x.tag === 'script' && x.attrs.id === 'aclib';
  if (scripts.some(isLib) || scripts.some((x) => /^aclib\./.test(x.body))) {
    if (divs.length) return no('an Adcash tag has no div of its own');
    const lib = scripts.filter(isLib);
    const calls = scripts.filter((x) => !isLib(x));
    if (lib.length > 1 || (lib.length && els[0] !== lib[0])) return no('the Adcash library line may appear once, first');
    if (lib.length) {
      const l = lib[0];
      const s = srcParts(l.attrs.src);
      if (!attrsWithin(l, ['id', 'src']) || l.body || s.error || s.host !== ADCASH_LIB_HOST || s.path !== 'script/aclib.js') return no('the Adcash library line must be exactly <script id="aclib" type="text/javascript" src="//acscdn.com/script/aclib.js"></script>');
    }
    if (!calls.length) return no('this is only the Adcash library line; paste the zone code that comes with it');
    if (calls.length > 1) return no('paste one Adcash zone at a time');
    const c = calls[0];
    if (!attrsWithin(c, [])) return no('the Adcash script line has an attribute we do not know');
    const r = adcashCall(c.body);
    if (r.ok && wrapped && r.tag.format !== 'banner') return no('only an Adcash banner comes inside a div');
    return r;
  }
  if (wrapped) return no('this is not a tag we know');

  // ---- Adsterra banner: options, then invoke.js
  if (els.length === 2 && scripts.length === 2 && /^atOptions\b/.test(scripts[0].body)) {
    const [opt, inv] = scripts;
    if (!attrsWithin(opt, []) || !attrsWithin(inv, ['src'])) return no('the banner tag has an attribute we do not know');
    if (inv.body) return no('the second script line must be empty');
    const m = /^atOptions\s*=\s*\{([\s\S]*)\}\s*;?$/.exec(opt.body);
    const p = m && pairsOf(m[1], true);
    if (!p) return no('the banner options must be exactly atOptions = { key, format, height, width, params }');
    const names = Object.keys(p).sort().join();
    if (names !== 'format,height,key,params,width') return no('the banner options must hold key, format, height, width and params, and nothing else');
    if (p.format !== 'iframe') return no('the banner format must be "iframe"');
    if (typeof p.params !== 'object') return no('"params" must be {}');
    if (typeof p.key !== 'string' || checkKey(p.key)) return no(checkKey(p.key) || 'the key must be text');
    if (!Number.isInteger(p.width) || !Number.isInteger(p.height)) return no('width and height must be whole numbers');
    if (!AD_SIZES.adsterra.includes(`${p.width}x${p.height}`)) return no(`${p.width}x${p.height} is not an Adsterra banner size (${AD_SIZES.adsterra.join(', ')})`);
    const s = srcParts(inv.attrs.src);
    if (s.error) return no(s.error);
    if (keyInPath(p.key, s.path)) return no('the script address must contain the same key as atOptions');
    return yes({ network: 'adsterra', format: 'banner', key: p.key, host: s.host, path: s.path, width: p.width, height: p.height });
  }

  // ---- Adsterra native: invoke.js, then its container
  if (els.length === 2 && scripts.length === 1 && divs.length === 1 && els[0] === scripts[0]) {
    const [inv] = scripts, [box] = divs;
    if (!attrsWithin(inv, ['src']) || inv.body) return no('the native banner tag has an attribute we do not know');
    const s = srcParts(inv.attrs.src);
    if (s.error) return no(s.error);
    const id = /^container-([a-f0-9]{32})$/.exec(box.attrs.id || '');
    if (Object.keys(box.attrs).join() !== 'id' || box.body || !id) return no('the div must be exactly <div id="container-<32 hex characters>"></div>');
    if (keyInPath(id[1], s.path)) return no('the script address must contain the same key as the container');
    return yes({ network: 'adsterra', format: 'native', key: id[1], host: s.host, path: s.path });
  }

  // ---- Adsterra Popunder or Social Bar: one script line
  if (els.length === 1 && scripts.length === 1) {
    const [one] = scripts;
    if (!attrsWithin(one, ['src'])) return no('the tag has an attribute we do not know');
    if (one.body) return no('a script with code inside is not a tag we know');
    const s = srcParts(one.attrs.src);
    if (s.error) return no(s.error);
    if (autoPath(s.path)) return no('the script address must end in the unit\'s 32-character key, such as https://HOST/14/<key> or //HOST/ab/cd/ef/<key>.js');
    if (!as) return no('a Popunder and a Social Bar tag look the same: say which one this is');
    return yes({ network: 'adsterra', format: as, host: s.host, path: s.path });
  }

  return no('this is not a tag we know: only the script and div lines the network gives, with nothing added');
}
