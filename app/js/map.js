import { toNorm, fromNorm, metersPerNorm, mul, apply, invert, meshLinks, fmtDist, fmtAge, distance, bearing } from './geo.js';
import { stateAt, photoUrl, stored } from './imagery.js';
import { toUtm, fromUtm } from './grid.js';
import { glyph, tag, route, area, tint, TYPE, pathLength, areaSize, fmtArea } from './marks.js';
import { LIVE } from './team.js';
import { paintZone, badge } from './zones.js';
// Farben nach dem Vorbild von Orientierungslauf-Karten: Violett ist dort der Aufdruck auf der Karte
const DAY = {
  paper: '#f4ecd6', forest: '#a9cf97', scrub: '#c9dc9c', grass: '#fbdf8c', farm: '#fbeab4', water: '#7cc4e8', sand: '#efdcae',
  settle: '#e5dccb', pitch: '#e9c983', building: '#3a2c22', road: '#d99a5b', street: '#fffaf0', casing: '#8a6a4c', track: '#6b4a2f',
  path: '#6b4a2f', stream: '#2c8fc4', rail: '#3a2c22', fence: '#7d6a58', cliff: '#3a2c22',
  mesh: '#3df5d6', halo: '#0b0c0b', ink: '#ffffff', help: '#ff8a1f', me: '#5fff7f', hit: '#ff4656', edge: '#8a6a4c' };
const NIGHT = {
  paper: '#080202', forest: '#150504', scrub: '#1b0706', grass: '#260a08', farm: '#200807', water: '#050101', sand: '#260a08',
  settle: '#1f0807', pitch: '#260a08', building: '#5e1510', road: '#6e1c14', street: '#4d130e', casing: '#1a0504', track: '#6e1c14',
  path: '#5e1812', stream: '#5e1812', rail: '#5e1510', fence: '#4d130e', cliff: '#5e1510',
  mesh: '#e8301f', halo: '#0a0202', ink: '#ff5a48', help: '#ff9a86', me: '#ff8066', hit: '#ff5a48', edge: '#4d130e' };
const FILL = ['settle', 'farm', 'grass', 'sand', 'forest', 'scrub', 'pitch', 'water', 'building'];
const LINE = { // Breite in Metern, Mindestbreite in Pixeln, Strichmuster in Pixeln
  stream: [2.5, 1.6], fence: [.6, 1, [2, 3]], cliff: [1, 1.6], rail: [2, 1.6], street: [5, 2.4], road: [8, 3.4], track: [2.6, 1.8, [11, 4]], path: [1.2, 1.4, [4, 3.5]] };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class GeoMap {
  x = 0.5; y = 0.34; z = 16; rot = 0; cy = .5; night = false; base = 'photo'; photo = null; still = false; ways = false; iso = false; grid = false; mesh = true;
  areas = []; plans = []; me = null; players = []; rally = null; selected = null; follow = true;
  tiles = new Map(); pulses = []; planOnly = null; board = null; hidden = new Set(); sketch = null; ghost = null; aim = false; miss = 0; onCredit = null; onTap = null; onHold = null; onMove = null;
  constructor(cv) {
    this.cv = cv; this.g = cv.getContext('2d');
    new ResizeObserver(() => this.size()).observe(cv);
    this.size(); this.gestures();
  }
  size() {
    this.dpr = Math.min(devicePixelRatio || 1, 2.5);
    this.w = this.cv.clientWidth; this.h = this.cv.clientHeight;
    this.cv.width = this.w * this.dpr; this.cv.height = this.h * this.dpr; this.need();
  }
  need() { if (!this.raf && !this.off) this.raf = requestAnimationFrame(t => { this.raf = 0; this.draw(t); }); }
  // Matrix: normierte Weltkoordinaten -> Bildschirm
  get M() {
    const s = 256 * 2 ** this.z, c = Math.cos(this.rot) * s, n = Math.sin(this.rot) * s;
    return [c, n, -n, c, this.w / 2 - c * this.x + n * this.y, this.h * this.cy - n * this.x - c * this.y];
  }
  toScreen(pos) { return apply(this.M, ...toNorm(...pos)); }
  toPos(px, py) { return fromNorm(...apply(invert(this.M), px, py)); }
  posOf(x, y) { return fromNorm(x, y); }
  get center() { return fromNorm(this.x, this.y); }
  get pxPerM() { return 256 * 2 ** this.z / metersPerNorm(this.center[0]); }
  goto(pos, z) { [this.x, this.y] = toNorm(...pos); if (z) this.z = z; this.need(); }
  zoomBy(d, px = this.w / 2, py = this.h * this.cy) {
    const a = apply(invert(this.M), px, py);
    this.z = clamp(this.z + d, 3, 21);
    const b = apply(invert(this.M), px, py);
    this.x += a[0] - b[0]; this.y += a[1] - b[1]; this.need();
  }
  fit(positions, pad = 70) {
    if (!positions.length) return;
    const n = positions.map(p => toNorm(...p)), xs = n.map(p => p[0]), ys = n.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    this.x = (x0 + x1) / 2; this.y = (y0 + y1) / 2;
    this.z = clamp(Math.log2(Math.min((this.w - pad * 2) / (x1 - x0 || 1e-9), (this.h * .72 - pad * 2) / (y1 - y0 || 1e-9)) / 256), 3, 18);
    this.need();
  }
  gestures() {
    const P = new Map(); let hold, moved, last = 0, base;
    const at = e => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pair = () => { const [a, b] = [...P.values()]; return { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
    this.cv.addEventListener('pointerdown', e => {
      this.cv.setPointerCapture(e.pointerId); P.set(e.pointerId, at(e)); clearTimeout(hold);
      if (P.size === 1) {
        moved = 0; const p = at(e);
        hold = setTimeout(() => { if (P.size === 1 && moved < 8) { moved = 99; this.onHold?.(this.toPos(...p)); } }, 600);
      } else { moved = 99; if (P.size === 2) base = pair(); }
    });
    this.cv.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return;
      const o = P.get(e.pointerId), n = at(e);
      moved += Math.hypot(n[0] - o[0], n[1] - o[1]);
      if (P.size === 1 && moved < 8) return; // ruhiger Finger, Startpunkt behalten
      const I = invert(this.M);
      if (P.size === 1) {
        const a = apply(I, ...o), b = apply(I, ...n);
        this.x += a[0] - b[0]; this.y += a[1] - b[1]; P.set(e.pointerId, n);
      } else if (P.size === 2) {
        P.set(e.pointerId, n); const q = pair(), w = apply(I, ...base.m);
        this.z = clamp(this.z + Math.log2(q.d / base.d), 3, 21);
        if (!this.headingUp) this.rot += q.a - base.a;
        const v = apply(invert(this.M), ...q.m);
        this.x += w[0] - v[0]; this.y += w[1] - v[1]; base = q;
      }
      this.follow = false; this.onMove?.(); this.need();
    });
    const up = e => {
      clearTimeout(hold);
      if (!P.delete(e.pointerId)) return;
      if (P.size === 2) base = pair();
      if (e.type === 'pointerup' && P.size === 0 && moved < 8) {
        const p = at(e);
        if (e.timeStamp - last < 300) { this.zoomBy(1, ...p); last = 0; } else { last = e.timeStamp; const pl = this.sketch || this.aim ? null : this.hit(...p); this.onTap?.(pl, this.toPos(...p), pl ? null : this.hitItem(...p)); }
      }
    };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('contextmenu', e => e.preventDefault());
    this.cv.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); this.zoomBy(-e.deltaY / 300, ...p); this.onMove?.(); }, { passive: false });
  }
  hit(px, py) {
    let best = null, d = 32;
    for (const p of this.players) if (p.shown) { const s = apply(this.M, ...p.shown), q = Math.hypot(s[0] - px, s[1] - py); if (q < d) { d = q; best = p; } }
    return best;
  }
  hitItem(px, py) { // Marker vor Linien vor Flächen
    if (!this.board || !this.drawn) return null; let best = null, d = 30;
    for (const h of this.drawn) if (h.at) { const q = Math.hypot(h.at[0] - px, h.at[1] - py); if (q < d) { d = q; best = h; } } if (best) return best;
    for (const h of this.drawn) if (h.line) for (let i = 1; i < h.line.length; i++) { const [a, b] = h.line[i - 1], [c, e] = h.line[i], L = (c - a) ** 2 + (e - b) ** 2 || 1, t = clamp(((px - a) * (c - a) + (py - b) * (e - b)) / L, 0, 1); if (Math.hypot(a + t * (c - a) - px, b + t * (e - b) - py) < 16) return h; }
    return null;
  }
  addArea(a) {
    a.paths = {};
    for (const [k, feats] of Object.entries(a.layers)) {
      const p = a.paths[k] = new Path2D();
      for (const f of feats) for (const r of f) for (let i = 0; i < r.length; i += 2) i ? p.lineTo(r[i], r[i + 1]) : p.moveTo(r[0], r[1]);
    }
    this.areas.push(a); this.need();
  }
  set(m) { const d = this.dpr; this.g.setTransform(m[0] * d, m[1] * d, m[2] * d, m[3] * d, m[4] * d, m[5] * d); }
  get dark() { return this.night || this.base === 'photo'; } // dunkler Untergrund
  draw(t) {
    const g = this.g, C = this.night ? NIGHT : DAY, M = this.M; this.C = C; this.used = new Set();
    this.set([1, 0, 0, 1, 0, 0]);
    g.globalAlpha = 1; g.fillStyle = this.night ? (this.base === 'osm' ? '#f4ecd6' : '#0a0302') : this.base === 'photo' ? '#23271f' : C.paper; g.fillRect(0, 0, this.w, this.h);
    if (this.planOnly) { this.drawPlan(this.planOnly, M, 1); return; }
    const flood = (op, c) => { this.set([1, 0, 0, 1, 0, 0]); g.globalCompositeOperation = op; g.fillStyle = c; g.fillRect(0, 0, this.w, this.h); g.globalCompositeOperation = 'source-over'; };
    if (this.base === 'photo') {
      if (this.miss || this.lost) for (const a of this.areas) this.drawArea(a, M, DAY); // solange Luftbilder fehlen, zeigt das gespeicherte Gelände durch
      if (this.photo) { this.drawPlan(this.photo, M, 1); this.used.add(this.photo.by); } this.miss = this.still ? 0 : this.drawTiles(M, 'photo');
      if (this.night) { flood('color', '#c01810'); flood('multiply', '#6b1f17'); }
    } else {
      if (this.base === 'osm' && !this.still) { this.drawTiles(M, 'osm'); if (this.night) { flood('difference', '#fff'); flood('multiply', '#7a1a12'); } }
      for (const a of this.areas) this.drawArea(a, M, C); if (this.areas.length) this.used.add(this.still ? '© GeoBasis-DE/LGLN, CC BY 4.0' : '© OpenStreetMap');
    }
    for (const p of this.plans) this.drawPlan(p, M, this.night ? .4 : 1);
    for (const a of this.areas) { if (this.ways && this.base === 'photo') { this.drawWays(a, M); if (!this.still) this.used.add('© OpenStreetMap'); } if (this.iso) this.drawIso(a, M); }
    if (this.iso) for (const a of this.reliefs || []) this.drawIso(a, M);
    this.set([1, 0, 0, 1, 0, 0]); if (this.grid) this.drawGrid(M);
    this.drawBoard(M); this.drawTeam(t || performance.now(), M, C); this.drawSketch(M);
    const credit = [...this.used].join(', '); if (credit !== this.credit) this.onCredit?.(this.credit = credit);
  }
  local(a, M) { const k = 1 / metersPerNorm(a.lat), [nx, ny] = toNorm(a.lat, a.lon); this.set(mul(M, [k, 0, 0, -k, nx, ny])); return 1 / (256 * 2 ** this.z * k); } // Meter um die Mitte; ein Bildschirmpixel in Metern
  drawWays(a, M) { // Wege, Bäche und Häuser als Linien über dem Luftbild
    const g = this.g, px = this.local(a, M), n = this.night; g.save(); g.lineJoin = g.lineCap = 'round';
    for (const [k, w, col] of [['stream', 1.6, '#6fd3ff'], ['path', 1.5, '#ffe9b0'], ['track', 2.2, '#ffe9b0'], ['street', 2.8, '#fff'], ['road', 3.6, '#fff'], ['building', 1.4, '#fff']]) if (a.paths[k]) for (const [c, x] of [['rgb(0 0 0 / .45)', 2], [n ? '#ff5a48' : col, 0]]) { g.strokeStyle = c; g.lineWidth = (w + x) * px; g.setLineDash(k === 'path' ? [5 * px, 5 * px] : []); g.stroke(a.paths[k]); }
    g.restore();
  }
  drawIso(a, M) { // Höhenlinien alle 5 m, jede fünfte kräftiger
    if (!a.relief) return; const g = this.g, px = this.local(a, M); a.lines ??= contours(a.relief); g.save(); g.beginPath(); g.arc(0, 0, a.radius, 0, 7); g.clip(); g.strokeStyle = this.night ? '#ff5a48' : this.dark ? '#ffd9a0' : '#8a4b1d';
    a.lines.forEach((p, i) => { g.globalAlpha = i ? .9 : .5; g.lineWidth = (i ? 1.8 : 1) * px; g.stroke(p); }); g.restore();
  }
  drawGrid(M) { // UTM-Gitter, passend zu den Koordinaten in der App
    const g = this.g, I = invert(M), q = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(p => fromNorm(...apply(I, ...p))), z = toUtm(this.center).z, u = q.map(p => toUtm(p, z)), south = this.center[0] < 0;
    const S = [10, 50, 100, 500, 1000, 5000, 1e4, 5e4, 1e5].find(v => v * this.pxPerM > 74); if (!S || this.z < 7) return;
    const lo = k => Math.floor(Math.min(...u.map(p => p[k])) / S) * S, hi = k => Math.max(...u.map(p => p[k])), P = (e, n) => apply(M, ...toNorm(...fromUtm({ z, e, n }, south))), e0 = lo('e'), n0 = lo('n'), e1 = hi('e'), n1 = hi('n');
    g.save(); g.strokeStyle = this.night ? '#ff5a48' : this.dark ? '#fff' : '#1c1c1c'; g.globalAlpha = .38; g.lineWidth = 1; g.beginPath(); const L = [];
    for (let e = e0; e <= e1; e += S) { const a = P(e, n0), b = P(e, n1 + S); g.moveTo(...a); g.lineTo(...b); const y = this.h - (this.bottom || 0) - 16, x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] || 1); L.push([e, x + 3, y]); }
    for (let n = n0; n <= n1; n += S) { const a = P(e0, n), b = P(e1 + S, n); g.moveTo(...a); g.lineTo(...b); L.push([n, 3, a[1] + (b[1] - a[1]) * -a[0] / (b[0] - a[0] || 1) + 2]); }
    g.stroke(); g.globalAlpha = 1; const top = this.top || 100; for (const [v, x, y] of L) if (x < this.w - 40 && y > top && y < this.h - 14) tag(g, String(Math.floor(v % 1e5 / 10)).padStart(4, '0').slice(0, S < 100 ? 4 : 3), x, y, { night: this.night, size: 9, align: 'left' }); g.restore();
  }
  pathOf(d, M) { // Fläche als Bildschirmpfad mit Umriss-Rechteck
    const p = new Path2D(), pts = d.o ? null : d.q.map(q => apply(M, ...toNorm(...q))); if (pts) { pts.forEach(q => p.lineTo(...q)); p.closePath(); const X = pts.map(q => q[0]), Y = pts.map(q => q[1]); return { p, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], pts: [...pts, pts[0]] }; }
    const [x, y] = apply(M, ...toNorm(...d.q[0])), r = d.o * this.pxPerM; p.arc(x, y, r, 0, 7); return { p, box: [x - r, y - r, x + r, y + r], pts: Array.from({ length: 33 }, (_, i) => [x + Math.cos(i * Math.PI / 16) * r, y + Math.sin(i * Math.PI / 16) * r]) };
  }
  drawBoard(M) {
    this.drawn = []; if (!this.board) return; const g = this.g, now = Date.now(), N = this.night, off = b => b[2] < -40 || b[3] < -40 || b[0] > this.w + 40 || b[1] > this.h + 40;
    const show = y => this.board.list(y).filter(i => !this.hidden.has(i.id) && i.id !== this.sketch?.id && i.id !== this.ghost?.id);
    for (const i of show('a')) { const { p, box, pts } = this.pathOf(i.d, M); this.drawn.push({ item: i, line: pts }); if (off(box)) continue; area(g, p, box, tint(i.d.c, N), i.d.f); if (i.d.n) tag(g, i.d.n, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2 - 8, { night: N }); }
    for (const i of show('l')) { const pts = i.d.q.map(q => apply(M, ...toNorm(...q))); this.drawn.push({ item: i, line: pts }); route(g, pts, tint(i.d.c, N), i.d.t); const k = (pts.length - 1) / 2, a = pts[Math.floor(k)], b = pts[Math.ceil(k)]; if (i.d.n) tag(g, i.d.n, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (Math.ceil(k) === Math.floor(k) ? 8 : -8), { night: N }); }
    for (const i of show('m').sort((a, b) => a.t - b.t)) {
      const at = apply(M, ...toNorm(...i.d.p)), [x, y] = at; this.drawn.push({ item: i, at }); if (off([x, y, x, y])) continue; const age = now - i.t;
      if (age < 12000 && !calm.matches) { const k = age % 1400 / 1400; g.globalAlpha = 1 - k; g.strokeStyle = tint(i.d.c, N); g.lineWidth = 3; g.beginPath(); g.arc(x, y, 12 + 26 * k, 0, 7); g.stroke(); g.globalAlpha = 1; this.soon = true; }
      glyph(g, x, y, 11, i.d.s, i.d.c, N); if (this.z > 13.5 || i === this.selected?.item) tag(g, i.d.n || TYPE[i.d.s] || '', x, y + 15, { night: N, size: 10 });
    }
    if (this.rally) { const at = apply(M, ...toNorm(...this.rally.pos)), [x, y] = at; this.drawn.push({ rally: true, at }); g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(x + 15 * Math.sin(i * 2.0944), y - 15 * Math.cos(i * 2.0944)); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = this.C.halo; g.stroke(); g.lineWidth = 4; g.strokeStyle = this.C.me; g.stroke(); tag(g, 'Sammeln', x, y + 16, { night: N, size: 10, fill: this.C.me }); }
  }
  drawSketch(M) {
    const g = this.g, S = this.sketch, N = this.night, cx = this.w / 2, cy = this.h * this.cy;
    if (S) {
      const pts = S.q.map(q => apply(M, ...toNorm(...q))), col = tint(S.c, N);
      if (S.y === 'a' && (S.o || pts.length > 2)) { const { p, box } = this.pathOf(S, M); area(g, p, box, col, S.f); } else route(g, pts, col, S.y === 'd' ? 'dash' : S.y === 'a' ? 'dash' : S.t);
      for (const [x, y] of pts) { g.beginPath(); g.arc(x, y, 6.5, 0, 7); g.fillStyle = this.C.halo; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke(); }
      if (S.y === 'd') for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i]; if (Math.hypot(c - a, d - b) > 60) tag(g, `${fmtDist(distance(S.q[i - 1], S.q[i]))} · ${Math.round(bearing(S.q[i - 1], S.q[i]))}°`, (a + c) / 2, (b + d) / 2 - 8, { night: N, border: col, raw: true }); }
      else if (pts.length > 1 || S.o) { const e = pts.at(-1); tag(g, S.y === 'l' ? fmtDist(pathLength(S.q, distance)) : S.o ? `Radius ${fmtDist(S.o)}` : fmtArea(areaSize(S.q)), e[0], e[1] + 12, { night: N, border: col, raw: true }); }
    }
    if (this.aim) { g.save(); for (const [c, w] of [['rgb(0 0 0 / .6)', 4], [N ? '#ff5a48' : '#fff', 1.6]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(cx + a * (this.ghost ? 18 : 3), cy + b * (this.ghost ? 18 : 3)); g.lineTo(cx + a * 30, cy + b * 30); } g.stroke(); } g.restore(); }
    if (this.ghost) { glyph(g, cx, cy, 13, this.ghost.s, this.ghost.c, N); if (this.ghost.n) tag(g, this.ghost.n, cx, cy + 32, { night: N }); }
    if (this.soon) { this.soon = false; this.need(); }
  }
  drawPlan(p, M, alpha) {
    const g = this.g; this.set(mul(M, p.m)); g.globalAlpha = alpha; g.drawImage(p.bmp, 0, 0); g.globalAlpha = 1;
  }
  drawArea(a, M, C) {
    const g = this.g, k = 1 / metersPerNorm(a.lat), [nx, ny] = toNorm(a.lat, a.lon);
    this.set(mul(M, [k, 0, 0, -k, nx, ny]));
    const px = 1 / (256 * 2 ** this.z * k); // ein Bildschirmpixel in Metern
    g.save(); g.beginPath(); g.arc(0, 0, a.radius, 0, 7); g.save(); g.clip();
    g.fillStyle = C.paper; g.fillRect(-a.radius, -a.radius, 2 * a.radius, 2 * a.radius);
    g.lineJoin = g.lineCap = 'round';
    for (const c of FILL) if (a.paths[c] && c !== 'building') { g.fillStyle = C[c]; g.fill(a.paths[c], 'evenodd'); }
    for (const c of ['street', 'road']) if (a.paths[c]) { g.strokeStyle = C.casing; g.lineWidth = Math.max(LINE[c][0], LINE[c][1] * px) + 1.6 * px; g.stroke(a.paths[c]); }
    for (const [c, [m, min, dash]] of Object.entries(LINE)) if (a.paths[c]) {
      g.strokeStyle = C[c]; g.lineWidth = Math.min(Math.max(m, min * px), Math.max(m, 1) * 3); g.lineCap = dash ? 'butt' : 'round';
      g.setLineDash(dash ? dash.map(d => d * px) : []); g.stroke(a.paths[c]);
    }
    g.setLineDash([]);
    if (a.paths.building) { g.fillStyle = C.building; g.fill(a.paths.building, 'evenodd'); }
    g.restore(); g.strokeStyle = C.edge; g.lineWidth = 1.5 * px; g.setLineDash([6 * px, 5 * px]); g.stroke(); g.restore(); g.setLineDash([]);
  }
  tile(kind, z, x, y) {
    const k = `${kind}/${z}/${x}/${y}`; let t = this.tiles.get(k);
    if (t) { this.tiles.delete(k); this.tiles.set(k, t); if (!t.bad || performance.now() - t.bad < 20000) return t; }
    const n = 2 ** z, st = kind === 'photo' ? t?.st ?? stateAt(fromNorm((x + .5) / n, (y + .5) / n)) : null; if (kind === 'photo' && !st) { t = { none: true }; this.tiles.set(k, t); return t; }
    if ((this.loading || 0) > 8) return null; const url = st ? photoUrl(st, z, x, y) : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
    if (!navigator.onLine && !(st && stored.on)) return null;
    const img = new Image(); t = { img, st }; this.tiles.set(k, t); this.loading = (this.loading || 0) + 1; let own;
    const end = ok => { this.loading--; if (ok) t.ok = true; else t.bad = performance.now(); if (own) URL.revokeObjectURL(own); this.need(); };
    img.onload = () => end(true); img.onerror = () => end(false);
    if (st && stored.on) stored.get(url).then(b => { if (b) img.src = own = URL.createObjectURL(b); else if (navigator.onLine) img.src = url; else end(false); }); else img.src = url;
    while (this.tiles.size > 200) this.tiles.delete(this.tiles.keys().next().value);
    return t;
  }
  drawTiles(M, kind) { // gibt zurück, wie viele Kacheln noch fehlen
    if (kind === 'photo' && this.z < 12.5) { this.drawTiles(M, 'osm'); return 0; } // von weit oben zeigt die Straßenkarte mehr
    const z = clamp(Math.round(this.z), 2, kind === 'photo' ? 20 : 19), n = 2 ** z, I = invert(M); let miss = 0;
    const q = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(p => apply(I, ...p));
    const lo = i => Math.floor(clamp(Math.min(...q.map(p => p[i])), 0, .999999999) * n), hi = i => Math.floor(clamp(Math.max(...q.map(p => p[i])), 0, .999999999) * n);
    const [x0, x1, y0, y1] = [lo(0), hi(0), lo(1), hi(1)];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 120) return 0;
    const paint = (img, S, x, y, d) => { const s = S >> d, m = 2 ** d; this.set(mul(M, [1 / n / 256, 0, 0, 1 / n / 256, x / n, y / n])); this.g.drawImage(img, (x % m) * s, (y % m) * s, s, s, 0, 0, 256.6, 256.6); };
    const find = (k, x, y, get) => { for (let d = 0; d < 6 && z - d > 1; d++) { const u = d && !get ? this.tiles.get(`${k}/${z - d}/${x >> d}/${y >> d}`) : d && z - d < 13 ? null : this.tile(k, z - d, x >> d, y >> d); if (u?.ok) { this.used.add(u.st ? u.st.by : '© OpenStreetMap'); return [u.img, d]; } } return null; };
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2], L = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) L.push([x, y]); L.sort((a, b) => Math.hypot(a[0] - mid[0], a[1] - mid[1]) - Math.hypot(b[0] - mid[0], b[1] - mid[1])); // Mitte zuerst laden
    for (const [x, y] of L) {
      const t = this.tile(kind, z, x, y); let f = t?.ok ? find(kind, x, y) : find(kind, x, y, kind === 'photo' && stored.on && (!navigator.onLine || t?.bad)), S = kind === 'photo' ? 512 : 256;
      if (!f && kind === 'photo' && (t?.none || t?.bad)) { this.tile('osm', Math.min(z, 19), z > 19 ? x >> 1 : x, z > 19 ? y >> 1 : y); f = find('osm', x, y); S = 256; }
      if (f) paint(f[0], S, x, y, f[1]); if (!t?.ok && !t?.none) miss++;
    }
    return miss;
  }
  pulse(id) { if (!calm.matches && !this.night) { this.pulses.push({ id, t: performance.now() }); this.need(); } }
  drawTeam(t, M, C) {
    const g = this.g, now = Date.now(), dt = Math.min(100, t - (this.lt || t)); this.lt = t; let busy = false;
    const glide = (o, pos) => { // weich zur neuen Position gleiten
      const n = toNorm(...pos);
      if (!o.shown || calm.matches || Math.hypot(n[0] - o.shown[0], n[1] - o.shown[1]) * 4e7 > 150) o.shown = n;
      else { const k = 1 - Math.exp(-dt / 350); o.shown = [o.shown[0] + (n[0] - o.shown[0]) * k, o.shown[1] + (n[1] - o.shown[1]) * k]; if (Math.hypot(n[0] - o.shown[0], n[1] - o.shown[1]) * 4e7 > .3) busy = true; }
      return apply(M, ...o.shown);
    };
    const nodes = [];
    for (const p of this.players) if (p.pos) { p.s = glide(p, p.pos); nodes.push(p); }
    const me = this.me?.pos ? this.me : null;
    if (me) me.s = glide(me, me.pos);
    // Mesh-Linien nur zwischen Spielern mit frischer Position
    const live = nodes.filter(p => now - p.fixAt < LIVE).concat(me && !me.watch && now - me.fixAt < LIVE ? me : []);
    const links = meshLinks(live.map(p => p.pos), live.map(p => p.side || 0));
    const boxes = [], look = this.night ? 'night' : this.dark ? 'dark' : 'paper';
    for (const z of this.hidden.has('zones') ? [] : this.zones?.list() || []) {
      const [x, y] = apply(M, ...toNorm(...z.pos)), r = Math.max(9, this.zones.cfg.rad * this.pxPerM), c = new Path2D(); if (x < -r || y < -r || x > this.w + r || y > this.h + r) continue;
      c.arc(x, y, r, 0, 7); const b = r > 34 ? y - r : y; paintZone(g, c, x, y, r, z, this.side, look, this.zones.split.has(z.id)); badge(g, x, b, z, this.side, look, 11); boxes.push([x - 14, b - 14, x + 14, b + 14]);
    }
    if (this.mesh) for (const [i, j, d] of links) {
      const a = live[i].s, b = live[j].s, w = clamp(3.2 - d / 90, 1.3, 3.2);
      g.lineCap = 'round'; g.strokeStyle = C.halo; g.globalAlpha = .5; g.lineWidth = w + 2.4; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      g.strokeStyle = C.mesh; g.globalAlpha = clamp(1.1 - d / 400, .55, .95); g.lineWidth = w; g.stroke(); g.globalAlpha = 1;
    }
    this.pulses = this.pulses.filter(p => t - p.t < 600);
    if (this.mesh) for (const p of this.pulses) for (const [i, j] of links) {
      const [a, b] = live[i].id === p.id ? [live[i], live[j]] : live[j].id === p.id ? [live[j], live[i]] : []; if (!a) continue;
      const k = 1 - (1 - (t - p.t) / 600) ** 3; g.fillStyle = C.mesh; g.beginPath(); g.arc(a.s[0] + (b.s[0] - a.s[0]) * k, a.s[1] + (b.s[1] - a.s[1]) * k, 3.4, 0, 7); g.fill(); busy = true;
    }
    if (me) {
      const [x, y] = me.s, r = (me.acc || 0) * this.pxPerM;
      if (r > 18 && r < 600) { g.fillStyle = C.me; g.globalAlpha = .12; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; }
      boxes.push([x - 20, y - 20, x + 20, y + 36]);
    }
    for (const h of this.drawn) if (h.at) boxes.push([h.at[0] - 11, h.at[1] - 11, h.at[0] + 11, h.at[1] + 11]);
    for (const p of nodes) boxes.push([p.s[0] - 12, p.s[1] - 12, p.s[0] + 12, p.s[1] + 12]);
    for (const p of nodes) this.drawPlayer(p, now, C, boxes, me);
    if (me) { // eigenes Fadenkreuz mit Richtungspfeil
      const [x, y] = me.s, hit = me.status === 'hit', sos = me.status === 'help', col = hit ? C.hit : sos ? C.help : C.me; g.lineCap = 'butt';
      if (me.heading != null && !hit) { g.save(); g.translate(x, y); g.rotate(me.heading * Math.PI / 180 + this.rot); g.beginPath(); g.moveTo(0, -31); g.lineTo(8, -18); g.lineTo(0, -21.5); g.lineTo(-8, -18); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = C.halo; g.stroke(); g.fillStyle = col; g.fill(); g.restore(); }
      for (const [c, w] of [[C.halo, 6.5], [col, 2.8]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, 9.5, 0, 7); if (hit) { g.moveTo(x - 5.5, y - 5.5); g.lineTo(x + 5.5, y + 5.5); g.moveTo(x + 5.5, y - 5.5); g.lineTo(x - 5.5, y + 5.5); } else for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(x + a * 6, y + b * 6); g.lineTo(x + a * 15, y + b * 15); } g.stroke(); }
      if (!hit) { g.fillStyle = col; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
      tag(g, hit ? 'Du bist raus' : sos ? 'Du rufst Hilfe' : 'Du', x, y + 19, { night: this.night, size: hit || sos ? 13 : 11, fill: hit ? '#fff' : sos ? '#1a0d00' : C.me, bg: hit ? '#d3202f' : sos ? C.help : undefined });
    }
    for (const p of nodes) if (p.status === 'help' || p === this.selected) this.edge(p, C);
    if (busy) this.need();
  }
  drawPlayer(p, now, C, boxes) {
    const g = this.g, [x, y] = p.s, age = now - p.fixAt, live = age < LIVE, hit = p.status === 'hit', sos = p.status === 'help', sel = p === this.selected, N = this.night;
    if (x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40) return;
    const col = sos ? C.help : hit ? C.hit : !live ? (N ? '#a8392c' : '#c9ccc4') : this.both ? (N ? C.mesh : p.side ? '#ffc825' : '#4d93ff') : C.mesh;
    if (sel) { g.strokeStyle = C.halo; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 17, 0, 7); g.stroke(); g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); }
    if (live && p.heading != null && !hit) { // kleiner Pfeil in Laufrichtung
      g.save(); g.translate(x, y); g.rotate(p.heading * Math.PI / 180 + this.rot); g.beginPath(); g.moveTo(0, -20); g.lineTo(6, -11); g.lineTo(-6, -11); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = C.halo; g.lineWidth = 3; g.stroke(); g.fillStyle = N ? col : '#fff'; g.fill(); g.restore();
    }
    g.beginPath(); g.arc(x, y, hit || sos ? 9 : 7, 0, 7); g.fillStyle = C.halo; g.strokeStyle = C.halo; g.lineWidth = 6.5; g.stroke(); g.fill(); if (sos) { g.fillStyle = col; g.fill(); }
    g.lineWidth = 3; g.strokeStyle = col; if (!live) g.setLineDash([3.5, 3]); g.stroke(); g.setLineDash([]);
    if (hit) { g.lineWidth = 2.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); g.stroke(); }
    if (sos) { g.fillStyle = C.halo; g.fillRect(x - 1.5, y - 5.5, 3, 6.5); g.fillRect(x - 1.5, y + 2.6, 3, 3); }
    // Schild: erste freie Stelle unten, oben, rechts, links. Ist keine frei, entfällt es (die Teamliste zeigt alle).
    const text = [p.name, hit && 'Hit', sos && 'Hilfe', !live && fmtAge(age)].filter(Boolean).join(' · '), o = { night: N, size: sel || sos ? 12 : 10, ...(sos ? { bg: C.help, fill: '#1a0d00' } : hit ? { fill: '#ff8b96' } : !live ? { fill: '#c9ccc4' } : {}) }, d = hit || sos || sel ? 17 : 13;
    const [, , , bh] = tag(g, text, 0, 0, { ...o, test: true }), S = [[x, y + d, 'center'], [x, y - d - bh, 'center'], [x + d, y - bh / 2, 'left'], [x - d, y - bh / 2, 'right']];
    const fit = S.find(([a, b, al]) => { const B = tag(g, text, a, b, { ...o, align: al, test: true }); return boxes.every(q => B[0] > q[2] || B[2] < q[0] || B[1] > q[3] || B[3] < q[1]); }) || (sel || sos ? S[0] : null);
    if (fit) boxes.push(tag(g, text, fit[0], fit[1], { ...o, align: fit[2] }));
  }
  edge(p, C) { // Pfeil am Rand, wenn der Spieler außerhalb des Bildes ist
    const [x, y] = p.s, T = (this.top || 100) + 14, B = this.h - (this.bottom || 90), cx = this.w / 2, cy = (T + B) / 2;
    if (x > 10 && x < this.w - 10 && y > T - 20 && y < B) return;
    const dx = x - cx, dy = y - cy, k = Math.min((this.w / 2 - 28) / Math.abs(dx || 1e-9), ((B - T) / 2 - 14) / Math.abs(dy || 1e-9));
    const g = this.g, ex = cx + dx * k, ey = cy + dy * k;
    g.save(); g.translate(ex, ey); g.rotate(Math.atan2(dy, dx)); g.beginPath(); g.moveTo(15, 0); g.lineTo(-8, 11); g.lineTo(-3, 0); g.lineTo(-8, -11); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.halo; g.stroke(); g.fillStyle = p.status === 'help' ? C.help : C.mesh; g.fill(); g.restore();
    const left = ex > cx; tag(g, p.name, ex + (left ? -18 : 18), ey - 8, { night: this.night, align: left ? 'right' : 'left' });
  }
}
// Höhenlinien aus dem Raster (Marching Squares), einmal berechnet: [normale, jede fünfte]
function contours(r, step = r.span > 160 ? 10 : 5) {
  const out = [new Path2D(), new Path2D()], N = r.n, P = i => (i / (N - 1) * 2 - 1) * r.size, base = r.min || 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const v = [r.h[j * N + i], r.h[j * N + i + 1], r.h[(j + 1) * N + i + 1], r.h[(j + 1) * N + i]].map(h => h + base), lo = Math.min(...v), hi = Math.max(...v), C = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    for (let L = Math.ceil(lo / step) * step; L < hi; L += step) {
      const x = []; for (let k = 0; k < 4; k++) { const a = v[k], b = v[(k + 1) % 4]; if (a < L === b < L) continue; const t = (L - a) / (b - a), [p, q] = [C[k], C[(k + 1) % 4]]; x.push([P(p[0] + (q[0] - p[0]) * t), P(p[1] + (q[1] - p[1]) * t)]); }
      const o = out[Math.round(L / step) % 5 ? 0 : 1]; for (let k = 0; k + 1 < x.length; k += 2) { o.moveTo(...x[k]); o.lineTo(...x[k + 1]); }
    }
  }
  return out;
}
