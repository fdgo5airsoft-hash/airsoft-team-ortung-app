// Geländehöhen aus den freien „Terrain Tiles“ (AWS Open Data). Ergebnis: Raster n×n über ±size Meter um die Mitte, x nach Osten, y nach Norden.
import { toNorm, metersPerNorm } from './geo.js';
const Z = 14, N = 97, HOST = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
export function makeRelief(size, f, n = N) {
  const h = new Float32Array(n * n); let min = Infinity, max = -Infinity;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = f((i / (n - 1) * 2 - 1) * size, (j / (n - 1) * 2 - 1) * size); h[j * n + i] = v; min = Math.min(min, v); max = Math.max(max, v); }
  for (let i = 0; i < h.length; i++) h[i] -= min;
  return { n, size, h, min, span: max - min };
}
export function heightAt(r, x, y) {
  if (!r) return 0;
  const c = v => Math.min(r.n - 1.001, Math.max(0, (v / r.size + 1) / 2 * (r.n - 1))), u = c(x), v = c(y), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * r.n + i;
  return (r.h[k] * (1 - a) + r.h[k + 1] * a) * (1 - b) + (r.h[k + r.n] * (1 - a) + r.h[k + r.n + 1] * a) * b;
}
export async function loadRelief(lat, lon, radius, signal) {
  const size = radius * 1.05, s = 2 ** Z * 256, k = metersPerNorm(lat), [nx, ny] = toNorm(lat, lon), cx = nx * s, cy = ny * s, r = size / k * s;
  const x0 = Math.floor((cx - r - 1) / 256), x1 = Math.floor((cx + r + 1) / 256), y0 = Math.floor((cy - r - 1) / 256), y1 = Math.floor((cy + r + 1) / 256);
  const w = (x1 - x0 + 1) * 256, c = document.createElement('canvas'); c.width = w; c.height = (y1 - y0 + 1) * 256;
  const g = c.getContext('2d', { willReadFrequently: true }), jobs = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(fetch(`${HOST}${Z}/${x}/${y}.png`, { signal }).then(async q => {
    if (!q.ok) throw new Error('HTTP ' + q.status);
    const b = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); g.drawImage(b, (x - x0) * 256, (y - y0) * 256);
  }));
  await Promise.all(jobs);
  const d = g.getImageData(0, 0, w, c.height).data, H = (u, v) => { const o = (Math.min(c.height - 1, v) * w + Math.min(w - 1, u)) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
  return makeRelief(size, (mx, my) => {
    const u = cx + mx / k * s - x0 * 256 - .5, v = cy - my / k * s - y0 * 256 - .5, i = Math.max(0, Math.floor(u)), j = Math.max(0, Math.floor(v)), a = u - i, b = v - j;
    return (H(i, j) * (1 - a) + H(i + 1, j) * a) * (1 - b) + (H(i, j + 1) * (1 - a) + H(i + 1, j + 1) * a) * b;
  });
}
