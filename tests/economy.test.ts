import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTicket, createTicket, evaluate, payout, PRICES, PRODUCTS, returnRate, TIERS, winLevel, winRate, type Rng } from '../src/economy.ts';

const seeded = (a: number): Rng => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// 媒體公布的「每百元期望值」換算成回收率
const PUBLISHED: Record<number, number> = { 100: 0.62, 200: 0.67, 300: 0.669, 500: 0.68, 1000: 0.74, 2000: 0.75 };

test('真實機率的中獎率與回收率符合公開數字', () => {
  for (const p of PRICES) {
    assert.ok(Math.abs(winRate('real', p) - PRODUCTS[p]!.winRate) < 1e-9);
    assert.ok(Math.abs(returnRate('real', p) - PUBLISHED[p]!) < 0.006, `${p}: ${returnRate('real', p)}`);
  }
});
test('歡樂機率每款回收都是 93%，機率總和不超過 100%', () => {
  for (const p of PRICES) {
    assert.ok(Math.abs(returnRate('fun', p) - 0.93) < 1e-6, `${p}: ${returnRate('fun', p)}`);
    assert.ok(winRate('fun', p) <= 1 + 1e-9 && winRate('fun', p) >= winRate('real', p) - 1e-9);
    assert.ok(TIERS.fun[p]!.every((t) => t.chance >= 0));
  }
});
for (const p of PRICES) test(`${p} 元：每個獎項的票面結果都等於內定獎金`, () => {
  const rng = seeded(p);
  const prizes = [...(PRODUCTS[p]!.winRate < 1 ? [0] : []), ...PRODUCTS[p]!.counts.map(([a]) => a)];
  for (const prize of prizes) for (let i = 0; i < 1500; i++) {
    const t = buildTicket(i, p, prize, rng);
    assert.equal(t.games.length, PRODUCTS[p]!.games.length);
    assert.equal(evaluate(t), prize);
    for (const g of t.games) {
      if (g.kind === 'beat') assert.notEqual(g.mine, g.foe);
      if (g.kind === 'same') {
        assert.ok(g.amounts.length === 3 || g.amounts.length === 6);
        const winners = new Set(g.amounts.filter((a) => g.amounts.filter((b) => a === b).length >= g.need));
        assert.ok(winners.size <= 1);
      }
      if (g.kind === 'match') {
        assert.ok(g.yours.every((y) => y.n !== undefined));
        assert.ok(g.yours.filter((y) => g.lucky.includes(y.n)).length <= 1);
        assert.equal(new Set(g.yours.map((y) => y.n)).size, g.yours.length);
      }
      if (g.kind === 'treasure') {
        assert.equal(new Set(g.yours).size, 18);
        assert.equal(new Set(g.board).size, 20);
      }
      assert.ok(payout(g) >= 0);
    }
  }
});
test('大量出票的中獎率接近設定值，張張有獎款不會落空', () => {
  for (const mode of ['fun', 'real'] as const) for (const p of PRICES) {
    const rng = seeded(42 + p);
    let win = 0;
    const n = 30_000;
    for (let i = 0; i < n; i++) if (createTicket(i, p, mode, rng).prize) win++;
    if (p === 500) assert.equal(win, n);
    else assert.ok(Math.abs(win / n - winRate(mode, p)) < 0.015);
  }
});
test('演出等級依票價倍數', () => {
  assert.equal(winLevel(0, 100), 'none');
  assert.equal(winLevel(1000, 2000), 'small');
  assert.equal(winLevel(500, 100), 'medium');
  assert.equal(winLevel(100_000, 2000), 'big');
  assert.equal(winLevel(500_000, 100), 'jackpot');
});
