import { chordTimeline, parseChordSheet, type ChordSheet } from '@arpeglow/midi-core/chordSheet';
import { demoChordSong } from '@arpeglow/midi-core/demoChordSongs';
import { demoNotes } from '@arpeglow/midi-core/demoNotes';
import { arrangeForPractice, fingerSequence } from '@arpeglow/midi-core/instrument';
import { useMessages } from '../../i18n';
import { Bar, Glyph, Lines, Sheet } from './engrave';
import { stringArtMessages } from './stringArt.messages';

/**
 * 吉他、烏克麗麗首頁與練習頁的示範譜，資料都是 App 真的會打開的示範曲：
 * - 〈小星星〉（/chords/play?demo=twinkle）：吉他畫成和弦譜（小節與刷弦記號），烏克麗麗畫成歌本（歌詞上面寫和弦）
 * - 〈歡樂頌〉（/tab?demo=1）：TAB，弦與格由練習用的同一套指法決定
 */
const BEATS = 4;
const TWINKLE: ChordSheet = parseChordSheet(demoChordSong('twinkle')!.sheet);
const EVENTS = chordTimeline(TWINKLE).events;
const TOTAL_BARS = Math.ceil(Math.max(...EVENTS.map((e) => e.startBeat + e.beats)) / BEATS);

/** 吉他的和弦譜：前奏兩小節自己一行，後面每行 perLine 小節 */
export function ChordChart({ perLine, maxLines }: { perLine: number; maxLines?: number }) {
  const t = useMessages(stringArtMessages);
  const intro = 2;
  const rows: number[][] = [Array.from({ length: intro }, (_, i) => i)];
  for (let b = intro; b < TOTAL_BARS; b += perLine) rows.push(Array.from({ length: Math.min(perLine, TOTAL_BARS - b) }, (_, i) => b + i));
  const shown = rows.slice(0, maxLines);
  const barW = 20;
  const w = perLine * barW + 0.4;
  const rowH = 8.6;
  return (
    <Sheet w={w} h={shown.length * rowH} label={t.chordChart}>
      {shown.map((bars, r) => {
        const y = r * rowH + 3.4;
        return (
          <g key={r}>
            <Lines x={0.2} y={y} w={bars.length * barW} />
            <Bar x={0.2} y1={y} y2={y + 4} />
            {bars.map((bar, i) => {
              const x = 0.2 + i * barW;
              const chords = EVENTS.filter((e) => e.startBeat < (bar + 1) * BEATS && e.startBeat + e.beats > bar * BEATS);
              return (
                <g key={bar}>
                  {chords.map((e) => (
                    <text key={e.startBeat} className="art-chord" x={x + 1 + (Math.max(0, e.startBeat - bar * BEATS) / BEATS) * (barW - 1)} y={y - 0.9}>
                      {e.chord}
                    </text>
                  ))}
                  {Array.from({ length: BEATS }, (_, q) => {
                    const sx = x + 1.2 + (q / BEATS) * (barW - 1);
                    return <path key={q} className="art-ink" d={`M${sx} ${y + 3}L${sx + 1.5} ${y + 1}h.75L${sx + 0.75} ${y + 3}Z`} />;
                  })}
                  <Bar x={x + barW} y1={y} y2={y + 4} final={bar === TOTAL_BARS - 1} />
                </g>
              );
            })}
          </g>
        );
      })}
    </Sheet>
  );
}

/** 烏克麗麗的歌本頁：歌詞是主角，和弦寫在它開始的那個字上面 */
export function SongLines({ max }: { max?: number }) {
  const t = useMessages(stringArtMessages);
  const lines = TWINKLE.lines.filter((l) => l.kind === 'lyrics').slice(0, max);
  const words = lines.map((l) => l.segments.map((s) => s.text).join(''));
  return (
    <div className="art-song" role="img" aria-label={t.songLines(words)}>
      {lines.map((l, i) => (
        <div key={i} className="art-song-line">
          {l.segments.map((s, k) => (
            <span key={k} className="art-song-seg">
              <span className="art-song-chord">{s.chord}</span>
              <span className="art-song-text">{s.text}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 〈歡樂頌〉旋律的 TAB */
export function TabArt({ instrument, bars, perLine = bars }: { instrument: 'guitar' | 'ukulele'; bars: number; perLine?: number }) {
  const t = useMessages(stringArtMessages);
  const beat = 60 / 96;
  const notes = arrangeForPractice(demoNotes(), instrument, 'melody')
    .slice()
    .sort((a, b) => a.start - b.start)
    .filter((n) => n.start / beat < bars * BEATS - 0.01);
  const frets = fingerSequence(notes.map((n) => [n.pitch]), instrument);
  const strings = instrument === 'guitar' ? 6 : 4;
  const gap = 1.5;
  const barW = 20;
  const clef = 3.4;
  const lines = Math.ceil(bars / perLine);
  const lineH = (strings - 1) * gap + 3.4;
  const w = clef + perLine * barW + 0.4;
  return (
    <Sheet w={w} h={lines * lineH} label={t.tab(strings)}>
      {Array.from({ length: lines }, (_, l) => {
        const y = l * lineH + 1.4;
        const bottom = y + (strings - 1) * gap;
        return (
          <g key={l}>
            <Lines x={0.2} y={y} w={w - 0.4} n={strings} gap={gap} />
            <Bar x={0.2} y1={y} y2={bottom} />
            <Glyph name="tab" x={1} y={(y + bottom) / 2} />
            {Array.from({ length: perLine }, (_, b) => (
              <Bar key={b} x={0.2 + clef + (b + 1) * barW} y1={y} y2={bottom} />
            ))}
            {notes.map((n, i) => {
              const at = n.start / beat - l * perLine * BEATS;
              const spot = frets[i].spots[0];
              if (!spot || at < -0.01 || at >= perLine * BEATS - 0.01) return null;
              const x = clef + 1.8 + (at / BEATS) * barW;
              // 第 1 弦（最細）畫在最上面；spot.string 由最粗的弦算起
              const sy = y + (strings - 1 - spot.string) * gap;
              return (
                <g key={i}>
                  <rect className="art-paper" x={x - 0.75} y={sy - 0.8} width={1.5} height={1.6} />
                  <text className="art-fret" x={x} y={sy + 0.68}>
                    {spot.fret}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </Sheet>
  );
}
