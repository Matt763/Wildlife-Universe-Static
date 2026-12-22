import { html, raw, esc } from '../lib/html.mjs';
import { site, absolute, posts, categories, photoCredits, booksData, images, hasStatus } from '../lib/data.mjs';
import { hero, icon, crumbs, photoCreditLine, newsletterForm } from './components.mjs';
import { page } from './layout.mjs';
import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, itemListNode } from '../lib/jsonld.mjs';

const UPDATED = '22 December 2026';
const mail = (subject = '') => `mailto:${site.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
const contactBox = html`<div class="callout"><b>Questions?</b>Email <a href="${mail()}">${site.email}</a>. We reply within two business days.</div>`;

const HEROES = {
  about: { image: 'lions', alt: 'Two male lions resting on a rock in the Serengeti', layout: 'poster', focus: 0.415 },
  team: { image: 'starling', alt: 'A superb starling perched on a branch', layout: 'caption', focus: 0.12 },
  contact: { image: 'lioness', alt: 'A lioness resting her chin on a rock and looking at the camera', layout: 'caption', focus: 0.35 },
  advertise: { image: 'balloon', alt: 'A hot-air balloon over the savanna', layout: 'caption', focus: 0.5 },
  legal: { image: 'snake', alt: 'Close-up of a snake\'s head against a soft green background', layout: 'caption', focus: 0.4 },
  credits: { image: 'branch', alt: 'A branch of white blossom against a blue sky', layout: 'caption', focus: 0.45 },
  sitemap: { image: 'warthog', alt: 'A warthog with her piglets grazing on short grass', layout: 'caption', focus: 0.4 },
  error: { image: 'elephants', alt: 'Elephants walking through golden grass', layout: 'caption', focus: 0.43 },
};

function staticPage({ path, kind, title, kicker, text, body, description, heroTitle, noindex = false, showUpdated = false }) {
  const h = HEROES[kind];
  const slide = { id: kind, ...h, kicker, title: heroTitle || title, text, credit: photoCreditLine(h.image) };
  const main = html`<div class="crumbs-page">${crumbs([{ name: 'Home', href: '/' }, { name: title, href: path }])}</div>
    <div class="page wrap"><div class="prose">${showUpdated ? html`<p class="updated">Last updated ${UPDATED}</p>` : ''}${body}</div></div>`;
  const type = path === '/about/' ? 'AboutPage' : path === '/contact/' ? 'ContactPage' : path === '/team/' ? 'ProfilePage' : 'WebPage';
  const fullOrg = path === '/about/' || path === '/contact/';
  const isLegal = kind === 'legal';
  const extra = { ...(fullOrg && { about: { '@id': ID.org } }), ...(path === '/team/' && { mainEntity: { '@id': ID.team } }), ...(isLegal && { dateModified: new Date(UPDATED + ' UTC').toISOString().slice(0, 10) }) };
  const jsonld = noindex ? [] : [graph(
    orgNode({ full: fullOrg }), ...(path === '/team/' ? [teamNode()] : []), websiteNode(),
    webPageNode({ type, path, name: title, description, extra }),
    breadcrumbNode(path, [{ name: 'Home', href: '/' }, { name: title, href: path }]),
  )];
  return { path, html: page({ title, description, path, hero: hero({ slides: [slide], variant: 'page', compact: true }), main, preloadHero: h.image, noindex, jsonld }) };
}

const legal = (path, title, text, body) => staticPage({ path, kind: 'legal', title, heroTitle: title, kicker: 'Legal', text, description: text, body, showUpdated: true });

export function staticPages() {
  const count = posts.length;
  const out = [];

  out.push(staticPage({
    path: '/about/', kind: 'about', title: 'About', heroTitle: 'About', kicker: 'Who we are',
    text: 'An independent publication about animals, plants, birds, insects and invertebrates.',
    description: 'Wildlife Universe publishes species profiles, conservation stories and travel guides on animals, plants, birds, insects and invertebrates.',
    body: html`
      <h2>Who we are</h2>
      <p>${site.name} is an independent publication about animals, plants, birds, insects and invertebrates. Each profile covers what a species looks like, where it lives, how it behaves and how it is doing in the wild, with its IUCN Red List status where one exists.</p>
      <h2>What is on the site</h2>
      <div class="panel-grid">
        <div class="panel"><h3>${count} articles</h3><p>Species profiles in Animals, Plants, Birds, Insects and Invertebrates, plus stories in Posts.</p></div>
        <div class="panel"><h3>Red List status</h3><p>${posts.filter((p) => hasStatus(p) && p.iucn !== 'NE').length} profiles show a conservation status. <a href="/redlist/">See them all.</a></p></div>
        <div class="panel"><h3>Travel and conservation</h3><p>Where to see wildlife responsibly, and the recovery stories behind some species.</p></div>
      </div>
      <p>The categories are ${categories.map((c, i) => html`${i ? (i === categories.length - 1 ? ' and ' : ', ') : ''}<a href="${c.url}">${c.name}</a>`)}.</p>
      <h2>How articles are made</h2>
      <p>The ${site.byline} writes the articles. Species details are checked against public references such as the IUCN Red List, GBIF and Wikipedia, which are listed at the end of each profile. The <a href="/legal/eeat/">editorial policy</a> and <a href="/legal/fact-checking/">fact-checking policy</a> describe the process and how to report a mistake.</p>
      <p>Cover photos come from Wikimedia Commons, Flickr and iNaturalist. Every photographer and licence is listed on the <a href="/credits/">credits page</a>. Some illustrations inside articles were generated with AI and are labelled as such.</p>
      <h2>Independence</h2>
      <p>Advertising does not decide what we cover. Sponsored content is labelled as sponsored. See the <a href="/advertise/">advertising page</a> for the ground rules.</p>
      ${contactBox}`,
  }));

  out.push(staticPage({
    path: '/team/', kind: 'team', title: 'Editorial team', heroTitle: 'The team', kicker: 'Who writes the articles',
    text: 'Articles are published under one editorial byline.',
    description: 'How bylines work on Wildlife Universe and how to pitch a story.',
    body: html`
      <h2>One byline</h2>
      <p>Articles on ${site.name} are published under the byline “${site.byline}”. Individual authors are not named on the page. If you want to know who checked a claim, or you think one is wrong, write to <a href="${mail()}">${site.email}</a>.</p>
      <h2>Pitch a story</h2>
      <p>Field reporters, photographers and scientists with a story idea can send a one-paragraph pitch through the <a href="/contact/">contact page</a>. Give the angle, the species and the place.</p>
      <p>Our <a href="/legal/eeat/">editorial policy</a> explains how stories are chosen, written and corrected.</p>`,
  }));

  out.push(staticPage({
    path: '/contact/', kind: 'contact', title: 'Contact', heroTitle: 'Contact', kicker: 'Get in touch',
    text: 'One inbox, read by people. We reply within two business days.',
    description: 'How to contact the Wildlife Universe team.',
    body: html`
      <h2>Email us</h2>
      <p>Pick the topic closest to why you are writing and put it in the subject line. It helps us route your message.</p>
      <p><a class="btn btn--solid" href="${mail()}" style="text-decoration:none;color:#fff">${icon('mail')} ${site.email}</a></p>
      <h2>Corrections</h2>
      <p>Spotted something wrong? Send the article URL and the specific claim. Each request is reviewed under the <a href="/legal/fact-checking/">fact-checking policy</a>.</p>
      <h2>Story pitches</h2>
      <p>Field reporters, photographers and scientists: send a one-paragraph pitch with the angle, the species and the place.</p>
      <h2>Photos and video</h2>
      <p>We are interested in ethically sourced wildlife photography and video that fits one of our sections. Tell us where, when and which species. Photos already on the site keep their own licences, listed on the <a href="/credits/">credits page</a>.</p>
      <h2>Partnerships, advertising and press</h2>
      <p>Start with a short email. For sponsorships, read the <a href="/advertise/">advertising page</a> first.</p>
      <p>You can also find us on ${site.social.map((s, i) => html`${i ? (i === site.social.length - 1 ? ' and ' : ', ') : ''}<a href="${s.href}" rel="noopener" target="_blank">${s.name}</a>`)}.</p>`,
  }));

  out.push(staticPage({
    path: '/advertise/', kind: 'advertise', title: 'Advertise', heroTitle: 'Advertise', kicker: 'Sponsorship and partnership',
    text: 'Sponsored series, conservation partnerships and direct placements.',
    description: 'Sponsorship and partnership options on Wildlife Universe.',
    body: html`
      <p>If your brand or organisation fits with wildlife and conservation writing, email us a short note about what you have in mind.</p>
      <h2>Formats</h2>
      <div class="panel-grid">
        <div class="panel"><h3>Sponsored series</h3><p>A multi-part series on a topic close to your mission, written and edited by our team and labelled Sponsored.</p></div>
        <div class="panel"><h3>Conservation partnerships</h3><p>Joint reporting projects with NGOs, foundations and protected-area authorities. We keep editorial control.</p></div>
        <div class="panel"><h3>Direct placements</h3><p>Display placements sold directly to vetted partners. No ad networks, no behavioural retargeting.</p></div>
      </div>
      <h2>Ground rules</h2>
      <ul>
        <li>Sponsors never review or approve editorial copy.</li>
        <li>Sponsored content is labelled as sponsored, in plain view and not in a small “in partnership with” line at the bottom.</li>
        <li>We can decline a placement that conflicts with our conservation coverage.</li>
        <li>The site runs no tracking pixels and no third-party ad cookies. Its only measurement is the privacy-friendly visitor count described in the privacy policy.</li>
      </ul>
      <p>These rules sit alongside our <a href="/legal/eeat/">editorial policy</a>.</p>
      <p><a class="btn btn--solid" href="${mail('Advertising enquiry')}" style="text-decoration:none;color:#fff">${icon('mail')} Email about a sponsorship</a></p>`,
  }));

  out.push(legal('/legal/privacy/', 'Privacy policy', 'What this site collects, why, and the choices you have.', html`
    <h2>1. Overview</h2>
    <p>${site.name} (“we”, “us”) operates ${site.url.replace('https://', '')}. This policy explains what information is processed when you visit. The site has no accounts. Its only forms are the reactions and comments under articles and the optional email newsletter, so we collect very little.</p>
    <h2>2. What we collect</h2>
    <ul>
      <li>Information you send us. If you email us, we receive your email address and your message, and we use them only to reply.</li>
      <li>Standard server logs. The site is hosted on Cloudflare. Cloudflare may process your IP address, browser type and the pages you request for security and delivery. See Cloudflare's privacy policy for details.</li>
      <li>Preferences on your device. If you pick a light or dark theme, the choice is stored in your browser's local storage. It never leaves your device.</li>
      <li>Offline copies on your device. Your browser keeps copies of the site's files and the pages you open, so repeat visits are faster and pages you have read still open without a connection. These copies stay on your device and are not sent to us.</li>
      <li>Visitor counts. We use Cloudflare Web Analytics to see how many people visit and which pages they read. It sets no cookies, does not track you across sites and does not build a profile of you. We do not run advertising trackers.</li>
    </ul>
    <h2 id="newsletter">3. The email newsletter</h2>
    <p>If you subscribe, we keep your email address, whether you have confirmed it, and the dates of sign-up and confirmation. We use them only to send an email when new articles are published (at most one a day), and to confirm or end your subscription. Nothing is sent until you press the link in the confirmation email.</p>
    <ul>
      <li>Who handles it. The sign-up runs on Cloudflare (a small service with a database) and the emails are sent by Resend. Both process your address for us and for no other purpose. We do not sell or share the list.</li>
      <li>No tracking. The emails contain no tracking pixels and no tracked links. We do not know whether you opened them.</li>
      <li>Spam protection. To stop abuse we count sign-up attempts per network for one hour, using a scrambled code, not your IP address. The count is deleted after a day.</li>
      <li>Unsubscribing. Every email has an Unsubscribe link. We then stop sending and keep only your address, marked as unsubscribed, so that nobody can add it again without your confirmation. Write to us if you want it erased completely. Sign-ups that are never confirmed are deleted after 7 days.</li>
    </ul>
    <h2 id="comments">4. Comments and reactions</h2>
    <p>Under each article you can react (Like, Amazed, Sad or Angry), write a comment, reply to a comment and like a comment. There are no accounts and we do not ask for an email address.</p>
    <ul>
      <li>What we keep. For a reaction: which one, on which article, with a random code made in your browser. For a comment: the name you typed, the text, the time, and a secret code that lets you edit or delete your own comment. Comments are public under the name you chose, so do not put anything private in a name or a comment.</li>
      <li>On your device. Your browser's local storage keeps the random code that identifies it, the name you used last (so you do not have to type it again) and the secret code of each comment you wrote. If you clear your browser data, you can no longer edit or delete those comments yourself. Write to us and we will remove them.</li>
      <li>Screening. An automatic check reads every comment for abuse, scams and contact details. Some comments wait for a person to read them, and a held comment may be emailed to our editors, through Resend, so they can review it. Comments we hide as spam are kept, hidden, so that repeat spam can be recognised.</li>
      <li>Your network, scrambled. With each comment we keep a scrambled code made from your network address and a secret. It changes every day and cannot be turned back into your address. We use it to limit spam: a few comments an hour from one network. We never store the address itself. The counters for these limits are deleted every day.</li>
      <li>Who handles it. The comments run on Cloudflare (a small service with a database), which processes this data for us and for no other purpose. We do not sell or share it, and there is no tracking or advertising in the comment area.</li>
      <li>Deleting. You can delete your own comment on the page. If nobody has replied, it is removed completely. If it has replies, the text is replaced with "This comment was deleted" and your name, text and codes are erased.</li>
    </ul>
    <h2>5. Third-party content</h2>
    <ul>
      <li>Photos. Most photos are served from this site. A small number of article covers still load from Wikimedia Commons or iNaturalist, and those services see your IP address when your browser requests the image.</li>
      <li>Videos. The still pictures of the documentaries on the home page load from YouTube's image server, which sees your IP address. The films themselves are not loaded until you press play. Once you do, YouTube's own privacy policy applies. Our TikTok shorts are served from this site and contact no one. The Follow on TikTok button opens TikTok, where TikTok's own policy applies.</li>
      <li>Links. Articles link to outside sites such as the IUCN Red List and Wikipedia. We are not responsible for their practices.</li>
    </ul>
    <h2>6. Your rights</h2>
    <p>You can ask us to access, correct or delete anything you have emailed to us or given us through a comment or the newsletter form. Write to <a href="${mail()}">${site.email}</a>.</p>
    <h2>7. Children</h2>
    <p>The site suits general audiences. We do not knowingly collect personal information from children under 13.</p>
    <h2>8. Changes</h2>
    <p>We will post changes to this policy on this page with a new date.</p>
    ${contactBox}`));

  out.push(legal('/legal/terms/', 'Terms of service', 'The rules for using Wildlife Universe.', html`
    <h2>1. Acceptance</h2>
    <p>By using ${site.url.replace('https://', '')} you agree to these terms and to the <a href="/legal/privacy/">privacy policy</a>. If you do not agree, please do not use the site.</p>
    <h2>2. Content and licence</h2>
    <p>Articles and original graphics are the property of ${site.name}. You may quote short excerpts with credit and a link to the original article. Republishing full articles, scraping the site, or using our content to train commercial AI systems needs our written permission. Photos from Wikimedia Commons, Flickr and iNaturalist keep the licences listed on our <a href="/credits/">credits page</a>.</p>
    <h2>3. Accuracy and nature advice</h2>
    <p>We work to keep information accurate (see the <a href="/legal/fact-checking/">fact-checking policy</a>), but articles are general information. Wildlife can be dangerous. Follow local guidance, park rules and professional advice when you meet animals, plants or wild places.</p>
    <h2>4. Third-party links</h2>
    <p>Links to other sites are for convenience. We are not responsible for their content.</p>
    <h2>5. Disclaimer and limit of liability</h2>
    <p>The site is provided “as is”, without warranties of any kind. To the fullest extent the law allows, ${site.name} is not liable for indirect or consequential loss arising from your use of the site.</p>
    <h2>6. Health and safety information</h2>
    <p>Where an article mentions how people have used a plant or animal for food, medicine or in other ways, that is general information and not medical advice. Do not use a plant or plant product for your health, or eat a wild plant or fungus, without advice from a doctor or pharmacist and a reliable identification. Some plants are poisonous.</p>
    <h2>7. Changes</h2>
    <p>We may update these terms or change the site at any time. Continued use means you accept the changes.</p>
    <h2>8. Governing law</h2>
    <p>These terms are governed by the laws that apply in the operator's jurisdiction.</p>
    ${contactBox}`));

  out.push(legal('/legal/cookies/', 'Cookie policy', 'What this site stores on your device.', html`
    <h2>1. Cookies and local storage</h2>
    <p>Cookies are small files that websites place on your device. Local storage is a similar browser feature that keeps data on your device without sending it with each request.</p>
    <h2>2. What we store</h2>
    <p>${site.name} sets no cookies. It stores two things on your device:</p>
    <ul>
      <li>One value in local storage, called wu-theme. It holds your light or dark colour choice, if you make one.</li>
      <li>Offline copies of the site's files and of pages you have opened, kept in your browser's cache storage so repeat visits are faster and read pages work without a connection.</li>
    </ul>
    <h2>3. Third parties</h2>
    <p>If you press play on a YouTube film, YouTube may set its own cookies. We use YouTube's privacy-enhanced mode where possible. Most photos come from this site. The few that load from Wikimedia Commons or iNaturalist, and the documentary stills from YouTube's image server, may be logged by those services but need no cookies.</p>
    <h2>4. Managing storage</h2>
    <p>You can clear or block cookies and site data in your browser settings at any time. Clearing site data resets your theme choice and removes the offline copies.</p>
    ${contactBox}`));

  out.push(legal('/legal/eeat/', 'Editorial policy', 'How stories are chosen, written, checked and corrected.', html`
    <h2>1. Mission</h2>
    <p>We want the natural world to be understandable and worth protecting. Every editorial decision serves the reader first.</p>
    <h2>2. Sources</h2>
    <ul>
      <li>Species details are checked against public references such as the IUCN Red List, GBIF and Wikipedia.</li>
      <li>Species profiles list their references at the end of the article, so you can look them up yourself.</li>
      <li>Links inside an article lead to other ${site.name} articles on the species and topics it mentions.</li>
      <li>Where a reference and an article disagree, we follow the reference and correct the article.</li>
    </ul>
    <h2>3. Independence</h2>
    <p>Advertisers and partners have no influence over coverage. Sponsored content is labelled and kept separate from editorial articles.</p>
    <h2>4. Original content and AI</h2>
    <p>Articles are published under the ${site.byline} byline. Drafting tools, including AI assistance, may be used, and the editorial team is responsible for what is published. Facts are checked as described in our <a href="/legal/fact-checking/">fact-checking policy</a>. Illustrations generated with AI carry a label.</p>
    <h2>5. Images</h2>
    <p>Photographs are our own, licensed, or used under their published terms with credit. We do not stage harmful wildlife interactions.</p>
    <h2>6. Corrections</h2>
    <p>When we get something wrong, we fix the article. Report errors to <a href="${mail()}">${site.email}</a>.</p>
    ${contactBox}`));

  out.push(legal('/legal/fact-checking/', 'Fact-checking policy', 'How claims are checked, and how to report a mistake.', html`
    <h2>1. Why it matters</h2>
    <p>Misinformation about wildlife fuels fear, bad policy and harm to species. We check what we publish and fix what readers show us is wrong.</p>
    <h2>2. What we check</h2>
    <p>Species facts such as appearance, range, behaviour, scientific names and conservation status are checked against public references. The IUCN Red List is the reference for conservation status. GBIF and Wikipedia are used for names, ranges and general facts. Each species profile lists its references at the end.</p>
    <h2>3. Which source wins</h2>
    <p>When sources disagree, we prefer the IUCN Red List and other scientific bodies over general references, and the newer assessment over the older one.</p>
    <h2>4. Uncertainty</h2>
    <p>Where the science is unsettled we say so. Estimates appear as estimates, with ranges.</p>
    <h2>5. Corrections</h2>
    <p>If an error slips through, we correct the article. Send suspected errors to <a href="${mail()}">${site.email}</a> with the article title and the claim in question.</p>
    ${contactBox}`));

  // credits
  const USED_FOR = { elephants: 'Africa (home page)', lions: 'Serengeti (home page)', kingfisher: 'Birds (home page and Birds section)', flamingos: 'Birds (category card)', protea: 'Plants (home page and Plants section)', 'sections/site-search': 'Search page', 'sections/site-latest': 'Latest articles' };
  // section photographs (tools/section-covers.py) are listed under the label they belong to
  const sectionOf = (key) => categories.flatMap((c) => c.labels.map((l) => ({ c, l }))).find(({ l }) => l.info?.image === key);
  const usedFor = (key) => { const s = key.startsWith('sections/') && sectionOf(key); return USED_FOR[key] || (s ? `${s.c.name}: ${s.l.name} section` : 'Plants'); };
  const rows = Object.entries(photoCredits).map(([key, c]) => html`<tr><td data-label="Used for">${usedFor(key)}</td><td data-label="Photo"><a href="${c.page}" rel="noopener" target="_blank">${c.title}</a></td><td data-label="Photographer">${c.artist}</td><td data-label="Licence"><a href="${c.licenseUrl || c.page}" rel="noopener" target="_blank">${c.license}</a></td></tr>`);
  out.push(staticPage({
    path: '/credits/', kind: 'credits', title: 'Photo credits', heroTitle: 'Credits', kicker: 'Thanks to the photographers',
    text: 'Where the photos and fonts on this site come from.', description: 'Photo and font credits for Wildlife Universe.',
    body: html`
      <h2>Home page and section photos</h2>
      <p>These photos were cropped, resized and colour-adjusted for this site. The kingfisher and the protea were also cut out from their backgrounds. The CC BY-SA photos remain available under the same licence in their adapted form.</p>
      <div class="table-scroll"><table class="credits-table"><thead><tr><th>Used for</th><th>Photo</th><th>Photographer</th><th>Licence</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p>The butterfly, balloon, lioness, warthog, snake, starling and flower photos belong to the ${site.name} media library. The butterfly, balloon and lioness are also cut out from their backgrounds in the Insects, Posts and Animals headers. The starling, lioness, warthog, flower and snake photos are the headers of the team, contact, site map, credits and legal pages.</p>
      <h2>Article and page header photos</h2>
      <p>Each article cover comes from Wikimedia Commons, Flickr or iNaturalist. The table below lists the photo in the header of every page on the site, with its photographer and licence, linked to the original file page. On bird articles the header shows the bird cut out from its cover photo, marked “cut out” in the credit. Where a photo would not cut out cleanly, the header shows the photograph itself on the same coloured ground. A cut-out is an adaptation, and it carries the licence of the photo it comes from.</p>
      <div data-hero-credits></div>
      <h2 id="book-covers">Book cover photographs</h2>
      <p>The covers of the Beat Wildlife Behaviours books use these photographs, cropped to the cover shape.</p>
      <div class="table-scroll"><table class="credits-table"><thead><tr><th>Book</th><th>Photographer</th><th>Licence</th></tr></thead><tbody>${booksData.books.map((b) => html`<tr><td data-label="Book">Volume ${b.volume}: ${b.name}</td><td data-label="Photographer">${b.photo ? html`<a href="${b.photo.page}" rel="noopener" target="_blank">${b.photo.artist}</a>` : 'Photographer not recorded'}</td><td data-label="Licence">${b.photo ? (b.photo.licenceUrl ? html`<a href="${b.photo.licenceUrl}" rel="noopener" target="_blank">${b.photo.licence}</a>` : b.photo.licence) : ''}</td></tr>`)}</tbody></table></div>
      <h2>Illustrations</h2>
      <p>Pictures inside articles marked “AI-generated illustration” were created with AI tools and are not photographs.</p>
      <h2>Fonts</h2>
      <p>Headlines use <a href="https://github.com/JulietaUla/Montserrat" rel="noopener" target="_blank">Montserrat</a>, text uses <a href="https://rsms.me/inter/" rel="noopener" target="_blank">Inter</a> and the cut-out headers use <a href="https://github.com/impallari/Libre-Baskerville" rel="noopener" target="_blank">Libre Baskerville</a>. All three are open source under the <a href="https://openfontlicense.org/" rel="noopener" target="_blank">SIL Open Font License 1.1</a> and are served from this site.</p>`,
  }));

  // HTML sitemap
  out.push(staticPage({
    path: '/sitemap/', kind: 'sitemap', title: 'Site map', heroTitle: 'Site map', kicker: 'Everything in one place',
    text: 'Every category and section.', description: 'Browse all categories and sections of Wildlife Universe.',
    body: html`${categories.map((c) => html`<h2><a href="${c.url}">${c.name}</a></h2><ul>${c.labels.map((l) => html`<li><a href="${l.url}">${l.name}</a> (${l.count})</li>`)}</ul>`)}
      <h2>More</h2><ul><li><a href="/redlist/">IUCN Red List</a></li><li><a href="/latest/">Latest articles</a></li><li><a href="/search/">Search</a></li><li><a href="/about/">About</a></li><li><a href="/team/">Editorial team</a></li><li><a href="/contact/">Contact</a></li><li><a href="/advertise/">Advertise</a></li><li><a href="/credits/">Photo credits</a></li><li><a href="/rss.xml">RSS feed</a></li></ul>`,
  }));

  out.push(newsletterPage());
  return out;
}

// The page the links in the newsletter emails open: confirm (#c=code), unsubscribe (#u=code) or, with no code, the sign-up form. site.js fills it in.
export function newsletterPage() {
  const h = HEROES.legal;
  const slide = { id: 'newsletter', ...h, kicker: 'Newsletter', title: 'Newsletter', text: 'New articles by email.', credit: photoCreditLine(h.image) };
  const main = html`<div class="page wrap"><div class="prose nlpage" data-nl-page>
    <h2 data-nl-title>Newsletter</h2>
    <p data-nl-text>Opening your link…</p>
    <div data-nl-signup hidden>${newsletterForm('nl-page')}</div>
    <noscript><p>This page needs JavaScript to confirm or end a subscription. You can also write to <a href="${mail()}">${site.email}</a>.</p></noscript>
    <p><a href="/">Back to the home page</a></p>
  </div></div>`;
  return { path: '/newsletter/', noindex: true, html: page({ title: 'Newsletter', description: 'Confirm or end your Wildlife Universe email subscription.', path: '/newsletter/', hero: hero({ slides: [slide], variant: 'page', compact: true }), main, noindex: true, preloadHero: h.image }) };
}

export function notFoundPage() {
  const h = HEROES.error;
  const slide = { id: 'error', ...h, kicker: 'Page not found', title: '404', text: 'That page has moved or never existed. Try the search, or start again from the home page.', cta: { label: 'Back to home', href: '/' }, credit: photoCreditLine(h.image) };
  const main = html`<div class="page wrap"><div class="prose"><h2>Looking for something?</h2><ul><li><a href="/search/">Search the site</a></li>${categories.map((c) => html`<li><a href="${c.url}">${c.name}</a></li>`)}<li><a href="/redlist/">IUCN Red List</a></li></ul></div></div>`;
  return { path: '/404.html', html: page({ title: 'Page not found', description: 'This page could not be found.', path: '/404.html', hero: hero({ slides: [slide], variant: 'page' }), main, noindex: true, preloadHero: h.image }) };
}
