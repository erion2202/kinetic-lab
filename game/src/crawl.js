'use strict';
// ---------------------------------------------------------------------------
// Crawling: someone who is awake but cannot stand (shot or missing legs) rolls
// onto their front and drags themselves away from whoever did it.
// - One arm reaches forward, the hand stays where it lands, and the body is
//   pulled up to it; then the other arm. A leg that still works pushes along,
//   a bad one is dragged behind.
// - They go away from the danger by whichever way is open, stop for breath,
//   and get slower as they lose blood. With one arm it goes slowly, without
//   arms they can only push with a leg.
// ---------------------------------------------------------------------------
const _cw1 = new V3(), _cw2 = new V3(), _cw3 = new V3(), _cwE = new V3(), _cwS = new V3(), _cwH = new V3(), _cwX = new V3(), _cwY = new V3(), _cwZ = new V3(), _cwq = new Q4(), _cwp = new Q4(), _cwr = new Q4(), _cwm = new THREE.Matrix4(), _cwn = new THREE.Matrix4(), _cwc = new CQ();

class Crawl {
  constructor(h) {
    this.h = h; const D = h.def, J = {}; D.joints.forEach(j => J[j.name] = j.pos); this.jt = {}; for (const j of h.joints) this.jt[j.name] = j; this.arms = {};
    for (const L of ['L', 'R']) { const s = J['shoulder' + L], e = J['elbow' + L], w = J['wrist' + L]; this.arms[L] = { L, sx: L === 'L' ? 1 : -1, off: L === 'L' ? 0 : 0.5, s: s.clone().sub(D.parts.chest.pos), a: e.clone().sub(s), b: w.clone().sub(e), T: [['upperArm', s], ['foreArm', e], ['hand', e]].map(([n, o]) => ({ n: n + L, o: D.parts[n + L].pos.clone().sub(o), p: new V3(), v: new V3(), fresh: true })), pos: new V3(), p0: new V3(), air: false, set: false }; }
    this.f = 0.6; this.max = 0; this.side = 0; this.u = 0; this.e = 0; this.ready = 0; this.heading = 0; this.turn = 0; this.restT = 0; this.goT = 3; this.planT = 0; this.gyT = 0; this.gy = 0; this.om = new CV3();
  }
  // which limbs still do something
  arm(L) { const h = this.h; return !Slice.isLost(h, 'upperArm' + L) && !Slice.isLost(h, 'foreArm' + L) && Math.min(h.cond['upperArm' + L], h.cond['foreArm' + L]) > 8 && !this.jt['shoulder' + L].cut && !this.jt['elbow' + L].cut; }
  leg(L) { const h = this.h; return !['thigh', 'shin'].some(n => Slice.isLost(h, n + L)) && Math.min(h.cond['thigh' + L], h.cond['shin' + L]) > 18; }
  can() { return this.arm('L') || this.arm('R') || this.leg('L') || this.leg('R'); }

  start() { this.side = 0; const b = this.h.parts.chest.body, q = _cwq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), d = _cw1.set(0, 1, 0).applyQuaternion(q); this.heading = Math.hypot(d.x, d.z) > 0.2 ? Math.atan2(d.x, d.z) : this.h.heading; this.e = 0; this.ready = 0; this.turn = 0; this.want = this.heading; this.planT = 0; this.goT = rand(4, 8); this.restT = rand(0.2, 0.7); for (const L in this.arms) { const a = this.arms[L]; a.set = false; for (const T of a.T) T.fresh = true; } }

  // once per frame: where to, and how hard
  think(dt) {
    const h = this.h, p = h.parts.chest.body.position, pp = G.player && !G.player.noclip ? G.player.body.position : null; let tx = null, tz = 0, near = 99;
    if (h.fleeT > 0) { h.fleeT -= dt; tx = h.fleeX; tz = h.fleeZ; near = 5; } if (pp) { const d = Math.hypot(pp.x - p.x, pp.z - p.z); if (d < 22 && (tx === null || d < 8)) { tx = pp.x; tz = pp.z; near = d; } }
    const arms = (this.arm('L') ? 1 : 0) + (this.arm('R') ? 1 : 0), strong = clamp(Math.min(h.vitality / 60, (h.consciousness - 15) / 50), 0.25, 1), fear = near < 4 ? 1.35 : near < 10 ? 1.1 : 0.8;
    if (this.restT > 0) { this.restT -= dt * (near < 4 ? 2 : 1); if (this.restT <= 0) this.goT = rand(4, 9) * (0.4 + 0.6 * strong); } else { this.goT -= dt; if (this.goT <= 0 || (tx === null && this.goT < 2)) this.restT = rand(0.8, 2.2) * (1.6 - 0.8 * strong) + (tx === null ? 4 : 0); }
    const go = this.restT <= 0 && this.ready > 0.5; this.e = damp(this.e, go ? 1 : 0, 3, dt); this.max = 0.95 * strong * fear * [0.4, 0.6, 1][arms]; this.f = 0.8 * Math.sqrt(strong * fear) * (arms === 2 ? 1 : 0.85);
    this.planT -= dt; if (this.planT <= 0) { // the open way that leads away best, without turning on the spot
      this.planT = 0.5; const ax = tx === null ? Math.sin(this.heading) : p.x - tx, az = tx === null ? Math.cos(this.heading) : p.z - tz, l = Math.hypot(ax, az) || 1; let bs = -9; for (let i = -5; i <= 6; i++) { const a = this.heading + i * Math.PI / 6, dx = Math.sin(a), dz = Math.cos(a); const s = (dx * ax + dz * az) / l - Math.abs(i) * 0.07; if (s <= bs) continue; if (Phys.raycast(_cw1.set(p.x, p.y + 0.12, p.z), _cw2.set(p.x + dx * 1.5, p.y + 0.12, p.z + dz * 1.5), GROUP.STATIC)) continue; bs = s; this.want = a; }
    }
    const dh = angleWrap(this.want - this.heading); this.turn = damp(this.turn, clamp(dh * 1.8, -0.85, 0.85) * (0.25 + 0.75 * this.e), 5, dt); this.heading = angleWrap(this.heading + this.turn * dt); h.heading = this.heading;
    if (h.conscious && G.time - h.lastGrunt > 2.4 && Math.random() < dt * 0.5) { h.lastGrunt = G.time; Voice.cry(h, 0.3); }
  }

  step(dt) {
    const h = this.h, ch = h.parts.chest.body, pel = h.parts.pelvis.body, ab = h.parts.abdomen.body, DYN = CANNON.Body.DYNAMIC; if (ch.type !== DYN && pel.type !== DYN) return;
    this.gyT -= dt; if (this.gyT <= 0) { this.gyT = 0.08; const r = Phys.raycast(_cw1.set(ch.position.x, ch.position.y + 0.25, ch.position.z), _cw2.set(ch.position.x, ch.position.y - 1.2, ch.position.z), GROUP.STATIC | GROUP.PROP); this.gy = r ? r.point.y : null; } if (this.gy === null) return;
    const q = _cwq.set(ch.quaternion.x, ch.quaternion.y, ch.quaternion.z, ch.quaternion.w), face = -_cw3.set(0, 0, 1).applyQuaternion(q).y; this.ready = damp(this.ready, smoothstep(0.1, 0.65, face), 6, dt);
    if (face < 0.45) { this.rollOver(dt, face); return; }
    const e = this.e, two = 2 * Math.PI * this.u, d = _cw1.set(Math.sin(this.heading), 0, Math.cos(this.heading)), S = clamp(h.vitality / 70, 0.5, 1); this.u += dt * this.f * (0.15 + 0.85 * e);
    // trunk: on the front, chest a little up, snaking from side to side
    const aim = (b, pitch, yaw, roll, k, acc) => { const c = Math.cos(pitch), s = Math.sin(pitch), hd = this.heading + yaw; _cwY.set(Math.sin(hd) * c, s, Math.cos(hd) * c); _cwZ.set(Math.sin(hd) * s, -c, Math.cos(hd) * s); _cwX.crossVectors(_cwY, _cwZ); _cwp.setFromRotationMatrix(_cwm.makeBasis(_cwX, _cwY, _cwZ)).multiply(_cwr.setFromAxisAngle(GT_Y, roll)); _cwc.set(_cwp.x, _cwp.y, _cwp.z, _cwp.w); h.upright(b, _cwc, k, acc, dt, 1.6); };
    const sw = Math.sin(two + 0.6) * e; aim(ch, 0.1 + 0.22 * e, 0.17 * sw, -0.2 * sw, 7, 170 * S); aim(pel, 0, -0.13 * sw, 0.16 * sw, 6, 120 * S);
    if (ch.type === DYN) { const err = this.gy + 0.17 + 0.07 * e - ch.position.y; ch.velocity.y += clamp(70 * err - 9 * ch.velocity.y, 0, 26) * S * this.ready * dt; }
    // pulled along in strokes
    const v = this.max * e * this.ready * (0.35 + 0.85 * Math.abs(Math.sin(two)) ** 0.8); for (const t of h.partList) { const b = t.body, w = /^(chest|abdomen|pelvis)$/.test(t.name) ? 1 : /^(thigh|shin|head)/.test(t.name) ? 0.55 : 0; if (!w || b.type !== DYN || Slice.isLost(h, t.name)) continue; const a = b.velocity.x * d.x + b.velocity.z * d.z, g = clamp((v - a) * 34, -6, 30) * w * dt, sx = b.velocity.x - d.x * a, sz = b.velocity.z - d.z * a, k = Math.min(1, 5 * dt); b.velocity.x += d.x * g - sx * k; b.velocity.z += d.z * g - sz * k; }
    for (const L of ['L', 'R']) if (this.arm(L)) this.reach(this.arms[L], d, dt, S); else this.arms[L].set = false;
  }
  // lying on the back or side: swing the whole body round its own length
  rollOver(dt, face) {
    const h = this.h, c = h.parts.chest.body, p = h.parts.pelvis.body, ax = _cw1.set(c.position.x - p.position.x, (c.position.y - p.position.y) * 0.3, c.position.z - p.position.z).normalize(); if (!this.side) this.side = _cw2.set(1, 0, 0).applyQuaternion(_cwq).y > 0 ? 1 : -1; // the way that is already lower
    this.heading = Math.atan2(ax.x, ax.z); this.e = 0; for (const L in this.arms) this.arms[L].set = false; const w = 3.4 * this.side * clamp(0.35 + this.h.stateTime * 0.8, 0, 1), k = Math.min(1, 9 * dt); let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0, M = 0; const l = h.partList.filter(t => t.body.type === CANNON.Body.DYNAMIC && !Slice.isLost(h, t.name));
    for (const t of l) { const b = t.body, m = b.mass; M += m; x += b.position.x * m; y += b.position.y * m; z += b.position.z * m; vx += b.velocity.x * m; vy += b.velocity.y * m; vz += b.velocity.z * m; } if (!M) return; x /= M; y /= M; z /= M; vx /= M; vy /= M; vz /= M; const ox = ax.x * w, oy = ax.y * w, oz = ax.z * w, up = y - this.gy < 0.3 ? 11.5 * dt : 0;
    for (const t of l) { const b = t.body, rx = b.position.x - x, ry = b.position.y - y, rz = b.position.z - z, v = b.velocity, a = b.angularVelocity; v.x += (vx + oy * rz - oz * ry - v.x) * k; v.y += (vy + oz * rx - ox * rz - v.y) * k + up; v.z += (vz + ox * ry - oy * rx - v.z) * k; a.x += (ox - a.x) * k; a.y += (oy - a.y) * k; a.z += (oz - a.z) * k; }
  }
  // one arm: the hand holds on to the ground, or swings forward to the next hold
  reach(A, d, dt, S) {
    const h = this.h, ch = h.parts.chest.body; _cwq.set(ch.quaternion.x, ch.quaternion.y, ch.quaternion.z, ch.quaternion.w); const s = _cwS.copy(A.s).applyQuaternion(_cwq); s.x += ch.position.x; s.y += ch.position.y; s.z += ch.position.z;
    const la = A.a.length(), lb = A.b.length(), len = la + lb, x = this.u + A.off - Math.floor(this.u + A.off), rx = Math.cos(this.heading) * A.sx, rz = -Math.sin(this.heading) * A.sx, next = _cw2.set(s.x + d.x * len * 0.74 + rx * 0.1, this.gy + 0.035, s.z + d.z * len * 0.74 + rz * 0.1);
    if (!A.set) { A.pos.copy(next); A.set = true; A.air = false; } const air = x > 0.58 && this.e > 0.12; if (air && !A.air) A.p0.copy(A.pos); const H = _cwH;
    if (air) { const k = (x - 0.58) / 0.42, m = k * k * (3 - 2 * k); H.lerpVectors(A.p0, next, m); H.y += 0.1 * Math.sin(Math.PI * k); A.pos.copy(H); A.pos.y = this.gy + 0.035; } else { if (Math.hypot(A.pos.x - s.x, A.pos.z - s.z) > len * 1.05) A.pos.copy(next); H.copy(A.pos); } A.air = air;
    // elbow out to the side and a little up
    const r = _cw3.copy(H).sub(s), L = clamp(r.length(), len * 0.3, len * 0.985); r.normalize(); const cx = (L * L + la * la - lb * lb) / (2 * L), hh = Math.sqrt(Math.max(0, la * la - cx * cx)), pole = _cwX.set(rx * 0.9 - d.x * 0.15, 0.55, rz * 0.9 - d.z * 0.15); pole.addScaledVector(r, -pole.dot(r)).normalize(); const E = _cwE.copy(s).addScaledVector(r, cx).addScaledVector(pole, hh);
    // turn the bones: upper arm from shoulder to elbow, the elbow bends like a hinge
    const u = _cwY.copy(E).sub(s).divideScalar(la), w = _cwZ.copy(s).addScaledVector(r, L).sub(E).divideScalar(lb), f = _cwX.copy(w).addScaledVector(u, -w.dot(u)); if (f.lengthSq() < 1e-5) f.copy(pole).negate(); f.normalize(); const ax = new V3().crossVectors(u, f).negate(); // hinge axis: bone down, bending forward
    const frame = (dir, M) => { const yy = _cw2.copy(dir).normalize().negate(), zz = new V3().crossVectors(ax, yy); return M.makeBasis(ax, yy, zz); }, bind = (b, M) => { const yy = _cw2.copy(b).normalize().negate(), xx = new V3(1, 0, 0).addScaledVector(yy, -yy.x).normalize(), zz = new V3().crossVectors(xx, yy); return M.makeBasis(xx, yy, zz); };
    const qa = _cwp.setFromRotationMatrix(frame(u, _cwm).multiply(bind(A.a, _cwn).transpose())), qb = _cwr.setFromRotationMatrix(frame(w, _cwm).multiply(bind(A.b, _cwn).transpose()));
    for (let i = 0; i < 3; i++) {
      const T = A.T[i], j = this.jt[['shoulder', 'elbow', 'wrist'][i] + A.L], b = h.parts[T.n].body, Q = i ? qb : qa, p = _cw1.copy(T.o).applyQuaternion(Q).add(i ? E : s); j.abs = this.om; if (b.type !== CANNON.Body.DYNAMIC || j.cut) { j.abs = null; continue; }
      if (T.fresh) { T.v.set(0, 0, 0); T.fresh = false; } else { _cw2.copy(p).sub(T.p).multiplyScalar(1 / dt); if (_cw2.lengthSq() > 64) _cw2.set(0, 0, 0); T.v.lerp(_cw2, 0.4); } T.p.copy(p);
      const st = S * this.ready * 0.8, lim = 240 * S * this.ready * dt; let dx = ((p.x - b.position.x) * 16 + T.v.x - b.velocity.x) * st, dy = ((p.y - b.position.y) * 16 + T.v.y - b.velocity.y) * st, dz = ((p.z - b.position.z) * 16 + T.v.z - b.velocity.z) * st, m = Math.hypot(dx, dy, dz), c = m > lim ? lim / m : 1; b.velocity.x += dx * c; b.velocity.y += dy * c; b.velocity.z += dz * c;
      if (i < 2) { _cwc.set(Q.x, Q.y, Q.z, Q.w); h.upright(b, _cwc, 14, 700 * S * this.ready, dt); }
    }
    d.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
  // legs, back and neck (pose, see Human.computeTargets)
  pose(o) {
    pj(o, 'spine1', -0.06); pj(o, 'spine2', -0.12 - 0.1 * this.e); pj(o, 'neck', -0.5 * this.ready * (this.restT > 0 ? 0.35 : 1), 0.25 * Math.sin(2 * Math.PI * this.u) * this.e);
    for (const L of ['L', 'R']) { const sx = L === 'L' ? 1 : -1; if (!this.leg(L)) { pj(o, 'hip' + L, 0.04, 0, 0.05 * sx); pj(o, 'knee' + L, 0.08); continue; } const k = (0.5 + 0.5 * Math.sin(2 * Math.PI * (this.u + (L === 'L' ? 0.5 : 0)) - 0.5)) * this.e; pj(o, 'hip' + L, -0.1 - 0.85 * k, 0.35 * sx * k, sx * (0.12 + 0.6 * k)); pj(o, 'knee' + L, 0.2 + 1.35 * k); pj(o, 'ankle' + L, 0.4 - 0.7 * k); }
    for (const L of ['L', 'R']) if (!this.arm(L)) { const sx = L === 'L' ? 1 : -1; pj(o, 'shoulder' + L, 0.1, 0, 0.2 * sx); pj(o, 'elbow' + L, -0.3); }
  }
}
