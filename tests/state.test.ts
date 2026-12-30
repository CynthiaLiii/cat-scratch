import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTicket, evaluate } from '../src/economy.ts';
import * as S from '../src/state.ts';
import * as A from '../src/achievements.ts';

test('拿票、付款、刮完、兌獎的金額正確', () => {
  const s = S.newSave();
  s.shelf[3] = buildTicket(999, 100, 500, Math.random);
  assert.ok(S.takeFromShelf(s, 3).ok);
  assert.equal(s.money, 5000);
  assert.equal(S.pay(s), 100);
  assert.equal(s.money, 4900);
  assert.ok(s.shelf[3], '結帳後補貨');
  assert.equal(S.finishScratch(s)!.serial, 999);
  assert.equal(S.redeem(s), 500);
  assert.equal(S.redeem(s), 0, '不能重複兌獎');
  assert.equal(s.money, 5400);
});
test('拿票上限、餘額限制、放回原位', () => {
  const s = S.newSave();
  for (let i = 0; i < S.HAND_LIMIT; i++) assert.ok(S.takeFromShelf(s, i).ok);
  assert.equal(S.takeFromShelf(s, 6).ok, false);
  const serial = s.unpaid[2]!.ticket.serial;
  assert.ok(S.returnToShelf(s, 2));
  assert.equal(s.shelf[2]!.serial, serial);
  S.returnAll(s);
  assert.ok(s.shelf.every(Boolean));
  s.money = 150;
  assert.ok(S.takeFromShelf(s, 0).ok);
  assert.equal(S.takeFromShelf(s, 1).ok, false);
});
test('破產才能打工，一輪收入足夠再買一張', () => {
  const s = S.newSave();
  assert.equal(S.startShift(s), false);
  s.money = 0;
  assert.ok(S.startShift(s));
  assert.equal(S.startShift(s), false);
  for (let i = 0; i < S.CANS_PER_SHIFT; i++) assert.ok(S.pickCan(s, i));
  assert.equal(S.pickCan(s, 0), false);
  assert.equal(S.recycle(s), 150);
  assert.ok(S.takeFromShelf(s, 0).ok);
});
test('平常地上有 1～2 個空罐，破產時補滿 6 個', () => {
  for (let i = 0; i < 50; i++) {
    const n = S.newSave().cansOnFloor;
    assert.ok(n.length >= 1 && n.length <= S.IDLE_CANS && new Set(n).size === n.length);
  }
  const s = S.newSave();
  while (S.dropCan(s));
  assert.equal(s.cansOnFloor.length, S.IDLE_CANS);
  assert.equal(S.objective(s), '去兩側架上挑票', '平常的罐子不會蓋掉目標');
  S.pickCan(s, s.cansOnFloor[0]!);
  assert.equal(S.dropCan(s, () => false), false);
  assert.ok(S.dropCan(s));
  assert.equal(S.recycle(s), S.CAN_REWARD);
  s.money = 0;
  assert.ok(S.startShift(s), '地上已經有罐子，破產時還是要補滿');
  assert.equal(s.cansOnFloor.length, S.CANS_PER_SHIFT);
  assert.equal(S.dropCan(s), false);
  S.pickCan(s, 0);
  assert.equal(S.startShift(s), false, '打工途中不會一直補');
  s.money = 500;
  S.startShift(s);
  assert.equal(s.shift, false);
});
test('舊存檔打工到一半可以接著撿', () => {
  const { shift: _, ...old } = S.newSave() as any;
  old.money = 0; old.cansOnFloor = [2, 4]; old.cansInBag = 4;
  const s = S.upgrade(old)!;
  assert.equal(s.shift, true);
  assert.equal(S.startShift(s), false);
});
test('還有票沒刮或沒兌時不算破產', () => {
  const s = S.newSave();
  s.money = 0;
  s.toRedeem.push(buildTicket(1, 100, 100, Math.random));
  assert.equal(S.isBroke(s), false);
});
test('切換機率會換掉架上的票，已付款的保留', () => {
  const s = S.newSave();
  S.takeFromShelf(s, 0); S.pay(s); S.takeFromShelf(s, 1);
  const paid = s.toScratch[0]!.serial, old = s.shelf[5]!.serial;
  S.setOdds(s, 'real');
  assert.equal(s.unpaid.length, 0);
  assert.equal(s.toScratch[0]!.serial, paid);
  assert.ok(s.shelf.every((t) => t && t.serial > old));
});
test('六個架子各自是對應面額，混買時金額正確', () => {
  const s = S.newSave();
  s.shelf.forEach((t, i) => assert.equal(t!.price, S.slotPrice(i)));
  for (const slot of [0, 12, 24, 36]) assert.ok(S.takeFromShelf(s, slot).ok);
  assert.equal(S.unpaidTotal(s), 1100);
  assert.equal(S.pay(s), 1100);
  assert.equal(s.money, 3900);
  assert.ok(S.takeFromShelf(s, 60).ok);
  assert.equal(S.takeFromShelf(s, 61).ok, false, '2000 + 2000 超過餘額');
  assert.ok(S.takeFromShelf(s, 48).ok);
});
test('圖鑑與頭獎紀錄', () => {
  const s = S.newSave();
  s.toScratch = [buildTicket(1, 2000, 20_000_000, Math.random)];
  S.finishScratch(s);
  assert.deepEqual(s.stats.byPrice[2000], { scratched: 1, best: 0 }, '對獎前不透露金額');
  S.redeem(s);
  assert.deepEqual(s.stats.byPrice[2000], { scratched: 1, best: 20_000_000 });
  assert.equal(s.stats.jackpots, 1);
  assert.ok(A.unlock(s).some((a) => a.id === 'top'));
});
test('第一版存檔可以升級，金額與已買的票都保留', () => {
  const old = { serial: 5, price: 100, prize: 200, rounds: [{ mine: 9, foe: 2, prize: 200 }, { mine: 1, foe: 3, prize: 500 }] };
  const d = S.upgrade({
    version: 1, money: 1234, nextSerial: 20, shelf: [old, ...Array(11).fill(null)], unpaid: [], toScratch: [old], toRedeem: [], cansInBag: 0, cansOnFloor: [], achievements: ['first'],
    stats: { spent: 300, won: 0, best: 200, bought: 3, scratched: 2, winners: 1, recycled: 0 }, settings: { odds: 'fun', volume: 0.5, sensitivity: 1, night: false },
  })!;
  assert.equal(d.money, 1234);
  assert.equal(evaluate(d.toScratch[0]!), 200);
  S.restock(d);
  assert.ok(d.shelf.length === S.SHELF_SLOTS && d.shelf.every(Boolean));
  assert.equal(S.upgrade({ version: 9 }), null);
});
test('多張中獎的票逐張兌換', () => {
  const s = S.newSave();
  s.toRedeem = [100, 500].map((p, i) => buildTicket(i + 1, 100, p, Math.random));
  assert.equal(S.redeem(s), 100);
  assert.equal(s.toRedeem.length, 1);
  assert.equal(S.redeem(s), 500);
  assert.equal(s.money, 5600);
});
test('沒中的票留在手上，可以丟一張、丟全部或還給店員', () => {
  const s = S.newSave();
  s.toScratch = [1, 2, 3].map((n) => buildTicket(n, 100, 0, Math.random));
  const [a] = [S.finishScratch(s)!, S.finishScratch(s)!, S.finishScratch(s)!];
  assert.equal(s.losers.length, 3);
  assert.equal(s.stats.bestLoseStreak, 3);
  assert.equal(S.dropLosers(s, 'trashed', a), 1);
  assert.equal(S.dropLosers(s, 'returned'), 2);
  assert.equal(S.dropLosers(s, 'returned'), 0);
  assert.deepEqual([s.losers.length, s.stats.trashed, s.stats.returned, s.money], [0, 1, 2, 5000]);
});
test('成就：編號不重複、達成才能領、只能領一次', () => {
  assert.equal(new Set(A.ACHIEVEMENTS.map((a) => a.id)).size, A.ACHIEVEMENTS.length);
  const s = S.newSave();
  assert.equal(A.unlock(s).length, 0, '新遊戲不會自動達成任何成就');
  assert.equal(A.claim(s, 'first'), 0);
  s.toScratch = [buildTicket(1, 100, 100, Math.random)];
  S.finishScratch(s);
  assert.deepEqual(A.unlock(s).map((a) => a.id), ['first'], '中獎成就要等對完獎');
  S.redeem(s);
  assert.deepEqual(A.unlock(s).map((a) => a.id), ['win']);
  assert.equal(A.unlock(s).length, 0);
  assert.equal(A.claim(s, 'first'), 100);
  assert.equal(A.claim(s, 'first'), 0);
  assert.equal(s.money, 5200);
  assert.deepEqual(A.claimable(s).map((a) => a.id), ['win']);
  const ten = A.ACHIEVEMENTS.find((a) => a.id === 'ten')!;
  assert.deepEqual(A.progress(s, ten), { ratio: 0.1, text: '1 / 10' });
});
test('第二版存檔升級後，已達成的成就可以補領', () => {
  const { losers, claimed, ...old } = S.newSave() as any;
  const { spent, won, best, bought, scratched, winners, recycled, byPrice, jackpots } = old.stats;
  const d = S.upgrade({ ...old, version: 2, money: 7000, achievements: ['first'], stats: { spent, won, best, bought, scratched, winners, recycled, byPrice, jackpots } })!;
  assert.equal(d.stats.maxMoney, 7000);
  assert.equal(d.stats.petted, 0);
  assert.equal(A.claim(d, 'first'), 100);
});
test('可以指定兌換某一張；連中三元等全部對完才公布', () => {
  const s = S.newSave();
  s.toScratch = [500, 100, 200].map((p, i) => buildTicket(i + 1, 100, p, Math.random));
  for (let i = 0; i < 3; i++) S.finishScratch(s);
  const has = () => A.unlock(s).some((a) => a.id === 'streak3');
  assert.equal(S.redeem(s, s.toRedeem[1]), 100);
  assert.equal(has(), false);
  assert.equal(S.redeem(s), 500); assert.equal(S.redeem(s), 200);
  assert.ok(has());
  assert.deepEqual([s.stats.winners, s.stats.best, s.money], [3, 500, 5800]);
});
test('第三版存檔升級後，還沒對的票不會重複計入中獎紀錄', () => {
  const s = S.newSave() as any;
  s.version = 3; s.toRedeem = [buildTicket(1, 100, 200, Math.random)]; s.stats.winners = 4;
  const d = S.upgrade(s)!;
  assert.equal(d.stats.winners, 3);
  S.redeem(d);
  assert.equal(d.stats.winners, 4);
});
