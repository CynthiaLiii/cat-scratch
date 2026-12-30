/** 手機用的互動標記：貼在東西旁邊的小手指。遠的只有小圓點，走近才出現文字，點標記或點東西都可以。 */
import * as THREE from 'three';

export interface Mark {
  at: THREE.Vector3;
  /** null 代表現在不用提示 */
  text: () => string | null;
  /** 點標記時做的事；沒有就只是提示，要點東西本身 */
  tap?: () => void;
  /** 文字放在圖示左邊，避開說話泡泡 */
  left?: boolean;
}
/** 走到多近才能互動，以及多遠開始出現小圓點 */
const NEAR = 2.8, FAR = 5.5;
const FINGER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11V4.8a1.8 1.8 0 0 1 3.6 0V10l5.2 1.1a2.6 2.6 0 0 1 2 2.9l-.7 4.2A3.4 3.4 0 0 1 15.7 21h-3.5a4 4 0 0 1-3-1.4L4.9 14.7a1.7 1.7 0 0 1 2.4-2.3z"/></svg>';

interface Shown { mark: Mark; near: boolean; x0: number; x1: number; y0: number; y1: number }

export class Marks {
  private box: HTMLElement;
  private els = new Map<Mark, { el: HTMLElement; label: HTMLElement }>();
  private shown: Shown[] = [];
  private p = new THREE.Vector3();
  constructor(box: HTMLElement) { this.box = box; }

  private make(m: Mark) {
    const el = document.createElement('div'), icon = document.createElement('i'), label = document.createElement('span');
    el.className = 'mark'; icon.innerHTML = FINGER;
    el.append(icon, label); this.box.append(el);
    const v = { el, label }; this.els.set(m, v);
    return v;
  }
  hide() { this.box.hidden = true; this.shown = []; }

  update(marks: Mark[], camera: THREE.PerspectiveCamera) {
    this.box.hidden = false; this.shown = [];
    for (const [m, v] of this.els) if (!marks.includes(m)) v.el.hidden = true;
    const list = marks.map((mark) => ({ mark, d: camera.position.distanceTo(mark.at) })).sort((a, b) => a.d - b.d);
    for (const { mark, d } of list) {
      const { el, label } = this.els.get(mark) ?? this.make(mark), text = d < FAR ? mark.text() : null;
      const p = this.p.copy(mark.at).project(camera);
      el.hidden = !text || p.z > 1 || Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.95;
      if (el.hidden || !text) continue;
      const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight, near = d < NEAR;
      const w = near ? 30 + text.length * 15 : 8;
      // 文字快超出畫面時換到另一邊
      const left = x + w > innerWidth ? true : x - w < 0 ? false : !!mark.left;
      const s: Shown = { mark, near, x0: left ? x - w : x - 15, x1: left ? x + 15 : x + w, y0: y - 15, y1: y + 15 };
      // 和更近的標記重疊時就不顯示，畫面才不會擠
      if (this.shown.some((o) => s.x0 < o.x1 && s.x1 > o.x0 && s.y0 < o.y1 && s.y1 > o.y0)) { el.hidden = true; continue; }
      this.shown.push(s);
      if (label.textContent !== text) label.textContent = text;
      el.classList.toggle('near', near); el.classList.toggle('left', left);
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
  }
  /** 手指點到哪個標記 */
  hit(x: number, y: number) {
    return this.shown.find((s) => s.mark.tap && x > s.x0 - 8 && x < s.x1 + 8 && y > s.y0 - 8 && y < s.y1 + 8) ?? null;
  }
}
