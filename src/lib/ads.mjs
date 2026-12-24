// The ads manager on this site: the "ads" key of content/site.json (Adsterra and Adcash; written by the admin app).
// The rules and the checks are the shared files ads-config.mjs and ads-render.mjs, the browser side is src/js/ads.js; all three
// are byte-identical copies of the Mayobe Bros site's files (tools/tests/ads-shared.json pins them).
//
// With ads off, nothing here prints anything: every page is exactly what it was before the ads manager existed.
// The setting is read when a page is made, not when this file loads, so a test can change site.ads between two pages.
import { site } from './data.mjs';
import { raw } from './html.mjs';
import { adsPlan, adNetworks } from './ads-render.mjs';

// The reader's answer to the cookie notice: 'accepted' or 'rejected', in local storage. The only thing the ads manager stores.
export const CONSENT_KEY = 'wu-cookie-consent';
export const COOKIE_PAGE = '/legal/cookies/';
export const PRIVACY_PAGE = '/legal/privacy/';
// These two pages load the script even without an ad on them, so the choice can be changed where it is explained.
const NOTICE_PAGES = [COOKIE_PAGE, PRIVACY_PAGE];

// The networks the site loads, in the order the legal pages name them; [] while ads are off.
export const adNetworkNames = () => adNetworks(site.ads);
export const adsLive = () => adNetworkNames().length > 0;
export const autoFormatsOn = () => adsLive() && Object.values(site.ads.auto).some((a) => a && a.on === true && a.tag);

// One page's plan. kind is 'post', 'home', 'listing', 'page' or 'legal'; anything else (search, 404, the newsletter page) gets no ads.
export const adsFor = (kind) => adsPlan(site.ads, kind);
// The empty, hidden slot of one placement, or nothing.
export const adSlot = (plan, name) => raw(plan ? plan.slot(name) : '');

const wanted = (plan, path) => (plan && plan.active) || (NOTICE_PAGES.includes(path) && adsLive());
// build.mjs replaces __ADSCSS__ and __ADSJS__ with the hashed files, which it writes only while ads are on.
export const adsHead = (plan, path) => raw(wanted(plan, path) ? '<link rel="stylesheet" href="__ADSCSS__">' : '');
export const adsScript = (plan, path) => raw(wanted(plan, path)
  ? `<script src="__ADSJS__" defer data-consent-key="${CONSENT_KEY}" data-notice data-cookie-href="${COOKIE_PAGE}" data-privacy-href="${PRIVACY_PAGE}"${plan ? plan.autoAttrs() : ''}></script>` : '');
