/**
 * 準備卡的狀態（吉他、烏克麗麗練習前）：要不要整張打開、這次檢查的結果、木吉他 / 電吉他、只看不判定。
 * 畫面在 PrepareCard.tsx；純計算在 prepareState.ts。
 *
 * 麥克風（probe）由使用的頁面提供：和弦跟彈接「聽我彈」的起音偵測那一路（再加上音高），
 * TAB 練習可以接 transcribe/micPitch.ts。這裡只看 probe 給的 heard / hz，不自己開麥克風。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkTune,
  initiallyExpanded,
  loadGuitarKind,
  loadPrepare,
  needsTuneReminder,
  prepareView,
  saveGuitarKind,
  savePrepare,
  testTarget,
  type GuitarKind,
  type PrepareInstrument,
  type PrepareRecord,
  type PrepareView,
  type TestTarget,
  type TuneCheck,
  type VisitCheck,
} from './prepareState';

export type ProbeErrorKind = 'denied' | 'insecure' | 'notFound' | 'unsupported' | 'other';

/** 準備卡要的麥克風介面：起音管線或音高管線都可以餵 */
export interface PrepareProbe {
  status: 'off' | 'starting' | 'on';
  /** 開不了的原因，直接顯示（目前的語言） */
  error: string | null;
  errorKind: ProbeErrorKind | null;
  /** 聽到一下（起音或一個音）就加一；管線不給就一直是 0 */
  heard: number;
  /** 最近的音量（RMS，約 0–0.5） */
  level: number;
  /** 聽到的單音頻率；null：現在沒有清楚的音；undefined：這條管線不給音高（只檢查聽不聽得到） */
  hz: number | null | undefined;
  /** 使用者按了按鈕才呼叫 */
  start(): void | Promise<unknown>;
  stop(): void;
}

/** 音量超過這個就算「有聲音」（燈亮）；判斷聽到沒有還是看 heard / hz */
export const LEVEL_ON = 0.01;

export interface PrepareState {
  instrument: PrepareInstrument;
  target: TestTarget;
  view: PrepareView;
  expanded: boolean;
  setExpanded(v: boolean): void;
  record: PrepareRecord | null;
  guitarKind: GuitarKind | null;
  setGuitarKind(k: GuitarKind): void;
  /** 這次打開頁面的檢查結果 */
  visit: VisitCheck;
  /** 這次打開頁面後測試聽到過 */
  heardThisVisit: boolean;
  /** 最近一次的音準檢查（畫面顯示偏高、偏低用） */
  lastCheck: TuneCheck | null;
  tuneReminder: boolean;
  /** 使用者選了「只看不判定」 */
  watchOnly: boolean;
  setWatchOnly(v: boolean): void;
  /** 測試中（整張打開、麥克風開著）：頁面據此決定要不要算音高 */
  testing: boolean;
  /** 重新檢查：清掉這次的結果，整張打開 */
  recheck(): void;
  /** 測試聽到了：沒有 check 表示只知道聽得到；有 check 是跟目標空弦比的結果 */
  report(check?: TuneCheck): void;
}

export function usePrepare(
  instrument: PrepareInstrument,
  opts: { playing: boolean; micOn: boolean; micError: boolean },
): PrepareState {
  const [record, setRecord] = useState<PrepareRecord | null>(() => loadPrepare(instrument));
  const [expanded, setExpanded] = useState(() => initiallyExpanded(record));
  const [guitarKind, setKind] = useState<GuitarKind | null>(loadGuitarKind);
  const [visit, setVisit] = useState<VisitCheck>('unchecked');
  const [heardThisVisit, setHeard] = useState(false);
  const [lastCheck, setLastCheck] = useState<TuneCheck | null>(null);
  const [watchOnly, setWatchOnly] = useState(false);

  // 換了琴（和弦圖切換吉他 / 烏克麗麗）：照那把琴的紀錄重新來
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const r = loadPrepare(instrument);
    setRecord(r);
    setExpanded(initiallyExpanded(r));
    setVisit('unchecked');
    setHeard(false);
    setLastCheck(null);
  }, [instrument]);

  // 開始播放就收起來，暫停後不會又整張跳出來
  useEffect(() => {
    if (opts.playing) setExpanded(false);
  }, [opts.playing]);

  const setGuitarKind = useCallback((k: GuitarKind) => {
    setKind(k);
    saveGuitarKind(k);
  }, []);

  const recheck = useCallback(() => {
    setVisit('unchecked');
    setLastCheck(null);
    setWatchOnly(false);
    setExpanded(true);
  }, []);

  const visitRef = useRef(visit);
  visitRef.current = visit;
  const report = useCallback(
    (check?: TuneCheck) => {
      setHeard(true);
      if (check) setLastCheck(check);
      // 撥了別根弦（差太多）：只算聽得到，不算準也不算不準
      const tune = check && check.verdict !== 'other' ? (check.verdict === 'in' ? 'in' : 'out') : 'unknown';
      const prev = visitRef.current;
      if (tune === 'unknown' ? prev !== 'unchecked' : prev === tune) return;
      visitRef.current = tune;
      setVisit(tune);
      const r: PrepareRecord = { passedAt: Date.now(), tune };
      savePrepare(instrument, r);
      setRecord(r);
    },
    [instrument],
  );

  // 麥克風開不了：把準備卡打開，說明原因與「只看不判定」
  useEffect(() => {
    if (opts.micError) setExpanded(true);
  }, [opts.micError]);

  const view = prepareView({ playing: opts.playing, expanded });
  return {
    instrument,
    target: testTarget(instrument),
    view,
    expanded,
    setExpanded,
    record,
    guitarKind,
    setGuitarKind,
    visit,
    heardThisVisit,
    lastCheck,
    tuneReminder: needsTuneReminder(instrument, record, visit),
    watchOnly,
    setWatchOnly,
    testing: view === 'full' && opts.micOn,
    recheck,
    report,
  };
}

/**
 * 測試中：probe 聽到東西就算通過（存起來，下次只顯示一行）；聽得出音高時再看準不準。
 */
export function usePrepareTest(prep: PrepareState, probe: PrepareProbe) {
  const { testing, target, report } = prep;
  const baseline = useRef<number | null>(null);
  useEffect(() => {
    baseline.current = testing ? probe.heard : null;
    // 只在開始測試時記下起點
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testing]);

  // 聽到起音：算聽得到（還不知道準不準）
  useEffect(() => {
    if (testing && baseline.current !== null && probe.heard > baseline.current) report();
  }, [testing, probe.heard, report]);

  // 聽得出音高：跟目標空弦比
  useEffect(() => {
    if (testing && probe.hz != null) report(checkTune(probe.hz, target.midi));
  }, [testing, probe.hz, target.midi, report]);
}
