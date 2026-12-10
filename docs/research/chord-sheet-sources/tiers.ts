/**
 * Sheet-obtainability tiers for one video, from its description only (pure, no I/O).
 *
 *   1  chords importable from the description (sheet_lyrics or progression, see detect.ts)
 *   2  a free, song-specific chord sheet link (chord site, PDF, Drive/Dropbox/Docs, teacher page)
 *   3  a free, song-specific TAB or Guitar Pro link (Songsterr, gtp.tw, .gp/.gpx/.gp5, "TAB" only)
 *   4  a paid or e-mail-gated sheet (Patreon, shop, course, membership, "buy", sign-up)
 *   null  nothing that looks like a sheet for this song
 *
 * A link is judged from its URL and its label (the description line it sits on) only. Third-party
 * pages are never fetched. Precedence per link: not-a-sheet → paid/gated → tab-only → free sheet.
 * A free link must also look song-specific (not a home page, list page, e-book or another song).
 */
import { extractLinks } from '../../../server/src/links.js';
import { analyzeChords, importable } from './detect';
import type { Song } from './songs';

export type Tier = 1 | 2 | 3 | 4;

export interface LinkTier {
  host: string;
  url: string;
  label: string;
  tier: 2 | 3 | 4 | null;
  /** behind a URL shortener: the destination is unknown, the tier comes from the label only */
  shortener: boolean;
  why: string;
}

const hostIn = (host: string, list: string[]) => list.some((h) => host === h || host.endsWith('.' + h));

/** Never a sheet: social, streaming, gear, apps, tip jars, maps, forms */
const NOT_SHEET_HOSTS = [
  'instagram.com', 'facebook.com', 'fb.com', 'twitter.com', 'x.com', 'tiktok.com', 'threads.net', 'spotify.com', 'music.apple.com',
  'apple.co', 'apps.apple.com', 'itunes.apple.com', 'discord.gg', 'discord.com', 'line.me', 'lin.ee', 'twitch.tv', 'soundcloud.com',
  'kkbox.com', 'weibo.com', 'bilibili.com', 'douyin.com', 'snapchat.com', 'pinterest.com', 'reddit.com', 'wa.me', 'forms.gle',
  'paypal.com', 'paypal.me', 'buymeacoffee.com', 'ko-fi.com', 'amazon.com', 'amazon.co.uk', 'amzn.to', 'geni.us', 'sweetwater.com',
  'sjv.io', 'pxf.io', 'i114863.net', 'thomann.de', 'guitarcenter.com', 'redbubble.com', 'creator-spring.com', 'teespring.com',
  'cafepress.com', 'collabs.shop', 'play.google.com', 'wikipedia.org', 'ffm.to', 'lnk.to', 'soundscape.net', 'eepurl.com',
  // tab editors and learning apps (affiliate links, not a sheet for this song)
  'guitar-pro.com', 'go.link',
];

export const SHORTENERS = [
  'bit.ly', 'reurl.cc', 'linktr.ee', 'tinyurl.com', 'goo.gl', 'lihi.cc', 'lihi1.cc', 'lihi1.com', 'pse.is', 'msha.ke', 'shorturl.at',
  'is.gd', 'ow.ly', 'beacons.ai', 'linkin.bio', 'portaly.cc', 'lnk.bio', 'tr.ee', 'rb.gy', 'tiny.cc', 'snbr.link', 'reurl.tw',
];

/** Hosts that sell or gate content (any link to them that names a sheet is tier 4) */
const PAID_HOSTS = [
  'patreon.com', 'gumroad.com', 'payhip.com', 'mymusicsheet.com', 'musicnotes.com', 'sheetmusicplus.com', 'teachable.com',
  'thinkific.com', 'hahow.in', 'pressplay.cc', 'udemy.com', 'kajabi.com', 'skool.com', 'shopee.tw', 'pinkoi.com', 'paidtabs.com',
  'teacherspayteachers.com', '91pu.shop', 'mymusic5.com', 'mymusicfive.com', 'mymusic.st', 'zeczec.com', 'taobao.com',
  'books.com.tw', 'kingstone.com.tw', 'eslite.com', 'myship.7-11.com.tw', 'ecpay.com.tw', 'sellfy.com', 'etsy.com',
];
/** Stores that only sell sheets: a link there is a sheet even without a sheet word */
const SHEET_STORES = ['musicnotes.com', 'paidtabs.com', 'mymusic5.com', 'mymusicfive.com', 'mymusic.st', 'mymusicsheet.com', 'sheetmusicplus.com', '91pu.shop'];

/** Third-party chord sites: the host itself says "chord sheet" */
const CHORD_HOSTS = [
  '91pu.com.tw', 'ultimate-guitar.com', 'chordify.net', 'e-chords.com', 'chordu.com', 'guitartabs.cc', 'chordie.com',
  'ukulele-tabs.com', 'ukutabs.com', 'ukulele-chords.com', 'azchords.com', 'guitaretab.com', 'jitashe.org', '17jita.com', 'yopu.co',
  'ccguitar.cn', 'chongchong.com', 'cifraclub.com', 'cifraclub.com.br', 'chordsworld.com', 'tabs4acoustic.com', 'chordsbase.com',
  'ukulelehunt.com', 'doctoruke.com', 'ukulelecheats.com', 'missoukulele.com', 'kundebrand.com',
];
/** TAB / Guitar Pro sites */
const TAB_HOSTS = ['songsterr.com', 'gtp.tw', '911tabs.com', 'gtp8.com', 'da-tab.cn'];
/** File and page hosts where a teacher parks a sheet */
const FILE_HOSTS = ['drive.google.com', 'docs.google.com', 'dropbox.com', 'mega.nz', 'onedrive.live.com', '1drv.ms', 'box.com', 'notion.so', 'notion.site', 'mediafire.com'];

const TAB_FILE_RE = /\.(gp[345x]?|gpx|gp7|ptb)(\?|#|$)/i;
const PDF_RE = /\.pdf(\?|#|$)/i;

/** Label or path names a sheet of some kind */
const SHEET_RE = /chord|和弦|譜|谱|sheet|\bpdf\b|chart|print|tabs?\b|tablature|cheat ?sheet|acordes|partition|songbook|guitar ?pro|\bgp[345x]?\b/i;
/** Chord-sheet words (a link with these is a chord sheet even if it says TAB too) */
const CHORD_WORD_RE = /chord|和弦|acordes|chart|lyrics|歌詞|歌词|彈唱|弹唱|cheat ?sheet|song ?sheet/i;
/** Tab words (tier 3 when no chord word is present) */
const TAB_WORD_RE = /\btabs?\b|tablature|六線譜|六线谱|指彈譜|指弹谱|guitar ?pro|\bgp[345x]?\b|TAB/;

/** Paid words in the label or path */
const PAID_RE =
  /付費|付费|購買|购买|買譜|买谱|購譜|购谱|贊助|赞助|會員|会员|課程|课程|賣場|卖场|商店|蝦皮|折|優惠|订阅|buy|purchase|\bshop\b|\bstore\b|checkout|\bcart\b|course|membership|\bmembers?\b|premium|patreon|patron|exclusive|marketplace|full version|support (us|me)|\$\s?\d|🛒|💰|\/produk|\/products?\/|\/shop\b|\/store\b|\/checkout|\/premium|\/memberplus|\/member/i;
/** E-mail gates and sign-ups (tier 4, as they cost the user an address) */
const GATED_RE = /e-?mail|mailing list|newsletter|電子報|电子报|寄出|sign ?up|opt-?in|免費獲取|免费获取|enter (0|your)/i;

/** Not a sheet whatever the words say: tools, gear, tips */
const NOT_SHEET_LABEL_RE = /editor|strings?\b|picks?\b|tuner|camera|lens|micro?phone|\bapp\b|app store|android|backing track|play-?along app|subscribe\b|訂閱連結|訂閱 ?subscribe/i;

/** Generic pages: home, lists, catalogues, e-books, courses */
const GENERIC_PATH_RE =
  /^\/?(?:[a-z]{2}\/)?(?:songs?|song[-_]?book(?:\.html)?|songs?-tabs|learn-songs|tabs?(?:\.html)?|top-uke.*|list(?:\.php)?|blog|ebook|free-courses?|courses?|request|support|tipjar|events|newsletter|uke|equipo|yt|enroll|about|learn-more|guitar-tabs|songbooks?|songs\.html|song_book\.html|p\/[^/]+\.html|store\/[^/]+|shop(?:\/.*)?|products\/?|go\/[^/]+|l\/[A-Za-z-]+|marketplace\/.*|courseyt|fellowship|stage2|strumming|premiumx?|ff|5mgs.*|[^/]+-course[^/]*|[^/]+-ebook|the-ultimate-guitar-guide-ebook|beginner-guitar-course|iconic-songbook|ukulele-beginner-course|edit\/about)\/?$/i;
const GENERIC_LABEL_RE = /\bmore\b|\ball\b|playlist|liste|list\b|website|官網|官网|更多|所有|全部|catalog|collection|home ?page|首頁/i;

/** Shortened links: the label must point at this song ("this song", "完整樂譜", the title) */
const SHORT_SPECIFIC_RE = /this song|this lesson|this tutorial|for this|the [\w' ]{0,30}chord (chart|sheet)|完整|這首|这首|本首|本曲|在這|在这|這裡|这里|here|下載|下载/i;
/** ...and must not be a catalogue, an e-book or a lesson on something else */
const SHORT_GENERIC_RE = /song ?book|\bsongs\b|中文歌|英文歌|e-?book|samples?|essentials|tricky|practice|how to|course|lesson ?#|playlist|\d+ ?songs?/i;
/** Funnel subdomains (go.example.com/...): landing pages that usually ask for an e-mail first */
const FUNNEL_HOST_RE = /^(go|get|signup|join|lp|offer|info|pages)\./i;

const STOP = new Set(['the', 'a', 'an', 'on', 'it', 'be', 'i', 'm', 'im', 'you', 'by', 'me', 'there', 'of', 'like']);
const slugWords = (s: string) => s.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && /[a-z]/.test(w));

function titleWords(song: Song): Set<string> {
  const words = [song.title, ...(song.aliases ?? [])].flatMap((t) => slugWords(t)).filter((w) => !STOP.has(w));
  // "knockin" also matches "knocking", "heavens" also matches "heaven"
  return new Set(words.flatMap((w) => [w, w.replace(/s$/, ''), w.replace(/in$/, 'ing')]));
}

/** Path names a different English song (e.g. a Hey Jude page under a Let It Be video) */
function otherSong(song: Song, path: string): boolean {
  if (song.lang !== 'en') return false;
  const words = slugWords(decodeURIComponentSafe(path)).filter((w) => !/^\d+$/.test(w));
  if (words.length < 3) return false;
  const tw = titleWords(song);
  return !words.some((w) => tw.has(w) || tw.has(w.replace(/s$/, '')));
}

function decodeURIComponentSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The link looks like a page or file for one song, not a home page or a list */
function specific(song: Song, path: string, label: string, fileHost: boolean): boolean {
  const p = path.replace(/[?#].*$/, '');
  if (fileHost) return true;
  if (p === '' || p === '/') return false;
  if (GENERIC_PATH_RE.test(p)) return false;
  // a short path with a "more songs" label is a catalogue
  if (p.split('/').filter(Boolean).length <= 1 && slugWords(p).length < 3 && GENERIC_LABEL_RE.test(label) && !/\d{3,}/.test(p)) return false;
  if (otherSong(song, p)) return false;
  return true;
}

export function linkTier(song: Song, url: string, host: string, label: string): LinkTier {
  const path = url.replace(/^https?:\/\/[^/]+/i, '');
  const decodedPath = decodeURIComponentSafe(path);
  const text = `${label} ${decodedPath}`;
  const shortener = hostIn(host, SHORTENERS);
  const out = (tier: LinkTier['tier'], why: string): LinkTier => ({ host, url, label, tier, shortener, why });

  if (hostIn(host, NOT_SHEET_HOSTS) && !hostIn(host, FILE_HOSTS)) return out(null, 'not-a-sheet host');
  const fileHost = hostIn(host, FILE_HOSTS) || PDF_RE.test(url) || TAB_FILE_RE.test(url);
  const sheetStore = hostIn(host, SHEET_STORES);
  const chordHost = hostIn(host, CHORD_HOSTS);
  const tabHost = hostIn(host, TAB_HOSTS) || TAB_FILE_RE.test(url);
  const sheetWord = SHEET_RE.test(text) || PDF_RE.test(url);
  if (!(sheetWord || sheetStore || chordHost || tabHost)) return out(null, 'no sheet signal');
  if (NOT_SHEET_LABEL_RE.test(label) && !CHORD_WORD_RE.test(label) && !chordHost && !tabHost) return out(null, 'tool or gear');

  const paid = hostIn(host, PAID_HOSTS) || PAID_RE.test(text);
  if (paid) return out(4, hostIn(host, PAID_HOSTS) ? 'paid host' : 'paid words');
  if (GATED_RE.test(label)) return out(4, 'e-mail gate');
  if (FUNNEL_HOST_RE.test(host) && !chordHost && !tabHost) return out(4, 'funnel page');

  // shortened links: the path says nothing, so only the label decides song-specificity
  const titleInLabel = [song.title, ...(song.aliases ?? [])].some((t) => label.toLowerCase().includes(t.toLowerCase()));
  const isSpecific = shortener
    ? (titleInLabel || SHORT_SPECIFIC_RE.test(label)) && !SHORT_GENERIC_RE.test(label) && !GENERIC_LABEL_RE.test(label)
    : specific(song, path, label, fileHost);
  if (!isSpecific) return out(null, 'generic page');
  const tabOnly = tabHost || (TAB_WORD_RE.test(text) && !CHORD_WORD_RE.test(text) && !chordHost);
  return out(tabOnly ? 3 : 2, tabOnly ? 'tab' : chordHost ? 'chord site' : fileHost ? 'file' : 'sheet words');
}

export interface VideoTier {
  tier: Tier | null;
  /** best tier when links behind shorteners are ignored */
  tierNoShortener: Tier | null;
  descImportable: boolean;
  links: LinkTier[];
}

/**
 * `sharedUrls`: URLs seen under two or more different songs. Such a link is a catalogue or a
 * funnel, not this song's sheet, so a free tier (2/3) is dropped; a paid one stays tier 4.
 */
export function videoTier(song: Song, description: string, sharedUrls: Set<string> = new Set()): VideoTier {
  const links = extractLinks(description).map((l) => {
    const t = linkTier(song, l.url, l.host, l.label);
    return sharedUrls.has(l.url) && (t.tier === 2 || t.tier === 3) ? { ...t, tier: null, why: 'same link under other songs' } : t;
  });
  const descImportable = importable(analyzeChords(description).cls);
  const best = (ls: LinkTier[]): Tier | null => {
    const ts = ls.map((l) => l.tier).filter((t): t is 2 | 3 | 4 => t != null);
    return ts.length ? (Math.min(...ts) as Tier) : null;
  };
  const withLinks = best(links);
  const noShort = best(links.filter((l) => !l.shortener));
  return {
    tier: descImportable ? 1 : withLinks,
    tierNoShortener: descImportable ? 1 : noShort,
    descImportable,
    links,
  };
}
