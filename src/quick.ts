/** 直接刮模式：只挑面額、刮開就兌獎，錢花完就結算。和店裡的錢、紀錄、成就完全分開。 */
import { createTicket, MIN_PRICE, PRICES, type OddsMode, type Rng, type Ticket } from './economy.ts';

export const QUICK_MONEY = 5_000;
const KEY = 'cat-scratch-quick';

export interface QuickGame {
  version: 1;
  money: number;
  /** 已付錢、還沒刮完的票 */
  ticket: Ticket | null;
  spent: number; won: number; scratched: number; winners: number;
  best: { prize: number; price: number } | null;
  /** 各面額刮了幾張 */
  byPrice: Record<number, number>;
}

export const newQuick = (): QuickGame => ({ version: 1, money: QUICK_MONEY, ticket: null, spent: 0, won: 0, scratched: 0, winners: 0, best: null, byPrice: {} });

/** 付錢拿一張新票；錢不夠或手上還有票時回傳 null */
export function buyQuick(q: QuickGame, price: number, odds: OddsMode, rng: Rng = Math.random): Ticket | null {
  if (q.ticket || q.money < price || !(PRICES as readonly number[]).includes(price)) return null;
  q.money -= price; q.spent += price;
  return (q.ticket = createTicket(q.scratched + 1, price, odds, rng));
}

/** 刮完立刻兌獎，回傳獎金 */
export function settleQuick(q: QuickGame): number {
  const t = q.ticket;
  if (!t) return 0;
  q.ticket = null;
  q.scratched++; q.byPrice[t.price] = (q.byPrice[t.price] ?? 0) + 1;
  if (t.prize > 0) {
    q.money += t.prize; q.won += t.prize; q.winners++;
    if (t.prize > (q.best?.prize ?? 0)) q.best = { prize: t.prize, price: t.price };
  }
  return t.prize;
}

/** 買不起任何一張，手上也沒有票 */
export const quickOver = (q: QuickGame) => !q.ticket && q.money < MIN_PRICE;

export function loadQuick(): QuickGame {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (d?.version === 1) return d;
  } catch { /* 壞掉的存檔就重新開始 */ }
  return newQuick();
}
export function persistQuick(q: QuickGame) {
  try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* 不能存檔也能玩 */ }
}
