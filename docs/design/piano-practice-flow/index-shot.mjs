import { createRequire } from 'node:module';
const { chromium } = createRequire(process.cwd() + '/')('@playwright/test');
const b = await chromium.launch(); const u = new URL('./design-demos/index.html', import.meta.url).href;
await Promise.all([['d', 1280, 900, 'light'], ['m', 390, 844, 'dark']].map(async ([n, w, h, t]) => { const p = await b.newPage({ viewport: { width: w, height: h }, colorScheme: t }); p.on('pageerror', (e) => console.log(n, e.message)); await p.goto(u); await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); }); await p.waitForTimeout(600); console.log(n, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await p.screenshot({ path: `../design/piano-practice-flow/polish/index-${n}.png`, fullPage: true }); }));
await b.close();
