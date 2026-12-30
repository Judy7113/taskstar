import * as THREE from 'three';
import { S, sdfMesh } from './sdf.js';
import { starGeo } from './shapes.js';
import { dresser } from './outfit.js';
import { Skirt } from './skirt.js';
import { clothState, clothStep, softMat, soft } from './cloth.js';
import { damp, TAU, clamp, GLSL_NOISE, lerp, U } from './util.js';

const col = (h) => new THREE.Color(h);
const std = (color, roughness = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
export { starGeo, starShape } from './shapes.js';

/* ---------- 毛：同一個網格沿法線長出多層，越外層越細 ---------- */
let furQ = 1; const furs = [];
export const furLOD = (cam) => { const v = new THREE.Vector3(); for (const f of furs) { const d = f.getWorldPosition(v).distanceTo(cam); f.visible = d < 34; f.count = Math.max(3, Math.round(f.userData.n * furQ * clamp(1.35 - d / 16, 0.25, 1))); } };
export const setFurQuality = (q) => { furQ = q; furs.forEach((f) => { f.count = Math.max(4, Math.round(f.userData.n * q)); }); };
furry.drop = (m) => { const i = furs.indexOf(m.userData.fur); if (i >= 0) furs.splice(i, 1); };
export function furry(geo, { len = 0.07, dens = 46, n = 16, rough = 0.95 } = {}) {
  const base = new THREE.Mesh(geo, std('#ffffff', rough, { vertexColors: true })); base.castShadow = base.receiveShadow = true;
  const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array([...Array(n)].map((_, i) => (i + 1) / n)), 1));
  const m = std('#ffffff', 0.9, { vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uLen = { value: len }; s.uniforms.uDens = { value: dens }; s.uniforms.uNight = U.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS; varying float vS; varying vec3 vP; uniform float uLen;')
      .replace('#include <begin_vertex>', 'vS=aS; vP=position; vec3 transformed=position+normal*uLen*aS+vec3(0.,-uLen*.55*aS*aS,0.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vS; varying vec3 vP; uniform float uDens,uNight;\n#define uDay (1.-uNight*.75)\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 q=vP*uDens+vec3(sin(vP.y*21.),0.,cos(vP.x*17.))*.6; vec3 ci=floor(q),cf=fract(q)-.5; float r=h31(ci);
        float hgt=.45+.55*r; float w=.72*(1.-vS/hgt); if(vS>hgt||dot(cf,cf)>w*w+.02) discard;
        float clump=vn(vP.xy*9.+vP.z*7.); diffuseColor.rgb*=mix(.93,1.1,vS)*(.93+.14*r)*(.92+.16*clump);`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.95,.86)*(.05+.13*vS)*uDay;');
  };
  const f = new THREE.InstancedMesh(g, m, n); const I = new THREE.Matrix4(); for (let i = 0; i < n; i++) f.setMatrixAt(i, I);
  f.userData.n = n; f.count = Math.max(4, Math.round(n * furQ)); f.receiveShadow = true; f.frustumCulled = false; furs.push(f); base.add(f); base.userData.fur = f; return base;
}
const add = (parent, geo, mat, p, r, s) => { const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p); if (r) m.rotation.set(...r); if (s) m.scale.set(...(Array.isArray(s) ? s : [s, s, s])); m.castShadow = true; parent.add(m); return m; };
const J = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
const sph = new THREE.SphereGeometry(1, 24, 18);
const NOSE = new THREE.MeshPhysicalMaterial({ color: '#4a2c26', roughness: 0.28, clearcoat: 0.8 }), WHITE = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const BROW = std('#8f5e48', 0.9), LINE = std('#7a4a3c', 0.7), LIP = std('#bf6a5c', 0.85), MOUTH = std('#a84a55', 0.7), TONGUE = std('#ff9a9a', 0.7);
/* 眼睛：上深下淺的暖棕色，亮點固定在左上，看起來水水的 */
const EYE = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
const eyeG = (() => { const g = new THREE.SphereGeometry(1, 28, 20), P = g.attributes.position, c = [], a = col('#24130f'), b = col('#8a4f34'), k = new THREE.Color(); for (let i = 0; i < P.count; i++) { k.copy(a).lerp(b, clamp((-P.getY(i) - 0.15) * 1.1) ** 1.3); c.push(k.r, k.g, k.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; })();
/* 從正前方往臉上投影，找出那一點的表面深度；五官和腮紅都貼著臉長 */
const zAt = (f, x, y) => { let z = 1.4; for (let i = 0; i < 90 && z > -0.5; i++) { const d = f([x, y, z]); if (d < 0.0015) break; z -= Math.max(0.0015, d * 0.7); } return z; };
const wrap = (g, f, x, y, off) => { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const X = P.getX(i) + x, Y = P.getY(i) + y; P.setXYZ(i, X, Y, zAt(f, X, Y) + off); } g.computeVertexNormals(); return g; };
let blushT; const blushM = (c, o) => new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: o, roughness: 1, depthWrite: false, emissive: c, emissiveIntensity: 0.22, map: (blushT ||= (() => { const q = document.createElement('canvas'); q.width = q.height = 64; const x = q.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(q); })()) });
const arc = (w, h, q) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-1, -0.6, 0, 0.6, 1].map((t) => new THREE.Vector3(t * w, -h * (1 - t * t), -w * 0.35 * t * t))), 18, q, 6);

/* 主角的眼睛：又圓又亮的大眼睛，上深下淺，兩顆亮點加一點星光 */
let bigT; const bigEye = () => (bigT ||= (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 320; const g = c.getContext('2d'), E = (x, y, a, b, f, r = 0) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, a, b, r, 0, TAU); g.fill(); }; const q = g.createLinearGradient(0, 50, 0, 300); q.addColorStop(0, '#2c1613'); q.addColorStop(0.42, '#5f3224'); q.addColorStop(0.74, '#b26a3f'); q.addColorStop(1, '#f0b878'); E(128, 166, 104, 130, '#2b1614'); E(128, 176, 93, 117, q); E(128, 166, 44, 60, '#22100f'); const u = g.createRadialGradient(128, 268, 4, 128, 258, 80); u.addColorStop(0, 'rgba(255,230,180,.95)'); u.addColorStop(1, 'rgba(255,205,145,0)'); g.save(); g.beginPath(); g.ellipse(128, 176, 91, 115, 0, 0, TAU); g.clip(); g.fillStyle = u; g.fillRect(0, 170, 256, 150); g.restore(); E(92, 108, 35, 43, '#fff', -0.2); E(170, 226, 18, 22, 'rgba(255,255,255,.96)'); E(158, 92, 10, 12, 'rgba(255,255,255,.8)'); E(100, 250, 8, 9, 'rgba(255,255,255,.7)'); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })());
let bigM; const bigMat = () => (bigM ||= new THREE.MeshStandardMaterial({ map: bigEye(), transparent: true, roughness: 0.22, depthWrite: false, emissive: '#ffffff', emissiveMap: bigEye(), emissiveIntensity: 0.3 }));
/* f 是頭的形狀；r 是眼睛大小；m 是嘴巴大小 */
function face(head, f, { x, y, r, tall = 1.32, my, m, bx, by, bs, off = 0, blush = '#ff8f8a', bo = 0.62, big = 0 }) {
  const eyes = [], closed = [], no = (o) => { o.castShadow = false; return o; };
  for (const s of [1, -1]) {
    const z = zAt(f, x * s, y) + off, nx = (zAt(f, x * s + 0.02, y) - zAt(f, x * s - 0.02, y)) / 0.04, e = J(head, x * s, y, z - r * 0.12); e.rotation.y = -Math.atan(nx) * 0.75; const q = J(e, 0, 0, 0);
    if (big) { const G = wrap(new THREE.PlaneGeometry(big * 2, big * 2.5, 14, 16), f, x * s, y, off + 0.005).translate(-x * s, -y, -(z - r * 0.12)); const m = no(new THREE.Mesh(G, bigMat())); e.rotation.y = 0; m.renderOrder = 2; q.add(m); } else no(add(q, eyeG, EYE, null, null, [r, r * tall, r * 0.42])); if (!big) no(add(q, sph, WHITE, [-r * 0.28, r * tall * 0.4, r * 0.36], null, [r * 0.3, r * 0.34, r * 0.1])); if (!big) no(add(q, sph, WHITE, [r * 0.32, -r * tall * 0.38, r * 0.35], null, [r * 0.14, r * 0.14, r * 0.07])); q.userData.brow = J(e, 0, r * tall * 1.62, big ? -0.006 : 0); if (big) no(add(q.userData.brow, arc(r * 0.66, r * -0.24, r * 0.085), BROW, [s * r * 0.12, r * 0.42, 0.004], [0, s * 0.3, -s * 0.05])); else no(add(q.userData.brow, new THREE.CapsuleGeometry(r * 0.09, r * 0.62, 4, 8), LINE, null, [0, 0, Math.PI / 2 + s * 0.12])); eyes.push(q);
    const c = no(add(e, arc(r * 0.95, r * 0.55, r * 0.13), LINE, [0, r * 0.1, r * 0.3])); c.visible = false; closed.push(c);
    const k = new THREE.Mesh(wrap(new THREE.PlaneGeometry(bs * 2.3, bs * 1.7, 12, 10), f, bx * s, by, off + 0.004), blushM(blush, bo)); k.renderOrder = 1; head.add(k);
  }
  const mouth = J(head, 0, my, zAt(f, 0, my) + off + 0.002), smile = no(add(mouth, arc(m, m * 0.6, m * 0.17), LIP, [0, m * 0.2, 0]));
  const D = new THREE.Shape(); D.moveTo(-1, 0.1); D.quadraticCurveTo(0, -0.12, 1, 0.1); D.bezierCurveTo(1.08, -0.55, 0.62, -1.2, 0, -1.2); D.bezierCurveTo(-0.62, -1.2, -1.08, -0.55, -1, 0.1); const T = new THREE.Shape(); T.absellipse(0, -0.86, 0.5, 0.3, 0, TAU); const open = J(mouth, 0, m * 0.28, 0); no(add(open, new THREE.ShapeGeometry(D, 14), MOUTH)); no(add(open, new THREE.ShapeGeometry(T, 14), TONGUE, [0, 0, 0.02])); open.scale.set(m * 0.8, 0.001, m); open.visible = false;
  return { eyes, closed, smile, open, m };
}

const KEYS = { y: 0, lean: 0, roll: 0, bx: 0, by: 0, bz: 0, hx: 0, hy: 0, hz: 0, lx: 0, lz: 0.12, rx: 0, rz: 0.12, Lx: 0, Rx: 0, Lz: 0, Rz: 0, sq: 1, eye: 1, brow: 0, open: 0, tail: 0 };
const sin = Math.sin, cos = Math.cos;
/* 每個動作回傳關節目標；沒寫到的回到自然站姿 */
/* 彈琴時兩隻手的動作，由 piano.js 帶著走 */
export const HANDS = { l: 0, r: 0, hy: 0 };
const POSES = {
  idle: (t) => ({ sq: 1 + sin(t * 2) * 0.012, hz: sin(t * 0.7) * 0.03, lz: 0.14 + sin(t * 2) * 0.03, rz: 0.14 + sin(t * 2) * 0.03, tail: sin(t * 3) * 0.25 }),
  wave: (t) => ({ rz: 2.45 + sin(t * 11) * 0.38, rx: -0.2, hz: -0.14, roll: 0.05, open: 0.8, tail: sin(t * 12) * 0.5 }),
  cheer: (t) => { const h = Math.abs(sin(t * 6)); return { y: h * 0.32, lz: 2.5 + sin(t * 12) * 0.2, rz: 2.5 + sin(t * 12) * 0.2, sq: 0.94 + h * 0.1, open: 1, Lx: -h * 0.4, Rx: h * 0.3, hx: -0.15, tail: sin(t * 14) * 0.6 }; },
  clap: (t) => { const c = sin(t * 13) * 0.22; return { lx: -1.35, rx: -1.35, lz: -0.28 + c, rz: -0.28 + c, y: Math.abs(sin(t * 6.5)) * 0.05, open: 0.6, hz: sin(t * 4) * 0.08 }; },
  hug: (t) => ({ lx: -1.4, rx: -1.4, lz: -0.05, rz: -0.05, lean: 0.16, eye: 0.06, hx: 0.18, hz: sin(t * 2.4) * 0.09, roll: sin(t * 2.4) * 0.05, tail: sin(t * 9) * 0.4 }),
  openarms: (t) => ({ lz: 1.5, rz: 1.5, lx: -0.4, rx: -0.4, open: 0.8, hz: sin(t * 5) * 0.08 }),
  eat: (t) => ({ lx: -1.75, rx: -1.75, lz: -0.3, rz: -0.3, hx: 0.12 + sin(t * 9) * 0.06, open: 0.35 + sin(t * 18) * 0.35, sq: 1 + sin(t * 9) * 0.015, eye: 0.35 }),
  sit: (t) => ({ y: -0.3, Lx: -1.42, Rx: -1.42, Lz: 0.22, Rz: 0.22, lx: -0.35, rx: -0.35, sq: 1 + sin(t * 1.8) * 0.012, hz: sin(t * 0.8) * 0.04, tail: sin(t * 2) * 0.2 }),
  read: (t) => ({ ...POSES.sit(t), lx: -1.05, rx: -1.05, lz: -0.22, rz: -0.22, hx: 0.32, hy: sin(t * 0.9) * 0.14 }),
  sleep: (t) => ({ ...POSES.sit(t), eye: 0.03, hx: 0.42, hz: 0.16, sq: 1 + sin(t * 1.3) * 0.035, lean: 0.1 }),
  sad: (t) => ({ hx: 0.42, brow: 0.55, lx: 0.12, rx: 0.12, lean: 0.12, eye: 0.7, hy: sin(t * 1.1) * 0.1 }),
  think: (t) => ({ rx: -1.9, rz: -0.35, hz: 0.16, hx: -0.08, brow: 0.15, lx: -0.6, lz: -0.3 }),
  dance: (t) => ({ roll: sin(t * 7) * 0.13, by: sin(t * 3.5) * 0.35, lz: 1.3 + sin(t * 7) * 0.8, rz: 1.3 - sin(t * 7) * 0.8, y: Math.abs(sin(t * 7)) * 0.09, Lx: Math.max(0, sin(t * 7)) * -0.6, Rx: Math.max(0, -sin(t * 7)) * -0.6, hz: -sin(t * 7) * 0.14, open: 0.7, tail: sin(t * 14) * 0.6 }),
  throw: (t) => { const k = clamp(t / 0.34); return { rx: k < 0.45 ? 0.9 : -2.3, rz: 0.2, lean: k < 0.45 ? -0.14 : 0.2, by: k < 0.45 ? -0.3 : 0.25, open: 0.4 }; },
  work: (t) => ({ rx: -1.5 + sin(t * 12) * 0.75, rz: -0.1, lean: 0.2, hx: 0.12, lx: -0.6 }),
  pet: (t) => ({ rx: -2.1 + sin(t * 7) * 0.12, rz: sin(t * 7) * 0.3, open: 0.4, hx: -0.18 }),
  ride: (t) => ({ y: 0, Lx: -1.2, Rx: -1.2, Lz: 0.35, Rz: 0.35, lx: -0.85, rx: -0.85, lz: 0.1, rz: 0.1, open: 0.4 }),
  swing: (t) => ({ Lx: -1.35, Rx: -1.35, lx: -2.6, rx: -2.6, lz: 0.28, rz: 0.28, open: 0.7, y: -0.05 }),
  star: () => ({ lx: -2.7, rx: -2.7, lz: 0.05, rz: 0.05, open: 1, hx: -0.35, y: 0.03 }),
  water: (t) => ({ rx: -1.25, rz: -0.1, lx: -1.25, lz: -0.1, lean: 0.16, hx: 0.2, by: sin(t * 3) * 0.12 }),
  fish: (t) => ({ rx: -1.15 + sin(t * 1.4) * 0.03, lx: -1.0, lz: -0.38, rz: -0.12, by: 0.12, hx: 0.12 }),
  pull: (t) => ({ rx: -1.75 + sin(t * 26) * 0.05, lx: -1.55, lz: -0.4, rz: -0.12, lean: -0.24, by: 0.12, Lx: -0.3, Rx: 0.25, brow: 0.35, open: 0.5 }),
  lie: (t) => ({ lx: 0.1, rx: 0.1, lz: 0.35, rz: 0.35, Lz: 0.06, Rz: 0.06, eye: 0.03, sq: 1 + sin(t * 1.4) * 0.03 }),
  soak: (t) => ({ y: -0.3, Lx: -1.42, Rx: -1.42, lz: 0.9, rz: 0.9, lx: -0.5, rx: -0.5, hx: -0.12, hz: sin(t * 0.7) * 0.06, eye: 0.06 }),
  slide: (t) => ({ y: -0.3, Lx: -1.5, Rx: -1.5, lz: 2.3 + sin(t * 9) * 0.15, rz: 2.3 - sin(t * 9) * 0.15, open: 1, lean: -0.15 }),
  play: (t) => ({ lz: 1.5 + sin(t * 3) * 0.25, rz: 1.5 - sin(t * 3) * 0.25, lx: -0.5, rx: -0.5, by: sin(t * 1.2) * 0.4, hx: -0.28, open: 0.8, y: Math.abs(sin(t * 4)) * 0.04 }),
  piano: (t) => ({ ...POSES.sit(t), lx: -1.3 + HANDS.l * 0.28, rx: -1.3 + HANDS.r * 0.28, lz: -0.06, rz: -0.06, hx: 0.2, hy: HANDS.hy, hz: sin(t * 1.6) * 0.04 }),
  dangle: (t) => ({ ...POSES.sit(t), Lx: -1.2 + sin(t * 2.2) * 0.22, Rx: -1.2 - sin(t * 2.2) * 0.22, lx: 0.25, rx: 0.25, lz: 0.4, rz: 0.4, hx: -0.12, lean: -0.08 }),
  sitfish: (t) => ({ ...POSES.fish(t), y: -0.3, Lx: -1.2 + sin(t * 1.6) * 0.14, Rx: -1.2 - sin(t * 1.6) * 0.14, Lz: 0.16, Rz: 0.16 }),
  sitcast: (t) => ({ ...POSES.sitfish(t), rx: -2.5, lx: -0.8, lean: -0.1, open: 0.4 }),
  sitpull: (t) => ({ ...POSES.pull(t), y: -0.3, Lx: -1.35, Rx: -1.35, Lz: 0.3, Rz: 0.3 }),
  relax: (t) => ({ y: -0.3, Lx: -1.4, Rx: -1.4, Lz: 0.12, Rz: 0.12, lz: 1.25, rz: 1.25, eye: 0.03, hx: -0.16, hz: sin(t * 1.1) * 0.06, sq: 1 + sin(t * 1.5) * 0.015 }),
  bow: (t) => ({ lean: 0.75, hx: 0.25, lx: 0.3, rx: 0.3, lz: 0.05, rz: 0.05, eye: 0.03 }),
  spin: (t) => ({ lz: 1.7, rz: 1.7, y: 0.03, Lx: 0.1, Rx: -0.25, open: 0.6, hx: -0.12 }),
  kiss: (t) => ({ rx: -1.9 + clamp(sin(t * 3)) * 0.7, rz: -0.35, lz: 0.2, hz: 0.1, eye: 0.03, hx: -0.05 }),
  stretch: (t) => ({ lz: 2.9, rz: 2.9, sq: 1.07 + sin(t * 2) * 0.02, hx: -0.3, eye: 0.03, open: 0.7, roll: sin(t * 1.6) * 0.1, y: 0.04 }),
  five: () => ({ rx: -2.3, rz: 0.12, lean: 0.08, open: 0.8, hx: -0.15 }),
  happy: (t) => ({ eye: 0.03, hz: sin(t * 5) * 0.12, hx: 0.1, tail: sin(t * 14) * 0.6, sq: 1 + sin(t * 8) * 0.015 }),
  lean: (t) => ({ lean: 0.22, hx: 0.05, eye: 0.03, hz: sin(t * 3) * 0.07, lx: 0.2, rx: 0.2, tail: sin(t * 10) * 0.4 }),
  hold: (t) => ({ lx: -1.45, rx: -1.45, lz: 0.12, rz: 0.12, lean: -0.1, open: 0.8, y: Math.abs(sin(t * 7)) * 0.07, Lx: sin(t * 7) * 0.4, Rx: -sin(t * 7) * 0.4 }),
  hang: (t) => ({ lz: 2.62, rz: 2.62, hx: -0.16, open: 0.5, lean: 0.12, Lx: 0.35 + sin(t * 2.3) * 0.3, Rx: 0.35 - sin(t * 2.3) * 0.3, tail: sin(t * 3) * 0.3 }),
  sticks: (t) => ({ lx: -2.25 + sin(t * 5.4) * 0.06, rx: -2.25 - sin(t * 5.4) * 0.06, lz: 0.12, rz: 0.12, lean: 0.02, hx: 0.06 }),
  hitL: () => ({ lx: -0.95, rx: -2.4, lz: -0.05, rz: 0.12, lean: 0.16, hx: 0.12, open: 0.5 }),
  hitR: () => ({ lx: -2.4, rx: -0.95, lz: 0.12, rz: -0.05, lean: 0.16, hx: 0.12, open: 0.5 }),
  liftup: (t) => ({ lz: 2.85, rz: 2.85, hx: -0.4, sq: 1 + sin(t * 3.2) * 0.04, open: 0.6 }),
  look: (t) => ({ lean: 0.2, lx: -1.5, rx: -1.5, lz: -0.2, rz: -0.2, eye: 0.6 }),
};

/* 划船：k 從 -1（往前伸）到 1（拉到底），由 title.js 帶著走 */
export const ROW = { k: 0, d: 0 };
POSES.row = () => ({ ...POSES.sit(0), lx: -1.3 - ROW.k * 0.42, rx: -1.3 - ROW.k * 0.42, lz: 0.02 - ROW.k * 0.12, rz: 0.02 - ROW.k * 0.12, lean: 0.12 - ROW.k * 0.3, hx: -0.06 + ROW.k * 0.12, open: ROW.d > 0.5 ? 0.45 : 0, brow: ROW.d * 0.12 });
POSES.bow1 = (t) => ({ ...POSES.sit(t), rx: -1.9, rz: 0.05, lx: 0.2, lz: 0.4, hx: -0.12, open: 0.7, lean: 0.12 });
POSES.perch = (t) => ({ y: -0.3, Lx: -0.78 + sin(t * 1.9) * 0.2, Rx: -0.78 - sin(t * 1.9) * 0.2, Lz: 0.06, Rz: 0.06, lx: 0.22, rx: 0.22, lz: 0.34, rz: 0.34, hy: sin(t * 0.42) * 0.6, hx: -0.06, hz: sin(t * 0.7) * 0.05, sq: 1 + sin(t * 1.7) * 0.01 });
POSES.seer = (t) => ({ ...POSES.sit(t), lx: -1.15 + sin(t * 1.4) * 0.12, rx: -1.15 - sin(t * 1.4) * 0.12, lz: 0.2 + sin(t * 1.1) * 0.12, rz: 0.2 + sin(t * 1.1) * 0.12, hx: 0.1, hz: sin(t * 0.8) * 0.06 });
POSES.sip = (t) => { const u = clamp(sin(t * 1.3) * 2); return { ...POSES.sit(t), lx: -1.0 - u * 0.75, rx: -1.0 - u * 0.75, lz: -0.3, rz: -0.3, hx: 0.12 - u * 0.2, eye: u > 0.5 ? 0.03 : 1 }; };

export class Actor {
  constructor() {
    this.group = new THREE.Group(); this.root = J(this.group, 0, 0, 0); this.p = { ...KEYS }; this.pose = 'idle'; this.t0 = 0; this.t = Math.random() * 9; this.phase = 0; this.speed = 0; this.blink = 2; this.gaze = { x: 0, y: 0 }; this.lookT = { x: 0, y: 0 }; this.air = 0; this.swim = 0; this.stride = 1; this.ride = 0; this.big = 1; this.furs = []; this.C = clothState();
  }
  play(name, dur = 0, then = 'idle') { if (this.pose !== name) this.t0 = this.t; this.pose = name; this.until = dur ? this.t + dur : Infinity; this.then = then; }
  lookAt(v) { if (!v) { this.lookT.x = this.lookT.y = 0; return; } const d = v.clone().sub(this.group.position); const yaw = Math.atan2(d.x, d.z) - this.group.rotation.y; const y = Math.atan2(sin(yaw), cos(yaw)); if (Math.abs(y) > 1.9) { this.lookT.x = this.lookT.y = 0; return; } this.lookT.y = clamp(y, -0.95, 0.95); this.lookT.x = clamp(-(d.y - 0.2) / Math.max(1, Math.hypot(d.x, d.z)) * 0.6, -0.5, 0.4); }
  update(dt) {
    this.t += dt; if (this.t > this.until) { this.pose = this.then; this.t0 = this.t; this.until = Infinity; }
    const tgt = { ...KEYS, ...(POSES[this.pose] || POSES.idle)(this.pose === 'throw' ? this.t - this.t0 : this.t) }, sp = this.speed; if (this.spring) { if (tgt.y < -0.25) tgt.y += 0.05; if (this.pose === 'idle') Object.assign(tgt, { hz: 0.05 + sin(this.t * 0.6) * 0.045, hy: sin(this.t * 0.37) * 0.12, by: sin(this.t * 0.45) * 0.04, lz: 0.1 + sin(this.t * 1.6) * 0.025, rz: 0.1 + sin(this.t * 1.6 + 0.5) * 0.025, lx: 0.04, rx: -0.03, Lx: 0.02, Rx: -0.02 }); }
    if (sp > 0.25 && this.pose === 'idle' || this.ride && sp > 0.25) {
      const run = clamp((sp - 2.6) / 3); this.phase += dt * (5.2 + sp * 1.55) / this.stride; const s = sin(this.phase), a = 0.45 + run * 0.5, w = clamp(sp / 1.5);
      Object.assign(tgt, { Lx: s * a * w, Rx: -s * a * w, y: (Math.abs(cos(this.phase)) * (0.05 + run * 0.09)) * w * this.big, lean: (0.05 + run * 0.17) * w, roll: s * 0.045 * w, by: s * 0.09 * w, hz: -s * 0.04, hx: -run * 0.1, sq: 1 + cos(this.phase * 2) * 0.025, tail: s * 0.35 });
      if (!this.ride) Object.assign(tgt, { lx: -s * a * 0.95 * w - run * 0.3, rx: s * a * 0.95 * w - run * 0.3, lz: 0.18 + run * 0.2 + (this.spring ? Math.max(0, s) * 0.1 : 0), rz: 0.18 + run * 0.2 + (this.spring ? Math.max(0, -s) * 0.1 : 0) }); if (this.spring) { Object.assign(tgt, { by: s * 0.13 * w, hy: -s * 0.09 * w, hz: s * 0.03 * w, roll: s * 0.04 * w, Lx: tgt.Lx * 0.82, Rx: tgt.Rx * 0.82, y: tgt.y * 0.75 }); if (!this.ride) { tgt.lx *= 0.78; tgt.rx *= 0.78; } }
    }
    if (this.air && this.spring) { const f = clamp(-(this.vy || 0) / 6); Object.assign(tgt, { lz: 0.42 + f * 0.75, rz: 0.42 + f * 0.75, lx: -0.35 + f * 0.25, rx: 0.3 - f * 0.45, Lx: -0.75 + f * 0.5, Rx: 0.4 - f * 0.3, sq: 1.03, hx: -0.12 + f * 0.24, lean: 0.06, open: 0.5, y: 0 }); }
    else if (this.air) Object.assign(tgt, { lz: 1.5, rz: 1.5, lx: -0.2, rx: -0.2, Lx: -0.5, Rx: 0.35, sq: 1.05, open: 0.6, y: 0 });
    if (this.swim) { const q = this.t * (sp > 0.3 ? 7 : 3); Object.assign(tgt, { lean: sp > 0.3 ? 0.75 : 0.1, lx: -1.5 + sin(q) * 0.9, rx: -1.5 - sin(q) * 0.9, Lx: sin(q * 1.6) * 0.5, Rx: -sin(q * 1.6) * 0.5, hx: sp > 0.3 ? -0.55 : 0, y: sin(this.t * 2.4) * 0.03 }); }
    if (this.dive) { const go = sp > 0.5, q = this.t * (go ? 3.6 : 1.7), c = 0.5 - 0.5 * cos(q), k = sin(this.t * (go ? 8 : 2.6)); Object.assign(tgt, go ? { lean: 0, lx: -2.85 + c * 1.9, rx: -2.85 + c * 1.9, lz: 0.12 + sin(c * Math.PI) * 0.95, rz: 0.12 + sin(c * Math.PI) * 0.95, Lx: k * 0.42, Rx: -k * 0.42, hx: -0.62, y: 0, roll: 0 } : { lean: 0.05, lx: -0.55 + sin(q) * 0.2, rx: -0.55 - sin(q) * 0.2, lz: 0.95 + cos(q) * 0.22, rz: 0.95 + cos(q) * 0.22, Lx: k * 0.24 - 0.12, Rx: -k * 0.24 - 0.12, hx: 0, y: 0, roll: 0 }); }
    this.blink -= dt; if (this.blink < 0) this.blink = 2 + Math.random() * 3.5; if (this.blink < 0.12) tgt.eye = Math.min(tgt.eye, 0.05);
    this.gaze.x = damp(this.gaze.x, this.lookT.x, 6, dt); this.gaze.y = damp(this.gaze.y, this.lookT.y, 6, dt);
    const p = this.p, moving = sp > 0.25; if (this.spring) { const q = this.spring; if (this.air !== this.air0) { if (this.air0) q.sq = (q.sq || 0) - 3.4; else q.sq = (q.sq || 0) + 2.2; this.air0 = this.air; } const n = Math.ceil(dt / 0.012), h = dt / n; for (const k in tgt) { const leg = moving && (k[0] === 'L' || k[0] === 'R' || k === 'y'), K = k === 'eye' ? 1500 : leg ? 900 : k === 'sq' ? 260 : k[0] === 'h' ? 120 : 190, C = k === 'eye' ? 76 : leg ? 56 : k === 'sq' ? 13 : k[0] === 'h' ? 15 : 20; let u = q[k] || 0; for (let i = 0; i < n; i++) { u += ((tgt[k] - p[k]) * K - u * C) * h; p[k] += u * h; } q[k] = u; } p.sq = clamp(p.sq, 0.72, 1.3); p.eye = Math.max(0, p.eye); p.open = Math.max(0, p.open); } else for (const k in tgt) p[k] = damp(p[k], tgt[k], k === 'eye' ? 38 : moving && this.pose === 'idle' ? 22 : 13, dt);
    this.apply(p); clothStep(this.C, this, dt);
  }
  apply(p) {
    const j = this.j; this.root.position.y = p.y * this.big; this.root.rotation.set(0, 0, p.roll); j.body.rotation.set(p.lean + p.bx, p.by, p.bz); const q = p.sq; j.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    j.head.rotation.set(p.hx + this.gaze.x, p.hy + this.gaze.y, p.hz); j.aL.rotation.set(p.lx, 0, p.lz); j.aR.rotation.set(p.rx, 0, -p.rz); j.lL.rotation.set(p.Lx, 0, p.Lz); j.lR.rotation.set(p.Rx, 0, -p.Rz);
    if (j.tail) j.tail.rotation.y = p.tail; const f = this.f; for (const [i, e] of f.eyes.entries()) { const shut = p.eye < (this.spring ? 0.55 : 0.22); e.visible = !shut; f.closed[i].visible = shut; e.scale.y = this.spring ? 0.85 + 0.15 * Math.min(1, p.eye) : Math.max(0.2, p.eye); e.userData.brow.rotation.z = (i ? 1 : -1) * p.brow * -1; }
    const say = p.open > 0.18; f.open.visible = say; f.smile.visible = !say; if (say) f.open.scale.setY(f.m * (0.35 + 0.6 * Math.min(1, p.open))); if (this.bob) { this.bob.rotation.x = -this.root.position.y * 0.9 + p.lean * -1.2 + sin(this.t * 2.1) * 0.12; this.bob.rotation.z = sin(this.t * 1.7) * 0.16 - p.roll * 3; }
    if (this.wings) for (const w of this.wings) w.rotation.y = w.userData.s * (0.35 + sin(this.t * (this.air ? 22 : 4 + this.speed * 2)) * (this.air ? 0.5 : 0.16)); if (this.ball) { this.ball.rotation.z = sin(this.t * 1.3) * 0.12 - p.roll; this.ball.rotation.x = -0.1 - this.speed * 0.09 + sin(this.t * 0.9) * 0.06; }
    if (this.cloth) { this.cloth.rotation.x = 0.12 + Math.min(1.15, this.speed * 0.2) + sin(this.t * 6) * 0.07 * (1 + this.speed * 0.3); this.cloth.rotation.z = sin(this.t * 3.1) * 0.1; }
  }
}

/* ---------- 毛茸茸的夥伴 ---------- */
/* 各區島民的耳朵、口鼻、臉上的淺色區、尾巴 [形狀, 往後多長, 往上多高, 尾端顏色從哪開始] */
const NONE = S.ball(0.1, 0.3, 0, 0.05), WILD = {
  squirrel: { ears: S.cap(0.3, 0.6, 0, 0.37, 0.92, -0.02, 0.11, 0.02), mz: [0.16, 0.1, 0.09, 0.15], mask: S.mirror(S.egg(0.26, 0.16, 0.36, 0.17, 0.12, 0.14)), tail: [S.join(0.14, S.cap(0, 0, 0, 0, 0.08, -0.3, 0.09, 0.15), S.cap(0, 0.08, -0.3, 0, 0.66, -0.46, 0.17, 0.23), S.cap(0, 0.66, -0.46, 0, 0.92, -0.2, 0.21, 0.11)), 0.85, 1.12], whisk: 1 },
  seal: { ears: NONE, mz: [0.24, 0.14, 0.13, 0.15], tail: [S.join(0.06, S.cap(0, 0, 0, 0, -0.18, -0.36, 0.16, 0.1), S.mirror(S.egg(0.14, -0.22, -0.5, 0.13, 0.04, 0.16))), 0.75, 0.3], whisk: 1, sleek: 1 },
  owl: { ears: S.cap(0.3, 0.66, 0.06, 0.47, 0.98, 0.02, 0.12, 0.02), mz: [0.06, 0.05, 0.03, 0.17], mask: S.mirror(S.egg(0.22, 0.29, 0.36, 0.23, 0.24, 0.16)), tail: [S.egg(0, -0.06, -0.16, 0.16, 0.05, 0.22), 0.5, 0.2], beak: [0.055, 0.15, '#e0a03a'] },
  deer: { ears: S.cap(0.44, 0.52, -0.05, 0.82, 0.66, -0.1, 0.12, 0.03), mz: [0.16, 0.12, 0.14, 0.14], tail: [S.ball(0, 0.04, -0.06, 0.12), 0.3, 0.3], spots: 1 },
  sheep: { ears: S.cap(0.46, 0.4, 0.02, 0.8, 0.26, 0.04, 0.1, 0.06), mz: [0.17, 0.12, 0.1, 0.15], mask: S.egg(0, 0.24, 0.34, 0.34, 0.27, 0.22), tail: [S.ball(0, 0.02, -0.08, 0.16), 0.4, 0.3], wool: 1 },
  turtle: { ears: NONE, mz: [0.19, 0.1, 0.07, 0.14], tail: [S.cap(0, 0, 0, 0, -0.1, -0.26, 0.09, 0.03), 0.45, 0.2], sleek: 1 },
  fox: { ears: S.cut(0.04, S.cap(0.3, 0.56, 0, 0.43, 1.02, -0.02, 0.2, 0.03), S.cap(0.32, 0.62, 0.14, 0.42, 0.94, 0.08, 0.1, 0.02)), mz: [0.13, 0.09, 0.17, 0.14], mask: S.mirror(S.egg(0.28, 0.13, 0.32, 0.2, 0.14, 0.2)), tail: [S.join(0.12, S.cap(0, 0, 0, 0, -0.06, -0.38, 0.08, 0.17), S.cap(0, -0.06, -0.38, 0, 0.14, -0.86, 0.18, 0.04)), 1.05, 0.45, -0.64], whisk: 1 },
  penguin: { ears: NONE, mz: [0.06, 0.05, 0.03, 0.17], mask: S.mirror(S.egg(0.2, 0.26, 0.36, 0.23, 0.26, 0.2)), tail: [S.egg(0, -0.1, -0.14, 0.12, 0.05, 0.16), 0.45, 0.2], beak: [0.06, 0.2, '#ef9a3a'], sleek: 1 },
  axolotl: { ears: NONE, mz: [0.24, 0.09, 0.06, 0.13], tail: [S.join(0.1, S.cap(0, 0, 0, 0, 0, -0.4, 0.12, 0.09), S.egg(0, 0.02, -0.5, 0.035, 0.17, 0.32)), 0.95, 0.35], sleek: 1 },
  bee: { ears: NONE, mz: [0.15, 0.085, 0.06, 0.15], tail: [S.cap(0, 0.04, 0, 0, 0, -0.14, 0.07, 0.012), 0.35, 0.2], stripe: '#4a352c' },
  capy: { ears: S.egg(0.4, 0.66, -0.06, 0.09, 0.1, 0.06), mz: [0.27, 0.17, 0.19, 0.16], tail: [S.ball(0, 0, -0.02, 0.06), 0.25, 0.2], low: '#6b4a35' },
  panda: { ears: S.egg(0.42, 0.7, -0.02, 0.16, 0.16, 0.09), mz: [0.19, 0.12, 0.11, 0.16], tail: [S.ball(0, 0.02, -0.06, 0.12), 0.3, 0.25], limb: '#3a3638', spot: S.mirror(S.egg(0.25, 0.29, 0.4, 0.135, 0.15, 0.14)) },
  frog: { ears: S.egg(0.27, 0.66, 0.14, 0.18, 0.17, 0.17), mz: [0.32, 0.1, 0.08, 0.15], tail: [S.ball(0, 0, 0, 0.06), 0.25, 0.2], sleek: 1, face: { x: 0.27, y: 0.68, r: 0.07, my: 0.13, m: 0.075, by: 0.2 } },
  pelican: { ears: NONE, mz: [0.12, 0.08, 0.06, 0.17], tail: [S.egg(0, -0.02, -0.18, 0.15, 0.06, 0.2), 0.5, 0.2], sleek: 1, bird: 1 },
  hamster: { ears: S.join(0.05, S.egg(0.36, 0.72, -0.03, 0.12, 0.12, 0.07), S.egg(0.4, 0.14, 0.2, 0.23, 0.19, 0.22)), mz: [0.15, 0.1, 0.1, 0.17], mask: S.join(0.04, S.mirror(S.egg(0.36, 0.12, 0.3, 0.24, 0.17, 0.18)), S.egg(0, 0.17, 0.44, 0.2, 0.15, 0.14)), tail: [S.ball(0, 0, -0.03, 0.06), 0.25, 0.2], whisk: 1 },
  walrus: { ears: NONE, mz: [0.27, 0.15, 0.15, 0.15], mask: S.mirror(S.egg(0.13, 0.13, 0.5, 0.17, 0.14, 0.13)), tail: [S.join(0.06, S.cap(0, 0, 0, 0, -0.18, -0.36, 0.17, 0.1), S.mirror(S.egg(0.14, -0.22, -0.5, 0.13, 0.04, 0.16))), 0.75, 0.3], sleek: 1 },
  camel: { ears: S.cap(0.34, 0.68, -0.04, 0.5, 0.86, -0.06, 0.08, 0.03), mz: [0.2, 0.15, 0.24, 0.14], mask: S.egg(0, 0.12, 0.56, 0.22, 0.16, 0.18), tail: [S.join(0.06, S.cap(0, 0.02, 0, 0, -0.16, -0.24, 0.05, 0.035), S.ball(0, -0.22, -0.27, 0.075)), 0.45, 0.2, -0.22] },
  snail: { ears: S.join(0.03, S.cap(0.15, 0.7, 0.08, 0.27, 1.0, 0.12, 0.05, 0.035), S.ball(0.28, 1.02, 0.13, 0.075)), mz: [0.18, 0.09, 0.06, 0.15], tail: [S.cap(0, -0.04, 0, 0, -0.16, -0.5, 0.17, 0.05), 0.85, 0.3], sleek: 1 },
  raccoon: { ears: S.egg(0.38, 0.72, -0.02, 0.15, 0.17, 0.08), mz: [0.15, 0.09, 0.14, 0.14], limb: '#4a4a52', spot: S.mirror(S.egg(0.28, 0.27, 0.36, 0.2, 0.115, 0.2)), mask: S.join(0.03, S.egg(0, 0.2, 0.4, 0.13, 0.2, 0.2), S.mirror(S.egg(0.32, 0.44, 0.32, 0.16, 0.05, 0.16))), tail: [S.join(0.1, S.cap(0, 0, 0, 0, 0.02, -0.36, 0.11, 0.17), S.cap(0, 0.02, -0.36, 0, 0.3, -0.62, 0.17, 0.09)), 0.85, 0.5], ring: '#4a4a52', whisk: 1 },
  monkey: { ears: S.egg(0.56, 0.36, 0, 0.17, 0.19, 0.08), mz: [0.21, 0.14, 0.12, 0.13], mask: S.join(0.05, S.mirror(S.egg(0.16, 0.3, 0.36, 0.17, 0.17, 0.2)), S.egg(0, 0.13, 0.44, 0.24, 0.15, 0.16)), tail: [S.join(0.06, S.cap(0, 0, 0, 0, -0.1, -0.4, 0.055, 0.05), S.cap(0, -0.1, -0.4, 0, 0.3, -0.66, 0.05, 0.05), S.cap(0, 0.3, -0.66, 0, 0.5, -0.46, 0.05, 0.055)), 0.85, 0.65] },
  redpanda: { ears: S.join(0.05, S.cap(0.36, 0.62, -0.02, 0.44, 0.84, -0.03, 0.15, 0.08)), mz: [0.15, 0.1, 0.09, 0.14], limb: '#4a2f2a', mask: S.join(0.03, S.mirror(S.egg(0.4, 0.2, 0.28, 0.13, 0.12, 0.2)), S.mirror(S.egg(0.24, 0.47, 0.36, 0.09, 0.05, 0.14)), S.egg(0, 0.17, 0.46, 0.16, 0.11, 0.14)), tail: [S.join(0.1, S.cap(0, 0, 0, 0, -0.04, -0.4, 0.11, 0.17), S.cap(0, -0.04, -0.4, 0, 0.2, -0.74, 0.17, 0.09)), 0.95, 0.42], ring: '#f0c08a', whisk: 1 },
  moth: { ears: NONE, mz: [0.12, 0.075, 0.05, 0.16], tail: [S.cap(0, 0.02, 0, 0, -0.1, -0.24, 0.14, 0.07), 0.45, 0.2], wool: 1 },
  hedgehog: { ears: S.egg(0.42, 0.56, 0.02, 0.1, 0.1, 0.06), mz: [0.13, 0.09, 0.16, 0.14], mask: S.egg(0, 0.24, 0.34, 0.36, 0.28, 0.24), tail: [S.ball(0, 0, -0.03, 0.08), 0.25, 0.2], quill: 1 },
};
export function makeCritter({ kind = 'bear', base = '#f4e2c3', cream = '#fffaf0', inner = '#f0a48e', scarf = '#4a6bd8', scale = 1, shells = 16, slim = 1, patch = null } = {}) {
  const A = new Actor(), B = col(base), Cc = col(cream), I = col(inner), dark = B.clone().multiplyScalar(0.8), j = A.j = {}; A.kind = kind;
  const mix = (a, b, k) => a.clone().lerp(b, clamp(k)), W = 0.5 * slim, BR = kind === 'bear', X = WILD[kind]; if (BR) A.kindR = 1;
  j.body = J(A.root, 0, 0.38, 0);
  const body = BR ? S.join(0.16, S.egg(0, 0.24, 0, 0.5, 0.44, 0.44), S.egg(0, 0.17, 0.09, 0.48, 0.34, 0.42), S.egg(0, 0.52, 0, 0.36, 0.24, 0.3)) : S.join(0.16, S.egg(0, 0.28, 0, W, 0.46, 0.44 * slim), S.egg(0, 0.17, 0.1, W * 0.94, 0.34, 0.42 * slim), S.egg(0, 0.56, 0, W * 0.72, 0.26, 0.32));
  const fopt = { len: kind === 'bear' ? 0.062 : X?.wool ? 0.13 : X?.sleek ? 0.018 : 0.042, dens: kind === 'bear' ? 48 : X?.wool ? 17 : 58, n: shells }, dot = (p) => X?.spots && p[2] < 0.12 && Math.sin(p[0] * 17 + 1) * Math.sin(p[1] * 17) * Math.sin(p[2] * 17 + 2) > 0.32;
  j.body.add(furry(sdfMesh(body, [-0.75, -0.4, -0.7], [0.75, 1, 0.75], 0.062, (p, n) => X?.stripe && Math.sin(p[1] * 15 + 0.4) > 0.3 ? col(X.stripe) : X?.limb && p[1] > 0.48 ? col(X.limb) : dot(p) ? Cc : X?.wool ? B : mix(B, Cc, (n[2] - 0.45) * 3.4 * clamp(1.5 - Math.abs(p[1] - 0.24) * 2.6) - Math.max(0, Math.abs(p[0]) - 0.25) * 4)), fopt));
  j.head = J(j.body, 0, BR ? 0.6 : 0.67, 0.02);
  const ears = { bear: S.cut(0.06, S.egg(0.43, 0.74, -0.02, 0.185, 0.18, 0.12), S.egg(0.435, 0.745, 0.12, 0.115, 0.11, 0.08)), rabbit: S.cut(0.05, S.join(0.1, S.cap(0.17, 0.62, -0.04, 0.24, 1.22, -0.1, 0.095, 0.1)), S.cap(0.18, 0.72, 0.07, 0.245, 1.2, 0.01, 0.045, 0.055)), cat: S.cut(0.04, S.cap(0.3, 0.58, 0, 0.4, 0.88, -0.02, 0.17, 0.035), S.cap(0.31, 0.62, 0.13, 0.39, 0.82, 0.07, 0.09, 0.02)), otter: S.egg(0.4, 0.56, -0.04, 0.1, 0.1, 0.07) }[kind] || X.ears;
  const mz = { bear: [0.2, 0.135, 0.13, 0.17], rabbit: [0.14, 0.095, 0.07, 0.15], cat: [0.15, 0.095, 0.075, 0.15], otter: [0.21, 0.12, 0.1, 0.155] }[kind] || X.mz, mZ = BR ? 0.44 : 0.41;
  const skull = BR ? S.join(0.16, S.egg(0, 0.36, 0, 0.6, 0.48, 0.49), S.mirror(S.egg(0.33, 0.2, 0.1, 0.29, 0.23, 0.29))) : S.join(0.14, S.egg(0, 0.33, 0, 0.55, 0.455, 0.46), S.mirror(S.egg(0.29, 0.19, 0.13, 0.27, 0.21, 0.27))), muzzle = S.egg(0, mz[3], mZ, mz[0], mz[1], mz[2]);
  const headF = S.join(BR ? 0.07 : 0.06, skull, S.mirror(ears), muzzle);
  j.head.add(furry(sdfMesh(headF, [X ? -0.95 : -0.8, -0.3, -0.65], [X ? 0.95 : 0.8, kind === 'rabbit' ? 1.45 : 1.12, 0.72], 0.054, (p, n) => {
    const m = X?.mask ? Math.min(X.mask(p), X.beak ? 9 : muzzle(p)) : muzzle(p), c = mix(B, Cc, 1 - m * 14); if (X?.limb && p[1] > 0.5 && ears([Math.abs(p[0]), p[1], p[2]]) < 0.02) return col(X.limb); if (X?.spot && X.spot(p) < 0.012) return col(X.limb); if (X?.low && p[2] > 0.3) return mix(c, col(X.low), (0.2 - p[1]) * 5 + (p[2] - 0.5) * 2.5); if (p[1] > 0.6 && n[2] > 0.25 && ears([Math.abs(p[0]), p[1], p[2]]) < 0.03) return mix(c, I, (n[2] - 0.25) * 2.2);
        if (kind === 'cat' && p[1] > 0.5 && Math.abs(sin(p[0] * 24)) > 0.75 && n[2] > -0.6) return mix(c, dark, 0.8);
    if (patch && p[0] > 0.08 && p[1] > 0.22) return mix(c, col(patch), (p[0] - 0.08) * 8); return c;
  }), { ...fopt, len: fopt.len * 0.82 }));
  const furO = fopt.len * 0.5, ny = mz[3] + mz[1] * 0.5; A.f = face(j.head, headF, { x: BR ? 0.255 : 0.24, y: BR ? 0.305 : 0.3, r: BR ? 0.058 : 0.062, tall: 1.18, my: mz[3] - mz[1] * 0.3, m: BR ? 0.05 : 0.042, bx: BR ? 0.4 : 0.37, by: BR ? 0.17 : 0.175, bs: 0.095, off: furO, bo: 0.75, ...X?.face });
  if (X?.beak) { const [w, l, c] = X.beak, z = zAt(headF, 0, mz[3]); add(j.head, new THREE.ConeGeometry(w, l, 14).rotateX(Math.PI / 2 + 0.25).scale(1.25, 0.8, 1), std(c, 0.5), [0, mz[3] + 0.03, z + l * 0.36]); }
  const nose = add(j.head, sph, BR || kind === 'otter' ? NOSE : std('#ef8f98', 0.4), [0, ny, zAt(headF, 0, ny) + furO * 0.7], [-0.25, 0, 0], BR ? [0.062, 0.042, 0.034] : [0.036, 0.026, 0.022]); nose.castShadow = false; nose.visible = !X?.beak && !['axolotl', 'turtle', 'pelican', 'snail'].includes(kind); if (BR) add(j.head, sph, WHITE, [-0.018, ny + 0.02, zAt(headF, 0, ny) + furO * 0.7 + 0.027], null, [0.014, 0.008, 0.005]).castShadow = false;
  if (kind !== 'bear' && (!X || X.whisk)) for (const s of [1, -1]) for (const a of [-0.12, 0.08]) add(j.head, new THREE.CylinderGeometry(0.004, 0.002, 0.26, 4), LINE, [s * 0.3, mz[3] + 0.02 + a * 0.35, 0.47], [0, 0, Math.PI / 2 + s * a]).castShadow = false;
  const arm = sdfMesh(BR ? S.join(0.09, S.cap(0, -0.02, 0, 0.05, -0.26, 0.03, 0.14, 0.14), S.ball(0.055, -0.31, 0.04, 0.155)) : S.join(0.08, S.cap(0, -0.02, 0, 0.04, -0.32, 0.03, 0.13, 0.12), S.ball(0.045, -0.37, 0.04, 0.14)), [-0.24, -0.66, -0.24], [0.28, 0.2, 0.28], 0.05, (p) => X?.limb ? col(X.limb) : mix(B, dark, (-p[1] - 0.3) * 2)), armM = arm.clone(); { const P = armM.attributes.position, N = armM.attributes.normal; for (let i = 0; i < P.count; i++) { P.setX(i, -P.getX(i)); N.setX(i, -N.getX(i)); } const ix = armM.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } }
  const ao = { ...fopt, n: Math.round(shells * 0.7), len: fopt.len * 0.8 }; j.aL = J(j.body, W * 0.8, 0.52, 0.03); j.aL.add(furry(arm, ao)); j.aR = J(j.body, -W * 0.8, 0.52, 0.03); j.aR.add(furry(armM, ao));
  const leg = sdfMesh(S.join(0.1, S.cap(0, 0, 0, 0, -0.26, 0.02, 0.17, 0.16), S.egg(0, -0.31, 0.09, 0.16, 0.115, 0.22)), [-0.3, -0.52, -0.3], [0.3, 0.26, 0.42], 0.05, () => (X?.limb ? col(X.limb) : B));
  const pad = std(inner, 0.7); for (const [k, s] of [['lL', 1], ['lR', -1]]) { j[k] = J(A.root, 0.25 * s * slim, 0.42, 0.02); j[k].add(furry(leg, ao)); add(j[k], sph, pad, [0, -0.4, 0.12], null, [0.09, 0.03, 0.11]); }
  j.tail = J(j.body, 0, 0.08, -0.4 * slim); const tl = { bear: S.ball(0, 0.02, -0.06, 0.13), rabbit: S.ball(0, 0.02, -0.07, 0.15), cat: S.join(0.1, S.cap(0, 0, 0, 0, -0.06, -0.36, 0.07, 0.065), S.cap(0, -0.06, -0.36, 0, 0.32, -0.56, 0.065, 0.06)), otter: S.cap(0, 0, 0, 0, -0.26, -0.62, 0.14, 0.05) }[kind] || X.tail[0];
  j.tail.add(furry(sdfMesh(tl, [X ? -0.32 : -0.24, -0.42, X ? -X.tail[1] : -0.8], [X ? 0.32 : 0.24, X ? X.tail[2] : 0.5, 0.24], 0.05, (p) => (X?.ring && Math.sin(p[2] * 24 - p[1] * 6) > 0.25 ? col(X.ring) : X ? (X.tail[3] && p[2] < X.tail[3] ? Cc : B) : kind === 'rabbit' ? Cc : kind === 'cat' && p[1] > 0.18 ? dark : B)), { ...ao, len: kind === 'rabbit' ? 0.07 : ao.len }));
  // 圍巾
  const sm = new THREE.MeshPhysicalMaterial({ color: scarf, roughness: 0.9, sheen: 1, sheenColor: col(scarf).lerp(col('#fff'), 0.5), side: THREE.DoubleSide }), tor = softMat(sm, A.C) && new THREE.TorusGeometry(0.365 * (0.5 + slim * 0.5), 0.092, 12, 32); tor.scale(1, 0.94, 1); const sc1 = add(j.body, tor, sm, [0, BR ? 0.55 : 0.6, 0.05], [Math.PI / 2 - 0.13, 0, 0], [1.1, 1.12, 1.25]);
  A.cloth = J(j.body, 0.2, BR ? 0.55 : 0.6, -0.34); const cg = soft(new THREE.BoxGeometry(0.2, 0.55, 0.03, 6, 14, 1).translate(0, -0.27, 0), (x, y) => (-y / 0.55) ** 1.2); add(A.cloth, cg, sm); add(A.cloth, starGeo(0.055, 0.012, 0.008), std('#ffd65c', 0.5), [0, -0.42, -0.03]); A.cloth.scale.z = -1; A.scarf = [sc1, A.cloth]; A.scarfM = sm;
  if (kind === 'rabbit') { add(j.head, sph, std('#e2566d', 0.9), [0.16, 0.8, 0.02], [0.05, 0, -0.32], [0.3, 0.1, 0.28]); add(j.head, sph, std('#e2566d', 0.9), [0.19, 0.91, 0.02], null, 0.035); }
  if (kind === 'cat') { for (const s of [1, -1]) add(j.body, sph, std('#ffd35e', 0.6), [0.09 * s, 0.7, 0.44], [0, 0, s * 0.5], [0.1, 0.06, 0.04]); add(j.body, sph, std('#ff9f43', 0.6), [0, 0.7, 0.46], null, 0.035); }
  if (kind === 'otter') { add(j.head, new THREE.TorusGeometry(0.1, 0.022, 8, 20), std('#7a4b2f', 0.5), [0.14, 0.62, 0.36], [-0.55, 0.2, 0]); add(j.head, new THREE.TorusGeometry(0.1, 0.022, 8, 20), std('#7a4b2f', 0.5), [-0.14, 0.62, 0.36], [-0.55, -0.2, 0]); for (const s of [1, -1]) add(j.head, new THREE.CircleGeometry(0.095, 20), new THREE.MeshPhysicalMaterial({ color: '#9fe3ff', roughness: 0.1, clearcoat: 1 }), [0.14 * s, 0.62, 0.36], [-0.55, 0.2 * s, 0]); }
  if (X) wild(kind, j, B, Cc, I, headF, A);
  A.hand = J(j.aR, -0.05, -0.5, 0.12); A.hand2 = J(j.body, 0, 0.42, 0.62); A.stride = 1.15; A.group.scale.setScalar(scale); A.big = 1; return A;
}

/* 龜殼、鹿角、羽鰓、刺：不是毛的那些部分 */
function wild(kind, j, B, Cc, I, headF, A) {
  if (kind === 'turtle') { const g = new THREE.SphereGeometry(1, 40, 26, 0, TAU, 0, Math.PI * 0.56), P = g.attributes.position, c = [], cs = []; for (let i = 0; i < 19; i++) { const y = 1 - i / 19 * 1.05, a = i * 2.4, s = Math.sqrt(1 - y * y); cs.push(new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s)); } const v = new THREE.Vector3(), a = col('#7d5a38'), b = col('#c79a5c'), k = new THREE.Color(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const d = cs.map((q) => q.distanceTo(v)).sort((x, y) => x - y), e = clamp((d[1] - d[0]) * 7); k.copy(a).lerp(b, e); c.push(k.r, k.g, k.b); v.multiplyScalar(0.95 + e * 0.05); P.setXYZ(i, v.x, v.y, v.z); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const m = add(j.body, g, std('#fff', 0.55, { vertexColors: true }), [0, 0.28, -0.2], [-1.42, 0, 0], [0.58, 0.42, 0.58]); m.receiveShadow = true; add(j.body, new THREE.TorusGeometry(0.555, 0.055, 10, 40), std('#e0c08a', 0.7), [0, 0.28, -0.17], [0.15, 0, 0]); }
  if (kind === 'pelican') { const o = std('#f2a03c', 0.5), p = std('#f7bd62', 0.55), up = new THREE.SphereGeometry(1, 26, 16).scale(0.115, 0.05, 0.4), P = up.attributes.position; for (let i = 0; i < P.count; i++) { const z = P.getZ(i); P.setX(i, P.getX(i) * (1 - Math.max(0, z) * 0.9)); if (z > 0.3) P.setY(i, P.getY(i) - (z - 0.3) * 0.5); } up.computeVertexNormals(); add(j.head, up, o, [0, 0.2, 0.72], [0.16, 0, 0]); add(j.head, sph, p, [0, 0.12, 0.66], [0.2, 0, 0], [0.105, 0.105, 0.31]); for (const s of [1, -1]) add(j.head, sph, std('#fff8ea', 0.8), [s * 0.06, 0.8, -0.1], [-0.5, 0, s * 0.3], [0.05, 0.16, 0.05]); }
  if (kind === 'walrus') { const iv = std('#fffbee', 0.3); for (const s of [1, -1]) { const g = new THREE.ConeGeometry(0.042, 0.34, 12, 6).rotateX(Math.PI), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) + (0.17 - P.getY(i)) ** 2 * 0.5); g.computeVertexNormals(); add(j.head, g, iv, [s * 0.115, -0.06, 0.58], [0.1, 0, s * 0.07]); for (let i = 0; i < 6; i++) add(j.head, new THREE.CapsuleGeometry(0.009, 0.13, 3, 5), std('#6b5547', 0.8), [s * (0.13 + (i % 3) * 0.055), 0.1 + (i > 2 ? 0.05 : 0), 0.6 - (i % 3) * 0.035], [0.5, 0, s * (0.5 + (i % 3) * 0.3)]).castShadow = false; } }
  if (kind === 'camel') { const f = std('#a9713f', 1); for (let i = 0; i < 7; i++) add(j.head, sph, f, [Math.sin(i * 2.4) * 0.1, 0.8 + (i % 3) * 0.04, 0.02 + Math.cos(i * 2.4) * 0.1], [i, i, 0], [0.09, 0.11, 0.09]); j.body.add(furry(sdfMesh(S.egg(0, 0.36, -0.44, 0.3, 0.34, 0.24), [-0.4, -0.05, -0.75], [0.4, 0.85, -0.1], 0.055, (p) => B.clone().lerp(col('#a9713f'), clamp((p[1] - 0.42) * 3))), { len: 0.05, dens: 50, n: 8 })); add(j.body, new THREE.SphereGeometry(1, 24, 12, 0, TAU, 0, 1.25), std('#c9523f', 0.9), [0, 0.39, -0.45], [-0.32, 0, 0], [0.33, 0.37, 0.27]); for (const s of [-1, 1]) add(j.body, new THREE.TorusGeometry(0.295, 0.018, 8, 36), std(s > 0 ? '#ffd65c' : '#3f8f8a', 0.7), [0, 0.45 + s * 0.05, -0.45 + s * -0.02], [Math.PI / 2 - 0.32, 0, 0], [1.02 - s * 0.05, 0.82 - s * 0.04, 1]); }
  if (kind === 'snail') { const g = J(j.body, 0, 0.36, -0.42), a = col('#c9764f'), b = col('#f3c98f'); for (let i = 0; i < 34; i++) { const t = i / 33, an = -1.2 + t * 12.2, r = 0.4 * (1 - t) ** 1.15, q = 0.055 + 0.15 * (1 - t) ** 0.8; const m = add(g, sph, std('#' + a.clone().lerp(b, 0.5 + 0.5 * Math.sin(t * 20)).getHexString(), 0.4), [0, Math.sin(an) * r + 0.06, Math.cos(an) * r], null, [q * (1.15 + t * 0.9), q, q]); m.receiveShadow = true; } for (const s of [1, -1]) add(j.head, sph, std('#2b2430', 0.2), [s * 0.285, 1.03, 0.185], null, 0.032); }
  if (kind === 'moth') { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.2, 0.42, 0.62, 0.62, 0.86, 0.46); sh.bezierCurveTo(0.94, 0.2, 0.7, 0, 0.5, -0.08); sh.bezierCurveTo(0.66, -0.26, 0.56, -0.56, 0.4, -0.62); sh.bezierCurveTo(0.18, -0.6, 0.06, -0.3, 0, 0); const g = new THREE.ShapeGeometry(sh, 20), P = g.attributes.position, c = []; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), e = Math.hypot(x, y), k = Math.hypot(x - 0.56, y - 0.26), k2 = Math.hypot(x - 0.38, y + 0.34), q = k < 0.1 || k2 < 0.07 ? col('#ffd98a') : col('#cfe0f7').lerp(col('#8fa8dc'), clamp(e * 1.15)); c.push(q.r, q.g, q.b); P.setZ(i, -e * e * 0.12); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8, emissive: '#5a78c0', emissiveIntensity: 0.22 }), d = std('#d9c49a', 0.9); A.wings = []; for (const s of [1, -1]) { const w = J(j.body, 0.1 * s, 0.46, -0.4); w.userData.s = -s; w.scale.x = s; add(w, g, m); A.wings.push(w); const pts = [[0.12, 0.72, 0.1], [0.22, 0.98, 0.14], [0.42, 1.12, 0.16]].map((a) => new THREE.Vector3(a[0] * s, a[1], a[2])), cu = new THREE.CatmullRomCurve3(pts); add(j.head, new THREE.TubeGeometry(cu, 12, 0.014, 6), d); for (let i = 3; i < 13; i++) { const p = cu.getPointAt(i / 12); for (const u of [1, -1]) add(j.head, new THREE.CylinderGeometry(0.003, 0.009, 0.13, 4), d, [p.x + u * 0.03 * s, p.y + 0.04 * u, p.z], [0, 0, u * 1.2 + 0.5 * s]).castShadow = false; } } }
  if (kind === 'bee') { const wm = new THREE.MeshPhysicalMaterial({ color: '#f4f8ff', transparent: true, opacity: 0.62, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false, sheen: 1 }), wg = new THREE.SphereGeometry(1, 20, 14); for (const s of [1, -1]) { const w = J(j.body, 0.14 * s, 0.56, -0.36); add(w, wg, wm, [0.24 * s, 0.16, -0.04], [0, s * 0.35, s * 0.65], [0.3, 0.15, 0.018]).castShadow = false; add(w, wg, wm, [0.19 * s, -0.04, -0.04], [0, s * 0.35, -s * 0.25], [0.2, 0.1, 0.018]).castShadow = false; const m = std('#4a352c', 0.8); add(j.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.13, 0.74, 0.06], [0.18, 0.95, 0.1], [0.27, 1.02, 0.18]].map((a) => new THREE.Vector3(a[0] * s, a[1], a[2]))), 10, 0.018, 6), m); add(j.head, sph, m, [0.28 * s, 1.03, 0.19], null, 0.055); } }
  if (kind === 'capy') { add(j.head, sph, std('#f2a531', 0.55), [0, 0.89, 0.02], null, [0.135, 0.12, 0.135]); add(j.head, new THREE.CylinderGeometry(0.012, 0.016, 0.05, 6), std('#6b4a2c', 0.8), [0, 1.02, 0.02]); add(j.head, sph, std('#5f9a3e', 0.7), [0.06, 1.02, 0.02], [0, 0, 0.35], [0.06, 0.012, 0.03]); }
  if (kind === 'deer') for (const s of [1, -1]) { const m = std('#a87c52', 0.8), T = (p, q) => add(j.head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((a) => new THREE.Vector3(a[0] * s, a[1], a[2]))), 12, q, 7), m); T([[0.17, 0.72, 0], [0.24, 0.95, -0.05], [0.2, 1.16, -0.04]], 0.028); T([[0.235, 0.92, -0.05], [0.34, 1.02, -0.02], [0.37, 1.12, 0]], 0.02); }
  if (kind === 'axolotl') for (const s of [1, -1]) for (let i = 0; i < 3; i++) { const a = 0.75 - i * 0.62, m = std('#e2567d', 0.75), g = J(j.head, s * 0.5, 0.42 - i * 0.12, -0.08); g.rotation.z = s > 0 ? a : Math.PI - a; add(g, new THREE.CapsuleGeometry(0.036, 0.3, 4, 8).rotateZ(Math.PI / 2), m, [0.17, 0, 0]); for (let q = 0; q < 6; q++) for (const u of [1, -1]) add(g, new THREE.CapsuleGeometry(0.014, 0.09, 3, 6), m, [0.08 + q * 0.05, u * 0.05, 0], [0, 0, -u * 0.5]).castShadow = false; }
  if (kind === 'hedgehog') { const N = 230, q = new THREE.InstancedMesh(new THREE.ConeGeometry(0.026, 0.24, 5).translate(0, 0.1, 0), std('#fff', 0.8), N * 2), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), U1 = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), k = new THREE.Color(); const put = (o, n, c, r, keep) => { let i = 0; for (let t = 0; t < 900 && i < n; t++) { const y = 1 - (t + 0.5) / 900 * 2, a = t * 2.39996, s = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s); if (!keep(d) || t % 2) continue; const p = new THREE.Vector3(c[0] + d.x * r[0], c[1] + d.y * r[1], c[2] + d.z * r[2]); d.z -= 0.55; d.y += 0.12; o.setMatrixAt(i, M.compose(p, Q.setFromUnitVectors(U1, d.normalize()), one)); o.setColorAt(i, k.set(i % 4 ? '#6b4c39' : '#c9a883')); i++; } o.count = i; o.castShadow = true; }; put(q, N, [0, 0.3, 0], [0.48, 0.45, 0.42], (d) => d.z < 0.1 && d.y > -0.72); j.body.add(q); const h = q.clone(); h.instanceMatrix = q.instanceMatrix.clone(); h.instanceColor = null; put(h, N, [0, 0.34, 0], [0.53, 0.45, 0.44], (d) => d.z < 0.22 && d.y > -0.35 || d.y > 0.72); j.head.add(h); }
  void B; void Cc; void I; void headF;
}

/* ---------- 你：小守星人，身體固定，穿搭交給 outfit.js ---------- */
export const COATS = ['#f7b733', '#ef6f5e', '#4d8fe0', '#4bab7d', '#a07be0', '#f2f0e6'];
let headG, noseM;
export function makePlayer(look) {
  const A = new Actor(), j = A.j = {}; A.skinM = std('#ffdfc8', 0.7, { emissive: '#ffab8c', emissiveIntensity: 0.27 }); A.coat = new THREE.MeshPhysicalMaterial({ roughness: 0.72, sheen: 0.7, sheenRoughness: 0.5, vertexColors: true, side: THREE.DoubleSide }); A.starMat = new THREE.MeshStandardMaterial({ color: '#ffd95e', emissive: '#ffb52e', emissiveIntensity: 1.1, roughness: 0.35 });
  j.body = J(A.root, 0, 0.225, 0); j.body.scale.setScalar(0.74); j.head = J(j.body, 0, 0.485, 0.012); j.head.scale.setScalar(1.14); add(j.body, new THREE.CylinderGeometry(0.058, 0.07, 0.16, 18), A.skinM, [0, 0.47, 0]);
  const HF = S.join(0.12, S.egg(0, 0.272, -0.005, 0.31, 0.288, 0.29), S.mirror(S.egg(0.125, 0.128, 0.07, 0.172, 0.118, 0.185))); add(j.head, (headG ||= sdfMesh(HF, [-0.36, -0.1, -0.34], [0.36, 0.62, 0.36], 0.022)), A.skinM); A.f = face(j.head, HF, { x: 0.13, y: 0.196, r: 0.046, tall: 1.5, my: 0.09, m: 0.03, bx: 0.212, by: 0.1, bs: 0.056, blush: '#ff9a92', bo: 0.6, big: 0.074 }); add(j.head, sph, (noseM ||= std('#f7b79c', 0.7)), [0, 0.136, zAt(HF, 0, 0.136) - 0.002], null, [0.011, 0.008, 0.008]).castShadow = false;
  A.lash = A.f.eyes.flatMap((e, i) => [0, 1].map((k) => { const s = i ? -1 : 1, m = add(e, new THREE.CapsuleGeometry(0.0036, 0.018, 3, 6), LINE, [s * (0.06 + k * 0.006), 0.05 - k * 0.018, 0.0], [0, 0, -s * (0.85 + k * 0.35)]); m.castShadow = false; return m; }));
  for (const [k, s] of [['aL', 1], ['aR', -1]]) j[k] = J(j.body, 0.175 * s, 0.37, 0); for (const [k, s] of [['lL', 1], ['lR', -1]]) j[k] = J(A.root, 0.076 * s, 0.24, 0);
  // 背上的小星星瓶：裡面的星星數量就是你身上帶的
  const pack = A.pack = J(j.body, 0, 0.27, -0.27); pack.rotation.x = 0.12; const glass = new THREE.MeshPhysicalMaterial({ color: '#dff4ff', transparent: true, opacity: 0.28, roughness: 0.04, clearcoat: 1, depthWrite: false }); add(pack, new THREE.LatheGeometry([[0, -0.14], [0.1, -0.14], [0.125, -0.11], [0.125, 0.06], [0.085, 0.11], [0.085, 0.15]].map((p) => new THREE.Vector2(...p)), 24), glass).castShadow = false; add(pack, new THREE.CylinderGeometry(0.075, 0.068, 0.07, 16), std('#b98352', 0.95), [0, 0.17, 0]);
  add(pack, new THREE.TorusGeometry(0.127, 0.012, 6, 24), std('#7c4a35', 0.6), [0, -0.04, 0], [Math.PI / 2, 0, 0]); A.packStars = []; for (let i = 0; i < 14; i++) { const a = i * 2.4, m = add(pack, starGeo(0.034), A.starMat, [Math.cos(a) * 0.062 * (i % 5 ? 1 : 0.1), -0.11 + i * 0.0115, sin(a) * 0.062 * (i % 5 ? 1 : 0.1)], [i, i * 2, i * 3]); m.castShadow = false; m.visible = false; A.packStars.push(m); }
  A.setCarry = (n) => { const k = n ? Math.ceil(Math.min(14, 1 + Math.sqrt(n) * 1.8)) : 0; A.packStars.forEach((m, i) => { m.visible = i < k; }); };
  // 潛水鏡和呼吸管：下水才出現
  const gog = A.gog = J(j.head, 0, 0.245, 0.02), rub = std('#ff8a5c', 0.5), gl = new THREE.MeshPhysicalMaterial({ color: '#bfeaff', transparent: true, opacity: 0.35, roughness: 0.04, clearcoat: 1, depthWrite: false }); const fr = new THREE.TorusGeometry(0.1, 0.024, 8, 30); for (const s of [1, -1]) { add(gog, fr, rub, [0.1 * s, 0, 0.3], [0, s * 0.3, 0], [1, 0.92, 1]); add(gog, new THREE.CircleGeometry(0.1, 24), gl, [0.1 * s, 0, 0.305], [0, s * 0.3, 0], [1, 0.92, 1]).castShadow = false; } add(gog, new THREE.TorusGeometry(0.345, 0.018, 6, 40), rub, [0, 0.02, -0.02], [Math.PI / 2, 0, 0]); add(gog, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.08, -0.12, 0.31], [0.24, -0.14, 0.24], [0.37, 0, 0.1], [0.38, 0.3, 0.02], [0.37, 0.46, -0.02]].map((p) => new THREE.Vector3(...p))), 20, 0.022, 8), rub); gog.visible = false;
  A.spring = {}; A.C.skirt = new Skirt(A.C.sk); dresser(A, { add, J, std }); A.dress(look);
  A.group.scale.setScalar(1.12); A.big = 0.7; A.stride = 0.9; A.root.traverse((o) => { if (o.isMesh) o.receiveShadow = !o.userData.cloth; }); return A;
}
