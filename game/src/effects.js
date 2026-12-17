'use strict';
// ---------------------------------------------------------------------------
// Visual effects: particles, decals, tracers, flashes, explosions
// ---------------------------------------------------------------------------
class Particles {
  constructor(max, tex, additive) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max); this.bounce = new Uint8Array(max);
    const g = this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize); g.setAttribute('aAlpha', this.aAlpha);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 500 } },
      vertexShader: `uniform float uScale; attribute vec3 aColor; attribute float aSize; attribute float aAlpha; varying vec3 vColor; varying float vAlpha;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / max(0.05, -mv.z), 0.0, 900.0); vColor = aColor; vAlpha = aAlpha; }`,
      fragmentShader: additive
        ? `uniform sampler2D uTex; varying vec3 vColor; varying float vAlpha; void main(){ vec4 t = texture2D(uTex, gl_PointCoord); float a = t.a * vAlpha; if (a < 0.002) discard; gl_FragColor = vec4(vColor * t.rgb * a, 1.0); }`
        : `uniform sampler2D uTex; varying vec3 vColor; varying float vAlpha; void main(){ vec4 t = texture2D(uTex, gl_PointCoord); float a = t.a * vAlpha; if (a < 0.004) discard; gl_FragColor = vec4(vColor, a); }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    });
    if (additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneFactor; this.mat.blendEquation = THREE.AddEquation; }
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
  }
  emit(p, v, life, s0, s1, c0, c1, a0, drag, grav, bounce) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = v.x; this.vel[i3 + 1] = v.y; this.vel[i3 + 2] = v.z;
    this.life[i] = 0; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i3] = c0[0]; this.c0[i3 + 1] = c0[1]; this.c0[i3 + 2] = c0[2];
    this.c1[i3] = c1[0]; this.c1[i3 + 1] = c1[1]; this.c1[i3 + 2] = c1[2];
    this.a0[i] = a0; this.drag[i] = drag; this.grav[i] = grav; this.bounce[i] = bounce ? 1 : 0;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    const i3 = i * 3, j3 = j * 3;
    for (let k = 0; k < 3; k++) { this.pos[i3 + k] = this.pos[j3 + k]; this.vel[i3 + k] = this.vel[j3 + k]; this.c0[i3 + k] = this.c0[j3 + k]; this.c1[i3 + k] = this.c1[j3 + k]; }
    this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.s0[i] = this.s0[j]; this.s1[i] = this.s1[j];
    this.a0[i] = this.a0[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j]; this.bounce[i] = this.bounce[j];
  }
  update(dt) {
    for (let i = this.n - 1; i >= 0; i--) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) { this.kill(i); continue; }
    }
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3, t = this.life[i] / this.maxLife[i];
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.bounce[i] && this.pos[i3 + 1] < 0.01 && this.vel[i3 + 1] < 0) { this.pos[i3 + 1] = 0.01; this.vel[i3 + 1] *= -0.35; this.vel[i3] *= 0.6; this.vel[i3 + 2] *= 0.6; }
      this.size[i] = lerp(this.s0[i], this.s1[i], t);
      this.col[i3] = lerp(this.c0[i3], this.c1[i3], t); this.col[i3 + 1] = lerp(this.c0[i3 + 1], this.c1[i3 + 1], t); this.col[i3 + 2] = lerp(this.c0[i3 + 2], this.c1[i3 + 2], t);
      const fin = Math.min(1, t * 12), fout = 1 - t;
      this.alpha[i] = this.a0[i] * fin * fout * (2 - fout);
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}

const FX = {
  init(scene) {
    this.scene = scene;
    this.add = new Particles(2500, TEX.soft, true);
    this.smokeP = new Particles(1200, TEX.smoke, false);
    scene.add(this.add.points); scene.add(this.smokeP.points);
    // decals
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    this.holes = new THREE.InstancedMesh(decalGeo, new THREE.MeshStandardMaterial({ map: TEX.bulletHole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.95 }), 300);
    this.scorch = new THREE.InstancedMesh(decalGeo, new THREE.MeshStandardMaterial({ map: TEX.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 1 }), 40);
    for (const m of [this.holes, this.scorch]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const z = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, z);
      m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1;
      scene.add(m);
    }
    this.holeI = 0; this.scorchI = 0;
    // tracers
    const tg = new THREE.CylinderGeometry(0.006, 0.006, 1, 5, 1, true); tg.rotateX(Math.PI / 2); tg.translate(0, 0, 0.5);
    this.tracers = [];
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 7, 3.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ m, t: 0 });
    }
    this.tracerI = 0;
    // flash lights (constant count avoids shader recompiles)
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 14, 2); l.castShadow = false; scene.add(l);
      this.lights.push({ l, t: 0, dur: 1, i0: 0 });
    }
    this.lightI = 0;
    // rings
    this.rings = [];
    const rg = new THREE.RingGeometry(0.85, 1, 48);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m); this.rings.push({ m, t: 0, dur: 0.4, r: 1 });
    }
    this.ringI = 0;
    this.shake = 0;
    this.flash = 0; this.flashColor = new THREE.Color(1, 0.85, 0.6);
  },

  clear() {
    this.add.clear(); this.smokeP.clear();
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of [this.holes, this.scorch]) { for (let i = 0; i < m.count; i++) m.setMatrixAt(i, z); m.instanceMatrix.needsUpdate = true; }
    for (const t of this.tracers) t.m.visible = false;
    for (const L of this.lights) L.l.intensity = 0;
  },

  update(dt) {
    this.add.update(dt); this.smokeP.update(dt);
    for (const t of this.tracers) if (t.m.visible) { t.t -= dt; t.m.material.opacity = Math.max(0, t.t / 0.07); if (t.t <= 0) t.m.visible = false; }
    for (const L of this.lights) if (L.l.intensity > 0) { L.t += dt; const k = 1 - L.t / L.dur; L.l.intensity = k > 0 ? L.i0 * k * k : 0; }
    for (const r of this.rings) if (r.m.visible) {
      r.t += dt; const k = r.t / r.dur;
      if (k >= 1) { r.m.visible = false; continue; }
      const s = r.r * (0.15 + Math.pow(k, 0.5) * 0.85); r.m.scale.set(s, s, s); r.m.material.opacity = (1 - k);
    }
    this.flash = Math.max(0, this.flash - dt * 3);
  },

  scaleUpdate(camera, height) { const s = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); this.add.mat.uniforms.uScale.value = s; this.smokeP.mat.uniforms.uScale.value = s; },

  _v: new V3(), _d: new V3(),
  randDir(normal, spread, out) {
    out.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(spread);
    if (normal) out.add(normal).normalize();
    return out;
  },

  sparks(p, normal, count, speed, color) {
    const c = color || [7, 4.2, 1.6];
    for (let i = 0; i < count; i++) {
      this.randDir(normal, 0.9, this._d).multiplyScalar(rand(0.3, 1) * (speed || 6));
      this.add.emit(p, this._d, rand(0.15, 0.5), rand(0.025, 0.05), 0.005, c, [3, 0.6, 0.1], 1, 1.5, 9.8, true);
    }
  },
  dust(p, normal, count, color, size) {
    const c = color || [0.55, 0.53, 0.5];
    for (let i = 0; i < count; i++) {
      this.randDir(normal, 0.7, this._d).multiplyScalar(rand(0.3, 1.8));
      this.smokeP.emit(p, this._d, rand(0.5, 1.2), (size || 0.15) * rand(0.6, 1.2), (size || 0.15) * rand(2.2, 3.5), c, c, rand(0.35, 0.6), 3, -0.15, false);
    }
  },
  puff(p, dir) { // soft fabric puff for impacts on subjects (non-graphic)
    for (let i = 0; i < 6; i++) {
      this.randDir(dir, 0.8, this._d).multiplyScalar(rand(0.3, 1.2));
      this.smokeP.emit(p, this._d, rand(0.3, 0.6), 0.05, rand(0.18, 0.28), [0.85, 0.85, 0.85], [0.7, 0.7, 0.7], 0.35, 4, 0, false);
    }
    this.add.emit(p, new V3(), 0.08, 0.25, 0.35, [3, 3, 3], [1, 1, 1], 0.8, 0, 0, false);
  },
  muzzle(p, dir, big) {
    this.add.emit(p, dir.clone().multiplyScalar(1.5), 0.05, big ? 0.45 : 0.3, big ? 0.7 : 0.45, [12, 7, 3], [6, 2, 0.5], 1, 0, 0, false);
    for (let i = 0; i < (big ? 8 : 4); i++) {
      const v = dir.clone().multiplyScalar(rand(2, 8)).add(this.randDir(null, 1.2, this._d));
      this.add.emit(p, v, rand(0.04, 0.09), 0.06, 0.02, [10, 6, 2], [4, 1, 0.2], 1, 2, 0, false);
    }
    for (let i = 0; i < 3; i++) this.smokeP.emit(p, dir.clone().multiplyScalar(rand(0.5, 1.5)), rand(0.4, 0.8), 0.06, 0.3, [0.6, 0.6, 0.6], [0.5, 0.5, 0.5], 0.18, 3, -0.3, false);
    this.pointLight(p, 0xffb060, big ? 18 : 10, 0.06, 8);
  },
  glow(p, color, size, life) { this.add.emit(p, new V3(), life || 0.1, size, size * 1.5, color, color, 1, 0, 0, false); },

  tracer(from, to) {
    const t = this.tracers[this.tracerI++ % this.tracers.length];
    const len = from.distanceTo(to);
    t.m.position.copy(from); t.m.lookAt(to); t.m.scale.set(1, 1, len);
    t.m.visible = true; t.t = 0.07; t.m.material.opacity = 1;
  },

  decal(point, normal, size, type) {
    const m = type === 'scorch' ? this.scorch : this.holes;
    const i = type === 'scorch' ? (this.scorchI++ % m.count) : (this.holeI++ % m.count);
    const q = new Q4().setFromUnitVectors(new V3(0, 0, 1), normal);
    q.multiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), rand(0, Math.PI * 2)));
    const p = point.clone().addScaledVector(normal, type === 'scorch' ? 0.01 : 0.004);
    const mat = new THREE.Matrix4().compose(p, q, new V3(size, size, size));
    m.setMatrixAt(i, mat); m.instanceMatrix.needsUpdate = true;
  },

  pointLight(p, color, intensity, dur, dist) {
    const L = this.lights[this.lightI++ % this.lights.length];
    L.l.position.copy(p); L.l.color.set(color); L.l.distance = dist || 14;
    L.i0 = intensity; L.l.intensity = intensity; L.t = 0; L.dur = dur;
  },

  ring(p, normal, radius, dur, color) {
    const r = this.rings[this.ringI++ % this.rings.length];
    r.m.position.copy(p);
    r.m.quaternion.setFromUnitVectors(new V3(0, 0, 1), normal || new V3(0, 1, 0));
    r.m.material.color.setRGB(...(color || [2, 2, 2]));
    r.r = radius; r.dur = dur || 0.4; r.t = 0; r.m.visible = true; r.m.scale.setScalar(0.01);
  },

  addShake(a) { this.shake = Math.min(1.5, this.shake + a); },

  // Big visual explosion
  explosionVisual(p, power) {
    const pw = power || 1;
    for (let i = 0; i < 40 * pw; i++) {
      const d = this.randDir(new V3(0, 0.4, 0), 1, this._d).multiplyScalar(rand(2, 9) * pw);
      this.add.emit(p, d, rand(0.25, 0.7), rand(0.4, 0.9) * pw, rand(1.2, 2.2) * pw, [14, 7, 2.2], [1.5, 0.3, 0.05], 1, 4, -1, false);
    }
    for (let i = 0; i < 30 * pw; i++) {
      const d = this.randDir(new V3(0, 0.6, 0), 1, this._d).multiplyScalar(rand(1, 4) * pw);
      this.smokeP.emit(p.clone().add(new V3(rand(-0.5, 0.5), rand(0, 0.6), rand(-0.5, 0.5))), d, rand(2, 4.5), rand(0.6, 1.2) * pw, rand(3, 5) * pw,
        [0.22, 0.2, 0.19], [0.42, 0.41, 0.4], rand(0.5, 0.8), 1.4, -0.5, false);
    }
    this.sparks(p, new V3(0, 1, 0), Math.floor(50 * pw), 16 * pw);
    this.ring(p.clone().setY(Math.max(0.05, p.y - 0.2)), new V3(0, 1, 0), 7 * pw, 0.45, [3, 2.2, 1.4]);
    this.pointLight(p.clone().add(new V3(0, 0.5, 0)), 0xff9a40, 420 * pw, 0.9, 30);
  },
};

// ---------------------------------------------------------------------------
// Explosion: physics impulses, damage, chain reactions, effects, sound
// ---------------------------------------------------------------------------
function explode(pos, power, radius, opts) {
  power = power || 1; radius = radius || 7;
  FX.explosionVisual(pos, opts && opts.mega ? 3.5 : power);
  SFX.explosion(pos, Math.min(power, 3)); Crowd.scare(pos, 45); Talk.boom(pos);
  const floorHit = Phys.raycast(pos.clone().add(new V3(0, 0.2, 0)), pos.clone().add(new V3(0, -1.5, 0)), GROUP.STATIC);
  if (floorHit) FX.decal(floorHit.point, floorHit.normal, 2.6 * power, 'scorch');

  const R = radius * Math.sqrt(power);
  const affected = new Set();
  const humans = new Map();
  const tmp = new V3();
  for (const b of Phys.world.bodies.slice()) if (b.ud && b.ud.hurt) { const d = tmp.set(b.position.x - pos.x, b.position.y + 0.6 - pos.y, b.position.z - pos.z).length(); if (d < R) b.ud.hurt(Math.pow(1 - d / R, 1.3) * power * 900, null); } // a car in traffic becomes a loose one and is then thrown like the rest
  for (const b of Phys.world.bodies) {
    if (b.type !== CANNON.Body.DYNAMIC || b.mass <= 0) continue;
    tmp.set(b.position.x - pos.x, b.position.y - pos.y, b.position.z - pos.z);
    const d = tmp.length();
    if (d > R) continue;
    let occl = 1;
    if (d > 0.6) {
      const hit = Phys.raycast(pos, toT(b.position), GROUP.STATIC);
      if (hit && hit.distance < d - 0.3) occl = 0.2;
    }
    const fd = Math.pow(1 - d / R, 1.3) * power * occl; // full strength, for damage
    if (fd <= 0.01) continue;
    const f = Math.min(fd, 2.4); // a gigantic blast still throws things at speeds the physics can follow
    const dir = tmp.clone(); if (d < 1e-3) dir.set(0, 1, 0); dir.normalize(); dir.y += 0.45; dir.normalize();
    const ud = b.ud || {};
    if (ud.type === 'human') {
      if (!humans.has(ud.human)) humans.set(ud.human, { f: 0, dir: new V3() });
      const e = humans.get(ud.human); e.f = Math.max(e.f, fd); e.dir.add(dir.clone().multiplyScalar(f));
      const dv = 15 * f;
      b.velocity.x += dir.x * dv + rand(-1, 1) * f; b.velocity.y += dir.y * dv + rand(0, 2) * f; b.velocity.z += dir.z * dv + rand(-1, 1) * f;
      b.angularVelocity.x += rand(-6, 6) * f; b.angularVelocity.z += rand(-6, 6) * f;
    } else if (ud.type === 'player') {
      if (opts && opts.noPlayer) continue; const dv = 12 * Math.min(f, 1.6);
      b.velocity.x += dir.x * dv; b.velocity.y += dir.y * dv * 0.8; b.velocity.z += dir.z * dv;
    } else {
      const dv = 24 * f / (1 + b.mass / 60);
      b.wakeUp();
      b.velocity.x += dir.x * dv; b.velocity.y += dir.y * dv; b.velocity.z += dir.z * dv;
      b.angularVelocity.x += rand(-10, 10) * f / (1 + b.mass / 40); b.angularVelocity.y += rand(-10, 10) * f / (1 + b.mass / 40); b.angularVelocity.z += rand(-10, 10) * f / (1 + b.mass / 40);
      if (ud.prop && ud.prop.explosive && !ud.prop.armedToExplode && f > 0.15) ud.prop.detonate(rand(0.08, 0.25));
      if (ud.prop && ud.prop.onExplosion) ud.prop.onExplosion(fd);
    }
    affected.add(b);
  }
  for (const [h, e] of humans) h.onExplosion(e.f, e.dir.normalize());
  if (typeof Fight !== 'undefined' && Fight.mp()) Fight.blast(pos, R, power); // online: the other players are hurt and thrown too
  Gore.blast(pos, R, power); // loose remains are thrown around too
  // camera shake and ear muffle based on distance to player
  if (G.player) {
    const d = G.player.eyePos().distanceTo(pos);
    const k = clamp(1 - d / (R * 3.2), 0, 1);
    const own = opts && opts.noPlayer; FX.addShake(k * (own ? 0.35 : 1.2) * power);
    if (!own && d < R * 1.3) { SFX.muffleEar(clamp(1 - d / (R * 1.3), 0, 1)); FX.flash = Math.max(FX.flash, 0.5 * (1 - d / (R * 1.3))); }
  }
  // stickers/charges nearby also go off (chain)
  for (const s of G.stickers) if (s.kind === 'charge' && !s.detonating && s.worldPos(new V3()).distanceTo(pos) < R * 0.5) s.detonate(rand(0.1, 0.3));
}

// The impact bomb: an enormous blast (about 60 m) with a fireball, a mushroom cloud about 100 m high, a ground dust wave and shock rings
function megaExplode(pos) {
  const K = 2.6, p = pos.clone(), up = new V3(0, 1, 0), d = new V3(), o = new V3(), A = FX.add, S = FX.smokeP;
  const g = Phys.raycast(p.clone().add(new V3(0, 0.3, 0)), p.clone().add(new V3(0, -3, 0)), GROUP.STATIC), gy = g ? g.point.y : p.y - 0.15;
  explode(p, 12, 17, { mega: true });
  const at = (r, ly) => o.set(p.x + rand(-r, r), Math.max(gy + 0.3, p.y + rand(0, ly)), p.z + rand(-r, r));
  // fireball: huge, slow, rising
  for (let i = 0; i < 380; i++) { FX.randDir(new V3(0, 0.5, 0), 1, d).multiplyScalar(rand(3, 16) * K); A.emit(at(3, 3), d, rand(1, 2.6), rand(5, 8) * K, rand(14, 24) * K, [16, 8, 2.4], [1.2, 0.25, 0.04], 1, 2.2, -3 * K, false); }
  // glowing fire carried up into the cloud
  for (let i = 0; i < 140; i++) { d.set(rand(-2.5, 2.5) * K, rand(10, 17) * K, rand(-2.5, 2.5) * K); A.emit(at(2, 2), d, rand(2.2, 4), rand(7, 10) * K, rand(12, 18) * K, [10, 4.5, 1.2], [0.6, 0.12, 0.02], 0.9, 0.5, -0.5 * K, false); }
  // the stem and the cap of the mushroom cloud
  for (let i = 0; i < 220; i++) { d.set(rand(-1.4, 1.4) * K, rand(5, 15) * K, rand(-1.4, 1.4) * K); S.emit(at(2.5, 1), d, rand(11, 16), rand(6, 9) * K, rand(14, 22) * K, [0.2, 0.17, 0.15], [0.38, 0.36, 0.35], rand(0.6, 0.85), 0.36, -0.4 * K, false); }
  for (let i = 0; i < 300; i++) { const a = rand(0, Math.PI * 2), r = rand(2, 8) * K; d.set(Math.cos(a) * r, rand(14, 19) * K, Math.sin(a) * r); S.emit(at(2, 1), d, rand(12, 17), rand(10, 14) * K, rand(24, 36) * K, [0.24, 0.19, 0.16], [0.45, 0.43, 0.42], rand(0.6, 0.85), 0.42, -0.25 * K, false); }
  // dust and smoke rolling out along the ground
  for (let i = 0; i < 250; i++) { const a = rand(0, Math.PI * 2), r = rand(14, 30) * K; d.set(Math.cos(a) * r, rand(0.5, 2.5) * K, Math.sin(a) * r); S.emit(new V3(p.x, gy + 0.6, p.z), d, rand(4.5, 8), rand(5, 7) * K, rand(14, 22) * K, [0.42, 0.36, 0.3], [0.5, 0.47, 0.43], rand(0.5, 0.75), 1.1, -0.15 * K, false); }
  FX.sparks(p, up, 420, 34 * K);
  FX.ring(new V3(p.x, gy + 0.08, p.z), up, 48 * K, 1.3, [4, 3, 2]); FX.ring(new V3(p.x, gy + 0.12, p.z), up, 28 * K, 0.8, [6, 4, 2.4]);
  FX.pointLight(p.clone().add(new V3(0, 8, 0)), 0xffa050, 30000, 3, 220);
  FX.flash = Math.max(FX.flash, G.player ? clamp(1.3 - G.player.eyePos().distanceTo(p) / 200, 0.35, 1) : 1);
  FX.addShake(1.5); setTimeout(() => SFX.explosion(p, 2), 380); setTimeout(() => SFX.explosion(p, 1.2), 1100); // the rolling echo
}

// The nuclear bomb: a blinding white flash, a blast reaching about 150 m that throws everything, people set alight,
// a fireball the size of a building and a mushroom cloud a few hundred metres high
function nukeExplode(pos) {
  const K = 7, p = pos.clone(), up = new V3(0, 1, 0), d = new V3(), o = new V3(), A = FX.add, S = FX.smokeP;
  const g = Phys.raycast(p.clone().add(new V3(0, 0.5, 0)), p.clone().add(new V3(0, -5, 0)), GROUP.STATIC), gy = g ? g.point.y : p.y - 1.5;
  // the view has to reach the top of the cloud for a while
  const cam = G.camera, far0 = cam.far; if (far0 < 900) { cam.far = 900; cam.updateProjectionMatrix(); setTimeout(() => { if (cam.far === 900) { cam.far = far0; cam.updateProjectionMatrix(); } }, 60000); }
  explode(p, 30, 27, { mega: true });
  const R = 150; for (const h of G.humans) if (!h.removed && h.pelvis && h.pelvis.position.distanceTo(p) < R * 0.55) Fire.ignite(h, 1);
  const at = (r, ly) => o.set(p.x + rand(-r, r), Math.max(gy + 0.5, p.y + rand(0, ly)), p.z + rand(-r, r));
  // white-hot core, then the fireball rising like a second sun
  for (let i = 0; i < 160; i++) { FX.randDir(new V3(0, 0.3, 0), 1, d).multiplyScalar(rand(2, 9) * K); A.emit(at(6, 6), d, rand(0.6, 1.4), rand(6, 10) * K, rand(14, 22) * K, [30, 26, 20], [14, 6, 1.6], 1, 2.6, -2 * K, false); }
  for (let i = 0; i < 520; i++) { FX.randDir(new V3(0, 0.6, 0), 1, d).multiplyScalar(rand(2, 12) * K); A.emit(at(8, 8), d, rand(2, 5), rand(6, 9) * K, rand(14, 22) * K, [18, 8, 2.2], [1.4, 0.3, 0.05], 1, 1.6, -3.5 * K, false); }
  // fire carried up the stem into the cap
  for (let i = 0; i < 260; i++) { d.set(rand(-1.5, 1.5) * K, rand(4, 8) * K, rand(-1.5, 1.5) * K); A.emit(at(5, 4), d, rand(4, 8), rand(7, 10) * K, rand(12, 18) * K, [12, 5, 1.2], [0.5, 0.1, 0.02], 0.9, 0.42, -0.4 * K, false); }
  // the stem, the cap rolling outwards and a skirt of condensation round the stem
  for (let i = 0; i < 280; i++) { d.set(rand(-1, 1) * K, rand(2.5, 7) * K, rand(-1, 1) * K); S.emit(at(6, 3), d, rand(30, 40), rand(6, 9) * K, rand(14, 22) * K, [0.26, 0.2, 0.16], [0.42, 0.4, 0.38], rand(0.65, 0.9), 0.34, -0.35 * K, false); }
  for (let i = 0; i < 420; i++) { const a = rand(0, Math.PI * 2), r = rand(3, 9) * K; d.set(Math.cos(a) * r, rand(8, 10) * K, Math.sin(a) * r); S.emit(at(5, 3), d, rand(32, 42), rand(10, 14) * K, rand(26, 40) * K, [0.3, 0.22, 0.17], [0.55, 0.52, 0.5], rand(0.65, 0.9), 0.4, -0.22 * K, false); }
  for (let i = 0; i < 90; i++) { const a = rand(0, Math.PI * 2), r = rand(10, 16) * K; d.set(Math.cos(a) * r, rand(3, 4) * K, Math.sin(a) * r); S.emit(at(4, 2), d, rand(10, 16), rand(6, 9) * K, rand(14, 22) * K, [0.85, 0.86, 0.88], [0.7, 0.72, 0.75], rand(0.35, 0.55), 0.9, -0.1 * K, false); }
  // the ground wave of dust racing outwards
  for (let i = 0; i < 300; i++) { const a = rand(0, Math.PI * 2), r = rand(16, 34) * K; d.set(Math.cos(a) * r, rand(0.3, 2) * K, Math.sin(a) * r); S.emit(new V3(p.x, gy + 1, p.z), d, rand(8, 14), rand(5, 7) * K, rand(14, 24) * K, [0.46, 0.39, 0.32], [0.55, 0.51, 0.46], rand(0.55, 0.8), 0.9, -0.1 * K, false); }
  FX.sparks(p, up, 700, 34 * K);
  FX.ring(new V3(p.x, gy + 0.1, p.z), up, 48 * K, 2.4, [1.6, 1.4, 1.2]); FX.ring(new V3(p.x, gy + 0.15, p.z), up, 30 * K, 1.4, [2.4, 1.8, 1.1]);
  FX.pointLight(p.clone().add(new V3(0, 30, 0)), 0xfff0d8, 400000, 6, 700);
  FX.flashColor.setRGB(1, 0.97, 0.9); FX.flash = 1; setTimeout(() => FX.flashColor.setRGB(1, 0.85, 0.6), 3000);
  FX.addShake(1.5); setTimeout(() => FX.addShake(1.2), 1500); setTimeout(() => FX.addShake(0.8), 3200);
  setTimeout(() => SFX.explosion(p, 3), 250); setTimeout(() => SFX.explosion(p, 2.4), 900); setTimeout(() => SFX.explosion(p, 1.6), 2200); setTimeout(() => SFX.explosion(p, 1), 4000); // a long roll of thunder
}
