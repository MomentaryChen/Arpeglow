import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carryOver, routeOf, shellAssets, staleCaches, storable } from './routes';

const ORIGIN = 'https://example.test';
const get = (path: string, extra = {}) => routeOf({ url: new URL(path, ORIGIN).href, method: 'GET', ...extra }, ORIGIN);

test('開頁面走 shell；/api 與直接打開檔案不處理', () => {
  for (const p of ['/', '/midi', '/chords/find?q=a.b', '/index.html', '/apiary']) assert.equal(get(p, { mode: 'navigate' }), 'shell', p);
  for (const p of ['/api', '/api/auth/google/start', '/samples/piano/LICENSE.txt', '/sw.js', '/assets/a-12345678.js'])
    assert.equal(get(p, { mode: 'navigate' }), 'bypass', p);
});

test('檔案依位置決定；其他同源檔案、/api、外部網站、非 GET、Range 都不處理', () => {
  assert.equal(get('/assets/index-12345678.js'), 'asset');
  assert.equal(get('/models/basic-pitch/model.json'), 'media');
  assert.equal(get('/samples/piano/A0.mp3?v=2'), 'media');
  for (const p of ['/api/search?q=x', '/api/config', '/sw.js', '/manifest.webmanifest', '/.vite/manifest.json', '/favicon.svg']) assert.equal(get(p), 'bypass', p);
  for (const u of ['https://www.youtube.com/iframe_api', 'https://api.openai.com/assets/x.js', 'http://example.test/assets/x.js'])
    assert.equal(routeOf({ url: u, method: 'GET', mode: 'navigate' }, ORIGIN), 'bypass', u);
  assert.equal(get('/assets/x-12345678.js', { method: 'POST' }), 'bypass');
  assert.equal(get('/samples/examples/piano.mp3', { range: true }), 'bypass');
});

test('只存完整的同源 200；拿 HTML 充數的 .js 不存', () => {
  const ok = { status: 200, type: 'basic', redirected: false, contentType: 'text/javascript; charset=utf-8' };
  const html = { ...ok, contentType: 'text/html; charset=utf-8' };
  assert.ok(storable('asset', ok));
  assert.ok(storable('media', { ...ok, contentType: null }));
  assert.ok(storable('shell', html));
  assert.ok(!storable('asset', html));
  assert.ok(!storable('shell', ok));
  assert.ok(!storable('bypass', ok));
  for (const bad of [{ status: 206 }, { status: 503 }, { type: 'opaque' }, { redirected: true }]) assert.ok(!storable('shell', { ...html, ...bad }));
});

test('從 index.html 找出入口檔案，不含圖示與外部網址', () => {
  const html = `<link rel="icon" href="/favicon.svg" /><link rel="modulepreload" crossorigin href="/assets/v-1.js">
    <script type="module" crossorigin src="/assets/index-1.js"></script><link rel="stylesheet" href="/assets/index-1.css"><a href="https://x.test/assets/a.js">`;
  assert.deepEqual(shellAssets(html), ['/assets/v-1.js', '/assets/index-1.js', '/assets/index-1.css']);
});

test('更新時只帶走用過的檔案：沒變的照搬，hash 變了的換成新檔名', () => {
  const build = ['/assets/TunerPage-BBBBBBBB.js', '/assets/TunerPage-_C4v0TCn.css', '/assets/hooks-SAME_123.js', '/assets/alphaTab.core-AAAAAAAA.js'];
  assert.deepEqual(carryOver(['/assets/TunerPage-B-B_BBBA.js', '/assets/hooks-SAME_123.js', '/assets/gone-12345678.js'], build), [
    '/assets/TunerPage-BBBBBBBB.js',
    '/assets/hooks-SAME_123.js',
  ]);
  assert.deepEqual(carryOver([], build), []);
});

test('只清自己的舊快取', () => {
  assert.deepEqual(staleCaches(['arpeglow-app-1', 'arpeglow-app-2', 'arpeglow-media-1', 'other'], ['arpeglow-app-2', 'arpeglow-media-1']), ['arpeglow-app-1']);
});
