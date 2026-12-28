import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeText } from './codeText';
import { warningText } from './components/linkGate.messages';

const table = { A: 'a', A_ONE: 'a1', N: (p: Record<string, string | number>) => `最多 ${p.max}` };

test('detail 優先，沒有或不認得就看 code；都不認得回 undefined', () => {
  assert.equal(codeText(table, 'A', { detail: 'A_ONE' }), 'a1');
  assert.equal(codeText(table, 'A', { detail: 'A_NEW' }), 'a');
  assert.equal(codeText(table, 'A'), 'a');
  assert.equal(codeText(table, 'B'), undefined);
  assert.equal(codeText(table), undefined);
});

test('句子要 params 而舊的伺服器沒給：回 undefined，用伺服器的 message', () => {
  assert.equal(codeText(table, 'N', { params: { max: 3 } }), '最多 3');
  assert.equal(codeText(table, 'N'), undefined);
  const old = { code: 'port', level: 'warn', message: '伺服器的說明' } as const;
  assert.equal(warningText(old), '伺服器的說明');
  assert.equal(warningText({ ...old, params: { port: '8080' } }), '網址使用非標準連接埠（8080）');
  assert.equal(warningText({ code: 'later', level: 'info', message: '新的警告' }), '新的警告');
});
