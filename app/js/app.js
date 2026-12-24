import { distance, bearing, fmtDist, fmtAge, fmtDir, fitAffine, apply, invert, toNorm, metersPerNorm } from './geo.js';
import { newCode, showCode, makeInvite, readInvite } from './crypto.js';
import { Team, packet, LIVE } from './team.js';
import { CellNet } from './net.js';
import { SimNet, HOME, demoArea, loadDemo } from './sim.js';
import { panels } from './panels.js';
import { stateAt, stored, savePhotos, dropPhotos, photoLevel } from './imagery.js';
import { GeoMap } from './map.js';
import { loadArea, searchPlace } from './osm.js';
import { loadRelief } from './relief.js';
import { Holo } from './holo.js';
import { Mini } from './mini.js';
import { Zones, SIDES, MAX, clock } from './zones.js';
import * as store from './store.js';
const { local } = store, $ = id => document.getElementById(id), now = () => Date.now();
const onclick = (id, f) => $(id).addEventListener('click', f), show = (id, on) => { $(id).hidden = !on; };
const map = new GeoMap($('map')), holo = new Holo($('gl'), $('over')), mini = new Mini($('mini'), document.querySelector('footer'), document.querySelector('header'));
// In einer eingebetteten Vorschau sind GPS, Kamera und Netz gesperrt: dort läuft nur die Demo
const embedded = self !== top;
let zones = new Zones(), zoneDue = 0, zoneHeard = 0, zoneTick = 0, zoneKey = '', inviteSide = 0;
let net, team, me, code, demo = false, lastSent = { t: 0 }, lastT = 0, wake, gps, gpsError = '', online = false, areas = [], plans = [], heardAt = 0, demoPhoto = null, battery = null;

const good = /^(Suche…|Lade |Gespeichert|Feldplan ist)/; // alles andere in diesen Feldern ist ein Fehler
for (const id of ['load', 'e-plan', 'e-server']) new MutationObserver(() => $(id).classList.toggle('info', good.test($(id).textContent))).observe($(id), { childList: true });

// ---------- Listen ----------
function li(title, sub, onOpen, extra = [], right = '') {
  const el = document.createElement('li'), b = document.createElement(onOpen ? 'button' : 'span'), t = document.createElement('b'), s = document.createElement('small');
  t.textContent = title; s.textContent = sub; b.append(t, s); if (onOpen) b.onclick = onOpen; el.append(b);
  if (right) { const r = document.createElement('span'); r.className = 'far'; r.textContent = right; el.append(r); }
  for (const [label, f] of extra) { const x = document.createElement('button'); x.textContent = label; x.onclick = f; el.append(x); }
  return el;
}
const STATUS = { ok: '', hit: 'Hit', help: 'Braucht Hilfe' }, isLive = p => p === me ? now() - me.fixAt < LIVE : team.live(p);
const sub = p => [STATUS[p.status], p.watch ? 'Schaut zu' : !p.pos ? 'Noch kein GPS' : p !== me && me?.pos ? fmtDir(bearing(me.pos, p.pos)) : '', p.pos ? (isLive(p) ? 'live' : fmtAge(now() - p.fixAt)) : ''].filter(Boolean).join(' · ');
function drawTeam() {
  const ul = $('d-team').querySelector('.list'); if (!$('d-team').open) return;
  const L = team.list().sort((a, b) => (b.status === 'help') - (a.status === 'help') || (me.pos && a.pos && b.pos ? distance(me.pos, a.pos) - distance(me.pos, b.pos) : !a.pos - !b.pos)); $('d-team-h').textContent = `Team (${L.length + 1})`;
  const all = [me, ...L], same = ul.children.length === all.length && all.every((p, i) => ul.children[i].dataset.id === p.id && !!p.pos === !!ul.children[i].querySelector('button')); // Zeilen behalten, damit Tippen und Fokus nicht verloren gehen
  if (!same) ul.replaceChildren(...all.map(p => { const x = li('', '', p.pos ? () => { undock(); if (p === me) $('locate').click(); else select(p, true); } : null, [], ' '); x.dataset.id = p.id; const a = document.createElement('span'), d = document.createElement('i'), t = document.createElement('span'), b = document.createElement('span'); a.append(d, t); x.querySelector('small').append(a, b); return x; }));
  all.forEach((p, i) => { const x = ul.children[i], ok = p.pos && isLive(p), [a, b] = x.querySelector('small').children; x.querySelector('b').textContent = p === me ? `${p.name} (Du)` : p.name; a.firstChild.className = 'dot ' + (ok ? 'ok' : p.pos ? '' : 'bad'); a.lastChild.textContent = sub(p); b.textContent = p.bat != null ? ` · Akku ${p.bat} %` : ''; x.querySelector('.far').textContent = p !== me && p.pos && me.pos ? fmtDist(distance(me.pos, p.pos)) : ''; x.className = p.status === 'help' ? 'sos' : ok ? '' : 'old'; });
  if (!L.length) ul.append(li('Noch niemand da', 'Lade dein Team mit der Taste oben ein.'));
}

// ---------- Fenster ----------
const OPENER = { 'd-chat': 'chat', 'd-team': 'team', 'd-marks': 'marks', 'd-menu': 'menu', 'd-search': 'search', 'd-map': 'mapset' }, dialogs = [...document.querySelectorAll('dialog')], wide = matchMedia('(orientation:landscape)');
function dock(id, title) { // ein Fenster auf einmal, die Karte bleibt daneben sichtbar
  const d = $(id); if (title != null) $(id + '-h').textContent = title; if (d.open) return measure(); for (const x of dialogs) if (x.open) x.close();
  if (mini.on && !wide.matches && team) closeMini(); d.show(); d.scrollTop = 0; measure();
}
function undock() { for (const x of dialogs) if (x.open) x.close(); measure(); }
function measure() {
  const d = dialogs.find(x => x.open), st = document.documentElement.style, vv = window.visualViewport, kb = vv && vv.scale < 1.05 ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0; st.setProperty('--kb', (kb > 80 ? kb : 0) + 'px');
  st.setProperty('--dw', (d && team && wide.matches ? d.offsetWidth : 0) + 'px'); st.setProperty('--dh', (d && (team || prep) && !wide.matches ? d.offsetHeight + (kb > 80 ? kb : 0) : 0) + 'px');
  for (const [k, b] of Object.entries(OPENER)) $(b).ariaPressed = String($(k).open);
}
new ResizeObserver(() => document.documentElement.style.setProperty('--fh', document.querySelector('footer').offsetHeight + 'px')).observe(document.querySelector('footer'));
const watchSize = new ResizeObserver(() => measure()); dialogs.forEach(d => { watchSize.observe(d); d.addEventListener('close', measure); d.addEventListener('click', e => { if (e.target.closest('[data-close]')) d.close(); }); });
window.visualViewport?.addEventListener('resize', measure); wide.addEventListener('change', measure);
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('ring').hidden) board.endRing(); else if (dialogs.some(d => d.open)) undock(); else if (selected) select(null); });
for (const [k, b] of Object.entries(OPENER)) onclick(b, () => { if ($(k).open) return $(k).close(); if (k === 'd-chat') board.openChat(); else dock(k); if (k === 'd-map') drawView(); if (k === 'd-marks') board.openMarks(); refresh(); });
onclick('back', () => { if (holo.on || mini.on) return closeHolo(); if (selected) select(null); $('leave-t').textContent = demo ? 'Die Demo wird beendet.' : 'Dein Team sieht dich danach nicht mehr. Mit dem Code kommst du jederzeit zurück.'; dock('d-leave', demo ? 'Demo beenden?' : 'Spiel verlassen?'); });
async function copy(text, ok) { try { await navigator.clipboard.writeText(text); say(ok); } catch { say(text); } }
let voice = local.get('voice', false); const speak = t => { if (!voice || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; speechSynthesis.speak(u); };

// ---------- Anzeige ----------
let selected = null, note, noteTimer, noteGo = null, lastMsg = '';
function say(text, go = null, msg = false, label = '') { // go: was beim Antippen passiert, msg: Nachricht aus dem Team
  note = text; noteGo = go; $('note').className = msg ? 'msg' : ''; $('note').dataset.label = label; if (msg) lastMsg = text; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note = ''; noteGo = null; refresh(); }, go ? 6500 : 4500); refresh();
}
onclick('note', () => { const f = noteGo; note = ''; noteGo = null; refresh(); f?.(); });
function select(p, center) { // Mitspieler oder Marker, zu dem die Leiste unten führt
  selected = p; map.selected = p; if (p && center && p.pos) { map.follow = false; me.pos ? map.fit([me.pos, p.pos], 90) : map.goto(p.pos); }
  refresh();
}
function refresh() {
  if (!team) return;
  const L = team.list(), pl = selected?.item ? null : selected, play = L.filter(p => !p.watch), live = play.filter(p => team.live(p)).length;
  $('state').textContent = !online ? (heardAt ? 'Kein Netz, letzter Stand' : 'Verbinde…') : play.length ? `${live} von ${play.length} live` : 'Verbunden, noch allein'; $('p-net').className = 'pill ' + (online ? 'ok' : heardAt ? 'bad' : '');
  show('p-me', me.status !== 'ok'); $('p-me').textContent = me.status === 'hit' ? 'Du bist raus' : 'Du rufst Hilfe'; $('p-me').className = 'pill ' + me.status; show('p-gpsx', !me.watch); $('p-gpsx').className = 'pill ' + (me.pos && isLive(me) ? 'ok' : gpsError && !me.pos ? 'bad' : ''); show('p-bat', battery != null && !me.watch); $('p-bat').textContent = `Akku ${battery} %`; me.bat = battery;
  const msg = note || (gpsError && !me.watch ? gpsError : '');
  show('note', !!msg && $('alert').hidden); $('note').textContent = msg + (note && $('note').dataset.label ? ' · ' : ''); if (note && $('note').dataset.label) $('note').append(Object.assign(document.createElement('b'), { textContent: $('note').dataset.label }));
  show('card', !!selected && !dialogs.some(d => d.open));
  if (selected) {
    if (selected.item ? !selected.pos : !team.list().includes(selected)) return select(null);
    const p = selected, b = me.pos && p.pos ? bearing(me.pos, p.pos) : null;
    $('c-name').textContent = p.name; $('c-sub').textContent = p.item ? (b == null ? 'Marker' : `Marker · ${fmtDir(b)} · ${Math.round(b)}°`) : sub(p); $('c-dist').textContent = b == null ? '' : fmtDist(distance(me.pos, p.pos));
    // Pfeil zeigt in Laufrichtung, wenn ein Kompass da ist, sonst passend zur Karte
    $('c-arrow').style.visibility = b == null ? 'hidden' : ''; $('c-arrow').style.transform = `rotate(${(b ?? 0) + (me.heading != null && !demo ? -me.heading : map.rot * 180 / Math.PI)}deg)`;
  }
  const r = team.rally(me.rally); map.rally = r; map.players = L;
  for (const [id, on] of [['hit', me.status === 'hit'], ['help', me.status === 'help'], ['rally', !!me.rally]]) $(id).ariaPressed = String(on);
  $('hit').ariaLabel = me.status === 'hit' ? 'Wieder im Spiel' : 'Hit: ich bin raus'; $('help').ariaLabel = me.status === 'help' ? 'Hilferuf beenden' : 'Ich brauche Hilfe';
  locating();
  drawZones(); drawTeam(); scale(); if (!$('pocket').hidden) { $('pk-time').textContent = new Date().toLocaleTimeString('de', { hour: '2-digit', minute: '2-digit' }); $('pk-state').textContent = [$('state').textContent, me.status === 'hit' ? 'Du bist raus' : '', battery != null ? `Akku ${battery} %` : ''].filter(Boolean).join(' · '); $('pk-msg').textContent = lastMsg; } map.need(); if (holo.on) { Object.assign(holo, { players: L, rally: r, selected: pl, me }); holo.need(); }
  if (mini.on) {
    Object.assign(mini, { players: L, rally: r, selected: pl, me, areas: map.areas }); mini.need(); const b = pl && me.pos && pl.pos;
    $('t-dist').textContent = b ? fmtDist(distance(me.pos, pl.pos)) : pl ? '–' : 'Alle'; $('t-name').textContent = pl ? [pl.name, sub(pl)].filter(Boolean).join(' · ') : L.length ? 'Ganzes Team' : 'Noch niemand da';
    for (const x of ['t-prev', 't-next']) $(x).disabled = !L.some(p => p.pos);
  }
}
function scale() {
  const m = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 1e4, 5e4, 2e5, 1e6].find(v => v * map.pxPerM > 48) || 2e6;
  $('scale').lastElementChild.style.width = m * map.pxPerM + 'px'; $('scale').firstElementChild.textContent = fmtDist(m);
}
let alertTimer, alertFor;
function alarm(p, text, ms = 12000) {
  alertFor = p; $('alert').textContent = text + (me.pos && p.pos ? ` · ${fmtDist(distance(me.pos, p.pos))} ${fmtDir(bearing(me.pos, p.pos))}` : '');
  show('alert', true); clearTimeout(alertTimer); alertTimer = setTimeout(() => { show('alert', false); refresh(); }, ms); navigator.vibrate?.([300, 120, 300, 120, 300]); lastMsg = text; speak(text);
}
onclick('alert', () => { show('alert', false); if (alertFor?.pos && team.players.has(alertFor.id)) select(alertFor, true); });

// ---------- Spiel ----------
function begin(link, opts) {
  leave(false);
  ({ code } = opts); demo = !!opts.demo;
  zones = new Zones(); zoneTick = 0; const kept = !demo && local.get('zones'); if (kept?.code === code) zones.merge(kept.m);
  let id = local.get('id'); if (!id) local.set('id', id = Math.random().toString(36).slice(2, 12));
  me = { id, name: opts.name, watch: !!opts.watch, side: opts.side ? 1 : 0, zone: null, status: 'ok', pos: null, acc: 0, fixAt: 0, heading: null, rally: null, shown: null };
  team = new Team(id); team.side = me.side; team.all = me.watch; net = link; online = false; heardAt = 0; gpsError = '';
  link.onStatus = s => { online = s; if (s) { heardAt ||= now(); push(true); sendZones(); board.online(); } refresh(); };
  link.onPacket = k => {
    if (k?.k === 'z') return gotZones(k);
    if (k && ['b', 'h', 'x'].includes(k.k)) return board.packet(k);
    for (const [e, p] of team.ingest(k)) {
      if (e === 'help') alarm(p, `${p.name} braucht Hilfe`);
      if (e === 'hit') { say(`${p.name} ist raus (Hit)`); speak(`${p.name} ist raus`); }
      if (e === 'rally') { if (me.rally && p.rally.at > me.rally.at) me.rally = null; say(`${p.name}: Sammeln!`, () => map.rally && fly(map.rally.pos), true); speak(`${p.name} ruft zum Sammeln`); if (!demo) navigator.vibrate?.(300); }
      if (!demo && e === 'join') say(`${p.name} ist dabei`);
      if (!demo && e === 'leave') say(`${p.name} hat das Spiel verlassen`);
    }
    map.pulse(k.i); refresh();
  };
  link.onSelf = (pos, h) => { me.pos = pos; me.fixAt = now(); me.acc = 5; me.heading = h; moved(); };
  map.me = me; map.follow = true; map.areas = []; (demo ? [demoArea()].filter(Boolean) : areas).forEach(a => map.addArea(a)); map.plans = demo ? [] : plans; map.still = demo; map.photo = demo ? demoPhoto : null; useView();
  document.body.classList.remove('home'); board.start(code, me.side);
  if (demo) { map.goto(HOME, 16.7); map.follow = false; }
  show('start', false); show('game', true); show('demo-box', demo); for (const x of ['hit', 'help', 'b-mini', 'm-mini', 'x-course', 'm-pocket']) show(x, !me.watch); for (const x of ['m-invite', 'b-invite', 'm-maps', 'v-osm']) show(x, !demo);
  $('m-leave').textContent = demo ? 'Demo beenden' : 'Spiel verlassen';
  if (!demo) { local.set('session', { code, server: opts.server, name: me.name, watch: me.watch, side: me.side }); if (!me.watch) { startGps(); } else if (areas[0]) map.goto([areas[0].lat, areas[0].lon], 16); }
  link.start().catch(e => { note = 'Verbindung nicht möglich: ' + e.message; refresh(); });
  keepAwake(); undock(); turned(); refresh();
}
function push(force) {
  if (!net || !me) return; if (demo) { net.send(packet(me)); return; }
  const t = now(), quiet = t - lastSent.t, far = me.pos && lastSent.pos ? distance(me.pos, lastSent.pos) : 0;
  if (!force && quiet < 3000) return;
  if (!force && quiet < 5000 && far < 3) return;
  lastSent = { t, pos: me.pos };
  const k = packet(me); k.t = lastT = Math.max(lastT + 1, k.t); net.send(k).catch(() => {});
}
function leave(home = true) {
  closeHolo(); board.stop(); undock();
  if (net) { if (!demo && me) net.send({ i: me.id, t: Math.max(lastT + 1, now()), bye: 1 }).catch(() => {}); const n = net; setTimeout(() => n.stop(), n instanceof SimNet ? 0 : 400); n.onPacket = n.onStatus = n.onSelf = null; }
  if (gps != null) navigator.geolocation.clearWatch(gps);
  net = team = me = gps = poll = null; map.me = null; map.players = []; map.rally = null; selected = map.selected = null; show('alert', false);
  map.photo = null;
  wake?.release().catch(() => {}); wake = null;
  if (home) { if (!demo) local.set('session', null); homeScreen(); }
}
setInterval(() => { if (!team) return; team.sweep(); poll?.(); playZones(); push(); board.tick(); refresh(); needIso(); }, 1000);
function fly(pos) { map.follow = false; map.goto(pos, Math.max(map.z, 16.5)); refresh(); }

function moved() { if (map.follow && me?.pos) { map.goto(me.pos); } if (map.headingUp && me?.heading != null) { map.rot = -me.heading * Math.PI / 180; turned(); } if (map.headingUp && me?.heading != null && holo.on) holo.yaw = me.heading * Math.PI / 180; map.need(); holo.need(); mini.need(); }
let poll = null, asked = 0;
function startGps() {
  if (!navigator.geolocation) { gpsError = 'Dieses Gerät hat kein GPS.'; return; }
  gpsError = 'Suche GPS… Am besten unter freiem Himmel.'; let first = true;
  const fix = p => {
    if (!me) return;
    gpsError = ''; me.pos = [p.coords.latitude, p.coords.longitude]; me.acc = p.coords.accuracy; me.fixAt = now(); // maximumAge garantiert: höchstens 1 s alt. Der Zeitstempel ist je nach Gerät unzuverlässig
    if (now() - compassAt > 3000) me.heading = p.coords.heading != null && p.coords.speed > .7 ? p.coords.heading : null;
    if (first) { first = false; if (map.z < 15 || map.follow) map.goto(me.pos, 17); push(true); }
    moved(); push();
  }, fail = e => {
    if (!me) return;
    gpsError = e.code === 1 ? 'Standort ist nicht erlaubt. Gib ihn in den Browser-Einstellungen für diese Seite frei und lade neu.' : 'Kein GPS-Signal. Dein Team sieht deinen letzten Stand.'; refresh();
  }, opt = { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 };
  gps = navigator.geolocation.watchPosition(fix, fail, opt);
  // Wer stillsteht, bekommt nicht auf jedem Gerät neue Meldungen: dann selbst nachfragen, sonst wirkt man veraltet
  poll = () => { if (now() - me.fixAt > 7000 && now() - asked > 7000) { asked = now(); navigator.geolocation.getCurrentPosition(fix, () => {}, { ...opt, timeout: 7000 }); } };
}
// Kompass: iPhone fragt nach Erlaubnis und liefert webkitCompassHeading, Android den absoluten Winkel
let compassAt = 0;
function compass() {
  const on = e => {
    let h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
    if (h == null || !me || demo) return;
    h = (h + (screen.orientation?.angle ?? 0) + 360) % 360; compassAt = now();
    if (me.heading != null) { const d = ((h - me.heading + 540) % 360) - 180; if (Math.abs(d) < 2) return; h = (me.heading + d * .35 + 360) % 360; }
    me.heading = h; moved();
  };
  const add = () => { addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', on); };
  const D = window.DeviceOrientationEvent; if (!D || compass.on) return; compass.on = true;
  if (D.requestPermission) D.requestPermission().then(r => { if (r === 'granted') add(); else compass.on = false; }).catch(() => { compass.on = false; }); else add();
}
async function keepAwake() { try { if (!wake || wake.released) wake = await navigator.wakeLock?.request('screen'); } catch { /* z. B. Energiesparmodus */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && team) { keepAwake(); net.wake(); push(true); } });
addEventListener('online', () => net?.wake());

// ---------- Ziele ----------
for (const v of [map, holo, mini]) Object.defineProperties(v, { zones: { get: () => team ? zones : null }, side: { get: () => me?.side ?? 0 } });
const saveZones = () => { if (!demo && team) local.set('zones', { code, m: zones.msg('') }); };
function sendZones() { zoneDue = 0; zoneHeard = now() + Math.random() * 1e4; net?.send(zones.msg(me.id)).catch(() => {}); }
function zonesChanged() { saveZones(); sendZones(); refresh(); }
const took = z => { say(`${SIDES[z.o]} hat Ziel ${z.n} eingenommen`); navigator.vibrate?.(z.o === me.side ? [60, 60, 60] : 400); };
function gotZones(k) {
  const r = zones.merge(k); if (r.changed) saveZones(); if (r.restarted && !demo) say('Neue Runde, alle Ziele sind frei'); r.taken.forEach(took);
  // Wer etwas verpasst hat, bekommt den Stand. Kurz zufällig warten, damit nicht alle gleichzeitig antworten
  if (r.behind) zoneDue ||= now() + 300 + Math.random() * 1700; else { zoneDue = 0; zoneHeard = now() + Math.random() * 1e4; }
  refresh();
}
function playZones() {
  const t = now(), dt = zoneTick ? Math.min(3, (t - zoneTick) / 1000) : 0; zoneTick = t;
  if ((zoneDue && t > zoneDue) || (zones.items.size && t - zoneHeard > 25000)) sendZones();
  const ok = me.pos && !me.watch && me.status !== 'hit' && t - me.fixAt < LIVE && me.acc <= Math.max(30, zones.cfg.rad), id = ok ? zones.at(me.pos, me.zone) : null;
  if (id !== me.zone) { me.zone = id; push(true); }
  zones.watch([...team.inZones(), ...(id ? [me] : [])]); const z = zones.hold(dt, id, me.side, me.name, t); if (z) { took(z); zonesChanged(); }
}
function drawZones() {
  const L = zones.list(), z = zones.items.get(me.zone), st = zones.state; map.both = me.watch && L.length > 0;
  show('score', L.length > 0); for (const s of [0, 1]) { $('n' + s).textContent = L.filter(z => z.o === s).length; $('h' + s).textContent = clock(zones.score(s)); $('z-' + s).ariaPressed = String(me.side === s); }
  $('score').ariaLabel = `Ziele: Blau ${$('n0').textContent}, Gelb ${$('n1').textContent}`;
  const left = Math.max(0, Math.ceil(zones.cfg.sec - zones.held)); show('cap', !!z); 
  if (z) { $('cap-n').textContent = z.n; $('cap-t').textContent = st === 'split' ? 'Umkämpft! Beide Seiten sind im Ziel' : st === 'mine' ? 'Ziel gehört euch' : `Ihr nehmt das Ziel ein, noch ${left} s`; $('cap-bar').firstChild.style.transform = `scaleX(${st === 'mine' ? 1 : zones.held / zones.cfg.sec})`; }
  if (!$('d-zones').open) return;
  show('z-side', !me.watch); $('z-add').disabled = L.length >= MAX;
  // Nur bei Änderungen neu aufbauen, sonst geht ein Fingertipp ins Leere
  const key = JSON.stringify(L.map(z => [z.id, z.o, z.by, zones.split.has(z.id), me.pos && Math.round(distance(me.pos, z.pos) / 5)])); if (key === zoneKey && $('zones').children.length) return; zoneKey = key;
  $('zones').replaceChildren(...(L.length ? L.map(z => li(`Ziel ${z.n}`, [zones.split.has(z.id) ? 'Umkämpft' : z.o < 0 ? 'Frei' : SIDES[z.o] + (z.by ? `, eingenommen von ${z.by}` : '')].join(''), null, [['Löschen', () => { zones.remove(z); zonesChanged(); }]], me.pos ? fmtDist(distance(me.pos, z.pos)) : '')) : [li('Noch keine Ziele', 'Setz das erste auf der Karte.')]));
}
const tuned = () => { $('o-zrad').textContent = $('r-zrad').value + ' m Radius'; $('o-zsec').textContent = $('r-zsec').value + ' s'; };
function openZones() { closeHolo(); $('r-zrad').value = zones.cfg.rad; $('r-zsec').value = zones.cfg.sec; tuned(); calmDown(); dock('d-zones'); refresh(); }
onclick('m-zones', openZones); onclick('m-zones2', openZones); onclick('score', openZones);
for (const [id, key] of [['r-zrad', 'rad'], ['r-zsec', 'sec']]) { $(id).addEventListener('input', tuned); $(id).addEventListener('change', () => { zones.tune({ [key]: +$(id).value }); zonesChanged(); }); }
for (const s of [0, 1]) onclick('z-' + s, () => { if (me.side === s) return; me.side = team.side = s; me.rally = null; me.zone = null; select(null); board.start(code, s); show('alert', false); if (!demo) local.set('session', { ...local.get('session'), side: s }); push(true); say(`Du spielst jetzt für ${SIDES[s]}`); });
onclick('z-add', () => {
  if (me.pos) map.goto(me.pos, Math.max(map.z, 17));
  pick(`Schieb die Karte, bis das Fadenkreuz auf dem Ziel liegt.`, pos => { const z = zones.add(pos); endPick(false); if (z) { zonesChanged(); say(`Ziel ${z.n} gesetzt`); } openZones(); }, { gps: !demo, label: 'Ziel setzen', back: openZones });
});
let sure; const calmDown = () => { clearTimeout(sure); sure = 0; $('z-new').textContent = 'Neue Runde starten'; $('z-new').className = ''; };
onclick('z-new', () => { if (!sure) { $('z-new').textContent = 'Wirklich? Setzt alle Ziele und Zeiten zurück'; $('z-new').className = 'warn'; sure = setTimeout(calmDown, 4000); return; } calmDown(); zones.restart(); zonesChanged(); say('Neue Runde, alle Ziele sind frei'); });

// ---------- Tasten ----------
const status = s => { me.status = me.status === s ? 'ok' : s; navigator.vibrate?.(40); push(true); refresh(); };
onclick('hit', () => status('hit')); onclick('help', () => status('help'));
const setRally = pos => { me.rally = pos ? { pos, at: now(), by: me.name } : null; navigator.vibrate?.(40); push(true); refresh(); };
onclick('rally', () => { const p = map.center; board.endRing(); setRally(p); say('Sammelpunkt gesetzt, dein Team sieht ihn', () => setRally(null), false, 'Beenden'); });
map.onHold = pos => { if (team && !picking && $('ring').hidden && !map.sketch && !map.ghost) board.ring(pos); };
map.onTap = (p, pos, h) => { if (!team || picking || board.tap(pos)) return; if (h?.item) return board.openItem(h.item); if (h?.rally) return me.rally && map.rally?.at === me.rally.at ? say('Dein Sammelpunkt', () => setRally(null), false, 'Beenden') : say(`Sammelpunkt von ${map.rally.by}`); select(p); };
map.onMove = () => { scale(); turned(); board.ringAt(); locating(); };
map.onCredit = c => { $('osm').textContent = c; $('osm').href = /OpenStreetMap/.test(c) ? 'https://www.openstreetmap.org/copyright' : 'https://github.com/fdgo5airsoft-hash/airsoft-team-ortung-app#karten-und-quellen'; };
const turned = () => { const a = holo.on ? holo.yaw : map.rot; $('needle').style.transform = `rotate(${a}rad)`; show('north', holo.on || map.headingUp || Math.abs(Math.sin(map.rot / 2)) > .01); };
function locating() { const f = holo.on ? holo.follow : map.follow; $('locate').classList.toggle('on', !!f); $('locate').firstElementChild.firstElementChild.setAttribute('href', f && map.headingUp ? '#g-course' : '#g-locate'); $('locate').ariaLabel = !f ? 'Auf mich zentrieren' : map.headingUp ? 'Norden nach oben' : 'In Blickrichtung drehen'; }
function course(on) { map.headingUp = on; $('x-course').ariaPressed = String(on); if (on) { map.follow = true; if (me.heading == null) say('Kein Kompass gefunden. Die Karte dreht sich, sobald du läufst.'); } else map.rot = 0; moved(); turned(); refresh(); }
// Wie gewohnt: 1. Tipp zu mir, 2. Tipp in Blickrichtung, 3. Tipp wieder nach Norden
onclick('locate', () => { if (!me.pos) return say(me.watch ? 'Du schaust nur zu und hast keine eigene Position.' : gpsError || 'Noch keine Position.'); if (holo.on) holo.follow = true; else if (map.follow) return course(!map.headingUp); map.follow = true; map.goto(me.pos, Math.max(map.z, 16)); refresh(); });
onclick('x-course', () => course(!map.headingUp));
onclick('north', () => { if (holo.on) { holo.spin = false; holo.straight(); holo.onTurn(); return; } course(false); });
onclick('c-close', () => select(null)); onclick('m-leave', () => leave());
function night(on) { map.night = on; holo.setNight(on); mini.night = on; mini.need(); document.documentElement.classList.toggle('night', on); $('m-night').ariaPressed = String(on); document.querySelector('[name=theme-color]').content = on ? '#0c0302' : '#141514'; local.set('night', on); map.need(); if (team) refresh(); }
onclick('m-night', () => night(!map.night)); const setVoice = on => { voice = on; $('m-voice').ariaPressed = String(on); local.set('voice', on); }; onclick('m-voice', () => { setVoice(!voice); speak('Meldungen werden vorgelesen'); }); setVoice(voice);
// ---- Kartenansicht ----
const look = { base: 'photo', ways: false, iso: false, grid: false, mesh: true, ...local.get('view', {}) };
function useView() { Object.assign(map, look); if (demo && map.base === 'osm') map.base = 'photo'; map.need(); drawView(); }
function drawView() { for (const b of ['photo', 'osm', 'plain']) $('v-' + b).ariaChecked = String(map.base === b); for (const l of ['ways', 'iso', 'grid', 'mesh']) $('l-' + l).ariaPressed = String(look[l]); const here = demo || stateAt(map.center), saved = map.areas.some(a => distance([a.lat, a.lon], map.center) < a.radius); $('v-info').textContent = map.base === 'photo' && !here ? 'Für diese Gegend gibt es kein freies Luftbild. Du siehst die Straßenkarte.' : (map.base === 'plain' || look.ways) && !saved ? 'Wege und Gelände zeichnet die App nur dort, wo du eine Offline-Karte gespeichert hast.' : ''; show('v-info', !!$('v-info').textContent); }
for (const b of ['photo', 'osm', 'plain']) onclick('v-' + b, () => { look.base = b; local.set('view', look); useView(); }); for (const l of ['ways', 'iso', 'grid', 'mesh']) onclick('l-' + l, () => { look[l] = !look[l]; local.set('view', look); useView(); if (l === 'iso') needIso(); });
let isoBusy = false; async function needIso() { if (!look.iso || isoBusy || demo || !team || map.z < 13.5) return; isoBusy = true; const c = map.center; if (await board.reliefFor([c])) { map.reliefs = board.hill; map.need(); } isoBusy = false; }
onclick('x-dist', () => { undock(); map.aim = false; board.measure(); });
onclick('lock', () => pocket()); function pocket() { undock(); show('pocket', true); refresh(); }
let tap = 0; onclick('m-pocket', pocket);
$('pocket').addEventListener('pointerup', e => { if (e.timeStamp - tap < 450) { show('pocket', false); tap = 0; } else tap = e.timeStamp; });
for (const [k, unit, prop] of [['count', '', 'count'], ['signal', ' %', 'signal']]) $('r-' + k).addEventListener('input', e => { $('o-' + k).textContent = e.target.value + unit; if (net instanceof SimNet) net[prop] = +e.target.value; });
onclick('b-simhelp', () => { undock(); net.trigger?.('help'); });
onclick('b-simhit', () => { undock(); net.trigger?.('hit'); });

// ---------- Hologramm ----------
let opening = false;
async function openHolo() {
  if (opening || !team) return;
  opening = true;
  const game = team, c = demo ? HOME : me.pos || map.center;
  // Gespeichertes Gelände, in dem man steht. Sonst nur Höhen rund um den Standort
  let a = map.areas.filter(a => distance([a.lat, a.lon], c) < a.radius).sort((p, q) => p.radius - q.radius)[0];
  if (!a) { const [lat, lon] = c; a = { lat, lon, radius: 800, layers: {}, paths: {} }; say('Tipp: Speichere das Gelände unter „Offline-Karten“, dann siehst du auch Wege, Häuser und Wald.'); }
  if (!a.relief && navigator.onLine) {
    say('Lade Geländehöhen…');
    try { a.relief = await loadRelief(a.lat, a.lon, a.radius, AbortSignal.timeout(12000)); const s = areas.find(x => x.id && x.id === a.id); if (s) { s.relief = a.relief; await saveAreas(); } say(''); } catch { say('Höhendaten gerade nicht erreichbar, das Gelände bleibt flach.'); }
  } else if (!a.relief) say('Ohne Netz keine Höhendaten, das Gelände bleibt flach.');
  opening = false; if (team !== game || picking) return;
  closeMini(); undock(); show('holo', true); $('north').ariaLabel = 'Hologramm gerade stellen'; let ok = false;
  const [fx, fy] = (holo.area = a, me.pos ? holo.local(me.pos) : [0, 0]), inside = Math.hypot(fx, fy) < a.radius;
  Object.assign(holo, { fx: inside && !demo ? fx : 0, fy: inside && !demo ? fy : 0, follow: inside && !demo, pitch: 1, spin: false });
  { // Von der Talseite schauen und Berge nur so stark überhöhen, dass sie nichts verdecken
    const R = demo ? 270 : Math.min(a.radius, 400), h = (x, y) => holo.ground(holo.fx + x * R, holo.fy + y * R), gx = h(.8, 0) - h(-.8, 0), gy = h(0, .8) - h(0, -.8), H = [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8], [.6, .6], [-.6, .6], [.6, -.6], [-.6, -.6]].map(p => h(...p)), span = Math.max(...H) - Math.min(...H);
    holo.yaw = Math.hypot(gx, gy) > R * .03 ? Math.atan2(gx, gy) : -.5; $('r-ex').value = Math.min(4, Math.max(1, Math.round(R * .3 / Math.max(span, 1) * 2) / 2)); exag();
  }
  try { ok = holo.open(a, demo ? 270 : Math.min(a.radius, 400)); } catch (e) { console.error(e); }
  if (!ok) { holo.on = false; show('holo', false); say('Dieses Gerät kann kein 3D anzeigen.'); return; }
  map.off = true; document.body.classList.add('holo'); show('strip', true); $('b-holo').ariaPressed = 'true'; holo.onTurn(); refresh();
}
function closeHolo() { closeMini(); if (!holo.on) return; holo.close(); map.off = false; document.body.classList.remove('holo'); show('holo', false); show('strip', false); $('b-holo').ariaPressed = 'false'; $('north').ariaLabel = 'Karte nach Norden drehen'; turned(); map.need(); if (team) refresh(); }
// ---------- Minimap ----------
function openMini() {
  if (!team || me.watch) return;
  closeHolo(); undock(); show('mini', true); show('track', true); document.body.classList.add('mini'); map.off = true; $('b-mini').ariaPressed = 'true'; $('b-mini').ariaLabel = 'Minimap schließen';
  Object.assign(mini, { me, night: map.night }); mini.open();
  if (!selected && me.pos) { const near = team.list().filter(p => p.pos).sort((a, b) => distance(me.pos, a.pos) - distance(me.pos, b.pos))[0]; if (near) select(near); }
  if (me.pos && me.heading == null) say('Kein Kompass gefunden, Norden ist oben.'); refresh();
}
function closeMini() { if (!mini.on) return; mini.close(); map.off = false; show('mini', false); show('track', false); document.body.classList.remove('mini'); $('b-mini').ariaPressed = 'false'; $('b-mini').ariaLabel = 'Minimap'; map.need(); if (team) refresh(); }
const hop = d => { // feste Reihenfolge nach Namen, dazwischen einmal „Alle“
  const L = [null, ...team.list().filter(p => p.pos).sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.id < b.id ? -1 : 1))]; navigator.vibrate?.(20); select(L[(Math.max(0, L.indexOf(selected)) + d + L.length) % L.length]);
};
onclick('t-prev', () => hop(-1)); onclick('t-next', () => hop(1)); mini.onTap = p => { if (p) select(p); };
onclick('b-mini', () => mini.on ? closeMini() : openMini()); onclick('m-mini', () => { undock(); if (!mini.on) openMini(); });
onclick('b-holo', () => holo.on ? closeHolo() : openHolo()); onclick('m-holo', () => { undock(); if (!holo.on) openHolo(); });
holo.onTap = p => select(p); holo.onTurn = () => { $('b-spin').ariaPressed = String(holo.spin); turned(); locating(); };
onclick('b-spin', () => { holo.spin = !holo.spin; holo.onTurn(); holo.need(); });
function exag() { holo.ex = +$('r-ex').value; $('o-ex').textContent = '×' + String(holo.ex).replace('.', ','); holo.need(); } $('r-ex').addEventListener('input', exag); exag();

// ---------- Start, Einladen, Beitreten ----------
function homeScreen() {
  demo = false; const s = local.get('session'); show('start', true); show('game', false);  document.body.classList.add('home');
  $('name').value = local.get('name', ''); show('b-resume', !!s && !embedded);
  undock(); if (embedded) { show('f-start', false); show('b-maps', false); $('b-demo').className = 'main'; $('lead').textContent = 'Vorschau mit simulierten Mitspielern. GPS und echte Teams gehen erst, wenn die App unter eigener Adresse läuft.'; }
  const a = demoArea(), need = Math.hypot(map.cv.clientWidth, map.cv.clientHeight) * 1.45; map.areas = []; map.photo = demoPhoto; map.still = true; Object.assign(map, { base: demoPhoto ? 'photo' : 'plain', ways: false, iso: false, grid: false, headingUp: false, rot: -.25, cy: .5 }); if (a && !demoPhoto) map.addArea(a); map.goto(HOME, Math.max(16.2, Math.log2(need / 1400 * metersPerNorm(HOME[0]) / 256))); map.size();
}
const playView = () => { map.cy = .5; map.rot = 0; };
function who() { const n = $('name').value.trim(); if (!n) { $('name').focus(); $('name').reportValidity(); return null; } local.set('name', n); return { name: n, watch: $('watch').checked }; }
function join(inv, w) { compass(); playView(); begin(new CellNet(inv.code, inv.server), { ...inv, ...w }); }
$('f-start').addEventListener('submit', e => e.preventDefault());
onclick('b-new', () => { const w = who(); if (!w) return; join({ code: newCode(), server: local.get('server') }, w); invite(); });
onclick('b-resume', () => { const s = local.get('session'), w = who(); if (w) join(s, { ...w, watch: s.watch, side: s.side }); });
onclick('b-join', () => { if (who()) { $('e-join').textContent = ''; dock('d-join'); } });
onclick('b-demo', startDemo);
async function startDemo() { await ready; playView(); const n = new SimNet(); begin(n, { name: local.get('name', '') || 'Du', demo: true, code: '' }); $('r-count').value = n.count; $('r-signal').value = n.signal; $('o-count').textContent = n.count; $('o-signal').textContent = n.signal + ' %'; }
const link = () => makeInvite(location.href, code, local.get('session')?.server, inviteSide);
for (const s of [0, 1]) onclick('i-' + s, () => invite(s));
function invite(side = me.side) {
  inviteSide = side; for (const s of [0, 1]) { $('i-' + s).ariaPressed = String(s === side); $('i-' + s).textContent = `${s === me.side ? 'Mein Team' : 'Gegner'} (${SIDES[s]})`; }
  const q = window.qrcode(0, 'M'); q.addData(link()); q.make();
  const n = q.getModuleCount(), c = $('qr'), g = c.getContext('2d'); c.width = c.height = (n + 8) * 8; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.width); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
  $('code').textContent = showCode(code); $('b-share').textContent = 'Einladungslink teilen'; dock('d-invite');
}
onclick('m-invite', () => invite()); onclick('b-invite', () => invite());
onclick('b-share', async () => {
  try { if (navigator.share) await navigator.share({ title: 'Airsoft-Mesh', url: link() }); else { await navigator.clipboard.writeText(link()); $('b-share').textContent = 'Link kopiert'; } }
  catch (e) { if (e.name !== 'AbortError') $('b-share').textContent = 'Teilen ging nicht, nutze den Code'; }
});
function tryJoin(text) {
  const inv = readInvite(text);
  if (!inv) { $('e-join').textContent = 'Das ist kein gültiger Teamcode. Er hat 16 Zeichen.'; return false; }
  $('d-join').close(); join(inv, who()); return true;
}
$('f-join').addEventListener('submit', e => { e.preventDefault(); tryJoin($('i-code').value); });
let cam; const stopCam = () => { cam?.getTracks().forEach(t => t.stop()); cam = null; show('cam', false); show('b-scan', true); };
$('d-join').addEventListener('close', stopCam);
onclick('b-scan', async () => {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!$('d-join').open) { s.getTracks().forEach(t => t.stop()); return; }
    cam = s; const v = $('cam'); v.srcObject = s; show('cam', true); show('b-scan', false); await v.play();
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    const look = () => {
      if (cam !== s) return;
      if (v.videoWidth) {
        const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height);
        const r = window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height); if (r?.data && tryJoin(r.data)) return;
      }
      setTimeout(look, 180);
    }; look();
  } catch { $('e-join').textContent = 'Kamera nicht verfügbar. Gib den Code unten ein.'; stopCam(); }
});

// ---------- Karten und Feldpläne ----------
let prep = false; // Karte wird ohne laufendes Spiel vorbereitet
function openMaps() { closeHolo(); $('i-server').value = local.get('server') || ''; $('load').textContent = $('e-plan').textContent = ''; $('found').replaceChildren(); if (!team && !prep) enterPrep(); listMaps(); dock('d-maps'); }
function enterPrep() { prep = true; map.areas = []; areas.forEach(a => map.addArea(a)); map.plans = plans; map.photo = null; map.still = false; useView(); if (map.base === 'plain') map.base = 'photo'; map.cy = .5; map.rot = 0; document.body.classList.remove('home'); const a = areas[0]; a ? map.goto([a.lat, a.lon], 15) : map.goto([51.2, 10.4], 5.6); show('start', false); }
function endPrep() { if (prep) { prep = false; homeScreen(); } }
const MB = '#b-maps,#m-maps'; document.querySelectorAll(MB).forEach(b => b.addEventListener('click', openMaps));
$('d-maps').addEventListener('close', () => { loading?.abort(); if (!picking) endPrep(); });
function listMaps() {
  $('areas').replaceChildren(...areas.map(a => li(a.name || 'Gelände', `${fmtDist(a.radius)} Umkreis, vom ${new Date(a.at).toLocaleDateString('de')}${a.photos?.length ? ', mit Luftbild' : ''}`, () => { map.follow = false; map.goto([a.lat, a.lon], 15); },
    [['Löschen', async () => { areas = areas.filter(x => x !== a); map.areas = map.areas.filter(x => x !== a); await saveAreas(); listMaps(); map.need(); dropPhotos(a.photos, new Set(areas.flatMap(x => x.photos || []))); }]])));
  $('plans').replaceChildren(...plans.map(p => li(p.name, 'Eigener Feldplan', () => { map.follow = false; map.goto(planCenter(p), 16.5); },
    [['Weitergeben', () => sharePlan(p)], ['Löschen', async () => { plans = plans.filter(x => x !== p); map.plans = plans; await savePlans(); listMaps(); map.need(); }]])));
  radius();
}
const saveAreas = () => store.put('kv', 'areas', areas.map(({ paths, ...a }) => a)), savePlans = () => store.put('kv', 'plans', plans.map(({ bmp, ...p }) => p));
const radius = () => { $('o-radius').textContent = fmtDist(+$('r-radius').value); }; $('r-radius').addEventListener('input', radius);
let place = '', loading;
$('f-search').addEventListener('submit', async e => {
  e.preventDefault(); const q = $('i-search').value.trim(); if (!q) return; $('load').textContent = 'Suche…';
  try {
    const R = await searchPlace(q); $('load').textContent = R.length ? '' : 'Nichts gefunden. Versuch es mit dem Ortsnamen.';
    $('found').replaceChildren(...R.map(r => li(r.name.split(',')[0], r.name.split(',').slice(1, 4).join(','), () => { place = r.name.split(',')[0]; map.follow = false; map.goto(r.pos, 15); $('found').replaceChildren(); choose(); })));
  } catch { $('load').textContent = 'Suche nicht erreichbar. Prüf deine Internetverbindung.'; }
});
let picking = null;
function pick(text, ok, { gps = false, label = 'Punkt setzen', plan = null, back = null } = {}) { // Karte unter dem Fadenkreuz verschieben
  picking = { ok, back, view: picking?.view || { cy: map.cy, follow: map.follow, up: map.headingUp } }; map.follow = false; map.headingUp = false; map.cy = .42; map.planOnly = plan; if (plan) map.rot = 0;
  undock(); show('game', false); show('pick', true); $('p-text').textContent = text; $('p-ok').textContent = label; show('p-gps', gps); map.need();
}
function endPick(back = true) { const v = picking.view, home = picking.back || openMaps; picking = null; map.planOnly = null; map.cy = v.cy; map.headingUp = v.up; show('pick', false); if (team) { show('game', true); map.follow = v.follow; } map.need(); if (back) home(); }
onclick('p-no', () => endPick()); onclick('p-ok', () => picking.ok(map.center));
onclick('p-gps', () => { const f = picking.ok; $('p-gps').disabled = true; navigator.geolocation.getCurrentPosition(p => { $('p-gps').disabled = false; if (picking?.ok === f) f([p.coords.latitude, p.coords.longitude]); }, () => { $('p-gps').disabled = false; $('p-text').textContent = 'Keine Position bekommen. Schieb die Karte von Hand unter das Fadenkreuz.'; }, { enableHighAccuracy: true, timeout: 20000 }); });
function choose() { pick('Schieb die Mitte eures Geländes unter das Fadenkreuz.', () => { endPick(); }, { label: 'Passt so' }); }
onclick('b-load', async () => {
  if (map.z < 11) { choose(); return; }
  const [lat, lon] = map.center, r = +$('r-radius').value; loading = new AbortController(); $('b-load').disabled = true; $('load').textContent = 'Lade Gelände von OpenStreetMap…';
  try {
    const a = await loadArea(lat, lon, r, n => { $('load').textContent = `Lade Gelände… ${(n / 1e6).toFixed(1).replace('.', ',')} MB`; }, loading.signal);
    a.name = place || 'Gelände'; $('load').textContent = 'Lade Geländehöhen…'; a.relief = await loadRelief(lat, lon, r, loading.signal).catch(e => { if (e.name === 'AbortError') throw e; }); // ohne Höhen bleibt das Hologramm flach, die Karte geht trotzdem
    areas.unshift(a); map.addArea(a); await saveAreas(); navigator.storage?.persist?.(); listMaps(); let extra = '';
    if ($('with-photo').checked) {
      const near = (z, x, y) => { const n = 2 ** z; return stateAt(map.posOf((x + .5) / n, (y + .5) / n)); }, p = await savePhotos(toNorm(lat, lon), r / metersPerNorm(lat), photoLevel(r), near, (i, n, b) => { $('load').textContent = `Lade Luftbild… ${Math.round(i / n * 100)} %, ${(b / 1e6).toFixed(1).replace('.', ',')} MB`; }, loading.signal);
      a.photos = p.urls; await saveAreas(); extra = !p.tried ? ' Ein freies Luftbild gibt es hier nicht.' : p.ok < p.tried * .9 ? ' Das Luftbild ist nicht vollständig, der Dienst antwortet gerade schlecht.' : ' Das Luftbild ist dabei.';
    }
    $('load').textContent = 'Gespeichert. Die Karte geht jetzt auch ohne Netz.' + extra;
  } catch (e) { if (e.name !== 'AbortError') $('load').textContent = e.message === 'leer' ? 'Hier gibt es keine Kartendaten.' : e.name === 'QuotaExceededError' ? 'Der Speicher ist voll. Lösch eine alte Karte.' : 'Hat nicht geklappt, der Kartenserver ist gerade überlastet oder nicht erreichbar. Versuch es gleich noch mal.'; }
  $('b-load').disabled = false; measure();
});
const planCenter = p => { const a = apply(p.m, p.bmp.width / 2, p.bmp.height / 2); const s = map.x, t = map.y;[map.x, map.y] = a; const c = map.center;[map.x, map.y] = [s, t]; return c; };
const bitmap2 = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const bitmap = blob => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(blob); });
onclick('b-plan', () => $('i-plan').click());
$('i-plan').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; $('e-plan').textContent = '';
  try {
    if (f.name.endsWith('.feldplan')) {
      const j = JSON.parse(await f.text()); if (!Array.isArray(j.m) || j.m.length !== 6 || !j.m.every(Number.isFinite) || !/^data:image\/jpeg;base64,/.test(j.img)) throw 0;
      const b = Uint8Array.from(atob(j.img.split(',')[1]), c => c.charCodeAt(0)); await addPlan(String(j.name).slice(0, 40), new Blob([b], { type: 'image/jpeg' }), j.m); return;
    }
    const src = await bitmap(f), k = Math.min(1, 2400 / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = src.width * k; c.height = src.height * k; c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    fitPlan(f.name.replace(/\.\w+$/, '').slice(0, 40), c);
  } catch { $('e-plan').textContent = 'Diese Datei lässt sich nicht öffnen. Nimm ein Foto (JPG, PNG) oder eine .feldplan-Datei.'; }
});
async function addPlan(name, blob, m) { const p = { name, blob, m, bmp: await bitmap(blob) }; plans = [p]; map.plans = plans; await savePlans(); map.goto(planCenter(p), 16.5); listMaps(); return p; }
function fitPlan(name, img) {
  const back = { pos: map.center, z: Math.max(map.z, 15) }, k = 1e-5 / Math.max(img.width, img.height), tmp = { bmp: img, m: [k, 0, 0, k, .5 - k * img.width / 2, .34 - k * img.height / 2] };
  const src = [], dst = [], N = ['1. Punkt', '2. Punkt', '3. Punkt'];
  const onPlan = () => { map.x = .5; map.y = .34; map.z = Math.log2(Math.min(map.w / (k * img.width), map.h * .6 / (k * img.height)) / 256); pick(`${N[src.length]}: Schieb eine markante Stelle im Plan unter das Fadenkreuz, z. B. eine Hausecke.`, () => { src.push(apply(invert(tmp.m), map.x, map.y)); onMap(); }, { plan: tmp }); };
  const onMap = () => { map.goto(back.pos, back.z); pick(`${N[dst.length]}: Jetzt dieselbe Stelle auf der Karte.`, async pos => { dst.push(toNorm(...pos)); back.pos = pos; back.z = map.z; if (dst.length < 3) return onPlan(); const m = fitAffine(src, dst); endPick(); if (!m) { $('e-plan').textContent = 'Die 3 Punkte liegen zu dicht oder auf einer Linie. Wähl sie weiter auseinander, wie ein Dreieck.'; return; } const blob = await new Promise(r => img.toBlob(r, 'image/jpeg', .85)); await addPlan(name, blob, m); $('e-plan').textContent = 'Feldplan ist ausgerichtet.'; }, { gps: true }); };
  onPlan();
}
async function sharePlan(p) {
  const img = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(p.blob); });
  const file = new File([JSON.stringify({ name: p.name, m: p.m, img })], p.name + '.feldplan', { type: 'application/octet-stream' });
  try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
}
$('f-server').addEventListener('submit', e => { e.preventDefault(); const v = $('i-server').value.trim(); if (v && !/^wss:\/\/|^ws:\/\/localhost/.test(v)) { $('e-server').textContent = 'Die Adresse muss mit wss:// anfangen.'; return; } local.set('server', v || null); $('e-server').textContent = 'Gespeichert. Gilt für neue Spiele und steckt im Einladungslink.'; });

// ---------- Los ----------
const board = panels({ map, holo, mini, say, dock, undock, li, copy, speak, target: (p, c) => select(p, c), rally: setRally, get me() { return me; }, get team() { return team; }, get net() { return net; }, get demo() { return demo; }, get online() { return online; } });
night(local.get('night', false)); homeScreen(); stored.check(); document.fonts?.ready.then(() => map.need());
navigator.getBattery?.().then(b => { const f = () => { battery = Math.round(b.level * 100); if (team) refresh(); }; f(); b.addEventListener('levelchange', f); }).catch(() => {});
const ready = Promise.all([loadDemo(), bitmap2(new URL('../img/demo.jpg', import.meta.url).href)]).then(([, img]) => { // Luftbild: 1400 m Kantenlänge
  const n = toNorm(...HOME), w = 1400 / metersPerNorm(HOME[0]); demoPhoto = { by: '© GeoBasis-DE/LGLN, CC BY 4.0', bmp: img, m: [w / img.width, 0, 0, w / img.height, n[0] - w / 2, n[1] - w / 2] }; if (!team && !prep) homeScreen();
}).catch(e => console.error(e));
if (embedded) ready.then(startDemo);
else {
  (async () => {
    areas = await store.get('kv', 'areas') || []; plans = (await Promise.all((await store.get('kv', 'plans') || []).map(async p => { try { return { ...p, bmp: await bitmap(p.blob) }; } catch { return null; } }))).filter(Boolean);
    if (team && !demo) { areas.forEach(a => map.addArea(a)); map.plans = plans; map.need(); }
  })();
  const inv = readInvite(location.hash ? location.href : '');
  if (inv) { history.replaceState(null, '', location.pathname + location.search); $('i-code').value = makeInvite(location.href, inv.code, inv.server, inv.side); $('lead').textContent = 'Du bist eingeladen. Gib deinen Rufnamen ein und tippe auf „Beitreten“.'; show('b-resume', false); }
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}
