/**
 * 鋼琴模式端對端測試共用的工具（piano-*.spec.ts）：
 * - test：多一個自動啟用的 consoleGuard，測試中出現 console.error 或未攔截的例外（pageerror）就判失敗；
 *   預期中的錯誤（例如故意讓 API 失敗時瀏覽器印的 Failed to load resource）用 consoleGuard.allow() 放行。
 * - mockPianoApi：用 page.route 擋掉全部 /api，回應鋼琴搜尋、首頁推薦、連結檢查、跟彈分數（存在記憶體裡）。
 * - midiFixture / wavFixture：測試用的 MIDI 與音檔，在 Node 端現做（內容固定，不必放二進位檔進 repo）。
 */
import { test as base, expect, type Page, type Route } from '@playwright/test';
import tonejs from '@tonejs/midi';

const { Midi } = tonejs;

// ---------- console.error / pageerror 一律判失敗 ----------

export interface ConsoleGuard {
  /** 放行符合的 console.error（例如故意讓 API 失敗時瀏覽器印的 Failed to load resource） */
  allow(re: RegExp): void;
  /** 目前收集到、沒有被放行的錯誤 */
  errors(): string[];
}

export const test = base.extend<{ consoleGuard: ConsoleGuard }>({
  consoleGuard: [
    async ({ page }, use) => {
      const allowed: RegExp[] = [];
      const seen: string[] = [];
      page.on('console', (msg) => {
        // 帶上來源網址：瀏覽器印的 Failed to load resource 本身不含網址，放行時才能只放行特定的請求
        if (msg.type() === 'error') seen.push(`console.error: ${msg.text()} @ ${msg.location().url}`);
      });
      page.on('pageerror', (err) => seen.push(`pageerror: ${err.message}`));
      const errors = () => seen.filter((e) => !allowed.some((re) => re.test(e)));
      await use({ allow: (re) => allowed.push(re), errors });
      expect(errors(), '頁面不應該出現 console.error 或未攔截的例外').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

// ---------- 樂器模式、同意 ----------

/**
 * 第一次載入時設定成鋼琴模式（之後頁面裡的切換要留著，不能每次載入都蓋掉）。
 * consented：預先同意隱私權政策（搜尋、存跟彈分數都要先同意）。
 * input：鋼琴練習頁（/midi）選好的輸入（yt2midi.pianoInput），按學或考時就不會先問。預設螢幕鍵盤（試玩，不計分）；
 * 要測分數有沒有存，用 'midi' 加 ?midimock 的假琴（connectMockPiano、sendMock）。null = 不預設，測第一次的輸入選擇
 */
export async function startAsPiano(
  page: Page,
  { consented = true, input = 'screen' }: { consented?: boolean; input?: 'midi' | 'mic' | 'screen' | null } = {},
) {
  await page.addInitScript(
    ({ consent, choice }) => {
      try {
        if (sessionStorage.getItem('e2e.seeded')) return;
        sessionStorage.setItem('e2e.seeded', '1');
        localStorage.setItem('yt2midi.instrument', 'piano');
        if (consent) localStorage.setItem('yt2midi.consent', '1');
        if (choice) localStorage.setItem('yt2midi.pianoInput', choice);
      } catch {}
    },
    { consent: consented, choice: input },
  );
}

// ---------- 鋼琴練習頁（/midi） ----------

/** 開 /midi，等曲庫準備好（最上面是示範曲） */
export async function openLibrary(page: Page, path = '/midi') {
  await page.goto(path);
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
}

/** 這一頁開著的曲名（歌曲頁） */
export const songTitle = (page: Page) => page.getByTestId('song-title');

/** 在曲庫開一個 MIDI 檔，等它的歌曲頁 */
export async function openMidiFile(page: Page, file: { name: string; buffer: Buffer }, title = file.name.replace(/\.midi?$/i, '')) {
  await page.getByTestId('midi-file').setInputFiles({ name: file.name, mimeType: 'audio/midi', buffer: file.buffer });
  await expect(songTitle(page)).toHaveText(title);
}

/** 曲庫最上面「練這首」：重新整理之後回到剛才那首 */
export async function continueSong(page: Page, title: string | RegExp) {
  await expect(page.getByTestId('continue-song')).toContainText(title);
  await page.getByTestId('continue-song').click();
  await expect(songTitle(page)).toContainText(title);
}

/** 歌曲頁的兩個大按鈕：學（等待）／考（節奏） */
export const learnButton = (page: Page) => page.getByRole('button', { name: /^學（等待）/ });
export const testButton = (page: Page) => page.getByRole('button', { name: /^考（節奏）/ });

/** 整頁練習 */
export const practiceStage = (page: Page) => page.getByTestId('practice-stage');
export const pauseMenu = (page: Page) => page.getByRole('region', { name: '暫停' });

/** 按暫停，等選單出來（已經暫停就不動） */
export async function pausePractice(page: Page) {
  if (!(await pauseMenu(page).isVisible())) await page.getByRole('button', { name: '暫停練習' }).click();
  await expect(pauseMenu(page)).toBeVisible();
}

export async function resumePractice(page: Page) {
  await pauseMenu(page).getByRole('button', { name: '繼續練習' }).click();
  await expect(pauseMenu(page)).toHaveCount(0);
}

/** 暫停選單的「從頭」 */
export async function restartPractice(page: Page) {
  await pausePractice(page);
  await pauseMenu(page).getByRole('button', { name: '從頭' }).click();
  await expect(pauseMenu(page)).toHaveCount(0);
}

/** 用返回鍵離開練習，回到歌曲頁 */
export async function leavePractice(page: Page) {
  await page.goBack();
  await expect(practiceStage(page)).toHaveCount(0);
  await expect(songTitle(page)).toBeVisible();
}

/** 打開練習設定的某一頁（練習中會先暫停）；回傳彈窗。關掉用 closeSettings */
export async function openSettings(page: Page, tab: '聲音' | '畫面' | '練法' | '琴與麥克風') {
  if (await practiceStage(page).isVisible()) {
    await pausePractice(page);
    await pauseMenu(page).getByRole('button', { name: '設定', exact: true }).click();
  } else await page.getByRole('button', { name: '練習設定' }).click();
  const dialog = page.getByRole('dialog', { name: '練習設定' });
  await dialog.getByRole('tab', { name: tab }).click();
  return dialog;
}

export async function closeSettings(page: Page) {
  const dialog = page.getByRole('dialog', { name: '練習設定' });
  await dialog.getByRole('button', { name: '關閉' }).click();
  await expect(dialog).toBeHidden();
}

/** 設定「練法」的移調：按幾次升／降，確認顯示的數字 */
export async function transposeBy(page: Page, steps: number, text: string) {
  const box = (await openSettings(page, '練法')).getByRole('group', { name: '移調' });
  for (let i = 0; i < Math.abs(steps); i++) await box.getByRole('button', { name: steps > 0 ? '升一個半音' : '降一個半音' }).click();
  await expect(box.locator('b')).toHaveText(text);
  await closeSettings(page);
}

/** 設定「畫面」的音名 */
export async function chooseNames(page: Page, name: '不標音名' | '字母（C D E）' | '唱名（Do Re Mi）') {
  const button = (await openSettings(page, '畫面')).getByRole('group', { name: '音名', exact: true }).getByRole('button', { name });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await closeSettings(page);
}

/** 從設定打開「接琴與錄音」；關掉用 closeDevices */
export async function openDevices(page: Page) {
  await (await openSettings(page, '琴與麥克風')).getByRole('button', { name: /接琴與錄音/ }).click();
  const dialog = page.getByRole('dialog', { name: '接琴與錄音' });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function closeDevices(page: Page) {
  await page.getByRole('dialog', { name: '接琴與錄音' }).getByRole('button', { name: '關閉' }).click();
  await closeSettings(page);
}

/**
 * 在歌曲頁連接開發用的假琴（網址要帶 ?midimock），確認輸入選到「模擬鋼琴」。
 * 只有一台輸入時會自動選它
 */
export async function connectMockPiano(page: Page) {
  const device = (await openDevices(page)).getByRole('region', { name: '連接鋼琴' });
  await device.getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await expect(device.getByLabel('從琴彈進來（輸入）')).toHaveValue('mock-in');
  await closeDevices(page);
}

/** 從假琴送一個 MIDI 訊息（timeStamp：performance.now() 的毫秒，不給就是現在） */
export async function sendMock(page: Page, data: number[], timeStamp?: number) {
  await page.evaluate(
    ({ d, t }) => (window as unknown as { midiMock: { send(d: number[], t?: number): void } }).midiMock.send(d, t),
    { d: data, t: timeStamp },
  );
}

// ---------- 假的 /api ----------

export const CONFIG = {
  siteName: 'Arpeglow',
  operatorName: null,
  contactEmail: null,
  contactGithub: null,
  governingLaw: null,
  legalEffectiveDate: null,
  consentVersion: '1',
  eventsRetentionDays: 400,
  searchCacheHours: 24,
  takedownResponseDays: 3,
};

const THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#20304a"/></svg>');

export function video(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title,
    channelTitle: `${id} Piano`,
    channelId: `ch-${id}`,
    publishedAt: '2026-01-01T00:00:00Z',
    thumbnail: THUMB,
    duration: '4:20',
    viewCount: 1000,
    likeCount: 100,
    links: [],
    hasMidiLink: false,
    hasDownloadLink: false,
    mentionsMidi: false,
    relevant: true,
    ...extra,
  };
}

/** 一次搜尋的回應 */
export interface SearchPage {
  items: ReturnType<typeof video>[];
  nextPageToken?: string | null;
  cacheSource?: string | null;
}

interface SessionRow {
  id: string;
  playerId: string;
  songKey: string;
  songTitle?: string;
  hand: string;
  startStep: number;
  steps: number;
  totalSteps: number;
  cleanSteps: number;
  correct: number;
  wrong: number;
  elapsedMs: number;
  misses?: number[];
  createdAt: string;
}

export interface ApiCalls {
  search: URL[];
  track: Record<string, unknown>[];
  sessions: SessionRow[];
  linkChecks: string[];
}

/**
 * 擋掉全部 /api（先擋全部再加特定的，後加的優先）。
 * search：依查詢參數回應（預設回一頁空結果）；practice 分數存在記憶體，練習紀錄頁讀得到剛存的。
 */
export async function mockPianoApi(page: Page, opts: { search?: (url: URL) => SearchPage | ((route: Route) => Promise<void>) } = {}): Promise<ApiCalls> {
  const calls: ApiCalls = { search: [], track: [], sessions: [], linkChecks: [] };
  const players = new Map<string, { id: string; nickname: string | null; createdAt: string }>();

  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.route('**/api/config', (route) => route.fulfill({ json: CONFIG }));
  await page.route('**/api/track', (route) => {
    calls.track.push(route.request().postDataJSON());
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({ json: { generatedAt: '2026-12-01T00:00:00Z', featured: [], trending: [], recent: [], searchedMidi: [] } }),
  );
  await page.route('**/api/search?**', async (route) => {
    const url = new URL(route.request().url());
    calls.search.push(url);
    const res = opts.search?.(url) ?? { items: [] };
    if (typeof res === 'function') return res(route);
    return route.fulfill({
      json: { query: url.searchParams.get('q'), items: res.items, nextPageToken: res.nextPageToken ?? null, cached: false, cacheSource: res.cacheSource ?? null },
    });
  });
  await page.route('**/api/link-check?**', (route) => {
    const u = new URL(route.request().url()).searchParams.get('u')!;
    calls.linkChecks.push(u);
    const host = new URL(u).host;
    return route.fulfill({
      json: { url: u, host, finalUrl: u, finalHost: host, shortener: false, expanded: false, hops: [], verdict: 'ok', blocked: false, warnings: [] },
    });
  });

  // ---- 跟彈分數（practiceApi.ts） ----
  const now = () => new Date().toISOString();
  const accuracy = (s: SessionRow) => (s.correct + s.wrong === 0 ? null : s.correct / (s.correct + s.wrong));
  const full = (s: SessionRow) => s.startStep === 0 && s.steps === s.totalSteps;
  const playerList = () =>
    [...players.values()].map((p) => {
      const mine = calls.sessions.filter((s) => s.playerId === p.id);
      return { ...p, lastPracticedAt: mine.at(-1)?.createdAt ?? p.createdAt, sessions: mine.length };
    });
  await page.route('**/api/practice/players', (route) => route.fulfill({ json: { players: playerList() } }));
  await page.route('**/api/practice/players/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop()!;
    if (route.request().method() === 'DELETE') {
      players.delete(id);
      return route.fulfill({ status: 204, body: '' });
    }
    const { nickname } = route.request().postDataJSON() as { nickname: string | null };
    players.set(id, { id, nickname, createdAt: players.get(id)?.createdAt ?? now() });
    return route.fulfill({ json: { id, nickname } });
  });
  await page.route('**/api/practice/sessions', (route) => {
    const s = route.request().postDataJSON() as Omit<SessionRow, 'createdAt'>;
    const created = !calls.sessions.some((x) => x.id === s.id);
    if (created) calls.sessions.push({ ...s, createdAt: now() });
    if (!players.has(s.playerId)) players.set(s.playerId, { id: s.playerId, nickname: null, createdAt: now() });
    return route.fulfill({ json: { ok: true, created } });
  });
  await page.route('**/api/practice/sessions?**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    const rows = calls.sessions
      .filter((s) => s.playerId === q.get('playerId') && s.songKey === q.get('songKey'))
      .map((s) => ({ ...s, accuracy: accuracy(s), full: full(s), misses: s.misses ?? [] }));
    return route.fulfill({ json: { sessions: rows } });
  });
  await page.route('**/api/practice/summary', (route) => {
    const songs = new Map<string, Record<string, unknown> & { sessions: number; fullRuns: number; bestAccuracy: number | null }>();
    for (const s of calls.sessions) {
      const k = `${s.playerId}|${s.songKey}`;
      const cur = songs.get(k) ?? { playerId: s.playerId, songKey: s.songKey, songTitle: s.songTitle ?? null, sessions: 0, fullRuns: 0, bestAccuracy: null, lastAt: s.createdAt };
      cur.sessions++;
      cur.lastAt = s.createdAt;
      if (full(s)) {
        cur.fullRuns++;
        const a = accuracy(s);
        if (a !== null && (cur.bestAccuracy === null || a > cur.bestAccuracy)) cur.bestAccuracy = a;
      }
      songs.set(k, cur);
    }
    return route.fulfill({ json: { players: playerList(), songs: [...songs.values()] } });
  });

  // 不載入真的 YouTube 播放器
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (route) => route.fulfill({ status: 204, body: '' }));
  return calls;
}

// ---------- 測試用檔案 ----------

/**
 * 兩軌的小曲子（120 BPM）：
 * - 右手：C4 0s、D4 0.5s、E4 1s、G4 1.5s（G4 拉長 20 秒：播放中按暫停不會跟曲子結束搶時間）
 * - 左手：C3 0s、G2 1s
 * 雙手一起是 4 組（C3+C4、D4、G2+E4、G4）；只練右手也是 4 組，每組一個音。
 */
export const TWO_HANDS = { name: 'two-hands.mid', title: 'two-hands', notes: 6, rightHand: [60, 62, 64, 67] } as const;

export function midiFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(120);
  midi.header.name = 'two-hands';
  const right = midi.addTrack();
  right.name = 'Right';
  for (const [midiNote, time, duration] of [
    [60, 0, 0.45],
    [62, 0.5, 0.45],
    [64, 1, 0.45],
    [67, 1.5, 20],
  ]) {
    right.addNote({ midi: midiNote, time, duration, velocity: 0.8 });
  }
  const left = midi.addTrack();
  left.name = 'Left';
  left.addNote({ midi: 48, time: 0, duration: 0.9, velocity: 0.7 });
  left.addNote({ midi: 43, time: 1, duration: 0.9, velocity: 0.7 });
  return Buffer.from(midi.toArray());
}

/**
 * 長音光帶用的 MIDI（120 BPM、4/4，一小節 2 秒）：
 * - 第一小節：低音譜的 C2 按滿一小節，上面同一個譜表還有左手的四分音符（譜上 C2 被截成四分音符，實際響一整小節）；
 * - 第二、三小節：低音譜各一個全音符（G2、C3），上面高音譜走自己的；
 * - 高音譜：第二小節 G4 是二分音符；C5 從第二小節第 3 拍延續到第三小節（跨小節，拆成連結線）；
 *   第三小節的 B4 從反拍開始、長一拍（拆成兩段連結線）。
 */
export const SUSTAIN = { name: 'sustain.mid', title: 'sustain', notes: 14 } as const;

export function sustainMidiFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(120);
  midi.header.name = 'sustain';
  const right = midi.addTrack();
  for (const [midiNote, time, duration] of [
    [60, 0, 0.45],
    [62, 0.5, 0.45],
    [64, 1, 0.45],
    [65, 1.5, 0.45],
    [67, 2, 0.95],
    [72, 3, 1.5],
    [71, 4.75, 0.5],
    [67, 5.5, 0.45],
  ]) {
    right.addNote({ midi: midiNote, time, duration, velocity: 0.8 });
  }
  const left = midi.addTrack();
  for (const [midiNote, time, duration] of [
    [36, 0, 1.95],
    [43, 0.5, 0.45],
    [48, 1, 0.45],
    [43, 1.5, 0.45],
    [43, 2, 1.95],
    [48, 4, 1.95],
  ]) {
    left.addNote({ midi: midiNote, time, duration, velocity: 0.7 });
  }
  return Buffer.from(midi.toArray());
}

/** 一秒的 440 Hz 正弦波（16-bit PCM 單聲道 WAV） */
export function wavFixture(seconds = 1, freq = 440, rate = 22050): Buffer {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 0.5 * 32767), 44 + i * 2);
  return buf;
}

/** 在 selector 指到的元素上模擬拖放一個檔案（dragover → drop，跟使用者從桌面拖進來一樣） */
export async function dropFile(page: Page, selector: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const data = page.evaluateHandle(
    ({ name, mimeType, bytes }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], name, { type: mimeType }));
      return dt;
    },
    { name: file.name, mimeType: file.mimeType, bytes: [...file.buffer] },
  );
  const dataTransfer = await data;
  await page.dispatchEvent(selector, 'dragover', { dataTransfer });
  await page.dispatchEvent(selector, 'drop', { dataTransfer });
}
