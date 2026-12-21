// Width of an uppercase word in Montserrat ExtraBold, in em (plus 0.012em tracking).
// The hero scales the title so every word spans the same share of the screen.
// Values were measured in a browser with canvas.measureText; see tools/measure-font.md.
const ADVANCE = {
  A: 0.84, B: 0.8, C: 0.8, D: 0.87, E: 0.72, F: 0.67, G: 0.86, H: 0.9, I: 0.36, J: 0.6, K: 0.82, L: 0.65,
  M: 1.08, N: 0.92, O: 0.9, P: 0.78, Q: 0.9, R: 0.82, S: 0.72, T: 0.72, U: 0.88, V: 0.82, W: 1.2, X: 0.82,
  Y: 0.8, Z: 0.76, ' ': 0.3, '-': 0.4,
};
export function titleWidth(text) {
  return [...text.toUpperCase()].reduce((sum, ch) => sum + (ADVANCE[ch] ?? 0.78) + 0.012, 0);
}
