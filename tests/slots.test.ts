import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/slots.ts';
import * as S from '../src/state.ts';

let seed = 11;
const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/** 固定抽到第 i 個獎；傳 -1 就是沒中 */
const lucky = (i: number) => () => i < 0 ? 0.999 : L.SYMBOLS.slice(0, i).reduce((a, s) => a + s.chance, 0) + 1e-6;

test('拉霸：賠率表的長期回收是 90%，大約 5 次中 1 次', () => {
  assert.ok(Math.abs(L.SYMBOLS.reduce((a, s) => a + s.chance * s.mult, 0) - 0.9) < 1e-9);
  assert.ok(Math.abs(L.SYMBOLS.reduce((a, s) => a + s.chance, 0) - 0.19) < 1e-9);
});
test('拉霸：實際拉 40 萬次，圖案和獎金一致，回收與中獎率符合', () => {
  let back = 0, wins = 0;
  const n = 400_000;
  for (let i = 0; i < n; i++) {
    const r = L.spin(100, rng), [a, b, c] = r.faces, same = a === b && b === c;
    if (same !== r.mult > 0 || r.payout !== r.mult * 100 || (same && L.SYMBOLS[a]!.mult !== r.mult) || !r.faces.every((f) => L.SYMBOLS[f])) assert.fail(JSON.stringify(r));
    back += r.payout; if (same) wins++;
  }
  assert.ok(Math.abs(back / n / 100 - 0.9) < 0.03, String(back / n / 100));
  assert.ok(Math.abs(wins / n - 0.19) < 0.005, String(wins / n));
});
test('拉霸：扣款、入帳、紀錄正確，錢不夠或沒有的注金不能拉', () => {
  const s = S.newSave();
  assert.equal(S.pullLever(s, 300), null, '沒有這種注金');
  assert.equal(S.pullLever(s, 500, lucky(-1))!.payout, 0);
  assert.equal(s.money, S.START_MONEY - 500);
  assert.equal(S.pullLever(s, 1_000, lucky(1))!.payout, 30_000);
  assert.equal(s.money, S.START_MONEY - 500 - 1_000 + 30_000);
  S.pullLever(s, 100, lucky(5));
  assert.deepEqual([s.stats.spins, s.stats.spinWins, s.stats.spinBest], [3, 2, 30]);
  s.money = 50;
  assert.ok(S.pullLever(s, 50, lucky(-1)), '最少押 50 元');
  s.money = 49;
  assert.equal(S.pullLever(s, 50), null, '錢不夠');
  assert.equal(s.money, 49);
});
test('舊存檔沒有拉霸紀錄，會補上預設值', () => {
  const old = S.newSave() as any;
  for (const k of ['spins', 'spinWins', 'spinBest']) delete old.stats[k];
  const d = S.upgrade(old)!;
  assert.deepEqual([d.stats.spins, d.stats.spinWins, d.stats.spinBest], [0, 0, 0]);
});
