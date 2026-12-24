import { INSTRUMENT_PROFILES, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../i18n';
import { shellMessages } from '../shell/messages';
import { InstrumentIcon } from './InstrumentIcon';

/**
 * 第一次來的人在首頁上方看到的「你彈什麼？」。不擋畫面：不選、按「先不用」都維持鋼琴與原本的首頁。
 * 選過一次（包含按「先不用」）就不再出現，之後從右上角的樂器切換更換。
 */
export function InstrumentPicker({ onSelect }: { onSelect: (id: ProfileId) => void }) {
  const t = useMessages(shellMessages);
  return (
    <section className="inst-pick" aria-labelledby="inst-pick-title">
      <div className="inst-pick-text">
        <h2 id="inst-pick-title">{t.pickTitle}</h2>
        <p>{t.pickText}</p>
      </div>
      <div className="inst-pick-choices">
        {INSTRUMENT_PROFILES.map((p) => (
          <button key={p.id} type="button" className="inst-chip" data-score-inst={p.id} onClick={() => onSelect(p.id)}>
            <InstrumentIcon id={p.id} fallback={p.icon} />
            {instrumentName(p.id)}
          </button>
        ))}
        <button type="button" className="inst-pick-skip" onClick={() => onSelect('piano')}>
          {t.pickSkip}
        </button>
      </div>
    </section>
  );
}
