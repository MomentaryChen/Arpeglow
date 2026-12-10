/**
 * 「聽我彈」時用的節拍器嘀嗒。平常的嘀嗒（transcribe/metronome.ts）是 880 Hz 方波、瞬間起音，
 * 頻譜會一路散到低頻；從喇叭漏進麥克風時，時間剛好是「準時刷弦」的時間，偵測器會把它當成刷弦。
 * 這裡改用高頻（3 / 3.6 kHz）的正弦波，起音與收尾都是平滑的曲線，能量集中在 2 kHz 以上；
 * 起音偵測只看 2 kHz 以下（listenOnset.ts），所以聽不到它。聽起來是比較高、比較輕的「嗶」。
 *
 * 包絡由 clickEnvelope 算（純計算，單元測試用同一條曲線離線算出嘀嗒，確認偵測器聽不到）。
 */

export const SAFE_CLICK_HZ = 3000;
export const SAFE_ACCENT_HZ = 3600;
/** 起音（秒）：升餘弦 */
const ATTACK = 0.006;
/** 整個嘀嗒多長（秒） */
export const SAFE_CLICK_SECONDS = 0.06;
const PEAK = 0.12;
const ACCENT_PEAK = 0.22;

/** 包絡：升餘弦起音、指數衰減，最後 15 ms 再用升餘弦收到 0（沒有轉角，頻譜才不會散開） */
export function clickEnvelope(t: number, accent: boolean): number {
  const peak = accent ? ACCENT_PEAK : PEAK;
  if (t < 0 || t >= SAFE_CLICK_SECONDS) return 0;
  const attack = t < ATTACK ? 0.5 - 0.5 * Math.cos((Math.PI * t) / ATTACK) : 1;
  const decay = Math.exp(-Math.max(0, t - ATTACK) / 0.015);
  const tailStart = SAFE_CLICK_SECONDS - 0.015;
  const tail = t > tailStart ? 0.5 + 0.5 * Math.cos((Math.PI * (t - tailStart)) / 0.015) : 1;
  return peak * attack * decay * tail;
}

const curves = new Map<string, Float32Array>();
function curve(accent: boolean, points = 96): Float32Array {
  const key = `${accent}|${points}`;
  let c = curves.get(key);
  if (!c) {
    c = new Float32Array(points);
    for (let i = 0; i < points; i++) c[i] = clickEnvelope((i / (points - 1)) * SAFE_CLICK_SECONDS * 0.999, accent);
    curves.set(key, c);
  }
  return c;
}

/** 在 when 排一個嘀嗒（跟 scheduleClick 一樣回傳振盪器，呼叫端可以中途取消） */
export function scheduleSafeClick(ctx: BaseAudioContext, dest: AudioNode, when: number, accent: boolean): OscillatorNode {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = accent ? SAFE_ACCENT_HZ : SAFE_CLICK_HZ;
  g.gain.value = 0;
  try {
    g.gain.setValueCurveAtTime(curve(accent), when, SAFE_CLICK_SECONDS);
  } catch {
    // 少數瀏覽器排曲線失敗（例如時間重疊）：退回簡單的直線起落
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(accent ? ACCENT_PEAK : PEAK, when + ATTACK);
    g.gain.linearRampToValueAtTime(0, when + SAFE_CLICK_SECONDS);
  }
  osc.connect(g);
  g.connect(dest);
  osc.start(when);
  osc.stop(when + SAFE_CLICK_SECONDS + 0.01);
  osc.onended = () => {
    try {
      g.disconnect();
    } catch {}
  };
  return osc;
}

/** 離線算一個嘀嗒（測試、假麥克風用）：跟 scheduleSafeClick 同一條包絡 */
export function renderSafeClick(sampleRate: number, accent: boolean, gain = 1): Float32Array {
  const n = Math.round(SAFE_CLICK_SECONDS * sampleRate);
  const out = new Float32Array(n);
  const hz = accent ? SAFE_ACCENT_HZ : SAFE_CLICK_HZ;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    out[i] = gain * clickEnvelope(t, accent) * Math.sin(2 * Math.PI * hz * t);
  }
  return out;
}
