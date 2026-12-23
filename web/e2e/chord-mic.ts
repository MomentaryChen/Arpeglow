/**
 * 假的麥克風（chord-listen、chord-stage 共用）：見 chord-listen.spec.ts 開頭的說明。
 */
import type { Page } from '@playwright/test';

export interface FakeMic {
  gumCalls: number;
  tracks: MediaStreamTrack[];
  /** 彈的人比嘀嗒晚幾秒刷 */
  offset: number;
  /** false：沒有人刷，只有漏進來的聲音 */
  strumming: boolean;
  strums: number;
  /** 第幾下嘀嗒（從 0 數，預備拍也算）要特別早或晚幾秒，或 null（那一下不刷） */
  plan: Record<number, number | null>;
  /** 嘀嗒數到第幾下；開始播放前歸零才對得上 plan */
  clicks: number;
  /** 撥一根空弦：hz 的單音送進麥克風（漸弱） */
  pluck(hz: number, seconds?: number): void;
}

export async function fakeMic(page: Page, offset: number) {
  await page.addInitScript((initialOffset) => {
    const w = window as unknown as { fakeMic: FakeMic };
    const mic: FakeMic = { gumCalls: 0, tracks: [], offset: initialOffset, strumming: true, strums: 0, plan: {}, clicks: 0, pluck: () => {} };
    w.fakeMic = mic;
    const ctxs: AudioContext[] = [];
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        ctxs.push(this);
      }
    };
    const loops = new WeakMap<BaseAudioContext, MediaStreamAudioDestinationNode>();
    const loopOf = (ctx: BaseAudioContext) => {
      let d = loops.get(ctx);
      if (!d) {
        d = (ctx as AudioContext).createMediaStreamDestination();
        loops.set(ctx, d);
      }
      return d;
    };
    // 喇叭的聲音也漏進麥克風（小聲一點）
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      const r = connect.apply(this, a);
      if (a[0] instanceof AudioDestinationNode) {
        const bleed = this.context.createGain();
        bleed.gain.value = 0.5;
        connect.call(this, bleed);
        connect.call(bleed, loopOf(this.context));
      }
      return r;
    } as typeof AudioNode.prototype.connect;

    // 一下刷弦（C 和弦、下刷），每個取樣率算一次
    const strumBuffers = new Map<number, Promise<Float32Array>>();
    const strumWave = (rate: number) => {
      let p = strumBuffers.get(rate);
      if (!p) {
        p = import(/* @vite-ignore */ '/src/chords/listenSignals.ts').then((m) =>
          m.renderTrack({ sampleRate: rate, seconds: 2, strums: [{ time: 0, chord: 'C', velocity: 0.8, strumMs: 20 }] }),
        );
        strumBuffers.set(rate, p);
      }
      return p;
    };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, when?: number) {
      start.call(this, when);
      const hz = this.frequency.value;
      if (!mic.strumming || (hz !== 3000 && hz !== 3600)) return;
      const special = mic.plan[mic.clicks++];
      if (special === null) return;
      const ctx = this.context as AudioContext;
      const at = (when ?? ctx.currentTime) + mic.offset + (special ?? 0);
      void strumWave(ctx.sampleRate).then((wave) => {
        const buf = ctx.createBuffer(1, wave.length, ctx.sampleRate);
        buf.copyToChannel(wave as Float32Array<ArrayBuffer>, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        connect.call(src, loopOf(ctx));
        src.start(Math.max(at, ctx.currentTime));
        mic.strums++;
      });
    };
    mic.pluck = (hz, seconds = 1.2) => {
      const ctx = ctxs[ctxs.length - 1];
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      const g = ctx.createGain();
      const t = ctx.currentTime + 0.02;
      g.gain.setValueAtTime(0, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.5, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.05, t + seconds);
      connect.call(osc, g);
      connect.call(g, loopOf(ctx));
      osc.start(t);
      osc.stop(t + seconds);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      mic.gumCalls++;
      const ctx = ctxs[ctxs.length - 1];
      const stream = loopOf(ctx).stream.clone();
      mic.tracks.push(...stream.getTracks());
      return stream;
    };
  }, offset);
}

export const mic = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { fakeMic: FakeMic }).fakeMic;
  return { gumCalls: m.gumCalls, states: m.tracks.map((t) => t.readyState), strums: m.strums };
});
export const pluck = (page: Page, hz: number) =>
  page.evaluate((f) => (window as unknown as { fakeMic: FakeMic }).fakeMic.pluck(f), hz);
export const setMic = (page: Page, patch: Partial<Pick<FakeMic, 'offset' | 'strumming' | 'plan' | 'clicks'>>) =>
  page.evaluate((p) => Object.assign((window as unknown as { fakeMic: FakeMic }).fakeMic, p), patch);
