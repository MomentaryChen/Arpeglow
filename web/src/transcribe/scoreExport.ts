import type { Note } from '@arpeglow/midi-core/note'; // pragma: allowlist secret
import { buildScore, DURATIONS, Q_PER_BEAT, spell, type Measure, type ScoreEvent } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import type { Timing } from '@arpeglow/midi-core/timing'; // pragma: allowlist secret

/**
 * 把全譜正在顯示的音符匯出成 MusicXML 3.1（score-partwise）。
 * 左右手、十六分音符量化、休止符與連結線都走 buildScore（裡面用 splitHands），
 * 所以檔案和畫面上的譜是同一份。這個模組不碰 DOM。
 */

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** 調號升記號的順序：F C G D A E B（letter index） */
const SHARP_LETTERS = [3, 0, 4, 1, 5, 2, 6];
/** 調號降記號的順序：B E A D G C F */
const FLAT_LETTERS = [6, 2, 5, 1, 4, 0, 3];
const TYPE_OF: Record<string, string> = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th' };

const FALLBACK_FILENAME = 'Arpeglow-樂譜.musicxml'; // pragma: allowlist secret

/** 曲名做檔名；空的、或清掉不能用在檔名的字之後變空，就用預設 */
export function musicXmlFilename(title?: string): string {
  const base = (title ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 100);
  return base ? `${base}.musicxml` : FALLBACK_FILENAME;
}

export function scoreToMusicXml(notes: Note[], timing: Timing, title?: string): string {
  const measures = buildScore(notes, timing);
  const fifths = clampFifths(timing.fifths);
  const tempos = timing.tempos
    .map((t) => ({ q: Math.round(t.beat * Q_PER_BEAT), bpm: Math.round(t.bpm) }))
    .filter((t) => t.bpm > 0)
    .sort((a, b) => a.q - b.q);
  const treble = measures.flatMap((m) => m.treble);
  const bass = measures.flatMap((m) => m.bass);

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="3.1">',
  ];
  const name = title?.trim();
  if (name) {
    lines.push('  <work>', `    <work-title>${escapeXml(name)}</work-title>`, '  </work>');
  }
  lines.push(
    '  <identification>',
    '    <encoding>',
    '      <software>Arpeglow</software>', // pragma: allowlist secret
    '    </encoding>',
    '  </identification>',
    '  <part-list>',
    '    <score-part id="P1">',
    '      <part-name>Piano</part-name>',
    '      <score-instrument id="P1-I1">',
    '        <instrument-name>Piano</instrument-name>',
    '      </score-instrument>',
    '      <midi-instrument id="P1-I1">',
    '        <midi-channel>1</midi-channel>',
    '        <midi-program>1</midi-program>',
    '      </midi-instrument>',
    '    </score-part>',
    '  </part-list>',
    '  <part id="P1">',
  );

  let trebleAt = 0;
  let bassAt = 0;
  for (const m of measures) {
    lines.push(`    <measure number="${m.index + 1}">`);
    lines.push(...attributes(m, fifths));
    for (const t of tempos) {
      if (t.q >= m.start && t.q < m.start + m.length) lines.push(...tempoDirection(t.bpm, t.q - m.start));
    }
    lines.push(...staffNotes(m.treble, treble, trebleAt, 1, 1, fifths));
    trebleAt += m.treble.length;
    // 高音譜走完，倒回小節開頭再寫低音譜
    lines.push('      <backup>', `        <duration>${m.length}</duration>`, '      </backup>');
    lines.push(...staffNotes(m.bass, bass, bassAt, 2, 2, fifths));
    bassAt += m.bass.length;
    lines.push('    </measure>');
  }

  lines.push('  </part>', '</score-partwise>', '');
  return lines.join('\n');
}

function clampFifths(fifths: number): number {
  if (!Number.isFinite(fifths)) return 0;
  return Math.max(-7, Math.min(7, Math.round(fifths)));
}

/** 調號給這個音名的升降（0 = 沒有） */
function keyAlter(letter: number, fifths: number): number {
  if (fifths > 0) return SHARP_LETTERS.indexOf(letter) < fifths ? 1 : 0;
  if (fifths < 0) return FLAT_LETTERS.indexOf(letter) < -fifths ? -1 : 0;
  return 0;
}

function accidentalName(acc: number): string | null {
  if (acc === 2) return 'double-sharp';
  if (acc === 1) return 'sharp';
  if (acc === 0) return 'natural';
  if (acc === -1) return 'flat';
  if (acc === -2) return 'flat-flat';
  return null;
}

function attributes(m: Measure, fifths: number): string[] {
  const first = m.index === 0;
  const inner: string[] = [];
  if (first) inner.push(`        <divisions>${Q_PER_BEAT}</divisions>`);
  if (first) inner.push('        <key>', `          <fifths>${fifths}</fifths>`, '        </key>');
  if (m.showMeter) {
    inner.push('        <time>', `          <beats>${m.num}</beats>`, `          <beat-type>${m.den}</beat-type>`, '        </time>');
  }
  if (first) {
    inner.push(
      '        <staves>2</staves>',
      '        <clef number="1">',
      '          <sign>G</sign>',
      '          <line>2</line>',
      '        </clef>',
      '        <clef number="2">',
      '          <sign>F</sign>',
      '          <line>4</line>',
      '        </clef>',
    );
  }
  if (!inner.length) return [];
  return ['      <attributes>', ...inner, '      </attributes>'];
}

function tempoDirection(bpm: number, offset: number): string[] {
  const lines = [
    '      <direction placement="above">',
    '        <direction-type>',
    '          <metronome>',
    '            <beat-unit>quarter</beat-unit>',
    `            <per-minute>${bpm}</per-minute>`,
    '          </metronome>',
    '        </direction-type>',
  ];
  if (offset > 0) lines.push(`        <offset>${offset}</offset>`);
  lines.push('        <staff>1</staff>', `        <sound tempo="${bpm}"/>`, '      </direction>');
  return lines;
}

/**
 * 一個譜表在這個小節的音符。all 是整首曲子這個譜表的事件（跨小節的連結線要看得到前後）。
 * at 是這個小節第一個事件在 all 裡的位置。
 */
function staffNotes(events: ScoreEvent[], all: ScoreEvent[], at: number, voice: number, staff: number, fifths: number): string[] {
  const lines: string[] = [];
  /** 這個小節已經印過的臨時記號：letter:octave → 升降 */
  const accState = new Map<string, number>();
  events.forEach((ev, i) => {
    const prev = at + i > 0 ? all[at + i - 1] : undefined;
    const next = at + i + 1 < all.length ? all[at + i + 1] : undefined;
    if (ev.pitches.length === 0) {
      lines.push(restNote(ev, voice, staff));
      return;
    }
    ev.pitches.forEach((pitch, pi) => {
      const tieStop = !!prev?.tie && prev.pitches.includes(pitch);
      const tieStart = ev.tie && !!next && next.pitches.includes(pitch);
      lines.push(pitchNote(ev, pitch, pi > 0, voice, staff, fifths, tieStart, tieStop, accState));
    });
  });
  return lines;
}

function restNote(ev: ScoreEvent, voice: number, staff: number): string {
  const bits = [ev.wholeRest ? '<rest measure="yes"/>' : '<rest/>', `<duration>${ev.dur}</duration>`, `<voice>${voice}</voice>`];
  // 整小節休止符用 measure="yes"，不要再標成附點二分之類的
  if (!ev.wholeRest) bits.push(...typeBits(ev.dur));
  bits.push(`<staff>${staff}</staff>`);
  return wrapNote(bits);
}

function pitchNote(
  ev: ScoreEvent,
  pitch: number,
  chord: boolean,
  voice: number,
  staff: number,
  fifths: number,
  tieStart: boolean,
  tieStop: boolean,
  accState: Map<string, number>,
): string {
  const { letter, acc, octave } = spell(pitch, fifths);
  const bits: string[] = [];
  if (chord) bits.push('<chord/>');
  bits.push('<pitch>', `  <step>${STEPS[letter]}</step>`);
  if (acc !== 0) bits.push(`  <alter>${acc}</alter>`);
  bits.push(`  <octave>${octave}</octave>`, '</pitch>', `<duration>${ev.dur}</duration>`);
  if (tieStop) bits.push('<tie type="stop"/>');
  if (tieStart) bits.push('<tie type="start"/>');
  bits.push(`<voice>${voice}</voice>`, ...typeBits(ev.dur));
  const id = `${letter}:${octave}`;
  const prevAcc = accState.get(id) ?? keyAlter(letter, fifths);
  accState.set(id, acc);
  if (acc !== prevAcc) {
    const name = accidentalName(acc);
    if (name) bits.push(`<accidental>${name}</accidental>`);
  }
  bits.push(`<staff>${staff}</staff>`);
  if (tieStart || tieStop) {
    bits.push('<notations>');
    if (tieStop) bits.push('  <tied type="stop"/>');
    if (tieStart) bits.push('  <tied type="start"/>');
    bits.push('</notations>');
  }
  return wrapNote(bits);
}

function typeBits(dur: number): string[] {
  const d = DURATIONS[dur];
  if (!d) return [];
  const bits = [`<type>${TYPE_OF[d.code]}</type>`];
  for (let i = 0; i < d.dots; i++) bits.push('<dot/>');
  return bits;
}

function wrapNote(bits: string[]): string {
  return ['      <note>', ...bits.map((b) => `        ${b}`), '      </note>'].join('\n');
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
