'use strict';
// ---------------------------------------------------------------------------
// Render pipeline: HDR scene -> bloom -> ACES tonemap + grading (custom, no addons)
// ---------------------------------------------------------------------------
const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

class Pipeline {
  constructor(renderer) {
    this.r = renderer;
    this.enabled = true;
    this.bloomOn = true;
    this.samples = 4;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(geo, null);
    this.quad.frustumCulled = false;
    this.qscene = new THREE.Scene(); this.qscene.add(this.quad);

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: 1.0 }, uKnee: { value: 0.5 } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uThreshold; uniform float uKnee; varying vec2 vUv;
        void main(){ vec3 c = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0)); if (!(c.r < 1e4 && c.g < 1e4 && c.b < 1e4)) c = vec3(0.0); float l = max(c.r, max(c.g, c.b)); // broken (NaN/inf) pixels give no glow
          float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
          float w = max(soft, l - uThreshold) / max(l, 1e-4); gl_FragColor = vec4(min(c * w, vec3(40.0)), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec4 s = texture2D(tDiffuse, vUv) * 0.2270270270;
          s += texture2D(tDiffuse, vUv + uDir * 1.3846153846) * 0.3162162162;
          s += texture2D(tDiffuse, vUv - uDir * 1.3846153846) * 0.3162162162;
          s += texture2D(tDiffuse, vUv + uDir * 3.2307692308) * 0.0702702703;
          s += texture2D(tDiffuse, vUv - uDir * 3.2307692308) * 0.0702702703;
          gl_FragColor = s; }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, tB4: { value: null },
        uBloom: { value: 0.6 }, uExposure: { value: 1.0 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uVignette: { value: 0.35 },
        uTime: { value: 0 }, uDesat: { value: 0 }, uUseBloom: { value: 1 }, uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) }, uSharp: { value: 0.32 },
      },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tScene, tB0, tB1, tB2, tB3, tB4; uniform float uBloom, uExposure, uVignette, uTime, uDesat, uUseBloom, uSharp; uniform vec2 uTexel; uniform vec4 uFlash; varying vec2 vUv;
        vec3 rrt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
        vec3 aces(vec3 c){ const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777); const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); return clamp(O * rrt(I * c), 0.0, 1.0); }
        vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 dc = vUv - 0.5; float ca = dot(dc, dc) * 0.0035;
          vec3 c = vec3(texture2D(tScene, vUv - dc * ca).r, texture2D(tScene, vUv).g, texture2D(tScene, vUv + dc * ca).b);
          vec3 nb = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb + texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb;
          c = max(c, vec3(0.0)); if (!(c.r < 1e4 && c.g < 1e4 && c.b < 1e4)) c = vec3(0.0); nb = clamp(nb, vec3(0.0), vec3(4e4)); // a broken pixel is drawn black, not as a white spot
          vec3 lc = c / (1.0 + c), ln = nb * 0.25 / (1.0 + nb * 0.25); c = clamp(lc + clamp((lc - ln) * uSharp, -0.06, 0.06), vec3(0.0), vec3(0.95)); c = c / (1.0 - c); // sharpening can no longer push a bright edge to pure white
          if (uUseBloom > 0.5) {
            vec3 b = texture2D(tB0, vUv).rgb * 0.30 + texture2D(tB1, vUv).rgb * 0.26 + texture2D(tB2, vUv).rgb * 0.2 + texture2D(tB3, vUv).rgb * 0.14 + texture2D(tB4, vUv).rgb * 0.1;
            if (b.r < 1e4 && b.g < 1e4 && b.b < 1e4) c += b * uBloom;
          }
          c *= uExposure;
          c = aces(c * 1.42);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(c, vec3(l), uDesat);
          vec2 d = vUv - 0.5; c *= 1.0 - dot(d, d) * uVignette * 1.6;
          c = mix(c, uFlash.rgb, clamp(uFlash.a, 0.0, 1.0));
          c = toSRGB(clamp(c, 0.0, 1.0));
          c += (hash(vUv * 1000.0 + uTime) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.copyMat = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }`, depthTest: false, depthWrite: false });
    // ---- ambient occlusion: creases, corners and where things touch the floor get the soft shade they have in life
    this.aoOn = true;
    this.aoMat = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uRadius: { value: 1.0 }, uRes: { value: new THREE.Vector2() }, uFrame: { value: 0 } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDepth; uniform mat4 uProj, uProjInv; uniform float uRadius, uFrame; uniform vec2 uRes; varying vec2 vUv;
        vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main(){
          float d0 = texture2D(tDepth, vUv).r; if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
          vec3 p = viewPos(vUv);
          vec3 px = viewPos(vUv + vec2(1.0 / uRes.x, 0.0)) - p, py = viewPos(vUv + vec2(0.0, 1.0 / uRes.y)) - p;
          vec3 qx = p - viewPos(vUv - vec2(1.0 / uRes.x, 0.0)), qy = p - viewPos(vUv - vec2(0.0, 1.0 / uRes.y));
          vec3 n = normalize(cross(abs(qx.z) < abs(px.z) ? qx : px, abs(qy.z) < abs(py.z) ? qy : py));
          float a = ign(gl_FragCoord.xy + uFrame * 5.588) * 6.2831853; vec3 rnd = vec3(cos(a), sin(a), 0.0);
          vec3 t = normalize(rnd - n * dot(rnd, n)), b = cross(n, t);
          float R = uRadius * clamp(-p.z / 5.0, 0.3, 1.2), occ = 0.0;
          for (int i = 0; i < 14; i++) {
            float fi = float(i), h = fract(fi * 0.618034 + ign(gl_FragCoord.yx) * 0.37), r = fract(fi * 0.7548777 + 0.13);
            float ph = fi * 2.3999632 + a, ct = sqrt(1.0 - h), st = sqrt(h);
            vec3 k = vec3(cos(ph) * st, sin(ph) * st, ct) * mix(0.12, 1.0, r * r);
            vec3 s = p + (t * k.x + b * k.y + n * k.z) * R;
            vec4 c = uProj * vec4(s, 1.0); vec2 su = c.xy / c.w * 0.5 + 0.5;
            if (su.x < 0.0 || su.y < 0.0 || su.x > 1.0 || su.y > 1.0) continue;
            float sz = viewPos(su).z;
            occ += step(s.z + 0.015 + 0.004 * -p.z, sz) * smoothstep(0.0, 1.0, R * 1.5 / max(abs(p.z - sz), 1e-3));
          }
          float ao = 1.0 - occ / 14.0; ao = mix(1.0, ao, smoothstep(60.0, 25.0, -p.z));
          gl_FragColor = vec4(vec3(ao), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    // blur that keeps edges: does not smear the shade of a near thing onto the far wall behind it
    this.aoBlur = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uProjInv: { value: new THREE.Matrix4() } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tAO, tDepth; uniform vec2 uDir; uniform mat4 uProjInv; varying vec2 vUv;
        float vz(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.z / p.w; }
        void main(){ float z0 = vz(vUv), s = 0.0, w = 0.0;
          for (int i = -4; i <= 4; i++) { vec2 uv = vUv + uDir * float(i); float z = vz(uv), k = exp(-float(i * i) / 10.0) * exp(-abs(z - z0) * 8.0 / max(0.5, -z0 * 0.15)); s += texture2D(tAO, uv).r * k; w += k; }
          gl_FragColor = vec4(vec3(s / max(w, 1e-4)), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    // darken the picture with it (the hands are drawn after this, so they are left alone)
    this.aoApply = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: null }, uStrength: { value: 1.0 } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tAO; uniform float uStrength; varying vec2 vUv; void main(){ float a = texture2D(tAO, vUv).r; a = pow(a, 2.4 * uStrength); gl_FragColor = vec4(vec3(a), 1.0); }`,
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    });
    // ---- reflections in shiny floors: the picture itself, mirrored along the floor, found by stepping along the depth
    this.ssr = 0; // strength per world (0 = off)
    this.ssrMat = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, tColor: { value: null }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uK: { value: 0 }, uFrame: { value: 0 } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDepth, tColor; uniform mat4 uProj, uProjInv, uViewInv; uniform vec2 uRes; uniform float uK, uFrame; varying vec2 vUv;
        vec3 vp(vec2 uv){ float d = texture2D(tDepth, uv).r; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          float d0 = texture2D(tDepth, vUv).r; if (d0 >= 0.99999) { gl_FragColor = vec4(0.0); return; }
          vec3 p = vp(vUv), px = vp(vUv + vec2(1.0 / uRes.x, 0.0)) - p, py = vp(vUv + vec2(0.0, 1.0 / uRes.y)) - p;
          vec3 n = normalize(cross(px, py)); vec3 nw = normalize(mat3(uViewInv) * n);
          if (nw.y < 0.92) { gl_FragColor = vec4(0.0); return; }
          vec3 wp = (uViewInv * vec4(p, 1.0)).xyz; n = normalize(mat3(transpose(uViewInv)) * vec3(0.0, 1.0, 0.0));
          vec3 v = normalize(p), r = reflect(v, n); float j = h(gl_FragCoord.xy + uFrame) * 0.8 + 0.6, t = 0.06 * j;
          vec3 col = vec3(0.0); float hit = 0.0; vec2 huv = vec2(0.0);
          for (int i = 0; i < 28; i++) {
            vec3 q = p + r * t; vec4 c = uProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
            if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 || q.z > -0.05) break;
            float sz = vp(uv).z, th = 0.08 + t * 0.06;
            if (sz > q.z && sz - q.z < th) { float a = t * 0.5, b = t; for (int k = 0; k < 5; k++) { float m = (a + b) * 0.5; vec3 qm = p + r * m; vec4 cm = uProj * vec4(qm, 1.0); vec2 um = cm.xy / cm.w * 0.5 + 0.5; if (vp(um).z > qm.z) b = m; else a = m; } vec4 cb = uProj * vec4(p + r * b, 1.0); huv = cb.xy / cb.w * 0.5 + 0.5; hit = 1.0; break; }
            t *= 1.22; t += 0.02;
          }
          if (hit < 0.5) { gl_FragColor = vec4(0.0); return; }
          vec2 e = smoothstep(0.0, 0.12, huv) * smoothstep(1.0, 0.88, huv);
          col = max(texture2D(tColor, huv).rgb, vec3(0.0)); if (!(col.r < 1e4 && col.g < 1e4 && col.b < 1e4)) col = vec3(0.0); col = min(col, vec3(6.0)); col = col / (1.0 + max(col.r, max(col.g, col.b)) * 0.25);
          float cosv = max(0.0, dot(-v, n)), fr = 0.12 + 0.88 * pow(1.0 - cosv, 4.0);
          float wear = 0.45 + 0.55 * smoothstep(0.3, 0.75, n2(wp.xz * 0.35) * 0.6 + n2(wp.xz * 1.7) * 0.4);
          float k = uK * fr * wear * e.x * e.y * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(6.0, 14.0, t));
          gl_FragColor = vec4(col * k, k); }`,
      depthTest: false, depthWrite: false,
    });
    this.ssrAdd = new THREE.ShaderMaterial({ uniforms: { tR: { value: null } }, vertexShader: FS_VERT, fragmentShader: `uniform sampler2D tR; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tR, vUv); }`, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.frameN = 0;
    this.mips = []; this.tmps = [];
    this.flash = new THREE.Vector4(1, 1, 1, 0);
    // the world and the hands are drawn into the same smoothed (multisampled) picture. The library would copy that
    // picture out after each of the two; switching the sample count off while the first one ends leaves one copy
    const sm = renderer.shadowMap, render = sm.render, self = this; this.hold = false;
    sm.render = function (...a) { render.apply(this, a); if (self.hold) self.rt.samples = 0; };
  }

  setSize(w, h) {
    this.w = w; this.h = h; this.compMat.uniforms.uTexel.value.set(1 / w, 1 / h);
    if (this.rt) { this.rt.dispose(); if (this.rt.depthTexture) this.rt.depthTexture.dispose(); this.bright.dispose(); this.mips.forEach(m => m.dispose()); this.tmps.forEach(m => m.dispose()); this.aoA.dispose(); this.aoB.dispose(); this.ssrA.dispose(); this.ssrB.dispose(); }
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true });
    this.rt.depthTexture = new THREE.DepthTexture(w, h); this.rt.depthTexture.type = THREE.UnsignedIntType; // the world's depth, read by the shading in creases
    const ao = { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.aoA = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), ao); this.aoB = this.aoA.clone(); this.ssrA = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.ssrB = this.ssrA.clone();
    this.bright = new THREE.WebGLRenderTarget(Math.max(1, w >> 1), Math.max(1, h >> 1), opt);
    this.mips = []; this.tmps = [];
    let mw = w >> 1, mh = h >> 1;
    for (let i = 0; i < 5; i++) {
      mw = Math.max(1, mw >> (i === 0 ? 0 : 1)); mh = Math.max(1, mh >> (i === 0 ? 0 : 1));
      this.tmps.push(new THREE.WebGLRenderTarget(mw, mh, opt));
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, opt));
    }
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.qscene, this.cam);
  }

  render(scene, camera, vmScene, vmCamera) {
    const r = this.r;
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.autoClear = true;
      r.render(scene, camera);
      if (vmScene) { r.autoClear = false; r.clearDepth(); r.render(vmScene, vmCamera); r.autoClear = true; }
      return;
    }
    r.setRenderTarget(this.rt);
    r.autoClear = true;
    const rp = r.properties.get(this.rt), ao = this.aoOn && this.samples > 0;
    const ssr = ao && this.ssr > 0; rp.__ignoreDepthValues = !ao; // keep the world's depth only when it is used
    r.render(scene, camera);
    rp.__ignoreDepthValues = true; // later draws into the picture must not replace it
    if (ao) {
      const am = this.aoMat.uniforms, inv = camera.projectionMatrixInverse; this.frameN = (this.frameN + 1) % 64;
      am.tDepth.value = this.rt.depthTexture; am.uProj.value.copy(camera.projectionMatrix); am.uProjInv.value.copy(inv); am.uRes.value.set(this.aoA.width, this.aoA.height); am.uFrame.value = 0; // a fixed noise pattern: a new one every frame made the shading crawl and flicker
      this.pass(this.aoMat, this.aoA);
      const bu = this.aoBlur.uniforms; bu.tDepth.value = this.rt.depthTexture; bu.uProjInv.value.copy(inv);
      bu.tAO.value = this.aoA.texture; bu.uDir.value.set(1 / this.aoA.width, 0); this.pass(this.aoBlur, this.aoB);
      bu.tAO.value = this.aoB.texture; bu.uDir.value.set(0, 1 / this.aoA.height); this.pass(this.aoBlur, this.aoA);
      if (ssr) { const su = this.ssrMat.uniforms; su.tDepth.value = this.rt.depthTexture; su.tColor.value = this.rt.texture; su.uProj.value.copy(camera.projectionMatrix); su.uProjInv.value.copy(inv); su.uViewInv.value.copy(camera.matrixWorld); su.uRes.value.set(this.ssrA.width, this.ssrA.height); su.uK.value = this.ssr; su.uFrame.value = 0; this.pass(this.ssrMat, this.ssrA);
        const bm = this.blurMat.uniforms; bm.tDiffuse.value = this.ssrA.texture; bm.uDir.value.set(1 / this.ssrA.width, 0); this.pass(this.blurMat, this.ssrB); bm.tDiffuse.value = this.ssrB.texture; bm.uDir.value.set(0, 1 / this.ssrA.height); this.pass(this.blurMat, this.ssrA); }
      this.aoApply.uniforms.tAO.value = this.aoA.texture; r.autoClear = false; this.pass(this.aoApply, this.rt);
      if (ssr) { this.ssrAdd.uniforms.tR.value = this.ssrA.texture; this.pass(this.ssrAdd, this.rt); }
      r.autoClear = true;
    }
    if (vmScene) { r.setRenderTarget(this.rt); r.autoClear = false; r.clearDepth(); r.render(vmScene, vmCamera); r.autoClear = true; }

    const cu = this.compMat.uniforms;
    if (this.bloomOn) {
      this.brightMat.uniforms.tDiffuse.value = this.rt.texture;
      this.pass(this.brightMat, this.bright);
      let input = this.bright;
      for (let i = 0; i < 5; i++) {
        const t = this.tmps[i], m = this.mips[i];
        this.blurMat.uniforms.tDiffuse.value = input.texture;
        this.blurMat.uniforms.uDir.value.set(1 / t.width, 0);
        this.pass(this.blurMat, t);
        this.blurMat.uniforms.tDiffuse.value = t.texture;
        this.blurMat.uniforms.uDir.value.set(0, 1 / m.height);
        this.pass(this.blurMat, m);
        input = m;
      }
      cu.tB0.value = this.mips[0].texture; cu.tB1.value = this.mips[1].texture; cu.tB2.value = this.mips[2].texture;
      cu.tB3.value = this.mips[3].texture; cu.tB4.value = this.mips[4].texture;
    }
    cu.uUseBloom.value = this.bloomOn ? 1 : 0;
    cu.tScene.value = this.rt.texture;
    cu.uFlash.value.copy(this.flash);
    cu.uTime.value = (performance.now() % 10000) * 0.001;
    this.pass(this.compMat, null);
  }
}
