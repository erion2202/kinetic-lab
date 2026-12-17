'use strict';
// ---------------------------------------------------------------------------
// Realism layer, shared by every world
// - Ground surfaces never show the same tile twice: natural ones (grass,
//   asphalt, concrete, sand, plaster) blend a turned second copy of their
//   texture in by a slow noise, and every ground gets large patches of
//   lighter/darker and rougher/smoother, the way real floors and lawns wear.
// - A grass texture made of thousands of drawn blades, dry patches and soil.
// - 3D grass: blades around the player that move in the wind, only where the
//   ground really is grass (found from a top-down picture of the world).
// ---------------------------------------------------------------------------
const Real = {
  // GLSL value noise, shared by the shaders below
  NOISE: `float rH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float rN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rH(i), rH(i + vec2(1, 0)), f.x), mix(rH(i + vec2(0, 1)), rH(i + vec2(1, 1)), f.x), f.y); }
    float rF(vec2 p){ return rN(p) * 0.5 + rN(p * 2.03 + 17.1) * 0.3 + rN(p * 4.01 + 5.3) * 0.2; }`,

  // stoch: the texture has no pattern (safe to blend with a turned copy); macro: strength of the big patches
  // ex.grime: walls get dirt splashed up from the ground and streaks running down; ex.joints: saw-cut joints every n metres, hairline cracks and oil stains (concrete floors)
  ground(mat, stoch, macro, ex) {
    if (!mat || mat.userData.realGround) return mat; mat.userData.realGround = true; const ob = mat.onBeforeCompile, k = macro === undefined ? 0.14 : macro; ex = ex || {};
    const defs = (ex.grime ? '#define RG_GRIME\n' : '') + (ex.joints ? '#define RG_JOINTS ' + ex.joints.toFixed(2) + '\n' : '');
    mat.onBeforeCompile = (sh, r) => {
      if (ob) ob(sh, r); sh.uniforms.uMacro = { value: k };
      sh.vertexShader = 'varying vec3 vRealW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vRealW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = defs + 'varying vec3 vRealW; uniform float uMacro;\n' + this.NOISE + '\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          ${stoch ? `vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.87 + vec2(0.37, 0.71);
          vec4 tB = texture2D(map, uvB); float kb = smoothstep(0.32, 0.68, rF(vRealW.xz * 0.09 + 3.0));
          sampledDiffuseColor = mix(sampledDiffuseColor, tB, kb);` : ''}
          float mac = rF(vRealW.xz * 0.05) * 0.65 + rF(vRealW.xz * 0.21 + 9.0) * 0.35;
          sampledDiffuseColor.rgb *= 1.0 + (mac - 0.5) * 2.0 * uMacro;
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * vec3(1.03, 1.0, 0.95), smoothstep(0.55, 0.8, rF(vRealW.xz * 0.033 + 41.0)) * uMacro * 4.0);
          #ifdef RG_GRIME
          { vec3 fn = normalize(cross(dFdx(vRealW), dFdy(vRealW))); float vert = 1.0 - smoothstep(0.35, 0.6, abs(fn.y)), hx = vRealW.x + vRealW.z;
            float base = (1.0 - smoothstep(0.0, 1.5, vRealW.y)) * (0.22 + 0.12 * rN(vec2(hx * 1.7, 3.0)));
            float streak = smoothstep(0.58, 0.92, rN(vec2(hx * 2.6, vRealW.y * 0.06))) * smoothstep(0.5, 5.0, vRealW.y) * 0.16;
            sampledDiffuseColor.rgb *= 1.0 - vert * (base + streak) * vec3(0.95, 1.0, 1.08); }
          #endif
          #ifdef RG_JOINTS
          { vec2 g = abs(fract(vRealW.xz / RG_JOINTS + 0.5) - 0.5) * RG_JOINTS; float jl = 1.0 - smoothstep(0.004, 0.011, min(g.x, g.y));
            float cr = (1.0 - smoothstep(0.0, 0.008, abs(rF(vRealW.xz * 0.7 + 7.0) - 0.5))) * smoothstep(0.74, 0.86, rN(vRealW.xz * 0.15 + 31.0));
            float oil = smoothstep(0.7, 0.9, rF(vRealW.xz * 0.22 + 50.0)) * (0.6 + 0.4 * rN(vRealW.xz * 3.0));
            sampledDiffuseColor.rgb *= (1.0 - jl * 0.6) * (1.0 - cr * 0.22) * (1.0 - oil * 0.38); }
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor * (0.86 + 0.28 * rF(vRealW.xz * 0.07 + 23.0)), 0.04, 1.0);
          #ifdef RG_JOINTS
          roughnessFactor *= 1.0 - smoothstep(0.7, 0.9, rF(vRealW.xz * 0.22 + 50.0)) * 0.55;
          #endif`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realGround' + (stoch ? 's' : 'm') + (ex.grime ? 'g' : '') + (ex.joints ? 'j' + ex.joints : ''); mat.needsUpdate = true; return mat;
  },

  // ------------------------------------------------------------ car paint: road dust and spray thrown up on the lower body, duller there
  carDirt(mat) {
    if (!mat || mat.userData.realDirt) return; mat.userData.realDirt = true; const ob = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (ob) ob(sh, r);
      sh.vertexShader = 'varying vec3 vCarL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCarL = position;');
      sh.fragmentShader = 'varying vec3 vCarL;\n' + this.NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float dirtK = (1.0 - smoothstep(0.18, 0.62, vCarL.y)) * (0.55 + 0.45 * rF(vCarL.xz * 6.0 + vCarL.y * 9.0)) + smoothstep(0.82, 0.95, rN(vCarL.xz * 22.0 + vCarL.y * 31.0)) * 0.25;
        dirtK = clamp(dirtK, 0.0, 1.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.23), dirtK * 0.5);`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.8, dirtK * 0.6);`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat *= 1.0 - dirtK * 0.7;
        #endif`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realDirt'; mat.needsUpdate = true;
  },
  // ------------------------------------------------------------ road paint: worn off where wheels run, chipped, dirty
  paintWear(mat) {
    if (!mat || mat.userData.realPaint) return; mat.userData.realPaint = true;
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec3 vRealW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vRealW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vRealW;\n' + this.NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float wear = rF(vRealW.xz * 1.3) * 0.55 + rN(vRealW.xz * 11.0) * 0.3 + rN(vRealW.xz * 47.0) * 0.15;
        if (wear > 0.66) discard;
        diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.66, 0.35, wear) - smoothstep(0.55, 0.9, rF(vRealW.xz * 0.4 + 13.0)) * 0.12;`);
    };
    mat.customProgramCacheKey = () => 'realPaint'; mat.needsUpdate = true;
  },
  // ------------------------------------------------------------ machines: chipped paint showing bare steel, grime from the floor up, oil streaks, a little rust
  machineWear(mat) {
    if (!mat || mat.userData.realWear) return; mat.userData.realWear = true; const ob = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (ob) ob(sh, r);
      sh.vertexShader = 'varying vec3 vMW; varying vec3 vMN;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 mwP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        mwP = instanceMatrix * mwP;
        #endif
        vMW = (modelMatrix * mwP).xyz; vMN = normalize(mat3(modelMatrix) * objectNormal);`);
      sh.fragmentShader = 'varying vec3 vMW; varying vec3 vMN; float mwChip = 0.0, mwDirt = 0.0;\n' + this.NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 an = abs(vMN); vec2 p2 = an.y > 0.7 ? vMW.xz : (an.x > an.z ? vMW.zy : vMW.xy);
          diffuseColor.rgb *= 0.9 + 0.1 * rF(p2 * 0.7);
          float low = 1.0 - smoothstep(0.0, 1.5, vMW.y);
          mwDirt = clamp(low * (0.35 + 0.65 * rF(p2 * 3.0)) + (an.y < 0.5 ? smoothstep(0.6, 0.92, rN(vec2(p2.x * 9.0, vMW.y * 0.55))) * 0.45 : 0.0) + (vMN.y > 0.7 ? rF(p2 * 2.0) * 0.25 : 0.0), 0.0, 1.0);
          float rust = smoothstep(0.8, 0.96, rF(p2 * 1.7 + 31.0)) * (0.5 + 0.5 * low);
          mwChip = smoothstep(0.8, 0.88, rN(p2 * 26.0) * 0.55 + rF(p2 * 5.0) * 0.45) * (0.35 + 0.65 * max(clamp(vMN.y, 0.0, 1.0), low));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.17, 0.14), mwDirt * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.15, 0.07), rust * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.53, 0.55), mwChip); }`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(clamp(roughnessFactor + mwDirt * 0.3, 0.0, 1.0), 0.32, mwChip);`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.9, mwChip);`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realWear'; mat.needsUpdate = true;
  },
  // every painted or steel surface in a world (not people, glass, lamps or screens), plus the listed materials
  wearScene(root, extra) {
    const set = new Set(extra || []), ok = m => m && m.isMeshStandardMaterial && !m.transparent && !m.userData.klKey && !(m.emissive && m.emissive.getHex() && m.emissiveIntensity > 0.05) && m.roughness >= 0.15 && (m.metalness >= 0.1 || set.has(m));
    root.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || o.userData.button) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (ok(m)) this.machineWear(m); });
  },
  // ------------------------------------------------------------ city windows: every room behind the glass is a little different, a few have a lamp on
  windows(mat) {
    if (!mat || mat.userData.realWin) return; mat.userData.realWin = true; const ob = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (ob) ob(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_MAP
        if (roughnessFactor < 0.2) { vec2 cid = floor(vMapUv * 4.0) + floor(vRealW.xz / 12.8) * 7.0 + floor(vRealW.y / 12.8) * 13.0; float wr = fract(sin(dot(cid, vec2(41.3, 289.1))) * 15731.743);
          diffuseColor.rgb *= mix(0.55, 1.5, wr); totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * 0.16 * step(0.9, wr) * (0.6 + 0.4 * fract(wr * 13.7)); }
        #endif`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realWin'; mat.needsUpdate = true;
  },
  // ------------------------------------------------------------ leaves: they move in the wind and glow when the sun is behind them
  fol: { uT: { value: 0 }, uSunW: { value: new V3(0, 1, 0) }, uCamW: { value: new V3() } },
  foliage(mat) {
    if (!mat || mat.userData.realFol) return; mat.userData.realFol = true; const U = this.fol; mat.alphaToCoverage = true; // soft leaf edges with the smoothed picture
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uT; varying vec3 vFolW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fw = modelMatrix * vec4(transformed, 1.0); vFolW = fw.xyz;
        float amp = clamp((fw.y - 1.2) / 6.0, 0.0, 1.0) * 0.06, ph = fw.x * 0.21 + fw.z * 0.17;
        vec3 sw = vec3(sin(uT * 1.3 + ph) + 0.4 * sin(uT * 3.1 + ph * 3.0), 0.35 * sin(uT * 2.3 + ph * 2.0), cos(uT * 1.1 + ph * 1.3)) * amp + vec3(sin(uT * 7.0 + fw.y * 9.0 + fw.x * 5.0) * 0.012) * amp * 12.0;
        mvPosition.xyz += mat3(viewMatrix) * sw; gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = 'uniform vec3 uSunW, uCamW; varying vec3 vFolW;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 V = normalize(vFolW - uCamW); float bl = pow(max(0.0, dot(V, uSunW)), 3.0); totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.62, 0.22) * bl * 0.9; }`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realFol'; mat.needsUpdate = true;
  },
  // ------------------------------------------------------------ the grass texture: blades seen from above, 1024 px
  grassTex() {
    const N = 1024, { c, ctx } = makeCanvas(N);
    // soil and dead thatch under the blades
    const base = pixelCanvas(N, N, (x, y, col) => { const n = fbm(x / 70, y / 70, 4, 391, 9.31), m = fbm(x / 9, y / 9, 3, 395, 0); col[0] = 50 + n * 26 + m * 14; col[1] = 62 + n * 24 + m * 12; col[2] = 30 + n * 10; });
    ctx.drawImage(base, 0, 0);
    // where the lawn is lush and where it is dry, in big soft patches (tileable: noise wraps at N)
    const dry = (x, y) => { const u = ((x % N) + N) % N, v = ((y % N) + N) % N; return fbm(u / 160, v / 160, 3, 397, 6.4); };
    ctx.lineCap = 'round';
    for (let i = 0; i < 52000; i++) {
      const x = Math.random() * N, y = Math.random() * N, d = dry(x, y), dk = smoothstep(0.58, 0.8, d), a = Math.random() * 6.283, l = 5 + Math.random() * 11, w = 0.8 + Math.random() * 1.5, sh = 0.7 + Math.random() * 0.4;
      let r = 52 + Math.random() * 26, g = 96 + Math.random() * 38, b = 32 + Math.random() * 14;
      if (Math.random() < 0.05 + dk * 0.35) { r = 128 + Math.random() * 30; g = 122 + Math.random() * 26; b = 80 + Math.random() * 16; }
      r *= sh; g *= sh; b *= sh;
      const xs = [0], ys = [0]; if (x < 20) xs.push(N); if (x > N - 20) xs.push(-N); if (y < 20) ys.push(N); if (y > N - 20) ys.push(-N);
      for (const ox of xs) for (const oy of ys) {
        ctx.strokeStyle = `rgba(${r | 0},${g | 0},${b | 0},0.8)`; ctx.lineWidth = w; ctx.beginPath(); const X = x + ox, Y = y + oy; ctx.moveTo(X, Y); ctx.quadraticCurveTo(X + Math.cos(a + 0.3) * l * 0.5, Y + Math.sin(a + 0.3) * l * 0.5, X + Math.cos(a) * l, Y + Math.sin(a) * l); ctx.stroke();
      }
    }
    // clover and small weeds
    for (let i = 0; i < 160; i++) { const x = Math.random() * N, y = Math.random() * N; for (let k = 0; k < 3; k++) { const a = k * 2.09 + Math.random(); ctx.fillStyle = `rgba(${40 + Math.random() * 20 | 0},${100 + Math.random() * 30 | 0},${36 | 0},0.85)`; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 3.5, y + Math.sin(a) * 3.5, 3.6, 2.8, a, 0, 6.283); ctx.fill(); } }
    // height for the bumps: bright blade tops stand out of the dark ground
    const im = ctx.getImageData(0, 0, N, N).data, h = new Float32Array(N * N); for (let i = 0; i < N * N; i++) h[i] = (im[i * 4] * 0.3 + im[i * 4 + 1] * 0.6 + im[i * 4 + 2] * 0.1) / 255;
    return { map: texFrom(c, true), normal: texFrom(heightToNormal(h, N, N, 2.6), false), r: 1 };
  },
};

// ---------------------------------------------------------------- 3D grass around the player
const Grass3D = {
  push: Array.from({ length: 12 }, () => new THREE.Vector4()), mask: null, maskCam: null, maskC: new V3(1e9, 0, 1e9), S: 170, layers: [], worldId: null, has: false, t: 0,
  init() {
    const blade = new THREE.BufferGeometry(); blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.36, 0.42, 0, 0.36, 0.42, 0, -0.16, 0.78, 0, 0.16, 0.78, 0, 0, 1, 0], 3)); blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    this.mask = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.maskCam = new THREE.OrthographicCamera(-this.S / 2, this.S / 2, this.S / 2, -this.S / 2, 1, 600); this.maskCam.up.set(0, 0, -1);
    this.mGrass = new THREE.ShaderMaterial({ vertexShader: 'varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(1.0, vY, 0.0, 1.0); }' });
    this.mOther = new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }' });
    // near: dense and fine; far: fewer, wider clumps
    for (const [R, n, w0] of [[9, 70000, 1], [30, 60000, 2.2]]) {
      const g = new THREE.InstancedBufferGeometry(); g.index = blade.index; g.setAttribute('position', blade.attributes.position);
      const off = new Float32Array(n * 2), rnd = new Float32Array(n * 4); for (let i = 0; i < n; i++) { off[i * 2] = (Math.random() - 0.5) * 2 * R; off[i * 2 + 1] = (Math.random() - 0.5) * 2 * R; rnd[i * 4] = Math.random(); rnd[i * 4 + 1] = Math.random() * 6.2832; rnd[i * 4 + 2] = Math.random(); rnd[i * 4 + 3] = Math.random(); }
      g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2)); g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new V3(), 1e6);
      const m = new THREE.MeshStandardMaterial({ roughness: 0.78, side: THREE.DoubleSide }), u = { uCam: { value: new V3() }, uHalf: { value: R }, uMask: { value: this.mask.texture }, uMaskC: { value: new THREE.Vector2() }, uMaskS: { value: this.S }, uT: { value: 0 }, uW: { value: w0 }, uPush: { value: this.push } };
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = `attribute vec2 aOff; attribute vec4 aRnd; uniform vec4 uPush[12]; uniform vec3 uCam; uniform float uHalf, uMaskS, uT, uW; uniform vec2 uMaskC; uniform sampler2D uMask; varying vec3 vGC; varying float vGY;\n` + sh.vertexShader
          .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(0.0, 1.0, 0.0);`)
          .replace('#include <begin_vertex>', `
            vec2 wp = uCam.xz + mod(aOff - uCam.xz + uHalf, 2.0 * uHalf) - uHalf;
            vec2 mu = vec2((wp.x - uMaskC.x) / uMaskS + 0.5, 0.5 - (wp.y - uMaskC.y) / uMaskS); vec4 mk = texture2D(uMask, mu);
            float d = length(wp - uCam.xz), on = step(0.5, mk.r) * step(0.0, mu.x) * step(mu.x, 1.0) * step(0.0, mu.y) * step(mu.y, 1.0) * smoothstep(uHalf, uHalf * 0.72, d);
            vec2 cq = wp * 0.9; vec2 ci = floor(cq), cf = fract(cq); cf = cf * cf * (3.0 - 2.0 * cf); float c00 = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453), c10 = fract(sin(dot(ci + vec2(1, 0), vec2(12.9898, 78.233))) * 43758.5453), c01 = fract(sin(dot(ci + vec2(0, 1), vec2(12.9898, 78.233))) * 43758.5453), c11 = fract(sin(dot(ci + vec2(1, 1), vec2(12.9898, 78.233))) * 43758.5453); float clump = 0.6 + 0.8 * mix(mix(c00, c10, cf.x), mix(c01, c11, cf.x), cf.y);
            float hgt = (0.06 + aRnd.x * 0.11) * clump * on * mix(1.0, 1.35, uW - 1.0 > 0.0 ? 1.0 : 0.0), wid = (0.006 + aRnd.z * 0.008) * uW;
            float ca = cos(aRnd.y), sa = sin(aRnd.y);
            vec3 transformed = vec3(position.x * wid * ca, position.y * hgt, position.x * wid * sa);
            float bend = (aRnd.w - 0.3) * 0.5 * hgt; vec2 bd = vec2(-sa, ca);
            float wind = sin(uT * 1.9 + wp.x * 0.35 + wp.y * 0.21) * 0.6 + sin(uT * 3.7 + wp.x * 1.3 - wp.y * 0.9) * 0.25;
            vec2 sway = bd * bend + vec2(0.8, 0.35) * wind * 0.05 * hgt / 0.15; float flt = 0.0;
            for (int i = 0; i < 12; i++) { vec4 pp = uPush[i]; if (pp.w <= 0.0) continue; vec2 dd = wp - pp.xz; float L = length(dd), f = clamp(1.0 - L / pp.w, 0.0, 1.0) * step(abs(pp.y - mk.g), 0.9); f = f * f * (3.0 - 2.0 * f); sway += dd / max(L, 1e-3) * f * 0.16; flt = max(flt, f); }
            transformed.xz += sway * position.y * position.y; transformed.y -= length(sway) * position.y * position.y * 0.3; transformed.y *= 1.0 - flt * 0.6;
            transformed += vec3(wp.x, mk.g, wp.y);
            float dry = step(0.93, fract(aRnd.x * 7.31 + aRnd.w * 3.7));
            vec3 green = mix(vec3(0.15, 0.30, 0.05), vec3(0.34, 0.52, 0.11), aRnd.w) * (0.82 + 0.3 * aRnd.z);
            vGC = mix(green, vec3(0.46, 0.42, 0.24) * (0.8 + 0.3 * aRnd.z), dry); vGY = position.y;`);
        sh.fragmentShader = `varying vec3 vGC; varying float vGY;\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb = vGC * mix(0.55, 1.25, vGY);`);
      };
      m.customProgramCacheKey = () => 'grass3d';
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.visible = false; mesh.userData.grass3d = true;
      this.layers.push({ mesh, u, n, R });
    }
  },
  // what presses the grass down: your feet, and the feet (and bodies, when lying) of the nearest people
  pushers() {
    const P = this.push; let i = 0; const put = (p, r) => { if (i < 12) P[i++].set(p.x, p.y, p.z, r); };
    const pb = G.player.body.position; if (!G.player.noclip) put({ x: pb.x, y: pb.y - 0.95, z: pb.z }, 0.38);
    const c = G.camera.position, hs = G.humans.filter(h => !h.removed && h.parts).map(h => [h, Math.hypot(h.pelvis.position.x - c.x, h.pelvis.position.z - c.z)]).filter(e => e[1] < 14).sort((a, b) => a[1] - b[1]).slice(0, 3);
    for (const [h] of hs) {
      const gy = h.groundY !== undefined ? h.groundY : 0;
      for (const n of ['footL', 'footR']) { const q = h.parts[n]; if (q && q.body) put({ x: q.body.position.x, y: gy, z: q.body.position.z }, 0.22); }
      for (const n of ['pelvis', 'chest', 'head']) { const q = h.parts[n]; if (q && q.body && q.body.position.y - gy < 0.45) put({ x: q.body.position.x, y: gy, z: q.body.position.z }, n === 'head' ? 0.22 : 0.42); }
    }
    while (i < 12) P[i++].set(0, 0, 0, 0);
  },
  // the top-down picture: red where the uppermost surface is grass, green channel its height
  drawMask(cx, cz) {
    const r = Game.renderer, sc = G.scene, swap = [], skip = new Set(); let n = 0;
    for (const p of G.props) if (p.mesh) skip.add(p.mesh); for (const h of G.humans) if (h.vis) skip.add(h.vis.root);
    // only solid, still surfaces go into the picture: fire, smoke, sparks, flashes, rings, decals, sprites and lines are hidden while it is drawn
    // (bright explosion particles used to count as grass, so after a big blast grass grew on roads, roofs and in the air)
    const hide = [], walk = o => { if (!o.visible || o.userData.grass3d) return; if (skip.has(o)) { hide.push(o); return; } if (o.isPoints || o.isLine || o.isSprite || o.isSkinnedMesh || o.isInstancedMesh) { hide.push(o); return; } if (o.isMesh && o.geometry) { const ms = Array.isArray(o.material) ? o.material : [o.material], tr = ms.every(m => m.transparent || m.depthWrite === false || m.side === THREE.BackSide || m.blending === THREE.AdditiveBlending); if (tr) { hide.push(o); return; } const gr = ms.some(m => m.userData && m.userData.grass); if (gr) n++; swap.push([o, o.material]); o.material = gr ? this.mGrass : this.mOther; } for (const c of o.children) walk(c); };
    walk(sc); for (const o of hide) o.visible = false;
    const bg = sc.background, fog = sc.fog, au = r.shadowMap.autoUpdate; sc.background = null; sc.fog = null; r.shadowMap.autoUpdate = false;
    this.maskCam.position.set(cx, 300, cz); this.maskCam.lookAt(cx, 0, cz); this.maskCam.updateMatrixWorld();
    r.setRenderTarget(this.mask); r.setClearColor(0x000000, 1); r.clear(); r.render(sc, this.maskCam); r.setRenderTarget(null);
    for (const [o, m] of swap) o.material = m; for (const o of hide) o.visible = true; sc.background = bg; sc.fog = fog; r.shadowMap.autoUpdate = au;
    this.maskC.set(cx, 0, cz); this.has = n > 0; for (const L of this.layers) L.u.uMaskC.value.set(cx, cz);
  },
  frame(rdt) {
    if (!this.layers.length) { if (!Game.renderer || !G.scene) return; this.init(); }
    const k = G.grassK || 0, on = k > 0 && G.state !== 'menu' && World.cur;
    if (on) { const c = G.camera.position; if (this.worldId !== World.cur.id || Math.hypot(c.x - this.maskC.x, c.z - this.maskC.z) > this.S * 0.3) { this.worldId = World.cur.id; this.drawMask(Math.round(c.x / 10) * 10, Math.round(c.z / 10) * 10); } }
    this.t += rdt; const F = Real.fol; F.uT.value = this.t; F.uCamW.value.copy(G.camera.position); if (G.sun) F.uSunW.value.copy(G.sun.position).sub(G.sun.target.position).normalize();
    if (World.cur && this.folWorld !== World.cur.id) { this.folWorld = World.cur.id; const lm = KT._.leaves && KT._.leaves.map; G.scene.traverse(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (lm && m && m.map === lm) Real.foliage(m); if (m && m.userData && m.userData.paint) Real.carDirt(m); if (m && m.isMeshStandardMaterial && m.polygonOffset && !m.map && m.color && (m.color.getHex() === 0xdedbd2 || m.color.getHex() === 0xd9a520)) Real.paintWear(m); } }); }
    for (const L of this.layers) {
      const vis = !!(on && this.has); if (vis && !L.mesh.parent) G.scene.add(L.mesh); L.mesh.visible = vis; if (!vis) continue;
      L.mesh.geometry.instanceCount = Math.floor(L.n * Math.min(1, k)); L.u.uCam.value.copy(G.camera.position); L.u.uT.value = this.t;
    }
    if (on && this.has) this.pushers();
  },
};

// ---------------------------------------------------------------- inside the halls: sunbeams through the high windows, dust in them, and the mess of a working floor
const Halls = {
  // windows of each hall: [x, y, z, width, height, inward normal z]
  WIN: {
    lab: (() => { const l = []; for (let x = -40; x <= 40; x += 8) for (const s of [-1, 1]) l.push([x, 11.3, s * 35.98, 5, 2.2, -s]); return l; })(),
    machines: (() => { const l = []; for (let x = -93.75; x <= 93.8; x += 8.5) for (const s of [-1, 1]) l.push([x, 8.2, s * 59.99, 6, 4.6, -s]); return l; })(),
  },
  K: { lab: 0.06, machines: 0.1 }, built: {}, t: { value: 0 },
  beamMat() {
    return this.bm || (this.bm = new THREE.ShaderMaterial({
      uniforms: { uT: this.t, uK: { value: 0.06 }, uC: { value: new THREE.Color(1.0, 0.93, 0.8) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uT, uK; uniform vec3 uC; varying vec2 vUv; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float side = sin(3.14159 * clamp(vUv.x, 0.0, 1.0)); side *= side; float along = smoothstep(0.0, 0.06, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.4);
          float dust = 0.65 + 0.35 * n(vec2(vW.x * 0.9 + uT * 0.05, vW.y * 0.7 - uT * 0.03) + vW.z * 0.6);
          gl_FragColor = vec4(uC * uK * side * along * dust, 1.0); }`,
    }));
  },
  build(id) {
    const W = this.WIN[id]; if (!W || !G.sunOffset) return null; const g = new THREE.Group(), L = G.sunOffset.clone().normalize().negate(), pos = [], uv = [], idx = [], dust = [];
    for (const [x, y, z, w, hh, nz] of W) {
      if (L.z * nz < 0.08 || L.y > -0.2) continue; const len = (y - 0.2) / -L.y, C = new V3(x, y, z);
      for (const [A, s] of [[new V3(1, 0, 0), w], [new V3(0, 1, 0), hh]]) { const b = pos.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = C.clone().addScaledVector(A, (u - 0.5) * s).addScaledVector(L, v * len); pos.push(p.x, p.y, p.z); uv.push(u, v); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
      for (let i = 0; i < 70; i++) { const p = C.clone().addScaledVector(new V3(1, 0, 0), (Math.random() - 0.5) * w).addScaledVector(new V3(0, 1, 0), (Math.random() - 0.5) * hh).addScaledVector(L, Math.random() * len * 0.85); dust.push(p.x, p.y, p.z); }
    }
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = this.beamMat().clone(); m.uniforms.uT = this.t; m.uniforms.uK.value = this.K[id] || 0.05; const beams = new THREE.Mesh(geo, m); beams.renderOrder = 3; beams.frustumCulled = false; g.add(beams);
    // dust specks that only show where the sun catches them
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3));
    const dm = new THREE.ShaderMaterial({ uniforms: { uT: this.t }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float uT; varying float vA; void main(){ vec3 p = position; float s = fract(sin(dot(p.xz, vec2(12.9898, 78.233))) * 43758.5453); p += vec3(sin(uT * 0.21 + s * 40.0), sin(uT * 0.13 + s * 23.0) * 0.6 - 0.15 * fract(uT * 0.02 + s), cos(uT * 0.17 + s * 31.0)) * 0.35; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(32.0 / -mv.z, 1.0, 4.0); vA = (0.5 + 0.5 * sin(uT * 2.0 + s * 60.0)) * clamp(1.0 - (-mv.z) / 18.0, 0.0, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(d)) * vA * 0.55; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a, 1.0); }' });
    const pts = new THREE.Points(dg, dm); pts.frustumCulled = false; g.add(pts);
    return g;
  },
  // litter, tape, oil and water marks on the floor: a working place, not a fresh render
  clutterTex() {
    if (this.ct) return this.ct; const N = 1024, c = 256, { c: cv, ctx } = makeCanvas(N); ctx.clearRect(0, 0, N, N);
    const cell = (i, f) => { ctx.save(); ctx.translate((i % 4) * c + c / 2, Math.floor(i / 4) * c + c / 2); f(); ctx.restore(); };
    cell(0, () => { ctx.rotate(0.3); ctx.fillStyle = '#ecebe6'; ctx.fillRect(-70, -95, 140, 190); ctx.strokeStyle = 'rgba(90,110,160,0.35)'; for (let y = -70; y < 90; y += 12) { ctx.beginPath(); ctx.moveTo(-60, y); ctx.lineTo(60, y); ctx.stroke(); } ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(-70, -10, 140, 3); });
    cell(1, () => { ctx.rotate(-0.5); ctx.fillStyle = '#e7c21c'; ctx.fillRect(-110, -14, 220, 28); ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = -110; x < 110; x += 9) ctx.fillRect(x, -14, 1, 28); });
    cell(2, () => { const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 110); g.addColorStop(0, 'rgba(18,16,14,0.8)'); g.addColorStop(0.6, 'rgba(25,22,18,0.55)'); g.addColorStop(1, 'rgba(25,22,18,0)'); ctx.fillStyle = g; ctx.scale(1.15, 0.8); ctx.beginPath(); for (let a = 0; a < 6.3; a += 0.3) { const r = 80 + Math.sin(a * 3) * 18 + Math.cos(a * 5) * 10; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.fill(); });
    cell(3, () => { ctx.strokeStyle = 'rgba(70,64,52,0.35)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(0, 0, 95, 80, 0.2, 0, 6.28); ctx.stroke(); ctx.strokeStyle = 'rgba(70,64,52,0.15)'; ctx.lineWidth = 16; ctx.stroke(); });
    cell(4, () => { ctx.rotate(0.7); ctx.fillStyle = '#9b7a4e'; ctx.beginPath(); ctx.moveTo(-90, -60); ctx.lineTo(80, -70); ctx.lineTo(95, 55); ctx.lineTo(-70, 75); ctx.fill(); ctx.strokeStyle = 'rgba(60,40,20,0.4)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-80, 0); ctx.lineTo(85, -5); ctx.stroke(); });
    cell(5, () => { for (let i = 0; i < 300; i++) { const a = Math.random() * 6.28, r = Math.pow(Math.random(), 1.6) * 100; ctx.fillStyle = `rgba(${120 + Math.random() * 40 | 0},${110 + Math.random() * 30 | 0},${95 | 0},${0.3 + Math.random() * 0.5})`; ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.7, 2 + Math.random() * 3, 2 + Math.random() * 3); } });
    cell(6, () => { ctx.fillStyle = '#26282a'; ctx.rotate(0.4); ctx.fillRect(-100, -8, 200, 16); ctx.rotate(1.2); ctx.fillRect(-100, -8, 200, 16); });
    cell(7, () => { ctx.rotate(-0.2); ctx.fillStyle = '#7a6f62'; ctx.beginPath(); for (let a = 0; a < 6.3; a += 0.25) { const r = 70 + Math.sin(a * 4) * 15 + Math.random() * 10; ctx.lineTo(Math.cos(a) * r * 1.2, Math.sin(a) * r * 0.8); } ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-70 + i * 25, -40); ctx.quadraticCurveTo(-60 + i * 25, 0, -75 + i * 25, 40); ctx.stroke(); } });
    for (let i = 8; i < 16; i++) cell(i, () => { const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 100); const k = i % 2 ? '20,18,16' : '60,56,48'; g.addColorStop(0, `rgba(${k},${i % 2 ? 0.55 : 0.25})`); g.addColorStop(1, `rgba(${k},0)`); ctx.fillStyle = g; ctx.scale(1 + (i % 3) * 0.3, 0.7 + (i % 4) * 0.15); ctx.beginPath(); ctx.arc(0, 0, 100, 0, 6.28); ctx.fill(); });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.maxAniso || 4; return this.ct = t;
  },
  clutter(id) {
    const B = { lab: [44, 34, 0.004], machines: [97, 57, 0.004] }[id]; if (!B) return null; const n = id === 'lab' ? 110 : 420;
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); const mat = new THREE.MeshStandardMaterial({ map: this.clutterTex(), transparent: true, alphaTest: 0.02, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3 });
    mat.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv = (uv + vec2(mod(aCell, 4.0), 3.0 - floor(aCell / 4.0))) / 4.0;'); };
    mat.customProgramCacheKey = () => 'klClutter';
    const im = new THREE.InstancedMesh(geo, mat, n), cells = new Float32Array(n), m4 = new THREE.Matrix4(), q = new Q4(), s = new V3();
    for (let i = 0; i < n; i++) {
      const edge = Math.random() < 0.6, cl = Math.floor(Math.random() * 16); let x = (Math.random() * 2 - 1) * B[0], z = (Math.random() * 2 - 1) * B[1];
      if (edge) { if (Math.random() < 0.5) z = Math.sign(z || 1) * (B[1] - Math.random() * 3); else x = Math.sign(x || 1) * (B[0] - Math.random() * 3); }
      const sz = cl < 8 ? [0.35, 0.9, 1.1, 0.7, 0.55, 0.8, 0.6, 0.5][cl] : 0.6 + Math.random() * 1.6;
      q.setFromAxisAngle(new V3(0, 1, 0), Math.random() * 6.28); s.set(sz, 1, sz * (0.8 + Math.random() * 0.4)); m4.compose(new V3(x, B[2] + i * 0.00002, z), q, s); im.setMatrixAt(i, m4); cells[i] = cl;
    }
    geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 1)); im.receiveShadow = true; im.renderOrder = 1; im.frustumCulled = false; return im;
  },
  frame(rdt) {
    this.t.value += rdt; const id = World.cur && World.cur.id; if (!id || this.cur === id) return; this.cur = id;
    for (const k in this.built) if (this.built[k].parent) this.built[k].parent.remove(this.built[k]);
    if (!this.WIN[id]) return; if (!this.built[id]) { const g = new THREE.Group(); const b = this.build(id), c = this.clutter(id); if (b) g.add(b); if (c) g.add(c); g.userData.grass3d = true; this.built[id] = g; } G.scene.add(this.built[id]);
  },
};

// ---------------------------------------------------------------- sun shadows with a real penumbra (High / Ultra)
// The sun is not a point: a shadow is sharp where the thing touches the ground and goes soft further away from it.
// Looks for what blocks the light first, then blurs by how far that is above the surface (percentage-closer soft shadows).
{
  let q = 'high'; try { q = (typeof loadSettings === 'function' ? loadSettings() : DEFAULT_SETTINGS).quality; } catch (e) { /* defaults */ }
  const ch = THREE.ShaderChunk.shadowmap_pars_fragment, at = ch.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
  if ((q === 'high' || q === 'ultra') && at > ch.indexOf('float getShadow(') && ch.indexOf('float getShadow(') > 0 && ch.indexOf('float texture2DCompare') > 0) {
    const pcss = `
      const vec2 klDisk[16] = vec2[16](vec2(-0.94201624, -0.39906216), vec2(0.94558609, -0.76890725), vec2(-0.094184101, -0.92938870), vec2(0.34495938, 0.29387760), vec2(-0.91588581, 0.45771432), vec2(-0.81544232, -0.87912464), vec2(-0.38277543, 0.27676845), vec2(0.97484398, 0.75648379), vec2(0.44323325, -0.97511554), vec2(0.53742981, -0.47373420), vec2(-0.26496911, -0.41893023), vec2(0.79197514, 0.19090188), vec2(-0.24188840, 0.99706507), vec2(-0.81409955, 0.91437590), vec2(0.19984126, 0.78641367), vec2(0.14383161, -0.14100790));
      float klPCSS(sampler2D sm, vec2 size, vec4 sc) {
        float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
        float tex = 1.0 / size.x, search = 14.0 * tex, zB = 0.0, nB = 0.0;
        for (int i = 0; i < 16; i++) { float d = unpackRGBAToDepth(texture2D(sm, sc.xy + R * klDisk[i] * search)); if (d < sc.z) { zB += d; nB += 1.0; } }
        if (nB < 0.5) return 1.0;
        zB /= nB; float pen = clamp((sc.z - zB) * 560.0 * tex, 1.1 * tex, 14.0 * tex), lit = 0.0;
        for (int i = 0; i < 16; i++) lit += step(sc.z, unpackRGBAToDepth(texture2D(sm, sc.xy + R * klDisk[i] * pen)));
        return lit / 16.0;
      }
      `;
    THREE.ShaderChunk.shadowmap_pars_fragment = ch.replace('float texture2DCompare', pcss + 'float texture2DCompare').replace('#if defined( SHADOWMAP_TYPE_PCF )', 'return klPCSS( shadowMap, shadowMapSize, shadowCoord );\n\t\t#if defined( SHADOWMAP_TYPE_PCF )');
    Real.pcss = true;
  }
}

{ // hooks: the better grass texture, ground shading in every world, and the per-frame grass
  KT.make.grass = () => Real.grassTex();
  // galvanised trapezoidal roof deck: ribs every 20 cm (512 px = 2 m), zinc spangle, dust on the flats
  KT.make.corrugated = () => { const N = 512, Pd = 51.2; return KT.pix(N, N, 5, (x, y, c) => { const t = (x % Pd) / Pd, hgt = t < 0.18 ? t / 0.18 : t < 0.5 ? 1 : t < 0.68 ? 1 - (t - 0.5) / 0.18 : 0, sp = valueNoise(x / 5, y / 5, 501, 0), du = fbm(x / 90, y / 90, 3, 503, 0), v = 172 + sp * 26 - du * 30 - (hgt > 0 && hgt < 1 ? 14 : 0); c[0] = v * 0.97; c[1] = v * 0.99; c[2] = v; return hgt; }); };
  const std = KT.std; KT.std = function (name, o) {
    const m = std.call(this, name, o);
    if (name === 'grass') { m.userData.grass = true; Real.ground(m, true, 0.2); }
    else if (name === 'plaster' && o && o.color === 0x85827c) Real.ground(m, true, 0.16, { joints: 6 }); // the factory's concrete floor
    else if (name === 'asphalt' || name === 'rust') Real.ground(m, true, 0.14);
    else if (name === 'plaster') Real.ground(m, true, 0.12, { grime: 1 });
    else if (name === 'stone' || name === 'brick') Real.ground(m, false, 0.12, { grime: 1 });
    else if (name === 'paving') Real.ground(m, false, 0.12);
    else if (name === 'facade') { Real.ground(m, false, 0.06, { grime: 1 }); Real.windows(m); }
    return m;
  };
  const em = window.envMaterials; window.envMaterials = function () { const r = em.apply(this, arguments); const M = ENV.mats; Real.ground(M.floor, false, 0.1); Real.ground(M.concrete, true, 0.16); Real.ground(M.darkConcrete, true, 0.16); Real.ground(M.sand, true, 0.18); Real.ground(M.wall, false, 0.07, { grime: 1 }); return r; };
  // air: far things fade into the haze of each place (dusty halls, city air, a warm summer valley)
  const HAZE = { lab: [0x9ea6ad, 0.0055], machines: [0x9b948a, 0.0038], city: [0xbac6d2, 0.0042], stairs: [0xcdbfae, 0.0026] };
  const ap = World.apply; World.apply = function () { const r = ap.apply(this, arguments); const h = HAZE[this.cur && this.cur.id]; G.scene.fog = h ? new THREE.FogExp2(h[0], h[1]) : null; if (Game.pipe) Game.pipe.ssr = SHINE[this.cur && this.cur.id] || 0; return r; };
  // how much each world's floor mirrors what stands on it (polished lab vinyl, sealed factory concrete, dry streets, lawn)
  const SHINE = { lab: 1.05, machines: 0.45, city: 0.1, stairs: 0 };
  const fr = Game.frame; Game.frame = function (now) { if (World.cur && G.scene && !G.scene.fog && HAZE[World.cur.id] && !Grass3D.masking) { const h = HAZE[World.cur.id]; G.scene.fog = new THREE.FogExp2(h[0], h[1]); if (this.pipe) this.pipe.ssr = SHINE[World.cur.id] || 0; } const rdt = Math.min(0.1, Math.max(0, (now - (this.last || now)) / 1000)); try { Grass3D.frame(rdt); } catch (e) { console.warn('grass', e); } try { if (G.scene && G.state !== 'menu') Halls.frame(rdt); } catch (e) { console.warn('halls', e); } return fr.apply(this, arguments); };
}
