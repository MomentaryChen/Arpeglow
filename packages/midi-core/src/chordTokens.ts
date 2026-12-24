/**
 * 和弦譜原文裡每個和弦的位置：第幾個、在原文的哪幾個字元。自動檢查、AI 校正的編號、一鍵修改都用這一份，
 * 所以改一個和弦時只換掉那幾個字，其他（換行、空白、歌詞）一個字元都不動。純邏輯。
 */
import { parseWithSources, type ChordSheet } from './chordSheet';

export interface ChordToken {
  /** 整份譜的第幾個和弦（從 0 開始，看不懂的也算） */
  index: number;
  /** 譜上的寫法（去掉前後空白） */
  chord: string;
  invalid: boolean;
  /** 在原文的 [start, end)，不含方括號、前後空白與和弦自己的拍數（`[C:2]` 的 `:2`） */
  start: number;
  end: number;
  /** 原文第幾行（從 1 開始） */
  lineNo: number;
  /** sheet.lines 的索引 */
  line: number;
  /** 該行 segments 的索引 */
  segment: number;
  /** 小節行的小節編號（行內，從 0 開始）；歌詞行是 null */
  bar: number | null;
}

export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

/** 原文每一行的 [開始, 結束)，不含換行字元；分行方式和 parseWithSources 一樣 */
export function lineRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  let from = 0;
  for (const m of text.matchAll(/\r\n?|\n/g)) {
    out.push([from, m.index]);
    from = m.index + m[0].length;
  }
  out.push([from, text.length]);
  return out;
}

export interface TokenizedSheet {
  sheet: ChordSheet & { sources: number[] };
  tokens: ChordToken[];
  ranges: [number, number][];
}

export function tokenizeSheet(text: string): TokenizedSheet {
  const sheet = parseWithSources(text);
  const ranges = lineRanges(text);
  const tokens: ChordToken[] = [];
  sheet.lines.forEach((line, i) => {
    if (line.kind !== 'lyrics' && line.kind !== 'bars') return;
    const [from, to] = ranges[sheet.sources[i]];
    const raw = text.slice(from, to);
    const spots =
      line.kind === 'bars'
        ? [...raw.matchAll(/[^\s|]+/g)].map((m) => m.index)
        : [...raw.matchAll(/\[([^\]]*)\]/g)].map((m) => m.index + 1 + (m[1].length - m[1].trimStart().length));
    let k = 0;
    for (const [segment, s] of line.segments.entries()) {
      if (s.chord === undefined) continue;
      const a = spots[k++];
      const b = a + s.chord.length;
      tokens.push({ index: tokens.length, chord: s.chord, invalid: !!s.invalid, start: from + a, end: from + b, lineNo: sheet.sources[i] + 1, line: i, segment, bar: s.bar ?? null });
    }
  });
  return { sheet, tokens, ranges };
}

/** 套用幾處互不重疊的修改 */
export function applyTextEdits(text: string, edits: readonly TextEdit[]): string {
  let out = text;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
