/**
 * 從歌詞字數猜哪些和弦只有半小節。純邏輯。
 *
 * 譜通常不寫長度，歌詞行每個和弦就當一小節；但副歌常有兩個和弦合成一小節，這時兩個和弦下面的字都特別少。
 * 只看字數會誤判（唱得慢的地方字也少），所以改完之後那一段還要剛好是 4 的倍數小節才建議。
 */
import { blockBeats, chordTimeline, sheetBlocks } from './chordSheet';
import type { ChordToken, TokenizedSheet } from './chordTokens';

/** 一段至少幾個和弦才有「其他和弦」可以比 */
const MIN_CHORDS = 6;
/** 一小節唱的字數（那一段的中位數）的幾倍以下算短：單一和弦、兩個加起來 */
const STRONG = { one: 0.6, both: 1.25 };
/** 比較不明顯的短：要靠它才湊得成 4 的倍數小節時才算 */
const WEAK = { one: 0.7, both: 1.4 };

/** 唱幾個字：中日韓文一個字算一個、連在一起的注音算一個、英文用母音估音節 */
export function sungUnits(text: string): number {
  let n = 0;
  for (const [w] of text.matchAll(/[\u3105-\u312f][\u3105-\u312f一ˊˇˋ˙]*|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{Script=Latin}'’]+|\d+/gu)) {
    if (!/\p{Script=Latin}/u.test(w)) n++;
    else n += Math.max(1, (w.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '').replace(/([^aeiouyl])e$/, '$1').match(/[aeiouy]+/g) ?? []).length);
  }
  return n;
}

/**
 * 歌詞行每個和弦唱幾個字（ChordToken.index → 字數），算到下一個和弦為止；
 * 下一行開頭、和弦之前的字也算在前一個和弦（同一段才算）。小節行與看不懂的和弦沒有。
 */
export function sungCounts({ sheet, tokens }: TokenizedSheet): Map<number, number> {
  const out = new Map<number, number>();
  const at = new Map(tokens.map((t) => [`${t.line}:${t.segment}`, t]));
  const blocks = sheetBlocks(sheet);
  let cur: number | null = null;
  let block = -1;
  sheet.lines.forEach((line, i) => {
    if (blocks[i] !== block || line.kind === 'bars') cur = null;
    block = blocks[i];
    if (line.kind !== 'lyrics') return;
    line.segments.forEach((s, k) => {
      const t = at.get(`${i}:${k}`);
      if (t && !t.invalid) out.set((cur = t.index), 0);
      if (cur !== null) out.set(cur, out.get(cur)! + sungUnits(s.text));
    });
  });
  return out;
}

export interface HalfBarHint {
  /** 建議改成半小節的和弦，依順序 */
  tokens: ChordToken[];
  /** 每個改成幾拍 */
  beats: number;
  /** 這一段現在、改完之後各幾小節 */
  barsBefore: number;
  barsAfter: number;
}

/** 每一段最多一個建議；沒把握就不列 */
export function halfBarHints(t: TokenizedSheet): HalfBarHint[] {
  const { sheet, tokens } = t;
  const { events, beatsPerBar } = chordTimeline(sheet);
  if (beatsPerBar % 2) return [];
  const half = beatsPerBar / 2;
  const counts = sungCounts(t);
  const blocks = sheetBlocks(sheet);
  const beatsAt = new Map(events.map((e) => [`${e.line}:${e.segment}`, e.beats]));
  const out: HalfBarHint[] = [];
  for (const block of new Set(blocks.filter((b) => b >= 0))) {
    const list = tokens
      .filter((x) => blocks[x.line] === block && counts.has(x.index))
      .map((token) => ({
        token,
        n: counts.get(token.index)!,
        // 使用者已經標過拍數的、緊貼共用的不動
        free: beatsAt.get(`${token.line}:${token.segment}`) === beatsPerBar && !hasOwnBeats(t, token),
      }));
    if (list.length < MIN_CHORDS || blockBeats(sheet, list[0].token.line) !== beatsPerBar) continue;
    const every = median(list.map((x) => x.n));
    const before = events.filter((e) => blocks[e.line] === block).reduce((a, e) => a + e.beats, 0) / beatsPerBar;

    /** 連續短的剛好成對才算；[第一個的索引] */
    const pairs = (limit: typeof STRONG, usual: number, taken: ReadonlySet<number>): number[] => {
      const short = (i: number) => i < list.length && !taken.has(i) && list[i].free && list[i].n >= 2 && list[i].n <= limit.one * usual;
      const found: number[] = [];
      for (let i = 0; i < list.length; i++) {
        if (!short(i)) continue;
        let j = i;
        while (short(j + 1)) j++;
        if ((j - i) % 2) for (let k = i; k < j; k += 2) if (list[k].n + list[k + 1].n <= limit.both * usual) found.push(k);
        i = j;
      }
      return found;
    };
    const strong = pairs(STRONG, every, new Set());
    if (!strong.length) continue;
    // 明顯短的會把中位數拉低，先排除再算一小節通常唱幾個字
    const taken = new Set(strong.flatMap((k) => [k, k + 1]));
    const weak = pairs(WEAK, median(list.filter((_, i) => !taken.has(i)).map((x) => x.n)), taken);
    const fits = (n: number) => before - n >= 4 && (before - n) % 4 === 0;
    const picked = fits(strong.length) ? strong : weak.length && fits(strong.length + weak.length) ? [...strong, ...weak] : null;
    if (!picked) continue;
    out.push({
      tokens: picked.sort((a, b) => a - b).flatMap((k) => [list[k].token, list[k + 1].token]),
      beats: half,
      barsBefore: before,
      barsAfter: before - picked.length,
    });
  }
  return out;
}

function median(ns: number[]): number {
  return ns.length ? [...ns].sort((a, b) => a - b)[ns.length >> 1] : 0;
}

function hasOwnBeats({ sheet }: TokenizedSheet, t: ChordToken): boolean {
  const line = sheet.lines[t.line];
  return line.kind === 'lyrics' && line.segments[t.segment].beats !== undefined;
}
