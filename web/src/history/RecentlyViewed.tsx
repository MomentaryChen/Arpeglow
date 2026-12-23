import { useEffect, useState } from 'react';
import type { HistoryKind } from '@arpeglow/midi-core/sync/types';
import { formatRelative } from '../format';
import { Link, navigate } from '../router';
import { historyHref, historyStore, onHistoryChange, type HistoryEntry } from './historyStore';
import './history.css';
import { Icon } from '../components/Icon';

/**
 * 「最近看過」（docs/account-sync-design.md §8）：鋼琴在找曲子頁，吉他、烏克麗麗在首頁。首頁入口不包含它。
 * 只列這個練習模式用得到的種類（影片兩個模式都列）；沒有紀錄（或關閉了）時什麼都不顯示。
 * 影片沒有自己的網址：點了用標題再搜尋一次（鋼琴模式用 onVideo 搜 MIDI，和弦模式到找譜）。
 */

const PIANO_KINDS: readonly HistoryKind[] = ['video', 'song'];
/** 吉他、烏克麗麗模式也列我的曲子：點了在 TAB 指彈（/tab）用這把琴開 */
const CHORD_KINDS: readonly HistoryKind[] = ['chordSheet', 'demo', 'tab', 'song', 'video'];

const KIND_LABEL: Record<HistoryKind, string> = {
  video: '影片',
  chordSheet: '和弦譜',
  demo: '示範曲',
  song: '我的曲子',
  tab: 'TAB',
};

const SHOW = 6;

export default function RecentlyViewed({ chords = false, onVideo }: { chords?: boolean; onVideo?: (title: string) => void }) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [all, setAll] = useState(false);
  const kinds = chords ? CHORD_KINDS : PIANO_KINDS;
  const openVideo = (title: string) => (onVideo ? onVideo(title) : navigate(`/chords/find?${new URLSearchParams({ q: title.slice(0, 100) })}`));

  useEffect(() => {
    let alive = true;
    const load = () =>
      void historyStore()
        .then((s) => s.list())
        .then((list) => alive && setItems(list.filter((e) => kinds.includes(e.kind))))
        .catch((e) => console.warn('[history] load failed', e));
    load();
    const off = onHistoryChange(load);
    return () => {
      alive = false;
      off();
    };
  }, [kinds]);

  if (!items || items.length === 0) return null;
  const shown = all ? items.slice(0, 50) : items.slice(0, SHOW);

  async function clear() {
    if (!confirm('清除全部的瀏覽紀錄（最近看過）？\n登入時，你其他裝置上的瀏覽紀錄也會一起清除。')) return;
    await (await historyStore()).clear();
  }

  return (
    <section className="recent-viewed" aria-labelledby="recent-viewed-title">
      <header className="dash-head">
        <h2 id="recent-viewed-title">最近看過</h2>
        <span className="dash-hint">只有你看得到</span>
        <Link to="/privacy#history" className="recent-settings">
          設定
        </Link>
        <button type="button" className="btn small" onClick={() => void clear()}>
          清除瀏覽紀錄
        </button>
      </header>
      <ul className="recent-list">
        {shown.map((e) => {
          const href = historyHref(e, chords ? 'chords' : 'notes');
          const label = (
            <>
              <span className="recent-kind">{KIND_LABEL[e.kind]}</span>
              <span className="recent-title">{e.title || '（沒有標題）'}</span>
              <span className="recent-time muted">{formatRelative(new Date(e.openedAt).toISOString())}</span>
            </>
          );
          return (
            <li key={e.id}>
              {href ? (
                <Link to={href} className="recent-open">
                  {label}
                </Link>
              ) : (
                <button type="button" className="recent-open" onClick={() => openVideo(e.title)} title={`搜尋「${e.title}」`}>
                  {label}
                </button>
              )}
              <button
                type="button"
                className="recent-del"
                aria-label={`從瀏覽紀錄刪除「${e.title}」`}
                onClick={() => void historyStore().then((s) => s.remove(e.id))}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      {items.length > SHOW && (
        <button type="button" className="btn small recent-more" onClick={() => setAll((a) => !a)}>
          {all ? '收起' : `顯示更多（共 ${Math.min(items.length, 50)} 筆）`}
        </button>
      )}
    </section>
  );
}
