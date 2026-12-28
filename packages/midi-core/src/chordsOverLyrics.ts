/**
 * 「和弦寫在歌詞上一行」的和弦譜 → 本專案的行內和弦譜語法（見 chordSheet.ts）。純邏輯。
 *
 * 網路上（YouTube 說明欄、和弦譜網站）的譜幾乎都是這種寫法：
 *
 * ```
 * Capo 2
 * C           G
 * 晚風吹過　小小的窗
 * ```
 *
 * 轉換規則：
 * - 和弦行：去掉 `|`、`x2` 之類的記號後，全部（或絕大多數）是看得懂的和弦。可以帶一個標籤，例如 `前奏: C G`。
 * - 和弦行下面接著一行歌詞：照欄位把和弦插進歌詞（`[C]晚風吹過…`）。
 *   全形字（中日韓文字、全形空白與標點）算 2 欄，其他字算 1 欄，這樣用全形空白對齊的中文譜也對得上。
 *   和弦落在一個全形字的中間就放在那個字前面；超過歌詞結尾就接在最後。
 * - 下面沒有歌詞的和弦行 → 小節行 `| C | G |`（原本有 `|` 就照原本分小節，沒有就一個和弦一小節）。
 * - `Capo 2`、`capo on 1st`、`移調夾 2`、`Key: G`、`原調：A` 這類整行的說明 → `{capo: 2}`、`{key: G}`；
 *   `Capo 2 (彈 G 調)` 後面的字變成註解。`拍號：3/4`、`Time: 6/8` → `{time: 3/4}`；`BPM 72`、`速度：72`、`♩=72` → `{tempo: 72}`。
 * - 小節：和弦行裡有 `|` 就照 `|` 分（整行前後都是 `|` 的 `| Am . F . |` 也算一小節），
 *   沒有 `|` 但有單獨的 `/`（`C G / Am F`）就照 `/` 分；都沒有就一個和弦一小節。
 * - 和弦行裡整個包在括號裡、又不是和弦的字（`(輕刷)`）是備註，不算看不懂的字；沒有歌詞時變成註解。
 * - 和弦行裡的 `-`、`→`、`//`、`,`、`||:`、把和弦包起來的括號 `( … )` 當成分隔記號；
 *   `(x2)`、`Amx3`、`( C G ) x 2` 的重複次數變成註解。
 *   以 `|` 開頭但夾著這些記號的行也會轉換，本來就看得懂的 `| C | G |` 不動。
 * - 全形英數的和弦（`Ｃ　　Ｇ`、`Ａｍ７`、`｜`）當半形看；欄位照原本的全形寬度算。
 * - 全部是小寫和弦的行（`am   em   f   g`）：至少 2 個、至少一個帶性質（`m`、`7`、`sus4`…），
 *   而且下面接著歌詞行，才當和弦行，根音（和低音）改成大寫。`e a d g b e`、`a b c d` 這種沒有性質的不算。
 * - 和弦直接寫在歌詞中間、沒有方括號（`C 晚風吹過 G 小小的窗` → `[C]晚風吹過 [G]小小的窗`）：
 *   以和弦開頭、至少 2 個和弦、其他用空白隔開的每一段都有中日韓文字、整行至少 4 個中日韓文字，
 *   而且整份譜至少有 2 行這樣寫才轉。連著的兩個和弦中間留空白（`[C] [G]…`），各彈一整份。
 *   英文歌詞（`Am I dreaming`、`A day in the life`）不轉。
 * - 段落標籤：`【主歌】`、`〔副歌〕`、`［間奏］`（括號裡是常見的段落名稱，可加數字或 A/B），
 *   以及整行只有 `Verse 1`、`Chorus`、`Pre-Chorus 2`、`Intro`、`Bridge`、`Outro` 這類英文段落名稱 → `主歌:`、`Verse 1:`。
 *   `【歌名】` 這種不是段落名稱的不動。
 * - 其他行原樣保留。
 *
 * convertMetaLines 只做整行的說明（移調夾、調、拍號、速度）與段落標籤，其他行一個字都不動；
 * 給「不需要整份轉換」的譜（已經是行內和弦、或只有小節行）在匯入時用。
 */
import { isChordName } from './chords';
import { parseChordSheet, splitChordBeats } from './chordSheet';

// ───────────────────────── 欄寬 ─────────────────────────

/** 全形（佔 2 欄）的字：中日韓文字、注音、假名、韓文、全形空白與標點、全形英數 */
function isWide(cp: number): boolean {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3040 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

const TAB = 4;

/** 一行裡每個字（以 code point 計）開始與結束的欄位 */
function columns(line: string): { ch: string; start: number; end: number }[] {
  const out: { ch: string; start: number; end: number }[] = [];
  let col = 0;
  for (const ch of line) {
    const cp = ch.codePointAt(0)!;
    const w = ch === '\t' ? TAB - (col % TAB) : isWide(cp) ? 2 : 1;
    out.push({ ch, start: col, end: col + w });
    col += w;
  }
  return out;
}

/** 這行的顯示寬度（欄數） */
export function displayWidth(line: string): number {
  const cols = columns(line);
  return cols.length ? cols[cols.length - 1].end : 0;
}

// ───────────────────────── 全形、小寫 ─────────────────────────

/** 全形英數與符號（Ａ–Ｚ、０–９、＃、／、｜…）→ 半形 */
function toHalfWidth(s: string): string {
  return s.replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

/** 小寫的和弦（`am`、`d/f#`）→ 根音與低音大寫（`Am`、`D/F#`） */
function capitalizeChord(s: string): string {
  return s.replace(/^[a-g]/, (c) => c.toUpperCase()).replace(/\/([a-g])/, (_, c: string) => `/${c.toUpperCase()}`);
}

// ───────────────────────── 和弦行 ─────────────────────────

interface Token {
  text: string;
  col: number;
  kind: 'chord' | 'bar' | 'repeat' | 'other' | 'note';
}

/** 和弦行裡可以出現、但不是和弦的記號 */
const BAR_RE = /^[|/\\\-–—%.:→,，、]+$/;
const REPEAT_RE = /^\(?[x×]\s*\d+\)?$|^\(?\d+\s*[x×]\)?$/i;
const NC_RE = /^\(?n\.?\s*c\.?\)?$/i;

function stripParens(t: string): string {
  return /^\(.+\)$/.test(t) ? t.slice(1, -1) : t;
}

function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let cur = '';
  let curCol = 0;
  for (const c of columns(line)) {
    if (/\s/.test(c.ch)) {
      if (cur) out.push(classify(cur, curCol));
      cur = '';
      continue;
    }
    // `|` 自己就是一個記號，即使和和弦黏在一起（|C|G|）；全形 ｜ 也是
    if (c.ch === '|' || c.ch === '｜') {
      if (cur) out.push(classify(cur, curCol));
      out.push({ text: '|', col: c.start, kind: 'bar' });
      cur = '';
      continue;
    }
    if (!cur) curCol = c.start;
    cur += c.ch;
  }
  if (cur) out.push(classify(cur, curCol));
  // 分開寫的重複次數（`) x 2`、`(x 2)`）併成一個重複記號
  const merged: Token[] = [];
  for (let i = 0; i < out.length; i++) {
    const t = out[i];
    const next = out[i + 1];
    if (t.kind === 'other' && /^[()]?[x×]$/i.test(t.text) && next && /^\d+[)）]?$/.test(next.text)) {
      merged.push({ text: `x${next.text.replace(/[)）]$/, '')}`, col: t.col, kind: 'repeat' });
      i++;
      continue;
    }
    merged.push(t);
  }
  // 黏在和弦後面的重複次數（`Amx3`）拆成和弦加重複記號
  return merged.flatMap((t) => {
    const m = t.kind === 'other' ? /^(.+?)([x×]\d+)$/i.exec(t.text) : null;
    return m && isChordName(m[1])
      ? [{ text: m[1], col: t.col, kind: 'chord' as const }, { text: m[2], col: t.col + m[1].length, kind: 'repeat' as const }]
      : [t];
  });
}

function classify(raw: string, col: number): Token {
  // 黏在和弦後面的逗號（`G, C`）不算
  const trimmed = raw.length > 1 ? raw.replace(/[,，、]+$/, '') : raw;
  const t = classifyHalfWidth(toHalfWidth(trimmed), col);
  // 看不懂的字照原文（全形英數留全形），只有全形括號照舊換成半形，`）x 2` 才併得成重複記號
  return t.kind === 'other' && t.text !== 'N.C.' ? { ...t, text: trimmed.replace(/（/g, '(').replace(/）/g, ')') } : t;
}

/** text 已經是半形（全形括號、全形英數都換掉了） */
function classifyHalfWidth(text: string, col: number): Token {
  if (isChordName(stripParens(text))) return { text: stripParens(text), col, kind: 'chord' };
  // 把一串和弦包起來的括號：`(`、`)`，或黏在第一個、最後一個和弦上的 `(Em7`、`D/F#)`
  if (/^[()]+$/.test(text)) return { text, col, kind: 'bar' };
  const open = /^\((.+)$/.exec(text);
  if (open && !open[1].includes(')') && isChordName(open[1])) return { text: open[1], col, kind: 'chord' };
  const close = /^(.+)\)$/.exec(text);
  if (close && !close[1].includes('(') && isChordName(close[1])) return { text: close[1], col, kind: 'chord' };
  if (/^\)[x×]\d+$/i.test(text)) return { text: text.slice(1), col, kind: 'repeat' };
  if (BAR_RE.test(text)) return { text, col, kind: 'bar' };
  if (REPEAT_RE.test(text)) return { text, col, kind: 'repeat' };
  if (NC_RE.test(text)) return { text: 'N.C.', col, kind: 'other' };
  // 整個包在括號裡的備註（`(輕刷)`、`（漸強）`）
  if (/^\([^()]+\)$/.test(text)) return { text: text.slice(1, -1), col, kind: 'note' };
  return { text, col, kind: 'other' };
}

interface ChordLine {
  label: string | null;
  tokens: Token[];
}

/** 「用到的和弦」「調弦」這種標籤後面的和弦不是要彈的段落，整行當文字 */
const NOT_PLAYED_LABEL = /^(?:chords?|chords used|tuning|和弦|使用和弦|用到的和弦|和弦表|調弦|定弦|调弦|調音|调音)$/i;
const TUNING_LINES = new Set(['E A D G B E', 'G C E A', 'D A D G B E', 'D G B E']);

const LABEL_RE = /^(\s*)([^\s:：|[\]{}]{1,12})\s*[:：]\s*(.*)$/;

/**
 * 判斷是不是和弦行。看不懂的字（不是和弦、也不是 | 或 x2）不能超過 1/4，
 * 而且至少要有 2 個和弦才容許有看不懂的字——所以 `Am I dreaming` 不算和弦行。
 * 只有一個和弦的行（例如 `G`）算和弦行。
 */
function chordLine(line: string): ChordLine | null {
  if (!line.trim() || /[[\]{}]/.test(line) || line.trim().startsWith('#')) return null;
  const tokens = tokenize(line);
  // 調弦（E A D G B E、G C E A）不是和弦
  if (TUNING_LINES.has(tokens.map((t) => t.text).join(' '))) return null;
  const check = (ts: Token[]) => {
    const chords = ts.filter((t) => t.kind === 'chord').length;
    const others = ts.filter((t) => t.kind === 'other' && t.text !== 'N.C.').length;
    if (chords === 0) return false;
    if (others === 0) return true;
    return chords >= 2 && others / (chords + others) <= 0.25;
  };
  // 帶標籤：`前奏: C G Am F`、`Intro：| C | G |`（先看標籤，不然標籤會被當成一個看不懂的字）
  const m = LABEL_RE.exec(line);
  if (m && NOT_PLAYED_LABEL.test(m[2])) return null;
  if (m && !isChordName(m[2]) && m[3].trim()) {
    // 標籤行只會變成小節行，欄位不重要
    const rest = tokenize(m[3]);
    if (check(rest)) return { label: m[2], tokens: rest };
  }
  return check(tokens) ? { label: null, tokens } : null;
}

// ───────────────────────── 移調夾、調 ─────────────────────────

const CAPO_RE = /^(?:capo|移調夾|移调夹|變調夾|变调夹|夾|夹)\s*[:：]?\s*(?:on\s*(?:the\s*)?)?(?:第\s*)?(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:格|品|fret)?$/i;
/** 以移調夾說明開頭、後面還有別的字（`Capo 2 (彈 G 調)`） */
const CAPO_PREFIX_RE = /^((?:capo|移調夾|移调夹|變調夾|变调夹)\s*[:：]?\s*(?:on\s*(?:the\s*)?)?(?:第\s*)?\d{1,2}\s*(?:st|nd|rd|th)?\s*(?:格|品|fret)?)\s*[(（,，:：-]\s*(.+?)[)）]?$/i;
const KEY_RE = /^(?:key|原調|調性|調)\s*[:：=]?\s*([A-G][#b♯♭]?m?)\s*(?:調)?$/i;
/** 拍號（`/` 在切分之前已經換成 ∕，免得被當成分隔） */
const TIME_RE = /^(?:time(?:\s*signature)?|拍號|拍子|节拍|拍号|節拍)\s*[:：=]?\s*(\d{1,2})\s*∕\s*(\d{1,2})\s*(?:拍)?$/i;
const TEMPO_RE = /^(?:(?:bpm|tempo|速度|♩|♪)\s*[:：=]?\s*(\d{2,3})\s*(?:bpm)?|(\d{2,3})\s*bpm)$/i;

/** 整行是移調夾／調的說明（可以兩個寫在一起，例如 `Capo 2, Key: G`）就回傳對應的指令，否則 null */
function metaLine(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  // 拍號的 3/4：先把數字之間的 / 換掉，才不會被下面當成分隔記號切開
  const parts = trimmed
    .replace(/(\d)\s*\/\s*(\d)/g, '$1∕$2')
    .split(/[,，;；/、｜]|\s{2,}|　/)
    .map((p) => p.trim().replace(/[。.]$/, ''))
    .filter(Boolean);
  if (!parts.length) return null;
  // 整行都是說明（`Capo 2, 拍號 3/4, ♩=90`）優先；不是的話才看「Capo 2 後面接備註」
  const all = metaLineParts(parts);
  if (all) return all;
  const prefix = CAPO_PREFIX_RE.exec(trimmed);
  if (prefix) {
    const capo = metaLineParts([prefix[1]]);
    if (capo) return [...capo, `{comment: ${prefix[2].trim()}}`];
  }
  return null;
}

function metaLineParts(parts: string[]): string[] | null {
  const out: string[] = [];
  for (const p of parts) {
    const capo = CAPO_RE.exec(p);
    const key = KEY_RE.exec(p);
    const time = TIME_RE.exec(p);
    const tempo = TEMPO_RE.exec(p);
    if (capo) out.push(`{capo: ${Number(capo[1])}}`);
    else if (key && isChordName(key[1])) out.push(`{key: ${key[1]}}`);
    else if (time && Number(time[1]) > 0 && [1, 2, 4, 8, 16].includes(Number(time[2]))) out.push(`{time: ${Number(time[1])}/${Number(time[2])}}`);
    else if (tempo && Number(tempo[1] ?? tempo[2]) >= 30 && Number(tempo[1] ?? tempo[2]) <= 300) out.push(`{tempo: ${Number(tempo[1] ?? tempo[2])}}`);
    else return null;
  }
  return out;
}

// ───────────────────────── 段落標籤 ─────────────────────────

/** 常見的段落名稱（中文可加數字、A/B、一二三） */
// eslint-disable-next-line arpeglow/han-text -- 比對譜裡寫的段落名稱，不是介面文字
const SECTION_ZH = '(?:主歌|副歌|前奏|間奏|间奏|尾奏|橋段|桥段|導歌|导歌|預副歌|预副歌|過門|过门|結尾|结尾|獨奏|独奏)\\s*(?:\\d{1,2}|[A-Da-d]|[一二三四])?';
const SECTION_EN = '(?:intro|verse|pre-?\\s?chorus|chorus|bridge|interlude|solo|outro|ending)(?:\\s*\\d{1,2})?';
const BRACKET_SECTION_RE = new RegExp(`^[【〔［]\\s*(${SECTION_ZH}|${SECTION_EN})\\s*[】〕］]$`, 'i');
const WORD_SECTION_RE = new RegExp(`^(${SECTION_EN})$`, 'i');
/** chordSheet.ts 的 `主歌:` 標籤最多 12 個字 */
const MAX_LABEL = 12;

/** 整行是段落標籤（`【主歌】`、`〔副歌〕`、`Verse 1`、`Chorus`）就回傳 `主歌:` 這種標籤行，否則 null */
function sectionLine(line: string): string | null {
  const t = line.trim();
  const m = BRACKET_SECTION_RE.exec(t) ?? WORD_SECTION_RE.exec(t);
  if (!m) return null;
  const label = m[1].replace(/\s+/g, ' ').trim();
  return label.length <= MAX_LABEL ? `${label}:` : null;
}

// ───────────────────────── 沒有方括號的行內和弦、小寫和弦行 ─────────────────────────

const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7a3\uf900-\ufaff]/gu;

/**
 * `C 晚風吹過 G 小小的窗` → `[C]晚風吹過 [G]小小的窗`；不是這種行就回傳 null。
 * 以和弦開頭、至少 2 個和弦，其他每一段（空白隔開）都要有中日韓文字，整行至少 4 個中日韓文字。
 * 整份譜至少 2 行才轉，由 inlineLines 決定。
 */
function bareInlineLine(line: string): string | null {
  const t = line.trim();
  if (!t || /[[\]{}|｜]/.test(t)) return null;
  const words = t.split(/\s+/);
  const chord = (w: string) => (isChordName(toHalfWidth(w)) ? toHalfWidth(w) : null);
  if (!chord(words[0])) return null;
  let chords = 0;
  let cjk = 0;
  for (const w of words) {
    if (chord(w)) chords++;
    else {
      const n = w.match(CJK_RE)?.length ?? 0;
      if (!n) return null;
      cjk += n;
    }
  }
  if (chords < 2 || cjk < 4) return null;
  let out = '';
  let prevChord = false;
  for (const w of words) {
    const c = chord(w);
    if (c) out += `${out ? ' ' : ''}[${c}]`;
    else out += `${prevChord ? '' : ' '}${w}`;
    prevChord = c !== null;
  }
  return out;
}

/** 要轉換的「沒有方括號的行內和弦」行（行號 → 轉換結果）。少於 2 行就都不轉，免得把一行說明當成歌詞 */
function inlineLines(lines: string[]): Map<number, string> {
  const found = new Map<number, string>();
  lines.forEach((l, i) => {
    if (isCleanBarLine(l) || chordLine(l)) return;
    const conv = bareInlineLine(l);
    if (conv) found.set(i, conv);
  });
  return found.size >= 2 ? found : new Map();
}

/**
 * 小寫和弦只認常見的性質寫法（不用 isChordName 的全部別名：`do`、`go` 的 o 是 dim 的別名，會把英文當成和弦）。
 * 第 2 組是性質，沒有就是單一字母。
 */
const LOWER_CHORD_RE = /^[a-g][#b♯♭]?(m7b5|maj7|m7|m6|m|7|sus[24]?|dim7?|aug|add9|6|9)?(?:\/[a-g][#b♯♭]?)?$/;

/** 只有小寫和弦的行（`am   em   f   g`）→ 改成大寫的和弦記號；不是就回傳 null。要不要當和弦行還得看下一行是不是歌詞 */
function lowerChordTokens(line: string): Token[] | null {
  if (!line.trim() || /[A-Z\uff21-\uff3a[\]{}]/.test(line)) return null;
  const tokens = tokenize(line);
  if (tokens.length < 2 || tokens.some((t) => t.kind !== 'other')) return null;
  const words = tokens.map((t) => toHalfWidth(t.text));
  if (!words.every((w) => LOWER_CHORD_RE.test(w))) return null;
  // 至少一個帶性質（m、7、sus4…）；只有單一字母（a b c d、e a d g b e）可能是別的東西
  if (!words.some((w) => LOWER_CHORD_RE.exec(w)![1])) return null;
  const caps = tokens.map((t, i) => ({ ...t, text: capitalizeChord(words[i]), kind: 'chord' as const }));
  return caps.every((t) => isChordName(t.text)) ? caps : null;
}

// ───────────────────────── 轉換 ─────────────────────────

/** 把和弦依欄位插進歌詞。和弦落在全形字中間就放在那個字前面；超過結尾就接在最後 */
function mergeIntoLyrics(chords: Token[], lyric: string): string {
  const cols = columns(lyric);
  const inserts = new Map<number, string[]>();
  for (const t of chords) {
    let idx = cols.findIndex((c) => t.col < c.end);
    if (idx < 0) idx = cols.length;
    if (!inserts.has(idx)) inserts.set(idx, []);
    inserts.get(idx)!.push(`[${t.text}]`);
  }
  let out = '';
  cols.forEach((c, i) => {
    out += (inserts.get(i) ?? []).join('') + c.ch;
  });
  out += (inserts.get(cols.length) ?? []).join('');
  return out.replace(/\s+$/, '');
}

/** 沒有歌詞的和弦行 → 小節行（加上重複記號的註解） */
function toBars(line: ChordLine): string[] {
  const bars: string[][] = [[]];
  // 只有夾在和弦之間的 | 才算分小節（開頭的 `||:`、結尾的 `|` 不算）
  const isChord = (t: Token) => t.kind === 'chord' || t.kind === 'other';
  const between = (sep: string) =>
    line.tokens.some((t, i) => t.text === sep && line.tokens.slice(0, i).some(isChord) && line.tokens.slice(i + 1).some(isChord));
  // 前後都是單獨的 `|`（`| Am . F . |`）：整行就是一小節，不是一個和弦一小節
  const marks = line.tokens.filter((t) => t.kind !== 'repeat' && t.kind !== 'note');
  const bounded =
    marks.length > 2 && marks[0].text === '|' && marks[1].text !== '|' && marks[marks.length - 1].text === '|' && marks[marks.length - 2].text !== '|';
  const hasPipes = between('|') || bounded;
  // 沒有 `|` 時，單獨的 `/` 也是小節線（`C G / Am F`）；`//` 照舊只是分隔記號
  const sep = hasPipes ? '|' : between('/') ? '/' : null;
  const repeats: string[] = [];
  const notes: string[] = [];
  for (const t of line.tokens) {
    if (t.text === sep) {
      if (bars[bars.length - 1].length) bars.push([]);
      continue;
    }
    if (t.text === '|') continue;
    if (t.kind === 'repeat') {
      repeats.push(t.text.replace(/[()]/g, ''));
      continue;
    }
    if (t.kind === 'note') {
      notes.push(t.text);
      continue;
    }
    if (t.kind === 'bar') continue;
    if (sep) bars[bars.length - 1].push(t.text);
    else bars.push([t.text]);
  }
  const filled = bars.filter((b) => b.length);
  const out: string[] = [];
  if (filled.length) out.push('| ' + filled.map((b) => b.join(' ')).join(' | ') + ' |');
  if (repeats.length || notes.length) out.push(`{comment: ${[...repeats, ...notes].join(' ')}}`);
  return out;
}

/** 可以當成「和弦下面那行歌詞」的行 */
function isLyricLine(line: string | undefined): line is string {
  if (line === undefined || !line.trim()) return false;
  const t = line.trim();
  if (t.startsWith('{') || t.startsWith('#') || t.startsWith('|')) return false;
  if (/^\[[^\]]*\]$/.test(t)) return false;
  if (/^[^[\]{}|:：]{1,12}[:：]$/.test(t)) return false;
  if (chordLine(line) || metaLine(line) || sectionLine(line)) return false;
  // 沒有方括號的行內和弦、小寫和弦行自己就是和弦，不是上一行和弦要插進去的歌詞
  if (bareInlineLine(line) || lowerChordTokens(line)) return false;
  return true;
}

/** 以 `|` 開頭、本來就看得懂的小節行（`| C | F G |`）；`||: D - F#m` 這種有記號的要轉換 */
function isCleanBarLine(line: string): boolean {
  if (!line.trim().startsWith('|')) return false;
  const l = parseChordSheet(line).lines[0];
  return l?.kind === 'bars' && l.segments.every((s) => !s.invalid);
}

/** 已經是行內和弦語法（有看得懂的 `[C]`）？ */
function hasInlineChords(text: string): boolean {
  const re = /\[([^\]\n]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (isChordName(splitChordBeats(m[1]).chord)) return true;
  return false;
}

/**
 * 這段文字看起來是「和弦在歌詞上一行」的寫法嗎？
 * 條件：沒有行內和弦 `[C]`、至少有一行和弦行（不算本來就看得懂的小節行；小寫和弦行要接著歌詞）
 * 或至少 2 行沒有方括號的行內和弦，而且轉換真的會改變內容。
 * 只有說明行、段落標籤要轉的不算（那種用 convertMetaLines）。
 * 轉換後的結果一定回傳 false。
 */
export function looksLikeChordsOverLyrics(text: string): boolean {
  if (hasInlineChords(text)) return false;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const hasChordLine = lines.some(
    (l, i) => (!isCleanBarLine(l) && chordLine(l) !== null) || (lowerChordTokens(l) !== null && isLyricLine(lines[i + 1])),
  );
  if (!hasChordLine && inlineLines(lines).size === 0) return false;
  // 轉換後完全一樣（例如已經轉過、只剩 `| N.C. | C |`）就不用再提議
  return convertChordsOverLyrics(text) !== lines.map((l) => l.replace(/\s+$/, '')).join('\n');
}

/** 把「和弦在歌詞上一行」的譜轉成行內和弦語法。看不懂的行原樣保留；不會丟例外 */
export function convertChordsOverLyrics(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const inline = inlineLines(lines);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const meta = metaLine(line);
    if (meta) {
      out.push(...meta);
      continue;
    }
    const section = sectionLine(line);
    if (section) {
      out.push(section);
      continue;
    }
    const cl = isCleanBarLine(line) ? null : chordLine(line);
    if (!cl) {
      const bare = inline.get(i);
      const lower = bare ? null : lowerChordTokens(line);
      if (bare) out.push(bare);
      else if (lower && isLyricLine(lines[i + 1])) {
        out.push(mergeIntoLyrics(lower, lines[i + 1]));
        i++;
      } else out.push(line.replace(/\s+$/, ''));
      continue;
    }
    if (cl.label) out.push(`${cl.label}:`);
    const next = lines[i + 1];
    const chords = cl.tokens.filter((t) => t.kind === 'chord' || t.kind === 'other');
    if (!cl.label && chords.length && isLyricLine(next)) {
      const notes = cl.tokens.filter((t) => t.kind === 'note').map((t) => t.text);
      if (notes.length) out.push(`{comment: ${notes.join(' ')}}`);
      out.push(mergeIntoLyrics(chords, next));
      i++;
      continue;
    }
    out.push(...toBars(cl));
  }
  return out.join('\n');
}

/**
 * 只轉整行的說明（`Capo 2`、`Key: G`、`拍號：3/4`、`BPM 72` → `{capo}` `{key}` `{time}` `{tempo}`）
 * 與段落標籤（`【主歌】`、`Verse 1` → `主歌:`、`Verse 1:`），其他行原樣保留（連行尾空白都不動）。
 * 給不需要整份轉換的譜用：已經是行內和弦 `[C]…`、或只有小節行。轉過再轉結果一樣。
 */
export function convertMetaLines(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => metaLine(line) ?? sectionLine(line) ?? [line])
    .join('\n');
}
