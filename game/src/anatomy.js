'use strict';
// ---------------------------------------------------------------------------
// Anatomy: a procedural head built from anthropometric landmarks (skull
// profile, brow ridge, orbits, nose, lips, cheekbones, jaw angle, chin),
// eyeballs with iris and pupil, blinking eyelids with lashes, eyebrows,
// sculpted ears, hair styles with real hairlines, facial hair, and skin
// shading (subsurface-style wrap lighting and pore detail).
//
// Head-local frame: metres, origin on the mid-line at eye level,
// x lateral, y up, z forward. ANAT.O places it in the body's bind pose.
// ---------------------------------------------------------------------------
const ANAT = { tex: null, irisTex: {}, O: new V3(0, 1.668, 0.004) };
function gss(x, s) { return Math.exp(-(x * x) / (s * s)); }

// Per-person facial proportions (small random variation so no two faces match)
function faceParams(P) {
  const f = !!P.female;
  return {
    female: f,
    wA: f ? rand(0.94, 0.97) : rand(0.98, 1.03),
    wF: f ? rand(0.96, 0.98) : rand(0.98, 1.02),
    jaw: f ? rand(0.84, 0.9) : rand(0.97, 1.08),
    len: f ? rand(0.93, 0.96) : rand(0.98, 1.03),
    nose: rand(0.85, 1.15) * (f ? 0.85 : 1),
    noseW: rand(0.9, 1.12) * (f ? 0.9 : 1),
    noseL: rand(0.93, 1.06) * (f ? 0.96 : 1),
    lips: rand(0.85, 1.2) * (f ? 1.2 : 1),
    brow: f ? rand(0.25, 0.5) : rand(0.75, 1.3),
    cheek: rand(0.8, 1.25) * (f ? 1.1 : 1),
    chin: rand(0.75, 1.25) * (f ? 0.75 : 1),
    eyeX: rand(0.0305, 0.0325) * (f ? 0.985 : 1),
    eyeY: rand(-0.0015, 0.0015),
    recede: f ? 0 : (Math.random() < 0.35 ? rand(0.4, 1) : rand(0, 0.25)),
  };
}

// Skull / face cross-sections below the brow: [y, half-width, front, back, front superellipse exponent]
const HEAD_ROWS = [
  [0.026, 0.0760, 0.0930, 0.1020, 2.45],
  [0.012, 0.0757, 0.0915, 0.1010, 2.5],
  [0.000, 0.0752, 0.0900, 0.0990, 2.55],
  [-0.014, 0.0745, 0.0905, 0.0960, 2.55],
  [-0.028, 0.0730, 0.0910, 0.0910, 2.5],
  [-0.042, 0.0708, 0.0910, 0.0840, 2.35],
  [-0.056, 0.0675, 0.0900, 0.0765, 2.25],
  [-0.068, 0.0638, 0.0890, 0.0690, 2.2],
  [-0.080, 0.0592, 0.0870, 0.0630, 2.2],
  [-0.092, 0.0535, 0.0838, 0.0595, 2.2],
  [-0.102, 0.0462, 0.0795, 0.0575, 2.3],
  [-0.110, 0.0405, 0.0725, 0.0560, 2.2],
  [-0.116, 0.0400, 0.0585, 0.0545, 2.0],
  [-0.121, 0.0400, 0.0430, 0.0510, 2.0],
  [-0.1245, 0.0280, 0.0280, 0.0330, 2.0],
  [-0.1262, 0.0010, 0.0010, 0.0010, 2.0],
];
// Nose profile: [y, projection beyond the face plane, half-width]
const NOSE = [[0.016, 0, 0.008], [0.006, 0.0022, 0.0075], [-0.004, 0.006, 0.0071], [-0.016, 0.011, 0.0074], [-0.028, 0.016, 0.0081], [-0.037, 0.0205, 0.0091],
  [-0.043, 0.0228, 0.0106], [-0.048, 0.0206, 0.012], [-0.052, 0.0152, 0.0126], [-0.055, 0.0072, 0.0122], [-0.058, 0.0016, 0.011], [-0.062, 0, 0.01]];
const EAR = { y: -0.013, z: -0.012 };
// Hairlines (height by azimuth from the front): male / female
const HL_M = [[0, 0.064], [0.35, 0.066], [0.6, 0.074], [0.85, 0.062], [1.1, 0.04], [1.3, 0.02], [1.38, -0.006], [1.52, -0.012], [1.585, 0.024], [1.75, 0.031], [1.95, 0.027], [2.12, 0.0], [2.4, -0.048], [2.75, -0.072], [3.15, -0.077]];
const HL_F = [[0, 0.06], [0.4, 0.062], [0.85, 0.058], [1.1, 0.042], [1.3, 0.024], [1.42, 0.008], [1.54, 0.002], [1.6, 0.026], [1.75, 0.032], [1.95, 0.028], [2.12, 0.0], [2.4, -0.05], [2.75, -0.075], [3.15, -0.08]];

function crInterp(rows, y, col) { // Catmull-Rom over rows sorted by descending key
  const n = rows.length;
  if (y >= rows[0][0]) return rows[0][col];
  if (y <= rows[n - 1][0]) return rows[n - 1][col];
  let i = 0; while (i < n - 2 && y < rows[i + 1][0]) i++;
  const r1 = rows[i], r2 = rows[i + 1], r0 = rows[Math.max(0, i - 1)], r3 = rows[Math.min(n - 1, i + 2)];
  const t = (r1[0] - y) / (r1[0] - r2[0]), t2 = t * t, t3 = t2 * t;
  const p0 = r0[col], p1 = r1[col], p2 = r2[col], p3 = r3[col];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function linInterp(rows, x) { // ascending key
  if (x <= rows[0][0]) return rows[0][1];
  for (let i = 0; i < rows.length - 1; i++) if (x <= rows[i + 1][0]) return lerp(rows[i][1], rows[i + 1][1], smoothstep(rows[i][0], rows[i + 1][0], x));
  return rows[rows.length - 1][1];
}

// Lower-face landmark remap: features below the nose were authored ~8 mm too low. Measured from the
// pupil line: subnasale -46 mm, stomion -67.5 mm, pogonion -100 mm (adult anthropometric averages).
const LF_MAP = [[0.0, 0.0], [-0.046, -0.058], [-0.0675, -0.0752], [-0.1005, -0.1045], [-0.13, -0.13]];
function lowY(yc) {
  if (yc >= 0) return yc;
  for (let i = 0; i < LF_MAP.length - 1; i++) {
    const a = LF_MAP[i], b = LF_MAP[i + 1];
    if (yc >= b[0]) return lerp(a[1], b[1], (yc - a[0]) / (b[0] - a[0]));
  }
  return yc;
}
// Back of the neck behind the head origin (head-local), so the nape blends smoothly into the neck
// [body y, back radius, centre z, half-width] - mirrors the neck rings in humanMesh.js
const NECK_BACK = [[1.49, 0.064, -0.016, 0.058], [1.505, 0.061, -0.0145, 0.056], [1.52, 0.059, -0.013, 0.054], [1.535, 0.058, -0.0115, 0.053], [1.55, 0.057, -0.010, 0.0525],
  [1.565, 0.0565, -0.009, 0.0525], [1.58, 0.056, -0.008, 0.0525], [1.595, 0.054, -0.007, 0.0515], [1.61, 0.052, -0.006, 0.05], [1.632, 0.034, -0.006, 0.032]];
function neckAt(y, female) {
  const yb = y + ANAT.O.y, R = NECK_BACK, k = female ? 0.87 : 1;
  let i = 0; while (i < R.length - 2 && yb > R[i + 1][0]) i++;
  const t = clamp((yb - R[i][0]) / (R[i + 1][0] - R[i][0]), 0, 1), q = (c) => lerp(R[i][c], R[i + 1][c], t);
  return { back: q(1) * k - q(2) + ANAT.O.z, half: q(3) * k };
}

function headSection(y, H) {
  const yc = y < 0 ? y / H.len : y;
  let A, F, Bk, nF, zc = 0;
  if (yc > 0.026) {
    const q = Math.min(1, (yc - 0.026) / 0.092), k = Math.sqrt(Math.max(0, 1 - Math.pow(q, 2.3)));
    A = 0.076 * k; F = 0.093 * k; Bk = 0.102 * k; nF = 2.5 - 0.4 * q; zc = -0.007 * q;
  } else {
    A = crInterp(HEAD_ROWS, yc, 1); F = crInterp(HEAD_ROWS, yc, 2); Bk = crInterp(HEAD_ROWS, yc, 3); nF = crInterp(HEAD_ROWS, yc, 4);
  }
  A *= H.wA * lerp(1, H.jaw, smoothstep(-0.035, -0.095, yc));
  Bk *= H.wF;
  let Ab = A;
  if (yc < -0.03) { // behind the jaw angle the head flows into the neck, then tucks inside it
    const nk = neckAt(y, H.female), nw = nk.half + 0.0012;
    Bk = lerp(Bk, nk.back + 0.0012, smoothstep(-0.03, -0.078, yc));
    Bk = lerp(Bk, nk.back - 0.005, smoothstep(-0.104, -0.112, yc));
    Ab = lerp(A, Math.max(A, nw), smoothstep(-0.03, -0.08, yc));
    Ab = lerp(Ab, nw - 0.006, smoothstep(-0.104, -0.112, yc));
  }
  return { y, yc, A: Math.max(A, 6e-4), Ab: Math.max(Ab, 6e-4), F: Math.max(F * H.wF, 6e-4), Bk: Math.max(Bk, 6e-4), nF, zc };
}
function sePt(phi, S) {
  const s = Math.sin(phi), c = Math.cos(phi), n = c >= 0 ? S.nF : 2.05;
  const w = c < 0 || S.Ab === S.A ? S.Ab : lerp(S.Ab, S.A, smoothstep(0, 0.35, c));
  return [w * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), (c >= 0 ? S.F : S.Bk) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n) + S.zc];
}

function noseDz(x, yc, H) {
  const yn = 0.006 + (yc - 0.006) / (H.noseL * 0.8);
  if (yn > 0.02 || yn < -0.07) return 0;
  const pr = Math.max(0, crInterp(NOSE, yn, 1)), w = crInterp(NOSE, yn, 2) * H.noseW;
  const ax = Math.abs(x), wx = 0.0145 * H.noseW;
  let d = pr * H.nose * Math.exp(-Math.pow(ax / w, 2.2));
  d += 0.0050 * H.noseW * gss(ax - wx, 0.0068) * gss(yn + 0.0495, 0.0062);       // alar wings
  d -= 0.0010 * gss(Math.hypot(ax - wx, yn + 0.0495) - 0.0078, 0.0016);           // alar crease
  return d;
}

// Forward (z) displacement of facial features, in metres
function faceDz(x, ycIn, H, noSocket) {
  const ax = Math.abs(x);
  let d = 0, yc = ycIn;
  d += 0.0042 * H.brow * gss(yc - 0.021, 0.0085) * (1 - smoothstep(0.04, 0.064, ax)); // brow ridge
  d += 0.0012 * gss(yc - 0.045, 0.03) * gss(x, 0.04);                                // forehead
  d -= 0.0016 * gss(yc - 0.009, 0.0055) * gss(x, 0.011);                              // nasion
  if (!noSocket) {                                                                     // orbits
    const ex = ax - H.eyeX, ey = yc - H.eyeY;
    const de = Math.sqrt(ex * ex / 3.9e-4 + ey * ey / 1.69e-4);
    d -= 0.0108 * (1 - smoothstep(0.5, 1.3, de));
  }
  d += 0.0012 * gss(yc - H.eyeY + 0.017, 0.006) * gss(ax - H.eyeX, 0.013);           // lower lid fullness
  d += noseDz(x, yc, H);
  d += 0.0040 * H.cheek * gss(ax - 0.046, 0.014) * gss(yc + 0.021, 0.012);           // cheekbones
  d += 0.0034 * gss(ax - 0.042, 0.016) * gss(yc + 0.04, 0.02);                       // malar / buccal fat
  yc = lowY(ycIn);                                                                     // lower-face landmarks
  d -= 0.0009 * (H.female ? 0 : 1) * gss(ax - 0.052, 0.01) * gss(yc + 0.056, 0.011);   // cheek hollow
  if (H.female) d += 0.0016 * gss(ax - 0.038, 0.014) * gss(yc + 0.05, 0.014);          // softer, fuller cheeks
  { // nasolabial fold
    const ux = 0.011, uy = -0.031, l2 = ux * ux + uy * uy;
    const t = clamp(((ax - 0.0195) * ux + (yc + 0.046) * uy) / l2, 0, 1);
    d -= (H.female ? 0.0005 : 0.0009) * gss(Math.hypot(ax - (0.0195 + ux * t), yc - (-0.046 + uy * t)), 0.0024) * (1 - 0.6 * t);
  }
  const L = H.lips;
  d += 0.0036 * gss(yc + 0.074, 0.012) * gss(x, 0.026);                                 // muzzle
  d -= 0.0010 * gss(x, 0.0034) * gss(yc + 0.0615, 0.0035);                              // philtrum
  d += 0.0050 * L * gss(yc + 0.0695, 0.0042) * (1 - smoothstep(0.011, 0.026, ax));      // upper lip
  d += 0.0054 * L * gss(yc + 0.0815, 0.0048) * (1 - smoothstep(0.009, 0.024, ax));      // lower lip
  d -= 0.0030 * gss(yc + 0.0752, 0.0016) * (1 - smoothstep(0.022, 0.029, ax));          // mouth line
  d -= 0.0010 * gss(ax - 0.0265, 0.0042) * gss(yc + 0.0755, 0.0042);                    // mouth corners
  d -= 0.0025 * gss(yc + 0.0918, 0.0042) * (1 - smoothstep(0.013, 0.03, ax));          // mentolabial sulcus
  d += 0.0048 * H.chin * gss(yc + 0.1045, 0.0085) * gss(x, 0.019);                     // chin
  return d;
}
// Radial displacement (temples, zygomatic arch, jaw angle, ear opening, occiput)
function headDr(alpha, yc, z, H) {
  let d = 0;
  d -= 0.0026 * gss(yc - 0.036, 0.016) * gss(alpha - 1.0, 0.28);
  d += 0.0034 * H.cheek * gss(yc + 0.013, 0.011) * gss(alpha - 1.12, 0.3);
  d += 0.0026 * H.jaw * gss(yc + 0.094, 0.009) * gss(alpha - 1.36, 0.24) * smoothstep(1.72, 1.45, alpha);
  d -= 0.0042 * gss(yc - EAR.y + 0.004, 0.0085) * gss(z - EAR.z - 0.004, 0.0075) * gss(alpha - 1.68, 0.3);
  d += 0.0022 * gss(yc + 0.012, 0.026) * gss(alpha - Math.PI, 0.7);
  return d;
}
function headPt(phi, S, H, noSocket, out) {
  const [x, z] = sePt(phi, S);
  const wf = smoothstep(0.05, 0.4, Math.cos(phi));
  const dz = wf > 0 ? faceDz(x, S.yc, H, noSocket) * wf : 0;
  const alpha = Math.atan2(Math.abs(x), z);
  const dr = headDr(alpha, S.yc, z, H);
  let rx = x, rz = z - S.zc; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  return (out || new V3()).set(x + rx * dr, S.y, z + dz + rz * dr);
}
// Point on the face at lateral position x and height y
function headFront(x, y, H, noSocket) {
  const S = headSection(y, H), ax = Math.abs(x);
  let lo = 0, hi = Math.PI / 2;
  for (let k = 0; k < 28; k++) { const m = (lo + hi) * 0.5; if (sePt(m, S)[0] < ax) lo = m; else hi = m; }
  return headPt((lo + hi) * 0.5 * (x < 0 ? -1 : 1), S, H, noSocket);
}

function beardMask(x, ycIn, alpha) {
  if (alpha > 1.62) return 0;
  const yc = lowY(ycIn);
  const ax = Math.abs(x);
  const cl = lerp(-0.062, -0.004, smoothstep(0.35, 1.5, alpha));
  let m = smoothstep(cl + 0.005, cl - 0.005, yc);
  const ub = -0.0648 - 0.0075 * Math.pow(smoothstep(0.007, 0.026, ax), 1.5);
  const must = smoothstep(-0.0555, -0.0595, yc) * smoothstep(ub - 0.0016, ub + 0.0008, yc) * smoothstep(0.032, 0.024, ax);
  m = Math.max(m, must);
  const lb = -0.0858 + 0.0085 * Math.pow(smoothstep(0.006, 0.0245, ax), 1.3);
  // lips stay bare, with a soft margin so the beard edge follows their outline
  const lips = smoothstep(ub + 0.0018, ub - 0.0004, yc) * smoothstep(lb - 0.002, lb + 0.0002, yc) * smoothstep(0.0305, 0.0262, ax);
  return m * (1 - lips) * smoothstep(1.62, 1.5, alpha);
}

// Skin colour multiplier for a head vertex (lips, flush, nostrils, stubble...)
function faceTint(x, yc, alpha, H, look) {
  const ax = Math.abs(x), front = smoothstep(1.3, 0.9, alpha);
  const blot = (fbm(x * 55 + 5, yc * 55 + 5, 3, 7, 0) - 0.5) * 0.07;
  let r = 1 + blot * 0.5, g = 1 + blot, b = 1 + blot;
  const cheek = gss(ax - 0.041, 0.016) * gss(yc + 0.03, 0.015) * front;
  const nose = gss(x, 0.011) * gss(yc + 0.034, 0.011) * front;
  const red = cheek * 0.8 + nose * 0.7;
  g -= 0.075 * red; b -= 0.085 * red;
  const eyeA = gss(ax - H.eyeX, 0.016) * gss(yc - H.eyeY, 0.011) * front;
  r -= 0.025 * eyeA; g -= 0.04 * eyeA; b -= 0.025 * eyeA;
  const ycEye = yc; yc = lowY(yc);
  const ub = -0.0648 - 0.0013 * gss(x, 0.0032) - 0.0075 * Math.pow(smoothstep(0.007, 0.026, ax), 1.5);
  const lb = -0.0858 + 0.0085 * Math.pow(smoothstep(0.006, 0.0245, ax), 1.3);
  let lip = yc > -0.0752 ? smoothstep(ub + 0.0009, ub - 0.0009, yc) * (1 - smoothstep(0.0245, 0.0275, ax))
    : smoothstep(lb - 0.001, lb + 0.001, yc) * (1 - smoothstep(0.022, 0.026, ax));
  lip *= front;
  r *= 1 - 0.1 * lip; g *= 1 - 0.36 * lip; b *= 1 - 0.34 * lip;
  const ml = gss(yc + 0.0752, 0.0011) * (1 - smoothstep(0.02, 0.028, ax)) * front;
  r *= 1 - 0.5 * ml; g *= 1 - 0.6 * ml; b *= 1 - 0.6 * ml;
  const yNos = 0.006 + (-0.0545 - 0.006) * H.noseL * 0.8;
  const nos = gss(ax - 0.0072 * H.noseW, 0.0034) * gss(ycEye - yNos, 0.0021) * front;
  r *= 1 - 0.6 * nos; g *= 1 - 0.65 * nos; b *= 1 - 0.65 * nos;
  if (look.facial === 'stubble' || look.facial === 'beard') {
    const m = beardMask(x, ycEye, alpha) * (look.facial === 'beard' ? 0.5 : 0.32);
    r *= 1 - m; g *= 1 - m * 0.97; b *= 1 - m * 0.9;
  }
  return [clamp(r, 0, 1.2), clamp(g, 0, 1.2), clamp(b, 0, 1.2)];
}

// Hairline height (yc) at azimuth alpha; for a bob the sides/back end at the hair's lower edge
function hairlineAt(alpha, H, style) {
  let yh = linInterp(H.female ? HL_F : HL_M, alpha);
  if (!H.female) yh += 0.012 * H.recede * gss(alpha - 0.62, 0.25) + 0.006 * H.recede * gss(alpha, 0.4);
  if (style === 'bob') yh = lerp(yh, -0.088, smoothstep(1.05, 1.35, alpha));
  return yh;
}
// Hair thickness above the scalp by style
function hairThick(yc, alpha, H, style) {
  if (style === 'bob') {
    const sideW = smoothstep(1.05, 1.35, alpha);
    return 0.008 + 0.004 * smoothstep(0.06, 0.1, yc) + 0.02 * sideW * smoothstep(0.02, -0.08, yc) + 0.006 * sideW * smoothstep(0.06, 0.0, yc);
  }
  if (style === 'buzz') return 0.0013;
  if (style === 'crop') return 0.0035 + 0.0085 * smoothstep(0.03, 0.1, yc) + 0.003 * gss(alpha, 0.5) * smoothstep(0.05, 0.08, yc);
  if (style === 'ponytail' || style === 'bun') return 0.0038 + 0.0014 * smoothstep(0.04, 0.1, yc);
  return 0.0034 + 0.0036 * smoothstep(0.03, 0.09, yc) + 0.0022 * gss(alpha, 0.45) * smoothstep(0.05, 0.08, yc);
}
// Head surface point and outward normal at azimuth phi and height y (head-local)
function headSurf(phi, y, H) {
  const S = headSection(y, H), p = headPt(phi, S, H, false), e = 0.0012, da = 0.01;
  const tu = headPt(phi, headSection(y + e, H), H, false).sub(headPt(phi, headSection(y - e, H), H, false));
  const tp = headPt(phi + da, S, H, false).sub(headPt(phi - da, S, H, false));
  const n = new V3().crossVectors(tp, tu);
  if (n.lengthSq() < 1e-16) n.set(p.x, p.y + 0.01, p.z + 0.004);
  n.normalize();
  if (n.x * p.x + n.y * (p.y + 0.01) + n.z * (p.z + 0.004) < 0) n.negate();
  return { p, n };
}

// --------------------------------------------------------------- textures
function anatomyTextures() {
  if (ANAT.tex) return ANAT.tex;
  const T = ANAT.tex = {};
  { // skin pores + fine lines (tile = 2.5 cm)
    const N = 256, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      h[y * N + x] = fbm(u * 6, v * 6, 3, 201, 6) * 0.45 + fbm(u * 24, v * 24, 2, 209, 24) * 0.12
        + 0.022 * Math.sin((u + v) * 64 + fbm(u * 8, v * 8, 2, 203, 8) * 9) + 0.016 * Math.sin((u - v) * 46 + fbm(u * 8, v * 8, 2, 205, 8) * 9);
    }
    for (let i = 0; i < 1500; i++) {
      const cx = rand(0, N), cy = rand(0, N), r = rand(0.9, 2.1), dep = rand(0.15, 0.45);
      for (let yy = -4; yy <= 4; yy++) for (let xx = -4; xx <= 4; xx++) {
        const px = ((Math.round(cx) + xx) % N + N) % N, py = ((Math.round(cy) + yy) % N + N) % N;
        const d2 = (xx + Math.round(cx) - cx) ** 2 + (yy + Math.round(cy) - cy) ** 2;
        h[py * N + px] -= dep * Math.exp(-d2 / (r * r));
      }
    }
    T.skinNormal = texFrom(heightToNormal(h, N, N, 1.6), false);
    T.skinNormal.repeat.set(40, 40);
  }
  { // hair strands along v
    const N = 256, h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      h[y * N + x] = valueNoise(u * 96, v * 3 + fbm(u * 6, v * 2, 2, 211, 6) * 2, 213, 96) * 0.7 + valueNoise(u * 190, v * 6, 215, 190) * 0.3;
    }
    T.hairNormal = texFrom(heightToNormal(h, N, N, 3.2), false);
    T.hairNormal.repeat.set(30, 30);
  }
  { // eyebrow hairs (u along the brow, v across)
    const { c, ctx } = makeCanvas(256, 64);
    ctx.clearRect(0, 0, 256, 64); ctx.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
      const u = Math.pow(Math.random(), 0.85), v = rand(0.12, 0.88);
      if (Math.random() > 1 - 0.55 * u && Math.abs(v - 0.5) > 0.25) continue;
      const ang = lerp(1.25, 0.15, Math.pow(u, 0.7)) + rand(-0.15, 0.15), len = rand(9, 17) * (1 - 0.35 * u);
      const x0 = u * 248 + 4, y0 = 64 - v * 64;
      ctx.strokeStyle = `rgba(255,255,255,${rand(0.55, 0.95)})`; ctx.lineWidth = rand(0.9, 1.6);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + Math.cos(ang) * len * 0.6, y0 - Math.sin(ang) * len * 0.6 - 1.5, x0 + Math.cos(ang) * len, y0 - Math.sin(ang) * len * 0.8); ctx.stroke();
    }
    T.brow = new THREE.CanvasTexture(c); T.brow.colorSpace = THREE.SRGBColorSpace; T.brow.anisotropy = 4;
  }
  { // eyelashes (u along the lid, v base -> tip)
    const { c, ctx } = makeCanvas(256, 32);
    ctx.clearRect(0, 0, 256, 32); ctx.lineCap = 'round';
    for (let i = 0; i < 150; i++) {
      const x0 = rand(4, 252), len = rand(18, 30) * (0.55 + 0.45 * Math.sin(Math.PI * x0 / 256));
      ctx.strokeStyle = `rgba(255,255,255,${rand(0.7, 1)})`; ctx.lineWidth = rand(1, 1.8);
      ctx.beginPath(); ctx.moveTo(x0, 32); ctx.quadraticCurveTo(x0 + rand(-3, 3), 32 - len * 0.6, x0 + rand(-5, 5), 32 - len); ctx.stroke();
    }
    T.lash = new THREE.CanvasTexture(c); T.lash.colorSpace = THREE.SRGBColorSpace;
  }
  return T;
}

// Eyeball texture: v runs from the front pole (pupil) to the back of the eye
function irisTexture(hex) {
  if (ANAT.irisTex[hex]) return ANAT.irisTex[hex];
  const W = 256, Hh = 512, n = parseInt(hex.slice(1), 16);
  const ir = (n >> 16) & 255, ig = (n >> 8) & 255, ib = n & 255;
  const c = pixelCanvas(W, Hh, (x, y, col) => {
    const th = (y + 0.5) / Hh * Math.PI, u = x / W;
    const pupil = 0.15 + 0.006 * Math.sin(u * Math.PI * 12);
    if (th < pupil) { col[0] = 6; col[1] = 6; col[2] = 7; return; }
    if (th < 0.47) {
      const t = (th - pupil) / (0.47 - pupil);
      const fib = valueNoise(u * 120, th * 22, 301, 120) * 0.6 + valueNoise(u * 46, th * 9, 303, 46) * 0.4;
      let k = 0.5 + 0.75 * fib + 0.28 * gss(t - 0.28, 0.1) - 0.25 * gss(t, 0.08);
      k *= lerp(1, 0.32, smoothstep(0.8, 1, t));
      const fleck = 0.3 * (1 - smoothstep(0, 0.4, t)) * fib;
      col[0] = clamp(ir * k + (175 - ir) * fleck, 0, 255); col[1] = clamp(ig * k + (135 - ig) * fleck, 0, 255); col[2] = clamp(ib * k + (70 - ib) * fleck, 0, 255);
      return;
    }
    let r = 226, g = 219, b = 210;
    const limb = 1 - smoothstep(0.47, 0.56, th);
    r -= 60 * limb; g -= 60 * limb; b -= 55 * limb;
    if (th > 0.7) {
      const vsl = Math.max(0, valueNoise(u * 40, th * 10, 307, 40) - 0.62) * 2.2 * smoothstep(0.7, 1.3, th);
      r = lerp(r, 205, vsl); g = lerp(g, 120, vsl); b = lerp(b, 112, vsl);
      const pink = smoothstep(1.0, 1.6, th) * 0.25; g -= 30 * pink; b -= 25 * pink;
    }
    col[0] = r; col[1] = g; col[2] = b;
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping;
  return (ANAT.irisTex[hex] = t);
}

// --------------------------------------------------------------- materials
function makeSkinMaterial(color) {
  const T = anatomyTextures();
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.52, metalness: 0, vertexColors: true, ior: 1.4, specularIntensity: 0.55,
    normalMap: T.skinNormal, normalScale: new THREE.Vector2(0.3, 0.3),
    sheen: 0.2, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.86, 0.72, 0.66), clearcoat: 0.05, clearcoatRoughness: 0.45,
  });
  { // ACES tone mapping pushes mid-tone skin towards orange; pre-compensate saturation
    const hsl = {}; m.color.getHSL(hsl); m.color.setHSL(hsl.h, hsl.s * 0.78, hsl.l);
  }
  m.onBeforeCompile = (sh) => {
    // subsurface approximation: per-channel wrapped diffuse lets red light bleed past the terminator
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
      `float sNL = dot( geometryNormal, directLight.direction );
	vec3 sW = vec3( 0.5, 0.21, 0.13 );
	vec3 sIrr = clamp( ( vec3( sNL ) + sW ) / ( 1.0 + sW ), 0.0, 1.0 );
	sIrr = mix( sIrr, sIrr * sIrr * ( 3.0 - 2.0 * sIrr ), 0.4 );
	reflectedLight.directDiffuse += sIrr * directLight.color * BRDF_Lambert( material.diffuseColor );`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk);
  };
  m.customProgramCacheKey = () => 'kl-skin-sss-1';
  return m;
}
function makeHairMaterial(hex) {
  const T = anatomyTextures(), c = new THREE.Color(hex);
  return new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.5, metalness: 0, normalMap: T.hairNormal, normalScale: new THREE.Vector2(0.75, 0.75), specularIntensity: 0.6,
    sheen: 1, sheenRoughness: 0.32, sheenColor: c.clone().lerp(new THREE.Color(1, 0.95, 0.85), 0.35), side: THREE.DoubleSide,
  });
}

// --------------------------------------------------------------- geometry
function gridNormals(P, wrap, hint) {
  const nr = P.length, nc = P[0].length, N = [], t1 = new V3(), t2 = new V3();
  for (let i = 0; i < nr; i++) {
    const row = [];
    for (let j = 0; j < nc; j++) {
      const jp = wrap ? (j + 1) % nc : Math.min(nc - 1, j + 1), jm = wrap ? (j - 1 + nc) % nc : Math.max(0, j - 1);
      t1.subVectors(P[i][jp], P[i][jm]); t2.subVectors(P[Math.min(nr - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
      const n = new V3().crossVectors(t1, t2), h = hint(i, j, P[i][j]);
      if (n.lengthSq() < 1e-16) n.copy(h); else n.normalize();
      if (n.dot(h) < 0) n.negate();
      row.push(n);
    }
    N.push(row);
  }
  return N;
}

function headYSamples(H) {
  const ys = [], top = 0.118;
  for (let i = 0; i < 14; i++) ys.push(0.026 + (top - 0.026) * Math.cos(i / 14 * Math.PI / 2));
  let y = 0.026;
  while (y > -0.1262) { ys.push(y); y -= y > 0.012 ? 0.0045 : y > -0.036 ? 0.0024 : y > -0.096 ? 0.0016 : 0.0024; }
  ys.push(-0.1262);
  return ys.map(v => v < 0 ? v * H.len : v);
}

// Builds head skin, ears, hair and facial hair into the body mesh builder.
function buildHead(B, H, look, bwHead, bwChest) {
  const O = ANAT.O, R = 100;
  const ys = headYSamples(H);
  const phis = []; for (let j = 0; j < R; j++) { const u = -1 + 2 * j / R; phis.push(Math.PI * u * (0.32 + 0.68 * u * u)); }
  const rowsS = ys.map(y => headSection(y, H));
  const L = rowsS.map(S => phis.map(phi => headPt(phi, S, H, false)));      // head-local points
  const center = new V3(0, -0.01, 0);
  const hint = (i, j, p) => new V3(p.x - center.x, p.y - center.y, p.z - center.z).normalize();
  const N = gridNormals(L, true, hint);
  { // where the head tucks into the neck, keep the neck-facing normals so the shading has no seam
    let iRef = 0; for (let i = 0; i < rowsS.length; i++) if (rowsS[i].yc >= -0.1) iRef = i;
    for (let i = iRef + 1; i < L.length; i++) for (let j = 0; j < R; j++) {
      const f = smoothstep(0.35, -0.1, Math.cos(phis[j]));
      if (f > 0) N[i][j] = N[i][j].clone().lerp(N[iRef][j], f).normalize();
    }
  }
  const info = L.map((row, i) => row.map(p => ({ yc: rowsS[i].yc, alpha: Math.atan2(Math.abs(p.x), p.z) })));
  // skin; behind the jaw the lowest rows share the neck's head/chest blend so they bend together
  const hb = bwHead[0][0], cb = bwChest[0][0];
  const bwAt = (j, p) => {
    const f = smoothstep(0.35, -0.1, Math.cos(phis[j])), t = smoothstep(1.49, 1.585, p.y), wh = lerp(1, t, f);
    return wh > 0.999 ? bwHead : [[hb, wh], [cb, 1 - wh]];
  };
  const Pb = L.map(row => row.map(p => p.clone().add(O)));
  B.surf(Pb, { wrap: true, mat: 'skin', bw: (i, j, p) => bwAt(j, p), normals: N, color: (i, j) => faceTint(L[i][j].x, info[i][j].yc, info[i][j].alpha, H, look) });
  // ears
  for (const side of [1, -1]) buildEar(B, H, side, bwHead);
  const style = look.hairStyle || 'none';
  const hhint = (i, j, p) => new V3(p.x - O.x, p.y - O.y - center.y, p.z - O.z).normalize();
  // scalp hair: rows run from the exact hairline of each column up to the crown, so the edge is smooth
  if (style !== 'none') {
    const ytop = 0.1172, bob = style === 'bob', NV = 30;
    const HP = [];
    const cols = phis.map(phi => {
      let a = Math.atan2(Math.abs(headSurf(phi, 0.03, H).p.x), headSurf(phi, 0.03, H).p.z), yh = hairlineAt(a, H, style);
      const q = headSurf(phi, yh < 0 ? yh * H.len : yh, H).p; a = Math.atan2(Math.abs(q.x), q.z); yh = hairlineAt(a, H, style);
      return { phi, a, yh, rRef: Math.hypot(headSurf(phi, -0.01 * H.len, H).p.x, headSurf(phi, -0.01 * H.len, H).p.z + 0.006) };
    });
    const offs = [-0.0015, 0, 0.0022, 0.0055, 0.0095];
    for (let r = 0; r < offs.length + NV; r++) {
      const row = [];
      for (const c of cols) {
        let yc, tuck = r === 0;
        if (r < offs.length) yc = c.yh + Math.max(0, offs[r]);
        else { const t = (r - offs.length + 1) / NV; yc = lerp(c.yh + 0.014, ytop, Math.sin(t * PI / 2)); }
        yc = Math.min(yc, ytop);
        const sw = bob ? smoothstep(1.05, 1.35, c.a) : 0;
        const ramp = lerp(smoothstep(0, 0.011, yc - c.yh), 1, sw);
        let T = tuck ? -0.0015 : lerp(0.0004, hairThick(yc, c.a, H, style), ramp);
        if (bob && !tuck) T = Math.max(T, 0.024 * smoothstep(0.046, 0.026, Math.abs(yc - EAR.y + 0.006)) * smoothstep(0.5, 0.3, Math.abs(c.a - 1.75)));
        const sf = headSurf(c.phi, yc < 0 ? yc * H.len : yc, H), p = sf.p.clone().addScaledVector(sf.n, T);
        if (bob && !tuck && yc < 0.0) { // hair hangs straight instead of hugging the jaw
          const rr = Math.hypot(p.x, p.z + 0.006), want = c.rRef + 0.008 * sw + 0.012 * sw * smoothstep(0, -0.08, yc);
          if (rr < want) { const k = lerp(1, want / rr, smoothstep(0.0, -0.03, yc) * sw); p.x *= k; p.z = (p.z + 0.006) * k - 0.006; }
        }
        row.push(p.add(O));
      }
      HP.push(row);
    }
    const top = headSurf(0, ytop, H).p; const pole = new V3(0, ytop + hairThick(ytop, 0, H, style) + 0.0005, top.z).add(O);
    HP.push(cols.map(() => pole.clone()));
    B.surf(HP, { wrap: true, mat: 'hair', bw: (i, j, p) => bwAt(j, p), hint: hhint });
  }
  // beard shell (full resolution on the face grid)
  if (look.facial === 'beard') {
    const rows = []; for (let i = 0; i < L.length; i++) if (rowsS[i].yc < 0.01) rows.push(i);
    const HP = rows.map(i => L[i].map((p, j) => {
      const T = lerp(-0.003, 0.0034, beardMask(p.x, info[i][j].yc, info[i][j].alpha));
      return p.clone().addScaledVector(N[i][j], T).add(O);
    }));
    B.surf(HP, { wrap: true, mat: 'hair', bw: bwHead, hint: hhint });
  }
  if (style === 'ponytail') {
    const path = [], ra = [], rb = [];
    const back = headSection(0.0, H).Bk;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      path.push(new V3(0, lerp(0.004, -0.165, t), -back - 0.006 - 0.02 * Math.sin(t * PI * 0.7) + 0.012 * t).add(O));
      const r = (i === 0 ? 0.0095 : lerp(0.016, 0.006, Math.pow(t, 1.3))) * (i === 12 ? 0.4 : 1);
      ra.push(r * 1.1); rb.push(r);
    }
    path.push(path[path.length - 1].clone().add(new V3(0, -0.004, 0.001))); ra.push(0.0005); rb.push(0.0005);
    path.unshift(path[0].clone().add(new V3(0, 0, 0.012))); ra.unshift(0.007); rb.unshift(0.007);
    const rr = pathRings(path, ra, rb, 14, new V3(1, 0, 0), 2);
    B.grid(rr.map((r, i) => ({ pts: r.pts, c: r.c, bw: i < 5 ? bwHead : [[bwHead[0][0], 0.5], [bwChest[0][0], 0.5]], mat: 'hair' })), 'arc');
  } else if (style === 'bun') {
    const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position;
    const back = headSection(0.05, H).Bk;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.08 * (fbm(x * 2 + 3, y * 2 + z, 2, 221, 0) - 0.5);
      p.setXYZ(i, O.x + x * 0.03 * k, O.y + 0.05 + y * 0.025 * k, O.z - back + 0.004 + z * 0.026 * k - 0.012);
    }
    g.computeVertexNormals();
    B.addGeometry(g, 'hair', bwHead);
  }
}

function buildEar(B, H, side, bw) {
  const O = ANAT.O, NT = 30, NR = 16;
  const yE = EAR.y * H.len, S = headSection(yE, H);
  const base = new V3(side * (S.A - 0.0035), yE, EAR.z).add(O);
  const tilt = 0.26, flare = 0.34;
  const U = new V3(0, Math.cos(tilt), -Math.sin(tilt)), W = new V3(0, -Math.sin(tilt), -Math.cos(tilt)), N0 = new V3(side, 0, 0);
  const Wf = W.clone().multiplyScalar(Math.cos(flare)).addScaledVector(N0, Math.sin(flare));
  const Nf = N0.clone().multiplyScalar(Math.cos(flare)).addScaledVector(W, -Math.sin(flare));
  const hf = (rho, t) => {
    const ff = 1 - 0.65 * gss(angleWrap(t - 1.5 * PI), 0.75), lf = gss(angleWrap(t - PI), 0.55);
    const r = Math.min(rho, 1);
    let n = 0.0012 + 0.0115 * ff * Math.pow(smoothstep(0.35, 0.98, r), 1.4);
    n += 0.0055 * gss(r - 0.62, 0.11) * (1 - lf) * ff * smoothstep(-0.2, 0.5, Math.cos(t - 1.1));
    n -= 0.0025 * gss(r - 0.84, 0.06) * (1 - lf) * ff;
    n += 0.003 * lf * smoothstep(0.3, 0.9, r);
    n += 0.0052 * gss(r - 0.6, 0.12) * gss(angleWrap(t - 1.62 * PI), 0.32);       // tragus
    if (rho > 1) n = n * Math.cos(Math.min(1, (rho - 1) / 0.45) * PI * 0.58) - 0.004 * smoothstep(1.2, 1.45, rho);
    return n;
  };
  const P = [], HN = [];
  for (let i = 0; i < NR; i++) {
    const rho = i / (NR - 1) * 1.45, row = [], hrow = [];
    for (let j = 0; j < NT; j++) {
      const t = j / NT * PI * 2;
      const sb = Math.sin(t) > 0;
      let ow = (sb ? 0.0175 : 0.0115) * (1 - 0.3 * gss(angleWrap(t - PI), 0.5)), ou = Math.cos(t) > 0 ? 0.0315 : 0.03;
      const pr = rho <= 1 ? rho : 1 + 0.06 * Math.sin((rho - 1) / 0.45 * PI) - 0.25 * smoothstep(1.15, 1.45, rho);
      const w = Math.sin(t) * ow * pr, u = Math.cos(t) * ou * pr;
      const p = base.clone().addScaledVector(Wf, w * H.len).addScaledVector(U, u * H.len).addScaledVector(Nf, hf(rho, t));
      row.push(p);
      const radial = Wf.clone().multiplyScalar(Math.sin(t)).addScaledVector(U, Math.cos(t));
      hrow.push(Nf.clone().multiplyScalar(1.25 - rho).addScaledVector(radial, Math.max(0, rho - 0.85) * 2).normalize());
    }
    P.push(row); HN.push(hrow);
  }
  B.surf(P, { wrap: true, mat: 'skin', bw, hint: (i, j) => HN[i][j], color: (i) => { const r = i / (NR - 1) * 1.45, k = r < 0.45 ? lerp(0.62, 1, r / 0.45) : 1; return [k * 1.0, k * 0.9, k * 0.88]; } });
}

// Eyes, lids with lashes, brows - rigid pieces that follow the head bone
function buildFaceAttach(attach, H, look, s, local, skinMat) {
  const T = anatomyTextures(), O = ANAT.O;
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: irisTexture(look.iris), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 });
  const lashMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.hair || '#1a1410').multiplyScalar(0.35), roughness: 0.75, map: T.lash, alphaTest: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const browMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(look.hair || '#2a1d14').multiplyScalar(0.85), map: T.brow, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
  const re = 0.0125, eyes = [], lids = [];
  for (const side of [1, -1]) {
    const ex = side * H.eyeX, ey = H.eyeY < 0 ? H.eyeY * H.len : H.eyeY;
    const zE = headFront(ex, ey, H, true).z - 0.0045 - re;
    const pos = local(O.x + ex, O.y + ey, O.z + zE);
    const eg = new THREE.SphereGeometry(re * s, 36, 28); eg.rotateX(PI / 2);
    const eye = new THREE.Mesh(eg, eyeMat); eye.position.copy(pos); eye.scale.set(1.06, 1, 1);
    const lid = new THREE.Mesh(buildLidGeometry(re * s, side, s), [skinMat, lashMat]);
    lid.position.copy(pos); lid.scale.set(1.06, 1, 1); lid.morphTargetInfluences = [0];
    attach.add(eye, lid); eyes.push(eye); lids.push(lid);
    attach.add(new THREE.Mesh(buildBrowGeometry(H, side, local), browMat));
  }
  return { eyes, lids };
}

function buildLidGeometry(re, side, s) {
  const NA = 26, NE = 9, aMax = 1.62;
  const cosk = (a, p) => Math.pow(Math.max(0, Math.cos(a * 1.07)), p);
  const eU = (a) => 0.37 * cosk(a, 0.6) + 0.05 * a * side, eL = (a) => -0.33 * cosk(a, 0.75) + 0.05 * a * side;
  const pt = (a, e, r) => [r * Math.cos(e) * Math.sin(a), r * Math.sin(e), r * Math.cos(e) * Math.cos(a)];
  const pos = [], posC = [], uv = [], col = [], idx0 = [], idx1 = [];
  const grid = (closedFn, openFn, sign, radii, pink) => {
    const start = pos.length / 3;
    for (let r = 0; r <= NE; r++) for (let k = 0; k <= NA; k++) {
      const a = -aMax + 2 * aMax * k / NA, f = Math.pow(r / NE, 1.3);
      const rad = re * (r === 0 ? radii[0] : r === 1 ? radii[1] : radii[2]);
      const m0 = openFn(a), m1 = closedFn(a), end = sign * 1.75;
      pos.push(...pt(a, lerp(m0, end, f), rad)); posC.push(...pt(a, lerp(m1, end, f), rad));
      uv.push(a * re, f * re * 2);
      const kk = r === 0 ? pink : 0.93; col.push(kk === pink ? 1.0 : 0.95, kk === pink ? 0.76 : 0.9, kk === pink ? 0.74 : 0.9);
    }
    for (let r = 0; r < NE; r++) for (let k = 0; k < NA; k++) {
      const a = start + r * (NA + 1) + k, b = a + 1, c = a + NA + 1, d = c + 1;
      idx0.push(a, b, c, b, d, c);
    }
    return start;
  };
  grid((a) => eL(a) + 0.02, eU, 1, [1.02, 1.1, 1.14], 1);
  grid(eL, eL, -1, [1.02, 1.08, 1.1], 1);
  // upper lashes
  const NL = 18, ls = pos.length / 3;
  for (let r = 0; r <= 1; r++) for (let k = 0; k <= NL; k++) {
    const a = -1.15 + 2.3 * k / NL;
    for (const [arr, m] of [[pos, eU(a)], [posC, eL(a) + 0.02]]) {
      const b = pt(a, m + 0.035, re * 1.1), bl = Math.hypot(b[0], b[1], b[2]);
      const nx = b[0] / bl, ny = b[1] / bl, nz = b[2] / bl, L = 0.0048 * s * (0.55 + 0.45 * Math.cos(a));
      const open = arr === pos;
      arr.push(b[0] + r * (nx * L * 0.6), b[1] + r * ((open ? 0.28 : -0.2) * L + ny * L * 0.35), b[2] + r * (nz * L * 0.85 + 0.25 * L));
    }
    uv.push(k / NL, r); col.push(1, 1, 1);
  }
  for (let k = 0; k < NL; k++) { const a = ls + k, b = a + 1, c = a + NL + 1, d = c + 1; idx1.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // orient lid triangles outward (away from the eye centre)
  const P = g.attributes.position, A = new V3(), Bv = new V3(), C = new V3(), n = new V3();
  for (let i = 0; i < idx0.length; i += 3) {
    A.fromBufferAttribute(P, idx0[i]); Bv.fromBufferAttribute(P, idx0[i + 1]); C.fromBufferAttribute(P, idx0[i + 2]);
    n.crossVectors(Bv.clone().sub(A), C.clone().sub(A));
    if (n.lengthSq() > 0 && n.dot(A.clone().add(Bv).add(C)) < 0) { const t = idx0[i + 1]; idx0[i + 1] = idx0[i + 2]; idx0[i + 2] = t; }
  }
  g.setIndex([...idx0, ...idx1]);
  g.addGroup(0, idx0.length, 0); g.addGroup(idx0.length, idx1.length, 1);
  g.computeVertexNormals();
  const gc = g.clone(); gc.setAttribute('position', new THREE.Float32BufferAttribute(posC, 3)); gc.computeVertexNormals();
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(posC.map((v, i) => v - pos[i]), 3)];
  g.morphAttributes.normal = [new THREE.Float32BufferAttribute(Array.from(gc.attributes.normal.array).map((v, i) => v - g.attributes.normal.array[i]), 3)];
  g.morphTargetsRelative = true;
  gc.dispose();
  return g;
}

function buildBrowGeometry(H, side, local) {
  const O = ANAT.O, NB = 16, pos = [], uv = [], idx = [];
  for (let r = 0; r <= 2; r++) for (let k = 0; k <= NB; k++) {
    const t = k / NB, x = 0.011 + 0.049 * t;
    let yc, hb;
    if (H.female) { yc = 0.0235 + 0.0068 * Math.sin(PI * Math.pow(t, 0.8)) - 0.002 * t; hb = lerp(0.0031, 0.0011, t); }
    else { yc = 0.0205 + 0.0036 * Math.sin(PI * Math.min(1, t * 1.15)) - 0.0035 * t; hb = lerp(0.0046, 0.0017, Math.pow(t, 1.1)); }
    const y = yc + (r - 1) * hb;
    const p = headFront(side * x, y, H, false);
    p.z += 0.0009;
    const q = local(O.x + p.x, O.y + p.y, O.z + p.z);
    pos.push(q.x, q.y, q.z); uv.push(t, r / 2);
  }
  for (let r = 0; r < 2; r++) for (let k = 0; k < NB; k++) {
    const a = r * (NB + 1) + k, b = a + 1, c = a + NB + 1, d = c + 1;
    if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
