#!/usr/bin/env node
// Technical SEO audit of the built site (docs/). Node built-ins only, no network packages.
//
//   node tools/seo-audit.mjs                 full audit incl. live curl checks against https://www.wildlifeuniverse.org
//   node tools/seo-audit.mjs --no-live       offline checks only (docs/ is parsed, nothing is fetched)
//   node tools/seo-audit.mjs --examples 12   examples printed per issue class (default 8; the JSON keeps every URL)
//   node tools/seo-audit.mjs --docs <dir> --site <origin> --out <file.json>
//   node tools/seo-audit.mjs --old ../Wildlife.Universe   compare the old Next.js site's published URLs with docs/ (default: that sibling folder when it exists)
//
// Prints a summary and writes notes/seo/01-technical.json. It never edits docs/ or src/.
// Thresholds for title/description length are display heuristics, not Google rules: Google states there is no length limit
// (https://developers.google.com/search/docs/appearance/title-link and /snippet), text is simply truncated to the device width.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync, openSync, readSync, closeSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); if (i < 0) return def; const v = argv[i + 1]; return v === undefined || v.startsWith('--') ? true : v; };
const DOCS = resolve(opt('docs', join(ROOT, 'docs')));
const OUT_JSON = resolve(opt('out', join(ROOT, 'notes', 'seo', '01-technical.json')));
const ORIGIN = String(opt('site', 'https://www.wildlifeuniverse.org')).replace(/\/$/, '');
const LIVE = !argv.includes('--no-live');
const EX = Number(opt('examples', 8)) || 8;
const UA = String(opt('ua', 'Mozilla/5.0 (compatible; site-seo-audit/1.0)'));
const HOST = new URL(ORIGIN).host;
const APEX = HOST.replace(/^www\./, '');
const OLD_DIR = resolve(opt('old', join(ROOT, '..', 'Wildlife.Universe')));
const t0 = Date.now();

// ---------------------------------------------------------------- issue registry
const META = {}; // key -> { sev, title }
const issues = new Map();
const def = (key, sev, title) => { META[key] = { sev, title }; };
function hit(key, url, detail = '') {
  if (!META[key]) throw new Error('unknown issue key ' + key);
  let i = issues.get(key);
  if (!i) { i = { key, sev: META[key].sev, title: META[key].title, hits: 0, urls: new Set(), items: [], seen: new Set() }; issues.set(key, i); }
  const d = String(detail).slice(0, 300); const k = url + '\u0000' + d;
  if (i.seen.has(k)) return;
  i.seen.add(k); i.hits++; i.urls.add(url);
  if (i.items.length < 2000) i.items.push({ url, detail: d });
}
const R = { generated: new Date().toISOString(), site: ORIGIN, docs: DOCS, metrics: {}, notes: [] };
const M = R.metrics;

// ---------------------------------------------------------------- helpers
const sha = (s, n = 12) => createHash('sha1').update(s).digest('hex').slice(0, n);
const uniq = (a) => [...new Set(a)];
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const fmtKB = (n) => (n / 1024).toFixed(0) + ' KB';
function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', rsquo: '\u2019', lsquo: '\u2018', ldquo: '\u201c', rdquo: '\u201d', middot: '\u00b7', copy: '\u00a9', times: '\u00d7', deg: '\u00b0' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch { return m; } }
  return ENT[e.toLowerCase()] ?? m;
});
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu) || []);

// ---------------------------------------------------------------- load the file tree
if (!existsSync(DOCS)) { console.error('docs/ not found: ' + DOCS); process.exit(2); }
const allFiles = walk(DOCS);
const toRel = (f) => relative(DOCS, f).split(sep).join('/');
const fileSet = new Set(allFiles.map((f) => '/' + toRel(f)));
const sizeCache = new Map();
const sizeOf = (path) => { if (!sizeCache.has(path)) sizeCache.set(path, fileSet.has(path) ? statSync(join(DOCS, path)).size : -1); return sizeCache.get(path); };
const urlOfRel = (rel) => (rel === 'index.html' || rel.endsWith('/index.html') ? '/' + rel.slice(0, -'index.html'.length) : '/' + rel);
const htmlFiles = allFiles.filter((f) => f.endsWith('.html'));

// ---------------------------------------------------------------- HTML tokenizer (single pass, tag stack, regions)
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const REGION = new Set(['header', 'footer', 'nav', 'aside', 'main', 'dialog']);
const TAG_RE = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(script|style)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/\1\s*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
function parseAttrs(s) {
  const a = {};
  for (const m of s.matchAll(ATTR_RE)) { const k = m[1].toLowerCase(); if (!(k in a)) a[k] = decode(m[2] ?? m[3] ?? m[4] ?? ''); }
  return a;
}
function parse(html) {
  const P = { lang: null, title: null, titleCount: 0, metas: [], links: [], ld: [], headings: [], imgs: [], sources: [], anchors: [], ids: new Set(), mainText: [], articleText: [], scripts: [], bodyStart: html.search(/<body[\s>]/i) };
  P.doctype = /^\s*<!doctype html/i.test(html);
  P.charsetEarly = /<meta[^>]+charset/i.test(html.slice(0, 1024));
  const stack = []; const regions = [];
  let articleDepth = -1; let titleBuf = null; let hBuf = null; let aBuf = null; let last = 0; let imgIndex = 0;
  const region = () => (regions.length ? regions[regions.length - 1].name : 'body');
  const onText = (raw) => {
    if (!raw) return;
    const t = decode(raw.replace(/\s+/g, ' '));
    if (titleBuf !== null) titleBuf += t;
    if (hBuf) hBuf.text += t;
    if (aBuf) aBuf.text += t;
    const r = region();
    if (r === 'main') P.mainText.push(t);
    if (articleDepth >= 0 && r !== 'nav' && r !== 'aside' && r !== 'header' && r !== 'footer' && r !== 'dialog') P.articleText.push(t);
  };
  const finishA = () => { if (aBuf) { P.anchors.push(aBuf); aBuf = null; } };
  for (const m of html.matchAll(TAG_RE)) {
    onText(html.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) { // <script> / <style>
      const a = parseAttrs(m[2]);
      if (m[1].toLowerCase() === 'script') {
        if (/ld\+json/i.test(a.type || '')) P.ld.push(m[3]);
        else P.scripts.push({ src: a.src || '', defer: 'defer' in a, async: 'async' in a, type: a.type || '', inline: !a.src, len: m[3].length });
      }
      continue;
    }
    if (!m[5]) continue; // comment / doctype
    const name = m[5].toLowerCase(); const closing = m[4] === '/';
    if (!closing) {
      const attrStr = m[6] || '';
      const a = parseAttrs(attrStr.replace(/\/\s*$/, ''));
      const selfClose = /\/\s*$/.test(attrStr) || VOID.has(name);
      const reg = region();
      if (a.id) { if (P.ids.has(a.id)) (P.dupIds ??= []).push(a.id); P.ids.add(a.id); }
      if (name === 'a' && a.name) P.ids.add(a.name);
      if (name === 'html') P.lang = a.lang ?? null, P.htmlAttrs = a;
      else if (name === 'title') titleBuf = '';
      else if (name === 'meta') P.metas.push(a);
      else if (name === 'link') P.links.push(a);
      else if (name === 'base') P.base = a.href;
      else if (/^h[1-6]$/.test(name)) hBuf = { level: +name[1], text: '', region: reg, id: a.id || '', imgAlt: '', cls: a.class || '', hidden: stack.some((e) => e.attrs['aria-hidden'] === 'true') };
      else if (name === 'a') { finishA(); aBuf = { attrs: a, region: reg, cardTitle: stack.some((e) => /(^|\s)card__title(\s|$)/.test(e.attrs.class || '')), rl: /(^|\s)rl-item(\s|$)/.test(a.class || ''), chrome: regions.some((r) => r.name === 'header' || r.name === 'footer' || r.name === 'dialog'), text: '', imgs: [], svg: false, inArticle: articleDepth >= 0, ariaHidden: stack.some((e) => e.attrs['aria-hidden'] === 'true') || a['aria-hidden'] === 'true' }; }
      else if (name === 'img') {
        const img = { attrs: a, region: reg, order: imgIndex++, inPicture: stack.some((e) => e.name === 'picture'), inAnchor: !!aBuf, inArticle: articleDepth >= 0, ariaHidden: a['aria-hidden'] === 'true' || stack.some((e) => e.attrs['aria-hidden'] === 'true') };
        P.imgs.push(img);
        if (aBuf) aBuf.imgs.push(img);
        if (hBuf && a.alt) hBuf.imgAlt += a.alt;
      } else if (name === 'source') P.sources.push({ attrs: a, inPicture: stack.some((e) => e.name === 'picture') });
      else if (name === 'svg' && aBuf) aBuf.svg = true;
      if (selfClose) continue;
      stack.push({ name, attrs: a });
      if (REGION.has(name)) regions.push({ name, depth: stack.length - 1 });
      if (name === 'article' && 'data-reader-body' in a) articleDepth = stack.length - 1;
    } else {
      let idx = -1;
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].name === name) { idx = i; break; }
      if (idx < 0) continue;
      while (stack.length > idx) {
        const e = stack.pop(); const depth = stack.length;
        if (regions.length && regions[regions.length - 1].depth === depth) regions.pop();
        if (articleDepth === depth) articleDepth = -1;
        if (e.name === 'a') finishA();
        if (/^h[1-6]$/.test(e.name) && hBuf) { hBuf.text = hBuf.text.replace(/\s+/g, ' ').trim(); P.headings.push(hBuf); hBuf = null; }
        if (e.name === 'title' && titleBuf !== null) { P.title = titleBuf.replace(/\s+/g, ' ').trim(); P.titleCount++; titleBuf = null; }
      }
    }
  }
  onText(html.slice(last));
  finishA();
  for (const a of P.anchors) a.text = a.text.replace(/\s+/g, ' ').trim();
  return P;
}

// ---------------------------------------------------------------- image header reader (jpg, png, webp, gif, avif)
function readHead(path, n = 262144) {
  const full = join(DOCS, path); const size = statSync(full).size; const fd = openSync(full, 'r');
  const buf = Buffer.alloc(Math.min(n, size)); readSync(fd, buf, 0, buf.length, 0); closeSync(fd); return buf;
}
const dimCache = new Map();
function imageDims(path) {
  if (dimCache.has(path)) return dimCache.get(path);
  let r = null;
  try {
    const b = readHead(path);
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) r = { w: b.readUInt32BE(16), h: b.readUInt32BE(20), fmt: 'png' };
    else if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i < b.length - 9) {
        if (b[i] !== 0xff) { i++; continue; }
        const mk = b[i + 1];
        if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0xff) { i += mk === 0xff ? 1 : 2; continue; }
        const len = b.readUInt16BE(i + 2);
        if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) { r = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), fmt: 'jpeg' }; break; }
        i += 2 + len;
      }
    } else if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const t = b.toString('ascii', 12, 16);
      if (t === 'VP8X') r = { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), fmt: 'webp' };
      else if (t === 'VP8 ') r = { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, fmt: 'webp' };
      else if (t === 'VP8L') { const v = b.readUInt32LE(21); r = { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1, fmt: 'webp' }; }
    } else if (b.toString('ascii', 0, 3) === 'GIF') r = { w: b.readUInt16LE(6), h: b.readUInt16LE(8), fmt: 'gif' };
    else if (b.toString('ascii', 4, 8) === 'ftyp') { const i = b.indexOf('ispe'); if (i > 0) r = { w: b.readUInt32BE(i + 8), h: b.readUInt32BE(i + 12), fmt: 'avif' }; }
  } catch { r = null; }
  dimCache.set(path, r);
  return r;
}

// ---------------------------------------------------------------- issue definitions
// P0 = breaks indexing, P1 = likely ranking loss, P2 = polish. (Final ranking is argued in notes/seo/01-technical.md.)
def('title-missing', 'P0', '<title> missing or empty');
def('title-duplicate', 'P1', 'Duplicate <title> across indexable pages');
def('title-short', 'P2', '<title> shorter than 20 characters');
def('title-long', 'P2', '<title> longer than 65 characters (likely truncated in results)');
def('desc-missing', 'P1', 'meta description missing or empty');
def('desc-duplicate', 'P2', 'Duplicate meta description across indexable pages');
def('desc-short', 'P2', 'meta description shorter than 70 characters');
def('desc-long', 'P2', 'meta description longer than 165 characters');
def('canon-missing', 'P0', 'rel=canonical missing');
def('canon-multiple', 'P0', 'More than one rel=canonical');
def('canon-not-absolute-https-www', 'P0', 'canonical is not an absolute https://www URL');
def('canon-not-self', 'P1', 'canonical is not self-referencing (indexable page)');
def('canon-not-in-sitemap', 'P1', 'canonical target is not in sitemap.xml (indexable page)');
def('canon-not-in-docs', 'P0', 'canonical target does not exist in docs/');
def('h1-count', 'P1', 'Page does not have exactly one h1');
def('heading-skip', 'P2', 'Heading level skipped (e.g. h2 -> h4)');
def('heading-empty', 'P1', 'Empty heading');
def('h1-title-odd', 'P2', 'h1 shares almost no words with <title>');
def('img-no-alt-attr', 'P1', '<img> with no alt attribute');
def('img-empty-alt-linked-noname', 'P1', 'Linked <img> with empty alt and no other accessible name (link has no name)');
def('img-empty-alt-review', 'P2', 'Empty alt on an image not marked decorative (review)');
def('img-no-dims', 'P2', '<img> without width and height (layout shift)');
def('img-eager-below-first', 'P2', '<img> after the first image without loading=lazy (and not fetchpriority=high)');
def('img-lazy-lcp', 'P1', 'First content image is loading=lazy (delays LCP)');
def('img-many-fetchpriority', 'P2', 'More than 2 images with fetchpriority=high on one page');
def('img-file-missing', 'P0', '<img>/srcset file does not exist in docs/');
def('img-src-over-400k', 'P1', 'Default img src file larger than 400 KB');
def('img-srcset-over-400k', 'P2', 'Largest srcset candidate larger than 400 KB (loaded only on big screens)');
def('img-alt-quality', 'P2', 'Alt text looks like a file name, is generic, or longer than 150 characters');
def('link-broken', 'P0', 'Internal link target does not exist in docs/');
def('link-noncanonical-slash', 'P1', 'Internal link without trailing slash (HTTP redirect hop)');
def('link-http', 'P1', 'Internal link uses http://');
def('link-apex', 'P1', 'Internal link uses non-www host');
def('link-index-html', 'P2', 'Internal link ends in /index.html');
def('link-query', 'P2', 'Internal link with a query string');
def('link-to-stub', 'P1', 'Internal link points at an old-URL redirect page (meta refresh hop)');
def('link-fragment-missing', 'P2', 'Fragment target id not present on the target page');
def('link-generic-anchor', 'P2', 'Generic anchor text ("read more", "click here", ...)');
def('link-empty-anchor', 'P1', 'Link with no accessible name');
def('page-orphan', 'P1', 'Indexable page with zero inbound internal links');
def('page-orphan-content', 'P2', 'Indexable page linked only from header/nav/footer/menu (no contextual inbound link)');
def('page-few-inbound', 'P2', 'Indexable page with fewer than 3 inbound contextual links');
def('page-deep', 'P2', 'Page more than 3 clicks from home (links in main content only)');
def('sm-not-in-docs', 'P0', 'sitemap URL does not exist in docs/');
def('sm-duplicate', 'P1', 'Duplicate sitemap URL');
def('sm-noncanonical', 'P0', 'sitemap URL not in canonical https://www form');
def('sm-noindex', 'P0', 'sitemap URL is noindex');
def('sm-stub', 'P0', 'sitemap URL is a redirect page');
def('sm-canon-mismatch', 'P1', 'sitemap URL differs from the page canonical');
def('sm-missing-page', 'P1', 'Indexable page in docs/ not listed in sitemap.xml');
def('sd-parse-error', 'P0', 'JSON-LD block does not parse as JSON');
def('sd-no-context', 'P1', 'JSON-LD block without @context');
def('sd-article-prop', 'P1', 'Article JSON-LD missing a Google-recommended property');
def('sd-article-image-missing', 'P1', 'Article JSON-LD image URL does not exist in docs/');
def('sd-date-order', 'P1', 'dateModified earlier than datePublished or date in the future');
def('sd-wordcount', 'P2', 'Article wordCount differs from visible words by more than 25%');
def('sd-breadcrumb', 'P1', 'BreadcrumbList positions/items inconsistent with the page');
def('sd-faq-not-visible', 'P2', 'FAQPage question text not found in the visible page text');
def('sd-faq-retired', 'P2', 'FAQPage markup present (Google retired FAQ rich results on 7 May 2026)');
def('sd-searchaction', 'P2', 'WebSite SearchAction (sitelinks search box is no longer shown by Google)');
def('sd-none', 'P2', 'Indexable page with no JSON-LD');
def('lang-missing', 'P1', '<html lang> missing');
def('viewport-bad', 'P1', 'viewport meta missing or restricts zoom');
def('hreflang-present', 'P2', 'hreflang annotations found (single-language site: verify they are intended)');
def('og-incomplete', 'P2', 'Open Graph tag missing');
def('tw-incomplete', 'P2', 'Twitter card tag missing');
def('og-url-mismatch', 'P1', 'og:url differs from canonical');
def('og-image-missing-file', 'P1', 'og:image file does not exist in docs/');
def('og-image-dims-wrong', 'P2', 'og:image:width/height differ from the real file, or no dimensions declared');
def('og-image-small', 'P2', 'og:image smaller than 1200 px wide');
def('og-image-format', 'P2', 'og:image is webp/avif/svg (some scrapers do not render these)');
def('og-image-alt-weak', 'P2', 'og:image:alt is empty, repeats the title, or is generic');
def('stub-no-canonical', 'P1', 'Redirect page without canonical to the new URL');
def('stub-canonical-mismatch', 'P1', 'Redirect page canonical differs from its meta refresh target');
def('stub-target-missing', 'P0', 'Redirect page target does not exist in docs/');
def('stub-chain', 'P1', 'Redirect page target is itself a redirect page');
def('stub-noindex', 'P2', 'Redirect page is noindex while it carries a canonical (mixed signals)');
def('thin-article', 'P1', 'Article with fewer than 600 words of main text');
def('thin-listing', 'P2', 'Listing page with fewer than 5 items');
def('dup-first300-exact', 'P1', 'Identical first 300 words on different URLs');
def('dup-near', 'P1', 'Near-duplicate opening text (shingle Jaccard >= 0.5) on different URLs');
def('listing-overlap', 'P2', 'Listing pages whose item sets overlap another listing by 80% or more');
def('og-image-external', 'P2', 'og:image hosted on another domain (hotlinked)');
def('slug-numeric-suffix', 'P2', 'Article URL ends in -2/-3 (slug collision leftover)');
def('old-url-lost', 'P0', 'Old-site published URL has no page in docs/');
def('old-url-stub-only', 'P1', 'Old-site published URL is served only by a meta-refresh page (no HTTP 301)');
def('cannibal-h1', 'P2', 'Same h1 text on several indexable pages');
def('html-heavy', 'P2', 'HTML document larger than 200 KB');
def('mixed-content', 'P1', 'http:// subresource (img/script/css) on an https page');

// ---------------------------------------------------------------- 0. parse everything
const pages = new Map(); // url -> page
for (const f of htmlFiles) {
  const rel = toRel(f);
  const html = readFileSync(f, 'utf8');
  const P = parse(html);
  P.url = urlOfRel(rel); P.rel = rel; P.bytes = Buffer.byteLength(html);
  P.meta = (n) => P.metas.find((m) => (m.name || '').toLowerCase() === n)?.content;
  P.prop = (n) => P.metas.find((m) => (m.property || '').toLowerCase() === n)?.content;
  P.canonicals = P.links.filter((l) => (l.rel || '').toLowerCase().split(/\s+/).includes('canonical')).map((l) => l.href);
  P.robots = [P.meta('robots'), P.meta('googlebot')].filter(Boolean).join(',').toLowerCase();
  P.noindex = /(^|[\s,])(noindex|none)([\s,]|$)/.test(P.robots);
  const refresh = P.metas.find((m) => (m['http-equiv'] || '').toLowerCase() === 'refresh');
  if (refresh) { const mm = /^\s*(\d+)\s*;\s*url\s*=\s*(.+?)\s*$/i.exec(refresh.content || ''); P.refresh = { raw: refresh.content, delay: mm ? +mm[1] : null, target: mm ? mm[2].replace(/^['"]|['"]$/g, '') : null }; }
  P.desc = P.meta('description');
  P.ogType = P.prop('og:type');
  P.main = P.mainText.join(' ').replace(/\s+/g, ' ').trim();
  P.article = P.articleText.join(' ').replace(/\s+/g, ' ').trim();
  P.ldParsed = [];
  P.ld.forEach((raw, i) => { try { P.ldParsed.push(JSON.parse(raw)); } catch (e) { P.ldParsed.push({ __error: e.message, __index: i }); } });
  const flat = [];
  const visit = (n) => { if (Array.isArray(n)) n.forEach(visit); else if (n && typeof n === 'object') { if (n['@graph']) visit(n['@graph']); else flat.push(n); } };
  P.ldParsed.forEach(visit);
  P.ldTop = flat.filter((n) => !n.__error);
  P.ldTypes = P.ldTop.flatMap((n) => [].concat(n['@type'] || []));
  pages.set(P.url, P);
}
const TOP_SPECIES = new Set(['animals', 'plants', 'birds', 'insects', 'invertebrates']);
function classify(P) {
  const u = P.url;
  if (P.refresh) return 'redirect-stub';
  if (u === '/404.html') return 'error-404';
  if (u === '/offline.html') return 'offline';
  if (u === '/') return 'home';
  if (u === '/search/') return 'search';
  const seg = u.split('/').filter(Boolean);
  if (P.ogType === 'article' || P.ldTypes.includes('Article')) return seg[0] === 'posts' ? 'article-post' : TOP_SPECIES.has(seg[0]) ? 'article-species' : 'article-other';
  if (P.ldTypes.includes('CollectionPage')) {
    if (/\/page\/\d+\/$/.test(u)) return 'listing-paginated';
    if (seg.length === 1) return TOP_SPECIES.has(seg[0]) || seg[0] === 'posts' ? 'listing-category' : 'listing-utility';
    return 'listing-label';
  }
  return 'static';
}
for (const P of pages.values()) { P.type = classify(P); P.indexable = !P.noindex && !P.refresh && P.type !== 'error-404' && P.type !== 'offline'; }
const byType = {};
for (const P of pages.values()) (byType[P.type] ??= []).push(P);
M.pagesTotal = pages.size;
M.pagesByType = Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, v.length]).sort());
const indexable = [...pages.values()].filter((p) => p.indexable);
M.indexablePages = indexable.length;
M.noindexPages = [...pages.values()].filter((p) => p.noindex).map((p) => p.url);
const pageSet = new Set(pages.keys());
const stubs = [...pages.values()].filter((p) => p.refresh);
const stubSet = new Set(stubs.map((p) => p.url));

// ---------------------------------------------------------------- sitemap + robots + rss (parsed early: other checks need them)
const smPath = join(DOCS, 'sitemap.xml');
const sm = { exists: existsSync(smPath), urls: [], raw: '' };
if (sm.exists) {
  sm.raw = readFileSync(smPath, 'utf8');
  sm.bytes = Buffer.byteLength(sm.raw);
  for (const m of sm.raw.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = decode((/<loc>\s*([\s\S]*?)\s*<\/loc>/.exec(m[1]) || [])[1] || '');
    sm.urls.push({ loc, lastmod: (/<lastmod>\s*([^<]*?)\s*<\/lastmod>/.exec(m[1]) || [])[1], hasImage: /<image:image/.test(m[1]), changefreq: /<changefreq>/.test(m[1]), priority: /<priority>/.test(m[1]) });
  }
}
const smPaths = new Set();
for (const u of sm.urls) { try { const x = new URL(u.loc); if (x.origin === ORIGIN) smPaths.add(x.pathname); } catch { /* reported below */ } }

// ---------------------------------------------------------------- 1-3 title, description, canonical
const titleGroups = new Map(); const descGroups = new Map();
for (const P of pages.values()) {
  if (P.refresh || P.type === 'offline') continue; // stubs are reported in section 10
  const title = P.title || '';
  if (!title) hit('title-missing', P.url);
  else {
    if (P.titleCount > 1) hit('title-missing', P.url, `${P.titleCount} <title> elements`);
    if (P.indexable) {
      if (title.length < 20) hit('title-short', P.url, `${title.length}: ${title}`);
      if (title.length > 65) hit('title-long', P.url, `${title.length}: ${title}`);
      const k = title.toLowerCase(); (titleGroups.get(k) ?? titleGroups.set(k, []).get(k)).push(P.url);
    }
  }
  const d = (P.desc || '').trim();
  if (P.indexable) {
    if (!d) hit('desc-missing', P.url);
    else {
      if (d.length < 70) hit('desc-short', P.url, `${d.length}: ${d}`);
      if (d.length > 165) hit('desc-long', P.url, `${d.length}: ${d.slice(0, 120)}...`);
      const k = d.toLowerCase(); (descGroups.get(k) ?? descGroups.set(k, []).get(k)).push(P.url);
    }
  }
}
const dupGroups = (g) => [...g].filter(([, v]) => v.length > 1).sort((a, b) => b[1].length - a[1].length);
const tDup = dupGroups(titleGroups); const dDup = dupGroups(descGroups);
for (const [k, v] of tDup) v.forEach((u) => hit('title-duplicate', u, `x${v.length}: ${k}`));
for (const [k, v] of dDup) v.forEach((u) => hit('desc-duplicate', u, `x${v.length}: ${k.slice(0, 100)}`));
M.titleDuplicateGroups = tDup.slice(0, 40).map(([k, v]) => ({ title: k, pages: v.length, urls: v.slice(0, 12) }));
M.descDuplicateGroups = dDup.slice(0, 40).map(([k, v]) => ({ description: k, pages: v.length, urls: v.slice(0, 12) }));
M.titleLengths = { median: median(indexable.map((p) => (p.title || '').length)), max: Math.max(...indexable.map((p) => (p.title || '').length)) };
M.descLengths = { median: median(indexable.map((p) => (p.desc || '').length)), max: Math.max(...indexable.map((p) => (p.desc || '').length)) };

const isAbsWww = (u) => /^https:\/\/www\.wildlifeuniverse\.org(\/|$)/.test(u || '');
for (const P of pages.values()) {
  if (P.type === 'offline') continue;
  if (P.canonicals.length === 0) { hit('canon-missing', P.url); continue; }
  if (P.canonicals.length > 1) hit('canon-multiple', P.url, P.canonicals.join(' | '));
  const c = P.canonicals[0];
  if (P.refresh) continue; // stub canonicals are checked in section 10
  if (!c.startsWith(ORIGIN + '/') && !(ORIGIN === 'https://www.wildlifeuniverse.org' && isAbsWww(c))) hit('canon-not-absolute-https-www', P.url, c);
  let path = null; try { const x = new URL(c); path = x.origin === ORIGIN ? x.pathname : null; if (x.search || x.hash) hit('canon-not-absolute-https-www', P.url, 'has query/hash: ' + c); } catch { hit('canon-not-absolute-https-www', P.url, 'unparseable: ' + c); }
  if (P.indexable) {
    if (c !== ORIGIN + P.url) hit('canon-not-self', P.url, c);
    if (path && !smPaths.has(path)) hit('canon-not-in-sitemap', P.url, c);
  }
  if (path && !pageSet.has(path) && !fileSet.has(path)) hit('canon-not-in-docs', P.url, c);
}

// ---------------------------------------------------------------- 4 headings
for (const P of pages.values()) {
  if (P.refresh || P.type === 'offline') continue;
  const hs = P.headings;
  const h1s = hs.filter((h) => h.level === 1);
  if (h1s.length !== 1) hit('h1-count', P.url, `${h1s.length} h1`);
  let prev = 0;
  for (const h of hs) {
    if (prev && h.level > prev + 1) hit('heading-skip', P.url, `h${prev} -> h${h.level}: ${h.text.slice(0, 60)}`);
    prev = h.level;
    if (!h.text && !h.imgAlt) hit('heading-empty', P.url, `<h${h.level} id="${h.id}">`);
  }
  if (h1s.length === 1 && P.title && P.indexable) {
    const a = new Set(words(h1s[0].text)); const b = new Set(words(P.title));
    const inter = [...a].filter((w) => b.has(w)).length;
    if (a.size && inter / a.size < 0.34) hit('h1-title-odd', P.url, `h1="${h1s[0].text.slice(0, 70)}" title="${P.title.slice(0, 70)}"`);
  }
}
M.h1EqualsTitleStem = indexable.filter((p) => { const h = p.headings.find((x) => x.level === 1); return h && p.title && p.title.replace(/\s*\|\s*Wildlife Universe\s*$/, '').toLowerCase() === h.text.toLowerCase(); }).length;

// ---------------------------------------------------------------- 5 images
const LOCAL_IMG = (src) => {
  if (!src || /^(data:|blob:)/i.test(src)) return null;
  try { const u = new URL(src, ORIGIN + '/'); if (u.host !== HOST && u.host !== APEX) return null; return decodeURI(u.pathname); } catch { return null; }
};
const parseSrcset = (s) => (s || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean);
const bigFiles = new Map(); // path -> {size, role:Set, pages:Set}
const noteBig = (path, role, url) => {
  const size = sizeOf(path);
  if (size > 400 * 1024) { let b = bigFiles.get(path); if (!b) bigFiles.set(path, (b = { path, size, roles: new Set(), pages: new Set() })); b.roles.add(role); b.pages.add(url); }
};
let imgTotal = 0; let imgNoAlt = 0; let imgEmptyAlt = 0;
const altCounts = new Map();
const articlesNoBodyImg = [];
for (const P of pages.values()) {
  if (P.refresh) continue;
  const first = P.imgs[0];
  let fpHigh = 0; let contentFirstSeen = false;
  for (const img of P.imgs) {
    imgTotal++;
    const a = img.attrs;
    const src = a.src; const local = LOCAL_IMG(src);
    if (!('alt' in a)) { imgNoAlt++; hit('img-no-alt-attr', P.url, src); }
    else if (a.alt.trim() === '') {
      imgEmptyAlt++;
      const decorative = img.ariaHidden || /^(presentation|none)$/.test(a.role || '');
      if (!decorative) {
        const anchor = P.anchors.find((x) => x.imgs.includes(img));
        if (anchor && !anchor.text && !anchor.attrs['aria-label'] && !anchor.attrs.title && !anchor.ariaHidden && !anchor.imgs.some((i) => i !== img && i.attrs.alt)) hit('img-empty-alt-linked-noname', P.url, `${anchor.attrs.href} img=${src}`);
        else if (!anchor) hit('img-empty-alt-review', P.url, src);
      }
    } else {
      const alt = a.alt.trim();
      altCounts.set(alt, (altCounts.get(alt) || 0) + 1);
      if (/\.(jpe?g|png|webp|avif|gif|svg)\b/i.test(alt) || /^(image|photo|picture|img|banner|logo|untitled)\s*\d*$/i.test(alt) || alt.length > 150) hit('img-alt-quality', P.url, alt.slice(0, 100));
    }
    if (!(/^\d+$/.test(a.width || '') && /^\d+$/.test(a.height || ''))) hit('img-no-dims', P.url, src);
    const lazy = (a.loading || '').toLowerCase() === 'lazy'; const hi = (a.fetchpriority || '').toLowerCase() === 'high';
    if (hi) fpHigh++;
    if (img.order > 0 && !lazy && !hi) hit('img-eager-below-first', P.url, src);
    if (img.region === 'body' && !img.inAnchor && !img.ariaHidden && img.order > 0 && !contentFirstSeen) { contentFirstSeen = true; if (lazy) hit('img-lazy-lcp', P.url, src); }
    if (local) {
      if (!fileSet.has(local)) hit('img-file-missing', P.url, local);
      else { if (sizeOf(local) > 400 * 1024) { hit('img-src-over-400k', P.url, `${local} ${fmtKB(sizeOf(local))}`); noteBig(local, 'src', P.url); } }
    }
    for (const c of parseSrcset(a.srcset)) {
      const lp = LOCAL_IMG(c); if (!lp) continue;
      if (!fileSet.has(lp)) hit('img-file-missing', P.url, lp);
      else if (sizeOf(lp) > 400 * 1024) { hit('img-srcset-over-400k', P.url, `${lp} ${fmtKB(sizeOf(lp))}`); noteBig(lp, 'srcset', P.url); }
    }
  }
  for (const s of P.sources) for (const c of parseSrcset(s.attrs.srcset)) {
    const lp = LOCAL_IMG(c); if (!lp) continue;
    if (!fileSet.has(lp)) hit('img-file-missing', P.url, lp);
    else if (sizeOf(lp) > 400 * 1024) { hit('img-srcset-over-400k', P.url, `${lp} ${fmtKB(sizeOf(lp))}`); noteBig(lp, 'picture-source', P.url); }
  }
  if (fpHigh > 2) hit('img-many-fetchpriority', P.url, `${fpHigh} images`);
  if (P.type.startsWith('article')) { const n = P.imgs.filter((i) => i.inArticle).length; if (n === 0) articlesNoBodyImg.push(P.url); }
  void first;
}
M.images = { total: imgTotal, noAltAttr: imgNoAlt, emptyAlt: imgEmptyAlt, mostRepeatedAlt: [...altCounts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([alt, n]) => ({ alt, n })) };
M.articlesWithNoImageInBody = { count: articlesNoBodyImg.length, of: (byType['article-species']?.length || 0) + (byType['article-post']?.length || 0), examples: articlesNoBodyImg.slice(0, EX) };
M.oversizedImageFiles = [...bigFiles.values()].sort((a, b) => b.size - a.size).map((b) => ({ path: b.path, kb: Math.round(b.size / 1024), roles: [...b.roles], pages: b.pages.size }));
const imgDir = [...fileSet].filter((p) => p.startsWith('/img/') && /\.(webp|avif|jpe?g|png|gif)$/i.test(p));
M.imgDir = { files: imgDir.length, over400k: imgDir.filter((p) => sizeOf(p) > 400 * 1024).length, totalMB: Math.round(imgDir.reduce((n, p) => n + sizeOf(p), 0) / 1048576), largest: imgDir.sort((a, b) => sizeOf(b) - sizeOf(a)).slice(0, 8).map((p) => ({ path: p, kb: Math.round(sizeOf(p) / 1024) })) };
const referencedImgs = new Set();
for (const P of pages.values()) { for (const i of P.imgs) { const l = LOCAL_IMG(i.attrs.src); if (l) referencedImgs.add(l); parseSrcset(i.attrs.srcset).forEach((c) => { const x = LOCAL_IMG(c); if (x) referencedImgs.add(x); }); } for (const s of P.sources) parseSrcset(s.attrs.srcset).forEach((c) => { const x = LOCAL_IMG(c); if (x) referencedImgs.add(x); }); }
M.imgDir.over400kUnreferencedByHtml = imgDir.filter((p) => sizeOf(p) > 400 * 1024 && !referencedImgs.has(p)).length;

// ---------------------------------------------------------------- 6 internal links
const GENERIC = new Set(['click here', 'here', 'read more', 'learn more', 'more', 'view more', 'see more', 'this link', 'link', 'details', 'continue reading', 'read full article', 'read the full article', 'read on', 'view', 'go', 'this', 'this page', 'more info', 'find out more', 'visit', 'click']);
const inAll = new Map(); const inContent = new Map(); const outAll = new Map(); const outContent = new Map();
const addEdge = (from, to, content) => {
  (inAll.get(to) ?? inAll.set(to, new Set()).get(to)).add(from);
  (outAll.get(from) ?? outAll.set(from, new Set()).get(from)).add(to);
  if (content) { (inContent.get(to) ?? inContent.set(to, new Set()).get(to)).add(from); (outContent.get(from) ?? outContent.set(from, new Set()).get(from)).add(to); }
};
let redlistShim = 0; const searchLinks = { total: 0, urls: new Set(), pages: new Set(), region: {} };
let linksTotal = 0; let linksInternal = 0; let linksExternal = 0; let hashOnly = 0; let ariaHiddenLinks = 0;
const extHosts = new Map(); const extHttp = []; const genericText = new Map();
const noEditorialLinks = [];
for (const P of pages.values()) {
  let bodyLinks = 0;
  for (const A of P.anchors) {
    const href0 = A.attrs.href;
    if (href0 === undefined) { continue; }
    linksTotal++;
    const href = href0.trim();
    if (/^(mailto:|tel:|javascript:|data:|sms:)/i.test(href)) continue;
    if (href === '' ) continue;
    if (href.startsWith('#')) {
      hashOnly++;
      const id = decodeURIComponent(href.slice(1));
      if (id && id !== 'top' && !P.ids.has(id)) hit('link-fragment-missing', P.url, href);
      continue;
    }
    let u; try { u = new URL(href, ORIGIN + P.url); } catch { hit('link-broken', P.url, 'unparseable href: ' + href); continue; }
    const internal = u.host === HOST || u.host === APEX;
    if (!internal) { linksExternal++; extHosts.set(u.host, (extHosts.get(u.host) || 0) + 1); if (u.protocol === 'http:') extHttp.push(`${P.url} -> ${href}`); continue; }
    linksInternal++;
    const stubSource = !!P.refresh;
    const accessibleName = A.text || A.attrs['aria-label'] || A.attrs.title || A.imgs.map((i) => i.attrs.alt || '').join('').trim();
    // non-canonical forms (reported once per page per target)
    const raw = href;
    if (/^http:\/\//i.test(raw)) hit('link-http', P.url, raw);
    if (u.host === APEX && APEX !== HOST) hit('link-apex', P.url, raw);
    let path; try { path = decodeURI(u.pathname); } catch { path = u.pathname; }
    const last = path.split('/').pop();
    const hasExt = last.includes('.');
    if (!path.endsWith('/') && !hasExt) hit('link-noncanonical-slash', P.url, raw);
    if (/\/index\.html$/.test(path)) hit('link-index-html', P.url, raw);
    if (u.search) hit('link-query', P.url, raw);
    // resolve target
    let target = path;
    if (!path.endsWith('/') && !hasExt && pageSet.has(path + '/')) target = path + '/';
    else if (/\/index\.html$/.test(path)) target = path.slice(0, -'index.html'.length);
    const exists = target.endsWith('/') ? pageSet.has(target) : fileSet.has(target);
    if (!exists) { if (!stubSource) hit('link-broken', P.url, `${raw}`); continue; }
    if (stubSet.has(target) && !stubSource) hit('link-to-stub', P.url, raw);
    if (u.hash && pageSet.has(target)) {
      const id = decodeURIComponent(u.hash.slice(1)); const tp = pages.get(target);
      if (id && tp && !tp.ids.has(id)) { if (target === '/redlist/' && /^(cr|en|vu|nt|lc|dd|ne|ex|ew)$/.test(id)) redlistShim++; else hit('link-fragment-missing', P.url, raw); }
    }
    if (u.search && target === '/search/') { searchLinks.total++; searchLinks.urls.add(u.pathname + u.search); searchLinks.pages.add(P.url); if (!searchLinks.region[A.region]) searchLinks.region[A.region] = 0; searchLinks.region[A.region]++; }
    // graph (page targets only; stubs and offline are not sources of authority)
    if (pageSet.has(target) && target !== P.url && !stubSource) addEdge(P.url, target, !A.chrome);
    if (A.inArticle) bodyLinks++;
    // anchor text quality
    if (!A.ariaHidden || A.attrs.tabindex !== '-1') {
      const norm = (A.text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (GENERIC.has(norm)) { hit('link-generic-anchor', P.url, `"${A.text}" -> ${raw}`); genericText.set(norm, (genericText.get(norm) || 0) + 1); }
      if (!accessibleName && !A.ariaHidden && !stubSource) hit('link-empty-anchor', P.url, `${raw} (region ${A.region})`);
    } else ariaHiddenLinks++;
  }
  if (P.type.startsWith('article') && bodyLinks === 0) noEditorialLinks.push(P.url);
}
M.links = { total: linksTotal, internal: linksInternal, external: linksExternal, fragmentOnly: hashOnly, ariaHiddenDuplicateLinks: ariaHiddenLinks, externalHostsTop: [...extHosts].sort((a, b) => b[1] - a[1]).slice(0, 12), externalHttpScheme: extHttp.length, externalHttpExamples: extHttp.slice(0, EX), genericAnchorText: Object.fromEntries(genericText) };
M.searchLinks = { links: searchLinks.total, uniqueUrls: searchLinks.urls.size, pagesLinking: searchLinks.pages.size, byRegion: searchLinks.region, examples: [...searchLinks.urls].slice(0, EX) };
M.redlistFragmentLinksForwardedByJsShim = redlistShim;
M.articlesWithNoLinkInBody = { count: noEditorialLinks.length, examples: noEditorialLinks.slice(0, EX) };

// orphans, inbound counts, click depth
const candidates = indexable.map((p) => p.url);
const inCount = (m, u) => (m.get(u) ? m.get(u).size : 0);
M.inbound = { median: median(candidates.map((u) => inCount(inAll, u))), medianContent: median(candidates.map((u) => inCount(inContent, u))) };
for (const u of candidates) {
  if (u === '/') continue;
  const a = inCount(inAll, u); const c = inCount(inContent, u);
  if (a === 0) hit('page-orphan', u);
  else if (c === 0) hit('page-orphan-content', u, `${a} sitewide links only`);
  if (c < 3 && c > 0) hit('page-few-inbound', u, `${c} contextual inbound (${a} total)`);
  else if (c === 0 && a > 0) hit('page-few-inbound', u, `0 contextual inbound (${a} total)`);
}
function bfs(graph) {
  const depth = new Map([['/', 0]]); const q = ['/'];
  for (let i = 0; i < q.length; i++) { const u = q[i]; for (const v of graph.get(u) || []) if (!depth.has(v)) { depth.set(v, depth.get(u) + 1); q.push(v); } }
  return depth;
}
function depthStats(depth) {
  const ds = candidates.filter((u) => depth.has(u)).map((u) => depth.get(u));
  const hist = {}; ds.forEach((d) => { hist[d] = (hist[d] || 0) + 1; });
  const unreachable = candidates.filter((u) => !depth.has(u));
  const max = Math.max(...ds);
  return { reachable: ds.length, unreachable: unreachable.length, unreachableExamples: unreachable.slice(0, EX), avg: Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 100) / 100, max, histogram: hist, deepest: candidates.filter((u) => depth.get(u) === max).slice(0, EX) };
}
const dAll = bfs(outAll); const dContent = bfs(outContent);
M.clickDepthAllLinks = depthStats(dAll);
M.clickDepthContentLinks = depthStats(dContent);
for (const u of candidates) if (dContent.has(u) && dContent.get(u) > 3) hit('page-deep', u, `depth ${dContent.get(u)}`);
M.inbound.sitewideLinkTargets = [...inAll].filter(([, s]) => s.size > pages.size * 0.8).map(([u]) => u);

// ---------------------------------------------------------------- 7 sitemap, robots, rss
const S = { urls: sm.urls.length, bytes: sm.bytes, withLastmod: sm.urls.filter((u) => u.lastmod).length, withImages: sm.urls.filter((u) => u.hasImage).length, withChangefreqOrPriority: sm.urls.filter((u) => u.changefreq || u.priority).length };
const seenLoc = new Set();
for (const u of sm.urls) {
  const loc = u.loc; let x = null; try { x = new URL(loc); } catch { hit('sm-noncanonical', '/sitemap.xml', 'unparseable: ' + loc); continue; }
  if (seenLoc.has(loc)) hit('sm-duplicate', loc); seenLoc.add(loc);
  if (x.origin !== ORIGIN || x.search || x.hash) hit('sm-noncanonical', loc, 'not ' + ORIGIN);
  const P = pages.get(x.pathname);
  if (!P) { if (!fileSet.has(x.pathname)) hit('sm-not-in-docs', loc); continue; }
  if (P.noindex) hit('sm-noindex', loc, P.robots);
  if (P.refresh) hit('sm-stub', loc);
  if (P.canonicals[0] && P.canonicals[0] !== loc) hit('sm-canon-mismatch', loc, P.canonicals[0]);
  if (u.lastmod) { const d = Date.parse(u.lastmod); if (!/^\d{4}-\d{2}-\d{2}/.test(u.lastmod) || isNaN(d) || d > Date.now() + 864e5) hit('sm-canon-mismatch', loc, 'bad lastmod ' + u.lastmod); }
}
for (const P of indexable) if (!smPaths.has(P.url)) hit('sm-missing-page', P.url, P.type);
const lm = sm.urls.map((u) => u.lastmod).filter(Boolean);
S.lastmodDistinct = uniq(lm).length; S.lastmodSample = lm.slice(0, 3);
S.wellFormedUrlTags = (sm.raw.match(/<url>/g) || []).length === (sm.raw.match(/<\/url>/g) || []).length;
S.xmlDeclaration = /^<\?xml\s/.test(sm.raw);
S.namespace = /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(sm.raw);
S.limits = { within50kUrls: sm.urls.length <= 50000, within50MB: (sm.bytes || 0) <= 50 * 1048576 };
S.indexablePagesNotListed = indexable.filter((p) => !smPaths.has(p.url)).length;
S.listedButNotIndexable = sm.urls.filter((u) => { try { const P = pages.get(new URL(u.loc).pathname); return !P || !P.indexable; } catch { return true; } }).length;
S.paginatedListed = sm.urls.filter((u) => /\/page\/\d+\/$/.test(u.loc)).length;
S.htmlSitemapPageListed = smPaths.has('/sitemap/');
R.sitemap = S;

const robotsTxt = existsSync(join(DOCS, 'robots.txt')) ? readFileSync(join(DOCS, 'robots.txt'), 'utf8') : null;
const RB = { present: robotsTxt !== null, raw: robotsTxt, groups: [], sitemapLines: [], notes: [] };
if (robotsTxt) {
  let cur = null;
  for (const line0 of robotsTxt.split(/\r?\n/)) {
    const line = line0.replace(/#.*$/, '').trim(); if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line); if (!m) { RB.notes.push('unparseable line: ' + line0); continue; }
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; RB.groups.push(cur); } cur.agents.push(v); }
    else if (k === 'sitemap') RB.sitemapLines.push(v);
    else if (cur) cur.rules.push([k, v]);
  }
  const star = RB.groups.find((g) => g.agents.includes('*'));
  const disallows = (star?.rules || []).filter(([k]) => k === 'disallow').map(([, v]) => v);
  RB.disallow = disallows.filter(Boolean);
  RB.blockedPages = RB.disallow.flatMap((d) => [...pages.values()].filter((p) => p.url.startsWith(d)).map((p) => ({ url: p.url, noindex: p.noindex, type: p.type })));
  RB.blocksAssets = RB.disallow.filter((d) => /^\/(assets|img|fonts|vendor)\b/.test(d));
  RB.sitemapAbsolute = RB.sitemapLines.every((s) => /^https:\/\//.test(s));
  RB.sitemapMatchesSite = RB.sitemapLines.every((s) => s === ORIGIN + '/sitemap.xml');
  RB.noindexAndDisallowed = RB.blockedPages.filter((p) => p.noindex).map((p) => p.url);
}
R.robots = RB;
// rss
const rssPath = join(DOCS, 'rss.xml');
const RS = { present: existsSync(rssPath), problems: [] };
if (RS.present) {
  const raw = readFileSync(rssPath, 'utf8');
  RS.bytes = Buffer.byteLength(raw);
  RS.items = [...raw.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const g = (t) => { const x = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`).exec(m[1]); return x ? decode(x[1]) : null; };
    const enc = /<enclosure\s+([^>]*?)\/?>/.exec(m[1]);
    return { title: g('title'), link: g('link'), guid: g('guid'), pubDate: g('pubDate'), description: g('description'), enclosure: enc ? parseAttrs(enc[1]) : null };
  });
  RS.channel = { title: (/<channel><title>([^<]*)/.exec(raw) || [])[1], lastBuildDate: (/<lastBuildDate>([^<]*)/.exec(raw) || [])[1], selfLink: /<atom:link[^>]+rel="self"/.test(raw), language: (/<language>([^<]*)/.exec(raw) || [])[1] };
  RS.itemCount = RS.items.length;
  const guids = new Set(); let prevDate = Infinity;
  for (const it of RS.items) {
    for (const f of ['title', 'link', 'guid', 'pubDate', 'description']) if (!it[f]) RS.problems.push(`${it.link || it.title}: missing ${f}`);
    if (guids.has(it.guid)) RS.problems.push('duplicate guid ' + it.guid); guids.add(it.guid);
    const d = Date.parse(it.pubDate || ''); if (isNaN(d)) RS.problems.push('bad pubDate ' + it.pubDate); else { if (d > prevDate) RS.problems.push('items not newest-first at ' + it.link); prevDate = d; if (d > Date.now() + 864e5) RS.problems.push('future pubDate ' + it.link); }
    try { const p = new URL(it.link).pathname; if (!pageSet.has(p)) RS.problems.push('item link not in docs: ' + it.link); else if (!pages.get(p).indexable) RS.problems.push('item link not indexable: ' + it.link); } catch { RS.problems.push('bad link ' + it.link); }
    if (it.enclosure) { const lp = LOCAL_IMG(it.enclosure.url); if (!lp || !fileSet.has(lp)) RS.problems.push('enclosure missing on disk: ' + it.enclosure.url); else if (+it.enclosure.length !== sizeOf(lp)) RS.problems.push(`enclosure length ${it.enclosure.length} != file ${sizeOf(lp)}: ${it.enclosure.url}`); if (!it.enclosure.type) RS.problems.push('enclosure without type'); }
    else RS.problems.push('item without enclosure image: ' + it.link);
  }
  RS.withoutContentEncoded = !/content:encoded/.test(raw);
  RS.lastBuildMatchesNewest = RS.items[0] ? Date.parse(RS.channel.lastBuildDate) >= Date.parse(RS.items[0].pubDate) - 864e5 : null;
}
R.rss = RS;

// ---------------------------------------------------------------- 8 structured data
const SD = { blocksPerPageType: {}, typeCombosPerPageType: {}, parseErrors: [], faqPages: 0, faqQuestions: 0, searchAction: 0 };
const typeComboKey = (P) => P.ldTop.map((n) => [].concat(n['@type'] || '?').join('/')).sort().join(' + ') || '(none)';
const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/.test(s);
for (const P of pages.values()) {
  if (P.refresh) continue;
  (SD.blocksPerPageType[P.type] ??= []).push(P.ld.length);
  const combo = typeComboKey(P);
  ((SD.typeCombosPerPageType[P.type] ??= {})[combo] ??= []).push(P.url);
  P.ldParsed.forEach((n, i) => { if (n.__error) { SD.parseErrors.push({ url: P.url, block: i, error: n.__error }); hit('sd-parse-error', P.url, n.__error); } });
  if (P.indexable && P.ld.length === 0) hit('sd-none', P.url, P.type);
  P.ldParsed.forEach((n) => { if (!n.__error && !Array.isArray(n) && !n['@context'] && !n['@graph']) hit('sd-no-context', P.url, JSON.stringify(n).slice(0, 80)); });
  for (const n of P.ldTop) {
    const types = [].concat(n['@type'] || []);
    if (types.some((t) => /^(Article|NewsArticle|BlogPosting)$/.test(t))) {
      for (const k of ['headline', 'image', 'datePublished', 'dateModified', 'author', 'publisher', 'description', 'mainEntityOfPage']) if (!n[k] || (Array.isArray(n[k]) && !n[k].length)) hit('sd-article-prop', P.url, 'missing ' + k);
      if (typeof n.headline === 'string' && n.headline.length > 110) hit('sd-article-prop', P.url, 'headline longer than 110 chars');
      const authors = [].concat(n.author || []);
      for (const a of authors) { if (!a.name) hit('sd-article-prop', P.url, 'author without name'); if (!a.url && !a.sameAs) hit('sd-article-prop', P.url, 'author without url/sameAs'); }
      if (n.publisher && !n.publisher.logo) hit('sd-article-prop', P.url, 'publisher without logo');
      for (const k of ['datePublished', 'dateModified']) if (n[k] && !isIso(n[k])) hit('sd-article-prop', P.url, `${k} not ISO 8601: ${n[k]}`);
      if (n.datePublished && n.dateModified && !isNaN(Date.parse(n.datePublished)) && Date.parse(n.dateModified) < Date.parse(n.datePublished)) hit('sd-date-order', P.url, `${n.datePublished} > ${n.dateModified}`);
      if (n.datePublished && Date.parse(n.datePublished) > Date.now() + 864e5) hit('sd-date-order', P.url, 'datePublished in the future ' + n.datePublished);
      for (const im of [].concat(n.image || [])) { const u = typeof im === 'string' ? im : im.url; const lp = LOCAL_IMG(u); if (lp && !fileSet.has(lp)) hit('sd-article-image-missing', P.url, u); }
      const wc = P.article ? words(P.article).length : 0;
      if (n.wordCount && wc && Math.abs(n.wordCount - wc) / n.wordCount > 0.25) hit('sd-wordcount', P.url, `ld ${n.wordCount} vs visible ${wc}`);
      const mep = n.mainEntityOfPage; const mid = typeof mep === 'string' ? mep : mep?.['@id'];
      if (mid && P.canonicals[0] && mid !== P.canonicals[0]) hit('sd-article-prop', P.url, `mainEntityOfPage ${mid} != canonical`);
    }
    if (types.includes('BreadcrumbList')) {
      const items = n.itemListElement || [];
      items.forEach((it, i) => { if (it.position !== i + 1) hit('sd-breadcrumb', P.url, `position ${it.position} at index ${i}`); if (!it.name) hit('sd-breadcrumb', P.url, 'item without name'); if (i < items.length - 1 && !it.item) hit('sd-breadcrumb', P.url, 'non-final item without URL'); if (it.item) { try { const p = new URL(it.item).pathname; if (!pageSet.has(p)) hit('sd-breadcrumb', P.url, 'item URL not in docs ' + it.item); } catch { hit('sd-breadcrumb', P.url, 'bad item URL'); } } });
      const lastItem = items[items.length - 1];
      if (lastItem?.item && P.canonicals[0] && lastItem.item !== P.canonicals[0] && P.type !== 'listing-paginated') hit('sd-breadcrumb', P.url, `last item ${lastItem.item} != canonical`);
    }
    if (types.includes('FAQPage')) {
      SD.faqPages++; hit('sd-faq-retired', P.url);
      const qs = [].concat(n.mainEntity || []); SD.faqQuestions += qs.length;
      const body = P.mainText.join(' ').toLowerCase();
      for (const q of qs) { const name = String(q.name || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (!name || !body.includes(name.slice(0, 40))) hit('sd-faq-not-visible', P.url, String(q.name).slice(0, 80)); if (!q.acceptedAnswer?.text) hit('sd-article-prop', P.url, 'FAQ question without acceptedAnswer.text'); }
    }
    if (types.includes('WebSite') && n.potentialAction) { SD.searchAction++; hit('sd-searchaction', P.url); }
    if (types.includes('CollectionPage')) {
      const il = n.mainEntity?.itemListElement?.length; const noi = n.mainEntity?.numberOfItems;
      if (il != null) (SD.collectionItemList ??= []).push({ url: P.url, listed: il, numberOfItems: noi });
      if (n.url && P.canonicals[0] && n.url !== P.canonicals[0]) hit('sd-breadcrumb', P.url, `CollectionPage.url ${n.url} != canonical`);
    }
  }
}
SD.blocksPerPageType = Object.fromEntries(Object.entries(SD.blocksPerPageType).map(([k, v]) => [k, { pages: v.length, min: Math.min(...v), max: Math.max(...v), avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 }]));
SD.typeCombosPerPageType = Object.fromEntries(Object.entries(SD.typeCombosPerPageType).map(([t, c]) => [t, Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { pages: v.length, example: v[0] }]))]));
const dm = new Map(); const dp = new Map(); let faqBytes = 0; let ldBytes = 0;
for (const P of pages.values()) {
  if (P.refresh) continue;
  P.ld.forEach((raw, i) => { ldBytes += raw.length; if ([].concat(P.ldParsed[i]?.['@type'] || []).includes('FAQPage')) faqBytes += raw.length; });
  for (const n of P.ldTop) if ([].concat(n['@type'] || []).includes('Article')) { const m = String(n.dateModified || '').slice(0, 10); const q = String(n.datePublished || '').slice(0, 10); dm.set(m, (dm.get(m) || 0) + 1); dp.set(q, (dp.get(q) || 0) + 1); }
}
SD.articleDateModified = { distinctDays: dm.size, top: [...dm].sort((a, b) => b[1] - a[1]).slice(0, 5) };
SD.articleDatePublished = { distinctDays: dp.size, top: [...dp].sort((a, b) => b[1] - a[1]).slice(0, 5), range: [[...dp.keys()].sort()[0], [...dp.keys()].sort().pop()] };
SD.faqJsonLdKB = Math.round(faqBytes / 1024); SD.allJsonLdKB = Math.round(ldBytes / 1024);
SD.collectionItemListCapped = (SD.collectionItemList || []).filter((c) => c.numberOfItems && c.listed < c.numberOfItems).length;
SD.collectionItemListExamples = (SD.collectionItemList || []).filter((c) => c.numberOfItems && c.listed < c.numberOfItems).slice(0, 4);
delete SD.collectionItemList;
R.structuredData = SD;

// ---------------------------------------------------------------- 9 lang, viewport, hreflang, OG, Twitter
const OG_REQ = ['og:title', 'og:description', 'og:url', 'og:image', 'og:type', 'og:site_name', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:locale'];
const TW_REQ = ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt'];
const ogAlts = new Map(); const ogImgs = new Map();
let ogOnDisk = 0;
for (const P of pages.values()) {
  if (P.refresh) continue;
  if (!P.lang) hit('lang-missing', P.url);
  const vp = P.meta('viewport');
  if (!vp || !/width=device-width/.test(vp) || /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?(\s|,|$)/.test(vp)) hit('viewport-bad', P.url, vp || 'missing');
  const hl = P.links.filter((l) => (l.rel || '').toLowerCase() === 'alternate' && l.hreflang);
  if (hl.length) hit('hreflang-present', P.url, hl.map((l) => l.hreflang).join(','));
  if (!P.indexable) continue;
  for (const k of OG_REQ) if (!P.prop(k)) hit('og-incomplete', P.url, 'missing ' + k);
  for (const k of TW_REQ) if (!P.meta(k)) hit('tw-incomplete', P.url, 'missing ' + k);
  const ogu = P.prop('og:url'); if (ogu && P.canonicals[0] && ogu !== P.canonicals[0]) hit('og-url-mismatch', P.url, `${ogu} vs ${P.canonicals[0]}`);
  const img = P.prop('og:image');
  if (img) {
    const lp = LOCAL_IMG(img);
    if (lp) {
      if (!fileSet.has(lp)) hit('og-image-missing-file', P.url, img);
      else {
        ogOnDisk++; (ogImgs.get(lp) ?? ogImgs.set(lp, new Set()).get(lp)).add(P.url);
        const d = imageDims(lp);
        const dw = +P.prop('og:image:width'); const dh = +P.prop('og:image:height');
        if (d) {
          if (!dw || !dh) hit('og-image-dims-wrong', P.url, `no declared size; real ${d.w}x${d.h}`);
          else if (dw !== d.w || dh !== d.h) hit('og-image-dims-wrong', P.url, `declared ${dw}x${dh}, real ${d.w}x${d.h} (${lp})`);
          if (d.w < 1200) hit('og-image-small', P.url, `${d.w}x${d.h} ${lp}`);
        } else if (!dw || !dh) hit('og-image-dims-wrong', P.url, 'dimensions unreadable and not declared: ' + lp);
        if (/\.(webp|avif|svg)$/i.test(lp)) hit('og-image-format', P.url, lp);
      }
    } else if (!/^https:\/\//.test(img)) hit('og-image-missing-file', P.url, 'not absolute https: ' + img);
    else hit('og-image-external', P.url, img);
  }
  const alt = (P.prop('og:image:alt') || '').trim();
  const titleStem = (P.title || '').replace(/\s*\|\s*Wildlife Universe\s*$/, '').trim().toLowerCase();
  if (alt) ogAlts.set(alt, (ogAlts.get(alt) || 0) + 1);
  if (!alt || alt.length < 8 || alt.toLowerCase() === titleStem || alt.toLowerCase() === (P.title || '').toLowerCase() || /^(image|photo|picture|wildlife universe)$/i.test(alt)) hit('og-image-alt-weak', P.url, alt || '(empty)');
}
M.homeHeadingOrder = pages.get('/').headings.slice(0, 14).map((h) => `h${h.level} ${h.text.slice(0, 40)}`);
M.docsFiles = allFiles.length; M.docsFilesCloudflareFreeLimit = 20000;
R.headTags = { htmlLang: Object.fromEntries([...pages.values()].filter((p) => !p.refresh).reduce((m, p) => m.set(p.lang, (m.get(p.lang) || 0) + 1), new Map())), ogImageDistinct: ogImgs.size, defaultOgImagePages: (ogImgs.get('/img/og-default.jpg') || new Set()).size, ogAltMostRepeated: [...ogAlts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a, n]) => ({ alt: a, n })) };
const iconFiles = ['/img/favicon-48.png', '/img/apple-touch-icon.png', '/img/icon-192.png', '/img/icon-512.png', '/manifest.webmanifest', '/favicon.ico'];
R.headTags.iconFiles = Object.fromEntries(iconFiles.map((f) => [f, fileSet.has(f)]));

// ---------------------------------------------------------------- 10 old-URL redirect pages
const RD = { count: stubs.length, implementation: 'meta refresh in a static HTML file served with HTTP 200 (no _redirects file, no 301)', hasRedirectsFile: fileSet.has('/_redirects'), refreshDelays: {}, examples: [], table: [], redirectsJson: null };
const rjPath = join(ROOT, 'content', 'redirects.json');
if (existsSync(rjPath)) { try { const j = JSON.parse(readFileSync(rjPath, 'utf8')); RD.redirectsJson = { entries: j.length, missingStubFiles: j.filter((r) => !stubSet.has(r.from)).map((r) => r.from) }; } catch { RD.redirectsJson = { error: 'unparseable' }; } }
for (const P of stubs) {
  const to = P.refresh.target ? new URL(P.refresh.target, ORIGIN + P.url) : null;
  const toPath = to ? to.pathname : null;
  const c = P.canonicals[0];
  RD.refreshDelays[P.refresh.delay] = (RD.refreshDelays[P.refresh.delay] || 0) + 1;
  const row = { from: P.url, to: toPath, canonical: c || null, noindex: P.noindex, robots: P.robots, delay: P.refresh.delay, targetExists: toPath ? pageSet.has(toPath) : false, targetIsStub: toPath ? stubSet.has(toPath) : false, inSitemap: smPaths.has(P.url), title: P.title, hasDescription: !!P.desc, hasViewport: !!P.meta('viewport'), inboundLinks: inCount(inAll, P.url) };
  RD.table.push(row);
  if (!c) hit('stub-no-canonical', P.url);
  else if (to && c !== to.href) hit('stub-canonical-mismatch', P.url, `${c} vs refresh ${to.href}`);
  if (!row.targetExists) hit('stub-target-missing', P.url, String(toPath));
  if (row.targetIsStub) hit('stub-chain', P.url, String(toPath));
  if (P.noindex && c) hit('stub-noindex', P.url, P.robots);
}
RD.withCanonicalToTarget = RD.table.filter((r) => r.canonical && r.to && r.canonical === ORIGIN + r.to).length;
RD.noindexCount = RD.table.filter((r) => r.noindex).length;
RD.targetsExist = RD.table.filter((r) => r.targetExists).length;
RD.inSitemap = RD.table.filter((r) => r.inSitemap).length;
RD.linkedInternally = RD.table.filter((r) => r.inboundLinks > 0).length;
RD.fromPrefixes = Object.fromEntries([...RD.table.reduce((m, r) => { const k = r.from.split('/').slice(0, 3).join('/') + '/'; return m.set(k, (m.get(k) || 0) + 1); }, new Map())]);
RD.examples = RD.table.slice(0, EX).map((r) => `${r.from} -> ${r.to}`);
R.redirectStubs = RD;

// ---------------------------------------------------------------- 11 thin and duplicate content
const THIN = { articleWordCounts: {}, thinArticles: [], thinListings: [], dup: { exact: [], near: [] } };
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const shingleSets = new Map(); const first300 = new Map();
for (const P of pages.values()) {
  if (!P.indexable) continue;
  const isArticle = P.type.startsWith('article');
  const text = isArticle && P.article ? P.article : P.main;
  const w = words(text); P.wordCount = w.length;
  if (isArticle) {
    (THIN.articleWordCounts[P.type] ??= []).push(w.length);
    if (w.length < 600) { hit('thin-article', P.url, `${w.length} words`); THIN.thinArticles.push({ url: P.url, words: w.length }); }
  }
  if (P.type.startsWith('listing')) {
    P.itemHrefs = new Set(P.anchors.filter((a) => (a.cardTitle || a.rl) && a.attrs.href).map((a) => a.attrs.href));
    P.items = P.itemHrefs.size;
    if (P.items < 5) { hit('thin-listing', P.url, `${P.items} items (${P.type})`); THIN.thinListings.push({ url: P.url, items: P.items }); }
  }
  const head = w.slice(0, 300);
  if (head.length >= 40 && !P.type.startsWith('listing') && P.type !== 'home') {
    const key = sha(head.join(' '), 16);
    (first300.get(key) ?? first300.set(key, []).get(key)).push(P.url);
    const set = new Set(); for (let i = 0; i + 5 <= head.length; i++) set.add(fnv(head.slice(i, i + 5).join(' ')));
    shingleSets.set(P.url, set);
  }
}
THIN.articleWordCounts = Object.fromEntries(Object.entries(THIN.articleWordCounts).map(([k, v]) => [k, { pages: v.length, min: Math.min(...v), median: median(v), max: Math.max(...v), under600: v.filter((x) => x < 600).length, under1000: v.filter((x) => x < 1000).length }]));
for (const [, v] of first300) if (v.length > 1) { THIN.dup.exact.push(v); v.forEach((u) => hit('dup-first300-exact', u, `${v.length} pages share the first 300 words`)); }
const inv = new Map();
for (const [u, set] of shingleSets) for (const h of set) (inv.get(h) ?? inv.set(h, []).get(h)).push(u);
const pairCount = new Map();
for (const list of inv.values()) {
  if (list.length < 2 || list.length > 120) continue;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const k = list[i] < list[j] ? list[i] + '\n' + list[j] : list[j] + '\n' + list[i]; pairCount.set(k, (pairCount.get(k) || 0) + 1); }
}
const nearPairs = [];
for (const [k, inter] of pairCount) {
  const [a, b] = k.split('\n'); const A = shingleSets.get(a).size; const B = shingleSets.get(b).size;
  const j = inter / (A + B - inter);
  if (j >= 0.5) nearPairs.push({ a, b, jaccard: Math.round(j * 1000) / 1000, typeA: pages.get(a).type, typeB: pages.get(b).type });
}
nearPairs.sort((x, y) => y.jaccard - x.jaccard);
const jBuckets = { '>=0.9': 0, '0.7-0.9': 0, '0.5-0.7': 0 };
nearPairs.forEach((p) => { jBuckets[p.jaccard >= 0.9 ? '>=0.9' : p.jaccard >= 0.7 ? '0.7-0.9' : '0.5-0.7']++; });
THIN.dup.near = nearPairs.slice(0, 40); THIN.dup.nearBuckets = jBuckets; THIN.dup.nearByTypePair = {};
nearPairs.forEach((p) => { const k = [p.typeA, p.typeB].sort().join(' / '); THIN.dup.nearByTypePair[k] = (THIN.dup.nearByTypePair[k] || 0) + 1; });
for (const p of nearPairs) { hit('dup-near', p.a, `${p.jaccard} with ${p.b}`); hit('dup-near', p.b, `${p.jaccard} with ${p.a}`); }
// listing pages that show (almost) the same items as another listing page
const listings = indexable.filter((p) => p.itemHrefs && p.itemHrefs.size >= 5);
THIN.listingOverlap = [];
for (let i = 0; i < listings.length; i++) for (let j = i + 1; j < listings.length; j++) {
  const A = listings[i].itemHrefs; const B = listings[j].itemHrefs; let inter = 0;
  for (const h of A) if (B.has(h)) inter++;
  const jac = inter / (A.size + B.size - inter);
  if (jac >= 0.8) { THIN.listingOverlap.push({ a: listings[i].url, b: listings[j].url, jaccard: Math.round(jac * 100) / 100, items: [A.size, B.size] }); hit('listing-overlap', listings[i].url, `${Math.round(jac * 100)}% same items as ${listings[j].url}`); hit('listing-overlap', listings[j].url, `${Math.round(jac * 100)}% same items as ${listings[i].url}`); }
}
// same h1 on several indexable pages (cannibalisation candidates)
const h1Groups = new Map();
for (const P of indexable) { if (P.type === 'listing-paginated') continue; const h = P.headings.find((x) => x.level === 1); if (h?.text) (h1Groups.get(h.text.toLowerCase()) ?? h1Groups.set(h.text.toLowerCase(), []).get(h.text.toLowerCase())).push(P.url); }
for (const [k, v] of h1Groups) if (v.length > 1) v.forEach((u) => hit('cannibal-h1', u, `${v.length} pages: ${k.slice(0, 60)}`));
THIN.h1Duplicates = [...h1Groups].filter(([, v]) => v.length > 1).map(([k, v]) => ({ h1: k, urls: v }));
R.thin = THIN;
for (const P of pages.values()) if (P.indexable && P.bytes > 200 * 1024) hit('html-heavy', P.url, fmtKB(P.bytes));
M.htmlBytes = { median: median([...pages.values()].map((p) => p.bytes)), largest: [...pages.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 5).map((p) => ({ url: p.url, kb: Math.round(p.bytes / 1024) })) };
// http:// subresources
for (const P of pages.values()) {
  for (const i of P.imgs) if (/^http:\/\//i.test(i.attrs.src || '')) hit('mixed-content', P.url, i.attrs.src);
  for (const l of P.links) if (/^http:\/\//i.test(l.href || '') && /stylesheet|icon|preload|manifest/.test(l.rel || '')) hit('mixed-content', P.url, l.href);
  for (const s of P.scripts) if (/^http:\/\//i.test(s.src)) hit('mixed-content', P.url, s.src);
}

for (const P of indexable) if (P.type.startsWith('article') && /-\d+\/$/.test(P.url)) hit('slug-numeric-suffix', P.url, P.title);

// ---------------------------------------------------------------- 11b old site URL continuity (optional: needs the old project's backup)
const OLD = { checked: false };
try {
  const sqlFile = join(OLD_DIR, 'backup', 'cloud', 'public-data.sql');
  if (existsSync(sqlFile)) {
    const { readTables, parseArray } = await import(pathToFileURL(join(ROOT, 'src', 'lib', 'sql.mjs')).href);
    const t = readTables(sqlFile, ['posts', 'categories']);
    const labelSlug = (l) => String(l).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    const pub = t.posts.filter((p) => p.status === 'published');
    const lost = []; const stubOnly = [];
    for (const p of pub) {
      const cat = String(p.category).toLowerCase(); const l = p.label ? labelSlug(p.label) : '';
      const u = l ? `/${cat}/${l}/${p.slug}/` : `/${cat}/${p.slug}/`;
      if (!pageSet.has(u)) { lost.push(u); hit('old-url-lost', u); } else if (stubSet.has(u)) { stubOnly.push(u); hit('old-url-stub-only', u, '-> ' + pages.get(u).refresh.target); }
    }
    const oldLabels = []; const missingLabels = [];
    for (const c of t.categories) for (const l of parseArray(c.labels).map(labelSlug)) { const u = `/${c.slug}/${l}/`; oldLabels.push(u); if (!pageSet.has(u)) missingLabels.push(u); else if (stubSet.has(u)) stubOnly.push(u); }
    // public routes of the old Next.js app that no longer exist
    const appDir = join(OLD_DIR, 'app'); const oldRoutes = [];
    if (existsSync(appDir)) for (const f of walk(appDir)) { const r = relative(appDir, f).split(sep).join('/'); if (/^(admin|api|auth|staff-login)\//.test(r)) continue; if (/(^|\/)(page\.jsx?|route\.js)$/.test(r)) oldRoutes.push('/' + r.replace(/\/?(page\.jsx?|route\.js)$/, '')); }
    const routeGone = oldRoutes.filter((r) => !/\[/.test(r)).map((r) => (r === '/' ? '/' : r)).filter((r) => !pageSet.has(r + '/') && !fileSet.has(r) && r !== '/');
    Object.assign(OLD, { checked: true, dir: OLD_DIR, publishedPosts: pub.length, lost: lost.length, lostExamples: lost.slice(0, EX), stubOnly: stubOnly.length, oldLabelPages: oldLabels.length, oldLabelPagesMissing: missingLabels, publicRoutesWithoutEquivalent: routeGone, dynamicRoutes: oldRoutes.filter((r) => /\[/.test(r)) });
  }
} catch (e) { OLD.error = String(e.message || e); }
R.oldSite = OLD;

// ---------------------------------------------------------------- 12 live checks (curl)
const L = { ran: false };
function curlRun(args, timeout = 30) {
  const r = spawnSync('curl', ['-sS', '--max-time', String(timeout), '-A', UA, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return { out: r.stdout || '', err: r.stderr || '', code: r.status };
}
function parseHeaderBlock(text) {
  const blocks = text.replace(/\r/g, '').split(/\n\n+/).filter((b) => /^HTTP\//.test(b.trim()));
  const b = blocks[blocks.length - 1] || ''; const lines = b.trim().split('\n');
  const status = +((/^HTTP\/[\d.]+\s+(\d+)/.exec(lines[0]) || [])[1] || 0);
  const headers = {}; for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) { const k = l.slice(0, i).toLowerCase(); const v = l.slice(i + 1).trim(); headers[k] = headers[k] ? headers[k] + ', ' + v : v; } }
  return { status, headers };
}
const headReq = (url) => { const r = curlRun(['-I', url]); return { ...parseHeaderBlock(r.out), error: r.code ? r.err.trim() : '' }; };
function chain(url, max = 6) {
  const steps = []; let u = url;
  for (let i = 0; i < max; i++) {
    const r = headReq(u);
    steps.push({ url: u, status: r.status, location: r.headers.location || null, error: r.error || undefined });
    if (![301, 302, 303, 307, 308].includes(r.status) || !r.headers.location) break;
    u = new URL(r.headers.location, u).href;
  }
  return steps;
}
function getInfo(url, enc) {
  const r = curlRun(['-D', '-', '-o', '/dev/null', '-H', 'Accept-Encoding: ' + enc, '-w', '\n@@SIZE:%{size_download}', url]);
  const h = parseHeaderBlock(r.out);
  return { status: h.status, contentEncoding: h.headers['content-encoding'] || null, vary: h.headers.vary || null, size: +((/@@SIZE:(\d+)/.exec(r.out) || [])[1] || 0), contentLength: h.headers['content-length'] || null };
}
if (LIVE) {
  L.ran = true; L.ua = UA;
  const first = (pred) => [...pages.values()].find(pred)?.url;
  const art = (top) => first((p) => p.type === 'article-species' && p.url.startsWith('/' + top + '/'));
  const samples = [
    '/', '/animals/', '/animals/mammals/', '/animals/page/2/', art('animals'), art('birds'), art('plants'), art('insects'), art('invertebrates'),
    first((p) => p.type === 'article-post'), '/latest/', '/about/', '/legal/privacy/', '/search/', stubs[0]?.url,
  ].filter(Boolean);
  L.samples = samples.map((p) => {
    const steps = chain(ORIGIN + p); const fin = steps[steps.length - 1];
    const h = headReq(ORIGIN + p);
    return { path: p, status: h.status, hops: steps.length - 1, chain: steps.map((s) => `${s.status}${s.location ? ' -> ' + s.location : ''}`), xRobotsTag: h.headers['x-robots-tag'] || null, cacheControl: h.headers['cache-control'] || null, contentType: h.headers['content-type'] || null, finalStatus: fin.status, cfCacheStatus: h.headers['cf-cache-status'] || null, server: h.headers.server || null, error: h.error || undefined };
  });
  // assets: pick one real file of each kind from a page
  const home = pages.get('/'); const art1 = pages.get(art('animals'));
  const cssHref = home.links.find((l) => /stylesheet/.test(l.rel || ''))?.href;
  const jsSrc = home.scripts.find((s) => s.src.startsWith('/assets/site.'))?.src;
  const imgWebp = art1.imgs.map((i) => i.attrs.src).find((s) => /\.webp$/.test(s || ''));
  const imgAvif = art1.sources.map((s) => parseSrcset(s.attrs.srcset)[0]).find((s) => /\.avif$/.test(s || ''));
  const ogImg = LOCAL_IMG(art1.prop('og:image'));
  const font = [...fileSet].find((f) => f.startsWith('/fonts/') && f.endsWith('.woff2'));
  const assetList = [['html', '/'], ['css', cssHref], ['js', jsSrc], ['image-webp', imgWebp], ['image-avif', imgAvif], ['image-jpg-og', ogImg], ['font-woff2', font], ['svg-sprite', '/assets/icons.svg'], ['sw.js', '/sw.js'], ['manifest', '/manifest.webmanifest'], ['sitemap.xml', '/sitemap.xml'], ['robots.txt', '/robots.txt'], ['rss.xml', '/rss.xml'], ['search-index.json', '/search-index.json']].filter(([, p]) => p);
  L.assets = assetList.map(([kind, p]) => {
    const h = headReq(ORIGIN + p);
    const br = getInfo(ORIGIN + p, 'br, gzip, deflate'); const gz = getInfo(ORIGIN + p, 'gzip');
    return { kind, path: p, status: h.status, cacheControl: h.headers['cache-control'] || null, contentType: h.headers['content-type'] || null, etag: !!h.headers.etag, lastModified: h.headers['last-modified'] || null, xRobotsTag: h.headers['x-robots-tag'] || null, encodingWithBr: br.contentEncoding, encodingWithGzipOnly: gz.contentEncoding, bytesBr: br.size, bytesGzip: gz.size, diskBytes: sizeOf(p) };
  });
  // protocol and host redirects
  const variants = ['http://' + HOST + '/', 'http://' + APEX + '/', 'https://' + APEX + '/', 'http://' + APEX + '/animals/mammals/', 'https://' + APEX + '/animals/mammals/', ORIGIN + '/animals', ORIGIN + '/animals/mammals', ORIGIN + '/animals/index.html', ORIGIN + '/Animals/', ORIGIN + '/animals//', ORIGIN + '/index.html', ORIGIN + '/404.html', ORIGIN + '/offline', ORIGIN + '/sitemap', ORIGIN + '/rss'];
  L.redirects = variants.map((v) => { const s = chain(v); return { url: v, hops: s.length - 1, chain: s.map((x) => `${x.status}${x.location ? ' -> ' + x.location : ''}`), final: s[s.length - 1].status }; });
  // 404 behaviour
  L.notFound = ['/this-page-does-not-exist-xyz/', '/this-page-does-not-exist-xyz', '/img/not-a-file-xyz.webp'].map((p) => { const r = curlRun(['-D', '-', '-o', '/dev/null', ORIGIN + p]); const h = parseHeaderBlock(r.out); return { path: p, status: h.status, contentType: h.headers['content-type'] || null, xRobotsTag: h.headers['x-robots-tag'] || null }; });
  const nf = curlRun([ORIGIN + '/this-page-does-not-exist-xyz/']); L.notFoundBodyIsSite404 = /Page not found/.test(nf.out);
  // old-URL stubs live
  L.stubs = stubs.slice(0, 3).map((s) => { const r = curlRun(['-D', '-', ORIGIN + s.url]); const h = parseHeaderBlock(r.out); return { path: s.url, status: h.status, location: h.headers.location || null, bodyHasMetaRefresh: /http-equiv="refresh"/i.test(r.out) }; });
  // live == docs?
  const liveHome = curlRun([ORIGIN + '/']).out; const diskHome = readFileSync(join(DOCS, 'index.html'), 'utf8');
  const stripCf = (h) => h.replace(/<script>\(function\(\)\{function c\(\)\{var b=a\.contentDocument[\s\S]*?<\/script>(?=<\/body>)/, '');
  L.liveMatchesDocsHome = { sameTitle: (/<title>([^<]*)/.exec(liveHome) || [])[1] === pages.get('/').title, liveBytes: Buffer.byteLength(liveHome), diskBytes: Buffer.byteLength(diskHome), identical: liveHome === diskHome, identicalIgnoringCloudflareInjectedScript: stripCf(liveHome) === diskHome, cloudflareInjectedScript: /cdn-cgi\/challenge-platform/.test(liveHome) };
  // response headers on a typical page, for the security/robots header review
  L.homeHeaders = headReq(ORIGIN + '/').headers;
  // live robots.txt and sitemap parity
  const liveRobots = curlRun([ORIGIN + '/robots.txt']).out; L.robotsMatches = liveRobots === robotsTxt;
  const liveSm = curlRun([ORIGIN + '/sitemap.xml']).out; L.sitemapMatches = liveSm === sm.raw;
  // flag live issues
  L.findings = [];
  for (const s of L.samples) { if (s.status !== 200 && !(s.path === stubs[0]?.url)) L.findings.push(`${s.path}: HTTP ${s.status}`); if (s.xRobotsTag) L.findings.push(`${s.path}: X-Robots-Tag ${s.xRobotsTag}`); }
  for (const a of L.assets) { if (!a.encodingWithBr && /^(html|css|js|svg-sprite|sw\.js|manifest|sitemap\.xml|robots\.txt|rss\.xml|search-index\.json)/.test(a.kind) && a.status === 200 && a.diskBytes > 1400) L.findings.push(`${a.path}: no gzip/br content-encoding`); }
  for (const r of L.redirects) if (r.hops > 1) L.findings.push(`${r.url}: ${r.hops} hops (${r.chain.join(' | ')})`);
  for (const n of L.notFound.slice(0, 2)) if (n.status !== 404) L.findings.push(`${n.path}: expected 404, got ${n.status}`);
  for (const r of L.redirects) for (const c of r.chain) if (/^30[237]/.test(c)) L.findings.push(`${r.url}: temporary redirect status (${c}) - Google treats 302/307 as temporary`);
  for (const a of L.assets) { const m = /max-age=(\d+)/.exec(a.cacheControl || ''); if (/^(css|js|image|font|svg)/.test(a.kind) && (!m || +m[1] < 86400)) L.findings.push(`${a.path}: Cache-Control "${a.cacheControl}" (no long-lived caching)`); }
  for (const s of L.stubs) if (s.status === 200) L.findings.push(`${s.path}: old URL answers HTTP 200 with a meta refresh, not a 301`);
  const hdrFile = join(DOCS, '_headers');
  if (existsSync(hdrFile)) { const hsts = /max-age=(\d+)/.exec((/Strict-Transport-Security:\s*(.*)/i.exec(readFileSync(hdrFile, 'utf8')) || [])[1] || ''); const live = /max-age=(\d+)/.exec(L.homeHeaders['strict-transport-security'] || ''); if (hsts && live && hsts[1] !== live[1]) L.findings.push(`HSTS max-age is ${live[1]} live but ${hsts[1]} in docs/_headers (Cloudflare edge setting wins)`); }
}
R.live = L;

// ---------------------------------------------------------------- output
const sevRank = { P0: 0, P1: 1, P2: 2 };
R.issues = {};
const ranked = [...issues.values()].sort((a, b) => sevRank[a.sev] - sevRank[b.sev] || b.urls.size - a.urls.size);
for (const i of ranked) R.issues[i.key] = { severity: i.sev, title: i.title, pages: i.urls.size, hits: i.hits, examples: i.items.slice(0, EX), all: i.items.slice(0, 1000).map((x) => (x.detail ? `${x.url}  ${x.detail}` : x.url)) };
R.pageTypeCounts = M.pagesByType;
R.checksWithNoFindings = Object.keys(META).filter((k) => !issues.has(k)).map((k) => `${META[k].sev} ${k}: ${META[k].title}`);
R.runtimeSeconds = Math.round((Date.now() - t0) / 100) / 10;
mkdirSync(dirname(OUT_JSON), { recursive: true });
writeFileSync(OUT_JSON, JSON.stringify(R, null, 1));

const pad = (s, n) => String(s).padEnd(n);
console.log(`\nSEO technical audit of ${DOCS}\n${pages.size} html files; ${indexable.length} indexable; ${stubs.length} redirect pages; sitemap ${sm.urls.length} URLs; ${LIVE ? 'live checks ON' : 'live checks OFF'}`);
console.log('page types: ' + Object.entries(M.pagesByType).map(([k, v]) => `${k}=${v}`).join(', '));
console.log('\n' + pad('sev', 4) + pad('pages', 7) + pad('hits', 7) + 'issue');
for (const i of ranked) console.log(pad(i.sev, 4) + pad(i.urls.size, 7) + pad(i.hits, 7) + i.title);
console.log(`\nclick depth (all links): avg ${M.clickDepthAllLinks.avg}, max ${M.clickDepthAllLinks.max}; (content links only): avg ${M.clickDepthContentLinks.avg}, max ${M.clickDepthContentLinks.max}, unreachable ${M.clickDepthContentLinks.unreachable}`);
console.log(`structured data parse errors: ${SD.parseErrors.length}; FAQPage pages: ${SD.faqPages}; redirect pages: ${RD.count} (canonical to target ${RD.withCanonicalToTarget}, noindex ${RD.noindexCount}, HTTP 301: ${L.ran ? L.stubs.filter((x) => x.status === 301).length : 'not checked'}; meta refresh in every page)`);
console.log(`sitemap: ${S.urls} URLs, lastmod ${S.withLastmod}, image ext ${S.withImages}; rss items ${RS.itemCount ?? 0}, problems ${RS.problems?.length ?? 0}`);
if (L.ran) { console.log('live findings:'); (L.findings.length ? L.findings : ['(none)']).forEach((f) => console.log('  ' + f)); }
console.log('\nexamples (first ' + EX + ' per class):');
for (const i of ranked) { console.log(`\n[${i.sev}] ${i.title}  (${i.urls.size} pages)`); i.items.slice(0, EX).forEach((x) => console.log('   ' + x.url + (x.detail ? '   ' + x.detail.slice(0, 110) : ''))); }
console.log(`\nwrote ${relative(ROOT, OUT_JSON)} in ${R.runtimeSeconds}s`);
