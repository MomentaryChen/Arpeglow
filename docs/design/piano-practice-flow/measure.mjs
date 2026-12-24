// Measures the current /midi flow at tablet sizes. Run from web/: node ../design/piano-practice-flow/measure.mjs
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('@playwright/test');
const out = '../design/piano-practice-flow/before/';
// Heights are the space left for the page after the browser's own bars (approximate)
const sizes = { 'ipad-landscape': [1180, 746], 'ipad-portrait': [820, 1106], 'android-landscape': [1280, 688], 'phone-landscape': [844, 340], desktop: [1440, 900] };
const b = await chromium.launch();
const stat = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const inV = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
  const root = document.fullscreenElement ?? document;
  const c = [...root.querySelectorAll('button,a[href],input:not([type=hidden]),select,summary,[role=button]')].filter((e) => vis(e) && !e.closest('.kbd,.keyboard,.piano-kbd'));
  const y = (s) => { const e = document.querySelector(s); if (!e || !vis(e)) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
  return { doc: document.documentElement.scrollHeight, scrollY: Math.round(scrollY), vh: innerHeight, controls: c.length, inView: c.filter(inV).length,
    small: c.filter((e) => e.getBoundingClientRect().height < 44).length,
    learn: y('.start-learn'), stage: y('.song-stage'), bar: y('.practice-bar'), views: y('.stage-views'), kbd: y('.stage-views .piano-kbd, .stage-views [class*=kbd]'), full: !!document.fullscreenElement };
};
const res = {};
await Promise.all(Object.entries(sizes).map(async ([n, [w, h]]) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: n !== 'desktop', isMobile: n !== 'desktop' });
  const p = await ctx.newPage();
  await p.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await p.addInitScript(() => { localStorage.setItem('yt2midi.instrument', 'piano'); localStorage.setItem('yt2midi.consent', '1'); localStorage.setItem('yt2midi.pianoInput', 'screen'); });
  await p.goto('http://localhost:5391/midi');
  await p.locator('.start-learn').waitFor({ timeout: 30000 });
  await p.waitForTimeout(1500);
  const r = (res[n] = {});
  r.load = await p.evaluate(stat);
  await p.screenshot({ path: `${out}${n}-1-load.png` });
  await p.screenshot({ path: `${out}${n}-1-load-full.png`, fullPage: true });
  await p.locator('.start-learn').click();
  await p.waitForTimeout(3000);
  r.practice = await p.evaluate(stat);
  await p.screenshot({ path: `${out}${n}-2-practice.png` });
  await p.screenshot({ path: `${out}${n}-2-practice-full.png`, fullPage: true });
  await p.getByRole('button', { name: '專注練習' }).click();
  await p.waitForTimeout(2000);
  r.focus = await p.evaluate(stat);
  await p.screenshot({ path: `${out}${n}-3-focus.png` });
  await p.getByRole('button', { name: '練習設定' }).click();
  await p.waitForTimeout(600);
  r.drawer = await p.evaluate(() => { const d = document.querySelector('.focus-drawer'); return { controls: [...d.querySelectorAll('button,select,input,summary')].filter((e) => e.offsetHeight > 0).length, scrollH: d.scrollHeight, h: d.clientHeight }; });
  await p.screenshot({ path: `${out}${n}-4-drawer.png` });
  await ctx.close();
}));
await b.close();
for (const [n, r] of Object.entries(res)) for (const [k, v] of Object.entries(r)) console.log(n, k, JSON.stringify(v));
