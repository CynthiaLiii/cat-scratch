/** 把「距離函數」描述的柔軟造型轉成網格（surface nets），用來捏出圓潤、連成一體的貓。 */
import * as THREE from 'three';

export type Sdf = (x: number, y: number, z: number) => number;
export type P3 = [number, number, number];

export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const ellipsoid = (c: P3, r: P3): Sdf => (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
  const k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** 兩端粗細不同的膠囊 */
export const limb = (a: P3, b: P3, ra: number, rb: number): Sdf => {
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (x, y, z) => {
    const t = Math.min(1, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2));
    return Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - (ra + (rb - ra) * t);
  };
};
/** 沿著曲線的管子，尾巴用 */
export const rope = (points: P3[], r: number, segments = 14): Sdf => {
  const pts = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))).getPoints(segments);
  const parts = pts.slice(1).map((p, i) => limb(pts[i]!.toArray() as P3, p.toArray() as P3, r, r));
  return (x, y, z) => { let m = Infinity; for (const f of parts) m = Math.min(m, f(x, y, z)); return m; };
};
export const blend = (k: number, ...f: Sdf[]): Sdf => (x, y, z) => f.reduce((m, g) => smin(m, g(x, y, z), k), 1e3);

/** step 是網格大小；愈小愈細緻 */
export function sculpt(sdf: Sdf, lo: P3, hi: P3, step: number): THREE.BufferGeometry {
  const n = lo.map((l, i) => Math.ceil((hi[i]! - l) / step) + 1) as P3;
  const [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    val[at(i, j, k)] = sdf(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);

  const pos: number[] = [], nor: number[] = [], index: number[] = [], e = step * 0.2;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0;
    const v = (q: number) => val[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!;
    for (let q = 0; q < 8; q++) for (const b of [1, 2, 4]) if (!(q & b)) {
      const s = v(q), t = v(q | b);
      if (s < 0 === t < 0) continue;
      const f = s / (s - t); c++;
      x += (q & 1) + (b === 1 ? f : 0); y += ((q >> 1) & 1) + (b === 2 ? f : 0); z += (q >> 2) + (b === 4 ? f : 0);
    }
    if (!c) continue;
    let px = lo[0] + (i + x / c) * step, py = lo[1] + (j + y / c) * step, pz = lo[2] + (k + z / c) * step;
    let gx = 0, gy = 0, gz = 0;
    // 往真正的表面推近，讓網格更平滑
    for (let r = 0; r < 3; r++) {
      gx = sdf(px + e, py, pz) - sdf(px - e, py, pz); gy = sdf(px, py + e, pz) - sdf(px, py - e, pz); gz = sdf(px, py, pz + e) - sdf(px, py, pz - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (r < 2) { const d = Math.max(-step, Math.min(step, sdf(px, py, pz))); px -= gx * d; py -= gy * d; pz -= gz * d; }
    }
    id[at(i, j, k)] = pos.length / 3;
    pos.push(px, py, pz); nor.push(gx, gy, gz);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)]! < 0;
    if (s !== val[at(i + 1, j, k)]! < 0) quad(id[at(i, j - 1, k - 1)]!, id[at(i, j, k - 1)]!, id[at(i, j, k)]!, id[at(i, j - 1, k)]!, !s);
    if (s !== val[at(i, j + 1, k)]! < 0) quad(id[at(i - 1, j, k - 1)]!, id[at(i - 1, j, k)]!, id[at(i, j, k)]!, id[at(i, j, k - 1)]!, !s);
    if (s !== val[at(i, j, k + 1)]! < 0) quad(id[at(i - 1, j - 1, k)]!, id[at(i, j - 1, k)]!, id[at(i, j, k)]!, id[at(i - 1, j, k)]!, !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}
