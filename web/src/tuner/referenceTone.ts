/**
 * 調音器的參考音：點一根弦，用那個樂器的音色（吉他 / 烏克麗麗合成撥弦）播出目標音高；
 * 半音階模式沒有樂器，用簡單的三角波。
 *
 * 播放期間麥克風分析暫停（pauseListening），否則喇叭的聲音會被當成你撥的弦。
 * 暫停時間 = 排程的提前量 + 音的長度 + 輸出延遲（藍牙耳機可能到 0.2 秒以上）+ 房間殘響的餘量。
 */
import { playString, type StringInstrumentId, type StringVoiceHandle } from '@arpeglow/midi-core/stringVoice';
import { getAudioContext } from '../transcribe/audio';
import { pauseListening } from './tunerMic';

export type ReferenceVoice = StringInstrumentId | 'tone';

/** 每種音色響多久（秒） */
const SECONDS: Record<ReferenceVoice, number> = { guitar: 2.4, ukulele: 1.8, tone: 1.6 };
/** 排程提前量：點下去之後 30 ms 開始，第一次要算波形也來得及 */
const LEAD = 0.03;
/** 音結束後再多停這麼久才恢復聆聽（喇叭與房間的餘音） */
const TAIL = 0.35;

interface Playing {
  stop(): void;
  timer: number;
}
let current: Playing | null = null;

/**
 * 播一個參考音。onEnd 在聲音結束、麥克風恢復聆聽時呼叫（被下一個參考音或 stopReference 取代時不會叫）。
 * 回傳暫停聆聽的毫秒數。
 */
export function playReference(pitch: number, voice: ReferenceVoice, onEnd?: () => void): number {
  stopReference();
  const ctx = getAudioContext();
  void ctx.resume();
  const when = ctx.currentTime + LEAD;
  const seconds = SECONDS[voice];
  let stopSound: () => void;
  if (voice === 'tone') {
    stopSound = playTone(ctx, pitch, when, seconds);
  } else {
    const h: StringVoiceHandle = playString(ctx, ctx.destination, { instrument: voice, pitch, when, velocity: 0.85, duration: seconds });
    stopSound = () => h.stop();
  }
  const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  const holdMs = Math.round((LEAD + seconds + latency + TAIL) * 1000);
  pauseListening(holdMs);
  const playing: Playing = {
    stop: stopSound,
    timer: window.setTimeout(() => {
      if (current !== playing) return;
      current = null;
      onEnd?.();
    }, holdMs),
  };
  current = playing;
  return holdMs;
}

/** 提早停掉參考音；悶音的尾巴、輸出延遲和房間餘音過了才恢復聆聽 */
export function stopReference() {
  if (!current) return;
  window.clearTimeout(current.timer);
  current.stop();
  current = null;
  const ctx = getAudioContext();
  const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  pauseListening(Math.round((latency + TAIL) * 1000));
}

/** 半音階模式的參考音：三角波，10 ms 起音、最後 0.3 秒淡出 */
function playTone(ctx: AudioContext, pitch: number, when: number, seconds: number): () => void {
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(0.25, when + 0.01);
  gain.gain.setValueAtTime(0.25, when + seconds - 0.3);
  gain.gain.linearRampToValueAtTime(0, when + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(when);
  osc.stop(when + seconds);
  return () => {
    const t = ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0, t, 0.01);
    try {
      osc.stop(t + 0.08);
    } catch {
      // 已經停了
    }
  };
}
