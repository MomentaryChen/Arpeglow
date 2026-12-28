import type { ReactNode } from 'react';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../../i18n';
import { SONG, yOf, type ArtNote } from '../art/PianoScore';
import { BASS, TREBLE } from '../art/scoreLayout';
import { Bar, Glyph, Lines, Sheet } from '../art/engrave';
import { introMessages } from './messages';

/**
 * 介紹頁的鋼琴示意圖：示範曲〈歡樂頌〉，樣子照整頁練習（transcribe/MidiPreview 的五線譜）。
 * 真的練習畫面要載入 VexFlow 與播放器，這裡用首頁示範譜的零件畫靜態的。單位：1 = 譜線的一格。
 */
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const nameOf = (pitch: number) => `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
const BEATS = 4;

/** 一個音：符頭、符桿、附點。y 是符頭中心，top 是這一行譜的第一線 */
function Note({ note, x, y, top, tone }: { note: ArtNote; x: number; y: number; top: number; tone?: string }) {
  const whole = note.beats >= 4;
  const ledgers: number[] = [];
  for (let l = top + 5; l <= y + 0.01; l++) ledgers.push(l);
  return (
    <g className={tone}>
      {ledgers.map((l) => (
        <line key={l} className="art-staff" x1={x - 0.4} x2={x + 1.58} y1={l} y2={l} />
      ))}
      <Glyph name={whole ? 'noteheadWhole' : note.beats >= 2 ? 'noteheadHalf' : 'noteheadBlack'} x={x} y={y} />
      {!whole && <line className="art-stem" x1={x + 1.12} x2={x + 1.12} y1={y - 0.15} y2={y - 3.5} />}
      {note.beats === 0.5 && <Glyph name="flag8thUp" x={x + 1.06} y={y - 3.5} />}
      {note.beats === 1.5 && <circle className="art-ink" cx={x + 1.75} cy={Number.isInteger(y - top) ? y - 0.5 : y} r={0.22} />}
    </g>
  );
}

const T = 4.4;
const B = T + 11;

/** 第一眼：放大的大譜表停在第一組音，要彈的三個音亮圈、寫音名 */
export function PianoStage({ size }: { size: 'phone' | 'tablet' | 'wide' }) {
  const t = useMessages(introMessages);
  const narrow = size === 'phone';
  const w = { phone: 27, tablet: 42, wide: 64 }[size];
  const h = B + 6.4;
  const head = narrow ? 12.5 : 17.5;
  const step = narrow ? 4.6 : 5.2;
  const X = (beat: number) => head - 0.6 + beat * step;
  const yHere = (n: ArtNote) => (n.left ? yOf(n) - BASS + B : yOf(n) - TREBLE + T);
  const shown = SONG.filter((n) => X(n.beat) < w - 1.4);
  const now = SONG.filter((n) => n.beat === 0);
  const bars = [1, 2, 3].filter((b) => X(b * BEATS) - 1.6 < w - 1);
  return (
    <Sheet
      w={w}
      h={h}
      className="in-piano-art"
      label={t.pianoStage(
        now.filter((n) => !n.left).map((n) => nameOf(n.pitch)),
        now.filter((n) => n.left).map((n) => nameOf(n.pitch)),
      )}
    >
      <Lines x={0.2} y={T} w={w - 0.2} />
      <Lines x={0.2} y={B} w={w - 0.2} />
      <Bar x={0.25} y1={T} y2={B + 4} />
      <Glyph name="gClef" x={0.9} y={T + 3} />
      <Glyph name="fClef" x={0.9} y={B + 1} />
      {[T, B].map((y) => (
        <g key={y}>
          <Glyph name="timeSig4" x={4.7} y={y + 1} />
          <Glyph name="timeSig4" x={4.7} y={y + 3} />
        </g>
      ))}
      {bars.map((b) => (
        <g key={b}>
          <Bar x={X(b * BEATS) - 1.3} y1={T} y2={B + 4} />
          <text className="in-bar-no" x={X(b * BEATS) - 1.3} y={T - 1.6}>
            {b + 1}
          </text>
        </g>
      ))}
      {/* 左手的長音：光帶從符頭拉到這一小節結束 */}
      {shown
        .filter((n) => n.left)
        .map((n, i) => (
          <rect key={i} className="in-hold" x={X(n.beat) + 1.7} y={yHere(n) - 0.32} width={Math.max(0, Math.min(w, X(n.beat + n.beats) - 1.8) - X(n.beat) - 1.7)} height={0.64} />
        ))}
      <line className="in-head" x1={head} x2={head} y1={T - 2.6} y2={B + 6} />
      {now.map((n) => (
        <g key={n.pitch}>
          <circle className="in-ring far" cx={head} cy={yHere(n)} r={1.75} />
          <circle className="in-ring" cx={head} cy={yHere(n)} r={1.25} />
        </g>
      ))}
      {shown.map((n, i) => (
        <Note key={i} note={n} x={X(n.beat) + (n.beats >= 4 ? -0.25 : 0)} y={yHere(n)} top={n.left ? B : T} />
      ))}
      {now.map((n) => (
        <text key={n.pitch} className="in-note-name" x={head - 2.2} y={yHere(n) + 0.62}>
          {nameOf(n.pitch)}
        </text>
      ))}
    </Sheet>
  );
}

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** 縮成一條的鍵盤：亮著的是現在要按的鍵 */
export function KeyStrip({ from, octaves }: { from: number; octaves: number }) {
  const lit = new Set(SONG.filter((n) => n.beat === 0).map((n) => n.pitch));
  const whites = Array.from({ length: octaves * 7 }, (_, i) => from + Math.floor(i / 7) * 12 + WHITE[i % 7]);
  const h = octaves > 3 ? 3.2 : 5;
  return (
    <svg className="in-keys" viewBox={`0 0 ${whites.length} ${h}`} aria-hidden="true">
      {whites.map((p, i) => (
        <g key={p}>
          <rect className={lit.has(p) ? 'on' : 'white'} x={i + 0.02} y={0} width={0.96} height={h} />
          {p % 12 === 0 && (
            <text className={lit.has(p) ? 'on-text' : ''} x={i + 0.5} y={h - 0.35}>
              {nameOf(p)}
            </text>
          )}
        </g>
      ))}
      {whites.map((p, i) => (WHITE.includes((p + 1) % 12) || i === whites.length - 1 ? null : <rect key={p} className="black" x={i + 0.7} y={0} width={0.6} height={h * 0.6} />))}
    </svg>
  );
}

const melody = SONG.filter((n) => !n.left);

/** 右手一行的小譜。kids 畫在音符後面（循環的底色、播放線），marks 畫在前面 */
function Strip({ from, bars, label, under, marks, tone }: { from: number; bars: number; label: string; under?: (X: (beat: number) => number, y: number) => ReactNode; marks?: (n: ArtNote, x: number, y: number) => ReactNode; tone?: (n: ArtNote) => string | undefined }) {
  const y = 4.6;
  const step = 4.1;
  const X = (beat: number) => 5 + (beat - from * BEATS) * step;
  const w = X((from + bars) * BEATS) - 0.6;
  const notes = melody.filter((n) => n.beat >= from * BEATS && n.beat < (from + bars) * BEATS);
  return (
    <Sheet w={w} h={11.6} label={label} className="in-strip">
      {under?.(X, y)}
      <Lines x={0.1} y={y} w={w - 0.1} />
      <Glyph name="gClef" x={0.6} y={y + 3} />
      {Array.from({ length: bars }, (_, b) => (
        <Bar key={b} x={X((from + b + 1) * BEATS) - 0.9} y1={y} y2={y + 4} />
      ))}
      {notes.map((n) => (
        <Note key={n.beat} note={n} x={X(n.beat)} y={yOf(n) - TREBLE + y} top={y} tone={tone?.(n)} />
      ))}
      {marks && notes.map((n) => <g key={n.beat}>{marks(n, X(n.beat), yOf(n) - TREBLE + y)}</g>)}
    </Sheet>
  );
}

/** 學（等待）：彈對的變綠，停在下一個等你 */
export function LearnStrip() {
  const t = useMessages(introMessages);
  const at = 6;
  return (
    <Strip
      from={0}
      bars={2}
      label={t.learnStrip}
      tone={(n) => (n.beat < at ? 'is-hit' : undefined)}
      under={(X, y) => <line className="in-head" x1={X(at) + 0.6} x2={X(at) + 0.6} y1={y - 3} y2={y + 6.4} />}
      marks={(n, x, y) => n.beat === at && <circle className="in-ring" cx={x + 0.6} cy={y} r={1.2} />}
    />
  );
}

const SHAPE = { ok: 'M3 11l5 5L17 4', early: 'M2 10L17 2V18Z', late: 'M18 10L3 2V18Z' } as const;
const WORD = { ok: 'onTime', early: 'early', late: 'late' } as const;
const JUDGED: (keyof typeof WORD)[] = ['ok', 'ok', 'early', 'ok', 'ok', 'late'];

/** 考（節奏）：不停下來，每一個音標準、早、晚（示意的判定，不是真的成績） */
export function TestStrip() {
  const t = useMessages(introMessages);
  const words = useMessages(musicMessages).judgement;
  return (
    <Strip
      from={0}
      bars={2}
      label={t.testStrip}
      under={(X, y) => <line className="in-head" x1={X(5.6) + 0.6} x2={X(5.6) + 0.6} y1={y - 3} y2={y + 4.6} />}
      marks={(n, x) => {
        const v = JUDGED[n.beat];
        if (!v) return null;
        return (
          <g className={`in-v is-${v}`}>
            <path d={SHAPE[v]} transform={`translate(${x - 0.85} 9.75) scale(0.062)`} />
            <text x={x + 0.6} y={11}>
              {words[WORD[v]]}
            </text>
          </g>
        );
      }}
    />
  );
}

/** 在譜上拖出來的循環：樂器色淡底、兩頭的把手 */
export function LoopStrip({ narrow }: { narrow: boolean }) {
  const t = useMessages(introMessages);
  const a = 1;
  const bars = narrow ? 1 : 2;
  return (
    <Strip
      from={0}
      bars={narrow ? 2 : 4}
      label={t.loopStrip(bars > 1)}
      under={(X, y) => {
        const x1 = X(a * BEATS) - 0.9;
        const x2 = X((a + bars) * BEATS) - 0.9;
        return (
          <g className="in-loop">
            <rect x={x1} y={y - 3.2} width={x2 - x1} height={9.4} />
            {[x1, x2].map((x) => (
              <g key={x}>
                <line x1={x} x2={x} y1={y - 3.2} y2={y + 6.2} />
                <circle cx={x} cy={y + 6.1} r={0.7} />
              </g>
            ))}
          </g>
        );
      }}
    />
  );
}
