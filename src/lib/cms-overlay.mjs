// Posts written in the admin app (the CMS). A publish there never rewrites content/posts.json (2.8 MB on one line): it
// commits the post's text, content/posts/<slug>.html, and its facts, content/cms/<slug>.json. This lays those facts over
// posts.json when the site is built: a post that is in posts.json is replaced where it stands, a new one goes to the front
// (the newest first, as the list is kept).
//
// A facts file is the whole entry. What posts.json has for the post and the CMS does not write (a key added to posts.json
// later, for example) is kept. A facts file that cannot be read stops the build, so the site stays on its last good deploy
// and the reason is in the log.
//
// A post taken off the site in the admin app (Unpublish, Delete) has a facts file that says so: {slug, removed: true, ...}.
// Its text file is gone in the same commit, and posts.json may still name it, so the build leaves that post out.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The keys the CMS writes (its ENTRY_ORDER, cms-worker/src/wildlife.js in the admin project).
const CMS_KEYS = new Set(['slug', 'title', 'category', 'label', 'excerpt', 'description', 'metaTitle', 'keywords', 'tags', 'cover', 'coverCaption', 'palette', 'iucn', 'scientific', 'published', 'updated', 'minutes', 'faq', 'related', 'faqOk', 'coverAlt', 'coverShows']);

/** A facts file that says the post was taken off the site. `removed` is true or it is not there. */
const isRemoved = (entry) => entry.removed === true;

/** The facts files of a folder, as entries (a post taken off the site: its {slug, removed: true, ...}). */
export function cmsEntries(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const slug = name.slice(0, -5);
    let entry;
    try {
      entry = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch (e) {
      throw new Error(`content/cms/${name} is not JSON: ${e.message}`);
    }
    const named = entry && typeof entry === 'object' && !Array.isArray(entry) && SLUG_RE.test(slug) && entry.slug === slug;
    const whole = named && typeof entry.title === 'string' && entry.title && typeof entry.category === 'string' && typeof entry.published === 'string'
      && !Number.isNaN(Date.parse(entry.published));
    // "removed" with any value but true is not understood: the build stops rather than guess whether the post is on the site
    const ok = named && ('removed' in entry ? isRemoved(entry) : whole);
    if (!ok) throw new Error(`content/cms/${name} is not a post's facts (slug, title, category and published are needed, and the slug is the file's name; a post taken off the site has its slug and "removed": true)`);
    out.push(entry);
  }
  return out;
}

/** posts.json with the CMS's posts laid over it. Returns a new list; the one given is not changed. */
export function withCms(posts, entries) {
  if (!entries.length) return posts;
  const out = [...posts];
  const at = new Map(out.map((p, i) => [p.slug, i]));
  const fresh = [];
  const gone = new Set();
  for (const entry of entries) {
    if (isRemoved(entry)) {
      gone.add(entry.slug); // taken off the site: left out below, whether posts.json names it or not
      continue;
    }
    const i = at.get(entry.slug);
    if (i === undefined) {
      fresh.push(entry);
      continue;
    }
    const kept = Object.fromEntries(Object.entries(out[i]).filter(([k]) => !CMS_KEYS.has(k) && !(k in entry)));
    out[i] = { ...entry, ...kept };
  }
  fresh.sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || a.slug.localeCompare(b.slug));
  return [...fresh, ...(gone.size ? out.filter((p) => !gone.has(p.slug)) : out)];
}
