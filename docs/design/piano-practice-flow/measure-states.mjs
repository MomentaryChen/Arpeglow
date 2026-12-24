// States the first script misses, iPad landscape: no Fullscreen API, first input choice, mic input, finished run
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('@playwright/test');
const out = '../design/piano-practice-flow/before/';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
async function open(input, { noFull = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 746 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await p.addInitScript(([i, nf]) => {
    localStorage.setItem('yt2midi.instrument', 'piano'); localStorage.setItem('yt2midi.consent', '1');
    if (i) localStorage.setItem('yt2midi.pianoInput', i);
    if (nf) Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('no fullscreen'));
  }, [input, noFull]);
  await p.goto('http://localhost:5391/midi');
  await p.locator('.start-learn').waitFor({ timeout: 30000 });
  await p.waitForTimeout(1200);
  return p;
}
const box = (p, s) => p.locator(s).first().boundingBox().catch(() => null);
const jobs = {
  async noFullscreen() {
    const p = await open('screen', { noFull: true });
    await p.locator('.start-learn').click(); await p.waitForTimeout(800);
    await p.getByRole('button', { name: '專注練習' }).click(); await p.waitForTimeout(1500);
    await p.screenshot({ path: out + 'ipad-landscape-5-focus-no-fullscreen.png' });
    return { preview: await box(p, '.preview'), native: await p.evaluate(() => !!document.fullscreenElement) };
  },
  async firstInput() {
    const p = await open(null);
    await p.locator('.start-learn').click(); await p.waitForTimeout(1000);
    await p.screenshot({ path: out + 'ipad-landscape-6-first-input.png' });
    return { chooser: await box(p, '.input-chooser, [class*=chooser]'), scrollY: await p.evaluate(() => scrollY) };
  },
  async mic() {
    const p = await open('mic');
    await p.screenshot({ path: out + 'ipad-landscape-7-mic.png', fullPage: true });
    return { testDisabled: await p.locator('.start-test').isDisabled() };
  },
  async finished() {
    const p = await open('screen');
    await p.locator('.start-learn').click(); await p.waitForTimeout(800);
    await p.getByRole('button', { name: '專注練習' }).click(); await p.waitForTimeout(1200);
    const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    let n = 0;
    for (; n < 80; n++) {
      const cap = p.locator('.practice-caption');
      if (!(await cap.count())) break;
      const names = [...(await cap.innerText()).matchAll(/([A-G])([#♯b♭]?)(\d)/g)];
      if (!names.length) break;
      for (const [, l, a, o] of names) {
        const m = N[l] + (/[#♯]/.test(a) ? 1 : /[b♭]/.test(a) ? -1 : 0) + (Number(o) + 1) * 12;
        const k = p.locator(`.focus-staff ~ * [data-midi="${m}"], .kbd-strip [data-midi="${m}"], [data-pitch="${m}"], [data-key="${m}"]`).first();
        if (!(await k.count())) return { stuck: 'no key selector', html: (await p.locator('.kbd-strip').innerHTML()).slice(0, 500) };
        await k.dispatchEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true }); await p.waitForTimeout(25); await k.dispatchEvent('pointerup', { button: 0, pointerId: 1, bubbles: true });
      }
      await p.waitForTimeout(40);
    }
    await p.waitForTimeout(800);
    await p.screenshot({ path: out + 'ipad-landscape-8-finished.png' });
    return { steps: n, focus: await p.locator('.practice-focus').count(), result: await box(p, '.practice-result') };
  },
};
await Promise.all(Object.entries(jobs).map(async ([k, f]) => console.log(k, JSON.stringify(await f().catch((e) => ({ error: e.message.slice(0, 300) }))))));
await b.close();
