// node ../design/piano-practice-flow/shots.mjs <round>  (from web/). One page per direction+size, all in parallel
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('@playwright/test');
const round = process.argv[2] ?? '1', dir = `../design/piano-practice-flow/polish/round-${round}/`;
mkdirSync(dir, { recursive: true });
const base = new URL('./design-demos/', import.meta.url).href;
const sizes = { land: [1180, 746], port: [820, 1106], phone: [844, 340], desk: [1440, 900] };
const flows = {
  1: [['library'], ['song'], ['play', 9], ['pause', 9], ['gear', 9], ['result']],
  2: [['pick'], ['play', 9], ['play', 9, () => proto.pop('rate'), 'rate'], ['pick', 0, () => proto.pop('more'), 'more'], ['done']],
  3: [['ready'], ['play', 9], ['play-songs', 9], ['play-set', 9], ['step'], ['done']],
};
const b = await chromium.launch(); const bad = [];
await Promise.all(Object.keys(flows).flatMap((d) => Object.entries(sizes).map(async ([n, [w, h]]) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true })).newPage();
  p.on('pageerror', (e) => bad.push(`dir-${d} ${n}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && bad.push(`dir-${d} ${n}: ${m.text()}`));
  await p.addInitScript(() => { window.STILL = true; });
  await p.goto(`${base}dir-${d}.html`);
  for (const [s, i, fn, tag] of flows[d]) {
    await p.evaluate(([s, i]) => { if (i != null) { proto.run.i = i; proto.run.on(proto.run); } proto.to(s); }, [s, i ?? null]);
    if (fn) await p.evaluate(fn);
    await p.waitForTimeout(450);
    const r = await p.evaluate(() => {
      const v = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
      const a = [...document.querySelectorAll('button,input,summary')].filter(v);
      const small = a.filter((e) => e.offsetHeight < 43.5).map((e) => e.textContent.trim().slice(0, 12) + ':' + e.offsetHeight);
      const clip = a.filter((e) => e.scrollWidth > e.clientWidth + 2 && !e.closest('.name')).map((e) => 'clip ' + e.textContent.trim().slice(0, 14));
      return { n: a.length, small, clip, sx: document.documentElement.scrollWidth - innerWidth };
    });
    if (r.small.length || r.clip.length || r.sx > 0) bad.push(`dir-${d} ${n} ${tag ?? s}: ${JSON.stringify(r)}`);
    await p.screenshot({ path: `${dir}d${d}-${n}-${tag ?? s}.png` });
  }
})));
await b.close(); console.log(bad.join('\n') || 'no findings');
