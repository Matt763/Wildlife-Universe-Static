// Sending through Resend (https://resend.com) and the three emails: confirm, welcome, new articles.
// No tracking pixels and no tracked links: every link goes straight to the site.
import { esc } from './util.js';

const API = 'https://api.resend.com';

export async function send(env, mail, key) {
  if (!env.RESEND_API_KEY) return false;
  const r = await fetch(`${API}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
    body: JSON.stringify({ from: env.MAIL_FROM, reply_to: env.REPLY_TO || undefined, ...mail }),
  });
  return r.ok;
}

// up to 100 emails in one request (one Worker subrequest)
export async function sendBatch(env, mails, key) {
  if (!env.RESEND_API_KEY || !mails.length) return false;
  const r = await fetch(`${API}/emails/batch`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) },
    body: JSON.stringify(mails.map((m) => ({ from: env.MAIL_FROM, reply_to: env.REPLY_TO || undefined, ...m }))),
  });
  return r.ok;
}

// The site's colours (2026-12-22): the accent green #080 for buttons, links and labels, the warm paper and ink of the reading area,
// the dark ink of the header. No gold.
const INK = '#1f1b16', SOFT = '#3d362e', MUTED = '#5e554a', BRAND = '#008800', BG = '#f1ede5', CARD = '#fdfcf9', LINE = '#e8e3d9', HEAD = '#14261c';

function frame(env, { preheader, body, foot }) {
  const site = env.SITE_ORIGIN;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Wildlife Universe</title></head>
<body style="margin:0;padding:0;background:${BG};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${BG};">${esc(preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${CARD};border-radius:14px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;color:${INK};">
<tr><td style="background:${HEAD};padding:18px 24px;"><a href="${site}/" style="text-decoration:none;"><img src="${site}/img/icon-192.png" width="36" height="36" alt="" style="vertical-align:middle;border:0;border-radius:50%;"><span style="vertical-align:middle;margin-left:10px;font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#ffffff;">Wildlife <span style="color:${BRAND};">Universe</span></span></a></td></tr>
<tr><td style="padding:28px 24px 8px 24px;font-size:16px;line-height:1.55;">${body}</td></tr>
<tr><td style="padding:20px 24px 26px 24px;font-size:12.5px;line-height:1.5;color:${MUTED};border-top:1px solid ${LINE};">${foot}</td></tr>
</table></td></tr></table></body></html>`;
}

const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="background:${BRAND};border-radius:999px;"><a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;

// byTeam: the reader did not sign up on the site, so the footer does not say they did
const footFor = (env, unsub, byTeam = false) => `You are getting this because ${byTeam ? 'your address was added to the list of' : 'you subscribed at'} ${esc(env.SITE_ORIGIN.replace('https://', ''))}. ${unsub ? `<a href="${esc(unsub)}" style="color:${MUTED};text-decoration:underline;">Unsubscribe</a> at any time. ` : ''}Questions? Reply to this email.`;

export function confirmMail(env, to, link) {
  const text = `Confirm your subscription to Wildlife Universe\n\nOpen this link to confirm that ${to} should get an email when new articles are published:\n${link}\n\nThe link works for 7 days. If you did not ask for this, ignore this email and nothing will be sent.\n`;
  const body = `<h1 style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:24px;line-height:1.25;">Confirm your subscription</h1>
<p style="margin:0 0 6px 0;">Press the button to confirm that <strong>${esc(to)}</strong> should get an email when new Wildlife Universe articles are published.</p>${button(link, 'Confirm subscription')}
<p style="margin:0 0 14px 0;font-size:14px;color:${MUTED};">The link works for 7 days. If you did not ask for this, ignore this email and nothing will be sent.</p>`;
  return { to, subject: 'Confirm your Wildlife Universe subscription', html: frame(env, { preheader: 'One tap to confirm your subscription.', body, foot: footFor(env, '') }), text };
}

// byTeam: the team put the address on the list by hand (the admin app) and its owner confirmed nothing, so the first sentence says that
// instead of thanking for a confirmation. Everything else, the unsubscribe link and the one-click headers included, is the same email.
export function welcomeMail(env, to, unsub, byTeam = false) {
  const first = byTeam ? 'The Wildlife Universe team added this address to the list.' : 'Thanks for confirming.';
  const text = `You are subscribed\n\n${first} We will email you when new articles go up on Wildlife Universe, at most once a day and only when there is something new.\n\nRead the latest: ${env.SITE_ORIGIN}/latest/\n\nUnsubscribe any time: ${unsub}\n`;
  const body = `<h1 style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:24px;line-height:1.25;">You are subscribed</h1>
<p style="margin:0 0 6px 0;">${first} We will email you when new articles go up on Wildlife Universe, at most once a day and only when there is something new.</p>${button(`${env.SITE_ORIGIN}/latest/`, 'Read the latest articles')}`;
  return { to, subject: 'You are subscribed to Wildlife Universe', html: frame(env, { preheader: 'New articles will reach you by email.', body, foot: footFor(env, unsub, byTeam) }), text, headers: listHeaders(env, unsub) };
}

export const listHeaders = (env, unsub) => {
  const oneClick = unsub.replace(`${env.SITE_ORIGIN}/newsletter/#u=`, `${env.API_ORIGIN}/v1/unsubscribe?t=`);
  return { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
};

// items: [{ title, link, description, image, category }], extra = how many more articles are only counted
export function digestMail(env, to, unsub, items, extra) {
  const n = items.length + extra;
  const subject = n === 1 ? `New on Wildlife Universe: ${items[0].title}` : `New on Wildlife Universe: ${items[0].title} and ${n - 1} more`;
  const cards = items.map((it) => `<tr><td style="padding:0 0 26px 0;">
${it.image ? `<a href="${esc(it.link)}"><img src="${esc(it.image)}" width="512" alt="" style="display:block;width:100%;max-width:512px;height:auto;border:0;border-radius:10px;"></a>` : ''}
${it.category ? `<p style="margin:12px 0 2px 0;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${BRAND};font-weight:bold;">${esc(it.category)}</p>` : ''}
<h2 style="margin:${it.category ? 0 : 12}px 0 6px 0;font-family:Georgia,serif;font-size:21px;line-height:1.25;"><a href="${esc(it.link)}" style="color:${INK};text-decoration:none;">${esc(it.title)}</a></h2>
<p style="margin:0 0 8px 0;font-size:15px;color:${SOFT};">${esc(it.description)}</p>
<a href="${esc(it.link)}" style="font-size:14px;font-weight:bold;color:${BRAND};text-decoration:none;">Read the article &rarr;</a></td></tr>`).join('');
  const more = extra > 0 ? `<p style="margin:0 0 4px 0;">And ${extra} more new ${extra === 1 ? 'article' : 'articles'} on the site.</p>${button(`${env.SITE_ORIGIN}/latest/`, 'See everything new')}` : '';
  const body = `<h1 style="margin:0 0 18px 0;font-family:Georgia,serif;font-size:24px;line-height:1.25;">${n === 1 ? 'A new article is up' : `${n} new articles are up`}</h1><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>${more}`;
  const text = `${n === 1 ? 'A new article is up' : `${n} new articles are up`} on Wildlife Universe\n\n${items.map((it) => `${it.title}\n${it.description}\n${it.link}\n`).join('\n')}${extra > 0 ? `\nAnd ${extra} more: ${env.SITE_ORIGIN}/latest/\n` : ''}\nUnsubscribe: ${unsub}\n`;
  return { to, subject, html: frame(env, { preheader: items[0].description.slice(0, 110), body, foot: footFor(env, unsub) }), text, headers: listHeaders(env, unsub) };
}
