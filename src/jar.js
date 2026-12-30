import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { clamp, damp, tween, TAU, U, GLSL_NOISE, rng, wait } from './util.js';
import { starGeo } from './shapes.js';
import { S, KINDS, TIERS, mergeStars, jarCap } from './state.js';
import { sfx } from './audio.js';
import { jarTrim, stopper, GLASS, jarStage } from './jartrim.js';

const R = [0.315, 0.375, 0.445, 0.53, 0.64], WALL = 1.5, NECK = 0.98;
export const PROFILE_OUT = [[0, 0], [1.32, 0], [1.52, 0.05], [1.64, 0.2], [1.66, 0.45], [1.66, 2.95], [1.6, 3.2], [1.42, 3.45], [1.2, 3.62], [1.12, 3.75], [1.12, 4.0], [1.17, 4.06], [1.19, 4.14], [1.16, 4.22], [1.08, 4.25]];
const PROFILE_IN = [[1.02, 4.22], [0.99, 4.1], [0.99, 3.74], [1.08, 3.56], [1.32, 3.36], [1.48, 3.13], [1.53, 2.9], [1.53, 0.5], [1.48, 0.33], [1.32, 0.24], [0, 0.2]];
const smoothPts = (p) => { const o = []; for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < 4; k++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], t = k / 4, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); o.push(new THREE.Vector2(Math.max(0, f(0)), f(1))); } o.push(new THREE.Vector2(...p[p.length - 1])); return o; };
const jg = {}; export const jarGeo = (t = 1) => (jg[t === 4 ? 4 : 1] ||= t === 4 ? (() => { const g = new THREE.LatheGeometry([...PROFILE_OUT, ...PROFILE_IN].map((p) => new THREE.Vector2(...p)), 14).toNonIndexed(); g.computeVertexNormals(); return g; })() : new THREE.LatheGeometry([...smoothPts(PROFILE_OUT), ...smoothPts(PROFILE_IN)], 96));

/* 玻璃星星：中間透光、邊緣深、底下有聚光、左上有窗光。瓶身本身會折射，所以星星用不透明材質算出玻璃的樣子，才能疊在瓶子裡 */
const glassM = (extra = '', o = {}, em = '.36') => {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; uniform float uTime;${GLSL_NOISE}`).replace('#include <emissivemap_fragment>', `
      vec3 gV=normalize(vViewPosition); float nv=clamp(dot(normal,gV),0.,1.), e=1.-nv; vec3 tint=diffuseColor.rgb; float rr=length(vO.xy);
      ${extra}
      vec3 deep=tint*tint*.8, lite=mix(tint,vec3(1.),.26); vec3 gl=mix(lite,deep,smoothstep(.12,.72,e)*.85); gl=mix(gl,vec3(1.),pow(e,3.2)*.6);
      vec3 rf=refract(-gV,normal,.7); gl+=lite*smoothstep(.12,.62,-normal.y-rf.y*.5)*.42; float bb=smoothstep(.80,.86,vn(vO.xy*62.+normal.xy*2.)); gl+=bb*.3*nv;
      vec2 wn=normal.xy-vec2(-.36,.44); float wl=smoothstep(.17,.10,length(wn*vec2(1.,1.7)))+.55*smoothstep(.07,.03,length(normal.xy-vec2(-.62,.22))); gl+=wl*.75;
      diffuseColor.rgb=gl*.8; totalEmissiveRadiance+=gl*${em};`);
  }; return m;
};
export const glassStar = (c) => { const m = glassM(); m.color.set(c); return m; };
/* 光暈：永遠面向鏡頭的一圈柔光，加上會閃的細十字光芒 */
export function halos(n, s = 1) {
  const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uNight: U.uNight, uS: { value: s }, uK: { value: 1 } }, vertexShader: `varying vec2 v; varying vec3 c; varying float h; uniform float uS; void main(){ v=position.xy; c=instanceColor; vec4 o=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float r=length(instanceMatrix[0].xyz)*uS; h=fract(dot(instanceMatrix[0].xyz,vec3(3.1,7.7,1.3))*0.+float(gl_InstanceID)*.618); vec4 m=viewMatrix*o; m.xy+=position.xy*r; m.z+=r*.12; gl_Position=projectionMatrix*m; }`, fragmentShader: `varying vec2 v; varying vec3 c; varying float h; uniform float uTime,uNight,uK; void main(){ float l=length(v)*2.; float tw=.5+.5*sin(uTime*(1.3+h)+h*40.); float g=pow(max(0.,1.-l),2.4)*(.42+.18*tw); vec2 q=abs(v)*2.; float f=(smoothstep(.035,.0,q.x)*pow(max(0.,1.-q.y),3.)+smoothstep(.035,.0,q.y)*pow(max(0.,1.-q.x),3.))*pow(tw,6.); gl_FragColor=vec4((mix(c,vec3(1.,.95,.8),.45)*g*uK+vec3(1.,.97,.88)*f*.9)*(.62+.6*uNight),1.); }` }), n); m.setColorAt(0, new THREE.Color()); m.frustumCulled = false; m.renderOrder = 7; m.count = 0; m.userData.treatAsOpaque = true; return m;
}
/* 五階：清玻璃、糖果捲、珍珠光、金箔、極光 */
export function starMats() {
  return [
    glassM(), glassM('float sw=smoothstep(-.25,.25,sin(atan(vO.x,vO.y)*5.+rr*20.)); tint=mix(tint,vec3(1.,.98,.95),sw*.62);'),
    glassM('vec3 pr=.5+.5*cos(6.2831*(e*1.15+vec3(.0,.33,.67))+rr*3.); tint=mix(mix(tint,vec3(1.,.97,.94),.62),pr,.3);', { iridescence: 1, iridescenceIOR: 1.5 }),
    glassM('tint=mix(vec3(1.,.74,.30),tint,.1); float fk=step(.72,h31(floor(vO*34.+normal*1.4))); tint=mix(tint,vec3(1.35,1.12,.62),fk*(.45+.55*sin(uTime*2.+h31(floor(vO*34.))*30.)));', { metalness: 0.15 }, '.36'),
    glassM('float q=vn(vO.xy*4.+uTime*.35)+vn(vO.yx*7.-uTime*.25)*.5; tint=mix(vec3(.30,.96,.82),mix(vec3(.55,.5,1.),vec3(1.,.6,.88),smoothstep(.6,1.2,q)),smoothstep(.25,.85,q));', {}, '.75'),
  ];
}
let mats; export const getStarMats = () => (mats ||= starMats());
const geos = {}; export const tierGeo = (t) => (geos[t] ||= starGeo(R[t - 1], R[t - 1] * 0.52, R[t - 1] * 0.2));

/* 外殼取模型每個角的稜線，放大一點點當安全距離，星星就不會插進彼此或玻璃 */
const hulls = {}, hullPts = (t) => (hulls[t] ||= (() => { const P = tierGeo(t).attributes.position, o = [], k = 1.035; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = (Math.atan2(x, y) + TAU) % (TAU / 5); if (Math.hypot(x, y) < 1e-4 || Math.min(a, TAU / 5 - a) < 0.09) o.push(x * k, y * k, z * k); } return new Float32Array(o); })());
/* 瓶子的內壁：瓶底、瓶身、瓶肩、瓶口 */
const walls = (W, body) => {
  W.createCollider(RAPIER.ColliderDesc.cylinder(0.15, 1.6).setTranslation(0, 0.08, 0).setFriction(0.5), body);
  const ring = (y0, r0, y1, r1, n = 30) => { const h = Math.hypot(y1 - y0, r1 - r0) / 2, sl = Math.atan2(r1 - r0, y1 - y0), T = 0.16; for (let i = 0; i < n; i++) { const a = i / n * TAU, rm = (r0 + r1) / 2 + T, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -sl)); W.createCollider(RAPIER.ColliderDesc.cuboid(T, h + 0.03, Math.max(r0, r1) * Math.tan(Math.PI / n) + 0.05).setTranslation(Math.cos(a) * rm, (y0 + y1) / 2, Math.sin(a) * rm).setRotation(q).setFriction(0.25).setRestitution(0.2), body); } };
  ring(0.2, 1.3, 0.46, WALL); ring(0.42, WALL, 2.95, WALL); ring(2.95, WALL, 3.6, NECK + 0.05); ring(3.6, NECK, 4.25, NECK);
};
const Q0 = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
/* 島上那個小瓶子也有自己的物理：星星真的掉進去、疊起來，靜止後就停止計算 */
export class MiniJar {
  constructor() { this.items = new Map(); this.list = []; RAPIER.init().then(() => { const W = this.world = new RAPIER.World({ x: 0, y: -13, z: 0 }); W.timestep = 1 / 60; W.numSolverIterations = 8; walls(W, W.createRigidBody(RAPIER.RigidBodyDesc.fixed())); this.sync(this.list); }); }
  attach(meshes) { this.meshes = meshes; this.draw(); }
  sync(list) {
    this.list = list; if (!this.world) return; const ids = new Set(list.map((s) => s.id)); for (const [id, it] of this.items) if (!ids.has(id)) { this.world.removeRigidBody(it.b); this.items.delete(id); }
    let i = 0; const first = !this.items.size; for (const s of list) if (!this.items.has(s.id)) { const a = i * 2.4, r = (i % 5) / 5 * 0.7, b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(Math.cos(a) * r, first ? 0.8 + Math.floor(i / 4) * 0.5 : 3.2 + i * 0.5, Math.sin(a) * r).setRotation(Q0()).setLinearDamping(0.2).setAngularDamping(0.8)); this.world.createCollider(RAPIER.ColliderDesc.convexHull(hullPts(s.tier)).setFriction(0.45).setRestitution(0.15), b); this.items.set(s.id, { b, s }); i++; }
    if (i || this.items.size) this.run = 5; this.draw();
  }
  update(dt) { if (!this.world || !(this.run > 0)) return; this.run -= dt; this.acc = Math.min(0.05, (this.acc || 0) + dt); while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.world.step(); } for (const it of this.items.values()) { const p = it.b.translation(); if (p.y < 0 || p.y > 9 || Math.hypot(p.x, p.z) > 1.7) { it.b.setTranslation({ x: 0, y: 2.8, z: 0 }, true); it.b.setLinvel({ x: 0, y: 0, z: 0 }, true); } } this.draw(); }
  draw() { if (!this.meshes) return; const M = new THREE.Matrix4(), c = new THREE.Color(), n = [0, 0, 0, 0, 0], one = new THREE.Vector3(1, 1, 1); for (const { b, s } of this.items.values()) { const p = b.translation(), q = b.rotation(), m = this.meshes[s.tier - 1], i = n[s.tier - 1]++; m.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(q.x, q.y, q.z, q.w), one)); m.setColorAt(i, c.set(KINDS[s.kind]?.color || '#ffd05c')); } this.meshes.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }); }
}

export class JarView {
  constructor(engine) {
    this.en = engine; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(33, 1, 0.1, 100); this.orbit = { yaw: 0.25, pitch: 0.1, dist: 13.4 }; this.items = new Map(); this.active = false; this.jar = { rx: 0, rz: 0, tx: 0, tz: 0, y: 0, x: 0, spin: 0 }; this.sparks = []; this.poured = false; this.ray = new THREE.Raycaster();
  }
  async init() { if (this.ready) return; await RAPIER.init(); this.build(); this.ready = true; }
  build() {
    const sc = this.scene, r = this.en.r;
    // 攝影棚環境：左側大窗、右側柔光、頂燈
    const e = new THREE.Scene(); e.background = new THREE.Color('#6b5f63'); const pn = (w, h, c, i, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); e.add(m); };
    for (const y of [-1.6, 1.7]) for (const x of [-1.4, 1.4]) pn(2.5, 3, '#fff3dc', 13, [-9, 3 + y, 3 + x]); pn(2, 8, '#a9c6ff', 6, [9, 2, 2]); pn(6, 6, '#ffffff', 4, [0, 10, 0]); pn(26, 26, '#8a5c3c', 0.6, [0, -7, 0.01]); pn(8, 1.2, '#ffc58a', 6, [2, 1, -10]);
    const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(e, 0.015).texture; sc.environmentIntensity = 0.85;
    this.bg = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uTime: U.uTime, uNight: U.uNight, uFog: { value: (this.fogC = new THREE.Color()) } }, vertexShader: 'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec3 d; uniform float uTime,uNight; uniform vec3 uFog;${GLSL_NOISE}
      void main(){ vec2 q=vec2(atan(d.x,-d.z),d.y); vec3 day=mix(vec3(.93,.78,.62),vec3(.52,.72,.82),smoothstep(-.05,.42,q.y)); vec3 ni=mix(vec3(.18,.13,.22),vec3(.05,.08,.2),smoothstep(-.05,.4,q.y)); vec3 c=mix(day,ni,uNight); c=mix(c,c*vec3(.55,.8,.62),smoothstep(.16,.02,q.y+vn(q*3.)*.12)*.6);
        for(int i=0;i<3;i++){ float s=5.+float(i)*3.; vec2 p=q*s+float(i)*4.3; vec2 id=floor(p); vec2 f=fract(p)-.5; float h=h21(id+float(i)*7.); vec2 o=(vec2(h21(id+2.),h21(id+5.))-.5)*.5; float l=length(f-o); float rr=.13+.2*h; float disc=smoothstep(rr,rr-.05,l)*(.6+.5*smoothstep(rr-.12,rr,l)); vec3 cc=mix(vec3(1.,.8,.45),mix(vec3(1.,.62,.6),vec3(.6,.85,1.),h21(id+9.)),h21(id+4.)); c+=cc*disc*step(.6,h)*mix(.13,.34,uNight)*(.75+.25*sin(uTime*.7+h*30.))*smoothstep(-.12,.1,q.y); }
        c=mix(uFog,c,smoothstep(-.02,.3,q.y)); gl_FragColor=vec4(c,1.); }` })); sc.add(this.bg);
    const table = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#a87a56', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 })); table.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vT;${GLSL_NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\nfloat pl=floor(vT.y/1.35); vec2 g=vec2(vT.x*.55+h21(vec2(pl))*30.,vT.y*5.); float w=vn(g+vn(g*.5)*2.2); float ring=.5+.5*sin(w*16.+vT.y*3.); diffuseColor.rgb*=.72+.26*ring+.16*vn(vec2(vT.x*2.,vT.y*46.)); diffuseColor.rgb*=.86+.24*h21(vec2(pl,3.)); float ed=abs(fract(vT.y/1.35)-.5); diffuseColor.rgb*=1.-.62*smoothstep(.485,.497,ed);`); }; table.receiveShadow = true; sc.add(table); this.tableM = table.material;
    const key = this.key = new THREE.DirectionalLight('#ffe9c8', 2.6); key.position.set(-6, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 7, bottom: -4, far: 30 }); key.shadow.radius = 5; key.shadow.normalBias = 0.03; sc.add(key); this.glow = new THREE.PointLight('#ffca70', 0, 9, 1.6); sc.add(this.glow);
    sc.fog = new THREE.Fog(0xffffff, 15, 34); this.root = new THREE.Group(); sc.add(this.root);
    this.glass = new THREE.Mesh(jarGeo(), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, transmission: 1, thickness: 0.62, ior: 1.5, attenuationColor: new THREE.Color('#d6efe6'), attenuationDistance: 5, envMapIntensity: 2.1, specularIntensity: 1, depthWrite: false, side: THREE.FrontSide })); this.glass.material.onBeforeCompile = (q) => { q.fragmentShader = q.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(.12));'); }; /* 瓶裡的燈不要在內壁照出一個小白方塊 */ this.root.add(this.glass); this.trimG = new THREE.Group(); this.root.add(this.trimG); this.innG = new THREE.Group(); this.root.add(this.innG); this.outG = new THREE.Group(); sc.add(this.outG);
    // 內壁反光＋掠射角的玻璃綠邊，厚度感靠這層
    const rim = this.rim = new THREE.Mesh(this.glass.geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNight: U.uNight }, vertexShader: 'varying vec3 n,v,p; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-m.xyz; p=position; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying vec3 n,v,p; uniform float uNight; void main(){ float f=1.-abs(dot(normalize(n),normalize(v))); float e=pow(f,3.2); float base=smoothstep(.34,.02,p.y); vec3 c=mix(vec3(.42,.66,.60),vec3(.96,1.,.98),pow(f,9.)); float a=e*.34+base*.13*(.4+f)+smoothstep(3.95,4.2,p.y)*e*.25; gl_FragColor=vec4(c*mix(1.,.5,uNight),a); }' })); rim.renderOrder = 6; this.root.add(rim);
    const caustic = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uA: { value: 0.3 } }, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 v; uniform float uA;${GLSL_NOISE} void main(){ float r=length(v*vec2(1.,1.25)); float a=vn(v*13.),b=vn(v*17.+4.); float c=pow(1.-abs(a-b),12.)+smoothstep(.05,.0,abs(r-.30+.04*a))*.9; gl_FragColor=vec4(vec3(1.,.86,.62)*c*smoothstep(.5,.22,r)*uA,1.); }` })); caustic.position.set(1.9, 0.012, -1.3); caustic.rotation.y = 0.65; sc.add(caustic); this.caustic = caustic;
    // 麻繩與吊牌
    const tw = new THREE.MeshStandardMaterial({ color: '#cfae7c', roughness: 1 }); 
    const tc = document.createElement('canvas'); tc.width = 256; tc.height = 340; this.tagC = tc; this.tagT = new THREE.CanvasTexture(tc); this.tagT.colorSpace = THREE.SRGBColorSpace; const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.95), new THREE.MeshStandardMaterial({ map: this.tagT, emissiveMap: this.tagT, emissive: '#ffffff', emissiveIntensity: 0.32, roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5 })); tag.position.set(0.72, 3.2, 1.62); tag.rotation.set(-0.1, 0.32, 0.12); tag.castShadow = true; this.root.add(tag); const st = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.6, 3.85, 0.98), new THREE.Vector3(0.68, 3.78, 1.42), new THREE.Vector3(0.68, 3.58, 1.66)]), 12, 0.018, 6), tw); this.root.add(st);
    // 木塞放在旁邊
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 0.92, 0.75, 48, 1), new THREE.MeshStandardMaterial({ color: '#c69a66', roughness: 0.95 })); cork.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vT;${GLSL_NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\nfloat n=vn(vT.xz*9.+vT.y*7.); diffuseColor.rgb*=.75+.4*n; diffuseColor.rgb*=1.-.55*smoothstep(.72,.85,vn(vT.xz*15.-vT.y*21.));'); }; this.corkM = cork.material; this.lid = new THREE.Group(); this.lid.position.set(-3.5, 0.375, 0.5); sc.add(this.lid); this.dress();
    this.meshes = [1, 2, 3, 4, 5].map((t) => { const m = new THREE.InstancedMesh(tierGeo(t), getStarMats()[t - 1], 90); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); m.userData.ids = []; sc.add(m); return m; });
    this.halo = halos(100, 3.3); sc.add(this.halo); this.sparkM = new THREE.InstancedMesh(starGeo(0.07), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.1) }), 90); this.sparkM.count = 0; this.sparkM.frustumCulled = false; sc.add(this.sparkM);
    this.flash = new THREE.PointLight('#fff0c0', 0, 7); sc.add(this.flash);
    this.chain = this.en.chain(sc, this.cam, { bloom: 0.28, th: 1.05, ao: false }); r.transmissionResolutionScale = 1;
    sc.traverse((o) => { if (o.material && o !== table) o.material.fog = false; });
    // 物理
    const W = this.world = new RAPIER.World({ x: 0, y: -13, z: 0 }); W.timestep = 1 / 60; W.numSolverIterations = 8; const fx = W.createRigidBody(RAPIER.RigidBodyDesc.fixed()); W.createCollider(RAPIER.ColliderDesc.cuboid(12, 0.5, 12).setTranslation(0, -0.5, 0).setFriction(0.7), fx); for (const [x, z, a, b] of [[6.2, 0, 0.3, 6], [-6.2, 0, 0.3, 6], [0, -4, 7, 0.3], [0, 4.4, 7, 0.3]]) W.createCollider(RAPIER.ColliderDesc.cuboid(a, 4, b).setTranslation(x, 4, z), fx);
    this.body = W.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); walls(W, this.body); this.lay();
  }
  /* 瓶底鋪了東西，星星就要停在上面，不能陷進去 */
  lay() { if (this.bedC) { this.world.removeCollider(this.bedC, true); this.bedC = null; } if (this.bed) this.bedC = this.world.createCollider(RAPIER.ColliderDesc.cylinder(this.bed / 2 + 0.05, 1.46).setTranslation(0, 0.18 + this.bed / 2, 0).setFriction(0.6), this.body); this.bedN = this.bed; for (const it of this.items.values()) it.b.wakeUp(); }
  tag() { const g = this.tagC.getContext('2d'); g.clearRect(0, 0, 256, 340); g.fillStyle = '#fbf0d9'; g.beginPath(); g.moveTo(60, 6); g.lineTo(196, 6); g.lineTo(250, 66); g.lineTo(250, 334); g.lineTo(6, 334); g.lineTo(6, 66); g.closePath(); g.fill(); g.strokeStyle = '#c9a66b'; g.lineWidth = 5; g.stroke(); g.fillStyle = '#8c6242'; g.beginPath(); g.arc(128, 44, 13, 0, TAU); g.fill(); g.fillStyle = '#4d3a30'; g.textAlign = 'center'; g.font = '700 44px Huninn, "Noto Sans TC", sans-serif'; g.fillText((S.name || '我').slice(0, 4) + '的', 128, 150); g.fillText('星星', 128, 208); g.font = '700 54px Huninn, sans-serif'; g.fillStyle = '#e07a3f'; g.fillText(String(S.stars.length), 128, 290); this.tagT.needsUpdate = true; }
  spawn(star, p, v) {
    const t = star.tier, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...p).setRotation(q).setCcdEnabled(true).setLinearDamping(0.12).setAngularDamping(0.5)); if (v) b.setLinvel({ x: v[0], y: v[1], z: v[2] }, true);
    const c = this.world.createCollider(RAPIER.ColliderDesc.convexHull(hullPts(t)).setDensity(1).setFriction(0.45).setRestitution(0.28), b); const it = { star, b, c, r: R[t - 1], born: 0, hot: 0 }; this.items.set(star.id, it); return it;
  }
  /* 換上這一階的瓶子 */
  dress() { const t = S.buildings.find((b) => b.type === 'jar')?.tier || 1; if (t === this.tierNow) return; this.tierNow = t; this.glass.geometry = this.rim.geometry = jarGeo(t); const m = this.glass.material, o = GLASS[t - 1]; m.attenuationColor.set(o.attenuationColor || '#d6efe6'); m.iridescence = o.iridescence || 0; m.needsUpdate = true; for (const g of [this.trimG, this.lid, this.innG, this.outG]) g.traverse((q) => q.userData.own && q.geometry.dispose()); this.trimG.clear(); this.trimG.add(this.trim = jarTrim(t)); this.lid.clear(); this.lid.add(stopper(t, this.corkM)); const q = this.stage = jarStage(t); this.innG.clear(); this.innG.add(q.inn); this.outG.clear(); this.outG.add(q.out); this.tableM.color.set(q.table); this.bed = q.bed; this.scene.traverse((q) => { if (q.material && q.parent !== this.scene) q.material.fog = false; }); }
  enter() {
    this.active = true; this.poured = false; Object.assign(this.jar, { rx: 0, rz: 0, tx: 0, tz: 0, x: 0, y: 0, tx0: 0 }); this.pourK = 0; this.pourT = 0; this.held = null; this.dress(); if (this.bedN !== this.bed) this.lay(); this.sync(); this.tag(); this.last = null; this.settle = 0;
  }
  exit() { this.active = false; this.held = null; }
  sync() { // 讓瓶內與存檔一致
    const vis = S.stars.slice(0, jarCap()), ids = new Set(vis.map((s) => s.id)); for (const [id, it] of this.items) if (!ids.has(id)) { this.world.removeRigidBody(it.b); this.items.delete(id); }
    let i = 0; for (const s of vis) if (!this.items.has(s.id)) { const a = i * 2.4, rr = (i % 7) / 7 * 0.7; this.spawn(s, [Math.cos(a) * rr, 1.1 + Math.floor(i / 5) * 0.62, Math.sin(a) * rr]); if (this.items.get(s.id).b.translation().y > 3.2) this.items.get(s.id).b.setTranslation({ x: Math.cos(a) * rr, y: 3 + (i % 9) * 0.12, z: Math.sin(a) * rr }, true); i++; }
  }
  ndc(e) { return new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); }
  hit(e) { this.ray.setFromCamera(this.ndc(e), this.cam); let best = null; for (const it of this.items.values()) { const p = it.b.translation(), v = new THREE.Vector3(p.x, p.y, p.z), d = this.ray.ray.distanceToPoint(v); if (d < it.r * 1.05) { const z = v.distanceTo(this.cam.position); if (!best || z < best.z) best = { it, z }; } } return best?.it; }
  down(e) { const it = this.hit(e); this.ptr = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, it }; if (it) { this.grab(it); } }
  grab(it) { this.held = it; it.b.setGravityScale(0, true); const n = this.cam.getWorldDirection(new THREE.Vector3()), p = it.b.translation(); this.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(p.x, p.y, p.z)); this.target = new THREE.Vector3(p.x, p.y, p.z); sfx('pick', it.star.tier); }
  move(e) {
    const p = this.ptr; if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
    if (this.held) { this.ray.setFromCamera(this.ndc(e), this.cam); const h = this.ray.ray.intersectPlane(this.plane, new THREE.Vector3()); if (h) { h.y = Math.max(h.y, 0.3); this.target.copy(h); } }
    else if (!this.pourT) { const j = this.jar; j.tz = clamp(j.tz - dx * 0.0052, -1.15, 1.15); j.tx = clamp(j.tx + dy * 0.0035, -0.6, 0.6); this.orbit.yaw -= dx * 0.0009; }
  }
  up() { const p = this.ptr; this.ptr = null; if (this.held) { this.held.b.setGravityScale(1, true); if (p && p.moved < 7 && performance.now() - p.t < 420) this.onPick?.(this.held.star); this.held = null; } if (!this.pourT) this.jar.tx = this.jar.tz = 0; }
  zoom(d) { this.orbit.dist = clamp(this.orbit.dist * (1 + d), 8.5, 18); }
  shake() { if (this.pourT) return; sfx('rattle'); const j = this.jar; tween(0.95, (k) => { const a = Math.sin(k * Math.PI * 9) * (1 - k); j.tz = a * 0.5; j.y = Math.abs(a) * 0.5; }, () => { j.tz = 0; j.y = 0; }); for (const it of this.items.values()) it.b.applyImpulse({ x: (Math.random() - 0.5) * 0.35 * it.r, y: (1.2 + Math.random() * 1.6) * it.r * 0.32, z: (Math.random() - 0.5) * 0.35 * it.r }, true); }
  pour() { this.pourT = this.pourT ? 0 : 1; if (this.pourT) sfx('rattle'); else this.recall(1.1); return !!this.pourT; }
  recall(lead, tries = 0) { if (this.pourT || !this.active || tries > 5) return; let i = 0; { for (const it of this.items.values()) { const p = it.b.translation(); const lp = this.root.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)); if (Math.hypot(lp.x, lp.z) < 1.56 && lp.y > 0 && lp.y < 4.3) continue; const from = { ...p }, d = lead + i++ * 0.1; if (it.fly) continue; it.fly = true; it.b.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); tween(0.7, (k) => { it.b.setTranslation({ x: from.x * (1 - k), y: from.y + (5.4 - from.y) * Math.sin(k * Math.PI * 0.5) + Math.sin(k * Math.PI) * 0.7, z: from.z * (1 - k) }, true); }, () => { it.fly = false; if (!this.items.has(it.star.id)) return; it.b.setBodyType(RAPIER.RigidBodyType.Dynamic, true); it.b.setLinvel({ x: 0, y: -4, z: 0 }, true); sfx('clink', i); }, d); } } if (i) wait(lead + i * 0.1 + 2, () => this.recall(0.1, tries + 1)); }
  burst(p, n = 20) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, u = Math.random() * 2 - 1, s = Math.sqrt(1 - u * u), v = 2 + Math.random() * 3; this.sparks.push({ p: p.clone(), v: new THREE.Vector3(Math.cos(a) * s * v, u * v + 1.5, Math.sin(a) * s * v), l: 0.5 + Math.random() * 0.5, m: 1, r: Math.random() * 6 }); } this.flash.position.copy(p); tween(0.6, (k) => { this.flash.intensity = 22 * (1 - k) ** 2; }); }
  merge(a, b) {
    const n = mergeStars(a.star.id, b.star.id); if (!n) return; const p = a.b.translation(), q = b.b.translation(), m = new THREE.Vector3((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2); this.held = null; for (const it of [a, b]) { this.world.removeRigidBody(it.b); this.items.delete(it.star.id); }
    const it = this.spawn(n, [m.x * 0.9, m.y + 0.1, m.z * 0.9], [0, 3, 0]); it.born = 1; for (const o of this.items.values()) if (o !== it) { const t = o.b.translation(), d = new THREE.Vector3(t.x, t.y, t.z).sub(m), l = d.length(); if (l < 1.6) { d.multiplyScalar((1.6 - l) * 0.16 * o.r / Math.max(l, 0.1)); o.b.applyImpulse({ x: d.x, y: Math.abs(d.y) + 0.02, z: d.z }, true); } }
    this.burst(m, 14 + n.tier * 7); sfx('merge', n.tier); this.sync(); this.tag(); this.onMerge?.(n);
  }
  update(dt) {
    const j = this.jar, o = this.orbit, d = Math.min(dt, 0.05); if (this.trim?.userData.ring) this.trim.userData.ring.rotation.y += d * 0.35; this.stage.tick.forEach((f) => f(U.uTime.value)); this.pourK = damp(this.pourK, this.pourT, 2.6, d); const pk = this.pourK; j.rx = damp(j.rx, j.tx, 11, d); j.rz = damp(j.rz, j.tz, 11, d);
    const tilt = Math.min(1.3, Math.hypot(j.rx, j.rz)), rz = j.rz + pk * 2.3 + (this.pourT ? Math.sin(U.uTime.value * 9) * 0.06 * pk : 0), pos = new THREE.Vector3(pk * 3.1 + Math.sin(-j.rz) * -0.4, 1.66 * Math.sin(tilt) * (1 - pk) + pk * 4.4 + j.y, 0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(j.rx * (1 - pk), 0, rz)); this.root.position.copy(pos); this.root.quaternion.copy(q);
    this.acc = (this.acc || 0) + d; let n = 0; while (this.acc >= 1 / 60 && n++ < 3) {
      this.acc -= 1 / 60; const bp = this.body.translation(), k = 0.5; this.body.setNextKinematicTranslation({ x: bp.x + (pos.x - bp.x) * k, y: bp.y + (pos.y - bp.y) * k, z: 0 }); const br = this.body.rotation(), bq = new THREE.Quaternion(br.x, br.y, br.z, br.w).slerp(q, k); this.body.setNextKinematicRotation(bq);
      if (this.held) { const b = this.held.b, t = b.translation(), v = this.target.clone().sub(new THREE.Vector3(t.x, t.y, t.z)).multiplyScalar(13).clampLength(0, 11); b.setLinvel(v, true); }
      this.world.step(); const s = this.body.translation(), sr = this.body.rotation(); this.root.position.set(s.x, s.y, s.z); this.root.quaternion.set(sr.x, sr.y, sr.z, sr.w);
    } if (n >= 3) this.acc = 0;
    if (this.held && this.held.star.tier < 5) { const a = this.held, p = a.b.translation(); for (const b of this.items.values()) if (b !== a && b.star.tier === a.star.tier && !b.fly) { const t = b.b.translation(); if (Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) < (a.r + b.r) * 0.94 && this.ptr?.moved > 8) { this.merge(a, b); break; } } }
    const cnt = [0, 0, 0, 0, 0], M = new THREE.Matrix4(), c = new THREE.Color(), pulse = 0.5 + 0.5 * Math.sin(U.uTime.value * 7); let glow = 0, hn = 0;
    for (const it of this.items.values()) {
      const p = it.b.translation(), r = it.b.rotation(), t = it.star.tier - 1; if (p.y < -2 || Math.hypot(p.x, p.z) > 9) { it.b.setTranslation({ x: 0, y: 3, z: 0 }, true); it.b.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      it.born = Math.max(0, it.born - d * 2.2); const s = 1 + Math.sin(it.born * Math.PI) * 0.5; M.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(s, s, s)); const m = this.meshes[t], i = cnt[t]++; m.setMatrixAt(i, M); c.set(KINDS[it.star.kind]?.color || '#ffd05c'); const same = this.held && it !== this.held && it.star.tier === this.held.star.tier && it.star.tier < 5; if (same) c.lerp(new THREE.Color(1.7, 1.55, 1.1), 0.25 + pulse * 0.5); else if (this.held && it !== this.held) c.multiplyScalar(0.6); m.setColorAt(i, c); if (hn < 100) { M.makeScale(it.r * s, it.r * s, it.r * s).setPosition(p.x, p.y, p.z); this.halo.setMatrixAt(hn, M); this.halo.setColorAt(hn++, c); } glow += t === 4 ? 0.4 : t * 0.08;
    }
    this.halo.count = hn; this.halo.material.uniforms.uK.value = 1.15 / (1 + hn / 16); this.halo.instanceMatrix.needsUpdate = true; if (this.halo.instanceColor) this.halo.instanceColor.needsUpdate = true; this.meshes.forEach((m, i) => { m.count = cnt[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
    this.sparks = this.sparks.filter((s) => (s.l -= d) > 0); this.sparks.forEach((s, i) => { if (i >= 90) return; s.v.y -= 6 * d; s.v.multiplyScalar(1 - d * 1.5); s.p.addScaledVector(s.v, d); const k = Math.min(1, s.l * 2.4); M.compose(s.p, new THREE.Quaternion().setFromEuler(new THREE.Euler(s.r + s.l * 8, s.r, s.l * 6)), new THREE.Vector3(k, k, k)); this.sparkM.setMatrixAt(i, M); }); this.sparkM.count = Math.min(90, this.sparks.length); this.sparkM.instanceMatrix.needsUpdate = true;
    const ni = U.uNight.value; this.key.intensity = 2.6 - ni * 1.9; this.scene.fog.color.set(this.stage.day).lerp(new THREE.Color(this.stage.night), ni); this.fogC.copy(this.scene.fog.color); this.key.color.set(ni > 0.5 ? '#aebcff' : '#ffe9c8'); this.scene.environmentIntensity = 0.85 - ni * 0.5; this.glow.position.set(this.root.position.x, 1.3 + this.root.position.y, 0); this.glow.intensity = (ni * 5 + 0.4) * Math.min(1, this.items.size / 12) + glow; this.caustic.material.uniforms.uA.value = 0.34 * (1 - ni * 0.75) * (1 - pk);
    const asp = innerWidth / innerHeight, D = o.dist * (asp < 0.8 ? 1.22 : 1) + pk * 2.5, y = Math.sin(U.uTime.value * 0.25) * 0.05 + o.yaw; this.cam.position.set(Math.sin(y) * D, 2.9 + D * 0.12 + pk * 1.2, Math.cos(y) * D); this.cam.lookAt(pk * 0.5, asp < 0.8 ? 1.7 : 2.0, 0);
  }
}
