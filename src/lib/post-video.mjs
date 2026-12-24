// A video of the site's own inside an article (content/posts/<slug>.html).
//
// The one shape an article may hold, exactly (the admin app's editor and the server's allow-list write the same):
//
//   <figure class="wu-video"><video src="/media/FOLDER/NAME.mp4" poster="/media/FOLDER/NAME.webp" controls playsinline preload="none">
//   <track kind="captions" src="/media/FOLDER/NAME.vtt" srclang="en" label="English" default>
//   </video><figcaption>Plain text, no tags.</figcaption></figure>
//
//   - src        required: a .mp4 or .webm file under /media/ (static/media/), lower-case letters, digits, "-", "_" and "/" only
//   - poster     optional: a .webp, .jpg, .jpeg, .png or .avif file under /media/
//   - controls, playsinline, preload="none" or "metadata": optional, and they change nothing (the page always prints its own)
//   - <track>    optional, up to four: kind "captions" or "subtitles", a .vtt file under /media/, srclang, label, and "default" on one at most
//   - <figcaption> optional: text only (it also names the video for a screen reader)
// No other attribute, no other element inside, no address outside /media/. A file that is not in static/media/ is refused too.
//
// Anything else that tries to be media in an article (another <video>, an <audio>, a loose <source> or <track>, a wu-video figure
// that is not this shape) is taken out and reported, so a slip of the editor never becomes an autoplaying or off-site player.
// An article without any of this comes back untouched, byte for byte.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './data.mjs';

const MEDIA = '\\/media\\/[a-z0-9][a-z0-9_-]*(?:\\/[a-z0-9][a-z0-9_-]*){0,5}';
const VIDEO_SRC = new RegExp(`^${MEDIA}\\.(mp4|webm)$`);
const POSTER_SRC = new RegExp(`^${MEDIA}\\.(?:webp|jpe?g|png|avif)$`);
const TRACK_SRC = new RegExp(`^${MEDIA}\\.vtt$`);
const MAX_TRACKS = 4;
const onDisk = (p) => existsSync(join(ROOT, 'static', ...p.split('/').filter(Boolean)));

// attributes of one tag as [name, value|true] pairs, or null when the text is not a plain attribute list or repeats a name
function attrsOf(text) {
  const out = new Map();
  const re = /\s+([a-z]+)(?:="([^"<>]*)")?/gy;
  let m, at = 0;
  re.lastIndex = 0;
  while ((m = re.exec(text))) {
    if (out.has(m[1])) return null;
    out.set(m[1], m[2] === undefined ? true : m[2]);
    at = re.lastIndex;
  }
  return text.slice(at).trim() === '' ? out : null;
}
const only = (map, names) => [...map.keys()].every((k) => names.includes(k));

// One figure, checked. Returns the HTML the page prints, or '' when it is not the allowed shape.
function figure(videoAttrs, inner, caption, exists) {
  const a = attrsOf(videoAttrs);
  if (!a || !only(a, ['src', 'poster', 'controls', 'playsinline', 'preload'])) return '';
  const src = a.get('src');
  if (typeof src !== 'string' || !VIDEO_SRC.test(src) || !exists(src)) return '';
  for (const k of ['controls', 'playsinline']) if (a.has(k) && a.get(k) !== true && a.get(k) !== '') return '';
  if (a.has('preload') && a.get('preload') !== 'none' && a.get('preload') !== 'metadata') return '';
  const poster = a.get('poster');
  if (a.has('poster') && (typeof poster !== 'string' || !POSTER_SRC.test(poster) || !exists(poster))) return '';
  // inside: caption tracks and white space, nothing else
  const tracks = [];
  let rest = inner, defaults = 0;
  for (const m of inner.matchAll(/<track((?:\s+[a-z]+(?:="[^"<>]*")?)*)\s*>/g)) {
    const t = attrsOf(m[1]);
    if (!t || !only(t, ['kind', 'src', 'srclang', 'label', 'default'])) return '';
    if (t.get('kind') !== 'captions' && t.get('kind') !== 'subtitles') return '';
    if (typeof t.get('src') !== 'string' || !TRACK_SRC.test(t.get('src')) || !exists(t.get('src'))) return '';
    if (typeof t.get('srclang') !== 'string' || !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(t.get('srclang'))) return '';
    if (typeof t.get('label') !== 'string' || !/^[^"<>&]{1,40}$/.test(t.get('label'))) return '';
    if (t.has('default')) { if (t.get('default') !== true && t.get('default') !== '') return ''; defaults++; }
    tracks.push(`<track kind="${t.get('kind')}" src="${t.get('src')}" srclang="${t.get('srclang')}" label="${t.get('label')}"${t.has('default') ? ' default' : ''}>`);
    rest = rest.replace(m[0], '');
  }
  if (rest.trim() !== '' || tracks.length > MAX_TRACKS || defaults > 1) return '';
  const text = (caption || '').trim();
  if (/[<>"]/.test(text) || text.length > 300) return '';
  const type = src.endsWith('.webm') ? 'video/webm' : 'video/mp4';
  return `<figure class="wu-video"><div class="wu-video__frame"><video controls playsinline preload="none"${poster ? ` poster="${poster}"` : ''}${text ? ` aria-label="${text}"` : ''}><source src="${src}" type="${type}">${tracks.join('')}Your browser cannot play this video. <a href="${src}">Download the video</a>.</video></div>${text ? `<figcaption>${text}</figcaption>` : ''}</figure>`;
}

const FIGURE = /<figure class="wu-video">\s*<video((?:\s+[a-z]+(?:="[^"<>]*")?)*)\s*>([\s\S]*?)<\/video>\s*(?:<figcaption>([^<>]*)<\/figcaption>\s*)?<\/figure>/g;
const ANY_MEDIA = /<(?:video|audio|source|track)\b|wu-video/i;

// html: an article's body. Returns { html, count, dropped }: the body with every allowed video in the form the page prints,
// how many there are, and how many pieces of other media markup were taken out.
export function postVideos(html, { exists = onDisk } = {}) {
  if (!ANY_MEDIA.test(html)) return { html, count: 0, dropped: 0 };
  const kept = [];
  let dropped = 0;
  let out = html.replace(FIGURE, (all, attrs, inner, caption) => {
    const f = figure(attrs, inner, caption, exists);
    if (!f) return all; // left for the sweep below
    kept.push(f);
    return `\u0000V${kept.length - 1}\u0000`;
  });
  const sweep = (re) => { out = out.replace(re, () => { dropped++; return ''; }); };
  sweep(/<figure\b[^>]*\bwu-video\b[^>]*>[\s\S]*?<\/figure>/gi);
  sweep(/<(video|audio)\b[^>]*>[\s\S]*?<\/\1\s*>/gi);
  sweep(/<\/?(?:video|audio|source|track)\b[^>]*>/gi);
  out = out.replace(/\u0000V(\d+)\u0000/g, (all, i) => kept[Number(i)]);
  return { html: out, count: kept.length, dropped };
}
