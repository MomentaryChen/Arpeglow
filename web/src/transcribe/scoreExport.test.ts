import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from '@arpeglow/midi-core/note'; // pragma: allowlist secret
import { GUITAR, UKULELE, type StringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { assumedTiming } from '@arpeglow/midi-core/timing'; // pragma: allowlist secret
import { musicXmlFilename, scoreToMusicXml } from './scoreExport.ts';

const note = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.8 });

describe('scoreToMusicXml', () => {
  test('C 大調四分音符音階：譜號、音名、八度、時值', () => {
    const notes = [60, 62, 64, 65, 67, 69, 71, 72].map((pitch, i) => note(pitch, i * 0.5));
    const xml = scoreToMusicXml(notes, assumedTiming(120), 'C major');
    assert.match(xml, /<score-partwise\b[^>]*version="3\.1"/);
    assert.match(xml, /<sign>G<\/sign>/);
    assert.match(xml, /<sign>F<\/sign>/);
    assert.match(xml, /<fifths>0<\/fifths>/);
    assert.match(xml, /<beats>4<\/beats>/);
    assert.match(xml, /<beat-type>4<\/beat-type>/);
    assert.match(xml, /<per-minute>120<\/per-minute>/);
    assert.match(xml, /<sound tempo="120"\/>/);
    const steps = [...xml.matchAll(/<step>([A-G])<\/step>\s*(?:<alter>-?\d+<\/alter>\s*)?<octave>(\d+)<\/octave>/g)].map((m) => m[1] + m[2]);
    assert.deepEqual(steps, ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5']);
    assert.equal((xml.match(/<type>quarter<\/type>/g) ?? []).length, 8);
    assert.equal((xml.match(/<duration>4<\/duration>/g) ?? []).length, 8);
    assert.equal((xml.match(/<measure /g) ?? []).length, 2);
  });

  test('雙手和弦：高音譜與低音譜，第二個音有 chord', () => {
    const xml = scoreToMusicXml([note(36, 0), note(48, 0), note(72, 0), note(76, 0)], assumedTiming(120));
    const [treble, bass] = xml.split('<backup>');
    assert.ok(bass, '低音譜在 backup 之後');
    assert.match(treble, /<sign>G<\/sign>/);
    assert.match(treble, /<sign>F<\/sign>/);
    assert.match(treble, /<step>C<\/step>\s*<octave>5<\/octave>\s*<\/pitch>\s*<duration>4<\/duration>/);
    assert.match(treble, /<step>E<\/step>\s*<octave>5<\/octave>/);
    const c5 = treble.indexOf('<octave>5</octave>');
    const trebleChord = treble.indexOf('<chord/>');
    const e5 = treble.indexOf('<step>E</step>');
    assert.ok(c5 !== -1 && trebleChord > c5 && e5 > trebleChord);
    assert.match(bass, /<step>C<\/step>\s*<octave>2<\/octave>[\s\S]*<chord\/>[\s\S]*<step>C<\/step>\s*<octave>3<\/octave>/);
    assert.match(bass, /<staff>2<\/staff>/);
    assert.match(bass, /<duration>4<\/duration>/);
  });

  test('曲名裡的 < 會跳脫', () => {
    const xml = scoreToMusicXml([note(60, 0)], assumedTiming(120), 'A < B');
    assert.match(xml, /<work-title>A &lt; B<\/work-title>/);
    assert.equal(xml.includes('A < B'), false);
  });

  test('拍號、調號、速度寫進檔案', () => {
    const timing = { ...assumedTiming(90), fifths: -1, meters: [{ beat: 0, num: 3, den: 4 }] };
    const xml = scoreToMusicXml([note(65, 0, 60 / 90)], timing, 'F');
    assert.match(xml, /<fifths>-1<\/fifths>/);
    assert.match(xml, /<beats>3<\/beats>\s*<beat-type>4<\/beat-type>/);
    assert.match(xml, /<per-minute>90<\/per-minute>/);
    assert.match(xml, /<sound tempo="90"\/>/);
  });
});

describe('musicXmlFilename', () => {
  test('用曲名，沒有曲名時用預設檔名', () => {
    assert.equal(musicXmlFilename('小星星'), '小星星.musicxml');
    assert.equal(musicXmlFilename(undefined), 'Arpeglow-樂譜.musicxml'); // pragma: allowlist secret
    assert.equal(musicXmlFilename('   '), 'Arpeglow-樂譜.musicxml'); // pragma: allowlist secret
    assert.equal(musicXmlFilename('<'), 'Arpeglow-樂譜.musicxml'); // pragma: allowlist secret
  });
});

const STEP_SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 第 2 譜表（TAB）上的音：音高、弦號、品 */
function tabNotes(xml: string): { pitch: number; string: number; fret: number }[] {
  return [...xml.matchAll(/<note>([\s\S]*?)<\/note>/g)]
    .map((m) => m[1])
    .filter((b) => b.includes('<staff>2</staff>') && b.includes('<pitch>'))
    .map((b) => {
      const step = /<step>([A-G])<\/step>/.exec(b)![1];
      const alter = Number(/<alter>(-?\d+)<\/alter>/.exec(b)?.[1] ?? 0);
      const octave = Number(/<octave>(\d+)<\/octave>/.exec(b)![1]);
      return {
        pitch: (octave + 1) * 12 + STEP_SEMI[step] + alter,
        string: Number(/<string>(\d+)<\/string>/.exec(b)![1]),
        fret: Number(/<fret>(\d+)<\/fret>/.exec(b)![1]),
      };
    });
}

/** 每個 TAB 音：那根弦的空弦音 + 品 = 音高（弦號 1 = 最高的那根） */
function assertTabMatches(xml: string, inst: StringInstrument, count: number) {
  const tab = tabNotes(xml);
  assert.equal(tab.length, count);
  for (const t of tab) {
    const open = inst.open[inst.open.length - t.string];
    assert.equal(open + t.fret, t.pitch, `string ${t.string} fret ${t.fret}`);
  }
}

describe('scoreToMusicXml：吉他、烏克麗麗', () => {
  const notes = [note(40, 0), note(52, 0), note(64, 0.5), note(66, 1), note(69, 1.5), note(57, 2, 2.5)];

  test('鋼琴不受影響：大譜表、沒有 TAB', () => {
    const xml = scoreToMusicXml(notes, assumedTiming(120), 'x', 'piano');
    assert.equal(xml, scoreToMusicXml(notes, assumedTiming(120), 'x'));
    assert.match(xml, /<part-name>Piano<\/part-name>/);
    assert.match(xml, /<midi-program>1<\/midi-program>/);
    assert.equal(xml.includes('TAB'), false);
    assert.equal(xml.includes('<technical>'), false);
  });

  test('吉他：音色、低八度高音譜號、6 線 TAB 與標準調弦', () => {
    const xml = scoreToMusicXml(notes, assumedTiming(120), 'x', 'guitar');
    assert.match(xml, /<part-name>Guitar<\/part-name>/);
    assert.match(xml, /<instrument-name>Guitar<\/instrument-name>/);
    assert.match(xml, /<midi-program>26<\/midi-program>/);
    assert.match(xml, /<clef number="1">\s*<sign>G<\/sign>\s*<line>2<\/line>\s*<clef-octave-change>-1<\/clef-octave-change>/);
    assert.match(xml, /<clef number="2">\s*<sign>TAB<\/sign>/);
    assert.equal(xml.includes('<sign>F</sign>'), false);
    assert.match(xml, /<staff-lines>6<\/staff-lines>/);
    const tuning = [...xml.matchAll(/<staff-tuning line="(\d)">\s*<tuning-step>([A-G])<\/tuning-step>\s*<tuning-octave>(\d)<\/tuning-octave>/g)].map((m) => m[1] + m[2] + m[3]);
    assert.deepEqual(tuning, ['1E2', '2A2', '3D3', '4G3', '5B3', '6E4']);
  });

  test('吉他：五線譜和 TAB 是同一串音，每個 TAB 音的弦和品對得上音高', () => {
    const xml = scoreToMusicXml(notes, assumedTiming(120), 'x', 'guitar');
    const staff1 = [...xml.matchAll(/<note>([\s\S]*?)<\/note>/g)].filter((m) => m[1].includes('<staff>1</staff>') && m[1].includes('<pitch>'));
    // 最後一個音跨小節，被連結線拆成兩段，TAB 上兩段都寫
    assert.equal(staff1.length, notes.length + 1);
    assertTabMatches(xml, GUITAR, notes.length + 1);
  });

  test('烏克麗麗：一般高音譜號、4 線 TAB（高音 G 調弦）', () => {
    const uke = [note(60, 0), note(64, 0.5), note(67, 1), note(72, 1.5)];
    const xml = scoreToMusicXml(uke, assumedTiming(120), 'x', 'ukulele');
    assert.match(xml, /<part-name>Ukulele<\/part-name>/);
    assert.match(xml, /<midi-program>25<\/midi-program>/);
    assert.equal(xml.includes('clef-octave-change'), false);
    assert.match(xml, /<staff-lines>4<\/staff-lines>/);
    const tuning = [...xml.matchAll(/<staff-tuning line="(\d)">\s*<tuning-step>([A-G])<\/tuning-step>\s*<tuning-octave>(\d)<\/tuning-octave>/g)].map((m) => m[1] + m[2] + m[3]);
    assert.deepEqual(tuning, ['1G4', '2C4', '3E4', '4A4']);
    assertTabMatches(xml, UKULELE, uke.length);
  });

  test('TAB 音寫上程式推算的手指：按弦的音 1–4，空弦不寫', () => {
    // 1 弦 E4 空弦、F4 1 品、G4 3 品：第 1 把位 0 1 3
    const run = [note(64, 0), note(65, 0.5), note(67, 1)];
    const xml = scoreToMusicXml(run, assumedTiming(120), 'x', 'guitar');
    const tab = [...xml.matchAll(/<note>([\s\S]*?)<\/note>/g)]
      .map((m) => m[1])
      .filter((b) => b.includes('<staff>2</staff>') && b.includes('<pitch>'))
      .map((b) => ({ fret: Number(/<fret>(\d+)<\/fret>/.exec(b)![1]), finger: /<fingering>(\d)<\/fingering>/.exec(b)?.[1] }));
    assert.deepEqual(tab, [
      { fret: 0, finger: undefined },
      { fret: 1, finger: '1' },
      { fret: 3, finger: '3' },
    ]);
    // 手指跟弦、品放在同一個 <technical> 裡
    assert.match(xml, /<technical>\s*<fingering>1<\/fingering>\s*<string>1<\/string>\s*<fret>1<\/fret>\s*<\/technical>/);
    // 鋼琴沒有
    assert.equal(scoreToMusicXml(run, assumedTiming(120), 'x', 'piano').includes('<fingering>'), false);
  });
});
