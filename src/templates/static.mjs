import { html, raw, esc } from '../lib/html.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { site, absolute, posts, categories, photoCredits, booksData, images, hasStatus, ROOT } from '../lib/data.mjs';
import { hero, icon, crumbs, photoCreditLine, newsletterForm } from './components.mjs';
import { page } from './layout.mjs';
import { adsFor, adSlot, adNetworkNames, autoFormatsOn, videoAdsLive, VIDEO_VISIT_KEY, VIDEO_LAST_KEY } from '../lib/ads.mjs';
import { ID, at, graph, orgNode, teamNode, websiteNode, webPageNode, breadcrumbNode, itemListNode } from '../lib/jsonld.mjs';

const UPDATED = '24 December 2026';
const HOST = site.url.replace('https://', '');
const mail = (subject = '') => `mailto:${site.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
const contactBox = html`<div class="callout"><b>Questions?</b>Email <a href="${mail()}">${site.email}</a>. We reply within two business days.</div>`;
const ext = (href, text) => html`<a href="${href}" rel="noopener" target="_blank">${text}</a>`;
// "a, b and c" from a list of pieces of HTML
const listed = (items) => items.map((x, i) => html`${i ? (i === items.length - 1 ? ' and ' : ', ') : ''}${x}`);
// A long page opens with a list of its sections. `sections` is [[id, name, body], ...]: the list and the headings carry the same numbers.
const onPage = (sections) => html`<nav class="onpage" aria-label="On this page"><p class="onpage__title">On this page</p><ol>${sections.map(([id, name]) => html`<li><a href="#${id}">${name}</a></li>`)}</ol></nav>`;
const numbered = (sections) => html`${onPage(sections)}${sections.map(([id, name, body], i) => html`<h2 id="${id}">${i + 1}. ${name}</h2>${body}`)}`;
// On a phone each row becomes a small block (05-pages.css, .stack): the first cell is its title and the others carry their column's name.
// The roles keep it a table for screen readers once the cells are no longer laid out as one.
const table = (heads, rows) => html`<div class="table-scroll"><table class="stack" role="table"><thead role="rowgroup"><tr role="row">${heads.map((h) => html`<th scope="col" role="columnheader">${h}</th>`)}</tr></thead><tbody role="rowgroup">${rows.map((r) => html`<tr role="row">${r.map((c, i) => html`<td role="cell">${i ? html`<span class="stack__label" aria-hidden="true">${heads[i]}</span>` : ''}${c}</td>`)}</tr>`)}</tbody></table></div>`;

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

// Pages that carry the ads manager's slot at the end of their text: the policies ('legal') and the reading pages ('page').
// Contact, Advertise, the site map and everything that is not indexed carry none.
const AD_PAGES = ['/about/', '/team/', '/credits/'];
function staticPage({ path, kind, title, kicker, text, body, description, heroTitle, noindex = false, showUpdated = false }) {
  const h = HEROES[kind];
  const ad = noindex ? null : kind === 'legal' ? adsFor('legal') : AD_PAGES.includes(path) ? adsFor('page') : null;
  const slide = { id: kind, ...h, kicker, title: heroTitle || title, text, credit: photoCreditLine(h.image) };
  const inner = html`<div class="crumbs-page">${crumbs([{ name: 'Home', href: '/' }, { name: title, href: path }])}</div>
    <div class="page wrap"><div class="prose">${showUpdated ? html`<p class="updated">Last updated ${UPDATED}</p>` : ''}${body}</div>${adSlot(ad, kind === 'legal' ? 'legalEnd' : 'pageEnd')}</div>`;
  // The glass look of the article pages ("readerGlass" in content/site.json; src/styles/05f-page-glass.css): the page's own header
  // photograph, already soft (tools/ambient.py), lies behind a nearly solid sheet. The hue is the site's green.
  const glass = site.readerGlass !== false;
  const amb = glass && ['', '-d'].every((v) => existsSync(join(ROOT, 'static', 'img', 'ambient', `page-${h.image}${v}.webp`)))
    ? `--rd-amb:url(/img/ambient/page-${h.image}.webp);--rd-amb-d:url(/img/ambient/page-${h.image}-d.webp);` : '';
  const main = glass ? html`<div class="pglass" data-pglass style="--rd-h:150;--rd-c:0.09;${amb}"><div class="pglass__amb" aria-hidden="true"><div class="pglass__pin"></div></div>${inner}</div>` : inner;
  const type = path === '/about/' ? 'AboutPage' : path === '/contact/' ? 'ContactPage' : path === '/team/' ? 'ProfilePage' : 'WebPage';
  const fullOrg = path === '/about/' || path === '/contact/';
  const isLegal = kind === 'legal';
  const extra = { ...(fullOrg && { about: { '@id': ID.org } }), ...(path === '/team/' && { mainEntity: { '@id': ID.team } }), ...(isLegal && { dateModified: new Date(UPDATED + ' UTC').toISOString().slice(0, 10) }) };
  const jsonld = noindex ? [] : [graph(
    orgNode({ full: fullOrg }), ...(path === '/team/' ? [teamNode()] : []), websiteNode(),
    webPageNode({ type, path, name: title, description, extra }),
    breadcrumbNode(path, [{ name: 'Home', href: '/' }, { name: title, href: path }]),
  )];
  return { path, html: page({ title, description, path, hero: hero({ slides: [slide], variant: 'page' }), main, preloadHero: h.image, noindex, jsonld, ads: ad }) };   // full-screen hero (owner, 2026-12-23)
}

const legal = (path, title, text, body) => staticPage({ path, kind: 'legal', title, heroTitle: title, kicker: 'Legal', text, description: text, body, showUpdated: true });

export function staticPages() {
  const count = posts.length;
  const out = [];
  const withStatus = posts.filter((p) => hasStatus(p) && p.iucn !== 'NE').length;
  const booksOnSale = booksData.books.every((b) => b.buyUrl);
  const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  // The ads manager (content/site.json "ads"). While it is off, every sentence below that says the site has no advertising
  // network is printed as it always was. Once it loads a network, those sentences would be untrue: the honest ones take their place.
  const nets = adNetworkNames();
  const adsLive = nets.length > 0;
  const videoAds = videoAdsLive();
  const netNames = nets.length > 1 ? `${nets.slice(0, -1).join(', ')} and ${nets[nets.length - 1]}` : nets.join('');
  const netWord = nets.length > 1 ? 'networks' : 'network';
  const NET_POLICY = { Adsterra: 'https://adsterra.com/privacy-policy/', Adcash: 'https://adcash.com/privacy-policy/' };
  const netPolicies = listed(nets.map((n) => (NET_POLICY[n] ? ext(NET_POLICY[n], `${n}'s privacy policy`) : html`the privacy policy on ${n}'s own website`)));
  const choiceLink = html`<a href="/legal/cookies/#choice" data-cookie-choices>Cookie choices</a>`;

  out.push(staticPage({
    path: '/about/', kind: 'about', title: 'About', heroTitle: 'About', kicker: 'Who we are',
    text: 'An independent publication about animals, plants, birds, insects and invertebrates.',
    description: 'Wildlife Universe publishes species profiles, conservation stories and travel guides on animals, plants, birds, insects and invertebrates.',
    body: html`
      <h2>What ${site.name} is</h2>
      <p>${site.name} is an independent online publication about wild animals and plants. It publishes two kinds of article. A species profile describes one animal or plant: what it looks like, where it lives, how it feeds and breeds, what threatens it and how it is doing in the wild. A story takes a wider subject, such as how a species was brought back from near extinction, or where and when to see wildlife without disturbing it.</p>
      <p>Every article is free to read, and there is no account to create.</p>
      <h2>What is on the site</h2>
      <div class="panel-grid">
        <div class="panel"><h3>${count} articles</h3><p>Species profiles in Animals, Plants, Birds, Insects and Invertebrates, plus stories in Posts.</p></div>
        <div class="panel"><h3>Red List status</h3><p>${withStatus} profiles show a conservation status. <a href="/redlist/">See them all.</a></p></div>
        <div class="panel"><h3>Travel and conservation</h3><p>Where to see wildlife responsibly, and the recovery stories behind some species.</p></div>
      </div>
      <p>The articles are arranged in ${categories.length} sections:</p>
      <ul>${categories.map((c) => { const ls = c.labels.filter((l) => l.count); return html`<li><a href="${c.url}">${c.name}</a>: ${c.count} articles${ls.length ? html`, in ${listed(ls.map((l) => html`<a href="${l.url}">${l.name}</a>`))}` : ''}.</li>`; })}</ul>
      <h2>What a species profile covers</h2>
      <p>Profiles cover the same ground from one species to the next, so they can be compared: classification and scientific name, appearance, habitat and range, behaviour, diet, reproduction, the part the species plays in its ecosystem, the threats it faces and its history with people. A profile ends with its sources, and most add a short list of common questions. Where the IUCN has assessed the species, the profile shows its Red List category, and the <a href="/redlist/">Red List page</a> gathers those species in one place.</p>
      <p>Under each article there is a citation you can copy if you want to quote it in school work or in your own writing.</p>
      <h2>Tools for reading</h2>
      <ul>
        <li>Listen reads an article aloud with the voices built into your phone or computer.</li>
        <li>Search finds articles as you type, from any page.</li>
        <li>The button in the header switches between a light and a dark theme.</li>
        <li>Pages you have already opened can be read again without a connection.</li>
        <li>Long articles have a table of contents, and you can react or comment at the end.</li>
        <li>New articles reach you through the <a href="/newsletter/">email newsletter</a> or the <a href="/rss.xml">RSS feed</a>.</li>
      </ul>
      <h2>How articles are made</h2>
      <p>The ${site.byline} writes and edits the articles, and they are published under that one byline. Species facts are checked against public references: the IUCN Red List for conservation status, and GBIF and Wikipedia for names, ranges and general biology. The references are listed at the end of each profile. Drafting tools, including AI assistance, may be used, and the editorial team is responsible for what is published.</p>
      <p>The <a href="/legal/eeat/">editorial policy</a> describes how an article is made and corrected. The <a href="/legal/fact-checking/">fact-checking policy</a> says what is checked and which source we follow when sources disagree.</p>
      <h2>Photographs and illustrations</h2>
      <p>Cover photographs come from Wikimedia Commons, Flickr and iNaturalist, where photographers publish their work under free licences. The <a href="/credits/">credits page</a> names the photographer and the licence of each one, article by article. Some illustrations inside articles were generated with AI. Each one is labelled “AI-generated illustration”.</p>
      ${booksData.books.length ? html`<h2>Books</h2>
      <p>${booksData.series} is a series of ${booksData.books.length} books by ${booksData.author} about ${lower(booksData.tagline)}. The volumes are shown on the <a href="/#books">home page</a>.${booksOnSale ? '' : html` They are not on sale yet. Write to <a href="${mail('Books')}">${site.email}</a> if you would like to hear when they are.`}</p>` : ''}
      <h2>Independence</h2>
      <p>Advertising does not decide what we cover. ${adsLive ? html`The site shows advertisements supplied by the advertising ${netWord} ${netNames}, and only to readers who accept them in the cookie notice. We do not pick the individual advertisements, and no advertiser has a say in what we write. A piece that a sponsor has paid for is labelled as sponsored where readers can see it.` : html`The site uses no advertising network, and a piece that a sponsor has paid for is labelled as sponsored where readers can see it.`} The <a href="/advertise/">advertising page</a> has the ground rules.</p>
      <h2>Corrections</h2>
      <p>If something on the site is wrong, we want to hear about it. Each article ends with an “Email us a correction” link, and the <a href="/contact/">contact page</a> says what to include so that the claim can be checked.</p>
      ${contactBox}`,
  }));

  out.push(staticPage({
    path: '/team/', kind: 'team', title: 'Editorial team', heroTitle: 'The team', kicker: 'Who writes the articles',
    text: 'Articles are published under one editorial byline.',
    description: 'How bylines work on Wildlife Universe, what the editorial team does and how to pitch a story.',
    body: html`
      <h2>One byline</h2>
      <p>Articles on ${site.name} are published under the byline “${site.byline}”. Individual authors are not named on the page. The byline tells you who answers for an article: the publication as a whole, which stands behind the article's facts and sources and makes any correction it needs.</p>
      <h2>What the team does</h2>
      <ul>
        <li>Writes and edits the species profiles and the stories.</li>
        <li>Checks species facts against the references listed at the end of each profile, as the <a href="/legal/fact-checking/">fact-checking policy</a> describes.</li>
        <li>Chooses photographs that carry a free licence and credits the photographer.</li>
        <li>Reads correction requests and corrects articles.</li>
        <li>Reads the comments that the automatic screen has held back, and answers readers under a Team label.</li>
      </ul>
      <h2>Asking about a claim</h2>
      <p>To find where a statement comes from, look first at the Sources section at the end of the article. If the answer is not there, or you think the statement is wrong, write to <a href="${mail()}">${site.email}</a> with the address of the article and the sentence in question.</p>
      <h2>Pitch a story</h2>
      <p>Field reporters, photographers and scientists with a story idea can send a one-paragraph pitch through the <a href="/contact/">contact page</a>. Give the angle, the species and the place. A line about your own link to the subject helps, for example fieldwork you did there or photographs you took.</p>
      <p>Our <a href="/legal/eeat/">editorial policy</a> explains how stories are written, checked and corrected.</p>`,
  }));

  out.push(staticPage({
    path: '/contact/', kind: 'contact', title: 'Contact', heroTitle: 'Contact', kicker: 'Get in touch',
    text: 'One inbox, read by people. We reply within two business days.',
    description: 'How to contact the Wildlife Universe team about corrections, privacy requests, photo credits, story pitches and partnerships.',
    body: html`
      <h2>Email us</h2>
      <p>One address covers everything, and people read it. We reply within two business days. Say what your message is about in the subject line. The headings below show what to include for the most common requests.</p>
      <p><a class="btn btn--solid" href="${mail()}" style="text-decoration:none;color:#fff">${icon('mail')} ${site.email}</a></p>
      <h2>Corrections</h2>
      <p>Send the address of the article, the sentence you think is wrong and, if you have one, a source that shows the correct fact. Each request is reviewed under the <a href="/legal/fact-checking/">fact-checking policy</a>. The “Email us a correction” link at the end of every article opens a message with the article's title already in the subject line.</p>
      <h2>Privacy requests</h2>
      <p>You can ask what we hold about you, or ask us to correct or delete it. For a newsletter address, write from that address. For a comment, tell us the article and the name the comment was posted under. The <a href="/legal/privacy/">privacy policy</a> explains what we hold and what your rights are.</p>
      <h2>Photo credits and copyright</h2>
      <p>If you took a photograph that appears on the site and its credit is wrong or missing, or you believe it should not be here, tell us the page and the picture. The <a href="/legal/terms/#copyright">terms of service</a> list what a copyright notice needs to contain.</p>
      <h2>Story pitches</h2>
      <p>Field reporters, photographers and scientists: send a one-paragraph pitch with the angle, the species and the place.</p>
      <h2>Photos and video</h2>
      <p>We are interested in ethically sourced wildlife photography and video that fits one of our sections. Tell us where and when it was taken and which species it shows. Photographs already on the site keep their own licences, listed on the <a href="/credits/">credits page</a>.</p>
      <h2>Partnerships and press</h2>
      <p>Start with a short email. For sponsorships, read the <a href="/advertise/">advertising page</a> first.</p>
      <p>You can also find us on ${site.social.map((s, i) => html`${i ? (i === site.social.length - 1 ? ' and ' : ', ') : ''}<a href="${s.href}" rel="noopener" target="_blank">${s.name}</a>`)}.</p>`,
  }));

  out.push(staticPage({
    path: '/advertise/', kind: 'advertise', title: 'Advertise', heroTitle: 'Advertise', kicker: 'Sponsorship and partnership',
    text: 'Sponsored series, conservation partnerships and direct placements.',
    description: 'Sponsorship and partnership options on Wildlife Universe, how sponsored work is labelled and the rules every sponsor accepts.',
    body: html`
      <p>If your organisation's work sits naturally beside writing about wildlife and conservation, email us a short note about what you have in mind. This page sets out what we offer and the rules that apply to every sponsor.</p>
      <h2>Formats</h2>
      <div class="panel-grid">
        <div class="panel"><h3>Sponsored series</h3><p>A multi-part series on a topic close to your mission, written and edited by our team and labelled Sponsored.</p></div>
        <div class="panel"><h3>Conservation partnerships</h3><p>Joint reporting projects with NGOs, foundations and protected-area authorities. We keep editorial control.</p></div>
        <div class="panel"><h3>Direct placements</h3><p>${adsLive ? html`Display placements sold directly to vetted partners. They are separate from the network advertisements described in the <a href="/legal/privacy/#ads">privacy policy</a>.` : html`Display placements sold directly to vetted partners. No ad networks, no behavioural retargeting.`}</p></div>
      </div>
      <h2>How sponsored work is made</h2>
      <p>A sponsor chooses a subject to support. Our team then writes and edits the piece the way it writes any other article, with the same sources, the same fact-checking and the same corrections policy. It is published with a Sponsored label that readers can see without scrolling to the end.</p>
      <h2>Ground rules</h2>
      <ul>
        <li>Sponsors never review or approve editorial copy.</li>
        <li>Sponsored content is labelled as sponsored, in plain view and not in a small “in partnership with” line at the bottom.</li>
        <li>Sponsorship of one piece has no bearing on what the rest of the site says about a subject.</li>
        <li>We can decline a placement that conflicts with our conservation coverage.</li>
        ${adsLive ? html`<li>A sponsored placement carries no tracking pixel. The network advertisements on the site are a different thing: they load only for readers who accept them, and the ${netWord} may then set cookies of their own, as the <a href="/legal/privacy/#ads">privacy policy</a> describes. Our own measurement is the visitor count described there, which uses no cookies.</li>` : html`<li>The site runs no tracking pixels and no third-party ad cookies. Its only measurement is the privacy-friendly visitor count described in the <a href="/legal/privacy/">privacy policy</a>.</li>`}
        <li>We do not pass readers' details to sponsors. The site has no reader accounts, and the newsletter list is not sold or shared.</li>
      </ul>
      <h2>What we can report</h2>
      <p>Page views are counted without cookies. We can tell a sponsor how many times a page was viewed. The counts say nothing about individual readers, so we cannot report who they were or what else they read.</p>
      <h2>Your first email</h2>
      <p>Tell us who you are, what you would like to support and when. A link to your organisation's own site is enough of an introduction.</p>
      <p>These rules sit alongside our <a href="/legal/eeat/">editorial policy</a>.</p>
      <p><a class="btn btn--solid" href="${mail('Advertising enquiry')}" style="text-decoration:none;color:#fff">${icon('mail')} Email about a sponsorship</a></p>`,
  }));

  out.push(legal('/legal/privacy/', 'Privacy policy', 'What this site collects, why, who handles it and the choices you have.', html`
    <p>This policy covers ${HOST} and the two small services behind it: the email newsletter, and the comments and reactions under articles. It explains what is collected in each case, what it is used for, who handles it, how long it is kept and what you can ask us to do. The <a href="/legal/cookies/">cookie policy</a> lists, item by item, what the site stores on your device.</p>
    ${numbered([
      ['short', 'The short version', html`
        <ul>
          <li>You can read every page without an account and without giving us anything.</li>
          ${adsLive ? html`<li>The site sets no cookies of its own. It shows advertisements from ${netNames} only if you accept them in the cookie notice. Until you do, no advertising code is loaded.</li>` : html`<li>The site sets no cookies of its own and runs no advertising or cross-site tracking.</li>`}
          <li>Visits are counted with Cloudflare Web Analytics, which works without cookies.</li>
          <li>We hold personal data in three cases: when you email us, when you subscribe to the newsletter, and when you comment or react.</li>
          <li>We do not sell personal data or pass it on for anyone else's marketing.</li>
        </ul>`],
      ['who', 'Who is responsible', html`
        <p>${site.name} (“we”, “us”) publishes this site and decides how the data described here is used. Data protection law calls that role the controller. The address for every privacy question or request is <a href="${mail('Privacy request')}">${site.email}</a>.</p>`],
      ['reading', 'When you read the site', html`
        <h3>Delivery and security</h3>
        <p>The pages are delivered by Cloudflare, the network that hosts the site. To send you a page and to block attacks, Cloudflare processes the address of the page you ask for, your IP address and the details your browser sends with every request, such as its type and language. ${ext('https://www.cloudflare.com/privacypolicy/', 'Cloudflare\'s privacy policy')} describes this. We look at totals, such as how many requests the site answered, and at reports of blocked attacks. We do not try to identify readers.</p>
        <h3>Visitor counts</h3>
        <p>We use Cloudflare Web Analytics to learn how many people visit and which pages they read. A small script on each page reports the address of the page, the page that linked to it, how long the page took to load, and the general type of browser, device and country. Cloudflare states that the service uses no cookies, stores nothing in your browser and does not fingerprint visitors or follow them from one site to another (${ext('https://www.cloudflare.com/web-analytics/', 'Cloudflare Web Analytics')}). We use the figures to decide what to write next and to find slow pages. If a content blocker stops the script, the site works as before.</p>
        <h3>Page views</h3>
        <p>When a page opens on your screen, it tells our comment service its own address, so that we know how often each page is read. Your network address is used for a moment, to leave out automatic programs and to stop one network from filling the figures. It is not stored. We keep only numbers: the views of each page until the day ends, and the total of each day.</p>
        <h3>Readers on the site now</h3>
        <p>To know how many people are reading, a page you are using tells our comment service its own address, after you have scrolled, touched, clicked or typed, and about every four minutes while you stay. We keep a scrambled code made from your network address and browser type that changes every day, not the address itself, and delete it after the day ends. Only the number of readers of each day is kept.</p>
        <h3>What stays on your device</h3>
        <p>A few features keep small pieces of information in your browser so that they work on your next visit: your light or dark choice, the reading speed you picked for Listen, and copies of pages for reading without a connection. None of it is sent to us. The <a href="/legal/cookies/">cookie policy</a> has the full list.</p>
        <h3>Search</h3>
        <p>Search runs in your browser. The site downloads a list of its articles and your browser looks through it, so the words you type in the search box are not sent to us. If you open the full results page, your words become part of that page's address (for example, /search/?q=frog), and that address is handled like the address of any other page you open.</p>
        <h3>Listen</h3>
        <p>The Listen button reads an article aloud with the speech voices built into your browser or device. The player prefers voices installed on the device. Some browsers also offer online voices that are produced on their maker's servers, and when one of those is used, the text being read passes through that service.</p>`],
      ['email', 'When you email us', html`
        <p>We receive your email address, your name if you give it, and whatever you write. We use them to answer you and to act on what you asked, for example to correct an article. Writing to us does not add you to the newsletter or to any other list. A message stays in our mailbox for as long as we need it to deal with your request, and you can ask us to delete it.</p>`],
      ['newsletter', 'The email newsletter', html`
        <p>The newsletter is optional. If you subscribe, we keep your email address, the state of your subscription (waiting for confirmation, confirmed or unsubscribed), the dates on which you signed up and confirmed, and when we last sent you an email. We use them to send you an email when new articles are published, at most one a day, and to send the confirmation and welcome messages.</p>
        <h3>Confirming your address</h3>
        <p>Nothing is sent until you press the link in the confirmation email. The link works for seven days. A sign-up that is not confirmed in that time is deleted. If you ask us to add you, we add your address by hand, keep a note that it was added that way, and may send one message to tell you; it has the same unsubscribe link.</p>
        <h3>Who handles your address</h3>
        <p>The sign-up form talks to a small service that we run on Cloudflare, with its own database. The emails are sent through Resend, an email delivery company. Both act on our instructions and may not use your address for anything else.</p>
        <h3>No tracking in the emails</h3>
        <p>The emails carry no tracking pixels and their links go straight to this site, so we do not know whether you opened an email or which link you pressed.</p>
        <h3>Protection against abuse</h3>
        <p>When the form is sent, <a href="#check">Cloudflare Turnstile</a> checks that a person is using it. We also count sign-up attempts from each network for one hour. The count is kept against a scrambled code made from the network address and a secret key, never against the address itself, and it is deleted within two days.</p>
        <h3>Unsubscribing</h3>
        <p>Every email has an Unsubscribe link, and many mail apps show their own unsubscribe button for our emails. Either one stops the emails at once. We keep the address, marked as unsubscribed, as our record that you asked us to stop, and use it for nothing else. Write to us if you want it erased completely.</p>`],
      ['comments', 'Comments and reactions', html`
        <p>Under each article you can react (Like, Amazed, Sad or Angry), write a comment, reply to a comment and like one. There are no accounts, and the forms never ask for an email address.</p>
        <h3>What we keep for a reaction or a like</h3>
        <p>We keep which reaction it was, the article or comment it belongs to, the time, and a random code that your browser made up. The code holds nothing about you. It lets the page show which reaction is yours.</p>
        <h3>What we keep for a comment</h3>
        <p>We keep the name you typed, the text, the time, the article, the same random code, and a one-way scrambled form of a secret that lets you edit or delete the comment later. Comments are public under the name you chose, so leave out anything private.</p>
        <h3>Your network address</h3>
        <p>With each comment we store a code made from your network address, a secret key and the date. It changes every day and cannot be turned back into an address. It lets us limit how many comments one network can post in an hour and recognise repeated spam. The address itself is never stored.</p>
        <h3>Screening</h3>
        <p>A program inside our own service reads each comment for abusive words, scam wording and contact details, and comments with links are refused. No outside company takes part in this check. A comment that passes is published at once. A comment that is flagged waits until a person has read it, and a copy may be emailed to our editors through Resend so that they can do so. Comments that we hide as spam are kept, hidden, so that the same sender can be recognised.</p>
        <h3>Editing and deleting</h3>
        <p>You can edit a comment for 30 minutes or until someone replies, and delete it at any time from the browser you wrote it in. When you edit, the earlier text is kept with the comment, out of public view, so that our editors can see what changed. If nobody has replied, a deleted comment is removed completely. If it has replies, its text becomes “This comment was deleted.” and the name, both versions of the text and the codes are erased.</p>
        <h3>What your browser keeps</h3>
        <p>Your browser keeps the random code, the name you used last and the secret for each comment you wrote. If you clear your browser data, you can no longer edit or delete those comments yourself. Write to us with the article and the name you used, and we will remove them.</p>
        <h3>Who handles it</h3>
        <p>The service runs on Cloudflare with its own database. Cloudflare processes the data for us and for no other purpose.</p>`],
      ['check', 'The check that you are a person', html`
        <p>The newsletter form and the comment form are protected by Cloudflare Turnstile. It loads when you start to use one of those forms and plays no part in reading a page. Turnstile looks at technical signals from your browser, such as your IP address and browser details, and tells our service whether the form was sent by a person. Cloudflare describes what Turnstile collects and how long it is kept in the ${ext('https://www.cloudflare.com/turnstile-privacy-policy/', 'Turnstile privacy addendum')}.</p>`],
      ...(adsLive ? [['ads', 'Advertising', html`
        <p>The site is paid for in part by advertisements from the advertising ${netWord} ${netNames}. Their code is loaded only after you choose Accept in the cookie notice. If you choose Decline, or make no choice, nothing is loaded from them and nothing about you reaches them.</p>
        <p>Once you accept, your browser fetches the advertisements straight from the ${netWord}. Each one then receives your IP address and the details a browser sends with every request, such as its type, its language, the size of the screen and the address of the page you are reading. It may store cookies or similar data in your browser's local storage, including an identifier that does not name you but lets it recognise your browser again, on this site and on other sites that show its advertisements. It uses these to choose advertisements, to limit how often you see the same one, to count views and clicks and to detect fraud.</p>
        <p>We do not receive that data, and we send the ${netWord} nothing of our own about you: no name, no email address and no comment. What they do with what they collect is set out in ${netPolicies}.</p>
        ${autoFormatsOn() ? html`<p>Some of these advertisements are not part of the page: they can appear over a corner of it or open in a new tab when you click. They follow the same rule and never load before you accept.</p>` : ''}
        ${videoAds ? html`<p>An advertisement may also play before a video in an article, in the same player. It is requested only when you press play, and only if you have accepted. Your browser then fetches the advertisement and its video file from the network and from the advertiser's own servers, and tells them when the advertisement started, how much of it played and whether you skipped it or followed it. To limit how often this happens, the site keeps two small values in your browser, a count for the visit and the time of the last advertisement. They are listed in the <a href="/legal/cookies/#terms">cookie policy</a> and never leave your device.</p>` : ''}
        <p>You can change your mind at any time with the ${choiceLink} link at the foot of every page. A new choice applies from the next page you open. Cookies that a network has already stored stay in your browser until you clear them, and the <a href="/legal/cookies/#manage">cookie policy</a> explains how.</p>`]] : []),
      ['others', 'Content from other services', html`
        <ul>
          <li>Most photographs are served from this site. A small number of cover photographs, mainly on sponge pages, still load from iNaturalist's open-data store, which is hosted by Amazon Web Services. That host receives your IP address when your browser asks for the picture.</li>
          <li>The still pictures of the documentaries on the home page load from YouTube's image server, which receives your IP address. The player loads only when you press play, from YouTube's privacy-enhanced address (youtube-nocookie.com). From then on ${ext('https://policies.google.com/privacy', 'Google\'s privacy policy')} applies to what the player does.</li>
          <li>Our short videos are files on this site and contact nobody else. The Follow on TikTok button opens TikTok, where TikTok's own policy applies.</li>
          <li>The Facebook, Threads and WhatsApp share buttons are ordinary links. Nothing is loaded from those companies unless you press one.</li>
          <li>Articles link to outside sources such as the IUCN Red List and Wikipedia. Those sites follow their own policies.</li>
        </ul>`],
      ['basis', 'The legal grounds we rely on', html`
        <p>Where the General Data Protection Regulation of the EU or the UK applies, it asks us to name a legal ground for each use of personal data.</p>
        ${table(['Use', 'Legal ground'], [
          ['Delivering the site and protecting it from attacks', 'Our legitimate interest in running a working, secure website'],
          ['Counting visits and readers without cookies', 'Our legitimate interest in knowing what is read'],
          ['Answering your email', 'Our legitimate interest in answering people who write to us'],
          ['Sending the newsletter', 'Your consent, given when you confirm your address. You can withdraw it at any time with the Unsubscribe link'],
          ['Publishing your comment or reaction', 'Your consent, given when you send it. You can withdraw it by deleting the comment or taking the reaction back'],
          ['The human check, the scrambled network code and comment screening', 'Our legitimate interest in keeping the forms free of spam and abuse'],
          ...(adsLive ? [['Showing network advertisements', 'Your consent, given in the cookie notice. You can withdraw it with the Cookie choices link at the foot of every page']] : []),
        ])}`],
      ['recipients', 'Who receives the data', html`
        <p>Two companies help us run the site, and each handles data only on our instructions:</p>
        <ul>
          <li>Cloudflare provides hosting and delivery, the visitor counts, the human check, and the servers and databases of the newsletter and comment services.</li>
          <li>Resend sends the newsletter emails and the notices that tell our editors a comment is waiting for review.</li>
        </ul>
        ${adsLive ? html`<p>We do not sell personal data, and we do not give what we hold (emails, newsletter addresses, comments) to advertisers or data brokers. The advertising ${netWord} described <a href="#ads">above</a> collect their own data directly from your browser, and only if you accept. We would hand data to an authority only if the law required us to.</p>` : html`<p>We do not sell personal data, and we do not give it to advertisers or data brokers. We would hand data to an authority only if the law required us to.</p>`}`],
      ['transfers', 'Where the data is processed', html`
        <p>Cloudflare and Resend are based in the United States and run servers in many countries, so your data may be processed outside the country you live in. Both companies state that they take part in the EU-US Data Privacy Framework and offer the European Commission's standard contractual clauses for data that leaves Europe (${ext('https://www.cloudflare.com/gdpr/introduction/', 'Cloudflare and the GDPR')}, ${ext('https://resend.com/security/gdpr', 'Resend and the GDPR')}).</p>`],
      ['retention', 'How long we keep it', html`
        ${table(['What', 'How long'], [
          ['A newsletter sign-up that was never confirmed', 'Deleted after 7 days'],
          ['A confirmed newsletter address', 'Until you unsubscribe'],
          ['An unsubscribed address', 'Kept, marked as unsubscribed, until you ask us to erase it'],
          ['Counts of sign-up attempts', 'Deleted within two days'],
          ['A comment, with its name and codes', 'Until you delete it, we remove it, or you ask us to remove it'],
          ['Reactions and likes', 'Until you take them back or ask us to remove them'],
          ['Counters that limit how often a network can comment or react', 'They expire within about a day and are cleared daily'],
          ['Page views', 'Numbers only: per page until the day ends, then one total for the day'],
          ['The scrambled code of a reader on the site', 'Deleted after the day ends; only the number of readers is kept'],
          ['Technical logs of requests to the newsletter and comment services', 'Kept by Cloudflare for up to seven days'],
          ['Emails you send us', 'As long as we need them to deal with your request'],
          ['Anything stored on your own device', 'Until you clear it in your browser'],
        ])}`],
      ['rights', 'Your rights and choices', html`
        <p>You can do most things yourself. Unsubscribe with the link in any of our emails. Delete your own comment on the page. Take back a reaction by pressing it again. Clear what is stored on your device in your browser's settings.</p>
        <p>You can also ask us to:</p>
        <ul>
          <li>tell you what we hold about you and give you a copy;</li>
          <li>correct it;</li>
          <li>delete it;</li>
          <li>stop or limit a use that you object to;</li>
          <li>give it to you in a form you can take elsewhere.</li>
        </ul>
        <p>Write to <a href="${mail('Privacy request')}">${site.email}</a>, wherever you live. We may ask a question first to be sure the data is yours: for a comment, the article and the name used; for the newsletter, a message from the subscribed address. We answer within the time the law allows, which under the GDPR is one month. If our answer does not satisfy you, you can complain to the data protection authority of the country where you live.</p>`],
      ['children', 'Children', html`
        <p>The site is written for a general audience and is not directed at children. We do not ask anyone's age, and we do not knowingly collect personal information from children under 13. If you believe a child has put personal details in a comment, write to us and we will remove them.</p>`],
      ['security', 'Security', html`
        <p>The site and its services are reached over encrypted connections (HTTPS). The services store as little as they can. There are no passwords, because there are no accounts. Network addresses are never stored in readable form. The secret that controls a comment is kept only in a one-way scrambled form. No system is perfectly secure, so please do not put sensitive personal information in a comment or an email to us.</p>`],
      ['changes', 'Changes to this policy', html`
        <p>When the site changes what it collects or who handles it, this page changes with it and the date at the top is updated.</p>`],
    ])}
    ${contactBox}`));

  out.push(legal('/legal/terms/', 'Terms of service', 'The rules for using Wildlife Universe.', html`
    <p>These terms are the agreement between you and ${site.name} for your use of ${HOST}. If anything in them is unclear, ask us at <a href="${mail()}">${site.email}</a>.</p>
    ${numbered([
      ['agree', 'Agreeing to these terms', html`
        <p>By using the site you agree to these terms and to the <a href="/legal/privacy/">privacy policy</a>. If you do not agree, please do not use the site.</p>`],
      ['service', 'What the site offers', html`
        <p>${site.name} publishes articles about wild animals and plants for general information and education. The articles are free to read and need no account. We may add to the site, change it or remove parts of it at any time.</p>`],
      ['content', 'Our articles and what you may do with them', html`
        <p>The articles and original graphics on the site belong to ${site.name}. You are welcome to read them, link to them and share those links.</p>
        <p>You may quote short excerpts if you credit ${site.name} and link to the original article. The “Cite this article” block under each article gives a citation you can copy.</p>
        <p>You need our written permission to republish whole articles, to copy the site with automated tools, or to use our content to train commercial AI systems. Write to <a href="${mail('Permission request')}">${site.email}</a> and tell us what you would like to use and where.</p>`],
      ['photos', 'Photographs and other people\'s work', html`
        <p>Most photographs on the site belong to their photographers and are used under free licences from Wikimedia Commons, Flickr and iNaturalist. Each keeps the licence listed on our <a href="/credits/">credits page</a>. That licence decides what you may do with the photograph, and these terms do not change it. If you want to reuse a photograph, follow the link in its credit to the original and apply the terms you find there.</p>
        <p>Pictures marked “AI-generated illustration” were created with AI tools and are not photographs.</p>`],
      ['comments', 'Comments and reactions', html`
        <p>You can react to an article and comment on it without an account. A name has 2 to 50 characters and a comment has 3 to 1,500. You can edit a comment for 30 minutes or until someone replies, and delete it at any time from the browser you wrote it in.</p>
        <p>When you comment, please do not post:</p>
        <ul>
          <li>abuse, threats, harassment or hatred aimed at a person or a group;</li>
          <li>spam, advertising or scams. Links are refused, in a comment and in a name;</li>
          <li>private information about anyone, including phone numbers, addresses and email addresses;</li>
          <li>a name that pretends to be someone else or to be our editorial team;</li>
          <li>text that someone else owns and that you have no right to post;</li>
          <li>anything unlawful, or anything that encourages harm to people or to wildlife.</li>
        </ul>
        <p>Every comment is screened automatically. Most are published at once, and some are held until a person has read them. We may hide or remove a comment that breaks these rules, and we may limit how often one network can post. We are not obliged to publish any comment.</p>
        <p>Your comment stays yours. By posting it you allow us to show it on the site, free of charge, for as long as it remains there. You are responsible for what you write. The <a href="/legal/privacy/#comments">privacy policy</a> explains what is stored with a comment.</p>`],
      ['newsletter', 'The newsletter', html`
        <p>The email newsletter is optional and free. It starts only after you confirm your address, and every email has an Unsubscribe link. The <a href="/legal/privacy/#newsletter">privacy policy</a> explains how your address is handled.</p>`],
      ['use', 'Fair use of the site', html`
        <p>Please use the site in a way that leaves it working for everyone else. In particular, do not:</p>
        <ul>
          <li>attack the site or its services, or try to get into parts that are not public;</li>
          <li>send automated requests in a volume that slows the site down;</li>
          <li>get around the limits or the human check on the newsletter and comment forms;</li>
          <li>present our articles as your own work.</li>
        </ul>`],
      ['accuracy', 'Accuracy and nature advice', html`
        <p>We work to keep information accurate (see the <a href="/legal/fact-checking/">fact-checking policy</a>), but articles are general information. They are not professional advice, and knowledge about a species can change after an article is written. Wildlife can be dangerous. Follow local guidance, park rules and professional advice when you meet animals, plants or wild places.</p>`],
      ['health', 'Health and safety information', html`
        <p>Where an article mentions how people have used a plant or animal for food, medicine or in other ways, that is general information and not medical advice. Do not use a plant or plant product for your health, or eat a wild plant or fungus, without advice from a doctor or pharmacist and a reliable identification. Some plants are poisonous.</p>`],
      ['travel', 'Travel information', html`
        <p>Stories about wildlife travel describe places, seasons and ways of seeing animals in general terms. Prices, rules, opening times, permits and conditions on the ground change. Check with the park authority and the operator you plan to use before you book or set out, and follow their safety instructions.</p>`],
      ['links', 'Links to other sites', html`
        <p>Links to other sites are there for your convenience. We do not control those sites and are not responsible for their content or their privacy practices.</p>`],
      ['copyright', 'Copyright complaints', html`
        <p>We credit the work of others and use it under its licence. If you believe something on the site infringes your copyright, email <a href="${mail('Copyright notice')}">${site.email}</a> with:</p>
        <ol>
          <li>your name and how to reach you;</li>
          <li>the work you say has been copied, or a link to it;</li>
          <li>the address of the page on our site and a description of the material, so that we can find it;</li>
          <li>a statement that you believe in good faith that the use is not allowed by the copyright owner, its agent or the law;</li>
          <li>a statement that the information in your notice is accurate and that you are the owner or are authorised to act for the owner;</li>
          <li>your signature, which can be your typed name.</li>
        </ol>
        <p>We review each notice and remove or correct material that infringes. If the notice concerns a reader's comment, that reader can write to us with their reasons for believing it should stay.</p>
        <p>If the problem is a credit that is wrong or missing, tell us the page and the picture and we will correct it.</p>`],
      ['liability', 'Disclaimer and limit of liability', html`
        <p>The site is provided “as is”, without warranties of any kind. To the fullest extent the law allows, ${site.name} is not liable for indirect or consequential loss arising from your use of the site.</p>
        <p>Nothing in these terms removes a right that the law of your country gives you as a consumer and that cannot be given up by agreement.</p>`],
      ['changes', 'Changes to the site and to these terms', html`
        <p>We may update these terms or change the site at any time. The date at the top of this page shows when the terms last changed. Continued use means you accept the changes.</p>`],
      ['law', 'Governing law', html`
        <p>These terms are governed by the laws that apply in the operator's jurisdiction. If a court finds that part of these terms cannot be enforced, the rest still applies.</p>`],
    ])}
    ${contactBox}`));

  out.push(legal('/legal/cookies/', 'Cookie policy', 'What this site stores on your device, and what it does not.', html`
    ${numbered([
      ['short', 'The short answer', html`
        ${adsLive ? html`<p>${site.name} sets no cookies of its own. A few features keep small pieces of information in your browser so that they work on your next visit, and the browser keeps copies of pages so that you can read them without a connection. None of that is used for advertising, and none of it follows you to other sites.</p>
        <p>Advertisements are separate. If you accept them in the cookie notice, the advertising ${netWord} ${netNames} may store cookies and similar data of their own and can recognise your browser on other sites. If you decline, nothing of theirs is loaded.</p>` : html`<p>${site.name} sets no cookies. A few features keep small pieces of information in your browser so that they work on your next visit, and the browser keeps copies of pages so that you can read them without a connection. None of it is used for advertising, and none of it follows you to other sites.</p>`}`],
      ['terms', 'Cookies, local storage and cache storage', html`
        <p>A cookie is a small piece of text that a website places in your browser and that the browser sends back with every later request to that site. Local storage is a similar feature with one difference: what a site keeps there stays in the browser and is not sent with each request. Cache storage holds copies of files, such as pages and pictures, so that they do not have to be downloaded again.</p>`],
      ['stored', 'What this site stores on your device', html`
        ${table(['Name', 'Kind', 'What it holds', 'When it appears'], [
          ['wu-theme', 'Local storage', 'Your choice of the light or the dark theme', 'When you press the theme button'],
          ['wu-listen-rate', 'Local storage', 'The reading speed you chose for Listen', 'When you change the speed'],
          ['wu-uncounted', 'Local storage', 'That this browser is left out of our own counts of readers and page views', 'Only when you open a page with #stats-off at the end of its address'],
          ['wu_cid', 'Local storage', 'A random code that tells the comment service which reactions and likes are yours. It holds nothing about you', 'The first time you react, like or comment'],
          ['wu_name', 'Local storage', 'The name you last used on a comment, so that you do not have to type it again', 'When you post a comment'],
          ['wu_mine', 'Local storage', 'The secret for each comment you wrote, which lets you edit or delete it', 'When you post a comment'],
          ...(adsLive ? [['wu-cookie-consent', 'Local storage', 'Your answer to the cookie notice: accepted or rejected', 'When you press Accept or Decline']] : []),
          ...(videoAds ? [
            [VIDEO_VISIT_KEY, 'Session storage', 'How many advertisements have played before a video during this visit, so that there are not too many. It goes when you close the tab', 'When an advertisement plays before a video, which needs your Accept'],
            [VIDEO_LAST_KEY, 'Local storage', 'The time the last advertisement played before a video, so that the next one waits', 'When an advertisement plays before a video, which needs your Accept'],
          ] : []),
          ['wu-assets, wu-pages, wu-img and wu-data, each followed by a version number', 'Cache storage', 'Copies of the site\'s files, the pages you opened, their pictures and the list of articles that search uses', 'As you browse'],
        ])}
        <p>${videoAds ? html`All of these stay until you clear them, except ${VIDEO_VISIT_KEY}, which goes when you close the tab.` : 'All of these stay until you clear them.'} The three comment values are sent to our comment service only when you react, like, comment, edit or delete, as the <a href="/legal/privacy/#comments">privacy policy</a> describes. ${adsLive ? `The theme, the reading speed, your answer to the cookie notice${videoAds ? ', the two advertisement values' : ''}` : 'The theme, the reading speed'} and the cached copies never leave your device.</p>`],
      adsLive ? ['choice', 'The cookie notice and your choice', html`
        <p>European rules ask a site for your consent before it stores anything on your device that is not needed for a service you asked for. Each item in the table belongs to a feature you used or a choice you made: a theme you picked, a speed you set, a comment you wrote, a page you opened. Our visitor counting keeps nothing on your device at all.</p>
        <p>Advertising is different, so the site asks first. The first time you open a page that carries advertisements, a notice offers Accept and Decline. Nothing is loaded from an advertising network before you press Accept, and the site works the same if you decline. To change your answer, use the ${choiceLink} link here or at the foot of any page. The new answer applies from the next page you open.</p>`] : ['banner', 'Why there is no cookie banner', html`
        <p>European rules ask a site for your consent before it stores anything on your device that is not needed for a service you asked for. Each item in the table belongs to a feature you used: a theme you picked, a speed you set, a comment you wrote, a page you opened. Nothing is stored for statistics or advertising, and our visitor counting keeps nothing on your device at all. For that reason the site does not interrupt you with a consent banner.</p>`],
      ['others', 'Storage by other companies', html`
        <ul>
          <li>When you use the newsletter form or the comment form, a check from Cloudflare, called Turnstile, runs in a small frame to tell people from automated programs. Anything it stores while it runs belongs to Cloudflare and is described in the ${ext('https://www.cloudflare.com/turnstile-privacy-policy/', 'Turnstile privacy addendum')}.</li>
          <li>If you press play on a documentary, the player loads from YouTube's privacy-enhanced address (youtube-nocookie.com). YouTube may store its own data in your browser once the player runs. Nothing is loaded from the player before you press play.</li>
          <li>A few photographs load from iNaturalist's open-data store, and the documentary stills load from YouTube's image server. These are plain requests for a picture, and in our checks they set no cookies.</li>
          ${adsLive ? html`<li>If you accepted advertisements, the advertising ${netWord} ${netNames} store cookies and similar data of their own when their advertisements load. We cannot read them, and we cannot list them here because the ${netWord} choose and change them. See ${netPolicies}.</li>` : ''}
        </ul>`],
      ['manage', 'Seeing and clearing what is stored', html`
        <p>Every browser lets you see and delete what a site has stored. Look in its settings under privacy or site data, choose ${HOST} and clear it. You can also block storage for the site, and the pages will still open.</p>
        <p>Clearing has these effects:</p>
        <ul>
          <li>the theme goes back to light and Listen goes back to normal speed;</li>
          <li>the offline copies are removed and are downloaded again as you browse;</li>
          ${adsLive ? html`<li>the site asks you again whether you accept advertisements;</li>` : ''}
          <li>the page no longer knows which reactions and comments are yours, so you cannot edit or delete your earlier comments from that browser. Write to us with the article and the name you used, and we will remove them for you.</li>
        </ul>`],
      ['changes', 'Changes', html`
        <p>If a new feature needs to store something on your device, it is added to the table above and the date at the top of this page changes.</p>`],
    ])}
    ${contactBox}`));

  out.push(legal('/legal/eeat/', 'Editorial policy', 'How articles are written, checked, illustrated and corrected.', html`
    ${numbered([
      ['mission', 'Mission', html`
        <p>We want the natural world to be understandable and worth protecting. Every editorial decision serves the reader first.</p>`],
      ['publish', 'What we publish', html`
        <p>The site has two kinds of article. Species profiles describe one animal or plant and are grouped into Animals, Plants, Birds, Insects and Invertebrates. Stories, in Posts, cover conservation, wildlife travel and questions readers ask about nature.</p>
        <p>A profile covers classification, appearance, habitat and range, behaviour, diet, reproduction, the species' place in its ecosystem, threats and conservation, and its history with people. It ends with its sources.</p>`],
      ['sources', 'Sources', html`
        <ul>
          <li>Species details are checked against public references such as the IUCN Red List, GBIF and Wikipedia.</li>
          <li>Species profiles list their references at the end of the article, so you can look them up yourself.</li>
          <li>Links inside an article lead to other ${site.name} articles on the species and topics it mentions.</li>
          <li>Where a reference and an article disagree, we follow the reference and correct the article.</li>
        </ul>
        <p>The <a href="/legal/fact-checking/">fact-checking policy</a> says what is checked and which source is preferred when sources disagree.</p>`],
      ['byline', 'Bylines and responsibility', html`
        <p>Articles are published under the ${site.byline} byline. Individual writers are not named. The editorial team is responsible for everything published under that byline, whoever drafted it and whatever tools were used.</p>`],
      ['ai', 'Original content and AI', html`
        <p>Drafting tools, including AI assistance, may be used in writing an article, but never as a source. A fact in an article has to be supported by the references listed at its end, and it is checked as the <a href="/legal/fact-checking/">fact-checking policy</a> describes.</p>
        <p>Illustrations generated with AI carry the label “AI-generated illustration” and are never presented as photographs.</p>`],
      ['images', 'Images', html`
        <p>Photographs are our own, licensed, or used under their published terms with credit. The <a href="/credits/">credits page</a> names the photographer and the licence of each photograph, article by article, and links to the original. Some headers show an animal cut out from its photograph. A cut-out is an adaptation, and it keeps the licence of the photograph it came from.</p>
        <p>The cover of a species profile is meant to show that species. Where no freely licensed photograph of it exists, the cover shows a close relative. A note at the start of the article says which animal is in the picture, and so does its entry on the credits page.</p>
        <p>We do not stage harmful wildlife interactions.</p>`],
      ['independence', 'Independence', html`
        <p>Advertisers and partners have no influence over coverage. Sponsored content is labelled and kept separate from editorial articles. The rules are set out on the <a href="/advertise/">advertising page</a>.</p>`],
      ['care', 'Health, safety and travel', html`
        <p>Some articles mention plants that people have eaten or used as medicine, animals that can injure people, and places to see wildlife. We write these parts as general information and say so. They do not replace a doctor's advice, a reliable identification of a plant, or the instructions of a park authority or guide. The <a href="/legal/terms/">terms of service</a> say the same in more detail.</p>`],
      ['dates', 'Dates and updates', html`
        <p>Every article shows the date it was published. When an article is changed later, it also shows the date it was last updated.</p>`],
      ['corrections', 'Corrections', html`
        <p>When we get something wrong, we fix the article. Every article ends with an “Email us a correction” link, or you can write to <a href="${mail()}">${site.email}</a> with the address of the article and the claim in question. The <a href="/legal/fact-checking/#report">fact-checking policy</a> describes what happens next.</p>`],
      ['comments', 'Comments', html`
        <p>Readers can comment under articles. Comments are the views of the people who wrote them. They are screened automatically, some are read by a person before they appear, and the team replies under a Team label. The rules for comments are in the <a href="/legal/terms/#comments">terms of service</a>.</p>`],
    ])}
    ${contactBox}`));

  out.push(legal('/legal/fact-checking/', 'Fact-checking policy', 'What is checked, which source we follow, and how to report a mistake.', html`
    ${numbered([
      ['why', 'Why it matters', html`
        <p>Misinformation about wildlife fuels fear, bad policy and harm to species. We check what we publish and fix what readers show us is wrong.</p>`],
      ['what', 'What we check', html`
        <p>Species facts are checked against public references. In a profile that means:</p>
        <ul>
          <li>the scientific name and the classification;</li>
          <li>appearance, including sizes and weights;</li>
          <li>range and habitat;</li>
          <li>behaviour, diet and reproduction;</li>
          <li>conservation status and the threats behind it.</li>
        </ul>
        <p>Each species profile lists its references at the end.</p>`],
      ['references', 'The references we use', html`
        <p>The IUCN Red List is the reference for conservation status. GBIF and Wikipedia are used for names, ranges and general facts.</p>`],
      ['wins', 'Which source wins', html`
        <p>When sources disagree, we prefer the IUCN Red List and other scientific bodies over general references, and the newer assessment over the older one.</p>`],
      ['status', 'Conservation status', html`
        <p>The IUCN Red List places each species it has assessed in one category. From most to least serious, the categories are Extinct (EX), Extinct in the Wild (EW), Critically Endangered (CR), Endangered (EN), Vulnerable (VU), Near Threatened (NT) and Least Concern (LC). The three in the middle, CR, EN and VU, are the ones the IUCN calls threatened. Data Deficient (DD) means there is too little information to judge, and Not Evaluated (NE) means the species has not been assessed.</p>
        <p>A profile shows the category we found when the article was last checked. The IUCN reassesses species, so a category can change after that. For a decision that depends on the current status, look the species up on the ${ext('https://www.iucnredlist.org/', 'IUCN Red List')} itself. Our <a href="/redlist/">Red List page</a> gathers the profiles that carry a status.</p>`],
      ['uncertainty', 'Uncertainty', html`
        <p>Where the science is unsettled we say so. Estimates appear as estimates, with ranges.</p>`],
      ['pictures', 'Photographs', html`
        <p>Cover photographs are chosen from sources that name the species shown. If you believe a photograph shows the wrong species, tell us, with the page it is on. Where a cover shows a close relative because no freely licensed photograph of the species exists, a note at the start of the article says so.</p>`],
      ['report', 'Reporting a mistake', html`
        <p>If an error slips through, we correct the article. Send suspected errors to <a href="${mail('Correction')}">${site.email}</a> with the article title and the claim in question. A source that shows the correct fact helps. The “Email us a correction” link at the end of every article opens a message with the title already filled in.</p>
        <p>We check the claim against the references above. If the article is wrong, we correct it, and the article then shows the date it was last updated.</p>`],
      ['limits', 'The limits of this policy', html`
        <p>A checked article is still general information. It does not replace professional advice, and it can fall behind when new research is published. The <a href="/legal/terms/">terms of service</a> explain this for health, safety and travel in particular.</p>`],
    ])}
    ${contactBox}`));

  // credits
  const USED_FOR = { elephants: 'Africa (home page)', lions: 'Serengeti (home page)', kingfisher: 'Birds (home page and Birds section)', flamingos: 'Birds (category card)', protea: 'Plants (home page and Plants section)', 'sections/site-search': 'Search page', 'sections/site-latest': 'Latest articles', follow: 'Follow along (home page)' };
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
      <h2>More</h2><ul><li><a href="/redlist/">IUCN Red List</a></li><li><a href="/latest/">Latest articles</a></li><li><a href="/search/">Search</a></li><li><a href="/about/">About</a></li><li><a href="/team/">Editorial team</a></li><li><a href="/contact/">Contact</a></li><li><a href="/advertise/">Advertise</a></li><li><a href="/credits/">Photo credits</a></li><li><a href="/rss.xml">RSS feed</a></li></ul>
      <h2>Legal</h2><ul><li><a href="/legal/privacy/">Privacy policy</a></li><li><a href="/legal/terms/">Terms of service</a></li><li><a href="/legal/cookies/">Cookie policy</a></li><li><a href="/legal/eeat/">Editorial policy</a></li><li><a href="/legal/fact-checking/">Fact-checking policy</a></li></ul>`,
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
