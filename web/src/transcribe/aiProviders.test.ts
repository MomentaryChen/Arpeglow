import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { AiError, askAi, loadAiKey, loadAiSettings, saveAiKey, saveAiSettings, type ProviderId } from './aiProviders';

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
  assert.ok(!e.message.includes(KEY));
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
  test('Claude：可以換成別的回覆格式', async () => {
    const { f, calls } = fake(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] });
    const schema = { type: 'object', properties: { x: { type: 'integer' } } };
    await askAi({ provider: 'anthropic', key: KEY, model: 'm', prompt: 'hi', schema, fetch: f });
    assert.deepEqual(JSON.parse(String(calls[0].init.body)).output_config.format, { type: 'json_schema', schema });
  });
  test('OpenRouter', async () => {
    const { f, calls } = fake(200, { choices: [{ finish_reason: 'stop', message: { content: 'ok' } }] });
    assert.equal(await ask('openrouter', f), 'ok');
    assert.equal((calls[0].init.headers as Record<string, string>).authorization, `Bearer ${KEY}`);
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
