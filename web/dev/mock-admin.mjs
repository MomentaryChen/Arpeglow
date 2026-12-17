#!/usr/bin/env node
/**
 * 管理後台的「假後端」，只給前端開發用（不會被打包，也不會部署）。
 *
 *   node web/dev/mock-admin.mjs                    # 監聽 127.0.0.1:8788
 *   API_PROXY_TARGET=http://localhost:8788 pnpm --filter ./web dev
 *   開 http://localhost:5173/admin
 *
 * 帳號：admin / password123456（已設定 TOTP）、newbie / password123456（第一次登入，要設定 TOTP）
 * 驗證碼：任何 6 位數都可以，除了 000000（模擬錯誤）。
 * 回應形狀照 docs/admin-design.md 與既有的 server/src 路由（snake_case、bigint id 是字串）。
 * 環境變數 MOCK_SETUP=1：一開始沒有任何管理者，走網頁初始化（初始化金鑰 = setup-key-123）；
 *   MOCK_SETUP=disabled：沒有管理者且沒設 ADMIN_TOKEN（初始化停用）。
 * 環境變數 MOCK_NO_DB=1：stats 回 503、cache.cache 回 null（模擬資料庫掛掉）。
 */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';

const PORT = Number(process.env.MOCK_PORT || 8788);
const NO_DB = process.env.MOCK_NO_DB === '1';
const now = () => new Date().toISOString();
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();

let nextUserId = 3;
const users = [
  { id: 1, username: 'admin', password: 'password123456', totpEnabled: true, disabled: false, lastLoginAt: ago(600), createdAt: ago(99999), createdBy: 'cli', lockedUntil: null },
  { id: 2, username: 'newbie', password: 'password123456', totpEnabled: false, disabled: false, lastLoginAt: null, createdAt: ago(3000), createdBy: 'admin', lockedUntil: new Date(Date.now() + 600_000).toISOString() },
];
const SETUP = process.env.MOCK_SETUP;
const SETUP_KEY = SETUP === 'disabled' ? null : 'setup-key-123';
if (SETUP) users.length = 0;
function mockDaily(days, tz) {
  const out = [];
  for (let i = 0; i < days; i++) {
    if (i === 9 || i === 10) continue;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() - i * 864e5));
    const visitors = Math.round(40 + 25 * Math.sin(i / 3) + (i % 7 === 5 ? 30 : 0));
    out.push({ date, visitors, page_views: visitors * 2 + 7, searches: Math.round(visitors * 1.4), video_selects: Math.round(visitors * 0.7), link_clicks: Math.round(visitors * 0.2) });
  }
  return out;
}
const pub = ({ password, ...u }) => u;
const sessions = new Map(); // token -> userId
const challenges = new Map(); // id -> { userId, setup }
const trusted = new Map(); // token -> deviceId
let devices = [
  { id: 1, userId: 1, createdAt: ago(5000), lastUsedAt: ago(100), expiresAt: new Date(Date.now() + 80 * 864e5).toISOString(), ip: '203.0.113.5', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' },
];
let nextDeviceId = 2;

let nextAuditId = 1;
const audit = [];
function log(actor, action, target = null, detail = null, ok = true, ip = '127.0.0.1') {
  audit.push({ id: nextAuditId++, createdAt: now(), actor, action, target, detail, ok, ip });
}
for (let i = 0; i < 120; i++) log('admin', ['setting.update', 'blocklist.add', 'cache.purge', 'featured.add'][i % 4], `x:${i}`, { i });
log('?root', 'auth.login', null, { reason: 'bad_password' }, false, null);

const settingDefs = [
  ['siteName', '網站名稱', '顯示在標題與頁首', 'string', 'Arpeglow', true, undefined, 40],
  ['operatorName', '營運者名稱', '服務條款與隱私權政策中的營運者', 'string', null, true, undefined, 100],
  ['contactEmail', '聯絡 Email', '下架通知與聯絡用', 'email', null, true],
  ['governingLaw', '準據法', '', 'string', null, true, undefined, 100],
  ['legalEffectiveDate', '條款生效日', '', 'date', '2026-01-01', true],
  ['consentVersion', '同意版本', '改了所有訪客要重新同意', 'string', '1', true, undefined, 20],
  ['takedownResponseDays', '下架回應天數', '', 'int', 3, true, 1, 30],
  ['dailyYoutubeSearchBudget', '每日 YouTube 搜尋上限', '0 = 不限', 'int', 90, true, 0, 1000],
  ['cacheTtlMinutes', '搜尋快取時間（分鐘）', '', 'int', 1440, false, 5, 10080],
  ['eventsRetentionDays', '使用紀錄保留天數', '', 'int', 400, false, 30, 3650],
  ['rateLimitSearchPerMin', '每分鐘搜尋上限（每 IP）', '', 'int', 20, false, 0, 600],
  ['rateLimitYoutubePerHour', '每小時 YouTube 查詢上限（每 IP）', '', 'int', 30, false, 0, 1000],
  ['rateLimitYoutubePerDay', '每日 YouTube 查詢上限（每 IP）', '', 'int', 100, false, 0, 10000],
];
const dbSettings = new Map([['siteName', { value: 'Arpeglow 測試', updatedAt: ago(30), updatedBy: 'admin' }]]);
function settingItem([key, label, description, type, def, live, min, max]) {
  const d = dbSettings.get(key);
  return {
    key, label, description, type, live, ...(min !== undefined && { min }), ...(max !== undefined && { max }),
    value: d ? d.value : def, default: def, source: d ? 'db' : key === 'contactEmail' ? 'env' : 'default',
    updatedAt: d?.updatedAt ?? null, updatedBy: d?.updatedBy ?? null,
  };
}

let nextBlockId = 3;
let blocklist = [
  { id: '1', kind: 'video', value: 'dQw4w9WgXcQ', reason: 'test', report_id: null, created_at: ago(500) },
  { id: '2', kind: 'host', value: 'bad.example.com', reason: null, report_id: '7', created_at: ago(900) },
];
let reports = [
  { id: '7', visitor_id: null, video_id: 'abcdefghijk', url: 'https://bad.example.com/file.mid', reason: 'copyright', message: '這是我的作品\n請下架', contact: 'me@example.com', status: 'blocked', resolution_note: 'report #7', created_at: ago(1000), resolved_at: ago(900), title: 'Some Song', channel_title: 'Ch', channel_id: 'UC' + 'a'.repeat(22) },
  { id: '8', visitor_id: null, video_id: 'zzzzzzzzzzz', url: null, reason: 'broken', message: null, contact: null, status: 'open', resolution_note: null, created_at: ago(10), resolved_at: null, title: 'Canon in D &amp; more', channel_title: 'Piano', channel_id: 'UC' + 'b'.repeat(22) },
];
let featured = [
  { id: 'M7lc1UVf-VE', title: 'Featured &amp; video', channelTitle: 'YouTube Dev', channelId: 'UCx', publishedAt: ago(9999), thumbnail: 'https://i.ytimg.com/vi/M7lc1UVf-VE/mqdefault.jpg', duration: 'PT3M', viewCount: 1, likeCount: 1, links: [], hasMidiLink: true, hasDownloadLink: false, mentionsMidi: true, note: '測試備註', sortOrder: 0, featuredAt: ago(100), updatedAt: ago(100) },
];

function cookies(req) {
  return Object.fromEntries((req.headers.cookie ?? '').split(/;\s*/).filter(Boolean).map((c) => c.split('=').map(decodeURIComponent)));
}
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}
const fail = (res, status, error, message) => send(res, status, { error, ...(message && { message }) });

function startSession(res, user, extra = []) {
  const t = randomBytes(16).toString('hex');
  sessions.set(t, user.id);
  user.lastLoginAt = now();
  res.setHeader('Set-Cookie', [`yt2_admin_session=${t}; Path=/api/admin; HttpOnly; SameSite=Strict`, ...extra]);
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const m = req.method;
  let body = {};
  if (m !== 'GET') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    if (raw && !(req.headers['content-type'] ?? '').startsWith('application/json')) return fail(res, 415, 'UNSUPPORTED_MEDIA_TYPE');
    try { body = raw ? JSON.parse(raw) : {}; } catch { return fail(res, 400, 'BAD_JSON'); }
  }
  console.log(m, p, m !== 'GET' ? JSON.stringify(body).replace(/"(password|currentPassword|newPassword|code|setupKey)":"[^"]*"/g, '"$1":"***"') : '');
  await new Promise((r) => setTimeout(r, 150));
  const c = cookies(req);
  const me = users.find((u) => u.id === sessions.get(c.yt2_admin_session));

  // ---- 網頁初始化（不需要 session）----
  if (p === '/api/admin/setup' && m === 'GET') return send(res, 200, { needed: users.length === 0, enabled: !!SETUP_KEY && !NO_DB });
  if (p === '/api/admin/setup' && m === 'POST') {
    if (users.length > 0) return fail(res, 409, 'SETUP_COMPLETED');
    if (!SETUP_KEY) return fail(res, 403, 'SETUP_DISABLED');
    if (body.setupKey !== SETUP_KEY) {
      log('?setup', 'admin.setup', null, null, false, null);
      return fail(res, 401, 'INVALID_SETUP_KEY');
    }
    const name = String(body.username ?? '').toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(name)) return fail(res, 400, 'INVALID_USERNAME', '帳號格式不正確');
    if (String(body.password ?? '').length < 12) return fail(res, 400, 'WEAK_PASSWORD', '密碼至少 12 字');
    const u = { id: nextUserId++, username: name, password: body.password, totpEnabled: false, disabled: false, lastLoginAt: null, createdAt: now(), createdBy: 'setup', lockedUntil: null };
    users.push(u);
    log(name, 'admin.setup', `user:${name}`);
    const challengeId = randomBytes(8).toString('hex');
    challenges.set(challengeId, { userId: u.id, setup: true, tries: 0 });
    const secret = 'KRSXG5CTMVRXEZLUKRSXG5CTMVRXEZLU';
    return send(res, 200, { step: 'totp_setup', challengeId, secret, otpauthUri: `otpauth://totp/Arpeglow:${name}?secret=${secret}&issuer=Arpeglow&algorithm=SHA1&digits=6&period=30` });
  }

  // ---- 驗證（不需要 session）----
  if (p === '/api/admin/auth/login' && m === 'POST') {
    const u = users.find((x) => x.username === String(body.username ?? '').toLowerCase());
    if (!u || u.password !== body.password || u.disabled) {
      log('?' + String(body.username).slice(0, 64), 'auth.login', null, { reason: 'bad_password' }, false, null);
      return fail(res, 401, 'INVALID_CREDENTIALS');
    }
    const dev = devices.find((d) => d.id === trusted.get(c.yt2_admin_device) && d.userId === u.id);
    if (dev && u.totpEnabled) {
      dev.lastUsedAt = now();
      startSession(res, u);
      log(u.username, 'auth.login', null, { reason: 'trusted_device' });
      return send(res, 200, { step: 'done', user: pub(u) });
    }
    const challengeId = randomBytes(8).toString('hex');
    challenges.set(challengeId, { userId: u.id, setup: !u.totpEnabled, tries: 0 });
    if (!u.totpEnabled) {
      const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      return send(res, 200, { step: 'totp_setup', challengeId, secret, otpauthUri: `otpauth://totp/Arpeglow:${u.username}?secret=${secret}&issuer=Arpeglow&algorithm=SHA1&digits=6&period=30` });
    }
    return send(res, 200, { step: 'totp', challengeId });
  }
  if (p === '/api/admin/auth/totp' && m === 'POST') {
    const ch = challenges.get(body.challengeId);
    if (!ch || ++ch.tries > 5 || !/^\d{6}$/.test(body.code) || body.code === '000000') {
      if (ch && ch.tries >= 5) challenges.delete(body.challengeId);
      log('?' + (users.find((u) => u.id === ch?.userId)?.username ?? ''), 'auth.login', null, { reason: 'bad_totp' }, false, null);
      return fail(res, 401, 'INVALID_CODE');
    }
    challenges.delete(body.challengeId);
    const u = users.find((x) => x.id === ch.userId);
    if (ch.setup) { u.totpEnabled = true; log(u.username, 'auth.totp_setup'); }
    const extra = [];
    if (body.rememberDevice) {
      const t = randomBytes(16).toString('hex');
      const d = { id: nextDeviceId++, userId: u.id, createdAt: now(), lastUsedAt: null, expiresAt: new Date(Date.now() + 90 * 864e5).toISOString(), ip: '127.0.0.1', userAgent: req.headers['user-agent'] ?? null };
      devices.push(d);
      trusted.set(t, d.id);
      extra.push(`yt2_admin_device=${t}; Path=/api/admin/auth; HttpOnly; SameSite=Strict; Max-Age=7776000`);
    }
    startSession(res, u, extra);
    log(u.username, 'auth.login');
    return send(res, 200, { step: 'done', user: pub(u) });
  }

  if (!p.startsWith('/api/admin/')) return fail(res, 404, 'NOT_FOUND');
  if (!me) return fail(res, 401, 'UNAUTHORIZED');

  // ---- 需要 session ----
  if (p === '/api/admin/auth/me') return send(res, 200, { user: pub(me) });
  if (p === '/api/admin/auth/logout' && m === 'POST') {
    sessions.delete(c.yt2_admin_session);
    log(me.username, 'auth.logout');
    return send(res, 204, null, { 'Set-Cookie': 'yt2_admin_session=; Path=/api/admin; Max-Age=0' });
  }
  if (p === '/api/admin/auth/password' && m === 'POST') {
    if (body.currentPassword !== me.password) return fail(res, 401, 'INVALID_CREDENTIALS', '目前的密碼不正確');
    if (String(body.newPassword ?? '').length < 12) return fail(res, 400, 'WEAK_PASSWORD', '新密碼至少 12 字');
    me.password = body.newPassword;
    devices = devices.filter((d) => d.userId !== me.id);
    log(me.username, 'auth.password_change', `user:${me.username}`);
    return send(res, 204);
  }
  if (p === '/api/admin/auth/devices' && m === 'GET') {
    return send(res, 200, { items: devices.filter((d) => d.userId === me.id).map(({ userId, ...d }) => d), currentId: trusted.get(c.yt2_admin_device) ?? null });
  }
  let mm;
  if ((mm = p.match(/^\/api\/admin\/auth\/devices\/(\w+)$/)) && m === 'DELETE') {
    devices = devices.filter((d) => d.userId !== me.id || (mm[1] !== 'all' && String(d.id) !== mm[1]));
    log(me.username, 'auth.device_revoke', `device:${mm[1]}`);
    return send(res, 204);
  }

  if (p === '/api/admin/users' && m === 'GET') return send(res, 200, { items: users.map(pub) });
  if (p === '/api/admin/users' && m === 'POST') {
    const name = String(body.username ?? '').toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(name)) return fail(res, 400, 'INVALID_USERNAME', '帳號格式不正確');
    if (users.some((u) => u.username === name)) return fail(res, 409, 'USERNAME_TAKEN', '帳號已存在');
    const pw = randomBytes(18).toString('base64url');
    const u = { id: nextUserId++, username: name, password: pw, totpEnabled: false, disabled: false, lastLoginAt: null, createdAt: now(), createdBy: me.username, lockedUntil: null };
    users.push(u);
    log(me.username, 'admin.create', `user:${name}`);
    return send(res, 201, { user: pub(u), initialPassword: pw });
  }
  if ((mm = p.match(/^\/api\/admin\/users\/(\d+)\/([\w-]+)$/)) && m === 'POST') {
    const u = users.find((x) => x.id === Number(mm[1]));
    if (!u) return fail(res, 404, 'NOT_FOUND');
    const a = mm[2];
    if (a === 'disable') { if (u.id === me.id) return fail(res, 400, 'CANNOT_DISABLE_SELF', '不能停用自己'); u.disabled = true; }
    else if (a === 'enable') u.disabled = false;
    else if (a === 'reset-totp') u.totpEnabled = false;
    else if (a === 'unlock') u.lockedUntil = null;
    else if (a === 'reset-password') {
      u.password = randomBytes(18).toString('base64url');
      log(me.username, 'admin.reset_password', `user:${u.username}`);
      return send(res, 200, { initialPassword: u.password });
    } else return fail(res, 404, 'NOT_FOUND');
    log(me.username, `admin.${a.replace('-', '_')}`, `user:${u.username}`);
    return send(res, 204);
  }

  if (p === '/api/admin/audit') {
    const limit = Math.min(200, Number(url.searchParams.get('limit')) || 50);
    const before = Number(url.searchParams.get('before')) || Infinity;
    const actor = url.searchParams.get('actor');
    const action = url.searchParams.get('action');
    const rows = audit.filter((a) => a.id < before && (!actor || a.actor === actor) && (!action || a.action === action)).sort((a, b) => b.id - a.id);
    const items = rows.slice(0, limit);
    return send(res, 200, { items, nextBefore: rows.length > limit ? items[items.length - 1].id : null });
  }

  if (p === '/api/admin/settings' && m === 'GET') {
    return send(res, 200, { items: settingDefs.map(settingItem), secrets: { youtubeApiKey: true, adminToken: false, database: !NO_DB } });
  }
  if ((mm = p.match(/^\/api\/admin\/settings\/(\w+)$/))) {
    const def = settingDefs.find((d) => d[0] === mm[1]);
    if (!def) return fail(res, 404, 'NOT_FOUND');
    if (m === 'PUT') {
      if (def[3] === 'int' && (!Number.isInteger(body.value) || body.value < def[6] || body.value > def[7])) return fail(res, 400, 'INVALID_VALUE', `必須是 ${def[6]}–${def[7]} 的整數`);
      if (def[3] !== 'int' && typeof body.value !== 'string') return fail(res, 400, 'INVALID_VALUE');
      dbSettings.set(def[0], { value: body.value, updatedAt: now(), updatedBy: me.username });
      log(me.username, 'setting.update', `setting:${def[0]}`, { after: body.value });
      return send(res, 200, settingItem(def));
    }
    if (m === 'DELETE') {
      dbSettings.delete(def[0]);
      log(me.username, 'setting.reset', `setting:${def[0]}`);
      return send(res, 200, settingItem(def));
    }
  }

  // ---- 既有路由（形狀照 server/src/index.ts）----
  if (p === '/api/admin/stats') {
    if (NO_DB) return fail(res, 503, 'DATABASE_UNAVAILABLE', '資料庫未設定或無法連線');
    return send(res, 200, {
      timezone: url.searchParams.get('tz') ?? 'UTC', days: Number(url.searchParams.get('days')) || 30,
      instrument: url.searchParams.get('instrument') || null,
      totals: { generated_at: now(), visitors_all_time: 1234, visitors_today: 56, searches_today: 78, youtube_search_calls_quota_day: 12 },
      // 最近 N 天的假資料（新 → 舊，故意跳過幾天，模擬沒有事件的日子）
      daily: mockDaily(Number(url.searchParams.get('days')) || 30, url.searchParams.get('tz') ?? 'UTC'),
      topQueries: ['canon in d', 'river flows in you', '夜曲', 'kiss the rain', 'interstellar', '青花瓷', 'merry christmas mr lawrence', 'summer'].map((query, i) => ({ query, instrument: i === 0 ? null : ['piano', 'guitar', 'ukulele'][i % 3], count: 40 - i * 4, visitors: 30 - i * 3, last_searched_at: ago(5 + i * 37) })),
      zeroResultQueries: [{ query: 'asdfgh', instrument: 'guitar', count: 4 }, { query: 'cannon in dd', instrument: 'piano', count: 2 }, { query: 'qwerty piano', instrument: null, count: 1 }],
      topVideos: [{ video_id: 'M7lc1UVf-VE', title: 'Some video', selects: 9 }, { video_id: 'zzzzzzzzzzz', title: null, selects: 2 }],
    });
  }
  if (p === '/api/admin/featured' && m === 'GET') return send(res, 200, { items: featured });
  if (p === '/api/admin/featured' && m === 'POST') {
    const id = String(body.video ?? '').match(/([\w-]{11})$/)?.[1];
    if (!id) return fail(res, 400, 'INVALID_VIDEO', 'video 需為 YouTube 網址或 11 碼影片 ID');
    if (!Number.isInteger(body.sortOrder)) return fail(res, 400, 'MOCK_SORT_NOT_INT', 'sortOrder 不是整數（mock 檢查）');
    featured = featured.filter((f) => f.id !== id);
    featured.push({ ...featured[0] ?? {}, id, title: id, note: body.note || null, sortOrder: body.sortOrder, featuredAt: now(), updatedAt: now(), thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, channelTitle: '?', hasMidiLink: false });
    featured.sort((a, b) => a.sortOrder - b.sortOrder);
    log(me.username, 'featured.add', `featured:${id}`);
    return send(res, 201, { ok: true, videoId: id });
  }
  if ((mm = p.match(/^\/api\/admin\/featured\/([\w-]+)$/)) && m === 'DELETE') {
    featured = featured.filter((f) => f.id !== mm[1]);
    log(me.username, 'featured.remove', `featured:${mm[1]}`);
    return send(res, 204);
  }
  if (p === '/api/admin/reports') {
    const st = url.searchParams.get('status') ?? 'open';
    return send(res, 200, { items: reports.filter((r) => st === 'all' || r.status === st) });
  }
  if ((mm = p.match(/^\/api\/admin\/reports\/(\d+)\/resolve$/)) && m === 'POST') {
    const r = reports.find((x) => x.id === mm[1]);
    if (!r) return fail(res, 404, 'NOT_FOUND');
    let blocked = null;
    if (body.action === 'block') {
      blocked = { id: String(nextBlockId++), kind: body.kind ?? (r.url ? 'url' : 'video'), value: body.value ?? r.url ?? r.video_id, reason: body.note ?? `report #${r.id}`, report_id: r.id, created_at: now() };
      blocklist.unshift(blocked);
    }
    r.status = body.action === 'block' ? 'blocked' : 'dismissed';
    r.resolution_note = body.note ?? null;
    r.resolved_at = now();
    log(me.username, 'report.resolve', `report:${r.id}`, body);
    return send(res, 200, { status: r.status, closedReports: [Number(r.id)], blocked });
  }
  if (p === '/api/admin/blocklist' && m === 'GET') return send(res, 200, { items: blocklist });
  if (p === '/api/admin/blocklist' && m === 'POST') {
    if (!['video', 'channel', 'url', 'host'].includes(body.kind)) return fail(res, 400, 'INVALID_KIND');
    if (!body.value) return fail(res, 400, 'INVALID_VALUE', `無法解析 ${body.kind} 的值`);
    const row = { id: String(nextBlockId++), kind: body.kind, value: body.value, reason: body.reason ?? null, report_id: null, created_at: now() };
    blocklist.unshift(row);
    log(me.username, 'blocklist.add', `blocklist:${row.id}`);
    return send(res, 201, row);
  }
  if ((mm = p.match(/^\/api\/admin\/blocklist\/(\d+)$/)) && m === 'DELETE') {
    blocklist = blocklist.filter((b) => b.id !== mm[1]);
    log(me.username, 'blocklist.remove', `blocklist:${mm[1]}`);
    return send(res, 204);
  }
  if (p === '/api/admin/cache' && m === 'GET') {
    return send(res, 200, {
      cache: NO_DB ? null : { entries: 120, live_entries: 80, hits: 4567, table_size: '1024 kB' },
      quota: { day: '2026-12-04', used: 85, budget: 90, exhausted: false, resetsInSec: 7300 },
    });
  }
  if (p === '/api/admin/cache' && m === 'DELETE') {
    log(me.username, 'cache.purge', url.searchParams.get('q') ? `cache:${url.searchParams.get('q')}` : 'cache:*');
    return send(res, 200, { memory: 3, database: NO_DB ? null : 7 });
  }
  return fail(res, 404, 'NOT_FOUND');
}).listen(PORT, '127.0.0.1', () => console.log(`mock admin API on http://127.0.0.1:${PORT}`));
