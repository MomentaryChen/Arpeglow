/**
 * AI 校正：用使用者自己的 API key，從瀏覽器直接呼叫 AI 服務。
 * key 只送到使用者選的那一家，不經過本站伺服器，也不寫進 log 或錯誤訊息。
 */

export type ProviderId = 'anthropic' | 'openrouter';

export interface Provider {
  id: ProviderId;
  label: string;
  /** 預設模型：試跑評估用的那一個（web/scripts/note-eval/README.md） */
  defaultModel: string;
  /** 模型欄位的建議 */
  models: readonly string[];
  keyHint: string;
  /** 在哪裡建立 key */
  keyUrl: string;
}

export const PROVIDERS: readonly Provider[] = [
  {
    id: 'anthropic',
    label: 'Claude',
    defaultModel: 'claude-opus-5-6',
    models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2'],
    keyHint: 'sk-ant-…',
    keyUrl: 'https://platform.claude.com/settings/keys',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'anthropic/claude-opus-5.6',
    models: ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6', 'openai/gpt-6.2-sol', 'google/gemini-4-carbon'],
    keyHint: 'sk-or-…',
    keyUrl: 'https://openrouter.ai/settings/keys',
  },
];

export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id)!;

export type AiErrorKind = 'key' | 'model' | 'quota' | 'busy' | 'network' | 'cut' | 'refused' | 'empty' | 'other';

export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    /** 服務回的 HTTP 狀態碼；連不上時沒有 */
    readonly status?: number,
  ) {
    super(`AI request failed: ${kind}${status ? ` (${status})` : ''}`);
    this.name = 'AiError';
  }
}

export const AI_ERROR_TEXT: Record<AiErrorKind, string> = {
  key: 'API key 不能用，請確認有貼完整、沒有停用',
  model: '找不到這個模型，或這把 key 不能用它。請確認模型名稱',
  quota: '這把 key 的額度用完了，或還沒設定付款方式',
  busy: 'AI 服務忙線或超過使用頻率，請過一下再試',
  network: '連不上 AI 服務。請檢查網路；公司網路或組織設定也可能擋住瀏覽器直接呼叫，可以改用「複製 prompt」',
  cut: 'AI 的回覆太長被截斷，請再試一次或換一個模型',
  refused: 'AI 拒絕回答這一段，請再試一次或換一個模型',
  empty: 'AI 沒有回任何內容，請再試一次',
  other: 'AI 服務回報錯誤，請稍後再試',
};

/** 思考與回答合計的上限：回答只有修改清單，很短，其餘留給思考 */
const MAX_TOKENS = 32_000;

const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** 回覆格式；內容（編號在不在、是不是這首）還是由 noteCorrection.ts 檢查 */
const REPLY_SCHEMA = object({
  version: { type: 'integer' },
  song: { type: 'string' },
  part: { type: 'integer' },
  edits: {
    type: 'array',
    items: {
      anyOf: [
        object({ op: { type: 'string', enum: ['delete'] }, id: { type: 'integer' }, reason: { type: 'string' } }),
        object({ op: { type: 'string', enum: ['add'] }, candidate: { type: 'string' }, reason: { type: 'string' } }),
      ],
    },
  },
});

interface AskOptions {
  provider: ProviderId;
  key: string;
  model: string;
  prompt: string;
  /** 回覆的 JSON schema；沒給就是音符校正的 REPLY_SCHEMA */
  schema?: Record<string, unknown>;
  signal?: AbortSignal;
  /** 測試用 */
  fetch?: typeof fetch;
}

function request({ provider, key, model, prompt, schema = REPLY_SCHEMA }: AskOptions): { url: string; headers: Record<string, string>; body: unknown } {
  const messages = [{ role: 'user', content: prompt }];
  if (provider === 'anthropic') {
    return {
      url: 'https://api.anthropic.com/v1/messages',
      headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: { model, max_tokens: MAX_TOKENS, messages, output_config: { format: { type: 'json_schema', schema } } },
    };
  }
  // OpenRouter 上不是每個模型都支援結構化輸出：不要求，靠回覆的檢查把關
  return {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    headers: { authorization: `Bearer ${key}` },
    body: { model, max_tokens: MAX_TOKENS, messages },
  };
}

function kindOfStatus(status: number): AiErrorKind {
  if (status === 401 || status === 403) return 'key';
  if (status === 402) return 'quota';
  if (status === 404) return 'model';
  if (status === 429 || status >= 500) return 'busy';
  return 'other';
}

interface ReplyBody {
  // Claude
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  // OpenRouter；上游出錯時會是 200 加 error
  choices?: { finish_reason?: string; message?: { content?: string | null } }[];
  error?: { code?: unknown };
}

/** 送一段 prompt，回傳 AI 的文字。失敗丟 AiError；取消丟 AbortError */
export async function askAi(opts: AskOptions): Promise<string> {
  const { url, headers, body } = request(opts);
  let res: Response;
  let data: ReplyBody;
  try {
    res = await (opts.fetch ?? fetch)(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: opts.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw new AiError(kindOfStatus(res.status), res.status);
    data = (await res.json()) as ReplyBody;
  } catch (e) {
    if (e instanceof AiError || (e as Error).name === 'AbortError') throw e;
    throw new AiError('network');
  }
  if (data.error) throw new AiError(typeof data.error.code === 'number' ? kindOfStatus(data.error.code) : 'other');
  const choice = data.choices?.[0];
  const stop = data.stop_reason ?? choice?.finish_reason;
  if (stop === 'max_tokens' || stop === 'length') throw new AiError('cut');
  if (stop === 'refusal' || stop === 'content_filter') throw new AiError('refused');
  const text = data.content ? data.content.map((b) => (b.type === 'text' ? (b.text ?? '') : '')).join('') : (choice?.message?.content ?? '');
  if (!text.trim()) throw new AiError('empty');
  return text;
}

/* ---------- 設定與 key 的保存 ---------- */

/** 選的服務與各家的模型，不含 key */
const SETTINGS_KEY = 'yt2midi.aiCorrection';
/** 只有勾「記住」才存 */
const KEY_PREFIX = 'yt2midi.aiKey.';
/** 沒勾「記住」的 key 只在記憶體：換頁還在，重新整理或關掉分頁就沒了 */
const memoryKeys = new Map<ProviderId, string>();

export interface AiSettings {
  provider: ProviderId;
  models: Partial<Record<ProviderId, string>>;
}

export function loadAiSettings(): AiSettings {
  try {
    const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<AiSettings> | null;
    const models: AiSettings['models'] = {};
    for (const p of PROVIDERS) {
      const m = v?.models?.[p.id];
      if (typeof m === 'string' && m) models[p.id] = m;
    }
    return { provider: PROVIDERS.some((p) => p.id === v?.provider) ? v!.provider! : 'anthropic', models };
  } catch {
    return { provider: 'anthropic', models: {} };
  }
}

export function saveAiSettings(s: AiSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

export function loadAiKey(id: ProviderId): { key: string; remembered: boolean } {
  try {
    const saved = localStorage.getItem(KEY_PREFIX + id);
    if (saved) return { key: saved, remembered: true };
  } catch {}
  return { key: memoryKeys.get(id) ?? '', remembered: false };
}

/** remember = false 會一併清掉以前存的 */
export function saveAiKey(id: ProviderId, key: string, remember: boolean) {
  if (key) memoryKeys.set(id, key);
  else memoryKeys.delete(id);
  try {
    if (key && remember) localStorage.setItem(KEY_PREFIX + id, key);
    else localStorage.removeItem(KEY_PREFIX + id);
  } catch {}
}
