import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PROVIDERS } from '../../web/src/transcribe/aiProviders.js';
import { developmentCsp, inlineScriptHashes, productionCsp } from './csp.js';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const scriptSrc = (csp: string) => csp.split('; ').find((d) => d.startsWith('script-src '))!;

test('只算行內 script；CRLF 與 LF 的 hash 相同', () => {
  const html = '<script>\n a()\n</script><script type="module" crossorigin src="/x.js"></script><script data-x>b()</script>';
  assert.deepEqual(inlineScriptHashes(html), [sha('\n a()\n'), sha('b()')]);
  assert.deepEqual(inlineScriptHashes(html.replaceAll('\n', '\r\n')), inlineScriptHashes(html));
});

test('正式環境的 script 不允許任意行內、eval 或整個網域', () => {
  const html = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  const csp = productionCsp(html);
  const src = scriptSrc(csp);
  assert.equal(inlineScriptHashes(html).length, 2);
  for (const h of inlineScriptHashes(html)) assert.ok(src.includes(h));
  assert.doesNotMatch(src, /unsafe|\*|data:|blob:|https:\/\/[^/\s]+(\s|$)/);
  assert.match(csp, /object-src 'none'; base-uri 'none'/);
  // 標頭裡不能有換行或非 ASCII
  assert.match(csp, /^[\x20-\x7e]+$/);
});

test('可以連到 AI 校正的每一個服務，也沒有多放行別的網站', () => {
  const connect = productionCsp('').split('; ').find((d) => d.startsWith('connect-src '))!.split(' ').slice(1);
  const hosts = PROVIDERS.flatMap((p) => [p.endpoint, p.keyCheckUrl ?? p.endpoint]).map((u) => new URL(u).origin);
  assert.deepEqual(connect.sort(), ["'self'", 'https://raw.githubusercontent.com', ...new Set(hosts)].sort());
});

test('可以裝到主畫面：service worker 與 manifest 只放行自己的', () => {
  for (const csp of [productionCsp(''), developmentCsp()]) {
    const directives = csp.split('; ');
    assert.ok(directives.includes("worker-src 'self'"));
    assert.ok(directives.includes("manifest-src 'self'"));
  }
});

test('開發伺服器只有 script 放寬', () => {
  const rest = (csp: string) => csp.split('; ').filter((d) => !d.startsWith('script-src '));
  assert.deepEqual(rest(developmentCsp()), rest(productionCsp('')));
});
