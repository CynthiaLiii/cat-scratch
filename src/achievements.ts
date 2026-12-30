/** 成就清單：條件、進度與獎勵。 */
import { money, PRICES, PRODUCTS } from './economy.ts';
import type { SaveData } from './state.ts';

export interface Achievement {
  id: string;
  group: string;
  name: string;
  desc: string;
  goal: number;
  reward: number;
  value: (s: SaveData) => number;
  /** 手上還有沒對的票時先不公布，免得提前爆雷 */
  afterCheck?: boolean;
  /** 進度以金額顯示 */
  cash?: boolean;
}

const LOVER: Record<number, string> = { 100: '推幣高手', 200: '連線達貓', 300: '深海漁夫', 500: '金光閃閃', 1000: '大吉大喵', 2000: '紅包獵人' };

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', group: '刮票', name: '第一刮', desc: '刮完第一張刮刮樂', goal: 1, reward: 100, value: (s) => s.stats.scratched },
  { id: 'ten', group: '刮票', name: '常客貓', desc: '刮完 10 張', goal: 10, reward: 200, value: (s) => s.stats.scratched },
  { id: 'fifty', group: '刮票', name: '銀漆滿爪', desc: '刮完 50 張', goal: 50, reward: 1_000, value: (s) => s.stats.scratched },
  { id: 'twohundred', group: '刮票', name: '刮刮達貓', desc: '刮完 200 張', goal: 200, reward: 3_000, value: (s) => s.stats.scratched },
  { id: 'night', group: '刮票', name: '夜貓子', desc: '在夜晚刮完 5 張', goal: 5, reward: 200, value: (s) => s.stats.nightScratched },
  { id: 'lose5', group: '刮票', name: '越挫越勇', desc: '連續 5 張沒中', goal: 5, reward: 300, value: (s) => s.stats.bestLoseStreak },

  { id: 'win', group: '中獎', name: '小確幸', desc: '第一次中獎', goal: 1, reward: 100, value: (s) => s.stats.winners },
  { id: 'win20', group: '中獎', name: '好運連連', desc: '累計中獎 20 張', goal: 20, reward: 800, value: (s) => s.stats.winners },
  { id: 'streak3', group: '中獎', name: '連中三元', desc: '連續 3 張中獎', goal: 3, reward: 500, afterCheck: true, value: (s) => s.stats.bestWinStreak },
  { id: 'ratio10', group: '中獎', name: '以小搏大', desc: '單張獎金達到票價 10 倍', goal: 10, reward: 500, value: (s) => Math.floor(s.stats.bestRatio) },
  { id: 'thousand', group: '中獎', name: '罐罐自由', desc: '單張中 1,000 元以上', goal: 1_000, reward: 300, cash: true, value: (s) => s.stats.best },
  { id: 'tenk', group: '中獎', name: '小富貓', desc: '單張中 1 萬元以上', goal: 10_000, reward: 1_000, cash: true, value: (s) => s.stats.best },
  { id: 'big', group: '中獎', name: '全店側目', desc: '單張中 5 萬元以上', goal: 50_000, reward: 2_000, cash: true, value: (s) => s.stats.best },
  { id: 'top', group: '中獎', name: '傳說中的貓', desc: '刮中任一款頭獎', goal: 1, reward: 8_888, value: (s) => s.stats.jackpots },

  { id: 'all', group: '收藏', name: '全店制霸', desc: '六種面額都刮過', goal: 6, reward: 1_500, value: (s) => PRICES.filter((p) => s.stats.byPrice[p]).length },
  { id: 'allwin', group: '收藏', name: '六六大順', desc: '六種面額都中過獎', goal: 6, reward: 2_000, value: (s) => PRICES.filter((p) => (s.stats.byPrice[p]?.best ?? 0) > 0).length },
  ...PRICES.map((p): Achievement => ({
    id: `fan${p}`, group: '收藏', name: LOVER[p]!, desc: `刮完 10 張${PRODUCTS[p]!.name}`, goal: 10, reward: p * 3, value: (s) => s.stats.byPrice[p]?.scratched ?? 0,
  })),

  { id: 'rich1', group: '財富', name: '存錢筒', desc: '身上的錢達到 1 萬元', goal: 10_000, reward: 500, cash: true, value: (s) => s.stats.maxMoney },
  { id: 'rich2', group: '財富', name: '小金庫', desc: '身上的錢達到 5 萬元', goal: 50_000, reward: 2_000, cash: true, value: (s) => s.stats.maxMoney },
  { id: 'rich3', group: '財富', name: '百萬富喵', desc: '身上的錢達到 100 萬元', goal: 1_000_000, reward: 10_000, cash: true, value: (s) => s.stats.maxMoney },
  { id: 'spend', group: '財富', name: '老主顧', desc: '累計買票花費 1 萬元', goal: 10_000, reward: 500, cash: true, value: (s) => s.stats.spent },
  { id: 'cashout', group: '財富', name: '兌獎常客', desc: '累計兌獎 2 萬元', goal: 20_000, reward: 1_000, cash: true, value: (s) => s.stats.won },

  { id: 'lounge', group: '門後的世界', name: '非請勿入', desc: '走進店員旁的門', goal: 1, reward: 300, value: (s) => s.stats.visits },
  { id: 'hands20', group: '門後的世界', name: '牌桌常客', desc: '玩 20 把 21 點', goal: 20, reward: 500, value: (s) => s.stats.hands },
  { id: 'hands3', group: '門後的世界', name: '氣勢如虹', desc: '21 點連贏 3 把', goal: 3, reward: 800, value: (s) => s.stats.bestHandStreak },
  { id: 'natural', group: '門後的世界', name: '天生好牌', desc: '拿到一次 Blackjack', goal: 1, reward: 500, value: (s) => s.stats.blackjacks },
  { id: 'highroller', group: '門後的世界', name: '大手筆', desc: '21 點一把押 1 萬元', goal: 10_000, reward: 1_000, cash: true, value: (s) => s.stats.maxBet },
  { id: 'races10', group: '門後的世界', name: '看台常客', desc: '看完 10 場賽狗', goal: 10, reward: 500, value: (s) => s.stats.races },
  { id: 'racewin5', group: '門後的世界', name: '慧眼識狗', desc: '押中第一名 5 次', goal: 5, reward: 800, value: (s) => s.stats.raceWins },
  { id: 'upset', group: '門後的世界', name: '冷門狗也有春天', desc: '押中 8 倍以上的狗', goal: 1, reward: 1_500, value: (s) => s.stats.upsets },
  { id: 'spins20', group: '門後的世界', name: '轉個不停', desc: '拉 20 次拉霸', goal: 20, reward: 500, value: (s) => s.stats.spins },
  { id: 'spinwin5', group: '門後的世界', name: '三個一樣', desc: '拉霸中獎 5 次', goal: 5, reward: 800, value: (s) => s.stats.spinWins },
  { id: 'spinbig', group: '門後的世界', name: '招財喵顯靈', desc: '拉霸中 30 倍以上', goal: 30, reward: 3_000, value: (s) => s.stats.spinBest },
  { id: 'push50', group: '門後的世界', name: '叮叮噹噹', desc: '投 50 枚推幣機', goal: 50, reward: 500, value: (s) => s.stats.coins },
  { id: 'pushlucky', group: '門後的世界', name: '招財進寶', desc: '推下 5 個招財幣', goal: 5, reward: 800, value: (s) => s.stats.luckies },
  { id: 'pushfish', group: '門後的世界', name: '年年有魚', desc: '推下 1 個鯛魚燒', goal: 1, reward: 1_500, value: (s) => s.stats.fishes },
  { id: 'pushtower', group: '門後的世界', name: '倒塔啦', desc: '推倒 3 座幣塔', goal: 3, reward: 1_000, value: (s) => s.stats.towers },

  { id: 'greet', group: '店裡的日常', name: '泡芙的朋友', desc: '跟泡芙聊天 5 次', goal: 5, reward: 100, value: (s) => s.stats.greeted },
  { id: 'chat', group: '店裡的日常', name: '街坊鄰居', desc: '跟小虎聊天 5 次', goal: 5, reward: 100, value: (s) => s.stats.chatted },
  { id: 'pet', group: '店裡的日常', name: '別吵我睡覺', desc: '摸睡著的黑巧 10 次', goal: 10, reward: 200, value: (s) => s.stats.petted },
  { id: 'trash', group: '店裡的日常', name: '整潔好貓', desc: '丟掉 10 張沒中的票', goal: 10, reward: 200, value: (s) => s.stats.trashed },
  { id: 'return', group: '店裡的日常', name: '下次會更好', desc: '還給泡芙 10 張沒中的票', goal: 10, reward: 200, value: (s) => s.stats.returned },
  { id: 'work', group: '店裡的日常', name: '腳踏實地', desc: '打工回收 6 個空罐', goal: 6, reward: 100, value: (s) => s.stats.recycled },
  { id: 'work2', group: '店裡的日常', name: '環保尖兵', desc: '累計回收 30 個空罐', goal: 30, reward: 500, value: (s) => s.stats.recycled },
];

export const isUnlocked = (s: SaveData, a: Achievement) => s.achievements.includes(a.id);
export const isClaimed = (s: SaveData, a: Achievement) => s.claimed.includes(a.id);
export const claimable = (s: SaveData) => ACHIEVEMENTS.filter((a) => isUnlocked(s, a) && !isClaimed(s, a));

/** 記下剛達成的成就並回傳。達成後就算數值下降也不會收回。 */
export function unlock(s: SaveData): Achievement[] {
  const fresh = ACHIEVEMENTS.filter((a) => !isUnlocked(s, a) && !(a.afterCheck && s.toRedeem.length) && a.value(s) >= a.goal);
  s.achievements.push(...fresh.map((a) => a.id));
  return fresh;
}
/** 領取獎勵，回傳金額；不能領時回傳 0 */
export function claim(s: SaveData, id: string): number {
  const a = claimable(s).find((x) => x.id === id);
  if (!a) return 0;
  s.claimed.push(id);
  s.money += a.reward;
  s.stats.rewards += a.reward;
  return a.reward;
}
export function progress(s: SaveData, a: Achievement) {
  const now = isUnlocked(s, a) ? a.goal : Math.min(a.goal, a.value(s));
  const f = (n: number) => (a.cash ? money(n) : n.toLocaleString('en-US'));
  return { ratio: now / a.goal, text: `${f(now)} / ${f(a.goal)}` };
}
