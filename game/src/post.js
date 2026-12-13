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
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = max(c.r, max(c.g, c.b));
          float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
          float w = max(soft, l - uThreshold) / max(l, 1e-4); gl_FragColor = vec4(min(c * w, vec3(40.0)), 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){ vec3 s = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
          s += texture2D(tDiffuse, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
          s += texture2D(tDiffuse, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
          s += texture2D(tDiffuse, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
          s += texture2D(tDiffuse, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
          gl_FragColor = vec4(s, 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, tB4: { value: null },
        uBloom: { value: 0.6 }, uExposure: { value: 1.0 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uVignette: { value: 0.35 },
        uTime: { value: 0 }, uDesat: { value: 0 }, uUseBloom: { value: 1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: `uniform sampler2D tScene, tB0, tB1, tB2, tB3, tB4; uniform float uBloom, uExposure, uVignette, uTime, uDesat, uUseBloom; uniform vec4 uFlash; varying vec2 vUv;
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c)); }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tScene, vUv).rgb;
          if (uUseBloom > 0.5) {
            vec3 b = texture2D(tB0, vUv).rgb * 0.30 + texture2D(tB1, vUv).rgb * 0.26 + texture2D(tB2, vUv).rgb * 0.2 + texture2D(tB3, vUv).rgb * 0.14 + texture2D(tB4, vUv).rgb * 0.1;
            c += b * uBloom;
          }
          c *= uExposure;
          c = aces(c * 0.9);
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
    this.mips = []; this.tmps = [];
    this.flash = new THREE.Vector4(1, 1, 1, 0);
    // the world and the hands are drawn into the same smoothed (multisampled) picture. The library would copy that
    // picture out after each of the two; switching the sample count off while the first one ends leaves one copy
    const sm = renderer.shadowMap, render = sm.render, self = this; this.hold = false;
    sm.render = function (...a) { render.apply(this, a); if (self.hold) self.rt.samples = 0; };
  }

  setSize(w, h) {
    this.w = w; this.h = h;
    if (this.rt) { this.rt.dispose(); this.bright.dispose(); this.mips.forEach(m => m.dispose()); this.tmps.forEach(m => m.dispose()); }
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true });
    this.r.properties.get(this.rt).__ignoreDepthValues = true; // the depth of the smoothed picture is never read, so do not copy it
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
    this.hold = !!vmScene; r.render(scene, camera); this.hold = false; this.rt.samples = this.samples;
    if (vmScene) { r.autoClear = false; r.clearDepth(); r.render(vmScene, vmCamera); r.autoClear = true; }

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
