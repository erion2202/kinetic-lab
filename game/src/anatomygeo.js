'use strict';
// ---------------------------------------------------------------------------
// The skeleton and the organs, built for one person from their own body sizes.
// Everything is made in "bind space" (the person standing, facing +Z, their
// left is +X, metres) and merged into one bone mesh and one organ mesh per body
// part, coloured per vertex. Used by anatomy3d.js (X-ray and loose organs).
// ---------------------------------------------------------------------------
const AGC = {
  bone: '#e6d9bd', boneEnd: '#d9c7a0', cart: '#c9d6d4', disc: '#bfcfcc', tooth: '#f3eee2', socket: '#170e0a',
  lung: '#d88d92', lungDark: '#9c535c', heart: '#7c1d1b', heartFat: '#d9b468', aorta: '#b3271f', vein: '#4b3f7c', coronary: '#5a0d0b',
  liver: '#5f1d15', gall: '#4f6c2b', stomach: '#d49b8d', spleen: '#5b1f30', pancreas: '#d8ae78', kidney: '#6f2519', adrenal: '#c8963e',
  bladder: '#d6b29c', gut: '#dda194', colon: '#c98d7d', trachea: '#e2d4c8', esoph: '#c88a82', ureter: '#d0b2a0',
};
const _agC = {}; const agCol = k => _agC[k] || (_agC[k] = new THREE.Color(AGC[k] || k));
const agHash = v => { const s = Math.sin(v.x * 127.1 + v.y * 311.7 + v.z * 74.7) * 43758.5453; return s - Math.floor(s); };
const agNoise = (v, f) => { const a = Math.sin(v.x * f + 1.3) * Math.sin(v.y * f * 1.3 + 2.1) * Math.sin(v.z * f * 0.9 + 0.7); return a * 0.5 + 0.5; };

// ---------------------------------------------------------------- shape helpers (all return geometry in bind space)
const _agY = new V3(0, 1, 0);
function agOrient(g, a, b) { const d = b.clone().sub(a), L = d.length(); g.applyQuaternion(new Q4().setFromUnitVectors(_agY, d.multiplyScalar(1 / L))); g.translate(a.x, a.y, a.z); return g; }
// a bone of revolution from a to b; prof: [[t 0..1, radius], ...]
function agLathe(a, b, prof, seg) { const L = a.distanceTo(b), pts = prof.map(([t, r]) => new THREE.Vector2(Math.max(1e-4, r), t * L)); return agOrient(new THREE.LatheGeometry(pts, Math.max(6, Math.round((seg || 12) * 0.6))), a, b); }
// a tube along points whose radius follows rf(t)
function agTube(pts, rf, segs, rad) {
  segs = Math.max(3, Math.round(segs * 0.55)); rad = Math.max(5, Math.round(rad * 0.7));
  const cu = new THREE.CatmullRomCurve3(pts), fr = cu.computeFrenetFrames(segs, false), pos = [], idx = [], R = typeof rf === 'function' ? rf : () => rf;
  for (let i = 0; i <= segs; i++) { const t = i / segs, p = cu.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], r = R(t); for (let j = 0; j <= rad; j++) { const q = j / rad * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); pos.push(p.x + (N.x * c + B.x * s) * r, p.y + (N.y * c + B.y * s) * r, p.z + (N.z * c + B.z * s) * r); } }
  for (let i = 0; i < segs; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a rounded lump: unit sphere, deformed by f(v) (unit coordinates), scaled by r, moved to c
function agBlob(c, r, f, ws, hs) { const g = new THREE.SphereGeometry(1, Math.max(8, Math.round((ws || 22) * 0.6)), Math.max(6, Math.round((hs || 16) * 0.6))), p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (f) f(v); p.setXYZ(i, c.x + v.x * r[0], c.y + v.y * r[1], c.z + v.z * r[2]); } g.computeVertexNormals(); return g; }
function agBox(c, s, q) { const g = new THREE.BoxGeometry(s[0], s[1], s[2]); if (q) g.applyQuaternion(q); g.translate(c.x, c.y, c.z); return g; }
const agQ = (x, y, z) => new Q4().setFromEuler(new THREE.Euler(x || 0, y || 0, z || 0, 'YXZ'));
// one mesh from many pieces, each with a colour (or a colour function of the vertex)
function agMerge(list) {
  let n = 0; const items = list.map(e => { const g = e.g.index ? e.g.toNonIndexed() : e.g; if (!g.attributes.normal) g.computeVertexNormals(); n += g.attributes.position.count; return { g, src: e.g, c: e.c, j: e.j === undefined ? 0.12 : e.j, bl: e.bl }; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), v = new V3(), col = new THREE.Color(); let o = 0;
  for (const e of items) {
    const p = e.g.attributes.position, nn = e.g.attributes.normal;
    for (let i = 0; i < p.count; i++, o++) { v.fromBufferAttribute(p, i); P[o * 3] = v.x; P[o * 3 + 1] = v.y; P[o * 3 + 2] = v.z; N[o * 3] = nn.getX(i); N[o * 3 + 1] = nn.getY(i); N[o * 3 + 2] = nn.getZ(i); if (typeof e.c === 'function') e.c(v, col); else col.copy(typeof e.c === 'string' ? agCol(e.c) : e.c); if (e.j) col.multiplyScalar(1 + (agHash(v) - 0.5) * e.j); if (e.bl) { col.lerp(agCol('#6d0806'), 0.62 * smoothstep(0.46, 0.8, agNoise(v, 140) * 0.55 + agNoise(v, 33) * 0.55)); if (agNoise(v, 410) > 0.84) col.lerp(agCol('#220201'), 0.7); } C[o * 3] = col.r; C[o * 3 + 1] = col.g; C[o * 3 + 2] = col.b; }
    if (e.g !== e.src) e.g.dispose(); e.src.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return g;
}

// ---------------------------------------------------------------- the person
function anBuildBody(h) {
  const def = h.def, P = def.parts, J = {}, s = (h.P && h.P.s) || 1, fem = !!(h.P && h.P.female); def.joints.forEach(j => J[j.name] = j.pos.clone());
  const bones = {}, organs = {}, flesh = {}, F = (part, g, c, j) => (flesh[part] = flesh[part] || []).push({ g, c, j: j === undefined ? 0.1 : j, bl: 1 }), B = (part, g, c, j) => (bones[part] = bones[part] || []).push({ g, c, j }), O = (part, g, c, j) => (organs[part] = organs[part] || []).push({ g, c, j, bl: 1 });
  const ch = P.chest.shapes[0].h, ab = P.abdomen.shapes[0].h, pv = P.pelvis.shapes[0].h, cp = P.chest.pos, ap = P.abdomen.pos, pp = P.pelvis.pos;
  const partAtY = y => y < J.spine1.y ? 'pelvis' : y < J.spine2.y ? 'abdomen' : y < J.neck.y ? 'chest' : 'head';
  // a tube that runs through several parts is cut where it crosses from one to the next
  const split = (pts, rf, col, sink, rad) => { const seg = []; let cur = null; pts.forEach((p, i) => { const q = partAtY(p.y); if (q !== cur) { if (seg.length) seg[seg.length - 1].pts.push(p.clone()); seg.push({ part: q, pts: i ? [pts[i - 1].clone(), p.clone()] : [p.clone()], i0: i }); cur = q; } else seg[seg.length - 1].pts.push(p.clone()); }); const n = pts.length - 1; for (const sg of seg) { if (sg.pts.length < 2) continue; const t0 = Math.max(0, sg.i0 - 1) / n, t1 = Math.min(1, (sg.i0 + sg.pts.length - 1) / n); sink(sg.part, agTube(sg.pts, t => (typeof rf === 'function' ? rf(t0 + (t1 - t0) * t) : rf), Math.max(4, sg.pts.length * 3), rad || 8), col); } };
  const boneCol = k => (v, c) => c.copy(agCol('bone')).lerp(agCol('boneEnd'), agNoise(v, 260) * 0.5).multiplyScalar(0.92 + 0.1 * agNoise(v, 900));

  // ---------------- spine: 7 neck, 12 chest and 5 lower back vertebrae on an S-curve, discs between, sacrum and tailbone
  const hs = P.head.shapes[0], hc = P.head.pos.clone().add(new V3(hs.o[0], hs.o[1], hs.o[2])), skullBase = hc.y - hs.r * 0.62;
  const sp = new THREE.CatmullRomCurve3([new V3(0, pp.y + 0.03 * s, -pv[2] * 0.45), new V3(0, J.spine1.y, -ab[2] * 0.3), new V3(0, J.spine2.y + 0.01, -ab[2] * 0.5), new V3(0, cp.y - 0.02 * s, -ch[2] * 0.74), new V3(0, J.neck.y - 0.03 * s, -ch[2] * 0.45), new V3(0, (J.neck.y + skullBase) / 2, -0.012 * s), new V3(0, skullBase - 0.005, -0.018 * s)]);
  const NV = 24;
  for (let i = 0; i < NV; i++) {
    const t = 1 - (i + 0.5) / NV, p = sp.getPointAt(t), tg = sp.getTangentAt(t), q = new Q4().setFromUnitVectors(_agY, tg), reg = i < 7 ? 'C' : i < 19 ? 'T' : 'L';
    const r = (reg === 'C' ? 0.0085 + i * 0.0004 : reg === 'T' ? 0.0105 + (i - 7) * 0.0004 : 0.016 + (i - 19) * 0.0011) * s, hgt = (reg === 'C' ? 0.011 : reg === 'T' ? 0.016 : 0.021) * s, part = partAtY(p.y), bc = boneCol();
    const body = new THREE.CylinderGeometry(r, r * 1.04, hgt, 9, 1); body.applyQuaternion(q); body.translate(p.x, p.y, p.z); B(part, body, bc);
    const back = new V3(0, 0, -1).applyQuaternion(q);
    const arch = new THREE.TorusGeometry(r * 0.62, r * 0.2, 4, 9); arch.rotateX(Math.PI / 2); arch.applyQuaternion(q); const ac = p.clone().addScaledVector(back, r * 1.35); arch.translate(ac.x, ac.y, ac.z); B(part, arch, bc);
    const spin = agBox(new V3(), [r * 0.35, hgt * 0.75, r * (reg === 'C' ? 1.4 : 2.1)], q.clone().multiply(agQ(reg === 'T' ? -0.6 : -0.25, 0, 0))); const sc = p.clone().addScaledVector(back, r * (reg === 'C' ? 2.4 : 3.0)).add(new V3(0, reg === 'T' ? -hgt * 0.5 : 0, 0)); spin.translate(sc.x, sc.y, sc.z); B(part, spin, bc);
    for (const sx of [1, -1]) { const tr = agBox(new V3(), [r * (reg === 'L' ? 1.9 : 1.5), hgt * 0.4, r * 0.45], q); const tc = p.clone().addScaledVector(back, r * 1.2).add(new V3(sx * r * 1.45, 0, 0)); tr.translate(tc.x, tc.y, tc.z); B(part, tr, bc); }
    if (i < NV - 1) { const t2 = 1 - (i + 1) / NV, d = sp.getPointAt(t2), dc = new THREE.CylinderGeometry(r * 0.98, r * 0.98, hgt * 0.32, 9, 1, true); dc.applyQuaternion(new Q4().setFromUnitVectors(_agY, sp.getTangentAt(t2))); dc.translate(d.x, d.y, d.z); B(partAtY(d.y), dc, 'disc', 0.05); }
  }
  // sacrum (a curved wedge) and tailbone
  { const top = sp.getPointAt(0), sh = new THREE.Shape(); sh.moveTo(-0.052 * s, 0); sh.lineTo(0.052 * s, 0); sh.quadraticCurveTo(0.03 * s, -0.06 * s, 0.008 * s, -0.11 * s); sh.lineTo(-0.008 * s, -0.11 * s); sh.quadraticCurveTo(-0.03 * s, -0.06 * s, -0.052 * s, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022 * s, bevelEnabled: true, bevelThickness: 0.005 * s, bevelSize: 0.005 * s, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, -0.011 * s); g.rotateX(0.45); g.translate(top.x, top.y - 0.005, top.z - 0.006); B('pelvis', g, boneCol());
    const tb = []; for (let i = 0; i < 4; i++) tb.push(new V3(0, top.y - 0.105 * s - i * 0.011 * s, top.z - 0.04 * s + i * 0.008 * s)); B('pelvis', agTube(tb, t => (0.006 - 0.003 * t) * s, 8, 8), boneCol()); }

  // ---------------- ribcage: 12 pairs that sweep round and down, cartilage to the breastbone (1-7), to the rib above (8-10), floating (11-12)
  const stTop = new V3(0, J.neck.y - 0.03 * s, ch[2] * 0.92), stBot = new V3(0, cp.y - ch[1] * 0.62, ch[2] * 1.0), stAt = k => stTop.clone().lerp(stBot, k);
  const ribEnd = [], ribPath = {};
  for (let i = 0; i < 12; i++) {
    const t = 1 - (7 + i + 0.5) / NV, v0 = sp.getPointAt(t), w = Math.sin(Math.PI * Math.min(1, (i + 1.2) / 15)), rx = ch[0] * (0.36 + 0.66 * w), rz = ch[2] * (0.55 + 0.42 * w), zc = v0.z + rz * 0.98, drop = (0.045 + i * 0.011) * s, reach = i < 7 ? 0.88 : i < 10 ? 0.8 - (i - 7) * 0.05 : 0.45 + (i - 10) * 0.08;
    for (const sx of [1, -1]) {
      const pts = []; for (let k = 0; k <= 12; k++) { const f = k / 12, a = 0.18 + f * Math.PI * reach; pts.push(new V3(sx * (rx * Math.sin(a) + 0.012 * s), v0.y + 0.004 + 0.012 * s * Math.sin(f * Math.PI * 0.6) - drop * Math.pow(f, 1.6) - (k === 0 ? 0 : 0.004 * s), zc - rz * Math.cos(a))); }
      pts.unshift(v0.clone().add(new V3(sx * 0.012 * s, 0.002, -0.006 * s)));
      B('chest', agTube(pts, f => (0.0042 + 0.0012 * Math.sin(f * Math.PI)) * s, 26, 7), boneCol()); ribPath[i + (sx > 0 ? 'L' : 'R')] = pts;
      const e = pts[pts.length - 1]; ribEnd.push({ i, sx, e });
      if (i < 7) { const to = stAt(0.08 + i * 0.13).add(new V3(sx * 0.014 * s, 0, -0.004 * s)); B('chest', agTube([e, e.clone().lerp(to, 0.45).add(new V3(sx * 0.008 * s, 0.003 * s, 0.006 * s)), to], 0.0032 * s, 10, 6), 'cart', 0.04); }
      else if (i < 10) { const up = ribEnd.find(q => q.i === i - 1 && q.sx === sx); if (up) B('chest', agTube([e, e.clone().lerp(up.e, 0.5).add(new V3(sx * -0.004 * s, 0, 0.004 * s)), up.e.clone().add(new V3(sx * -0.006 * s, -0.002 * s, 0))], 0.0028 * s, 10, 6), 'cart', 0.04); }
    }
  }
  // breastbone: handle, body and the small tip
  B('chest', agBlob(stAt(0.08), [0.024 * s, 0.022 * s, 0.006 * s], v => { v.x *= 1 - 0.35 * Math.max(0, -v.y); }), boneCol());
  B('chest', agBlob(stAt(0.55), [0.015 * s, stTop.distanceTo(stBot) * 0.42, 0.005 * s]), boneCol());
  B('chest', agBlob(stBot.clone().add(new V3(0, -0.012 * s, -0.004 * s)), [0.006 * s, 0.014 * s, 0.003 * s]), 'cart', 0.04);

  // ---------------- shoulders: collarbones (S-curved), shoulder blades with their ridge
  for (const sx of [1, -1]) {
    const L = sx > 0 ? 'L' : 'R', sh = J['shoulder' + L], ac = sh.clone().add(new V3(-sx * 0.012 * s, 0.022 * s, -0.004 * s)), st = stTop.clone().add(new V3(sx * 0.02 * s, 0.006 * s, -0.004 * s));
    B('chest', agTube([st, st.clone().lerp(ac, 0.3).add(new V3(0, 0.006 * s, 0.012 * s)), st.clone().lerp(ac, 0.7).add(new V3(0, 0.01 * s, -0.006 * s)), ac], t => (0.0065 - 0.0015 * Math.sin(t * Math.PI)) * s, 18, 8), boneCol());
    const sc = new V3(sx * sh.x * 0.0 + sx * Math.abs(sh.x) * 0.55, sh.y - 0.075 * s, -ch[2] * 0.86);
    B('chest', agBlob(sc, [0.05 * s, 0.075 * s, 0.005 * s], v => { const k = (v.y + 1) / 2; v.x = v.x * (0.12 + 0.88 * Math.pow(k, 0.75)) + sx * 0.25 * (1 - k); v.z -= 0.9 * v.x * v.x; }, 22, 16), boneCol()); // shoulder blade: a triangle, pointed at the bottom
    B('chest', agTube([sc.clone().add(new V3(-sx * 0.035 * s, 0.035 * s, -0.004 * s)), sc.clone().add(new V3(sx * 0.01 * s, 0.05 * s, -0.012 * s)), ac.clone().add(new V3(0, -0.005 * s, -0.022 * s))], t => (0.004 + 0.003 * t) * s, 12, 6), boneCol());
    B('chest', agBlob(sh.clone().add(new V3(-sx * 0.004 * s, -0.006 * s, -0.004 * s)), [0.008 * s, 0.017 * s, 0.014 * s]), 'cart', 0.05); // glenoid socket
  }

  // ---------------- arms: upper arm bone with its ball, the two forearm bones, the 27 bones of the hand
  for (const sx of [1, -1]) {
    const L = sx > 0 ? 'L' : 'R', sh = J['shoulder' + L], el = J['elbow' + L], wr = J['wrist' + L], bc = boneCol();
    B('upperArm' + L, agBlob(sh.clone().add(new V3(-sx * 0.004 * s, -0.004 * s, 0)), [0.021 * s, 0.022 * s, 0.021 * s]), bc);
    B('upperArm' + L, agLathe(sh.clone().add(new V3(0, -0.012 * s, 0)), el.clone().add(new V3(0, -0.004 * s, 0)), [[0, 0.017], [0.08, 0.014], [0.2, 0.0105], [0.55, 0.0095], [0.82, 0.011], [0.93, 0.017], [1, 0.012]].map(([t, r]) => [t, r * s]), 12), bc);
    for (const k of [1, -1]) B('upperArm' + L, agBlob(el.clone().add(new V3(k * 0.016 * s, 0.002, 0)), [0.009 * s, 0.009 * s, 0.011 * s]), bc);
    const inn = -sx, ulA = el.clone().add(new V3(inn * 0.007 * s, 0.014 * s, -0.012 * s)), ulB = wr.clone().add(new V3(inn * 0.011 * s, 0, -0.004 * s)), raA = el.clone().add(new V3(-inn * 0.01 * s, -0.006 * s, 0.004 * s)), raB = wr.clone().add(new V3(-inn * 0.011 * s, 0, 0.006 * s));
    B('foreArm' + L, agLathe(ulA, ulB, [[0, 0.011], [0.08, 0.009], [0.2, 0.0072], [0.85, 0.0052], [1, 0.0058]].map(([t, r]) => [t, r * s]), 10), bc);
    B('foreArm' + L, agLathe(raA, raB, [[0, 0.0075], [0.12, 0.0062], [0.6, 0.0068], [0.9, 0.0095], [1, 0.011]].map(([t, r]) => [t, r * s]), 10), bc);
    // wrist bones, palm bones and finger bones; fingers hang down, palm towards the body, thumb in front
    const hp = P['hand' + L].pos, wy = wr.y - 0.012 * s;
    for (let k = 0; k < 8; k++) B('hand' + L, agBlob(new V3(wr.x + inn * (k % 2 ? 0.002 : -0.003) * s, wy - (k < 4 ? 0 : 0.011 * s), wr.z - 0.016 * s + (k % 4) * 0.01 * s), [0.0055 * s, 0.0055 * s, 0.006 * s], null, 10, 8), bc);
    const fz = [0.017, 0.005, -0.007, -0.018], fl = [[0.066, 0.04, 0.025, 0.02], [0.064, 0.044, 0.028, 0.021], [0.06, 0.041, 0.026, 0.02], [0.054, 0.033, 0.02, 0.018]];
    fz.forEach((z0, f) => { let a = new V3(wr.x + inn * 0.001 * s, wy - 0.016 * s, wr.z + z0 * s * 0.8), dir = new V3(inn * 0.06, -1, z0 * 0.9).normalize(); fl[f].forEach((len, k) => { const b = a.clone().addScaledVector(dir, len * s); B('hand' + L, agLathe(a, b, [[0, 0.0048], [0.15, 0.0036], [0.85, 0.0033], [1, 0.0042]].map(([t, r]) => [t, r * s * (1 - k * 0.12)]), 8), bc); a = b; dir.applyAxisAngle(new V3(0, 0, 1), inn * -0.22).normalize(); }); });
    { let a = new V3(wr.x + inn * 0.004 * s, wy - 0.008 * s, wr.z + 0.024 * s), dir = new V3(inn * 0.35, -0.75, 0.55).normalize(); for (const [k, len] of [[0, 0.04], [1, 0.032], [2, 0.024]]) { const b = a.clone().addScaledVector(dir, len * s); B('hand' + L, agLathe(a, b, [[0, 0.0055], [0.2, 0.004], [0.85, 0.0038], [1, 0.0046]].map(([t, r]) => [t, r * s * (1 - k * 0.1)]), 8), bc); a = b; dir.lerp(new V3(inn * 0.4, -1, 0.15), 0.35).normalize(); } }
  }

  // ---------------- pelvis: the two flaring hip bones with their crest, the pubic arch round the holes, the sockets
  for (const sx of [1, -1]) {
    const L = sx > 0 ? 'L' : 'R', hip = J['hip' + L], wc = new V3(sx * pv[0] * 0.62, pp.y + 0.045 * s, -0.012 * s), bc = boneCol();
    { const g = agBlob(new V3(), [0.082 * s, 0.07 * s, 0.008 * s], v => { const k = (v.y + 1) / 2; v.z += 2.2 * v.x * v.x * (0.6 + 0.4 * k); v.x *= 0.45 + 0.55 * Math.sqrt(k); }, 26, 18); g.applyQuaternion(agQ(0.25, sx * 0.42, sx * -0.35)); g.translate(wc.x + sx * 0.012 * s, wc.y + 0.008 * s, wc.z - 0.008 * s); B('pelvis', g, bc); }
    const crest = []; for (let k = 0; k <= 10; k++) { const a = -0.35 + k / 10 * 2.2; crest.push(new V3(sx * (pv[0] * 0.25 + Math.sin(a) * 0.075 * s) + sx * 0.02 * s, pp.y + 0.1 * s + Math.cos(a * 0.9) * 0.012 * s - (k / 10) * 0.012 * s, -0.045 * s + Math.cos(a) * 0.05 * s)); } B('pelvis', agTube(crest, 0.0055 * s, 30, 7), bc);
    const sym = new V3(sx * 0.006 * s, hip.y - 0.025 * s, pv[2] * 0.62), isc = new V3(sx * 0.045 * s, hip.y - 0.07 * s, -0.025 * s);
    B('pelvis', agTube([hip.clone().add(new V3(-sx * 0.012 * s, 0.004 * s, 0.012 * s)), hip.clone().lerp(sym, 0.5).add(new V3(0, 0.008 * s, 0.01 * s)), sym], 0.0065 * s, 14, 7), bc);
    B('pelvis', agTube([sym, sym.clone().lerp(isc, 0.5).add(new V3(sx * 0.012 * s, -0.022 * s, 0)), isc, hip.clone().add(new V3(-sx * 0.006 * s, -0.024 * s, -0.016 * s))], t => (0.006 + 0.004 * Math.sin(t * Math.PI)) * s, 20, 7), bc);
    B('pelvis', agBlob(hip.clone().add(new V3(-sx * 0.01 * s, 0.002, 0)), [0.012 * s, 0.026 * s, 0.026 * s], v => { if (v.x * sx > 0) v.x *= 0.15; }), 'socket', 0.1);
  }
  B('pelvis', agBlob(new V3(0, J.hipL.y - 0.025 * s, pv[2] * 0.62), [0.008 * s, 0.018 * s, 0.006 * s]), 'cart', 0.04);

  // ---------------- legs: thigh bone with ball, neck and knobs, kneecap, shin bones, the 26 bones of the foot
  for (const sx of [1, -1]) {
    const L = sx > 0 ? 'L' : 'R', hip = J['hip' + L], kn = J['knee' + L], an = J['ankle' + L], bc = boneCol(), gt = hip.clone().add(new V3(sx * 0.042 * s, -0.022 * s, -0.004 * s));
    B('thigh' + L, agBlob(hip, [0.023 * s, 0.023 * s, 0.023 * s]), bc);
    B('thigh' + L, agLathe(hip, gt.clone().add(new V3(0, -0.01 * s, 0)), [[0, 0.016], [0.3, 0.012], [0.7, 0.013], [1, 0.016]].map(([t, r]) => [t, r * s]), 10), bc);
    B('thigh' + L, agBlob(gt.clone().add(new V3(sx * 0.004 * s, 0.008 * s, -0.004 * s)), [0.016 * s, 0.022 * s, 0.018 * s]), bc);
    const top = gt.clone().add(new V3(-sx * 0.006 * s, -0.012 * s, 0)), bot = kn.clone().add(new V3(0, 0.018 * s, -0.004 * s)), mid = top.clone().lerp(bot, 0.5).add(new V3(0, 0, 0.008 * s));
    B('thigh' + L, agTube([top, mid, bot], t => (0.0145 - 0.003 * Math.sin(t * Math.PI) + 0.006 * Math.max(0, t - 0.85) / 0.15) * s, 18, 12), bc);
    for (const k of [1, -1]) B('thigh' + L, agBlob(kn.clone().add(new V3(k * 0.018 * s, 0.008 * s, -0.008 * s)), [0.017 * s, 0.02 * s, 0.025 * s]), bc);
    B('shin' + L, agBlob(kn.clone().add(new V3(0, -0.002 * s, 0.042 * s)), [0.019 * s, 0.024 * s, 0.009 * s], v => { v.z *= 1 - 0.3 * Math.max(0, -v.z); }), bc); // kneecap
    B('shin' + L, agBlob(kn.clone().add(new V3(0, -0.018 * s, 0)), [0.034 * s, 0.012 * s, 0.028 * s]), bc);
    B('shin' + L, agLathe(kn.clone().add(new V3(0, -0.02 * s, 0.004 * s)), an.clone().add(new V3(-sx * 0.004 * s, 0.012 * s, 0.002 * s)), [[0, 0.024], [0.1, 0.014], [0.4, 0.0105], [0.85, 0.0105], [1, 0.016]].map(([t, r]) => [t, r * s]), 12), bc);
    B('shin' + L, agBlob(an.clone().add(new V3(-sx * 0.019 * s, 0.002 * s, 0.002 * s)), [0.007 * s, 0.012 * s, 0.009 * s]), bc);
    B('shin' + L, agLathe(kn.clone().add(new V3(sx * 0.027 * s, -0.035 * s, -0.012 * s)), an.clone().add(new V3(sx * 0.026 * s, 0.002 * s, -0.01 * s)), [[0, 0.007], [0.08, 0.0045], [0.9, 0.0042], [1, 0.0075]].map(([t, r]) => [t, r * s]), 8), bc);
    // foot: ankle bone, heel bone, midfoot, 5 long bones and the toes, curving down to the floor
    const fp = P['foot' + L].pos, gy = fp.y - 0.042 * s, med = -sx, fwd = fp.z + 0.11 * s;
    B('foot' + L, agBlob(an.clone().add(new V3(0, -0.022 * s, 0.006 * s)), [0.016 * s, 0.013 * s, 0.022 * s]), bc);
    B('foot' + L, agBlob(new V3(an.x, gy + 0.022 * s, an.z - 0.03 * s), [0.017 * s, 0.02 * s, 0.032 * s], v => { v.z -= 0.15 * v.y; }), bc);
    for (let k = 0; k < 5; k++) B('foot' + L, agBlob(new V3(an.x + med * (k - 2) * 0.008 * s, gy + 0.03 * s, an.z + 0.025 * s + (k % 2) * 0.008 * s), [0.008 * s, 0.009 * s, 0.01 * s], null, 10, 8), bc);
    for (let t = 0; t < 5; t++) {
      const x = an.x + med * (0.022 - t * 0.011) * s, a = new V3(x, gy + 0.03 * s, an.z + 0.04 * s), b = new V3(x + med * 0.004 * s * (2 - t), gy + 0.009 * s, fwd - 0.035 * s - t * 0.004 * s), big = t === 0;
      B('foot' + L, agLathe(a, b, [[0, 0.006], [0.2, 0.0045], [0.85, 0.0042], [1, 0.0058]].map(([u, r]) => [u, r * s * (big ? 1.35 : 1)]), 8), bc);
      let p0 = b; for (let k = 0; k < (big ? 2 : 3); k++) { const len = (big ? 0.022 : 0.014 - k * 0.003) * s, p1 = p0.clone().add(new V3(0, k === 0 ? -0.002 * s : -0.003 * s, len)); B('foot' + L, agLathe(p0, p1, [[0, 0.0042], [0.25, 0.0032], [0.8, 0.003], [1, 0.0036]].map(([u, r]) => [u, r * s * (big ? 1.4 : 1)]), 7), bc); p0 = p1; }
    }
  }

  // ---------------- skull: braincase, eye sockets, nose opening, cheekbones, upper jaw with teeth, lower jaw (closed: nothing inside is made)
  {
    const R = hs.r, sk = hc.clone().add(new V3(0, 0.006 * s, -0.008 * s)), dents = [[0.36, -0.08, 0.93, 0.42, 0.78], [-0.36, -0.08, 0.93, 0.42, 0.78], [0, -0.4, 0.95, 0.22, 0.65]];
    const g = agBlob(sk, [R * 0.8, R * 0.9, R * 0.98], v => {
      if (v.y < -0.25 && v.z > 0) { v.y = -0.25 + (v.y + 0.25) * 1.55; v.x *= 0.78 + 0.1 * v.z; v.z = v.z * 1.04; } if (v.z < -0.4) { v.z *= 1.07; v.y += 0.04; } if (v.y < -0.4 && v.z < 0.25) v.y = -0.4 + (v.y + 0.4) * 0.45; if (v.y > 0.2) v.x *= 1 - 0.06 * (v.y - 0.2);
      if (Math.abs(v.x) > 0.55 && v.y > -0.3 && v.y < 0.25 && v.z > -0.3 && v.z < 0.5) v.x *= 0.95; // temples
      for (const [x, y, z, r, d] of dents) { const dd = Math.hypot(v.x - x, v.y - y, v.z - z); if (dd < r) v.multiplyScalar(1 - d * (1 - dd / r) * (1 - dd / r)); }
      for (const x of [0.68, -0.68]) { const dd = Math.hypot(v.x - x, v.y + 0.34, v.z - 0.5); if (dd < 0.32) v.multiplyScalar(1 + 0.12 * (1 - dd / 0.32)); } const br = Math.hypot(v.y + 0.0, v.z - 0.9); if (v.y > -0.05 && v.y < 0.12 && v.z > 0.7) v.z += 0.04 * (1 - Math.abs(v.y - 0.03) / 0.1); // brow ridge
    }, 40, 30);
    B('head', g, (v, c) => { const u = v.clone().sub(sk); u.x /= R * 0.8; u.y /= R * 0.9; u.z /= R * 0.98; const un = u.clone().normalize(); let dark = 0; for (const [x, y, z, r] of dents) { const dn = new V3(x, y, z).normalize(), ang = Math.acos(clamp(un.dot(dn), -1, 1)); if (ang < r) dark = Math.max(dark, 1 - smoothstep(r * 0.62, r * 0.9, ang)); } c.copy(agCol('bone')).lerp(agCol('boneEnd'), agNoise(v, 300) * 0.4).lerp(agCol('socket'), dark); }, 0.06);
    // teeth along the upper jaw
    const ty = sk.y - R * 0.64, tz = sk.z + R * 0.9, ar = R * 0.31;
    for (const sx of [1, -1]) B('head', agTube([sk.clone().add(new V3(sx * R * 0.55, -R * 0.36, R * 0.72)), sk.clone().add(new V3(sx * R * 0.78, -R * 0.38, R * 0.3)), sk.clone().add(new V3(sx * R * 0.76, -R * 0.42, -R * 0.08))], 0.0045 * s, 10, 6), boneCol()); // cheekbone arches
    for (let k = 0; k < 14; k++) { const a = -1.25 + k / 13 * 2.5, w = Math.abs(a) < 0.35 ? 0.0055 : Math.abs(a) < 0.8 ? 0.005 : 0.0075; B('head', agBox(new V3(Math.sin(a) * ar, ty, tz - (1 - Math.cos(a)) * ar * 1.25), [w * s * 0.95, 0.012 * s, 0.0065 * s], agQ(0, a, 0)), 'tooth', 0.05); }
    // lower jaw: a U from hinge to hinge with the chin in front, and its teeth
    const jy = sk.y - R * 0.78, pts = []; for (let k = 0; k <= 16; k++) { const a = -1.5 + k / 16 * 3.0; pts.push(new V3(Math.sin(a) * R * 0.5, jy - Math.cos(a) * 0.012 * s + (Math.abs(a) > 1.1 ? (Math.abs(a) - 1.1) * 0.06 * s : 0), tz - 0.006 * s - (1 - Math.cos(a)) * R * 0.6)); }
    B('head', agTube(pts, t => (0.006 + 0.004 * Math.abs(t - 0.5) * 2) * s, 40, 8), boneCol());
    for (const sx of [1, -1]) B('head', agTube([pts[sx > 0 ? 16 : 0], pts[sx > 0 ? 16 : 0].clone().add(new V3(0, R * 0.35, -0.004 * s))], 0.007 * s, 4, 7), boneCol());
    B('head', agBlob(new V3(0, jy - 0.008 * s, tz - 0.002 * s), [0.011 * s, 0.0075 * s, 0.005 * s], v => { v.z *= 1 - 0.4 * Math.max(0, -v.z); }), boneCol()); // chin
    for (let k = 0; k < 14; k++) { const a = -1.2 + k / 13 * 2.4; B('head', agBox(new V3(Math.sin(a) * ar * 0.93, ty - 0.0105 * s, tz - 0.004 * s - (1 - Math.cos(a)) * ar * 1.2), [0.0045 * s, 0.0105 * s, 0.006 * s], agQ(0, a, 0)), 'tooth', 0.05); }
  }

  // ---------------- organs of the chest: lungs with lobes, heart with its great vessels, windpipe, gullet
  const lungC = sx => new V3(sx * ch[0] * 0.47, cp.y + 0.018 * s, -0.012 * s);
  for (const sx of [1, -1]) {
    const c = lungC(sx), r = [ch[0] * 0.31, ch[1] * 0.64, ch[2] * 0.54];
    const g = agBlob(c, r, v => {
      const k = (v.y + 1) / 2, top = Math.max(0, k - 0.62) / 0.38; v.x *= (0.55 + 0.45 * Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5 + 0.35)) * (1 - 0.45 * top * top); v.z *= (0.6 + 0.4 * Math.sin(Math.min(1, k * 1.2) * Math.PI * 0.5 + 0.4)) * (1 - 0.4 * top * top);
      if (v.y < -0.55) v.y = -0.55 - (v.y + 0.55) * 0.35 * (1 - 0.6 * (1 - Math.abs(v.x))); // the base sits on the dome of the diaphragm
      if (v.x * sx < 0) v.x *= 0.45; // flat against the middle
      if (sx > 0 && v.x < 0.1 && v.z > 0 && v.y < 0.1) v.x += 0.25 * (1 - Math.min(1, Math.hypot(v.y + 0.3, v.z - 0.4) / 0.6)); // the notch for the heart, left lung
    }, 30, 22);
    O('chest', g, (v, col) => { const u = (v.y - c.y) / r[1], fiss = Math.abs(u + (v.z - c.z) / r[2] * 0.8 - 0.1); col.copy(agCol('lung')).lerp(agCol('lungDark'), agNoise(v, 420) * 0.55 * agNoise(v, 90)).multiplyScalar(fiss < 0.04 ? 0.55 : 1); }, 0.08);
  }
  // heart: a blunt cone pointing down, left and forward, with atria, ventricles, fat and coronary vessels
  const hcen = new V3(ch[0] * 0.1, cp.y - ch[1] * 0.3, ch[2] * 0.3), apex = new V3(0.55, -0.62, 0.55).normalize();
  O('chest', agBlob(hcen, [0.042 * s, 0.052 * s, 0.039 * s], v => { const d = v.dot(apex); v.multiplyScalar(1 - 0.42 * Math.max(0, d) * Math.max(0, d)); v.addScaledVector(apex, 0.22 * Math.max(0, d)); if (v.y > 0.55) v.y = 0.55 + (v.y - 0.55) * 0.6; }, 30, 22),
    (v, col) => { const u = v.clone().sub(hcen).normalize(); col.copy(agCol('heart')).lerp(agCol('heartFat'), Math.max(0, agNoise(v, 160) - 0.55) * 2.2 * Math.max(0, u.y + 0.2)); }, 0.1);
  for (const sx of [1, -1]) O('chest', agBlob(hcen.clone().add(new V3(sx * 0.03 * s, 0.035 * s, -0.012 * s)), [0.024 * s, 0.02 * s, 0.022 * s]), sx > 0 ? '#6d1a1c' : '#5c2442', 0.1);
  for (const k of [0, 1]) { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10, a = t * 2.2; pts.push(hcen.clone().add(new V3((k ? 0.03 : -0.01) * s + Math.sin(a) * 0.02 * s, 0.03 * s - t * 0.07 * s, 0.038 * s - (1 - Math.cos(a)) * 0.012 * s))); } O('chest', agTube(pts, 0.0022 * s, 16, 5), 'coronary', 0.05); }
  // the aorta: up out of the heart, arching back and left, then down along the spine to where it splits into the legs
  const aorta = [hcen.clone().add(new V3(-0.005 * s, 0.045 * s, -0.004 * s)), hcen.clone().add(new V3(-0.008 * s, 0.085 * s, -0.012 * s)), new V3(0.012 * s, J.neck.y - 0.055 * s, -0.02 * s), new V3(0.018 * s, J.neck.y - 0.075 * s, sp.getPointAt(0.78).z + 0.03 * s)];
  for (let k = 0; k <= 8; k++) { const t = 0.72 - k / 8 * 0.66, q = sp.getPointAt(t); aorta.push(new V3(0.016 * s, q.y, q.z + 0.026 * s)); }
  split(aorta, t => (0.013 - 0.004 * t) * s, 'aorta', O, 10);
  for (const sx of [1, -1]) split([aorta[aorta.length - 1], new V3(sx * 0.04 * s, pp.y - 0.02 * s, 0.0), J['hip' + (sx > 0 ? 'L' : 'R')].clone().add(new V3(-sx * 0.012 * s, -0.035 * s, 0.022 * s))], 0.0045 * s, 'aorta', O, 8);
  for (const k of [-1, 0, 1]) O('chest', agTube([aorta[2], aorta[2].clone().add(new V3(k * 0.018 * s, 0.045 * s, 0.004 * s))], 0.004 * s, 4, 6), 'aorta', 0.05);
  // the big veins: from the head down into the heart, and from the legs up behind the liver
  split([new V3(-0.025 * s, J.neck.y + 0.01 * s, 0.006 * s), new V3(-0.028 * s, cp.y + 0.02 * s, 0.01 * s), hcen.clone().add(new V3(-0.035 * s, 0.025 * s, -0.01 * s))], 0.009 * s, 'vein', O, 8);
  const ivc = [hcen.clone().add(new V3(-0.03 * s, -0.03 * s, -0.02 * s))]; for (let k = 0; k <= 6; k++) { const q = sp.getPointAt(0.62 - k / 6 * 0.56); ivc.push(new V3(-0.018 * s, q.y, q.z + 0.03 * s)); } split(ivc, 0.0105 * s, 'vein', O, 8);
  // pulmonary trunk, to both lungs
  const pt = hcen.clone().add(new V3(0.012 * s, 0.05 * s, 0.018 * s)); O('chest', agTube([hcen.clone().add(new V3(0.008 * s, 0.02 * s, 0.03 * s)), pt], 0.011 * s, 6, 8), '#7a3a5a', 0.05);
  for (const sx of [1, -1]) O('chest', agTube([pt, pt.clone().add(new V3(sx * 0.025 * s, 0.006 * s, -0.012 * s)), lungC(sx).add(new V3(-sx * ch[0] * 0.2, 0.01 * s, 0))], 0.0065 * s, 10, 6), '#7a3a5a', 0.05);
  // windpipe with its rings, splitting into the two bronchi; the gullet behind it, down to the stomach
  const car = new V3(0, cp.y + 0.03 * s, -0.004 * s), trTop = new V3(0, J.neck.y + 0.05 * s, 0.012 * s);
  split([trTop, trTop.clone().lerp(car, 0.5).add(new V3(0, 0, 0.004 * s)), car], 0.0095 * s, (v, c) => c.copy(agCol('trachea')).multiplyScalar(Math.sin(v.y * 1300) > 0.2 ? 1 : 0.8), O, 10);
  for (const sx of [1, -1]) O('chest', agTube([car, car.clone().add(new V3(sx * 0.02 * s, -0.012 * s, -0.002 * s)), lungC(sx).add(new V3(-sx * ch[0] * 0.12, 0.0, -0.004 * s))], t => (0.0072 - 0.003 * t) * s, 10, 7), (v, c) => c.copy(agCol('trachea')).multiplyScalar(Math.sin((v.x + v.y) * 1300) > 0.2 ? 1 : 0.8), 0.04);
  const stoTop = new V3(ab[0] * 0.3, ap.y + ab[1] * 1.0, ab[2] * 0.05);
  split([trTop.clone().add(new V3(0, -0.01 * s, -0.016 * s)), new V3(0.004 * s, cp.y, -0.022 * s), new V3(0.01 * s, J.spine2.y + 0.02 * s, -0.01 * s), stoTop], 0.0065 * s, 'esoph', O, 8);

  // ---------------- organs of the belly: liver and gallbladder, stomach and the duodenum, spleen, pancreas, kidneys, guts, bladder
  const lc = new V3(-ab[0] * 0.4, ap.y + ab[1] * 0.95, ab[2] * 0.12);
  O('abdomen', agBlob(lc, [ab[0] * 0.58, ab[1] * 0.48, ab[2] * 0.6], v => { const t = (v.x + 1) / 2; v.y *= 1.15 - 0.85 * t; v.z *= 1.05 - 0.55 * t; if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.4; v.y += 0.15 * v.x; }, 30, 20), (v, c) => c.copy(agCol('liver')).multiplyScalar(0.85 + 0.3 * agNoise(v, 200)), 0.08);
  O('abdomen', agBlob(lc.clone().add(new V3(ab[0] * 0.05, -ab[1] * 0.45, ab[2] * 0.45)), [0.011 * s, 0.022 * s, 0.011 * s], v => { v.y *= 1 - 0.3 * Math.max(0, v.y); }), 'gall', 0.08);
  // stomach: a J from the gullet, swelling left and down, narrowing to the exit, then the C of the duodenum
  const stom = [stoTop, stoTop.clone().add(new V3(ab[0] * 0.32, -ab[1] * 0.15, 0.012 * s)), stoTop.clone().add(new V3(ab[0] * 0.42, -ab[1] * 0.7, 0.03 * s)), stoTop.clone().add(new V3(ab[0] * 0.15, -ab[1] * 1.15, 0.045 * s)), stoTop.clone().add(new V3(-ab[0] * 0.15, -ab[1] * 1.0, 0.035 * s)), stoTop.clone().add(new V3(-ab[0] * 0.28, -ab[1] * 0.8, 0.02 * s))];
  O('abdomen', agTube(stom, t => (t < 0.15 ? 0.011 + t / 0.15 * 0.02 : 0.031 - 0.021 * Math.pow((t - 0.15) / 0.85, 1.3)) * s, 40, 14), (v, c) => c.copy(agCol('stomach')).multiplyScalar(0.88 + 0.22 * agNoise(v, 500)), 0.06);
  const duo = stom[stom.length - 1], duoPts = [duo, duo.clone().add(new V3(-0.018 * s, -0.012 * s, -0.012 * s)), duo.clone().add(new V3(-0.022 * s, -0.05 * s, -0.018 * s)), duo.clone().add(new V3(0.005 * s, -0.065 * s, -0.016 * s)), duo.clone().add(new V3(0.03 * s, -0.055 * s, -0.012 * s))];
  O('abdomen', agTube(duoPts, 0.0105 * s, 20, 8), 'gut', 0.06);
  O('abdomen', agTube([duoPts[2].clone().add(new V3(0.008 * s, 0.006 * s, -0.01 * s)), new V3(ab[0] * 0.1, ap.y + ab[1] * 0.25, -ab[2] * 0.2), new V3(ab[0] * 0.55, ap.y + ab[1] * 0.5, -ab[2] * 0.35)], t => (0.011 - 0.005 * t + 0.002 * Math.sin(t * 40)) * s, 24, 8), 'pancreas', 0.12);
  O('abdomen', agBlob(new V3(ab[0] * 0.72, ap.y + ab[1] * 0.75, -ab[2] * 0.45), [0.022 * s, 0.045 * s, 0.03 * s], v => { if (v.x < 0) v.x *= 0.5; }), 'spleen', 0.08);
  for (const sx of [1, -1]) {
    const kc = new V3(sx * ab[0] * 0.48, ap.y + ab[1] * (sx > 0 ? 0.3 : 0.15), -ab[2] * 0.58);
    O('abdomen', agBlob(kc, [0.025 * s, 0.045 * s, 0.018 * s], v => { if (v.x * sx < 0 && Math.abs(v.y) < 0.4) v.x *= 0.4 + Math.abs(v.y); }), (v, c) => c.copy(agCol('kidney')).multiplyScalar(0.9 + 0.2 * agNoise(v, 300)), 0.06);
    O('abdomen', agBlob(kc.clone().add(new V3(-sx * 0.004 * s, 0.048 * s, 0.002 * s)), [0.015 * s, 0.009 * s, 0.009 * s]), 'adrenal', 0.1);
    split([kc.clone().add(new V3(-sx * 0.018 * s, -0.006 * s, 0.006 * s)), new V3(sx * 0.03 * s, J.spine1.y - 0.02 * s, -0.01 * s), new V3(sx * 0.035 * s, pp.y - 0.02 * s, 0.01 * s), new V3(sx * 0.012 * s, pp.y - 0.04 * s, pv[2] * 0.38)], 0.0022 * s, 'ureter', O, 5);
  }
  O('pelvis', agBlob(new V3(0, pp.y - 0.035 * s, pv[2] * 0.42), [0.034 * s, 0.03 * s, 0.03 * s], v => { if (v.y < 0) v.y *= 0.7; }), 'bladder', 0.08);
  // large bowel: up the right side, across under the liver, down the left, then the S into the rectum; with its pouches
  const bY0 = pp.y + 0.03 * s, bY1 = ap.y + ab[1] * 0.4, colon = [new V3(-ab[0] * 0.62, bY0, 0.025 * s), new V3(-ab[0] * 0.7, (bY0 + bY1) / 2, 0.025 * s), new V3(-ab[0] * 0.65, bY1, 0.035 * s), new V3(-ab[0] * 0.2, bY1 - 0.015 * s, ab[2] * 0.7), new V3(ab[0] * 0.3, bY1 - 0.01 * s, ab[2] * 0.65), new V3(ab[0] * 0.7, bY1 + 0.01 * s, 0.02 * s), new V3(ab[0] * 0.72, (bY0 + bY1) / 2, 0.0), new V3(ab[0] * 0.6, bY0 - 0.005 * s, 0.01 * s), new V3(ab[0] * 0.2, bY0 - 0.02 * s, 0.035 * s), new V3(-0.01 * s, pp.y - 0.02 * s, -0.01 * s), new V3(0, pp.y - 0.06 * s, -0.035 * s)];
  split(colon, t => (0.017 * (t > 0.85 ? 0.75 : 1) * (1 + 0.16 * Math.sin(t * 160))) * s, (v, c) => c.copy(agCol('colon')).multiplyScalar(0.88 + 0.2 * agNoise(v, 400)), O, 12);
  O('pelvis', agTube([colon[0], colon[0].clone().add(new V3(0.008 * s, -0.01 * s, 0.006 * s)), colon[0].clone().add(new V3(0.004 * s, -0.022 * s, 0.01 * s))], 0.004 * s, 6, 6), 'colon', 0.05); // appendix
  // small bowel: a long coil filling the middle, inside the frame of the large bowel
  { let seed = (h.seed || 7) % 9973; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const pts = [], c0 = new V3(0, (bY0 + bY1) / 2 - 0.012 * s, ab[2] * 0.32), ext = new V3(ab[0] * 0.32, (bY1 - bY0) * 0.28, ab[2] * 0.3); let p = c0.clone().add(new V3(ext.x * 0.6, ext.y * 0.8, 0)), d = new V3(-1, 0, 0);
    for (let i = 0; i < 230; i++) { pts.push(p.clone()); d.add(new V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.1)); const off = p.clone().sub(c0); for (const ax of ['x', 'y', 'z']) if (Math.abs(off[ax]) > ext[ax]) d[ax] -= Math.sign(off[ax]) * 0.9; d.normalize(); p.addScaledVector(d, 0.014 * s); }
    split(pts, 0.0092 * s, (v, c) => c.copy(agCol('gut')).multiplyScalar(0.85 + 0.25 * agNoise(v, 350)), O, 9); }

  // ---------------- flesh: what fills the body round the organs (shown when the body is cut open, not in X-ray)
  const musc = (v, c) => c.copy(agCol('#7d1a13')).multiplyScalar(0.8 + 0.35 * Math.abs(Math.sin((v.x * 3 + v.y * 9 + v.z * 2) * 180)) * 0.6 + 0.12 * agNoise(v, 300));
  // muscle between the ribs: a sheet from each rib to the next, so the chest wall is solid
  const sheet = (a, b, part, col, n) => { const ca = new THREE.CatmullRomCurve3(a), cb = new THREE.CatmullRomCurve3(b), pos = [], idx = []; n = n || 14; for (let k = 0; k <= n; k++) { const t = k / n, p = ca.getPointAt(t), q = cb.getPointAt(t); pos.push(p.x, p.y, p.z, q.x, q.y, q.z); } for (let k = 0; k < n; k++) { const o = k * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); F(part, g, col); };
  for (const L of ['L', 'R']) for (let i = 0; i < 11; i++) { const a = ribPath[i + L], b = ribPath[i + 1 + L]; if (!a || !b) continue; const m = Math.min(a.length, b.length); sheet(a.slice(1, i < 9 ? m : Math.max(4, m - 4)), b.slice(1, i < 9 ? m : Math.max(4, m - 4)), 'chest', musc); }
  // diaphragm: the muscle dome between chest and belly
  { const dy = J.spine2.y + 0.012 * s, g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.42); g.scale(ch[0] * 0.86, 0.065 * s, ch[2] * 0.86); g.translate(0, dy - 0.025 * s, 0.004 * s); F('chest', g, (v, c) => c.copy(agCol('#8a2219')).lerp(agCol('#c9b8a0'), Math.max(0, 1 - Math.hypot(v.x, v.z - 0.01) / (0.03 * s)) * 0.6)); }
  // the long back muscles beside the spine, the hip muscles to the thighs, the straight belly muscles in front
  for (const sx of [1, -1]) {
    const L = sx > 0 ? 'L' : 'R', back = []; for (let k = 0; k <= 10; k++) { const q = sp.getPointAt(0.04 + k / 10 * 0.62); back.push(new V3(sx * 0.03 * s, q.y, q.z - 0.026 * s)); }
    split(back, t => (0.024 - 0.008 * t) * s, musc, F, 9);
    split([new V3(sx * 0.022 * s, J.spine1.y + 0.01 * s, sp.getPointAt(0.2).z + 0.02 * s), new V3(sx * 0.045 * s, pp.y, 0.0), J['hip' + L].clone().add(new V3(-sx * 0.02 * s, -0.04 * s, 0.025 * s))], t => (0.02 - 0.006 * t) * s, musc, F, 8);
    const front = [stBot.clone().add(new V3(sx * 0.035 * s, 0.02 * s, -0.008 * s)), new V3(sx * 0.04 * s, ap.y, ab[2] * 0.9), new V3(sx * 0.035 * s, pp.y + 0.02 * s, pv[2] * 0.82), new V3(sx * 0.012 * s, J.hipL.y - 0.02 * s, pv[2] * 0.6)];
    split(front, 0.012 * s, musc, F, 8);
  }
  // fat: the apron hanging in front of the bowel, and fat round the kidneys
  for (let k = 0; k < 9; k++) { const x = (k % 3 - 1) * ab[0] * 0.38, y = ap.y - ab[1] * (0.1 + Math.floor(k / 3) * 0.55), g = agBlob(new V3(x, y, ab[2] * 0.62), [ab[0] * 0.24, ab[1] * 0.34, 0.012 * s], v => { v.z += 0.3 * Math.sin(v.x * 5 + k); }, 12, 10); F(partAtY(y), g, (v, c) => { c.copy(agCol('#d8c08c')).lerp(agCol('#b98f5c'), agNoise(v, 200) * 0.6).lerp(agCol('#c98a78'), 0.25); if (agNoise(v, 70) > 0.68) c.lerp(agCol('#8e2620'), 0.55); }); }
  // ---------------- one mesh of bones, one of organs and one of flesh per body part
  const out = {}; let hull = null; try { hull = anSkinHull(h); } catch (e) { console.warn('skin hull', e); }
  for (const part of new Set([...Object.keys(bones), ...Object.keys(organs), ...Object.keys(flesh)])) {
    const pos = P[part].pos, gb = bones[part] && agMerge(bones[part]), go = organs[part] && agMerge(organs[part]), gf = flesh[part] && agMerge(flesh[part]);
    if (hull && (part === 'chest' || part === 'abdomen' || part === 'pelvis')) { if (gb) anFitInside(gb, hull, 0.011 * s); if (go) anFitInside(go, hull, 0.016 * s); if (gf) anFitInside(gf, hull, 0.008 * s); }
    for (const g of [gb, go, gf]) if (g) g.translate(-pos.x, -pos.y, -pos.z); out[part] = { bone: gb, organ: go, flesh: gf };
  }
  return out;
}

// ---------------------------------------------------------------- the person's own skin, as a radius around the spine per height and angle
// (the anatomy is built from the physics sizes; this keeps every rib, organ and muscle inside the real body and its clothes)
function anSkinHull(h) {
  const m = h.vis && h.vis.mesh; if (!m || typeof BI === 'undefined') return null;
  const g = (h.cutS && h.cutS.geo0) || m.geometry, p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!p || !si || !sw) return null;
  const mp = (g.morphAttributes && g.morphAttributes.position) || [], inf = m.morphTargetInfluences || [], rel = g.morphTargetsRelative !== false;
  const trunk = new Set(['chest', 'abdomen', 'pelvis'].map(n => BI[n])), n = p.count, X = new Float32Array(n * 3), dom = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      const b = p.getComponent(i, c); let v = b;
      for (let k = 0; k < mp.length; k++) { const w = inf[k] || 0; if (w) v += w * (rel ? mp[k].getComponent(i, c) : mp[k].getComponent(i, c) - b); }
      X[i * 3 + c] = v;
    }
    let bi = -1, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } } dom[i] = trunk.has(bi) ? 1 : 0;
  }
  const jt = {}; h.def.joints.forEach(j => jt[j.name] = j.pos); const y0 = jt.hipL.y + 0.02, y1 = jt.neck.y + 0.05, DY = 0.012, NY = Math.ceil((y1 - y0) / DY) + 1, NA = 40;
  const row = y => Math.round((y - y0) / DY), zl = new Float32Array(NY).fill(9), zh = new Float32Array(NY).fill(-9);
  for (let i = 0; i < n; i++) { if (!dom[i]) continue; const r = row(X[i * 3 + 1]); if (r < 0 || r >= NY) continue; zl[r] = Math.min(zl[r], X[i * 3 + 2]); zh[r] = Math.max(zh[r], X[i * 3 + 2]); }
  const zc = new Float32Array(NY); let last = -1;
  for (let r = 0; r < NY; r++) { if (zh[r] > zl[r]) { zc[r] = (zl[r] + zh[r]) / 2; if (last < 0) for (let q = 0; q < r; q++) zc[q] = zc[r]; else for (let q = last + 1; q < r; q++) zc[q] = zc[last] + (zc[r] - zc[last]) * (q - last) / (r - last); last = r; } }
  if (last < 0) return null; for (let q = last + 1; q < NY; q++) zc[q] = zc[last];
  const R = new Float32Array(NY * NA), put = (x, y, z) => { const r = row(y); if (r < 0 || r >= NY) return; const dz = z - zc[r], a = Math.round((Math.atan2(dz, x) / (Math.PI * 2) + 1) * NA) % NA, d = Math.hypot(x, dz); if (d > R[r * NA + a]) R[r * NA + a] = d; };
  const ix = g.index, nt = ix ? ix.count / 3 : n / 3;
  for (let t = 0; t < nt; t++) {
    const A = ix ? ix.getX(t * 3) : t * 3, B = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, C = ix ? ix.getX(t * 3 + 2) : t * 3 + 2; if (!dom[A] || !dom[B] || !dom[C]) continue;
    const ax = X[A * 3], ay = X[A * 3 + 1], az = X[A * 3 + 2], bx = X[B * 3], by = X[B * 3 + 1], bz = X[B * 3 + 2], cx = X[C * 3], cy = X[C * 3 + 1], cz = X[C * 3 + 2];
    const L = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz)), k = Math.min(16, Math.max(1, Math.ceil(L / 0.006)));
    for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) { const wb = u / k, wc = v / k, wa = 1 - wb - wc; put(ax * wa + bx * wb + cx * wc, ay * wa + by * wb + cy * wc, az * wa + bz * wb + cz * wc); }
  }
  for (let r = 0; r < NY; r++) {
    const o = r * NA, have = []; for (let a = 0; a < NA; a++) if (R[o + a] > 0) have.push(a); if (!have.length) continue;
    for (let a = 0; a < NA; a++) { if (R[o + a] > 0) continue; let lo = -1, hi = -1; for (let s = 1; s < NA && (lo < 0 || hi < 0); s++) { if (lo < 0 && R[o + (a - s + NA) % NA] > 0) lo = s; if (hi < 0 && R[o + (a + s) % NA] > 0) hi = s; } R[o + a] = (R[o + (a - lo + NA) % NA] * hi + R[o + (a + hi) % NA] * lo) / (lo + hi); }
  }
  for (let r = 0; r < NY; r++) { if (R[r * NA] > 0) continue; let s = 1; while (s < NY && !((r - s >= 0 && R[(r - s) * NA] > 0) || (r + s < NY && R[(r + s) * NA] > 0))) s++; const q = r - s >= 0 && R[(r - s) * NA] > 0 ? r - s : r + s; if (q >= 0 && q < NY) for (let a = 0; a < NA; a++) R[r * NA + a] = R[q * NA + a]; }
  return { y0, DY, NY, NA, zc, R, top: jt.neck.y };
}
// pull any point that sticks out of the skin back in, to just under it
function anFitInside(g, H, margin) {
  const p = g.attributes.position, { y0, DY, NY, NA, zc, R } = H;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), fr = (y - y0) / DY; if (fr < 0 || fr > NY - 1) continue;
    const r0 = Math.min(NY - 2, Math.floor(fr)), ty = fr - r0, zcy = zc[r0] * (1 - ty) + zc[r0 + 1] * ty, dz = z - zcy, d = Math.hypot(x, dz); if (d < 1e-5) continue;
    const fa = (Math.atan2(dz, x) / (Math.PI * 2) + 1) * NA, a0 = Math.floor(fa) % NA, a1 = (a0 + 1) % NA, ta = fa - Math.floor(fa);
    const lim = (R[r0 * NA + a0] * (1 - ta) + R[r0 * NA + a1] * ta) * (1 - ty) + (R[(r0 + 1) * NA + a0] * (1 - ta) + R[(r0 + 1) * NA + a1] * ta) * ty - margin - 0.016 * smoothstep(H.top - 0.12, H.top - 0.03, y);
    if (lim > 0.02 && d > lim) { const k = lim / d; p.setX(i, x * k); p.setZ(i, zcy + dz * k); }
  }
  p.needsUpdate = true; g.computeBoundingSphere();
}
// ---------------------------------------------------------------- loose organs (fell out of a body): the same shapes, on their own
function anOrganMesh(kind) {
  const s = 1, O = [], put = (g, c, j) => O.push({ g, c, j, bl: 1 }), z = new V3();
  if (kind === 'lung') put(agBlob(z, [0.055, 0.1, 0.06], v => { const k = (v.y + 1) / 2, top = Math.max(0, k - 0.62) / 0.38; v.x *= 0.8 * (1 - 0.45 * top * top); v.z *= 1 - 0.4 * top * top; if (v.y < -0.55) v.y = -0.55 - (v.y + 0.55) * 0.35; if (v.x < 0) v.x *= 0.45; }, 28, 20), (v, col) => col.copy(agCol('lung')).lerp(agCol('lungDark'), agNoise(v, 420) * 0.55 * agNoise(v, 90)), 0.08);
  else if (kind === 'heart') { const apex = new V3(0.55, -0.62, 0.55).normalize(); put(agBlob(z, [0.048, 0.058, 0.044], v => { const d = v.dot(apex); v.multiplyScalar(1 - 0.42 * Math.max(0, d) * Math.max(0, d)); v.addScaledVector(apex, 0.22 * Math.max(0, d)); }, 28, 20), (v, col) => col.copy(agCol('heart')).lerp(agCol('heartFat'), Math.max(0, agNoise(v, 160) - 0.55) * 2.2), 0.1); put(agTube([new V3(-0.005, 0.04, 0), new V3(-0.008, 0.075, -0.01), new V3(0.015, 0.085, -0.03), new V3(0.02, 0.06, -0.045)], 0.012, 16, 10), 'aorta', 0.05); put(agTube([new V3(0.01, 0.03, 0.025), new V3(0.015, 0.065, 0.02)], 0.01, 6, 8), '#7a3a5a', 0.05); }
  else if (kind === 'liver') put(agBlob(z, [0.1, 0.05, 0.075], v => { const t = (v.x + 1) / 2; v.y *= 1.15 - 0.85 * t; v.z *= 1.05 - 0.55 * t; if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.4; }, 28, 18), (v, c) => c.copy(agCol('liver')).multiplyScalar(0.85 + 0.3 * agNoise(v, 200)), 0.08);
  else if (kind === 'stomach') put(agTube([new V3(-0.02, 0.05, 0), new V3(0.03, 0.04, 0.01), new V3(0.045, -0.01, 0.02), new V3(0.015, -0.045, 0.03), new V3(-0.03, -0.035, 0.02), new V3(-0.05, -0.015, 0.01)], t => t < 0.15 ? 0.012 + t / 0.15 * 0.025 : 0.037 - 0.026 * Math.pow((t - 0.15) / 0.85, 1.3), 36, 12), (v, c) => c.copy(agCol('stomach')).multiplyScalar(0.88 + 0.22 * agNoise(v, 500)), 0.06);
  else { let seed = 77; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const pts = []; let p = new V3(), d = new V3(1, 0, 0); for (let i = 0; i < 70; i++) { pts.push(p.clone()); d.add(new V3(rnd() - 0.5, (rnd() - 0.5) * 0.4, rnd() - 0.5).multiplyScalar(1.2)); if (p.length() > 0.06) d.sub(p.clone().normalize().multiplyScalar(0.8)); d.normalize(); p.addScaledVector(d, 0.013); } put(agTube(pts, 0.011, 160, 8), (v, c) => c.copy(agCol('gut')).multiplyScalar(0.85 + 0.25 * agNoise(v, 350)), 0.08); }
  const m = new THREE.Mesh(agMerge(O), anMats().organV); m.castShadow = true; return m;
}