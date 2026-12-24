// 由 public/favicon.svg 產生 manifest 用的 PNG 圖示（public/icons/）。改了 favicon.svg 之後重跑一次並 commit。
// 用 e2e 已經有的 Playwright Chromium 畫，不另外加套件。用法：node scripts/pwa-icons.mjs（在 web/ 底下）
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const pub = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('favicon.svg', pub), 'utf8');
// maskable：系統會裁成圓形等形狀，只有中間 80% 保證看得到。背景鋪滿到邊（去圓角），圖形縮小放中間
const bg = svg.replace(/<path[\s\S]*<\/svg>/, '</svg>').replace(' rx="14"', '');
const art = svg.replace(/<rect [^>]*\/>/, '');
const ICONS = [
  { file: 'icon-192.png', size: 192, layers: [[svg, 1]] },
  { file: 'icon-512.png', size: 512, layers: [[svg, 1]] },
  { file: 'icon-maskable-512.png', size: 512, layers: [[bg, 1], [art, 0.66]] },
];

await mkdir(new URL('icons/', pub), { recursive: true });
const browser = await chromium.launch({ headless: true });
for (const { file, size, layers } of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const imgs = layers.map(([s, scale]) => {
    const px = Math.round(size * scale);
    const at = Math.round((size - px) / 2);
    return `<img width="${px}" height="${px}" style="position:absolute;left:${at}px;top:${at}px" src="data:image/svg+xml;base64,${Buffer.from(s).toString('base64')}">`;
  });
  await page.setContent(`<body style="margin:0;background:transparent">${imgs.join('')}</body>`, { waitUntil: 'load' });
  await page.screenshot({ path: fileURLToPath(new URL(`icons/${file}`, pub)), omitBackground: true });
  await page.close();
}
await browser.close();
