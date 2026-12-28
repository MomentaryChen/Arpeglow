import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Midi } from '@tonejs/midi';
import { setCatalogLoader, setLocale } from '@arpeglow/midi-core/i18n';
import { demoSong } from '../demoSong';
import { songInfo } from '../songInfo';
import { songInfoMessages } from '../songInfo.messages';
import songInfoEn from '../songInfo.messages.en';
import { JsonKV } from '../storage/jsonKV';
import { chooseLocale, getLocale, getMessages, initLocale, LOCALE_KEY } from './index';
import { languageTag, LOCALE_DETECT, LOCALE_ROLLOUT, showLocalePicker, startLocale } from './rollout';

setCatalogLoader((ns) => (ns === 'songInfo' ? Promise.resolve(songInfoEn) : Promise.reject(new Error(ns))));
afterEach(() => setLocale('zh-TW'));

const kvWith = (locale?: string) => {
  const kv = new JsonKV(null);
  if (locale) kv.setItem(LOCALE_KEY, locale);
  return kv;
};

test('現在的設定：正式版也看得到語言選單，第一次打開不管裝置的語言都是中文', async () => {
  assert.deepEqual([LOCALE_ROLLOUT, LOCALE_DETECT], [true, false]);
  assert.equal(showLocalePicker(false), true);
  for (const languages of [['en-US'], ['ja-JP'], ['zh-Hant-TW'], []]) {
    assert.equal(startLocale(null, languages), 'zh-TW', languages.join());
    const kv = kvWith();
    await initLocale(kv, languages);
    assert.equal(getLocale(), 'zh-TW', languages.join());
    assert.equal(kv.getItem(LOCALE_KEY), null, '沒選過就不記');
  }
});

test('現在的設定：選英文馬上換，重開 App 還在；選中文換回來，重開也還在', async () => {
  const kv = kvWith();
  await initLocale(kv, ['zh-Hant-TW']);
  for (const locale of ['en', 'zh-TW']) {
    await chooseLocale(locale);
    assert.equal(getLocale(), locale);
    // 重開 App：語言從預設的中文開始，再讀設定檔；裝置的語言不影響
    await setLocale('zh-TW');
    await initLocale(kv, ['en-US']);
    assert.equal(getLocale(), locale);
  }
  await initLocale(kvWith('xx'), ['en-US']);
  assert.equal(getLocale(), 'zh-TW', '不認得的值當成沒選過');
});

test('還沒開放：不管裝置的語言與以前記下的選擇，都是中文', async () => {
  for (const languages of [['en-US'], ['ja-JP'], ['zh-TW'], []]) assert.equal(startLocale(null, languages, false), 'zh-TW');
  await initLocale(kvWith('en'), ['en-US'], false, true);
  assert.equal(getLocale(), 'zh-TW');
});

test('還沒開放：開發版可以預覽，但不記下來', async () => {
  const kv = kvWith();
  await initLocale(kv, ['zh-TW'], false);
  await chooseLocale('en', false);
  assert.equal(getLocale(), 'en');
  assert.equal(kv.getItem(LOCALE_KEY), null);
  assert.equal(showLocalePicker(false, false), false);
  assert.equal(showLocalePicker(true, false), true);
});

test('LOCALE_DETECT 打開：第一次照裝置的語言，都不支援用英文', async () => {
  for (const [languages, locale] of [
    [['zh-Hant-HK', 'en'], 'zh-TW'],
    [['en-GB', 'zh-TW'], 'en'],
    [['ja', 'zh-TW'], 'zh-TW'],
    [['ja'], 'en'],
    [[], 'en'],
  ] as [string[], string][]) {
    await initLocale(kvWith(), languages, true, true);
    assert.equal(getLocale(), locale, languages.join());
  }
  assert.equal(showLocalePicker(false, true), true);
});

test('LOCALE_DETECT 打開：選過的記在設定檔，優先於裝置的語言；不認得的值當成沒選過', async () => {
  const kv = kvWith();
  await initLocale(kv, ['en-US'], true, true);
  await chooseLocale('zh-TW', true);
  assert.equal(kv.getItem(LOCALE_KEY), 'zh-TW');
  await initLocale(kv, ['en-US'], true, true);
  assert.equal(getLocale(), 'zh-TW');
  await initLocale(kvWith('xx'), ['en-US'], true, true);
  assert.equal(getLocale(), 'en');
});

test('languageTag：Android 的寫法換成 BCP 47', () => {
  assert.equal(languageTag('zh_TW'), 'zh-TW');
  assert.equal(languageTag('zh_TW_#Hant'), 'zh-TW-Hant');
  assert.equal(languageTag('zh-Hant-TW'), 'zh-Hant-TW');
  assert.equal(languageTag('en'), 'en');
});

test('換語言後，文字用新的語言；換回來是原本的中文', async () => {
  const line = () => songInfo(demoSong(Midi)).map((r) => getMessages(songInfoMessages).item(r.label, r.value)).join(' · ');
  assert.match(line(), /^長度 \d+:\d\d · 音符 \d+ · 音軌 2 · 速度 96 BPM · 拍號 4\/4 · 調號 C 大調 · 音域 G2–G4$/);
  await setLocale('en');
  assert.match(line(), /^Length \d+:\d\d · Notes \d+ · Tracks 2 · Tempo 96 BPM · Time signature 4\/4 · Key C major · Range G2–G4$/);
});
