/**
 * 練習中看「大字」還是「整頁譜」，每把琴各記一個。跟其他播放設定存在同一個 yt2midi.chordPlay，
 * 但 midi-core 的 parseSettings（App 也用）不認得這個欄位，所以網頁自己讀、存的時候自己併進去。
 */
import { parseSettings, SETTINGS_KEY, type PlaySettings } from '@arpeglow/midi-core/playAlong';
import type { ShapeInstrument } from '@arpeglow/midi-core/chordShapes';

export type StageView = 'big' | 'full';
export type StageViews = Record<ShapeInstrument, StageView>;
export const DEFAULT_VIEWS: StageViews = { guitar: 'big', ukulele: 'big' };

export interface WebPlaySettings extends PlaySettings {
  stageView: StageViews;
}

export function parseWebSettings(raw: string | null | undefined): WebPlaySettings {
  let v: unknown = null;
  try {
    v = raw ? (JSON.parse(raw) as { stageView?: unknown } | null)?.stageView : null;
  } catch {}
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const one = (x: unknown): StageView => (x === 'full' ? 'full' : 'big');
  return { ...parseSettings(raw), stageView: { guitar: one(o.guitar), ukulele: one(o.ukulele) } };
}

export function loadWebSettings(): WebPlaySettings {
  try {
    return parseWebSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseWebSettings(null);
  }
}

export function saveWebSettings(s: WebPlaySettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}
