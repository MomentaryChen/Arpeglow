/**
 * e2e 用的很密的 MIDI：140 BPM、每 16 分音符一組 4–6 音的和弦，兩隻手都有，長音和短音混在一起。
 * 共 2560 個 16 分音符、約 12,800 個音，4:35。
 */
import ToneMidi from '@tonejs/midi';
const { Midi } = ToneMidi;

export function denseMidi(): Buffer {
  const midi = new Midi();
  const track = midi.addTrack();
  const step = 60 / 140 / 4;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16 * 4 * 40; i++) {
    const t = i * step;
    const count = 4 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k++) {
      const pitch = 28 + Math.floor(rand() * 72);
      const dur = step * (1 + Math.floor(rand() * 8));
      track.addNote({ midi: pitch, time: t, duration: dur, velocity: 0.5 + rand() * 0.5 });
    }
  }
  return Buffer.from(midi.toArray());
}
