import { stringInstrument, type InstrumentId, type StringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Note } from '@arpeglow/midi-core/note'; // pragma: allowlist secret
import { buildScore, DURATIONS, Q_PER_BEAT, quantizeNote, spell, type Measure, type ScoreEvent } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import type { Timing } from '@arpeglow/midi-core/timing'; // pragma: allowlist secret
import { getMessages } from '@arpeglow/midi-core/i18n';
import { fingerNotes, type FingeredSpot } from './instrumentNotes';
import { scoreExportMessages } from './scoreExport.messages';

/**
 * 把全譜正在顯示的音符匯出成 MusicXML 3.1（score-partwise）。
 * 左右手、十六分音符量化、休止符與連結線都走 buildScore（裡面用 splitHands），
 * 所以檔案和畫面上的譜是同一份。這個模組不碰 DOM。
 *
 * 吉他、烏克麗麗：notes 是編給這把琴的音（練習畫面上那一份），寫成一個 part、兩個譜表：
 * 第 1 譜表五線譜（吉他用高音譜號低八度，烏克麗麗用一般高音譜號），第 2 譜表 TAB，
 * 每個音標弦與品，指法和 TAB 捲軸相同（instrumentNotes.ts 的 fingerNotes）；
 * 按弦的音另外寫 <fingering>（程式推算的左手手指 1–4，空弦不寫）。
 */

/** MusicXML 的 midi-program 從 1 起算（GM 音色 + 1），和 midiExport.ts 的 STRING_TRACK 對應 */
const PART_OF: Record<InstrumentId, { name: string; program: number }> = {
  piano: { name: 'Piano', program: 1 },
  guitar: { name: 'Guitar', program: 26 },
  ukulele: { name: 'Ukulele', program: 25 },
};

const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** 調號升記號的順序：F C G D A E B（letter index） */
const SHARP_LETTERS = [3, 0, 4, 1, 5, 2, 6];
/** 調號降記號的順序：B E A D G C F */
const FLAT_LETTERS = [6, 2, 5, 1, 4, 0, 3];
const TYPE_OF: Record<string, string> = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th' };

/** 曲名做檔名；空的、或清掉不能用在檔名的字之後變空，就用預設 */
export function musicXmlFilename(title?: string): string {
  const base = (title ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 100);
  return `${base || getMessages(scoreExportMessages).untitledFile}.musicxml`;
}

/** TAB 譜表上的音：每個事件的每個音高對到哪根弦、第幾品（找不到指法的音不在裡面） */
interface Tab {
  inst: StringInstrument;
  spots: Map<ScoreEvent, Map<number, FingeredSpot>>;
}

/** open：空弦音高（烏克麗麗低音 G），TAB 的弦與品、譜表上寫的定弦都照它；不給是標準定弦 */
export function scoreToMusicXml(notes: Note[], timing: Timing, title?: string, instrument: InstrumentId = 'piano', open?: readonly number[]): string {
  const inst = stringInstrument(instrument, open);
  const part = PART_OF[instrument];
  const measures = buildScore(notes, timing, { oneStaff: !!inst });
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
    `      <part-name>${part.name}</part-name>`,
    '      <score-instrument id="P1-I1">',
    `        <instrument-name>${part.name}</instrument-name>`,
    '      </score-instrument>',
    '      <midi-instrument id="P1-I1">',
    '        <midi-channel>1</midi-channel>',
    `        <midi-program>${part.program}</midi-program>`,
    '      </midi-instrument>',
    '    </score-part>',
    '  </part-list>',
    '  <part id="P1">',
  );

  const tab: Tab | null = inst ? { inst, spots: tabSpots(notes, timing, inst, treble) } : null;
  let trebleAt = 0;
  let bassAt = 0;
  for (const m of measures) {
    lines.push(`    <measure number="${m.index + 1}">`);
    lines.push(...attributes(m, fifths, inst));
    for (const t of tempos) {
      if (t.q >= m.start && t.q < m.start + m.length) lines.push(...tempoDirection(t.bpm, t.q - m.start));
    }
    lines.push(...staffNotes(m.treble, treble, trebleAt, 1, 1, fifths));
    // 高音譜走完，倒回小節開頭再寫低音譜（弦樂器：同一串音再寫一次在 TAB 譜表）
    lines.push('      <backup>', `        <duration>${m.length}</duration>`, '      </backup>');
    if (tab) lines.push(...staffNotes(m.treble, treble, trebleAt, 2, 2, fifths, tab));
    else lines.push(...staffNotes(m.bass, bass, bassAt, 2, 2, fifths));
    trebleAt += m.treble.length;
    bassAt += m.bass.length;
    lines.push('    </measure>');
  }

  lines.push('  </part>', '</score-partwise>', '');
  return lines.join('\n');
}

/**
 * 每個事件的音對到的弦與品。fingerNotes 以 Note 為單位，樂譜事件只有音高，
 * 所以用「量化後的開始位置 + 音高」對回去；被連結線拆開的後半段沿用前一段的位置。
 */
function tabSpots(notes: Note[], timing: Timing, inst: StringInstrument, events: ScoreEvent[]): Map<ScoreEvent, Map<number, FingeredSpot>> {
  const byKey = new Map<string, FingeredSpot>();
  for (const [n, spot] of fingerNotes(notes, inst.id, inst.open)) {
    const key = `${quantizeNote(n, timing).start}:${n.pitch}`;
    if (!byKey.has(key)) byKey.set(key, spot);
  }
  const out = new Map<ScoreEvent, Map<number, FingeredSpot>>();
  let prev: ScoreEvent | undefined;
  for (const ev of events) {
    const spots = new Map<number, FingeredSpot>();
    for (const pitch of ev.pitches) {
      const tied = prev?.tie && prev.pitches.includes(pitch) ? out.get(prev)?.get(pitch) : undefined;
      const spot = tied ?? byKey.get(`${ev.start}:${pitch}`);
      if (spot) spots.set(pitch, spot);
    }
    out.set(ev, spots);
    prev = ev;
  }
  return out;
}

/** MusicXML 的弦號：1 = 最高（TAB 最上面那條線）。instrument.ts 的 open[0] 是 TAB 最下面那條 */
function stringNumber(inst: StringInstrument, index: number): number {
  return inst.open.length - index;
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

function attributes(m: Measure, fifths: number, inst: StringInstrument | null): string[] {
  const first = m.index === 0;
  const inner: string[] = [];
  if (first) inner.push(`        <divisions>${Q_PER_BEAT}</divisions>`);
  if (first) inner.push('        <key>', `          <fifths>${fifths}</fifths>`, '        </key>');
  if (m.showMeter) {
    inner.push('        <time>', `          <beats>${m.num}</beats>`, `          <beat-type>${m.den}</beat-type>`, '        </time>');
  }
  if (first && inst) {
    inner.push('        <staves>2</staves>', '        <clef number="1">', '          <sign>G</sign>', '          <line>2</line>');
    // 吉他記譜比實際音高高八度：高音譜號下面標 8（音高照實際寫）；烏克麗麗照寫
    if (inst.id === 'guitar') inner.push('          <clef-octave-change>-1</clef-octave-change>');
    inner.push('        </clef>', '        <clef number="2">', '          <sign>TAB</sign>', '          <line>5</line>', '        </clef>');
    inner.push('        <staff-details number="2">', `          <staff-lines>${inst.open.length}</staff-lines>`);
    // staff-tuning 的 line 1 是最下面那條線 = open[0]
    inst.open.forEach((pitch, i) => {
      const { letter, acc, octave } = spell(pitch, 0);
      inner.push(`          <staff-tuning line="${i + 1}">`, `            <tuning-step>${STEPS[letter]}</tuning-step>`);
      if (acc !== 0) inner.push(`            <tuning-alter>${acc}</tuning-alter>`);
      inner.push(`            <tuning-octave>${octave}</tuning-octave>`, '          </staff-tuning>');
    });
    inner.push('        </staff-details>');
  } else if (first) {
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
function staffNotes(events: ScoreEvent[], all: ScoreEvent[], at: number, voice: number, staff: number, fifths: number, tab?: Tab): string[] {
  const lines: string[] = [];
  /** 這個小節已經印過的臨時記號：letter:octave → 升降 */
  const accState = new Map<string, number>();
  events.forEach((ev, i) => {
    const prev = at + i > 0 ? all[at + i - 1] : undefined;
    const next = at + i + 1 < all.length ? all[at + i + 1] : undefined;
    // TAB 只寫找得到指法的音；一個都沒有就當休止符
    const spots = tab?.spots.get(ev);
    const pitches = spots ? ev.pitches.filter((p) => spots.has(p)) : ev.pitches;
    if (pitches.length === 0) {
      lines.push(restNote(ev, voice, staff));
      return;
    }
    pitches.forEach((pitch, pi) => {
      const tieStop = !!prev?.tie && prev.pitches.includes(pitch);
      const tieStart = ev.tie && !!next && next.pitches.includes(pitch);
      const spot = spots?.get(pitch);
      const technical = spot && tab ? { string: stringNumber(tab.inst, spot.string), fret: spot.fret, finger: spot.finger } : undefined;
      lines.push(pitchNote(ev, pitch, pi > 0, voice, staff, fifths, tieStart, tieStop, accState, technical));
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
  /** TAB 譜表的音：弦號（1 = 最高）、品與手指（0 = 空弦，不寫）；TAB 上不印臨時記號 */
  technical?: { string: number; fret: number; finger: number },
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
  if (acc !== prevAcc && !technical) {
    const name = accidentalName(acc);
    if (name) bits.push(`<accidental>${name}</accidental>`);
  }
  bits.push(`<staff>${staff}</staff>`);
  if (tieStart || tieStop || technical) {
    bits.push('<notations>');
    if (tieStop) bits.push('  <tied type="stop"/>');
    if (tieStart) bits.push('  <tied type="start"/>');
    if (technical) {
      bits.push('  <technical>');
      if (technical.finger > 0) bits.push(`    <fingering>${technical.finger}</fingering>`);
      bits.push(`    <string>${technical.string}</string>`, `    <fret>${technical.fret}</fret>`, '  </technical>');
    }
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
