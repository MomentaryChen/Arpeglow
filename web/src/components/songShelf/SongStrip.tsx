import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import type { ShelfGroup } from '@arpeglow/midi-core/songShelf';
import { Link } from '../../router';
import { agoText, kindText, OpenCard, RowButton, ShelfIcon, SongTitle, Status, type ShelfCard, type ShelfInstrument } from './cardParts';
import { keyTarget, PHONE, smooth, useRowDrag } from './rowScroll';
import { useMessages } from '../../i18n';
import { songShelfMessages } from './messages';

export interface StripActions {
  onPin: (c: ShelfCard) => void;
  onRemove: (c: ShelfCard) => void;
}

interface Props extends StripActions {
  groups: ShelfGroup<ShelfCard>[];
  instrument: ShelfInstrument;
  /** 換了分法：從頭看起 */
  by: string;
  /** 索引標籤目前是第幾組；-1 = 不標（一眼就看得完） */
  onGroup: (i: number) => void;
  /** 給索引標籤用：跳到第幾組 */
  jumpRef: { current: ((i: number) => void) | null };
}

const all = (box: Element, sel: string) => [...box.querySelectorAll<HTMLElement>(sel)];

/**
 * 「全部」：一條橫的，每一首都在。組和組之間是紙隔板，捲到那一組時釘在左邊；索引標籤跟釘住的那片隔板永遠是同一組。
 * 最後幾組太短時，後面留一段空的，讓它的隔板也捲得到最左邊。
 *
 * 鍵盤：整條是一個停點（目前這張的打開、釘選、其他動作），左右鍵、Home、End 換一張。
 */
export function SongStrip({ groups, instrument, by, onGroup, jumpRef, onPin, onRemove }: Props) {
  const T = useMessages(songShelfMessages);
  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const cards = groups.flatMap((g) => g.items);
  const [active, setActive] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [ends, setEnds] = useState({ prev: true, next: true });
  /** 按了索引標籤：滑過去的路上標籤先停在按的那一個 */
  const held = useRef<number | null>(null);
  /** 上次畫的時候捲到哪裡 */
  const seenX = useRef(0);
  /** 焦點在哪張的哪個鈕：換了位置或刪掉之後要接回去 */
  const focus = useRef<{ id: string; ctl: string; index: number } | null>(null);
  const activeId = cards.some((c) => c.id === active) ? active : cards[0]?.id;

  const left = (box: HTMLElement, el: Element) => el.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
  /** 釘住的隔板（加上間隔）佔多寬 */
  const dividerWidth = (box: HTMLElement) => parseFloat(getComputedStyle(box).scrollPaddingLeft) || 0;

  const paint = useCallback(() => {
    const box = boxRef.current;
    const end = endRef.current;
    const list = box ? all(box, '.shelf-group') : [];
    if (!box || !end || !list.length) return;
    const lastCard = all(box, '.shelf-card').at(-1)!;
    const content = left(box, lastCard) + lastCard.offsetWidth;
    const fits = content <= box.clientWidth + 1;
    end.style.width = fits ? '0px' : `${Math.max(0, box.clientWidth - list.at(-1)!.offsetWidth)}px`;
    box.dataset.scrolls = String(!fits);
    const x = box.scrollLeft;
    seenX.current = x;
    let i = -1;
    if (!fits) list.forEach((g, j) => left(box, g) <= x + 4 && (i = j));
    onGroup(held.current ?? i);
    const next = { prev: fits || x < 4, next: fits || content <= x + box.clientWidth + 4 };
    setEnds((e) => (e.prev === next.prev && e.next === next.next ? e : next));
  }, [onGroup]);

  const to = (x: number) => boxRef.current?.scrollTo({ left: Math.max(0, x), behavior: smooth() });
  const free = () => {
    held.current = null;
  };

  /** 把一張完整露出來：不被左邊的隔板蓋住，也不超出右邊 */
  const show = useCallback((id: string) => {
    const box = boxRef.current;
    const card = box && all(box, '.shelf-card').find((c) => c.dataset.id === id);
    if (!box || !card) return;
    const l = left(box, card);
    const d = dividerWidth(box);
    const r = l + card.offsetWidth + 16;
    if (l - d < box.scrollLeft) to(l - d);
    else if (r > box.scrollLeft + box.clientWidth) to(Math.min(l - d, r - box.clientWidth));
  }, []);

  const focusCard = useCallback((id: string, ctl = 'open') => {
    const card = boxRef.current && all(boxRef.current, '.shelf-card').find((c) => c.dataset.id === id);
    const target = card?.querySelector<HTMLElement>(`[data-ctl="${ctl}"]`) ?? card?.querySelector<HTMLElement>('.shelf-open');
    target?.focus({ preventScroll: true });
    show(id);
  }, [show]);

  useLayoutEffect(() => {
    if (boxRef.current) boxRef.current.scrollLeft = 0;
    held.current = null;
  }, [by, instrument]);

  // 清單變了（釘選換位置、刪掉、復原）：重算，焦點掉了就接回同一張，刪掉的接到補上來的那張
  const order = groups.map((g) => `${g.key}:${g.items.map((c) => c.id).join(',')}`).join('|');
  useLayoutEffect(() => {
    // 瀏覽器的 snap 會跟著原來那張卡走：本來在最前面就留在最前面
    if (seenX.current < 4 && boxRef.current) boxRef.current.scrollLeft = 0;
    paint();
    const f = focus.current;
    const box = boxRef.current;
    if (!f || !box || box.contains(document.activeElement)) return;
    const ids = all(box, '.shelf-card').map((c) => c.dataset.id!);
    if (!ids.length) return;
    const id = ids.includes(f.id) ? f.id : ids[Math.min(f.index, ids.length - 1)];
    focusCard(id, id === f.id ? f.ctl : 'open');
  }, [order, by, paint, focusCard]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(paint);
    ro.observe(box);
    const done = () => {
      held.current = null;
      paint();
    };
    box.addEventListener('scrollend', done);
    return () => {
      ro.disconnect();
      box.removeEventListener('scrollend', done);
    };
  }, [paint]);

  useEffect(() => {
    jumpRef.current = (i) => {
      const box = boxRef.current;
      const group = box && all(box, '.shelf-group')[i];
      if (!box || !group) return;
      // 矮的手機：這一條可能還在下緣的動作列後面
      if (matchMedia(PHONE).matches) box.scrollIntoView({ block: 'nearest', behavior: smooth() });
      if (box.dataset.scrolls !== 'true') return group.querySelector<HTMLElement>('.shelf-open')?.focus({ preventScroll: true });
      // 已經在那一組就不會有捲動，也就沒有 scrollend 來放開
      const x = left(box, group);
      if (Math.abs(x - box.scrollLeft) < 2) return;
      held.current = i;
      onGroup(i);
      to(x);
    };
    return () => {
      jumpRef.current = null;
    };
  }, [jumpRef, onGroup]);

  const settle = useCallback((dir: number) => {
    const box = boxRef.current!;
    const x = box.scrollLeft;
    const d = dividerWidth(box);
    const stops = all(box, '.shelf-card').map((c) => left(box, c) - d);
    const near = dir > 0 ? stops.find((s) => s >= x - 40) : stops.filter((s) => s <= x + 40).at(-1);
    return Math.max(0, near ?? x);
  }, []);
  useRowDrag(boxRef, settle);

  /** 上一頁／下一頁：停在第一張沒完整露出來的 */
  function page(dir: 1 | -1) {
    const box = boxRef.current;
    if (!box) return;
    free();
    const d = dividerWidth(box);
    const x = box.scrollLeft;
    const pos = all(box, '.shelf-card').map((c) => ({ l: left(box, c) - d, r: left(box, c) + c.offsetWidth }));
    if (dir > 0) {
      const next = pos.find((c) => c.r > x + box.clientWidth + 1);
      to(next && next.l > x + 10 ? next.l : x + box.clientWidth * 0.8);
    } else to(pos.find((c) => c.l >= x - (box.clientWidth - d) + 1)?.l ?? 0);
  }

  function onKeyDown(e: KeyboardEvent) {
    free();
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.shelf-card')?.dataset.id;
    if (!id) return;
    if (e.key === 'Escape' && menu) {
      e.stopPropagation();
      setMenu(null);
      return focusCard(id, 'more');
    }
    const t = keyTarget(e.key, cards.findIndex((c) => c.id === id), cards.length);
    if (t === null) return;
    e.preventDefault();
    focusCard(cards[t].id);
  }

  function onFocus(e: FocusEvent) {
    const el = e.target as HTMLElement;
    const id = el.closest<HTMLElement>('.shelf-card')?.dataset.id;
    if (!id) return;
    focus.current = { id, ctl: el.closest<HTMLElement>('[data-ctl]')?.dataset.ctl ?? 'open', index: cards.findIndex((c) => c.id === id) };
    setActive(id);
    if (menu && menu !== id) setMenu(null);
    if (el.matches(':focus-visible')) show(id);
  }

  function onBlur(e: FocusEvent) {
    // 焦點真的走了才忘掉；按鈕被移走或刪掉時 isConnected 是 false，要留著接回去
    if (!e.currentTarget.contains(e.relatedTarget as Node | null) && e.relatedTarget && e.target.isConnected) {
      focus.current = null;
      setMenu(null);
    }
  }

  return (
    <div className="shelf-folder">
      <RowButton dir="prev" label={T.stripPrev} hidden={ends.prev} onClick={() => page(-1)} />
      <div
        className="shelf-strip"
        ref={boxRef}
        tabIndex={-1}
        onScroll={paint}
        onWheel={free}
        onPointerDown={free}
        onTouchStart={free}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
        data-testid="shelf-strip"
      >
        {groups.map((g) => (
          <section key={g.key} className="shelf-group" aria-label={T.groupLabel(T.group[g.key], g.items.length)} data-group={g.key}>
            <div className="shelf-divider" aria-hidden="true">
              <b>{T.group[g.key]}</b>
              <span>{g.items.length}</span>
            </div>
            <ul>
              {g.items.map((c) => (
                <Card
                  key={c.id}
                  card={c}
                  instrument={instrument}
                  by={by}
                  tabIndex={c.id === activeId ? 0 : -1}
                  menu={menu === c.id}
                  onMenu={() => setMenu(menu === c.id ? null : c.id)}
                  onPin={onPin}
                  onRemove={onRemove}
                />
              ))}
            </ul>
          </section>
        ))}
        <div ref={endRef} className="shelf-end" aria-hidden="true" />
      </div>
      <RowButton dir="next" label={T.stripNext} hidden={ends.next} onClick={() => page(1)} />
    </div>
  );
}

function Card({ card: c, instrument, by, tabIndex, menu, onMenu, onPin, onRemove }: StripActions & { card: ShelfCard; instrument: ShelfInstrument; by: string; tabIndex: number; menu: boolean; onMenu: () => void }) {
  const T = useMessages(songShelfMessages);
  const name = c.name ?? c.title;
  const pinned = c.pinnedAt !== null;
  const ago = agoText(T, c);
  // 隔板已經寫了和弦或 TAB：卡片上改寫來源
  const kind = c.kind && by === 'kind' ? T.group[c.source] : kindText(T, c);
  const facts = c.kind && by === 'status' ? [...c.facts, T.group[c.source]] : c.facts;
  const remove = c.removeLabel && (
    <button type="button" className="shelf-tool" data-ctl="remove" tabIndex={tabIndex} aria-label={c.removeLabel} title={T.remove} onClick={() => onRemove(c)}>
      {c.tools ? T.remove : <ShelfIcon name="remove" />}
    </button>
  );
  return (
    <li className="shelf-card" data-id={c.id} data-kind={c.kind} data-testid={c.testId}>
      <OpenCard card={c} tabIndex={tabIndex} label={T.cardLabel(c.title, [kindText(T, c), T.group[c.status], ago, pinned ? T.pinned : ''].filter(Boolean))}>
        <span className="shelf-card-kind">{kind}</span>
        <SongTitle card={c} max={(instrument === 'ukulele' && c.kind === 'tab') || (c.lesson !== undefined && c.say && !c.say.chords) ? 48 : 62} min={22} />
        {c.say && <span className={`shelf-say${c.say.chords ? ' chords' : ''}`}>{c.say.text}</span>}
        <span className="shelf-facts">
          {facts.map((f) => (
            <span key={f}>{f}</span>
          ))}
        </span>
      </OpenCard>
      <button type="button" className="shelf-tool shelf-pin" data-ctl="pin" tabIndex={tabIndex} aria-pressed={pinned} aria-label={pinned ? T.unpin(name) : T.pin(name)} title={pinned ? T.unpinHint : T.pinHint} onClick={() => onPin(c)}>
        <ShelfIcon name="pin" />
      </button>
      <div className="shelf-low">
        <Status status={c.status} />
        <span className="shelf-ago">{ago}</span>
        {c.tools ? (
          <button type="button" className="shelf-tool" data-ctl="more" tabIndex={tabIndex} aria-expanded={menu} aria-label={T.more(name)} onClick={onMenu}>
            <ShelfIcon name="more" />
          </button>
        ) : (
          remove
        )}
      </div>
      {c.tools && menu && (
        <div className="shelf-menu">
          {c.tools.map((t) => (
            <Link key={t.href} to={t.href} className="shelf-tool" data-ctl="more" tabIndex={tabIndex} aria-label={t.label}>
              {t.text}
            </Link>
          ))}
          {remove}
        </div>
      )}
    </li>
  );
}
