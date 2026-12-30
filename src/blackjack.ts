/** 21 點規則：四副牌、每把重新洗牌，莊家 17 點停牌，Blackjack 賠 1.5 倍，可加倍、不可分牌。不依賴畫面。 */
import { shuffle, type Rng } from './economy.ts';

/** rank 1 是 A，11～13 是 J、Q、K；suit 依序是黑桃、紅心、方塊、梅花 */
export interface Card { rank: number; suit: number }
export type Result = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';
export interface Round {
  table: number;
  bet: number;
  player: Card[];
  /** 第二張是蓋著的 */
  dealer: Card[];
  /** 接下來會發的牌：先洗好並存檔，重新整理也換不了牌 */
  shoe: Card[];
  result: Result | null;
  /** 結束後拿回的錢，含本金 */
  payout: number;
}

export const TABLES = [
  { dealer: '小花', coat: 'calico', bets: [100, 200, 500, 1_000] },
  { dealer: '阿賓', coat: 'tuxedo', bets: [500, 1_000, 2_000, 5_000] },
  { dealer: '藍莓', coat: 'gray', bets: [2_000, 5_000, 10_000, 20_000] },
] as const;

export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, ace = false;
  for (const c of cards) { total += Math.min(10, c.rank); ace ||= c.rank === 1; }
  return ace && total <= 11 ? { total: total + 10, soft: true } : { total, soft: false };
}
const natural = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;

export function deal(table: number, bet: number, rng: Rng = Math.random): Round {
  const deck = shuffle(rng, Array.from({ length: 208 }, (_, i): Card => ({ rank: (i % 13) + 1, suit: Math.floor(i / 13) % 4 })));
  return start(table, bet, deck.slice(0, 40));
}
/** 依固定的牌序開局 */
export function start(table: number, bet: number, shoe: Card[]): Round {
  const [a, b, c, d] = shoe.splice(0, 4) as [Card, Card, Card, Card];
  const r: Round = { table, bet, player: [a, c], dealer: [b, d], shoe, result: null, payout: 0 };
  // 任何一方直接 21 點就立刻攤牌
  if (natural(r.player) || natural(r.dealer)) finish(r);
  return r;
}

function finish(r: Round) {
  const you = handValue(r.player).total;
  if (you > 21) r.result = 'bust';
  else if (natural(r.player)) r.result = natural(r.dealer) ? 'push' : 'blackjack';
  else if (natural(r.dealer)) r.result = 'lose';
  else {
    while (handValue(r.dealer).total < 17) r.dealer.push(r.shoe.shift()!);
    const foe = handValue(r.dealer).total;
    r.result = foe > 21 || you > foe ? 'win' : you === foe ? 'push' : 'lose';
  }
  r.payout = r.bet * { blackjack: 2.5, win: 2, push: 1, lose: 0, bust: 0 }[r.result];
}

export const canDouble = (r: Round) => !r.result && r.player.length === 2;
export function hit(r: Round) {
  if (r.result) return;
  r.player.push(r.shoe.shift()!);
  // 到 21 點就自動停牌
  if (handValue(r.player).total >= 21) finish(r);
}
export function stand(r: Round) { if (!r.result) finish(r); }
/** 注金加倍、只再拿一張 */
export function double(r: Round) {
  if (!canDouble(r)) return;
  r.bet *= 2;
  r.player.push(r.shoe.shift()!);
  finish(r);
}
