/**
 * 跟彈頁的「聽我彈」：麥克風開關、校準延遲、換和弦時判斷準 / 早 / 晚。
 * 只在練習模式、使用者按了才開麥克風；換到試聽、切到背景、離開頁面就關掉（連麥克風的燈一起關）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMessages } from '../i18n';
import { MicError, startListening, type ListenHandle } from './listenMic';
import { listenMicMessages } from './listenMic.messages';

export type MicErrorKind = MicError['kind'];
/** 原始取樣的監聽者（準備卡量音高、音量用） */
export type SampleTap = (samples: Float32Array, sampleRate: number) => void;
import type { Onset } from './listenOnset';
import {
  CALIBRATION,
  calibrationClicks,
  ChangeJudge,
  EMPTY_TALLY,
  estimateLatency,
  judgeWindow,
  LATENCY_KEY,
  parseCalibration,
  tally,
  TOLERANCE_MS,
  type ChangeResult,
  type LatencyCalibration,
  type LatencyEstimate,
  type TimingTally,
  type ToleranceId,
} from './listenTiming';
import type { PlayEngine } from './playEngine';
import type { RunReview } from './runReview';

export type MicStatus = 'off' | 'starting' | 'on';

export type CalibrationState =
  | { phase: 'idle' }
  | { phase: 'running'; /** 響到第幾下（含先聽的） */ step: number; lead: number; count: number; heard: number }
  | { phase: 'done'; result: LatencyEstimate };

export interface LastVerdict extends ChangeResult {
  /** 第幾次判斷（畫面用它重新播動畫） */
  seq: number;
  /** 判斷出來的時刻（performance.now()）：太久以前的不再亮 */
  at: number;
}

function loadCalibration(): LatencyCalibration | null {
  try {
    return parseCalibration(localStorage.getItem(LATENCY_KEY));
  } catch {
    return null;
  }
}

function saveCalibration(c: LatencyCalibration) {
  try {
    localStorage.setItem(LATENCY_KEY, JSON.stringify(c));
  } catch {}
}

export interface PracticeListen {
  status: MicStatus;
  /** 開不了麥克風時給使用者看的句子（目前的語言） */
  error: string | null;
  /** 開不了麥克風的原因（權限被拒、找不到麥克風…）；沒有錯誤時是 null */
  errorKind: MicErrorKind | null;
  /** 切到背景時自動關掉了 */
  stoppedInBackground: boolean;
  calibration: LatencyCalibration | null;
  calib: CalibrationState;
  last: LastVerdict | null;
  tally: TimingTally;
  /** 聽到的刷弦次數（畫面閃一下「聽到了」） */
  heard: number;
  startMic(): Promise<boolean>;
  stopMic(): void;
  startCalibration(): Promise<void>;
  cancelCalibration(): void;
  /** 換和弦了：index 是事件，time 是那一拍的音訊時間（NaN：只算次數，不判斷） */
  registerChange(index: number, time: number): void;
  /** 跳拍、換速度、暫停：還沒判斷的都不算 */
  resetJudge(): void;
  /** 取出這一輪的統計與每一次換和弦的判定，然後歸零。統計存進練習紀錄，判定只給結果畫面用、不存 */
  takeRun(): RunReview;
  /** 這一輪有沒有開過麥克風 */
  usedMic(): boolean;
  /** 也要原始取樣（不開麥克風；麥克風開著時才會收到）。回傳取消的函式 */
  tap(fn: SampleTap): () => void;
}

export function usePracticeListen(opts: {
  engine: PlayEngine;
  /** 試聽模式：麥克風一定關著 */
  listening: boolean;
  tolerance: ToleranceId;
  bpm: number;
  /** 刷法一拍幾格 */
  perBeat: number;
  /** 校準前先停下跟彈 */
  pausePlayback: () => void;
}): PracticeListen {
  const { engine, listening, tolerance, bpm, perBeat, pausePlayback } = opts;
  const [status, setStatus] = useState<MicStatus>('off');
  const errors = useMessages(listenMicMessages).errors;
  const [error, setError] = useState<MicError | null>(null);
  const [stoppedInBackground, setStoppedInBackground] = useState(false);
  const [calibration, setCalibration] = useState<LatencyCalibration | null>(loadCalibration);
  const [calib, setCalib] = useState<CalibrationState>({ phase: 'idle' });
  const [last, setLast] = useState<LastVerdict | null>(null);
  const [tallyState, setTally] = useState<TimingTally>(EMPTY_TALLY);
  const [heard, setHeard] = useState(0);

  const handle = useRef<ListenHandle | null>(null);
  const token = useRef(0);
  const judge = useRef(new ChangeJudge());
  const tallyRef = useRef<TimingTally>(EMPTY_TALLY);
  /** 這一輪每一次換和弦的判定（只在記憶體裡） */
  const runRef = useRef<ChangeResult[]>([]);
  const usedRef = useRef(false);
  const seq = useRef(0);
  const calRef = useRef(calibration);
  calRef.current = calibration;
  const paramsRef = useRef({ tolerance, bpm, perBeat });
  paramsRef.current = { tolerance, bpm, perBeat };
  /** 校準中：收集起音 */
  const calibOnsets = useRef<number[] | null>(null);
  const calibTimers = useRef<number[]>([]);
  const taps = useRef(new Set<SampleTap>());
  const onSamples = useCallback<SampleTap>((samples, rate) => {
    for (const fn of taps.current) fn(samples, rate);
  }, []);
  const tap = useCallback((fn: SampleTap) => {
    taps.current.add(fn);
    return () => {
      taps.current.delete(fn);
    };
  }, []);

  const onOnset = useCallback((o: Onset) => {
    setHeard((h) => h + 1);
    if (calibOnsets.current) {
      calibOnsets.current.push(o.time);
      return;
    }
    const cal = calRef.current;
    if (cal) judge.current.addOnset(o.time - cal.ms / 1000);
  }, []);

  const clearCalibTimers = () => {
    for (const t of calibTimers.current) window.clearTimeout(t);
    calibTimers.current = [];
  };

  const stopMic = useCallback(() => {
    token.current++;
    clearCalibTimers();
    if (calibOnsets.current) {
      calibOnsets.current = null;
      engine.cancelCalibrationClicks();
      setCalib({ phase: 'idle' });
    }
    handle.current?.stop();
    handle.current = null;
    engine.setSafeClick(false);
    judge.current.reset();
    setStatus('off');
  }, [engine]);

  const startMic = useCallback(async (): Promise<boolean> => {
    if (handle.current) return true;
    const my = ++token.current;
    setError(null);
    setStoppedInBackground(false);
    setStatus('starting');
    try {
      const ctx = await engine.audioContext();
      if (my !== token.current) return false;
      if (!ctx) throw new MicError('noAudio');
      // 開麥克風之前就換成聽不到的嘀嗒，第一下才不會被當成刷弦
      engine.setSafeClick(true);
      const h = await startListening(ctx, onOnset, onSamples);
      if (my !== token.current) {
        h.stop();
        return false;
      }
      handle.current = h;
      usedRef.current = true;
      setStatus('on');
      return true;
    } catch (e) {
      if (my !== token.current) return false;
      engine.setSafeClick(false);
      setStatus('off');
      setError(e instanceof MicError ? e : new MicError('other'));
      return false;
    }
  }, [engine, onOnset, onSamples]);

  // 試聽模式一定關麥克風
  useEffect(() => {
    if (listening) stopMic();
  }, [listening, stopMic]);

  // 切到背景就關掉；離開頁面一定關掉
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && handle.current) {
        stopMic();
        setStoppedInBackground(true);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', stopMic);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', stopMic);
      stopMic();
    };
  }, [stopMic]);

  // 開著的時候定期收判斷結果
  useEffect(() => {
    if (status !== 'on') return;
    const id = window.setInterval(() => {
      const now = engine.audioTime();
      if (now === null) return;
      const results = judge.current.poll(now);
      if (!results.length) return;
      let t = tallyRef.current;
      for (const r of results) t = tally(t, r.verdict);
      tallyRef.current = t;
      runRef.current.push(...results);
      setTally(t);
      const r = results[results.length - 1];
      setLast({ ...r, seq: ++seq.current, at: performance.now() });
    }, 50);
    return () => window.clearInterval(id);
  }, [status, engine]);

  const registerChange = useCallback((index: number, time: number) => {
    tallyRef.current = { ...tallyRef.current, changes: tallyRef.current.changes + 1 };
    // 時間不是數字：只算次數，不判斷（剛跳拍、剛按播放的保護時間）
    if (!Number.isFinite(time) || !handle.current || !calRef.current || calibOnsets.current) return;
    const p = paramsRef.current;
    const { window: w, tolerance: tol } = judgeWindow(p.bpm, p.perBeat, TOLERANCE_MS[p.tolerance]);
    judge.current.addChange(index, time, w, tol);
  }, []);

  const resetJudge = useCallback(() => judge.current.reset(), []);

  const takeRun = useCallback((): RunReview => {
    const run = { tally: tallyRef.current, results: runRef.current };
    tallyRef.current = EMPTY_TALLY;
    runRef.current = [];
    usedRef.current = !!handle.current;
    setTally(EMPTY_TALLY);
    setLast(null);
    return run;
  }, []);

  const usedMic = useCallback(() => usedRef.current, []);

  const cancelCalibration = useCallback(() => {
    clearCalibTimers();
    calibOnsets.current = null;
    engine.cancelCalibrationClicks();
    setCalib({ phase: 'idle' });
  }, [engine]);

  const startCalibration = useCallback(async () => {
    pausePlayback();
    if (!handle.current && !(await startMic())) return;
    const now = engine.audioTime();
    if (now === null) return;
    clearCalibTimers();
    judge.current.reset();
    const plan = CALIBRATION;
    const start = now + 0.6;
    const { lead, counted } = calibrationClicks(start, plan);
    const all = [...lead.map((when, i) => ({ when, accent: i === 0 })), ...counted.map((when, i) => ({ when, accent: i === 0 }))];
    engine.cancelCalibrationClicks();
    engine.scheduleCalibrationClicks(all);
    calibOnsets.current = [];
    setCalib({ phase: 'running', step: 0, lead: plan.lead, count: plan.count, heard: 0 });
    // 畫面跟著嘀嗒走：第幾下
    all.forEach((c, i) => {
      const ms = (c.when - now) * 1000;
      calibTimers.current.push(
        window.setTimeout(() => {
          setCalib((s) => (s.phase === 'running' ? { ...s, step: i + 1, heard: countAfter(calibOnsets.current, lead[0] - 0.15) } : s));
        }, ms),
      );
    });
    const endMs = (counted[counted.length - 1] - now + 0.9) * 1000;
    calibTimers.current.push(
      window.setTimeout(() => {
        const onsets = calibOnsets.current ?? [];
        calibOnsets.current = null;
        const result = estimateLatency(counted, onsets);
        if (result.ok) {
          const c: LatencyCalibration = { ms: result.ms, spreadMs: result.spreadMs, used: result.used, at: Date.now() };
          saveCalibration(c);
          setCalibration(c);
        }
        setCalib({ phase: 'done', result });
      }, endMs),
    );
  }, [engine, pausePlayback, startMic]);

  return {
    status,
    error: error && errors[error.code],
    errorKind: error && error.kind,
    stoppedInBackground,
    calibration,
    calib,
    last,
    tally: tallyState,
    heard,
    startMic,
    stopMic,
    startCalibration,
    cancelCalibration,
    registerChange,
    resetJudge,
    takeRun,
    usedMic,
    tap,
  };
}

function countAfter(xs: number[] | null, t: number): number {
  return xs ? xs.filter((x) => x >= t).length : 0;
}
