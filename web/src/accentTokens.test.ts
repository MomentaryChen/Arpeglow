import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { contrast } from './instrumentPalette';

/**
 * 全站色票（styles.css）接在 scoreTokens.css 上：把 var() 一路解到色碼，檢查三種樂器 × 兩個主題的六種樣子，
 * 每一種底色上的字都要看得清楚（4.5:1）。找不到區塊或變數就直接失敗，避免沒對到卻默默通過。
 */
const read = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
const RULES = [...`${read('./scoreTokens.css')}\n${read('./styles.css')}`.matchAll(/(?:^|\n)([^{}@\n][^{}@]*)\{([^{}]*)\}/g)].map((m) => ({
  selectors: m[1].split(',').map((s) => s.trim()),
  body: m[2],
}));

type Vars = Record<string, string>;

/** 依檔案順序疊上每個符合的選擇器 */
function collect(...selectors: string[]): Vars {
  const vars: Vars = {};
  for (const sel of selectors) {
    const rules = RULES.filter((r) => r.selectors.includes(sel));
    assert.ok(rules.length, `找不到選擇器：${sel}`);
    for (const r of rules) for (const d of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[d[1]] = d[2].trim();
  }
  return vars;
}

function hex(vars: Vars, name: string): string {
  let v: string | undefined = vars[name];
  for (let i = 0; i < 5 && v?.startsWith('var('); i++) v = vars[/^var\((--[\w-]+)/.exec(v)![1]];
  assert.match(v ?? '', /^#[0-9a-f]{6}$/i, `${name} 解不到色碼：${v}`);
  return v!;
}

const INSTRUMENTS = ['piano', 'guitar', 'ukulele'] as const;
const THEMES = ['dark', 'light'] as const;
const LIGHT = "[data-theme='light']";

function look(inst: string, theme: string): Vars {
  const app = `.app[data-instrument='${inst}']`;
  const base = [`[data-theme='dark']`, '.app', app];
  return theme === 'dark' ? collect(...base) : collect(...base, LIGHT, `${LIGHT} .app`, `${LIGHT} ${app}`);
}

/** 這些字會出現在紙、淡底、選取底上 */
const TEXT = ['--text', '--muted', '--accent-text', '--link', '--link-hover'];
const SURFACES = ['--bg', '--panel', '--surface-2', '--accent-soft'];

describe('六種樣子的文字對比', () => {
  for (const inst of INSTRUMENTS) {
    for (const theme of THEMES) {
      test(`${inst}・${theme}`, () => {
        const v = look(inst, theme);
        const check = (fg: string, bg: string) => {
          const c = contrast(hex(v, fg), hex(v, bg));
          assert.ok(c >= 4.5, `${inst} ${theme}：${fg} 在 ${bg} 上只有 ${c.toFixed(2)}:1`);
        };
        for (const fg of TEXT) for (const bg of SURFACES) check(fg, bg);
        check('--on-accent', '--accent');
        check('--on-accent', '--accent-hover');
        // 桌面（導覽列、頁尾、練習頁的標題）與樂器色的一條
        check('--sc-ink', '--sc-desk');
        check('--sc-ink', '--sc-desk2');
        check('--sc-bar-fg', '--sc-bar-bg');
        check('--sc-gofg', '--sc-go');
        for (const fg of ['--danger-text', '--ok-text', '--midi-text', '--dl-text', '--lic-text', '--warn-text']) check(fg, '--panel');
      });
    }
  }

  test('三種樂器的主色與桌面都不一樣', () => {
    for (const theme of THEMES)
      for (const name of ['--accent', '--sc-desk']) assert.equal(new Set(INSTRUMENTS.map((i) => hex(look(i, theme), name))).size, 3, `${theme} ${name}`);
  });

  test('管理後台自己一套深色，不接前台的色票', () => {
    const adm = collect('.adm-root');
    assert.equal(adm['--bg'], '#0e1014');
    assert.equal(adm['--accent'], '#7c5cff');
    assert.ok(!Object.values(adm).some((x) => x.includes('--sc-')));
  });
});
