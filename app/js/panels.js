// Fenster rund um die gemeinsame Tafel: Rad, Marker, Linien, Flächen, Messen, Chat, Listen
import { Board, Sync } from './board.js';
import { distance, bearing, fmtDist, fmtAge, toNorm, metersPerNorm } from './geo.js';
import { mgrs, parseGrid } from './grid.js';
import { glyph, tint, TYPE, SHAPES, COLORS, CNAME, pathLength, areaSize, fmtArea, blocked } from './marks.js';
import { heightAt, loadRelief } from './relief.js';
import { searchPlace } from './osm.js';
import * as store from './store.js';
const { local } = store, $ = id => document.getElementById(id), now = () => Date.now(), onclick = (id, f) => $(id).addEventListener('click', f), show = (id, on) => { $(id).hidden = !on; }, round = p => p.map(v => +v.toFixed(6));
const QUICK = ['Verstanden', 'Negativ', 'Unterwegs', 'Gegner gesichtet', 'Wo seid ihr?', 'Brauche Deckung', 'Brauche BBs', 'Alles sicher'], REACT = { ok: 'Verstanden', no: 'Nein', go: 'Unterwegs' };
const STYLE = { l: [['line', 'Linie'], ['arrow', 'Pfeile'], ['dash', 'Gestrichelt']], a: [['hatch', 'Schraffur'], ['grid', 'Gitter'], ['solid', 'Voll'], ['none', 'Leer']] }, KIND = { m: 'Marker', l: 'Linie', a: 'Fläche' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#g-' + n); s.append(u); return s; };

export function panels(A) { // A: map, holo, mini, say, dock, undock, li, copy, speak, target, me, team, net, demo, online
  const { map } = A; let board = new Board(0), sync = null, key = '', saveTimer, unread = 0, flushed = 0, cur = null, view = {};
  const night = () => map.night, name = i => i.d.n || (i.y === 'm' ? TYPE[i.d.s] : KIND[i.y]), pin = (kind, c, s = 11) => { const v = el('canvas'), k = Math.min(3, devicePixelRatio || 1); v.width = v.height = 30 * k; const g = v.getContext('2d'); g.scale(k, k); glyph(g, 15, 15, s, kind, c, night()); return v; };
  const mark = i => { if (i.y === 'm') return pin(i.d.s, i.d.c); const v = el('canvas'), k = Math.min(3, devicePixelRatio || 1); v.width = v.height = 30 * k; const g = v.getContext('2d'); g.scale(k, k); g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = i.d.c === 5 && !night() ? '#777' : tint(i.d.c, night()); g.beginPath(); if (i.y === 'l') { g.moveTo(4, 24); g.lineTo(12, 13); g.lineTo(18, 18); g.lineTo(26, 6); } else i.d.o ? g.arc(15, 15, 10, 0, 7) : g.rect(5, 6, 20, 18); g.stroke(); return v; };
  const centre = i => i.y === 'm' ? i.d.p : i.d.o ? i.d.q[0] : i.y === 'l' ? i.d.q[i.d.q.length >> 1] : [0, 1].map(k => i.d.q.reduce((n, p) => n + p[k], 0) / i.d.q.length);
  // ---------- Stand halten ----------
  async function start(code, side) {
    const k = `board.${code}.${side}`; key = A.demo ? '' : k; board = new Board(side); const mine = board; sync = new Sync(board, A.me.id, m => A.net ? A.net.send(m) : Promise.resolve(false)); map.board = A.holo.board = A.mini.board = board; map.hidden = A.holo.hidden = A.mini.hidden = new Set(); unread = 0; badge(); view = {}; endAim();
    if (key) { const o = await store.get('kv', k); if (board !== mine) return; if (o) { board.load(o); (o.hidden || []).forEach(h => map.hidden.add(h)); unread = o.unread || 0; badge(); } for (const old of local.get('boards', []).filter(x => x !== k).slice(4)) store.del('kv', old); local.set('boards', [k, ...local.get('boards', []).filter(x => x !== k)].slice(0, 5)); }
    redraw(); if (A.online) online();
  }
  const save = () => { if (!key) return; clearTimeout(saveTimer); const k = key, b = board; saveTimer = setTimeout(() => store.put('kv', k, { ...b.dump(), hidden: [...map.hidden], unread }).catch(() => {}), 500); };
  function changed() { save(); if (A.online) { sync.flush(); flushed = now(); } redraw(); }
  function online() { sync?.flush(); sync?.hello(now() + 300 + Math.random() * 900); }
  function tick() { if (!sync) return; if (A.online) { if (board.pending.size && now() - flushed > 3000) { flushed = now(); sync.flush(); } sync.tick(); } drawItem(); if ($('d-marks').open) drawMarks(); if ($('d-chat').open) drawChat(); }
  function packet(k) {
    if (!sync || k.g !== board.side) return; const r = sync.on(k); if (!r) return; if (!r.changed) { if ($('d-chat').open) drawChat(); return; } save();
    for (const i of r.fresh) {
      if (i.by === A.me.id) continue; const fresh = now() - i.t < 120000;
      if (i.y === 'c') { if (!$('d-chat').open || view.tab) { unread++; badge(); } if (fresh) { const me = mentions(i.d.s); if (!$('d-chat').open || view.tab) A.say(`${i.n}: ${i.d.s}`, () => openChat(), true); A.speak(`${i.n}: ${i.d.s}`); navigator.vibrate?.(me ? [200, 100, 200] : 60); } }
      else if (fresh && 'mla'.includes(i.y)) { A.say(`${i.n}: ${KIND[i.y]} „${name(i)}“`, () => openItem(i, true), true); if (i.d.s === 'foe') { A.speak(`${i.n} meldet Gegner`); navigator.vibrate?.(200); } }
    }
    redraw();
  }
  function redraw() { map.need(); A.holo.need(); A.mini.need(); if (cur && !board.get(cur)) { $('d-item').close(); cur = null; } drawItem(); drawMarks(); drawChat(); }
  const badge = () => { show('unread', unread > 0); $('unread').textContent = unread > 9 ? '9+' : unread; $('chat').ariaLabel = unread ? `Chat, ${unread} neu` : 'Chat'; };
  const who = () => ({ id: A.me.id, name: A.me.name });

  // ---------- Rad ----------
  const wheel = document.querySelector('.wheel'); [...wheel.children].forEach((b, i) => { const a = i * Math.PI / 4; b.style.setProperty('--x', Math.sin(a) * 112 + 'px'); b.style.setProperty('--y', -Math.cos(a) * 112 + 'px'); });
  const ringAt = () => { if ($('ring').hidden) return; wheel.style.left = map.w / 2 + 'px'; wheel.style.top = map.h * map.cy + 'px'; $('r-grid').style.top = map.h * map.cy + 166 + 'px'; $('r-grid').textContent = mgrs(map.center); };
  function ring(pos) { A.undock(); if (map.sketch) return; map.follow = false; map.goto(pos); map.aim = true; show('ring', true); document.body.classList.add('ring'); show('rally', !A.me.watch); $('rally').lastElementChild.textContent = 'Sammeln'; ringAt(); navigator.vibrate?.(30); map.need(); }
  function endRing() { show('ring', false); document.body.classList.remove('ring'); map.aim = false; map.need(); }
  const pickRing = f => () => { const p = round(map.center); endRing(); f(p); };
  onclick('r-copy', pickRing(p => A.copy(mgrs(p), 'Koordinaten kopiert'))); onclick('r-foe', pickRing(p => quick(p, 'foe', 0))); onclick('r-med', pickRing(p => quick(p, 'med', 1)));
  onclick('r-point', pickRing(() => drop())); onclick('r-dist', pickRing(p => draw('d', { q: [p] }))); onclick('r-line', pickRing(p => draw('l', { q: [p] }))); onclick('r-area', pickRing(p => draw('a', { q: [p] })));
  function quick(p, s, c) { const i = board.add('m', { p, s, c, n: '' }, who()); changed(); A.say(`${TYPE[s]} markiert. Zum Benennen antippen`, () => openItem(i)); }

  // ---------- Marker setzen, ändern, verschieben ----------
  let form = null; const seg = (row, L, on, pickIt) => { row.replaceChildren(...L.map(([id, label, node]) => { const b = el('button'); b.type = 'button'; b.ariaPressed = String(id === on); b.ariaLabel = label; if (node) b.append(node); if (row.classList.contains('dots')) b.style.setProperty('--c', tint(id, night())); else b.append(el('span', '', label)); b.onclick = () => pickIt(id); return b; })); };
  const dots = (row, on, f) => seg(row, COLORS.map((_, i) => [i, CNAME[i]]), on, f);
  function drop(item = null, move = false) {
    const last = local.get('last', { s: 'circle', c: 1 }); form = { item, move, s: item?.d.s ?? last.s, c: item?.d.c ?? last.c, tab: SHAPES.taktik.some(s => s[0] === (item?.d.s ?? last.s)) ? 'taktik' : 'basis' };
    map.follow = false; $('i-drop').value = item?.d.n || ''; if (item) map.goto(item.d.p, Math.max(map.z, 16)); A.dock('d-drop', move ? 'Marker verschieben' : item ? 'Marker bearbeiten' : 'Marker setzen'); $('drop-ok').textContent = move ? 'Hierher' : item ? 'Speichern' : 'Hier setzen'; drawDrop();
  }
  function drawDrop() {
    if (!form) return; map.aim = !form.item || form.move; map.ghost = { id: form.item?.id, s: form.s, c: form.c, n: $('i-drop').value.trim() }; if (!map.aim) map.ghost = null; else map.need();
    $('d-drop').querySelector('.hint').hidden = !map.aim; for (const t of ['basis', 'taktik']) $('s-' + t).ariaSelected = String(form.tab === t);
    seg($('shapes'), SHAPES[form.tab].map(([s, n]) => [s, n, pin(s, form.c)]), form.s, s => { form.s = s; if (s === 'foe' && !form.item) form.c = 0; drawDrop(); }); dots($('cols'), form.c, c => { form.c = c; drawDrop(); }); map.need();
  }
  for (const t of ['basis', 'taktik']) onclick('s-' + t, () => { form.tab = t; if (!SHAPES[t].some(s => s[0] === form.s)) form.s = SHAPES[t][0][0]; drawDrop(); });
  $('i-drop').addEventListener('input', drawDrop);
  $('f-drop').addEventListener('submit', e => {
    e.preventDefault(); const d = { s: form.s, c: form.c, n: $('i-drop').value.trim() }, p = round(map.center), old = form.item && board.get(form.item.id); if (!form.item) { local.set('last', { s: d.s, c: d.c }); board.add('m', { p, ...d }, who()); A.say('Marker gesetzt, dein Team sieht ihn'); } else if (old) board.edit(old, form.move ? { ...d, p } : d); $('d-drop').close(); changed();
  });
  function endAim() { form = null; map.ghost = null; if ($('ring').hidden) map.aim = false; map.need(); } $('d-drop').addEventListener('close', () => { if (!$('d-drop').open) endAim(); });

  // ---------- Linie, Fläche, Messen ----------
  let sk = null, hill = [], asked = 0;
  function draw(y, o = {}) { // y: l, a oder d
    const last = local.get('pen', { c: 3, l: 'arrow', a: 'hatch' }), d = o.item?.d; sk = map.sketch = { y, id: o.item?.id, item: o.item, q: (d?.q || o.q || []).map(p => [...p]), c: y === 'd' ? 2 : d?.c ?? last.c, t: d?.t ?? last.l, f: d?.f ?? last.a, o: d?.o || 0, round: !!d?.o, sight: o.sight };
    map.follow = false; document.body.classList.add('draw'); $('i-draw').value = d?.n || ''; show('dr-look', y !== 'd'); A.dock('d-draw', o.sight ? 'Sichtlinie' : y === 'd' ? 'Entfernung messen' : `${KIND[y]} ${o.item ? 'bearbeiten' : 'zeichnen'}`); $('dr-ok').textContent = y === 'd' ? 'Auf die Karte' : 'Speichern'; drawDraw();
  }
  function drawDraw() {
    if (!sk) return; const n = sk.q.length, full = sk.y === 'a' ? (sk.round ? sk.o > 0 : n > 2) : n > 1; map.need();
    if (sk.y !== 'd') {
      dots($('dr-cols'), sk.c, c => { sk.c = c; drawDraw(); }); const S = STYLE[sk.y].map(([id, l]) => [id, l]);
      if (sk.y === 'a') { seg($('dr-styles'), [['poly', 'Vieleck'], ['circle', 'Kreis'], ...S], null, id => { if (id === 'poly' || id === 'circle') { sk.round = id === 'circle'; sk.o = 0; if (sk.round) sk.q = sk.q.slice(0, 1); } else sk.f = id; drawDraw(); }); [...$('dr-styles').children].forEach((b, i) => { b.ariaPressed = String(i < 2 ? sk.round === (i === 1) : S[i - 2][0] === sk.f); }); }
      else seg($('dr-styles'), S, sk.t, id => { sk.t = id; drawDraw(); });
    }
    const len = pathLength(sk.q, distance); $('dr-sum').textContent = sk.y === 'a' ? (sk.round ? (sk.o ? `Radius ${fmtDist(sk.o)} · ${fmtArea(Math.PI * sk.o ** 2)}` : n ? 'Tippe auf den Rand des Kreises' : 'Tippe auf die Mitte') : full ? `${fmtArea(areaSize(sk.q))} · ${n} Punkte` : 'Tippe die Ecken auf der Karte an') : n > 1 ? [fmtDist(len), n === 2 || sk.y === 'd' ? `${Math.round(bearing(sk.q[0], sk.q.at(-1)))}°` : '', `${n} Punkte`].filter(Boolean).join(' · ') : 'Tippe auf der Karte den nächsten Punkt an';
    $('dr-ok').disabled = !full; $('dr-undo').disabled = $('dr-clear').disabled = !n; show('dr-prof', false); show('dr-sight', false); if (sk.y !== 'a' && n > 1) profile(len);
  }
  async function reliefFor(q) { // gespeichertes Gelände, sonst einmal laden
    const fits = a => a?.relief && q.every(p => distance(p, [a.lat, a.lon]) < a.relief.size * .98), a = [...map.areas, ...hill].find(fits); if (a || A.demo || !navigator.onLine) return a || null;
    const lat = (Math.min(...q.map(p => p[0])) + Math.max(...q.map(p => p[0]))) / 2, lon = (Math.min(...q.map(p => p[1])) + Math.max(...q.map(p => p[1]))) / 2, r = Math.max(400, ...q.map(p => distance(p, [lat, lon]) * 1.15)); if (r > 4000 || now() - asked < 1500) return null; asked = now();
    try { const h = { lat, lon, radius: r, relief: await loadRelief(lat, lon, r, AbortSignal.timeout(12000)) }; hill = [h, ...hill].slice(0, 4); return h; } catch { return null; }
  }
  async function profile(len) {
    const s = sk, q = s.q.map(p => [...p]), a = await reliefFor(q); if (sk !== s || JSON.stringify(q) !== JSON.stringify(s.q)) return; if (!a) { if (s.sight) { show('dr-sight', true); $('dr-sight').textContent = 'Keine Höhendaten für dieses Gelände geladen.'; } return; }
    const N = 90, k = metersPerNorm(a.lat), o = toNorm(a.lat, a.lon), H = [], leg = q.slice(1).map((p, i) => distance(q[i], p)); for (let i = 0; i <= N; i++) { let d = len * i / N, j = 0; while (j < leg.length - 1 && d > leg[j]) d -= leg[j++]; const t = leg[j] ? Math.min(1, d / leg[j]) : 0, n = toNorm(q[j][0] + (q[j + 1][0] - q[j][0]) * t, q[j][1] + (q[j + 1][1] - q[j][1]) * t); H.push(heightAt(a.relief, (n[0] - o[0]) * k, (o[1] - n[1]) * k) + (a.relief.min || 0)); }
    show('dr-prof', true); const c = $('dr-prof'), D = Math.min(3, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; c.width = w * D; c.height = h * D; const g = c.getContext('2d'), lo = Math.min(...H), hi = Math.max(...H), sp = Math.max(10, hi - lo), X = i => 44 + (w - 56) * i / N, Y = v => h - 20 - (h - 34) * (v - lo) / sp, ink = night() ? '#ff5a48' : '#111311'; g.scale(D, D);
    g.beginPath(); g.moveTo(X(0), h - 18); H.forEach((v, i) => g.lineTo(X(i), Y(v))); g.lineTo(X(N), h - 18); g.closePath(); g.fillStyle = night() ? '#3a0e09' : '#dfe6da'; g.fill(); g.beginPath(); H.forEach((v, i) => g.lineTo(X(i), Y(v))); g.lineWidth = 2.5; g.strokeStyle = night() ? '#ff5a48' : '#1d7c34'; g.stroke();
    g.fillStyle = ink; g.font = '600 10px Mono, monospace'; g.textAlign = 'left'; g.fillText(Math.round(hi) + ' m', 4, 16); g.fillText(Math.round(lo) + ' m', 4, h - 20); g.fillText('0', X(0), h - 5); g.textAlign = 'right'; g.fillText(fmtDist(len), X(N), h - 5);
    let up = 0, down = 0; for (let i = 1; i <= N; i++) { const d = H[i] - H[i - 1]; d > 0 ? up += d : down -= d; } const sees = q.length === 2 ? blocked(H) : undefined; if (sees != null) { g.strokeStyle = night() ? '#ff9a86' : '#c91f2f'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(0), Y(H[0])); g.lineTo(X(N), Y(H[N])); g.stroke(); }
    show('dr-sight', true); $('dr-sight').textContent = `${Math.round(up)} m rauf, ${Math.round(down)} m runter.` + (sees === undefined ? '' : sees === null ? ' Freie Sicht nach Geländeform, Bäume und Häuser zählen nicht mit.' : ` Keine freie Sicht: Nach ${fmtDist(len * sees)} steht ein Hügel im Weg.`);
  }
  onclick('dr-undo', () => { if (sk.o) sk.o = 0; else sk.q.pop(); drawDraw(); }); onclick('dr-clear', () => { sk.q = []; sk.o = 0; drawDraw(); });
  onclick('dr-ok', () => {
    const q = sk.q.map(round), n = $('i-draw').value.trim(), [y, d] = sk.y === 'a' ? ['a', { q, c: sk.c, f: sk.f, n, ...(sk.round && { o: Math.round(sk.o) }) }] : ['l', { q, c: sk.c, t: sk.y === 'd' ? 'dash' : sk.t, n: sk.y === 'd' ? `${fmtDist(pathLength(q, distance))} · ${Math.round(bearing(q[0], q.at(-1)))}°` : n }];
    const old = sk.item && board.get(sk.item.id); if (sk.y !== 'd') local.set('pen', { c: sk.c, l: sk.t, a: sk.f }); if (old) board.set({ ...old, v: old.v + 1, d, sig: undefined }); else if (!sk.item) board.add(y, d, who()); $('d-draw').close(); changed(); A.say(`${KIND[y]} ${old ? 'geändert' : 'gespeichert, dein Team sieht sie'}`);
  });
  $('d-draw').addEventListener('close', () => { if ($('d-draw').open) return; sk = map.sketch = null; document.body.classList.remove('draw'); map.need(); });
  function tap(pos) { // Karte wurde angetippt: true, wenn das hier verarbeitet ist
    if (!$('ring').hidden) { endRing(); return true; } if (!sk) return !!form;
    if (sk.y === 'a' && sk.round && sk.q.length) sk.o = Math.min(5000, Math.max(2, distance(sk.q[0], pos))); else if (sk.q.length < 60) sk.q.push(pos); navigator.vibrate?.(15); drawDraw(); return true;
  }

  // ---------- Karteikarte ----------
  function openItem(i, fly) { if (!board.get(i.id)) return; cur = i.id; map.hidden.delete(i.id); if (fly) { map.follow = false; map.goto(centre(i), Math.max(map.z, 16.5)); } A.dock('d-item', name(i)); $('d-item-h').replaceChildren(mark(i), el('span', '', name(i))); show('it-move', i.y === 'm'); show('it-sight', i.y === 'm'); drawItem(); }
  function drawItem() { const i = cur && $('d-item').open && board.get(cur); if (!i) return; const p = centre(i), me = A.me?.pos; $('it-mgrs').textContent = mgrs(p); $('it-sub').textContent = [i.n, fmtAge(now() - i.t), i.y === 'l' ? `${fmtDist(pathLength(i.d.q, distance))} lang` : i.y === 'a' ? fmtArea(i.d.o ? Math.PI * i.d.o ** 2 : areaSize(i.d.q)) : '', me ? `${fmtDist(distance(me, p))} entfernt` : ''].filter(Boolean).join(' · '); for (const b of ['it-sight', 'it-dist']) $(b).disabled = !me; }
  const it = f => () => { const i = board.get(cur); if (i) f(i); };
  onclick('it-copy', it(i => A.copy(mgrs(centre(i)), 'Koordinaten kopiert'))); onclick('it-edit', it(i => i.y === 'm' ? drop(i) : draw(i.y, { item: i }))); onclick('it-move', it(i => drop(i, true))); onclick('it-go', it(i => { $('d-item').close(); A.target({ item: i, name: name(i), get pos() { const n = board.get(i.id); return n && centre(n); } }); }));
  onclick('it-sight', it(i => draw('d', { q: [A.me.pos, centre(i)], sight: true }))); onclick('it-dist', it(i => draw('d', { q: [A.me.pos, centre(i)] }))); onclick('it-del', it(i => { board.remove(i); $('d-item').close(); changed(); A.say(`${name(i)} gelöscht`, () => { const x = board.items.get(i.id); if (x?.x) { board.set({ ...i, v: x.v + 1, sig: undefined }); changed(); } }, false, 'Rückgängig'); }));

  // ---------- Liste ----------
  let marksKey = '';
  function drawMarks() {
    if (!$('d-marks').open) { marksKey = ''; return; } const me = A.me?.pos, L = board.list('m', 'l', 'a').sort((a, b) => b.t - a.t), r = map.rally, Z = map.zones?.list() || [], far = p => me ? fmtDist(Math.round(distance(me, p) / 5) * 5) : '', k = JSON.stringify([L.map(i => [i.id, i.v, far(centre(i))]), [...map.hidden], r?.at, Z.length, night(), Math.floor(now() / 3e4)]); if (k === marksKey) return; marksKey = k;
    const eye = id => { const b = el('button', 'ic'), off = map.hidden.has(id); b.append(icon(off ? 'off' : 'eye')); b.ariaLabel = off ? 'Einblenden' : 'Ausblenden'; b.onclick = () => { off ? map.hidden.delete(id) : map.hidden.add(id); save(); drawMarks(); map.need(); }; return b; };
    const row = i => { const x = A.li(name(i), `${i.n} · ${fmtAge(now() - i.t)}`, () => openItem(i, true), [], far(centre(i))); x.prepend(mark(i)); x.append(eye(i.id)); if (map.hidden.has(i.id)) x.classList.add('old'); const b = x.querySelector('button'); b.style.cssText = 'flex:1;border:0;background:none;padding:8px 0;text-align:left;text-transform:none;min-height:54px'; return x; };
    const G = []; const group = (t, rows) => { if (!rows.length) return; const d = el('section'), u = el('ul', 'list'); u.append(...rows); d.append(el('h3', '', t), u); G.push(d); };
    if (r) group('Sammelpunkt', [A.li('Sammeln', r.by || '', () => { map.follow = false; map.goto(r.pos, 17); }, A.me.rally ? [['Beenden', () => A.rally(null)]] : [], far(r.pos))]);
    if (Z.length) { const x = A.li(`${Z.length} ${Z.length === 1 ? 'Ziel' : 'Ziele'}`, 'Zum Einnehmen', () => $('m-zones').click()); x.append(eye('zones')); group('Ziele', [x]); }
    group('Marker', L.filter(i => i.y === 'm').map(row)); group('Linien', L.filter(i => i.y === 'l').map(row)); group('Flächen', L.filter(i => i.y === 'a').map(row));
    if (!G.length) G.push(el('p', 'hint', 'Noch nichts markiert. Drück lange auf die Karte oder nimm die Tasten oben.')); $('k-list').replaceChildren(...G);
  }
  onclick('k-point', () => drop()); onclick('k-line', () => draw('l')); onclick('k-area', () => draw('a'));

  // ---------- Chat ----------
  let chatKey = '', reply = null, more = null; const names = () => [A.me, ...A.team.list()].map(p => p.name), mentions = s => s.toLocaleLowerCase('de').includes('@' + A.me.name.toLocaleLowerCase('de'));
  function openChat() { A.dock('d-chat'); view.tab = ''; more = null; tabs(); $('log').scrollTop = 1e6; }
  function tabs() {
    for (const [id, t] of [['t-all', ''], ['t-notes', 'notes'], ['t-brief', 'brief']]) $(id).ariaSelected = String((view.tab || '') === t); show('log', !view.tab); show('write', !view.tab); show('page', !!view.tab); chatKey = '';
    if (!view.tab) { unread = 0; badge(); save(); drawChat(); drawQuick(); return; } const b = board.get('brief'); $('i-page').value = view.tab === 'notes' ? local.get('notes', '') : b?.d.s || ''; $('i-page').placeholder = view.tab === 'notes' ? 'Nur für dich, bleibt auf diesem Handy' : 'Auftrag, Funkkanal, Zeiten, Treffpunkte'; $('i-page').ariaLabel = view.tab === 'notes' ? 'Notizen' : 'Briefing'; $('b-page').textContent = view.tab === 'notes' ? 'Speichern' : 'Für alle speichern'; $('page-hint').textContent = view.tab === 'notes' ? 'Notizen sieht niemand außer dir.' : b ? `Zuletzt geändert von ${b.n}` : 'Das Briefing sieht dein ganzes Team.';
  }
  onclick('t-all', () => { view.tab = ''; tabs(); $('log').scrollTop = 1e6; }); onclick('t-notes', () => { view.tab = 'notes'; tabs(); }); onclick('t-brief', () => { view.tab = 'brief'; tabs(); });
  onclick('b-page', () => { const s = $('i-page').value.trim(); if (view.tab === 'notes') { local.set('notes', s); A.say('Notizen gespeichert'); } else { if (s) board.add('b', { s }, who(), 'brief'); else { const b = board.get('brief'); if (b) board.remove(b); } changed(); tabs(); A.say('Briefing gespeichert'); } $('b-page').textContent = 'Gespeichert'; });
  function rich(p, s) { const N = names().sort((a, b) => b.length - a.length); let i = 0; while (i < s.length) { const at = s.indexOf('@', i); if (at < 0) break; const n = N.find(n => s.slice(at + 1, at + 1 + n.length).toLocaleLowerCase('de') === n.toLocaleLowerCase('de')); if (at > i) p.append(s.slice(i, at)); if (n) { p.append(el('mark', '', s.slice(at, at + 1 + n.length))); i = at + 1 + n.length; } else { p.append('@'); i = at + 1; } } p.append(s.slice(i)); }
  function drawChat() {
    if (!$('d-chat').open || view.tab) return; const L = board.list('c', 'm', 'l', 'a').sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)), R = board.list('r'), k = JSON.stringify([L.map(i => [i.id, i.v]), R.map(i => [i.id, i.v]), [...board.pending], more, A.online]); if (k === chatKey) return; chatKey = k;
    const log = $('log'), end = log.scrollHeight - log.scrollTop - log.clientHeight < 60, hm = t => new Date(t).toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' });
    log.replaceChildren(...(L.length ? L.map(i => {
      if (i.y !== 'c') { const x = el('li', 'sys'), b = el('button', '', 'Zeigen'); b.onclick = () => openItem(i, true); x.append(el('span', '', `${i.n}: ${KIND[i.y]} „${name(i)}“`), b); return x; }
      const mine = i.by === A.me.id, x = el('li', mine ? 'me' : mentions(i.d.s) ? 'at' : ''), h = el('header'), w = el('span', '', mine ? `${i.n} (Du)` : i.n), t = el('time', '', hm(i.t)); h.append(w, t); x.append(h); const pl = A.team.list().find(p => p.id === i.by && p.pos); if (pl) { w.style.cursor = 'pointer'; w.onclick = () => { A.undock(); A.target(pl, true); }; }
      const q = i.d.r && board.items.get(i.d.r); if (i.d.r) x.append(el('blockquote', '', q && !q.x ? `${q.n}: ${q.d.s}` : 'Gelöschte Nachricht')); const p = el('p'); rich(p, i.d.s); x.append(p);
      const by = {}; for (const r of R) if (r.d.m === i.id && REACT[r.d.e]) (by[r.d.e] ??= []).push(r.n); if (Object.keys(by).length) { const d = el('div', 're'); for (const [e, n] of Object.entries(by)) d.append(el('span', '', `${REACT[e]}: ${n.slice(0, 3).join(', ')}${n.length > 3 ? ` +${n.length - 3}` : ''}`)); x.append(d); }
      if (board.pending.has(i.id)) x.append(el('p', 'wait', 'Wartet auf Empfang, geht dann von selbst raus'));
      const m = el('button', 'more'); m.append(icon(more === i.id ? 'close' : 'plus')); m.ariaLabel = 'Antworten oder reagieren'; m.onclick = () => { more = more === i.id ? null : i.id; drawChat(); }; x.append(m);
      if (more === i.id) { const d = el('div', 'tools'), b = (s, f, c) => { const v = el('button', c, s); v.onclick = () => { more = null; f(); drawChat(); }; d.append(v); }; for (const [e, s] of Object.entries(REACT)) b(s, () => react(i, e)); b('Antworten', () => { reply = i; drawReply(); $('i-chat').focus(); }); b('Kopieren', () => A.copy(i.d.s, 'Text kopiert')); if (mine) b('Löschen', () => { board.remove(i); changed(); }, 'warn'); x.append(d); } return x;
    }) : [el('li', 'none', 'Noch keine Nachrichten. Schreib deinem Team oder tippe unten auf einen fertigen Text.')])); if (end) log.scrollTop = log.scrollHeight; else if (more) [...log.children].find(x => x.querySelector('.tools'))?.scrollIntoView({ block: 'nearest' });
  }
  function react(i, e) { const id = `r-${i.id}-${A.me.id}`, old = board.get(id); if (old?.d.e === e) board.remove(old); else board.add('r', { m: i.id, e }, who(), id); changed(); }
  function drawReply() { show('reply', !!reply); if (reply) $('reply').firstElementChild.textContent = `Antwort an ${reply.n}: ${reply.d.s}`; } onclick('reply-x', () => { reply = null; drawReply(); });
  function drawQuick() { const v = $('i-chat').value, m = v.match(/@([^\s@]*)$/), L = m ? A.team.list().map(p => p.name).filter(n => n.toLocaleLowerCase('de').startsWith(m[1].toLocaleLowerCase('de'))).slice(0, 8).map(n => ['@' + n, () => { $('i-chat').value = v.slice(0, m.index) + '@' + n + ' '; $('i-chat').focus(); drawQuick(); }]) : v ? [] : QUICK.map(s => [s, () => send(s)]); $('quick').replaceChildren(...L.map(([s, f]) => { const b = el('button', '', s); b.onclick = f; return b; })); show('quick', L.length > 0); }
  function send(s) { s = s.trim().slice(0, 400); if (!s) return; board.add('c', { s, ...(reply && { r: reply.id }) }, who()); reply = null; drawReply(); changed(); $('log').scrollTop = 1e6; }
  $('i-chat').addEventListener('input', drawQuick); $('f-chat').addEventListener('submit', e => { e.preventDefault(); const v = $('i-chat').value; $('i-chat').value = ''; send(v); drawQuick(); });
  onclick('chat-tall', () => { const on = $('d-chat').classList.toggle('tall'); $('chat-tall').ariaPressed = String(on); $('chat-tall').ariaLabel = on ? 'Chat kleiner anzeigen' : 'Chat groß anzeigen'; });

  // ---------- Suche ----------
  $('f-find').addEventListener('submit', async e => {
    e.preventDefault(); const v = $('i-find').value.trim(), low = v.toLocaleLowerCase('de'); if (!v) return; $('i-find').blur(); const go = (p, z = 17) => { map.follow = false; map.goto(p, z); }, out = []; const p = parseGrid(v); $('hits').replaceChildren();
    if (p) { go(p); ring(p); return; }
    for (const pl of A.team.list()) if (pl.pos && pl.name.toLocaleLowerCase('de').includes(low)) out.push(A.li(pl.name, 'Mitspieler', () => { A.undock(); A.target(pl, true); })); for (const i of board.list('m', 'l', 'a')) if (name(i).toLocaleLowerCase('de').includes(low)) out.push(A.li(name(i), `${KIND[i.y]} von ${i.n}`, () => openItem(i, true)));
    $('hits').append(...out); $('find-info').textContent = 'Suche Orte…'; let R = []; try { if (!A.demo) R = await searchPlace(v); $('find-info').textContent = R.length || out.length ? '' : A.demo ? 'Nichts gefunden. In der Demo gibt es keine Ortssuche.' : 'Nichts gefunden. Versuch es mit dem Ortsnamen.'; } catch { $('find-info').textContent = 'Ortssuche nicht erreichbar.'; } $('hits').append(...R.map(r => A.li(r.name.split(',')[0], r.name.split(',').slice(1, 4).join(','), () => go(r.pos, 16))));
  });
  return { start, measure: () => draw('d'), packet, online, tick, tap, ring, ringAt, endRing, openItem, openChat, openMarks: drawMarks, reliefFor, get hill() { return hill; }, stop() { endRing(); if (key && board.items.size) store.put('kv', key, { ...board.dump(), hidden: [...map.hidden], unread }).catch(() => {}); clearTimeout(saveTimer); sync = null; key = ''; board = new Board(0); map.board = A.holo.board = A.mini.board = null; map.sketch = null; cur = null; } };
}
