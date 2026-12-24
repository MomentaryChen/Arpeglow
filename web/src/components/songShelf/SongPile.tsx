import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { agoText, goText, kindText, OpenCard, RowButton, SongTitle, Status, whereText, type ShelfCard, type ShelfInstrument } from './cardParts';
import { keyTarget, smooth, useRowDrag } from './rowScroll';
import { useMessages } from '../../i18n';
import { songShelfMessages } from './messages';

const PHONE = '(max-width: 600px)';
/** 最上面那張佔多寬；吉他的第二張（另一種）要露得多，所以窄一點 */
const FRONT = { piano: 0.56, guitar: 0.47, ukulele: 0.6 };

/**
 * 「接著練」：一疊同樣大的譜，最上面是剛練的那一首，後面的露出右邊。往左滑（或拖）就把最上面那張翻走，
 * 翻走的回到這一疊的最後面，所以翻到底也不會剩一張孤零零的。
 *
 * 畫面本身不動：捲的是一條空的軌道（.shelf-track），紙貼在 sticky 的台子上照捲動的位置擺。
 * 這樣觸控、觸控板、snap 都是瀏覽器原生的。
 */
export function SongPile({ cards, instrument, nextId }: { cards: ShelfCard[]; instrument: ShelfInstrument; nextId?: string }) {
  const T = useMessages(songShelfMessages);
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLUListElement>(null);
  const n = cards.length;
  const [front, setFront] = useState(0);
  const [ends, setEnds] = useState({ prev: true, next: true });
  const stepRef = useRef(1);

  const layout = useCallback(() => {
    const box = boxRef.current;
    const stage = stageRef.current;
    if (!box || !stage || !n) return;
    const sheets = [...stage.children] as HTMLElement[];
    const phone = matchMedia(PHONE).matches;
    const guitar = instrument === 'guitar';
    const vw = box.clientWidth;
    const gut = sheets[0].offsetLeft;
    const width = n === 1 ? Math.min(vw - 2 * gut, 980) : phone ? vw - gut - 50 - (n > 2 ? 9 : 0) : Math.round((vw - gut) * FRONT[instrument]);
    const room = vw - 2 * gut - width;
    /** 看得到幾張後面的；再後面的整張被蓋住 */
    const seen = phone ? 1 : room < 420 ? (guitar ? 1 : 2) : guitar && room < 560 ? 2 : 3;
    const peek = Math.min(300, room / Math.min(Math.max(n - 1, 1), seen));
    /** 後面第 d 張往右露出多少 */
    const offset = (d: number) => {
      if (d <= 0) return 0;
      if (phone) return Math.min(d, 1) * 44 + Math.min(1, Math.max(0, d - 1)) * 9;
      if (!guitar) return Math.min(d, seen) * peek;
      const first = seen === 1 || n < 3 ? Math.min(430, room) : Math.min(400, room * 0.6);
      return Math.min(d, 1) * first + (seen === 1 ? 0 : Math.min(seen - 1, Math.max(0, d - 1)) * ((room - first) / (seen - 1)));
    };
    const step = width + gut;
    stepRef.current = step;
    const track = stage.parentElement!;
    track.style.width = `${vw + step * (n - 1)}px`;
    stage.style.width = `${vw}px`;
    stage.style.setProperty('--fw', `${width}px`);
    ([...track.querySelectorAll('.shelf-snap')] as HTMLElement[]).forEach((s, i) => {
      s.style.left = `${i * step}px`;
      s.style.width = `${vw}px`;
    });

    const p = Math.max(0, Math.min(n - 1, box.scrollLeft / step));
    sheets.forEach((s, i) => {
      const away = i - p;
      // 翻走的回到最後面
      const wrapped = away <= -1;
      const d = wrapped ? away + n : away;
      const back = Math.min(1, Math.max(0, d));
      const at = Math.max(1, d);
      s.dataset.wrapped = String(wrapped);
      s.style.zIndex = String(n - Math.round(d) + 1);
      s.style.transform = d < 0 ? `translateX(${d * step}px)` : `translateX(${offset(d)}px) scaleY(${1 - Math.min(d, 4) * 0.025})`;
      s.style.setProperty('--pk', `${Math.max(44, offset(at) - offset(at - 1))}px`);
      s.style.setProperty('--back', String(back));
      s.style.setProperty('--face', String(1 - Math.min(1, back * 1.8)));
      s.style.setProperty('--queue', String(d > seen + 0.4 ? 0 : Math.max(0, back * 2 - 1)));
    });
    setFront(Math.round(p));
    const next = { prev: n < 2 || p < 0.5, next: n < 2 || p > n - 1.5 };
    setEnds((e) => (e.prev === next.prev && e.next === next.next ? e : next));
  }, [n, instrument]);

  // 換了最上面那一首：從頭看起
  const firstId = cards[0]?.id;
  useLayoutEffect(() => {
    if (boxRef.current) boxRef.current.scrollLeft = 0;
  }, [firstId, instrument]);

  const order = cards.map((c) => c.id).join('\n');
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(box);
    return () => ro.disconnect();
  }, [layout, order]);

  const go = (i: number) => boxRef.current?.scrollTo({ left: Math.max(0, Math.min(n - 1, i)) * stepRef.current, behavior: smooth() });
  // 拖過一成五就換一張，不用拖過一半
  const settle = useCallback(
    (dir: number) => {
      const p = (boxRef.current?.scrollLeft ?? 0) / stepRef.current;
      const i = dir > 0 ? Math.ceil(p - 0.15) : Math.floor(p + 0.15);
      return Math.max(0, Math.min(n - 1, i)) * stepRef.current;
    },
    [n],
  );
  useRowDrag(boxRef, settle);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).closest('.shelf-sheet') || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = keyTarget(e.key, front, n);
    if (t === null) return;
    e.preventDefault();
    (stageRef.current?.children[t].querySelector('.shelf-open') as HTMLElement | null)?.focus({ preventScroll: true });
    go(t);
  };

  return (
    <div className="shelf-pile-row">
      <RowButton dir="prev" label={T.pilePrev} hidden={ends.prev} onClick={() => go(front - 1)} />
      <div className="shelf-pile" ref={boxRef} onScroll={layout} onKeyDown={onKeyDown} tabIndex={-1} data-testid="shelf-pile" data-inst={instrument} data-scrolls={n > 1}>
        <div className="shelf-track">
          <ul className="shelf-stage" ref={stageRef}>
            {cards.map((c, i) => {
              const isNext = c.id === nextId;
              const where = whereText(T, c, instrument, isNext);
              const ago = agoText(T, c);
              return (
                <li key={c.id} className="shelf-sheet" data-id={c.id}>
                  <OpenCard
                    card={c}
                    carry
                    tabIndex={i === front ? 0 : -1}
                    testId={i === front ? 'continue-song' : undefined}
                    label={T.cardLabel(c.title, [goText(T, c, isNext), where.text, kindText(T, c), T.group[c.status], ago].filter(Boolean))}
                  >
                    <span className="shelf-back" />
                    <span className="shelf-face">
                      <span className="shelf-meta">
                        <b>{kindText(T, c)}</b>
                        <Status status={c.status} />
                        {c.best !== undefined && <span className="shelf-best">{T.best(c.best)}</span>}
                        <span>{ago}</span>
                      </span>
                      <span className="shelf-mid">
                        <SongTitle card={c} max={c.lesson !== undefined ? 84 : instrument === 'ukulele' && c.say ? 98 : 116} min={28} />
                        {c.say && !(c.say.chords && instrument === 'ukulele') && <span className={`shelf-say${c.say.chords ? ' chords' : ''}`}>{c.say.text}</span>}
                      </span>
                      <span className="shelf-foot">
                        <span className={`shelf-where${where.here ? ' here' : ''}`}>{where.text}</span>
                        <span className="shelf-go">{goText(T, c, isNext)}</span>
                      </span>
                    </span>
                    <span className="shelf-queue">
                      <span className="shelf-queue-kind">{kindText(T, c)}</span>
                      <SongTitle card={c} max={instrument === 'guitar' ? 60 : 44} min={20} />
                      <span className="shelf-queue-foot">
                        <b className={where.here ? 'here' : undefined}>{where.text}</b>
                        <span>{ago}</span>
                      </span>
                      <span className="shelf-queue-side">{c.title}</span>
                    </span>
                  </OpenCard>
                </li>
              );
            })}
          </ul>
          {/* 用位置當 key：順序變了，瀏覽器的 snap 才不會跟著舊的那張走 */}
          {cards.map((_, i) => (
            <i key={i} className="shelf-snap" />
          ))}
        </div>
      </div>
      <RowButton dir="next" label={T.pileNext} hidden={ends.next} onClick={() => go(front + 1)} />
    </div>
  );
}
