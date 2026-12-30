/** 店裡的貓與玩家的貓掌（立體），以及票面上的平面貓頭。 */
import * as THREE from 'three';
import { crayonize, crayonMesh, type CrayonMesh } from './crayon.ts';
import { blend, ellipsoid, limb, rope, sculpt, type Sdf } from './sculpt.ts';
import { pawPath } from './textures.ts';

type Ctx = CanvasRenderingContext2D;
export type Coat = 'siamese' | 'tabby' | 'black';
/** 立體貓咪的花色 */
export type Fur = 'siamese' | 'tabby' | 'black' | 'puff' | 'choco' | 'calico' | 'tuxedo' | 'gray' | 'mochi' | 'silver' | 'chestnut';

const LOOK = {
  siamese: { fur: '#f6ead9', dark: '#54403a', edge: '#e6d3bf', ring: '#fff6e6', pupil: '#2c211f' },
  tabby: { fur: '#d98a48', dark: '#73381a', edge: '#6b452c', ring: '#fffaf0', pupil: '#1c1412' },
  black: { fur: '#17151a', dark: '#17151a', edge: '#17151a', ring: '#fbefd8', pupil: '#17151a' },
} as const;

/** 頭部剪影。s 為半個頭寬，(x, y) 是頭的中心。 */
export function headPath(c: Ctx, x: number, y: number, s: number) {
  const p = (a: number, b: number) => [x + a * s, y + b * s] as const;
  c.beginPath();
  c.moveTo(...p(-0.6, 0.84));
  c.bezierCurveTo(...p(-0.92, 0.72), ...p(-1.04, 0.42), ...p(-1.0, 0.02));
  c.bezierCurveTo(...p(-0.98, -0.42), ...p(-0.92, -0.78), ...p(-0.8, -1.04));
  c.quadraticCurveTo(...p(-0.7, -1.24), ...p(-0.54, -1.06));
  c.bezierCurveTo(...p(-0.42, -0.9), ...p(-0.34, -0.7), ...p(-0.27, -0.53));
  c.quadraticCurveTo(...p(0, -0.6), ...p(0.27, -0.53));
  c.bezierCurveTo(...p(0.34, -0.7), ...p(0.42, -0.9), ...p(0.54, -1.06));
  c.quadraticCurveTo(...p(0.7, -1.24), ...p(0.8, -1.04));
  c.bezierCurveTo(...p(0.92, -0.78), ...p(0.98, -0.42), ...p(1.0, 0.02));
  c.bezierCurveTo(...p(1.04, 0.42), ...p(0.92, 0.72), ...p(0.6, 0.84));
  c.quadraticCurveTo(...p(0, 0.98), ...p(-0.6, 0.84));
  c.closePath();
}

function earPath(c: Ctx, x: number, y: number, s: number, side: number) {
  const p = (a: number, b: number) => [x + side * a * s, y + b * s] as const;
  c.beginPath(); c.moveTo(...p(0.42, -0.5)); c.quadraticCurveTo(...p(0.54, -0.86), ...p(0.68, -1.0));
  c.quadraticCurveTo(...p(0.82, -0.78), ...p(0.86, -0.38)); c.closePath();
}

const glow = (c: Ctx, x: number, y: number, r: number, color: string, hold = 0.45) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(hold, color); g.addColorStop(1, color + '00');
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
};

/** 胖胖的條紋：起點粗、尾端細 */
function stripe(c: Ctx, x0: number, y0: number, x1: number, y1: number, w: number) {
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    c.beginPath(); c.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, (w / 2) * (1 - t * 0.55), 0, 7); c.fill();
  }
}

export function drawHead(c: Ctx, coat: Coat, x: number, y: number, s: number) {
  const k = LOOK[coat];
  headPath(c, x, y, s); c.fillStyle = k.fur; c.fill();
  c.save(); headPath(c, x, y, s); c.clip();
  if (coat === 'siamese') {
    c.save(); c.scale(1, 0.86); glow(c, x, (y + 0.28 * s) / 0.86, s * 0.86, k.dark, 0.38); c.restore();
    for (const d of [-1, 1]) {
      glow(c, x + d * 0.72 * s, y - 0.95 * s, s * 0.56, k.dark, 0.55);
      earPath(c, x, y + 0.06 * s, s * 0.95, d); c.fillStyle = '#a58474'; c.fill();
    }
  } else if (coat === 'tabby') {
    for (const d of [-1, 1]) { earPath(c, x, y, s, d); c.fillStyle = '#efb596'; c.fill(); }
    c.fillStyle = k.dark;
    for (const d of [-0.2, 0, 0.2]) stripe(c, x + d * s, y - 0.56 * s, x + d * 0.8 * s, y - (d ? 0.24 : 0.16) * s, s * 0.11);
    for (const d of [-1, 1]) for (const e of [0.1, 0.42]) stripe(c, x + d * 1.02 * s, y + e * s, x + d * 0.66 * s, y + (e + 0.03) * s, s * 0.15);
    glow(c, x, y + 0.92 * s, s * 0.42, '#f7dcae', 0.5);
    c.fillStyle = k.dark; c.beginPath(); c.ellipse(x, y + 0.46 * s, s * 0.055, s * 0.04, 0, 0, 7); c.fill();
  }
  c.restore();
  if (coat === 'tabby') { headPath(c, x, y, s); c.strokeStyle = k.dark; c.lineWidth = s * 0.055; c.stroke(); }
}

/** 圓圈眼睛；黑貓是「圈」，其他貓也一樣是白圈黑瞳 */
export function drawEye(c: Ctx, coat: Coat, x: number, y: number, r: number) {
  c.fillStyle = LOOK[coat].ring; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = LOOK[coat].pupil; c.beginPath(); c.arc(x, y, r * 0.69, 0, 7); c.fill();
}

/** 票面與海報上用的平面貓頭 */
export function drawCatFace(c: Ctx, coat: Coat, x: number, y: number, s: number) {
  drawHead(c, coat, x, y, s);
  for (const d of [-1, 1]) drawEye(c, coat, x + d * s * 0.38, y + s * 0.22, s * 0.19);
}

// ---------- 立體造型。單位：半個頭寬 = 1 ----------
/** 同一個造型只計算一次 */
const lazy = <T>(make: () => T) => { let v: T | undefined; return () => (v ??= make()); };

/** 頭的中心在原點，面向 +z。大耳朵與頭平滑連在一起。 */
const headGeometry = lazy(() => {
  const ear = (d: number) => { const f = limb([d * 0.58, 0.22, 0], [d * 0.69, 1.02, 0], 0.37, 0.075); return ((x, y, z) => f(x, y, z * 1.45 + 0.04) * 0.8) as Sdf; };
  return sculpt(blend(0.2, ellipsoid([0, -0.17, 0], [1, 0.74, 0.84]), ear(-1), ear(1)), [-1.2, -1.05, -1], [1.2, 1.25, 1], 0.045);
});
const torso: Sdf = (x, y, z) => limb([0, 0.98, 0], [0, 1.95, 0], 1.08, 0.6)(x, y, z * 1.1) * 0.92;
/** 切平底部，坐得穩 */
const seated = (f: Sdf): Sdf => (x, y, z) => Math.max(f(x, y, z), -y);
/** 坐姿：圓屁股、圓胸口，前腳分開站直，後腳掌從兩側露出來 */
const sitBody = lazy(() => sculpt(seated(blend(0.15,
  blend(0.4, ellipsoid([0, 0.72, -0.14], [0.98, 0.84, 0.88]), ellipsoid([0, 1.28, 0.1], [0.7, 0.72, 0.62])),
  ...[-1, 1].flatMap((d) => [
    limb([d * 0.31, 1.05, 0.46], [d * 0.33, 0.2, 0.74], 0.24, 0.19), ellipsoid([d * 0.34, 0.15, 0.86], [0.25, 0.17, 0.29]),
    ellipsoid([d * 0.7, 0.5, 0.1], [0.42, 0.52, 0.62]), ellipsoid([d * 0.82, 0.14, 0.62], [0.24, 0.16, 0.36]),
  ]))), [-1.3, -0.12, -1.2], [1.3, 2.15, 1.35], 0.05));
const clerkBody = lazy(() => sculpt(seated(torso), [-1.3, -0.12, -1.2], [1.3, 2.75, 1.2], 0.07));
/** 領巾：貼著身體外側的一圈布，前面垂下三角形 */
const scarf = lazy(() => sculpt((x, y, z) => {
  const low = 1.98 - (z > 0 ? Math.max(0, 0.78 - Math.abs(x) * 1.25) : 0);
  return Math.max(Math.abs(torso(x, y, z) - 0.05) - 0.05, (low - y) * 0.7, y - 2.3);
}, [-0.95, 1, -0.95], [0.95, 2.5, 1.2], 0.04));
const armGeometry = lazy(() => sculpt(limb([0, 0, 0], [0, -1.3, 0], 0.24, 0.22), [-0.4, -1.7, -0.4], [0.4, 0.4, 0.4], 0.05));
const tailGeometry = lazy(() => sculpt(rope([[0, 0, 0], [0.75, 0.05, -0.1], [1.2, 0.55, -0.1], [1.15, 1.2, -0.05], [0.8, 1.4, 0], [0.62, 1.12, 0]], 0.19), [-0.4, -0.4, -0.5], [1.7, 1.9, 0.4], 0.05));
/** 坐著時尾巴貼著地面，繞到身體旁邊 */
const wrapTail = lazy(() => sculpt(rope([[0, 0, 0], [0.55, -0.02, 0.08], [0.82, 0, 0.5], [0.78, 0.1, 0.95], [0.66, 0.36, 1.2]], 0.17), [-0.4, -0.4, -0.4], [1.3, 0.8, 1.6], 0.05));
const loafGeometry = lazy(() => sculpt(seated(blend(0.3, ellipsoid([0, 0.62, 0], [1.75, 0.95, 1]), ellipsoid([0.95, 0.75, 0.25], [0.75, 0.7, 0.75]),
  rope([[-1.5, 0.2, 0.3], [-1.2, 0.18, 0.95], [-0.3, 0.17, 1.12], [0.35, 0.17, 1.1]], 0.17))), [-2, -0.12, -1.3], [2, 1.9, 1.5], 0.07));

class Head {
  readonly group = new THREE.Group();
  private mesh: CrayonMesh;
  constructor(coat: Fur, scale: number, raise: number) {
    this.mesh = crayonMesh(headGeometry(), { coat, part: 'head', scale });
    this.mesh.position.y = raise * scale;
    this.group.add(this.mesh);
  }
  /** open：1 睜開、接近 0 閉上；look：瞳孔左右偏移 */
  eyes(open: number, look: number) {
    this.mesh.material.uniforms.uBlink!.value = open; this.mesh.material.uniforms.uLook!.value = look;
  }
}

/** 喝采動作。有手的店員全部都會；沒有手的貓只做 BODY_MOVES。 */
export type Move = 'wave' | 'clap' | 'pump' | 'dance' | 'spin' | 'banzai' | 'beckon' | 'hop';
const ARM_MOVES: Move[] = ['wave', 'clap', 'pump', 'dance', 'spin', 'banzai'];
const BODY_MOVES: Move[] = ['hop', 'dance', 'spin'];
/** 長時間喝采時，每個動作表演幾秒 */
const MOVE_TIME = 1.7;

/** 坐著的貓。底部在 y = 0，面向 +z，高約 1.2 公尺。 */
export class SittingCat {
  readonly root = new THREE.Group();
  private head: Head;
  private body = new THREE.Group();
  private tail: CrayonMesh;
  private arms: CrayonMesh[] = [];
  private time = Math.random() * 9;
  private blinkAt = 2 + Math.random() * 3;
  private excite = 0;
  private move: Move = 'hop';
  private moveTime = 0;
  /** 還沒轉完的角度；喝采提早結束也會轉完，不會突然跳回 */
  private spinLeft = 0;
  private turn = 0;
  private look = 0;
  /** 低頭看櫃台上的東西 */
  reading = false;
  private static readonly U = 0.29;
  /** 脖子的高度 */
  private neck: number;

  constructor(coat: Fur, opt: { clerk?: boolean; scarf?: string } = {}) {
    const U = SittingCat.U;
    this.neck = opt.clerk ? 2.12 : 1.74;
    this.body.add(crayonMesh(opt.clerk ? clerkBody() : sitBody(), { coat, part: 'body', scale: U }));
    // 轉動軸在脖子，頭才會自然地歪
    this.head = new Head(coat, U, 0.75);
    this.head.group.position.set(0, this.neck * U, 0.06 * U);
    this.tail = crayonMesh(opt.clerk ? tailGeometry() : wrapTail(), { coat, part: 'tail', scale: U });
    this.tail.position.set(0.5 * U, 0.2 * U, -0.62 * U);
    if (opt.clerk) this.tail.position.set(0.55 * U, 0.24 * U, -0.72 * U);
    if (opt.clerk) {
      this.body.add(crayonMesh(scarf(), { coat: 'plain', color: opt.scarf ?? '#2f8175', scale: U, fuzz: 0.004 }));
      const bell = crayonMesh(new THREE.SphereGeometry(0.17, 20, 14), { coat: 'plain', color: '#efb947', scale: U, fuzz: 0.003 });
      bell.position.set(0, 1.86 * U, 0.8 * U);
      this.body.add(bell);
      for (const d of [-1, 1]) {
        const arm = crayonMesh(armGeometry(), { coat, part: 'arm', scale: U });
        arm.position.set(d * 0.6 * U, 1.62 * U, 0.38 * U);
        this.arms.push(arm); this.body.add(arm);
      }
    }
    this.root.add(this.body, this.head.group, this.tail);
  }

  /** 不指定動作時，隨機挑一個和上次不同的 */
  cheer(seconds: number, move?: Move) {
    this.excite = Math.max(this.excite, seconds);
    this.begin(move ?? this.another());
  }
  private another() {
    const list = (this.arms.length ? ARM_MOVES : BODY_MOVES).filter((m) => m !== this.move);
    return list[Math.floor(Math.random() * list.length)]!;
  }
  private begin(move: Move) {
    this.move = move; this.moveTime = 0;
    if (move === 'spin' && this.spinLeft <= 0) this.spinLeft = Math.PI * 2;
  }
  /** 每個動作的姿勢：跳起高度、身體側傾、歪頭、瞇眼，以及 d 側手臂的 [前舉, 外張] */
  private pose(m: number): { hop: number; lean: number; tilt: number; squint?: boolean; arm: (d: number) => [number, number] } {
    const s = Math.sin;
    switch (this.move) {
      case 'clap': return { hop: Math.abs(s(m * 7)) * 0.35, lean: 0, tilt: s(m * 3.5) * 0.1, squint: true, arm: (d) => [-1.95, -d * (0.27 + 0.42 * s(m * 12))] };
      case 'pump': return { hop: Math.abs(s(m * 6)) * 0.6, lean: s(m * 6) * 0.05, tilt: s(m * 6) * 0.1, arm: (d) => s(m * 6) * d > 0 ? [-2.95, d * 0.4] : [-1.35, d * 0.15] };
      case 'dance': return { hop: Math.abs(s(m * 5)) * 0.3, lean: s(m * 5) * 0.15, tilt: s(m * 5) * 0.16, arm: (d) => [-2.4, d * 0.65 - s(m * 5) * 0.6] };
      case 'spin': return { hop: m < 0.9 ? s(m / 0.9 * Math.PI) * 1.3 : Math.abs(s(m * 8)) * 0.5, lean: 0, tilt: 0, arm: (d) => m < 0.9 ? [-1.9, d * 1.1] : [-2.8, d * 0.75] };
      case 'banzai': { const up = s(m * 7.4 - 1.2) > -0.25; return { hop: Math.max(0, s(m * 7.4 - 1.2)) * 1.1, lean: 0, tilt: 0, arm: (d) => up ? [-3, d * 0.55] : [-1.3, -d * 0.05] }; }
      case 'beckon': return { hop: 0, lean: -0.04, tilt: -0.12, arm: (d) => d > 0 ? [-2.35 + s(m * 11) * 0.4, 0.5] : [-1.2, 0.12] };
      default: return { hop: Math.abs(s(m * 8)), lean: 0, tilt: s(m * 8) * 0.08, arm: (d) => [-2.75, d * (0.85 + s(m * 15) * 0.18)] };
    }
  }

  update(dt: number, player: THREE.Vector3) {
    this.time += dt;
    const t = this.time, U = SittingCat.U, ease = (k: number) => Math.min(1, dt * k);
    this.excite = Math.max(0, this.excite - dt);
    const on = this.excite > 0;
    this.moveTime += dt;
    if (on && this.moveTime > MOVE_TIME && this.excite > 0.6) this.begin(this.another());
    const act = on ? this.pose(this.moveTime) : null;
    const p = this.root.parent!.worldToLocal(player.clone()).sub(this.root.position);
    const yaw = THREE.MathUtils.clamp(Math.atan2(p.x, p.z), -1.5, 1.5);
    // 頭先轉，身體跟一點點，眼珠再補上剩下的
    this.turn += (yaw * 0.25 - this.turn) * ease(3);
    this.spinLeft = Math.max(0, this.spinLeft - dt * 7);
    this.root.rotation.y = this.turn - this.spinLeft;
    this.root.rotation.z += ((act?.lean ?? 0) - this.root.rotation.z) * ease(14);
    const h = this.head.group;
    h.rotation.y += (THREE.MathUtils.clamp(yaw * 0.75, -0.95, 0.95) - h.rotation.y) * ease(4.5);

    const hop = act?.hop ?? 0, breathe = Math.sin(t * 1.9) * 0.012;
    this.body.position.y = hop * 0.12;
    this.body.scale.set(1 - breathe * 0.6, 1 + breathe, 1 - breathe * 0.6);
    h.position.y = this.neck * U * this.body.scale.y + hop * 0.14;
    h.rotation.z = Math.sin(t * 0.8) * 0.05 + (act?.tilt ?? 0);
    h.rotation.x += ((this.reading ? 0.42 : 0) + Math.sin(t * 0.53) * 0.03 - h.rotation.x) * ease(7);
    // 貼地的尾巴只左右輕掃，才不會穿進椅墊
    const sway = this.arms.length ? 1 : 0.4;
    this.tail.rotation.z = Math.sin(t * (on ? 9 : 1.5)) * 0.14 * (this.arms.length ? 1 : 0);
    this.tail.rotation.y = Math.sin(t * (on ? 7 : 1.1) + 1) * 0.2 * sway;
    this.tail.position.y = (this.arms.length ? 0.24 : 0.2) * U + this.body.position.y;

    const wander = Math.sin(t * 0.37) > 0.86 ? 0.045 : 0;
    this.look += (THREE.MathUtils.clamp((yaw - h.rotation.y) * 0.1, -0.05, 0.05) + wander - this.look) * ease(8);
    if (t > this.blinkAt + 0.14) this.blinkAt = t + 1.6 + Math.random() * 4;
    this.head.eyes(t > this.blinkAt || act?.squint ? 0.16 : 1, this.look);

    this.arms.forEach((a, i) => {
      const d = i ? 1 : -1;
      const goal = act ? act.arm(d) : [-1.2 + Math.sin(t * 1.3 + i) * 0.015, -d * 0.12], k = ease(act ? 18 : 9);
      a.rotation.x += (goal[0]! - a.rotation.x) * k; a.rotation.z += (goal[1]! - a.rotation.z) * k;
    });
  }
}

/** 窩成一團睡覺的黑貓「黑巧」 */
export class LoafCat {
  readonly root = new THREE.Group();
  private head = new Head('choco', 0.105, 0.6);
  private body: CrayonMesh;
  private time = 0;
  private awake = 0;
  constructor() {
    this.body = crayonMesh(loafGeometry(), { coat: 'choco', part: 'body', scale: 0.115 });
    this.head.group.position.set(0.115, 0.075, 0.05); this.head.group.rotation.y = 0.12;
    this.root.add(this.body, this.head.group);
  }
  pet() { this.awake = 2.5; }
  update(dt: number) {
    this.time += dt; this.awake = Math.max(0, this.awake - dt);
    this.head.eyes(this.awake > 0 ? 1 : 0.13, 0);
    const b = Math.sin(this.time * 1.4);
    this.body.scale.y = 0.115 * (1 + b * 0.025);
    const lift = this.awake > 0 ? 0.03 : 0;
    this.head.group.position.y += (0.075 + b * 0.002 + lift - this.head.group.position.y) * Math.min(1, dt * 8);
  }
}

const pawGeometry = lazy(() => sculpt(blend(0.45, limb([0, -1.15, 0], [0, -17, 0], 1, 1.35), ellipsoid([0, -1.05, 0.05], [1.12, 1.15, 0.95]),
  ellipsoid([-0.6, -0.42, 0.1], [0.42, 0.5, 0.5]), ellipsoid([0, -0.28, 0.12], [0.42, 0.5, 0.52]), ellipsoid([0.6, -0.42, 0.1], [0.42, 0.5, 0.5])),
  [-1.7, -18.6, -1.7], [1.7, 0.5, 1.7], 0.13));
/** 玩家的黑貓掌。原點在掌尖，手臂往 -y 延伸，掌背朝 +z。半徑約 3.1 公分。 */
export const makePaw = (): THREE.Mesh => crayonMesh(pawGeometry(), { coat: 'black', part: 'paw', scale: 0.031, fuzz: 0.0024, grain: 720 });

/** 貓掌拿的硬幣：有厚度，正反面是蠟筆畫。圓心在原點，正面朝 +y。 */
export function makeCoin(): THREE.Mesh {
  const el = document.createElement('canvas'); el.width = el.height = 256;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = '#c98a30'; c.fillRect(0, 0, 256, 256);
  c.fillStyle = '#f2bd4b'; c.beginPath(); c.arc(128, 128, 112, 0, 7); c.fill();
  c.strokeStyle = '#ffe39a'; c.lineWidth = 11; c.beginPath(); c.arc(128, 128, 92, 0, 7); c.stroke();
  c.fillStyle = '#b9792a'; pawPath(c, 128, 132, 58);
  c.putImageData(crayonize(c, 256, 256, 1.6), 0, 0);
  const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const face = new THREE.MeshBasicMaterial({ map, toneMapped: false }), side = new THREE.MeshBasicMaterial({ color: '#a86c22', toneMapped: false });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.029, 0.006, 40), [side, face, face]);
  m.castShadow = true;
  return m;
}
