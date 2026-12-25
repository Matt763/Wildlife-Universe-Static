// The ads manager on this site's pages: nothing at all while it is off, the right slots per page kind when it is on,
// the cookie notice, the legal text that stays true, paging and the service worker.
//   node --no-warnings --test tools/tests/ads-site.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { site, posts, categories, ROOT } from '../../src/lib/data.mjs';
import { homePage } from '../../src/templates/home.mjs';
import { categoryPages, labelPages, latestPages, redListPages, searchPage } from '../../src/templates/listing.mjs';
import { articlePage } from '../../src/templates/article.mjs';
import { staticPages, notFoundPage, newsletterPage } from '../../src/templates/static.mjs';
import { adsDefaults, checkAds, checkForSite, inTextCount, parseTag, PAGE_KINDS, SITE_PAGES } from '../../src/lib/ads-config.mjs';
import { topBlocks } from '../../src/lib/ads-render.mjs';
import { CONSENT_KEY, VIDEO_VISIT_KEY, VIDEO_LAST_KEY } from '../../src/lib/ads.mjs';
import { postVideos } from '../../src/lib/post-video.mjs';
import { fullSetting, KEY, HOST, OTHER, REAL } from './fixtures/ads-setting.mjs';

const COMMITTED = JSON.parse(readFileSync(join(ROOT, 'content', 'site.json'), 'utf8')).ads;
const cat = categories.find((c) => c.count > 30);
const labelled = categories.find((c) => c.labels.some((l) => l.count > 3));
const label = labelled.labels.find((l) => l.count > 3);
const words = (p) => readFileSync(join(ROOT, 'content', 'posts', `${p.slug}.html`), 'utf8').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
const longPost = posts.find((p) => words(p) > 1200);
const KIND = { home: 'home', post: 'post', category: 'listing', categoryPage2: 'listing', label: 'listing', latest: 'listing', about: 'page', team: 'page', credits: 'page', privacy: 'legal', cookies: 'legal', terms: 'legal' };
const NEVER = ['search', 'notFound', 'newsletter', 'contact', 'advertise', 'sitemap', 'redlist'];

// one page of every kind the site builds, with the given setting
function sample(ads) {
  const before = site.ads;
  if (ads === undefined) delete site.ads; else site.ads = ads;
  try {
    const st = Object.fromEntries(staticPages().map((p) => [p.path, p.html]));
    const cats = categoryPages(cat);
    return {
      home: homePage(), post: articlePage(longPost).html, category: cats[0].html, categoryPage2: cats[1].html, label: labelPages(labelled, label)[0].html, latest: latestPages()[0].html,
      about: st['/about/'], team: st['/team/'], credits: st['/credits/'], privacy: st['/legal/privacy/'], cookies: st['/legal/cookies/'], terms: st['/legal/terms/'],
      search: searchPage().html, notFound: notFoundPage().html, newsletter: newsletterPage().html, contact: st['/contact/'], advertise: st['/advertise/'], sitemap: st['/sitemap/'], redlist: redListPages()[0].html,
    };
  } finally { if (before === undefined) delete site.ads; else site.ads = before; }
}
// what build.mjs does to a page before it writes it (blank lines and indentation go)
const built = (h) => h.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
const slotsOf = (h) => [...h.matchAll(/data-ads-slot="([A-Za-z]+)"/g)].map((m) => m[1]);
const SLOT = /<div class="ad-slot[^>]*hidden><span class="ad-slot__label">Advertisements<\/span><div class="ad-slot__box"><\/div><\/div>/g;
const AD_LANE = /<div class="rad" data-ad-lane[^>]*><div class="rad__stick">[\s\S]*?<\/div><\/div><\/div><\/div>/g;
const LINK = '<link rel="stylesheet" href="__ADSCSS__">';
const SCRIPT = /<script src="__ADSJS__" defer data-consent-key="wu-cookie-consent" data-notice data-cookie-href="\/legal\/cookies\/" data-privacy-href="\/legal\/privacy\/"[^>]*><\/script>/;
const NO_AD = /Adsterra|Adcash|ad-slot|__ADS|data-ads-slot|data-cookie-choices|wu-cookie-consent|highperformanceformat|acscdn/;

const OFF = sample(undefined);
const ON = sample(fullSetting());

// The owner changes it in the app, so only its validity is fixed here, never what it holds.
test('the committed setting is valid', () => {
  assert.equal(checkAds(COMMITTED).ok, true);
  assert.deepEqual(checkForSite(COMMITTED, 'wildlife'), {});
});

test('off: every page is byte for byte what it is without the ads manager, whatever is stored under the switches', () => {
  const masterOff = fullSetting(); masterOff.on = false;
  const pagesOff = fullSetting(); for (const k of PAGE_KINDS) pagesOff.pages[k] = false;
  const nothingSet = adsDefaults(); nothingSet.on = true; for (const k of PAGE_KINDS) nothingSet.pages[k] = true;
  const broken = fullSetting(); broken.units.postTop.phone.host = 'evil.example/"><script>';
  for (const [name, setting] of Object.entries({ committed: { ...COMMITTED, on: false }, masterOff, pagesOff, nothingSet, broken, garbage: 'on', nothing: null })) {
    const got = sample(setting);
    for (const k of Object.keys(OFF)) assert.equal(built(got[k]), built(OFF[k]), `${name}: ${k}`);
  }
  for (const k of Object.keys(OFF)) assert.doesNotMatch(OFF[k], NO_AD, k);
});

test('on: each kind of page carries its own slots and nothing else changes on it but one stylesheet, one script and honest text', () => {
  const want = {
    home: ['homeTop', 'homeMid', 'homeMid', 'homeMid'], category: ['listTop', 'listEnd'], categoryPage2: ['listTop', 'listEnd'], label: ['listTop', 'listEnd'], latest: ['listTop', 'listEnd'],
    about: ['pageEnd'], team: ['pageEnd'], credits: ['pageEnd'], privacy: ['legalEnd'], cookies: ['legalEnd'], terms: ['legalEnd'],
  };
  for (const [k, names] of Object.entries(want)) assert.deepEqual(slotsOf(ON[k]), names, k);
  const post = slotsOf(ON.post);
  assert.equal(post[0], 'postTop');
  const end = post.indexOf('postEnd');
  const inText = post.slice(1, end);
  assert.ok(inText.length >= 5 && inText.length <= 8 && inText.every((n) => n === 'postText'), `a long article carries five to eight in-text ads, got ${inText.length}`);
  assert.deepEqual(post.slice(end + 1), ['sideTop', 'sideEnd'], 'the side panel after the text');
  assert.ok(slotsOf(ON.home).length <= 4, 'at most four on the home page');
  // with the slots, the stylesheet link, the script and the footer link taken away, a page without legal wording is the off page
  const strip = (h) => built(h.replace(AD_LANE, '').replace(' data-ads-column=".reader__main" data-ads-items="[data-card]"', '').replace(SLOT, '').replace(LINK, '').replace(SCRIPT, '').replace('<li><a href="/legal/cookies/#choice" data-cookie-choices>Cookie choices</a></li>', ''));
  for (const k of ['home', 'post', 'category', 'categoryPage2', 'label', 'latest', 'team', 'credits', 'terms']) assert.equal(strip(ON[k]), built(OFF[k]), k);
  for (const k of Object.keys(KIND)) {
    assert.equal(ON[k].split(LINK).length, 2, `${k}: the stylesheet once`);
    assert.equal(ON[k].match(new RegExp(SCRIPT.source, 'g')).length, 1, `${k}: the script once`);
    assert.ok(ON[k].indexOf('__ADSJS__') > ON[k].indexOf('src="__JS__"'), `${k}: after the site's own script`);
    assert.doesNotMatch(ON[k].replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''), /<script(?![^>]*\bsrc=)[^>]*>[^<]*(?:atOptions|aclib)/, `${k}: no network code is printed into the page`);
  }
});

test('on: the pages that never carry ads hold no slot, no script and no automatic format', () => {
  for (const k of NEVER) {
    assert.deepEqual(slotsOf(ON[k]), [], k);
    assert.doesNotMatch(ON[k], /__ADSJS__|__ADSCSS__|data-auto-|Adsterra|highperformanceformat|acscdn/, k);
    // all that differs from the off page is the footer's link to the cookie choice (and, on the Advertise page, its two sentences)
    if (k !== 'advertise') assert.equal(built(ON[k].replace('<li><a href="/legal/cookies/#choice" data-cookie-choices>Cookie choices</a></li>', '')), built(OFF[k]), k);
  }
});

test('each page switch works alone, and the master switch rules them all', () => {
  for (const kind of PAGE_KINDS) {
    const s = fullSetting();
    for (const k of PAGE_KINDS) s.pages[k] = k === kind;
    const got = sample(s);
    for (const [k, pageKind] of Object.entries(KIND)) {
      if (pageKind === kind) assert.ok(slotsOf(got[k]).length > 0, `${kind} on: ${k} has slots`);
      else assert.deepEqual(slotsOf(got[k]), [], `${kind} on: ${k} has none`);
      const notice = k === 'privacy' || k === 'cookies';
      assert.equal(got[k].includes('__ADSJS__'), pageKind === kind || notice, `${kind} on: ${k} script`);
    }
  }
});

test('the phone unit and the desktop unit both travel with the slot; a placement with nothing set prints nothing', () => {
  const top = /<div class="ad-slot ad-slot--postTop" data-ads-slot="postTop" data-phone="([^"]+)" data-desktop="([^"]+)" data-no-listen hidden>/.exec(ON.post);
  assert.deepEqual([top[1], top[2]], [`adsterra:banner:${HOST}:${KEY}/invoke.js:${KEY}:320x50`, `adsterra:banner:${HOST}:${KEY}/invoke.js:${KEY}:728x90`]);
  const s = fullSetting();
  s.units.postTop = { phone: null, desktop: null };
  s.units.postEnd.desktop = null;
  s.units.listEnd = { phone: null, desktop: null };
  const got = sample(s);
  assert.equal(slotsOf(got.post).includes('postTop'), false);
  assert.match(got.post, /data-ads-slot="postEnd" data-phone="adsterra:native:[^"]+" data-no-listen hidden>/);
  assert.deepEqual(slotsOf(got.category), ['listTop']);
});

test('in-text ads stand between paragraphs of the article, never inside or beside a list, table, figure or heading, and never last', () => {
  const body = /<div class="prose" id="article">([\s\S]*?)<\/div>\s*(?:<section class="faq|<\/article>)/.exec(ON.post)[1];
  const blocks = topBlocks(body);
  const isAd = (b) => body.slice(b.start, b.end).startsWith('<div class="ad-slot');
  const ads = blocks.map((b, i) => (isAd(b) ? i : -1)).filter((i) => i >= 0);
  assert.equal(ads.length, slotsOf(ON.post).filter((n) => n === 'postText').length);
  assert.equal(ads.length, inTextCount(blocks.filter((b) => !isAd(b)).reduce((n, b) => n + b.words, 0), 'more'), 'as many as the length of the text allows');
  for (const i of ads) {
    assert.equal(blocks[i - 1].kind, 'p', 'a paragraph before');
    assert.ok(blocks[i + 1], 'never the last thing in the article');
    assert.equal(blocks[i + 1].kind, 'p', 'a paragraph after');
  }
  for (let k = 1; k < ads.length; k++) assert.ok(ads[k] - ads[k - 1] >= 3, 'at least two paragraphs between two ads');
  assert.ok(ads[0] >= 2, 'the first one comes after the second paragraph at the earliest');
  // the stored article is untouched: the slots are added when the page is made
  assert.doesNotMatch(readFileSync(join(ROOT, 'content', 'posts', `${longPost.slug}.html`), 'utf8'), /ad-slot/);
});

test('listings: the slots stand outside the grid that paging swaps, and the paging code still finds its grid', () => {
  for (const k of ['category', 'categoryPage2', 'label', 'latest']) {
    const h = ON[k];
    const grid = h.indexOf('data-paged'), nav = h.indexOf('<nav class="pagination"'), top = h.indexOf('data-ads-slot="listTop"'), end = h.indexOf('data-ads-slot="listEnd"');
    assert.ok(top > 0 && top < h.indexOf('<section class="section section--tight" id="articles">'), `${k}: listTop above the list`);
    assert.ok(end > grid, `${k}: listEnd after the cards`);
    if (nav > 0) assert.ok(end < nav, `${k}: and before the page numbers`);
    const gridHtml = /<div class="grid grid--3" data-paged[^>]*>([\s\S]*?)<\/div><div class="ad-slot ad-slot--listEnd"/.exec(h);
    assert.ok(gridHtml, `${k}: the slot is the grid's next sibling`);
    assert.doesNotMatch(gridHtml[1], /ad-slot/, `${k}: no slot among the cards`);
  }
  // src/js/site.js: both places that look for the grid before the page numbers skip one ad slot (read from the source, not run)
  const js = readFileSync(join(ROOT, 'src', 'js', 'site.js'), 'utf8');
  assert.match(js, /const beforeNav = \(nav\) => \{ const el = nav && nav\.previousElementSibling; return el && el\.hasAttribute\('data-ads-slot'\) \? el\.previousElementSibling : el; \};/);
  assert.match(js, /const pgGrid = pgNav && beforeNav\(pgNav\) && beforeNav\(pgNav\)\.hasAttribute\('data-paged'\) \? beforeNav\(pgNav\) : null;/);
  assert.match(js, /const grid = beforeNav\(nav\);\n\s*return nav && grid && grid\.hasAttribute\('data-paged'\)/);
  assert.doesNotMatch(js, /pgNav\.previousElementSibling/);
});

test('automatic formats run only where a page of that kind may: never on a policy, the search page or the 404', () => {
  const auto = (h) => (/<script src="__ADSJS__"[^>]*>/.exec(h) || [''])[0].match(/data-auto-[a-z]+="[^"]+"/g) || [];
  for (const k of ['home', 'post', 'category', 'about']) assert.equal(auto(ON[k]).length, 3, k);
  for (const k of ['privacy', 'cookies', 'terms', ...NEVER]) assert.deepEqual(auto(ON[k]), [], k);
  const s = fullSetting();
  s.auto.popunder.on = false; s.auto.socialBar.on = false;
  assert.deepEqual(auto(sample(s).post), ['data-auto-autotag="adcash:autotag:abc1defg23"']);
  // only automatic formats, no banners: the page still loads the script, and holds no slot
  const only = adsDefaults(); only.on = true; only.pages.post = true; only.auto.autotag = { on: true, tag: fullSetting().auto.autotag.tag };
  const got = sample(only);
  assert.deepEqual(slotsOf(got.post), []);
  assert.equal(auto(got.post).length, 1);
  assert.equal(got.home.includes('__ADSJS__'), false);
});

test('the cookie notice: one storage key, the script asks only where ads are, and the footer offers the choice on every page', () => {
  assert.equal(CONSENT_KEY, 'wu-cookie-consent');
  const link = '<li><a href="/legal/cookies/#choice" data-cookie-choices>Cookie choices</a></li>';
  for (const k of Object.keys(ON)) assert.equal(ON[k].split(link).length, 2, `${k}: the footer link`);
  for (const k of Object.keys(OFF)) assert.equal(OFF[k].includes('data-cookie-choices'), false, k);
  assert.match(ON.cookies, /<h2 id="choice">\d+\. The cookie notice and your choice<\/h2>/, 'the link has somewhere to land without JavaScript');
  // the notice is built by ads.js (tools/tests/ads-client.test.mjs); these pages give it its two links
  assert.match(ON.post, SCRIPT);
  assert.ok(ON.cookies.includes('__ADSJS__') && ON.privacy.includes('__ADSJS__'), 'the choice can be changed where it is explained');
  const noLegal = fullSetting(); noLegal.pages.legal = false;
  const got = sample(noLegal);
  assert.deepEqual(slotsOf(got.cookies), []);
  assert.match(got.cookies, SCRIPT, 'also when the policies carry no ads');
  assert.equal(got.terms.includes('__ADSJS__'), false);
});

test('legal text: with ads on, no page says the site has no advertising network, and the policies say what really happens', () => {
  const untrue = [/uses no advertising network/, /No ad networks/, /no third-party ad cookies/, /runs no advertising or cross-site tracking/, /Why there is no cookie banner/, /does not interrupt you with a consent banner/, /None of it is used for advertising/, /Nothing is stored for statistics or advertising/];
  for (const re of untrue) {
    assert.ok(Object.values(OFF).some((h) => re.test(h)), `${re}: printed today`);
    for (const [k, h] of Object.entries(ON)) assert.doesNotMatch(h, re, `${k}: ${re}`);
  }
  const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const privacy = text(ON.privacy), cookies = text(ON.cookies);
  for (const [name, t] of [['privacy', privacy], ['cookies', cookies]]) {
    assert.match(t, /Adsterra and Adcash/, `${name}: names the networks`);
    assert.match(t, /Accept/, `${name}: only after Accept`);
    assert.match(t, /Cookie choices/, `${name}: how to change the choice`);
  }
  assert.match(ON.privacy, /<h2 id="ads">\d+\. Advertising<\/h2>/);
  assert.match(privacy, /loaded only after you choose Accept in the cookie notice/);
  for (const what of [/IP address/, /an identifier that does not name you/, /type, its language, the size of the screen/, /cookies or similar data in your browser's local storage/, /on other sites/, /We do not receive that data/]) assert.match(privacy, what);
  assert.match(privacy, /open in a new tab/, 'automatic formats are on: said so');
  assert.match(ON.privacy, /href="https:\/\/adsterra\.com\/privacy-policy\/"[^>]*>Adsterra's privacy policy<\/a> and <a href="https:\/\/adcash\.com\/privacy-policy\/"/);
  assert.match(privacy, /Showing network advertisements Legal ground Your consent, given in the cookie notice/);
  assert.match(cookies, /wu-cookie-consent Kind Local storage What it holds Your answer to the cookie notice: accepted or rejected/);
  assert.match(cookies, /Nothing is loaded from an advertising network before you press Accept/);
  assert.match(text(ON.about), /shows advertisements supplied by the advertising networks Adsterra and Adcash, and only to readers who accept them/);
  assert.match(text(ON.advertise), /separate from the network advertisements described in the privacy policy/);

  // one network only, no automatic format: the text names that one and says nothing of new tabs
  const one = fullSetting();
  one.auto = adsDefaults().auto;
  one.video = adsDefaults().video;
  for (const u of Object.values(one.units)) for (const d of ['phone', 'desktop']) if (u[d] && u[d].network === 'adcash') u[d] = null;
  const single = sample(one);
  assert.match(text(single.privacy), /from the advertising network Adsterra\./);
  assert.doesNotMatch(single.privacy + single.cookies + single.about, /Adcash|open in a new tab/);

  // off: the old wording is printed, untouched
  assert.match(OFF.cookies, /<h2 id="banner">\d+\. Why there is no cookie banner<\/h2>/);
  assert.doesNotMatch(OFF.privacy, /id="ads"/);
});

test('nothing printed for an ad can break out of its attribute: the page carries checked fields only', () => {
  for (const [k, h] of Object.entries(ON)) {
    for (const m of h.matchAll(/data-(?:phone|desktop|auto-[a-z]+)="([^"]*)"/g)) assert.match(m[1], /^[a-z0-9:.\/x-]+$/, `${k}: ${m[1]}`);
    assert.doesNotMatch(h, /<script[^>]+src="(?:https?:)?\/\/(?!static\.cloudflareinsights\.com)/, `${k}: no network script tag is printed, ads.js adds them after Accept`);
  }
});

test('the owner\'s real units: stored as parsed, printed as fields, and the same unit may repeat down an article', () => {
  const s = adsDefaults();
  s.on = true; s.pages.post = true; s.layout = 'manual'; s.amount = 'more';
  const b300 = parseTag(REAL.bannerOf(...REAL.others[1])).tag;
  s.units.postTop = { phone: parseTag(REAL.banner).tag, desktop: parseTag(REAL.bannerOf(...REAL.others[0])).tag };
  s.units.postText = { phone: b300, desktop: b300 };
  s.units.postEnd = { phone: parseTag(REAL.native).tag, desktop: { ...parseTag(REAL.adcashBanner).tag, width: 336, height: 280 } };
  s.auto.popunder = { on: true, tag: parseTag(REAL.popunder, 'popunder').tag };
  s.auto.socialBar = { on: true, tag: parseTag(REAL.socialBar, 'socialbar').tag };
  s.auto.autotag = { on: true, tag: parseTag(REAL.adcashAutoTag).tag };
  assert.deepEqual(checkAds(s), { ok: true, errors: {} });
  const h = sample(s).post;
  assert.match(h, /data-ads-slot="postTop" data-phone="adsterra:banner:bauval\.org:22\/47d45d18625ad46ec8c6be073f68eeb2:47d45d18625ad46ec8c6be073f68eeb2:320x50" data-desktop="adsterra:banner:bauval\.org:22\/d4eff03597eb2e4279de5f2886ee53be:d4eff03597eb2e4279de5f2886ee53be:728x90"/);
  const inText = h.match(/data-ads-slot="postText" data-phone="adsterra:banner:bauval\.org:22\/74cc6eb38da2e302f655d61ae1b2ce10:74cc6eb38da2e302f655d61ae1b2ce10:300x250"/g);
  assert.ok(inText.length >= 5, 'the one 300x250 unit repeats in the text');
  assert.match(h, /data-ads-slot="postEnd" data-phone="adsterra:native:bauval\.org:21\/08f27b7926eb9d15b3bbf7f10b8051c3:08f27b7926eb9d15b3bbf7f10b8051c3" data-desktop="adcash:banner:12594038:336x280"/);
  assert.match(h, /data-auto-socialbar="adsterra:socialbar:bauval\.org:14\/ece6a49dfc1438335764d75a9b67c3e1" data-auto-popunder="adsterra:popunder:abscloud\.org:1\/43145ed464cbf26e18acc56c40cd5238" data-auto-autotag="adcash:autotag:a0wqptuneg"/);
  assert.doesNotMatch(h, /<script[^>]+src="[^"]*(?:bauval|abscloud|acscdn)/, 'no network script is printed: ads.js adds them after Accept');
});

test('the service worker: the page cache is named after the ads setting, so a change of it drops the saved pages', () => {
  const sw = readFileSync(join(ROOT, 'src', 'js', 'sw.js'), 'utf8');
  assert.match(sw, /PAGES = 'wu-pages-v1__PAGES_TAG__'/);
  assert.match(sw, /for \(const k of await caches\.keys\(\)\) if \(!KEEP\.includes\(k\)\) await caches\.delete\(k\);/);
  const build = readFileSync(join(ROOT, 'build.mjs'), 'utf8');
  assert.match(build, /\.replace\('__PAGES_TAG__', ADS_ON \? '-ads-' \+ hash\(JSON\.stringify\(site\.ads\)\) : ''\)/);
  // ads are never started in a page that is only prerendered (site.js asks the browser to prerender on hover): ads.js waits
  const ads = readFileSync(join(ROOT, 'src', 'js', 'ads.js'), 'utf8');
  assert.match(ads, /doc\.prerendering/);
  assert.match(ads, /prerenderingchange/);
});

test('the response headers are not loosened for ads', () => {
  const headers = readFileSync(join(ROOT, 'static', '_headers'), 'utf8');
  assert.doesNotMatch(headers, /adsterra|adcash|acscdn|highperformanceformat|unsafe-eval/i);
});

test('the stylesheet: hidden slots take no room, banners are centred, the notice follows the theme, print hides both', () => {
  const css = readFileSync(join(ROOT, 'src', 'ads.css'), 'utf8');
  assert.match(css, /\.ad-slot\[hidden\] \{ display: none; \}/);
  assert.doesNotMatch(css, /is-armed/, 'no slot waits for the viewport any more');
  assert.match(css, /\.ad-slot \{[^}]*align-items: center/);
  assert.match(css, /@media print \{ \.ad-slot, \.ads-consent \{ display: none !important; \} \}/);
  assert.match(css, /\.ads-consent__card \{[^}]*background: var\(--bg-card\); color: var\(--fg\)/);
  assert.match(css, /\.ads-consent__actions \{ display: grid; grid-template-columns: 1fr 1fr;/, 'Accept and Decline are the same size');
  assert.doesNotMatch(css, /url\(|@import|#c9a|gold/i);
});

test('the shared files are the pinned ones (the Mayobe Bros copies must be the same bytes)', () => {
  const sha = (f) => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
  const pins = JSON.parse(readFileSync(join(ROOT, 'tools', 'tests', 'ads-shared.json'), 'utf8'));
  assert.deepEqual({ 'ads-config.mjs': sha('src/lib/ads-config.mjs'), 'ads-render.mjs': sha('src/lib/ads-render.mjs'), 'ads.js': sha('src/js/ads.js'), 'ads-video.js': sha('src/js/ads-video.js') }, pins, 'a shared file changed: copy it to the other site and update both pin files');
});

/* ------------------------------------------------------------------ a video of the site's own in an article, and the advert before it */
const MP4 = '/media/shorts/african-penguin.mp4', POSTER = '/media/shorts/african-penguin.webp';
const AUTHOR = `<figure class="wu-video"><video src="${MP4}" poster="${POSTER}" controls playsinline preload="none">\n</video><figcaption>African penguins coming ashore.</figcaption></figure>`;
const PRINTED = `<figure class="wu-video"><div class="wu-video__frame"><video controls playsinline preload="none" poster="${POSTER}" aria-label="African penguins coming ashore."><source src="${MP4}" type="video/mp4">Your browser cannot play this video. <a href="${MP4}">Download the video</a>.</video></div><figcaption>African penguins coming ashore.</figcaption></figure>`;
const longSource = readFileSync(join(ROOT, 'content', 'posts', `${longPost.slug}.html`), 'utf8');
const withVideo = longSource.replace('</p>', `</p>\n${AUTHOR}`);
const postPage = (ads, source) => {
  const before = site.ads;
  if (ads === undefined) delete site.ads; else site.ads = ads;
  try { return articlePage(longPost, source).html; } finally { if (before === undefined) delete site.ads; else site.ads = before; }
};
const videoOnly = () => { const s = adsDefaults(); s.on = true; s.pages.post = true; s.video = { ...s.video, on: true, tag: { network: 'adcash', format: 'vast', zone: '12594738' } }; return s; };
const VIDEO_SCRIPT = '<script src="__ADSVIDEOJS__" defer data-consent-key="wu-cookie-consent" data-videos=".wu-video video" data-visit-key="wu-ad-video-visit" data-last-key="wu-ad-video-last" data-tag="adcash:vast:12594738" data-skip-after="5" data-every-minutes="10" data-per-visit="3" data-min-seconds="60"></script>';
const PLAYER = '<link rel="stylesheet" href="__PVCSS__"><script src="__PVJS__" defer></script>';

test('an article may hold a video of the site\'s own in one exact shape, and nothing else that plays', () => {
  const ok = (html, opts) => postVideos(html, opts);
  assert.deepEqual(ok(AUTHOR), { html: PRINTED, count: 1, dropped: 0 });
  assert.deepEqual(ok(longSource), { html: longSource, count: 0, dropped: 0 }, 'an article without one is untouched');
  const any = { exists: () => true };
  // the smallest form, WebM, and captions
  assert.equal(ok('<figure class="wu-video"><video src="/media/video/a.webm"></video></figure>', any).html, '<figure class="wu-video"><div class="wu-video__frame"><video controls playsinline preload="none"><source src="/media/video/a.webm" type="video/webm">Your browser cannot play this video. <a href="/media/video/a.webm">Download the video</a>.</video></div></figure>');
  const tracked = ok('<figure class="wu-video"><video src="/media/video/a.mp4" preload="metadata" controls>\n<track kind="captions" src="/media/video/a.en.vtt" srclang="en" label="English" default>\n<track kind="subtitles" src="/media/video/a-sw.vtt" srclang="sw" label="Kiswahili">\n</video></figure>', any);
  assert.deepEqual([tracked.count, tracked.dropped], [0, 1], 'a.en.vtt has a dot in its name: refused, so the whole figure goes');
  const tracks = ok('<figure class="wu-video"><video src="/media/video/a.mp4" preload="metadata" controls>\n<track kind="captions" src="/media/video/a-en.vtt" srclang="en" label="English" default>\n<track kind="subtitles" src="/media/video/a-sw.vtt" srclang="sw" label="Kiswahili">\n</video></figure>', any);
  assert.deepEqual([tracks.count, tracks.dropped], [1, 0]);
  assert.match(tracks.html, /<source src="\/media\/video\/a\.mp4" type="video\/mp4"><track kind="captions" src="\/media\/video\/a-en\.vtt" srclang="en" label="English" default><track kind="subtitles" src="\/media\/video\/a-sw\.vtt" srclang="sw" label="Kiswahili">Your browser/);
  assert.match(tracks.html, /<video controls playsinline preload="none">/, 'the page prints its own attributes, whatever the article said');

  const bad = [
    '<figure class="wu-video"><video src="https://evil.example/a.mp4"></video></figure>',
    '<figure class="wu-video"><video src="//evil.example/media/a.mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/../secret/a.mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4?x=1"></video></figure>',
    '<figure class="wu-video"><video src="/img/a.mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.m3u8"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" autoplay></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" autoplay muted loop></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" onplay="x()"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" onerror=alert(1)></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" src="/media/b.mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" poster="https://evil.example/p.jpg"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" poster="/media/p.svg"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" data-no-plyr></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4" style="position:fixed"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><source src="https://evil.example/a.mp4" type="video/mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><script>x()</script></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4">Text</video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><track kind="metadata" src="/media/a.vtt" srclang="en" label="English"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><track kind="captions" src="https://evil.example/a.vtt" srclang="en" label="English"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><track kind="captions" src="/media/a.vtt" srclang="en" label="A&quot;b"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"><track kind="captions" src="/media/a.vtt" srclang="en" label="English" default><track kind="captions" src="/media/b.vtt" srclang="sw" label="Kiswahili" default></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"></video><figcaption>A <b>bold</b> caption</figcaption></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"></video><figcaption>A "quoted" caption</figcaption></figure>',
    '<figure class="wu-video" id="x"><video src="/media/a.mp4"></video></figure>',
    '<figure class="wu-video hero"><video src="/media/a.mp4"></video></figure>',
    '<figure class="wu-video"><video src="/media/a.mp4"></video><iframe src="https://evil.example/"></iframe></figure>',
    '<video src="/media/a.mp4" controls></video>',
    '<video autoplay muted loop><source src="https://evil.example/a.mp4"></video>',
    '<audio src="https://evil.example/a.mp3" autoplay></audio>',
    '<VIDEO SRC="/media/a.mp4"></VIDEO>',
    '<p>Text</p><source src="x"><track src="y">',
  ];
  for (const b of bad) {
    const r = ok(`<p>Before.</p>${b}<p>After.</p>`, any);
    assert.equal(r.count, 0, b);
    assert.ok(r.dropped >= 1, b);
    assert.doesNotMatch(r.html, /<video|<audio|<source|<track|evil\.example|wu-video|<script|<iframe/i, b);
    assert.match(r.html, /^<p>Before\.<\/p>.*<p>After\.<\/p>$/s, 'the text around it stays');
  }
  // a file that is not on the site is refused
  assert.deepEqual([ok('<figure class="wu-video"><video src="/media/video/not-here.mp4"></video></figure>').count, ok(AUTHOR.replace(POSTER, '/media/shorts/not-here.webp')).count], [0, 0]);
  // one good figure beside a bad one: the good one stays
  const mixed = ok(`${AUTHOR}<video src="https://evil.example/x.mp4" autoplay></video>`);
  assert.deepEqual([mixed.html, mixed.count, mixed.dropped], [PRINTED, 1, 1]);
});

test('an article with a video: the figure, its player and its stylesheet, and nothing of the ads manager while ads are off', () => {
  const plain = postPage(undefined, longSource), page = postPage(undefined, withVideo);
  assert.equal(postPage(undefined), plain, 'the build reads the same text from content/posts/');
  assert.ok(page.includes(PRINTED));
  assert.equal(page.split(PLAYER).length, 2, 'the player files, once');
  assert.ok(page.indexOf(PLAYER) < page.indexOf('__JS__'));
  assert.doesNotMatch(plain, /__PV|wu-video/);
  assert.doesNotMatch(page, NO_AD);
  assert.doesNotMatch(page, /__ADSVIDEOJS__|ads-video|youradexchange/);
  // every switch of the ads manager off, whatever is stored: the same page
  const masterOff = videoOnly(); masterOff.on = false;
  const pageOff = videoOnly(); pageOff.pages.post = false;
  const switchOff = videoOnly(); switchOff.video.on = false;
  for (const [name, s] of Object.entries({ defaults: adsDefaults(), masterOff, switchOff })) assert.equal(postPage(s, withVideo), page, name);
  assert.doesNotMatch(postPage(pageOff, withVideo), /__ADSVIDEOJS__|__ADSJS__/, 'articles switched off: no advert script on the article');
  // the player script and its stylesheet
  const pjs = readFileSync(join(ROOT, 'src', 'js', 'post-video.js'), 'utf8');
  assert.match(pjs, /storage: \{ enabled: false \}/, 'Plyr keeps nothing in the browser');
  assert.match(pjs, /\/vendor\/plyr\/plyr\.min\.js/);
  assert.doesNotMatch(pjs, /https?:\/\/|localStorage|sessionStorage|innerHTML|ads:/, 'the site\'s own files only, and not Plyr\'s built-in ads');
  assert.match(readFileSync(join(ROOT, 'src', 'post-video.css'), 'utf8'), /\.wu-video__frame \{ position: relative;/);
});

test('video adverts on: only an article with a video of its own loads the advert script, with the cookie notice beside it', () => {
  const s = videoOnly();
  const page = postPage(s, withVideo), off = postPage(undefined, withVideo);
  assert.equal(page.split(VIDEO_SCRIPT).length, 2);
  assert.match(page, SCRIPT, 'the script that shows the cookie notice');
  assert.ok(page.indexOf('__ADSVIDEOJS__') > page.indexOf('__ADSJS__') && page.indexOf('__ADSJS__') > page.indexOf('__PVJS__'), 'the player first, the advert script last');
  assert.ok(page.includes(LINK));
  assert.ok(page.includes(PRINTED), 'the video\'s own markup is what it is without adverts: nothing is fetched before the press');
  assert.deepEqual(slotsOf(page), [], 'no banner was switched on');
  // an article without a video: no advert script (the footer's "Cookie choices" link is the only change, as for any page while ads are live)
  const none = postPage(s, longSource);
  assert.doesNotMatch(none, /__ADSVIDEOJS__|__ADSJS__|__PV/);
  // no other kind of page, whatever it holds: the home page's films are YouTube and its shorts are short
  const all = sample(fullSetting());
  for (const k of Object.keys(all)) assert.doesNotMatch(all[k], /__ADSVIDEOJS__/, k);
  assert.match(all.home, /youtube|data-video/i);
  // with banners too
  const both = postPage(fullSetting(), withVideo);
  assert.equal(both.split('__ADSJS__').length, 2);
  assert.equal(both.split('__ADSVIDEOJS__').length, 2);
  assert.ok(slotsOf(both).length >= 3);
  assert.ok(off.length < page.length);
});

test('legal text for video adverts: said only while they are on, with both stored values in the table', () => {
  const pages = (ads) => { const x = sample(ads); return { privacy: x.privacy, cookies: x.cookies }; };
  const on = pages(fullSetting());
  assert.match(on.privacy, /An advertisement may also play before a video in an article, in the same player\. It is requested only when you press play, and only if you have accepted\./);
  assert.match(on.privacy, /href="\/legal\/cookies\/#terms"/);
  assert.match(on.cookies, new RegExp(`>${VIDEO_VISIT_KEY}</td>\\s*<td role="cell"><span[^>]*>Kind</span>Session storage</td>`));
  assert.match(on.cookies, new RegExp(`>${VIDEO_LAST_KEY}</td>\\s*<td role="cell"><span[^>]*>Kind</span>Local storage</td>`));
  assert.match(on.cookies, /except wu-ad-video-visit, which goes when you close the tab\./);
  assert.match(on.cookies, /id="terms"/);
  const noVideo = fullSetting(); noVideo.video.on = false;
  const off = pages(noVideo);
  assert.doesNotMatch(off.privacy + off.cookies, /before a video|wu-ad-video/);
  assert.match(off.cookies, /All of these stay until you clear them\. The three comment values/);
  assert.doesNotMatch(OFF.privacy + OFF.cookies, /before a video|wu-ad-video/);
  for (const t of [on.privacy, on.cookies]) assert.doesNotMatch(t.replace(/<[^>]+>/g, ' '), /Sorry|Please/);
  assert.deepEqual([VIDEO_VISIT_KEY, VIDEO_LAST_KEY], ['wu-ad-video-visit', 'wu-ad-video-last']);
});

test('the build writes the video files only when a page asks for them, and the advert styles sit in the ads stylesheet', () => {
  const b = readFileSync(join(ROOT, 'build.mjs'), 'utf8');
  assert.match(b, /if \(!f\.written\) \{ write\(f\.name, f\.text\); f\.written = true; \}/);
  for (const m of ['__PVJS__', '__PVCSS__', '__ADSVIDEOJS__']) assert.ok(b.includes(`'${m}'`), m);
  const css = readFileSync(join(ROOT, 'src', 'ads.css'), 'utf8');
  assert.match(css, /\.ad-video \{ position: absolute; inset: 0; z-index: 4; pointer-events: none;/);
  assert.match(css, /\.ad-video__skip \{[^}]*cursor: pointer/);
  assert.match(css, /\.ad-video__wait, \.ad-video__skip \{[^}]*min-height: 44px/);
  assert.match(css, /@media print \{ \.ad-video \{ display: none !important; \} \}/);
});

/* ------------------------------------------------------------------ the automatic layout and the side panel */
const pooled = (over = {}) => { const s = { ...adsDefaults(), on: true, pool: [parseTag(REAL.banner).tag, ...REAL.others.map((o) => parseTag(REAL.bannerOf(...o)).tag), { ...parseTag(REAL.adcashBanner).tag, width: 300, height: 250 }], ...over }; for (const k of SITE_PAGES.wildlife) s.pages[k] = true; return s; };
const panelOf = (h) => h.match(/<aside class="reader__rail"[\s\S]*?<\/aside>/)[0];
// what a phone shows of the panel: the core cards (rank 1) and the ads, in page order
const onPhone = (h) => [...panelOf(h).matchAll(/data-kind="([a-z0-9]+)" data-rank="1"|data-ads-slot="(side[A-Z][a-z]+)"/g)].map((m) => m[2] || m[1]);

test('automatic: five ads added once are enough for every page of the site', () => {
  const got = sample(pooled());
  const post = slotsOf(got.post);
  assert.equal(post[0], 'postTop');
  assert.deepEqual(post.slice(post.indexOf('postEnd')), ['postEnd', 'sideTop', 'sideMiddle', 'sideEnd']);
  assert.deepEqual(slotsOf(got.home), ['homeTop', 'homeMid', 'homeMid']);
  for (const k of ['category', 'categoryPage2', 'label', 'latest']) assert.deepEqual(slotsOf(got[k]), ['listTop', 'listEnd'], k);
  assert.deepEqual([slotsOf(got.about), slotsOf(got.privacy)], [['pageEnd'], ['legalEnd']]);
  for (const k of NEVER) assert.deepEqual(slotsOf(got[k]), [], k);
});

test('side panel: on every article, each ad follows a core card, so no two ads stand together on a phone', () => {
  const all = ['top', 'middle', 'low', 'end'];
  const before = site.ads;
  site.ads = pooled({ side: { phone: all, desktop: all } });
  try {
    for (const p of posts) {
      const shown = onPhone(articlePage(p).html);
      // four ads need four core cards; the few articles with three carry three
      const core = shown.filter((x) => !/^side/.test(x)).length;
      assert.deepEqual(shown.filter((x) => /^side/.test(x)), core > 3 ? ['sideTop', 'sideMiddle', 'sideLow', 'sideEnd'] : ['sideTop', 'sideMiddle', 'sideEnd'], p.slug);
      shown.forEach((x, i) => { if (/^side/.test(x)) assert.ok(i > 0 && !/^side/.test(shown[i - 1]), `${p.slug}: ${shown.join(' ')}`); });
    }
    site.ads = pooled({ side: { phone: ['low'], desktop: [] } });
    const one = panelOf(articlePage(longPost).html);
    assert.equal((one.match(/data-ad-lane/g) || []).length, 1);
    assert.match(one, /data-ads-column="\.reader__main" data-ads-items="\[data-card\]"/);
    site.ads = pooled({ side: { phone: [], desktop: [] } });
    assert.doesNotMatch(panelOf(articlePage(longPost).html), /data-ad-lane|data-ads-column/);
  } finally { site.ads = before; }
});

test('reader.js never moves an ad: only cards are put back, and the panel is laid out again when an ad appears', () => {
  const src = readFileSync(join(ROOT, 'src', 'js', 'reader.js'), 'utf8');
  assert.match(src, /if \(!ads\.includes\(order\[i\]\)\) stack\.insertBefore\(order\[i\], next\)/);
  assert.match(src, /if \(!u\.ad\) \{\s*u\.cards\.forEach\(\(it\) => holder\.append\(it\.c\)\);/);
  assert.match(src, /\$\$\('\[data-ads-slot\]', stack\)\.forEach\(\(s\) => seen\.observe\(s\)\)/);
});

test('another platform: named in the legal text without a link the site does not have, and its site check line on every page', () => {
  const got = sample(pooled({ pool: [...pooled().pool, OTHER(320, 50, 'A-ADS')], verify: [{ name: 'monetag', content: 'a1b2c3d4e5' }] }));
  const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text(got.privacy), /Adsterra, Adcash and A-ADS/);
  assert.match(text(got.privacy), /the privacy policy on A-ADS's own website/);
  assert.doesNotMatch(got.privacy, /href="(?:undefined|null)?"/);
  for (const [k, h] of Object.entries(sample({ ...adsDefaults(), verify: [{ name: 'monetag', content: 'a1b2c3d4e5' }] }))) {
    assert.equal(h.split('<meta name="monetag" content="a1b2c3d4e5">').length, 2, k);
    assert.equal(built(h.replace(/\n?<meta name="monetag"[^>]*>/, '')), built(OFF[k]), k);
  }
});
