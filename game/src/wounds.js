'use strict';
// ---------------------------------------------------------------------------
// Gunshot wounds and the mess around them.
// - A bullet is traced through the subject's own mesh: it leaves a small round
//   entry hole with a scraped rim (soot and powder marks when the muzzle was
//   close) and, if it gets through, a larger torn exit wound on the far side.
// - Shotgun pellets that land together at close range make one ragged crater;
//   enough of them take a limb off. Explosions tear limbs away too.
// - Blood and tissue leave through the exit, spatter whoever and whatever is
//   behind, and run down walls. Hit arteries spurt. A bleeding body that is
//   dragged smears the floor, and shoes carry blood out of a pool.
// The holes themselves are drawn by the skin and clothing shaders in blood.js.
// Amount: Settings > Simulation > Gore amount. Limbs only come off with
// Dismemberment on; crash dummies never bleed or come apart.
// ---------------------------------------------------------------------------
const BALLISTICS = { // r: entry hole radius, pen: tissue it gets through (m), x: exit wound radius, pow: spray, tear: wear on a limb
  pistol: { r: 0.0047, pen: 0.24, x: [0.0075, 0.0115], pow: 1, tear: 0.6 },
  rifle: { r: 0.0043, pen: 0.5, x: [0.012, 0.02], pow: 1.7, tear: 1 },
  shotgun: { r: 0.0043, pen: 0.1, x: [0.006, 0.009], pow: 0.5, tear: 0.35 },
};
// how much of that wear takes the part off
const TEAR_OFF = { hand: 3, foot: 3, foreArm: 6, shin: 7, upperArm: 8, thigh: 11 };
const _wd1 = new V3(), _wd2 = new V3(), _wc = new THREE.Color();

const Wounds = {
  cur: null, pellets: null, queue: [], runList: [], coughs: [],

  init(scene) {
    this.fleshMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.22, envMapIntensity: 0.7, side: THREE.DoubleSide });
    const T = Blood.tex, col = (r, g, b) => new THREE.Color().setRGB(r, g, b);
    { // a run of blood down a wall: thin, uneven, with a heavy bead at the lower end (+x)
      const { c, ctx } = makeCanvas(256); ctx.clearRect(0, 0, 256, 256);
      for (let x = 6; x < 240; x += 1) {
        const w = 30 + 16 * fbm(x / 30, 3.1, 3, 71, 0) + 34 * smoothstep(196, 226, x) * (1 - smoothstep(226, 242, x)), y = 128 + (fbm(x / 60, 9.7, 2, 33, 0) - 0.5) * 34, g = Math.round(lerp(165, 255, smoothstep(120, 220, x)));
        ctx.fillStyle = `rgba(${g},${g},${g},${0.75 + 0.25 * smoothstep(120, 210, x)})`; ctx.beginPath(); ctx.ellipse(x, y, 4, w / 2, 0, 0, PI * 2); ctx.fill();
      }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.maxAniso || 4;
      this.runs = new BloodDecals(scene, t, 200, -4, col(0.13, 0.0038, 0.0044));
    }
    // shoe prints: a full one, then fainter as the sole dries
    this.prints = [0, 1, 2].map(k => {
      const { c, ctx } = makeCanvas(256); ctx.clearRect(0, 0, 256, 256); ctx.fillStyle = '#fff';
      const sole = () => { ctx.beginPath(); ctx.ellipse(172, 128, 62, 43, 0, 0, PI * 2); ctx.ellipse(52, 128, 36, 33, 0, 0, PI * 2); ctx.fill(); if (k === 0) ctx.fillRect(70, 104, 60, 44); };
      sole(); ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 3.5; for (let x = 20; x < 240; x += 13) { ctx.beginPath(); ctx.moveTo(x, 70); ctx.lineTo(x + 9, 128); ctx.lineTo(x, 186); ctx.stroke(); } // tread
      for (let i = 0; i < 45 + k * 330; i++) { ctx.globalAlpha = rand(0.3, 1); ctx.beginPath(); ctx.ellipse(rand(8, 240), rand(76, 180), rand(1, 5 + k * 3), rand(1, 4 + k * 2), rand(0, PI), 0, PI * 2); ctx.fill(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.maxAniso || 4;
      const d = new BloodDecals(scene, t, 90, -2, col(0.12, 0.0034, 0.004)); d.mesh.material.opacity = [1, 0.85, 0.65][k]; return d;
    });
  },
  clear() {
    if (!this.runs) return;
    this.runs.clear(); this.prints.forEach(p => p.clear()); this.runList.length = 0; this.queue.length = 0; this.coughs.length = 0;
    for (const h of G.humans) h._shoe = null; if (G.player) G.player._shoe = 0;
  },
  age(now) { this.runs.age(now); this.prints.forEach(p => p.age(now)); },

  // ------------------------------------------------------------ the bullet's path through the mesh
  // p, d: a line in the body's rest-pose space. Returns where it enters and leaves the part's surface.
  meshRay(h, part, p, d) {
    const geo = h.vis.mesh.geometry, A = geo.attributes, P = A.position.array, idx = geo.index.array; let dom = geo.userData.dom;
    if (!dom) { const SI = A.skinIndex.array, SW = A.skinWeight.array; dom = geo.userData.dom = new Uint16Array(A.position.count); for (let i = 0; i < dom.length; i++) { let b = 0, w = -1; for (let k = i * 4; k < i * 4 + 4; k++) if (SW[k] > w) { w = SW[k]; b = SI[k]; } dom[i] = b; } }
    const pt = h.parts[part], bi = pt.bi === undefined ? BI[part] : pt.bi, ok = new Set([bi]);
    if (/^(chest|abdomen|pelvis)$/.test(part) && !h.cutS) { ok.add(BI.chest); ok.add(BI.abdomen); ok.add(BI.pelvis); }
    if (part === 'footL') ok.add(AV_TOE_L); if (part === 'footR') ok.add(AV_TOE_R);
    let tin = Infinity, tout = -Infinity; const nin = new V3(), nout = new V3();
    for (const g of geo.groups) {
      if (g.materialIndex > 1) continue; // hair cards and cut surfaces
      for (let t = g.start; t < g.start + g.count; t += 3) {
        const i = idx[t], j = idx[t + 1], k = idx[t + 2];
        if (!ok.has(dom[i]) && !ok.has(dom[j]) && !ok.has(dom[k])) continue;
        const ax = P[i * 3], ay = P[i * 3 + 1], az = P[i * 3 + 2], ux = P[j * 3] - ax, uy = P[j * 3 + 1] - ay, uz = P[j * 3 + 2] - az, vx = P[k * 3] - ax, vy = P[k * 3 + 1] - ay, vz = P[k * 3 + 2] - az;
        const qx = d.y * vz - d.z * vy, qy = d.z * vx - d.x * vz, qz = d.x * vy - d.y * vx, det = ux * qx + uy * qy + uz * qz; if (det > -1e-12 && det < 1e-12) continue;
        const f = 1 / det, sx = p.x - ax, sy = p.y - ay, sz = p.z - az, u = f * (sx * qx + sy * qy + sz * qz); if (u < 0 || u > 1) continue;
        const rx = sy * uz - sz * uy, ry = sz * ux - sx * uz, rz = sx * uy - sy * ux, v = f * (d.x * rx + d.y * ry + d.z * rz); if (v < 0 || u + v > 1) continue;
        const s = f * (vx * rx + vy * ry + vz * rz); if (s < -0.12 || s > 0.5) continue;
        if (det > 0) { if (s < tin) { tin = s; nin.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); } } else if (s > tout) { tout = s; nout.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
      }
    }
    const at = (t, n) => ({ t, p: p.clone().addScaledVector(d, t), n: n.normalize() });
    return { in: tin < Infinity ? at(tin, nin) : null, out: tout > tin ? at(tout, nout) : null };
  },
  region(h, part, p) {
    if (h.def.neckY !== undefined && ((part === 'head' && p.y < h.def.neckY) || (part === 'chest' && p.y > h.def.neckJ.y - 0.035 && Math.abs(p.x) < 0.065 && p.z > -0.06))) return 'neck';
    return slRegion(part);
  },
  make(h, part, kind, p, n, o) {
    const region = this.region(h, part, p), base = BLEED_RATE[region] || 2;
    const w = Object.assign({ part, region, kind, bind: p.clone(), nBind: n.clone(), rate0: base * (o.sev || 1), age: 0, tau: region === 'neck' ? 90 : 60, vol: 0, sev: o.sev || 1, core: 0.0045, R: 0.005, seed: rand(0, 100),
      down: Blood.toBind(h, part, _wd1.set(0, 0, 0), null).down, drip: 0, poolT: rand(0, 0.25), wet: 1 }, o);
    const r = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)); r.addScaledVector(n, -r.dot(n)); if (r.lengthSq() < 1e-6) r.set(1, 0, 0).addScaledVector(n, -n.x); w.tan = r.normalize();
    return Blood.pushWound(h, w);
  },

  // ------------------------------------------------------------ being shot
  begin(id) { this.cur = { id, b: BALLISTICS[id] || BALLISTICS.pistol, range: 5 }; this.pellets = id === 'shotgun' ? [] : null; },
  shot(h, part, point, normal, dir, dmg) {
    const c = this.cur || { id: 'pistol', b: BALLISTICS.pistol, range: 5 };
    if (this.pellets) { this.pellets.push({ h, part, point: point.clone(), normal: normal.clone(), dir: dir.clone(), range: c.range }); return; }
    this.through(h, part, point, normal, dir, c.b, c.range);
    this.wear(h, part, c.b.tear, point, dir);
  },
  // all pellets of one blast together
  end() {
    const l = this.pellets; this.pellets = null; this.cur = null; if (!l || !l.length) return;
    const by = new Map(); for (const q of l) { const k = q.h.id + '|' + q.part; if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
    for (const g of by.values()) {
      const { h, part } = g[0], range = g[0].range, c = g.reduce((a, q) => a.add(q.point), new V3()).divideScalar(g.length), dir = g.reduce((a, q) => a.add(q.dir), new V3()).normalize(), rg = slRegion(part);
      if (h.headless && part === 'head') continue;
      const near = g.filter(q => q.point.distanceTo(c) < 0.045), limb = TEAR_OFF[rg];
      if (limb && range < 4 && g.length >= (rg === 'thigh' ? 5 : rg === 'hand' || rg === 'foot' ? 2 : 3) && this.blow(h, part, c, dir, 1.6)) continue;
      if (near.length >= 3 && range < 4.5) { this.crater(h, part, c, near[0].normal, dir, near.length, range); for (const q of g) if (!near.includes(q)) this.through(h, part, q.point, q.normal, q.dir, BALLISTICS.shotgun, range); } else for (const q of g) this.through(h, part, q.point, q.normal, q.dir, BALLISTICS.shotgun, range);
      if (!this.wear(h, part, BALLISTICS.shotgun.tear * g.length, c, dir) && g.length > 2) SFX.splat(c, 0.6);
    }
  },
  through(h, part, point, normal, dir, b, range) {
    const tb = Blood.toBind(h, part, point, dir), ray = this.meshRay(h, part, tb.p, tb.d), amt = Blood.amt, near = clamp(1 - (range - 0.7) / 1.1, 0, 1);
    let e = ray.in;
    if (!e) { const s = Blood.surfacePoint(h, part, tb.p, tb.d), off = s.p.clone().sub(tb.p); off.addScaledVector(tb.d, -off.dot(tb.d)); if (off.length() > 0.02) { Blood.addWound(h, part, point, dir, 3, 1); Blood.spray(point, normal, dir, 4, 0.5, false); return; } e = { p: s.p, n: s.n, t: 0 }; }
    const same = h.blood.wounds.find(w => w.kind === 0 && w.part === part && w.core > 0 && w.bind.distanceTo(e.p) < 0.007);
    let w = same;
    if (same) { same.age = 0; same.core = Math.min(0.009, same.core + 0.0012); same.rate0 *= 1.25; } else w = this.make(h, part, 0, e.p, e.n, { core: b.r * rand(0.92, 1.12), deep: 0.014, near, sev: 0.9 });
    const region = w.region, wp = Blood.toWorld(h, w, new V3());
    Blood.spray(wp, normal, dir, Math.round((3 + 3 * b.pow) * amt), 0.8, false);
    this.mist(wp, normal, Math.round(2 * amt), 0.8);
    SFX.splat(wp, 0.25 + 0.15 * b.pow);
    // out the other side
    const thick = ray.out && ray.in ? ray.out.t - ray.in.t : Infinity;
    if (thick < b.pen * rand(0.85, 1.15)) {
      const big = region === 'head' ? 1.25 : /hand|foot/.test(region) ? 0.8 : 1, x = this.make(h, part, 4, ray.out.p, ray.out.n, { core: Math.min(rand(b.x[0], b.x[1]) * big, 0.024), deep: rand(0.016, 0.024), sev: 1.5, R: 0.012 });
      const xp = Blood.toWorld(h, x, new V3());
      this.make(h, part, 5, ray.out.p, ray.out.n, { core: 0, rate0: 0, R: x.core * rand(3, 4.5) });
      this.gush(xp, dir, b.pow, h);
    }
    // arteries close to the surface
    const p = { neck: 0.6, thigh: 0.3, upperArm: 0.22, foreArm: 0.1, shin: 0.1 }[region] || 0;
    if (Math.random() < p * (0.6 + 0.3 * amt)) this.spurt(h, w, region === 'neck' ? 0.75 : 0.5);
    if (/chest|neck|abdomen/.test(region) && !h._cough) { h._cough = 1; this.coughs.push({ h, t: rand(1.2, 3), n: region === 'abdomen' ? 2 : 5 }); }
  },
  // ragged hole from a close shotgun blast
  crater(h, part, point, normal, dir, n, range) {
    const tb = Blood.toBind(h, part, point, dir), ray = this.meshRay(h, part, tb.p, tb.d), e = ray.in || Object.assign({ t: 0 }, Blood.surfacePoint(h, part, tb.p, tb.d));
    const w = this.make(h, part, 4, e.p, e.n, { core: Math.min(0.034, 0.013 + 0.0023 * n), deep: 0.034, near: clamp(1.3 - range / 1.8, 0, 1), sev: 2.2, R: 0.02, label: 'Shotgun wound' }), wp = Blood.toWorld(h, w, new V3());
    this.make(h, part, 5, e.p, e.n, { core: 0, rate0: 0, R: w.core * rand(2.6, 3.6) });
    this.gush(wp, normal.clone().lerp(dir, -0.2).normalize(), 1.6, h); this.bits(wp, normal, Math.round(6 * Blood.amt), 3);
    if (ray.out && ray.out.t - e.t < 0.26) { const x = this.make(h, part, 4, ray.out.p, ray.out.n, { core: rand(0.012, 0.02), deep: 0.02, sev: 1.2, R: 0.014 }); this.gush(Blood.toWorld(h, x, new V3()), dir, 1.8, h); }
    if (w.region !== 'head' && Math.random() < 0.6) this.spurt(h, w, 0.6);
    SFX.splat(wp, 0.9);
    if (!TEAR_OFF[w.region]) { h.damage(part, 9 * n, 'bullet'); h.consciousness = Math.min(h.consciousness, h.consciousness - 35); if (h.state === 'active') h.fall(); } // nobody stays on their feet after that
    if (/chest|abdomen/.test(w.region) && !h._cough) { h._cough = 1; this.coughs.push({ h, t: rand(0.8, 2), n: 5 }); }
  },
  // blood and tissue thrown out of a wound along dir
  gush(p, dir, pow, self) {
    const amt = Blood.amt;
    Blood.spray(p, dir, dir, Math.round(9 * pow * amt), 1.5, true);
    for (let i = 0; i < Math.round(3 * pow * amt); i++) Blood.fling(p, FX.randDir(dir, 0.4, new V3()).multiplyScalar(rand(2.5, 8)), rand(0.016, 0.04));
    this.mist(p, dir, Math.round(4 * pow * amt), 2.2);
    this.bits(p, dir, Math.round(1.2 * pow * amt), 4);
    const a = p.clone().addScaledVector(dir, 0.05), wall = Phys.raycast(a, a.clone().addScaledVector(dir, 4), GROUP.STATIC);
    if (wall) for (let i = 0; i < 1 + Math.round(pow * 0.8); i++) { const s = (0.07 + 0.05 * wall.distance) * rand(0.7, 1.3) * Math.sqrt(pow) * (0.7 + 0.3 * amt); Blood.pending.push({ t: 0.02 + wall.distance / 11, p: wall.point.clone().add(Gore.tangent(wall.normal, i * rand(0.03, 0.14))), n: wall.normal.clone(), sx: s, sy: s * rand(0.75, 1), ang: rand(0, PI * 2), type: pow > 1.4 && i === 0 ? 'burst' : 'splat' }); }
    this.splash(p, dir, pow, self);
  },
  mist(p, dir, n, v) { for (let i = 0; i < n; i++) { FX.randDir(dir, 0.6, _wd1).multiplyScalar(rand(0.2, 1) * v); FX.smokeP.emit(p, _wd1, rand(0.2, 0.55), 0.025, rand(0.1, 0.24), [0.28, 0.016, 0.015], [0.16, 0.022, 0.02], rand(0.25, 0.5), 5, 0.5, false); } },
  bits(p, dir, n, v) { if (!Gore.enabled) return; for (let i = 0; i < n; i++) Gore.spawnChunk(p, FX.randDir(dir, 0.6, new V3()).multiplyScalar(rand(0.4, 1) * v).add(new V3(0, rand(0.2, 1.4), 0)), i % 5 === 4); },
  spurt(h, w, amp) { Gore.jets.push({ h, w, part: w.part, bind: w.bind.clone().addScaledVector(w.nBind, 0.004), nBind: w.nBind.clone(), t: 0, dur: rand(5, 9), hr: rand(1.3, 1.8), ph: rand(0, 0.4), acc: 0, floorT: 0, floorY: 0, floorN: new V3(0, 1, 0), amp }); },
  // people close by are spattered
  splash(p, dir, pow, self) {
    for (const h of G.humans) {
      if (h === self || h.isDummy || !h.blood || !h.avatar || h.removed) continue; let left = 1 + Math.round(Blood.amt);
      for (const n of ['chest', 'head', 'abdomen', 'upperArmL', 'upperArmR', 'thighL', 'thighR']) {
        if (left <= 0) break; if (n === 'head' && h.headless) continue;
        const b = h.parts[n].body, to = _wd2.set(b.position.x - p.x, b.position.y - p.y, b.position.z - p.z), d = to.length(); if (d > 1.2 + 0.5 * pow || d < 0.05) continue;
        to.divideScalar(d); if (to.dot(dir) < 0.35 || Math.random() > 0.85) continue;
        if (h.blood.wounds.filter(w => w.kind === 5).length > 7) break;
        const t = to.clone(), q = Blood.toBind(h, n, new V3(b.position.x, b.position.y, b.position.z).addScaledVector(t, -0.1).add(new V3(rand(-0.05, 0.05), rand(-0.07, 0.07), rand(-0.05, 0.05))), t), e = this.meshRay(h, n, q.p, q.d).in; if (!e) continue;
        this.make(h, n, 5, e.p, e.n, { core: 0, rate0: 0, R: rand(0.05, 0.1) }); left--;
      }
    }
  },

  // ------------------------------------------------------------ limbs torn off
  wear(h, part, k, point, dir) {
    const rg = slRegion(part), lim = TEAR_OFF[rg]; if (!lim || !Slice.canCut(h) || Slice.isLost(h, part)) return false;
    h._tear = h._tear || {}; const v = h._tear[part] = (h._tear[part] || 0) + k * (0.5 + 0.25 * Blood.amt);
    return v >= lim && this.blow(h, part, point, dir, 1);
  },
  // tear a limb off near point; the cut is uneven and throws tissue about
  blow(h, part, point, dir, force) {
    if (!Slice.canCut(h) || h.removed || !h.parts[part] || Slice.isLost(h, part) || (h.cutS && h.cutS.frags.length > 18)) return false;
    const rg = slRegion(part), lim = TEAR_OFF[rg]; if (!lim) return false;
    const side = part.replace(/~.*$/, '').slice(-1), axisPart = rg === 'hand' ? 'foreArm' + side : rg === 'foot' ? 'shin' + side : part, ab = h.parts[axisPart].body, jd = h.joints.find(j => j.def.child === part.replace(/~.*$/, ''));
    const n = new V3(rand(-0.3, 0.3), 1, rand(-0.3, 0.3)).normalize().applyQuaternion(new Q4(ab.quaternion.x, ab.quaternion.y, ab.quaternion.z, ab.quaternion.w)), b = h.parts[part].body, at = point.clone();
    if ((rg === 'hand' || rg === 'foot') && jd) { Blood.toWorld(h, { part, bind: jd.def.pos, nBind: n }, at); at.addScaledVector(n, rg === 'foot' ? 0.045 : 0.02); }
    const x = dir.clone().addScaledVector(n, -dir.dot(n)); if (x.lengthSq() < 0.02) x.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).addScaledVector(n, -x.dot(n)); x.normalize();
    const pl = { p: at, n, x, y: new V3().crossVectors(x, n).normalize(), rag: rg === 'hand' ? 0.005 : 0.011, push: dir.clone(), force: force * 1.3, torn: true };
    const pr = Slice.probe(h, pl); if (!pr) return false;
    let best = null, bd = 0.2; for (const c of pr.clusters) { if (c.segs.length < 4 || c.area < 1.5e-4 || c.area > 0.04 || slRegion(c.node.base) === 'head') continue; const q = Math.hypot(Math.max(c.x0, Math.min(0, c.x1)), Math.max(c.y0, Math.min(0, c.y1))); if (q < bd) { bd = q; best = c; } }
    if (!best || Slice.isLost(h, best.node.key)) return false;
    const sel = [best]; for (const q of pr.clusters) if (q !== best && q.cx > best.x0 - 0.01 && q.cx < best.x1 + 0.01 && q.cy > best.y0 - 0.01 && q.cy < best.y1 + 0.01) sel.push(q);
    const r = Slice.apply(pr, sel, pl); if (!r) return false;
    this.gush(at, dir, 2, h); this.bits(at, dir, Math.round(7 * Blood.amt), 4.5); this.mist(at, dir, Math.round(6 * Blood.amt), 2.5);
    for (let i = 0; i < 4 * Blood.amt; i++) Blood.fling(at, FX.randDir(new V3(0, 0.6, 0), 1.1, new V3()).multiplyScalar(rand(1.5, 5)), rand(0.02, 0.05));
    const f = Phys.raycast(at, at.clone().add(new V3(dir.x * 0.4, -2.6, dir.z * 0.4)), GROUP.STATIC); if (f) { const s = rand(0.5, 0.85); Blood.pending.push({ t: 0.3, p: f.point.clone(), n: f.normal.clone(), sx: s * 1.2, sy: s, ang: rand(0, PI * 2), type: 'burst' }); }
    SFX.gore(at); return true;
  },
  // the trunk torn across: 'waist' (through the belly) or 'ribs' (through the lower chest). Only the trunk is cut, not an arm hanging beside it
  blowTrunk(h, where, dir, force) {
    if (!Slice.canCut(h) || h.removed || (h.cutS && h.cutS.frags.length > 22)) return false;
    const part = where === 'ribs' ? 'chest' : 'abdomen'; if (!h.parts[part] || Slice.isLost(h, part)) return false;
    const b = h.parts[part].body, q = new Q4(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), n = new V3(rand(-0.25, 0.25), 1, rand(-0.25, 0.25)).normalize().applyQuaternion(q), at = toT(b.position).addScaledVector(n, where === 'ribs' ? -0.06 : 0.01);
    const x = dir.clone().addScaledVector(n, -dir.dot(n)); if (x.lengthSq() < 0.02) x.set(1, 0, 0).applyQuaternion(q).addScaledVector(n, -0.0); x.normalize();
    const pl = { p: at, n, x, y: new V3().crossVectors(x, n).normalize(), rag: 0.016, push: dir.clone(), force: force * 1.5, torn: true };
    const pr = Slice.probe(h, pl); if (!pr) return false;
    const sel = pr.clusters.filter(c => c.segs.length >= 4 && /^(abdomen|chest|pelvis)$/.test(String(c.node.base)) && !Slice.isLost(h, c.node.key)); if (!sel.length) return false;
    const r = Slice.apply(pr, sel, pl); if (!r) return false;
    this.gush(at, dir, 3, h); this.bits(at, dir, Math.round(14 * Blood.amt), 5.5); this.mist(at, dir, Math.round(10 * Blood.amt), 3);
    for (let i = 0; i < 10 * Blood.amt; i++) Blood.fling(at, FX.randDir(new V3(0, 0.6, 0), 1.1, new V3()).multiplyScalar(rand(1.5, 6)), rand(0.025, 0.06));
    const f = Phys.raycast(at, at.clone().add(new V3(dir.x * 0.4, -2.6, dir.z * 0.4)), GROUP.STATIC); if (f) { const s = rand(0.8, 1.2); Blood.pending.push({ t: 0.3, p: f.point.clone(), n: f.normal.clone(), sx: s * 1.4, sy: s, ang: rand(0, PI * 2), type: 'burst' }); }
    if (!h.slain) { h.slain = 'Deceased - torn apart by the blast'; if (h.state !== 'unconscious') h.knockOut(); }
    SFX.gore(at); return true;
  },
  // torn ends are never clean: rags of skin and muscle round the edge, pulp inside, splintered bone sticking out
  shred(h, S, c, pl, s, rim, pr) {
    const tally = new Map(), SI = h.vis.mesh.geometry.attributes.skinIndex.array, o0 = c.off + c.base[s]; for (let i = 0; i < c.loop.length; i++) { const nd = S.bones[SI[(o0 + i) * 4]]; tally.set(nd, (tally.get(nd) || 0) + 1); }
    const nd = [...tally].sort((a, b) => b[1] - a[1])[0][0], bone = h.vis.skeleton.bones[nd.bi]; if (!bone) return;
    const out = Slice.dirToBind(nd, _wd1.copy(pl.n).multiplyScalar(s ? -1 : 1), new V3()), loc = w => Slice.nodeToBind(nd, w, new V3()).sub(nd.bind), mid = loc(c.cw), R = c.spread, pos = [], nor = [], col = [];
    const add = (g, m, f) => { const gi = g.index ? g.toNonIndexed() : g, P = gi.attributes.position, N = gi.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), v = new V3(), k = new THREE.Color(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); f(v, k); col.push(k.r, k.g, k.b); v.applyMatrix4(m); pos.push(v.x, v.y, v.z); (g.type === 'IcosahedronGeometry' ? v.fromBufferAttribute(P, i) : v.fromBufferAttribute(N, i)).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); } if (gi !== g) gi.dispose(); };
    const up = new V3(0, 1, 0), M = (p, d, sx, sy, sz) => new THREE.Matrix4().compose(p, new Q4().setFromUnitVectors(up, d).multiply(new Q4().setFromAxisAngle(up, rand(0, PI * 2))), new V3(sx, sy, sz)), meat = () => { const a = Math.random(), b = [lerp(0.1, 0.25, a), lerp(0.005, 0.026, a), lerp(0.004, 0.02, a)]; return (v, k) => k.setRGB(...b).multiplyScalar(0.75 + 0.4 * Math.abs(Math.sin(v.x * 9 + v.y * 23))); };
    const skin = (v, k) => k.setRGB(0.36, 0.09, 0.07).multiplyScalar(0.8 + 0.3 * Math.sin(v.y * 7));
    // rags round the rim, hanging outwards
    const L = c.loop.length, n1 = Math.min(26, 10 + Math.round(R * 260));
    for (let i = 0; i < n1; i++) {
      const e = c.loop[Math.floor(rand(0, L))], p = loc(_wd2.set(pr.ex[e], pr.ey[e], pr.ez[e])), rad = p.clone().sub(mid); rad.addScaledVector(out, -rad.dot(out)).normalize();
      const len = R * rand(0.14, 0.42), d = out.clone().multiplyScalar(rand(0.5, 1)).addScaledVector(rad, rand(-0.35, 0.6)).add(new V3(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3))).normalize();
      add(pick(Gore.lumps), M(p.addScaledVector(rad, -R * 0.05).addScaledVector(d, len * 0.35), d, R * rand(0.06, 0.17), len, R * rand(0.018, 0.045)), i % 3 ? meat() : skin);
    }
    // pulp over the cut surface
    for (let i = 0; i < n1; i++) {
      const e = c.loop[Math.floor(rand(0, L))], p = loc(_wd2.set(pr.ex[e], pr.ey[e], pr.ez[e])).lerp(mid, rand(0.15, 1)), d = out.clone().add(new V3(rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.7, 0.7))).normalize();
      add(pick(Gore.lumps), M(p, d, R * rand(0.13, 0.32), R * rand(0.04, 0.12), R * rand(0.1, 0.26)), meat());
    }
    // broken bone: both bones in the forearm and shin
    const br = { upperArm: 0.0105, foreArm: 0.0065, thigh: 0.016, shin: 0.0115, hand: 0.005, foot: 0.008 }[c.rg];
    if (br && R > br * 1.6) for (const q of /foreArm|shin/.test(c.rg) ? [-1, 1] : [0]) {
      const r = q === 1 && c.rg === 'shin' ? br * 0.6 : br, len = rand(1.1, 2.6) * br * (s ? 1 : 0.7) + 0.012, g = new THREE.CylinderGeometry(r * 0.96, r, 1, 14, 5, true), P = g.attributes.position, sd = rand(0, 9);
      for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), t = P.getY(i) + 0.5; P.setY(i, t * (0.62 + 0.38 * Math.sin(a * 2 + sd) * Math.sin(a * 5 + sd * 2) + 0.2 * Math.sin(a + sd))); } g.computeVertexNormals();
      const at = pl.p.clone().addScaledVector(pl.x, c.ax.x + q * br * 1.7).addScaledVector(pl.y, c.ax.y + q * br * 0.6), d = out.clone().add(new V3(rand(-0.12, 0.12), rand(-0.12, 0.12), rand(-0.12, 0.12))).normalize(), tone = (v, k) => k.setRGB(0.6, 0.47, 0.32).lerp(_wc.setRGB(0.24, 0.012, 0.01), clamp(1.1 - v.y * 1.7 + 0.45 * Math.sin(v.x / r * 3 + v.y * 9 + sd), 0.1, 0.95));
      add(g, M(loc(at).addScaledVector(out, -0.004), d, 1, len, 1), tone); g.dispose();
      const mar = new THREE.CylinderGeometry(r * 0.72, r * 0.72, 1, 10, 1), mk = (v, k) => k.setRGB(0.13, 0.01, 0.009); add(mar, M(loc(at).addScaledVector(out, len * 0.12), d, 1, len * 0.45, 1), mk); mar.dispose();
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, this.fleshMat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; bone.add(m); (S.dress = S.dress || []).push(m);
  },
  // a Blast Shotgun hit: the subject dies and, with gore on, is torn completely apart by the shot (crash dummies are only thrown)
  destroy(h, dir) {
    if (!h || h.removed || (h._wd && G.time - h._wd < 2)) return; h._wd = G.time; const d = dir.clone(); d.y = Math.max(d.y, 0) + 0.2; d.normalize();
    for (const b of Slice.bodies(h)) { b.velocity.x += d.x * rand(6, 10); b.velocity.y += d.y * rand(6, 10) + rand(0, 1.5); b.velocity.z += d.z * rand(6, 10); b.angularVelocity.x += rand(-8, 8); b.angularVelocity.z += rand(-8, 8); }
    for (const n of PART_NAMES) h.damage(n, 120, 'blast');
    if (h.state === 'active' || h.state === 'getup' || h.state === 'held') h.fall(); else if (h.state === 'crawl') h.setState('fallen');
    if (!h.isDummy) { h.consciousness = -25; h.knockOut(); }
    if (!h.isDummy && h.blood && Blood.enabled) this.blast(h, 1, d, true);
  },
  // an explosion close by: one limb per frame, so the game keeps running smoothly
  blast(h, f, dir, sure) {
    if (h.isDummy || !h.blood || f < 0.4) return; if (!sure && h._wd && G.time - h._wd < 2) return;
    const c = h.center(); this.gush(c, dir, 1 + f, h); this.bits(c, dir, Math.round(5 * f * Blood.amt), 7); this.mist(c, dir, Math.round(8 * Blood.amt), 3);
    for (let i = 0; i < 8 * f * Blood.amt; i++) Blood.fling(c, FX.randDir(dir, 0.9, new V3()).multiplyScalar(rand(2, 10)), rand(0.02, 0.055));
    const fl = Phys.raycast(c, c.clone().add(new V3(0, -2.5, 0)), GROUP.STATIC); if (fl) for (let i = 0; i < 2; i++) { const s = rand(0.8, 1.3) * (0.5 + 0.5 * f); Blood.pending.push({ t: 0.1 + i * 0.1, p: fl.point.clone().add(new V3(dir.x * i * 0.8, 0, dir.z * i * 0.8)), n: fl.normal.clone(), sx: s * 1.5, sy: s, ang: Math.atan2(-dir.z, dir.x), type: 'burst' }); }
    if (!Slice.canCut(h) || f < 0.45) return;
    // right on top of it: the whole body comes apart, the limbs, the head and the trunk
    if (sure || (f > 0.8 && Math.random() < clamp((f - 0.75) * 3, 0, 1) * (0.6 + 0.4 * Math.min(1, Blood.amt)))) {
      for (let i = 0; i < 40 * Blood.amt; i++) Gore.spawnChunk(c.clone().add(new V3(rand(-0.15, 0.15), rand(-0.3, 0.3), rand(-0.15, 0.15))), FX.randDir(new V3(dir.x, 0.6, dir.z), 1.1, new V3()).multiplyScalar(rand(1.5, 9)), i % 4 === 0, rand(1, 2.2));
      for (const p of ['thighL', 'thighR', 'upperArmL', 'upperArmR']) this.queue.push({ h, part: p, dir: dir.clone(), f });
      this.queue.push({ h, part: 'waist', dir: dir.clone(), f }); if (f > 0.92) this.queue.push({ h, part: 'ribs', dir: dir.clone(), f }); this.queue.push({ h, part: 'head', dir: dir.clone(), f });
      return;
    }
    const n = Math.min(6, Math.round((f - 0.35) * (3.5 + 1.5 * Blood.amt))), parts = ['foreArmL', 'foreArmR', 'shinL', 'shinR', 'upperArmL', 'upperArmR', 'thighL', 'thighR', 'handL', 'handR', 'footL', 'footR'].map(p => [Math.random() + (/thigh|upper/.test(p) ? 0.25 : 0), p]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
    const used = new Set(); let k = 0;
    for (const p of parts) { if (k >= n) break; const limb = (/Arm|hand/.test(p) ? 'a' : 'l') + p.slice(-1); if (used.has(limb)) continue; used.add(limb); this.queue.push({ h, part: p, dir: dir.clone(), f }); k++; }
    if (f > 0.85 && Math.random() < 0.35 * Blood.amt) this.queue.push({ h, part: 'head', dir: dir.clone(), f });
  },

  // ------------------------------------------------------------ surfaces
  wallRuns(p, n, size) {
    const k = Math.min(4, Math.round(rand(0.4, 1.4) * Blood.amt)), f = Phys.raycast(p.clone().addScaledVector(n, 0.03), p.clone().addScaledVector(n, 0.03).add(new V3(0, -4, 0)), GROUP.STATIC), room = f ? f.distance : 3, side = new V3(0, 1, 0).cross(n).normalize();
    for (let i = 0; i < k; i++) {
      const L = Math.min(room, rand(0.12, 0.5) * (0.6 + size * 4)); if (L < 0.05) continue;
      const at = p.clone().addScaledVector(side, rand(-0.5, 0.5) * size).add(new V3(0, rand(-0.3, 0.1) * size, 0)), id = this.runs.add(at, n, 0.004, 0.004, Blood.surfAng(n, _wd1.set(0, -1, 0)), 95);
      this.runList.push({ id, top: this.runs.pos[id].clone(), L, l: 0.004, w: rand(0.011, 0.024), v: rand(0.05, 0.16), wait: rand(0.05, 0.9) }); if (this.runList.length > 150) this.runList.shift();
    }
  },
  // a wound rubbing along the floor
  drag(h, w, wp, b, dt) {
    w.smT = (w.smT || 0) - dt; if (w.smT > 0) return; w.smT = 0.06;
    const sp = Math.hypot(b.velocity.x, b.velocity.z), f = sp > 0.25 ? Phys.raycast(_wd1.copy(wp).add(_wd2.set(0, 0.06, 0)), _wd2.copy(wp).add({ x: 0, y: -0.2, z: 0 }), GROUP.STATIC) : null;
    if (!f || f.normal.y < 0.6) { w.smL = null; return; }
    if (w.smL) { const d = w.smL.distanceTo(f.point); if (d < 0.025) return; if (d < 0.6) { const k = clamp(0.045 + 0.011 * Math.sqrt(w.vol * Blood.amt), 0.05, 0.17); Blood.smear(w.smL, f.point, f.normal, k); Blood.smear(w.smL, f.point, f.normal, k * 0.6); } }
    w.smL = f.point.clone();
  },
  inPool(x, y, z) { for (const p of Blood.poolList) if (p.r > 0.05 && Math.abs(p.c.y - y) < 0.15 && Math.hypot(p.c.x - x, p.c.z - z) < p.r * 0.75) return true; return false; },
  print(p, yaw, left, wet, len) {
    const f = Phys.raycast(p.clone().add(new V3(0, 0.15, 0)), p.clone().add(new V3(0, -0.3, 0)), GROUP.STATIC); if (!f || f.normal.y < 0.7) return;
    this.prints[wet > 0.62 ? 0 : wet > 0.32 ? 1 : 2].add(f.point, f.normal, len, len * (left ? 0.62 : -0.62), Blood.surfAng(f.normal, new V3(Math.sin(yaw), 0, Math.cos(yaw))), 120);
  },
  shoes(dt) {
    if (!Blood.poolList.length && !this.anyWet) return; this.anyWet = false;
    const pl = G.player, pb = pl && pl.body;
    if (pb && !pl.noclip && pl.grounded) {
      const y = pb.position.y - STAND_H, sp = Math.hypot(pb.velocity.x, pb.velocity.z); if (this.inPool(pb.position.x, y, pb.position.z)) pl._shoe = 1;
      if (pl._shoe > 0.1) { this.anyWet = true; pl._walk = (pl._walk || 0) + sp * dt; if (pl._walk > 0.68 && sp > 0.4) { pl._walk = 0; pl._left = !pl._left; const yaw = Math.atan2(pb.velocity.x, pb.velocity.z), s = pl._left ? 0.1 : -0.1; this.print(new V3(pb.position.x + Math.cos(yaw) * s, y, pb.position.z - Math.sin(yaw) * s), yaw, pl._left, pl._shoe, 0.3); pl._shoe *= 0.86; } }
    }
    for (const h of G.humans) {
      if (h.removed || h.state !== 'active' || h.isDummy) continue; const S = h._shoe || (h._shoe = { L: { wet: 0, up: false }, R: { wet: 0, up: false } });
      for (const s of ['L', 'R']) {
        const b = h.parts['foot' + s].body, q = S[s], v = Math.hypot(b.velocity.x, b.velocity.z);
        if (v > 0.7) q.up = true; if (q.wet > 0.1) this.anyWet = true; if (v > 0.3 || !q.up) continue; q.up = false; // just put down
        const y = b.position.y - 0.06; if (this.inPool(b.position.x, y, b.position.z)) { if (q.wet < 0.5 && h.blood) this.splashShoe(h, 'foot' + s); q.wet = 1; this.anyWet = true; continue; }
        if (q.wet > 0.1) { const f = _wd1.set(0, 0, 1).applyQuaternion(_bq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)); this.print(new V3(b.position.x, y, b.position.z).addScaledVector(f, 0.02), Math.atan2(f.x, f.z), s === 'L', q.wet, 0.29); q.wet *= 0.84; }
      }
    }
  },
  splashShoe(h, part) { const c = h.parts[part].def.pos; this.make(h, part, 5, new V3(c.x, 0.01, c.z + 0.03), new V3(0, 0, 1), { core: 0, rate0: 0, R: 0.12 }); },

  // ------------------------------------------------------------ per frame (simulation time)
  update(dt) {
    if (dt <= 0 || !this.runs) return;
    if (this.queue.length) { const q = this.queue.shift(); if (!q.h.removed && q.h.blood && Blood.enabled) { if (q.part === 'head') { if (Gore.canDestroy(q.h)) Gore.destroyHead(q.h, q.dir, null); } else if (q.part === 'waist' || q.part === 'ribs') { this.blowTrunk(q.h, q.part, q.dir, 1.4 + 2.6 * q.f); } else { const b = q.h.parts[q.part].body; this.blow(q.h, q.part, new V3(b.position.x, b.position.y, b.position.z), q.dir, 1.4 + 2.6 * q.f); } } }
    for (let i = this.runList.length - 1; i >= 0; i--) {
      const r = this.runList[i]; if (r.wait > 0) { r.wait -= dt; continue; }
      r.l += r.v * (1.05 - r.l / r.L) * dt; this.runs.pos[r.id].copy(r.top).y -= r.l * 0.5; this.runs.resize(r.id, r.l, r.w);
      if (r.l >= r.L * 0.98) this.runList.splice(i, 1);
    }
    this.shoes(dt);
    for (const c of this.coughs) { // blood coming up
      const h = c.h; c.t -= dt; if (c.t > 0) continue; c.n--; c.t = rand(1.6, 4);
      if (h.removed || !h.blood || !h._cough || h.headless || !h.conscious || Slice.isLost(h, 'head')) { c.n = 0; continue; }
      const y = h.def.neckY + 0.04 * h.P.s, q = this.meshRay(h, 'head', new V3(0, y, h.def.parts.head.pos.z + 0.25), new V3(0, 0, -1)).in; if (!q) { c.n = 0; continue; }
      let w = h.blood.wounds.find(o => o.mouth); if (!w) w = this.make(h, 'head', 3, q.p, q.n, { core: 0, rate0: 0.5, R: 0.006, mouth: true, label: 'Coughing blood', tau: 30 }); else { w.rate0 = 0.5; w.age = 0; }
      const n = new V3(), p = Blood.toWorld(h, w, new V3(), n); n.y -= 0.25; Blood.spray(p, n, n, Math.round(5 * Blood.amt), 0.6, false); this.mist(p, n, 2, 0.7); SFX.grunt(p, h.voice, 0.35);
    }
    this.coughs = this.coughs.filter(c => c.n > 0);
  },
};
