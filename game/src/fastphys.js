'use strict';
// ---------------------------------------------------------------------------
// Faster inner loops for cannon-es. Every number is computed with the same
// operations in the same order as in the library, so the simulation gives
// exactly the same result; only the bookkeeping around it is cheaper:
// - broadphase: pairs that can never touch (two parts of the building) are not
//   visited, and body data is read from flat arrays
// - bodies held together by a joint are found in a set instead of comparing
//   every joint with every pair
// - contacts of the previous step are remembered in a set, not in a matrix
//   that has to be cleared
// - solver: everything that stays the same between iterations is computed once
//   and kept in one flat array
// ---------------------------------------------------------------------------
const FastPhys = (() => {
  const B = CANNON.Body, CE = CANNON.ContactEquation, RE = CANNON.RotationalEquation, FE = CANNON.FrictionEquation;
  const STATIC = B.STATIC, DYNAMIC = B.DYNAMIC, KINEMATIC = B.KINEMATIC, SLEEPING = B.SLEEPING, AWAKE = B.AWAKE, SLEEPY = B.SLEEPY;
  const pairKey = (a, b) => a.id < b.id ? a.id * 4194304 + b.id : b.id * 4194304 + a.id;

  class PairSet { // which bodies touched
    constructor() { this.s = new Set(); }
    get(a, b) { return this.s.has(pairKey(a, b)) ? 1 : 0; }
    set(a, b, v) { if (v) this.s.add(pairKey(a, b)); else this.s.delete(pairKey(a, b)); }
    reset() { if (this.s.size) this.s.clear(); }
    setNumObjects() { /* grows by itself */ }
  }
  const NO_KEEPER = { current: [], previous: [], set() {}, tick() {}, getDiff() {} }; // nobody listens to begin/end of contact

  // ---------------------------------------------------------------- broadphase
  let cap = 0, _px, _rad, _lo, _up, _grp, _msk, _still, _hid, _limb;
  function room(n) {
    if (n <= cap) return; cap = Math.max(256, n * 2);
    _px = new Float64Array(cap); _rad = new Float64Array(cap); _lo = new Float64Array(cap * 3); _up = new Float64Array(cap * 3); _grp = new Int32Array(cap); _msk = new Int32Array(cap); _still = new Uint8Array(cap); _hid = new Int32Array(cap); _limb = new Int8Array(cap);
  }
  // ---- big worlds: everything that never moves is sorted into squares of 8 m once, so nobody has to look at the whole city
  const CELL = 8, BIG = 450; let grid = null;
  function buildGrid(l, version) {
    const g = { v: version, cells: new Map(), wide: [], stamp: 0 }; for (const b of l) { if (b.type !== STATIC) continue; if (b.aabbNeedsUpdate) b.updateAABB(); b._st = 0; const u = b.aabb.lowerBound, v = b.aabb.upperBound, x0 = Math.floor(u.x / CELL), x1 = Math.floor(v.x / CELL), z0 = Math.floor(u.z / CELL), z1 = Math.floor(v.z / CELL); if (!((x1 - x0 + 1) * (z1 - z0 + 1) < 80)) { g.wide.push(b); continue; } for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x * 4096 + z; let c = g.cells.get(k); if (!c) g.cells.set(k, c = []); c.push(b); } } return g;
  }
  const overlap = (u, v, a, b) => ((u.x <= b.x && b.x <= v.x) || (a.x <= v.x && v.x <= b.x)) && ((u.y <= b.y && b.y <= v.y) || (a.y <= v.y && v.y <= b.y)) && ((u.z <= b.z && b.z <= v.z) || (a.z <= v.z && v.z <= b.z));
  function statics(u, v, fn) { const g = grid, s = ++g.stamp; for (const b of g.wide) fn(b); const x0 = Math.floor(u.x / CELL), x1 = Math.floor(v.x / CELL), z0 = Math.floor(u.z / CELL), z1 = Math.floor(v.z / CELL); for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const c = g.cells.get(x * 4096 + z); if (c) for (let i = 0; i < c.length; i++) { const b = c[i]; if (b._st !== s) { b._st = s; fn(b); } } } }
  const movers = []; let moversAt = -1;
  function splitBodies(bp, world) { if (!grid || grid.v !== world._sv) grid = buildGrid(world.bodies, world._sv); if (moversAt !== world._bv) { moversAt = world._bv; movers.length = 0; for (const b of world.bodies) if (b.type !== STATIC) movers.push(b); } for (let i = 1; i < movers.length; i++) { const v = movers[i]; if (v.aabbNeedsUpdate) v.updateAABB(); let j = i - 1; for (; j >= 0 && movers[j].aabb.lowerBound.x > v.aabb.lowerBound.x; j--) movers[j + 1] = movers[j]; movers[j + 1] = v; } if (movers.length && movers[0].aabbNeedsUpdate) movers[0].updateAABB(); }
  function pairsBig(world, bp, p1, p2) {
    splitBodies(bp, world); const n = movers.length;
    for (let i = 0; i < n; i++) {
      const a = movers[i], u = a.aabb.lowerBound, v = a.aabb.upperBound, rest = a.sleepState === SLEEPING, kin = a.type === KINEMATIC;
      if (!rest && !kin) statics(u, v, b => { if ((a.collisionFilterGroup & b.collisionFilterMask) === 0 || (b.collisionFilterGroup & a.collisionFilterMask) === 0) return; if (overlap(u, v, b.aabb.lowerBound, b.aabb.upperBound)) { p1.push(b); p2.push(a); } });
      for (let j = i + 1; j < n; j++) { const b = movers[j], w = b.aabb.lowerBound; if (w.x > v.x) break; if ((kin && b.type === KINEMATIC) || (rest && b.sleepState === SLEEPING) || !bp.needBroadphaseCollision(a, b)) continue; if (overlap(u, v, w, b.aabb.upperBound)) { p1.push(a); p2.push(b); } }
    }
  }

  const loose = []; // indexes of bodies that can move
  // same filter as Phys.init puts on the library's broadphase (see there for the reasons)
  function ghost(p, q) { const a = p.human, b = q.human; return a.ghost && (a.ghost === b || (a === b && (p.limb === 2 || q.limb === 2))); }
  function collisionPairs(world, p1, p2) {
    if (world.bodies.length > BIG) { pairsBig(world, this, p1, p2); this.dirty = true; return; }
    const l = this.axisList, N = l.length; if (this.dirty) { this.sortList(); this.dirty = false; } room(N); loose.length = 0;
    const px = _px, rad = _rad, lo = _lo, up = _up, grp = _grp, msk = _msk, still = _still, hid = _hid, limb = _limb;
    for (let i = 0; i < N; i++) {
      const b = l[i]; if (b.aabbNeedsUpdate) b.updateAABB(); const a = b.aabb, u = a.lowerBound, v = a.upperBound, k = i * 3, ud = b.ud, h = ud && ud.human;
      px[i] = b.position.x; rad[i] = b.boundingRadius; lo[k] = u.x; lo[k + 1] = u.y; lo[k + 2] = u.z; up[k] = v.x; up[k + 1] = v.y; up[k + 2] = v.z; grp[i] = b.collisionFilterGroup; msk[i] = b.collisionFilterMask;
      still[i] = (b.type & STATIC) !== 0 || b.sleepState === SLEEPING ? 1 : 0; if (!still[i]) loose.push(i);
      hid[i] = h ? h.id : 0; limb[i] = h ? (ud.limb || 0) : 0; // a person on their feet does not bump into their own legs
      if (h && h.gait && h.gait.live) limb[i] |= 8; if (h && h.ghost) limb[i] |= 16;
    }
    const NL = loose.length; let first = 0;
    for (let i = 0; i < N; i++) {
      const st = still[i], gi = grp[i], mi = msk[i], k = i * 3, edge = px[i] + rad[i], hi = hid[i], li = limb[i];
      while (first < NL && loose[first] <= i) first++;
      const end = st ? NL : N;
      for (let c = st ? first : i + 1; c < end; c++) {
        const j = st ? loose[c] : c;
        if ((gi & msk[j]) === 0 || (grp[j] & mi) === 0) continue;
        if (hi && hid[j]) {
          const lj = limb[j];
          if (hi === hid[j] && (li & 8) && (li & 7) && (lj & 7) && ((li & 7) === 1 || (lj & 7) === 1)) continue;
          if ((li & 16) && ghost(l[i].ud, l[j].ud)) continue;
        }
        if (!(px[j] - rad[j] < edge)) break;
        const m = j * 3;
        if (!((lo[m] <= up[k] && up[k] <= up[m]) || (lo[k] <= up[m] && up[m] <= up[k]))) continue;
        if (!((lo[m + 1] <= up[k + 1] && up[k + 1] <= up[m + 1]) || (lo[k + 1] <= up[m + 1] && up[m + 1] <= up[k + 1]))) continue;
        if (!((lo[m + 2] <= up[k + 2] && up[k + 2] <= up[m + 2]) || (lo[k + 2] <= up[m + 2] && up[m + 2] <= up[k + 2]))) continue;
        p1.push(l[i]); p2.push(l[j]);
      }
    }
  }
  function aabbQuery(world, box, result) {
    result = result || []; if (world && world.bodies.length > BIG) { if (!grid || grid.v !== world._sv || moversAt !== world._bv) splitBodies(this, world); const u = box.lowerBound, v = box.upperBound; statics(u, v, b => { if (overlap(u, v, b.aabb.lowerBound, b.aabb.upperBound)) result.push(b); }); for (let i = 0; i < movers.length; i++) { const b = movers[i]; if (b.aabbNeedsUpdate) b.updateAABB(); if (overlap(u, v, b.aabb.lowerBound, b.aabb.upperBound)) result.push(b); } return result; }
    if (this.dirty) { this.sortList(); this.dirty = false; }
    const l = this.axisList, a = box.lowerBound, b = box.upperBound, ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z;
    for (let i = 0, N = l.length; i < N; i++) {
      const o = l[i]; if (o.aabbNeedsUpdate) o.updateAABB(); const u = o.aabb.lowerBound, v = o.aabb.upperBound;
      if (((ax <= v.x && v.x <= bx) || (u.x <= bx && bx <= v.x)) && ((ay <= v.y && v.y <= by) || (u.y <= by && by <= v.y)) && ((az <= v.z && v.z <= bz) || (u.z <= bz && bz <= v.z))) result.push(o);
    }
    return result;
  }

  // ---------------------------------------------------------------- solver
  let eqCap = 0, J, Bs, iC, lam, mn, mx, ep, ia, ib, rotOnly, bCap = 0, V, IM, II, F; const used = [];
  function solve(h, world) {
    const eqs = this.equations, N = eqs.length; if (!N) return 0;
    if (N > eqCap) { eqCap = N * 2; J = new Float64Array(eqCap * 18); Bs = new Float64Array(eqCap); iC = new Float64Array(eqCap); lam = new Float64Array(eqCap); mn = new Float64Array(eqCap); mx = new Float64Array(eqCap); ep = new Float64Array(eqCap); ia = new Int32Array(eqCap); ib = new Int32Array(eqCap); rotOnly = new Uint8Array(eqCap); }
    if (world.bodies.length + N > bCap) { bCap = world.bodies.length * 2 + N; V = new Float64Array(bCap * 6); IM = new Float64Array(bCap); II = new Float64Array(bCap * 9); F = new Float64Array(bCap * 6); }
    used.length = 0; const take = b => {
      const n = used.length; b._si = n; used.push(b); const o = n * 6, q = n * 9, f = b.force, t = b.torque; let im = 0; V[o] = V[o + 1] = V[o + 2] = V[o + 3] = V[o + 4] = V[o + 5] = 0;
      if (b.sleepState === SLEEPING || b.type === KINEMATIC) { for (let k = 0; k < 9; k++) II[q + k] = 0; } else { const e = b.invInertiaWorld.elements; im = b.invMass; for (let k = 0; k < 9; k++) II[q + k] = e[k]; }
      IM[n] = im; F[o] = im * f.x; F[o + 1] = im * f.y; F[o + 2] = im * f.z; F[o + 3] = II[q] * t.x + II[q + 1] * t.y + II[q + 2] * t.z; F[o + 4] = II[q + 3] * t.x + II[q + 4] * t.y + II[q + 5] * t.z; F[o + 5] = II[q + 6] * t.x + II[q + 7] * t.y + II[q + 8] * t.z; return n;
    };
    for (let j = 0; j < N; j++) { const c = eqs[j]; c.bi._si = -1; c.bj._si = -1; }
    for (let j = 0; j < N; j++) {
      const c = eqs[j], bi = c.bi, bj = c.bj, a = bi._si < 0 ? take(bi) : bi._si, b = bj._si < 0 ? take(bj) : bj._si, o = j * 18, C = c.constructor; ia[j] = a; ib[j] = b; rotOnly[j] = 0;
      const fa = a * 6, fb = b * 6; let rhs;
      if (C === RE) {
        const n = c.axisA, m = c.axisB, nx = n.x, ny = n.y, nz = n.z, mxx = m.x, my = m.y, mz = m.z; rotOnly[j] = 1;
        const bx = ny * mz - nz * my, by = nz * mxx - nx * mz, bz = nx * my - ny * mxx, ax = my * nz - mz * ny, ay = mz * nx - mxx * nz, az = mxx * ny - my * nx;
        J[o + 3] = ax; J[o + 4] = ay; J[o + 5] = az; J[o + 9] = bx; J[o + 10] = by; J[o + 11] = bz;
        if (c._cm !== c.maxAngle) { c._cm = c.maxAngle; c._cc = Math.cos(c.maxAngle); } const w = bi.angularVelocity, u = bj.angularVelocity;
        const g = c._cc - (nx * mxx + ny * my + nz * mz), GW = (w.x * ax + w.y * ay + w.z * az) + (u.x * bx + u.y * by + u.z * bz), Gf = (F[fa + 3] * ax + F[fa + 4] * ay + F[fa + 5] * az) + (F[fb + 3] * bx + F[fb + 4] * by + F[fb + 5] * bz);
        rhs = -g * c.a - GW * c.b - h * Gf;
      } else if (C === CE || C === FE) {
        const ct = C === CE, n = ct ? c.ni : c.t, ri = c.ri, rj = c.rj, nx = n.x, ny = n.y, nz = n.z;
        const rx = ri.y * nz - ri.z * ny, ry = ri.z * nx - ri.x * nz, rz = ri.x * ny - ri.y * nx, sx = rj.y * nz - rj.z * ny, sy = rj.z * nx - rj.x * nz, sz = rj.x * ny - rj.y * nx;
        J[o] = -nx; J[o + 1] = -ny; J[o + 2] = -nz; J[o + 3] = -rx; J[o + 4] = -ry; J[o + 5] = -rz; J[o + 6] = nx; J[o + 7] = ny; J[o + 8] = nz; J[o + 9] = sx; J[o + 10] = sy; J[o + 11] = sz;
        const Gf = ((F[fa] * -nx + F[fa + 1] * -ny + F[fa + 2] * -nz) + (F[fa + 3] * -rx + F[fa + 4] * -ry + F[fa + 5] * -rz)) + ((F[fb] * nx + F[fb + 1] * ny + F[fb + 2] * nz) + (F[fb + 3] * sx + F[fb + 4] * sy + F[fb + 5] * sz)), vi = bi.velocity, wi = bi.angularVelocity, vj = bj.velocity, wj = bj.angularVelocity;
        if (ct) {
          const x = bi.position, y = bj.position, g = nx * (y.x + rj.x - x.x - ri.x) + ny * (y.y + rj.y - x.y - ri.y) + nz * (y.z + rj.z - x.z - ri.z), e1 = c.restitution + 1;
          const GW = e1 * (vj.x * nx + vj.y * ny + vj.z * nz) - e1 * (vi.x * nx + vi.y * ny + vi.z * nz) + (wj.x * sx + wj.y * sy + wj.z * sz) - (wi.x * rx + wi.y * ry + wi.z * rz); rhs = -g * c.a - GW * c.b - h * Gf;
        } else { const GW = ((vi.x * -nx + vi.y * -ny + vi.z * -nz) + (wi.x * -rx + wi.y * -ry + wi.z * -rz)) + ((vj.x * nx + vj.y * ny + vj.z * nz) + (wj.x * sx + wj.y * sy + wj.z * sz)); rhs = -GW * c.b - h * Gf; }
      } else { // any other kind of equation: let the library do it
        bi.updateSolveMassProperties(); bj.updateSolveMassProperties(); rhs = c.computeB(h); const A = c.jacobianElementA, D = c.jacobianElementB; [A.spatial, A.rotational, D.spatial, D.rotational].forEach((v, k) => { J[o + k * 3] = v.x; J[o + k * 3 + 1] = v.y; J[o + k * 3 + 2] = v.z; });
      }
      const p = a * 9, q = b * 9, r0 = J[o + 3], r1 = J[o + 4], r2 = J[o + 5], s0 = J[o + 9], s1 = J[o + 10], s2 = J[o + 11];
      const t0 = II[p] * r0 + II[p + 1] * r1 + II[p + 2] * r2, t1 = II[p + 3] * r0 + II[p + 4] * r1 + II[p + 5] * r2, t2 = II[p + 6] * r0 + II[p + 7] * r1 + II[p + 8] * r2, u0 = II[q] * s0 + II[q + 1] * s1 + II[q + 2] * s2, u1 = II[q + 3] * s0 + II[q + 4] * s1 + II[q + 5] * s2, u2 = II[q + 6] * s0 + II[q + 7] * s1 + II[q + 8] * s2;
      J[o + 12] = t0; J[o + 13] = t1; J[o + 14] = t2; J[o + 15] = u0; J[o + 16] = u1; J[o + 17] = u2;
      let d = IM[a] + IM[b]; d += t0 * r0 + t1 * r1 + t2 * r2; d += u0 * s0 + u1 * s1 + u2 * s2; Bs[j] = rhs; iC[j] = 1 / (d + c.eps); ep[j] = c.eps; mn[j] = c.minForce; mx[j] = c.maxForce; lam[j] = 0;
    }
    const it = iterate(N, this.iterations, this.tolerance * this.tolerance, J, V, Bs, iC, lam, mn, mx, ep, ia, ib, IM, rotOnly);
    for (let i = 0; i < used.length; i++) { const b = used[i], o = i * 6, v = b.velocity, w = b.angularVelocity, f = b.linearFactor, g = b.angularFactor; v.x += V[o] * f.x; v.y += V[o + 1] * f.y; v.z += V[o + 2] * f.z; w.x += V[o + 3] * g.x; w.y += V[o + 4] * g.y; w.z += V[o + 5] * g.z; }
    return it;
  }

  // the iterations themselves: plain local arrays, so the browser can turn this into tight machine code
  function iterate(N, max, tol, J, V, Bs, iC, lam, mn, mx, ep, ia, ib, IM, rotOnly) {
    let it = 0;
    for (; it < max; it++) {
      let tot = 0;
      for (let j = 0, o = 0; j < N; j++, o += 18) {
        const A = ia[j], B = ib[j], a = A * 6, b = B * 6, l = lam[j], a3 = V[a + 3], a4 = V[a + 4], a5 = V[a + 5], b3 = V[b + 3], b4 = V[b + 4], b5 = V[b + 5];
        const ra = a3 * J[o + 3] + a4 * J[o + 4] + a5 * J[o + 5], rb = b3 * J[o + 9] + b4 * J[o + 10] + b5 * J[o + 11];
        if (rotOnly[j] === 1) {
          let d = iC[j] * (Bs[j] - (ra + rb) - ep[j] * l); if (l + d < mn[j]) d = mn[j] - l; else if (l + d > mx[j]) d = mx[j] - l;
          if (d === 0) continue; lam[j] = l + d; tot += d > 0 ? d : -d;
          V[a + 3] = a3 + d * J[o + 12]; V[a + 4] = a4 + d * J[o + 13]; V[a + 5] = a5 + d * J[o + 14]; V[b + 3] = b3 + d * J[o + 15]; V[b + 4] = b4 + d * J[o + 16]; V[b + 5] = b5 + d * J[o + 17];
        } else {
          const j0 = J[o], j1 = J[o + 1], j2 = J[o + 2], j6 = J[o + 6], j7 = J[o + 7], j8 = J[o + 8], a0 = V[a], a1 = V[a + 1], a2 = V[a + 2], b0 = V[b], b1 = V[b + 1], b2 = V[b + 2];
          let d = iC[j] * (Bs[j] - (((a0 * j0 + a1 * j1 + a2 * j2) + ra) + ((b0 * j6 + b1 * j7 + b2 * j8) + rb)) - ep[j] * l); if (l + d < mn[j]) d = mn[j] - l; else if (l + d > mx[j]) d = mx[j] - l;
          if (d === 0) continue; lam[j] = l + d; tot += d > 0 ? d : -d; const p = IM[A] * d, q = IM[B] * d;
          V[a] = a0 + p * j0; V[a + 1] = a1 + p * j1; V[a + 2] = a2 + p * j2; V[b] = b0 + q * j6; V[b + 1] = b1 + q * j7; V[b + 2] = b2 + q * j8;
          V[a + 3] = a3 + d * J[o + 12]; V[a + 4] = a4 + d * J[o + 13]; V[a + 5] = a5 + d * J[o + 14]; V[b + 3] = b3 + d * J[o + 15]; V[b + 4] = b4 + d * J[o + 16]; V[b + 5] = b5 + d * J[o + 17];
        }
      }
      if (tot * tot < tol) break;
    }
    return it;
  }
  // ---------------------------------------------------------------- one step of the world
  const p1 = [], p2 = [], oldContacts = [], frictionPool = [], evt = { type: 'collide', body: null, contact: null }, pre = { type: 'preStep' }, post = { type: 'postStep' }; let joined = new Set(), joinedV = -1;
  const damp = (b, dt) => { if (b._dl !== b.linearDamping || b._da !== b.angularDamping || b._dt !== dt) { b._dl = b.linearDamping; b._da = b.angularDamping; b._dt = dt; b._pl = Math.pow(1 - b.linearDamping, dt); b._pa = Math.pow(1 - b.angularDamping, dt); } };
  function internalStep(dt) {
    this.dt = dt; const bodies = this.bodies, N = bodies.length, contacts = this.contacts, solver = this.solver, cons = this.constraints, g = this.gravity, gx = g.x, gy = g.y, gz = g.z;
    for (let i = 0; i < N; i++) { const b = bodies[i]; if (b.type === DYNAMIC) { const f = b.force, m = b.mass; f.x += m * gx; f.y += m * gy; f.z += m * gz; } }
    for (const s of this.subsystems) s.update();
    p1.length = p2.length = 0; this.broadphase.collisionPairs(this, p1, p2);
    if (joinedV !== this._cv) { joinedV = this._cv; joined = new Set(); for (const c of cons) if (!c.collideConnected) joined.add(pairKey(c.bodyA, c.bodyB)); }
    { let n = 0; for (let k = 0; k < p1.length; k++) if (!joined.has(pairKey(p1[k], p2[k]))) { p1[n] = p1[k]; p2[n] = p2[k]; n++; } p1.length = p2.length = n; }
    this.collisionMatrixTick();
    for (let i = 0; i < contacts.length; i++) oldContacts.push(contacts[i]); contacts.length = 0; const fr = this.frictionEquations; for (let i = 0; i < fr.length; i++) frictionPool.push(fr[i]); fr.length = 0;
    this.narrowphase.getContacts(p1, p2, this, contacts, oldContacts, fr, frictionPool);
    for (let i = 0; i < fr.length; i++) solver.addEquation(fr[i]);
    for (let k = 0, n = contacts.length; k < n; k++) {
      const c = contacts[k], bi = c.bi, bj = c.bj, A = bi.material, M = bj.material; if (A && M && A.restitution >= 0 && M.restitution >= 0) c.restitution = A.restitution * M.restitution;
      solver.addEquation(c);
      if (bi.allowSleep && bi.type === DYNAMIC && bi.sleepState === SLEEPING && bj.sleepState === AWAKE && bj.type !== STATIC && bj.velocity.lengthSquared() + bj.angularVelocity.lengthSquared() >= bj.sleepSpeedLimit ** 2 * 2) bi.wakeUpAfterNarrowphase = true;
      if (bj.allowSleep && bj.type === DYNAMIC && bj.sleepState === SLEEPING && bi.sleepState === AWAKE && bi.type !== STATIC && bi.velocity.lengthSquared() + bi.angularVelocity.lengthSquared() >= bi.sleepSpeedLimit ** 2 * 2) bj.wakeUpAfterNarrowphase = true;
      this.collisionMatrix.set(bi, bj, true);
      if (!this.collisionMatrixPrevious.get(bi, bj)) { evt.body = bj; evt.contact = c; bi.dispatchEvent(evt); evt.body = bi; bj.dispatchEvent(evt); }
    }
    for (let i = 0; i < N; i++) { const b = bodies[i]; if (b && b.wakeUpAfterNarrowphase) { b.wakeUp(); b.wakeUpAfterNarrowphase = false; } }
    for (let i = 0; i < cons.length; i++) { const c = cons[i], q = c.equations; c.update(); for (let j = 0; j < q.length; j++) solver.addEquation(q[j]); }
    solver.solve(dt, this); solver.removeAllEquations();
    for (let i = 0; i < N; i++) { const b = bodies[i]; if (b.type & DYNAMIC) { damp(b, dt); const v = b.velocity, w = b.angularVelocity, l = b._pl, a = b._pa; v.x *= l; v.y *= l; v.z *= l; w.x *= a; w.y *= a; w.z *= a; } }
    this.dispatchEvent(pre); const qn = this.stepnumber % (this.quatNormalizeSkip + 1) === 0, qf = this.quatNormalizeFast; let active = !this.allowSleep;
    for (let i = 0; i < N; i++) { const b = bodies[i]; if (b.type !== STATIC) b.integrate(dt, qn, qf); b.force.set(0, 0, 0); b.torque.set(0, 0, 0); }
    this.broadphase.dirty = true; this.stepnumber += 1; this.dispatchEvent(post);
    if (this.allowSleep) for (let i = 0; i < N; i++) { const b = bodies[i]; if (b.type !== STATIC || b.sleepState === SLEEPY) b.sleepTick(this.time); if (b.sleepState !== SLEEPING) active = true; }
    this.hasActiveBodies = active;
  }

  return {
    install(w) {
      w._cv = 0; w._bv = 0; w._sv = 0; const ab = w.addBody, rb = w.removeBody; w.addBody = function (b) { this._bv++; if (b.type === STATIC) this._sv++; return ab.call(this, b); }; w.removeBody = function (b) { this._bv++; if (b.type === STATIC) this._sv++; return rb.call(this, b); }; const add = w.addConstraint, rem = w.removeConstraint; w.addConstraint = function (c) { this._cv++; return add.call(this, c); }; w.removeConstraint = function (c) { this._cv++; return rem.call(this, c); };
      w.collisionMatrix = new PairSet(); w.collisionMatrixPrevious = new PairSet(); w.bodyOverlapKeeper = w.shapeOverlapKeeper = NO_KEEPER;
      const table = new Map(); w.getContactMaterial = function (a, b) { const k = a.id < b.id ? a.id * 65536 + b.id : b.id * 65536 + a.id; let m = table.get(k); if (m === undefined) table.set(k, m = this.contactMaterialTable.get(a.id, b.id) || null); return m; };
      w.broadphase.collisionPairs = collisionPairs; w.broadphase.aabbQuery = aabbQuery; w.solver.solve = solve; w.internalStep = internalStep;
    },
  };
})();
