import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { contrast, dotVars, neutralDot, stagePalette, stageVars, type StageInstrument } from './instrumentPalette';
import type { Theme } from './theme';

const INSTRUMENTS: StageInstrument[] = ['guitar', 'ukulele'];
const THEMES: Theme[] = ['dark', 'light'];

/**
 * 樂器色的字會出現在哪些底色上：TAB 跑道（TabLane 的 bgTop／bgBottom）、和弦名稱方塊與資訊列（chip／--panel）、
 * 光軌帶子（lightTrail.css 的漸層）、頁面底色（指板、和弦圖卡片外）。改了那些底色要一起改這裡。
 */
const BACKGROUNDS: Record<Theme, string[]> = {
  dark: ['#0a0c10', '#0e1118', '#161a22', '#0e1014', '#07080d', '#1d222c', '#141e33', '#2e3241', '#30314b'],
  light: ['#fbfbfe', '#eef0f7', '#ffffff', '#f6f7fb', '#f0f1f6', '#fbfcfe', '#f8eee7', '#fcebf4'],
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

  for (const theme of THEMES) {
    test(`neutral dot ${theme}: finger number on the fill reads (>= 4.5:1)`, () => {
      const d = neutralDot(theme);
      const c = contrast(d.text, d.fill);
      assert.ok(c >= 4.5, `${d.text} on ${d.fill} = ${c.toFixed(2)}`);
    });
    test(`neutral dot ${theme}: fill stands out from the fretboard / diagram (>= 3:1)`, () => {
      const d = neutralDot(theme);
      for (const bg of BACKGROUNDS[theme]) assert.ok(contrast(d.fill, bg) >= 3, `${d.fill} on ${bg}`);
    });
    test(`neutral dot ${theme}: the next ghost's number (fill colour, no fill under it) reads on the cell (>= 4.5:1)`, () => {
      const d = neutralDot(theme);
      const cell = theme === 'dark' ? '#1d222c' : '#f0f1f6'; // --surface-2
      assert.ok(contrast(d.fill, cell) >= 4.5, `${d.fill} on ${cell}`);
    });
    test(`neutral dot ${theme}: same for guitar and ukulele, and not an instrument or finger colour`, () => {
      const g = stageVars('guitar', theme);
      const u = stageVars('ukulele', theme);
      assert.equal(g['--stage-dot'], u['--stage-dot']);
      assert.equal(g['--on-stage-dot'], u['--on-stage-dot']);
      assert.deepEqual(dotVars(theme), { '--stage-dot': neutralDot(theme).fill, '--on-stage-dot': neutralDot(theme).text });
      const taken = ['#2ee4ff', '#6d92ff', '#b06cff', '#ff5d86', ...INSTRUMENTS.map((i) => stagePalette(i, theme).accent)];
      assert.ok(!taken.includes(neutralDot(theme).fill));
    });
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

  test('base colours are the --sc-inst of scoreTokens.css', () => {
    const css = readFileSync(fileURLToPath(new URL('./scoreTokens.css', import.meta.url)), 'utf8');
    for (const inst of INSTRUMENTS) {
      for (const theme of THEMES) {
        const sel = `${theme === 'light' ? "[data-theme='light'] " : '\n'}.app[data-instrument='${inst}']`;
        const at = css.replace(/\r\n/g, '\n').indexOf(sel);
        assert.ok(at >= 0, sel);
        const value = /--sc-inst:\s*(#[0-9a-f]{6})/.exec(css.replace(/\r\n/g, '\n').slice(at))?.[1];
        assert.equal(stagePalette(inst, theme).accent, value, `${inst} ${theme}`);
      }
    }
  });

  test('approved base colours are unchanged', () => {
    assert.equal(stagePalette('guitar', 'dark').accent, '#e9a95c');
    assert.equal(stagePalette('guitar', 'light').text, '#8a4b12');
    assert.equal(stagePalette('ukulele', 'dark').accent, '#f2a0d2');
    assert.equal(stagePalette('ukulele', 'light').accent, '#9c2a78');
    assert.equal(stagePalette('ukulele', 'light').text, '#9c2a78');
  });

  test('derived canvas values are built from the accent', () => {
    const p = stagePalette('guitar', 'dark');
    assert.equal(p.rgb, '233,169,92');
    assert.equal(p.hitGlow, p.rgb);
    assert.equal(p.hitCol, 'rgba(233,169,92,0.07)');
    assert.equal(p.targetHot, '244,212,174');
  });
});
