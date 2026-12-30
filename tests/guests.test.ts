import test from 'node:test';
import assert from 'node:assert/strict';
import { GUESTS } from '../src/guests.ts';

test('每位客人都有自己的名字、花色和足夠的對話', () => {
  const all = Object.values(GUESTS);
  assert.equal(new Set(all.map((g) => g.name)).size, all.length);
  assert.equal(new Set(all.map((g) => g.coat)).size, all.length);
  for (const g of all) {
    assert.ok(g.lines.length >= 3 && new Set(g.lines).size === g.lines.length);
    for (const l of g.lines) assert.ok(l.length <= 14, `太長會換行：${l}`);
  }
});
