import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, rng, GLSL_NOISE, SEAS, seasU, snowy, TAU, clamp, smooth, lerp } from './util.js';
import { REGIONS, HALF, heightAt, slopeAt, soloHeight, soloSlope, grassy, groundColor } from './terrain.js';

/* 擋在鏡頭和角色中間的樹，用細緻的網點淡掉，枝葉和樹幹一起 */
const SEE = 'float cd=distance(cameraPosition,vWp); float keep=smoothstep(3.,3.8,cd); vec3 ab=uEye-cameraPosition; float tt=clamp(dot(vWp-cameraPosition,ab)/dot(ab,ab),0.,.92); float sd=length(vWp-cameraPosition-ab*tt); if(uEye.y>-50.) keep=min(keep,smoothstep(1.35,1.75,sd)); if(keep<1.){ float b=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(b>=keep) discard; }';
const seeThrough = (m) => { m.onBeforeCompile = (s) => { s.uniforms.uEye = U.uEye; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', 'vec4 wq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwq=instanceMatrix*wq;\n#endif\nvWp=(modelMatrix*wq).xyz;\n#include <project_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec3 uEye;').replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + SEE); }; m.customProgramCacheKey = () => 'see'; return m; };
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
    const pos = [], t = [], r = rng(5), idx = [];
    for (let b = 0; b < 6; b++) {
      const a = r() * TAU, d = b ? 0.07 + r() * 0.17 : 0, x = Math.cos(a) * d, z = Math.sin(a) * d, f = r() * TAU, w = 0.03 + r() * 0.012, h = 0.26 + r() * 0.24, l = 0.07 + r() * 0.13, n = pos.length / 3;
      const cx = Math.cos(f), cz = Math.sin(f), P = (s, k) => { pos.push(x + cx * w * s - cz * l * k * k, h * k, z + cz * w * s + cx * l * k * k); t.push(k); };
      P(-1, 0); P(1, 0); P(-0.72, 0.5); P(0.72, 0.5); P(0, 1);
      idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3, n + 2, n + 3, n + 4);
    }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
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
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.66,1.2,vT); diffuseColor.rgb+=vec3(.16,.17,.03)*vG*vT;')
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
    const S = Grass.S, key = cx + '_' + cz, old = this.cells.get(key), r = rng(cx * 733 + cz * 91 + 7), c = new THREE.Color(), T = [], step = 0.31;
    for (let x = 0; x < S; x += step) for (let z = 0; z < S; z += step) {
      const px = x0 + x + r() * step, pz = z0 + z + r() * step, k = r(), s = r(), yaw = r(), v = r(), g = grassy(px, pz);
      if (g < k * 0.9 + 0.05) continue;
      T.push([px, pz, (0.62 + s * 0.6) * (0.45 + 0.55 * g), yaw * TAU, v]);
    }
    if (old) { this.group.remove(old); old.dispose(); this.cells.delete(key); }
    if (!T.length) return;
    for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[T[i], T[j]] = [T[j], T[i]]; }
    const m = new THREE.InstancedMesh(this.geo.clone(), this.mat, T.length), b = new Float32Array(T.length), was = old?.userData.births;
    let maxY = 0; const cy = heightAt(x0 + S / 2, z0 + S / 2);
    T.forEach(([x, z, s, a, v], i) => {
      const y = heightAt(x, z); maxY = Math.max(maxY, Math.abs(y - cy));
      M.compose(V.set(x, y - 0.02, z), Q.setFromAxisAngle(V2.set(0, 1, 0), a), new THREE.Vector3(s, s * (0.8 + v * 0.5), s)); m.setMatrixAt(i, M);
      groundColor(x, z, y, slopeAt(x, z), c); c.offsetHSL((v - 0.5) * 0.025, 0.04, (v - 0.5) * 0.05); m.setColorAt(i, c); b[i] = birth + v * 1.5;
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
  lod(cam) { for (const m of this.cells.values()) { const d = Math.hypot(m.userData.cx - cam.x, m.userData.cz - cam.z); m.count = Math.floor(m.userData.full * this.q * clamp(1.25 - d / 42, 0.12, 1)); } }
}

/* ---------- 樹 ---------- */
function leafTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = rng(kind === 'pine' ? 3 : 9);
  g.translate(64, 64);
  const n = kind === 'pine' ? 34 : kind === 'petal' ? 26 : 22;
  for (let i = 0; i < n; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 44, L = 190 + r() * 65 | 0; g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(a + (r() - 0.5) * 1.4); g.fillStyle = `rgb(${L},${L},${L})`; g.beginPath();
    if (kind === 'pine') g.ellipse(0, 0, 21, 3.4, 0, 0, TAU);
    else if (kind === 'petal') for (let p = 0; p < 5; p++) { const q = p / 5 * TAU; g.moveTo(0, 0); g.ellipse(Math.cos(q) * 7, Math.sin(q) * 7, 7, 5.4, q, 0, TAU); }
    else { g.moveTo(-17, 0); g.quadraticCurveTo(0, -13, 17, 0); g.quadraticCurveTo(0, 13, -17, 0); }
    g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const TX = {};
export const leafMap = (kind, name) => (name === 'palm' ? null : (TX[kind] ||= leafTex(kind)));
const TURN = { oak: [1, 1], amber: [0.55, 0], sakura: [0.75, 0], ginkgo: [0, 0], palm: [0, 0], pine: [0, 0], star: [0, 0] }; // 秋天變色、春天開花
function leafMat(kind, name = 'oak') {
  const map = (TX[kind] ||= leafTex(kind)), m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, windU(), seasU(), { uTurn: { value: new THREE.Vector2(...TURN[name]) }, uGlow: { value: name === 'star' ? 1 : 0 }, uNight: U.uNight, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uEye: U.uEye });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform vec2 uTurn;${WIND}${SEAS}`)
      .replace('#include <project_vertex>', `vec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); vec3 o=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float hh=max(wp.y-o.y,0.);
        { vec3 ss=seas(o.xz); float h=fract(sin(dot(o.xz,vec2(12.9,78.2)))*437.5), l=dot(vColor,vec3(.3,.6,.1)); vColor=mix(vColor,mix(vec3(1.75,.72,.10),vec3(1.7,.32,.10),h)*(l*1.2+.12),ss.y*uTurn.x*.9); vColor=mix(vColor,vec3(1.2,.66,.80)*(l*1.2+.34),ss.x*uTurn.y*step(.45,h)*.92); vColor=mix(vColor,vec3(.80,.87,.97),ss.z*smoothstep(-.1,.75,normal.y)*.86); }
        vec2 wd=wind(o); wp.xz+=wd*hh*.035; wp.xyz+=sin(uTime*3.+wp.zxy*3.1)*.03*uWind;
        float sk=step(length(o.xz-uShake.xz),.6)*uShake.w; wp.x+=sin(uTime*34.+wp.y*2.)*.13*sk*min(hh*.4,1.); wp.y+=sin(uTime*41.+wp.x*3.)*.05*sk; vWp=wp.xyz;
        vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`).replace('#include <worldpos_vertex>', 'vec4 worldPosition=wp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; uniform vec3 uSunDir,uSunCol,uEye; uniform float uGlow,uNight,uTime;${GLSL_NOISE}`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${SEE}`)
      .replace('#include <emissivemap_fragment>', 'vec3 vd=normalize(cameraPosition-vWp); totalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(-vd,uSunDir),0.),3.)*.35; totalEmissiveRadiance+=diffuseColor.rgb*uGlow*(.12+uNight*(1.1+.5*sin(uTime*1.6+vWp.x*2.+vWp.y*3.)));');
  };
  return m;
}
/* blobs: [x,y,z,rx,ry,rz,張數]；葉片法線取自球心 → 蓬鬆的整體受光 */
function foliage(blobs, size, seed, cols) {
  const r = rng(seed), pos = [], nor = [], uv = [], col = [], idx = [], c0 = new THREE.Color(cols[0]), c1 = new THREE.Color(cols[1]), c = new THREE.Color();
  const top = Math.max(...blobs.map((b) => b[1] + b[4])), bot = Math.min(...blobs.map((b) => b[1] - b[4]));
  for (const [x, y, z, rx, ry, rz, n] of blobs) for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u), nx = s * Math.cos(a), ny = u, nz = s * Math.sin(a), k = 0.78 + r() * 0.24;
    const px = x + nx * rx * k, py = y + ny * ry * k, pz = z + nz * rz * k, z2 = size * (0.75 + r() * 0.5), b = pos.length / 3;
    Q.setFromUnitVectors(V.set(0, 0, 1), V2.set(nx + (r() - 0.5) * 1.1, ny + (r() - 0.5) * 1.1, nz + (r() - 0.5) * 1.1).normalize());
    const lx = V.set(1, 0, 0).applyQuaternion(Q).clone(), ly = V.set(0, 1, 0).applyQuaternion(Q).clone(), ro = r() * TAU, co = Math.cos(ro), si = Math.sin(ro);
    const g = (py - bot) / (top - bot); c.copy(c0).lerp(c1, clamp(g * 0.85 + (r() - 0.5) * 0.35)).multiplyScalar(0.72 + 0.34 * smooth(0, 0.55, g));
    for (const [h, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const A = (h * co - v * si) * z2 / 2, B = (h * si + v * co) * z2 / 2; pos.push(px + lx.x * A + ly.x * B, py + lx.y * A + ly.y * B, pz + lx.z * A + ly.z * B);
      V2.set(nx * 0.9, ny * 0.75 + 0.35, nz * 0.9).normalize(); nor.push(V2.x, V2.y, V2.z); uv.push(h * 0.5 + 0.5, v * 0.5 + 0.5); col.push(c.r, c.g, c.b);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
function branch(pts, r0, r1, seg = 8, rad = 8) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, 1, rad), p = g.attributes.position, path = g.parameters.path, c = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { path.getPointAt(i / seg, c); const k = lerp(r0, r1, i / seg) * (i === 0 ? 1.45 : 1); for (let j = 0; j <= rad; j++) { const q = i * (rad + 1) + j; const w = 1 + Math.sin(j * 2.4 + i) * 0.07; p.setXYZ(q, c.x + (p.getX(q) - c.x) * k * w, c.y + (p.getY(q) - c.y) * k * w, c.z + (p.getZ(q) - c.z) * k * w); } }
  g.computeVertexNormals(); return g;
}
function palmLeaves() {
  const pos = [], col = [], idx = [], a = new THREE.Color('#4f9a3c'), b = new THREE.Color('#a8cf57'), c = new THREE.Color(), r = rng(4);
  for (let f = 0; f < 11; f++) {
    const yaw = f / 11 * TAU + r() * 0.3, up = f % 2 ? 0.55 : 0.2, L = 2.1 + r() * 0.4, P = (t) => [Math.cos(yaw) * L * t * (1 - 0.12 * t), 3.55 + up * Math.sin(t * 2.2) * 1.1 - t * t * 1.25, Math.sin(yaw) * L * t * (1 - 0.12 * t)];
    for (let i = 0; i < 15; i++) for (const s of [-1, 1]) {
      const t = 0.06 + i / 15 * 0.92, p = P(t), q = P(Math.min(1, t + 0.09)), w = 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.16)) + 0.08, n = pos.length / 3, tx = -Math.sin(yaw) * s, tz = Math.cos(yaw) * s;
      pos.push(...p, ...q, q[0] + tx * w + Math.cos(yaw) * 0.22, q[1] - w * 0.36, q[2] + tz * w + Math.sin(yaw) * 0.22); c.copy(a).lerp(b, r() * 0.6 + t * 0.3); for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); s > 0 ? idx.push(n, n + 1, n + 2) : idx.push(n, n + 2, n + 1);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2).fill(0.5), 2)); g.setIndex(idx); return g;
}
const SPECIES = () => ({
  oak: { leaf: foliage([[0, 2.75, 0, 1.35, 1.0, 1.35, 88], [0.95, 2.25, 0.35, 0.85, 0.7, 0.85, 42], [-0.9, 2.35, -0.25, 0.9, 0.72, 0.9, 42], [0.1, 3.45, -0.1, 0.9, 0.7, 0.9, 40]], 0.95, 11, ['#4d8c37', '#a9d058']), wood: mergeGeometries([branch([[0, -0.2, 0], [0.06, 0.8, 0.03], [-0.03, 1.6, 0], [0, 2.7, 0]], 0.27, 0.1), branch([[0, 1.2, 0], [0.4, 1.7, 0.15], [0.9, 2.2, 0.3]], 0.12, 0.05, 5, 6), branch([[0, 1.4, 0], [-0.4, 1.9, -0.1], [-0.85, 2.3, -0.25]], 0.11, 0.05, 5, 6)]), kind: 'leaf', bark: '#8a6248', r: 0.42, fruit: [[0.95, 1.72, 0.95], [-0.75, 1.75, 0.85], [0.15, 1.7, -1.25]] },
  amber: { leaf: foliage([[0, 2.6, 0, 1.15, 1.05, 1.15, 86], [0.6, 3.3, 0.2, 0.75, 0.7, 0.75, 36], [-0.6, 2.95, -0.3, 0.8, 0.7, 0.8, 36]], 0.9, 21, ['#d2702f', '#ffc861']), wood: branch([[0, -0.2, 0], [-0.08, 0.8, 0], [0.06, 1.7, 0.05], [0, 3, 0]], 0.22, 0.08), kind: 'leaf', bark: '#75543f', r: 0.38 },
  pine: { leaf: foliage([[0, 1.5, 0, 1.25, 0.45, 1.25, 66], [0, 2.3, 0, 1.0, 0.45, 1.0, 52], [0, 3.05, 0, 0.74, 0.42, 0.74, 40], [0, 3.75, 0, 0.42, 0.45, 0.42, 26]], 0.86, 31, ['#2c6b4c', '#6fae6a']), wood: branch([[0, -0.2, 0], [0, 1.4, 0], [0, 3.6, 0]], 0.2, 0.05), kind: 'pine', bark: '#6b4a3a', r: 0.36 },
  sakura: { leaf: foliage([[0.2, 2.65, 0, 1.4, 0.85, 1.4, 84], [1.15, 2.2, 0.3, 0.8, 0.58, 0.8, 40], [-1.05, 2.4, -0.2, 0.95, 0.65, 0.95, 46], [0, 3.3, 0, 0.9, 0.6, 0.9, 36]], 0.9, 41, ['#f08fb4', '#ffe3ec']), wood: mergeGeometries([branch([[0, -0.2, 0], [0.12, 0.7, 0], [-0.08, 1.4, 0.05], [0.2, 2.6, 0]], 0.25, 0.09), branch([[-0.04, 1.2, 0], [-0.5, 1.7, -0.1], [-1, 2.3, -0.2]], 0.13, 0.05, 5, 6), branch([[0, 1.4, 0], [0.5, 1.7, 0.1], [1.1, 2.15, 0.3]], 0.12, 0.05, 5, 6)]), kind: 'petal', bark: '#6d4b4a', r: 0.4 },
  ginkgo: { leaf: foliage([[0, 2.2, 0, 1.05, 0.95, 1.05, 74], [0.15, 3.1, 0, 0.82, 0.8, 0.82, 50], [-0.05, 3.9, 0.05, 0.5, 0.6, 0.5, 30]], 0.84, 51, ['#e0a51e', '#ffe978']), wood: branch([[0, -0.2, 0], [0.05, 0.9, 0], [-0.04, 2, 0.02], [0, 3.6, 0]], 0.22, 0.06), kind: 'petal', bark: '#7d6650', r: 0.38 },
  star: { leaf: foliage([[0, 2.7, 0, 1.3, 0.9, 1.3, 80], [0.95, 2.2, 0.3, 0.75, 0.6, 0.75, 38], [-0.9, 2.35, -0.2, 0.8, 0.62, 0.8, 38], [0, 3.4, 0, 0.8, 0.6, 0.8, 34]], 0.88, 61, ['#4b57c8', '#b9e6ff']), wood: mergeGeometries([branch([[0, -0.2, 0], [-0.1, 0.8, 0], [0.08, 1.6, 0.05], [0, 2.7, 0]], 0.25, 0.09), branch([[0, 1.3, 0], [0.5, 1.7, 0.1], [0.95, 2.15, 0.3]], 0.12, 0.05, 5, 6), branch([[0, 1.2, 0], [-0.45, 1.75, -0.1], [-0.9, 2.3, -0.2]], 0.12, 0.05, 5, 6)]), kind: 'petal', bark: '#59507e', r: 0.4 },
  palm: { leaf: palmLeaves(), wood: branch([[0, -0.2, 0], [0.12, 1, 0], [0.2, 2.2, 0], [0, 3.55, 0]], 0.2, 0.11, 12, 8), kind: 'plain', bark: '#b08a62', r: 0.32 },
});
const PLAN = { home: [['oak', 5, 0.7, 0.84]], forest: [['oak', 4, 0.4, 0.82], ['pine', 8, 0.45, 0.85], ['amber', 3, 0.35, 0.75]], beach: [['palm', 6, 0.5, 0.86]], high: [['pine', 6, 0.55, 0.82], ['amber', 3, 0.45, 0.75]], bloom: [['sakura', 8, 0.4, 0.82]], meadow: [['oak', 2, 0.5, 0.8]], sand: [['palm', 3, 0.5, 0.82]], hill: [['pine', 3, 0.5, 0.8]], flower: [['sakura', 3, 0.5, 0.8]], dande: [['oak', 4, 0.5, 0.8], ['ginkgo', 2, 0.3, 0.6]], crescent: [['palm', 7, 0.45, 0.86]], maple: [['amber', 9, 0.35, 0.84], ['ginkgo', 2, 0.3, 0.7]], spruce: [['pine', 11, 0.4, 0.84]], atoll: [['palm', 3, 0.6, 0.86], ['star', 4, 0.25, 0.7]] };

export class Flora {
  constructor(scene) { this.scene = scene; this.sp = SPECIES(); this.trees = []; this.rocks = []; this.extra = []; this.meshes = []; this.woodMats = {}; this.flowerSpots = []; this.group = new THREE.Group(); scene.add(this.group); }
  /* 被移走的樹：gone 是真的移走，hide 是擺藍圖時暫時收起來 */
  static key(t) { return t.x.toFixed(1) + ',' + t.z.toFixed(1); }
  all() { return [...this.trees, ...this.rocks]; }
  redraw(l) { for (const m of this.meshes) if (m.list.some((t) => l.includes(t))) m.set(1); }
  under(b, size, gap) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return this.all().filter((t) => { if (t.gone) return false; const dx = t.x - b.x, dz = t.z - b.z, u = Math.max(0, Math.abs(dx * c - dz * s) - size[0]), v = Math.max(0, Math.abs(dx * s + dz * c) - size[1]); return Math.hypot(u, v) < t.r + gap; }); }
  preview(l) { const old = this.pv || []; if (old.length === l.length && old.every((t) => l.includes(t))) return; old.forEach((t) => { t.hide = false; }); l.forEach((t) => { t.hide = true; }); this.pv = l; this.redraw([...old, ...l]); }
  remove(l) { l.forEach((t) => { t.gone = true; t.hide = false; }); this.redraw(l); }
  restore() { const l = this.all().filter((t) => t.gone && !t.planted); l.forEach((t) => { t.gone = false; }); this.redraw(l); return l.length; }
  free(x, z, d) { return this.trees.every((t) => t.gone || Math.hypot(t.x - x, t.z - z) > d + t.r) && this.rocks.every((t) => t.gone || Math.hypot(t.x - x, t.z - z) > d + t.r); }
  /* 自然長出來的位置不受移走或自己種的樹影響，重開才會一樣 */
  spare(x, z, d) { return [...this.trees, ...this.rocks].every((t) => t.planted || Math.hypot(t.x - x, t.z - z) > d + t.r); }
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
    const wm = (this.woodMats[sp.bark] ||= seeThrough(new THREE.MeshStandardMaterial({ color: sp.bark, roughness: 0.95 }))), lm = (sp.mat ||= name === 'palm' ? Object.assign(leafMat('leaf', 'palm'), { map: null, alphaTest: 0 }) : leafMat(sp.kind, name));
    const wood = new THREE.InstancedMesh(sp.wood, wm, list.length), leaf = new THREE.InstancedMesh(sp.leaf, lm, list.length);
    if (name !== 'palm') leaf.customDepthMaterial = (sp.depth ||= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lm.map, alphaTest: 0.45, side: THREE.DoubleSide }));
    wood.castShadow = leaf.castShadow = leaf.receiveShadow = wood.receiveShadow = true;
    const set = (g) => { list.forEach((t, i) => { const y = heightAt(t.x, t.z), s = t.gone || t.hide ? 1e-4 : t.s * g; t.y = y; M.compose(V.set(t.x, y, t.z), Q.setFromAxisAngle(V2.set(0, 1, 0), t.rot), new THREE.Vector3(s, s, s)); wood.setMatrixAt(i, M); leaf.setMatrixAt(i, M); }); wood.instanceMatrix.needsUpdate = leaf.instanceMatrix.needsUpdate = true; wood.computeBoundingSphere(); leaf.computeBoundingSphere(); };
    set(1); group.add(wood, leaf); this.meshes.push({ set, list });
    if (sp.fruit) {
      const f = new THREE.InstancedMesh(new THREE.SphereGeometry(0.125, 12, 10).scale(1, 0.92, 1), new THREE.MeshStandardMaterial({ color: '#ec4a3c', roughness: 0.32 }), list.length * 3); f.castShadow = true; f.frustumCulled = false;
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
    const cols = { home: ['#ffffff', '#ffd9e6', '#ffe98a'], forest: ['#b9a2f2', '#ffffff'], beach: ['#ffb199', '#fff1c9'], high: ['#8fb7ff', '#e6ecff', '#ffd9f0'], bloom: ['#ff9dc0', '#ffffff', '#ffc9da'], meadow: ['#ffffff', '#ffe98a', '#ffc9da'], sand: ['#ffb199'], hill: ['#8fb7ff', '#ffffff'], flower: ['#ff9dc0', '#ffd257', '#b9a2f2', '#ff8a73'], dande: ['#ffe36a', '#ffffff', '#fff4b8'], crescent: ['#ffb199', '#fff1c9'], maple: ['#ffb36a', '#ffe98a'], spruce: ['#8fb7ff', '#ffffff'], atoll: ['#b9a2f2', '#bfe6ff', '#ffffff'] }[reg.kind || reg.id], pts = [];
    for (let c = 0; c < reg.r * (reg.kind === 'flower' || reg.kind === 'dande' ? 6 : 1.5); c++) { const a = r() * TAU, d = reg.r * Math.sqrt(r()) * 0.86, x = reg.x + Math.cos(a) * d, z = reg.z + Math.sin(a) * d, k = cols[Math.floor(r() * cols.length)], n = 3 + r() * 7; for (let i = 0; i < n; i++) { const fx = x + (r() - 0.5) * 1.7, fz = z + (r() - 0.5) * 1.7; if (grassy(fx, fz) > 0.8 && !blocked(fx, fz, 0.2)) pts.push([fx, fz, 0.8 + r() * 0.6, r() * TAU, k]); } }
    if (!pts.length) return; const m = new THREE.InstancedMesh(this.flGeo, this.flMat, pts.length), col = new THREE.Color(); m.receiveShadow = true;
    pts.forEach((p, i) => m.setColorAt(i, col.set(p[4])));
    const set = (g = 1) => { pts.forEach(([x, z, s, a], i) => { s *= g; M.compose(V.set(x, heightAt(x, z), z), Q.setFromEuler(E.set(0.12, a, 0.08)), new THREE.Vector3(s, s, s)); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }; set(); group.add(m); this.meshes.push({ set, list: [] });
    // 蓋房子時把底下的花收起來
    this.flowerSpots.push({ hide: (x, z, w) => { pts.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - z) < w) { M.makeScale(0, 0, 0); m.setMatrixAt(i, M); p[2] = 0; } }); m.instanceMatrix.needsUpdate = true; } });
  }
}
