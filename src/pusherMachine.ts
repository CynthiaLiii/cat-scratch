/** 推幣機「推推喵」：機台、來回移動的貓掌推板、左右擺動的投幣桿、中間的幣塔，和一整檯會推擠的金幣。 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { goldPaint, lacquerTexture, plate, signTexture, std } from './arcade.ts';
import { drawCatFace } from './cat.ts';
import { money } from './economy.ts';
import { aimAt, ARM_X, armAt, type Bed, type Coin, EDGE, FALL, GATE, HALF_W, KINDS, landing, LANE, RISE, ROLL, shelfAt, type Side, TOWER, TOWER_COINS, TOWER_R } from './pusher.ts';
import * as T from './textures.ts';

/** 下層檯面的高度、上層推板的厚度、一枚金幣的厚度 */
const DECK = 0.88, SHELF = 0.055, THICK = 0.0125;
/** 規則裡的 z = 0（後牆）在機台上的位置 */
const BACK = -0.16;
const FRONT = BACK + EDGE;
/** 計量管的左端與長度 */
const GAUGE_X = -0.155, GAUGE = 0.555;

/** 投幣桿的轉軸高度、桿長、最大擺角 */
const PIVOT = DECK + 0.305, ARM = 0.17, TILT = 0.7;
/** 沿著桿子走 d 公尺的位置 */
const along = (side: Side, angle: number, d: number) => new THREE.Vector3((side ? ARM_X : -ARM_X) + Math.sin(angle) * d, PIVOT - Math.cos(angle) * d, BACK + LANE);
/** 幣塔裡第 i 枚的位置：下面 3 層各三枚，上面 11 枚疊成一柱 */
function towerSpot(i: number) {
  const layer = i < 9 ? Math.floor(i / 3) : i - 6, a = (i % 3) * 2.094 + layer * 0.35, r = i < 9 ? 0.0415 : 0.003;
  return { x: Math.cos(a) * r, y: 0.008 + THICK * (layer + 0.5), z: Math.sin(a) * r };
}

/** 金幣正面：貓掌、招財貓臉 */
const faceTexture = (kind: number) => T.canvasTexture(192, 192, (c, w) => {
  const m = w / 2, lucky = kind === 1;
  c.fillStyle = lucky ? '#f7c94f' : '#f4bf4e'; c.fillRect(0, 0, w, w);
  c.strokeStyle = lucky ? '#b8443c' : '#c98a22'; c.lineWidth = 9; c.beginPath(); c.arc(m, m, 78, 0, 7); c.stroke();
  if (lucky) { c.fillStyle = '#d8473a'; c.beginPath(); c.arc(m, m, 72, 0, 7); c.fill(); drawCatFace(c, 'tabby', m, m + 8, 50); }
  else { c.fillStyle = '#d2922a'; T.pawPath(c, m, m + 8, 52); }
});
/** 背板：海浪、太陽、三種金幣與幣塔的價值 */
const boardTexture = () => T.canvasTexture(1024, 620, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff0c4'); g.addColorStop(1, '#f5b978');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(226,88,63,.17)'; for (let k = 0; k < 28; k++) { const a = k * Math.PI / 14; c.beginPath(); c.moveTo(w / 2, h); c.arc(w / 2, h, 1200, a, a + 0.112); c.fill(); }
  T.strokes(c, w, h, 70, ['#ffffff', '#d99a56'], 0.14);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  [...KINDS, { worth: TOWER_COINS * KINDS[0].worth }].forEach((k, i) => {
    const x = 134 + i * 252, y = 112;
    c.fillStyle = 'rgba(255,253,244,.92)'; c.strokeStyle = '#4a281d'; c.lineWidth = 7; c.beginPath(); c.roundRect(x - 114, 22, 228, 250, 28); c.fill(); c.stroke();
    if (i < 2) {
      c.fillStyle = i ? '#d8473a' : '#f4bf4e'; c.strokeStyle = i ? '#e9ac3f' : '#c98a22'; c.lineWidth = 10; c.beginPath(); c.arc(x, y, 64, 0, 7); c.fill(); c.stroke();
      if (i) drawCatFace(c, 'tabby', x, y + 8, 44); else { c.fillStyle = '#d2922a'; T.pawPath(c, x, y + 8, 46); }
    } else if (i === 3) {
      c.strokeStyle = '#8a5a16'; c.lineWidth = 5;
      for (let r = 0; r < 8; r++) for (const d of r < 4 ? [-31, 31] : [0]) { c.fillStyle = r % 2 ? '#f4bf4e' : '#ffd778'; c.beginPath(); c.roundRect(x + d - 30 + (r % 3) * 2, y + 48 - r * 15, 60, 15, 6); c.fill(); c.stroke(); }
    } else {
      c.save(); c.translate(x, y); c.scale(1.4, 1.4); c.fillStyle = '#c9823a'; c.strokeStyle = '#6b3a1c'; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath(); fishPath(c, 50); c.fill(); c.stroke();
      c.fillStyle = '#4a281d'; c.beginPath(); c.arc(-30, -6, 5, 0, 7); c.fill(); c.lineWidth = 4; for (const d of [-6, 12]) { c.beginPath(); c.arc(d - 12, 0, 14, -1, 1); c.stroke(); } c.restore();
    }
    c.fillStyle = i ? '#c9402c' : '#4a281d'; c.font = `900 62px ${T.FONT}`; c.fillText(money(k.worth), x, 226, 210);
  });
  c.fillStyle = '#4a281d'; c.font = `900 54px ${T.FONT}`; c.fillText('下一座幣塔', 208, 352, 244);
  for (let r = 0; r < 4; r++) for (let i = -1; i < 12; i++) {
    const x = i * 96 + (r % 2) * 48, y = 440 + r * 62;
    for (const [q, col] of [[62, '#2f7b72'], [46, '#fff1c9'], [32, '#5aa79a'], [16, '#fff1c9']] as const) { c.fillStyle = col; c.beginPath(); c.arc(x, y + 40, q, 0, 7); c.fill(); }
  }
});
/** 鯛魚燒的正面：烤色、魚鱗和眼睛 */
const bunTexture = () => T.canvasTexture(256, 256, (c, w) => {
  c.fillStyle = '#c67a34'; c.fillRect(0, 0, w, w); T.strokes(c, w, w, 26, ['#e8a75c', '#9c5522'], 0.25);
  c.strokeStyle = '#6b3a1c'; c.lineWidth = 9; c.lineCap = 'round';
  for (const [x, y] of [[112, 104], [112, 152], [150, 128], [74, 128]] as const) { c.beginPath(); c.arc(x, y, 24, -1.1, 1.1); c.stroke(); }
  for (const y of [100, 128, 156]) { c.beginPath(); c.moveTo(206, y); c.lineTo(236, 128 + (y - 128) * 1.9); c.stroke(); }
  c.fillStyle = '#fff1c9'; c.beginPath(); c.arc(46, 112, 15, 0, 7); c.fill(); c.fillStyle = '#33241f'; c.beginPath(); c.arc(44, 112, 9, 0, 7); c.fill();
});
type Pen = Pick<CanvasRenderingContext2D, 'moveTo' | 'quadraticCurveTo' | 'lineTo'>;
/** 鯛魚燒的輪廓，頭朝左；s 是半個身長 */
function fishPath(p: Pen, s: number) {
  p.moveTo(-s, 0); p.quadraticCurveTo(-s * 0.75, s * 0.62, -s * 0.1, s * 0.6); p.quadraticCurveTo(s * 0.32, s * 0.52, s * 0.52, s * 0.16);
  p.lineTo(s, s * 0.52); p.quadraticCurveTo(s * 0.8, 0, s, -s * 0.52); p.lineTo(s * 0.52, -s * 0.16); p.quadraticCurveTo(s * 0.32, -s * 0.52, -s * 0.1, -s * 0.6); p.quadraticCurveTo(-s * 0.75, -s * 0.62, -s, 0);
}

interface Loose { kind: number; p: THREE.Vector3; v: THREE.Vector3; r: number; life: number; won: boolean }

export class PusherMachine {
  readonly group = new THREE.Group();
  bed: Bed = { coins: [], t: 0, meter: 0 };
  private shelf = new THREE.Group();
  private arms: THREE.Group[] = [];
  private spots: THREE.Mesh[] = [];
  /** 兩支投幣桿剛投完幣，抖一下的剩餘秒數 */
  private kick = [0, 0];
  private gauge: THREE.Mesh;
  private gaugeGlow = new THREE.MeshBasicMaterial({ toneMapped: false });
  private level = 0;
  private plinth = new THREE.Group();
  private flag = new THREE.Group();
  private emblem = new THREE.Group();
  private piles: THREE.InstancedMesh[] = [];
  private bulbs = [new THREE.MeshBasicMaterial({ toneMapped: false }), new THREE.MeshBasicMaterial({ toneMapped: false })];
  private neon = new THREE.MeshBasicMaterial({ toneMapped: false });
  private lamp = new THREE.PointLight('#ffd08a', 1.5, 2.6, 1.4);
  /** 每枚金幣目前畫在多高、轉幾度；只影響畫面 */
  private looks = new WeakMap<Coin, { y: number; turn: number; /** 歪多少 */ lean: number; /** 離開投幣桿時的位置 */ from: THREE.Vector3 | null }>();
  private loose: Loose[] = [];
  private time = 0;
  private party = 0;
  private dummy = new THREE.Object3D();

  constructor() {
    const g = this.group, wood = T.woodTexture(), gold = goldPaint();
    const paint = std('#ffffff', T.repeat(lacquerTexture('#2c746d', '#3f948a', '#1d534f'), 2.5, 1.6), { roughness: 0.55 }), side = std('#245f5a', undefined, { roughness: 0.55 }), dark = std('#4b2026', wood), red = std('#b8443c', undefined, { roughness: 0.5 }), black = std('#1d1214');
    const put = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D = g, shadow = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = shadow; parent.add(o); return o; };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.02, parent: THREE.Object3D = g) => put(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, parent);

    // 底座與下半身
    box(1.42, 0.09, 1.14, dark, 0, 0.045, 0.1); box(1.36, 0.03, 1.08, gold, 0, 0.1, 0.1, 0.012);
    box(1.26, 0.6, 0.98, side, 0, 0.41, 0.1, 0.05); put(new THREE.PlaneGeometry(1.14, 0.5), paint, 0, 0.41, 0.592);
    put(plate(1.2, 0.56, 0.05, 0.012, 0.01, [[0, 0, 1.1, 0.46]]), gold, 0, 0.41, 0.585);
    // 正面的大貓掌徽章
    const crest = put(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 48), [gold, new THREE.MeshStandardMaterial({ map: faceTexture(0), roughness: 0.5 }), gold], 0, 0.41, 0.605); crest.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    for (const d of [-1, 1]) for (const k of [0, 1]) put(new THREE.SphereGeometry(0.022, 16, 12), red, d * (0.28 + k * 0.1), 0.41, 0.6);

    // 接金幣的盤子，在前緣下方
    box(1.26, 0.03, 0.2, side, 0, 0.715, FRONT + 0.06); box(1.3, 0.11, 0.035, gold, 0, 0.75, FRONT + 0.17, 0.015);
    // 檯面：中間是淡金屬色，兩側前段是掉出去的溝
    box(HALF_W * 2, 0.14, EDGE, std('#e9d3a6', T.repeat(T.woodTexture(), 1, 1), { roughness: 0.5 }), 0, DECK - 0.07, BACK + EDGE / 2, 0.008);
    box(HALF_W * 2, 0.022, 0.014, gold, 0, DECK - 0.012, FRONT + 0.004, 0.006);
    for (const d of [-1, 1]) {
      box(0.09, 0.02, EDGE - GATE + 0.02, black, d * (HALF_W + 0.05), DECK - 0.11, BACK + (GATE + EDGE) / 2, 0.005);
      // 護欄到 GATE 為止，再往前就會從兩側掉下去
      box(0.03, 0.09, GATE, gold, d * (HALF_W + 0.016), DECK + 0.03, BACK + GATE / 2, 0.01); put(new THREE.SphereGeometry(0.026, 18, 12), red, d * (HALF_W + 0.016), DECK + 0.085, BACK + GATE - 0.01);
      box(0.07, 0.3, 0.98, side, d * 0.6, DECK - 0.03, 0.1, 0.03); box(0.076, 0.022, 0.99, gold, d * 0.6, DECK + 0.125, 0.1, 0.01);
      // 玻璃與金色立柱
      put(new THREE.PlaneGeometry(0.6, 0.56), new THREE.MeshBasicMaterial({ color: '#cfeee8', transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }), d * 0.6, DECK + 0.41, 0.14, g, false).rotation.y = Math.PI / 2;
      put(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 14), gold, d * 0.6, DECK + 0.41, 0.44); put(new THREE.SphereGeometry(0.03, 18, 12), gold, d * 0.6, DECK + 0.7, 0.44);
      const bar = put(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 12), gold, d * 0.6, DECK + 0.69, 0.13); bar.rotation.x = Math.PI / 2;
    }

    // 後面的背箱：推板從底下伸出來，上面是插畫和招牌
    box(1.27, 0.98, 0.26, side, 0, DECK + 0.09 + 0.49, BACK - 0.15, 0.04); box(1.27, 0.5, 0.2, side, 0, DECK - 0.1, BACK - 0.18, 0.03);
    put(new THREE.PlaneGeometry(1.02, 0.6), new THREE.MeshBasicMaterial({ map: boardTexture(), color: '#eadfce', toneMapped: false }), 0, DECK + 0.4, BACK - 0.012, g, false);
    put(plate(1.12, 0.7, 0.05, 0.02, 0.012, [[0, 0, 1.0, 0.58]]), gold, 0, DECK + 0.4, BACK - 0.02);
    put(plate(1.14, 0.29, 0.07, 0.035, 0.014), gold, 0, DECK + 0.93, BACK - 0.03);
    put(new THREE.PlaneGeometry(0.88, 0.25), new THREE.MeshBasicMaterial({ map: signTexture('推推喵', '#2f7b72', '#123c42'), color: '#eee2d2', toneMapped: false }), 0, DECK + 0.93, BACK + 0.022, g, false);
    const dot = new THREE.SphereGeometry(0.0165, 10, 8), spots: THREE.Vector3[] = [];
    for (let i = 0; i < 14; i++) for (const y of [0.81, 1.05]) spots.push(new THREE.Vector3(-0.5 + i / 13, DECK + y, BACK + 0.022));
    for (let i = 0; i < 9; i++) for (const d of [-1, 1]) spots.push(new THREE.Vector3(d * 0.535, DECK + 0.1 + i * 0.075, BACK + 0.014));
    this.bulbs.forEach((m, b) => { const mine = spots.filter((_, i) => (i >> 1) % 2 === b), o = new THREE.InstancedMesh(dot, m, mine.length), mat = new THREE.Matrix4(); mine.forEach((p, i) => o.setMatrixAt(i, mat.setPosition(p))); g.add(o); });
    for (const d of [-1, 1]) { const tube = put(new THREE.CylinderGeometry(0.009, 0.009, 0.94, 8), this.neon, d * 0.6, DECK + 0.142, 0.1, g, false); tube.rotation.x = Math.PI / 2; }

    // 推板：前面是一排貓掌
    const face = T.canvasTexture(1024, 72, (c, w, h) => { c.fillStyle = '#b8443c'; c.fillRect(0, 0, w, h); T.strokes(c, w, h, 24, ['#ffffff', '#5b1a1a'], 0.12); c.fillStyle = '#ffd778'; for (let i = 0; i < 11; i++) T.pawPath(c, 50 + i * 92, h / 2 + 2, 22); });
    box(HALF_W * 2 - 0.004, SHELF, 0.5, std('#f0dfb8', undefined, { roughness: 0.45 }), 0, DECK + SHELF / 2, -0.25, 0.006, this.shelf);
    put(new THREE.PlaneGeometry(HALF_W * 2 - 0.02, SHELF - 0.004), std('#ffffff', face), 0, DECK + SHELF / 2, 0.002, this.shelf, false);
    box(HALF_W * 2 - 0.004, 0.01, 0.012, gold, 0, DECK + SHELF - 0.004, -0.004, 0.004, this.shelf); g.add(this.shelf);

    // 左右兩支投幣桿：掛在金色橫桿上，像鐘擺一樣擺動
    const beam = put(new THREE.CylinderGeometry(0.011, 0.011, 1.0, 12), gold, 0, PIVOT, BACK + LANE); beam.rotation.z = Math.PI / 2;
    for (const x of [-0.5, 0.5]) { const arm = put(new THREE.CylinderGeometry(0.011, 0.011, LANE + 0.02, 10), gold, x, PIVOT, BACK + LANE / 2); arm.rotation.x = Math.PI / 2; put(new THREE.SphereGeometry(0.02, 14, 10), red, x, PIVOT, BACK + LANE); }
    for (const x of [-ARM_X, ARM_X]) {
      const arm = new THREE.Group(); arm.position.set(x, PIVOT, BACK + LANE); g.add(arm); this.arms.push(arm);
      box(0.05, ARM, 0.012, red, 0, -ARM / 2, -0.018, 0.005, arm);
      for (const d of [-1, 1]) put(new THREE.CylinderGeometry(0.008, 0.008, ARM, 10), gold, d * 0.042, -ARM / 2, 0, arm);
      for (const y of [-0.055, -ARM + 0.012]) box(0.1, 0.014, 0.03, gold, 0, y, 0, 0.005, arm);
      put(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 36), red, 0, 0, 0, arm).rotation.x = Math.PI / 2;
      put(new THREE.TorusGeometry(0.046, 0.007, 10, 36), gold, 0, 0, 0.025, arm);
      put(new THREE.CircleGeometry(0.036, 28), new THREE.MeshStandardMaterial({ map: faceTexture(0), roughness: 0.5 }), 0, 0, 0.0265, arm, false);
      // 落點的光圈，幫忙抓時機
      const spot = put(new THREE.RingGeometry(0.03, 0.044, 32), new THREE.MeshBasicMaterial({ color: '#fff3a8', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }), x, DECK + SHELF + 0.035, BACK + LANE, g, false); spot.rotation.x = -Math.PI / 2; this.spots.push(spot);
    }
    // 幣塔計量管：掉進側溝的金幣會讓它慢慢亮起來
    const pipe = put(new THREE.CapsuleGeometry(0.021, GAUGE, 6, 16), new THREE.MeshBasicMaterial({ color: '#5b2a1c', transparent: true, opacity: 0.3, depthWrite: false }), GAUGE_X + GAUGE / 2, DECK + 0.361, BACK + 0.012, g, false); pipe.rotation.z = Math.PI / 2;
    for (const k of [0, 1]) { const cap = put(new THREE.CylinderGeometry(0.027, 0.027, 0.018, 20), gold, GAUGE_X + k * GAUGE, DECK + 0.361, BACK + 0.012); cap.rotation.z = Math.PI / 2; }
    const glow = new THREE.CylinderGeometry(0.0225, 0.0225, 1, 14); glow.rotateZ(Math.PI / 2); glow.translate(0.5, 0, 0);
    this.gauge = put(glow, this.gaugeGlow, GAUGE_X, DECK + 0.361, BACK + 0.012, g, false);
    // 幣塔底下的紅色圓盤和塔頂的小旗
    this.plinth.add(put(new THREE.CylinderGeometry(TOWER_R, TOWER_R, 0.008, 36), red, 0, 0.004, 0, this.plinth), this.flag);
    put(new THREE.CylinderGeometry(0.0025, 0.0025, 0.075, 8), gold, 0, 0.037, 0, this.flag);
    const pennant = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.05, 0.016), new THREE.Vector2(0, 0.032)]);
    put(new THREE.ShapeGeometry(pennant), std('#d8473a', undefined, { side: THREE.DoubleSide }), 0.002, 0.042, 0, this.flag);
    g.add(this.plinth);

    // 頂上會轉的大金幣
    this.emblem.position.set(0, DECK + 1.3, BACK - 0.13); g.add(this.emblem);
    const big = put(new THREE.CylinderGeometry(0.19, 0.19, 0.035, 56), [gold, new THREE.MeshStandardMaterial({ map: faceTexture(1), roughness: 0.45 }), new THREE.MeshStandardMaterial({ map: faceTexture(0), roughness: 0.45 })], 0, 0, 0, this.emblem); big.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    put(new THREE.TorusGeometry(0.19, 0.016, 10, 56), gold, 0, 0, 0, this.emblem); put(new THREE.CylinderGeometry(0.03, 0.06, 0.06, 20), gold, 0, DECK + 1.09, BACK - 0.13);

    // 金幣
    const flat = (r: number) => new THREE.CylinderGeometry(r, r, THICK, 26), skin = (k: number) => new THREE.MeshStandardMaterial({ map: faceTexture(k), roughness: 0.4, metalness: 0.15 });
    const fish = new THREE.Shape(); fishPath(fish as unknown as Pen, 0.052);
    const bun = new THREE.ExtrudeGeometry(fish, { depth: 0.012, bevelSize: 0.005, bevelThickness: 0.007, bevelSegments: 3, curveSegments: 8 }); bun.rotateX(-Math.PI / 2);
    const crust = T.repeat(bunTexture(), 1 / 0.112, 1 / 0.112); crust.offset.set(0.5, 0.5);
    const rim = goldPaint(), looks: [THREE.BufferGeometry, THREE.Material | THREE.Material[], number][] = [[flat(KINDS[0].r), [rim, skin(0), skin(0)], 240], [flat(KINDS[1].r), [std('#d8473a', undefined, { roughness: 0.4 }), skin(1), skin(1)], 40], [bun, [std('#ffffff', crust, { roughness: 0.7 }), std('#a8602a')], 20]];
    for (const [geo, m, n] of looks) { const o = new THREE.InstancedMesh(geo, m, n); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.raycast = () => {}; g.add(o); this.piles.push(o); }
    this.lamp.position.set(0, DECK + 0.75, 0.25); g.add(this.lamp);
  }

  /** 從這一邊投了一枚：投幣桿抖一下 */
  spit(side: Side) { this.kick[side] = 0.22; }

  /** 掉下去的金幣：贏的落進前面的盤子，輸的從側溝消失 */
  tumble(coins: Coin[], won: boolean) {
    for (const c of coins) {
      const y = this.looks.get(c)?.y ?? DECK, d = Math.sign(c.x);
      this.loose.push({ kind: c.kind, won, p: new THREE.Vector3(c.x, y, BACK + c.z), v: won ? new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.1, 0.24) : new THREE.Vector3(d * 0.25, 0, 0.02), r: 0, life: won ? 1.5 : 0.35 });
    }
    if (won && coins.length) this.party = Math.max(this.party, coins.some((c) => c.kind) ? 3.5 : 0.7);
  }
  /** 幣塔往前倒下，越上面的飛得越遠 */
  topple(tower: Coin) {
    for (let i = 0; i < TOWER_COINS; i++) {
      const s = towerSpot(i), up = i / TOWER_COINS;
      this.loose.push({ kind: 0, won: true, p: new THREE.Vector3(tower.x + s.x, DECK + s.y, BACK + tower.z + s.z), v: new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.15 + up * 0.25, 0.12 + up * 0.3), r: 0, life: 2.2 + Math.random() * 0.5 });
    }
    this.party = 4;
  }

  update(dt: number) {
    this.time += dt; this.party = Math.max(0, this.party - dt);
    const beat = Math.sin(this.time * 14) > 0, on = Math.floor(this.time * (this.party ? 9 : 1.8)) % 2;
    this.bulbs.forEach((m, i) => m.color.set(i === on ? '#fff0b0' : '#b5652a'));
    if (this.party) this.neon.color.set(beat ? '#fff3b8' : '#5fe0c8'); else this.neon.color.setHSL(0.46 + Math.sin(this.time * 0.9) * 0.05, 0.75, 0.62);
    this.lamp.intensity = this.party ? (beat ? 3 : 1.8) : 1.5;
    this.emblem.rotation.y += dt * (this.party > 1 ? 6 : 0.8);
    for (const side of [0, 1] as const) {
      const k = (this.kick[side] = Math.max(0, this.kick[side]! - dt)), arm = this.arms[side]!;
      arm.rotation.z = armAt(this.bed.t, side) * TILT; arm.scale.y = 1 + Math.sin((k / 0.22) * Math.PI) * 0.08;
      this.spots[side]!.position.x = aimAt(this.bed.t + ROLL, side);
    }
    const full = Math.min(1, this.bed.meter / TOWER_COINS);
    this.level += (full - this.level) * Math.min(1, dt * 5);
    this.gauge.scale.x = Math.max(0.001, this.level * GAUGE); this.gaugeGlow.color.set(full > 0.85 && beat ? '#ffd23f' : '#ee5a30');
    this.shelf.position.z = BACK + shelfAt(this.bed.t);
    this.placeCoins(dt);
  }

  private placeCoins(dt: number) {
    const count = [0, 0, 0], list = this.bed.coins, o = this.dummy;
    const draw = (kind: number, x: number, y: number, z: number, rx: number, ry: number, s = 1) => {
      const pile = this.piles[kind]!, n = count[kind]!;
      if (n >= pile.instanceMatrix.count) return;
      o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.scale.setScalar(s); o.updateMatrix(); pile.setMatrixAt(n, o.matrix); count[kind] = n + 1;
    };
    this.plinth.visible = false;
    list.forEach((c) => {
      if (c.kind === TOWER) {
        // 蓋塔時一枚一枚疊上去；被推動時輕輕搖晃
        const n = Math.ceil((1 - c.air / RISE) * TOWER_COINS), sway = Math.max(0, c.z - 0.5) * Math.sin(this.time * 7) * 0.5;
        this.plinth.visible = true; this.plinth.position.set(c.x, DECK, BACK + c.z);
        for (let k = 0; k < n; k++) { const s = towerSpot(k); draw(0, c.x + s.x + s.y * sway, DECK + s.y, BACK + c.z + s.z + s.y * Math.max(0, c.z - 0.5) * 1.2, 0, k * 2.4); }
        const top = towerSpot(TOWER_COINS - 1); this.flag.visible = !c.air; this.flag.position.set(top.x + top.y * sway, top.y + THICK / 2, top.z + top.y * Math.max(0, c.z - 0.5) * 1.2);
        return;
      }
      const base = DECK + THICK / 2 + (c.up ? SHELF : 0), dropping = c.up && c.air > 0;
      let look = this.looks.get(c);
      if (!look) this.looks.set(c, look = { y: base + c.level * THICK, turn: ((c.x * 57.3 + c.z * 91.7) % 1) * (c.kind ? 0.9 : 6.28), lean: dropping ? 1 : 0, from: null });
      if (dropping) {
        const side: Side = c.x > 0 ? 1 : 0, angle = armAt(this.bed.t, side) * TILT;
        if (c.air > FALL) {
          // 立著在桿子裡滾下來
          const k = 1 - (c.air - FALL) / ROLL, p = along(side, angle, k * k * ARM);
          look.y = p.y; look.from = null; draw(c.kind, p.x, p.y, p.z, Math.PI / 2, look.turn + k * 4);
        } else {
          // 離開桿子，翻一圈掉到落點
          look.from ??= along(side, angle, ARM);
          const k = 1 - c.air / FALL, to = base + landing(c, list) * THICK;
          look.y = THREE.MathUtils.lerp(look.from.y, to, k * k);
          draw(c.kind, THREE.MathUtils.lerp(look.from.x, c.x, k), look.y, THREE.MathUtils.lerp(look.from.z, BACK + c.z, k), Math.PI / 2 + k * Math.PI * 1.5, look.turn + 4);
        }
        look.lean = 0;
        return;
      }
      // 疊在上面的稍微歪一點，看起來比較自然
      const floor = base + c.level * THICK, tip = c.level ? Math.sin(look.turn * 9) * 0.09 : 0;
      look.lean += (tip - look.lean) * Math.min(1, dt * 10); look.y += (floor - look.y) * Math.min(1, dt * 18);
      draw(c.kind, c.x, look.y, BACK + c.z, look.lean, look.turn);
    });
    this.loose = this.loose.filter((c) => (c.life -= dt) > 0);
    for (const c of this.loose) {
      c.v.y -= 4.5 * dt; c.p.addScaledVector(c.v, dt); c.r += dt * 9; c.p.x = THREE.MathUtils.clamp(c.p.x, -0.55, 0.55);
      if (c.won && c.p.y < 0.742 && c.p.z > FRONT - 0.02) { c.p.y = 0.742; c.v.set(0, 0, 0); c.r = 0; }
      else if (c.won && c.p.y < DECK + 0.02 && c.p.z <= FRONT) { c.p.y = DECK + 0.02; c.v.y = 0; c.v.z = Math.max(c.v.z, 0.3); }
      draw(c.kind, c.p.x, c.p.y, Math.min(c.p.z, FRONT + 0.115), c.r, 0, Math.min(1, c.life * 5));
    }
    this.piles.forEach((p, k) => { p.count = count[k]!; p.instanceMatrix.needsUpdate = true; });
  }

  /** 低頭看檯面的視角 */
  cameraPose(aspect: number) {
    const at = this.group.position, tall = aspect < 1, side = aspect >= 1.5;
    return {
      pos: new THREE.Vector3(at.x, 1.86, at.z + 1.5), look: new THREE.Vector3(at.x, tall ? 0.98 : side ? 1.14 : 1.0, at.z + 0.04),
      fov: tall ? THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(0.44 / aspect)), 60, 86) : side ? 56 : 66,
    };
  }
}
