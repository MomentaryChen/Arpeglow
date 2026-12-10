import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameBudget, LABEL_SIZES, LABEL_VPAD, SpriteCache, firstSounding, fxLevel, glowKey, glowRadius, pickLabelSize, quantizeBlur } from './waterfallFx';

test('fxLevel：預設全特效，簡潔或自動降級時不放火花、不畫柔光', () => {
  const full = fxLevel('auto', false, false);
  assert.equal(full.quality, 'full');
  assert.ok(full.sparks && full.flashes && full.glow && full.pulse);
  assert.equal(full.maxDpr, 2);

  for (const lv of [fxLevel('simple', false, false), fxLevel('auto', true, false)]) {
    assert.equal(lv.quality, 'simple');
    assert.ok(!lv.sparks && !lv.flashes && !lv.glow);
    assert.ok(lv.maxDpr < 2);
  }
  // 使用者自己選了全特效：自動降級不算數
  assert.equal(fxLevel('full', true, false).quality, 'full');
});

test('fxLevel：減少動態效果時不放火花、閃光，也不呼吸', () => {
  for (const pref of ['auto', 'full', 'simple'] as const) {
    const lv = fxLevel(pref, false, true);
    assert.ok(!lv.sparks && !lv.flashes && !lv.pulse);
  }
  assert.ok(fxLevel('full', false, true).glow, '光暈是靜的，照樣畫');
});

/** 每 gap ms 畫一格，畫 ms 那麼久；回傳第幾格決定降級（沒降級是 -1） */
function run(b: FrameBudget, gap: number, ms: number, start = 1000) {
  let t = start;
  for (let i = 0; t < start + ms; i++) {
    if (b.frame(t)) return i;
    t += gap;
  }
  return -1;
}

test('FrameBudget：60fps 不降級', () => {
  const b = new FrameBudget();
  assert.equal(run(b, 16.7, 10_000), -1);
  assert.equal(b.degraded, false);
});

test('FrameBudget：連續兩秒一格 30 ms 才降級，而且只回報一次', () => {
  const b = new FrameBudget();
  const i = run(b, 30, 5000);
  assert.ok(i > 0);
  assert.ok(i * 30 >= 1900 && i * 30 <= 2100, `第 ${i} 格`);
  assert.equal(b.degraded, true);
  assert.equal(run(b, 30, 5000, 10_000), -1, '降級之後不再回 true');
});

test('FrameBudget：慢一秒又恢復不算（要連續兩個窗）', () => {
  const b = new FrameBudget();
  assert.equal(run(b, 30, 1000), -1);
  assert.equal(run(b, 16, 1000, 2020), -1);
  assert.equal(run(b, 30, 1000, 3040), -1);
  assert.equal(b.degraded, false);
});

test('FrameBudget：暫停、拖進度條的長間隔不算進平均', () => {
  const b = new FrameBudget();
  // 每秒畫一次（停著時偶爾按鍵）：間隔都超過 250 ms，永遠不降級
  assert.equal(run(b, 1000, 20_000), -1);
  // 一格 120 ms 的超慢裝置還是會降級
  assert.ok(run(new FrameBudget(), 120, 5000) > 0);
});

test('FrameBudget：一格要好幾百 ms 的裝置也會降級（以前超過 250 ms 的間隔全被丟掉，永遠湊不滿一個窗）', () => {
  // CPU 降速 + 機器忙時量到的樣子：長短交錯，大部分超過 250 ms
  const b = new FrameBudget();
  let t = 1000;
  let at = -1;
  for (let i = 0; i < 40 && at < 0; i++) {
    t += i % 2 ? 120 : 420;
    if (b.frame(t)) at = i;
  }
  assert.ok(at > 0, '要降級');
  assert.ok(t - 1000 <= 2600, `${t - 1000} ms 才降級`);
});

test('FrameBudget：60fps 偶爾卡一下（一秒一次 600 ms）不降級', () => {
  const b = new FrameBudget();
  let t = 1000;
  for (let i = 0; i < 600; i++) {
    t += i % 25 === 24 ? 600 : 16.7;
    assert.equal(b.frame(t), false, `第 ${i} 格`);
  }
  assert.equal(b.degraded, false);
});

test('FrameBudget：中位數剛好在門檻上下', () => {
  assert.equal(run(new FrameBudget(), 19, 10_000), -1);
  assert.ok(run(new FrameBudget(), 22, 10_000) > 0);
});

test('FrameBudget：pause() 之後下一格不跟上一格算間隔', () => {
  const b = new FrameBudget();
  // 每 80 ms 一格、每格之間都斷開（停著拖進度條）：永遠不降級
  let t = 1000;
  for (let i = 0; i < 100; i++, t += 80) {
    b.pause();
    assert.equal(b.frame(t), false);
  }
  assert.equal(b.degraded, false);
});

test('glowRadius：最多 5 px，窄的是寬度一半', () => {
  assert.equal(glowRadius(24), 5);
  assert.equal(glowRadius(6), 3);
  assert.equal(glowRadius(6.4), 3);
});

test('quantizeBlur 與 glowKey：呼吸的光暈只有幾檔，寬度量化到 1 px', () => {
  const levels = new Set<number>();
  for (let b = 8; b <= 24; b += 0.1) levels.add(quantizeBlur(b));
  assert.deepEqual([...levels].sort((a, b) => a - b), [8, 12, 16, 20, 24]);
  assert.equal(glowKey('1,2,3', 24.4, 16, 2), glowKey('1,2,3', 23.6, 16, 2));
  assert.notEqual(glowKey('1,2,3', 24, 16, 2), glowKey('1,2,3', 24, 16, 3));
  assert.notEqual(glowKey('1,2,3', 24, 16, 2), glowKey('3,2,1', 24, 16, 2));
});

test('SpriteCache：同一個 key 只做一次，滿了整批清掉', () => {
  const c = new SpriteCache<number>(3);
  let made = 0;
  const make = () => ++made;
  c.get('a', make);
  c.get('a', make);
  assert.equal(made, 1);
  c.get('b', make);
  c.get('c', make);
  assert.equal(c.size, 3);
  c.get('d', make);
  assert.equal(c.size, 1);
  c.clear();
  assert.equal(c.size, 0);
});

test('firstSounding：跳過已經結束的音，長音不會被漏掉', () => {
  const notes = [
    { start: 0, duration: 10 }, // 長音，一直到 10
    { start: 1, duration: 0.5 },
    { start: 2, duration: 0.5 },
    { start: 5, duration: 1 },
    { start: 8, duration: 1 },
  ];
  assert.equal(firstSounding(notes, 0), 0);
  assert.equal(firstSounding(notes, 6), 0, '第 0 個長音還在響');
  assert.equal(firstSounding(notes, 10), 5, '全部結束');
  const short = [
    { start: 0, duration: 1 },
    { start: 1, duration: 1 },
    { start: 2, duration: 1 },
    { start: 3, duration: 1 },
  ];
  assert.equal(firstSounding(short, 2.5), 2);
  assert.equal(firstSounding(short, 2), 2, '剛好結束的不算');
  assert.equal(firstSounding([], 3), 0);
  // 每個留下的音都和逐一檢查的結果一致
  for (let pos = 0; pos <= 11; pos += 0.25) {
    const i = firstSounding(notes, pos);
    for (let k = 0; k < i; k++) assert.ok(notes[k].start + notes[k].duration <= pos);
  }
});

test('pickLabelSize：先用 10 px，放不下換 8 px，都放不下（太窄或太短）就不標', () => {
  // 「C」10 px 寬 8、8 px 寬 7；「Sol♯」10 px 寬 24、8 px 寬 19
  const c = [8, 7];
  const solSharp = [24, 19];
  assert.equal(pickLabelSize(20, 40, c), 0); // 白鍵寬的音
  assert.equal(pickLabelSize(9.5, 40, c), 1); // 窄：換小字
  assert.equal(pickLabelSize(8, 40, c), -1); // 太窄
  assert.equal(pickLabelSize(20, LABEL_SIZES[0] + LABEL_VPAD, c), 0);
  assert.equal(pickLabelSize(20, LABEL_SIZES[0] + LABEL_VPAD - 1, c), 1); // 短一點：小字
  assert.equal(pickLabelSize(20, LABEL_SIZES[1] + LABEL_VPAD - 1, c), -1); // 太短
  assert.equal(pickLabelSize(13, 60, solSharp), -1); // 黑鍵寬的音放不下長唱名
  assert.equal(pickLabelSize(23, 60, solSharp), 1);
});
