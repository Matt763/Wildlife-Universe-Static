// Reads `COPY public.<table> (cols) FROM stdin;` blocks out of a pg_dump file.
import { readFileSync } from 'node:fs';

const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v' };
const unescape = (v) => (v === '\\N' ? null : v.replace(/\\(.)/g, (_, c) => ESCAPES[c] ?? c));

// Only the tables named in `wanted` are decoded, everything else is skipped.
export function readTables(file, wanted) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const tables = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^COPY public\.(\w+) \(([^)]*)\) FROM stdin;$/.exec(lines[i]);
    if (!m || !wanted.includes(m[1])) continue;
    const cols = m[2].split(',').map((c) => c.trim().replace(/"/g, ''));
    const rows = [];
    for (i++; i < lines.length && lines[i] !== '\\.'; i++) {
      const cells = lines[i].split('\t').map(unescape);
      rows.push(Object.fromEntries(cols.map((c, k) => [c, cells[k]])));
    }
    tables[m[1]] = rows;
  }
  return tables;
}

// Postgres text arrays: {a,b,"c d"}
export function parseArray(v) {
  if (!v || v === '{}') return [];
  const body = v.replace(/^\{|\}$/g, '');
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|([^,]+)/g;
  let m;
  while ((m = re.exec(body))) out.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2]);
  return out;
}
