# 貓貓刮刮樂

第一人稱的貓貓彩券行小遊戲，Three.js + TypeScript + Vite，純前端。所有模型、材質、音效都由程式產生。

## 執行

    npm install
    npm run dev      # http://127.0.0.1:5199
    npm test         # 機率與規則測試
    npm run build    # 輸出到 dist/

## 操作

WASD 移動（Shift 加速）、滑鼠看四周、E 或左鍵互動、Q 把未結帳的票放回架上、C 看成就、Tab 或 Esc 開選單。刮票時按 Esc 離開座位、Q 丟掉沒中的票。

## 程式結構

| 檔案 | 內容 |
|---|---|
| `src/economy.ts` | 六款刮刮樂的獎項、機率、出票與對獎 |
| `src/state.ts` | 買票、兌獎、退票、打工、存檔（localStorage） |
| `src/achievements.ts` | 成就條件、進度與獎勵 |
| `src/ticketArt.ts` | 六款票面的版面與銀漆 |
| `src/sculpt.ts` | 把柔軟造型轉成立體網格 |
| `src/crayon.ts` | 蠟筆畫風：花紋、眼睛、毛邊著色器 |
| `src/scratch.ts` | 刮票互動 |
| `src/prizeCheck.ts`、`src/confetti.ts` | 店員對獎演出、彩帶 |
| `src/world.ts`、`src/cat.ts`、`src/textures.ts` | 店面、貓、材質 |
| `src/player.ts`、`src/main.ts` | 移動、介面與主迴圈 |

## 機率

六款分別參考台彩 2026 年的推金幣、好運連發、海底大尋寶、金馬獎、1200 萬大吉利、2000 萬超級紅包；票名與圖樣為原創。

- 真實機率：依公開的各獎項張數計算，總張數由總中獎率回推。平均回收 62%～75%。
- 歡樂機率（預設）：把高於票價的獎項等比例調高，每款平均回收 93%。
