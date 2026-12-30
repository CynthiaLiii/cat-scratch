/** 賽狗場：直線跑道、看台上的貓咪觀眾，以及比賽時的鏡頭。獨立的場景，第一次進場才建立。 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { drawCatFace } from './cat.ts';
import { Confetti } from './confetti.ts';
import { tintSprites } from './crayon.ts';
import { RunningDog } from './dog.ts';
import { DOGS, RUN_TIME, runners, type RaceTicket, type Runner } from './race.ts';
import * as T from './textures.ts';

const LENGTH = 90, LANE = 0.98, HALF = LANE * 3 + 0.15;
/** 1 號在畫面左邊 */
const laneZ = (i: number) => (2.5 - i) * LANE;
const READY = 1.6;

const std = (color: string, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.95, ...(map ? { map } : {}), ...extra });

export interface TrackEvents { go: () => void; stride: () => void; near: () => void; cross: (winner: number) => void; done: () => void }

export class Track {
  readonly scene = new THREE.Scene();
  readonly dogs = DOGS.map((_, i) => new RunningDog(i));
  /** idle 等下注、ready 倒數、run 比賽中、done 看第一名慶祝 */
  phase: 'idle' | 'ready' | 'run' | 'done' = 'idle';
  /** 快轉倍率 */
  rate = 1;
  private t = 0;
  private time = 0;
  private strideAt = 0;
  private flags = { near: false, cross: false };
  private ticket: RaceTicket | null = null;
  private runs: Runner[] = [];
  private crowd: THREE.InstancedMesh[] = [];
  private plates = new THREE.Group();
  private marker: THREE.Mesh;
  private sun = new THREE.DirectionalLight('#ffd9a0', 1.9);
  private confetti = new Confetti({ max: 260, size: 0.11, gravity: 3.2, drag: 1.1, floor: 0.03 });
  private cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, fresh: true };
  private focus = 0;
  private on: TrackEvents;

  constructor(on: TrackEvents) {
    this.on = on;
    const s = this.scene, wood = T.woodTexture(), mid = LENGTH / 2;
    s.background = T.duskTexture();
    s.add(new THREE.HemisphereLight('#ffe6c4', '#7a5a58', 1.9));
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, far: 30 }); s.add(this.sun, this.sun.target);

    const flat = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); o.rotation.x = -Math.PI / 2; o.position.set(x, y, z); o.receiveShadow = true; s.add(o); return o; };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0) => { const o = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; s.add(o); return o; };
    flat(200, 90, std('#ffffff', T.repeat(T.grassTexture(), 50, 22)), mid, -0.02, 0);
    flat(LENGTH + 30, HALF * 2, std('#ffffff', T.repeat(T.dirtTexture(), 24, 1.4)), mid, 0, 0);
    const chalk = std('#fff3dc'), red = std('#c9503a', wood), beam = std('#6d3f2a', wood), cream = std('#f3e0b8', wood);
    for (let i = 0; i <= 6; i++) flat(LENGTH + 30, 0.05, chalk, mid, 0.006, (3 - i) * LANE).receiveShadow = false;

    // 兩側欄杆
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), cream, 122), m4 = new THREE.Matrix4();
    for (let i = 0; i < 61; i++) for (const k of [0, 1]) posts.setMatrixAt(i * 2 + k, m4.makeTranslation(-15 + i * 2, 0.25, (k ? 1 : -1) * (HALF + 0.12)));
    posts.castShadow = true; s.add(posts);
    for (const z of [-1, 1]) box(LENGTH + 30, 0.09, 0.07, cream, mid, 0.48, z * (HALF + 0.12));

    // 起點線、終點格紋與拱門
    flat(0.12, HALF * 2, chalk, 0.75, 0.008, 0);
    flat(0.9, HALF * 2, std('#ffffff', T.checkerTexture()), LENGTH + 0.7, 0.009, 0);
    for (const [x, text] of [[-1.6, '起跑'], [LENGTH + 0.7, '終點']] as const) {
      for (const z of [-1, 1]) box(0.22, 3.5, 0.22, red, x, 1.75, z * (HALF + 0.34));
      box(0.2, 0.85, HALF * 2 + 1.1, red, x, 3.45, 0, 0.05);
      const sign = std('#ffffff', T.gateTexture(text));
      for (const d of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 0.7, 0.7), sign); p.position.set(x + d * 0.105, 3.45, 0); p.rotation.y = d * Math.PI / 2; s.add(p); }
    }
    for (let left = 60; left > 0; left -= 30) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), std('#ffffff', T.plateTexture(`剩 ${left} 公尺`, '', '#fbeccb', '#b03a2c'), { side: THREE.DoubleSide }));
      p.position.set(LENGTH - left, 1.15, -HALF - 0.5); p.rotation.y = 0.75; s.add(p); box(0.07, 1, 0.07, beam, LENGTH - left, 0.45, -HALF - 0.55);
    }

    // 看台與觀眾：平面貓頭，成排上下跳
    const size = LENGTH + 34;
    for (let r = 0; r < 4; r++) box(size, 0.55 + r * 0.6, 1.05, r % 2 ? red : beam, mid, (0.55 + r * 0.6) / 2, -5.3 - r * 1.05);
    box(size, 4.6, 0.3, std('#8d3a45', wood), mid, 2.3, -9.3);
    const roof = box(size, 0.16, 5, cream, mid, 4.75, -7.4); roof.rotation.x = 0.1;
    const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 4.7, 0.18), beam, 16);
    for (let i = 0; i < 16; i++) poles.setMatrixAt(i, m4.makeTranslation(-14 + i * 8, 2.35, -4.95));
    s.add(poles);
    const seats = Math.floor(size / 0.86) * 4, face = new THREE.PlaneGeometry(1.02, 1.02).rotateY(0.72), at: THREE.Matrix4[][] = [[], [], []];
    for (let i = 0; i < seats; i++) {
      const row = i % 4;
      if (Math.random() < 0.12) continue;
      at[Math.floor(Math.random() * 3)]!.push(new THREE.Matrix4().makeTranslation(-16.5 + Math.floor(i / 4) * 0.86 + (row % 2) * 0.43, 0.98 + row * 0.6 + Math.random() * 0.08, -5.25 - row * 1.05));
    }
    (['tabby', 'siamese', 'black'] as const).forEach((coat, i) => {
      const map = T.canvasTexture(192, 192, (c, w) => drawCatFace(c, coat, w / 2, w * 0.55, w * 0.38));
      const mesh = new THREE.InstancedMesh(face, new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, color: '#e9d3bd' }), at[i]!.length);
      at[i]!.forEach((m, k) => mesh.setMatrixAt(k, m)); mesh.frustumCulled = false;
      this.crowd.push(mesh); s.add(mesh);
    });
    // 屋簷下的燈泡與三角旗
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffdf8c' }), 120);
    const flags = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.42, 3).rotateX(Math.PI), std('#ffffff'), 120), tones = ['#f0bd55', '#3f8f86', '#f3e0b8', '#d8604a'].map((c) => new THREE.Color(c));
    for (let i = 0; i < 120; i++) {
      const x = -15 + i, dip = Math.sin(((i % 8) / 8) * Math.PI) * 0.35;
      bulbs.setMatrixAt(i, m4.makeTranslation(x, 4.32 - dip, -4.85)); flags.setMatrixAt(i, m4.makeTranslation(x + 0.5, 4.02 - dip, -4.85)); flags.setColorAt(i, tones[i % 4]!);
    }
    s.add(bulbs, flags);

    this.dogs.forEach((d, i) => {
      d.root.rotation.y = Math.PI / 2; d.root.position.z = laneZ(i); s.add(d.root);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.315), std('#ffffff', T.plateTexture(`${i + 1} ${DOGS[i]!.name}`, '', DOGS[i]!.color, i === 3 ? '#4a281d' : '#fff8e6')));
      plate.position.set(1.05, 0.17, laneZ(i)); plate.rotation.set(0, Math.PI / 2, 0); this.plates.add(plate);
    });
    s.add(this.plates);
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffd34d', toneMapped: false }));
    s.add(this.marker, this.confetti.mesh);
    this.reset();
  }

  /** 回到起點等下注 */
  reset() {
    this.phase = 'idle'; this.ticket = null; this.t = 0; this.rate = 1; this.focus = 0; this.cam.fresh = true;
    this.plates.visible = true; this.marker.visible = false;
    this.confetti.clear();
    for (const d of this.dogs) { d.root.position.x = 0; d.speed = 0; d.turn = 0; }
  }
  /** 選狗時，那隻狗會開心地跳一下 */
  choose(i: number) { this.dogs[i]!.cheer(0.8); this.mark(i); }
  private mark(i: number) { this.marker.visible = true; this.marker.userData.dog = i; }

  start(ticket: RaceTicket) {
    this.reset();
    this.ticket = ticket; this.runs = runners(ticket); this.phase = 'ready'; this.plates.visible = false;
    this.flags = { near: false, cross: false }; this.strideAt = 0;
    this.mark(ticket.dog);
  }
  /** 目前名次：由前到後的狗；跑完的照衝線順序 */
  ranking(): number[] {
    const { runs, t } = this;
    return DOGS.map((_, i) => i).sort((a, b) => {
      const fa = runs[a]!.finish, fb = runs[b]!.finish;
      return t >= fa || t >= fb ? fa - fb : runs[b]!.at(t) - runs[a]!.at(t);
    });
  }
  /** 第一名還剩幾公尺 */
  get left() { return this.phase === 'run' ? Math.max(0, Math.ceil(LENGTH * (1 - Math.max(...this.runs.map((r) => r.at(this.t)))))) : LENGTH; }

  update(dt: number, aspect: number) {
    this.time += dt;
    tintSprites(new THREE.Color('#fff0dc'));
    const racing = this.phase === 'ready' || this.phase === 'run', step = racing ? dt * this.rate : dt;
    if (racing || this.phase === 'done') this.run(step);
    for (const d of this.dogs) d.update(step);
    const loud = this.phase === 'done' || (this.phase === 'run' && this.t > RUN_TIME * 0.6);
    this.crowd.forEach((m, i) => { m.position.y = Math.abs(Math.sin(this.time * (loud ? 9 : 2.4) + i * 1.1)) * (loud ? 0.26 : 0.07); });
    const own = this.dogs[this.marker.userData.dog as number];
    if (own) this.marker.position.set(own.root.position.x + 0.15, 1.42 + Math.sin(this.time * 6) * 0.05, own.root.position.z);
    this.marker.rotation.y += dt * 3;
    this.confetti.update(dt);
    this.moveCamera(dt, aspect);
    const x = this.cam.look.x;
    this.sun.target.position.set(x, 0, 0); this.sun.position.set(x + 5, 13, 7);
  }

  private run(dt: number) {
    this.t += dt;
    if (this.phase === 'ready') {
      if (this.t < READY) return;
      this.phase = 'run'; this.t = 0; this.on.go();
    }
    const { runs, t } = this, order = this.ticket!.order;
    this.dogs.forEach((d, i) => {
      const r = runs[i]!, x = r.at(t) * LENGTH, v = dt > 0 ? (x - d.root.position.x) / dt : 0;
      d.root.position.x = x;
      // 起跑時慢慢加速擺動；過終點後跟著減速
      d.speed += (THREE.MathUtils.clamp(v / 5.2, 0, 1) - d.speed) * Math.min(1, dt * 7);
      d.turn = this.phase === 'done' ? 0 : -0.32;
    });
    if (this.phase === 'done') return;
    if (t > this.strideAt) { this.strideAt = t + 0.17; this.on.stride(); }
    if (!this.flags.near && t > RUN_TIME * 0.72) { this.flags.near = true; this.on.near(); }
    if (!this.flags.cross && t >= RUN_TIME) { this.flags.cross = true; this.rate = 1; this.on.cross(order[0]!); }
    if (t > runs[order[5]!]!.finish + 0.6) {
      this.phase = 'done'; this.dogs[order[0]!]!.cheer(60);
      this.on.done();
    }
  }
  /** 押中時在第一名旁邊噴彩帶 */
  celebrate(big: boolean) {
    const p = this.dogs[this.ticket!.order[0]!]!.root.position;
    this.confetti.burst(big ? 260 : 130, (i) => ({
      p: new THREE.Vector3(p.x + 0.3, 0.3, p.z + (i % 2 ? 0.7 : -0.7)),
      v: new THREE.Vector3((Math.random() - 0.3) * 2.4, 3 + Math.random() * 3.4, (Math.random() - 0.5) * 3),
    }), 0.3);
  }

  private moveCamera(dt: number, aspect: number) {
    const c = this.cam, tall = THREE.MathUtils.clamp((1.5 - aspect) / 1, 0, 1), pos = new THREE.Vector3(), look = new THREE.Vector3(), flat = innerHeight <= 480;
    let fov = 50;
    if (this.phase === 'idle' || this.phase === 'ready') {
      // 正面看六隻一字排開；直拿時站遠一點才裝得下
      const far = Math.max(5.6, 4.9 / aspect);
      fov += tall * 12;
      pos.set(far, 1.5 + far * 0.1, 0); look.set(0, aspect > 1.9 ? 0.45 : 0.5 - far * 0.1, 0);
      // 橫拿的手機把下注面板放右邊，畫面中心往右偏，狗才會靠左
      if (flat) { pos.z = look.z = this.phase === 'idle' ? -2.55 : 0; pos.x = 6.8; look.y = this.phase === 'idle' ? 0.45 : -0.2; }
    } else if (this.phase === 'run') {
      const xs = this.dogs.map((d) => d.root.position.x), lead = Math.max(...xs), mean = xs.reduce((a, b) => a + b, 0) / 6;
      const goal = Math.min(LENGTH + 1.5, lead * 0.55 + mean * 0.45);
      this.focus += (goal - this.focus) * Math.min(1, dt * 9 * this.rate);
      fov += tall * 12;
      pos.set(this.focus + 5.4 + tall * 3.6, 2.7 + tall * 1.3, 6.3 - tall * 1.7); look.set(this.focus + 0.2, flat ? -0.75 : 0.35 - tall * 0.5, -0.15);
    } else {
      const w = this.dogs[this.ticket!.order[0]!]!.root.position;
      pos.set(w.x + 3.3 + tall * 0.7, 1.35, w.z + 1.1); look.set(w.x, 0.25 - tall * 0.1, w.z);
      if (flat) { look.z -= 0.75; look.y = 0.5; }
    }
    const k = c.fresh ? 1 : Math.min(1, dt * (this.phase === 'run' ? 10 * this.rate : 3));
    c.fresh = false;
    c.pos.lerp(pos, k); c.look.lerp(look, k); c.fov += (fov - c.fov) * k;
  }
  pose() { return { pos: this.cam.pos, look: this.cam.look, fov: this.cam.fov }; }
}
