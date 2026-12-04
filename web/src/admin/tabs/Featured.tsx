import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { FeaturedVideo } from '../types';
import { ErrorBox, errorText, fmtTime, useConfirm, useLoad } from '../ui';

function decode(s: string) {
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value;
}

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
      message: `確定要把「${decode(v.title)}」從精選移除嗎？`,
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

  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>精選影片</h2>
        <button className="adm-btn" onClick={() => void list.reload()}>
          重新整理
        </button>
      </div>
      <form className="adm-panel adm-inline-form" onSubmit={add}>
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
      <p className="adm-muted adm-small adm-tight">排序數字小的排前面；同一部影片再加一次會更新備註與排序。資料庫沒有這部影片時會向 YouTube 查詢（1 unit）。</p>
      <ErrorBox>{error}</ErrorBox>
      <ErrorBox>{list.error}</ErrorBox>
      {list.loading && !list.data && <div className="adm-muted">載入中…</div>}
      {list.data && list.data.items.length === 0 && <div className="adm-empty">還沒有精選影片</div>}
      <ul className="adm-list">
        {list.data?.items.map((v) => (
          <li key={v.id} className="adm-panel adm-video">
            {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" />}
            <div className="adm-video-meta">
              <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                {decode(v.title)}
              </a>
              <div className="adm-small adm-muted">
                {v.channelTitle} · 排序 {v.sortOrder} · 加入於 {fmtTime(v.featuredAt)}
                {v.hasMidiLink && <span className="adm-tag ok"> MIDI</span>}
              </div>
              {v.note && <div className="adm-small">備註：{v.note}</div>}
            </div>
            <button className="adm-btn small" onClick={() => remove(v)}>
              移除
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
