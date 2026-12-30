/** 賽狗場的蠟筆小狗。造型單位：半個頭寬 = 1，面向 +z；和貓咪共用同一套蠟筆絨毛。 */
import * as THREE from 'three';
import { crayonMesh, type CrayonMesh } from './crayon.ts';
import { DOGS } from './race.ts';
import { blend, ellipsoid, limb, rope, sculpt, type Sdf } from './sculpt.ts';
import { canvasTexture, FONT } from './textures.ts';

type Ears = 'prick' | 'flop';
/** 體型：long 身體長度、leg 腿長、size 整體大小 */
const BUILD: Record<(typeof DOGS)[number]['coat'], { ears: Ears; tail: 'curl' | 'up'; long: number; leg: number; size: number }> = {
  shiba: { ears: 'prick', tail: 'curl', long: 1, leg: 1, size: 1 },
  beagle: { ears: 'flop', tail: 'up', long: 1, leg: 0.95, size: 0.98 },
  cloud: { ears: 'prick', tail: 'curl', long: 1, leg: 0.95, size: 1.07 },
  ink: { ears: 'prick', tail: 'up', long: 1.05, leg: 1.12, size: 1 },
  spot: { ears: 'flop', tail: 'up', long: 1.05, leg: 1.15, size: 1.02 },
  peanut: { ears: 'flop', tail: 'up', long: 1.4, leg: 0.6, size: 0.92 },
};
const U = 0.25;

const cache = new Map<string, THREE.BufferGeometry>();
const once = (key: string, make: () => THREE.BufferGeometry) => { let g = cache.get(key); if (!g) cache.set(key, g = make()); return g; };

const headGeometry = (ears: Ears) => once(ears, () => {
  const ear = (d: number): Sdf => {
    if (ears === 'flop') return limb([d * 0.86, 0.36, -0.05], [d * 1.08, -0.62, 0.05], 0.17, 0.27);
    const f = limb([d * 0.56, 0.3, 0], [d * 0.72, 0.98, 0], 0.32, 0.08);
    return (x, y, z) => f(x, y, z * 1.45 + 0.04) * 0.8;
  };
  return sculpt(blend(0.16, ellipsoid([0, 0, 0], [0.98, 0.82, 0.84]), ellipsoid([0, -0.42, 0.72], [0.4, 0.3, 0.55]), ear(-1), ear(1)), [-1.55, -1.1, -1], [1.55, 1.25, 1.45], 0.075);
});
const torso: Sdf = limb([0, 0, -1.2], [0, 0.12, 0.6], 0.6, 0.74);
const torsoGeometry = () => once('torso', () => sculpt(torso, [-0.95, -0.95, -2], [0.95, 1.05, 1.5], 0.1));
const vestGeometry = () => once('vest', () => sculpt((x, y, z) => Math.max(Math.abs(torso(x, y, z) - 0.05) - 0.045, z - 0.3, -0.95 - z), [-1, -1, -1.1], [1, 1.1, 0.45], 0.07));
const legGeometry = () => once('leg', () => sculpt(blend(0.1, limb([0, 0, 0], [0, -1.12, 0], 0.27, 0.19), ellipsoid([0, -1.2, 0.08], [0.24, 0.17, 0.32])), [-0.45, -1.55, -0.45], [0.45, 0.45, 0.6], 0.075));
const tailGeometry = (kind: 'curl' | 'up') => once(kind, () => kind === 'curl'
  ? sculpt(rope([[0, 0, 0], [0, 0.6, -0.35], [0, 1.0, 0], [0, 0.8, 0.38], [0, 0.5, 0.2]], 0.24), [-0.4, -0.4, -0.8], [0.4, 1.4, 0.8], 0.08)
  : sculpt(rope([[0, 0, 0], [0, 0.35, -0.4], [0, 0.95, -0.6], [0, 1.35, -0.5]], 0.15), [-0.35, -0.35, -0.95], [0.35, 1.65, 0.35], 0.07));

const numberTexture = (n: number) => canvasTexture(128, 128, (c, w) => {
  c.fillStyle = '#fff8e6'; c.beginPath(); c.arc(w / 2, w / 2, 62, 0, 7); c.fill();
  c.fillStyle = '#3a241c'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 96px ${FONT}`; c.fillText(String(n), w / 2, w / 2 + 6);
});

export class RunningDog {
  readonly root = new THREE.Group();
  private frame = new THREE.Group();
  private head = new THREE.Group();
  private face: CrayonMesh;
  private tongue: THREE.Object3D;
  private tail: CrayonMesh;
  private legs: CrayonMesh[] = [];
  private stand: number;
  private phase = Math.random() * 6;
  private time = Math.random() * 9;
  private blinkAt = 1 + Math.random() * 4;
  /** 高興地跳：秒數 */
  private happy = 0;
  /** 頭轉向觀眾的角度 */
  turn = 0;
  /** 跑得多快，0～1 */
  speed = 0;

  constructor(index: number) {
    const info = DOGS[index]!, b = BUILD[info.coat], coat = info.coat, s = U * b.size;
    this.stand = (0.3 + 1.33 * b.leg) * s;
    const body = crayonMesh(torsoGeometry(), { coat, part: 'body', scale: s, shells: 3 });
    const vest = crayonMesh(vestGeometry(), { coat: 'plain', color: info.color, scale: s, fuzz: 0.004, shells: 1 });
    body.scale.z *= b.long; vest.scale.z *= b.long;
    this.frame.add(body, vest);
    const badge = new THREE.MeshBasicMaterial({ map: numberTexture(index + 1), transparent: true, alphaTest: 0.5 });
    for (const d of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.4 * s, 28), badge);
      m.position.set(d * 0.83 * s, 0.16 * s, -0.32 * s * b.long); m.rotation.y = d * Math.PI / 2; this.frame.add(m);
    }
    this.face = crayonMesh(headGeometry(b.ears), { coat, part: 'head', scale: s, shells: 3 });
    const nose = crayonMesh(once('nose', () => new THREE.SphereGeometry(0.17, 18, 12)), { coat: 'plain', color: '#2a1d1f', scale: s, fuzz: 0.002, shells: 1 });
    nose.position.set(0, -0.27 * s, 1.22 * s);
    this.tongue = crayonMesh(once('tongue', () => new THREE.SphereGeometry(1, 16, 10).scale(0.16, 0.06, 0.27)), { coat: 'plain', color: '#ee7f86', scale: s, fuzz: 0.002, shells: 1 });
    this.tongue.position.set(0.1 * s, -0.72 * s, 0.98 * s); this.tongue.rotation.x = 0.7;
    this.head.add(this.face, nose, this.tongue);
    this.head.position.set(0, 0.98 * s, (0.4 + 0.72 * b.long) * s);
    this.tail = crayonMesh(tailGeometry(b.tail), { coat, part: 'tail', scale: s, shells: 3 });
    this.tail.position.set(0, 0.32 * s, -1.55 * s * b.long);
    for (const z of [0.52, -1.12]) for (const d of [-1, 1]) {
      const leg = crayonMesh(legGeometry(), { coat, part: 'arm', scale: s, shells: 3 });
      leg.scale.y *= b.leg; leg.position.set(d * 0.42 * s, -0.3 * s, z * s * b.long);
      this.legs.push(leg); this.frame.add(leg);
    }
    this.frame.add(this.head, this.tail);
    this.root.add(this.frame);
  }

  cheer(seconds: number) { this.happy = Math.max(this.happy, seconds); }

  update(dt: number) {
    this.time += dt; this.happy = Math.max(0, this.happy - dt);
    const v = this.speed, sin = Math.sin, ease = (k: number) => Math.min(1, dt * k);
    this.phase += dt * (v > 0.02 ? 7 + v * 10 : 0);
    const p = this.phase, hop = this.happy > 0 ? Math.abs(sin(this.time * 8)) : 0, breathe = sin(this.time * 2.6);
    // 奔跑：前後腿輪流蹬，身體跟著前後搖
    this.legs.forEach((l, i) => {
      const front = i < 2, side = i % 2 ? 0.5 : 0;
      l.rotation.x = v * 1.05 * sin(p + side + (front ? 0 : Math.PI * 0.85)) + (hop && front ? -hop * 0.7 : 0);
    });
    this.frame.position.y = this.stand + v * Math.abs(sin(p * 0.5 + 0.6)) * 0.13 + hop * 0.2 + breathe * 0.002;
    this.frame.rotation.x = v * sin(p + 0.7) * 0.13 - hop * 0.22;
    const h = this.head;
    h.rotation.y += (this.turn - h.rotation.y) * ease(5);
    h.rotation.x = -this.frame.rotation.x * 0.7 + breathe * 0.02;
    h.rotation.z = (1 - v) * sin(this.time * 0.9) * 0.07;
    this.tongue.visible = v > 0.15 || this.happy > 0;
    this.tail.rotation.z = sin(this.time * (this.happy ? 20 : 9)) * (0.35 - v * 0.15);
    if (this.time > this.blinkAt + 0.14) this.blinkAt = this.time + 1.5 + Math.random() * 4;
    this.face.material.uniforms.uBlink!.value = this.time > this.blinkAt ? 0.16 : 1;
  }
}
