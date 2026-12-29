/** 彩紙與彩帶。刮票桌和對獎櫃台共用。 */
import * as THREE from 'three';

interface Bit { p: THREE.Vector3; v: THREE.Vector3; r: number; spin: number; life: number; long: number }
const COLORS = ['#f2b93f', '#e2583f', '#5aa79a', '#fff1c9', '#8b77c4'].map((c) => new THREE.Color(c));

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private bits: Bit[] = [];
  private dummy = new THREE.Object3D();
  private live = false;
  private opt: { max: number; size: number; gravity: number; drag: number; floor: number };

  constructor(opt: { max: number; size: number; gravity: number; drag: number; floor: number }) {
    this.opt = opt;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(opt.size, opt.size * 0.62), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), opt.max);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    for (let i = 0; i < opt.max; i++) this.mesh.setColorAt(i, COLORS[i % COLORS.length]!);
    this.clear();
  }
  clear() { this.bits = []; this.live = true; this.update(0); }

  /** make 決定每一片的起點與速度；ribbon 是細長彩帶的比例 */
  burst(count: number, make: (i: number) => { p: THREE.Vector3; v: THREE.Vector3 }, ribbon = 0) {
    this.bits = this.bits.filter((b) => b.life > 0);
    for (let i = 0; i < count; i++) {
      if (this.bits.length >= this.opt.max) this.bits.shift();
      this.bits.push({ ...make(i), r: Math.random() * 7, spin: 3 + Math.random() * 6, life: 2.6 + Math.random() * 1.4, long: Math.random() < ribbon ? 2.4 + Math.random() * 1.6 : 1 });
    }
    this.live = true;
  }

  update(dt: number) {
    if (!this.live) return;
    const { max, gravity, drag, floor } = this.opt;
    this.live = false;
    for (let i = 0; i < max; i++) {
      const b = this.bits[i];
      if (b && b.life > 0) {
        this.live = true;
        b.life -= dt; b.v.y -= gravity * dt; b.v.multiplyScalar(Math.max(0, 1 - dt * drag)); b.p.addScaledVector(b.v, dt);
        if (b.p.y < floor) b.p.y = floor; else b.r += dt * b.spin;
        const s = Math.min(1, b.life * 3);
        this.dummy.position.copy(b.p); this.dummy.rotation.set(b.r * 1.7, b.r, b.r * 0.7);
        this.dummy.scale.set(b.long * s, (b.long > 1 ? 0.8 : 1) * s, s);
      } else this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix(); this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
