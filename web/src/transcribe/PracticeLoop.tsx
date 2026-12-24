/**
 * 循環練習的兩個幫手（邏輯在 @arpeglow/midi-core/practiceLoop、sections）：
 * - 自動加速：開著時，跟彈循環 A–B 的每一輪都判；連續 N 輪沒錯就快 5%，到原速為止，彈錯一輪慢回 5%（不低於開始的速度）。
 *   速度只改快慢，音高不變；不會存成播放列的速度（關掉、結束練習就回到原本選的速度）。
 * - 段落熟練度：曲子切成幾段，每一段最近幾次的正確率（等待）或準時率（節奏）畫成進度條下面的一條熱度條，點一段就循環那一段。
 *   存在瀏覽器，登入時也私人同步到帳號（sectionMastery.ts）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from './engine';
import type { Timing } from '@arpeglow/midi-core/timing';
import { RhythmPractice } from '@arpeglow/midi-core/rhythm';
import { songSections, sectionSignature, type Section } from '@arpeglow/midi-core/sections';
import {
  COACH_PASSES,
  coachPass,
  coachStart,
  judgeLoopPass,
  passOutcomes,
  sectionPassScores,
  type CoachState,
  type SectionPassScore,
} from '@arpeglow/midi-core/practiceLoop';
import { addMastery, loadMastery, masteryColor, masteryKey, masteryLevel, saveMastery, type MasteryMode } from './sectionMastery';
import type { PassEndHandler, PracticeState } from './PracticePanel';
import { Icon } from '../components/Icon';
import { onSyncApplied } from '../sync/status';
import { logPractice } from '../practiceLog';
import { usePracticeTimer } from '../practiceTimer';
import { getMessages, useMessages } from '../i18n';
import { practicePanelMessages } from './practicePanel.messages';

/** 自動加速的開關（隱私權政策會列出） */
export const COACH_KEY = 'yt2midi.loopCoach';

function loadCoach(): boolean {
  try {
    return localStorage.getItem(COACH_KEY) === '1';
  } catch {
    return false;
  }
}

const fmt = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** 用目前的語言：在 render 時呼叫 */
export const rateText = (r: number) => (Math.abs(r - 1) < 1e-9 ? getMessages(practicePanelMessages).originalSpeed : `×${r}`);
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface Options {
  notes: Note[];
  duration: number;
  /** 檔案的拍子資訊（有寫才照小節切） */
  timing?: Timing;
  /** 曲子的識別碼：有才把熟練度存到瀏覽器（沒有就只留在這次開網頁） */
  songKey?: string | null;
  practice: PracticeState;
  loop: { a: number; b: number } | null;
  /** 播放列上選的速度：自動加速從這裡開始 */
  baseRate: number;
  /** 練習時鐘讀的速度。自動加速改速度時馬上寫進去（回到 A 的那一刻就用新速度） */
  rateRef: { current: number };
  /** 交給 usePractice 的 onPassEnd */
  passRef: { current: PassEndHandler | null };
}

/** 熟練度的暫存：曲子 × 手 × 模式 × 段落簽名 → 每一段最近幾次 */
type MasteryCache = Record<string, (number[] | null)[]>;

export function usePracticeLoop({ notes, duration, timing, songKey, practice, loop, baseRate, rateRef, passRef }: Options) {
  const sections = useMemo(() => songSections(notes, duration, timing), [notes, duration, timing]);
  const sig = useMemo(() => sectionSignature(sections), [sections]);
  const piano = practice.instrument === 'piano';
  const mode: MasteryMode = practice.mode === 'rhythm' ? 'rhythm' : 'wait';

  // 每日目標的練習時間（practiceDays.ts）：跟彈中、沒有暫停才算
  usePracticeTimer(practice.on && practice.running, practice.instrument);

  // ── 段落熟練度 ──
  const [cache, setCache] = useState<MasteryCache>({});
  const cacheRef = useRef(cache);
  cacheRef.current = cache;
  const storeKey = (hand: string, m: MasteryMode) => `${masteryKey(songKey ?? '', hand, m)}#${sig}`;
  const read = (hand: string, m: MasteryMode) =>
    cacheRef.current[storeKey(hand, m)] ?? (songKey ? loadMastery(masteryKey(songKey, hand, m), sig, sections.length) : new Array(sections.length).fill(null));
  const shown = useMemo(
    () => (piano ? read(practice.hand, mode) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [piano, practice.hand, mode, songKey, sig, cache],
  );
  // 別台練的同步過來了：丟掉暫存、重讀瀏覽器裡的（沒有識別碼的曲子只有暫存，不同步）
  useEffect(() => {
    if (!songKey) return;
    return onSyncApplied((c) => {
      if (c !== 'sectionMastery') return;
      cacheRef.current = {};
      setCache(cacheRef.current);
    });
  }, [songKey]);
  function record(hand: string, m: MasteryMode, scores: SectionPassScore[]) {
    const next = addMastery(read(hand, m), scores);
    const k = storeKey(hand, m);
    cacheRef.current = { ...cacheRef.current, [k]: next };
    setCache(cacheRef.current);
    if (songKey) saveMastery(masteryKey(songKey, hand, m), sig, next);
  }

  // ── 自動加速 ──
  const [coachOn, setCoachOn] = useState(loadCoach);
  const engaged = coachOn && practice.on && loop !== null;
  /** 換了循環、速度、手、模式、判定、樂器就重新開始算 */
  const key = engaged && loop ? [loop.a, loop.b, baseRate, practice.mode, practice.method, practice.level, practice.instrument].join('|') : null;
  const [coach, setCoach] = useState<{ key: string; s: CoachState } | null>(null);
  const coachRef = useRef(coach);
  coachRef.current = coach;
  const state: CoachState | null = key ? (coach && coach.key === key ? coach.s : coachStart(baseRate)) : null;
  useEffect(() => {
    if (!key) setCoach(null);
  }, [key]);
  const playRate = state ? state.rate : baseRate;

  function chooseCoach(on: boolean) {
    setCoachOn(on);
    try {
      localStorage.setItem(COACH_KEY, on ? '1' : '0');
    } catch {}
  }

  passRef.current = (p, reason, range) => {
    const rhythm = p instanceof RhythmPractice;
    if (reason === 'end' && !range) logPractice((s) => s.recordPractice(practice.instrument, { runs: 1 }));
    // 吉他、烏克麗麗：每一段最近一次的成績，只給「今天練什麼」用（只在這台裝置，不同步）
    if (!piano && songKey && sections.length) {
      const scores = sectionPassScores(sections, p.steps, passOutcomes(p, reason === 'loop' && range ? range.b : undefined), rhythm);
      const run = { songKey, method: practice.method, mode: rhythm ? ('rhythm' as const) : ('wait' as const), sig, count: sections.length, scores };
      if (scores.length) logPractice((s) => s.saveTabSpots(practice.instrument as 'guitar' | 'ukulele', run));
    }
    // 試玩（螢幕鍵盤、電腦鍵盤彈的）不記段落熟練度；自動加速照樣判
    if (piano && sections.length && practice.counts()) {
      const scores = sectionPassScores(sections, p.steps, passOutcomes(p, reason === 'loop' && range ? range.b : undefined), rhythm);
      if (scores.length) record(p.hand, rhythm ? 'rhythm' : 'wait', scores);
    }
    if (!key || !range || reason === 'leave') return;
    const verdict = judgeLoopPass(p, range);
    if (verdict === 'void') return;
    const prev = coachRef.current && coachRef.current.key === key ? coachRef.current.s : coachStart(baseRate);
    const next = { key, s: coachPass(prev, verdict === 'clean') };
    coachRef.current = next;
    setCoach(next);
    rateRef.current = next.s.rate;
  };

  return {
    sections,
    /** 每一段最近幾次的成績（鋼琴才有） */
    mastery: shown,
    masteryMode: mode,
    coachOn,
    chooseCoach,
    /** 自動加速正在管速度（開著、跟彈中、有 A–B） */
    engaged,
    coach: state,
    /** 實際播放、練習用的速度 */
    playRate,
  };
}

export type PracticeLoopState = ReturnType<typeof usePracticeLoop>;

/** 練習列「練習」那一組裡的開關 */
export function CoachToggle({ loop }: { loop: PracticeLoopState }) {
  const t = useMessages(practicePanelMessages);
  return (
    <label
      className="small coach-toggle"
      title={t.coachHint(COACH_PASSES)}
    >
      <input type="checkbox" checked={loop.coachOn} onChange={(e) => loop.chooseCoach(e.target.checked)} /> {t.coach}
    </label>
  );
}

/** 跟彈練習列上的自動加速狀態 */
export function CoachStatus({ loop }: { loop: PracticeLoopState }) {
  const t = useMessages(practicePanelMessages);
  if (!loop.coachOn) return null;
  const s = loop.coach;
  if (!s) {
    return <span className="coach-status small muted">{t.coachIdle}</span>;
  }
  let news = '';
  if (s.last === 'up') news = t.coachUp(rateText(s.rate));
  else if (s.last === 'down') news = t.coachDown(rateText(s.rate));
  else if (s.last === 'stay' && s.streak === 0) news = t.coachStay;
  return (
    <span className={`coach-status small${s.mastered ? ' mastered' : ''}`} role="status" aria-label={t.coach} title={t.coachRule[loop.masteryMode]}>
      <strong className="coach-rate">{t.coachRate(rateText(s.rate))}</strong>
      {s.start < s.rate && <span className="muted">{t.coachFrom(rateText(s.start))}</span>}
      {s.mastered ? (
        <span className="coach-news"><Icon name="check" size={16} /> {t.coachMastered(rateText(s.rate), s.streak)}</span>
      ) : (
        <>
          <span className="coach-streak">{t.coachStreak(s.streak, COACH_PASSES)}</span>
          {news && <span className="coach-news">{news}</span>}
        </>
      )}
    </span>
  );
}

/** 進度條下面的段落熱度條：紅 → 綠，灰色是還沒練過。點一段就把 A–B 設在那一段 */
export function SectionStrip({
  loop,
  duration,
  range,
  onPick,
}: {
  loop: PracticeLoopState;
  duration: number;
  range: { a: number; b: number } | null;
  onPick: (s: Section) => void;
}) {
  const t = useMessages(practicePanelMessages);
  if (!(duration > 0) || !loop.mastery.length) return null;
  return (
    <div className="section-strip" role="group" aria-label={t.mastery[loop.masteryMode]}>
      {loop.sections.map((s) => {
        const recent = loop.mastery[s.index] ?? null;
        const level = masteryLevel(recent);
        const on = !!range && Math.abs(range.a - s.start) < 1e-3 && Math.abs(range.b - s.end) < 1e-3;
        const label = t.section({
          n: s.index + 1,
          bars: s.bars ?? null,
          from: fmt(s.start),
          to: fmt(s.end),
          mode: loop.masteryMode,
          score: level === null ? null : pct(level),
          recent: recent?.length ?? 0,
        });
        return (
          <button
            key={s.index}
            type="button"
            className={`section-cell${level === null ? ' untried' : ''}${on ? ' on' : ''}`}
            style={{
              left: `${(s.start / duration) * 100}%`,
              width: `${((Math.min(s.end, duration) - s.start) / duration) * 100}%`,
              ...(level === null ? {} : { background: masteryColor(level) }),
            }}
            title={t.sectionPick(label)}
            aria-label={label}
            aria-pressed={on}
            onClick={() => onPick(s)}
          />
        );
      })}
    </div>
  );
}
