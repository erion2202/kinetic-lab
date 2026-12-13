'use strict';
// ---------------------------------------------------------------------------
// Cars.
// - Traffic and parked cars are light: one solid box each, drawn together as
//   instances. They stop at red lights, for the car ahead and for wrecks, but
//   not for people.
// - The moment something happens to one (shot, blown up, hit by another car,
//   grabbed, or you get in) it becomes a real car: a loose rigid body.
// - A driven car stands on four springs. Every tyre pushes sideways and
//   forwards only as hard as its load and grip allow, so it slides, leans,
//   jumps off ramps and can roll over.
// ---------------------------------------------------------------------------
const WHEELS = [[-0.77, -1.36], [0.77, -1.36], [-0.77, 1.34], [0.77, 1.34]], WHEEL_R = 0.33;
const _cf = new V3(), _cs = new V3(), _cu = new V3(), _ca = new V3(), _cb = new V3(), _cq = new Q4(), _cq2 = new Q4(), _cm = new THREE.Matrix4(), _cr = new CV3(), _ci = new CV3();

// ---------------------------------------------------------------- traffic lights: the two directions take turns
const Signal = {
  t: 0, T: 28,
  // 'x': streets running along x. g green, a amber, r red
  state(axis) { const t = (this.t + (axis === 'x' ? 0 : 14)) % this.T; return t < 10.5 ? 'g' : t < 13 ? 'a' : 'r'; },
  // how long people can safely walk across a street running along this axis
  walk(axis) { const t = (this.t + (axis === 'x' ? 0 : 14)) % this.T; return t > 14 ? this.T - t : 0; },
};

// ---------------------------------------------------------------- traffic and parked cars
// lanes: { axis, c: cross position, dir, v, a0, a1, n, stops: [positions of the stop lines] }; parked: [x, z, yaw]
function makeTraffic(lanes, parked) {
  const cars = [], m = { on: false, cars, wrecks: [] };
  const add = o => {
    const b = MC.kin([{ shape: new CANNON.Box(new CV3(0.86, 0.36, 2.15)), off: new CV3(0, 0.6, 0) }, { shape: new CANNON.Box(new CV3(0.7, 0.26, 1.1)), off: new CV3(0, 1.18, 0.3) }], 0, -60, 0), c = Object.assign({ b, v: 0, s: 0, horn: 0, dmg: 0, out: false, vis: false, crash: 0, paint: cars.length % CAR_PAINT.length, x: 0, z: 0, yaw: 0 }, o);
    b.ud = { type: 'machine', surface: 'metal', car: c, hurt: n => { if (!c.vis) return; c.dmg += n; if (c.dmg > 170) m.loose(c, c.dmg); } };
    b.addEventListener('collide', e => hit(c, e)); cars.push(c); return c;
  };
  for (const L of lanes) { L.len = L.a1 - L.a0 + 24; for (let i = 0; i < L.n; i++) add({ L, i, paint: (cars.length * 5 + 2) % 9 === 0 ? 'taxi' : (cars.length * 3) % CAR_PAINT.length, yaw: L.axis === 'x' ? -L.dir * Math.PI / 2 : L.dir > 0 ? Math.PI : 0 }); }
  for (const [x, z, yaw] of parked) add({ parked: true, x0: x, z0: z, x, z, yaw });
  // drawn in one go: one set of instances per material, full detail close by and a simple shape further away
  const N = cars.length, RGB = cars.map(c => new THREE.Color(c.paint === 'taxi' ? 0xf2b51a : CAR_PAINT[c.paint])), paintM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, userData: { paint: true } });
  const fleet = (root, cast) => { const bake = kBake(root), mat = new THREE.InstancedBufferAttribute(new Float32Array(N * 16), 16), col = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), ims = []; mat.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage); bake.geo.groups.forEach((g, i) => { const geo = new THREE.BufferGeometry(), M = bake.mats[i]; for (const n of ['position', 'normal', 'uv']) geo.setAttribute(n, bake.geo.attributes[n]); geo.setIndex(new THREE.BufferAttribute(bake.geo.index.array.slice(g.start, g.start + g.count), 1)); const im = new THREE.InstancedMesh(geo, M, N); im.instanceMatrix = mat; if (M.userData.paint) im.instanceColor = col; im.castShadow = cast && i < 3; im.receiveShadow = true; im.frustumCulled = false; im.count = 0; im.visible = false; G.scene.add(im); ims.push(im); }); return { mat, col, ims, n: 0 }; };
  const nearF = fleet(carModel(0xffffff, false), true), farF = fleet(carFar(paintM, new THREE.MeshPhysicalMaterial({ color: 0x10161a, roughness: 0.05, clearcoat: 1 })), true); { const s = taxiSign(), im = new THREE.InstancedMesh(s.geometry, s.material, N); im.frustumCulled = false; im.count = 0; G.scene.add(im); m.sign = im; }
  const draw = () => {
    const e = G.camera.position, f = G.camera.getWorldDirection(_cf); nearF.n = farF.n = 0; let sg = 0; for (let i = 0; i < N; i++) {
      const c = cars[i]; if (!c.vis) continue; const x = c.b.position.x, z = c.b.position.z, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz); if (d > 14 && dx * f.x + dz * f.z < (d < 40 ? -22 : 0)) continue; // behind the camera
      const F = d < 34 ? nearF : farF; _cq.setFromAxisAngle(_ca.set(0, 1, 0), c.yaw); _cm.compose(_cb.set(x, c.b.position.y, z), _cq, _ca.set(1, 1, 1)); _cm.toArray(F.mat.array, F.n * 16); F.col.setXYZ(F.n, RGB[i].r, RGB[i].g, RGB[i].b); F.n++; if (c.paint === 'taxi') m.sign.setMatrixAt(sg++, _cm);
    }
    for (const F of [nearF, farF]) { for (const im of F.ims) { im.count = F.n; im.visible = F.n > 0; } F.mat.needsUpdate = true; F.col.needsUpdate = true; } m.sign.count = sg; m.sign.visible = sg > 0; m.sign.instanceMatrix.needsUpdate = true;
  };
  const pos = c => { const L = c.L, p = L.dir > 0 ? L.a0 - 4 + c.s : L.a1 + 4 - c.s; if (L.axis === 'x') { c.x = p; c.z = L.c; } else { c.x = L.c; c.z = p; } c.p = p; c.vis = !c.out && p > L.a0 - 4 && p < L.a1 + 4; };
  // hand one over to a real, freely moving car
  m.loose = (c, dmg) => {
    if (!c.vis) return null; const q = prop('car', c.x, 0.57, c.z, c.yaw), fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw); q.setPaint(c.paint); q.body.velocity.set(fx * c.v, dmg > 1 ? 0.3 : 0, fz * c.v); if (dmg > 1) { q.body.angularVelocity.set(0, rand(-1.3, 1.3), 0); q.hurt(dmg, null); }
    c.out = true; c.vis = false; c.dmg = 0; c.b.position.y = -60; c.b.velocity.set(0, 0, 0); c.b.aabbNeedsUpdate = true; q.t0 = G.time; m.wrecks.push(q); m.wrecks = m.wrecks.filter(w => w.alive); if (m.wrecks.length > 9) { const w = m.wrecks.find(w => !Cars.drives(w)); if (w) { m.wrecks.splice(m.wrecks.indexOf(w), 1); w.remove(); } } return q;
  };
  m.place = () => { for (const c of cars) { c.v = 0; c.dmg = 0; c.out = false; c.crash = 0; c.horn = 0; if (c.parked) { c.x = c.x0; c.z = c.z0; c.vis = true; } else { c.s = (c.i + 0.35 + 0.3 * hash2(c.i, cars.indexOf(c), 7)) * c.L.len / c.L.n; pos(c); } c.b.position.set(c.x, c.vis ? 0 : -60, c.z); c.b.quaternion.setFromAxisAngle(new CV3(0, 1, 0), c.yaw); c.b.velocity.set(0, 0, 0); c.b.aabbNeedsUpdate = true; } m.wrecks.length = 0; };
  m.physicsStep = h => {
    for (const c of cars) {
      if (c.parked) continue; const L = c.L, lim = m.on ? Math.min(L.v, c.max === undefined ? L.v : c.max) : 0; c.v = c.v < lim ? Math.min(lim, c.v + 4.5 * h) : Math.max(lim, c.v - 11 * h); c.s += c.v * h; if (c.s >= L.len) { c.s -= L.len; c.out = false; c.dmg = 0; }
      const was = c.vis; pos(c); const b = c.b; b.position.set(c.x, c.vis ? 0 : -60, c.z); if (c.vis) b.velocity.set(L.axis === 'x' ? c.v * L.dir : 0, 0, L.axis === 'z' ? c.v * L.dir : 0); else { b.velocity.set(0, 0, 0); if (was) b.aabbNeedsUpdate = true; }
    }
  };
  m.update = dt => {
    Signal.t += dt; const w0 = m.wrecks[0]; if (w0 && (!w0.alive || (m.on && G.time - w0.t0 > 45 && !Cars.drives(w0)))) { m.wrecks.shift(); if (w0.alive) { const p = w0.body.position, e = G.player.body.position; if (Math.hypot(p.x - e.x, p.z - e.z) > 25 || w0.burnt) w0.remove(); else { w0.t0 = G.time; m.wrecks.push(w0); } } }
    const heavy = G.props.filter(p => p.def.mass > 400), people = G.humans, pl = G.player.body.position;
    cars.forEach(c => {
      if (c.crash) { const n = c.crash; c.crash = 0; m.loose(c, n); }
      if (c.parked || c.out) return; const L = c.L, along = (x, z) => (L.axis === 'x' ? x - c.x : z - c.z) * L.dir, off = (x, z) => Math.abs((L.axis === 'x' ? z : x) - L.c);
      let gap = 60; for (const q of cars) if (q !== c && q.L === L && !q.out) { const d = (q.s - c.s + L.len) % L.len; if (d < gap + 4.6) gap = d - 4.6; }
      for (const p of heavy) { const d = along(p.body.position.x, p.body.position.z); if (d > 0 && d < 30 && off(p.body.position.x, p.body.position.z) < 1.9 && p.body.position.y < 3) gap = Math.min(gap, d - 4.8); }
      c.max = Math.sqrt(Math.max(0, 2 * 6 * (gap - 1.6))); const st = Signal.state(L.axis); if (st !== 'g') for (const s of L.stops) { const d = (s - c.p) * L.dir - 2.3; if (d > -0.6 && d < 45 && (st === 'r' || d > c.v * c.v / 13)) c.max = Math.min(c.max, Math.sqrt(Math.max(0, 2 * 6 * (d - 0.3)))); }
      c.horn -= dt; if (!m.on || !c.vis || c.horn > 0 || c.v < 4) return; const inWay = p => { const d = along(p.x, p.z); return d > 2 && d < 15 && off(p.x, p.z) < 1.4 && p.y < 2.5; };
      if (people.some(h => inWay(h.pelvis.position)) || (!G.player.noclip && !Cars.me && inWay(pl))) { c.horn = 1.8; carHorn(toT(c.b.position), 0.5); }
    });
    draw();
  };
  function hit(c, e) {
    const o = e.body, u = o.ud || {}; if (o.type !== CANNON.Body.DYNAMIC) return; const rel = Math.hypot(o.velocity.x - c.b.velocity.x, o.velocity.z - c.b.velocity.z);
    if (u.type === 'prop' && o.mass > 400) { if (rel > 0.3) c.crash = rel > 2.5 ? 25 + rel * 7 : 0.5; return; } if (rel < 2.5) return; if (c.v < 3) return; const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    if (u.type === 'player') { const P = G.player; if (P.noclip || Cars.me || G.time - (c.hitP || -9) < 1) return; c.hitP = G.time; P.noSpring = 0.6; P.grounded = false; const s = Math.sign((o.position.x - c.x) * fz - (o.position.z - c.z) * fx) || 1; o.velocity.set(fx * c.v * 1.05 + fz * s * 2.5, 4.2, fz * c.v * 1.05 - fx * s * 2.5); SFX.impact(toT(o.position), 1, 'body'); SFX.impact(toT(c.b.position), 0.8, 'metal'); FX.addShake(0.5); }
    else if (u.type === 'human') { const h = u.human; h.fall(); if (c.hitH !== h || G.time - c.hitT > 1.5) { c.hitH = h; c.hitT = G.time; SFX.impact(toT(o.position), 1, 'body'); SFX.impact(toT(c.b.position), 0.7, 'metal'); FX.addShake(0.1); h.hit(u.part, 26, new V3(fx, 0.3, fz).normalize(), 90, 'blunt'); if (!h.isDummy && Blood.enabled) Blood.onImpact(h, u.part, o, e, 13, false); if (typeof Crowd !== 'undefined') Crowd.scare(toT(c.b.position), 14); } }
    else if (u.type === 'prop' && u.prop.explosive) u.prop.detonate(0.02);
  }
  m.reset = () => { m.on = false; Signal.t = 0; m.place(); }; m.place(); G.machines.push(m); G.traffic = m; return m;
}
function taxiSign() { const t = KT._.taxi || (KT._.taxi = (() => { const { c, ctx } = makeCanvas(256, 64); ctx.fillStyle = '#ffe9a0'; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = '#111'; ctx.font = '700 52px Bahnschrift, Arial'; ctx.textAlign = 'center'; ctx.fillText('TAXI', 128, 50); const x = texFrom(c, true); return new THREE.MeshStandardMaterial({ map: x, emissiveMap: x, emissive: 0xffffff, emissiveIntensity: 0.6 }); })()), g = new THREE.BoxGeometry(0.6, 0.15, 0.14); g.translate(0, 1.53, 0.2); return new THREE.Mesh(g, t); }
function carHorn(p, g) { if (!SFX.ok(true)) return; const d = SFX.out(p, g, 0.5); for (const f of [392, 494]) SFX.tone({ dest: d, wave: 'sawtooth', freq: f, dur: 0.6, gain: 0.16, attack: 0.02 }); SFX.track(d, 0.8); }
// the car under a ray hit, as a real one (traffic is handed over); null when it cannot be driven
function carFrom(body) { const u = body && body.ud; if (!u) return null; if (u.car) return u.car.vis ? G.traffic.loose(u.car, 0) : null; return u.prop && u.prop.key === 'car' && u.prop.alive ? u.prop : null; }
const isCar = body => !!(body && body.ud && ((body.ud.car && body.ud.car.vis) || (body.ud.prop && body.ud.prop.key === 'car' && !body.ud.prop.burnt && !body.ud.prop.flatS)));

// ---------------------------------------------------------------- driving
const Cars = {
  active: [], me: null, view: 0, idle: 0,
  drives(p) { return this.active.some(d => d.p === p); },

  // put a car on its springs
  wake(p) {
    let d = this.active.find(q => q.p === p); if (d) return d; const b = p.body;
    while (b.shapes.length > 2) b.removeShape(b.shapes[b.shapes.length - 1]); b.material = Phys.mats.car; b.allowSleep = false; b.wakeUp(); b.linearDamping = 0.015; b.angularDamping = 0.22;
    if (!p.wheels) { // wheels of their own, so they can turn and steer
      const old = p.mesh.userData.car, body = kModel('cb:' + p.paint, () => carModel(p.paint === 'taxi' ? 0xf2b51a : CAR_PAINT[p.paint || 0], p.paint === 'taxi', true)); if (p.ownGeo) { p.wheels = []; } else { body.position.copy(old.position); p.mesh.remove(old); p.mesh.add(body); p.mesh.userData.car = body; p.wheels = WHEELS.map(([x, z]) => { const w = kModel('cw:' + (x < 0 ? 'l' : 'r'), () => carWheel(x < 0 ? -1 : 1)), g = new THREE.Group(); g.add(w); g.position.set(x, -0.22, z); g.rotation.order = 'YXZ'; p.mesh.add(g); return g; }); }
    }
    d = { p, b, steer: 0, thr: 0, brake: 0, hand: false, w: WHEELS.map(([x, z]) => ({ x, z, y: -0.22, spin: 0, on: false, load: 0 })), v: 0, still: 0, over: 0, slip: 0 }; this.active.push(d); return d;
  },
  // back to a simple body that can fall asleep
  rest(d) { const b = d.b, i = this.active.indexOf(d); if (i >= 0) this.active.splice(i, 1); if (!d.p.alive || b.removed) return; for (const [x, z] of WHEELS) b.addShape(new CANNON.Sphere(WHEEL_R), new CV3(x * 0.94, -0.22, z)); b.material = Phys.mats.prop; b.allowSleep = true; b.linearDamping = d.p.def.damping; b.angularDamping = 0.06; },

  enter(p) {
    if (!p || p.burnt || p.flatS) { toast('This car is finished'); return; } const P = G.player; if (Grabber.active) Grabber.release(false); if (P.tool.cancel) P.tool.cancel(); else if (P.tool.primaryUp) P.tool.primaryUp();
    this.me = this.wake(p); P.noclip = false; P.body.collisionFilterMask = 0; P.yaw = this.yaw(p.body); P.pitch = -0.16; this.idle = 9; $('hud').classList.add('driving'); SFX.thunk(toT(p.body.position)); UI.refreshHint(); toast('W A S D drive  ·  Space handbrake  ·  click to honk  ·  F to get out');
  },
  exit(silent) {
    const d = this.me; if (!d) return; this.me = null; const P = G.player, b = d.b; P.body.collisionFilterMask = GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.BALLOON; $('hud').classList.remove('driving'); UI.refreshHint(); if (silent) return;
    _cq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); const c = toT(b.position), free = (x, z) => { const to = new V3(x, 0.35, z).applyQuaternion(_cq).add(c); if (Phys.raycast(c.clone().add(new V3(0, 0.5, 0)), to, GROUP.STATIC)) return null; const g = Phys.raycast(to.clone().add(new V3(0, 1.2, 0)), to.clone().add(new V3(0, -3, 0)), GROUP.STATIC | GROUP.PROP, { ignore: q => q === b }); return g && Math.abs(g.point.y - c.y) < 1.6 ? g.point : null; };
    const at = free(-1.6, 0) || free(1.6, 0) || free(0, 3.1) || free(0, -3.1) || c.clone().add(new V3(0, 1.1, 0)), y = P.yaw; P.spawnAt(at, y); P.body.velocity.set(b.velocity.x * 0.5, 0, b.velocity.z * 0.5); SFX.thunk(at);
  },
  yaw(b) { _cf.set(0, 0, -1).applyQuaternion(_cq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)); return Math.atan2(-_cf.x, -_cf.z); },
  clear() { if (this.me) this.exit(true); this.active.length = 0; if (this.motor) { this.motor.stop(); this.skid.stop(); } },

  // the nearest car you can get into
  near() { const P = G.player, e = P.eyePos(), d = G.camera.getWorldDirection(new V3()), h = Phys.raycast(e, e.clone().addScaledVector(d, 4.2), MASK_SOLID); return h && isCar(h.body) ? h.body : null; },

  step(h) {
    for (const d of this.active.slice()) { if (!d.p.alive || d.b.removed) { if (this.me === d) this.exit(); this.active.splice(this.active.indexOf(d), 1); continue; } this.drive(d, h); }
    if (this.me) { const b = this.me.b, p = G.player.body; p.position.set(b.position.x, b.position.y + 0.4, b.position.z); p.velocity.set(b.velocity.x, b.velocity.y, b.velocity.z); }
  },
  drive(d, h) {
    const b = d.b, mine = this.me === d, K = G.input.keys, ok = mine && G.state === 'playing' && !UI.overlayOpen(), M = b.mass; if (b.type !== CANNON.Body.DYNAMIC) return;
    _cq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); const up = _cu.set(0, 1, 0).applyQuaternion(_cq), fx0 = _cf.set(0, 0, -1).applyQuaternion(_cq).clone(), v = b.velocity.x * fx0.x + b.velocity.y * fx0.y + b.velocity.z * fx0.z, av = Math.abs(v); d.v = v;
    const t = ok ? (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) : 0, s = ok ? (K.KeyA || K.ArrowLeft ? 1 : 0) - (K.KeyD || K.ArrowRight ? 1 : 0) : 0; d.hand = ok ? !!K.Space : false;
    d.steer += clamp(s * lerp(0.62, 0.1, clamp(av / 30, 0, 1)) - d.steer, -2.6 * h, 2.6 * h); let acc = 0, brk = mine ? 0.35 : 2.2; // force per kg
    if (t > 0) { if (v < -1) brk = 10; else acc = 7.2 * (1 - clamp(v / 36, 0, 1) ** 1.5); } else if (t < 0) { if (v > 1) brk = 10; else acc = -4.5 * (1 - clamp(-v / 10, 0, 1)); } d.thr = acc / 7.2;
    let on = 0, slip = 0; const load0 = M * 9.81 / 4, sn = Math.sin(d.steer), cs = Math.cos(d.steer);
    for (let i = 0; i < 4; i++) {
      const w = d.w[i], a = _ca.set(w.x, 0.12, w.z).applyQuaternion(_cq), len = 0.82; _cb.set(b.position.x + a.x, b.position.y + a.y, b.position.z + a.z);
      const hit = Phys.raycast(_cb, new V3(_cb.x - up.x * len, _cb.y - up.y * len, _cb.z - up.z * len), GROUP.STATIC | GROUP.PROP, { ignore: q => q === b }); w.on = !!hit && hit.normal.dot(up) > 0.3; const dist = w.on ? hit.distance : len; w.y = 0.12 - (dist - WHEEL_R);
      if (!w.on) { w.load = 0; w.spin += (mine && t ? t * 30 : v / WHEEL_R) * h; continue; } on++;
      const r = _cb.copy(hit.point).sub(_cs.set(b.position.x, b.position.y, b.position.z)), O = b.angularVelocity, vx = b.velocity.x + O.y * r.z - O.z * r.y, vy = b.velocity.y + O.z * r.x - O.x * r.z, vz = b.velocity.z + O.x * r.y - O.y * r.x, vu = vx * up.x + vy * up.y + vz * up.z;
      const F = w.load = clamp(load0 + 34000 * (0.67 - dist) - 3600 * vu, 0, load0 * 4.5), front = w.z < 0, f = _cf.set(front ? -sn : 0, 0, front ? -cs : -1).applyQuaternion(_cq); f.addScaledVector(hit.normal, -f.dot(hit.normal)).normalize(); const sd = _cs.crossVectors(hit.normal, f);
      const vl = vx * f.x + vy * f.y + vz * f.z, vs = vx * sd.x + vy * sd.y + vz * sd.z, gr = (d.hand && !front ? 0.42 : 1.2) * F * h; let js = -vs * M * 0.25 * 0.85, jl = acc * M * 0.25 * h; const bk = d.hand && !front ? 9 : brk; jl -= clamp(vl * M * 0.25, -bk * M * 0.25 * h, bk * M * 0.25 * h);
      const m = Math.hypot(js, jl); if (m > gr) { const q = gr / m; js *= q; jl *= q; slip = Math.max(slip, Math.min(1, (Math.abs(vs) - 1.5) / 5)); } w.spin += (d.hand && !front ? 0 : vl / WHEEL_R) * h;
      _ci.set(up.x * F * h, up.y * F * h, up.z * F * h); _cr.set(r.x, r.y, r.z); b.applyImpulse(_ci, _cr); _ci.set(sd.x * js + f.x * jl, sd.y * js + f.y * jl, sd.z * js + f.z * jl); _cr.set(r.x - up.x * -0.34, r.y - up.y * -0.34, r.z - up.z * -0.34); b.applyImpulse(_ci, _cr); // grip acts a little above the road: leans, but does not tip over in every bend
    }
    d.on = on; d.slip = damp(d.slip, slip, 12, h); const k = 0.36 * av * h / M * av * 0.5; b.velocity.x -= b.velocity.x * Math.min(0.5, k); b.velocity.z -= b.velocity.z * Math.min(0.5, k); // air
    d.over = up.y < 0.35 && Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z) < 1.2 ? d.over + h : 0; if (mine && d.over > 1.8) { d.over = 0; const y = this.yaw(b); b.position.y += 1.1; b.quaternion.setFromAxisAngle(new CV3(0, 1, 0), y); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); } // lying on its roof: put back on its wheels
    if (!mine) { d.still = Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z) + Math.hypot(b.angularVelocity.x, b.angularVelocity.y, b.angularVelocity.z) < 0.25 ? d.still + h : 0; if (d.still > 0.7) this.rest(d); }
  },
  // wheels, sound, smoke
  update(dt) {
    for (const d of this.active) { if (d.p.wheels) d.p.wheels.forEach((g, i) => { const w = d.w[i]; g.position.y = damp(g.position.y, clamp(w.y, -0.36, -0.06), 30, dt); g.rotation.set(-w.spin, w.z < 0 ? d.steer : 0, 0); }); if (d.slip > 0.25 && d.on && Math.random() < dt * 60 * d.slip) { const w = pick([2, 3]), p = d.b.pointToWorldFrame(new CV3(WHEELS[w][0], -0.5, WHEELS[w][1])); FX.smokeP.emit(new V3(p.x, p.y, p.z), new V3(rand(-0.4, 0.4), rand(0.2, 0.6), rand(-0.4, 0.4)), rand(0.5, 1.1), 0.25, rand(0.8, 1.3), [0.8, 0.8, 0.8], [0.85, 0.85, 0.85], 0.22, 1.2, -0.1, false); } }
    const d = this.me; if (!d) { if (this.motor && this.motor.k) { this.motor.set(0); this.skid.set(0); } return; }
    if (!this.motor) { this.motor = new Motor(null, { f: 118, wave: 'sawtooth', lp: 620, nf: 420, noise: 0.22, gain: 0.2 }); this.skid = new Motor(null, { f: 640, wave: 'triangle', lp: 1500, nf: 2300, noise: 0.5, gain: 0.12 }); }
    const a = Math.abs(d.v), G0 = [0, 8, 15, 23, 60], g = G0.findIndex((q, i) => a < G0[i + 1]), rpm = 0.3 + 0.65 * (a - G0[g]) / Math.min(14, G0[g + 1] - G0[g]); this.motor.set(damp(this.motor.k || 0.3, d.p.burnT ? 0 : clamp(rpm + (d.on ? 0 : 0.3) * Math.abs(d.thr), 0.28, 1), 7, dt), 1 - Math.abs(d.thr)); this.skid.set(d.slip > 0.2 ? 0.25 + d.slip * 0.6 : 0);
    if (d.p.burnT !== undefined && !d.warned) { d.warned = true; toast('The car is on fire - press F to get out!', 'warn'); } if (d.p.burnt) { this.exit(); G.player.body.velocity.y = 7; }
  },
  // camera behind the car; the mouse looks around, and it swings back when left alone
  camera(cam, rdt) {
    const d = this.me, P = G.player, b = d.b; if (!b.prevP) return false; interpBody(b, G.alpha, _ca, _cq2); const sp = Math.hypot(b.velocity.x, b.velocity.z), mv = Math.abs(P.mouseD.x) + Math.abs(P.mouseD.y); this.idle = mv > 0.4 ? 0 : this.idle + rdt;
    if (this.idle > 1.1 && sp > 2) { const back = d.v < -2 ? Math.PI : 0, y = this.yaw(b) + back; P.yaw += angleWrap(y - P.yaw) * (1 - Math.exp(-rdt * 3.2)); P.pitch = damp(P.pitch, -0.17, 2.2, rdt); } P.pitch = clamp(P.pitch, -1.2, 0.5);
    const c = _cb.copy(_ca).add(_cs.set(0, 1.15, 0)), r = 5.6 + Math.min(1.6, sp * 0.05), cp = Math.cos(P.pitch), bx = Math.sin(P.yaw) * cp, by = -Math.sin(P.pitch), bz = Math.cos(P.yaw) * cp, to = new V3(c.x + bx * r, c.y + by * r, c.z + bz * r), h = Phys.raycast(c, to, GROUP.STATIC), k = h ? Math.max(1.4, h.distance - 0.35) : r; this.dist = this.dist && k > this.dist ? damp(this.dist, k, 5, rdt) : k;
    const sh = FX.shake; FX.shake = Math.max(0, FX.shake - rdt * 1.8); cam.position.set(c.x + bx * this.dist, Math.max(c.y + by * this.dist, 0.25), c.z + bz * this.dist); cam.rotation.set(P.pitch + rand(-1, 1) * sh * 0.01, P.yaw + rand(-1, 1) * sh * 0.01, 0, 'YXZ'); const fov = G.settings.fov * 0.82 + Math.min(14, sp * 0.45); cam.fov = damp(cam.fov, fov, 6, rdt); P.fovB = cam.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); P.eye.copy(cam.position); return true;
  },
};

// ---------------------------------------------------------------- crashes: dents where it was hit, and damage
{
  const on = Prop.prototype.onCollide;
  Prop.prototype.onCollide = function (e) {
    on.call(this, e); if (this.key !== 'car' || !this.alive) return; const o = e.body, v = Math.abs(e.contact.getImpactVelocityAlongNormal()), u = o.ud || {};
    if (u.type === 'human') { if (v > 5 && typeof Crowd !== 'undefined') Crowd.scare(toT(this.body.position), 16); return; }
    if (v < 4.5 || (o.type === CANNON.Body.DYNAMIC && o.mass < 100)) return; const c = e.contact, a = c.bi === this.body, r = a ? c.ri : c.rj, n = a ? -1 : 1; this.dents = this.dents || []; if (this.dents.length < 6) this.dents.push({ p: this.body.pointToLocalFrame(new CV3(this.body.position.x + r.x, this.body.position.y + r.y, this.body.position.z + r.z)), n: this.body.vectorToLocalFrame(new CV3(c.ni.x * n, c.ni.y * n, c.ni.z * n)), k: clamp((v - 3) * 0.02, 0.03, 0.3) });
    if (Cars.me && Cars.me.p === this) FX.addShake(Math.min(0.9, v * 0.05)); if (v > 6) { this.pendHurt = Math.max(this.pendHurt || 0, (v - 6) * 8); if (v > 9) this.glass = Math.min(12, (this.glass || 0) + 5); }
  };
  const up = Prop.prototype.update;
  Prop.prototype.update = function (dt) {
    if (this.dents && this.dents.length) { const l = this.dents; this.dents = []; if (!(G.time < this.dentT)) { this.dentT = G.time + 0.12; for (const d of l.sort((a, b) => b.k - a.k).slice(0, 2)) this.dent(d); } }
    if (this.glass) { const p = toT(this.body.position); Debris.burst('glass', p.setY(p.y + 0.6), Math.min(12, this.glass), 0.6, 3); SFX.smash(p, 'glass'); this.glass = 0; } if (this.pendHurt) { const n = this.pendHurt; this.pendHurt = 0; this.hurt(n, null); } up.call(this, dt);
  };
  Prop.prototype.dent = function (d) {
    const c = this.mesh.userData.car; if (!c || this.burnt) return; if (!this.dented) { c.geometry = c.geometry.clone(); this.dented = true; this.ownGeo = true; this.depth = 0; } if (this.depth > 1.6) return; this.depth += d.k;
    const p = c.geometry.attributes.position, R = 0.75 + d.k * 1.6, px = d.p.x, py = d.p.y - c.position.y, pz = d.p.z; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = Math.hypot(x - px, (y - py) * 0.8, z - pz); if (q > R) continue; const k = d.k * (1 - (q / R) ** 2) ** 1.5 * (0.65 + 0.7 * valueNoise(x * 6 + 9, z * 6 + y * 5 + 7, 81)); p.setXYZ(i, x + d.n.x * k, y + d.n.y * k * 0.5 - k * 0.12, z + d.n.z * k); } p.needsUpdate = true; c.geometry.computeVertexNormals();
  };
}
