// Blau gegen Gelb über einen echten (lokalen) MQTT-Broker
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import assert from 'node:assert/strict';
import { WebSocketServer, createWebSocketStream } from 'ws'; import { Aedes } from 'aedes'; import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const broker = await Aedes.createBroker(), hs = createServer(), wss = new WebSocketServer({ server: hs, handleProtocols: () => 'mqtt' }); wss.on('connection', (w, q) => broker.handle(createWebSocketStream(w), q)); await new Promise(r => hs.listen(8095, r));
await serve(8094); const U = 'http://localhost:8094/', b = await chromium.launch(), errs = [], kill = setTimeout(() => { console.log('Zeit abgelaufen'); process.exit(1); }, 100000);
async function phone(name, lat, url = U, watch) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: lat, longitude: 9.62, accuracy: 6 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  await c.route(/openstreetmap\.org|SERVICE=WMS/, r => r.abort()); await c.addInitScript(() => localStorage.setItem('am.server', '"ws://localhost:8095"'));
  await c.addInitScript(() => { let last; const g = navigator.geolocation, w = g.watchPosition.bind(g); g.watchPosition = (ok, ...r) => w(p => { last = p; ok(p); }, ...r); g.getCurrentPosition = ok => setTimeout(() => last && ok(last), 300); });
  const p = await c.newPage(); p.on('pageerror', e => errs.push(name + e.stack)); await p.goto(url); await p.fill('#name', name); if (watch) await p.check('#watch');
  p.at = lat => c.setGeolocation({ latitude: lat, longitude: 9.62, accuracy: 6 }); return p;
}
const join = async p => { await p.click('#b-join'); await p.click('#f-join .main'); };
const has = (p, sel, t, ms = 15000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.innerText.toLowerCase().includes(t.toLowerCase()), [sel, t], { timeout: ms });
const qr = p => p.evaluate(() => { const c = document.querySelector('#qr'); return jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height).data; });
const step = async (n, f) => { try { await f(); console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n', e.message.slice(0, 500)); process.exitCode = 1; } };
const A = await phone('Anna', 51.62); let mine, foe, C, O;
await step('Einladung für Gegner', async () => { await A.click('#b-new'); mine = await qr(A); await A.click('#i-1'); foe = await qr(A); assert.ok(!mine.includes('g=1') && foe.includes('g=1')); await A.click('#d-invite [data-close]'); await has(A, '#state', 'Verbunden'); });
await step('Ziel setzen und einnehmen', async () => {
  await A.click('#marks'); await A.click('#m-zones'); await A.fill('#r-zsec', '10'); await A.click('#z-add'); await A.click('#p-gps'); await has(A, '#zones', 'Ziel A'); await A.click('#d-zones [data-close]');
  await has(A, '#cap-t', 'nehmt das Ziel ein'); await has(A, '#cap-t', 'gehört euch', 14000); await has(A, '#n0', '1');
});
[C, O] = await Promise.all([phone('Cleo', 51.625, foe), phone('Orga', 0, mine, true)]);
await step('Später dazu: Stand kommt an, Gegner bleiben unsichtbar, Orga sieht beide', async () => {
  await Promise.all([join(C), join(O)]); await Promise.all([has(C, '#n0', '1'), has(O, '#n0', '1'), has(O, '#state', '2 von 2 live')]);
  assert.match(await C.innerText('#state'), /noch allein/i); await C.click('#marks'); await C.click('#m-zones'); assert.equal(await C.getAttribute('#z-1', 'aria-pressed'), 'true'); await C.click('#d-zones [data-close]');
  assert.ok(!(await A.innerText('#d-team .list, #state')).toLowerCase().includes('cleo'));
});
await step('Umkämpft, nach Hit nimmt Gelb ein', async () => {
  await C.at(51.62); await Promise.all([has(A, '#cap-t', 'Umkämpft'), has(C, '#cap-t', 'Umkämpft')]); await A.click('#hit'); await has(C, '#n1', '1', 20000); await Promise.all([has(A, '#n1', '1'), has(O, '#n1', '1'), has(A, '#note', 'Gelb hat Ziel A')]);
});
await step('Neu laden behält Seite und Ziele, neue Runde setzt überall zurück', async () => {
  await C.reload(); await C.click('#b-resume'); await has(C, '#n1', '1', 4000); await C.at(51.63);
  await A.click('#marks'); await A.click('#m-zones'); await A.click('#z-new'); await A.click('#z-new'); await Promise.all([has(C, '#n1', '0'), has(O, '#n1', '0'), has(A, '#zones', 'Frei')]);
  await A.click('#zones >> text=Löschen'); await has(A, '#zones', 'Noch keine'); await C.waitForSelector('#score', { state: 'hidden', timeout: 5000 });
});
await step('Seite wechseln bringt beide zusammen', async () => { await A.click('#z-1'); await Promise.all([has(A, '#state', '1 von 1 live'), has(C, '#state', '1 von 1 live')]); });
await step('Kein Skriptfehler', () => assert.deepEqual(errs, [])); clearTimeout(kill); await b.close(); process.exit();
