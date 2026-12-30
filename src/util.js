import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const dampAngle = (a, b, k, dt) => {
  let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU;
  return a + d * (1 - Math.exp(-k * dt));
};
export const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}
export const fbm = (x, y) => noise2(x, y) * 0.6 + noise2(x * 2.1 + 7, y * 2.1 - 3) * 0.28 + noise2(x * 4.3 - 5, y * 4.3 + 9) * 0.12;

/* GLSL 共用雜訊 */
export const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm2(vec2 p){ return vn(p)*.55+vn(p*2.03+3.1)*.28+vn(p*4.1+7.7)*.17; }
`;

/* 季節：x 春 y 秋 z 雪，換季時從腳邊一圈一圈擴散出去 */
export const SEAS = /* glsl */`uniform vec3 uSeasA,uSeasB,uWave; uniform vec4 uZone[4]; float inZone(vec4 z,vec2 p){ return z.w*smoothstep(z.z,z.z-3.5,length(p-z.xy)+sin(p.x*.7)*.7+sin(p.y*.9)*.7); } vec3 seas(vec2 p){ return max(vec3(inZone(uZone[0],p),inZone(uZone[1],p),max(inZone(uZone[2],p),inZone(uZone[3],p))),mix(uSeasB,uSeasA,smoothstep(uWave.z-7.,uWave.z,length(p-uWave.xy)+sin(p.x*.9)*.6+sin(p.y*1.1)*.6))); }`;
export const seasU = () => ({ uSeasA: U.uSeasA, uSeasB: U.uSeasB, uWave: U.uWave, uZone: U.uZone });
/* 讓石頭、建築朝上的面積雪 */
export function snowy(m, amt = 0.95) {
  const old = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { old?.call(m, s, r); Object.assign(s.uniforms, seasU());
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnP,vSnN;').replace('#include <begin_vertex>', `#include <begin_vertex>
 mat4 snM=modelMatrix;\n#ifdef USE_INSTANCING\n snM=modelMatrix*instanceMatrix;\n#endif\n vSnP=(snM*vec4(position,1.)).xyz; vSnN=normalize(mat3(snM)*normal);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSnP,vSnN;${SEAS}`).replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,.98),seas(vSnP.xz).z*smoothstep(.35,.7,vSnN.y)*smoothstep(-.1,.5,vSnP.y)*${amt.toFixed(2)});`); };
  return m;
}

/* 全世界共用的 uniform（風、時間、天氣） */
export const U = {
  uTime: { value: 0 }, uWind: { value: 0.5 }, uWet: { value: 0 }, uNight: { value: 0 },
  uPush: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -99, 0, 1)) },
  uShake: { value: new THREE.Vector4(0, 0, 0, 0) }, // xz + 強度
  uEye: { value: new THREE.Vector3(0, -99, 0) },
  uSeasA: { value: new THREE.Vector3() }, uSeasB: { value: new THREE.Vector3() }, uWave: { value: new THREE.Vector3(0, 0, 999) }, uAur: { value: 0 }, uZone: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 0)) },
  uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
};

export class Bus {
  constructor() { this.m = {}; }
  on(k, f) { (this.m[k] ||= []).push(f); return this; }
  emit(k, ...a) { (this.m[k] || []).forEach((f) => f(...a)); }
}
export const bus = new Bus();

/* 簡單補間 */
const tweens = new Set();
export function tween(dur, fn, done, delay = 0) { const t = { dur, fn, done, e: -delay }; tweens.add(t); return () => tweens.delete(t); }
export function updateTweens(dt) {
  for (const t of [...tweens]) {
    t.e += dt; if (t.e < 0) continue;
    const k = clamp(t.e / t.dur); t.fn(k);
    if (k >= 1) { tweens.delete(t); t.done?.(); }
  }
}
export const wait = (s, f) => tween(0.001, () => {}, f, s);
export const pick = (a, r = Math.random) => a[Math.floor(r() * a.length)];
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
