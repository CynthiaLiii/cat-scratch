/** 拉霸機「招財喵」：機台、三個轉輪、拉桿，和坐在上面的招財貓。 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { goldPaint, lacquerTexture, plate, signTexture, std } from './arcade.ts';
import { drawCatFace, SittingCat } from './cat.ts';
import { Confetti } from './confetti.ts';
import { type Faces, SYMBOLS } from './slots.ts';
import * as T from './textures.ts';

type Ctx = CanvasRenderingContext2D;
const INK = '#4a281d', N = SYMBOLS.length, CELL = (Math.PI * 2) / N;
const R = 0.26, REEL_W = 0.265, REEL_Y = 1.1;
/** 每個轉輪停下的時間（秒） */
const STOPS = [1.0, 1.45, 1.9];
/** 前兩格一樣時，第三格多轉一下 */
const SUSPENSE = 0.8;
/** 機台外框的半寬，以及正面的位置 */
const HALF = 0.59, FRONT = 0.3;

/** 在 (x, y) 畫一個圖案，s 大約是半個寬 */
function drawSymbol(c: Ctx, i: number, x: number, y: number, s: number) {
  c.save(); c.translate(x, y);
  c.lineWidth = s * 0.1; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = INK;
  const shape = (color: string, path: () => void) => { c.fillStyle = color; c.beginPath(); path(); c.fill(); c.stroke(); };
  switch (SYMBOLS[i]!.id) {
    case 'cat': drawCatFace(c, 'tabby', 0, s * 0.12, s * 0.82); break;
    case 'bell':
      shape('#c98a22', () => c.arc(0, s * 0.68, s * 0.2, 0, 7));
      shape('#f2b93f', () => { c.moveTo(-s * 0.82, s * 0.56); c.quadraticCurveTo(-s * 0.52, s * 0.3, -s * 0.52, -s * 0.18); c.bezierCurveTo(-s * 0.5, -s * 0.95, s * 0.5, -s * 0.95, s * 0.52, -s * 0.18); c.quadraticCurveTo(s * 0.52, s * 0.3, s * 0.82, s * 0.56); c.closePath(); });
      c.strokeStyle = '#fff1c9'; c.beginPath(); c.arc(-s * 0.02, -s * 0.12, s * 0.3, Math.PI, Math.PI * 1.4); c.stroke();
      break;
    case 'fish':
      shape('#3f86ad', () => { c.moveTo(s * 0.38, 0); c.lineTo(s * 0.92, -s * 0.46); c.lineTo(s * 0.8, 0); c.lineTo(s * 0.92, s * 0.46); c.closePath(); });
      shape('#5fa9cc', () => c.ellipse(-s * 0.16, 0, s * 0.7, s * 0.44, 0, 0, 7));
      c.beginPath(); c.arc(-s * 0.1, 0, s * 0.3, -0.9, 0.9); c.stroke();
      c.fillStyle = INK; c.beginPath(); c.arc(-s * 0.5, -s * 0.09, s * 0.085, 0, 7); c.fill();
      break;
    case 'milk':
      shape('#fffdf4', () => { c.moveTo(-s * 0.22, -s * 0.66); c.lineTo(s * 0.22, -s * 0.66); c.lineTo(s * 0.22, -s * 0.38); c.quadraticCurveTo(s * 0.48, -s * 0.2, s * 0.48, s * 0.05); c.lineTo(s * 0.48, s * 0.82); c.lineTo(-s * 0.48, s * 0.82); c.lineTo(-s * 0.48, s * 0.05); c.quadraticCurveTo(-s * 0.48, -s * 0.2, -s * 0.22, -s * 0.38); c.closePath(); });
      shape('#c9503a', () => c.roundRect(-s * 0.29, -s * 0.9, s * 0.58, s * 0.26, s * 0.06));
      c.fillStyle = '#5aa79a'; c.fillRect(-s * 0.43, s * 0.14, s * 0.86, s * 0.46);
      c.fillStyle = '#fffdf4'; T.pawPath(c, 0, s * 0.38, s * 0.2);
      break;
    case 'paw':
      c.fillStyle = INK; T.pawPath(c, 0, s * 0.12, s * 1.06);
      c.fillStyle = '#e98f86'; T.pawPath(c, 0, s * 0.12, s * 0.9);
      break;
    case 'yarn':
      shape('#8b77c4', () => c.arc(0, 0, s * 0.7, 0, 7));
      c.beginPath(); c.arc(0, 0, s * 0.68, 0, 7); c.clip();
      c.strokeStyle = '#c9bcf0'; c.lineWidth = s * 0.085;
      for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(-s * 0.9, s * 0.9 + k * s * 0.05, s * (1.05 + k * 0.24), -1.5, 0); c.stroke(); }
      c.strokeStyle = '#6a56a6'; for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(s * 0.95, s * 0.8, s * (0.62 + k * 0.22), Math.PI, Math.PI * 1.5); c.stroke(); }
      break;
  }
  c.restore();
}

/** 每個圖案底下的淡色光暈 */
const GLOW = ['#ffc94d', '#ffe08a', '#a9d8e8', '#bfe3d3', '#f6bdb2', '#cfc3ee'];
/** 一整圈圖案，由上往下排；blur 是轉得很快時用的殘影版 */
const stripTexture = (blur: boolean) => T.canvasTexture(256, 256 * N, (c, w, h) => {
  c.fillStyle = '#fff6df'; c.fillRect(0, 0, w, h); T.strokes(c, w, h, 60, ['#ffffff', '#e2bd80'], 0.16);
  for (let i = 0; i < N; i++) {
    const y = i * 256 + 128, g = c.createRadialGradient(w / 2, y, 20, w / 2, y, 122);
    g.addColorStop(0, GLOW[i]!); g.addColorStop(1, 'rgba(255,246,223,0)'); c.fillStyle = g; c.globalAlpha = 0.75; c.fillRect(0, i * 256, w, 256); c.globalAlpha = 1;
    if (!i) { c.fillStyle = 'rgba(226,88,63,.3)'; for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; c.beginPath(); c.moveTo(w / 2, y); c.arc(w / 2, y, 122, a, a + 0.24); c.fill(); } }
    c.fillStyle = 'rgba(160,96,40,.35)'; c.fillRect(14, i * 256 - 2, w - 28, 4);
    if (blur) { c.globalAlpha = 0.13; for (let k = -5; k <= 5; k++) for (const wrap of [0, i ? -h : h]) drawSymbol(c, i, w / 2, y + k * 20 + wrap, 98); c.globalAlpha = 1; }
    else { c.save(); c.shadowColor = 'rgba(74,40,29,.35)'; c.shadowBlur = 10; c.shadowOffsetY = 7; drawSymbol(c, i, w / 2, y, 98); c.restore(); }
  }
});
/** 轉輪玻璃：上下變暗、中間一道反光 */
const glassTexture = () => T.canvasTexture(256, 320, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [k, a] of [[0, 0.72], [0.2, 0.22], [0.36, 0], [0.64, 0], [0.8, 0.22], [1, 0.72]] as const) g.addColorStop(k, 'rgba(58,24,20,' + a + ')');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,.17)'; c.beginPath(); c.moveTo(w * 0.62, 0); c.lineTo(w * 0.82, 0); c.lineTo(w * 0.34, h); c.lineTo(w * 0.14, h); c.fill();
});
const payTexture = () => T.canvasTexture(1024, 396, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff1cd'); g.addColorStop(1, '#f7d797');
  c.fillStyle = g; c.fillRect(0, 0, w, h); T.strokes(c, w, h, 50, ['#ffffff', '#c99e63'], 0.16);
  c.strokeStyle = '#b8443c'; c.lineWidth = 6; c.beginPath(); c.roundRect(14, 14, w - 28, h - 28, 22); c.stroke();
  c.setLineDash([4, 12]); c.lineCap = 'round'; c.beginPath(); c.moveTo(w / 2, 36); c.lineTo(w / 2, h - 36); c.stroke(); c.setLineDash([]);
  c.textBaseline = 'middle'; c.textAlign = 'right';
  SYMBOLS.forEach((sym, i) => {
    const x = 30 + Math.floor(i / 3) * 488, y = 78 + (i % 3) * 120;
    for (let k = 0; k < 3; k++) drawSymbol(c, i, x + 54 + k * 84, y, 40);
    c.font = '900 ' + (i ? 68 : 76) + 'px ' + T.FONT; c.fillStyle = i < 2 ? '#c9402c' : INK; c.fillText(sym.mult + '倍', x + 462, y + 4, 200);
  });
});
const kobanTexture = () => T.canvasTexture(256, 160, (c, w, h) => {
  c.fillStyle = '#f0bd55'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c98a22'; c.lineWidth = 5;
  for (let x = 24; x < w; x += 22) { c.globalAlpha = 0.4; c.beginPath(); c.moveTo(x, 12); c.lineTo(x, h - 12); c.stroke(); } c.globalAlpha = 1;
  c.fillStyle = '#6b2f1c'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 84px ' + T.FONT; c.fillText('開運', w / 2, h / 2 + 4);
});

/** 捲成圓筒的長條，正面朝 +z */
function reelGeometry() {
  const g = new THREE.PlaneGeometry(REEL_W, Math.PI * 2, 1, 72), p = g.attributes.position!, n = g.attributes.normal!;
  for (let i = 0; i < p.count; i++) { const a = p.getY(i); p.setXYZ(i, p.getX(i), Math.sin(a) * R, Math.cos(a) * R); n.setXYZ(i, 0, Math.sin(a), Math.cos(a)); }
  return g;
}
/** 第 i 個圖案轉到正面的角度 */
const faceAngle = (i: number) => Math.PI - (i + 0.5) * CELL;

/** 沿著機台正面輪廓走一圈的路線，往內縮 k */
function outline(k: number, z: number) {
  const v = (x: number, y: number) => new THREE.Vector3(x, y, z), w = HALF + 0.03 - k, top = 1.77 - k, p = new THREE.CurvePath<THREE.Vector3>();
  p.add(new THREE.LineCurve3(v(-w, 0.16), v(-w, 1.34)));
  p.add(new THREE.CubicBezierCurve3(v(-w, 1.34), v(-w, 1.6 - k * 0.5), v(-w * 0.86, top), v(-0.36, top)));
  p.add(new THREE.LineCurve3(v(-0.36, top), v(0.36, top)));
  p.add(new THREE.CubicBezierCurve3(v(0.36, top), v(w * 0.86, top), v(w, 1.6 - k * 0.5), v(w, 1.34)));
  p.add(new THREE.LineCurve3(v(w, 1.34), v(w, 0.16)));
  return p;
}

interface Coin { p: THREE.Vector3; v: THREE.Vector3; r: number; life: number }
/** 中獎時從出幣口掉出來的金幣 */
class CoinSpill {
  readonly mesh: THREE.InstancedMesh;
  private coins: Coin[] = [];
  private queue = 0;
  private wait = 0;
  private dummy = new THREE.Object3D();
  constructor(geo: THREE.BufferGeometry, m: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(geo, m, 70); this.mesh.frustumCulled = false; this.mesh.raycast = () => {}; this.mesh.visible = false;
  }
  pour(n: number) { this.queue = Math.min(70, n); }
  update(dt: number) {
    if (!this.queue && !this.coins.length) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    for (this.wait -= dt; this.queue && this.wait <= 0; this.wait += 0.035) {
      this.queue--;
      this.coins.push({ p: new THREE.Vector3((Math.random() - 0.5) * 0.26, 0.24, 0.36), v: new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.7 + Math.random() * 0.8, 0.45 + Math.random() * 0.7), r: Math.random() * 6, life: 4 + Math.random() });
    }
    this.coins = this.coins.filter((c) => (c.life -= dt) > 0);
    this.mesh.count = this.coins.length;
    this.coins.forEach((c, i) => {
      c.v.y -= 5.5 * dt; c.p.addScaledVector(c.v, dt);
      const flat = c.p.y <= 0.014;
      if (flat) { c.p.y = 0.014; if (c.v.y < -0.7) c.v.y *= -0.35; else c.v.y = 0; c.v.x *= 0.8; c.v.z *= 0.8; } else c.r += dt * 11;
      this.dummy.position.copy(c.p); this.dummy.rotation.set(flat && !c.v.y ? 0 : c.r, c.r * 0.3, 0); this.dummy.scale.setScalar(Math.min(1, c.life * 3));
      this.dummy.updateMatrix(); this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class SlotMachine {
  readonly group = new THREE.Group();
  /** 坐在機台上的招財貓 */
  readonly cat = new SittingCat('mochi', { clerk: true, scarf: '#c9503a' });
  private reels: THREE.Mesh[] = [];
  private sharp = new THREE.MeshBasicMaterial({ map: stripTexture(false), color: '#f6eee0', toneMapped: false });
  private blurred = new THREE.MeshBasicMaterial({ map: stripTexture(true), color: '#f6eee0', toneMapped: false });
  private lever = new THREE.Group();
  private halo = new THREE.Group();
  private bulbs = [new THREE.MeshBasicMaterial({ toneMapped: false }), new THREE.MeshBasicMaterial({ toneMapped: false })];
  private neon = new THREE.MeshBasicMaterial({ toneMapped: false });
  private lamp = new THREE.PointLight('#ffc27a', 1.6, 3.2, 1.5);
  /** 中獎時在三格轉輪上閃的金光、賠率表上框起來的那一行 */
  private flash = new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private row: THREE.Mesh;
  private button: THREE.Mesh;
  private confetti = new Confetti({ max: 220, size: 0.04, gravity: 2, drag: 1.1, floor: 0.03 });
  private spill: CoinSpill;
  private from = [0, 0, 0];
  private goal = [0, 0, 0];
  private stops = [...STOPS];
  private stopped = 3;
  private t = 9;
  private time = 0;
  private party = 0;
  private done: (() => void) | null = null;
  private onStop: (i: number) => void;

  constructor(onStop: (i: number) => void) {
    this.onStop = onStop;
    const g = this.group, wood = T.woodTexture();
    const paint = std('#ffffff', T.repeat(lacquerTexture(), 1 / 0.27, 1 / 0.27), { roughness: 0.55 }), side = std('#8d2a33', undefined, { roughness: 0.55 }), dark = std('#4b2026', wood);
    const gold = goldPaint(), teal = std('#2f7b72', undefined, { roughness: 0.5 }), cream = std('#fff1c9');
    const put = <M extends THREE.Material | THREE.Material[]>(geo: THREE.BufferGeometry, m: M, x: number, y: number, z: number, parent: THREE.Object3D = g, shadow = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = shadow; parent.add(o); return o; };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.03, parent: THREE.Object3D = g) => put(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, parent);
    const ball = (r: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => put(new THREE.SphereGeometry(r, 20, 14), m, x, y, z, parent);

    // 底座：兩層台階加金邊
    box(1.42, 0.09, 0.8, dark, 0, 0.045, 0.02); box(1.36, 0.03, 0.75, gold, 0, 0.1, 0.02, 0.012); box(1.3, 0.07, 0.68, side, 0, 0.14, 0);
    // 機身：圓肩的一整片，正面是烤漆花紋
    const s = new THREE.Shape(); s.moveTo(-HALF, 0.15); s.lineTo(-HALF, 1.34); s.bezierCurveTo(-HALF, 1.6, -HALF * 0.86, 1.74, -0.36, 1.74); s.lineTo(0.36, 1.74); s.bezierCurveTo(HALF * 0.86, 1.74, HALF, 1.6, HALF, 1.34); s.lineTo(HALF, 0.15); s.closePath();
    put(new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 20 }), [paint, side], 0, 0, FRONT - 0.58);
    // 沿著輪廓的金邊、跑馬燈和霓虹管
    put(new THREE.TubeGeometry(outline(0.03, FRONT), 130, 0.024, 10), gold, 0, 0, 0);
    put(new THREE.TubeGeometry(outline(0.122, FRONT + 0.004), 130, 0.0095, 8), this.neon, 0, 0, 0, g, false);
    const path = outline(0.08, FRONT + 0.008), many = 46, dot = new THREE.SphereGeometry(0.0165, 10, 8), m4 = new THREE.Matrix4();
    this.bulbs.forEach((mat, b) => { const o = new THREE.InstancedMesh(dot, mat, many / 2); for (let i = 0; i < many / 2; i++) o.setMatrixAt(i, m4.setPosition(path.getPointAt((i * 2 + b + 0.5) / many))); g.add(o); });

    // 招牌
    put(plate(0.84, 0.275, 0.06, 0.03, 0.012), gold, 0, 1.495, FRONT - 0.01);
    put(new THREE.PlaneGeometry(0.775, 0.215), new THREE.MeshBasicMaterial({ map: signTexture('招財喵'), color: '#eee2d2', toneMapped: false }), 0, 1.495, FRONT + 0.034, g, false);

    // 轉輪：從正面露出一點點，外面蓋上挖了三個圓角窗的金框和玻璃
    const geo = reelGeometry(), X = [-0.285, 0, 0.285], glass = new THREE.MeshBasicMaterial({ map: glassTexture(), transparent: true, depthWrite: false, toneMapped: false }), pane = new THREE.PlaneGeometry(0.262, 0.325);
    put(new THREE.PlaneGeometry(0.9, 0.36), std('#2a1216'), 0, REEL_Y, FRONT + 0.004, g, false);
    X.forEach((x, i) => {
      this.reels.push(put(geo, this.sharp, x, REEL_Y, 0.1, g, false)); this.reels[i]!.rotation.x = faceAngle([0, 1, 4][i]!);
      put(pane, glass, x, REEL_Y, 0.366, g, false); put(pane, this.flash, x, REEL_Y, 0.368, g, false);
    });
    put(plate(0.975, 0.455, 0.07, 0.07, 0.014, X.map((x) => [x, 0, 0.252, 0.315])), gold, 0, REEL_Y, FRONT);
    // 框上的小寶石，和指著中獎線的箭頭
    for (const x of [-0.45, -0.1425, 0.1425, 0.45]) for (const y of [-0.195, 0.195]) ball(0.0135, Math.abs(x) > 0.3 ? std('#d8473a', undefined, { roughness: 0.3 }) : teal, x, REEL_Y + y, 0.388);
    for (const d of [-1, 1]) { const a = put(new THREE.ConeGeometry(0.03, 0.05, 3), std('#d8473a', undefined, { roughness: 0.35, emissive: '#7a1510' }), d * 0.449, REEL_Y, 0.392); a.rotation.z = d * Math.PI / 2; }

    // 斜的操作台：投幣口、三顆按鈕
    const w = new THREE.Shape(); w.moveTo(0.28, 0.66); w.lineTo(0.28, 0.86); w.lineTo(0.5, 0.765); w.quadraticCurveTo(0.53, 0.75, 0.53, 0.72); w.quadraticCurveTo(0.53, 0.695, 0.49, 0.69); w.closePath();
    const desk = put(new THREE.ExtrudeGeometry(w, { depth: 1.27, bevelSize: 0.01, bevelThickness: 0.015, bevelSegments: 3 }), side, 0.635, 0, 0); desk.rotation.y = -Math.PI / 2; desk.position.x = 0.635;
    box(1.31, 0.026, 0.026, gold, 0, 0.72, 0.538, 0.012);
    const top = new THREE.Group(); top.position.set(0, 0.823, 0.4); top.rotation.x = 0.407; g.add(top);
    const disc = (r: number, h: number, m: THREE.Material, x: number, y: number) => put(new THREE.CylinderGeometry(r, r * 1.08, h, 28), m, x, y, 0, top);
    disc(0.075, 0.018, gold, 0, 0.005); this.button = disc(0.058, 0.034, std('#e2583f', undefined, { roughness: 0.35, emissive: '#7a1a10', emissiveIntensity: 0.7 }), 0, 0.022);
    for (const d of [-1, 1]) { disc(0.047, 0.014, gold, d * 0.2, 0.004); disc(0.035, 0.026, d < 0 ? teal : cream, d * 0.2, 0.014); }
    box(0.17, 0.014, 0.12, gold, 0.44, 0.006, 0, 0.006, top); box(0.1, 0.01, 0.016, std('#1d0d10'), 0.44, 0.013, 0, 0.004, top);
    const stack = new THREE.CylinderGeometry(0.036, 0.036, 0.011, 22);
    [[-0.4, 4], [-0.485, 2]].forEach(([x, n]) => { for (let k = 0; k < n!; k++) put(stack, gold, x! + (k % 2) * 0.005, 0.008 + k * 0.012, 0.005, top); });

    // 背光的賠率表
    put(plate(0.985, 0.405, 0.04, 0.02, 0.012), gold, 0, 0.44, FRONT - 0.012);
    put(new THREE.PlaneGeometry(0.935, 0.36), new THREE.MeshBasicMaterial({ map: payTexture(), color: '#eee0c6', toneMapped: false }), 0, 0.44, FRONT + 0.022, g, false);
    this.row = put(plate(0.45, 0.112, 0.03, 0.002, 0.004, [[0, 0, 0.42, 0.082]]), new THREE.MeshBasicMaterial({ color: '#ff7a3c', toneMapped: false }), 0, 0, FRONT + 0.024, g, false); this.row.visible = false;

    // 出幣口和金幣盤
    box(0.44, 0.06, 0.03, std('#1d0d10'), 0, 0.205, FRONT + 0.002, 0.012); box(0.66, 0.03, 0.2, gold, 0, 0.12, 0.4, 0.012); box(0.68, 0.075, 0.026, gold, 0, 0.145, 0.5, 0.012);
    for (const d of [-1, 1]) box(0.026, 0.075, 0.2, gold, d * 0.327, 0.145, 0.4, 0.012);
    const coin = new THREE.CylinderGeometry(0.033, 0.033, 0.009, 18), pile = new THREE.InstancedMesh(coin, gold, 34), o3 = new THREE.Object3D();
    for (let i = 0; i < 34; i++) { const a = i * 2.4, r = Math.sqrt(i / 34); o3.position.set(Math.cos(a) * r * 0.26, 0.142 + (1 - r) * 0.035 + (i % 3) * 0.005, 0.4 + Math.sin(a) * r * 0.06); o3.rotation.set(Math.sin(i * 5) * 0.35, 0, Math.cos(i * 3) * 0.35); o3.updateMatrix(); pile.setMatrixAt(i, o3.matrix); }
    g.add(pile); this.spill = new CoinSpill(coin, gold); g.add(this.spill.mesh);

    // 拉桿
    const hub = put(new THREE.CylinderGeometry(0.1, 0.115, 0.05, 32), gold, 0.64, 0.98, 0.05), cap = put(new THREE.CylinderGeometry(0.066, 0.074, 0.08, 28), side, 0.68, 0.98, 0.05); hub.rotation.z = cap.rotation.z = -Math.PI / 2;
    this.lever.position.set(0.71, 0.98, 0.05); g.add(this.lever);
    ball(0.05, gold, 0, 0, 0, this.lever); put(new THREE.CylinderGeometry(0.018, 0.026, 0.46, 16), gold, 0, 0.23, 0, this.lever);
    put(new THREE.CylinderGeometry(0.034, 0.028, 0.035, 20), gold, 0, 0.43, 0, this.lever); ball(0.074, std('#e2453a', undefined, { roughness: 0.28 }), 0, 0.51, 0, this.lever);

    // 頂上：坐墊、會轉的光芒、金幣和招財貓
    const cushion = ball(0.27, std('#7a2a4a'), 0, 1.79, 0); cushion.scale.set(1.12, 0.2, 0.86);
    const cord = put(new THREE.TorusGeometry(0.27, 0.013, 8, 40), gold, 0, 1.79, 0); cord.rotation.x = Math.PI / 2; cord.scale.set(1.12, 0.86, 1);
    this.halo.position.set(0, 2.1, -0.17); g.add(this.halo);
    const rays = new THREE.Shape(); for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, r = i % 2 ? 0.3 : i % 4 ? 0.36 : 0.42; if (i) rays.lineTo(Math.cos(a) * r, Math.sin(a) * r); else rays.moveTo(r, 0); } rays.closePath();
    put(new THREE.ExtrudeGeometry(rays, { depth: 0.015, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), gold, 0, 0, 0, this.halo);
    put(new THREE.CircleGeometry(0.265, 40), std('#b8443c', undefined, { emissive: '#4a1210' }), 0, 0, 0.024, this.halo, false); put(new THREE.TorusGeometry(0.265, 0.01, 8, 48), gold, 0, 0, 0.024, this.halo);
    for (const d of [-1, 1]) for (let k = 0; k < (d < 0 ? 5 : 3); k++) put(stack, gold, d * 0.36 + (k % 2) * 0.006, 1.777 + k * 0.012, 0.12);
    this.cat.root.position.set(0, 1.82, 0); this.cat.root.scale.setScalar(0.52);
    const koban = put(new THREE.CylinderGeometry(0.1, 0.1, 0.014, 36), [gold, new THREE.MeshStandardMaterial({ map: kobanTexture(), roughness: 0.5 }), gold], 0, 1.86, 0.225);
    // 圓柱頂面的貼圖朝上，立起來再轉正；壓扁成小判的形狀
    koban.rotation.set(Math.PI / 2 - 0.2, Math.PI / 2, 0, 'XYZ'); koban.scale.set(0.62, 1, 1);
    this.lamp.position.set(0, 1.5, 1.1);
    g.add(this.cat.root, this.confetti.mesh, this.lamp);
  }

  get busy() { return this.stopped < 3; }

  /** 開始轉；全部停好時呼叫 done */
  spin(faces: Faces, done: () => void) {
    this.t = 0; this.stopped = 0; this.done = done; this.party = 0;
    this.stops = [...STOPS];
    if (faces[0] === faces[1]) this.stops[2]! += SUSPENSE;
    faces.forEach((f, i) => {
      const turn = Math.PI * 2, now = ((this.reels[i]!.rotation.x % turn) + turn) % turn;
      this.from[i] = now;
      this.goal[i] = now + ((((faceAngle(f) - now) % turn) + turn) % turn) + turn * Math.round(this.stops[i]! * 2.4);
    });
  }
  /** 前兩格一樣，正在等第三格 */
  get suspense() { return this.stopped === 2 && this.stops[2]! > STOPS[2]!; }

  celebrate(mult: number) {
    this.party = mult >= 30 ? 6 : 2.8;
    const i = SYMBOLS.findIndex((s) => s.mult === mult);
    this.row.position.x = i < 3 ? -0.2265 : 0.2205; this.row.position.y = 0.44 + 0.18 - (78 + (i % 3) * 120) / 396 * 0.36;
    this.cat.cheer(mult >= 30 ? 6 : mult >= 5 ? 3 : 1.6, mult >= 5 ? 'banzai' : 'clap');
    this.spill.pour(4 + mult * 2);
    this.confetti.burst(mult >= 100 ? 220 : mult >= 30 ? 150 : mult >= 5 ? 80 : 30, (i) => {
      const d = i % 2 ? 1 : -1;
      return { p: new THREE.Vector3(d * 0.5, 1.7, 0.3), v: new THREE.Vector3(-d * (0.1 + Math.random() * 0.8), 0.9 + Math.random() * 1.1, 0.1 + Math.random() * 0.6) };
    }, 0.3);
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt; this.party = Math.max(0, this.party - dt);
    const lively = this.busy || this.party > 0, beat = Math.sin(this.time * 14) > 0;
    this.cat.update(dt, eye); this.confetti.update(dt); this.spill.update(dt);
    const on = Math.floor(this.time * (lively ? 9 : 1.8)) % 2;
    this.bulbs.forEach((m, i) => m.color.set(i === on ? '#fff0b0' : '#b5652a'));
    // 霓虹管：平常慢慢在暖色間變換，中獎時閃爍
    if (this.party) this.neon.color.set(beat ? '#fff3b8' : '#ff6a4a'); else this.neon.color.setHSL(0.06 + Math.sin(this.time * 0.9) * 0.055, 1, 0.64);
    this.lamp.intensity = this.party ? (beat ? 4.5 : 2.2) : 1.6;
    this.flash.opacity = this.party && beat ? 0.3 : 0;
    this.row.visible = this.party > 0 && beat;
    this.halo.rotation.z -= dt * (lively ? 1.6 : 0.16);
    this.t += dt;
    this.button.position.y = 0.022 - (this.t < 0.22 ? 0.012 : 0);
    // 拉下去、彈回來
    this.lever.rotation.x = this.t < 0.7 ? Math.sin(this.t / 0.7 * Math.PI) * 1.25 : 0;
    this.reels.forEach((o, i) => {
      const end = this.stops[i]!, p = Math.min(1, this.t / end), late = this.t - end;
      if (late > 0.5) { o.material = this.sharp; return; }
      const was = o.rotation.x;
      // 停下時輕輕彈一下
      o.rotation.x = this.from[i]! + (this.goal[i]! - this.from[i]!) * (1 - (1 - p) ** 1.7) + (late > 0 ? Math.sin(late * 26) * 0.07 * Math.exp(-late * 9) : 0);
      o.material = dt && (o.rotation.x - was) / dt > 11 ? this.blurred : this.sharp;
    });
    while (this.busy && this.t >= this.stops[this.stopped]!) this.onStop(this.stopped++);
    if (!this.busy && this.done) { const go = this.done; this.done = null; go(); }
  }

  /** 站在機台前的視角：看得到招財貓、轉輪和賠率表 */
  cameraPose(aspect: number) {
    // 橫的畫面夠寬時操作列在機台右邊，否則在下方，要把機台往上擺
    const at = this.group.position, tall = aspect < 1, side = aspect >= 1.5;
    return {
      pos: new THREE.Vector3(at.x + (tall ? 0.04 : 0), 1.32, at.z + 2.35), look: new THREE.Vector3(at.x + (tall ? 0.04 : 0), tall ? 1.02 : side ? 1.25 : 1.0, at.z),
      fov: tall ? THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(0.405 / aspect)), 60, 82) : side ? 62 : 74,
    };
  }
}
