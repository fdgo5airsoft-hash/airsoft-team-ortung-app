// Weltkoordinaten: Web-Mercator, normiert auf 0..1
const R = 6371008.8, rad = Math.PI / 180;
export const toNorm = (lat, lon) => {
  const s = Math.sin(lat * rad);
  return [lon / 360 + 0.5, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};
export const fromNorm = (x, y) => [
  Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / rad, (x - 0.5) * 360];
export const metersPerNorm = lat => 40075016.7 * Math.cos(lat * rad);
export function distance([a, b], [c, d]) {
  const p = Math.sin((c - a) * rad / 2), q = Math.sin((d - b) * rad / 2);
  return 2 * R * Math.asin(Math.sqrt(p * p + Math.cos(a * rad) * Math.cos(c * rad) * q * q));
}
export function bearing([a, b], [c, d]) {
  const l = (d - b) * rad;
  const y = Math.sin(l) * Math.cos(c * rad);
  const x = Math.cos(a * rad) * Math.sin(c * rad) - Math.sin(a * rad) * Math.cos(c * rad) * Math.cos(l);
  return (Math.atan2(y, x) / rad + 360) % 360;
}
export function offset([lat, lon], east, north) {
  return [lat + north / (R * rad), lon + east / (R * rad * Math.cos(lat * rad))];
}
// Affine Abbildung [a,b,c,d,e,f]: X = a*x + c*y + e, Y = b*x + d*y + f
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export function invert(m) {
  const D = m[0] * m[3] - m[1] * m[2];
  return [m[3] / D, -m[1] / D, -m[2] / D, m[0] / D,
    (m[2] * m[5] - m[3] * m[4]) / D, (m[1] * m[4] - m[0] * m[5]) / D];
}
function flat(p) { // Sinus des kleinsten Winkels: ~0, wenn die Punkte auf einer Linie liegen
  const [a, b, c] = p, L = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]);
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
  const s = [L(a, b), L(b, c), L(a, c)].sort((x, y) => y - x);
  return s[2] === 0 ? 0 : area / (s[0] * s[1]);
}
// Feldplan einpassen: 3 Bildpunkte auf 3 Kartenpunkte. null, wenn die Punkte unbrauchbar liegen.
export function fitAffine(src, dst) {
  if (flat(src) < 0.15 || flat(dst) < 0.15) return null;
  const S = [src[1][0] - src[0][0], src[1][1] - src[0][1], src[2][0] - src[0][0], src[2][1] - src[0][1], ...src[0]];
  const T = [dst[1][0] - dst[0][0], dst[1][1] - dst[0][1], dst[2][0] - dst[0][0], dst[2][1] - dst[0][1], ...dst[0]];
  return mul(T, invert(S));
}
// Mesh: verbinde zwei Spieler, wenn kein dritter beiden näher ist. Immer zusammenhängend, nie ein Knäuel.
export function meshLinks(pos, side) { // side: nur innerhalb derselben Seite verbinden
  const n = pos.length, d = pos.map(a => pos.map(b => distance(a, b))), out = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    let ok = !side || side[i] === side[j];
    for (let k = 0; k < n && ok; k++) if ((!side || side[k] === side[i]) && k !== i && k !== j && Math.max(d[i][k], d[k][j]) < d[i][j]) ok = false;
    if (ok) out.push([i, j, d[i][j]]);
  }
  return out;
}
export const fmtDist = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
export const fmtAge = ms => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `vor ${s} s` : s < 3600 ? `vor ${Math.floor(s / 60)} min` : `vor ${Math.floor(s / 3600)} h`;
};
export const fmtDir = b => ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][Math.round(b / 45) % 8];
// Reichweite der Minimap: der Verfolgte muss draufpassen, sonst gut zwei Drittel des Teams. Verkleinert erst mit etwas Abstand, damit sie nicht flattert.
export function ringFor(dists, tracked, last = 0) {
  const s = [...dists].sort((a, b) => a - b), need = (tracked ?? s[Math.ceil(s.length * .7) - 1] ?? 40) * 1.08, S = [25, 50, 100, 150, 250, 500, 1000, 2000, 5000, 10000, 20000], r = S.find(v => v >= need) ?? 50000;
  return last > r && need > r * .8 && S[S.indexOf(r) + 1] === last ? last : r;
}
