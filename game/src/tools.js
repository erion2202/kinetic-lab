'use strict';
// ---------------------------------------------------------------------------
// Tools: manipulator, firearms, photon blade, fists, explosives, tether, toolgun
// plus the grab system (right mouse) and objects stuck into things.
// ---------------------------------------------------------------------------
const VMAT = {};
function vmMaterials() {
  VMAT.dark = new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.42, metalness: 0.75 });
  VMAT.mid = new THREE.MeshStandardMaterial({ color: 0x3a4047, roughness: 0.5, metalness: 0.6 });
  VMAT.steel = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.3, metalness: 0.9 });
  VMAT.grip = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.85 });
  VMAT.wood = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.6 });
  VMAT.white = new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.4, metalness: 0.1 });
  VMAT.teal = new THREE.MeshStandardMaterial({ color: 0x1fb89f, roughness: 0.4, metalness: 0.2 });
  VMAT.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 5, 4.5) });
  VMAT.blade = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 7, 9) });
  VMAT.bladeCore = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 11, 12) });
  VMAT.glove = new THREE.MeshStandardMaterial({ color: 0xb3141c, roughness: 0.35, metalness: 0.05 });
  VMAT.cuff = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.6 });
  VMAT.boot = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.7 });
  VMAT.orange = new THREE.MeshStandardMaterial({ color: 0xe0701a, roughness: 0.6 });
  VMAT.led = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.4, 0.2) });
}
function vbox(sx, sy, sz, m, x, y, z, rx, ry, rz) { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); return o; }
function vcyl(r0, r1, len, m, x, y, z, rx, ry, rz, seg) { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, seg || 16), m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx === undefined ? Math.PI / 2 : rx, ry || 0, rz || 0); return o; }

const ICONS = {
  hand: '<path d="M7 13V6a1.5 1.5 0 013 0v5M10 11V4.5a1.5 1.5 0 013 0V11M13 11V5.5a1.5 1.5 0 013 0V12M16 12V8.5a1.5 1.5 0 013 0V15c0 4-3 6-6 6h-1c-3 0-4-1.5-6-4l-2-3a1.5 1.5 0 012.3-1.9L7 14"/>',
  pistol: '<path d="M3 7h16v4h-9l-1 2H7l-1 7H3l1-7V7zM19 8h2"/>',
  rifle: '<path d="M1 10h15l2-2h5v4h-6l-2 1h-3l-1 5H8l1-5H5l-1 3H2l1-3H1z"/>',
  shotgun: '<path d="M1 11h18v2H7l-2 5H3l1-5H1zM19 10h4v4h-4M9 13h5v2H9z"/>',
  blade: '<path d="M4 20l3-3M6 18l-2-2M7 17L19 5l1-2-2 1L6 16M5 15l4 4"/>',
  sword: '<path d="M3 21l4-4M5 15l4 4M8 17C13 13 18 8 21 3c-6 2-11 7-15 12"/>',
  fist: '<path d="M6 10V7a2 2 0 014 0v1a2 2 0 014 0 2 2 0 014 0v4c0 5-3 8-7 8s-6-2-6-5v-1a2 2 0 012-2h3"/>',
  grenade: '<circle cx="12" cy="14" r="6"/><path d="M10 8V5h4v3M14 5l4-2"/>',
  charge: '<rect x="4" y="8" width="16" height="10" rx="1"/><path d="M8 8V5M16 8V5M8 13h3M15 12v2"/>',
  tether: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 8c6 2 2 6 8 8"/>',
  toolgun: '<rect x="3" y="8" width="14" height="7" rx="1"/><path d="M17 10h4v3h-4M6 15v5h4v-5M6 11h5"/>',
};

// ---------------------------------------------------------------- shooting helpers
function camRay(spread) {
  const cam = G.camera;
  const o = cam.getWorldPosition(new V3());
  const d = new V3(rand(-1, 1) * spread, rand(-1, 1) * spread, -1).normalize().applyQuaternion(cam.getWorldQuaternion(new Q4()));
  return { o, d };
}
function surfaceOf(body) {
  const ud = body.ud || {};
  if (ud.type === 'human') return 'body';
  if (ud.type === 'prop') return ud.prop.def.sound;
  return ud.surface || 'concrete';
}
function impactFX(hit, dir, strong) {
  const s = surfaceOf(hit.body);
  const n = hit.normal;
  if (s === 'body') { FX.puff(hit.point, n); return; }
  if (s === 'metal') FX.sparks(hit.point, n, strong ? 14 : 8, 6);
  else if (s === 'mat' || s === 'rubber') FX.dust(hit.point, n, 2, [0.3, 0.3, 0.35], 0.06);
  else if (s === 'wood' || s === 'cardboard') FX.dust(hit.point, n, 4, [0.55, 0.42, 0.28], 0.08);
  else if (s === 'sand') FX.dust(hit.point, n, 6, [0.62, 0.54, 0.4], 0.12);
  else { FX.dust(hit.point, n, 5, [0.6, 0.6, 0.58], 0.1); FX.sparks(hit.point, n, 2, 4); }
  if (hit.body.type === CANNON.Body.STATIC && s !== 'mat' && s !== 'glass') FX.decal(hit.point, n, strong ? 0.09 : 0.07, 'hole');
}
// apply a projectile/strike hit to whatever the ray hit
function applyHit(hit, dir, impulse, damage, kind) {
  const b = hit.body, ud = b.ud || {};
  if (ud.type === 'balloon') { ud.balloon.pop(); return 'balloon'; }
  const bleeds = ud.type === 'human' && Blood.enabled && !ud.human.isDummy && (kind === 'bullet' || kind === 'blade');
  if (bleeds) Blood.onHit(ud.human, ud.part, hit.point, hit.normal, dir, kind, damage);
  else impactFX(hit, dir, impulse > 25);
  if (ud.type === 'human' && kind === 'blunt' && !ud.human.isDummy) Blood.onHit(ud.human, ud.part, hit.point, hit.normal, dir, kind, damage);
  if (b.type === CANNON.Body.DYNAMIC) {
    b.wakeUp();
    const rel = new CV3(hit.point.x - b.position.x, hit.point.y - b.position.y, hit.point.z - b.position.z);
    b.applyImpulse(new CV3(dir.x * impulse, dir.y * impulse, dir.z * impulse), rel);
  }
  if (ud.type === 'human') {
    ud.human.hit(ud.part, damage * (ud.part === 'head' ? 1.5 : 1), dir, impulse, kind);
    UI.hitmarker();
    return 'human';
  }
  if (ud.type === 'prop') {
    if (ud.prop.explosive && (kind === 'bullet' || kind === 'blade')) ud.prop.detonate(kind === 'bullet' ? 0.03 : 0.2);
    ud.prop.hurt(damage, dir);
  }
  if (ud.hurt) ud.hurt(damage, dir); // cars in traffic
  if (kind === 'bullet' || kind === 'blade') SFX.impact(hit.point, 0.35, surfaceOf(b));
  return 'other';
}

// ---------------------------------------------------------------- stickers (lances, charges)
class Sticker {
  constructor(kind, mesh, body, worldPos, worldQuat) {
    this.kind = kind; this.mesh = mesh; this.body = body;
    if (body) {
      const inv = new CQ(); body.quaternion.conjugate(inv);
      this.lp = body.pointToLocalFrame(toC(worldPos));
      this.lq = new CQ(); inv.mult(tqToC(worldQuat), this.lq);
    }
    mesh.position.copy(worldPos); mesh.quaternion.copy(worldQuat);
    G.scene.add(mesh);
    G.stickers.push(this);
    this.pins = [];
    this._p = new V3(); this._q = new Q4();
  }
  worldPos(out) {
    if (!this.body) return out.copy(this.mesh.position);
    const w = this.body.pointToWorldFrame(this.lp); return out.set(w.x, w.y, w.z);
  }
  sync(alpha) {
    if (!this.body) return;
    if (this.body.removed) { this.remove(); return; }
    interpBody(this.body, alpha, this._p, this._q);
    const lp = new V3(this.lp.x, this.lp.y, this.lp.z).applyQuaternion(this._q);
    this.mesh.position.copy(this._p).add(lp);
    this.mesh.quaternion.copy(this._q).multiply(cqToT(this.lq));
  }
  update(dt) {
    if (this.kind === 'charge') {
      this.blink = (this.blink || 0) + dt;
      if (this.mesh.userData.led) this.mesh.userData.led.visible = (this.blink % 1) < 0.15 || this.detonating;
      if (this.detonating) { this.boomT -= dt; if (this.boomT <= 0) { const p = this.worldPos(new V3()); this.remove(); explode(p, 1.0, 7); } }
    }
  }
  detonate(delay) { if (this.detonating) return; this.detonating = true; this.boomT = delay; }
  remove() {
    if (this.removed) return;
    this.removed = true;
    for (const p of this.pins) Phys.removeConstraint(p);
    G.scene.remove(this.mesh);
    const i = G.stickers.indexOf(this); if (i >= 0) G.stickers.splice(i, 1);
  }
}

function lanceMesh() {
  const g = new THREE.Group();
  const shaft = vcyl(0.012, 0.012, 0.8, VMAT.dark, 0, 0, 0.12, Math.PI / 2);
  const glowC = vcyl(0.016, 0.004, 0.42, VMAT.blade, 0, 0, -0.45, Math.PI / 2, 0, 0, 6);
  const grip = vcyl(0.02, 0.02, 0.16, VMAT.grip, 0, 0, 0.45, Math.PI / 2);
  g.add(shaft, glowC, grip);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g; // points along -Z (tip at z=-0.66)
}
function chargeMesh() {
  const g = new THREE.Group();
  g.add(vbox(0.16, 0.1, 0.05, VMAT.mid, 0, 0, 0.025));
  g.add(vbox(0.12, 0.06, 0.02, VMAT.orange, 0, 0, 0.055));
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), VMAT.led); led.position.set(0.05, 0.025, 0.065); g.add(led);
  g.userData.led = led;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g; // faces +Z (normal direction)
}

// simple flying projectile resolved with raycasts
class Projectile {
  constructor(kind, mesh, pos, vel, gravity, onHit) {
    this.kind = kind; this.mesh = mesh; this.pos = pos.clone(); this.vel = vel.clone(); this.g = gravity; this.onHit = onHit; this.life = 5;
    G.scene.add(mesh); G.projectiles.push(this); this.orient();
  }
  orient() { const d = this.vel.clone().normalize(); this.mesh.position.copy(this.pos); this.mesh.quaternion.setFromUnitVectors(new V3(0, 0, -1), d); }
  update(dt) {
    this.life -= dt;
    if (G.gravityOn) this.vel.y -= this.g * dt;
    const next = this.pos.clone().addScaledVector(this.vel, dt);
    const hit = Phys.raycast(this.pos, next, MASK_SOLID);
    if (hit) {
      if (hit.body.ud && hit.body.ud.type === 'balloon') { hit.body.ud.balloon.pop(); }
      else { this.pos.copy(hit.point); this.dispose(); this.onHit(hit, this.vel.clone().normalize(), this.vel.length()); return; }
    }
    this.pos.copy(next); this.orient();
    if (this.life <= 0 || this.pos.y < -5) this.dispose();
  }
  dispose() { G.scene.remove(this.mesh); const i = G.projectiles.indexOf(this); if (i >= 0) G.projectiles.splice(i, 1); }
}

// ---------------------------------------------------------------- grab system (RMB)
// What is held keeps its direction towards you, so it can be placed exactly: the wheel moves it nearer or further,
// R and the mouse turn it, and P freezes the part in your hand where it is.
const Grabber = {
  active: null,
  start() {
    if (this.active) return;
    const { o, d } = camRay(0);
    const hit = Phys.raycast(o, o.clone().addScaledVector(d, 25), MASK_SOLID);
    if (!hit) return;
    let b = hit.body; if (b.ud && b.ud.car) { const p = carFrom(b); if (p) b = p.body; }
    if (b.frozen && !G.physicsFrozen) { setFrozen(b, false); toast(partName(b) + ' unfrozen'); } // taking hold of a frozen part loosens it
    if (b.type !== CANNON.Body.DYNAMIC || b.mass <= 0) {
      if (G.physicsFrozen) toast('Time is frozen - press X to resume before grabbing');
      return;
    }
    const handle = makeKinematicHandle();
    handle.position.copy(toC(hit.point));
    Phys.world.addBody(handle);
    const ud = b.ud || {};
    const isHuman = ud.type === 'human' && !Slice.isLost(ud.human, ud.part); // a severed piece is carried like any object
    const maxF = isHuman ? 4200 : clamp(b.mass * 70, 300, 9000);
    const c = new CANNON.PointToPointConstraint(handle, new CV3(0, 0, 0), b, b.pointToLocalFrame(toC(hit.point)), maxF);
    c.collideConnected = false;
    Phys.addConstraint(c);
    const yq = new Q4().setFromAxisAngle(new V3(0, 1, 0), G.player.yaw);
    this.active = { body: b, handle, c, dist: hit.distance, want: hit.distance, damp: [b.linearDamping, b.angularDamping], human: isHuman ? ud.human : null, local: b.pointToLocalFrame(toC(hit.point)), rel: yq.invert().multiply(cqToT(b.quaternion)), turn: new Q4(), sag: hit.point.y };
    b.linearDamping = isHuman ? 0.25 : 0.4; b.angularDamping = 0.5;
    b.wakeUp();
    if (isHuman) ud.human.setHeld(true);
    SFX.click(700);
  },
  // R held: the mouse turns what is held (dx, dy in pixels), the wheel rolls it
  turning() { return !!this.active && !!G.input.keys.KeyR; },
  rotate(dx, dy, roll) { const A = this.active; if (!A) return; const q = new Q4().setFromAxisAngle(new V3(0, 1, 0), dx * 0.006); q.multiply(new Q4().setFromAxisAngle(new V3(1, 0, 0), dy * 0.006)); if (roll) q.multiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), roll)); A.turn.premultiply(q).normalize(); },
  physicsStep(h) {
    const A = this.active; if (!A) return;
    if (A.body.removed || A.body.type !== CANNON.Body.DYNAMIC) { this.release(false); return; }
    const cam = G.camera, b = A.body, sk = G.timeScale > 0 && G.timeScale < 0.999 && G.player === Fight.me() ? 1 / G.timeScale : 1; A.sk = sk; A.dist += (A.want - A.dist) * Math.min(1, 12 * h * sk); // sk: in slow motion your hand keeps real-time speed
    const target = G.player.eyePos().addScaledVector(cam.getWorldDirection(new V3()), A.dist), p = A.handle.position, k = 26 * sk, vx = (target.x - p.x) * k, vy = (target.y - p.y) * k, vz = (target.z - p.z) * k, v = Math.hypot(vx, vy, vz), c = v > 20 * sk ? 20 * sk / v : 1;
    A.handle.velocity.set(vx * c, vy * c, vz * c);
    const tv = A.tv || (A.tv = new V3()), sm = Math.min(1, 14 * h); tv.x += (vx * c - tv.x) * sm; tv.y += (vy * c - tv.y) * sm; tv.z += (vz * c - tv.z) * sm; // how fast your swing is moving it, for a flick throw
    // keep its direction
    const q = new Q4().setFromAxisAngle(new V3(0, 1, 0), G.player.yaw); q.multiply(_grq.copy(A.turn)).multiply(A.rel); _grc.set(q.x, q.y, q.z, q.w); quatError(_grc, b.quaternion, _gre);
    const s = A.human ? 11 : 12, g = A.human ? 0.3 : clamp(12 / Math.sqrt(b.mass), 0.04, 0.3), w = b.angularVelocity, lim = 14, ex = clamp(_gre.x * s, -lim, lim), ey = clamp(_gre.y * s, -lim, lim), ez = clamp(_gre.z * s, -lim, lim); w.x += (ex - w.x) * g; w.y += (ey - w.y) * g; w.z += (ez - w.z) * g;
    // a person hangs quietly: most of the weight is carried, and the rest of the body follows without swinging
    if (A.human) { const H = A.human, hv = A.handle.velocity, f = Math.min(1, 2.6 * h); for (const t of H.partList) { const o = t.body; if (o === b || o.type !== CANNON.Body.DYNAMIC || Slice.isLost(H, t.name)) continue; if (G.gravityOn) o.force.y += o.mass * 9.81 * 0.72; o.velocity.x += (hv.x - o.velocity.x) * f; o.velocity.y += (hv.y - o.velocity.y) * f * 0.5; o.velocity.z += (hv.z - o.velocity.z) * f; const r = o.angularVelocity, m = 1 - Math.min(1, 2.2 * h); r.x *= m; r.y *= m; r.z *= m; } }
  },
  // throwIt: true = a hard throw where you look; 'flick' = letting go of the button: a fast mouse swing throws it that way, holding still just drops it
  release(throwIt) {
    const A = this.active; if (!A) return;
    Phys.removeConstraint(A.c); Phys.world.removeBody(A.handle);
    A.body.linearDamping = A.damp[0]; A.body.angularDamping = A.damp[1];
    const raw = throwIt === 'flick' && A.tv ? A.tv.length() : 0, fs = raw / (A.sk || 1); // swing speed in real time
    if (throwIt === 'flick') throwIt = false;
    if (fs > 3.5 && !A.body.removed) {
      const k = Math.min(fs * 1.3, A.human ? 17 : 24) / raw, v = A.tv;
      const fling = (o) => { if (o.type !== CANNON.Body.DYNAMIC) return; o.velocity.x = v.x * k; o.velocity.y = v.y * k + 1.2; o.velocity.z = v.z * k; };
      if (A.human) { for (const p of A.human.partList) fling(p.body); A.human.fall(); A.human.saidT = -99; Talk.say(A.human, 'thrown', { p: 4 }); } else fling(A.body);
      SFX.whoosh(G.player.eyePos(), 0.25, 0.4 + Math.min(0.4, fs / 40));
    } else if (throwIt && !A.body.removed) {
      const d = G.camera.getWorldDirection(new V3());
      if (A.human) {
        for (const p of A.human.partList) { p.body.velocity.x += d.x * 13; p.body.velocity.y += d.y * 13 + 2; p.body.velocity.z += d.z * 13; }
        A.human.fall(); A.human.saidT = -99; Talk.say(A.human, 'thrown', { p: 4 });
      } else {
        const dv = clamp(600 / A.body.mass, 3, 22);
        A.body.velocity.x += d.x * dv; A.body.velocity.y += d.y * dv; A.body.velocity.z += d.z * dv;
      }
      SFX.whoosh(G.player.eyePos(), 0.3, 0.6);
    } else if (!A.body.removed) { // letting go only drops it: the speed of the drag is not passed on as a throw
      const calm = (o) => { if (o.type !== CANNON.Body.DYNAMIC) return; const v = o.velocity, s = Math.hypot(v.x, v.y, v.z), w = o.angularVelocity, ws = Math.hypot(w.x, w.y, w.z); if (s > 1.2) { const k = 1.2 / s; v.x *= k; v.y *= k; v.z *= k; } if (ws > 3) { const k = 3 / ws; w.x *= k; w.y *= k; w.z *= k; } };
      if (A.human) { for (const p of A.human.partList) calm(p.body); } else calm(A.body);
    }
    if (A.human) A.human.setHeld(false);
    this.active = null;
  },
  freezeHeld() {
    const A = this.active; if (!A) return;
    const b = A.body; this.release(false); setFrozen(b, true); freezeNote(b);
  },
  scroll(dy) { const A = this.active; if (!A) return; if (this.turning()) this.rotate(0, 0, dy * 0.0016); else A.want = clamp(A.want * (1 - dy * 0.0011), 0.9, 25); },
  grabPointWorld(out) { const A = this.active; if (!A) return null; const w = A.body.pointToWorldFrame(A.local); return out.set(w.x, w.y, w.z); },
};
const _grq = new Q4(), _grc = new CQ(), _gre = new CV3();

// ---------------------------------------------------------------- freezing single parts (key P)
function partName(b) { const u = b.ud || {}; if (u.type === 'human') return PART_LABEL[String(u.part).replace(/~.*$/, '')] || 'Part'; return u.prop ? u.prop.def.name : 'Object'; }
function freezeNote(b) { if (b.ud && b.ud.type === 'human' && !b.ud.human.held) { b.ud.human.saidT = -99; Talk.say(b.ud.human, b.frozen ? 'frozen' : 'unfrozen', { p: 2, part: b.ud.part }); } const p = toT(b.position); FX.ring(p, new V3(0, 1, 0), 0.3, 0.3, b.frozen ? [0.6, 1.8, 3.4] : [2, 2, 2]); SFX.click(b.frozen ? 1500 : 900); const u = b.ud || {}, n = u.type === 'human' ? u.human.partList.filter(t => t.body.frozen).length : 0; toast(partName(b) + (b.frozen ? ' frozen' : ' unfrozen') + (n ? '  (' + n + ' of 16 parts)' : '')); }
function freezeAim(b, all) { // b: body under the crosshair
  if (G.physicsFrozen) { toast('Time is frozen - press X first'); return; } const u = b && b.ud; if (!u || !(u.type === 'human' || u.type === 'prop')) { toast('Aim at a body part or an object to freeze it'); return; }
  if (all && u.type === 'human') { const l = u.human.partList.map(t => t.body), on = !l.some(q => q.frozen); if (Grabber.active && Grabber.active.human === u.human) Grabber.release(false); for (const q of l) setFrozen(q, on); SFX.click(on ? 1500 : 900); toast(u.human.name + (on ? ' frozen completely' : ' unfrozen completely')); return; }
  if (Grabber.active && Grabber.active.body === b) { Grabber.freezeHeld(); return; } setFrozen(b, !b.frozen); freezeNote(b);
}
// small blue marks on the frozen parts of whoever is being looked at or held
const FreezeMarks = {
  l: [], show(h) { let n = 0; if (h && !h.removed) for (const t of h.partList) if (t.body.frozen) { let m = this.l[n]; if (!m) { m = this.l[n] = new THREE.Mesh(this.g || (this.g = new THREE.OctahedronGeometry(0.035)), this.m || (this.m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 4.5), depthTest: false, transparent: true, opacity: 0.85 }))); m.renderOrder = 20; G.scene.add(m); } const p = t.body.position; m.position.set(p.x, p.y, p.z); m.rotation.y = G.realTime * 2; m.visible = true; if (m.parent !== G.scene) G.scene.add(m); n++; } for (; n < this.l.length; n++) this.l[n].visible = false; },
};
// Freeze a body in place: kinematic with zero mass so no force can move it.
function setFrozen(b, on) {
  if (on) {
    if (b.frozen) return;
    b._fz = { mass: b.mass, inertia: b.inertia.clone(), invInertia: b.invInertia.clone() };
    b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.invMass = 0;
    b.inertia.set(0, 0, 0); b.invInertia.set(0, 0, 0); b.updateInertiaWorld(true);
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.force.set(0, 0, 0); b.torque.set(0, 0, 0);
    b.frozen = true;
  } else {
    if (!b.frozen) return;
    const f = b._fz;
    b.type = CANNON.Body.DYNAMIC; b.mass = f.mass; b.invMass = 1 / f.mass;
    b.inertia.copy(f.inertia); b.invInertia.copy(f.invInertia); b.updateInertiaWorld(true);
    b.frozen = false; b.wakeUp();
  }
}

// ---------------------------------------------------------------- tool definitions
class Tool {
  constructor(o) { Object.assign(this, o); this.cool = 0; this.vm = this.buildVM ? this.buildVM() : new THREE.Group(); this.vm.scale.setScalar(0.78); this.vm.visible = false; G.vmRoot.add(this.vm); this.anim = 0; }
  update(dt) { this.cool -= dt; this.anim = Math.max(0, this.anim - dt); }
}

function muzzleWorld(tool) {
  // convert a viewmodel-space muzzle point into world space (approximate, for tracers)
  const local = (tool.muzzle || new V3(0.2, -0.15, -0.6)).clone();
  return G.camera.localToWorld(local.multiplyScalar(0.8));
}

function buildTools() {
  vmMaterials();
  const T = [];
  // 1 Manipulator
  T.push(new Tool({
    id: 'hand', name: 'Manipulator', icon: ICONS.hand, hint: '[LMB] push  ·  [Shift+LMB] strong push  ·  [RMB] grab, [LMB] while grabbing throws, [E] freezes',
    buildVM() {
      const g = new THREE.Group();
      g.add(vbox(0.08, 0.07, 0.24, VMAT.white, 0, 0, 0));
      g.add(vbox(0.085, 0.02, 0.18, VMAT.teal, 0, 0.04, 0.01));
      g.add(vbox(0.035, 0.1, 0.05, VMAT.grip, 0, -0.07, 0.07, 0.25));
      this.prongs = [];
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const p = vbox(0.012, 0.012, 0.09, VMAT.steel, Math.cos(a) * 0.035, Math.sin(a) * 0.035, -0.15); g.add(p); this.prongs.push({ m: p, a }); }
      this.core = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), VMAT.glow); this.core.position.z = -0.14; g.add(this.core);
      g.position.set(0.2, -0.19, -0.42);
      this.muzzle = new V3(0.2, -0.17, -0.62);
      return g;
    },
    primaryDown() {
      if (this.cool > 0) return; this.cool = 0.25; this.anim = 0.15;
      const { o, d } = camRay(0);
      const hit = Phys.raycast(o, o.clone().addScaledVector(d, 30), MASK_SOLID);
      SFX.whoosh(o, 0.25, 0.4);
      if (!hit) return;
      const strong = G.input.keys.ShiftLeft || G.input.keys.ShiftRight;
      FX.ring(hit.point.clone().addScaledVector(hit.normal, 0.02), hit.normal, strong ? 0.9 : 0.5, 0.3, [0.4, 2.5, 2.2]);
      const b = hit.body, ud = b.ud || {};
      if (b.type !== CANNON.Body.DYNAMIC) return;
      b.wakeUp();
      const imp = ud.type === 'human' ? (strong ? 120 : 45) : Math.min(b.mass, 60) * (strong ? 14 : 6);
      b.applyImpulse(new CV3(d.x * imp, d.y * imp, d.z * imp), new CV3(hit.point.x - b.position.x, hit.point.y - b.position.y, hit.point.z - b.position.z));
      if (ud.type === 'human') { ud.human.knock(imp / 28, d); if (strong) ud.human.damage(ud.part, 3, 'push'); }
      if (ud.type === 'balloon') b.applyImpulse(new CV3(d.x * 5, d.y * 5, d.z * 5));
    },
    secondary() { if (Grabber.active) Grabber.freezeHeld(); },
  }));
  // 2-4 firearms (weapons.js)
  T.push(gunTool(GUNS.pistol), gunTool(GUNS.rifle), gunTool(GUNS.shotgun));
  // 5 Photon Blade
  T.push(new Tool({
    id: 'blade', name: 'Photon Blade', icon: ICONS.blade, hint: '[LMB] stab  ·  [E] throw a photon lance (sticks and pins to walls)',
    buildVM() {
      const g = new THREE.Group();
      g.add(vcyl(0.02, 0.022, 0.18, VMAT.grip, 0, 0, 0.09));
      g.add(vbox(0.09, 0.025, 0.03, VMAT.steel, 0, 0, -0.005));
      const bl = vcyl(0.014, 0.006, 0.7, VMAT.blade, 0, 0, -0.36, Math.PI / 2, 0, 0, 6); bl.scale.set(1, 1, 2.2); g.add(bl);
      g.add(vcyl(0.005, 0.003, 0.68, VMAT.bladeCore, 0, 0, -0.36, Math.PI / 2, 0, 0, 6));
      g.position.set(0.22, -0.24, -0.42); g.rotation.set(0.15, 0.08, -0.2);
      return g;
    },
    primaryDown() {
      if (this.cool > 0) return; this.cool = 0.42; this.anim = 0.3; this.hitDone = false;
      SFX.whoosh(G.player.eyePos(), 0.2, 0.4);
    },
    update(dt) {
      this.cool -= dt; this.anim = Math.max(0, this.anim - dt);
      if (this.anim > 0 && this.anim < 0.22 && !this.hitDone) {
        this.hitDone = true;
        const { o, d } = camRay(0.01);
        const hit = Phys.raycast(o, o.clone().addScaledVector(d, 2.4), MASK_SOLID);
        if (hit) {
          applyHit(hit, d, 42, 28, 'blade');
          FX.sparks(hit.point, hit.normal, 12, 5, [1.5, 5, 7]);
          SFX.zap(hit.point);
        }
      }
    },
    secondary() {
      if (this.cool > 0) return; this.cool = 0.55;
      const { o, d } = camRay(0.003);
      const m = lanceMesh();
      SFX.whoosh(o, 0.3, 0.5);
      new Projectile('lance', m, o.clone().addScaledVector(d, 0.6), d.clone().multiplyScalar(38), 3, (hit, dir) => stickLance(hit, dir));
    },
  }));
  // 6 Fists
  T.push(new Tool({
    id: 'fists', name: 'Boxing Gloves', icon: ICONS.fist, hint: '[LMB] punch  ·  [E] kick',
    buildVM() {
      const g = new THREE.Group();
      this.gloves = [];
      for (const s of [-1, 1]) {
        const gl = new THREE.Group();
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), VMAT.glove); ball.scale.set(1, 0.95, 1.2);
        const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), VMAT.glove); thumb.position.set(-s * 0.055, -0.01, -0.02);
        const cuff = vcyl(0.055, 0.05, 0.09, VMAT.cuff, 0, 0, 0.1);
        gl.add(ball, thumb, cuff);
        gl.position.set(s * 0.19, -0.21, -0.38);
        gl.userData.base = gl.position.clone();
        g.add(gl); this.gloves.push(gl);
      }
      this.boot = new THREE.Group();
      const sole = vbox(0.12, 0.05, 0.3, VMAT.boot, 0, 0, 0); const leg = vbox(0.11, 0.3, 0.12, new THREE.MeshStandardMaterial({ color: 0x2f3b4c, roughness: 0.9 }), 0, 0.15, 0.09);
      this.boot.add(sole, leg); this.boot.position.set(0.05, -0.9, -0.5); this.boot.visible = false; g.add(this.boot);
      this.side = 0; this.punchT = 0; this.kickT = 0;
      return g;
    },
    strike(range, imp, dmg, pitchOff, strong) {
      const cam = G.camera, o = cam.getWorldPosition(new V3());
      let best = null, bd = null;
      for (const off of [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]]) {
        const d = new V3(off[0], off[1] + pitchOff, -1).normalize().applyQuaternion(cam.getWorldQuaternion(new Q4()));
        const h = Phys.raycast(o, o.clone().addScaledVector(d, range), MASK_SOLID);
        if (h && (!best || h.distance < best.distance || (h.body.ud && h.body.ud.type === 'human' && !(best.body.ud && best.body.ud.type === 'human')))) { best = h; bd = d; }
      }
      if (!best) { SFX.whoosh(o, 0.18, 0.35); return; }
      applyHit(best, bd, imp, dmg, 'blunt');
      if (best.body.ud && best.body.ud.type === 'human' && best.body.ud.part === 'head') ud_consc(best.body.ud.human, strong ? 35 : 22);
      SFX.punch(best.point, strong);
      FX.addShake(0.08);
    },
    primaryDown() {
      if (this.cool > 0) return; this.cool = 0.32; this.punchT = 0.25; this.side = 1 - this.side;
      setTimeout(() => this.strike(2.1, 48, 7, 0, false), 70);
    },
    secondary() {
      if (this.cool > 0) return; this.cool = 0.75; this.kickT = 0.45; this.boot.visible = true;
      setTimeout(() => this.strike(2.3, 95, 11, -0.35, true), 140);
    },
    update(dt) {
      this.cool -= dt;
      this.punchT = Math.max(0, this.punchT - dt); this.kickT = Math.max(0, this.kickT - dt);
      this.gloves.forEach((gl, i) => {
        const active = i === this.side && this.punchT > 0;
        const k = active ? Math.sin((1 - this.punchT / 0.25) * Math.PI) : 0;
        gl.position.copy(gl.userData.base).add(new V3(-gl.userData.base.x * 0.6 * k, 0.07 * k, -0.32 * k));
      });
      const kk = this.kickT > 0 ? Math.sin((1 - this.kickT / 0.45) * Math.PI) : 0;
      this.boot.position.set(0.05, -0.9 + 0.55 * kk, -0.5 - 0.35 * kk); this.boot.rotation.x = -0.6 + 0.5 * kk;
      if (this.kickT <= 0) this.boot.visible = false;
    },
  }));
  // 7 Grenade
  T.push(new Tool({
    id: 'grenade', name: 'Grenade', icon: ICONS.grenade, hint: '[LMB] throw  ·  [E] drop at feet  ·  3 second fuse',
    buildVM() {
      const g = new THREE.Group();
      const b = oGrenade(); b.scale.setScalar(1.15); b.rotation.set(0.1, -0.5, -0.12); bakeStatic(b, []); g.add(b);
      g.position.set(0.18, -0.17, -0.34);
      return g;
    },
    throwG(speed, up) {
      if (this.cool > 0) return; this.cool = 0.7; this.anim = 0.3;
      const { o, d } = camRay(0);
      const p = spawnProp('grenade', o.clone().addScaledVector(d, 0.55).add(new V3(0, -0.1, 0)), 0, { noUndo: true });
      const pv = G.player.body.velocity;
      p.body.velocity.set(d.x * speed + pv.x, d.y * speed + up + pv.y * 0.5, d.z * speed + pv.z);
      p.body.angularVelocity.set(rand(-8, 8), rand(-8, 8), rand(-8, 8));
      SFX.whoosh(o, 0.25, 0.35);
    },
    primaryDown() { this.throwG(15, 2.5); },
    secondary() { this.throwG(2, 0.5); },
  }));
  // 8 Remote charge
  T.push(new Tool({
    id: 'charge', name: 'Remote Charges', icon: ICONS.charge, hint: '[LMB] throw a sticky charge  ·  [E] detonate all charges',
    buildVM() {
      const g = new THREE.Group();
      const c = chargeMesh(); c.rotation.y = Math.PI; c.position.set(0.18, -0.17, -0.36); g.add(c);
      const det = new THREE.Group();
      det.add(vbox(0.05, 0.1, 0.025, VMAT.dark), vbox(0.006, 0.08, 0.006, VMAT.steel, 0.015, 0.09, 0));
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 12), VMAT.led); btn.rotation.x = Math.PI / 2; btn.position.set(0, 0.02, -0.015); det.add(btn);
      det.position.set(-0.2, -0.18, -0.36); det.rotation.set(0.3, 0.2, 0.1); g.add(det);
      return g;
    },
    primaryDown() {
      if (this.cool > 0) return; this.cool = 0.45; this.anim = 0.25;
      const n = G.stickers.filter(s => s.kind === 'charge').length;
      if (n >= 12) { toast('Maximum of 12 charges placed - press [E] to detonate'); return; }
      const { o, d } = camRay(0);
      const m = chargeMesh();
      SFX.whoosh(o, 0.2, 0.3);
      new Projectile('charge', m, o.clone().addScaledVector(d, 0.5), d.clone().multiplyScalar(16), 9.81, (hit) => {
        const q = new Q4().setFromUnitVectors(new V3(0, 0, 1), hit.normal);
        const dyn = hit.body.type === CANNON.Body.DYNAMIC || hit.body.type === CANNON.Body.KINEMATIC;
        const s = new Sticker('charge', chargeMesh(), dyn ? hit.body : null, hit.point, q);
        SFX.beep(hit.point, 1800, 0.05);
        pushUndo('Charge', () => s.remove());
      });
    },
    secondary() {
      const cs = G.stickers.filter(s => s.kind === 'charge');
      if (!cs.length) { toast('No charges placed'); return; }
      SFX.beep(null, 2200, 0.08);
      cs.forEach((s, i) => s.detonate(0.15 + i * 0.09));
    },
  }));
  // 9 Tether
  T.push(new Tool({
    id: 'tether', name: 'Tether', icon: ICONS.tether, hint: '[LMB] pick point A, then point B to tie a rope  ·  [E] remove last rope',
    buildVM() {
      const g = new THREE.Group();
      g.add(vbox(0.07, 0.07, 0.22, VMAT.mid, 0, 0, 0));
      g.add(vcyl(0.045, 0.045, 0.05, VMAT.orange, 0, 0.0, 0.04, 0, 0, Math.PI / 2));
      g.add(vcyl(0.015, 0.02, 0.08, VMAT.steel, 0, 0, -0.14));
      g.add(vbox(0.03, 0.1, 0.045, VMAT.grip, 0, -0.07, 0.07, 0.25));
      g.position.set(0.19, -0.18, -0.4);
      this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2, 0.3) }));
      this.marker.visible = false; G.scene.add(this.marker);
      this.ropes = [];
      return g;
    },
    primaryDown() {
      const { o, d } = camRay(0);
      const hit = Phys.raycast(o, o.clone().addScaledVector(d, 40), MASK_SOLID);
      if (!hit) return;
      const b = hit.body;
      const isStatic = b.type !== CANNON.Body.DYNAMIC;
      const ptBody = isStatic && !b.frozen ? Phys.anchor : b;
      const local = ptBody.pointToLocalFrame(toC(hit.point));
      SFX.click(1000);
      if (!this.first) { this.first = { body: ptBody, local, world: hit.point.clone() }; this.marker.visible = true; this.marker.position.copy(hit.point); return; }
      const A = this.first; this.first = null; this.marker.visible = false;
      if (A.body === ptBody) { toast('Pick two different objects (the world counts as one)'); return; }
      const len = Math.max(0.3, A.world.distanceTo(hit.point));
      const r = new Rope(A.body, toT(A.local), ptBody, toT(local), len);
      this.ropes.push(r);
      pushUndo('Rope', () => r.remove());
      if (ptBody.ud && ptBody.ud.type === 'human') ptBody.wakeUp();
    },
    secondary() {
      if (this.first) { this.first = null; this.marker.visible = false; return; }
      while (this.ropes.length) { const r = this.ropes.pop(); if (!r.removed) { r.remove(); toast('Rope removed'); return; } }
      toast('No ropes to remove');
    },
    update(dt) { this.cool -= dt; if (this.marker.visible && this.first && this.first.body !== Phys.anchor) { const w = this.first.body.pointToWorldFrame(this.first.local); this.marker.position.set(w.x, w.y, w.z); } },
  }));
  // 0 Toolgun
  const disp = makeDisplay(256, 128);
  T.push(new Tool({
    id: 'toolgun', name: 'Toolgun', icon: ICONS.toolgun, modes: ['spawn', 'freeze', 'balloon', 'weld', 'hinge', 'wheel', 'remove'], mode: 0,
    get hint() { return `Mode: ${this.modeName().toUpperCase()}  ·  [LMB] apply  ·  [E] next mode  ·  [Q] spawn menu`; },
    modeName() { const m = this.modes[this.mode]; return m === 'spawn' ? 'spawn ' + (G.spawnSel ? G.spawnSel.name : '') : m; },
    buildVM() {
      const g = new THREE.Group();
      g.add(vbox(0.07, 0.08, 0.3, VMAT.white, 0, 0, 0));
      g.add(vbox(0.072, 0.02, 0.2, VMAT.teal, 0, -0.03, -0.02));
      g.add(vcyl(0.02, 0.026, 0.08, VMAT.dark, 0, 0, -0.18));
      this.tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), VMAT.glow); this.tip.position.z = -0.22; g.add(this.tip);
      g.add(vbox(0.035, 0.11, 0.05, VMAT.grip, 0, -0.08, 0.07, 0.25));
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.045), new THREE.MeshBasicMaterial({ map: disp.tex, color: new THREE.Color(1.4, 1.4, 1.4) }));
      scr.position.set(0, 0.0415, 0.08); scr.rotation.x = -Math.PI / 2 + 0.5; g.add(scr);
      g.position.set(0.18, -0.18, -0.4);
      this.disp = disp;
      return g;
    },
    drawScreen() {
      const c = this.disp.ctx; c.fillStyle = '#041014'; c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#39e0c4'; c.font = '600 22px Consolas, monospace'; c.textAlign = 'center';
      c.fillText('MODE', 128, 34); c.fillStyle = '#fff'; c.font = '700 34px Bahnschrift, Segoe UI, Arial';
      c.fillText(this.modes[this.mode].toUpperCase(), 128, 78);
      c.fillStyle = '#93a4ad'; c.font = '20px Segoe UI, Arial'; c.fillText(this.modes[this.mode] === 'spawn' && G.spawnSel ? G.spawnSel.name : '', 128, 112);
      this.disp.tex.needsUpdate = true;
    },
    secondary() { this.mode = (this.mode + 1) % this.modes.length; this.drawScreen(); UI.refreshHint(); SFX.click(1400); },
    primaryDown() {
      if (this.cool > 0) return; this.cool = 0.2; this.anim = 0.12;
      const { o, d } = camRay(0);
      const hit = Phys.raycast(o, o.clone().addScaledVector(d, 40), MASK_SOLID);
      const mode = this.modes[this.mode];
      FX.tracer(muzzleWorld(this), hit ? hit.point : o.clone().addScaledVector(d, 40));
      SFX.zap(o);
      if (mode === 'spawn') {
        if (!G.spawnSel) { toast('Pick an item in the spawn menu [Q]'); return; }
        let pos;
        if (hit && hit.distance < 30) pos = hit.point.clone().addScaledVector(hit.normal, 0.05);
        else pos = o.clone().addScaledVector(d, 6);
        spawnSelected(pos, hit ? hit.normal : null);
        return;
      }
      if (!hit) return;
      const b = hit.body, ud = b.ud || {};
      if (mode === 'weld' || mode === 'hinge' || mode === 'wheel') { Build.use(mode, hit); return; }
      if (mode === 'freeze') {
        if (b.mass <= 0 || (b.type === CANNON.Body.STATIC)) { toast('Cannot freeze the building'); return; }
        if (b === Grabber.active?.body) Grabber.release(false);
        setFrozen(b, !b.frozen);
        FX.ring(hit.point, hit.normal, 0.4, 0.3, b.frozen ? [0.6, 1.6, 3] : [2, 2, 2]);
        toast(b.frozen ? 'Frozen in place' : 'Unfrozen');
      } else if (mode === 'balloon') {
        const target = b.type === CANNON.Body.DYNAMIC || b.frozen ? b : Phys.anchor;
        const bl = new Balloon(target, hit.point);
        pushUndo('Balloon', () => bl.remove());
      } else if (mode === 'remove') {
        if (ud.type === 'human') { ud.human.remove(); toast('Subject removed'); }
        else if (ud.type === 'prop') { FX.dust(toT(b.position), null, 6, [0.8, 0.8, 0.8], 0.2); ud.prop.remove(); }
        else if (ud.type === 'balloon') ud.balloon.remove();
        else toast('That belongs to the building');
      }
    },
  }));
  // B Sword
  T.push(makeSword());
  // further weapons share a key with one of the above; their order in T must stay after the first eleven
  const M = meleeTools(); T.push(gunTool(GUNS.revolver), gunTool(GUNS.smg), gunTool(GUNS.minigun), gunTool(GUNS.sniper), gunTool(GUNS.crossbow), M.bat, M.sledge, gunTool(GUNS.rocket), M.longsword, M.axe, molotovTool(), flamerTool(), shurikenTool(), gunTool(GUNS.blastgun));
  T.forEach((t, i) => { t.slot = i; const g = TOOL_GROUPS.find(q => q[1].includes(t.id)); t.key = g[0]; t.group = g[1]; });
  T[9].drawScreen();
  return T;
}

function ud_consc(h, amt) { if (h && !h.isDummy) { h.consciousness = Math.max(-25, h.consciousness - amt); if (h.consciousness <= 0) h.knockOut(); } }

function stickLance(hit, dir) {
  const b = hit.body, ud = b.ud || {};
  const dynamic = b.type === CANNON.Body.DYNAMIC;
  let tip = hit.point.clone().addScaledVector(dir, 0.22);
  let pinnedTo = null;
  if (dynamic) {
    applyHit(hit, dir, 36, 30, 'blade');
    const behind = Phys.raycast(hit.point.clone().addScaledVector(dir, 0.02), hit.point.clone().addScaledVector(dir, 0.9), GROUP.STATIC, { ignore: (bb) => bb === b });
    if (behind && behind.body.type === CANNON.Body.STATIC) { tip = behind.point.clone().addScaledVector(dir, 0.12); pinnedTo = behind; }
  } else {
    impactFX(hit, dir, true);
    SFX.impact(hit.point, 0.5, surfaceOf(b));
  }
  FX.sparks(hit.point, hit.normal, 8, 4, [1.5, 5, 7]);
  SFX.zap(hit.point);
  const q = new Q4().setFromUnitVectors(new V3(0, 0, -1), dir);
  const center = tip.clone().addScaledVector(dir, -0.66); // the lance tip sits at local z = -0.66
  const st = new Sticker('lance', lanceMesh(), dynamic ? b : null, center, q);
  if (pinnedTo) {
    const pinPoint = hit.point.clone().addScaledVector(dir, 0.06);
    st.pins.push(Phys.pinToWorld(b, pinPoint, 6000));
    if (ud.type === 'human') toast('Pinned to the wall');
  }
  pushUndo('Lance', () => st.remove());
  const lances = G.stickers.filter(s => s.kind === 'lance');
  if (lances.length > 16) lances[0].remove();
}

// spawn the current spawn-menu selection at a world position
function spawnSelected(pos, normal, item) {
  const sel = item || G.spawnSel; if (!sel) return;
  const yaw = G.player ? G.player.yaw + Math.PI : 0;
  if (sel.kind === 'human') {
    if (G.humans.length >= G.settings.maxHumans) { toast(`Subject limit reached (${G.settings.maxHumans}) - change it in Settings`); return; }
    const ground = Phys.raycast(pos.clone().add(new V3(0, 0.5, 0)), pos.clone().add(new V3(0, -30, 0)), GROUP.STATIC | GROUP.PROP);
    const p = ground ? ground.point.clone().add(new V3(0, 0.02, 0)) : pos;
    const h = new Human({ variant: sel.key, position: p, yaw: G.player ? Math.atan2(G.player.body.position.x - p.x, G.player.body.position.z - p.z) : 0, mode: 'idle' });
    pushUndo(h.name, () => h.remove());
    toast(h.name + ' spawned');
  } else {
    const def = PROP_DEFS[sel.key];
    const p = pos.clone(); if (!normal || normal.y > 0.5) p.y += def.hh; else p.addScaledVector(normal, def.hh + 0.1);
    spawnProp(sel.key, p, yaw);
  }
}
