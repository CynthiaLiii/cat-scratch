/** 遊戲機台共用的材質與零件：烤漆、招牌、圓角板、金色。 */
import * as THREE from 'three';
import * as T from './textures.ts';

export const std = (color: string, map?: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...(map ? { map } : {}), ...extra });

/** 機台的金色零件 */
export const goldPaint = () => std('#e9ac3f', undefined, { metalness: 0.5, roughness: 0.34, emissive: '#5a3208', emissiveIntensity: 0.45 });

/** 機身的烤漆：底色加上小小的金色貓掌 */
export const lacquerTexture = (base = '#a5323a', light = '#c84a48', dark = '#7d2029') => T.canvasTexture(512, 512, (c, w, h) => {
  c.fillStyle = base; c.fillRect(0, 0, w, h); T.strokes(c, w, h, 90, [light, dark], 0.16);
  c.fillStyle = 'rgba(240,189,85,.5)';
  for (const [x, y] of [[128, 128], [384, 384]] as const) T.pawPath(c, x, y, 34);
  for (const [x, y] of [[384, 128], [128, 384]] as const) { c.beginPath(); c.moveTo(x, y - 20); c.lineTo(x + 13, y); c.lineTo(x, y + 20); c.lineTo(x - 13, y); c.fill(); }
});
/** 招牌：放射光芒底、金色立體字，兩側貓掌 */
export const signTexture = (text: string, light = '#b33a35', dark = '#4d1622') => T.canvasTexture(1040, 320, (c, w, h) => {
  const g = c.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, w * 0.55); g.addColorStop(0, light); g.addColorStop(1, '#4d1622');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,208,110,.13)'; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12; c.beginPath(); c.moveTo(w / 2, h / 2); c.arc(w / 2, h / 2, w, a, a + 0.13); c.fill(); }
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = '900 176px ' + T.FONT;
  c.strokeStyle = 'rgba(30,10,16,.75)'; c.lineWidth = 34; c.strokeText(text, w / 2, h / 2 + 10); c.strokeStyle = '#fff1c9'; c.lineWidth = 16; c.strokeText(text, w / 2, h / 2 + 10);
  const t = c.createLinearGradient(0, 70, 0, 250); t.addColorStop(0, '#ffd95e'); t.addColorStop(1, '#e8862e'); c.fillStyle = t; c.fillText(text, w / 2, h / 2 + 10);
  for (const x of [118, w - 118]) { c.fillStyle = '#fff1c9'; T.pawPath(c, x, h / 2 + 4, 66); c.fillStyle = '#f2b93f'; T.pawPath(c, x, h / 2 + 4, 54); }
});
/** 圓角長方形；holes 是要挖空的 [x, y, 寬, 高] */
export function plate(w: number, h: number, r: number, depth: number, bevel: number, holes: [number, number, number, number][] = []) {
  const trace = (s: THREE.Path, x: number, y: number, w: number, h: number, r: number) => {
    s.moveTo(x - w / 2 + r, y - h / 2); s.lineTo(x + w / 2 - r, y - h / 2); s.quadraticCurveTo(x + w / 2, y - h / 2, x + w / 2, y - h / 2 + r);
    s.lineTo(x + w / 2, y + h / 2 - r); s.quadraticCurveTo(x + w / 2, y + h / 2, x + w / 2 - r, y + h / 2); s.lineTo(x - w / 2 + r, y + h / 2);
    s.quadraticCurveTo(x - w / 2, y + h / 2, x - w / 2, y + h / 2 - r); s.lineTo(x - w / 2, y - h / 2 + r); s.quadraticCurveTo(x - w / 2, y - h / 2, x - w / 2 + r, y - h / 2);
  };
  const s = new THREE.Shape(); trace(s, 0, 0, w - bevel * 2, h - bevel * 2, r);
  for (const [x, y, hw, hh] of holes) { const o = new THREE.Path(); trace(o, x, y, hw + bevel * 2, hh + bevel * 2, 0.05); s.holes.push(o); }
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
}
