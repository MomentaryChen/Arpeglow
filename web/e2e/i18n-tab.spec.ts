/**
 * TAB 指彈（/tab）與準備卡的多國語言（docs/i18n.md）。一律無視窗，不開麥克風（micmock 或假的 getUserMedia）。
 * 1. 假語言：這一區的元件每一種狀態都沒有寫死的字（練習台其他部分、曲庫、換一首選單由別的檔案負責，不在這裡查）
 * 2. 英文：主要畫面是英文，手機與電腦寬度都不會橫向捲動，判定字放得進紙片
 */
import { expect, test, type Page } from '@playwright/test';
import { openPseudo, unmarkedText } from './i18n-helpers';

type Inst = 'guitar' | 'ukulele' | 'piano';

async function setup(page: Page, inst: Inst, ready = true) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(
    ([i, r]) => {
      localStorage.setItem('yt2midi.instrument', i as string);
      localStorage.setItem('yt2midi.showFretboard', '1');
      localStorage.setItem('yt2midi.tabFingers', '1');
      if (r) localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [i as string]: { passedAt: 1, tune: 'in' } }));
    },
    [inst, ready] as const,
  );
}
const lane = (page: Page) => expect(page.locator('.tab-lane canvas')).toBeVisible({ timeout: 20_000 });
const clean = async (page: Page, root: string, state = root, skip: string[] = []) => expect(await unmarkedText(page, { root, skip }), state).toEqual([]);
/** 畫在 canvas 上的字（/tab 只有跑道與光軌）。小寫的 e 是吉他 1 弦的音名 */
const canvasText = async (page: Page) => (await unmarkedText(page, { allow: [/^e$/] })).filter((s) => s.startsWith('canvas:'));
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const STRINGS = [['E', 2], ['A', 2], ['D', 3], ['G', 3], ['B', 3], ['E', 4]];
const tuning = (list: (string | number)[][]) =>
  list.map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`).join('');
const tabNote = (step: string, oct: number, string: number, fret: number, chord = false) =>
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>1</duration><type>quarter</type><notations><technical><string>${string}</string><fret>${fret}</fret>${fret ? '<fingering>1</fingering>' : ''}</technical></notations></note>`;
const part = (id: string, strings: (string | number)[][]) => `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${tuning(strings)}</staff-details></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>
${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}</measure>
<measure number="2">${tabNote('F', 2, 6, 1)}${tabNote('G', 4, 2, 8, true)}${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}${tabNote('C', 4, 2, 1)}</measure></part>`;
/** 兩軌；第 2 小節第一拍手張不開 */
const xml = (strings = STRINGS) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>12</work-title></work><part-list><score-part id="P1"><part-name>1</part-name></score-part><score-part id="P2"><part-name>2</part-name></score-part></part-list>${part('P1', strings)}${part('P2', strings)}</score-partwise>`;
const openFile = (page: Page, body: string, name = '12.musicxml') =>
  page.getByTestId('tab-file-input').setInputFiles({ name, mimeType: 'application/xml', buffer: Buffer.from(body) });

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  for (const inst of ['guitar', 'ukulele', 'piano'] as const) {
    test(`還沒開曲子：${inst}`, async ({ page }) => {
      await setup(page, inst);
      await page.goto('/tab');
      await expect(page.locator('.tab-page h1')).toHaveText('⟦TAB 指彈⟧', { timeout: 20_000 });
      // 曲庫（MySongs）是 transcribe/ 的
      await clean(page, '.tab-page', inst, ['.my-songs']);
    });
  }

  test('錯誤與網址指的東西找不到', async ({ page }) => {
    await setup(page, 'guitar');
    await page.goto('/tab?file=nope');
    await expect(page.locator('.tab-pick .error')).toContainText('⟦', { timeout: 20_000 });
    await clean(page, '.tab-pick', '找不到檔案', ['.my-songs']);
    await openFile(page, 'not a score');
    await expect(page.locator('.tab-pick .error')).toContainText('看不懂');
    await clean(page, '.tab-pick', '看不懂的檔案', ['.my-songs']);
  });

  for (const inst of ['guitar', 'ukulele'] as const) {
    test(`練習台：跑道、光軌、指板、狀態燈：${inst}`, async ({ page }) => {
      await setup(page, inst);
      await page.goto('/tab?demo=1');
      await lane(page);
      await expect(page.locator('.midi-info .count')).toContainText('⟦');
      for (const root of ['.midi-info', '.tab-lane', '.light-trail', '.fretboard', '.pc-status']) await clean(page, root);
      expect(await canvasText(page)).toEqual([]);
      await page.locator('.tab-lane-fingers').click();
      await clean(page, '.tab-lane', '換一種顯示');
      await page.locator('.light-trail-toggle').click();
      await clean(page, '.light-trail', '光軌收起來');
    });

    test(`準備卡：說明、測試結果、麥克風開不了：${inst}`, async ({ page }) => {
      await setup(page, inst, false);
      await page.goto('/tab?demo=1&micmock');
      const card = page.getByTestId('prepare-card');
      await expect(card).toBeVisible({ timeout: 20_000 });
      if (inst === 'guitar') await page.getByTestId('prepare-kind-electric').click();
      await clean(page, '.pc-card', '麥克風關著');
      const target = inst === 'guitar' ? 82.41 : 440;
      await page.evaluate((hz) => (window as any).micMock.tone(hz), target);
      await expect(page.getByTestId('prepare-tune')).toBeVisible();
      await clean(page, '.pc-card', '準');
      await page.evaluate((hz) => (window as any).micMock.tone(hz), target * 2 ** (-40 / 1200));
      await expect(page.locator('[data-tune="out"]')).toBeVisible();
      await clean(page, '.pc-card', '不準');
      await clean(page, '.pc-status', '狀態燈：不準');
      await page.evaluate((hz) => (window as any).micMock.tone(hz), target * 2 ** (5 / 12));
      await expect(page.locator('[data-tune="other"]')).toBeVisible();
      await clean(page, '.pc-card', '別根弦');
    });
  }

  for (const error of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'AbortError']) {
    test(`準備卡：開不了麥克風 ${error}`, async ({ page }) => {
      await setup(page, 'guitar', false);
      await page.addInitScript((name) => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', name));
      }, error);
      await page.goto('/tab?demo=1');
      await page.getByTestId('prepare-mic').click({ timeout: 20_000 });
      await expect(page.getByTestId('prepare-mic-error')).toBeVisible();
      await clean(page, '.pc-card');
      await clean(page, '.pc-status');
    });
  }

  test('TAB 檔：音軌、檔案的手指、檢查結果與改指法', async ({ page }) => {
    await setup(page, 'guitar');
    await page.goto('/tab');
    await openFile(page, xml());
    await lane(page);
    await clean(page, '.midi-info');
    await clean(page, '.tab-track');
    await clean(page, '.tab-fingers-hint');
    await clean(page, '.fretboard', '指板（檔案的手指）');
    await page.getByTestId('tab-places').click();
    await expect(page.locator('.tp-kind').first()).toBeVisible();
    await clean(page, '.tab-places', '檢查結果');
    await page.locator('.tp-places .tp-btn').first().click();
    await clean(page, '.tab-places', '改指法');
    await page.locator('[data-testid="tab-place-option"] input:not(:checked)').first().click();
    await expect(page.locator('.tp-now em')).toBeVisible();
    await clean(page, '.tab-places', '改過');
  });

  test('TAB 檔的定弦不同：說明為什麼不用檔案的指法', async ({ page }) => {
    await setup(page, 'guitar');
    await page.goto('/tab');
    await openFile(page, xml([['D', 2], ...STRINGS.slice(1)]));
    await expect(page.locator('.tab-note')).toContainText('D2 A2 D3 G3 B3 E4', { timeout: 20_000 });
    await clean(page, '.tab-note');
    await clean(page, '.tab-track');
  });
});

test.describe('英文', () => {
  test('還沒開曲子、練習台、改指法都是英文', async ({ page }) => {
    await setup(page, 'guitar');
    await page.goto('/tab?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'TAB fingerstyle' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Try the demo song' }).click();
    await lane(page);
    await expect(page.locator('.midi-info .count')).toHaveText('Ode to Joy (demo)');
    await expect(page.locator('.tab-lane-now')).toHaveText('String 1, open');
    await expect(page.locator('.tab-lane-next')).toHaveText(/^Next: string \d/);
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'E4 string, open');
    await page.getByTestId('tab-places').click();
    await expect(page.getByTestId('tab-place-now')).toHaveText('E4 is on string 1, open');
    await expect(page.getByTestId('tab-place-option').first()).toContainText('Current position');
  });

  for (const inst of ['guitar', 'ukulele'] as const) {
    test(`${inst}：不會橫向捲動，判定字放得進紙片`, async ({ page }, info) => {
      await setup(page, inst, false);
      for (const [width, height] of [[360, 780], [768, 1024], [1280, 800]]) {
        await page.setViewportSize({ width, height });
        await page.goto('/tab?lang=en');
        await expect(page.locator('.tab-pick')).toBeVisible();
        expect(await overflow(page), `選曲 ${width}px`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: info.outputPath(`pick-${width}.png`), fullPage: true });
        await page.goto('/tab?demo=1&lang=en');
        await expect(page.getByTestId('prepare-card')).toBeVisible({ timeout: 20_000 });
        expect(await overflow(page), `準備卡 ${width}px`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: info.outputPath(`prepare-${width}.png`), fullPage: true });
        await page.getByTestId('prepare-close').click();
        await lane(page);
        expect(await overflow(page), `練習台 ${width}px`).toBeLessThanOrEqual(0);
        // 現在這一組、再來那一組都不會被截掉
        for (const part of ['.tab-lane-now', '.tab-lane-next'])
          expect(await page.locator(part).evaluate((el) => el.scrollWidth - el.clientWidth), `${part} ${width}px`).toBeLessThanOrEqual(0);
        for (const [kind, word] of [['onTime', 'On time'], ['missed', 'Missed'], ['wrong', 'Wrong note']]) {
          const fits = await page.evaluate(
            ([k, w]) => {
              const box = document.querySelector<HTMLElement>('.tab-lane')!;
              box.dataset.judge = box.dataset.verdict = k;
              const card = box.querySelector<HTMLElement>('.tab-lane-judge')!;
              card.querySelector('b')!.textContent = w;
              return card.scrollWidth <= card.clientWidth + 1;
            },
            [kind, word],
          );
          expect(fits, `${word} ${width}px`).toBe(true);
          await page.screenshot({ path: info.outputPath(`stage-${width}-${kind}.png`) });
        }
        await page.getByTestId('tab-places').click();
        await expect(page.getByTestId('tab-places-dialog')).toBeVisible();
        expect(await page.locator('.tp-body').evaluate((el) => el.scrollWidth - el.clientWidth), `改指法 ${width}px`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: info.outputPath(`places-${width}.png`) });
      }
    });
  }
});
