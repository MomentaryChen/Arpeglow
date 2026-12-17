import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avatarCells, avatarSeed } from './avatar';

test('頭像：同一個帳號 id 永遠一樣，不同 id 通常不一樣', () => {
  const a = '7b1e5c1a-2f7d-4f3e-9d61-1d2b3c4d5e6f';
  assert.equal(avatarSeed(a), avatarSeed(a));
  assert.deepEqual(avatarCells(avatarSeed(a)), avatarCells(avatarSeed(a)));
  const seeds = new Set(Array.from({ length: 200 }, (_, i) => avatarSeed(`acct-${i}`)));
  assert.equal(seeds.size, 200);
  const hues = new Set([...seeds].map((s) => s % 360));
  assert.ok(hues.size > 100);
});

test('頭像：圖案左右對稱、在 5×5 內，至少一格', () => {
  for (let i = 0; i < 500; i++) {
    const cells = avatarCells(avatarSeed(`id-${i}`));
    assert.ok(cells.length >= 1);
    const set = new Set(cells.map(([r, c]) => `${r},${c}`));
    for (const [r, c] of cells) {
      assert.ok(r >= 0 && r < 5 && c >= 0 && c < 5);
      assert.ok(set.has(`${r},${4 - c}`), `(${r},${c}) 沒有鏡射`);
    }
  }
  assert.deepEqual(avatarCells(0), [[2, 2]]);
});
