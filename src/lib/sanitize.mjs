// Small allow-list HTML sanitiser for article bodies. No dependencies.
// Anything not listed is dropped; unknown tags keep their text.

const VOID = new Set(['br', 'hr', 'img', 'col']);
const ALLOWED = new Set([
  'p', 'em', 'i', 'strong', 'b', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'blockquote', 'cite',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'caption', 'sup', 'sub',
  'br', 'hr', 'img', 'figure', 'figcaption', 'small', 'mark', 'abbr', 'span', 'dl', 'dt', 'dd',
]);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'form', 'svg', 'template', 'textarea', 'select', 'button', 'head', 'title']);
const BLOCK = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'table', 'blockquote', 'figure', 'hr', 'dl']);
const CLASSES = {
  blockquote: new Set(['wu-funfact', 'wu-inspiration', 'wu-story']),
  table: new Set(['wu-comparison', 'wu-table']),
};
const ATTRS = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'width', 'height'],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  abbr: ['title'],
  col: ['span'],
};

export const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const unescapeHtml = (s) =>
  String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const stripTags = (html) => unescapeHtml(String(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function parseAttrs(src) {
  const attrs = {};
  const re = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(src))) attrs[m[1].toLowerCase()] = unescapeHtml(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

const safeUrl = (u) => {
  const v = String(u).trim();
  return /^(https?:\/\/|mailto:)/i.test(v) ? v : null;
};

// opts.image(src, alt) -> { src, width, height, alt } | null
export function sanitize(html, opts = {}) {
  const out = [];
  const stack = [];
  const tokens = String(html).match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+|</g) || [];
  let skipUntil = null;

  const closeTo = (name) => {
    const at = stack.lastIndexOf(name);
    if (at < 0) return false;
    while (stack.length > at) out.push(`</${stack.pop()}>`);
    return true;
  };

  for (const tok of tokens) {
    if (tok.startsWith('<!--')) continue;
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>$/.exec(tok);
    if (!m) {
      if (skipUntil) continue;
      out.push(tok === '<' ? '&lt;' : tok.replace(/&(?!(#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);)/g, '&amp;'));
      continue;
    }
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    if (skipUntil) {
      if (closing && name === skipUntil) skipUntil = null;
      continue;
    }
    if (DROP_WITH_CONTENT.has(name)) {
      if (!closing && !/\/\s*$/.test(m[3])) skipUntil = name;
      continue;
    }
    if (!ALLOWED.has(name)) continue;

    if (closing) {
      if (!VOID.has(name)) closeTo(name);
      continue;
    }
    if (BLOCK.has(name) && stack[stack.length - 1] === 'p') out.push(`</${stack.pop()}>`);
    const attrs = parseAttrs(m[3]);
    let html = `<${name}`;

    if (name === 'img') {
      const img = opts.image ? opts.image(attrs.src || '', attrs.alt || '') : null;
      if (!img) continue;
      out.push(`<img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.alt)}" width="${img.width}" height="${img.height}" loading="lazy" decoding="async">`);
      continue;
    }
    if (name === 'a') {
      const href = safeUrl(attrs.href || '');
      if (!href) { stack.push('span'); out.push('<span>'); continue; }
      html += ` href="${escapeHtml(href)}"`;
      if (/^https?:/i.test(href)) html += ' rel="noopener" target="_blank"';
      if (attrs.title) html += ` title="${escapeHtml(attrs.title)}"`;
      html += '>';
      stack.push('a');
      out.push(html);
      continue;
    }
    for (const key of ATTRS[name] || []) if (attrs[key] != null && /^[\w .-]*$/.test(attrs[key])) html += ` ${key}="${escapeHtml(attrs[key])}"`;
    if (attrs.class && CLASSES[name]) {
      const kept = attrs.class.split(/\s+/).filter((c) => CLASSES[name].has(c));
      if (kept.length) html += ` class="${kept.join(' ')}"`;
    }
    html += '>';
    out.push(html);
    if (!VOID.has(name)) stack.push(name);
  }
  while (stack.length) out.push(`</${stack.pop()}>`);
  return out.join('');
}
