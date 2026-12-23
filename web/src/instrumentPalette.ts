/**
 * 練習舞台（TAB 跑道、光軌、指板、和弦圖）的樂器色：吉他鞍褐、烏克麗麗木槿紅紫，鋼琴不在這裡。
 * 基本色跟 scoreTokens.css 的 --sc-inst 是同一組（instrumentPalette.test.ts 會比對），改一邊就要改另一邊。
 *
 * 舞台的樂器可能跟網站目前的樂器不同（/midi 上方寫鋼琴，跑道卻是吉他），所以舞台元件照自己的 instrument
 * 取色，不看頁面的 --accent。canvas 吃不到 CSS 變數，所以這裡是唯一的來源：
 * canvas 直接讀 stagePalette()，DOM 用 stageVars() 在元件根節點蓋掉 --accent 這幾個變數。
 *
 * 規則（設計已定案）：圓球、手指小圓、寫了手指號碼的彩色點的顏色只代表手指（青、藍、紫、粉），
 * 判定字（準、早、晚、漏掉、錯音）也不上樂器色。樂器色只用在判定線的光、判定區、目標圈、光軌的弧與空位、
 * 和弦名稱、資訊列、把位、記號品數字這些「不是手指」的東西。
 * 指板的「現在要彈」「下一個」和和弦圖的圓點、封閉橫條裡也寫了手指號碼，但不是每根手指一個顏色，
 * 所以一律用中性色（NEUTRAL_DOT，兩個樂器一樣）：木槿色的點寫著 3、4 會被看成無名指紫、小指粉。
 *
 * 純邏輯，不碰 DOM／React（node --test 直接測）。
 */
import type { Theme } from './theme';

export type StageInstrument = 'guitar' | 'ukulele';

/** 定案的基本色（不要改）：accent 填色、text 文字、soft 淡底 */
interface BaseTint {
  accent: string;
  text: string;
  soft: string;
  /** 寫在 accent 填色上面的字 */
  onAccent: string;
}

const BASE: Record<StageInstrument, Record<Theme, BaseTint>> = {
  guitar: {
    dark: { accent: '#e9a95c', text: '#e9a95c', soft: 'rgba(233,169,92,0.16)', onAccent: '#10182b' },
    light: { accent: '#8a4b12', text: '#8a4b12', soft: 'rgba(138,75,18,0.12)', onAccent: '#ffffff' },
  },
  ukulele: {
    dark: { accent: '#f2a0d2', text: '#f2a0d2', soft: 'rgba(242,160,210,0.16)', onAccent: '#10182b' },
    light: { accent: '#9c2a78', text: '#9c2a78', soft: 'rgba(156,42,120,0.10)', onAccent: '#ffffff' },
  },
};

export interface StagePalette extends BaseTint {
  /** accent 的 r,g,b（給 canvas 組 rgba） */
  rgb: string;
  /** 判定線本身：接近中性（深色：白混 25% accent；淺色：文字色混一半深墨色），細線不跟手指色的圓球搶 */
  hitLine: string;
  /** 判定線兩邊光暈的 r,g,b（= accent） */
  hitGlow: string;
  /** 判定區那一欄的淡底：accent 7%（淺色 6%） */
  hitCol: string;
  /** 目標圈平常的樣子：accent 38%（淺色 45%） */
  targetRing: string;
  /**
   * 目標圈亮起來、彈中爆開的圈的 r,g,b：這個圈會套在手指色的圓球外面，所以要跟圓球分得開。
   * 深色：accent 混一半白（比圓球亮）；淺色：文字色混一半深墨色（比圓球暗，烏克麗麗才不會跟無名指紫、小指粉黏在一起）
   */
  targetHot: string;
  /** 光軌正在彈的那段亮起來的弧：accent 90% */
  trailArc: string;
  /** 那段弧的光：accent 70%（淺色 45%） */
  trailGlow: string;
  /** 光軌正在彈的段裡還沒彈的空位：accent 45%（淺色 55%） */
  trailSlot: string;
}

export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

/** a 往 b 混 t（0＝a、1＝b），回傳 r,g,b */
function mix(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',');
}

/** 淺色主題的文字墨色（跟跑道的字同一個） */
const INK = '#14203a';

function derive(base: BaseTint, theme: Theme): StagePalette {
  const rgb = hexRgb(base.accent).join(',');
  const dark = theme === 'dark';
  return {
    ...base,
    rgb,
    hitLine: dark ? `rgba(${mix('#ffffff', base.accent, 0.25)},0.8)` : `rgba(${mix(base.text, INK, 0.5)},0.75)`,
    hitGlow: rgb,
    hitCol: `rgba(${rgb},${dark ? 0.07 : 0.06})`,
    targetRing: `rgba(${rgb},${dark ? 0.38 : 0.45})`,
    targetHot: dark ? mix(base.accent, '#ffffff', 0.5) : mix(base.text, INK, 0.5),
    trailArc: `rgba(${rgb},0.9)`,
    trailGlow: `rgba(${rgb},${dark ? 0.7 : 0.45})`,
    trailSlot: `rgba(${rgb},${dark ? 0.45 : 0.55})`,
  };
}

/** 寫了手指號碼、但不分手指的點（指板「現在要彈」、和弦圖圓點與封閉橫條）：深色近白底深字、淺色墨色底白字 */
export interface NeutralDot {
  /** 點的填色；「下一個」的虛線圈和裡面的數字也用這個（沒有填色，直接寫在格子上） */
  fill: string;
  /** 寫在填色上面的手指號碼 */
  text: string;
}

const NEUTRAL_DOT: Record<Theme, NeutralDot> = {
  dark: { fill: '#eef0f6', text: '#11131a' },
  light: { fill: '#23262f', text: '#ffffff' },
};

/** 某個主題的中性點色（吉他、烏克麗麗一樣） */
export function neutralDot(theme: Theme): NeutralDot {
  return NEUTRAL_DOT[theme];
}

/** 給 DOM 用：只有中性點色的變數（和弦圖沒指定樂器時也要有，不能退回頁面的 --accent） */
export function dotVars(theme: Theme): Record<string, string> {
  const d = neutralDot(theme);
  return { '--stage-dot': d.fill, '--on-stage-dot': d.text };
}

const CACHE = new Map<string, StagePalette>();

/** 某個樂器、某個主題的舞台色 */
export function stagePalette(instrument: StageInstrument, theme: Theme): StagePalette {
  const key = `${instrument}:${theme}`;
  let p = CACHE.get(key);
  if (!p) {
    p = derive(BASE[instrument][theme], theme);
    CACHE.set(key, p);
  }
  return p;
}

/**
 * 給 DOM 用：放在舞台元件根節點的 style，蓋掉頁面的 --accent 系列，
 * 裡面的按鈕、記號（var(--accent)…）就跟著這個樂器，不跟著網站目前的樂器。
 */
export function stageVars(instrument: StageInstrument, theme: Theme): Record<string, string> {
  const p = stagePalette(instrument, theme);
  return {
    '--accent': p.accent,
    '--accent-hover': p.text,
    '--accent-text': p.text,
    '--accent-soft': p.soft,
    '--on-accent': p.onAccent,
    ...dotVars(theme),
  };
}

/** WCAG 相對亮度 */
export function luminance(hex: string): number {
  const [r, g, b] = hexRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 對比 */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
