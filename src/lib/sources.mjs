// Sources section of an article: database names become links to that database's search for the species, and the
// URLs written in the article's fact-check log (content/sources.json, from tools/build-sources.mjs) are listed under it.
import { esc } from './html.mjs';

const q = encodeURIComponent;
// [what the list item starts with, search address for a species]
const DBS = [
  [/^IUCN/i, (n) => `https://www.iucnredlist.org/search?query=${q(n)}&searchType=species`],
  [/^Wikipedia/i, (n) => `https://en.wikipedia.org/wiki/Special:Search?search=${q(n)}`],
  [/^GBIF/i, (n) => `https://www.gbif.org/species/search?q=${q(n)}`],
  [/^Encyclopedia of Life/i, (n) => `https://eol.org/search?q=${q(n)}`],
  [/^iNaturalist/i, (n) => `https://www.inaturalist.org/taxa/search?q=${q(n)}`],
  [/^ITIS/i, (n) => `https://www.itis.gov/servlet/SingleRpt/SingleRpt?search_topic=all&search_value=${q(n)}&search_kingdom=every&search_span=containing&categories=All&source=html&search_credibility=TWG`],
  [/^Kew/i, (n) => `https://powo.science.kew.org/results?q=${q(n)}`],
  [/^World Register of Marine Species/i, (n) => `https://www.marinespecies.org/aphia.php?p=taxlist&tName=${q(n)}`],
];
const EXT = 'target="_blank" rel="noopener noreferrer"';

export function enhanceSources(body, p, log) {
  const m = /(<h2[^>]*>\s*(?:Sources|References)[^<]*<\/h2>)([\s\S]*)$/i.exec(body);
  if (!m) return body;
  const name = (p.scientific || p.title || '').trim();
  let rest = m[2];
  // "checked" only where the fact-check log says so; every other article says what it is: a list of sources
  if (!(log && log.checked)) rest = rest.replace('We checked the facts in this article against these public sources:', 'Sources and references for this article:');
  rest = rest.replace(/<li>([\s\S]*?)<\/li>/g, (all, inner) => {
    if (/<a\s/i.test(inner)) return all;
    const text = inner.replace(/<[^>]+>/g, '').trim();
    const db = DBS.find(([re]) => re.test(text));
    if (!db || !name) return all;
    // a Wikipedia entry names its own page ("Wikipedia: Meerkat"); the others are searched by the scientific name
    const term = /^Wikipedia/i.test(text) ? (text.split(/:\s*/)[1] || p.title).replace(/\s*\(.*$/, '').trim() : name;
    return `<li><a href="${esc(db[1](term))}" ${EXT}>${inner}</a></li>`;
  });
  if (log && log.links && log.links.length) {
    rest = rest.replace(/<\/ul>\s*$/i, (e) => e) + `\n<p>Specific sources used when the facts were checked:</p>\n<ul>\n${log.links.map((l) => `<li><a href="${esc(l.url)}" ${EXT}>${esc(l.label)}</a></li>`).join('\n')}\n</ul>\n`;
  }
  return body.slice(0, m.index) + m[1] + rest;
}
