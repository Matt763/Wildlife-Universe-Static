// Tells Bing, Yandex and other IndexNow search engines which pages are new or changed (free, no account).
// The key file in static/<key>.txt proves we own the site. Usage, after a deploy:
//   node tools/indexnow.mjs            sends every URL in the live sitemap
//   node tools/indexnow.mjs /a/ /b/    sends only these paths
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST = 'www.wildlifeuniverse.org';
const keyFile = readdirSync(join(ROOT, 'static')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('no IndexNow key file in static/');
const key = keyFile.slice(0, -4);
let urls = process.argv.slice(2).map((p) => `https://${HOST}${p}`);
if (!urls.length) {
  const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
  urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}
const res = await fetch('https://api.indexnow.org/IndexNow', {
  method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList: urls.slice(0, 10000) }),
});
console.log(`${urls.length} URLs sent, answer ${res.status} ${res.statusText}`);
