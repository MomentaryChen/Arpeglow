import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { defineMessages, getLocale, getMessages, loadMessages, matchLocale, setCatalogLoader, setLocale, subscribeLocale, type Catalog } from './i18n.ts';
import { pseudo } from './i18nPseudo.ts';

const zh = { title: '標題', count: (n: number) => `${n} 個`, group: { a: '甲' } };
const en: Catalog<typeof zh> = { title: 'Title', count: (n) => `${n} items`, group: { a: 'A' } };

afterEach(() => setLocale('zh-TW'));

describe('語言', () => {
  test('matchLocale：zh 開頭都是 zh-TW，照使用者的順序，不支援的跳過', () => {
    assert.equal(matchLocale(['zh-HK', 'en']), 'zh-TW');
    assert.equal(matchLocale(['zh']), 'zh-TW');
    assert.equal(matchLocale(['fr-FR', 'en-GB', 'zh-TW']), 'en');
    assert.equal(matchLocale(['EN']), 'en');
    assert.equal(matchLocale(['fr', 'eng']), null);
    assert.equal(matchLocale([]), null);
  });

  test('目錄載入完才換語言；換回來不用再下載', async () => {
    const calls: string[] = [];
    let release = () => {};
    setCatalogLoader((ns, locale) => {
      calls.push(`${ns} ${locale}`);
      return new Promise((r) => (release = () => r(en)));
    });
    const set = defineMessages('t1', zh);
    assert.deepEqual(calls, []);
    let notified = 0;
    const off = subscribeLocale(() => notified++);
    const done = setLocale('en');
    assert.equal(getLocale(), 'zh-TW');
    assert.equal(getMessages(set).title, '標題');
    release();
    await done;
    assert.equal(getLocale(), 'en');
    assert.equal(getMessages(set).count(2), '2 items');
    assert.ok(notified > 0);
    off();
    await setLocale('zh-TW');
    assert.equal(getMessages(set).title, '標題');
    await setLocale('en');
    assert.deepEqual(calls, ['t1 en']);
  });

  test('換了語言之後才登記的目錄自己開始載入，loadMessages 等得到', async () => {
    setCatalogLoader(async () => en);
    await setLocale('en');
    const set = defineMessages('t2', zh);
    assert.equal(getMessages(set).title, '標題');
    await loadMessages();
    assert.equal(getMessages(set).title, 'Title');
  });

  test('載入失敗用預設語言，不會丟錯；之後會再試', async () => {
    let ok = false;
    setCatalogLoader(async (ns) => {
      if (ns === 't3' && !ok) throw new Error('offline');
      return en;
    });
    const set = defineMessages('t3', zh);
    await setLocale('en');
    assert.equal(getMessages(set).title, '標題');
    ok = true;
    await loadMessages();
    assert.equal(getMessages(set).title, 'Title');
  });

  test('連續切換時以最後一次為準', async () => {
    setCatalogLoader(async () => en);
    defineMessages('t4', zh);
    await Promise.all([setLocale('en'), setLocale('zh-TW')]);
    assert.equal(getLocale(), 'zh-TW');
  });
});

test('pseudo：字串、函式、分組與夾著元素的句子都有記號', () => {
  const p = pseudo({ ...zh, empty: '', rich: <T,>(link: (s: string) => T) => ['看', link('條款'), '。'] }) as typeof zh & {
    empty: string;
    rich(link: (s: string) => { el: string }): unknown[];
  };
  assert.equal(p.title, '⟦標題⟧');
  assert.equal(p.count(3), '⟦3 個⟧');
  assert.equal(p.group.a, '⟦甲⟧');
  assert.equal(p.empty, '');
  assert.deepEqual(p.rich((el) => ({ el })), ['⟦看⟧', { el: '⟦條款⟧' }, '⟦。⟧']);
});
