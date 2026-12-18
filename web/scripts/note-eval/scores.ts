// 評估用的已知樂譜：全部由程式產生（不含任何受版權保護的曲子），每首約 40–50 秒。
// 風格模仿 YouTube 上常見的鋼琴獨奏翻彈：分解和弦伴奏、旋律加八度、快速音階、厚和弦、很弱的段落。
// 只有 bwv846 這首借用巴哈 C 大調前奏曲（公有領域）的分解和弦型，和弦進行是簡化過的。

export interface ScoreNote {
  pitch: number;
  /** 秒 */
  start: number;
  /** 寫在譜上的長度（秒）；踩踏板時實際發聲會更長，見 render.ts */
  dur: number;
  /** 1–127 */
  vel: number;
}

export interface Score {
  name: string;
  notes: ScoreNote[];
  /** 踏板踩下的區間（秒）；乾聲版本忽略 */
  pedal: [number, number][];
  /** 曲長（秒），含結尾的餘音 */
  length: number;
}

/** 固定種子的亂數，每次產生的譜都一樣 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 和弦：根音（MIDI）與組成音（相對根音的半音數）
type Chord = { root: number; tones: number[] };
const MAJ = [0, 4, 7];
const MIN = [0, 3, 7];
const DOM7 = [0, 4, 7, 10];
const MAJ7 = [0, 4, 7, 11];
const MIN7 = [0, 3, 7, 10];

/** 由調性的級數產生和弦（大調） */
function prog(key: number, degrees: string[]): Chord[] {
  const table: Record<string, Chord> = {
    I: { root: 0, tones: MAJ },
    Imaj7: { root: 0, tones: MAJ7 },
    ii: { root: 2, tones: MIN },
    ii7: { root: 2, tones: MIN7 },
    iii: { root: 4, tones: MIN },
    IV: { root: 5, tones: MAJ },
    IVmaj7: { root: 5, tones: MAJ7 },
    V: { root: 7, tones: MAJ },
    V7: { root: 7, tones: DOM7 },
    vi: { root: 9, tones: MIN },
    vi7: { root: 9, tones: MIN7 },
  };
  return degrees.map((d) => ({ root: key + table[d].root, tones: table[d].tones }));
}

/** 和弦內最接近 target、且不低於 floor 的音 */
function nearestTone(c: Chord, target: number, floor = 0): number {
  let best = -1;
  for (let p = floor; p < 109; p++) {
    if (!c.tones.includes((((p - c.root) % 12) + 12) % 12)) continue;
    if (best < 0 || Math.abs(p - target) < Math.abs(best - target)) best = p;
  }
  return best;
}

/** 大調音階上，從 p 往上/下走 steps 級 */
function scaleStep(key: number, p: number, steps: number): number {
  const deg = [0, 2, 4, 5, 7, 9, 11];
  const inScale = (x: number) => deg.includes((((x - key) % 12) + 12) % 12);
  let x = p;
  const dir = Math.sign(steps);
  for (let i = 0; i < Math.abs(steps); i++) {
    x += dir;
    while (!inScale(x)) x += dir;
  }
  return x;
}

class Builder {
  notes: ScoreNote[] = [];
  pedal: [number, number][] = [];
  add(pitch: number, start: number, dur: number, vel: number) {
    if (pitch < 21 || pitch > 108) return;
    this.notes.push({ pitch, start, dur, vel: Math.max(1, Math.min(127, Math.round(vel))) });
  }
  /** 每個區間換一次踏板（放開 60 ms 再踩） */
  pedalBars(starts: number[], end: number) {
    for (let i = 0; i < starts.length; i++) {
      const a = starts[i] + (i === 0 ? 0 : 0.03);
      const b = (i + 1 < starts.length ? starts[i + 1] : end) - 0.03;
      if (b > a) this.pedal.push([a, b]);
    }
  }
  done(name: string): Score {
    this.notes.sort((x, y) => x.start - y.start || x.pitch - y.pitch);
    const last = Math.max(...this.notes.map((n) => n.start + n.dur));
    return { name, notes: this.notes, pedal: this.pedal, length: last + 2.5 };
  }
}

/** 抒情流行翻彈：左手八分音符分解和弦（根-五-八-十），右手旋律、每小節第一拍加和弦音，副歌旋律加八度 */
function popBallad(): Score {
  const r = rng(11);
  const b = new Builder();
  const bpm = 72;
  const beat = 60 / bpm;
  const key = 62; // D
  const chords = prog(key - 24, ['I', 'V', 'vi', 'IV', 'I', 'V', 'IV', 'V', 'vi', 'IV', 'I', 'V', 'vi', 'IV', 'V', 'I']);
  const barStarts: number[] = [];
  let mel = key + 12;
  chords.forEach((c, bar) => {
    const t0 = 0.3 + bar * 4 * beat;
    barStarts.push(t0);
    const chorus = bar >= 8;
    const lh = [c.root, c.root + 7, c.root + 12, c.root + 16 - (c.tones[1] === 3 ? 1 : 0), c.root + 12, c.root + 7, c.root + 12, c.root + 7];
    lh.forEach((p, i) => b.add(p, t0 + i * beat * 0.5, beat * 0.5, 52 + r() * 10));
    // 右手：每拍一個旋律音，偶爾切成兩個八分
    let t = t0;
    while (t < t0 + 4 * beat - 1e-6) {
      const half = r() < 0.35;
      const d = half ? beat / 2 : beat;
      const step = Math.round((r() - 0.5) * 4);
      mel = Math.max(key + 5, Math.min(key + 21, scaleStep(key, mel, step || 1)));
      if (t === t0) mel = nearestTone(c, mel, key + 4);
      const v = 70 + r() * 18 + (chorus ? 10 : 0);
      b.add(mel, t, d, v);
      if (chorus) b.add(mel - 12, t, d, v - 12);
      t += d;
    }
    // 第一拍加兩個和弦內音（比旋律弱）
    const top = nearestTone(c, mel - 5, key - 2);
    b.add(top, t0, 2 * beat, 55);
    b.add(nearestTone(c, top - 3, key - 7), t0, 2 * beat, 52);
  });
  const end = 0.3 + chords.length * 4 * beat;
  b.pedalBars(barStarts, end);
  return b.done('pop_ballad');
}

/** 輕快流行：左手根音八度 + 和弦切分，右手旋律帶十六分音符裝飾 */
function popUpbeat(): Score {
  const r = rng(23);
  const b = new Builder();
  const bpm = 112;
  const beat = 60 / bpm;
  const key = 64; // E
  const chords = prog(key - 24, ['vi', 'IV', 'I', 'V', 'vi', 'IV', 'I', 'V', 'ii7', 'V7', 'Imaj7', 'vi7', 'IV', 'V', 'vi', 'IV', 'I', 'V', 'IV', 'I']);
  const barStarts: number[] = [];
  let mel = key + 7;
  chords.forEach((c, bar) => {
    const t0 = 0.25 + bar * 4 * beat;
    barStarts.push(t0, t0 + 2 * beat);
    // 左手：根音八度在 1、3 拍，和弦在 2.5、4 拍（切分）
    for (const k of [0, 2]) {
      b.add(c.root, t0 + k * beat, beat * 0.9, 66);
      b.add(c.root + 12, t0 + k * beat, beat * 0.9, 58);
    }
    for (const k of [1.5, 3]) for (const tone of c.tones.slice(0, 3)) b.add(c.root + 12 + tone, t0 + k * beat, beat * 0.45, 50 + r() * 8);
    // 右手
    let t = t0;
    while (t < t0 + 4 * beat - 1e-6) {
      const u = r();
      const d = u < 0.2 ? beat / 4 : u < 0.6 ? beat / 2 : beat;
      mel = Math.max(key + 2, Math.min(key + 19, scaleStep(key, mel, Math.round((r() - 0.5) * 5) || -1)));
      if (Math.abs(t - t0) < 1e-6 || Math.abs(t - t0 - 2 * beat) < 1e-6) mel = nearestTone(c, mel, key);
      b.add(mel, t, d * 0.95, 74 + r() * 20);
      if (d >= beat / 2 && r() < 0.3) b.add(nearestTone(c, mel - 4, key - 5), t, d * 0.95, 56);
      t += d;
    }
  });
  b.pedalBars(barStarts, 0.25 + chords.length * 4 * beat);
  return b.done('pop_upbeat');
}

/** 快速段落：右手十六分音符音階與分解和弦（每個音約 125 ms），左手每拍和弦 */
function fastRuns(): Score {
  const r = rng(37);
  const b = new Builder();
  const bpm = 120;
  const beat = 60 / bpm;
  const sixteenth = beat / 4;
  const key = 60; // C
  const chords = prog(key - 24, ['I', 'IV', 'V7', 'I', 'vi', 'ii7', 'V7', 'I', 'IV', 'V', 'iii', 'vi', 'ii', 'V7', 'I', 'I']);
  const barStarts: number[] = [];
  let p = key + 12;
  chords.forEach((c, bar) => {
    const t0 = 0.3 + bar * 4 * beat;
    barStarts.push(t0);
    for (let k = 0; k < 4; k++) {
      const lhv = 56 + r() * 8;
      b.add(c.root, t0 + k * beat, beat * 0.9, lhv + 4);
      if (k % 2 === 1) for (const tone of c.tones.slice(1)) b.add(c.root + 12 + tone, t0 + k * beat, beat * 0.9, lhv);
    }
    const arp = bar % 2 === 1;
    for (let i = 0; i < 16; i++) {
      if (arp) {
        // 分解和弦上下來回
        const seq = [0, 1, 2, 3, 4, 3, 2, 1];
        const tones = [c.root + 24, ...c.tones.slice(1).map((x) => c.root + 24 + x), c.root + 36];
        p = tones[Math.min(tones.length - 1, seq[i % 8])];
      } else {
        p = scaleStep(key, p, i < 8 ? 1 : -1);
      }
      p = Math.max(key, Math.min(key + 31, p));
      b.add(p, t0 + i * sixteenth, sixteenth * 0.92, 62 + r() * 22 + (i % 4 === 0 ? 10 : 0));
    }
  });
  b.pedalBars(barStarts, 0.3 + chords.length * 4 * beat);
  return b.done('fast_runs');
}

/** 厚和弦：聖詠式四聲部 + 左手八度低音，常有真的八度重疊（泛音容易混淆） */
function denseChords(): Score {
  const r = rng(41);
  const b = new Builder();
  const bpm = 84;
  const beat = 60 / bpm;
  const key = 55; // G
  const chords = prog(key - 12, ['I', 'vi', 'IV', 'V', 'I', 'iii', 'IV', 'V7', 'vi', 'IV', 'ii', 'V', 'I', 'IV', 'V7', 'I']);
  const changes: number[] = [];
  chords.forEach((c, bar) => {
    for (const half of [0, 1]) {
      const t = 0.3 + (bar * 4 + half * 2) * beat;
      changes.push(t);
      const d = 2 * beat * 0.95;
      b.add(c.root - 12, t, d, 64);
      b.add(c.root, t, d, 60);
      let v = c.root + 12;
      const voice: number[] = [];
      for (let i = 0; i < 4; i++) {
        v = nearestTone(c, v + 3 + Math.round(r() * 2), v + 1);
        voice.push(v);
      }
      voice.forEach((p, i) => b.add(p, t + (r() < 0.2 ? 0.012 : 0), d, (i === 3 ? 82 : 60) + r() * 10));
    }
  });
  b.pedalBars(changes, 0.3 + chords.length * 4 * beat);
  return b.done('dense_chords');
}

/** 很弱的夜曲：左手跨十度的寬分解和弦、右手旋律帶三連音裝飾，力度 pp–mp */
function softNocturne(): Score {
  const r = rng(53);
  const b = new Builder();
  const bpm = 60;
  const beat = 60 / bpm;
  const key = 63; // Eb
  const chords = prog(key - 24, ['I', 'vi', 'ii7', 'V7', 'I', 'IV', 'V7', 'I', 'vi', 'ii7', 'V7', 'I']);
  const barStarts: number[] = [];
  let mel = key + 12;
  chords.forEach((c, bar) => {
    const t0 = 0.4 + bar * 4 * beat;
    barStarts.push(t0, t0 + 2 * beat);
    const lh = [c.root, c.root + 7, c.root + 12 + c.tones[1], c.root + 19, c.root + 24, c.root + 19, c.root + 12 + c.tones[1], c.root + 7];
    lh.forEach((p, i) => b.add(p, t0 + i * beat * 0.5, beat * 0.5, 30 + r() * 10));
    let t = t0;
    while (t < t0 + 4 * beat - 1e-6) {
      if (r() < 0.15) {
        // 三連音裝飾
        const d = beat / 3;
        for (let i = 0; i < 3; i++) {
          mel = scaleStep(key, mel, i === 1 ? 1 : -1);
          b.add(mel, t + i * d, d * 0.95, 40 + r() * 12);
        }
        t += beat;
        continue;
      }
      const d = r() < 0.4 ? 2 * beat : beat;
      if (t + d > t0 + 4 * beat + 1e-6) continue;
      mel = Math.max(key + 2, Math.min(key + 19, scaleStep(key, mel, Math.round((r() - 0.5) * 4) || 1)));
      if (Math.abs(t - t0) < 1e-6) mel = nearestTone(c, mel, key);
      b.add(mel, t, d * 0.97, 44 + r() * 16);
      t += d;
    }
  });
  b.pedalBars(barStarts, 0.4 + chords.length * 4 * beat);
  return b.done('soft_nocturne');
}

/**
 * 巴哈 C 大調前奏曲（BWV 846，公有領域）的音型：每小節一個五音和弦，
 * 前兩個音按住、後三個音重複兩次的十六分音符。和弦是前幾小節的簡化版。
 */
function bwv846(): Score {
  const b = new Builder();
  const bpm = 70;
  const s = 60 / bpm / 4;
  const bars: number[][] = [
    [48, 52, 55, 60, 64],
    [48, 50, 57, 62, 65],
    [47, 50, 55, 62, 65],
    [48, 52, 55, 60, 64],
    [48, 52, 57, 64, 69],
    [48, 50, 54, 57, 62],
    [47, 50, 55, 62, 67],
    [47, 48, 52, 55, 60],
    [45, 48, 52, 55, 60],
    [38, 45, 50, 54, 60],
    [43, 47, 50, 55, 59],
    [43, 46, 52, 55, 61],
    [41, 45, 50, 57, 62],
    [41, 44, 50, 53, 59],
    [40, 43, 48, 55, 60],
    [40, 41, 45, 48, 53],
  ];
  const barStarts: number[] = [];
  bars.forEach((ch, bar) => {
    const t0 = 0.3 + bar * 16 * s;
    barStarts.push(t0);
    for (const half of [0, 8]) {
      const t = t0 + half * s;
      b.add(ch[0], t, 8 * s * 0.98, 60);
      b.add(ch[1], t + s, 7 * s * 0.98, 55);
      for (const rep of [0, 3]) for (let i = 0; i < 3; i++) b.add(ch[2 + i], t + (2 + rep + i) * s, s * 0.95, 58 + (i === 2 ? 6 : 0));
    }
  });
  b.pedalBars(barStarts, 0.3 + bars.length * 16 * s);
  return b.done('bwv846_pattern');
}

export function allScores(): Score[] {
  return [popBallad(), popUpbeat(), fastRuns(), denseChords(), softNocturne(), bwv846()];
}
