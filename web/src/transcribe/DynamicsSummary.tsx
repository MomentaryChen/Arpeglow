import type { DynamicsReport } from '@arpeglow/midi-core/dynamics';
import { useMessages } from '../i18n';
import { takeCompareMessages } from './takeCompare.messages';
import './dynamics.css';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** 練完的力度回饋：只供參考，不影響成績。只有接上的琴送來力度時才有（dynamics.ts） */
export function DynamicsSummary({ report: r, guessed, onBars }: { report: DynamicsReport; guessed: boolean; onBars: (range: { start: number; end: number }) => void }) {
  const t = useMessages(takeCompareMessages);
  if (r.kind === 'fixed')
    return (
      <section className="dyn" aria-label={t.dynamics} data-testid="dynamics" data-kind="fixed">
        <h3>{t.dynamics}</h3>
        <p className="muted">{t.fixed(r.velocity)}</p>
      </section>
    );

  const { overall, balance } = r;
  return (
    <section className="dyn" aria-label={t.dynamics} data-testid="dynamics" data-kind="ok" data-compared={r.compared ? '1' : '0'}>
      <h3>{t.dynamics}</h3>
      <dl>
        <div>
          <dt>{t.overall}</dt>
          <dd>
            {overall ? t.overallVerdict[overall.verdict] : t.about(r.level)}
            <small>{overall ? t.youAndSong(r.level, overall.score) : t.outOf}</small>
          </dd>
        </div>
        {r.evenness.map((e) => (
          <div key={e.hand}>
            <dt>{t.evenness[e.hand]}</dt>
            <dd>
              {t.evennessVerdict[e.verdict]}
              <small>{t.spread(e.spread)}</small>
            </dd>
          </div>
        ))}
        {balance && (
          <div>
            <dt>{t.balance}</dt>
            <dd>
              {t.balanceVerdict[balance.verdict]}
              <small>{t.balanceDiff(signed(balance.diff), balance.score === null ? null : signed(balance.score))}</small>
            </dd>
          </div>
        )}
      </dl>
      {r.spots.length > 0 && (
        <div className="dyn-spots">
          <p>{t.spots(r.compared)}</p>
          <ul>
            {r.spots.map((s) => (
              <li key={s.start}>
                <button type="button" onClick={() => onBars(s)}>
                  {t.spot(s.bars[0], s.bars[1], s.diff > 0)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="muted">{t.note(r.compared, guessed, r.evenness.length > 0)}</p>
    </section>
  );
}
