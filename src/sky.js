import * as THREE from 'three';
import { U, GLSL_NOISE, smooth, lerp, clamp, TAU } from './util.js';
import { HALF, N1 } from './terrain.js';

const K = [ // 時, 天頂, 地平線, 主光色, 主光強度, 天空補光, 地面補光, 補光強度
  [0, '#0b1a44', '#31508a', '#b4c6ff', 1.5, '#8b9be0', '#46568a', 1.35],
  [5, '#1b2c63', '#6b6fa8', '#a9b7ff', 0.5, '#6a7bc4', '#3c4a68', 1.0],
  [6.4, '#7a9bd4', '#ffd2a6', '#ffb27a', 1.7, '#c3c4ea', '#8a7a63', 1.15],
  [8.5, '#5aa4e0', '#fbecc6', '#fff0d2', 2.9, '#cfe4fb', '#a3a884', 1.75],
  [15, '#569fde', '#fcebc3', '#fff0d2', 3.0, '#cfe4fb', '#a3a884', 1.75],
  [17.4, '#6f9ad2', '#ffdc9c', '#ffc27a', 2.8, '#d8d6f0', '#a8977a', 1.6],
  [18.7, '#54549c', '#ff9d7e', '#ff8a5c', 1.3, '#b39bdc', '#6b5a62', 1.1],
  [20, '#17265c', '#4a5a9c', '#93adff', 0.6, '#8492d8', '#46558a', 1.35],
  [24, '#0b1a44', '#31508a', '#b4c6ff', 1.5, '#8b9be0', '#46568a', 1.35],
].map((k) => k.map((v) => (typeof v === 'string' ? new THREE.Color(v) : v)));

export class Sky {
  constructor(scene) { this.want = { bow: 0, met: 0, aur: 0 };
    this.scene = scene; this.tod = 9; this.rain = 0;
    this.u = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, moon: { value: new THREE.Vector3() }, rain: { value: 0 }, uTime: U.uTime, uNight: U.uNight, aur: U.uAur, bow: { value: 0 }, met: { value: 0 } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 top,hor,sun,sunCol,moon; uniform float uTime,uNight,rain,aur,bow,met;${GLSL_NOISE}
      void main(){ vec3 d=normalize(vD); float y=max(d.y,0.);
        vec3 c=mix(hor,top,pow(smoothstep(-.02,.75,y),.62));
        float sd=max(dot(d,sun),0.);
        c+=sunCol*(pow(sd,900.)*9.+pow(sd,60.)*.35+pow(sd,7.)*.14)*(1.-rain)*(1.-uNight);
        if(uNight>.02){
          vec2 q=vec2(atan(d.z,d.x)*22.,d.y*46.); vec2 i=floor(q); float r=h21(i);
          vec2 f=fract(q)-.5-(vec2(h21(i+3.),h21(i+9.))-.5)*.6; float tw=.6+.4*sin(uTime*(1.+r*3.)+r*40.);
          c+=vec3(.9,.95,1.)*smoothstep(.09,.0,length(f))*step(.72,r)*tw*uNight*(1.-rain)*smoothstep(.02,.3,d.y)*1.6;
          float band=vn(d.xz*4.+d.y*2.)*vn(d.xz*11.); c+=vec3(.20,.18,.42)*smoothstep(.5,.0,abs(d.x*.7+d.z*.5-.1))*band*uNight*(1.-rain);
          float md=dot(d,moon); c+=vec3(1.,.96,.84)*(smoothstep(.9985,.9989,md)*1.7+pow(max(md,0.),90.)*.22)*uNight*(1.-rain);
        }
        if(aur*uNight>.01&&d.y>.02){ vec3 ac=vec3(0.); vec2 p=d.xz/(d.y+.32); for(int i=0;i<7;i++){ float k=(float(i)+h21(gl_FragCoord.xy*.37+fract(uTime)))/7.; vec2 q=p*(1.+k*.30); float n=vn(q*.85+vec2(uTime*.035,0.)+vn(q*1.7-uTime*.045)*.9);
          float r=smoothstep(.085,.0,abs(n-.5)); r*=.45+.75*vn(q*8.+vec2(uTime*.35,-uTime*.2)); ac+=mix(mix(vec3(.10,1.,.55),vec3(.15,.75,1.),k*1.4),vec3(.85,.25,1.),smoothstep(.45,1.,k))*r*(1.-k*.62); }
          c+=ac*.40*aur*uNight*(1.-rain)*smoothstep(.05,.32,d.y); }
        if(met*uNight>.01){ vec2 q=vec2(atan(d.x,-d.z),d.y); for(int i=0;i<12;i++){ float f=float(i), pe=2.1+f*.41, tt=uTime/pe+f*.37, id=floor(tt); tt=fract(tt); vec2 s=vec2(h21(vec2(id,f))*6.28-3.14,.26+.6*h21(vec2(f,id+4.))), v=vec2(.55,-.42)*(h21(vec2(id+9.,f))>.5?1.:-1.); v.y=-abs(v.y);
          float hd=tt*2.6; vec2 e=q-s-v*hd; float al=clamp(-dot(e,v)/dot(v,v),0.,.42), ds=length(e+v*al); c+=vec3(1.,.95,.8)*smoothstep(.0065,.0,ds)*(1.-al/.42)*smoothstep(0.,.1,hd)*smoothstep(1.,.75,hd)*2.6*met*uNight*(1.-rain); } }
        if(bow>.01&&uNight<.9){ float t=(acos(dot(d,normalize(vec3(-.22,-.24,-1.))))-.60)/.085; if(t>0.&&t<1.){ vec3 h=clamp(abs(mod((1.-t)*4.9+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); c=mix(c,c*.72+h*.62,sin(t*3.1416)*.62*bow*(1.-uNight)*smoothstep(-.01,.06,d.y)); } }
        if(d.y>.015){ vec2 p=d.xz/(d.y+.16)*1.25+uTime*vec2(.006,.003);
          float n=fbm2(p*1.3); float n2=fbm2(p*1.3+sun.xz*.16);
          float cov=mix(.52+max(aur,met)*uNight*.3,.2,rain); float a=smoothstep(cov,cov+.24,n)*smoothstep(.015,.2,d.y);
          vec3 lit=mix(hor*1.04+.10*(1.-uNight),vec3(1.)*(1.-.72*uNight)+sunCol*.1,.62); lit=mix(lit,vec3(.50,.55,.62)*(1.-.7*uNight),rain*.85);
          lit*=1.-clamp((n2-n)*-1.2+.08,-.1,.32); c=mix(c,lit,a*.88); }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.camera.near = 1; s.camera.far = 110; s.bias = -0.0004; s.normalBias = 0.045; s.radius = 3;
    this.setShadowRange(17); scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x889966, 1.3); scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xffffff, 55, 190);
    this.fogC = new THREE.Color();
  }
  setShadowRange(r) { const c = this.sun.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); this.range = r; }
  update(focus) {
    const q = this.want, e = 0.03; this.u.bow.value += (q.bow - this.u.bow.value) * e; this.u.met.value += (q.met - this.u.met.value) * e; U.uAur.value += (q.aur - U.uAur.value) * e;
    const t = ((this.tod % 24) + 24) % 24; let i = 0; while (K[i + 1][0] < t) i++;
    const a = K[i], b = K[i + 1], k = (t - a[0]) / (b[0] - a[0]), g = this.rain, L = (o, j) => o.copy(a[j]).lerp(b[j], k);
    L(this.u.top.value, 1).lerp(new THREE.Color('#6c7f92').multiplyScalar(lerp(1, 0.25, U.uNight.value)), g * 0.75);
    L(this.u.hor.value, 2).lerp(new THREE.Color('#aab8c2').multiplyScalar(lerp(1, 0.3, U.uNight.value)), g * 0.75);
    const night = U.uNight.value = clamp(Math.max(smooth(18.4, 20, t), 1 - smooth(4.6, 6.2, t)));
    const ang = ((t - 6) / 12) * Math.PI, el = Math.sin(ang);
    const S = this.u.sun.value.set(Math.cos(ang) * 0.9, el, 0.42).normalize();
    this.u.moon.value.set(-0.45, 0.62, -0.55).normalize();
    const D = U.uSunDir.value; const useMoon = night > 0.72;
    if (useMoon) D.set(-0.45, 0.8, -0.35).normalize(); else D.set(S.x, Math.max(S.y, 0.26), S.z).normalize();
    L(this.sun.color, 3); this.u.sunCol.value.copy(this.sun.color); U.uSunCol.value.copy(this.sun.color);
    const swap = smooth(0, 0.22, Math.abs(night - 0.72)); // 日月交接時主光淡出，影子不會跳
    this.sun.intensity = lerp(a[4], b[4], k) * (1 - g * 0.72) * swap;
    L(this.hemi.color, 5); if (U.uAur.value * night > 0.01) this.hemi.color.lerp(new THREE.Color('#5fe6c0'), 0.35 * U.uAur.value * night); L(this.hemi.groundColor, 6); this.hemi.intensity = lerp(a[7], b[7], k) * (1 + g * 0.12);
    this.u.rain.value = g; U.uWet.value = g;
    this.scene.fog.color.copy(this.u.hor.value); this.scene.fog.near = lerp(60, 26, g); this.scene.fog.far = lerp(210, 120, g);
    // 影子貼齊像素格，走動時不閃爍
    const px = (this.range * 2) / this.sun.shadow.mapSize.x, m = new THREE.Matrix4().lookAt(D, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = m.clone().invert();
    const f = focus.clone().applyMatrix4(inv); f.x = Math.round(f.x / px) * px; f.y = Math.round(f.y / px) * px; f.applyMatrix4(m);
    this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(D, 50);
  }
}

export function makeWater(scene, terrain, sky) {
  const u = { uTime: U.uTime, uNight: U.uNight, uH: { value: terrain.tex }, top: sky.u.top, hor: sky.u.hor, sunCol: U.uSunCol, sunDir: U.uSunDir, rain: sky.u.rain, uLift: { value: 0 }, uAur: U.uAur, uRip: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4(0, 0, -99, 0)) } };
  const g = new THREE.PlaneGeometry(700, 700, 1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; uniform float uTime,uNight,rain,uLift,uAur; uniform sampler2D uH; uniform vec3 top,hor,sunCol,sunDir; uniform vec4 uRip[6];${GLSL_NOISE}
    float gh(vec2 p){ vec2 q=clamp((p+${HALF.toFixed(1)})/${(HALF * 2).toFixed(1)},0.,1.)*${(N1 - 1).toFixed(1)}; vec2 i=floor(q),f=q-i;
      #define T(a,b) texelFetch(uH,ivec2(min(i+vec2(a,b),${(N1 - 1).toFixed(1)})),0).r
      return mix(mix(T(0,0),T(1,0),f.x),mix(T(0,1),T(1,1),f.x),f.y)+uLift; }
    float wv(vec2 p){ float t=uTime; return vn(p*.35+vec2(t*.18,t*.1))*1.3+vn(p*.9-vec2(t*.3,-t*.16))*.6+vn(p*2.3+vec2(-t*.4,t*.45))*.25; }
    void main(){ vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec2 p=vW.xz;
      float swell=sin(uTime*.8+vn(p*.12)*6.)*.07; float dep=max(vW.y+swell-gh(p),0.);
      float e=.12+dist*.006, fl=1./(1.+dist*.035);
      float a=wv(p),b=wv(p+vec2(e,0.)),c=wv(p+vec2(0.,e)); vec3 N=normalize(vec3((a-b)*.16*fl/e*.6,1.,(a-c)*.16*fl/e*.6));
      float rf=0.; for(int i=0;i<6;i++){ float ag=uTime-uRip[i].z; if(ag<2.2){ float d=length(p-uRip[i].xy); float r=ag*1.5+.15; float k=smoothstep(.16,.0,abs(d-r))*(1.-ag/2.2)*uRip[i].w; rf+=k; } }
      if(rain>.05){ vec2 q=p*1.6; vec2 i=floor(q); float r=h21(i+floor(uTime*1.7+h21(i)*7.)); vec2 f=fract(q)-.5; float ag=fract(uTime*1.7+h21(i)*7.); rf+=smoothstep(.06,.0,abs(length(f)-ag*.45))*(1.-ag)*step(.45,r)*rain*.5*fl; }
      vec3 shallow=vec3(.42,.86,.80), mid=vec3(.10,.60,.68), deep=vec3(.035,.33,.52);
      vec3 col=mix(shallow,mid,smoothstep(.1,1.3,dep)); col=mix(col,deep,smoothstep(1.,3.1,dep));
      float day=mix(1.,.2,uNight); col*=day*mix(1.,.62,rain)*(.72+.28*max(sunDir.y,0.)+.12*a);
      float fr=pow(1.-max(dot(N,V),0.),4.)*.85+.04; vec3 R=reflect(-V,N); vec3 sk=mix(hor,top,pow(clamp(R.y,0.,1.),.6));
      col=mix(col,sk,fr);
      col+=mix(vec3(.05,.55,.34),vec3(.3,.15,.6),vn(p*.06+uTime*.05))*uAur*uNight*(1.-rain)*fr*(.35+.65*vn(vec2(p.x*.35+a*2.,p.y*.05)));
      float gl=pow(max(dot(R,sunDir),0.),220.)*2.2+pow(max(dot(R,sunDir),0.),28.)*.10; col+=sunCol*gl*(1.-rain)*mix(1.,.45,uNight);
      float n=vn(p*2.4+vec2(uTime*.15,0.))*.6+vn(p*6.-uTime*.2)*.4;
      float band=smoothstep(.34,.0,dep-.02)*step(.36,n+smoothstep(.2,.0,dep)*.7);
      float w2=sin(dep*7.5-uTime*1.1+n*2.6); band+=smoothstep(.86,1.,w2)*smoothstep(1.15,.15,dep)*smoothstep(.3,.6,n)*.75;
      float fo=clamp(band+rf*.8,0.,1.); col=mix(col,vec3(1.)*mix(1.,.38,uNight),fo*.88);
      float al=mix(.34,.96,smoothstep(.0,1.7,dep)); al=max(al,fo*.92); al=max(al,fr); al*=smoothstep(.0,.05,dep);
      float fg=smoothstep(60.,260.,dist); col=mix(col,hor,fg); al=mix(al,1.,fg);
      gl_FragColor=vec4(col,al);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  m.renderOrder = 2; m.frustumCulled = false; scene.add(m); let ri = 0;
  return { mesh: m, u, ripple: (x, z, w = 1) => { u.uRip.value[ri++ % 6].set(x, z, U.uTime.value, w); } };
}
