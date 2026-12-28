import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice } from './practice.ts';
import { RhythmPractice } from './rhythm.ts';
import type { Section } from './sections.ts';
import {
  arcPoint,
  currentSection,
  currentShare,
  layoutTrail,
  newlyLit,
  practiceKey,
  practiceStates,
  SECTION_GAP,
  sectionLabel,
  stepVerdict,
  type SlotState,
} from './lightTrail.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });
/** 每 0.5 秒一個音，共 count 個 */
const melody = (count: number) => Array.from({ length: count }, (_, i) => n(60 + (i % 12), i * 0.5));
/** 每 len 秒一段 */
const sectionsOf = (count: number, len: number): Section[] => Array.from({ length: count }, (_, i) => ({ index: i, start: i * len, end: (i + 1) * len }));

describe('arcPoint', () => {
  test('從左下升到右上，起頭平、越往右越翹', () => {
    assert.deepEqual(arcPoint(0), { x: 0, y: 0 });
    assert.deepEqual(arcPoint(1), { x: 1, y: 1 });
    const a = arcPoint(0.25);
    const b = arcPoint(0.75);
    assert.ok(a.y < 0.25 && b.y < 0.75, '在對角線下面');
    assert.ok(b.y - arcPoint(0.5).y > arcPoint(0.5).y - a.y, '後半段升得比較快');
    assert.deepEqual(arcPoint(-1), arcPoint(0));
    assert.deepEqual(arcPoint(2), arcPoint(1));
  });
});

describe('layoutTrail', () => {
  // 4 段、每段 4 秒（8 個音）
  const notes = melody(32);
  const steps = buildSteps(notes, 'both');
  const sections = sectionsOf(4, 4);
  const pending = () => new Array<SlotState>(steps.length).fill('pending');

  test('一組一個位置，依段落分好；正在彈的段放大，彈完的、還沒到的縮小', () => {
    const t = layoutTrail({ steps, sections, states: pending(), current: 1 });
    assert.equal(t.slots.length, 32);
    assert.equal(t.current, 1);
    assert.deepEqual(
      t.sections.map((s) => s.phase),
      ['done', 'current', 'upcoming', 'upcoming'],
    );
    assert.deepEqual(
      t.sections.map((s) => [s.first, s.last, s.total]),
      [
        [0, 7, 8],
        [8, 15, 8],
        [16, 23, 8],
        [24, 31, 8],
      ],
    );
    const w = t.sections.map((s) => s.u1 - s.u0);
    const avail = 1 - SECTION_GAP * 3;
    assert.ok(Math.abs(w[1] - avail * currentShare(4)) < 1e-9);
    // 其餘三段組數一樣，平分剩下的
    assert.ok(Math.abs(w[0] - w[2]) < 1e-9 && Math.abs(w[2] - w[3]) < 1e-9);
    assert.ok(w[1] > 3 * w[0]);
    // 首尾相接（中間留空隙），最後一段剛好到 1
    for (let k = 1; k < 4; k++) assert.ok(Math.abs(t.sections[k].u0 - t.sections[k - 1].u1 - SECTION_GAP) < 1e-9);
    assert.ok(Math.abs(t.sections[3].u1 - 1) < 1e-9);
  });

  test('段內平均排開、照順序往右上，每個位置都在自己的段裡', () => {
    const t = layoutTrail({ steps, sections, states: pending(), current: 2 });
    for (let i = 1; i < t.slots.length; i++) assert.ok(t.slots[i].u > t.slots[i - 1].u);
    for (const s of t.slots) {
      const sec = t.sections[s.section];
      assert.ok(s.u > sec.u0 && s.u < sec.u1);
    }
    const cur = t.slots.filter((s) => s.section === 2);
    const gaps = cur.slice(1).map((s, i) => s.u - cur[i].u);
    for (const g of gaps) assert.ok(Math.abs(g - gaps[0]) < 1e-9);
  });

  test('每段數亮的、漏掉的；狀態照給的', () => {
    const states = pending();
    for (let i = 0; i < 8; i++) states[i] = i === 5 ? 'missed' : 'lit';
    states[8] = 'lit';
    const t = layoutTrail({ steps, sections, states, current: 1 });
    assert.deepEqual([t.sections[0].lit, t.sections[0].missed, t.sections[0].total], [7, 1, 8]);
    assert.deepEqual([t.sections[1].lit, t.sections[1].missed], [1, 0]);
    assert.equal(t.slots[5].state, 'missed');
    assert.equal(t.slots[9].state, 'pending');
  });

  test('整首練完：每段都是 done，沒有放大的段', () => {
    const t = layoutTrail({ steps, sections, states: pending(), current: 4 });
    assert.equal(t.current, -1);
    assert.ok(t.sections.every((s) => s.phase === 'done'));
    const w = t.sections.map((s) => s.u1 - s.u0);
    assert.ok(Math.abs(w[0] - w[3]) < 1e-9);
  });

  test('沒有段落：整首一段、佔滿整條弧', () => {
    const t = layoutTrail({ steps, sections: [], states: pending(), current: 0 });
    assert.equal(t.sections.length, 1);
    assert.equal(t.sections[0].phase, 'current');
    assert.deepEqual([t.sections[0].u0, t.sections[0].u1], [0, 1]);
    assert.equal(t.slots.length, 32);
  });

  test('只有兩段：正在彈的佔得比較多', () => {
    const t = layoutTrail({ steps, sections: sectionsOf(2, 8), states: pending(), current: 0 });
    assert.ok(Math.abs(t.sections[0].u1 - t.sections[0].u0 - (1 - SECTION_GAP) * currentShare(2)) < 1e-9);
  });

  test('給 share：正在彈的段照給的比例（窄螢幕放大）', () => {
    const t = layoutTrail({ steps, sections, states: pending(), current: 1, share: 0.75 });
    assert.ok(Math.abs(t.sections[1].u1 - t.sections[1].u0 - (1 - SECTION_GAP * 3) * 0.75) < 1e-9);
  });

  test('沒有組的段也留一點位置，不會長度 0', () => {
    const few = buildSteps([n(60, 0), n(62, 9)], 'both');
    const t = layoutTrail({ steps: few, sections: sectionsOf(3, 4), states: ['pending', 'pending'], current: 0 });
    assert.equal(t.sections[1].total, 0);
    assert.ok(t.sections[1].u1 > t.sections[1].u0);
    assert.equal(t.sections[1].first, -1);
  });

  test('長曲子：48 段、上千組也排得出來，位置都在 0–1 之間', () => {
    const long = buildSteps(melody(2000), 'both');
    const secs = sectionsOf(48, 1000 / 48 + 1e-6);
    const states = new Array<SlotState>(long.length).fill('lit');
    const t = layoutTrail({ steps: long, sections: secs, states, current: 20 });
    assert.equal(t.slots.length, 2000);
    assert.ok(t.slots.every((s) => s.u >= 0 && s.u <= 1));
    assert.equal(
      t.sections.reduce((a, s) => a + s.total, 0),
      2000,
    );
  });
});

describe('sectionLabel', () => {
  const steps = buildSteps(melody(32), 'both');
  const sections = sectionsOf(4, 4);
  const lay = (states: SlotState[], current: number) => layoutTrail({ steps, sections, states, current });

  test('彈完的段：亮的／練到的組', () => {
    const states = new Array<SlotState>(32).fill('pending');
    for (let i = 0; i < 8; i++) states[i] = i === 5 ? 'missed' : 'lit';
    const t = lay(states, 1);
    assert.deepEqual(sectionLabel(t.sections[0], true), { kind: 'done', params: { n: 1, lit: 7, tried: 8 } });
    assert.deepEqual(sectionLabel(t.sections[1], true), { kind: 'current', params: { n: 2, practicing: true } });
    assert.deepEqual(sectionLabel(t.sections[2], true), { kind: 'plain', params: { n: 3 } });
  });

  test('只是播放、或拖過去沒練到的段：不寫數字（不是 0／8）', () => {
    const t = lay(new Array<SlotState>(32).fill('pending'), 2);
    assert.equal(sectionLabel(t.sections[0], false).kind, 'plain');
    assert.equal(sectionLabel(t.sections[1], true).kind, 'plain');
    assert.deepEqual(sectionLabel(t.sections[2], false), { kind: 'current', params: { n: 3, practicing: false } });
  });

  test('從段落中間開始練：分母只算練到的組', () => {
    const states = new Array<SlotState>(32).fill('pending');
    for (let i = 3; i < 8; i++) states[i] = 'lit';
    assert.deepEqual(sectionLabel(lay(states, 1).sections[0], true), { kind: 'done', params: { n: 1, lit: 5, tried: 5 } });
  });
});

describe('practiceStates：等待模式', () => {
  test('從開始的那一組到 idx 前一組是亮的，之前沒練到的是 pending', () => {
    const notes = melody(6);
    const p = new Practice(buildSteps(notes, 'both'), 'both', notes);
    p.seek(1); // 從第 2 組開始
    p.press(notes[2].pitch, 0);
    p.press(notes[3].pitch, 10);
    assert.deepEqual(practiceStates(p, 6), ['pending', 'pending', 'lit', 'lit', 'pending', 'pending']);
    assert.equal(stepVerdict(p, 2), null);
  });

  test('沒有練習：全部 pending', () => {
    assert.deepEqual(practiceStates(null, 3), ['pending', 'pending', 'pending']);
  });
});

describe('practiceStates：節奏模式', () => {
  const notes = melody(5);
  const make = () => {
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes);
    p.seek(0);
    return p;
  };

  test('準、早、晚都亮；漏彈是 missed；還沒判是 pending', () => {
    const p = make();
    p.play(notes[0].pitch, 0.01); // 準
    p.play(notes[1].pitch, 0.5 + 0.15); // 晚
    // 第 3 組沒彈，配對範圍過了
    p.poll(1.0 + 0.4);
    p.play(notes[3].pitch, 1.5 - 0.12); // 早
    assert.equal(p.result(2)?.verdict, 'missed');
    assert.deepEqual(practiceStates(p, 5), ['lit', 'lit', 'missed', 'lit', 'pending']);
    assert.equal(stepVerdict(p, 1), 'late');
    assert.equal(stepVerdict(p, 3), 'early');
    assert.equal(stepVerdict(p, 4), null);
  });

  test('拖到中間開始：前面的組沒練到，是 pending 不是漏掉', () => {
    const p = make();
    p.seek(1);
    p.play(notes[2].pitch, 1.0);
    assert.deepEqual(practiceStates(p, 5), ['pending', 'pending', 'lit', 'pending', 'pending']);
  });

  test('practiceKey：每判一組就變，沒判不變', () => {
    const p = make();
    const k0 = practiceKey(p);
    assert.deepEqual(practiceKey(p), k0);
    p.play(notes[0].pitch, 0);
    assert.notDeepEqual(practiceKey(p), k0);
  });
});

describe('practiceKey：等待模式', () => {
  test('idx 或這一輪的起點變了才變', () => {
    const notes = melody(4);
    const p = new Practice(buildSteps(notes, 'both'), 'both', notes);
    p.seek(0);
    const k0 = practiceKey(p);
    p.press(61, 0); // 錯音：idx 不變
    assert.deepEqual(practiceKey(p), k0);
    p.press(60, 0);
    const k1 = practiceKey(p);
    assert.notDeepEqual(k1, k0);
    p.seek(0.5); // 起點變了，idx 一樣是 1
    assert.equal(p.idx, 1);
    assert.notDeepEqual(practiceKey(p), k1);
  });
});

describe('currentSection', () => {
  const sections = sectionsOf(3, 2);
  test('有練習：看等你彈的那一組；練完是段數', () => {
    const notes = melody(12); // 0–5.5 秒
    const p = new Practice(buildSteps(notes, 'both'), 'both', notes);
    p.seek(2.5);
    assert.equal(currentSection(sections, p, 0), 1);
    p.seek(99);
    assert.equal(currentSection(sections, p, 0), 3);
  });
  test('沒有練習：看播放位置', () => {
    assert.equal(currentSection(sections, null, 4.2), 2);
    assert.equal(currentSection(sections, null, 0), 0);
  });
  test('沒有段落：0，練完是 1（整首一段彈完）', () => {
    assert.equal(currentSection([], null, 3), 0);
    const notes = melody(2);
    const p = new Practice(buildSteps(notes, 'both'), 'both', notes);
    p.seek(99);
    assert.equal(currentSection([], p, 0), 1);
    assert.ok(layoutTrail({ steps: p.steps, sections: [], states: ['lit', 'lit'], current: 1 }).sections.every((s) => s.phase === 'done'));
  });
});

describe('newlyLit', () => {
  test('剛亮的組', () => {
    assert.deepEqual(newlyLit(['lit', 'pending', 'pending'], ['lit', 'lit', 'pending']), [1]);
    assert.deepEqual(newlyLit(['pending', 'missed'], ['pending', 'missed']), []);
  });
  test('一次亮太多、長度不同或沒有上一次：不飛', () => {
    const prev = new Array<SlotState>(10).fill('pending');
    assert.deepEqual(newlyLit(prev, new Array<SlotState>(10).fill('lit')), []);
    assert.deepEqual(newlyLit(null, ['lit']), []);
    assert.deepEqual(newlyLit(['pending'], ['lit', 'lit']), []);
  });
});
