// Ziele zum Einnehmen, ohne Server: Jedes Handy hält den ganzen Stand, der höhere Stand gewinnt überall gleich.
import { distance } from './geo.js';
export const SIDES = ['Blau', 'Gelb'];
export const MAX = 8;
const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
const row = z => [z.id, z.n, z.pos[0], z.pos[1], z.x, z.r, z.v, z.o, z.t, z.s[0], z.s[1], z.by];
const newer = (a, b) => a.r - b.r || a.v - b.v || (JSON.stringify(row(a)) > JSON.stringify(row(b)) ? 1 : JSON.stringify(row(a)) < JSON.stringify(row(b)) ? -1 : 0);
export class Zones {
  items = new Map(); cfg = { r: 0, v: 0, rad: 25, sec: 30, start: 0 }; held = 0; inside = null; state = ''; split = new Set();
  list() { return [...this.items.values()].filter(z => !z.x).sort((a, b) => a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1); }
  add(pos, now = Date.now()) {
    const L = this.list(); if (L.length >= MAX) return null;
    const n = [...'ABCDEFGHIJKLMNOP'].find(c => !L.some(z => z.n === c)), z = { id: Math.random().toString(36).slice(2, 7), n, pos: [+pos[0].toFixed(6), +pos[1].toFixed(6)], x: 0, r: this.cfg.r, v: 1, o: -1, t: now, s: [0, 0], by: '' };
    this.items.set(z.id, z); this.prune(); return z;
  }
  prune() { for (const z of this.items.values()) if (z.x && this.items.size > 24) this.items.delete(z.id); }
  remove(z) { z.x = 1; z.v++; }
  tune(o) { Object.assign(this.cfg, o); this.cfg.v++; }
  restart(now = Date.now()) { this.cfg.r++; this.cfg.v++; this.cfg.start = now; this.level(); }
  level() { for (const z of this.items.values()) if (z.r < this.cfg.r) Object.assign(z, { r: this.cfg.r, v: z.x ? 1 : 0, o: -1, t: this.cfg.start, s: [0, 0], by: '' }); this.held = 0; }
  capture(z, side, by, now = Date.now()) { if (z.o >= 0) z.s[z.o] += Math.max(0, now - z.t); z.o = side; z.t = now; z.v++; z.by = by; }
  score(side, now = Date.now()) { return this.list().reduce((n, z) => n + z.s[side] + (z.o === side ? Math.max(0, now - z.t) : 0), 0); }
  // In welchem Ziel steht jemand? Wer drin ist, bleibt es bis etwas hinter der Linie, damit GPS-Zittern nichts abbricht.
  at(pos, last = null) {
    let best = null, d = Infinity;
    for (const z of this.list()) { const q = distance(pos, z.pos); if (q <= this.cfg.rad * (z.id === last ? 1.25 : 1) && q < d) { d = q; best = z.id; } }
    return best;
  }
  // people: [{side, zone}] aller, die gerade zählen, ich eingeschlossen
  watch(people) { this.split = new Set(this.list().filter(z => [0, 1].every(s => people.some(p => p.zone === z.id && p.side === s))).map(z => z.id)); }
  hold(dt, id, side, by, now) { // Fortschritt des eigenen Handys, gibt das Ziel zurück, wenn es eingenommen ist
    if (id !== this.inside) { this.inside = id; this.held = 0; }
    const z = id && this.items.get(id); if (!z) { this.state = ''; return null; }
    if (this.split.has(id)) { this.state = 'split'; return null; }
    if (z.o === side) { this.held = 0; this.state = 'mine'; return null; }
    this.state = 'taking'; this.held += dt; if (this.held < this.cfg.sec) return null;
    this.held = 0; this.state = 'mine'; this.capture(z, side, by, now); return z;
  }
  msg(id) { const c = this.cfg; return { k: 'z', i: id, c: [c.r, c.v, c.rad, c.sec, c.start], z: [...this.items.values()].map(row) }; }
  // Meldet Besitzerwechsel und ob der Absender etwas verpasst hat (behind)
  merge(m) {
    const out = { taken: [], changed: false, behind: false, restarted: false }, c = m?.c;
    if (!Array.isArray(c) || !Array.isArray(m.z) || m.z.length > 40 || !num(c[0], 0, 1e6) || !num(c[1], 0, 1e6) || !num(c[2], 5, 200) || !num(c[3], 1, 900) || !num(c[4], 0, 1e14)) return out;
    const mine = this.cfg, d = c[0] - mine.r || c[1] - mine.v || c[2] - mine.rad || c[3] - mine.sec || c[4] - mine.start;
    if (d > 0) { out.changed = true; out.restarted = c[0] > mine.r; this.cfg = { r: c[0], v: c[1], rad: c[2], sec: c[3], start: c[4] }; if (out.restarted) this.level(); } else if (d < 0) out.behind = true;
    const seen = new Set();
    for (const a of m.z) {
      if (!Array.isArray(a) || typeof a[0] !== 'string' || !/^\w{1,8}$/.test(a[0]) || !num(a[2], -85, 85) || !num(a[3], -180, 180) || !num(a[5], 0, 1e6) || !num(a[6], 0, 1e6) || ![-1, 0, 1].includes(a[7]) || !num(a[8], 0, 1e14) || !num(a[9], 0, 1e12) || !num(a[10], 0, 1e12)) continue;
      const z = { id: a[0], n: String(a[1]).slice(0, 2), pos: [a[2], a[3]], x: a[4] ? 1 : 0, r: a[5], v: a[6], o: a[7], t: a[8], s: [a[9], a[10]], by: String(a[11] ?? '').slice(0, 14) }; seen.add(z.id);
      const old = this.items.get(z.id); if (z.r < this.cfg.r) { out.behind = true; if (!old) { this.items.set(z.id, z); this.level(); out.changed = true; } continue; }
      const n = old ? newer(z, old) : 1; if (n < 0) out.behind = true; if (n <= 0) continue;
      if (!old && this.items.size >= 40) continue;
      if (!z.x && z.o >= 0 && old && old.o !== z.o) out.taken.push(z); this.items.set(z.id, z); out.changed = true;
    }
    for (const id of this.items.keys()) if (!seen.has(id)) out.behind = true;
    return out;
  }
}
export const clock = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
// ---------- Zeichnen (Karte, Minimap, Hologramm) ----------
// Eigene Seite: volle Fläche. Gegner: schraffiert. Frei: gestrichelt. So bleibt es auch im roten Nachtmodus lesbar.
const LOOK = { paper: { side: ['#1f56b3', '#f2b705'], ink: ['#fff', '#2a1c12'], free: '#2a1c12', bg: '#fffdf6' }, dark: { side: ['#4d93ff', '#ffc825'], ink: ['#041226', '#241a00'], free: '#e9f2ee', bg: '#050706' }, night: { side: ['#ff6a4d', '#ff6a4d'], ink: ['#140302', '#140302'], free: '#c53b2c', bg: '#080202' } };
export function paintZone(g, path, x, y, r, z, side, look, split) {
  const L = LOOK[look], foe = z.o >= 0 && z.o !== side, col = z.o < 0 ? L.free : L.side[z.o]; g.save(); g.lineCap = 'butt'; g.lineJoin = 'round';
  g.save(); g.clip(path); g.fillStyle = col; g.globalAlpha = z.o < 0 ? .07 : foe ? .1 : .3; g.fill(path);
  if (foe) { g.globalAlpha = .6; g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); for (let i = -r * 2; i < r * 2; i += 10) { g.moveTo(x + i - r, y + r); g.lineTo(x + i + r, y - r); } g.stroke(); }
  g.restore(); g.globalAlpha = .7; g.strokeStyle = L.bg; g.lineWidth = split ? 9 : 5; g.stroke(path); g.globalAlpha = 1; g.strokeStyle = split ? L.free : col; g.lineWidth = split ? 5 : 2.8; if (z.o < 0 || split) g.setLineDash(split ? [3, 5] : [8, 6]); g.stroke(path); g.restore();
}
export function badge(g, x, y, z, side, look, s = 13) { // Quadrat mit Buchstabe, Spieler sind rund
  const L = LOOK[look], foe = z.o >= 0 && z.o !== side, col = z.o < 0 ? L.free : L.side[z.o], solid = z.o >= 0 && !(look === 'night' && foe); g.save(); g.setLineDash([]); g.lineJoin = 'round';
  g.beginPath(); g.rect(x - s, y - s, s * 2, s * 2); g.strokeStyle = L.bg; g.lineWidth = 6; g.stroke(); g.fillStyle = solid ? col : L.bg; g.fill(); g.strokeStyle = col; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = solid ? L.ink[z.o] : col; g.font = `850 ${s * 1.45}px Overpass, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(z.n, x, y + s * .14); g.restore();
}
