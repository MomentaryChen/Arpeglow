import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { AI_ERROR_TEXT, AiError, askAi, loadAiKey, loadAiSettings, PROVIDERS, saveAiKey, saveAiSettings, type ProviderId } from './aiProviders';

const KEY = 'sk-secret-123';
function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const ask = (provider: ProviderId, f: typeof fetch) => askAi({ provider, key: KEY, model: 'm', prompt: 'hi', fetch: f });
const failsWith = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof AiError);
  assert.equal(e.kind, kind);
  assert.ok(!`${e.message}${e.stack}${JSON.stringify(e)}${AI_ERROR_TEXT[e.kind]}`.includes(KEY));
  return true;
};

describe('askAi', () => {
  test('Claude：略過思考、合併文字；key 只在標頭', async () => {
    const { f, calls } = fake(200, { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }] });
    assert.equal(await ask('anthropic', f), '{"a":1}');
    const { url, init } = calls[0];
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal((init.headers as Record<string, string>)['x-api-key'], KEY);
    assert.ok(!url.includes(KEY) && !String(init.body).includes(KEY));
    assert.equal(init.referrerPolicy, 'no-referrer');
  });
  test('Claude 的回覆格式可以換', async () => {
    const { f, calls } = fake(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
    const schemaOf = (i: number) => JSON.parse(String(calls[i].init.body)).output_config.format.schema;
    await ask('anthropic', f);
    await askAi({ provider: 'anthropic', key: KEY, model: 'm', prompt: 'hi', schema: { type: 'object' }, fetch: f });
    assert.ok(schemaOf(0).properties.edits);
    assert.deepEqual(schemaOf(1), { type: 'object' });
  });

  const compatible: [ProviderId, string, string][] = [
    ['openai', 'https://api.openai.com/v1/chat/completions', 'max_completion_tokens'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'max_tokens'],
    ['xai', 'https://api.grok.com/v1/chat/completions', 'max_completion_tokens'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions', 'max_tokens'],
    ['bailian', 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', 'max_completion_tokens'],
    ['deepseek', 'https://api.deepseek.com/chat/completions', 'max_tokens'],
  ];
  test('每個服務都有測到', () => assert.deepEqual(['anthropic', ...compatible.map((c) => c[0])].sort(), PROVIDERS.map((p) => p.id).sort()));
  for (const [id, url, limitField] of compatible) {
    test(`${id}：網址、標頭、內容；只取回答，不取思考過程`, async () => {
      const { f, calls } = fake(200, { choices: [{ finish_reason: 'stop', message: { content: '<think>x</think>\n{"a":1}', reasoning_content: 'SECRET', reasoning: 'SECRET' } }] });
      assert.equal((await ask(id, f)).trim(), '{"a":1}');
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, url);
      const { headers, body, ...init } = calls[0].init;
      assert.deepEqual(headers, { 'content-type': 'application/json', authorization: `Bearer ${KEY}` });
      assert.deepEqual(JSON.parse(String(body)), { model: 'm', [limitField]: 32_000, messages: [{ role: 'user', content: 'hi' }] });
      assert.deepEqual(init, { method: 'POST', signal: undefined, credentials: 'omit', referrerPolicy: 'no-referrer' });
    });
    test(`${id}：停止原因與錯誤`, async () => {
      const choice = (finish_reason: string, message: object = { content: '{' }) => fake(200, { choices: [{ finish_reason, message }] }).f;
      await assert.rejects(ask(id, choice('length')), failsWith('cut'));
      await assert.rejects(ask(id, choice('content_filter')), failsWith('refused'));
      await assert.rejects(ask(id, choice('insufficient_system_resource')), failsWith('busy'));
      await assert.rejects(ask(id, choice('stop', { content: null, refusal: 'no' })), failsWith('refused'));
      await assert.rejects(ask(id, choice('stop', { content: '', reasoning_content: 'x' })), failsWith('empty'));
      const http: [number, string][] = [[401, 'key'], [403, 'key'], [402, 'quota'], [404, 'model'], [429, 'busy'], [503, 'busy'], [400, 'other']];
      for (const [status, kind] of http) for (const body of [{}, '<html>']) await assert.rejects(ask(id, fake(status, body).f), failsWith(kind));
    });
  }

  // 標「實測」的是 2026-12-24 用假 key 收到的回覆（把 key 換成 KEY），其餘照官方文件
  const bodies: [string, ProviderId, number, unknown, string][] = [
    ['實測', 'openai', 401, { error: { message: `Incorrect API key provided: ${KEY}.`, type: 'invalid_request_error', code: 'invalid_api_key', param: null }, status: 401 }, 'key'],
    ['額度', 'openai', 429, { error: { message: 'x', type: 'insufficient_quota', code: 'credit_balance_exhausted' } }, 'quota'],
    ['上限', 'openai', 429, { error: { type: 'x', code: 'api_key_spend_limit_exceeded' } }, 'quota'],
    ['頻率', 'openai', 429, { error: { type: 'rate_limit_error', code: 'slow_down' } }, 'busy'],
    ['地區', 'openai', 403, { error: { code: 'unsupported_country_region_territory' } }, 'region'],
    ['地區，只有訊息', 'openai', 403, { error: { message: 'Country, region, or territory not supported' } }, 'region'],
    ['模型', 'openai', 404, { error: { code: 'model_not_found' } }, 'model'],
    ['實測', 'gemini', 400, [{ error: { code: 400, message: 'Please pass a valid API key', status: 'INVALID_ARGUMENT' } }], 'key'],
    ['參數錯不算 key 錯', 'gemini', 400, [{ error: { code: 400, message: 'Unknown name', status: 'INVALID_ARGUMENT' } }], 'other'],
    ['頻率', 'gemini', 429, [{ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }], 'busy'],
    ['免費額度要驗證', 'gemini', 403, [{ error: { code: 403, status: 'PERMISSION_DENIED', message: 'FREE_TIER_VERIFICATION_REQUIRED' } }], 'quota'],
    ['實測', 'xai', 400, { code: 'invalid-argument', error: 'Incorrect API key provided. You can obtain an API key from https://console.x.ai.' }, 'key'],
    ['參數錯', 'xai', 400, { code: 'invalid-argument', error: 'bad field' }, 'other'],
    ['實測', 'deepseek', 401, { error: { message: `Authentication Fails, Your api key: ${KEY} is invalid`, type: 'authentication_error', param: null, code: 'authentication_error' } }, 'key'],
    ['餘額', 'deepseek', 402, { error: { message: 'Insufficient Balance' } }, 'quota'],
    ['實測', 'bailian', 401, { error: { message: 'Invalid API-key provided.', type: 'invalid_request_error', code: 'invalid_api_key' } }, 'key'],
    ['欠費', 'bailian', 403, { error: { code: 'Arrearage' } }, 'quota'],
    ['免費額度', 'bailian', 403, { error: { code: 'AllocationQuota.FreeTierOnly' } }, 'quota'],
    ['模型沒開通', 'bailian', 403, { error: { code: 'Model.AccessDenied' } }, 'model'],
    ['只能串流', 'bailian', 400, { error: { code: 'invalid_parameter_error', message: 'This model only support stream mode, please enable the stream parameter to access the model.' } }, 'model'],
    ['只能串流', 'bailian', 400, { error: { code: 'InvalidParameter', message: 'parameter.enable_thinking must be set to false for non-streaming calls' } }, 'model'],
    ['內容審查', 'bailian', 400, { error: { code: 'data_inspection_failed' } }, 'refused'],
    ['實測', 'openrouter', 401, { error: { message: 'Invalid API key: this is not an OpenRouter API key.', code: 401 } }, 'key'],
    ['模型', 'openrouter', 400, { error: { message: 'x/y is not a valid model ID', code: 400 } }, 'model'],
    ['200 加 error', 'openrouter', 200, { error: { message: 'x', code: 502 } }, 'busy'],
    ['實測', 'anthropic', 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 'key'],
    ['餘額', 'anthropic', 400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }, 'quota'],
  ];
  for (const [name, id, status, body, kind] of bodies) {
    test(`${id} 的錯誤（${name}）→ ${kind}`, () => assert.rejects(ask(id, fake(status, body).f), failsWith(kind)));
  }

  test('OpenAI 的 key 錯誤網頁讀不到：再問一次 key，才說是 key 錯還是連不上', async () => {
    const urls: string[] = [];
    const blocked = (check: () => Response) =>
      (async (url: string, init: RequestInit) => {
        urls.push(url);
        assert.ok(!url.includes(KEY));
        if (init.method === 'POST') throw new TypeError('Failed to fetch');
        assert.equal((init.headers as Record<string, string>).authorization, `Bearer ${KEY}`);
        return check();
      }) as unknown as typeof fetch;
    await assert.rejects(ask('openai', blocked(() => new Response('', { status: 401 }))), failsWith('key'));
    assert.deepEqual(urls, ['https://api.openai.com/v1/chat/completions', 'https://api.openai.com/v1/models']);
    await assert.rejects(ask('openai', blocked(() => new Response('{}'))), failsWith('network'));
    await assert.rejects(ask('openai', blocked(() => { throw new TypeError('Failed to fetch'); })), failsWith('network'));
    await assert.rejects(ask('openai', blocked(() => { throw new DOMException('x', 'AbortError'); })), { name: 'AbortError' });
    // 其他服務不多問
    urls.length = 0;
    await assert.rejects(ask('deepseek', blocked(() => new Response('', { status: 401 }))), failsWith('network'));
    assert.equal(urls.length, 1);
  });
  test('錯誤分類', async () => {
    const http: [number, string][] = [[401, 'key'], [403, 'key'], [402, 'quota'], [404, 'model'], [429, 'busy'], [529, 'busy'], [400, 'other']];
    for (const [status, kind] of http) await assert.rejects(ask('anthropic', fake(status, {}).f), failsWith(kind));
    await assert.rejects(ask('anthropic', fake(200, { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{' }] }).f), failsWith('cut'));
    await assert.rejects(ask('anthropic', fake(200, { stop_reason: 'refusal', content: [] }).f), failsWith('refused'));
    await assert.rejects(ask('openrouter', fake(200, { error: { code: 402 } }).f), failsWith('quota'));
    await assert.rejects(ask('openrouter', fake(200, { choices: [{ message: { content: null } }] }).f), failsWith('empty'));
    await assert.rejects(ask('openrouter', fake(200, '<html>').f), failsWith('network'));
    await assert.rejects(ask('anthropic', (async () => { throw new TypeError('Failed to fetch'); }) as typeof fetch), failsWith('network'));
  });
  test('取消不算錯誤', async () => {
    const abort = (async () => { throw new DOMException('x', 'AbortError'); }) as typeof fetch;
    await assert.rejects(ask('anthropic', abort), { name: 'AbortError' });
  });
});

describe('key 與設定', () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  afterEach(() => {
    saveAiKey('anthropic', '', false);
    store.clear();
  });
  test('沒勾記住只在記憶體；取消記住會清掉存過的', () => {
    saveAiKey('anthropic', KEY, false);
    assert.equal(store.size, 0);
    assert.deepEqual(loadAiKey('anthropic'), { key: KEY, remembered: false });
    saveAiKey('anthropic', KEY, true);
    assert.deepEqual(loadAiKey('anthropic'), { key: KEY, remembered: true });
    saveAiKey('anthropic', KEY, false);
    assert.equal(store.size, 0);
    assert.equal(loadAiKey('openrouter').key, '');
  });
  test('設定壞掉時用預設', () => {
    saveAiSettings({ provider: 'openrouter', models: { openrouter: 'x/y' } });
    assert.deepEqual(loadAiSettings(), { provider: 'openrouter', models: { openrouter: 'x/y' } });
    for (const bad of ['{', 'null', '{"provider":"evil","models":{"anthropic":3}}']) {
      store.set('yt2midi.aiCorrection', bad);
      assert.deepEqual(loadAiSettings(), { provider: 'anthropic', models: {} });
    }
  });
});
