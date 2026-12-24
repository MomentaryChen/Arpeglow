/**
 * 「今天練什麼」連到練習頁時，網址說要從哪裡練起：
 * - /midi、/tab：?section=<第幾段，從 1 開始>，可以加 &part=<手或練法>&mode=<wait|rhythm>
 * - /chords/play：?change=<第幾個和弦，從 1 開始>：循環換到那個和弦的那幾小節
 * 只設好循環，不會自己開始播放，也不會開麥克風。
 */

export const PARTS = ['both', 'right', 'left', 'melody', 'chords', 'original'] as const;
export type SpotPart = (typeof PARTS)[number];

export interface PracticeSpot {
  /** 從 0 開始 */
  section: number;
  part?: SpotPart;
  mode?: 'wait' | 'rhythm';
}

/** 網址參數的名字：換了曲子要一起拿掉 */
export const SPOT_PARAMS = ['section', 'part', 'mode'];

const index = (v: string | null) => (v && /^[1-9]\d{0,3}$/.test(v) ? Number(v) - 1 : null);

export function spotFromSearch(search: string): PracticeSpot | null {
  const q = new URLSearchParams(search);
  const section = index(q.get('section'));
  if (section === null) return null;
  const part = PARTS.find((p) => p === q.get('part'));
  const mode = q.get('mode');
  return { section, ...(part ? { part } : {}), ...(mode === 'wait' || mode === 'rhythm' ? { mode } : {}) };
}

export function spotSearch(s: PracticeSpot): string {
  return new URLSearchParams({ section: String(s.section + 1), ...(s.part ? { part: s.part } : {}), ...(s.mode ? { mode: s.mode } : {}) }).toString();
}

/** 第幾個和弦事件（從 0 開始）；沒有或看不懂是 null */
export const changeFromSearch = (search: string) => index(new URLSearchParams(search).get('change'));
