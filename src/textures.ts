/** 所有材質都用 Canvas 畫出來，不使用外部圖片。 */
import * as THREE from 'three';

export const FONT = '"Microsoft JhengHei UI","PingFang TC","Noto Sans TC",sans-serif';
type Ctx = CanvasRenderingContext2D;

export function canvasTexture(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** 半透明的大筆觸，做出手繪感 */
function strokes(c: Ctx, w: number, h: number, n: number, colors: string[], alpha = 0.1) {
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    c.globalAlpha = rnd(alpha * 0.4, alpha);
    c.strokeStyle = colors[i % colors.length]!;
    c.lineWidth = rnd(3, 16);
    const x = rnd(0, w), y = rnd(0, h), l = rnd(30, 170);
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y + rnd(-7, 7), x + l, y + rnd(-5, 5)); c.stroke();
  }
  c.restore();
}

export function repeat(t: THREE.Texture, x: number, y: number) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(x, y);
  return t;
}

export const floorTexture = () => canvasTexture(1024, 1024, (c, w, h) => {
  const tones = ['#c98f5c', '#bf8350', '#d29a66', '#c48955'];
  const row = h / 6;
  for (let y = 0; y < 6; y++) {
    const off = (y * 317) % w;
    for (let x = -2; x < 4; x++) {
      const px = x * 512 + off - 256;
      c.fillStyle = tones[(((x + 2) % 2) * 2 + y) % 4]!;
      c.fillRect(px, y * row, 512, row);
      c.fillStyle = '#7d4d2e'; c.fillRect(px, y * row, 5, row);
    }
    c.fillStyle = '#7d4d2e'; c.fillRect(0, y * row, w, 5);
    c.fillStyle = 'rgba(255,225,170,.28)'; c.fillRect(0, y * row + 5, w, 4);
  }
  strokes(c, w, h, 260, ['#8f5a35', '#e8b57e'], 0.17);
});

export const wallTexture = () => canvasTexture(512, 512, (c, w, h) => {
  for (let i = 0; i < 4; i++) {
    c.fillStyle = i % 2 ? '#7d9cc6' : '#efe6d6';
    c.fillRect((i * w) / 4, 0, w / 4 + 1, h);
  }
  strokes(c, w, h, 150, ['#ffffff', '#5f7fb0', '#d9c8ae'], 0.1);
});

export const woodTexture = () => canvasTexture(512, 512, (c, w, h) => {
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
  strokes(c, w, h, 170, ['#c9a98f', '#e6d2be', '#b48f76'], 0.3);
});

export function pawPath(c: Ctx, x: number, y: number, s: number) {
  c.beginPath();
  c.ellipse(x, y + s * 0.25, s * 0.52, s * 0.42, 0, 0, 7); c.fill();
  for (const [dx, dy, r] of [[-0.62, -0.2, 0.2], [-0.23, -0.52, 0.22], [0.23, -0.52, 0.22], [0.62, -0.2, 0.2]] as const) {
    c.beginPath(); c.ellipse(x + dx * s, y + dy * s, r * s * 0.85, r * s, 0, 0, 7); c.fill();
  }
}

export const rugTexture = () => canvasTexture(1024, 1024, (c, w) => {
  const m = w / 2;
  const ring = (r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(m, m, r, 0, 7); c.fill(); };
  ring(510, '#e2b04a'); ring(480, '#24617a'); ring(400, '#e2b04a'); ring(385, '#2f7b8d'); ring(245, '#f2dfb4');
  c.fillStyle = '#f2dfb4';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    c.save(); c.translate(m + Math.cos(a) * 440, m + Math.sin(a) * 440); c.rotate(a + Math.PI / 2);
    pawPath(c, 0, 0, 28); c.restore();
  }
  c.fillStyle = '#d9773f'; pawPath(c, m, m + 5, 165);
  strokes(c, w, w, 320, ['#ffffff', '#123c4c'], 0.09);
  c.globalCompositeOperation = 'destination-in'; ring(510, '#000');
});

export const plateTexture = (big: string, small: string, bg = '#f6e7c4', fg = '#5b3423') =>
  canvasTexture(512, 192, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    strokes(c, w, h, 30, ['#ffffff', '#c99e63'], 0.16);
    c.strokeStyle = fg; c.lineWidth = 9; c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${small ? 86 : 96}px ${FONT}`; c.fillText(big, w / 2, small ? 78 : h / 2 + 4, w - 50);
    if (small) { c.font = `700 36px ${FONT}`; c.fillText(small, w / 2, 148, w - 50); }
  });

export const signTexture = () => canvasTexture(1536, 320, (c, w, h) => {
  c.fillStyle = '#7a3f2a'; c.fillRect(0, 0, w, h);
  strokes(c, w, h, 90, ['#a45f3d', '#54291c'], 0.3);
  c.strokeStyle = '#f0bd55'; c.lineWidth = 14; c.strokeRect(20, 20, w - 40, h - 40);
  c.fillStyle = '#f0bd55'; pawPath(c, 170, 165, 78); pawPath(c, w - 170, 165, 78);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 165px ${FONT}`;
  c.lineWidth = 20; c.lineJoin = 'round'; c.strokeStyle = '#4a2117';
  c.strokeText('貓貓刮刮樂', w / 2, 168); c.fillStyle = '#ffe7a8'; c.fillText('貓貓刮刮樂', w / 2, 168);
});

export const posterTexture = (kind: 'rule' | 'fish' | 'lucky') => canvasTexture(512, 700, (c, w, h) => {
  const bg = { rule: '#f3dfb3', fish: '#3f8393', lucky: '#d5653f' }[kind];
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  strokes(c, w, h, 80, ['#ffffff', '#4a2b1c'], 0.1);
  c.textAlign = 'center';
  if (kind === 'rule') {
    c.fillStyle = '#6a3524'; c.font = `900 62px ${FONT}`; c.fillText('怎麼玩', w / 2, 98);
    c.textAlign = 'left'; c.font = `700 39px ${FONT}`;
    ['1. 架上挑一張', '2. 櫃台付錢', '3. 窗邊坐下刮', '4. 中獎回櫃台', '', '沒錢了？', '撿罐子換錢！'].forEach((t, i) => c.fillText(t, 74, 190 + i * 66));
  } else if (kind === 'fish') {
    c.fillStyle = '#f2c25c'; c.beginPath(); c.ellipse(230, 330, 150, 85, -0.2, 0, 7); c.fill();
    c.beginPath(); c.moveTo(350, 300); c.lineTo(460, 220); c.lineTo(450, 390); c.fill();
    c.fillStyle = '#26343d'; c.beginPath(); c.arc(150, 325, 14, 0, 7); c.fill();
    c.fillStyle = '#fff3d6'; c.font = `900 66px ${FONT}`; c.fillText('今日鮮魚', w / 2, 590);
  } else {
    c.fillStyle = '#ffe0a0'; c.beginPath(); c.arc(w / 2, 300, 170, 0, 7); c.fill();
    c.fillStyle = '#b54a2c'; pawPath(c, w / 2, 310, 120);
    c.fillStyle = '#fff3d6'; c.font = `900 74px ${FONT}`; c.fillText('喵氣旺旺', w / 2, 600);
  }
});

/** 窗外景色：白天是海島，晚上是星空 */
export const viewTexture = (night: boolean) => canvasTexture(512, 512, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  if (night) { g.addColorStop(0, '#1b1c52'); g.addColorStop(1, '#5a4c9c'); }
  else { g.addColorStop(0, '#6fc7e2'); g.addColorStop(1, '#e8f3d2'); }
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (night) {
    c.fillStyle = '#fff2b8';
    for (let i = 0; i < 60; i++) c.fillRect(rnd(0, w), rnd(0, 320), 3, 3);
    c.beginPath(); c.arc(380, 110, 44, 0, 7); c.fill();
  } else {
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (const [x, y] of [[120, 110], [350, 170]] as const) for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(x + i * 32, y - (i % 2) * 15, 30, 0, 7); c.fill(); }
  }
  c.fillStyle = night ? '#2b3f7d' : '#3d9db4'; c.fillRect(0, 350, w, 170);
  c.fillStyle = night ? '#263b5c' : '#6ea54f'; c.beginPath(); c.ellipse(150, 365, 190, 65, 0, Math.PI, 0); c.fill();
  c.beginPath(); c.ellipse(450, 372, 130, 95, 0, Math.PI, 0); c.fill();
});
