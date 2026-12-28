/**
 * 入門課程的音符寫法 → 音符與 MIDI 檔。純邏輯。
 *
 * 寫法：`|` 分小節，小節裡用空白分開；`E4:1.5` 是一個音和它的拍數（四分音符是 1 拍），`C3+G3:4` 同時按，`r:1` 休止。
 * 每小節的拍數要剛好（弱起在前面補休止），course.test.ts 會檢查。
 */
import type { Midi } from '@tonejs/midi';
import type { NotesLesson } from './course';
import { LESSON_FILE_TITLES } from './courseFileTitles';
import { PPQ, STRING_TRACK } from './midiExport';
import { parseMidiBytes, type ParsedMidi } from './midiFile';

export interface CourseNote {
  pitch: number;
  /** 開始的拍（從曲子開頭算） */
  beat: number;
  beats: number;
}

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function pitchOf(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`course notation: bad note "${name}"`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** 一個聲部：音符，與每小節各有幾拍 */
export function parsePart(text: string): { notes: CourseNote[]; bars: number[] } {
  const notes: CourseNote[] = [];
  const bars: number[] = [];
  let beat = 0;
  for (const bar of text.split('|')) {
    const start = beat;
    for (const token of bar.trim().split(/\s+/)) {
      const [names, length] = token.split(':');
      const beats = Number(length);
      if (!(beats > 0)) throw new Error(`course notation: bad length "${token}"`);
      if (names !== 'r') for (const n of names.split('+')) notes.push({ pitch: pitchOf(n), beat, beats });
      beat += beats;
    }
    bars.push(beat - start);
  }
  return { notes, bars };
}

/** 音符之間留一點空隙，同一個音連續彈才分得開 */
const GATE = 0.92;

/**
 * 這一課的 MIDI 檔。不要改這裡寫出來的內容：雜湊是練習成績的 key。
 * 鋼琴分左右手兩軌（軌名寫明，trackHands.ts 認得出來）；吉他、烏克麗麗一軌。
 */
export function lessonMidiBytes(lesson: NotesLesson, MidiClass: typeof Midi): Uint8Array<ArrayBuffer> {
  const midi = new MidiClass();
  midi.header.name = LESSON_FILE_TITLES[lesson.id];
  midi.header.setTempo(lesson.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [lesson.beatsPerBar, 4], measures: 0 });
  midi.header.update();
  const add = (text: string | undefined, name: string, channel: number, program: number, velocity: number) => {
    if (!text) return;
    const track = midi.addTrack();
    track.name = name;
    track.channel = channel;
    track.instrument.number = program;
    for (const n of parsePart(text).notes)
      track.addNote({ midi: n.pitch, ticks: Math.round(n.beat * PPQ), durationTicks: Math.round(n.beats * PPQ * GATE), velocity });
  };
  if (lesson.instrument === 'piano') {
    add(lesson.right, 'Piano (right hand)', 0, 0, 0.75);
    add(lesson.left, 'Piano (left hand)', 1, 0, lesson.right ? 0.55 : 0.75);
  } else {
    const t = STRING_TRACK[lesson.instrument];
    add(lesson.right, t.name, 0, t.program, 0.75);
  }
  return new Uint8Array(midi.toArray());
}

/** 讀回來的樣子，跟使用者開檔案走同一條路。調號在解析之後補上（原因見 demoSong.ts 的 demoSong） */
export function lessonSong(lesson: NotesLesson, MidiClass: typeof Midi): { bytes: Uint8Array<ArrayBuffer>; parsed: ParsedMidi } {
  const bytes = lessonMidiBytes(lesson, MidiClass);
  const parsed = parseMidiBytes(bytes);
  return { bytes, parsed: { ...parsed, timing: { ...parsed.timing, fifths: lesson.fifths, keyAssumed: false } } };
}
