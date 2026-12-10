/**
 * 每種樂器各自的搜尋設定（SearchProfile）。樂器之間不共用「要搜什麼」：
 * 查詢範本、「使用者已經打了」的字、比對歌名時要忽略的字、從說明抽什麼、怎麼排序、快取命名空間都各自定義。
 * 路由只依 instrument 查表，不寫 if (instrument === ...)。新增樂器 = 在 PROFILES 加一筆。
 *
 * 鋼琴（piano）完全照舊：同樣的查詢（自動補 midi）、同樣的快取 key、同樣的排序、會查站內目錄並寫入 videos 表。
 * 吉他 / 烏克麗麗：查詢補上樂器與「和弦」字，抽出譜連結與說明裡的和弦（sheetTiers.ts），依 tier 排序；
 * 不查站內目錄也不寫 videos 表（那是鋼琴 MIDI 的目錄，首頁 Dashboard 會用到）。
 */
import { buildQuery as buildMidiQuery, sortRecommended, type SearchResponse, type VideoResult } from './youtube.js';
import { queryTerms } from './relevance.js';
import { sheetInfo, type SheetInfo } from './sheetTiers.js';
import type { ExtractedLink } from './links.js';

export type InstrumentId = 'piano' | 'guitar' | 'ukulele';
/** 查詢的語言：輸入裡有中日韓文字就用中文範本 */
export type QueryLang = 'zh' | 'en';

export interface SearchProfile {
  id: InstrumentId;
  /** 送給 YouTube 的查詢 */
  buildQuery(input: string): string;
  /** 比對歌名用的關鍵詞（relevance.ts）；會先去掉這個樂器自己的通用字 */
  terms(input: string): string[];
  /** 每部影片從說明額外抽出的欄位（鋼琴沒有） */
  extract?(description: string, links: ExtractedLink[], terms: string[]): Partial<VideoResult>;
  /** 搜尋結果排序 */
  rank(items: VideoResult[]): VideoResult[];
  /** 快取 key 的命名空間；null = 鋼琴沿用原本的 key（不能改，否則既有快取全部失效） */
  cacheNamespace: string | null;
  /** 快取沒有時先查站內目錄、打完 YouTube 寫入 videos 表（只有鋼琴：目錄是 MIDI 影片） */
  useCatalog: boolean;
  /** 額外的 search.list 參數（目前沒有樂器需要） */
  youtubeParams?: Record<string, string>;
  /** 加在搜尋回應最上層的欄位（鋼琴沒有，維持原本的格式） */
  responseExtra: Partial<Pick<SearchResponse, 'instrument'>>;
  /** 封鎖清單拿掉連結後要不要重新排序（譜連結被拿掉時 tier 會變；鋼琴維持快取裡的順序） */
  rerankAfterBlocklist: boolean;
  /** 支援 /api/videos/:id/chords（從說明匯入和弦） */
  descriptionChords: boolean;
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
export const queryLang = (input: string): QueryLang => (CJK.test(input) ? 'zh' : 'en');

/** 以空白或字界判斷使用者是不是已經打了某個字（中文沒有空白，直接找子字串） */
const typed = (input: string, re: RegExp) => re.test(input.normalize('NFKC'));

// ---------------------------------------------------------------- 鋼琴

const piano: SearchProfile = {
  id: 'piano',
  buildQuery: buildMidiQuery,
  terms: queryTerms,
  rank: sortRecommended,
  cacheNamespace: null,
  useCatalog: true,
  responseExtra: {},
  rerankAfterBlocklist: false,
  descriptionChords: false,
};

// ---------------------------------------------------------------- 和弦譜樂器（吉他、烏克麗麗）

interface ChordTemplate {
  /** 依語言要補上的字，依序補，已經打了（typed）的就跳過 */
  words: Record<QueryLang, Array<{ word: string; typed: RegExp }>>;
  /** 比對歌名前要從輸入拿掉的字（樂器、和弦、譜…） */
  ignore: RegExp;
}

const CHORD_WORDS = { word: '和弦', typed: /和弦|chords?\b/i };
const CHORDS_EN = { word: 'chords', typed: /\bchords?\b|和弦/i };
/** 兩種樂器都會打、但跟歌名無關的字 */
const COMMON_IGNORE = String.raw`\bchords?\b|\btabs?\b|\beasy\b|\btutorial\b|\blesson\b|\bcover\b|和弦|譜|谱|教學|教学|彈唱|弹唱|簡單|简单`;

/** 查詢範本：等真實搜尋驗證後可以只改這張表（見 docs/research/chord-sheet-sources/README.md 的 Query templates） */
export const CHORD_TEMPLATES: Record<'guitar' | 'ukulele', ChordTemplate> = {
  guitar: {
    words: {
      zh: [{ word: '吉他', typed: /吉他|guitar/i }, CHORD_WORDS],
      en: [{ word: 'guitar', typed: /guitar|吉他/i }, CHORDS_EN],
    },
    ignore: new RegExp(String.raw`\bguitars?\b|吉他|${COMMON_IGNORE}`, 'giu'),
  },
  ukulele: {
    words: {
      zh: [{ word: '烏克麗麗', typed: /烏克麗麗|乌克丽丽|尤克里里|ukulele|\buke\b/i }, CHORD_WORDS],
      en: [{ word: 'ukulele', typed: /ukulele|\buke\b|烏克麗麗|乌克丽丽|尤克里里/i }, CHORDS_EN],
    },
    ignore: new RegExp(String.raw`\bukuleles?\b|\bukes?\b|烏克麗麗|乌克丽丽|尤克里里|${COMMON_IGNORE}`, 'giu'),
  },
};

export function buildChordQuery(template: ChordTemplate, input: string): string {
  const q = input.trim().replace(/\s+/g, ' ');
  const extra = template.words[queryLang(q)].filter((w) => !typed(q, w.typed)).map((w) => w.word);
  return [q, ...extra].join(' ');
}

/** 吉他 / 烏克麗麗的排序：相關的在前；依 tier 1、2、3、4、沒有；同一個 tier 保持 YouTube 的順序 */
export function rankBySheetTier(items: VideoResult[]): VideoResult[] {
  const rel = (v: VideoResult) => Number(v.relevant !== false);
  const tier = (v: VideoResult) => v.sheetTier ?? 9;
  return items
    .map((v, i) => [v, i] as const)
    .sort(([a, i], [b, j]) => rel(b) - rel(a) || tier(a) - tier(b) || i - j)
    .map(([v]) => v);
}

function chordProfile(id: 'guitar' | 'ukulele'): SearchProfile {
  const template = CHORD_TEMPLATES[id];
  return {
    id,
    buildQuery: (input) => buildChordQuery(template, input),
    terms: (input) => queryTerms(input.replace(template.ignore, ' ')),
    extract: (description, links, terms): Pick<VideoResult, keyof SheetInfo> => sheetInfo({ terms }, description, links),
    rank: rankBySheetTier,
    cacheNamespace: id,
    useCatalog: false,
    responseExtra: { instrument: id },
    rerankAfterBlocklist: true,
    descriptionChords: true,
  };
}

export const PROFILES: Readonly<Record<InstrumentId, SearchProfile>> = {
  piano,
  guitar: chordProfile('guitar'),
  ukulele: chordProfile('ukulele'),
};

/** 依 instrument 參數找 profile：沒給 = 鋼琴；不認得回傳 null（路由回 400 BAD_INSTRUMENT） */
export function profileFor(instrument: unknown): SearchProfile | null {
  if (instrument === undefined || instrument === '') return PROFILES.piano;
  if (typeof instrument !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(PROFILES, instrument) ? PROFILES[instrument as InstrumentId] : null;
}

