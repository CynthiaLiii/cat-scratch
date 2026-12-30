/** 店裡和娛樂室的貓咪客人：名字、花色和會說的話。 */
import type { Fur } from './cat.ts';

export interface Guest { name: string; coat: Fur; lines: string[] }
export const GUESTS = {
  mochi: { name: '麻糬', coat: 'mochi', lines: ['這張軟墊是我的喵。', '我只看不買，真的喵。', '刮刮樂的聲音好療癒。', '泡芙說我可以坐一整天。', '票要拿穩，別掉了喵。'] },
  latte: { name: '拿鐵', coat: 'siamese', lines: ['空罐可以丟我旁邊喵！', '一個空罐能換 25 元。', '晚上的店裡最漂亮了。', '時鐘點一下就天黑囉。', '我在等下一個空罐出現。'] },
  nian: { name: '年糕', coat: 'silver', lines: ['超過 21 點就爆了喵。', '小狗的星星要看清楚。', '我只喝牛奶，不下注。', '沙發比牌桌舒服多了。', '贏了就休息一下喵。'] },
  chestnut: { name: '栗子', coat: 'chestnut', lines: ['花生偶爾會跑第一喔。', '荷官手氣好得過分喵。', '噓，別跟外面的貓說。', '輸光了就回去撿罐子。', '我來聽歡呼聲的。'] },
} satisfies Record<string, Guest>;
export type GuestId = keyof typeof GUESTS;
