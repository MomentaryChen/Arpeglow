import { useState, type FormEvent } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import type { PurgeResult } from '../types';
import { PageHeader, ErrorBox, useConfirm, useLoad } from '../ui';
import { formatNumber } from '../../format';
import { QuotaCard } from './Overview';

export function CacheTab() {
  const t = useMessages(adminMessages);
  const data = useLoad(() => adminApi.cache(), []);
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [purged, setPurged] = useState<PurgeResult | null>(null);

  async function purge(query?: string) {
    const ok = await confirm(
      query
        ? {
            title: t.purgeOneTitle,
            message: t.purgeOneConfirm(query),
            confirmLabel: t.purge,
            danger: true,
          }
        : {
            title: t.purgeAllTitle,
            message: t.purgeAllConfirm,
            confirmLabel: t.purgeAll,
            danger: true,
            typeToConfirm: t.purgeAll,
          },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    setPurged(null);
    try {
      setPurged(await adminApi.purgeCache(query));
      if (query) setQ('');
      void data.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (q.trim()) void purge(q.trim());
  }

  const c = data.data?.cache;
  return (
    <div className="adm-stack">
      <PageHeader tab="cache">
        <button className="adm-btn" onClick={() => void data.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <ErrorBox error={data.error} />
      {data.data && (
        <div className="adm-cards">
          <QuotaCard quota={data.data.quota} />
          {c ? (
            <>
              <div className="adm-stat">
                <div className="adm-stat-label">{t.cacheLive}</div>
                <div className="adm-stat-value">
                  {c.live_entries}
                  <small> / {c.entries}</small>
                </div>
              </div>
              <div className="adm-stat">
                <div className="adm-stat-label">{t.cacheHits}</div>
                <div className="adm-stat-value">{formatNumber(c.hits)}</div>
              </div>
              <div className="adm-stat">
                <div className="adm-stat-label">{t.cacheSize}</div>
                <div className="adm-stat-value">{c.table_size}</div>
              </div>
            </>
          ) : (
            <div className="adm-stat">
              <div className="adm-stat-label">{t.cacheDatabase}</div>
              <div className="adm-stat-value adm-muted">{t.unavailable}</div>
              <div className="adm-small adm-muted">{t.cacheDatabaseDown}</div>
            </div>
          )}
        </div>
      )}

      <section className="adm-panel">
        <h3>{t.purgeSection}</h3>
        <form className="adm-inline-form" onSubmit={onSubmit}>
          <label className="adm-field grow">
            <span>{t.keyword}</span>
            <input className="adm-input" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={t.keywordExample} />
          </label>
          <button className="adm-btn" disabled={busy || !q.trim()}>
            {t.purgeOne}
          </button>
        </form>
        <div className="adm-row adm-gap-top">
          <button className="adm-btn danger" disabled={busy} onClick={() => void purge()}>
            {t.purgeAllButton}
          </button>
        </div>
        {purged && <div className="adm-info adm-gap-top">{t.purged(purged.memory, purged.database)}</div>}
        <ErrorBox error={error} />
      </section>
    </div>
  );
}
