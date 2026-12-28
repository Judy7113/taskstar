import * as THREE from 'three';
import { U, clamp } from './util.js';
import { SKIRT_GLSL, skirtU } from './skirt.js';
/* 布料：每個頂點帶一個「有多軟」的權重 aF，著色器依角色的慣性、風和手臂動作把布往外推，法線一起轉，皺褶才有光影 */
const WAVE = 'float clW(float a,float y,float t){ return sin(a*4.+y*8.-t*2.6)*.5+sin(a*7.-y*6.+t*3.7+1.7)*.28+sin(a*2.+t*1.5)*.42; }';
export const clothState = () => ({ sw: { value: new THREE.Vector4() }, cl: { value: new THREE.Vector4() }, sk: skirtU(), v: [0, 0, 0, 0], p: null, yaw: 0, lim: { value: [...Array(8)].map(() => new THREE.Vector3(0, -9, 0)) }, lr: { value: new THREE.Vector2(0.08, 0.07) } });
export function softMat(m, C) {
  const old = m.onBeforeCompile; m.onBeforeCompile = (s, r) => {
    old?.call(m, s, r); s.uniforms.uSw = C.sw; s.uniforms.uCl = C.cl; s.uniforms.uLim = C.lim; s.uniforms.uLr = C.lr; s.uniforms.uTime = U.uTime; s.uniforms.uG = C.sk.g; s.uniforms.uGy = C.sk.gy; s.uniforms.uGon = C.sk.on;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aF; uniform vec4 uSw,uCl; uniform float uTime; uniform vec3 uLim[8]; uniform vec2 uLr; ${WAVE} ${SKIRT_GLSL}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float cF=aF>1.5?aF-2.:aF; bool gS=aF>1.5&&uGon>.5; if(gS){ float r=length(position.xz)+1e-4,a=atan(position.x,position.z),y=position.y,e=.16,k=smoothstep(0.,.12,cF); vec3 d0=vec3(position.x/r,0.,position.z/r),tg=vec3(d0.z,0.,-d0.x); if(k>0.){ vec3 dA=(gO(a+e,y)-gO(a-e,y))/(2.*e*max(r,.1))*k,dY=(gO(a,y+.03)-gO(a,y-.03))/.06*k; float wv=(clW(a+.12,y,uTime)-clW(a-.12,y,uTime))/.24*cF*.012/max(r,.1); vec3 t1=tg+dA+d0*wv,t2=vec3(0.,1.,0.)+dY,n1=cross(t2,t1); n1*=sign(dot(n1,d0)+1e-4); objectNormal=normalize(objectNormal+(normalize(n1)-d0)*sign(dot(objectNormal,d0)+.001)); } } else if(cF>.001){ float a=atan(position.x,position.z), e=.12, d=(clW(a+e,position.y,uTime)-clW(a-e,position.y,uTime))/(2.*e); vec3 tg=vec3(cos(a),0.,-sin(a)); objectNormal=normalize(objectNormal-tg*d*cF*(.012+uCl.x*.03)/max(length(position.xz),.08)); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if(gS){ float r=length(position.xz)+1e-4,a=atan(position.x,position.z),k=smoothstep(0.,.12,cF); transformed+=gO(a,position.y)*k; transformed.xz+=position.xz/r*clW(a,position.y,uTime)*cF*.012; transformed.xz+=uSw.xz*cF*.55*smoothstep(uGy.x-.12,uGy.x,position.y); vec2 dr=position.xz/r; for(int i=0;i<4;i++){ vec3 A=uLim[i*2],B=uLim[i*2+1]-A; float R=(i<2?uLr.x*.8:uLr.y)+.014; vec3 q=transformed-A; float h=clamp(dot(q,B)/max(dot(B,B),1e-5),0.,1.); vec3 o=q-B*h; float l=length(o); if(l<R&&k>0.){ vec3 n=normalize(o+vec3(dr.x,.1,dr.y)*.09); transformed+=n*min(R-l,.17)*k; } } } else if(aF>.001){ float r=length(position.xz)+1e-4; vec2 dr=position.xz/r; float a=atan(position.x,position.z), w=clW(a,position.y,uTime);
          vec2 q=uSw.xz*cF; float into=dot(q,dr); q-=dr*min(0.,into)*.72; transformed.xz+=q+dr*w*cF*(.012+uCl.x*.03)+vec2(dr.y,-dr.x)*uSw.w*cF; transformed.xz+=dr*max(0.,uSw.y)*cF*.9; transformed.y+=uSw.y*cF*.55+length(q)*cF*.22;
          float sd=dr.x*dr.x*sign(dr.x), l=max(0.,sd)*uCl.y+max(0.,-sd)*uCl.z; transformed.y+=l*cF*.26; transformed.x+=sign(dr.x)*l*cF*.15;
          if(aF>1.5){ for(int i=0;i<4;i++){ vec3 A=uLim[i*2],B=uLim[i*2+1]-A; float R=(i<2?uLr.x:uLr.y)+.022; vec3 p=transformed-A; float h=clamp(dot(p,B)/max(dot(B,B),1e-5),0.,1.); vec3 o=p-B*h; float k=length(o); if(k<R*1.6){ vec3 n=normalize(o+vec3(dr.x,.15,dr.y)*.09); transformed+=n*min(max(0.,R-k),.12)+n*.18*(R*1.6-k)*step(R,k); } }
            float L=length(transformed.xz); vec2 N=transformed.xz/max(L,1e-4); if(dot(N,dr)<.2) N=dr; transformed.xz=N*max(L,r*.95); } }`);
  }; m.customProgramCacheKey = () => 'cloth' + (old ? '1' : '0'); return m;
}
/* 給幾何加權重；沒加過的部位就是硬的 */
export const COL = 2; // 權重加 2 代表這塊布要避開手腳
export function soft(g, f, col = 0) { if (g.attributes.aF) return g; const P = g.attributes.position, a = new Float32Array(P.count); for (let i = 0; i < P.count; i++) a[i] = clamp(f(P.getX(i), P.getY(i), P.getZ(i))) + col; g.setAttribute('aF', new THREE.BufferAttribute(a, 1)); return g; }
export const hem = (y0, y1, k = 1.3, s = 1) => (x, y) => s * clamp((y0 - y) / (y0 - y1)) ** k;
const M4 = new THREE.Matrix4(), D = new THREE.Vector3(), N = new THREE.Vector3();
/* 彈簧：跑起來布往後拖，停下來會晃回去，跳下來會鼓起來，轉身會甩 */
export function clothStep(C, A, dt) {
  if (dt <= 0) return; dt = Math.min(dt, 0.04); A.group.getWorldPosition(N); const yaw = A.group.rotation.y; if (!C.p) { C.p = N.clone(); C.yaw = yaw; }
  D.subVectors(N, C.p).divideScalar(dt); C.p.copy(N); if (D.length() > 14) D.set(0, 0, 0); let sp = Math.atan2(Math.sin(yaw - C.yaw), Math.cos(yaw - C.yaw)) / dt; C.yaw = yaw; if (Math.abs(sp) > 14) sp = 0;
  const c = Math.cos(yaw), s = Math.sin(yaw), t = U.uTime.value, g = U.uWind.value, wx = (0.6 + 0.4 * Math.sin(t * 0.9)) * g * 0.02, wz = Math.sin(t * 0.6) * g * 0.015, X = -D.x * 0.032 + wx, Z = -D.z * 0.032 + wz, tg = [clamp(X * c - Z * s, -0.19, 0.19), clamp(-D.y * 0.05 + Math.min(0.02, A.phase ? Math.abs(Math.cos(A.phase)) * A.speed * 0.006 : 0), -0.05, 0.24), clamp(X * s + Z * c, -0.19, 0.19), clamp(-sp * 0.022, -0.16, 0.16)], S = C.sw.value;
  if (C.skirt?.on) C.skirt.step(A, dt);
  const k = [70, 90, 70, 60]; ['x', 'y', 'z', 'w'].forEach((q, i) => { C.v[i] += ((tg[i] - S[q]) * k[i] - C.v[i] * 7.5) * dt; S[q] += C.v[i] * dt; });
  const j = A.j; if (j?.body && j.aL && A.limb) { const L = C.lim.value, I = M4.copy(j.body.matrixWorld).invert(); [['aL', A.limb[0]], ['aR', A.limb[0]], ['lL', A.limb[1]], ['lR', A.limb[1]]].forEach(([k, len], i) => { L[i * 2].set(0, 0, 0).applyMatrix4(j[k].matrixWorld).applyMatrix4(I); L[i * 2 + 1].set(0, -len, 0).applyMatrix4(j[k].matrixWorld).applyMatrix4(I); }); C.lr.value.set(A.limb[2], A.limb[3]); }
  const p = A.p; C.cl.value.set(0.25 + g * 0.35 + Math.min(1, A.speed * 0.16) + (A.air ? 0.6 : 0), clamp(p.lz + Math.max(0, -p.lx) * 0.5 - 0.2, 0, 2), clamp(p.rz + Math.max(0, -p.rx) * 0.5 - 0.2, 0, 2), 0);
}
