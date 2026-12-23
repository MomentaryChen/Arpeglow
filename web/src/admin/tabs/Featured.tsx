import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { FeaturedVideo } from '../types';
import { ErrorBox, PageHeader, decodeHtml, Section, errorText, fmtTime, useConfirm, useLoad, ytThumb } from '../ui';

export function Featured() {
  const list = useLoad(() => adminApi.featured(), []);
  const confirm = useConfirm();
  const [video, setVideo] = useState('');
  const [note, setNote] = useState('');
  const [order, setOrder] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(v: FeaturedVideo) {
    const ok = await confirm({
      title: '移除精選',
      message: `確定要把「${decodeHtml(v.title)}」從精選移除嗎？`,
      confirmLabel: '移除',
      danger: true,
    });
    if (!ok) return;
    try {
      await adminApi.removeFeatured(v.id);
      void list.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const items = list.data?.items ?? [];

  return (
    <div className="adm-stack">
      <PageHeader tab="featured">
        <a className="adm-btn" href="/find" target="_blank" rel="noreferrer">
          在「找曲子」頁查看
        </a>
        <button className="adm-btn" onClick={() => void list.reload()}>
          重新整理
        </button>
      </PageHeader>
      <Section title="➕ 加入精選" hint="排序數字小的排前面；同一部影片再加一次會更新備註與排序">
        <form className="adm-inline-form" onSubmit={add}>
          <label className="adm-field grow">
            <span>YouTube 網址或影片 ID</span>
            <input className="adm-input" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
          </label>
          <label className="adm-field grow">
            <span>備註（選填）</span>
            <input className="adm-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="adm-field narrow">
            <span>排序</span>
            <input className="adm-input" type="number" step={1} value={order} onChange={(e) => setOrder(e.target.value)} />
          </label>
          <button className="adm-btn primary" disabled={busy || !video.trim() || !Number.isInteger(Number(order))}>
            {busy ? '新增中…' : '加入精選'}
          </button>
        </form>
        <p className="adm-muted adm-small adm-tight">資料庫沒有這部影片時會向 YouTube 查詢（1 unit）。</p>
      </Section>
      <ErrorBox>{error}</ErrorBox>
      <ErrorBox>{list.error}</ErrorBox>
      {list.loading && !list.data && <div className="adm-muted">載入中…</div>}
      {list.data && (
        <Section title="⭐ 目前的精選" hint="依排序顯示，和「找曲子」頁順序相同" count={items.length} panel={false}>
          {items.length === 0 ? (
            <div className="adm-empty adm-panel">還沒有精選影片</div>
          ) : (
            <ul className="adm-tiles">
              {items.map((v) => (
                <li key={v.id} className="adm-tile">
                  <a className="adm-tile-thumb" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                    <img src={v.thumbnail || ytThumb(v.id)} alt="" loading="lazy" />
                    <span className="adm-tile-badge">排序 {v.sortOrder}</span>
                    {v.hasMidiLink && <span className="adm-tile-badge right midi">MIDI</span>}
                  </a>
                  <a className="adm-tile-title" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                    {decodeHtml(v.title)}
                  </a>
                  <div className="adm-tile-sub">{v.channelTitle}</div>
                  {v.note && <div className="adm-tile-note">💬 {v.note}</div>}
                  <div className="adm-tile-foot">
                    <span className="adm-small adm-muted" title={fmtTime(v.featuredAt)}>
                      加入於 {fmtTime(v.featuredAt).slice(0, 10)}
                    </span>
                    <button className="adm-btn small danger" onClick={() => remove(v)}>
                      移除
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
