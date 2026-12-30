import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/pusher.ts';
import * as S from '../src/state.ts';

let seed = 5;
const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
/** 投 n 枚，回傳長期拿回的比例：前緣的全拿，側溝的一半會變成幣塔 */
function play(n: number, side: (i: number) => P.Side) {
  const b = P.newBed(rng), start = b.coins.length;
  let won = 0, lost = 0, built = 0, toppled = 0, saved = 0;
  for (let i = 0; i < n; i++) {
    P.drop(b, side(i), P.drawKind(rng), rng);
    for (let k = 0; k < 40; k++) {
      const r = P.step(b); won += r.won.length; lost += r.lost.length; built += +r.built; toppled += +!!r.toppled;
      saved += r.lost.reduce((a, c) => a + P.KINDS[c.kind]!.worth / P.COIN_PRICE / 2, 0);
    }
  }
  assert.equal(start + n + built, b.coins.length + won + lost + toppled, '金幣不會憑空出現或消失');
  assert.equal(b.meter, saved - built * P.TOWER_COINS, '側溝的一半存進計量表，蓋塔時用掉');
  assert.ok(toppled >= 1, '幣塔會倒');
  assert.ok(b.coins.length > 60 && b.coins.length < 130, `檯面維持差不多滿：${b.coins.length}`);
  for (const c of b.coins) assert.ok(Number.isFinite(c.x + c.z) && Math.abs(c.x) <= P.HALF_W && c.z > 0 && c.z <= P.EDGE);
  return average * (won + lost / 2) / (won + lost);
}
/** 投下去的一枚，平均值多少枚普通金幣 */
const average = P.KINDS.reduce((a, k) => a + k.chance * k.worth, 0) / P.COIN_PRICE;

test('推幣機：投幣時的機率加起來是 100%', () => assert.ok(Math.abs(P.KINDS.reduce((a, k) => a + k.chance, 0) - 1) < 1e-9));
for (const [name, side] of [['左右輪流投', (i: number) => i % 2 ? 1 : 0], ['只投同一邊', () => 0]] as [string, (i: number) => P.Side][])
  test(`推幣機：${name}，長期拿回約 88% 到 97%，不會穩賺`, () => {
    const back = play(400, side);
    assert.ok(back > 0.85 && back < 1, String(back));
  });
test('推幣機：從兩側滑進空的推板，撞到別的金幣就停下來', () => {
  const b: P.Bed = { coins: [], t: 0, meter: 0 }, go = (n: number) => { for (let k = 0; k < n; k++) P.step(b); };
  P.drop(b, 0, 0, () => 0.5); go(90);
  const first = b.coins[0]!;
  assert.ok(first.up && !first.v && first.x > 0.15, `滑到對面：${first.x}`);
  P.drop(b, 0, 0, () => 0.5); go(90);
  const second = b.coins[1]!, gap = Math.hypot(first.x - second.x, first.z - second.z);
  assert.ok(second.x < first.x && gap > 0.055 && gap < 0.08, `停在旁邊：${gap}`);
});
test('推幣機：計量表存滿才蓋塔，上一座還在就先等', () => {
  const b: P.Bed = { coins: [{ x: 0, z: 0.4, up: false, kind: P.TOWER, air: 0 }], t: 0, meter: P.TOWER_COINS + 2 };
  assert.equal(P.step(b).built, false);
  b.coins[0]!.z = P.EDGE;
  assert.ok(P.step(b).toppled);
  assert.equal(P.step(b).built, true);
  assert.deepEqual([b.meter, P.hasTower(b)], [2, true]);
});
test('推幣機：扣款與入帳正確，錢不夠不能投，檯面跟著存檔', () => {
  const s = S.newSave();
  assert.equal(S.insertCoin(s, 0), false, '還沒擺好檯面');
  s.pusher = { t: 0, meter: 0, coins: [{ x: 0, z: P.EDGE + 0.01, up: false, kind: 1, air: 0 }, { x: 0.2, z: P.EDGE + 0.01, up: false, kind: 2, air: 0 }, { x: P.HALF_W + 0.01, z: 0.55, up: false, kind: 0, air: 0 }, { x: 0, z: P.EDGE, up: false, kind: P.TOWER, air: 0 }] };
  const r = S.runPusher(s);
  assert.deepEqual([r.gain, r.won.length, r.lost.length], [550, 2, 1]);
  assert.deepEqual([s.money, s.stats.coinWon, s.stats.luckies, s.stats.fishes, s.stats.towers, s.pusher.meter], [S.START_MONEY + 550, 550, 1, 1, 1, 0.5]);
  assert.ok(S.insertCoin(s, 0));
  assert.deepEqual([s.money, s.stats.coins, s.pusher!.coins.length], [S.START_MONEY + 540, 1, 1]);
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
});
