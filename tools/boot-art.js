/* 把載入畫面要用的 3D 角色、小星球、星星拍成圖片。用法：node tools/boot-art.mjs，再用瀏覽器打開它印出的網址 */
import * as THREE from 'three';
import { makeCritter, makePlayer, starGeo } from '../src/actors.js';
import { dressBear } from '../src/bearwear.js';
import { clothStep } from '../src/cloth.js';
import { Flora, leafMap } from '../src/flora.js';
import { merged, MATS } from '../src/blueprints.js';
import { TAU, rng, fbm } from '../src/util.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), SS = 2;
const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor(0, 0);
function rig(sc, flat) {
  sc.add(new THREE.HemisphereLight(flat ? '#fff4dc' : '#e6ecff', flat ? '#fff4dc' : '#6a6fae', flat ? 1.7 : 1.9)); const k = new THREE.DirectionalLight('#ffe2b0', flat ? 1.9 : 3); k.position.set(flat ? 0 : 5, flat ? 0 : 7, flat ? 10 : 7); k.castShadow = !flat; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 30 }); k.shadow.normalBias = 0.04; k.shadow.radius = 4; sc.add(k);
  if (!flat) { const b = new THREE.DirectionalLight('#8fb0ff', 2.6); b.position.set(-6, 5, -6); sc.add(b); }
}
const cam = new THREE.OrthographicCamera(); const shot = (sc, w, h, cx, cy, vw) => { const vh = vw * h / w; Object.assign(cam, { left: -vw / 2, right: vw / 2, top: vh / 2, bottom: -vh / 2, near: 0.1, far: 60 }); cam.position.set(cx, cy, 20); cam.lookAt(cx, cy, 0); cam.updateProjectionMatrix(); r.setSize(w * SS, h * SS, false); r.render(sc, cam); return r.domElement; };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; return [c, x]; };
const send = async (c, name, q = 0.9) => { const b = await new Promise((f) => c.toBlob(f, 'image/webp', q)); await fetch('/save/' + name, { method: 'POST', body: b }); document.body.append(c, name + ' ' + (b.size >> 10) + 'KB'); };

async function planet() {
  const sc = new THREE.Scene(), R = 3, rnd = rng(5); rig(sc, true); const g = new THREE.IcosahedronGeometry(R, 150), P = g.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color(), v = V(0, 0, 0);
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); const n = fbm(v.x * 2.2 + 3, v.y * 2.2 + v.z * 1.7), m = fbm(v.x * 7 - 2, v.y * 7 + v.z * 5); const sea = n < -0.12; c.set(sea ? '#58c4d6' : n < -0.03 ? '#f3dca4' : '#8ccb5e'); if (!sea) c.multiplyScalar(0.94 + m * 0.2); v.multiplyScalar(R + (sea ? -0.05 : n < -0.03 ? 0 : 0.05 + m * 0.05)); P.setXYZ(i, v.x, v.y, v.z); c.toArray(col, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); sc.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  const F = new Flora(new THREE.Scene()), up = V(0, 1, 0); const put = (o, a, tilt, s) => { const n = V(Math.sin(a) * Math.cos(tilt), Math.cos(a) * Math.cos(tilt), Math.sin(tilt)); o.scale.setScalar(s); o.position.copy(n).multiplyScalar(R - 0.02); o.quaternion.setFromUnitVectors(up, n); o.rotateY(rnd() * 0.5); sc.add(o); };
  const tree = (k) => { const s = F.sp[k], o = new THREE.Group(); o.add(new THREE.Mesh(s.wood, new THREE.MeshStandardMaterial({ color: s.bark, roughness: 0.9 })), new THREE.Mesh(s.leaf, new THREE.MeshLambertMaterial({ vertexColors: true, side: 2, map: leafMap(s.kind, k), alphaTest: k === 'palm' ? 0 : 0.45 }))); return o; };
  const bld = (id, t) => { const o = new THREE.Group(); for (const m of merged(id, t)) { const q = new THREE.Mesh(m.g, MATS[m.m]); if (m.pivot) q.position.set(...(m.pivot.toArray?.() || m.pivot)); o.add(q); } return o; };
  const L = [['sakura', 0.35, .42], ['oak', 0.75, .4], ['H', 1.25, .36], ['pine', 1.75, .42], ['pine', 1.98, .32], ['star', 2.45, .42], ['sakura', 2.9, .36], ['ginkgo', 3.35, .42], ['S', 3.85, .4], ['oak', 4.35, .42], ['palm', 4.8, .42], ['amber', 5.25, .42], ['pine', 5.65, .36], ['oak', 6.0, .3]];
  for (const [k, a, s] of L) put(k === 'H' ? bld('cottage', 3) : k === 'S' ? bld('swing', 3) : tree(k), a, 0.02, s); for (let i = 0; i < 16; i++) put(tree(['sakura', 'oak', 'pine', 'amber', 'ginkgo'][i % 5]), i * 2.4, 0.55 + (i % 4) * 0.22, 0.16 + rnd() * 0.08);
  const W = 900; const im = shot(sc, W, W, 0, 0, R * 2 * 1.5), [c2, x] = cv(W, W); x.drawImage(im, 0, 0, W, W); await send(c2, 'planet.webp', 0.86);
}
async function duo() {
  const sc = new THREE.Scene(); rig(sc); const b = makeCritter({ kind: 'bear', shells: 24 }), p = makePlayer(); dressBear(b, [0, 0, 0, 0, 0, 1]); b.group.position.set(-0.62, 0, 0); p.group.position.set(0.72, 0, 0.1); sc.add(b.group, p.group); sc.traverse((o) => { if (o.isInstancedMesh) o.frustumCulled = false; if (o.material?.blending === THREE.AdditiveBlending) o.visible = false; });
  const N = 12, w = 360, h = 300; for (const [name, dance] of [['walk', 0], ['party', 1]]) {
    const [c, x] = cv(w * N, h); for (let i = 0; i < N; i++) {
      for (const [k, a] of [b, p].entries()) { a.blink = 99; a.group.rotation.y = dance ? (k ? -0.15 : 0.15) : 0.95; a.until = Infinity; a.pose = dance ? 'dance' : 'idle'; a.speed = dance ? 0 : 1.7; const th = i / N * TAU, u = dance ? (i / N * TAU + k) / 3.5 : 0.4; a.t = u - 1; a.phase = th + k * 1.2 - (5.2 + a.speed * 1.55) / a.stride; if (!dance) a.p.open = 0; a.update(1); a.C.v.fill(0); a.C.sw.value.set(0, 0, 0, 0); for (let q = 0; q < 90; q++) { a.group.updateMatrixWorld(true); clothStep(a.C, a, 1 / 60); } a.blink = 99; if (!dance) { a.f.open.visible = false; } }
      x.drawImage(shot(sc, w, h, 0, 1.02, 3.1), i * w, 0, w, h);
    } await send(c, name + '.webp', 0.86);
  }
}
async function star() {
  const sc = new THREE.Scene(); rig(sc); const [c, x] = cv(320, 160); const m = new THREE.Mesh(starGeo(1, 0.42, 0.26), null); m.rotation.set(-0.12, -0.28, 0.1); sc.add(m);
  for (const [i, o] of [{ color: '#ffd23c', emissive: '#e08a00', emissiveIntensity: 0.45, roughness: 0.32 }, { color: '#5a70bd', emissive: '#24357c', emissiveIntensity: 0.4, roughness: 0.55 }].entries()) { m.material = new THREE.MeshPhysicalMaterial({ ...o, clearcoat: i ? 0 : 0.8 }); x.drawImage(shot(sc, 160, 160, 0, 0, 2.5), i * 160, 0, 160, 160); } await send(c, 'star.webp', 0.92);
}
document.body.style.cssText = 'background:#1b2a63;color:#fff'; for (const f of [star, duo, planet]) try { await f(); } catch (e) { document.body.append('ERR ' + e.stack); } document.body.append('DONE');
