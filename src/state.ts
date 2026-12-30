/** 遊戲狀態與規則：買票、刮票、兌獎、打工、成就、存檔。 */
import { createTicket, MIN_PRICE, type OddsMode, PRICES, type Ticket, topPrize } from './economy.ts';
import * as B from './blackjack.ts';
import * as R from './race.ts';
import * as L from './slots.ts';
import * as P from './pusher.ts';

export const START_MONEY = 5_000;
export const SLOTS_PER_RACK = 12;
export const SHELF_SLOTS = SLOTS_PER_RACK * PRICES.length;
/** 架位編號對應的面額：每 12 格一個架子 */
export const slotPrice = (slot: number) => PRICES[Math.floor(slot / SLOTS_PER_RACK)]!;
export const HAND_LIMIT = 5;
export const CANS_PER_SHIFT = 6;
/** 平常店裡最多同時有幾個空罐 */
export const IDLE_CANS = 2;
export const CAN_REWARD = 25;
/** 身上有這麼多錢，泡芙會主動邀你到門後 */
export const VIP_MONEY = 20_000;
/** 跟泡芙買娛樂室會員卡的價錢 */
export const CARD_PRICE = 3_000;
/** 追問那扇門幾次，泡芙才肯說出進去的辦法 */
export const ASK_LIMIT = 4;
/** 刮滿幾張算常客，泡芙會開門；刮到幾張先給提示 */
export const REGULAR = 10;
export const HINT_AT = 5;
const SAVE_KEY = 'cat-scratch-save';

export interface Stats {
  spent: number; won: number; best: number; bought: number; scratched: number; winners: number; recycled: number;
  /** 各面額的刮開張數與單張最大獎 */
  byPrice: Record<number, { scratched: number; best: number }>;
  jackpots: number;
  /** 單張獎金是票價的最高倍數 */
  bestRatio: number;
  winStreak: number; bestWinStreak: number; loseStreak: number; bestLoseStreak: number;
  nightScratched: number; maxMoney: number; rewards: number;
  trashed: number; returned: number; greeted: number; chatted: number; petted: number;
  /** 娛樂室：進門次數、21 點把數、贏的把數、連贏、Blackjack 次數、單把最高下注 */
  visits: number; hands: number; handWins: number; handStreak: number; bestHandStreak: number; blackjacks: number; maxBet: number;
  /** 賽狗：場數、押中次數、押中冷門狗的次數 */
  races: number; raceWins: number; upsets: number;
  /** 拉霸：次數、中獎次數、最高倍數 */
  spins: number; spinWins: number; spinBest: number;
  /** 推幣機：投了幾枚、拿回多少錢、推下幾個招財幣和鯛魚燒 */
  coins: number; coinWon: number; luckies: number; fishes: number; towers: number;
}

export interface SaveData {
  version: 4;
  money: number;
  nextSerial: number;
  /** null 代表被拿走、尚未補貨 */
  shelf: (Ticket | null)[];
  /** 拿在手上、還沒付錢；slot 記住原本的架位 */
  unpaid: { slot: number; ticket: Ticket }[];
  toScratch: Ticket[];
  /** 刮完且中獎、等待兌獎 */
  toRedeem: Ticket[];
  /** 刮完沒中、還拿在手上 */
  losers: Ticket[];
  cansInBag: number;
  /** 還在地上的罐子編號 */
  cansOnFloor: number[];
  /** 錢花光了，正在打工撿罐子 */
  shift: boolean;
  /** 店員旁邊那扇門：open 是可以進去；asked 是問過泡芙幾次；loaf、tiger 是聽過的線索；hinted 是給過門後有聲音的提示 */
  secret: { open: boolean; asked: number; loaf: boolean; tiger: boolean; hinted: boolean };
  /** 還沒玩完的一把 21 點，注金已經付了 */
  round: B.Round | null;
  /** 這一場賽狗；ticket 有東西代表已下注、還沒看完 */
  race: R.Race;
  /** 推幣機檯面上的金幣；第一次進娛樂室才擺好 */
  pusher: P.Bed | null;
  /** 已達成、已領獎的成就編號 */
  achievements: string[];
  claimed: string[];
  stats: Stats;
  settings: { odds: OddsMode; volume: number; sensitivity: number; night: boolean; /** 走路速度的倍率 */ walk: number };
}

const newStats = (): Stats => ({
  spent: 0, won: 0, best: 0, bought: 0, scratched: 0, winners: 0, recycled: 0, byPrice: {}, jackpots: 0,
  bestRatio: 0, winStreak: 0, bestWinStreak: 0, loseStreak: 0, bestLoseStreak: 0, nightScratched: 0, maxMoney: START_MONEY, rewards: 0,
  trashed: 0, returned: 0, greeted: 0, chatted: 0, petted: 0,
  visits: 0, hands: 0, handWins: 0, handStreak: 0, bestHandStreak: 0, blackjacks: 0, maxBet: 0,
  races: 0, raceWins: 0, upsets: 0,
  spins: 0, spinWins: 0, spinBest: 0,
  coins: 0, coinWon: 0, luckies: 0, fishes: 0, towers: 0,
});

const newSecret = (): SaveData['secret'] => ({ open: false, asked: 0, loaf: false, tiger: false, hinted: false });

export function newSave(odds: OddsMode = 'fun'): SaveData {
  const s: SaveData = {
    version: 4, money: START_MONEY, nextSerial: 1, shelf: Array(SHELF_SLOTS).fill(null),
    unpaid: [], toScratch: [], toRedeem: [], losers: [], cansInBag: 0, cansOnFloor: [], shift: false, achievements: [], claimed: [],
    secret: newSecret(), round: null, race: R.newRace(1), pusher: null,
    stats: newStats(),
    settings: { odds, volume: 0.6, sensitivity: 1, night: false, walk: 1 },
  };
  restock(s);
  // 開店時地上就有 1～2 個空罐
  for (let n = 1 + Math.floor(Math.random() * IDLE_CANS); n > 0; n--) dropCan(s);
  return s;
}

/** 補滿空架位；拿在手上未付款的票，架位會保留 */
export function restock(s: SaveData) {
  const reserved = new Set(s.unpaid.map((u) => u.slot));
  for (let i = 0; i < SHELF_SLOTS; i++)
    if (!s.shelf[i] && !reserved.has(i)) s.shelf[i] = createTicket(s.nextSerial++, slotPrice(i), s.settings.odds);
}

export function setOdds(s: SaveData, odds: OddsMode) {
  if (s.settings.odds === odds) return;
  s.settings.odds = odds;
  // 架上未賣出的票全部換成新機率；已付款的票不變
  returnAll(s);
  s.shelf.fill(null);
  restock(s);
}

export type Outcome = { ok: true } | { ok: false; why: string };
const no = (why: string): Outcome => ({ ok: false, why });

export const unpaidTotal = (s: SaveData) => s.unpaid.reduce((a, u) => a + u.ticket.price, 0);

export function takeFromShelf(s: SaveData, slot: number): Outcome {
  const t = s.shelf[slot];
  if (!t) return no('這格是空的');
  if (s.unpaid.length >= HAND_LIMIT) return no(`一次最多拿 ${HAND_LIMIT} 張，先去櫃台結帳吧`);
  if (s.money < unpaidTotal(s) + t.price) return no('錢不夠再拿一張了');
  s.shelf[slot] = null;
  s.unpaid.push({ slot, ticket: t });
  return { ok: true };
}

export function returnToShelf(s: SaveData, slot: number): boolean {
  const i = s.unpaid.findIndex((u) => u.slot === slot);
  if (i < 0) return false;
  s.shelf[slot] = s.unpaid.splice(i, 1)[0]!.ticket;
  return true;
}
export function returnAll(s: SaveData) {
  for (const u of s.unpaid) s.shelf[u.slot] = u.ticket;
  s.unpaid = [];
}

/** 結帳，回傳付了多少錢 */
export function pay(s: SaveData): number {
  const total = unpaidTotal(s);
  if (!total || s.money < total) return 0;
  s.money -= total;
  s.stats.spent += total;
  s.stats.bought += s.unpaid.length;
  s.toScratch.push(...s.unpaid.map((u) => u.ticket));
  s.unpaid = [];
  restock(s);
  return total;
}

/** 刮完目前這張（toScratch 的第一張） */
export function finishScratch(s: SaveData): Ticket | null {
  const t = s.toScratch.shift();
  if (!t) return null;
  s.stats.scratched++;
  const album = (s.stats.byPrice[t.price] ??= { scratched: 0, best: 0 });
  album.scratched++;
  const st = s.stats;
  if (s.settings.night) st.nightScratched++;
  if (t.prize > 0) {
    st.loseStreak = 0; st.bestWinStreak = Math.max(st.bestWinStreak, ++st.winStreak);
    s.toRedeem.push(t);
  } else {
    st.winStreak = 0; st.bestLoseStreak = Math.max(st.bestLoseStreak, ++st.loseStreak);
    s.losers.push(t);
  }
  return t;
}

/** 兌換一張中獎的票（不指定就是最前面那張），回傳金額。中獎紀錄到這時才更新，不會提前爆雷。 */
export function redeem(s: SaveData, only?: Ticket): number {
  const i = only ? s.toRedeem.findIndex((t) => t.serial === only.serial) : 0;
  const t = i < 0 ? undefined : s.toRedeem.splice(i, 1)[0];
  if (!t) return 0;
  const st = s.stats, album = (st.byPrice[t.price] ??= { scratched: 0, best: 0 });
  s.money += t.prize;
  st.won += t.prize;
  st.winners++;
  st.best = Math.max(st.best, t.prize); album.best = Math.max(album.best, t.prize);
  st.bestRatio = Math.max(st.bestRatio, t.prize / t.price);
  if (t.prize >= topPrize(t.price)) st.jackpots++;
  return t.prize;
}

/** 處理手上沒中的票：丟垃圾桶或還給店員，回傳張數 */
export function dropLosers(s: SaveData, where: 'trashed' | 'returned', only?: Ticket): number {
  const gone = only ? s.losers.filter((t) => t.serial === only.serial) : s.losers;
  s.stats[where] += gone.length;
  s.losers = only ? s.losers.filter((t) => t.serial !== only.serial) : [];
  return gone.length;
}

/** 買不起票，手上也沒有能刮或能兌的票 */
export const isBroke = (s: SaveData) =>
  s.money < MIN_PRICE && !s.toScratch.length && !s.toRedeem.length && !s.round && !s.race.ticket;

export const isWorking = (s: SaveData) => s.cansOnFloor.length > 0 || s.cansInBag > 0;

export function startShift(s: SaveData): boolean {
  if (!isBroke(s)) { s.shift = false; return false; }
  if (s.shift && isWorking(s)) return false;
  s.shift = true;
  s.cansOnFloor = Array.from({ length: CANS_PER_SHIFT }, (_, i) => i);
  return true;
}
/** 平常偶爾多一個空罐；ok 可以排除不適合的位置（例如玩家正看著的地方） */
export function dropCan(s: SaveData, ok: (id: number) => boolean = () => true): boolean {
  if (s.shift || s.cansOnFloor.length >= IDLE_CANS) return false;
  const free = Array.from({ length: CANS_PER_SHIFT }, (_, i) => i).filter((i) => !s.cansOnFloor.includes(i) && ok(i));
  if (!free.length) return false;
  s.cansOnFloor.push(free[Math.floor(Math.random() * free.length)]!);
  return true;
}
export function pickCan(s: SaveData, id: number): boolean {
  const i = s.cansOnFloor.indexOf(id);
  if (i < 0) return false;
  s.cansOnFloor.splice(i, 1);
  s.cansInBag++;
  return true;
}
export function recycle(s: SaveData): number {
  const n = s.cansInBag;
  s.cansInBag = 0;
  s.stats.recycled += n;
  s.money += n * CAN_REWARD;
  return n * CAN_REWARD;
}

// ---------- 店員旁邊的門 ----------
export function askDoor(s: SaveData): number { return ++s.secret.asked; }
/** 摸黑巧，牠會說夢話；線索不限順序 */
export function petLoaf(s: SaveData): void {
  s.stats.petted++;
  s.secret.loaf = true;
}
/** 跟小虎聊天，回傳會不會說溜嘴：第一次一定會，之後隔一次說一次 */
export function chatTiger(s: SaveData): boolean {
  s.stats.chatted++;
  if (s.secret.tiger && s.stats.chatted % 2) return false;
  return (s.secret.tiger = true);
}
/** 線索都湊齊，可以跟泡芙說破了 */
export const knowsSecret = (s: SaveData) => s.secret.asked >= 2 && s.secret.loaf && s.secret.tiger;
export const isRegular = (s: SaveData) => s.stats.scratched >= REGULAR;
/** 泡芙會主動開門：刮滿張數的常客，或是現金夠多的貴客 */
export const invited = (s: SaveData) => !s.secret.open && (isRegular(s) || s.money >= VIP_MONEY);
/** 泡芙被問到鬆口了，之後才能跟牠買會員卡 */
export const gaveIn = (s: SaveData) => s.secret.asked >= ASK_LIMIT;
/** 買會員卡，門從此打開；還沒問出來、錢不夠或已經能進去時不扣錢，回傳 false */
export function buyCard(s: SaveData): boolean {
  if (s.secret.open || !gaveIn(s) || s.money < CARD_PRICE) return false;
  s.money -= CARD_PRICE;
  return (s.secret.open = true);
}
/** 該提示門後有聲音了；只提示一次 */
export const hintDue = (s: SaveData) => !s.secret.open && !s.secret.hinted && s.stats.scratched >= HINT_AT;

// ---------- 21 點 ----------
/** 付注金、發牌；不能下注時回傳 null */
export function placeBet(s: SaveData, table: number, bet: number): B.Round | null {
  if (s.round || !(B.TABLES[table]!.bets as readonly number[]).includes(bet) || s.money < bet) return null;
  s.money -= bet;
  const r = (s.round = B.deal(table, bet));
  s.stats.maxBet = Math.max(s.stats.maxBet, bet);
  if (r.result) closeHand(s, r);
  return r;
}
export function playHand(s: SaveData, act: 'hit' | 'stand' | 'double'): B.Round | null {
  const r = s.round;
  if (!r) return null;
  if (act === 'double') {
    if (!B.canDouble(r) || s.money < r.bet) return null;
    s.money -= r.bet;
    B.double(r);
    s.stats.maxBet = Math.max(s.stats.maxBet, r.bet);
  } else B[act](r);
  if (r.result) closeHand(s, r);
  return r;
}
function closeHand(s: SaveData, r: B.Round) {
  const st = s.stats;
  s.round = null; s.money += r.payout;
  st.hands++;
  if (r.result === 'blackjack') st.blackjacks++;
  if (r.payout > r.bet) { st.handWins++; st.bestHandStreak = Math.max(st.bestHandStreak, ++st.handStreak); }
  // 平手不中斷連贏
  else if (r.payout < r.bet) st.handStreak = 0;
}

// ---------- 賽狗 ----------
/** 付錢押第一名；名次在這時就決定 */
export function betRace(s: SaveData, dog: number, bet: number): R.RaceTicket | null {
  if (s.race.ticket || !R.DOGS[dog] || !(R.RACE_BETS as readonly number[]).includes(bet) || s.money < bet) return null;
  s.money -= bet;
  return (s.race.ticket = { dog, bet, order: R.drawOrder(s.race), seed: Math.floor(Math.random() * 2 ** 31) });
}
/** 比賽看完：發獎金、換下一場 */
export function finishRace(s: SaveData) {
  const { ticket, no } = s.race;
  if (!ticket) return null;
  const payout = R.racePayout(s.race), odds = R.raceOdds(s.race)[ticket.dog]!;
  s.money += payout;
  s.stats.races++;
  if (payout) { s.stats.raceWins++; if (odds >= R.UPSET_ODDS) s.stats.upsets++; }
  s.race = R.newRace(no + 1);
  return { ...ticket, odds, payout };
}

// ---------- 拉霸 ----------
/** 投錢、拉桿；結果和獎金當下就入帳，轉到一半關掉網頁也不會少 */
export function pullLever(s: SaveData, bet: number, rng?: () => number): L.Spin | null {
  if (!(L.SLOT_BETS as readonly number[]).includes(bet) || s.money < bet) return null;
  const r = L.spin(bet, rng);
  s.money += r.payout - bet;
  s.stats.spins++;
  if (r.mult) { s.stats.spinWins++; s.stats.spinBest = Math.max(s.stats.spinBest, r.mult); }
  return r;
}

// ---------- 推幣機 ----------
/** 付一枚的錢，從左（0）或右（1）的滑道投進去；錢不夠時回傳 false */
export function insertCoin(s: SaveData, side: P.Side, rng?: () => number): boolean {
  if (!s.pusher || s.money < P.COIN_PRICE) return false;
  s.money -= P.COIN_PRICE;
  s.stats.coins++;
  P.drop(s.pusher, side, P.drawKind(rng), rng);
  return true;
}
/** 推板前進一小步，掉到前面的立刻入帳 */
export function runPusher(s: SaveData) {
  const { won, lost, toppled, built } = P.step(s.pusher!), st = s.stats;
  let gain = 0;
  for (const c of won) { gain += P.KINDS[c.kind]!.worth; if (c.kind === 1) st.luckies++; if (c.kind === 2) st.fishes++; }
  if (toppled) { gain += P.TOWER_COINS * P.KINDS[0].worth; st.towers++; }
  s.money += gain; st.coinWon += gain;
  return { won, lost, gain, toppled, built };
}

export function objective(s: SaveData): string {
  if (s.round) return '21 點還沒玩完';
  if (s.race.ticket) return '賽狗還沒看完';
  if (s.shift && s.cansInBag && !s.cansOnFloor.length) return '罐子拿去門邊回收';
  if (s.shift && s.cansOnFloor.length) return `撿空罐（剩 ${s.cansOnFloor.length} 個）`;
  if (s.unpaid.length) return `去櫃台結帳（${s.unpaid.length} 張）`;
  if (s.toScratch.length) return '去窗邊刮票';
  if (s.toRedeem.length) return '找泡芙對獎';
  if (s.losers.length) return '把票丟掉或還給泡芙';
  return '去兩側架上挑票';
}

/** 讀取舊版存檔：第一版只有 100 元票；第二版沒有退票與成就獎勵；第三版在刮完時就計入中獎紀錄 */
export function upgrade(d: any): SaveData | null {
  if (d?.version === 1) {
    const convert = ({ rounds, ...t }: any): Ticket => ({ ...t, games: rounds.map((r: any) => ({ kind: 'beat', ...r })) });
    d.shelf = d.shelf.map((t: any) => t && convert(t));
    d.unpaid = d.unpaid.map((u: any) => ({ ...u, ticket: convert(u.ticket) }));
    d.toScratch = d.toScratch.map(convert); d.toRedeem = d.toRedeem.map(convert);
    d.stats.byPrice = d.stats.scratched ? { 100: { scratched: d.stats.scratched, best: d.stats.best } } : {};
    d.stats.jackpots = d.stats.best >= topPrize(100) ? 1 : 0;
    d.shelf.length = SHELF_SLOTS; d.shelf = Array.from(d.shelf, (t) => t ?? null);
    d.version = 2;
  }
  if (d?.version === 2) {
    d.losers = []; d.claimed = [];
    d.stats = { ...newStats(), ...d.stats, maxMoney: Math.max(START_MONEY, d.money) };
    d.version = 3;
  }
  if (d?.version === 3) {
    // 中獎紀錄改成對獎時才算：還沒對的票先扣回來，避免重複計算
    d.stats.winners -= d.toRedeem.length;
    d.stats.jackpots -= d.toRedeem.filter((t: Ticket) => t.prize >= topPrize(t.price)).length;
    d.version = 4;
  }
  // 後來才加的設定，舊存檔沒有就用預設值
  if (d?.settings) d.settings.walk ??= 1;
  if (d?.version === 4) { d.stats = { ...newStats(), ...d.stats }; d.secret = { ...newSecret(), ...d.secret }; d.round ??= null; d.race ??= R.newRace(1); if (d.pusher?.meter == null) d.pusher = null;
    // v1.10 的金幣沒有層數，也還有滑行速度
    else for (const c of d.pusher.coins) if (c.level == null) { c.level = 0; delete c.v; delete c.low; if (c.kind !== P.TOWER) c.air = 0; }
    d.shift ??= isBroke(d) && isWorking(d); }
  return d?.version === 4 && Array.isArray(d.shelf) && d.shelf.length === SHELF_SLOTS ? d : null;
}

export function load(): SaveData | null {
  try {
    return upgrade(JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null'));
  } catch { return null; }
}
export function persist(s: SaveData) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* 無痕模式等情況：不存檔也能玩 */ }
}
