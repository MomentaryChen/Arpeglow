import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AccountConfigError, loadAccountConfig, normalizeOrigin } from './config.js';
import { buildProviders } from './providers/index.js';
import { createAccountService } from './service.js';
import type { Db } from '../db.js';

const providerIds = (env: Record<string, string>) => [...buildProviders(loadAccountConfig(env)).keys()];

describe('loadAccountConfig', () => {
  test('AUTH_STUB=1 在正式環境：拒絕啟動', () => {
    assert.throws(() => loadAccountConfig({ AUTH_STUB: '1', NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://a.test' }), AccountConfigError);
    assert.throws(() => loadAccountConfig({ AUTH_STUB: '1', NODE_ENV: 'production' }), AccountConfigError);
  });
  test('AUTH_STUB 不是 1：正式環境照常啟動，stub 關閉', () => {
    assert.equal(loadAccountConfig({ AUTH_STUB: '0', NODE_ENV: 'production' }).stub, false);
    assert.equal(loadAccountConfig({ NODE_ENV: 'production' }).stub, false);
  });
  test('PUBLIC_ORIGIN 格式不對：拒絕啟動；正規化去掉結尾斜線', () => {
    assert.throws(() => loadAccountConfig({ PUBLIC_ORIGIN: 'https://a.test/app' }), AccountConfigError);
    assert.throws(() => loadAccountConfig({ PUBLIC_ORIGIN: 'ftp://a.test' }), AccountConfigError);
    assert.equal(loadAccountConfig({ PUBLIC_ORIGIN: 'https://A.test/' }).publicOrigin, 'https://a.test');
  });
  test('允許的 Origin：PUBLIC_ORIGIN + ACCOUNT_ALLOWED_ORIGINS（不合法的忽略）', () => {
    const c = loadAccountConfig({ PUBLIC_ORIGIN: 'https://a.test', ACCOUNT_ALLOWED_ORIGINS: 'http://localhost:5173/, nope, https://b.test/x' });
    assert.deepEqual([...c.allowedOrigins], ['https://a.test', 'http://localhost:5173']);
  });
  test('容量預設 50 MB / 500 MB，可用 env 改', () => {
    const d = loadAccountConfig({});
    assert.equal(d.accountQuotaBytes, 50 * 1024 * 1024);
    assert.equal(d.totalQuotaBytes, 500 * 1024 * 1024);
    assert.equal(loadAccountConfig({ SYNC_ACCOUNT_QUOTA_MB: '10' }).accountQuotaBytes, 10 * 1024 * 1024);
    assert.equal(loadAccountConfig({ SYNC_ACCOUNT_QUOTA_MB: 'x' }).accountQuotaBytes, 50 * 1024 * 1024);
  });
  test('google / microsoft：id 與 secret 都有才算設定', () => {
    const c = loadAccountConfig({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', MICROSOFT_CLIENT_ID: 'id' });
    assert.deepEqual(c.google, { clientId: 'id', clientSecret: 's' });
    assert.equal(c.microsoft, null);
  });
  test('normalizeOrigin', () => {
    assert.equal(normalizeOrigin(' http://localhost:5173 '), 'http://localhost:5173');
    assert.equal(normalizeOrigin('https://a.test?x=1'), null);
    assert.equal(normalizeOrigin('not a url'), null);
    assert.equal(normalizeOrigin(undefined), null);
  });
});

describe('功能開關', () => {
  test('沒有 PUBLIC_ORIGIN：沒有 provider（就算 AUTH_STUB=1）', () => {
    assert.deepEqual(providerIds({ AUTH_STUB: '1' }), []);
  });
  test('PUBLIC_ORIGIN + AUTH_STUB=1（非正式環境）：stub', () => {
    assert.deepEqual(providerIds({ AUTH_STUB: '1', PUBLIC_ORIGIN: 'https://a.test' }), ['stub', 'stub2']);
  });
  test('PUBLIC_ORIGIN 但沒有任何 provider：關閉', () => {
    assert.deepEqual(providerIds({ PUBLIC_ORIGIN: 'https://a.test' }), []);
  });
  test('沒有資料庫：關閉', () => {
    const config = loadAccountConfig({ AUTH_STUB: '1', PUBLIC_ORIGIN: 'https://a.test' });
    assert.deepEqual(createAccountService({ db: { enabled: false } as Db, config, cookieSecure: true }).providers, []);
    assert.deepEqual(createAccountService({ db: { enabled: true } as Db, config, cookieSecure: true }).providers, ['stub', 'stub2']);
  });
});

describe('optionalAccount', () => {
  const config = loadAccountConfig({ AUTH_STUB: '1', PUBLIC_ORIGIN: 'https://a.test' });
  const db = {
    enabled: true,
    exec: async () => {
      throw new Error('不該查資料庫');
    },
  } as unknown as Db;
  const svc = createAccountService({ db, config, cookieSecure: true });
  const req = (cookie?: string) => ({ headers: cookie ? { cookie } : {} }) as never;

  test('沒有 cookie、或 cookie 格式不對：回 null，不查資料庫', async () => {
    assert.equal(await svc.optionalAccount(req()), null);
    assert.equal(await svc.optionalAccount(req('other=1')), null);
    assert.equal(await svc.optionalAccount(req('arpeglow_session=short')), null);
  });
  test('requireAccount：沒登入丟 401 UNAUTHORIZED', async () => {
    await assert.rejects(svc.requireAccount(req()), (e: { status?: number; code?: string }) => e.status === 401 && e.code === 'UNAUTHORIZED');
  });
  test('功能關閉時有 cookie 也不查資料庫', async () => {
    const off = createAccountService({ db, config: loadAccountConfig({}), cookieSecure: true });
    assert.equal(await off.optionalAccount(req(`arpeglow_session=${'a'.repeat(43)}`)), null);
  });
});
