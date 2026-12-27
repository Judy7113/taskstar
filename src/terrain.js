import * as THREE from 'three';
import { clamp, fbm, noise2, smooth, U, GLSL_NOISE, SEAS, seasU, tween } from './util.js';

export const REGIONS = [
  { id: 'home', name: '圓圓草原', x: 0, z: 0, r: 17, h: 1.5, rough: 0.35, level: 1 },
  { id: 'forest', name: '低語森林', x: -23, z: -7, r: 13, h: 2.7, rough: 1.0, level: 2 },
  { id: 'beach', name: '貝殼海灣', x: 22, z: 9, r: 12.5, h: 0.95, rough: 0.25, level: 3 },
  { id: 'high', name: '望星高地', x: 3, z: -26, r: 14, h: 5.6, rough: 0.9, level: 4 },
  { id: 'bloom', name: '粉櫻半島', x: -9, z: 26, r: 12, h: 2.2, rough: 0.6, level: 5 },
  { id: 'dande', kind: 'dande', name: '蒲公英花丘', x: 47, z: -2, r: 12, h: 2.4, rough: 0.7, level: 6, link: 'beach' },
  { id: 'crescent', kind: 'crescent', name: '月牙沙洲', x: 4, z: 50, r: 11, h: 1.0, rough: 0.25, level: 7, link: 'bloom' },
  { id: 'maple', kind: 'maple', name: '楓紅山谷', x: -45, z: -22, r: 12.5, h: 3.4, rough: 1.0, level: 8, link: 'forest' },
  { id: 'spruce', kind: 'spruce', name: '雲杉高嶺', x: 22, z: -48, r: 13, h: 5.2, rough: 1.0, level: 9, link: 'high' },
  { id: 'atoll', kind: 'atoll', name: '星光環礁', x: -36, z: 40, r: 12, h: 1.6, rough: 0.5, level: 10, link: 'bloom' },
];
for (const r of REGIONS) if (r.link) r.link = REGIONS.find((g) => g.id === r.link);
/* 可以買的海上空地：四塊挨著家，其他的要等外圍的地區升起 */
export const SLOTS = [{ x: -27, z: 14.5, r: 10 }, { x: 12.5, z: 28.5, r: 10 }, { x: 27.5, z: -14, r: 10 }, { x: -20, z: -30, r: 10 }, { x: 38.5, z: 27, r: 8.5, level: 3, link: 'beach' }, { x: -41, z: 3.5, r: 8.5, level: 2, link: 'forest' },
  { x: 44, z: -27, r: 8.5, level: 6, link: 'dande' }, { x: 24, z: 52, r: 8.5, level: 7, link: 'crescent' }, { x: -17, z: 56, r: 8.5, level: 7, link: 'crescent' }, { x: -62, z: -6, r: 8.5, level: 8, link: 'maple' }, { x: -2, z: -57, r: 8.5, level: 9, link: 'spruce' }, { x: -57, z: 30, r: 8.5, level: 10, link: 'atoll' }];
export const LANDS = { meadow: { name: '草地', h: 1.5, rough: 0.35 }, sand: { name: '沙灘', h: 0.95, rough: 0.2 }, hill: { name: '小山', h: 4.4, rough: 0.9 }, flower: { name: '花田', h: 2, rough: 0.5 } };
export function addLand({ slot, kind }, up = 1) { const s = SLOTS[slot], r = { ...s, ...LANDS[kind], id: 'land' + slot, kind, level: 99, up, land: true, link: REGIONS.find((g) => g.id === (s.link || 'home')) }; REGIONS.push(r); return r; }
REGIONS.forEach((r) => { r.up = r.level === 1 ? 1 : 0; });

export const HALF = 76, SEG = 304, CELL = (HALF * 2) / SEG, N1 = SEG + 1;
const height = new Float32Array(N1 * N1);
const pads = new Map(); // 建築把地整平

function rawHeight(x, z, only) {
  const warp = fbm(x * 0.09, z * 0.09) * 0.2 + noise2(x * 0.33, z * 0.33) * 0.03;
  let h = -3.2;
  for (const g of REGIONS) {
    if (only ? g !== only : g.up <= 0) continue; const up = only ? 1 : g.up;
    const s = 1 - Math.hypot(x - g.x, z - g.z) / g.r + warp;
    let e = -9, sl = -9;
    if (g.link) { const lx = g.link.x - g.x, lz = g.link.z - g.z, t = clamp(((x - g.x) * lx + (z - g.z) * lz) / (lx * lx + lz * lz)); sl = 1 - Math.hypot(x - g.x - lx * t, z - g.z - lz * t) / 3.1 + warp; if (sl > -0.5) e = -3.2 + 3.15 * smooth(-0.45, 0.02, sl) + 0.6 * smooth(0, 0.4, sl); }
    if (s < -0.5 && e < -8) continue;
    if (s >= -0.5) {
    const top = g.h + fbm(x * 0.14 + g.x, z * 0.14 + g.z) * g.rough;
    e = Math.max(e, -3.2 + 3.15 * smooth(-0.45, 0.02, s) + 0.55 * smooth(0, 0.13, s) + (top - 0.5) * smooth(0.12, g.id === 'high' ? 0.36 : 0.27, s));
    if (g.id === 'high') e += 2.1 * smooth(0.5, 0.62, s); // 第二層台地
    }
    e -= (1 - up) * (g.h + 5);
    const k = 0.9, d = Math.max(k - Math.abs(h - e), 0) / k;
    h = Math.max(h, e) + d * d * k * 0.25;
  }
  return h < -1.2 ? -1.2 + (h + 1.2) * 2.05 + noise2(x * 0.21 + 5, z * 0.21) * Math.min(0.5, (-1.2 - h) * 0.4) + (noise2(x * 0.075 - 3, z * 0.075 + 8) * 1.1 - 0.7) * smooth(0.6, 2, -1.2 - h) : h; // 外海往下加深，才有地方潛水
}
export function heightAt(x, z) {
  const fx = clamp((x + HALF) / CELL, 0, SEG - 0.001), fz = clamp((z + HALF) / CELL, 0, SEG - 0.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = ix + iz * N1;
  const a = height[i], b = height[i + 1], c = height[i + N1], d = height[i + N1 + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
/* 單一地區升起後的高度：樹木位置只看它，存檔重開才不會變 */
export const soloHeight = (g, x, z) => rawHeight(x, z, g);
export const soloSlope = (g, x, z) => Math.hypot(rawHeight(x + 0.5, z, g) - rawHeight(x - 0.5, z, g), rawHeight(x, z + 0.5, g) - rawHeight(x, z - 0.5, g));
export function slopeAt(x, z) { const e = 0.5; return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)); }
export const regionAt = (x, z) => REGIONS.filter((g) => g.up > 0.5).sort((a, b) => Math.hypot(x - a.x, z - a.z) / a.r - Math.hypot(x - b.x, z - b.z) / b.r)[0];

const C = (h) => new THREE.Color(h);
const cSand = C('#f2dcae'), cWet = C('#c9ac7c'), cDeep = C('#a9c9b0'), cRock = C('#9c8f86'), cRock2 = C('#77706f');
const cG1 = C('#8cb765'), cG2 = C('#b0ca78'), cG3 = C('#6da05c'), cDirt = C('#c39a68'), cPink = C('#b7c768');
export const paths = []; // 踩出來的泥土小徑：{x,z,r}
const tmp = new THREE.Color();
export function groundColor(x, z, h, sl, out) {
  const n = fbm(x * 0.17 + 31, z * 0.17), n2 = noise2(x * 0.9, z * 0.9);
  out.copy(cG1).lerp(cG2, smooth(-0.35, 0.5, n)).lerp(cG3, smooth(0.15, 0.7, -n) * 0.8);
  const rg = REGIONS[4]; if (rg.up > 0) out.lerp(cPink, 0.5 * smooth(1, 0.6, Math.hypot(x - rg.x, z - rg.z) / rg.r));
  for (const p of paths) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r * 1.6) out.lerp(cDirt, smooth(p.r * 1.25, p.r * 0.5, d + n2 * 0.25) * 0.85); }
  out.lerp(tmp.copy(cRock).lerp(cRock2, clamp(n2 * 0.5 + 0.5)), smooth(1.05, 1.6, sl) * smooth(0.8, 1.4, h));
  out.lerp(cSand, smooth(1.02, 0.62, h + n2 * 0.09));
  out.lerp(cWet, smooth(0.16, -0.12, h) * 0.8);
  out.lerp(cDeep, smooth(-0.8, -6.5, h) * 0.75);
  return out;
}
export const grassy = (x, z) => { const h = heightAt(x, z); if (h < 0.95) return 0; const s = slopeAt(x, z); let g = smooth(1.35, 0.8, s) * smooth(0.95, 1.15, h); for (const p of paths) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r) g *= smooth(p.r * 0.5, p.r, d); } return g; };

export class Terrain {
  constructor(scene) {
    const geo = this.geo = new THREE.BufferGeometry(), pos = new Float32Array(N1 * N1 * 3), idx = [];
    for (let z = 0; z < N1; z++) for (let x = 0; x < N1; x++) { const i = (x + z * N1) * 3; pos[i] = x * CELL - HALF; pos[i + 2] = z * CELL - HALF; }
    for (let z = 0; z < SEG; z++) for (let x = 0; x < SEG; x++) { const i = x + z * N1; idx.push(i, i + N1, i + 1, i + 1, i + N1, i + N1 + 1); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setIndex(idx);
    this.tex = new THREE.DataTexture(height, N1, N1, THREE.RedFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: U.uTime, uWet: U.uWet }, seasU());
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying float vNy,vHt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNy=normal.y; vHt=position.y; vW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; varying float vNy,vHt; uniform float uTime,uWet;${GLSL_NOISE}${SEAS}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float gr=vn(vW.xz*9.)*.5+vn(vW.xz*31.)*.5;
          vec3 ss=seas(vW.xz); { vec3 c=diffuseColor.rgb; float gm=smoothstep(.62,.95,vHt)*smoothstep(-.02,.06,c.g-c.r*.86), l=dot(c,vec3(.3,.6,.1));
            c=mix(c,vec3(1.5,.72,.17)*(l*.9+.08),ss.y*gm*.82); c=mix(c,c*vec3(.98,1.12,.95)+vec3(.02,.03,.0),ss.x*gm);
            float sn=ss.z*smoothstep(.5,1.02,vHt+gr*.35)*smoothstep(.62,.86,vNy); diffuseColor.rgb=mix(c,vec3(.80,.87,.96),sn*.94); }
          diffuseColor.rgb*=.9+.2*gr; if(vW.y<-1.4){ float rp=sin(vW.x*5.+vW.z*2.2+vn(vW.xz*.8)*7.); diffuseColor.rgb*=1.+rp*.055*smoothstep(-1.4,-2.4,vW.y); }
          if(vW.y<0.1){ vec2 q=vW.xz*1.1; float t=uTime*.55;
            float a=vn(q+vec2(t,t*.6)), b=vn(q*1.3-vec2(t*.7,t)+9.);
            float ca=pow(1.-abs(a-b),9.); diffuseColor.rgb+=vec3(.55,.62,.5)*ca*smoothstep(.05,-.3,vW.y)*smoothstep(-7.,-1.,vW.y); }
          diffuseColor.rgb*=1.-uWet*.22;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.5,uWet*.7);');
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.mesh.name = 'terrain'; scene.add(this.mesh);
    this.refresh();
  }
  refresh(bx = 0, bz = 0, br = 999) {
    const { position, normal, color } = this.geo.attributes, P = position.array, Nn = normal.array, K = color.array, c = new THREE.Color();
    const lo = (v) => clamp(Math.floor((v - br + HALF) / CELL), 0, SEG), hi = (v) => clamp(Math.ceil((v + br + HALF) / CELL), 0, SEG);
    const x0 = lo(bx), x1 = hi(bx), z0 = lo(bz), z1 = hi(bz);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = x + z * N1, wx = x * CELL - HALF, wz = z * CELL - HALF; let h = rawHeight(wx, wz);
      for (const p of pads.values()) { const d = Math.max(Math.abs(wx - p.x), Math.abs(wz - p.z)); if (d < p.r + 1.6) h = h + (p.h - h) * smooth(p.r + 1.6, p.r + 0.35, d); }
      height[i] = P[i * 3 + 1] = h;
    }
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = x + z * N1, a = height[z * N1 + Math.max(0, x - 1)], b = height[z * N1 + Math.min(SEG, x + 1)], e = height[Math.max(0, z - 1) * N1 + x], f = height[Math.min(SEG, z + 1) * N1 + x];
      const nx = (a - b) / (2 * CELL), nz = (e - f) / (2 * CELL), l = 1 / Math.hypot(nx, 1, nz);
      Nn[i * 3] = nx * l; Nn[i * 3 + 1] = l; Nn[i * 3 + 2] = nz * l;
      groundColor(x * CELL - HALF, z * CELL - HALF, height[i], Math.hypot(nx, nz) * 1, c); K[i * 3] = c.r; K[i * 3 + 1] = c.g; K[i * 3 + 2] = c.b;
    }
    position.needsUpdate = normal.needsUpdate = color.needsUpdate = true; this.tex.needsUpdate = true;
  }
  flatten(id, x, z, r) { const h = heightAt(x, z); pads.set(id, { x, z, r, h }); this.refresh(x, z, r + 2.5); return h; }
  setPad(id, p) { pads.set(id, p); }
  unflatten(id) { const p = pads.get(id); if (!p) return; pads.delete(id); this.refresh(p.x, p.z, p.r + 2.5); }
  rise(region, onStep, done) {
    let last = -1; const K = region.link, cx = K ? (region.x * 1.35 + K.x * 0.65) / 2 : region.x, cz = K ? (region.z * 1.35 + K.z * 0.65) / 2 : region.z, cr = region.r * 1.55 + (K ? 3 : 0);
    tween(5.5, (k) => { region.up = Math.max(0.001, 1 - (1 - k) ** 3); if (k - last > 0.012 || k === 1) { last = k; this.refresh(cx, cz, cr); onStep?.(k); } }, done);
  }
}
