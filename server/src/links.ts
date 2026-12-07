export type LinkKind = 'midi' | 'download' | 'other';

export interface ExtractedLink {
  url: string;
  host: string;
  /** 連結所在那一行的文字（去掉網址），通常是作者寫的說明，例如「MIDI:」 */
  label: string;
  kind: LinkKind;
  /** 來自已確認採自由授權 / 公有領域政策的網站（見 TRUSTED_HOSTS） */
  trusted: boolean;
}

/**
 * 已確認網站本身聲明採自由授權或公有領域的來源（2026-12-04 查證）：
 *   - mutopiaproject.org：legal.html 聲明所有樂曲採 Creative Commons（CC BY / CC BY-SA）或公有領域，授權依各曲而定
 *   - imslp.org：聲明收錄公有領域作品與自由授權（CC BY / BY-SA / CC0）作品，依加拿大著作權法判斷
 * 未列入：bitmidi.com（網站無授權聲明、來源不明）、musescore.com（未能查證，網站拒絕存取）、piano-midi.de（未能查證）
 * 「trusted」與連結種類（MIDI / 下載）分開判斷：這些網站不一定提供 MIDI 檔。
 */
export const TRUSTED_HOSTS = ['mutopiaproject.org', 'imslp.org'];

/** 常見的 MIDI 分享站 */
const MIDI_HOSTS = [
  'musescore.com',
  'onlinesequencer.net',
  'bitmidi.com',
  'midishow.com',
  'freemidi.org',
  'midiworld.com',
  'flat.io',
];


/** 常見的檔案分享 / 創作者販售平台（作者常把 MIDI 放在這些地方） */
const DOWNLOAD_HOSTS = [
  'drive.google.com',
  'docs.google.com',
  'mega.nz',
  'dropbox.com',
  'mediafire.com',
  'patreon.com',
  'gumroad.com',
  'ko-fi.com',
  'payhip.com',
  'sellfy.com',
  'buymeacoffee.com',
  'onedrive.live.com',
  '1drv.ms',
  'linktr.ee',
];

/** 常見的 MIDI / 檔案分享網站（連結安全檢查時顯示為「常見分享站」） */
export const KNOWN_SHARE_HOSTS = [...MIDI_HOSTS, ...DOWNLOAD_HOSTS];

/** 只拿來判斷「有沒有網址」（.test）：不帶 g 旗標，沒有 lastIndex 狀態 */
const HAS_URL_RE = /https?:\/\/[^\s<>"'）)】」]+/i;
/** 只拿來取出 / 移除所有網址（.match / .replace）：這兩個方法每次都從頭比對，不受 lastIndex 影響 */
const URL_RE = new RegExp(HAS_URL_RE.source, 'gi');
const MIDI_WORD_RE = /\bmidi\b|\.mid\b|ミディ/i;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function matchesHost(host: string, list: string[]): boolean {
  return list.some((h) => host === h || host.endsWith('.' + h));
}

/** 從影片說明中抽出所有連結，並判斷哪些可能是 MIDI 下載連結 */
export function extractLinks(description: string): ExtractedLink[] {
  const results: ExtractedLink[] = [];
  const seen = new Set<string>();
  const lines = description.split(/\r?\n/);

  lines.forEach((line, i) => {
    const urls = line.match(URL_RE);
    if (!urls) return;
    // 作者常寫成「MIDI ↓」然後下一行才放網址，所以這一行沒有說明文字時才參考上一行；
    // 這一行已有自己的說明（例如「SHEET MUSIC: …」）就只看這一行，避免被上一行的 MIDI 誤判
    const prevLine = lines[i - 1] ?? '';
    const ownText = line.replace(URL_RE, '').replace(/[\s:：\-–—|>→↓⬇👇➤•·()（）]+/gu, '');
    const context = ownText ? line : `${HAS_URL_RE.test(prevLine) ? '' : prevLine} ${line}`;
    for (const raw of urls) {
      const url = raw.replace(/[.,;:!?]+$/, '');
      if (seen.has(url)) continue;
      seen.add(url);
      const host = hostOf(url);
      if (!host || host === 'youtube.com' || host === 'youtu.be') continue;

      let kind: LinkKind = 'other';
      if (/\.midi?(\?|$)/i.test(url) || matchesHost(host, MIDI_HOSTS) || MIDI_WORD_RE.test(context)) {
        kind = 'midi';
      } else if (matchesHost(host, DOWNLOAD_HOSTS)) {
        kind = 'download';
      }

      const clean = (s: string) => s.replace(URL_RE, '').replace(/[\s:：\-–—|>→↓⬇👇]+$/gu, '').trim();
      // 同一行沒有說明文字時，改用上一行（但上一行若本身就是連結則不用）
      const prev = lines[i - 1] ?? '';
      const label = (clean(line) || (HAS_URL_RE.test(prev) ? '' : clean(prev))).slice(0, 80);
      results.push({ url, host, label, kind, trusted: matchesHost(host, TRUSTED_HOSTS) });
    }
  });

  const order: Record<LinkKind, number> = { midi: 0, download: 1, other: 2 };
  return results.sort((a, b) => order[a.kind] - order[b.kind]);
}

export function mentionsMidi(text: string): boolean {
  return MIDI_WORD_RE.test(text);
}

/**
 * 作者在影片說明中「自行聲明」的授權，自動偵測，不代表本站確認。
 * 刻意保持狹窄：「free download」「free MIDI」只代表免費下載，不是授權，不列入。
 */
export type LicenseHint = 'public-domain' | 'creative-commons' | 'free-use';

const LICENSE_PATTERNS: [LicenseHint, RegExp][] = [
  ['public-domain', /public[\s-]*domain|公有領域|公共領域|パブリックドメイン/i],
  ['creative-commons', /creative\s*commons|\bCC[\s-]?(BY|0)\b|\bCC0\b/i],
  ['free-use', /\b(feel\s+)?free\s+to\s+use\b|royalty[\s-]?free|可自由使用|歡迎自由使用|自由に(お)?使/i],
];

export function detectLicense(text: string): LicenseHint | null {
  for (const [hint, re] of LICENSE_PATTERNS) if (re.test(text)) return hint;
  return null;
}
