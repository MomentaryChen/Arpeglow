import { useEffect, useMemo, useRef, useState } from 'react';
import { getDashboard } from '../api';
import { formatDateTime, formatRelative } from '../format';
import type { Dashboard, DashboardVideo, VideoResult } from '../types';
import { VideoTile } from './VideoTile';

type SectionKey = 'featured' | 'trending' | 'recent' | 'searchedMidi';

/** 依優先順序排列；同一部影片只出現在第一個符合的區塊 */
const SECTIONS: { key: SectionKey; title: string; hint: string; layout: 'carousel' | 'grid' }[] = [
  { key: 'featured', title: '精選', hint: '站長推薦', layout: 'carousel' },
  { key: 'trending', title: '近 7 天熱門', hint: '最常被點開、點下載', layout: 'carousel' },
  { key: 'recent', title: '大家剛剛在看', hint: '最近被點開', layout: 'carousel' },
  { key: 'searchedMidi', title: '大家搜過的 MIDI', hint: '附 MIDI 連結，依讚數排序', layout: 'grid' },
];

/** 上一次載入的內容：按上一頁回來時先顯示它（頁面馬上有原本的高度，才捲得回原本的位置），再換成新的 */
let last: Dashboard | null = null;

export function DashboardView({
  selectedId,
  onSelect,
  onLoaded,
}: {
  /** null = 不顯示選取狀態（手機沒有側邊播放器） */
  selectedId: string | null;
  onSelect: (v: VideoResult) => void;
  onLoaded?: (first: VideoResult | null) => void;
}) {
  const [data, setData] = useState(last);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    getDashboard(ctrl.signal)
      .then((d) => {
        last = d;
        setData(d);
        const first = d.featured[0] ?? d.trending[0] ?? d.searchedMidi[0] ?? d.recent[0] ?? null;
        onLoaded?.(first);
      })
      .catch((e) => {
        if (e.name !== 'AbortError' && !last) setFailed(true);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 跨區塊去重：同一部影片只出現一次
  const sections = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    return SECTIONS.map((s) => {
      const items = data[s.key].filter((v) => !seen.has(v.id));
      items.forEach((v) => seen.add(v.id));
      return { ...s, items };
    }).filter((s) => s.items.length > 0);
  }, [data]);

  if (failed) return <div className="empty">推薦影片暫時無法載入，直接在上方搜尋歌名即可。</div>;
  if (!data) return <div className="empty">載入中…</div>;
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
          <header className="dash-head">
            <h2>{s.title}</h2>
            <span className="dash-hint">{s.hint}</span>
            <span className="dash-count">{s.items.length}</span>
          </header>
          {s.layout === 'carousel' ? (
            <Carousel>
              {s.items.map((v) => (
                <li key={v.id}>
                  <VideoTile video={v} selected={selectedId === v.id} onSelect={onSelect} extra={extra(s.key, v)} />
                </li>
              ))}
            </Carousel>
          ) : (
            <ul className="tile-grid">
              {s.items.map((v) => (
                <li key={v.id}>
                  <VideoTile video={v} selected={selectedId === v.id} onSelect={onSelect} extra={extra(s.key, v)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="note">資料更新時間：{formatDateTime(data.generatedAt)}</p>
    </div>
  );
}

/** 橫向輪播：手機用手指滑；桌面版（滑鼠）顯示左右箭頭 */
function Carousel({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const update = () => {
    const el = ref.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };
  useEffect(() => {
    update();
    addEventListener('resize', update);
    return () => removeEventListener('resize', update);
  }, []);

  const scrollBy = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });

  return (
    <div className="carousel">
      <ul ref={ref} className="carousel-track" onScroll={update}>
        {children}
      </ul>
      {!edge.start && (
        <button className="carousel-arrow prev" onClick={() => scrollBy(-1)} aria-label="往左">
          ‹
        </button>
      )}
      {!edge.end && (
        <button className="carousel-arrow next" onClick={() => scrollBy(1)} aria-label="往右">
          ›
        </button>
      )}
    </div>
  );
}
