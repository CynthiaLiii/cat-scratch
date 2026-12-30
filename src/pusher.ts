/** 推幣機規則：金幣從兩側滑進上層推板，被推到下層檯面，再互相推擠。從前緣掉下來的歸玩家，掉進側溝的有一半存起來蓋幣塔。不依賴畫面。 */
import type { Rng } from './economy.ts';

/** 投一枚的價錢 */
export const COIN_PRICE = 10;
/** worth 是掉下來能拿多少錢，chance 是投幣時變成它的機率，r 是半徑（公尺） */
export const KINDS = [
  { id: 'coin', name: '金幣', worth: 10, chance: 0.978, r: 0.036 },
  { id: 'lucky', name: '招財幣', worth: 50, chance: 0.02, r: 0.04 },
  { id: 'fish', name: '鯛魚燒', worth: 200, chance: 0.002, r: 0.05 },
] as const;
/** 幣塔也當成一枚很大的金幣來推；倒下時全部歸玩家 */
export const TOWER = 3, TOWER_COINS = 30, TOWER_R = 0.08;
/** 掉進側溝的金幣，有多少比例存進幣塔計量表 */
const SAVED = 0.5;

/** 檯面半寬；z 從後牆的 0 往前到前緣 EDGE，過了 GATE 兩側就沒有護欄 */
export const HALF_W = 0.42, EDGE = 0.62, GATE = 0.38;
/** 左、右滑道；金幣從這個 z 滑進來 */
export type Side = 0 | 1;
export const LANE = 0.05;
const MID = 0.225, SWING = 0.085, PERIOD = 3.2;
export const STEP = 1 / 60;
/** 在滑道裡滾下來的秒數、幣塔升起的秒數 */
export const ROLL = 0.32, RISE = 1.1;
/** 滑進來的速度，以及在空的推板上、在別的金幣上面的減速 */
const SPEED = 1.35, SMOOTH = 1.05, ROUGH = 3.1;

export interface Coin {
  x: number; z: number; /** 在上層推板 */ up: boolean; kind: number; /** 還在滑道裡、掉落中或升起中的秒數 */ air: number;
  /** 還在滑的速度；停下來就沒有 */ v?: number;
  /** 貼著推板滑，碰到別的金幣就會停；否則是滑在金幣堆上面 */ low?: boolean;
}
export interface Bed { coins: Coin[]; t: number; /** 幣塔計量表，存滿 TOWER_COINS 枚就蓋一座 */ meter: number }

/** 推板前緣的位置 */
export const shelfAt = (t: number) => MID + SWING * Math.sin((t / PERIOD) * Math.PI * 2);
export const radius = (c: Coin) => c.kind === TOWER ? TOWER_R : KINDS[c.kind]!.r;
export const hasTower = (b: Bed) => b.coins.some((c) => c.kind === TOWER);

export function drawKind(rng: Rng = Math.random): number {
  const r = rng();
  return r < KINDS[2].chance ? 2 : r < KINDS[2].chance + KINDS[1].chance ? 1 : 0;
}
/** 從左（0）或右（1）的滑道投一枚 */
export function drop(b: Bed, side: Side, kind: number, rng: Rng = Math.random) {
  const r = KINDS[kind]!.r, d = side ? -1 : 1;
  b.coins.push({ x: -d * (HALF_W - r), z: Math.max(r, LANE + (rng() - 0.5) * 0.016), up: true, kind, air: ROLL, v: d * SPEED * (0.93 + rng() * 0.14) });
}
const build = (b: Bed) => { b.coins.push({ x: 0, z: 0.4, up: false, kind: TOWER, air: RISE }); };

/** 滑行中的金幣前進一步：貼著推板時撞到別的就停，滑在金幣堆上時很快就慢下來 */
function slide(c: Coin, all: Coin[]) {
  const d = Math.sign(c.v!), r = radius(c);
  let hit: Coin | null = null;
  for (const q of all) {
    if (q === c || !q.up || (q.air && !q.v) || q.air > 0) continue;
    const dx = q.x - c.x, near = (r + radius(q)) * 0.9;
    if (dx * d > -r * 0.5 && dx * dx + (q.z - c.z) ** 2 < near * near) { hit = q; break; }
  }
  if (hit && c.low) {
    // 撞停，對方被頂開一點；兩枚都在滑就一起停在中間
    if (hit.v) { hit.v = 0; hit.low = false; } else hit.x += d * 0.012;
    c.v = 0;
  } else {
    if (!hit) c.low = true;
    c.x += c.v! * STEP;
    c.v = d * Math.max(0, Math.abs(c.v!) - (hit ? ROUGH : SMOOTH) * STEP);
    if (Math.abs(c.x) > HALF_W - r && c.x * d > 0) { c.x = d * (HALF_W - r); c.v = 0; }
  }
  if (!c.v) { delete c.v; delete c.low; }
}

export interface Fallen { won: Coin[]; lost: Coin[]; /** 這一步有幣塔倒下 */ toppled: Coin | null; /** 這一步蓋起新的幣塔 */ built: boolean }
/** 前進一小步（STEP 秒），回傳這一步掉下去的金幣 */
export function step(b: Bed): Fallen {
  const was = shelfAt(b.t), now = shelfAt((b.t += STEP)), all = b.coins;
  for (const c of all) {
    if (c.air > 0) c.air = Math.max(0, c.air - STEP);
    else if (c.v) slide(c, all);
    else if (c.up) c.z += now - was;
  }
  for (const up of [true, false]) {
    const row = all.filter((c) => c.up === up && !c.v && (!c.air || c.kind === TOWER)).sort((p, q) => p.z - q.z);
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < row.length; i++) {
        const a = row[i]!, ra = radius(a);
        for (let j = i + 1; j < row.length; j++) {
          const c = row[j]!, dz = c.z - a.z;
          if (dz > 0.14) break;
          const dx = c.x - a.x;
          if (dx > 0.14 || dx < -0.14 || dz < -0.14) continue;
          const heavy = a.kind === TOWER ? 0 : c.kind === TOWER ? 1 : 0.5, reach = (ra + radius(c)) * (heavy === 0.5 ? 0.92 : 0.97);
          const sq = dx * dx + dz * dz;
          if (sq >= reach * reach) continue;
          const d = Math.sqrt(sq);
          // 疊在一起的慢慢滑開，不會瞬間彈飛；幣塔很重，只被推動一點點
          const push = Math.min(reach - d, 0.006), ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0, share = heavy === 0.5 ? 0.5 : heavy ? 0.8 : 0.2;
          a.x -= ux * push * share; a.z -= uz * push * share; c.x += ux * push * (1 - share); c.z += uz * push * (1 - share);
        }
      }
      for (const c of row) {
        const r = radius(c), back = (up ? 0 : now) + r;
        if (c.z < back) c.z = Math.min(back, c.z + 0.006);
        if (c.kind === TOWER) c.x = Math.max(-0.2, Math.min(0.2, c.x));
        else if (up || c.z < GATE) c.x = Math.max(r - HALF_W, Math.min(HALF_W - r, c.x));
      }
    }
  }
  const won: Coin[] = [], lost: Coin[] = [];
  let toppled: Coin | null = null, built = false;
  b.coins = all.filter((c) => {
    if (c.air || c.v) return true;
    if (c.kind === TOWER) { if (c.z > EDGE - 0.035) { toppled = c; return false; } return true; }
    if (c.up) { if (c.z > now + radius(c) * 0.3) { c.up = false; c.air = 0.13; } return true; }
    if (c.z > EDGE) { won.push(c); return false; }
    if (Math.abs(c.x) > HALF_W) { lost.push(c); return false; }
    return true;
  });
  for (const c of lost) b.meter += (KINDS[c.kind]!.worth / COIN_PRICE) * SAVED;
  if (b.meter >= TOWER_COINS && !hasTower(b) && !toppled) { b.meter -= TOWER_COINS; build(b); built = true; }
  return { won, lost, toppled, built };
}

/** 開店時檯面上已經有的金幣和一座幣塔：先自動推幾趟，讓它們擠到定位 */
export function newBed(rng: Rng = Math.random): Bed {
  const b: Bed = { coins: [], t: 0, meter: 0 };
  build(b); b.coins[0]!.air = 0;
  for (let row = 0; row < 7; row++) for (let i = 0; i < 11; i++) {
    const up = row < 2, z = up ? 0.04 + row * 0.07 : 0.27 + (row - 2) * 0.07, x = (i - 5) * 0.074;
    if (!up && Math.hypot(x, z - 0.4) < 0.1) continue;
    b.coins.push({ x: x + (rng() - 0.5) * 0.02, z: z + (rng() - 0.5) * 0.02, up, kind: 0, air: 0 });
  }
  for (let i = 0; i < 3; i++) b.coins[24 + Math.floor(rng() * 40)]!.kind = 1;
  b.coins[26 + Math.floor(rng() * 20)]!.kind = 2;
  for (let i = 0; i < 22; i++) { if (i < 12) drop(b, i % 2 ? 1 : 0, 0, rng); for (let k = 0; k < 40; k++) step(b); }
  b.meter = 0;
  return b;
}
