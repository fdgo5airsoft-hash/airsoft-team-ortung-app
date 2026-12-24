// Zeichen für Karte, Uhr und Listen: Marker, Linien, Flächen, Namensschilder
export const MONO = 'Mono, ui-monospace, Menlo, Consolas, monospace';
export const COLORS = ['#e5323f', '#f7a416', '#5fff7f', '#19b0ff', '#ff3df2', '#ffffff'], CNAME = ['Rot', 'Orange', 'Grün', 'Blau', 'Magenta', 'Weiß'];
export const SHAPES = { basis: [['circle', 'Kreis'], ['square', 'Quadrat'], ['diamond', 'Raute'], ['triangle', 'Dreieck']], taktik: [['foe', 'Gegner'], ['inf', 'Trupp'], ['rec', 'Aufklärung'], ['med', 'Medic'], ['car', 'Fahrzeug'], ['pin', 'Punkt']] };
export const TYPE = Object.fromEntries(Object.values(SHAPES).flat());
const RED = '#ff4a38', INK = '#0b0c0b';
export const tint = (c, night) => night ? RED : COLORS[c] || COLORS[0];
export function glyph(g, x, y, s, kind, c, night) { // s: halbe Größe
  const col = tint(c, night), P = (...p) => { g.beginPath(); for (const [a, b] of p) g.lineTo(x + a * s, y + b * s); g.closePath(); }, L = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 4) { g.moveTo(x + p[i] * s, y + p[i + 1] * s); g.lineTo(x + p[i + 2] * s, y + p[i + 3] * s); } g.stroke(); };
  g.save(); g.setLineDash([]); g.lineJoin = 'miter'; g.lineCap = 'butt'; g.fillStyle = col; g.strokeStyle = INK;
  const body = () => { g.lineWidth = 3.5; g.stroke(); g.fill(); g.lineWidth = Math.max(1.4, s * .16); };
  if (kind === 'circle') { g.beginPath(); g.arc(x, y, s * .85, 0, 7); body(); }
  else if (kind === 'square') { P([-.8, -.8], [.8, -.8], [.8, .8], [-.8, .8]); body(); }
  else if (kind === 'diamond') { P([0, -1.05], [1.05, 0], [0, 1.05], [-1.05, 0]); body(); }
  else if (kind === 'triangle') { P([-1, -.8], [1, -.8], [0, 1]); body(); }
  else if (kind === 'foe') { P([0, -1.1], [1.1, 0], [0, 1.1], [-1.1, 0]); body(); L(-.55, -.55, .55, .55, .55, -.55, -.55, .55); }
  else if (kind === 'inf' || kind === 'rec' || kind === 'car') { P([-1.1, -.75], [1.1, -.75], [1.1, .75], [-1.1, .75]); body(); if (kind === 'car') { g.beginPath(); g.ellipse(x, y, s * .65, s * .4, 0, 0, 7); g.stroke(); } else L(-1.1, .75, 1.1, -.75, ...(kind === 'inf' ? [-1.1, -.75, 1.1, .75] : [])); }
  else if (kind === 'med') { P([-.35, -1], [.35, -1], [.35, -.35], [1, -.35], [1, .35], [.35, .35], [.35, 1], [-.35, 1], [-.35, .35], [-1, .35], [-1, -.35], [-.35, -.35]); body(); }
  else { P([-.65, -1.1], [.65, -1.1], [.65, .35], [0, 1.1], [-.65, .35]); body(); }
  g.restore();
}
export function tag(g, s, x, y, { night, size = 11, fill = '#f3f3ee', bg = 'rgb(16 17 16 / .86)', border, align = 'center', test = false, raw = false } = {}) { // schwarzes Schild, x/y ist die Mitte oben
  if (!raw) s = s.toLocaleUpperCase('de'); g.font = `700 ${size}px ${MONO}`; const w = g.measureText(s).width + 8, h = size + 6, X = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, B = [X, y, X + w, y + h]; if (test) return B;
  g.fillStyle = night ? '#0a0202' : bg; g.fillRect(X, y, w, h); if (border) { g.strokeStyle = night ? RED : border; g.lineWidth = 1.2; g.strokeRect(X + .5, y + .5, w - 1, h - 1); }
  g.fillStyle = night ? RED : fill; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, X + 4, y + h / 2 + .5); return B;
}
export function route(g, pts, col, style, w = 3.5) { // pts: Bildschirmpunkte
  if (pts.length < 2) return; g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; const line = () => { g.beginPath(); for (const p of pts) g.lineTo(...p); g.stroke(); };
  g.strokeStyle = 'rgb(0 0 0 / .55)'; g.lineWidth = w + 3; if (style === 'dash') g.setLineDash([9, 8]); line(); g.strokeStyle = col; g.lineWidth = w; line(); g.setLineDash([]);
  if (style === 'arrow') { g.fillStyle = col; g.strokeStyle = INK; g.lineWidth = 1.5; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], L = Math.hypot(c - a, d - b); if (L < 26) continue; g.save(); g.translate(a + (c - a) * .55, b + (d - b) * .55); g.rotate(Math.atan2(d - b, c - a)); g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, 7.5); g.lineTo(-2.5, 0); g.lineTo(-6, -7.5); g.closePath(); g.stroke(); g.fill(); g.restore(); } }
  g.restore();
}
export function area(g, path, box, col, fill) { // fill: hatch, grid, solid, none
  const [x0, y0, x1, y1] = box; g.save(); g.lineJoin = 'round';
  if (fill !== 'none') {
    g.save(); g.clip(path); g.fillStyle = col; g.globalAlpha = fill === 'solid' ? .32 : .1; g.fill(path); g.strokeStyle = col; g.globalAlpha = .75; g.lineWidth = 1.6; g.beginPath(); const step = Math.max(12, (x1 - x0 + y1 - y0) / 160);
    if (fill === 'hatch') for (let t = x0 - (y1 - y0); t < x1; t += step) { g.moveTo(t, y1); g.lineTo(t + (y1 - y0), y0); }
    if (fill === 'grid') { for (let t = x0; t < x1; t += step * 1.6) { g.moveTo(t, y0); g.lineTo(t, y1); } for (let t = y0; t < y1; t += step * 1.6) { g.moveTo(x0, t); g.lineTo(x1, t); } }
    g.stroke(); g.restore();
  }
  g.strokeStyle = 'rgb(0 0 0 / .55)'; g.lineWidth = 6; g.stroke(path); g.strokeStyle = col; g.lineWidth = 3; g.stroke(path); g.restore();
}
// Maße
export const pathLength = (q, dist) => q.slice(1).reduce((n, p, i) => n + dist(q[i], p), 0);
export function areaSize(q) { const k = 111195, c = Math.cos(q[0][0] * Math.PI / 180); let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += (a[1] - q[0][1]) * c * (b[0] - q[0][0]) - (b[1] - q[0][1]) * c * (a[0] - q[0][0]); } return Math.abs(s / 2) * k * k; }
export const fmtArea = m => m < 1e4 ? `${Math.round(m)} m²` : `${(m / 1e4).toFixed(1).replace('.', ',')} ha`;
// Freie Sicht nur nach Geländeform, 1,7 m Augenhöhe. h: Höhen entlang der Strecke. Gibt den Anteil bis zum ersten Hindernis oder null
export function blocked(h, eye = 1.7) { const n = h.length - 1; for (let i = 1; i < n; i++) if (h[i] > h[0] + eye + (h[n] - h[0]) * i / n) return i / n; return null; }
