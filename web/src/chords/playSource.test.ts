import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loadSheet, resolveSource, sourceFromSearch } from './playSource.ts';

describe('playSource', () => {
  test('網址參數：demo 優先，其次 id', () => {
    assert.deepEqual(sourceFromSearch('?demo=twinkle'), { kind: 'demo', id: 'twinkle' });
    assert.deepEqual(sourceFromSearch('?id=abc&x=1'), { kind: 'sheet', id: 'abc' });
    assert.deepEqual(sourceFromSearch('?demo=twinkle&id=abc'), { kind: 'demo', id: 'twinkle' });
    assert.deepEqual(sourceFromSearch(''), { kind: 'none' });
  });

  test('示範曲：找得到與找不到', async () => {
    const ok = await resolveSource({ kind: 'demo', id: 'twinkle' });
    assert.equal(ok.status, 'ok');
    if (ok.status === 'ok') assert.equal(ok.source.title, '小星星');
    assert.deepEqual(await resolveSource({ kind: 'demo', id: 'nope' }), { status: 'unknownDemo', id: 'nope' });
    assert.deepEqual(await resolveSource({ kind: 'none' }), { status: 'none' });
  });

  test('沒有 IndexedDB（Node）：回報不能用，不丟例外', async () => {
    assert.deepEqual(await loadSheet('abc'), { status: 'unavailable' });
    assert.deepEqual(await resolveSource({ kind: 'sheet', id: 'abc' }), { status: 'unavailable' });
  });
});
