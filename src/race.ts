/** 賽狗規則：六隻小狗、當天狀態、勝率與賠率、名次，以及賽跑途中的位置。不依賴畫面。 */
import type { Rng } from './economy.ts';

/** power 是平常的實力；color 是背心顏色 */
export const DOGS = [
  { name: '紅豆', kind: '柴犬', coat: 'shiba', power: 1.25, color: '#d8473a' },
  { name: '奶茶', kind: '米格魯', coat: 'beagle', power: 1.1, color: '#3f7fc4' },
  { name: '豆花', kind: '白狗', coat: 'cloud', power: 1, color: '#3f9a63' },
  { name: '墨魚', kind: '黑狗', coat: 'ink', power: 0.9, color: '#e9b233' },
  { name: '芝麻', kind: '大麥町', coat: 'spot', power: 0.75, color: '#8a5cb8' },
  { name: '花生', kind: '臘腸狗', coat: 'peanut', power: 0.6, color: '#e5803a' },
] as const;
/** 當天狀態：mult 乘上實力，chance 是出現的機會 */
export const SHAPES = [
  { name: '精神飽滿', face: '★★★', mult: 1.7, chance: 0.2 },
  { name: '狀態不錯', face: '★★', mult: 1.2, chance: 0.3 },
  { name: '普普通通', face: '★', mult: 0.85, chance: 0.3 },
  { name: '還沒睡醒', face: '☆', mult: 0.55, chance: 0.2 },
] as const;
export const RACE_BETS = [100, 500, 1_000, 5_000, 10_000] as const;
/** 長期拿回的比例 */
export const RACE_RETURN = 0.9;
/** 賠率到這個數字以上算冷門 */
export const UPSET_ODDS = 8;

export interface RaceTicket {
  dog: number;
  bet: number;
  /** 名次：依序是第一名到第六名的狗。下注時就決定並存檔，重新整理也不會變 */
  order: number[];
  seed: number;
}
export interface Race {
  no: number;
  shapes: number[];
  /** 已經付錢、還沒看完的比賽 */
  ticket: RaceTicket | null;
}

const pickBy = (weights: number[], rng: Rng) => {
  let x = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]!) < 0) return i;
  return weights.length - 1;
};
export const newRace = (no: number, rng: Rng = Math.random): Race =>
  ({ no, shapes: DOGS.map(() => pickBy(SHAPES.map((s) => s.chance), rng)), ticket: null });

const weights = (r: Race) => DOGS.map((d, i) => d.power * SHAPES[r.shapes[i]!]!.mult);
export function winChances(r: Race): number[] {
  const w = weights(r), sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}
/** 賠率含本金，取到小數一位：押 100 元、賠率 4.5，押中拿回 450 元 */
export const raceOdds = (r: Race) => winChances(r).map((p) => Math.round((RACE_RETURN / p) * 10) / 10);

/** 依實力抽出第一名，再從剩下的抽第二名，以此類推 */
export function drawOrder(r: Race, rng: Rng = Math.random): number[] {
  const w = weights(r), order: number[] = [];
  while (order.length < w.length) { const i = pickBy(w, rng); order.push(i); w[i] = 0; }
  return order;
}
export const racePayout = (r: Race) =>
  r.ticket && r.ticket.order[0] === r.ticket.dog ? Math.round(r.ticket.bet * raceOdds(r)[r.ticket.dog]!) : 0;

// ---------- 賽跑過程 ----------
/** 第一名跑完的秒數；加上倒數和其他狗進終點，一場約 20 秒 */
export const RUN_TIME = 16.5;
export interface Runner { finish: number; /** t 秒時跑了全程的多少，超過 1 是衝過終點後慢下來 */ at: (t: number) => number }

function seeded(seed: number): Rng {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
/** 途中會互相超前，但衝線順序一定符合名次。同樣的 ticket 每次跑起來都一樣 */
export function runners(ticket: RaceTicket): Runner[] {
  const rng = seeded(ticket.seed), out: Runner[] = [];
  let finish = RUN_TIME;
  for (const dog of ticket.order) {
    const f = finish, k = [0.032, 0.024, 0.014].map((a) => a * (rng() * 2 - 1));
    finish += 0.14 + rng() * 0.36;
    const path = (u: number) => k.reduce((s, a, i) => s + a * Math.sin((i + 1) * Math.PI * u), u);
    // 衝線那一刻的速度，之後慢慢停下
    const v = k.reduce((s, a, i) => s + a * (i + 1) * Math.PI * (i % 2 ? 1 : -1), 1) / f;
    out[dog] = { finish: f, at: (t) => t <= 0 ? 0 : t < f ? path(t / f) : 1 + v * 0.8 * (1 - Math.exp(-(t - f) / 0.8)) };
  }
  return out;
}
