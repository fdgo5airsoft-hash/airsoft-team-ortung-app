export const LIVE = 15000, GONE = 30 * 60000;
const num = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
export const packet = me => ({
  i: me.id, n: me.name, t: Date.now(), s: me.status, w: me.watch ? 1 : 0,
  p: me.pos ? [+me.pos[0].toFixed(6), +me.pos[1].toFixed(6), Math.round(me.acc)] : null,
  a: me.pos ? Math.max(0, Date.now() - me.fixAt) : 0,
  h: me.heading == null ? null : Math.round(me.heading),
  g: me.side || 0, z: me.zone || null, b: me.bat ?? null,
  r: me.rally ? [+me.rally.pos[0].toFixed(6), +me.rally.pos[1].toFixed(6), me.rally.at] : null,
});
const point = p => Array.isArray(p) && num(p[0], -85, 85) && num(p[1], -180, 180);
export class Team {
  players = new Map(); side = 0; all = false; // all: Orga sieht beide Seiten
  constructor(myId) { this.myId = myId; }
  foe(p) { return !this.all && p.side !== this.side; }
  // Nimmt ein Paket auf und meldet, was sich für den Spieler Wichtiges geändert hat
  ingest(k, now = Date.now()) {
    const ev = [];
    if (!k || typeof k.i !== 'string' || !k.i || k.i.length > 24 || k.i === this.myId || !num(k.t, 1, 1e14)) return ev;
    const old = this.players.get(k.i);
    if (old && k.t <= old.t) return ev; // doppelt (zweites Relay) oder überholt
    if (k.bye) { if (old) { this.players.delete(k.i); ev.push(['leave', old]); } return ev; }
    if (!old && this.players.size >= 120) return ev;
    const pl = old || { id: k.i, status: 'ok', pos: null, fixAt: 0, rally: null, shown: null };
    pl.t = k.t; pl.rx = now;
    pl.name = String(k.n || '?').slice(0, 14);
    pl.watch = !!k.w; pl.side = k.g === 1 ? 1 : 0; pl.zone = typeof k.z === 'string' ? k.z.slice(0, 8) : null;
    if (this.foe(pl)) { // von Gegnern merkt sich das Handy nur, in welchem Ziel sie stehen
      pl.pos = null; pl.fixAt = 0; pl.rally = null; pl.status = k.s === 'hit' ? 'hit' : 'ok'; this.players.set(pl.id, pl); return ev;
    }
    if (point(k.p)) {
      pl.pos = [k.p[0], k.p[1]]; pl.acc = num(k.p[2], 0, 1e5) ? k.p[2] : 0;
      pl.fixAt = now - (num(k.a, 0, 864e5) ? k.a : 0);
    }
    pl.heading = num(k.h, 0, 360) ? k.h : null; pl.bat = num(k.b, 0, 100) ? Math.round(k.b) : null;
    const s = ['ok', 'hit', 'help'].includes(k.s) ? k.s : 'ok';
    if (s !== pl.status) { pl.status = s; ev.push([s, pl]); }
    const r = point(k.r) && num(k.r[2], 1, 1e14) ? { pos: [k.r[0], k.r[1]], at: k.r[2], by: pl.name } : null;
    if (r && r.at !== pl.rally?.at) ev.push(['rally', pl]);
    pl.rally = r;
    if (!old) { this.players.set(pl.id, pl); ev.unshift(['join', pl]); }
    return ev;
  }
  sweep(now = Date.now()) { for (const [id, p] of this.players) if (now - p.rx > GONE) this.players.delete(id); }
  list() { return [...this.players.values()].filter(p => !this.foe(p)); }
  // Alle, die in Zielen zählen: frisch gehört, im Spiel, nicht raus
  inZones(now = Date.now()) { return [...this.players.values()].filter(p => p.zone && !p.watch && p.status !== 'hit' && now - p.rx < LIVE); }
  live(p, now = Date.now()) { return !!p.pos && now - p.fixAt < LIVE; }
  // Es gilt immer der zuletzt gesetzte Sammelpunkt im Team
  rally(mine) { return this.list().map(p => p.rally).concat(mine).filter(Boolean).sort((a, b) => b.at - a.at)[0] || null; }
}
