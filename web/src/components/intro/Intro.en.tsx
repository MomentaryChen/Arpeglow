import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { PianoIntro } from './PianoIntro.en';
import { StringIntro } from './StringIntro.en';
// 要在元件後面：蓋過示意圖用到的 chordPlay.css
import './intro.css';

export default function IntroContent({ name, profile }: { name: string; profile: InstrumentProfile }) {
  return profile.mode === 'chords' ? <StringIntro name={name} profile={profile} /> : <PianoIntro name={name} />;
}
