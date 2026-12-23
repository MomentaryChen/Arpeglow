/**
 * AI 校正：把轉譜結果寫成 prompt、讀回 AI 的修改清單、檢查、套用。純邏輯，不連網路。
 *
 * 使用者貼 prompt 到自己的 AI、或用 API key 直接呼叫，都走這裡。聊天視窗沒辦法強制 AI 照格式回，
 * 所以把關的是 parseReply 與 checkEdits，不是 prompt。
 *
 * AI 只能刪音、從候選音補音、指定左右手，不能自己填音高或時間。
 * 編號是音在 notes / candidates 裡的位置（候選音前面加 c），整首曲子共用，分段時不重編。
 */
import type { Note } from './note';
import { noteLabel } from './noteNames';

export const CORRECTION_VERSION = 1;
/** 一段最多幾列（音＋候選音） */
export const MAX_PART_ROWS = 400;
/** 貼回來的文字上限，避免貼錯東西時卡住 */
export const MAX_REPLY_CHARS = 1_000_000;
const MAX_REASON_CHARS = 120;

/** onset：起音強度 0–1，velocity：持續能量。兩者都是模型的信心 */
export interface ScoredNote extends Note {
  onset: number;
}

export interface CorrectionInput {
  /** 目前的轉譜結果，依時間排序 */
  notes: readonly ScoredNote[];
  /** 可以補的音，依時間排序 */
  candidates: readonly ScoredNote[];
  bpm?: number;
  /** 影片裡的樂器，只用來告訴 AI 這是什麼聲音 */
  source?: 'piano' | 'guitar' | 'other';
}

export type Hand = 'left' | 'right';
export type Edit =
  | { op: 'delete'; id: number; reason: string }
  | { op: 'add'; candidate: number; reason: string }
  | { op: 'hand'; id: number; hand: Hand; reason: string };

/** 一段：notes、candidates 的 [from, to) */
export interface CorrectionPart {
  part: number;
  notes: [number, number];
  candidates: [number, number];
}

/** 這份轉譜的識別碼：音符或候選音只要不同就不同，用來擋掉貼錯首、或轉譜參數改過之後才貼回的舊結果 */
export function correctionSongId(input: CorrectionInput): string {
  let h = 0x811c9dc5;
  const add = (v: number) => {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
  };
  for (const list of [input.notes, input.candidates]) {
    add(list.length);
    for (const n of list) {
      add(n.pitch);
      add(Math.round(n.start * 1000));
      add(Math.round(n.duration * 1000));
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 依時間切段，每段不超過 maxRows 列；同時開始的音（50 ms 內）不拆開 */
export function correctionParts(input: CorrectionInput, maxRows = MAX_PART_ROWS): CorrectionPart[] {
  const rows = [...input.notes.map((n) => ({ t: n.start, c: 0 })), ...input.candidates.map((n) => ({ t: n.start, c: 1 }))].sort((a, b) => a.t - b.t);
  const parts: CorrectionPart[] = [];
  const at = [0, 0];
  for (let from = 0; from < rows.length; ) {
    let to = Math.min(rows.length, from + maxRows);
    if (to < rows.length) {
      let cut = to;
      while (cut > from && rows[cut].t - rows[cut - 1].t < 0.05) cut--;
      if (cut > from) to = cut; // 整段都黏在一起時只好硬切
    }
    const cands = rows.slice(from, to).filter((r) => r.c).length;
    const next = [at[0] + (to - from - cands), at[1] + cands];
    parts.push({ part: parts.length + 1, notes: [at[0], next[0]], candidates: [at[1], next[1]] });
    [at[0], at[1]] = next;
    from = to;
  }
  return parts;
}

const RULES = `You are proofreading an automatic transcription of a recording. You cannot hear the recording. Judge only from the table.

Each row is one note: id,start_s,pitch,midi,length_s,onset,energy
- Rows with a numeric id are in the transcription now.
- Rows with an id starting with "c" are candidates: the detector heard something there but it was too weak to include. Many are wrong.
- onset (0-1) is how clearly an attack was detected. energy (0-1) is how strongly the pitch kept sounding. They are the only evidence from the sound itself.

Typical detector errors:
- A false note 12, 19 or 24 semitones above a real note that starts at the same time (an overtone), usually with lower onset and energy. Real octaves are also common: keep them when the piece doubles notes that way elsewhere.
- A real note missing because it was soft, fast, or repeated quickly. If a pattern (accompaniment figure, scale, repeated chord, octave doubling) has a gap and a candidate fits it in both pitch and time, add that candidate.
- A false repeat of a note that is still sounding.

Rules:
- Only make an edit when you are confident it is right. A wrong edit is worse than no edit. An empty list is a good answer.
- Do not "improve" the music. Unusual or dissonant notes with strong onset stay.
- You cannot change a pitch or a time, and you can only add listed candidates.`;

const format = (song: string, part: number) => `Reply with one JSON object in a \`\`\`json code block and nothing else:
{"version":${CORRECTION_VERSION},"song":"${song}","part":${part},"edits":[
{"op":"delete","id":12,"reason":"overtone"},
{"op":"add","candidate":"c7","reason":"gap in arpeggio"},
{"op":"hand","id":30,"hand":"left","reason":"bass line"}]}
- op is only "delete", "add" or "hand". Use "hand" (left/right) only when the hand is clear and pitch alone would mislead.
- The ids above only show the format. Use ids from the table. At most one edit per id.
- reason: a few words, in Traditional Chinese.
- No changes needed: "edits":[]`;

const num = (x: number, digits: number) => String(Number(x.toFixed(digits)));

/** 一段的 prompt */
export function buildCorrectionPrompt(input: CorrectionInput, part: CorrectionPart, totalParts: number): string {
  const row = (id: string, n: ScoredNote) =>
    [id, num(n.start, 2), noteLabel(n.pitch, { ascii: true }), n.pitch, num(n.duration, 2), num(n.onset, 2), num(n.velocity, 2)].join(',');
  const rows: { t: number; p: number; line: string }[] = [];
  for (let i = part.notes[0]; i < part.notes[1]; i++) rows.push({ t: input.notes[i].start, p: input.notes[i].pitch, line: row(String(i), input.notes[i]) });
  for (let i = part.candidates[0]; i < part.candidates[1]; i++)
    rows.push({ t: input.candidates[i].start, p: input.candidates[i].pitch, line: row(`c${i}`, input.candidates[i]) });
  rows.sort((a, b) => a.t - b.t || a.p - b.p);
  const about = [
    input.source && input.source !== 'other' ? `Instrument: ${input.source}.` : '',
    input.bpm ? `Estimated tempo: ${num(input.bpm, 1)} BPM (may be half or double).` : '',
    totalParts > 1 ? `This is part ${part.part} of ${totalParts} of one piece.` : '',
  ].filter(Boolean);
  return [RULES, about.join(' '), format(correctionSongId(input), part.part), `id,start_s,pitch,midi,length_s,onset,energy\n${rows.map((r) => r.line).join('\n')}`]
    .filter(Boolean)
    .join('\n\n');
}

export type ReplyError = 'too-long' | 'no-json' | 'bad-json' | 'bad-shape' | 'wrong-version' | 'wrong-song' | 'wrong-part';
export type SkipReason = 'unknown-op' | 'unknown-id' | 'bad-value' | 'duplicate' | 'conflict';
export type ReplyResult =
  | { ok: true; part: number; edits: Edit[]; skipped: { reason: SkipReason; raw: unknown }[] }
  | { ok: false; error: ReplyError };

/** 從第 from 個字元的 { 開始，找到對應的 }（字串裡的括號不算）；沒有收尾回傳 -1 */
function objectEnd(text: string, from: number): number {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i + 1;
  }
  return -1;
}

/** AI 常在 JSON 前後加說明或 ```：取出文字裡最後一個有 edits 的 JSON 物件（先寫草稿再寫定稿時要用定稿） */
function extractJson(text: string): { value?: Record<string, unknown>; error?: ReplyError } {
  let found: Record<string, unknown> | undefined;
  let sawObject = false;
  let broken = false;
  for (let i = text.indexOf('{'); i >= 0; ) {
    const end = objectEnd(text, i);
    if (end < 0) {
      // 沒收尾：被截斷的回覆，或說明文字裡單獨的 {
      if (/^\{\s*"/.test(text.slice(i, i + 200))) {
        broken = true;
        break;
      }
      i = text.indexOf('{', i + 1);
      continue;
    }
    let next = end;
    try {
      const v: unknown = JSON.parse(text.slice(i, end));
      if (v && typeof v === 'object') {
        sawObject = true;
        if ('edits' in v) found = v as Record<string, unknown>;
      }
    } catch {
      if (text.slice(i, end).includes('"edits"')) broken = true;
      else next = i + 1;
    }
    i = text.indexOf('{', next);
  }
  // 後面還有一份壞掉的，不能確定前面那份就是定稿：整份不用
  if (broken) return { error: 'bad-json' };
  if (found) return { value: found };
  return { error: sawObject ? 'bad-shape' : 'no-json' };
}

/** 讀 AI 的回覆。整份有問題（貼錯首、被截斷）就拒收；個別修改有問題只略過那幾項 */
export function parseCorrectionReply(text: string, input: CorrectionInput, parts: readonly CorrectionPart[], expectedPart?: number): ReplyResult {
  if (text.length > MAX_REPLY_CHARS) return { ok: false, error: 'too-long' };
  const { value, error } = extractJson(text);
  if (!value) return { ok: false, error: error ?? 'no-json' };
  if (value.version !== CORRECTION_VERSION) return { ok: false, error: 'wrong-version' };
  if (value.song !== correctionSongId(input)) return { ok: false, error: 'wrong-song' };
  const part = parts.find((p) => p.part === value.part);
  if (!part || (expectedPart !== undefined && part.part !== expectedPart)) return { ok: false, error: 'wrong-part' };
  if (!Array.isArray(value.edits)) return { ok: false, error: 'bad-shape' };
  return { ok: true, part: part.part, ...checkEdits(value.edits, part) };
}

function parseEdit(raw: unknown, part: CorrectionPart): Edit | SkipReason {
  if (!raw || typeof raw !== 'object') return 'bad-value';
  const e = raw as Record<string, unknown>;
  // reason 只給人看：去掉控制字元、限制長度，畫面上要當純文字顯示
  const reason = typeof e.reason === 'string' ? e.reason.replace(/\p{Cc}+/gu, ' ').trim().slice(0, MAX_REASON_CHARS) : '';
  const inside = (i: number, [from, to]: [number, number]) => i >= from && i < to;
  if (e.op === 'add') {
    const m = typeof e.candidate === 'string' ? /^c(\d+)$/.exec(e.candidate.trim()) : null;
    if (!m) return 'bad-value';
    const candidate = Number(m[1]);
    return inside(candidate, part.candidates) ? { op: 'add', candidate, reason } : 'unknown-id';
  }
  if (e.op !== 'delete' && e.op !== 'hand') return 'unknown-op';
  // 有些模型會把編號寫成字串 "12"
  const id = typeof e.id === 'string' && /^\d+$/.test(e.id.trim()) ? Number(e.id) : e.id;
  if (typeof id !== 'number' || !Number.isInteger(id)) return 'bad-value';
  if (!inside(id, part.notes)) return 'unknown-id';
  if (e.op === 'delete') return { op: 'delete', id, reason };
  return e.hand === 'left' || e.hand === 'right' ? { op: 'hand', id, hand: e.hand, reason } : 'bad-value';
}

/** 逐項檢查；同一個音重複的只留一個，互相矛盾的（又刪又改手、兩隻手都指定）全部略過 */
function checkEdits(raws: unknown[], part: CorrectionPart): { edits: Edit[]; skipped: { reason: SkipReason; raw: unknown }[] } {
  const skipped: { reason: SkipReason; raw: unknown }[] = [];
  const groups = new Map<string, { edit: Edit; raw: unknown }[]>();
  for (const raw of raws) {
    const edit = parseEdit(raw, part);
    if (typeof edit === 'string') {
      skipped.push({ reason: edit, raw });
      continue;
    }
    const key = edit.op === 'add' ? `c${edit.candidate}` : String(edit.id);
    const g = groups.get(key);
    if (g) g.push({ edit, raw });
    else groups.set(key, [{ edit, raw }]);
  }
  const edits: Edit[] = [];
  const what = (e: Edit) => e.op + (e.op === 'hand' ? e.hand : '');
  for (const g of groups.values()) {
    if (g.some((x) => what(x.edit) !== what(g[0].edit))) {
      for (const x of g) skipped.push({ reason: 'conflict', raw: x.raw });
      continue;
    }
    edits.push(g[0].edit);
    for (const x of g.slice(1)) skipped.push({ reason: 'duplicate', raw: x.raw });
  }
  return { edits, skipped };
}

/**
 * 套用修改，回傳新的音符（依時間排序），不改 input。
 * 補的音落在同音高、還在響的音中間時，把前一個音收在新的音開始的地方（同一個鍵重彈）。
 */
export function applyCorrections(input: CorrectionInput, edits: readonly Edit[]): Note[] {
  const deleted = new Set<number>();
  const hands = new Map<number, Hand>();
  const added = new Set<number>();
  for (const e of edits) {
    if (e.op === 'delete') deleted.add(e.id);
    else if (e.op === 'hand') hands.set(e.id, e.hand);
    else added.add(e.candidate);
  }
  const plain = ({ onset: _onset, ...n }: ScoredNote): Note => n;
  const out: Note[] = [];
  input.notes.forEach((n, i) => {
    if (deleted.has(i)) return;
    const hand = hands.get(i);
    out.push(hand ? { ...plain(n), hand } : plain(n));
  });
  const extra = [...added].flatMap((i) => (input.candidates[i] ? [plain(input.candidates[i])] : []));
  for (const x of extra) {
    for (const n of out) if (n.pitch === x.pitch && n.start < x.start && n.start + n.duration > x.start) n.duration = x.start - n.start;
  }
  // 反過來：補的音不蓋過後面同音高的音
  const all = [...out, ...extra].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  for (const x of extra) {
    const next = all.find((n) => n.pitch === x.pitch && n.start > x.start);
    if (next && x.start + x.duration > next.start) x.duration = next.start - x.start;
  }
  return all;
}
