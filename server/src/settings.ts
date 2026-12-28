import type { Db } from './db.js';
import { writeAudit } from './audit.js';
import type { ErrorExtra } from './errors.js';
import { DEFAULT_SEARCH_TEMPLATES, parseSearchTemplates, TemplateError } from './searchTemplates.js';

/**
 * 線上設定（settings 表）：env 是預設值，資料庫的值優先。
 * live = false 的設定只在啟動時讀一次（改了要重啟才生效）。
 * YOUTUBE_API_KEY、資料庫密碼、ADMIN_TOKEN 不在這裡，介面看不到也改不了。
 */

export type SettingType = 'string' | 'int' | 'date' | 'email' | 'json';
/** json 型別的值是驗證過的物件（例如 searchTemplates） */
export type SettingValue = string | number | null | Record<string, unknown>;

type Def = {
  key: string;
  /** 對應的環境變數；json 型別沒有（只能在後台改） */
  env?: string;
  label: string;
  description: string;
  type: SettingType;
  live: boolean;
  def: SettingValue;
  min?: number;
  max?: number;
  maxLen?: number;
  /** json 型別：驗證並正規化（不合法丟 TemplateError 之類的錯誤，訊息會原樣給管理者看） */
  parse?: (v: unknown) => Record<string, unknown>;
};

export const SETTING_DEFS: Def[] = [
  { key: 'siteName', env: 'SITE_NAME', label: '網站名稱', description: '顯示在頁面標題、法律頁面與 TOTP 驗證器裡的名稱', type: 'string', live: true, def: 'Arpeglow', maxLen: 40 },
  { key: 'operatorName', env: 'OPERATOR_NAME', label: '營運者名稱', description: '法律頁面上的營運者（個人或公司）', type: 'string', live: true, def: null, maxLen: 100 },
  { key: 'contactEmail', env: 'CONTACT_EMAIL', label: '聯絡信箱', description: '聯絡與下架通知信箱（公開顯示在法律頁面）', type: 'email', live: true, def: null },
  { key: 'governingLaw', env: 'GOVERNING_LAW', label: '準據法', description: '例如：中華民國法律', type: 'string', live: true, def: null, maxLen: 100 },
  { key: 'legalEffectiveDate', env: 'LEGAL_EFFECTIVE_DATE', label: '條款生效日期', description: 'YYYY-MM-DD', type: 'date', live: true, def: null },
  { key: 'consentVersion', env: 'CONSENT_VERSION', label: '同意版本', description: '條款或隱私權政策有重大修改時遞增；改了之後所有訪客都要重新同意', type: 'string', live: true, def: '1', maxLen: 20 },
  { key: 'takedownResponseDays', env: 'TAKEDOWN_RESPONSE_DAYS', label: '下架審核天數', description: '下架通知的審核時間承諾（工作天）', type: 'int', live: true, def: 3, min: 1, max: 30 },
  { key: 'dailyYoutubeSearchBudget', env: 'DAILY_YOUTUBE_SEARCH_BUDGET', label: '每日 YouTube 搜尋上限', description: '全站每天（太平洋時間）最多打幾次 YouTube 搜尋；0 = 不限制', type: 'int', live: true, def: 90, min: 0, max: 1000 },
  { key: 'cacheTtlMinutes', env: 'CACHE_TTL_MINUTES', label: '搜尋快取時間（分鐘）', description: 'PostgreSQL 搜尋快取保存時間', type: 'int', live: false, def: 1440, min: 5, max: 10080 },
  { key: 'eventsRetentionDays', env: 'EVENTS_RETENTION_DAYS', label: '使用紀錄保存天數', description: '超過天數的使用紀錄自動刪除', type: 'int', live: false, def: 400, min: 30, max: 3650 },
  { key: 'rateLimitSearchPerMin', env: 'RATE_LIMIT_SEARCH_PER_MIN', label: '每 IP 每分鐘搜尋數', description: '含快取命中；0 = 不限制', type: 'int', live: false, def: 20, min: 0, max: 600 },
  { key: 'rateLimitYoutubePerHour', env: 'RATE_LIMIT_YOUTUBE_PER_HOUR', label: '每 IP 每小時新搜尋數', description: '真的打到 YouTube 的搜尋；0 = 不限制', type: 'int', live: false, def: 10, min: 0, max: 1000 },
  { key: 'rateLimitYoutubePerDay', env: 'RATE_LIMIT_YOUTUBE_PER_DAY', label: '每 IP 每天新搜尋數', description: '真的打到 YouTube 的搜尋；0 = 不限制', type: 'int', live: false, def: 30, min: 0, max: 10000 },
  {
    key: 'searchTemplates',
    label: '搜尋查詢範本',
    description: '各樂器搜尋時補在歌名後面的字（鋼琴補 midi、吉他與烏克麗麗補樂器與「和弦」），以及比對歌名時忽略的字',
    type: 'json',
    live: true,
    def: DEFAULT_SEARCH_TEMPLATES as unknown as Record<string, unknown>,
    parse: (v) => parseSearchTemplates(v) as unknown as Record<string, unknown>,
  },
];

const DEFS = new Map(SETTING_DEFS.map((d) => [d.key, d]));

export type SettingItem = {
  key: string;
  label: string;
  description: string;
  type: SettingType;
  value: SettingValue;
  default: SettingValue;
  source: 'db' | 'env' | 'default';
  live: boolean;
  min?: number;
  max?: number;
  updatedAt: string | null;
  updatedBy: string | null;
};

export class SettingError extends Error {
  constructor(
    public code: 'UNKNOWN_SETTING' | 'INVALID_VALUE',
    message: string,
    /** 給後台翻譯用：INVALID_VALUE 是哪一種不正確（SETTING_* / TEMPLATE_*） */
    readonly extra: ErrorExtra = {},
  ) {
    super(message);
  }
}

function envValue(d: Def): SettingValue | undefined {
  if (!d.env || d.type === 'json') return undefined;
  const raw = process.env[d.env];
  if (raw === undefined || raw === '') return undefined;
  if (d.type === 'int') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  }
  return raw;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(d: Def, v: unknown): SettingValue {
  const bad = (msg: string, extra: ErrorExtra) => new SettingError('INVALID_VALUE', msg, extra);
  if (d.type === 'json') {
    try {
      return d.parse!(v);
    } catch (err) {
      if (err instanceof TemplateError) throw bad(err.message, err.extra);
      throw err;
    }
  }
  if (d.type === 'int') {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : NaN;
    if (!Number.isInteger(n)) throw bad('必須是整數', { detail: 'SETTING_NOT_INTEGER' });
    if ((d.min !== undefined && n < d.min) || (d.max !== undefined && n > d.max)) {
      throw bad(`必須介於 ${d.min} 到 ${d.max}`, { detail: 'SETTING_OUT_OF_RANGE', params: { min: d.min!, max: d.max! } });
    }
    return n;
  }
  if (typeof v !== 'string' || !v.trim()) throw bad('不能是空白；要清除請用「恢復預設」', { detail: 'SETTING_BLANK' });
  const s = v.trim();
  if (d.type === 'date') {
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
    if (!ok) throw bad('日期格式必須是 YYYY-MM-DD', { detail: 'SETTING_BAD_DATE' });
    return s;
  }
  if (d.type === 'email') {
    if (s.length > 254 || !EMAIL_RE.test(s)) throw bad('Email 格式不正確', { detail: 'SETTING_BAD_EMAIL' });
    return s;
  }
  if (d.maxLen && s.length > d.maxLen) throw bad(`最多 ${d.maxLen} 字`, { detail: 'SETTING_TOO_LONG', params: { max: d.maxLen } });
  return s;
}

type Stored = { value: SettingValue; updatedAt: Date; updatedBy: string | null };

export class Settings {
  private stored = new Map<string, Stored>();
  private listeners: Array<(key: string, value: SettingValue) => void> = [];
  loaded = false;

  constructor(private db: Db) {}

  /** 從資料庫讀回設定；資料庫不可用時回 false（沿用 env / 預設值） */
  async load(): Promise<boolean> {
    const rows = await this.db.read(async (p) => (await p.query(`SELECT key, value, updated_at, updated_by FROM settings`)).rows);
    if (!rows) return false;
    this.stored.clear();
    for (const r of rows) {
      const d = DEFS.get(r.key);
      if (!d) continue;
      try {
        this.stored.set(r.key, { value: validate(d, r.value), updatedAt: r.updated_at, updatedBy: r.updated_by });
      } catch {
        // 資料庫裡的值不合法（例如舊版範圍不同）就忽略，沿用 env / 預設
      }
    }
    this.loaded = true;
    for (const d of SETTING_DEFS) if (d.live) this.emit(d.key);
    return true;
  }

  onChange(fn: (key: string, value: SettingValue) => void) {
    this.listeners.push(fn);
  }

  private emit(key: string) {
    for (const fn of this.listeners) fn(key, this.get(key));
  }

  private def(key: string): Def {
    const d = DEFS.get(key);
    if (!d) throw new SettingError('UNKNOWN_SETTING', '沒有這個設定');
    return d;
  }

  /** 目前設定的值（資料庫 > env > 程式預設） */
  get(key: string): SettingValue {
    const d = this.def(key);
    const s = this.stored.get(key);
    if (s) return s.value;
    const e = envValue(d);
    return e !== undefined ? e : d.def;
  }

  getInt(key: string): number {
    return Number(this.get(key));
  }

  item(key: string): SettingItem {
    const d = this.def(key);
    const s = this.stored.get(key);
    const e = envValue(d);
    return {
      key: d.key,
      label: d.label,
      description: d.description,
      type: d.type,
      value: this.get(key),
      default: e !== undefined ? e : d.def,
      source: s ? 'db' : e !== undefined ? 'env' : 'default',
      live: d.live,
      ...(d.min !== undefined ? { min: d.min } : {}),
      ...(d.max !== undefined ? { max: d.max } : {}),
      updatedAt: s ? s.updatedAt.toISOString() : null,
      updatedBy: s ? s.updatedBy : null,
    };
  }

  list(): SettingItem[] {
    return SETTING_DEFS.map((d) => this.item(d.key));
  }

  /** 寫入資料庫並在同一個 transaction 寫稽核紀錄 */
  async set(key: string, raw: unknown, actor: string, ip: string | null): Promise<SettingItem> {
    const d = this.def(key);
    const value = validate(d, raw);
    const before = this.get(key);
    const row = await this.db.tx(async (c) => {
      const r = await c.query(
        `INSERT INTO settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by
         RETURNING updated_at`,
        [key, JSON.stringify(value), actor],
      );
      await writeAudit(c, { actor, action: 'setting.update', target: `setting:${key}`, detail: { before, after: value }, ip });
      return r.rows[0];
    });
    this.stored.set(key, { value, updatedAt: row.updated_at, updatedBy: actor });
    this.emit(key);
    return this.item(key);
  }

  /** 刪除資料庫的值，恢復 env / 程式預設 */
  async reset(key: string, actor: string, ip: string | null): Promise<SettingItem> {
    const d = this.def(key);
    const before = this.get(key);
    const e = envValue(d);
    const after = e !== undefined ? e : d.def;
    await this.db.tx(async (c) => {
      await c.query(`DELETE FROM settings WHERE key = $1`, [key]);
      await writeAudit(c, { actor, action: 'setting.reset', target: `setting:${key}`, detail: { before, after }, ip });
    });
    this.stored.delete(key);
    this.emit(key);
    return this.item(key);
  }
}
