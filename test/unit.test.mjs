import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as g from '../app/js/geo.js';
import * as c from '../app/js/crypto.js';
import { parseOsm } from '../app/js/osm.js';
import { ringFor } from '../app/js/geo.js';
import { makeRelief, heightAt } from '../app/js/relief.js';
import { Zones } from '../app/js/zones.js';
import { Team, packet, LIVE } from '../app/js/team.js';

test('Projektion ist umkehrbar', () => {
  const [a, b] = g.fromNorm(...g.toNorm(51.5, 9.9));
  assert.ok(Math.abs(a - 51.5) < 1e-9 && Math.abs(b - 9.9) < 1e-9);
});
test('Entfernung und Richtung', () => {
  const o = [51, 10], p = g.offset(o, 300, 400);
  assert.ok(Math.abs(g.distance(o, p) - 500) < 1);
  assert.ok(Math.abs(g.bearing(o, p) - 36.87) < .2);
  assert.equal(g.fmtDir(350), 'N'); assert.equal(g.fmtDist(1250), '1,3 km');
});
test('Feldplan: gedrehtes Bild landet richtig, Punkte auf einer Linie werden abgelehnt', () => {
  const m = [2e-9, 1e-9, -1e-9, 2e-9, .5, .3], src = [[0, 0], [900, 50], [100, 700]];
  const f = g.fitAffine(src, src.map(p => g.apply(m, ...p)));
  const q = g.apply(f, 400, 300), w = g.apply(m, 400, 300);
  assert.ok(Math.hypot(q[0] - w[0], q[1] - w[1]) < 1e-13);
  const back = g.apply(g.invert(f), ...q);
  assert.ok(Math.abs(back[0] - 400) < 1e-2);
  assert.equal(g.fitAffine([[0, 0], [1, 1], [2, 2]], src), null);
  assert.equal(g.fitAffine([[0, 0], [0, 0], [2, 2]], src), null);
});
test('Mesh hängt immer zusammen', () => {
  for (let r = 0; r < 30; r++) {
    const P = Array.from({ length: 12 }, () => g.offset([51, 10], Math.random() * 500, Math.random() * 500));
    const L = g.meshLinks(P), seen = new Set([0]);
    for (let i = 0; i < 12; i++) for (const [a, b] of L) if (seen.has(a) || seen.has(b)) seen.add(a).add(b);
    assert.equal(seen.size, 12); assert.ok(L.length < 30);
  }
});
test('OSM-Daten: Klassen, Mehrfachflächen mit Loch, Müll', () => {
  const G = a => a.map(([x, y]) => ({ lat: 51 + y / 1e3, lon: 10 + x / 1e3 }));
  const r = parseOsm({ elements: [
    { type: 'way', tags: { highway: 'track' }, geometry: G([[0, 0], [1, 1]]) },
    { type: 'way', tags: { building: 'yes' }, geometry: G([[0, 0], [1, 0], [1, 1], [0, 0]]) },
    { type: 'way', tags: { shop: 'x' }, geometry: G([[0, 0], [1, 1]]) },
    { type: 'way', tags: { highway: 'path' } },
    { type: 'relation', tags: { landuse: 'forest' }, members: [
      { type: 'way', role: 'outer', geometry: G([[0, 0], [9, 0], [9, 9]]) },
      { type: 'way', role: 'outer', geometry: G([[0, 0], [0, 9], [9, 9]]) },
      { type: 'way', role: 'inner', geometry: G([[3, 3], [4, 3], [4, 4], [3, 3]]) }] },
  ] }, [51, 10]);
  assert.deepEqual(Object.keys(r).sort(), ['building', 'forest', 'path', 'track'].filter(k => r[k]));
  assert.equal(r.track.length, 1); assert.equal(r.building.length, 1);
  assert.equal(r.forest.length, 1); assert.equal(r.forest[0].length, 2);
  assert.deepEqual(r.forest[0][0].slice(0, 2), r.forest[0][0].slice(-2));
  assert.ok(Math.abs(r.track[0][0][3] - 111.2) < .3 && Math.abs(r.track[0][0][2] - 70) < .3);
});
test('Verschlüsselung: nur mit richtigem Code lesbar', async () => {
  const code = c.newCode(), a = await c.openTeam(code), b = await c.openTeam(code), x = await c.openTeam(c.newCode());
  const buf = await a.seal({ n: 'Jörg' });
  assert.deepEqual(await b.open(buf), { n: 'Jörg' });
  assert.equal(await x.open(buf), null); assert.notEqual(a.topic, x.topic); assert.ok(!a.topic.includes(code));
  buf[20] ^= 1; assert.equal(await b.open(buf), null);
});
test('Teamcode: Tippvarianten und Einladung', () => {
  for (let i = 0; i < 200; i++) {
    const k = c.newCode();
    assert.match(k, /^[0-9A-Z]{16}$/);
    assert.equal(c.cleanCode(c.showCode(k).toLowerCase()), k);
    assert.equal(c.readInvite(c.makeInvite('https://x.de/a/#alt', k)).code, k);
  }
  assert.equal(c.cleanCode('ABC'), null); assert.equal(c.readInvite('https://x.de/'), null);
  const k = c.newCode(), s = 'wss://u:p@host:8884/mqtt';
  assert.deepEqual(c.readInvite(c.makeInvite('https://x.de/', k, s)), { code: k, server: s });
});
test('Minimap: Reichweite folgt dem Verfolgten und flattert nicht', () => {
  assert.equal(ringFor([10, 40, 80, 900], undefined), 100); assert.equal(ringFor([10, 40, 80, 900], 900), 1000); assert.equal(ringFor([], undefined), 50);
  assert.equal(ringFor([], 90, 150), 150); assert.equal(ringFor([], 70, 150), 100); assert.equal(ringFor([], 99999), 50000);
});
test('Relief: Höhe zwischen Rasterpunkten und am Rand', () => {
  const r = makeRelief(100, (x, y) => 50 + x * .1 + y * .2, 21);
  assert.ok(Math.abs(r.span - 60) < 1e-3); assert.ok(Math.abs(heightAt(r, 13, -7) - (30 + 1.3 - 1.4)) < 1e-3);
  assert.ok(Math.abs(heightAt(r, 999, 999) - 60) < .1); assert.equal(heightAt(null, 1, 1), 0);
});
const me = { id: 'b', name: 'Bo', status: 'ok', pos: [51, 10], acc: 5, fixAt: Date.now(), heading: 90, rally: null };
test('Team: Duplikate, Alter, Status, Müll', () => {
  const t = new Team('a'), now = 1e12, k = { ...packet(me), t: 100, a: 4000 };
  assert.deepEqual(t.ingest(k, now).map(e => e[0]), ['join']);
  assert.deepEqual(t.ingest(k, now), []);
  assert.deepEqual(t.ingest({ ...k, t: 99, s: 'hit' }, now), []);
  const p = t.list()[0];
  assert.equal(p.fixAt, now - 4000); assert.ok(t.live(p, now)); assert.ok(!t.live(p, now + LIVE));
  assert.deepEqual(t.ingest({ ...k, t: 101, s: 'help' }, now).map(e => e[0]), ['help']);
  t.ingest({ ...k, t: 102, p: ['x', null] }, now); assert.deepEqual(p.pos, [51, 10]);
  for (const bad of [null, {}, { i: 5 }, { i: 'a', t: 5 }, { i: 'q', t: 'x' }]) assert.deepEqual(t.ingest(bad), []);
  assert.deepEqual(t.ingest({ i: 'b', t: 103, bye: 1 }).map(e => e[0]), ['leave']); assert.equal(t.players.size, 0);
});
test('Team: neuester Sammelpunkt gilt', () => {
  const t = new Team('a'), r = { pos: [51, 10], at: 50 };
  t.ingest({ ...packet({ ...me, rally: r }), t: 1 });
  assert.equal(t.rally(null).by, 'Bo'); assert.equal(t.rally({ pos: [52, 10], at: 60 }).at, 60);
});
test('Seiten: Gegner bleiben unsichtbar, zählen aber in Zielen', () => {
  const t = new Team('a'), k = { ...packet({ ...me, side: 1, zone: 'z1' }), t: 5, s: 'help' };
  assert.deepEqual(t.ingest(k), []); assert.equal(t.list().length, 0); assert.equal(t.players.get('b').pos, null); assert.equal(t.inZones().length, 1);
  t.ingest({ ...k, t: 6, s: 'hit' }); assert.equal(t.inZones().length, 0);
  const o = new Team('o'); o.all = true; o.ingest(k); assert.equal(o.list().length, 1);
  assert.equal(c.readInvite(c.makeInvite('https://x.de/', c.newCode(), null, 1)).side, 1);
});
test('Ziele: einnehmen, umkämpft, Haltezeit', () => {
  const Z = new Zones(), z = Z.add([51, 10], 0); Z.tune({ sec: 10 });
  assert.equal(Z.at([51, 10]), z.id); const edge = g.offset([51, 10], 28, 0); assert.equal(Z.at(edge), null); assert.equal(Z.at(edge, z.id), z.id);
  Z.watch([{ side: 0, zone: z.id }]); assert.equal(Z.hold(6, z.id, 0, 'A', 6000), null);
  Z.watch([{ side: 0, zone: z.id }, { side: 1, zone: z.id }]); assert.equal(Z.hold(6, z.id, 0, 'A', 12000), null); assert.equal(Z.state, 'split');
  Z.watch([{ side: 0, zone: z.id }]); assert.equal(Z.hold(5, z.id, 0, 'A', 17000), z); assert.equal(z.o, 0);
  Z.capture(z, 1, 'B', 27000); assert.equal(Z.score(0, 40000), 10000); assert.equal(Z.score(1, 40000), 13000);
  Z.hold(5, z.id, 0, 'A', 1); Z.hold(1, null, 0, 'A', 1); Z.hold(6, z.id, 0, 'A', 1); assert.equal(z.o, 1); // Verlassen setzt zurück
});
test('Ziele: alle Handys enden beim selben Stand, egal in welcher Reihenfolge', () => {
  for (let run = 0; run < 200; run++) {
    const P = [0, 1, 2].map(() => new Zones()), msgs = []; P[0].add([51, 10], 1); P[0].add([51.01, 10], 1); P.forEach(p => p.merge(P[0].msg('')));
    for (let i = 0; i < 12; i++) { const p = P[Math.random() * 3 | 0], L = p.list(), z = L[Math.random() * L.length | 0], a = Math.random(); if (a < .1) p.restart(100 + i); else if (a < .2 && z) p.remove(z); else if (a < .3) p.add([51, 10.01], i); else if (z) p.capture(z, i % 2, 'x', 100 + i); msgs.push(JSON.parse(JSON.stringify(p.msg('')))); if (Math.random() < .4) P[Math.random() * 3 | 0].merge(msgs[Math.random() * msgs.length | 0]); }
    for (let k = 0; k < 3; k++) for (const a of P) for (const b of P) if (a !== b) a.merge(JSON.parse(JSON.stringify(b.msg(''))));
    const S = P.map(p => JSON.stringify([p.cfg, p.msg('').z.sort()])); assert.equal(S[0], S[1]); assert.equal(S[1], S[2]);
    assert.ok(!P[0].merge(P[1].msg('')).behind);
  }
  const Z = new Zones(); for (const bad of [null, {}, { c: [], z: [] }, { c: [0, 1, 25, 30, 0], z: [null, ['x'], ['a b', 'A', 51, 10, 0, 0, 1, 0, 0, 0, 0, '']] }]) Z.merge(bad); assert.equal(Z.items.size, 0);
});
test('Service Worker speichert jede App-Datei', () => {
  const sw = readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8');
  const walk = (d, p = '') => readdirSync(d, { withFileTypes: true }).flatMap(f =>
    f.isDirectory() ? walk(new URL(f.name + '/', d), p + f.name + '/') : p + f.name);
  for (const f of walk(new URL('../app/', import.meta.url))) if (f !== 'sw.js') assert.ok(sw.includes(`'${f}'`), f);
});
