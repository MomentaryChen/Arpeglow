/**
 * 樂器設定檔（instrument profile）：使用者「彈什麼」決定整個網站的練習方式。
 * - notes：跟著音符彈（鋼琴；之後的小提琴、長笛等旋律樂器也用 MIDI）
 * - chords：看和弦譜、按和弦圖、跟著刷（吉他、烏克麗麗，不用 MIDI）
 * - rhythm：跟著節奏打（之後的鼓）
 * 新增一種樂器只要在 INSTRUMENT_PROFILES 加一筆。純資料與純函式，不碰 DOM。
 */
import { GUITAR_OPEN, UKULELE_OPEN } from './openStrings';

export type PracticeMode = 'notes' | 'chords' | 'rhythm';

export type InstrumentFamily = 'keyboard' | 'fretted' | 'melodic' | 'percussion';

export interface InstrumentProfile {
  id: string;
  /** 介面上顯示的名稱 */
  label: string;
  /** 選單與小地方用的圖示（emoji） */
  icon: string;
  family: InstrumentFamily;
  mode: PracticeMode;
  /** 找 MIDI、音檔轉 MIDI、MIDI 跟彈這些功能對這個樂器有沒有意義 */
  usesMidi: boolean;
  /** 弦樂器的空弦 MIDI 音高，依和弦圖由左到右的弦序（吉他 6 弦 E2 起；烏克麗麗是高音 G、C、E、A） */
  tuning?: readonly number[];
}

/** 樂器家族：選單依這個順序分組；沒有樂器的家族不顯示 */
export const INSTRUMENT_FAMILIES: readonly { id: InstrumentFamily; label: string }[] = [
  { id: 'keyboard', label: '鍵盤' },
  { id: 'fretted', label: '撥弦' },
  { id: 'melodic', label: '旋律樂器' },
  { id: 'percussion', label: '打擊' },
];

export const INSTRUMENT_PROFILES = [
  { id: 'piano', label: '鋼琴', icon: '🎹', family: 'keyboard', mode: 'notes', usesMidi: true },
  { id: 'guitar', label: '吉他', icon: '🎸', family: 'fretted', mode: 'chords', usesMidi: false, tuning: GUITAR_OPEN },
  {
    id: 'ukulele',
    label: '烏克麗麗',
    // emoji 沒有烏克麗麗；網頁畫自己的圖示（web/src/components/InstrumentIcon.tsx），這裡是只能顯示文字時的備用
    icon: '🪕',
    family: 'fretted',
    mode: 'chords',
    usesMidi: false,
    tuning: UKULELE_OPEN,
  },
] as const satisfies readonly InstrumentProfile[];

export type ProfileId = (typeof INSTRUMENT_PROFILES)[number]['id'];

/** 從沒選過的人一律是鋼琴（網站原本的樣子） */
export const DEFAULT_PROFILE_ID: ProfileId = 'piano';

export function isProfileId(v: unknown): v is ProfileId {
  return typeof v === 'string' && INSTRUMENT_PROFILES.some((p) => p.id === v);
}

export function getProfile(id: ProfileId): InstrumentProfile;
export function getProfile(id: string): InstrumentProfile | undefined;
export function getProfile(id: string): InstrumentProfile | undefined {
  return INSTRUMENT_PROFILES.find((p) => p.id === id);
}

/** 選單用：依家族分組，保留 INSTRUMENT_PROFILES 裡的順序，空的家族略過 */
export function profilesByFamily(
  profiles: readonly InstrumentProfile[] = INSTRUMENT_PROFILES,
): { family: InstrumentFamily; label: string; profiles: InstrumentProfile[] }[] {
  return INSTRUMENT_FAMILIES.map((f) => ({
    family: f.id,
    label: f.label,
    profiles: profiles.filter((p) => p.family === f.id),
  })).filter((g) => g.profiles.length > 0);
}
