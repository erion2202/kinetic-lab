'use strict';
// ---------------------------------------------------------------------------
// Walking, running and standing.
// - Footsteps are planned in the world: a planted foot stays exactly where it
//   landed until it pushes off, so feet do not slide.
// - Each leg is solved to reach its foot (two-bone IK) and the result drives the
//   ragdoll's hip, knee and ankle muscles, so pushes and injuries still matter.
// - The foot lands on the heel, rolls flat, then rises over the ball and toes.
// - Hips bob, sway over the standing leg, turn and tilt; shoulders turn the
//   other way; the arms swing opposite the legs; the head stays level.
// - Every subject has their own pace, arm swing, step width and posture.
// ---------------------------------------------------------------------------
const GT_X = new V3(1, 0, 0), GT_Y = new V3(0, 1, 0), GT_Z = new V3(0, 0, 1);
const _wka = new V3(), _wkb = new V3(), _wkc = new V3(), _wkd = new V3(), _wke = new V3(), _wkf = new V3(), _wkh = new V3();
const _wkq = new Q4(), _wkr = new Q4(), _wks = new Q4(), _wkt = new Q4(), _wku = new Q4(), _wkP = new Q4();
const _wkm = new THREE.Matrix4(), _wkm2 = new THREE.Matrix4();

// foot pitch over one step cycle (positive: heel up). x: 0 heel strike .. 0.62 toe-off .. 1 next heel strike
const GT_PITCH_WALK = [[0, -0.34], [0.075, 0], [0.33, 0.02], [0.5, 0.36], [0.645, 1.02], [0.8, 0.42], [0.93, -0.33], [1, -0.34]];
const GT_PITCH_RUN = [[0, -0.1], [0.08, 0], [0.28, 0.06], [0.62, 0.95], [0.74, 1.45], [0.9, 0.35], [1, -0.1]];
function gtCurve(K, x) { // periodic Catmull-Rom through the keys
  x -= Math.floor(x); let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], n = K.length, p = i > 0 ? K[i - 1] : [K[n - 2][0] - 1, K[n - 2][1]], q = i + 2 < n ? K[i + 2] : [K[1][0] + 1, K[1][1]];
  const h = b[0] - a[0], t = (x - a[0]) / h, m0 = (b[1] - p[1]) / (b[0] - p[0]) * h, m1 = (q[1] - a[1]) / (q[0] - a[0]) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * m1;
}
const gtBump = (x, c, w) => { let d = Math.abs(x - c); d = Math.min(d, 1 - d); return d < w ? 0.5 + 0.5 * Math.cos(d / w * PI) : 0; };

class Gait {
  constructor(h) {
    this.h = h; const D = h.def, J = {}; D.joints.forEach(j => J[j.name] = j.pos); const r = h.avatar && h.avatar.rig, f = h.P.female;
    this.jt = {}; for (const j of h.joints) this.jt[j.name] = j;
    this.legs = {};
    for (const L of ['L', 'R']) {
      const hip = J['hip' + L], knee = J['knee' + L], ank = J['ankle' + L], bx = r ? r['foot' + L] : null, s = D.s;
      this.legs[L] = {
        L, sx: L === 'L' ? 1 : -1, off: L === 'L' ? 0 : 0.5, hipO: hip.clone().sub(D.parts.pelvis.pos), t: knee.clone().sub(hip), s: ank.clone().sub(knee), ah: ank.y - (bx ? bx.min.y : 0) + 0.002, // ankle height above the sole
        home: new V3(ank.x, 0, ank.z - D.parts.pelvis.pos.z), ball: r && r['toe' + L] ? r['toe' + L].z - ank.z : 0.125 * s, heel: bx ? ank.z - bx.min.z - 0.012 : 0.06 * s,
        pos: new V3(), yaw: 0, p0: new V3(), yaw0: 0, pT: new V3(), yawT: 0, air: false, fresh: true, pitch: 0, w: 0, probe: 0, q: new Q4(), qk: new Q4(), pq: new Q4(), psk: new Q4(), wt: new CV3(), ws: new CV3(), wf: new CV3(), ank: new V3(), hip: new V3(), pf: new Q4(), n: 0,
        // where thigh, shin and foot should be (world), for the muscles to follow
        B: ['thigh', 'shin', 'foot'].map((n, i) => ({ n: n + L, j: ['hip', 'knee', 'ankle'][i] + L, o: D.parts[n + L].pos.clone().sub(i === 0 ? hip : ank), p: new V3(), v: new V3(), q: new Q4(), fresh: true })),
      };
      this.legs[L].max = this.legs[L].t.length() + this.legs[L].s.length();
    }
    this.leg = this.legs.L.max; this.sole = this.legs.L.ah - J.ankleL.y;
    this.u = 0; this.on = false; this.k = 0; this.run = 0; this.f = 1; this.duty = 0.62; this.live = false; this.v = new V3(); this.turn = 0; this.idleT = rand(0, 6); this.shift = 0; this.shiftTo = 0; this.shiftT = rand(2, 5);
    this.qPel = new CQ(); this.qCh = new CQ(); this.dy = 0; this.vy = 0; this.ay = 0; this.vLat = 0; this.aLat = 0; this.yPel = 0; this.yCh = 0; this.roll = 0; this.rollCh = 0; this.gy = 0; this.gyV = 0;
    // personal style
    this.st = { arm: rand(0.75, 1.2), armL: rand(0.88, 1.12), sway: rand(0.8, 1.2) * (f ? 1.1 : 1), list: rand(0.8, 1.15) * (f ? 1.45 : 1), twist: rand(0.8, 1.2), width: rand(0.56, 0.76) * (f ? 0.84 : 1), toe: rand(0.04, 0.14), pace: rand(0.95, 1.06), lean: rand(0, 0.04), elbow: rand(0, 0.14), speed: rand(0.9, 1.1) };
  }
  reset() { this.live = false; this.on = false; this.k = 0; }

  // where a foot belongs when standing (world, on the ground)
  neutral(g, out, width) { const h = this.h, p = h.parts.pelvis.body.position; out.copy(g.home); out.x *= width; return out.applyAxisAngle(GT_Y, h.heading).add(_wkh.set(p.x, 0, p.z)); }
  ground(x, z, y0) {
    const hit = Phys.raycast(_wka.set(x, y0 + 0.55, z), _wkb.set(x, y0 - 0.6, z), GROUP.STATIC | GROUP.PROP);
    return hit && hit.normal.y > 0.6 ? hit.point.y : y0;
  }
  start() { // take over from the body's real pose
    this.live = true; this.on = false; this.k = 0; this.v.set(0, 0, 0); this.gy = this.h.groundY; this.gyV = 0;
    for (const g of Object.values(this.legs)) {
      const b = this.h.parts['foot' + g.L].body, bp = this.h.def.parts['foot' + g.L].pos, q = b.quaternion; _wkq.set(q.x, q.y, q.z, q.w);
      const a = _wkc.set(0, 0, g.home.z + this.h.def.parts.pelvis.pos.z - bp.z).applyQuaternion(_wkq), f = _wkd.set(0, 0, 1).applyQuaternion(_wkq);
      g.yaw = Math.hypot(f.x, f.z) > 0.2 ? Math.atan2(f.x, f.z) : this.h.heading; g.pos.set(b.position.x + a.x, 0, b.position.z + a.z); g.pos.y = this.ground(g.pos.x, g.pos.z, this.h.groundY); g.air = false; g.fresh = true; g.pitch = 0; g.w = 0; g.n = 0; for (const T of g.B) T.fresh = true;
    }
  }

  // one physics step: advance the cycle, plan the feet, solve the legs
  step(dt) {
    const h = this.h, pel = h.parts.pelvis.body, st = this.st;
    const ok = h.state === 'active' && h.grounded && h.jumping <= 0 && !h.noLeg;
    if (!ok) { if (this.live) this.reset(); for (const g of Object.values(this.legs)) g.w = 0; return; }
    if (!this.live) this.start();
    const vc = h.vCmd, sp = Math.hypot(vc.x, vc.z), a = 1 - Math.exp(-dt * 9);
    this.v.x += ((vc.x * 0.6 + pel.velocity.x * 0.4) - this.v.x) * a; this.v.z += ((vc.z * 0.6 + pel.velocity.z * 0.4) - this.v.z) * a;
    this.run = damp(this.run, sp > 2 ? 1 : 0, 7, dt); this.k = damp(this.k, this.on ? clamp(sp / 1.15, 0.12, 1.12) : 0, 7, dt);
    const run = this.run, k = this.k, size = this.leg / 0.81, L = this.legs.L, R = this.legs.R;
    const stride = lerp(1.12 * Math.sqrt(Math.max(sp, 0.25) / 1.15), 2.1 * Math.pow(Math.max(sp, 1) / 3, 0.7), run) * size / st.pace;
    const f = clamp(Math.max(sp, 0.01) / stride, 0.92, 1.7); this.f = f; const duty = this.duty = lerp(lerp(0.66, 0.615, clamp(sp, 0, 1)), 0.37, run), T = 1 / f;
    const fwd = sp > 0.15 ? (vc.x * Math.sin(h.heading) + vc.z * Math.cos(h.heading)) / sp : 1; // 1: walking the way they face, -1: stumbling backwards

    // ---- step or stand?
    let eL = 0, eR = 0, yE = 0;
    for (const g of [L, R]) { const n = this.neutral(g, _wkc, 1), e = Math.hypot(n.x - g.pos.x, n.z - g.pos.z); if (g === L) eL = e; else eR = e; yE = Math.max(yE, Math.abs(angleWrap(h.heading + g.sx * st.toe - g.yaw))); }
    const moving = sp > 0.16, need = moving || (this.on ? eL > 0.055 || eR > 0.055 || yE > 0.16 : eL > 0.13 || eR > 0.13 || yE > 0.42);
    if (!this.on && need) { // the foot that is furthest behind goes first
      const b = moving ? [L, R].map(g => (g.pos.x - pel.position.x) * vc.x + (g.pos.z - pel.position.z) * vc.z) : [-eL, -eR], g = Math.abs(b[0] - b[1]) < 0.02 ? (Math.random() < 0.5 ? L : R) : b[0] < b[1] ? L : R;
      this.on = true; this.u = duty - 0.1 - g.off; L.fresh = R.fresh = true;
    }
    if (this.on) {
      const pu = this.u; this.u += dt * f;
      for (const g of [L, R]) {
        const x = this.u + g.off - Math.floor(this.u + g.off), was = g.air; g.air = x >= duty;
        if (g.air && !was) { g.p0.copy(g.pos); g.yaw0 = g.yaw; g.probe = 0; g.pT.copy(g.pos); g.fresh = false; }
        if (!g.air && was) { g.pos.copy(g.pT); g.yaw = g.yawT; g.n++; if (h.grounded) SFX.footstep(_wka.copy(g.pos), run > 0.5); }
      }
      if (!need && !L.air && !R.air) { this.on = false; L.fresh = R.fresh = true; }
    }

    // ---- hips and trunk (evaluated a moment ahead, because muscles lag)
    const w = PI * 2 * f, u = this.u + (this.on ? 0.035 * f : 0), hurt = g => 1 - clamp(Math.min(h.cond['thigh' + g.L], h.cond['shin' + g.L], h.cond['foot' + g.L]) / 75, 0, 1), hL = hurt(L), hR = hurt(R);
    const lo = lerp(0.055, duty * 0.5, run), am = lerp(0.019, 0.032, run) * k * size, ph = 4 * PI * (this.u - lo);
    this.dy = this.sole - lerp(0.013, 0.03, run) * k * size - am * Math.cos(ph) - 0.003; this.vy = this.on ? am * 2 * w * Math.sin(ph) : 0; this.ay = this.on ? am * 4 * w * w * Math.cos(ph) : 0;
    this.dy -= 0.035 * k * (hL * gtBump(this.u, 0.3, 0.3) + hR * gtBump(this.u + 0.5, 0.3, 0.3)); // limp: sinks onto the hurt leg
    const la = lerp(0.021, 0.01, run) * st.sway * k, pa = 2 * PI * (this.u - 0.3);
    this.vLat = this.on ? -la * w * Math.sin(pa) : 0; this.aLat = this.on ? -la * w * w * Math.cos(pa) : 0;
    const c1 = Math.cos(2 * PI * u), list = Math.cos(2 * PI * (u - 0.19));
    this.yPel = -lerp(0.085, 0.12, run) * st.twist * k * c1 * Math.max(0, fwd); this.yCh = lerp(0.075, 0.15, run) * st.twist * k * c1 * Math.max(0, fwd);
    this.roll = 0.045 * st.list * k * list * (1 - 0.5 * run); this.rollCh = -0.018 * k * list - 0.1 * k * (hL * gtBump(this.u, 0.3, 0.3) - hR * gtBump(this.u + 0.5, 0.3, 0.3));
    // standing: slow weight shifts and breathing
    if (!this.on) {
      this.shiftT -= dt; if (this.shiftT <= 0) { this.shiftT = rand(3, 8); this.shiftTo = rand(-1, 1); } if (h.mate) this.shiftTo = 0;
      const s0 = this.shift; this.shift = damp(this.shift, this.shiftTo, 1.3, dt); this.vLat = (this.shift - s0) / dt * 0.024; this.roll = this.shift * 0.03; this.rollCh = -this.shift * 0.014; this.dy -= 0.004 * Math.abs(this.shift);
    } else { this.shift = damp(this.shift, 0, 3, dt); }
    const lean = h.lean;
    _wkq.setFromAxisAngle(GT_Y, h.heading + this.yPel).multiply(_wkr.setFromAxisAngle(GT_Z, this.roll)).multiply(_wks.setFromAxisAngle(GT_X, lean * 0.35)); this.qPel.set(_wkq.x, _wkq.y, _wkq.z, _wkq.w);
    _wkq.setFromAxisAngle(GT_Y, h.heading + this.yCh).multiply(_wkr.setFromAxisAngle(GT_Z, this.rollCh)).multiply(_wks.setFromAxisAngle(GT_X, lean)); this.qCh.set(_wkq.x, _wkq.y, _wkq.z, _wkq.w);
    // the trunk follows the ground under the feet, not single steps under the hips
    const fy = g => { if (!this.on || !g.air) return g.pos.y; const x = this.u + g.off; return lerp(g.p0.y, g.pT.y, (x - Math.floor(x) - duty) / (1 - duty)); }, yl = fy(L), yr = fy(R), gy = lerp(Math.min(yl, yr), Math.max(yl, yr), this.gyV > 0.04 ? 0.75 : 0.36), g0 = this.gy; this.gy = damp(g0, Math.abs(gy - h.groundY) < 0.6 ? gy : h.groundY, 11, dt); this.gyV = damp(this.gyV, (this.gy - g0) / dt, 9, dt); this.vy += this.gyV;

    // ---- feet and legs
    _wkP.set(pel.quaternion.x, pel.quaternion.y, pel.quaternion.z, pel.quaternion.w);
    const wid = lerp(1, st.width, clamp(this.k * 1.3, 0, 1));
    for (const g of [L, R]) {
      const x = this.u + g.off - Math.floor(this.u + g.off); let lift = 0, pitch = 0, px = g.pos.x, py = g.pos.y, pz = g.pos.z, yaw = g.yaw;
      const xn = x < duty ? x / duty * 0.62 : 0.62 + (x - duty) / (1 - duty) * 0.38;
      if (this.on) {
        pitch = lerp(gtCurve(GT_PITCH_WALK, xn), gtCurve(GT_PITCH_RUN, xn), run); if (pitch < 0) pitch *= g.fresh ? 0 : Math.max(0, fwd) * clamp(k, 0, 1); else pitch *= fwd > 0 ? clamp(0.25 + k * 0.75, 0, 1) : 0.4;
        if (g.fresh && x < 0.3) pitch = Math.min(pitch, 0);
      }
      if (this.on && g.air) {
        const s = (x - duty) / (1 - duty), left = (1 - x) * T, half = duty * T * lerp(0.43, 0.4, run);
        // landing spot: where the hip will be, plus half a stance ahead
        if (s < 0.85) {
          const n = this.neutral(g, _wkc, wid), m = sp > 0.1 ? 1 : 0.6; g.pT.x = n.x + this.v.x * (left + half) * m; g.pT.z = n.z + this.v.z * (left + half) * m; g.yawT = h.heading + clamp(this.turn * (left + half * 0.6), -0.6, 0.6) + g.sx * st.toe;
          g.probe -= dt; if (g.probe <= 0) { g.probe = 0.06; g.gy = this.ground(g.pT.x, g.pT.z, this.h.groundY); } g.pT.y = g.gy;
        }
        const e = ((s - 2) * s + 1) * s * lerp(0.75, 0.3, run) + (s - 1) * s * s * 0.12 * run + (3 - 2 * s) * s * s, dy = g.pT.y - g.p0.y, ey = dy > 0 ? smoothstep(0, 0.55, s) : smoothstep(0.4, 1, s);
        px = lerp(g.p0.x, g.pT.x, e); pz = lerp(g.p0.z, g.pT.z, e); py = lerp(g.p0.y, g.pT.y, ey); yaw = g.yaw0 + angleWrap(g.yawT - g.yaw0) * e;
        const arc = g.sx * 0.02 * size * Math.sin(PI * s) * clamp(k, 0, 1); px += Math.cos(h.heading) * arc; pz -= Math.sin(h.heading) * arc; // swings around the standing foot
        lift = (lerp(0.018 + 0.03 * (1 - clamp(k, 0, 1)), 0.19, run) * size + Math.abs(dy) * 0.35) * Math.pow(Math.sin(PI * Math.pow(s, lerp(0.85, 0.5, run))), lerp(1.3, 1.6, run)) * (1 - 0.35 * hurt(g));
      }
      g.pitch += (pitch - g.pitch) * (1 - Math.exp(-dt * 45)); g.wx = px; g.wy = py; g.wz = pz;
      const solve = pt => { // ankle position for a foot rolled over its ball (heel up) or heel (toes up)
        const piv = pt > 0 ? g.ball : -g.heel, c = Math.cos(pt), s = Math.sin(pt), y = g.ah, z = -piv; // ankle relative to the pivot on the ground
        return _wkd.set(0, y * c - z * s, piv + y * s + z * c).applyAxisAngle(GT_Y, yaw).add(_wke.set(px, py + lift, pz));
      };
      const hp = _wkf.copy(g.hipO).applyQuaternion(_wkP); hp.x += pel.position.x; hp.y += pel.position.y; hp.z += pel.position.z;
      let A = solve(g.pitch), d = _wkc.copy(A).sub(hp), len = d.length(); const far = g.max * 0.997;
      if (len > far && !g.air) { const p2 = Math.min(1.1, Math.max(0, g.pitch) + (len - far) / (g.ball * 0.9)); A = solve(p2); g.pitch = lerp(g.pitch, p2, 0.5); d.copy(A).sub(hp); len = d.length(); } // out of reach: the heel comes up early
      const C = (clamp(len, g.max * 0.42, far) ** 2 - g.t.lengthSq() - g.s.lengthSq()) / 2 - g.t.x * g.s.x, ka = g.t.y * g.s.y + g.t.z * g.s.z, kc = g.t.z * g.s.y - g.t.y * g.s.z, m = Math.hypot(ka, kc);
      // |t + Rx(th) s| = len  ->  ka cos(th) + kc sin(th) = C
      const th = Math.max(0, Math.atan2(kc, ka) + Math.acos(clamp(C / m, -1, 1)));
      _wkr.setFromAxisAngle(GT_X, th); const v0 = _wka.copy(g.s).applyQuaternion(_wkr).add(g.t);
      const base = (y, hx, M) => { const yy = _wkb.copy(y).normalize(), xx = _wkh.copy(hx).addScaledVector(yy, -hx.dot(yy)).normalize(); _wke.crossVectors(xx, yy); return M.makeBasis(xx, yy, _wke); };
      const ank = g.ank.copy(d).multiplyScalar(Math.min(1, far / len)).add(hp); g.hip.copy(hp);
      base(v0, GT_X, _wkm); const ky = h.heading + this.yPel * 0.5 + angleWrap(yaw - h.heading) * 0.6; _wkm.transpose(); // rotation from bind leg to wanted leg, knee pointing where the foot points
      base(d, _wkf.set(Math.cos(ky), 0, -Math.sin(ky)), _wkm2); _wkm2.multiply(_wkm); _wkq.setFromRotationMatrix(_wkm2); // thigh, world
      _wks.copy(_wkq).multiply(_wkr); // shin, world
      _wkt.setFromAxisAngle(GT_Y, yaw).multiply(_wku.setFromAxisAngle(GT_X, g.pitch)); // foot, world
      g.w = Math.min(1, g.w + dt * 5);
      g.B[0].q.copy(_wkq); g.B[1].q.copy(_wks); g.B[2].q.copy(_wkt);
      this.drive(g, 'hip', _wkP, _wkq, g.pq, g.wt, dt); this.knee(g, _wkr, _wks, dt);
      const sb = h.parts['shin' + g.L].body.quaternion; _wku.set(sb.x, sb.y, sb.z, sb.w); this.drive(g, 'ankle', _wku, _wkt, g.pf, g.wf, dt);
      this.follow(g, dt);
    }
  }
  // leg muscles: bring thigh, shin and foot to the planned step. Limited strength, so hits, weights and injuries still win.
  follow(g, dt) {
    const h = this.h, om = [g.wt, g.ws, g.wf];
    for (let i = 0; i < 3; i++) {
      const T = g.B[i], j = this.jt[T.j], b = h.parts[T.n].body, p = _wka.copy(T.o).applyQuaternion(T.q).add(i === 0 ? g.hip : g.ank);
      if (T.fresh) { T.v.set(0, 0, 0); T.fresh = false; } else { const c = 1 / dt; _wkb.copy(p).sub(T.p).multiplyScalar(c); if (_wkb.lengthSq() > 144) _wkb.set(0, 0, 0); T.v.lerp(_wkb, 0.5); }
      T.p.copy(p);
      if (i === 2 && g.w >= 1) { // the foot is caught on something: trip over it
        const off = Math.hypot(p.x - b.position.x, p.y - b.position.y, p.z - b.position.z); g.stuck = off > 0.22 ? (g.stuck || 0) + dt : 0;
        if (g.stuck > 0.12) { g.stuck = -0.6; const s = Math.hypot(h.vCmd.x, h.vCmd.z); if (s > 0.3) h.knock(0.7 + s * 0.6, _wkb.set(h.vCmd.x / s, 0, h.vCmd.z / s)); }
      }
      if (!j.abs || j.cut || j.limp || b.type !== CANNON.Body.DYNAMIC) continue;
      const S = Math.min(1, h.motorStrength) * j.str * h.balanceNow * g.w; if (S <= 0.01) continue;
      let x = ((p.x - b.position.x) * 24 + T.v.x - b.velocity.x) * 0.6, y = ((p.y - b.position.y) * 24 + T.v.y - b.velocity.y) * 0.6, z = ((p.z - b.position.z) * 24 + T.v.z - b.velocity.z) * 0.6;
      let m = Math.hypot(x, y, z), lim = 150 * S * dt, c = m > lim ? lim / m : 1; b.velocity.x += x * c; b.velocity.y += y * c; b.velocity.z += z * c;
      const w = om[i], q = b.quaternion, e = _wkt2.set(-q.x, -q.y, -q.z, q.w).premultiply(T.q), s = e.w < 0 ? -48 : 48;
      x = (e.x * s + w.x - b.angularVelocity.x) * 0.6; y = (e.y * s + w.y - b.angularVelocity.y) * 0.6; z = (e.z * s + w.z - b.angularVelocity.z) * 0.6;
      m = Math.hypot(x, y, z); lim = 1100 * S * dt; c = m > lim ? lim / m : 1; b.angularVelocity.x += x * c; b.angularVelocity.y += y * c; b.angularVelocity.z += z * c;
    }
  }
  // muscle target for a joint from the wanted world orientation of its child, with its turning speed as feed-forward
  drive(g, name, qPar, qW, prev, om, dt) {
    const j = this.jt[name + g.L]; this.spin(qW, prev, om, dt); _wku.copy(qPar).invert().multiply(qW); this.put(j, _wku, g.w, om);
  }
  knee(g, qRel, qW, dt) { const j = this.jt['knee' + g.L]; this.spin(qW, g.psk, g.ws, dt); this.put(j, qRel, g.w, g.ws); }
  spin(q, prev, om, dt) {
    const c = _wkt2.copy(prev).invert().premultiply(q); if (c.w < 0) c.set(-c.x, -c.y, -c.z, -c.w); // q * prev^-1
    let k = 2 / dt; const m = Math.hypot(c.x, c.y, c.z) * k; if (m > 24) k *= m > 60 ? 0 : 24 / m; om.x = lerp(om.x, c.x * k, 0.4); om.y = lerp(om.y, c.y * k, 0.4); om.z = lerp(om.z, c.z * k, 0.4); prev.copy(q);
  }
  put(j, q, w, om) {
    if (this.h.action && this.h.action.name === 'kick' && j.side === 'R') { j.abs = null; return; }
    if (w < 1) { _wkt3.set(j.base.x, j.base.y, j.base.z, j.base.w).slerp(q, w); j.target.set(_wkt3.x, _wkt3.y, _wkt3.z, _wkt3.w); } else j.target.set(q.x, q.y, q.z, q.w);
    j.abs = w > 0.5 ? om : null;
  }

  // upper body while standing and walking (added to the pose once per frame)
  arms(o) {
    const k = this.k, run = this.run, st = this.st, u = this.u + 0.02 * this.f;
    const look = this.h.look2, T = G.time, br = Math.sin(T * 1.5 + this.idleT);
    // spine shares the difference between hips and shoulders
    const ry = this.yCh - this.yPel, rz = this.rollCh - this.roll, rx = this.h.lean * 0.65;
    pj(o, 'spine1', rx * 0.5, ry * 0.5, rz * 0.5); pj(o, 'spine2', rx * 0.5 + br * 0.012 * (1 - k), ry * 0.5, rz * 0.5);
    pj(o, 'neck', look.pitch * 0.8 - this.h.lean * 0.8, look.yaw * 0.85 - this.yCh, -this.rollCh * 0.8);
    for (const g of [this.legs.L, this.legs.R]) {
      const side = g.L, sx = g.sx, c = Math.cos(2 * PI * (u + g.off - 0.5)), a = st.arm * (side === 'L' ? st.armL : 2 - st.armL) * k, late = Math.cos(2 * PI * (u + g.off - 0.56)); // c = 1: this arm furthest forward (opposite heel strike)
      pj(o, 'shoulder' + side, 0.05 - lerp(0.02, -0.12, run) * k - lerp(0.36, 0.62, run) * a * c, sx * -(0.06 + 0.12 * a * Math.max(0, c)) * lerp(1, 2.4, run), sx * (0.045 + 0.012 * br * (1 - k) + 0.03 * k - 0.05 * a * Math.max(0, c)));
      pj(o, 'elbow' + side, -(0.2 + st.elbow) - lerp(0.16 * (1 + late), 1.25 + 0.22 * late, run) * Math.min(1, k) * st.arm);
      pj(o, 'wrist' + side, -0.06 - 0.1 * a * Math.cos(2 * PI * (u + g.off - 0.64)), 0, 0);
    }
  }

  // toes stay flat on the floor while the heel rises (visual only)
  toes(dt) {
    const tb = this.h.vis.toes; if (!tb) return;
    for (const g of Object.values(this.legs)) {
      const b = this.h.vis.bones[BI['foot' + g.L]], bone = tb[g.L === 'L' ? 0 : 1]; let want = 0;
      if (this.live) { _wka.set(0, 0, 1).applyQuaternion(b.quaternion); const tip = _wkb.copy(bone.position).applyQuaternion(b.quaternion).add(b.position).y - (g.wy || 0), p = Math.asin(clamp(-_wka.y, -1, 1)); want = clamp(p, 0, 0.95) * (1 - smoothstep(0.045, 0.12, tip)) - 0.06 * clamp(-p * 3, 0, 1); }
      g.toe = damp(g.toe || 0, want, want > (g.toe || 0) ? 40 : 18, dt); bone.quaternion.setFromAxisAngle(GT_X, -g.toe);
    }
  }
}
const _wkt2 = new Q4(), _wkt3 = new Q4();
