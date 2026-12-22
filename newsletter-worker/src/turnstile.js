// Cloudflare Turnstile check (free). The browser widget produces a one-time token; the Worker asks Cloudflare whether it is real.
// With no TURNSTILE_SECRET set (local tests) the check is skipped. With the secret set, a missing, reused, expired or foreign token is refused.
const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function humanOk(env, token) {
  if (!env.TURNSTILE_SECRET) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const r = await fetch(VERIFY, { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }) });
    const j = await r.json();
    if (!j || j.success !== true) return false;
    // the token must have been issued on one of our own pages
    const hosts = String(env.ALLOWED_ORIGINS || '').split(',').map((o) => { try { return new URL(o.trim()).hostname; } catch { return ''; } }).filter(Boolean);
    return !j.hostname || hosts.includes(j.hostname) || j.hostname === 'wildlife-universe.mattmclean763.workers.dev';
  } catch { return false; }
}
