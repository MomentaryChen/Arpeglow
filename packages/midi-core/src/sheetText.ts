/**
 * 和弦譜原文的小工具（純邏輯，不碰 DOM）：在原文上移調、整理摘要、逐行解析給預覽用、檔名與時間格式。
 */
import { getMessages } from './i18n';
import { sheetTextMessages } from './sheetText.messages';
import { keyNamePrefersFlats, parseChord, transposeChord } from './chords';
import { parseChordSheet, parseWithSources, sheetChords, splitChordBeats, type SheetLine, type SheetMeta } from './chordSheet';

const splitLines = (text: string) => text.replace(/\r\n?/g, '\n').split('\n');

/**
 * 一行原文和它的解析結果。整份一起解析再對回原文的行號：`{beats: N}` 寫在和弦之前是整首的設定（進 meta），
 * 寫在和弦之後是一行（從那裡起改拍數），要看前後文才知道。
 */
export interface LineView {
  /** 第幾行（從 1 開始） */
  lineNo: number;
  /** 這行是 title、key… 資訊指令時為 null（內容進了 meta） */
  line: SheetLine | null;
}

export function lineViews(text: string): LineView[] {
  const { lines, sources } = parseWithSources(text);
  const byRaw = new Map<number, SheetLine>();
  sources.forEach((raw, i) => byRaw.set(raw, lines[i]));
  return splitLines(text).map((_, i) => ({ lineNo: i + 1, line: byRaw.get(i) ?? null }));
}

export interface InvalidChord {
  chord: string;
  lineNo: number;
}

export interface SheetSummary {
  meta: SheetMeta;
  /** 看得懂的和弦，不重複，依出現順序 */
  chords: string[];
  /** 看不懂的和弦與它在第幾行 */
  invalid: InvalidChord[];
}

export function summarize(text: string): SheetSummary {
  const sheet = parseChordSheet(text);
  const chords = [...new Set(sheetChords(sheet))];
  const invalid: InvalidChord[] = [];
  for (const v of lineViews(text)) {
    if (v.line?.kind !== 'lyrics' && v.line?.kind !== 'bars') continue;
    for (const s of v.line.segments) if (s.chord !== undefined && s.invalid) invalid.push({ chord: s.chord, lineNo: v.lineNo });
  }
  return { meta: sheet.meta, chords, invalid };
}

/**
 * 整首移調，直接改原文裡的和弦，其他字（空白、對齊、註解、指令寫法）都不動。
 * 拼法（升或降記號）和 transposeSheet 一樣整首一致：用移調後的調決定。
 * 所以 parseChordSheet(transposeText(t, n)) 和 transposeSheet(parseChordSheet(t), n) 得到相同的模型。
 */
export function transposeText(text: string, semitones: number): string {
  if (!semitones) return text;
  const sheet = parseChordSheet(text);
  const keyName = sheet.meta.key && parseChord(sheet.meta.key) ? sheet.meta.key : sheetChords(sheet)[0];
  if (!keyName) return text;
  const flats = keyNamePrefersFlats(transposeChord(keyName, semitones)) ?? false;
  const move = (chord: string) => (parseChord(chord) ? transposeChord(chord, semitones, { flats }) : null);

  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  return splitLines(text)
    .map((raw) => {
      const single = parseChordSheet(raw);
      const line = single.lines[0];
      if (!line) {
        // 資訊指令：只動 {key: …}
        return raw.replace(/(\{\s*key\s*:\s*)([^}]*?)(\s*\})/i, (all, a: string, k: string, b: string) => {
          const moved = move(k.trim());
          return moved ? a + moved + b : all;
        });
      }
      if (line.kind === 'lyrics') {
        return raw.replace(/\[([^\]]*)\]/g, (all, inner: string) => {
          const { chord, beats } = splitChordBeats(inner);
          const moved = move(chord);
          return moved ? `[${moved}${beats !== undefined ? `:${beats}` : ''}]` : all;
        });
      }
      if (line.kind === 'bars') {
        return raw.replace(/[^\s|]+/g, (tok) => move(tok) ?? tok);
      }
      return raw;
    })
    .join(eol);
}

/** 清單與存檔用的標題：先用使用者填的，再用譜裡的 {title}，再用第一行文字 */
export function sheetTitle(title: string, text: string): string {
  const t = title.trim();
  if (t) return t;
  const meta = parseChordSheet(text).meta.title?.trim();
  if (meta) return meta;
  return getMessages(sheetTextMessages).untitled;
}

/** 匯出的檔名：去掉檔名不能用的字 */
export function exportFileName(title: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80) || getMessages(sheetTextMessages).exportName;
  return `${base}.txt`;
}

/** 可以匯入的檔案 */
export const IMPORT_ACCEPT = '.txt,.cho,.chordpro,.crd,.pro,text/plain';

export function isImportableFile(name: string): boolean {
  return /\.(txt|cho|chordpro|crd|pro)$/i.test(name);
}

/** 匯入檔名去掉副檔名當標題 */
export function titleFromFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim();
}

/** 「剛剛」「5 分鐘前」「3 小時前」「昨天」「2026/12/1」 */
export function formatEdited(ts: number, now: number = Date.now()): string {
  const sec = Math.max(0, Math.round((now - ts) / 1000));
  const t = getMessages(sheetTextMessages);
  if (sec < 60) return t.justNow;
  if (sec < 3600) return t.minutesAgo(Math.floor(sec / 60));
  if (sec < 86400) return t.hoursAgo(Math.floor(sec / 3600));
  if (sec < 2 * 86400) return t.yesterday;
  if (sec < 7 * 86400) return t.daysAgo(Math.floor(sec / 86400));
  return t.date(new Date(ts));
}
