import { useMessages } from '../../i18n';
import { homeMessages } from '../home.messages';
import { demoNotes } from '@arpeglow/midi-core/demoNotes';
import { pianoFingering } from '@arpeglow/midi-core/pianoFingering';
import { Bar, Glyph, Lines, Sheet } from './engrave';
import { BASS, CLEF_W, scoreHeight, scoreWidth, SONG_BARS, SYSTEM_H, TREBLE } from './scoreLayout';

/**
 * 鋼琴首頁的大譜表：/midi 的示範曲〈歡樂頌〉，音符與指法都來自 App 真正在用的資料（demoSong、pianoFingering）。
 * 只畫得出這首用到的東西（C 大調、4/4、沒有升降），不是一般的排譜；一般的譜由 VexFlow 畫。
 */
export interface ArtNote {
  beat: number;
  beats: number;
  pitch: number;
  finger: number;
  left: boolean;
}

const BEATS_PER_BAR = 4;
export const SONG: ArtNote[] = (() => {
  const notes = demoNotes();
  const fingers = pianoFingering(notes);
  // 示範曲 96 BPM；彈奏長度比譜面短一點（斷句），取最接近的半拍
  const beat = 60 / 96;
  return notes.map((n, i) => ({
    beat: Math.round((n.start / beat) * 2) / 2,
    beats: Math.round((n.duration / beat) * 2) / 2,
    pitch: n.pitch,
    finger: fingers[i],
    left: n.pitch < 60,
  }));
})();

const DEGREE = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
/** 白鍵的順位（C0 = 0），差 1 就是譜上差半格 */
const degree = (pitch: number) => Math.floor(pitch / 12) * 7 + DEGREE[pitch % 12];

export const yOf = (n: ArtNote) => (n.left ? BASS + 4 - (degree(n.pitch) - degree(43)) / 2 : TREBLE + 4 - (degree(n.pitch) - degree(64)) / 2);

export default function PianoScore({ barsPerLine, lines }: { barsPerLine: number; lines: number }) {
  const t = useMessages(homeMessages);
  const w = scoreWidth(barsPerLine);
  return (
    <Sheet w={w} h={scoreHeight(lines)} label={t.score}>
      {Array.from({ length: lines }, (_, l) => {
        const first = l * barsPerLine;
        // 最後一行可能不滿：小節拉寬，不畫空的小節
        const bars = Math.min(barsPerLine, SONG_BARS - first);
        const x0 = 1.5;
        const notesAt = x0 + CLEF_W + (l === 0 ? 2.2 : 0);
        const lineBarW = (w - 0.1 - notesAt) / bars;
        const X = (beat: number) => notesAt + 1.4 + ((beat - first * BEATS_PER_BAR) / BEATS_PER_BAR) * lineBarW;
        const inLine = SONG.filter((n) => n.beat >= first * BEATS_PER_BAR && n.beat < (first + bars) * BEATS_PER_BAR);
        return (
          <g key={l} transform={`translate(0 ${l * SYSTEM_H})`}>
            <Lines x={x0} y={TREBLE} w={w - x0 - 0.1} />
            <Lines x={x0} y={BASS} w={w - x0 - 0.1} />
            <Brace x={x0 - 0.4} y1={TREBLE} y2={BASS + 4} />
            <Bar x={x0} y1={TREBLE} y2={BASS + 4} />
            <Glyph name="gClef" x={x0 + 0.6} y={TREBLE + 3} />
            <Glyph name="fClef" x={x0 + 0.6} y={BASS + 1} />
            {l === 0 &&
              [TREBLE, BASS].map((y) => (
                <g key={y}>
                  <Glyph name="timeSig4" x={x0 + CLEF_W} y={y + 1} />
                  <Glyph name="timeSig4" x={x0 + CLEF_W} y={y + 3} />
                </g>
              ))}
            {Array.from({ length: bars }, (_, b) => (
              <Bar key={b} x={notesAt + (b + 1) * lineBarW} y1={TREBLE} y2={BASS + 4} final={first + b + 1 === SONG_BARS} />
            ))}
            {inLine.map((n, i) => (
              <NoteMark key={i} note={n} x={X(n.beat)} chord={inLine.filter((o) => o.left && n.left && o.beat === n.beat)} />
            ))}
          </g>
        );
      })}
    </Sheet>
  );
}

function NoteMark({ note, x, chord }: { note: ArtNote; x: number; chord: ArtNote[] }) {
  const y = yOf(note);
  const top = note.left ? BASS : TREBLE;
  const whole = note.beats >= 4;
  const dotted = note.beats === 1.5;
  // 左手同一拍的兩個音共用一根符桿；指法由上到下排在下面
  const order = chord.length ? [...chord].sort((a, b) => b.pitch - a.pitch).indexOf(note) : 0;
  const ledgers: number[] = [];
  for (let l = top + 5; l <= y + 0.01; l++) ledgers.push(l);
  return (
    <g>
      {ledgers.map((l) => (
        <line key={l} className="art-staff" x1={x - 0.4} x2={x + 1.58} y1={l} y2={l} />
      ))}
      <Glyph name={whole ? 'noteheadWhole' : note.beats >= 2 ? 'noteheadHalf' : 'noteheadBlack'} x={x} y={y} />
      {!whole && <line className="art-stem" x1={x + 1.12} x2={x + 1.12} y1={y - 0.15} y2={y - 3.5} />}
      {note.beats === 0.5 && <Glyph name="flag8thUp" x={x + 1.06} y={y - 3.5} />}
      {dotted && <circle className="art-ink" cx={x + 1.75} cy={Number.isInteger(y - top) ? y - 0.5 : y} r={0.22} />}
      <text className="art-finger" x={x + 0.6} y={note.left ? BASS + 6.8 + order * 1.9 : TREBLE - 2.1}>
        {note.finger || ''}
      </text>
    </g>
  );
}

function Brace({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
  const m = (y1 + y2) / 2;
  const h = (y2 - y1) / 2;
  const half = (d: number) =>
    `M${x} ${m + d * h}C${x - 1.7} ${m + d * h * 0.72} ${x + 0.4} ${m + d * h * 0.3} ${x - 1.1} ${m}C${x} ${m + d * h * 0.36} ${x - 1} ${m + d * h * 0.7} ${x} ${m + d * h}Z`;
  return <path className="art-ink" d={half(-1) + half(1)} />;
}
