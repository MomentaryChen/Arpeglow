import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canCaptureTabAudio, captureGate, captureMode, parseYouTubeInput, parseYtTranscribe, ytFileBase, ytTranscribeHref } from './ytLink';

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

test('錄音方式：能錄分頁就錄分頁，其他有麥克風的改用麥克風，都沒有就只能上傳', () => {
  const chrome = { hasGetDisplayMedia: true, hasMediaRecorder: true, hasGetUserMedia: true, brands: ['Google Chrome', 'Chromium'], mobile: false };
  assert.equal(captureMode(chrome), 'tab');
  // Firefox / Safari 桌機：有 getDisplayMedia 但錄不到分頁聲音，也沒有 userAgentData
  assert.equal(captureMode({ ...chrome, brands: undefined }), 'mic');
  // 手機：沒有 getDisplayMedia
  assert.equal(captureMode({ ...chrome, hasGetDisplayMedia: false, mobile: true }), 'mic');
  assert.equal(captureMode({ ...chrome, mobile: true }), 'mic');
  // http 頁面：mediaDevices 整個不存在
  assert.equal(captureMode({ hasGetDisplayMedia: false, hasMediaRecorder: true, hasGetUserMedia: false, secure: false }), 'none');
  assert.equal(captureMode({ ...chrome, brands: undefined, hasMediaRecorder: false }), 'none');
  assert.equal(captureMode({ hasGetDisplayMedia: false, hasMediaRecorder: true }), 'none');
});

test('貼上的 YouTube 網址：常見格式都認得出影片 ID', () => {
  const id = 'dQw4w9WgXcQ';
  for (const input of [
    id,
    `  ${id}  `,
    `https://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/watch?feature=share&v=${id}&t=42s`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://music.youtube.com/watch?v=${id}&list=RD`,
    `https://youtu.be/${id}`,
    `https://youtu.be/${id}?si=abc&t=10`,
    `youtu.be/${id}`,
    `www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}?rel=0`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `http://youtube.com/watch?v=${id}`,
  ]) {
    assert.equal(parseYouTubeInput(input), id, input);
  }
});

test('貼上的不是 YouTube 影片：回 null', () => {
  for (const input of [
    '',
    '   ',
    'Für Elise',
    'https://www.youtube.com/',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/channel/UCabcdefghijk',
    'https://youtu.be/',
    'https://youtu.be/dQw4w9WgXcQextra',
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)//dQw4w9WgXcQ',
    'ftp://youtube.com/watch?v=dQw4w9WgXcQ',
  ]) {
    assert.equal(parseYouTubeInput(input), null, input);
  }
});

test('錄影片聲音的卡片：還沒同意先問，不知道同意狀態時什麼都不開，同意後才開', () => {
  const target = parseYtTranscribe('?yt=dQw4w9WgXcQ');
  assert.equal(captureGate(null, true), 'none');
  assert.equal(captureGate(null, false), 'none');
  assert.equal(captureGate(target, null), 'pending');
  assert.equal(captureGate(target, false), 'consent');
  assert.equal(captureGate(target, true), 'capture');
  // 貼上的網址走同一條：轉成 /transcribe?yt= 再判斷
  const pasted = parseYtTranscribe(ytTranscribeHref(parseYouTubeInput('youtu.be/dQw4w9WgXcQ')!, '').split('?')[1]);
  assert.equal(captureGate(pasted, false), 'consent');
});
