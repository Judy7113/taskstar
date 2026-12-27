/* ============================================================
   Task Island 3D — 用 Three.js 即時算繪的 3D 小島、圓圓熊熊、星星瓶
   - 單一 WebGL renderer，輪流畫到各個畫面上的 2D canvas（省資源）
   - 不改 app.js 的邏輯：讀 DOM 上的 class（天氣、等級、圓圓狀態）同步 3D
   - 3D 載入失敗時保留原本的 SVG
   ============================================================ */
(function () {
  "use strict";
  const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

  import(THREE_URL)
    .then((THREE) => {
      try { boot(THREE); }
      catch (err) { console.warn("[3D] 初始化失敗，改用 2D 版", err); }
    })
    .catch((err) => console.warn("[3D] Three.js 載入失敗，改用 2D 版", err));

  function boot(THREE) {
    const V3 = THREE.Vector3;
    const TAU = Math.PI * 2;
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const rand = mulberry(20261218);

    function mulberry(seed) {
      return function () {
        seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    function noise3(x, y, z) {
      return Math.sin(x * 1.7 + z * 0.9) * 0.5 + Math.sin(z * 2.3 - x * 1.1 + y * 1.3) * 0.3 +
        Math.sin((x + z) * 3.7 + y) * 0.15 + Math.sin(x * 6.1 - y * 4.3 + z * 5.2) * 0.07;
    }

    /* ---------------- 共用 renderer ---------------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    let bufW = 0, bufH = 0;
    function ensureBuffer(w, h) {
      if (w <= bufW && h <= bufH) return;
      bufW = Math.max(bufW, Math.ceil(w)); bufH = Math.max(bufH, Math.ceil(h));
      renderer.setSize(bufW, bufH, false);
    }

    /* 環境光貼圖：柔和天空棚 */
    const envMap = (() => {
      const pm = new THREE.PMREMGenerator(renderer);
      const s = new THREE.Scene();
      const geo = new THREE.SphereGeometry(10, 32, 16);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {},
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
        fragmentShader: "varying vec3 vP; void main(){ float h=vP.y; vec3 top=vec3(0.62,0.80,1.0); vec3 hor=vec3(1.0,0.96,0.90); vec3 gnd=vec3(0.55,0.62,0.48); vec3 c = h>0.0 ? mix(hor, top, pow(h,0.6)) : mix(hor, gnd, pow(-h,0.5)); gl_FragColor=vec4(c*1.15,1.0);}"
      });
      s.add(new THREE.Mesh(geo, mat));
      const panel = (x, y, z, w, h, c) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
        m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
      };
      panel(5, 7, 4, 5, 3, 0xffffff);
      panel(-6, 4, 3, 3, 3, 0xfff1dd);
      panel(0, 3, -7, 6, 2, 0xdff1ff);
      const rt = pm.fromScene(s, 0.035);
      pm.dispose();
      return rt.texture;
    })();

    /* ---------------- 小工具：材質與幾何 ---------------- */
    const matCache = {};
    function mat(color, o = {}) {
      const key = color + JSON.stringify(o);
      if (matCache[key] && !o.unique) return matCache[key];
      const params = Object.assign({ color, roughness: 0.62, metalness: 0 }, o);
      delete params.unique;
      const m = o.physical || o.transmission || o.sheen || o.clearcoat
        ? new THREE.MeshPhysicalMaterial(params)
        : new THREE.MeshStandardMaterial(params);
      if (params.physical !== undefined) delete m.physical;
      if (!o.unique) matCache[key] = m;
      return m;
    }
    function roundedBox(w, h, d, r, seg = 5) {
      r = Math.min(r, w / 2, h / 2, d / 2);
      const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
      const p = g.attributes.position, n = g.attributes.normal;
      const v = new V3(), c = new V3(), ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
      for (let i = 0; i < p.count; i += 1) {
        v.fromBufferAttribute(p, i);
        c.set(THREE.MathUtils.clamp(v.x, -ix, ix), THREE.MathUtils.clamp(v.y, -iy, iy), THREE.MathUtils.clamp(v.z, -iz, iz));
        v.sub(c);
        if (v.lengthSq() < 1e-12) v.set(0, 1, 0);
        v.normalize();
        n.setXYZ(i, v.x, v.y, v.z);
        v.multiplyScalar(r).add(c);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      return g;
    }
    function starShape(outer = 1, inner = 0.48, points = 5) {
      const s = new THREE.Shape();
      for (let i = 0; i < points * 2; i += 1) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (Math.PI / points) * i + Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
      }
      return s;
    }
    const STAR_GEO = (() => {
      const g = new THREE.ExtrudeGeometry(starShape(1, 0.5), { depth: 0.32, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.14, bevelSegments: 4, curveSegments: 1 });
      g.center();
      g.computeVertexNormals();
      return g;
    })();
    function heartShape() {
      const s = new THREE.Shape();
      s.moveTo(0, -0.9);
      s.bezierCurveTo(-0.2, -0.65, -1, -0.25, -1, 0.25);
      s.bezierCurveTo(-1, 0.75, -0.35, 0.95, 0, 0.5);
      s.bezierCurveTo(0.35, 0.95, 1, 0.75, 1, 0.25);
      s.bezierCurveTo(1, -0.25, 0.2, -0.65, 0, -0.9);
      return s;
    }
    const HEART_GEO = (() => {
      const g = new THREE.ExtrudeGeometry(heartShape(), { depth: 0.3, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.12, bevelSegments: 4, curveSegments: 10 });
      g.center(); g.computeVertexNormals(); return g;
    })();
    function mesh(geo, material, x = 0, y = 0, z = 0) {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }
    function glowTexture(inner = "rgba(255,244,214,1)", outer = "rgba(255,220,150,0)") {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, inner); gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, "0.55)")); gr.addColorStop(1, outer);
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    const GLOW_TEX = glowTexture();
    function glowSprite(size, color = 0xffffff, opacity = 1) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.set(size, size, 1); return s;
    }
    function textSprite(text, color = "#6b5ca8", size = 0.5) {
      const c = document.createElement("canvas"); c.width = 256; c.height = 128;
      const g = c.getContext("2d");
      g.font = "900 92px 'Baloo 2', 'Nunito', system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 14; g.strokeStyle = "rgba(255,255,255,0.95)"; g.strokeText(text, 128, 66);
      g.fillStyle = color; g.fillText(text, 128, 66);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
      s.scale.set(size * 2, size, 1); return s;
    }
    function shadowify(root) {
      root.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow !== false; o.receiveShadow = true; } });
    }

    /* ============================================================
       圓圓 3D 熊熊（絨毛材質 + 骨架式關節動畫）
       ============================================================ */
    const FUR = mat("#f3d4a0", { sheen: 1, sheenColor: new THREE.Color("#fff4dc"), sheenRoughness: 0.45, roughness: 0.88 });
    const FUR_DARK = mat("#e6bd80", { sheen: 1, sheenColor: new THREE.Color("#fff0d0"), sheenRoughness: 0.5, roughness: 0.9 });
    const CREAM = mat("#fff4df", { sheen: 1, sheenColor: new THREE.Color("#ffffff"), sheenRoughness: 0.4, roughness: 0.85 });
    const PINK_IN = mat("#ffc2b0", { roughness: 0.8 });
    const EYE = mat("#2c1f19", { roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
    const NOSE = mat("#6a4330", { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
    const WHITE_GLOSS = mat("#ffffff", { roughness: 0.1, emissive: "#ffffff", emissiveIntensity: 0.6 });
    const BLUSH = new THREE.MeshBasicMaterial({ color: "#ff9a8a", transparent: true, opacity: 0.42, depthWrite: false });
    const SCARF = mat("#f6775f", { sheen: 1, sheenColor: new THREE.Color("#ffc0b0"), roughness: 0.75 });
    const GOLD = mat("#ffcd4a", { metalness: 0.25, roughness: 0.28, emissive: "#ff9d00", emissiveIntensity: 0.18, clearcoat: 1 });

    function makeBear() {
      const root = new THREE.Group();
      const body = new THREE.Group(); root.add(body);
      // 身體
      const torso = mesh(new THREE.SphereGeometry(0.56, 48, 32), FUR, 0, 0.62, 0);
      torso.scale.set(1, 1.04, 0.9); body.add(torso);
      const belly = mesh(new THREE.SphereGeometry(0.4, 40, 24), CREAM, 0, 0.56, 0.26);
      belly.scale.set(1, 1.05, 0.55); body.add(belly);
      const badge = mesh(STAR_GEO, GOLD, 0, 0.6, 0.47); badge.scale.setScalar(0.11); body.add(badge);
      // 腳
      const legs = [];
      [-1, 1].forEach((s) => {
        const leg = new THREE.Group(); leg.position.set(0.27 * s, 0.22, 0.18); body.add(leg);
        const foot = mesh(new THREE.SphereGeometry(0.2, 32, 20), FUR, 0, 0, 0.05); foot.scale.set(1, 0.8, 1.2); leg.add(foot);
        const pad = mesh(new THREE.CircleGeometry(0.11, 24), CREAM, 0, -0.01, 0.285); leg.add(pad);
        legs.push(leg);
      });
      // 手臂（肩膀關節）
      const arms = [];
      [-1, 1].forEach((s) => {
        const shoulder = new THREE.Group(); shoulder.position.set(0.44 * s, 0.86, 0.04); body.add(shoulder);
        const arm = mesh(new THREE.CapsuleGeometry(0.13, 0.26, 8, 20), FUR, 0, -0.2, 0); shoulder.add(arm);
        const paw = mesh(new THREE.SphereGeometry(0.075, 20, 12), CREAM, 0, -0.36, 0.08); paw.scale.set(1, 0.8, 0.6); shoulder.add(paw);
        shoulder.userData.side = s;
        shoulder.userData.paw = paw;
        arms.push(shoulder);
      });
      // 圍巾
      const scarf = mesh(new THREE.TorusGeometry(0.4, 0.085, 16, 48), SCARF, 0, 1.06, 0.02);
      scarf.rotation.x = Math.PI / 2 - 0.12; scarf.scale.set(1, 1, 0.9); body.add(scarf);
      const tail = mesh(roundedBox(0.14, 0.32, 0.06, 0.03), SCARF, 0.22, 0.86, 0.4); tail.rotation.set(0.25, 0, -0.18); body.add(tail);
      // 頭
      const head = new THREE.Group(); head.position.set(0, 1.12, 0); body.add(head);
      const skull = mesh(new THREE.SphereGeometry(0.5, 56, 36), FUR, 0, 0.36, 0); skull.scale.set(1.08, 0.96, 0.95); head.add(skull);
      const ears = [];
      [-1, 1].forEach((s) => {
        const ear = new THREE.Group(); ear.position.set(0.36 * s, 0.72, -0.04); head.add(ear);
        const e = mesh(new THREE.SphereGeometry(0.17, 28, 18), FUR_DARK); e.scale.set(1, 1, 0.6); ear.add(e);
        const ei = mesh(new THREE.SphereGeometry(0.1, 24, 14), PINK_IN, 0, -0.01, 0.07); ei.scale.set(1, 1, 0.4); ear.add(ei);
        ear.rotation.z = -0.25 * s; ears.push(ear);
      });
      const muzzle = mesh(new THREE.SphereGeometry(0.2, 40, 24), CREAM, 0, 0.24, 0.4); muzzle.scale.set(1.2, 0.85, 0.8); head.add(muzzle);
      const nose = mesh(new THREE.SphereGeometry(0.065, 24, 16), NOSE, 0, 0.31, 0.55); nose.scale.set(1.3, 0.85, 0.9); head.add(nose);
      const mouth = mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 20, Math.PI), NOSE, 0, 0.2, 0.555); mouth.rotation.z = Math.PI; head.add(mouth);
      const eyes = [];
      [-1, 1].forEach((s) => {
        const eye = new THREE.Group(); eye.position.set(0.19 * s, 0.42, 0.44); head.add(eye);
        const ball = mesh(new THREE.SphereGeometry(0.058, 24, 16), EYE); ball.scale.set(0.9, 1.1, 0.6); eye.add(ball);
        const hi = mesh(new THREE.SphereGeometry(0.018, 12, 8), WHITE_GLOSS, 0.018 * s + 0.01, 0.026, 0.03); eye.add(hi);
        eye.rotation.y = 0.18 * s;
        eyes.push(eye);
      });
      [-1, 1].forEach((s) => {
        const b = new THREE.Mesh(new THREE.CircleGeometry(0.075, 24), BLUSH);
        b.position.set(0.3 * s, 0.26, 0.43); b.rotation.y = 0.55 * s; b.scale.set(1.35, 0.8, 1); head.add(b);
      });
      const tuft = mesh(new THREE.TorusGeometry(0.06, 0.022, 8, 16, Math.PI * 1.3), FUR_DARK, 0.02, 0.86, 0.1); tuft.rotation.set(0, 0.4, 0.6); head.add(tuft);

      // 配件
      const props = {};
      props.star = mesh(STAR_GEO, GOLD, 0, 0.66, 0.62); props.star.scale.setScalar(0.16); body.add(props.star);
      props.book = new THREE.Group();
      const bookA = mesh(roundedBox(0.34, 0.44, 0.05, 0.02), mat("#7fb6ff", { roughness: 0.5 }), -0.17, 0, 0); bookA.rotation.y = 0.35;
      const bookB = mesh(roundedBox(0.34, 0.44, 0.05, 0.02), mat("#ff9fbc", { roughness: 0.5 }), 0.17, 0, 0); bookB.rotation.y = -0.35;
      const pages = mesh(roundedBox(0.6, 0.4, 0.06, 0.02), mat("#fffaf0", { roughness: 0.9 }), 0, 0, 0.03);
      props.book.add(bookA, bookB, pages); props.book.position.set(0, 0.62, 0.62); props.book.rotation.x = -0.6; body.add(props.book);
      props.umbrella = new THREE.Group();
      const canopy = mesh(new THREE.SphereGeometry(0.62, 40, 12, 0, TAU, 0, Math.PI / 2.4), mat("#8fd0ff", { roughness: 0.45, side: THREE.DoubleSide }), 0, 0.72, 0);
      const handle = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 10), mat("#8a5c36"), 0, 0.4, 0);
      const hook = mesh(new THREE.TorusGeometry(0.06, 0.02, 8, 16, Math.PI), mat("#8a5c36"), 0.06, -0.1, 0); hook.rotation.z = Math.PI;
      const knob = mesh(new THREE.SphereGeometry(0.05, 12, 8), mat("#ff9fbc"), 0, 1.36, 0);
      props.umbrella.add(canopy, handle, hook, knob);
      // 傘握在右手掌：傘的 +y 對齊手臂往外的方向
      props.umbrella.position.set(0, -0.34, 0.06); props.umbrella.rotation.x = Math.PI; arms[1].add(props.umbrella);
      props.hearts = [0, 1, 2].map((i) => {
        const h = mesh(HEART_GEO, mat("#ff7fa6", { roughness: 0.3, clearcoat: 1, emissive: "#ff4f86", emissiveIntensity: 0.25 }));
        h.scale.setScalar(0.12); h.userData.phase = i / 3; root.add(h); return h;
      });
      props.zzz = [0, 1, 2].map((i) => { const z = textSprite("Z", "#8d7be0", 0.22 + i * 0.06); z.userData.phase = i / 3; root.add(z); return z; });
      props.hug = mesh(HEART_GEO, mat("#ff9fbc", { roughness: 0.3, clearcoat: 1, emissive: "#ff6d9a", emissiveIntensity: 0.3 }), 0, 0.7, 0.6);
      props.hug.scale.setScalar(0.18); body.add(props.hug);
      Object.values(props).flat().forEach((p) => { p.visible = false; });
      shadowify(root);

      const pose = { armL: 0.25, armR: 0.25, armLz: 0, armRz: 0, headX: 0, headZ: 0, bodyY: 0, lean: 0, eyeOpen: 1, earDroop: 0 };
      const target = Object.assign({}, pose);
      let state = "idle", stateT = 0, blink = 2;

      function setState(s) {
        if (s === state) return;
        state = s; stateT = 0;
      }
      function update(dt, t) {
        stateT += dt;
        const breathe = Math.sin(t * 2.2) * 0.012;
        Object.assign(target, { armL: 0.18, armR: 0.18, armLz: 0, armRz: 0, headX: 0, headZ: Math.sin(t * 0.9) * 0.05, bodyY: 0, lean: 0, eyeOpen: 1, earDroop: 0 });
        const show = { star: false, book: false, umbrella: false, hearts: false, zzz: false, hug: false };
        switch (state) {
          case "wave":
            target.armR = -2.6 + Math.sin(t * 9) * 0.35; target.armRz = 0.3; target.headZ = 0.12; break;
          case "happy": case "clap":
            target.armL = -1.25; target.armR = -1.25; target.armLz = 0.5 + Math.sin(t * 14) * 0.22; target.armRz = -0.5 - Math.sin(t * 14) * 0.22;
            target.bodyY = Math.abs(Math.sin(t * 7)) * 0.12; break;
          case "cheer":
            target.armL = -2.7; target.armR = -2.7; target.armLz = -0.25; target.armRz = 0.25;
            target.bodyY = Math.abs(Math.sin(t * 6)) * 0.18; show.hearts = true; break;
          case "shy":
            target.armL = -2.15; target.armR = -2.15; target.armLz = 0.7; target.armRz = -0.7; target.headX = 0.25; target.headZ = 0.18 + Math.sin(t * 5) * 0.06; break;
          case "feed":
            target.armL = -0.95; target.armR = -0.95; target.armLz = 0.45; target.armRz = -0.45; target.headX = 0.2; show.star = true; break;
          case "study":
            target.armL = -0.9; target.armR = -0.9; target.armLz = 0.42; target.armRz = -0.42; target.headX = 0.32; show.book = true; break;
          case "sleep":
            target.headX = 0.3; target.headZ = 0.3; target.eyeOpen = 0.08; target.lean = 0.06; target.armL = 0.1; target.armR = 0.1; show.zzz = true; break;
          case "hug":
            target.armL = -1.35; target.armR = -1.35; target.armLz = -0.85; target.armRz = 0.85; target.bodyY = Math.abs(Math.sin(t * 3)) * 0.05; show.hug = true; break;
          case "sad":
            target.headX = 0.45; target.eyeOpen = 0.55; target.earDroop = 0.5; target.armL = 0.05; target.armR = 0.05; target.lean = 0.05; break;
          case "umbrella":
            target.armR = -2.75; target.armRz = -0.05; target.headX = 0.12; show.umbrella = true; break;
          default: break;
        }
        // 眨眼
        blink -= dt;
        let blinkMul = 1;
        if (blink < 0.14) blinkMul = Math.abs(blink - 0.07) / 0.07;
        if (blink < 0) blink = 2 + rand() * 3;
        const k = 1 - Math.pow(0.0008, dt);
        Object.keys(pose).forEach((key) => { pose[key] = lerp(pose[key], target[key], k); });
        arms[0].rotation.x = pose.armL; arms[1].rotation.x = pose.armR;
        arms[0].rotation.z = -0.25 + pose.armLz; arms[1].rotation.z = 0.25 + pose.armRz;
        head.rotation.x = pose.headX; head.rotation.z = pose.headZ;
        body.position.y = pose.bodyY + breathe;
        body.rotation.x = pose.lean;
        torso.scale.set(1 + breathe, 1.04 - breathe, 0.9);
        eyes.forEach((e) => { e.scale.y = Math.max(0.06, pose.eyeOpen * blinkMul); });
        ears.forEach((e, i) => { e.rotation.z = (-0.25 - pose.earDroop * 0.6) * (i ? 1 : -1); });
        Object.entries(show).forEach(([key, on]) => {
          const p = props[key]; (Array.isArray(p) ? p : [p]).forEach((o) => { o.visible = on; });
        });
        if (show.star) { props.star.rotation.y = t * 2; props.star.position.y = 0.7 + Math.sin(t * 4) * 0.03; }
        if (show.hearts) props.hearts.forEach((h) => {
          const ph = (t * 0.7 + h.userData.phase) % 1;
          h.position.set(Math.sin(ph * 9 + h.userData.phase * 6) * 0.5, 1.6 + ph * 1.1, 0.3);
          h.scale.setScalar(0.12 * Math.sin(ph * Math.PI)); h.rotation.y = t * 2;
        });
        if (show.zzz) props.zzz.forEach((z) => {
          const ph = (t * 0.35 + z.userData.phase) % 1;
          z.position.set(0.5 + ph * 0.5, 1.9 + ph * 0.8, 0.2);
          z.material.opacity = Math.sin(ph * Math.PI);
        });
        if (show.hug) { const s = 0.16 + Math.sin(t * 6) * 0.03; props.hug.scale.setScalar(s); props.hug.position.y = 1.0; props.hug.position.z = 0.7; }
      }
      return { root, setState, update, hit: [torso, skull, belly, muzzle] };
    }

    /* ============================================================
       小島道具
       ============================================================ */
    const WOOD = mat("#d9a86b", { roughness: 0.78 });
    const WOOD_DARK = mat("#9a6b42", { roughness: 0.8 });
    const WOOD_MID = mat("#b9854f", { roughness: 0.8 });
    const STONE = mat("#e9eef0", { roughness: 0.85 });
    const LEAF = mat("#7cc753", { roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color("#d8ffb0") });
    const LEAF_2 = mat("#92d662", { roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color("#e6ffc8") });
    const PINK_LEAF = mat("#ffb3d3", { roughness: 0.7, sheen: 0.7, sheenColor: new THREE.Color("#fff0f7") });
    const WARM_LIGHT = mat("#fff0b8", { emissive: "#ffcf6b", emissiveIntensity: 1.6, roughness: 0.3 });

    function blobCanopy(material, r, count, spread, seed) {
      const g = new THREE.Group();
      const rr = mulberry(seed);
      for (let i = 0; i < count; i += 1) {
        const s = r * (0.62 + rr() * 0.45);
        const m = mesh(new THREE.IcosahedronGeometry(s, 4), material,
          (rr() - 0.5) * spread, (rr() - 0.3) * spread * 0.7, (rr() - 0.5) * spread);
        g.add(m);
      }
      return g;
    }
    function makeTree(leafMat, accent, seed) {
      const g = new THREE.Group();
      const trunk = mesh(new THREE.CylinderGeometry(0.08, 0.15, 1.1, 14), WOOD_DARK, 0, 0.55, 0);
      trunk.rotation.z = 0.06; g.add(trunk);
      const branch = mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.45, 10), WOOD_DARK, 0.15, 0.85, 0); branch.rotation.z = -0.8; g.add(branch);
      const canopy = blobCanopy(leafMat, 0.42, 6, 0.8, seed); canopy.position.y = 1.35; g.add(canopy);
      if (accent) {
        const rr = mulberry(seed + 7);
        for (let i = 0; i < 7; i += 1) {
          const a = rr() * TAU, y = 1.15 + rr() * 0.6;
          const f = mesh(new THREE.SphereGeometry(0.06, 14, 10), accent, Math.cos(a) * 0.62, y, Math.sin(a) * 0.62);
          g.add(f);
        }
      }
      return g;
    }
    function makeHouse(scale, roofColor) {
      const g = new THREE.Group();
      const W = 1.4 * scale, H = 1.0 * scale, D = 1.1 * scale;
      const walls = mesh(roundedBox(W, H, D, 0.08 * scale), mat("#f3d6a6", { roughness: 0.75 }), 0, H / 2, 0); g.add(walls);
      // 木紋橫條
      for (let i = 1; i < 4; i += 1) {
        const plank = mesh(roundedBox(W + 0.02, 0.025 * scale, D + 0.02, 0.01), mat("#e2bd84"), 0, (H / 4) * i, 0);
        g.add(plank);
      }
      // 屋頂（擠出三角形）
      const roofShape = new THREE.Shape();
      roofShape.moveTo(-W / 2 - 0.16 * scale, 0); roofShape.lineTo(0, 0.78 * scale); roofShape.lineTo(W / 2 + 0.16 * scale, 0); roofShape.lineTo(-W / 2 - 0.16 * scale, 0);
      const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: D + 0.24 * scale, bevelEnabled: true, bevelThickness: 0.06 * scale, bevelSize: 0.06 * scale, bevelSegments: 3 });
      roofGeo.translate(0, 0, -(D + 0.24 * scale) / 2);
      const roof = mesh(roofGeo, mat(roofColor, { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.4 }), 0, H - 0.02, 0); g.add(roof);
      // 門
      const doorShape = new THREE.Shape();
      const dw = 0.34 * scale, dh = 0.56 * scale;
      doorShape.moveTo(-dw / 2, 0); doorShape.lineTo(-dw / 2, dh - dw / 2); doorShape.absarc(0, dh - dw / 2, dw / 2, Math.PI, 0, true); doorShape.lineTo(dw / 2, 0);
      const door = mesh(new THREE.ExtrudeGeometry(doorShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }),
        mat("#6f9bdd", { roughness: 0.4, clearcoat: 0.6 }), 0, 0.02, D / 2 - 0.01);
      g.add(door);
      const knob = mesh(new THREE.SphereGeometry(0.025 * scale, 12, 8), GOLD, dw * 0.28, dh * 0.45, D / 2 + 0.05); g.add(knob);
      // 窗（會發光）
      [-1, 1].forEach((s) => {
        const frame = mesh(roundedBox(0.3 * scale, 0.3 * scale, 0.05, 0.04), mat("#ffffff", { roughness: 0.5 }), s * W * 0.32, H * 0.58, D / 2 + 0.01);
        const glass = mesh(roundedBox(0.22 * scale, 0.22 * scale, 0.04, 0.03), WARM_LIGHT, s * W * 0.32, H * 0.58, D / 2 + 0.03);
        const box = mesh(roundedBox(0.34 * scale, 0.08 * scale, 0.12 * scale, 0.03), WOOD_MID, s * W * 0.32, H * 0.4, D / 2 + 0.07);
        g.add(frame, glass, box);
        [-1, 0, 1].forEach((k) => {
          const fl = mesh(new THREE.SphereGeometry(0.035 * scale, 10, 8), mat(["#ff8fb6", "#ffd45e", "#c5a8ff"][k + 1]), s * W * 0.32 + k * 0.09 * scale, H * 0.45, D / 2 + 0.08);
          g.add(fl);
        });
      });
      // 圓窗
      const round = mesh(new THREE.TorusGeometry(0.13 * scale, 0.03 * scale, 10, 28), mat("#ffffff"), 0, H + 0.32 * scale, D / 2 + 0.14 * scale);
      const roundGlass = mesh(new THREE.CircleGeometry(0.13 * scale, 28), WARM_LIGHT, 0, H + 0.32 * scale, D / 2 + 0.13 * scale);
      g.add(round, roundGlass);
      return { group: g, W, H, D };
    }

    function buildProps(groundAt) {
      const P = {};
      const place = (id, obj, x, z, rotY = 0, yOff = 0) => {
        const holder = new THREE.Group();
        holder.add(obj);
        holder.position.set(x, groundAt(x, z) + yOff, z);
        holder.rotation.y = rotY;
        P[id] = { holder, obj, shown: 0, target: 0, pop: 0 };
        return holder;
      };

      // Lv1 小木牌
      const sign = new THREE.Group();
      sign.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.6, 10), WOOD_DARK, 0, 0.3, 0));
      sign.add(mesh(roundedBox(0.62, 0.32, 0.07, 0.05), WOOD, 0, 0.55, 0.03));
      sign.add(mesh(roundedBox(0.42, 0.035, 0.02, 0.01), WOOD_DARK, 0, 0.6, 0.075));
      sign.add(mesh(roundedBox(0.3, 0.035, 0.02, 0.01), WOOD_DARK, -0.05, 0.51, 0.075));
      place("sign", sign, -1.95, 1.75, 0.35);

      // Lv1 草地小花
      const flowers = new THREE.Group();
      const fr = mulberry(77);
      const petalCols = ["#ff9ec6", "#ffd45e", "#c5a8ff", "#ffffff", "#8fd8ff"];
      const flowerSpots = [[-2.6, 1.1], [-2.3, 2.1], [-1.2, 2.6], [1.9, 2.0], [2.5, 1.2], [-0.6, -2.7], [1.1, -2.6], [-2.9, -0.4], [2.2, -2.0], [0.7, 2.9], [-1.5, 0.9], [2.9, -0.5], [-0.4, 1.9], [1.7, 0.2]];
      flowerSpots.forEach(([x, z], i) => {
        const f = new THREE.Group();
        const h = 0.1 + fr() * 0.08;
        f.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, h, 6), LEAF, 0, h / 2, 0));
        const col = mat(petalCols[i % petalCols.length], { roughness: 0.55 });
        for (let k = 0; k < 5; k += 1) {
          const a = (k / 5) * TAU;
          const p = mesh(new THREE.SphereGeometry(0.045, 12, 8), col, Math.cos(a) * 0.05, h, Math.sin(a) * 0.05);
          p.scale.set(1, 0.45, 1); f.add(p);
        }
        f.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), mat("#ffcf4a"), 0, h + 0.015, 0));
        f.position.set(x, groundAt(x, z) - 0.02, z);
        f.scale.setScalar(1.6);
        flowers.add(f);
      });
      P.wildflower = { holder: flowers, obj: flowers, shown: 0, target: 0, pop: 0, absolute: true };

      // Lv2 石板路
      const path = new THREE.Group();
      [[0.15, 0.55], [0.05, 1.15], [0.12, 1.75], [0.02, 2.35], [0.1, 2.9]].forEach(([x, z], i) => {
        const s = mesh(new THREE.CylinderGeometry(0.22 - i * 0.008, 0.24 - i * 0.008, 0.06, 24), STONE, x, groundAt(x, z) + 0.01, z);
        s.scale.set(1.25, 1, 0.8); s.rotation.y = i * 0.7; path.add(s);
      });
      P.path = { holder: path, obj: path, shown: 0, target: 0, pop: 0, absolute: true };

      // Lv2 小樹
      place("tree", makeTree(LEAF, mat("#ff6f6f", { roughness: 0.35, clearcoat: 1 }), 11), -1.85, -1.0, 0.4);

      // Lv2 小燈
      const lamp = new THREE.Group();
      lamp.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.0, 10), mat("#5e4a3a", { metalness: 0.4, roughness: 0.5 }), 0, 0.5, 0));
      lamp.add(mesh(roundedBox(0.2, 0.24, 0.2, 0.04), WARM_LIGHT, 0, 1.1, 0));
      const lampCap = mesh(new THREE.ConeGeometry(0.17, 0.12, 4), mat("#5e4a3a", { metalness: 0.4, roughness: 0.5 }), 0, 1.28, 0); lampCap.rotation.y = Math.PI / 4; lamp.add(lampCap);
      const lampGlow = glowSprite(1.1, 0xffd98a, 0.75); lampGlow.position.y = 1.1; lamp.add(lampGlow);
      const lampLight = new THREE.PointLight(0xffc56b, 2.4, 3.2, 2); lampLight.position.y = 1.1; lamp.add(lampLight);
      lamp.userData.light = lampLight; lamp.userData.glow = lampGlow;
      place("lamp", lamp, 1.0, 0.45);

      // Lv3 小木屋 + 小屋
      const house = new THREE.Group();
      const main = makeHouse(1, "#6f93d4"); house.add(main.group);
      const annex = makeHouse(0.68, "#7ea3e0"); annex.group.position.set(1.25, 0, 0.12); house.add(annex.group);
      const chimney = mesh(roundedBox(0.18, 0.4, 0.18, 0.03), mat("#c98a64"), 0.38, 1.45, -0.15); house.add(chimney);
      const smoke = [0, 1, 2, 3].map((i) => {
        const s = mesh(new THREE.SphereGeometry(0.09, 16, 12), mat("#ffffff", { transparent: true, opacity: 0.7, roughness: 1, unique: true }), 0.38, 1.7, -0.15);
        s.castShadow = false; s.userData.phase = i / 4; house.add(s); return s;
      });
      house.userData.smoke = smoke;
      place("house", house, -0.15, -1.15, 0.05);

      // Lv4 木平台
      const deck = new THREE.Group();
      for (let i = 0; i < 6; i += 1) deck.add(mesh(roundedBox(0.2, 0.07, 1.1, 0.025), i % 2 ? WOOD : mat("#e0b27a", { roughness: 0.78 }), -0.55 + i * 0.22, 0.12, 0));
      [[-0.55, -0.45], [0.55, -0.45], [-0.55, 0.45], [0.55, 0.45]].forEach(([x, z]) => deck.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 10), WOOD_DARK, x, -0.3, z)));
      place("deck", deck, 2.75, 0.55, -0.25);

      // Lv4 碼頭
      const dock = new THREE.Group();
      for (let i = 0; i < 9; i += 1) dock.add(mesh(roundedBox(0.2, 0.06, 0.72, 0.02), i % 2 ? WOOD : mat("#e0b27a", { roughness: 0.78 }), i * 0.22, 0, 0));
      [0, 1.7].forEach((x) => [-0.32, 0.32].forEach((z) => {
        dock.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 12), WOOD_DARK, x, -0.45, z));
        dock.add(mesh(new THREE.TorusGeometry(0.07, 0.02, 8, 16), mat("#e9e2d2"), x, -0.25, z));
      }));
      dock.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 12), WOOD_DARK, 1.75, 0.18, 0.32));
      const dockHolder = new THREE.Group(); dockHolder.add(dock);
      dockHolder.position.set(3.35, -0.52, 0.95); dockHolder.rotation.y = -0.55; dockHolder.rotation.z = -0.1;
      P.dock = { holder: dockHolder, obj: dock, shown: 0, target: 0, pop: 0, absolute: true };

      // Lv4 小船
      const boat = new THREE.Group();
      const hullPts = [];
      for (let i = 0; i <= 12; i += 1) { const a = (i / 12) * (Math.PI / 2); hullPts.push(new THREE.Vector2(Math.sin(a) * 0.5 + 0.02, -Math.cos(a) * 0.26)); }
      const hullGeo = new THREE.LatheGeometry(hullPts, 40);
      const hull = mesh(hullGeo, mat("#b9854f", { roughness: 0.6, side: THREE.DoubleSide }), 0, 0, 0); hull.scale.set(1.7, 1, 0.9); boat.add(hull);
      const rim = mesh(new THREE.TorusGeometry(0.52, 0.035, 10, 48), mat("#f3f0ea", { roughness: 0.5 }), 0, 0, 0); rim.rotation.x = Math.PI / 2; rim.scale.set(1.7, 0.9, 1); boat.add(rim);
      boat.add(mesh(roundedBox(0.16, 0.04, 0.8, 0.02), WOOD, 0, -0.03, 0));
      const mast = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 8), WOOD_DARK, 0.1, 0.38, 0); boat.add(mast);
      const sail = new THREE.Shape(); sail.moveTo(0, 0); sail.lineTo(0, 0.6); sail.lineTo(0.42, 0.04); sail.lineTo(0, 0);
      const sailM = mesh(new THREE.ExtrudeGeometry(sail, { depth: 0.01, bevelEnabled: false }), mat("#ffffff", { roughness: 0.6, side: THREE.DoubleSide }), 0.12, 0.12, 0);
      boat.add(sailM);
      const boatHolder = new THREE.Group(); boatHolder.add(boat);
      boatHolder.position.set(4.6, -0.98, 2.45); boatHolder.rotation.y = -0.4; boat.scale.setScalar(0.85);
      P.boat = { holder: boatHolder, obj: boat, shown: 0, target: 0, pop: 0, absolute: true, bob: true };

      // Lv5 朋友的禮物
      const gift = new THREE.Group();
      gift.add(mesh(roundedBox(0.42, 0.36, 0.42, 0.05), mat("#ffc1d6", { roughness: 0.45, clearcoat: 0.6 }), 0, 0.18, 0));
      gift.add(mesh(roundedBox(0.46, 0.08, 0.46, 0.03), mat("#ffd7e4", { roughness: 0.45 }), 0, 0.37, 0));
      gift.add(mesh(new THREE.BoxGeometry(0.08, 0.41, 0.44), mat("#ff7fa6", { roughness: 0.35 }), 0, 0.2, 0));
      gift.add(mesh(new THREE.BoxGeometry(0.44, 0.41, 0.08), mat("#ff7fa6", { roughness: 0.35 }), 0, 0.2, 0));
      [-1, 1].forEach((s) => { const bow = mesh(new THREE.TorusGeometry(0.08, 0.03, 10, 20), mat("#ff7fa6", { roughness: 0.35 }), 0.08 * s, 0.47, 0); bow.rotation.set(0, Math.PI / 2, 0.5 * s); gift.add(bow); });
      place("gift", gift, -0.75, 2.2, 0.4);

      // Lv5 星星燈串
      const lights = new THREE.Group();
      const a = new V3(-0.78, 1.02, 0.64), b = new V3(1.55, 0.72, 0.52);
      const curve = new THREE.QuadraticBezierCurve3(a, new V3(0.4, 0.6, 0.75), b);
      lights.add(mesh(new THREE.TubeGeometry(curve, 30, 0.008, 6), mat("#8a6a4a")));
      const starCols = ["#ffd45e", "#ff9ec6", "#8fd8ff", "#9af0c0", "#c5a8ff"];
      for (let i = 1; i < 9; i += 1) {
        const p = curve.getPoint(i / 9);
        const c = starCols[i % starCols.length];
        const s = mesh(STAR_GEO, mat(c, { emissive: c, emissiveIntensity: 0.9, roughness: 0.3 }), p.x, p.y - 0.07, p.z);
        s.scale.setScalar(0.06); lights.add(s);
      }
      const lightsHolder = new THREE.Group(); lightsHolder.add(lights);
      lightsHolder.position.set(-0.15, groundAt(-0.15, -1.15), -1.15); lightsHolder.rotation.y = 0.05;
      P.starlights = { holder: lightsHolder, obj: lights, shown: 0, target: 0, pop: 0, absolute: true };

      // Lv8 小椅子
      const bench = new THREE.Group();
      [0.12, -0.12].forEach((z) => bench.add(mesh(roundedBox(0.8, 0.05, 0.11, 0.02), WOOD, 0, 0.3, z)));
      [0.48, 0.62].forEach((y) => bench.add(mesh(roundedBox(0.8, 0.07, 0.04, 0.02), WOOD, 0, y, -0.2)));
      [-0.33, 0.33].forEach((x) => {
        bench.add(mesh(roundedBox(0.06, 0.3, 0.3, 0.02), WOOD_DARK, x, 0.15, 0));
        bench.add(mesh(roundedBox(0.05, 0.45, 0.05, 0.02), WOOD_DARK, x, 0.45, -0.2));
      });
      place("bench", bench, 1.55, 1.45, -0.6);

      // Lv12 小花圃
      const bed = new THREE.Group();
      bed.add(mesh(roundedBox(1.0, 0.22, 0.45, 0.08), WOOD_MID, 0, 0.11, 0));
      bed.add(mesh(roundedBox(0.88, 0.05, 0.34, 0.04), mat("#6e4a28", { roughness: 1 }), 0, 0.21, 0));
      for (let i = 0; i < 7; i += 1) {
        const x = -0.36 + i * 0.12, col = mat(petalCols[i % 5], { roughness: 0.5 });
        bed.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.16, 6), LEAF, x, 0.3, (i % 2) * 0.08 - 0.04));
        const head = mesh(new THREE.SphereGeometry(0.06, 14, 10), col, x, 0.39, (i % 2) * 0.08 - 0.04); bed.add(head);
        bed.add(mesh(new THREE.SphereGeometry(0.025, 8, 6), mat("#ffcf4a"), x, 0.42, (i % 2) * 0.08 + 0.0));
      }
      place("flowerbed", bed, -1.35, 1.0, 0.25);

      // Lv16 粉色花樹
      place("tree2", makeTree(PINK_LEAF, mat("#ffffff", { roughness: 0.5 }), 23), -2.45, 0.2, 1.1);

      // Lv20 小郵筒
      const mail = new THREE.Group();
      mail.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 10), WOOD_DARK, 0, 0.3, 0));
      const boxShape = new THREE.Shape(); boxShape.moveTo(-0.18, 0); boxShape.lineTo(-0.18, 0.18); boxShape.absarc(0, 0.18, 0.18, Math.PI, 0, true); boxShape.lineTo(0.18, 0); boxShape.lineTo(-0.18, 0);
      const boxGeo = new THREE.ExtrudeGeometry(boxShape, { depth: 0.5, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }); boxGeo.translate(0, 0, -0.25);
      const mb = mesh(boxGeo, mat("#ff8a80", { roughness: 0.4, clearcoat: 0.8 }), 0, 0.6, 0); mb.rotation.y = Math.PI / 2; mail.add(mb);
      const flag = mesh(roundedBox(0.03, 0.22, 0.12, 0.01), mat("#ffd45e"), 0.24, 0.85, 0.05); mail.add(flag);
      place("mailbox", mail, 0.95, 2.55, -0.3);

      // Lv30 寶箱
      const chest = new THREE.Group();
      chest.add(mesh(roundedBox(0.6, 0.34, 0.4, 0.05), WOOD_MID, 0, 0.17, 0));
      const lid = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.6, 24, 1, false, 0, Math.PI), mat("#d9a86b", { roughness: 0.6 }), 0, 0.34, 0);
      lid.rotation.z = Math.PI / 2; lid.rotation.y = 0; lid.scale.set(1, 1, 1); chest.add(lid);
      chest.add(mesh(roundedBox(0.12, 0.14, 0.05, 0.02), GOLD, 0, 0.33, 0.21));
      [-0.22, 0.22].forEach((x) => chest.add(mesh(roundedBox(0.05, 0.36, 0.42, 0.02), GOLD, x, 0.18, 0)));
      const chestGlow = glowSprite(0.9, 0xffe08a, 0.55); chestGlow.position.y = 0.5; chest.add(chestGlow);
      place("chest", chest, 2.35, -1.75, -0.7);

      // Lv40 彩旗
      const bunting = new THREE.Group();
      const ba = new V3(-1.85, 1.75, -1.0), bb = new V3(1.15, 1.25, -1.0);
      const bcurve = new THREE.QuadraticBezierCurve3(ba, new V3(-0.3, 1.05, -0.6), bb);
      bunting.add(mesh(new THREE.TubeGeometry(bcurve, 30, 0.01, 6), mat("#d8b78a")));
      const flagCols = ["#ff9ec6", "#ffd45e", "#8fe7ff", "#9af0c0", "#c5a8ff"];
      const tri = new THREE.Shape(); tri.moveTo(-0.08, 0); tri.lineTo(0.08, 0); tri.lineTo(0, -0.18); tri.lineTo(-0.08, 0);
      const triGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.01, bevelEnabled: false });
      for (let i = 1; i < 12; i += 1) {
        const p = bcurve.getPoint(i / 12);
        const f = mesh(triGeo, mat(flagCols[i % 5], { roughness: 0.6, side: THREE.DoubleSide }), p.x, p.y, p.z);
        bunting.add(f);
      }
      P.bunting = { holder: bunting, obj: bunting, shown: 0, target: 0, pop: 0, absolute: true };

      // Lv80 蝴蝶
      const flies = new THREE.Group();
      const wingGeo = new THREE.CircleGeometry(0.12, 20);
      [0, 1].forEach((i) => {
        const bf = new THREE.Group();
        const col = mat(i ? "#ffb7e2" : "#8fd8ff", { side: THREE.DoubleSide, roughness: 0.4, emissive: i ? "#ff7fb8" : "#4fb8ff", emissiveIntensity: 0.25 });
        const wl = new THREE.Mesh(wingGeo, col); wl.position.x = -0.1; wl.scale.set(1, 0.75, 1);
        const wr = new THREE.Mesh(wingGeo, col); wr.position.x = 0.1; wr.scale.set(1, 0.75, 1);
        const pl = new THREE.Group(); pl.add(wl); const pr = new THREE.Group(); pr.add(wr);
        bf.add(pl, pr, mesh(new THREE.CapsuleGeometry(0.02, 0.12, 4, 8), mat("#5a4030")));
        bf.userData = { pl, pr, phase: i * Math.PI };
        flies.add(bf);
      });
      P.butterfly = { holder: flies, obj: flies, shown: 0, target: 0, pop: 0, absolute: true, flies: true };

      return P;
    }

    /* ============================================================
       小島場景
       ============================================================ */
    const WEATHER = {
      "weather-perfect": { top: "#62b7ef", mid: "#a9dcfb", bot: "#eaf8ff", sun: 3.4, hemi: 0.75, cloud: "#ffffff", rain: 0, rainbow: 1, dark: 0, water: "#5cc4ef" },
      "weather-bright": { top: "#78c2f0", mid: "#b6e1f9", bot: "#eef9ff", sun: 3.1, hemi: 0.7, cloud: "#ffffff", rain: 0, rainbow: 0, dark: 0, water: "#64c3ec" },
      "weather-cloud": { top: "#93b4cc", mid: "#c3d6e3", bot: "#eaf0f4", sun: 1.8, hemi: 0.65, cloud: "#eef2f6", rain: 0, rainbow: 0, dark: 0.15, water: "#73b6d6" },
      "weather-rain": { top: "#7e95ab", mid: "#aebdcc", bot: "#d9e2ea", sun: 1.1, hemi: 0.6, cloud: "#c9d1da", rain: 0.6, rainbow: 0, dark: 0.35, water: "#6aa7c4" },
      "weather-black": { top: "#2e3555", mid: "#535a7c", bot: "#8a90ad", sun: 0.45, hemi: 0.5, cloud: "#6b7089", rain: 1, rainbow: 0, dark: 0.8, water: "#4c6e8c" }
    };

    function createIsland(opts = {}) {
      const scene = new THREE.Scene();
      scene.environment = envMap;
      scene.environmentIntensity = 0.45;

      // 天空背景（可依天氣重畫）
      const skyCanvas = document.createElement("canvas"); skyCanvas.width = 8; skyCanvas.height = 256;
      const skyTex = new THREE.CanvasTexture(skyCanvas); skyTex.colorSpace = THREE.SRGBColorSpace;
      if (!opts.transparent) scene.background = skyTex;
      scene.fog = new THREE.Fog("#eaf8ff", 38, 95);
      const sky = { top: new THREE.Color(), mid: new THREE.Color(), bot: new THREE.Color() };
      function paintSky() {
        const g = skyCanvas.getContext("2d");
        const gr = g.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, "#" + sky.top.getHexString()); gr.addColorStop(0.55, "#" + sky.mid.getHexString()); gr.addColorStop(1, "#" + sky.bot.getHexString());
        g.fillStyle = gr; g.fillRect(0, 0, 8, 256); skyTex.needsUpdate = true;
        scene.fog.color.copy(sky.bot);
      }

      // 燈光
      const hemi = new THREE.HemisphereLight(0xdff2ff, 0x8a9a6a, 1.0); scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xfff1d6, 3); sun.position.set(6, 10, 5);
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
      scene.add(sun);
      const fill = new THREE.DirectionalLight(0xcfe6ff, 0.6); fill.position.set(-6, 4, -3); scene.add(fill);

      const world = new THREE.Group(); scene.add(world);
      const island = new THREE.Group(); world.add(island);

      // 岩石底座（車削 + 噪聲）
      const R = 3.3;
      const prof = [[0.0, -3.0], [0.35, -2.9], [0.9, -2.6], [1.6, -2.15], [2.3, -1.6], [2.85, -1.05], [3.2, -0.55], [3.32, -0.2], [3.3, 0.0]]
        .map(([r, y]) => new THREE.Vector2(r, y));
      const rockGeo = new THREE.LatheGeometry(prof, 96);
      {
        const p = rockGeo.attributes.position, colors = [];
        const top = new THREE.Color("#e0c49a"), midC = new THREE.Color("#c29a6c"), low = new THREE.Color("#94704f"), c = new THREE.Color();
        for (let i = 0; i < p.count; i += 1) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const r = Math.hypot(x, z);
          if (r > 0.01) {
            const k = 1 + noise3(x * 0.9, y * 1.4, z * 0.9) * 0.07 * clamp01(-y * 1.2);
            p.setX(i, x * k); p.setZ(i, z * k);
          }
          p.setY(i, y + noise3(x * 2, 0, z * 2) * 0.04 * clamp01(-y));
          const t = clamp01(-y / 3);
          c.copy(top).lerp(midC, clamp01(t * 2.2)).lerp(low, clamp01((t - 0.45) * 1.8));
          const band = Math.sin(y * 9 + noise3(x, y, z) * 2) * 0.04;
          c.offsetHSL(0, 0, band);
          colors.push(c.r, c.g, c.b);
        }
        rockGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        rockGeo.computeVertexNormals();
      }
      const rock = mesh(rockGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
      island.add(rock);
      // 岩石上的小石塊
      for (let i = 0; i < 9; i += 1) {
        const a = (i / 9) * TAU + 0.3, y = -0.6 - (i % 3) * 0.45;
        const rr = 3.15 - (i % 3) * 0.55;
        const s = mesh(new THREE.DodecahedronGeometry(0.16 + (i % 4) * 0.05, 1), mat("#d4b48a", { roughness: 0.95 }), Math.cos(a) * rr, y, Math.sin(a) * rr);
        s.scale.set(1.4, 0.8, 1); island.add(s);
      }

      // 草地頂（圓頂 + 不規則邊緣）
      const DOME = 0.2;
      const rimWob = (a) => 1 + Math.sin(a * 7) * 0.018 + Math.sin(a * 13 + 1) * 0.012;
      const groundAt = (x, z) => { const r = Math.hypot(x, z) / R; return 0.05 + DOME * (1 - Math.min(1, r * r)); };
      const grassGeo = new THREE.CylinderGeometry(R + 0.06, R + 0.02, 0.3, 120, 1);
      {
        const p = grassGeo.attributes.position, colors = [];
        const base = new THREE.Color("#8fd65f"), light = new THREE.Color("#b5ea7c"), dark = new THREE.Color("#6dbb49"), c = new THREE.Color();
        for (let i = 0; i < p.count; i += 1) {
          let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const a = Math.atan2(z, x), r = Math.hypot(x, z);
          const w = rimWob(a); x *= w; z *= w;
          if (y > 0) y = 0.05 + DOME * (1 - Math.min(1, (r / R) ** 2)); else y = -0.22;
          p.setXYZ(i, x, y, z);
          const n = noise3(x * 1.3, 0, z * 1.3);
          c.copy(base).lerp(n > 0 ? light : dark, Math.abs(n) * 0.7);
          if (y < 0) c.copy(dark);
          colors.push(c.r, c.g, c.b);
        }
        grassGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        grassGeo.computeVertexNormals();
      }
      const grass = mesh(grassGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, sheen: 0.8, sheenColor: new THREE.Color("#eaffc8"), sheenRoughness: 0.6 }));
      island.add(grass);
      // 草邊下垂（圓潤滴落感）
      const lip = mesh(new THREE.TorusGeometry(R + 0.04, 0.15, 14, 140), mat("#7cc753", { roughness: 0.85 }), 0, -0.16, 0);
      lip.rotation.x = Math.PI / 2; island.add(lip);
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * TAU + rand() * 0.2;
        const d = mesh(new THREE.SphereGeometry(0.14 + rand() * 0.08, 18, 12), mat("#7cc753", { roughness: 0.85 }), Math.cos(a) * (R + 0.02), -0.32 - rand() * 0.12, Math.sin(a) * (R + 0.02));
        d.scale.set(1, 1.4, 1); island.add(d);
      }
      // 草叢小球
      for (let i = 0; i < 18; i += 1) {
        const a = rand() * TAU, r = 1.0 + rand() * 2.0;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const tuft = mesh(new THREE.SphereGeometry(0.08 + rand() * 0.07, 14, 10), rand() > 0.5 ? LEAF : LEAF_2, x, groundAt(x, z), z);
        tuft.scale.y = 0.7; island.add(tuft);
      }

      // 水面
      const water = new THREE.Mesh(new THREE.PlaneGeometry(70, 70, 140, 140),
        new THREE.MeshPhysicalMaterial({ color: "#5cc4ef", roughness: 0.08, metalness: 0, transparent: true, opacity: 0.88, clearcoat: 1, clearcoatRoughness: 0.08 }));
      water.rotation.x = -Math.PI / 2; water.position.y = -1.15; water.receiveShadow = true; world.add(water);
      if (opts.transparent) {
        const ac = document.createElement("canvas"); ac.width = ac.height = 256;
        const ag = ac.getContext("2d"); const gr = ag.createRadialGradient(128, 128, 0, 128, 128, 128);
        gr.addColorStop(0, "#fff"); gr.addColorStop(0.1, "#fff"); gr.addColorStop(0.15, "#000"); gr.addColorStop(1, "#000");
        ag.fillStyle = gr; ag.fillRect(0, 0, 256, 256);
        water.material.alphaMap = new THREE.CanvasTexture(ac); water.material.depthWrite = false; water.material.needsUpdate = true;
      }
      const wpos = water.geometry.attributes.position;
      const wbase = Float32Array.from(wpos.array);
      const foam = new THREE.Mesh(new THREE.RingGeometry(3.05, 3.75, 120, 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
      foam.rotation.x = -Math.PI / 2; foam.position.y = -1.08; world.add(foam);
      const foam2 = foam.clone(); foam2.material = foam.material.clone(); foam2.material.opacity = 0.25; foam2.scale.setScalar(1.18); world.add(foam2);

      // 太陽
      const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1.1, 32, 20), new THREE.MeshBasicMaterial({ color: "#fff3b8", fog: false, transparent: true }));
      sunBall.position.set(9, 8.5, -14); world.add(sunBall);
      const sunGlow = glowSprite(9, 0xfff0c0, 0.9); sunGlow.material.fog = false; sunBall.add(sunGlow);

      // 雲
      const cloudMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, emissive: "#ffffff", emissiveIntensity: 0.18 });
      const clouds = [];
      [[-7, 5.6, -9, 1.3], [2, 7, -13, 1.6], [8.5, 4.6, -6, 1.0], [-11, 3.8, -4, 0.9], [-3, 8, -16, 1.4]].forEach(([x, y, z, s], i) => {
        const cg = new THREE.Group();
        const cr = mulberry(100 + i);
        for (let k = 0; k < 7; k += 1) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 + cr() * 0.5, 24, 16), cloudMat);
          b.position.set((k - 3) * 0.55 + cr() * 0.2, Math.sin((k / 6) * Math.PI) * 0.45 + cr() * 0.15, cr() * 0.4);
          b.scale.y = 0.8; cg.add(b);
        }
        cg.position.set(x, y, z); cg.scale.setScalar(s); cg.userData.base = x; cg.userData.speed = 0.15 + cr() * 0.15;
        world.add(cg); clouds.push(cg);
      });

      // 彩虹
      const rainbow = new THREE.Group();
      ["#ff8a8a", "#ffb36b", "#ffe36b", "#8fe3ae", "#8edbff", "#b99cff"].forEach((c, i) => {
        const band = new THREE.Mesh(new THREE.TorusGeometry(8 - i * 0.32, 0.17, 8, 80, Math.PI),
          new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, fog: false }));
        rainbow.add(band);
      });
      rainbow.position.set(-1, -1.2, -12); world.add(rainbow);

      // 雨
      const RAIN = 900;
      const rainGeo = new THREE.BufferGeometry();
      const rainPos = new Float32Array(RAIN * 6);
      const rainSeed = [];
      for (let i = 0; i < RAIN; i += 1) rainSeed.push({ x: (rand() - 0.5) * 22, y: rand() * 14 - 1, z: (rand() - 0.5) * 16, v: 9 + rand() * 5 });
      rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
      const rainMat = new THREE.LineBasicMaterial({ color: 0xdde8f5, transparent: true, opacity: 0, depthWrite: false });
      const rain = new THREE.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; world.add(rain);

      // 閃光（黑星大雨）
      const flash = new THREE.AmbientLight(0xd8dcff, 0); scene.add(flash);

      // 道具
      const props = buildProps(groundAt);
      Object.values(props).forEach((p) => { island.add(p.holder); p.holder.scale.setScalar(0.0001); p.holder.visible = false; });
      shadowify(island);
      foam.castShadow = foam2.castShadow = false;

      // 熊熊
      const bear = makeBear();
      bear.root.scale.setScalar(0.62);
      bear.root.position.set(-0.45, groundAt(-0.45, 0.85), 0.85);
      bear.root.rotation.y = 0.25;
      island.add(bear.root);

      // 星光粒子（升級時噴發）
      const sparkles = [];
      function burst(at, color = "#ffd45e") {
        for (let i = 0; i < 14; i += 1) {
          const s = mesh(STAR_GEO, mat(color, { emissive: color, emissiveIntensity: 1, roughness: 0.3 }), at.x, at.y + 0.4, at.z);
          s.scale.setScalar(0.07); s.castShadow = false;
          const a = (i / 14) * TAU;
          s.userData = { v: new V3(Math.cos(a) * 1.6, 2.4 + rand() * 1.4, Math.sin(a) * 1.6), life: 1 };
          island.add(s); sparkles.push(s);
        }
      }

      // 互動：拖曳旋轉
      let yaw = opts.yaw ?? -0.18, yawVel = 0, dragging = false, lastX = 0, autoSpin = opts.autoSpin || 0;
      const cur = { w: { ...WEATHER["weather-bright"] } };
      ["top", "mid", "bot"].forEach((k) => sky[k].set(cur.w[k]));
      paintSky();
      let weatherKey = "weather-bright", lightning = 0;

      const api = {
        scene, bear, props, burst, groundAt,
        setWeather(key) { if (WEATHER[key]) weatherKey = key; },
        setPropTarget(id, on, isNew) {
          const p = props[id]; if (!p) return;
          const t = on ? 1 : 0;
          if (t === 1 && p.target === 0 && isNew) { p.pop = 1; const wp = new V3(); p.holder.getWorldPosition(wp); island.worldToLocal(wp); burst(wp); }
          p.target = t;
        },
        pointer: {
          down(x) { dragging = true; lastX = x; yawVel = 0; },
          move(x) { if (!dragging) return; const dx = x - lastX; lastX = x; yaw += dx * 0.008; yawVel = dx * 0.008; },
          up() { dragging = false; }
        },
        update(dt, t) {
          // 天氣過渡
          const w = WEATHER[weatherKey]; const k = 1 - Math.pow(0.05, dt);
          let skyChanged = false;
          ["top", "mid", "bot"].forEach((key) => {
            const before = sky[key].getHex(); sky[key].lerp(new THREE.Color(w[key]), k);
            if (before !== sky[key].getHex()) skyChanged = true;
          });
          if (skyChanged) paintSky();
          ["sun", "hemi", "rain", "rainbow", "dark"].forEach((key) => { cur.w[key] = lerp(cur.w[key], w[key], k); });
          sun.intensity = cur.w.sun; hemi.intensity = cur.w.hemi;
          cloudMat.color.lerp(new THREE.Color(w.cloud), k);
          cloudMat.emissiveIntensity = 0.18 * (1 - cur.w.dark);
          water.material.color.lerp(new THREE.Color(w.water), k);
          sunBall.visible = !opts.transparent && cur.w.dark < 0.5; sunBall.material.opacity = 1 - cur.w.dark;
          sunGlow.material.opacity = 0.9 * (1 - cur.w.dark);
          rainbow.children.forEach((b) => { b.material.opacity = cur.w.rainbow * 0.55; });
          rainbow.visible = !opts.transparent && cur.w.rainbow > 0.02;
          renderer.toneMappingExposure = 1.0 - cur.w.dark * 0.12;
          // 雷光
          if (weatherKey === "weather-black") {
            if (lightning <= 0 && rand() < dt * 0.25) lightning = 0.35;
          }
          lightning = Math.max(0, lightning - dt);
          flash.intensity = lightning > 0 ? (Math.sin(lightning * 60) > 0 ? 2.2 : 0.4) : 0;
          // 雨
          rainMat.opacity = cur.w.rain * 0.7; rain.visible = cur.w.rain > 0.02;
          if (rain.visible) {
            const n = Math.floor(RAIN * cur.w.rain);
            for (let i = 0; i < RAIN; i += 1) {
              const d = rainSeed[i];
              d.y -= d.v * dt; if (d.y < -1.2) d.y = 12 + rand() * 2;
              const vis = i < n ? 1 : 0;
              rainPos.set([d.x, d.y, d.z, d.x - 0.04, d.y + 0.35 * vis, d.z], i * 6);
            }
            rainGeo.attributes.position.needsUpdate = true;
          }
          // 水波
          for (let i = 0; i < wpos.count; i += 1) {
            const x = wbase[i * 3], y = wbase[i * 3 + 1];
            wpos.array[i * 3 + 2] = Math.sin(x * 0.7 + t * 1.2) * 0.05 + Math.sin(y * 0.9 - t * 0.9) * 0.04 + Math.sin((x + y) * 1.9 + t * 2) * 0.015;
          }
          wpos.needsUpdate = true; water.geometry.computeVertexNormals();
          const fs = 1 + Math.sin(t * 1.4) * 0.02; foam.scale.set(fs, fs, 1);
          foam2.scale.setScalar(1.18 + Math.sin(t * 1.1 + 1) * 0.03);
          // 雲
          clouds.forEach((c, i) => { c.position.x = c.userData.base + Math.sin(t * c.userData.speed * 0.3 + i) * 1.6; });
          // 旋轉
          if (!dragging) { yawVel *= Math.pow(0.04, dt); yaw += yawVel + autoSpin * dt; }
          island.rotation.y = yaw;
          island.position.y = Math.sin(t * 0.8) * 0.04;
          // 道具出現動畫（彈跳縮放）
          Object.values(props).forEach((p) => {
            const tgt = p.target;
            if (tgt > 0 && !p.holder.visible) { p.holder.visible = true; p.shown = 0; }
            p.shown += (tgt - p.shown) * Math.min(1, dt * 5.5);
            const over = tgt > 0 ? Math.sin(Math.min(1, p.shown) * Math.PI) * 0.18 * p.pop : 0;
            const s = Math.max(0.0001, p.shown + over);
            p.holder.scale.setScalar(s);
            if (p.shown < 0.01 && tgt === 0) p.holder.visible = false;
            if (p.pop > 0 && p.shown > 0.98) p.pop = Math.max(0, p.pop - dt);
          });
          const house = props.house.obj;
          house.userData.smoke.forEach((s) => {
            const ph = (t * 0.25 + s.userData.phase) % 1;
            s.position.set(0.38 + Math.sin(ph * 6) * 0.08 + ph * 0.25, 1.72 + ph * 1.1, -0.15);
            s.scale.setScalar(0.6 + ph * 1.5); s.material.opacity = 0.7 * Math.sin(ph * Math.PI);
          });
          const lamp = props.lamp.obj; const night = cur.w.dark;
          lamp.userData.light.intensity = 1.6 + night * 3 + Math.sin(t * 7) * 0.08;
          lamp.userData.glow.material.opacity = 0.5 + night * 0.5;
          if (props.boat.holder.visible) {
            props.boat.holder.position.y = -0.98 + Math.sin(t * 1.6) * 0.05;
            props.boat.obj.rotation.z = Math.sin(t * 1.3) * 0.05; props.boat.obj.rotation.x = Math.sin(t * 1.1) * 0.04;
          }
          if (props.butterfly.holder.visible) props.butterfly.obj.children.forEach((bf, i) => {
            const a = t * 0.6 + bf.userData.phase;
            bf.position.set(Math.cos(a) * (1.4 + i * 0.6), 1.1 + Math.sin(t * 1.7 + i) * 0.3, Math.sin(a) * (1.2 + i * 0.4));
            bf.rotation.y = -a; const f = Math.sin(t * 18 + i) * 0.9;
            bf.userData.pl.rotation.y = f; bf.userData.pr.rotation.y = -f;
          });
          // 粒子
          for (let i = sparkles.length - 1; i >= 0; i -= 1) {
            const s = sparkles[i]; const u = s.userData;
            u.life -= dt * 0.9; u.v.y -= 5 * dt;
            s.position.addScaledVector(u.v, dt); s.rotation.z += dt * 6;
            s.scale.setScalar(0.07 * Math.max(0, u.life));
            if (u.life <= 0) { island.remove(s); sparkles.splice(i, 1); }
          }
          bear.update(dt, t);
        }
      };
      return api;
    }

    /* ============================================================
       星星瓶（讀 jar.js 的物理位置，畫成 3D 寶石星星 + 玻璃瓶）
       ============================================================ */
    const STAR_MATS = {};
    const STAR_COL = {
      normal: ["#ffc21a", "#ff8a00"], progress: ["#ff5fa8", "#ff2f7d"], lucky: ["#32b8ff", "#0a84e0"],
      green: ["#2fd486", "#0aa860"], purple: ["#9a6cff", "#6a3cf0"], black: ["#24263d", "#6f5cff"]
    };
    function starMat(type) {
      if (!STAR_MATS[type]) {
        const [c, e] = STAR_COL[type] || STAR_COL.normal;
        STAR_MATS[type] = new THREE.MeshPhysicalMaterial({
          color: c, emissive: e, emissiveIntensity: type === "black" ? 0.4 : 0.16,
          roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: type === "black" ? 0.6 : 0.25
        });
      }
      return STAR_MATS[type];
    }

    /* 攝影棚環境光：直立柔光箱，讓玻璃出現寫實的長條反光 */
    function makeStudioEnv(r) {
      const pm = new THREE.PMREMGenerator(r);
      const s = new THREE.Scene();
      s.background = new THREE.Color("#262a3d");
      const box = (x, y, z, w, h, c, i) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
        m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
      };
      box(-3.6, 0.8, 3.2, 1.1, 6.5, "#ffffff", 6);     // 左前方高柔光箱
      box(4.2, 0.4, 1.6, 0.8, 6, "#fff2e2", 3.5);      // 右側
      box(0, 6, 0.5, 5, 1.4, "#ffffff", 2.2);           // 頂燈
      box(0, -0.5, -5, 9, 3.5, "#ffc98f", 0.55);        // 背後暖光
      box(0, -5, 0, 14, 14, "#4a4560", 0.7);            // 桌面反射
      const tex = pm.fromScene(s, 0.015).texture;
      pm.dispose();
      return tex;
    }
    function corkTexture() {
      const c = document.createElement("canvas"); c.width = 256; c.height = 128;
      const g = c.getContext("2d");
      g.fillStyle = "#c79a66"; g.fillRect(0, 0, 256, 128);
      const rr = mulberry(9);
      for (let i = 0; i < 1600; i += 1) {
        const dark = rr() < 0.55;
        g.fillStyle = dark ? `rgba(110,70,35,${0.25 + rr() * 0.45})` : `rgba(235,200,150,${0.25 + rr() * 0.4})`;
        const w = 0.6 + rr() * 2.6;
        g.beginPath(); g.ellipse(rr() * 256, rr() * 128, w, w * (0.5 + rr()), rr() * 3, 0, TAU); g.fill();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    }
    const CORK_TEX = corkTexture();
    function shadowTexture() {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.45, "rgba(0,0,0,0.25)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }
    const SHADOW_TEX = shadowTexture();

    /* 實心厚玻璃瓶身的車削輪廓：外壁 → 瓶口捲邊 → 內壁 → 加厚瓶底 */
    function jarProfile(inst, s) {
      const T = 0.075, BOT = 0.2;
      const yOf = (py) => (inst.h - py) * s;
      const yFloor = yOf(inst.floorY);
      const topPhys = -inst.h * 0.02;
      const inner = [];
      const N = 56;
      for (let i = 0; i <= N; i += 1) {
        const py = inst.floorY + (topPhys - inst.floorY) * (i / N);
        inner.push(new THREE.Vector2(inst.halfWidthAt(Math.max(0, py)) * s, yOf(py)));
      }
      const r0 = inner[0].x, rTop = inner[N].x, yTop = inner[N].y;
      const pts = [];
      const add = (x, y) => {
        const p = new THREE.Vector2(Math.max(0.0005, x), y);
        if (!pts.length || pts[pts.length - 1].distanceTo(p) > 1e-4) pts.push(p);
      };
      // 外側瓶底（中央微微內凹）
      add(0, yFloor - BOT + 0.06);
      add(r0 * 0.45, yFloor - BOT + 0.012);
      add(r0 * 0.8, yFloor - BOT);
      const cr = 0.1; // 瓶底圓角
      for (let i = 0; i <= 6; i += 1) {
        const a = -Math.PI / 2 + (i / 6) * (Math.PI / 2);
        add(r0 + T - cr + Math.cos(a) * cr, yFloor - BOT + cr + Math.sin(a) * cr);
      }
      inner.forEach((p) => { if (p.y > yFloor - BOT + cr) add(p.x + T, p.y); });
      // 瓶口捲邊
      const L = T / 2 + 0.035, cx = rTop + T / 2, cy = yTop;
      for (let i = 0; i <= 14; i += 1) {
        const a = THREE.MathUtils.degToRad(-50 + (i / 14) * 280);
        add(cx + Math.cos(a) * L, cy + Math.sin(a) * L);
      }
      // 內壁往下
      for (let i = N; i >= 0; i -= 1) { if (inner[i].y < cy - L * 0.7) add(inner[i].x, inner[i].y); }
      // 內側瓶底
      add(r0 * 0.5, yFloor + 0.005);
      add(0, yFloor + 0.01);
      return { pts, yFloor, BOT, T, rTop, yTop, L, r0 };
    }

    function createJar(container, physics, jarRenderer) {
      const scene = new THREE.Scene();
      scene.environment = makeStudioEnv(jarRenderer);
      scene.environmentIntensity = 1.0;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a9a, 0.35));
      const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-3, 5, 4); scene.add(key);
      const rim = new THREE.DirectionalLight(0xcfe4ff, 1.0); rim.position.set(4, 2, -3); scene.add(rim);
      const inner = new THREE.PointLight(0xffb36b, 2.5, 3.0, 1.6); scene.add(inner);
      const group = new THREE.Group(); scene.add(group);
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: "#ffffff", metalness: 0, roughness: 0.0, transmission: 1, thickness: 0.18, ior: 1.5,
        dispersion: 0.25, specularIntensity: 1, envMapIntensity: 1.35,
        attenuationColor: new THREE.Color("#e6fbf4"), attenuationDistance: 2.5, side: THREE.FrontSide
      });
      const corkMat = new THREE.MeshStandardMaterial({ map: CORK_TEX, bumpMap: CORK_TEX, bumpScale: 2.5, roughness: 0.95, color: "#ffffff" });
      const twineMat = new THREE.MeshStandardMaterial({ color: "#d9c29a", roughness: 1 });
      let parts = null, built = "";
      const stars = []; const H = 3.0;

      function build(inst) {
        const sig = inst.w + "x" + inst.h; if (sig === built) return; built = sig;
        if (parts) { group.remove(parts); parts.traverse((o) => o.geometry && o.geometry !== STAR_GEO && o.geometry.dispose()); }
        parts = new THREE.Group(); group.add(parts);
        const s = H / inst.h;
        const P = jarProfile(inst, s);
        const glass = new THREE.Mesh(new THREE.LatheGeometry(P.pts, 96), glassMat);
        glass.renderOrder = 2;
        parts.add(glass);
        // 軟木塞：塞進瓶口，上緣露出
        const rIn = P.rTop * 0.985;
        const corkH = 0.46;
        const cork = new THREE.Mesh(new THREE.CylinderGeometry(rIn * 1.06, rIn * 0.95, corkH, 48, 1), corkMat);
        cork.position.y = P.yTop + P.L * 0.6 + corkH / 2 - 0.26;
        const topCap = new THREE.Mesh(new THREE.CylinderGeometry(rIn * 1.02, rIn * 1.06, 0.03, 48), corkMat);
        topCap.position.y = cork.position.y + corkH / 2 + 0.012;
        parts.add(cork, topCap);
        // 麻繩：繞瓶頸兩圈 + 垂下的繩尾
        const neckR = P.rTop + P.T + 0.012;
        [0, 1].forEach((k) => {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(neckR + k * 0.004, 0.018, 10, 72), twineMat);
          ring.rotation.x = Math.PI / 2; ring.position.y = P.yTop - 0.16 - k * 0.038; parts.add(ring);
        });
        const tail = new THREE.CatmullRomCurve3([
          new V3(neckR * 0.95, P.yTop - 0.17, neckR * 0.3), new V3(neckR + 0.06, P.yTop - 0.3, neckR * 0.35),
          new V3(neckR + 0.04, P.yTop - 0.48, neckR * 0.5)
        ]);
        parts.add(new THREE.Mesh(new THREE.TubeGeometry(tail, 16, 0.016, 8), twineMat));
        const tail2 = new THREE.CatmullRomCurve3([
          new V3(neckR * 0.95, P.yTop - 0.17, neckR * 0.3), new V3(neckR + 0.1, P.yTop - 0.26, neckR * 0.1),
          new V3(neckR + 0.12, P.yTop - 0.4, neckR * 0.0)
        ]);
        parts.add(new THREE.Mesh(new THREE.TubeGeometry(tail2, 16, 0.016, 8), twineMat));
        // 桌面接觸陰影
        const outerR = inst.bodyHalf * s + P.T;
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(outerR * 3.2, outerR * 1.6),
          new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false }));
        sh.rotation.x = -Math.PI / 2; sh.position.y = P.yFloor - P.BOT - 0.002; sh.renderOrder = 0;
        parts.add(sh);
        // 星星透過瓶底灑出的暖光
        const caustic = new THREE.Mesh(new THREE.CircleGeometry(outerR * 1.1, 48),
          new THREE.MeshBasicMaterial({ map: GLOW_TEX, color: 0xffc070, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
        caustic.rotation.x = -Math.PI / 2; caustic.position.set(0.08, P.yFloor - P.BOT + 0.001, 0.1); parts.add(caustic);
        parts.userData.caustic = caustic;
        inner.position.set(0, P.yFloor + 0.5, 0.2);
        group.position.y = -H / 2 - 0.15;
      }

      function update(dt, t) {
        const inst = physics();
        if (!inst || !inst.w) return;
        build(inst);
        const s = H / inst.h;
        const bodies = inst.bodies;
        while (stars.length < bodies.length) { const m = new THREE.Mesh(STAR_GEO, starMat("normal")); group.add(m); stars.push(m); }
        while (stars.length > bodies.length) group.remove(stars.pop());
        bodies.forEach((b, i) => {
          const m = stars[i];
          if (b._z === undefined) { b._z = rand() * 2 - 1; b._tx = (rand() - 0.5) * 0.9; b._ty = (rand() - 0.5) * 0.9; }
          if (m.userData.type !== b.type) { m.material = starMat(b.type); m.userData.type = b.type; }
          const half = Math.max(0, inst.halfWidthAt(Math.max(0, b.y)) - b.r * 1.15) * s;
          const x = THREE.MathUtils.clamp((b.x - inst.cx) * s, -half, half);
          const zMax = Math.sqrt(Math.max(0, half * half - x * x)) * 0.85;
          m.position.set(x, (inst.h - b.y) * s, b._z * zMax);
          m.rotation.set(b._tx, b._ty, -b.rot);
          m.scale.setScalar(b.r * s * 0.95);
          m.visible = b.y > inst.neckEnd * 0.9; // 還在瓶塞上方的星星先藏起來
        });
        group.rotation.y = Math.sin(t * 0.4) * 0.08;
        const glow = Math.min(1, bodies.length / 60);
        inner.intensity = 1.2 + glow * 3 + Math.sin(t * 2) * 0.2;
        if (parts) parts.userData.caustic.material.opacity = 0.12 + glow * 0.35;
      }
      return { scene, update };
    }

    /* ============================================================
       畫面（view）管理：一個 renderer 輪流畫到各 canvas
       （玻璃瓶用自己的 renderer，折射才會正確）
       ============================================================ */
    const views = [];
    function addView(container, scene, camera, update, opt = {}) {
      const canvas = opt.canvas || document.createElement("canvas");
      canvas.className = "view3d " + (opt.className || "");
      if (!canvas.parentNode) container.appendChild(canvas);
      container.classList.add("has-3d");
      const ctx = opt.renderer ? null : canvas.getContext("2d");
      const v = { container, canvas, ctx, scene, camera, update, opt, w: 0, h: 0, visible: false, own: opt.renderer || null };
      const measure = () => {
        const r = canvas.getBoundingClientRect();
        v.w = Math.round(r.width * DPR); v.h = Math.round(r.height * DPR);
        if (v.own) { if (v.w && v.h) v.own.setSize(v.w, v.h, false); }
        else if (canvas.width !== v.w || canvas.height !== v.h) { canvas.width = v.w; canvas.height = v.h; }
      };
      new ResizeObserver(measure).observe(canvas);
      measure();
      views.push(v);
      return v;
    }
    function isVisible(v) {
      if (!v.w || !v.h || v.canvas.offsetParent === null) return false;
      const r = v.canvas.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    }

    const clock = new THREE.Clock();
    const updatedScenes = new Set();
    function frame() {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
      updatedScenes.clear();
      for (const v of views) {
        if (!isVisible(v)) continue;
        const key = v.opt.sceneKey || v;
        if (!updatedScenes.has(key)) { updatedScenes.add(key); v.update(dt, t); }
        if (v.opt.fit) v.opt.fit(v.camera, v.w / v.h);
        v.camera.aspect = v.w / v.h; v.camera.updateProjectionMatrix();
        if (v.own) { v.own.render(v.scene, v.camera); continue; }
        ensureBuffer(v.w, v.h);
        renderer.setViewport(0, 0, v.w, v.h);
        renderer.setScissor(0, 0, v.w, v.h);
        renderer.setScissorTest(true);
        renderer.render(v.scene, v.camera);
        v.ctx.clearRect(0, 0, v.w, v.h);
        v.ctx.drawImage(renderer.domElement, 0, bufH - v.h, v.w, v.h, 0, 0, v.w, v.h);
      }
    }

    /* ============================================================
       掛到頁面上
       ============================================================ */
    document.documentElement.classList.add("three-ready");
    const $ = (s) => document.querySelector(s);

    // --- 主小島 ---
    const islandEl = $("#island-scene");
    let mainIsland = null;
    if (islandEl) {
      mainIsland = createIsland();
      const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
      const fit = (c, aspect) => {
        const dist = aspect < 1 ? 15.5 / aspect * 0.8 : aspect < 1.5 ? 14 : 12.5;
        c.position.set(1.1, dist * 0.38, dist);
        c.lookAt(aspect < 1 ? 1.1 : 0.9, aspect < 1 ? 1.3 : 0.35, 0.3);
      };
      const v = addView(islandEl, mainIsland.scene, cam, (dt, t) => { syncIsland(); mainIsland.update(dt, t); }, { className: "island-3d", fit, sceneKey: "main" });
      bindDrag(v.canvas, mainIsland, cam, () => $("#mini-buddy")?.click());
    }
    function syncIsland() {
      const scene = $("#island-scene"); if (!scene || !mainIsland) return;
      const wk = Array.from(scene.classList).find((c) => c.startsWith("weather-"));
      if (wk) mainIsland.setWeather(wk);
      scene.querySelectorAll("[data-prop]").forEach((el) => {
        mainIsland.setPropTarget(el.dataset.prop, el.classList.contains("placed"), el.classList.contains("newly-placed"));
      });
      const mini = $("#mini-buddy");
      if (mini) mainIsland.bear.setState((mini.className.replace("mini-buddy", "").trim().split(/\s+/)[0]) || "idle");
    }

    // --- 登入 / 歡迎頁：展示用小島（全部道具） ---
    let showcase = null;
    function showcaseIsland() {
      if (showcase) return showcase;
      showcase = createIsland({ autoSpin: 0.12, yaw: 0.4, transparent: true });
      Object.keys(showcase.props).forEach((id) => showcase.setPropTarget(id, true, false));
      showcase.setWeather("weather-perfect");
      showcase.bear.setState("wave");
      return showcase;
    }
    const loginBg = $("#login-screen .auth-bg");
    if (loginBg) {
      const isl = showcaseIsland();
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
      addView(loginBg, isl.scene, cam, (dt, t) => isl.update(dt, t), {
        className: "login-3d", sceneKey: "showcase",
        fit: (c, aspect) => { const d = aspect < 1 ? 26 : 22; c.position.set(0, d * 0.42, d); c.lookAt(aspect < 1 ? 0.8 : 4.2, 0.4, 0); }
      });
    }
    const welcomeEl = $(".welcome-island");
    if (welcomeEl) {
      const isl = showcaseIsland();
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
      addView(welcomeEl, isl.scene, cam, (dt, t) => isl.update(dt, t), {
        className: "welcome-3d", sceneKey: "showcase",
        fit: (c) => { c.position.set(0.8, 5.6, 11.6); c.lookAt(0.9, -0.1, 0.2); }
      });
    }

    // --- 圓圓（聊天大圖、首頁入口、陪讀卡） ---
    function bearStage(container, stateFn, camOpts) {
      const scene = new THREE.Scene();
      scene.environment = envMap; scene.environmentIntensity = 0.8;
      scene.add(new THREE.HemisphereLight(0xfff6ea, 0xc8b8a0, 1.1));
      const key = new THREE.DirectionalLight(0xfff1dc, 2.6); key.position.set(2.5, 4, 3.5);
      key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 6;
      Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 }); scene.add(key);
      const rimL = new THREE.DirectionalLight(0xc8e6ff, 1.3); rimL.position.set(-3, 2, -2); scene.add(rimL);
      const ground = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.ShadowMaterial({ opacity: 0.18 }));
      ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
      const bear = makeBear(); scene.add(bear.root);
      const cam = new THREE.PerspectiveCamera(camOpts.fov || 30, 1, 0.1, 50);
      cam.position.set(0, camOpts.y || 1.3, camOpts.z || 5.4); cam.lookAt(0, camOpts.look || 1.0, 0);
      let spin = 0, targetSpin = 0;
      const v = addView(container, scene, cam, (dt, t) => {
        bear.setState(stateFn() || "idle");
        spin = lerp(spin, targetSpin, 1 - Math.pow(0.02, dt));
        bear.root.rotation.y = spin + Math.sin(t * 0.6) * 0.12;
        bear.update(dt, t);
      }, { className: "bear-3d" });
      v.canvas.addEventListener("pointermove", (e) => {
        const r = v.canvas.getBoundingClientRect();
        targetSpin = ((e.clientX - r.left) / r.width - 0.5) * 0.9;
      });
      v.canvas.addEventListener("pointerleave", () => { targetSpin = 0; });
      return v;
    }
    const stageState = () => {
      const st = $("#buddy-stage"); if (!st) return "idle";
      return st.className.replace(/buddy-stage|companion-stage/g, "").trim().split(/\s+/)[0] || "idle";
    };
    const miniState = () => {
      const m = $("#mini-buddy"); if (!m) return "idle";
      return m.className.replace("mini-buddy", "").trim().split(/\s+/)[0] || "idle";
    };
    const big = $("#buddy-big");
    if (big) bearStage(big, stageState, { fov: 30, y: 1.7, z: 6.2, look: 1.55 });
    const hub = $("#buddy-hub");
    if (hub) {
      const holder = document.createElement("span"); holder.className = "hub-3d"; hub.insertBefore(holder, hub.querySelector("strong"));
      bearStage(holder, () => { const s = miniState(); return s === "idle" ? "wave" : s; }, { fov: 30, y: 1.4, z: 5.2, look: 1.0 });
    }
    const focusCard = $(".focus-buddy-card");
    if (focusCard) {
      const holder = document.createElement("span"); holder.className = "focus-3d"; focusCard.insertBefore(holder, focusCard.firstChild);
      bearStage(holder, () => "study", { fov: 30, y: 1.4, z: 5.0, look: 0.95 });
    }

    // --- 星星瓶 ---
    function backdropTexture(top, bottom, floor) {
      const c = document.createElement("canvas"); c.width = 4; c.height = 256;
      const g = c.getContext("2d"); const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, top); gr.addColorStop(0.68, bottom); gr.addColorStop(0.7, floor); gr.addColorStop(1, floor);
      g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    // 3D 畫面負責整個舞台的背景，玻璃折射看到的就是真實背景
    function jarStage(bottleId, canvasId, mountSel, colors) {
      const bottle = document.getElementById(bottleId); if (!bottle) return;
      const mount = (mountSel && bottle.closest(mountSel)) || bottle;
      const holder = document.createElement("div"); holder.className = "jar-3d " + (mount === bottle ? "jar-3d-tile" : "jar-3d-stage");
      mount.appendChild(holder);
      const getPhysics = () => (window.__jarInstances && window.__jarInstances[canvasId]) || null;
      const canvas = document.createElement("canvas"); holder.appendChild(canvas);
      const jr = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
      jr.setPixelRatio(1); jr.outputColorSpace = THREE.SRGBColorSpace;
      jr.toneMapping = THREE.NoToneMapping;
      const jar = createJar(holder, getPhysics, jr);
      jar.scene.background = backdropTexture(...colors);
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      addView(holder, jar.scene, cam, (dt, t) => jar.update(dt, t), {
        canvas, renderer: jr, className: "jar-canvas",
        fit: (c, aspect) => { const d = aspect < 0.8 ? 7.4 / aspect * 0.64 : 7.0; c.position.set(0, 0.7, d); c.lookAt(0, -0.05, 0); }
      });
    }
    jarStage("mini-jar", "mini-jar-canvas", null, ["#2a3168", "#353d76", "#3f4782"]);
    jarStage("big-jar", "big-jar-canvas", ".big-jar-stage", ["#2c3366", "#3a427a", "#454d88"]);

    function bindDrag(canvas, isl, cam, onBearClick) {
      const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
      let downX = 0, downY = 0;
      canvas.addEventListener("pointerdown", (e) => { downX = e.clientX; downY = e.clientY; isl.pointer.down(e.clientX); canvas.setPointerCapture(e.pointerId); });
      canvas.addEventListener("pointermove", (e) => isl.pointer.move(e.clientX));
      canvas.addEventListener("pointerup", (e) => {
        isl.pointer.up();
        if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5) {
          const r = canvas.getBoundingClientRect();
          ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          ray.setFromCamera(ndc, cam);
          if (ray.intersectObjects(isl.bear.hit, false).length) onBearClick();
        }
      });
      canvas.addEventListener("pointercancel", () => isl.pointer.up());
    }

    frame();
    window.TaskIsland3D = { views, mainIsland };
  }
})();
