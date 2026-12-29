/** 店員對獎：票放上櫃台 → 掃描 → 金額往上跳 → 公布與噴彩帶。多張時小獎快速累加，最大的壓軸。 */
import * as THREE from 'three';
import { Confetti } from './confetti.ts';
import { winLevel, type Ticket } from './economy.ts';
import { TICKET_ASPECT, openTicketTexture } from './ticketArt.ts';

const W = 0.4, H = W / TICKET_ASPECT;
const REST = new THREE.Vector3(0, 1.075, -1.93);
const SLIDE = 0.4, SCAN = 0.85;
/** 金額跳動、公布後停留的秒數 */
const COUNT = { none: 0, small: 0.7, medium: 1.1, big: 1.9, jackpot: 2.8 };
const HOLD = { none: 0, small: 1.6, medium: 2.4, big: 3.6, jackpot: 6 };
const TICK = 0.065;

export interface CheckHooks {
  scan: (t: Ticket, index: number, total: number) => void;
  /** 金額往上跳，k 為 0～1 */
  count: (value: number, k: number) => void;
  /** 公布結果：在這裡入帳。quick 表示快速帶過的小獎 */
  result: (t: Ticket, quick: boolean) => void;
  done: () => void;
}

export class PrizeCheck {
  readonly group = new THREE.Group();
  readonly fov = 58;
  active = false;
  /** 店員正低頭看票 */
  reading = false;
  private paper: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private beam: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private confetti = new Confetti({ max: 220, size: 0.026, gravity: 1.9, drag: 1.3, floor: 1.012 });
  private queue: Ticket[] = [];
  private index = 0;
  private time = 0;
  private phase: 'slide' | 'scan' | 'count' | 'show' = 'slide';
  private tickAt = 0;
  private hooks: CheckHooks;

  constructor(hooks: CheckHooks) {
    this.hooks = hooks;
    this.paper = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide, color: '#f6eee2' }));
    this.paper.rotation.x = -1.02;
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.06, 0.02), new THREE.MeshBasicMaterial({ color: '#7dffcf', transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false }));
    this.beam.position.z = 0.004;
    this.paper.add(this.beam);
    this.group.add(this.paper, this.confetti.mesh);
    this.paper.visible = false;
  }

  /** 看得到櫃台上的票與店員的臉 */
  cameraPose() { return { pos: new THREE.Vector3(0, 1.63, -0.98), look: new THREE.Vector3(0, 1.27, -2.1) }; }

  /** 金額小的先對，最大的一張留到最後 */
  start(tickets: Ticket[]) {
    this.queue = [...tickets].sort((a, b) => a.prize - b.prize); this.index = 0; this.active = true;
    this.next();
  }
  private get level() { const t = this.queue[this.index]!; return winLevel(t.prize, t.price); }
  /** 前面的小獎快速帶過；大獎不管排第幾都完整演出 */
  private get quick() { return this.index < this.queue.length - 1 && this.level !== 'big' && this.level !== 'jackpot'; }
  private show(t: Ticket, stamp: boolean) {
    this.paper.material.map?.dispose();
    this.paper.material.map = openTicketTexture(t, stamp); this.paper.material.needsUpdate = true;
  }
  private next() {
    const t = this.queue[this.index]!;
    this.show(t, false);
    this.paper.visible = true; this.beam.visible = false; this.reading = true;
    this.phase = 'slide'; this.time = 0;
    this.hooks.scan(t, this.index, this.queue.length);
  }
  private reveal() {
    const t = this.queue[this.index]!;
    this.phase = 'show'; this.time = 0; this.beam.visible = false;
    this.show(t, true);
    if (!this.quick) { this.reading = false; this.burst(t); }
    this.hooks.result(t, this.quick);
  }
  /** 櫃台兩側各一個小拉炮，獎越大越多 */
  burst(t: Ticket) {
    const count = { none: 0, small: 50, medium: 90, big: 150, jackpot: 220 }[winLevel(t.prize, t.price)];
    this.confetti.burst(count, (i) => {
      const s = i % 2 ? 1 : -1;
      return { p: new THREE.Vector3(s * 0.42, 1.05, -2.02), v: new THREE.Vector3(-s * (0.1 + Math.random() * 0.75), 1.15 + Math.random() * 1.05, -0.35 + Math.random() * 0.75) };
    }, 0.3);
  }
  private finish() { this.active = false; this.reading = false; this.paper.visible = false; this.hooks.done(); }

  /** 快轉到下一步 */
  advance() {
    if (!this.active) return;
    if (this.phase !== 'show') this.reveal(); else this.time = 99;
  }
  /** 全部立刻兌完並離開 */
  finishAll() {
    if (!this.active) return;
    if (this.phase === 'show') this.index++;
    for (; this.index < this.queue.length; this.index++) this.hooks.result(this.queue[this.index]!, false);
    this.finish();
  }

  update(dt: number) {
    this.confetti.update(dt);
    if (!this.active) return;
    this.time += dt;
    const quick = this.quick, scan = quick ? 0.32 : SCAN;
    if (this.phase === 'slide') {
      const k = Math.min(1, this.time / (quick ? 0.18 : SLIDE)), e = 1 - (1 - k) ** 3;
      this.paper.position.set(0.25 * (1 - e), REST.y + 0.1 * (1 - e), REST.z + 0.55 * (1 - e)); this.paper.rotation.z = -0.35 * (1 - e);
      if (k === 1) { this.phase = 'scan'; this.time = 0; this.beam.visible = true; }
    } else if (this.phase === 'scan') {
      this.beam.position.y = H / 2 - H * Math.min(1, this.time / scan);
      if (this.time >= scan) {
        if (quick) this.reveal(); else { this.phase = 'count'; this.time = this.tickAt = 0; this.beam.visible = false; }
      }
    } else if (this.phase === 'count') {
      const k = Math.min(1, this.time / COUNT[this.level]);
      if (k === 1) this.reveal();
      else if (this.time >= this.tickAt) { this.tickAt = this.time + TICK; this.hooks.count(Math.round(this.queue[this.index]!.prize * (1 - (1 - k) ** 3)), k); }
    } else {
      this.paper.position.y = REST.y + Math.abs(Math.sin(Math.min(1, this.time * 3) * Math.PI)) * 0.03;
      const hold = quick ? 0.35 : HOLD[this.level];
      if (this.time > hold) { if (++this.index < this.queue.length) this.next(); else this.finish(); }
    }
  }
}
