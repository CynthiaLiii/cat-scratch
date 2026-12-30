/** 蠟筆手繪風：crayonize 處理平面圖，crayonMesh 把同樣的筆觸畫在立體表面上。 */
import * as THREE from 'three';

type Ctx = CanvasRenderingContext2D;

/** 平滑雜訊：先灑亂數格點，再做雙線性內插 */
function noiseField(step: number) {
  const N = 64, g = Float32Array.from({ length: N * N }, () => Math.random() * 2 - 1);
  return (x: number, y: number) => {
    const u = x / step, v = y / step, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const at = (p: number, q: number) => g[(q & 63) * N + (p & 63)]!;
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/** 讓每個像素往旁邊隨機取樣，色塊邊界就會變成蠟筆的毛邊；再加一點明暗顆粒。 */
export function crayonize(c: Ctx, w: number, h: number, scale = 1, grain = 0.09) {
  const src = c.getImageData(0, 0, w, h), out = c.createImageData(w, h);
  const s = src.data, o = out.data;
  const nx = noiseField(9 * scale), ny = noiseField(9 * scale), tone = noiseField(5 * scale);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = Math.min(w - 1, Math.max(0, Math.round(x + (nx(x, y) * 2.4 + (Math.random() - 0.5) * 3.4) * scale)));
    const py = Math.min(h - 1, Math.max(0, Math.round(y + (ny(x, y) * 2.4 + (Math.random() - 0.5) * 3.4) * scale)));
    const a = (py * w + px) * 4, b = (y * w + x) * 4;
    const k = 1 + (tone(x, y) * 0.5 + (Math.random() - 0.5)) * grain;
    o[b] = s[a]! * k; o[b + 1] = s[a + 1]! * k; o[b + 2] = s[a + 2]! * k; o[b + 3] = s[a + 3]!;
  }
  return out;
}

/** puff：泡芙；choco：黑巧；calico、tuxedo、gray 是娛樂室的荷官；mochi、silver、chestnut 是客人；shiba 之後是賽狗場的小狗 */
export const COAT = { siamese: 0, tabby: 1, black: 2, plain: 3, puff: 4, choco: 5, calico: 6, tuxedo: 7, gray: 8, mochi: 9, silver: 10, chestnut: 11, shiba: 12, beagle: 13, cloud: 14, ink: 15, spot: 16, peanut: 17 } as const;
export const PART = { head: 0, body: 1, tail: 2, arm: 3, paw: 4, other: 5 } as const;

/** 所有角色共用的色調（白天／夜晚），直接是螢幕顯示的顏色 */
const tint = { value: new THREE.Vector3(1, 1, 1) };
export function tintSprites(color: THREE.Color) {
  const c = color.clone().convertLinearToSRGB();
  tint.value.set(c.r, c.g, c.b);
}

const NOISE = /* glsl */ `
float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

const VERTEX = /* glsl */ `
attribute float shell;
uniform float uFuzz;
varying vec3 vP, vN, vW, vV;
varying float vShell;
void main() {
  vShell = shell; vP = position; vN = normal;
  vec4 w = modelMatrix * vec4(position + normal * uFuzz * shell, 1.);
  vW = normalize(mat3(modelMatrix) * normal); vV = cameraPosition - w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
uniform int uCoat, uPart;
uniform vec3 uColor, uTint;
uniform float uGrain, uBlink, uLook;
varying vec3 vP, vN, vW, vV;
varying float vShell;
${NOISE}
const vec3 CREAM = vec3(.968, .922, .855), COCOA = vec3(.325, .247, .223), LILAC = vec3(.655, .525, .463);
const vec3 BROWN = vec3(.87, .54, .27), BARK = vec3(.45, .22, .1), SAND = vec3(.98, .87, .69), EAR = vec3(.87, .63, .52);
const vec3 INK = vec3(.095, .086, .108), CHOCO = vec3(.165, .1, .078);
const vec3 MILK = vec3(.985, .945, .87), CARAMEL = vec3(.8, .5, .24), TOAST = vec3(.9, .66, .37), BLUSH = vec3(.96, .68, .58);
const vec3 SNOW = vec3(.97, .945, .91), GINGER = vec3(.88, .53, .26), SOOT = vec3(.2, .165, .165), SLATE = vec3(.47, .53, .62), MIST = vec3(.7, .75, .81);
float band(float v, float c, float w) { return 1. - smoothstep(w * .8, w, abs(v - c)); }
float inEar(vec3 q, float grow) {
  float h = (q.y - .4) / .5;
  return step(0., h) * step(h, 1.) * step(abs(abs(q.x) - .64 - h * .03), .2 * (1. - h) + grow) * step(.05, q.z);
}
/** 小狗：頭的中心在兩眼之間，口鼻往前凸；身體沿著 z，y = 0 是背脊中線 */
vec3 dogCoat(vec3 q, bool head) {
  float ax = abs(q.x), front = smoothstep(-.05, .3, q.z);
  float muzzle = (1. - smoothstep(.85, 1., length(vec2(q.x / .5, (q.y + .5) / .42)))) * front;
  float brow = (1. - smoothstep(.1, .13, length(vec2(ax - .34, (q.y - .36) * 1.3)))) * front;
  bool body = uPart == ${PART.body}, leg = uPart == ${PART.arm}, tail = uPart == ${PART.tail};
  float sock = smoothstep(-.72, -.86, q.y);
  if (uCoat == ${COAT.shiba}) {
    vec3 fur = vec3(.9, .56, .27);
    if (head) {
      vec3 c = mix(fur, MILK, smoothstep(-.12, -.3, q.y - (ax - .5) * .5) * front);
      return mix(mix(c, MILK, brow), EAR, inEar(q, -.03));
    }
    if (body) return mix(fur, MILK, smoothstep(-.12, -.3, q.y));
    return leg ? mix(fur, MILK, sock) : mix(fur, MILK, smoothstep(.12, .3, q.z));
  }
  if (uCoat == ${COAT.beagle}) {
    vec3 fur = vec3(.76, .46, .24);
    if (head) {
      float blaze = (1. - smoothstep(.1, .15, ax - max(0., q.y - .3) * -.1)) * front;
      return mix(mix(fur, BARK, smoothstep(.8, .9, ax)), SNOW, max(muzzle, blaze));
    }
    if (body) return mix(mix(SNOW, fur, smoothstep(-.2, -.1, q.y + sin(q.z * 5.) * .06)), SOOT, smoothstep(.16, .26, q.y + sin(q.z * 4.) * .08));
    return tail ? mix(SOOT, SNOW, smoothstep(.85, 1., q.y)) : SNOW;
  }
  if (uCoat == ${COAT.cloud}) {
    vec3 c = vec3(.985, .96, .915);
    if (!head) return c;
    c = mix(c, BLUSH, .6 * (1. - smoothstep(.09, .17, length(vec2(ax - .7, (q.y + .3) * 1.3)))) * front);
    return mix(c, vec3(.97, .8, .74), inEar(q, -.03));
  }
  if (uCoat == ${COAT.ink}) {
    vec3 tan = vec3(.78, .48, .24);
    if (head) return mix(mix(INK, tan, max(brow, muzzle)), EAR * .7, inEar(q, -.05));
    return leg ? mix(INK, tan, sock) : INK;
  }
  if (uCoat == ${COAT.spot}) {
    if (head && ax > .86) return SOOT;
    return mix(SNOW, SOOT, step(head ? .7 : .64, noise(q * 3.1 + 9.)) * (1. - muzzle));
  }
  vec3 fur = vec3(.62, .34, .17);
  if (head) return mix(mix(fur, BARK * .8, smoothstep(.82, .9, ax)), vec3(.88, .64, .4), max(muzzle, brow));
  if (body) return mix(fur, vec3(.88, .64, .4), smoothstep(-.3, -.45, q.y));
  return leg ? mix(fur, vec3(.88, .64, .4), sock) : fur;
}
vec3 coat(vec3 q) {
  float ax = abs(q.x), front = smoothstep(-.05, .25, q.z);
  if (uCoat == ${COAT.plain}) return uColor;
  if (uCoat == ${COAT.black}) {
    if (uPart == ${PART.paw}) return mix(INK, vec3(.36, .335, .375), band(ax, .34, .06) * step(-1.15, q.y) * step(q.y, -.12) * step(.3, q.z));
    return INK;
  }
  bool head = uPart == ${PART.head};
  if (uCoat >= ${COAT.shiba}) return dogCoat(q, head);
  if (uCoat == ${COAT.choco}) return CHOCO;
  if (uCoat == ${COAT.puff}) {
    // 頭頂和耳朵像烤過的泡芙皮，往下是奶油
    if (head) {
      vec3 c = mix(MILK, TOAST, smoothstep(.1, .22, q.y + ax * .16 + sin(q.x * 9.) * .035 - max(0., -q.z) * .35));
      c = mix(c, CARAMEL, smoothstep(.42, .75, q.y));
      c = mix(c, BLUSH, .75 * (1. - smoothstep(.09, .17, length(vec2(ax - .66, (q.y + .42) * 1.3)))) * front);
      c = mix(c, vec3(.98, .84, .72), inEar(q, 0.));
      return mix(c, CARAMEL * .7, (1. - step(.055, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    if (uPart == ${PART.body}) return mix(MILK, TOAST, smoothstep(.35, -.25, q.z) * smoothstep(.5, 1.2, q.y));
    if (uPart == ${PART.arm}) return mix(MILK, TOAST, smoothstep(-.7, -1.05, q.y));
    return mix(TOAST, CARAMEL, step(.56, fract(length(q) * 1.4)));
  }
  if (uCoat == ${COAT.calico}) {
    if (head) {
      vec3 c = mix(SNOW, GINGER, smoothstep(.02, .06, q.x - .12 + q.y * .25) * smoothstep(-.12, -.04, q.y));
      c = mix(c, SOOT, smoothstep(.02, .06, -q.x - .2 + q.y * .2) * smoothstep(.02, .1, q.y));
      c = mix(c, EAR, inEar(q, 0.));
      return mix(c, EAR * .8, (1. - step(.06, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    float a = noise(q * 1.5 + 4.), b = noise(q * 1.5 + 21.);
    return mix(mix(SNOW, GINGER, step(.6, a)), SOOT, step(.64, b));
  }
  if (uCoat == ${COAT.tuxedo}) {
    if (head) {
      float muzzle = 1. - smoothstep(.0, .05, length(vec2(q.x / (.2 + max(0., -q.y) * .75), (q.y + .55) / .62)) - 1.);
      vec3 c = mix(INK, SNOW, muzzle * front);
      c = mix(c, EAR * .75, inEar(q, 0.));
      return mix(c, INK, (1. - step(.06, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    if (uPart == ${PART.body}) return mix(INK, SNOW, (1. - smoothstep(.3, .4, ax)) * smoothstep(.2, .4, q.z));
    if (uPart == ${PART.arm}) return mix(INK, SNOW, smoothstep(-.85, -.95, q.y));
    return INK;
  }
  if (uCoat == ${COAT.gray}) {
    if (head) {
      vec3 c = mix(SLATE, MIST, (1. - smoothstep(.7, 1., length(vec2(q.x / .42, (q.y + .62) / .3)))) * front);
      c = mix(c, vec3(.78, .66, .69), inEar(q, 0.));
      return mix(c, SLATE * .5, (1. - step(.06, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    return uPart == ${PART.body} ? mix(SLATE, MIST, (1. - smoothstep(.34, .5, ax)) * smoothstep(.2, .45, q.z)) : SLATE;
  }
  // 坐著的客人：四隻腳掌
  float sock = uPart == ${PART.body} ? smoothstep(.34, .24, q.y) * smoothstep(.45, .6, q.z) : 0.;
  if (uCoat == ${COAT.mochi}) {
    vec3 c = SNOW;
    if (head) {
      c = mix(c, vec3(.8, .74, .7), smoothstep(.02, .08, q.x - .3 + q.y * .1) * smoothstep(.16, .24, q.y));
      c = mix(c, BLUSH, .7 * (1. - smoothstep(.09, .18, length(vec2(ax - .66, (q.y + .42) * 1.3)))) * front);
      c = mix(c, vec3(.98, .78, .74), inEar(q, 0.));
      return mix(c, vec3(.88, .5, .47), (1. - step(.06, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    return uPart == ${PART.tail} ? mix(c, vec3(.8, .74, .7), smoothstep(.8, .95, q.z)) : c;
  }
  if (uCoat == ${COAT.chestnut}) {
    vec3 fur = vec3(.56, .31, .19), pale = vec3(.93, .78, .6);
    if (head) {
      vec3 c = mix(fur, pale, (1. - smoothstep(.75, 1., length(vec2(q.x / .46, (q.y + .62) / .34)))) * front);
      c = mix(c, fur * .7, smoothstep(.6, .85, q.y));
      c = mix(c, EAR, inEar(q, 0.));
      return mix(c, BARK * .7, (1. - step(.06, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
    }
    if (uPart == ${PART.body}) return mix(fur, pale, max(sock, (1. - smoothstep(.8, 1., length(vec2(q.x / .5, (q.y - 1.4) / .62)))) * smoothstep(.3, .5, q.z)));
    return mix(fur, pale, smoothstep(.95, 1.1, q.z));
  }
  if (uCoat == ${COAT.siamese}) {
    if (uPart == ${PART.head}) {
      vec3 c = mix(CREAM, COCOA, (1. - smoothstep(.32, .86, length(vec2(q.x * .95, (q.y + .24) * 1.15)))) * front);
      c = mix(c, COCOA, smoothstep(.38, .72, q.y) * smoothstep(.25, .42, ax));
      return mix(c, LILAC, inEar(q, 0.));
    }
    if (uPart == ${PART.body}) return mix(CREAM, COCOA, smoothstep(.85, .15, q.y) * smoothstep(.35, .8, q.z + ax * .35));
    if (uPart == ${PART.arm}) return mix(CREAM, COCOA, smoothstep(-.15, -.75, q.y));
    return COCOA;
  }
  // 虎斑：小虎是橘色，年糕是銀灰色
  bool silver = uCoat == ${COAT.silver};
  vec3 BASE = silver ? MIST : BROWN, LINE = silver ? vec3(.33, .36, .43) : BARK, PALE = silver ? SNOW : SAND;
  if (uPart == ${PART.head}) {
    vec3 c = BASE; float dark = 0.;
    float top = smoothstep(.16, .2, q.y - ax * .25);
    dark = max(dark, max(band(q.x, 0., .062), band(ax, .24, .058)) * top);
    float side = smoothstep(.5, .95, ax + max(0., -q.z) * .9);
    dark = max(dark, max(band(q.y, -.02, .1 * side), band(q.y, -.36, .1 * side)));
    c = mix(c, PALE, (1. - smoothstep(.7, 1., length(vec2(q.x / .46, (q.y + .82) / .34)))) * front);
    c = mix(c, LINE, max(dark, smoothstep(.78, .92, q.y)));
    c = mix(c, EAR, inEar(q, 0.));
    return mix(c, LINE, (1. - step(.065, length(vec2(q.x, (q.y + .4) * 1.35)))) * front);
  }
  if (uPart == ${PART.body}) {
    // 胸口和腳掌是淺色，前腳和身體一樣有條紋
    float belly = max(sock, (1. - smoothstep(.8, 1., length(vec2(q.x / .5, (q.y - 1.4) / .62)))) * smoothstep(.3, .5, q.z));
    float w = .2 * smoothstep(.38, .95, ax + max(0., -q.z + .1));
    vec3 c = mix(BASE, LINE, 1. - smoothstep(w * .85, w + .001, abs(fract(q.y * 2.5 - ax * .22) - .5)));
    return mix(c, PALE, belly);
  }
  return mix(BASE, LINE, step(.56, fract(length(q) * 1.9)));
}
void main() {
  // 取樣位置隨機抖動：色塊邊界就會有蠟筆毛邊
  vec3 g = vP * uGrain;
  vec3 smoothJ = vec3(noise(g * .22), noise(g * .22 + 17.), noise(g * .22 + 31.)) - .5;
  vec3 fine = vec3(noise(g), noise(g + 11.), noise(g + 23.)) - .5;
  vec3 q = vP + (smoothJ * 2.2 + fine * 3.2) / uGrain;
  vec3 col = coat(q);
  float eye = 0.;
  if (uPart == ${PART.head} && vP.z > 0.) {
    vec3 e = mix(vP, q, .35);
    // 小狗的眼睛高一點，才不會被口鼻擋住
    vec2 d = vec2(abs(e.x) - .37, (e.y + (uCoat >= ${COAT.shiba} ? -.05 : .22)) / uBlink);
    float r = length(d);
    eye = 1. - step(.205, r);
    if (eye > 0.) {
      vec2 pd = vec2(e.x - sign(e.x) * .37 - uLook, d.y);
      col = uBlink > .4 && length(pd) < .142 ? INK : vec3(.995, .955, .885);
    }
  }
  // 外層絨毛：愈外層愈稀疏；眼睛保持乾淨
  if (vShell > 0. && (eye > 0. || noise(g * 1.25) < .36 + vShell * .42)) discard;

  vec3 n = normalize(vW), v = normalize(vV);
  float grain = noise(g * .8) - .5, h = dot(n, normalize(vec3(.28, .82, .5))) * .5 + .5, ndv = max(0., dot(n, v));
  if (eye < .5) {
    if (uCoat == ${COAT.choco}) col += vec3(.17, .095, .055) * smoothstep(.45, 1., h + grain * .22) + vec3(.09, .05, .03) * pow(1. - ndv, 3.);
    else if (uCoat == ${COAT.black} || ((uCoat == ${COAT.tuxedo} || uCoat == ${COAT.ink}) && col.r < .4)) col += vec3(.075, .07, .086) * smoothstep(.45, 1., h + grain * .22) + vec3(.045) * pow(1. - ndv, 3.);
    else {
      col *= mix(vec3(.74, .665, .66), vec3(1.), smoothstep(.2, .62, h + grain * .2));
      if (uCoat == ${COAT.tabby}) col = mix(BARK, col, smoothstep(.1, .3, ndv + grain * .2));
    }
    col *= 1. + grain * .13;
  }
  gl_FragColor = vec4(col * uTint, 1.);
}`;

const SHELLS = 5;
export interface CrayonOptions {
  coat: keyof typeof COAT;
  part?: keyof typeof PART;
  color?: string;
  /** 模型單位換算成公尺的倍率，用來讓所有角色的筆觸粗細一致 */
  scale: number;
  /** 絨毛長度（公尺） */
  fuzz?: number;
  /** 筆觸細緻度；離鏡頭很近的貓掌要更細 */
  grain?: number;
  /** 絨毛層數；同時出現很多隻時用少一點 */
  shells?: number;
}
export type CrayonMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

export function crayonMesh(geometry: THREE.BufferGeometry, opt: CrayonOptions): CrayonMesh {
  const g = new THREE.InstancedBufferGeometry(), shells = opt.shells ?? SHELLS;
  g.setIndex(geometry.index);
  g.setAttribute('position', geometry.getAttribute('position')); g.setAttribute('normal', geometry.getAttribute('normal'));
  g.setAttribute('shell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: shells }, (_, i) => i / Math.max(1, shells - 1)), 1));
  g.instanceCount = shells;
  const c = new THREE.Color(opt.color ?? '#ffffff').convertLinearToSRGB();
  const m = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, toneMapped: false,
    uniforms: {
      uCoat: { value: COAT[opt.coat] }, uPart: { value: PART[opt.part ?? 'other'] }, uTint: tint,
      uColor: { value: new THREE.Vector3(c.r, c.g, c.b) },
      uFuzz: { value: (opt.fuzz ?? 0.009) / opt.scale }, uGrain: { value: (opt.grain ?? 210) * opt.scale },
      uBlink: { value: 1 }, uLook: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.scale.setScalar(opt.scale);
  mesh.castShadow = true;
  // 陰影只需要本體，不用重畫每一層絨毛
  mesh.onBeforeShadow = () => { g.instanceCount = 1; };
  mesh.onAfterShadow = () => { g.instanceCount = shells; };
  return mesh;
}
