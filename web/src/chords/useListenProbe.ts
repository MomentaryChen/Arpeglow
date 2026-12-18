/**
 * 準備卡「撥一根空弦」用的音量與音高：接在「聽我彈」已經開著的那一路麥克風上（不再開第二次麥克風），
 * 只在 active（準備卡正在測試）時才算。音高用 midi-core 調音器那一套（analyzeTunerFrame + TunerSmoother）。
 * 聲音只在這台裝置上即時分析：不錄成檔案、不存、不上傳。
 */
import { useEffect, useState } from 'react';
import { analyzeTunerFrame, TunerSmoother } from '@arpeglow/midi-core/tunings';
import type { PracticeListen } from './practiceListen';

/** 48 kHz 約 85 ms：吉他 6 弦 E2 才有足夠的週期 */
const FFT = 4096;
/** 兩次分析的最短間隔（毫秒） */
const HOP_MS = 40;

export interface ProbeReading {
  /** 最近一段的音量（RMS） */
  level: number;
  /** 平滑後的頻率；沒有清楚的單音時是 null */
  hz: number | null;
}

const SILENT: ProbeReading = { level: 0, hz: null };

export function useListenProbe(listen: Pick<PracticeListen, 'tap' | 'status'>, active: boolean): ProbeReading {
  const [reading, setReading] = useState<ProbeReading>(SILENT);
  const on = active && listen.status === 'on';
  const { tap } = listen;

  useEffect(() => {
    if (!on) {
      setReading(SILENT);
      return;
    }
    const ring = new Float32Array(FFT);
    const frame = new Float32Array(FFT);
    let pos = 0;
    let filled = 0;
    let last = 0;
    const smoother = new TunerSmoother();
    const untap = tap((samples, rate) => {
      for (let i = 0; i < samples.length; i++) {
        ring[pos] = samples[i];
        pos = (pos + 1) % FFT;
      }
      filled = Math.min(FFT, filled + samples.length);
      const now = performance.now();
      if (filled < FFT || now - last < HOP_MS) return;
      last = now;
      frame.set(ring.subarray(pos), 0);
      frame.set(ring.subarray(0, pos), FFT - pos);
      const r = smoother.push(analyzeTunerFrame(frame, rate), now);
      const next: ProbeReading = { level: r.rms, hz: r.live ? r.hz : null };
      setReading((prev) =>
        prev.hz === next.hz && Math.abs(prev.level - next.level) < 0.002 ? prev : next,
      );
    });
    return () => {
      untap();
      setReading(SILENT);
    };
  }, [on, tap]);

  return reading;
}
