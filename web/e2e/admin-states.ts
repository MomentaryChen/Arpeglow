/**
 * 後台的假資料（/api 用 page.route 擋掉，形狀同 web/dev/mock-admin.mjs）與走過每個畫面的流程。
 * 只用 class、順序找元素，不用文字：同一個流程可以用任何語言跑（admin-i18n.spec.ts）。
 */
import { expect, type Page } from '@playwright/test';

/** 訪客與管理者寫的內容一律用這個字開頭：不翻譯，檢查時才認得出來 */
export const CONTENT = 'Zq';
const AT = '2026-12-07T07:05:00Z';
const ACCOUNT_ID = '3f0c1111-2222-4333-8444-555566667777';
const word = (w: string, ...aliases: string[]) => ({ word: w, aliases });
const tpl = { append: { zh: [word('zq1', 'zq2'), word('zq3')], en: [word('zq1')] }, ignore: ['zq4'] };
const TEMPLATES = { piano: tpl, guitar: tpl, ukulele: tpl };

const user = (id: number, more: object = {}) => ({
  id, username: `${CONTENT}user${id}`, totpEnabled: true, disabled: false, lastLoginAt: AT, createdAt: AT, createdBy: null, lockedUntil: null, ...more,
});
/** 名稱與說明故意給不一樣的字：畫面上要的是目錄裡的，不是伺服器的；最後一個是目錄還沒有的 */
const setting = (key: string, type: string, value: unknown, more: object = {}) => ({
  key, label: `${CONTENT} server label`, description: `${CONTENT} server description`, type, value, default: value, source: 'default', live: true, updatedAt: null, updatedBy: null, ...more,
});
const SETTINGS = [
  setting('siteName', 'string', `${CONTENT}Site`, { source: 'db', updatedAt: AT, updatedBy: `${CONTENT}user1` }),
  setting('operatorName', 'string', null, { source: 'db', updatedAt: AT, updatedBy: `${CONTENT}user1` }),
  setting('contactEmail', 'email', 'zq@example.com', { source: 'env' }),
  setting('governingLaw', 'string', null),
  setting('legalEffectiveDate', 'date', null),
  setting('consentVersion', 'string', '1'),
  setting('takedownResponseDays', 'int', 3, { min: 1, max: 30 }),
  setting('dailyYoutubeSearchBudget', 'int', 90, { min: 0, max: 1000 }),
  setting('cacheTtlMinutes', 'int', 1440, { live: false, min: 5, max: 10080 }),
  setting('eventsRetentionDays', 'int', 400, { live: false, min: 30, max: 3650 }),
  setting('rateLimitSearchPerMin', 'int', 20, { live: false, min: 0, max: 600 }),
  setting('rateLimitYoutubePerHour', 'int', 10, { live: false, min: 0, max: 1000 }),
  setting('rateLimitYoutubePerDay', 'int', 30, { live: false, min: 0, max: 10000 }),
  setting('searchTemplates', 'json', TEMPLATES, { source: 'db', updatedAt: AT, updatedBy: `${CONTENT}user1` }),
];

const report = (id: number, status: string, reason: string, more: object = {}) => ({
  id: String(id), visitor_id: null, video_id: 'M7lc1UVf-VE', url: null, reason, message: `${CONTENT} message`, contact: 'zq@example.com', status,
  resolution_note: null, created_at: AT, resolved_at: null, title: `${CONTENT} song`, channel_title: `${CONTENT} channel`, channel_id: 'UCzq', ...more,
});
const REPORTS = [
  report(1, 'open', 'copyright', { url: 'https://zq.example.com/a.mid' }),
  report(2, 'open', 'broken'),
  report(3, 'blocked', 'inappropriate', { resolution_note: `${CONTENT} note`, resolved_at: AT }),
  report(4, 'dismissed', 'other'),
];
const AUDIT_ACTIONS = ['admin.setup', 'auth.totp_setup', 'auth.logout', 'auth.password_change', 'auth.device_revoke', 'admin.create', 'admin.disable', 'admin.enable', 'admin.reset_totp', 'admin.reset_password', 'admin.unlock', 'setting.update', 'setting.reset', 'featured.add', 'featured.remove', 'report.resolve', 'blocklist.add', 'blocklist.remove', 'cache.purge', 'account.lookup', 'account.takedown_lift'];
const AUDIT = [
  ...['bad_password', 'locked', 'disabled', 'bad_totp'].map((reason) => ({ action: 'auth.login', ok: false, detail: { reason } })),
  ...['trusted_device', 'totp'].map((reason) => ({ action: 'auth.login', ok: true, detail: { reason } })),
  ...['completed', 'bad_key'].map((reason) => ({ action: 'admin.setup', ok: false, detail: { reason } })),
  // 這兩個的 reason 是管理者填的文字
  ...['account.takedown', 'account.close'].map((action) => ({ action, ok: true, detail: { reason: `${CONTENT} reason` } })),
  ...AUDIT_ACTIONS.map((action) => ({ action, ok: true, detail: null })),
].map((a, i) => ({ id: 100 - i, createdAt: AT, actor: `${CONTENT}user1`, target: null, ip: null, ...a }));

const STATS = {
  timezone: 'UTC', days: 30, instrument: null,
  totals: { generated_at: AT, visitors_all_time: 12345, visitors_today: 56, searches_today: 78, youtube_search_calls_quota_day: 12 },
  daily: [7, 6, 5, 3].map((d) => ({ date: `2026-12-0${d}`, visitors: 1000 + d, page_views: 90, searches: 40, video_selects: 20, link_clicks: 5 })),
  topQueries: [null, 'piano', 'guitar', 'ukulele'].map((instrument, i) => ({ query: `${CONTENT} ${i}`, instrument, count: 9 - i, visitors: 3 - i, last_searched_at: AT })),
  zeroResultQueries: [{ query: `${CONTENT} none`, instrument: 'guitar', count: 4 }],
  topVideos: [{ video_id: 'M7lc1UVf-VE', title: `${CONTENT} video`, selects: 1234 }],
};
const account = (closed: boolean) => ({
  account: { id: ACCOUNT_ID, createdAt: AT, lastSeenAt: AT, closedAt: closed ? AT : null, closedReason: closed ? `${CONTENT} reason` : null, identities: [{ provider: 'google', createdAt: AT }], usageBytes: 2048 },
  items: ['chordSheet', 'song', 'tabFile'].map((collection, i) => ({ collection, id: `zq${i}`, title: i ? `${CONTENT} title` : null, size: 1500, updatedAt: AT })),
  takedowns: [{ collection: 'song', id: 'zq9', title: `${CONTENT} title`, createdAt: AT, noticeId: 1 }],
  notices: [
    { id: 1, kind: 'takedown', body: `${CONTENT} body`, refs: [], createdAt: AT, readAt: AT },
    { id: 2, kind: 'takedown_lifted', body: `${CONTENT} body`, refs: [], createdAt: AT, readAt: null },
    { id: 3, kind: 'account_closed', body: `${CONTENT} body`, refs: [], createdAt: AT, readAt: null },
  ],
});

export interface AdminMock {
  signedIn: boolean;
  /** 初始化：需要而且可以、需要但沒開放、不需要 */
  setup: 'on' | 'off' | 'done';
  /** 清單都是空的，快取資料庫連不上 */
  empty: boolean;
  /** 每個路徑（方法＋網址開頭）要回的錯誤 */
  fail: Record<string, { status: number; body: object }>;
}

export async function mockAdmin(page: Page, init: Partial<AdminMock> = {}): Promise<AdminMock> {
  const s: AdminMock = { signedIn: true, setup: 'done', empty: false, fail: {}, ...init };
  let closed = false;
  const list = <T,>(items: T[]) => ({ items: s.empty ? [] : items });
  await page.route('https://i.ytimg.com/**', (route) => route.abort());
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const at = `${req.method()} ${url.pathname.replace('/api/admin/', '')}`;
    const json = (body: unknown) => route.fulfill({ json: body as object });
    const bad = Object.entries(s.fail).find(([k]) => at.startsWith(k))?.[1];
    if (bad) return route.fulfill({ status: bad.status, json: bad.body });
    const challenge = { step: 'totp_setup', challengeId: 'c', secret: 'KRSXG5CTMVRXEZLU', otpauthUri: 'otpauth://totp/x?secret=KRSXG5CTMVRXEZLU' };
    if (at === 'GET setup') return json({ needed: s.setup !== 'done', enabled: s.setup === 'on' });
    if (at === 'POST setup') return json(challenge);
    if (at === 'GET auth/me') return s.signedIn ? json({ user: user(1) }) : route.fulfill({ status: 401, json: { error: 'UNAUTHORIZED' } });
    if (at === 'POST auth/login') return json({ step: 'totp', challengeId: 'c' });
    if (at === 'POST auth/totp') return json({ step: 'done', user: user(1) });
    if (at === 'GET auth/devices') {
      return json({
        ...list([
          { id: 1, createdAt: AT, lastUsedAt: AT, expiresAt: '2099-01-01T00:00:00Z', ip: '203.0.113.5', userAgent: null },
          { id: 2, createdAt: AT, lastUsedAt: null, expiresAt: AT, ip: null, userAgent: 'Windows Chrome/1' },
        ]),
        currentId: 1,
      });
    }
    if (at === 'GET stats') {
      return json(s.empty ? { ...STATS, daily: [], topQueries: [], zeroResultQueries: [], topVideos: [] } : STATS);
    }
    if (at === 'GET cache') {
      return json({
        cache: s.empty ? null : { entries: 120, live_entries: 80, hits: 4567, table_size: '1024 kB' },
        quota: { day: '2026-12-07', used: 90, budget: s.empty ? 0 : 90, exhausted: !s.empty, resetsInSec: 7300 },
      });
    }
    if (at === 'DELETE cache') return json({ memory: 3, database: s.empty ? null : 7 });
    if (at === 'GET reports') {
      const status = url.searchParams.get('status');
      return json(list(REPORTS.filter((r) => status === 'all' || r.status === status)));
    }
    if (at.startsWith('POST reports/')) {
      const block = req.postDataJSON().action === 'block';
      return json({ status: block ? 'blocked' : 'dismissed', closedReports: [1, 2], blocked: block ? { kind: 'host', value: 'zq.example.com' } : null });
    }
    if (at === 'GET blocklist') {
      return json(list(['video', 'channel', 'url', 'host'].map((kind, i) => ({ id: String(i), kind, value: 'zq', reason: `${CONTENT} reason`, report_id: '7', created_at: AT }))));
    }
    if (at === 'GET featured') {
      return json(list([{ id: 'M7lc1UVf-VE', title: `${CONTENT} video`, channelTitle: `${CONTENT} channel`, links: [], hasMidiLink: true, note: `${CONTENT} note`, sortOrder: 3, featuredAt: AT, updatedAt: AT }]));
    }
    if (at === 'GET settings') {
      return json({ items: SETTINGS, secrets: { youtubeApiKey: true, adminToken: false, database: true } });
    }
    if (at.startsWith('PUT settings/')) return json({ ...SETTINGS.find((x) => at.endsWith(x.key)), value: req.postDataJSON().value });
    if (at === 'POST search-templates/preview') {
      return json({ instrument: 'guitar', lang: 'zh', query: 'zq zq1', liveQuery: 'zq zq9', terms: ['zq', 'zq5'], isDefault: true });
    }
    if (at === 'GET audit') return json({ ...list(AUDIT), nextBefore: s.empty ? null : 5 });
    if (at === 'GET users') {
      return json({ items: [user(1), user(2, { lockedUntil: '2099-01-01T00:00:00Z', createdBy: `${CONTENT}user1`, totpEnabled: false }), user(3, { disabled: true })] });
    }
    if (at === 'POST users') return json({ user: user(9), initialPassword: 'zqzq' });
    if (at.endsWith('/reset-password')) return json({ initialPassword: 'zqzq' });
    if (at === `GET accounts/${ACCOUNT_ID}`) return json(account(closed));
    if (at.endsWith('/takedown')) return json({ noticeId: 5, removed: 1 });
    if (at.endsWith('/close')) {
      closed = true;
      return json({ closedAt: AT, removedItems: 4 });
    }
    return route.fulfill({ status: 204 });
  });
  return s;
}

/** 走到一個畫面時呼叫 */
type Visit = (name: string) => Promise<void>;

export const TABS = ['overview', 'reports', 'featured', 'blocklist', 'accounts', 'cache', 'settings', 'audit', 'users', 'account'] as const;

export async function openTab(page: Page, tab: (typeof TABS)[number]) {
  // 一定要重新載入：只換 # 不會
  await page.goto('about:blank');
  await page.goto(`/admin#${tab}`);
  await expect(page.locator('.adm-page-head h2')).toBeVisible();
  // 資料都到了（載入中的那一行是 .adm-muted 而且是 .adm-stack 的直接子元素、沒有別的 class）
  await expect(page.locator('.adm-stack > .adm-muted:not(.adm-small)')).toHaveCount(0);
}

async function lookUpAccount(page: Page) {
  await page.locator('.adm-inline-form input').first().fill(ACCOUNT_ID);
  await page.locator('.adm-inline-form button').first().click();
  await expect(page.locator('.adm-section').first()).toBeVisible();
}

const modal = (page: Page) => page.locator('.adm-modal');
const modalCancel = (page: Page) => modal(page).locator('.adm-modal-actions button').first().click();
const modalOk = (page: Page) => modal(page).locator('.adm-modal-actions button').last().click();

/** 每個分頁平常的樣子，以及它的對話框與操作結果 */
export const FLOWS: Record<(typeof TABS)[number], (page: Page, visit: Visit) => Promise<void>> = {
  async overview(page, visit) {
    await page.locator('.adm-detail-table summary').click();
    await page.locator('.adm-chart rect').first().hover();
    await expect(page.locator('.adm-tooltip')).toBeVisible();
    await visit('圖表的提示、表格');
    await page.locator('.adm-side-foot button').click();
    await visit('登出確認');
  },
  async reports(page, visit) {
    for (const i of [1, 2, 3]) {
      await page.locator('.adm-pills button').nth(i).click();
      await expect(page.locator('.adm-pills button').nth(i)).toHaveClass('active');
      await expect(page.locator('.adm-pill-count')).toBeVisible();
      await visit(`狀態 ${i}`);
    }
    // 全部：第一個有連結，第二個沒有
    for (const i of [0, 1]) {
      await page.locator('.adm-report').nth(i).locator('.adm-btn.danger').click();
      await visit(`封鎖 ${i}`);
      for (const kind of ['video', 'channel', 'url', 'host']) {
        await modal(page).locator('select').selectOption(kind);
        await visit(`封鎖 ${i} ${kind}`);
      }
      if (i) await modalOk(page);
      else await modalCancel(page);
    }
    await expect(page.locator('.adm-info')).toBeVisible();
    await visit('已封鎖');
    await page.locator('.adm-report').first().locator('.adm-row .adm-btn').last().click();
    await visit('駁回');
    await modalOk(page);
    await expect(modal(page)).toHaveCount(0);
    await visit('已駁回');
  },
  async featured(page, visit) {
    await page.locator('.adm-tile .adm-btn').click();
    await visit('移除確認');
  },
  async blocklist(page, visit) {
    for (const kind of ['channel', 'url', 'host']) {
      await page.locator('select').selectOption(kind);
      await visit(`新增 ${kind}`);
    }
    for (const i of [0, 1, 2, 3]) {
      await page.locator('.adm-table .adm-btn').nth(i).click();
      await visit(`解除 ${i}`);
      await modalCancel(page);
    }
  },
  async accounts(page, visit) {
    await page.locator('.adm-inline-form input').fill('zq');
    await page.locator('.adm-inline-form button').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await visit('代號不對');
    await lookUpAccount(page);
    await visit('帳號');
    await page.locator('.adm-table input[type=checkbox]').first().check();
    await page.locator('textarea').fill(`${CONTENT} why`);
    await page.locator('.adm-section .adm-row .adm-btn.danger').click();
    await visit('移除確認');
    await modalOk(page);
    await expect(page.locator('.adm-panel.adm-small')).toBeVisible();
    await visit('已移除');
    page.once('dialog', (d) => void d.accept('zq'));
    await page.locator('.adm-table .adm-btn').click();
    await expect(page.locator('.adm-panel.adm-small')).toBeVisible();
    await visit('已解除');
    await page.locator('textarea').fill(`${CONTENT} why`);
    await page.locator('.adm-section .adm-row .adm-btn').last().click();
    await visit('停用確認');
    await modal(page).locator('input').fill('CLOSE');
    await modalOk(page);
    await expect(page.locator('.adm-tag.bad')).toBeVisible();
    await visit('已停用');
  },
  async cache(page, visit) {
    await page.locator('.adm-inline-form input').fill('zq');
    await page.locator('.adm-inline-form button').click();
    await visit('清除一個');
    await modalOk(page);
    await expect(page.locator('.adm-info')).toBeVisible();
    await visit('已清除');
    await page.locator('.adm-btn.danger').click();
    await visit('清除全部');
  },
  async settings(page, visit) {
    const row = page.locator('.adm-settings .adm-setting');
    await row.nth(0).locator('.adm-row .adm-btn').last().click();
    await visit('恢復預設');
    await modalCancel(page);
    await row.nth(1).locator('.adm-row .adm-btn').last().click();
    await visit('恢復成未設定');
    await modalCancel(page);
    await row.nth(5).locator('input').fill('2');
    await row.nth(5).locator('.adm-btn.primary').click();
    await visit('同意版本');
    await modalOk(page);
    await expect(modal(page)).toHaveCount(0);
    await visit('已儲存');
    const tpl = page.locator('.adm-templates');
    await tpl.locator('.adm-templates-word input').first().fill('zq8');
    await tpl.locator('.adm-templates-trial input').fill('zq');
    await tpl.locator('.adm-templates-trial button').click();
    await expect(page.getByTestId('tpl-preview-query')).toBeVisible();
    await visit('範本試算');
    await tpl.locator('.adm-btn.primary').last().click();
    await visit('範本儲存');
    await modalCancel(page);
    await tpl.locator('.adm-row .adm-btn').nth(-2).click();
    await visit('範本還原');
  },
  async audit() {},
  async users(page, visit) {
    const row = page.locator('.adm-table tbody tr');
    for (const [r, b] of [[1, 0], [1, 1], [1, 2], [1, 3], [2, 0]]) {
      await row.nth(r).locator('.adm-btn').nth(b).click();
      await visit(`動作 ${r}-${b}`);
      await modalOk(page);
      if (b === 1) {
        await expect(page.locator('.adm-secret')).toBeVisible();
        await visit('新密碼');
        await modalOk(page);
      } else {
        await expect(page.locator('.adm-info')).toBeVisible();
        await visit(`完成 ${r}-${b}`);
      }
    }
    await page.locator('.adm-inline-form input').fill('zquser9');
    await page.locator('.adm-inline-form button').click();
    await expect(page.locator('.adm-secret')).toBeVisible();
    await visit('新增管理員');
  },
  async account(page, visit) {
    await page.locator('.adm-toolbar .adm-btn').click();
    await visit('全部撤銷');
    await modalCancel(page);
    for (const i of [0, 1]) {
      await page.locator('.adm-table .adm-btn').nth(i).click();
      await visit(`撤銷 ${i}`);
      await modalCancel(page);
    }
    const pw = page.locator('input[type=password]');
    await pw.nth(0).fill('short');
    await pw.nth(1).fill('short');
    await pw.nth(2).fill('other');
    await visit('密碼不合格');
    await pw.nth(0).fill('zqzqzqzqzqzq');
    await pw.nth(1).fill('zqzqzqzqzqzq');
    await visit('密碼相同');
    await pw.nth(1).fill('zqzqzqzqzqzz');
    await pw.nth(2).fill('zqzqzqzqzqzz');
    await page.locator('form .adm-btn.primary').click();
    await expect(page.locator('.adm-info')).toBeVisible();
    await visit('密碼已改');
  },
};

/** 登入、初始化、兩步驟驗證 */
export async function walkLogin(page: Page, s: AdminMock, visit: Visit) {
  s.signedIn = false;
  const open = async () => {
    await page.goto('about:blank');
    await page.goto('/admin');
    await expect(page.locator('.adm-login-card h1')).toBeVisible();
  };
  const submit = page.locator('.adm-btn.block');
  await open();
  await visit('登入');
  const inputs = page.locator('.adm-login-card input');
  await inputs.nth(0).fill('zq');
  await inputs.nth(1).fill('zq');
  s.fail = { 'POST auth/login': { status: 429, body: { error: 'RATE_LIMITED', retryAfterSec: 300 } } };
  await submit.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await visit('太多次');
  s.fail = { 'POST auth/totp': { status: 401, body: { error: 'INVALID_CODE' } } };
  await submit.click();
  await expect(page.locator('.adm-otp')).toBeVisible();
  await visit('驗證碼');
  for (let i = 0; i < 5; i++) {
    await page.locator('.adm-otp').fill('000000');
    await expect(page.getByRole('alert')).toBeVisible();
    if (i === 0) await visit('驗證碼錯誤');
    if (i < 4) await expect(page.locator('.adm-otp')).toHaveValue('');
    await expect(page.locator('.adm-otp[readonly]')).toHaveCount(0);
  }
  await expect(page.locator('.adm-otp')).toHaveCount(0);
  await visit('驗證碼錯太多次');

  s.setup = 'off';
  s.fail = {};
  await open();
  await visit('不能初始化');

  s.setup = 'on';
  await open();
  await visit('初始化');
  for (const [i, v] of ['zq', '!', 'short', 'other'].entries()) await inputs.nth(i).fill(v);
  await visit('初始化：填錯');
  for (const [i, v] of ['zq', 'zquser', 'zqzqzqzqzqzq', 'zqzqzqzqzqzq'].entries()) await inputs.nth(i).fill(v);
  await submit.click();
  await expect(page.locator('.adm-qr img')).toBeVisible();
  await visit('設定兩步驟驗證');
}
