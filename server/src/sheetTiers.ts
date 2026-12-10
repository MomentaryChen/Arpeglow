/**
 * 吉他 / 烏克麗麗模式：從影片說明判斷「拿得到譜的難易度」（純函式、不做 I/O、不開啟連結）。
 *
 *   1  說明裡就有可以匯入的和弦（chordText.ts 的 sheet_lyrics / progression）
 *   2  免費、這首歌的和弦譜連結（和弦網站、PDF、雲端硬碟、老師的譜頁）
 *   3  免費、這首歌的 TAB / Guitar Pro（Songsterr、gtp.tw、.gp5，或只寫 TAB）
 *   4  付費或要留 e-mail 的譜（Patreon、商店、課程、會員、「購買」、訂閱電子報）
 *   null  沒有看起來像這首歌的譜
 *
 * 規則移植自 docs/research/chord-sheet-sources/tiers.ts，並補上研究列出的漏判：
 *   - 日文的付費字（会員、購入、ショップ、販売、有料…）與日文的譜字（楽譜、コード譜、TAB譜）
 *   - 泛用的「和弦書 / 歌本 / e-book」頁面（Free Chord Book）不算這首歌的譜
 *   - 導流子網域（go.、get.…）即使是和弦網站，標籤沒提到譜就不算譜；提到譜就算要留 e-mail（tier 4）
 *   - 路徑只有一個長單字、或是中日文路徑，跟使用者的歌名對不上時，視為別首歌的譜
 * 短網址（reurl.cc、bit.ly…）看不到目的地：一律 tier null、kind 'unknown'，標籤提到譜才列出。
 * 研究裡的「同一個網址出現在不同歌曲」規則需要跨搜尋的資料，單次搜尋做不到，沒有移植。
 */
import { extractLinks, type ExtractedLink } from './links.js';
import { staticWarnings } from './linkSafety.js';
import { hasDescriptionChords } from './chordText.js';
import { foldHan } from './hanFold.js';

export type SheetTier = 1 | 2 | 3 | 4;
export type SheetKind = 'chords' | 'tab' | 'pdf' | 'cloud' | 'site' | 'unknown';

export interface SheetLink {
  url: string;
  host: string;
  /** 連結旁邊的文字（去頭尾空白，最多 60 字） */
  label: string;
  kind: SheetKind;
  /** null = 短網址或看不出來 */
  tier: 2 | 3 | 4 | null;
  paid: boolean;
}

export interface SheetInfo {
  /** 最好的 tier；null = 什麼都沒有 */
  sheetTier: SheetTier | null;
  /** 說明裡有可以匯入的和弦（tier 1） */
  descriptionChords: boolean;
  sheets: SheetLink[];
}

const hostIn = (host: string, list: readonly string[]) => list.some((h) => host === h || host.endsWith('.' + h));

/** 一定不是譜：社群、串流、器材、App、贊助、表單 */
const NOT_SHEET_HOSTS = [
  'instagram.com', 'facebook.com', 'fb.com', 'twitter.com', 'x.com', 'tiktok.com', 'threads.net', 'spotify.com', 'music.apple.com',
  'apple.co', 'apps.apple.com', 'itunes.apple.com', 'discord.gg', 'discord.com', 'line.me', 'lin.ee', 'twitch.tv', 'soundcloud.com',
  'kkbox.com', 'weibo.com', 'bilibili.com', 'douyin.com', 'snapchat.com', 'pinterest.com', 'reddit.com', 'wa.me', 'forms.gle',
  'paypal.com', 'paypal.me', 'buymeacoffee.com', 'ko-fi.com', 'amazon.com', 'amazon.co.uk', 'amazon.co.jp', 'amzn.to', 'geni.us',
  'sweetwater.com', 'sjv.io', 'pxf.io', 'i114863.net', 'thomann.de', 'guitarcenter.com', 'redbubble.com', 'creator-spring.com',
  'teespring.com', 'cafepress.com', 'collabs.shop', 'play.google.com', 'wikipedia.org', 'ffm.to', 'lnk.to', 'smarturl.it',
  'soundscape.net', 'eepurl.com', 'pledgemusic.com', 'kickstarter.com',
  // 譜面編輯軟體、學習 App 的推薦連結（不是這首歌的譜）
  'guitar-pro.com', 'go.link',
];

/** 短網址：看不到目的地 */
export const SHEET_SHORTENERS = [
  'bit.ly', 'bitly.com', 'j.mp', 'reurl.cc', 'reurl.tw', 'linktr.ee', 'tinyurl.com', 'goo.gl', 'lihi.cc', 'lihi1.cc', 'lihi1.com',
  'lihi2.cc', 'lihi3.cc', 'pse.is', 'msha.ke', 'shorturl.at', 'is.gd', 'v.gd', 'ow.ly', 'buff.ly', 'beacons.ai', 'linkin.bio',
  'portaly.cc', 'lnk.bio', 'tr.ee', 'rb.gy', 'tiny.cc', 'snbr.link', 'cutt.ly', 't.ly', 'rebrand.ly', 's.id', 't.co',
];

/** 販售或需要會員的網站 */
const PAID_HOSTS = [
  'patreon.com', 'gumroad.com', 'payhip.com', 'mymusicsheet.com', 'musicnotes.com', 'sheetmusicplus.com', 'teachable.com',
  'thinkific.com', 'hahow.in', 'pressplay.cc', 'udemy.com', 'kajabi.com', 'skool.com', 'shopee.tw', 'pinkoi.com', 'paidtabs.com',
  'teacherspayteachers.com', '91pu.shop', 'mymusic5.com', 'mymusicfive.com', 'mymusic.st', 'zeczec.com', 'taobao.com',
  'books.com.tw', 'kingstone.com.tw', 'eslite.com', 'myship.7-11.com.tw', 'ecpay.com.tw', 'sellfy.com', 'etsy.com',
  // 日本：樂譜商店、會員制平台
  'fanicon.net', 'fanbox.cc', 'booth.pm', 'base.shop', 'thebase.in', 'stores.jp', 'piascore.com', 'at-elise.com',
  'ci-en.net', 'dlsite.com',
];
/** 只賣譜的商店：沒有「譜」字也算譜 */
const SHEET_STORES = [
  'musicnotes.com', 'paidtabs.com', 'mymusic5.com', 'mymusicfive.com', 'mymusic.st', 'mymusicsheet.com', 'sheetmusicplus.com', '91pu.shop',
  'piascore.com', 'at-elise.com',
];

/** 第三方和弦網站：網域本身就代表和弦譜 */
const CHORD_HOSTS = [
  '91pu.com.tw', 'ultimate-guitar.com', 'chordify.net', 'e-chords.com', 'chordu.com', 'guitartabs.cc', 'chordie.com',
  'ukulele-tabs.com', 'ukutabs.com', 'ukulele-chords.com', 'azchords.com', 'guitaretab.com', 'jitashe.org', '17jita.com', 'yopu.co',
  'ccguitar.cn', 'chongchong.com', 'cifraclub.com', 'cifraclub.com.br', 'chordsworld.com', 'tabs4acoustic.com', 'chordsbase.com',
  'ukulelehunt.com', 'doctoruke.com', 'ukulelecheats.com', 'missoukulele.com', 'kundebrand.com', 'ufret.jp', 'chordwiki.org',
  'gakufu.gakki.me',
];
/** TAB / Guitar Pro 網站 */
const TAB_HOSTS = ['songsterr.com', 'gtp.tw', '911tabs.com', 'gtp8.com', 'da-tab.cn'];
/** 老師放譜的雲端檔案 / 頁面服務 */
const FILE_HOSTS = ['drive.google.com', 'docs.google.com', 'dropbox.com', 'mega.nz', 'onedrive.live.com', '1drv.ms', 'box.com', 'notion.so', 'notion.site', 'mediafire.com'];

const TAB_FILE_RE = /\.(gp[345x]?|gpx|gp7|ptb)(\?|#|$)/i;
const PDF_RE = /\.pdf(\?|#|$)/i;

/** 標籤或路徑提到某種譜 */
const SHEET_RE =
  /chord|和弦|譜|谱|sheet|\bpdf\b|chart|print|tabs?\b|tablature|cheat ?sheet|acordes|partition|songbook|guitar ?pro|\bgp[345x]?\b|楽譜|譜面|コード|タブ/i;
/** 和弦譜的字（同時寫了 TAB 也算和弦譜） */
const CHORD_WORD_RE = /chord|和弦|acordes|chart|lyrics|歌詞|歌词|彈唱|弹唱|cheat ?sheet|song ?sheet|コード/i;
/** TAB 的字（沒有和弦字時是 tier 3） */
const TAB_WORD_RE = /tabs?\b|tablature|六線譜|六线谱|指彈譜|指弹谱|guitar ?pro|\bgp[345x]?\b|タブ譜|tab譜|タブ/i;

/** 標籤或路徑裡的付費字（中、英、日） */
const PAID_RE = new RegExp(
  [
    // 中文
    '付費|付费|購買|购买|買譜|买谱|購譜|购谱|贊助|赞助|會員|会员|課程|课程|賣場|卖场|商店|蝦皮|折扣|優惠|订阅|訂購|订购|售價|售价|元起|NT\\$',
    // 日文：会員、購入、ショップ、販売、有料、メンバー、ストア、カート、注文、サロン、ファンクラブ
    '会員|購入|ショップ|販売|有料|メンバー|ストア|カート|注文|オンラインサロン|ファンクラブ|定期購読|ダウンロード販売|円',
    // 英文
    'buy|purchase|\\bshop\\b|\\bstore\\b|checkout|\\bcart\\b|course|membership|\\bmembers?\\b|premium|patreon|patron|exclusive|marketplace|full version|support (us|me)|\\bjoin\\b|\\$\\s?\\d|🛒|💰',
    // 路徑
    '\\/produk|\\/products?\\/|\\/shop\\b|\\/store\\b|\\/checkout|\\/premium|\\/memberplus|\\/member|\\/items?\\/',
  ].join('|'),
  'i',
);
/** 要留 e-mail 或註冊（使用者得付出 e-mail，算 tier 4） */
const GATED_RE = /e-?mail|mailing list|newsletter|電子報|电子报|寄出|sign ?up|opt-?in|免費獲取|免费获取|enter (0|your)|メルマガ|登録/i;

/** 不管寫什麼都不是譜：工具、器材、App */
const NOT_SHEET_LABEL_RE = /editor|strings?\b|picks?\b|tuner|camera|lens|micro?phone|\bapp\b|app store|android|backing track|play-?along app|subscribe\b|訂閱連結|訂閱 ?subscribe|チャンネル登録/i;

/** 泛用頁面：首頁、清單、目錄、電子書、課程 */
const GENERIC_PATH_RE =
  /^\/?(?:[a-z]{2}\/)?(?:songs?|song[-_]?book(?:\.html)?|songs?-tabs|learn-songs|tabs?(?:\.html)?|top-uke.*|list(?:\.php)?|blog|ebook|free-courses?|courses?|request|support|tipjar|events|newsletter|uke|equipo|yt|enroll|about|learn-more|guitar-tabs|songbooks?|songs\.html|song_book\.html|p\/[^/]+\.html|store\/[^/]+|shop(?:\/.*)?|products\/?|go\/[^/]+|l\/[A-Za-z-]+|marketplace\/.*|courseyt|fellowship|stage2|strumming|premiumx?|ff|5mgs.*|[^/]+-course[^/]*|[^/]+-ebook|[^/]*chord-?books?[^/]*|[^/]*song-?books?[^/]*|free-[^/]*(?:guide|book|pack|bundle)[^/]*|the-ultimate-guitar-guide-ebook|beginner-guitar-course|iconic-songbook|ukulele-beginner-course|edit\/about)\/?$/i;
const GENERIC_LABEL_RE =
  /\bmore\b|\ball\b|playlist|liste|list\b|website|官網|官网|更多|所有|全部|catalog|collection|home ?page|首頁|chord ?books?|song ?books?|e-?books?|\bguide\b|bundle|\bpack\b|library|starter kit|一覧|まとめ/i;
/** 短網址的標籤是目錄 / 電子書 / 別的課程 */
const SHORT_GENERIC_RE = /song ?book|\bsongs\b|中文歌|英文歌|e-?book|samples?|essentials|tricky|practice|how to|course|lesson ?#|playlist|\d+ ?songs?/i;
/** 導流子網域（go.example.com/...）：落地頁，通常要先留 e-mail */
const FUNNEL_HOST_RE = /^(go|get|signup|join|lp|offer|info|pages)\./i;

/** 單一路徑片段裡不代表歌名的字 */
const PATH_GENERIC_WORDS =
  /^(?:index|home|main|page|post|posts|article|blog|song|songs|chord|chords|tab|tabs|sheet|sheets|guitar|ukulele|uke|lesson|lessons|tutorial|download|downloads|free|music|view|show|detail|details|archives?|category|tag|html?|php|aspx?|pdf|file|files|view|edit|share)$/;

const decodeSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const slugWords = (s: string) =>
  s.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && /[a-z]/.test(w));
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** 判斷「這首歌」用的資料：使用者輸入的歌名關鍵詞（已去掉樂器字，見 searchProfiles） */
export interface SongContext {
  /** relevance.queryTerms 的結果：拉丁字是整個字，中日文是 bigram */
  terms: string[];
}

/** 路徑看起來是另一首歌的頁面（只有在能判斷時才回傳 true） */
export function otherSong(ctx: SongContext, path: string): boolean {
  const latin = ctx.terms.filter((t) => !CJK_RE.test(t) && !/^\d+$/.test(t));
  const cjk = ctx.terms.filter((t) => CJK_RE.test(t));
  const decoded = decodeSafe(path.replace(/[?#].*$/, ''));
  // 中日文路徑（91pu 以外的老師網站常這樣寫）：路徑裡有中日文，但一個 bigram 都對不上
  if (cjk.length > 0 && CJK_RE.test(decoded)) {
    const folded = foldHan(decoded.replace(/[^\p{L}\p{N}]+/gu, ''));
    if (!cjk.some((t) => folded.includes(foldHan(t)))) return true;
  }
  if (latin.length === 0) return false;
  const words = slugWords(decoded).filter((w) => !/^\d+$/.test(w));
  const termSet = new Set(latin.flatMap((w) => [w, w.replace(/s$/, ''), w.replace(/in$/, 'ing'), w.replace(/'/g, '')]));
  const hits = (w: string) => termSet.has(w) || termSet.has(w.replace(/s$/, ''));
  // 三個字以上的路徑（hey-jude-chords），沒有一個字是歌名 → 別首歌
  if (words.length >= 3) return !words.some(hits);
  // 只有一個長單字的路徑（/heyjude）：把歌名的字黏起來比對
  const segs = decoded.split('/').filter(Boolean);
  const last = (segs[segs.length - 1] ?? '').toLowerCase().replace(/\.(html?|php|aspx?|pdf)$/, '');
  if (segs.length >= 1 && /^[a-z]{6,}$/.test(last) && !PATH_GENERIC_WORDS.test(last)) {
    return !latin.some((t) => t.length >= 3 && last.includes(t.replace(/'/g, '')));
  }
  return false;
}

/** 這個連結是這首歌的頁面或檔案，不是首頁或清單 */
function specific(ctx: SongContext, path: string, label: string, fileHost: boolean): boolean {
  const p = path.replace(/[?#].*$/, '');
  if (GENERIC_LABEL_RE.test(label) && /chord ?books?|song ?books?|e-?books?|\bguide\b|bundle|\bpack\b|library/i.test(label)) return false;
  if (fileHost) return true;
  if (p === '' || p === '/') return false;
  if (GENERIC_PATH_RE.test(p)) return false;
  // 很短的路徑配上「更多歌曲」的標籤 → 目錄
  if (p.split('/').filter(Boolean).length <= 1 && slugWords(p).length < 3 && GENERIC_LABEL_RE.test(label) && !/\d{3,}/.test(p)) return false;
  if (otherSong(ctx, p)) return false;
  return true;
}

function kindOf(opts: { tab: boolean; chordHost: boolean; pdf: boolean; cloud: boolean; chordWord: boolean }): SheetKind {
  if (opts.tab) return 'tab';
  if (opts.pdf) return 'pdf';
  if (opts.cloud) return 'cloud';
  if (opts.chordHost || opts.chordWord) return 'chords';
  return 'site';
}

/** 連結安全的靜態規則有 danger（執行檔、內網位址、夾帶帳密…）就不列出 */
const unsafe = (url: string) => staticWarnings(url).some((w) => w.level === 'danger');

const trimLabel = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 60).trim();

/**
 * 判斷一個連結的 tier；不是譜回傳 null（不列在 sheets 裡）。
 * 順序：連結安全（danger 不列）→ 不是譜 → 短網址 → 付費 / 要 e-mail → 不是這首歌 → TAB 或和弦譜。
 */
export function classifySheetLink(ctx: SongContext, url: string, host: string, rawLabel: string): SheetLink | null {
  const label = trimLabel(rawLabel);
  const path = url.replace(/^https?:\/\/[^/]+/i, '');
  const text = `${label} ${decodeSafe(path)}`;
  if (unsafe(url)) return null;
  if (hostIn(host, NOT_SHEET_HOSTS) && !hostIn(host, FILE_HOSTS)) return null;

  const paidWords = PAID_RE.test(text) || GATED_RE.test(label);
  if (hostIn(host, SHEET_SHORTENERS)) {
    // 短網址：只看標籤；有提到譜、不是目錄才列出，tier 一律未知
    if (!SHEET_RE.test(label) || NOT_SHEET_LABEL_RE.test(label)) return null;
    if (SHORT_GENERIC_RE.test(label) || GENERIC_LABEL_RE.test(label)) return null;
    return { url, host, label, kind: 'unknown', tier: null, paid: paidWords };
  }

  const pdf = PDF_RE.test(url);
  const cloud = hostIn(host, FILE_HOSTS);
  const fileLike = cloud || pdf || TAB_FILE_RE.test(url);
  const funnel = FUNNEL_HOST_RE.test(host);
  const sheetStore = hostIn(host, SHEET_STORES);
  // 導流子網域的網域不代表譜（go.ukulelecheats.com 是落地頁），要看標籤
  const chordHost = hostIn(host, CHORD_HOSTS) && !funnel;
  const tabHost = (hostIn(host, TAB_HOSTS) && !funnel) || TAB_FILE_RE.test(url);
  const sheetWord = SHEET_RE.test(text) || pdf;
  if (!(sheetWord || sheetStore || chordHost || tabHost)) return null;
  if (NOT_SHEET_LABEL_RE.test(label) && !CHORD_WORD_RE.test(label) && !chordHost && !tabHost) return null;

  const chordWord = CHORD_WORD_RE.test(text);
  const tabOnly = tabHost || (TAB_WORD_RE.test(text) && !chordWord && !chordHost);
  const kind = kindOf({ tab: tabOnly, chordHost, pdf, cloud, chordWord });
  const paid = hostIn(host, PAID_HOSTS) || paidWords || (funnel && !chordHost && !tabHost);
  if (paid) return { url, host, label, kind, tier: 4, paid: true };

  if (!specific(ctx, path, label, fileLike)) return null;
  return { url, host, label, kind, tier: tabOnly ? 3 : 2, paid: false };
}


const tierRank = (t: SheetLink['tier']) => (t == null ? 9 : t);

/** 從說明的連結挑出譜連結（依 tier 排序，同 tier 保持說明中的順序） */
export function sheetLinks(ctx: SongContext, links: ExtractedLink[]): SheetLink[] {
  const out: SheetLink[] = [];
  for (const l of links) {
    const s = classifySheetLink(ctx, l.url, l.host, l.label);
    if (s) out.push(s);
  }
  return out.map((s, i) => [s, i] as const).sort((a, b) => tierRank(a[0].tier) - tierRank(b[0].tier) || a[1] - b[1]).map(([s]) => s);
}

/** 影片的最佳 tier：說明有和弦就是 1，否則是最好的連結 */
export function bestTier(descriptionChords: boolean, sheets: SheetLink[]): SheetTier | null {
  if (descriptionChords) return 1;
  const ts = sheets.map((s) => s.tier).filter((t): t is 2 | 3 | 4 => t != null);
  return ts.length ? (Math.min(...ts) as SheetTier) : null;
}

export function sheetInfo(ctx: SongContext, description: string, links: ExtractedLink[] = extractLinks(description)): SheetInfo {
  const descriptionChords = hasDescriptionChords(description);
  const sheets = sheetLinks(ctx, links);
  return { sheetTier: bestTier(descriptionChords, sheets), descriptionChords, sheets };
}
