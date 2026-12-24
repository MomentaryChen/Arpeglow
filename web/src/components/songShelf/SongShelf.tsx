import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { carryQueue, groupShelf, type ShelfBy } from '@arpeglow/midi-core/songShelf';
import { type ShelfCard, type ShelfInstrument } from './cardParts';
import { smooth } from './rowScroll';
import { useMessages } from '../../i18n';
import { songShelfMessages } from './messages';
import { SongPile } from './SongPile';
import { SongStrip, type StripActions } from './SongStrip';
import './songShelf.css';

export type { ShelfCard } from './cardParts';

/** 鋼琴先照熟悉度分；吉他、烏克麗麗先分和弦與 TAB */
const PLAN: Record<ShelfInstrument, readonly ShelfBy[]> = {
  piano: ['status', 'source'],
  guitar: ['kind', 'status', 'source'],
  ukulele: ['kind', 'status', 'source'],
};

interface Props extends StripActions {
  instrument: ShelfInstrument;
  cards: ShelfCard[];
  /** 入門課程的下一課 */
  nextId?: string;
  /** 一定放在「接著練」最上面的（剛開著、還沒有紀錄的） */
  firstId?: string;
  /** 曲子多：可以用名字找 */
  filterable: boolean;
  /** 頁面的動作（開檔、貼譜、找譜） */
  actions: ReactNode;
}

/** 選歌：「接著練」一疊譜，和「全部」一條譜。三種樂器共用，內容由各頁給 */
export function SongShelf({ instrument, cards, nextId, firstId, filterable, actions, onPin, onRemove }: Props) {
  const T = useMessages(songShelfMessages);
  const [by, setBy] = useState<ShelfBy>(PLAN[instrument][0]);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(-1);
  const jump = useRef<((i: number) => void) | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const q = filterable ? query.trim() : '';

  const queue = useMemo(() => carryQueue(cards, { next: nextId, first: firstId, alternate: instrument === 'guitar' }), [cards, nextId, firstId, instrument]);
  const groups = useMemo(() => {
    const low = q.toLowerCase();
    return groupShelf(low ? cards.filter((c) => (c.name ?? c.title).toLowerCase().includes(low)) : cards, by, instrument === 'ukulele');
  }, [cards, by, q, instrument]);
  const onGroup = useCallback((i: number) => setGroup(i), []);

  // 標籤多到要捲時（手機），目前的那個捲進來
  useEffect(() => {
    const row = tabs.current;
    const b = row?.children[group] as HTMLElement | undefined;
    if (row && b && row.scrollWidth > row.clientWidth) row.scrollTo({ left: b.offsetLeft - row.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: smooth() });
  }, [group]);

  return (
    <div className="shelf" data-inst={instrument}>
      <section className="shelf-carry" aria-labelledby="shelf-carry-title">
        <div className="shelf-head">
          <h2 id="shelf-carry-title">{T.carry}</h2>
          {actions}
        </div>
        <SongPile cards={queue} instrument={instrument} nextId={nextId} />
      </section>

      <section className="shelf-all" aria-labelledby="shelf-all-title">
        <div className="shelf-index">
          <h2 id="shelf-all-title">
            {T.all} <small>{T.count(cards.length)}</small>
          </h2>
          <div className="shelf-tabs" role="group" aria-label={T.jump} ref={tabs}>
            {groups.map((g, i) => (
              <button key={g.key} type="button" aria-current={i === group || undefined} onClick={() => jump.current?.(i)}>
                {T.group[g.key]}
                <span>{g.items.length}</span>
              </button>
            ))}
          </div>
          <div className="shelf-by" role="group" aria-label={T.divideBy}>
            {PLAN[instrument].map((b) => (
              <button key={b} type="button" aria-pressed={b === by} onClick={() => setBy(b)}>
                {T.by[b]}
              </button>
            ))}
          </div>
          {filterable && (
            <label className="shelf-filter">
              <span>{T.filter}</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={T.filterPlaceholder} />
            </label>
          )}
        </div>
        {groups.length ? (
          <SongStrip groups={groups} instrument={instrument} by={by} onGroup={onGroup} jumpRef={jump} onPin={onPin} onRemove={onRemove} />
        ) : (
          <p className="shelf-none" role="status">
            {T.noMatch(q)}
          </p>
        )}
      </section>
    </div>
  );
}
