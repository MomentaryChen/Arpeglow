import { useState, type FormEvent } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import { formatDate } from '../../format';
import type { FeaturedVideo } from '../types';
import { ErrorBox, PageHeader, decodeHtml, Section, fmtTime, useConfirm, useLoad, ytThumb } from '../ui';

export function Featured() {
  const t = useMessages(adminMessages);
  const list = useLoad(() => adminApi.featured(), []);
  const confirm = useConfirm();
  const [video, setVideo] = useState('');
  const [note, setNote] = useState('');
  const [order, setOrder] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    const sortOrder = Number(order);
    if (!video.trim() || !Number.isInteger(sortOrder)) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.addFeatured(video.trim(), note.trim(), sortOrder);
      setVideo('');
      setNote('');
      void list.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(v: FeaturedVideo) {
    const ok = await confirm({
      title: t.featuredRemove,
      message: t.featuredRemoveConfirm(decodeHtml(v.title)),
      confirmLabel: t.remove,
      danger: true,
    });
    if (!ok) return;
    try {
      await adminApi.removeFeatured(v.id);
      void list.reload();
    } catch (err) {
      setError(err);
    }
  }

  const items = list.data?.items ?? [];

  return (
    <div className="adm-stack">
      <PageHeader tab="featured">
        <a className="adm-btn" href="/find" target="_blank" rel="noreferrer">
          {t.featuredView}
        </a>
        <button className="adm-btn" onClick={() => void list.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <Section title={t.featuredAddTitle} hint={t.featuredAddHint}>
        <form className="adm-inline-form" onSubmit={add}>
          <label className="adm-field grow">
            <span>{t.featuredVideo}</span>
            <input className="adm-input" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
          </label>
          <label className="adm-field grow">
            <span>{t.noteOptional}</span>
            <input className="adm-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="adm-field narrow">
            <span>{t.featuredOrder}</span>
            <input className="adm-input" type="number" step={1} value={order} onChange={(e) => setOrder(e.target.value)} />
          </label>
          <button className="adm-btn primary" disabled={busy || !video.trim() || !Number.isInteger(Number(order))}>
            {busy ? t.adding : t.featuredAdd}
          </button>
        </form>
        <p className="adm-muted adm-small adm-tight">{t.featuredLookup}</p>
      </Section>
      <ErrorBox error={error} />
      <ErrorBox error={list.error} />
      {list.loading && !list.data && <div className="adm-muted">{t.loading}</div>}
      {list.data && (
        <Section title={t.featuredNow} hint={t.featuredNowHint} count={items.length} panel={false}>
          {items.length === 0 ? (
            <div className="adm-empty adm-panel">{t.featuredEmpty}</div>
          ) : (
            <ul className="adm-tiles">
              {items.map((v) => (
                <li key={v.id} className="adm-tile">
                  <a className="adm-tile-thumb" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                    <img src={v.thumbnail || ytThumb(v.id)} alt="" loading="lazy" />
                    <span className="adm-tile-badge">{t.featuredOrderBadge(v.sortOrder)}</span>
                    {v.hasMidiLink && <span className="adm-tile-badge right midi">MIDI</span>}
                  </a>
                  <a className="adm-tile-title" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                    {decodeHtml(v.title)}
                  </a>
                  <div className="adm-tile-sub">{v.channelTitle}</div>
                  {v.note && <div className="adm-tile-note">💬 {v.note}</div>}
                  <div className="adm-tile-foot">
                    <span className="adm-small adm-muted" title={fmtTime(v.featuredAt)}>
                      {t.featuredSince(formatDate(v.featuredAt))}
                    </span>
                    <button className="adm-btn small danger" onClick={() => remove(v)}>
                      {t.remove}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
