import type {
  AdminAccountView,
  AdminUser,
  AuditPage,
  BlockEntry,
  BlockKind,
  CacheResponse,
  FeaturedVideo,
  Id,
  LoginResponse,
  MeResponse,
  PurgeResult,
  Report,
  ResolveResult,
  SettingItem,
  SearchTemplates,
  TemplateInstrument,
  TemplatePreview,
  SettingsResponse,
  Stats,
  StatsInstrument,
  TakedownCollection,
  TrustedDevice,
} from './types';

export class AdminApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterSec?: number,
  ) {
    super(message);
  }
}

/** session 失效（401）時呼叫，由 AdminApp 設定：回到登入畫面 */
let onSessionLost: (() => void) | null = null;
export function setSessionLostHandler(fn: (() => void) | null) {
  onSessionLost = fn;
}
export function notifySessionLost() {
  onSessionLost?.();
}

const ERROR_TEXT: Record<string, string> = {
  INVALID_CREDENTIALS: '帳號或密碼錯誤',
  INVALID_CODE: '驗證碼錯誤或已過期',
  INVALID_SETUP_KEY: '初始化金鑰錯誤',
  SETUP_DISABLED: '伺服器沒有設定 ADMIN_TOKEN，無法初始化',
  SETUP_COMPLETED: '已經有管理者了，請直接登入',
  UNAUTHORIZED: '尚未登入或登入已過期',
  DATABASE_UNAVAILABLE: '資料庫未設定或無法連線',
  DATABASE_DISABLED: '資料庫未設定或無法連線',
  RATE_LIMITED: '嘗試次數過多，請稍後再試',
  NOT_FOUND: '找不到資料',
  INVALID_CURRENT_PASSWORD: '目前的密碼不正確',
  WEAK_PASSWORD: '密碼太短（至少 12 字）',
  INVALID_USERNAME: '帳號格式不正確（3–32 字，只能用 a-z、0-9、_ . -）',
  USERNAME_TAKEN: '這個帳號名稱已經有人使用',
  CANNOT_DISABLE_SELF: '不能停用自己的帳號',
  LAST_ACTIVE_ADMIN: '不能停用最後一個啟用中的管理者',
  UNKNOWN_SETTING: '沒有這個設定項目',
  INVALID_VALUE: '設定值不正確',
  BAD_ORIGIN: '請求來源不正確，請重新整理頁面',
  UNSUPPORTED_MEDIA_TYPE: '請求格式不正確',
  INVALID_ACCOUNT_ID: '帳號代號格式不正確（應為 UUID）',
  ACCOUNT_NOT_FOUND: '找不到這個帳號',
  ACCOUNT_CLOSED: '這個帳號已經停用',
  ITEM_NOT_FOUND: '有項目不在這個帳號的雲端上',
  REASON_REQUIRED: '請填寫原因',
};

interface Opts {
  /** 401 不要自動跳回登入（登入、TOTP、改密碼這類「401 = 輸入錯誤」的請求） */
  noRedirect?: boolean;
}

async function request<T>(method: string, path: string, body?: unknown, opts: Opts = {}): Promise<T> {
  const init: RequestInit = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  // 沒有 body 的 POST 也送 {}：統一帶 JSON Content-Type（Fastify 不接受 JSON Content-Type 配空 body）
  if (body === undefined && method === 'POST') body = {};
  if (body !== undefined) {
    init.headers = { ...init.headers, 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new AdminApiError(0, 'NETWORK', '無法連線到伺服器');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;

  const code: string = data?.error ?? `HTTP_${res.status}`;
  const retry = Number(data?.retryAfterSec ?? res.headers.get('Retry-After')) || undefined;
  let message: string = data?.message ?? ERROR_TEXT[code] ?? `請求失敗（${res.status}）`;
  if (res.status === 429 && retry) message += `（約 ${Math.ceil(retry / 60)} 分鐘後再試）`;
  const err = new AdminApiError(res.status, code, message, retry);
  if (!opts.noRedirect && res.status === 401) {
    onSessionLost?.();
  }
  throw err;
}

const enc = encodeURIComponent;

export const adminApi = {
  // ---- 第一個管理者（網頁初始化）----
  setupStatus: () =>
    request<{ needed: boolean; enabled: boolean }>('GET', '/api/admin/setup', undefined, { noRedirect: true }),
  setup: (setupKey: string, username: string, password: string) =>
    request<Extract<LoginResponse, { step: 'totp_setup' }>>(
      'POST',
      '/api/admin/setup',
      { setupKey, username, password },
      { noRedirect: true },
    ),

  // ---- 驗證 ----
  me: () => request<MeResponse>('GET', '/api/admin/auth/me', undefined, { noRedirect: true }),
  login: (username: string, password: string) =>
    request<LoginResponse>('POST', '/api/admin/auth/login', { username, password }, { noRedirect: true }),
  totp: (challengeId: string, code: string, rememberDevice: boolean) =>
    request<{ step: 'done'; user: AdminUser }>(
      'POST',
      '/api/admin/auth/totp',
      { challengeId, code, rememberDevice },
      { noRedirect: true },
    ),
  logout: () => request<void>('POST', '/api/admin/auth/logout', undefined, { noRedirect: true }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>('POST', '/api/admin/auth/password', { currentPassword, newPassword }, { noRedirect: true }),
  devices: () => request<{ items: TrustedDevice[]; currentId: number | null }>('GET', '/api/admin/auth/devices'),
  revokeDevice: (id: number | 'all') => request<void>('DELETE', `/api/admin/auth/devices/${id}`),

  // ---- 管理者 ----
  users: () => request<{ items: AdminUser[] }>('GET', '/api/admin/users'),
  createUser: (username: string) =>
    request<{ user: AdminUser; initialPassword: string }>('POST', '/api/admin/users', { username }),
  userAction: (id: number, action: 'disable' | 'enable' | 'reset-totp' | 'unlock') =>
    request<void>('POST', `/api/admin/users/${id}/${action}`),
  resetUserPassword: (id: number) =>
    request<{ initialPassword: string }>('POST', `/api/admin/users/${id}/reset-password`),

  // ---- 稽核 ----
  audit: (q: { limit?: number; before?: number | null; actor?: string; action?: string; target?: string }) => {
    const p = new URLSearchParams();
    p.set('limit', String(q.limit ?? 50));
    if (q.before) p.set('before', String(q.before));
    if (q.actor) p.set('actor', q.actor);
    if (q.action) p.set('action', q.action);
    if (q.target) p.set('target', q.target);
    return request<AuditPage>('GET', `/api/admin/audit?${p}`);
  },

  // ---- 設定 ----
  settings: () => request<SettingsResponse>('GET', '/api/admin/settings'),
  updateSetting: (key: string, value: string | number | SearchTemplates) =>
    request<SettingItem>('PUT', `/api/admin/settings/${enc(key)}`, { value }),
  /** 搜尋查詢範本試算：不打 YouTube；templates 不給 = 用目前生效的範本 */
  previewSearchTemplate: (instrument: TemplateInstrument, input: string, templates?: SearchTemplates) =>
    request<TemplatePreview>('POST', '/api/admin/search-templates/preview', { instrument, input, templates }),
  resetSetting: (key: string) => request<SettingItem>('DELETE', `/api/admin/settings/${enc(key)}`),

  // ---- 使用者帳號：下架通知與停用（docs/account-sync-design.md §10.1）----
  account: (id: string) => request<AdminAccountView>('GET', `/api/admin/accounts/${enc(id)}`),
  takedown: (id: string, items: Array<{ collection: TakedownCollection; id: string }>, reason: string) =>
    request<{ noticeId: number; removed: number }>('POST', `/api/admin/accounts/${enc(id)}/takedown`, { items, reason }),
  liftTakedown: (id: string, collection: string, itemId: string, reason: string) =>
    request<void>('POST', `/api/admin/accounts/${enc(id)}/lift`, { collection, id: itemId, reason }),
  closeAccount: (id: string, reason: string) =>
    request<{ closedAt: string; removedItems: number }>('POST', `/api/admin/accounts/${enc(id)}/close`, { reason, confirm: 'CLOSE' }),

  // ---- 既有 ----
  /** instrument：關鍵字清單只看這個樂器（null = 全部） */
  stats: (days: number, tz: string, instrument: StatsInstrument | null = null) =>
    request<Stats>('GET', `/api/admin/stats?days=${days}&tz=${enc(tz)}${instrument ? `&instrument=${enc(instrument)}` : ''}`),
  reports: (status: 'open' | 'blocked' | 'dismissed' | 'all') =>
    request<{ items: Report[] }>('GET', `/api/admin/reports?status=${status}`),
  resolveReport: (id: Id, action: 'block' | 'dismiss', note?: string, block?: { kind: BlockKind; value: string }) =>
    request<ResolveResult>('POST', `/api/admin/reports/${id}/resolve`, {
      action,
      ...(note ? { note } : {}),
      ...(block ?? {}),
    }),
  blocklist: () => request<{ items: BlockEntry[] }>('GET', '/api/admin/blocklist'),
  addBlock: (kind: BlockKind, value: string, reason: string) =>
    request<BlockEntry>('POST', '/api/admin/blocklist', { kind, value, ...(reason ? { reason } : {}) }),
  removeBlock: (id: Id) => request<void>('DELETE', `/api/admin/blocklist/${id}`),
  featured: () => request<{ items: FeaturedVideo[] }>('GET', '/api/admin/featured'),
  addFeatured: (video: string, note: string, sortOrder: number) =>
    request<{ ok: true; videoId: string }>('POST', '/api/admin/featured', { video, note, sortOrder }),
  removeFeatured: (videoId: string) => request<void>('DELETE', `/api/admin/featured/${enc(videoId)}`),
  cache: () => request<CacheResponse>('GET', '/api/admin/cache'),
  purgeCache: (q?: string) =>
    request<PurgeResult>('DELETE', `/api/admin/cache${q ? `?q=${enc(q)}` : ''}`),
};
