// Gemeinsame Tafel: Marker, Linien, Flächen, Chat. Kein Server: Jedes Handy hält alles, je Eintrag gewinnt die höhere Version.
// Abgleich: Kurzfassung (16 Prüfsummen) → bei Unterschied Inhaltsverzeichnis des Fachs → fehlende Einträge.
const CAP = { m: 150, l: 60, a: 60, c: 200, r: 400, b: 1 }, MAXLEN = 3400;
const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, str = (s, n) => typeof s === 'string' && s.length <= n, pt = p => Array.isArray(p) && p.length === 2 && num(p[0], -85, 85) && num(p[1], -180, 180);
const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const pack = i => [i.id, i.y, i.v, i.by, i.n, i.t, i.x, i.d];
const OK = {
  m: d => pt(d.p) && str(d.s, 12) && num(d.c, 0, 9) && str(d.n, 24) && (d.a === undefined || str(d.a, 1)),
  l: d => pts(d.q, 2) && num(d.c, 0, 9) && str(d.n, 24) && str(d.t, 8), a: d => (d.o ? num(d.o, 1, 5000) && pts(d.q, 1) : pts(d.q, 3)) && num(d.c, 0, 9) && str(d.n, 24) && str(d.f, 8),
  c: d => str(d.s, 400) && d.s.length > 0 && (d.r === undefined || str(d.r, 40)), r: d => str(d.m, 40) && str(d.e, 8), b: d => str(d.s, 1500) };
const pts = (q, n) => Array.isArray(q) && q.length >= n && q.length <= 60 && q.every(pt);
export function unpack(a) {
  if (!Array.isArray(a) || a.length !== 8) return null; const [id, y, v, by, n, t, x, d] = a;
  if (!str(id, 40) || !/^[\w.-]+$/.test(id) || !Object.hasOwn(OK, y) || !num(v, 1, 1e6) || !str(by, 24) || !str(n, 14) || !num(t, 1, 1e14) || (x !== 0 && x !== 1) || !d || typeof d !== 'object') return null;
  try { return x || OK[y](d) ? { id, y, v, by, n, t, x, d: x ? {} : d } : null; } catch { return null; }
}
const sig = i => i.sig ??= fnv(JSON.stringify(pack(i))), box = id => fnv(id) % 16;
const newer = (a, b) => a.v - b.v || a.x - b.x || sig(a) - sig(b); // Löschen gewinnt bei Gleichstand
export class Board {
  items = new Map(); pending = new Set(); last = 0;
  constructor(side = 0) { this.side = side; }
  list(...y) { return [...this.items.values()].filter(i => !i.x && y.includes(i.y)); }
  get(id) { const i = this.items.get(id); return i && !i.x ? i : null; }
  add(y, d, me, id = Math.random().toString(36).slice(2, 10), now = Date.now()) {
    const old = this.items.get(id), t = this.last = Math.max(now, this.last + 1), i = { id, y, v: (old?.v || 0) + 1, by: me.id, n: me.name, t: old && y !== 'r' ? old.t : t, x: 0, d }; return this.set(i);
  }
  edit(i, d) { return this.set({ ...i, v: i.v + 1, d: { ...i.d, ...d }, sig: undefined }); }
  remove(i) { return this.set({ ...i, v: i.v + 1, x: 1, d: {}, sig: undefined }); }
  set(i) { this.items.set(i.id, i); this.pending.add(i.id); this.prune(i.y); return i; }
  prune(y) { // Obergrenze je Art: überall fallen dieselben ältesten Einträge weg
    const L = [...this.items.values()].filter(i => i.y === y); if (L.length <= CAP[y]) return; L.sort((a, b) => b.t - a.t || (a.id < b.id ? 1 : -1));
    for (const i of L.slice(CAP[y])) { this.items.delete(i.id); this.pending.delete(i.id); }
  }
  merge(rows) { // liefert, was neu dazugekommen ist
    const fresh = []; let changed = false; if (!Array.isArray(rows)) return { fresh, changed };
    for (const r of rows.slice(0, 600)) {
      const i = unpack(r); if (!i) continue; const old = this.items.get(i.id); if (old && (old.y !== i.y || newer(i, old) <= 0)) { if (old && sig(old) === sig(i)) this.pending.delete(i.id); continue; }
      this.items.set(i.id, i); this.pending.delete(i.id); this.last = Math.max(this.last, Math.min(i.t, Date.now() + 6e5)); this.prune(i.y); if (!this.items.has(i.id)) continue; changed = true; if (!old && !i.x) fresh.push(i);
    }
    return { fresh, changed };
  }
  sums() { const h = Array(16).fill(0); for (const i of this.items.values()) h[box(i.id)] = (h[box(i.id)] ^ sig(i)) >>> 0; return h; }
  digest(id) { return { k: 'h', i: id, g: this.side, h: this.sums() }; }
  differs(h) { if (!Array.isArray(h) || h.length !== 16) return []; const m = this.sums(); return m.map((_, k) => k).filter(k => m[k] !== h[k]); }
  index(id, boxes) { // mehrere Pakete, jedes für sich vollständig
    const out = []; let b = [], v = [];
    for (const k of boxes) { const L = [...this.items.values()].filter(i => box(i.id) === k).map(i => [i.id, i.v, sig(i)]); if (b.length && JSON.stringify([v, L]).length > MAXLEN) { out.push({ k: 'x', i: id, g: this.side, b, v }); b = []; v = []; } b.push(k); v.push(...L); }
    if (b.length) out.push({ k: 'x', i: id, g: this.side, b, v }); return out;
  }
  compare(k) { // give: hat der andere nicht oder älter. ask: diese Fächer sind dort neuer
    if (!Array.isArray(k.b) || !Array.isArray(k.v)) return { give: [], ask: [] }; const his = new Map(k.v.filter(r => Array.isArray(r) && str(r[0], 40)).map(r => [r[0], r])), give = [], ask = new Set();
    for (const i of this.items.values()) if (k.b.includes(box(i.id))) { const h = his.get(i.id); if (!h || h[1] < i.v || (h[1] === i.v && h[2] !== sig(i))) give.push(i.id); }
    for (const [id, v, s] of his.values()) { const i = this.items.get(id); if (!i || i.v < v || (i.v === v && sig(i) !== s)) ask.add(box(id)); }
    return { give, ask: [...ask] };
  }
  packets(id, ids) {
    const out = []; let b = [], n = 0; for (const i of ids.map(x => this.items.get(x)).filter(Boolean)) { const r = pack(i), l = JSON.stringify(r).length; if (b.length && n + l > MAXLEN) { out.push({ k: 'b', i: id, g: this.side, b }); b = []; n = 0; } b.push(r); n += l; }
    if (b.length) out.push({ k: 'b', i: id, g: this.side, b }); return out;
  }
  dump() { return { b: [...this.items.values()].map(pack), p: [...this.pending] }; }
  load(o) { this.merge(o?.b); for (const id of o?.p || []) if (this.items.has(id)) this.pending.add(id); }
}
// Hält eine Tafel über eine unzuverlässige Verbindung aktuell. Antworten kommen leicht versetzt, damit nicht alle zugleich senden.
export class Sync {
  due = 0; give = new Set(); giveAt = 0; ask = new Set(); askAt = 0;
  constructor(board, id, send) { this.board = board; this.id = id; this.send = send; }
  hello(now = Date.now()) { this.due = now; }
  flush() { if (this.board.pending.size) this.out([...this.board.pending]); }
  out(ids) { for (const k of this.board.packets(this.id, ids)) Promise.resolve(this.send(k)).then(ok => { if (ok) for (const r of k.b) if (this.board.items.get(r[0])?.v === r[2]) this.board.pending.delete(r[0]); }).catch(() => {}); }
  on(k, now = Date.now()) {
    const rnd = (a, b) => now + a + Math.random() * (b - a);
    if (k.k === 'h') { const D = this.board.differs(k.h); if (D.length) { D.forEach(b => this.ask.add(b)); this.askAt ||= rnd(200, 1500); } else this.due = Math.max(this.due, rnd(18000, 34000)); }
    else if (k.k === 'x') { const c = this.board.compare(k); c.give.forEach(i => this.give.add(i)); if (this.give.size) this.giveAt ||= rnd(100, 1200); c.ask.forEach(b => this.ask.add(b)); if (this.ask.size) this.askAt ||= rnd(100, 900); }
    else if (k.k === 'b') { const r = this.board.merge(k.b); if (Array.isArray(k.b)) for (const row of k.b) if (Array.isArray(row)) this.give.delete(row[0]); return r; }
    return null;
  }
  tick(now = Date.now()) {
    if (this.askAt && now >= this.askAt) { this.askAt = 0; for (const k of this.board.index(this.id, [...this.ask])) this.send(k); this.ask.clear(); }
    if (this.giveAt && now >= this.giveAt) { this.giveAt = 0; this.out([...this.give]); this.give.clear(); }
    if (now >= this.due) { this.due = now + 20000 + Math.random() * 14000; this.send(this.board.digest(this.id)); }
  }
}
