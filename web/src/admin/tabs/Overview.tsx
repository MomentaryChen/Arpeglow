import { useMemo, useState, type ReactNode } from 'react';
import { adminApi } from '../api';
import { ErrorBox, PageHeader, decodeHtml, Section, fmtTime, useLoad, ytThumb } from '../ui';
import type { CacheResponse, StatsInstrument } from '../types';
import { getProfile } from '@arpeglow/midi-core/instrumentProfiles';
import type { Tab } from '../nav';
import { BarChart, RankList, Sparkline, fillDays } from '../charts';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function QuotaCard({ quota }: { quota: CacheResponse['quota'] }) {
  const pct = quota.budget > 0 ? Math.min(100, Math.round((quota.used / quota.budget) * 100)) : 0;
  const h = Math.floor(quota.resetsInSec / 3600);
  const m = Math.floor((quota.resetsInSec % 3600) / 60);
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">今日 YouTube 搜尋（太平洋時間 {quota.day}）</div>
      <div className="adm-stat-value">
        {quota.used}
        <small> / {quota.budget > 0 ? quota.budget : '不限'}</small>
      </div>
      {quota.budget > 0 && (
        <div className="adm-bar" aria-hidden>
          <div style={{ width: `${pct}%` }} className={pct >= 90 ? 'warn' : ''} />
        </div>
      )}
      <div className="adm-small adm-muted">
        {quota.exhausted ? <span className="adm-bad">YouTube 回報配額已用完 · </span> : null}
        {h} 小時 {m} 分後重置
      </div>
    </div>
  );
}

const METRICS = [
  ['visitors', '訪客'],
  ['page_views', '瀏覽'],
  ['searches', '搜尋'],
  ['video_selects', '選影片'],
  ['link_clicks', '點連結'],
] as const;
type Metric = (typeof METRICS)[number][0];

const INSTRUMENTS: StatsInstrument[] = ['piano', 'guitar', 'ukulele'];

/** 關鍵字是用哪個樂器搜的；加這個欄位以前的紀錄沒有樂器 */
export const instrumentLabel = (id: StatsInstrument | null) => (id ? (getProfile(id)?.label ?? id) : '未記錄');

/** 某個時區的「今天」，YYYY-MM-DD */
function dayIn(timeZone: string, offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function Overview({ onGo, openReports }: { onGo: (t: Tab) => void; openReports: number | null }) {
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState<Metric>('visitors');
  const [instrument, setInstrument] = useState<StatsInstrument | null>(null);
  const stats = useLoad(() => adminApi.stats(days, tz, instrument), [days, instrument]);
  const cache = useLoad(() => adminApi.cache(), []);
  const s = stats.data;

  const daily = useMemo(
    () =>
      s ? fillDays(s.daily, (date) => ({ date, visitors: 0, page_views: 0, searches: 0, video_selects: 0, link_clicks: 0 })) : [],
    [s],
  );
  const series = (k: Metric) => daily.map((d) => d[k]);
  const sum = (k: Metric) => daily.reduce((a, d) => a + d[k], 0);
  const yesterday = s ? daily.find((d) => d.date === dayIn(s.timezone, -1)) : undefined;
  const metricLabel = METRICS.find(([k]) => k === metric)![1];

  return (
    <div className="adm-stack">
      <PageHeader tab="overview">
        <select className="adm-input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="統計期間">
          {[7, 30, 90, 365].map((d) => (
            <option key={d} value={d}>
              最近 {d} 天
            </option>
          ))}
        </select>
        <select
          className="adm-input"
          value={instrument ?? ''}
          onChange={(e) => setInstrument((e.target.value || null) as StatsInstrument | null)}
          aria-label="關鍵字的樂器"
        >
          <option value="">全部樂器</option>
          {INSTRUMENTS.map((id) => (
            <option key={id} value={id}>
              {instrumentLabel(id)}
            </option>
          ))}
        </select>
        <button
          className="adm-btn"
          onClick={() => {
            void stats.reload();
            void cache.reload();
          }}
        >
          重新整理
        </button>
      </PageHeader>

      <div className="adm-cards">
        {s && (
          <>
            <Stat
              label="今日訪客"
              value={s.totals.visitors_today}
              delta={yesterday ? s.totals.visitors_today - yesterday.visitors : undefined}
              spark={series('visitors')}
            />
            <Stat
              label="今日搜尋"
              value={s.totals.searches_today}
              delta={yesterday ? s.totals.searches_today - yesterday.searches : undefined}
              spark={series('searches')}
            />
            <Stat label={`最近 ${days} 天瀏覽`} value={sum('page_views')} spark={series('page_views')} />
            <Stat label="累計訪客" value={s.totals.visitors_all_time} sub={`今日呼叫 YouTube ${s.totals.youtube_search_calls_quota_day} 次（依事件）`} />
          </>
        )}
        {cache.data && <QuotaCard quota={cache.data.quota} />}
        {openReports !== null && (
          <button type="button" className={`adm-stat adm-stat-link ${openReports > 0 ? 'attn' : ''}`} onClick={() => onGo('reports')}>
            <div className="adm-stat-label">待處理檢舉</div>
            <div className="adm-stat-value">{openReports}</div>
            <div className="adm-small adm-muted">{openReports > 0 ? '前往處理 →' : '目前沒有待處理的檢舉'}</div>
          </button>
        )}
        {cache.data?.cache && (
          <Stat
            label="搜尋快取"
            value={cache.data.cache.live_entries}
            sub={`共 ${cache.data.cache.entries} 筆 · 命中 ${cache.data.cache.hits.toLocaleString()} 次 · ${cache.data.cache.table_size}`}
          />
        )}
      </div>
      <ErrorBox>{stats.error && `統計：${stats.error}`}</ErrorBox>
      <ErrorBox>{cache.error && `配額：${cache.error}`}</ErrorBox>
      {stats.loading && !s && <div className="adm-muted">載入中…</div>}

      {s && (
        <>
          <Section
            title="📈 每日趨勢"
            hint={`依 ${s.timezone} 切日 · 產生時間 ${fmtTime(s.totals.generated_at)}`}
            actions={
              <div className="adm-pills" role="group" aria-label="指標">
                {METRICS.map(([k, label]) => (
                  <button key={k} className={metric === k ? 'active' : ''} aria-pressed={metric === k} onClick={() => setMetric(k)}>
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <BarChart data={daily.map((d) => ({ date: d.date, value: d[metric] }))} valueLabel={metricLabel} />
            <details className="adm-detail-table">
              <summary>顯示表格</summary>
              <SimpleTable
                head={['日期', '訪客', '瀏覽', '搜尋', '選影片', '點連結']}
                rows={[...daily].reverse().map((d) => [d.date, d.visitors, d.page_views, d.searches, d.video_selects, d.link_clicks])}
              />
            </details>
          </Section>

          <div className="adm-grid2">
            {/* 同一個關鍵字用不同樂器搜，會分成不同列 */}
            <Section title="🔥 熱門關鍵字" hint={`依搜尋次數 · ${instrument ? instrumentLabel(instrument) : '全部樂器'}`} count={s.topQueries.length}>
              <RankList
                items={s.topQueries}
                value={(q) => q.count}
                label={(q) => q.query}
                sub={(q) => `${instrumentLabel(q.instrument)} · ${q.visitors} 人 · 最後搜尋 ${fmtTime(q.last_searched_at)}`}
              />
            </Section>
            <Section
              title="🕳️ 沒有結果的關鍵字"
              hint={`可以考慮加入精選或檢查拼字 · ${instrument ? instrumentLabel(instrument) : '全部樂器'}`}
              count={s.zeroResultQueries.length}
            >
              <RankList
                items={s.zeroResultQueries}
                value={(q) => q.count}
                label={(q) => q.query}
                sub={(q) => instrumentLabel(q.instrument)}
                empty="每個關鍵字都有結果 🎉"
              />
            </Section>
          </div>

          <Section title="🎬 最常被點選的影片" hint={`最近 ${days} 天`} count={s.topVideos.length} panel={false}>
            {s.topVideos.length === 0 ? (
              <div className="adm-empty adm-panel">沒有資料</div>
            ) : (
              <ul className="adm-tiles">
                {s.topVideos.map((v, i) => (
                  <li key={v.video_id}>
                    <a className="adm-tile" href={`https://www.youtube.com/watch?v=${v.video_id}`} target="_blank" rel="noreferrer">
                      <div className="adm-tile-thumb">
                        <img src={ytThumb(v.video_id)} alt="" loading="lazy" />
                        <span className="adm-tile-badge">#{i + 1}</span>
                      </div>
                      <div className="adm-tile-title">{v.title ? decodeHtml(v.title) : v.video_id}</div>
                      <div className="adm-tile-sub">{v.selects.toLocaleString()} 次點選</div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, delta, spark }: { label: string; value: number | string; sub?: string; delta?: number; spark?: number[] }) {
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">{label}</div>
      <div className="adm-stat-main">
        <div className="adm-stat-value">{typeof value === 'number' ? value.toLocaleString() : value}</div>
        {spark && <Sparkline values={spark} label={`${label}趨勢`} />}
      </div>
      {delta !== undefined && (
        <div className={`adm-small adm-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '—'} {Math.abs(delta).toLocaleString()} <span className="adm-muted">比昨天</span>
        </div>
      )}
      {sub && <div className="adm-small adm-muted">{sub}</div>}
    </div>
  );
}

export function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return <div className="adm-empty">沒有資料</div>;
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={typeof c === 'number' ? 'num' : ''}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
