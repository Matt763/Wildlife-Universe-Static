// In-article links (owner's request, 2026-12-08): every link inside an article takes the reader to another
// Wildlife Universe article on what is being discussed. Nothing in the article files changes; this runs at build time.
//
// - Mentions of other species and story topics become links to that article (longest name first, first mention only,
//   one link per paragraph, a budget that grows with the article's length, the closest relatives first).
// - Links to outside sites are taken out of the text. "IUCN" links go to the site's own Red List page for that status.
// - The sources list keeps every source name as plain text, without links.
import { posts, redListUrl, hasStatus, labelSlug } from './data.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// words that turn a one-word animal name into a different animal or thing: "leopard seal", "tiger shark", "lion's mane"
const HEADS = new Set(('seal seals shark sharks frog frogs toad toads snake snakes moth moths butterfly butterflies beetle beetles fish fishes lily lilies gecko geckos cat cats mane tortoise salamander ray rays eel eels prawn prawns shrimp crab crabs spider spiders orchid orchids flower flowers lizard lizards bug bugs fly flies bee bees wasp wasps ant ants worm worms slug slugs snail snails heron herons parrot parrots quail mouse mice rat rats squirrel squirrels lemur lemurs monkey monkeys sponge sponges coral corals jellyfish anemone tetra tetras catfish cichlid cichlids barb barbs pleco grass grasses fern ferns cactus cacti moss').split(' '));
const STORY_TAIL = /\s+(protection|comeback|recovery|return|conservation|population recovery|reintroduction programs?|success stor(?:y|ies)|benefits|techniques|destinations)$/i;
// story titles that open with a figure of speech say nothing about the topic: they are matched by these words instead
const POETIC = /^(beneath the surface|through the lens|beyond the northern lights|into the |among giants|where wilderness|wings and wild|silent invaders|the pink horizon|pink horizon|why elephants|protected areas work|wildlife through the lens|african painted dog safari)/i;
const STORY_ALIASES = {
  'silent-invaders-invasive-species-extinction': ['invasive species'],
  'protected-areas-work': ['protected areas'],
  serengeti: ['Serengeti National Park', 'Serengeti'],
  'arctic-wilderness': ['Arctic wilderness'],
  'raja-ampat-marine-wildlife': ['Raja Ampat'],
  'wings-and-wild-places-bird-photography': ['bird photography'],
  'east-africa-flamingo-lakes': ['flamingo lakes', 'Lake Natron', 'Lake Bogoria'],
  'wildlife-photography-safari': ['wildlife photography'],
  'costa-rica-sustainable-eco-lodge-retreats': ['eco-lodges', 'eco-lodge'],
};
// section pages: the first mention of a group links to its page (at most two per article, after the articles themselves)
const SECTIONS = [
  ['amphibians', '/animals/amphibians/'], ['reptiles', '/animals/reptiles/'], ['waterfowl', '/birds/waterfowl/'], ['songbirds', '/birds/song/'],
  ['sponges', '/invertebrates/porifera/'], ['cnidarians', '/invertebrates/cnidaria/'], ['shrubs', '/plants/shrubs/'], ['herbs', '/plants/herbs/'],
  ['IUCN Red List', '/redlist/'], ['Red List', '/redlist/'],
];

let INDEX = null;
function buildIndex() {
  const byPhrase = new Map(); // lower-case phrase -> { phrase, post, single, rank }
  const add = (phrase, post, rank) => {
    phrase = phrase.replace(/\s+/g, ' ').trim();
    if (phrase.length < 4) return;
    const key = phrase.toLowerCase();
    const prev = byPhrase.get(key);
    // one phrase, one article: a profile beats a story, the plain slug beats "-2", "-3" copies
    const score = rank * 10 + (/-\d+$/.test(post.slug) ? 0 : 1);
    if (!prev || score > prev.score) byPhrase.set(key, { phrase, post, single: !/\s/.test(phrase), score, sci: rank === 1 });
  };
  const profileSci = new Set(posts.filter((p) => p.category !== 'posts' && p.scientific).map((p) => p.scientific.toLowerCase()));
  for (const p of posts) {
    if (p.category !== 'posts') {
      add(p.title, p, 3);
      if (p.scientific && /^[A-Z][a-z]+ [a-z]+$/.test(p.scientific.trim())) add(p.scientific.trim(), p, 1);
    } else {
      for (const a of STORY_ALIASES[p.slug] || []) add(a, p, 2);
      if (POETIC.test(p.title)) continue;
      const head = p.title.split(':')[0].replace(/^the\s+/i, '').trim();
      if (head.split(' ').length >= 2) add(head, p, 2);
      const topic = head.replace(STORY_TAIL, '').trim();
      // a species story is the target for its species only when the site has no profile of it
      if (topic !== head && topic.split(' ').length >= 2 && !(p.scientific && profileSci.has(p.scientific.toLowerCase()))) add(topic, p, 2);
    }
  }
  for (const [phrase, url] of SECTIONS) {
    const cat = url.split('/')[1];
    byPhrase.set(phrase.toLowerCase(), { phrase, post: { slug: `section:${url}`, url, category: cat, label: '' }, single: false, score: 0, section: true });
  }
  const entries = [...byPhrase.values()].sort((a, b) => b.phrase.length - a.phrase.length);
  const multi = entries.filter((e) => !e.single);
  const single = entries.filter((e) => e.single);
  const alt = (list, flags) => list.length ? new RegExp(`(?<![\\w-])(${list.map((e) => esc(e.phrase)).join('|')})(?:s|es)?(?![\\w-])`, flags) : null;
  INDEX = {
    byKey: byPhrase,
    multiRe: alt(multi, 'gi'),
    // one-word names only after "the", "a" or "an", so the word is the animal or plant itself and not a colour or a shape
    singleRe: single.length ? new RegExp(`(?<=\\b(?:the|The|a|A|an|An) )(${single.map((e) => esc(e.phrase)).join('|')})(?:s|es)?(?![\\w-])`, 'gi') : null,
  };
  return INDEX;
}

const SKIP_TAGS = new Set(['a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'figure', 'figcaption', 'script', 'style', 'code', 'strong', 'button']);
const BLOCKS = new Set(['p', 'li']);

export function linkArticle(body, p) {
  const { byKey, multiRe, singleRe } = INDEX || buildIndex();

  // 1. outside links in the text: IUCN goes to the site's Red List page, everything else keeps its words and loses the link
  const srcAt = body.search(/<h2[^>]*>[^<]*(Sources|References)\b/i);
  let main = srcAt === -1 ? body : body.slice(0, srcAt);
  let tail = srcAt === -1 ? '' : body.slice(srcAt);
  const red = hasStatus(p) ? redListUrl(p.iucn) : '/redlist/';
  main = main.replace(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (m, href, text) => (/iucnredlist\.org/.test(href) ? `<a href="${red}">${text}</a>` : text));
  tail = tail.replace(/<a\b[^>]*href="https?:\/\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g, '$1');

  // 2. find mentions of other articles, in paragraph and list text only, outside headings, tables, quotes and the classification list
  // a story may link to the profile of its own species (and the other way round): that is the most useful link it can have
  const self = new Set([p.slug]);
  const parts = main.split(/(<[^>]+>)/);
  const stack = [];
  let block = -1, blockOpen = 0, inQuote = 0, inClass = false;
  const cands = []; // { part, start, end, text, post, block }
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i];
    if (t.startsWith('<')) {
      const m = /^<(\/?)([a-z0-9]+)([^>]*)>/i.exec(t);
      if (!m) continue;
      const [, close, name0, attrs] = m; const name = name0.toLowerCase();
      if (name === 'h2' && !close) inClass = false;
      if (close) {
        const k = stack.lastIndexOf(name); if (k !== -1) stack.length = k;
        if (name === 'blockquote' && inQuote) inQuote--;
        if (BLOCKS.has(name)) blockOpen = Math.max(0, blockOpen - 1);
      } else if (!/\/$/.test(attrs) && !['br', 'img', 'hr', 'source', 'input', 'wbr'].includes(name)) {
        stack.push(name);
        if (name === 'blockquote' && /wu-inspiration/.test(attrs)) inQuote++;
        if (BLOCKS.has(name)) { if (!blockOpen) block++; blockOpen++; }
      }
      continue;
    }
    if (/Scientific Classification/i.test(t) && stack.includes('h2')) inClass = true;
    if (!blockOpen || inQuote || inClass || stack.some((s) => SKIP_TAGS.has(s)) || !t.trim()) continue;
    for (const re of [multiRe, singleRe]) {
      if (!re) continue;
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(t))) {
        const e = byKey.get(m[1].toLowerCase());
        if (!e || self.has(e.post.slug)) continue;
        if (e.single) {
          const after = t.slice(m.index + m[0].length).match(/^(?:'s|’s)?\s+([a-z]+)/);
          if (after && HEADS.has(after[1])) continue;
        }
        cands.push({ part: i, start: m.index, end: m.index + m[0].length, text: m[0], post: e.post, block, sci: e.sci, section: !!e.section });
      }
    }
  }

  // 3. pick: first mention of each article, one link per paragraph, nearest relatives first, within a budget
  const words = main.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const budget = Math.max(3, Math.min(14, Math.round(words / 450)));
  const firsts = new Map();
  for (const c of cands) if (!firsts.has(c.post.slug) || (firsts.get(c.post.slug).sci && !c.sci)) firsts.set(c.post.slug, c);
  const rank = (c) => c.section ? 9 : (c.post.label && c.post.label === p.label && c.post.category === p.category ? 0 : c.post.category === p.category ? 1 : c.post.category !== 'posts' ? 2 : 3) + (c.sci ? 0.5 : 0);
  const order = [...firsts.values()].sort((a, b) => rank(a) - rank(b) || a.part - b.part || a.start - b.start);
  const usedBlocks = new Set(); const chosen = [];
  for (const c of order) {
    if (chosen.length >= budget) break;
    if (usedBlocks.has(c.block)) continue;
    if (c.section && chosen.filter((x) => x.section).length >= 2) continue;
    // a section in another category means something else there ("herbs" a gelada eats are not garden herbs)
    if (c.section && c.post.url !== '/redlist/' && c.post.category !== p.category) continue;
    // a section page is only worth a link when it is not the reader's own section
    if (c.section && p.label && c.post.url === `/${p.category}/${labelSlug(p.label)}/`) continue;
    // never two links that overlap in the same text
    if (chosen.some((x) => x.part === c.part && x.start < c.end && c.start < x.end)) continue;
    usedBlocks.add(c.block); chosen.push(c);
  }
  chosen.sort((a, b) => b.part - a.part || b.start - a.start);
  for (const c of chosen) {
    const t = parts[c.part];
    parts[c.part] = `${t.slice(0, c.start)}<a href="${c.post.url}">${c.text}</a>${t.slice(c.end)}`;
  }
  return { body: parts.join('') + tail, links: chosen.length };
}
