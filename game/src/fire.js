'use strict';
// ---------------------------------------------------------------------------
// Fire: burning ground (molotov), burning people and things, the molotov and
// the flamethrower. People on fire panic and run, or drop and roll; skin and
// clothes char, and a long burn is deadly. Wood, cardboard and cloth catch
// fire and pass it on; explosives cook off.
// ---------------------------------------------------------------------------
const FIRE_FUEL = { wood: 26, cardboard: 16, mat: 18, rubber: 14, plastic: 12, fabric: 18, body: 0 };
LINES.burn = ["I'm on fire!|hold", 'It burns! It burns!|hold', 'Put it out! Put it out!|hold', 'Help! Help!', 'Somebody help me!', 'Aaaaaah!', 'Ow! Ow! Ow! Ow!'];

const Fire = {
  spots: [], props: new Set(), light: 0, roarK: 0, hissK: 0, emitAcc: 0,
  _v: new V3(), _w: new V3(),

  // ------------------------------------------------------------ setting things alight
  ignite(o, k) {
    if (!o || o.removed || (o instanceof Prop && !o.alive)) return;
    if (o instanceof Human) { const f = o.fire || (o.fire = { k: 0, t: 0 }); f.k = Math.min(1, Math.max(f.k, k)); f.t = Math.max(f.t, 9 + 14 * k); if (!o.isDummy && G.time - (o.fireSaid || -9) > 3) { o.fireSaid = G.time; o.saidT = -99; Talk.say(o, 'burn', { p: 5 }); } return; }
    if (o instanceof Prop) { const fuel = o.def.fuel !== undefined ? o.def.fuel : FIRE_FUEL[o.def.sound]; const f = o.fire || (o.fire = { k: 0, t: 0 }); f.k = Math.min(1, Math.max(f.k, k)); f.t = Math.max(f.t, fuel ? fuel * (0.6 + 0.4 * k) : 2.5); this.props.add(o); if (o.explosive && !o.armedToExplode) o.detonate(rand(0.6, 2.2)); }
  },
  // a patch of burning fuel on the floor
  spot(p, r, life) { if (this.spots.length > 60) this.spots.shift(); this.spots.push({ p: p.clone(), r, life, t: 0, e: 0 }); },
  // a bottle breaks: a pool of flame where it lands, splashing on the way
  splash(p, v) {
    const down = Phys.raycast(p.clone().add(new V3(0, 0.3, 0)), p.clone().add(new V3(0, -4, 0)), GROUP.STATIC | GROUP.PROP), floor = down ? down.point : p.clone();
    const h = new V3(v.x, 0, v.z); const sp = h.length(); if (sp > 0.01) h.divideScalar(sp);
    this.spot(floor, 1.35, rand(12, 16)); for (let i = 0; i < 5; i++) { const q = floor.clone().addScaledVector(h, rand(0.4, 1.8)).add(new V3(rand(-0.7, 0.7), 0, rand(-0.7, 0.7))), f = Phys.raycast(q.clone().add(new V3(0, 0.6, 0)), q.clone().add(new V3(0, -2, 0)), GROUP.STATIC | GROUP.PROP); if (f) this.spot(f.point, rand(0.45, 0.8), rand(6, 11)); }
    if (down) FX.decal(down.point, down.normal, 3.2, 'scorch');
    const near = clamp(floor.distanceTo(G.camera.position) / 4, 0.35, 1); // close to the eyes: smaller, so the screen does not fill up
    for (let i = 0; i < 40; i++) { const d = FX.randDir(new V3(0, 0.8, 0), 1, new V3()).multiplyScalar(rand(1.5, 5)).addScaledVector(h, sp * 0.15); FX.add.emit(floor.clone().add(new V3(0, 0.15, 0)), d, rand(0.25, 0.6), rand(0.2, 0.4) * near, rand(0.5, 1.0) * near, [14, 6, 1.6], [2, 0.4, 0.05], 1, 3, -2, false); }
    FX.sparks(p, new V3(0, 1, 0), 14, 5, [6, 6, 6]); FX.pointLight(floor.clone().add(new V3(0, 0.6, 0)), 0xff8030, 140 * near, 0.8, 18); SFX.impact(p, 0.9, 'glass'); SFX.whoosh(p, 0.9, 0.7); Crowd.scare(floor, 14); FX.addShake(0.15);
  },
  extinguish(h) { h.fire = null; h.fireRoll = 0; if (h.modeWas) { h.mode = h.modeWas; h.modeWas = null; h.fleeT = 0; } },

  // ------------------------------------------------------------ the flamethrower's jet (pictures only; the tool does the burning)
  stream(o, d, dt, n) {
    this.emitAcc += dt * 260; let c = Math.min(30, Math.floor(this.emitAcc)); this.emitAcc -= c; if (n) c = n;
    for (let i = 0; i < c; i++) { const s = rand(9, 14), v = this._v.copy(d).multiplyScalar(s).add(FX.randDir(null, rand(0.4, 1.4), this._w)); FX.add.emit(o, v, rand(0.35, 0.6), rand(0.05, 0.1), rand(0.55, 1.05), [12, 5.5, 1.4], [2.2, 0.35, 0.04], 1, 2.6, -2.5, false); }
    if (Math.random() < dt * 14) FX.smokeP.emit(o.clone().addScaledVector(d, rand(3, 6)), d.clone().multiplyScalar(rand(1, 3)).add(new V3(0, 1, 0)), rand(1, 2), 0.3, 1.4, [0.12, 0.1, 0.09], [0.3, 0.29, 0.28], 0.45, 1, -0.6, false);
    this.roarK = Math.max(this.roarK, clamp(1.4 - o.distanceTo(G.camera.position) / 30, 0, 1));
    if (G.realTime - this.light > 0.07) { this.light = G.realTime; FX.pointLight(o.clone().addScaledVector(d, 2.5), 0xff7a28, rand(40, 60), 0.12, 12); }
  },
  flames(p, n, size, k) { for (let i = 0; i < n; i++) FX.add.emit(this._v.set(p.x + rand(-size, size) * 0.6, p.y + rand(-size, size) * 0.4, p.z + rand(-size, size) * 0.6), this._w.set(rand(-0.25, 0.25), rand(0.9, 2.1), rand(-0.25, 0.25)), rand(0.25, 0.55), size * 0.6, size * 1.6, [9 * k + 3, 4 * k + 1, 1.1], [2.2, 0.42, 0.06], 1, 1.5, -1.6, false); },

  // ------------------------------------------------------------ every frame
  update(dt) {
    if (dt <= 0) return; const host = !Net.guest, cam = G.camera.position; let near = 0;
    // burning ground
    for (let i = this.spots.length - 1; i >= 0; i--) {
      const s = this.spots[i]; s.t += dt; const left = s.life - s.t; if (left <= 0) { this.spots.splice(i, 1); continue; }
      const k = Math.min(1, left / 3, s.t * 4), r = s.r * (0.6 + 0.4 * k); s.e += dt * r * r * 70 * k; let c = Math.min(14, Math.floor(s.e)); s.e -= c;
      for (let j = 0; j < c; j++) { const a = rand(0, 6.283), q = Math.sqrt(Math.random()) * r; FX.add.emit(this._v.set(s.p.x + Math.cos(a) * q, s.p.y + 0.04, s.p.z + Math.sin(a) * q), this._w.set(rand(-0.2, 0.2), rand(1.2, 2.6), rand(-0.2, 0.2)), rand(0.3, 0.7), rand(0.1, 0.2), rand(0.35, 0.6), [11, 4.8, 1.2], [2.2, 0.4, 0.05], 1, 1.4, -1.8, false); }
      if (Math.random() < dt * 3 * r) FX.smokeP.emit(s.p.clone().add(new V3(rand(-r, r) * 0.5, 0.8, rand(-r, r) * 0.5)), new V3(rand(-0.2, 0.2), rand(1, 1.8), rand(-0.2, 0.2)), rand(2, 3.5), 0.3, rand(1.4, 2.4), [0.1, 0.09, 0.08], [0.28, 0.27, 0.26], 0.4, 0.6, -0.5, false);
      near = Math.max(near, k * clamp(1.3 - s.p.distanceTo(cam) / 22, 0, 1));
      if (host) { // what stands in it catches fire
        for (const h of G.humans) { if (h.fire && h.fire.k > 0.7) continue; for (const n of ['footL', 'footR', 'pelvis', 'chest', 'head']) { const b = h.parts[n].body.position, dx = b.x - s.p.x, dz = b.z - s.p.z; if (dx * dx + dz * dz < r * r && b.y - s.p.y < 0.9 && b.y > s.p.y - 0.3) { if (Math.random() < dt * 5) this.ignite(h, 0.75 * k); break; } } }
        for (const o of G.props) { if (o.fire && o.fire.t > 1) continue; const b = o.body.position, dx = b.x - s.p.x, dz = b.z - s.p.z; if (dx * dx + dz * dz < r * r && Math.abs(b.y - s.p.y) < 0.8 && Math.random() < dt * 2) this.ignite(o, 0.6); }
      }
    }
    if (near > 0 && G.realTime - this.light > 0.11) { this.light = G.realTime; let best = null, bd = 1e9; for (const s of this.spots) { const d = s.p.distanceToSquared(cam); if (d < bd) { bd = d; best = s; } } if (best) FX.pointLight(best.p.clone().add(new V3(0, 0.7, 0)), 0xff7a2a, rand(18, 34) * best.r, 0.16, 9); }
    // burning people
    for (const h of G.humans) {
      const f = h.fire; if (h.blood && h.blood.U.uBurn) h.blood.U.uBurn.value = h.char || 0; if (!f || h.removed) continue;
      const bodies = h.partList; this.emitAcc2 = (h.flAcc || 0) + dt * 42 * f.k; let c = Math.floor(this.emitAcc2); h.flAcc = this.emitAcc2 - c;
      for (let j = 0; j < Math.min(c, 10); j++) { const b = bodies[Math.floor(Math.random() * bodies.length)].body.position; this.flames(b, 1, 0.16, f.k); }
      if (Math.random() < dt * 4 * f.k) FX.smokeP.emit(toT(h.parts.chest.body.position).add(new V3(0, 0.3, 0)), new V3(rand(-0.2, 0.2), rand(1, 2), rand(-0.2, 0.2)), rand(1.5, 3), 0.2, rand(1, 1.8), [0.09, 0.08, 0.07], [0.26, 0.25, 0.24], 0.4, 0.6, -0.5, false);
      near = Math.max(near, f.k * clamp(1.3 - h.parts.chest.body.position.distanceTo(cam) / 22, 0, 1));
      if (G.realTime - (h.flLight || 0) > 0.13 && h.parts.chest.body.position.distanceTo(cam) < 25) { h.flLight = G.realTime; FX.pointLight(toT(h.parts.chest.body.position), 0xff7a2a, 14 * f.k, 0.17, 6); }
      if (host) this.burnHuman(h, f, dt);
    }
    // burning things
    for (const o of this.props) {
      const f = o.fire; if (!f || !o.alive) { this.props.delete(o); continue; } const b = o.body.position, sz = Math.max(0.12, Math.min(0.5, (o.def.hh || 0.2)));
      if (Math.random() < dt * 30 * f.k) this.flames(b, 2, sz, f.k); if (Math.random() < dt * 3) FX.smokeP.emit(toT(b).add(new V3(0, sz, 0)), new V3(0, rand(1, 1.8), 0), rand(1.5, 3), 0.2, 1.2, [0.1, 0.09, 0.08], [0.3, 0.29, 0.28], 0.4, 0.6, -0.5, false);
      near = Math.max(near, f.k * clamp(1.2 - toT(b).distanceTo(cam) / 18, 0, 1) * 0.7);
      f.t -= dt; if (f.t <= 0) { o.fire = null; this.props.delete(o); continue; }
      if (host) { if (o.hurt && Math.random() < dt) o.hurt(4 * f.k, new V3(0, 1, 0)); if (Math.random() < dt * 0.8) { for (const q of G.props) if (q !== o && !(q.fire && q.fire.t > 1) && q.body.position.distanceTo(b) < 0.9 + sz) this.ignite(q, 0.5); for (const h of G.humans) if (h.parts.chest.body.position.distanceTo(b) < 0.7 + sz) this.ignite(h, 0.5); } }
    }
    this.hissK = damp(this.hissK, near, 4, dt); this.sound(dt);
  },
  burnHuman(h, f, dt) {
    f.t -= dt * (h.fireRoll > 0 ? 3 : 1); f.k = Math.max(0, f.k - dt * (h.fireRoll > 0 ? 0.16 : 0.02)); if (f.t <= 0 || f.k <= 0.02) { this.extinguish(h); return; }
    if (h.isDummy) { h.char = Math.min(1, (h.char || 0) + dt * 0.03 * f.k); return; }
    h.char = Math.min(1, (h.char || 0) + dt * 0.075 * f.k);
    h.dmgT = (h.dmgT || 0) - dt; if (h.dmgT <= 0) { h.dmgT = 0.3; const n = pick(PART_NAMES); h.damage(n, 5 * f.k + 1.5, 'burn'); h.pain = Math.min(100, h.pain + 6 * f.k); }
    // spread to whoever is close
    if (Math.random() < dt * 0.9 * f.k) for (const o of G.humans) if (o !== h && !(o.fire && o.fire.k > 0.5) && o.parts.chest.body.position.distanceTo(h.parts.chest.body.position) < 0.75) this.ignite(o, 0.5 * f.k);
    if (h.char > 0.88 && !h.slain) { h.slain = 'Deceased - burned to death'; if (h.state !== 'unconscious') h.knockOut(); return; }
    if (h.char > 0.55 && h.conscious) { h.consciousness = Math.min(h.consciousness, -1); h.knockOut(); return; }
    if (!h.conscious) return;
    if (G.time - (h.fireCry || 0) > rand(0.9, 1.8)) { h.fireCry = G.time; if (Math.random() < 0.3) { h.saidT = -99; Talk.say(h, 'burn', { p: 5 }); } else Voice.cry(h, 1); }
    // drop and roll, or run screaming
    if (h.fireRoll > 0) { h.fireRoll -= dt; for (const n of ['chest', 'pelvis']) { const b = h.parts[n].body, ax = Math.cos(h.heading), az = -Math.sin(h.heading); b.angularVelocity.x += ax * 30 * dt * (h.rollDir || 1); b.angularVelocity.z += az * 30 * dt * (h.rollDir || 1); } if (h.fireRoll <= 0 && Math.random() < 0.5) h.rollDir = -(h.rollDir || 1); }
    else if (h.state === 'active') { if (!h.rollTried && Math.random() < dt * 0.35) { h.rollTried = true; if (Math.random() < 0.45) { h.fall(); h.fireRoll = rand(3, 5); h.rollDir = Math.random() < 0.5 ? 1 : -1; return; } } h.fear = 1; if (!(h.fleeT > 1)) { const p = h.pelvis.position; h.fleeX = p.x + rand(-1, 1); h.fleeZ = p.z + rand(-1, 1); h.flN = 0; h.fleeT = 2.5; if (h.mode !== 'stroll') { h.modeWas = h.mode; h.mode = 'stroll'; } } }
    else if ((h.state === 'fallen' || h.state === 'crawl') && !h.fireRoll && Math.random() < dt * 0.5) { h.fireRoll = rand(2, 4); h.rollDir = Math.random() < 0.5 ? 1 : -1; }
  },

  // ------------------------------------------------------------ sound: crackling fire and the flamethrower's roar
  sound(dt) {
    if (!SFX.ctx || SFX.ctx.state !== 'running') return; const x = SFX.ctx;
    if (!this.snd) { const mk = (type, f, q) => { const s = SFX.noiseSrc(1), fl = x.createBiquadFilter(), g = x.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(SFX.master); s.start(); return g; }; this.snd = { hiss: mk('bandpass', 900, 0.5), roar: mk('lowpass', 520, 0.9) }; }
    const t = x.currentTime, run = G.state === 'playing'; this.roarK = damp(this.roarK, 0, 6, dt);
    this.snd.hiss.gain.setTargetAtTime(run ? this.hissK * (0.18 + 0.22 * Math.random()) : 0, t, 0.03); this.snd.roar.gain.setTargetAtTime(run ? this.roarK * 0.9 : 0, t, 0.05);
  },
  clear() { this.spots.length = 0; this.props.clear(); for (const h of G.humans) { h.fire = null; } },
};

// ---------------------------------------------------------------- the bottle
PROP_DEFS.molotov = { name: 'Molotov Cocktail', cat: 'Explosives', desc: 'Bursts into flames when it breaks', mass: 0.8, hh: 0.13, sound: 'glass', molotov: true, damping: 0.05, fuel: 0,
  make() {
    const g = new THREE.Group(), gl = GM.g('molGlass', () => new THREE.MeshStandardMaterial({ color: 0x5f7f33, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.72 })), liq = GM.g('molFuel', () => new THREE.MeshStandardMaterial({ color: 0xb07a20, roughness: 0.2 }));
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.16, 16), gl), fuel = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.1, 14), liq); fuel.position.y = -0.025;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.036, 0.05, 14), gl); sh.position.y = 0.105; const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 12), gl); neck.position.y = 0.155;
    const rag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.025), GM.g('molRag', () => new THREE.MeshStandardMaterial({ color: 0xd8cfb8, roughness: 0.95 }))); rag.position.set(0.006, 0.19, 0); rag.rotation.z = 0.3;
    g.add(body, fuel, sh, neck, rag); g.userData.rag = rag;
    return { shapes: [{ shape: new CANNON.Cylinder(0.038, 0.038, 0.24, 10), offset: new CV3(0, 0.03, 0) }], mesh: g };
  } };
Fire.init = function () { // a lit bottle that hits something hard enough breaks
  const oc = Prop.prototype.onCollide; Prop.prototype.onCollide = function (e) { if (this.def.molotov && !this.broke && Math.abs(e.contact.getImpactVelocityAlongNormal()) > 3.2) { this.broke = true; this.breakAt = G.time; return; } return oc.call(this, e); };
  const up = Prop.prototype.update; Prop.prototype.update = function (dt) { if (this.def.molotov && this.alive) { const r = this.mesh.userData.rag; if (r && this.lit !== false) { r.updateWorldMatrix(true, false); Fire.flames(new V3().setFromMatrixPosition(r.matrixWorld), Math.random() < 0.5 ? 1 : 0, 0.05, 0.6); } if (this.broke) { const p = toT(this.body.position), v = toT(this.body.velocity); this.remove(); if (this.lit !== false) Fire.splash(p, v); else SFX.impact(p, 0.7, 'glass'); return; } } return up.call(this, dt); };
  const heal = Human.prototype.heal; Human.prototype.heal = function () { Fire.extinguish(this); this.char = 0; this.rollTried = false; if (this.slain === 'Deceased - burned to death') this.slain = null; return heal.apply(this, arguments); };
  const cw = Game.clearWorld; Game.clearWorld = function () { Fire.clear(); return cw.apply(this, arguments); };
  const ca = Game.clearAll; Game.clearAll = function () { const r = ca.apply(this, arguments); if (!Net.guest) Fire.clear(); return r; };
};

// ---------------------------------------------------------------- the two weapons
ICONS.molotov = '<path d="M9 21h6V11l-1-2V5h-4v4l-1 2zM10 5V3h4v2M12 3c1-2 3-1 2-3"/>';
ICONS.flamethrower = '<path d="M2 12h11v3H2zM13 13h3l2-1h4M5 15v4h3v-4M6 12V7h5v5M22 10c-1 1-1 3 0 4"/>';
function molotovTool() {
  return new Tool({
    id: 'molotov', name: 'Molotov', icon: ICONS.molotov, hint: '[LMB] throw  ·  [E] drop at your feet  ·  bursts into flames',
    buildVM() { const g = new THREE.Group(), b = PROP_DEFS.molotov.make().mesh; b.scale.setScalar(1.25); b.rotation.set(0.15, 0, -0.25); g.add(b); this.rag = b.userData.rag; g.position.set(0.2, -0.2, -0.36); return g; },
    update(dt) { this.cool -= dt; this.anim = Math.max(0, this.anim - dt); if (this.vm.visible && this.cool <= 0 && this.rag && Math.random() < dt * 40) { const p = vmToWorld(this.rag, 0, 0.04, 0); Fire.flames(p, 1, 0.025, 0.5); } },
    throwM(speed, up) {
      if (this.cool > 0) return; this.cool = 0.8; this.anim = 0.3; const { o, d } = camRay(0);
      const p = spawnProp('molotov', o.clone().addScaledVector(d, 0.55).add(new V3(0, -0.08, 0)), 0, { noUndo: true }), pv = G.player.body.velocity;
      p.body.velocity.set(d.x * speed + pv.x, d.y * speed + up + pv.y * 0.5, d.z * speed + pv.z); p.body.angularVelocity.set(rand(-6, 6), rand(-3, 3), rand(-6, 6)); SFX.whoosh(o, 0.3, 0.4);
    },
    primaryDown() { this.throwM(14, 2.5); }, secondary() { this.throwM(1.5, 0.5); },
  });
}
function flamerTool() {
  return new Tool({
    id: 'flamethrower', name: 'Flamethrower', icon: ICONS.flamethrower, hint: '[LMB] hold to spray fire  ·  reaches about 7 m', trigger: false, rayT: 0, spotT: 0,
    buildVM() {
      const g = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: 0x8a1a12, roughness: 0.45, metalness: 0.3 });
      g.add(vcyl(0.035, 0.035, 0.5, VMAT.dark, 0, 0, -0.1), vcyl(0.02, 0.02, 0.32, VMAT.steel, 0, 0.01, -0.5), vcyl(0.028, 0.02, 0.06, VMAT.steel, 0, 0.01, -0.68), vbox(0.03, 0.1, 0.04, VMAT.grip, 0, -0.08, 0.02, 0.25), vbox(0.03, 0.08, 0.035, VMAT.grip, 0, -0.06, -0.3, 0.2));
      const tank = vcyl(0.05, 0.05, 0.22, red, 0.075, -0.03, -0.12); g.add(tank); const glow = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, 1) })); glow.position.set(0, -0.015, -0.715); g.add(glow);
      this.tip = glow; g.position.set(0.2, -0.2, -0.22); return g;
    },
    primaryDown() { this.trigger = true; SFX.click(400); }, primaryUp() { this.trigger = false; }, cancel() { this.trigger = false; },
    update(dt) {
      this.cool -= dt; if (!this.trigger || dt <= 0) return;
      const cam = G.camera, d = cam.getWorldDirection(new V3()), tip = this.tip && this.vm.visible ? vmToWorld(this.tip, 0, 0, 0) : cam.getWorldPosition(new V3()).addScaledVector(d, 0.6).add(new V3(0, -0.15, 0));
      Fire.stream(tip, d, dt); FX.addShake(dt * 0.15);
      this.rayT -= dt; if (this.rayT > 0) return; this.rayT = 0.06; const o = G.player.eyePos();
      for (let i = 0; i < 3; i++) { // the fuel lands where these rays end
        const dd = d.clone().add(FX.randDir(null, 0.11, new V3())).normalize(), end = o.clone().addScaledVector(dd, 7.5), hit = Phys.raycast(o, end, MASK_SOLID); if (!hit) continue; const u = hit.body.ud || {};
        if (u.type === 'human') Fire.ignite(u.human, 0.85); else if (u.type === 'prop') Fire.ignite(u.prop, 0.85); else if (u.type === 'balloon') u.balloon.pop();
        else if (hit.body.type === CANNON.Body.STATIC && hit.normal.y > 0.5 && (this.spotT -= 1) <= 0) { this.spotT = 3; Fire.spot(hit.point, rand(0.35, 0.6), rand(3, 5.5)); }
      }
    },
  });
}

// ---------------------------------------------------------------- shuriken: a spinning steel star that sticks in
ICONS.shuriken = '<path d="M12 2l2 7 8 3-8 3-2 7-2-7-8-3 8-3z"/><circle cx="12" cy="12" r="1.5"/>';
let _starGeo = null;
function shurikenMesh() {
  if (!_starGeo) { const s = new THREE.Shape(), n = 4; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? 0.018 : 0.062; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.closePath(); const h = new THREE.Path(); h.absarc(0, 0, 0.008, 0, Math.PI * 2, true); s.holes.push(h); _starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 10 }); _starGeo.translate(0, 0, -0.0015); _starGeo.rotateX(-Math.PI / 2); }
  const m = new THREE.Mesh(_starGeo, GM.g('star', () => new THREE.MeshStandardMaterial({ color: 0x8f969c, metalness: 0.9, roughness: 0.28 }))); m.castShadow = true; return m;
}
function stickStar(hit, dir) {
  const b = hit.body, ud = b.ud || {}, dyn = b.type === CANNON.Body.DYNAMIC || b.type === CANNON.Body.KINEMATIC;
  if (b.type === CANNON.Body.DYNAMIC) { applyHit(hit, dir, 7, 24, 'blade'); if (b.removed || (ud.type === 'prop' && (!ud.prop.alive || ud.prop.breakT))) return; SFX.impact(hit.point, 0.35, 'metal'); }
  else { FX.sparks(hit.point, hit.normal, 5, 3); SFX.impact(hit.point, 0.55, 'metal'); }
  // half of it goes in, tilted the way it flew
  const q = new Q4().setFromUnitVectors(new V3(0, 1, 0), hit.normal.clone().lerp(dir.clone().negate(), 0.5).normalize()).multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2 + rand(-0.3, 0.3))).multiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), rand(0, 6.28)));
  const st = new Sticker('star', shurikenMesh(), dyn ? b : null, hit.point.clone().addScaledVector(dir, 0.012), q); pushUndo('Shuriken', () => st.remove());
  const l = G.stickers.filter(s => s.kind === 'star'); if (l.length > 40) l[0].remove();
}
function shurikenTool() {
  return new Tool({
    id: 'shuriken', name: 'Shuriken', icon: ICONS.shuriken, hint: '[LMB] throw a star  ·  [E] throw three at once  ·  they stick in',
    buildVM() { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = shurikenMesh(); s.scale.setScalar(1.6); s.position.set(0.012 * i, 0.006 * i, 0); s.rotation.set(1.15, 0.2, 0.4 + i * 0.5); g.add(s); } g.position.set(0.2, -0.17, -0.34); return g; },
    throwS(spread) {
      const { o, d } = camRay(spread), cam = G.camera, right = new V3(1, 0, 0).applyQuaternion(cam.quaternion), from = o.clone().addScaledVector(d, 0.4).addScaledVector(right, 0.12).add(new V3(0, -0.08, 0));
      const far = Phys.raycast(o, o.clone().addScaledVector(d, 60), MASK_SOLID), to = far && far.distance > 1 ? far.point : o.clone().addScaledVector(d, 30), v = to.clone().sub(from).normalize().multiplyScalar(34);
      const pr = new Projectile('star', shurikenMesh(), far && far.distance < 0.8 ? o : from, v, 4, (hit, dir) => stickStar(hit, dir)), up = pr.update; pr.spin = rand(0, 6); pr.orient = function () { const d2 = this.vel.clone().normalize(); this.mesh.position.copy(this.pos); this.mesh.quaternion.setFromUnitVectors(new V3(0, 0, -1), d2).multiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), 0.25)); this.mesh.rotateY(this.spin); }; pr.update = function (dt) { this.spin += dt * 38; up.call(this, dt); };
      if (SFX.ok()) { const n = SFX.out(from, 0.25, 0.2); SFX.burst({ dest: n, type: 'bandpass', freq: 2600, freqEnd: 1400, Q: 2, dur: 0.12, gain: 0.5 }); SFX.track(n, 0.2); }
    },
    primaryDown() { if (this.cool > 0) return; this.cool = 0.22; this.anim = 0.2; this.throwS(0.004); },
    secondary() { if (this.cool > 0) return; this.cool = 0.6; this.anim = 0.25; for (let i = 0; i < 3; i++) this.throwS(0.035); },
  });
}