import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import assert from 'node:assert/strict';
import { WebSocketServer, createWebSocketStream } from 'ws'; import { Aedes } from 'aedes'; import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const broker = await Aedes.createBroker(), seen = []; broker.on('publish', (p, c) => c && seen.push(p.payload));
const hs = createServer(), wss = new WebSocketServer({ server: hs, handleProtocols: () => 'mqtt' }); wss.on('connection', (w, q) => broker.handle(createWebSocketStream(w), q)); await new Promise(r => hs.listen(8093, r));
const web = await serve(8092), URL0 = 'http://localhost:8092/', b = await chromium.launch(), errs = [];
const osm = { elements: [{ type: 'way', tags: { highway: 'track', tracktype: 'grade2' }, geometry: [{ lat: 51.6194, lon: 9.6188 }, { lat: 51.6205, lon: 9.6212 }] }, { type: 'way', tags: { natural: 'wood' }, geometry: [{ lat: 51.61, lon: 9.61 }, { lat: 51.61, lon: 9.63 }, { lat: 51.63, lon: 9.63 }, { lat: 51.61, lon: 9.61 }] }] };
async function phone(lat, lon, server) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, geolocation: { latitude: lat, longitude: lon, accuracy: 6 }, permissions: ['geolocation', 'clipboard-write', 'clipboard-read'] });
  await c.route(/openstreetmap\.org/, r => r.abort()); await c.route(/overpass-api|private\.coffee/, r => r.fulfill({ json: osm, headers: { 'access-control-allow-origin': '*' } }));
  if (server) await c.addInitScript(() => localStorage.setItem('am.server', '"ws://localhost:8093"'));
  // Chromiums GPS-Attrappe misst nie neu. Echte Geräte beantworten getCurrentPosition mit frischer Messung, auch im Stillstand.
  await c.addInitScript(() => { let last; const g = navigator.geolocation, w = g.watchPosition.bind(g); g.watchPosition = (ok, ...r) => w(p => { last = p; ok(p); }, ...r); g.getCurrentPosition = ok => setTimeout(() => last && ok(last), 300); });
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.stack)); p.ctx = c; return p;
}
const has = (p, sel, t, ms = 12000) => p.waitForFunction(([s, t]) => document.querySelector(s)?.innerText.includes(t), [sel, t], { timeout: ms });
const step = async (n, f) => { try { await f(); console.log('ok  ', n); } catch (e) { console.log('FAIL', n, '\n', e.message.slice(0, 600)); process.exitCode = 1; } };
const A = await phone(51.6200, 9.6200, true), B = await phone(51.6209, 9.6200), W = await phone(0, 0); let url;
await step('Spiel erstellen, QR-Code ist lesbar', async () => {
  await A.goto(URL0); await A.fill('#name', 'Anna'); await A.click('#b-new'); await A.waitForSelector('#d-invite[open]');
  url = await A.evaluate(() => { const c = document.querySelector('#qr'); return jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height).data; });
  assert.match(url, /#code=[0-9A-Z]{16}&s=ws/); await A.click('#d-invite [data-close]'); await has(A, '#state', 'Verbunden');
});
await step('Beitritt über Link, beide sehen sich mit Entfernung', async () => {
  await B.goto(url); assert.ok(!B.url().includes('code')); await B.fill('#name', 'Bo'); await B.click('#b-join'); await B.click('#f-join .main');
  await has(A, '#state', '1 von 1 live'); await has(B, '#state', '1 von 1 live');
  await A.click('#team'); await has(A, '#d-team', 'Bo'); await has(A, '#d-team', '100 m'); await has(A, '#d-team', 'N, live'); await A.keyboard.press('Escape');
});
await step('Zuschauer sieht alle, sendet keine Position', async () => {
  await W.goto(url); await W.fill('#name', 'Orga'); await W.check('#watch'); await W.click('#b-join'); await W.click('#f-join .main');
  await has(W, '#state', '2 von 2 live'); assert.ok(await W.isHidden('#acts')); await A.click('#team'); await has(A, '#d-team', 'Schaut zu'); await A.keyboard.press('Escape');
});
await step('Bewegung kommt in unter 5 s an', async () => {
  const t = Date.now(); await B.ctx.setGeolocation({ latitude: 51.6218, longitude: 9.62, accuracy: 6 });
  await A.click('#team'); await has(A, '#d-team', '200 m', 6000); const d = Date.now() - t; console.log('      Verzögerung', d, 'ms'); assert.ok(d < 5000); await A.keyboard.press('Escape');
});
await step('Wer 20 s stillsteht, bleibt live', async () => { await A.waitForTimeout(20000); await has(A, '#state', '1 von 1 live', 100); });
await step('Hilferuf, Hit und Sammelpunkt', async () => {
  await B.click('#help'); await has(A, '#alert', 'Bo braucht Hilfe'); await A.click('#alert'); await has(A, '#c-name', 'Bo'); await A.click('#c-close');
  await B.click('#hit'); await has(A, '#note', 'Bo ist raus'); await A.click('#team'); await has(A, '#d-team', 'Hit'); await A.keyboard.press('Escape');
  await A.click('#rally'); await has(B, '#note', 'Anna: Sammeln!'); await B.click('#rally'); await has(A, '#rally', 'Sammeln hier');
});
await step('Relay sieht nur Verschlüsseltes', () => { assert.ok(seen.length > 5); for (const p of seen) assert.ok(!/"n":"|Anna|51\.62|"p":/.test(p.toString('latin1'))); console.log('      Paketgröße', Math.max(...seen.map(p => p.length)), 'Byte'); });
await step('Funkloch: letzter Stand bleibt, danach geht es weiter', async () => {
  for (const c of wss.clients) c.terminate(); const block = wss.shouldHandle; wss.shouldHandle = () => false;
  await has(A, '#state', 'Kein Netz'); await A.click('#team'); await has(A, '#d-team', 'vor ', 20000); await A.keyboard.press('Escape');
  wss.shouldHandle = block; await has(A, '#state', '1 von 1 live', 15000);
});
await step('Gelände speichern, danach App ganz ohne Netz starten', async () => {
  await A.click('#menu'); await A.click('#m-maps'); await A.click('#b-load'); await has(A, '#load', 'Gespeichert'); await A.screenshot({ path: 'shots/8maps.png' }); await A.click('#d-maps [data-close]');
  await A.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await A.waitForTimeout(800); await A.ctx.setOffline(true); await A.reload(); await A.click('#b-resume'); await A.waitForTimeout(1500);
  await A.click('#menu'); await A.click('#m-maps'); await has(A, '#areas', '1,0 km'); await A.click('#d-maps [data-close]'); await A.screenshot({ path: 'shots/9offline.png' }); await A.ctx.setOffline(false); await has(A, '#state', 'live', 20000);
});
await step('Feldplan an 3 Punkten ausrichten', async () => {
  const png = await A.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 600); g.fillStyle = '#c33'; g.fillRect(300, 200, 200, 120); return c.toDataURL().split(',')[1]; });
  await A.click('#menu'); await A.click('#m-maps'); await A.setInputFiles('#i-plan', { name: 'Feld.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const drag = async (x, y) => { await A.mouse.move(195, 400); await A.mouse.down(); await A.mouse.move(195 + x, 400 + y, { steps: 5 }); await A.mouse.up(); };
  for (const [x, y] of [[90, 60], [-170, 0], [80, -130]]) { await has(A, '#p-text', 'im Plan'); await drag(x, y); if (x === 90) await A.screenshot({ path: 'shots/10pick.png' }); await A.click('#p-ok'); await has(A, '#p-text', 'auf der Karte'); await drag(x, y); await A.click('#p-ok'); }
  await has(A, '#e-plan', 'ausgerichtet'); await has(A, '#plans', 'Feld'); const [d] = await Promise.all([A.waitForEvent('download'), A.click('#plans li >> text=Weitergeben')]); const f = await d.path();
  const { readFile } = await import('node:fs/promises'); await B.click('#menu'); await B.click('#m-maps'); await B.setInputFiles('#i-plan', { name: 'x.feldplan', mimeType: 'text/plain', buffer: await readFile(f) }); await has(B, '#plans', 'Feld');
  await A.click('#d-maps [data-close]'); await A.waitForTimeout(400); await A.screenshot({ path: 'shots/11plan.png' }); await B.click('#d-maps [data-close]');
});
await step('Verlassen meldet ab, falscher Code wird erklärt', async () => {
  await B.click('#menu'); await B.click('#m-leave'); await has(A, '#note', 'Bo hat das Spiel verlassen'); await B.click('#b-join'); await B.fill('#i-code', 'abc'); await B.click('#f-join .main'); await has(B, '#e-join', 'kein gültiger');
});
await step('Karte vorbereiten ohne Spiel', async () => { await B.keyboard.press('Escape'); await B.click('#b-maps'); await B.click('#b-load'); await has(B, '#p-text', 'Mitte'); await B.click('#p-no'); await B.click('#d-maps [data-close]'); await B.waitForSelector('#start', { state: 'visible', timeout: 3000 }); });
await step('Kein Skriptfehler', () => assert.deepEqual(errs, []));
await b.close(); process.exit();
