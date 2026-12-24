import type { DynamicsReport, DynHand, DynSpot, Evenness } from '@arpeglow/midi-core/dynamics';
import './dynamics.css';

const HAND: Record<DynHand, string> = { right: '右手', left: '左手' };
const EVEN: Record<Evenness, string> = { even: '很平均', fair: '還算平均', uneven: '忽大忽小' };
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const spotBars = ([a, b]: DynSpot['bars']) => (a === b ? `第 ${a} 小節` : `第 ${a}–${b} 小節`);

/** 練完的力度回饋：只供參考，不影響成績。只有接上的琴送來力度時才有（dynamics.ts） */
export function DynamicsSummary({ report: r, guessed, onBars }: { report: DynamicsReport; guessed: boolean; onBars: (range: { start: number; end: number }) => void }) {
  if (r.kind === 'fixed')
    return (
      <section className="dyn" aria-label="力度" data-testid="dynamics" data-kind="fixed">
        <h3>力度</h3>
        <p className="muted">
          這台琴每個音送來的力度都是 {r.velocity}，看來沒有回報彈得多用力，所以這裡沒有力度回饋。有些琴可以在琴上的觸鍵（Touch）設定打開。
        </p>
      </section>
    );

  const { overall, balance } = r;
  return (
    <section className="dyn" aria-label="力度" data-testid="dynamics" data-kind="ok" data-compared={r.compared ? '1' : '0'}>
      <h3>力度</h3>
      <dl>
        <div>
          <dt>整體</dt>
          <dd>
            {overall ? { louder: '比原曲大聲', softer: '比原曲小聲', same: '跟原曲差不多' }[overall.verdict] : `大約 ${r.level}`}
            <small>{overall ? `你 ${r.level}，原曲 ${overall.score}` : '最大是 127'}</small>
          </dd>
        </div>
        {r.evenness.map((e) => (
          <div key={e.hand}>
            <dt>{HAND[e.hand]}平均度</dt>
            <dd>
              {EVEN[e.verdict]}
              <small>前後的音大約差 {e.spread}</small>
            </dd>
          </div>
        ))}
        {balance && (
          <div>
            <dt>兩手</dt>
            <dd>
              {balance.verdict === 'same' ? '差不多大聲' : `${HAND[balance.verdict]}比較大聲`}
              <small>
                右手比左手 {signed(balance.diff)}
                {balance.score !== null && `，原曲 ${signed(balance.score)}`}
              </small>
            </dd>
          </div>
        )}
      </dl>
      {r.spots.length > 0 && (
        <div className="dyn-spots">
          <p>{r.compared ? '強弱跟原曲不一樣' : '跟其他地方不一樣'}的小節（點一下就循環那裡）</p>
          <ul>
            {r.spots.map((s) => (
              <li key={s.start}>
                <button type="button" onClick={() => onBars(s)}>
                  {spotBars(s.bars)} {s.diff > 0 ? '比較大聲' : '比較小聲'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted">
        {!r.compared && (guessed ? '轉譜的力度是估的，所以沒有跟原曲比。' : '這首 MIDI 檔沒有明顯的強弱，所以沒有跟原曲比。')}
        {r.evenness.length > 0 && '刻意彈的重音也會算進平均度。'}
        每台琴的觸鍵不同，數字只供參考，不影響成績。
      </p>
    </section>
  );
}
