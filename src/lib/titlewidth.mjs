// Width of an uppercase word in Montserrat ExtraBold, in em (plus 0.012em tracking).
// The hero scales the title so every word spans the same share of the screen.
// Values were measured in a browser with canvas.measureText; see tools/measure-font.md.
const ADVANCE = {
  A: 0.84, B: 0.8, C: 0.8, D: 0.87, E: 0.72, F: 0.67, G: 0.86, H: 0.9, I: 0.36, J: 0.6, K: 0.82, L: 0.65,
  M: 1.08, N: 0.92, O: 0.9, P: 0.78, Q: 0.9, R: 0.82, S: 0.72, T: 0.72, U: 0.88, V: 0.82, W: 1.2, X: 0.82,
  Y: 0.8, Z: 0.76, ' ': 0.3, '-': 0.4,
};
// Width of a word in Montserrat Bold (700) as the plant hero sets it: mixed case, -0.02em tracking. In em.
// A count of letters is not enough: "Summersweet" has two m and a w and is a fifth wider than eleven average letters,
// which pushed it off a phone screen. Measured in Chromium with canvas.measureText on the site's own font file.
const BOLD = {
  a: 0.617, b: 0.69, c: 0.591, d: 0.692, e: 0.631, f: 0.387, g: 0.7, h: 0.691, i: 0.301, j: 0.307, k: 0.655, l: 0.301, m: 1.049,
  n: 0.691, o: 0.655, p: 0.69, q: 0.69, r: 0.431, s: 0.531, t: 0.435, u: 0.687, v: 0.598, w: 0.937, x: 0.595, y: 0.598, z: 0.543,
  A: 0.766, B: 0.765, C: 0.724, D: 0.826, E: 0.671, F: 0.639, G: 0.771, H: 0.808, I: 0.328, J: 0.541, K: 0.74, L: 0.604, M: 0.955,
  N: 0.808, O: 0.844, P: 0.732, Q: 0.844, R: 0.735, S: 0.638, T: 0.618, U: 0.788, V: 0.746, W: 1.163, X: 0.714, Y: 0.676, Z: 0.671,
  0: 0.679, 1: 0.392, 2: 0.59, 3: 0.592, 4: 0.689, 5: 0.595, 6: 0.637, 7: 0.62, 8: 0.66, 9: 0.637,
  ' ': 0.283, '-': 0.386, "'": 0.23, '\u2019': 0.262, '.': 0.262, ',': 0.262, '&': 0.728,
};
export function boldWidth(text) {
  return [...text].reduce((sum, ch) => sum + (BOLD[ch] ?? 0.72) - 0.02, 0);
}
// The widest line, in em, when a title is set in at most `max` lines the best way (the split text-wrap: balance looks for).
// A hero divides the room it has by this number, so a long title comes out smaller instead of running to five lines on a phone.
export function widestLine(text, max = 3) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const w = words.map(boldWidth), sp = boldWidth(' ');
  const line = (i, j) => { let s = sp * (j - i - 1); for (let k = i; k < j; k++) s += w[k]; return s; };   // words i .. j-1 on one line
  const memo = new Map();
  const best = (i, left) => {
    if (left <= 1) return line(i, words.length);
    const key = `${i}:${left}`;
    if (memo.has(key)) return memo.get(key);
    let b = line(i, words.length);
    for (let j = i + 1; j < words.length; j++) b = Math.min(b, Math.max(line(i, j), best(j, left - 1)));
    memo.set(key, b);
    return b;
  };
  return best(0, Math.min(max, words.length));
}
export function titleWidth(text) {
  return [...text.toUpperCase()].reduce((sum, ch) => sum + (ADVANCE[ch] ?? 0.78) + 0.012, 0);
}
