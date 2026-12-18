/**
 * 後台「設定 → 搜尋查詢範本」：編輯補上的字、試算（伺服器試算，不打 YouTube）、
 * 儲存前提醒配額、送出的值是結構化的範本（不是 regex）。/api 一律用 page.route 擋掉。
 */
import { expect, test, type Page } from '@playwright/test';

const w = (word: string, ...aliases: string[]) => ({ word, aliases });
const DEFAULTS = {
  piano: { append: { zh: [w('midi', 'synthesia')], en: [w('midi', 'synthesia')] }, ignore: [] as string[] },
  guitar: {
    append: { zh: [w('吉他', 'guitar'), w('和弦', 'chord', 'chords')], en: [w('guitar', '吉他'), w('chords', 'chord', '和弦')] },
    ignore: ['guitar', 'guitars', '吉他', 'chord', 'chords'],
  },
  ukulele: {
    append: { zh: [w('烏克麗麗', 'ukulele', 'uke'), w('和弦', 'chord', 'chords')], en: [w('ukulele', 'uke'), w('chords', 'chord')] },
    ignore: ['ukulele', 'uke'],
  },
};

const item = (value: unknown, source: 'db' | 'default') => ({
  key: 'searchTemplates',
  label: '搜尋查詢範本',
  description: '',
  type: 'json',
  value,
  default: DEFAULTS,
  source,
  live: true,
  updatedAt: source === 'db' ? '2026-12-18T00:00:00Z' : null,
  updatedBy: source === 'db' ? 'admin' : null,
});

async function mockAdmin(page: Page) {
  const calls: { previews: any[]; puts: any[] } = { previews: [], puts: [] };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (p === '/api/admin/setup') return route.fulfill({ json: { needed: false, enabled: false } });
    if (p === '/api/admin/auth/me') {
      return route.fulfill({
        json: {
          user: { id: 1, username: 'admin', totpEnabled: true, disabled: false, lastLoginAt: null, createdAt: '2026-01-01T00:00:00Z', createdBy: null, lockedUntil: null },
        },
      });
    }
    if (p === '/api/admin/settings' && req.method() === 'GET') {
      return route.fulfill({ json: { items: [item(DEFAULTS, 'default')], secrets: { youtubeApiKey: true, adminToken: false, database: true } } });
    }
    if (p === '/api/admin/search-templates/preview') {
      const body = req.postDataJSON();
      calls.previews.push(body);
      const words = body.templates[body.instrument].append.zh.map((x: { word: string }) => x.word);
      return route.fulfill({
        json: { instrument: body.instrument, lang: 'zh', query: [body.input, ...words].join(' '), liveQuery: `${body.input} 吉他 和弦`, terms: [body.input], isDefault: false },
      });
    }
    if (p === '/api/admin/settings/searchTemplates' && req.method() === 'PUT') {
      const body = req.postDataJSON();
      calls.puts.push(body);
      return route.fulfill({ json: item(body.value, 'db') });
    }
    return route.fulfill({ status: 404, json: { error: 'NOT_FOUND' } });
  });
  return calls;
}

test('編輯吉他補上的字、試算、儲存前提醒配額', async ({ page }) => {
  const calls = await mockAdmin(page);
  await page.goto('/admin#settings');
  const editor = page.getByRole('form', { name: '搜尋查詢範本' });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('tab', { name: '吉他' })).toHaveAttribute('aria-selected', 'true');

  const first = editor.getByLabel('中文輸入第 1 個補上的字');
  await expect(first).toHaveValue('吉他');
  await first.fill('吉他譜');
  await editor.getByLabel('中文輸入第 1 個字的別名').fill('吉他, guitar, tab');

  // 試算：送出草稿（還沒儲存），顯示會送給 YouTube 的查詢
  await editor.getByLabel('試算歌名').fill('晴天');
  await editor.getByRole('button', { name: '試算' }).click();
  await expect(editor.getByTestId('tpl-preview-query')).toHaveText('晴天 吉他譜 和弦');
  expect(calls.previews[0].templates.guitar.append.zh[0]).toEqual({ word: '吉他譜', aliases: ['吉他', 'guitar', 'tab'] });
  await expect(editor.getByText('目前生效：')).toBeVisible();

  // 儲存：先提醒配額，取消就不送
  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('配額');
  await dialog.getByRole('button', { name: '取消' }).click();
  expect(calls.puts).toHaveLength(0);

  await editor.getByRole('button', { name: '儲存', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click();
  await expect(editor.getByRole('button', { name: '已儲存' })).toBeVisible();
  expect(calls.puts).toHaveLength(1);
  expect(calls.puts[0].value.guitar.append.zh[0]).toEqual({ word: '吉他譜', aliases: ['吉他', 'guitar', 'tab'] });
  expect(calls.puts[0].value.piano).toEqual(DEFAULTS.piano);
  // 儲存後可以還原預設
  await expect(editor.getByRole('button', { name: '還原預設' })).toBeVisible();
});

test('調整順序、刪除、這個樂器改回預設', async ({ page }) => {
  await mockAdmin(page);
  await page.goto('/admin#settings');
  const editor = page.getByRole('form', { name: '搜尋查詢範本' });
  await editor.getByRole('tab', { name: '烏克麗麗' }).click();
  await expect(editor.getByLabel('其他輸入第 1 個補上的字')).toHaveValue('ukulele');
  await editor.getByRole('button', { name: '往後' }).nth(2).click();
  await expect(editor.getByLabel('其他輸入第 1 個補上的字')).toHaveValue('chords');
  await expect(editor.getByLabel('其他輸入第 2 個補上的字')).toHaveValue('ukulele');
  await expect(editor.getByRole('tab', { name: /烏克麗麗 •/ })).toBeVisible();
  await editor.getByRole('button', { name: '這個樂器改回預設' }).click();
  await expect(editor.getByLabel('其他輸入第 1 個補上的字')).toHaveValue('ukulele');
  await expect(editor.getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
});
