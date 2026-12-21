// Commons "Artist" values arrive as wiki markup ("User:Mas3cf", "Walter Siegmund (talk)", "Forest &amp; Kim Starr", a bare URL,
// a signature timestamp, "No machine-readable author provided. X assumed (based on copyright claims)."). This turns them into the
// plain name a credit line should show. Composite strings no rule can untangle are listed in content/artist-fixes.json.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});

export function cleanArtist(raw) {
  let a = decode(String(raw ?? '').replace(/<\/?(?:br|p|div|li|tr|td)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  if (!a) return '';
  const flickr = /flickr\.com\/photos\/([^/\s]+)/i.exec(a)?.[1];
  const host = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec(a)?.[1];
  // "--IKAl 15:22, 23 July 2007 (UTC)": a signature, the name is the word after the dashes
  a = a.replace(/^-{1,2}\s*(\S+)\s+\d{1,2}:\d{2},.*$/, '$1');
  a = a.replace(/^No machine-readable author provided\.\s*/i, '').replace(/\s*assumed \(based on copyright claims\)\.?$/i, '');
  a = a.replace(/^\(c\)\s*/i, '').replace(/,?\s*some rights reserved(?:\s*\([^)]*\))?\s*$/i, '');
  a = a.replace(/^(?:photo(?:graph)?|image|picture) by\s+/i, '').replace(/^taken by\s+/i, '').replace(/^self,\s*/i, '');
  a = a.replace(/\b(?:[a-z]{2}:)?user:\s*/gi, '');
  a = a.replace(/\(\s*talk(?:\s*[·|,]\s*contribs)?\s*\)/gi, '');
  a = a.replace(/\s*-{0,2}\s*\S*\s*\d{1,2}:\d{2},\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}\s*\(UTC\)/g, '');
  a = a.replace(/\(\s*(?:https?:\/\/|www\.)[^)\s]+\s*\)/gi, ' ').replace(/(?:https?:\/\/|www\.)\S+/gi, ' ');
  a = a.replace(/\s+\S+\s*\[at\]\s*\S+.*$/i, '');
  a = a.replace(/\s*\([^)]*$/, '');
  a = a.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s+([,;:])/g, '$1');
  a = a.replace(/^[\s.,;:–—-]+|[\s,;:–—-]+$/g, '');
  // one pair of quotes round the whole name is wrapping, not part of it; a pair inside a name stays
  const wrapped = /^[“"](.*)[”"]$/.exec(a);
  if (wrapped && !/[“”"]/.test(wrapped[1])) a = wrapped[1];
  return a || flickr || host || '';
}
