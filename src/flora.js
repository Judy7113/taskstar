import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, rng, noise2, GLSL_NOISE, SEAS, seasU, snowy, TAU, clamp, smooth, lerp } from './util.js';
import { broad, conifer, palm, twigTex } from './trees.js';
import { REGIONS, HALF, heightAt, slopeAt, soloHeight, soloSlope, grassy, groundColor } from './terrain.js';

/* 擋在鏡頭和角色中間的樹，用細緻的網點淡掉，枝葉和樹幹一起 */
const SEE = 'float cd=distance(cameraPosition,vWp); float keep=smoothstep(3.,3.8,cd); vec3 ab=uEye-cameraPosition; float tt=clamp(dot(vWp-cameraPosition,ab)/dot(ab,ab),0.,.92); float sd=length(vWp-cameraPosition-ab*tt); if(uEye.y>-50.) keep=min(keep,smoothstep(1.35,1.75,sd)); if(keep<1.){ float b=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(b>=keep) discard; }';
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), E = new THREE.Euler();
export const WIND = /* glsl */`
uniform float uTime,uWind; uniform vec4 uPush[4]; uniform vec4 uShake;
vec2 wind(vec3 w){ float g=sin(w.x*.21+w.z*.13-uTime*1.5)*.5+.5; g*=g; float s=sin(uTime*2.6+w.x*1.7+w.z*1.3)*.22;
  return vec2(.85,.45)*(g*.75+s+.08)*uWind; }`;
export const windU = () => ({ uTime: U.uTime, uWind: U.uWind, uPush: U.uPush, uShake: U.uShake });

/* ---------- 草 ---------- */
export class Grass {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group); this.cells = new Map(); this.q = 1; this.blocks = new Map();
    // 一叢十二根：細長、會彎，有高有矮，向外散開
    const pos = [], t = [], nr = [], r = rng(5), idx = [];
    for (let b = 0; b < 12; b++) {
      const a = b * 2.4 + r(), d = 0.03 + Math.sqrt(b / 12) * 0.25, x = Math.cos(a) * d, z = Math.sin(a) * d, f = a + (r() - 0.5) * 1.6, tall = b < 2 ? 1.35 : 1, w = 0.017 + r() * 0.012, h = (0.2 + r() * 0.24) * tall, l = (0.05 + r() * 0.17) * tall, n = pos.length / 3;
      const cx = Math.sin(f), cz = -Math.cos(f), ox = Math.cos(f), oz = Math.sin(f), P = (s, k) => { pos.push(x + cx * w * s + ox * l * k * k, h * k * (1 - 0.16 * k), z + cz * w * s + oz * l * k * k); t.push(k); nr.push(ox * 0.42 + cx * s * 0.25, 1, oz * 0.42 + cz * s * 0.25); };
      P(-1, 0); P(1, 0); P(-0.8, 0.45); P(0.8, 0.45); P(0, 1);
      idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3, n + 2, n + 3, n + 4);
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setIndex(idx);
    this.mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, windU(), seasU(), { uSunCol: U.uSunCol });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aT,aBirth; varying float vT; varying float vG;${WIND}${SEAS}`)
        .replace('#include <begin_vertex>', `vec3 transformed=position; vT=aT;
          vec3 w0=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float gr=smoothstep(0.,1.6,uTime-aBirth); vec3 ss=seas(w0.xz); transformed*=gr*(1.-.42*ss.z);
          { float l=dot(vColor,vec3(.3,.6,.1)), h=fract(sin(dot(w0.xz,vec2(12.9,78.2)))*437.5); vColor=mix(vColor,mix(vec3(1.5,.78,.17),vec3(1.35,.5,.14),h)*(l*.9+.06),ss.y*.85); vColor=mix(vColor,vColor*vec3(.98,1.14,.95)+vec3(.02,.03,0.),ss.x); vColor=mix(vColor,vec3(.72,.80,.90)*(.85+.2*h),ss.z*.86); }`)
        .replace('#include <project_vertex>', `vec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); vec2 wd=wind(wp.xyz); vG=clamp(wd.x*1.3,0.,1.); float k=aT*aT*gr;
          wp.xz+=wd*k*.24; wp.y-=dot(wd,wd)*k*.07;
          for(int i=0;i<4;i++){ vec2 d=wp.xz-uPush[i].xz; float l=length(d); float f=smoothstep(uPush[i].w,uPush[i].w*.15,l)*smoothstep(1.2,.2,abs(wp.y-uPush[i].y)); wp.xz+=d/max(l,.02)*f*k*.34; wp.y-=f*k*.26; }
          vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition=wp;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vT; varying float vG; uniform vec3 uSunCol;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.5,1.22,smoothstep(0.,.75,vT)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.32,1.16,.7),smoothstep(.72,1.,vT)*.6); diffuseColor.rgb+=vec3(.15,.16,.04)*vG*vT;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    };
  }
  static S = 9;
  build(region, birth = -99) {
    const S = Grass.S, n = Math.ceil((HALF * 2) / S);
    for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) {
      const x0 = cx * S - HALF, z0 = cz * S - HALF;
      if (region && Math.hypot(x0 + S / 2 - region.x, z0 + S / 2 - region.z) > region.r * 1.35 + S) continue;
      this.cell(cx, cz, x0, z0, birth);
    }
  }
  cell(cx, cz, x0, z0, birth) {
    const S = Grass.S, key = cx + '_' + cz, old = this.cells.get(key), r = rng(cx * 733 + cz * 91 + 7), c = new THREE.Color(), T = [], step = 0.27;
    for (let x = 0; x < S; x += step) for (let z = 0; z < S; z += step) {
      const px = x0 + x + r() * step, pz = z0 + z + r() * step, k = r(), s = r(), yaw = r(), v = r(), g = grassy(px, pz);
      if (g < k * 0.9 + 0.05) continue;
      const pat = 0.5 + 0.5 * noise2(px * 0.23 + 9, pz * 0.23), tuft = 0.5 + 0.5 * noise2(px * 0.9, pz * 0.9 + 4); T.push([px, pz, (0.55 + s * 0.45) * (0.4 + 0.6 * g) * (0.72 + pat * 0.55 + tuft * tuft * 0.55), yaw * TAU, v]); // 有些地方長得高、有些地方短
    }
    if (old) { this.group.remove(old); old.dispose(); this.cells.delete(key); }
    if (!T.length) return;
    for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[T[i], T[j]] = [T[j], T[i]]; }
    const m = new THREE.InstancedMesh(this.geo.clone(), this.mat, T.length), b = new Float32Array(T.length), was = old?.userData.births;
    let maxY = 0; const cy = heightAt(x0 + S / 2, z0 + S / 2);
    T.forEach(([x, z, s, a, v], i) => {
      const y = heightAt(x, z); maxY = Math.max(maxY, Math.abs(y - cy));
      M.compose(V.set(x, y - 0.02, z), Q.setFromAxisAngle(V2.set(0, 1, 0), a), new THREE.Vector3(s, s * (0.8 + v * 0.5), s)); m.setMatrixAt(i, M);
      groundColor(x, z, y, slopeAt(x, z), c); { const q = noise2(x * 0.5 + 40, z * 0.5) * 0.5 + (v - 0.5); c.offsetHSL(q * 0.045 - (v > 0.93 ? 0.05 : 0), v > 0.93 ? -0.12 : 0.05, q * 0.07 - 0.01); } m.setColorAt(i, c); b[i] = birth + v * 1.5;
    });
    m.geometry.setAttribute('aBirth', new THREE.InstancedBufferAttribute(b, 1));
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + S / 2, cy, z0 + S / 2), S * 0.75 + maxY); m.receiveShadow = true;
    m.userData = { full: T.length, T, cx: x0 + S / 2, cz: z0 + S / 2 }; this.group.add(m); this.cells.set(key, m); this.applyBlocks(m);
  }
  applyBlocks(m) {
    const { T } = m.userData; let ch = false;
    T.forEach(([x, z, s, a, v], i) => {
      let hide = false; for (const b of this.blocks.values()) { const c = Math.cos(b.rot), n = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * n) < b.w && Math.abs(dx * n + dz * c) < b.d) { hide = true; break; } }
      const y = heightAt(x, z); M.compose(V.set(x, hide ? -50 : y - 0.02, z), Q.setFromAxisAngle(V2.set(0, 1, 0), a), new THREE.Vector3(s, s * (0.8 + v * 0.5), s)); m.setMatrixAt(i, M); ch = true;
    });
    if (ch) m.instanceMatrix.needsUpdate = true;
  }
  block(id, b) { const o = this.blocks.get(id); if (b) this.blocks.set(id, b); else this.blocks.delete(id); for (const m of this.cells.values()) for (const q of [o, b]) if (q && Math.hypot(m.userData.cx - q.x, m.userData.cz - q.z) < 11) { this.applyBlocks(m); break; } }
  lod(cam) { for (const m of this.cells.values()) { const d = Math.hypot(m.userData.cx - cam.x, m.userData.cz - cam.z); m.visible = d < 95; m.count = Math.floor(m.userData.full * this.q * clamp(1.22 - d / 30, 0.09, 1)); } }
}

/* ---------- 樹 ---------- */
const TX = {};
export const leafMap = (kind, name) => (name === 'palm' ? null : (TX[kind] ||= twigTex(kind)));
const TURN = { oak: [1, 1], amber: [0.55, 0], sakura: [0.75, 0], ginkgo: [0, 0], palm: [0, 0], pine: [0, 0], star: [0, 0], giant: [0.8, 0], grand: [0, 0] }; // 秋天變色、春天開花
function leafMat(kind, name = 'oak') {
  const map = (TX[kind] ||= twigTex(kind)), m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.34, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, windU(), seasU(), { uTurn: { value: new THREE.Vector2(...(TURN[name] || [0, 0])) }, uGlow: { value: name === 'star' ? 1 : 0 }, uSoft: { value: name === 'sakura' || name === 'grand' ? 0.34 : name === 'star' ? 0.15 : 0.06 }, uNight: U.uNight, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uEye: U.uEye });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform vec2 uTurn;${WIND}${SEAS}`)
      .replace('#include <project_vertex>', `vec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float hh=max(wp.y-o.y,0.);
        { vec3 ss=seas(o.xz); float h=fract(sin(dot(o.xz,vec2(12.9,78.2)))*437.5), l=dot(vColor,vec3(.3,.6,.1)); vColor=mix(vColor,mix(vec3(1.75,.72,.10),vec3(1.7,.32,.10),h)*(l*1.2+.12),ss.y*uTurn.x*.9); vColor=mix(vColor,vec3(1.2,.66,.80)*(l*1.2+.34),ss.x*uTurn.y*step(.45,h)*.92); vColor=mix(vColor,vec3(.80,.87,.97),ss.z*smoothstep(-.1,.75,normal.y)*smoothstep(.25,.7,fract(sin(dot(position,vec3(41.7,289.1,97.3)))*4375.5)+uv.y*.35-.1)*.9); }
        vec2 wd=wind(o); wp.xz+=wd*hh*.035; wp.xyz+=sin(uTime*3.+wp.zxy*3.1)*.03*uWind;
        float sk=step(length(o.xz-uShake.xz),.6)*uShake.w; wp.x+=sin(uTime*34.+wp.y*2.)*.13*sk*min(hh*.4,1.); wp.y+=sin(uTime*41.+wp.x*3.)*.05*sk; vWp=wp.xyz;
        vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`).replace('#include <worldpos_vertex>', 'vec4 worldPosition=wp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform vec3 uSunDir,uSunCol,uEye; uniform float uGlow,uNight,uTime,uSoft;${GLSL_NOISE}`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${SEE}`)
      .replace('#include <emissivemap_fragment>', 'vec3 vd=normalize(cameraPosition-vWp); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(-vd,uSunDir),0.),3.)*.35; totalEmissiveRadiance+=diffuseColor.rgb*uSoft*(1.-uNight*.85); totalEmissiveRadiance+=diffuseColor.rgb*uGlow*(.12+uNight*(1.1+.5*sin(uTime*1.6+vWp.x*2.+vWp.y*3.)));');
  };
  return m;
}
const fruit = [[0.98, 2.12, 0.5], [-0.85, 2.2, 0.8], [0.15, 2.05, -1.15]];
const SPECIES = () => ({
  oak: { ...broad({ seed: 11, h: 4.3, fork: 1.45, spread: 1.55, r0: 0.23, n: 8, cards: 24, blob: 0.74, cols: ['#2f5f22', '#8fb548', '#b9c95a'] }), kind: 'leaf', bark: '#7a604a', r: 0.42, fruit },
  amber: { ...broad({ seed: 23, h: 4.2, fork: 1.25, spread: 1.5, r0: 0.18, n: 8, lean: 0.2, cards: 22, blob: 0.66, size: 0.74, cols: ['#a8401c', '#ec9a34', '#f2c14a'] }), kind: 'maple', bark: '#6d5442', r: 0.38 },
  pine: { ...conifer({ seed: 31, h: 5.1, cols: ['#1f4a34', '#5c8f58', '#7fa565'] }), kind: 'pine', bark: '#63483a', r: 0.36 },
  sakura: { ...broad({ seed: 44, h: 3.9, fork: 1.15, spread: 1.85, r0: 0.23, n: 8, lean: 0.26, rise: 0.42, cards: 24, blob: 0.68, size: 0.66, cols: ['#f291b3', '#ffe2ea', '#ffc4d6'] }), kind: 'petal', bark: '#5d4240', r: 0.4 },
  ginkgo: { ...broad({ seed: 52, h: 5, fork: 1.3, spread: 1.15, r0: 0.19, n: 9, lean: 0.06, rise: 0.85, cards: 21, blob: 0.6, size: 0.66, cols: ['#c98f16', '#ffdf62', '#e8d86a'] }), kind: 'fan', bark: '#776450', r: 0.38 },
  star: { ...broad({ seed: 61, h: 4, fork: 1.2, spread: 1.7, r0: 0.23, n: 8, lean: 0.22, rise: 0.5, cards: 22, blob: 0.68, size: 0.66, cols: ['#4350b8', '#b9e0ff', '#d9c8ff'] }), kind: 'petal', bark: '#554c74', r: 0.4 },
  palm: { ...palm(), kind: 'plain', bark: '#9a7c5c', r: 0.32 },
});
/* 樹皮：直向的裂紋、深淺、靠近地面的青苔 */
function barkMat(color, ring) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.96 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uEye: U.uEye }, seasU());
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp,vOb; varying vec2 vBk;').replace('#include <project_vertex>', 'vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWp=(modelMatrix*wq).xyz; vBk=uv; vOb=position;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp,vOb; varying vec2 vBk; uniform vec3 uEye;${GLSL_NOISE}${SEAS}
      float bark(){ float a=abs(sin(vBk.y*.5))*3.; return ${ring ? 'vn(vec2(vBk.x*9.,a*.6))*.7+vn(vec2(vBk.x*34.,a*5.))*.3' : 'pow(1.-abs(vn(vec2(a*4.2+vn(vBk*3.)*1.4,vBk.x*2.6))*2.-1.),2.)*.7+vn(vec2(a*13.,vBk.x*9.))*.3'}; }`).replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + SEE)
      .replace('#include <color_fragment>', '#include <color_fragment>\n float bk=bark(); diffuseColor.rgb*=mix(1.22,.5,bk); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.30,.09),smoothstep(.75,.05,vOb.y+vn(vWp.xz*7.)*.5)*.55); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,.98),seas(vWp.xz).z*smoothstep(.45,.75,vn(vWp.xy*5.))*.3);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { float h=-bk*.035/(1.+length(vViewPosition)*.06); vec3 a=dFdx(-vViewPosition),b=dFdy(-vViewPosition),r1=cross(b,normal),r2=cross(normal,a); float d=dot(a,r1); vec3 q=abs(d)*normal-sign(d)*(dFdx(h)*r1+dFdy(h)*r2); if(dot(q,q)>1e-12) normal=normalize(q); }'); };
  m.customProgramCacheKey = () => 'bark' + !!ring; return m;
}
/* 遠洋群島才有的樹，用到才做 */
export const MORE = {};
/* 每塊地的野花顏色 */
export const BLOOMS = { home: ['#ffffff', '#ffd9e6', '#ffe98a'], forest: ['#b9a2f2', '#ffffff'], beach: ['#ffb199', '#fff1c9'], high: ['#8fb7ff', '#e6ecff', '#ffd9f0'], bloom: ['#ff9dc0', '#ffffff', '#ffc9da'], meadow: ['#ffffff', '#ffe98a', '#ffc9da'], sand: ['#ffb199'], hill: ['#8fb7ff', '#ffffff'], flower: ['#ff9dc0', '#ffd257', '#b9a2f2', '#ff8a73'], dande: ['#ffe36a', '#ffffff', '#fff4b8'], crescent: ['#ffb199', '#fff1c9'], maple: ['#ffb36a', '#ffe98a'], spruce: ['#8fb7ff', '#ffffff'], atoll: ['#b9a2f2', '#bfe6ff', '#ffffff'] };
export const PLAN = { home: [['oak', 7, 0.68, 0.84]], forest: [['oak', 9, 0.4, 0.84], ['pine', 12, 0.45, 0.86], ['ginkgo', 2, 0.4, 0.7]], beach: [['palm', 11, 0.5, 0.88]], high: [['pine', 9, 0.6, 0.84], ['amber', 2, 0.6, 0.75]], bloom: [['sakura', 13, 0.4, 0.84]], meadow: [['oak', 4, 0.55, 0.82]], sand: [['palm', 5, 0.5, 0.84]], hill: [['pine', 6, 0.5, 0.82]], flower: [['sakura', 4, 0.55, 0.82]], dande: [['oak', 4, 0.66, 0.84], ['ginkgo', 3, 0.66, 0.82]], crescent: [['palm', 12, 0.5, 0.88]], maple: [['amber', 17, 0.42, 0.86], ['ginkgo', 4, 0.45, 0.8]], spruce: [['pine', 20, 0.42, 0.86]], atoll: [['palm', 4, 0.62, 0.84], ['star', 8, 0.5, 0.78]] };

export class Flora {
  constructor(scene) { this.scene = scene; this.sp = SPECIES(); for (const k in MORE) { let o; Object.defineProperty(this.sp, k, { enumerable: true, get: () => (o ||= MORE[k]()) }); } this.trees = []; this.rocks = []; this.extra = []; this.meshes = []; this.woodMats = {}; this.flowerSpots = []; this.group = new THREE.Group(); scene.add(this.group); }
  /* 被移走的樹：gone 是真的移走，hide 是擺藍圖時暫時收起來 */
  static key(t) { return t.x.toFixed(1) + ',' + t.z.toFixed(1); }
  all() { return [...this.trees, ...this.rocks]; }
  redraw(l) { for (const m of this.meshes) if (m.list.some((t) => l.includes(t))) m.set(1); }
  under(b, size, gap) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return this.all().filter((t) => { if (t.gone) return false; const dx = t.x - b.x, dz = t.z - b.z, u = Math.max(0, Math.abs(dx * c - dz * s) - size[0]), v = Math.max(0, Math.abs(dx * s + dz * c) - size[1]); return Math.hypot(u, v) < t.r + gap; }); }
  preview(l) { const old = this.pv || []; if (old.length === l.length && old.every((t) => l.includes(t))) return; old.forEach((t) => { t.hide = false; }); l.forEach((t) => { t.hide = true; }); this.pv = l; this.redraw([...old, ...l]); }
  remove(l) { l.forEach((t) => { t.gone = true; t.hide = false; }); this.redraw(l); }
  restore() { const l = this.all().filter((t) => t.gone && !t.planted); l.forEach((t) => { t.gone = false; }); this.redraw(l); return l.length; }
  free(x, z, d) { for (const L of [this.trees, this.rocks]) for (const t of L) { const a = t.x - x, b = t.z - z, q = d + t.r; if (a < q && a > -q && a * a + b * b <= q * q && !t.gone) return false; } return true; }
  /* 自然長出來的位置不受移走或自己種的樹影響，重開才會一樣 */
  spare(x, z, d) { for (const L of [this.trees, this.rocks]) for (const t of L) { const a = t.x - x, b = t.z - z, q = d + t.r; if (a < q && a > -q && a * a + b * b <= q * q && !t.planted) return false; } return true; }
  /* 自己種的樹：同一種併成一組，種一棵就重建那一組 */
  plant(d, name = d.sp) { const sp = this.sp[name], t = { x: d.x, z: d.z, r: sp.r, s: d.s, rot: d.rot, sp: name, fruit: sp.fruit ? sp.fruit.map((p) => ({ p, on: true })) : null, planted: d, birth: -99 }; this.trees.push(t); this.regroup(name); return t; }
  uproot(t) { this.trees = this.trees.filter((q) => q !== t); this.regroup(t.sp); }
  regroup(name) { this.own ||= {}; const o = this.own[name]; if (o) { this.meshes = this.meshes.filter((m) => !o.m.includes(m)); this.group.remove(o.g); o.g.traverse((q) => q.isInstancedMesh && q.dispose()); } const g = new THREE.Group(), n = this.meshes.length; this.group.add(g); this.build(name, this.sp[name], this.trees.filter((t) => t.planted && t.sp === name), g); this.own[name] = { g, m: this.meshes.slice(n) }; }
  populate(reg, blocked, birth = -99) {
    const r = rng(reg.x * 31 + reg.z * 17 + 977), group = new THREE.Group(); this.group.add(group);
    for (const [name, count, a, b] of PLAN[reg.kind || reg.id]) {
      const sp = this.sp[name], list = []; let tries = 0;
      while (list.length < count && tries++ < 600) {
        const an = r() * TAU, d = reg.r * lerp(a, b, Math.sqrt(r())), x = reg.x + Math.cos(an) * d, z = reg.z + Math.sin(an) * d, h = soloHeight(reg, x, z);
        if (h < (name === 'palm' ? 0.5 : 1.05) || soloSlope(reg, x, z) > 0.9 || !this.spare(x, z, 1.7) || blocked(x, z, 1.8)) continue;
        const t = { x, z, r: sp.r, s: 0.85 + r() * 0.45, rot: r() * TAU, sp: name, fruit: sp.fruit ? sp.fruit.map((p) => ({ p, on: true })) : null, birth }; this.trees.push(t); list.push(t);
      }
      this.build(name, sp, list, group);
    }
    this.addRocks(reg, r, group, blocked); this.addFlowers(reg, r, group, blocked, birth);
    return group;
  }
  build(name, sp, list, group) {
    if (!list.length) return;
    const wm = sp.woodMat || (this.woodMats[sp.bark] ||= barkMat(sp.bark, name === 'palm')), lm = (sp.mat ||= name === 'palm' ? Object.assign(leafMat('leaf', 'palm'), { map: null, alphaTest: 0 }) : leafMat(sp.kind, name));
    const wood = new THREE.InstancedMesh(sp.wood, wm, list.length), leaf = new THREE.InstancedMesh(sp.leaf, lm, list.length);
    if (name !== 'palm') leaf.customDepthMaterial = (sp.depth ||= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lm.map, alphaTest: 0.34, side: THREE.DoubleSide }));
    wood.castShadow = leaf.castShadow = leaf.receiveShadow = wood.receiveShadow = true;
    const set = (g) => { list.forEach((t, i) => { const y = heightAt(t.x, t.z), s = t.gone || t.hide ? 1e-4 : t.s * g; t.y = y; M.compose(V.set(t.x, y, t.z), Q.setFromAxisAngle(V2.set(0, 1, 0), t.rot), new THREE.Vector3(s, s, s)); wood.setMatrixAt(i, M); leaf.setMatrixAt(i, M); }); wood.instanceMatrix.needsUpdate = leaf.instanceMatrix.needsUpdate = true; wood.computeBoundingSphere(); leaf.computeBoundingSphere(); };
    set(1); group.add(wood, leaf); this.meshes.push({ set, list });
    if (sp.fruit) {
      const f = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 12, 10).scale(1, 0.92, 1), new THREE.MeshStandardMaterial({ color: '#ec4a3c', roughness: 0.32 }), list.length * 3); f.castShadow = true; f.frustumCulled = false;
      const place = () => { list.forEach((t, i) => t.fruit.forEach((a, j) => { V.set(...a.p).multiplyScalar(t.s).applyAxisAngle(V2.set(0, 1, 0), t.rot).add(new THREE.Vector3(t.x, heightAt(t.x, t.z), t.z)); a.w = V.clone(); const s = a.on && !t.gone && !t.hide ? 1 : 0.0001; M.makeScale(s, s, s).setPosition(V); f.setMatrixAt(i * 3 + j, M); })); f.instanceMatrix.needsUpdate = true; };
      place(); group.add(f); list.forEach((t) => { t.refresh = place; }); this.meshes.push({ set: place, list });
    }
  }
  addRocks(reg, r, group, blocked) {
    const g = (this.rockGeo ||= [1, 2, 3].map((k) => {
      let b = new THREE.IcosahedronGeometry(1, 3); const p = b.attributes.position, q = rng(k * 9), pl = [...Array(9)].map(() => { const v = new THREE.Vector3(q() * 2 - 1, q() * 2 - 1, q() * 2 - 1).normalize(); return [v, 0.62 + q() * 0.28]; });
      for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i); for (const [n, d] of pl) { const e = V.dot(n) - d; if (e > 0) V.addScaledVector(n, -e * 0.88); } V.y *= 0.74; p.setXYZ(i, V.x, V.y, V.z); }
      b.computeVertexNormals(); const N = b.attributes.normal, c = [], a = new THREE.Color('#a39a92'), m = new THREE.Color('#8fb35a'), o = new THREE.Color();
      for (let i = 0; i < N.count; i++) { o.copy(a).multiplyScalar(0.8 + 0.3 * (p.getY(i) + 0.6)).lerp(m, smooth(0.72, 0.95, N.getY(i)) * 0.75); c.push(o.r, o.g, o.b); }
      b.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return b;
    }));
    const mat = (this.rockMat ||= snowy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }))), lists = [[], [], []]; let tries = 0;
    while (lists.flat().length < reg.r * 0.6 && tries++ < 400) {
      const a = r() * TAU, d = reg.r * (0.55 + r() * 0.5), x = reg.x + Math.cos(a) * d, z = reg.z + Math.sin(a) * d, h = soloHeight(reg, x, z), s = 0.22 + r() ** 2.4 * 1.1;
      if (h < -0.8 || blocked(x, z, 1.6 + s) || !this.spare(x, z, s + 0.7)) continue;
      const o = { x, z, s, r: s * 0.82, rot: r() * TAU }; lists[Math.floor(r() * 3)].push(o); this.rocks.push(o);
    }
    lists.forEach((l, k) => { if (!l.length) return; const m = new THREE.InstancedMesh(g[k], mat, l.length); m.castShadow = m.receiveShadow = true; const set = () => { l.forEach((o, i) => { M.compose(V.set(o.x, heightAt(o.x, o.z) + o.s * 0.2, o.z), Q.setFromEuler(E.set(0.1, o.rot, 0.12)), V2.setScalar(o.gone || o.hide ? 1e-4 : o.s)); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }; set(); group.add(m); this.meshes.push({ set, list: l }); });
  }
  addFlowers(reg, r, group, blocked, birth) {
    if (!this.flGeo) {
      const parts = [], add = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, k = new THREE.Color(c), a = []; for (let i = 0; i < n; i++) a.push(k.r, k.g, k.b); g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); g.deleteAttribute('uv'); parts.push(g); };
      add(new THREE.CylinderGeometry(0.009, 0.013, 0.34, 4).translate(0, 0.17, 0), '#5f9c3e');
      for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.052, 7, 5).scale(1, 0.26, 0.62).translate(0.062, 0, 0).rotateZ(0.32).rotateY(i / 6 * TAU).translate(0, 0.35, 0), '#ffffff');
      add(new THREE.SphereGeometry(0.034, 8, 6).scale(1, 0.7, 1).translate(0, 0.362, 0), '#ffd257'); this.flGeo = mergeGeometries(parts);
      const m = this.flMat = new THREE.MeshLambertMaterial({ vertexColors: true });
      m.onBeforeCompile = (s) => { Object.assign(s.uniforms, windU(), seasU()); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND}${SEAS}`).replace('#include <color_vertex>', 'vColor=color; if(color.g>.95&&color.b>.95) vColor=instanceColor;').replace('#include <project_vertex>', `transformed*=1.-.97*seas((modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz).z; vec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); vec2 wd=wind(wp.xyz); float k=position.y*position.y*4.; wp.xz+=wd*k*.13; for(int i=0;i<4;i++){ vec2 d=wp.xz-uPush[i].xz; float l=length(d),f=smoothstep(uPush[i].w,.1,l)*step(abs(wp.y-uPush[i].y),1.2); wp.xz+=d/max(l,.02)*f*k*.2; wp.y-=f*k*.12; } vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`).replace('#include <worldpos_vertex>', 'vec4 worldPosition=wp;'); };
    }
    const cols = BLOOMS[reg.kind || reg.id], pts = [];
    for (let c = 0; c < reg.r * (reg.kind === 'flower' || reg.kind === 'dande' ? 6 : 1.5); c++) { const a = r() * TAU, d = reg.r * Math.sqrt(r()) * 0.86, x = reg.x + Math.cos(a) * d, z = reg.z + Math.sin(a) * d, k = cols[Math.floor(r() * cols.length)], n = 3 + r() * 7; for (let i = 0; i < n; i++) { const fx = x + (r() - 0.5) * 1.7, fz = z + (r() - 0.5) * 1.7; if (grassy(fx, fz) > 0.8 && !blocked(fx, fz, 0.2)) pts.push([fx, fz, 0.8 + r() * 0.6, r() * TAU, k]); } }
    if (!pts.length) return; const m = new THREE.InstancedMesh(this.flGeo, this.flMat, pts.length), col = new THREE.Color(); m.receiveShadow = true;
    pts.forEach((p, i) => m.setColorAt(i, col.set(p[4])));
    const set = (g = 1) => { pts.forEach(([x, z, s, a], i) => { s *= g; M.compose(V.set(x, heightAt(x, z), z), Q.setFromEuler(E.set(0.12, a, 0.08)), new THREE.Vector3(s, s, s)); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }; set(); group.add(m); this.meshes.push({ set, list: [] });
    // 蓋房子時把底下的花收起來
    this.flowerSpots.push({ hide: (x, z, w) => { pts.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - z) < w) { M.makeScale(0, 0, 0); m.setMatrixAt(i, M); p[2] = 0; } }); m.instanceMatrix.needsUpdate = true; } });
  }
}
