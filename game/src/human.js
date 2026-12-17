'use strict';
// ---------------------------------------------------------------------------
// Human: articulated rigid-body ragdoll with an active balance controller,
// procedural animation, AI behaviours and a non-graphic condition model.
// ---------------------------------------------------------------------------
const JI = {}; JOINT_NAMES.forEach((n, i) => JI[n] = i);
const _qd = new CQ(), _qy = new CQ(), _ql = new CQ(), _qt = new CQ(), _e = new CV3(), _dw = new CV3(), _n = new CV3(), _t1 = new CV3(), _t2 = new CV3();
const _xAxis = new CV3(1, 0, 0), _yAxis = new CV3(0, 1, 0), _up = new CV3();
const _ipA = new Q4(), _ipB = new Q4(), _ff = new CV3(), _rq = new CQ();
const PART_WEIGHT = { head: 0.18, chest: 0.18, abdomen: 0.14, pelvis: 0.1 };

function interpBody(b, a, p, q) {
  if (!b.prevP) { p.set(b.position.x, b.position.y, b.position.z); q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); return; }
  p.set(lerp(b.prevP.x, b.position.x, a), lerp(b.prevP.y, b.position.y, a), lerp(b.prevP.z, b.position.z, a));
  _ipA.set(b.prevQ.x, b.prevQ.y, b.prevQ.z, b.prevQ.w); _ipB.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
  q.slerpQuaternions(_ipA, _ipB, a);
}

// ---------------------------------------------------------------- poses
function pj(o, name, rx, ry, rz) { const e = o[JI[name]]; e[0] = rx; e[1] = ry || 0; e[2] = rz || 0; }
function ps(o, base, rx, ry, rz) { pj(o, base + 'L', rx, ry, rz); pj(o, base + 'R', rx, -(ry || 0), -(rz || 0)); }
function padd(o, name, rx, ry, rz) { const e = o[JI[name]]; e[0] += rx; e[1] += ry || 0; e[2] += rz || 0; }
function newPose() { return JOINT_NAMES.map(() => [0, 0, 0]); }
function poseCopy(o, a) { for (let i = 0; i < o.length; i++) { o[i][0] = a[i][0]; o[i][1] = a[i][1]; o[i][2] = a[i][2]; } }
function poseLerp(o, a, t) { for (let i = 0; i < o.length; i++) for (let k = 0; k < 3; k++) o[i][k] = lerp(o[i][k], a[i][k], t); }

const POSE = {};
function makePoses() {
  let o;
  o = POSE.stand = newPose();
  ps(o, 'shoulder', 0.03, 0, 0.07); ps(o, 'elbow', -0.16); ps(o, 'hip', -0.02); ps(o, 'knee', 0.05); ps(o, 'ankle', -0.03);
  o = POSE.brace = newPose();
  ps(o, 'shoulder', -1.15, 0, 0.55); ps(o, 'elbow', -0.35); ps(o, 'hip', -0.45); ps(o, 'knee', 0.7); pj(o, 'spine1', 0.2); pj(o, 'spine2', 0.12); pj(o, 'neck', 0.35);
  o = POSE.lie = newPose();
  ps(o, 'shoulder', 0.0, 0, 0.28); ps(o, 'elbow', -0.45); ps(o, 'hip', -0.15); ps(o, 'knee', 0.3); ps(o, 'wrist', 0, 0, 0);
  o = POSE.crouch = newPose();
  ps(o, 'hip', -1.5, 0, 0.12); ps(o, 'knee', 2.0); ps(o, 'ankle', -0.35); pj(o, 'spine1', 0.42); pj(o, 'spine2', 0.28); pj(o, 'neck', -0.3);
  ps(o, 'shoulder', -0.9, 0, 0.25); ps(o, 'elbow', -0.6);
  o = POSE.cower = newPose();
  ps(o, 'shoulder', -2.3, 0, -0.25); ps(o, 'elbow', -2.2); pj(o, 'spine1', 0.35); pj(o, 'spine2', 0.15); pj(o, 'neck', 0.45);
  ps(o, 'hip', -0.75); ps(o, 'knee', 1.05); ps(o, 'ankle', -0.3);
  o = POSE.jumpCrouch = newPose();
  ps(o, 'hip', -0.7); ps(o, 'knee', 1.2); ps(o, 'ankle', -0.45); ps(o, 'shoulder', 0.7, 0, 0.1); ps(o, 'elbow', -0.3); pj(o, 'spine1', 0.3);
  o = POSE.jumpAir = newPose();
  ps(o, 'hip', -0.5); ps(o, 'knee', 0.7); ps(o, 'shoulder', -2.2, 0, 0.3); ps(o, 'elbow', -0.2);
}

const HUMAN_SURNAMES = ['Adler', 'Brooks', 'Castillo', 'Dvorak', 'Ellison', 'Fischer', 'Garcia', 'Hale', 'Ivanova', 'Jensen', 'Kowalski', 'Lindqvist', 'Moreau', 'Novak', 'Okafor', 'Petrov', 'Quinn', 'Reyes', 'Sato', 'Tanaka', 'Usman', 'Varga', 'Weber', 'Young', 'Zeller'];

class Human {
  constructor(o) { this.seed = o.seed !== undefined ? o.seed : (Math.random() * 4294967296) >>> 0; withSeed(this.seed, () => this.init(o)); }
  init(o) {
    this.id = ++Human.count;
    this.variant = o.variant || 'male';
    this.P = humanParams(this.variant);
    this.look = Object.assign(humanLook(this.variant), o.look || {});
    this.isDummy = this.variant === 'dummy';
    this.avatar = this.isDummy || o.procedural ? null : Avatar.vary(Avatar.get(this.variant)); this.look3 = this.avatar ? Avatar.last : 0;
    this.def = this.avatar ? avatarDef(this.avatar, this.P) : buildHumanDef(this.P);
    this.name = this.isDummy ? 'Crash Dummy ' + String(this.id).padStart(2, '0') : 'Subject ' + String(this.id).padStart(2, '0') + ' · ' + pick(HUMAN_SURNAMES);
    this.voice = this.P.female ? rand(195, 240) : rand(100, 135);
    this.parts = {}; this.partList = []; this.joints = [];
    this.cond = {}; for (const n of PART_NAMES) this.cond[n] = 100;
    this.consciousness = 100; this.vitality = 100; this.pain = 0;
    this.state = this.isDummy ? 'dummy' : 'active'; this.stateTime = 0;
    this.heading = o.yaw || 0;
    this.mode = o.mode || 'idle';
    this.home = new V3(o.position.x, o.position.y, o.position.z);
    this.balance = 1; this.balanceNow = 0; this.grounded = true; this.groundY = o.position.y; this.airTime = 0;
    this.vDes = new V3(); this.vCmd = new V3(); this.phase = 0; this.speed = 0; this.lean = 0;
    this.hTarget = this.def.standHeight; this.supportOn = true;
    this.pose = newPose(); this.tmpPose = newPose();
    this.action = null; this.stumble = null; this.held = 0; this.settle = 0; this.getupFails = 0;
    this.motorStrength = 1; this.motorStiff = 16; this.armBoost = { L: 1, R: 1 }; this.legBoost = { L: 1, R: 1 };
    this.lastSound = 0; this.lastGrunt = 0; this.blinkT = rand(2, 5); this.blinking = 0;
    this.look2 = { yaw: 0, pitch: 0 }; this.wander = null; this.idleT = rand(1, 3);
    this.lastStepSign = 0; this.jumping = 0; this.lastHitBy = null;
    this.buildPhysics(o.position, this.heading);
    this.gait = new Gait(this); this.crawl = this.isDummy ? null : new Crawl(this); this.expr = this.isDummy ? null : new Expr(this); this.fear = 0;
    this.vis = this.avatar ? Avatar.buildVis(this.avatar, this.def) : buildHumanMesh(this.def, this.P, this.look);
    if (!this.isDummy) Blood.setup(this);
    G.scene.add(this.vis.root);
    this._p = new V3(); this._q = new Q4();
    G.humans.push(this);
    this.computeTargets(0);
    this.syncVisual(1);
  }

  buildPhysics(pos, yaw) {
    const qy = new CQ().setFromAxisAngle(new CV3(0, 1, 0), yaw);
    const mask = GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.PLAYER | GROUP.BALLOON;
    for (const n of PART_NAMES) {
      const d = this.def.parts[n];
      const b = new CANNON.Body({ mass: d.mass, material: Phys.mats.human, collisionFilterGroup: GROUP.HUMAN, collisionFilterMask: mask, linearDamping: 0.04, angularDamping: 0.22, allowSleep: false });
      for (const sh of d.shapes) {
        const shape = sh.t === 'box' ? new CANNON.Box(new CV3(sh.h[0], sh.h[1], sh.h[2])) : new CANNON.Sphere(sh.r);
        b.addShape(shape, new CV3(sh.o[0], sh.o[1], sh.o[2]));
      }
      if (d.boost !== 1) { b.inertia.scale(d.boost, b.inertia); b.invInertia.set(1 / b.inertia.x, 1 / b.inertia.y, 1 / b.inertia.z); b.updateInertiaWorld(true); }
      const wp = qy.vmult(toC(d.pos));
      b.position.set(pos.x + wp.x, pos.y + wp.y, pos.z + wp.z); b.quaternion.copy(qy);
      b.ud = { type: 'human', human: this, part: n, limb: /^(thigh|shin|foot)/.test(n) ? 1 : /^(upperArm|foreArm|hand)/.test(n) ? 2 : n === 'pelvis' ? 3 : 0 };
      b.addEventListener('collide', (e) => this.onCollide(n, b, e));
      Phys.add(b, true);
      this.parts[n] = { name: n, body: b, def: d };
      this.partList.push(this.parts[n]);
    }
    for (const jd of this.def.joints) {
      const A = this.parts[jd.parent].body, Bb = this.parts[jd.child].body;
      const c = this.makeJoint(jd, { body: A, bind: this.def.parts[jd.parent].pos }, { body: Bb, bind: this.def.parts[jd.child].pos }, jd.pos);
      const side = /L$/.test(jd.name) ? 'L' : /R$/.test(jd.name) ? 'R' : '';
      const limb = /shoulder|elbow|wrist/.test(jd.name) ? 'arm' : /hip|knee|ankle/.test(jd.name) ? 'leg' : 'core';
      this.joints.push({ name: jd.name, def: jd, c, pb: A, cb: Bb, target: new CQ(), base: new CQ(), abs: null, rel: new CV3(), torque: jd.torque, side, limb, child: jd.child, str: 1, isHip: /^hip/.test(jd.name), gain: 1 });
    }
    // a muscle turns everything that hangs from its joint, not just the next bone
    const CH = { shoulder: ['upperArm', 'foreArm', 'hand'], elbow: ['foreArm', 'hand'], wrist: ['hand'], hip: ['thigh', 'shin', 'foot'], knee: ['shin', 'foot'], ankle: ['foot'] };
    for (const j of this.joints) {
      const l = CH[j.name.replace(/[LR]$/, '')]; if (!l) continue; let I = 0;
      for (const n of l) { const p = this.parts[n + j.side], r = p.def.pos.distanceTo(j.def.pos); I += p.body.inertia.x + p.body.mass * r * r; }
      j.gain = clamp(I / j.cb.inertia.x, 1, 30);
    }
  }

  // joint between two bodies whose frames are given in bind space (severed parts get theirs rebuilt, see slice.js)
  makeJoint(jd, a, b, piv) {
    return Phys.addConstraint(new RagdollJoint(a.body, toC(piv.clone().sub(a.bind)), b.body, toC(piv.clone().sub(b.bind)), {
      coneAxisA: toC(jd.coneA), coneAxisB: toC(jd.coneB), coneAngle: jd.cone,
      twistAxisA: jd.twist ? toC(jd.twist) : undefined, twistAxisB: jd.twist ? toC(jd.twist) : undefined, twistAngle: jd.twist ? jd.twistAngle : undefined,
      hingeAxis: jd.hinge ? new CV3(1, 0, 0) : undefined,
    }));
  }

  get pelvis() { return this.parts.pelvis.body; }
  get conscious() { return this.state !== 'unconscious' && this.state !== 'dummy'; }
  center(out) { return toT(this.parts.chest.body.position, out || new V3()); }

  // ------------------------------------------------------------ per substep
  physicsStep(h) {
    if (!this.isDummy) this.gait.step(h);
    if (this.state === 'crawl') this.crawl.step(h);
    this.applyMotors(h);
    if (this.balanceNow > 0) this.applyBalance(h);
    if (this.slope && !this.held && this.state !== 'active') this.tumble(h);
  }

  // Stairs and steep slopes under someone who is down: which way is downhill, and how steep?
  findSlope(dt) {
    const down = this.state === 'fallen' || this.state === 'unconscious' || this.state === 'dummy'; this.slopeT = (this.slopeT || 0) - dt; if (this.slopeT > 0) return; this.slopeT = 0.1;
    let s = null; if ((down || this.state === 'active') && !this.held && !this.inMachine && G.gravityOn) {
      const p = this.parts.pelvis.body.position, q = this.parts.chest.body.position, x = (p.x + q.x) / 2, y = (p.y + q.y) / 2, z = (p.z + q.z) / 2, d = 0.75, up = this.state === 'active' ? 0.2 : 0.9, ray = (dx, dz) => { const r = Phys.raycast(_wka.set(x + dx, y + up, z + dz), _wkb.set(x + dx, y - 2.4, z + dz), GROUP.STATIC); return r ? r.point.y : null; };
      const c = ray(0, 0), a = ray(d, 0), b = ray(-d, 0), e = ray(0, d), f = ray(0, -d);
      if (c !== null && a !== null && b !== null && e !== null && f !== null) { const gx = (b - a) / (2 * d), gz = (f - e) / (2 * d), g = Math.hypot(gx, gz); if (g > 0.23 && g < 1.4 && Math.abs(c - (Math.abs(gx) > Math.abs(gz) ? (a + b) / 2 : (e + f) / 2)) < 0.3) s = { x: gx / g, z: gz / g, g }; }
    }
    const limp = (!!s && down) || this.state === 'crawl'; if (limp !== !!this.limpMat) { this.limpMat = limp; for (const p of this.partList) p.body.material = limp ? Phys.mats.limp : Phys.mats.human; } this.slope = s;
  }
  // head over heels: gravity keeps the body going downhill, and what catches on a step makes it turn over
  tumble(h) {
    const s = this.slope; let vx = 0, vy = 0, vz = 0, x = 0, y = 0, z = 0, M = 0; const l = this.partList, cut = this.cutS;
    for (const p of l) { const b = p.body, m = b.mass; if (b.type !== CANNON.Body.DYNAMIC || (cut && cut.lost.has(p.name))) continue; M += m; vx += b.velocity.x * m; vy += b.velocity.y * m; vz += b.velocity.z * m; x += b.position.x * m; y += b.position.y * m; z += b.position.z * m; } if (!M) return;
    vx /= M; vy /= M; vz /= M; x /= M; y /= M; z /= M; const v = vx * s.x + vz * s.z, top = 3 + 4 * Math.min(1, s.g), push = v < top ? (5.5 + 4 * s.g) * Math.min(1, top - v) * h : 0, w = clamp(v / 0.42, 2.2, 8), k = Math.min(1, 3.2 * h), ox = s.z * w, oz = -s.x * w;
    for (const p of l) { const b = p.body; if (b.type !== CANNON.Body.DYNAMIC || (cut && cut.lost.has(p.name))) continue; const rx = b.position.x - x, ry = b.position.y - y, rz = b.position.z - z, c = b.velocity; c.x += s.x * push + (-oz * ry - (c.x - vx)) * k; c.y += (oz * rx - ox * rz - (c.y - vy)) * k; c.z += s.z * push + (ox * ry - (c.z - vz)) * k; }
  }

  applyMotors(h) {
    const S = this.motorStrength, k = this.motorStiff;
    if (S <= 0) return;
    const DYN = CANNON.Body.DYNAMIC, calm = this.state === 'active' && !this.action && this.gait && this.gait.live;
    for (const j of this.joints) {
      if (j.cut || j.limp || j.abs) continue; // severed, or stepping (Gait.follow moves the legs)
      const P = j.pb, C = j.cb;
      const pDyn = P.type === DYN, cDyn = C.type === DYN;
      if (!pDyn && !cDyn) continue;
      const boost = j.limb === 'arm' ? this.armBoost[j.side] : j.limb === 'leg' ? this.legBoost[j.side] : 1;
      const maxImp = j.torque * S * j.str * boost * h;
      if (k > 0) { qmul(P.quaternion, j.target, _qd); quatError(_qd, C.quaternion, _e); } else _e.set(0, 0, 0);
      const kk = k * Math.min(1.6, boost);
      // the pose itself is moving: turn along with it
      P.quaternion.vmult(j.rel, _ff); _dw.set(_e.x * kk + _ff.x - (C.angularVelocity.x - P.angularVelocity.x), _e.y * kk + _ff.y - (C.angularVelocity.y - P.angularVelocity.y), _e.z * kk + _ff.z - (C.angularVelocity.z - P.angularVelocity.z));
      const m = Math.sqrt(_dw.x * _dw.x + _dw.y * _dw.y + _dw.z * _dw.z);
      if (m < 1e-5) continue;
      _n.set(_dw.x / m, _dw.y / m, _dw.z / m);
      // while balancing, the trunk controller absorbs most of the hip reaction (stance-hip control)
      const pr = (j.isHip && this.balanceNow > 0) ? 1 - 0.85 * this.balanceNow : 1;
      let kEff = 0;
      if (cDyn) { C.invInertiaWorld.vmult(_n, _t1); kEff += _t1.dot(_n); }
      if (pDyn) { P.invInertiaWorld.vmult(_n, _t2); kEff += _t2.dot(_n) * pr; }
      if (kEff <= 0) continue;
      let J = (m / kEff) * 0.6 * (calm && j.limb === 'arm' ? Math.max(1, j.gain * 0.62) : 1);
      if (J > maxImp) J = maxImp;
      if (cDyn) { C.angularVelocity.x += _t1.x * J; C.angularVelocity.y += _t1.y * J; C.angularVelocity.z += _t1.z * J; }
      if (pDyn) { const Jp = J * pr; P.angularVelocity.x -= _t2.x * Jp; P.angularVelocity.y -= _t2.y * Jp; P.angularVelocity.z -= _t2.z * Jp; }
    }
  }

  upright(b, q, k, maxAcc, h, over) {
    if (b.type !== CANNON.Body.DYNAMIC) return;
    quatError(q, b.quaternion, _e); const o = over || 1; // over: the joints pass part of the turn on to the neighbours, so ask for more
    let dx = (_e.x * k - b.angularVelocity.x) * o, dy = (_e.y * k - b.angularVelocity.y) * o, dz = (_e.z * k - b.angularVelocity.z) * o;
    const m = Math.sqrt(dx * dx + dy * dy + dz * dz), lim = maxAcc * h;
    if (m > lim) { const s = lim / m; dx *= s; dy *= s; dz *= s; }
    b.angularVelocity.x += dx; b.angularVelocity.y += dy; b.angularVelocity.z += dz;
  }

  applyBalance(h) {
    const pel = this.parts.pelvis.body, ch = this.parts.chest.body, hd = this.parts.head.body;
    const bal = this.balanceNow;
    const W = this.gait, live = W.live; // the gait moves the hips and shoulders; otherwise simply stay upright
    yawQuat(this.heading, _qy);
    if (!live) { _ql.setFromAxisAngle(_xAxis, this.lean); qmul(_qy, _ql, _qt); }
    this.upright(pel, live ? W.qPel : _qy, live ? 15 : 11, (live ? 700 : 320) * bal, h, live ? 2.6 : 1);
    this.upright(ch, live ? W.qCh : _qt, live ? 14 : 11, (live ? 400 : 240) * bal, h, live ? 1.8 : 1);
    if (!this.supportOn || !this.grounded) return;
    const M = this.def.massTotal;
    const err = live ? W.gy + this.hTarget + W.dy - pel.position.y : this.groundY + this.hTarget - pel.position.y;
    const vy = (pel.velocity.y + ch.velocity.y) * 0.5;
    let Fy = live ? M * (9.81 * 0.97 + 95 * err + 17 * (W.vy - vy) + W.ay) * lerp(bal, 1, 0.75) : M * (9.81 * 0.8 + 75 * err - 14 * vy) * bal;
    Fy = clamp(Fy, 0, M * 9.81 * 3);
    pel.force.y += Fy * 0.6; ch.force.y += Fy * 0.4;
    const sx = Math.cos(this.heading), sz = -Math.sin(this.heading), vl = live ? W.vLat : 0, al = live ? W.aLat : 0; // sway towards the standing leg
    const kv = live && !this.stumble ? 11 : 7, mx = live ? (pel.velocity.x * 0.6 + ch.velocity.x * 0.4) : pel.velocity.x, mz = live ? (pel.velocity.z * 0.6 + ch.velocity.z * 0.4) : pel.velocity.z;
    let ax = (this.vCmd.x + sx * vl - mx) * kv + sx * al, az = (this.vCmd.z + sz * vl - mz) * kv + sz * al;
    const am = Math.hypot(ax, az), lim = 14 * bal;
    if (am > lim) { ax *= lim / am; az *= lim / am; }
    pel.force.x += ax * M * 0.6; pel.force.z += az * M * 0.6; ch.force.x += ax * M * 0.4; ch.force.z += az * M * 0.4;
  }

  // ------------------------------------------------------------ per frame
  probeGround() {
    const p = this.parts.pelvis.body.position;
    const hit = Phys.raycast(new V3(p.x, p.y + 0.1, p.z), new V3(p.x, p.y - 2.2 * this.def.s, p.z), GROUP.STATIC | GROUP.PROP);
    if (hit) { this.groundY = hit.point.y; this.grounded = (p.y - hit.point.y) < this.def.standHeight + 0.22; this.groundBody = hit.body; }
    else { this.grounded = false; this.groundBody = null; }
  }

  tilt(b) { b.quaternion.vmult(_yAxis, _up); return Math.acos(clamp(_up.y, -1, 1)); }

  setState(s) {
    if (this.state === s) return;
    if (this.isDummy && s !== 'dummy') return; if (this.state === 'getup' && s === 'active' && Math.random() < 0.6) Talk.say(this, 'getup', { p: 1 });
    this.state = s; this.stateTime = 0; this.settle = 0;
    if (s === 'fallen') { this.action = null; this.stumble = null; }
    if (s === 'getup') {
      const pel = this.parts.pelvis.body;
      this.getupH0 = pel.position.y - this.groundY;
      const f = pel.quaternion.vmult(new CV3(0, 0, 1)), u = pel.quaternion.vmult(new CV3(0, 1, 0));
      const hz = Math.hypot(f.x, f.z) > 0.35 ? f : u;
      this.heading = Math.atan2(hz.x, hz.z);
    }
    if (s === 'unconscious') { this.action = null; this.stumble = null; }
    if (s === 'crawl') this.crawl.start();
  }
  get pinned() { const P = this.parts; return !!(P.chest.body.frozen || P.pelvis.body.frozen || P.abdomen.body.frozen || P.head.body.frozen); }
  // awake, cannot stand, and still has something to pull or push with
  canCrawl() { return !!this.crawl && !this.slain && !this.headless && this.consciousness > 25 && this.vitality > 15 && !this.held && !this.pinned && !this.inMachine && !(this.strapped > G.time) && G.gravityOn && !this.slope && !this.mate && !this.canStand() && this.crawl.can(); }

  fall() { if (this.state === 'active' || this.state === 'getup') this.setState('fallen'); }

  canStand() {
    const legOk = Math.min(this.cond.thighL, this.cond.shinL) > 18 && Math.min(this.cond.thighR, this.cond.shinR) > 18;
    return legOk && !this.noLeg && this.consciousness > 25 && this.vitality > 15 && !this.inMachine && !(this.strapped > G.time);
  }

  update(dt) {
    this.stateTime += dt;
    this.probeGround(); this.findSlope(dt);
    this.updateVitals(dt);
    const pel = this.parts.pelvis.body, ch = this.parts.chest.body;
    const legF = clamp(Math.min(this.cond.thighL, this.cond.shinL, this.cond.thighR, this.cond.shinR) / 60, 0.35, 1);
    this.armBoost.L = clamp(Math.min(this.cond.upperArmL, this.cond.foreArmL) / 40, 0.08, 1);
    this.armBoost.R = clamp(Math.min(this.cond.upperArmR, this.cond.foreArmR) / 40, 0.08, 1);
    this.legBoost.L = clamp(Math.min(this.cond.thighL, this.cond.shinL) / 40, 0.15, 1);
    this.legBoost.R = clamp(Math.min(this.cond.thighR, this.cond.shinR) / 40, 0.15, 1);
    this.balance = Math.min(1, this.balance + dt * 0.7);
    this.vDes.set(0, 0, 0);
    this.hTarget = this.def.standHeight * 0.998; this.supportOn = true;
    if (this.state !== 'active') { this.lean = 0; this.turnV = 0; }

    switch (this.state) {
      case 'active': {
        if (this.held) { this.setState('held'); break; }
        this.motorStrength = 1; this.motorStiff = 16;
        this.balanceNow = this.balance * legF;
        this.think(dt);
        // fall detection
        const tp = this.tilt(pel), tc = this.tilt(ch);
        if (!this.grounded && this.jumping <= 0) this.airTime += dt; else this.airTime = 0;
        this.jumping = Math.max(0, this.jumping - dt);
        if (!G.gravityOn) this.fall();
        else if (tp > 0.85 * (0.6 + 0.4 * this.balance) + 0.1 || tc > 1.05) this.fall();
        else if (this.airTime > 0.45) this.fall();
        else if (this.grounded && pel.position.y - this.groundY < this.def.standHeight * 0.55 && this.jumping <= 0) this.fall();
        else if (!this.canStand()) this.fall();
        break;
      }
      case 'fallen': {
        if (this.held) { this.setState('held'); break; }
        const t = this.stateTime;
        this.motorStrength = t < 1.0 ? 0.35 : 0.12; this.motorStiff = t < 1.0 ? 10 : 6;
        this.balanceNow = 0;
        const sp = Math.hypot(pel.velocity.x, pel.velocity.y, pel.velocity.z) + Math.hypot(ch.velocity.x, ch.velocity.y, ch.velocity.z) * 0.5;
        if (sp < 0.6 && !(this.slope && this.stateTime < 40)) this.settle += dt; else this.settle = 0;
        if (!G.gravityOn) { this.motorStrength = 0.3; this.motorStiff = 7; }
        else if (this.pinned) { /* body frozen in place: hang there */ }
        else if (this.settle > 0.9 && this.stateTime > 1.4 && this.canStand()) this.setState('getup');
        else if (this.settle > 0.5 && this.stateTime > 1.6 && this.canCrawl() && pel.position.y - this.groundY < 0.5) this.setState('crawl');
        break;
      }
      case 'crawl': {
        if (this.held) { this.setState('held'); break; }
        this.motorStrength = 0.75; this.motorStiff = 9; this.balanceNow = 0; const fast = Math.hypot(ch.velocity.x, ch.velocity.y, ch.velocity.z);
        if (!this.canCrawl() || fast > 2.8 || ch.position.y - this.groundY > 0.75) { this.setState('fallen'); break; }
        this.crawl.think(dt); break;
      }
      case 'getup': {
        if (this.held) { this.setState('held'); break; }
        const dur = 1.5 + this.getupFails * 0.2;
        const t = this.stateTime / dur;
        this.motorStrength = 1.4 + this.getupFails * 0.2; this.motorStiff = 13;
        this.balanceNow = smoothstep(0.0, 0.5, t) * legF;
        this.hTarget = lerp(this.getupH0, this.def.standHeight * 0.97, smoothstep(0.12, 0.85, t));
        if (t >= 1) { this.getupFails = 0; this.balance = 0.8; this.setState('active'); }
        else if (t > 0.75 && this.tilt(pel) > 1.0) { this.getupFails = Math.min(4, this.getupFails + 1); this.setState('fallen'); }
        if (!this.canStand()) this.setState('fallen');
        break;
      }
      case 'held': {
        this.motorStrength = 0.5; this.motorStiff = 8; this.balanceNow = 0;
        if (!this.held) this.setState('fallen');
        if (Math.random() < dt * 0.6 && G.time - this.lastGrunt > 1.5) { Voice.cry(this, 0.5); this.lastGrunt = G.time; }
        break;
      }
      case 'unconscious': {
        this.motorStrength = 0.05; this.motorStiff = 0; this.balanceNow = 0;
        if (this.consciousness > 35 && this.vitality > 15) { this.setState(this.held ? 'held' : 'fallen'); }
        break;
      }
      case 'dummy': {
        this.motorStrength = 0.12; this.motorStiff = 0; this.balanceNow = 0;
        break;
      }
    }
    // smooth commanded velocity
    const a = 1 - Math.exp(-dt * (this.stumble ? 9 : this.mate && this.pairing.k > 0 ? 10 : this.state === 'active' ? 3.4 : 6)); // a person needs a step or two to get up to speed
    this.vCmd.x = lerp(this.vCmd.x, this.vDes.x, a); this.vCmd.z = lerp(this.vCmd.z, this.vDes.z, a);
    this.computeTargets(dt);
  }

  updateVitals(dt) {
    if (this.headless) { this.cond.head = 0; this.consciousness = -100; }
    if (this.slain) { this.consciousness = -100; this.vitality = 0; this.pain = 0; if (this.state !== 'unconscious') this.knockOut(); return; }
    let v = 0, wsum = 0;
    for (const n of PART_NAMES) { const w = PART_WEIGHT[n] || 0.4 / 12; v += this.cond[n] * w; wsum += w; }
    this.vitality = v / wsum;
    if (this.cond.head <= 0 || this.cond.chest <= 0) this.vitality = Math.min(this.vitality, 10);
    this.pain = Math.max(0, this.pain - dt * 8);
    let maxC = 30 + this.cond.head * 0.7;
    if (this.blood && this.blood.loss > 0) { // haemorrhage: weakness past ~15% loss, collapse near 35-40%
      const f = this.blood.loss / this.blood.vol;
      this.vitality = Math.min(this.vitality, 100 * (1 - smoothstep(0.12, 0.42, f)));
      maxC = Math.min(maxC, 100 * (1 - smoothstep(0.2, 0.38, f)));
      if (this.consciousness > maxC) this.consciousness = Math.max(maxC, this.consciousness - dt * 20);
    }
    if (this.state === 'unconscious') { if (this.vitality > 15) this.consciousness = Math.min(maxC, this.consciousness + dt * 7); }
    else if (!this.isDummy) this.consciousness = Math.min(maxC, this.consciousness + dt * 4);
    if (!this.isDummy && this.state !== 'unconscious' && (this.consciousness <= 0 || this.vitality < 15)) this.knockOut();
  }

  knockOut() {
    if (this.isDummy) return;
    this.consciousness = Math.min(this.consciousness, 0);
    this.setState('unconscious');
  }

  // ------------------------------------------------------------ AI
  think(dt) {
    const pel = this.parts.pelvis.body;
    const pp = G.player ? G.player.eyePos() : null;
    let want = new V3();
    let run = false;
    if (this.action) this.runAction(dt);
    if (this.action && !(this.stumble && this.action.name === 'flinch')) { // busy
    } else if (this.stumble) { // a few quick steps that die out
      const q = this.stumble; if (!q.T) q.T = q.t;
      want.copy(q.vel).multiplyScalar(0.3 + 0.7 * clamp(q.t / q.T, 0, 1));
      this.stumble.t -= dt;
      if (this.stumble.t <= 0) this.stumble = null;
    } else if (this.mate) { Admin.steer(this, want);
    } else if (this.mode === 'wander') {
      if (!this.wander || this.idleT > 0) {
        this.idleT -= dt;
        if (this.idleT <= 0 && !this.wander) {
          const a = rand(0, PI * 2), r = rand(2, 9);
          const tx = clamp(this.home.x + Math.cos(a) * r, G.bounds.minX + 2, G.bounds.maxX - 2), tz = clamp(this.home.z + Math.sin(a) * r, G.bounds.minZ + 2, G.bounds.maxZ - 2);
          this.wander = { x: tx, z: tz, t: 12 };
        }
      }
      if (this.wander) {
        const dx = this.wander.x - pel.position.x, dz = this.wander.z - pel.position.z, d = Math.hypot(dx, dz);
        this.wander.t -= dt;
        if (d < 0.6 || this.wander.t <= 0) { this.wander = null; this.idleT = rand(1.5, 4); }
        else want.set(dx / d, 0, dz / d).multiplyScalar(1.15 * this.gait.st.speed * clamp(d / 1.1, 0.45, 1));
      }
    } else if (this.mode === 'stroll') { Crowd.steer(this, want, dt); run = this.fleeT > 0;
    } else if (this.mode === 'follow' && pp) {
      const dx = pp.x - pel.position.x, dz = pp.z - pel.position.z, d = Math.hypot(dx, dz);
      if (d > 2.6) { run = d > 8; want.set(dx / d, 0, dz / d).multiplyScalar(run ? 3.0 : 1.35 * clamp((d - 2.1) / 0.9, 0.5, 1)); }
    }
    // personal space: steer around other people, stop if someone is right in the way
    if (!this.stumble && Math.hypot(want.x, want.z) > 0.1) {
      const ws = Math.hypot(want.x, want.z);
      let sx = 0, sz = 0, blocked = false;
      for (const o of G.humans) {
        if (o === this || o.removed || o === this.mate) continue;
        const op = o.parts.pelvis.body.position;
        const dx = op.x - pel.position.x, dz = op.z - pel.position.z, d = Math.hypot(dx, dz);
        if (d > 4.5 || d < 1e-3 || Math.abs(op.y - pel.position.y) > 1.2) continue;
        const ahead = (dx * want.x + dz * want.z) / (d * ws);
        if (ahead > 0.6 && d < 0.8) blocked = true;
        if (d < 1.1 && ahead > -0.2) { const k = (1.1 - d) * 0.9; sx -= dx / d * k; sz -= dz / d * k; }
        // look ahead: how closely will we pass, and when? Both see the same answer mirrored, so both step aside the right way
        const wx = want.x - o.vCmd.x, wz = want.z - o.vCmd.z, w2 = wx * wx + wz * wz; if (w2 < 0.04) continue;
        const tc = (dx * wx + dz * wz) / w2; if (tc <= 0 || tc > 3) continue;
        let mx = dx - wx * tc, mz = dz - wz * tc; const m = Math.hypot(mx, mz), room = 0.95; if (m > room) continue;
        if (m < 0.06) { mx = dz / d; mz = -dx / d; } else { mx /= m; mz /= m; } // dead ahead: everyone keeps right
        const k = (1 - m / room) * (1 - tc / 3) * 1.3 + 0.12; sx -= mx * k; sz -= mz * k;
      }
      if (blocked) { want.set(0, 0, 0); if (this.wander) { this.wander = null; this.idleT = rand(0.6, 1.6); } }
      else if (sx || sz) {
        want.x += sx * ws; want.z += sz * ws;
        const n = Math.hypot(want.x, want.z); if (n > 1e-3) want.multiplyScalar(ws / n);
      }
    }
    // obstacle and ledge check
    const sp = Math.hypot(want.x, want.z);
    if (sp > 0.1 && !this.stumble) {
      const dir = new V3(want.x / sp, 0, want.z / sp);
      const from = toT(this.parts.chest.body.position);
      const block = Phys.raycast(from, from.clone().addScaledVector(dir, 0.9), GROUP.STATIC | GROUP.PROP);
      const far = 0.7 + Math.max(0, sp - 1.3) * 0.55, ahead = new V3(pel.position.x + dir.x * far, pel.position.y + 0.3, pel.position.z + dir.z * far);
      const floor = Phys.raycast(ahead, ahead.clone().add(new V3(0, -2.5, 0)), GROUP.STATIC | GROUP.PROP);
      if (block || !floor || this.groundY - floor.point.y > 0.6) { want.set(0, 0, 0); this.wander = null; this.idleT = rand(0.5, 1.5); }
      else if (sp > 1.1 && (Math.abs(floor.point.y - this.groundY) > 0.1 || Math.abs(this.gait.gyV) > 0.12)) want.multiplyScalar(1.1 / sp); // steps and slopes: slow down
    }
    const hurtLeg = 1 - clamp(Math.min(this.cond.thighL, this.cond.shinL, this.cond.footL, this.cond.thighR, this.cond.shinR, this.cond.footR) / 75, 0, 1);
    if (!this.stumble) want.multiplyScalar(1 - 0.5 * hurtLeg);
    this.vDes.copy(want);
    const speed = Math.hypot(this.vCmd.x, this.vCmd.z);
    // heading
    let wantYaw = this.heading;
    if (this.mate && !this.stumble) wantYaw = Admin.yaw(this);
    else if (Math.hypot(want.x, want.z) > 0.2 && !this.stumble) wantYaw = Math.atan2(want.x, want.z);
    else if (pp && !this.action && this.mode !== 'stay' && this.mode !== 'stroll') {
      const yawTo = Math.atan2(pp.x - pel.position.x, pp.z - pel.position.z);
      if (Math.abs(angleWrap(yawTo - this.heading)) > 1.0 && pp.distanceTo(toT(pel.position)) < 14) this.turningTo = yawTo;
      if (this.turningTo !== undefined) { wantYaw = this.turningTo; if (Math.abs(angleWrap(this.turningTo - this.heading)) < 0.1) this.turningTo = undefined; }
    }
    const dh = angleWrap(wantYaw - this.heading);
    this.turnV = damp(this.turnV || 0, clamp(dh * 3.2, -2.1, 2.1), 7, dt); // turning speeds up and slows down
    this.heading = angleWrap(this.heading + (Math.abs(dh) < 0.004 ? dh : this.turnV * dt)); this.gait.turn = this.turnV;
    // walk where the body faces: turn first, then go, and round corners in an arc
    const ws2 = Math.hypot(want.x, want.z);
    if (!this.stumble && ws2 > 0.2 && !(this.mate && this.pairing.stage !== 'walk')) {
      const c = Math.cos(dh), go = ws2 * clamp(0.12 + 0.95 * c, 0.1, 1), kx = Math.sin(this.heading), kz = Math.cos(this.heading), m = 0.65;
      this.vDes.set(lerp(want.x / ws2, kx, m), 0, lerp(want.z / ws2, kz, m)).normalize().multiplyScalar(go);
    }
    this.speed = speed;
    this.lean = damp(this.lean, this.stumble ? 0 : clamp(speed * 0.034, 0, 0.12) + (speed > 2 ? 0.07 : 0) + this.gait.st.lean + (this.mate ? Admin.lean(this) : 0), 5, dt);
    if (this.backT > 0 && pp && !this.stumble) { // backing away with the eyes on the danger
      this.backT -= dt; const dx = pel.position.x - pp.x, dz = pel.position.z - pp.z, d = Math.hypot(dx, dz) || 1; const wall = Phys.raycast(toT(pel.position), new V3(pel.position.x + dx / d * 0.9, pel.position.y, pel.position.z + dz / d * 0.9), GROUP.STATIC | GROUP.PROP); this.vDes.set(dx / d, 0, dz / d).multiplyScalar(wall ? 0 : 0.55); this.heading = angleWrap(this.heading + clamp(angleWrap(Math.atan2(-dx, -dz) - this.heading), -4 * dt, 4 * dt)); this.look2.yaw = damp(this.look2.yaw, 0, 6, dt);
    }
    if (this.expr && this.expr.faceT > 0 && this.expr.face && !this.expr.face.removed) { const q = this.expr.face.pelvis.position; this.expr.faceT -= dt; this.look2.yaw = damp(this.look2.yaw, clamp(angleWrap(Math.atan2(q.x - pel.position.x, q.z - pel.position.z) - this.heading), -1, 1), 6, dt); return; }
    if (this.mate) { this.look2.yaw = damp(this.look2.yaw, 0, 4, dt); this.look2.pitch = damp(this.look2.pitch, 0, 4, dt); return; }
    // look at the player; while walking only a glance now and then, otherwise where they are going
    this.glanceT = (this.glanceT || 0) - dt;
    if (this.glanceT <= 0) { this.glance = !this.glance; this.glanceT = this.glance ? rand(1.2, 3) : rand(2.5, 6); }
    if (pp) {
      const hp = this.parts.head.body.position;
      const dx = pp.x - hp.x, dy = pp.y - hp.y, dz = pp.z - hp.z;
      const hd = Math.hypot(dx, dz);
      const yawRel = angleWrap(Math.atan2(dx, dz) - this.heading);
      const near = hd < 15 && Math.abs(yawRel) < 1.9 && (this.glance || speed < 0.3 || hd < 2.5), ahead = speed > 0.3 ? clamp(this.turnV * 0.3, -0.5, 0.5) : 0;
      this.look2.yaw = damp(this.look2.yaw, near ? clamp(yawRel, -1.0, 1.0) : ahead, 4, dt);
      this.look2.pitch = damp(this.look2.pitch, near ? clamp(-Math.atan2(dy, hd), -0.5, 0.5) : speed > 0.3 ? 0.06 : 0, 4, dt);
    }
  }

  doAction(name) {
    if (this.state !== 'active') return false;
    const dur = { punch: 0.6, kick: 0.85, wave: 2.6, jump: 1.3, cower: 3.0, flinch: 0.35, slap: 0.95 }[name] || 1;
    this.action = { name, t: 0, dur, fired: false };
    if (name === 'punch' || name === 'kick' || name === 'slap') SFX.whoosh(this.center(), 0.25, 0.3);
    return true;
  }

  runAction(dt) {
    const A = this.action;
    A.t += dt;
    if (A.name === 'jump') {
      if (!A.fired && A.t > 0.3) {
        A.fired = true; this.jumping = 0.9; A.up = 3.1;
        const fwd = new V3(Math.sin(this.heading), 0, Math.cos(this.heading));
        for (const p of this.partList) { p.body.velocity.y = A.up; p.body.velocity.x += fwd.x * 0.8; p.body.velocity.z += fwd.z * 0.8; }
        SFX.whoosh(this.center(), 0.3, 0.3);
      }
      if (A.fired && this.jumping > 0) {
        const pel = this.parts.pelvis.body;
        if (A.t > 0.5 && pel.velocity.y < 0 && pel.position.y - this.groundY < this.def.standHeight + 0.02) { this.jumping = 0; A.land = A.t; A.dur = A.t + 0.5; } // touch-down
        else this.supportOn = false;
      }
    }
    if (A.name === 'kick' || A.name === 'punch' || A.name === 'slap') this.vDes.set(0, 0, 0);
    if (A.t >= A.dur) this.action = null;
  }

  // ------------------------------------------------------------ pose targets
  computeTargets(dt) {
    const o = this.pose, T = G.time;
    switch (this.state) {
      case 'active': {
        poseCopy(o, POSE.stand);
        this.gait.arms(o);
        if (this.stumble) { ps(o, 'shoulder', -0.6, 0, 0.6); ps(o, 'elbow', -0.5); }
        if (this.action) this.applyAction(o);
        if (this.mate) Admin.pose(this, o);
        break;
      }
      case 'fallen': {
        if (!G.gravityOn) { this.flailPose(o, T * 0.45); break; }
        poseCopy(o, this.stateTime < 1.0 ? POSE.brace : POSE.lie);
        if (this.stateTime >= 1.0) { const w = Math.sin(T * 0.9 + this.id) * 0.05; padd(o, 'neck', w); }
        break;
      }
      case 'crawl': { poseCopy(o, POSE.lie); this.crawl.pose(o); break; }
      case 'getup': {
        const t = this.stateTime / (1.5 + this.getupFails * 0.2);
        poseCopy(o, POSE.crouch);
        poseLerp(o, POSE.stand, smoothstep(0.4, 0.95, t));
        break;
      }
      case 'held': {
        this.flailPose(o, T); poseLerp(o, POSE.stand, 0.8 * smoothstep(1.2, 3, this.stateTime)); // kicks at first, then hangs still
        break;
      }
      default:
        poseCopy(o, POSE.lie);
    }
    const X = this.expr && (this.state === 'active' || this.state === 'fallen') ? this.expr : null; if (X) X.apply(o, dt);
    for (let i = 0; i < this.joints.length; i++) {
      const e = o[i], j = this.joints[i]; _rq.copy(j.base); j.base.setFromEuler(e[0], e[1], e[2], 'XYZ'); if (X && j.limb === 'arm') X.blend(j.name, j.base); j.target.copy(j.base); j.abs = null;
      // how fast the pose itself is turning, so the muscles move with it instead of trailing behind
      if (this.state === 'active' && this.stateTime > 0.2 && dt > 0.002 && !this.action) {
        _rq.x = -_rq.x; _rq.y = -_rq.y; _rq.z = -_rq.z; qmul(j.base, _rq, _rq); const q = _rq.w < 0 ? -2 / dt : 2 / dt, m = Math.hypot(_rq.x, _rq.y, _rq.z) * 2 / dt, c = m > 6 ? 6 / m : 1;
        j.rel.set(lerp(j.rel.x, _rq.x * q * c, 0.5), lerp(j.rel.y, _rq.y * q * c, 0.5), lerp(j.rel.z, _rq.z * q * c, 0.5));
      } else j.rel.set(0, 0, 0);
      j.str = clamp(this.cond[j.child] / 35, 0.12, 1);
    }
  }

  // arms and legs paddle around (being carried, or floating in zero gravity)
  flailPose(o, T) {
    poseCopy(o, POSE.stand);
    for (const [side, ph] of [['L', 0], ['R', 2.1]]) {
      const sg = side === 'L' ? 1 : -1;
      pj(o, 'shoulder' + side, -0.7 + 0.9 * Math.sin(T * 6.5 + ph), 0, (0.5 + 0.35 * Math.sin(T * 4.7 + ph)) * sg);
      pj(o, 'elbow' + side, -0.7 - 0.5 * Math.sin(T * 7.9 + ph));
      pj(o, 'hip' + side, -0.45 + 0.55 * Math.sin(T * 5.5 + ph * 1.5));
      pj(o, 'knee' + side, 0.7 + 0.55 * Math.sin(T * 5.5 + ph * 1.5 + 1));
    }
    pj(o, 'spine1', 0.15 * Math.sin(T * 3)); pj(o, 'neck', 0.2 * Math.sin(T * 2.3), 0.4 * Math.sin(T * 1.7));
  }

  applyAction(o) {
    const A = this.action, t = A.t;
    switch (A.name) {
      case 'punch': {
        this.armBoost.R *= t > 0.12 && t < 0.35 ? 2.6 : 1.4;
        if (t < 0.15) { pj(o, 'shoulderR', 0.35, 0, 0.1); pj(o, 'elbowR', -2.0); pj(o, 'spine2', 0, -0.3); pj(o, 'shoulderL', -0.6, 0, 0.3); pj(o, 'elbowL', -1.6); }
        else if (t < 0.34) { pj(o, 'shoulderR', -1.5, 0.3, 0.15); pj(o, 'elbowR', -0.06); pj(o, 'wristR', 0); pj(o, 'spine2', 0, 0.38); pj(o, 'spine1', 0.1, 0.12); pj(o, 'shoulderL', -0.5, 0, 0.3); pj(o, 'elbowL', -1.7); }
        else { const k = smoothstep(0.34, 0.6, t); pj(o, 'shoulderR', lerp(-1.5, 0.03, k), 0, lerp(0.15, -0.07, k)); pj(o, 'elbowR', lerp(-0.06, -0.16, k)); pj(o, 'spine2', 0, lerp(0.38, 0, k)); }
        break;
      }
      case 'slap': { // open right hand: wind up out to the side, swing flat across at face height, follow through
        const T = t / A.dur; this.armBoost.R *= T < 0.6 ? 3.4 : 1.6;
        if (T < 0.4) { const k = smoothstep(0, 0.3, T); pj(o, 'shoulderR', -0.3 * k, 0, -1.5 * k); pj(o, 'elbowR', -1.1 * k); pj(o, 'spine2', 0, -0.36 * k); pj(o, 'spine1', 0, -0.12 * k); } // hand up beside the head
        else if (T < 0.6) { const k = smoothstep(0.4, 0.52, T); pj(o, 'shoulderR', lerp(-0.3, -1.45, k), lerp(0, 0.45, k), lerp(-1.5, 0.25, k)); pj(o, 'elbowR', lerp(-1.1, -0.1, k)); pj(o, 'spine2', 0, lerp(-0.36, 0.45, k)); pj(o, 'spine1', 0.05, lerp(-0.12, 0.16, k)); } // flat sweep across at face height
        else { const k = smoothstep(0.6, 1, T); pj(o, 'shoulderR', lerp(-1.45, 0.03, k), lerp(0.45, 0, k), lerp(0.25, -0.07, k)); pj(o, 'elbowR', lerp(-0.1, -0.16, k)); pj(o, 'spine2', 0, lerp(0.45, 0, k)); }
        pj(o, 'shoulderL', -0.35, 0, 0.25); pj(o, 'elbowL', -1.2); // the other hand up as a guard
        break;
      }
      case 'kick': {
        this.legBoost.R *= t > 0.18 && t < 0.45 ? 2.4 : 1.3;
        this.armBoost.L *= 1.2;
        if (t < 0.2) { pj(o, 'hipR', 0.35); pj(o, 'kneeR', 1.3); pj(o, 'spine1', 0.1); }
        else if (t < 0.45) { pj(o, 'hipR', -1.45); pj(o, 'kneeR', 0.05); pj(o, 'ankleR', 0.3); pj(o, 'spine1', -0.22); ps(o, 'shoulder', -0.4, 0, 0.7); }
        else { const k = smoothstep(0.45, 0.85, t); pj(o, 'hipR', lerp(-1.45, -0.02, k)); pj(o, 'kneeR', lerp(0.6, 0.05, k)); }
        break;
      }
      case 'wave': {
        pj(o, 'shoulderR', -0.25, 0, -2.45); pj(o, 'elbowR', -0.95 - 0.45 * Math.sin(t * 9)); pj(o, 'wristR', 0, 0, 0.2);
        padd(o, 'neck', 0, -0.2);
        break;
      }
      case 'jump': {
        if (t < 0.3) { poseLerp(o, POSE.jumpCrouch, smoothstep(0, 0.2, t)); this.hTarget *= 0.82; }
        else {
          const l = A.land ? clamp((t - A.land) / 0.5, 0, 1) : 0, k = A.land ? 1 - smoothstep(0, 0.7, l) : smoothstep(0.3, 0.42, t);
          poseLerp(o, POSE.jumpAir, 0.7 * k);
          if (A.land) this.hTarget *= 1 - 0.17 * Math.sin(PI * Math.pow(l, 0.6)); // knees give, then straighten
        }
        this.legBoost.L *= 1.5; this.legBoost.R *= 1.5;
        break;
      }
      case 'cower': {
        poseLerp(o, POSE.cower, smoothstep(0, 0.3, t) * (1 - smoothstep(A.dur - 0.4, A.dur, t)));
        this.hTarget *= 1 - 0.22 * smoothstep(0, 0.3, t) * (1 - smoothstep(A.dur - 0.4, A.dur, t));
        break;
      }
      case 'flinch': {
        const k = Math.sin(clamp(t / A.dur, 0, 1) * PI);
        padd(o, 'spine1', 0.25 * k); padd(o, 'neck', 0.3 * k); padd(o, 'shoulderL', -0.4 * k, 0, 0.2 * k); padd(o, 'shoulderR', -0.4 * k, 0, -0.2 * k); padd(o, 'elbowL', -0.8 * k); padd(o, 'elbowR', -0.8 * k);
        break;
      }
    }
  }

  // ------------------------------------------------------------ interactions
  onCollide(part, body, e) {
    const other = e.body;
    if (other.ud && (other.ud.human === this || (this.mate && other.ud.human === this.mate))) return;
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (this.cutS) { // severed pieces only make a mess; they no longer hurt anyone
      Slice.onImpact(this, part, body, e, v);
      if (this.cutS.lost.has(part)) { if (v > 1.6 && G.time - this.lastSound > 0.09) { this.lastSound = G.time; SFX.impact(toT(body.position), clamp(v / 12, 0.08, 0.7), 'body'); } return; }
    }
    if (other.ud && other.ud.prop && other.ud.prop.key === 'car' && v > 2.5 && this.state !== 'held') { // run over
      this.fall(); if (G.time - (this.hitCar || -9) > 0.8) { this.hitCar = G.time; this.damage(part, (v - 1.5) * 3.4, 'impact'); if (!this.isDummy && v > 4.5) Blood.onImpact(this, part, body, e, v + 5, false); SFX.impact(toT(body.position), 1, 'body'); if (v > 13 && !this.isDummy) this.consciousness = Math.min(this.consciousness, -5); }
    }
    if (v < 1.6) return;
    if (v > 2.6 && G.time - this.lastSound > 0.09) { this.lastSound = G.time; SFX.impact(toT(body.position), clamp(v / 12, 0.1, 1), 'body'); }
    const soft = other.material === Phys.mats.mat || other.material === Phys.mats.tramp;
    if (this.limpMat && v > 3.6 && v <= 8 && other.type === CANNON.Body.STATIC) { this.damage(part, (v - 3.6) * 1.1, 'impact'); if (v > 5 && !this.isDummy) Blood.onImpact(this, part, body, e, v + 3, false); } // edges of steps hurt
    if (v > 8) { this.damage(part, (v - 8) * (soft ? 0.3 : 2.4), 'impact'); if (!this.isDummy) Blood.onImpact(this, part, body, e, v, soft); }
    if (this.state !== 'active') return;
    const oud = other.ud || {};
    let k = 0;
    if (oud.type === 'player') { k = v * 0.12; if (v > 1.7) Talk.say(this, 'bump', { p: 1 }); }
    else if (oud.type === 'human') {
      const o = oud.human; let c = v;
      // two people on their feet: what counts is how fast the bodies meet, not a hand or foot that happens to be swinging
      if (o.state === 'active' && !(o.action && (o.action.name === 'punch' || o.action.name === 'kick'))) {
        const a = this.parts.pelvis.body.velocity, b = o.parts.pelvis.body.velocity; c = Math.min(v, Math.hypot(a.x - b.x, a.z - b.z) * 0.6);
      }
      k = c * 0.35;
    }
    else if (other.type === CANNON.Body.KINEMATIC) k = v * 0.65; // moving machinery does not give way
    else if (other.type === CANNON.Body.DYNAMIC) k = v * Math.min(other.mass, 150) / 75;
    if (k > 0.35) {
      const dir = new V3(body.position.x - other.position.x, 0, body.position.z - other.position.z);
      if (dir.lengthSq() < 1e-6) dir.set(rand(-1, 1), 0, rand(-1, 1));
      this.knock(k, dir.normalize());
    }
  }

  knock(mag, dir) {
    if (this.state !== 'active') return;
    if (mag > 2.4 || (this.balance < 0.35 && mag > 1.1) || (this.slope && mag > 0.55)) { this.fall(); this.slopeT = 0; return; } // a push that is nothing on the flat is a fall on stairs
    this.balance = Math.max(0.12, this.balance - mag * 0.38);
    if (mag > 0.35) this.stumble = { vel: new V3(dir.x, 0, dir.z).normalize().multiplyScalar(Math.min(2.4, 0.7 + mag)), t: 0.3 + mag * 0.35 };
    if (mag > 0.6 && !this.action) this.action = { name: 'flinch', t: 0, dur: 0.35 };
  }

  damage(part, amount, kind) {
    if (amount <= 0) return;
    if (this.cutS) { if (this.cutS.lost.has(part)) return; part = part.replace(/~.*$/, ''); }
    this.cond[part] = Math.max(0, this.cond[part] - amount);
    if (this.isDummy) return;
    this.consciousness = Math.max(-25, this.consciousness - amount * (part === 'head' ? 1.4 : 0.18));
    this.pain = Math.min(100, this.pain + amount); if (amount > 3) { Talk.pain(this, part, amount, kind); if (kind === 'bullet' || kind === 'blade') Talk.witness(this, toT(this.pelvis.position)); }
    if (this.conscious && amount > 3 && G.time - this.lastGrunt > 0.35) { this.lastGrunt = G.time; Voice.cry(this, clamp(amount / 20, 0.4, 1)); }
  }

  // called by weapons. impulse (N s) is applied by the caller
  hit(part, amount, dir, impulse, kind) {
    if (this.cutS && this.cutS.lost.has(part)) return; // a severed piece feels nothing
    this.damage(part, amount, kind);
    if (!this.isDummy && part === 'head' && (kind === 'bullet' || kind === 'blade')) this.consciousness = Math.min(this.consciousness, -1);
    if (this.state === 'active') this.knock(impulse / 28, dir);
    if (!this.isDummy && (this.consciousness <= 0 || this.vitality < 15)) this.knockOut();
  }

  onExplosion(f, dir) {
    for (const n of PART_NAMES) this.damage(n, f * rand(10, 34) * (n === 'head' ? 0.6 : 1), 'blast');
    if (!this.isDummy) Blood.onBlast(this, f, dir);
    if (!this.isDummy) this.consciousness = Math.max(-25, this.consciousness - f * 60);
    if (this.state === 'active' || this.state === 'getup') this.fall(); else if (this.state === 'crawl') this.setState('fallen');
    if (!this.isDummy && this.consciousness <= 0) this.knockOut();
  }

  setHeld(on) { this.held = Math.max(0, this.held + (on ? 1 : -1)); if (on && (this.state === 'active' || this.state === 'fallen' || this.state === 'getup' || this.state === 'crawl')) { this.setState('held'); Talk.say(this, 'grabbed', { p: 3 }); } }

  heal() {
    const bad = this.vitality < 80 || this.state === 'unconscious' || this.cutS || this.headless;
    for (const n of PART_NAMES) this.cond[n] = 100;
    this.consciousness = 100; this.vitality = 100; this.pain = 0; this.getupFails = 0;
    Blood.heal(this);
    Slice.restore(this);
    MC.unflatten(this); this.grind = 0; this.machineNote = null; this.strapped = 0; this._blScream = 0;
    if (this.state === 'unconscious') this.setState('fallen'); this.fear = 0; if (this.expr) this.expr.wound = null; if (bad) Talk.say(this, 'healed', { p: 2 });
  }

  // Teleport to a standing pose
  resetAt(pos, yaw) {
    this.strapped = 0;
    const qy = new CQ().setFromAxisAngle(new CV3(0, 1, 0), yaw);
    for (const p of this.partList) {
      if (this.cutS && this.cutS.lost.has(p.name)) continue; // severed parts stay where they are
      const b = p.body, wp = qy.vmult(toC(p.def.pos));
      b.position.set(pos.x + wp.x, pos.y + wp.y, pos.z + wp.z); b.quaternion.copy(qy);
      b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
      if (b.prevP) { b.prevP.copy(b.position); b.prevQ.copy(b.quaternion); }
    }
    if (this.gait) this.gait.reset();
    this.heading = yaw; this.home.copy(pos); this.balance = 1; this.vCmd.set(0, 0, 0);
    if (!this.isDummy && !this.slain) this.state = 'active'; this.stateTime = 0;
  }

  statusText() {
    switch (this.state) {
      case 'active': return this.action ? ({ punch: 'Punching', kick: 'Kicking', wave: 'Waving', jump: 'Jumping', cower: 'Cowering', flinch: 'Flinching' }[this.action.name]) :
        this.stumble ? 'Stumbling' : this.speed > 2 ? 'Running' : this.speed > 0.25 ? 'Walking' : 'Standing';
      case 'fallen': return this.pinned ? 'Frozen in place' : this.canStand() ? 'Fallen' : this.noLeg ? 'Lost a leg - cannot stand' : (this.consciousness > 25 ? 'Injured - cannot stand' : 'Dazed');
      case 'getup': return 'Getting up';
      case 'crawl': return (this.noLeg ? 'Lost a leg - ' : 'Cannot stand - ') + (this.crawl.restT > 0 ? 'catching breath' : 'crawling away');
      case 'held': return 'Held';
      case 'unconscious': return this.slain ? this.slain : this.machineNote ? this.machineNote : this.headless ? 'Deceased - head destroyed' : this.vitality < 15 ? 'Critical - unconscious' : 'Unconscious';
      case 'dummy': return 'Test dummy (passive)';
    }
    return this.state;
  }

  // ------------------------------------------------------------ visuals
  syncVisual(alpha) {
    const bones = this.vis.bones;
    for (let i = 0; i < this.partList.length; i++) {
      interpBody(this.partList[i].body, alpha, this._p, this._q);
      bones[i].position.copy(this._p); bones[i].quaternion.copy(this._q); if (this.flat && this.flat[i]) bones[i].position.y -= this.flat[i].dy;
    }
    const hb = bones[BI.head];
    this.vis.attach.position.copy(hb.position); this.vis.attach.quaternion.copy(hb.quaternion);
    // a sphere around the whole body lets the renderer skip people who are out of view (severed parts can lie anywhere)
    const m = this.vis.mesh; if (this.cutS) { m.frustumCulled = false; Slice.sync(this, alpha); return; }
    const s = m.boundingSphere || (m.boundingSphere = new THREE.Sphere()), c = bones[BI.chest].position; let r = 0; for (let i = 0; i < this.partList.length; i++) r = Math.max(r, c.distanceToSquared(bones[i].position));
    s.center.copy(c); s.radius = Math.sqrt(r) + 0.45; m.frustumCulled = true;
  }

  frameVisual(dt) {
    if (!this.isDummy) this.gait.toes(dt);
    if (this.isDummy || this.headless) return;
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinking = 0.13; this.blinkT = rand(2, 6); }
    this.blinking -= dt;
    const want = (this.state === 'unconscious' || this.blinking > 0 || this.smooch > 0.5) ? 1 : this.pain > 40 ? 0.35 : this.fear > 0.5 ? 0 : 0.06;
    this.lidK = damp(this.lidK || 0, want, this.blinking > 0 ? 45 : 14, dt);
    for (const l of this.vis.lids) if (l.morphTargetInfluences) l.morphTargetInfluences[0] = this.lidK;
    if (this.vis.face) { // facial shapes: pained expression and a slack jaw when knocked out
      const f = this.vis.mesh.morphTargetInfluences, out0 = this.state === 'unconscious';
      this.painK = damp(this.painK || 0, out0 ? 0 : clamp(Math.max((this.pain - 12) / 55, (this.fear || 0) * 0.45), 0, 1), 5, dt);
      f[1] = this.painK;
      f[2] = damp(f[2] || 0, out0 ? 0.28 : Math.max(this.painK * 0.22, this.vo ? this.vo.amp * 0.75 : this.speech && !window.VOICE_DATA && G.time < this.speech.until ? (this.speech.p >= 3 ? 0.5 : 0.3) * Math.abs(Math.sin(G.time * 11 + this.id) * Math.sin(G.time * 4.3)) + 0.05 : 0, (this.smooch || 0) * (0.1 + 0.05 * Math.sin(G.time * 1.9 + this.id))), this.speech || this.vo ? 24 : 4, dt);
    }
    // gaze: follow the player when close and in view, with small saccades; eyes roll up when unconscious
    this.sacT = (this.sacT || 0) - dt;
    if (this.sacT <= 0) { this.sacT = rand(0.5, 2.2); this.sacY = rand(-0.07, 0.07); this.sacP = rand(-0.05, 0.05); }
    const at = this.vis.attach, out = this.state === 'unconscious';
    let look = false;
    if (!out && !this.mate && G.player && G.player.eyePos) {
      _gazeQ.copy(at.quaternion).invert();
      _gazeV.copy(G.player.eyePos()).sub(at.position).applyQuaternion(_gazeQ);
      look = _gazeV.z > 0.1 && _gazeV.lengthSq() < 64;
    }
    for (let i = 0; i < this.vis.eyes.length; i++) {
      const ey = this.vis.eyes[i];
      let yaw = this.sacY || 0, pitch = this.sacP || 0;
      if (look) {
        const dx = _gazeV.x - ey.position.x, dy = _gazeV.y - ey.position.y, dz = _gazeV.z - ey.position.z;
        yaw = clamp(Math.atan2(dx, dz), -0.55, 0.55) + yaw * 0.3; pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.35, 0.35) + pitch * 0.3;
      }
      if (out) { yaw = 0; pitch = 0.3; }
      ey.userData.gy = damp(ey.userData.gy || 0, yaw, 20, dt); ey.userData.gp = damp(ey.userData.gp || 0, pitch, 20, dt);
      ey.rotation.order = 'YXZ'; ey.rotation.set(-ey.userData.gp, ey.userData.gy, 0);
    }
  }

  remove() {
    for (const p of this.partList) Phys.remove(p.body);
    if (this.cutS) { for (const f of this.cutS.frags) Phys.remove(f.body); Slice.dispose(this); }
    G.scene.remove(this.vis.root);
    if (!this.vis.shared) this.vis.mesh.geometry.dispose();
    if (this.vis.stump) this.vis.stump.geometry.dispose();
    if (this.vis.mesh.customDepthMaterial) this.vis.mesh.customDepthMaterial.dispose();
    this.vis.mats.forEach(m => m.dispose());
    this.vis.attach.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    const i = G.humans.indexOf(this); if (i >= 0) G.humans.splice(i, 1);
    this.removed = true;
  }
}
Human.count = 0;
const _gazeV = new THREE.Vector3(), _gazeQ = new THREE.Quaternion();
