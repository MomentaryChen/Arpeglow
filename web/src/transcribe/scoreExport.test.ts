import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from '@arpeglow/midi-core/note'; // pragma: allowlist secret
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
