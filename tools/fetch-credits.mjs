// Looks up author, licence, size and thumbnail address for every Wikimedia Commons
// cover photo, and writes content/covers.json. Network access needed; run rarely.
//   node tools/fetch-credits.mjs            # files that are not in covers.json yet
//   node tools/fetch-credits.mjs --artists  # only re-read the author of entries whose stored author is cut off or still wiki markup
import net from 'node:net';
import dns from 'node:dns';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanArtist } from '../src/lib/artist.mjs';

net.setDefaultAutoSelectFamily(false);
dns.setDefaultResultOrder('ipv4first');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'StaticSiteBuilder/1.0 (static website build; low volume)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = join(ROOT, 'content', 'covers.json');
const covers = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};

export function commonsName(url) {
  const u = new URL(url);
  if (u.hostname !== 'upload.wikimedia.org') return null;
  const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const i = parts.indexOf('thumb');
  return i >= 0 ? parts[parts.length - 2] : parts[parts.length - 1];
}

async function api(params, tries = 8) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  u.search = new URLSearchParams({ action: 'query', format: 'json', redirects: '1', ...params });
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(60000) });
      const t = await r.text();
      if (r.ok && t.startsWith('{')) return JSON.parse(t);
      console.log(`  HTTP ${r.status}, waiting`);
    } catch (e) { console.log(`  ${e.cause?.code || e.name}, waiting`); }
    await sleep(15000 * (i + 1));
  }
  throw new Error('Commons API did not answer');
}

const posts = JSON.parse(readFileSync(join(ROOT, 'content', 'posts.json'), 'utf8'));
const refresh = process.argv.includes('--artists');
const messy = (v) => v && !v.missing && (String(v.artist).length >= 78 || cleanArtist(v.artist) !== String(v.artist).trim());
const names = [...new Set(posts.map((p) => commonsName(p.cover)).filter(Boolean))].filter((n) => (refresh ? messy(covers[n]) : !covers[n]));
console.log(names.length, 'files to look up');

for (let i = 0; i < names.length; i += 40) {
  const batch = names.slice(i, i + 40);
  const j = await api({
    titles: batch.map((n) => `File:${n.replace(/_/g, ' ')}`).join('|'),
    prop: 'imageinfo',
    iiprop: 'size|url|extmetadata',
    iiurlwidth: '500',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
  });
  const back = {};
  for (const n of j.query?.normalized || []) back[n.to] = n.from;
  const redirected = {};
  for (const r of j.query?.redirects || []) redirected[r.to] = r.from;
  for (const page of Object.values(j.query?.pages || {})) {
    let title = page.title;
    const asked = batch.find((n) => `File:${n.replace(/_/g, ' ')}` === (redirected[title] || title) || `File:${n.replace(/_/g, ' ')}` === (back[redirected[title] || title] || ''));
    const key = asked || title.replace(/^File:/, '').replace(/ /g, '_');
    const ii = page.imageinfo?.[0];
    if (refresh) { if (ii && covers[key]) covers[key].artist = cleanArtist(ii.extmetadata?.Artist?.value || '').slice(0, 140); continue; }
    if (!ii) { covers[key] = { missing: true }; continue; }
    const md = ii.extmetadata || {};
    const thumb = /\/(\d+)px-/.test(ii.thumburl) ? ii.thumburl.split('?')[0].replace(/\/\d+px-/, '/{w}px-') : null;
    covers[key] = {
      w: ii.width,
      h: ii.height,
      artist: cleanArtist(md.Artist?.value || '').slice(0, 140),
      license: md.LicenseShortName?.value || '',
      licenseUrl: md.LicenseUrl?.value || '',
      page: ii.descriptionurl,
      thumb,
      original: ii.url.split('?')[0],
    };
  }
  writeFileSync(out, JSON.stringify(covers) + '\n');
  console.log(`${Math.min(i + 40, names.length)}/${names.length}`);
  await sleep(8000);
}
const missing = Object.entries(covers).filter(([, v]) => v.missing).map(([k]) => k);
console.log('done;', Object.keys(covers).length, 'files,', missing.length, 'missing on Commons', missing.slice(0, 10));
