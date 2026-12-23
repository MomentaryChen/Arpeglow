import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { staffStep } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import {
  DEFAULT_STAVE_GAP,
  FULL_SCORE_STAVE_GAP,
  STRIP_INNER_PAD,
  STRIP_SCALE,
  grandStaffExtent,
  FOCUS_PADS,
  FOCUS_STAFF_MAX_SCALE,
  focusPxPerSec,
  shortNoteGap,
  staffBoxScale,
  stripExtent,
  stripGeometry,
  type StripGeometry,
} from './staffLayout.ts';

/** C4–C5、C3–C4，音域正常的 C 大調音階 */
const SCALE_TREBLE = [60, 62, 64, 65, 67, 69, 71, 72];
const SCALE_BASS = [48, 50, 52, 53, 55, 57, 59, 60];

/** 改共用函數之前，全譜每一行用的距離（譜線間至少 60，Stave 之間再加 40） */
function legacyFullScore(treble: readonly number[], bass: readonly number[], fifths: number) {
  let above = 0;
  let trebleBelow = 0;
  let bassAbove = 0;
  let below = 0;
  for (const p of treble) {
    const st = staffStep(p, fifths);
    const stemUp = st < 34;
    above = Math.max(above, (stemUp ? st + 7 : st) - 38);
    trebleBelow = Math.max(trebleBelow, 30 - (stemUp ? st : st - 7));
  }
  for (const p of bass) {
    const st = staffStep(p, fifths);
    const stemUp = st < 22;
    bassAbove = Math.max(bassAbove, (stemUp ? st + 7 : st) - 26);
    below = Math.max(below, 18 - (stemUp ? st : st - 7));
  }
  const lineGap = Math.max(60, (Math.max(0, trebleBelow) + Math.max(0, bassAbove)) * 5 + 24);
  return {
    above: Math.max(0, above) * 5 + 8,
    gap: 40 + lineGap,
    below: Math.max(0, below) * 5 + 8,
  };
}

interface Ev {
  start: number;
  dur: number;
  pitches: number[];
}
const ev = (start: number, dur: number, pitches: number[]): Ev => ({ start, dur, pitches });

function noteY(geo: StripGeometry, step: number, staff: 'treble' | 'bass') {
  if (staff === 'treble') return geo.trebleY + 40 - (step - 38) * 5;
  return geo.bassY + 80 + (18 - step) * 5;
}

/** 捲動譜的距離，只看音高（不看和弦的符桿） */
const stripOf = (treble: number[], bass: number[]) => grandStaffExtent(treble, bass, 0, DEFAULT_STAVE_GAP, STRIP_INNER_PAD);

describe('大譜表的垂直空間', () => {
  test('音域正常的 C 大調音階：兩行譜線之間空 70（七個線距），比一行譜本身（40）寬', () => {
    const e = stripOf(SCALE_TREBLE, SCALE_BASS);
    assert.equal(e.gap, DEFAULT_STAVE_GAP);
    const g = stripGeometry(e);
    assert.equal(g.trebleY, 0);
    assert.equal(g.bassY, 110);
    assert.equal(g.numberY, 11);
    assert.equal(g.height, Math.round(240 * STRIP_SCALE));
    assert.ok(g.staffLineYs[5] > g.staffLineYs[4], '兩行譜線沒有疊在一起');
    const opening = (g.staffLineYs[5] - g.staffLineYs[4]) / STRIP_SCALE;
    assert.ok(Math.abs(opening - 70) <= 1, `opening=${opening}`);
  });

  test('很高的音把 above 加大，符頭仍在譜面裡', () => {
    const mid = stripOf(SCALE_TREBLE, SCALE_BASS);
    const high = stripOf([96], []); // C7
    assert.ok(high.above > mid.above);
    const g = stripGeometry(high);
    assert.ok(g.trebleY > 0);
    assert.ok(g.height > Math.round(240 * STRIP_SCALE));
    const y = noteY(g, staffStep(96, 0), 'treble');
    assert.ok(y >= 0, `符頭跑到譜外 y=${y}`);
    assert.ok(y * STRIP_SCALE < g.height);
  });

  test('很低的音把 below 加大，符頭仍在譜面裡', () => {
    const mid = stripOf(SCALE_TREBLE, SCALE_BASS);
    const low = stripOf([], [21]); // A0
    assert.ok(low.below > mid.below);
    const g = stripGeometry(low);
    assert.ok(g.height > Math.round(240 * STRIP_SCALE));
    const y = noteY(g, staffStep(21, 0), 'bass');
    assert.ok(y >= 0);
    assert.ok(y * STRIP_SCALE < g.height, `符頭低過譜面 y=${y} height=${g.height}`);
  });

  test('兩行中間的加線放不下時才把 gap 撐開；中央 C 一條加線維持最小的距離', () => {
    const middleC = stripOf([60], []);
    assert.equal(middleC.gap, DEFAULT_STAVE_GAP);
    // C3 在高音譜底下五條加線，70 單位的縫放不下
    const ledgers = stripOf([48], []);
    assert.ok(ledgers.gap > DEFAULT_STAVE_GAP, `gap=${ledgers.gap}`);
    const wide = stripOf([48], [72]); // 高音譜上的 C3、低音譜上的 C5
    assert.ok(wide.gap > ledgers.gap);
    const g = stripGeometry(wide);
    assert.ok(g.bassY - g.trebleY >= wide.gap);
    assert.ok(g.staffLineYs[5] > g.staffLineYs[4] + 20);
  });

  test('盒子比譜矮時縮小，夠高時維持原尺寸', () => {
    assert.equal(staffBoxScale(400, 276), 1);
    assert.equal(staffBoxScale(276, 276), 1);
    const small = staffBoxScale(180, 276);
    assert.ok(small < 1 && small >= 0.38, `scale=${small}`);
    assert.equal(staffBoxScale(0, 276), 1);
  });

  test('專注版面可以放大，但不超過上限、也不超出盒子', () => {
    assert.equal(staffBoxScale(600, 276), 1);
    const big = staffBoxScale(600, 276, FOCUS_STAFF_MAX_SCALE);
    assert.ok(big > 2 && big * 276 <= 599, `scale=${big}`);
    assert.equal(staffBoxScale(2000, 276, FOCUS_STAFF_MAX_SCALE), FOCUS_STAFF_MAX_SCALE);
    assert.equal(staffBoxScale(280, 276, FOCUS_STAFF_MAX_SCALE), 1);
    const small = staffBoxScale(180, 276, FOCUS_STAFF_MAX_SCALE);
    assert.ok(small < 1 && small >= 0.38, `scale=${small}`);
  });

  test('捲動譜：中間有加線的曲子也比全譜多空 20，不是只有音域正常的曲子才變寬', () => {
    // 右手彈到 F3、左手彈到 E4（常見的流行歌改編）
    const treble = [ev(0, 4, [53, 57])];
    const bass = [ev(0, 4, [57, 64])];
    const strip = stripExtent([{ start: 0, den: 4, treble, bass }], 0);
    const full = grandStaffExtent([53, 57], [57, 64], 0, FULL_SCORE_STAVE_GAP);
    assert.equal(full.gap, 114);
    assert.equal(strip.gap, 134);
  });

  test('捲動譜：和弦、符槓的符桿要的空間另外算', () => {
    const measure = (treble: Ev[], bass: Ev[]) => stripExtent([{ start: 0, den: 4, treble, bass }], 0);
    // C4＋E5：平均在中線下，符桿從 E5（最上面一間）往上 7 級，超出第一條線 6 級
    assert.equal(measure([ev(0, 4, [60, 76])], []).stemAbove, 6 * 5 + 4);
    // 一樣的兩個音分成兩拍：E5 自己符桿朝下，上面不用留
    assert.ok(measure([ev(0, 4, [60]), ev(4, 4, [76])], []).stemAbove! <= 4 + 5);
    // 同一拍的兩個八分音符連成一條符槓，方向一樣，又要留
    assert.equal(measure([ev(0, 2, [60]), ev(2, 2, [76])], []).stemAbove, 6 * 5 + 4);
    // 低音譜反過來：G2＋A3 平均在中線上，符桿朝下
    assert.equal(measure([], [ev(0, 4, [43, 57])]).stemBelow, 7 * 5 + 4);
  });

  test('專注版面：上下的留白讓給兩行中間，加線、指法多的時候照樣撐開', () => {
    const plain = stripOf([67], [48]);
    const normal = stripGeometry(plain);
    const focus = stripGeometry(plain, STRIP_SCALE, FOCUS_PADS);
    assert.ok(focus.height < normal.height - 30, `focus=${focus.height}`);
    // 兩行的距離不變，只有上下變矮；播放線的頭尾都還在譜裡
    assert.equal(focus.bassY - focus.trebleY, normal.bassY - normal.trebleY);
    assert.ok(focus.cursorTop >= 0);
    assert.ok(focus.cursorTop + focus.cursorHeight <= focus.height);
    const inUnits = (g: StripGeometry) => Math.round(g.height / STRIP_SCALE - g.bassBottom);
    assert.equal(inUnits(stripGeometry({ ...plain, below: 90 }, STRIP_SCALE, FOCUS_PADS)), 90);
    // 很長的符桿不把整張譜一直縮小；一般版面照實留
    const stems = { ...plain, stemAbove: 60, stemBelow: 60 };
    assert.equal(stripGeometry(stems, STRIP_SCALE, FOCUS_PADS).trebleTop, 40);
    assert.equal(inUnits(stripGeometry(stems, STRIP_SCALE, FOCUS_PADS)), 36);
    // 指法的數字疊在符桿外面，另外加，不算在上限裡
    assert.equal(stripGeometry({ ...stems, fingerAbove: 23 }, STRIP_SCALE, FOCUS_PADS).trebleTop, 63);
    assert.equal(stripGeometry(stems).trebleTop, 60);
    assert.equal(inUnits(stripGeometry(stems)), 60);
  });

  test('最高的音不會壓到小節號', () => {
    for (const p of [77, 81, 84, 88, 96]) {
      const g = stripGeometry(stripExtent([{ start: 0, den: 4, treble: [ev(0, 4, [p])], bass: [] }], 0), STRIP_SCALE, FOCUS_PADS);
      const headTop = noteY(g, staffStep(p, 0), 'treble') - 5;
      assert.ok(headTop >= g.numberY, `${p}: 符頭 ${headTop}、小節號 ${g.numberY}`);
    }
  });

  test('專注版面的橫向疏密：看得到大約 5–6 拍，密的曲子不讓音符擠在一起', () => {
    // 播放線右邊 550 px、一拍 0.5 秒：每秒 200 px，一拍 100 px
    assert.equal(focusPxPerSec(550, 0.5, 0.25), 200);
    // 十六分音符（0.125 秒）一個接一個：至少 22 px 一個，寧可少看幾拍
    assert.equal(focusPxPerSec(550, 0.5, 0.125), 200);
    assert.equal(focusPxPerSec(550, 0.5, 0.0625), 352);
    assert.equal(focusPxPerSec(0, 0.5, 0), 180);
    assert.equal(shortNoteGap([[0, 0.5, 1, 1.25], [0, 2]]), 0.25);
    assert.equal(shortNoteGap([[0], []]), 0);
    // 一個很快的音不影響整首
    const many = Array.from({ length: 40 }, (_, i) => i * 0.5);
    many.push(many[many.length - 1] + 0.05);
    assert.equal(shortNoteGap([many]), 0.5);
  });

  test('全譜用 100 的最小距離時，和改之前的算法相同', () => {
    const cases = [
      [SCALE_TREBLE, SCALE_BASS],
      [[96], []],
      [[], [21]],
      [[60], []],
      [[53], []],
      [[48], [72]],
      [[], []],
    ] as const;
    for (const [treble, bass] of cases) {
      assert.deepEqual(grandStaffExtent(treble, bass, 0, FULL_SCORE_STAVE_GAP), legacyFullScore(treble, bass, 0));
      assert.deepEqual(grandStaffExtent(treble, bass, 2, FULL_SCORE_STAVE_GAP), legacyFullScore(treble, bass, 2));
    }
  });
});
