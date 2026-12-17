/**
 * 雲端同步端對端測試（G8）共用的小工具：真的後端 + PostgreSQL + stub provider，一律無視窗。
 *
 * - 兩台「裝置」= 兩個 browser context（各自的 IndexedDB、localStorage、cookie），用同一個 stub subject 登入
 * - 頁面裡的資料直接用 app 自己的模組讀寫（Vite dev server 的 /src/...，跟頁面用的是同一份模組），
 *   不自己開 IndexedDB：自己 open 一個 app 還沒建立的資料庫會建出空的 v1，app 的 upgrade 就不會跑
 * - 伺服器端用 SQL 檢查（只看這次測試自己的帳號）
 */
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type pg from 'pg';

export type Instrument = 'guitar' | 'piano';

export interface Device {
  context: BrowserContext;
  page: Page;
  /** 這台送出的 /api/sync、/api/account 請求（method + path） */
  requests: string[];
}

/** 開一台裝置。window.__imp(path) = 動態 import app 的模組（寫成字串，不經過 Playwright 的轉譯） */
export async function newDevice(browser: Browser, instrument: Instrument = 'guitar'): Promise<Device> {
  const context = await browser.newContext();
  await context.addInitScript('window.__imp = (p) => import(p);');
  await context.addInitScript((inst) => {
    if (!localStorage.getItem('yt2midi.instrument')) localStorage.setItem('yt2midi.instrument', inst);
  }, instrument);
  const page = await context.newPage();
  const requests: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/sync') || u.pathname.startsWith('/api/account')) requests.push(`${r.method()} ${u.pathname}`);
  });
  page.on('pageerror', (e) => console.error(`[pageerror] ${e.message}`));
  return { context, page, requests };
}

/** 切換鋼琴／和弦模式再開頁面（/midi 要鋼琴，/chords、/tab 要和弦模式） */
export async function open(page: Page, path: string, instrument: Instrument) {
  if (page.url().startsWith('http')) await page.evaluate((i) => localStorage.setItem('yt2midi.instrument', i), instrument);
  await page.goto(path);
}

/** 用 stub provider 登入（直接走 /api/auth/stub/start，帶這個測試自己的 subject），導回 returnTo */
export async function signIn(page: Page, subject: string, returnTo = '/chords') {
  await page.goto(`/api/auth/stub/start?${new URLSearchParams({ subject, returnTo })}`);
  await expect(page).toHaveURL(new RegExp(`${returnTo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  await expect(page.getByRole('button', { name: '帳號', exact: true })).toBeVisible();
}

/** 登入後、這台裝置上已經有資料時會跳出「要把這台裝置上的資料併進帳號嗎？」（G6），選一個 */
export async function answerAdoption(page: Page, merge: boolean) {
  const dialog = page.getByRole('dialog', { name: '要把這台裝置上的資料併進帳號嗎？' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: merge ? /^併進這個帳號/ : /^只留在這台裝置/ }).click();
  await expect(dialog).toBeHidden();
}

/** 帳號選單 → 登出… → 保留或清除 */
export async function signOut(page: Page, clear: boolean) {
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('button', { name: '登出…' }).first().click();
  const dialog = page.getByRole('dialog', { name: '登出' });
  await dialog.getByRole('button', { name: clear ? /登出並清除這台裝置上的資料/ : /登出，保留這台裝置上的資料/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: '登入', exact: true })).toBeVisible();
}

export interface UiStatus {
  active: boolean;
  phase: string;
  pending: number;
  parked: number;
  lastSyncAt?: number;
  error?: string;
}

export const syncStatus = (page: Page): Promise<UiStatus> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/sync/status.ts');
    return m.getSyncStatus();
  });

/** 同步跑完至少一輪、佇列清空、沒有擱置的項目 */
export async function settled(page: Page, timeout = 30_000) {
  await expect
    .poll(
      async () => {
        const s = await syncStatus(page);
        return s.active && s.phase === 'idle' && s.pending === 0 && s.parked === 0 && !!s.lastSyncAt ? 'settled' : JSON.stringify(s);
      },
      { timeout },
    )
    .toBe('settled');
}

/** 叫這台同步一次（跟切回分頁一樣：visibilitychange） */
export const poke = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/** 同步狀態存在 IndexedDB 的佇列長度（重新整理後還在才算數） */
export const storedPending = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/sync/idbState.ts');
    const s = await (await m.syncState()).load();
    return s.pending.length;
  });

// ---------- 本機資料（頁面裡，用 app 的模組） ----------

export interface LocalSheet {
  id: string;
  title: string;
  text: string;
}

export const localSheets = (page: Page): Promise<LocalSheet[]> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/chords/sheetStore.ts');
    const { backend } = await m.sheetBackend();
    return (await backend.getAll()).map((r: LocalSheet) => ({ id: r.id, title: r.title, text: r.text }));
  });

/** 使用者存一份和弦譜（經過會排進同步佇列的那一層） */
export const saveSheet = (page: Page, draft: { id?: string; title: string; text: string }): Promise<string> =>
  page.evaluate(async (d) => {
    const m = await (window as any).__imp('/src/chords/sheetStore.ts');
    return (await (await m.sheetStore()).save({ ...d, instrument: 'guitar' })).id;
  }, draft);

export const deleteSheet = (page: Page, id: string) =>
  page.evaluate(async (i) => {
    const m = await (window as any).__imp('/src/chords/sheetStore.ts');
    await (await m.sheetStore()).delete(i);
  }, id);

export const addPractice = (page: Page, title: string): Promise<string> =>
  page.evaluate(async (t) => {
    const m = await (window as any).__imp('/src/chords/practiceRecords.ts');
    const s = await (await m.practiceStore()).add({
      title: t,
      instrument: 'guitar',
      startedAt: Date.now(),
      durationSec: 42,
      tempo: 80,
      mic: false,
      changes: 10,
      onTime: 8,
      early: 1,
      late: 1,
      missed: 0,
    });
    return s.id;
  }, title);

export const localPractice = (page: Page): Promise<Array<{ id: string; title: string }>> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/chords/practiceRecords.ts');
    return (await (await m.practiceStore()).list()).map((s: { id: string; title: string }) => ({ id: s.id, title: s.title }));
  });

/** 我的曲子：key、名稱、內容的 base64（沒有內容是 null） */
export const localSongs = (page: Page): Promise<Array<{ key: string; name: string; bytes: string | null }>> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/transcribe/songStore.ts');
    const store = await m.songBackend();
    const out = [];
    for (const meta of await store.list()) {
      const d = await store.getData(meta.key);
      let bytes: string | null = null;
      if (d?.bytes) {
        let s = '';
        for (const b of d.bytes as Uint8Array) s += String.fromCharCode(b);
        bytes = btoa(s);
      }
      out.push({ key: meta.key, name: meta.name, bytes });
    }
    return out;
  });

export const localTabs = (page: Page): Promise<Array<{ id: string; name: string; cloud: boolean; size: number }>> =>
  page.evaluate(async () => {
    const m = await (window as any).__imp('/src/tab/tabFiles.ts');
    const { backend } = await m.tabFileBackend();
    return (await backend.getAll()).map((r: { id: string; name: string; cloud?: boolean; bytes: ArrayBuffer }) => ({
      id: r.id,
      name: r.name,
      cloud: !!r.cloud,
      size: r.bytes.byteLength,
    }));
  });

// ---------- 伺服器（SQL，只看這個 stub subject 的帳號） ----------

export interface ServerItem {
  collection: string;
  item_id: string;
  version: number;
  deleted: boolean;
  data: Record<string, unknown> | null;
  has_blob: boolean;
}

export async function accountIdOf(db: pg.Client, subject: string): Promise<string | null> {
  const r = await db.query(`SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject = $1`, [subject]);
  return r.rows[0]?.account_id ?? null;
}

export async function serverItems(db: pg.Client, subject: string, collection?: string): Promise<ServerItem[]> {
  const r = await db.query(
    `SELECT s.collection, s.item_id, s.version::int AS version, s.deleted, s.data, (s.blob IS NOT NULL) AS has_blob
       FROM sync_items s JOIN account_identities i ON i.account_id = s.account_id AND i.provider = 'stub'
      WHERE i.subject = $1 AND ($2::text IS NULL OR s.collection = $2)
      ORDER BY s.version`,
    [subject, collection ?? null],
  );
  return r.rows;
}

export const live = (items: ServerItem[]) => items.filter((i) => !i.deleted);
