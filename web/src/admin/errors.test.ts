import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { codeText, type Coded } from '../codeText';
import en from './messages.en';
import zh from './messages.zh-TW';

/**
 * 後台的目錄要跟伺服器對得上（web 的程式不 import server，只有測試直接讀它的原始碼）：
 * - 伺服器會回的錯誤代碼、稽核動作、通知種類、設定都有文字
 * - 帶 detail / params 的錯誤：中文目錄的句子跟伺服器的 message 一字不差，英文沒有漢字也沒有 undefined
 */
const SERVER = new URL('../../../server/src/', import.meta.url);
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, SERVER)), 'utf8');
const load = (file: string): Promise<any> => import(pathToFileURL(fileURLToPath(new URL(file, SERVER))).href);

const all = (text: string, re: RegExp) => [...new Set([...text.matchAll(re)].map((m) => m[1]))];

function sameAsServer(code: string, err: Coded & { message: string }) {
  assert.ok(err.detail && err.detail in zh.errors, `目錄沒有 ${err.detail}：${err.message}`);
  assert.equal(codeText(zh.errors, code, err), err.message);
  const text = codeText(en.errors, code, err);
  assert.ok(text && !/undefined|NaN/.test(text), `${err.detail}: ${text}`);
  // instrumentName() 依目前的語言（測試裡是中文），所以先把樂器拿掉
  assert.doesNotMatch(text.replace(/鋼琴|吉他|烏克麗麗/g, ''), /\p{Script=Han}/u);
}

test('管理 API 會回的錯誤代碼都在目錄裡', () => {
  const text = ['admin.ts', 'routes/adminAccounts.ts', 'routes/adminCatalog.ts', 'account/takedown.ts', 'settings.ts', 'auth.ts'].map(source).join('\n');
  const codes = [
    ...all(text, /(?:error: |detail: |AppError\(\d+, |fail\(\d+, |hit\(req\.ip, |SettingError\()'([A-Z_]+)'/g),
    ...all(source('searchTemplates.ts'), /'(TEMPLATE_[A-Z_]+)'/g),
    ...all(source('errors.ts') + source('youtube.ts'), /'((?:YOUTUBE|DATABASE|VIDEO|API|QUOTA)_[A-Z_]+)'/g),
  ];
  assert.ok(codes.length > 50, String(codes.length));
  // YOUTUBE_QUOTA_EXCEEDED 是 QUOTA_EXCEEDED 的 detail：後台的 QUOTA_EXCEEDED 只有這個意思
  assert.deepEqual(codes.filter((c) => !(c in zh.errors) && c !== 'YOUTUBE_QUOTA_EXCEEDED'), []);
});

test('稽核動作與登入結果的原因都有文字', () => {
  const text = ['admin.ts', 'settings.ts', 'routes/adminAccounts.ts', 'routes/adminCatalog.ts', 'cli.ts'].map(source).join('\n');
  const actions = all(text, /'((?:admin|auth|setting|featured|report|blocklist|cache|account)\.[a-z_]+)'/g);
  assert.ok(actions.length > 20, String(actions.length));
  assert.deepEqual(actions.filter((a) => !(a in zh.auditActions)), []);
  const reasons = all(source('admin.ts'), /(?:reason: |\? |: |attempted, |username, |, )'(bad_[a-z]+|locked|disabled|totp|trusted_device|completed)'/g);
  assert.ok(reasons.length >= 8, String(reasons));
  assert.deepEqual(reasons.filter((r) => !(r in zh.auditReasons)), []);
});

test('通知種類都有文字', async () => {
  const { NOTICE_KINDS } = await load('account/takedown.ts');
  assert.deepEqual(Object.keys(zh.noticeKinds), [...NOTICE_KINDS]);
});

test('設定的名稱與說明跟伺服器一樣，沒有漏掉的', async () => {
  const { SETTING_DEFS } = await load('settings.ts');
  assert.deepEqual(
    zh.settings,
    Object.fromEntries(SETTING_DEFS.map((d: { key: string; label: string; description: string }) => [d.key, { label: d.label, description: d.description }])),
  );
});

describe('INVALID_VALUE、WEAK_PASSWORD 的 detail 與 params', () => {
  test('設定', async () => {
    const { Settings } = await load('settings.ts');
    const settings = new Settings({ tx: () => assert.fail('不應該寫資料庫') });
    const cases: Array<[key: string, value: unknown, detail: string]> = [
      ['takedownResponseDays', 'x', 'SETTING_NOT_INTEGER'],
      ['takedownResponseDays', 31, 'SETTING_OUT_OF_RANGE'],
      ['siteName', ' ', 'SETTING_BLANK'],
      ['legalEffectiveDate', '2026/12/07', 'SETTING_BAD_DATE'],
      ['contactEmail', 'zq', 'SETTING_BAD_EMAIL'],
      ['siteName', 'x'.repeat(41), 'SETTING_TOO_LONG'],
    ];
    for (const [key, value, detail] of cases) {
      const e = await settings.set(key, value, 'zq', null).then(() => assert.fail(key), (x: any) => x);
      assert.equal(e.extra.detail, detail);
      sameAsServer(e.code, { ...e.extra, message: e.message });
    }
  });

  test('密碼', async () => {
    const { validateNewPassword } = await load('auth.ts');
    for (const [pw, detail] of [[1, 'PASSWORD_NOT_TEXT'], ['short', 'PASSWORD_TOO_SHORT'], ['x'.repeat(1025), 'PASSWORD_TOO_LONG']] as const) {
      const e = validateNewPassword(pw);
      assert.equal(e.detail, detail);
      sameAsServer('WEAK_PASSWORD', e);
    }
    assert.equal(validateNewPassword('x'.repeat(12)), null);
  });

  test('搜尋範本：每一種錯與每一個位置', async () => {
    const { DEFAULT_SEARCH_TEMPLATES, parseSearchTemplates } = await load('searchTemplates.ts');
    const many = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`);
    const wordOf = (word: unknown, aliases: unknown = []) => ({ word, aliases });
    /** 改壞預設範本的一個地方 */
    const edits: Array<(t: any) => unknown> = [
      (t) => (t.bass = {}),
      (t) => delete t.ukulele,
      (t) => (t.piano = 1),
      (t) => (t.piano.rank = 1),
      (t) => (t.guitar.append = 1),
      (t) => (t.guitar.append.ja = []),
      (t) => (t.guitar.append.zh = 'x'),
      (t) => (t.guitar.append.en = many(7).map((w) => wordOf(w))),
      (t) => (t.guitar.append.en[1] = 'x'),
      (t) => (t.guitar.append.en[1].regex = 'x'),
      (t) => (t.ukulele.append.zh[0].word = 7),
      (t) => (t.ukulele.append.zh[1].word = ' '),
      (t) => (t.ukulele.append.zh[1].word = 'x'.repeat(31)),
      (t) => (t.ukulele.append.en = [wordOf('a'), wordOf('A')]),
      (t) => (t.piano.append.en[0].aliases = 'x'),
      (t) => (t.piano.append.en[0].aliases = many(13)),
      (t) => (t.piano.append.en[0].aliases = ['a', '']),
      (t) => (t.piano.ignore = 'x'),
      (t) => (t.piano.ignore = many(61)),
      (t) => (t.piano.ignore = ['a', 'b\u0000']),
      (t) => {
        const long = (p: string) => many(50).map((w) => p + w.padEnd(27, '譜'));
        t.piano.ignore = long('a');
        t.guitar.ignore = long('b');
        t.ukulele.ignore = long('c');
      },
    ];
    const seen = new Set<string>();
    const fail = (v: unknown) => {
      try {
        parseSearchTemplates(v);
      } catch (e: any) {
        seen.add(e.extra.detail).add(`part:${e.extra.params.part}`);
        return sameAsServer('INVALID_VALUE', { ...e.extra, message: e.message });
      }
      assert.fail(JSON.stringify(v).slice(0, 200));
    };
    fail(null);
    for (const edit of edits) {
      const t = structuredClone(DEFAULT_SEARCH_TEMPLATES);
      edit(t);
      fail(t);
    }
    assert.deepEqual(all(source('searchTemplates.ts'), /'(TEMPLATE_[A-Z_]+)'/g).filter((c) => !seen.has(c)), []);
    for (const part of ['templates', 'instrument', 'append', 'appendLang', 'word', 'wordText', 'aliases', 'alias', 'ignore', 'ignoreWord']) assert.ok(seen.has(`part:${part}`), part);
  });
});
