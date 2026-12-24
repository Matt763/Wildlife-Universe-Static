// The ads manager on this site: the "ads" key of content/site.json (Adsterra and Adcash; written by the admin app).
// The rules and the checks are the shared files ads-config.mjs and ads-render.mjs, the browser side is src/js/ads.js; all three
// are byte-identical copies of the Mayobe Bros site's files (tools/tests/ads-shared.json pins them).
//
// With ads off, nothing here prints anything: every page is exactly what it was before the ads manager existed.
// The setting is read when a page is made, not when this file loads, so a test can change site.ads between two pages.
import { site } from './data.mjs';
import { raw } from './html.mjs';
import { adsPlan, adNetworks, videoAdsOn } from './ads-render.mjs';

// The reader's answer to the cookie notice: 'accepted' or 'rejected', in local storage.
export const CONSENT_KEY = 'wu-cookie-consent';
// Video adverts (src/js/ads-video.js) keep two counts, written only when an advert has played, which needs the reader's Accept:
// how many this visit has shown (session storage) and when the last one was (local storage).
export const VIDEO_VISIT_KEY = 'wu-ad-video-visit';
export const VIDEO_LAST_KEY = 'wu-ad-video-last';
// The videos that may get an advert: a video of the site's own in an article (src/lib/post-video.mjs). Never a YouTube film.
export const VIDEO_SELECTOR = '.wu-video video';
export const COOKIE_PAGE = '/legal/cookies/';
export const PRIVACY_PAGE = '/legal/privacy/';
// These two pages load the script even without an ad on them, so the choice can be changed where it is explained.
const NOTICE_PAGES = [COOKIE_PAGE, PRIVACY_PAGE];

// The networks the site loads, in the order the legal pages name them; [] while ads are off.
export const adNetworkNames = () => adNetworks(site.ads);
export const adsLive = () => adNetworkNames().length > 0;
export const videoAdsLive = () => videoAdsOn(site.ads);
export const autoFormatsOn = () => adsLive() && Object.values(site.ads.auto).some((a) => a && a.on === true && a.tag);

// One page's plan. kind is 'post', 'home', 'listing', 'page' or 'legal'; anything else (search, 404, the newsletter page) gets no ads.
export const adsFor = (kind) => adsPlan(site.ads, kind);
// The empty, hidden slot of one placement, or nothing.
export const adSlot = (plan, name) => raw(plan ? plan.slot(name) : '');

// A page with a video advert needs the banner script too: it is the one that shows the cookie notice.
const wanted = (plan, path) => (plan && (plan.active || plan.videoActive)) || (NOTICE_PAGES.includes(path) && adsLive());
// build.mjs replaces __ADSCSS__, __ADSJS__ and __ADSVIDEOJS__ with the hashed files, which it writes only while they are used.
export const adsHead = (plan, path) => raw(wanted(plan, path) ? '<link rel="stylesheet" href="__ADSCSS__">' : '');
export const adsScript = (plan, path) => raw(wanted(plan, path)
  ? `<script src="__ADSJS__" defer data-consent-key="${CONSENT_KEY}" data-notice data-cookie-href="${COOKIE_PAGE}" data-privacy-href="${PRIVACY_PAGE}"${plan ? plan.autoAttrs() : ''}></script>${plan && plan.videoActive
    ? `<script src="__ADSVIDEOJS__" defer data-consent-key="${CONSENT_KEY}" data-videos="${VIDEO_SELECTOR}" data-visit-key="${VIDEO_VISIT_KEY}" data-last-key="${VIDEO_LAST_KEY}"${plan.videoAttrs()}></script>` : ''}` : '');
