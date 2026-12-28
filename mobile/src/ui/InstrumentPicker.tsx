/** 你彈什麼？鋼琴 / 吉他 / 烏克麗麗：整個 App 的模式跟著換，記在這台裝置上 */
import { INSTRUMENT_PROFILES } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../i18n';
import { setInstrument, useInstrument } from '../instrumentMode';
import { Segmented } from './controls';
import { uiMessages } from './messages';
import { accentFor } from './theme';

export function InstrumentPicker() {
  const { profile } = useInstrument();
  const t = useMessages(uiMessages);
  const options = INSTRUMENT_PROFILES.map((p) => ({ id: p.id, label: `${p.icon} ${instrumentName(p.id)}` }));
  return <Segmented label={t.whatDoYouPlay} options={options} value={profile.id as (typeof options)[number]['id']} onChange={setInstrument} accent={accentFor(profile.mode === 'chords')} />;
}
