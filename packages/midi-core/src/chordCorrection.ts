/**
 * 和弦譜的 AI 校正：把和弦寫成 prompt、讀回 AI 的修改清單、檢查、套用。純邏輯，不連網路。
 * 想法和 noteCorrection.ts 一樣：把關的是 parseChordReply，不是 prompt。
 *
 * - AI 只能指定「第幾個和弦改成什麼」，不能改寫整份譜；套用時只換掉原文裡那個和弦的幾個字（chordTokens.ts）。
 * - 也可以建議歌詞行的某個和弦幾拍（`[C:2]`），所以會送每個和弦唱「幾個字」，只有數字。
 * - **不送歌詞**：只送和弦、字數、拍數、小節、段落、調、移調夾、速度、拍號與樂器。歌詞可能躲在別的地方，所以：
 *   段落標籤只送認得的段落名稱（主歌、Verse 2），其他的只寫「第幾段」；方括號裡不像和弦的字寫成 ?；
 *   {key} 不是調名就不送；歌名、演出者、註解都不送。
 */
import { cleanReason, extractJson, MAX_REPLY_CHARS, type JsonError } from './aiReply';
import { estimateKey } from './chordKey';
import { sungCounts } from './chordBeats';
import { blockBeats, chordTimeline, sheetBlocks } from './chordSheet';
import { normalizeChord, parseChord } from './chords';
import { DEFAULT_LOCALE, getLocale } from './i18n';
import { promptLanguage } from './promptLanguage';
import { applyTextEdits, tokenizeSheet, type ChordToken } from './chordTokens';

export const CHORD_CORRECTION_VERSION = 1;
/** 一次最多幾個和弦；一般的歌不到 300 個 */
export const MAX_CHORDS = 1000;

export interface ChordEdit {
  index: number;
  /** 改之前的寫法，用來確認編號沒有對錯 */
  from: string;
  to: string;
  /** 這個和弦改成幾拍；沒有就是不改拍數 */
  beats?: number;
  reason: string;
}

export interface ChordCorrectionInput {
  /** 這份內容的識別碼：送出的內容只要不同就不同 */
  id: string;
  /** 送出的和弦與說明（不含歌詞） */
  payload: string;
  tokens: readonly ChordToken[];
  /** 歌詞行每個和弦現在幾拍（ChordToken.index → 拍數）；小節行與看不懂的沒有 */
  beats: ReadonlyMap<number, number>;
  beatsPerBar: number;
}

const HIDDEN = '?';
/** 看不懂、但寫法像和弦的字才送出去（am7、Cmaj13）；`[Girl]`、`[啦]` 這種可能是歌詞 */
const CHORDISH = /^[A-Ga-g][#b♯♭]?(?:maj|min|dim|aug|sus|add|dom|alt|mi|ma|M|m|no(?=\d)|o(?=7)|ø|°|Δ|\+|-|[#b]|\d|[()/,]|\/[A-Ga-g])*$/;
const shown = (t: ChordToken) => (!t.invalid || CHORDISH.test(t.chord) ? t.chord : HIDDEN);

/** 認得的段落名稱 → 送給 AI 的寫法 */
const SECTIONS: [RegExp, string][] = [
  [/^(?:前奏|intro)/i, 'intro'],
  [/^(?:預副歌|预副歌|導歌|导歌|pre-?\s*chorus)/i, 'pre-chorus'],
  [/^(?:主歌|verse)/i, 'verse'],
  [/^(?:副歌|chorus)/i, 'chorus'],
  [/^(?:橋段|桥段|bridge)/i, 'bridge'],
  [/^(?:間奏|间奏|過門|过门|interlude)/i, 'interlude'],
  [/^(?:獨奏|独奏|solo)/i, 'solo'],
  [/^(?:尾奏|結尾|结尾|outro|ending)/i, 'outro'],
];
function sectionName(label: string): string | null {
  for (const [re, name] of SECTIONS) {
    const m = re.exec(label.trim());
    if (!m) continue;
    const rest = label.trim().slice(m[0].length).trim();
    if (!rest) return name;
    if (/^(?:\d{1,2}|[A-Da-d]|[一二三四])$/.test(rest)) return `${name} ${rest}`;
  }
  return null;
}

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 從原文整理出要送的內容。沒有看得懂的和弦就是 null */
export function chordCorrectionInput(text: string, instrument?: 'guitar' | 'ukulele'): ChordCorrectionInput | null {
  const tokenized = tokenizeSheet(text);
  const { sheet, tokens } = tokenized;
  const valid = tokens.filter((t) => !t.invalid);
  if (!valid.length) return null;
  const { meta } = sheet;
  const written = meta.key && parseChord(meta.key) ? meta.key : null;
  const guess = written ? '' : estimateKey(valid.map((t) => t.chord)).candidates.join(' or ');
  const about = [
    instrument && `Instrument: ${instrument}`,
    written ? `Key written on the sheet: ${written}` : guess ? `Key: not written; estimated from the chords: ${guess}` : 'Key: not written',
    meta.capo !== undefined && `Capo: ${meta.capo} (chords are the shapes played, not transposed)`,
    meta.tempo !== undefined && `Tempo: ${meta.tempo} BPM`,
  ].filter(Boolean);

  const { events, beatsPerBar } = chordTimeline(sheet);
  about.push(`Meter: ${beatsPerBar}/${meta.time?.den ?? 4}${meta.time ? '' : ' (not written, assumed)'}`);
  const sung = sungCounts(tokenized);
  const eventBeats = new Map(events.map((e) => [`${e.line}:${e.segment}`, e.beats]));
  const beats = new Map<number, number>();
  for (const t of valid) {
    const b = t.bar === null ? eventBeats.get(`${t.line}:${t.segment}`) : undefined;
    if (b !== undefined) beats.set(t.index, b);
  }

  const rows: string[] = [];
  const blocks = sheetBlocks(sheet);
  let part = 0;
  let block = -1;
  sheet.lines.forEach((line, i) => {
    if (line.kind !== 'lyrics' && line.kind !== 'bars') return;
    const list = tokens.filter((t) => t.line === i);
    if (!list.length) return;
    if (blocks[i] !== block) {
      block = blocks[i];
      part++;
      const label = sheet.lines.find((l, k) => blocks[k] === block && l.kind === 'section');
      const name = label?.kind === 'section' ? sectionName(label.label) : null;
      const each = blockBeats(sheet, i);
      rows.push(`[part ${part}${name ? `: ${name}` : ''}${each === null ? '' : `; ${each} beats per chord`}]`);
    }
    const usual = blockBeats(sheet, i);
    const cell = (t: ChordToken) => {
      const b = beats.get(t.index);
      return `${t.index}:${shown(t)}${b === undefined ? '' : ` (${sung.get(t.index) ?? 0}${b === usual ? '' : `, ${b} beats`})`}`;
    };
    if (line.kind === 'lyrics') rows.push(list.map(cell).join('  '));
    else {
      const bars = Math.max(...line.segments.map((s) => s.bar ?? 0)) + 1;
      rows.push(`| ${Array.from({ length: bars }, (_, b) => list.filter((t) => t.bar === b).map(cell).join(' ') || '-').join(' | ')} |`);
    }
  });
  const payload = `${about.join('\n')}\n\n${rows.join('\n')}`;
  return { id: hash(payload), payload, tokens, beats, beatsPerBar };
}

const RULES = `You are proofreading the chords of a song sheet that a player copied from the web. You cannot hear the song and you do not get the lyrics, the title or the artist. Judge only from the chords.

Each chord is written index:chord. A line between "|" is bars ("-" keeps the previous chord). Other lines are one lyric line each, chords in order; the number in parentheses is how many syllables are sung on that chord. Each of those chords lasts the "beats per chord" of its part unless its own beats are written after the syllable count. "${HIDDEN}" is text that is not a chord.

Typical copying errors:
- A lost or extra "m" (A instead of Am), a lost "#", "b" or "7", a wrong letter.
- One pass of a repeated progression that differs from the other passes for no musical reason.
- The same slip in every repeat, because the section was copied and pasted. Being repeated does not make a chord right: compare it with how the same root is written in the rest of the sheet, and look at the chord after it. For example F# in a song that otherwise has F#m7, going to D and not to a B chord.
- A chord name that cannot be read (lower case, a typo).

These are usually intended, leave them alone:
- Borrowed chords and secondary dominants: III or III7 before vi, bVII, minor iv, II7 before V, V7 of the next chord.
- A key change, a last chorus moved up, a different ending of a repeated progression.
- Simplified or enriched versions of the same chord (G and Gsus4, C and Cadd9).

Beats: sheets rarely say how long a chord lasts, so every chord in a lyric line starts as one bar. Often two neighbouring chords really share a bar. Signs: both carry clearly fewer syllables than the other chords of the part, and halving them makes the part 4, 8, 12 or 16 bars long. Then give both chords their beats, in every repeat of the part. Few syllables alone is not enough: held notes at the end of a phrase are also short.

Rules:
- The player sees each suggestion with its reason, tries it by ear and decides. Suggest an edit when a copying error is clearly more likely than the chord being intended. Do not list mere possibilities; if every chord makes sense, an empty list is the right answer.
- Check every chord outside the key one by one before you answer: either the next chord explains it, or it is a likely error.
- Do not reharmonise, simplify or decorate. You can only replace one chord with one chord; you cannot add, remove or move chords.
- Change beats only for chords in lyric lines, never between "|".`;

/** 範例裡的理由：跟要求的語言一樣，模型才不會照範例的語言寫 */
const EXAMPLE_REASONS: Readonly<Record<string, readonly [swap: string, beats: string]>> = {
  // eslint-disable-next-line arpeglow/han-text -- 送給 AI 的 prompt，不是介面文字
  'zh-TW': ['其他段落同一個位置都是 Am', '字數少，和下一個和弦合成一小節'],
  en: ['The other passes have Am in this place', 'Few syllables, so it shares a bar with the next chord'],
};

const format = (id: string, [swap, beats] = EXAMPLE_REASONS[getLocale()] ?? EXAMPLE_REASONS[DEFAULT_LOCALE]) => `Reply with one JSON object in a \`\`\`json code block and nothing else:
{"version":${CHORD_CORRECTION_VERSION},"sheet":"${id}","edits":[
{"index":12,"from":"A","to":"Am","beats":0,"reason":"${swap}"},
{"index":15,"from":"C","to":"C","beats":2,"reason":"${beats}"}]}
- The edits above only show the format. index and from must be exactly as in the list. At most one edit per index.
- to: one chord name such as Am, G7, Cadd9, F#m7b5, D/F#.
- beats: how many beats the chord should last, a whole number; 0 keeps its beats. To change only the beats, repeat the same chord name in to.
- reason: one short sentence in ${promptLanguage()}.
- No changes needed: "edits":[]`;

export function buildChordPrompt(input: ChordCorrectionInput): string {
  return [RULES, input.payload, format(input.id)].join('\n\n');
}

/** 回覆讀不出來時，請 AI 重回一次 */
export function buildChordRepairPrompt(input: ChordCorrectionInput): string {
  return `Your last reply could not be read (it was incomplete or not in the required format). Send the complete answer again.\n\n${format(input.id)}`;
}

/** 支援結構化輸出的服務用這個格式要求回覆；內容仍由 parseChordReply 檢查 */
export const CHORD_REPLY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    version: { type: 'integer' },
    sheet: { type: 'string' },
    edits: {
      type: 'array',
      items: {
        type: 'object',
        properties: { index: { type: 'integer' }, from: { type: 'string' }, to: { type: 'string' }, beats: { type: 'integer' }, reason: { type: 'string' } },
        required: ['index', 'from', 'to', 'beats', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['version', 'sheet', 'edits'],
  additionalProperties: false,
};

export type ChordReplyError = 'too-long' | JsonError | 'wrong-version' | 'wrong-sheet';
export type ChordSkipReason = 'bad-value' | 'unknown-index' | 'wrong-from' | 'bad-chord' | 'bad-beats' | 'no-change' | 'duplicate';
export type ChordReplyResult =
  | { ok: true; edits: ChordEdit[]; skipped: { reason: ChordSkipReason; raw: unknown }[] }
  | { ok: false; error: ChordReplyError };

/** 讀 AI 的回覆。整份有問題（譜改過了、被截斷）就拒收；個別修改有問題只略過那幾項 */
export function parseChordReply(text: string, input: ChordCorrectionInput): ChordReplyResult {
  if (text.length > MAX_REPLY_CHARS) return { ok: false, error: 'too-long' };
  const { value, error } = extractJson(text);
  if (!value) return { ok: false, error: error ?? 'no-json' };
  if (value.version !== CHORD_CORRECTION_VERSION) return { ok: false, error: 'wrong-version' };
  if (value.sheet !== input.id) return { ok: false, error: 'wrong-sheet' };
  if (!Array.isArray(value.edits)) return { ok: false, error: 'bad-shape' };
  const edits = new Map<number, ChordEdit>();
  const skipped: { reason: ChordSkipReason; raw: unknown }[] = [];
  for (const raw of value.edits) {
    const e = parseEdit(raw, input);
    if (typeof e === 'string') skipped.push({ reason: e, raw });
    else if (edits.has(e.index)) skipped.push({ reason: 'duplicate', raw });
    else edits.set(e.index, e);
  }
  return { ok: true, edits: [...edits.values()].sort((a, b) => a.index - b.index), skipped };
}

function parseEdit(raw: unknown, input: ChordCorrectionInput): ChordEdit | ChordSkipReason {
  if (!raw || typeof raw !== 'object') return 'bad-value';
  const e = raw as Record<string, unknown>;
  // 有些模型會把編號寫成字串 "12"
  const index = typeof e.index === 'string' && /^\d+$/.test(e.index.trim()) ? Number(e.index) : e.index;
  if (typeof index !== 'number' || !Number.isInteger(index) || typeof e.from !== 'string' || typeof e.to !== 'string') return 'bad-value';
  const token = input.tokens[index];
  if (!token || shown(token) === HIDDEN) return 'unknown-index';
  if (e.from.trim() !== token.chord) return 'wrong-from';
  const to = e.to.trim();
  if (!parseChord(to)) return 'bad-chord';
  // 0 或沒寫 = 不改拍數
  const now = input.beats.get(index);
  const wanted = e.beats === undefined || e.beats === null || e.beats === 0 ? undefined : e.beats;
  if (wanted !== undefined && (typeof wanted !== 'number' || !Number.isInteger(wanted) || wanted < 1 || wanted > input.beatsPerBar * 4)) return 'bad-beats';
  // 小節行的拍數由小節線決定
  if (wanted !== undefined && token.bar !== null) return 'bad-beats';
  const beats = wanted === now ? undefined : wanted;
  const same = normalizeChord(to) === normalizeChord(token.chord);
  if (same && beats === undefined) return 'no-change';
  return { index, from: token.chord, to: same ? token.chord : to, ...(beats !== undefined && { beats }), reason: cleanReason(e.reason) };
}

/** 套用修改：只換掉那幾個和弦，其他一個字元都不動。原文裡對不上的（譜改過了）略過 */
export function applyChordEdits(text: string, edits: readonly ChordEdit[]): string {
  const { tokens } = tokenizeSheet(text);
  return applyTextEdits(
    text,
    edits.flatMap((e) => {
      const t = tokens[e.index];
      if (!t || t.chord !== e.from || !parseChord(e.to)) return [];
      if (e.beats === undefined || t.bar !== null) return [{ start: t.start, end: t.end, text: e.to }];
      // 原本寫的拍數（`:4`）一起換掉
      const old = /^\s*:\s*[\d.]+/.exec(text.slice(t.end, text.indexOf(']', t.end)))?.[0].length ?? 0;
      return [{ start: t.start, end: t.end + old, text: `${e.to}:${e.beats}` }];
    }),
  );
}
