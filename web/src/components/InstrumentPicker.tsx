import { INSTRUMENT_PROFILES, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { InstrumentIcon } from './InstrumentIcon';

/**
 * 第一次來的人在首頁上方看到的「你彈什麼？」。不擋畫面：不選、按「先不用」都維持鋼琴與原本的首頁。
 * 選過一次（包含按「先不用」）就不再出現，之後從右上角的樂器切換更換。
 */
export function InstrumentPicker({ onSelect }: { onSelect: (id: ProfileId) => void }) {
  return (
    <section className="inst-pick" aria-labelledby="inst-pick-title">
      <div className="inst-pick-text">
        <h2 id="inst-pick-title">你彈什麼？</h2>
        <p>整個網站會換成適合這個樂器的練法，之後可以從右上角更換。</p>
      </div>
      <div className="inst-pick-choices">
        {INSTRUMENT_PROFILES.map((p) => (
          <button key={p.id} type="button" className="inst-chip" data-score-inst={p.id} onClick={() => onSelect(p.id)}>
            <InstrumentIcon id={p.id} fallback={p.icon} />
            {p.label}
          </button>
        ))}
        <button type="button" className="inst-pick-skip" onClick={() => onSelect('piano')}>
          先不用
        </button>
      </div>
    </section>
  );
}
