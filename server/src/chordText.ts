/**
 * 影片說明裡的和弦偵測（吉他 / 烏克麗麗模式的 tier 1）。純函式、不做 I/O。
 *
 * 規則移植自 docs/research/chord-sheet-sources/detect.ts（研究裡人工驗證 20 筆有 19 筆正確）：
 *   - 每一行先去掉時間戳記、段落標籤（Verse:、副歌：）、反覆記號（x2）、全形字
 *   - 至少 75% 的詞是和弦名稱、而且有兩個不同的和弦，才算和弦行；調音行（E A D G B E）不算
 *   - ChordPro 行內寫法 [C] 也認得
 *   - sheet_lyrics：至少 3 組「和弦在上、歌詞在下」或 3 行有歌詞的 [C] 行內寫法
 *   - progression：至少 2 行和弦、6 個和弦（或一行小節線 | C | G |），而不只是「用到的和弦」清單
 *   - list：只有一行和弦（通常是 Chords: G C D Em）
 *
 * 伺服器不依賴 packages/midi-core（那邊匯出的是 .ts 原始碼，dist 的 node 無法直接載入），
 * 所以和弦名稱的判斷照 midi-core chords.ts 的別名表寫一份最小版本。
 */

/** 與 midi-core QUALITIES 的 aliases 相同（只用來判斷「是不是和弦名稱」與統一寫法） */
const QUALITY_ALIASES: Record<string, string[]> = {
  '': ['', 'M', 'maj', 'major'],
  m: ['m', 'min', 'mi', '-'],
  '7': ['7', 'dom7'],
  maj7: ['maj7', 'M7', 'ma7', 'Δ', 'Δ7', 'j7'],
  m7: ['m7', 'min7', 'mi7', '-7'],
  '6': ['6', 'M6', 'maj6'],
  m6: ['m6', 'min6', '-6'],
  add9: ['add9', 'add2'],
  '9': ['9'],
  sus2: ['sus2', '2'],
  sus4: ['sus4', 'sus'],
  '7sus4': ['7sus4', '7sus'],
  dim: ['dim', 'o', '°'],
  dim7: ['dim7', 'o7', '°7'],
  m7b5: ['m7b5', 'm7-5', 'min7b5', 'ø', 'ø7'],
  aug: ['aug', '+', '+5', '#5'],
  '5': ['5'],
};
const ALIAS_TO_SUFFIX = new Map<string, string>();
for (const [suffix, aliases] of Object.entries(QUALITY_ALIASES)) for (const a of aliases) ALIAS_TO_SUFFIX.set(a, suffix);

const CHORD_RE = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/;
const acc = (a: string | undefined) => (a === '♯' ? '#' : a === '♭' ? 'b' : (a ?? ''));

/** 和弦名稱的標準寫法（'CM7' → 'Cmaj7'）；不是和弦回傳 null */
export function chordName(text: string): string | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  const suffix = ALIAS_TO_SUFFIX.get(m[3].replace(/[()]/g, ''));
  if (suffix === undefined) return null;
  return m[1] + acc(m[2]) + suffix + (m[4] ? `/${m[4]}${acc(m[5])}` : '');
}

/** 全形轉半形、♯/♭ 轉 #/b */
const prep = (line: string) => line.normalize('NFKC').replace(/♯/g, '#').replace(/♭/g, 'b');

/** 去掉時間戳記、行首段落標籤、反覆記號 */
function stripNoise(line: string): { body: string; label: string | null } {
  let s = line.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ');
  let label: string | null = null;
  const m = /^\s*([^:：|[\]]{1,30})[:：]\s*([^:：]*)$/.exec(s);
  if (m && !chordName(m[1].trim())) {
    label = m[1].trim();
    s = m[2];
  }
  s = s.replace(/[([]?\s*[x×*]\s*\d+\s*[)\]]?/gi, ' ').replace(/\b\d+\s*[x×]\b/gi, ' ');
  return { body: s, label };
}

const SPLIT_RE = /[\s|,，、→>~·•\-–—=]+|\/\/|(?:\s\/\s)/;

function tokenChord(tok: string): string | null {
  const t = tok.replace(/^[([{"'`*.]+|[)\]}"'`*.;:!?]+$/g, '');
  return t ? chordName(t) : null;
}

export type LineKind = 'inline' | 'chords' | 'text' | 'blank';

export interface LineInfo {
  kind: LineKind;
  chords: string[];
  label: string | null;
  /** 行內 [C] 寫法：括號以外還有文字（歌詞） */
  hasText?: boolean;
  bars?: boolean;
}

const LETTERS = /\p{L}/u;
/** 調音、空弦名稱（E A D G B E、G C E A）不是和弦 */
const TUNINGS = new Set(['EADGBE', 'EADGB', 'EADG', 'GCEA', 'DGBE', 'ADF#B']);
const URL_IN_LINE = /https?:\/\//i;

export function classifyLine(raw: string): LineInfo {
  const line = prep(raw);
  if (!line.trim()) return { kind: 'blank', chords: [], label: null };
  if (URL_IN_LINE.test(line)) return { kind: 'text', chords: [], label: null };

  // ChordPro 行內：兩個以上括號裡的和弦
  const bracket = [...line.matchAll(/\[([^\]\n]{1,12})\]/g)].map((m) => chordName(m[1])).filter((c): c is string => c != null);
  if (bracket.length >= 2) {
    const rest = line.replace(/\[[^\]\n]{1,12}\]/g, '');
    return { kind: 'inline', chords: bracket, label: null, hasText: LETTERS.test(rest) };
  }

  if (/tuning|調音|调音|定弦|チューニング/i.test(line)) return { kind: 'text', chords: [], label: null };
  const { body, label } = stripNoise(line);
  if (TUNINGS.has(body.replace(/[^A-Ga-g#b]/g, '').toUpperCase())) return { kind: 'text', chords: [], label };
  // 只有標點的詞（反覆記號 ||: 留下的「:」）不算進比例
  const tokens = body.split(SPLIT_RE).map((t) => t.trim()).filter((t) => /[\p{L}\p{N}]/u.test(t));
  if (tokens.length >= 2) {
    const valid = tokens.map(tokenChord).filter((c): c is string => c != null);
    const distinct = new Set(valid);
    // 英文句子裡的單一字母（A、E）：兩個以上不同和弦、比例夠高；只有兩個單字母時要像和弦行那樣隔開
    const allPlainLetters = valid.every((c) => /^[A-G]$/.test(c)) && tokens.length < 3 && !/\S\s{3,}\S|[|\-–→]/.test(body);
    if (valid.length >= 2 && distinct.size >= 2 && valid.length / tokens.length >= 0.75 && !allPlainLetters) {
      return { kind: 'chords', chords: valid, label, bars: /\|/.test(body) };
    }
  }
  return { kind: 'text', chords: [], label };
}

export type ChordClass = 'sheet_lyrics' | 'progression' | 'list' | 'none';

export interface ChordReport {
  cls: ChordClass;
  /** 和弦行與行內 [C] 行的行號（0 起算） */
  lineIdx: number[];
  /** 「和弦在上、歌詞在下」那幾行歌詞的行號 */
  lyricIdx: number[];
}

/** 「用到的和弦：」這類清單標籤 */
const LIST_LABEL_RE = /chords?\s*(used|needed|you need|in this song)?\s*[:：]|和弦\s*[:：]|用到的和弦|使用和弦|和弦有|コード\s*[:：]/i;

export function analyzeChords(text: string): ChordReport {
  const lines = text.split(/\r?\n/);
  const info = lines.map(classifyLine);
  let total = 0;
  let tokens = 0;
  let aboveLyrics = 0;
  let lyricsInline = 0;
  let bars = false;
  let listLabel = false;
  const lineIdx: number[] = [];
  const lyricIdx: number[] = [];
  info.forEach((li, i) => {
    if (li.kind === 'inline') {
      total++;
      lineIdx.push(i);
      if (li.hasText) lyricsInline++;
    } else if (li.kind === 'chords') {
      total++;
      lineIdx.push(i);
      if (li.bars) bars = true;
      // 和弦在上、歌詞在下：下一行是有字的一般文字、不是連結、沒有段落標籤
      const next = info[i + 1];
      if (next && next.kind === 'text' && LETTERS.test(lines[i + 1]) && !URL_IN_LINE.test(lines[i + 1]) && !next.label) {
        aboveLyrics++;
        lyricIdx.push(i + 1);
      }
      if (li.label && LIST_LABEL_RE.test(li.label + ':')) listLabel = true;
    }
    if (LIST_LABEL_RE.test(prep(lines[i])) && (li.kind === 'chords' || info[i + 1]?.kind === 'chords')) listLabel = true;
    tokens += li.chords.length;
  });
  let cls: ChordClass = 'none';
  if (lyricsInline >= 3 || aboveLyrics >= 3) cls = 'sheet_lyrics';
  else if (total >= 2 && tokens >= 6 && !(listLabel && total <= 2 && tokens <= 10)) cls = 'progression';
  else if (total >= 1 && bars && tokens >= 4) cls = 'progression';
  else if (total >= 1) cls = 'list';
  return { cls, lineIdx, lyricIdx };
}

export const importable = (c: ChordClass) => c === 'sheet_lyrics' || c === 'progression';

/** 說明裡有可以匯入的和弦（tier 1） */
export function hasDescriptionChords(description: string): boolean {
  return importable(analyzeChords(description).cls);
}

// ---------------------------------------------------------------- 取出和弦譜文字

export interface ExtractedChords {
  text: string;
  capo?: number;
  key?: string;
}

const ORDINAL = '(?:st|nd|rd|th)?';
const CAPO_RES: RegExp[] = [
  new RegExp(`capo\\s*(?:on|at|:|：|=)?\\s*(?:the\\s*)?(\\d{1,2})${ORDINAL}`, 'i'),
  new RegExp(`capo\\s*(?:on|at)?\\s*(?:fret\\s*)?(\\d{1,2})${ORDINAL}`, 'i'),
  /(?:移調夾|移调夹|變調夾|变调夹|カポ|夾|夹)\s*[:：=]?\s*(?:第\s*)?(\d{1,2})\s*(?:格|fret)?/i,
  /(?:第\s*)?(\d{1,2})\s*格\s*(?:移調夾|移调夹|變調夾|变调夹|夾|夹)/,
];
const NO_CAPO_RE = /no\s*capo|不用(?:移調夾|夾|夹)|不夾|不夹|capo\s*[:：]?\s*(?:none|0)\b/i;

/** 說明裡寫的移調夾格數（1–12）；沒寫或寫 no capo 回傳 undefined */
export function detectCapo(text: string): number | undefined {
  const t = text.normalize('NFKC');
  if (NO_CAPO_RE.test(t)) return undefined;
  for (const re of CAPO_RES) {
    const m = re.exec(t);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 12) return n;
    }
  }
  return undefined;
}

const KEY_RES: RegExp[] = [
  /\bkey\s*(?:of|:|：|=|-)?\s*([A-G][#b]?m?)(?![\w#])/i,
  /\bin the key of\s*([A-G][#b]?m?)(?![\w#])/i,
  /(?:原調|原调|選調|选调|調性|调性)\s*[:：=]?\s*([A-G][#b]?m?)(?![\w#])/,
  /(?<![A-Za-z])([A-G][#b]?m?)\s*(?:調|调|大調|大调|小調|小调)/,
];

/** 說明裡寫的調（例如 'G'、'F#m'）；沒寫回傳 undefined */
export function detectKey(text: string): string | undefined {
  const t = text.normalize('NFKC').replace(/♯/g, '#').replace(/♭/g, 'b');
  for (const re of KEY_RES) {
    const m = re.exec(t);
    if (m) {
      const k = m[1];
      // key of g → G
      return k[0].toUpperCase() + k.slice(1);
    }
  }
  return undefined;
}

/**
 * 從說明取出和弦譜（tier 1）：從第一行和弦到最後一行和弦（含最後一行和弦下面的歌詞），
 * 中間的段落標籤、歌詞都保留，原本的空白對齊不動（網頁端的轉換器會處理）；有網址的行一律拿掉。
 * 第一行和弦上面緊鄰的段落標籤（「Verse:」「[Chorus]」「主歌」）也帶上。
 * 說明裡沒有可匯入的和弦時回傳 null。
 */
export function extractChordText(description: string): ExtractedChords | null {
  const report = analyzeChords(description);
  if (!importable(report.cls)) return null;
  const lines = description.split(/\r?\n/);
  let start = report.lineIdx[0];
  const lastChord = report.lineIdx[report.lineIdx.length - 1];
  const end = report.lyricIdx.includes(lastChord + 1) ? lastChord + 1 : lastChord;
  const prev = lines[start - 1];
  if (prev !== undefined && isSectionLabel(prev)) start--;
  const text = lines
    .slice(start, end + 1)
    .filter((l) => !URL_IN_LINE.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\s+$/, '');
  const out: ExtractedChords = { text };
  const capo = detectCapo(description);
  if (capo !== undefined) out.capo = capo;
  const key = detectKey(description);
  if (key !== undefined) out.key = key;
  return out;
}

/** 一行只有段落名稱（[Verse 1]、Chorus:、副歌、【前奏】） */
function isSectionLabel(line: string): boolean {
  const t = prep(line).trim();
  if (!t || t.length > 30) return false;
  return /^[[(【「]?\s*(intro|verse|pre-?chorus|chorus|bridge|outro|interlude|solo|前奏|主歌|副歌|間奏|间奏|尾奏|橋段|桥段|導歌|导歌|イントロ|サビ|aメロ|bメロ)[\s\d]*[\])】」]?\s*[:：]?$/i.test(
    t,
  );
}
