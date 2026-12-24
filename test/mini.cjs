const { chromium } = require('playwright'), assert = require('assert');
(async () => { const { serve } = await import('./serve.mjs'); const s = await serve(8098), b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] }); require('fs').mkdirSync('shots', { recursive: true });
  const watch = p => p.on('pageerror', e => { console.log('ERR', e.stack); process.exitCode = 1; });
  const go = async (w, h) => { const p = await b.newPage({ viewport: { width: w, height: h } }); watch(p); await p.goto('http://localhost:8098/'); await p.click('#b-demo'); await p.waitForTimeout(400); await p.click('#b-mini'); await p.waitForTimeout(900); return p; };
  const phone = async () => { const p = await go(390, 844), T = id => p.textContent(id);
    assert.match(await T('#t-dist'), /^\d+ m$/); const first = await T('#t-name'); await p.screenshot({ path: 'shots/m0.png' });
    await p.click('#t-next'); assert.notEqual((await T('#t-name')).split(' · ')[0], first.split(' · ')[0]);
    const seen = new Set(); for (let i = 0; i < 9; i++) { seen.add((await T('#t-name')).split(' · ')[0]); await p.click('#t-next'); } assert.equal(seen.size, 9); // 8 Mitspieler und „Alle“
    while (await T('#t-dist') !== 'Alle') await p.click('#t-next'); await p.waitForTimeout(700); await p.screenshot({ path: 'shots/m1.png' });
    await p.click('#t-next'); await p.click('#hit'); await p.click('#menu'); await p.click('#m-night'); await p.click('#d-menu [data-close]'); await p.waitForTimeout(700); await p.screenshot({ path: 'shots/m2.png' });
    await p.click('#mapset'); await p.click('#m-holo'); await p.waitForSelector('#strip', { state: 'visible' }); assert.ok(await p.isHidden('#mini')); await p.click('#mapset'); await p.click('#m-mini'); assert.ok(await p.isHidden('#holo') && await p.isVisible('#mini'));
    await p.click('#b-mini'); assert.ok(await p.isHidden('#mini') && await p.isVisible('#card')); await p.click('#b-mini'); if (await p.isVisible('#mini')) await p.click('#back'); await p.click('#back'); await p.click('#m-leave'); assert.ok(await p.isVisible('#start') && await p.isHidden('#mini')); };
  const other = async (w, h, n) => { const p = await go(w, h); await p.screenshot({ path: `shots/${n}.png` }); };
  await Promise.all([phone(), other(375, 667, 'm3'), other(844, 390, 'm4'), other(1280, 800, 'm5')]); await b.close(); s.close(); console.log('mini ok');
})().catch(e => { console.log(e); process.exit(1); });
