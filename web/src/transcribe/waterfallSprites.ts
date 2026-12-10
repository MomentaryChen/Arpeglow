/**
 * 瀑布用的預先畫好的小圖（sprite）：每格不再 createGradient、不用 shadowBlur，改成 drawImage 貼上去。
 * 漸層的強弱只差在透明度，貼的時候用 globalAlpha 調，畫出來跟原本每格建漸層一樣。
 */
import { glowKey, glowRadius, SpriteCache } from './waterfallFx';

type Sprite = HTMLCanvasElement;

function makeCanvas(w: number, h: number): [Sprite, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w));
  cv.height = Math.max(1, Math.ceil(h));
  return [cv, cv.getContext('2d')!];
}

const RADIAL = 128;
const FADE_W = 16;
const FADE_H = 128;
const DOT = 16;

const radials = new SpriteCache<Sprite>(32);
const fades = new SpriteCache<Sprite>(32);
const dots = new SpriteCache<Sprite>(32);
const glows = new SpriteCache<GlowSprite>(128);

/** 圓形光：中心 rgba(rgb,1) 到邊緣透明。只用上半圓（光從琴鍵上緣往上散） */
function radialSprite(rgb: string): Sprite {
  return radials.get(rgb, () => {
    const [cv, g] = makeCanvas(RADIAL, RADIAL);
    const r = RADIAL / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, RADIAL, RADIAL);
    return cv;
  });
}

/** 由下往上淡掉的光：上緣透明、下緣 rgba(rgb,1) */
function fadeSprite(rgb: string): Sprite {
  return fades.get(rgb, () => {
    const [cv, g] = makeCanvas(FADE_W, FADE_H);
    const grad = g.createLinearGradient(0, 0, 0, FADE_H);
    grad.addColorStop(0, `rgba(${rgb},0)`);
    grad.addColorStop(1, `rgba(${rgb},1)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, FADE_W, FADE_H);
    return cv;
  });
}

/** 實心小圓點（火花） */
function dotSprite(rgb: string): Sprite {
  return dots.get(rgb, () => {
    const [cv, g] = makeCanvas(DOT, DOT);
    g.fillStyle = `rgb(${rgb})`;
    g.beginPath();
    g.arc(DOT / 2, DOT / 2, DOT / 2, 0, Math.PI * 2);
    g.fill();
    return cv;
  });
}

/** 琴鍵上緣的半圓光：中心 (cx, bottom)、半徑 r，強度 alpha（乘在目前的 globalAlpha 上由呼叫端決定） */
export function drawRadialUp(g: CanvasRenderingContext2D, rgb: string, cx: number, bottom: number, r: number) {
  g.drawImage(radialSprite(rgb), 0, 0, RADIAL, RADIAL / 2, cx - r, bottom - r, r * 2, r);
}

/**
 * 長方形由上（透明）往下（rgb）漸亮，漸層的範圍是 y 到 y + h。
 * shown 比 h 小時只畫上面那一段（漸層還沒走到最亮就停）
 */
export function drawFadeUp(g: CanvasRenderingContext2D, rgb: string, x: number, y: number, w: number, h: number, shown = h) {
  if (w <= 0 || h <= 0 || shown <= 0) return;
  const part = Math.min(1, shown / h);
  // 左右各留 2 px 不取，避免縮放時邊緣的透明像素滲進來
  g.drawImage(fadeSprite(rgb), 2, 0, FADE_W - 4, FADE_H * part, x, y, w, h * part);
}

/** 火花：圓心 (x, y)、半徑 r */
export function drawDot(g: CanvasRenderingContext2D, rgb: string, x: number, y: number, r: number) {
  g.drawImage(dotSprite(rgb), x - r, y - r, r * 2, r * 2);
}

interface GlowSprite {
  cv: Sprite;
  /** 光暈向外延伸幾個裝置像素 */
  ext: number;
  /** 中間那段直的高度（裝置像素） */
  mid: number;
}

/**
 * 音符外面那圈柔光：跟原本的 shadowBlur 一樣的效果，但只在第一次用到時畫一次。
 * shadowBlur 的單位是裝置像素（不吃 setTransform），所以 sprite 也用裝置像素畫。
 * 中間留一段直的，貼的時候切成上、中、下三段：上下原樣，中間拉長到音符的高度。
 */
function glowSprite(rgb: string, width: number, blur: number, dpr: number): GlowSprite {
  return glows.get(glowKey(rgb, width, blur, dpr), () => {
    const ext = Math.ceil(blur * 1.5) + 2; // 高斯 σ = blur / 2，3σ 以外幾乎看不到
    const mid = ext * 2;
    const w = Math.round(width) * dpr;
    const [cv, g] = makeCanvas(w + ext * 2, mid + ext * 2);
    // 形狀畫在畫布外面，只讓影子落進來
    const off = cv.width + 50;
    g.shadowColor = `rgba(${rgb},0.95)`;
    g.shadowBlur = blur;
    g.shadowOffsetX = off;
    g.fillStyle = '#000';
    g.beginPath();
    g.roundRect(ext - off, ext, w, mid, glowRadius(width) * dpr);
    g.fill();
    return { cv, ext, mid };
  });
}

/** 在 (x, y, w, h)（CSS px）這個音符外面畫柔光 */
export function drawGlow(g: CanvasRenderingContext2D, rgb: string, blur: number, dpr: number, x: number, y: number, w: number, h: number) {
  const s = glowSprite(rgb, w, blur, dpr);
  const sw = s.cv.width;
  const ext = s.ext / dpr;
  const half = s.mid / 2;
  const halfCss = half / dpr;
  const gx = x - ext;
  const gw = sw / dpr;
  const srcHalf = s.ext + half;
  if (h >= halfCss * 2) {
    g.drawImage(s.cv, 0, 0, sw, srcHalf, gx, y - ext, gw, ext + halfCss);
    g.drawImage(s.cv, 0, srcHalf - 1, sw, 2, gx, y + halfCss, gw, h - halfCss * 2);
    g.drawImage(s.cv, 0, srcHalf, sw, srcHalf, gx, y + h - halfCss, gw, ext + halfCss);
  } else {
    // 很短的音：上下兩半各壓扁一點
    g.drawImage(s.cv, 0, 0, sw, srcHalf, gx, y - ext, gw, ext + h / 2);
    g.drawImage(s.cv, 0, srcHalf, sw, srcHalf, gx, y + h / 2, gw, ext + h / 2);
  }
}

/** 尺寸、主題或像素倍率變了：柔光 sprite 全部作廢（其他的只跟顏色有關，留著） */
export function clearGlowSprites() {
  glows.clear();
}
