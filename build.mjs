#!/usr/bin/env node
// Static site build: content/ + src/ + static/ -> docs/ (served by GitHub Pages "Deploy from branch /docs").
// Zero dependencies. Run: node build.mjs
import { mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, cpSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { site, absolute, posts, categories, searchIndex, plainExcerpt, ROOT, dayOf } from './src/lib/data.mjs';
import { homePage } from './src/templates/home.mjs';
import { categoryPages, labelPages, latestPages, redListPages, searchPage } from './src/templates/listing.mjs';
import { articlePage } from './src/templates/article.mjs';
import { staticPages, notFoundPage } from './src/templates/static.mjs';
import { esc } from './src/lib/html.mjs';
import { checkAds, checkForSite } from './src/lib/ads-config.mjs';
import { adsLive } from './src/lib/ads.mjs';

const t0 = Date.now();
// The ads manager's setting is written by the admin app. A value that is not exactly the shape ads-config.mjs allows stops the build:
// nothing from it may reach a page unchecked.
if (site.ads !== undefined) {
  const adsCheck = checkAds(site.ads);
  if (adsCheck.ok) adsCheck.errors = checkForSite(site.ads, 'wildlife');
  if (Object.keys(adsCheck.errors).length) {
    console.error('content/site.json: the "ads" setting is not valid, nothing was built.');
    for (const [where, why] of Object.entries(adsCheck.errors)) console.error(`  ads.${where}: ${why}`);
    process.exit(1);
  }
}
const OUT = process.env.BUILD_OUT ? join(ROOT, process.env.BUILD_OUT) : join(ROOT, 'docs');
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);
const write = (rel, data) => {
  const file = join(OUT, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};

// ---- clean output, copy static files ----
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, 'static'), OUT, { recursive: true });
// the icon sprite gets a content hash in its name, so it can be cached for a year like the CSS and JS
const svgSrc = readFileSync(join(OUT, 'assets', 'icons.svg'));
const svgName = `assets/icons.${createHash('sha256').update(svgSrc).digest('hex').slice(0, 10)}.svg`;
writeFileSync(join(OUT, svgName), svgSrc);
rmSync(join(OUT, 'assets', 'icons.svg'));

// ---- CSS and JS bundles ----
const minCss = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\s*([{};,>])\s*/g, '$1')
  .replace(/:\s+/g, ':')
  .replace(/;}/g, '}')
  .trim();
const cssDir = join(ROOT, 'src', 'styles');
const css = minCss(readdirSync(cssDir).filter((f) => f.endsWith('.css')).sort().map((f) => readFileSync(join(cssDir, f), 'utf8')).join('\n'));
const cssName = `assets/site.${hash(css)}.css`;
write(cssName, css);

// Conservative: drop whole-line comments and indentation, never join lines (ASI-safe).
// Only whole-line comments are removed (a block comment must start its line), so nothing inside a string or regex is touched; the result must still parse.
const minJs = (s) => {
  const out = s.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).join('\n').replace(/^\/\*[\s\S]*?\*\/[ \t]*\n?/gm, '');
  new vm.Script(out);
  return out;
};
const js = minJs(readFileSync(join(ROOT, 'src', 'js', 'site.js'), 'utf8'));
const jsName = `assets/site.${hash(js)}.js`;
write(jsName, js);
// article pages also load the reading-area script (progress, contents, listen); no other page does
const rjs = minJs(readFileSync(join(ROOT, 'src', 'js', 'reader.js'), 'utf8'));
const rjsName = `assets/reader.${hash(rjs)}.js`;
write(rjsName, rjs);
// reactions and comments under an article (only articles load it, and only when site.json has an engage endpoint)
const ejs = minJs(readFileSync(join(ROOT, 'src', 'js', 'engage.js'), 'utf8')).replace('/assets/icons.svg', '/' + svgName);
const ejsName = `assets/engage.${hash(ejs)}.js`;
write(ejsName, ejs);
// The ads manager (content/site.json "ads"): its script and its stylesheet exist only while ads are on, and only pages with a slot,
// an automatic format or the cookie notice link them (src/lib/ads.mjs). The stylesheet lives outside src/styles/ so the site's own
// stylesheet keeps its bytes, and its name, whether ads are on or off.
const ADS_ON = adsLive();
let adsJsName = '', adsCssName = '';
if (ADS_ON) {
  const ajs = minJs(readFileSync(join(ROOT, 'src', 'js', 'ads.js'), 'utf8'));
  adsJsName = `assets/ads.${hash(ajs)}.js`;
  write(adsJsName, ajs);
  const acss = minCss(readFileSync(join(ROOT, 'src', 'ads.css'), 'utf8'));
  adsCssName = `assets/ads.${hash(acss)}.css`;
  write(adsCssName, acss);
}
// Files that only some articles need are written the first time a page asks for one, so a build without such an article is what it
// was: the player of a video of the site's own inside an article (src/lib/post-video.mjs), and the video adverts before it.
const lazy = {};
for (const [mark, file, name, min] of [['__PVJS__', ['src', 'js', 'post-video.js'], 'post-video', minJs], ['__PVCSS__', ['src', 'post-video.css'], 'post-video', minCss], ['__ADSVIDEOJS__', ['src', 'js', 'ads-video.js'], 'ads-video', minJs]]) {
  const text = min(readFileSync(join(ROOT, ...file), 'utf8'));
  lazy[mark] = { text, name: `assets/${name}.${hash(text)}.${mark.endsWith('CSS__') ? 'css' : 'js'}`, written: false };
}
const lazyFiles = (s) => {
  for (const [mark, f] of Object.entries(lazy)) {
    if (!s.includes(mark)) continue;
    if (!f.written) { write(f.name, f.text); f.written = true; }
    s = s.replace(mark, '/' + f.name);
  }
  return s;
};

// ---- pages ----
const minHtml = (s) => lazyFiles(s)
  .replace(/<!--[\s\S]*?-->/g, '')
  .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
  .replace(/href="http:\/\/(creativecommons\.org|commons\.wikimedia\.org|www\.flickr\.com|www\.inaturalist\.org)/g, 'href="https://$1')
  .replace(/\/assets\/icons\.svg/g, '/' + svgName).replace('__CSS__', '/' + cssName).replace('__JS__', '/' + jsName).replace('__RJS__', '/' + rjsName).replace('__EJS__', '/' + ejsName)
  .replace('__ADSCSS__', '/' + adsCssName).replace('__ADSJS__', '/' + adsJsName);

const pages = [];
const add = (p) => pages.push(p);
add({ path: '/', html: homePage() });
for (const c of categories) {
  categoryPages(c).forEach(add);
  for (const l of c.labels) labelPages(c, l).forEach(add);
}
latestPages().forEach(add);
redListPages().forEach(add);
add(searchPage());
staticPages().forEach(add);
for (const p of posts) add(articlePage(p));

// Photo credits are not shown on the pages themselves (owner's request, 2026-12-08). Every hero credit is taken off its page here
// and listed on /credits/ with links to the pages that use the photo, so CC BY / BY-SA attribution stays one click away (footer link).
const CREDIT_RE = /<p class="hero__credit">([\s\S]*?)<\/p>/g;
const heroCredits = new Map(); // credit html -> [{ path, title }]
const pageTitle = (h) => (h.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s*\|\s*Wildlife Universe\s*$/, '').trim();
for (const p of pages) {
  p.html = p.html.replace(CREDIT_RE, (_, credit) => {
    const key = credit.trim();
    if (key) {
      if (!heroCredits.has(key)) heroCredits.set(key, []);
      const used = heroCredits.get(key);
      if (!used.some((u) => u.path === p.path)) used.push({ path: p.path, title: pageTitle(p.html) });
    }
    return '';
  });
}
const creditRows = [...heroCredits].map(([credit, used]) => {
  const main = used.filter((u) => !/\/page\/\d+\/$/.test(u.path)); // paginated copies of a listing repeat its photo
  const links = (main.length ? main : used).map((u) => `<a href="${esc(u.path)}">${u.title || esc(u.path)}</a>`).join(', ');
  return `<tr><td data-label="Used on">${links}</td><td data-label="Credit">${credit}</td></tr>`;
}).sort();
const creditTable = `<div class="table-scroll"><table class="credits-table"><thead><tr><th>Used on</th><th>Photographer, licence and source</th></tr></thead><tbody>${creditRows.join('')}</tbody></table></div>`;
const cp = pages.find((p) => p.path === '/credits/');
if (!cp || !cp.html.includes('<div data-hero-credits></div>')) throw new Error('credits page placeholder missing');
cp.html = cp.html.replace('<div data-hero-credits></div>', creditTable);

const seen = new Set();
for (const p of pages) {
  if (seen.has(p.path)) throw new Error(`Duplicate page path: ${p.path}`);
  seen.add(p.path);
  write(p.path.endsWith('/') ? join(p.path, 'index.html') : p.path, minHtml(p.html));
}
// Old addresses (content/redirects.json, written when a category is split) are answered with real 301s from docs/_redirects.
for (const r of existsSync(join(ROOT, 'content', 'redirects.json')) ? JSON.parse(readFileSync(join(ROOT, 'content', 'redirects.json'), 'utf8')) : []) {
  if (seen.has(r.from)) continue;
  const to = absolute(r.to);
  // no notice page: Cloudflare answers with the 301 rules written to _redirects below
}
// Cloudflare reads docs/_redirects; a static file at the same path would win over the rule, so none is written.
{
  const rules = existsSync(join(ROOT, 'content', 'redirects.json')) ? JSON.parse(readFileSync(join(ROOT, 'content', 'redirects.json'), 'utf8')) : [];
  const lines = [];
  for (const r of rules) { if (seen.has(r.from)) continue; const from = r.from.replace(/\/$/, ''); lines.push(`${from}/ ${r.to} 301`, `${from} ${r.to} 301`); }
  if (lines.length) write('_redirects', lines.join('\n') + '\n');
}
const nf = notFoundPage();
write('404.html', minHtml(nf.html.replace(CREDIT_RE, '')));
console.log(`photo credits: ${heroCredits.size} listed on /credits/, removed from page heroes`);

// ---- data and feeds ----
write('search-index.json', JSON.stringify(searchIndex()));

// lastmod only moves when content does: articles use their own date, every other page the date of the newest article (not the build day)
const newest = posts.reduce((m, p) => { const d = (p.updated || p.published).slice(0, 10); return d > m ? d : m; }, '1970-01-01');
const noindex = new Set(['/search/']);
// <lastmod> only for rewritten articles, whose date is the day the rewrite was written, and posts published in the admin app; the rest carry an import date that never changes, so it is left out
const lastmodOf = new Map(posts.filter((p) => p.rewritten || p.fromCms).map((p) => [p.url, dayOf(p.updated || p.published)]));
const urls = pages.filter((p) => !noindex.has(p.path) && !p.noindex).map((p) => {
  return `<url><loc>${esc(absolute(p.path))}</loc>${lastmodOf.has(p.path) ? `<lastmod>${lastmodOf.get(p.path)}</lastmod>` : ''}</url>`;
});
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);

// each item carries its category and label, and the 1200 x 630 link-preview picture as an enclosure (the newsletter email shows it)
const rssCats = (p) => `<category>${esc(categories.find((c) => c.slug === p.category)?.name || p.category)}</category>${p.label ? `<category>${esc(p.label)}</category>` : ''}`;
const rssImage = (p) => { const f = join(ROOT, 'static', 'img', 'covers', `${p.slug}-og.jpg`); return existsSync(f) ? `<enclosure url="${esc(absolute(`/img/covers/${p.slug}-og.jpg`))}" length="${statSync(f).size}" type="image/jpeg"/>` : ''; };
const rssItems = posts.slice(0, 40).map((p) => `<item><title>${esc(p.title)}</title><link>${esc(absolute(p.url))}</link><guid isPermaLink="true">${esc(absolute(p.url))}</guid><pubDate>${new Date(p.published).toUTCString()}</pubDate>${rssCats(p)}<description>${esc(plainExcerpt(p, 280))}</description>${rssImage(p)}</item>`);
write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(site.name)}</title><link>${esc(site.url)}/</link><description>${esc(site.description)}</description><language>en</language><lastBuildDate>${new Date(newest + 'T12:00:00Z').toUTCString()}</lastBuildDate><atom:link href="${esc(site.url)}/rss.xml" rel="self" type="application/rss+xml"/>${rssItems.join('')}</channel></rss>\n`);

// service worker: the shell it precaches is the hashed CSS/JS, the fonts and the offline page
const shell = ['/offline', '/img/favicon-48.png', '/' + svgName, '/' + cssName, '/' + jsName, '/' + rjsName, ...readdirSync(join(ROOT, 'static', 'fonts')).filter((f) => f.endsWith('.woff2')).map((f) => '/fonts/' + f)];
write('sw.js', readFileSync(join(ROOT, 'src', 'js', 'sw.js'), 'utf8').replace('__SHELL__', JSON.stringify(shell))
  // a change of the ads setting must not leave pages of the old setting in the page cache (see the note in src/js/sw.js)
  .replace('__PAGES_TAG__', ADS_ON ? '-ads-' + hash(JSON.stringify(site.ads)) : ''));
write('offline.html', `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><link rel="icon" href="/img/favicon-48.png" sizes="48x48" type="image/png"><meta name="description" content="This page is shown when the network is unavailable."><title>Offline | ${esc(site.name)}</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#0b120d;color:#f4f7f1}main{max-width:34rem}h1{font:600 1.75rem/1.2 system-ui,sans-serif;margin:0 0 12px}p{margin:0 0 16px;color:#b8c2b3}a{color:#8fdc7a}@media (prefers-color-scheme:light){body{background:#f5f5f3;color:#111827}p{color:#4b5563}a{color:#006400}}</style></head><body><main><h1>You are offline</h1><p>${esc(site.name)} could not reach the network. Pages you have already opened are still available.</p><p><a href="/">Back to the home page</a></p></main></body></html>\n`);

// every article's slug: the comments Worker only accepts comments and reactions for articles that are listed here
write('data/slugs.json', JSON.stringify(posts.map((p) => p.slug)));
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /search/\n\nSitemap: ${site.url}/sitemap.xml\n`);
write('manifest.webmanifest', JSON.stringify({
  name: site.name, short_name: 'Wildlife', description: site.description, start_url: '/', display: 'standalone',
  background_color: '#0b120d', theme_color: '#0b120d',
  icons: [{ src: '/img/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/img/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
}));
write('.nojekyll', '');
// Which commit this build is. Written only where the commit is given (the deploy workflow): the admin app reads it to say
// when a published post is on the site. A build by hand leaves it out, so docs/ stays the same from one build to the next.
const commit = process.env.BUILD_COMMIT || '';
if (/^[0-9a-f]{40}$/.test(commit)) write('build.json', JSON.stringify({ commit, builtAt: new Date().toISOString() }) + '\n');

// ---- report ----
const size = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0);
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(`built ${pages.length + 1} pages in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`css ${(css.length / 1024).toFixed(1)} KB, js ${(js.length / 1024).toFixed(1)} KB, docs/ ${mb(size(OUT))} (limit 1 GB)`);
