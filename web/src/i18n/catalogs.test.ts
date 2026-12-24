import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_LOCALE, LOCALES } from '@arpeglow/midi-core/i18n';

/**
 * 每一個文字目錄都要有每一種語言、同樣的 key，而且登記的名稱要對得上檔案位置（對不上就載入不到，畫面會是中文）。
 * 自動找檔案：加目錄或加語言時不用改這個測試。
 */
const WEB = fileURLToPath(new URL('..', import.meta.url));
const CORE = fileURLToPath(new URL('../../../packages/midi-core/src/', import.meta.url));
const SOURCE = `messages.${DEFAULT_LOCALE}.ts`;

const catalogs = [
  { root: WEB, prefix: '' },
  { root: CORE, prefix: 'core/' },
].flatMap(({ root, prefix }) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => f.endsWith(SOURCE))
    // tuner/messages.zh-TW.ts → tuner；chords/sheetCheck.messages.zh-TW.ts → chords/sheetCheck
    .map((f) => ({ ns: prefix + f.slice(0, -SOURCE.length - 1), base: path.join(root, f.slice(0, -SOURCE.length)) })),
);

const load = async (file: string) => (await import(pathToFileURL(file).href)).default as Record<string, unknown>;

/** 'page.title' → 'string' */
function shape(v: unknown, at = ''): Record<string, string> {
  if (typeof v !== 'object' || v === null) return { [at]: typeof v };
  return Object.assign({}, ...Object.entries(v).map(([k, x]) => shape(x, at ? `${at}.${k}` : k)));
}

test('找得到目錄', () => assert.ok(catalogs.some((c) => c.ns === 'tuner') && catalogs.some((c) => c.ns === 'core/music')));

for (const { ns, base } of catalogs) {
  describe(ns, () => {
    test('messages.ts 登記的名稱跟檔案位置一致', () => {
      assert.ok(readFileSync(`${base}messages.ts`, 'utf8').includes(`defineMessages('${ns}',`), `defineMessages('${ns}', …)`);
    });
    for (const { id } of LOCALES) {
      if (id === DEFAULT_LOCALE) continue;
      test(`${id}：key 與種類都跟 ${DEFAULT_LOCALE} 相同，沒有空的，也沒有留著中文`, async () => {
        const file = `${base}messages.${id}.ts`;
        const target = shape(await load(file));
        assert.deepEqual(target, shape(await load(base + SOURCE)));
        // 註解可以是中文
        const text = readFileSync(file, 'utf8').replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
        assert.ok(!/: (''|""|``),?$/m.test(text), '有空的翻譯');
        // 日文等本來就用漢字的語言不檢查
        if (!/^(zh|ja|ko)/.test(id)) assert.ok(!/\p{Script=Han}/u.test(text), '有漢字');
      });
    }
  });
}
