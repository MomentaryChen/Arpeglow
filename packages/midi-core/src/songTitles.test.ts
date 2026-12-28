import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { DEMO_SONG_KEY } from './demoSongKey';
import demoEn from './demoSong.messages.en';
import { LOCALES, setCatalogLoader, setLocale } from './i18n';
import { scoreTitle, sheetName } from './songTitles';
import en from './sheetText.messages.en';
import zh from './sheetText.messages.zh-TW';

setCatalogLoader(async (ns) => (ns === 'core/demoSong' ? demoEn : en));
afterEach(() => setLocale('zh-TW'));

test('中文：存下來的字原樣顯示', () => {
  assert.equal(sheetName(''), '未命名的和弦譜');
  assert.equal(sheetName(null), '未命名的和弦譜');
  for (const t of ['未命名和弦譜', '未命名的和弦譜', '晚風', 'toString']) assert.equal(sheetName(t), t);
  assert.equal(sheetName('Untitled chord sheet'), '未命名的和弦譜');
});

test('英文：用中文存的「未命名」也是英文，使用者取的名字不動', async () => {
  await setLocale('en');
  for (const t of ['', undefined, '未命名和弦譜', '未命名的和弦譜', 'Untitled chord sheet']) assert.equal(sheetName(t), 'Untitled chord sheet');
  assert.equal(sheetName('晚風'), '晚風');
  assert.equal(scoreTitle(DEMO_SONG_KEY, '歡樂頌 Ode to Joy（示範）'), 'Ode to Joy (demo)');
  assert.equal(scoreTitle('other', '晚風'), '晚風');
  assert.equal(scoreTitle('other', null), null);
});

test('每一種語言存下來的「未命名」都認得出來', async () => {
  // 加語言時這裡會先壞掉：把新的目錄加進來，也加進 SAVED_UNTITLED
  const catalogs: Record<(typeof LOCALES)[number]['id'], { untitled: string; untitledSheet: string }> = { 'zh-TW': zh, en };
  await setLocale('en');
  for (const { id } of LOCALES) {
    assert.equal(sheetName(catalogs[id].untitled), en.untitled);
    assert.equal(sheetName(catalogs[id].untitledSheet), en.untitledSheet);
  }
});
