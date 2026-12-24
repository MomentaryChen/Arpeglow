import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { daysAgo, splitTitle, titleEm, type CarryOn, type Familiarity, type ShelfItem } from '@arpeglow/midi-core/songShelf';
import { Link } from '../../router';
import { useMessages } from '../../i18n';
import { formatDay } from '../../format';
import { songShelfMessages, type SongShelfText } from './messages';

export type ShelfInstrument = 'piano' | 'guitar' | 'ukulele';

/** 一首曲子在選歌畫面上要的東西；各頁從自己的資料組出來（pianoShelf.ts、stringShelf.ts） */
export interface ShelfCard extends ShelfItem {
  title: string;
  /** 按鈕的朗讀文字用的名字（含副檔名）；沒給用 title */
  name?: string;
  /** 入門課程第幾課 */
  lesson?: number;
  facts: string[];
  /** 譜上的一行：吉他是和弦，烏克麗麗是第一句歌詞 */
  say?: { text: string; chords?: boolean };
  /** 最好的成績（整數百分比） */
  best?: number;
  carry: CarryOn | null;
  /** 沒練過時，日期那一格寫什麼 */
  idle?: string;
  /** 打開整首；carryHref 直接到要接著練的地方 */
  href?: string;
  carryHref?: string;
  /** 在同一頁打開（鋼琴）。carry：從「接著練」開的 */
  onOpen?: (carry: boolean) => void;
  /** 收在「其他動作」裡的連結 */
  tools?: { text: string; label: string; href: string }[];
  /** 刪除鈕的朗讀文字；沒給就不能刪（課程、示範曲） */
  removeLabel?: string;
  testId?: string;
}

const SHAPE: Record<Familiarity, ReactNode> = {
  new: <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />,
  learning: (
    <>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 0 0 13z" fill="currentColor" />
    </>
  ),
  known: <circle cx="8" cy="8" r="7.5" fill="currentColor" />,
};

/** 熟悉度：字加形狀（空心、半滿、全滿），不只靠顏色 */
export function Status({ status }: { status: Familiarity }) {
  const T = useMessages(songShelfMessages);
  return (
  <span className="shelf-status">
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      {SHAPE[status]}
    </svg>
    {T.group[status]}
  </span>
  );
}

/** 曲名：課名在上、曲名最大、英文或版本在下。字級照字寬估計，用 CSS 算，不量畫面 */
export function SongTitle({ card, max, min }: { card: Pick<ShelfCard, 'title' | 'lesson'>; max: number; min: number }) {
  const T = useMessages(songShelfMessages);
  const { main, tail } = splitTitle(card.title);
  const em = titleEm(main);
  return (
    <span className="shelf-title" style={{ '--em': em.line, '--word': em.word, '--max': `${max}px`, '--min': `${min}px`, ...(em.line <= 3.5 && { '--two': '0px' }) } as CSSProperties}>
      {card.lesson !== undefined && <span className="shelf-title-lead">{T.lesson(card.lesson)}</span>}
      <strong>{main}</strong>
      {/* 朗讀與複製時兩段才不會黏在一起 */}
      {tail && !tail.startsWith('（') && ' '}
      {tail && <span className={`shelf-title-tail${tail.startsWith('（') ? ' par' : ''}`}>{tail}</span>}
    </span>
  );
}

/** 最後練習或開啟：今天、昨天、幾天前，太久就寫日期 */
export function agoText(T: SongShelfText, c: ShelfCard): string {
  if (c.last === null) return c.idle ?? '';
  const days = daysAgo(c.last, Date.now());
  return days === 0 ? T.today : days === 1 ? T.yesterday : days <= 30 ? T.daysAgo(days) : formatDay(c.last);
}
export const kindText = (T: SongShelfText, c: ShelfCard) => T.group[c.kind ?? c.source];

/** 從哪裡接著練。here：紅鉛筆的「練這裡」（弱點），其他是藍鉛筆 */
export function whereText(T: SongShelfText, c: ShelfCard, inst: ShelfInstrument, isNext: boolean): { text: string; here: boolean } {
  if (c.carry?.kind === 'change') return { text: T.weakChange(c.carry.change.from, c.carry.change.to), here: true };
  if (c.carry?.kind === 'weak') return { text: T.weakSection(c.carry.section + 1), here: true };
  if (c.carry) return { text: T.fromSection(c.carry.section + 1, c.kind !== 'chords' ? 'play' : inst === 'ukulele' ? 'sing' : 'strum'), here: false };
  if (isNext) return { text: T.nextLesson, here: false };
  return { text: c.status === 'new' ? T.fromStart : T.wholeAgain, here: false };
}
export const goText = (T: SongShelfText, c: ShelfCard, isNext: boolean) => (isNext && c.status === 'new' ? T.go.lesson : T.go[c.status]);

/** 整張譜都能點：有網址的是連結（可以開新分頁），鋼琴在同一頁打開的是按鈕 */
export function OpenCard({ card, carry = false, label, tabIndex, testId, children }: { card: ShelfCard; carry?: boolean; label: string; tabIndex: number; testId?: string; children: ReactNode }) {
  const T = useMessages(songShelfMessages);
  const common = { className: 'shelf-open', 'data-ctl': 'open', 'aria-label': label, tabIndex, 'data-testid': testId, title: carry ? undefined : T.openTitle(card.name ?? card.title) };
  const { onOpen } = card;
  const href = (carry && card.carryHref) || card.href;
  if (!href)
    return (
      <button type="button" {...common} onClick={() => onOpen?.(carry)}>
        {children}
      </button>
    );
  const click = (e: MouseEvent) => {
    if (!onOpen || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onOpen(carry);
  };
  return (
    <Link to={href} {...common} onClick={click}>
      {children}
    </Link>
  );
}

const ICON = {
  prev: 'M15 4l-8 8 8 8',
  next: 'M9 4l8 8-8 8',
  pin: 'M8 3h8v7l3 4H5l3-4zM12 14v7',
  remove: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};
export const ShelfIcon = ({ name }: { name: keyof typeof ICON }) => (
  <svg className="shelf-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3.5 : 1.8} strokeLinecap={name === 'more' ? 'round' : 'square'} aria-hidden="true">
    <path d={ICON[name]} />
  </svg>
);

/** 上一張／下一張。到底了或一眼就看得完時不出現 */
export const RowButton = ({ dir, label, hidden, onClick }: { dir: 'prev' | 'next'; label: string; hidden: boolean; onClick: () => void }) => (
  <button type="button" className={`shelf-nav ${dir}`} aria-label={label} hidden={hidden} onClick={onClick}>
    <ShelfIcon name={dir} />
  </button>
);
