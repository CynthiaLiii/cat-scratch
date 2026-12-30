import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/pusher.ts';
import * as S from '../src/state.ts';

let seed = 5;
const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/** 投 n 枚，回傳長期拿回的比例：前緣的全拿，側溝的 65% 會變成幣塔 */
function play(n: number, side: (i: number) => P.Side) {
  const b = P.newBed(rng), start = b.coins.length;
  let won = 0, lost = 0, built = 0, toppled = 0, saved = 0;
  for (let i = 0; i < n; i++) {
    P.drop(b, side(i), P.drawKind(rng), rng);
    for (let k = 0; k < 40; k++) {
      const r = P.step(b); won += r.won.length; lost += r.lost.length; built += +r.built; toppled += +!!r.toppled;
      saved += r.lost.reduce((a, c) => a + P.KINDS[c.kind]!.worth / P.COIN_PRICE * P.SAVED, 0);
    }
  }
  assert.equal(start + n + built, b.coins.length + won + lost + toppled, '金幣不會憑空出現或消失');
  assert.ok(Math.abs(b.meter - (saved - built * P.TOWER_COINS)) < 1e-6, '側溝的 65% 存進計量表，蓋塔時用掉');
  assert.ok(toppled >= 1, '幣塔會倒');
  assert.ok(b.coins.length > 60 && b.coins.length < 130, `檯面維持差不多滿：${b.coins.length}`);
  for (const c of b.coins) assert.ok(Number.isFinite(c.x + c.z) && Math.abs(c.x) <= P.HALF_W && c.z > 0 && c.z <= P.EDGE);
  return average * (won + lost * P.SAVED) / (won + lost);
}
/** 投下去的一枚，平均值多少枚普通金幣 */
const average = P.KINDS.reduce((a, k) => a + k.chance * k.worth, 0) / P.COIN_PRICE;

test('推幣機：投幣時的機率加起來是 100%', () => assert.ok(Math.abs(P.KINDS.reduce((a, k) => a + k.chance, 0) - 1) < 1e-9));
for (const [name, side] of [['左右輪流投', (i: number) => i % 2 ? 1 : 0], ['只投同一邊', () => 0]] as [string, (i: number) => P.Side][])
  test(`推幣機：${name}，長期拿回約 85% 到 98%，不會穩賺`, () => {
    const back = play(400, side);
    assert.ok(back > 0.82 && back < 1, String(back));
  });
test('推幣機：左右的桿子各掃自己那一邊，按下去時指到哪裡就掉在哪裡', () => {
  for (const side of [0, 1] as P.Side[]) {
    const seen: number[] = [];
    for (let t = 0; t < 12; t += 0.05) {
      const b: P.Bed = { coins: [], t, meter: 0 };
      P.drop(b, side, 0, () => 0.5);
      const x = b.coins[0]!.x;
      assert.ok(Math.abs(x - P.aimAt(t + P.ROLL, side)) < 0.01);
      for (let k = 0; k < 40; k++) P.step(b);
      assert.ok(Math.abs(b.coins[0]!.x - x) < 1e-9, '落下後不會滑走');
      seen.push(x);
    }
    const lo = Math.min(...seen), hi = Math.max(...seen);
    assert.ok(side ? lo > 0.05 && hi > 0.35 : hi < -0.05 && lo < -0.35, `${lo} ~ ${hi}`);
  }
});
test('推幣機：金幣會疊在別的金幣上，跟著一起走，底下空了就掉下來', () => {
  const at = (x: number, z: number, level: number): P.Coin => ({ x, z, up: true, kind: 0, air: 0, level });
  const b: P.Bed = { coins: [at(0, 0.1, 0), at(0.068, 0.1, 0)], t: 0, meter: 0 };
  assert.equal(P.landing(at(0.01, 0.1, 0), b.coins), 1, '壓在一枚上面');
  assert.equal(P.landing(at(0.034, 0.1, 0), b.coins), 1, '架在兩枚中間');
  assert.equal(P.landing(at(0.13, 0.1, 0), b.coins), 0, '重心在外面，撐不住');
  const top = at(0.005, 0.1, 1); b.coins.push(top);
  for (let k = 0; k < 30; k++) P.step(b);
  assert.equal(top.level, 1);
  assert.ok(Math.abs(top.z - b.coins[0]!.z) < 0.002 && top.z > 0.12, '跟著推板上的金幣往前');
  b.coins = [top]; P.step(b);
  assert.equal(top.level, 0);
});
test('推幣機：玩久了檯面上會有好幾疊', () => {
  const b = P.newBed(rng);
  for (let i = 0; i < 60; i++) { P.drop(b, i % 2 ? 1 : 0, 0, rng); for (let k = 0; k < 40; k++) P.step(b); }
  const high = b.coins.filter((c) => c.level > 0).length;
  assert.ok(high >= 10, `疊在上面的有 ${high} 枚`);
  assert.ok(b.coins.every((c) => c.level <= P.MAX_LEVEL));
});
test('推幣機：計量表存滿才蓋塔，上一座還在就先等', () => {
  const b: P.Bed = { coins: [{ x: 0, z: 0.4, up: false, kind: P.TOWER, air: 0, level: 0 }], t: 0, meter: P.TOWER_COINS + 2 };
  assert.equal(P.step(b).built, false);
  b.coins[0]!.z = P.EDGE;
  assert.ok(P.step(b).toppled);
  assert.equal(P.step(b).built, true);
  assert.deepEqual([b.meter, P.hasTower(b)], [2, true]);
});
test('推幣機：扣款與入帳正確，錢不夠不能投，檯面跟著存檔', () => {
  const s = S.newSave();
  assert.equal(S.insertCoin(s, 0), false, '還沒擺好檯面');
  s.pusher = { t: 0, meter: 0, coins: [{ x: 0, z: P.EDGE + 0.01, up: false, kind: 1, air: 0, level: 0 }, { x: 0.2, z: P.EDGE + 0.01, up: false, kind: 2, air: 0, level: 0 }, { x: P.HALF_W + 0.01, z: 0.55, up: false, kind: 0, air: 0, level: 0 }, { x: 0, z: P.EDGE, up: false, kind: P.TOWER, air: 0, level: 0 }] };
  const r = S.runPusher(s);
  assert.deepEqual([r.gain, r.won.length, r.lost.length], [450, 2, 1]);
  assert.deepEqual([s.money, s.stats.coinWon, s.stats.luckies, s.stats.fishes, s.stats.towers, s.pusher.meter], [S.START_MONEY + 450, 450, 1, 1, 1, P.SAVED]);
  assert.ok(s.pusher && S.insertCoin(s, 0));
  assert.deepEqual([s.money, s.stats.coins, s.pusher!.coins.length], [S.START_MONEY + 440, 1, 1]);
  assert.deepEqual(S.upgrade(JSON.parse(JSON.stringify(s)))!.pusher, s.pusher);
  s.money = 9;
  assert.equal(S.insertCoin(s, 0), false);
});
test('舊存檔沒有推幣機資料，會補上預設值', () => {
  const old = S.newSave() as any;
  delete old.pusher; for (const k of ['coins', 'coinWon', 'luckies', 'fishes', 'towers']) delete old.stats[k];
  const d = S.upgrade(old)!;
  assert.deepEqual([d.pusher, d.stats.coins, d.stats.coinWon, d.stats.luckies, d.stats.fishes, d.stats.towers], [null, 0, 0, 0, 0, 0]);
  assert.equal(S.upgrade({ ...S.newSave(), pusher: { coins: [], t: 0 } } as any)!.pusher, null, '試做版的檯面沒有計量表，重新擺一檯');
  const v110 = { ...S.newSave(), pusher: { t: 3, meter: 12, coins: [{ x: 0.1, z: 0.05, up: true, kind: 0, air: 0.2, v: 1.3, low: true }] } } as any;
  assert.deepEqual(S.upgrade(v110)!.pusher, { t: 3, meter: 12, coins: [{ x: 0.1, z: 0.05, up: true, kind: 0, air: 0, level: 0 }] }, 'v1.10 的檯面和計量表留著，補上層數');
});
