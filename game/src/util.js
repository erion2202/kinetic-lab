'use strict';
// ---------------------------------------------------------------------------
// Shared helpers and global game state
// ---------------------------------------------------------------------------
const V3 = THREE.Vector3;
const Q4 = THREE.Quaternion;
const CV3 = CANNON.Vec3;
const CQ = CANNON.Quaternion;

// Collision groups
const GROUP = { STATIC: 1, PROP: 2, HUMAN: 4, PLAYER: 8, BALLOON: 16 };
const MASK_SOLID = GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.BALLOON;

// The global game object. Filled by main.js and the subsystems.
const G = {
  state: 'loading',
  time: 0,          // simulated time (s)
  realTime: 0,
  timeScale: 1,
  physicsFrozen: false,
  gravityOn: true,
  humans: [],
  props: [],
  ropes: [],
  stickers: [],     // lances, charges attached to things
  pins: [],
  projectiles: [],
  balloons: [],
  tracked: [],      // bodies that are rendered with interpolation
  undo: [],
  machines: [],
  buttons: [],
  settings: null,
  alpha: 1,
};

// Math.random gives the same numbers for the same seed while fn runs (so a person looks the same on every computer)
function withSeed(seed, fn) { const R = Math.random; let s = (seed >>> 0) || 1; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = R; } }
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function damp(cur, target, lambda, dt) { return lerp(cur, target, 1 - Math.exp(-lambda * dt)); }
function angleWrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

function toC(v, out) { out = out || new CV3(); out.set(v.x, v.y, v.z); return out; }
function toT(v, out) { out = out || new V3(); out.set(v.x, v.y, v.z); return out; }
function cqToT(q, out) { out = out || new Q4(); out.set(q.x, q.y, q.z, q.w); return out; }
function tqToC(q, out) { out = out || new CQ(); out.set(q.x, q.y, q.z, q.w); return out; }

// Rotation error (axis * angle) that takes quaternion qCur to qDes, written to out (CANNON.Vec3)
function quatError(qd, qc, out) {
  // qe = qd * conj(qc)
  const ax = qd.x, ay = qd.y, az = qd.z, aw = qd.w;
  const bx = -qc.x, by = -qc.y, bz = -qc.z, bw = qc.w;
  let w = aw * bw - ax * bx - ay * by - az * bz;
  let x = aw * bx + ax * bw + ay * bz - az * by;
  let y = aw * by - ax * bz + ay * bw + az * bx;
  let z = aw * bz + ax * by - ay * bx + az * bw;
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const s = Math.sqrt(x * x + y * y + z * z);
  if (s < 1e-9) { out.set(0, 0, 0); return out; }
  const ang = 2 * Math.atan2(s, w);
  const k = ang / s;
  out.set(x * k, y * k, z * k);
  return out;
}

// q = a * b for cannon quaternions (no allocation)
function qmul(a, b, out) {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w, bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.x = aw * bx + ax * bw + ay * bz - az * by;
  out.y = aw * by - ax * bz + ay * bw + az * bx;
  out.z = aw * bz + ax * by - ay * bx + az * bw;
  out.w = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

function yawQuat(yaw, out) { out = out || new CQ(); out.setFromAxisAngle(new CV3(0, 1, 0), yaw); return out; }

// Deterministic-ish hash noise for procedural textures
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + (seed || 0) * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}
// Neighbouring pixels mostly fall into the same grid cell, so the last cell of each seed is remembered.
const _vn = { x: new Float64Array(64).fill(NaN), y: new Float64Array(64), s: new Float64Array(64).fill(NaN), w: new Float64Array(64), v: new Float64Array(256) };
function valueNoise(x, y, seed, wrap) {
  const xi = Math.floor(x), yi = Math.floor(y), w = wrap || 1e9, k = seed & 63, o = k * 4, C = _vn, V = C.v;
  if (C.x[k] !== xi || C.y[k] !== yi || C.s[k] !== seed || C.w[k] !== w) {
    const x0 = ((xi % w) + w) % w, x1 = (((xi + 1) % w) + w) % w, y0 = ((yi % w) + w) % w, y1 = (((yi + 1) % w) + w) % w;
    V[o] = hash2(x0, y0, seed); V[o + 1] = hash2(x1, y0, seed); V[o + 2] = hash2(x0, y1, seed); V[o + 3] = hash2(x1, y1, seed); C.x[k] = xi; C.y[k] = yi; C.s[k] = seed; C.w[k] = w;
  }
  const xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = V[o], c = V[o + 2], p = a + (V[o + 1] - a) * u, q = c + (V[o + 3] - c) * u;
  return p + (q - p) * v;
}
function fbm(x, y, oct, seed, wrap) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * valueNoise(x * f, y * f, seed + i * 17, wrap ? wrap * f : 0); n += a; a *= 0.5; f *= 2; }
  return s / n;
}

function fmt(n, d) { return n.toFixed(d === undefined ? 1 : d); }

// Simple event-free undo stack
function pushUndo(label, fn) { G.undo.push({ label, fn }); if (G.undo.length > 200) G.undo.shift(); }
