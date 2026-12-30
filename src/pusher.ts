/** 推幣機規則：金幣從左右兩支擺動的投幣桿掉到推板上，被推到下層檯面，再互相推擠、堆疊。從前緣掉下來的歸玩家，掉進側溝的大部分存起來蓋幣塔。不依賴畫面。 */
import type { Rng } from './economy.ts';

/** 投一枚的價錢 */
export const COIN_PRICE = 10;
/** worth 是掉下來能拿多少錢，chance 是投幣時變成它的機率，r 是半徑（公尺） */
export const KINDS = [
  { id: 'coin', name: '金幣', worth: 10, chance: 0.98, r: 0.036 },
  { id: 'lucky', name: '招財幣', worth: 50, chance: 0.018, r: 0.04 },
  { id: 'fish', name: '鯛魚燒', worth: 200, chance: 0.002, r: 0.05 },
] as const;
/** 幣塔也當成一枚很大的金幣來推；倒下時全部歸玩家 */
export const TOWER = 3, TOWER_COINS = 20, TOWER_R = 0.08;
/** 掉進側溝的金幣，有多少比例存進幣塔計量表 */
export const SAVED = 0.65;

/** 檯面半寬；z 從後牆的 0 往前到前緣 EDGE，過了 GATE 兩側就沒有護欄 */
export const HALF_W = 0.42, EDGE = 0.62, GATE = 0.31;
const MID = 0.225, SWING = 0.085, PERIOD = 3.2;
export const STEP = 1 / 60;
/** 金幣最多疊到第幾層（最底下是 0） */
export const MAX_LEVEL = 4;

/** 左、右投幣桿：各自以不同的節奏擺動，金幣掉在桿子指著的地方 */
export type Side = 0 | 1;
export const LANE = 0.06, ARM_X = 0.25;
const ARM_SWING = 0.13, ARM_PERIOD = [2.6, 3.1] as const;
/** 在桿子裡滾下來、從桿子落到推板、幣塔升起的秒數 */
export const ROLL = 0.16, FALL = 0.22, RISE = 1.1;
/** 桿子現在擺到哪裡，-1（最左）到 1（最右） */
export const armAt = (t: number, side: Side) => Math.sin((t / ARM_PERIOD[side]) * Math.PI * 2 + side * 1.6);
/** 這時候離開桿子的金幣會掉在哪個 x */
export const aimAt = (t: number, side: Side) => (side ? ARM_X : -ARM_X) + ARM_SWING * armAt(t, side);

export interface Coin {
  x: number; z: number; /** 在上層推板 */ up: boolean; kind: number; /** 還在投幣桿裡、掉落中或升起中的秒數 */ air: number;
  /** 疊在第幾層 */ level: number;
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
/** 從左（0）或右（1）的桿子投一枚，掉在桿子這時候指著的地方 */
export function drop(b: Bed, side: Side, kind: number, rng: Rng = Math.random) {
  const r = KINDS[kind]!.r, x = aimAt(b.t + ROLL, side) + (rng() - 0.5) * 0.012;
  b.coins.push({ x: Math.max(r - HALF_W, Math.min(HALF_W - r, x)), z: LANE + (rng() - 0.5) * 0.016, up: true, kind, air: ROLL + FALL, level: 0 });
}
const build = (b: Bed) => { b.coins.push({ x: 0, z: 0.4, up: false, kind: TOWER, air: RISE, level: 0 }); };

/** 底下這些金幣撐不撐得住：重心壓在一枚上面，或是被兩側的金幣架著 */
function supported(c: Coin, below: Coin[]): boolean {
  const r = radius(c), px: number[] = [], pz: number[] = [];
  for (const q of below) {
    if (q === c || q.kind === TOWER) continue;
    const dx = q.x - c.x, dz = q.z - c.z, rq = radius(q), sq = dx * dx + dz * dz;
    if (sq >= ((r + rq) * 0.88) ** 2) continue;
    if (sq < rq * rq) return true;
    const d = Math.sqrt(sq);
    for (let i = 0; i < px.length; i++) if (px[i]! * dx + pz[i]! * dz < -0.3 * d) return true;
    px.push(dx / d); pz.push(dz / d);
  }
  return false;
}
const layer = (all: Coin[], up: boolean, level: number) => all.filter((c) => c.up === up && c.level === level && !c.air && c.kind !== TOWER);
/** 落在這裡會停在第幾層 */
export function landing(c: Coin, all: Coin[]): number {
  for (let l = MAX_LEVEL; l > 0; l--) if (supported(c, layer(all, c.up, l - 1))) return l;
  return 0;
}

/** 同一層的金幣互相推開，並擋在牆和護欄裡面；back 是後面那道牆的 z */
function spread(row: Coin[], up: boolean, back: number) {
  row.sort((p, q) => p.z - q.z);
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < row.length; i++) {
      const a = row[i]!, ra = radius(a);
      for (let j = i + 1; j < row.length; j++) {
        const c = row[j]!, dz = c.z - a.z;
        if (dz > 0.14) break;
        const dx = c.x - a.x;
        if (dx > 0.14 || dx < -0.14 || dz < -0.14) continue;
        const heavy = a.kind === TOWER ? 0 : c.kind === TOWER ? 1 : 0.5, reach = (ra + radius(c)) * (heavy === 0.5 ? 0.95 : 0.97);
        const sq = dx * dx + dz * dz;
        if (sq >= reach * reach) continue;
        // 擠在一起的慢慢滑開，不會瞬間彈飛；幣塔很重，只被推動一點點
        const d = Math.sqrt(sq), push = Math.min(reach - d, 0.006), ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0, share = heavy === 0.5 ? 0.5 : heavy ? 0.8 : 0.2;
        a.x -= ux * push * share; a.z -= uz * push * share; c.x += ux * push * (1 - share); c.z += uz * push * (1 - share);
      }
    }
    for (const c of row) {
      const r = radius(c);
      if (c.z < back + r) c.z = Math.min(back + r, c.z + 0.006);
      if (c.kind === TOWER) c.x = Math.max(-0.2, Math.min(0.2, c.x));
      else if (up || c.z < GATE) c.x = Math.max(r - HALF_W, Math.min(HALF_W - r, c.x));
    }
  }
}

export interface Fallen { won: Coin[]; lost: Coin[]; /** 這一步有幣塔倒下 */ toppled: Coin | null; /** 這一步蓋起新的幣塔 */ built: boolean }
/** 前進一小步（STEP 秒），回傳這一步掉下去的金幣 */
export function step(b: Bed): Fallen {
  const was = shelfAt(b.t), now = shelfAt((b.t += STEP)), all = b.coins;
  for (const c of all) if (c.air > 0) {
    c.air = Math.max(0, c.air - STEP);
    if (!c.air && c.kind !== TOWER) c.level = landing(c, all);
  }
  const tower = all.find((c) => c.kind === TOWER);
  for (const up of [true, false]) {
    let below: Coin[] = [], from: number[] = [];
    for (let l = 0; l <= MAX_LEVEL; l++) {
      const row = layer(all, up, l);
      if (!row.length) { below = []; from = []; continue; }
      const start = row.flatMap((c) => [c.x, c.z]), order = row.slice();
      if (l) {
        // 疊在上面的跟著底下撐著它的金幣一起走
        for (const c of row) {
          let n = 0, mx = 0, mz = 0;
          for (let i = 0; i < below.length; i++) {
            const q = below[i]!, dx = q.x - c.x, dz = q.z - c.z, near = radius(c) + radius(q);
            if (dx * dx + dz * dz < near * near * 0.77) { n++; mx += q.x - from[i * 2]!; mz += q.z - from[i * 2 + 1]!; }
          }
          if (n) { c.x += mx / n; c.z += mz / n; }
        }
      } else if (up) for (const c of row) c.z += now - was;
      if (!up && tower) row.push(tower);
      spread(row, up, up ? 0 : now);
      // 底下空了就掉一層
      if (l) for (const c of order) if (!supported(c, below)) c.level--;
      below = order; from = start;
    }
  }
  const won: Coin[] = [], lost: Coin[] = [];
  let toppled: Coin | null = null, built = false;
  b.coins = all.filter((c) => {
    if (c.air) return true;
    if (c.kind === TOWER) { if (c.z > EDGE - 0.035) { toppled = c; return false; } return true; }
    if (c.up) { if (c.z > now + radius(c) * 0.3) { c.up = false; c.level = 0; c.air = 0.13; } return true; }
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
  const lay = (x: number, z: number, up: boolean) => { const c: Coin = { x: x + (rng() - 0.5) * 0.02, z: z + (rng() - 0.5) * 0.02, up, kind: 0, air: 0, level: 0 }; c.level = landing(c, b.coins); b.coins.push(c); };
  for (let row = 0; row < 7; row++) for (let i = 0; i < 11; i++) {
    const up = row < 2, z = up ? 0.04 + row * 0.07 : 0.27 + (row - 2) * 0.07, x = (i - 5) * 0.074;
    if (up || Math.hypot(x, z - 0.4) >= 0.12) lay(x, z, up);
  }
  // 上面再撒一些，讓它們疊起來
  for (let i = 0; i < 34; i++) { const x = (rng() - 0.5) * 0.7, z = 0.3 + rng() * 0.26; if (Math.hypot(x, z - 0.4) >= 0.12) lay(x, z, false); }
  for (let i = 0; i < 3; i++) b.coins[24 + Math.floor(rng() * 40)]!.kind = 1;
  b.coins[26 + Math.floor(rng() * 20)]!.kind = 2;
  for (let i = 0; i < 14; i++) { if (i < 8) drop(b, i % 2 ? 1 : 0, 0, rng); for (let k = 0; k < 40; k++) step(b); }
  b.meter = 0;
  return b;
}
