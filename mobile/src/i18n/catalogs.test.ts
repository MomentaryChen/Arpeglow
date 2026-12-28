import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_LOCALE, LOCALES } from '@arpeglow/midi-core/i18n';
import { catalogLoader, type CatalogFiles } from './loader';

/**
 * App 的每一個文字目錄都要有每一種語言、同樣的 key，登記的名稱要對得上檔案位置，而且打包時收得到。
 * 自動找檔案：加目錄或加語言時不用改這個測試（跟 web/src/i18n/catalogs.test.ts 一樣；midi-core 的目錄內容由那邊檢查）。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..');
const CORE = path.join(HERE, '../../../packages/midi-core/src');
const SOURCE = `messages.${DEFAULT_LOCALE}.ts`;
const OTHERS = LOCALES.map((l) => l.id).filter((id) => id !== DEFAULT_LOCALE);

const filesIn = (root: string) => readdirSync(root, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'));
/** screens/home.messages.zh-TW.ts → screens/home；stage/messages.zh-TW.ts → stage */
const namesIn = (root: string) =>
  filesIn(root)
    .filter((f) => f.endsWith(SOURCE))
    .map((f) => f.slice(0, -SOURCE.length - 1));

const load = async (file: string) => (await import(pathToFileURL(file).href)) as { default: Record<string, unknown> };

/** 'page.title' → 'string' */
function shape(v: unknown, at = ''): Record<string, string> {
  if (typeof v !== 'object' || v === null) return { [at]: typeof v };
  return Object.assign({}, ...Object.entries(v).map(([k, x]) => shape(x, at ? `${at}.${k}` : k)));
}

test('找得到目錄', () => assert.ok(namesIn(APP).includes('screens/player') && namesIn(CORE).includes('music')));

for (const f of filesIn(APP).filter((x) => x.endsWith(SOURCE))) {
  const base = path.join(APP, f.slice(0, -SOURCE.length));
  const ns = f.slice(0, -SOURCE.length - 1);
  describe(ns, () => {
    test('messages.ts 登記的名稱跟檔案位置一致', () => {
      assert.ok(readFileSync(`${base}messages.ts`, 'utf8').includes(`defineMessages('${ns}',`), `defineMessages('${ns}', …)`);
    });
    for (const id of OTHERS) {
      test(`${id}：key 與種類都跟 ${DEFAULT_LOCALE} 相同，沒有空的，也沒有留著中文`, async () => {
        const file = `${base}messages.${id}.ts`;
        const target = shape((await load(file)).default);
        assert.deepEqual(target, shape((await load(base + SOURCE)).default));
        const text = readFileSync(file, 'utf8')
          .replaceAll('\r\n', '\n')
          .replace(/^\s*\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
        assert.ok(!/: (''|""|``),?$/m.test(text), '有空的翻譯');
        if (!/^(zh|ja|ko)/.test(id)) assert.ok(!/\p{Script=Han}/u.test(text), '有漢字');
      });
    }
  });
}

/** 照 native.ts 裡 require.context 的資料夾與篩選，做出 Metro 會收進來的檔案清單 */
function contexts(): CatalogFiles[] {
  const calls = [...readFileSync(path.join(HERE, 'native.ts'), 'utf8').matchAll(/require\.context\('([^']+)', true, \/(.+)\/\)/g)];
  return calls.map(([, folder, pattern]) => {
    const root = path.join(HERE, folder);
    const keys = filesIn(root)
      .map((f) => `./${f}`)
      .filter((f) => new RegExp(pattern).test(f));
    return Object.assign((f: string) => ({ default: path.join(root, f) as unknown }), { keys: () => keys });
  });
}

test('native.ts 收得到每個目錄（App 的與 midi-core 的），預設語言不重複收', async () => {
  const [app, core, ...rest] = contexts();
  assert.equal(rest.length, 0);
  const loadFile = catalogLoader(app, core);
  for (const id of OTHERS) {
    for (const ns of [...namesIn(APP), ...namesIn(CORE).map((n) => `core/${n}`)]) assert.ok(String(await loadFile(ns, id)).endsWith(`messages.${id}.ts`), `${ns} ${id}`);
    await assert.rejects(loadFile('nothing', id));
  }
  for (const f of [...app.keys(), ...core.keys()]) assert.ok(OTHERS.some((id) => f.endsWith(`messages.${id}.ts`)), f);
});
