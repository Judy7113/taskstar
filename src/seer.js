import * as THREE from 'three';
import { save } from './state.js';
import { sfx } from './audio.js';
import { U, damp, wait, pick, GLSL_NOISE, TAU } from './util.js';

/* 星夜占卜桌：坐下來，牌會浮起來繞著水晶球轉，翻牌就打開星空塔羅的網站 */
export const TAROT = 'https://glittery-7113-2026.netlify.app/';
export const SEER = { x: 0.32, z: -1.12, top: 0.56 };
const V = (x, y, z) => new THREE.Vector3(x, y, z), GD = '#e3b85c', NV = '#3f3a78', NV2 = '#332f66', CW = 0.17, CH = 0.29;

/* 垂到地上的絨布：腰間收、下襬有一道一道的褶 */
const cloth = (r0, r1, y0, y1, n, amp, seg = 144, rows = 12) => {
  const p = [], ix = []; for (let j = 0; j <= rows; j++) { const t = j / rows, y = y0 + (y1 - y0) * t, r = r0 + (r1 - r0) * t ** 1.5; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, q = r + amp * t ** 0.8 * (Math.cos(a * n) + 0.35 * Math.cos(a * (n - 5) + 1)); p.push(Math.sin(a) * q, y, Math.cos(a) * q); } }
  const w = seg + 1; for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * w + i; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
};
/* 會跟著房間其他家具合併的部分：地毯、桌子、椅凳、蠟燭、底座 */
export function seerKit(k) {
  const { x, z, top } = SEER, at = (a, r, y) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];
  k.cyl(0.8, 0.8, 0.016, GD, [x, 0.008, z], [0, 0, 0], 'cloth', 60).cyl(0.76, 0.76, 0.02, '#5a5596', [x, 0.01, z], [0, 0, 0], 'cloth', 60).add(new THREE.TorusGeometry(0.64, 0.007, 5, 64).rotateX(Math.PI / 2), GD, [x, 0.021, z], [0, 0, 0], 'cloth');
  for (let i = 0; i < 12; i++) k.add(new THREE.CircleGeometry(i % 3 ? 0.016 : 0.032, i % 3 ? 10 : 4).rotateX(-Math.PI / 2), '#f3d88f', at(i * TAU / 12, 0.7, 0.024), [0, i * TAU / 12, 0], 'cloth');
  k.add(cloth(0.415, 0.485, top, 0.035, 17, 0.018), NV, [x, 0, z], [0, 0, 0], 'cloth').cyl(0.42, 0.42, 0.03, NV, [x, top, z], [0, 0, 0], 'cloth', 56).add(cloth(0.427, 0.462, top + 0.012, top - 0.15, 11, 0.013, 144, 6), NV2, [x, 0, z], [0, 0, 0], 'cloth').add(new THREE.TorusGeometry(0.424, 0.009, 6, 72).rotateX(Math.PI / 2), GD, [x, top + 0.014, z], [0, 0, 0], 'shiny');
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, r = 0.468 + 0.013 * (Math.cos(a * 11) + 0.35 * Math.cos(a * 6 + 1)); k.ball(0.011, GD, at(a, r, top - 0.158), 'shiny').add(new THREE.ConeGeometry(0.011, 0.045, 7), GD, at(a, r, top - 0.186), [0, 0, 0], 'shiny'); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2; k.star(i % 2 ? 0.024 : 0.036, at(a, 0.462, 0.24 + (i % 3) * 0.05), [0, a, 0], 'shiny', GD); }
  // 桌面一圈金色星軌
  for (const r of [0.33, 0.24]) k.add(new THREE.TorusGeometry(r, 0.003, 5, 72).rotateX(Math.PI / 2), GD, [x, top + 0.017, z], [0, 0, 0], 'shiny');
  // 水晶球的爪座
  k.lathe([[0, 0], [0.085, 0], [0.09, 0.012], [0.05, 0.024], [0.036, 0.045], [0.06, 0.06], [0.05, 0.064]], GD, [x, top + 0.014, z - 0.05], 'shiny'); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78, c = Math.cos(a), s = Math.sin(a), X = x, Y = top, Z = z - 0.05; k.tube([[X + s * 0.045, Y + 0.07, Z + c * 0.045], [X + s * 0.1, Y + 0.095, Z + c * 0.1], [X + s * 0.121, Y + 0.15, Z + c * 0.121]], 0.007, GD, 'shiny', 10); }
  // 兩支蠟燭
  for (const [a, h] of [[1.75, 0.13], [-1.75, 0.09]]) { const [cx, , cz] = at(a, 0.33, 0); k.lathe([[0, 0], [0.045, 0], [0.05, 0.012], [0.022, 0.018], [0.03, 0.034], [0, 0.034]], GD, [cx, top + 0.014, cz], 'shiny').cyl(0.019, 0.021, h, '#fff4e0', [cx, top + 0.045 + h / 2, cz], [0, 0, 0], 'matte', 14).add(new THREE.ConeGeometry(0.012, 0.044, 9), '#ffd890', [cx, top + 0.07 + h, cz], [0, 0, 0], 'glow'); }
  // 桌子後面的圓椅凳
  k.cyl(0.19, 0.17, 0.36, NV2, [x, 0.18, z - 0.78], [0, 0, 0], 'cloth', 32).ball(0.2, '#6b64ad', [x, 0.385, z - 0.78], 'cloth', [1, 0.38, 1]).add(new THREE.TorusGeometry(0.19, 0.01, 6, 40).rotateX(Math.PI / 2), GD, [x, 0.35, z - 0.78], [0, 0, 0], 'shiny');
}

let cardM, ballM, haloM; const own = (o) => { o.userData.own = 1; return o; };
const rr = () => { const s = new THREE.Shape(), a = CW / 2, b = CH / 2, r = 0.012; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); const g = new THREE.ShapeGeometry(s, 4), P = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < P.count; i++) u.setXY(i, P.getX(i) / CW + 0.5, P.getY(i) / CH + 0.5); return g; };
/* 會動的部分：水晶球裡的星雲、會浮起來的牌 */
export class Seer {
  constructor(house) {
    this.h = house; this.k = 0; this.up = 0; const { x, z, top } = SEER;
    if (!cardM) { const t = new THREE.TextureLoader().load('img/tarot-back.webp'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cardM = new THREE.MeshLambertMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.5, side: THREE.DoubleSide }); }
    ballM ||= new THREE.ShaderMaterial({ uniforms: { uT: U.uTime, uK: { value: 0 } }, vertexShader: 'varying vec3 vN,vP,vO; void main(){ vO=position; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: `varying vec3 vN,vP,vO; uniform float uT,uK; ${GLSL_NOISE}
      void main(){ vec3 e=normalize(cameraPosition-vP),n=normalize(vN); float f=1.-max(dot(e,n),0.); vec3 q=n*1.7-e*(1.-f)*1.2; float a=uT*(.12+uK*.35), c=cos(a), s=sin(a); vec2 p=vec2(q.x*c-q.z*s,q.y+(q.x*s+q.z*c)*.55); float w=vn(p*2.2+uT*.05)*.6+vn(p*5.-uT*.08)*.4; vec3 col=mix(vec3(.10,.08,.32),vec3(.46,.33,.86),smoothstep(.25,.75,w)); col=mix(col,vec3(1.,.72,.62),smoothstep(.55,.85,w)*(.45+uK*.5)); vec2 g=p*13.; vec2 id=floor(g); float h=fract(sin(dot(id,vec2(41.3,289.1)))*43758.5); float d=length(fract(g)-.5); col+=vec3(1.,.93,.75)*step(.86,h)*smoothstep(.2,.0,d)*(.6+.4*sin(uT*3.+h*40.)); col+=vec3(.62,.66,1.)*pow(f,2.4)*.9; vec3 r=reflect(-e,n); col+=vec3(1.)*smoothstep(.93,.97,dot(r,normalize(vec3(-.4,.8,.5))))*.9; col*=1.+uK*.5; gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      }` });
    haloM ||= new THREE.ShaderMaterial({ uniforms: ballM.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 v; void main(){ v=uv-.5; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); c.xy+=position.xy; gl_Position=projectionMatrix*c; }', fragmentShader: 'varying vec2 v; uniform float uK; void main(){ float d=length(v)*2.; gl_FragColor=vec4(vec3(.72,.6,1.)*pow(max(0.,1.-d),2.2)*(.22+uK*.55),1.); }' });
    const G = this.g = new THREE.Group(); G.position.set(x, top, z); this.ball = own(new THREE.Mesh(new THREE.SphereGeometry(0.115, 40, 28), ballM)); this.ball.position.set(0, 0.185, -0.05); this.halo = own(new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), haloM)); this.halo.position.copy(this.ball.position); this.halo.frustumCulled = false; G.add(this.ball, this.halo);
    const geo = rr(); this.cards = [...Array(7)].map((_, i) => { const m = own(new THREE.Mesh(geo, cardM)); m.castShadow = true; const q = i - 3; m.userData.rest = { p: V(q * 0.052, 0.02 + i * 0.0022, 0.225 - Math.abs(q) * 0.011), r: q * -0.17 }; G.add(m); return m; });
  }
  update(dt) {
    const t = U.uTime.value, k = this.k = damp(this.k, this.up, 2.6, dt), A = this.A ||= { p: V(0, 0, 0), q: new THREE.Quaternion(), r: new THREE.Quaternion(), e: new THREE.Euler() }; ballM.uniforms.uK.value = k;
    this.cards.forEach((m, i) => { const R = m.userData.rest, e = Math.min(1, Math.max(0, k * 1.5 - i * 0.07)), s = e * e * (3 - 2 * e), a = i / 7 * TAU + t * 0.45, top = i === 3 && !this.up ? 0.5 + 0.5 * Math.sin(t * 1.3) : 0; A.e.set(-Math.PI / 2, 0, R.r); A.r.setFromEuler(A.e); A.e.set(-0.12, a, Math.sin(t * 1.6 + i) * 0.06, 'YXZ'); A.q.setFromEuler(A.e); A.e.order = 'XYZ'; m.quaternion.slerpQuaternions(A.r, A.q, s); A.p.set(Math.sin(a) * 0.46, 0.34 + Math.sin(t * 1.5 + i * 1.7) * 0.03, Math.cos(a) * 0.46 - 0.05); m.position.lerpVectors(R.p, A.p, s); m.position.y += Math.sin(s * Math.PI) * 0.12 + top * 0.012 * (1 - s); });
  }
  sit() {
    const h = this.h, w = h.w, { x, z } = SEER; h.perchOn(V(x, 0.46, z - 0.78), 0, 'seer', V(x + 0.8, 0, z - 0.72)); wait(0.6, () => { if (!h.in || h.perch?.pose !== 'seer') return; this.up = 1; [0, 2, 4, 7, 9].forEach((n, i) => wait(i * 0.13, () => sfx('star', n))); for (let i = 0; i < 9; i++) h.puff(V(x + (Math.random() - 0.5) * 0.7, 0.75, z + (Math.random() - 0.5) * 0.6), pick(['#ffe3a0', '#c9b8ff']), 0.014, V(0, 0.35 + Math.random() * 0.3, 0), 1.6); });
    wait(1.9, () => { if (!h.in || h.perch?.pose !== 'seer' || w.ui.modal) return; w.ui.dialog({ name: '星夜占卜桌', text: pick(['牌都浮起來了。心裡想著一個問題，再翻牌。', '先深呼吸一下，把想問的事放在心裡。', '水晶球亮了。今天想問什麼？']), options: [['翻牌（開啟星空塔羅）', () => this.open()], ['先坐一下就好', () => {}]] }); });
  }
  /* 在點擊當下開新分頁，瀏覽器才不會擋；遊戲留在原地 */
  open() {
    const w = this.h.w; let t = null; try { t = window.open(TAROT, '_blank'); } catch { /* 被擋就改成讓人自己點 */ }
    if (t) { try { t.opener = null; } catch { /* 有些瀏覽器不給改 */ } w.ui.toast('星空塔羅在新分頁打開了，看完再回來。'); return; }
    wait(0.1, () => w.ui.dialog({ name: '星夜占卜桌', text: '瀏覽器擋住了新分頁，按下面再開一次。', options: [['打開星空塔羅', () => { if (!window.open(TAROT, '_blank')) { save(); location.href = TAROT; } }], ['先不看', () => {}]] }));
  }
  off() { this.up = 0; }
}
