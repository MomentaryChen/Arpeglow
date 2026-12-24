/**
 * 和弦譜（純文字）：解析、寫回、移調，以及給跟彈畫面用的和弦時間軸。純邏輯。
 *
 * 語法（以 ChordPro 為基礎，只取一小部分）：
 *
 * | 寫法 | 意思 |
 * |------|------|
 * | `[C]一閃一閃[F]亮晶晶` | 歌詞行：和弦放在方括號裡，接在它開始的那個字前面（中英文都可以） |
| `響起[C][G/B]` | 歌詞行裡剛好兩個和弦緊貼在一起：共用一個和弦的拍數，各一半（要各彈一整份就在中間加空白：`[C] [G/B]`） |
 * | `\| C \| F G \| \| C \|` | 小節行：以 `\|` 開頭，`\|` 分小節，小節裡用空白分開和弦；空小節＝前一個和弦延續 |
 * | `{title: 小星星}` | 資訊：title(t)、artist(subtitle, st)、key、tempo、time（例如 3/4）、capo、beats（每個歌詞和弦幾拍） |
| `但偏[C:2]偏 雨漸[D:2]漸` | 只有這個和弦的拍數（蓋過 `{beats}` 與緊貼共用），只能寫在歌詞行；小節行用小節線分 |
| `{beats: 2}` 寫在和弦之後 | 從這一行起，歌詞行每個和弦幾拍（第一個和弦之前的 `{beats}` 是整首的預設，進 meta）。小節行不受影響 |
 * | `{start_of_verse}` `{soc}` `{start_of_bridge: 橋段}` | 段落開始；`{end_of_verse}` `{eoc}` 等是段落結束 |
 * | `{verse}` `{chorus}` `{section: 主歌}` | 段落標籤的簡寫 |
 * | `[Chorus]` `[副歌]` | 整行只有一個方括號、而且裡面不是和弦 → 段落標籤（是和弦就是只有一個和弦的歌詞行）。注意：單獨一行的 `[N.C.]` 也會變成段落標籤 |
 * | `主歌:` `副歌：` | 整行是 1–12 個字再加冒號（半形或全形）→ 段落標籤 |
 * | `{comment: 輕一點}` `{c: …}`、`# …` | 註解，不影響和弦 |
 * | 空行 | 空行 |
 *
 * 看不懂的和弦（例如 `[N.C.]`、`[Xyz]`）不會讓解析失敗：照原樣留在 segment.chord，
 * 並標 invalid: true。移調時不動它、時間軸跳過它、寫回時原樣輸出。
 * 看不懂的 `{…}` 指令原樣保留成 directive 行。
 *
 * 不支援：和弦寫在歌詞上一行（對齊欄位）的格式、反覆記號。
 */
import { keyNamePrefersFlats, parseChord, transposeChord } from './chords';

export interface SheetMeta {
  title?: string;
  artist?: string;
  /** 調，例如 'G'、'Em'（照原文，不檢查） */
  key?: string;
  /** 每分鐘幾拍（拍的單位見 time.den） */
  tempo?: number;
  /** 拍號；沒寫就當 4/4 */
  time?: { num: number; den: number };
  /** 譜上寫的移調夾位置 */
  capo?: number;
  /** 歌詞行每個和弦幾拍的起始值（第一個和弦之前的 `{beats: 2}`）；沒寫就是一小節。之後的 `{beats}` 是 kind 'beats' 的行 */
  beatsPerChord?: number;
}

/** 歌詞的一段：和弦（可沒有）加上它之後、下一個和弦之前的文字。文字不會被修剪空白 */
export interface Segment {
  chord?: string;
  text: string;
  /** chord 看不懂時為 true */
  invalid?: boolean;
  /** 歌詞行才有：這個和弦自己的拍數（`[C:2]`）；沒寫就照 `{beats}` */
  beats?: number;
  /** 小節行才有：這個 segment 在第幾小節（從 0 開始）。沒有 chord 的 segment 是空小節 */
  bar?: number;
}

export type SheetLine =
  | { kind: 'lyrics'; segments: Segment[]; section: string | null }
  | { kind: 'bars'; segments: Segment[]; section: string | null }
  | { kind: 'section'; label: string; raw?: string }
  | { kind: 'sectionEnd'; raw?: string }
  | { kind: 'comment'; text: string; raw?: string }
  | { kind: 'directive'; raw: string }
  /** 和弦之後的 `{beats: N}`：從這一行起，歌詞行每個和弦 N 拍 */
  | { kind: 'beats'; beats: number; raw?: string }
  | { kind: 'blank' };

export interface ChordSheet {
  meta: SheetMeta;
  /** 不含資訊指令（title、key…，它們進 meta，寫回時放在最上面） */
  lines: SheetLine[];
}

const META_ALIASES: Record<string, keyof SheetMeta> = {
  title: 'title', t: 'title',
  artist: 'artist', subtitle: 'artist', st: 'artist',
  key: 'key',
  tempo: 'tempo',
  time: 'time',
  capo: 'capo',
  beats: 'beatsPerChord',
};

const SECTION_SHORT: Record<string, string> = {
  sov: 'verse', soc: 'chorus', sob: 'bridge', sot: 'tab', sog: 'grid',
  eov: 'verse', eoc: 'chorus', eob: 'bridge', eot: 'tab', eog: 'grid',
};

const SECTION_WORDS = new Set(['intro', 'verse', 'prechorus', 'pre-chorus', 'chorus', 'bridge', 'interlude', 'solo', 'outro', 'ending', 'tag']);

function setMeta(meta: SheetMeta, field: keyof SheetMeta, value: string): boolean {
  const v = value.trim();
  switch (field) {
    case 'title':
    case 'artist':
    case 'key':
      meta[field] = v;
      return true;
    case 'tempo':
    case 'capo':
    case 'beatsPerChord': {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || (field !== 'capo' && n === 0)) return false;
      meta[field] = n;
      return true;
    }
    case 'time': {
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(v);
      if (!m || Number(m[1]) <= 0 || Number(m[2]) <= 0) return false;
      meta.time = { num: Number(m[1]), den: Number(m[2]) };
      return true;
    }
  }
}

function chordSegment(token: string): Segment {
  const chord = token.trim();
  return parseChord(chord) ? { chord, text: '' } : { chord, text: '', invalid: true };
}

/** 歌詞行方括號裡的內容：`C:2` → 和弦 C、2 拍。冒號後面不是正數、或前面不是和弦，就整個當成和弦名稱 */
export function splitChordBeats(inner: string): { chord: string; beats?: number } {
  const whole = inner.trim();
  const m = /^(.*?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(whole);
  const beats = m ? positive(Number(m[2])) : undefined;
  return m && beats !== undefined && parseChord(m[1]) ? { chord: m[1], beats } : { chord: whole };
}

function lyricsSegment(inner: string): Segment {
  const { chord, beats } = splitChordBeats(inner);
  const s = chordSegment(chord);
  return beats === undefined ? s : { ...s, beats };
}

function parseLyrics(line: string): Segment[] {
  const out: Segment[] = [];
  const re = /\[([^\]]*)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let current: Segment | null = null;
  while ((m = re.exec(line))) {
    const before = line.slice(last, m.index);
    if (current) current.text += before;
    else if (before) out.push({ text: before });
    current = lyricsSegment(m[1]);
    out.push(current);
    last = m.index + m[0].length;
  }
  const rest = line.slice(last);
  if (current) current.text += rest;
  else out.push({ text: rest });
  return out;
}

function parseBars(line: string): Segment[] {
  const parts = line.trim().split('|');
  // 開頭與結尾的 | 會切出空字串，不算小節
  if (parts[0].trim() === '') parts.shift();
  if (parts.length && parts[parts.length - 1].trim() === '') parts.pop();
  const out: Segment[] = [];
  parts.forEach((part, bar) => {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) out.push({ text: '', bar });
    for (const t of tokens) out.push({ ...chordSegment(t), bar });
  });
  return out;
}

/** 解析和弦譜。不會丟例外；接受 \n 或 \r\n */
export function parseChordSheet(text: string): ChordSheet {
  const { meta, lines } = parseWithSources(text);
  return { meta, lines };
}

/** 解析，順便記下 sheet.lines 每一行是原文的第幾行（從 0 開始；資訊指令不進 lines，所以兩者的行號不一樣） */
export function parseWithSources(text: string): ChordSheet & { sources: number[] } {
  const meta: SheetMeta = {};
  const lines: SheetLine[] = [];
  const sources: number[] = [];
  let section: string | null = null;
  /** 已經出現過看得懂的和弦：之後的 `{beats}` 只管它以後的行 */
  let seenChord = false;
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');
  rawLines.forEach((rawLine, rawIndex) => {
    const before = lines.length;
    parseLine(rawLine);
    for (let k = before; k < lines.length; k++) {
      sources.push(rawIndex);
      const l = lines[k];
      if ((l.kind === 'lyrics' || l.kind === 'bars') && l.segments.some((s) => s.chord !== undefined && !s.invalid)) seenChord = true;
    }
  });
  return { meta, lines, sources };

  function parseLine(rawLine: string): void {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      lines.push({ kind: 'blank' });
      return;
    }
    const directive = /^\{\s*([A-Za-z_-]+)\s*(?::\s*(.*?))?\s*\}$/.exec(trimmed);
    if (directive) {
      const name = directive[1].toLowerCase();
      const value = directive[2];
      const metaField = META_ALIASES[name];
      if (metaField === 'beatsPerChord' && value !== undefined && seenChord) {
        const probe: SheetMeta = {};
        if (setMeta(probe, metaField, value)) {
          lines.push({ kind: 'beats', beats: probe.beatsPerChord!, raw: trimmed });
          return;
        }
      }
      if (metaField && value !== undefined && setMeta(meta, metaField, value)) return;
      if (name === 'comment' || name === 'c') {
        lines.push({ kind: 'comment', text: value ?? '', raw: trimmed });
        return;
      }
      const start = name.startsWith('start_of_') ? name.slice(9) : /^so[vcbtg]$/.test(name) ? SECTION_SHORT[name] : null;
      if (start) {
        section = value || start;
        lines.push({ kind: 'section', label: section, raw: trimmed });
        return;
      }
      if (name.startsWith('end_of_') || /^eo[vcbtg]$/.test(name)) {
        section = null;
        lines.push({ kind: 'sectionEnd', raw: trimmed });
        return;
      }
      if (name === 'section' && value) {
        section = value;
        lines.push({ kind: 'section', label: value, raw: trimmed });
        return;
      }
      if (SECTION_WORDS.has(name) && value === undefined) {
        section = name;
        lines.push({ kind: 'section', label: name, raw: trimmed });
        return;
      }
      lines.push({ kind: 'directive', raw: trimmed });
      return;
    }
    if (trimmed.startsWith('#')) {
      lines.push({ kind: 'comment', text: trimmed.slice(1).trim(), raw: trimmed });
      return;
    }
    const lone = /^\[([^\][]+)\]$/.exec(trimmed);
    if (lone && !parseChord(splitChordBeats(lone[1]).chord)) {
      section = lone[1].trim();
      lines.push({ kind: 'section', label: section, raw: trimmed });
      return;
    }
    const colon = /^([^[\]{}|:：]{1,12})[:：]$/.exec(trimmed);
    if (colon) {
      section = colon[1].trim();
      lines.push({ kind: 'section', label: section, raw: trimmed });
      return;
    }
    if (trimmed.startsWith('|')) {
      lines.push({ kind: 'bars', segments: parseBars(trimmed), section });
      return;
    }
    lines.push({ kind: 'lyrics', segments: parseLyrics(rawLine.replace(/\s+$/, '')), section });
  }
}

function serializeMeta(meta: SheetMeta): string[] {
  const out: string[] = [];
  if (meta.title !== undefined) out.push(`{title: ${meta.title}}`);
  if (meta.artist !== undefined) out.push(`{artist: ${meta.artist}}`);
  if (meta.key !== undefined) out.push(`{key: ${meta.key}}`);
  if (meta.tempo !== undefined) out.push(`{tempo: ${meta.tempo}}`);
  if (meta.time !== undefined) out.push(`{time: ${meta.time.num}/${meta.time.den}}`);
  if (meta.capo !== undefined) out.push(`{capo: ${meta.capo}}`);
  if (meta.beatsPerChord !== undefined) out.push(`{beats: ${meta.beatsPerChord}}`);
  return out;
}

function serializeBars(segments: Segment[]): string {
  const bars: string[][] = [];
  for (const s of segments) {
    const b = s.bar ?? bars.length;
    while (bars.length <= b) bars.push([]);
    if (s.chord !== undefined) bars[b].push(s.chord);
  }
  return '| ' + bars.map((b) => (b.length ? b.join(' ') : ' ')).join(' | ') + ' |';
}

/**
 * 寫回純文字。資訊指令統一寫成全名放在最上面（`{t: …}` 會變成 `{title: …}`），
 * 其他行依序輸出，所以 parseChordSheet(serializeChordSheet(s)) 會得到相同的模型（不保證逐字相同）。
 */
export function serializeChordSheet(sheet: ChordSheet): string {
  const out = serializeMeta(sheet.meta);
  for (const line of sheet.lines) {
    switch (line.kind) {
      case 'blank':
        out.push('');
        break;
      case 'lyrics':
        out.push(line.segments.map((s) => (s.chord !== undefined ? `[${s.chord}${s.beats !== undefined ? `:${s.beats}` : ''}]` : '') + s.text).join(''));
        break;
      case 'bars':
        out.push(serializeBars(line.segments));
        break;
      case 'section':
        out.push(line.raw ?? `{section: ${line.label}}`);
        break;
      case 'sectionEnd':
        out.push(line.raw ?? '{end_of_section}');
        break;
      case 'comment':
        out.push(line.raw ?? `{comment: ${line.text}}`);
        break;
      case 'directive':
        out.push(line.raw);
        break;
      case 'beats':
        out.push(line.raw ?? `{beats: ${line.beats}}`);
        break;
    }
  }
  return out.join('\n');
}

/** 依序列出譜上所有看得懂的和弦（重複的也列，給移調夾建議算次數用） */
export function sheetChords(sheet: ChordSheet): string[] {
  const out: string[] = [];
  for (const line of sheet.lines) {
    if (line.kind !== 'lyrics' && line.kind !== 'bars') continue;
    for (const s of line.segments) if (s.chord !== undefined && !s.invalid) out.push(s.chord);
  }
  return out;
}

/**
 * 整首移調。拼法（升或降記號）用移調後的調決定，整首一致：
 * 有 meta.key 且看得懂就用它，否則用第一個和弦當調。也可以用 opts.flats 指定。
 * meta.key 會一起移；capo 不動；看不懂的和弦不動。
 */
export function transposeSheet(sheet: ChordSheet, semitones: number, opts: { flats?: boolean } = {}): ChordSheet {
  const keyName = sheet.meta.key && parseChord(sheet.meta.key) ? sheet.meta.key : sheetChords(sheet)[0];
  const newKey = keyName ? transposeChord(keyName, semitones) : undefined;
  const flats = opts.flats ?? (newKey ? (keyNamePrefersFlats(newKey) ?? false) : false);
  const move = (s: Segment): Segment =>
    s.chord !== undefined && !s.invalid ? { ...s, chord: transposeChord(s.chord, semitones, { flats }) } : { ...s };
  const meta: SheetMeta = { ...sheet.meta };
  if (meta.key && parseChord(meta.key)) meta.key = transposeChord(meta.key, semitones, { flats });
  if (meta.time) meta.time = { ...meta.time };
  const lines = sheet.lines.map((line): SheetLine =>
    line.kind === 'lyrics' || line.kind === 'bars' ? { ...line, segments: line.segments.map(move) } : { ...line },
  );
  return { meta, lines };
}

// ───────────────────────── 時間軸 ─────────────────────────

/** 一個和弦事件。拍數的單位是拍號的分母（6/8 一小節 6 拍、每拍是八分音符），從 0 開始 */
export interface ChordEvent {
  /** 譜上的寫法 */
  chord: string;
  startBeat: number;
  beats: number;
  /** sheet.lines 的索引 */
  line: number;
  /** 該行 segments 的索引 */
  segment: number;
  /** 小節行的小節編號（行內，從 0 開始）；歌詞行是 null */
  bar: number | null;
  section: string | null;
}

export interface TimelineOptions {
  /** 每小節幾拍；預設 meta.time.num，再沒有就是 4 */
  beatsPerBar?: number;
  /** 歌詞行每個和弦幾拍的起始值；預設 meta.beatsPerChord，再沒有就是一小節。譜裡之後的 `{beats}` 仍然有效 */
  beatsPerChord?: number;
}

export interface ChordTimeline {
  events: ChordEvent[];
  totalBeats: number;
  beatsPerBar: number;
  /** 歌詞行每個和弦幾拍的起始值（譜裡之後的 `{beats}` 會改變它） */
  beatsPerChord: number;
}

/**
 * 從和弦譜排出和弦時間軸（依時間排序、互不重疊、首尾相接）。譜通常不寫長度，所以規則是：
 * - 小節行：每個小節 beatsPerBar 拍，小節裡的和弦平分（`| C G |` 各 2 拍）；空小節讓前一個和弦多一小節。
 * - 歌詞行：每個和弦 beatsPerChord 拍（預設一小節，可用 `{beats: 2}` 或 opts 改）；
 *   和弦之後的 `{beats: N}` 從那一行起改成 N 拍，直到下一個 `{beats}`。
 *   有歌詞的行裡，剛好兩個和弦緊貼在一起（`響起[C][G/B]`，中間沒有字也沒有空白）就共用這段拍數、各一半。
 *   和弦自己寫了拍數（`[C:2]`）就用它的。
 * - 和弦之前的歌詞、沒有和弦的歌詞行、段落、註解都不佔時間。
 * - 看不懂的和弦跳過，不佔時間。
 */
export function chordTimeline(sheet: ChordSheet, opts: TimelineOptions = {}): ChordTimeline {
  const beatsPerBar = positive(opts.beatsPerBar) ?? positive(sheet.meta.time?.num) ?? 4;
  const beatsPerChord = positive(opts.beatsPerChord) ?? positive(sheet.meta.beatsPerChord) ?? beatsPerBar;
  const events: ChordEvent[] = [];
  let beat = 0;
  let perChord = beatsPerChord;
  sheet.lines.forEach((line, lineIndex) => {
    if (line.kind === 'beats') {
      perChord = positive(line.beats) ?? perChord;
    } else if (line.kind === 'lyrics') {
      const shared = sharedPairs(line.segments);
      line.segments.forEach((s, segment) => {
        if (s.chord === undefined || s.invalid) return;
        const beats = positive(s.beats) ?? (shared.has(segment) ? perChord / 2 : perChord);
        events.push({ chord: s.chord, startBeat: beat, beats, line: lineIndex, segment, bar: null, section: line.section });
        beat += beats;
      });
    } else if (line.kind === 'bars') {
      const bars = new Map<number, number[]>();
      line.segments.forEach((s, i) => {
        const b = s.bar ?? 0;
        if (!bars.has(b)) bars.set(b, []);
        if (s.chord !== undefined && !s.invalid) bars.get(b)!.push(i);
      });
      for (const b of [...bars.keys()].sort((x, y) => x - y)) {
        const idx = bars.get(b)!;
        const barStart = beat;
        if (!idx.length) {
          // 空小節（或整小節都看不懂）：前一個和弦延續
          const prev = events[events.length - 1];
          if (prev && Math.abs(prev.startBeat + prev.beats - barStart) < 1e-9) prev.beats += beatsPerBar;
        }
        const each = beatsPerBar / Math.max(1, idx.length);
        idx.forEach((segment, k) => {
          const s = line.segments[segment];
          events.push({ chord: s.chord!, startBeat: barStart + k * each, beats: each, line: lineIndex, segment, bar: b, section: line.section });
        });
        beat = barStart + beatsPerBar;
      }
    }
  });
  return { events, totalBeats: beat, beatsPerBar, beatsPerChord };
}

/**
 * 歌詞行裡「剛好兩個和弦緊貼在一起」的 segment 索引（兩個都在裡面）。
 * 網路上的譜常把同一小節的兩個和弦寫在一起（`響起 [C][G/B]`），各彈一小節會多出一小節。
 * 只算：中間一個字（包括空白）都沒有、兩個都看得懂、前後沒有再接別的和弦、這一行有歌詞。
 * 三個以上連在一起、整行只有和弦（行內寫的前奏）、`[C] [G]` 中間有空白的都照舊。
 */
function sharedPairs(segments: readonly Segment[]): Set<number> {
  const out = new Set<number>();
  if (!segments.some((s) => s.text.trim() !== '')) return out;
  let i = 0;
  while (i < segments.length) {
    if (segments[i].chord === undefined) {
      i++;
      continue;
    }
    // 連在一起的一串和弦：前一個的文字是空字串，下一個就是和弦
    let j = i;
    while (j + 1 < segments.length && segments[j].text === '' && segments[j + 1].chord !== undefined) j++;
    if (j === i + 1 && !segments[i].invalid && !segments[j].invalid) {
      out.add(i);
      out.add(j);
    }
    i = j + 1;
  }
  return out;
}

function positive(n: number | undefined): number | undefined {
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** beat 落在哪個事件（二分搜尋）；在第一個之前或最後一個之後回傳 -1 */
export function eventIndexAtBeat(events: readonly ChordEvent[], beat: number): number {
  let lo = 0;
  let hi = events.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const e = events[mid];
    if (beat < e.startBeat) hi = mid - 1;
    else if (beat >= e.startBeat + e.beats) lo = mid + 1;
    else return mid;
  }
  return -1;
}

// ───────────────────────── 每一段的拍數 ─────────────────────────

/** 有看得懂的和弦的歌詞行 */
function isChordLyrics(line: SheetLine): boolean {
  return line.kind === 'lyrics' && line.segments.some((s) => s.chord !== undefined && !s.invalid);
}

/**
 * 「段」：用空行或段落標籤分開的一組行。回傳 sheet.lines 每一行屬於第幾段（空行是 -1）。
 * 很多譜沒有段落標籤，只用空行分主歌、副歌，所以兩個都算。
 */
export function sheetBlocks(sheet: ChordSheet): number[] {
  const out: number[] = [];
  let block = 0;
  let open = false;
  for (const line of sheet.lines) {
    if (line.kind === 'blank') {
      if (open) block++;
      open = false;
      out.push(-1);
      continue;
    }
    if (line.kind === 'section' && open) block++;
    open = true;
    out.push(block);
  }
  return out;
}

/** 每一行生效的「歌詞行每個和弦幾拍」 */
function beatsByLine(sheet: ChordSheet, opts: TimelineOptions = {}): number[] {
  const beatsPerBar = positive(opts.beatsPerBar) ?? positive(sheet.meta.time?.num) ?? 4;
  let cur = positive(opts.beatsPerChord) ?? positive(sheet.meta.beatsPerChord) ?? beatsPerBar;
  return sheet.lines.map((line) => {
    if (line.kind === 'beats') cur = positive(line.beats) ?? cur;
    return cur;
  });
}

/**
 * 第 lineIndex 行（sheet.lines 的索引）所在那一段的歌詞行，每個和弦幾拍。
 * 那一段沒有歌詞行和弦（只有小節行、說明）就是 null：小節行的拍數由小節線決定，`{beats}` 管不到。
 */
export function blockBeats(sheet: ChordSheet, lineIndex: number): number | null {
  const blocks = sheetBlocks(sheet);
  const block = blocks[lineIndex];
  if (block === undefined || block < 0) return null;
  const beats = beatsByLine(sheet);
  const first = sheet.lines.findIndex((l, i) => blocks[i] === block && isChordLyrics(l));
  return first < 0 ? null : beats[first];
}

/**
 * 把第 lineIndex 行所在那一段的歌詞行改成每個和弦 beats 拍，回傳新的原文。其他段落的拍數不變。
 *
 * 做法：先記下每一行歌詞的拍數，把原文裡所有看得懂的 `{beats: N}` 拿掉，
 * 再只在拍數跟前面不一樣的地方補 `{beats: N}`（一段的開頭就放在段落標籤下面，不然放在那一行前面）。
 * 其他行（包括空白、寫法）一個字都不動。那一段沒有歌詞行和弦就原樣回傳。
 */
export function setBlockBeats(text: string, lineIndex: number, beats: number): string {
  const parsed = parseWithSources(text);
  const sheet: ChordSheet = { meta: parsed.meta, lines: parsed.lines };
  const n = positive(beats);
  if (n === undefined || blockBeats(sheet, lineIndex) === null) return text;
  const blocks = sheetBlocks(sheet);
  const target = blocks[lineIndex];
  const want = beatsByLine(sheet).map((b, i) => (blocks[i] === target ? n : b));
  const beatsPerBar = positive(sheet.meta.time?.num) ?? 4;

  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');
  const drop = new Set<number>();
  rawLines.forEach((raw, i) => {
    const m = /^\{\s*beats\s*:\s*(.*?)\s*\}$/i.exec(raw.trim());
    if (m && setMeta({}, 'beatsPerChord', m[1])) drop.add(i);
  });
  /** 原文第幾行之前要插入的拍數 */
  const insertBefore = new Map<number, number>();
  let cur = beatsPerBar;
  let lastBlock = -2;
  let blockStart = -1;
  sheet.lines.forEach((line, i) => {
    const b = blocks[i];
    if (b !== lastBlock && b >= 0) {
      lastBlock = b;
      // 一段的開頭：段落標籤（可能好幾行標籤、註解）下面第一行；拿掉的 {beats} 不算
      blockStart = -1;
    }
    if (b >= 0 && blockStart < 0 && line.kind !== 'section' && line.kind !== 'beats') blockStart = parsed.sources[i];
    if (!isChordLyrics(line) || want[i] === cur) return;
    cur = want[i];
    const firstLyricsOfBlock = !sheet.lines.some((l, k) => k < i && blocks[k] === b && isChordLyrics(l));
    insertBefore.set(firstLyricsOfBlock && blockStart >= 0 ? blockStart : parsed.sources[i], cur);
  });

  const out: string[] = [];
  rawLines.forEach((raw, i) => {
    const add = insertBefore.get(i);
    if (add !== undefined) out.push(`{beats: ${add}}`);
    if (!drop.has(i)) out.push(raw);
  });
  return out.join('\n');
}
