/**
 * Song set and queries for the chord-sheet-sources study.
 *
 * `input` is what a user would type for the song (title + artist); the script appends the
 * instrument words, the same way the piano search appends "midi".
 */
export type Lang = 'zh' | 'en';
export type Instrument = 'guitar' | 'ukulele';

export interface Song {
  id: string;
  lang: Lang;
  title: string;
  artist: string;
  /** Extra spellings of the title that count as a match (normalised, lower case) */
  aliases?: string[];
}

export const SONGS: Song[] = [
  { id: 'zh01', lang: 'zh', title: '晴天', artist: '周杰倫' },
  { id: 'zh02', lang: 'zh', title: '倔強', artist: '五月天', aliases: ['倔强'] },
  { id: 'zh03', lang: 'zh', title: '愛人錯過', artist: '告五人', aliases: ['爱人错过'] },
  { id: 'zh04', lang: 'zh', title: '旅行的意義', artist: '陳綺貞', aliases: ['旅行的意义'] },
  { id: 'zh05', lang: 'zh', title: '魚仔', artist: '盧廣仲', aliases: ['鱼仔'] },
  { id: 'zh06', lang: 'zh', title: '小幸運', artist: '田馥甄', aliases: ['小幸运'] },
  { id: 'zh07', lang: 'zh', title: '再見', artist: '張震嶽', aliases: ['再见'] },
  { id: 'zh08', lang: 'zh', title: '小情歌', artist: '蘇打綠', aliases: ['苏打绿'] },
  { id: 'zh09', lang: 'zh', title: '光年之外', artist: '鄧紫棋' },
  { id: 'zh10', lang: 'zh', title: '起風了', artist: '吳青峰', aliases: ['起风了'] },
  { id: 'en01', lang: 'en', title: 'Wonderwall', artist: 'Oasis' },
  { id: 'en02', lang: 'en', title: 'Let It Be', artist: 'The Beatles' },
  { id: 'en03', lang: 'en', title: 'Perfect', artist: 'Ed Sheeran' },
  { id: 'en04', lang: 'en', title: 'Riptide', artist: 'Vance Joy' },
  { id: 'en05', lang: 'en', title: 'Hallelujah', artist: 'Leonard Cohen' },
  { id: 'en06', lang: 'en', title: 'Stand By Me', artist: 'Ben E. King' },
  { id: 'en07', lang: 'en', title: "Knockin' on Heaven's Door", artist: 'Bob Dylan', aliases: ['knocking on heaven s door', 'knockin on heavens door', 'knocking on heavens door', 'heaven s door', 'heavens door'] },
  { id: 'en08', lang: 'en', title: 'Someone Like You', artist: 'Adele' },
  { id: 'en09', lang: 'en', title: "I'm Yours", artist: 'Jason Mraz', aliases: ['im yours', 'i m yours', 'i am yours'] },
  { id: 'en10', lang: 'en', title: 'Hey There Delilah', artist: "Plain White T's" },
];

export const INSTRUMENTS: Instrument[] = ['guitar', 'ukulele'];

export function buildQuery(song: Song, inst: Instrument): string {
  const input = `${song.title} ${song.artist}`;
  if (song.lang === 'zh') return `${input} ${inst === 'guitar' ? '吉他' : '烏克麗麗'} 和弦`;
  return `${input} ${inst} chords`;
}

/** Extra search.list params per language (documented in the README) */
export function searchParams(song: Song): Record<string, string> {
  return song.lang === 'zh' ? { regionCode: 'TW', relevanceLanguage: 'zh-Hant' } : { regionCode: 'US', relevanceLanguage: 'en' };
}
