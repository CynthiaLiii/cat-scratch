import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/blackjack.ts';
import * as S from '../src/state.ts';
import * as A from '../src/achievements.ts';

const cards = (...ranks: number[]) => ranks.map((rank): B.Card => ({ rank, suit: 0 }));
/** 發牌順序：玩家、莊家、玩家、莊家，之後依序補牌 */
const round = (...ranks: number[]) => B.start(0, 100, cards(...ranks));

test('21 點：A 可當 1 或 11，人頭牌算 10', () => {
  assert.deepEqual(B.handValue(cards(1, 13)), { total: 21, soft: true });
  assert.deepEqual(B.handValue(cards(1, 1, 9)), { total: 21, soft: true });
  assert.deepEqual(B.handValue(cards(1, 9, 5)), { total: 15, soft: false });
});
test('21 點：Blackjack 賠 1.5 倍，雙方都有就平手', () => {
  assert.deepEqual([round(1, 5, 13, 9).result, round(1, 5, 13, 9).payout], ['blackjack', 250]);
  assert.deepEqual([round(1, 1, 13, 12).result, round(1, 1, 13, 12).payout], ['push', 100]);
  assert.equal(round(10, 1, 9, 12).result, 'lose');
});
test('21 點：莊家 17 點停牌、爆牌就輸、加倍只拿一張', () => {
  const a = round(10, 10, 9, 6, 5); B.stand(a);
  assert.deepEqual([a.dealer.length, a.result], [3, 'lose'], '16 點要補，補到 21');
  const b = round(10, 10, 8, 7, 5); B.stand(b);
  assert.deepEqual([b.dealer.length, b.result, b.payout], [2, 'win', 200], '17 點不補');
  const c = round(10, 10, 6, 7, 10); B.hit(c);
  assert.deepEqual([c.result, c.payout, c.dealer.length], ['bust', 0, 2]);
  const d = round(6, 10, 5, 7, 9); B.double(d);
  assert.deepEqual([d.bet, d.player.length, d.result, d.payout], [200, 3, 'win', 400]);
  B.hit(d); assert.equal(d.player.length, 3, '結束後不能再要牌');
});
test('21 點：照基本打法，長期回收在 97% 到 100.5% 之間', () => {
  // 固定亂數，結果每次都一樣
  let seed = 12345;
  const rng = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  let staked = 0, back = 0;
  for (let i = 0; i < 120_000; i++) {
    const r = B.deal(0, 100, rng);
    while (!r.result) {
      const { total, soft } = B.handValue(r.player), up = Math.min(10, r.dealer[0]!.rank), weak = up >= 2 && up <= 6;
      if (B.canDouble(r) && !soft && (total === 11 || (total === 10 && up >= 2 && up <= 9) || (total === 9 && up >= 3 && up <= 6))) B.double(r);
      else if (soft ? total <= 17 || (total === 18 && (up >= 9 || up === 1)) : total <= 11 || (total === 12 ? up < 4 || up > 6 : total <= 16 && !weak)) B.hit(r);
      else B.stand(r);
    }
    staked += 100; back += 100 + r.payout - r.bet;
  }
  assert.ok(back / staked > 0.97 && back / staked < 1.005, String(back / staked));
});
test('牌桌下注：扣款、入帳、紀錄都正確，沒玩完不能開新局', () => {
  const s = S.newSave();
  assert.equal(S.placeBet(s, 0, 50), null, '低於最低下注');
  assert.equal(S.placeBet(s, 2, 10_000), null, '錢不夠');
  s.round = B.start(0, 100, cards(6, 10, 5, 7, 9)); s.money -= 100;
  assert.equal(S.placeBet(s, 0, 100), null);
  assert.equal(S.playHand(s, 'double')!.result, 'win');
  assert.equal(s.money, 5_200);
  assert.equal(s.round, null);
  assert.deepEqual([s.stats.hands, s.stats.handWins, s.stats.maxBet], [1, 1, 200]);
  assert.equal(S.playHand(s, 'hit'), null);
  s.money = 0; s.round = B.start(0, 100, cards(10, 10, 5, 7, 9));
  assert.equal(S.isBroke(s), false, '牌還沒玩完，不算破產');
  assert.equal(S.playHand(s, 'double'), null, '錢不夠加倍');
});
test('祕密的門：問過泡芙、摸過黑巧、聽小虎說溜嘴就能說破，不限順序', () => {
  const s = S.newSave();
  assert.ok(S.chatTiger(s), '第一次聊天就會說溜嘴'); S.petLoaf(s);
  assert.equal(S.knowsSecret(s), false);
  S.askDoor(s); S.askDoor(s);
  assert.ok(S.knowsSecret(s));
  assert.equal(s.secret.open, false, '知道了還要跟泡芙說');
});
test('祕密的門：現金到 20,000 會受邀，開過就不再關', () => {
  const s = S.newSave();
  assert.equal(S.invited(s), false);
  s.money = 20_000;
  assert.ok(S.invited(s));
  s.secret.open = true; s.money = 0;
  assert.equal(S.invited(s), false);
  assert.ok(s.secret.open);
});
test('祕密的門：追問 4 次泡芙才肯賣會員卡，3,000 元一張，不會重複扣錢', () => {
  const s = S.newSave();
  for (let i = 0; i < 3; i++) S.askDoor(s);
  assert.deepEqual([S.gaveIn(s), S.buyCard(s), s.money], [false, false, S.START_MONEY], '還沒問出來不能買');
  S.askDoor(s);
  assert.ok(S.gaveIn(s));
  s.money = 2_999;
  assert.equal(S.buyCard(s), false);
  assert.deepEqual([s.money, s.secret.open], [2_999, false], '錢不夠不扣錢');
  s.money = 3_000;
  assert.ok(S.buyCard(s));
  assert.deepEqual([s.money, s.secret.open], [0, true]);
  s.money = 5_000;
  assert.equal(S.buyCard(s), false);
  assert.equal(s.money, 5_000);
  assert.ok(S.upgrade(JSON.parse(JSON.stringify(s)))!.secret.open, '會員資格跟著存檔');
});
test('祕密的門：刮到第 5 張提示一次，刮滿 10 張泡芙就開門', () => {
  const s = S.newSave();
  s.stats.scratched = 4;
  assert.deepEqual([S.hintDue(s), S.invited(s)], [false, false]);
  s.stats.scratched = 5;
  assert.deepEqual([S.hintDue(s), S.invited(s)], [true, false]);
  s.secret.hinted = true;
  assert.equal(S.hintDue(s), false, '只提示一次');
  s.stats.scratched = 9;
  assert.equal(S.invited(s), false);
  s.stats.scratched = 10; s.money = 0;
  assert.ok(S.invited(s), '沒錢也能進去');
  s.secret.open = true;
  assert.deepEqual([S.hintDue(s), S.invited(s)], [false, false]);
});
test('v1.8.0 的存檔：線索和開過的門都留著，補上提示紀錄', () => {
  const old = S.newSave() as any;
  old.secret = { open: true, asked: 1, loaf: true, tiger: false };
  assert.deepEqual(S.upgrade(old)!.secret, { open: true, asked: 1, loaf: true, tiger: false, hinted: false });
});
test('舊存檔沒有娛樂室的資料，會補上預設值', () => {
  const { secret, round: _, ...old } = S.newSave() as any;
  for (const k of ['hands', 'handWins', 'visits', 'maxBet', 'blackjacks', 'handStreak', 'bestHandStreak']) delete old.stats[k];
  const d = S.upgrade(old)!;
  assert.deepEqual([d.secret.open, d.round, d.stats.hands], [false, null, 0]);
  assert.equal(A.unlock(d).length, 0);
});
