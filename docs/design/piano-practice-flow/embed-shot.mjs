import { createRequire } from 'node:module';
const { chromium } = createRequire(process.cwd() + '/')('@playwright/test');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
p.on('pageerror', (e) => console.log(e.message)); await p.goto(new URL('./design-demos/index.html', import.meta.url).href);
await p.waitForTimeout(800); console.log('scroll after load', await p.evaluate(() => scrollY));
for (let i = 0; i < 3; i++) { await p.locator('.pad').nth(i).scrollIntoViewIfNeeded(); if (i === 1) await p.locator('[data-o=p]').nth(1).click(); await p.locator('.pad').nth(i).evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 40)); await p.waitForTimeout(400); await p.screenshot({ path: `../design/piano-practice-flow/polish/embed-${i + 1}.png` }); }
p.setDefaultTimeout(5000);
const taps = ['[data-do="pick:star"]', '#go', '.big'];
for (let i = 0; i < 3; i++) {
  await p.locator('.pad').nth(i).evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 40)); await p.waitForTimeout(300);
  const y = await p.evaluate(() => scrollY); await p.frameLocator('iframe').nth(i).locator(taps[i]).first().click(); await p.waitForTimeout(500);
  console.log(i + 1, 'tapped, page moved', (await p.evaluate(() => scrollY)) - y, 'frame at', p.frames()[i + 1].url().split('/').pop());
}
await b.close();
