// Minimap: runde Karte in Blickrichtung. Der verfolgte Mitspieler ist hell, wer außerhalb ist, steht als Pfeil am Rand.
import { toNorm, metersPerNorm, meshLinks, distance, fmtDist, ringFor } from './geo.js';
import { LIVE } from './team.js';
import { paintZone, badge } from './zones.js';
import { glyph } from './marks.js';
const DAY = { bg: '#050706', dial: '#0d1210', ring: '#7d8a83', cone: '#ffffff', ink: '#f4f7f5', dim: '#a9b5af', mesh: '#3df5d6', help: '#ff8a1f', aim: '#ffffff', north: '#ff4d3d',
  fill: { forest: '#13211a', grass: '#18251a', farm: '#171c14', sand: '#211f17', water: '#0f2836', settle: '#191b1a', pitch: '#1c2a20' }, line: '#3c4a43', build: '#56655e' };
const NIGHT = { bg: '#040000', dial: '#0c0302', ring: '#7a2018', cone: '#ff5a45', ink: '#ff6a55', dim: '#c53b2c', mesh: '#d42c1c', help: '#ff8a70', aim: '#ffb3a6', north: '#ff6a55',
  fill: { forest: '#160504', grass: '#1a0706', farm: '#180605', sand: '#1d0807', water: '#060000', settle: '#180605', pitch: '#1d0807' }, line: '#421009', build: '#5c170e' };
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), calm = matchMedia('(prefers-reduced-motion: reduce)');
export class Mini {
  on = false; night = false; players = []; areas = []; me = null; rally = null; selected = null; ring = 0; span = 0; rot = 0; onTap = null;
  constructor(cv, footer, header) {
    this.cv = cv; this.g = cv.getContext('2d'); this.footer = footer; this.header = header; this.hits = [];
    const again = new ResizeObserver(() => { if (this.on) { this.size(); this.need(); } }); again.observe(cv); again.observe(footer);
    cv.addEventListener('click', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, d = 36;
      for (const h of this.hits) { const q = Math.hypot(h.x - x, h.y - y); if (q < d) { d = q; best = h.p; } }
      this.onTap?.(best);
    });
  }
  open() { this.on = true; this.ring = this.span = 0; this.turned = false; this.size(); this.need(); }
  close() { this.on = false; cancelAnimationFrame(this.raf); this.raf = 0; }
  need() { if (this.on && !this.raf) this.raf = requestAnimationFrame(t => { this.raf = 0; this.draw(t); }); }
  size() { // größter Kreis zwischen Kopfzeile und Tasten, im Querformat links neben den Tasten
    this.dpr = Math.min(devicePixelRatio || 1, 3); this.w = this.cv.clientWidth; this.h = this.cv.clientHeight; this.cv.width = this.w * this.dpr; this.cv.height = this.h * this.dpr;
    const f = this.footer.getBoundingClientRect(), top = this.header.getBoundingClientRect().bottom + 10, flat = innerHeight <= 480, left = 0, cv = this.cv.getBoundingClientRect();
    const bottom = flat ? this.h - 10 : f.top - 10, right = flat ? f.left - 8 : cv.width;
    this.cx = (left + right) / 2; this.cy = (top + bottom) / 2;
    this.r = Math.max(60, Math.min((bottom - top) / 2, this.cx - left - 8, right - this.cx - 8, 330));
  }
  text(s, x, y, size, weight, color, align = 'center') {
    const g = this.g; g.font = `${weight} ${size}px Mono, ui-monospace, monospace`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = this.C.bg; g.strokeText(s, x, y + 1); g.fillStyle = color; g.fillText(s, x, y + 1);
  }
  draw(t) {
    const g = this.g, C = this.C = this.night ? NIGHT : DAY, dt = Math.min(100, t - (this.lt || t)); this.lt = t; let busy = false;
    const { cx, cy } = this, R = this.r, r = R - clamp(R * .075, 9, 18), inner = r - 34, now = Date.now(), me = this.me, soft = ms => calm.matches ? 1 : 1 - Math.exp(-dt / ms); this.hits = [];
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = C.bg; g.fillRect(0, 0, this.w, this.h);
    this.watchCase(cx, cy, R, r); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fillStyle = C.dial; g.fill();
    if (!me?.pos) { this.text('Noch kein GPS', cx, cy - 12, 20, 800, C.ink); this.text('Am besten unter freiem Himmel', cx, cy + 14, 15, 600, C.dim); return; }
    // Blickrichtung ist oben. Ohne Kompass bleibt Norden oben
    const want = me.heading == null ? 0 : -me.heading * TAU / 360, off = ((want - this.rot + Math.PI) % TAU + TAU) % TAU - Math.PI;
    if (this.turned) { this.rot += off * soft(120); if (Math.abs(off) > .004) busy = true; } else { this.rot = want; this.turned = true; }
    const P = this.players.filter(p => p.pos).map(p => ({ p, d: distance(me.pos, p.pos), fresh: now - p.fixAt < LIVE })), sel = P.find(h => h.p === this.selected);
    this.ring = ringFor(P.map(h => h.d), sel?.d, this.ring); this.span ||= this.ring;
    this.span += (this.ring - this.span) * soft(160); if (Math.abs(this.ring - this.span) > this.ring * .004) busy = true; else this.span = this.ring;
    const k = metersPerNorm(me.pos[0]), m = toNorm(...me.pos), px = inner / this.span, c = Math.cos(this.rot), s = Math.sin(this.rot);
    if (!this.at || calm.matches || Math.hypot(m[0] - this.at[0], m[1] - this.at[1]) * k > 100) this.at = m; else { const q = soft(300); this.at = [this.at[0] + (m[0] - this.at[0]) * q, this.at[1] + (m[1] - this.at[1]) * q]; if (Math.hypot(m[0] - this.at[0], m[1] - this.at[1]) * k > .2) busy = true; }
    const o = this.at, put = n => { const x = (n[0] - o[0]) * k * px, y = (n[1] - o[1]) * k * px; return [x * c - y * s, x * s + y * c]; };
    // Gelände, bewusst dunkel
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
    for (const a of this.areas) {
      const [ax, ay] = put(toNorm(a.lat, a.lon)); if (Math.hypot(ax, ay) > a.radius * px * 1.5 + r) continue;
      g.save(); g.translate(cx + ax, cy + ay); g.rotate(this.rot); g.scale(px, -px);
      for (const [n, col] of Object.entries(C.fill)) if (a.paths[n]) { g.fillStyle = col; g.fill(a.paths[n], 'evenodd'); }
      g.lineCap = 'round'; for (const [n, w, col] of [['stream', 2, C.fill.water], ['path', 1.4, C.line], ['track', 2.2, C.line], ['street', 3, C.line], ['road', 4, C.line]]) if (a.paths[n]) { g.strokeStyle = col; g.lineWidth = w / px; g.stroke(a.paths[n]); }
      if (a.paths.building) { g.fillStyle = C.build; g.fill(a.paths.building, 'evenodd'); }
      g.restore();
    }
    if (me.heading != null) { const q = g.createRadialGradient(cx, cy, 0, cx, cy, inner); q.addColorStop(0, C.cone + '40'); q.addColorStop(1, C.cone + '12'); g.fillStyle = q; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, inner, -TAU / 4 - .5, -TAU / 4 + .5); g.fill(); }
    g.restore();
    g.strokeStyle = C.ring; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, inner, 0, TAU); g.stroke(); g.globalAlpha = .45; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, inner / 2, 0, TAU); g.stroke(); g.globalAlpha = 1;
    const boxes = [], label = (str, x, y, size, col, must) => {
      g.font = `700 ${size}px Mono, ui-monospace, monospace`; const w = g.measureText(str).width + 6, B = [x - w / 2, y - size * .6, x + w / 2, y + size * .6];
      const free = B[0] > 2 && B[2] < this.w - 2 && boxes.every(q => B[0] > q[2] || B[2] < q[0] || B[1] > q[3] || B[3] < q[1]); if (!free && !must) return false; boxes.push(B); this.text(str, x, y, size, 700, col); return true;
    };
    for (let i = 0; i < 72; i++) { // Kompassring dreht sich mit
      const a = this.rot + i / 72 * TAU, big = i % 6 === 0; if (i % 18 === 0) { if (i) { const w = ['N', 'O', 'S', 'W'][i / 18], x = cx + Math.cos(a - TAU / 4) * (r - 13), y = cy + Math.sin(a - TAU / 4) * (r - 13); this.text(w, x, y, 13, 700, C.dim); } continue; }
      g.strokeStyle = C.ring; g.globalAlpha = big ? .9 : .4; g.lineWidth = big ? 2 : 1.2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2)); g.lineTo(cx + Math.cos(a) * (r - (big ? 10 : 6)), cy + Math.sin(a) * (r - (big ? 10 : 6))); g.stroke(); g.globalAlpha = 1;
    }
    // Norden wandert am Rand mit, die feste Marke oben ist die eigene Blickrichtung
    { const a = this.rot - TAU / 4, x = cx + Math.cos(a) * (r - 13), y = cy + Math.sin(a) * (r - 13); this.text('N', x, y, 18, 850, C.north); boxes.push([x - 10, y - 10, x + 10, y + 10]); }
    for (const h of P) {
      const n = toNorm(...h.p.pos); let q = h.p.mini; if (!q || calm.matches || Math.hypot(q[0] - n[0], q[1] - n[1]) * k > 150) q = n; else { const z = soft(350); q = [q[0] + (n[0] - q[0]) * z, q[1] + (n[1] - q[1]) * z]; if (Math.hypot(q[0] - n[0], q[1] - n[1]) * k > .3) busy = true; } h.p.mini = q;
      const [x, y] = put(q), d = Math.hypot(x, y); h.a = Math.atan2(y, x); h.out = d > inner + 1; const e = h.out ? r - 15 : d; h.x = cx + Math.cos(h.a) * e; h.y = cy + Math.sin(h.a) * e; h.rx = cx + x; h.ry = cy + y;
      this.hits.push(h); boxes.push([h.x - 13, h.y - 13, h.x + 13, h.y + 13]);
    }
    for (const z of this.zones?.list() || []) {
      const [x, y] = put(toNorm(...z.pos)), d = Math.hypot(x, y), rr = this.zones.cfg.rad * px, look = this.night ? 'night' : 'dark'; let bx = cx + x, by = cy + y;
      if (d - rr < r) { const p = new Path2D(); p.arc(cx + x, cy + y, rr, 0, TAU); g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip(); paintZone(g, p, cx + x, cy + y, rr, z, this.side, look, this.zones.split.has(z.id)); g.restore(); }
      if (d > inner - 6) { bx = cx + x / d * (r - 15); by = cy + y / d * (r - 15); } else if (rr > 30) by -= rr; badge(g, bx, by, z, this.side, look, 10); boxes.push([bx - 12, by - 12, bx + 12, by + 12]);
      if (d > inner - 6 && !this.selected) label(fmtDist(d / px), cx + x / d * (r - 44), cy + y / d * (r - 44), 13, C.dim);
    }
    for (const i of this.board?.list('m') || []) { // Marker, außerhalb am Rand
      if (this.hidden?.has(i.id)) continue; const [x, y] = put(toNorm(...i.d.p)), d = Math.hypot(x, y), e = Math.min(1, (r - 15) / (d || 1)); if (e < 1 && i.d.s !== 'foe' && i.d.s !== 'med') continue; glyph(g, cx + x * e, cy + y * e, e < 1 ? 7 : 9, i.d.s, i.d.c, this.night); boxes.push([cx + x * e - 10, cy + y * e - 10, cx + x * e + 10, cy + y * e + 10]);
    }
    boxes.push([cx - 15, cy - 15, cx + 15, cy + 15]);
    // Reichweite am Ring: dort, wo gerade niemand steht
    const at = [.75, .25, .6, .4, .9, .1].map(a => [cx + Math.cos(a * Math.PI) * inner, cy + Math.sin(a * Math.PI) * inner]).find(([x, y]) => P.every(h => Math.abs(h.x - x) > 46 || Math.abs(h.y - y) > 34)) || [cx, cy + inner]; boxes.push([at[0] - 26, at[1] - 10, at[0] + 26, at[1] + 10]);
    // Mesh-Linien, am Kreis abgeschnitten
    const live = P.filter(h => h.fresh).concat(now - me.fixAt < LIVE && !me.watch ? { p: me, rx: cx, ry: cy } : []);
    g.save(); g.beginPath(); g.arc(cx, cy, inner, 0, TAU); g.clip(); g.strokeStyle = C.mesh; g.lineWidth = 2; g.globalAlpha = .55;
    for (const [i, j] of meshLinks(live.map(h => h.p.pos))) { g.beginPath(); g.moveTo(live[i].rx, live[i].ry); g.lineTo(live[j].rx, live[j].ry); g.stroke(); }
    g.globalAlpha = 1; if (sel) { g.strokeStyle = C.aim; g.lineWidth = 2.5; g.setLineDash([2, 7]); g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(sel.rx, sel.ry); g.stroke(); g.setLineDash([]); }
    g.restore();
    if (this.rally) { const [x, y] = put(toNorm(...this.rally.pos)), d = Math.hypot(x, y), e = Math.min(1, (r - 15) / (d || 1)), X = cx + x * e, Y = cy + y * e; g.beginPath(); for (let i = 0; i < 3; i++) g.lineTo(X + 12 * Math.sin(i * TAU / 3), Y - 12 * Math.cos(i * TAU / 3)); g.closePath(); g.lineWidth = 7; g.strokeStyle = C.bg; g.stroke(); g.lineWidth = 3.5; g.strokeStyle = C.mesh; g.stroke(); boxes.push([X - 13, Y - 13, X + 13, Y + 13]); label(e < 1 ? fmtDist(d / px) : 'Sammeln', X + (e < 1 ? -x / d * 32 : 0), Y + (e < 1 ? -y / d * 24 : 24), 13, C.mesh); }
    const rank = h => h === sel ? 2 : h.p.status === 'help' ? 1 : 0; P.sort((a, b) => rank(a) - rank(b));
    for (const h of P) this.mark(h, h === sel, C);
    for (const h of P.toReversed()) { // Wichtige zuerst beschriften
      const top = h === sel, sos = h.p.status === 'help', col = top ? C.aim : sos ? C.help : C.ink;
      if (h.out) { const i = r - 46; label(top || sos ? `${h.p.name} ${fmtDist(h.d)}` : fmtDist(h.d), clamp(cx + Math.cos(h.a) * (top || sos ? i - 26 : i), 60, this.w - 60), cy + Math.sin(h.a) * i, top ? 16 : 13, col, top); }
      else label(h.p.name, h.x, h.y + (top ? 31 : 24), top ? 16 : 13, col, false) || label(h.p.name, h.x, h.y - (top ? 31 : 24), top ? 16 : 13, col, top);
    }
    this.text(fmtDist(this.ring), ...at, 15, 700, C.dim);
    // Ich, immer in der Mitte
    g.beginPath(); if (me.heading != null) { g.moveTo(cx, cy - 16); g.lineTo(cx + 11, cy + 12); g.lineTo(cx, cy + 6); g.lineTo(cx - 11, cy + 12); } else g.arc(cx, cy, 9, 0, TAU);
    g.closePath(); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = C.bg; g.stroke(); g.fillStyle = me.status === 'help' ? C.help : me.status === 'hit' ? C.bg : C.ink; g.fill();
    if (me.status === 'hit') { g.lineWidth = 2.5; g.strokeStyle = C.ink; g.stroke(); label('Du bist raus', cx, cy + 30, 15, C.ink, true); }
    if (busy) this.need();
  }
  watchCase(x, y, R, r) { // Uhrengehäuse: gebürstetes Metall, nachts nur eine dunkle Fassung
    const g = this.g; g.beginPath(); g.arc(x, y, R, 0, TAU);
    if (this.night) g.fillStyle = '#1d0705'; else { const q = g.createConicGradient ? g.createConicGradient(.6, x, y) : g.createLinearGradient(x - R, y - R, x + R, y + R); [['#6d7470', 0], ['#e9eeeb', .12], ['#7b827e', .25], ['#3b413e', .4], ['#b9c0bc', .55], ['#f3f6f4', .63], ['#59605c', .8], ['#6d7470', 1]].forEach(([c, s]) => q.addColorStop(s, c)); g.fillStyle = q; }
    g.fill(); g.lineWidth = 1.5; g.strokeStyle = this.night ? '#4a120d' : '#1b1f1d'; g.stroke(); g.beginPath(); g.arc(x, y, r + 3, 0, TAU); g.fillStyle = '#000'; g.fill();
  }
  mark(h, top, C) {
    const g = this.g, { x, y, p } = h, hit = p.status === 'hit', sos = p.status === 'help', col = top ? C.aim : sos ? C.help : C.mesh; g.globalAlpha = h.fresh ? 1 : .65;
    if (h.out) { const R = top ? 15 : 11; g.save(); g.translate(x, y); g.rotate(h.a + TAU / 4); g.beginPath(); g.moveTo(0, -R); g.lineTo(R * .8, R * .75); g.lineTo(0, R * .35); g.lineTo(-R * .8, R * .75); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.bg; g.stroke(); g.fillStyle = hit && !top ? C.dim : col; g.fill(); g.restore(); g.globalAlpha = 1; return; }
    const R = top ? 13 : 10; g.beginPath(); g.arc(x, y, R, 0, TAU); g.lineWidth = 5; g.strokeStyle = C.bg; g.stroke(); g.fillStyle = hit || !h.fresh ? C.bg : col; g.fill(); if (hit || !h.fresh) { g.lineWidth = 3; g.strokeStyle = top ? C.aim : hit ? C.dim : col; if (!h.fresh) g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]); }
    if (hit) { g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 4.5, y - 4.5); g.lineTo(x + 4.5, y + 4.5); g.moveTo(x + 4.5, y - 4.5); g.lineTo(x - 4.5, y + 4.5); g.stroke(); }
    if (sos) { g.fillStyle = h.fresh ? C.bg : col; g.fillRect(x - 1.5, y - 5.5, 3, 6.5); g.fillRect(x - 1.5, y + 2.6, 3, 3); }
    if (top) { g.strokeStyle = C.aim; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R + 6, 0, TAU); g.stroke(); }
    g.globalAlpha = 1;
  }
}
