const { chromium } = require('playwright');
(async () => { const { serve } = await import('./serve.mjs'); const s = await serve(8097), b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] }); require('fs').mkdirSync('shots', { recursive: true });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } }); p.on('pageerror', e => { console.log('ERR', e.stack); process.exitCode = 1; });
  const shot = n => p.screenshot({ path: `shots/${n}.png` });
  await p.goto('http://localhost:8097/'); await p.click('#b-demo'); await p.waitForTimeout(1200); await shot('z0'); await p.click('#b-mini'); await p.click('#t-prev'); await p.waitForSelector('#cap', { state: 'visible', timeout: 30000 }); await p.waitForTimeout(3500); await shot('z1');
  await p.click('#b-mini'); await p.waitForTimeout(500); await shot('z2'); await p.click('#score'); await p.waitForTimeout(700); await shot('z3'); await p.click('#d-zones [data-close]'); await p.click('#b-holo'); await p.waitForTimeout(2500); await shot('z4');
  await p.click('#menu'); await p.click('#m-night'); await p.click('#d-menu [data-close]'); await p.click('#b-holo'); await p.click('#b-mini'); await p.waitForTimeout(700); await shot('z5'); await b.close(); s.close(); console.log('look ok'); })().catch(e => { console.log(e); process.exit(1); });
