// Bei jeder Änderung an der App VERSION erhöhen, dann holen sich alle Handys den neuen Stand
const VERSION = 'v5';
const FILES = ['index.html', 'style.css', 'manifest.webmanifest', 'js/app.js', 'js/geo.js', 'js/crypto.js', 'js/team.js', 'js/net.js', 'js/sim.js', 'js/map.js', 'js/osm.js', 'js/relief.js', 'js/holo.js', 'js/mini.js', 'js/zones.js', 'js/store.js',
  'vendor/mqtt.min.js', 'vendor/jsQR.js', 'vendor/qrcode.js', 'vendor/overpass.woff2', 'icons/180.png', 'icons/192.png', 'icons/512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c => (await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
