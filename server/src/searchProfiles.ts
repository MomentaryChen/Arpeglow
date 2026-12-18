/**
 * 每種樂器各自的搜尋設定（SearchProfile）。樂器之間不共用「要搜什麼」：
 * 查詢範本、「使用者已經打了」的字、比對歌名時要忽略的字、從說明抽什麼、怎麼排序、快取命名空間都各自定義。
 * 路由只依 instrument 查表，不寫 if (instrument === ...)。新增樂器 = 在 PROFILES 加一筆。
 *
 * 鋼琴（piano）完全照舊：同樣的查詢（自動補 midi）、同樣的快取 key、同樣的排序、會查站內目錄並寫入 videos 表。
 * 吉他 / 烏克麗麗：查詢補上樂器與「和弦」字，抽出譜連結與說明裡的和弦（sheetTiers.ts），依 tier 排序；
 * 不查站內目錄也不寫 videos 表（那是鋼琴 MIDI 的目錄，首頁 Dashboard 會用到）。
 */
import { sortRecommended, type SearchResponse, type VideoResult } from './youtube.js';
import { queryTerms } from './relevance.js';
import { sheetInfo, type SheetInfo } from './sheetTiers.js';
import type { ExtractedLink } from './links.js';
import { activeTemplates, onTemplatesChange, queryLang, type CompiledTemplate, type CompiledTemplates, type QueryLang } from './searchTemplates.js';

export type InstrumentId = 'piano' | 'guitar' | 'ukulele';
export type { QueryLang };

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
  /** 查詢範本的版本（searchTemplates.ts）；範本等於程式預設時為 null，快取 key 與以前相同 */
  templateTag: string | null;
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

export { queryLang };

// ---------------------------------------------------------------- 鋼琴

function pianoProfile(t: CompiledTemplate): SearchProfile {
  return {
    id: 'piano',
    buildQuery: t.buildQuery,
    // 預設範本沒有 ignore 字：直接用 queryTerms，與以前相同
    terms: t.tag === null ? queryTerms : (input) => queryTerms(t.stripIgnored(input)),
    rank: sortRecommended,
    cacheNamespace: null,
    templateTag: t.tag,
    useCatalog: true,
    responseExtra: {},
    rerankAfterBlocklist: false,
    descriptionChords: false,
  };
}

// ---------------------------------------------------------------- 和弦譜樂器（吉他、烏克麗麗）
// 查詢範本（補上的字、比對時忽略的字）在 searchTemplates.ts，後台「設定」可以改

/** 吉他 / 烏克麗麗的排序：相關的在前；依 tier 1、2、3、4、沒有；同一個 tier 保持 YouTube 的順序 */
export function rankBySheetTier(items: VideoResult[]): VideoResult[] {
  const rel = (v: VideoResult) => Number(v.relevant !== false);
  const tier = (v: VideoResult) => v.sheetTier ?? 9;
  return items
    .map((v, i) => [v, i] as const)
    .sort(([a, i], [b, j]) => rel(b) - rel(a) || tier(a) - tier(b) || i - j)
    .map(([v]) => v);
}

function chordProfile(id: 'guitar' | 'ukulele', t: CompiledTemplate): SearchProfile {
  return {
    id,
    buildQuery: t.buildQuery,
    terms: (input) => queryTerms(t.stripIgnored(input)),
    extract: (description, links, terms): Pick<VideoResult, keyof SheetInfo> => sheetInfo({ terms }, description, links),
    rank: rankBySheetTier,
    cacheNamespace: id,
    templateTag: t.tag,
    useCatalog: false,
    responseExtra: { instrument: id },
    rerankAfterBlocklist: true,
    descriptionChords: true,
  };
}

function buildProfiles(t: CompiledTemplates): Readonly<Record<InstrumentId, SearchProfile>> {
  return Object.freeze({
    piano: pianoProfile(t.piano),
    guitar: chordProfile('guitar', t.guitar),
    ukulele: chordProfile('ukulele', t.ukulele),
  });
}

/**
 * 目前生效的 profile（ES module live binding：範本改了就換成新的一份）。
 * 每個請求用 profileFor 取一次，整個請求都用同一份，不會半途換範本。
 */
export let PROFILES: Readonly<Record<InstrumentId, SearchProfile>> = buildProfiles(activeTemplates());
onTemplatesChange((t) => {
  PROFILES = buildProfiles(t);
});

/** 依 instrument 參數找 profile：沒給 = 鋼琴；不認得回傳 null（路由回 400 BAD_INSTRUMENT） */
export function profileFor(instrument: unknown): SearchProfile | null {
  if (instrument === undefined || instrument === '') return PROFILES.piano;
  if (typeof instrument !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(PROFILES, instrument) ? PROFILES[instrument as InstrumentId] : null;
}

