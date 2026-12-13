'use strict';
// ---------------------------------------------------------------------------
// Building kit shared by props, weapons, machines and worlds:
// rounded shapes, merging, extra procedural textures, flying debris, motors.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------- shapes
function kMesh(geo, m, x, y, z, rx, ry, rz) { const o = new THREE.Mesh(geo, m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); return o; }
// box with rounded edges (full sizes, r = edge radius)
function kBox(w, h, d, r, m, x, y, z, rx, ry, rz) {
  r = Math.min(r, w * 0.49, h * 0.49, d * 0.49); const a = w / 2 - r, b = h / 2 - r, c = Math.min(r, a, b) * 0.9, s = new THREE.Shape();
  s.moveTo(-a + c, -b); s.lineTo(a - c, -b); s.quadraticCurveTo(a, -b, a, -b + c); s.lineTo(a, b - c); s.quadraticCurveTo(a, b, a - c, b); s.lineTo(-a + c, b); s.quadraticCurveTo(-a, b, -a, b - c); s.lineTo(-a, -b + c); s.quadraticCurveTo(-a, -b, -a + c, -b);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 3 }); g.translate(0, 0, -(d / 2 - r));
  return kMesh(g, m, x, y, z, rx, ry, rz);
}
// cylinder between radii, along Y
function kCyl(r0, r1, len, m, x, y, z, rx, ry, rz, seg, open) { return kMesh(new THREE.CylinderGeometry(r0, r1, len, seg || 24, 1, !!open), m, x, y, z, rx, ry, rz); }
// side profile [[forward, up], ...] given a thickness across; forward becomes -Z, up +Y
function kProf(pts, w, m, bev, holes, smooth) {
  const path = (P, q) => { q.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) { const p = P[i]; if (p.length === 4) q.quadraticCurveTo(p[2], p[3], p[0], p[1]); else q.lineTo(p[0], p[1]); } q.closePath(); return q; };
  const s = path(pts, new THREE.Shape()), b = bev === undefined ? 0.002 : bev; for (const h of holes || []) s.holes.push(path(h, new THREE.Path()));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelOffset: -b * 0.8, bevelSegments: smooth || 2, curveSegments: 8 });
  g.translate(0, 0, -(w / 2 - b)); g.rotateY(Math.PI / 2); return new THREE.Mesh(g, m);
}
function kLathe(pts, m, seg, x, y, z) { return kMesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 28), m, x, y, z); }
function kTorus(R, r, m, x, y, z, rx, ry, rz, a, b) { return kMesh(new THREE.TorusGeometry(R, r, a || 12, b || 32), m, x, y, z, rx, ry, rz); }
// tube through points
function kTube(pts, r, m, seg, rad, closed) { return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), !!closed, 'centripetal'), seg || 24, r, rad || 8, !!closed), m); }

// Merge a group of meshes into one geometry with a material group per material.
function kBake(root) {
  root.updateMatrixWorld(true); const by = new Map(), inv = root.matrixWorld.clone().invert();
  root.traverse(o => { if (o.isMesh) { const m = o.material; if (!by.has(m)) by.set(m, []); by.get(m).push(o); } });
  let nv = 0, ni = 0; for (const l of by.values()) for (const o of l) { nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), g = new THREE.BufferGeometry(), mats = [], M = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new V3(); let vo = 0, io = 0;
  for (const [m, l] of by) {
    const st = io; for (const o of l) {
      const G0 = o.geometry, p = G0.attributes.position, n = G0.attributes.normal, u = G0.attributes.uv; M.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(M); const flip = M.determinant() < 0;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z; v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z; if (u) { U[(vo + i) * 2] = u.getX(i); U[(vo + i) * 2 + 1] = u.getY(i); } }
      const c = G0.index ? G0.index.count : p.count, at = k => (G0.index ? G0.index.getX(k) : k) + vo;
      for (let k = 0; k < c; k += 3) { I[io++] = at(k); I[io++] = at(flip ? k + 2 : k + 1); I[io++] = at(flip ? k + 1 : k + 2); }
      vo += p.count;
    }
    g.addGroup(st, io - st, mats.length); mats.push(m);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
  return { geo: g, mats };
}
// Same, remembered per key, returned as a ready mesh
const _kCache = new Map();
function kModel(key, build) { let b = _kCache.get(key); if (!b) _kCache.set(key, b = kBake(build())); const m = new THREE.Mesh(b.geo, b.mats.length === 1 ? b.mats[0] : b.mats); m.castShadow = m.receiveShadow = true; return m; }
function kGroup(...l) { const g = new THREE.Group(); for (const o of l) if (o) g.add(o); return g; }

// ---------------------------------------------------------------- textures, made the first time they are needed
const KT = {
  _: {},
  get(name) { return this._[name] || (this._[name] = this.make[name]()); },
  std(name, o) { const k = 'mat:' + name + (o ? JSON.stringify(o) : ''); if (this._[k]) return this._[k]; const t = this.get(name); return this._[k] = new THREE.MeshStandardMaterial(Object.assign({ map: t.map, normalMap: t.normal || null, roughnessMap: t.rough || null, roughness: t.r === undefined ? 1 : t.r, metalness: 0 }, o || {})); },
  // colour function gets (x, y, out) and returns the height
  pix(W, H, strength, fn, extra) { const h = new Float32Array(W * H), c = pixelCanvas(W, H, (x, y, col) => { h[y * W + x] = fn(x, y, col); }); if (extra) extra(c.getContext('2d'), h); return { map: texFrom(c, true), normal: strength ? texFrom(heightToNormal(h, W, H, strength), false) : null, h }; },
  make: {
    // planed wood with grain and a few knots: 1 m
    wood() { const N = 512, kn = []; for (let i = 0; i < 5; i++) kn.push([rand(40, N - 40), rand(20, N - 20), rand(6, 12)]);
      return KT.pix(N, N, 1.6, (x, y, c) => { let d = 0; for (const k of kn) d += Math.exp(-(((x - k[0]) / (k[2] * 4)) ** 2 + ((y - k[1]) / (k[2] * 1.5)) ** 2)) * 16; const w = fbm(x / 140, y / 18, 4, 301, 0) * 9 + d, g = Math.pow(0.5 + 0.5 * Math.sin(w * 5.5 + y * 0.09), 1.6), f = valueNoise(x / 26, y / 1.3, 305, 0), v = 0.7 + g * 0.22 + f * 0.16 - Math.min(0.35, d * 0.02); c[0] = 186 * v; c[1] = 136 * v; c[2] = 88 * v; return 0.5 + g * 0.2 + f * 0.25; }); },
    // dark varnished wood
    walnut() { const N = 512; return KT.pix(N, N, 1.2, (x, y, c) => { const w = fbm(x / 160, y / 20, 4, 311, 0) * 10, g = 0.5 + 0.5 * Math.sin(w * 5 + y * 0.07), f = valueNoise(x / 30, y / 1.2, 315, 0), v = 0.6 + g * 0.35 + f * 0.2; c[0] = 92 * v; c[1] = 56 * v; c[2] = 34 * v; return 0.5 + g * 0.2 + f * 0.2; }); },
    // worn painted / bare metal: 1 m
    metal() { const N = 512; return KT.pix(N, N, 0.8, (x, y, c) => { const n = fbm(x / 60, y / 60, 4, 321, 0), s = hash2(x >> 2, y, 322) > 0.994 ? 24 : 0, v = 206 + n * 46 + s - (fbm(x / 22, y / 22, 3, 325, 0) > 0.7 ? 22 : 0); c[0] = c[1] = c[2] = Math.min(255, v); return n * 0.4 + (s ? -0.3 : 0); }); },
    rust() { const N = 512; return KT.pix(N, N, 2, (x, y, c) => { const n = fbm(x / 46, y / 46, 5, 331, 11.13), m = fbm(x / 9, y / 9, 3, 335, 0), k = smoothstep(0.4, 0.62, n); c[0] = lerp(96, 138, m) * lerp(1, 0.95, k); c[1] = lerp(98, 70, k) * (0.75 + 0.4 * m); c[2] = lerp(102, 40, k) * (0.75 + 0.35 * m); return k * 0.5 + m * 0.5; }); },
    // asphalt: 4 m
    asphalt() { const N = 1024; return KT.pix(N, N, 2.4, (x, y, c) => { const g = hash2(x, y, 341), g2 = valueNoise(x / 2.1, y / 2.1, 342, 0), n = fbm(x / 150, y / 150, 4, 345, 6.83), v = 50 + g * 16 + g2 * 24 + (n - 0.5) * 34; c[0] = v; c[1] = v * 1.005; c[2] = v * 1.03; return g * 0.35 + g2 * 0.65; },
      (q, h) => { q.lineCap = 'round'; for (let i = 0; i < 9; i++) { let x = rand(0, N), y = rand(0, N), a = rand(0, 6.28); for (const [w, s] of [[5, 'rgba(22,22,24,0.35)'], [2, 'rgba(12,12,13,0.8)']]) { let px = x, py = y, b = a; q.strokeStyle = s; q.lineWidth = w; q.beginPath(); q.moveTo(px, py); const R = i * 13; for (let k = 0; k < 26; k++) { b += (hash2(k, R, 7) - 0.5) * 1.1; px += Math.cos(b) * 11; py += Math.sin(b) * 11; q.lineTo(px, py); } q.stroke(); } } for (let i = 0; i < 5; i++) { const g = q.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, 'rgba(14,14,16,0.5)'); g.addColorStop(1, 'rgba(14,14,16,0)'); q.save(); q.translate(rand(0, N), rand(0, N)); q.scale(rand(20, 60), rand(16, 40)); q.fillStyle = g; q.fillRect(-1, -1, 2, 2); q.restore(); } }); },
    // pavement slabs 0.5 m: 2 m
    paving() { const N = 1024, s = 256, sh = []; for (let i = 0; i < 16; i++) sh.push(rand(-14, 12)); return KT.pix(N, N, 3, (x, y, c) => { const tx = Math.floor(x / s), ty = Math.floor(y / s), lx = x % s, ly = y % s, e = Math.min(lx, ly, s - 1 - lx, s - 1 - ly), n = fbm(x / 60, y / 60, 4, 351, 17.07), g = hash2(x, y, 352); if (e < 5) { const v = 66 + n * 20; c[0] = v; c[1] = v; c[2] = v * 0.96; return 0.1; } const v = 150 + sh[ty * 4 + tx] + (n - 0.5) * 34 + (g - 0.5) * 16 - (e < 9 ? 14 : 0); c[0] = v; c[1] = v * 0.985; c[2] = v * 0.95; return 0.75 + g * 0.1 + Math.min(1, (e - 5) / 5) * 0.2; },
      q => { for (let i = 0; i < 26; i++) { q.fillStyle = `rgba(40,38,36,${rand(0.15, 0.5)})`; q.beginPath(); q.ellipse(rand(0, N), rand(0, N), rand(3, 9), rand(3, 8), 0, 0, 7); q.fill(); } }); },
    // bricks 0.25 x 0.08 m: 2 m
    brick() { const N = 1024, bw = 128, bh = 41; return KT.pix(N, N, 3, (x, y, c) => { const r = Math.floor(y / bh), ox = x + (r % 2) * bw / 2, i = Math.floor(ox / bw) % 8, lx = ox % bw, ly = y % bh, e = Math.min(lx, ly, bw - 1 - lx, bh - 1 - ly), n = fbm(x / 14, y / 14, 3, 361, 0), t = hash2(i, r, 362); if (e < 3.5) { const v = 150 + n * 40; c[0] = v; c[1] = v * 0.97; c[2] = v * 0.9; return 0.15; } const k = 0.72 + t * 0.34 + (n - 0.5) * 0.3; c[0] = 158 * k; c[1] = (74 + t * 16) * k; c[2] = 56 * k; return 0.7 + n * 0.25; }); },
    plaster() { const N = 512; return KT.pix(N, N, 1.4, (x, y, c) => { const n = fbm(x / 30, y / 30, 5, 371, 17.07), v = 222 + (n - 0.5) * 40 + hash2(x, y, 372) * 8; c[0] = c[1] = c[2] = Math.min(255, v); return n; }); },
    // large dressed stone blocks 1 x 0.5 m: 2 m
    stone() { const N = 1024, w = 512, h = 256, sh = []; for (let i = 0; i < 8; i++) sh.push(rand(-10, 10)); return KT.pix(N, N, 2.6, (x, y, c) => { const r = Math.floor(y / h), ox = x + (r % 2) * w / 2, i = Math.floor(ox / w) % 2, lx = ox % w, ly = y % h, e = Math.min(lx, ly, w - 1 - lx, h - 1 - ly), n = fbm(x / 70, y / 70, 5, 381, 14.63), m = fbm(x / 9, y / 9, 3, 385, 0); if (e < 4) { c[0] = 118; c[1] = 110; c[2] = 98; return 0.2; } const v = 198 + sh[r * 2 + i] + (n - 0.5) * 60 + (m - 0.5) * 22; c[0] = v; c[1] = v * 0.955; c[2] = v * 0.87; return 0.6 + n * 0.3 + m * 0.2; }); },
    grass() { const N = 1024; return KT.pix(N, N, 2.2, (x, y, c) => { const n = fbm(x / 110, y / 110, 4, 391, 9.31), f = valueNoise(x / 1.6, y / 4.2, 392, 0), g = valueNoise(x / 3.4, y / 1.5, 393, 0), b = Math.max(f, g), v = 0.45 + b * 0.75 + (n - 0.5) * 0.5; c[0] = (70 + n * 34) * v; c[1] = (104 + n * 14) * v; c[2] = 40 * v; return b; }); },
    // cluster of leaves with transparency
    leaves() { const N = 512, { c, ctx } = makeCanvas(N); ctx.clearRect(0, 0, N, N); for (let i = 0; i < 520; i++) { const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * N * 0.45, x = N / 2 + Math.cos(a) * r, y = N / 2 + Math.sin(a) * r * 0.94, l = rand(13, 25), k = 0.55 + 0.6 * Math.random() - r / N * 0.2, h = rand(0, 1); ctx.save(); ctx.translate(x, y); ctx.rotate(rand(0, 6.28)); ctx.fillStyle = `rgb(${(58 + h * 44) * k | 0},${(96 + h * 26) * k | 0},${30 * k | 0})`; ctx.beginPath(); ctx.moveTo(-l / 2, 0); ctx.quadraticCurveTo(0, -l * 0.42, l / 2, 0); ctx.quadraticCurveTo(0, l * 0.42, -l / 2, 0); ctx.fill(); ctx.strokeStyle = `rgba(200,220,140,${0.16 * k})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-l / 2, 0); ctx.lineTo(l / 2, 0); ctx.stroke(); ctx.restore(); } { const im = ctx.getImageData(0, 0, N, N), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 52; d[i + 1] = 78; d[i + 2] = 26; d[i + 3] = 1; } ctx.putImageData(im, 0, 0); } const t = texFrom(c, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return { map: t }; },
    bark() { const N = 256; return KT.pix(N, N, 4, (x, y, c) => { const n = fbm(x / 9, y / 60, 4, 401, 0), v = 0.4 + n * 0.8; c[0] = 104 * v; c[1] = 84 * v; c[2] = 62 * v; return n; }); },
    // four window bays by four floors (3.2 m each): 12.8 m. Glass is smooth, so it mirrors the sky.
    facade() {
      const N = 1024, s = 256, h = new Float32Array(N * N), { c, ctx } = makeCanvas(N), R = makeCanvas(N), r = R.ctx; ctx.fillStyle = '#e6e2da'; ctx.fillRect(0, 0, N, N); r.fillStyle = '#e8e8e8'; r.fillRect(0, 0, N, N);
      { const im = ctx.getImageData(0, 0, N, N), d = im.data; for (let i = 0; i < N * N; i++) { const x = i % N, y = i / N | 0, n = fbm(x / 60, y / 60, 4, 411, 17.07), dirt = Math.max(0, fbm(x / 9, y / 130, 3, 415, 0) - 0.52) * 70, v = (n - 0.5) * 22 - dirt; d[i * 4] += v; d[i * 4 + 1] += v; d[i * 4 + 2] += v * 0.95; } ctx.putImageData(im, 0, 0); }
      const x0 = 74, w = 108, y0 = 52, hh = 148; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const X = i * s + x0, Y = j * s + y0; ctx.fillStyle = '#f4f1ea'; ctx.fillRect(X - 9, Y - 9, w + 18, hh + 18); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(X - 1, Y - 1, w + 2, 5);
        const g = ctx.createLinearGradient(0, Y, 0, Y + hh), dk = rand(0.6, 1.1); g.addColorStop(0, `rgb(${40 * dk | 0},${48 * dk | 0},${56 * dk | 0})`); g.addColorStop(1, `rgb(${20 * dk | 0},${24 * dk | 0},${28 * dk | 0})`); ctx.fillStyle = g; ctx.fillRect(X, Y, w, hh); r.fillStyle = '#101010'; r.fillRect(X, Y, w, hh);
        const k = Math.random(); if (k < 0.4) { ctx.fillStyle = `rgba(${215 + rand(-20, 20) | 0},${208 + rand(-20, 20) | 0},${190 + rand(-20, 20) | 0},0.55)`; const cw = w * rand(0.16, 0.3); ctx.fillRect(X, Y, cw, hh); ctx.fillRect(X + w - cw, Y, cw, hh); for (let q = 0; q < 8; q++) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(X + q * cw / 8, Y, 2, hh); ctx.fillRect(X + w - cw + q * cw / 8, Y, 2, hh); } } else if (k < 0.65) { const bh = hh * rand(0.2, 0.75); ctx.fillStyle = 'rgba(222,216,202,0.6)'; ctx.fillRect(X, Y, w, bh); ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let q = 0; q < bh; q += 7) ctx.fillRect(X, Y + q, w, 2); }
        ctx.fillStyle = '#efebe3'; r.fillStyle = '#909090'; for (const q of [[X, Y, 6, hh], [X + w - 6, Y, 6, hh], [X, Y, w, 6], [X, Y + hh - 6, w, 6], [X + w / 2 - 3, Y, 6, hh], [X, Y + hh * 0.34, w, 5]]) { ctx.fillRect(...q); r.fillRect(...q); }
        for (let y = Y - 9; y < Y + hh + 9; y++) for (let x = X - 9; x < X + w + 9; x++) { const inn = x >= X && x < X + w && y >= Y && y < Y + hh, fr = inn && (x < X + 6 || x >= X + w - 6 || y < Y + 6 || y >= Y + hh - 6 || Math.abs(x - X - w / 2) < 3 || Math.abs(y - Y - hh * 0.34 - 2) < 3); h[y * N + x] = inn ? (fr ? 0.5 : 0.1) : 1.4; }
      }
      for (let i = 0; i < N * N; i++) if (!h[i]) h[i] = 0.9;
      return { map: texFrom(c, true), rough: texFrom(R.c, false), normal: texFrom(heightToNormal(h, N, N, 2.2), false) };
    },
    // rubber tread
    tread() { const W = 256, H = 64; return KT.pix(W, H, 5, (x, y, c) => { const d = Math.abs(y - H / 2), g = (x + d * 0.8) % 16 < 4 && d > 6 || Math.abs(d - 9) < 1.6; const v = g ? 14 : 34 + hash2(x, y, 421) * 8; c[0] = c[1] = c[2] = v; return g ? 0 : 1; }); },
    // knurled / stippled grip
    stipple() { const N = 128; return KT.pix(N, N, 3, (x, y, c) => { const g = (Math.sin(x * 0.78) * Math.sin(y * 0.78)) * 0.5 + 0.5, v = 26 + g * 12; c[0] = c[1] = c[2] = v; return g; }); },
  },
};

// ---------------------------------------------------------------- flying pieces of broken things
const Debris = {
  list: [], MAX: 260, kinds: null,
  init() {
    const box = new THREE.BoxGeometry(1, 1, 1), sh = [];
    for (let k = 0; k < 4; k++) { const g = new THREE.IcosahedronGeometry(0.6, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = hash2(Math.round(p.getX(i) * 50) + k * 99, Math.round(p.getY(i) * 50) + Math.round(p.getZ(i) * 50) * 7, 5); p.setXYZ(i, p.getX(i) * (0.6 + h * 0.8), p.getY(i) * (0.6 + h * 0.8), p.getZ(i) * (0.6 + h * 0.8)); } g.computeVertexNormals(); sh.push(g); }
    const case_ = new THREE.CylinderGeometry(0.5, 0.5, 1, 10); case_.rotateX(Math.PI / 2);
    const std = o => new THREE.MeshStandardMaterial(o), wood = KT.std('wood', { roughness: 0.8 });
    this.kinds = {
      wood: { g: [box], m: [wood, wood], s: () => [rand(0.12, 0.5), rand(0.014, 0.022), rand(0.03, 0.09)], snd: 'wood' },
      card: { g: [box], m: [std({ color: 0xa8845a, roughness: 0.95 })], s: () => [rand(0.08, 0.25), 0.005, rand(0.06, 0.2)], snd: 'cardboard' },
      glass: { g: sh, m: [new THREE.MeshPhysicalMaterial({ color: 0x9fc8b4, roughness: 0.06, transparent: true, opacity: 0.45, depthWrite: false })], s: () => [rand(0.01, 0.06), rand(0.003, 0.006), rand(0.01, 0.05)], snd: 'glass' },
      metal: { g: [box].concat(sh), m: [std({ color: 0x70767c, roughness: 0.45, metalness: 0.8 }), std({ color: 0x3b3f44, roughness: 0.5, metalness: 0.8 })], s: () => [rand(0.03, 0.16), rand(0.006, 0.014), rand(0.03, 0.1)], snd: 'metal' },
      stone: { g: sh, m: [std({ color: 0x9a968c, roughness: 0.95 })], s: () => { const q = rand(0.02, 0.11); return [q, q * rand(0.6, 1), q]; }, snd: 'concrete' },
      ceramic: { g: sh, m: [std({ color: 0xf1f1ee, roughness: 0.25 })], s: () => { const q = rand(0.02, 0.1); return [q, q * rand(0.2, 0.5), q]; }, snd: 'glass' },
      melon: { g: sh, m: [std({ color: 0xc4182a, roughness: 0.35 }), std({ color: 0xd62a3a, roughness: 0.35 }), std({ color: 0x2f6b25, roughness: 0.5 })], s: () => { const q = rand(0.02, 0.09); return [q, q * rand(0.4, 0.9), q]; }, snd: 'body' },
      plastic: { g: [box].concat(sh), m: [std({ color: 0xd8cf9a, roughness: 0.5 }), std({ color: 0x22262a, roughness: 0.5 })], s: () => [rand(0.03, 0.13), rand(0.008, 0.03), rand(0.02, 0.09)], snd: 'cardboard' },
      foam: { g: sh, m: [std({ color: 0xd9cfae, roughness: 1 }), std({ color: 0x7a3b34, roughness: 0.95 })], s: () => { const q = rand(0.03, 0.12); return [q, q * 0.7, q]; }, snd: null },
      brass: { g: [case_], m: [std({ color: 0xc9973f, roughness: 0.25, metalness: 1 })], s: () => [0.0095, 0.0095, 0.022], snd: null },
      shell: { g: [case_], m: [std({ color: 0xa81e1a, roughness: 0.45 })], s: () => [0.02, 0.02, 0.062], snd: null },
    };
  },
  piece(kind, p, v, scale) {
    if (!this.kinds) this.init(); const K = this.kinds[kind] || this.kinds.metal; if (this.list.length >= this.MAX) this.drop(this.list[0]);
    const m = new THREE.Mesh(pick(K.g), pick(K.m)), s = K.s(), k = scale || 1; m.scale.set(s[0] * k, s[1] * k, s[2] * k); m.position.copy(p); m.quaternion.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); m.castShadow = s[0] * k > 0.05; m.receiveShadow = true; G.scene.add(m);
    const d = { m, v: v.clone(), w: new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), wr: rand(6, 22), t: 0, rest: false, life: kind === 'brass' || kind === 'shell' ? 9 : rand(16, 26), K, b: 0, small: s[0] * k < 0.06 }; this.list.push(d); return d;
  },
  burst(kind, p, n, r, sp, dir, scale) { const v = new V3(); for (let i = 0; i < n; i++) { FX.randDir(dir || new V3(0, 0.5, 0), 1, v).multiplyScalar(rand(0.3, 1) * (sp || 4)); this.piece(kind, new V3(p.x + rand(-r, r), p.y + rand(-r, r), p.z + rand(-r, r)), v, scale); } },
  drop(d) { G.scene.remove(d.m); const i = this.list.indexOf(d); if (i >= 0) this.list.splice(i, 1); },
  _q: new Q4(), _a: new V3(), _b: new V3(),
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i]; d.t += dt; if (d.t > d.life) { const k = 1 - (d.t - d.life) / 0.6; if (k <= 0) { this.drop(d); continue; } d.m.scale.multiplyScalar(Math.max(0.5, k)); }
      if (d.rest) continue; const p = d.m.position; if (G.gravityOn) d.v.y -= 9.81 * dt; const n = this._a.copy(p).addScaledVector(d.v, dt);
      if (d.v.y < 0.5 || d.b === 0) { // only look for surfaces while it can land
        const h = Phys.raycast(p, this._b.copy(n).addScaledVector(d.v, 0.004).add({ x: 0, y: -0.012, z: 0 }), GROUP.STATIC);
        if (h) {
          const vn = d.v.dot(h.normal); d.v.addScaledVector(h.normal, -1.32 * vn).multiplyScalar(0.62); d.wr *= 0.6; d.b++; p.copy(h.point).addScaledVector(h.normal, 0.012);
          if (d.K.snd && d.b < 3 && vn < -1.5 && Math.random() < 0.25) SFX.impact(p, 0.12, d.K.snd);
          if ((d.v.length() < 0.45 && h.normal.y > 0.6) || d.b > 9) { d.rest = true; const u = new V3(0, 1, 0).applyQuaternion(d.m.quaternion); if (u.y < 0) u.negate(), d.m.rotateX(Math.PI); this._q.setFromUnitVectors(u, h.normal); d.m.quaternion.premultiply(this._q); }
          continue;
        }
      }
      p.copy(n); d.m.quaternion.premultiply(this._q.setFromAxisAngle(d.w, d.wr * dt)); if (p.y < -12) this.drop(d);
    }
  },
  clear() { for (const d of this.list) G.scene.remove(d.m); this.list.length = 0; },
};

// ---------------------------------------------------------------- continuous machine sound
class Motor {
  constructor(pos, o) { this.pos = pos; this.o = Object.assign({ f: 55, wave: 'sawtooth', lp: 500, noise: 0.5, nf: 900, gain: 0.35 }, o || {}); this.k = 0; this.n = null; Motor.all.add(this); }
  // k: 0 silent .. 1 full speed
  set(k, load) {
    this.k = k; const c = SFX.ctx; if (k < 0.02 || !c) { this.stop(); return; }
    if (!this.n) { const d = SFX.out(this.pos, 0.0001, 0.35), a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), ga = c.createGain(), s = SFX.noiseSrc(1), nf = c.createBiquadFilter(), gn = c.createGain(); a.type = this.o.wave; b.type = 'square'; f.type = 'lowpass'; f.frequency.value = this.o.lp; ga.gain.value = 0.5; nf.type = 'bandpass'; nf.Q.value = 0.8; gn.gain.value = this.o.noise; a.connect(f); b.connect(f); f.connect(ga); ga.connect(d); s.connect(nf); nf.connect(gn); gn.connect(d); a.start(); b.start(); s.start(); this.n = { d, a, b, f, s, nf }; }
    const t = c.currentTime, q = this.n, fr = this.o.f * (0.35 + 0.65 * k) * (1 - 0.18 * (load || 0)); q.a.frequency.setTargetAtTime(fr, t, 0.06); q.b.frequency.setTargetAtTime(fr * 0.503, t, 0.06); q.nf.frequency.setTargetAtTime(this.o.nf * (0.4 + 0.6 * k), t, 0.08); q.f.frequency.setTargetAtTime(this.o.lp * (0.5 + 0.5 * k) * (1 + (load || 0)), t, 0.05); q.d.gain.setTargetAtTime(this.o.gain * Math.min(1, k * 1.4) * Motor.vol, t, 0.05);
  }
  stop() { const q = this.n; if (!q) return; this.n = null; const t = SFX.ctx.currentTime; q.d.gain.setTargetAtTime(0.0001, t, 0.06); for (const s of [q.a, q.b, q.s]) s.stop(t + 0.5); setTimeout(() => { try { q.d.disconnect(); } catch (e) { /* already gone */ } }, 800); }
  static hush() { for (const m of Motor.all) m.stop(); }
}
Motor.all = new Set(); Motor.vol = 1;
