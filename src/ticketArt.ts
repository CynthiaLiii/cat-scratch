/** 六款票面：版面、底圖（號碼與獎金）與銀漆覆蓋層。 */
import type * as THREE from 'three';
import { crayonize } from './crayon.ts';
import { drawCatFace, type Coat } from './cat.ts';
import { createTicket, money, payout, PRODUCTS, shortMoney, topPrize, TREASURE_TABLE, treasureHits, type Game, type Ticket } from './economy.ts';
import { canvasTexture, FONT, pawPath } from './textures.ts';

export const TW = 1400;
export const TH = 1000;
export const TICKET_ASPECT = TW / TH;

type Ctx = CanvasRenderingContext2D;
interface Box { x: number; y: number; w: number; h: number }
type Content =
  | { t: 'num'; v: number; tone: 'mine' | 'foe' }
  | { t: 'money'; v: number }
  | { t: 'sym'; v: number }
  | { t: 'pair'; n: number; prize: number; symbol: boolean };
/** 一個要刮開的格子 */
export interface Cell extends Box { game: number; cover: string; content: Content }
interface Panel extends Box { game: number; title: string }
export interface Layout { cells: Cell[]; panels: Panel[] }

interface Theme { bg: string; ink: string; trim: string; panel: string; cats: [Coat, Coat]; rule: string; top: number }
const THEMES: Record<number, Theme> = {
  100: { bg: '#d4573c', ink: '#742718', trim: '#f5c65e', panel: '#fbeccb', cats: ['black', 'siamese'], rule: '任一局「您的金幣」大於「對手」，即得該局獎金！', top: 290 },
  200: { bg: '#3d8a7d', ink: '#17473f', trim: '#f7d67c', panel: '#f8efd2', cats: ['tabby', 'black'], rule: '同一局裡，指定圖案橫、直、斜連成 3 個，即得該局獎金！', top: 280 },
  300: { bg: '#2f7ea8', ink: '#123f5e', trim: '#ffe08a', panel: '#eaf4ee', cats: ['siamese', 'black'], rule: '18 個號碼對中 5 個以上的寶藏號碼就中獎，對中越多獎金越高！', top: 262 },
  500: { bg: '#d99a2b', ink: '#6f3f10', trim: '#fff0b5', panel: '#fff6dd', cats: ['black', 'tabby'], rule: '張張有獎！五個小遊戲各自對獎，獎金可以累計。', top: 262 },
  1000: { bg: '#b9364a', ink: '#5a1220', trim: '#f7cf74', panel: '#fdeee0', cats: ['tabby', 'siamese'], rule: '五大遊戲各自對獎，獎金可以累計。', top: 236 },
  2000: { bg: '#5b3f8c', ink: '#291649', trim: '#ffd873', panel: '#f5ecfa', cats: ['black', 'siamese'], rule: '八大遊戲各自對獎，獎金可以累計。', top: 224 },
};
const BOTTOM = 850, LEFT = 40, WIDTH = TW - LEFT * 2;

// ---------- 版面 ----------
const inset = (b: Box, p: number): Box => ({ x: b.x + p, y: b.y + p, w: b.w - p * 2, h: b.h - p * 2 });
/** 把區域切成格子 */
function gridOf(b: Box, cols: number, rows: number, gap = 10): Box[] {
  const w = (b.w - gap * (cols - 1)) / cols, h = (b.h - gap * (rows - 1)) / rows;
  return Array.from({ length: cols * rows }, (_, i) => ({ x: b.x + (i % cols) * (w + gap), y: b.y + Math.floor(i / cols) * (h + gap), w, h }));
}
/** 依寬度比例切成一列面板 */
function row(y: number, h: number, weights: number[], gap = 14): Box[] {
  const total = weights.reduce((a, b) => a + b, 0), usable = WIDTH - gap * (weights.length - 1);
  let x = LEFT;
  return weights.map((k) => { const w = (usable * k) / total, b = { x, y, w, h }; x += w + gap; return b; });
}

export function layoutOf(t: Ticket): Layout {
  const out: Layout = { cells: [], panels: [] };
  const top = THEMES[t.price]!.top, H = BOTTOM - top;
  const cell = (b: Box, game: number, cover: string, content: Content) => out.cells.push({ ...b, game, cover, content });

  /** 把一個小遊戲排進面板 */
  const place = (b: Box, i: number, title: string) => {
    const g = t.games[i]!;
    const bar = title ? 40 : 0;
    out.panels.push({ ...b, game: i, title });
    const a = inset({ x: b.x, y: b.y + bar, w: b.w, h: b.h - bar }, 12);
    switch (g.kind) {
      case 'beat': {
        const parts: [string, Content, number][] = [['對手', { t: 'num', v: g.foe, tone: 'foe' }, 2], ['您的', { t: 'num', v: g.mine, tone: 'mine' }, 2], ['獎金', { t: 'money', v: g.prize }, 1.15]];
        const tall = a.h > a.w, gap = 12, span = (tall ? a.h : a.w) - gap * 2, total = tall ? 5.15 : 5.4;
        let at = tall ? a.y : a.x;
        for (const [label, content, k] of parts) {
          const s = (span * (tall ? k : content.t === 'money' ? 2 : 1.7)) / total;
          cell(tall ? { x: a.x, y: at, w: a.w, h: s } : { x: at, y: a.y, w: s, h: a.h }, i, label, content);
          at += s + gap;
        }
        break;
      }
      case 'line': {
        const p = 78, side = a.h - p - 12;
        gridOf({ ...a, h: side }, 3, 3).forEach((c, k) => cell(c, i, '', { t: 'sym', v: g.grid[k]! }));
        cell({ x: a.x, y: a.y + side + 12, w: a.w, h: p }, i, '獎金', { t: 'money', v: g.prize });
        break;
      }
      case 'same':
        gridOf(a, g.amounts.length === 3 && a.h > a.w * 0.7 ? 1 : 3, g.amounts.length === 3 ? (a.h > a.w * 0.7 ? 3 : 1) : 2).forEach((c, k) => cell(c, i, '', { t: 'money', v: g.amounts[k]! }));
        break;
      case 'match': {
        const wide = a.w > a.h * 1.7, n = g.lucky.length, k = wide ? 0.2 : 0.29;
        const luckyBox = wide ? { x: a.x, y: a.y, w: a.w * k, h: a.h } : { x: a.x, y: a.y, w: a.w, h: a.h * k };
        const yourBox = wide ? { x: a.x + a.w * k + 20, y: a.y, w: a.w * (1 - k) - 20, h: a.h } : { x: a.x, y: a.y + a.h * k + 14, w: a.w, h: a.h * (1 - k) - 14 };
        gridOf(luckyBox, wide ? 1 : n, wide ? n : 1).forEach((c, j) => cell(c, i, '幸運', g.symbols ? { t: 'sym', v: g.lucky[j]! } : { t: 'num', v: g.lucky[j]!, tone: 'foe' }));
        const cols = g.yours.length === 4 ? 2 : 3;
        gridOf(yourBox, cols, g.yours.length / cols).forEach((c, j) => cell(c, i, '您的', { t: 'pair', n: g.yours[j]!.n, prize: g.yours[j]!.prize, symbol: g.symbols }));
        break;
      }
      case 'triple':
        if (a.w > a.h * 2.6) gridOf(a, 4, 1).forEach((c, k) => k < 3 ? cell(c, i, '', { t: 'sym', v: g.symbols[k]! }) : cell(c, i, '獎金', { t: 'money', v: g.prize }));
        else {
          const p = Math.min(70, a.h * 0.34);
          gridOf({ ...a, h: a.h - p - 10 }, 3, 1).forEach((c, k) => cell(c, i, '', { t: 'sym', v: g.symbols[k]! }));
          cell({ x: a.x, y: a.y + a.h - p, w: a.w, h: p }, i, '獎金', { t: 'money', v: g.prize });
        }
        break;
      case 'instant': cell(a, i, '刮我', { t: 'money', v: g.amount }); break;
      case 'treasure': gridOf(a, 6, 3, 12).forEach((c, k) => cell(c, i, '', { t: 'num', v: g.yours[k]!, tone: 'mine' }));
    }
  };

  const gap = 14, half = (H - gap) / 2;
  switch (t.price) {
    case 100: row(top, H, [1, 1, 1, 1, 1]).forEach((b, i) => place(b, i, `第 ${i + 1} 局`)); break;
    case 200: row(top, H, [1, 1, 1, 1]).forEach((b, i) => place(b, i, `第 ${i + 1} 局・連 3 個`)); break;
    case 300: place({ x: LEFT, y: top, w: 760, h: H - 132 }, 0, '您的號碼'); break;
    case 500: {
      const [a, b, c] = row(top, half, [1, 1.25, 1]), [d, e] = row(top + half + gap, half, [2, 1.1]);
      place(a!, 0, '遊戲 1・2 個相同金額'); place(b!, 1, '遊戲 2・3 個相同金額'); place(c!, 2, '遊戲 5・刮出就給');
      place(d!, 3, '遊戲 3・對中幸運號碼'); place(e!, 4, '遊戲 4・3 個相同圖案'); break;
    }
    case 1000: {
      const [a, b] = row(top, half, [1, 1]), [c, d, e] = row(top + half + gap, half, [1.55, 1, 1.05]);
      place(a!, 0, '遊戲 1・對中幸運號碼'); place(b!, 1, '遊戲 3・對中幸運號碼'); place(c!, 2, '遊戲 5・對中幸運號碼');
      place(d!, 3, '遊戲 4・3 個相同金額');
      [4, 5, 6].forEach((g, k) => { const h = (half - 40 - 8) / 3; place({ x: e!.x, y: e!.y + 40 + k * (h + 4), w: e!.w, h }, g, ''); });
      out.panels.push({ ...e!, h: 40, game: -1, title: '遊戲 2・整列 3 個相同' });
      break;
    }
    case 2000: {
      const [a, b, c, d] = row(top, half, [1, 1.25, 0.75, 1]), [e, f, g, h] = row(top + half + gap, half, [1.25, 0.75, 1, 0.75]);
      place(a!, 0, '1・3 個相同金額'); place(b!, 1, '2・對中幸運號碼'); place(c!, 2, '3・刮出就給'); place(d!, 3, '4・3 個相同金額');
      [4, 5, 6].forEach((n, k) => { const s = (half - 40 - 8) / 3; place({ x: e!.x, y: e!.y + 40 + k * (s + 4), w: e!.w, h: s }, n, ''); });
      out.panels.push({ ...e!, h: 40, game: -1, title: '5・您的大於對手' });
      place(f!, 7, '6・2 個相同'); place(g!, 8, '7・對中幸運圖案'); place(h!, 9, '8・刮出就給');
    }
  }
  return out;
}

// ---------- 繪圖 ----------
const rr = (c: Ctx, b: Box, r: number) => { c.beginPath(); c.roundRect(b.x, b.y, b.w, b.h, r); };
function outlined(c: Ctx, text: string, x: number, y: number, size: number, fill: string, stroke: string, lw: number, max?: number) {
  c.font = `900 ${size}px ${FONT}`; c.lineJoin = 'round';
  c.strokeStyle = stroke; c.lineWidth = lw; c.strokeText(text, x, y, max);
  c.fillStyle = fill; c.fillText(text, x, y, max);
}
function coin(c: Ctx, x: number, y: number, r: number) {
  c.fillStyle = '#a9651f'; c.beginPath(); c.arc(x, y + r * 0.09, r, 0, 7); c.fill();
  c.fillStyle = '#f3b83f'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.strokeStyle = '#ffe596'; c.lineWidth = r * 0.09; c.beginPath(); c.arc(x, y, r * 0.8, 0, 7); c.stroke();
}

/** 0 貓掌、1 小魚、2 毛線球、3 鈴鐺、4 罐罐、5 星星 */
export function drawSymbol(c: Ctx, id: number, x: number, y: number, r: number) {
  c.save(); c.translate(x, y); c.lineCap = c.lineJoin = 'round';
  const disc = (px: number, py: number, s: number) => { c.beginPath(); c.arc(px * r, py * r, s * r, 0, 7); c.fill(); };
  if (id === 0) { c.fillStyle = '#2a2530'; pawPath(c, 0, r * 0.12, r * 0.95); }
  else if (id === 1) {
    c.fillStyle = '#3d86a8'; c.beginPath(); c.ellipse(-r * 0.15, 0, r * 0.68, r * 0.42, 0, 0, 7); c.fill();
    c.beginPath(); c.moveTo(r * 0.38, 0); c.lineTo(r * 0.95, -r * 0.42); c.lineTo(r * 0.95, r * 0.42); c.fill();
    c.fillStyle = '#fff8e6'; disc(-0.5, -0.08, 0.1);
  } else if (id === 2) {
    c.fillStyle = '#d8627a'; disc(0, 0, 0.78); c.strokeStyle = '#f7b9c4'; c.lineWidth = r * 0.09;
    for (const k of [-0.4, 0, 0.4]) { c.beginPath(); c.ellipse(k * r * 0.5, 0, r * 0.3, r * 0.7, 0.7, 0.4, 2.9); c.stroke(); }
    c.strokeStyle = '#d8627a'; c.beginPath(); c.moveTo(r * 0.5, r * 0.6); c.quadraticCurveTo(r * 0.8, r * 0.95, r * 1.0, r * 0.7); c.stroke();
  } else if (id === 3) {
    c.fillStyle = '#eab03c'; disc(0, 0.05, 0.74); c.fillStyle = '#c9503a'; c.fillRect(-r * 0.5, -r * 0.95, r, r * 0.26);
    c.strokeStyle = '#6d4313'; c.lineWidth = r * 0.12; c.beginPath(); c.moveTo(-r * 0.7, r * 0.12); c.lineTo(r * 0.7, r * 0.12); c.moveTo(0, r * 0.3); c.lineTo(0, r * 0.72); c.stroke();
  } else if (id === 4) {
    c.fillStyle = '#7b8b95'; c.beginPath(); c.roundRect(-r * 0.8, -r * 0.55, r * 1.6, r * 1.15, r * 0.2); c.fill();
    c.fillStyle = '#e27a45'; c.fillRect(-r * 0.8, -r * 0.28, r * 1.6, r * 0.62); c.fillStyle = '#fff3d6'; pawPath(c, 0, r * 0.06, r * 0.28);
  } else {
    c.fillStyle = '#8a6cc0'; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, s = (i % 2 ? 0.42 : 0.92) * r; c.lineTo(Math.cos(a) * s, Math.sin(a) * s); }
    c.closePath(); c.fill(); c.strokeStyle = '#8a6cc0'; c.lineWidth = r * 0.12; c.stroke();
  }
  c.restore();
}

/** 蠟筆風的貓頭只算一次，之後直接貼 */
const stamps = new Map<Coat, HTMLCanvasElement>();
function catStamp(coat: Coat) {
  let el = stamps.get(coat);
  if (!el) {
    el = document.createElement('canvas'); el.width = el.height = 260;
    const c = el.getContext('2d', { willReadFrequently: true })!;
    drawCatFace(c, coat, 130, 146, 100);
    c.putImageData(crayonize(c, 260, 260, 1), 0, 0);
    stamps.set(coat, el);
  }
  return el;
}

function drawCell(c: Ctx, cell: Cell) {
  const { x, y, w, h, content: k } = cell, cx = x + w / 2, cy = y + h / 2;
  c.fillStyle = k.t === 'num' ? (k.tone === 'mine' ? '#ffe3a0' : '#d3e5de') : '#fffdf6';
  rr(c, cell, 12); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (k.t === 'num') {
    const r = Math.min(w, h) * 0.42; coin(c, cx, cy, r);
    outlined(c, String(k.v), cx, cy + r * 0.06, r * 1.15, '#5a2618', '#ffe596', r * 0.14);
  } else if (k.t === 'sym') drawSymbol(c, k.v, cx, cy, Math.min(w, h) * 0.38);
  else if (k.t === 'money') {
    c.fillStyle = k.v ? '#7a2a1b' : '#9a8878';
    c.font = `900 ${Math.min(h * 0.5, w * 0.26, 74)}px ${FONT}`; c.fillText(k.v ? '$' + shortMoney(k.v) : '喵～', cx, cy + 2, w - 12);
  } else {
    if (k.symbol) drawSymbol(c, k.n, cx, y + h * 0.36, h * 0.25);
    else { c.fillStyle = '#3a221a'; c.font = `900 ${h * 0.46}px ${FONT}`; c.fillText(String(k.n), cx, y + h * 0.36); }
    c.fillStyle = '#a23b26'; c.font = `800 ${h * 0.24}px ${FONT}`; c.fillText('$' + shortMoney(k.prize), cx, y + h * 0.79, w - 8);
  }
}

// 300 元款的寶藏盤與獎金表位置
const BOARD: Box = { x: 822, y: THEMES[300]!.top, w: 538, h: BOTTOM - THEMES[300]!.top - 132 };
const boardCells = gridOf({ x: BOARD.x + 14, y: BOARD.y + 48, w: BOARD.w - 28, h: BOARD.h - 60 }, 5, 4, 8);
const tableCells = gridOf({ x: LEFT, y: BOTTOM - 118, w: WIDTH, h: 118 }, 5, 2, 8);

export function drawFace(c: Ctx, t: Ticket, layout: Layout) {
  const th = THEMES[t.price]!, mid = th.top / 2;
  c.fillStyle = th.bg; c.fillRect(0, 0, TW, TH);
  c.save(); c.beginPath(); c.rect(0, 0, TW, th.top); c.clip(); c.fillStyle = th.trim; c.globalAlpha = 0.2;
  for (let i = 0; i < 24; i += 2) { c.beginPath(); c.moveTo(TW / 2, mid + 40); c.arc(TW / 2, mid + 40, 900, (i * Math.PI) / 12, ((i + 1) * Math.PI) / 12); c.fill(); }
  c.restore();
  c.strokeStyle = th.trim; c.lineWidth = 11; rr(c, { x: 16, y: 16, w: TW - 32, h: TH - 32 }, 28); c.stroke();

  const s = th.top * 0.88;
  c.drawImage(catStamp(th.cats[0]), 56, th.top - s - 4, s, s); c.drawImage(catStamp(th.cats[1]), TW - 56 - s, th.top - s - 4, s, s);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  outlined(c, PRODUCTS[t.price]!.name, TW / 2, th.top * 0.42, th.top * 0.43, '#fff0b8', th.ink, 24);
  outlined(c, `最高獎金 ${shortMoney(topPrize(t.price))}元`, TW / 2, th.top * 0.79, th.top * 0.2, '#ffffff', th.ink, 13);

  for (const p of layout.panels) {
    if (p.game >= 0) { c.fillStyle = th.panel; rr(c, p, 16); c.fill(); }
    if (p.title) {
      c.fillStyle = p.game < 0 ? '#fff0b8' : th.ink; c.font = `800 ${Math.min(27, p.w / (p.title.length * 0.92))}px ${FONT}`;
      c.fillText(p.title, p.x + p.w / 2, p.y + 24, p.w - 16);
    }
  }
  if (t.price === 200) t.games.forEach((g, i) => {
    // 每局標題旁畫出指定圖案
    const p = layout.panels[i]!; if (g.kind === 'line') drawSymbol(c, g.target, p.x + p.w - 40, p.y + 25, 17);
  });
  for (const k of layout.cells) drawCell(c, k);

  const g = t.games[0]!;
  if (g.kind === 'treasure') {
    c.fillStyle = th.panel; rr(c, BOARD, 16); c.fill();
    c.fillStyle = th.ink; c.font = `800 27px ${FONT}`; c.fillText('寶藏號碼', BOARD.x + BOARD.w / 2, BOARD.y + 26);
    boardCells.forEach((b, i) => {
      c.fillStyle = '#b9dbe2'; rr(c, b, 12); c.fill();
      c.fillStyle = th.ink; c.font = `900 38px ${FONT}`; c.fillText(String(g.board[i]), b.x + b.w / 2, b.y + b.h / 2 + 2);
    });
    tableCells.forEach((b, i) => {
      c.fillStyle = th.ink; rr(c, b, 10); c.fill(); c.fillStyle = '#ffe9a6'; c.font = `800 26px ${FONT}`;
      const e = TREASURE_TABLE[i]!; c.fillText(`中 ${e.hits} 個　$${shortMoney(e.prize)}`, b.x + b.w / 2, b.y + b.h / 2 + 1, b.w - 12);
    });
  }

  c.fillStyle = '#fff0c8'; c.font = `800 31px ${FONT}`; c.textAlign = 'left'; c.fillText(th.rule, 60, 890, 1010);
  c.font = `600 24px ${FONT}`; c.fillText('遊戲用虛擬彩券，不具任何金錢價值。', 60, 938);
  c.textAlign = 'right'; outlined(c, money(t.price), TW - 60, 900, 72, '#fff0b8', th.ink, 15);
  c.fillStyle = '#fff0c8'; c.font = `700 24px ${FONT}`; c.fillText(t.serial ? `No.${String(t.serial).padStart(4, '0')}` : '', TW - 60, 953);
  c.textAlign = 'center';
}

export function drawCover(c: Ctx, layout: Layout) {
  c.clearRect(0, 0, TW, TH);
  for (const g of layout.cells) {
    c.save(); rr(c, { x: g.x - 2, y: g.y - 2, w: g.w + 4, h: g.h + 4 }, 13); c.clip();
    const k = c.createLinearGradient(g.x, g.y, g.x + g.w, g.y + g.h);
    k.addColorStop(0, '#c3c7cc'); k.addColorStop(0.45, '#e6e8ea'); k.addColorStop(1, '#a9aeb6');
    c.fillStyle = k; c.fillRect(g.x - 2, g.y - 2, g.w + 4, g.h + 4);
    c.fillStyle = 'rgba(105,113,125,.27)';
    for (let y = g.y + 16, r = 0; y < g.y + g.h + 20; y += 38, r++) for (let x = g.x + (r % 2) * 25; x < g.x + g.w + 20; x += 50) pawPath(c, x, y, 13);
    if (g.cover) {
      c.fillStyle = '#58606c'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${Math.min(42, g.h * 0.42, g.w * 0.32)}px ${FONT}`;
      c.fillText(g.cover, g.x + g.w / 2, g.y + g.h / 2 + 1);
    }
    c.restore();
  }
}

/** 刮開一格後的即時標記：目前只有寶藏號碼需要圈起來 */
export function markCell(c: Ctx, t: Ticket, cell: Cell): boolean {
  const g: Game = t.games[cell.game]!;
  if (g.kind !== 'treasure' || cell.content.t !== 'num') return false;
  const i = g.board.indexOf(cell.content.v);
  if (i < 0) return false;
  c.strokeStyle = '#e2342d'; c.lineWidth = 8;
  for (const b of [boardCells[i]!, cell]) { rr(c, inset(b, 3), 11); c.stroke(); }
  return true;
}

/** 整個小遊戲刮完後，中獎的面板畫上紅框；stamp 是店員對完獎蓋的「中」字章 */
export function drawWin(c: Ctx, t: Ticket, layout: Layout, game: number, stamp = false): boolean {
  const g = t.games[game]!;
  if (!payout(g)) return false;
  const b = g.kind === 'treasure' ? tableCells[TREASURE_TABLE.findIndex((e) => e.hits === treasureHits(g))]! : layout.panels.find((p) => p.game === game)!;
  c.save(); c.strokeStyle = '#e2342d'; c.lineWidth = 10; rr(c, inset(b, 2), 16); c.stroke();
  if (!stamp) { c.restore(); return true; }
  const r = Math.min(32, b.h * 0.34);
  c.translate(b.x + b.w - r * 0.75, b.y + r * 0.45); c.rotate(0.2);
  c.fillStyle = '#e2342d'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  c.fillStyle = '#fff6d8'; c.font = `900 ${r * 1.12}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('中', 0, r * 0.08);
  c.restore();
  return true;
}

/** 已刮開的票面（每張不同，用完要 dispose） */
export function openTicketTexture(t: Ticket, stamp = false): THREE.Texture {
  const layout = layoutOf(t);
  return canvasTexture(TW / 2, TH / 2, (c) => {
    c.scale(0.5, 0.5); drawFace(c, t, layout);
    layout.cells.forEach((k) => markCell(c, t, k)); t.games.forEach((_, i) => drawWin(c, t, layout, i, stamp));
  });
}

/** 架上與手中看到的未刮票面（同面額共用） */
const previews = new Map<number, THREE.Texture>();
export function ticketPreview(price: number): THREE.Texture {
  let tex = previews.get(price);
  if (!tex) {
    const t = createTicket(0, price, 'real'), layout = layoutOf(t);
    tex = canvasTexture(TW / 2, TH / 2, (c) => {
      c.scale(0.5, 0.5); drawFace(c, t, layout);
      const cover = document.createElement('canvas'); cover.width = TW; cover.height = TH;
      drawCover(cover.getContext('2d')!, layout); c.drawImage(cover, 0, 0);
    });
    previews.set(price, tex);
  }
  return tex;
}
