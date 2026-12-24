// What happens to the focus layout when a run ends (iPad landscape, dev-only mock piano)
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('@playwright/test');
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1180, height: 746 }, hasTouch: true, isMobile: true })).newPage();
await p.route('**/api/**', (r) => r.fulfill({ json: {} }));
await p.addInitScript(() => { localStorage.setItem('yt2midi.instrument', 'piano'); localStorage.setItem('yt2midi.consent', '1'); localStorage.setItem('yt2midi.pianoInput', 'midi'); });
await p.goto('http://localhost:5391/midi?midimock');
await p.locator('.start-learn').waitFor(); await p.waitForTimeout(1000);
await p.locator('.start-learn').click(); await p.waitForTimeout(1000);
await p.getByRole('button', { name: '專注練習' }).click(); await p.waitForTimeout(1000);
const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
let n = 0; const end = Date.now() + 30000;
while (Date.now() < end) {
  const cap = p.locator('.practice-caption');
  if (!(await cap.count())) break;
  const t = await cap.innerText({ timeout: 500 }).catch(() => '');
  const ms = [...t.matchAll(/([A-G])([#♯b♭]?)(\d)/g)].map(([, l, a, o]) => N[l] + (/[#♯]/.test(a) ? 1 : /[b♭]/.test(a) ? -1 : 0) + (Number(o) + 1) * 12);
  await p.evaluate((ks) => { for (const k of ks) window.midiMock.send([0x90, k, 90]); setTimeout(() => ks.forEach((k) => window.midiMock.send([0x80, k, 0])), 40); }, ms);
  n++; await p.waitForTimeout(110);
}
await p.waitForTimeout(800);
await p.screenshot({ path: '../design/piano-practice-flow/before/ipad-landscape-8-finished.png' });
console.log(JSON.stringify({ n, focus: await p.locator('.practice-focus').count(), full: await p.locator('.stage-full').count(), result: await p.locator('.practice-result').first().boundingBox({ timeout: 1000 }).catch(() => null) }));
await b.close();
