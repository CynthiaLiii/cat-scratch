/** 全部音效都即時合成，不需要音檔。 */
export class Sound {
  private ctx?: AudioContext;
  private out?: GainNode;
  private scratchGain?: GainNode;
  private scratchFilter?: BiquadFilterNode;
  private noise?: AudioBuffer;
  private level = 0.6;

  /** 必須由使用者操作觸發 */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain(); this.out.gain.value = this.level; this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = (this.scratchFilter = c.createBiquadFilter()); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 0.8;
    const g = (this.scratchGain = c.createGain()); g.gain.value = 0;
    s.connect(f).connect(g).connect(this.out); s.start();
  }
  /** 手機切到別的 App 再回來時，聲音會被系統暫停 */
  wake() { if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume(); }
  setVolume(v: number) { this.level = v; if (this.out) this.out.gain.value = v; }

  /** 刮擦聲，speed 為 0～1 */
  scratch(speed: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.scratchGain!.gain.setTargetAtTime(speed * 0.4, t, 0.025);
    this.scratchFilter!.frequency.setTargetAtTime(1800 + speed * 2600, t, 0.03);
  }

  private tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'triangle', to?: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out!); o.start(t); o.stop(t + len + 0.02);
  }
  private puff(at: number, len: number, vol: number, freq: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise!; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out!); s.start(t, Math.random()); s.stop(t + len);
  }

  step() { this.puff(0, 0.09, 0.22, 380); }
  paper() { this.puff(0, 0.12, 0.18, 5200); this.puff(0.05, 0.09, 0.12, 4200); }
  deny() { this.tone(190, 0, 0.12, 0.2, 'square'); this.tone(150, 0.11, 0.16, 0.2, 'square'); }
  reveal() { this.tone(720, 0, 0.12, 0.14, 'sine', 980); }
  coin(at = 0) { this.tone(1320, at, 0.1, 0.16); this.tone(1980, at + 0.06, 0.35, 0.16); }
  register() { this.puff(0, 0.06, 0.4, 1600); this.coin(0.09); }
  can() { this.tone(820, 0, 0.09, 0.15, 'square', 560); this.puff(0, 0.05, 0.2, 3500); }

  meow(happy = false) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, len = happy ? 0.42 : 0.6, base = happy ? 620 : 470;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; f.type = 'bandpass'; f.Q.value = 3.2;
    o.frequency.setValueAtTime(base * 0.8, t); o.frequency.linearRampToValueAtTime(base * 1.35, t + len * 0.35); o.frequency.linearRampToValueAtTime(base * 0.75, t + len);
    f.frequency.setValueAtTime(800, t); f.frequency.linearRampToValueAtTime(2300, t + len * 0.4); f.frequency.linearRampToValueAtTime(900, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.06); g.gain.setValueAtTime(0.45, t + len * 0.55); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(f).connect(g).connect(this.out!); o.start(t); o.stop(t + len + 0.02);
  }
  /** 桌上刮到中獎：輕輕一聲 */
  ding() { this.tone(1568, 0, 0.9, 0.1, 'sine'); this.tone(2349, 0.02, 0.6, 0.04, 'sine'); }
  heartbeat() { for (let i = 0; i < 4; i++) { this.tone(78, i * 0.62, 0.16, 0.55, 'sine', 46); this.tone(66, i * 0.62 + 0.19, 0.2, 0.4, 'sine', 40); } }
  /** 金額往上跳，k 為 0～1 */
  tick(k: number) { this.tone(440 + k * 700, 0, 0.05, 0.09, 'square'); }
  /** 門後傳來悶悶的歡呼聲 */
  crowd() { for (let i = 0; i < 5; i++) { this.puff(i * 0.16, 0.7, 0.1 + (i % 3) * 0.05, 420); this.tone(210 + (i * 47) % 130, i * 0.13, 0.55, 0.018, 'triangle', 330); } }
  /** 起跑的哨聲與開閘 */
  whistle() { this.tone(2100, 0, 0.32, 0.1, 'square', 2300); this.puff(0.26, 0.12, 0.45, 900); }
  gallop() { this.puff(0, 0.06, 0.13, 320); this.puff(0.07, 0.05, 0.08, 420); }
  /** 拉霸的拉桿與轉輪停下 */
  lever() { this.tone(260, 0, 0.16, 0.08, 'sawtooth', 120); this.puff(0.16, 0.1, 0.4, 900); for (let i = 0; i < 9; i++) this.tone(560 + (i % 3) * 90, 0.24 + i * 0.075, 0.04, 0.035, 'square'); }
  reel(i: number) { this.puff(0, 0.07, i < 0 ? 0.2 : 0.45, 700); this.tone(392 + i * 98, 0, 0.14, 0.12); }
  /** 推幣機：投幣、金幣落在檯面上 */
  insert() { this.tone(980, 0, 0.05, 0.08, 'square', 700); this.tone(2300, 0.42, 0.12, 0.07); this.tone(3100, 0.45, 0.16, 0.05); }
  door() { this.tone(210, 0, 0.35, 0.05, 'sawtooth', 150); this.puff(0.28, 0.14, 0.4, 500); }
  lose() { this.tone(392, 0, 0.18, 0.14); this.tone(330, 0.16, 0.3, 0.14); }
  win(level: 'small' | 'medium' | 'big' | 'jackpot') {
    const n = { small: 3, medium: 5, big: 9, jackpot: 18 }[level];
    const scale = [523, 659, 784, 1047, 1319, 1568];
    for (let i = 0; i < n; i++) this.tone(scale[i % 6]!, i * 0.095, 0.32, 0.2);
    if (level !== 'small') for (let i = 0; i < n; i++) this.coin(0.3 + i * 0.11);
  }
}
