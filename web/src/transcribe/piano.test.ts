import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { samplePlayback, sampleList, sampleTrim, type PianoSamples } from './piano.ts';

/** 假的鋼琴：每個取樣點都有，長度照 sampleTrim（C6 以上用 4 秒代表原始檔本身的長度） */
function fakePiano(): PianoSamples {
  return {
    samples: sampleList().map(({ pitch }) => {
      const { maxSec } = sampleTrim(pitch);
      const duration = pitch >= 84 ? 4 : maxSec;
      return { pitch, offset: 0.01, buffer: { duration } as AudioBuffer };
    }),
  };
}

test('取樣長度依音區分級：低音區最長，高音區最短，淡出比長度短', () => {
  const low = sampleTrim(21); // A0
  const mid = sampleTrim(60); // C4
  const high = sampleTrim(96); // C7
  assert.ok(low.maxSec > mid.maxSec);
  assert.ok(mid.maxSec >= high.maxSec);
  assert.ok(low.maxSec >= 12, '低音區踩踏板要能響十秒以上');
  for (const { pitch } of sampleList()) {
    const { maxSec, fadeSec } = sampleTrim(pitch);
    assert.ok(fadeSec > 0 && fadeSec < maxSec, `${pitch}`);
    assert.ok(maxSec > 5, `${pitch}: 不能比以前的 5 秒還短`);
  }
});

test('分級邊界：A2 屬低音區，C3 起屬中音區，C6 起屬高音區', () => {
  assert.deepEqual(sampleTrim(45), sampleTrim(21));
  assert.deepEqual(sampleTrim(48), sampleTrim(81));
  assert.notDeepEqual(sampleTrim(45), sampleTrim(48));
  assert.notDeepEqual(sampleTrim(81), sampleTrim(84));
});

test('repo 裡的取樣檔都在，長度符合 sampleTrim（48 kbps CBR：bytes × 8 / 48000 ≈ 秒數）', () => {
  const dir = fileURLToPath(new URL('../../public/samples/piano/', import.meta.url));
  for (const { pitch, file } of sampleList()) {
    const sec = (statSync(dir + file).size * 8) / 48000;
    const { maxSec } = sampleTrim(pitch);
    assert.ok(sec <= maxSec + 0.3, `${file}: 約 ${sec.toFixed(1)} 秒，超過 ${maxSec}`);
    // C6 以上原始檔本身就只有 4～7 秒；A5 以下至少 10 秒（Fs5、A5 的原始檔不到 12 秒）
    assert.ok(sec >= (pitch < 84 ? 10 : 3.5), `${file}: 約 ${sec.toFixed(1)} 秒`);
  }
});

test('0.5× 播放：音符按住的牆鐘時間加倍，但取樣仍從頭以原速播，不會因 held 變長而不出聲', () => {
  const piano = fakePiano();
  // 4 秒的音，0.5× 時按住 8 秒：從頭開始播，低音區（14 秒）與中音區（12 秒）的取樣都夠長
  const held = 4 / 0.5;
  for (const pitch of [36, 60, 72]) {
    const p = samplePlayback(piano, pitch, 0);
    assert.ok(p);
    assert.equal(p.sample.pitch, pitch);
    assert.equal(p.rate, 1);
    assert.equal(p.at, 0.01);
    assert.ok(p.sample.buffer.duration - p.at > held, `${pitch}: 取樣比按住的時間長`);
  }
});

test('從長音中間開始播（跳轉）：offset 是已經按下的秒數，接著取樣對應位置播', () => {
  const piano = fakePiano();
  const p = samplePlayback(piano, 60, 9); // C4 已經按了 9 秒，取樣 12 秒還沒播完（以前 5 秒的取樣這裡已經沒聲）
  assert.ok(p);
  assert.ok(Math.abs(p.at - 9.01) < 1e-9);
  assert.equal(samplePlayback(piano, 60, 12), null);
});

test('長踏板：超過取樣長度的位置回傳 null（取樣已自然衰減完）', () => {
  const piano = fakePiano();
  assert.ok(samplePlayback(piano, 21, 13)); // A0 踩踏板 13 秒仍有聲
  assert.equal(samplePlayback(piano, 21, 14), null);
  assert.equal(samplePlayback(piano, 96, 4), null); // C7 4 秒就衰減完
});

test('變速補音高：取樣以 rate 播放，位置跟著換算', () => {
  const piano = fakePiano();
  const p = samplePlayback(piano, 61, 2); // C#4 用 C4 升一個半音
  assert.ok(p);
  assert.equal(p.sample.pitch, 60);
  assert.ok(Math.abs(p.rate - 2 ** (1 / 12)) < 1e-12);
  assert.ok(Math.abs(p.at - (0.01 + 2 * p.rate)) < 1e-9);
});
