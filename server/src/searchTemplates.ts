import { createHash } from 'node:crypto';
import type { ErrorExtra } from './errors.js';

/**
 * 搜尋查詢範本（後台「設定 → 搜尋查詢範本」可以改，存在 settings 表的 searchTemplates）。
 *
 * 每種樂器、每種語言（zh / en）各有一串「要補上的字」：依序補在使用者輸入後面，
 * 輸入裡已經有這個字或它的任一別名就跳過；另外有一串「比對歌名前要拿掉的字」（ignore），
 * 只影響相關度（relevance.ts），不影響送給 YouTube 的查詢。
 *
 * 管理者只寫一般文字，不寫 regex：regex 在這裡由程式產生（跳脫特殊字元）。
 *   - 中日韓文字：直接找子字串
 *   - 拉丁文字：前後是英數字的那一端加字界（\b），不分大小寫
 *   - 比對前輸入先做 NFKC（全形轉半形）
 *
 * 範本等於程式預設時，一律走下面的 legacy 函式（與改成可設定之前逐字相同），
 * 快取 key 也不加範本版本（見 searchCache.ts），部署這個功能不會讓既有快取失效。
 * 產生的 regex 跟舊的手寫 regex 在少數邊角輸入不同（例如舊的 /midi/ 是子字串比對，
 * 「Humidity」不會補 midi；產生的是字界比對，會補），所以不能拿產生的版本取代預設。
 *
 * 這個模組不 import youtube.ts / searchProfiles.ts（它們都 import 這裡），避免循環。
 * 排序、譜連結分級、配額都不是範本的一部分。
 */

export type TemplateInstrument = 'piano' | 'guitar' | 'ukulele';
export type QueryLang = 'zh' | 'en';

export const TEMPLATE_INSTRUMENTS: readonly TemplateInstrument[] = ['piano', 'guitar', 'ukulele'];
export const QUERY_LANGS: readonly QueryLang[] = ['zh', 'en'];

export interface TemplateWord {
  /** 補在查詢後面的字 */
  word: string;
  /** 輸入裡已經有這些字（或 word 本身）就不補 */
  aliases: string[];
}

export interface InstrumentTemplate {
  /** 依語言要補上的字（依序） */
  append: Record<QueryLang, TemplateWord[]>;
  /** 比對歌名前要從輸入拿掉的字（樂器、和弦、譜…）；不分語言 */
  ignore: string[];
}

export type SearchTemplates = Record<TemplateInstrument, InstrumentTemplate>;

/** 驗證上限 */
export const TEMPLATE_LIMITS = {
  /** 每個字（word / alias / ignore）最多幾個字元 */
  wordLength: 30,
  /** 每種語言最多補幾個字 */
  appendWords: 6,
  /** 每個字最多幾個別名 */
  aliases: 12,
  /** 每種樂器最多幾個 ignore 字 */
  ignoreWords: 60,
  /** 整份範本 JSON 最多幾個位元組（UTF-8） */
  totalBytes: 6_000,
} as const;

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** 查詢的語言：輸入裡有中日韓文字就用中文範本 */
export const queryLang = (input: string): QueryLang => (CJK.test(input) ? 'zh' : 'en');

// ---------------------------------------------------------------- 程式預設

const w = (word: string, ...aliases: string[]): TemplateWord => ({ word, aliases });
const COMMON_IGNORE = ['chord', 'chords', 'tab', 'tabs', 'easy', 'tutorial', 'lesson', 'cover', '和弦', '譜', '谱', '教學', '教学', '彈唱', '弹唱', '簡單', '简单'];

/** 程式預設：跟改成可設定之前的行為相同（見 legacy 函式） */
export const DEFAULT_SEARCH_TEMPLATES: SearchTemplates = {
  piano: {
    append: { zh: [w('midi', 'synthesia')], en: [w('midi', 'synthesia')] },
    ignore: [],
  },
  guitar: {
    append: {
      zh: [w('吉他', 'guitar'), w('和弦', 'chord', 'chords')],
      en: [w('guitar', '吉他'), w('chords', 'chord', '和弦')],
    },
    ignore: ['guitar', 'guitars', '吉他', ...COMMON_IGNORE],
  },
  ukulele: {
    append: {
      zh: [w('烏克麗麗', '乌克丽丽', '尤克里里', 'ukulele', 'uke'), w('和弦', 'chord', 'chords')],
      en: [w('ukulele', 'uke', '烏克麗麗', '乌克丽丽', '尤克里里'), w('chords', 'chord', '和弦')],
    },
    ignore: ['ukulele', 'ukuleles', 'uke', 'ukes', '烏克麗麗', '乌克丽丽', '尤克里里', ...COMMON_IGNORE],
  },
};

// ---------------------------------------------------------------- legacy（預設範本實際使用的函式，不能改）

/** 鋼琴：使用者輸入的歌名若沒有 MIDI 相關字眼，自動補上（原本的 youtube.ts buildQuery） */
export function legacyMidiQuery(input: string): string {
  const q = input.trim();
  return /midi|synthesia/i.test(q) ? q : `${q} midi`;
}

interface LegacyChordTemplate {
  words: Record<QueryLang, Array<{ word: string; typed: RegExp }>>;
  ignore: RegExp;
}
const LEGACY_CHORD_WORDS = { word: '和弦', typed: /和弦|chords?\b/i };
const LEGACY_CHORDS_EN = { word: 'chords', typed: /\bchords?\b|和弦/i };
const LEGACY_COMMON_IGNORE = String.raw`\bchords?\b|\btabs?\b|\beasy\b|\btutorial\b|\blesson\b|\bcover\b|和弦|譜|谱|教學|教学|彈唱|弹唱|簡單|简单`;
const LEGACY_CHORD: Record<'guitar' | 'ukulele', LegacyChordTemplate> = {
  guitar: {
    words: {
      zh: [{ word: '吉他', typed: /吉他|guitar/i }, LEGACY_CHORD_WORDS],
      en: [{ word: 'guitar', typed: /guitar|吉他/i }, LEGACY_CHORDS_EN],
    },
    ignore: new RegExp(String.raw`\bguitars?\b|吉他|${LEGACY_COMMON_IGNORE}`, 'giu'),
  },
  ukulele: {
    words: {
      zh: [{ word: '烏克麗麗', typed: /烏克麗麗|乌克丽丽|尤克里里|ukulele|\buke\b/i }, LEGACY_CHORD_WORDS],
      en: [{ word: 'ukulele', typed: /ukulele|\buke\b|烏克麗麗|乌克丽丽|尤克里里/i }, LEGACY_CHORDS_EN],
    },
    ignore: new RegExp(String.raw`\bukuleles?\b|\bukes?\b|烏克麗麗|乌克丽丽|尤克里里|${LEGACY_COMMON_IGNORE}`, 'giu'),
  },
};

/** 吉他 / 烏克麗麗：原本的 buildChordQuery */
export function legacyChordQuery(id: 'guitar' | 'ukulele', input: string): string {
  const t = LEGACY_CHORD[id];
  const q = input.trim().replace(/\s+/g, ' ');
  const nfkc = q.normalize('NFKC');
  const extra = t.words[queryLang(q)].filter((x) => !x.typed.test(nfkc)).map((x) => x.word);
  return [q, ...extra].join(' ');
}

/** 吉他 / 烏克麗麗：原本比對歌名前拿掉通用字的方式 */
export function legacyChordIgnore(id: 'guitar' | 'ukulele', input: string): string {
  return input.replace(LEGACY_CHORD[id].ignore, ' ');
}

// ---------------------------------------------------------------- 驗證

/** message 是中文說明；extra 給後台翻譯用（哪裡錯了、哪一種錯，見 docs/i18n.md 的 INVALID_VALUE） */
export class TemplateError extends Error {
  constructor(
    message: string,
    readonly extra: Required<ErrorExtra>,
  ) {
    super(message);
  }
}

/** 範本裡的位置：text 接在中文訊息前面；params 是同一個位置的代碼（part）與它的樂器、語言、第幾個 */
interface Place {
  text: string;
  params: NonNullable<ErrorExtra['params']>;
}

const bad = (msg: string, detail: string, params: Place['params']) => new TemplateError(msg, { detail, params });
const INSTRUMENT_TEXT: Record<TemplateInstrument, string> = { piano: '鋼琴', guitar: '吉他', ukulele: '烏克麗麗' };
const LANG_TEXT: Record<QueryLang, string> = { zh: '中文', en: '英文' };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function onlyKeys(o: Record<string, unknown>, keys: readonly string[], { text, params }: Place) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw bad(`${text}有不認得的欄位「${k}」`, 'TEMPLATE_UNKNOWN_FIELD', { ...params, field: k });
}

/** 一個字：NFKC、去頭尾空白、連續空白合成一個；不能空白、不能有控制字元、長度有上限 */
function cleanWord(v: unknown, { text, params }: Place): string {
  if (typeof v !== 'string') throw bad(`${text}必須是文字`, 'TEMPLATE_NOT_TEXT', params);
  const s = v.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!s) throw bad(`${text}不能是空白`, 'TEMPLATE_BLANK', params);
  if (/[\p{Cc}\p{Cf}]/u.test(s)) throw bad(`${text}不能含控制字元`, 'TEMPLATE_CONTROL_CHARS', params);
  if ([...s].length > TEMPLATE_LIMITS.wordLength) {
    throw bad(`${text}最多 ${TEMPLATE_LIMITS.wordLength} 字：「${s}」`, 'TEMPLATE_WORD_TOO_LONG', { ...params, max: TEMPLATE_LIMITS.wordLength, value: s });
  }
  return s;
}

/** 不分大小寫去掉重複（保留第一次出現的寫法與順序） */
function dedupe(list: string[], skip: Set<string> = new Set()): string[] {
  const seen = new Set(skip);
  const out: string[] = [];
  for (const s of list) {
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function parseWord(v: unknown, where: Place): TemplateWord {
  const { text, params } = where;
  if (!isPlainObject(v)) throw bad(`${text}格式不正確`, 'TEMPLATE_BAD_FORMAT', params);
  onlyKeys(v, ['word', 'aliases'], where);
  const word = cleanWord(v.word, { text: `${text}的字`, params: { ...params, part: 'wordText' } });
  const rawAliases = v.aliases ?? [];
  const inAliases = { ...params, part: 'aliases' };
  if (!Array.isArray(rawAliases)) throw bad(`${text}的別名必須是清單`, 'TEMPLATE_NOT_LIST', inAliases);
  if (rawAliases.length > TEMPLATE_LIMITS.aliases) {
    throw bad(`${text}的別名最多 ${TEMPLATE_LIMITS.aliases} 個`, 'TEMPLATE_TOO_MANY', { ...inAliases, max: TEMPLATE_LIMITS.aliases });
  }
  const aliases = dedupe(
    rawAliases.map((a, i) => cleanWord(a, { text: `${text}的第 ${i + 1} 個別名`, params: { ...params, part: 'alias', alias: i + 1 } })),
    new Set([word.toLowerCase()]),
  );
  return { word, aliases };
}

function parseInstrument(v: unknown, id: TemplateInstrument): InstrumentTemplate {
  const name = INSTRUMENT_TEXT[id];
  const whole: Place = { text: `${name}的範本`, params: { part: 'instrument', instrument: id } };
  if (!isPlainObject(v)) throw bad(`${whole.text}格式不正確`, 'TEMPLATE_BAD_FORMAT', whole.params);
  onlyKeys(v, ['append', 'ignore'], whole);
  const inAppend: Place = { text: `${name}的「補上的字」`, params: { part: 'append', instrument: id } };
  if (!isPlainObject(v.append)) throw bad(`${inAppend.text}格式不正確`, 'TEMPLATE_BAD_FORMAT', inAppend.params);
  onlyKeys(v.append, QUERY_LANGS, inAppend);
  const append = {} as Record<QueryLang, TemplateWord[]>;
  for (const lang of QUERY_LANGS) {
    const where = `${name}（${LANG_TEXT[lang]}）`;
    const params = { part: 'appendLang', instrument: id, lang };
    const list = v.append[lang] ?? [];
    if (!Array.isArray(list)) throw bad(`${where}的「補上的字」必須是清單`, 'TEMPLATE_NOT_LIST', params);
    if (list.length > TEMPLATE_LIMITS.appendWords) {
      throw bad(`${where}最多補 ${TEMPLATE_LIMITS.appendWords} 個字`, 'TEMPLATE_TOO_MANY_WORDS', { ...params, max: TEMPLATE_LIMITS.appendWords });
    }
    const words = list.map((x, i) => parseWord(x, { text: `${where}第 ${i + 1} 個補上的字`, params: { ...params, part: 'word', word: i + 1 } }));
    const seen = new Set<string>();
    for (const x of words) {
      const k = x.word.toLowerCase();
      if (seen.has(k)) throw bad(`${where}重複補上「${x.word}」`, 'TEMPLATE_DUPLICATE_WORD', { ...params, value: x.word });
      seen.add(k);
    }
    append[lang] = words;
  }
  const rawIgnore = v.ignore ?? [];
  const inIgnore = { part: 'ignore', instrument: id };
  if (!Array.isArray(rawIgnore)) throw bad(`${name}的「比對時忽略的字」必須是清單`, 'TEMPLATE_NOT_LIST', inIgnore);
  if (rawIgnore.length > TEMPLATE_LIMITS.ignoreWords) {
    throw bad(`${name}的「比對時忽略的字」最多 ${TEMPLATE_LIMITS.ignoreWords} 個`, 'TEMPLATE_TOO_MANY', { ...inIgnore, max: TEMPLATE_LIMITS.ignoreWords });
  }
  const ignore = dedupe(
    rawIgnore.map((x, i) => cleanWord(x, { text: `${name}第 ${i + 1} 個忽略的字`, params: { ...inIgnore, part: 'ignoreWord', word: i + 1 } })),
  );
  return { append, ignore };
}

/**
 * 驗證並正規化整份範本。輸出再丟進來會得到一樣的結果（settings.load() 會重新驗證資料庫裡的值）。
 * 不合法丟 TemplateError（中文訊息，由 settings.ts 轉成 SettingError）。
 */
export function parseSearchTemplates(v: unknown): SearchTemplates {
  const all: Place = { text: '搜尋範本', params: { part: 'templates' } };
  if (!isPlainObject(v)) throw bad(`${all.text}格式不正確`, 'TEMPLATE_BAD_FORMAT', all.params);
  onlyKeys(v, TEMPLATE_INSTRUMENTS, all);
  const out = {} as SearchTemplates;
  for (const id of TEMPLATE_INSTRUMENTS) {
    if (v[id] === undefined) throw bad(`缺少${INSTRUMENT_TEXT[id]}的範本`, 'TEMPLATE_MISSING', { instrument: id });
    out[id] = parseInstrument(v[id], id);
  }
  if (Buffer.byteLength(JSON.stringify(out)) > TEMPLATE_LIMITS.totalBytes) {
    throw bad(`搜尋範本太大（上限 ${TEMPLATE_LIMITS.totalBytes} 位元組）`, 'TEMPLATE_TOO_LARGE', { max: TEMPLATE_LIMITS.totalBytes });
  }
  return out;
}

// ---------------------------------------------------------------- regex 產生

/** 跳脫 regex 特殊字元（u 旗標下只能跳脫語法字元，所以不跳脫「-」） */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const isWordChar = (ch: string) => /\w/.test(ch);

/** 一個字的 regex 片段：中日韓找子字串；英數字的那一端加字界 */
export function termPattern(term: string): string {
  const s = term.normalize('NFKC');
  const chars = [...s];
  const head = isWordChar(chars[0]) ? '\\b' : '';
  const tail = isWordChar(chars[chars.length - 1]) ? '\\b' : '';
  return head + escapeRe(s) + tail;
}

/** 多個字合成一個 regex；長的排前面（「烏克麗麗」先於「麗」）。空清單回 null（空的 alternation 什麼都會對上） */
export function termsRegex(terms: string[], flags: string): RegExp | null {
  const list = [...new Set(terms.map((t) => t.normalize('NFKC')).filter(Boolean))];
  if (list.length === 0) return null;
  list.sort((a, b) => [...b].length - [...a].length);
  return new RegExp(list.map(termPattern).join('|'), flags);
}

// ---------------------------------------------------------------- 編譯

export interface CompiledTemplate {
  /** 送給 YouTube 的查詢 */
  buildQuery(input: string): string;
  /** 比對歌名前拿掉 ignore 的字（再交給 queryTerms） */
  stripIgnored(input: string): string;
  /** 範本版本：等於程式預設時為 null（快取 key 不變） */
  tag: string | null;
  /** 這份（已正規化的）範本 */
  template: InstrumentTemplate;
}

const canonical = (t: InstrumentTemplate) => JSON.stringify(t);
const DEFAULT_CANONICAL = Object.fromEntries(
  TEMPLATE_INSTRUMENTS.map((id) => [id, canonical(parseInstrument(DEFAULT_SEARCH_TEMPLATES[id], id))]),
) as Record<TemplateInstrument, string>;

export const isDefaultTemplate = (id: TemplateInstrument, t: InstrumentTemplate) => canonical(t) === DEFAULT_CANONICAL[id];

/** 依範本產生（不看是不是預設）；測試與「試算」也用這個 */
export function generatedBuilder(t: InstrumentTemplate): Pick<CompiledTemplate, 'buildQuery' | 'stripIgnored'> {
  const typed = Object.fromEntries(
    QUERY_LANGS.map((lang) => [lang, t.append[lang].map((x) => ({ word: x.word, re: termsRegex([x.word, ...x.aliases], 'iu')! }))]),
  ) as Record<QueryLang, Array<{ word: string; re: RegExp }>>;
  const ignore = termsRegex(t.ignore, 'giu');
  return {
    buildQuery(input) {
      const q = input.trim().replace(/\s+/g, ' ');
      const nfkc = q.normalize('NFKC');
      const extra = typed[queryLang(q)].filter((x) => !x.re.test(nfkc)).map((x) => x.word);
      return [q, ...extra].join(' ');
    },
    stripIgnored: (input) => (ignore ? input.normalize('NFKC').replace(ignore, ' ') : input),
  };
}

export function compileTemplate(id: TemplateInstrument, t: InstrumentTemplate): CompiledTemplate {
  if (isDefaultTemplate(id, t)) {
    // 預設範本：走原本的函式，查詢與快取 key 逐字不變
    return id === 'piano'
      ? { buildQuery: legacyMidiQuery, stripIgnored: (s) => s, tag: null, template: t }
      : { buildQuery: (s) => legacyChordQuery(id, s), stripIgnored: (s) => legacyChordIgnore(id, s), tag: null, template: t };
  }
  const tag = createHash('sha256').update(canonical(t)).digest('hex').slice(0, 10);
  return { ...generatedBuilder(t), tag, template: t };
}

// ---------------------------------------------------------------- 目前生效的範本

export type CompiledTemplates = Readonly<Record<TemplateInstrument, CompiledTemplate>>;

export function compileTemplates(t: SearchTemplates): CompiledTemplates {
  return Object.freeze(
    Object.fromEntries(TEMPLATE_INSTRUMENTS.map((id) => [id, compileTemplate(id, t[id])])) as Record<TemplateInstrument, CompiledTemplate>,
  );
}

let active: CompiledTemplates = compileTemplates(DEFAULT_SEARCH_TEMPLATES);
const listeners: Array<(t: CompiledTemplates) => void> = [];

/** 目前生效的範本（一次取一份不可變的 snapshot） */
export const activeTemplates = (): CompiledTemplates => active;

/** 套用新的範本（線上設定改了、或啟動時從資料庫讀回）；不合法的值丟 TemplateError、維持原本的 */
export function applySearchTemplates(value: unknown): void {
  active = compileTemplates(value == null ? DEFAULT_SEARCH_TEMPLATES : parseSearchTemplates(value));
  for (const fn of listeners) fn(active);
}

/** 範本改變時通知（searchProfiles.ts 用來重建 profile） */
export function onTemplatesChange(fn: (t: CompiledTemplates) => void): void {
  listeners.push(fn);
}

// ---------------------------------------------------------------- 後台「試算」

export interface TemplatePreview {
  instrument: TemplateInstrument;
  lang: QueryLang;
  /** 用這份範本會送給 YouTube 的查詢 */
  query: string;
  /** 目前生效的範本會送出的查詢（跟 query 不同 = 儲存後這個關鍵字會重新打 YouTube） */
  liveQuery: string;
  /** 比對歌名用的關鍵詞（拿掉 ignore 的字之後） */
  terms: string[];
  /** 這份範本等於程式預設 */
  isDefault: boolean;
}

/** 試算：不打 YouTube、不花配額。templates 不合法丟 TemplateError */
export function previewSearchTemplate(
  templates: SearchTemplates,
  instrument: TemplateInstrument,
  input: string,
  terms: (s: string) => string[],
): TemplatePreview {
  const compiled = compileTemplate(instrument, templates[instrument]);
  return {
    instrument,
    lang: queryLang(input.trim()),
    query: compiled.buildQuery(input),
    liveQuery: active[instrument].buildQuery(input),
    terms: terms(compiled.stripIgnored(input)),
    isDefault: compiled.tag === null,
  };
}
