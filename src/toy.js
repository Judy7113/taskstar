import * as THREE from 'three';
import * as st from './state.js';
import { save } from './state.js';
import { sfx, initAudio } from './audio.js';
import { ic } from './ui.js';
import { damp, clamp, GLSL_NOISE } from './util.js';

/* 坐在桌前動手做的東西共用的部分：木桌、燈光、手指、關掉 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Toy {
  constructor(house) { this.h = house; this.w = house.w; this.on = false; this.cp = V(0, 5, 6); this.cl = V(); this.ct = { p: V(0, 5, 6), l: V() }; this.ray = new THREE.Raycaster(); }
  base(bg = '#f6e7d6', wood = '#d9ad80') {
    const sc = this.scene = new THREE.Scene(), w = this.w; sc.background = new THREE.Color(bg); sc.environment = w.jarView.scene.environment || null; sc.environmentIntensity = 0.5; this.cam = new THREE.PerspectiveCamera(33, 1, 0.1, 60);
    const key = this.sun = new THREE.DirectionalLight('#fff0da', 2.6); key.position.set(-3.5, 7, 3); key.castShadow = true; key.shadow.mapSize.setScalar(1024); Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 18 }); key.shadow.radius = 5; key.shadow.normalBias = 0.03; this.fil = new THREE.DirectionalLight('#dfe8ff', 0.6); this.fil.position.set(4, 3, 3); this.hem = new THREE.HemisphereLight('#fff8ee', '#d9b594', 0.9); sc.add(key, this.fil, this.hem);
    const tb = this.table = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: wood, roughness: 0.7 })); tb.material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vT;${GLSL_NOISE}`).replace('#include <color_fragment>', '#include <color_fragment>\nvec2 g=vec2(vT.x*.6,vT.y*5.); float n=vn(g+vn(g*.5)*2.); diffuseColor.rgb*=.86+.16*(.5+.5*sin(n*14.))+.08*vn(vec2(vT.x*2.,vT.y*40.)); float l=length(vT); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.83,.72),smoothstep(6.,17.,l));'); }; tb.receiveShadow = true; sc.add(tb); this.chain = w.en.chain(sc, this.cam, { bloom: 0.12, th: 1.2, ao: false });
  }
  show(html, label) {
    const w = this.w; initAudio(); this.on = true; this.h.toy = this; w.ui.modal = true; w.near = null; w.moveTo = null; for (const k in w.keys) w.keys[k] = false; document.body.classList.add('gaming'); this.el = document.createElement('div'); this.el.className = 'sqw'; this.el.innerHTML = `<div class="sqp" aria-label="${label}"></div><section class="pno sq" role="dialog" aria-label="${label}"><div class="top"><p class="say" aria-live="polite"></p><button class="snd" data-x="snd" ${st.S.settings.sound ? 'hidden' : ''}>打開聲音</button><button class="x" aria-label="離開">${ic('close')}</button></div>${html}</section>`; w.ui.root.append(this.el); const pad = this.pad = this.el.querySelector('.sqp'); this.pt = new Map();
    this.el.onclick = (e) => { if (e.target.closest('.x')) return this.close(); const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.x === 'snd') { st.S.settings.sound = true; save(); initAudio(); b.hidden = true; } else { sfx('ui'); this.click(b.dataset, b); } document.activeElement?.blur?.(); };
    pad.onpointerdown = (e) => { e.preventDefault(); initAudio(); try { pad.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } const a = this.down(e.clientX, e.clientY, e) || {}; this.pt.set(e.pointerId, a); }; pad.onpointermove = (e) => { const a = this.pt.get(e.pointerId); if (a) this.move(a, e.clientX, e.clientY, e); else this.over?.(e.clientX, e.clientY); }; pad.onpointerup = pad.onpointercancel = (e) => { const a = this.pt.get(e.pointerId); if (a) this.lift(a); this.pt.delete(e.pointerId); }; pad.oncontextmenu = (e) => e.preventDefault();
    this.kd = (e) => { if (e.target.closest?.('input,textarea')) { if (e.key === 'Escape') e.target.blur(); e.stopImmediatePropagation(); return; } if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); return this.close(); } if (this.key?.(e)) e.preventDefault(); if (e.key !== 'Tab' && e.key !== 'Enter') e.stopImmediatePropagation(); }; this.bl = () => { for (const a of this.pt.values()) this.lift(a); this.pt.clear(); }; addEventListener('keydown', this.kd, true); addEventListener('blur', this.bl); w.en.resize(true);
  }
  close() { if (!this.on) return; const w = this.w; this.bl(); this.on = false; if (this.h.toy === this) this.h.toy = null; removeEventListener('keydown', this.kd, true); removeEventListener('blur', this.bl); this.el.remove(); this.el = null; w.ui.modal = false; document.body.classList.remove('gaming'); this.bye?.(); }
  q(s) { return this.el?.querySelector(s); }
  say(t) { const e = this.q('.say'); if (e && e.textContent !== t) e.textContent = t; }
  aim(x, y) { this.ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.cam); return this.ray; }
  plane(x, y, h = 0) { const r = this.aim(x, y).ray, k = (h - r.origin.y) / r.direction.y; return k > 0 ? r.origin.clone().addScaledVector(r.direction, k) : null; }
  look(p, l, snap) { this.ct.p.copy(p); this.ct.l.copy(l); if (snap) { this.cp.copy(p); this.cl.copy(l); } }
  cam0(dt) { for (const k of ['x', 'y', 'z']) { this.cp[k] = damp(this.cp[k], this.ct.p[k], 3.4, dt); this.cl[k] = damp(this.cl[k], this.ct.l[k], 3.4, dt); } this.cam.position.copy(this.cp); this.cam.lookAt(this.cl); }
  buzz(n) { try { navigator.vibrate?.(Math.min(26, n)); } catch { /* 有些瀏覽器不給震動 */ } }
  get nar() { return innerWidth / innerHeight < 0.8; }
}
export { V, clamp };
