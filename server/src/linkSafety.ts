import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { KNOWN_SHARE_HOSTS, TRUSTED_HOSTS } from './links.js';

/**
 * 連結安全檢查（使用者點連結時才執行）
 *
 *   1. 靜態規則：IP 網址、punycode 網域、網址夾帶帳密、執行檔、非標準 port、未加密 http
 *   2. 展開短網址：只連線到「已知的短網址服務」，讀轉址的 Location 就停，不下載網頁內容
 *
 * 短網址展開的 SSRF 防護：
 *   - 只對 SHORTENER_HOSTS 發出連線；轉址目的地不是短網址服務時，只讀網址、不連線
 *   - 每一跳都自己做 DNS 解析並檢查 IP，任何一個解析結果是內網 / 本機 / 保留位址就拒絕
 *   - 連線直接使用「剛檢查過的 IP」（自訂 lookup），避免 DNS rebinding
 *   - 只允許 80 / 443、最多 5 跳、每跳 3 秒逾時、不帶 cookie、不讀 body
 */

/** 純轉址型短網址服務。smart link 類（lnk.to、smarturl.it 等）本身就是落地頁，不列入 */
export const SHORTENER_HOSTS = [
  'bit.ly',
  'bitly.com',
  'j.mp',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'buff.ly',
  'is.gd',
  'v.gd',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'rebrand.ly',
  'tiny.cc',
  't.ly',
  'bl.ink',
  's.id',
  'lnkd.in',
  'amzn.to',
  'fb.me',
  'spoti.fi',
  'apple.co',
  'geni.us',
];

const EXECUTABLE_RE = /\.(exe|msi|apk|bat|cmd|scr|ps1|vbs|jar|dmg|pkg|pif|hta|lnk)$/i;

export type WarningLevel = 'danger' | 'warn' | 'info';
export interface LinkWarning {
  code: string;
  level: WarningLevel;
  /** 中文說明；介面依 detail ?? code 與 params 顯示自己語言的句子，認不得才用它 */
  message: string;
  /** 同一個 code 有兩種說法時更明確的代碼 */
  detail?: string;
  /** 句子裡的網域、檔名、連接埠 */
  params?: Record<string, string | number>;
}

export type ExpandError = 'blocked-address' | 'dns' | 'timeout' | 'too-many-redirects' | 'no-redirect' | 'not-found' | 'http-error' | 'network' | 'invalid-redirect';

export interface ExpandResult {
  finalUrl: string;
  hops: string[];
  error?: ExpandError;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, '').replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function matchesHost(host: string, list: string[]): boolean {
  return list.some((h) => host === h || host.endsWith('.' + h));
}

export const isShortener = (url: string) => matchesHost(hostOf(url), SHORTENER_HOSTS);

// ---------- IP 位址檢查 ----------

const blocked = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT（含 Tailscale）
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local，含雲端 metadata 169.254.169.254
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(addr, prefix, 'ipv4');
}
for (const [addr, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7], // ULA
  ['fe80::', 10], // link-local
  ['fec0::', 10],
  ['ff00::', 8], // multicast
] as const) {
  blocked.addSubnet(addr, prefix, 'ipv6');
}

/** IPv6 位址裡內嵌的 IPv4（::ffff:a.b.c.d、NAT64 64:ff9b::/96、6to4 2002::/16）也要檢查 */
function embeddedIpv4(ip: string): string | null {
  const lower = ip.toLowerCase();
  const dotted = lower.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return dotted[1];
  const hex = lower.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const a = parseInt(hex[1], 16);
    const b = parseInt(hex[2], 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  const six2four = lower.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4}):/);
  if (six2four) {
    const a = parseInt(six2four[1], 16);
    const b = parseInt(six2four[2], 16);
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
  }
  if (/^::ffff:|^64:ff9b::/.test(lower)) return '0.0.0.0'; // 看不懂的寫法一律當成不安全
  return null;
}

/** 是否為可以連線的公開網際網路位址 */
export function isPublicAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  if (family === 6) {
    const v4 = embeddedIpv4(ip);
    if (v4) return isPublicAddress(v4);
    return !blocked.check(ip, 'ipv6');
  }
  return false;
}

// ---------- 靜態規則 ----------

export function staticWarnings(raw: string): LinkWarning[] {
  const out: LinkWarning[] = [];
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return [{ code: 'invalid', level: 'danger', message: '網址格式不正確' }];
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return [{ code: 'scheme', level: 'danger', message: '不是一般網頁連結（http / https）' }];
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (u.username || u.password) {
    out.push({
      code: 'userinfo',
      level: 'danger',
      message: `網址裡夾帶帳號密碼格式，真正前往的是「${host}」，常見於偽裝連結`,
      params: { host },
    });
  }
  if (net.isIP(host)) {
    out.push(
      isPublicAddress(host)
        ? { code: 'ip-host', level: 'warn', message: '網址直接使用 IP 位址，而不是網域名稱' }
        : { code: 'private-address', level: 'danger', message: '網址指向內部或保留的網路位址' },
    );
  } else if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    out.push({ code: 'private-address', level: 'danger', message: '網址指向內部網路名稱', detail: 'private-name' });
  }
  if (host.split('.').some((label) => label.startsWith('xn--'))) {
    out.push({
      code: 'punycode',
      level: 'warn',
      message: '網域含有國際化字元（xn--），可能用外觀相似的字元冒充其他網站',
    });
  }
  const rawFile = u.pathname.split('/').pop() ?? '';
  let file = rawFile;
  try {
    file = decodeURIComponent(rawFile);
  } catch {
    // 不合法的百分比編碼（例如 %zz）：用原始字串判斷，不能讓檢查整個失敗
  }
  if (EXECUTABLE_RE.test(file)) {
    out.push({
      code: 'executable',
      level: 'danger',
      message: `連結指向可執行檔（${file}）。MIDI 檔應該是 .mid / .midi，請勿開啟執行檔`,
      params: { file },
    });
  }
  if (u.port && u.port !== '80' && u.port !== '443') {
    out.push({ code: 'port', level: 'warn', message: `網址使用非標準連接埠（${u.port}）`, params: { port: u.port } });
  }
  if (u.protocol === 'http:') {
    out.push({ code: 'http', level: 'info', message: '未加密連線（http），傳輸內容可能被竄改' });
  }
  return out;
}

export function hostInfo(url: string): LinkWarning[] {
  const host = hostOf(url);
  if (matchesHost(host, TRUSTED_HOSTS)) {
    return [{ code: 'trusted', level: 'info', message: '此網站聲明採自由授權 / 公有領域政策' }];
  }
  if (matchesHost(host, KNOWN_SHARE_HOSTS)) {
    return [{ code: 'known-host', level: 'info', message: '常見的 MIDI / 檔案分享網站（檔案內容仍需自行判斷）' }];
  }
  return [];
}

// ---------- 短網址展開 ----------

type LookupFn = (hostname: string) => Promise<{ address: string; family: number }[]>;

export interface ExpanderOptions {
  shorteners?: string[];
  /** 測試用：自訂 DNS 解析 */
  resolve?: LookupFn;
  /** 測試用：自訂 IP 檢查 */
  isAllowedAddress?: (ip: string) => boolean;
  /** 測試用：允許 80 / 443 以外的 port */
  allowAnyPort?: boolean;
  timeoutMs?: number;
  maxHops?: number;
}

class ExpandFailure extends Error {
  constructor(public code: ExpandError) {
    super(code);
  }
}

const defaultResolve: LookupFn = (hostname) =>
  new Promise((resolve, reject) =>
    dns.lookup(hostname, { all: true, verbatim: true }, (err, addrs) => (err ? reject(err) : resolve(addrs))),
  );

export function createExpander(opts: ExpanderOptions = {}) {
  const shorteners = opts.shorteners ?? SHORTENER_HOSTS;
  const resolve = opts.resolve ?? defaultResolve;
  const allowed = opts.isAllowedAddress ?? isPublicAddress;
  const timeoutMs = opts.timeoutMs ?? 3000;
  const maxHops = opts.maxHops ?? 5;

  /** 對一個短網址發一次請求，只讀狀態碼與 Location */
  async function requestOnce(target: URL): Promise<{ status: number; location?: string }> {
    const hostname = target.hostname.replace(/^\[|\]$/g, '');
    let addrs: { address: string; family: number }[];
    if (net.isIP(hostname)) {
      addrs = [{ address: hostname, family: net.isIP(hostname) }];
    } else {
      try {
        addrs = await resolve(hostname);
      } catch {
        throw new ExpandFailure('dns');
      }
    }
    // 任何一個解析結果不安全就整個拒絕（避免輪替 / 混合 DNS 記錄）
    if (addrs.length === 0 || addrs.some((a) => !allowed(a.address))) throw new ExpandFailure('blocked-address');
    const pinned = addrs[0];
    const pinnedAll = addrs.map((a) => ({ address: a.address, family: a.family }));

    const mod = target.protocol === 'https:' ? https : http;
    return new Promise((resolveReq, rejectReq) => {
      const req = mod.request(
        {
          protocol: target.protocol,
          hostname,
          port: target.port || undefined,
          path: target.pathname + target.search,
          method: 'GET',
          agent: false,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LinkCheck/1.0)', Accept: '*/*' },
          // 連線一律使用上面檢查過的 IP（全部都已通過檢查，保留 IPv4 / IPv6 備援），不再重新解析
          lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) =>
            o?.all ? cb(null, pinnedAll) : cb(null, pinned.address, pinned.family)) as unknown as typeof dns.lookup,
          timeout: timeoutMs,
        },
        (res) => {
          const location = typeof res.headers.location === 'string' ? res.headers.location : undefined;
          const status = res.statusCode ?? 0;
          res.destroy(); // 不讀 body
          resolveReq({ status, location });
        },
      );
      req.on('timeout', () => req.destroy(new ExpandFailure('timeout')));
      req.on('error', (e) => rejectReq(e instanceof ExpandFailure ? e : new ExpandFailure('network')));
      req.end();
    });
  }

  return async function expand(url: string): Promise<ExpandResult> {
    const hops: string[] = [url];
    let current = url;
    try {
      for (let i = 0; i < maxHops; i++) {
        const target = new URL(current);
        if (!matchesHost(hostOf(current), shorteners)) return { finalUrl: current, hops };
        if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new ExpandFailure('invalid-redirect');
        if (target.username || target.password) throw new ExpandFailure('invalid-redirect');
        if (!opts.allowAnyPort && target.port && target.port !== '80' && target.port !== '443') {
          throw new ExpandFailure('blocked-address');
        }
        const { status, location } = await requestOnce(target);
        if (status >= 300 && status < 400 && location) {
          let next: URL;
          try {
            next = new URL(location, target);
          } catch {
            throw new ExpandFailure('invalid-redirect');
          }
          current = next.toString();
          hops.push(current);
          continue;
        }
        if (status === 404 || status === 410) throw new ExpandFailure('not-found');
        if (status >= 200 && status < 300) throw new ExpandFailure('no-redirect');
        throw new ExpandFailure('http-error');
      }
      // 跳完 maxHops 還停在短網址上
      if (matchesHost(hostOf(current), shorteners)) throw new ExpandFailure('too-many-redirects');
      return { finalUrl: current, hops };
    } catch (e) {
      const code = e instanceof ExpandFailure ? e.code : 'network';
      return { finalUrl: current, hops, error: code };
    }
  };
}

const EXPAND_MESSAGES: Record<ExpandError, string> = {
  'blocked-address': '短網址指向內部或保留的網路位址，已拒絕',
  dns: '短網址服務無法連線（DNS 查詢失敗）',
  timeout: '短網址服務回應逾時，無法得知真正的目的地',
  'too-many-redirects': '轉址次數過多，無法得知真正的目的地',
  'no-redirect': '短網址沒有直接轉址（可能有中間頁），無法得知真正的目的地',
  'not-found': '短網址已失效',
  'http-error': '短網址服務回應錯誤，無法得知真正的目的地',
  network: '無法連線到短網址服務，無法得知真正的目的地',
  'invalid-redirect': '短網址轉到不合法的網址',
};

export function expandWarning(err: ExpandError): LinkWarning {
  const danger = err === 'blocked-address' || err === 'invalid-redirect';
  return { code: `expand-${err}`, level: danger ? 'danger' : 'warn', message: EXPAND_MESSAGES[err] };
}
