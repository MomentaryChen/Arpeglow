import type { FastifyInstance } from 'fastify';
import { TtlCache } from '../cache.js';
import {
  createExpander,
  expandWarning,
  hostInfo,
  hostOf,
  isShortener,
  staticWarnings,
  type ExpandResult,
  type LinkWarning,
} from '../linkSafety.js';
import type { RouteDeps } from './deps.js';

export type LinkCheckRouteDeps = Pick<RouteDeps, 'blocklist' | 'limits'>;

/** 連結安全檢查：使用者點連結時呼叫，回傳真正的目的地與警告 */
export function registerLinkCheckRoutes(app: FastifyInstance, deps: LinkCheckRouteDeps) {
  const { blocklist, limits } = deps;
  const expandShortUrl = createExpander();
  /** 展開結果只快取 10 分鐘：短網址的目的地可能被擁有者改掉 */
  const expandCache = new TtlCache<ExpandResult>(10 * 60_000, 2000);
  const expandInFlight = new Map<string, Promise<ExpandResult>>();

  app.get<{ Querystring: { u?: string } }>('/api/link-check', async (req, reply) => {
    limits.linkCheck.hit(req.ip, 'RATE_LIMITED', '檢查太頻繁，請稍後再試', 'RATE_LIMITED_LINK_CHECK');
    const url = typeof req.query.u === 'string' ? req.query.u.trim() : '';
    if (!url || url.length > 2000 || !/^https?:\/\//i.test(url) || !hostOf(url)) {
      return reply.code(400).send({ error: 'INVALID_URL', message: '連結格式不正確' });
    }
    reply.header('Cache-Control', 'no-store');

    let expanded: ExpandResult = { finalUrl: url, hops: [url] };
    if (isShortener(url)) {
      const cached = expandCache.get(url);
      if (cached) expanded = cached;
      else {
        let pending = expandInFlight.get(url);
        if (!pending) {
          limits.linkExpand.hit(req.ip, 'RATE_LIMITED', '檢查太頻繁，請稍後再試', 'RATE_LIMITED_LINK_CHECK');
          pending = expandShortUrl(url).finally(() => expandInFlight.delete(url));
          expandInFlight.set(url, pending);
        }
        expanded = await pending;
        // 連線類的暫時錯誤不快取，下次再試
        if (!expanded.error || ['not-found', 'no-redirect', 'blocked-address', 'invalid-redirect'].includes(expanded.error)) {
          expandCache.set(url, expanded);
        }
      }
    }

    const { finalUrl } = expanded;
    const warnings: LinkWarning[] = [];
    const add = (list: LinkWarning[]) => {
      for (const w of list) if (!warnings.some((x) => x.code === w.code)) warnings.push(w);
    };
    // 使用者最後會前往 finalUrl，所以靜態規則看最終網址（未展開時就是原始網址）
    add(staticWarnings(finalUrl));
    if (expanded.error) add([expandWarning(expanded.error)]);
    add(hostInfo(finalUrl));

    const blocked = expanded.hops.some((h) => blocklist.isUrlBlocked(h));
    const verdict = blocked
      ? 'blocked'
      : warnings.some((w) => w.level === 'danger')
        ? 'danger'
        : warnings.some((w) => w.level === 'warn')
          ? 'warn'
          : 'ok';
    return {
      url,
      host: hostOf(url),
      finalUrl,
      finalHost: hostOf(finalUrl),
      shortener: isShortener(url),
      expanded: expanded.hops.length > 1,
      hops: expanded.hops,
      verdict,
      blocked,
      warnings,
    };
  });
}
