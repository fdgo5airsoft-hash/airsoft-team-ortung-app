// Koordinaten im Meldegitter (MGRS/UTM, WGS84). Reihen nach Krüger, genauer als jedes Handy-GPS.
const A = 6378137, F = 1 / 298.257223563, K0 = .9996, N = F / (2 - F), RA = A / (1 + N) * (1 + N * N / 4 + N ** 4 / 64), rad = Math.PI / 180;
const al = [N / 2 - 2 / 3 * N * N + 5 / 16 * N ** 3, 13 / 48 * N * N - 3 / 5 * N ** 3, 61 / 240 * N ** 3], be = [N / 2 - 2 / 3 * N * N + 37 / 96 * N ** 3, N * N / 48 + N ** 3 / 15, 17 / 480 * N ** 3], de = [2 * N - 2 / 3 * N * N - 2 * N ** 3, 7 / 3 * N * N - 8 / 5 * N ** 3, 56 / 15 * N ** 3];
export const zoneOf = (lat, lon) => { let z = Math.min(60, Math.floor((lon + 180) / 6) + 1); if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32; if (lat >= 72 && lat < 84) for (const [a, b, c] of [[0, 9, 31], [9, 21, 33], [21, 33, 35], [33, 42, 37]]) if (lon >= a && lon < b) z = c; return z; };
export function toUtm([lat, lon], z = zoneOf(lat, lon)) {
  const f = lat * rad, l = (lon - (z * 6 - 183)) * rad, c = 2 * Math.sqrt(N) / (1 + N), s = Math.sin(f), t = Math.sinh(Math.atanh(s) - c * Math.atanh(c * s)), xi = Math.atan2(t, Math.cos(l)), et = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let e = et, n = xi; al.forEach((a, j) => { e += a * Math.cos(2 * (j + 1) * xi) * Math.sinh(2 * (j + 1) * et); n += a * Math.sin(2 * (j + 1) * xi) * Math.cosh(2 * (j + 1) * et); });
  return { z, e: 5e5 + K0 * RA * e, n: K0 * RA * n + (lat < 0 ? 1e7 : 0) };
}
export function fromUtm({ z, e, n }, south = false) {
  const x = (n - (south ? 1e7 : 0)) / K0 / RA, y = (e - 5e5) / K0 / RA; let xi = x, et = y; be.forEach((b, j) => { xi -= b * Math.sin(2 * (j + 1) * x) * Math.cosh(2 * (j + 1) * y); et -= b * Math.cos(2 * (j + 1) * x) * Math.sinh(2 * (j + 1) * y); });
  const c = Math.asin(Math.sin(xi) / Math.cosh(et)); let f = c; de.forEach((d, j) => { f += d * Math.sin(2 * (j + 1) * c); });
  return [f / rad, z * 6 - 183 + Math.atan2(Math.sinh(et), Math.cos(xi)) / rad];
}
const BAND = 'CDEFGHJKLMNPQRSTUVWXX', COL = ['STUVWXYZ', 'ABCDEFGH', 'JKLMNPQR'], ROW = 'ABCDEFGHJKLMNPQRSTUV';
export function mgrs([lat, lon]) { // 32U NC 49973 11092, auf 1 m
  if (!(lat >= -80 && lat < 84)) return `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  const { z, e, n } = toUtm([lat, lon]), p = v => String(Math.floor(v % 1e5)).padStart(5, '0');
  return `${z}${BAND[Math.floor((lat + 80) / 8)]} ${COL[z % 3][Math.floor(e / 1e5) - 1]}${ROW[(Math.floor(n / 1e5) + (z % 2 ? 0 : 5)) % 20]} ${p(e)} ${p(n)}`;
}
export function parseGrid(text) { // MGRS oder „51.5437, 9.7212“, sonst null
  const s = String(text).trim(), d = s.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*°?\s*[N]?[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*°?\s*[EO]?$/i);
  if (d) { const p = [d[1], d[2]].map(v => +v.replace(',', '.')); return Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180 ? p : null; }
  const m = s.toUpperCase().replace(/\s/g, '').match(/^(\d{1,2})([C-HJ-NP-X])([A-HJ-NP-Z])([A-HJ-NP-V])(\d*)$/); if (!m || m[5].length % 2 || m[5].length > 10 || !m[5].length) return null;
  const z = +m[1], c = COL[z % 3].indexOf(m[3]), r = ROW.indexOf(m[4]), k = m[5].length / 2, u = 10 ** (5 - k); if (z < 1 || z > 60 || c < 0 || r < 0) return null;
  const e = (c + 1) * 1e5 + +m[5].slice(0, k) * u, lat = BAND.indexOf(m[2]) * 8 - 76, south = lat < 0, base = toUtm([lat, z * 6 - 183], z).n; let n = ((r - (z % 2 ? 0 : 5) + 20) % 20) * 1e5 + +m[5].slice(k) * u;
  n += Math.round((base - n) / 2e6) * 2e6; return fromUtm({ z, e, n }, south);
}
