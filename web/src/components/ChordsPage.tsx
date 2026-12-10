import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';

/** /chords：和弦跟彈還在做，先放一頁說明，讓連結不會是 404 */
export function ChordsPage({ profile }: { profile: InstrumentProfile }) {
  return (
    <section className="chords-wip">
      <div className="chords-wip-icon" aria-hidden>
        🎸
      </div>
      <h1>和弦跟彈正在製作中</h1>
      <p>
        這裡之後會有{profile.mode === 'chords' ? profile.label : '吉他、烏克麗麗'}
        的和弦跟彈：示範曲〈小星星〉、貼上自己的和弦譜，跟著節拍換和弦。目前還不能用，做好之後就會出現在這一頁。
      </p>
      <p>在那之前，可以先用調音器把弦調準，或回首頁看看三個入門和弦的按法。</p>
      <div className="hero-actions">
        <Link to="/tuner" className="btn primary lg">
          打開調音器
        </Link>
        <Link to="/" className="btn lg">
          回首頁
        </Link>
      </div>
    </section>
  );
}
