import { offset } from './geo.js';
import { packet } from './team.js';
import { Board, Sync } from './board.js';
import { Zones } from './zones.js';
export const HOME = [51.5437, 9.7212];
const NAMES = ['Falke', 'Mika', 'Dachs', 'Jule', 'Specht', 'Orkan', 'Toni', 'Biber', 'Ronja', 'Luchs', 'Keks', 'Nils', 'Uhu', 'Sam', 'Fuchs', 'Lotte', 'Bär', 'Pixel', 'Milan', 'Otter'];
let data; // echtes Gelände in Südniedersachsen: Luftbild © GeoBasis-DE/LGLN, Höhen aus den Terrain Tiles
export const loadDemo = async () => { const d = { ...(await import('./demo.js')).default }; d.relief = { ...d.relief, h: Float32Array.from(d.relief.h) }; data = d; };
export const demoArea = () => data ? { id: 'demo', ...data } : null;
const inField = () => { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()); return [r * 260 * Math.cos(a) - 10, r * 220 * Math.sin(a) - 10]; };
const ZP = [[30, 8], [230, 180], [-205, -195]]; // Ziele der Demo
const rnd = (a, b) => a + Math.random() * (b - a);
export class SimNet {
  count = 8; signal = 85; walkers = []; foes = []; me = { g: 0, z: null, s: 'ok' };
  async start() {
    this.self = this.make(-1); this.self.at = [2, -32]; this.self.to = [34, 24];
    this.zones = new Zones(); this.zones.tune({ rad: 25, sec: 10 }); this.timers = {}; ZP.forEach(p => this.zones.add(offset(HOME, ...p))); const Z = this.zones.list(); this.zones.capture(Z[1], 1, 'Gegner'); this.zones.capture(Z[2], 0, 'Biber');
    this.foes = [0, 1, 2, 3].map(i => ({ ...this.make(20 + i), foe: 1, at: [ZP[1][0] + rnd(-30, 30), ZP[1][1] + rnd(-30, 30)] }));
    this.fill(); this.walkers[2] && (this.walkers[2].hitUntil = 14);
    this.time = 0; this.talk(); this.step(.01); this.walkers.concat(this.foes).forEach(w => this.emit(w)); this.onPacket?.(this.zones.msg('sim'));
    this.timer = setInterval(() => this.step(.5), 500); this.onStatus?.(true);
  }
  make(i) { const at = i < 4 ? [rnd(-90, 130), rnd(-110, 110)] : inField(); return { i, at, to: inField(), v: rnd(.9, 1.7), next: rnd(0, 3), wait: 0, drop: 0, t: 0, status: 'ok' }; }
  fill() {
    while (this.walkers.length < this.count) this.walkers.push(this.make(this.walkers.length));
    for (const w of this.walkers.splice(this.count)) this.onPacket?.({ i: 'sim' + w.i, t: Date.now() + 1, bye: 1 });
  }
  move(w, dt) {
    if (w.wait > 0) { w.wait -= dt; return; }
    const dx = w.to[0] - w.at[0], dy = w.to[1] - w.at[1], d = Math.hypot(dx, dy);
    if (d < 4) { const z = ZP[Math.random() * 3 | 0]; w.to = Math.random() < (w.foe ? .7 : .3) ? [z[0] + rnd(-12, 12), z[1] + rnd(-12, 12)] : inField(); w.wait = rnd(1, 7); return; }
    w.heading = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360; w.at[0] += dx / d * w.v * dt; w.at[1] += dy / d * w.v * dt;
  }
  step(dt) {
    this.time += dt; this.sync.tick(); for (const j of this.todo.filter(j => j[0] <= this.time)) { this.todo.splice(this.todo.indexOf(j), 1); j[1](); } this.fill(); this.move(this.self, dt);
    this.onSelf?.(offset(HOME, ...this.self.at), this.self.heading ?? 45);
    this.play(dt);
    for (const w of this.walkers.concat(this.foes)) {
      if (w.status !== 'hit') this.move(w, dt);
      const T = this.time;
      if (w.hitUntil > T) w.status = 'hit'; else if (w.helpUntil > T) w.status = 'help'; else { w.status = 'ok'; const r = Math.random() / dt; if (r < .006) w.hitUntil = T + 22; else if (r < .0085) w.helpUntil = T + 25; }
      if (w.drop > 0) w.drop -= dt; else if (Math.random() / dt < (1 - this.signal / 100) * .12) w.drop = rnd(15, 60);
      if ((w.next -= dt) <= 0) { w.next = rnd(2.5, 4); if (w.drop <= 0 && Math.random() * 100 < this.signal + 10) this.emit(w); }
    }
  }
  play(dt) { // Ziele: die Simulation spielt die Handys der anderen
    const all = this.walkers.concat(this.foes), my = this.me.g, sideOf = w => w.foe ? 1 : 0;
    for (const w of all) w.zone = w.status === 'hit' ? null : this.zones.at(offset(HOME, ...w.at), w.zone);
    for (const z of this.zones.list()) {
      const bots = [0, 1].map(s => all.filter(w => w.zone === z.id && sideOf(w) === s)), here = [0, 1].map(s => bots[s].length || (this.me.z === z.id && this.me.s !== 'hit' && my === s)), s = here[0] && !here[1] ? 0 : here[1] && !here[0] ? 1 : -1;
      if (s < 0 && !here[0]) this.timers[z.id] = 0; if (s < 0 || z.o === s || !bots[s].length) { if (z.o === s) this.timers[z.id] = 0; continue; }
      if ((this.timers[z.id] = (this.timers[z.id] || 0) + dt) >= this.zones.cfg.sec) { this.timers[z.id] = 0; this.zones.capture(z, s, s ? 'Gegner' : NAMES[bots[0][0].i % 20]); this.onPacket?.(this.zones.msg('sim')); }
    }
  }
  emit(w) { this.onPacket?.(packet({ id: 'sim' + w.i, side: w.foe ? 1 : 0, zone: w.zone, name: w.foe ? 'Gegner ' + (w.i - 19) : NAMES[w.i % 20], status: w.status, pos: offset(HOME, ...w.at), acc: 5, fixAt: Date.now(), heading: w.heading, rally: null, bat: w.bat ??= 45 + Math.round(Math.random() * 50) })); }
  // ---- Tafel: Marker und Chat der simulierten Mitspieler ----
  who(i) { const w = this.walkers[i % this.walkers.length] || { i: 0 }; return { id: 'sim' + w.i, name: NAMES[w.i % 20] }; }
  later(s, f) { this.todo.push([this.time + s, f]); }
  talk() {
    this.todo = []; this.board = new Board(0); this.sync = new Sync(this.board, 'sim', async k => { this.onPacket?.(k); return true; }); const B = this.board, at = (x, y) => offset(HOME, x, y).map(v => +v.toFixed(6)), T = Date.now(), m = min => T - min * 6e4;
    const add = (...a) => { B.last = 0; B.add(...a); };
    add('m', { p: at(-60, 12), s: 'inf', c: 3, n: 'Alpha' }, this.who(1), 'demo-m1', m(9)); add('m', { p: at(205, 120), s: 'foe', c: 0, n: '3 Mann' }, this.who(2), 'demo-m2', m(4)); add('m', { p: at(-150, -80), s: 'med', c: 1, n: 'Medic' }, this.who(3), 'demo-m3', m(11)); add('m', { p: at(70, 95), s: 'pin', c: 5, n: 'Treff' }, this.who(4), 'demo-m4', m(14));
    add('l', { q: [at(-140, -110), at(-20, -80), at(30, 5), at(120, 90), at(205, 150)], c: 3, t: 'arrow', n: 'Route Blau' }, this.who(1), 'demo-l1', m(8)); add('a', { q: [at(160, 230), at(290, 215), at(300, 95), at(170, 80)], c: 0, f: 'hatch', n: 'Gegner' }, this.who(2), 'demo-a1', m(3));
    add('b', { s: 'Auftrag: Ziel B einnehmen und halten.\nFunk: Kanal 4\nSpielende 16:00 Uhr am Treff.' }, this.who(1), 'brief', m(15));
    for (const [i, min, s] of [[1, 9, 'Alpha steht am Waldrand, wir rücken über Route Blau vor'], [2, 4, 'Drei Gegner im Gehölz am Feld, hab sie markiert'], [3, 3, 'Verstanden, Medic wartet am Westrand']]) add('c', { s }, this.who(i), 'demo-c' + i, m(min));
    add('r', { m: 'demo-c2', e: 'ok' }, this.who(1), 'r-demo-c2-sim1', m(3)); this.sync.flush();
    this.later(22, () => this.say(4, 'Gegner bewegt sich nach Süden')); this.later(55, () => this.say(5, 'Ziel A im Blick, ist frei')); this.later(100, () => this.say(1, 'Alpha braucht Verstärkung am Feldweg'));
  }
  say(i, s, r) { this.board.add('c', r ? { s, r } : { s }, this.who(i)); this.sync.flush(); }
  answer(c) { const i = Math.random() * 6 | 0; if (/\?$/.test(c.d.s.trim())) this.say(i, 'Moment, ich schaue nach', c.id); else if (Math.random() < .5) { const w = this.who(i); this.board.add('r', { m: c.id, e: 'ok' }, w, `r-${c.id}-${w.id}`); this.sync.flush(); } else this.say(i, ['Verstanden', 'Unterwegs', 'Hab ich, danke'][Math.random() * 3 | 0]); }
  react(k) { this.say(Math.random() * 6 | 0, k.y === 'm' && k.d.s === 'foe' ? 'Gegner gesehen, passen auf' : 'Hab die Markierung auf der Karte'); }
  trigger(s) { const w = this.walkers.find(w => w.status === 'ok'); if (w) { w[s + 'Until'] = this.time + 25; w.status = s; w.drop = 0; this.emit(w); } }
  get online() { return true; }
  async send(k) {
    if (k.k === 'b' || k.k === 'h' || k.k === 'x') { const r = this.sync.on(k), said = r?.fresh.filter(i => i.y === 'c' && i.by !== 'sim'), mark = r?.fresh.find(i => 'mla'.includes(i.y)); if (said?.length) this.later(rnd(1.5, 3), () => this.answer(said.at(-1))); else if (mark) this.later(rnd(2, 4), () => this.react(mark)); return true; }
    if (k.k === 'z') this.zones?.merge(k); else if (!k.bye) this.me = k; return true; }
  wake() {}
  stop() { clearInterval(this.timer); }
}
