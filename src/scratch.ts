/** 刮票畫面：票平放在桌墊上，貓掌拿硬幣跟著游標移動。 */
import * as THREE from 'three';
import type { Sound } from './audio.ts';
import { makeCoin, makePaw } from './cat.ts';
import type { Ticket } from './economy.ts';
import { drawCover, drawFace, drawWin, layoutOf, markCell, TH, TICKET_ASPECT, TW, type Layout } from './ticketArt.ts';

const W = 0.46, H = W / TICKET_ASPECT;
const BRUSH = 36;
const CELL = 10;
const REVEAL_AT = 0.7;
const CRUMBS = 420;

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
    this.group.visible = false;
  }

  start(t: Ticket) {
    this.ticket = t; this.finished = false; this.down = false; this.last = null; this.speed = 0;
    this.cleared.clear();
    this.layout = layoutOf(t);
    drawFace(this.face.ctx, t, this.layout); this.face.tex.needsUpdate = true;
    const c = this.cover.ctx; c.globalCompositeOperation = 'source-over'; drawCover(c, this.layout); this.cover.tex.needsUpdate = true;
    this.masks = this.layout.cells.map((r) => new Uint8Array(Math.ceil(r.w / CELL) * Math.ceil(r.h / CELL)));
    this.crumbData = []; this.shake = 0; this.sheet.visible = true; this.cursor = 0;
    this.writeParticles();
    this.group.visible = true;
  }
  /** 把票從桌上拿走（丟掉時用），回傳票的世界座標 */
  takeSheet() { this.sheet.visible = false; return this.group.localToWorld(new THREE.Vector3(0, 0.03, 0)); }
  stop() { this.group.visible = false; this.ticket = null; this.down = false; this.sound.scratch(0); }

  /** 手指離開後把貓掌收到旁邊，才看得到剛刮開的地方 */
  rest() { this.target.set(W / 2 + 0.05, 0, H / 2 + 0.03); }

  /** 依畫面比例算出能容納整張票的鏡頭位置（世界座標）；shift 讓票往左移，右邊留給按鈕 */
  cameraPose(aspect: number, shift = 0) {
    const tan = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    const d = Math.max(((H / 2) / tan) * 1.32, ((W / 2) / (tan * aspect)) * (aspect < 1 ? 1.09 : 1.32));
    const look = new THREE.Vector3(shift, 0, 0.012);
    const pos = look.clone().add(new THREE.Vector3(0, Math.sin(1.3), Math.cos(1.3)).multiplyScalar(d));
    this.group.updateWorldMatrix(true, false);
    return { pos: this.group.localToWorld(pos), look: this.group.localToWorld(look) };
  }

  pointer(type: 'down' | 'move' | 'up', ndc: THREE.Vector2, camera: THREE.Camera) {
    if (!this.ticket) return;
    if (type === 'up') { this.down = false; this.last = null; return; }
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
    const c = this.cover.ctx, len = Math.hypot(b.x - a.x, b.y - a.y);
    c.save();
    c.globalCompositeOperation = 'destination-out'; c.lineCap = 'round'; c.lineWidth = BRUSH * 1.7;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    // 不規則邊緣
    const steps = Math.max(1, Math.ceil(len / 7));
    let hits = 0;
    for (let i = 1; i <= steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / steps, y = a.y + ((b.y - a.y) * i) / steps;
      const ang = Math.random() * 7;
      c.beginPath(); c.arc(x + Math.cos(ang) * BRUSH * 0.75, y + Math.sin(ang) * BRUSH * 0.75, 3 + Math.random() * 8, 0, 7); c.fill();
      hits += this.mark(x, y);
    }
    c.restore();
    this.cover.tex.needsUpdate = true;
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
    this.cover.ctx.clearRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8);
    this.cover.tex.needsUpdate = true;
    this.sound.reveal();
    markCell(this.face.ctx, this.ticket, r);
    if (this.layout.cells.every((g, k) => g.game !== r.game || this.cleared.has(k))) {
      drawWin(this.face.ctx, this.ticket, this.layout, r.game);
    }
    this.face.tex.needsUpdate = true;
    if (this.cleared.size === this.layout.cells.length) {
      this.finished = true; this.down = false;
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
    this.speed = Math.max(0, this.speed - dt * 7);
    this.sound.scratch(this.down ? this.speed : 0);
    for (const d of this.crumbData) { d.life -= dt; if (d.v.lengthSq() > 0) {
      d.v.y -= 2.2 * dt; d.p.addScaledVector(d.v, dt);
      if (d.p.y < 0.003) { d.p.y = 0.003; d.v.set(0, 0, 0); } }
    }
    this.shake = Math.max(0, this.shake - dt);
    const jitter = Math.min(1, this.shake) * Math.sin(this.time * 55);
    this.left.position.x = -W / 2 + 0.028 + jitter * 0.0022; this.left.rotation.z = -0.62 + jitter * 0.02;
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
