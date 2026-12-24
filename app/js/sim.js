import { offset } from './geo.js';
import { packet } from './team.js';
import { makeRelief } from './relief.js';
import { Zones } from './zones.js';
export const HOME = [51.62, 9.62];
const NAMES = ['Falke', 'Mika', 'Dachs', 'Jule', 'Specht', 'Orkan', 'Toni', 'Biber', 'Ronja', 'Luchs', 'Keks', 'Nils', 'Uhu', 'Sam', 'Fuchs', 'Lotte', 'Bär', 'Pixel', 'Milan', 'Otter'];
const smooth = (p, closed, n = 3) => { // Ecken abrunden (Chaikin)
  for (let k = 0; k < n; k++) {
    const q = [];
    for (let i = 0; i < p.length - (closed ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); }
    if (!closed) { q[0] = p[0]; q[q.length - 1] = p.at(-1); }
    p = q;
  }
  return (closed ? [...p, p[0]] : p).flat();
};
const box = (x, y, w, h, r = 0) => { const c = Math.cos(r), s = Math.sin(r); return [[0, 0], [w, 0], [w, h], [0, h], [0, 0]].flatMap(([a, b]) => [x + a * c - b * s, y + a * s + b * c]); };
export function demoArea() { // erfundenes Spielfeld im selben Format wie echte OSM-Daten
  const ring = (...p) => smooth(p, true), line = (...p) => [smooth(p, false)];
  // Hügel im Nordosten, Senke am Bach, leichte Wellen
  const hill = (x, y, a, b, r, h) => h * Math.exp(-((x - a) ** 2 + (y - b) ** 2) / r / r);
  const relief = makeRelief(450, (x, y) => 20 + hill(x, y, 290, 250, 130, 34) + hill(x, y, -300, -90, 120, 26) + hill(x, y, -60, 330, 110, 20) - hill(x, y, 250, -40, 90, 10) + 2.5 * Math.sin(x / 55) * Math.cos(y / 70) + 1.2 * Math.sin((x + y) / 23));
  return { id: 'demo', relief, lat: HOME[0], lon: HOME[1], radius: 430, layers: {
    farm: [[ring([-600, 120], [-300, 90], [-180, 260], [-220, 600], [-700, 600])]],
    grass: [[ring([120, -480], [160, -240], [330, -170], [600, -190], [600, -600], [100, -600])]],
    forest: [[ring([-600, 60], [-280, 40], [-120, 240], [-140, 600], [600, 600], [600, -120], [340, -100], [120, -170], [50, -300], [30, -600], [-600, -600]),
      ring([-60, 40], [30, 90], [120, 60], [110, -40], [20, -70], [-70, -30]), ring([170, 200], [250, 240], [290, 170], [220, 120]), ring([-260, -170], [-190, -130], [-150, -210], [-220, -260])]],
    scrub: [[ring([-60, 40], [-20, 65], [-10, 0], [-40, -40], [-70, -30])], [ring([-340, -60], [-250, -20], [-230, -90], [-310, -130])], [ring([170, 200], [250, 240], [290, 170], [220, 120])]],
    sand: [[ring([-260, -170], [-190, -130], [-150, -210], [-220, -260])]],
    water: [[ring([240, -30], [290, -10], [310, -50], [270, -75], [235, -60])]],
    stream: [line([150, 470], [110, 330], [190, 180], [170, 60], [240, -40]), line([300, -50], [380, -90], [470, -80])],
    road: [line([-520, 230], [-330, 180], [-170, 330], [-140, 500])],
    track: [line([-330, 180], [-210, 60], [-90, 10], [30, 20], [130, -10], [210, -130], [200, -300], [260, -480]), line([30, 20], [40, 160], [-20, 290], [40, 460]), line([-90, 10], [-150, -110], [-200, -200], [-190, -330], [-260, -480])],
    path: [line([130, -10], [200, 90], [230, 180], [330, 260], [450, 280]), line([-20, 290], [90, 270], [230, 180]), line([-150, -110], [-20, -160], [60, -110], [60, -20]), line([-200, -200], [-330, -110], [-420, -90]), line([-20, -160], [-40, -280], [-190, -330])],
    building: [[box(-10, -8, 22, 9, .2)], [box(18, 34, 14, 9, .2)], [box(48, -30, 9, 20, .2)], [box(66, 22, 18, 8, -.1)], [box(-34, 14, 9, 14, .1)], [box(24, -44, 12, 7, .2)], [box(84, -12, 8, 14, .1)], [box(-222, -196, 14, 8, .5)], [box(232, 176, 10, 8)]],
    fence: [[ring([-360, -30], [-250, 120], [-60, 260], [180, 320], [340, 220], [330, 20], [180, -200], [-60, -330], [-300, -320])]],
  } };
}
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
    this.time = 0; this.step(.01); this.walkers.concat(this.foes).forEach(w => this.emit(w)); this.onPacket?.(this.zones.msg('sim'));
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
    this.time += dt; this.fill(); this.move(this.self, dt);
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
  emit(w) { this.onPacket?.(packet({ id: 'sim' + w.i, side: w.foe ? 1 : 0, zone: w.zone, name: w.foe ? 'Gegner ' + (w.i - 19) : NAMES[w.i % 20], status: w.status, pos: offset(HOME, ...w.at), acc: 5, fixAt: Date.now(), heading: w.heading, rally: null })); }
  trigger(s) { const w = this.walkers.find(w => w.status === 'ok'); if (w) { w[s + 'Until'] = this.time + 25; w.status = s; w.drop = 0; this.emit(w); } }
  get online() { return true; }
  async send(k) { if (k.k === 'z') this.zones?.merge(k); else if (!k.bye) this.me = k; return true; }
  wake() {}
  stop() { clearInterval(this.timer); }
}
