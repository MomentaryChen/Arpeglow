import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * 每種語言一份的長文（legal/、intro/ 的 *.<語言>.tsx）：各語言要有同樣的段落、連結與儲存的 key。
 * 改了中文忘了改譯文（例如隱私權政策多一個 localStorage 的 key、條款多一條）時，這裡會不過。
 */
const SOURCE = '.zh-TW.tsx';

/** 註解不算；只留跟語言無關的東西 */
function outline(file: string) {
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const all = (re: RegExp) => [...text.matchAll(re)].map((m) => m[1]);
  return {
    // 「第 4 條」要一直是第 4 條：README 與別的頁面會引用
    sections: all(/<h2[^>]*>(\d+)\./g),
    headings: text.match(/<h[23]\b/g)?.length,
    ids: all(/\bid="([^"]+)"/g),
    items: text.match(/<(li|dt|summary)\b/g)?.length,
    links: all(/<Link to="([^"]+)"/g).sort(),
    // 路徑、localStorage 與資料庫的名稱；和弦譜的寫法舉例（有中文歌詞）不比
    codes: all(/<code>((?:yt2midi|arpeglow|openid|\/)[^<]*)<\/code>/g).sort(),
    config: [...new Set(all(/\{(config\.\w+)/g))].sort(),
    // 換頁條件與示意圖
    conditions: text.match(/\b(synced|vid|ukulele) (\?|&&)/g)?.length,
  };
}

/** 文中提到的「第 5 條」「section 5」，照出現的順序 */
const crossRefs = (file: string, re: RegExp) => [...readFileSync(file, 'utf8').matchAll(re)].map((m) => m[1]).sort();

for (const dir of ['legal', 'intro']) {
  const root = fileURLToPath(new URL(`./${dir}/`, import.meta.url));
  const files = readdirSync(root);
  for (const zh of files.filter((f) => f.endsWith(SOURCE))) {
    const name = zh.slice(0, -SOURCE.length);
    describe(`${dir}/${name}`, () => {
      for (const file of files.filter((f) => f.startsWith(`${name}.`) && f !== zh)) {
        test(`${file} 跟中文版的段落、連結、key 一致`, () => assert.deepEqual(outline(root + file), outline(root + zh)));
      }
      if (dir === 'legal') {
        test('英文引用的條號跟中文一樣', () =>
          assert.deepEqual(crossRefs(`${root}${name}.en.tsx`, /\bsection\s+(\d+)/g), crossRefs(root + zh, /第 (\d+) 條/g)));
      }
    });
  }
}
