'use strict';
// ---------------------------------------------------------------------------
// Human body definition (anatomical proportions) and procedural skinned mesh
// ---------------------------------------------------------------------------
const PART_NAMES = ['pelvis', 'abdomen', 'chest', 'head', 'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const PART_LABEL = {
  pelvis: 'Pelvis', abdomen: 'Abdomen', chest: 'Chest', head: 'Head',
  upperArmL: 'L. Upper arm', foreArmL: 'L. Forearm', handL: 'L. Hand', upperArmR: 'R. Upper arm', foreArmR: 'R. Forearm', handR: 'R. Hand',
  thighL: 'L. Thigh', shinL: 'L. Shin', footL: 'L. Foot', thighR: 'R. Thigh', shinR: 'R. Shin', footR: 'R. Foot',
};
const JOINT_NAMES = ['spine1', 'spine2', 'neck', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'];
const PI = Math.PI;
const BI = {}; PART_NAMES.forEach((n, i) => BI[n] = i);

function humanParams(variant) {
  if (variant === 'female') return { s: rand(0.93, 0.98), sw: 0.9, hw: 1.06, female: true };
  if (variant === 'dummy') return { s: 1.0, sw: 1.0, hw: 1.0, dummy: true };
  return { s: rand(0.97, 1.05), sw: rand(0.98, 1.04), hw: 1.0 };
}

function humanLook(variant) {
  const skin = pick(['#efd3c1', '#e4c0a7', '#d6aa8c', '#c2916f', '#9d6d50', '#78513c', '#56392b']);
  if (variant === 'dummy') return { dummy: true, skin: '#e8c21a', shirt: '#e8c21a', pants: '#2c2f33', belt: '#111111', shoe: '#1b1b1b', sole: '#111111', hair: null, hairStyle: 'none', iris: '#000' };
  const female = variant === 'female';
  return {
    skin,
    shirt: pick(['#2e4057', '#b83227', '#d9d9d9', '#3d7a5a', '#e2a33b', '#4a4a52', '#2d6aa3', '#6d3c8a', '#f2f2f2', '#c25b2a', '#1f6f73']),
    pants: pick(['#1f2a3a', '#33435e', '#2b2b2b', '#6b5b45', '#4a5240', '#3e3e44']),
    belt: pick(['#2a1c12', '#111111', '#3b2a1e']),
    shoe: pick(['#1b1b1b', '#e8e8e8', '#5a3e2b', '#2c3e50', '#8a2a2a']),
    sole: pick(['#f0f0f0', '#202020', '#d8d0c0']),
    hair: pick(['#1a1410', '#2b1d14', '#3b2a1e', '#6b4a2e', '#a8824e', '#d8c08a', '#7a7a7a']),
    hairStyle: female ? pick(['bob', 'ponytail', 'bun', 'bob']) : pick(['short', 'short', 'crop', 'buzz', 'none', 'short', 'crop']),
    facial: female ? 'none' : pick(['none', 'none', 'stubble', 'stubble', 'beard']),
    seed: randInt(1, 900),
    longSleeves: Math.random() < 0.3,
    iris: pick(['#3b2414', '#4a3020', '#2f5a7a', '#4d6b3a', '#5a4632']),
    female,
  };
}

// Returns parts (bind positions, shapes, masses) and joints, scaled by params
function buildHumanDef(P) {
  const s = P.s, sw = P.sw, hw = P.hw;
  const K = {};
  K.shoulderX = 0.19 * sw; K.pelvisHX = 0.15 * hw; K.hipX = 0.095 * hw;
  K.elbowX = Math.max(K.shoulderX + 0.01, K.pelvisHX + 0.062);
  K.wristX = Math.max(K.shoulderX + 0.02, K.pelvisHX + 0.06);
  K.abdHX = 0.13 * (sw + hw) * 0.5;
  const v = (x, y, z) => new V3(x, y, z);
  const parts = {};
  const add = (name, pos, mass, shapes, boost) => { parts[name] = { name, pos, mass, shapes, boost: boost || 1 }; };
  add('pelvis', v(0, 0.965, 0), 11, [{ t: 'box', h: [K.pelvisHX, 0.085, 0.1], o: [0, 0, 0] }]);
  add('abdomen', v(0, 1.13, 0), 9, [{ t: 'box', h: [K.abdHX, 0.075, 0.095], o: [0, 0, 0] }]);
  add('chest', v(0, 1.335, 0), 16, [{ t: 'box', h: [0.165 * sw, 0.13, 0.11], o: [0, 0, 0] }]);
  add('head', v(0, 1.64, 0), 5.5, [{ t: 'sphere', r: 0.1, o: [0, 0.03, 0.012] }, { t: 'sphere', r: 0.05, o: [0, -0.1, -0.005] }], 1.3);
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    const ua = (K.shoulderX + K.elbowX) / 2, fa = (K.elbowX + K.wristX) / 2;
    add('upperArm' + L, v(ua * side, 1.295, 0), 2.2, [-0.085, 0, 0.085].map(y => ({ t: 'sphere', r: 0.05, o: [0, y, 0] })), 1.2);
    add('foreArm' + L, v(fa * side, 1.02, 0.005), 1.4, [-0.075, 0, 0.075].map(y => ({ t: 'sphere', r: 0.042, o: [0, y, 0] })), 1.5);
    add('hand' + L, v((K.wristX + 0.002) * side, 0.805, 0.015), 0.55, [{ t: 'box', h: [0.018, 0.085, 0.045], o: [0, 0, 0] }], 3);
    add('thigh' + L, v(K.hipX * side, 0.71, 0), 8, [{ t: 'sphere', r: 0.08, o: [0, 0.13, 0] }, { t: 'sphere', r: 0.072, o: [0, 0, 0] }, { t: 'sphere', r: 0.06, o: [0, -0.13, 0] }]);
    add('shin' + L, v(K.hipX * side, 0.29, 0), 3.6, [{ t: 'sphere', r: 0.056, o: [0, 0.13, 0] }, { t: 'sphere', r: 0.052, o: [0, 0, -0.004] }, { t: 'sphere', r: 0.042, o: [0, -0.13, 0] }], 1.3);
    add('foot' + L, v(K.hipX * side, 0.042, 0.06), 1.1, [{ t: 'box', h: [0.047, 0.042, 0.125], o: [0, 0, 0.005] }], 2.5);
  }
  const joints = [];
  const J = (name, parent, child, pos, o) => joints.push(Object.assign({ name, parent, child, pos }, o));
  const n = (x, y, z) => new V3(x, y, z).normalize();
  J('spine1', 'pelvis', 'abdomen', v(0, 1.055, 0), { coneA: n(0, 1, 0.08), coneB: v(0, 1, 0), cone: 0.45, twist: v(1, 0, 0), twistAngle: 0.35, torque: 280 });
  J('spine2', 'abdomen', 'chest', v(0, 1.205, 0), { coneA: n(0, 1, 0.08), coneB: v(0, 1, 0), cone: 0.45, twist: v(1, 0, 0), twistAngle: 0.4, torque: 260 });
  J('neck', 'chest', 'head', v(0, 1.485, 0), { coneA: n(0, 1, 0.17), coneB: v(0, 1, 0), cone: 0.8, twist: v(1, 0, 0), twistAngle: 1.1, torque: 70 });
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    J('shoulder' + L, 'chest', 'upperArm' + L, v(K.shoulderX * side, 1.44, 0), { coneA: n(0.75 * side, -0.25, 0.35), coneB: v(0, -1, 0), cone: 1.85, torque: 110 });
    J('elbow' + L, 'upperArm' + L, 'foreArm' + L, v(K.elbowX * side, 1.15, 0), { coneA: n(0, -0.309, 0.951), coneB: v(0, -1, 0), cone: 1.3, hinge: true, torque: 70 });
    J('wrist' + L, 'foreArm' + L, 'hand' + L, v(K.wristX * side, 0.89, 0.01), { coneA: v(0, -1, 0), coneB: v(0, -1, 0), cone: 1.0, twist: v(0, 0, 1), twistAngle: 0.6, torque: 22 });
  }
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    J('hip' + L, 'pelvis', 'thigh' + L, v(K.hipX * side, 0.915, 0), { coneA: n(0.15 * side, -0.7, 0.7), coneB: v(0, -1, 0), cone: 1.25, twist: v(1, 0, 0), twistAngle: 0.7, torque: 320 });
    J('knee' + L, 'thigh' + L, 'shin' + L, v(K.hipX * side, 0.5, 0), { coneA: n(0, -0.342, -0.94), coneB: v(0, -1, 0), cone: 1.25, hinge: true, torque: 280 });
    J('ankle' + L, 'shin' + L, 'foot' + L, v(K.hipX * side, 0.085, 0), { coneA: n(0, -0.26, 0.966), coneB: v(0, 0, 1), cone: 0.7, twist: v(1, 0, 0), twistAngle: 0.45, torque: 120 });
  }
  // order joints as JOINT_NAMES
  joints.sort((a, b) => JOINT_NAMES.indexOf(a.name) - JOINT_NAMES.indexOf(b.name));
  // scale
  const mScale = s * s * s * (P.female ? 0.86 : 1) * (P.dummy ? 1.05 : 1);
  for (const k in parts) {
    const p = parts[k];
    p.pos.multiplyScalar(s); p.mass *= mScale;
    for (const sh of p.shapes) { if (sh.h) sh.h = sh.h.map(x => x * s); if (sh.r) sh.r *= s; sh.o = sh.o.map(x => x * s); }
  }
  for (const j of joints) j.pos.multiplyScalar(s);
  const massTotal = Object.values(parts).reduce((a, p) => a + p.mass, 0);
  return { parts, joints, K, s, massTotal, standHeight: 0.965 * s };
}

// ---------------------------------------------------------------- mesh builder
class MeshBuilder {
  constructor(groups) {
    this.groups = groups; this.P = []; this.N = []; this.UV = []; this.C = []; this.SI = []; this.SW = []; this.idx = {}; this.count = 0; this.scale = 1;
    for (const g of groups) this.idx[g] = [];
  }
  v(p, n, u, vv, bw, col) {
    const s = this.scale;
    this.P.push(p.x * s, p.y * s, p.z * s); this.N.push(n.x, n.y, n.z); this.UV.push(u, vv);
    if (col) this.C.push(col[0], col[1], col[2]); else this.C.push(1, 1, 1);
    let tot = 0; for (const b of bw) tot += b[1];
    for (let k = 0; k < 4; k++) { const b = bw[k]; this.SI.push(b ? b[0] : 0); this.SW.push(b ? b[1] / tot : 0); }
    return this.count++;
  }
  t(g, a, b, c) { this.idx[g].push(a, b, c); }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    const all = []; let start = 0;
    this.groups.forEach((g, gi) => { const a = this.idx[g]; for (const x of a) all.push(x); geo.addGroup(start, a.length, gi); start += a.length; });
    geo.setIndex(all);
    geo.computeBoundingSphere();
    return geo;
  }
  // rings: [{pts:[V3], c:V3, bw, mat}] - mat is the material for the band to the next ring
  // Generic surface from a grid of bind-space points P[row][col]
  surf(P, o) {
    const nr = P.length, nc = P[0].length, wrap = o.wrap !== false;
    const N = o.normals || gridNormals(P, wrap, o.hint);
    const ids = []; let vacc = 0;
    const stride = Math.max(1, nc >> 3);
    for (let i = 0; i < nr; i++) {
      if (i > 0) { let d = 0, k = 0; for (let j = 0; j < nc; j += stride) { d += P[i][j].distanceTo(P[i - 1][j]); k++; } vacc += d / k; }
      const row = []; let uacc = 0;
      for (let j = 0; j <= (wrap ? nc : nc - 1); j++) {
        const jj = j % nc;
        if (j > 0) uacc += P[i][jj].distanceTo(P[i][(j - 1 + nc) % nc]);
        row.push(this.v(P[i][jj], N[i][jj], uacc, vacc, typeof o.bw === 'function' ? o.bw(i, jj, P[i][jj]) : o.bw, o.color ? o.color(i, jj, P[i][jj]) : null));
      }
      ids.push(row);
    }
    const cols = wrap ? nc : nc - 1, e1 = new V3(), e2 = new V3(), f = new V3(), hn = new V3();
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < cols; j++) {
      const m = typeof o.mat === 'function' ? o.mat(i, j) : o.mat;
      if (!m) continue;
      const j1 = (j + 1) % nc;
      e1.subVectors(P[i + 1][j1], P[i][j]); e2.subVectors(P[i + 1][j], P[i][j1]);
      f.crossVectors(e1, e2); hn.copy(N[i][j]).add(N[i + 1][j1]);
      const a = ids[i][j], b = ids[i][j + 1], c = ids[i + 1][j], d = ids[i + 1][j + 1];
      if (f.dot(hn) >= 0) { this.t(m, a, b, c); this.t(m, b, d, c); } else { this.t(m, a, c, b); this.t(m, b, c, d); }
    }
  }
  grid(rings, uScale, colorFn) {
    const n = rings.length, R = rings[0].pts.length;
    const nrm = [];
    const a0 = rings[0].c.clone().sub(rings[1].c).normalize(), an = rings[n - 1].c.clone().sub(rings[n - 2].c).normalize();
    const t1 = new V3(), t2 = new V3(), ref = new V3();
    for (let i = 0; i < n; i++) {
      const row = [];
      for (let j = 0; j < R; j++) {
        const p = rings[i].pts[j];
        t1.subVectors(rings[i].pts[(j + 1) % R], rings[i].pts[(j - 1 + R) % R]);
        t2.subVectors(rings[Math.min(n - 1, i + 1)].pts[j], rings[Math.max(0, i - 1)].pts[j]);
        const nn = new V3().crossVectors(t1, t2);
        if (nn.lengthSq() < 1e-14) nn.copy(i === 0 ? a0 : an); else nn.normalize();
        ref.subVectors(p, rings[i].c); if (ref.lengthSq() > 1e-12) ref.normalize();
        if (i === 0) ref.add(a0); else if (i === n - 1) ref.add(an);
        if (nn.dot(ref) < 0) nn.negate();
        row.push(nn);
      }
      nrm.push(row);
    }
    // vertices
    const ids = [];
    let vacc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) vacc += rings[i].c.distanceTo(rings[i - 1].c);
      const row = []; let uacc = 0;
      for (let j = 0; j <= R; j++) {
        const jj = j % R;
        if (j > 0) uacc += rings[i].pts[jj].distanceTo(rings[i].pts[j - 1]);
        const u = uScale === 'arc' ? uacc : (j / R) * (uScale || 1);
        row.push(this.v(rings[i].pts[jj], nrm[i][jj], u, vacc, rings[i].bw, colorFn ? colorFn(i, jj, rings[i].pts[jj]) : null));
      }
      ids.push(row);
    }
    const pa = new V3(), pb = new V3(), pd = new V3(), f = new V3();
    for (let i = 0; i < n - 1; i++) {
      const mat = rings[i].mat;
      for (let j = 0; j < R; j++) {
        const a = ids[i][j], b = ids[i][j + 1], c = ids[i + 1][j], d = ids[i + 1][j + 1];
        pa.copy(rings[i].pts[j]); pb.copy(rings[i].pts[(j + 1) % R]); pd.copy(rings[i + 1].pts[(j + 1) % R]);
        f.crossVectors(pb.sub(pa), pd.sub(pa));
        const ns = nrm[i][j].clone().add(nrm[i][(j + 1) % R]).add(nrm[i + 1][(j + 1) % R]);
        const m = typeof mat === 'function' ? mat(i, j) : mat;
        if (f.dot(ns) >= 0) { this.t(m, a, b, d); this.t(m, a, d, c); }
        else { this.t(m, a, d, b); this.t(m, a, c, d); }
      }
    }
  }
  // add an existing (non-indexed or indexed) THREE geometry with constant weights
  addGeometry(geo, group, bw, matFn) {
    const p = geo.attributes.position, nr = geo.attributes.normal, uv = geo.attributes.uv;
    const base = this.count;
    const tp = new V3(), tn = new V3();
    for (let i = 0; i < p.count; i++) {
      tp.fromBufferAttribute(p, i); tn.fromBufferAttribute(nr, i);
      this.v(tp, tn, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, typeof bw === 'function' ? bw(tp) : bw);
    }
    const idx = geo.index ? geo.index.array : null;
    const cnt = idx ? idx.length : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
      const g = matFn ? matFn(a, b, c, p) : group;
      if (g) this.t(g, base + a, base + b, base + c);
    }
  }
}

function vRing(y, cx, cz, ax, zf, zb, R) {
  const pts = [];
  for (let j = 0; j < R; j++) {
    const th = (j / R) * PI * 2, c = Math.cos(th), s = Math.sin(th);
    pts.push(new V3(cx + ax * c, y, cz + (s > 0 ? zf : zb) * s));
  }
  return pts;
}
function pathRings(path, radiiA, radiiB, R, ref, sup) {
  // path: [V3], returns array of {pts, c}
  const out = [];
  const e = 2 / (sup || 2);
  for (let i = 0; i < path.length; i++) {
    const T = new V3().subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
    const N = new V3().crossVectors(T, ref).normalize();
    const B = new V3().crossVectors(T, N).normalize();
    const pts = [];
    for (let j = 0; j < R; j++) {
      const th = (j / R) * PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      const x = Math.sign(cs) * Math.pow(Math.abs(cs), e) * radiiA[i], y = Math.sign(sn) * Math.pow(Math.abs(sn), e) * radiiB[i];
      pts.push(path[i].clone().addScaledVector(N, x).addScaledVector(B, y));
    }
    out.push({ pts, c: path[i].clone() });
  }
  return out;
}
// Loose fabric folds: radial noise around a ring
function clothWrinkle(pts, c, y, amp, seed) {
  const n = pts.length;
  for (let j = 0; j < n; j++) {
    const p = pts[j], w = (fbm(j / n * 4, y * 9, 3, seed, 4) - 0.5) * amp;
    p.x = c.x + (p.x - c.x) * (1 + w); p.z = c.z + (p.z - c.z) * (1 + w);
  }
}
// piecewise weight helper: keys [[y, boneIndex], ...] sorted by y descending or ascending
function wBlend(y, keys) {
  if (y <= keys[0][0]) return [[keys[0][1], 1]];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (y <= b[0]) {
      const t = smoothstep(a[0], b[0], y);
      if (a[1] === b[1]) return [[a[1], 1]];
      return [[a[1], 1 - t], [b[1], t]];
    }
  }
  return [[keys[keys.length - 1][1], 1]];
}

function buildHumanMesh(def, P, look) {
  const K = def.K, s = def.s, sw = P.sw, hw = P.hw;
  const B = new MeshBuilder(['skin', 'shirt', 'pants', 'belt', 'shoe', 'sole', 'hair']);
  B.scale = s;
  const R = 28;

  // ---------------- torso
  const torso = [
    [0.835, 0.02, 0.02, 0.02, 0.0], [0.845, 0.09, 0.06, 0.07, -0.005], [0.87, 0.135, 0.085, 0.10, -0.005], [0.91, 0.160, 0.095, 0.115, -0.005],
    [0.96, 0.170, 0.10, 0.115, -0.005], [1.01, 0.163, 0.10, 0.105, 0.0], [1.045, 0.153, 0.099, 0.099, 0.0], [1.07, 0.153, 0.1, 0.099, 0.0],
    [1.085, 0.150, 0.104, 0.099, 0.004], [1.13, 0.145, 0.102, 0.095, 0.006], [1.19, 0.150, 0.108, 0.10, 0.008], [1.25, 0.160, 0.116, 0.105, 0.01],
    [1.31, 0.170, 0.122, 0.108, 0.012], [1.37, 0.177, 0.118, 0.108, 0.008], [1.42, 0.176, 0.105, 0.105, 0.0], [1.44, 0.175, 0.098, 0.100, -0.004],
    [1.458, 0.163, 0.088, 0.094, -0.008], [1.474, 0.14, 0.078, 0.086, -0.012], [1.488, 0.108, 0.068, 0.078, -0.015], [1.50, 0.08, 0.061, 0.071, -0.016],
    [1.507, 0.066, 0.058, 0.068, -0.017], [1.511, 0.035, 0.035, 0.035, -0.017], [1.513, 0.006, 0.006, 0.006, -0.017],
  ];
  const torsoKeys = [[1.0, BI.pelvis], [1.09, BI.abdomen], [1.17, BI.abdomen], [1.26, BI.chest]];
  const rings = [];
  for (const r of torso) {
    const [y, ax0, zf0, zb0, cz] = r;
    const wf = lerp(hw, sw, smoothstep(1.01, 1.25, y));
    let ax = ax0 * wf, zf = zf0, zb = zb0;
    if (P.female) {
      ax *= 1 - 0.09 * Math.exp(-Math.pow((y - 1.13) / 0.06, 2));
      zf += 0.028 * Math.exp(-Math.pow((y - 1.31) / 0.045, 2));
      zb += 0.012 * Math.exp(-Math.pow((y - 0.92) / 0.05, 2));
    }
    const mat = y < 1.045 ? 'pants' : y < 1.07 ? 'belt' : 'shirt';
    const pts = vRing(y, 0, cz, ax, zf, zb, R), c = new V3(0, y, cz);
    if (mat !== 'belt' && !look.dummy) clothWrinkle(pts, c, y, mat === 'shirt' ? 0.02 + 0.035 * gss(y - 1.1, 0.04) : 0.022, look.seed);
    if (y >= 1.44) for (const p of pts) { const f = (p.z - cz) / zf; if (f > 0) p.y -= 0.022 * f * f * smoothstep(1.44, 1.5, y); } // crew neckline
    rings.push({ pts, c, bw: wBlend(y, torsoKeys), mat });
  }
  B.grid(rings, 3);

  // ---------------- legs
  const leg = [
    [0.985, 0.02, 0.02, 0.02, 0, 0], [0.975, 0.07, 0.07, 0.07, 0, 0], [0.95, 0.088, 0.09, 0.095, 0.006, -0.005], [0.90, 0.088, 0.092, 0.095, 0.008, -0.003],
    [0.84, 0.083, 0.088, 0.088, 0.006, 0], [0.76, 0.075, 0.082, 0.078, 0.004, 0.004], [0.68, 0.067, 0.075, 0.068, 0.002, 0.004], [0.60, 0.06, 0.066, 0.06, 0, 0.002],
    [0.54, 0.055, 0.058, 0.056, 0, 0], [0.50, 0.054, 0.058, 0.055, 0, 0.002], [0.46, 0.054, 0.054, 0.06, 0, -0.004], [0.40, 0.056, 0.05, 0.068, 0, -0.008],
    [0.33, 0.052, 0.048, 0.062, 0, -0.008], [0.26, 0.046, 0.045, 0.052, 0, -0.005], [0.19, 0.042, 0.043, 0.047, 0, -0.003], [0.15, 0.041, 0.043, 0.045, 0, -0.002],
    [0.145, 0.034, 0.035, 0.037, 0, -0.002], [0.13, 0.032, 0.034, 0.034, 0, 0], [0.10, 0.03, 0.03, 0.03, 0, 0], [0.085, 0.01, 0.01, 0.01, 0, 0],
  ];
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    const keys = [[0.085, BI['foot' + L]], [0.13, BI['shin' + L]], [0.46, BI['shin' + L]], [0.56, BI['thigh' + L]], [0.88, BI['thigh' + L]], [0.995, BI.pelvis]];
    const lr = [];
    for (const r of leg) {
      const [y, ax, zf, zb, cxo, cz] = r;
      const cx = (K.hipX + cxo) * side;
      const pts = vRing(y, cx, cz, ax * (P.female && y > 0.6 ? 1.04 : 1), zf, zb, R);
      if (y > 0.146 && !look.dummy) clothWrinkle(pts, new V3(cx, y, cz), y + side * 3, 0.022 + 0.04 * smoothstep(0.3, 0.17, y) + 0.025 * gss(y - 0.5, 0.04), look.seed + 11);
      let bw = wBlend(y, keys);
      if (y < 0.13 && y > 0.085) bw = [[BI['shin' + L], 0.6], [BI['foot' + L], 0.4]];
      lr.push({ pts, c: new V3(cx, y, cz), bw, mat: y > 0.146 ? 'pants' : 'shoe' });
    }
    lr.reverse(); // top to bottom ordering doesn't matter, keep consistent
    B.grid(lr, 2);
  }

  // ---------------- arms
  const arm = [
    [1.478, 0.008, 0.008, 0.008, 0], [1.474, 0.03, 0.03, 0.03, 0], [1.465, 0.047, 0.046, 0.047, 0], [1.45, 0.057, 0.056, 0.058, 0], [1.40, 0.059, 0.057, 0.058, 0],
    [1.34, 0.052, 0.052, 0.05, 0], [1.28, 0.048, 0.051, 0.047, 0.002], [1.255, 0.048, 0.051, 0.047, 0.002], [1.25, 0.042, 0.045, 0.042, 0.002],
    [1.20, 0.04, 0.043, 0.04, 0], [1.16, 0.037, 0.039, 0.039, 0], [1.11, 0.039, 0.042, 0.04, 0.002], [1.05, 0.034, 0.038, 0.036, 0.002],
    [0.98, 0.027, 0.032, 0.03, 0.002], [0.93, 0.022, 0.03, 0.027, 0.004], [0.925, 0.021, 0.029, 0.026, 0.004], [0.895, 0.019, 0.027, 0.024, 0.006], [0.885, 0.009, 0.012, 0.01, 0.006],
  ];
  const armDense = [];
  for (let i = 0; i < arm.length; i++) {
    armDense.push(arm[i]);
    if (look.dummy || i === arm.length - 1) continue;
    const a = arm[i], b = arm[i + 1], nIns = Math.floor((a[0] - b[0]) / 0.013);
    for (let k = 1; k <= nIns; k++) armDense.push(a.map((v, q) => lerp(v, b[q], k / (nIns + 1))));
  }
  // muscle relief: [y, sigma y, angle (0 lateral, +pi/2 front), angular width, amount]
  const MUSCLES = [[1.39, 0.045, 0, 0.9, 0.1], [1.265, 0.045, PI / 2, 0.75, 0.09], [1.30, 0.05, -PI / 2, 0.85, 0.07], [1.152, 0.012, -PI / 2, 0.55, 0.12],
    [1.16, 0.012, PI / 2, 0.6, -0.05], [1.085, 0.04, 0.8, 1.0, 0.09], [1.07, 0.04, 2.2, 0.8, 0.05]];
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    const keys = [[0.885, BI['hand' + L]], [0.91, BI['foreArm' + L]], [1.11, BI['foreArm' + L]], [1.19, BI['upperArm' + L]], [1.40, BI['upperArm' + L]], [1.47, BI.chest]];
    const ar = [];
    for (const r of armDense) {
      const [y, ax, zf, zb, cz] = r;
      const xx = y > 1.15 ? lerp(K.elbowX, K.shoulderX, clamp((y - 1.15) / 0.29, 0, 1.2)) : lerp(K.wristX, K.elbowX, clamp((y - 0.89) / 0.26, 0, 1));
      const cx = xx * side;
      let bw = wBlend(y, keys);
      if (y > 1.43) bw = [[BI.chest, 0.45], [BI['upperArm' + L], 0.55]];
      const k = P.female ? 0.9 : 1;
      let mat;
      if (look.dummy) mat = 'skin';
      else if (look.longSleeves) mat = y > 0.93 ? 'shirt' : 'skin';
      else mat = y > 1.252 ? 'shirt' : 'skin';
      let ax2 = ax * k, zf2 = zf * k, zb2 = zb * k;
      if (look.longSleeves && !look.dummy && y > 0.925 && y <= 1.255) { ax2 += 0.006; zf2 += 0.006; zb2 += 0.006; }
      const pts = vRing(y, cx, cz, ax2, zf2, zb2, look.dummy ? 20 : 24), c = new V3(cx, y, cz);
      if (!look.dummy) {
        for (const p of pts) {
          const th = Math.atan2(p.z - cz, (p.x - cx) * side);
          let m = 0;
          for (const M of MUSCLES) m += M[4] * gss(y - M[0], M[1]) * gss(angleWrap(th - M[2]), M[3]);
          m *= (P.female ? 0.5 : 1) * (mat === 'shirt' ? 0.55 : 1);
          p.x = cx + (p.x - cx) * (1 + m); p.z = cz + (p.z - cz) * (1 + m);
        }
        if (mat === 'shirt') clothWrinkle(pts, c, y + side * 5, 0.03, look.seed + 23);
      }
      ar.push({ pts, c, bw, mat });
    }
    B.grid(ar, look.dummy ? 1 : 'arc', look.dummy ? null : (i, j, p) => {
      const c = ar[i].c, th = Math.atan2(p.z - c.z, (p.x - c.x) * side), e = gss(p.y - 1.152, 0.016) * gss(angleWrap(th + PI / 2), 0.6);
      return [1 - 0.05 * e, 1 - 0.1 * e, 1 - 0.1 * e];
    });
  }

  // ---------------- neck (sternocleidomastoid, laryngeal prominence)
  if (!look.dummy) {
    const fem = P.female, k = fem ? 0.87 : 1;
    const nk = [[1.462, 0.064, 0.056, 0.07, -0.018], [1.476, 0.061, 0.054, 0.067, -0.017], [1.49, 0.058, 0.053, 0.064, -0.016], [1.505, 0.056, 0.052, 0.061, -0.0145],
      [1.52, 0.054, 0.051, 0.059, -0.013], [1.535, 0.053, 0.0505, 0.058, -0.0115], [1.55, 0.0525, 0.05, 0.057, -0.010], [1.565, 0.0525, 0.049, 0.0565, -0.009],
      [1.58, 0.0525, 0.048, 0.056, -0.008], [1.595, 0.0515, 0.0465, 0.054, -0.007], [1.61, 0.05, 0.045, 0.052, -0.006], [1.632, 0.032, 0.03, 0.034, -0.006], [1.638, 0.004, 0.004, 0.004, -0.006]];
    const keys = [[1.49, BI.chest], [1.585, BI.head]];
    const nr = nk.map(([y, a0, f0, b0, cz]) => {
      const pts = [];
      for (let j = 0; j < 28; j++) {
        const th = j / 28 * PI * 2, c = Math.cos(th), sn = Math.sin(th), fa = angleWrap(th - PI / 2);
        const scmA = lerp(0.38, 1.45, smoothstep(1.47, 1.6, y));
        let rad = 1 + 0.06 * (gss(fa - scmA, 0.32) + gss(fa + scmA, 0.32)) * smoothstep(1.465, 1.5, y) * smoothstep(1.556, 1.526, y);
        if (!fem) rad += 0.09 * gss(fa, 0.24) * gss(y - 1.515, 0.012);
        pts.push(new V3(a0 * k * c * rad, y, cz + (sn > 0 ? f0 : b0) * k * sn * rad));
      }
      return { pts, c: new V3(0, y, cz), bw: wBlend(y, keys), mat: 'skin' };
    });
    B.grid(nr, 'arc');
  } else {
    const nk = [[1.47, 0.045, 0.045, 0.05, -0.01], [1.50, 0.05, 0.048, 0.052, -0.008], [1.54, 0.047, 0.046, 0.05, -0.004], [1.58, 0.046, 0.045, 0.05, 0], [1.62, 0.045, 0.04, 0.05, 0], [1.63, 0.015, 0.015, 0.015, 0]];
    const keys = [[1.48, BI.chest], [1.555, BI.head]];
    B.grid(nk.map(r => ({ pts: vRing(r[0], 0, r[4], r[1], r[2], r[3], 20), c: new V3(0, r[0], r[4]), bw: wBlend(r[0], keys), mat: 'skin' })), 1);
  }

  // ---------------- head
  let H = null;
  if (!look.dummy) { H = faceParams(P); buildHead(B, H, look, [[BI.head, 1]], [[BI.chest, 1]]); }
  const HC = new V3(0, 1.67, 0.012), RX = 0.076 * (P.female ? 0.96 : 1), RY = 0.112 * (P.female ? 0.97 : 1), RZ = 0.097 * (P.female ? 0.97 : 1);
  const headInfo = { HC, RX, RY, RZ };
  if (look.dummy) { // crash-test dummy: smooth featureless head
    const g = new THREE.SphereGeometry(1, 80, 60);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
      let x = dx * RX, y = dy * RY, z = dz * RZ;
      if (dy < 0) { const t = smoothstep(0, -1, dy); x *= 1 - (P.female ? 0.34 : 0.28) * t; z *= dz > 0 ? 1 - 0.05 * t : 1 - 0.35 * t; }
      if (dz < 0) z *= 1 + 0.06 * smoothstep(-0.2, 0.4, dy) * (-dz);
      if (dz > 0.5) z *= 1 - 0.06 * smoothstep(0.5, 1, dz);
      if (!look.dummy && dz > 0.4) {
        const along = smoothstep(0.12, -0.02, dy) * (1 - smoothstep(-0.30, -0.38, dy));
        const proj = lerp(0.003, P.female ? 0.019 : 0.023, smoothstep(0.06, -0.28, dy));
        const width = lerp(0.07, 0.17, smoothstep(0.0, -0.33, dy));
        z += along * proj * Math.exp(-(dx * dx) / (width * width));
        z += 0.004 * Math.exp(-Math.pow(dy - 0.28, 2) / 0.004) * smoothstep(0.6, 0.9, dz) * (1 - smoothstep(0.55, 0.75, Math.abs(dx)));
        for (const ex of [-0.38, 0.38]) z -= 0.006 * Math.exp(-(Math.pow(dx - ex, 2) + Math.pow(dy - 0.15, 2)) / 0.012);
        z += 0.005 * Math.exp(-Math.pow(dy + 0.52, 2) / 0.004 - (dx * dx) / 0.06);
        z += 0.008 * smoothstep(-0.55, -0.8, dy) * Math.exp(-(dx * dx) / 0.1);
        x *= 1 + 0.04 * Math.exp(-Math.pow(dy + 0.05, 2) / 0.02) * smoothstep(0.3, 0.7, dz);
      }
      p.setXYZ(i, HC.x + x, HC.y + y, HC.z + z);
    }
    g.computeVertexNormals();
    B.addGeometry(g, 'skin', [[BI.head, 1]]);
    // ears
    if (!look.dummy) for (const side of [1, -1]) {
      const e = new THREE.SphereGeometry(1, 14, 10);
      e.scale(0.011, 0.03, 0.019); e.rotateX(-0.15); e.rotateY(side * 0.35);
      e.translate(side * RX * 0.96, 1.67, -0.004);
      B.addGeometry(e, 'skin', [[BI.head, 1]]);
    }
    // hair
    if (look.hairStyle && look.hairStyle !== 'none') {
      const hg = new THREE.SphereGeometry(1, 56, 40);
      const hp = hg.attributes.position;
      const buzz = look.hairStyle === 'buzz', long = look.hairStyle === 'long';
      const k = buzz ? 1.02 : 1.075;
      for (let i = 0; i < hp.count; i++) {
        const dx = hp.getX(i), dy = hp.getY(i), dz = hp.getZ(i);
        // hairline threshold depends on facing direction
        let thr = dz > 0 ? lerp(0.12, 0.45, smoothstep(0.0, 0.9, dz)) : lerp(0.12, long ? -1.2 : -0.48, smoothstep(0, 0.9, -dz));
        if (long && dz > 0) thr = lerp(-0.1, 0.48, smoothstep(0.1, 0.85, dz));
        const inside = dy < thr;
        let r = inside ? 0.86 : k;
        if (!inside && !buzz) r += 0.012 * fbm(dx * 6 + 10, dy * 6 + dz * 3 + 10, 2, 7, 0);
        let x = dx * RX * r, y = dy * RY * r, z = dz * RZ * r;
        if (dz < 0) z *= 1 + 0.06 * smoothstep(-0.2, 0.4, dy) * (-dz);
        if (long && !inside && dy < 0.2) {
          const t = smoothstep(0.2, -1, dy);
          y -= t * 0.1; x *= 1 + t * 0.25; if (dz < 0.3) z *= 1 + t * 0.15;
        }
        hp.setXYZ(i, HC.x + x, HC.y + y + 0.004, HC.z + z - (buzz ? 0 : 0.004));
      }
      hg.computeVertexNormals();
      B.addGeometry(hg, 'hair', [[BI.head, 1]]);
    }
  }

  // ---------------- hands (thenar/hypothenar pads, knuckles, jointed fingers, nails)
  const FZ = [0.0275, 0.0093, -0.0088, -0.0255], FL = [0.074, 0.082, 0.077, 0.061], FR = [0.0092, 0.0095, 0.009, 0.008];
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    const hb = [[BI['hand' + L], 1]];
    const x0 = K.wristX + 0.002, z0 = 0.014, fine = !look.dummy;
    const palm = [[0.900, 0.0085, 0.0105], [0.897, 0.0172, 0.0245], [0.885, 0.0192, 0.031], [0.87, 0.0194, 0.0368], [0.85, 0.0188, 0.0418], [0.83, 0.0176, 0.0434],
      [0.812, 0.0158, 0.0434], [0.80, 0.0138, 0.0418], [0.794, 0.0112, 0.039], [0.789, 0.0055, 0.031]];
    const pr = palm.map(r => {
      const pts = vRing(r[0], x0 * side, z0, r[1], r[2], r[2], fine ? 22 : 16);
      if (fine) for (const p of pts) {
        const ddx = (p.x - x0 * side) * side, ddz = p.z - z0;
        if (ddx < 0) p.x -= side * (0.0045 * gss(r[0] - 0.868, 0.018) * gss(ddz - 0.022, 0.014) + 0.002 * gss(r[0] - 0.86, 0.02) * gss(ddz + 0.03, 0.012));
        else for (const fz of FZ) p.x += side * 0.0018 * gss(r[0] - 0.801, 0.006) * gss(ddz - fz, 0.0055);
      }
      return { pts, c: new V3(x0 * side, r[0], z0), bw: hb, mat: 'skin' };
    });
    B.grid(pr, fine ? 'arc' : 1, fine ? (i, j, p) => {
      const d = ((p.x - pr[i].c.x) * side) / palm[i][1], kn = gss(p.y - 0.801, 0.006);
      return d < -0.2 ? [1.05, 0.97, 0.95] : [1 - 0.04 * kn, 1 - 0.07 * kn, 1 - 0.07 * kn];
    } : null);
    const finger = (start, len, rad, flexFn, dirFn, steps, nailDir) => {
      const path = [], ra = [], rb = [], tt = [];
      let pt = start.clone();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        path.push(pt.clone()); tt.push(t);
        let r = rad * (1 - 0.22 * t) * (1 + 0.08 * gss(t - 0.45, 0.07) + 0.06 * gss(t - 0.75, 0.06));
        if (t > 0.86) r *= Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.86) / 0.14, 2)));
        ra.push(Math.max(r * 0.94, 0.0003)); rb.push(Math.max(r * 1.07, 0.0003));
        pt = pt.clone().addScaledVector(dirFn(flexFn(t), t), len / steps);
      }
      path.unshift(path[0].clone().add(new V3(0, 0.006, 0))); ra.unshift(0.004); rb.unshift(0.004); tt.unshift(0);
      const rr = pathRings(path, ra, rb, fine ? 10 : 8, new V3(0, 0, 1), 2);
      B.grid(rr.map(r => ({ pts: r.pts, c: r.c, bw: hb, mat: 'skin' })), fine ? 'arc' : 1, fine ? (i, j, p) => {
        const c = rr[i].c, rl = Math.max(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z), 1e-5);
        const d = ((p.x - c.x) * nailDir.x + (p.y - c.y) * nailDir.y + (p.z - c.z) * nailDir.z) / rl;
        if (tt[i] > 0.76 && d > 0.35) return tt[i] > 0.95 ? [1.14, 1.1, 1.06] : [1.08, 0.98, 0.97];
        if (d < -0.3) return [1.04, 0.97, 0.95];
        const kn = (gss(tt[i] - 0.45, 0.04) + 0.7 * gss(tt[i] - 0.75, 0.035)) * Math.max(0, d);
        return [1 - 0.05 * kn, 1 - 0.09 * kn, 1 - 0.09 * kn];
      } : null);
    };
    for (let f = 0; f < 4; f++) {
      const flex = [0.18 + f * 0.04, 0.42 + f * 0.05, 0.22 + f * 0.03];
      const flexFn = (t) => flex[0] * smoothstep(0, 0.06, t) + flex[1] * smoothstep(0.43, 0.52, t) + flex[2] * smoothstep(0.73, 0.8, t);
      finger(new V3(x0 * side, 0.803, z0 + FZ[f]), FL[f], FR[f], flexFn, (a) => new V3(-side * Math.sin(a), -Math.cos(a), 0), fine ? 16 : 7, new V3(side, 0, 0));
    }
    const tdir = new V3(-0.3 * side, -0.72, 0.62).normalize();
    finger(new V3((x0 - 0.007) * side, 0.874, z0 + 0.03), 0.066, 0.0112, (t) => smoothstep(0.5, 0.65, t),
      (a) => tdir.clone().add(new V3(-0.32 * side * a, -0.05 * a, -0.12 * a)).normalize(), fine ? 12 : 6, new V3(side * 0.6, 0, 0.8).normalize());
  }

  // ---------------- shoes
  for (const side of [1, -1]) {
    const L = side > 0 ? 'L' : 'R';
    const fb = [[BI['foot' + L], 1]];
    const sh = [[-0.078, 0.01, 0.012, 0.05], [-0.072, 0.03, 0.035, 0.048], [-0.056, 0.042, 0.05, 0.056], [-0.02, 0.047, 0.06, 0.065], [0.03, 0.049, 0.055, 0.06],
      [0.08, 0.052, 0.042, 0.047], [0.13, 0.051, 0.033, 0.037], [0.17, 0.045, 0.026, 0.03], [0.195, 0.032, 0.019, 0.024], [0.206, 0.012, 0.008, 0.02]];
    const path = sh.map(r => new V3(K.hipX * side, r[3], r[0]));
    const rr = pathRings(path, sh.map(r => r[1]), sh.map(r => r[2]), 22, new V3(0, 1, 0), 3.2);
    B.grid(rr.map((r, i) => ({ pts: r.pts, c: r.c, bw: fb, mat: (ri, j) => {
      const y = (rr[ri].pts[j].y + rr[ri + 1].pts[j].y) * 0.5;
      return y < 0.019 ? 'sole' : 'shoe';
    } })), 1);
  }

  const geo = B.build();
  // materials
  const fabric = (color, sheen) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), roughness: 0.88, metalness: 0, normalMap: TEX.fabricNormal, normalScale: new THREE.Vector2(0.5, 0.5), sheen: sheen || 0.4, sheenRoughness: 0.8, sheenColor: new THREE.Color(color).lerp(new THREE.Color(1, 1, 1), 0.3) });
  const mats = look.dummy ? [
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.skin), roughness: 0.38, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.shirt), roughness: 0.4, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.pants), roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.belt), roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.shoe), roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.sole), roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ color: 0x222222 }),
  ] : [
    makeSkinMaterial(new THREE.Color(look.skin)),
    fabric(look.shirt, 0.5),
    fabric(look.pants, 0.3),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.belt), roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.shoe), roughness: 0.5 }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(look.sole), roughness: 0.8 }),
    makeHairMaterial(look.hair || '#222222'),
  ];

  // bones
  const root = new THREE.Group();
  const bones = PART_NAMES.map(n => { const b = new THREE.Bone(); b.position.copy(def.parts[n].pos); root.add(b); return b; });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.bind(skeleton);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  root.add(mesh);

  // head attachments (eyes, brows, mouth) follow the head bone
  const attach = new THREE.Group();
  const headPos = def.parts.head.pos;
  const local = (x, y, z) => new V3(x * s - headPos.x, y * s - headPos.y, z * s - headPos.z);
  let eyes = [], lids = [];
  if (!look.dummy) {
    const fa = buildFaceAttach(attach, H, look, s, local, mats[0]); eyes = fa.eyes; lids = fa.lids;
  } else {
    const { c, ctx } = makeCanvas(64);
    ctx.fillStyle = '#e8c21a'; ctx.fillRect(0, 0, 64, 64); ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.moveTo(32, 32); ctx.arc(32, 32, 32, 0, PI / 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(32, 32); ctx.arc(32, 32, 32, PI, PI * 1.5); ctx.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mm = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const side of [1, -1]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.028 * s, 24), mm);
      d.position.copy(local(side * (RX + 0.001), HC.y, HC.z)); d.rotation.y = side * PI / 2; attach.add(d);
    }
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.1 * s, 0.025 * s, 0.01 * s), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 }));
    visor.position.copy(local(0, HC.y + 0.015, HC.z + RZ - 0.008)); attach.add(visor);
  }
  attach.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  root.add(attach);
  return { root, mesh, bones, skeleton, attach, eyes, lids, mats, headInfo };
}
