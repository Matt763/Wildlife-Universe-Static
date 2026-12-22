// JSON-LD builders: one connected @graph per page (stable @id values). See notes/seo/02-structured-data.md.
import { site, absolute } from './data.mjs';

export const ID = {
  org: `${site.url}/#org`,
  website: `${site.url}/#website`,
  logo: `${site.url}/#logo`,
  team: `${site.url}/team/#team`,
};
export const at = (path, frag) => `${absolute(path)}#${frag}`;
export const graph = (...nodes) => ({ '@context': 'https://schema.org', '@graph': nodes.flat().filter(Boolean) });

export function orgNode({ full = false } = {}) {
  const logoUrl = absolute('/img/icon-512.png');
  const n = {
    '@type': 'Organization', '@id': ID.org, name: site.name, url: `${site.url}/`,
    logo: { '@type': 'ImageObject', '@id': ID.logo, url: logoUrl, contentUrl: logoUrl, width: 512, height: 512 },
  };
  if (!full) return n;
  return {
    ...n,
    description: site.description,
    email: site.email,
    sameAs: site.social.map((s) => s.href),
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: site.email, availableLanguage: 'English' },
    publishingPrinciples: absolute('/legal/eeat/'),
    correctionsPolicy: absolute('/legal/fact-checking/'),
  };
}
export const teamNode = () => ({ '@type': 'Organization', '@id': ID.team, name: site.byline, url: absolute('/team/'), parentOrganization: { '@id': ID.org } });
export const websiteNode = ({ full = false } = {}) => ({
  '@type': 'WebSite', '@id': ID.website, url: `${site.url}/`, name: site.name,
  ...(full && { alternateName: new URL(site.url).hostname.replace(/^www\./, ''), description: site.description }),
  inLanguage: 'en', publisher: { '@id': ID.org },
});
export function webPageNode({ type = 'WebPage', path, name, description, primaryImage, breadcrumb = true, extra = {} }) {
  return {
    '@type': type, '@id': at(path, 'webpage'), url: absolute(path), name, ...(description && { description }), inLanguage: 'en',
    isPartOf: { '@id': ID.website },
    ...(primaryImage && { primaryImageOfPage: { '@id': primaryImage } }),
    ...(breadcrumb && { breadcrumb: { '@id': at(path, 'breadcrumb') } }),
    ...extra,
  };
}
export const breadcrumbNode = (path, trail) => ({
  '@type': 'BreadcrumbList', '@id': at(path, 'breadcrumb'),
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: absolute(t.href) })),
});
export function itemListNode(path, { total, offset = 0, items }) {
  return {
    '@type': 'ItemList', '@id': at(path, 'itemlist'), numberOfItems: total,
    itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: offset + i + 1, url: absolute(p.url), name: p.title })),
  };
}

// "Mike Peel ." -> "Mike Peel"
const tidy = (s) => String(s || '').replace(/\s*\[\d+\]\s*$/, '').replace(/[\s.]+$/, '').trim();
// cc URLs come as http://, with /deed.en or without the trailing slash: use the canonical https form with a slash
const licenseUrl = (u) => {
  if (!u) return '';
  u = u.replace(/^http:\/\//, 'https://');
  if (/^https:\/\/creativecommons\.org\//.test(u)) u = u.replace(/\/deed\.[a-z-]+$/i, '').replace(/\/?$/, '/');
  return u;
};
// url must be absolute. credit = cover(p).credit ({ by, license, licenseUrl, href, source }) or null.
export function imageNode({ id, url, width, height, caption, credit }) {
  const n = { '@type': 'ImageObject', '@id': id, url, contentUrl: url, ...(width && { width, height }), ...(caption && { caption }) };
  const by = tidy(credit?.by), lic = licenseUrl(credit?.licenseUrl);
  if (by || lic) {
    n.creditText = [by, credit.license, credit.source && `via ${credit.source}`].filter(Boolean).join(', ');
    if (lic) { n.license = lic; if (credit.href) n.acquireLicensePage = credit.href; }
  }
  return n;
}
