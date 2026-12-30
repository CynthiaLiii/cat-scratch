/** 拉霸規則：六種圖案、賠率與抽獎。三個一樣就贏，不依賴畫面。 */
import type { Rng } from './economy.ts';

/** mult 是含本金的倍數，chance 是三個一樣的機率 */
export const SYMBOLS = [
  { id: 'cat', name: '貓咪', mult: 100, chance: 0.001 },
  { id: 'bell', name: '鈴鐺', mult: 30, chance: 0.004 },
  { id: 'fish', name: '小魚', mult: 10, chance: 0.015 },
  { id: 'milk', name: '牛奶', mult: 5, chance: 0.04 },
  { id: 'paw', name: '貓掌', mult: 3, chance: 0.07 },
  { id: 'yarn', name: '毛線', mult: 2, chance: 0.06 },
] as const;
export const SLOT_BETS = [50, 100, 500, 1_000, 2_000] as const;
/** 到這個倍數算大獎 */
export const SLOT_BIG = 30;

export type Faces = [number, number, number];
export interface Spin { bet: number; faces: Faces; mult: number; payout: number }

export function spin(bet: number, rng: Rng = Math.random): Spin {
  let r = rng();
  for (let i = 0; i < SYMBOLS.length; i++) {
    const { chance, mult } = SYMBOLS[i]!;
    if (r < chance) return { bet, faces: [i, i, i], mult, payout: bet * mult };
    r -= chance;
  }
  // 沒中：三格各自隨機，只排除三個一樣，不刻意做出「差一點」
  const any = () => Math.floor(rng() * SYMBOLS.length), faces: Faces = [any(), any(), any()];
  if (faces[0] === faces[1] && faces[1] === faces[2]) faces[2] = (faces[2] + 1 + Math.floor(rng() * (SYMBOLS.length - 1))) % SYMBOLS.length;
  return { bet, faces, mult: 0, payout: 0 };
}
