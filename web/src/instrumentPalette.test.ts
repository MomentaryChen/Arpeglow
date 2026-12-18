import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { contrast, stagePalette, stageVars, type StageInstrument } from './instrumentPalette';
import type { Theme } from './theme';

const INSTRUMENTS: StageInstrument[] = ['guitar', 'ukulele'];
const THEMES: Theme[] = ['dark', 'light'];

/**
 * 樂器色的字會出現在哪些底色上：TAB 跑道（TabLane 的 bgTop／bgBottom）、和弦名稱方塊與資訊列（chip／--panel）、
 * 光軌帶子（lightTrail.css 的漸層）、頁面底色（指板、和弦圖卡片外）。改了那些底色要一起改這裡。
 */
const BACKGROUNDS: Record<Theme, string[]> = {
  dark: ['#0a0c10', '#0e1118', '#161a22', '#0e1014', '#07080d', '#1d222c'],
  light: ['#fbfbfe', '#eef0f7', '#ffffff', '#f6f7fb', '#f0f1f6'],
};

describe('instrumentPalette', () => {
  for (const inst of INSTRUMENTS) {
    for (const theme of THEMES) {
      test(`${inst} ${theme}: text reads on every stage background (>= 4.5:1)`, () => {
        const p = stagePalette(inst, theme);
        for (const bg of BACKGROUNDS[theme]) {
          const c = contrast(p.text, bg);
          assert.ok(c >= 4.5, `${p.text} on ${bg} = ${c.toFixed(2)}`);
        }
      });
      test(`${inst} ${theme}: text on the accent fill reads (>= 4.5:1)`, () => {
        const p = stagePalette(inst, theme);
        const c = contrast(p.onAccent, p.accent);
        assert.ok(c >= 4.5, `${p.onAccent} on ${p.accent} = ${c.toFixed(2)}`);
      });
      test(`${inst} ${theme}: accent marks stand out from the stage (>= 3:1)`, () => {
        const p = stagePalette(inst, theme);
        for (const bg of BACKGROUNDS[theme]) assert.ok(contrast(p.accent, bg) >= 3, `${p.accent} on ${bg}`);
      });
      test(`${inst} ${theme}: CSS vars come from the same palette`, () => {
        const p = stagePalette(inst, theme);
        const v = stageVars(inst, theme);
        assert.equal(v['--accent'], p.accent);
        assert.equal(v['--accent-text'], p.text);
        assert.equal(v['--accent-soft'], p.soft);
        assert.equal(v['--on-accent'], p.onAccent);
      });
    }
  }

  test('guitar and ukulele look different in both themes', () => {
    for (const theme of THEMES) {
      const g = stagePalette('guitar', theme);
      const u = stagePalette('ukulele', theme);
      for (const k of ['accent', 'text', 'soft', 'hitGlow', 'hitCol', 'targetRing', 'targetHot', 'trailArc'] as const) {
        assert.notEqual(g[k], u[k], `${theme} ${k}`);
      }
    }
  });

  test('approved base colours are unchanged', () => {
    assert.equal(stagePalette('guitar', 'dark').accent, '#f2a541');
    assert.equal(stagePalette('guitar', 'light').text, '#8a5300');
    assert.equal(stagePalette('ukulele', 'dark').accent, '#f4adfa');
    assert.equal(stagePalette('ukulele', 'light').accent, '#9c2a8f');
    assert.equal(stagePalette('ukulele', 'light').text, '#8a1f7e');
  });

  test('derived canvas values are built from the accent', () => {
    const p = stagePalette('guitar', 'dark');
    assert.equal(p.rgb, '242,165,65');
    assert.equal(p.hitGlow, p.rgb);
    assert.equal(p.hitCol, 'rgba(242,165,65,0.07)');
    assert.equal(p.targetHot, '249,210,160');
  });
});
