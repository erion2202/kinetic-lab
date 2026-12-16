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
  ground(mat, stoch, macro) {
    if (!mat || mat.userData.realGround) return mat; mat.userData.realGround = true; const ob = mat.onBeforeCompile, k = macro === undefined ? 0.14 : macro;
    mat.onBeforeCompile = (sh, r) => {
      if (ob) ob(sh, r); sh.uniforms.uMacro = { value: k };
      sh.vertexShader = 'varying vec3 vRealW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vRealW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vRealW; uniform float uMacro;\n' + this.NOISE + '\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          ${stoch ? `vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.87 + vec2(0.37, 0.71);
          vec4 tB = texture2D(map, uvB); float kb = smoothstep(0.32, 0.68, rF(vRealW.xz * 0.09 + 3.0));
          sampledDiffuseColor = mix(sampledDiffuseColor, tB, kb);` : ''}
          float mac = rF(vRealW.xz * 0.05) * 0.65 + rF(vRealW.xz * 0.21 + 9.0) * 0.35;
          sampledDiffuseColor.rgb *= 1.0 + (mac - 0.5) * 2.0 * uMacro;
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * vec3(1.03, 1.0, 0.95), smoothstep(0.55, 0.8, rF(vRealW.xz * 0.033 + 41.0)) * uMacro * 4.0);
          diffuseColor *= sampledDiffuseColor;
        #endif`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor * (0.86 + 0.28 * rF(vRealW.xz * 0.07 + 23.0)), 0.04, 1.0);`);
    };
    const ck = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null; mat.customProgramCacheKey = () => (ck ? ck() : '') + '|realGround' + (stoch ? 's' : 'm'); mat.needsUpdate = true; return mat;
  },

  // ------------------------------------------------------------ leaves: they move in the wind and glow when the sun is behind them
  fol: { uT: { value: 0 }, uSunW: { value: new V3(0, 1, 0) }, uCamW: { value: new V3() } },
  foliage(mat) {
    if (!mat || mat.userData.realFol) return; mat.userData.realFol = true; const U = this.fol;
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
    const walk = o => { if (!o.visible || skip.has(o) || o.userData.grass3d) return; if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry) { const ms = Array.isArray(o.material) ? o.material : [o.material], tr = ms.every(m => m.transparent || m.depthWrite === false || m.side === THREE.BackSide); if (!tr) { const gr = ms.some(m => m.userData && m.userData.grass); if (gr) n++; swap.push([o, o.material]); o.material = gr ? this.mGrass : this.mOther; } } for (const c of o.children) walk(c); };
    walk(sc);
    const bg = sc.background, fog = sc.fog, au = r.shadowMap.autoUpdate; sc.background = null; sc.fog = null; r.shadowMap.autoUpdate = false;
    this.maskCam.position.set(cx, 300, cz); this.maskCam.lookAt(cx, 0, cz); this.maskCam.updateMatrixWorld();
    r.setRenderTarget(this.mask); r.setClearColor(0x000000, 1); r.clear(); r.render(sc, this.maskCam); r.setRenderTarget(null);
    for (const [o, m] of swap) o.material = m; sc.background = bg; sc.fog = fog; r.shadowMap.autoUpdate = au;
    this.maskC.set(cx, 0, cz); this.has = n > 0; for (const L of this.layers) L.u.uMaskC.value.set(cx, cz);
  },
  frame(rdt) {
    if (!this.layers.length) { if (!Game.renderer || !G.scene) return; this.init(); }
    const k = G.grassK || 0, on = k > 0 && G.state !== 'menu' && World.cur;
    if (on) { const c = G.camera.position; if (this.worldId !== World.cur.id || Math.hypot(c.x - this.maskC.x, c.z - this.maskC.z) > this.S * 0.3) { this.worldId = World.cur.id; this.drawMask(Math.round(c.x / 10) * 10, Math.round(c.z / 10) * 10); } }
    this.t += rdt; const F = Real.fol; F.uT.value = this.t; F.uCamW.value.copy(G.camera.position); if (G.sun) F.uSunW.value.copy(G.sun.position).sub(G.sun.target.position).normalize();
    if (World.cur && this.folWorld !== World.cur.id) { this.folWorld = World.cur.id; const lm = KT._.leaves && KT._.leaves.map; if (lm) G.scene.traverse(o => { if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.map === lm) Real.foliage(m); }); }
    for (const L of this.layers) {
      const vis = !!(on && this.has); if (vis && !L.mesh.parent) G.scene.add(L.mesh); L.mesh.visible = vis; if (!vis) continue;
      L.mesh.geometry.instanceCount = Math.floor(L.n * Math.min(1, k)); L.u.uCam.value.copy(G.camera.position); L.u.uT.value = this.t;
    }
    if (on && this.has) this.pushers();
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
  const std = KT.std; KT.std = function (name, o) {
    const m = std.call(this, name, o);
    if (name === 'grass') { m.userData.grass = true; Real.ground(m, true, 0.2); }
    else if (name === 'asphalt' || name === 'plaster' || name === 'rust') Real.ground(m, true, 0.14);
    else if (name === 'paving' || name === 'stone' || name === 'brick') Real.ground(m, false, 0.12);
    return m;
  };
  const em = window.envMaterials; window.envMaterials = function () { const r = em.apply(this, arguments); const M = ENV.mats; Real.ground(M.floor, false, 0.1); Real.ground(M.concrete, true, 0.16); Real.ground(M.darkConcrete, true, 0.16); Real.ground(M.sand, true, 0.18); Real.ground(M.wall, false, 0.07); return r; };
  // air: far things fade into the haze of each place (dusty halls, city air, a warm summer valley)
  const HAZE = { lab: [0x9ea6ad, 0.0055], machines: [0x9b948a, 0.0075], city: [0xbac6d2, 0.0042], stairs: [0xcdbfae, 0.0026] };
  const ap = World.apply; World.apply = function () { const r = ap.apply(this, arguments); const h = HAZE[this.cur && this.cur.id]; G.scene.fog = h ? new THREE.FogExp2(h[0], h[1]) : null; if (Game.pipe) Game.pipe.ssr = SHINE[this.cur && this.cur.id] || 0; return r; };
  // how much each world's floor mirrors what stands on it (polished lab vinyl, sealed factory concrete, dry streets, lawn)
  const SHINE = { lab: 1.05, machines: 0.45, city: 0.1, stairs: 0 };
  const fr = Game.frame; Game.frame = function (now) { if (World.cur && G.scene && !G.scene.fog && HAZE[World.cur.id] && !Grass3D.masking) { const h = HAZE[World.cur.id]; G.scene.fog = new THREE.FogExp2(h[0], h[1]); if (this.pipe) this.pipe.ssr = SHINE[World.cur.id] || 0; } try { Grass3D.frame(Math.min(0.1, Math.max(0, (now - (this.last || now)) / 1000))); } catch (e) { console.warn('grass', e); } return fr.apply(this, arguments); };
}
