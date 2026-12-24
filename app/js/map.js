import { toNorm, fromNorm, metersPerNorm, mul, apply, invert, meshLinks, fmtDist, fmtAge } from './geo.js';
import { LIVE } from './team.js';
import { paintZone, badge } from './zones.js';
// Farben nach dem Vorbild von Orientierungslauf-Karten: Violett ist dort der Aufdruck auf der Karte
const DAY = {
  paper: '#f4ecd6', forest: '#a9cf97', scrub: '#c9dc9c', grass: '#fbdf8c', farm: '#fbeab4', water: '#7cc4e8', sand: '#efdcae',
  settle: '#e5dccb', pitch: '#e9c983', building: '#3a2c22', road: '#d99a5b', street: '#fffaf0', casing: '#8a6a4c', track: '#6b4a2f',
  path: '#6b4a2f', stream: '#2c8fc4', rail: '#3a2c22', fence: '#7d6a58', cliff: '#3a2c22',
  mesh: '#a3107c', halo: '#fffdf6', ink: '#2a1c12', help: '#d0300a', me: '#14110e', rally: '#a3107c', edge: '#8a6a4c' };
const NIGHT = {
  paper: '#080202', forest: '#150504', scrub: '#1b0706', grass: '#260a08', farm: '#200807', water: '#050101', sand: '#260a08',
  settle: '#1f0807', pitch: '#260a08', building: '#5e1510', road: '#6e1c14', street: '#4d130e', casing: '#1a0504', track: '#6e1c14',
  path: '#5e1812', stream: '#5e1812', rail: '#5e1510', fence: '#4d130e', cliff: '#5e1510',
  mesh: '#d8261a', halo: '#080202', ink: '#e8402f', help: '#ff6a4d', me: '#ff8066', rally: '#d8261a', edge: '#4d130e' };
const FILL = ['settle', 'farm', 'grass', 'sand', 'forest', 'scrub', 'pitch', 'water', 'building'];
const LINE = { // Breite in Metern, Mindestbreite in Pixeln, Strichmuster in Pixeln
  stream: [2.5, 1.6], fence: [.6, 1, [2, 3]], cliff: [1, 1.6], rail: [2, 1.6], street: [5, 2.4], road: [8, 3.4], track: [2.6, 1.8, [11, 4]], path: [1.2, 1.4, [4, 3.5]] };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class GeoMap {
  x = 0.5; y = 0.34; z = 16; rot = 0; cy = .5; night = false; tilesOn = true;
  areas = []; plans = []; me = null; players = []; rally = null; selected = null; follow = true;
  tiles = new Map(); pulses = []; planOnly = null; onTap = null; onHold = null; onMove = null;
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
        if (e.timeStamp - last < 300) { this.zoomBy(1, ...p); last = 0; } else { last = e.timeStamp; this.onTap?.(this.hit(...p)); }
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
  addArea(a) {
    a.paths = {};
    for (const [k, feats] of Object.entries(a.layers)) {
      const p = a.paths[k] = new Path2D();
      for (const f of feats) for (const r of f) for (let i = 0; i < r.length; i += 2) i ? p.lineTo(r[i], r[i + 1]) : p.moveTo(r[0], r[1]);
    }
    this.areas.push(a); this.need();
  }
  set(m) { const d = this.dpr; this.g.setTransform(m[0] * d, m[1] * d, m[2] * d, m[3] * d, m[4] * d, m[5] * d); }
  draw(t) {
    const g = this.g, C = this.night ? NIGHT : DAY, M = this.M; this.C = C;
    this.set([1, 0, 0, 1, 0, 0]);
    g.globalAlpha = 1; g.fillStyle = this.night && this.tilesOn ? '#f4ecd6' : C.paper; g.fillRect(0, 0, this.w, this.h);
    if (this.planOnly) { this.drawPlan(this.planOnly, M, 1); return; }
    if (this.tilesOn) {
      this.drawTiles(M);
      if (this.night) { // helle Kacheln umkehren und rot einfärben
        g.globalCompositeOperation = 'difference'; g.fillStyle = '#fff'; g.fillRect(0, 0, this.w, this.h);
        g.globalCompositeOperation = 'multiply'; g.fillStyle = '#7a1a12'; g.fillRect(0, 0, this.w, this.h);
        g.globalCompositeOperation = 'source-over';
      }
    }
    for (const a of this.areas) this.drawArea(a, M, C);
    for (const p of this.plans) this.drawPlan(p, M, this.night ? .4 : 1);
    this.set([1, 0, 0, 1, 0, 0]);
    this.drawTeam(t || performance.now(), M, C);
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
  tile(z, x, y) {
    const k = `${z}/${x}/${y}`; let t = this.tiles.get(k);
    if (t) { this.tiles.delete(k); this.tiles.set(k, t); if (!t.bad || performance.now() - t.bad < 20000) return t; }
    if (!navigator.onLine || this.loading > 8) return null;
    const img = new Image(); t = { img }; this.tiles.set(k, t); this.loading = (this.loading || 0) + 1;
    img.onload = () => { t.ok = true; this.loading--; this.need(); };
    img.onerror = () => { t.bad = performance.now(); this.loading--; this.need(); };
    img.src = `https://tile.openstreetmap.org/${k}.png`;
    if (this.tiles.size > 240) this.tiles.delete(this.tiles.keys().next().value);
    return t;
  }
  drawTiles(M) {
    const z = clamp(Math.round(this.z), 2, 19), n = 2 ** z, I = invert(M);
    const q = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(p => apply(I, ...p));
    const lo = i => Math.floor(clamp(Math.min(...q.map(p => p[i])), 0, .999999999) * n), hi = i => Math.floor(clamp(Math.max(...q.map(p => p[i])), 0, .999999999) * n);
    const [x0, x1, y0, y1] = [lo(0), hi(0), lo(1), hi(1)];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 120) return;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const t = this.tile(z, x, y); let img = t?.ok && t.img, d = 0;
      while (!img && d < 4 && z - ++d > 1) { const u = this.tiles.get(`${z - d}/${x >> d}/${y >> d}`); img = u?.ok && u.img; }
      if (!img) continue;
      const s = 256 >> d, m = 2 ** d;
      this.set(mul(M, [1 / n / 256, 0, 0, 1 / n / 256, x / n, y / n]));
      this.g.drawImage(img, (x % m) * s, (y % m) * s, s, s, 0, 0, 256.6, 256.6);
    }
  }
  pulse(id) { if (!calm.matches && !this.night) { this.pulses.push({ id, t: performance.now() }); this.need(); } }
  text(s, x, y, C, size = 14, weight = 700, align = 'left') {
    const g = this.g; g.font = `${weight} ${size}px Overpass, system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = C.halo; g.strokeText(s, x, y + 1); g.fillText(s, x, y + 1);
  }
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
    const boxes = [];
    for (const z of this.zones?.list() || []) {
      const [x, y] = apply(M, ...toNorm(...z.pos)), r = Math.max(9, this.zones.cfg.rad * this.pxPerM), c = new Path2D(); if (x < -r || y < -r || x > this.w + r || y > this.h + r) continue;
      c.arc(x, y, r, 0, 7); const look = this.night ? 'night' : 'paper', b = r > 34 ? y - r : y; paintZone(g, c, x, y, r, z, this.side, look, this.zones.split.has(z.id)); badge(g, x, b, z, this.side, look); boxes.push([x - 16, b - 16, x + 16, b + 16]);
    }
    for (const [i, j, d] of links) {
      const a = live[i].s, b = live[j].s, w = clamp(5 - d / 45, 1.4, 5);
      g.lineCap = 'round'; g.strokeStyle = C.halo; g.globalAlpha = .75; g.lineWidth = w + 3; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      g.strokeStyle = C.mesh; g.globalAlpha = clamp(1.1 - d / 400, .5, .95); g.lineWidth = w; g.stroke(); g.globalAlpha = 1;
    }
    this.pulses = this.pulses.filter(p => t - p.t < 600);
    for (const p of this.pulses) for (const [i, j] of links) {
      const [a, b] = live[i].id === p.id ? [live[i], live[j]] : live[j].id === p.id ? [live[j], live[i]] : []; if (!a) continue;
      const k = 1 - (1 - (t - p.t) / 600) ** 3; g.fillStyle = C.mesh; g.strokeStyle = C.halo; g.lineWidth = 2;
      g.beginPath(); g.arc(a.s[0] + (b.s[0] - a.s[0]) * k, a.s[1] + (b.s[1] - a.s[1]) * k, 4.5, 0, 7); g.fill(); g.stroke(); busy = true;
    }
    if (this.rally) {
      const [x, y] = apply(M, ...toNorm(...this.rally.pos)); // Startdreieck der OL-Karte
      g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(x + 19 * Math.sin(i * 2.0944), y - 19 * Math.cos(i * 2.0944)); g.closePath();
      g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = C.halo; g.stroke(); g.lineWidth = 4; g.strokeStyle = C.rally; g.stroke();
      g.fillStyle = C.rally; this.text('Sammeln', x, y + 24, C, 14, 800, 'center'); boxes.push([x - 34, y - 20, x + 34, y + 34]);
    }
    if (me) {
      const [x, y] = me.s, r = (me.acc || 0) * this.pxPerM;
      if (r > 16 && r < 600) { g.fillStyle = C.me; g.globalAlpha = .1; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; }
      boxes.push([x - 16, y - 16, x + 16, y + 16]);
    }
    for (const p of nodes) boxes.push([p.s[0] - 12, p.s[1] - 12, p.s[0] + 12, p.s[1] + 12]);
    for (const p of nodes) this.drawPlayer(p, now, C, boxes, me);
    if (me) {
      const [x, y] = me.s; g.save(); g.translate(x, y); g.beginPath();
      if (me.heading != null) { g.rotate(me.heading * Math.PI / 180 + this.rot); g.moveTo(0, -18); g.lineTo(12, 13); g.lineTo(0, 7); g.lineTo(-12, 13); } else g.arc(0, 0, 10, 0, 7);
      g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = C.halo; g.stroke(); g.fillStyle = me.status === 'help' ? C.help : C.me; g.fill();
      if (me.status === 'hit') { g.fillStyle = C.halo; g.fill(); g.lineWidth = 3.5; g.strokeStyle = C.ink; g.stroke(); }
      g.restore();
      if (me.status === 'hit') { g.fillStyle = C.ink; this.text('Du bist raus', x, y + 32, C, 15, 800, 'center'); }
    }
    for (const p of nodes) if (p.status === 'help' || p === this.selected) this.edge(p, C);
    if (busy) this.need();
  }
  drawPlayer(p, now, C, boxes, me) {
    const g = this.g, [x, y] = p.s, age = now - p.fixAt, live = age < LIVE;
    if (x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40) return;
    const col = p.status === 'help' ? C.help : this.both && p.side ? (this.night ? '#ffb3a6' : '#8a6500') : this.both ? (this.night ? C.mesh : '#1f56b3') : C.mesh;
    g.globalAlpha = live ? 1 : clamp(1 - (age - LIVE) / 240000, .5, .85);
    if (p === this.selected) { g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 20, 0, 7); g.stroke(); }
    if (live && p.heading != null && p.status !== 'hit') {
      g.save(); g.translate(x, y); g.rotate(p.heading * Math.PI / 180 + this.rot); g.beginPath(); g.moveTo(0, -23); g.lineTo(9, -7); g.lineTo(-9, -7); g.closePath();
      g.lineJoin = 'round'; g.strokeStyle = C.halo; g.lineWidth = 4; g.stroke(); g.fillStyle = col; g.fill(); g.restore();
    }
    g.beginPath(); g.arc(x, y, 10, 0, 7); g.strokeStyle = C.halo; g.lineWidth = 5; g.stroke();
    if (p.status === 'hit') { g.beginPath(); g.arc(x, y, 13, 0, 7); g.stroke(); g.fillStyle = C.ink; g.fill(); } // schwarze Scheibe mit Kreuz
    else if (live) { g.fillStyle = col; g.fill(); } else { g.fillStyle = C.halo; g.fill(); g.lineWidth = 3; g.strokeStyle = col; if (!live) g.setLineDash([4, 3.5]); g.stroke(); g.setLineDash([]); }
    if (p.status === 'hit') { g.lineWidth = 3.5; g.lineCap = 'round'; g.strokeStyle = C.halo; g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke(); }
    if (p.status === 'help') { g.fillStyle = C.halo; g.fillRect(x - 1.5, y - 5.5, 3, 6.5); g.fillRect(x - 1.5, y + 2.6, 3, 3); }
    // Name: erste freie Stelle rechts, links, unten, oben. Ist keine frei, entfällt er (die Teamliste zeigt alle).
    const sub = !live ? (p.status === 'hit' ? 'Hit, ' : '') + fmtAge(age) : p.status === 'hit' ? 'Hit' : p.status === 'help' ? 'Hilfe' : '';
    g.font = '700 14px Overpass, system-ui, sans-serif'; const w = Math.max(g.measureText(p.name).width, sub ? g.measureText(sub).width : 0) + 4, h = sub ? 32 : 17;
    const spot = [[x + 16, y - h / 2], [x - 16 - w, y - h / 2], [x - w / 2, y + 16], [x - w / 2, y - 22 - h]]
      .find(([a, b]) => boxes.every(q => a > q[2] || a + w < q[0] || b > q[3] || b + h < q[1])) || (p === this.selected || p.status === 'help' ? [x + 16, y - h / 2] : null);
    if (spot) {
      boxes.push([spot[0], spot[1], spot[0] + w, spot[1] + h]); g.fillStyle = C.ink;
      this.text(p.name, spot[0], spot[1] + 8, C); if (sub) { g.fillStyle = p.status === 'help' && live ? C.help : C.ink; this.text(sub, spot[0], spot[1] + 24, C, 13, 600); }
    }
    g.globalAlpha = 1;
  }
  edge(p, C) { // Pfeil am Rand, wenn der Spieler außerhalb des Bildes ist
    const [x, y] = p.s, T = 84, B = this.h - (this.bottom || 130), cx = this.w / 2, cy = (T + B) / 2;
    if (x > 10 && x < this.w - 10 && y > T - 20 && y < B) return;
    const dx = x - cx, dy = y - cy, k = Math.min((this.w / 2 - 28) / Math.abs(dx || 1e-9), ((B - T) / 2 - 14) / Math.abs(dy || 1e-9));
    const g = this.g, ex = cx + dx * k, ey = cy + dy * k;
    g.save(); g.translate(ex, ey); g.rotate(Math.atan2(dy, dx)); g.beginPath(); g.moveTo(15, 0); g.lineTo(-8, 11); g.lineTo(-3, 0); g.lineTo(-8, -11); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.halo; g.stroke(); g.fillStyle = p.status === 'help' ? C.help : C.mesh; g.fill(); g.restore();
    const left = ex > cx; g.fillStyle = C.ink; this.text(p.name, ex + (left ? -18 : 18), ey, C, 14, 700, left ? 'right' : 'left');
  }
}
