import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { createExpander, isPublicAddress, staticWarnings } from './linkSafety.js';

describe('isPublicAddress', () => {
  test('公開位址允許', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '142.250.1.1', '2606:4700::1111', '2001:4860:4860::8888']) {
      assert.equal(isPublicAddress(ip), true, ip);
    }
  });
  test('內網 / 本機 / 保留 / metadata 位址拒絕', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.100.100.100',
      '0.0.0.0',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:a9fe:a9fe',
      '64:ff9b::a9fe:a9fe',
      '64:ff9b::10.0.0.1',
      '2002:c0a8:0101::1',
      'not-an-ip',
    ]) {
      assert.equal(isPublicAddress(ip), false, ip);
    }
  });
  test('NAT64 / mapped 內嵌公開 IPv4 允許', () => {
    assert.equal(isPublicAddress('64:ff9b::8.8.8.8'), true);
    assert.equal(isPublicAddress('::ffff:8.8.8.8'), true);
  });
});

describe('staticWarnings', () => {
  const codes = (u: string) => staticWarnings(u).map((w) => w.code);
  test('一般 https 連結沒有警告', () => assert.deepEqual(codes('https://www.mediafire.com/file/abc/song.mid'), []));
  test('執行檔', () => assert.ok(codes('https://example.com/dl/song.mid.exe').includes('executable')));
  test('網址夾帶帳密', () => assert.ok(codes('https://youtube.com@evil.example/x').includes('userinfo')));
  test('punycode', () => assert.ok(codes('https://xn--pple-43d.com/').includes('punycode')));
  test('公開 IP', () => assert.ok(codes('http://8.8.8.8/x').includes('ip-host')));
  test('內網 IP / metadata', () => {
    assert.ok(codes('http://169.254.169.254/latest/meta-data').includes('private-address'));
    assert.ok(codes('http://[::1]:8787/api/admin').includes('private-address'));
    assert.ok(codes('http://localhost:8787/api/admin').includes('private-address'));
  });
  test('非標準 port 與 http', () => {
    const c = codes('http://example.com:8080/x');
    assert.ok(c.includes('port') && c.includes('http'));
  });
  test('句子裡的值另外放在 params，內部名稱有自己的 detail（介面用來翻譯）', () => {
    const find = (u: string, code: string) => staticWarnings(u).find((w) => w.code === code);
    assert.deepEqual(find('https://youtube.com@evil.example/x', 'userinfo')?.params, { host: 'evil.example' });
    assert.deepEqual(find('https://example.com/dl/song.mid.exe', 'executable')?.params, { file: 'song.mid.exe' });
    assert.deepEqual(find('http://example.com:8080/x', 'port')?.params, { port: '8080' });
    assert.equal(find('http://localhost/x', 'private-address')?.detail, 'private-name');
    assert.equal(find('http://10.0.0.1/x', 'private-address')?.detail, undefined);
  });
  test('非 http 協定', () => assert.deepEqual(codes('javascript:alert(1)'), ['scheme']));
  test('不合法的百分比編碼不會讓檢查失敗', () => {
    assert.ok(codes('https://example.com/a%zz.exe').includes('executable'));
    assert.deepEqual(codes('https://example.com/%E0%A4%A'), []);
  });
});

describe('短網址展開', () => {
  let server: http.Server;
  let port = 0;
  const hits: string[] = [];

  before(async () => {
    server = http.createServer((req, res) => {
      hits.push(`${req.headers.host}${req.url}`);
      const p = `http://short2.test:${port}`;
      const routes: Record<string, [number, string?]> = {
        '/a': [301, `${p}/b`],
        '/b': [302, 'https://www.mediafire.com/file/x/song.mid'],
        '/rel': [302, '/b'],
        '/loop': [302, '/loop'],
        '/dead': [404],
        '/page': [200],
        '/meta': [302, 'http://169.254.169.254/latest/meta-data/'],
        '/toevil': [302, `http://evil.test:${port}/x`],
        '/tomixed': [302, `http://mixed.test:${port}/x`],
        '/js': [302, 'javascript:alert(1)'],
        '/badpct': [302, 'https://example.com/dl/a%zz.exe'],
      };
      if (req.url === '/slow') return; // 永遠不回應
      const [status, location] = routes[req.url ?? ''] ?? [500];
      res.writeHead(status, location ? { Location: location } : {});
      res.end('body should not be read'.repeat(1000));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  const dnsTable: Record<string, string[]> = {
    'short1.test': ['127.0.0.1'],
    'short2.test': ['127.0.0.1'],
    'evil.test': ['169.254.169.254'],
    'mixed.test': ['127.0.0.1', '10.0.0.1'],
  };
  const resolve = async (h: string) => {
    const ips = dnsTable[h];
    if (!ips) throw new Error('ENOTFOUND');
    return ips.map((address) => ({ address, family: 4 }));
  };
  // 測試伺服器在 127.0.0.1，所以只把它當成「公開」；其他位址照正式規則檢查
  const expand = createExpander({
    shorteners: ['short1.test', 'short2.test', 'evil.test', 'mixed.test'],
    resolve,
    isAllowedAddress: (ip) => ip === '127.0.0.1' || isPublicAddress(ip),
    allowAnyPort: true,
    timeoutMs: 500,
  });
  const u = (path: string, host = 'short1.test') => `http://${host}:${port}${path}`;

  test('多層轉址展開到最終網址（連線使用自訂解析的 IP）', async () => {
    const r = await expand(u('/a'));
    assert.equal(r.error, undefined);
    assert.equal(r.finalUrl, 'https://www.mediafire.com/file/x/song.mid');
    assert.equal(r.hops.length, 3);
  });
  test('相對路徑轉址', async () => {
    const r = await expand(u('/rel'));
    assert.equal(r.finalUrl, 'https://www.mediafire.com/file/x/song.mid');
  });
  test('目的地不是短網址服務時不連線（metadata 位址只讀網址）', async () => {
    const before = hits.length;
    const r = await expand(u('/meta'));
    assert.equal(r.finalUrl, 'http://169.254.169.254/latest/meta-data/');
    assert.equal(hits.length - before, 1, '只應該連到短網址那一跳');
  });
  test('轉到解析成 metadata IP 的短網址 → 拒絕，不連線', async () => {
    const r = await expand(u('/toevil'));
    assert.equal(r.error, 'blocked-address');
  });
  test('DNS 混合內網記錄 → 拒絕', async () => {
    const r = await expand(u('/tomixed'));
    assert.equal(r.error, 'blocked-address');
  });
  test('起點本身解析成內網 → 拒絕', async () => {
    const r = await expand(u('/x', 'evil.test'));
    assert.equal(r.error, 'blocked-address');
  });
  test('轉址迴圈 → too-many-redirects', async () => {
    const r = await expand(u('/loop'));
    assert.equal(r.error, 'too-many-redirects');
    assert.ok(r.hops.length <= 6);
  });
  test('404 → not-found；200 → no-redirect', async () => {
    assert.equal((await expand(u('/dead'))).error, 'not-found');
    assert.equal((await expand(u('/page'))).error, 'no-redirect');
  });
  test('逾時', async () => {
    const t = Date.now();
    const r = await expand(u('/slow'));
    assert.equal(r.error, 'timeout');
    assert.ok(Date.now() - t < 2000);
  });
  test('轉到 javascript: → 停止，不當成可連線目的地', async () => {
    const r = await expand(u('/js'));
    assert.equal(r.finalUrl, 'javascript:alert(1)');
    assert.deepEqual(staticWarnings(r.finalUrl).map((w) => w.code), ['scheme']);
  });
  test('轉址目的地含不合法百分比編碼 → 仍能判斷為執行檔', async () => {
    const r = await expand(u('/badpct'));
    assert.equal(r.error, undefined);
    assert.ok(staticWarnings(r.finalUrl).some((w) => w.code === 'executable'));
  });
  test('正式設定不允許 80 / 443 以外的 port', async () => {
    const strict = createExpander({ shorteners: ['short1.test'], resolve, isAllowedAddress: () => true });
    const r = await strict(u('/a'));
    assert.equal(r.error, 'blocked-address');
  });
  test('正式設定：真的 127.0.0.1 會被擋', async () => {
    const strict = createExpander({ shorteners: ['short1.test'], resolve, allowAnyPort: true });
    const r = await strict(u('/a'));
    assert.equal(r.error, 'blocked-address');
  });
});
