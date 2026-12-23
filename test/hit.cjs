const { chromium } = require('playwright');
(async () => { const { serve } = await import('./serve.mjs'); const s = await serve(8098), b = await chromium.launch(); require('fs').mkdirSync('shots', { recursive: true });
const p = await b.newPage({ viewport: { width: 390, height: 844 } }); p.on('pageerror', e => { console.log('ERR', e.stack); process.exitCode = 1; });
await p.goto('http://localhost:8098/'); await p.click('#b-demo'); await p.waitForTimeout(800); await p.click('#menu'); await p.waitForTimeout(350); await p.screenshot({ path: 'shots/h0.png' });
await p.click('#b-simhit'); await p.click('#hit'); await p.waitForTimeout(500); await p.screenshot({ path: 'shots/h1.png' });
await p.click('#menu'); await p.click('#m-night'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.screenshot({ path: 'shots/h2.png' }); await b.close(); s.close(); })();
