/** 機率、獎金與出票邏輯。這個檔案不依賴畫面，可以單獨測試。 */
export type OddsMode = 'fun' | 'real';
export type Rng = () => number;
export interface Tier { prize: number; chance: number }

/** 票面上的每一個小遊戲；各自獨立對獎，最多中一個獎 */
export type Game =
  /** 您的數字大於對手就得獎 */
  | { kind: 'beat'; mine: number; foe: number; prize: number }
  /** 3×3 盤面，指定符號連成一線就得獎 */
  | { kind: 'line'; target: number; grid: number[]; prize: number }
  /** 刮出 need 個相同金額，即得該金額 */
  | { kind: 'same'; need: number; amounts: number[] }
  /** 您的號碼（或符號）對中幸運號碼，即得對應獎金 */
  | { kind: 'match'; symbols: boolean; lucky: number[]; yours: { n: number; prize: number }[] }
  /** 3 個相同符號 */
  | { kind: 'triple'; symbols: number[]; prize: number }
  /** 直接刮出金額，0 表示沒中 */
  | { kind: 'instant'; amount: number }
  /** 18 個號碼對寶藏號碼，依對中個數給獎 */
  | { kind: 'treasure'; board: number[]; yours: number[] };

export interface Ticket {
  serial: number;
  price: number;
  /** 整張票的總獎金，上架時就決定了 */
  prize: number;
  games: Game[];
}

type Spec =
  | { kind: 'beat' | 'triple' | 'instant' | 'treasure' }
  | { kind: 'line'; target: number }
  | { kind: 'same'; need: number; cells: number }
  | { kind: 'match'; lucky: number; yours: number; symbols?: boolean };

interface Product { name: string; winRate: number; counts: [prize: number, count: number][]; games: Spec[] }

const three = { kind: 'same', need: 3, cells: 6 } as const;
const two = { kind: 'same', need: 2, cells: 3 } as const;
const numbers = { kind: 'match', lucky: 2, yours: 6 } as const;

/**
 * 各獎項張數與總中獎率取自台灣彩券 2026 年公開資料（經媒體整理），
 * 發行總張數以「中獎張數合計 ÷ 總中獎率」回推。票名與圖樣為遊戲原創。
 */
export const PRODUCTS: Record<number, Product> = {
  // 參考「推金幣」
  100: {
    name: '貓掌推金幣', winRate: 0.3, games: Array.from({ length: 5 }, () => ({ kind: 'beat' as const })),
    counts: [[500_000, 8], [50_000, 32], [5_000, 404], [3_000, 1_650], [2_000, 3_256], [1_000, 5_982], [800, 11_388], [500, 326_525], [200, 985_720], [100, 1_112_663]],
  },
  // 參考「好運連發」
  200: {
    name: '喵喵連線', winRate: 0.36, games: [0, 0, 1, 1].map((target) => ({ kind: 'line' as const, target })),
    counts: [[2_000_000, 7], [50_000, 25], [10_000, 266], [5_000, 2_963], [2_000, 26_861], [1_500, 88_924], [1_000, 178_477], [500, 172_385], [300, 701_348], [200, 1_503_851]],
  },
  // 參考「海底大尋寶」
  300: {
    name: '海底撈魚', winRate: 0.36, games: [{ kind: 'treasure' }],
    counts: [[3_000_000, 5], [100_000, 43], [10_000, 59], [5_000, 2_638], [2_000, 28_570], [1_500, 75_546], [1_000, 715_513], [600, 381_085], [500, 792_295], [300, 1_676_045]],
  },
  // 參考「金馬獎」：張張有獎
  500: {
    name: '金喵獎', winRate: 1, games: [two, three, { kind: 'instant' }, numbers, { kind: 'triple' }],
    counts: [[3_000_000, 14], [50_000, 50], [10_000, 150], [5_000, 3_746], [2_000, 46_500], [1_500, 84_000], [1_000, 705_390], [800, 90_000], [600, 153_000], [500, 1_800_000], [300, 57_000], [200, 240_000], [100, 4_320_150]],
  },
  // 參考「1200 萬大吉利」
  1000: {
    name: '大喵大利', winRate: 0.7, games: [numbers, numbers, numbers, three, { kind: 'triple' }, { kind: 'triple' }, { kind: 'triple' }],
    counts: [[12_000_000, 8], [1_000_000, 200], [100_000, 700], [50_000, 608], [10_000, 3_800], [5_000, 76_000], [2_000, 840_940], [1_500, 577_600], [1_200, 311_600], [1_000, 1_748_000], [500, 3_090_920]],
  },
  // 參考「2000 萬超級紅包」
  2000: {
    name: '超級貓紅包', winRate: 0.6933,
    games: [three, numbers, { kind: 'instant' }, three, { kind: 'beat' }, { kind: 'beat' }, { kind: 'beat' }, two, { kind: 'match', lucky: 1, yours: 4, symbols: true }, { kind: 'instant' }],
    counts: [[20_000_000, 10], [1_000_000, 1_200], [100_000, 5_474], [30_000, 4_830], [10_000, 63_710], [5_000, 1_108_370], [2_000, 2_189_140], [1_000, 4_600_000]],
  },
};
export const PRICES = [100, 200, 300, 500, 1000, 2000] as const;
export const MIN_PRICE = 100;
export const topPrize = (price: number) => PRODUCTS[price]!.counts[0]![0];

const FUN_RETURN = 0.93;
const sum = (t: Tier[], price: number) => t.reduce((s, x) => s + x.chance * x.prize, 0) / price;

function realTiers(price: number): Tier[] {
  const p = PRODUCTS[price]!, issued = p.counts.reduce((s, [, c]) => s + c, 0) / p.winRate;
  return p.counts.map(([prize, count]) => ({ prize, chance: count / issued }));
}

/**
 * 歡樂機率：把「高於票價」的獎項等比例調高，直到平均回收達到 93%。
 * 若總機率超過 100%（張張有獎的票），多出來的從最小獎項扣掉。
 */
function funTiers(price: number): Tier[] {
  const real = realTiers(price);
  const boost = (k: number) => {
    const t = real.map((x) => ({ prize: x.prize, chance: x.chance * (x.prize > price ? k : 1) }));
    let extra = t.reduce((s, x) => s + x.chance, 0) - 1;
    for (let i = t.length - 1; i >= 0 && extra > 0; i--) {
      const cut = Math.min(extra, t[i]!.chance);
      t[i]!.chance -= cut; extra -= cut;
    }
    return t;
  };
  let lo = 1, hi = 6;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (sum(boost(m), price) < FUN_RETURN) lo = m; else hi = m; }
  return boost(lo);
}

export const TIERS: Record<OddsMode, Record<number, Tier[]>> = {
  real: Object.fromEntries(PRICES.map((p) => [p, realTiers(p)])),
  fun: Object.fromEntries(PRICES.map((p) => [p, funTiers(p)])),
};
export const winRate = (mode: OddsMode, price: number) => TIERS[mode][price]!.reduce((s, t) => s + t.chance, 0);
/** 平均每花 1 元拿回多少元 */
export const returnRate = (mode: OddsMode, price: number) => sum(TIERS[mode][price]!, price);

export function drawPrize(mode: OddsMode, price: number, rng: Rng): number {
  const tiers = TIERS[mode][price]!;
  let r = rng();
  for (const t of tiers) {
    if (r < t.chance) return t.prize;
    r -= t.chance;
  }
  // 張張有獎的票，浮點誤差不能變成沒中
  return PRODUCTS[price]!.winRate === 1 ? tiers.at(-1)!.prize : 0;
}

// ---------- 出票 ----------
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng() * a.length)]!;
export function shuffle<T>(rng: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(rng, 0, i);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

export const SYMBOLS = 6;
export const TREASURE_MIN = 5;
const TREASURE_POOL = 45, TREASURE_BOARD = 20, TREASURE_YOURS = 18;
/** 對中 5 個是最小獎，每多 1 個升一級 */
export const TREASURE_TABLE = [...PRODUCTS[300]!.counts].reverse().map(([prize], i) => ({ hits: TREASURE_MIN + i, prize }));

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const hasLine = (grid: number[], target: number) => LINES.some((l) => l.every((i) => grid[i] === target));

/** 把總獎金拆成幾個小遊戲分別中獎，讓同金額的票也長得不一樣 */
function split(rng: Rng, total: number, slots: number, amounts: number[]): number[] {
  if (!total) return [];
  const min = Math.min(...amounts);
  if (slots > 1 && rng() > 0.45) for (let tries = 0; tries < 30; tries++) {
    const k = int(rng, 2, Math.min(4, slots)), parts: number[] = [];
    let left = total;
    while (parts.length < k - 1) {
      const ok = amounts.filter((a) => a <= left - min * (k - 1 - parts.length));
      if (!ok.length) break;
      const a = pick(rng, ok); parts.push(a); left -= a;
    }
    if (parts.length === k - 1 && amounts.includes(left)) return [...parts, left];
  }
  return [total];
}

/** 湊出 n 個金額，任何金額都不會達到 need 次 */
function filler(rng: Rng, n: number, need: number, amounts: number[], ban = -1): number[] {
  const bag = shuffle(rng, amounts.filter((a) => a !== ban).flatMap((a) => Array<number>(need - 1).fill(a)));
  return bag.slice(0, n);
}

function makeGame(spec: Spec, prize: number, amounts: number[], rng: Rng): Game {
  const decoy = () => pick(rng, amounts);
  switch (spec.kind) {
    case 'beat': {
      const low = int(rng, 1, 18), high = int(rng, low + 1, 20);
      return prize ? { kind: 'beat', mine: high, foe: low, prize } : { kind: 'beat', mine: low, foe: high, prize: decoy() };
    }
    case 'line': {
      const others = range(SYMBOLS, 0).filter((s) => s !== spec.target);
      let grid: number[];
      do grid = Array.from({ length: 9 }, () => (rng() < 0.4 ? spec.target : pick(rng, others)));
      while (hasLine(grid, spec.target) !== prize > 0);
      return { kind: 'line', target: spec.target, grid, prize: prize || decoy() };
    }
    case 'same': {
      const amts = prize
        ? [...Array<number>(spec.need).fill(prize), ...filler(rng, spec.cells - spec.need, spec.need, amounts, prize)]
        : filler(rng, spec.cells, spec.need, amounts);
      return { kind: 'same', need: spec.need, amounts: shuffle(rng, amts) };
    }
    case 'match': {
      const pool = shuffle(rng, spec.symbols ? range(SYMBOLS, 0) : range(40));
      const lucky = pool.splice(0, spec.lucky);
      const yours = Array.from({ length: spec.yours }, () => ({ n: pool.pop()!, prize: decoy() }));
      if (prize) yours[int(rng, 0, yours.length - 1)] = { n: pick(rng, lucky), prize };
      return { kind: 'match', symbols: !!spec.symbols, lucky, yours };
    }
    case 'triple': {
      const a = int(rng, 0, SYMBOLS - 1);
      if (prize) return { kind: 'triple', symbols: [a, a, a], prize };
      const b = (a + int(rng, 1, SYMBOLS - 1)) % SYMBOLS;
      return { kind: 'triple', symbols: shuffle(rng, [a, b, rng() < 0.6 ? a : int(rng, 0, SYMBOLS - 1)]), prize: decoy() };
    }
    case 'instant': return { kind: 'instant', amount: prize };
    case 'treasure': {
      const hits = prize ? TREASURE_TABLE.find((t) => t.prize === prize)!.hits : pick(rng, [1, 2, 3, 3, 4, 4, 4]);
      const pool = shuffle(rng, range(TREASURE_POOL)), board = pool.slice(0, TREASURE_BOARD), rest = pool.slice(TREASURE_BOARD);
      const yours = [...board.slice(0, hits), ...rest.slice(0, TREASURE_YOURS - hits)];
      return { kind: 'treasure', board: [...board].sort((a, b) => a - b), yours: shuffle(rng, yours) };
    }
  }
}

export function buildTicket(serial: number, price: number, prize: number, rng: Rng): Ticket {
  const p = PRODUCTS[price]!, amounts = p.counts.map(([a]) => a);
  const wins = split(rng, prize, p.games.length, amounts);
  const slots = shuffle(rng, p.games.map((_, i) => wins[i] ?? 0));
  return { serial, price, prize, games: p.games.map((g, i) => makeGame(g, slots[i]!, amounts, rng)) };
}
export const createTicket = (serial: number, price: number, mode: OddsMode, rng: Rng = Math.random) =>
  buildTicket(serial, price, drawPrize(mode, price, rng), rng);

// ---------- 對獎：只看票面內容，不看內定獎金 ----------
export const treasureHits = (g: { board: number[]; yours: number[] }) => g.yours.filter((n) => g.board.includes(n)).length;
export function payout(g: Game): number {
  switch (g.kind) {
    case 'beat': return g.mine > g.foe ? g.prize : 0;
    case 'line': return hasLine(g.grid, g.target) ? g.prize : 0;
    case 'same': return g.amounts.find((a) => g.amounts.filter((b) => a === b).length >= g.need) ?? 0;
    case 'match': return g.yours.reduce((s, y) => s + (g.lucky.includes(y.n) ? y.prize : 0), 0);
    case 'triple': return g.symbols.every((s) => s === g.symbols[0]) ? g.prize : 0;
    case 'instant': return g.amount;
    case 'treasure': return TREASURE_TABLE.find((t) => t.hits === treasureHits(g))?.prize ?? 0;
  }
}
export const evaluate = (t: Ticket) => t.games.reduce((s, g) => s + payout(g), 0);

export type WinLevel = 'none' | 'small' | 'medium' | 'big' | 'jackpot';
/** 依「獎金是票價的幾倍」決定演出規模 */
export function winLevel(prize: number, price: number): WinLevel {
  if (prize <= 0) return 'none';
  if (prize >= topPrize(price)) return 'jackpot';
  if (prize >= price * 50) return 'big';
  return prize >= price * 5 ? 'medium' : 'small';
}

export const money = (n: number) => '$' + n.toLocaleString('en-US');
/** 較短的金額寫法，用在小格子：50萬、1200萬 */
export const shortMoney = (n: number) => (n >= 10_000 && n % 10_000 === 0 ? `${n / 10_000}萬` : n.toLocaleString('en-US'));
