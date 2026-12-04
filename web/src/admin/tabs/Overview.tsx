import { useState, type ReactNode } from 'react';
import { adminApi } from '../api';
import { ErrorBox, fmtTime, useLoad } from '../ui';
import type { CacheResponse } from '../types';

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

export function Overview() {
  const [days, setDays] = useState(30);
  const stats = useLoad(() => adminApi.stats(days, tz), [days]);
  const cache = useLoad(() => adminApi.cache(), []);
  const s = stats.data;

  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>總覽</h2>
        <div className="adm-row">
          <select className="adm-input" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="統計期間">
            {[7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>
                最近 {d} 天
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
        </div>
      </div>

      <div className="adm-cards">
        {s && (
          <>
            <Stat label="今日訪客" value={s.totals.visitors_today} />
            <Stat label="累計訪客" value={s.totals.visitors_all_time} />
            <Stat label="今日搜尋" value={s.totals.searches_today} />
            <Stat label="今日實際呼叫 YouTube（依事件）" value={s.totals.youtube_search_calls_quota_day} />
          </>
        )}
        {cache.data && <QuotaCard quota={cache.data.quota} />}
        {cache.data?.cache && (
          <Stat
            label="搜尋快取"
            value={cache.data.cache.live_entries}
            sub={`共 ${cache.data.cache.entries} 筆 · 命中 ${cache.data.cache.hits} 次 · ${cache.data.cache.table_size}`}
          />
        )}
      </div>
      <ErrorBox>{stats.error && `統計：${stats.error}`}</ErrorBox>
      <ErrorBox>{cache.error && `配額：${cache.error}`}</ErrorBox>
      {stats.loading && !s && <div className="adm-muted">載入中…</div>}

      {s && (
        <>
          <p className="adm-muted adm-small">
            產生時間 {fmtTime(s.totals.generated_at)} · 依 {s.timezone} 切日
          </p>
          <div className="adm-grid2">
            <section className="adm-panel">
              <h3>熱門關鍵字</h3>
              <SimpleTable
                head={['關鍵字', '次數', '人數', '最後搜尋']}
                rows={s.topQueries.map((q) => [q.query, q.count, q.visitors, fmtTime(q.last_searched_at)])}
              />
            </section>
            <section className="adm-panel">
              <h3>沒有結果的關鍵字</h3>
              <SimpleTable head={['關鍵字', '次數']} rows={s.zeroResultQueries.map((q) => [q.query, q.count])} />
            </section>
            <section className="adm-panel">
              <h3>最常被點選的影片</h3>
              <SimpleTable
                head={['影片', '點選']}
                rows={s.topVideos.map((v) => [
                  <a key={v.video_id} href={`https://www.youtube.com/watch?v=${v.video_id}`} target="_blank" rel="noreferrer">
                    {v.title ?? v.video_id}
                  </a>,
                  v.selects,
                ])}
              />
            </section>
            <section className="adm-panel">
              <h3>每日統計</h3>
              <SimpleTable
                head={['日期', '訪客', '瀏覽', '搜尋', '選影片', '點連結']}
                rows={s.daily.map((d) => [d.date, d.visitors, d.page_views, d.searches, d.video_selects, d.link_clicks])}
              />
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="adm-stat">
      <div className="adm-stat-label">{label}</div>
      <div className="adm-stat-value">{typeof value === 'number' ? value.toLocaleString() : value}</div>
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
