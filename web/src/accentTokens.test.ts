import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// 直接讀 styles.css 的色票區塊，檢查吉他（琥珀）與烏克麗麗（扶桑花紫）的主色在兩個主題都看得清楚
const css = readFileSync(fileURLToPath(new URL('./styles.css', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');

/** 取出「選擇器 { ... }」裡的 CSS 變數；找不到區塊就直接失敗，避免正規式沒對到卻默默通過。
 *  深色主題的選擇器有好幾行，用 prefix 只比對開頭 */
function block(selector: string, prefix = false): Record<string, string> {
  const start = css.indexOf(prefix ? selector : `${selector} {`);
  assert.ok(start >= 0, `找不到區塊：${selector}`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  assert.ok(m, `不是 6 位數色碼：${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const dark = block(":root,\n[data-theme='dark'],", true);
const light = block("[data-theme='light']");

const CASES = [
  { name: '吉他・深色', theme: dark, sel: ".app[data-mode='chords']" },
  { name: '吉他・淺色', theme: light, sel: "[data-theme='light'] .app[data-mode='chords']" },
  { name: '烏克麗麗・深色', theme: dark, sel: ".app[data-mode='chords'][data-instrument='ukulele']" },
  { name: '烏克麗麗・淺色', theme: light, sel: "[data-theme='light'] .app[data-mode='chords'][data-instrument='ukulele']" },
];

describe('和弦模式樂器主色對比', () => {
  for (const c of CASES) {
    test(c.name, () => {
      const t = block(c.sel);
      for (const bg of ['--bg', '--panel', '--surface-2']) {
        const ratio = contrast(t['--accent-text'], c.theme[bg]);
        assert.ok(ratio >= 4.5, `${c.name} --accent-text 在 ${bg} 上只有 ${ratio.toFixed(2)}:1`);
      }
      const onAccent = contrast(t['--on-accent'], t['--accent']);
      assert.ok(onAccent >= 4.5, `${c.name} --on-accent 在 --accent 上只有 ${onAccent.toFixed(2)}:1`);
    });
  }

  test('吉他與烏克麗麗的主色不一樣', () => {
    assert.notEqual(block(CASES[0].sel)['--accent'], block(CASES[2].sel)['--accent']);
    assert.notEqual(block(CASES[1].sel)['--accent'], block(CASES[3].sel)['--accent']);
  });

  test('烏克麗麗區塊寫在和弦模式區塊之後（同主題下才蓋得過去）', () => {
    assert.ok(css.indexOf(`${CASES[3].sel} {`) > css.indexOf(`${CASES[1].sel} {`));
    assert.ok(css.indexOf(`${CASES[2].sel} {`) > css.indexOf(`${CASES[0].sel} {`));
  });
});
