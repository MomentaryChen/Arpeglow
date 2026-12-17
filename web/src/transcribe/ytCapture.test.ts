import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import {
  displayMediaOptions,
  extensionForMime,
  fmtElapsed,
  pickRecorderMime,
  RECORD_LIMIT_MARGIN_SEC,
  recordLimitSec,
  ytPracticeKey,
} from './ytCapture';

test('錄音格式：優先 webm/opus，依序退回，都不支援就交給瀏覽器預設', () => {
  assert.equal(pickRecorderMime(() => true), 'audio/webm;codecs=opus');
  assert.equal(pickRecorderMime((t) => t === 'audio/webm'), 'audio/webm');
  assert.equal(pickRecorderMime((t) => t === 'audio/mp4'), 'audio/mp4');
  assert.equal(pickRecorderMime(() => false), '');
});

test('副檔名跟著錄音格式', () => {
  assert.equal(extensionForMime('audio/webm;codecs=opus'), 'webm');
  assert.equal(extensionForMime('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(extensionForMime('audio/mp4'), 'm4a');
  assert.equal(extensionForMime(''), 'webm');
});

test('錄音上限比轉譜上限短，停下來多錄的一小段也不會超過', () => {
  const max = 600;
  const limit = recordLimitSec(max);
  assert.equal(limit, max - RECORD_LIMIT_MARGIN_SEC);
  assert.ok(limit + 1 < max, '計時器晚 1 秒停也還在上限內');
  assert.equal(recordLimitSec(2), 1);
});

test('經過時間 m:ss', () => {
  assert.equal(fmtElapsed(0), '0:00');
  assert.equal(fmtElapsed(9.9), '0:09');
  assert.equal(fmtElapsed(65), '1:05');
  assert.equal(fmtElapsed(597), '9:57');
  assert.equal(fmtElapsed(-3), '0:00');
});

test('練習紀錄識別碼：同一部影片每次都一樣，不同影片不同，與錄音內容無關', () => {
  const a = ytPracticeKey('dQw4w9WgXcQ');
  assert.equal(a, ytPracticeKey('dQw4w9WgXcQ'));
  assert.notEqual(a, ytPracticeKey('aaaaaaaaaaa'));
  assert.equal(a, hashBytes(new TextEncoder().encode('youtube:dQw4w9WgXcQ')));
  assert.match(a, /^[0-9a-f]{32}$/);
});

test('分享選項：關掉通話音訊處理、建議目前分頁、不要整台電腦的聲音', () => {
  const o = displayMediaOptions() as Record<string, unknown>;
  assert.deepEqual(o.audio, { echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  assert.equal(o.video, true);
  assert.equal(o.preferCurrentTab, true);
  assert.equal(o.selfBrowserSurface, 'include');
  assert.equal(o.systemAudio, 'exclude');
});
