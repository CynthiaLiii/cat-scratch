import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/race.ts';
import * as S from '../src/state.ts';
import * as A from '../src/achievements.ts';

let seed = 7;
const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };

test('賽狗：不管押哪一隻、什麼狀態，期望回收都約 90%', () => {
  // 六隻狗、四種狀態的全部組合
  for (let n = 0; n < 4 ** 6; n++) {
    const r: R.Race = { no: 1, shapes: Array.from({ length: 6 }, (_, i) => Math.floor(n / 4 ** i) % 4), ticket: null };
    const odds = R.raceOdds(r);
    R.winChances(r).forEach((p, i) => assert.ok(Math.abs(p * odds[i]! - 0.9) < 0.03, `${r.shapes} 第 ${i} 隻 ${p * odds[i]!}`));
    assert.ok(Math.min(...odds) > 1.5, '押中一定有賺');
  }
});
test('賽狗：實際模擬 20 萬場，回收約 90%，勝率符合賠率', () => {
  let bet = 0, back = 0;
  for (let i = 0; i < 200_000; i++) {
    const r = R.newRace(1, rng);
    r.ticket = { dog: i % 6, bet: 100, order: R.drawOrder(r, rng), seed: 1 };
    bet += 100; back += R.racePayout(r);
  }
  assert.ok(Math.abs(back / bet - 0.9) < 0.02, String(back / bet));
});
test('賽狗：衝線順序符合名次，途中只往前跑，而且會互相超前', () => {
  let changes = 0;
  for (let n = 0; n < 200; n++) {
    const order = R.drawOrder(R.newRace(1, rng), rng), ticket = { dog: 0, bet: 100, order, seed: Math.floor(rng() * 2 ** 31) }, run = R.runners(ticket);
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5]);
    for (let i = 1; i < 6; i++) assert.ok(run[order[i]!]!.finish > run[order[i - 1]!]!.finish);
    assert.ok(run[order[5]!]!.finish < 19.1);
    let lead = -1;
    for (let t = 0; t < 20; t += 0.1) {
      for (const r of run) assert.ok(r.at(t + 0.1) > r.at(t) - 1e-9, '不能倒退');
      const now = run.map((r) => r.at(t)), first = now.indexOf(Math.max(...now));
      if (t > 1 && t < R.RUN_TIME && first !== lead) { if (lead >= 0) changes++; lead = first; }
    }
    for (const r of run) assert.ok(Math.abs(r.at(r.finish) - 1) < 1e-9 && Math.abs(r.at(r.finish - 1e-6) - 1) < 1e-5);
  }
  assert.ok(changes > 200, `平均每場至少換一次領先：${changes / 200}`);
});
test('下注與領獎：扣款、入帳、紀錄正確，沒看完不能再下注', () => {
  const s = S.newSave();
  assert.equal(S.betRace(s, 0, 300), null, '沒有這種注金');
  assert.equal(S.betRace(s, 6, 100), null, '沒有這隻狗');
  assert.equal(S.betRace(s, 0, 10_000), null, '錢不夠');
  assert.ok(S.betRace(s, 5, 500));
  assert.equal(s.money, 4_500);
  assert.equal(S.betRace(s, 1, 100), null);
  s.race.shapes = [0, 1, 1, 1, 1, 3]; s.race.ticket!.order = [5, 0, 1, 2, 3, 4];
  const odds = R.raceOdds(s.race)[5]!;
  assert.ok(odds >= R.UPSET_ODDS);
  s.money = 0;
  assert.equal(S.isBroke(s), false, '比賽還沒看完，不算破產');
  const done = S.finishRace(s)!;
  assert.deepEqual([done.payout, s.money, s.race.no, s.race.ticket], [Math.round(500 * odds), Math.round(500 * odds), 2, null]);
  assert.deepEqual([s.stats.races, s.stats.raceWins, s.stats.upsets], [1, 1, 1]);
  assert.equal(S.finishRace(s), null, '不能重複領');
  S.betRace(s, 0, 100); s.race.ticket!.order = [1, 0, 2, 3, 4, 5];
  assert.equal(S.finishRace(s)!.payout, 0);
  assert.deepEqual([s.stats.races, s.stats.raceWins], [2, 1]);
});
test('舊存檔沒有賽狗資料，會補上預設值', () => {
  const { race: _, ...old } = S.newSave() as any;
  for (const k of ['races', 'raceWins', 'upsets']) delete old.stats[k];
  const d = S.upgrade(old)!;
  assert.deepEqual([d.race.no, d.race.shapes.length, d.race.ticket, d.stats.races], [1, 6, null, 0]);
  assert.equal(A.unlock(d).length, 0);
});
