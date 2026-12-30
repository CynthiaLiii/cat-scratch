import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTicket, evaluate, PRICES } from '../src/economy.ts';
import * as Q from '../src/quick.ts';

test('直接刮：付錢、刮完立刻入帳，不能重複兌獎', () => {
  const q = Q.newQuick();
  assert.ok(Q.buyQuick(q, 200, 'fun'));
  assert.equal(q.money, 4_800);
  assert.equal(Q.buyQuick(q, 100, 'fun'), null, '手上有票時不能再買');
  q.ticket = buildTicket(1, 200, 1_000, Math.random);
  assert.equal(Q.settleQuick(q), 1_000);
  assert.equal(Q.settleQuick(q), 0);
  assert.equal(q.money, 5_800);
  assert.deepEqual(q.best, { prize: 1_000, price: 200 });
});
test('直接刮：錢不夠不能買，沒有的面額也不能買', () => {
  const q = Q.newQuick();
  q.money = 300;
  assert.equal(Q.buyQuick(q, 500, 'fun'), null);
  assert.equal(Q.buyQuick(q, 150, 'fun'), null);
  assert.ok(Q.buyQuick(q, 300, 'fun'));
  assert.equal(Q.quickOver(q), false, '最後一張還沒刮完，不能結算');
  q.ticket = buildTicket(1, 300, 0, Math.random);
  Q.settleQuick(q);
  assert.ok(Q.quickOver(q));
});
test('直接刮：玩到錢花完，帳目對得起來', () => {
  for (const odds of ['fun', 'real'] as const) for (const price of PRICES) {
    const q = Q.newQuick();
    for (let i = 0; i < 3_000 && !Q.quickOver(q); i++) {
      const t = Q.buyQuick(q, price <= q.money ? price : 100, odds)!;
      assert.equal(evaluate(t), t.prize);
      Q.settleQuick(q);
      assert.equal(q.money, Q.QUICK_MONEY - q.spent + q.won);
    }
    assert.equal(Object.values(q.byPrice).reduce((a, b) => a + b, 0), q.scratched);
  }
});
