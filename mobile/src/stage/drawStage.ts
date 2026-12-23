/**
 * Draws one frame of the stage — the waterfall and the keyboard under it — into a Skia canvas.
 *
 * A port of web's Waterfall.tsx (dark theme): glowing notes coloured by hand (the same split
 * as the score and practice, midi-core's splitHands), a flash and sparks when a note reaches the keys, and in practice mode the
 * notes to play pulse, correct keys burst green, wrong keys flash red and the other hand is dimmed.
 * Differences from the web canvas: no shadowBlur (a cheap second, wider rect makes the glow), the
 * visible notes come from a binary search (noteWindow.ts), and the keyboard is drawn here too so the
 * whole stage is one picture per frame.
 */
import { BlendMode, PaintStyle, Skia, TileMode, type SkCanvas, type SkFont, type SkPaint } from '@shopify/react-native-skia';
import type { Note } from '@arpeglow/midi-core/note';
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { BLACK_HEIGHT, highPitch, inRange, isBlack, keyRect, lowPitch, type KeyRange } from '../keyboard/layout';

interface Tone {
  base: string;
  hi: string;
  rgb: string;
  spark: string;
}

const C = {
  bgTop: '#07080d',
  bgBottom: '#12162a',
  lane: 'rgba(255,255,255,0.035)',
  octave: 'rgba(255,255,255,0.09)',
  beat: 'rgba(255,255,255,0.045)',
  label: '#5b6377',
  outline: '#ffffff',
  right: { base: '#7c5cff', hi: '#cfc3ff', rgb: '140,110,255', spark: '214,203,255' },
  left: { base: '#0ea5e9', hi: '#bae6fd', rgb: '56,189,248', spark: '186,230,253' },
  on: { base: '#22c55e', hi: '#dcfce7', rgb: '74,222,128', spark: '200,255,220' },
  wrong: { base: '#ef4444', hi: '#fecaca', rgb: '248,113,113', spark: '254,202,202' },
  live: { base: '#f59e0b', hi: '#fef3c7', rgb: '251,191,36', spark: '254,240,180' },
};

const LIVE_H = 72;
const TAU = Math.PI * 2;
const MAX_PARTICLES = 260;
const JUMP_SEC = 0.25;
const GRAVITY = 170;
const FLASH_SEC = 0.38;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rgb: string;
}

interface Flash {
  cx: number;
  w: number;
  age: number;
  rgb: string;
}

/** Effects state carried from frame to frame */
export interface Fx {
  particles: Particle[];
  flashes: Flash[];
  prevPos: number;
  prevPractice: Practice | null;
  prevIdx: number;
  prevStep: number[];
  prevHit: Set<number>;
  prevWrong: Set<number>;
}

export const newFx = (): Fx => ({ particles: [], flashes: [], prevPos: 0, prevPractice: null, prevIdx: 0, prevStep: [], prevHit: new Set(), prevWrong: new Set() });

export interface StageFrame {
  width: number;
  /** height of the waterfall part; the keyboard is below it */
  fallHeight: number;
  keyboardHeight: number;
  range: KeyRange;
  /** notes overlapping the screen (from visibleNotes) */
  notes: Note[];
  /** the song's left-hand notes (NoteIndex.left) */
  left: ReadonlySet<Note>;
  position: number;
  pxPerSec: number;
  /** keys sounding in the song at `position` */
  active: Set<number>;
  /** keys held on the MIDI device or the screen */
  live: Set<number>;
  practice: Practice | null;
  waiting: boolean;
  /** seconds since the previous frame (0 on the first) */
  dt: number;
  /** ms, for the pulse */
  now: number;
  reduceMotion: boolean;
}

const paint = (color?: string): SkPaint => {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  if (color) p.setColor(Skia.Color(color));
  return p;
};

/** Paints reused across frames (creating them per frame is wasteful on the JS thread) */
export interface Paints {
  fill: SkPaint;
  shader: SkPaint;
  stroke: SkPaint;
  font: SkFont | null;
  textPaint: SkPaint;
  keyLabel: SkPaint;
}

export function makePaints(font: SkFont | null): Paints {
  const stroke = paint();
  stroke.setStyle(PaintStyle.Stroke);
  stroke.setStrokeWidth(1.5);
  return { fill: paint(), shader: paint(), stroke, font, textPaint: paint(C.label), keyLabel: paint('#6b7280') };
}

const rgba = (rgb: string, a: number) => `rgba(${rgb},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

export function drawStage(cv: SkCanvas, s: StageFrame, fx: Fx, P: Paints) {
  const W = s.width;
  const H = s.fallHeight;
  const { position, pxPerSec, range } = s;
  const still = s.reduceMotion;
  const dt = s.dt;
  const dPos = position - fx.prevPos;
  const moving = dPos > 0 && dPos < JUMP_SEC;
  const prevPos = fx.prevPos;
  fx.prevPos = position;
  const fill = P.fill;
  const sh = P.shader;

  const setFill = (color: string, alpha = 1) => {
    fill.setColor(Skia.Color(color));
    fill.setAlphaf(alpha);
    fill.setBlendMode(BlendMode.SrcOver);
  };

  const spark = (cx: number, w: number, tone: Tone, power: number) => {
    if (still || fx.particles.length >= MAX_PARTICLES) return;
    const max = 0.35 + Math.random() * 0.55;
    fx.particles.push({
      x: cx + (Math.random() - 0.5) * w,
      y: H - 2,
      vx: (Math.random() - 0.5) * 70 * power,
      vy: -(50 + Math.random() * 130) * power,
      life: max,
      max,
      size: 1 + Math.random() * 1.6,
      rgb: tone.spark,
    });
  };
  const burst = (pitch: number, tone: Tone) => {
    if (still || !inRange(pitch, range)) return;
    const r = keyRect(pitch, range, W);
    const cx = r.x + r.w / 2;
    fx.flashes.push({ cx, w: r.w, age: 0, rgb: tone.rgb });
    for (let i = 0; i < 12; i++) spark(cx, r.w, tone, 1.5);
  };

  // practice: compare with the previous frame — new hits spark green, new wrong keys flash red
  const p = s.practice;
  const step = p?.current ?? null;
  if (p) {
    if (p === fx.prevPractice) {
      if (p.idx === fx.prevIdx) {
        for (const x of p.hit) if (!fx.prevHit.has(x)) burst(x, C.on);
      } else if (p.idx === fx.prevIdx + 1) {
        for (const x of fx.prevStep) if (!fx.prevHit.has(x)) burst(x, C.on);
      }
      for (const x of p.wrong) if (!fx.prevWrong.has(x)) burst(x, C.wrong);
    }
    fx.prevIdx = p.idx;
    fx.prevStep = step?.pitches ?? [];
    fx.prevHit = new Set(p.hit);
    fx.prevWrong = new Set(p.wrong);
  }
  fx.prevPractice = p;

  // background
  sh.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: 0, y: H }, [Skia.Color(C.bgTop), Skia.Color(C.bgBottom)], null, TileMode.Clamp));
  sh.setAlphaf(1);
  sh.setBlendMode(BlendMode.SrcOver);
  cv.drawRect(Skia.XYWHRect(0, 0, W, H), sh);

  // lanes: left edge of every C and F (no black key between B|C and E|F)
  const lo = lowPitch(range);
  const hi = highPitch(range);
  for (let pitch = lo; pitch <= hi; pitch++) {
    const pc = pitch % 12;
    if (pc !== 0 && pc !== 5) continue;
    const { x } = keyRect(pitch, range, W);
    setFill(pc === 0 ? C.octave : C.lane);
    cv.drawRect(Skia.XYWHRect(Math.round(x), 0, 1, H), fill);
  }

  const tTop = position + H / pxPerSec;
  const yOf = (t: number) => H - (t - position) * pxPerSec;

  // a line every second, labelled every 5 s
  for (let sec = Math.ceil(position); sec <= tTop; sec++) {
    const y = Math.round(yOf(sec));
    setFill(C.beat);
    cv.drawRect(Skia.XYWHRect(0, y, W, 1), fill);
    if (sec % 5 === 0 && P.font) cv.drawText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, 4, y - 3, P.textPaint, P.font);
  }

  const pulse = still ? 1 : 0.5 + 0.5 * Math.sin((s.now / 1000) * TAU * 1.5);

  const impacts: { cx: number; w: number; tone: Tone; strength: number }[] = [];
  for (const pass of [false, true]) {
    for (const n of s.notes) {
      const end = n.start + n.duration;
      if (end <= position || n.start > tTop) continue;
      if (isBlack(n.pitch) !== pass || !inRange(n.pitch, range)) continue;
      const r = keyRect(n.pitch, range, W);
      const inset = r.black ? 0.5 : Math.max(1, r.w * 0.1);
      const x = r.x + inset;
      const w = r.w - inset * 2;
      const yBottom = Math.min(H, yOf(n.start));
      const yTop = yOf(end);
      const h = Math.max(3, yBottom - yTop);
      const y = yBottom - h;
      const sounding = n.start <= position && end > position;
      const hand = s.left.has(n) ? C.left : C.right;

      let tone: Tone = hand;
      let kind: 'plain' | 'lit' | 'target' = 'plain';
      let alpha = 0.6 + 0.4 * n.velocity;
      // dimming and colours follow the same hand split
      if (p && !p.plays(n)) {
        alpha = 0.26;
      } else if (p && step && n.start >= step.time - 1e-6 && n.start <= step.waitAt + 1e-6) {
        if (p.hit.has(n.pitch)) {
          tone = C.on;
          kind = 'lit';
          alpha = 1;
        } else if (sounding) {
          kind = 'target';
          alpha = 1;
        }
      } else if (sounding) {
        tone = C.on;
        kind = 'lit';
        alpha = 1;
      }

      const rad = Math.min(5, w / 2, h / 2);
      // soft outer glow
      const glow = kind === 'plain' ? 0.2 : kind === 'target' ? 0.3 + 0.35 * pulse : 0.45;
      const spread = kind === 'plain' ? 2 : kind === 'target' ? 3 + 5 * pulse : 6;
      setFill(`rgb(${tone.rgb})`, alpha * glow);
      cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - spread, y - spread, w + spread * 2, h + spread * 2), rad + spread, rad + spread), fill);
      // body
      setFill(tone.base, alpha);
      cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), rad, rad), fill);
      // highlight on the left: looks round and shiny
      if (h > 7 && w > 4) {
        setFill(tone.hi, alpha * (kind === 'plain' ? 0.38 : 0.62));
        cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x + w * 0.16, y + 2, Math.max(1.5, w * 0.26), h - 4), 2, 2), fill);
      }
      // the end that reaches the keys first is brighter
      const cap = Math.min(4, h);
      setFill(tone.hi, alpha);
      cv.drawRect(Skia.XYWHRect(x + rad / 2, y + h - cap, Math.max(0, w - rad), cap), fill);
      if (kind === 'lit') {
        const top = Math.max(y, H - 46);
        sh.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: top }, { x: 0, y: H }, [Skia.Color('rgba(255,255,255,0)'), Skia.Color('rgba(255,255,255,0.6)')], null, TileMode.Clamp));
        sh.setAlphaf(1);
        sh.setBlendMode(BlendMode.SrcOver);
        cv.drawRect(Skia.XYWHRect(x, top, w, Math.max(0, yBottom - top)), sh);
      } else if (kind === 'target') {
        P.stroke.setColor(Skia.Color(C.outline));
        P.stroke.setAlphaf(0.4 + 0.6 * pulse);
        cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(x - 1, y - 1, w + 2, h + 2), rad + 1, rad + 1), P.stroke);
      }

      if (kind !== 'plain') {
        const cx = x + w / 2;
        impacts.push({ cx, w, tone, strength: kind === 'target' ? 0.35 + 0.65 * pulse : 1 });
        if (kind === 'lit' && moving) {
          if (!p && n.start > prevPos) burst(n.pitch, C.on);
          if (Math.random() < dt * 14) spark(cx, w, tone, 1);
        }
      }
    }
  }

  // light: additive blending from here on
  sh.setBlendMode(BlendMode.Plus);
  sh.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: H - 34 }, { x: 0, y: H }, [Skia.Color(rgba(C.on.rgb, 0)), Skia.Color(rgba(C.on.rgb, 0.16))], null, TileMode.Clamp));
  cv.drawRect(Skia.XYWHRect(0, H - 34, W, 34), sh);
  setFill(rgba(C.on.rgb, 0.85));
  cv.drawRect(Skia.XYWHRect(0, H - 2, W, 2), fill);
  const radial = (cx: number, rr: number, rgb: string, a: number) => {
    sh.setShader(Skia.Shader.MakeRadialGradient({ x: cx, y: H }, rr, [Skia.Color(rgba(rgb, a)), Skia.Color(rgba(rgb, 0))], null, TileMode.Clamp));
    cv.drawRect(Skia.XYWHRect(cx - rr, H - rr, rr * 2, rr), sh);
  };
  for (const { cx, w, tone, strength } of impacts) radial(cx, Math.max(22, w * 2), tone.rgb, 0.85 * strength);

  // keys held on the piano / screen: a column of light (red when wrong in practice)
  for (const pitch of s.live) {
    if (!inRange(pitch, range)) continue;
    const r = keyRect(pitch, range, W);
    const rgb = (p?.wrong.has(pitch) ? C.wrong : C.live).rgb;
    sh.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: H - LIVE_H }, { x: 0, y: H }, [Skia.Color(rgba(rgb, 0)), Skia.Color(rgba(rgb, 0.9))], null, TileMode.Clamp));
    cv.drawRect(Skia.XYWHRect(r.x, H - LIVE_H, r.w, LIVE_H), sh);
  }

  // flashes: an expanding glow and a shaft of light
  let keep = 0;
  for (const fl of fx.flashes) {
    fl.age += dt;
    if (fl.age >= FLASH_SEC) continue;
    fx.flashes[keep++] = fl;
    const t = fl.age / FLASH_SEC;
    const a = (1 - t) * (1 - t);
    radial(fl.cx, Math.max(20, fl.w * 1.6) + 46 * t, fl.rgb, 0.9 * a);
    const shaft = 60 + 90 * t;
    sh.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: H - shaft }, { x: 0, y: H }, [Skia.Color(rgba(fl.rgb, 0)), Skia.Color(rgba(fl.rgb, 0.7 * a))], null, TileMode.Clamp));
    cv.drawRect(Skia.XYWHRect(fl.cx - fl.w * 0.3, H - shaft, fl.w * 0.6, shaft), sh);
  }
  fx.flashes.length = keep;

  // sparks
  keep = 0;
  fill.setBlendMode(BlendMode.Plus);
  for (const q of fx.particles) {
    q.life -= dt;
    if (q.life <= 0) continue;
    fx.particles[keep++] = q;
    q.vy += GRAVITY * dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    const a = q.life / q.max;
    fill.setColor(Skia.Color(`rgb(${q.rgb})`));
    fill.setAlphaf(a);
    cv.drawCircle(q.x, q.y, q.size * (0.5 + 0.5 * a), fill);
  }
  fx.particles.length = keep;
  fill.setBlendMode(BlendMode.SrcOver);
  sh.setBlendMode(BlendMode.SrcOver);

  drawKeyboard(cv, s, P);
}

/** Is anything still animating (so the stage must keep drawing while paused)? */
export const fxBusy = (fx: Fx) => fx.particles.length > 0 || fx.flashes.length > 0;

function drawKeyboard(cv: SkCanvas, s: StageFrame, P: Paints) {
  const W = s.width;
  const top = s.fallHeight;
  const KH = s.keyboardHeight;
  const { range, practice: p } = s;
  const fill = P.fill;
  // keys lit by the song take the colour of the hand playing them; right wins when both hands hold the same key
  const rightKeys = new Set<number>();
  for (const n of s.notes) if (!s.left.has(n) && n.start <= s.position && n.start + n.duration > s.position) rightKeys.add(n.pitch);
  const color = (pitch: number, black: boolean): string => {
    if (p?.wrong.has(pitch)) return C.wrong.base;
    if (s.live.has(pitch)) return p?.hit.has(pitch) ? C.on.base : C.live.base;
    if (s.active.has(pitch)) return rightKeys.has(pitch) ? C.right.base : C.left.base;
    return black ? '#1b1e2b' : '#eef0f6';
  };
  // shadow strip under the waterfall
  fill.setColor(Skia.Color('#05060a'));
  fill.setAlphaf(1);
  cv.drawRect(Skia.XYWHRect(0, top, W, KH), fill);
  const lo = lowPitch(range);
  const hi = highPitch(range);
  for (let pitch = lo; pitch <= hi; pitch++) {
    if (isBlack(pitch)) continue;
    const r = keyRect(pitch, range, W);
    fill.setColor(Skia.Color(color(pitch, false)));
    cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(r.x + 0.75, top + 1, r.w - 1.5, KH - 2), 4, 4), fill);
    if (pitch % 12 === 0 && P.font && r.w >= 16) {
      const label = `C${pitch / 12 - 1}`;
      cv.drawText(label, r.x + r.w / 2 - P.font.measureText(label).width / 2, top + KH - 8, P.keyLabel, P.font);
    }
  }
  const bh = KH * BLACK_HEIGHT;
  for (let pitch = lo; pitch <= hi; pitch++) {
    if (!isBlack(pitch) || !inRange(pitch, range)) continue;
    const r = keyRect(pitch, range, W);
    fill.setColor(Skia.Color(color(pitch, true)));
    cv.drawRRect(Skia.RRectXY(Skia.XYWHRect(r.x, top, r.w, bh), 3, 3), fill);
    fill.setColor(Skia.Color('rgba(255,255,255,0.08)'));
    cv.drawRect(Skia.XYWHRect(r.x + 2, top + bh - 6, r.w - 4, 3), fill);
  }
}
