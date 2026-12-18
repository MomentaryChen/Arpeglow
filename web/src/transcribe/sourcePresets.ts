/**
 * 轉譜的後處理參數（NoteParams）與「影片裡的樂器」：依來源樂器選後處理預設（不用重跑模型），並記住上次的選擇。
 * 存進我的曲子時也一起存（SongMeta.sourceInstrument）：在吉他模式的 TAB 指彈打開時，吉他來源預設照原譜彈。
 */
import { isSourceInstrument, type SourceInstrument } from '@arpeglow/midi-core/songLibrary';
import type { HarmonicParams } from './postprocess';

export type { SourceInstrument } from '@arpeglow/midi-core/songLibrary';

export interface NoteParams {
  /** 音符起始的判定門檻（越高越保守） */
  onsetThreshold: number;
  /** 音符持續的判定門檻（越高音符越短、越少） */
  frameThreshold: number;
  /** 最短音長（毫秒） */
  minNoteMs: number;
  /** 補抓沒有明顯起音的音 */
  melodiaTrick: boolean;
  /** 移除疑似八度/十二度泛音（postprocess.ts 的 suppressHarmonics） */
  suppressHarmonics: boolean;
  /** 泛音抑制的細節；沒給就用 DEFAULT_HARMONIC_PARAMS（鋼琴量測的值） */
  harmonic?: HarmonicParams;
}

/** 泛音抑制預設是否開啟（依合成樂譜的量測決定，見 README） */
export const SUPPRESS_HARMONICS_DEFAULT = false;

/**
 * 預設值依實測調整（鋼琴取樣合成的已知樂譜 + 公有領域鋼琴錄音）：
 * 套件預設（起始 0.5、開 melodia）召回率很高，但多出的音幾乎和真音一樣多，大多是八度/十二度泛音；
 * 起始 0.7 + 關 melodia 在每組測試的 F1 都最高，召回率只降 0–2%（有殘響時降較多）。
 * 這也是「鋼琴」來源的預設。
 */
export const DEFAULT_PARAMS: NoteParams = {
  onsetThreshold: 0.7,
  frameThreshold: 0.3,
  minNoteMs: 120,
  melodiaTrick: false,
  suppressHarmonics: SUPPRESS_HARMONICS_DEFAULT,
};

export const SOURCE_LABELS: Record<SourceInstrument, string> = {
  piano: '鋼琴',
  guitar: '吉他',
  other: '其他（人聲、混合）',
};

/**
 * 吉他的泛音抑制（未用真實吉他錄音量測，需要再調）。
 *
 * 吉他是撥弦、會衰減的音色，第 2、3 泛音（高八度、高八度加五度＝十二度）很強，
 * Basic Pitch 常把它們當成另一個音，所以吉他預設開啟泛音抑制。
 * 但吉他的開放和弦本來就充滿真的八度與十二度（例如 E 和弦：E2–E3–E4、B2–B3，E2 到 B3 就是十二度），
 * 鋼琴量測裡泛音抑制最傷的正是「有真八度、十二度重疊」的曲子（見 README），所以其餘條件都取保守：
 * - intervals 維持 [12, 19]：不加兩個八度（24），第 4 泛音較弱，加了反而容易拿掉和弦裡的真音。
 * - maxOnsetFrames 維持 2（約 23 ms）：刷弦時上方弦晚幾十 ms 才響，真的和弦音較不會落進視窗；
 *   泛音和基音同一個撥弦，起始幾乎一致，2 frame 已足夠。
 * - ratio 從 0.6 降到 0.5：上方音要比下方音弱一半以上才移除，和弦裡音量相近的真音保留。
 * 起始、持續門檻、最短音長、melodia 都沿用鋼琴實測值：沒有吉他素材可以量，只改一個變數，之後實測時比較好歸因。
 */
export const GUITAR_HARMONIC_PARAMS: HarmonicParams = { maxOnsetFrames: 2, ratio: 0.5, intervals: [12, 19] };

/**
 * 各來源樂器的後處理預設。
 * - 鋼琴：與原本的 DEFAULT_PARAMS 完全相同（行為不變）。
 * - 吉他：同鋼琴，只多開泛音抑制（GUITAR_HARMONIC_PARAMS）。
 * - 其他（人聲、混合）：同鋼琴。人聲有顫音、混音什麼都有，沒有量測依據可以選得比鋼琴的實測值更好；
 *   泛音抑制維持關閉，因為混音裡真的八度（人聲與伴奏重疊）很常見。
 */
const PRESETS: Record<SourceInstrument, NoteParams> = {
  piano: DEFAULT_PARAMS,
  guitar: { ...DEFAULT_PARAMS, suppressHarmonics: true, harmonic: GUITAR_HARMONIC_PARAMS },
  other: DEFAULT_PARAMS,
};

/** 聲音從哪來：上傳的檔案，或在「錄影片聲音轉 MIDI」錄下的影片聲音 */
export type AudioOrigin = 'file' | 'capture';

/**
 * 錄影片聲音時的門檻（蓋過來源樂器預設的這三項，其餘如泛音抑制照樂器預設）。
 *
 * 依已知樂譜合成、模擬 YouTube 翻彈影片（踏板、殘響、音量起伏、opus 壓縮）的量測選出
 * （web/scripts/note-eval/README.md）：這類聲音裡起音峰值變弱、尾音被殘響拖長，
 * 0.7 / 120 ms 會漏掉很多音，尤其是快速的十六分音符。起始 0.65、最短 60 ms 的 F1 最高的一帶，
 * 再往下（0.5）多出的音大多是錯的，F1 反而比原本低。
 */
export const CAPTURE_THRESHOLDS: Pick<NoteParams, 'onsetThreshold' | 'frameThreshold' | 'minNoteMs'> = {
  onsetThreshold: 0.65,
  frameThreshold: 0.3,
  minNoteMs: 60,
};

/** 來源樂器的後處理預設（回傳新物件，呼叫端可以放心修改）；錄影片聲音時套用 CAPTURE_THRESHOLDS */
export function paramsForSource(source: SourceInstrument, origin: AudioOrigin = 'file'): NoteParams {
  return origin === 'capture' ? { ...PRESETS[source], ...CAPTURE_THRESHOLDS } : { ...PRESETS[source] };
}

const SOURCE_KEY = 'yt2midi.transcribeSource';

/** 上次選的來源樂器；沒選過或讀不到時是鋼琴 */
export function loadSourceInstrument(): SourceInstrument {
  try {
    const v = localStorage.getItem(SOURCE_KEY);
    if (isSourceInstrument(v)) return v;
  } catch {}
  return 'piano';
}

export function saveSourceInstrument(source: SourceInstrument) {
  try {
    localStorage.setItem(SOURCE_KEY, source);
  } catch {}
}
