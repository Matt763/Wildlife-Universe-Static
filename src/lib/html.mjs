// Tiny HTML templating: interpolated values are escaped unless wrapped in raw().
import { escapeHtml } from './sanitize.mjs';

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s));
const render = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(render).join('') : v == null || v === false ? '' : escapeHtml(v));
export const html = (strings, ...vals) => new Raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? render(vals[i]) : ''), ''));
export const esc = escapeHtml;
export const str = (v) => render(v);
export const attr = (name, value) => (value === undefined || value === null || value === false || value === '' ? '' : raw(value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`));
