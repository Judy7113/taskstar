import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { N8AOPass } from 'n8ao';
import { clamp, damp } from './util.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, uExp: { value: 1.05 }, uVig: { value: 0.2 }, uSat: { value: 1.0 }, uFade: { value: 0 }, uFadeCol: { value: new THREE.Color('#1b2548') }, uRes: { value: new THREE.Vector2(1, 1) }, uRay: { value: 0 }, uRayX: { value: 0.5 }, uRayC: { value: new THREE.Color('#fff0d2') }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uExp,uVig,uSat,uFade,uRay,uRayX,uTime; uniform vec3 uFadeCol,uRayC; uniform vec2 uRes;
  float lu(vec3 c){ float l=dot(c,vec3(.3,.59,.11)); return l/(1.+l); }
  vec3 tx(vec2 p){ return texture2D(tDiffuse,p).rgb; }
  /* 調色和去鋸齒合成一道，內建顯示卡少跑一整個畫面 */
  vec3 aa(vec2 v){ vec3 m=tx(v); float M=lu(m),a=lu(tx(v+vec2(-.5,-.5)*uRes)),b=lu(tx(v+vec2(.5,-.5)*uRes)),c=lu(tx(v+vec2(-.5,.5)*uRes)),d=lu(tx(v+vec2(.5,.5)*uRes)); float lo=min(M,min(min(a,b),min(c,d))),hi=max(M,max(max(a,b),max(c,d))); if(hi-lo<max(.02,hi*.09)) return m;
    vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03,.008); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-6.,6.)*uRes; vec3 A=.5*(tx(v-g/6.)+tx(v+g/6.)),B=A*.5+.25*(tx(v-g*.5)+tx(v+g*.5)); float q=lu(B); return q<lo||q>hi?A:B; }
  vec3 neutral(vec3 c){ const float s=.8-.04,d=.15; float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float dd=1.-s; float np=1.-dd*dd/(p+dd-s); c*=np/p; float g=1.-1./(d*(p-np)+1.); return mix(c,vec3(np),g); }
  void main(){ vec3 c=aa(vUv)*uExp; if(!(c.r+c.g+c.b<1e5)) c=vec3(.6,.75,.85);
    if(uRay>.01){ vec2 o=vUv-vec2(uRayX,1.28); float as=uRes.y/uRes.x; o.x*=as; float an=atan(o.x,-o.y), rl=length(o); float b=.5+.5*sin(an*17.+uTime*.11)*sin(an*7.3-uTime*.07+1.7); b=smoothstep(.42,.95,b)+.55*smoothstep(.55,1.,.5+.5*sin(an*41.-uTime*.16+sin(an*9.)*2.)); float f=smoothstep(1.45,.25,rl); c+=uRayC*uRay*(b*f*.55+f*f*.28); }
    c=neutral(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),.16);
    c+=vec3(.012,.008,.02)*(1.-l); vec2 q=vUv-.5; c*=1.-uVig*smoothstep(.25,.95,length(q)*1.25); c=mix(c,uFadeCol,uFade);
    c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5)-.5)/255.; gl_FragColor=vec4(c,1.); }`,
};
export class Engine {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.toneMapping = THREE.NoToneMapping; this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scale = Math.min(devicePixelRatio || 1, 1.5); this.maxScale = this.scale; this.hist = []; this.ms = 16; this.level = 'mid'; this.auto = true; this.floor = 0.62; this.cool = 3; this.stress = 0;
    this.chains = new Map(); this.w = this.h = 0; this.stale = false;
    /* 顯示卡重置：先存檔，回來後直接站在自己的島上，不留在黑畫面 */
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost?.(); });
  }
  chain(scene, cam, { bloom = 0.35, th = 1.0, ao = true } = {}) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 }), c = new EffectComposer(this.r, rt); c.renderToScreen = true;
    const rp = new RenderPass(scene, cam); c.addPass(rp); let aop = null;
    if (ao) { aop = new N8AOPass(scene, cam, 4, 4); Object.assign(aop.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.6, halfRes: true, gammaCorrection: false, color: new THREE.Color('#1c2440') }); aop.setQualityMode('Low'); aop.enabled = false; c.insertPass(aop, 0); /* 發光的片不算遮擋，否則整塊方形會少掉陰影 */ const rt = aop.renderTransparency; let k = 0; aop.renderTransparency = function (r) { if (k++ % 40 === 0) scene.traverse((o) => { if (o.material?.blending === THREE.AdditiveBlending) o.userData.treatAsOpaque = true; }); return rt.call(this, r); }; }
    const bl = new UnrealBloomPass(new THREE.Vector2(4, 4), bloom, 0.55, th); c.addPass(bl); bl.materialHighPassFilter.fragmentShader = bl.materialHighPassFilter.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = texture2D( tDiffuse, vUv ); if(!(texel.r+texel.g+texel.b<1e4)) texel=vec4(0.); texel=clamp(texel,0.,40.);'); const g = new ShaderPass(Grade); c.addPass(g);
    const o = { c, rp, ao: aop, bloom: bl, grade: g.uniforms, scene, cam }; this.chains.set(scene, o); if (this.w && cam.isPerspectiveCamera) { cam.aspect = this.w / this.h; cam.updateProjectionMatrix(); } this.size(o); return o;
  }
  size(o) { o.c.setPixelRatio(1); const w = Math.max(2, Math.round(this.w * this.scale)), h = Math.max(2, Math.round(this.h * this.scale)); o.c.setSize(w, h); o.bloom.setSize(w / 2, h / 2); o.grade.uRes.value.set(1 / w, 1 / h); }
  resize(force) {
    const w = innerWidth, h = innerHeight; if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h; const cw = Math.floor(w * this.maxScale), cv = this.r.domElement; if (cv.width !== cw || cv.height !== Math.floor(h * this.maxScale)) { this.r.setPixelRatio(this.maxScale); this.r.setSize(w, h, false); }
    for (const o of this.chains.values()) { this.size(o); if (o.cam.isPerspectiveCamera) { o.cam.aspect = w / h; o.cam.updateProjectionMatrix(); } }
  }
  setAO(on) { for (const o of this.chains.values()) if (o.ao) { o.ao.enabled = on; o.rp.enabled = !on; } }
  /* 真的跑不動時先減遠處的草和影子的更新，解析度不會低於 floor，畫面不會變糊。只動裡面的暫存畫面，畫布本身不重設，所以不會閃黑。看中位數，偶爾卡一下不算 */
  adapt(dt) {
    if (!this.auto || dt > 0.2) return; const H = this.hist; H.push(dt * 1000); this.cool -= dt; if (H.length < 50) return; const m = [...H].sort((a, b) => a - b)[25]; this.ms = m; H.length = 0; if (this.cool > 0 || m <= 22.5) return;
    const lo = Math.min(this.floor, this.maxScale); if (this.stress < 3 && (this.stress < 1 || this.scale <= lo + 0.01)) { this.stress++; this.onStress?.(this.stress); } else if (this.scale > lo + 0.01) { this.scale = clamp(this.scale * (m > 34 ? 0.76 : 0.87), lo, this.maxScale); for (const o of this.chains.values()) this.size(o); } else return; this.cool = 1.5; this.onTune?.();
  }
  /* 進場前先把每種材質編好，玩的時候第一次看到才不會頓 */
  render(scene) { if (this.lost) return; if (this.stale || innerWidth !== this.w || innerHeight !== this.h) { this.stale = false; this.resize(); } this.chains.get(scene).c.render(); }
}
