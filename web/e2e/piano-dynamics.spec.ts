/**
 * 力度回饋：練完後看彈得多大聲、平不平均（假琴 ?midimock 送不同的 velocity）。一律無視窗。
 * 等待模式彈對就往下走，不必等播放，所以整首一次送完；節奏模式用 __rhythmClock 指定 timeStamp（同 piano-take-compare）。
 */
import tonejs from '@tonejs/midi';
import type { Page } from '@playwright/test';
import {
  closeSettings,
  connectMockPiano,
  expect,
  learnButton,
  leavePractice,
  mockPianoApi,
  openLibrary,
  openMidiFile,
  openSettings,
  practiceStage,
  sendMock,
  startAsPiano,
  test,
  testButton,
} from './piano-helpers';

const { Midi } = tonejs;
const SHOTS = process.env.SHOTS;

interface Hit {
  sec: number;
  pitch: number;
  bar: number;
  left: boolean;
}
/** 4/4，一小節 bar 秒：右手每拍一個音，左手第一、三拍 */
function hits(bars: number, barSec: number): Hit[] {
  const out: Hit[] = [];
  for (let bar = 0; bar < bars; bar++)
    for (let beat = 0; beat < 4; beat++) {
      const sec = (bar + beat / 4) * barSec;
      if (beat % 2 === 0) out.push({ sec, pitch: 43 + beat, bar, left: true });
      out.push({ sec, pitch: 67 + ((bar + beat) % 5), bar, left: false });
    }
  return out;
}

/** vel：檔案裡的力度（1–127） */
function fixture(song: Hit[], bpm: number, vel: (h: Hit) => number): Buffer {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4], measures: 0 });
  for (const left of [false, true]) {
    const track = midi.addTrack();
    track.name = left ? 'Left' : 'Right';
    for (const h of song) if (h.left === left) track.addNote({ midi: h.pitch, time: h.sec, duration: 0.2, velocity: vel(h) / 127 });
  }
  return Buffer.from(midi.toArray());
}

const SONG = hits(8, 2);
const flatFile = fixture(SONG, 120, () => 80);
const dynamics = (page: Page) => page.getByTestId('dynamics');
const result = (page: Page) => page.locator('.practice-result');

async function openSong(page: Page, buffer: Buffer) {
  await openLibrary(page, '/midi?midimock');
  await openMidiFile(page, { name: 'dyn.mid', buffer });
  await connectMockPiano(page);
}

async function playAll(page: Page, song: Hit[], vel: (h: Hit) => number) {
  await learnButton(page).click();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
  await page.evaluate(
    (notes) => {
      const { midiMock } = window as unknown as { midiMock: { send(d: number[]): void } };
      for (const [pitch, v] of notes) {
        midiMock.send([0x90, pitch, v]);
        midiMock.send([0x80, pitch, 0]);
      }
    },
    song.map((h) => [h.pitch, vel(h)]),
  );
  await expect(result(page)).toContainText('練習完成');
}

test.beforeEach(async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
});

test('平的檔案：說平均度、兩手和特別大聲的小節，不跟原曲比；看對照有力度；點小節就循環那裡', async ({ page }) => {
  await openSong(page, flatFile);
  await playAll(page, SONG, (h) => (h.left ? 90 : 60) + (h.bar === 2 ? 30 : 0) + (h.pitch % 3));
  const dyn = dynamics(page);
  await expect(dyn).toHaveAttribute('data-compared', '0');
  await expect(dyn).toContainText('沒有跟原曲比');
  await expect(dyn).toContainText('左手比較大聲');
  await expect(dyn).toContainText('很平均');
  // 成績照舊
  await expect(result(page)).toContainText('100%');

  await result(page).getByRole('button', { name: '看對照' }).click();
  await expect(result(page).locator('.take-view')).toHaveAttribute('data-dynamics', String(SONG.length));
  if (SHOTS) {
    await result(page).locator('.take-scroll').screenshot({ path: `${SHOTS}/dyn-flat.png` });
    await page.setViewportSize({ width: 375, height: 740 });
    await page.screenshot({ path: `${SHOTS}/dyn-flat-375.png` });
  }

  await dyn.getByRole('button', { name: '第 3 小節 比較大聲' }).click();
  await expect(result(page)).toHaveCount(0);
  await expect(practiceStage(page)).toContainText('循環第 3 小節');
});

test('檔案有強弱：跟原曲比整體和小節', async ({ page }) => {
  await openSong(page, fixture(SONG, 120, (h) => 40 + h.bar * 8));
  await playAll(page, SONG, (h) => 90 + (h.pitch % 3));
  const dyn = dynamics(page);
  await expect(dyn).toHaveAttribute('data-compared', '1');
  await expect(dyn).toContainText('比原曲大聲');
  await expect(dyn).toContainText('強弱跟原曲不一樣的小節');
  await expect(dyn.getByRole('button', { name: /^第 1.*比較大聲/ })).toBeVisible();
  await expect(dyn.getByRole('button', { name: /8 小節 比較小聲/ })).toBeVisible();
  if (SHOTS) {
    await result(page).getByRole('button', { name: '看對照' }).click();
    await result(page).locator('.take-scroll').screenshot({ path: `${SHOTS}/dyn-score.png` });
  }
});

test('琴每個音都送同一個力度：說琴沒有回報，不說彈得平均', async ({ page }) => {
  await openSong(page, flatFile);
  await playAll(page, SONG, () => 64);
  await expect(dynamics(page)).toHaveAttribute('data-kind', 'fixed');
  await expect(dynamics(page)).toContainText('都是 64');
  await expect(dynamics(page)).not.toContainText('平均度');
});

test('有用螢幕上的琴鍵彈：不顯示力度', async ({ page }) => {
  await openSong(page, flatFile);
  await learnButton(page).click();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
  // 電腦鍵盤彈一個音（A = C），跟螢幕琴鍵同一條路；其他用假琴
  await page.keyboard.press('a');
  await expect(practiceStage(page).locator('.trial-badge')).toBeVisible();
  for (const h of SONG) await sendMock(page, [0x90, h.pitch, 50 + (h.pitch % 7) * 5]);
  await expect(result(page)).toContainText('練習完成');
  await expect(result(page).getByRole('button', { name: '看對照' })).toBeVisible();
  await expect(dynamics(page)).toHaveCount(0);
});

test('設定的「畫面」可以關掉力度回饋，重新整理還記得', async ({ page }) => {
  await openSong(page, flatFile);
  const box = (await openSettings(page, '畫面')).getByLabel('力度回饋');
  await expect(box).toBeChecked();
  await box.uncheck();
  await closeSettings(page);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.dynamicsFeedback'))).toBe('0');
  await playAll(page, SONG, (h) => 60 + (h.pitch % 7) * 5);
  await expect(result(page).getByRole('button', { name: '看對照' })).toBeVisible();
  await expect(dynamics(page)).toHaveCount(0);
  await leavePractice(page);
  await page.reload();
  await page.getByTestId('continue-song').click();
  await expect((await openSettings(page, '畫面')).getByLabel('力度回饋')).not.toBeChecked();
});

test('節奏模式練完也有力度回饋', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.pianoLatency', JSON.stringify({ ms: 0, spreadMs: 0, used: 8, at: 1 })));
  const song = hits(4, 1);
  await openSong(page, fixture(song, 240, () => 100));
  await testButton(page).click();
  await expect(practiceStage(page)).toContainText('考（節奏）');
  await page.evaluate(
    async (notes) => {
      const w = window as unknown as { __rhythmClock: { songToPerf(sec: number): number | null }; midiMock: { send(d: number[], ts?: number): void } };
      for (const [pitch, v, sec] of notes) {
        const at = w.__rhythmClock.songToPerf(sec)!;
        while (performance.now() < at) await new Promise((r) => setTimeout(r, 4));
        w.midiMock.send([0x90, pitch, v], at);
        w.midiMock.send([0x80, pitch, 0], at + 60);
      }
    },
    song.map((h) => [h.pitch, (h.left ? 50 : 80) + (h.pitch % 3), h.sec]),
  );
  await expect(result(page)).toContainText('練習完成（節奏）', { timeout: 10_000 });
  await expect(dynamics(page)).toHaveAttribute('data-kind', 'ok');
  await expect(dynamics(page)).toContainText('右手比較大聲');
});
