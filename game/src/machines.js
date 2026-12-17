'use strict';
// ---------------------------------------------------------------------------
// Big machines: hydraulic crusher, blender, shredder, saw line, centrifuge,
// wind fan, human cannon. Each registers itself in G.machines with
//   physicsStep(h)  forces and moving parts, every physics step
//   update(dt)      state, effects, sound
//   reset()         back to idle (also called before another world is loaded)
// With Dismemberment or Blood off, and for crash dummies, nobody is taken apart.
// ---------------------------------------------------------------------------
const MC = {
  // ---- moving solid part
  kin(shapes, x, y, z, surface) { const b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1, allowSleep: false }); for (const s of shapes) b.addShape(s.shape || s, s.off, s.quat); b.position.set(x, y, z); b.ud = { type: 'static', surface: surface || 'metal' }; Phys.world.addBody(b); return b; },
  show(o, cast) { o.traverse(q => { if (q.isMesh) { q.castShadow = cast !== false && !q.material.transparent; q.receiveShadow = true; } }); G.scene.add(o); return o; },
  mat(b, m) { m.position.set(b.position.x, b.position.y, b.position.z); m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); },
  // ---- people
  place(h, p, q) { // put a whole body somewhere in any orientation; p is where the hips go
    const c = h.def.parts.pelvis.pos, v = new V3(); if (Grabber.active && Grabber.active.human === h) Grabber.release(false);
    for (const t of h.partList) { if (Slice.isLost(h, t.name)) continue; const b = t.body; v.copy(t.def.pos).sub(c).applyQuaternion(q).add(p); b.position.set(v.x, v.y, v.z); b.quaternion.set(q.x, q.y, q.z, q.w); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); if (b.prevP) { b.prevP.copy(b.position); b.prevQ.copy(b.quaternion); } }
    if (h.gait) h.gait.reset();
  },
  // the nearest free person, or a new one
  subject(at, r, skip) {
    let best = null, bd = r; for (const h of G.humans) { if (h.removed || h.inMachine || h.cutS || h.mate || h.headless || h.held || (skip && skip.has(h))) continue; const p = h.pelvis.position, d = Math.hypot(p.x - at.x, p.z - at.z); if (d < bd) { bd = d; best = h; } }
    if (best) return best;
    if (G.humans.length >= G.settings.maxHumans) { toast(`Subject limit reached (${G.settings.maxHumans}) - change it in Settings`, 'warn'); return null; }
    this._n = (this._n || 0) + 1; const h = new Human({ variant: this._n % 2 ? 'male' : 'female', position: at.clone(), yaw: 0, mode: 'stay' }); pushUndo(h.name, () => h.remove()); return h;
  },
  bodies(h) { return Slice.bodies(h).filter(b => !b.removed); },
  kill(h, why) { for (const n of PART_NAMES) h.cond[n] = Math.min(h.cond[n], 8); h.consciousness = -100; h.vitality = 0; h.pain = 0; h.knockOut(); if (why && !h.isDummy) h.machineNote = why; },
  wet(h) { return !h.isDummy && Blood.enabled && !!h.blood && !!h.avatar; },
  pool(p, n, r, ml) { for (let i = 0; i < n; i++) Blood.feedPool(null, new V3(p.x + rand(-r, r), p.y + 0.1, p.z + rand(-r, r)), ml * rand(0.6, 1.3)); },
  // flatten what is left of a person: every bone is squeezed along the direction that points up
  flatten(h, inside, k) {
    h.flat = h.flat || {}; const u = new V3(), q = new Q4(); for (let i = 0; i < h.partList.length; i++) { const t = h.partList[i], b = t.body; if (Slice.isLost(h, t.name) && t.name === 'head' && h.headless) continue; if (!inside(b.position)) continue; u.set(0, 1, 0).applyQuaternion(q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert()); const a = [Math.abs(u.x), Math.abs(u.y), Math.abs(u.z)], m = a.indexOf(Math.max(...a)), s = [1.16, 1.16, 1.16]; s[m] = k; h.flat[i] = { s, dy: 0.055 * (1 - k) }; h.vis.bones[i].scale.set(...s); }
  },
  unflatten(h) { if (!h.flat) return; for (const b of h.vis.bones) b.scale.set(1, 1, 1); h.flat = null; },
  hop(m, dt, k, want, rate) { m.w = Math.abs(want - m.w) < rate * dt ? want : m.w + Math.sign(want - m.w) * rate * dt; return m.w; },
};

// ---------------------------------------------------------------- 1. hydraulic crusher
function makeCrusher(cx, cz) {
  const M = ENV.mats, W = 3.2, D = 2.4, bed = 0.14, top = 3.35, half = 0.34, yel = KT.std('metal', { color: 0xe0a012, roughness: 0.5, metalness: 0.35 }), dk = KT.std('metal', { color: 0x454c54, roughness: 0.45, metalness: 0.7 }), chrome = new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.12, metalness: 1 });
  sBox(cx, bed / 2, cz, W + 0.5, bed, D + 0.5, M.plate, { tile: 1, surface: 'metal' });
  const f = new THREE.Group();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = cx + sx * (W / 2 + 0.34), z = cz + sz * (D / 2 - 0.1); sBox(x, 2.6, z, 0.34, 5.2, 0.34, null, { surface: 'metal' }); f.add(kBox(0.34, 5.2, 0.34, 0.03, yel, x, 2.6, z)); f.add(kBox(0.62, 0.07, 0.62, 0.015, dk, x, 0.035, z)); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.add(kCyl(0.028, 0.028, 0.05, chrome, x + a * 0.24, 0.09, z + b * 0.24, 0, 0, 0, 6)); f.add(kCyl(0.05, 0.05, 3.4, chrome, x - sx * 0.2, 2.5, z, 0, 0, 0, 16)); }
  f.add(kBox(W + 1.3, 0.75, D + 0.4, 0.06, yel, cx, 5.35, cz)); f.add(kBox(W + 1.34, 0.18, D + 0.44, 0.02, M.hazard, cx, 5.08, cz)); sBox(cx, 5.35, cz, W + 1.3, 0.75, D + 0.4, null, { surface: 'metal' });
  for (const x of [-0.85, 0.85]) { f.add(kCyl(0.27, 0.27, 1.0, dk, cx + x, 6.1, cz)); f.add(kCyl(0.31, 0.31, 0.1, chrome, cx + x, 6.6, cz)); f.add(kTube([[cx + x, 6.5, cz + 0.2], [cx + x * 1.5, 6.9, cz], [cx + x * 2.1, 6.2, cz - 0.9], [cx + x * 2.3, 2.2, cz - 1.25]], 0.035, M.belt, 40)); }
  f.add(kBox(0.9, 1.5, 0.6, 0.04, dk, cx + W / 2 + 1.3, 0.75, cz - 0.7)); sBox(cx + W / 2 + 1.3, 0.75, cz - 0.7, 0.9, 1.5, 0.6, null, { surface: 'metal' });
  MC.show(kModel('m:crusher', () => f));
  const ram = kGroup(kBox(W, half * 2, D, 0.05, dk), kBox(W + 0.02, 0.16, D + 0.02, 0.01, M.hazard, 0, 0.1, 0), kBox(W - 0.1, 0.06, D - 0.1, 0.01, M.steel, 0, -half + 0.01, 0)); for (const x of [-0.85, 0.85]) ram.add(kCyl(0.15, 0.15, 3.2, chrome, x, half + 1.6, 0)); const rm = MC.show(kBakeMesh(ram));
  const lampM = new THREE.MeshBasicMaterial({ color: 0x332000 }), lamp = MC.show(kCyl(0.1, 0.12, 0.2, lampM, cx - W / 2 - 0.34, 5.85, cz + D / 2 - 0.1), false);
  const b = MC.kin([new CANNON.Box(new CV3(W / 2, half, D / 2))], cx, top + half, cz), snd = new Motor(new V3(cx, 3, cz), { f: 48, lp: 420, nf: 500, gain: 0.4 });
  const m = { st: 'idle', t: 0, y: top, auto: false, hit: new Set(), done: new Set(), v: 0 }; // y: underside of the ram
  const inside = (p, pad) => Math.abs(p.x - cx) < W / 2 + (pad || 0) && Math.abs(p.z - cz) < D / 2 + (pad || 0), solid = on => { b.collisionFilterMask = on ? -1 : ~(GROUP.HUMAN | GROUP.PROP); };
  m.start = () => { if (m.st !== 'idle') return; m.st = 'down'; m.t = 0; m.hit.clear(); m.done.clear(); SFX.machine(new V3(cx, 3, cz)); };
  m.physicsStep = h => {
    let v = 0; if (m.st === 'down') v = -(m.y > 1.95 ? 1.5 : m.y > 0.62 ? 0.75 : 0.34); else if (m.st === 'up') v = 1.15;
    if (m.st === 'down' && m.y + v * h <= bed + m.min) { m.y = bed + m.min; v = 0; m.st = 'hold'; m.t = 0; FX.addShake(0.25 * clamp(1 - G.player.eyePos().distanceTo(new V3(cx, 1, cz)) / 14, 0, 1)); SFX.impact(new V3(cx, 0.4, cz), 0.9, 'metal'); }
    if (m.st === 'up' && m.y >= top) { m.y = top; v = 0; m.st = 'idle'; m.t = 0; solid(true); }
    m.y += v * h; b.velocity.set(0, v, 0); b.position.set(cx, m.y + half - v * h, cz); m.v = v;
    const gap = m.y - bed; if (m.st === 'idle' || gap > 1.9) return; solid(gap > 0.85);
    if (gap < 0.85) for (const hm of G.humans) for (const q of MC.bodies(hm)) { if (!inside(q.position, 0.04)) continue; const lim = bed + Math.max(0.08, gap - 0.08); if (q.position.y > lim && q.position.y < m.y + half * 2) { q.position.y = lim; if (q.velocity.y > v) q.velocity.y = v; } if (q.position.y < bed + 0.04) q.position.y = bed + 0.04; q.velocity.scale(0.9, q.velocity); q.angularVelocity.scale(0.85, q.angularVelocity); }
  };
  m.min = 0.12;
  const squeeze = hm => {
    if (m.done.has(hm)) return; const gap = m.y - bed, wet = MC.wet(hm), in_ = MC.bodies(hm).filter(q => inside(q.position)); if (!in_.length) return; const core = inside(hm.parts.chest.body.position) || inside(hm.pelvis.position);
    if (!m.hit.has(hm)) { m.hit.add(hm); hm.fall(); if (!hm.isDummy && hm.conscious) { hm.pain = 100; SFX.scream(hm.center(), hm.voice, true); } }
    if (gap > 0.4) { if (Math.random() < 0.12) for (const q of in_.slice(0, 3)) hm.damage(q.ud.part, 3, 'impact'); return; }
    if (wet && Gore.canDestroy(hm) && inside(hm.parts.head.body.position)) { Gore.destroyHead(hm, new V3(rand(-0.4, 0.4), 0.1, 1).normalize(), null); return; }
    if (gap > 0.26) { for (const q of in_) hm.damage(q.ud.part, 7, 'impact'); return; }
    m.done.add(hm); if (core) MC.kill(hm, 'Crushed'); else for (const q of in_) hm.damage(q.ud.part, 100, 'impact'); if (hm.isDummy) { Debris.burst('plastic', hm.center(), 14, 0.3, 4); MC.flatten(hm, p => inside(p), 0.5); return; }
    if (wet && Slice.on()) for (const n of ['foreArmL', 'shinR', 'upperArmR', 'thighL']) if (!Slice.isLost(hm, n) && inside(hm.parts[n].body.position) && Math.random() < 0.75) Wounds.queue.push({ h: hm, part: n, dir: new V3(hm.parts[n].body.position.x - cx, 0, hm.parts[n].body.position.z - cz).normalize(), f: 0.15 });
    MC.flatten(hm, p => inside(p), 0.36);
    if (wet) { // forced out on all sides
      const c = hm.center(); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, d = new V3(Math.cos(a), 0.12, Math.sin(a)); Wounds.gush(new V3(clamp(c.x + d.x * 0.3, cx - W / 2, cx + W / 2), bed + 0.1, clamp(c.z + d.z * 0.3, cz - D / 2, cz + D / 2)), d, 1.2, hm); }
      MC.pool(new V3(c.x, bed, c.z), 7, 0.6, 420); Wounds.bits(new V3(c.x, bed + 0.12, c.z), new V3(0, 0.1, 1), Math.round(9 * Blood.amt), 5); SFX.gore(c);
    } else if (!Blood.enabled) SFX.impact(hm.center(), 1, 'body');
  };
  m.update = dt => {
    m.t += dt; const gap = m.y - bed, busy = m.st === 'down' || m.st === 'up'; snd.set(busy ? (m.st === 'down' && gap < 0.8 ? 0.75 : 1) : 0, gap < 0.8 && m.st === 'down' ? 1 : 0);
    MC.mat(b, rm); lampM.color.setRGB(...(m.st !== 'idle' && (G.time * 3 % 1) < 0.5 ? [8, 3.6, 0.3] : [0.3, 0.14, 0.02]));
    if (m.st === 'down') {
      const P = G.player.body.position; if (gap < 2 && !G.player.noclip && inside(P, 0.25) && P.y < m.y + 0.6) { m.st = 'up'; toast('Safety stop: you are under the press', 'warn'); SFX.beep(new V3(cx, 2, cz), 700, 0.3); }
      let min = 0.12; for (const p of G.props.slice()) {
        const q = p.body.position; if (!inside(q) || q.y > m.y + half) continue; const hh = p.topAbove(); if (q.y + hh < m.y - 0.01) continue;
        if (p.explosive) { p.detonate(0.01); m.st = 'up'; FX.addShake(0.4); continue; }
        if (p.def.hard) { if (m.st === 'down') { m.st = 'up'; SFX.clang(toT(q), 'metal'); FX.sparks(new V3(q.x, m.y, q.z), new V3(0, -1, 0), 24, 7); toast(p.def.name + ' is too hard for the crusher'); } continue; }
        if (p.def.brk) { p.shatter(new V3(0, 0.4, 0)); continue; }
        p.squash(Math.max(0.09, gap), bed); min = Math.max(min, 0.1);
      }
      m.min = min; for (const hm of G.humans.slice()) squeeze(hm);
    }
    if (m.st === 'hold' && m.t > 0.9) { m.st = 'up'; SFX.machine(new V3(cx, 3, cz)); }
    if (m.st === 'idle' && m.auto && m.t > 1.6) m.start();
  };
  m.reset = () => { m.st = 'idle'; m.auto = false; m.y = top; m.t = 0; b.velocity.set(0, 0, 0); b.position.set(cx, top + half, cz); solid(true); snd.stop(); MC.mat(b, rm); };
  m.reset(); G.machines.push(m);
  signMesh(signTexture('1', 'CRUSHER', '200 tonne hydraulic press', '#ffb020'), 3.6, 0.9, cx, 5.35, cz + D / 2 + 0.24, 0);
  makeButton(cx - 1.1, cz + 4.3, 0, 'CRUSH', 'One press', m.start, 0xff3b2f);
  makeButton(cx + 0.1, cz + 4.3, 0, 'LOAD', 'Put a person in', () => { if (m.st !== 'idle') { toast('Wait until the press is up'); return; } const h = MC.subject(new V3(cx + 3.5, 0, cz + 4), 9); if (h) { h.resetAt(new V3(cx + rand(-0.6, 0.6), bed + 0.02, cz + rand(-0.4, 0.4)), rand(-0.5, 0.5)); h.mode = 'stay'; } }, 0x2d9cff);
  makeButton(cx + 1.3, cz + 4.3, 0, 'AUTO', 'Keep pressing', () => { m.auto = !m.auto; toast(m.auto ? 'Crusher keeps running' : 'Crusher stops after this press'); }, 0xffb347);
  return m;
}
function kBakeMesh(g) { const b = kBake(g); const m = new THREE.Mesh(b.geo, b.mats.length === 1 ? b.mats[0] : b.mats); return m; }

// ---------------------------------------------------------------- 2. giant blender
function makeBlender(cx, cz) {
  const R = 1.7, y0 = 1.0, H = 3.3, y1 = y0 + H, M = ENV.mats, dk = KT.std('metal', { color: 0x30353b, roughness: 0.4, metalness: 0.7 }), chrome = new THREE.MeshStandardMaterial({ color: 0xe3e8ec, roughness: 0.14, metalness: 1 }), red = new THREE.MeshPhysicalMaterial({ color: 0xb01822, roughness: 0.28, clearcoat: 0.8 }), hatchY = 5.5;
  const g = kGroup(kLathe([[0, 0], [2.25, 0], [2.25, 0.08], [2.12, 0.14], [2.05, 0.7], [1.88, 0.9], [1.84, 1.0], [0, 1.0]], red, 48, cx, 0, cz), kTorus(1.9, 0.05, chrome, cx, 0.93, cz, Math.PI / 2, 0, 0, 10, 64), kTorus(2.17, 0.045, chrome, cx, 0.13, cz, Math.PI / 2, 0, 0, 10, 64));
  g.add(kBox(1.1, 0.4, 0.08, 0.03, dk, cx, 0.5, cz + 2.07, -0.11), kCyl(0.12, 0.13, 0.06, chrome, cx - 0.3, 0.52, cz + 2.13, Math.PI / 2 - 0.11), kTorus(R + 0.03, 0.05, chrome, cx, y1, cz, Math.PI / 2, 0, 0, 10, 64), kTorus(R + 0.03, 0.06, dk, cx, y0 + 0.05, cz, Math.PI / 2, 0, 0, 10, 64));
  for (let i = 0; i < 4; i++) g.add(kBox(0.09, 0.06, 0.02, 0.005, i === 3 ? M.redLight : chrome, cx + 0.02 + i * 0.13, 0.52, cz + 2.125, -0.11));
  g.add(kTube([[cx + R, y1 - 0.5, cz], [cx + R + 0.5, y1 - 0.55, cz], [cx + R + 0.62, y0 + 1.6, cz], [cx + R + 0.45, y0 + 0.65, cz], [cx + R, y0 + 0.6, cz]], 0.09, dk, 40, 12));
  // hatch tower over the jar
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = cx + sx * 2.5, z = cz + sz * 1.5; g.add(kBox(0.16, 7.2, 0.16, 0.02, M.yellow, x, 3.6, z)); sBox(x, 3.6, z, 0.16, 7.2, 0.16, null, { surface: 'metal' }); }
  for (const sz of [-1, 1]) { g.add(kBox(5.16, 0.18, 0.14, 0.02, M.yellow, cx, hatchY - 0.12, cz + sz * 1.5), kBox(5.16, 0.14, 0.12, 0.02, M.yellow, cx, 7.15, cz + sz * 1.5)); }
  for (const sx of [-1, 1]) g.add(kBox(0.12, 0.14, 3, 0.02, M.yellow, cx + sx * 2.5, 7.15, cz), kBox(0.14, 0.18, 3, 0.02, M.yellow, cx + sx * 2.5, hatchY - 0.12, cz), kBox(1.0, 0.06, 2.9, 0.01, M.plate, cx + sx * 2.0, hatchY - 0.03, cz));
  MC.show(kModel('m:blender', () => g));
  sBox(cx, y0 / 2 - 0.02, cz, 2.9, y0 - 0.04, 2.9, null, { surface: 'metal' });
  for (const sx of [-1, 1]) sBox(cx + sx * 2.0, hatchY - 0.06, cz, 1.0, 0.12, 2.9, null, { surface: 'metal' });
  // jar: a ring of walls for the physics, real curved glass for the eye
  const n = 14, seg = 2 * (R + 0.08) * Math.tan(Math.PI / n); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = new Q4().setFromAxisAngle(new V3(0, 1, 0), -a); sBox(cx + Math.cos(a) * (R + 0.1), y0 + H / 2, cz + Math.sin(a) * (R + 0.1), 0.2, H, seg + 0.04, null, { quat: q, surface: 'glass' }); sBox(cx + Math.cos(a) * (R + 0.3), y0 / 2, cz + Math.sin(a) * (R + 0.3), 0.4, y0, seg + 0.2, null, { quat: q, surface: 'metal' }); }
  const glass = MC.show(kCyl(R + 0.05, R, H, new THREE.MeshPhysicalMaterial({ color: 0x16201f, roughness: 0.03, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6, specularIntensity: 1 }), cx, y0 + H / 2, cz, 0, 0, 0, 64, true), false); glass.renderOrder = 6;
  // blood thrown against the inside of the glass
  const sc = makeCanvas(1024, 512), sx = sc.ctx; { for (let i = 0; i < 900; i++) { const x = rand(0, 1024), y = 512 - Math.abs(rand(-1, 1) + rand(-1, 1)) * 300, r = rand(1, 9); sx.fillStyle = `rgba(${90 + rand(0, 40) | 0},4,5,${rand(0.4, 0.95)})`; sx.beginPath(); sx.ellipse(x, y, r * rand(1, 4), r, rand(-0.3, 0.3), 0, 7); sx.fill(); if (Math.random() < 0.25) sx.fillRect(x, y, rand(1, 4), rand(20, 140)); } }
  const smear = MC.show(kCyl(R + 0.02, R - 0.03, H, new THREE.MeshStandardMaterial({ map: texFrom(sc.c, true), transparent: true, opacity: 0, roughness: 0.5, envMapIntensity: 0.35, depthWrite: false, side: THREE.DoubleSide }), cx, y0 + H / 2, cz, 0, 0, 0, 64, true), false); smear.renderOrder = 5; smear.visible = false;
  // liquid
  const juice = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.17, 0.008, 0.008), roughness: 0.3, clearcoat: 0.25, envMapIntensity: 0.5, transparent: true, opacity: 0.96 }), liq = new THREE.Group(), side = kCyl(R - 0.04, R - 0.06, 1, juice, 0, 0.5, 0, 0, 0, 0, 48, true), sg = new THREE.CircleGeometry(R - 0.04, 48, 0, Math.PI * 2); sg.rotateX(-Math.PI / 2);
  const ring = new THREE.RingGeometry(0.02, R - 0.04, 48, 14); ring.rotateX(-Math.PI / 2); const surf = new THREE.Mesh(ring, juice); liq.add(side, surf); liq.position.set(cx, y0, cz); liq.visible = false; MC.show(liq, false); const r0 = Float32Array.from({ length: ring.attributes.position.count }, (_, i) => Math.hypot(ring.attributes.position.getX(i), ring.attributes.position.getZ(i))), a0 = Float32Array.from({ length: r0.length }, (_, i) => Math.atan2(ring.attributes.position.getZ(i), ring.attributes.position.getX(i)));
  // blades: two bent up, two bent down
  const bl = new THREE.Group(); bl.add(kCyl(0.16, 0.2, 0.24, chrome, 0, 0.1, 0), kCyl(0.09, 0.13, 0.1, chrome, 0, 0.27, 0, 0, 0, 0, 6)); for (let i = 0; i < 4; i++) { const b = kProf([[0.08, -0.1], [1.18, -0.07], [1.36, 0.02], [1.1, 0.12], [0.08, 0.1]], 0.026, chrome, 0.009), w = new THREE.Group(); b.rotation.z = Math.PI / 2; w.add(b); w.rotation.set(i % 2 ? 0.34 : -0.1, i * Math.PI / 2, 0, 'YXZ'); w.position.y = i % 2 ? 0.2 : 0.1; bl.add(w); } bl.position.set(cx, y0 + 0.05, cz); MC.show(bl);
  // trapdoor
  const flap = [-1, 1].map(s => { const b = sBox(cx + s * 0.75, hatchY - 0.04, cz, 1.5, 0.08, 2.9, null, { surface: 'metal' }).body, p = new THREE.Group(), d = kMesh(boxGeoUV(1.49, 0.06, 2.88, 1), M.hazard, -s * 0.745, 0, 0); p.add(d); p.position.set(cx + s * 1.5, hatchY - 0.03, cz); MC.show(p); return { b, p, s }; });
  const mo = new Motor(new V3(cx, 1, cz), { f: 170, lp: 1500, nf: 1900, noise: 0.5, gain: 0.45 }), m = { on: false, w: 0, ang: 0, lvl: 0, want: 0, open: 0, openT: 0, cut: 0, load: 0, stain: 0 };
  const rOf = p => Math.hypot(p.x - cx, p.z - cz), in_ = p => p.y > y0 - 0.1 && p.y < y1 + 0.1 && rOf(p) < R + 0.15;
  m.physicsStep = h => {
    if (m.w < 0.03) return; const w = m.w;
    for (const b of Phys.world.bodies) {
      if (b.type !== CANNON.Body.DYNAMIC || !in_(b.position)) continue; const dx = b.position.x - cx, dz = b.position.z - cz, r = Math.hypot(dx, dz) || 0.01, yy = b.position.y - y0, deep = clamp(1.25 - yy / 2.6, 0.12, 1), vt = w * 8.5 * deep * (0.35 + 0.65 * r / R), k = Math.min(1, 7 * h * w), up = r > R * 0.55 ? 2.4 * w * deep : -2.2 * w;
      b.wakeUp(); b.velocity.x += (-dz / r * vt - dx / r * 0.8 * w - b.velocity.x) * k; b.velocity.z += (dx / r * vt - dz / r * 0.8 * w - b.velocity.z) * k; b.velocity.y += (up - b.velocity.y) * k * 0.5 + (yy < 0.3 ? 5 * w * h * 10 : 0); b.angularVelocity.y += (w * 5 - b.angularVelocity.y) * k * 0.2;
      if (r > R - 0.12) { const s = (R - 0.12) / r; b.position.x = cx + dx * s; b.position.z = cz + dz * s; } if (b.ud && b.ud.type === 'player') b.velocity.y += 60 * h * w;
    }
  };
  m.update = dt => {
    MC.hop(m, dt, 0, m.on ? 1 : 0, m.on ? 1.1 : 0.8); m.ang += m.w * 34 * dt; bl.rotation.y = -m.ang; m.load = Math.max(0, m.load - dt * 1.4); mo.set(m.w, m.load);
    m.openT -= dt; m.open = damp(m.open, m.openT > 0 ? 1 : 0, m.openT > 0 ? 12 : 4, dt); for (const f of flap) { f.p.rotation.z = f.s * -1.45 * m.open * -1; f.b.collisionResponse = m.open < 0.08; }
    if (m.w > 0.35) {
      m.cut -= dt; const inn = G.humans.filter(h => !h.removed && MC.bodies(h).some(b => in_(b.position) && b.position.y < y0 + 1.5));
      for (const h of inn) { if (h.state === 'active' || h.state === 'getup') h.fall(); if (!h.isDummy && h.conscious && !h._blScream) { h._blScream = 1; h.pain = 100; SFX.scream(h.center(), h.voice, true); } }
      if (inn.length && m.cut <= 0) {
        m.cut = 0.24 + 0.1 * Math.random(); const h = pick(inn), wet = MC.wet(h), lo = h.partList.filter(p => !p.body.removed && in_(p.body.position) && p.body.position.y < y0 + 1.5).sort((a, b) => a.body.position.y - b.body.position.y); m.load = 1; h.grind = (h.grind || 0) + 1;
        const p = lo[0]; if (p) { const at = toT(p.body.position), d = new V3(-(at.z - cz), 0.4, at.x - cx).normalize(); h.damage(p.name, 16, 'impact'); SFX.slice(at, false);
          if (!wet || !Slice.on()) { if (h.isDummy) Debris.burst('plastic', at, 3, 0.1, 5); else if (wet) Wounds.gush(at, d, 0.8, h); if (h.grind > 14 && !h.isDummy) MC.kill(h, 'Blended'); }
          else {
            m.stain = Math.min(1, m.stain + 0.07); let ok = false; for (const q of lo) if (!Slice.isLost(h, q.name) && TEAR_OFF[slRegion(q.name)] && Wounds.blow(h, q.name, toT(q.body.position), d, 1.4)) { ok = true; break; }
            if (!ok) { if (Gore.canDestroy(h) && !Slice.isLost(h, 'head') && h.grind > 5) Gore.destroyHead(h, d, null); else Wounds.gush(at, d, 1.5, h); }
            if (h.grind > 5 && h.consciousness > -50) MC.kill(h, 'Blended');
            if (h.grind > 13) { const c = h.center(); c.y = clamp(c.y, y0 + 0.3, y1); SFX.gore(c); Wounds.gush(c, new V3(0, 1, 0), 2.2, h); Wounds.bits(c, new V3(0, 1, 0), Math.round(14 * Blood.amt), 4); h.remove(); m.want = Math.min(2.5, m.want + 0.5); m.stain = 1; toast(h.name + ' is a smoothie now'); }
          }
        }
      }
      for (const p of G.props.slice()) if (p.alive && in_(p.body.position) && p.body.position.y < y0 + 1.1) { if (p.explosive) { p.detonate(0.05); continue; } m.load = Math.max(m.load, 0.5); if (p.def.brk && m.w > 0.6) { if (p.def.brk.kind === 'melon') m.want = Math.min(2.5, m.want + 0.05); p.shatter(new V3(0, 1, 0)); } else if (p.def.sound === 'metal' && Math.random() < dt * 14) { FX.sparks(toT(p.body.position), new V3(0, 1, 0), 6, 6); SFX.impact(toT(p.body.position), 0.6, 'metal'); } }
    }
    // the mix in the jar, with a whirl while it runs
    m.lvl = damp(m.lvl, m.want, 1.6, dt); liq.visible = m.lvl > 0.02 && Blood.enabled; smear.visible = m.stain > 0.02 && Blood.enabled; smear.material.opacity = m.stain * 0.8;
    if (liq.visible) { const P = ring.attributes.position, sw = m.w * m.w * Math.min(0.9, m.lvl * 0.7); let edge = 0; for (let i = 0; i < r0.length; i++) { const r = r0[i] / R, y = m.lvl + sw * (r * r * 0.8 - 0.4) + 0.02 * m.w * Math.sin(a0[i] * 5 - m.ang * 0.4 + r * 9); P.setY(i, Math.max(0.02, y)); if (r > 0.95) edge = Math.max(0.02, m.lvl + sw * 0.4); } P.needsUpdate = true; ring.computeVertexNormals(); side.scale.y = edge; side.position.y = edge / 2; }
  };
  m.reset = () => { m.on = false; m.w = m.lvl = m.want = m.open = m.openT = m.stain = 0; mo.stop(); liq.visible = smear.visible = false; for (const f of flap) { f.b.collisionResponse = true; f.p.rotation.z = 0; } };
  G.machines.push(m);
  signMesh(signTexture('2', 'BLENDER', '9,000 litres', '#ff5a5a'), 3.6, 0.9, cx, 6.5, cz + 1.6, 0);
  const z = cz + 4.3;
  makeButton(cx - 1.8, z, 0, 'LOAD', 'Person on the hatch', () => { if (m.open > 0.1) { toast('The hatch is still open'); return; } const h = MC.subject(new V3(cx + 3.4, 0, cz + 4), 9); if (h) { h.resetAt(new V3(cx, hatchY + 0.02, cz), rand(-0.4, 0.4)); h.mode = 'stay'; } }, 0x2d9cff);
  makeButton(cx - 0.6, z, 0, 'DROP', 'Open the hatch', () => { m.openT = 1.7; SFX.impact(new V3(cx, hatchY, cz), 0.7, 'metal'); }, 0xffb347);
  makeButton(cx + 0.6, z, 0, 'BLEND', 'Motor on / off', () => { m.on = !m.on; toast(m.on ? 'Blender running' : 'Blender stopping'); }, 0xff3b2f);
  makeButton(cx + 1.8, z, 0, 'EMPTY', 'Rinse the jar', () => { m.want = 0; m.stain = 0; SFX.whoosh(new V3(cx, 1, cz), 0.8, 0.5); }, 0x39c06a);
  return m;
}

// ---------------------------------------------------------------- 3. twin-shaft shredder
function makeShredder(cx, cz) {
  const M = ENV.mats, top = 2.15, grn = KT.std('metal', { color: 0x2f7a4a, roughness: 0.5, metalness: 0.3 }), dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 }), tooth = new THREE.MeshStandardMaterial({ color: 0xa9b0b6, roughness: 0.3, metalness: 1 });
  const g = new THREE.Group(); // housing without a lid
  for (const [x, y, z, w, h, d] of [[0, 1.5, 1.25, 3.8, 1.5, 0.12], [0, 1.5, -1.25, 3.8, 1.5, 0.12], [1.85, 1.5, 0, 0.12, 1.5, 2.6], [-1.85, 1.5, 0, 0.12, 1.5, 2.6], [0, 0.78, 0, 3.7, 0.08, 2.5]]) { if (y > 1) sBox(cx + x, y, cz + z, w, h, d, null, { surface: 'metal' }); g.add(kBox(w, h, d, 0.02, grn, cx + x, y, cz + z)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(kBox(0.22, 0.78, 0.22, 0.02, dk, cx + sx * 1.7, 0.39, cz + sz * 1.1));
  for (const sx of [-1, 1]) { g.add(kBox(0.8, 0.8, 1.9, 0.06, dk, cx + sx * 2.32, 1.75, cz), kCyl(0.3, 0.3, 0.9, grn, cx + sx * 3.1, 1.75, cz, 0, 0, Math.PI / 2)); sBox(cx + sx * 2.6, 1.6, cz, 1.4, 1.2, 1.9, null, { surface: 'metal' }); }
  // hopper
  const tl = 0.62; for (const s of [-1, 1]) {
    const q = new Q4().setFromAxisAngle(new V3(1, 0, 0), s * tl), z = cz + s * 1.25; sBox(cx, top + 0.62, z, 4.6, 1.35, 0.08, grn, { quat: q, phys: 'slick', surface: 'metal' });
    const q2 = new Q4().setFromAxisAngle(new V3(0, 0, 1), -s * 0.4); sBox(cx + s * 2.0, top + 0.62, cz, 0.08, 1.3, 3.5, grn, { quat: q2, phys: 'slick', surface: 'metal' });
  }
  // outlet chute and tray
  g.add(kBox(1.6, 0.06, 1.2, 0.01, dk, cx, 0.62, cz + 1.75, 0.5)); for (const s of [-1, 1]) g.add(kBox(0.05, 0.3, 1.2, 0.01, dk, cx + s * 0.8, 0.74, cz + 1.75, 0.5)); MC.show(kModel('m:shredder', () => g));
  for (const [x, z, w, d] of [[0, 3.55, 2.4, 0.08], [-1.2, 2.9, 0.08, 1.3], [1.2, 2.9, 0.08, 1.3]]) sBox(cx + x, 0.2, cz + z, w, 0.4, d, M.hazard, { tile: 1, surface: 'metal' });
  // rollers with hooked cutters
  const disc = (() => { const s = new THREE.Shape(), k = 5; for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2; for (const [da, r] of [[0, 0.36], [0.72, 0.36], [0.86, 0.5], [1.05, 0.47], [1.15, 0.37]]) { const x = Math.cos(a + da) * r, y = Math.sin(a + da) * r; if (!i && !da) s.moveTo(x, y); else s.lineTo(x, y); } } s.closePath(); const e = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 }); e.rotateY(Math.PI / 2); return e; })();
  const rolls = [-1, 1].map(s => { const r = new THREE.Group(); r.add(kCyl(0.27, 0.27, 3.5, dk, 0, 0, 0, 0, 0, Math.PI / 2)); for (let i = 0; i < 13; i++) { const d = new THREE.Mesh(disc, tooth); d.position.x = -1.62 + i * 0.25 + (s > 0 ? 0.125 : 0); d.rotation.x = i * 0.42; if (s < 0) { d.rotation.y = Math.PI; } r.add(d); } const q = MC.show(kBakeMesh(r)); q.position.set(cx, top - 0.42, cz + s * 0.4); return q; });
  const lid = MC.kin([new CANNON.Box(new CV3(1.8, 0.2, 1.2))], cx, top - 0.2, cz), mo = new Motor(new V3(cx, 1.6, cz), { f: 38, lp: 360, nf: 320, noise: 0.8, gain: 0.5 }), m = { on: false, w: 0, a: 0, eat: new Map(), tick: 0, jam: 0, load: 0 };
  const nip = p => Math.abs(p.x - cx) < 1.8 && Math.abs(p.z - cz) < 1.1 && p.y < top + 0.42 && p.y > top - 1.4, out = () => new V3(cx + rand(-0.6, 0.6), 0.85, cz + 1.9), outV = () => new V3(rand(-0.8, 0.8), rand(0.2, 1), rand(1.2, 3.2));
  m.grab = (o, bodies) => { for (const b of bodies) { b._mask = b.collisionFilterMask; b.collisionFilterMask = 0; b.allowSleep = false; b.wakeUp(); } m.eat.set(o, { t: 0, bodies }); };
  m.physicsStep = h => {
    for (const [o, e] of m.eat) for (const b of e.bodies) {
      if (b.removed) continue; const sp = m.w * 0.38, below = b.position.y < top - 0.35; b.force.y += G.gravityOn ? b.mass * 9.81 : 0;
      b.velocity.y += (-sp * (below ? 0.8 : 1) - b.velocity.y) * 0.3; const lim = below ? 0.25 : 0.9, dz = b.position.z - cz, dx = b.position.x - cx; b.velocity.z += (-dz * (below ? 5 : 1.6) * m.w - b.velocity.z) * 0.12 + (below ? 0 : rand(-1, 1) * m.w * 0.35); b.velocity.x += (-(Math.abs(dx) > 1.5 ? Math.sign(dx) : 0) * 2 - b.velocity.x) * 0.1 + rand(-1, 1) * m.w * 0.25;
      if (b.position.y < 1.1) { b.position.y = 1.1; b.velocity.y = 0; } if (Math.abs(dz) > lim && below) b.position.z = cz + Math.sign(dz) * lim; b.angularVelocity.scale(0.96, b.angularVelocity);
    }
  };
  m.update = dt => {
    m.jam -= dt; MC.hop(m, dt, 0, m.on ? (m.jam > 0 ? 0.15 : 1) : 0, 1.4); m.a += m.w * (m.jam > 0 ? -3 : 3.1) * dt; rolls[0].rotation.x = m.a; rolls[1].rotation.x = -m.a; m.load = Math.max(0, m.load - dt); mo.set(m.w, m.eat.size ? 1 : 0);
    if (m.w > 0.5 && m.jam <= 0) {
      for (const h of G.humans) if (!h.removed && !m.eat.has(h) && MC.bodies(h).some(b => nip(b.position))) { if (Grabber.active && Grabber.active.human === h) Grabber.release(false); h.inMachine = true; h.fall(); if (!h.isDummy && h.conscious) { h.pain = 100; SFX.scream(h.center(), h.voice, true); } m.grab(h, MC.bodies(h)); }
      for (const p of G.props.slice()) if (p.alive && !m.eat.has(p) && nip({ x: p.body.position.x, y: p.body.position.y - p.topAbove() + 0.1, z: p.body.position.z })) {
        if (p.explosive) { p.detonate(0.02); continue; }
        if (p.def.hard) { m.jam = 1.1; p.body.velocity.set(rand(-2, 2), 6, 4.5); p.body.wakeUp(); SFX.clang(toT(p.body.position), 'metal'); FX.sparks(toT(p.body.position), new V3(0, 1, 0), 30, 8); toast(p.def.name + ' jammed the shredder'); continue; }
        if (Grabber.active && Grabber.active.body === p.body) Grabber.release(false); m.grab(p, [p.body]);
      }
    }
    m.gore = Math.max(0, (m.gore || 0) - dt / 90); tooth.color.setRGB(lerp(0.4, 0.26, m.gore), lerp(0.43, 0.02, m.gore), lerp(0.46, 0.02, m.gore)); m.tick -= dt; const pulse = m.tick <= 0 && m.w > 0.4; if (pulse) m.tick = 0.11;
    for (const [o, e] of [...m.eat]) {
      const human = !!o.partList; if (o.removed || o.alive === false) { m.eat.delete(o); continue; } e.t += dt * m.w; const bodies = e.bodies = human ? MC.bodies(o) : e.bodies; for (const b of bodies) if (b.collisionFilterMask) { b._mask = b.collisionFilterMask; b.collisionFilterMask = 0; }
      let hi = -9; for (const b of bodies) hi = Math.max(hi, b.position.y); if (!human) hi += o.topAbove() * 0.9;
      const at = bodies.map(b => b.position).filter(p => Math.abs(p.y - top) < 0.4)[0];
      if (pulse && at) {
        const p = new V3(at.x, top - 0.02, at.z); if (human) {
          const wet = MC.wet(o); if (wet) { m.gore = Math.min(0.9, m.gore + 0.06); const d = new V3(rand(-0.5, 0.5), 1, rand(-0.5, 0.5)).normalize(); Blood.spray(p, d, d, Math.round(5 * Blood.amt), 1.2, false); Wounds.mist(p, d, 2, 1.4); if (Slice.on()) { Gore.spawnChunk(out(), outV(), Math.random() < 0.3, rand(1.2, 3)); if (Math.random() < 0.5 * Blood.amt) Gore.spawnChunk(out(), outV(), false, rand(1.5, 3.6)); } Blood.fling(out(), outV(), rand(0.02, 0.05)); if (Math.random() < 0.35) Blood.feedPool(null, new V3(cx + rand(-0.7, 0.7), 0.15, cz + 2.5 + rand(-0.4, 0.5)), 110 * Blood.amt); if (Math.random() < 0.3) SFX.slice(p, Math.random() < 0.4); } else if (Math.random() < 0.6) { const q = out(), v = outV(); Debris.piece(o.isDummy ? 'plastic' : 'foam', q, v); }
          if (e.t > 1.4 && o.consciousness > 0) MC.kill(o, 'Shredded');
        } else { Debris.piece(o.def.debris || (o.def.sound === 'wood' ? 'wood' : o.def.sound === 'cardboard' ? 'card' : o.def.sound === 'concrete' ? 'stone' : 'metal'), out(), outV(), 0.8); if (Math.random() < 0.4) SFX.impact(p, 0.5, o.def.sound); if (o.def.sound === 'metal') FX.sparks(p, new V3(0, 1, 0), 4, 5); }
      }
      if (hi < top - 0.3 || e.t > 12) { m.eat.delete(o); const nm = human ? o.name : null; o.remove(); if (human) { toast(nm + (MC.wet(o) ? ' went through the shredder' : ' was recycled')); for (let i = 0; i < 10 && Slice.on() && !o.isDummy; i++) Gore.spawnChunk(out(), outV(), i % 4 === 0, rand(1.5, 3.4)); } }
    }
  };
  m.reset = () => { m.on = false; m.w = 0; m.jam = 0; m.gore = 0; mo.stop(); for (const [o, e] of m.eat) { for (const b of e.bodies) if (b._mask !== undefined) b.collisionFilterMask = b._mask; o.inMachine = false; } m.eat.clear(); };
  G.machines.push(m);
  signMesh(signTexture('3', 'SHREDDER', 'Twin-shaft, 75 kW', '#55d67a'), 3.2, 0.8, cx, 1.5, cz + 1.33, 0);
  makeButton(cx - 1.8, cz + 5, 0, 'LOAD', 'Person in the hopper', () => { const h = MC.subject(new V3(cx + 2.6, 0, cz + 5), 9); if (h) { MC.place(h, new V3(cx + rand(-0.4, 0.4), top + 1.9, cz), new Q4().setFromEuler(new THREE.Euler(0, rand(-0.6, 0.6), 0))); h.fall(); } }, 0x2d9cff);
  makeButton(cx - 0.6, cz + 5, 0, 'SHRED', 'Motor on / off', () => { m.on = !m.on; toast(m.on ? 'Shredder running - throw anything in' : 'Shredder stopping'); }, 0xff3b2f);
  return m;
}

// ---------------------------------------------------------------- 4. saw line: conveyor and drop saw
function makeSawLine(x0, x1, cz) {
  const M = ENV.mats, top = 0.8, sx = lerp(x0, x1, 0.62), blue = KT.std('metal', { color: 0x2c5f94, roughness: 0.5, metalness: 0.3 }), dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 }), L = x1 - x0, mid = (x0 + x1) / 2;
  const bt = (() => { const { c, ctx } = makeCanvas(256, 64); ctx.fillStyle = '#26282b'; ctx.fillRect(0, 0, 256, 64); for (let x = 0; x < 256; x += 32) { ctx.fillStyle = '#3d4145'; ctx.fillRect(x, 0, 7, 64); ctx.fillStyle = '#17181a'; ctx.fillRect(x + 7, 0, 3, 64); } return texFrom(c, true); })(), bm = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.85 });
  sBox(mid, top - 0.1, cz, L, 0.2, 1.5, null, { surface: 'rubber', phys: 'slick' }); sBox(mid, (top - 0.2) / 2, cz, L - 0.5, top - 0.2, 1.1, null, { surface: 'metal' }); const belt = MC.show(kMesh(new THREE.PlaneGeometry(L, 1.4), bm, mid, top + 0.003, cz, -Math.PI / 2)); bt.repeat.set(L / 2, 1);
  const g = new THREE.Group(); for (const s of [-1, 1]) { g.add(kBox(L + 0.3, 0.26, 0.1, 0.02, blue, mid, top - 0.02, cz + s * 0.78)); g.add(kBox(L + 0.1, 0.05, 0.05, 0.01, dk, mid, top + 0.3, cz + s * 0.82)); sBox(mid, top + 0.15, cz + s * 0.82, L, 0.34, 0.06, null, { surface: 'metal', phys: 'slick' }); for (let x = x0 + 0.5; x <= x1; x += 2) { g.add(kBox(0.12, top, 0.12, 0.01, dk, x, top / 2, cz + s * 0.7), kBox(0.04, 0.32, 0.04, 0.01, dk, x, top + 0.15, cz + s * 0.82)); } }
  for (const x of [x0, x1]) g.add(kCyl(0.11, 0.11, 1.5, dk, x, top - 0.1, cz, Math.PI / 2)); g.add(kBox(L, 0.05, 1.42, 0.01, dk, mid, top - 0.2, cz));
  // saw stand
  for (const s of [-1, 1]) { g.add(kBox(0.3, 4.6, 0.3, 0.03, blue, sx - 0.5, 2.3, cz + s * 1.35)); sBox(sx - 0.5, 2.3, cz + s * 1.35, 0.3, 4.6, 0.3, null, { surface: 'metal' }); g.add(kCyl(0.05, 0.05, 3.4, M.steel, sx - 0.5, 2.8, cz + s * 1.08)); } g.add(kBox(0.5, 0.4, 3.1, 0.04, blue, sx - 0.5, 4.75, cz), kBox(0.52, 0.12, 3.12, 0.01, M.hazard, sx - 0.5, 4.6, cz)); MC.show(kModel('m:saw' + x0, () => g));
  // blade
  const R = 1.05, s = new THREE.Shape(), k = 44; for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2; for (const [da, r] of [[0, R - 0.07], [0.075, R - 0.055], [0.1, R], [0.118, R - 0.005], [0.124, R - 0.07]]) { const x = Math.cos(a + da) * r, y = Math.sin(a + da) * r; if (!i && !da) s.moveTo(x, y); else s.lineTo(x, y); } } for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, h = new THREE.Path(); h.absarc(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.07, 0, 6.283, true); s.holes.push(h); }
  const bg = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }); bg.rotateY(Math.PI / 2); const steel = new THREE.MeshStandardMaterial({ map: TEX.steel, color: 0xffffff, roughness: 0.42, metalness: 0.72 }), blade = new THREE.Mesh(bg, steel), bloodM = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.16, 0.006, 0.006), roughness: 0.2, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), film = kMesh(new THREE.RingGeometry(0.45, R - 0.05, 48), bloodM, 0.0125, 0, 0, 0, Math.PI / 2), film2 = film.clone(); film2.position.x = -0.003;
  const car = new THREE.Group(), spin = new THREE.Group(); spin.add(blade, film, film2, kCyl(0.16, 0.16, 0.06, dk, 0, 0, 0, 0, 0, Math.PI / 2)); car.add(spin, kBox(0.5, 0.36, 0.5, 0.04, dk, -0.42, 0, 0), kBox(0.12, 0.2, 2.3, 0.02, blue, -0.5, 0, 0), kCyl(0.2, 0.2, 0.4, blue, -0.78, 0, 0, 0, 0, Math.PI / 2)); { const gs = new THREE.CylinderGeometry(R + 0.07, R + 0.07, 0.12, 40, 1, true, -Math.PI / 2, Math.PI); gs.rotateZ(Math.PI / 2); const gm = new THREE.Mesh(gs, new THREE.MeshStandardMaterial({ color: 0xe0a012, roughness: 0.5, side: THREE.DoubleSide })); gm.rotation.x = -Math.PI / 2; car.add(gm); } MC.show(car);
  // bin at the end
  const bx = x1 + 1.1; for (const [x, z, w, d] of [[-0.95, 0, 0.08, 2.2], [0.95, 0, 0.08, 2.2], [0, 1.1, 1.98, 0.08], [0, -1.1, 1.98, 0.08]]) { const low = x === -0.95; sBox(bx + x, low ? 0.28 : 0.5, cz + z, w, low ? 0.56 : 1.0, d, blue, { surface: 'metal' }); } sBox(bx, 0.03, cz, 1.9, 0.06, 2.2, dk, { surface: 'metal' });
  const mo = new Motor(new V3(sx, 2, cz), { f: 310, lp: 2600, nf: 3600, noise: 0.35, gain: 0.3 }), m = { on: false, w: 0, a: 0, t: 0, ph: 0, y: 3.3, cut: false, gore: 0, load: 0 }, up = 3.3, dn = top + R + 0.01;
  m.physicsStep = () => { const v = 1.0 * m.w; for (const b of Phys.world.bodies) { if (b.type !== CANNON.Body.DYNAMIC) continue; const p = b.position; if (p.x > x0 - 0.1 && p.x < x1 + 0.15 && Math.abs(p.z - cz) < 0.8 && p.y > top - 0.05 && p.y < top + 1.9) { const k = p.y < top + 0.6 ? 0.5 : 0.05; if (m.w > 0.02) b.wakeUp(); else if (b.sleepState === 2) continue; b.velocity.x += (v - b.velocity.x) * k; if (p.y < top + 0.6) b.velocity.z *= 0.96; } } };
  m.slice = () => {
    const c = new V3(sx, dn, cz), pl = () => ({ p: new V3(sx, top + 0.15, cz), n: new V3(1, 0, 0), x: new V3(0, 0, 1), y: new V3(0, 0, 0).crossVectors(new V3(0, 0, 1), new V3(1, 0, 0)).normalize(), push: new V3(1, 0.1, 0), force: 0.5, rag: 0.0015 }); let any = false;
    for (const h of G.humans.slice()) {
      const bs = MC.bodies(h); if (!bs.some(b => Math.abs(b.position.x - sx) < 0.6 && Math.abs(b.position.z - cz) < 1.1 && b.position.y < top + 2)) continue;
      if (Slice.canCut(h) && !(h.cutS && h.cutS.frags.length > 22)) {
        const P = pl(), pr = Slice.probe(h, P); if (!pr) continue; const sel = pr.clusters.filter(q => q.segs.length >= 4 && q.area > 3e-5 && Math.abs(q.cx) < 1 && Math.hypot(q.cx, P.p.y + q.cy * P.y.y - c.y) < R + 0.1); if (!sel.length) continue;
        const r = Slice.apply(pr, sel, P); if (r) { any = true; const at = r.at || P.p; SFX.slice(at, true); Wounds.gush(at, new V3(0.2, 0.5, 0.8).normalize(), 1.2, h); Wounds.gush(at, new V3(0.2, 0.5, -0.8).normalize(), 1.2, h); Wounds.bits(at, new V3(0, 1, 0), Math.round(4 * Blood.amt), 4); m.gore = Math.min(1, m.gore + 0.35); m.load = 1; }
      } else { const b = bs.sort((a, q) => Math.abs(a.position.x - sx) - Math.abs(q.position.x - sx))[0], at = toT(b.position); h.hit(b.ud.part, 55, new V3(0, -1, 0), 60, 'blunt'); if (h.isDummy) Debris.burst('plastic', at, 8, 0.1, 4); any = true; m.load = 1; }
    }
    for (const p of G.props.slice()) { const q = p.body.position; if (!p.alive || Math.abs(q.x - sx) > p.reach() || Math.abs(q.z - cz) > 1 || q.y > top + 2 || q.y < top - 0.1) continue; m.load = 1; if (p.explosive) p.detonate(0.02); else if (p.def.brk) p.shatter(new V3(0, 0.6, 0)); else { FX.sparks(toT(q), new V3(0, 0.6, 1), 26, 8); SFX.clang(toT(q), 'metal'); } }
    if (any) FX.addShake(0.08);
  };
  m.update = dt => {
    MC.hop(m, dt, 0, m.on ? 1 : 0, 0.9); bt.offset.x -= dt * 0.62 * m.w / 2; m.a += m.w * 46 * dt; spin.rotation.x = m.a; m.load = Math.max(0, m.load - dt * 2.2); mo.set(m.w, m.load);
    if (m.w > 0.6) { m.ph += dt / 1.15; if (m.ph >= 1) { m.ph -= 1; m.cut = false; } } else m.ph = Math.max(0, m.ph - dt * 2) * (m.ph > 0.5 ? 0.9 : 1);
    const q = m.ph, d = q < 0.3 ? smoothstep(0, 0.3, q) : q < 0.42 ? 1 : 1 - smoothstep(0.42, 0.8, q); m.y = lerp(up, dn, d); car.position.set(sx, m.y, cz); if (!m.cut && q > 0.27 && m.w > 0.6) { m.cut = true; m.slice(); }
    m.gore = Math.max(0, m.gore - dt / 60); bloodM.opacity = Blood.enabled ? m.gore * 0.75 : 0; film.visible = film2.visible = bloodM.opacity > 0.02;
  };
  m.reset = () => { m.on = false; m.w = m.ph = m.gore = 0; m.y = up; car.position.set(sx, up, cz); mo.stop(); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('4', 'SAW LINE', 'Conveyor and drop saw', '#4aa3ff'), 3.6, 0.9, sx - 0.5, 5.5, cz + 0.3, 0);
  makeButton(x0 + 0.2, cz + 3, 0, 'LOAD', 'Lay a person down', () => { const h = MC.subject(new V3(x0 + 1.5, 0, cz + 4), 9); if (!h) return; MC.place(h, new V3(x0 + 3.2, top + 0.22, cz), new Q4().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), Math.PI / 2))); h.setState(h.isDummy ? 'dummy' : 'fallen'); h.strapped = G.time + 40; }, 0x2d9cff);
  makeButton(x0 + 1.4, cz + 3, 0, 'START', 'Belt and saw on / off', () => { m.on = !m.on; toast(m.on ? 'Saw line running' : 'Saw line stopping'); }, 0xff3b2f);
  return m;
}

// ---------------------------------------------------------------- 5. centrifuge
function makeCentrifuge(cx, cz) {
  const M = ENV.mats, R = 3.3, y = 0.42, vio = KT.std('metal', { color: 0x6a4bb0, roughness: 0.45, metalness: 0.3 }), dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 });
  MC.show(kModel('m:cent', () => kGroup(kCyl(R + 0.35, R + 0.45, 0.22, dk, cx, 0.11, cz, 0, 0, 0, 64), kCyl(1.2, 1.4, 0.3, dk, cx, 0.25, cz, 0, 0, 0, 40)))); { const c = new CANNON.Cylinder(R + 0.4, R + 0.45, 0.22, 20), b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 }); b.addShape(c); b.position.set(cx, 0.11, cz); b.ud = { type: 'static', surface: 'metal' }; Phys.world.addBody(b); }
  const g = new THREE.Group(), pl = kMesh(new THREE.CylinderGeometry(R, R, 0.14, 64), [vio, M.plate, vio], 0, 0, 0); { const u = pl.geometry.attributes.uv; for (let i = 130; i < u.count; i++) u.setXY(i, u.getX(i) * 6.6, u.getY(i) * 6.6); } const deck = pl.geometry.clone(); g.add(kMesh(deck, M.plate)); g.add(kTorus(R, 0.07, vio, 0, 0.02, 0, Math.PI / 2, 0, 0, 10, 72), kCyl(0.3, 0.42, 1.6, vio, 0, 0.85, 0), kMesh(new THREE.SphereGeometry(0.3, 28, 16), M.yellow, 0, 1.68, 0)); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283; g.add(kBox(R - 0.5, 0.012, 0.16, 0.004, M.hazard, Math.cos(a) * (R / 2 + 0.2), 0.076, -Math.sin(a) * (R / 2 + 0.2), 0, a, 0)); } const gm = MC.show(kBakeMesh(g));
  const b = MC.kin([new CANNON.Cylinder(R, R, 0.14, 24), { shape: new CANNON.Cylinder(0.4, 0.42, 1.8, 12), off: new CV3(0, 0.9, 0) }], cx, y, cz), mo = new Motor(new V3(cx, 0.5, cz), { f: 90, lp: 700, nf: 700, gain: 0.35 }), m = { lv: 0, w: 0 }, SP = [0, 2.2, 5, 10];
  m.physicsStep = () => { b.angularVelocity.set(0, m.w, 0); b.position.set(cx, y, cz); };
  m.update = dt => { const t = SP[m.lv]; m.w = Math.abs(t - m.w) < 2.2 * dt ? t : m.w + Math.sign(t - m.w) * 2.2 * dt; MC.mat(b, gm); mo.set(m.w / 10, 0); if (m.w > 2.6) for (const h of G.humans) if (h.state === 'active') { const p = h.pelvis.position, r = Math.hypot(p.x - cx, p.z - cz); if (r < R && p.y < 2.2 && r * m.w > 3.4) h.fall(); } };
  m.reset = () => { m.lv = 0; m.w = 0; b.angularVelocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1); mo.stop(); }; G.machines.push(m);
  makeButton(cx + 4.6, cz + 1, Math.PI / 2 - 0.2, 'SPIN', 'Slow / fast / insane / off', () => { m.lv = (m.lv + 1) % 4; toast('Centrifuge: ' + ['off', 'slow', 'fast', 'insane'][m.lv]); SFX.machine(new V3(cx, 0.5, cz)); }, 0x9b59ff);
  makeButton(cx + 4.6, cz + 2.3, Math.PI / 2 - 0.2, 'LOAD', 'Person on the disc', () => { const h = MC.subject(new V3(cx + 5, 0, cz + 4), 9), a = rand(0, 6.28); if (h) { h.resetAt(new V3(cx + Math.cos(a) * 1.9, y + 0.1, cz + Math.sin(a) * 1.9), rand(-3, 3)); h.mode = 'stay'; } }, 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- 6. wind fan, blowing towards -X
function makeFan(x, cz, len) {
  const M = ENV.mats, R = 2.1, cy = 2.35, dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 }), or = KT.std('metal', { color: 0xd8652a, roughness: 0.5, metalness: 0.25 }), g = kGroup(kMesh(new THREE.CylinderGeometry(R + 0.2, R + 0.35, 1.1, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8652a, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }), x, cy, cz, 0, 0, Math.PI / 2), kTorus(R + 0.2, 0.07, dk, x - 0.55, cy, cz, 0, Math.PI / 2, 0, 10, 60), kBox(1.1, 0.3, 4.4, 0.04, or, x, 0.15, cz));
  for (let r = 0.35; r < R + 0.2; r += 0.26) g.add(kTorus(r, 0.012, dk, x - 0.56, cy, cz, 0, Math.PI / 2, 0, 6, 48)); for (let i = 0; i < 8; i++) g.add(kCyl(0.018, 0.018, R * 2 + 0.3, dk, x - 0.55, cy, cz, i / 8 * Math.PI, 0, 0, 6)); for (const s of [-1, 1]) g.add(kBox(0.3, 1.4, 0.3, 0.03, or, x, 0.8, cz + s * 1.85)); MC.show(kModel('m:fan', () => g)); sBox(x + 0.05, cy, cz, 1.1, 2 * R + 0.6, 2 * R + 0.6, null, { surface: 'metal' });
  const rot = new THREE.Group(); rot.add(kMesh(new THREE.SphereGeometry(0.38, 24, 16), dk), kCyl(0.3, 0.38, 0.5, dk, 0.2, 0, 0, 0, 0, Math.PI / 2)); for (let i = 0; i < 6; i++) { const b = kBox(0.035, R - 0.35, 0.62, 0.012, M.steel, 0, (R + 0.35) / 2, 0, 0, 0.62, 0), w = new THREE.Group(); w.add(b); w.rotation.x = i / 6 * 6.283; rot.add(w); } const rm = MC.show(kBakeMesh(rot)); rm.position.set(x, cy, cz);
  for (const s of [-1, 1]) sBox(x - len / 2, 0.004, cz + s * 2.3, len, 0.008, 0.1, M.paint, { noPhys: true, cast: false });
  const mo = new Motor(new V3(x, cy, cz), { f: 62, lp: 420, nf: 620, noise: 1.3, gain: 0.55 }), m = { on: false, w: 0, a: 0, e: 0 };
  m.physicsStep = h => { if (m.w < 0.05) return; for (const b of Phys.world.bodies) { if (b.type !== CANNON.Body.DYNAMIC) continue; const p = b.position, d = x - p.x; if (d < 0.2 || d > len || Math.abs(p.z - cz) > 2.4 || p.y > 4.9) continue; const V = 21 * m.w * (1 - 0.62 * d / len), ud = b.ud || {}, light = ud.type === 'human' ? 1 : ud.type === 'player' ? 0.75 : clamp(Math.pow(14 / Math.max(0.3, b.mass), 0.6), 0.06, 5), dv = V + b.velocity.x; if (dv > 0) { b.wakeUp(); b.velocity.x -= dv * Math.min(0.5, 1.15 * light * h); if (light > 0.4) b.velocity.y += 2.2 * m.w * h; } } };
  m.update = dt => { MC.hop(m, dt, 0, m.on ? 1 : 0, 0.5); m.a += m.w * 26 * dt; rm.rotation.x = m.a; mo.set(m.w, 0); if (m.w > 0.2) { for (const h of G.humans) if (h.state === 'active') { const p = h.pelvis.position, d = x - p.x; if (d > 0 && d < len * 0.75 * m.w && Math.abs(p.z - cz) < 2.2) h.knock(dt * 9 * m.w, new V3(-1, 0, 0)); } m.e += dt * 34 * m.w; while (m.e > 1) { m.e--; FX.smokeP.emit(new V3(x - 0.7, cy + rand(-R, R), cz + rand(-R, R)), new V3(-rand(12, 20) * m.w, 0, 0), rand(0.5, 0.9), 0.03, 0.18, [0.8, 0.85, 0.9], [0.8, 0.85, 0.9], 0.1, 0.6, 0, false); } } };
  m.reset = () => { m.on = false; m.w = 0; mo.stop(); }; G.machines.push(m);
  makeButton(x - 3, cz + 4, Math.PI / 4 - 0.4, 'WIND', '75 km/h fan on / off', () => { m.on = !m.on; toast(m.on ? 'Fan starting' : 'Fan stopping'); }, 0x35c4e8); return m;
}

// ---------------------------------------------------------------- 7. human cannon, firing towards +X
function makeCannon(cx, cz, targetX) {
  const M = ENV.mats, el = 0.5, L = 3.9, py = 1.45, red = new THREE.MeshPhysicalMaterial({ color: 0xb3161c, roughness: 0.3, clearcoat: 0.7 }), gold = new THREE.MeshStandardMaterial({ color: 0xd0a040, roughness: 0.25, metalness: 1 }), wood = KT.std('walnut', { roughness: 0.6 }), dir = new V3(Math.cos(el), Math.sin(el), 0), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), dir), o = new V3(cx, py, cz);
  const tube = kGroup(kLathe([[0, -1.05], [0.3, -1.02], [0.56, -0.8], [0.68, -0.45], [0.7, 0.1], [0.62, 1.0], [0.56, 2.4], [0.55, 2.62], [0.64, 2.72], [0.66, 2.84], [0.6, 2.9], [0.5, 2.9]], red, 40), kMesh(new THREE.CylinderGeometry(0.5, 0.5, 3.0, 36, 1, true), new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.8, side: THREE.BackSide }), 0, 1.4, 0), kMesh(new THREE.CircleGeometry(0.5, 30), M.belt, 0, 0, 0, -Math.PI / 2)); for (const [y, r] of [[-0.45, 0.69], [0.12, 0.71], [1.0, 0.635], [2.35, 0.575], [2.86, 0.63]]) tube.add(kTorus(r, 0.035, gold, 0, y, 0, Math.PI / 2, 0, 0, 10, 48)); tube.add(kMesh(new THREE.SphereGeometry(0.16, 20, 14), gold, 0, -1.12, 0)); const barrel = MC.show(kBakeMesh(tube)); barrel.quaternion.copy(q); barrel.position.copy(o);
  const base = new THREE.Group(); for (const s of [-1, 1]) { const w = new THREE.Group(); w.add(kTorus(0.92, 0.07, wood, 0, 0, 0, 0, 0, 0, 12, 48), kTorus(0.985, 0.03, M.steel, 0, 0, 0, 0, 0, 0, 8, 48), kCyl(0.17, 0.17, 0.2, gold, 0, 0, 0, Math.PI / 2)); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; w.add(kCyl(0.035, 0.045, 0.82, wood, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, 0, 0, a - Math.PI / 2, 10)); } w.position.set(cx - 0.1, 1.0, cz + s * 0.98); base.add(w, kBox(2.6, 0.3, 0.2, 0.03, wood, cx - 0.5, 1.02, cz + s * 0.74, 0, 0, 0.32)); } base.add(kCyl(0.07, 0.07, 2.3, M.steel, cx - 0.1, 1.0, cz, Math.PI / 2)); MC.show(kModel('m:cannon', () => base)); sBox(cx - 0.2, 0.8, cz, 2.2, 1.6, 2.0, null, { surface: 'wood' });
  const muz = o.clone().addScaledVector(dir, 2.85), disp = makeDisplay(512, 256), draw = (v, b) => { const c = disp.ctx; c.fillStyle = '#100808'; c.fillRect(0, 0, 512, 256); c.textAlign = 'center'; c.fillStyle = '#ff6a5a'; c.font = '600 34px Bahnschrift, Segoe UI, Arial'; c.fillText('IMPACT SPEED', 256, 50); c.fillStyle = '#fff'; c.font = '700 96px Bahnschrift, Consolas, monospace'; c.fillText(Math.round(v * 3.6), 256, 150); c.fillStyle = '#b09a94'; c.font = '30px Bahnschrift, Segoe UI, Arial'; c.fillText(`km/h   |   best ${Math.round(b * 3.6)} km/h`, 256, 212); disp.tex.needsUpdate = true; }; draw(0, 0);
  const wall = sBox(targetX, 3.4, cz, 0.5, 6.8, 7, M.concrete, { tile: 2 }), tg = (() => { const { c, ctx } = makeCanvas(512); for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#f2ece0' : '#c2201c'; ctx.beginPath(); ctx.arc(256, 256, 252 - i * 42, 0, 7); ctx.fill(); } const t = texFrom(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; })(), tm = kMesh(new THREE.CircleGeometry(2.1, 48), new THREE.MeshStandardMaterial({ map: tg, roughness: 0.8 }), targetX - 0.262, 2.9, cz, 0, -Math.PI / 2, 0); G.scene.add(tm); tm.receiveShadow = true; const dm = kMesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshBasicMaterial({ map: disp.tex, color: new THREE.Color(1.6, 1.6, 1.6) }), targetX - 0.27, 5.9, cz, 0, -Math.PI / 2, 0); G.scene.add(dm);
  const m = { h: null, t: 0, best: 0, hot: 0, spd: 22 }; wall.body.addEventListener('collide', e => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 3 && G.time > m.hot) { m.hot = G.time + 0.6; m.best = Math.max(m.best, v); draw(v, m.best); } });
  const inTube = new Q4().setFromUnitVectors(new V3(0, 1, 0), dir);
  m.physicsStep = () => { const h = m.h; if (!h || h.removed) return; for (const b of MC.bodies(h)) { b.velocity.set(0, G.gravityOn ? 9.81 * Phys.h : 0, 0); b.angularVelocity.set(0, 0, 0); } };
  m.update = dt => { barrel.position.copy(o).addScaledVector(dir, -0.4 * Math.max(0, m.kick || 0)); m.kick = Math.max(0, (m.kick || 0) - dt * 1.6); if (!m.h) return; if (m.h.removed) { m.h = null; return; } m.t -= dt; const s = o.clone().addScaledVector(dir, -0.7).add(new V3(0, 0.62, 0)); if (Math.random() < dt * 60) FX.sparks(s, new V3(0, 1, 0), 2, 2.5);
    if (m.t <= 0) { const h = m.h; m.h = null; h.inMachine = false; m.kick = 1; for (const b of MC.bodies(h)) { b.collisionFilterMask = b._mask; b.velocity.set(dir.x * m.spd, dir.y * m.spd, rand(-0.2, 0.2)); } h.fall(); if (h.conscious) SFX.scream(h.center(), h.voice, true); SFX.explosion(muz, 0.7); FX.pointLight(muz, 0xffa050, 120, 0.4, 16); FX.ring(muz, dir, 1.6, 0.35, [3, 2, 1]); for (let i = 0; i < 26; i++) FX.smokeP.emit(muz.clone(), dir.clone().multiplyScalar(rand(2, 9)).add(new V3(rand(-1, 1), rand(-0.5, 1.2), rand(-1, 1))), rand(0.9, 2.2), rand(0.25, 0.5), rand(1.2, 2.4), [0.7, 0.68, 0.66], [0.62, 0.61, 0.6], 0.5, 2.2, -0.25, false); FX.sparks(muz, dir, 30, 12); FX.addShake(0.35 * clamp(1 - G.player.eyePos().distanceTo(muz) / 16, 0, 1)); } };
  m.reset = () => { if (m.h && !m.h.removed) { m.h.inMachine = false; for (const b of MC.bodies(m.h)) if (b._mask) b.collisionFilterMask = b._mask; } m.h = null; m.t = 0; m.best = 0; draw(0, 0); }; G.machines.push(m);
  makeButton(cx + 0.6, cz - 2.6, Math.PI, 'FIRE', 'Load the nearest person', () => { if (m.h) return; const h = MC.subject(new V3(cx - 2, 0, cz - 3), 9); if (!h) return; if (h.state === 'getup' || h.state === 'active') h.fall(); for (const b of MC.bodies(h)) { b._mask = b.collisionFilterMask; b.collisionFilterMask = 0; } MC.place(h, o.clone().addScaledVector(dir, 1.35), inTube); h.inMachine = true; m.h = h; m.t = 1.5; SFX.beep(o, 900, 0.1); toast(h.name + ' is in the cannon...'); }, 0xff3b2f);
  makeButton(cx - 0.6, cz - 2.6, Math.PI, 'POWER', 'Change the charge', () => { m.spd = m.spd === 22 ? 30 : m.spd === 30 ? 14 : 22; toast('Cannon power: ' + Math.round(m.spd * 3.6) + ' km/h'); }, 0xffb347);
  return m;
}

// ---------------------------------------------------------------- 8. wrecker: a six-tonne pendulum hammer that sweeps across a stage (along X)
function makeWrecker(cx, cz) {
  const M = ENV.mats, py = 12.6, L = 11.2, st = 0.5, hx = 1.1, hy = 0.75, hz = 1.3, T = 4.4, yel = KT.std('metal', { color: 0xe0a012, roughness: 0.5, metalness: 0.35 }), dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 }), chrome = new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.12, metalness: 1 });
  sBox(cx, st / 2, cz, 18, st, 5, M.plate, { tile: 1, surface: 'metal' }); for (const s of [-1, 1]) sBox(cx, st + 0.006, cz + s * 2.3, 18, 0.012, 0.25, M.hazard, { noPhys: true, cast: false });
  const f = new THREE.Group(), top = py + 0.5;
  for (const s of [-1, 1]) for (const lx of [-1, 1]) { const a = new V3(cx + lx * 4.2, 0, cz + s * 3.4), b = new V3(cx + lx * 0.5, top, cz + s * 3.1), mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()); const leg = kBox(0.5, len, 0.5, 0.05, yel, 0, 0, 0); leg.position.copy(mid); leg.quaternion.copy(q); f.add(leg); sBox(mid.x, mid.y, mid.z, 0.5, len, 0.5, null, { quat: q, surface: 'metal' }); f.add(kBox(1, 0.12, 1, 0.02, dk, a.x, 0.06, a.z)); }
  for (const s of [-1, 1]) f.add(kBox(6.6, 0.32, 0.32, 0.04, dk, cx, 3.2, cz + s * 3.32), kBox(3.2, 0.32, 0.32, 0.04, dk, cx, 8.4, cz + s * 3.2));
  f.add(kBox(1.6, 1.0, 7.4, 0.08, yel, cx, top + 0.3, cz), kBox(1.64, 0.18, 7.44, 0.02, M.hazard, cx, top - 0.2, cz), kCyl(0.36, 0.36, 6.4, chrome, cx, py, cz, Math.PI / 2, 0, 0, 24));
  MC.show(kModel('m:wrecker', () => f));
  // the pendulum, built hanging straight down from the pivot
  const g = new THREE.Group(); g.add(kBox(0.34, L - hy, 0.34, 0.04, dk, 0, -(L - hy) / 2, 0), kBox(0.9, 0.5, 0.9, 0.06, yel, 0, -0.1, 0));
  for (const s of [-1, 1]) g.add(kCyl(0.06, 0.06, L - 1.5, M.steel, 0, -(L - 1.5) / 2 - 0.3, s * 0.9, 0, 0, s * 0.08, 8));
  g.add(kBox(hx * 2, hy * 2, hz * 2, 0.12, dk, 0, -L, 0), kBox(hx * 2 + 0.04, 0.28, hz * 2 + 0.04, 0.03, M.hazard, 0, -L + 0.35, 0), kBox(hx * 2 + 0.04, 0.28, hz * 2 + 0.04, 0.03, M.hazard, 0, -L - 0.35, 0));
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) for (const sz of [-1, 1]) g.add(kMesh(new THREE.SphereGeometry(0.05, 8, 6), chrome, sx * (hx + 0.01), -L - 0.55 + i * 0.27, sz * (hz - 0.2)));
  const pend = MC.show(kBakeMesh(g)); pend.position.set(cx, py, cz);
  const b = MC.kin([new CANNON.Box(new CV3(hx, hy, hz))], cx, py - L, cz), snd = new Motor(new V3(cx, 3, cz), { f: 40, lp: 300, nf: 380, noise: 0.6, gain: 0.35 });
  const m = { on: false, A: 0, ph: 0, th: 0, w: 0, hits: new Map(), lastSign: 0 }, at = (th, out) => out.set(cx + Math.sin(th) * L, py - Math.cos(th) * L, cz), _p = new V3(), _q = new Q4(), _z = new V3(0, 0, 1);
  m.physicsStep = h => {
    m.A += clamp((m.on ? 1.08 : 0) - m.A, -0.18 * h, 0.18 * h); if (m.A < 1e-3 && !m.on) { m.A = 0; m.ph = 0; }
    const w = 2 * PI / T, th = m.A * Math.sin(m.ph), th2 = m.A * Math.sin(m.ph + w * h); m.ph += w * h; m.th = th; m.w = (th2 - th) / h;
    at(th, _p); b.position.set(_p.x, _p.y, _p.z); at(th2, _p); b.velocity.set((_p.x - b.position.x) / h, (_p.y - b.position.y) / h, 0); _q.setFromAxisAngle(_z, th); b.quaternion.set(_q.x, _q.y, _q.z, _q.w); b.angularVelocity.set(0, 0, m.w);
  };
  m.update = dt => {
    pend.rotation.z = m.th; const sp = Math.abs(m.w) * L; snd.set(Math.min(1, sp / 12), 0);
    const sg = Math.sign(m.th); if (sg && sg !== m.lastSign && sp > 6) SFX.whoosh(new V3(cx, 1.5, cz), 0.6, 0.7); if (sg) m.lastSign = sg;
    if (sp < 3) return; const inv = _q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert(), dir = new V3(Math.cos(m.th) * Math.sign(m.w), Math.sin(m.th) * Math.sign(m.w), 0);
    for (const hm of G.humans) { if (hm.removed || (m.hits.get(hm) || 0) > G.time) continue; for (const q of MC.bodies(hm)) { const l = new V3(q.position.x - b.position.x, q.position.y - b.position.y, q.position.z - b.position.z).applyQuaternion(inv); if (Math.abs(l.x) > hx + 0.25 || Math.abs(l.y) > hy + 0.25 || Math.abs(l.z) > hz + 0.25) continue; m.hits.set(hm, G.time + 0.8); hm.fall(); hm.hit(q.ud.part, Math.min(90, sp * 5), dir, 0, 'blunt'); if (hm.conscious && !hm.isDummy) SFX.scream(hm.center(), hm.voice, true); SFX.impact(toT(q.position), 1, 'body'); FX.addShake(0.3 * clamp(1 - G.player.eyePos().distanceTo(toT(q.position)) / 18, 0, 1)); if (hm.isDummy) Debris.burst('plastic', toT(q.position), 6, 0.15, 5); break; } }
    for (const p of G.props) { if (!p.alive) continue; const q = p.body.position, l = new V3(q.x - b.position.x, q.y - b.position.y, q.z - b.position.z).applyQuaternion(inv); if (Math.abs(l.x) > hx + 0.4 || Math.abs(l.y) > hy + 0.4 || Math.abs(l.z) > hz + 0.4) continue; if (p.explosive) p.detonate(0.01); else if (p.def.brk) p.shatter(dir.clone()); }
  };
  m.reset = () => { m.on = false; m.A = m.ph = m.th = m.w = 0; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1); at(0, _p); b.position.set(_p.x, _p.y, _p.z); pend.rotation.z = 0; snd.stop(); m.hits.clear(); };
  m.reset(); G.machines.push(m);
  signMesh(signTexture('8', 'WRECKER', 'Six-tonne pendulum hammer', '#ff7a1a'), 4.4, 1.1, cx, top + 1.5, cz + 0.1, 0);
  const bz = cz + 5.6, stand = (n, x) => new V3(x, st + 0.02, cz + rand(-0.3, 0.3));
  makeButton(cx - 5, bz, 0, 'SWING', 'Hammer on / off', () => { m.on = !m.on; toast(m.on ? 'Wrecker swinging - stay off the stage' : 'Wrecker slowing down'); SFX.machine(new V3(cx, 3, cz)); }, 0xff3b2f);
  makeButton(cx - 3.8, bz, 0, 'LOAD', 'One person on the stage', () => { const h = MC.subject(new V3(cx - 4, 0, cz + 7), 9); if (h) { h.resetAt(stand(0, cx + rand(-0.4, 0.4)), rand(0, 6.28)); h.mode = 'stay'; } }, 0x2d9cff);
  makeButton(cx - 2.6, bz, 0, 'LINE UP', 'Three people in its path', () => { for (const x of [-5, 0, 5]) { if (G.humans.length >= G.settings.maxHumans) { toast('Subject limit reached - change it in Settings', 'warn'); break; } const h = new Human({ variant: Math.random() < 0.5 ? 'male' : 'female', position: stand(0, cx + x), yaw: rand(0, 6.28), mode: 'stay' }); pushUndo(h.name, () => h.remove()); } }, 0xffb347);
  return m;
}

// ---------------------------------------------------------------- 9. drop tower: up 15 m, then free fall, and the platform stops dead
function makeDropTower(cx, cz) {
  const M = ENV.mats, top = 15.2, y0 = 0.35, R = 1.6, blue = KT.std('metal', { color: 0x2c5f94, roughness: 0.5, metalness: 0.3 }), dk = KT.std('metal', { color: 0x3a4047, roughness: 0.45, metalness: 0.75 }), H = top + 2.6;
  const f = new THREE.Group(); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = cx + sx * (R + 0.55), z = cz + sz * (R + 0.55); f.add(kBox(0.36, H, 0.36, 0.04, blue, x, H / 2, z)); sBox(x, H / 2, z, 0.36, H, 0.36, null, { surface: 'metal' }); for (let y = 2.4; y < H - 0.5; y += 2.4) f.add(kBox(0.1, 0.1, 2 * R + 1.1, 0.01, dk, x, y, cz, 0, 0, 0), kBox(2 * R + 1.1, 0.1, 0.1, 0.01, dk, cx, y + 1.2, z)); f.add(kBox(0.8, 0.12, 0.8, 0.02, dk, x, 0.06, z)); }
  f.add(kBox(2 * R + 1.6, 1.2, 2 * R + 1.6, 0.08, blue, cx, H + 0.5, cz), kBox(2 * R + 1.64, 0.2, 2 * R + 1.64, 0.02, M.hazard, cx, H - 0.05, cz)); for (let i = 0; i < 4; i++) f.add(kCyl(0.06, 0.06, H - 0.6, M.steel, cx + (i % 2 ? 1 : -1) * (R + 0.3), H / 2, cz + (i < 2 ? -1 : 1) * 0.6, 0, 0, 0, 8));
  sBox(cx, 0.05, cz, 2 * R + 1.6, 0.1, 2 * R + 1.6, dk, { surface: 'metal' }); MC.show(kModel('m:drop', () => f));
  const pg = new THREE.Group(); pg.add(kBox(2 * R, 0.24, 2 * R, 0.04, M.plate), kBox(2 * R + 0.04, 0.08, 2 * R + 0.04, 0.01, M.hazard, 0, -0.09, 0)); for (const [w, d, x, z] of [[2 * R, 0.12, 0, R - 0.06], [2 * R, 0.12, 0, -R + 0.06], [0.12, 2 * R, R - 0.06, 0], [0.12, 2 * R, -R + 0.06, 0]]) pg.add(kBox(w, 0.22, d, 0.02, M.yellow, x, 0.2, z)); const pm = MC.show(kBakeMesh(pg));
  const b = MC.kin([new CANNON.Box(new CV3(R, 0.12, R)), ...[[R, 0.11, 0.06, 0, R - 0.06], [R, 0.11, 0.06, 0, -R + 0.06], [0.06, 0.11, R, R - 0.06, 0], [0.06, 0.11, R, -R + 0.06, 0]].map(([a, c, d, x, z]) => ({ shape: new CANNON.Box(new CV3(a, c, d)), off: new CV3(x, 0.2, z) }))], cx, y0, cz), snd = new Motor(new V3(cx, 4, cz), { f: 70, lp: 500, nf: 700, gain: 0.3 });
  const lampM = new THREE.MeshBasicMaterial({ color: 0x002010 }), lamp = MC.show(kCyl(0.14, 0.16, 0.24, lampM, cx, H + 1.25, cz), false);
  const m = { st: 'idle', t: 0, y: y0, v: 0, brakes: false };
  m.physicsStep = h => {
    let v = 0; if (m.st === 'up') { v = m.y < top - 1 ? 2.4 : 0.8; if (m.y >= top) { m.y = top; v = 0; m.st = 'hold'; m.t = 0; SFX.beep(new V3(cx, top, cz), 600, 0.25); } }
    else if (m.st === 'fall') { v = m.v - 9.81 * h; if (m.brakes && m.y < 5) v = Math.min(-1.2, v + 22 * h); if (m.y + v * h <= y0) { const sp = -v; m.y = y0; v = 0; m.st = 'idle'; m.t = 0; SFX.impact(new V3(cx, 0.6, cz), Math.min(1, sp / 12), 'metal'); if (sp > 6) { SFX.clang(new V3(cx, 0.6, cz), 'metal'); FX.addShake(0.5 * clamp(1 - G.player.eyePos().distanceTo(new V3(cx, 1, cz)) / 20, 0, 1)); FX.sparks(new V3(cx, 0.4, cz), new V3(0, 1, 0), 30, 6); m.slam(sp); } } }
    m.y += v * h; m.v = v; b.velocity.set(0, v, 0); b.position.set(cx, m.y - v * h, cz);
  };
  // the stop at the bottom: everyone riding lands on their legs at that speed
  m.slam = sp => { for (const hm of G.humans) { const p = hm.pelvis.position; if (hm.removed || Math.abs(p.x - cx) > R + 0.3 || Math.abs(p.z - cz) > R + 0.3 || p.y > y0 + 3) continue; const k = sp / 17; hm.fall(); for (const n of ['footL', 'footR', 'shinL', 'shinR']) hm.damage(n, 95 * k, 'impact'); for (const n of ['thighL', 'thighR', 'pelvis']) hm.damage(n, 70 * k, 'impact'); hm.damage('chest', 30 * k, 'impact'); if (k > 0.75 && !hm.isDummy) hm.consciousness -= 60 * k; if (hm.isDummy) Debris.burst('plastic', hm.center(), 10, 0.2, 4); SFX.impact(hm.center(), 1, 'body'); } };
  m.update = dt => { m.t += dt; MC.mat(b, pm); snd.set(m.st === 'up' ? 1 : 0, 0); if (m.st === 'fall' && !m.screamed) { m.screamed = true; for (const hm of G.humans) { const p = hm.pelvis.position; if (!hm.removed && !hm.isDummy && hm.conscious && Math.abs(p.x - cx) < R + 0.3 && Math.abs(p.z - cz) < R + 0.3 && p.y > 5) SFX.scream(hm.center(), hm.voice, true); } } if (m.st !== 'fall') m.screamed = false; const on = m.st !== 'idle'; lampM.color.setRGB(...(m.st === 'hold' ? ((G.time * 4) % 1 < 0.5 ? [8, 0.6, 0.3] : [0.4, 0.05, 0.02]) : on ? [0.4, 6, 1.2] : [0.02, 0.3, 0.08])); if (m.st === 'hold' && m.t > 2.2) { m.st = 'fall'; m.v = 0; SFX.whoosh(new V3(cx, top, cz), 0.9, 0.9); } };
  m.reset = () => { m.st = 'idle'; m.y = y0; m.v = 0; m.t = 0; b.velocity.set(0, 0, 0); b.position.set(cx, y0, cz); MC.mat(b, pm); snd.stop(); };
  m.reset(); G.machines.push(m);
  signMesh(signTexture('9', 'DROP TOWER', '15 metres of free fall', '#4aa3ff'), 3.8, 0.95, cx, H + 0.5, cz + R + 0.82, 0);
  const bx = cx + R + 2.4;
  makeButton(bx, cz + 1.2, -Math.PI / 2, 'RIDE', 'Up, wait, drop', () => { if (m.st !== 'idle') { toast('The ride is already running'); return; } m.st = 'up'; m.t = 0; SFX.machine(new V3(cx, 1, cz)); toast(m.brakes ? 'Going up - brakes are ON' : 'Going up - no brakes!'); }, 0xff3b2f);
  makeButton(bx, cz, -Math.PI / 2, 'LOAD', 'Two people on the platform', () => { if (m.st !== 'idle') { toast('Wait until the platform is down'); return; } const used = new Set(); for (const s of [-1, 1]) { const h = MC.subject(new V3(bx + 2, 0, cz + s * 2), 9, used); if (h) { used.add(h); h.resetAt(new V3(cx + s * 0.6, y0 + 0.14, cz + rand(-0.5, 0.5)), rand(0, 6.28)); h.mode = 'stay'; } } }, 0x2d9cff);
  makeButton(bx, cz - 1.2, -Math.PI / 2, 'BRAKES', 'Soft stop on / off', () => { m.brakes = !m.brakes; toast(m.brakes ? 'Brakes ON: it slows down before the bottom' : 'Brakes OFF: it stops dead at the bottom'); }, 0x39c06a);
  return m;
}

// ---------------------------------------------------------------- 10. steamroller: back and forth along a track; whoever lies there is rolled flat
function makeRoller(x0, x1, cz) {
  const M = ENV.mats, R = 1.0, W = 2.7, yel = KT.std('metal', { color: 0xe0a012, roughness: 0.5, metalness: 0.35 }), dk = KT.std('metal', { color: 0x30353b, roughness: 0.4, metalness: 0.8 }), mid = (x0 + x1) / 2, Lt = x1 - x0;
  sBox(mid, 0.01, cz, Lt + 3, 0.02, W + 1.4, KT.std('asphalt', { color: 0x9a9a9a }), { tile: 2, noPhys: true, cast: false }); for (const s of [-1, 1]) sBox(mid, 0.022, cz + s * (W / 2 + 0.5), Lt + 3, 0.004, 0.16, M.yellow, { noPhys: true, cast: false });
  for (const x of [x0 - 1.4, x1 + 1.4]) sBox(x, 0.35, cz, 0.5, 0.7, W + 1.4, M.hazard, { tile: 1, surface: 'metal' });
  const g = new THREE.Group(), drum = new THREE.Group(); drum.add(kCyl(R, R, W, dk, 0, 0, 0, Math.PI / 2, 0, 0, 40)); for (let i = 0; i < 12; i++) drum.add(kBox(0.04, 0.02, W + 0.02, 0.005, M.steel, Math.cos(i / 12 * 6.283) * (R + 0.005), Math.sin(i / 12 * 6.283) * (R + 0.005), 0, 0, 0, i / 12 * 6.283 + Math.PI / 2)); for (const s of [-1, 1]) drum.add(kCyl(0.45, 0.45, 0.06, yel, 0, 0, s * (W / 2 + 0.03), Math.PI / 2, 0, 0, 24));
  const body = kGroup(kBox(0.25, 1.5, W + 0.6, 0.04, yel, 0, 0.8, 0), kBox(3.0, 1.2, W + 0.2, 0.1, yel, -2.0, 1.4, 0), kBox(1.6, 1.4, 1.6, 0.06, dk, -2.4, 2.7, 0), kBox(1.64, 0.1, 1.64, 0.02, yel, -2.4, 3.45, 0), kCyl(0.09, 0.09, 1.2, dk, -1.2, 2.6, 0.8), kBox(0.02, 0.9, 1.2, 0.005, new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.05, metalness: 0.3 }), -1.59, 2.75, 0), kBox(3.04, 0.18, W + 0.24, 0.02, M.hazard, -2.0, 0.9, 0)); for (const s of [-1, 1]) body.add(kBox(0.2, 1.6, 0.2, 0.03, yel, 0, 0.6, s * (W / 2 + 0.2)), kCyl(0.55, 0.55, 0.4, M.belt, -2.9, 0.55 - 0.0, s * (W / 2 - 0.1), Math.PI / 2, 0, 0, 24));
  g.add(body); const gm = MC.show(g); const dm = MC.show(drum);
  const kb = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: ~GROUP.HUMAN, allowSleep: false }); kb.addShape(new CANNON.Box(new CV3(R * 0.85, R * 0.85, W / 2))); kb.addShape(new CANNON.Box(new CV3(1.5, 1.2, W / 2 + 0.1)), new CV3(-2.0, 1.4, 0)); kb.ud = { type: 'static', surface: 'metal' }; Phys.world.addBody(kb); // passes through people (they are rolled flat by hand below), pushes everything else
  const snd = new Motor(new V3(mid, 1, cz), { f: 34, lp: 260, nf: 320, noise: 0.8, gain: 0.45 }), m = { on: false, x: x0, dir: 1, w: 0, a: 0, done: new Set() };
  m.physicsStep = h => { const v = 2.2 * m.w * m.dir; m.x += v * h; if (m.x > x1) { m.x = x1; m.dir = -1; } if (m.x < x0) { m.x = x0; m.dir = 1; } kb.position.set(m.x - v * h, R, cz); kb.velocity.set(v, 0, 0); const q = new Q4().setFromAxisAngle(new V3(0, 1, 0), m.dir > 0 ? 0 : Math.PI); kb.quaternion.set(q.x, q.y, q.z, q.w); };
  const under = p => Math.abs(p.x - m.x) < R * 0.75 && Math.abs(p.z - cz) < W / 2 + 0.05 && p.y < 0.75;
  m.update = dt => {
    MC.hop(m, dt, 0, m.on ? 1 : 0, 0.6); m.a -= 2.2 * m.w * m.dir / R * dt; snd.set(m.w, 0);
    gm.position.set(m.x, R - 0.05, cz); gm.rotation.y = m.dir > 0 ? 0 : Math.PI; dm.position.set(m.x, R, cz); dm.rotation.z = m.a;
    if (m.w < 0.1) return;
    for (const hm of G.humans.slice()) {
      const bs = MC.bodies(hm), in_ = bs.filter(q => under(q.position)); if (!in_.length) continue;
      for (const q of in_) { if (q.position.y > 0.1) q.position.y = 0.1; if (q.velocity.y > 0) q.velocity.y = 0; q.velocity.x *= 0.5; q.velocity.z *= 0.5; }
      if (!hm.isDummy && hm.conscious && !m.done.has(hm)) { hm.pain = 100; SFX.scream(hm.center(), hm.voice, true); }
      hm.fall(); for (const q of in_) hm.damage(q.ud.part, 60 * dt * 10, 'impact');
      if ((in_.some(q => q.ud.part === 'chest' || q.ud.part === 'pelvis' || q.ud.part === 'head')) && !m.done.has(hm)) { m.done.add(hm); MC.kill(hm, 'Rolled flat'); }
      MC.flatten(hm, p => under(p), hm.isDummy ? 0.55 : 0.32);
      if (MC.wet(hm) && Math.random() < dt * 8) { const p = toT(in_[0].position); Wounds.gush(new V3(p.x, 0.08, p.z), new V3(-m.dir, 0.15, rand(-1, 1)).normalize(), 0.8, hm); MC.pool(new V3(p.x, 0, p.z), 2, 0.4, 160); }
      if (hm.isDummy && Math.random() < dt * 6) Debris.burst('plastic', toT(in_[0].position), 3, 0.08, 3);
    }
    for (const p of G.props.slice()) { const q = p.body.position; if (!p.alive || !under(q)) continue; if (p.explosive) p.detonate(0.01); else if (p.def.brk) p.shatter(new V3(0, 0.4, 0)); else if (!p.def.hard && p.squash) p.squash(0.12, 0); }
  };
  m.reset = () => { m.on = false; m.w = 0; m.x = x0; m.dir = 1; kb.velocity.set(0, 0, 0); kb.position.set(x0, R, cz); snd.stop(); m.done.clear(); gm.position.set(x0, R - 0.05, cz); dm.position.set(x0, R, cz); };
  m.reset(); G.machines.push(m);
  signMesh(signTexture('10', 'STEAMROLLER', '12 tonnes, back and forth', '#ffcc33'), 4, 1, mid, 3.2, cz - W / 2 - 1.6, 0);
  const bx = x0 + 2, bz = cz + W / 2 + 2.4;
  makeButton(bx, bz, 0, 'ROLL', 'Roller on / off', () => { m.on = !m.on; toast(m.on ? 'Steamroller rolling' : 'Steamroller stopping'); SFX.machine(new V3(m.x, 1, cz)); }, 0xff3b2f);
  makeButton(bx + 1.2, bz, 0, 'LOAD', 'Lay a person across the track', () => { const h = MC.subject(new V3(bx + 2, 0, bz + 2), 9); if (!h) return; const x = clamp(m.x + m.dir * 7 + rand(-1, 1), x0 + 2, x1 - 2); MC.place(h, new V3(x, 0.24, cz), new Q4().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))); h.setState(h.isDummy ? 'dummy' : 'fallen'); h.strapped = G.time + 40; }, 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- the new wings: overhead crane, stacked goods, signs
function factoryExtras(W, D, H, grey, rust, M) {
  const y = H - 3.6, wood = KT.std('wood', { color: 0x9a7f63 }), crate = KT.std('wood', { color: 0xb08a5e }), drumR = KT.std('metal', { color: 0x9c2a22, roughness: 0.5, metalness: 0.4 }), drumB = KT.std('metal', { color: 0x2a4f8a, roughness: 0.5, metalness: 0.4 });
  // crane runway along both long walls, with a bridge and a hoist hanging over each wing
  for (const s of [-1, 1]) { sBox(0, y, s * (D / 2 - 2.4), W - 4, 0.7, 0.5, M.yellow, { noPhys: true }); for (let x = -W / 2 + 4; x < W / 2 - 3; x += 8.5) sBox(x, y - 0.55, s * (D / 2 - 2.4), 0.3, 0.4, 0.3, grey, { noPhys: true }); }
  for (const bx of [-52, 54, -82, 86]) { sBox(bx, y + 0.65, 0, 1.2, 1.1, D - 4.6, M.yellow, { noPhys: true }); sBox(bx, y + 0.65, 0, 1.24, 0.22, D - 4.56, M.hazard, { noPhys: true }); const hz = bx < 0 ? 5 : 2; sBox(bx, y - 0.2, hz, 1.8, 1.2, 1.4, grey, { noPhys: true }); MC.show(kGroup(kCyl(0.04, 0.04, 5, M.steel, bx - 0.3, y - 3.3, hz, 0, 0, 0, 6), kCyl(0.04, 0.04, 5, M.steel, bx + 0.3, y - 3.3, hz, 0, 0, 0, 6), kBox(0.9, 0.5, 0.4, 0.05, M.yellow, bx, y - 5.9, hz), kTorus(0.32, 0.07, rust, bx, y - 6.5, hz, 0, 0, 0, 10, 24))); }
  // stacks of crates and drums against the walls
  const stack = (x, z, n, rot) => { for (let i = 0; i < n; i++) { const k = hash2(x, z, i), s = 1.0 + k * 0.3, yy = Math.floor(i / 3) * 1.2; sBox(x + (i % 3) * 1.4 * Math.cos(rot), yy + s / 2, z + (i % 3) * 1.4 * Math.sin(rot), s, s, s, crate, { tile: 1, surface: 'wood' }); } };
  const ex = W / 2 - 4, ez = D / 2 - 2.8; stack(-ex, -ez, 7, 0); stack(-ex, ez - 1, 6, 0); stack(ex - 3, ez - 1, 8, Math.PI); stack(30, ez, 5, 0); stack(-20, -ez, 6, 0);
  const drums = []; for (const [x0, z0] of [[-60, ez], [ex - 2, -ez], [70, ez], [10, -ez]]) for (let i = 0; i < 6; i++) { const x = x0 + (i % 3) * 0.7, z = z0 + Math.floor(i / 3) * 0.7; drums.push([x, z, i]); sBox(x, 0.45, z, 0.6, 0.9, 0.6, null, { surface: 'metal' }); }
  for (const [x, z, i] of drums) MC.show(kCyl(0.3, 0.3, 0.9, i % 2 ? drumR : drumB, x, 0.45, z, 0, 0, 0, 20));
  // pallets
  for (const [x, z] of [[-70, -ez], [60, ez - 2], [-30, ez], [40, -ez]]) { sBox(x, 0.08, z, 1.2, 0.16, 1.0, wood, { tile: 1, surface: 'wood' }); sBox(x, 0.6, z, 1.1, 0.9, 0.9, new THREE.MeshStandardMaterial({ map: TEX.cardboard, color: 0xe0c4a0, roughness: 0.9 }), { tile: 1, surface: 'cardboard' }); }
  signMesh(signTexture('W', 'WEST WING', 'Wrecker - Drop tower - Launcher', '#ff7a1a'), 8, 2, -W / 2 + 0.7, 9, 0, Math.PI / 2);
  signMesh(signTexture('E', 'EAST WING', 'Steamroller - Boulder ramp - Tumbler', '#ffcc33'), 8, 2, W / 2 - 0.7, 9, 0, -Math.PI / 2);
}

// ---------------------------------------------------------------- shared bits for the outer ring
function mcPeople(n, at, f) { const out = []; for (let i = 0; i < n; i++) { if (G.humans.length >= G.settings.maxHumans) { toast('Subject limit reached - change it in Settings', 'warn'); break; } const p = at(i), h = new Human({ variant: Math.random() < 0.5 ? 'male' : 'female', position: p, yaw: f ? f(i) : rand(0, 6.28), mode: 'stay' }); pushUndo(h.name, () => h.remove()); out.push(h); } return out; }
function mcMat(c, r, m) { return KT.std('metal', { color: c, roughness: r === undefined ? 0.5 : r, metalness: m === undefined ? 0.35 : m }); }

// ---------------------------------------------------------------- 11. launcher: a steel plate in the floor that fires straight up
function makeLauncher(cx, cz) {
  const M = ENV.mats, S = 1.6, y0 = 0.15, red = mcMat(0xb3261e), dk = mcMat(0x30353b, 0.4, 0.8);
  for (const [x, z, w, d] of [[0, S + 1.1, 2 * S + 4.4, 2.2], [0, -S - 1.1, 2 * S + 4.4, 2.2], [S + 1.1, 0, 2.2, 2 * S], [-S - 1.1, 0, 2.2, 2 * S]]) sBox(cx + x, 0.15, cz + z, w, 0.3, d, M.plate, { tile: 1, surface: 'metal' });
  sBox(cx, -0.5, cz, 2 * S, 0.2, 2 * S, dk, { noPhys: true }); for (const s of [-1, 1]) { sBox(cx, 0.31, cz + s * (S + 0.12), 2 * S + 0.24, 0.012, 0.16, M.hazard, { noPhys: true, cast: false }); sBox(cx + s * (S + 0.12), 0.31, cz, 0.16, 0.012, 2 * S, M.hazard, { noPhys: true, cast: false }); }
  const pg = kGroup(kBox(2 * S - 0.1, 0.3, 2 * S - 0.1, 0.03, red), kBox(2 * S - 0.3, 0.02, 2 * S - 0.3, 0.005, M.plate, 0, 0.16, 0)); for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pg.add(kCyl(0.14, 0.14, 1.8, M.steel, a * 0.9, -1.0, c * 0.9)); const pm = MC.show(kBakeMesh(pg));
  const b = MC.kin([new CANNON.Box(new CV3(S - 0.05, 0.15, S - 0.05))], cx, y0, cz), m = { st: 'idle', y: y0, pow: 14 };
  m.physicsStep = h => { let v = 0; if (m.st === 'up') { v = m.pow; if (m.y >= y0 + 1.3) { m.st = 'down'; v = 0; } } else if (m.st === 'down') { v = -0.9; if (m.y <= y0) { m.y = y0; v = 0; m.st = 'idle'; } } m.y += v * h; b.velocity.set(0, v, 0); b.position.set(cx, m.y - v * h, cz); };
  m.update = () => { MC.mat(b, pm); };
  m.reset = () => { m.st = 'idle'; m.y = y0; b.velocity.set(0, 0, 0); b.position.set(cx, y0, cz); MC.mat(b, pm); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('11', 'LAUNCHER', 'Straight up to the roof', '#ff4b3a'), 3.6, 0.9, cx, 3.2, cz - S - 2.4, 0);
  const bz = cz + S + 3;
  makeButton(cx - 1.2, bz, 0, 'LAUNCH', 'Fire the plate', () => { if (m.st !== 'idle') return; m.st = 'up'; SFX.explosion(new V3(cx, 0.5, cz), 0.35); SFX.whoosh(new V3(cx, 1, cz), 0.8, 0.8); FX.addShake(0.25 * clamp(1 - G.player.eyePos().distanceTo(new V3(cx, 1, cz)) / 16, 0, 1)); for (let i = 0; i < 16; i++) FX.smokeP.emit(new V3(cx + rand(-S, S), 0.3, cz + rand(-S, S)), new V3(rand(-2, 2), rand(0.5, 2), rand(-2, 2)), rand(0.8, 1.6), 0.3, 1.2, [0.6, 0.58, 0.55], [0.5, 0.5, 0.5], 0.5, 1.5, -0.2, false); }, 0xff3b2f);
  makeButton(cx, bz, 0, 'LOAD', 'Two people on the plate', () => { if (m.st !== 'idle') return; mcPeople(2, i => new V3(cx + (i ? 0.6 : -0.6), y0 + 0.17, cz + rand(-0.5, 0.5))); }, 0x2d9cff);
  makeButton(cx + 1.2, bz, 0, 'POWER', 'Low / high / roof', () => { m.pow = m.pow === 14 ? 20 : m.pow === 20 ? 9 : 14; toast('Launcher: ' + (m.pow === 9 ? 'low' : m.pow === 14 ? 'high' : 'to the roof')); }, 0xffb347);
  return m;
}

// ---------------------------------------------------------------- 12. sweeper: a turntable with a padded bar at knee height (and one at head height)
function makeSweeper(cx, cz) {
  const M = ENV.mats, R = 7, top = 0.3, blue = mcMat(0x2c5f94), red = mcMat(0xc0392b, 0.6, 0.1), foam = mcMat(0xf1c40f, 0.8, 0);
  MC.show(kModel('m:sweepbase', () => kGroup(kCyl(R, R + 0.2, top, M.plate, cx, top / 2, cz, 0, 0, 0, 64), kTorus(R, 0.08, foam, cx, top, cz, Math.PI / 2, 0, 0, 10, 72), kCyl(0.7, 0.8, 2.4, blue, cx, top + 1.2, cz, 0, 0, 0, 24))));
  { const c = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 }); c.addShape(new CANNON.Cylinder(R, R + 0.2, top, 24)); c.position.set(cx, top / 2, cz); c.ud = { type: 'static', surface: 'metal' }; Phys.world.addBody(c); sBox(cx, top + 1.2, cz, 1.2, 2.4, 1.2, null, { surface: 'metal' }); }
  const L = R - 0.4, lo = MC.show(kBakeMesh(kGroup(kBox(2 * L, 0.36, 0.36, 0.1, red), kBox(1.6, 0.6, 0.6, 0.05, blue)))), hi = MC.show(kBakeMesh(kGroup(kBox(0.3, 0.3, 2 * L, 0.1, foam), kBox(0.5, 0.5, 1.6, 0.05, blue))));
  const bl = MC.kin([new CANNON.Box(new CV3(L, 0.18, 0.18))], cx, top + 0.45, cz), bh = MC.kin([new CANNON.Box(new CV3(0.15, 0.15, L))], cx, top + 1.65, cz), snd = new Motor(new V3(cx, 1, cz), { f: 55, lp: 420, nf: 500, gain: 0.3 });
  const m = { lv: 0, w: 0, a: 0, high: false }, SP = [0, 1.1, 2.0, 3.2], q = new Q4(), up = new V3(0, 1, 0);
  m.physicsStep = h => { m.a += m.w * h; q.setFromAxisAngle(up, m.a); for (const b of [bl, bh]) { b.quaternion.set(q.x, q.y, q.z, q.w); b.angularVelocity.set(0, m.w, 0); } bl.position.set(cx, top + 0.45, cz); bh.position.set(cx, top + 1.65, cz); };
  m.update = dt => { const t = SP[m.lv]; m.w += clamp(t - m.w, -1.2 * dt, 1.2 * dt); MC.mat(bl, lo); MC.mat(bh, hi); hi.visible = m.high; bh.collisionFilterMask = m.high ? -1 : 0; snd.set(m.w / 3.2, 0); };
  m.reset = () => { m.lv = 0; m.w = 0; m.high = false; bh.collisionFilterMask = 0; hi.visible = false; snd.stop(); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('12', 'SWEEPER', 'Jump it or go down', '#f1c40f'), 3.6, 0.9, cx, 3.6, cz - R - 1.2, 0);
  const bx = cx + R + 2;
  makeButton(bx, cz - 1.2, -Math.PI / 2, 'SPIN', 'Off / slow / fast / insane', () => { m.lv = (m.lv + 1) % 4; toast('Sweeper: ' + ['off', 'slow', 'fast', 'insane'][m.lv]); SFX.machine(new V3(cx, 1, cz)); }, 0xff3b2f);
  makeButton(bx, cz, -Math.PI / 2, 'HIGH BAR', 'Second bar at head height', () => { m.high = !m.high; toast(m.high ? 'Head-height bar on' : 'Head-height bar off'); }, 0xffb347);
  makeButton(bx, cz + 1.2, -Math.PI / 2, 'LOAD', 'Four people on the turntable', () => mcPeople(4, i => { const a = i / 4 * 6.283 + 0.4, r = rand(3, 5.5); return new V3(cx + Math.cos(a) * r, top + 0.02, cz + Math.sin(a) * r); }), 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- 13. piston wall: steel rams punch out of a wall across a lane
function makePistons(x0, x1, cz) {
  const M = ENV.mats, wz = cz + 3.2, dk = mcMat(0x3a4047, 0.45, 0.75), yel = mcMat(0xe0a012), mid = (x0 + x1) / 2, L = x1 - x0, n = Math.floor(L / 4.2), reach = 2.7;
  sBox(mid, 2, wz + 0.3, L + 2, 4, 0.6, M.concrete, { tile: 2 }); for (const s of [-1, 1]) sBox(mid, 0.01, cz + s * 3, L + 2, 0.01, 0.14, M.yellow, { noPhys: true, cast: false }); for (let x = x0; x < x1; x += 1.4) sBox(x, 0.008, cz - 2.6, 0.7, 0.01, 0.5, M.hazard, { noPhys: true, cast: false });
  const P = []; for (let i = 0; i < n; i++) { const x = x0 + 1.2 + i * (L - 2.4) / Math.max(1, n - 1); MC.show(kGroup(kBox(1.6, 2.2, 0.5, 0.05, yel, x, 1.2, wz - 0.1), kBox(1.64, 0.2, 0.54, 0.02, M.hazard, x, 2.2, wz - 0.1))); const head = MC.show(kBakeMesh(kGroup(kBox(1.2, 1.6, 0.4, 0.06, dk), kBox(1.24, 0.12, 0.44, 0.01, M.hazard, 0, 0.6, 0)))), rod = MC.show(kCyl(0.16, 0.16, 1, M.steel, 0, 0, 0, Math.PI / 2, 0, 0, 16)); const b = MC.kin([new CANNON.Box(new CV3(0.6, 0.8, 0.2))], x, 1.05, wz - 0.55); P.push({ x, b, head, rod, ext: 0, st: 'idle', t: 0, next: i * 0.5 }); }
  const m = { on: false, t: 0 };
  m.physicsStep = h => { m.t += h; for (const p of P) { let v = 0; if (p.st === 'idle' && m.on && m.t >= p.next) { p.st = 'out'; SFX.whoosh(new V3(p.x, 1, wz), 0.5, 0.6); } if (p.st === 'out') { v = 10; if (p.ext >= 1) { p.ext = 1; p.st = 'hold'; p.t = 0; v = 0; SFX.impact(new V3(p.x, 1, wz - reach), 0.6, 'metal'); } } else if (p.st === 'hold') { p.t += h; if (p.t > 0.3) p.st = 'in'; } else if (p.st === 'in') { v = -1.5; if (p.ext <= 0) { p.ext = 0; p.st = 'idle'; v = 0; p.next = m.t + 2.6 + rand(0, 1.2); } } p.ext = clamp(p.ext + v * h / reach, 0, 1); const z = wz - 0.55 - p.ext * reach; p.b.position.set(p.x, 1.05, z + v * h); p.b.velocity.set(0, 0, -v); } };
  m.update = () => { for (const p of P) { MC.mat(p.b, p.head); const zb = p.b.position.z, len = Math.max(0.05, wz - 0.3 - zb); p.rod.position.set(p.x, 1.05, zb + len / 2); p.rod.scale.y = len; } };
  m.reset = () => { m.on = false; m.t = 0; P.forEach((p, i) => { p.st = 'idle'; p.ext = 0; p.next = i * 0.5; p.b.velocity.set(0, 0, 0); p.b.position.set(p.x, 1.05, wz - 0.55); }); m.update(); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('13', 'PISTON WALL', 'Stand in the lane at your own risk', '#e0a012'), 4, 1, mid, 4.6, wz - 0.02, 0);
  makeButton(x0 - 2.2, cz - 1, Math.PI / 2, 'PUNCH', 'Pistons on / off', () => { m.on = !m.on; if (m.on) { m.t = 0; P.forEach((p, i) => { p.next = i * 0.5; }); } toast(m.on ? 'Piston wall running' : 'Piston wall stopping'); }, 0xff3b2f);
  makeButton(x0 - 2.2, cz + 0.2, Math.PI / 2, 'LOAD', 'People along the lane', () => mcPeople(Math.min(4, P.length), i => new V3(P[Math.floor(i * P.length / Math.min(4, P.length))].x, 0.02, cz + 1.3), () => Math.PI), 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- 14. tumble drum: a giant turning drum with paddles inside
function makeTumbler(cx, cz) {
  const M = ENV.mats, R = 3, Lz = 4.6, cy = R + 0.7, N = 20, dk = mcMat(0x30353b, 0.4, 0.8), grn = mcMat(0x2e8b57, 0.45, 0.4), yel = mcMat(0xe0a012);
  const f = new THREE.Group(); for (const s of [-1, 1]) { const z = cz + s * (Lz / 2 + 0.6); f.add(kBox(0.4, cy + 0.6, 0.4, 0.04, grn, cx - R + 0.6, (cy + 0.6) / 2, z), kBox(0.4, cy + 0.6, 0.4, 0.04, grn, cx + R - 0.6, (cy + 0.6) / 2, z), kBox(2 * R, 0.4, 0.4, 0.04, grn, cx, cy + 0.8, z), kCyl(0.35, 0.35, 0.5, dk, cx, cy, z, Math.PI / 2, 0, 0, 20)); for (const x of [-R + 0.6, R - 0.6]) sBox(cx + x, (cy + 0.6) / 2, z, 0.4, cy + 0.6, 0.4, null, { surface: 'metal' }); } f.add(kBox(2 * R + 1, 0.2, Lz + 2, 0.04, dk, cx, 0.1, cz)); MC.show(kModel('m:tumbframe', () => f)); sBox(cx, 0.1, cz, 2 * R + 1, 0.2, Lz + 2, null, { surface: 'metal' });
  const g = new THREE.Group(), shapes = [], cq = (a) => new CANNON.Quaternion().setFromAxisAngle(new CV3(0, 0, 1), a), sw = R * Math.sin(Math.PI / N) + 0.04;
  for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, x = Math.cos(a) * R, y = Math.sin(a) * R; g.add(kBox(sw * 2 - 0.12, 0.12, Lz, 0.02, M.steel, x, y, 0, 0, 0, a + Math.PI / 2)); shapes.push({ shape: new CANNON.Box(new CV3(sw, 0.1, Lz / 2)), off: new CV3(x * 1.02, y * 1.02, 0), quat: cq(a + Math.PI / 2) }); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * Math.PI, r = R - 0.55; g.add(kBox(1.1, 0.14, Lz - 0.1, 0.03, yel, Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, a)); shapes.push({ shape: new CANNON.Box(new CV3(0.55, 0.08, Lz / 2 - 0.05)), off: new CV3(Math.cos(a) * r, Math.sin(a) * r, 0), quat: cq(a) }); }
  for (const s of [-1, 1]) { g.add(kTorus(R + 0.06, 0.1, dk, 0, 0, s * Lz / 2, 0, 0, 0, 10, 64)); shapes.push({ shape: new CANNON.Cylinder(R + 0.1, R + 0.1, 0.16, 24), off: new CV3(0, 0, s * (Lz / 2 + 0.09)), quat: new CANNON.Quaternion().setFromAxisAngle(new CV3(1, 0, 0), Math.PI / 2) }); }
  g.add(kMesh(new THREE.CircleGeometry(R + 0.05, 48), dk, 0, 0, -Lz / 2 - 0.02, 0, Math.PI, 0), kMesh(new THREE.CircleGeometry(R + 0.05, 48), new THREE.MeshPhysicalMaterial({ color: 0xcfe6f2, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.18, depthWrite: false }), 0, 0, Lz / 2 + 0.02));
  const gm = MC.show(kBakeMesh(g)); const b = MC.kin(shapes, cx, cy, cz), snd = new Motor(new V3(cx, cy, cz), { f: 45, lp: 380, nf: 450, noise: 0.5, gain: 0.35 }), m = { lv: 0, w: 0 }, SP = [0, 0.7, 1.5, 2.8];
  m.physicsStep = () => { b.angularVelocity.set(0, 0, m.w); b.position.set(cx, cy, cz); };
  m.update = dt => { m.w += clamp(SP[m.lv] - m.w, -0.9 * dt, 0.9 * dt); MC.mat(b, gm); snd.set(m.w / 2.8, 0); };
  m.reset = () => { m.lv = 0; m.w = 0; b.angularVelocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1); snd.stop(); MC.mat(b, gm); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('14', 'TUMBLER', 'Industrial dryer, people size', '#2ecc71'), 3.6, 0.9, cx, cy + 1.9, cz + Lz / 2 + 0.85, 0);
  const bz = cz + Lz / 2 + 2.6;
  makeButton(cx - 0.6, bz, 0, 'TUMBLE', 'Off / slow / fast / wild', () => { m.lv = (m.lv + 1) % 4; toast('Tumbler: ' + ['off', 'slow', 'fast', 'wild'][m.lv]); SFX.machine(new V3(cx, 1, cz)); }, 0xff3b2f);
  makeButton(cx + 0.6, bz, 0, 'LOAD', 'Two people inside', () => mcPeople(2, i => new V3(cx + (i ? 0.7 : -0.7), cy - R + 0.35, cz + rand(-1, 1))), 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- 15. furnace belt: a conveyor into a burning furnace
function makeFurnace(x0, x1, cz) {
  const M = ENV.mats, top = 0.7, mid = (x0 + x1) / 2, L = x1 - x0, brick = KT.std('brick', { color: 0x9a6a55 }), dk = mcMat(0x2a2d31, 0.5, 0.7), fx = x1 + 2.6;
  sBox(mid, top - 0.1, cz, L, 0.2, 1.6, null, { surface: 'rubber', phys: 'slick' }); sBox(mid, (top - 0.2) / 2, cz, L - 0.4, top - 0.2, 1.2, dk, { surface: 'metal' }); MC.show(kBox(L, 0.04, 1.5, 0.01, M.belt, mid, top + 0.005, cz)); for (const s of [-1, 1]) sBox(mid, top + 0.18, cz + s * 0.85, L, 0.36, 0.08, mcMat(0xb3261e), { surface: 'metal' });
  // the furnace: brick box with a mouth facing the belt
  sBox(fx + 2.2, 2.2, cz, 0.6, 4.4, 5, brick, { tile: 2 }); for (const s of [-1, 1]) sBox(fx, 2.2, cz + s * 2.5, 5, 4.4, 0.6, brick, { tile: 2 }); sBox(fx, 4.6, cz, 5, 0.4, 5.6, brick, { tile: 2 }); sBox(fx - 2.2, 3.1, cz, 0.6, 2.6, 5, brick, { tile: 2 }); for (const s of [-1, 1]) sBox(fx - 2.2, 0.9, cz + s * 1.6, 0.6, 1.8, 1.8, brick, { tile: 2 });
  sBox(fx - 2.5, 1.85, cz, 0.15, 0.2, 1.6, dk, { noPhys: true }); MC.show(kCyl(0.6, 0.7, 9, dk, fx + 1, 9.2, cz + 1.2, 0, 0, 0, 20)); sBox(fx, 0.04, cz, 4, 0.08, 4.4, dk, { surface: 'metal' });
  const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.2, 0.5) }), glow = MC.show(kMesh(new THREE.PlaneGeometry(4.3, 4), glowM, fx + 1.88, 2.1, cz, 0, -Math.PI / 2, 0), false), mouthM = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.4, 0.3), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }); MC.show(kMesh(new THREE.PlaneGeometry(1.4, 1.8), mouthM, fx - 1.86, 0.95, cz, 0, -Math.PI / 2, 0), false); void glow;
  const snd = new Motor(new V3(fx, 1.5, cz), { f: 38, lp: 260, nf: 300, noise: 1.6, gain: 0.35 }), m = { on: false, w: 0, e: 0, s: 0, burnT: 0 };
  const inBelt = p => p.x > x0 - 0.1 && p.x < x1 + 0.3 && Math.abs(p.z - cz) < 0.8 && p.y > top - 0.05 && p.y < top + 1.9, inFurnace = p => p.x > fx - 2.0 && p.x < fx + 1.9 && Math.abs(p.z - cz) < 2.2 && p.y < 4.2;
  m.physicsStep = () => { const v = 2.2 * m.w; for (const b of Phys.world.bodies) { if (b.type !== CANNON.Body.DYNAMIC) continue; const p = b.position; if (inBelt(p)) { const k = p.y < top + 0.6 ? 0.5 : 0.05; if (m.w > 0.02) b.wakeUp(); else if (b.sleepState === 2) continue; b.velocity.x += (v - b.velocity.x) * k; } } };
  m.update = dt => {
    MC.hop(m, dt, 0, m.on ? 1 : 0, 0.8); snd.set(0.6 + 0.4 * m.w, 0); const fl = 0.8 + 0.2 * Math.sin(G.time * 13) * Math.sin(G.time * 7.3); glowM.color.setRGB(6 * fl, 2.2 * fl, 0.5 * fl); mouthM.opacity = 0.4 + 0.25 * fl;
    m.e += dt * 50; while (m.e > 1) { m.e--; FX.add.emit(new V3(fx + rand(-2.1, 1.4), 0.3, cz + rand(-0.9, 0.9)), new V3(rand(-0.3, 0.3), rand(1.2, 2.6), rand(-0.3, 0.3)), rand(0.4, 0.9), rand(0.35, 0.6), 0.08, [6, 2.4, 0.5], [1.4, 0.2, 0.03], 0.8, 0.5, -0.8, false); }
    m.s += dt * 6; while (m.s > 1) { m.s--; FX.smokeP.emit(new V3(fx + 1, 13.8, cz + 1.2), new V3(rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3)), rand(3, 5), 0.5, 2.5, [0.25, 0.24, 0.23], [0.45, 0.44, 0.43], 0.6, 0.2, -0.1, false); }
    if ((m.burnT -= dt) > 0) return; m.burnT = 0.4;
    for (const h of G.humans) { if (h.removed) continue; if (MC.bodies(h).some(q => inFurnace(q.position))) { Fire.ignite(h, 1); h.fall(); for (const t of h.partList) if (inFurnace(t.body.position)) h.damage(t.name, 6, 'burn'); } }
    for (const p of G.props) if (p.alive && inFurnace(p.body.position)) Fire.ignite(p, 1);
  };
  m.reset = () => { m.on = false; m.w = 0; snd.stop(); }; m.reset(); G.machines.push(m);
  signMesh(signTexture('15', 'FURNACE', '1,100 degrees, one way in', '#ff6a2a'), 4, 1, fx - 2.52, 5.4, cz, -Math.PI / 2);
  makeButton(x0 - 1.4, cz + 2, Math.PI / 2, 'BELT', 'Conveyor on / off', () => { m.on = !m.on; toast(m.on ? 'Furnace belt running' : 'Furnace belt stopping'); }, 0xff3b2f);
  makeButton(x0 - 1.4, cz + 3.2, Math.PI / 2, 'LOAD', 'Lay a person on the belt', () => { const h = MC.subject(new V3(x0, 0, cz + 4), 9); if (!h) return; MC.place(h, new V3(x0 + 1.6, top + 0.22, cz), new Q4().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), Math.PI / 2))); h.setState(h.isDummy ? 'dummy' : 'fallen'); h.strapped = G.time + 40; }, 0x2d9cff);
  return m;
}

// ---------------------------------------------------------------- 16. boulder ramp: one-tonne boulders down a ramp at a lane of people
function makeBoulderRamp(xT, xB, cz) {
  const M = ENV.mats, hT = 7.5, Wd = 4, st = M.concrete, dk = mcMat(0x3a4047, 0.45, 0.75), a = Math.atan2(hT, xT - xB), Lr = Math.hypot(hT, xT - xB), q = new Q4().setFromAxisAngle(new V3(0, 0, 1), a), n = new V3(-Math.sin(a), Math.cos(a), 0), c = new V3((xT + xB) / 2, hT / 2, cz).addScaledVector(n, -0.2);
  sBox(c.x, c.y, cz, Lr + 0.4, 0.4, Wd, st, { quat: q, tile: 2 }); for (const s of [-1, 1]) { const r = new V3((xT + xB) / 2, hT / 2, cz + s * (Wd / 2 + 0.1)).addScaledVector(n, 0.3); sBox(r.x, r.y, r.z, Lr, 0.6, 0.2, M.yellow, { quat: q, surface: 'metal' }); }
  for (let x = xB + 3; x < xT; x += 3.2) { const hh = (x - xB) / (xT - xB) * hT - 0.4; for (const s of [-1, 1]) sBox(x, hh / 2, cz + s * (Wd / 2 - 0.3), 0.4, hh, 0.4, dk, { surface: 'metal' }); }
  sBox(xT + 2.5, hT - 0.25, cz, 5, 0.5, Wd + 2, st, { tile: 2 }); for (const [x, z] of [[xT + 0.4, -Wd / 2 - 0.6], [xT + 0.4, Wd / 2 + 0.6], [xT + 4.6, -Wd / 2 - 0.6], [xT + 4.6, Wd / 2 + 0.6]]) sBox(x, (hT - 0.5) / 2, cz + z, 0.5, hT - 0.5, 0.5, dk, { surface: 'metal' }); sBox(xT + 4.9, hT + 0.5, cz, 0.2, 1, Wd + 2, M.yellow, { surface: 'metal' });
  const lane = xB - 22; sBox((xB + lane) / 2, 0.01, cz, xB - lane, 0.02, Wd + 1, KT.std('wood', { color: 0xc9a37a }), { tile: 2, noPhys: true, cast: false }); for (const s of [-1, 1]) sBox((xB + lane) / 2, 0.25, cz + s * (Wd / 2 + 0.7), xB - lane, 0.5, 0.3, dk, { surface: 'metal' }); sBox(lane - 1.5, 1.5, cz, 0.6, 3, Wd + 2, M.mat, { tile: 2, phys: 'mat', surface: 'mat' });
  signMesh(signTexture('16', 'BOULDER RAMP', 'One tonne, rolling', '#9b8a7a'), 4, 1, xT + 2.5, hT + 2.2, cz - Wd / 2 - 1.05, 0);
  const bz = cz - Wd / 2 - 2.6, bx = xB - 4;
  makeButton(bx, bz, Math.PI, 'BOULDER', 'Release a boulder at the top', () => { const p = spawnProp('boulder', new V3(xT - 0.8, hT + 0.9, cz + rand(-0.6, 0.6)), 0); p.body.wakeUp(); p.body.velocity.set(-4, -1, 0); p.body.angularVelocity.set(0, 0, 5); SFX.impact(new V3(xT, hT, cz), 1, 'concrete'); }, 0x8a8a8a);
  makeButton(bx - 1.2, bz, Math.PI, 'PINS', 'Six people at the end of the lane', () => { const P = [[0, 0], [1, -0.6], [1, 0.6], [2, -1.2], [2, 0], [2, 1.2]]; mcPeople(6, i => new V3(xB - 12 - P[i][0] * 1.1, 0.02, cz + P[i][1]), () => Math.PI / 2); }, 0x2d9cff);
  return null;
}

// ---------------------------------------------------------------- what stands round every machine: control cabinet with a status screen, lamps and an
// emergency stop, a warning beacon that turns while it runs, and a cable cover across the floor to the machine
function mcActive(m) { return !!m && !!(m.on || m.w > 0.05 || (m.st && m.st !== 'idle') || m.lv > 0 || m.h || m.A > 0.05 || m.slapping); }
function mcDress(m, btns, name, mx, mz) {
  if (!btns.length) return; const M = ENV.mats, X = new V3(), rot = btns[0].group.rotation.y; X.set(Math.cos(rot), 0, -Math.sin(rot));
  let far = btns[0]; for (const b of btns) if (b.group.position.clone().dot(X) > far.group.position.clone().dot(X)) far = b;
  const p = far.group.position.clone().addScaledVector(X, 1.15), C = mcDress.mats || (mcDress.mats = { body: new THREE.MeshStandardMaterial({ color: 0xbfc4c2, roughness: 0.55, metalness: 0.25 }), plinth: new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.8 }), chrome: new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.2, metalness: 1 }), red: new THREE.MeshStandardMaterial({ color: 0xc0171b, roughness: 0.35 }), ylw: new THREE.MeshStandardMaterial({ color: 0xf2c311, roughness: 0.5 }), seam: new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.7 }) });
  const g = new THREE.Group(); g.position.copy(p); g.rotation.y = rot;
  g.add(kBox(0.9, 0.1, 0.5, 0.01, C.plinth, 0, 0.05, 0), kBox(0.86, 1.6, 0.44, 0.03, C.body, 0, 0.9, 0), kBox(0.9, 0.06, 0.48, 0.01, C.body, 0, 1.73, 0), kBox(0.005, 1.5, 0.005, 0, C.seam, 0, 0.9, 0.222), kBox(0.03, 0.2, 0.03, 0.01, C.chrome, 0.33, 0.95, 0.235), kBox(0.03, 0.2, 0.03, 0.01, C.chrome, -0.33, 0.95, 0.235));
  for (const [x, y, col] of [[-0.3, 1.45, 0x18c04a], [-0.2, 1.45, 0xffa000], [-0.1, 1.45, 0xe02020]]) { const lm = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.2, roughness: 0.3 }); g.add(kCyl(0.028, 0.028, 0.03, lm, x, y, 0.235, Math.PI / 2, 0, 0, 14)); g.userData['lamp' + col] = lm; }
  g.add(kCyl(0.065, 0.075, 0.05, C.red, 0.28, 1.3, 0.24, Math.PI / 2, 0, 0, 20), kCyl(0.085, 0.085, 0.02, C.ylw, 0.28, 1.3, 0.222, Math.PI / 2, 0, 0, 20));
  const { c, ctx } = makeCanvas(256, 128), tex = texFrom(c, true), screen = kMesh(new THREE.PlaneGeometry(0.42, 0.21), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5) }), -0.12, 1.22, 0.224); g.add(screen);
  const warn = (() => { const k = makeCanvas(64); k.ctx.clearRect(0, 0, 64, 64); k.ctx.fillStyle = '#f2c311'; k.ctx.beginPath(); k.ctx.moveTo(32, 4); k.ctx.lineTo(61, 58); k.ctx.lineTo(3, 58); k.ctx.closePath(); k.ctx.fill(); k.ctx.lineWidth = 4; k.ctx.strokeStyle = '#111'; k.ctx.stroke(); k.ctx.fillStyle = '#111'; k.ctx.fillRect(29, 20, 6, 22); k.ctx.fillRect(29, 46, 6, 6); return new THREE.MeshStandardMaterial({ map: texFrom(k.c, true), transparent: true, roughness: 0.6 }); })(); g.add(kMesh(new THREE.PlaneGeometry(0.16, 0.16), warn, 0.2, 0.75, 0.223));
  // beacon on top
  const lens = new THREE.MeshStandardMaterial({ color: 0xff9a10, emissive: 0xff8a00, emissiveIntensity: 0.15, roughness: 0.2, transparent: true, opacity: 0.85 }), refl = kBox(0.09, 0.1, 0.005, 0.002, C.chrome, 0, 0, 0), spin = new THREE.Group(); spin.add(refl); spin.position.set(0.25, 1.9, 0);
  g.add(kCyl(0.07, 0.08, 0.06, C.plinth, 0.25, 1.79, 0, 0, 0, 0, 16), kCyl(0.065, 0.065, 0.16, lens, 0.25, 1.9, 0, 0, 0, 0, 20), kMesh(new THREE.SphereGeometry(0.065, 16, 8, 0, 6.283, 0, Math.PI / 2), lens, 0.25, 1.98, 0), spin);
  MC.show(g); sBox(p.x, 0.9, p.z, 0.9, 1.8, 0.5, null, { surface: 'metal', quat: new Q4().setFromAxisAngle(new V3(0, 1, 0), rot) });
  // cable cover across the floor towards the machine
  { const to = new V3(mx, 0, mz), d = to.clone().sub(p).setY(0), L = Math.max(0, d.length() - 2.2); if (L > 0.6) { d.normalize(); const mid = p.clone().addScaledVector(d, 0.3 + L / 2).setY(0.025), a = Math.atan2(d.x, d.z); MC.show(kBox(0.3, 0.05, L, 0.02, C.ylw, mid.x, 0.025, mid.z, 0, a, 0)); for (let s = 0; s < L; s += 0.6) { const q = p.clone().addScaledVector(d, 0.3 + s + 0.15); MC.show(kBox(0.31, 0.052, 0.3, 0.01, C.plinth, q.x, 0.026, q.z, 0, a, 0), false); } } }
  // status screen, lamps, beacon
  let was = null; const beep = p.clone().setY(1.8);
  const draw = on => { ctx.fillStyle = '#061014'; ctx.fillRect(0, 0, 256, 128); ctx.fillStyle = '#5fd0e0'; ctx.font = '700 30px Bahnschrift, Segoe UI, Arial'; ctx.fillText(name, 14, 42); ctx.fillStyle = on ? '#ffb020' : '#3bd16f'; ctx.font = '700 36px Bahnschrift, Consolas, monospace'; ctx.fillText(on ? 'RUNNING' : 'READY', 14, 96); ctx.fillStyle = '#16323a'; ctx.fillRect(14, 106, 228, 8); if (on) { ctx.fillStyle = '#ffb020'; ctx.fillRect(14, 106, 228, 8); } tex.needsUpdate = true; };
  draw(false);
  G.machines.push({ update(dt) { const on = mcActive(m); if (on !== was) { if (was !== null && on) SFX.beep(beep, 880, 0.18); was = on; draw(on); g.userData['lamp' + 0xffa000].emissiveIntensity = on ? 3 : 0.2; } g.userData['lamp' + 0x18c04a].emissiveIntensity = 2.2; const t = G.realTime; lens.emissiveIntensity = on ? 2.5 + 1.5 * Math.max(0, Math.sin(t * 12)) : 0.15; if (on) spin.rotation.y += dt * 9; }, reset() { was = null; } });
}
