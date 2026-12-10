/**
 * 吉他 / 烏克麗麗的音色（瀏覽器）。波形在 pluckDsp.ts 算（Karplus–Strong），這裡負責：
 * - 每個（樂器、材質、音高、力度層、取樣率）算一次放進 AudioBuffer 快取，之後只是重播；
 * - 照 AudioContext 的時鐘精準排程（when 是 ctx.currentTime 的秒數）；
 * - 同一根弦再撥會先把前一個音悶掉（一根弦同時只響一個音），總聲部數有上限；
 * - 每個聲部只有 BufferSourceLike → GainNode 兩個節點，播完（onended）就斷開，不留節點。
 *
 * 手機成本：重播 buffer 幾乎不吃 CPU；第一次用到某個音要先算（Node 量約 2–8 ms／音），
 * 所以要刷弦前可以先呼叫 warmStringVoice 把會用到的音算好。
 *
 * App 版：從 web/src/audio/stringVoice.ts 搬過來（純邏輯照抄，音訊型別改成 audio/types.ts 的結構型別）。改動時兩邊一起改。
 */
import type { ChordShape } from '@arpeglow/midi-core/chordShapes';
import type { AudioNodeLike, BufferContextLike, BufferSourceLike, GainNodeLike, PcmBufferLike } from '../audio/types';
import { GUITAR, UKULELE } from '@arpeglow/midi-core/instrument';
import {
  defaultTimbre,
  renderChuck,
  renderPluck,
  strumStrokes,
  velocityLayer,
  voiceGain,
  type StringInstrumentId,
  type StringTimbre,
  type StrumDirection,
} from './pluckDsp';

export type { StringInstrumentId, StringTimbre, StrumDirection } from './pluckDsp';

/** 同時最多幾個聲部（超過就悶掉最舊的）。吉他六弦刷四下還有餘 */
export const MAX_VOICES = 24;
/** 快取最多幾個波形；一個吉他音約 2.8 秒 × 48 kHz × 4 bytes ≈ 540 KB，上限約 26 MB */
export const MAX_CACHED_BUFFERS = 48;
/** 悶音的時間常數（秒）：約 15 ms 安靜下來，不會「喀」一聲 */
const CHOKE_TAU = 0.005;

export interface StringVoiceHandle {
  /** 開始的 ctx 時間 */
  readonly when: number;
  /** 預計結束的 ctx 時間（自然衰減完或 duration 到） */
  readonly end: number;
  /** 弦的 index；沒指定時是 null */
  readonly string: number | null;
  /** 在 at（預設現在）悶掉這個音 */
  stop(at?: number): void;
}

export interface PlayStringOptions {
  instrument: StringInstrumentId;
  /** MIDI 音高 */
  pitch: number;
  /** ctx.currentTime 的秒數；沒給或已經過去就是現在 */
  when?: number;
  /** 0–1，預設 0.8 */
  velocity?: number;
  /** 沒給時吉他是鋼弦、烏克麗麗是尼龍弦 */
  timbre?: StringTimbre;
  /** 弦的 index（instrument.ts 的順序）：同一根弦再撥會先悶掉前一個音 */
  string?: number;
  /** 只響這麼久（秒）就收掉；沒給就讓它自然衰減 */
  duration?: number;
}

export interface PlayStrumOptions {
  /** 沒給就用 shape.instrument */
  instrument?: StringInstrumentId;
  shape: Pick<ChordShape, 'frets'> & { instrument?: StringInstrumentId };
  direction?: StrumDirection;
  when?: number;
  velocity?: number;
  /** 第一根到最後一根弦的時間（毫秒）；預設吉他 30、烏克麗麗 18 */
  strumMs?: number;
  timbre?: StringTimbre;
  /** 每根弦只響這麼久（秒） */
  duration?: number;
}

interface Voice {
  src: BufferSourceLike;
  gain: GainNodeLike;
  instrument: StringInstrumentId;
  stringKey: string | null;
  when: number;
  end: number;
  /** 已經排了悶音（還在收尾，onended 才清掉） */
  choked: boolean;
  done: boolean;
}

interface CtxState {
  buffers: Map<string, PcmBufferLike>;
  voices: Set<Voice>;
  byString: Map<string, Voice>;
}

const states = new WeakMap<BufferContextLike, CtxState>();

function stateOf(ctx: BufferContextLike): CtxState {
  let s = states.get(ctx);
  if (!s) {
    s = { buffers: new Map(), voices: new Set(), byString: new Map() };
    states.set(ctx, s);
  }
  return s;
}

export function openStrings(instrument: StringInstrumentId): readonly number[] {
  return instrument === 'guitar' ? GUITAR.open : UKULELE.open;
}

const midiHz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** 快取：Map 的插入順序就是 LRU，用到就移到最後 */
function cached(ctx: BufferContextLike, key: string, make: () => Float32Array): PcmBufferLike {
  const s = stateOf(ctx);
  const hit = s.buffers.get(key);
  if (hit) {
    s.buffers.delete(key);
    s.buffers.set(key, hit);
    return hit;
  }
  const data = make();
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  s.buffers.set(key, buf);
  while (s.buffers.size > MAX_CACHED_BUFFERS) {
    const oldest = s.buffers.keys().next().value as string;
    s.buffers.delete(oldest);
  }
  return buf;
}

function pluckBuffer(ctx: BufferContextLike, instrument: StringInstrumentId, timbre: StringTimbre, pitch: number, velocity: number): PcmBufferLike {
  const layer = velocityLayer(velocity);
  return cached(ctx, `${instrument}|${timbre}|${pitch}|${layer}|${ctx.sampleRate}`, () =>
    renderPluck({ hz: midiHz(pitch), sampleRate: ctx.sampleRate, instrument, timbre, layer }),
  );
}

function chokeVoice(ctx: BufferContextLike, v: Voice, at: number) {
  if (v.done) return;
  const t = Math.max(at, ctx.currentTime);
  v.choked = true;
  try {
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, CHOKE_TAU);
    v.src.stop(t + CHOKE_TAU * 8);
  } catch {
    // 已經停了：onended 會清掉
  }
  v.end = Math.min(v.end, t + CHOKE_TAU * 8);
}

function finish(ctx: BufferContextLike, v: Voice) {
  if (v.done) return;
  v.done = true;
  v.src.onended = null;
  v.src.disconnect();
  v.gain.disconnect();
  const s = stateOf(ctx);
  s.voices.delete(v);
  if (v.stringKey && s.byString.get(v.stringKey) === v) s.byString.delete(v.stringKey);
}

function startVoice(
  ctx: BufferContextLike,
  destination: AudioNodeLike,
  buffer: PcmBufferLike,
  o: { instrument: StringInstrumentId; when?: number; gain: number; string?: number; duration?: number },
): StringVoiceHandle {
  const s = stateOf(ctx);
  const when = Math.max(o.when ?? 0, ctx.currentTime);
  const stringKey = o.string != null ? `${o.instrument}:${o.string}` : null;
  // 一根弦一個音：同一根弦的前一個音在新音開始時悶掉
  if (stringKey) {
    const prev = s.byString.get(stringKey);
    if (prev) chokeVoice(ctx, prev, when);
  }
  // 總數上限：悶掉最舊的（Set 依加入順序）。悶掉的聲部收尾約 40 ms，不算在上限內
  let sounding = 0;
  for (const v of s.voices) if (!v.choked) sounding++;
  for (const v of s.voices) {
    if (sounding < MAX_VOICES) break;
    if (v.choked) continue;
    chokeVoice(ctx, v, when);
    sounding--;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const gain = ctx.createGain();
  // 先設好預設值：之後若在開始前就被悶掉（cancelScheduledValues 清掉排程），也不會跳回 1
  gain.gain.value = o.gain;
  gain.gain.setValueAtTime(o.gain, when);
  src.connect(gain);
  gain.connect(destination);
  let end = when + buffer.duration;
  if (o.duration != null && o.duration > 0 && when + o.duration + 0.05 < end) {
    gain.gain.setValueAtTime(o.gain, when + o.duration);
    gain.gain.linearRampToValueAtTime(0, when + o.duration + 0.05);
    end = when + o.duration + 0.05;
  }
  const v: Voice = { src, gain, instrument: o.instrument, stringKey, when, end, choked: false, done: false };
  src.onended = () => finish(ctx, v);
  src.start(when);
  if (end < when + buffer.duration) src.stop(end);
  s.voices.add(v);
  if (stringKey) s.byString.set(stringKey, v);
  return {
    when,
    get end() {
      return v.end;
    },
    string: o.string ?? null,
    stop: (at?: number) => chokeVoice(ctx, v, at ?? ctx.currentTime),
  };
}

/** 撥一根弦 */
export function playString(ctx: BufferContextLike, destination: AudioNodeLike, o: PlayStringOptions): StringVoiceHandle {
  const velocity = clamp01(o.velocity ?? 0.8);
  const timbre = o.timbre ?? defaultTimbre(o.instrument);
  const buffer = pluckBuffer(ctx, o.instrument, timbre, o.pitch, velocity);
  return startVoice(ctx, destination, buffer, {
    instrument: o.instrument,
    when: o.when,
    gain: voiceGain(velocity),
    string: o.string,
    duration: o.duration,
  });
}

/**
 * 刷一個和弦：下刷從 index 0（吉他 6 弦、烏克麗麗 4 弦）往 1 弦，上刷由 1 弦往回；
 * 'x' 的弦跳過。回傳每根弦的聲部（照刷到的順序）。
 */
export function playStrum(ctx: BufferContextLike, destination: AudioNodeLike, o: PlayStrumOptions): StringVoiceHandle[] {
  const instrument = o.instrument ?? o.shape.instrument ?? 'guitar';
  const timbre = o.timbre ?? defaultTimbre(instrument);
  const strumMs = o.strumMs ?? (instrument === 'guitar' ? 30 : 18);
  const when = Math.max(o.when ?? 0, ctx.currentTime);
  const strokes = strumStrokes(openStrings(instrument), o.shape.frets, o.direction ?? 'down', strumMs, o.velocity ?? 0.8);
  // 這次不彈（x）的弦：上一個和弦留下的音在刷弦開始時悶掉，像左手把它按住
  const s = stateOf(ctx);
  o.shape.frets.forEach((f, i) => {
    if (f !== 'x') return;
    const prev = s.byString.get(`${instrument}:${i}`);
    if (prev) chokeVoice(ctx, prev, when);
  });
  return strokes.map((st) =>
    startVoice(ctx, destination, pluckBuffer(ctx, instrument, timbre, st.pitch, st.velocity), {
      instrument,
      when: when + st.offset,
      gain: voiceGain(st.velocity),
      string: st.string,
      duration: o.duration,
    }),
  );
}

/** 悶音刷（chuck）：把這個樂器還在響的弦悶掉，再加一聲短短的「嚓」 */
export function playChuck(
  ctx: BufferContextLike,
  destination: AudioNodeLike,
  o: { instrument: StringInstrumentId; when?: number; velocity?: number },
): StringVoiceHandle {
  const when = Math.max(o.when ?? 0, ctx.currentTime);
  for (const v of stateOf(ctx).voices) if (v.instrument === o.instrument) chokeVoice(ctx, v, when);
  const buffer = cached(ctx, `${o.instrument}|chuck|${ctx.sampleRate}`, () =>
    renderChuck({ sampleRate: ctx.sampleRate, instrument: o.instrument, openHz: openStrings(o.instrument).map(midiHz) }),
  );
  return startVoice(ctx, destination, buffer, { instrument: o.instrument, when, gain: 0.5 * clamp01(o.velocity ?? 0.8) });
}

/** 先把會用到的音算好放進快取（例如歌曲開始前，把整首的和弦按法算一次），之後刷弦不用等 */
export function warmStringVoice(
  ctx: BufferContextLike,
  instrument: StringInstrumentId,
  pitches: Iterable<number>,
  o: { timbre?: StringTimbre; velocities?: readonly number[] } = {},
) {
  const timbre = o.timbre ?? defaultTimbre(instrument);
  for (const p of new Set(pitches)) for (const vel of o.velocities ?? [0.8]) pluckBuffer(ctx, instrument, timbre, p, vel);
}

/** 悶掉所有聲部（離開頁面、停止播放時） */
export function stopAllStringVoices(ctx: BufferContextLike, at?: number) {
  for (const v of stateOf(ctx).voices) chokeVoice(ctx, v, at ?? ctx.currentTime);
}

/** 目前還沒結束的聲部數（含正在悶掉收尾的；測試、除錯用） */
export function activeStringVoices(ctx: BufferContextLike): number {
  return stateOf(ctx).voices.size;
}

/** 正在響、沒被悶掉的聲部數 */
export function soundingStringVoices(ctx: BufferContextLike): number {
  let n = 0;
  for (const v of stateOf(ctx).voices) if (!v.choked) n++;
  return n;
}

/** 快取裡的波形數（測試、除錯用） */
export function cachedStringBuffers(ctx: BufferContextLike): number {
  return stateOf(ctx).buffers.size;
}

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}
