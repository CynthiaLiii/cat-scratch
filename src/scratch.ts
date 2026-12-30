/** 刮票畫面：票平放在桌墊上，貓掌拿硬幣跟著游標移動。 */
import * as THREE from 'three';
import type { Sound } from './audio.ts';
import { makeCoin, makePaw } from './cat.ts';
import { Confetti } from './confetti.ts';
import { winLevel, type Ticket } from './economy.ts';
import { drawCover, drawFace, drawWin, layoutOf, markCell, TH, TICKET_ASPECT, TW, type Layout } from './ticketArt.ts';

const W = 0.46, H = W / TICKET_ASPECT;
const BRUSH = 36;
const CELL = 10;
const REVEAL_AT = 0.7;
const CRUMBS = 420;
/** 刮痕遮罩的大小：票面的一半就夠細，每格畫面重傳也很快 */
const MW = TW / 2, MH = TH / 2;
export const MAX_ZOOM = 3.5;

interface Particle { p: THREE.Vector3; v: THREE.Vector3; r: number; life: number }

function layer() {
  const el = document.createElement('canvas'); el.width = TW; el.height = TH;
  const tex = new THREE.CanvasTexture(el); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { ctx: el.getContext('2d')!, tex };
}

export class ScratchView {
  ticket: Ticket | null = null;
  finished = false;
  /** 桌子群組的本地座標：+x 右、-z 上、+y 朝鏡頭 */
  readonly group = new THREE.Group();
  readonly fov = 38;
  private face = layer();
  private cover = layer();
  /** 銀漆還剩多少：255 是還沒刮，0 是刮開 */
  private wear = new Uint8Array(MW * MH);
  private wearTex = new THREE.DataTexture(this.wear, MW, MH, THREE.RedFormat);
  private party = new Confetti({ max: 160, size: 0.009, gravity: 0.32, drag: 1.4, floor: 0.004 });
  /** 鏡頭放大倍率與中心（票面本地座標）；want 是目標，now 會平滑跟上 */
  private want = { zoom: 1, x: 0, z: 0 };
  private now = { zoom: 1, x: 0, z: 0 };
  /** 自動放大正在刮的那一區 */
  guided = false;
  private region = -1;
  /** 目前這一區能不能整個放進畫面 */
  private fits = true;
  private base = { d: 1, aspect: 1 };
  private hit: THREE.Mesh;
  private right = new THREE.Group();
  private left = makePaw();
  private ray = new THREE.Raycaster();
  private down = false;
  private last: { x: number; y: number } | null = null;
  private target = new THREE.Vector3(0.12, 0, 0.1);
  private speed = 0;
  private layout: Layout = { cells: [], panels: [] };
  private masks: Uint8Array[] = [];
  private cleared = new Set<number>();
  private crumbs: THREE.InstancedMesh;
  private crumbData: Particle[] = [];
  /** 刮到大獎時貓掌發抖的剩餘秒數 */
  private shake = 0;
  private sheet = new THREE.Group();
  private cursor = 0;
  private time = 0;
  private dummy = new THREE.Object3D();
  private sound: Sound;
  private onDone: (t: Ticket) => void;

  constructor(desk: THREE.Group, sound: Sound, onDone: (t: Ticket) => void) {
    this.sound = sound;
    this.onDone = onDone;
    this.group.position.set(0, 0.806, 0.05);
    desk.add(this.group);

    const paper = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: this.face.tex, color: '#dedede', roughness: 0.75 }));
    const silver = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: this.cover.tex, color: '#d0d0d0', transparent: true, roughness: 0.45, metalness: 0.2 }));
    this.wearTex.unpackAlignment = 1; this.wearTex.minFilter = this.wearTex.magFilter = THREE.LinearFilter;
    silver.material.onBeforeCompile = (s) => {
      s.uniforms.wear = { value: this.wearTex };
      s.fragmentShader = 'uniform sampler2D wear;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.a *= texture2D(wear, vec2(vMapUv.x, 1.0 - vMapUv.y)).r;');
    };
    paper.rotation.x = silver.rotation.x = -Math.PI / 2;
    silver.position.y = 0.0012; paper.receiveShadow = silver.receiveShadow = true;
    this.hit = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.rotation.x = -Math.PI / 2;
    this.sheet.add(paper, silver);
    this.group.add(this.sheet, this.hit);

    // 硬幣斜靠在掌下，左上緣就是刮擦點；手臂往右下方抬高，離開票面
    const coin = makeCoin(), paw = makePaw();
    coin.rotation.set(0.3, 0, 0.3); coin.position.set(0.019, 0.012, 0.019);
    paw.rotation.set(-Math.PI / 2 - 0.22, 0, 0.72); paw.position.set(0.028, 0.05, 0.03);
    this.right.add(coin, paw);
    this.left.rotation.set(-Math.PI / 2 - 0.16, 0, -0.62); this.left.position.set(-W / 2 + 0.028, 0.034, H / 2 - 0.055);
    this.group.add(this.right, this.left);

    const inst = (n: number, g: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; this.group.add(o); return o;
    };
    this.crumbs = inst(CRUMBS, new THREE.TetrahedronGeometry(0.0024), new THREE.MeshStandardMaterial({ color: '#c2c6cd', roughness: 0.5, metalness: 0.3 }));
    this.group.add(this.party.mesh);
    this.group.visible = false;
  }

  start(t: Ticket) {
    this.ticket = t; this.finished = false; this.down = false; this.last = null; this.speed = 0;
    this.cleared.clear();
    this.layout = layoutOf(t);
    drawFace(this.face.ctx, t, this.layout); this.face.tex.needsUpdate = true;
    drawCover(this.cover.ctx, this.layout); this.cover.tex.needsUpdate = true;
    this.wear.fill(255); this.wearTex.needsUpdate = true;
    this.party.clear(); this.region = -1; this.fit(); if (this.guided) this.follow();
    this.masks = this.layout.cells.map((r) => new Uint8Array(Math.ceil(r.w / CELL) * Math.ceil(r.h / CELL)));
    this.crumbData = []; this.shake = 0; this.sheet.visible = true; this.cursor = 0;
    this.writeParticles();
    this.group.visible = true;
  }
  /** 把票從桌上拿走（丟掉時用），回傳票的世界座標 */
  takeSheet() { this.sheet.visible = false; return this.group.localToWorld(new THREE.Vector3(0, 0.03, 0)); }
  stop() { this.group.visible = false; this.ticket = null; this.down = false; this.sound.scratch(0); }

  get pressed() { return this.down; }
  /** 手指離開後把貓掌收到旁邊，才看得到剛刮開的地方 */
  rest() { this.target.set(W / 2 + 0.05, 0, H / 2 + 0.03); }

  /** 直接在桌上慶祝（直接刮模式用） */
  celebrate(t: Ticket) {
    const count = { none: 0, small: 40, medium: 80, big: 130, jackpot: 160 }[winLevel(t.prize, t.price)];
    this.party.burst(count, (i) => {
      const s = i % 2 ? 1 : -1;
      return { p: new THREE.Vector3(s * W * 0.52, 0.02, H * 0.3), v: new THREE.Vector3(-s * (0.05 + Math.random() * 0.36), 0.12 + Math.random() * 0.2, -0.36 + Math.random() * 0.4) };
    }, 0.3);
  }

  // ---------- 放大 ----------
  get zoom() { return this.want.zoom; }
  /** 回到看得見整張票 */
  fit() { this.want = { zoom: 1, x: 0, z: 0 }; }
  setGuided(on: boolean) { this.guided = on; this.region = -1; if (on) this.follow(); else this.fit(); }
  /** 把鏡頭帶到還沒刮完的那一區；整張只有一區時，就看下一個還沒刮的格子 */
  private follow() {
    if (this.finished || !this.ticket) return;
    const cells = this.layout.cells, open = cells.findIndex((_, i) => !this.cleared.has(i));
    if (open < 0) return;
    // 還沒刮完目前這一區就留在原地
    const { w, h } = this.span(), here = this.region >= 0 && cells.some((c, i) => c.game === this.region && !this.cleared.has(i));
    const next = cells[open]!, nx = ((next.x + next.w / 2) / TW - 0.5) * W, nz = ((next.y + next.h / 2) / TH - 0.5) * H;
    // 放不下整區時，下一格還在畫面中間一帶也不用動
    const seen = Math.abs(nx - this.want.x) * this.want.zoom < w * 0.3 && Math.abs(nz - this.want.z) * this.want.zoom < h * 0.27;
    if (here && (this.fits || seen)) return;
    this.region = next.game;
    const group = cells.filter((c) => c.game === this.region);
    const x0 = Math.min(...group.map((c) => c.x)), x1 = Math.max(...group.map((c) => c.x + c.w)), y0 = Math.min(...group.map((c) => c.y)), y1 = Math.max(...group.map((c) => c.y + c.h));
    const bw = ((x1 - x0) / TW) * W, bh = ((y1 - y0) / TH) * H;
    let zoom = Math.min((w / bw) * (this.base.aspect > 1.4 ? 0.62 : 0.86), (h / bh) * (this.base.aspect > 1 ? 0.74 : 0.6)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.fits = zoom >= 1.3;
    if (!this.fits) { zoom = 1.9; cx = next.x + next.w / 2; cy = next.y + next.h / 2; }
    this.want = { zoom: Math.min(3, zoom), x: (cx / TW - 0.5) * W, z: (cy / TH - 0.5) * H };
  }
  /** 沒放大時，畫面涵蓋的寬與高（公尺） */
  private span() { const h = 2 * Math.tan(THREE.MathUtils.degToRad(this.fov / 2)) * this.base.d; return { w: h * this.base.aspect, h }; }
  private clampPan() {
    const k = (1 - 1 / this.want.zoom) * 1.15;
    this.want.x = THREE.MathUtils.clamp(this.want.x, (-W / 2) * k, (W / 2) * k);
    this.want.z = THREE.MathUtils.clamp(this.want.z, (-H / 2) * k, (H / 2) * k);
  }
  /** 以畫面上的 (x, y) 為中心縮放並平移；座標與位移都以畫面高度為 1，原點在畫面中央 */
  zoomBy(factor: number, x: number, y: number, dx = 0, dy = 0) {
    if (!this.ticket || this.finished) return;
    this.guided = false;
    const { h } = this.span(), old = this.want.zoom, zoom = THREE.MathUtils.clamp(old * factor, 1, MAX_ZOOM);
    this.want.x += x * h * (1 / old - 1 / zoom) - (dx * h) / zoom;
    this.want.z += y * h * (1 / old - 1 / zoom) - (dy * h) / zoom;
    this.want.zoom = zoom; this.clampPan();
  }

  /** 依畫面比例算出能容納整張票的鏡頭位置（世界座標）；shift 讓票往左移，右邊留給按鈕 */
  cameraPose(aspect: number, shift = 0) {
    const tan = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    const d = Math.max(((H / 2) / tan) * 1.32, ((W / 2) / (tan * aspect)) * (aspect < 1 ? 1.09 : 1.32));
    this.base = { d, aspect };
    const { zoom, x, z } = this.now;
    const look = new THREE.Vector3(shift * Math.max(0, 1 - (zoom - 1) * 2) + x, 0, 0.012 / zoom + z);
    const pos = look.clone().add(new THREE.Vector3(0, Math.sin(1.3), Math.cos(1.3)).multiplyScalar(d / zoom));
    this.group.updateWorldMatrix(true, false);
    return { pos: this.group.localToWorld(pos), look: this.group.localToWorld(look) };
  }

  pointer(type: 'down' | 'move' | 'up', ndc: THREE.Vector2, camera: THREE.Camera) {
    if (!this.ticket) return;
    if (type === 'up') {
      this.down = false; this.last = null;
      if (this.guided) this.follow();
      return;
    }
    this.ray.setFromCamera(ndc, camera);
    const hit = this.ray.intersectObject(this.hit)[0];
    if (!hit) return;
    const p = this.group.worldToLocal(hit.point);
    this.target.copy(p);
    if (type === 'down') this.down = true;
    if (!this.down || this.finished) return;
    const x = (p.x / W + 0.5) * TW, y = (p.z / H + 0.5) * TH;
    this.stroke(this.last ?? { x: x - 0.1, y }, { x, y });
    this.last = { x, y };
  }

  private stroke(a: { x: number; y: number }, b: { x: number; y: number }) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / 7));
    let hits = 0;
    for (let i = 1; i <= steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / steps, y = a.y + ((b.y - a.y) * i) / steps;
      this.rub(x, y, BRUSH * 0.85);
      // 不規則邊緣
      const ang = Math.random() * 7;
      this.rub(x + Math.cos(ang) * BRUSH * 0.75, y + Math.sin(ang) * BRUSH * 0.75, 3 + Math.random() * 8);
      hits += this.mark(x, y);
    }
    this.wearTex.needsUpdate = true;
    if (hits) {
      this.speed = Math.min(1, 0.35 + len / 60);
      for (let i = 0; i < Math.min(8, Math.ceil(hits / 3)); i++) this.crumb(b.x, b.y);
    }
    this.layout.cells.forEach((_, i) => {
      if (this.cleared.has(i)) return;
      const m = this.masks[i]!;
      let n = 0; for (const v of m) n += v;
      if (n / m.length >= REVEAL_AT) this.clearRegion(i);
    });
  }

  /** 在遮罩上擦掉一個圓，邊緣留一個像素的漸層 */
  private rub(x: number, y: number, r: number) {
    x = x * MW / TW; y = y * MH / TH; r = r * MW / TW;
    const x0 = Math.max(0, Math.floor(x - r - 1)), x1 = Math.min(MW - 1, Math.ceil(x + r + 1)), y0 = Math.max(0, Math.floor(y - r - 1)), y1 = Math.min(MH - 1, Math.ceil(y + r + 1));
    for (let v = y0; v <= y1; v++) for (let u = x0; u <= x1; u++) {
      const left = Math.max(0, Math.min(1, Math.hypot(u + 0.5 - x, v + 0.5 - y) - r + 0.5)) * 255, k = v * MW + u;
      if (left < this.wear[k]!) this.wear[k] = left;
    }
  }

  /** 記錄刮開的格子，回傳新刮開幾格 */
  private mark(x: number, y: number) {
    let n = 0;
    this.layout.cells.forEach((r, i) => {
      if (x < r.x - BRUSH || x > r.x + r.w + BRUSH || y < r.y - BRUSH || y > r.y + r.h + BRUSH) return;
      const cols = Math.ceil(r.w / CELL), rows = Math.ceil(r.h / CELL), m = this.masks[i]!;
      const c0 = Math.max(0, Math.floor((x - BRUSH - r.x) / CELL)), c1 = Math.min(cols - 1, Math.floor((x + BRUSH - r.x) / CELL));
      const r0 = Math.max(0, Math.floor((y - BRUSH - r.y) / CELL)), r1 = Math.min(rows - 1, Math.floor((y + BRUSH - r.y) / CELL));
      for (let v = r0; v <= r1; v++) for (let u = c0; u <= c1; u++) {
        const dx = r.x + (u + 0.5) * CELL - x, dy = r.y + (v + 0.5) * CELL - y;
        if (!m[v * cols + u] && dx * dx + dy * dy <= BRUSH * BRUSH * 0.8) { m[v * cols + u] = 1; n++; }
      }
    });
    return n;
  }

  private clearRegion(i: number) {
    if (this.cleared.has(i) || !this.ticket) return;
    const r = this.layout.cells[i]!;
    this.cleared.add(i);
    const k = MW / TW, x0 = Math.max(0, Math.floor((r.x - 4) * k)), x1 = Math.min(MW, Math.ceil((r.x + r.w + 4) * k)), y1 = Math.min(MH, Math.ceil((r.y + r.h + 4) * k));
    for (let v = Math.max(0, Math.floor((r.y - 4) * k)); v < y1; v++) this.wear.fill(0, v * MW + x0, v * MW + x1);
    this.wearTex.needsUpdate = true;
    this.sound.reveal();
    // 票面真的有變才重傳，避免每刮開一格就頓一下
    let changed = markCell(this.face.ctx, this.ticket, r);
    if (this.layout.cells.every((g, k) => g.game !== r.game || this.cleared.has(k))) {
      changed = drawWin(this.face.ctx, this.ticket, this.layout, r.game) || changed;
    }
    if (changed) this.face.tex.needsUpdate = true;
    if (this.cleared.size === this.layout.cells.length) {
      this.finished = true; this.down = false; this.fit();
      this.onDone(this.ticket);
    }
  }
  revealAll() { if (!this.finished) for (let i = 0; i < this.layout.cells.length; i++) this.clearRegion(i); }

  private crumb(tx: number, ty: number) {
    const p = new THREE.Vector3((tx / TW - 0.5) * W, 0.004, (ty / TH - 0.5) * H);
    const a = Math.random() * 7, s = 0.05 + Math.random() * 0.16;
    this.crumbData[this.cursor++ % CRUMBS] = { p, v: new THREE.Vector3(Math.cos(a) * s, 0.12 + Math.random() * 0.2, Math.sin(a) * s), r: a, life: 0.9 + Math.random() * 1.3 };
  }
  tremble(seconds: number) { this.shake = seconds; }

  private writeParticles() {
    const write = (mesh: THREE.InstancedMesh, data: Particle[], n: number, spin: number) => {
      for (let i = 0; i < n; i++) {
        const d = data[i];
        if (d && d.life > 0) {
          this.dummy.position.copy(d.p); this.dummy.rotation.set(d.r * spin, d.r, d.r * 0.7); this.dummy.scale.setScalar(1);
        } else this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix(); mesh.setMatrixAt(i, this.dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    write(this.crumbs, this.crumbData, CRUMBS, 1);
  }

  update(dt: number) {
    if (!this.ticket) return;
    this.time += dt;
    const near = Math.min(1, dt * 11);
    for (const k of ['zoom', 'x', 'z'] as const) this.now[k] += (this.want[k] - this.now[k]) * near;
    this.party.update(dt);
    this.speed = Math.max(0, this.speed - dt * 7);
    this.sound.scratch(this.down ? this.speed : 0);
    for (const d of this.crumbData) { d.life -= dt; if (d.v.lengthSq() > 0) {
      d.v.y -= 2.2 * dt; d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.003) { d.p.y = 0.003; d.v.set(0, 0, 0); } }
    }
    this.shake = Math.max(0, this.shake - dt);
    const jitter = Math.min(1, this.shake) * Math.sin(this.time * 55);
    // 放大時手跟著縮小、左掌退開，不要擋住票
    this.right.scale.setScalar(1 / this.now.zoom);
    this.left.position.x = -W / 2 + 0.028 + jitter * 0.0022 - Math.min(1, (this.now.zoom - 1) * 1.6) * 0.2; this.left.rotation.z = -0.62 + jitter * 0.02;
    this.writeParticles();
    // 刮完後右手退到旁邊，讓結果看得清楚
    const goal = this.finished ? new THREE.Vector3(W / 2 + 0.08 + jitter * 0.003, 0, H / 2) : this.target;
    const lift = this.down ? 0.0015 : 0.014 + Math.sin(this.time * 2.4) * 0.002;
    const k = this.down ? 1 : Math.min(1, dt * 18);
    this.right.position.x += (goal.x - this.right.position.x) * k;
    this.right.position.z += (goal.z - this.right.position.z) * k;
    this.right.position.y += (lift - this.right.position.y) * Math.min(1, dt * 22);
    this.right.rotation.y = this.down ? Math.sin(this.time * 38) * 0.05 * this.speed : 0;
  }
}
