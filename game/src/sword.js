'use strict';
// ---------------------------------------------------------------------------
// Sword (tool B): a katana held in both hands.
// - Click: a precise slash through whatever is under the crosshair. It follows
//   the mouse if it is moving, otherwise strokes alternate left and right.
// - Hold and release: a full-power swing through everything in its arc.
// - E: overhead chop, straight down.
// The blade is modelled after real ones: 71 cm, curved, a ridge line, a groove
// along the back, a temper line on the edge and a separate point. The grip is
// ray skin under crossed silk bands; the iron guard is cut through.
// The cutting itself is in slice.js, the hands are in hands.js.
// The other melee weapons (weapons.js) use the same handling with their own
// model, poses, tempo and reach; blunt ones strike instead of cutting.
// ---------------------------------------------------------------------------
const SWORD_L = 0.71; // blade length from the guard
const swCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const swTex = (c, srgb, rep) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = G.maxAniso || 4; return t; };

// ---- blade surface: u runs along the blade, v from the edge (0) over the ridge (0.64) to the back (1)
function swordSteel() {
  const W = 2048, H = 256, cc = swCanvas(W, H), cr = swCanvas(W, H), a = cc.getContext('2d'), b = cr.getContext('2d'), Y = v => H * (1 - v);
  a.fillStyle = '#c9cdd0'; a.fillRect(0, 0, W, H); b.fillStyle = '#3c3c3c'; b.fillRect(0, 0, W, H);
  // forged grain (folded steel) on the flat below the ridge
  for (let i = 0; i < 1500; i++) {
    const x = rand(-60, W), y = rand(Y(0.64), H), l = rand(30, 190), d = Math.random() < 0.5, o = rand(0.03, 0.11);
    for (const [c, col] of [[a, d ? `rgba(88,96,104,${o})` : `rgba(255,255,255,${o})`], [b, d ? `rgba(150,150,150,${o * 1.6})` : `rgba(10,10,10,${o * 1.4})`]]) { c.strokeStyle = col; c.lineWidth = rand(0.6, 1.8); c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * 0.3, y + rand(-5, 5), x + l * 0.65, y + rand(-5, 5), x + l, y + rand(-4, 4)); c.stroke(); }
  }
  // temper line: irregular rounded waves; everything below it is hard, frosted and lighter
  const bumps = []; for (let x = -20; x < W + 40;) { const w = rand(22, 62); bumps.push([x, w, rand(9, 25)]); x += w * rand(0.75, 1.05); }
  const line = x => { let h = 34 + 7 * Math.sin(x * 0.006 + 1) + 4 * Math.sin(x * 0.019); let m = 0; for (const [c, w, t] of bumps) { const q = (x - c) / (w * 0.62); if (q > -1 && q < 1) m = Math.max(m, t * Math.pow(1 - q * q, 0.6)); } return H - Math.min(h + m, H * 0.42); };
  const ys = []; for (let x = 0; x <= W; x += 2) ys.push(line(x));
  const below = (c, o, f) => { c.beginPath(); c.moveTo(0, H); ys.forEach((y, i) => c.lineTo(i * 2, y + o)); c.lineTo(W, H); c.closePath(); c.fillStyle = f; c.fill(); };
  for (let i = 0; i < 7; i++) { below(a, -5 + i * 1.6, 'rgba(246,248,249,0.16)'); below(b, -5 + i * 1.6, 'rgba(142,142,142,0.2)'); }
  a.lineWidth = 1.4; a.strokeStyle = 'rgba(255,255,255,0.8)'; a.beginPath(); ys.forEach((y, i) => i ? a.lineTo(i * 2, y) : a.moveTo(0, y)); a.stroke();
  for (let i = 0; i < 5200; i++) { const x = rand(0, W), y = ys[Math.min(ys.length - 1, Math.round(x / 2))] + Math.abs(rand(-1, 1) + rand(-1, 1)) * 9 - 5; a.fillStyle = `rgba(255,255,255,${rand(0.15, 0.6)})`; a.fillRect(x, y, rand(0.6, 1.7), rand(0.6, 1.5)); } // bright crystals
  // polished strip at the very edge
  a.fillStyle = 'rgba(255,255,255,0.75)'; a.fillRect(0, H - 4, W, 4); b.fillStyle = '#1d1d1d'; b.fillRect(0, H - 4, W, 4);
  // above the ridge: burnished like a mirror, with the finest lines along the blade
  a.fillStyle = '#aeb4b9'; a.fillRect(0, 0, W, Y(0.645)); b.fillStyle = '#191919'; b.fillRect(0, 0, W, Y(0.645));
  for (let i = 0; i < 260; i++) { const x = rand(-200, W), y = rand(0, Y(0.65)), l = rand(120, 700); a.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '60,66,72'},${rand(0.03, 0.1)})`; b.strokeStyle = `rgba(120,120,120,${rand(0.04, 0.16)})`; for (const c of [a, b]) { c.lineWidth = rand(0.5, 1.2); c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y + rand(-0.8, 0.8)); c.stroke(); } }
  // the point: polished across, with a crisp line where it begins
  const xp = W * 0.945; b.fillStyle = 'rgba(96,96,96,0.8)'; b.fillRect(xp, 0, W - xp, H); a.fillStyle = 'rgba(232,236,238,0.5)'; a.fillRect(xp, 0, W - xp, H); a.fillStyle = 'rgba(255,255,255,0.85)'; a.fillRect(xp - 1, Y(0.64), 2.5, H);
  // a few hairline scratches from use
  for (let i = 0; i < 26; i++) { const x = rand(0, W), y = rand(Y(0.6), H - 8), l = rand(8, 46); a.strokeStyle = `rgba(255,255,255,${rand(0.15, 0.4)})`; a.lineWidth = 0.7; a.beginPath(); a.moveTo(x, y); a.lineTo(x + l, y + rand(-14, 14)); a.stroke(); }
  return new THREE.MeshStandardMaterial({ map: swTex(cc, true), roughnessMap: swTex(cr), roughness: 1, metalness: 1, envMapIntensity: 1.9, side: THREE.DoubleSide });
}

// ---- wet blood on the steel: a mask that is uncovered bit by bit, so it spreads in splashes and runs instead of fading in
function swordBlood() {
  const W = 1024, H = 128, c = swCanvas(W, H), q = c.getContext('2d'); q.fillStyle = '#101010'; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'lighter';
  const blob = (x, y, rx, ry, o) => { q.save(); q.translate(x, y); q.scale(rx, ry); const g = q.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(255,255,255,${o})`); g.addColorStop(0.55, `rgba(255,255,255,${o * 0.6})`); g.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = g; q.fillRect(-1, -1, 2, 2); q.restore(); };
  for (let i = 0; i < 70; i++) { const x = W * clamp(0.64 + (rand(-1, 1) + rand(-1, 1)) * 0.26, 0.03, 0.99); blob(x, rand(H * 0.2, H), rand(18, 95), rand(8, 30), rand(0.1, 0.34)); }
  for (let i = 0; i < 46; i++) { const x = W * rand(0.22, 0.98), y = rand(H * 0.1, H * 0.7), l = rand(20, 90); for (let k = 0; k < 12; k++) blob(x + l * k / 12, y + k * rand(1.5, 4), 7, 3.2, 0.14); } // runs towards the point and edge
  for (let i = 0; i < 320; i++) blob(rand(W * 0.1, W), rand(0, H), rand(1.5, 7), rand(1.2, 4), rand(0.2, 0.7));
  const t = swTex(c), M = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.2, 0.005, 0.005), alphaMap: t, bumpMap: t, bumpScale: 1.4, transparent: true, roughness: 0.16, clearcoat: 0.7, clearcoatRoughness: 0.06, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const u = M.userData.u = { level: { value: 0 }, dry: { value: 0 } };
  M.onBeforeCompile = s => { s.uniforms.uLevel = u.level; s.uniforms.uDry = u.dry;
    s.fragmentShader = 'uniform float uLevel, uDry;\n' + s.fragmentShader.replace('#include <alphamap_fragment>', `float bm = texture2D( alphaMap, vAlphaMapUv ).g, th = 1.0 - uLevel, cov = smoothstep( th, th + 0.09, bm ), deep = smoothstep( th, th + 0.5, bm );
      diffuseColor.a *= cov * mix( 0.82, 1.0, deep ); diffuseColor.rgb *= mix( mix( 1.5, 0.45, deep ), 0.35, uDry );`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.6, uDry );'); };
  M.customProgramCacheKey = () => 'kl-sword-blood'; return M;
}

// ---- blade along -Z from the guard, edge towards -Y, back +Y
function swordSect(u) {
  const tip = clamp((u - 0.945) / 0.055, 0, 1), tp = Math.sqrt(Math.max(0, 1 - tip * tip)), w = lerp(0.031, 0.0225, u), th = lerp(0.0035, 0.0025, u), cy = -0.068 * u * (1 - u) + 0.0051 * (2 * u - 1), back = cy + w * 0.46, edge = back - w * (0.02 + 0.98 * tp), k = 0.15 + 0.85 * tp;
  return { z: -u * SWORD_L, edge, back, rid: lerp(edge, back, 0.66), th: th * k, bt: th * 0.8 * k };
}
function swordBlade(grow) {
  const n = 110, pos = [], nor = [], uv = [], ix = [], o = grow || 0, at = i => 1 - Math.pow(1 - i / n, 1.35);
  const groove = (t, u) => { const q = (t - 0.5) / 0.29, e = u > 0.82 ? 1 - ((u - 0.82) / 0.022) ** 2 : 1, d = 1 - q * q; return d > 0 && e > 0 ? 0.00135 * Math.pow(d * e, 0.4) : 0; };
  const FACETS = [
    { t: [0, 0.12, 0.28, 0.46, 0.64, 0.82, 1], v: t => t * 0.64, p: (s, t) => [s.th * t * (1.24 - 0.24 * t), lerp(s.edge, s.rid, t)] },
    { t: [0, 0.1, 0.2, 0.213, 0.23, 0.27, 0.35, 0.5, 0.65, 0.73, 0.77, 0.787, 0.8, 0.9, 1], v: t => 0.65 + t * 0.32, p: (s, t, u) => [lerp(s.th, s.bt, t) - groove(t, u), lerp(s.rid, s.back, t)] },
    { t: [0, 1], v: () => 0.985, p: (s, t) => [s.bt * (1 - t), s.back + 0.0009 * t] },
  ];
  const A = new V3(), B = new V3(), C = new V3(), D = new V3(), E = new V3();
  for (const sx of [1, -1]) for (const f of FACETS) {
    const P = (t, u, out) => { const s = swordSect(u), q = f.p(s, t, u); return out.set(sx * q[0], q[1], s.z); }, b = pos.length / 3, m = f.t.length;
    for (let i = 0; i <= n; i++) { const u = at(i); for (const t of f.t) {
      P(t, u, A); const t0 = Math.max(0, t - 0.012), t1 = Math.min(1, t + 0.012), u0 = Math.max(0, u - 0.002), u1 = Math.min(0.9985, u + 0.002); P(t1, Math.min(u, 0.998), B).sub(P(t0, Math.min(u, 0.998), C)); P(t, u1, D).sub(P(t, Math.min(u0, u1 - 0.001), E)); B.cross(D).normalize(); if (B.x * sx < 0 || (f.v(0) > 0.98 && B.y < 0)) B.negate();
      pos.push(A.x + B.x * o, A.y + B.y * o, A.z); nor.push(B.x, B.y, B.z); uv.push(u, f.v(t)); } }
    for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const q = b + i * m + k; if (sx > 0) ix.push(q, q + m, q + 1, q + 1, q + m, q + m + 1); else ix.push(q, q + 1, q + m, q + 1, q + m + 1, q + m); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}

// ---- grip: ray skin and crossed, pinched silk bands as real relief
const GRIP = { z0: 0.026, len: 0.232, a: 0.0118, b: 0.0163, d: 0.0187, w: 0.0093, h: 0.0015 };
function swordGrip() {
  const { len, d, w, h } = GRIP, g25 = p => 0.25 * Math.tanh(2.2 * p) / Math.tanh(2.2 * PI / 2);
  const waist = z => 1 - 0.07 * Math.sin(z / len * PI); // slightly slimmer in the middle
  const col = ph => { // everything that only depends on the angle
    const s = Math.cos(ph) >= 0 ? 0 : 1, p = s ? angleWrap(ph - PI) : angleWrap(ph), sl = d * 0.25 * 2.2 / (Math.cosh(2.2 * p) ** 2) / Math.tanh(2.2 * PI / 2) / GRIP.b, pin = Math.exp(-((p / 0.36) ** 2)); // pinch: the bands are folded where they cross
    return { base: s * 0.5, g: g25(p), cos: 1 / Math.hypot(1, sl), w: w * (1 - 0.24 * pin), h: h * (1 + 0.45 * pin), s };
  };
  const band = (c, x) => { const n = Math.round(x), t = (x - n) * d * c.cos, q = Math.abs(t) / (c.w / 2); return q < 1 ? { n, t, q, y: Math.sqrt(1 - q ** 4) } : null; };
  const field = (c, z) => { // -> height above the wood, which band is on top
    const A = band(c, z / d - c.base - c.g), B = band(c, z / d - c.base + c.g); if (!A && !B) return { y: 0, k: null };
    if (A && B) { const top = (A.n + c.s) % 2 === 0 ? A : B, low = top === A ? B : A, u = top.y * c.h + low.y * h * 0.75, l = low.y * h; return top.q < 0.97 || u > l ? { y: u, k: top, o: 1 } : { y: l, k: low, o: 0 }; }
    const k = A || B; return { y: k.y * c.h, k, o: 1 };
  };
  // relief
  const nt = 84, nz = 420, pos = [], uv = [], ix = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nt; i++) { const ph = i / nt * PI * 2, z = j / nz * len, r = field(col(ph), z).y, k = waist(z), cx = Math.cos(ph), cy = Math.sin(ph); pos.push(cx * (GRIP.a * k + r), cy * (GRIP.b * k + r), GRIP.z0 + z); uv.push(i / nt, j / nz); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nt; i++) { const q = j * (nt + 1) + i; ix.push(q, q + 1, q + nt + 1, q + 1, q + nt + 2, q + nt + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(ix); geo.computeVertexNormals();
  { const n = geo.attributes.normal; for (let j = 0; j <= nz; j++) { const p = j * (nt + 1), q = p + nt, x = n.getX(p) + n.getX(q), y = n.getY(p) + n.getY(q), z = n.getZ(p) + n.getZ(q), l = Math.hypot(x, y, z) || 1; n.setXYZ(p, x / l, y / l, z / l); n.setXYZ(q, x / l, y / l, z / l); } }
  // surface: nodules of ray skin, silk threads along each band
  const W = 512, H = 1536, ray = swCanvas(W, H), r = ray.getContext('2d', { willReadFrequently: true }); r.fillStyle = '#4c4c4c'; r.fillRect(0, 0, W, H);
  for (let i = 0; i < 9500; i++) { const x = rand(0, W), y = rand(0, H), s = Math.random() < 0.05 ? rand(4, 6) : rand(1.6, 3.6), o = r.createRadialGradient(x - s * 0.2, y - s * 0.2, 0, x, y, s); o.addColorStop(0, 'rgba(255,255,255,0.95)'); o.addColorStop(0.6, 'rgba(190,190,190,0.85)'); o.addColorStop(1, 'rgba(50,50,50,0)'); r.fillStyle = o; r.fillRect(x - s, y - s, s * 2, s * 2); }
  const R = r.getImageData(0, 0, W, H).data, cc = swCanvas(W, H), cb = swCanvas(W, H), ac = cc.getContext('2d'), ab = cb.getContext('2d'), ic = ac.createImageData(W, H), ib = ab.createImageData(W, H), cols = []; for (let x = 0; x < W; x++) cols.push(col(x / W * PI * 2));
  for (let y = 0; y < H; y++) { const z = (1 - y / H) * len; for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, f = field(cols[x], z); let cr, cg, cbb, bh;
    if (f.k) { const th = 0.5 + 0.5 * Math.cos(f.k.t / cols[x].w * PI * 2 * 8), e = 1 - f.k.q ** 6 * 0.75, v = (0.62 + 0.38 * th) * e * (f.o ? 1 : 0.5); cr = 27 * v + 4; cg = 28 * v + 4; cbb = 35 * v + 5; bh = 120 + 70 * th * e; } // black silk
    else { const n = R[o] / 255, A = cols[x], da = Math.abs((z / d - A.base - A.g) - Math.round(z / d - A.base - A.g)), db = Math.abs((z / d - A.base + A.g) - Math.round(z / d - A.base + A.g)), gap = (Math.min(da, db) * d * A.cos - A.w / 2) / 0.0016, sh = clamp(0.42 + gap * 0.6, 0.42, 1), v = (0.6 + 0.5 * n) * sh; cr = 214 * v; cg = 204 * v; cbb = 178 * v; bh = 40 + 130 * n; }
    ic.data[o] = cr; ic.data[o + 1] = cg; ic.data[o + 2] = cbb; ic.data[o + 3] = 255; ib.data[o] = ib.data[o + 1] = ib.data[o + 2] = bh; ib.data[o + 3] = 255; } }
  ac.putImageData(ic, 0, 0); ab.putImageData(ib, 0, 0);
  return new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: swTex(cc, true), bumpMap: swTex(cb), bumpScale: 0.9, roughness: 0.62, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.35, 0.36, 0.42) }));
}

function swordModel() {
  const g = new THREE.Group(), blood = swordBlood(), add = (geo, m, f) => { const o = new THREE.Mesh(geo, m); if (f) f(o); g.add(o); return o; };
  // forged iron: dark brown-black patina with hammer marks, worn brighter on the rim
  const ci = swCanvas(256, 256), bi = swCanvas(256, 256), a = ci.getContext('2d'), b = bi.getContext('2d'); a.fillStyle = '#4a4340'; a.fillRect(0, 0, 256, 256); b.fillStyle = '#808080'; b.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { const x = rand(0, 256), y = rand(0, 256), s = rand(3, 20), d = Math.random() < 0.5; for (const [c, o] of [[a, 0.1], [b, 0.22]]) { const q = c.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, d ? `rgba(20,16,15,${o})` : `rgba(190,180,170,${o * 0.8})`); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(x - s, y - s, s * 2, s * 2); } }
  const iron = new THREE.MeshStandardMaterial({ map: swTex(ci, true, true), bumpMap: swTex(bi, false, true), bumpScale: 1.2, roughness: 0.48, metalness: 0.92, envMapIntensity: 1.2 }); for (const t of [iron.map, iron.bumpMap]) t.repeat.set(14, 14);
  const gold = new THREE.MeshStandardMaterial({ color: 0xb98a3c, roughness: 0.3, metalness: 1, envMapIntensity: 1.3 }), dark = new THREE.MeshPhysicalMaterial({ color: 0x15151c, roughness: 0.34, metalness: 0.75, clearcoat: 0.35, clearcoatRoughness: 0.25 });
  // collar of the blade: gold foil with slanted file marks
  const cf = swCanvas(128, 128), f2 = cf.getContext('2d'); f2.fillStyle = '#8c8c8c'; f2.fillRect(0, 0, 128, 128); f2.strokeStyle = '#3a3a3a'; f2.lineWidth = 2.4; for (let i = -128; i < 128; i += 9) { f2.beginPath(); f2.moveTo(i, 128); f2.lineTo(i + 90, 0); f2.stroke(); }
  const foil = gold.clone(); foil.bumpMap = swTex(cf, false, true); foil.bumpMap.repeat.set(60, 60); foil.bumpScale = 1.1;
  add(swordBlade(0), swordSteel()); const film = add(swordBlade(0.00022), blood); film.renderOrder = 2; film.visible = false;
  const s0 = swordSect(0.02), e = 0.0013, hs = new THREE.Shape(); hs.moveTo(0, s0.edge - e); hs.lineTo(s0.th + e, lerp(s0.edge, s0.rid, 0.8)); hs.lineTo(s0.th + e, s0.rid); hs.lineTo(s0.bt + e, s0.back + e * 0.5); hs.lineTo(0, s0.back + e * 1.6); hs.lineTo(-s0.bt - e, s0.back + e * 0.5); hs.lineTo(-s0.th - e, s0.rid); hs.lineTo(-s0.th - e, lerp(s0.edge, s0.rid, 0.8)); hs.closePath();
  add(new THREE.ExtrudeGeometry(hs, { depth: 0.0235, bevelEnabled: true, bevelThickness: 0.0009, bevelSize: 0.0007, bevelSegments: 3 }), foil, o => { o.position.z = -0.0245; });
  // guard: an iron wheel of petals with two openings beside the grip
  const R = 0.0385, sh = new THREE.Shape(); for (let i = 0; i <= 96; i++) { const t = i / 96 * PI * 2, r = R * (1 + 0.018 * Math.cos(8 * t)); if (i) sh.lineTo(Math.cos(t) * r * 0.95, Math.sin(t) * r); else sh.moveTo(r * 0.95, 0); }
  for (let i = 0; i < 16; i++) { // petals, opened towards the rim
    const t0 = (i + 0.5) / 16 * PI * 2, hp = new THREE.Path(), r0 = 0.0238, r1 = 0.0327, w0 = 0.085, w1 = 0.128, m = 10; if (Math.abs(Math.cos(t0)) > 0.9) continue;
    for (let k = 0; k <= m; k++) { const t = t0 + w1 * Math.cos(k / m * PI), r = r1 + 0.0016 * Math.sin(k / m * PI); const x = Math.cos(t) * r * 0.95, y = Math.sin(t) * r; if (k) hp.lineTo(x, y); else hp.moveTo(x, y); }
    for (let k = 0; k <= m; k++) { const t = t0 - w0 * Math.cos(k / m * PI), r = r0 - 0.0012 * Math.sin(k / m * PI); hp.lineTo(Math.cos(t) * r * 0.95, Math.sin(t) * r); } hp.closePath(); sh.holes.push(hp);
  }
  for (const s of [1, -1]) { const q = new THREE.Path(); q.absellipse(s * 0.0205, 0, 0.0045, 0.0115, 0, PI * 2, true, 0); sh.holes.push(q); }
  add(new THREE.ExtrudeGeometry(sh, { depth: 0.0034, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0007, bevelSegments: 2, curveSegments: 24 }), iron, o => { o.position.z = 0.0022; });
  add(new THREE.TorusGeometry(R * 0.985, 0.0021, 10, 96), iron, o => { o.scale.set(0.95, 1, 1.35); o.position.z = 0.0039; });
  // thin washers with a notched rim on both sides of the guard
  const ws = new THREE.Shape(); for (let i = 0; i <= 180; i++) { const t = i / 180 * PI * 2, r = 1 + (i % 2 ? 0.012 : 0); if (i) ws.lineTo(Math.cos(t) * 0.0146 * r, Math.sin(t) * 0.0192 * r); else ws.moveTo(0.0146, 0); }
  for (const z of [-0.0004, 0.0066]) add(new THREE.ExtrudeGeometry(ws, { depth: 0.0011, bevelEnabled: false }), gold, o => { o.position.z = z; });
  // end fittings of the grip: dark bronze with gold lines
  const ring = (z, r, len, m) => add(new THREE.CylinderGeometry(r, r, len, 40, 1), m, o => { o.rotation.x = PI / 2; o.scale.set(0.0142 / 0.0185, 1, 1); o.position.z = z; });
  ring(0.0165, 0.0184, 0.0165, dark); ring(0.0094, 0.0187, 0.0012, gold); ring(0.0246, 0.0187, 0.0012, gold);
  g.add(swordGrip());
  const pz = GRIP.z0 + GRIP.len; ring(pz + 0.0008, 0.0187, 0.0013, gold);
  const prof = [[0.0184, 0], [0.0187, 0.003], [0.0184, 0.0065], [0.0168, 0.0098], [0.0134, 0.0119], [0.008, 0.0129], [0, 0.0132]].map(q => new THREE.Vector2(q[0], q[1]));
  add(new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(26), 40), dark, o => { o.rotation.x = PI / 2; o.scale.set(0.0142 / 0.0185, 1, 1); o.position.z = pz + 0.0012; });
  // gold ornaments under the wrap and the bamboo peg
  const orn = new THREE.SphereGeometry(1, 28, 14), op = orn.attributes.position; for (let i = 0; i < op.count; i++) { const z = op.getZ(i), k = 1 + 0.22 * Math.sin(z * 9 + op.getY(i) * 5) * (1 - z * z); op.setY(i, op.getY(i) * k + 0.25 * Math.sin(z * 3)); } orn.computeVertexNormals();
  for (const s of [1, -1]) add(orn, gold, o => { o.scale.set(0.0019, 0.0042, 0.0175); o.position.set(s * 0.0117, 0, GRIP.z0 + (s > 0 ? 0.069 : 0.143)); });
  add(new THREE.CylinderGeometry(0.0023, 0.0023, 0.0262, 14), new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.7 }), o => { o.rotation.z = PI / 2; o.position.z = GRIP.z0 + GRIP.d * 1.5; });
  g.userData = { film, blood };
  return g;
}

// orientation with the blade along dir and the edge facing edge (camera space)
const _swX = new V3(), _swY = new V3(), _swZ = new V3(), _swM = new THREE.Matrix4();
function swordQuat(dir, edge, out) {
  _swZ.copy(dir).normalize().negate(); _swY.copy(edge).negate().addScaledVector(_swZ, edge.dot(_swZ)).normalize(); _swX.crossVectors(_swY, _swZ);
  return out.setFromRotationMatrix(_swM.makeBasis(_swX, _swY, _swZ));
}

function makeSword(O) {
  O = O || {}; const BL = O.blunt, TP = O.tempo || 1, RE = O.reach || 2.4;
  const SC = 0.78; // view-model scale (see Tool)
  const POSES = {
    guard: O.guard || { p: new V3(0.098, -0.098, -0.475), q: swordQuat(new V3(-0.1, 0.6, -0.79), new V3(-0.3, -0.7, -0.5), new Q4()) },
    raised: O.raised || { p: new V3(0.2, 0.02, -0.4), q: swordQuat(new V3(0.4, 0.88, 0.2), new V3(-0.25, 0.1, -0.95), new Q4()) },
  };
  const ELBOW = { R: new V3(0.34, -0.42, -0.02), L: new V3(-0.3, -0.4, -0.1) }, elbow = { R: new V3(), L: new V3() };
  const P = new V3(), Q = new Q4(), P2 = new V3(), Q2 = new Q4(), D = new V3(), E = new V3(), S = new V3(), tipV = new V3(), tipQ = new Q4();
  return new Tool({
    id: O.id || 'sword', name: O.name || 'Katana', icon: O.icon || ICONS.sword, melee: true, gore: 0, wet: 0, dripT: 0, drag: 0, roll: 0, flip: false, charge: 0, lag: { x: 0, y: 0, vx: 0, vy: 0, t: 0 },
    hint: O.hint || '[LMB] slash through the crosshair, along your mouse movement  ·  [Hold LMB] full-power swing  ·  [E] overhead chop',
    buildVM() {
      const g = (O.model || swordModel)(); bakeStatic(g, [g.userData.film]); this.model = g; const w = new THREE.Group(); w.add(g);
      this.hands = addGripHands(g, O.hands || {
        R: { z: 0.071, a: 0.0134, b: 0.0179, turn: 0.45, slant: 0.8, back: 0.01, palm: 0.0135, thumbY: 0.1, thumbZ: 0.035 },
        L: { z: 0.192, a: 0.0134, b: 0.0179, turn: 0.5, slant: 0.85, back: 0.01, palm: 0.0135, thumbY: 0.1, thumbZ: 0.03 },
      });
      // motion streak left by the blade during a swing
      const R0 = 0.2, R1 = 0.74, n = 40, ps = [], cs = [], ix = [], A = 2.5;
      for (let i = 0; i <= n; i++) { const a = -i / n * A, k = Math.pow(1 - i / n, 1.8); ps.push(Math.sin(a) * R0, 0, -Math.cos(a) * R0, Math.sin(a) * R1, 0, -Math.cos(a) * R1); cs.push(k * 0.02, k * 0.021, k * 0.023, k * 0.24, k * 0.255, k * 0.27); if (i < n) { const b = i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
      const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); tg.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); tg.setIndex(ix);
      this.streak = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); this.streak.visible = false; this.streak.frustumCulled = false; G.vmRoot.add(this.streak);
      this.from = { p: POSES.guard.p.clone(), q: POSES.guard.q.clone() }; this.cur = { p: POSES.guard.p.clone(), q: POSES.guard.q.clone() };
      return w;
    },
    primaryDown() { if (this.cool > 0) return; this.charge = 1e-4; },
    primaryUp() { if (!this.charge) return; const heavy = this.charge > 0.3; this.charge = 0; if (G.state === 'playing') this.slash(this.angle(), heavy); },
    cancel() { this.charge = 0; this.sw = null; this.roll = 0; this.streak.visible = false; },
    secondary() { if (this.cool > 0 || this.charge) return; this.slash(-PI / 2 + 0.05, false); },
    // stroke direction on screen: the way the mouse is moving, or alternating sides
    angle() {
      const m = G.player.mouseD; if (Math.hypot(m.x, m.y) > 5) return Math.atan2(-m.y, m.x);
      this.flip = !this.flip; return this.flip ? PI + 0.22 : -0.2; // slightly downwards, like a real cut
    },
    slash(ang, heavy) {
      this.from.p.copy(this.cur.p); this.from.q.copy(this.cur.q); this.drag = 0;
      this.sw = { t: 0, ang, heavy, dur: (heavy ? 0.8 : 0.6) * TP, t0: (heavy ? 0.07 : 0.045) * TP, t1: (heavy ? 0.23 : 0.175) * TP, hitT: (heavy ? 0.15 : 0.11) * TP, done: false }; this.cool = (heavy ? 0.74 : 0.43) * TP;
      if (BL) SFX.whoosh(G.player.eyePos(), heavy ? 0.45 : 0.3, 0.4 * TP); else SFX.blade(G.player.eyePos(), heavy);
    },
    stain(a) { this.gore = Math.min(1, this.gore + a); this.wet = 1; this.dripT = rand(0.25, 0.5); },
    strike(ang, heavy) {
      if (BL) { bluntStrike(this, BL, ang, heavy); return; }
      const cam = G.camera, p = cam.getWorldPosition(new V3()), q = cam.getWorldQuaternion(new Q4()), dir = new V3(0, 0, -1).applyQuaternion(q), slash = new V3(Math.cos(ang), Math.sin(ang), 0).applyQuaternion(q);
      const r = Slice.swing({ p, dir, slash, reach: RE, heavy });
      const mid = Phys.raycast(p, p.clone().addScaledVector(dir, RE), MASK_SOLID), stain = a => this.stain(a);
      if (r.cut) { SFX.slice(r.at || p, r.big); UI.hitmarker(); FX.addShake(heavy ? 0.16 : 0.09); stain(r.big ? 0.45 : 0.22); this.drag = r.big ? 0.07 : 0.045; } else if (mid && mid.body.ud && mid.body.ud.type === 'human') { // too far for a clean cut, a dummy, or dismemberment is off: an ordinary hit
        applyHit(mid, dir, O.push || 34, O.push ? 44 : 26, 'blade'); const hm = mid.body.ud.human, w = hm.blood && Blood.enabled && hm.blood.wounds[hm.blood.wounds.length - 1];
        if (w && w.kind === 1 && !w.keep) { w.core = 0.011; w.label = 'Slash wound'; w.tan = Slice.dirToBind({ body: mid.body }, slash, new V3()).addScaledVector(w.nBind, 0).normalize(); stain(0.18); }
        SFX.slice(mid.point, false); this.drag = 0.04;
      }
      // everything else in the way
      const seen = new Set(), rays = heavy ? [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6] : [0];
      for (const a of rays) {
        const d = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(slash, Math.sin(a)), hit = Phys.raycast(p, p.clone().addScaledVector(d, 2.3), GROUP.STATIC | GROUP.PROP | GROUP.BALLOON);
        if (!hit || seen.has(hit.body) || (r.cut && hit.body.type === CANNON.Body.STATIC)) continue; seen.add(hit.body);
        const st = hit.body.type === CANNON.Body.STATIC, s = surfaceOf(hit.body); if (st && a !== 0) continue;
        if (st) { if (s !== 'mat') FX.sparks(hit.point, hit.normal, 14, 6); SFX.clang(hit.point, s); FX.addShake(0.06); this.drag = 0.05; }
        else { applyHit(hit, d, O.push || 30, O.push ? 60 : 26, 'blade'); if (s === 'metal') { FX.sparks(hit.point, hit.normal, 14, 6); SFX.clang(hit.point, s); } }
      }
    },
    // where a point of the sword is in the room (the view model has its own lens)
    toWorld(x, y, z) {
      const c = G.camera, k = Math.tan(c.fov * PI / 360) / Math.tan(G.vmCamera.fov * PI / 360); this.model.updateWorldMatrix(true, false);
      tipV.set(x, y, z).applyMatrix4(this.model.matrixWorld).applyQuaternion(tipQ.copy(G.vmRoot.quaternion).invert()); tipV.x *= k; tipV.y *= k; return tipV.applyQuaternion(c.quaternion).add(c.position);
    },
    update(dt) {
      this.cool -= dt; if (this.charge) this.charge += dt;
      const s = this.sw; if (s) { const k = this.drag > 0 ? 0.22 : 1; this.drag -= dt; s.t += dt * k; if (!s.done && s.t >= s.hitT) { s.done = true; this.strike(s.ang, s.heavy); } if (s.t >= s.dur) this.sw = null; } // the blade drags for a moment where it bites
      this.gore = Math.max(0, this.gore - dt / 240); this.wet = Math.max(0, this.wet - dt / 14);
      const u = this.model.userData, b = u.blood.userData.u; b.level.value = Blood.enabled ? Math.min(0.8, Math.pow(this.gore, 0.6) * 0.82) : 0; b.dry.value = damp(b.dry.value, this.wet > 0.25 ? 0 : 1, this.wet > 0.25 ? 8 : 0.12, dt); u.film.visible = b.level.value > 0.02;
      // fresh blood runs down and drips off
      if (Blood.enabled && this.wet > 0.15 && this.gore > 0.05 && !(s && s.t < s.t1 + 0.1)) { this.dripT -= dt; if (this.dripT <= 0) { this.dripT = rand(0.12, 0.5) / Math.max(0.15, this.wet * this.wet); const t = rand(0.02, 0.5), q = swordSect(t), e = O.drip ? O.drip(t) : [0, q.edge, q.z], w = this.toWorld(e[0], e[1], e[2]).clone(); Blood.fling(w, toT(G.player.body.velocity).multiplyScalar(0.5).add(new V3(rand(-0.06, 0.06), -0.1, rand(-0.06, 0.06))), rand(0.012, 0.024)); } }
    },
    // placement of the sword in the player's hands (called every frame by the player camera)
    pose(vm, ox, oy) {
      const G0 = POSES.guard, s = this.sw, now = G.realTime, dt = clamp(now - this.lag.t, 0, 0.05), L = this.lag, m = G.player.mouseD; L.t = now; this.streak.visible = false;
      // the long blade trails behind quick turns and swings back
      for (let i = 0; i < 2; i++) { const h = dt / 2; L.vx += ((-m.x * 0.0042 - L.x) * 150 - L.vx * 15) * h; L.vy += ((-m.y * 0.0036 - L.y) * 150 - L.vy * 15) * h; L.x = clamp(L.x + L.vx * h, -0.3, 0.3); L.y = clamp(L.y + L.vy * h, -0.25, 0.25); }
      const br = Math.sin(now * 1.35), br2 = Math.sin(now * 0.83 + 1);
      P.copy(G0.p); P.y += br * 0.0022; P.x += br2 * 0.0016; Q.copy(G0.q);
      if (this.charge > 0.06) { const k = smoothstep(0.06, 0.3, this.charge); P.lerp(POSES.raised.p, k); Q.slerp(POSES.raised.q, k); if (this.charge > 0.3) { P.x += Math.sin(now * 43) * 0.0009; P.y += Math.sin(now * 37) * 0.0009; } }
      Q2.setFromAxisAngle(_swX.set(0, 1, 0), L.x + br2 * 0.006); Q.premultiply(Q2); Q2.setFromAxisAngle(_swX.set(1, 0, 0), L.y + br * 0.007); Q.premultiply(Q2);
      let roll = 0;
      if (s) {
        const { t0, t1 } = s, dn = Math.max(0, -Math.sin(s.ang)) ** 2, a = s.heavy ? 1.4 : 1.12, a1 = lerp(a, 0.42, dn), over = lerp(s.heavy ? 0.4 : 0.28, 0.12, dn), k = clamp((s.t - t0) / (t1 - t0), 0, 1), th = lerp(-a, a1, k * k * (3 - 2 * k)) + (s.t > t1 ? over * (1 - Math.exp(-(s.t - t1) * 15)) : 0);
        S.set(Math.cos(s.ang), Math.sin(s.ang), 0); D.set(0, 0, -Math.cos(th)).addScaledVector(S, Math.sin(th)); E.set(0, 0, Math.sin(th)).addScaledVector(S, Math.cos(th));
        const hd = clamp(th + 0.3 * Math.cos(th * 1.05), -1.5, 1.5); // the hands lead, the blade whips after them
        P2.set(0.02, -0.12, -0.36).addScaledVector(S, 0.16 * Math.sin(hd) * (1 - 0.25 * dn)); P2.z -= 0.09 * Math.cos(th); swordQuat(D, E, Q2);
        if (s.t < t0) { const w = 1 - Math.pow(1 - s.t / t0, 2); P.lerpVectors(this.from.p, P2, w); Q.copy(this.from.q).slerp(Q2, w); }
        else { const tr = t1 + (s.heavy ? 0.14 : 0.09), r = clamp((s.t - tr) / (s.dur - tr), 0, 1), w = 1 - r * r * (3 - 2 * r); P.lerp(P2, w); P.y -= 0.05 * Math.sin(PI * (1 - w)); Q.slerp(Q2, w); }
        if (s.t > t0 && s.t < t1 + 0.07) { this.streak.visible = true; this.streak.position.copy(P2); this.streak.quaternion.setFromRotationMatrix(_swM.makeBasis(S, _swY.crossVectors(_swZ.set(0, 0, 1), S), _swZ)); this.streak.rotateY(-th); this.streak.material.opacity = Math.sin(clamp((s.t - t0) / (t1 + 0.07 - t0), 0, 1) * PI) * (s.heavy ? 0.7 : 0.45); }
        roll = -S.x * (s.heavy ? 0.045 : 0.02) * Math.sin(PI * Math.pow(clamp((s.t - t0 * 0.5) / 0.42, 0, 1), 0.55)); // the body turns with the cut
      }
      this.roll = roll; this.cur.p.copy(P); this.cur.q.copy(Q);
      vm.position.set(P.x + ox, P.y + oy, P.z); vm.quaternion.copy(Q);
      if (this.hands) { for (const k of ['R', 'L']) { elbow[k].copy(ELBOW[k]); elbow[k].x += (P.x - G0.p.x) * 0.45 + ox; const dy = P.y - G0.p.y; elbow[k].y += dy * (dy < 0 ? 1.5 : 0.5) + oy; elbow[k].z += dy < 0 ? -dy * 0.5 : 0; } this.hands.aim(Q, vm.position, SC, elbow); }
    },
  });
}
