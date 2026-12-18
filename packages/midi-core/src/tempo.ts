/**
 * 從音符起始時間估計速度（單一固定 BPM）與拍點相位。轉譜結果沒有拍子資訊，
 * 偵測到可信的速度就拿來當樂譜顯示與 MIDI 匯出的預設；不可信就回傳 reliable: false，呼叫端退回 120。
 *
 * 做法：
 * 1. 起始時間相近（30 ms 內）的音合成一個起音事件，權重 = 力度總和（和弦比單音重）。
 * 2. 把事件畫成 100 Hz 的起音強度曲線（高斯平滑），算自相關；每個候選速度的分數 =
 *    該速度一拍長度的自相關 × 以 110 BPM 為中心的對數常態先驗（減少倍速/半速的誤判）。
 * 3. 在最佳候選 ±3% 內細調：讓事件在「拍」與「半拍」兩層的圓周統計量最集中。
 *    相位（estimatePhase）：拍層的平均決定哪一拍是拍點，再對到十六分音符格線（alignToSixteenths）；樂譜的第一拍也用這個。
 * 4. 可信度：每 10 秒一個視窗、各自對齊相位後，落在十六分音符格線容許範圍內（±15% 格寬）的事件權重比例，
 *    扣掉隨機分布時的期望值（30%）後正規化。無節拍的音樂或明顯的 rubato 對不上格線，可信度就低；
 *    慢慢漂移的速度在每個視窗內仍對得上，可信度不受影響（另外回報整首同一條格線的 globalConfidence）。
 *
 * 限制：整首只估一個速度，不處理漸快漸慢與變換拍號；倍速/半速仍可能誤判（結果摺進 60–180 BPM）；
 * 不猜強拍與拍號（一律 4/4）。
 */

export interface TempoEstimate {
  /** 每分鐘四分音符數，60–180 */
  bpm: number;
  /** 某一拍的時間（秒），0 ≤ phase < 60 / bpm */
  phase: number;
  /** 0–1：各 10 秒視窗內，起音落在十六分音符格線上的程度（扣掉隨機期望值） */
  confidence: number;
  /**
   * 0–1：整首用同一條格線（bpm，相位對齊全部的起音事件）時的吻合度。速度有漂移時會比 confidence 低很多，
   * 代表量化匯出（整首同一條格線）越到後面越對不準。格線的相位和 phase 只差合併事件造成的幾 ms（事件取最早的那個音），
   * 用 phase 量的話，抖動大、速度快的曲子會被誤當成速度漂移
   */
  globalConfidence: number;
  /** confidence ≥ TEMPO_MIN_CONFIDENCE 且事件數夠多 */
  reliable: boolean;
  /** 參與估計的起音事件數 */
  events: number;
}

/** 低於這個可信度就不採用偵測值（由合成樂譜的量測決定，見 README） */
export const TEMPO_MIN_CONFIDENCE = 0.6;
/** 太少起音事件或太短的片段，不估速度 */
const MIN_EVENTS = 12;
const MIN_SPAN_SEC = 6;
const CLUSTER_SEC = 0.03;
const BIN = 0.01;
const SEARCH_MIN = 30;
const SEARCH_MAX = 240;
const FOLD_MIN = 60;
const FOLD_MAX = 180;
const PRIOR_CENTER = 110;
const PRIOR_OCTAVES = 0.8;
/** 可信度用的格線容許範圍（佔十六分音符格寬的比例，單邊） */
const GRID_TOL = 0.15;
/** 局部可信度的視窗長度與間隔 */
const LOCAL_WINDOW_SEC = 10;
const LOCAL_HOP_SEC = 5;

interface OnsetEvent {
  t: number;
  w: number;
}

export function onsetEvents(notes: { start: number; velocity: number }[]): OnsetEvent[] {
  const sorted = notes.map((n) => ({ t: n.start, w: n.velocity })).sort((a, b) => a.t - b.t);
  const out: OnsetEvent[] = [];
  let head = -Infinity;
  for (const n of sorted) {
    const last = out[out.length - 1];
    if (last && n.t - head <= CLUSTER_SEC) {
      last.w += n.w;
    } else {
      head = n.t;
      out.push({ t: n.t, w: n.w });
    }
  }
  return out;
}

/** 事件在週期 period 上的圓周統計：回傳 (resultant 長度 / 總權重, 角度) */
function circular(events: OnsetEvent[], period: number): { r: number; angle: number } {
  let c = 0;
  let s = 0;
  let total = 0;
  const k = (2 * Math.PI) / period;
  for (const e of events) {
    c += e.w * Math.cos(k * e.t);
    s += e.w * Math.sin(k * e.t);
    total += e.w;
  }
  return { r: total > 0 ? Math.hypot(c, s) / total : 0, angle: Math.atan2(s, c) };
}

/** 落在十六分音符格線 ±GRID_TOL 內的事件權重比例 */
export function gridFit(events: OnsetEvent[], bpm: number, phase: number): number {
  const sixteenth = 60 / bpm / 4;
  let hit = 0;
  let total = 0;
  for (const e of events) {
    const x = (e.t - phase) / sixteenth;
    if (Math.abs(x - Math.round(x)) <= GRID_TOL) hit += e.w;
    total += e.w;
  }
  return total > 0 ? hit / total : 0;
}

/** 十六分音符層的同步程度低於這個值就不把相位對到十六分音符格線（alignToSixteenths），例如三連音為主的曲子 */
const MIN_SIXTEENTH_SYNC = 0.3;

/** 每個音各自的起音時間與權重（alignToSixteenths 用，不合併成事件） */
function noteOnsets(notes: { start: number; velocity: number }[]): OnsetEvent[] {
  return notes.map((n) => ({ t: n.start, w: 0.3 + n.velocity }));
}

/** 把 origin 挪到週期 period、相位 phase（弧度）的格線上最近的那一條（挪動不超過半個週期） */
function snapTo(origin: number, period: number, angle: number): number {
  const phase = (angle / (2 * Math.PI)) * period;
  let shift = (phase - origin) % period;
  if (shift >= period / 2) shift -= period;
  else if (shift < -period / 2) shift += period;
  return origin + shift;
}

/**
 * 把拍點的位置微調到十六分音符格線的正中間。樂譜（web analysis.ts placeBars 的第一拍）和 MIDI 匯出的格線
 * （estimatePhase、detectTempo 的 phase）都用這一個，兩邊的格線才會一樣。
 * 拍層的相位是起音點在一拍裡的加權平均，不一定在格線上：例如附點八分 + 十六分（每拍第 1、4 個十六分音符）
 * 平均起來剛好落在兩條格線中間，所有的音都卡在四捨五入的邊界，同一個和弦被拆成兩格、左右手對不齊。
 * 1. 拍層的集中度太低（平穩的八分音符，正拍只比反拍稍重）時，拍層的平均會被零星的十六分音符拉偏超過半個
 *    十六分音符，直接對十六分音符格線會對到隔壁那一條。這時先對到八分音符格線，挪動不超過一個十六分音符。
 * 2. 再對到十六分音符格線，挪動不超過半個十六分音符。十六分音符層不集中（例如三連音為主）時不動。
 * 兩步加起來也不到半拍，哪一拍是拍點（樂譜上哪一拍是第一拍）不變。
 * 用每個音各自的起音時間，不用合併後的起音事件：合併後取的是最早的那個音，和弦越大越偏早。
 */
export function alignToSixteenths(notes: { start: number; velocity: number }[], origin: number, beat: number): number {
  return alignEvents(noteOnsets(notes), origin, beat);
}

function alignEvents(events: OnsetEvent[], origin: number, beat: number): number {
  const beatLevel = circular(events, beat);
  const half = circular(events, beat / 2);
  if (beatLevel.r < 0.5 * half.r) origin = snapTo(origin, beat / 2, half.angle);
  const sixteenth = circular(events, beat / 4);
  return sixteenth.r < MIN_SIXTEENTH_SYNC ? origin : snapTo(origin, beat / 4, sixteenth.angle);
}

/** 事件的拍層加權平均對到十六分音符格線後的相位（秒，0 ≤ phase < 一拍）。可信度用：格線對齊它要量的那些事件 */
function phaseOf(events: OnsetEvent[], bpm: number): number {
  const beat = 60 / bpm;
  const centroid = (circular(events, beat).angle / (2 * Math.PI)) * beat;
  let phase = alignEvents(events, centroid, beat) % beat;
  if (phase < 0) phase += beat;
  return phase;
}

/**
 * 拍層的加權平均（秒，0 ≤ phase < 一拍），決定哪一拍是拍點：同時（40 ms 內）開始的音合成一個起音點，
 * 權重 = 0.3 + 力度，同時按的其他音再加一半。web analysis.ts 的 placeBars 以前自己算這個，現在用 estimatePhase，
 * 兩邊從同一個平均出發，對到同一條格線
 */
function beatCentroid(notes: { start: number; velocity: number }[], beat: number): number {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const onsets: OnsetEvent[] = [];
  for (const n of sorted) {
    const last = onsets[onsets.length - 1];
    const w = 0.3 + n.velocity;
    if (last && n.start - last.t < 0.04) last.w += w * 0.5;
    else onsets.push({ t: n.start, w });
  }
  return (circular(onsets, beat).angle / (2 * Math.PI)) * beat;
}

/**
 * 給定速度時，拍點的相位（秒，0 ≤ phase < 一拍）：拍層的加權平均，再對到十六分音符格線（alignToSixteenths）。
 * 量化的 MIDI 匯出、detectTempo 的 phase 和樂譜的第一拍（placeBars）都用這個，三邊的格線一樣。
 * 以前直接用平均（拍層太弱時改用半拍層的平均），起音點在一拍裡分布不均時會落在兩條十六分音符格線中間，
 * 量化匯出的每個音都卡在四捨五入的邊界，格線吻合度（可信度）也變成 0。
 */
export function estimatePhase(notes: { start: number; velocity: number }[], bpm: number): number {
  if (notes.length === 0 || !(bpm > 0)) return 0;
  const beat = 60 / bpm;
  let phase = alignToSixteenths(notes, beatCentroid(notes, beat), beat) % beat;
  if (phase < 0) phase += beat;
  return phase;
}

export function detectTempo(notes: { start: number; velocity: number }[]): TempoEstimate | null {
  const events = onsetEvents(notes);
  if (events.length < 2) return null;
  const t0 = events[0].t;
  const span = events[events.length - 1].t - t0;
  if (events.length < MIN_EVENTS || span < MIN_SPAN_SEC) return null;

  // 起音強度曲線（100 Hz，高斯 σ = 15 ms）
  const n = Math.ceil(span / BIN) + 8;
  const env = new Float64Array(n);
  for (const e of events) {
    const c = (e.t - t0) / BIN + 4;
    const i0 = Math.round(c);
    for (let i = i0 - 4; i <= i0 + 4; i++) {
      if (i >= 0 && i < n) env[i] += e.w * Math.exp(-0.5 * ((i - c) / 1.5) ** 2);
    }
  }
  const maxLag = Math.min(n - 1, Math.ceil(60 / SEARCH_MIN / BIN) + 2);
  const ac = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += env[i] * env[i + lag];
    ac[lag] = s / (n - lag); // 去掉長 lag 重疊變少造成的偏差
  }
  if (!(ac[0] > 0)) return null;
  const acAt = (lag: number) => {
    const i = Math.floor(lag);
    if (i + 1 > maxLag) return 0;
    return (ac[i] + (lag - i) * (ac[i + 1] - ac[i])) / ac[0];
  };

  // 粗估：自相關 × 先驗
  let best = 0;
  let bestScore = -Infinity;
  for (let bpm = SEARCH_MIN; bpm <= SEARCH_MAX; bpm += 0.5) {
    const lag = 60 / bpm / BIN;
    if (lag > maxLag - 1) continue;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / PRIOR_CENTER) / PRIOR_OCTAVES) ** 2);
    const score = acAt(lag) * prior;
    if (score > bestScore) {
      bestScore = score;
      best = bpm;
    }
  }
  if (best === 0) return null;

  // 細調：拍與半拍兩層的圓周集中度
  let fine = best;
  let fineScore = -Infinity;
  for (let bpm = best * 0.97; bpm <= best * 1.03; bpm += 0.02) {
    const beat = 60 / bpm;
    const score = circular(events, beat).r + circular(events, beat / 2).r;
    if (score > fineScore) {
      fineScore = score;
      fine = bpm;
    }
  }
  while (fine < FOLD_MIN) fine *= 2;
  while (fine >= FOLD_MAX) fine /= 2;

  const phase = estimatePhase(notes, fine);
  const random = 2 * GRID_TOL;
  const norm = (fit: number) => Math.max(0, Math.min(1, (fit - random) / (1 - random)));
  // 可信度看局部：每個 10 秒視窗各自對齊相位再算格線吻合度，加權平均。
  // 真人演奏的速度會慢慢漂移，整首用同一條格線時，1% 的漂移在 90 秒後就差了快一拍，
  // 但每一段裡仍有穩定的拍子，這時平均速度仍適合拿來當樂譜的預設
  let fitSum = 0;
  let wSum = 0;
  for (let w0 = t0; w0 < t0 + span; w0 += LOCAL_HOP_SEC) {
    const win = events.filter((e) => e.t >= w0 && e.t < w0 + LOCAL_WINDOW_SEC);
    if (win.length < 4) continue;
    const w = win.reduce((a, e) => a + e.w, 0);
    fitSum += w * gridFit(win, fine, phaseOf(win, fine));
    wSum += w;
    if (w0 + LOCAL_WINDOW_SEC >= t0 + span) break;
  }
  const confidence = wSum > 0 ? norm(fitSum / wSum) : 0;
  // 吻合度量的是合併後的起音事件，格線也用事件對齊（和局部的一樣）。事件取的是最早的那個音，比 phase（每個音各自對齊）
  // 早幾 ms；用 phase 量的話，抖動大、速度快的曲子格線容許範圍窄，會差到被當成速度漂移
  const globalConfidence = norm(gridFit(events, fine, phaseOf(events, fine)));
  return {
    bpm: fine,
    phase,
    confidence,
    globalConfidence,
    reliable: confidence >= TEMPO_MIN_CONFIDENCE,
    events: events.length,
  };
}
