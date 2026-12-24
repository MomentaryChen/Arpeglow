import { useMemo, useState, type ReactNode } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import { ErrorBox, PageHeader, decodeHtml, Section, fmtTime, useLoad, ytThumb } from '../ui';
import type { CacheResponse, StatsInstrument } from '../types';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { getMessages } from '../../i18n';
import { formatNumber } from '../../format';
import type { Tab } from '../nav';
import { BarChart, RankList, Sparkline, fillDays } from '../charts';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function QuotaCard({ quota }: { quota: CacheResponse['quota'] }) {
  const t = useMessages(adminMessages);
  const pct = quota.budget > 0 ? Math.min(100, Math.round((quota.used / quota.budget) * 100)) : 0;
  const h = Math.floor(quota.resetsInSec / 3600);
  const m = Math.floor((quota.resetsInSec % 3600) / 60);
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">{t.quotaTitle(quota.day)}</div>
      <div className="adm-stat-value">
        {quota.used}
        <small> / {quota.budget > 0 ? quota.budget : t.unlimited}</small>
      </div>
      {quota.budget > 0 && (
        <div className="adm-bar" aria-hidden>
          <div style={{ width: `${pct}%` }} className={pct >= 90 ? 'warn' : ''} />
        </div>
      )}
      <div className="adm-small adm-muted">
        {quota.exhausted ? <span className="adm-bad">{t.quotaExhausted} · </span> : null}
        {t.quotaResets(h, m)}
      </div>
    </div>
  );
}

const METRICS = ['visitors', 'page_views', 'searches', 'video_selects', 'link_clicks'] as const;
type Metric = (typeof METRICS)[number];

const INSTRUMENTS: StatsInstrument[] = ['piano', 'guitar', 'ukulele'];

/** 關鍵字是用哪個樂器搜的；加這個欄位以前的紀錄沒有樂器 */
export const instrumentLabel = (id: StatsInstrument | null) => (id ? instrumentName(id) : getMessages(adminMessages).instrumentUnknown);

/** 某個時區的「今天」，YYYY-MM-DD */
function dayIn(timeZone: string, offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function Overview({ onGo, openReports }: { onGo: (t: Tab) => void; openReports: number | null }) {
  const t = useMessages(adminMessages);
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
  const keywordsOf = instrument ? instrumentLabel(instrument) : t.allInstruments;

  return (
    <div className="adm-stack">
      <PageHeader tab="overview">
        <select className="adm-input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t.period}>
          {[7, 30, 90, 365].map((d) => (
            <option key={d} value={d}>
              {t.lastDays(d)}
            </option>
          ))}
        </select>
        <select
          className="adm-input"
          value={instrument ?? ''}
          onChange={(e) => setInstrument((e.target.value || null) as StatsInstrument | null)}
          aria-label={t.keywordInstrument}
        >
          <option value="">{t.allInstruments}</option>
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
          {t.refresh}
        </button>
      </PageHeader>

      <div className="adm-cards">
        {s && (
          <>
            <Stat
              label={t.visitorsToday}
              value={s.totals.visitors_today}
              delta={yesterday ? s.totals.visitors_today - yesterday.visitors : undefined}
              spark={series('visitors')}
            />
            <Stat
              label={t.searchesToday}
              value={s.totals.searches_today}
              delta={yesterday ? s.totals.searches_today - yesterday.searches : undefined}
              spark={series('searches')}
            />
            <Stat label={t.viewsInDays(days)} value={sum('page_views')} spark={series('page_views')} />
            <Stat label={t.visitorsAllTime} value={s.totals.visitors_all_time} sub={t.youtubeCallsToday(s.totals.youtube_search_calls_quota_day)} />
          </>
        )}
        {cache.data && <QuotaCard quota={cache.data.quota} />}
        {openReports !== null && (
          <button type="button" className={`adm-stat adm-stat-link ${openReports > 0 ? 'attn' : ''}`} onClick={() => onGo('reports')}>
            <div className="adm-stat-label">{t.reportsWaiting}</div>
            <div className="adm-stat-value">{openReports}</div>
            <div className="adm-small adm-muted">{openReports > 0 ? t.reportsGo : t.reportsNone}</div>
          </button>
        )}
        {cache.data?.cache && (
          <Stat
            label={t.searchCache}
            value={cache.data.cache.live_entries}
            sub={t.searchCacheDetail(cache.data.cache.entries, cache.data.cache.hits, cache.data.cache.table_size)}
          />
        )}
      </div>
      <ErrorBox error={stats.error} wrap={t.statsError} />
      <ErrorBox error={cache.error} wrap={t.quotaError} />
      {stats.loading && !s && <div className="adm-muted">{t.loading}</div>}

      {s && (
        <>
          <Section
            title={t.dailyTrend}
            hint={t.dailyTrendHint(s.timezone, fmtTime(s.totals.generated_at))}
            actions={
              <div className="adm-pills" role="group" aria-label={t.metric}>
                {METRICS.map((k) => (
                  <button key={k} className={metric === k ? 'active' : ''} aria-pressed={metric === k} onClick={() => setMetric(k)}>
                    {t.metrics[k]}
                  </button>
                ))}
              </div>
            }
          >
            <BarChart data={daily.map((d) => ({ date: d.date, value: d[metric] }))} valueLabel={t.metrics[metric]} />
            <details className="adm-detail-table">
              <summary>{t.showTable}</summary>
              <SimpleTable
                head={[t.date, ...METRICS.map((k) => t.metrics[k])]}
                rows={[...daily].reverse().map((d) => [d.date, d.visitors, d.page_views, d.searches, d.video_selects, d.link_clicks])}
              />
            </details>
          </Section>

          <div className="adm-grid2">
            {/* 同一個關鍵字用不同樂器搜，會分成不同列 */}
            <Section title={t.topQueries} hint={t.topQueriesHint(keywordsOf)} count={s.topQueries.length}>
              <RankList
                items={s.topQueries}
                value={(q) => q.count}
                label={(q) => q.query}
                sub={(q) => t.topQueryDetail(instrumentLabel(q.instrument), q.visitors, fmtTime(q.last_searched_at))}
              />
            </Section>
            <Section
              title={t.zeroQueries}
              hint={t.zeroQueriesHint(keywordsOf)}
              count={s.zeroResultQueries.length}
            >
              <RankList
                items={s.zeroResultQueries}
                value={(q) => q.count}
                label={(q) => q.query}
                sub={(q) => instrumentLabel(q.instrument)}
                empty={t.zeroQueriesNone}
              />
            </Section>
          </div>

          <Section title={t.topVideos} hint={t.lastDays(days)} count={s.topVideos.length} panel={false}>
            {s.topVideos.length === 0 ? (
              <div className="adm-empty adm-panel">{t.noData}</div>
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
                      <div className="adm-tile-sub">{t.selects(v.selects)}</div>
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
  const t = useMessages(adminMessages);
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">{label}</div>
      <div className="adm-stat-main">
        <div className="adm-stat-value">{typeof value === 'number' ? formatNumber(value) : value}</div>
        {spark && <Sparkline values={spark} label={t.trendOf(label)} />}
      </div>
      {delta !== undefined && (
        <div className={`adm-small adm-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '—'} {formatNumber(Math.abs(delta))} <span className="adm-muted">{t.sinceYesterday}</span>
        </div>
      )}
      {sub && <div className="adm-small adm-muted">{sub}</div>}
    </div>
  );
}

export function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  const t = useMessages(adminMessages);
  if (rows.length === 0) return <div className="adm-empty">{t.noData}</div>;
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
