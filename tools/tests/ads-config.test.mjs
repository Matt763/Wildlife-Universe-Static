// The ads manager's rules: what a pasted network tag becomes (parseTag) and what may be stored (checkAds).
//   node --no-warnings --test tools/tests/ads-config.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SIZES, PLACEMENTS, PAGE_KINDS, AUTO_SLOTS, MAX_TAG_LENGTH, adsDefaults, checkAds, checkUnit, checkAutoTag, checkHost, checkKey, parseTag } from '../../src/lib/ads-config.mjs';

const KEY = '0123456789abcdef0123456789abcdef';
const HOST = 'www.highperformanceformat.com';
const banner = (w = 300, h = 250, key = KEY, host = HOST) => `<script type="text/javascript">
	atOptions = {
		'key' : '${key}',
		'format' : 'iframe',
		'height' : ${h},
		'width' : ${w},
		'params' : {}
	};
</script>
<script type="text/javascript" src="//${host}/${key}/invoke.js"></script>`;
const native = (key = KEY, host = 'pl123.effectivegatecpm.com') => `<script async="async" data-cfasync="false" src="//${host}/${key}/invoke.js"></script>\n<div id="container-${key}"></div>`;
const pop = (host = 'pl123.effectivegatecpm.com') => `<script type='text/javascript' src='//${host}/ab/cd/ef/${KEY}.js'></script>`;
const LIB = '<script id="aclib" type="text/javascript" src="//acscdn.com/script/aclib.js"></script>';

const good = (r, tag) => { assert.equal(r.ok, true, r.error); assert.deepEqual(r.tag, tag); };
const refused = (text, as) => { const r = parseTag(text, as); assert.equal(r.ok, false, `accepted: ${String(text).slice(0, 90)}`); assert.equal(typeof r.error, 'string'); assert.ok(r.error.length > 5); assert.equal('tag' in r, false); return r.error; };

test('the closed lists: six banner sizes, ten placements, five page kinds, three automatic formats', () => {
  assert.deepEqual(AD_SIZES, ['160x300', '160x600', '300x250', '320x50', '468x60', '728x90']);
  assert.deepEqual(Object.keys(PLACEMENTS), ['postTop', 'postText', 'postEnd', 'postSide', 'homeTop', 'homeMid', 'listTop', 'listEnd', 'pageEnd', 'legalEnd']);
  assert.deepEqual(PAGE_KINDS, ['post', 'home', 'listing', 'page', 'legal']);
  assert.deepEqual(Object.keys(AUTO_SLOTS), ['socialBar', 'popunder', 'autotag']);
  for (const [name, p] of Object.entries(PLACEMENTS)) {
    assert.ok(PAGE_KINDS.includes(p.page), name);
    for (const s of [...p.phone, ...p.desktop]) assert.ok(AD_SIZES.includes(s), `${name} ${s}`);
    for (const s of p.phone) assert.ok(Number(s.split('x')[0]) <= 320, `${name}: a phone banner is at most 320 px wide`);
  }
  assert.deepEqual(PLACEMENTS.postSide.phone, [], 'no sidebar ad on a phone');
  assert.deepEqual(PLACEMENTS.postTop.phone, ['320x50']);
  assert.ok(PLACEMENTS.postTop.desktop.includes('728x90'));
  assert.ok(PLACEMENTS.postText.phone.includes('300x250') && PLACEMENTS.postText.desktop.includes('300x250'));
});

test('the defaults: everything off, every placement listed, valid, no < or >, a fresh object each time', () => {
  const d = adsDefaults();
  assert.equal(d.on, false);
  assert.deepEqual(d.pages, { post: false, home: false, listing: false, page: false, legal: false });
  assert.deepEqual(Object.keys(d.units), Object.keys(PLACEMENTS));
  for (const u of Object.values(d.units)) assert.deepEqual(u, { phone: null, desktop: null });
  assert.deepEqual(d.auto, { socialBar: { on: false, tag: null }, popunder: { on: false, tag: null }, autotag: { on: false, tag: null } });
  assert.deepEqual(checkAds(d), { ok: true, errors: {} });
  assert.doesNotMatch(JSON.stringify(d), /[<>]/);
  assert.notEqual(adsDefaults(), d);
  d.units.postTop.phone = 1;
  assert.equal(adsDefaults().units.postTop.phone, null);
});

/* ------------------------------------------------------------------ parseTag: the shapes the networks hand out */
test('Adsterra banner: every size, with or without type attributes, // or https://', () => {
  for (const s of AD_SIZES) {
    const [w, h] = s.split('x').map(Number);
    good(parseTag(banner(w, h)), { network: 'adsterra', format: 'banner', key: KEY, host: HOST, width: w, height: h });
  }
  good(parseTag(`<script>atOptions = { 'key' : '${KEY}', 'format' : 'iframe', 'height' : 250, 'width' : 300, 'params' : {} };</script><script src="//${HOST}/${KEY}/invoke.js"></script>`), { network: 'adsterra', format: 'banner', key: KEY, host: HOST, width: 300, height: 250 });
  good(parseTag(banner().replace(`"//${HOST}`, `"https://${HOST}`)), { network: 'adsterra', format: 'banner', key: KEY, host: HOST, width: 300, height: 250 });
  good(parseTag(`\n\n  ${banner(728, 90)}  \n`), { network: 'adsterra', format: 'banner', key: KEY, host: HOST, width: 728, height: 90 });
});

test('Adsterra native banner', () => {
  good(parseTag(native()), { network: 'adsterra', format: 'native', key: KEY, host: 'pl123.effectivegatecpm.com' });
  refused(native().replace(`container-${KEY}`, `container-${'f'.repeat(32)}`));
  refused(native().replace(' data-cfasync="false"', ''));
  refused(native().replace('async="async" ', ''));
  refused(native().replace('<div id=', '<div onclick="x()" id='));
  refused(native().replace('></div>', '>hello</div>'));
});

test('Adsterra Popunder and Social Bar look the same: the caller says which', () => {
  good(parseTag(pop(), 'popunder'), { network: 'adsterra', format: 'popunder', host: 'pl123.effectivegatecpm.com', path: `ab/cd/ef/${KEY}.js` });
  good(parseTag(pop(), 'socialbar'), { network: 'adsterra', format: 'socialbar', host: 'pl123.effectivegatecpm.com', path: `ab/cd/ef/${KEY}.js` });
  assert.match(refused(pop()), /which one/);
  refused(pop(), 'banner');
  refused(`<script type='text/javascript' src='//pl123.effectivegatecpm.com/${KEY}.js'></script>`, 'popunder');
  refused(`<script type='text/javascript' src='//pl123.effectivegatecpm.com/ab/cd/ef/${KEY}.js?x=1'></script>`, 'popunder');
  refused(`<script type='text/javascript' src='//pl123.effectivegatecpm.com/ab/../ef/${KEY}.js'></script>`, 'popunder');
});

test('Adcash: banner, AutoTag, pop and in-page push; bare call, in a script, with the library line, banner inside a div', () => {
  const b = { network: 'adcash', format: 'banner', zone: '1234567' };
  good(parseTag("aclib.runBanner({ zoneId: '1234567' })"), b);
  good(parseTag("aclib.runBanner({ zoneId: '1234567', renderIn: '#element' });"), b);
  good(parseTag('aclib.runBanner({ zoneId: 1234567 })'), b);
  good(parseTag(`<script type="text/javascript">\n    aclib.runBanner({\n        zoneId: '1234567',\n    });\n</script>`), b);
  good(parseTag(`<div>\n    <script type="text/javascript">\n        aclib.runBanner({\n            zoneId: '1234567',\n        });\n    </script>\n</div>`), b);
  good(parseTag(`${LIB}\n<script type="text/javascript">aclib.runAutoTag({ zoneId: 'abc1defg23' });</script>`), { network: 'adcash', format: 'autotag', zone: 'abc1defg23' });
  good(parseTag("aclib.runPop({ zoneId: '7654321' })"), { network: 'adcash', format: 'pop', zone: '7654321' });
  good(parseTag("aclib.runInPagePush({ zoneId: '7654321', maxAds: 2 })"), { network: 'adcash', format: 'inpagepush', zone: '7654321', maxAds: 2 });
  good(parseTag("aclib.runInPagePush({ zoneId: '7654321' })"), { network: 'adcash', format: 'inpagepush', zone: '7654321' });
  assert.match(refused(LIB), /only the Adcash library/);
  refused("aclib.runAutoTag({ zoneId: '1234567' })"); // an AutoTag zone is 10 letters and digits
  refused("aclib.runBanner({ zoneId: 'abc1defg23' })"); // a manual zone is numeric
  refused("aclib.runBanner({ zoneId: '123' })");
  refused("aclib.runBanner({ zoneId: '1234567', maxAds: 2 })");
  refused("aclib.runPop({ zoneId: '1234567', renderIn: '#x' })");
  refused("aclib.runInPagePush({ zoneId: '7654321', maxAds: 99 })");
  refused("aclib.runBanner({ zoneId: '1234567', renderIn: 'body' })");
  refused("aclib.runBanner({ zoneId: '1234567' }); alert(1)");
  refused("aclib.runBanner({ zoneId: '1234567', onClick: function(){} })");
  refused('aclib.runSomethingElse({ zoneId: 1234567 })');
  refused(`${LIB}${LIB}<script>aclib.runPop({ zoneId: '7654321' })</script>`);
  refused(`<script>aclib.runPop({ zoneId: '7654321' })</script>${LIB}`, undefined);
  refused(LIB.replace('acscdn.com', 'acscdn.com.evil.example') + "<script>aclib.runPop({ zoneId: '7654321' })</script>");
  refused(LIB.replace('script/aclib.js', 'script/other.js') + "<script>aclib.runPop({ zoneId: '7654321' })</script>");
  refused(`<div><script>aclib.runPop({ zoneId: '7654321' })</script></div>`);
  refused(`<script>aclib.runPop({ zoneId: '7654321' })</script><script>aclib.runPop({ zoneId: '7654322' })</script>`);
});

/* ------------------------------------------------------------------ parseTag: hostile and broken input */
test('nothing extra is ignored: other scripts, handlers, unknown attributes and stray text are refusals', () => {
  refused(`${banner()}<script>alert(1)</script>`);
  refused(`<script>alert(1)</script>${banner()}`);
  refused(`${banner()}<img src=x onerror=alert(1)>`);
  refused(`${banner()} hello`);
  refused(`hello ${banner()}`);
  refused(`<!-- x -->${banner()}`);
  refused(banner().replace('<script type="text/javascript" src=', '<script onload="alert(1)" src='));
  refused(banner().replace('<script type="text/javascript" src=', '<script type="text/javascript" integrity="x" src='));
  refused(banner().replace('<script type="text/javascript" src=', '<script type="module" src='));
  refused(banner().replace("'params' : {}", "'params' : {}, 'extra' : 1"));
  refused(banner().replace("'params' : {}", "'params' : { 'a' : 1 }"));
  refused(banner().replace("'format' : 'iframe'", "'format' : 'js'"));
  refused(banner().replace("'key' :", "'key' : 'x', 'key' :"));
  refused(banner().replace('atOptions = {', 'atOptions = {}; fetch("//evil.example"); x = {'));
  refused(banner().replace('};', '}; document.cookie;'));
  refused(banner().replace('atOptions', 'window.atOptions'));
  refused(banner().replace('</script>\n<script type="text/javascript" src', '</script>\n<script type="text/javascript" src="//a.example/x.js" src'));
  refused(pop().replace("src='//", "src='javascript:alert(1)//"), 'popunder');
  refused("<script src='javascript:alert(1)'></script>", 'popunder');
  refused("<script src='data:text/javascript,alert(1)'></script>", 'popunder');
  refused(`<script type='text/javascript' src='//pl123.effectivegatecpm.com/ab/cd/ef/${KEY}.js'>alert(1)</script>`, 'popunder');
  refused(`<iframe src="//${HOST}/${KEY}/invoke.js"></iframe>`);
  refused(`<a href="javascript:alert(1)">x</a>`);
  refused('');
  refused('   \n ');
  refused(null);
  refused(undefined);
  refused(42);
  refused({ toString: () => banner() });
  refused(['<script></script>']);
});

test('keys: exactly 32 lower-case hex characters, the same in the options and in the address', () => {
  refused(banner(300, 250, KEY.slice(1)));
  refused(banner(300, 250, `${KEY}0`));
  refused(banner(300, 250, KEY.toUpperCase()));
  refused(banner(300, 250, `${KEY.slice(0, 31)}g`));
  refused(banner().replace(`${HOST}/${KEY}`, `${HOST}/${'a'.repeat(32)}`));
  refused(banner().replace('invoke.js', 'other.js'));
  assert.equal(checkKey(KEY), '');
  for (const k of ['', KEY.slice(1), `${KEY}a`, KEY.toUpperCase(), 123, null, `${KEY}\n`]) assert.ok(checkKey(k), String(k));
});

test('sizes: only the six the network offers', () => {
  for (const [w, h] of [[300, 251], [970, 250], [0, 0], [320, 100], [250, 300], [1, 1]]) refused(banner(w, h));
  refused(banner().replace("'width' : 300", "'width' : '300'"));
  refused(banner().replace("'width' : 300", "'width' : 3e2"));
  refused(banner().replace("'width' : 300", "'width' : -300"));
});

test('hosts: lower-case DNS names over https only; no port, user, IP address, look-alike or odd form', () => {
  const bad = [
    'WWW.HighPerformanceFormat.com', '127.0.0.1', '192.168.1.10', '[::1]', '2130706433', 'localhost', 'example', 'evil.example:8080', 'user@evil.example', 'user:pass@evil.example',
    'evil.example.', '.evil.example', 'evil..example', '-evil.example', 'evil-.example', 'evil_x.example', 'xn--80ak6aa92e.com', 'www.xn--e1awd7f.com', 'еxample.com', 'exa\u200bmple.com',
    'example.c', 'example.123', `${'a'.repeat(64)}.com`, `${'a.'.repeat(130)}com`, 'evil.example/..', 'evil.example\\x', 'evil.example%2fx', 'a b.example',
  ];
  for (const h of bad) {
    assert.ok(checkHost(h), `checkHost accepted ${h}`);
    refused(banner(300, 250, KEY, h));
    refused(pop(h), 'popunder');
  }
  for (const h of ['www.highperformanceformat.com', 'effectivegatecpm.com', 'pl26839177.effectivegatecpm.com', 'a-b.c-d.example']) assert.equal(checkHost(h), '', h);
  for (const h of [null, undefined, 5, {}, ['a.example']]) assert.ok(checkHost(h));
  refused(banner().replace(`"//${HOST}`, `"http://${HOST}`));
  refused(banner().replace(`"//${HOST}`, `"ftp://${HOST}`));
  refused(banner().replace(`"//${HOST}`, `"/${HOST}`));
  refused(banner().replace(`"//${HOST}`, `"///${HOST}`));
  refused(banner().replace(`"//${HOST}`, `"//${HOST}:443`));
  refused(banner().replace('invoke.js"', 'invoke.js#x"'));
});

test('unicode look-alikes, control characters and over-long text are refused before anything is read', () => {
  refused(banner().replace('atOptions', 'atОptions')); // a Cyrillic O
  refused(banner().replace('script', 'scr\u0131pt'));
  refused(`${banner()}\u0000`);
  refused(`\ufeff${banner()}`);
  refused(banner().replace('invoke.js', 'invoke.js\u202e'));
  refused(`${banner()}${' '.repeat(MAX_TAG_LENGTH)}`);
  assert.match(refused('x'.repeat(MAX_TAG_LENGTH + 1)), /too long/);
  const t0 = Date.now();
  refused(`<script ${'a="b" '.repeat(300)}>`);
  refused(`atOptions = {${"'a' : 1, ".repeat(200)}`);
  assert.ok(Date.now() - t0 < 500, 'no slow matching on repeated input');
});

test('what parseTag returns can be stored as it is (a banner needs nothing more; an Adcash banner needs its size)', () => {
  const d = adsDefaults();
  d.units.postText = { phone: parseTag(banner()).tag, desktop: parseTag(banner()).tag };
  d.units.postEnd = { phone: parseTag(native()).tag, desktop: parseTag(native()).tag };
  d.auto.popunder = { on: true, tag: parseTag(pop(), 'popunder').tag };
  d.auto.socialBar = { on: true, tag: parseTag(pop(), 'socialbar').tag };
  d.auto.autotag = { on: true, tag: parseTag("aclib.runAutoTag({ zoneId: 'abc1defg23' })").tag };
  assert.deepEqual(checkAds(d), { ok: true, errors: {} });
  d.units.homeMid = { phone: parseTag("aclib.runBanner({ zoneId: '1234567' })").tag, desktop: null };
  assert.match(checkAds(d).errors['units.homeMid.phone'], /width/);
  d.units.homeMid.phone = { ...d.units.homeMid.phone, width: 300, height: 250 };
  assert.deepEqual(checkAds(d), { ok: true, errors: {} });
  assert.doesNotMatch(JSON.stringify(d), /[<>]/);
});

/* ------------------------------------------------------------------ checkAds */
const AB = (w = 300, h = 250) => ({ network: 'adsterra', format: 'banner', key: KEY, host: HOST, width: w, height: h });
const AN = { network: 'adsterra', format: 'native', key: KEY, host: HOST };
const CB = (w = 300, h = 250) => ({ network: 'adcash', format: 'banner', zone: '1234567', width: w, height: h });
const errorsOf = (change) => { const d = adsDefaults(); change(d); const r = checkAds(d); assert.equal(r.ok, Object.keys(r.errors).length === 0); return r.errors; };

test('checkAds: wrong types and unknown keys, each with its own reason', () => {
  for (const v of [null, undefined, 'x', 5, [], true]) assert.equal(checkAds(v).ok, false);
  assert.match(errorsOf((d) => { d.extra = 1; }).ads, /unknown field "extra"/);
  assert.match(errorsOf((d) => { delete d.pages; }).pages, /missing/);
  assert.match(errorsOf((d) => { d.on = 'true'; }).on, /true or false/);
  assert.match(errorsOf((d) => { d.on = 1; }).on, /true or false/);
  assert.match(errorsOf((d) => { d.pages.post = 'yes'; })['pages.post'], /true or false/);
  assert.match(errorsOf((d) => { delete d.pages.legal; })['pages.legal'], /missing/);
  assert.match(errorsOf((d) => { d.pages.search = true; }).pages, /unknown field "search"/);
  assert.match(errorsOf((d) => { d.pages = []; }).pages, /object/);
  assert.match(errorsOf((d) => { d.units.sidebar = { phone: null, desktop: null }; })['units.sidebar'], /unknown placement/);
  assert.match(errorsOf((d) => { d.units.__proto__ = { phone: null, desktop: null }; d.units.constructor = { phone: null, desktop: null }; })['units.constructor'], /unknown placement/);
  assert.match(errorsOf((d) => { d.units.postTop = null; })['units.postTop'], /object/);
  assert.match(errorsOf((d) => { d.units.postTop = { phone: null }; })['units.postTop.desktop'], /missing/);
  assert.match(errorsOf((d) => { d.units.postTop.tablet = null; })['units.postTop'], /unknown field "tablet"/);
  assert.match(errorsOf((d) => { d.units.postTop.phone = '<script>'; })['units.postTop.phone'], /object or null/);
  assert.match(errorsOf((d) => { d.auto.banner = { on: false, tag: null }; }).auto, /unknown field "banner"/);
  assert.match(errorsOf((d) => { delete d.auto.autotag; })['auto.autotag'], /missing/);
  assert.match(errorsOf((d) => { d.auto.popunder.on = 'on'; })['auto.popunder.on'], /true or false/);
  assert.match(errorsOf((d) => { d.auto.popunder.on = true; })['auto.popunder.tag'], /no tag/);
  assert.match(errorsOf((d) => { d.auto.popunder.html = '<script>'; })['auto.popunder'], /unknown field "html"/);
  const many = errorsOf((d) => { d.on = 2; d.pages.home = 0; d.units.postTop.phone = 7; });
  assert.deepEqual(Object.keys(many).sort(), ['on', 'pages.home', 'units.postTop.phone'], 'one reason per field, all at once');
});

test('checkAds: no < or > anywhere, and a missing placement is simply empty', () => {
  assert.match(errorsOf((d) => { d.units.postTop.desktop = { ...AB(728, 90), host: '<b>.example' }; }).ads, /< or >/);
  const d = adsDefaults();
  delete d.units.homeMid;
  assert.equal(checkAds(d).ok, true);
});

test('checkAds: a unit must be one of the three kinds, complete, with nothing added', () => {
  const at = (unit, place = 'postText', device = 'desktop') => errorsOf((d) => { d.units[place][device] = unit; })[`units.${place}.${device}`];
  assert.equal(at(AB()), undefined);
  assert.equal(at(CB()), undefined);
  assert.equal(at(AN, 'postEnd'), undefined);
  assert.match(at({ ...AB(), html: 'x' }), /unknown field "html"/);
  assert.match(at({ ...AB(), key: KEY.toUpperCase() }), /32 characters/);
  assert.match(at({ ...AB(), key: undefined }), /key/);
  assert.match(at({ ...AB(), host: '10.0.0.1' }), /domain name/);
  assert.match(at({ ...AB(), host: `${HOST}:8443` }), /domain name/);
  assert.match(at({ ...AB(), host: `https://${HOST}` }), /domain name/);
  assert.match(at({ ...AB(), width: '300' }), /whole numbers/);
  assert.match(at({ ...AB(), width: 301 }), /size must be one of/);
  assert.match(at({ network: 'adsterra', format: 'banner', key: KEY, host: HOST }), /"width" is missing/);
  assert.match(at({ ...AN, width: 300 }, 'postEnd'), /unknown field "width"/);
  assert.match(at({ ...CB(), zone: 1234567 }), /as text/);
  assert.match(at({ ...CB(), zone: 'abc' }), /4 to 12 digits/);
  assert.match(at({ ...CB(), key: KEY }), /unknown field "key"/);
  assert.match(at({ network: 'adsense', format: 'banner' }), /must be an Adsterra banner/);
  assert.match(at({ network: 'adsterra', format: 'popunder', host: HOST, path: `a/b/c/${KEY}.js` }), /must be an Adsterra banner/);
  assert.match(at([]), /object or null/);
  assert.match(at('adsterra:banner'), /object or null/);
});

test('checkAds: every placement takes only the sizes that fit it on that screen', () => {
  const at = (unit, place, device) => errorsOf((d) => { d.units[place][device] = unit; })[`units.${place}.${device}`];
  for (const [place, p] of Object.entries(PLACEMENTS)) {
    for (const device of ['phone', 'desktop']) {
      for (const s of AD_SIZES) {
        const [w, h] = s.split('x').map(Number);
        const ok = p[device].includes(s);
        assert.equal(at(AB(w, h), place, device) === undefined, ok, `${place} ${device} ${s} adsterra`);
        assert.equal(at(CB(w, h), place, device) === undefined, ok, `${place} ${device} ${s} adcash`);
      }
      assert.equal(at(AN, place, device) === undefined, p.native && p[device].length > 0, `${place} ${device} native`);
    }
  }
  assert.match(at(AB(300, 250), 'postSide', 'phone'), /nothing can be shown here on a phone/);
  assert.match(at(AB(728, 90), 'postTop', 'phone'), /does not fit here; use 320x50/);
  assert.match(at(AN, 'postTop', 'desktop'), /native banner does not fit/);
  assert.equal(checkUnit(AB(728, 90)), '', 'without a placement only the unit itself is checked');
  assert.match(checkUnit(AB(), 'nowhere', 'phone'), /unknown placement/);
  assert.match(checkUnit(AB(), 'postTop', 'tv'), /unknown screen/);
});

test('checkAds: each automatic format takes only its own kinds of tag', () => {
  const P = { network: 'adsterra', format: 'popunder', host: HOST, path: `ab/cd/ef/${KEY}.js` };
  const S = { ...P, format: 'socialbar' };
  const T = { network: 'adcash', format: 'autotag', zone: 'abc1defg23' };
  const at = (slot, tag) => errorsOf((d) => { d.auto[slot] = { on: true, tag }; })[`auto.${slot}.tag`];
  assert.equal(at('popunder', P), undefined);
  assert.equal(at('popunder', { network: 'adcash', format: 'pop', zone: '7654321' }), undefined);
  assert.equal(at('socialBar', S), undefined);
  assert.equal(at('socialBar', { network: 'adcash', format: 'inpagepush', zone: '7654321', maxAds: 2 }), undefined);
  assert.equal(at('autotag', T), undefined);
  assert.match(at('popunder', S), /this place takes/);
  assert.match(at('socialBar', P), /this place takes/);
  assert.match(at('autotag', P), /this place takes/);
  assert.match(at('popunder', T), /this place takes/);
  assert.match(at('popunder', AB()), /this place takes/);
  assert.match(at('popunder', { ...P, path: `../cd/ef/${KEY}.js` }), /path must look like/);
  assert.match(at('popunder', { ...P, path: `ab/cd/ef/${KEY}.js?x` }), /path must look like/);
  assert.match(at('popunder', { ...P, host: 'evil.example:1' }), /domain name/);
  assert.match(at('popunder', { ...P, extra: 1 }), /unknown field "extra"/);
  assert.match(at('autotag', { ...T, zone: 'ABC1DEFG23' }), /10 lower-case/);
  assert.match(at('autotag', { ...T, maxAds: 1 }), /unknown field "maxAds"/);
  assert.match(at('socialBar', { network: 'adcash', format: 'inpagepush', zone: '7654321', maxAds: 0 }), /1 to 20/);
  assert.match(at('popunder', { network: 'adcash', format: 'pop', zone: '7654321', maxAds: 2 }), /unknown field "maxAds"/);
  assert.match(at('popunder', 'x'), /object or null/);
  assert.match(checkAutoTag(P, 'sticky'), /unknown automatic format/);
});
