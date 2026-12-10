/**
 * Heuristics for the chord-sheet-sources study: relevance, chord detection, link classes.
 * Pure functions, no I/O. The chord core decides what a chord name is.
 */
import { isChordName, normalizeChord } from '../../../packages/midi-core/src/chords';
import { parseChordSheet, sheetChords } from '../../../packages/midi-core/src/chordSheet';
import { extractLinks } from '../../../server/src/links.js';
import { foldHan } from '../../../server/src/hanFold.js';
import type { Instrument, Song } from './songs';

// ---------------------------------------------------------------- relevance

const norm = (s: string) =>
  foldHan(s.normalize('NFKC').toLowerCase().replace(/[’']/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim());
const squash = (s: string) => norm(s).replace(/ /g, '');

const INST_RE: Record<Instrument, RegExp> = {
  guitar: /guitar|吉他|gtr|ギター/i,
  ukulele: /ukulele|\buke\b|烏克麗麗|乌克丽丽|尤克里里|烏克|乌克|ウクレレ/i,
};

export interface Relevance {
  songInTitle: boolean;
  songInText: boolean;
  instrument: boolean;
  otherInstrumentOnly: boolean;
  relevant: boolean;
}

export function relevance(song: Song, inst: Instrument, title: string, description: string): Relevance {
  const names = [song.title, ...(song.aliases ?? [])].map(squash);
  const t = squash(title);
  const d = squash(description.slice(0, 1500));
  const songInTitle = names.some((n) => t.includes(n));
  const artistHit = t.includes(squash(song.artist)) || d.includes(squash(song.artist));
  const songInText = songInTitle || (names.some((n) => d.includes(n)) && artistHit);
  const other: Instrument = inst === 'guitar' ? 'ukulele' : 'guitar';
  const instTitle = INST_RE[inst].test(title);
  const instAny = instTitle || INST_RE[inst].test(description.slice(0, 1500));
  // A title that names only the other instrument is a different product (e.g. a ukulele video in a guitar search)
  const otherInstrumentOnly = INST_RE[other].test(title) && !instTitle;
  return { songInTitle, songInText, instrument: instAny, otherInstrumentOnly, relevant: songInText && instAny && !otherInstrumentOnly };
}

export function isShort(title: string, description: string, durationSec: number | null): boolean {
  return /#shorts?\b/i.test(`${title}\n${description}`) || (durationSec != null && durationSec <= 60);
}

export function isoSeconds(iso?: string): number | null {
  const m = iso?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

// ---------------------------------------------------------------- chord detection

/** Full-width → half-width, ♯/♭ → #/b */
function prep(line: string): string {
  return line.normalize('NFKC').replace(/♯/g, '#').replace(/♭/g, 'b');
}

/** Strip timestamps, a leading section label, repeat marks and decoration */
function stripNoise(line: string): { body: string; label: string | null } {
  let s = line.replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ');
  let label: string | null = null;
  const m = /^\s*([^:：|\[\]]{1,30})[:：]\s*([^:：]*)$/.exec(s);
  if (m && !isChordName(m[1].trim())) {
    label = m[1].trim();
    s = m[2];
  }
  s = s.replace(/[(\[]?\s*[x×*]\s*\d+\s*[)\]]?/gi, ' ').replace(/\b\d+\s*[x×]\b/gi, ' ');
  return { body: s, label };
}

const SPLIT_RE = /[\s|,，、→>~·•\-–—=]+|\/\/|(?:\s\/\s)/;

function tokenChord(tok: string): string | null {
  const t = tok.replace(/^[(\[{"'`*.]+|[)\]}"'`*.;:!?]+$/g, '');
  if (!t) return null;
  return isChordName(t) ? normalizeChord(t) : null;
}

export type LineKind = 'inline' | 'chords' | 'numeric' | 'text' | 'blank';

export interface LineInfo {
  kind: LineKind;
  chords: string[];
  label: string | null;
  /** inline line: has words besides the bracketed chords */
  hasText?: boolean;
  bars?: boolean;
}

const LETTERS = /[\p{L}]/u;
const TUNINGS = new Set(['EADGBE', 'EADGB', 'EADG', 'GCEA', 'DGBE', 'ADF#B']);

export function classifyLine(raw: string): LineInfo {
  const line = prep(raw);
  if (!line.trim()) return { kind: 'blank', chords: [], label: null };

  // ChordPro inline: two or more bracketed chord names
  const bracket = [...line.matchAll(/\[([^\]\n]{1,12})\]/g)].map((m) => m[1].trim());
  const bracketChords = bracket.filter((b) => isChordName(b)).map(normalizeChord);
  if (bracketChords.length >= 2) {
    const rest = line.replace(/\[[^\]\n]{1,12}\]/g, '');
    return { kind: 'inline', chords: bracketChords, label: null, hasText: LETTERS.test(rest) };
  }

  // Tuning lines ("Tuning: G–C–E–A", "E A D G B E") are string names, not chords
  if (/tuning|調音|调音|定弦/i.test(line)) return { kind: 'text', chords: [], label: null };
  const { body, label } = stripNoise(line);
  if (TUNINGS.has(body.replace(/[^A-Ga-g#b]/g, '').toUpperCase())) return { kind: 'text', chords: [], label };
  const tokens = body.split(SPLIT_RE).map((t) => t.trim()).filter(Boolean);
  if (tokens.length >= 2) {
    const chords = tokens.map(tokenChord);
    const valid = chords.filter((c): c is string => c != null);
    const distinct = new Set(valid);
    // Guard single-letter collisions ("A", "E" in prose): need two distinct chords and a high share
    const ratio = valid.length / tokens.length;
    // two bare letters ("A E") only count when spaced out like a chord line above lyrics
    const allPlainLetters = valid.every((c) => /^[A-G]$/.test(c)) && tokens.length < 3 && !/\S\s{3,}\S|[|\-–→]/.test(body);
    if (valid.length >= 2 && distinct.size >= 2 && ratio >= 0.75 && !allPlainLetters) {
      return { kind: 'chords', chords: valid, label, bars: /\|/.test(body) };
    }
    // Number / degree progressions (1645, 4536251, I V vi IV) — not parseable by the chord core
    const numeric = tokens.filter((t) => /^(?:[1-7]m?7?)+$|^(?:b?(?:VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i))(?:m|7|maj7|°)?$/.test(t));
    if (numeric.length >= 4 && numeric.length / tokens.length >= 0.8) return { kind: 'numeric', chords: [], label };
    if (tokens.length === 1 && /^[1-7]{4,8}$/.test(tokens[0]) && label) return { kind: 'numeric', chords: [], label };
  }
  return { kind: 'text', chords: [], label };
}

export type ChordClass = 'sheet_lyrics' | 'progression' | 'list' | 'none';

export interface ChordReport {
  cls: ChordClass;
  formats: string[];
  chordLines: number;
  inlineLines: number;
  aboveLyrics: number;
  numericLines: number;
  chordTokens: number;
  distinct: string[];
  /** first few chords in order (for the report: at most 8 tokens) */
  head: string[];
  capo: boolean;
  key: boolean;
  /** "chords used:" style summary label seen */
  listLabel: boolean;
  /** chord-core parse of inline/bar content: number of valid chords recovered */
  coreChords: number;
  /** indexes of chord lines (for hand checks) */
  lineIdx: number[];
}

const CAPO_RE = /capo|移調夾|移调夹|變調夾|变调夹|夾\s*\d|夹\s*\d|[1-9]\s*格|fret\s*\d/i;
const KEY_RE = /\bkey\s*(?:of|:|：|=)?\s*[A-G][#b]?m?\b|原調|原调|[A-G][#b]?\s*調|[A-G][#b]?调|選調|选调|\bin the key\b|tuning/i;
const LIST_LABEL_RE = /chords?\s*(used|needed|you need|in this song)?\s*[:：]|和弦\s*[:：]|用到的和弦|使用和弦|和弦有/i;

export function analyzeChords(text: string): ChordReport {
  const lines = text.split(/\r?\n/);
  const info = lines.map(classifyLine);
  let chordLines = 0, inlineLines = 0, aboveLyrics = 0, numericLines = 0, tokens = 0;
  const all: string[] = [];
  const formats = new Set<string>();
  const lineIdx: number[] = [];
  let listLabel = false;
  let coreText = '';
  info.forEach((li, i) => {
    if (li.kind === 'inline') {
      inlineLines++;
      lineIdx.push(i);
      formats.add(li.hasText ? 'inline-chordpro-lyrics' : 'inline-chordpro');
      coreText += lines[i] + '\n';
    } else if (li.kind === 'chords') {
      chordLines++;
      lineIdx.push(i);
      if (li.bars) { formats.add('bars'); coreText += prep(lines[i]) + '\n'; }
      // chords above lyrics: next non-blank line is text with letters and no URL
      const next = info[i + 1];
      if (next && next.kind === 'text' && LETTERS.test(lines[i + 1]) && !/https?:/.test(lines[i + 1]) && !next.label) {
        aboveLyrics++;
        formats.add('above-lyrics');
      } else if (!li.bars) formats.add('plain-lines');
      if (li.label && LIST_LABEL_RE.test(li.label + ':')) listLabel = true;
    } else if (li.kind === 'numeric') {
      numericLines++;
      formats.add('numeric');
    }
    if (LIST_LABEL_RE.test(prep(lines[i]))) listLabel = listLabel || li.kind === 'chords' || info[i + 1]?.kind === 'chords';
    tokens += li.chords.length;
    all.push(...li.chords);
  });
  const coreChords = coreText ? sheetChords(parseChordSheet(coreText)).length : 0;
  const distinct = [...new Set(all)];
  const total = chordLines + inlineLines;
  let cls: ChordClass = 'none';
  const lyricsInline = info.filter((l) => l.kind === 'inline' && l.hasText).length;
  if (lyricsInline >= 3 || aboveLyrics >= 3) cls = 'sheet_lyrics';
  else if (total >= 2 && tokens >= 6 && !(listLabel && total <= 2 && tokens <= 10)) cls = 'progression';
  else if (total >= 1 && formats.has('bars') && tokens >= 4) cls = 'progression';
  else if (total >= 1) cls = 'list';
  return {
    cls,
    formats: [...formats],
    chordLines,
    inlineLines,
    aboveLyrics,
    numericLines,
    chordTokens: tokens,
    distinct,
    head: all.slice(0, 8),
    capo: CAPO_RE.test(text),
    key: KEY_RE.test(text),
    listLabel,
    coreChords,
    lineIdx,
  };
}

export const importable = (c: ChordClass) => c === 'sheet_lyrics' || c === 'progression';

// ---------------------------------------------------------------- links

/**
 * chord_library: third-party chord/tab sites (the "import from a chord site" idea).
 * creator_site: anything else, mostly the teacher's own site or course funnel; it may or may not
 * host a free sheet, and we do not fetch it to find out.
 */
export type LinkClass = 'chord_library' | 'paid' | 'shortener' | 'file' | 'social' | 'creator_site';

const HOSTS: Record<Exclude<LinkClass, 'creator_site'>, string[]> = {
  chord_library: [
    '91pu.com.tw', 'ultimate-guitar.com', 'chordify.net', 'songsterr.com', 'e-chords.com', 'chordu.com', 'guitartabs.cc',
    'chordie.com', 'ukulele-tabs.com', 'ukutabs.com', 'ukulele-chords.com', 'azchords.com', 'guitaretab.com', '911tabs.com',
    'jitashe.org', '17jita.com', 'yopu.co', 'ccguitar.cn', 'chongchong.com', 'gtp8.com', 'cifraclub.com', 'cifraclub.com.br',
    'chordsworld.com', 'guitar-chord.org', 'tabs4acoustic.com', 'chordsbase.com', 'ukulelehunt.com', 'chords-and-tabs.net',
    'doctoruke.com', 'sanjoseukeclub.org', 'ukulele-chords.com',
  ],
  paid: [
    'patreon.com', 'gumroad.com', 'payhip.com', 'mymusicsheet.com', 'musicnotes.com', 'sheetmusicplus.com', 'ko-fi.com',
    'buymeacoffee.com', 'teachable.com', 'thinkific.com', 'hahow.in', 'pressplay.cc', 'udemy.com', 'kajabi.com', 'shopee.tw',
    'pinkoi.com', 'paidtabs.com', 'teacherspayteachers.com', '91pu.shop', 'mymusic5.com', 'mymusicfive.com', 'zeczec.com',
    'taobao.com', 'books.com.tw', 'kingstone.com.tw', 'eslite.com', 'myship.7-11.com.tw', 'ecpay.com.tw',
  ],
  shortener: [
    'bit.ly', 'reurl.cc', 'linktr.ee', 'tinyurl.com', 'goo.gl', 'lihi.cc', 'lihi1.cc', 'lihi1.com', 'pse.is', 'msha.ke',
    'shorturl.at', 'is.gd', 'ow.ly', 'beacons.ai', 'linkin.bio', 'portaly.cc', 'lnk.bio', 'tr.ee', 'rb.gy', 'tiny.cc', 'snbr.link',
  ],
  file: ['drive.google.com', 'docs.google.com', 'dropbox.com', 'mega.nz', 'onedrive.live.com', '1drv.ms'],
  social: [
    'instagram.com', 'facebook.com', 'fb.com', 'twitter.com', 'x.com', 'tiktok.com', 'threads.net', 'spotify.com', 'music.apple.com',
    'apple.co', 'itunes.apple.com', 'discord.gg', 'discord.com', 'line.me', 'lin.ee', 'twitch.tv', 'soundcloud.com', 'kkbox.com',
    'weibo.com', 'bilibili.com', 'douyin.com', 'snapchat.com', 'pinterest.com', 'wa.me', 'forms.gle', 'paypal.com', 'paypal.me',
    // shops and affiliate links for gear
    'amazon.com', 'amazon.co.uk', 'amzn.to', 'geni.us', 'sweetwater.com', 'sjv.io', 'pxf.io', 'i114863.net', 'thomann.de', 'guitarcenter.com',
    'redbubble.com', 'creator-spring.com', 'play.google.com', 'wikipedia.org', 'ffm.to', 'lnk.to', 'mymusic.st',
  ],
};

export function linkClass(host: string, url: string): LinkClass {
  if (/\.pdf(\?|$)/i.test(url)) return 'file';
  for (const [cls, list] of Object.entries(HOSTS) as [LinkClass, string[]][]) {
    if (list.some((h) => host === h || host.endsWith('.' + h))) return cls;
  }
  return 'creator_site';
}

/** The link's own text or URL says it is a chord sheet / tab / PDF (whatever the host) */
const SHEET_LABEL_RE = /chord|tab\b|tabs|songsheet|song sheet|sheet|pdf|lyrics|譜|谱|和弦|歌詞|歌词/i;

export interface LinkInfo { host: string; cls: LinkClass; label: string; sheet: boolean }

export function classifyLinks(text: string): LinkInfo[] {
  return extractLinks(text).map((l) => ({
    host: l.host,
    cls: linkClass(l.host, l.url),
    label: l.label,
    sheet: SHEET_LABEL_RE.test(l.label) || SHEET_LABEL_RE.test(l.url.replace(/^https?:\/\/[^/]+/, '')),
  }));
}

/** Chord-site names mentioned without a link ("chords on Ultimate Guitar", "91譜") */
export const SITE_MENTION_RE = /ultimate[\s-]?guitar|91\s*譜|91pu|chordify|songsterr|e-chords|chordu|蟲蟲吉他|虫虫吉他|吉他社/i;
