// One-off importer: turns the old project's SQL backup into plain files under content/.
//   node tools/import-backup.mjs "/path/to/old/project"
// Only published posts and public site settings are read. Users, comments,
// reactions, view logs, drafts and credentials are never decoded.
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTables, parseArray } from '../src/lib/sql.mjs';
import { sanitize, stripTags, escapeHtml } from '../src/lib/sanitize.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OLD = process.argv[2];
if (!OLD) { console.error('usage: node tools/import-backup.mjs <old project folder>'); process.exit(1); }
const MEDIA = join(OLD, 'backup', 'cloud', 'storage', 'media');
const INLINE_OUT = join(ROOT, 'static', 'media', 'inline');
const CONTENT = join(ROOT, 'content');

const tables = readTables(join(OLD, 'backup', 'cloud', 'public-data.sql'), ['posts', 'categories', 'category_labels', 'homepage_videos']);
const labelSlug = (l) => String(l).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

rmSync(join(CONTENT, 'posts'), { recursive: true, force: true });
mkdirSync(join(CONTENT, 'posts'), { recursive: true });
mkdirSync(INLINE_OUT, { recursive: true });

// ---------- categories ----------
const categories = tables.categories
  .sort((a, b) => ['animals', 'plants', 'birds', 'insects', 'posts'].indexOf(a.slug) - ['animals', 'plants', 'birds', 'insects', 'posts'].indexOf(b.slug))
  .map((c) => ({
    slug: c.slug,
    name: c.name,
    labels: parseArray(c.labels).map((name) => ({ name, slug: labelSlug(name) })),
    short: c.short_description || '',
    seoTitle: c.seo_title || '',
    seoDescription: c.seo_description || '',
    keywords: c.seo_keywords || '',
    description: sanitize(c.description || ''),
  }));
const catBySlug = Object.fromEntries(categories.map((c) => [c.slug, c]));

// ---------- inline images ----------
const imageCache = new Map();
const aiFiles = new Set();
const stats = { images: 0, aiImages: 0, missingImages: [], fences: 0, faqCut: 0, bodyH1: 0, warnings: [] };
function inlineImage(src) {
  const m = /\/storage\/v1\/object\/public\/media\/(.+?)(?:\?.*)?$/.exec(src);
  if (!m) return null;
  const rel = decodeURIComponent(m[1]);
  if (imageCache.has(rel)) return imageCache.get(rel);
  const file = join(MEDIA, rel);
  let result = null;
  if (existsSync(file)) {
    const name = basename(rel).replace(/\.[a-z0-9]+$/i, '').replace(/[^a-zA-Z0-9-]/g, '-') + '.webp';
    const out = join(INLINE_OUT, name);
    if (!existsSync(out)) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', "scale='min(1200,iw)':-2:flags=lanczos", '-frames:v', '1', '-c:v', 'libwebp', '-quality', '72', '-compression_level', '6', out]);
      if (r.status !== 0) throw new Error(`ffmpeg failed for ${rel}: ${r.stderr}`);
    }
    const p = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out]);
    const [width, height] = String(p.stdout).trim().split(',').map(Number);
    result = { src: `/media/inline/${name}`, width, height, ai: rel.startsWith('ai/') };
    if (result.ai) aiFiles.add(result.src);
    stats.images++;
    if (result.ai) stats.aiImages++;
  } else stats.missingImages.push(rel);
  imageCache.set(rel, result);
  return result;
}

// ---------- posts ----------
const published = tables.posts.filter((p) => p.status === 'published');
const idToSlug = Object.fromEntries(published.map((p) => [p.id, p.slug]));
const SENTENCE_END = /[.!?"”’)]$/;

function cleanBody(post, faq) {
  let b = post.body || '';
  // some bodies were pasted wrapped in a markdown code fence
  if (/```/.test(b)) { stats.fences++; b = b.replace(/```[a-z]*\s*/g, ''); }
  // the credit line becomes structured data
  let credit = '';
  b = b.replace(/<p class="wu-image-credit"[^>]*>([\s\S]*?)<\/p>/g, (_, inner) => { credit = stripTags(inner); return ''; });
  // the page supplies its own h1
  if (/<h1[\s>]/.test(b)) stats.bodyH1++;
  b = b.replace(/<h1[\s\S]*?<\/h1>/g, '');
  // the structured FAQ replaces the one in the text (several were cut off mid-sentence)
  if (faq.length) {
    const at = b.search(/<h2[^>]*>\s*Frequently Asked Questions\s*<\/h2>/i);
    if (at >= 0) {
      const rest = b.slice(at + 4);
      const next = rest.search(/<h2[\s>]/);
      b = b.slice(0, at) + (next >= 0 ? rest.slice(next) : '');
      stats.faqCut++;
    }
  }
  const alts = [];
  let html = sanitize(b, {
    image(src, alt) {
      const img = inlineImage(src);
      if (!img) return null;
      alts.push(alt);
      return { ...img, alt: alt.replace(/\s+—\s+wildlife photography$/i, '') || post.title };
    },
  });
  // <img><p>Section name</p> is a repeated heading, turn it into a captioned figure
  html = html.replace(/<img ([^>]*?)src="([^"]*)"([^>]*?)alt="([^"]*)"([^>]*)>(?:<p>[^<]{0,90}<\/p>)?/g, (all, a, src, b, alt, c) => {
    const caption = aiFiles.has(src) ? 'AI-generated illustration' : alt;
    return `<figure class="inline-figure"><img ${a}src="${src}"${b}alt="${alt}"${c}><figcaption>${caption}</figcaption></figure>`;
  });
  html = html.replace(/<p>(?:\s|&nbsp;)*<\/p>/g, '').replace(/\n+/g, '\n').replace(/<table/g, '<div class="table-wrap"><table').replace(/<\/table>/g, '</table></div>');
  return { html: html.trim(), credit };
}

const posts = published.map((p) => {
  let faq = [];
  try { faq = JSON.parse(p.faq || '[]').filter((f) => f && f.question && f.answer); } catch { stats.warnings.push(`bad faq json: ${p.slug}`); }
  const { html, credit } = cleanBody(p, faq);
  const category = String(p.category).toLowerCase();
  const cat = catBySlug[category];
  if (!cat) stats.warnings.push(`unknown category ${p.category}: ${p.slug}`);
  const label = p.label ? (cat?.labels.find((l) => l.name.toLowerCase() === p.label.toLowerCase())?.name ?? p.label) : '';
  const firstPara = /<p>([\s\S]*?)<\/p>/.exec(html);
  const excerpt = stripTags(p.excerpt || p.description || (firstPara ? firstPara[1] : '')).slice(0, 260);
  let palette = null;
  try { palette = p.cover_palette ? JSON.parse(p.cover_palette) : null; } catch { /* palette is optional */ }
  writeFileSync(join(CONTENT, 'posts', `${p.slug}.html`), html + '\n');
  if (!SENTENCE_END.test(stripTags(html).slice(-3)) && !/<\/(blockquote|ul|ol|table|div)>$/.test(html) && !faq.length) stats.warnings.push(`body may end mid-sentence: ${p.slug}`);
  return {
    slug: p.slug,
    title: stripTags(p.title),
    category,
    label,
    excerpt,
    description: stripTags(p.meta_description || p.description || excerpt).slice(0, 300),
    metaTitle: stripTags(p.meta_title || ''),
    keywords: stripTags(p.meta_keywords || ''),
    tags: parseArray(p.tags),
    cover: p.cover || '',
    coverCaption: credit.replace(/^Image:\s*/i, ''),
    palette: palette ? [palette.from, palette.via, palette.to].filter(Boolean) : null,
    iucn: p.iucn_status || '',
    scientific: stripTags(p.scientific_name || ''),
    published: (p.publish_date || p.created_at || '').replace(' ', 'T').replace(/\+00$/, 'Z'),
    updated: (p.updated_at || '').replace(' ', 'T').replace(/\+00$/, 'Z'),
    minutes: Number(p.reading_time_minutes) || Math.max(1, Math.round(stripTags(html).split(' ').length / 220)),
    faq: faq.map((f) => ({ q: stripTags(f.question), a: sanitize(`<p>${escapeHtml(stripTags(f.answer))}</p>`).replace(/^<p>|<\/p>$/g, '') })),
    related: parseArray(p.related_post_ids).map((id) => idToSlug[id]).filter(Boolean),
  };
}).sort((a, b) => (b.published > a.published ? 1 : b.published < a.published ? -1 : a.slug.localeCompare(b.slug)));

// ---------- videos ----------
const emoji = /[\p{Extended_Pictographic}‍️]/gu;
const videos = tables.homepage_videos
  .filter((v) => v.active === 't')
  .map((v) => {
    const url = v.source_url;
    const yt = /(?:youtu\.be\/|v=)([\w-]{11})/.exec(url);
    const tt = /tiktok\.com\/@([\w.]+)\/video\/(\d+)/.exec(url);
    return {
      id: v.id,
      provider: v.provider,
      section: v.section,
      title: stripTags(v.title),
      description: stripTags((v.description || '').replace(emoji, '')),
      videoId: yt ? yt[1] : tt ? tt[2] : '',
      handle: tt ? tt[1] : '',
    };
  })
  .filter((v) => v.videoId);

writeFileSync(join(CONTENT, 'categories.json'), JSON.stringify(categories, null, 1) + '\n');
writeFileSync(join(CONTENT, 'posts.json'), JSON.stringify(posts) + '\n');
writeFileSync(join(CONTENT, 'videos.json'), JSON.stringify(videos, null, 1) + '\n');

const perLabel = {};
for (const p of posts) { const k = `${p.category}/${p.label || '-'}`; perLabel[k] = (perLabel[k] || 0) + 1; }
console.log(JSON.stringify({ posts: posts.length, categories: categories.length, videos: videos.length, ...stats, missingImages: stats.missingImages, perLabel }, null, 1));
