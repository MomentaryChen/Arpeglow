import { useEffect, useState } from 'react';
import { getDashboard } from '../api';
import { formatDateTime, formatRelative } from '../format';
import type { Dashboard, DashboardVideo, VideoResult } from '../types';
import { VideoCard } from './VideoCard';

type SectionKey = 'featured' | 'trending' | 'recent' | 'searchedMidi';

const SECTIONS: { key: SectionKey; title: string; hint: string }[] = [
  { key: 'featured', title: '⭐ 精選', hint: '站長推薦的 MIDI 影片' },
  { key: 'trending', title: '🔥 近 7 天熱門', hint: '大家最常點開、點下載的影片' },
  { key: 'recent', title: '🕒 大家剛剛在看', hint: '最近被點開的影片' },
  { key: 'searchedMidi', title: '🎼 大家搜過的 MIDI 影片', hint: '其他使用者搜尋過、附 MIDI 連結，依讚數排序' },
];

export function DashboardView({
  selectedId,
  onSelect,
  onLoaded,
}: {
  selectedId: string | null;
  onSelect: (v: VideoResult) => void;
  onLoaded: (first: VideoResult | null) => void;
}) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    getDashboard(ctrl.signal)
      .then((d) => {
        setData(d);
        const first = d.featured[0] ?? d.trending[0] ?? d.searchedMidi[0] ?? d.recent[0] ?? null;
        onLoaded(first);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setFailed(true);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) return <div className="empty">Dashboard 暫時無法載入，直接在上方搜尋歌名即可。</div>;
  if (!data) return <div className="empty">載入中…</div>;

  const sections = SECTIONS.filter((s) => data[s.key].length > 0);
  if (sections.length === 0) {
    return (
      <div className="empty">
        輸入歌名後，會搜尋 YouTube 上的 MIDI / 鋼琴教學影片，並從影片說明中找出作者附上的 MIDI 下載連結。
      </div>
    );
  }

  const extra = (key: SectionKey, v: DashboardVideo) => {
    if (key === 'featured' && v.note) return <span className="note-inline">{v.note}</span>;
    if ((key === 'trending' || key === 'recent') && v.lastSelectedAt)
      return (
        <span className="muted" title={formatDateTime(v.lastSelectedAt)}>
          {key === 'trending' && v.selects ? `${v.selects} 次點開 · ` : ''}
          {formatRelative(v.lastSelectedAt)}
        </span>
      );
    return null;
  };

  return (
    <div className="dashboard">
      {sections.map((s) => (
        <section key={s.key} className="dash-section">
          <h2>
            {s.title} <span>{s.hint}</span>
          </h2>
          <ul>
            {data[s.key].map((v) => (
              <li key={v.id}>
                <VideoCard video={v} selected={selectedId === v.id} onSelect={onSelect} extra={extra(s.key, v)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="note">資料更新時間：{formatDateTime(data.generatedAt)}</p>
    </div>
  );
}
