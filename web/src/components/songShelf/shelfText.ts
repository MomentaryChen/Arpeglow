/** 選歌畫面（SongShelf）的字：三種樂器共用。畫面程式裡不寫字，之後翻譯只改這裡 */
import type { Familiarity, GroupKey, ShelfBy, ShelfKind, ShelfSource } from '@arpeglow/midi-core/songShelf';

type Instrument = 'piano' | 'guitar' | 'ukulele';

export const shelfText = {
  carry: '接著練',
  all: '全部',
  count: (n: number) => `${n} 首`,
  pilePrev: '接著練：上一張',
  pileNext: '接著練：下一張',
  stripPrev: '全部：往前',
  stripNext: '全部：往後',
  jump: '跳到',
  divideBy: '隔板依什麼分',
  by: { status: '熟悉度', source: '來源', kind: '種類' } satisfies Record<ShelfBy, string>,
  group: {
    new: '還沒練',
    learning: '練習中',
    known: '熟了',
    file: '檔案',
    recording: '錄音',
    transcription: '轉譜',
    lesson: '課程',
    demo: '示範曲',
    chords: '和弦',
    tab: 'TAB',
  } satisfies Record<GroupKey | Familiarity | ShelfSource | ShelfKind, string>,
  groupLabel: (name: string, n: number) => `${name}，${n} 首`,
  lesson: (n: number) => `入門課程 ${n}`,
  best: (pct: number) => `最好 ${pct}%`,
  /** 最後練習或開啟：今天、昨天、幾天前，太久就寫日期 */
  ago: (days: number, at: number) => {
    if (days === 0) return '今天';
    if (days === 1) return '昨天';
    if (days <= 30) return `${days} 天前`;
    const d = new Date(at);
    return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  },

  nextLesson: '入門課程的下一課',
  fromSection: (n: number, how: 'play' | 'strum' | 'sing') => `從第 ${n} 段接著${{ play: '彈', strum: '刷', sing: '唱' }[how]}`,
  weakSection: (n: number) => `練這裡：第 ${n} 段`,
  weakChange: (from: string, to: string) => `練這裡：${from} → ${to}`,
  wholeAgain: '整首再彈一次',
  fromStart: '還沒練過，從頭開始',
  go: { lesson: '開始這一課', new: '開始練', learning: '繼續練習', known: '再彈一次' },
  /** 整張譜的朗讀文字 */
  cardLabel: (title: string, rest: readonly string[]) => [`〈${title}〉`, ...rest.filter(Boolean)].join('，'),
  openTitle: (name: string) => `開啟 ${name}`,

  pin: (name: string) => `釘選 ${name}`,
  unpin: (name: string) => `取消釘選 ${name}`,
  pinHint: '釘在這一組最前面',
  unpinHint: '取消釘選',
  pinned: '已釘選',
  remove: (name: string) => `刪除 ${name}`,
  removeShort: '刪除',
  more: (name: string) => `${name} 的其他動作`,

  filter: '找我的曲子',
  filterPlaceholder: '輸入曲名',
  noMatch: (q: string) => `沒有曲名包含「${q}」的曲子。`,

  emptyTitle: '還沒有曲子，先從這裡開始',
  emptyDemo: '示範曲',
  emptyDemoGo: { piano: '彈彈看', guitar: '刷刷看', ukulele: '彈唱看看' } satisfies Record<Instrument, string>,
  emptyLessonGo: '開始上課',
};
