/** 手機走動時的觸控：左下拖曳是搖桿，其他地方拖曳轉視角，輕點則是互動。兩根手指可以同時操作。 */
const RADIUS = 52, SLOP = 10, TAP_MS = 350;

export interface TouchHooks {
  /** x 右、y 下，長度最多 1 */
  move: (x: number, y: number) => void;
  look: (dx: number, dy: number) => void;
  tap: (x: number, y: number) => void;
}
interface Finger { stick: boolean; x0: number; y0: number; x: number; y: number; at: number; dragged: boolean }

export class TouchWalk {
  private fingers = new Map<number, Finger>();
  private el: HTMLElement;
  private knob: HTMLElement;
  private hooks: TouchHooks;
  constructor(el: HTMLElement, hooks: TouchHooks) {
    this.el = el; this.knob = el.firstElementChild as HTMLElement; this.hooks = hooks;
  }

  down(e: PointerEvent) {
    const busy = [...this.fingers.values()].some((f) => f.stick);
    const stick = !busy && e.clientX < innerWidth * 0.5 && e.clientY > innerHeight * 0.4;
    this.fingers.set(e.pointerId, { stick, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), dragged: false });
  }
  move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    const ox = f.x - f.x0, oy = f.y - f.y0, d = Math.hypot(ox, oy);
    if (!f.dragged) {
      if (d < SLOP) return;
      f.dragged = true;
      // 搖桿出現在手指按下的地方
      if (f.stick) { this.el.classList.add('on'); this.el.style.left = `${f.x0}px`; this.el.style.top = `${f.y0}px`; }
    }
    if (!f.stick) { this.hooks.look(dx, dy); return; }
    const k = Math.min(1, d / RADIUS) / d;
    this.knob.style.transform = `translate(${ox * k * RADIUS}px, ${oy * k * RADIUS}px)`;
    this.hooks.move(ox * k, oy * k);
  }
  up(e: PointerEvent, cancelled = false) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.stick) this.rest();
    if (!cancelled && !f.dragged && performance.now() - f.at < TAP_MS) this.hooks.tap(f.x, f.y);
  }
  /** 離開走動模式時放開所有手指 */
  reset() { this.fingers.clear(); this.rest(); }
  private rest() {
    this.el.classList.remove('on');
    this.el.style.left = this.el.style.top = this.knob.style.transform = '';
    this.hooks.move(0, 0);
  }
}
