import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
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

test('開發伺服器只有 script 放寬', () => {
  const rest = (csp: string) => csp.split('; ').filter((d) => !d.startsWith('script-src '));
  assert.deepEqual(rest(developmentCsp()), rest(productionCsp('')));
});
