// Hologramm: das Gelände als frei drehbares 3D-Modell (WebGL2, ohne Bibliothek)
import { toNorm, metersPerNorm, meshLinks, fmtAge, fmtDist, distance } from './geo.js';
import { heightAt } from './relief.js';
import { LIVE } from './team.js';
import { paintZone, badge } from './zones.js';
import { glyph, tag, TYPE } from './marks.js';
const DAY = { bg: ['#0c3a40', '#031013'], line: [.45, 1, .9], fill: [.03, .17, .19], soft: [.2, .75, .68], build: [.75, 1, .95], water: [.25, .65, 1], text: '#eafffb', halo: '#03181b', mesh: '#ffd23d', help: '#ff7a45', me: '#ffffff', rim: '#7dfbe6',
  tint: { forest: '#0d5a4a', scrub: '#12584f', grass: '#2a6a50', farm: '#1f5c50', water: '#0b4f86', sand: '#4a6350', settle: '#1f4f55', pitch: '#46654c' } };
const NIGHT = { bg: ['#1a0504', '#050101'], line: [.85, .2, .13], fill: [.07, .012, .01], soft: [.5, .11, .07], build: [.9, .28, .2], water: [.6, .1, .07], text: '#ff6a55', halo: '#080202', mesh: '#e8301f', help: '#ff8a70', me: '#ff9a86', rim: '#a8281b',
  tint: { forest: '#220605', scrub: '#280807', grass: '#320b09', farm: '#2c0908', water: '#100202', sand: '#320b09', settle: '#280807', pitch: '#320b09' } };
const COMMON = `#version 300 es
precision highp float;
uniform vec4 uF;uniform vec4 uRot;uniform vec4 uP;uniform float uLift;
vec4 proj(vec3 p){vec2 q=(p.xy-uF.xy)*uF.w;float z=(p.z-uF.z)*uF.w;
 float X=uRot.x*q.x-uRot.y*q.y,Y=uRot.y*q.x+uRot.x*q.y;
 float up=Y*uRot.z+z*uRot.w,to=z*uRot.z-Y*uRot.w,w=4.-to;
 return vec4(X*uP.x,up*uP.y+uP.z*w,(1.2*w-2.4)/1.0,w);}`; // Tiefe: nah genug für alles innerhalb der Scheibe
const FS_HEAD = `#version 300 es
precision highp float;out vec4 o;uniform vec4 uC;uniform float uTime;
float edge(vec2 q){float d=dot(q,q);if(d>1.)discard;return 1.-smoothstep(.8,1.,d)*.75;}
float scan(){return .93+.07*sin(gl_FragCoord.y*1.4);}`;
const SRC = {
  ground: [COMMON + `in vec3 a;uniform float uEx,uSize;out vec2 q,uv;out float h;void main(){q=(a.xy-uF.xy)*uF.w;uv=a.xy/uSize*.5+.5;h=a.z;gl_Position=proj(vec3(a.xy,a.z*uEx));}`,
    FS_HEAD + `in vec2 q,uv;in float h;uniform sampler2D uT;uniform float uStep;uniform vec3 uL;void main(){float e=edge(q);vec3 c=texture(uT,uv).rgb;
     float f=h/uStep,w=max(fwidth(f),1e-5),l=1.-smoothstep(.4,1.3,abs(fract(f-.5)-.5)/w);l*=1.-smoothstep(.25,.8,w);
     float s=exp(-pow((length(q)-uTime)*9.,2.))*.35;
     o=vec4((c+uL*(l*.24+s))*scan()*(e*.7+.3),1.);}`],
  line: [COMMON + `in vec4 a;in vec4 b;in vec2 c;uniform float uEx,uW;uniform vec2 uV;out vec2 q;out float side;void main(){
     vec4 A=proj(vec3(a.xy,(a.z+a.w)*uEx)),B=proj(vec3(b.xy,(b.z+b.w)*uEx));vec4 P=c.x<.5?A:B;vec2 d=(B.xy/B.w-A.xy/A.w)*uV;d=length(d)<1e-4?vec2(1,0):normalize(d);
     P.xy+=vec2(-d.y,d.x)*c.y*uW/uV*P.w;P.z-=.002*P.w;side=c.y;q=((c.x<.5?a.xy:b.xy)-uF.xy)*uF.w;gl_Position=P;}`,
    FS_HEAD + `in vec2 q;in float side;void main(){float e=edge(q);o=vec4(uC.rgb*scan(),1.)*(uC.a*e*(1.-side*side*.55));}`],
  solid: [COMMON + `in vec4 a;uniform float uEx;out vec2 q;out float t;void main(){q=(a.xy-uF.xy)*uF.w;t=a.w;gl_Position=proj(vec3(a.xy,(a.z+a.w)*uEx));}`,
    FS_HEAD + `in vec2 q;in float t;uniform float uTop;void main(){float e=edge(q);o=vec4(uC.rgb,1.)*(uC.a*e*(.35+.65*clamp(t/uTop,0.,1.)));}`],
};
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), calm = matchMedia('(prefers-reduced-motion: reduce)');
export class Holo {
  yaw = -.5; pitch = 1; R = 300; ex = 2; fx = 0; fy = 0; spin = false; on = false; follow = true; vy = 0; vp = 0; night = false; players = []; me = null; rally = null; selected = null; onTap = null; onTurn = null;
  constructor(cv, over) {
    this.cv = cv; this.over = over; this.g2 = over.getContext('2d'); this.gestures();
    new ResizeObserver(() => { if (this.on) { this.size(); this.need(); } }).observe(over);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; });
    cv.addEventListener('webglcontextrestored', () => { if (this.on) this.build(this.area); });
  }
  init() {
    const gl = this.cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl || gl.isContextLost()) return false;
    this.gl = gl; this.prog = {}; this.bufs = [];
    for (const [k, [v, f]] of Object.entries(SRC)) {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(k + ': ' + gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      this.prog[k] = { p, u: new Proxy({}, { get: (c, n) => c[n] ??= gl.getUniformLocation(p, n) }) };
    }
    return true;
  }
  size() {
    this.dpr = Math.min(devicePixelRatio || 1, 2); this.w = this.over.clientWidth; this.h = this.over.clientHeight;
    for (const c of [this.cv, this.over]) { c.width = this.w * this.dpr; c.height = this.h * this.dpr; }
  }
  open(area, R) {
    if (!this.gl && !this.init()) return false;
    this.on = true; this.size(); this.build(area); this.R = clamp(R, 50, area.radius); this.sweep = performance.now(); this.need(); return true;
  }
  close() { this.on = false; cancelAnimationFrame(this.raf); this.raf = 0; this.free(); }
  free() { for (const b of this.bufs || []) { this.gl?.deleteVertexArray(b.vao); this.gl?.deleteBuffer(b.buf); this.gl?.deleteBuffer(b.idx); } this.bufs = []; if (this.tex) this.gl?.deleteTexture(this.tex); this.tex = null; }
  need() { if (this.on && !this.raf) this.raf = requestAnimationFrame(t => { this.raf = 0; this.draw(t); }); }
  local(pos) { const k = metersPerNorm(this.area.lat), a = toNorm(...pos), o = toNorm(this.area.lat, this.area.lon); return [(a[0] - o[0]) * k, (o[1] - a[1]) * k]; }
  ground(x, y) { return heightAt(this.area.relief, x, y); }
  // ---------- Modell aufbauen ----------
  mesh(data, spec, idx) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const p = this.prog[spec.prog].p, stride = spec.at.reduce((s, a) => s + a[1], 0); let off = 0;
    for (const [n, c] of spec.at) { const l = gl.getAttribLocation(p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, stride * 4, off * 4); off += c; }
    const m = { vao, buf, n: data.length / stride }; if (idx) { m.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); m.n = idx.length; }
    gl.bindVertexArray(null); this.bufs.push(m); return m;
  }
  lines(out, segs) { for (const [a, b] of segs) for (const [t, s] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) out.push(...a, ...b, t, s); return out; }
  drape(feats, up, close) { // Linie in kurze Stücke teilen und auf das Gelände legen
    const segs = [], A = this.area, step = Math.max(6, A.radius / 60), lim = (A.radius * 1.05) ** 2;
    for (const f of feats || []) for (const r of f) for (let i = 0; i + 3 < r.length; i += 2) {
      const [x, y, u, v] = [r[i], r[i + 1], r[i + 2], r[i + 3]], n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / step))); let p = null;
      for (let k = 0; k <= n; k++) { const a = x + (u - x) * k / n, b = y + (v - y) * k / n, q = [a, b, this.ground(a, b), up]; if (p && Math.min(a * a + b * b, p[0] ** 2 + p[1] ** 2) < lim) segs.push([p, q]); p = q; }
    }
    return segs;
  }
  build(area) {
    if (!this.gl && !this.init()) return; this.free(); this.area = area;
    const gl = this.gl, L = area.layers, S = area.radius * 1.03, n = 129, pos = [], idx = [], LINE = { prog: 'line', at: [['a', 4], ['b', 4], ['c', 2]] }, SOLID = { prog: 'solid', at: [['a', 4]] };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * S, y = (j / (n - 1) * 2 - 1) * S; pos.push(x, y, this.ground(x, y)); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const k = j * n + i; idx.push(k, k + 1, k + n, k + 1, k + n + 1, k + n); }
    this.S = S; this.surface = this.mesh(pos, { prog: 'ground', at: [['a', 3]] }, idx);
    const near = f => { const r = f[0]; return r[0] ** 2 + r[1] ** 2 < (area.radius * 1.05) ** 2; };
    const walls = [], edges = [], H = 6;
    for (const f of (L.building || []).filter(near).slice(0, 4000)) for (const r of f) {
      let z = Infinity; for (let i = 0; i < r.length; i += 2) z = Math.min(z, this.ground(r[i], r[i + 1]));
      for (let i = 0; i + 3 < r.length; i += 2) { const p = [r[i], r[i + 1], z], q = [r[i + 2], r[i + 3], z]; edges.push([[...p, H], [...q, H]], [[...p, 0], [...p, H]], [[...p, 0], [...q, 0]]); walls.push(...p, 0, ...q, 0, ...q, H, ...p, 0, ...q, H, ...p, H); }
    }
    // Bäume: kleine Kegel im Raster, nur innerhalb der Waldflächen
    const trees = [], P = area.paths.forest; let tH = 11;
    if (P) {
      const g = document.createElement('canvas').getContext('2d'), d = Math.max(9, area.radius / 34), avoid = ['track', 'path', 'road', 'street', 'stream'].map(k => area.paths[k]).filter(Boolean); g.lineWidth = 9; let s = 7;
      const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
      for (let x = -area.radius; x < area.radius; x += d) for (let y = -area.radius; y < area.radius; y += d) {
        const u = x + rnd() * d * .8, v = y + rnd() * d * .8, h = 6 + rnd() * 5; if (u * u + v * v > area.radius ** 2 || !g.isPointInPath(P, u, v, 'evenodd') || avoid.some(a => g.isPointInStroke(a, u, v))) continue;
        const z = this.ground(u, v), w = 1.9 + d * .06; for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + u, b = a + TAU / 4; trees.push(u + Math.cos(a) * w, v + Math.sin(a) * w, z, 0, u + Math.cos(b) * w, v + Math.sin(b) * w, z, 0, u, v, z, h); }
      }
    }
    const ln = segs => segs.length ? this.mesh(this.lines([], segs), LINE) : null, sol = d => d.length ? this.mesh(d, SOLID) : null;
    this.parts = [
      ['line', ln(this.drape(L.stream, .4)), 'water', 1, 2.6], ['line', ln(this.drape(L.water, .4)), 'water', .9, 2], ['line', ln(this.drape(L.path, .4)), 'line', .6, 1.6],
      ['line', ln(this.drape(L.track, .4)), 'line', .9, 2.8], ['line', ln(this.drape([...L.street || [], ...L.road || []], .4)), 'line', 1, 4], ['line', ln(this.drape([...L.fence || [], ...L.cliff || [], ...L.rail || []], 1)), 'soft', .5, 1.2],
      ['line', ln(this.drape(L.forest, .4)), 'soft', .35, 1.4], ['solid', sol(trees), 'soft', .42, tH], ['solid', sol(walls), 'build', .3, H], ['line', ln(edges), 'build', .95, 1.8]].filter(p => p[1]);
    this.paint();
  }
  paint() { // Flächen (Wald, Wiese, Wasser) als Farbe auf das Gelände
    const gl = this.gl, C = this.night ? NIGHT : DAY, c = document.createElement('canvas'), n = c.width = c.height = 1024, g = c.getContext('2d'), k = n / 2 / this.S, css = v => `rgb(${v.map(x => x * 255 | 0)})`;
    g.fillStyle = css(C.fill); g.fillRect(0, 0, n, n); g.setTransform(k, 0, 0, k, n / 2, n / 2);
    for (const t of ['settle', 'farm', 'grass', 'sand', 'forest', 'scrub', 'pitch', 'water']) if (this.area.paths[t]) { g.fillStyle = C.tint[t]; g.fill(this.area.paths[t], 'evenodd'); }
    if (this.tex) gl.deleteTexture(this.tex); this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }
  setNight(v) { this.night = v; if (this.on && this.gl) this.paint(); this.need(); }
  // ---------- Bedienung ----------
  gestures() {
    const P = new Map(), el = this.over; let moved = 0, base, t0 = 0, ended = 0;
    const at = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pair = () => { const [a, b] = [...P.values()]; return { m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
    const turn = (dx, dy) => { const s = Math.sin(this.pitch) >= 0 ? 1 : -1; this.yaw += dx * s; this.pitch -= dy; };
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); if (!P.size) moved = 0; P.set(e.pointerId, at(e)); this.vy = this.vp = 0; if (this.spin) { this.spin = false; this.onTurn?.(); } if (P.size === 2) { base = pair(); moved = 99; } });
    el.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o) return; const n = at(e), dx = n[0] - o[0], dy = n[1] - o[1]; moved += Math.hypot(dx, dy); P.set(e.pointerId, n);
      if (P.size === 1 && moved > 6) {
        if (e.shiftKey) this.pan(dx, dy); else { turn(dx * .008, dy * .008); const dt = Math.max(8, e.timeStamp - t0); this.vy = this.vy * .5 + dx * .008 / dt * .5; this.vp = this.vp * .5 + dy * .008 / dt * .5; }
      } else if (P.size === 2) { const q = pair(); this.zoom(base.d / q.d); this.pan(q.m[0] - base.m[0], q.m[1] - base.m[1]); base = q; }
      t0 = e.timeStamp; this.need();
    });
    const up = e => {
      if (!P.delete(e.pointerId)) return;
      if (e.timeStamp - t0 > 60 || calm.matches || P.size) this.vy = this.vp = 0;
      if (e.type === 'pointerup' && moved < 8) { const p = at(e); let best = null, d = 34; for (const h of this.heads || []) { const q = Math.min(Math.hypot(h.x - p[0], h.y - p[1]), Math.hypot(h.gx - p[0], h.gy - p[1])); if (q < d) { d = q; best = h.p; } } this.onTap?.(best); }
      this.need();
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(e.deltaY / 600)); this.need(); }, { passive: false });
    this.turn = turn;
  }
  zoom(k) { this.R = clamp(this.R * k, 40, this.area.radius); }
  pan(dx, dy) {
    const s = this.R / (this.w * .47), c = Math.cos(this.yaw), n = Math.sin(this.yaw), X = -dx * s, Y = dy * s / (Math.cos(this.pitch) >= 0 ? 1 : -1);
    this.fx += c * X + n * Y; this.fy += -n * X + c * Y; const d = Math.hypot(this.fx, this.fy), m = this.area.radius * .95; if (d > m) { this.fx *= m / d; this.fy *= m / d; } this.follow = false; this.onTurn?.();
  }
  straight() { this.yaw = Math.round(this.yaw / TAU) * TAU; this.pitch = 1; this.vy = this.vp = 0; this.need(); }
  cam() { // gleiche Rechnung wie im Shader
    const k = Math.min(1, this.h * .62 / this.w), sx = 4 * .87 * k * (1 - .12 * Math.abs(Math.sin(this.pitch))), sy = sx * this.w / this.h;
    return { f: [this.fx, this.fy, this.ground(this.fx, this.fy) * this.ex, 1 / this.R], r: [Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)], p: [sx, sy, .06, 0] };
  }
  screen(K, x, y, z) {
    const a = (x - K.f[0]) * K.f[3], b = (y - K.f[1]) * K.f[3], c = (z - K.f[2]) * K.f[3], X = K.r[0] * a - K.r[1] * b, Y = K.r[1] * a + K.r[0] * b, w = 4 - (c * K.r[2] - Y * K.r[3]);
    return [(X * K.p[0] / w + 1) * this.w / 2, (1 - (Y * K.r[2] + c * K.r[3]) * K.p[1] / w - K.p[2]) * this.h / 2, w];
  }
  draw(t) {
    const dt = Math.min(60, t - (this.lt || t)); this.lt = t; let busy = false;
    if (this.spin) { this.yaw += dt * .00022; busy = true; }
    if (Math.abs(this.vy) + Math.abs(this.vp) > 2e-5 && t) { this.turn(this.vy * dt, this.vp * dt); const k = Math.exp(-dt / 260); this.vy *= k; this.vp *= k; busy = true; }
    if (this.follow && this.me?.pos) { const [x, y] = this.local(this.me.pos), k = 1 - Math.exp(-dt / 300); if (Math.hypot(x, y) < this.area.radius) { this.fx += (x - this.fx) * k; this.fy += (y - this.fy) * k; if (Math.hypot(x - this.fx, y - this.fy) > .4) busy = true; } }
    const gl = this.gl, C = this.night ? NIGHT : DAY; if (!gl) return;
    const K = this.cam(), sw = calm.matches ? 9 : (t - this.sweep) / 900; if (sw < 1.5) busy = true;
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const use = n => { const { p, u } = this.prog[n]; gl.useProgram(p); gl.uniform4fv(u.uF, K.f); gl.uniform4fv(u.uRot, K.r); gl.uniform4fv(u.uP, K.p); gl.uniform1f(u.uEx, this.ex); gl.uniform1f(u.uTime, sw); return u; };
    let u = use('ground'); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    gl.uniform1f(u.uSize, this.S); gl.uniform1f(u.uStep, [1, 2, 5, 10, 20].find(s => (this.area.relief?.span || 0) * this.R / this.area.radius / s < 22) || 50); gl.uniform3fv(u.uL, C.line); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.bindVertexArray(this.surface.vao); gl.drawElements(gl.TRIANGLES, this.surface.n, gl.UNSIGNED_INT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.enable(gl.BLEND); gl.depthMask(false);
    for (const [func, dim] of [[gl.LEQUAL, 1], [gl.GREATER, .16]]) { // verdeckte Teile schimmern schwach durch
      gl.depthFunc(func);
      for (const [prog, m, col, a, w] of this.parts) {
        if (prog === 'solid' && dim < 1) continue; u = use(prog); gl.uniform4f(u.uC, ...C[col], a * dim);
        if (prog === 'line') { gl.uniform1f(u.uW, w * this.dpr * (this.R > 700 ? .7 : 1)); gl.uniform2f(u.uV, this.cv.width, this.cv.height); } else gl.uniform1f(u.uTop, w);
        gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
      }
    }
    gl.bindVertexArray(null); if (this.overlay(K, C, dt)) busy = true; if (busy) this.need();
  }
  text(s, x, y, C, size, weight, align = 'left') { const g = this.g2; g.font = `${weight} ${size}px Mono, ui-monospace, monospace`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = C.halo; g.strokeText(s, x, y + 1); g.fillText(s, x, y + 1); }
  overlay(K, C, dt) { // Spieler liegen immer obenauf, damit niemand hinter einem Hügel verschwindet
    const g = this.g2, now = Date.now(), R = this.R, S = (x, y, z) => this.screen(K, x, y, z); let busy = false; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const ring = (r, z, a, w) => { g.beginPath(); for (let i = 0; i <= 96; i++) { const q = i / 96 * TAU, x = this.fx + Math.cos(q) * R * r, y = this.fy + Math.sin(q) * R * r, s = S(x, y, z == null ? K.f[2] - R * .16 : z); i ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); } g.globalAlpha = a; g.lineWidth = w; g.strokeStyle = C.rim; g.stroke(); g.globalAlpha = 1; };
    ring(1.05, null, .7, 2); ring(1.1, null, .25, 5);
    g.fillStyle = C.rim; const zr = K.f[2] - R * .16;
    for (const [n, q] of [['N', 90], ['O', 0], ['S', 270], ['W', 180]]) { const c = Math.cos(q * TAU / 360), s = Math.sin(q * TAU / 360), p = S(this.fx + c * R * 1.17, this.fy + s * R * 1.17, zr); this.text(n, p[0], p[1], C, n === 'N' ? 18 : 14, 800, 'center'); }
    for (const z of this.zones?.list() || []) {
      const [x, y] = this.local(z.pos), r = this.zones.cfg.rad; if (Math.hypot(x - this.fx, y - this.fy) > R * .97) continue;
      const c = new Path2D(); let far = 0; const s = S(x, y, this.ground(x, y) * this.ex); for (let i = 0; i < 40; i++) { const a = x + Math.cos(i / 40 * TAU) * r, b = y + Math.sin(i / 40 * TAU) * r, q = S(a, b, this.ground(a, b) * this.ex); far = Math.max(far, Math.hypot(q[0] - s[0], q[1] - s[1])); c.lineTo(q[0], q[1]); } c.closePath();
      const look = this.night ? 'night' : 'dark', t = S(x, y, this.ground(x, y) * this.ex + R * .2); paintZone(g, c, s[0], s[1], far, z, this.side, look, this.zones.split.has(z.id)); g.strokeStyle = C.text; g.globalAlpha = .5; g.lineWidth = 2; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(t[0], t[1]); g.stroke(); g.globalAlpha = 1; badge(g, t[0], t[1], z, this.side, look, 12);
    }
    for (const i of this.board?.list('m') || []) { // Marker stehen auf kurzen Stäben im Gelände
      if (this.hidden?.has(i.id)) continue; const [x, y] = this.local(i.d.p); if (Math.hypot(x - this.fx, y - this.fy) > R * .97) continue; const z = this.ground(x, y) * this.ex, s = S(x, y, z), t = S(x, y, z + R * .07); g.strokeStyle = C.text; g.lineWidth = 1.5; g.globalAlpha = .7; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(t[0], t[1]); g.stroke(); g.globalAlpha = 1; glyph(g, t[0], t[1], 9, i.d.s, i.d.c, this.night); tag(g, i.d.n || TYPE[i.d.s], t[0], t[1] + 13, { night: this.night, size: 9 });
    }
    const up = R * .13, place = o => {
      const [x, y] = this.local(o.pos); let h = o.holo; if (!h || calm.matches || Math.hypot(h[0] - x, h[1] - y) > 150) h = [x, y]; else { const k = 1 - Math.exp(-dt / 350); h = [h[0] + (x - h[0]) * k, h[1] + (y - h[1]) * k]; if (Math.hypot(h[0] - x, h[1] - y) > .3) busy = true; } o.holo = h;
      let [a, b] = h; const d = Math.hypot(a - this.fx, b - this.fy), out = d > R; if (out) { a = this.fx + (a - this.fx) * R / d; b = this.fy + (b - this.fy) * R / d; }
      const z = this.ground(a, b) * this.ex, f = S(a, b, z), t = S(a, b, z + up); return { p: o, out, a, b, z, gx: f[0], gy: f[1], x: t[0], y: t[1], w: t[2] };
    };
    const me = this.me?.pos ? place(this.me) : null, H = this.players.filter(p => p.pos).map(place); this.heads = H;
    const live = H.filter(h => now - h.p.fixAt < LIVE).concat(me && !me.p.watch && now - me.p.fixAt < LIVE ? me : []);
    g.lineCap = 'round';
    for (const [i, j, d] of meshLinks(live.map(h => h.p.pos), live.map(h => h.p.side || 0))) { const a = live[i], b = live[j], w = clamp(4.5 - d / 60, 1.3, 4.5); g.strokeStyle = C.mesh; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.globalAlpha = .22; g.lineWidth = w + 6; g.stroke(); g.globalAlpha = .95; g.lineWidth = w; g.stroke(); g.globalAlpha = 1; }
    if (this.rally) { const [x, y] = this.local(this.rally.pos); if (Math.hypot(x - this.fx, y - this.fy) < R) { const z = this.ground(x, y) * this.ex, r = R * .06; g.beginPath(); for (let i = 0; i < 3; i++) { const s = S(x + r * Math.sin(i * TAU / 3), y + r * Math.cos(i * TAU / 3), z); g.lineTo(s[0], s[1]); } g.closePath(); g.strokeStyle = C.mesh; g.lineWidth = 3.5; g.stroke(); const s = S(x, y, z); g.fillStyle = C.mesh; this.text('Sammeln', s[0], s[1] + 20, C, 14, 800, 'center'); } }
    const beam = (h, col) => { const q = g.createLinearGradient(h.gx, h.gy, h.x, h.y || h.gy + 1); q.addColorStop(0, col + '30'); q.addColorStop(1, col); g.strokeStyle = q; g.lineWidth = 3; g.beginPath(); g.moveTo(h.gx, h.gy); g.lineTo(h.x, h.y); g.stroke(); g.fillStyle = col; g.beginPath(); g.arc(h.gx, h.gy, 3, 0, 7); g.fill(); };
    const boxes = H.concat(me || []).map(h => [h.x - 11, h.y - 11, h.x + 11, h.y + 11]);
    for (const h of H.sort((a, b) => b.w - a.w)) {
      const p = h.p, age = now - p.fixAt, fresh = age < LIVE, hit = p.status === 'hit', sos = p.status === 'help', col = sos ? C.help : C.mesh; g.globalAlpha = (fresh ? 1 : .6) * (h.out ? .7 : 1);
      beam(h, hit ? C.text : col); g.beginPath(); g.arc(h.x, h.y, 9, 0, 7); g.fillStyle = C.halo; g.fill(); g.lineWidth = 3; g.strokeStyle = hit ? C.text : col; if (!fresh) g.setLineDash([4, 3]);
      if (fresh && !hit) { g.fillStyle = col; g.fill(); g.strokeStyle = C.halo; } g.stroke(); g.setLineDash([]);
      if (hit) { g.beginPath(); g.moveTo(h.x - 4, h.y - 4); g.lineTo(h.x + 4, h.y + 4); g.moveTo(h.x + 4, h.y - 4); g.lineTo(h.x - 4, h.y + 4); g.stroke(); }
      if (sos) { g.fillStyle = C.halo; g.fillRect(h.x - 1.5, h.y - 5.5, 3, 6.5); g.fillRect(h.x - 1.5, h.y + 2.6, 3, 3); }
      if (p === this.selected) { g.strokeStyle = C.text; g.lineWidth = 2.5; g.beginPath(); g.arc(h.x, h.y, 17, 0, 7); g.stroke(); }
      const sub = [hit && 'Hit', sos && 'Hilfe', !fresh && fmtAge(age), h.out && this.me?.pos && fmtDist(distance(this.me.pos, p.pos))].filter(Boolean).join(', ');
      g.font = '700 14px Mono, ui-monospace, monospace'; const w = Math.max(g.measureText(p.name).width, sub ? g.measureText(sub).width : 0) + 4, hh = sub ? 32 : 17;
      const spot = [[h.x + 14, h.y - hh / 2], [h.x - 14 - w, h.y - hh / 2], [h.x - w / 2, h.y - 15 - hh]].find(([a, b]) => a > 2 && a + w < this.w - 2 && boxes.every(q => a > q[2] || a + w < q[0] || b > q[3] || b + hh < q[1])) || (p === this.selected || sos ? [h.x + 14, h.y - hh / 2] : null);
      if (spot) { boxes.push([spot[0], spot[1], spot[0] + w, spot[1] + hh]); g.fillStyle = C.text; this.text(p.name, spot[0], spot[1] + 8, C, 14, 700); if (sub) this.text(sub, spot[0], spot[1] + 24, C, 13, 600); } g.globalAlpha = 1;
    }
    if (me) { // eigener Pfeil liegt flach auf dem Boden und zeigt in Blickrichtung
      beam(me, C.me); const a = (me.p.heading ?? 0) * TAU / 360, r = R * .055, c = Math.cos(a), s = Math.sin(a), T = me.p.heading == null ? Array.from({ length: 14 }, (_, i) => [Math.cos(i * TAU / 14) * .7, Math.sin(i * TAU / 14) * .7]) : [[0, 1.3], [.85, -.95], [0, -.5], [-.85, -.95]];
      g.beginPath(); for (const [x, y] of T) { const q = S(me.a + (x * c + y * s) * r, me.b + (-x * s + y * c) * r, me.z + up); g.lineTo(q[0], q[1]); } g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.halo; g.stroke(); g.fillStyle = me.p.status === 'help' ? C.help : me.p.status === 'hit' ? C.halo : C.me; g.fill();
      if (me.p.status === 'hit') { g.lineWidth = 2.5; g.strokeStyle = C.me; g.stroke(); g.fillStyle = C.text; this.text('Du bist raus', me.x, me.y - 24, C, 15, 800, 'center'); }
    }
    return busy;
  }
}
