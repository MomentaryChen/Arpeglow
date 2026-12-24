/** 每個小練習共用的外框與結果 */
import type { ReactNode } from 'react';
import type { DrillResult } from '@arpeglow/midi-core/drillRecords';
import { Link } from '../router';

export const drillHref = (drill: string, level: string) => `/drills?d=${drill}&l=${level}`;

/** 端對端測試用（只有開發模式）：網址帶 ?drillquick 時認音只有 5 題；打拍子只有一題、拍一遍、120 BPM */
export const quickDrill = () => import.meta.env.DEV && new URLSearchParams(location.search).has('drillquick');

/** 每個小練習的頁面都收這些 */
export interface DrillNav {
  /** 下一級的連結；已經是最後一級是 null */
  next: { href: string; label: string } | null;
}

export const secText = (ms: number) => `${(ms / 1000).toFixed(1)} 秒`;

export function DrillFrame({ drill, title, level, progress, children }: { drill: string; title: string; level: string; progress?: string; children: ReactNode }) {
  return (
    <section className="drill" data-testid={`drill-${drill}`}>
      <p className="drill-crumb">
        <Link to="/drills">← 小練習</Link>
      </p>
      <header className="drill-head">
        <h1>
          {title}
          <small>{level}</small>
        </h1>
        {progress && (
          <p className="drill-progress" data-testid="drill-progress">
            {progress}
          </p>
        )}
      </header>
      {children}
    </section>
  );
}

/** 這一次跟以前的最佳比 */
export interface BestInfo {
  newBest: boolean;
  previous: DrillResult | undefined;
}

export function DrillDone({
  score,
  best,
  stats,
  advice,
  note,
  children,
  onAgain,
  next,
}: {
  score: number;
  best: BestInfo;
  stats: { label: string; value: string }[];
  /** 接下來該做什麼 */
  advice: string;
  /** 例如「螢幕鍵盤是試玩」 */
  note?: string;
  children?: ReactNode;
  onAgain: () => void;
  next: DrillNav['next'];
}) {
  const { newBest, previous } = best;
  const goNext = next !== null && score >= 85;
  return (
    <div className="drill-done" data-testid="drill-result">
      <p className="drill-score">
        <strong data-testid="drill-score">{score}</strong>
        <span>分</span>
      </p>
      <p className="drill-best">
        {!previous ? '第一次練這一級，記下來了' : newBest ? `新的最佳成績！之前是 ${previous.score} 分` : `最佳 ${previous.score} 分`}
      </p>
      <dl className="drill-stats">
        {stats.map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>
      {children}
      <p className="drill-advice">{advice}</p>
      <div className="drill-actions">
        {/* 練得夠好就把「下一級」放在前面 */}
        {goNext && (
          <Link to={next.href} className="btn primary lg">
            下一級：{next.label}
          </Link>
        )}
        <button type="button" className={`btn lg${goNext ? '' : ' primary'}`} onClick={onAgain}>
          再練一次
        </button>
        <Link to="/drills" className="btn lg">
          換一個練習
        </Link>
      </div>
      {note && <p className="drill-note">{note}</p>}
    </div>
  );
}
