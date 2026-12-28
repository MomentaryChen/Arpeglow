import { ApiError, apiErrorText, getConfig, getVisitorId, giveConsent, hasConsent, PRACTICE_PLAYER_KEY, uuid } from './api';
import { getMessages } from './i18n';
import { practiceClaimSettled } from './practiceClaim';
import { practiceApiMessages } from './practiceApi.messages';

/**
 * 跟彈練習的分數（伺服器 /api/practice/*）。不需要登入：擁有者是匿名訪客 ID（X-Visitor-Id header），
 * 所以同意隱私權政策之前不能存（同意前不能在使用者裝置上產生 ID，見 api.ts getVisitorId）。
 * 一台電腦可以有好幾個練習人，暱稱選填；目前選的練習人記在 localStorage。
 * 選用登入時（docs/account-sync-design.md §6）：伺服器改以帳號判斷擁有者（session cookie 自動帶上），
 * 登入後先認領匿名的練習人（practiceClaim.ts），所以每個請求都先等認領結束。
 */

export type Hand = 'both' | 'right' | 'left';

export interface Player {
  id: string;
  nickname: string | null;
  createdAt: string;
  lastPracticedAt: string;
  sessions: number;
}

export interface SessionRecord {
  id: string;
  hand: Hand;
  startStep: number;
  steps: number;
  totalSteps: number;
  cleanSteps: number;
  correct: number;
  wrong: number;
  accuracy: number | null;
  elapsedMs: number;
  /** 按錯的音高（MIDI），依按下順序 */
  misses: number[];
  /** 從頭彈到尾 */
  full: boolean;
  createdAt: string;
}

export interface SongSummary {
  playerId: string;
  songKey: string;
  songTitle: string | null;
  sessions: number;
  fullRuns: number;
  bestAccuracy: number | null;
  lastAt: string;
}

export interface NewSession {
  id: string;
  playerId: string;
  songKey: string;
  songTitle?: string;
  hand: Hand;
  startStep: number;
  steps: number;
  totalSteps: number;
  cleanSteps: number;
  correct: number;
  wrong: number;
  elapsedMs: number;
  /** 按錯的音高；沒帶時伺服器當空陣列 */
  misses?: number[];
}

/** 目前語言的字：在 render 時呼叫，不要存起來 */
export const handLabel = (hand: Hand): string => getMessages(practiceApiMessages).hands[hand];
export const playerName = (p: Pick<Player, 'nickname'> | null | undefined) => p?.nickname || getMessages(practiceApiMessages).me;

/** 已同意隱私權政策（才可以存分數） */
export async function practiceConsented(): Promise<boolean> {
  try {
    return hasConsent((await getConfig()).consentVersion);
  } catch {
    return false;
  }
}

export async function agreeForPractice(): Promise<void> {
  giveConsent((await getConfig()).consentVersion);
}

/** 目前選的練習人；沒有就產生一個（第一次存分數時伺服器自動建立，沒有暱稱） */
export function currentPlayerId(): string {
  try {
    let id = localStorage.getItem(PRACTICE_PLAYER_KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(PRACTICE_PLAYER_KEY, id);
    }
    return id;
  } catch {
    return ((window as any).__yt2midiPlayer ??= uuid());
  }
}

export function setCurrentPlayerId(id: string) {
  try {
    localStorage.setItem(PRACTICE_PLAYER_KEY, id);
  } catch {
    (window as any).__yt2midiPlayer = id;
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  await practiceClaimSettled();
  const headers: Record<string, string> = { 'X-Visitor-Id': getVisitorId() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    const b = await res.json().catch(() => null);
    throw new ApiError(b?.error ?? 'HTTP_' + res.status, apiErrorText(res.status, b?.error, b?.message, b ?? undefined), b?.retryAfterSec);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const listPlayers = () => call<{ players: Player[] }>('GET', '/api/practice/players').then((r) => r.players);

export const savePlayer = (id: string, nickname: string | null) =>
  call<{ id: string; nickname: string | null }>('PUT', `/api/practice/players/${id}`, { nickname });

export const deletePlayer = (id: string) => call<void>('DELETE', `/api/practice/players/${id}`);

export const saveSession = (s: NewSession) => call<{ ok: true; created: boolean }>('POST', '/api/practice/sessions', s);

export const listSessions = (playerId: string, songKey: string) =>
  call<{ sessions: SessionRecord[] }>('GET', `/api/practice/sessions?${new URLSearchParams({ playerId, songKey })}`).then(
    (r) => r.sessions,
  );

export const getSummary = () => call<{ players: Player[]; songs: SongSummary[] }>('GET', '/api/practice/summary');

/** 新練習人 */
export async function addPlayer(nickname: string | null): Promise<string> {
  const id = uuid();
  await savePlayer(id, nickname);
  setCurrentPlayerId(id);
  return id;
}

/** 同一筆不重送（React StrictMode / 重新渲染）；伺服器也會用 id 去重 */
const sent = new Map<string, Promise<unknown>>();
export function saveSessionOnce(s: NewSession): Promise<unknown> {
  let p = sent.get(s.id);
  if (!p) {
    p = saveSession(s).catch((e) => {
      sent.delete(s.id); // 失敗可以重試
      throw e;
    });
    sent.set(s.id, p);
  }
  return p;
}
