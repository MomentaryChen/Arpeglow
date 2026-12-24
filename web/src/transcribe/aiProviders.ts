/**
 * AI 校正：用使用者自己的 API key，從瀏覽器直接呼叫 AI 服務。
 * key 只送到使用者選的那一家，不經過本站伺服器，也不寫進 log 或錯誤訊息。
 */

import { getMessages } from '@arpeglow/midi-core/i18n';
import { aiProvidersMessages } from './aiProviders.messages';

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'xai' | 'openrouter' | 'bailian' | 'deepseek';

export type Region = 'us' | 'cn';
// eslint-disable-next-line arpeglow/han-text -- 固定值，不是顯示的文字
const PLACE = { us: '美國', cn: '中國大陸' } as const;
const US = { region: 'us', place: PLACE.us } as const;
const CN = { region: 'cn', place: PLACE.cn } as const;

/** 顯示用的 label、detail、company、keyHint、note 讀的時候才查目前的語言：在 render 裡讀，不要存起來 */
export interface Provider {
  id: ProviderId;
  label: string;
  /** 選單裡接在名稱後面的說明 */
  detail?: string;
  /** 營運的公司與所在地；隱私權政策也用這份 */
  company: string;
  region: Region;
  /** 分組、篩選用的固定值（隱私權政策用它列出各地的服務），不隨語言變。顯示用 placeName() */
  place: (typeof PLACE)[Region];
  /** 預設模型。Claude 的是試跑評估用的那一個（web/scripts/note-eval/README.md） */
  defaultModel: string;
  /** 模型欄位的建議 */
  models: readonly string[];
  keyHint: string;
  /** 在哪裡建立 key */
  keyUrl: string;
  /** 選了這家時要先知道的事 */
  note?: string;
  /** 送 prompt 的網址。新的網站也要加進 server/src/csp.ts（csp.test.ts 會檢查） */
  endpoint: string;
  /** OpenAI 相容介面的長度上限欄位；沒有這一項的是 Claude 自己的介面 */
  limitField?: 'max_tokens' | 'max_completion_tokens';
  /** key 錯誤的回覆不讓網頁讀、看起來像斷線的服務：用這個網址再問一次 key 對不對 */
  keyCheckUrl?: string;
}

const text = () => getMessages(aiProvidersMessages);

/** 都要能從網頁直接呼叫（CORS）。智譜的 open.bigmodel.cn 與 api.z.ai 不行，所以 GLM 走百煉或 OpenRouter */
export const PROVIDERS: readonly Provider[] = [
  {
    id: 'anthropic',
    label: 'Claude',
    company: 'Anthropic',
    ...US,
    defaultModel: 'claude-opus-5-6',
    models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-fable-5-2'],
    keyHint: 'sk-ant-…',
    keyUrl: 'https://platform.claude.com/settings/keys',
    endpoint: 'https://api.anthropic.com/v1/messages',
  },
  {
    id: 'openai',
    label: 'ChatGPT',
    detail: 'OpenAI',
    company: 'OpenAI',
    ...US,
    defaultModel: 'gpt-6.2-sol',
    models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6.1-terra'],
    keyHint: 'sk-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    get note() {
      return text().providers.openai.note;
    },
    endpoint: 'https://api.openai.com/v1/chat/completions',
    limitField: 'max_completion_tokens',
    keyCheckUrl: 'https://api.openai.com/v1/models',
  },
  {
    id: 'gemini',
    label: 'Gemini',
    detail: 'Google',
    company: 'Google',
    ...US,
    // Carbon 與 Neon 不在免費額度裡，一般的 key 不一定能用
    defaultModel: 'gemini-helium',
    models: ['gemini-helium', 'gemini-4-carbon', 'gemini-4-neon'],
    get keyHint() {
      return text().providers.gemini.keyHint;
    },
    keyUrl: 'https://aistudio.google.com/apikey',
    get note() {
      return text().providers.gemini.note;
    },
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    limitField: 'max_tokens',
  },
  {
    id: 'xai',
    label: 'Grok',
    detail: 'xAI',
    company: 'xAI',
    ...US,
    defaultModel: 'grok-4.7',
    models: ['grok-4.7', 'grok-4.6', 'grok-4.3'],
    keyHint: 'xai-…',
    keyUrl: 'https://console.x.ai/team/default/api-keys',
    endpoint: 'https://api.grok.com/v1/chat/completions',
    limitField: 'max_completion_tokens',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    get detail() {
      return text().providers.openrouter.detail;
    },
    company: 'OpenRouter',
    ...US,
    defaultModel: 'anthropic/claude-opus-5.6',
    models: ['anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.6', 'openai/gpt-6.2-sol', 'google/gemini-4-carbon', 'z-ai/glm-5.4'],
    keyHint: 'sk-or-…',
    keyUrl: 'https://openrouter.ai/settings/keys',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    limitField: 'max_tokens',
  },
  {
    id: 'bailian',
    get label() {
      return text().providers.bailian.label;
    },
    get detail() {
      return text().providers.bailian.detail;
    },
    get company() {
      return text().providers.bailian.company;
    },
    ...CN,
    defaultModel: 'glm-5.2',
    models: ['glm-5.2', 'glm-5.4', 'glm-5.3', 'qwen4-max'],
    keyHint: 'sk-…',
    keyUrl: 'https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key',
    get note() {
      return text().providers.bailian.note;
    },
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    limitField: 'max_completion_tokens',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    get company() {
      return text().providers.deepseek.company;
    },
    ...CN,
    defaultModel: 'deepseek-v4-pro',
    models: ['deepseek-v4-pro', 'deepseek-flash'],
    keyHint: 'sk-…',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    endpoint: 'https://api.deepseek.com/chat/completions',
    limitField: 'max_tokens',
  },
];

export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id)!;

/** 營運的公司所在地（目前的語言） */
export const placeName = (p: Provider): string => text().places[p.region];

export type AiErrorKind = 'key' | 'model' | 'quota' | 'region' | 'busy' | 'network' | 'cut' | 'refused' | 'empty' | 'other';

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

export const aiErrorText = (kind: AiErrorKind): string => text().errors[kind];

/** 同 aiErrorText，讀的時候才查目前的語言（和弦譜編輯頁用） */
export const AI_ERROR_TEXT = new Proxy({} as Readonly<Record<AiErrorKind, string>>, { get: (_, kind) => aiErrorText(kind as AiErrorKind) });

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
  /** 回覆的 JSON 格式，只有 Claude 會照著限制輸出；預設是音符校正的格式 */
  schema?: Record<string, unknown>;
  signal?: AbortSignal;
  /** 測試用 */
  fetch?: typeof fetch;
}

function request({ provider, key, model, prompt, schema = REPLY_SCHEMA }: AskOptions): { headers: Record<string, string>; body: unknown } {
  const messages = [{ role: 'user', content: prompt }];
  const { limitField } = providerOf(provider);
  if (!limitField) {
    return {
      headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: { model, max_tokens: MAX_TOKENS, messages, output_config: { format: { type: 'json_schema', schema } } },
    };
  }
  // 不是每個服務、每個模型都支援結構化輸出：不要求，靠回覆的檢查把關
  return { headers: { authorization: `Bearer ${key}` }, body: { model, [limitField]: MAX_TOKENS, messages } };
}

function kindOfStatus(status: number): AiErrorKind {
  if (status === 401 || status === 403) return 'key';
  if (status === 402) return 'quota';
  if (status === 404) return 'model';
  if (status === 429 || status >= 500) return 'busy';
  return 'other';
}

/** 同一個狀態碼在各家意思不同（例如 400 可能是 key 錯，也可能是參數錯），先看錯誤代碼與訊息；由上往下比對 */
const ERROR_WORDS: readonly [RegExp, AiErrorKind][] = [
  [/unsupported_country|country, region,? or territory not supported|location is not supported/i, 'region'],
  [/insufficient_quota|credit[_ ]balance|spend(ing)?[_ ]limit|usage_limit_exceeded|used all available credits|arrearage|free_?tier_?(only|verification)/i, 'quota'],
  // 最後兩項：百煉有的模型只能串流，這裡沒有用串流，要換模型
  [/model_?not_?found|model[._]access_?denied|not a valid model|only support stream|for non-streaming calls/i, 'model'],
  [/data_?inspection_?failed/i, 'refused'],
  [/(incorrect|invalid|valid) api[- _]?key|api[- _]?key not valid|invalid_?api_?key/i, 'key'],
];

interface ErrorBody {
  code?: unknown;
  type?: unknown;
  status?: unknown;
  message?: unknown;
}

interface ReplyBody {
  // Claude
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  // OpenAI 相容介面。思考過程在 reasoning_content／reasoning，不讀
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
  /** OpenRouter 的上游出錯時會是 200 加 error；xAI 的 error 是一句話，代碼在外層 */
  error?: ErrorBody | string;
  code?: unknown;
}

/** 伺服器的訊息可能帶著 key 的一部分：只拿來分類，不放進 AiError */
function kindOfError(status: number, data: ReplyBody | null): AiErrorKind {
  const error = data?.error;
  const e: ErrorBody = typeof error === 'string' ? { code: data?.code, message: error } : (error ?? {});
  const words = [e.code, e.type, e.status, e.message].filter((v) => typeof v === 'string').join(' ');
  return ERROR_WORDS.find(([re]) => re.test(words))?.[1] ?? kindOfStatus(typeof e.code === 'number' ? e.code : status);
}

/** 送一段 prompt，回傳 AI 的文字。失敗丟 AiError；取消丟 AbortError */
export async function askAi(opts: AskOptions): Promise<string> {
  const { endpoint, keyCheckUrl } = providerOf(opts.provider);
  const { headers, body } = request(opts);
  const send = opts.fetch ?? fetch;
  const common: RequestInit = { signal: opts.signal, credentials: 'omit', referrerPolicy: 'no-referrer' };
  let res: Response;
  let data: ReplyBody | null;
  try {
    res = await send(endpoint, { ...common, method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const json = (await res.json().catch((e: Error) => {
      // 錯誤回覆不是 JSON 時，用狀態碼判斷就好
      if (res.ok || e.name === 'AbortError') throw e;
      return null;
    })) as ReplyBody | ReplyBody[] | null;
    // Gemini 的錯誤包在陣列裡
    data = Array.isArray(json) ? json[0] : json;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    if (keyCheckUrl) {
      const check = await send(keyCheckUrl, { ...common, headers }).catch((e2: Error) => {
        if (e2.name === 'AbortError') throw e2;
        return null;
      });
      if (check?.status === 401) throw new AiError('key', 401);
    }
    throw new AiError('network');
  }
  if (!res.ok) throw new AiError(kindOfError(res.status, data), res.status);
  if (!data) throw new AiError('empty');
  if (data.error) throw new AiError(kindOfError(0, data));
  const choice = data.choices?.[0];
  const stop = data.stop_reason ?? choice?.finish_reason;
  if (stop === 'max_tokens' || stop === 'length') throw new AiError('cut');
  if (stop === 'refusal' || stop?.startsWith('content_filter')) throw new AiError('refused');
  // DeepSeek：算到一半沒有資源了
  if (stop === 'insufficient_system_resource' || stop === 'aborted') throw new AiError('busy');
  const message = choice?.message;
  const text = data.content
    ? data.content.map((b) => (b.type === 'text' ? (b.text ?? '') : '')).join('')
    : // 有些模型把思考過程寫在回答前面
      (message?.content ?? '').replace(/^\s*<think>[\s\S]*?<\/think>/, '');
  if (!text.trim()) throw new AiError(message?.refusal ? 'refused' : 'empty');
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
