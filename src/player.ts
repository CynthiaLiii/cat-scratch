import * as THREE from 'three';
import { ROOM, type Block } from './world.ts';

const EYE = 1.42, RADIUS = 0.3, SPEED = 2.5;

/** 第一人稱移動。優先使用滑鼠鎖定；環境不支援時改成按住拖曳轉視角。 */
export class Player {
  readonly pos = new THREE.Vector3(0, EYE, 2.2);
  yaw = 0;
  pitch = -0.06;
  sensitivity = 1;
  /** 走路速度的倍率 */
  pace = 1;
  /** 無法鎖定滑鼠時為 true */
  dragLook = false;
  /** 觸控搖桿：x 右、y 下，長度最多 1 */
  readonly stick = new THREE.Vector2();
  private keys = new Set<string>();
  private vel = new THREE.Vector2();
  private walked = 0;
  private stride = 0;
  private onStep: () => void;

  constructor(onStep: () => void) {
    this.onStep = onStep;
    addEventListener('keydown', (e) => this.keys.add(e.code));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  look(dx: number, dy: number) {
    const k = 0.0022 * this.sensitivity;
    this.yaw -= dx * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k, -1.35, 1.2);
  }

  update(dt: number, blocks: Block[], room: { x: number; z: number } = ROOM) {
    const has = (...c: string[]) => c.some((k) => this.keys.has(k)) ? 1 : 0;
    const f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') - this.stick.y, r = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') + this.stick.x;
    const n = Math.max(1, Math.hypot(f, r)), s = (SPEED * this.pace * (has('ShiftLeft', 'ShiftRight') ? 1.6 : 1)) / n;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const k = Math.min(1, dt * 12);
    this.vel.x += ((-sin * f + cos * r) * s - this.vel.x) * k;
    this.vel.y += ((-cos * f - sin * r) * s - this.vel.y) * k;
    // 兩軸分開判斷，碰到東西時可以貼著滑行
    const free = (x: number, z: number) =>
      Math.abs(x) < room.x - RADIUS - 0.1 && Math.abs(z) < room.z - RADIUS - 0.1 &&
      !blocks.some((b) => x > b.x0 - RADIUS && x < b.x1 + RADIUS && z > b.z0 - RADIUS && z < b.z1 + RADIUS);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;
    if (free(nx, this.pos.z)) this.pos.x = nx; else this.vel.x = 0;
    if (free(this.pos.x, nz)) this.pos.z = nz; else this.vel.y = 0;
    const v = this.vel.length();
    this.walked += v * dt;
    if (this.walked - this.stride > 0.75) { this.stride = this.walked; this.onStep(); }
    this.pos.y = EYE + Math.sin(this.walked * 8.4) * 0.018 * Math.min(1, v / 2);
  }
}
