import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCaptureTabAudio, parseYtTranscribe, ytFileBase, ytTranscribeHref } from './ytLink';

test('網址來回：產生的連結讀得回同一部影片與曲名', () => {
  const href = ytTranscribeHref('dQw4w9WgXcQ', '  夜曲 Nocturne Op.9 & No.2 ');
  assert.ok(href.startsWith('/transcribe?'));
  const parsed = parseYtTranscribe(href.slice(href.indexOf('?')));
  assert.deepEqual(parsed, { videoId: 'dQw4w9WgXcQ', title: '夜曲 Nocturne Op.9 & No.2' });
});

test('不合法的影片 ID：產生連結會丟錯，讀取回 null', () => {
  assert.throws(() => ytTranscribeHref('short', 'x'));
  assert.equal(parseYtTranscribe('?yt=../../etc'), null);
  assert.equal(parseYtTranscribe('?title=abc'), null);
  assert.equal(parseYtTranscribe(''), null);
});

test('沒有曲名時不帶 title，檔名退回影片 ID', () => {
  const href = ytTranscribeHref('dQw4w9WgXcQ', '   ');
  assert.equal(href, '/transcribe?yt=dQw4w9WgXcQ');
  assert.equal(ytFileBase({ videoId: 'dQw4w9WgXcQ', title: '' }), 'youtube-dQw4w9WgXcQ');
});

test('檔名去掉不能用的字元', () => {
  assert.equal(ytFileBase({ videoId: 'dQw4w9WgXcQ', title: 'A/B: "C"?' }), 'A B C');
});

test('只有桌機版 Chromium 能錄分頁音訊', () => {
  const base = { hasGetDisplayMedia: true, hasMediaRecorder: true };
  assert.equal(canCaptureTabAudio({ ...base, brands: ['Chromium', 'Google Chrome'], mobile: false }), true);
  assert.equal(canCaptureTabAudio({ ...base, brands: ['Microsoft Edge', 'Chromium'], mobile: false }), true);
  assert.equal(canCaptureTabAudio({ ...base, brands: ['Chromium'], mobile: true }), false);
  assert.equal(canCaptureTabAudio({ ...base, brands: undefined }), false); // Firefox / Safari 沒有 userAgentData
  assert.equal(canCaptureTabAudio({ ...base, hasGetDisplayMedia: false, brands: ['Chromium'] }), false);
});
