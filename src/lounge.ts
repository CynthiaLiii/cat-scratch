/** 門後的娛樂室：三桌 21 點、拉霸機、推幣機，和通往賽狗場的入口。獨立的場景，第一次進門才建立。 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TABLES, type Card, type Round } from './blackjack.ts';
import { drawCatFace, SittingCat } from './cat.ts';
import { GUESTS } from './guests.ts';
import { tintSprites } from './crayon.ts';
import { money } from './economy.ts';
import { PusherMachine } from './pusherMachine.ts';
import { SlotMachine } from './slotMachine.ts';
import * as T from './textures.ts';
import type { Block } from './world.ts';

export const LOUNGE = { x: 6, z: 5, h: 3.4 };
const TOP = 0.93;
const CARD_W = 0.17, CARD_H = 0.24;
const FELTS = ['#2f7a6b', '#8d3247', '#4f4488'] as const;
const SCARVES = ['#c9503a', '#d9a53a', '#e9dcc4'] as const;

const std = (color: string, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...(map ? { map } : {}), ...extra });

// ---------- 牌 ----------
const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const cardName = (c: Card) => SUITS[c.suit]! + RANKS[c.rank - 1]!;
const cardMaps = new Map<string, THREE.Texture>();
function cardMap(c: Card | null) {
  const key = c ? cardName(c) : 'back';
  let tex = cardMaps.get(key);
  if (!tex) cardMaps.set(key, tex = T.canvasTexture(272, 384, (g, w, h) => {
    const frame = (color: string, inset: number, r: number) => { g.fillStyle = color; g.beginPath(); g.roundRect(inset, inset, w - inset * 2, h - inset * 2, r); g.fill(); };
    frame('#4a281d', 0, 30); frame('#fff8e6', 7, 24);
    if (!c) {
      frame('#b9503a', 20, 16); g.strokeStyle = '#f0bd55'; g.lineWidth = 6; g.beginPath(); g.roundRect(32, 32, w - 64, h - 64, 10); g.stroke();
      g.fillStyle = '#f7dca0'; T.pawPath(g, w / 2, h / 2, 74); return;
    }
    const ink = c.suit === 1 || c.suit === 2 ? '#c9402c' : '#33241f';
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 92px ${T.FONT}`; g.fillText(RANKS[c.rank - 1]!, 66, 66);
    g.font = `80px ${T.FONT}`; g.fillText(SUITS[c.suit]!, 66, 148);
    if (c.rank > 10) {
      drawCatFace(g, (['black', 'siamese', 'tabby'] as const)[c.rank - 11]!, w * 0.6, h * 0.7, 74);
      g.fillStyle = '#e8ab35'; g.strokeStyle = '#4a281d'; g.lineWidth = 5; g.lineJoin = 'round';
      if (c.rank > 11) { const x = w * 0.6, y = h * 0.49; g.beginPath(); g.moveTo(x - 38, y + 14); g.lineTo(x - 44, y - 34); g.lineTo(x - 18, y - 10); g.lineTo(x, y - 46); g.lineTo(x + 18, y - 10); g.lineTo(x + 44, y - 34); g.lineTo(x + 38, y + 14); g.closePath(); g.fill(); g.stroke(); }
    } else { g.font = `176px ${T.FONT}`; g.fillText(SUITS[c.suit]!, w * 0.62, h * 0.68); }
  }));
  return tex;
}
const cardGeometry = new THREE.PlaneGeometry(CARD_W, CARD_H);
const cardMaterial = (c: Card | null) => new THREE.MeshBasicMaterial({ map: cardMap(c), transparent: true, alphaTest: 0.4, toneMapped: false, color: '#f3eadc' });

interface Flying { mesh: THREE.Group; card: Card; from: THREE.Vector3; to: THREE.Vector3; delay: number; t: number; face: number; faceTo: number; heard: boolean }

// ---------- 牌桌 ----------
export class Table {
  readonly group = new THREE.Group();
  readonly dealer: SittingCat;
  private cards = new THREE.Group();
  private flying: Flying[] = [];
  private shown = { player: 0, dealer: 0 };
  private onDeal: () => void;
  /** 牌都到定位、可以公布結果時呼叫一次 */
  private onIdle: (() => void) | null = null;

  constructor(index: number, onDeal: () => void) {
    this.onDeal = onDeal;
    const info = TABLES[index]!, wood = T.woodTexture(), g = this.group;
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    const rim = std('#6d3f2a', wood), base = std('#8d5636', wood), brass = std('#e0a840', undefined, { metalness: 0.45, roughness: 0.4 });
    // 半圓桌：直邊靠荷官，圓弧朝玩家
    mesh(new THREE.CylinderGeometry(1.08, 1.02, 0.11, 48, 1, false, -Math.PI / 2, Math.PI), rim, 0, TOP - 0.06, 0);
    mesh(new RoundedBoxGeometry(2.2, 0.11, 0.2, 2, 0.03), rim, 0, TOP - 0.06, -0.06);
    mesh(new THREE.CylinderGeometry(0.62, 0.52, 0.82, 32, 1, false, -Math.PI / 2, Math.PI), base, 0, 0.42, 0);
    mesh(new RoundedBoxGeometry(1.3, 0.82, 0.08, 2, 0.02), base, 0, 0.42, -0.02);
    const felt = mesh(new THREE.CircleGeometry(0.98, 48, Math.PI, Math.PI), std('#ffffff', feltTexture(FELTS[index]!)), 0, TOP + 0.002, 0);
    felt.rotation.x = -Math.PI / 2; felt.castShadow = false;
    // 發牌盒、籌碼
    mesh(new RoundedBoxGeometry(0.22, 0.13, 0.28, 2, 0.02), std('#3a2a28'), 0.74, TOP + 0.065, 0.12).rotation.y = -0.35;
    ['#c9503a', '#2f7b72', '#e8b545', '#5a4a94'].forEach((color, i) => { for (let k = 0; k < 4 - (i % 2); k++) mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.013, 20), std(color), -0.8 + i * 0.085, TOP + 0.009 + k * 0.014, 0.08 + (i % 2) * 0.03); });
    // 桌牌
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.19), std('#ffffff', T.plateTexture(`${money(info.bets[0])} 起`, `荷官 ${info.dealer}`)));
    sign.position.set(0, 0.52, 0.66); g.add(sign);
    mesh(new RoundedBoxGeometry(0.56, 0.25, 0.03, 2, 0.01), brass, 0, 0.52, 0.64);
    for (const x of [-0.62, 0.62]) {
      mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.09, 24), std(FELTS[index]!), x, 0.6, 1.02);
      mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 10), brass, x, 0.29, 1.02); mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.03, 20), brass, x, 0.02, 1.02);
    }
    mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.66, 20), rim, 0, 0.33, -0.62);
    this.dealer = new SittingCat(info.coat, { clerk: true, scarf: SCARVES[index]! });
    this.dealer.root.position.set(0, 0.66, -0.6); this.dealer.root.scale.setScalar(1.05);
    g.add(this.dealer.root, this.cards);
  }

  get busy() { return this.flying.some((f) => f.t < 1); }

  clear() {
    for (const f of this.flying) { this.cards.remove(f.mesh); f.mesh.children.forEach((m) => ((m as THREE.Mesh).material as THREE.Material).dispose()); }
    this.flying = []; this.shown = { player: 0, dealer: 0 }; this.onIdle = null;
  }

  /** 讓桌面跟上牌局：新的牌依序飛出，結束時翻開莊家的暗牌 */
  show(r: Round, done: () => void) {
    this.onIdle = done;
    let wait = 0;
    const add = (card: Card, who: 'player' | 'dealer', i: number) => {
      const mesh = new THREE.Group(), front = new THREE.Mesh(cardGeometry, cardMaterial(card)), back = new THREE.Mesh(cardGeometry, cardMaterial(null));
      front.position.z = 0.001; back.rotation.y = Math.PI; back.position.z = -0.001;
      mesh.add(front, back); mesh.visible = false; this.cards.add(mesh);
      const hidden = who === 'dealer' && i === 1 && !r.result;
      this.flying.push({ mesh, card, from: new THREE.Vector3(0.74, TOP + 0.16, 0.14), to: new THREE.Vector3(), delay: wait, t: 0, face: hidden ? Math.PI : 0, faceTo: hidden ? Math.PI : 0, heard: false });
      this.shown[who]++; mesh.userData = { who, i }; wait += 0.26;
    };
    if (!this.shown.player) {
      // 開局輪流發牌；如果立刻分出勝負，暗牌先蓋著再翻
      add(r.player[0]!, 'player', 0); add(r.dealer[0]!, 'dealer', 0); add(r.player[1]!, 'player', 1); add(r.dealer[1]!, 'dealer', 1);
      this.flying.at(-1)!.face = Math.PI;
    }
    while (this.shown.player < r.player.length) add(r.player[this.shown.player]!, 'player', this.shown.player);
    if (r.result) {
      const hole = this.flying.find((f) => f.mesh.userData.who === 'dealer' && f.mesh.userData.i === 1)!;
      if (hole.faceTo) { hole.faceTo = 0; if (hole.t >= 1) { hole.t = 0; hole.delay = wait + 0.15; hole.from.copy(hole.mesh.position); hole.heard = false; } }
      wait += 0.55;
      while (this.shown.dealer < r.dealer.length) { add(r.dealer[this.shown.dealer]!, 'dealer', this.shown.dealer); wait += 0.22; }
    }
    // 牌多就排密一點，維持置中
    for (const who of ['player', 'dealer'] as const) {
      const row = this.flying.filter((f) => f.mesh.userData.who === who), gap = Math.min(who === 'dealer' ? 0.185 : 0.13, 0.62 / Math.max(1, row.length - 1));
      row.forEach((f, i) => f.to.set((i - (row.length - 1) / 2) * gap, TOP + 0.05 + i * 0.003, who === 'player' ? 0.6 : 0.22));
    }
  }

  update(dt: number, eye: THREE.Vector3) {
    this.dealer.update(dt, eye);
    this.dealer.reading = this.busy;
    for (const f of this.flying) {
      if (f.delay > 0) { f.delay -= dt; continue; }
      if (!f.heard) { f.heard = true; this.onDeal(); }
      f.mesh.visible = true;
      if (f.t < 1) {
        f.t = Math.min(1, f.t + dt / 0.34);
        const k = 1 - (1 - f.t) ** 3;
        f.mesh.position.lerpVectors(f.from, f.to, k); f.mesh.position.y += Math.sin(k * Math.PI) * 0.09;
        f.face += (f.faceTo - f.face) * k;
      } else f.mesh.position.lerp(f.to, Math.min(1, dt * 12));
      // 稍微立起來，從座位看比較清楚
      f.mesh.rotation.set(-1.12, f.face, 0, 'XYZ');
    }
    if (this.onIdle && !this.busy) { const go = this.onIdle; this.onIdle = null; go(); }
  }
}

function feltTexture(color: string) {
  return T.canvasTexture(1024, 1024, (c, w, h) => {
    c.fillStyle = color; c.fillRect(0, 0, w, h);
    T.strokes(c, w, h, 260, ['#ffffff', '#1d1a22'], 0.09);
    c.strokeStyle = 'rgba(255,231,168,.85)'; c.lineWidth = 7; c.beginPath(); c.arc(w / 2, h / 2, 480, 0, Math.PI); c.stroke();
    c.fillStyle = 'rgba(255,231,168,.9)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 40px ${T.FONT}`; c.fillText('BLACKJACK 賠 1.5 倍', w / 2, h / 2 + 222);
    c.font = `700 25px ${T.FONT}`; c.fillText('莊家 17 點停牌', w / 2, h / 2 + 262);
    c.setLineDash([16, 12]); c.lineWidth = 5; c.beginPath(); c.roundRect(w / 2 - 190, h / 2 + 292, 380, 160, 22); c.stroke();
  });
}

// ---------- 房間 ----------
export class Lounge {
  readonly scene = new THREE.Scene();
  readonly blocks: Block[] = [];
  readonly tables: Table[];
  readonly exit = new THREE.Group();
  readonly track = new THREE.Group();
  readonly slot: SlotMachine;
  readonly pusher = new PusherMachine();
  /** 坐在兩邊沙發上的客人 */
  readonly nian = new SittingCat(GUESTS.nian.coat);
  readonly chestnut = new SittingCat(GUESTS.chestnut.coat);
  /** 目前坐在哪一桌 */
  seat = 0;
  private bulbs: THREE.MeshBasicMaterial[] = [];
  private time = 0;
  private wood = T.woodTexture();

  constructor(onDeal: () => void, onReel: (i: number) => void) {
    const { x: X, z: Z, h: H } = LOUNGE, s = this.scene;
    s.background = new THREE.Color('#1c1218');
    const dark = std('#5b3226', this.wood), mid = std('#7d4a33', this.wood), beam = std('#4b2a22', this.wood), gold = std('#e0a840', undefined, { metalness: 0.45, roughness: 0.4 });

    const floor = this.plane(X * 2, Z * 2, std('#ffffff', T.repeat(T.carpetTexture(), 6, 5)), 0, 0, 0); floor.rotation.x = -Math.PI / 2;
    const ceil = this.plane(X * 2, Z * 2, std('#8a5f49', T.repeat(T.woodTexture(), 3, 3)), 0, H, 0); ceil.rotation.x = Math.PI / 2;
    const wall = (len: number, x: number, z: number, ry: number) => this.plane(len, H, std('#ffffff', T.repeat(T.velvetTexture(), len / 1.5, 2)), x, H / 2, z, ry);
    wall(X * 2, 0, -Z, 0); wall(X * 2, 0, Z, Math.PI); wall(Z * 2, -X, 0, Math.PI / 2); wall(Z * 2, X, 0, -Math.PI / 2);
    for (const [y, h, d, m] of [[0.45, 0.9, 0.06, mid], [0.93, 0.07, 0.11, gold], [0.07, 0.14, 0.1, dark], [H - 0.08, 0.16, 0.14, beam]] as const) for (const k of [-1, 1]) {
      this.box(X * 2, h, d, m, 0, y, k * (Z - d / 2), s, 0); this.box(d, h, Z * 2, m, k * (X - d / 2), y, 0, s, 0);
    }
    for (const x of [-2, 2]) this.box(0.2, 0.2, Z * 2, beam, x, H - 0.12, 0);

    // 燈光：一盞主燈帶影子，每桌上方一盞吊燈
    s.add(new THREE.HemisphereLight('#ffdcae', '#7a4648', 1.75));
    const sun = new THREE.DirectionalLight('#ffd49a', 1.15); sun.position.set(2.5, 8, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, far: 20 }); s.add(sun);

    this.tables = [-3.75, 0, 3.75].map((x, i) => {
      const t = new Table(i, onDeal); t.group.position.set(x, 0, 0.2); s.add(t.group);
      this.blocks.push({ x0: x - 1.08, x1: x + 1.08, z0: -0.85, z1: 1.2 });
      const lamp = new THREE.Group(); lamp.position.set(x, 2.55, 0.6); s.add(lamp);
      this.cyl(0.012, 0.012, 0.8, beam, 0, 0.45, 0, lamp, 6).castShadow = false;
      this.cyl(0.08, 0.36, 0.2, std(FELTS[i]!, undefined, { side: THREE.DoubleSide }), 0, 0.04, 0, lamp, 28).castShadow = false;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd778' })); bulb.position.y = -0.04; lamp.add(bulb);
      const l = new THREE.PointLight('#ffc078', 7, 5.5, 1.5); l.position.y = -0.2; lamp.add(l);
      return t;
    });

    // 賽狗場入口：布幕從中間拉開，透出光來
    const k = this.track; k.position.set(0, 0, -Z + 0.12); s.add(k);
    const curtain = std('#ffffff', T.repeat(T.curtainTexture(), 2, 1));
    this.box(5.7, 2.55, 0.1, beam, 0, 1.3, 0, k); this.plane(1.7, 2.3, new THREE.MeshBasicMaterial({ map: T.glowTexture() }), 0, 1.2, 0.06, 0, k);
    for (const d of [-1, 1]) this.plane(2.1, 2.3, curtain, d * 1.62, 1.2, 0.08, 0, k);
    for (const x of [-2.75, 2.75]) this.box(0.24, 2.7, 0.24, dark, x, 1.35, 0.1, k);
    this.box(6.0, 0.78, 0.18, dark, 0, 2.74, 0.12, k);
    this.plane(5.0, 0.62, std('#ffffff', T.trackSign()), 0, 2.74, 0.22, 0, k);
    for (let i = 0; i < 23; i++) {
      const m = (this.bulbs[i % 2] ??= new THREE.MeshBasicMaterial());
      for (const y of [2.4, 3.08]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), m); b.position.set(-2.86 + i * 0.26, y, 0.22); k.add(b); }
    }
    this.plane(1.5, 0.56, std('#ffffff', T.plateTexture('入場', '每場 20 秒')), 1.5, 1.5, 0.13, 0, k); this.box(1.6, 0.66, 0.04, gold, 1.5, 1.5, 0.1, k);
    for (let i = 0; i < 5; i++) {
      // 中間留走道
      if (i === 2) continue;
      const x = -2.4 + i * 1.2; this.cyl(0.03, 0.03, 0.85, gold, x, 0.43, 0.85, k, 12); this.cyl(0.13, 0.15, 0.04, gold, x, 0.02, 0.85, k, 20);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), gold); ball.position.set(x, 0.88, 0.85); k.add(ball);
      if (i === 0 || i === 3) { const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0.8, 0.85), new THREE.Vector3(x + 0.6, 0.5, 0.85), new THREE.Vector3(x + 1.2, 0.8, 0.85)), 14, 0.022, 8), std('#b9364a')); rope.castShadow = true; k.add(rope); }
    }
    this.blocks.push({ x0: -3, x1: 3, z0: -Z, z1: -Z + 1.1 });

    // 拉霸機：賽狗場入口右邊
    this.slot = new SlotMachine(onReel);
    this.slot.group.position.set(4.2, 0, -Z + 0.42); s.add(this.slot.group);
    this.blocks.push({ x0: 3.48, x1: 5.0, z0: -Z, z1: -Z + 1 });

    // 推幣機：賽狗場入口左邊
    this.pusher.group.position.set(-4.2, 0, -Z + 0.55); s.add(this.pusher.group);
    this.blocks.push({ x0: -4.95, x1: -3.45, z0: -Z, z1: -Z + 1.25 });

    // 回店裡的門
    const e = this.exit; e.position.set(0, 0, Z - 0.09); e.rotation.y = Math.PI; s.add(e);
    this.box(1.3, 2.4, 0.12, beam, 0, 1.2, 0, e); this.box(1.06, 2.24, 0.14, std('#a5683f', this.wood), 0, 1.13, 0.02, e);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), gold); knob.position.set(0.41, 1.05, 0.14); e.add(knob);
    this.plane(0.66, 0.25, std('#ffffff', T.plateTexture('回店裡', '')), 0, 1.62, 0.1, 0, e);

    // 海報、沙發、盆栽
    for (const [kind, x, z, ry] of [['race', -X + 0.03, -2.6, Math.PI / 2], ['cards', X - 0.03, -2.6, -Math.PI / 2], ['cards', -X + 0.03, 3.1, Math.PI / 2], ['race', X - 0.03, 3.1, -Math.PI / 2]] as const) {
      const g = new THREE.Group(); g.position.set(x, 1.9, z); g.rotation.y = ry; s.add(g);
      this.box(0.87, 1.16, 0.03, gold, 0, 0, 0, g); this.plane(0.8, 1.09, std('#ffffff', T.loungePoster(kind)), 0, 0, 0.02, 0, g);
    }
    for (const d of [-1, 1]) {
      const sofa = new THREE.Group(); sofa.position.set(d * (X - 0.55), 0, 3.1); sofa.rotation.y = -d * Math.PI / 2; s.add(sofa);
      const red = std(d < 0 ? '#a8433f' : '#3d6f74');
      this.box(1.9, 0.42, 0.75, red, 0, 0.25, 0, sofa, 0.1); this.box(1.9, 0.6, 0.22, red, 0, 0.68, -0.3, sofa, 0.1);
      for (const x of [-0.92, 0.92]) this.box(0.22, 0.62, 0.78, red, x, 0.34, 0, sofa, 0.09);
      const seat = new THREE.Group(); seat.position.set(d * 0.35, 0.455, 0.1); sofa.add(seat);
      const cat = d < 0 ? this.nian : this.chestnut; cat.root.scale.setScalar(0.84); seat.add(cat.root);
      this.blocks.push(d < 0 ? { x0: -X, x1: -X + 1.0, z0: 2.05, z1: 4.15 } : { x0: X - 1.0, x1: X, z0: 2.05, z1: 4.15 });
      const px = d * (X - 0.5), pz = -Z + 0.55;
      this.cyl(0.24, 0.18, 0.4, std('#c9693f'), px, 0.2, pz);
      for (let i = 0; i < 9; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), std(i % 2 ? '#4f8f4b' : '#6ba956')), a = i * 0.7;
        leaf.scale.set(0.55, 3.4, 0.25); leaf.position.set(px + Math.cos(a) * 0.14, 0.75 + (i % 3) * 0.07, pz + Math.sin(a) * 0.14); leaf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); leaf.castShadow = true; s.add(leaf);
      }
      this.blocks.push({ x0: px - 0.35, x1: px + 0.35, z0: -Z, z1: pz + 0.35 });
    }
  }

  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, r = 0.02) {
    const o = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 3, h / 3, d / 3)) : new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
  }
  private plane(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = this.scene) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true; parent.add(o); return o;
  }
  private cyl(r0: number, r1: number, h: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.scene, seg = 20) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
  }

  get table() { return this.tables[this.seat]!; }
  /** 坐在牌桌前的視角：看得到荷官的臉和兩排牌 */
  cameraPose(aspect: number) {
    const at = this.table.group.position, tall = aspect < 1;
    return {
      pos: new THREE.Vector3(at.x, tall ? 2.0 : 1.86, at.z + (tall ? 1.75 : 1.6)), look: new THREE.Vector3(at.x, tall ? 0.98 : 1.0, at.z + 0.1),
      fov: THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(0.34 / aspect)), 62, 74),
    };
  }

  update(dt: number, eye: THREE.Vector3) {
    this.time += dt;
    tintSprites(new THREE.Color('#f6dfc4'));
    for (const t of this.tables) t.update(dt, eye);
    this.slot.update(dt, eye); this.pusher.update(dt);
    this.nian.update(dt, eye); this.chestnut.update(dt, eye);
    const on = Math.floor(this.time * 1.6) % 2;
    this.bulbs.forEach((m, i) => m.color.set(i === on ? '#ffe08a' : '#a8662a'));
  }
}
