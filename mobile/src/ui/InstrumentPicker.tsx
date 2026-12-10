/** 你彈什麼？鋼琴 / 吉他 / 烏克麗麗：整個 App 的模式跟著換，記在這台裝置上 */
import { INSTRUMENT_PROFILES } from '@arpeglow/midi-core/instrumentProfiles';
import { setInstrument, useInstrument } from '../instrumentMode';
import { Segmented } from './controls';
import { accentFor } from './theme';

const OPTIONS = INSTRUMENT_PROFILES.map((p) => ({ id: p.id, label: `${p.icon} ${p.label}` }));

export function InstrumentPicker() {
  const { profile } = useInstrument();
  return <Segmented label="你彈什麼樂器" options={OPTIONS} value={profile.id as (typeof OPTIONS)[number]['id']} onChange={setInstrument} accent={accentFor(profile.mode === 'chords')} />;
}
