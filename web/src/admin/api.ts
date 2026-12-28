import type { Coded } from '../codeText';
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

/** message 是伺服器給的中文說明，可能是空的；要顯示時用 ui.tsx 的 errorText()，照目前的語言說明 */
export class AdminApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterSec?: number,
    /** 伺服器附加的 detail / params：查目錄用（codeText.ts） */
    public extra: Coded = {},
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
    throw new AdminApiError(0, 'NETWORK', '');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;

  const code: string = data?.error ?? `HTTP_${res.status}`;
  const retry = Number(data?.retryAfterSec ?? res.headers.get('Retry-After')) || undefined;
  const err = new AdminApiError(res.status, code, data?.message ?? '', retry, { detail: data?.detail, params: data?.params });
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
