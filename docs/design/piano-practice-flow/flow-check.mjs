// Walks each direction by real taps, song choice to result, with the simulated player sped up
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('@playwright/test');
const base = new URL('./design-demos/', import.meta.url).href, b = await chromium.launch();
const open = async (d) => { const p = await (await b.newContext({ viewport: { width: 1180, height: 746 }, hasTouch: true })).newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(`${base}dir-${d}.html`); await p.evaluate(() => { SONGS.forEach((s) => { s.bpm *= 8; }); }); return p; };
const tap = (p, s) => p.locator(s).first().tap({ timeout: 4000 });
const hash = (p, h) => p.waitForFunction((h) => location.hash === '#' + h, h, { timeout: 25000 });
const jobs = {
  async 1() { const p = await open(1); await tap(p, '[data-do="pick:star"]'); await hash(p, 'song'); await tap(p, '[data-do="hand:right"]'); await tap(p, '[data-do="start:learn"]'); await hash(p, 'play'); await p.waitForTimeout(400); await tap(p, '#pp'); await hash(p, 'pause'); await tap(p, '[data-do="gear:show"]'); await tap(p, '.dlg [data-do="tab:sound"]'); await tap(p, '.dlg .sw'); await tap(p, '[data-do="close"]'); await hash(p, 'pause'); await tap(p, '[data-do="to:play"]'); await hash(p, 'result'); await tap(p, '[data-do="weak"]'); await hash(p, 'play'); await p.goBack(); await hash(p, 'song'); await tap(p, '[data-do="start:test"]'); await hash(p, 'result'); await p.goBack(); await hash(p, 'song'); return p; },
  async 2() { const p = await open(2); await tap(p, '[data-do="pick:minuet"]'); await tap(p, '#c-rate'); await tap(p, '[data-do="rate:0.75"]'); await p.waitForTimeout(350);
    const r = await p.locator('#read').boundingBox(); await p.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.25); await p.mouse.down(); await p.mouse.move(r.x + r.width * 0.55, r.y + r.height * 0.25, { steps: 5 }); await p.mouse.up();
    p.note = await p.locator('#tip').innerText(); await tap(p, '#go'); await hash(p, 'play'); await p.waitForTimeout(1200); await tap(p, '#tip button'); await hash(p, 'done'); await p.goBack(); await p.waitForFunction(() => !document.body.classList.contains('on')); await tap(p, '#go'); await hash(p, 'done'); await tap(p, '.over [data-do="exit"]'); await hash(p, 'pick'); return p; },
  async 3() { const p = await open(3); await tap(p, '#nm'); await tap(p, '[data-do="pick:tigers"]'); await hash(p, 'ready'); await tap(p, '.big'); await hash(p, 'step'); await tap(p, '.big'); await hash(p, 'step'); await tap(p, '.big'); await hash(p, 'step'); await tap(p, '.big'); await hash(p, 'done'); await p.goBack(); await p.waitForTimeout(300); await tap(p, '.big'); await hash(p, 'step'); p.note = await p.locator('.call h1').innerText(); return p; },
};
await Promise.all(Object.entries(jobs).map(async ([k, f]) => { try { const p = await f(); console.log(k, p.errs.length ? 'ERRORS' : 'ok', p.note ?? '', p.errs.join('|')); } catch (e) { console.log(k, 'FAIL', e.message.slice(0, 260)); } }));
await b.close();
