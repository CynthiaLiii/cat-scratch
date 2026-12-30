import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { LoafCat, SittingCat } from './cat.ts';
import { GUESTS } from './guests.ts';
import { tintSprites } from './crayon.ts';
import * as T from './textures.ts';
import { ticketPreview, TICKET_ASPECT } from './ticketArt.ts';
import { PRICES, PRODUCTS } from './economy.ts';
import { CANS_PER_SHIFT, SHELF_SLOTS } from './state.ts';

export const ROOM = { x: 4.6, z: 4, h: 3.2 };
/** 俯視的碰撞方塊 */
export interface Block { x0: number; x1: number; z0: number; z1: number }

export interface Interactable {
  object: THREE.Object3D;
  /** 回傳提示文字；null 表示目前不能互動 */
  label: () => string | null;
  action: () => void;
}

export const TICKET_W = 0.25;
const TICKET_H = TICKET_W / TICKET_ASPECT;

const std = (color: string, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...(map ? { map } : {}), ...extra });

export class World {
  readonly scene = new THREE.Scene();
  readonly blocks: Block[] = [];
  readonly clerk = new SittingCat('puff', { clerk: true });
  readonly visitor = new SittingCat('tabby');
  /** 坐在店裡的客人 */
  readonly mochi = new SittingCat(GUESTS.mochi.coat);
  readonly latte = new SittingCat(GUESTS.latte.coat);
  readonly loaf = new LoafCat();
  readonly slots: THREE.Mesh[] = [];
  readonly cans: THREE.Group[] = [];
  readonly counter = new THREE.Group();
  readonly desk = new THREE.Group();
  readonly bin = new THREE.Group();
  readonly trash = new THREE.Group();
  private balls: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; land: () => void }[] = [];
  private litter: THREE.Mesh[] = [];
  readonly clock = new THREE.Group();
  private tagTextures: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; serial: number | null }[] = [];
  private wood = T.woodTexture();
  private m = {
    dark: std('#7b4a30', this.wood), mid: std('#a5683f', this.wood), light: std('#c98d57', this.wood),
    beam: std('#6d412c', this.wood), cream: std('#f1e3c8'), brass: std('#e0a840', undefined, { metalness: 0.45, roughness: 0.4 }),
  };
  private hemi = new THREE.HemisphereLight('#fff3dc', '#a8714b', 1.5);
  private sun = new THREE.DirectionalLight('#ffdfad', 2.2);
  private lamps: THREE.PointLight[] = [];
  private bulbs = new THREE.MeshBasicMaterial({ color: '#ffd778' });
  private views = { day: T.viewTexture(false), night: T.viewTexture(true) };
  private glass = new THREE.MeshBasicMaterial({ map: this.views.day });
  private deskLamp = new THREE.PointLight('#ffe2ae', 0, 2.6, 1.2);
  private sprite = new THREE.Color();
  private flicker = 0;
  private nightMix = 0;
  private gold = 0;
  private hands: THREE.Object3D[] = [];
  readonly secretDoor = new THREE.Group();
  private leaf = new THREE.Group();
  private seep = new THREE.PointLight('#ffb050', 1, 2.2, 1.6);
  /** 門打開的角度目標：0 關著，0.4 虛掩，1.5 全開 */
  doorOpen = 0;
  /** 門自己開一條縫的剩餘秒數 */
  tease = 0;
  /** 提示過了、還沒開：門縫的光亮一點 */
  lure = false;

  constructor() {
    this.scene.background = new THREE.Color('#2a1a1c');
    this.buildRoom();
    this.buildLights();
    this.buildCounter();
    this.buildDesk();
    this.buildRacks();
    this.buildProps();
    this.buildCans();
  }

  private add<O extends THREE.Object3D>(o: O, parent: THREE.Object3D = this.scene): O { parent.add(o); return o; }

  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, r = 0.02) {
    const o = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)) : new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    return this.add(o, parent);
  }
  private plane(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = this.scene) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true;
    return this.add(o, parent);
  }
  private cyl(r0: number, r1: number, h: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, seg = 20) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m);
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true;
    return this.add(o, parent);
  }

  private buildRoom() {
    const { x: X, z: Z, h: H } = ROOM;
    const floor = this.plane(X * 2, Z * 2, std('#ffffff', T.repeat(T.floorTexture(), 2.4, 2)), 0, 0, 0);
    floor.rotation.set(-Math.PI / 2, 0, 0);
    const ceil = this.plane(X * 2, Z * 2, std('#cfa57c', T.repeat(T.woodTexture(), 3, 3)), 0, H, 0);
    ceil.rotation.set(Math.PI / 2, 0, 0);

    const wall = (len: number, x: number, z: number, ry: number) => {
      const map = T.repeat(T.wallTexture(), len / 1.1, 1);
      this.plane(len, H, std('#ffffff', map), x, H / 2, z, ry);
    };
    wall(X * 2, 0, -Z, 0); wall(X * 2, 0, Z, Math.PI); wall(Z * 2, -X, 0, Math.PI / 2); wall(Z * 2, X, 0, -Math.PI / 2);

    // 護牆板、頂線、柱與橫梁
    for (const [y, h, d, m] of [[0.42, 0.84, 0.06, this.m.mid], [0.87, 0.07, 0.11, this.m.dark], [0.07, 0.14, 0.1, this.m.dark], [H - 0.08, 0.16, 0.14, this.m.beam]] as const) {
      for (const s of [-1, 1]) {
        this.box(X * 2, h, d, m, 0, y, s * (Z - d / 2), this.scene, 0);
        this.box(d, h, Z * 2, m, s * (X - d / 2), y, 0, this.scene, 0);
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(0.26, H, 0.26, this.m.beam, sx * (X - 0.1), H / 2, sz * (Z - 0.1));
    for (const z of [-2.4, 0, 2.4]) this.box(X * 2, 0.2, 0.22, this.m.beam, 0, H - 0.12, z);

    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.45, 48), std('#ffffff', T.rugTexture(), { transparent: true }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.012, 0.55); rug.receiveShadow = true;
    this.add(rug);

    this.window(-2.75, 1.85, Z - 0.02, Math.PI, 1.7, 1.25);
    this.window(-3.2, 2.0, -Z + 0.02, 0, 1.0, 0.95);
    this.buildSecretDoor();

    // 門
    const door = this.add(new THREE.Group());
    door.position.set(1.4, 0, Z - 0.07); door.rotation.y = Math.PI;
    this.box(1.3, 2.4, 0.12, this.m.dark, 0, 1.2, 0, door);
    this.box(1.08, 2.24, 0.14, std('#3f7f86', this.wood), 0, 1.13, 0.02, door);
    const pane = new THREE.Mesh(new THREE.CircleGeometry(0.29, 32), this.glass); pane.position.set(0, 1.62, 0.1); door.add(pane);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 32), this.m.light); ring.position.set(0, 1.62, 0.1); door.add(ring);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), this.m.brass); knob.position.set(0.41, 1.05, 0.14); door.add(knob);
    this.box(0.9, 0.02, 0.5, std('#5f4a3e'), 1.4, 0.012, Z - 0.45);
  }

  /** 店員旁邊的門：平常關著，門縫透光 */
  private buildSecretDoor() {
    const g = this.add(this.secretDoor); g.position.set(2.72, 0, -ROOM.z + 0.12);
    for (const x of [-0.57, 0.57]) this.box(0.12, 2.28, 0.14, this.m.beam, x, 1.14, 0, g);
    this.box(1.26, 0.13, 0.14, this.m.beam, 0, 2.27, 0, g);
    this.plane(1.04, 2.22, new THREE.MeshBasicMaterial({ map: T.glowTexture() }), 0, 1.11, -0.002, 0, g);
    const leaf = this.add(this.leaf, g); leaf.position.set(0.5, 0, 0.03);
    this.box(0.985, 2.15, 0.06, std('#8d3a45', this.wood), -0.5, 1.105, 0, leaf);
    for (const y of [0.55, 1.5]) this.box(0.7, y < 1 ? 0.7 : 0.9, 0.02, std('#a34a50', this.wood), -0.5, y, 0.035, leaf);
    this.box(0.76, 0.32, 0.02, this.m.brass, -0.5, 1.62, 0.052, leaf);
    this.plane(0.7, 0.262, std('#ffffff', T.plateTexture('非請勿入', '', '#fbeccb', '#b03a2c')), -0.5, 1.62, 0.066, 0, leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), this.m.brass); knob.position.set(-0.88, 1.02, 0.08); leaf.add(knob);
    this.seep.position.set(2.72, 0.25, -ROOM.z + 0.6); this.add(this.seep);
  }

  private window(x: number, y: number, z: number, ry: number, w: number, h: number) {
    const g = this.add(new THREE.Group());
    g.position.set(x, y, z); g.rotation.y = ry;
    this.plane(w, h, this.glass, 0, 0, 0.012, 0, g);
    const f = this.m.dark;
    this.box(w + 0.2, 0.1, 0.1, f, 0, h / 2, 0.05, g); this.box(w + 0.3, 0.09, 0.2, f, 0, -h / 2, 0.09, g);
    for (const s of [-1, 1]) this.box(0.1, h, 0.1, f, (s * w) / 2, 0, 0.05, g);
    this.box(0.05, h, 0.05, f, 0, 0, 0.04, g); this.box(w, 0.05, 0.05, f, 0, 0, 0.04, g);
  }

  private buildLights() {
    this.add(this.hemi);
    this.sun.position.set(-3, 7, 5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 2;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -6.5; c.right = c.top = 6.5; c.far = 18;
    this.add(this.sun);
    // 貨架前的補光
    for (const x of [-2.6, 2.6]) {
      const l = new THREE.PointLight('#ffe3b8', 5, 4.5, 1.4); l.position.set(x, 1.9, -0.5); this.add(l);
    }
    for (const [x, z] of [[-1.7, 1.1], [1.7, 1.1], [0, -2]] as const) {
      const g = this.add(new THREE.Group()); g.position.set(x, 2.42, z);
      const cord = this.cyl(0.012, 0.012, 0.65, this.m.beam, 0, 0.42, 0, g, 6);
      const shade = this.cyl(0.07, 0.25, 0.17, std('#40645a', undefined, { side: THREE.DoubleSide }), 0, 0.08, 0, g, 24);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), this.bulbs); bulb.position.y = -0.03; g.add(bulb);
      cord.castShadow = shade.castShadow = false;
      const l = new THREE.PointLight('#ffb765', 5, 7, 1.7); l.position.y = -0.18; g.add(l);
      this.lamps.push(l);
    }
  }

  private buildCounter() {
    const g = this.add(this.counter);
    g.position.set(0, 0, -2.1);
    this.box(3.2, 0.92, 0.62, this.m.mid, 0, 0.46, 0, g);
    this.box(3.42, 0.09, 0.8, this.m.light, 0, 0.96, 0, g, 0.035);
    for (let i = -1; i <= 1; i++) this.box(0.88, 0.62, 0.04, this.m.light, i * 1.0, 0.46, 0.32, g);
    const paw = T.canvasTexture(256, 256, (c) => { c.fillStyle = '#7b4a30'; T.pawPath(c, 128, 128, 100); });
    for (let i = -1; i <= 1; i++) this.plane(0.36, 0.36, std('#ffffff', paw, { transparent: true }), i, 0.46, 0.345, 0, g);

    // 收銀機
    const r = this.add(new THREE.Group(), g); r.position.set(0.95, 1.0, 0);
    this.box(0.5, 0.2, 0.42, std('#b9503a'), 0, 0.11, 0, r, 0.04);
    const top = this.box(0.44, 0.24, 0.24, std('#b9503a'), 0, 0.3, -0.05, r, 0.04); top.rotation.x = -0.25;
    this.plane(0.34, 0.12, new THREE.MeshBasicMaterial({ map: T.plateTexture('結帳・兌獎', '', '#23332f', '#ffdc7a') }), 0, 0.32, 0.105, 0, r).rotation.x = -0.25;
    this.box(0.44, 0.05, 0.02, this.m.brass, 0, 0.08, 0.215, r, 0.008);
    // 呼叫鈴、招財小物
    this.cyl(0.1, 0.12, 0.03, this.m.dark, 0.38, 1.02, 0.15, g);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), this.m.brass); bell.position.set(0.38, 1.035, 0.15); bell.castShadow = true; g.add(bell);
    const jar = this.cyl(0.12, 0.1, 0.24, std('#cfe6e6', undefined, { transparent: true, opacity: 0.45, roughness: 0.1 }), -1.2, 1.13, 0.05, g); jar.castShadow = false;
    for (let i = 0; i < 9; i++) this.cyl(0.036, 0.036, 0.012, this.m.brass, -1.2 + Math.cos(i * 2.4) * 0.05, 1.03 + i * 0.011, 0.05 + Math.sin(i * 2.4) * 0.05, g).rotation.x = (i % 3) * 0.25;

    this.clerk.root.position.set(0, 0.68, -2.93);
    this.clerk.root.scale.setScalar(1.12);
    this.add(this.clerk.root);
    this.cyl(0.3, 0.26, 0.68, this.m.dark, 0, 0.34, -2.95);
    this.loaf.root.position.set(-0.72, 1.005, 0.08);
    g.add(this.loaf.root);
    this.blocks.push({ x0: -1.75, x1: 1.75, z0: -4, z1: -1.68 });

    this.plane(3.1, 0.645, std('#ffffff', T.signTexture()), 0, 2.5, -ROOM.z + 0.1);
    this.box(3.24, 0.78, 0.07, this.m.beam, 0, 2.5, -ROOM.z + 0.05);
  }

  private buildDesk() {
    const g = this.add(this.desk);
    g.position.set(-2.75, 0, 3.3); g.rotation.y = Math.PI;
    this.box(1.7, 0.07, 0.86, this.m.light, 0, 0.76, 0, g, 0.03);
    this.box(1.56, 0.12, 0.7, this.m.mid, 0, 0.68, 0, g);
    for (const x of [-0.74, 0.74]) for (const z of [-0.33, 0.33]) this.box(0.09, 0.7, 0.09, this.m.dark, x, 0.35, z, g);
    // 刮票用的墊子、馬克杯、檯燈
    this.box(0.78, 0.008, 0.56, std('#4b7c74'), 0, 0.798, 0.05, g, 0.003);
    this.cyl(0.05, 0.042, 0.1, std('#d9744c'), -0.62, 0.845, -0.2, g);
    this.cyl(0.043, 0.043, 0.004, std('#5a3524'), -0.62, 0.895, -0.2, g);
    this.cyl(0.08, 0.1, 0.025, this.m.brass, 0.66, 0.807, -0.24, g);
    this.cyl(0.013, 0.013, 0.34, this.m.brass, 0.66, 0.97, -0.24, g, 8);
    this.cyl(0.05, 0.13, 0.13, std('#e7c064', undefined, { side: THREE.DoubleSide, emissive: '#7a4c10' }), 0.66, 1.17, -0.24, g);
    this.deskLamp.position.set(0.3, 1.75, -0.1); g.add(this.deskLamp);
    // 椅凳
    this.cyl(0.23, 0.21, 0.09, std('#c4583f'), 0, 0.47, 0.72, g, 28);
    for (let i = 0; i < 4; i++) this.cyl(0.024, 0.024, 0.44, this.m.dark, Math.cos(i * 1.571 + 0.8) * 0.15, 0.22, 0.72 + Math.sin(i * 1.571 + 0.8) * 0.15, g, 8);
    this.blocks.push({ x0: -3.65, x1: -1.85, z0: 2.4, z1: 4 });
  }

  private buildRacks() {
    PRICES.forEach((price, n) => {
      const name = PRODUCTS[price]!.name, preview = std('#ffffff', ticketPreview(price), { roughness: 0.55 });
      const left = n < 3;
      const z = [1.05, -0.75, -2.55][n % 3]!;
      const g = this.add(new THREE.Group());
      g.position.set(left ? -ROOM.x + 0.06 : ROOM.x - 0.06, 0, z);
      g.rotation.y = left ? Math.PI / 2 : -Math.PI / 2;
      const W = 1.56;
      this.box(W, 2.0, 0.07, this.m.light, 0, 1.02, 0.05, g);
      for (const s of [-1, 1]) this.box(0.08, 2.06, 0.36, this.m.dark, (s * W) / 2, 1.03, 0.18, g);
      this.box(W + 0.18, 0.08, 0.42, this.m.dark, 0, 2.08, 0.19, g);
      this.box(W, 0.5, 0.34, this.m.dark, 0, 0.27, 0.18, g);
      for (const x of [-0.38, 0.38]) {
        this.box(0.7, 0.36, 0.03, this.m.light, x, 0.27, 0.355, g);
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), this.m.brass); k.position.set(x, 0.33, 0.385); g.add(k);
      }
      this.plane(0.96, 0.36, std('#ffffff', T.plateTexture(`$${price}`, name)), 0, 2.33, 0.36, 0, g);
      this.box(1.03, 0.43, 0.05, this.m.beam, 0, 2.33, 0.325, g);
      this.blocks.push(left ? { x0: -4.6, x1: -4.1, z0: z - 0.86, z1: z + 0.86 } : { x0: 4.1, x1: 4.6, z0: z - 0.86, z1: z + 0.86 });

      for (let row = 0; row < 3; row++) {
        const y = 1.73 - row * 0.44;
        this.box(W - 0.06, 0.035, 0.2, this.m.light, 0, y - 0.155, 0.16, g);
        this.box(W - 0.06, 0.055, 0.02, this.m.light, 0, y - 0.125, 0.265, g, 0.006);
        for (let col = 0; col < 4; col++) {
          const x = -0.54 + col * 0.36;
          const t = new THREE.Mesh(new THREE.BoxGeometry(TICKET_W * 1.24, TICKET_H * 1.24, 0.006), [this.m.cream, this.m.cream, this.m.cream, this.m.cream, preview, this.m.cream]);
          t.position.set(x, y - 0.015, 0.2); t.rotation.x = -0.2;
          t.userData.home = t.position.clone();
          // 涵蓋整格（含標價牌）的隱形判定範圍，不用瞄得很準
          const zone = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.1), new THREE.MeshBasicMaterial({ visible: false }));
          zone.position.y = -0.03;
          t.add(zone);
          g.add(t); this.slots.push(t);
          const tex = T.canvasTexture(192, 48, () => {});
          this.plane(0.2, 0.05, new THREE.MeshBasicMaterial({ map: tex }), x, y - 0.125, 0.278, 0, g);
          this.tagTextures.push({ ctx: (tex.image as HTMLCanvasElement).getContext('2d')!, tex, serial: -1 });
        }
      }
    });
    if (this.slots.length !== SHELF_SLOTS) throw new Error('架位數量不符');
  }

  setSlot(i: number, serial: number | null) {
    this.slots[i]!.visible = serial !== null;
    const t = this.tagTextures[i]!;
    if (t.serial === serial) return;
    t.serial = serial;
    t.ctx.fillStyle = '#fff4d8'; t.ctx.fillRect(0, 0, 192, 48);
    t.ctx.fillStyle = '#6a3a28'; t.ctx.font = `800 31px ${T.FONT}`; t.ctx.textAlign = 'center';
    t.ctx.fillText(serial === null ? '—' : `No.${String(serial).padStart(4, '0')}`, 96, 35);
    t.tex.needsUpdate = true;
  }

  private buildProps() {
    const poster = (k: 'rule' | 'fish' | 'lucky', x: number, y: number, z: number, ry: number, w = 0.62) => {
      const g = this.add(new THREE.Group()); g.position.set(x, y, z); g.rotation.y = ry;
      this.box(w + 0.07, w * 1.37 + 0.07, 0.03, this.m.dark, 0, 0, 0, g);
      this.plane(w, w * 1.37, std('#ffffff', T.posterTexture(k)), 0, 0, 0.02, 0, g);
    };
    poster('rule', 0.1, 1.75, ROOM.z - 0.03, Math.PI, 0.7);
    poster('fish', -ROOM.x + 0.03, 1.8, 3.0, Math.PI / 2);
    poster('lucky', ROOM.x - 0.03, 1.75, 2.75, -Math.PI / 2);

    // 掛鐘：切換白天／夜晚
    const c = this.add(this.clock); c.position.set(-1.35, 2.2, ROOM.z - 0.07); c.rotation.y = Math.PI;
    const rim = this.cyl(0.24, 0.24, 0.08, this.m.dark, 0, 0, 0, c, 32); rim.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), this.m.cream); face.position.z = 0.043; c.add(face);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 4), this.m.dark); e.position.set(s * 0.15, 0.25, 0); e.rotation.z = -s * 0.4; c.add(e); }
    for (const [l, w] of [[0.15, 0.014], [0.1, 0.02]] as const) {
      const p = new THREE.Group(); p.position.z = 0.055; c.add(p);
      this.box(w, l, 0.01, this.m.beam, 0, l / 2, 0, p, 0); this.hands.push(p);
    }

    // 回收桶
    const b = this.add(this.bin); b.position.set(3.0, 0, 3.4);
    this.cyl(0.3, 0.25, 0.74, std('#4c8a80'), 0, 0.37, 0, b, 24);
    this.cyl(0.32, 0.32, 0.06, std('#38685f'), 0, 0.76, 0, b, 24);
    this.cyl(0.13, 0.13, 0.065, std('#1f2f2c'), 0, 0.765, 0, b, 20);
    this.plane(0.38, 0.143, std('#ffffff', T.plateTexture('空罐回收', '')), 0, 0.46, -0.3, Math.PI, b);
    this.blocks.push({ x0: 2.7, x1: 3.3, z0: 3.1, z1: 4 });

    this.buildTrash();

    // 盆栽與紙箱
    const plant = this.add(new THREE.Group()); plant.position.set(4.1, 0, 1.95 + 0.35);
    this.cyl(0.2, 0.15, 0.32, std('#c9693f'), 0, 0.16, 0, plant);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), std(i % 2 ? '#4f8f4b' : '#6ba956'));
      leaf.scale.set(0.55, 3, 0.25); leaf.position.set(Math.cos(i * 0.7) * 0.12, 0.6 + (i % 3) * 0.06, Math.sin(i * 0.7) * 0.12);
      leaf.rotation.set(Math.sin(i * 0.7) * 0.45, 0, -Math.cos(i * 0.7) * 0.45); leaf.castShadow = true; plant.add(leaf);
    }
    this.blocks.push({ x0: 3.9, x1: 4.6, z0: 2.05, z1: 2.55 });
    // 虎斑貓客人坐在門邊的木箱上
    this.box(0.62, 0.36, 0.5, std('#c79257', this.wood), 0.1, 0.18, 3.55);
    this.visitor.root.scale.setScalar(0.84);
    const seat = this.add(new THREE.Group()); seat.add(this.visitor.root);
    seat.position.set(0.1, 0.36, 3.57); seat.rotation.y = Math.PI;
    this.blocks.push({ x0: -0.25, x1: 0.45, z0: 3.25, z1: 4 });
    // 麻糬坐在櫃台旁的軟墊凳，拿鐵坐在回收桶旁的木箱
    const guest = (cat: SittingCat, x: number, y: number, z: number, ry: number) => {
      const s = this.add(new THREE.Group()); s.position.set(x, y, z); s.rotation.y = ry;
      cat.root.scale.setScalar(0.84); s.add(cat.root);
      this.blocks.push({ x0: x - 0.32, x1: x + 0.32, z0: z - 0.32, z1: z + 0.32 });
    };
    this.cyl(0.27, 0.3, 0.36, this.m.dark, -2.95, 0.18, -3.5, undefined, 28); this.cyl(0.33, 0.33, 0.1, std('#c4583f'), -2.95, 0.4, -3.5, undefined, 28);
    guest(this.mochi, -2.95, 0.45, -3.5, 0.35);
    this.box(0.62, 0.36, 0.6, std('#c79257', this.wood), 4.0, 0.18, 3.4).rotation.y = -2.4;
    guest(this.latte, 4.0, 0.36, 3.4, -2.4);
    this.box(0.6, 0.42, 0.5, std('#c79257', this.wood), 3.95, 0.21, -3.65);
    this.box(0.42, 0.3, 0.4, std('#d9a769', this.wood), 3.9, 0.57, -3.68).rotation.y = 0.3;
  }

  /** 桌邊的垃圾桶：丟沒中的票 */
  private buildTrash() {
    const g = this.add(this.trash); g.position.set(-1.45, 0, 3.55);
    this.cyl(0.25, 0.19, 0.52, std('#b98a55', this.wood, { side: THREE.DoubleSide }), 0, 0.27, 0, g, 24).geometry = new THREE.CylinderGeometry(0.25, 0.19, 0.52, 24, 1, true);
    this.cyl(0.19, 0.19, 0.02, this.m.dark, 0, 0.015, 0, g, 24);
    for (const [y, r] of [[0.53, 0.252], [0.12, 0.206]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 8, 32), this.m.dark); ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.castShadow = true; g.add(ring);
    }
    this.plane(0.34, 0.128, std('#ffffff', T.plateTexture('沒中的票', '')), 0, 0.33, -0.245, Math.PI, g).rotation.x = 0.06;
    for (let i = 0; i < 9; i++) {
      const b = this.paperBall(); b.position.set(Math.cos(i * 2.4) * 0.1, 0.24 + i * 0.022, Math.sin(i * 2.4) * 0.1); b.visible = false;
      g.add(b); this.litter.push(b);
    }
    this.blocks.push({ x0: -1.7, x1: -1.2, z0: 3.3, z1: 4 });
  }
  private paperBall() {
    const g = new THREE.IcosahedronGeometry(0.062, 1), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      // 同一個頂點在各面要有相同的變形，才不會裂開
      const k = 0.82 + 0.32 * Math.abs(Math.sin(p.getX(i) * 91 + p.getY(i) * 57 + p.getZ(i) * 73));
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, std('#f3e3c6', undefined, { flatShading: true })); m.castShadow = true;
    return m;
  }
  /** 把票揉成紙團丟進垃圾桶 */
  toss(from: THREE.Vector3, count: number, land: () => void) {
    for (let i = 0; i < Math.min(count, 5); i++) {
      const mesh = this.add(this.paperBall()); mesh.visible = false;
      const to = this.trash.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.42, (Math.random() - 0.5) * 0.12));
      this.balls.push({ mesh, from: from.clone(), to, t: -i * 0.13, land });
    }
  }
  /** 桶內紙團數量跟著丟過的張數增加 */
  setLitter(n: number) { this.litter.forEach((b, i) => { b.visible = i < n; }); }

  private buildCans() {
    const spots = [[-0.9, 1.5], [2.6, 0.4], [-3.0, -0.2], [1.1, 2.6], [2.9, -1.4], [-2.6, -2.9]] as const;
    const colors = ['#d9573f', '#4d93a8', '#e3ac3d'];
    for (let i = 0; i < CANS_PER_SHIFT; i++) {
      const [x, z] = spots[i]!;
      const g = this.add(new THREE.Group()); g.position.set(x, 0.055, z); g.rotation.set(Math.PI / 2, 0, i * 1.3);
      this.cyl(0.055, 0.055, 0.15, std(colors[i % 3]!, undefined, { metalness: 0.3, roughness: 0.4 }), 0, 0, 0, g);
      for (const s of [-1, 1]) this.cyl(0.048, 0.048, 0.012, std('#d7d7d2', undefined, { metalness: 0.6, roughness: 0.35 }), 0, s * 0.078, 0, g);
      // 比罐子大的隱形點擊範圍，比較好瞄準
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
      g.add(hit);
      g.visible = false;
      this.cans.push(g);
    }
  }

  /** 頭獎：全店變金色 */
  goldenTime(seconds: number) { this.gold = seconds; }

  update(dt: number, night: boolean, player: THREE.Vector3) {
    this.clerk.update(dt, player); this.visitor.update(dt, player); this.mochi.update(dt, player); this.latte.update(dt, player); this.loaf.update(dt);
    for (const b of this.balls) {
      b.t += dt / 0.6;
      const k = Math.min(1, Math.max(0, b.t));
      b.mesh.visible = b.t > 0; b.mesh.position.lerpVectors(b.from, b.to, k); b.mesh.position.y += Math.sin(k * Math.PI) * 0.45;
      b.mesh.rotation.set(k * 9, k * 6, 0);
      if (k === 1) { this.scene.remove(b.mesh); b.mesh.geometry.dispose(); b.land(); }
    }
    this.balls = this.balls.filter((b) => b.t < 1);
    this.gold = Math.max(0, this.gold - dt);
    this.tease = Math.max(0, this.tease - dt);
    this.leaf.rotation.y += (Math.max(this.doorOpen, this.tease ? 0.16 : 0) - this.leaf.rotation.y) * Math.min(1, dt * 5);
    this.flicker += dt;
    this.seep.intensity = (this.tease ? 4 : this.lure ? 2 : 0.9) + this.leaf.rotation.y * 3 + Math.sin(this.flicker * 7) * 0.18 + Math.sin(this.flicker * 2.3) * 0.2;
    this.nightMix += ((night ? 1 : 0) - this.nightMix) * Math.min(1, dt * 2.5);
    const n = this.nightMix, L = THREE.MathUtils.lerp;
    const g = this.gold > 0 ? 0.6 + Math.sin(this.gold * 8) * 0.25 : 0;
    this.hemi.color.set('#fff3dc').lerp(new THREE.Color('#8c86ee'), n).lerp(new THREE.Color('#ffc928'), g);
    this.hemi.groundColor.set('#a8714b').lerp(new THREE.Color('#38306f'), n);
    this.hemi.intensity = L(1.5, 0.85, n) + g * 1.5;
    this.sun.color.set('#ffdfad').lerp(new THREE.Color('#7f8dff'), n);
    this.sun.intensity = L(2.2, 0.5, n);
    for (const l of this.lamps) l.intensity = L(3.5, 8, n) + g * 8;
    this.deskLamp.intensity = n * 2.4;
    tintSprites(this.sprite.set('#fffaf0').lerp(new THREE.Color('#c3b4e0'), n).lerp(new THREE.Color('#ffd98a'), g * 0.5));
    this.glass.map = n > 0.5 ? this.views.night : this.views.day;
    this.hands[0]!.rotation.z = -n * Math.PI * 4 - 0.6;
    this.hands[1]!.rotation.z = -n * Math.PI - 1.9;
  }
}
