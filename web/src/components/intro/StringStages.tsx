import { useMemo } from 'react';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import { chordTimeline, parseChordSheet, type ChordSheet } from '@arpeglow/midi-core/chordSheet';
import { demoChordSong } from '@arpeglow/midi-core/demoChordSongs';
import { demoNotes } from '@arpeglow/midi-core/demoNotes';
import { arrangeForPractice } from '@arpeglow/midi-core/instrument';
import { countInBeats, strumPattern } from '@arpeglow/midi-core/playAlong';
import { BigStage } from '../../chords/BigStage';
import { FrameBus } from '../../chords/frameBus';
import type { ChangeResult, TimingVerdict } from '../../chords/listenTiming';
import { Neck, neckHeight } from '../../chords/Neck';
import { verdictByEvent, weakestChange } from '../../chords/runReview';
import { SheetView } from '../../chords/SheetView';
import { LaneBars } from '../../tab/laneBars';
import { TabLane } from '../../transcribe/TabLane';
import { FALL_BASE_PX } from '../../transcribe/transportPrefs';
import '../../chords/chordPlay.css';

/**
 * 介紹頁的吉他、烏克麗麗示意圖：直接用練習畫面的元件（大字舞台、TAB 跑道、整頁譜），停在示範曲的某一拍，不會動也不能按。
 * 元件包在 inert 裡，外面一句說明給螢幕閱讀器。
 */
type Kind = 'guitar' | 'ukulele';
const LABEL: Record<Kind, string> = { guitar: '吉他', ukulele: '烏克麗麗' };
const TWINKLE = parseChordSheet(demoChordSong('twinkle')!.sheet);
const EVENTS = chordTimeline(TWINKLE).events;
const PATTERN = strumPattern(undefined, 4, 4);

const wordOf = (i: number) => {
  const line = TWINKLE.lines[EVENTS[i].line];
  return line.kind === 'lyrics' ? line.segments[EVENTS[i].segment].text : '';
};
/** 「小星」：G 換 C 的那一句，兩把琴都停在這裡 */
const AT = EVENTS.findIndex((_, i) => wordOf(i) === '小星');

function still(beat: number) {
  const bus = new FrameBus();
  bus.last = { beat, countIn: null, moving: false };
  return bus;
}

/** 和弦跟彈的「大字」 */
export function ChordStage({ kind }: { kind: Kind }) {
  const at = EVENTS[AT];
  const next = EVENTS[AT + 1];
  const bus = useMemo(() => still(at.startBeat), [at]);
  return (
    <div
      className="in-stage in-chord-stage"
      role="img"
      aria-label={
        kind === 'guitar'
          ? `和弦跟彈的大字畫面，示範曲〈小星星〉：左邊是現在的和弦 ${at.chord} 和六弦按法，右邊淡藍底是下一個和弦 ${next.chord}`
          : `和弦跟彈的大字畫面，示範曲〈小星星〉：現在要唱的「${wordOf(AT)}」最大，旁邊是和弦 ${at.chord} 和四弦按法，下面淡藍底是下一句「${wordOf(AT + 1)}」和 ${next.chord}`
      }
    >
      <div inert>
        <BigStage
          bus={bus}
          instrument={kind}
          sheet={TWINKLE}
          events={EVENTS}
          index={AT}
          beat={at.startBeat}
          countIn={null}
          countInTotal={countInBeats(4)}
          beatsPerBar={4}
          pattern={PATTERN}
          loop={null}
          easy={false}
          verdict={null}
        />
      </div>
    </div>
  );
}

const BEAT_SEC = 60 / 96;
const BARS = Array.from({ length: 8 }, (_, i) => i * 4 * BEAT_SEC);

/** TAB 指彈的跑道：〈歡樂頌〉第 2 小節，下一小節在淡藍底上 */
export function TabStage({ kind }: { kind: Kind }) {
  const notes = useMemo(() => arrangeForPractice(demoNotes(), kind, 'melody').slice().sort((a, b) => a.start - b.start), [kind]);
  return (
    <div
      className="in-stage in-tab-stage"
      role="img"
      aria-label={`TAB 指彈的畫面，示範曲〈歡樂頌〉：${kind === 'guitar' ? '六' : '四'}條弦橫過畫面，大字的格數往左滑向判定線，旁邊的小圓是手指，淡藍底是下一小節`}
    >
      <div inert>
        <LaneBars.Provider value={BARS}>
          <TabLane instrument={kind} notes={notes} position={5 * BEAT_SEC} pxPerSec={FALL_BASE_PX} method="melody" />
        </LaneBars.Provider>
      </div>
    </div>
  );
}

/** 只留前奏後面的兩句：結果的示意用 */
const RESULT_SHEET: ChordSheet = (() => {
  const first = TWINKLE.lines.findIndex((l) => l.kind === 'lyrics');
  return { ...TWINKLE, lines: TWINKLE.lines.slice(first, first + 2) };
})();
const RESULT_EVENTS = chordTimeline(RESULT_SHEET).events;
/** 編出來的一輪：C 換 G 晚了。圈哪裡由 App 真的那一套（weakestChange）決定 */
const SAMPLE: ChangeResult[] = RESULT_EVENTS.map((e, index) => {
  const verdict: TimingVerdict = e.chord === 'G' ? 'late' : index === 1 ? 'early' : 'onTime';
  return { index, verdict, deltaMs: null, time: 0 };
});
const RESULT_VERDICTS = verdictByEvent(SAMPLE);
export const SAMPLE_WEAK = weakestChange(RESULT_EVENTS, SAMPLE)!;

/** 彈完的結果：判定寫在和弦旁邊，紅鉛筆圈出最該練的轉換 */
export function ResultStage({ kind }: { kind: Kind }) {
  return (
    <div
      className={`in-result is-${kind}`}
      role="img"
      aria-label={`示意的結果，不是真的成績：〈小星星〉每個和弦旁邊標著準、早、晚，${SAMPLE_WEAK.from} 換 ${SAMPLE_WEAK.to} 的地方用紅筆圈起來，寫著「練這裡」`}
    >
      <div inert>
        <SheetView sheet={RESULT_SHEET} events={RESULT_EVENTS} activeLine={-1} activeSegment={-1} verdicts={RESULT_VERDICTS} weak={SAMPLE_WEAK.events} />
      </div>
    </div>
  );
}

/** 一份和弦譜在 App 裡看起來的樣子 */
export function RenderedSheet({ kind, text }: { kind: Kind; text: string }) {
  const { sheet, events } = useMemo(() => {
    const parsed = parseChordSheet(text);
    return { sheet: parsed, events: chordTimeline(parsed).events };
  }, [text]);
  return (
    <div className={`in-rendered is-${kind}`} inert>
      <SheetView sheet={sheet} events={events} activeLine={-1} activeSegment={-1} />
    </div>
  );
}

/** 同一個和弦的原本按法與簡單按法並排 */
export function EasyPair({ kind, chord }: { kind: Kind; chord: string }) {
  const full = chordShape(chord, kind);
  const easy = chordShape(chord, kind, { easy: true });
  if (!full || !easy) return null;
  const w = 104;
  const h = neckHeight(w, kind === 'guitar' ? 6 : 4);
  return (
    <div className="in-easy">
      {(
        [
          ['原本的按法', full],
          ['簡單的按法', easy],
        ] as const
      ).map(([title, shape]) => (
        <figure key={title}>
          <Neck shape={shape} name={chord} w={w} h={h} />
          <figcaption>
            <b>{chord}</b> {title}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** 用到的和弦按法，一排 */
export function ChordRow({ kind, chords }: { kind: Kind; chords: string[] }) {
  const w = 84;
  return (
    <ul className="in-chords" aria-label={`${LABEL[kind]}的 ${chords.join('、')} 和弦`}>
      {chords.map((c) => {
        const shape = chordShape(c, kind);
        return (
          shape && (
            <li key={c}>
              <b>{c}</b>
              <Neck shape={shape} name={c} w={w} h={neckHeight(w, kind === 'guitar' ? 6 : 4)} />
            </li>
          )
        );
      })}
    </ul>
  );
}
