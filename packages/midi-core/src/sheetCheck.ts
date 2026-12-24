/**
 * 和弦譜自動檢查：不用 AI、不連網路，看譜就能發現的問題。純邏輯。
 *
 * 寧可少說：確定可疑才列。level 'check' 是「可能彈錯」，'hint' 是「補上會更好用」。
 * 有把握的修改附 fix（原文的幾處替換，見 chordTokens.ts 的 applyTextEdits），其他的只說明。
 */
import { parseChord, spellChord, normalizeChord, mod12, pitchClassName, type Chord, type ChordQuality } from './chords';
import { chordTones, estimateKey, majorScale, thirdOf, type KeyGuess } from './chordKey';
import { tokenizeSheet, type TextEdit, type TokenizedSheet } from './chordTokens';
import { sheetBlocks } from './chordSheet';
import { halfBarHints } from './chordBeats';
import { DEFAULT_TEMPO } from './playAlong';

export type FindingKind = 'quality' | 'invalid' | 'repeat' | 'beats' | 'key' | 'tempo' | 'sections';

interface FindingBase {
  /** 同一份譜裡不重複，當 React key 用 */
  id: string;
  level: 'check' | 'hint';
  /** 在原文的哪裡；整份譜的事就沒有 */
  place?: { lineNo: number; start: number; end: number };
  fix?: { label: string; edits: TextEdit[] };
}

/**
 * 只給代碼和參數，畫面上的文字由介面依語言決定（docs/i18n.md「Codes and parameters」）。
 * 目前只有 tempo 改好；其他種類還帶著中文的 title / detail，之後一種一種搬
 */
export type Finding = FindingBase &
  ({ kind: 'tempo'; params: { bpm: number } } | { kind: Exclude<FindingKind, 'tempo'>; title: string; detail: string });

export interface SheetCheck {
  findings: Finding[];
  /** 要確認的和弦有幾個（可疑的大小調＋看不懂的） */
  chordWarnings: number;
  guess: KeyGuess;
}

export function checkSheet(text: string): SheetCheck {
  const t = tokenizeSheet(text);
  const guess = estimateKey(t.tokens.filter((x) => !x.invalid).map((x) => x.chord));
  const chords = [...invalidChords(t), ...suspiciousQuality(t, guess)];
  const checks = [...chords, ...repeats(text, t), ...halfBars(t)].sort((a, b) => a.place!.start - b.place!.start);
  return {
    findings: [...checks, ...missingInfo(text, t, guess)],
    chordWarnings: chords.length,
    guess,
  };
}

const at = (t: { lineNo: number; start: number; end: number }) => ({ lineNo: t.lineNo, start: t.start, end: t.end });

// ───────────────────────── 大小調可疑 ─────────────────────────

/** 少數要比多數少幾倍才算明顯寫錯 */
const MINORITY = 3;
const OPPOSITE: Partial<Record<ChordQuality, ChordQuality>> = {
  maj: 'm', '7': 'm7', maj7: 'm7', '6': 'm6', add9: 'm', '9': 'm7', m: 'maj', m7: '7', m6: '6',
};

/**
 * 同一個根音又有大三度又有小三度，少的那種遠少於多的、三度音也不在調內 → 可能漏寫或多寫了 m。
 * 這些是常見的真寫法，不列：
 * - 往上四度解決（E→Am、Gm→C 的副屬和弦）、往上半音（E→F 的假終止）
 * - 同根音大小調緊接著換（F→Fm）、大調的四級小和弦（iv）、小調的大五級
 * - 大調的 II → IV（C 調的 D → F）；低音就是那個三度音（E/G#），表示是故意寫的
 * - 小調曲最後停在大主和弦、段落結尾停住的和弦
 * - 附近的和弦其實是另一個調（中途轉調）
 */
function suspiciousQuality({ sheet, tokens }: TokenizedSheet, guess: KeyGuess): Finding[] {
  const { scale, majorTonic } = guess;
  if (!scale || majorTonic === null) return [];
  const blocks = sheetBlocks(sheet);
  const list = tokens.flatMap((token) => {
    const chord = token.invalid ? null : parseChord(token.chord);
    return chord ? [{ token, chord, third: thirdOf(chord) }] : [];
  });
  const out: Finding[] = [];
  list.forEach(({ token, chord, third }, i) => {
    const q = OPPOSITE[chord.quality];
    if (!third || !q) return;
    const same = list.filter((x) => x.chord.root === chord.root && x.third);
    const others = same.filter((x) => x.third !== third);
    if (others.length < 3 || others.length < MINORITY * (same.length - others.length)) return;
    const thirdNote = mod12(chord.root + (third === 'maj' ? 4 : 3));
    if (scale.has(thirdNote) || !scale.has(mod12(chord.root + (third === 'maj' ? 3 : 4)))) return;

    const step = mod12(chord.root - majorTonic);
    if (third === 'min' && step === 5) return; // iv
    if (third === 'maj' && step === 4 && (guess.key === null || guess.key.endsWith('m'))) return; // 小調的 V
    if (chord.bass === thirdNote) return;
    const next = list.slice(i + 1).find((x) => x.chord.root !== chord.root);
    const near = [list[i - 1], list[i + 1]];
    if (near.some((x) => x && x.chord.root === chord.root && x.third && x.third !== third)) return;
    if (!next) return; // 整首最後一個和弦
    if (blocks[next.token.line] !== blocks[token.line]) return; // 段落結尾
    const up = mod12(next.chord.root - chord.root);
    if (up === 5 || up === 1 || (third === 'maj' && step === 2 && up === 3)) return;
    if (inAnotherKey(list.map((x) => x.chord), i, majorTonic)) return;

    const usual = commonest(others.map((x) => normalizeChord(x.token.chord)));
    const to = spellLike(chord, q);
    out.push({
      id: `quality:${token.index}`,
      kind: 'quality',
      level: 'check',
      place: at(token),
      title: `「${token.chord}」可能是「${to}」`,
      detail: `這首其他地方用了 ${others.length} 次 ${usual}，${token.chord} 的 ${pitchClassName(thirdNote, chord.rootName.includes('b'))} 音也不在這首的調裡，可能${third === 'maj' ? '漏寫' : '多寫'}了 m。彈彈看，哪個跟歌曲合就用哪個。`,
      fix: { label: `改成 ${to}`, edits: [{ start: token.start, end: token.end, text: to }] },
    });
  });
  return out;
}

/** 前後各四個和弦，換成另一個調來看明顯比較合，而且這個和弦在那個調裡 */
function inAnotherKey(chords: readonly Chord[], i: number, home: number): boolean {
  const from = Math.max(0, Math.min(i - 4, chords.length - 9));
  const around = chords.slice(from, from + 9);
  const count = (tonic: number) => {
    const scale = majorScale(tonic);
    return around.filter((c) => chordTones(c).every((p) => scale.has(p))).length;
  };
  const here = count(home);
  return Array.from({ length: 12 }, (_, k) => k).some((k) => k !== home && count(k) >= here + 2 && chordTones(chords[i]).every((p) => majorScale(k).has(p)));
}

/** 換掉性質，根音與斜線低音照原本的拼法 */
function spellLike(c: Chord, quality: ChordQuality): string {
  return c.rootName + spellChord({ ...c, quality, bass: null, bassName: null }).replace(/^[A-G][#b]?/, '') + (c.bassName ? `/${c.bassName}` : '');
}

function commonest(names: string[]): string {
  const n = new Map<string, number>();
  for (const x of names) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0][0];
}

// ───────────────────────── 看不懂的和弦 ─────────────────────────

/** 網站不支援的和弦 → 拿掉加上去的音之後最接近的寫法 */
const SIMPLER: [RegExp, string][] = [
  [/^(?:maj|M|ma)(?:9|11|13)$/, 'maj7'],
  [/^(?:m|min|mi|-)(?:9|11|13)$/, 'm7'],
  [/^m(?:in)?add(?:9|11)$/, 'm'],
  [/^(?:6\/9|69)$/, '6'],
  [/^(?:11|13|7(?:[b#](?:5|9|11|13))+)$/, '7'],
];

/** 有把握的改法：只差寫法（大小寫、全形、空白）或網站不支援的延伸音 */
function readableForm(chord: string): { to: string; simpler: boolean } | null {
  const half = chord.normalize('NFKC').replace(/\s+/g, '');
  const cased = half.replace(/^[a-g]/, (c) => c.toUpperCase()).replace(/\/([a-g])(?=[#b]?$)/, (_, c: string) => `/${c.toUpperCase()}`);
  // 沒有性質的單一小寫字母可能是歌詞（a），不猜
  if (parseChord(cased) && !/^[a-g]$/.test(half)) return { to: cased, simpler: false };
  const m = /^([A-G][#b]?)(.+?)(\/[A-G][#b]?)?$/.exec(cased.replace(/[()]/g, ''));
  const s = m && SIMPLER.find(([re]) => re.test(m[2]));
  return s ? { to: m[1] + s[1] + (m[3] ?? ''), simpler: true } : null;
}

function invalidChords({ tokens }: TokenizedSheet): Finding[] {
  return tokens
    .filter((t) => t.invalid)
    .map((t) => {
      const fix = t.chord ? readableForm(t.chord) : null;
      return {
        id: `invalid:${t.index}`,
        kind: 'invalid',
        level: 'check',
        place: at(t),
        title: t.chord ? `看不懂「${t.chord}」` : '方括號裡沒有和弦',
        detail: fix?.simpler
          ? `這裡還不支援這個和弦，跟彈時會跳過。${fix.to} 少了一兩個音，聽起來很接近。`
          : '跟彈時會跳過。檢查拼法，例如 Am、G7、C/E、F#m；不是和弦的話拿掉方括號。',
        ...(fix && { fix: { label: `改成 ${fix.to}`, edits: [{ start: t.start, end: t.end, text: fix.to }] } }),
      } satisfies Finding;
    });
}

// ───────────────────────── 重複記號 ─────────────────────────

const TIMES = /(^|[\s(（,，、])(?:[x×*✕]\s*([2-8])|([2-8])\s*[x×✕])(?=$|[\s)）,，、])/i;
const WORDS = /重[複覆]|反[覆複]|repeat/i;

/** 註解裡的重複：times 是總共彈幾次，null = 有寫重複但次數說不準；rest 是其他的字 */
function repeatIn(comment: string): { times: number | null; rest: string } | null {
  const m = TIMES.exec(comment);
  if (m) return { times: Number(m[2] ?? m[3]), rest: comment.replace(TIMES, '$1').replace(/[(（]\s*[)）]/g, '').trim() };
  if (!WORDS.test(comment)) return null;
  return { times: /^[(（]?(?:重[複覆]|反[覆複])(?:一次|1\s*次)?[)）]?$/.test(comment.trim()) ? 2 : null, rest: '' };
}

function repeats(text: string, { sheet, ranges }: TokenizedSheet): Finding[] {
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const isBars = (i: number) => sheet.lines[i]?.kind === 'bars';
  return sheet.lines.flatMap((line, i): Finding[] => {
    const comment = line.kind === 'comment' ? line.text : line.kind === 'lyrics' && line.segments.every((s) => s.chord === undefined) ? line.segments.map((s) => s.text).join('').trim() : null;
    // 沒有寫成註解的一行字，要整行都是重複記號才算（歌詞裡可能有「重複」）
    if (comment === null || !isBars(i - 1)) return [];
    const r = repeatIn(comment);
    if (!r || (line.kind === 'lyrics' && (r.rest || r.times === null))) return [];
    const [start, end] = ranges[sheet.sources[i]];
    // 前面有好幾行小節時，不知道要重複幾行
    const single = !isBars(i - 2);
    const [from, to] = ranges[sheet.sources[i - 1]];
    const bars = text.slice(from, to);
    const copies = r.times === null ? [] : Array<string>(r.times - 1).fill(bars);
    return [
      {
        id: `repeat:${i}`,
        kind: 'repeat',
        level: 'check',
        place: { lineNo: sheet.sources[i] + 1, start, end },
        title: `「${comment}」不會重複彈`,
        detail:
          single && r.times !== null
            ? `這裡把它當成註解，所以上一行小節只會彈一次。要彈 ${r.times} 次，就把那一行寫 ${r.times} 次。`
            : '這裡把它當成註解，所以前面的小節只會彈一次。要重複的話，把那幾行小節再寫一次。',
        ...(single && copies.length && { fix: { label: `把小節寫成 ${r.times} 次`, edits: [{ start, end, text: [...copies, ...(r.rest ? [`{comment: ${r.rest}}`] : [])].join(eol) }] } }),
      },
    ];
  });
}

// ───────────────────────── 半小節的和弦 ─────────────────────────

function halfBars(t: TokenizedSheet): Finding[] {
  return halfBarHints(t).map(({ tokens, beats, barsBefore, barsAfter }) => ({
    id: `beats:${tokens[0].index}`,
    kind: 'beats',
    level: 'check',
    place: at(tokens[0]),
    title: `「${tokens.map((x) => x.chord).join('、')}」可能各只有 ${beats} 拍`,
    detail: `這幾個和弦唱的字比同一段其他和弦少，可能是兩個合成一小節。改了之後這一段從 ${barsBefore} 小節變成 ${barsAfter} 小節。這是用字數猜的，請跟著歌曲數拍子確認。`,
    fix: { label: `改成各 ${beats} 拍`, edits: tokens.map((x) => ({ start: x.end, end: x.end, text: `:${beats}` })) },
  }));
}

// ───────────────────────── 缺少的資訊 ─────────────────────────

/** 和弦比這個少的譜（短的練習、寫到一半）不提段落 */
const LONG_SHEET = 16;

function missingInfo(text: string, { sheet, tokens }: TokenizedSheet, guess: KeyGuess): Finding[] {
  const out: Finding[] = [];
  const valid = tokens.filter((t) => !t.invalid);
  if (!valid.length) return out;
  const { meta } = sheet;
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const { key, candidates } = guess;
  if (!meta.key && candidates.length) {
    out.push({
      id: 'key',
      kind: 'key',
      level: 'hint',
      title: `沒有寫調，看起來是 ${candidates.join(' 或 ')} 調`,
      detail: `從和弦推算的${meta.capo ? '，照譜上的和弦算，不含移調夾' : ''}。${key ? '寫上去，清單和移調就會照這個調顯示。' : `兩個調用的音一樣，聽整首停在哪個和弦比較穩，再加一行，例如 {key: ${candidates[0]}}。`}`,
      ...(key && { fix: { label: `加上 {key: ${key}}`, edits: [{ start: 0, end: 0, text: `{key: ${key}}${eol}` }] } }),
    });
  }
  if (meta.tempo === undefined) {
    out.push({
      id: 'tempo',
      kind: 'tempo',
      level: 'hint',
      params: { bpm: DEFAULT_TEMPO },
    });
  }
  if (valid.length >= LONG_SHEET) {
    const sections = new Set(valid.map((t) => sectionLine(sheet.lines, t.line)));
    const labels = sheet.lines.filter((l) => l.kind === 'section');
    if (!labels.length) {
      out.push({ id: 'sections', kind: 'sections', level: 'hint', title: '沒有分段落', detail: '在每一段前面加一行「主歌：」或「副歌：」，練習時比較好找到位置、只練一段。' });
    } else if (labels.length === 1 && sections.size === 1) {
      out.push({
        id: 'sections',
        kind: 'sections',
        level: 'hint',
        title: `整首都算在「${labels[0].kind === 'section' ? labels[0].label : ''}」裡`,
        detail: '只有一個段落標籤，後面全部都跟著它。在主歌、副歌前面各加一行「主歌：」「副歌：」就會分開。',
      });
    }
  }
  return out;
}

/** 一行屬於哪一個段落標籤（標籤的行號；沒有是 -1） */
function sectionLine(lines: TokenizedSheet['sheet']['lines'], i: number): number {
  for (let k = i; k >= 0; k--) {
    if (lines[k].kind === 'section') return k;
    if (lines[k].kind === 'sectionEnd') return -1;
  }
  return -1;
}

/** 給畫面用：和弦在一行裡的位置說明，例如「第 5 行」 */
export const placeText = (f: Finding): string => (f.place ? `第 ${f.place.lineNo} 行` : '整首');
