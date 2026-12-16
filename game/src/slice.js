'use strict';
// ---------------------------------------------------------------------------
// Cutting subjects with the sword.
// The blade's path is a plane. The posed body mesh is cut exactly where that
// plane passes through it:
// - crossed triangles are split, and both sides get a flat cap painted with a
//   cross-section of that body region (skin, fat, muscle groups, bone with
//   marrow, vessels; ribs, spine and viscera for the trunk);
// - the ragdoll is cut the same way: a joint is severed when the blade passes
//   through it, otherwise the body part itself becomes two rigid bodies;
// - severed parts are real physics objects: they fall, roll, can be grabbed,
//   shot, blown up and cut again, and they bleed and leave marks.
// Losing a limb is survivable for a while; losing the head or being cut in two
// is not. Revive & heal (R) makes the subject whole again.
// Toggle: Settings > Simulation > Dismemberment (needs Blood & wounds).
// ---------------------------------------------------------------------------
const SL_K = 4194304; // vertex ids fit in 22 bits
// smallest piece of a part (m, along the cut direction) worth a rigid body of its own; thinner slices join the neighbour
const SL_THR = { pelvis: 0.055, abdomen: 0.035, chest: 0.055, head: 0.035, upperArm: 0.035, foreArm: 0.03, hand: 0.012, thigh: 0.04, shin: 0.032, foot: 0.025 };
// initial bleeding of a severed stump (ml/s)
const SL_BLEED = { finger: 1.8, hand: 12, foreArm: 22, upperArm: 30, shin: 28, foot: 12, thigh: 55, neck: 90, head: 60, chest: 120, abdomen: 120, pelvis: 120 };
const SL_FAT = { finger: 0.0011, hand: 0.0018, foreArm: 0.0032, upperArm: 0.0055, shin: 0.0038, foot: 0.003, thigh: 0.010, neck: 0.0035, head: 0.0016, chest: 0.008, abdomen: 0.015, pelvis: 0.017 };
function slRegion(part) { return part.replace(/~.*$/, '').replace(/[LR]$/, ''); }

// ---------------------------------------------------------------- cross-section painting
let _slMeat = null, _slNoise = null;
function slTiles() {
  if (_slMeat) return;
  const N = 256;
  _slMeat = document.createElement('canvas'); _slMeat.width = _slMeat.height = N;
  let c = _slMeat.getContext('2d');
  c.fillStyle = '#841c15'; c.fillRect(0, 0, N, N);
  for (let i = 0; i < 1500; i++) { // muscle fibre bundles seen end-on
    const x = rand(0, N), y = rand(0, N), r = rand(2.6, 6.5), e = rand(0.65, 1), a = rand(0, PI);
    c.fillStyle = `rgb(${Math.round(142 + rand(-26, 30))},${Math.round(33 + rand(-12, 16))},${Math.round(26 + rand(-9, 12))})`;
    c.strokeStyle = 'rgba(214,150,134,0.26)'; c.lineWidth = 0.8;
    for (const ox of [0, N, -N]) for (const oy of [0, N, -N]) {
      if (x + ox < -8 || x + ox > N + 8 || y + oy < -8 || y + oy > N + 8) continue;
      c.beginPath(); c.ellipse(x + ox, y + oy, r, r * e, a, 0, PI * 2); c.fill(); c.stroke();
    }
  }
  _slNoise = document.createElement('canvas'); _slNoise.width = _slNoise.height = 128;
  c = _slNoise.getContext('2d');
  const id = c.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const v = 178 + 82 * fbm(x / 11, y / 11, 3, 71, 0) + rand(-12, 10), o = (y * 128 + x) * 4;
    id.data[o] = clamp(v + 14, 0, 255); id.data[o + 1] = id.data[o + 2] = clamp(v, 0, 255); id.data[o + 3] = 255;
  }
  c.putImageData(id, 0, 0);
}

// o: { poly:[{x,y}] (m, in the cut plane), cloth:[bool per edge], region, long, side (+1 left, -1 right, 0 middle),
//      fw, lf (unit vectors: the part's forward and left in the plane; for a lengthwise cut fw is the part's axis),
//      ax (where the bone axis crosses the plane), female, fabric }
function slPaintSection(o) {
  slTiles();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of o.poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const ext = Math.max(x1 - x0, y1 - y0, 0.004), W = ext > 0.24 ? 1024 : ext > 0.06 ? 512 : 192, pad = 5, k = (W - 2 * pad) / ext;
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const c = cv.getContext('2d');
  const px = p => [(p.x - x0) * k + pad, (p.y - y0) * k + pad];
  const pts = o.poly.map(px), n = pts.length;
  let ar = 0, gx = 0, gy = 0;
  for (let i = 0; i < n; i++) { const a = o.poly[i], b = o.poly[(i + 1) % n], w = a.x * b.y - b.x * a.y; ar += w; gx += (a.x + b.x) * w; gy += (a.y + b.y) * w; }
  ar /= 2; const cen = Math.abs(ar) > 1e-9 ? { x: gx / (6 * ar), y: gy / (6 * ar) } : { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const R = Math.sqrt(Math.abs(ar) / PI);
  const path = () => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); };
  // half extents of the section along the part's own axes
  let hw = 0, hd = 0;
  for (const p of o.poly) { const dx = p.x - cen.x, dy = p.y - cen.y; hw = Math.max(hw, Math.abs(dx * o.lf.x + dy * o.lf.y)); hd = Math.max(hd, Math.abs(dx * o.fw.x + dy * o.fw.y)); }

  c.fillStyle = '#4a0906'; c.fillRect(0, 0, W, W);
  c.save(); path(); c.clip();
  const meat = c.createPattern(_slMeat, 'repeat');
  if (meat.setTransform) meat.setTransform(new DOMMatrix().scale(clamp(k / 2600, 0.4, 1.3)));
  c.fillStyle = meat; c.fillRect(0, 0, W, W);

  // anatomical frame in metres: x = the part's left, y = forward
  const frame = (p, s) => { const q = px(p), z = k * (s || 1); c.setTransform(z * o.lf.x, z * o.lf.y, z * o.fw.x, z * o.fw.y, q[0], q[1]); };
  const blob = (x, y, rx, ry, rot, amp, fill, stroke, lw, alpha) => {
    const sd = rand(0, 50);
    c.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * PI * 2, f = 1 + amp * (fbm(Math.cos(a) * 1.3 + sd, Math.sin(a) * 1.3 - sd, 2, 29, 0) - 0.5) * 2;
      const ex = Math.cos(a) * rx * f, ey = Math.sin(a) * ry * f, co = Math.cos(rot || 0), si = Math.sin(rot || 0);
      if (i) c.lineTo(x + ex * co - ey * si, y + ex * si + ey * co); else c.moveTo(x + ex * co - ey * si, y + ex * si + ey * co);
    }
    c.closePath(); c.globalAlpha = alpha === undefined ? 1 : alpha;
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
    c.globalAlpha = 1;
  };
  // a muscle belly: rounded wedge between angles a0..a1 and (relative) radii r0..r1 of an ellipse rx, ry
  const belly = (cx, cy, rx, ry, a0, a1, r0, r1) => {
    const q = [], sd = rand(0, 40), g = Math.min(0.12, (a1 - a0) * 0.07), j = i => 1 + 0.12 * (fbm(i * 0.7 + sd, sd, 2, 13, 0) - 0.5) * 2; let m = 0;
    for (let i = 0; i <= 6; i++) { const a = lerp(a0 + g, a1 - g, i / 6), r = r1 * j(m++) * (i === 0 || i === 6 ? 0.93 : 1); q.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]); }
    for (let i = 6; i >= 0; i -= 2) { const a = lerp(a0 + g * 1.6, a1 - g * 1.6, i / 6), r = r0 * j(m++); q.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]); }
    c.beginPath(); for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (i) c.quadraticCurveTo(a[0], a[1], mx, my); else c.moveTo((q[q.length - 1][0] + a[0]) / 2, (q[q.length - 1][1] + a[1]) / 2), c.quadraticCurveTo(a[0], a[1], mx, my); } c.closePath();
    c.globalAlpha = rand(0.12, 0.42); c.fillStyle = pick(['#6d100b', '#a5352a', '#8f2219', '#7a150f', '#b0443a']); c.fill();
    c.globalAlpha = 0.75; c.strokeStyle = pick(['#cf9a8a', '#c48b7c', '#d8ab97']); c.lineWidth = rand(0.0006, 0.0012); c.stroke();
    c.globalAlpha = 0.35; c.strokeStyle = '#4a0a07'; c.lineWidth = 0.0005; c.stroke(); c.globalAlpha = 1;
  };
  const dot = (x, y, r, col, al) => { c.globalAlpha = al === undefined ? 1 : al; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, PI * 2); c.fill(); c.globalAlpha = 1; };
  const bone = (x, y, rx, ry, rot, shaft) => { // cortical ring around marrow
    blob(x, y, rx * 1.16, ry * 1.16, rot, 0.08, '#4d0b08', null, 0, 0.8);
    blob(x, y, rx, ry, rot, 0.06, '#d8c8a6');
    blob(x, y, rx * 0.98, ry * 0.98, rot, 0.06, null, '#a98f70', Math.min(rx, ry) * 0.07, 0.6);
    const q = shaft ? 0.52 : 0.78;
    blob(x, y, rx * q, ry * q, rot, 0.1, shaft ? '#a2603c' : '#8f3d30');
    for (let i = 0; i < 26; i++) { const a = rand(0, PI * 2), r = Math.sqrt(Math.random()) * q * 0.92; dot(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, Math.min(rx, ry) * rand(0.03, 0.08), Math.random() < 0.5 ? '#c79a73' : '#5a150f', 0.7); }
  };
  const artery = (x, y, r) => { dot(x, y, r * 1.25, '#4a0a08', 0.7); dot(x, y, r, '#c08a7f'); dot(x, y, r * 0.58, '#160202'); };
  const vein = (x, y, r, rot) => { blob(x, y, r * 1.2, r * 0.7, rot || 0.4, 0.15, '#330915', '#78404a', r * 0.14); };
  const jets = []; // arteries that spurt: positions in the cut plane
  const jet = (p0, x, y, amp) => jets.push({ x: p0.x + o.lf.x * x + o.fw.x * y, y: p0.y + o.lf.y * x + o.fw.y * y, amp });
  const fascia = '#b0726a', rg = o.region, sd = o.side || 1, fem = o.female ? 1.2 : 1;

  if (o.long && rg !== 'finger') { // lengthwise cut: fibres along the part, the bone seen in section as a shaft or column
    frame(cen);
    c.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = rand(-hw, hw), y = rand(-hd, hd), l = rand(0.02, 0.07);
      c.globalAlpha = rand(0.12, 0.4); c.strokeStyle = Math.random() < 0.5 ? '#54100b' : '#a04a3e'; c.lineWidth = rand(0.0006, 0.0018);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + rand(-0.004, 0.004), y + l); c.stroke();
    }
    c.globalAlpha = 1;
    if (/chest|abdomen|pelvis/.test(rg)) {
      blob(hw * 0.15, 0, hw * 0.62, hd * 0.86, 0, 0.08, '#3a0807'); // body cavity
      for (let i = 0; i < 9; i++) blob(rand(-0.25, 0.5) * hw, rand(-0.7, 0.7) * hd, rand(0.02, 0.04), rand(0.016, 0.03), rand(0, PI), 0.15, pick(['#8f4a44', '#7c3030', '#9a5a50', '#64201c']), '#43100d', 0.0015, 0.95);
      for (let y = -hd; y < hd; y += 0.034) { blob(-hw * 0.62, y, 0.019, 0.0135, 0, 0.08, '#c9b592', '#7e5a44', 0.0016); blob(-hw * 0.62, y, 0.014, 0.0095, 0, 0.1, '#8f4034'); blob(-hw * 0.62, y + 0.017, 0.018, 0.0032, 0, 0.1, '#bdb3a4'); }
      for (let y = -hd; y < hd; y += 0.027) blob(hw * 0.86, y, 0.0045, 0.0075, 0, 0.1, '#cdbb98', '#6d1812', 0.001);
      jet(cen, -hw * 0.3, 0, 0.8);
    } else if (rg === 'head' || rg === 'neck') {
      blob(0, 0, hw * 0.78, hd * 0.82, 0, 0.05, '#cfc0a0'); blob(0, 0, hw * 0.7, hd * 0.75, 0, 0.06, '#3f0908');
    } else {
      frame(o.ax); const br = Math.min(0.013, R * 0.22);
      c.strokeStyle = '#d4c4a2'; c.lineWidth = br * 2; c.beginPath(); c.moveTo(0, -hd * 1.5); c.lineTo(0, hd * 1.5); c.stroke();
      c.strokeStyle = '#9c5638'; c.lineWidth = br; c.beginPath(); c.moveTo(0, -hd * 1.5); c.lineTo(0, hd * 1.5); c.stroke();
      jet(o.ax, br * 2, 0, 0.4);
    }
  } else if (rg === 'neck') {
    frame(cen); for (const s of [1, -1]) { for (const [a0, a1, r0, r1] of [[-1.5, -0.95, 0.5, 0.93], [-0.95, -0.35, 0.5, 0.93], [-0.35, 0.2, 0.48, 0.93], [0.2, 0.75, 0.5, 0.93], [0.75, 1.2, 0.62, 0.93], [-1.2, -0.5, 0.26, 0.48]]) belly(0, 0, hw, hd, s > 0 ? a0 : PI - a1, s > 0 ? a1 : PI - a0, r0, r1); }
    frame(cen, R);
    gorePaintNeck(c, x => x, y => y, r => r, GORE_NECK_COLORS, true);
    jet(cen, 0.3 * R, 0.24 * R, 1); jet(cen, -0.3 * R, 0.24 * R, 1);
  } else if (rg === 'chest') {
    frame(cen);
    const wall = 0.028;
    blob(0, 0, hw - wall, hd - wall, 0, 0.04, '#2c0606');
    for (const s of [-1, 1]) { // lungs: spongy, with small airways and vessels
      blob(s * hw * 0.42, 0.01, hw * 0.36, (hd - wall) * 0.86, 0, 0.07, '#8c4643', '#b98078', 0.0012);
      for (let i = 0; i < 60; i++) { const a = rand(0, PI * 2), r = Math.sqrt(Math.random()) * 0.9; dot(s * hw * 0.42 + Math.cos(a) * hw * 0.34 * r, 0.01 + Math.sin(a) * (hd - wall) * 0.8 * r, rand(0.0008, 0.0026), Math.random() < 0.6 ? '#4f1513' : '#a8645d', 0.8); }
      blob(s * hw * 0.2, -0.005, 0.009, 0.008, 0, 0.1, '#1b0404', '#cdb9a6', 0.0016); // main bronchi
    }
    blob(0.018, hd * 0.34, 0.044, 0.034, 0.5, 0.08, '#7a1a15', '#c09a62', 0.003); blob(0.028, hd * 0.36, 0.017, 0.011, 0.6, 0.15, '#1b0303'); blob(0.002, hd * 0.34, 0.012, 0.009, 0.2, 0.15, '#220404'); // heart
    for (let i = 0; i < 20; i++) belly(0, 0, hw - 0.011, hd - 0.011, i / 20 * PI * 2, (i + 1) / 20 * PI * 2, 0.87, 0.99);
    for (const s of [-1, 1]) { blob(s * 0.032, -hd * 0.78, 0.029, 0.017, 0, 0.1, '#8f2219', '#cf9a8a', 0.001); blob(s * 0.075, -hd * 0.7, 0.022, 0.012, s * 0.3, 0.1, '#a5352a', '#cf9a8a', 0.001, 0.8); } // back muscles
    bone(0, -hd * 0.52, 0.021, 0.017, 0); blob(0, -hd * 0.52 - 0.026, 0.0095, 0.008, 0, 0.06, '#d3c1ac', '#cbb994', 0.004); bone(0, -hd * 0.52 - 0.044, 0.005, 0.012, 0);
    artery(0.026, -hd * 0.36, 0.0115); vein(-0.02, -hd * 0.3, 0.006);
    for (let i = 0; i < 18; i++) { // ribs, cut obliquely, in the chest wall
      const a = (i + 0.5) / 18 * PI * 2; if (Math.abs(Math.sin(a)) > 0.985) continue;
      const rx = hw - wall * 0.62, ry = hd - wall * 0.62, x = Math.cos(a) * rx, y = Math.sin(a) * ry, t = Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx);
      bone(x, y, 0.0088, 0.0042, t);
    }
    bone(0, hd - wall * 0.55, 0.016, 0.0055, 0); // breastbone
    jet(cen, 0.026, -hd * 0.36, 1); jet(cen, 0.028, hd * 0.36, 0.7);
  } else if (rg === 'abdomen' || rg === 'pelvis') {
    frame(cen);
    const wall = rg === 'pelvis' ? 0.04 : 0.032;
    blob(0, hd * 0.12, hw - wall, (hd - wall) * 0.82, 0, 0.05, '#330807');
    for (const s of [-1, 1]) {
      blob(s * 0.044, -hd * 0.66, 0.036, 0.022, 0, 0.1, '#8f2219', '#cf9a8a', 0.0012);  // erector spinae
      blob(s * 0.047, -hd * 0.22, 0.02, 0.018, 0, 0.1, '#a5352a', '#cf9a8a', 0.0012);   // psoas
    }
    for (let i = 0; i < 16; i++) { const a = -0.55 + i / 16 * (PI + 1.1); belly(0, hd * 0.06, hw - wall * 0.5, hd - wall * 0.5, a, a + (PI + 1.1) / 16, 0.9, 0.995); } // muscle wall
    if (rg === 'abdomen') {
      blob(-hw * 0.45, hd * 0.18, hw * 0.28, hd * 0.4, 0.2, 0.08, '#4b1812', '#6d2a22', 0.0016);                                   // liver
      for (const s of [-1, 1]) { blob(s * hw * 0.48, -hd * 0.22, 0.02, 0.027, s * 0.3, 0.06, '#5f1b18', '#b5895a', 0.004); }       // kidneys in fat
    }
    for (let i = 0; i < 15; i++) { // loops of bowel
      const a = i * 2.4, r = 0.2 + 0.72 * Math.sqrt(i / 15), x = Math.cos(a) * (hw - wall) * 0.7 * r + (rg === 'abdomen' ? hw * 0.2 : 0), y = hd * 0.2 + Math.sin(a) * hd * 0.46 * r, q = rand(0.013, 0.021), f = rand(0.5, 0.85), an = rand(0, PI);
      blob(x, y, q, q * f, an, 0.2, pick(['#9c4a43', '#8d3d37', '#a95a4f', '#7f322d']), '#4a0f0d', 0.0014); blob(x - q * 0.2, y + q * 0.16, q * 0.5, q * f * 0.35, an, 0.2, '#c98a7c', null, 0, 0.35); blob(x, y, q * rand(0.25, 0.5), q * f * 0.2, an, 0.4, '#3d0b09', null, 0, 0.8);
    }
    if (rg === 'pelvis') { for (const s of [-1, 1]) { bone(s * hw * 0.6, -hd * 0.05, 0.0085, 0.034, s * -0.35); blob(s * hw * 0.5, -hd * 0.62, hw * 0.3, hd * 0.2, s * 0.2, 0.08, null, fascia, 0.0014, 0.6); } bone(0, -hd * 0.46, 0.034, 0.013, 0); }
    else { bone(0, -hd * 0.4, 0.024, 0.0185, 0); blob(0, -hd * 0.4 - 0.028, 0.0095, 0.0075, 0, 0.06, '#d3c1ac', '#cbb994', 0.004); bone(0, -hd * 0.4 - 0.046, 0.005, 0.012, 0); }
    artery(0.008, -hd * 0.4 + 0.028, 0.0095); vein(-0.017, -hd * 0.4 + 0.027, 0.0105, 0.1);
    jet(cen, 0.008, -hd * 0.4 + 0.028, 1);
  } else if (rg === 'head') {
    frame(cen);
    blob(0, 0, hw * 0.945, hd * 0.955, 0, 0.015, '#d6c7a6', '#8a2a20', 0.0012); blob(0, 0, hw * 0.885, hd * 0.905, 0, 0.015, null, '#a3644c', 0.0024, 0.8);
    blob(0, 0, hw * 0.83, hd * 0.86, 0, 0.03, '#4d0a08', '#7a1a14', 0.001); // only pooled blood is shown inside the skull
    for (let i = 0; i < 26; i++) blob(rand(-0.6, 0.6) * hw, rand(-0.65, 0.65) * hd, rand(0.005, 0.018), rand(0.004, 0.012), rand(0, PI), 0.3, pick(['#2b0505', '#4e0c0a', '#5d1410']), null, 0, 0.6);
    jet(cen, hw * 0.5, 0, 0.4);
  } else { // limbs
    const A = o.ax; frame(A);
    const ring = rg === 'finger' ? 0 : rg === 'hand' || rg === 'foot' ? 5 : 8, f0 = (SL_FAT[rg] || 0.003) * fem;
    const ofx = (cen.x - A.x) * o.lf.x + (cen.y - A.y) * o.lf.y, ofy = (cen.x - A.x) * o.fw.x + (cen.y - A.y) * o.fw.y, rx = Math.max(0.004, hw - f0), ry = Math.max(0.004, hd - f0), a0 = rand(0, 1);
    const nb = [], deep = rg === 'thigh' || rg === 'upperArm' || rg === 'shin'; for (let i = 0; i < ring; i++) nb.push((i + a0 + rand(-0.22, 0.22)) / ring * PI * 2); nb.push(nb[0] + PI * 2);
    for (let i = 0; i < ring; i++) belly(ofx, ofy, rx, ry, nb[i], nb[i + 1], deep ? 0.56 : 0.3, 0.985);
    if (deep) for (let i = 0; i < 4; i++) belly(ofx, ofy, rx, ry, (i + a0) / 4 * PI * 2, (i + 1 + a0) / 4 * PI * 2, 0.2, 0.53);
    const bq = (x, y, r, sh) => bone(x, y, Math.min(r, R * 0.42), Math.min(r, R * 0.42) * rand(0.9, 1), 0, sh);
    if (rg === 'upperArm') { bq(0, 0, 0.0118, true); artery(-sd * R * 0.46, 0, 0.0027); vein(-sd * R * 0.56, R * 0.14, 0.003); dot(-sd * R * 0.43, -R * 0.12, 0.0016, '#cdbda4'); jet(A, -sd * R * 0.46, 0, 0.6); }
    else if (rg === 'foreArm') { bq(sd * R * 0.36, R * 0.06, 0.0088, true); bq(-sd * R * 0.36, -R * 0.1, 0.0082, true); c.strokeStyle = fascia; c.globalAlpha = 0.6; c.lineWidth = 0.001; c.beginPath(); c.moveTo(R * 0.2, 0); c.lineTo(-R * 0.2, 0); c.stroke(); c.globalAlpha = 1; artery(sd * R * 0.4, R * 0.52, 0.0019); artery(-sd * R * 0.42, R * 0.44, 0.0017); vein(sd * R * 0.1, -R * 0.62, 0.0024); jet(A, sd * R * 0.4, R * 0.52, 0.42); }
    else if (rg === 'thigh') { bq(sd * R * 0.06, R * 0.05, 0.0152, true); artery(-sd * R * 0.36, R * 0.14, 0.0044); vein(-sd * R * 0.45, R * 0.02, 0.005); dot(0, -R * 0.36, 0.0044, '#c9b99c'); jet(A, -sd * R * 0.36, R * 0.14, 0.85); }
    else if (rg === 'shin') { bone(-sd * R * 0.16, R * 0.34, Math.min(0.0155, R * 0.36), Math.min(0.013, R * 0.3), sd * 0.5, true); bq(sd * R * 0.46, -R * 0.06, 0.0066, true); artery(sd * R * 0.12, -R * 0.12, 0.0024); vein(-sd * R * 0.12, -R * 0.2, 0.003); jet(A, sd * R * 0.12, -R * 0.12, 0.5); }
    else if (rg === 'foot') { frame(cen); for (const [x, y] of [[-0.45, 0.35], [0.05, 0.4], [0.48, 0.2], [-0.2, -0.2]]) bone(x * hw, y * hd, Math.min(0.0105, hw * 0.24), Math.min(0.0095, hd * 0.26), 0.3); jet(cen, 0, -hd * 0.4, 0.25); }
    else if (rg === 'hand') { // metacarpals in a row across the hand's longer side
      frame(cen); const al = hd >= hw, L = Math.max(hw, hd), S = Math.min(hw, hd);
      for (let i = 0; i < 4; i++) { const t = (i - 1.5) / 2 * 0.86 * L, r = Math.min(0.0044, S * 0.38); if (al) bone(S * 0.12, t, r, r * 0.95, 0, true); else bone(t, S * 0.12, r, r * 0.95, 0, true); }
      for (let i = 0; i < 5; i++) { const t = (i - 2) / 2.5 * 0.8 * L; dot(al ? -S * 0.5 : t, al ? t : -S * 0.5, 0.0014, '#cfc0a6'); }
      jet(cen, 0, 0, 0.28);
    } else { frame(cen); const r = Math.min(hw, hd); bone(0, r * 0.08, r * 0.46, r * 0.42, 0, true); dot(0, -r * 0.6, r * 0.14, '#cfc0a6'); dot(r * 0.6, -r * 0.2, r * 0.09, '#2c0303'); dot(-r * 0.6, -r * 0.2, r * 0.09, '#2c0303'); jet(cen, 0, 0, 0.12); }
  }
  c.setTransform(1, 0, 0, 1, 0, 0);

  // ---- outer layers, drawn as bands along the outline (widest first): fat, skin, and soaked fabric where the part is clothed
  const fat = (SL_FAT[rg] || 0.003) * fem * k, skin = Math.max(1.6, 0.0017 * k), cg = Math.max(2, 0.0026 * k);
  const band = (want, w, col, al) => { // strokes only the edges that are (un)clothed
    c.beginPath(); let pen = false;
    for (let i = 0; i < n; i++) {
      if (!!o.cloth[i] !== want) { pen = false; continue; }
      const a = pts[i], b = pts[(i + 1) % n]; if (!pen) c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); pen = true;
    }
    c.globalAlpha = al || 1; c.strokeStyle = col; c.lineWidth = w * 2; c.stroke(); c.globalAlpha = 1;
  };
  c.lineJoin = 'round'; c.lineCap = 'round';
  for (const cl of [false, true]) {
    const of = cl ? cg : 0;
    band(cl, of + skin + fat + Math.max(1, 0.0008 * k), '#d3a795', 0.6);
    band(cl, of + skin + fat * 0.86, '#d2a870');
  }
  for (let i = 0; i < n; i++) { // fat lobules along its inner border
    const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 0.5) continue;
    const s = ar > 0 ? 1 : -1, nx = -dy / l * s, ny = dx / l * s, dp = (o.cloth[i] ? cg : 0) + skin;
    for (let t = rand(0, 3); t < l; t += Math.max(2.5, fat * 0.5)) {
      const q = dp + fat * rand(0.2, 1.25), r = Math.max(0.8, fat * rand(0.16, 0.42));
      c.globalAlpha = rand(0.5, 0.95); c.fillStyle = pick(['#dcb67e', '#cfa168', '#e3c493', '#bf8258', '#d08a68']); c.beginPath(); c.arc(a[0] + dx * t / l + nx * q, a[1] + dy * t / l + ny * q, r, 0, PI * 2); c.fill();
    }
  }
  c.globalAlpha = 1;
  band(false, skin, '#c08a7b'); band(true, cg + skin, '#b9857a'); band(true, cg, '#1a0404'); band(true, cg * 0.62, o.fabric || '#2c2622');

  // ---- tissue texture and blood welling over the cut
  c.globalCompositeOperation = 'multiply';
  c.drawImage(_slNoise, 0, 0, W, W);
  const blot = (x, y, r, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(112,9,7,${a})`); g.addColorStop(0.7, `rgba(120,11,8,${a * 0.72})`); g.addColorStop(1, 'rgba(120,11,8,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
  c.globalCompositeOperation = 'source-over'; const rp = R * k; const torso = rg === 'abdomen' || rg === 'pelvis' || rg === 'chest'; c.fillStyle = torso ? 'rgba(104,8,6,0.42)' : 'rgba(128,12,9,0.2)'; c.fillRect(0, 0, W, W);
  if (torso) for (let i = 0; i < 30; i++) { const a = rand(0, PI * 2), q = Math.sqrt(Math.random()) * 0.6, m = px(cen); blot(m[0] + Math.cos(a) * rp * q, m[1] + Math.sin(a) * rp * q * 0.75, rp * rand(0.16, 0.4), rand(0.35, 0.8)); } // the cavity fills with blood
  for (let i = 0; i < 26; i++) { const a = rand(0, PI * 2), q = Math.sqrt(Math.random()) * 0.95, m = px(cen); blot(m[0] + Math.cos(a) * rp * q, m[1] + Math.sin(a) * rp * q, rp * rand(0.08, 0.34), rand(0.2, 0.62)); }
  for (const j of jets) { const m = px(j); blot(m[0], m[1], rp * 0.3, 0.8); }
  for (let i = 0; i < 9; i++) { // runs of fresh blood
    const a = rand(0, PI * 2), m = px(cen); let x = m[0] + Math.cos(a) * rp * rand(0.1, 0.7), y = m[1] + Math.sin(a) * rp * rand(0.1, 0.7), q = rand(0, PI * 2);
    c.globalAlpha = rand(0.35, 0.7); c.strokeStyle = '#70090a'; c.lineCap = 'round'; c.lineWidth = Math.max(1, rp * rand(0.015, 0.05)); c.beginPath(); c.moveTo(x, y);
    for (let s = 0; s < 6; s++) { q += rand(-0.6, 0.6); x += Math.cos(q) * rp * 0.09; y += Math.sin(q) * rp * 0.09; c.lineTo(x, y); } c.stroke();
  }
  c.globalAlpha = 1;
  c.restore();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = G.maxAniso || 4;
  return { tex, jets, R, cen, uv: p => { const q = px(p); return [q[0] / W, 1 - q[1] / W]; } };
}

// Re-triangulate an outline so that triangles join nearby points (constrained Delaunay by edge flips). A cut surface that
// runs through several body parts then bends with them instead of stretching from one end to the other.
function slRelax(pts, faces) {
  const or = (a, b, c) => (pts[b].x - pts[a].x) * (pts[c].y - pts[a].y) - (pts[c].x - pts[a].x) * (pts[b].y - pts[a].y), N = pts.length;
  const bad = (a, b, c, d) => { // d inside the circle through a, b, c
    const ax = pts[a].x - pts[d].x, ay = pts[a].y - pts[d].y, bx = pts[b].x - pts[d].x, by = pts[b].y - pts[d].y, cx = pts[c].x - pts[d].x, cy = pts[c].y - pts[d].y;
    return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 1e-14;
  };
  for (let pass = 0; pass < 60; pass++) {
    const em = new Map(), dirty = new Set(); let n = 0;
    faces.forEach((f, i) => { for (let k = 0; k < 3; k++) em.set(f[k] * N + f[(k + 1) % 3], i * 3 + k); });
    for (const [key, v] of em) {
      const a = Math.floor(key / N), b = key % N; if (a > b) continue; const w = em.get(b * N + a); if (w === undefined) continue;
      const i = Math.floor(v / 3), j = Math.floor(w / 3); if (i === j || dirty.has(i) || dirty.has(j)) continue;
      const c = faces[i][(v % 3 + 2) % 3], d = faces[j][(w % 3 + 2) % 3]; if (c === d || or(c, a, d) <= 1e-12 || or(c, d, b) <= 1e-12 || !bad(a, b, c, d)) continue;
      faces[i] = [c, a, d]; faces[j] = [c, d, b]; dirty.add(i); dirty.add(j); n++;
    }
    if (!n) break;
  }
  return faces;
}

const _sv = new V3(), _sv2 = new V3(), _sq = new Q4();

const Slice = {
  on() { return Gore.enabled && Blood.enabled; },
  canCut(h) { return this.on() && !!h.avatar && !h.isDummy && !h.removed && !!h.blood; },
  bodies(h) { const a = h.partList.map(p => p.body); if (h.cutS) for (const f of h.cutS.frags) a.push(f.body); return a; },
  isLost(h, part) { return !!h.cutS && h.cutS.lost.has(part); },

  // a subject's parts as graph nodes (bodies) and links (joints), before anything is cut
  fresh(h) {
    const nodes = PART_NAMES.map((n, i) => ({ key: n, base: n, body: h.parts[n].body, bind: h.def.parts[n].pos, bi: i, part: h.parts[n] }));
    const bones = nodes.slice(); bones[AV_EYE_R] = bones[AV_EYE_L] = nodes[BI.head]; bones[AV_TOE_L] = nodes[BI.footL]; bones[AV_TOE_R] = nodes[BI.footR];
    const links = h.joints.map(j => ({ j, jd: j.def, a: nodes[BI[j.def.parent]], b: nodes[BI[j.def.child]], c: j.c, piv: j.def.pos }));
    return { geo0: h.vis.mesh.geometry, skel0: h.vis.skeleton, mat0: h.vis.mesh.material, nodes, bones, links, frags: [], stumps: [], caps: [], saved: new Map(), lost: new Set(),
      weld: h.avatar.weld, weldN: h.avatar.nv, seq: 0, gone: [], bonesT: [] };
  },
  nodeToWorld(nd, bindPt, out) {
    const b = nd.body;
    return out.copy(bindPt).sub(nd.bind).applyQuaternion(_sq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)).add(_sv2.set(b.position.x, b.position.y, b.position.z));
  },
  nodeToBind(nd, world, out) {
    const b = nd.body;
    return out.set(world.x - b.position.x, world.y - b.position.y, world.z - b.position.z).applyQuaternion(_sq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert()).add(nd.bind);
  },
  dirToBind(nd, dir, out) { const b = nd.body; return out.copy(dir).applyQuaternion(_sq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert()); },

  // world positions of every vertex in the current pose
  skin(geo, S) {
    const P = geo.attributes.position.array, SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array, nv = P.length / 3, nb = S.bones.length, M = new Float64Array(nb * 12);
    for (let b = 0; b < nb; b++) {
      const nd = S.bones[b], q = nd.body.quaternion, c = nd.bind, t = nd.body.position, o = b * 12;
      const x2 = q.x * 2, y2 = q.y * 2, z2 = q.z * 2, xx = q.x * x2, xy = q.x * y2, xz = q.x * z2, yy = q.y * y2, yz = q.y * z2, zz = q.z * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
      M[o] = 1 - yy - zz; M[o + 1] = xy - wz; M[o + 2] = xz + wy; M[o + 4] = xy + wz; M[o + 5] = 1 - xx - zz; M[o + 6] = yz - wx; M[o + 8] = xz - wy; M[o + 9] = yz + wx; M[o + 10] = 1 - xx - yy;
      for (let r = 0; r < 3; r++) M[o + r * 4 + 3] = (r === 0 ? t.x : r === 1 ? t.y : t.z) - (M[o + r * 4] * c.x + M[o + r * 4 + 1] * c.y + M[o + r * 4 + 2] * c.z);
    }
    const W = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let a = 0, b = 0, c = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const w = SW[k]; if (w <= 0) continue; const o = SI[k] * 12;
        a += w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]); b += w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]); c += w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]);
      }
      W[i * 3] = a; W[i * 3 + 1] = b; W[i * 3 + 2] = c;
    }
    return W;
  },

  // where the plane crosses the body: connected outlines ("clusters") with their extent along the view (x) and the slash (y)
  probe(h, pl) {
    const S = h.cutS || this.fresh(h), geo = h.vis.mesh.geometry, idx = geo.index.array, W = this.skin(geo, S), nv = W.length / 3, d = new Float32Array(nv), { p, n, x, y } = pl;
    for (let i = 0; i < nv; i++) { let v = (W[i * 3] - p.x) * n.x + (W[i * 3 + 1] - p.y) * n.y + (W[i * 3 + 2] - p.z) * n.z; if (pl.rag) v += pl.rag * (Math.sin(W[i * 3] * 210 + W[i * 3 + 1] * 70) * 0.5 + Math.sin(W[i * 3 + 2] * 260 - W[i * 3 + 1] * 90 + 1.7) * 0.5 + Math.sin((W[i * 3] + W[i * 3 + 2]) * 520) * 0.4); d[i] = v > -1e-6 && v < 1e-6 ? 1e-6 : v; }
    const weld = S.weld, gone = geo.attributes.aGone.array, cloth = geo.attributes.aCloth.array, P = geo.attributes.position.array, SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array;
    const cut = h.headless ? h.avatar.cut : null; // a head destroyed earlier is only hidden: leave it alone
    const hidden = i => gone[i] > 0.5 || (P[i * 3] - cut.C.x) * cut.N.x + (P[i * 3 + 1] - cut.C.y) * cut.N.y + (P[i * 3 + 2] - cut.C.z) * cut.N.z > -0.03 && Math.abs(P[i * 3]) < 0.2;
    const ids = new Map(), par = [], ex = [], ey = [], ez = [], px = [], py = [], segs = [];
    const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    const node = (u, v) => {
      let a = weld[u], b = weld[v]; if (a > b) { const t = a; a = b; b = t; }
      const key = a * SL_K + b; let k = ids.get(key); if (k !== undefined) return k;
      k = par.length; par.push(k); ids.set(key, k);
      const f = d[u] / (d[u] - d[v]), wx = lerp(W[u * 3], W[v * 3], f), wy = lerp(W[u * 3 + 1], W[v * 3 + 1], f), wz = lerp(W[u * 3 + 2], W[v * 3 + 2], f);
      ex.push(wx); ey.push(wy); ez.push(wz);
      px.push((wx - p.x) * x.x + (wy - p.y) * x.y + (wz - p.z) * x.z); py.push((wx - p.x) * y.x + (wy - p.y) * y.y + (wz - p.z) * y.z);
      return k;
    };
    for (const g of geo.groups) {
      if (g.materialIndex === 2) continue;
      for (let t = g.start; t < g.start + g.count; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2], sa = d[a] > 0, sb = d[b] > 0, sc = d[c] > 0;
        if (sa === sb && sb === sc) continue;
        if (gone[a] > 0.5 && gone[b] > 0.5 && gone[c] > 0.5) continue; // long hair hanging past the cut
        if (cut && (hidden(a) || hidden(b) || hidden(c))) continue;
        const L = sb === sc ? a : sa === sc ? b : c, A = L === a ? b : L === b ? c : a, B = L === a ? c : L === b ? a : b;
        const e1 = node(L, A), e2 = node(L, B); if (e1 === e2) continue;
        segs.push({ t, L, M: A, N: B, e1, e2, cloth: g.materialIndex === 1 && cloth[L] + cloth[A] + cloth[B] > 1.5 });
        par[find(e1)] = find(e2);
      }
    }
    if (!segs.length) return null;
    const by = new Map();
    const dom = i => { let b = 0, w = -1; for (let k = i * 4; k < i * 4 + 4; k++) if (SW[k] > w) { w = SW[k]; b = SI[k]; } return S.bones[b]; };
    for (const s of segs) {
      const r = find(s.e1); let c = by.get(r);
      if (!c) by.set(r, c = { segs: [], x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, parts: new Map() });
      c.segs.push(s);
      for (const e of [s.e1, s.e2]) { c.x0 = Math.min(c.x0, px[e]); c.x1 = Math.max(c.x1, px[e]); c.y0 = Math.min(c.y0, py[e]); c.y1 = Math.max(c.y1, py[e]); }
      for (const i of [s.L, s.M, s.N]) { const nd = dom(i); c.parts.set(nd, (c.parts.get(nd) || 0) + 1); }
    }
    const clusters = [...by.values()];
    for (const c of clusters) {
      c.loops = this.chain(c, px, py); c.area = c.loops.reduce((a, l) => Math.max(a, l.area), 0);
      let best = 0; for (const [nd, k] of c.parts) if (k > best) { best = k; c.node = nd; }
      c.cx = (c.x0 + c.x1) / 2; c.cy = (c.y0 + c.y1) / 2;
    }
    return { h, S, geo, W, d, dom, clusters, ex, ey, ez, px, py };
  },

  // order the crossing segments into outlines
  chain(cl, px, py) {
    const adj = new Map();
    cl.segs.forEach((s, i) => { for (const e of [s.e1, s.e2]) { let a = adj.get(e); if (!a) adj.set(e, a = []); a.push(i); } });
    const used = new Uint8Array(cl.segs.length), loops = [], starts = [...adj.keys()].sort((a, b) => (adj.get(b).length % 2) - (adj.get(a).length % 2));
    for (const st of starts) {
      let e = st; const loop = [e], cloth = []; let closed = false, per = 0;
      for (;;) {
        const i = adj.get(e).find(k => !used[k]); if (i === undefined) break;
        used[i] = 1; const s = cl.segs[i], e2 = s.e1 === e ? s.e2 : s.e1; cloth.push(s.cloth); per += Math.hypot(px[e2] - px[e], py[e2] - py[e]); e = e2;
        if (e === st) { closed = true; break; } loop.push(e);
      }
      if (loop.length < 3) continue;
      if (!closed) cloth.push(cloth[cloth.length - 1]);
      let a = 0; for (let i = 0; i < loop.length; i++) { const u = loop[i], v = loop[(i + 1) % loop.length]; a += px[u] * py[v] - px[v] * py[u]; }
      const gap = closed ? 0 : Math.hypot(px[loop[0]] - px[e], py[loop[0]] - py[e]);
      loops.push({ loop, cloth, area: Math.abs(a) / 2, ok: closed || gap < 0.22 * per });
    }
    return loops;
  },

  // ------------------------------------------------------------ a sword stroke
  // p: eye, dir: view, slash: direction of the stroke; precise strokes cut what is under the crosshair, heavy ones everything in the arc
  swing({ p, dir, slash, reach, heavy }) {
    const n = new V3().crossVectors(slash, dir).normalize(), pl = { p, n, x: dir, y: slash }, res = { cut: 0, gash: null, hit: false, big: false, at: null };
    const found = [];
    for (const h of G.humans) {
      if (!this.canCut(h)) continue;
      if (!this.bodies(h).some(b => Math.hypot(b.position.x - p.x, b.position.y - p.y, b.position.z - p.z) < reach + 0.7)) continue;
      const pr = this.probe(h, pl); if (!pr) continue;
      for (const c of pr.clusters) {
        if (c.segs.length < 4 || c.area < 1.5e-5 || c.x0 < 0.05 || c.x0 > reach) continue;
        c.pr = pr; found.push(c);
      }
    }
    const seen = c => { const w = _sv.copy(p).addScaledVector(dir, c.cx).addScaledVector(slash, c.cy); return !Phys.raycast(p, w, GROUP.STATIC); };
    let sel = [];
    if (heavy) sel = found.filter(c => Math.abs(Math.atan2(c.cy, c.cx)) < 0.95);
    else {
      let best = null;
      for (const c of found) if (c.y0 - 0.022 <= 0 && c.y1 + 0.022 >= 0 && (!best || c.x0 < best.x0)) best = c;
      if (best) {
        sel = [best];
        if (slRegion(best.node.base) === 'hand') for (const c of found) if (c !== best && c.pr === best.pr && c.node === best.node && c.y0 < 0.05 && c.y1 > -0.05) sel.push(c); // neighbouring fingers
      }
    }
    sel = sel.filter(seen);
    const through = sel.filter(c => c.x1 <= reach + 0.25);
    if (sel.length && !through.length) { res.hit = true; res.gash = sel[0]; return res; } // only the tip reaches: a deep slash
    const byH = new Map();
    for (const c of through) { // clothing layers and anything else inside the outline are cut with it
      const list = byH.get(c.pr) || new Set(); byH.set(c.pr, list); list.add(c);
      for (const q of c.pr.clusters) if (q !== c && q.cx > c.x0 - 0.01 && q.cx < c.x1 + 0.01 && q.cy > c.y0 - 0.01 && q.cy < c.y1 + 0.01) list.add(q);
    }
    for (const [pr, list] of byH) {
      const r = this.apply(pr, [...list], pl); if (!r) continue;
      res.hit = true; res.cut++; res.big = res.big || r.big; res.at = r.at;
    }
    return res;
  },

  // world state is frozen by swapping bodies to kinematic: cut them thawed, then freeze the pieces again
  thaw(h, fn) {
    for (const b of this.bodies(h)) if (b.frozen) { setFrozen(b, false); b._timeFrozen = false; }
    const r = fn();
    if (G.physicsFrozen) for (const b of this.bodies(h)) if (!b.removed) { setFrozen(b, true); b._timeFrozen = true; }
    return r;
  },
  apply(pr, sel, pl) { return this.thaw(pr.h, () => this.doCut(pr, sel, pl)); },

  doCut(pr, sel, pl) {
    const { h, S, geo, W, d, dom } = pr, { n, p } = pl, A = geo.attributes, idx = geo.index.array, nv0 = W.length / 3;
    const segOf = new Map(); for (const c of sel) for (const s of c.segs) segOf.set(s.t, s);
    // ---- 1. split crossed triangles; each new point exists once per side (1 = the side the plane normal points to)
    const nLo = [], nHi = [], nF = [], nSide = [], nWeld = [], vKey = new Map(), wKey = new Map(), rim = [new Map(), new Map()], W0 = S.weld;
    let weldN = S.weldN;
    const cutV = (u, v, side, e) => {
      const lo = Math.min(u, v), hi = Math.max(u, v), k = (lo * SL_K + hi) * 2 + side; let i = vKey.get(k);
      if (i === undefined) {
        i = nv0 + nLo.length; vKey.set(k, i); nLo.push(lo); nHi.push(hi); nF.push(d[lo] / (d[lo] - d[hi])); nSide.push(side);
        let a = W0[lo], b = W0[hi]; if (a > b) { const t = a; a = b; b = t; }
        const wk = (a * SL_K + b) * 2 + side; let w = wKey.get(wk); if (w === undefined) wKey.set(wk, w = weldN++);
        nWeld.push(w);
      }
      if (!rim[side].has(e)) rim[side].set(e, i);
      return i;
    };
    const out = [];
    for (const g of geo.groups) {
      const o = out[g.materialIndex] || (out[g.materialIndex] = []);
      for (let t = g.start; t < g.start + g.count; t += 3) {
        const s = g.materialIndex === 2 ? undefined : segOf.get(t);
        if (!s) { o.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
        const up = d[s.L] > 0 ? 1 : 0, a = cutV(s.L, s.M, up, s.e1), b = cutV(s.L, s.N, up, s.e2), a2 = cutV(s.L, s.M, 1 - up, s.e1), b2 = cutV(s.L, s.N, 1 - up, s.e2);
        o.push(s.L, a, b, a2, s.M, s.N, a2, s.N, b2);
      }
    }
    const nv1 = nv0 + nLo.length, weld = new Int32Array(nv1); weld.set(W0); weld.set(nWeld, nv0);
    const dOf = i => i < nv0 ? d[i] : nSide[i - nv0] ? 1e-6 : -1e-6, domOf = i => i < nv0 ? dom(i) : dom(nF[i - nv0] < 0.5 ? nLo[i - nv0] : nHi[i - nv0]);
    // ---- 2. connected pieces of mesh, labelled by the side of the cut they ended up on
    const par = new Int32Array(weldN); for (let i = 0; i < weldN; i++) par[i] = i;
    const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    const used = new Uint8Array(nv1);
    out.forEach((o, m) => {
      for (let t = 0; t < o.length; t += 3) {
        used[o[t]] = used[o[t + 1]] = used[o[t + 2]] = m === 2 ? 2 : 1; if (m === 2) continue;
        const a = find(weld[o[t]]); par[find(weld[o[t + 1]])] = a; par[find(weld[o[t + 2]])] = a;
      }
    });
    const lab = new Uint8Array(weldN); // bit 0: touches the + rim, bit 1: touches the - rim
    for (let i = nv0; i < nv1; i++) lab[find(weld[i])] |= nSide[i - nv0] ? 1 : 2;
    const touched = new Set(); for (const c of sel) for (const nd of c.parts.keys()) touched.add(nd);
    const sideV = (i, r) => { const l = lab[r]; return l === 1 ? 1 : l === 2 ? 0 : l === 3 ? (dOf(i) > 0 ? 1 : 0) : -1; };
    // ---- 3. which body parts are cut through, and which are simply on one side
    const T = new Map();
    for (let i = 0; i < nv1; i++) {
      if (used[i] !== 1) continue;
      const nd = domOf(i), r = find(weld[i]); let s = sideV(i, r); if (lab[r] === 3 && !touched.has(nd)) s = -1;
      let t = T.get(nd); if (!t) T.set(nd, t = { c: [0, 0], e: [0, 0], v: [[], []] });
      if (s < 0) continue;
      t.c[s]++; t.e[s] = Math.max(t.e[s], Math.abs(dOf(i))); t.v[s].push(i);
    }
    const sideOf = nd => { const t = T.get(nd); return !t || t.c[0] + t.c[1] === 0 ? -1 : t.split ? 2 : t.c[1] >= t.c[0] ? 1 : 0; };
    for (const [nd, t] of T) {
      const rg = slRegion(nd.base), thr = SL_THR[rg] || 0.03, few = Math.min(t.c[0], t.c[1]);
      t.split = t.e[0] > thr && t.e[1] > thr && few >= 6 && few > (rg === 'hand' ? 0.01 : 0.04) * (t.c[0] + t.c[1]) && S.frags.length < 26;
    }
    const pivSide = L => { this.nodeToWorld(L.a, L.piv, _sv); return (_sv.x - p.x) * n.x + (_sv.y - p.y) * n.y + (_sv.z - p.z) * n.z; };
    // ---- 4. new rigid bodies for the far side of each part that was cut through
    const bindP = A.position.array, bp = (i, o) => { if (i < nv0) return o.set(bindP[i * 3], bindP[i * 3 + 1], bindP[i * 3 + 2]); const a = nLo[i - nv0] * 3, b = nHi[i - nv0] * 3, f = nF[i - nv0]; return o.set(lerp(bindP[a], bindP[b], f), lerp(bindP[a + 1], bindP[b + 1], f), lerp(bindP[a + 2], bindP[b + 2], f)); };
    const boxOf = vs => { const b = new THREE.Box3(), v = new V3(); for (const i of vs) b.expandByPoint(bp(i, v)); return b; };
    const made = [];
    for (const [nd, t] of T) {
      if (!t.split) continue;
      let L = S.links.find(q => q.b === nd && q.c) || S.links.find(q => q.a === nd && q.c && q.b.base === 'abdomen') || S.links.find(q => q.a === nd && q.c), keep;
      if (L) { const o = L.a === nd ? L.b : L.a, so = sideOf(o); keep = so === 0 || so === 1 ? so : pivSide(L) > 0 ? 1 : 0; } else keep = t.c[1] >= t.c[0] ? 1 : 0;
      const far = 1 - keep, sets = new Map();
      if (slRegion(nd.base) === 'hand') { for (const i of t.v[far]) { const r = find(weld[i]); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(i); } for (const [r, v] of sets) if (v.length < 6) sets.delete(r); } // each finger falls on its own
      if (!sets.size) sets.set(-1, t.v[far]);
      const boxK = boxOf(t.v[keep]), vol = b => { const s = b.getSize(new V3()); return Math.max(1e-7, s.x * s.y * s.z); };
      const boxes = [...sets].map(([r, v]) => [r, boxOf(v)]), total = vol(boxK) + boxes.reduce((a, e) => a + vol(e[1]), 0), m0 = nd.body.mass;
      nd.alt = { side: far, by: new Map(), first: null };
      for (const [r, bx] of boxes) {
        const f = this.makeFrag(h, S, nd, bx, Math.max(0.02, m0 * vol(bx) / total)); made.push(f);
        nd.alt.by.set(r, f); if (!nd.alt.first) nd.alt.first = f;
      }
      this.trimBody(S, nd, boxK, Math.max(0.05, m0 * vol(boxK) / total), p, n, keep);
    }
    const resolve = (nd, r, i) => { if (!nd.alt) return nd; const l = lab[r], s = l === 1 ? 1 : l === 2 ? 0 : dOf(i) > 0 ? 1 : 0; return s !== nd.alt.side ? nd : nd.alt.by.get(r) || nd.alt.first; };
    const onSide = (nd, s) => nd.alt && nd.alt.side === s ? nd.alt.first : nd;
    // ---- 5. joints: severed, or moved to the piece that now holds them
    const links = [], sever = new Map(), addSev = (a, b) => { if (!sever.has(a)) sever.set(a, []); sever.get(a).push(b); if (!sever.has(b)) sever.set(b, []); sever.get(b).push(a); };
    for (const L of S.links) {
      const sa = sideOf(L.a), sb = sideOf(L.b);
      if (sa === 2 && sb === 2) { // lengthwise through both: each half keeps its own joint
        const ds = pivSide(L), nb = this.dirToBind(L.a, n, new V3());
        for (const s of [1, 0]) {
          const a = onSide(L.a, s), b = onSide(L.b, s), want = s ? Math.max(ds, 0.02) : Math.min(ds, -0.02);
          links.push({ j: s === (ds > 0 ? 1 : 0) ? L.j : null, jd: L.jd, a, b, c: null, old: s === (ds > 0 ? 1 : 0) ? L.c : null, piv: L.piv.clone().addScaledVector(nb, want - ds), redo: true });
        }
      } else if (sa === 2 || sb === 2) {
        const o = sa === 2 ? sb : sa, s = o === 0 || o === 1 ? o : pivSide(L) > 0 ? 1 : 0, a = onSide(L.a, s), b = onSide(L.b, s);
        if (a !== L.a || b !== L.b) links.push(Object.assign({}, L, { a, b, old: L.c, redo: true })); else links.push(L);
      } else if (sa >= 0 && sb >= 0 && sa !== sb) { if (L.c) Phys.removeConstraint(L.c); if (L.j) L.j.cut = true; addSev(L.a, L.b); } else links.push(L);
    }
    for (const L of links) if (L.redo) { if (L.old) Phys.removeConstraint(L.old); L.c = h.makeJoint(L.jd, L.a, L.b, L.piv); if (L.j) { L.j.c = L.c; L.j.pb = L.a.body; L.j.cb = L.b.body; } L.old = null; L.redo = false; }
    for (const nd of T.keys()) if (nd.alt) for (const f of nd.alt.by.values()) addSev(nd, f);
    S.links = links; S.weld = weld; S.weldN = weldN;
    // ---- 6. rigid groups (what still hangs together)
    const all = S.nodes.concat(S.frags); all.forEach((nd, i) => { nd.g = i; });
    for (let ch = true; ch;) { ch = false; for (const L of links) if (L.a.g !== L.b.g) { L.a.g = L.b.g = Math.min(L.a.g, L.b.g); ch = true; } }
    const votes = new Map();
    for (let i = 0; i < nv1; i++) if (used[i] === 1) { const r = find(weld[i]), g = resolve(domOf(i), r, i).g; let v = votes.get(r); if (!v) votes.set(r, v = new Map()); v.set(g, (v.get(g) || 0) + 1); }
    const gOf = new Map(); for (const [r, v] of votes) { let b = -1, bn = 0, t = 0; for (const [g, c] of v) { t += c; if (c > bn) { bn = c; b = g; } } gOf.set(r, lab[r] === 3 || bn < 0.8 * t ? -1 : b); } // -1: spans several groups, decide per triangle
    const vg = new Int32Array(nv1);
    for (let i = 0; i < nv1; i++) if (used[i]) { const r = find(weld[i]), g = used[i] === 2 ? -1 : gOf.get(r); vg[i] = g >= 0 ? g : resolve(domOf(i), r, i).g; }
    const dupOf = new Map(), dups = [];
    for (const o of out) if (o) for (let t = 0; t < o.length; t += 3) {
      const a = vg[o[t]], b = vg[o[t + 1]], c = vg[o[t + 2]]; if (a === b && b === c) continue;
      const g = b === c ? b : a; // a triangle never stretches between two pieces
      for (let k = 0; k < 3; k++) { const i = o[t + k]; if (vg[i] === g) continue; const key = i * 4096 + g; let q = dupOf.get(key); if (q === undefined) { q = dups.length; dupOf.set(key, q); dups.push({ i, g }); } o[t + k] = -1 - q; }
    }
    // ---- 7. caps
    const caps = this.capPlan(pr, sel, pl, rim, resolve, find, weld);
    const capV = [];
    for (const c of caps) for (const s of [1, 0]) { c.base = c.base || []; c.base[s] = capV.length; for (let i = 0; i < c.loop.length; i++) { const src = rim[s].get(c.loop[i]); capV.push({ src, c, s, i, g: vg[src] }); } }
    for (const c of caps) { // one outline can belong to several pieces (a sleeve joined to the chest): faces between them go to one side only
      c.fi = [[], []]; const ex = new Map();
      for (const s of [1, 0]) for (const f of c.faces) {
        const q = f.map(i => c.base[s] + i), [a, b, e] = q.map(k => capV[k].g), g = a === b || a === e ? a : b === e ? b : a;
        for (const k of q) { if (capV[k].g === g) { c.fi[s].push(k); continue; } const key = k * 4096 + g; let x = ex.get(key); if (x === undefined) { x = capV.length; ex.set(key, x); capV.push({ ...capV[k], g }); } c.fi[s].push(x); }
      }
    }
    // ---- 8. assemble the new geometry
    const nvF = nv1 + dups.length + capV.length, srcOf = k => k < nv1 ? k : k < nv1 + dups.length ? dups[k - nv1].i : capV[k - nv1 - dups.length].src;
    const g2 = new THREE.BufferGeometry();
    const build = (arr, sz) => {
      const o = new Float32Array(nvF * sz); o.set(arr);
      for (let k = nv0; k < nvF; k++) { const i = srcOf(k); if (i < nv0) for (let q = 0; q < sz; q++) o[k * sz + q] = arr[i * sz + q]; else { const a = nLo[i - nv0] * sz, b = nHi[i - nv0] * sz, f = nF[i - nv0]; for (let q = 0; q < sz; q++) o[k * sz + q] = lerp(arr[a + q], arr[b + q], f); } }
      return o;
    };
    const pos = build(bindP, 3), nor = build(A.normal.array, 3), uv = build(A.uv.array, 2), clo = build(A.aCloth.array, 1), gon = build(A.aGone.array, 1), soak = build(A.aSoak.array, 1);
    const morph = geo.morphAttributes.position.map(a => new THREE.Float32BufferAttribute(build(a.array, 3), 3));
    const SI0 = A.skinIndex.array, SW0 = A.skinWeight.array, SI = new Uint16Array(nvF * 4), SW = new Float32Array(nvF * 4), acc = new Map();
    const eye = b => b >= AV_EYE_R && b < AV_AUX, byG = new Map(); for (const nd of all) { if (!byG.has(nd.g)) byG.set(nd.g, []); byG.get(nd.g).push(nd); }
    for (let k = 0; k < nvF; k++) {
      const i = srcOf(k), g = k < nv1 ? vg[k] : k < nv1 + dups.length ? dups[k - nv1].g : capV[k - nv1 - dups.length].g;
      if (i < nv0 && used[i] === 0) { for (let q = 0; q < 4; q++) { SI[k * 4 + q] = SI0[i * 4 + q]; SW[k * 4 + q] = SW0[i * 4 + q]; } continue; }
      acc.clear(); const r = find(weld[i]); let sum = 0, lostNd = null, lw = 0;
      const add = (v, f) => {
        for (let q = v * 4; q < v * 4 + 4; q++) {
          const w = SW0[q] * f; if (w <= 0) continue; const b = SI0[q], nd = resolve(S.bones[b], r, i);
          if (nd.g !== g) { if (w > lw) { lw = w; lostNd = nd; } continue; }
          const bi = eye(b) && nd === S.bones[b] ? b : nd.bi; acc.set(bi, (acc.get(bi) || 0) + w); sum += w;
        }
      };
      if (i < nv0) add(i, 1); else { add(nLo[i - nv0], 1 - nF[i - nv0]); add(nHi[i - nv0], nF[i - nv0]); }
      if (sum < 0.02) { // nothing it was attached to is in this piece: hand it to the severed neighbour, else to the nearest part
        let nd = lostNd && (sever.get(lostNd) || []).find(q => q.g === g);
        if (!nd) { let bd = Infinity; _sv.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); for (const q of byG.get(g) || all) { const e = q.bind.distanceToSquared(_sv); if (e < bd) { bd = e; nd = q; } } }
        acc.clear(); acc.set(nd.bi, 1); sum = 1;
      }
      const top = acc.size > 4 ? [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4) : [...acc]; let ts = 0; for (const e of top) ts += e[1];
      for (let q = 0; q < top.length; q++) { SI[k * 4 + q] = top[q][0]; SW[k * 4 + q] = top[q][1] / ts; }
    }
    const weld2 = new Int32Array(nvF); for (let k = 0; k < nvF; k++) weld2[k] = weld[srcOf(k)];
    // blood soaks in from the cut edge
    for (let i = 0; i < nv1; i++) {
      if (i >= nv0) { soak[i] = 1; continue; }
      const a = Math.abs(d[i]); if (a > 0.07 || used[i] !== 1 || !lab[find(weld[i])]) continue;
      const wx = W[i * 3] - p.x, wy = W[i * 3 + 1] - p.y, wz = W[i * 3 + 2] - p.z, x = wx * pl.x.x + wy * pl.x.y + wz * pl.x.z, y = wx * pl.y.x + wy * pl.y.y + wz * pl.y.z;
      for (const c of sel) if (x > c.x0 - 0.03 && x < c.x1 + 0.03 && y > c.y0 - 0.03 && y < c.y1 + 0.03) { soak[i] = Math.max(soak[i], 1 - a / 0.07); break; }
    }
    const off = nv1 + dups.length, qb = new V3();
    for (let k = 0; k < capV.length; k++) {
      const v = capV[k], o = off + k, nd = S.bones[SI[o * 4]]; this.dirToBind(nd, n, qb).multiplyScalar(v.s ? -1 : 1);
      nor[o * 3] = qb.x; nor[o * 3 + 1] = qb.y; nor[o * 3 + 2] = qb.z; const t = v.c.uv[v.i]; uv[o * 2] = t[0]; uv[o * 2 + 1] = t[1]; soak[o] = 0; gon[o] = 0;
    }
    const total = out.reduce((a, o) => a + (o ? o.length : 0), 0) + caps.reduce((a, c) => a + c.faces.length * 6, 0), ix = new Uint32Array(total), mats = S.mat0.slice(); while (mats.length < 3) mats.push(S.mat0[1]);
    S.caps.forEach(m => mats.push(m)); let at = 0;
    out.forEach((o, m) => { if (!o || !o.length) return; g2.addGroup(at, o.length, m); for (let t = 0; t < o.length; t++) ix[at++] = o[t] < 0 ? nv1 - 1 - o[t] : o[t]; });
    for (const c of caps) {
      g2.addGroup(at, c.faces.length * 6, mats.length); mats.push(c.mat); S.caps.push(c.mat);
      for (let k = 0; k < c.fi[1].length; k += 3) { const u = c.fi[1], v = c.fi[0]; ix[at++] = off + u[k]; ix[at++] = off + u[k + 1]; ix[at++] = off + u[k + 2]; ix[at++] = off + v[k]; ix[at++] = off + v[k + 2]; ix[at++] = off + v[k + 1]; }
      c.off = off;
    }
    g2.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g2.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g2.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g2.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    g2.setAttribute('aCloth', new THREE.BufferAttribute(clo, 1)); g2.setAttribute('aGone', new THREE.BufferAttribute(gon, 1)); g2.setAttribute('aSoak', new THREE.BufferAttribute(soak, 1));
    if (A.aSuit) { // bathing suit (costume.js); the cut surfaces themselves are not clothing
      const su = build(A.aSuit.array, 4); for (let k = 0; k < capV.length; k++) su[(off + k) * 4 + 3] = 3;
      g2.setAttribute('aSuit', new THREE.BufferAttribute(su, 4));
    }
    g2.setIndex(new THREE.BufferAttribute(ix, 1)); g2.morphAttributes.position = morph; g2.morphTargetsRelative = true; g2.boundingSphere = S.geo0.boundingSphere.clone();
    S.weld = weld2;
    // ---- 9. swap it in
    const mesh = h.vis.mesh; h.cutS = S;
    if (mesh.geometry !== S.geo0) mesh.geometry.dispose();
    mesh.geometry = g2; mesh.material = mats;
    this.bindSkeleton(h, S);
    h.blood.byBone = null;
    // wounds and spurting vessels that sat on the far side move with their piece
    const move = w => { const nd = all.find(q => q.key === w.part); if (nd && nd.alt) { const q = this.nodeToWorld(nd, w.bind, new V3()); if ((q.sub(p).dot(n) > 0 ? 1 : 0) === nd.alt.side) w.part = nd.alt.first.key; } };
    h.blood.wounds.forEach(move); Gore.jets.forEach(j => { if (j.h === h) move(j); }); S.stumps.forEach(move);
    if (pl.torn) for (const c of caps) if (c.area > 4e-4) for (const s of [1, 0]) Wounds.shred(h, S, c, pl, s, rim, pr);
    const r = this.consequences(h, S, caps, pl, T, made, resolve);
    for (const nd of T.keys()) nd.alt = null;
    try { this.boneEnds(h, S, caps, pl, n, SI, off); } catch (e) { console.warn('bone ends', e); }
    return r;
  },

  // outlines to close with a painted cross-section
  capPlan(pr, sel, pl, rim, resolve, find, weld) {
    const { h, px, py, ex, ey, ez } = pr, cand = [], inside = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > y) !== (pts[j].y > y) && x < (pts[j].x - pts[i].x) * (y - pts[i].y) / (pts[j].y - pts[i].y) + pts[i].x) c = !c; return c; };
    for (const c of sel) {
      for (const l of c.loops) if (l.ok && l.area > 1.2e-5) cand.push({ c, loop: l.loop, cloth: l.cloth, area: l.area });
      if (!c.loops.some(l => l.ok && l.area > 0.3 * (c.x1 - c.x0) * (c.y1 - c.y0)) && c.segs.length > 5) { // open clothing: close it with the outline's hull
        const es = [...new Set(c.segs.flatMap(s => [s.e1, s.e2]))].sort((a, b) => px[a] - px[b] || py[a] - py[b]), cr = (o, a, b) => (px[a] - px[o]) * (py[b] - py[o]) - (py[a] - py[o]) * (px[b] - px[o]), half = q => { const r = []; for (const e of q) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], e) <= 0) r.pop(); r.push(e); } r.pop(); return r; };
        const hull = half(es).concat(half(es.reverse())); let a = 0; hull.forEach((u, i) => { const v = hull[(i + 1) % hull.length]; a += px[u] * py[v] - px[v] * py[u]; });
        if (hull.length > 2 && a / 2 > 2e-5) cand.push({ c, loop: hull, cloth: hull.map(() => c.segs.filter(s => s.cloth).length > c.segs.length / 2), area: a / 2 });
      }
    }
    cand.sort((a, b) => b.area - a.area);
    const caps = [];
    for (const q of cand) {
      // drop repeated points
      const keep = [], cl = []; q.loop.forEach((e, i) => { const l = keep[keep.length - 1]; if (l !== undefined && Math.hypot(px[e] - px[l], py[e] - py[l]) < 2e-5) return; if (!rim[0].has(e) || !rim[1].has(e)) return; keep.push(e); cl.push(q.cloth[i]); });
      if (keep.length < 3) continue;
      const pts = keep.map(e => new THREE.Vector2(px[e], py[e])); let mx = 0, my = 0; for (const a of pts) { mx += a.x; my += a.y; } mx /= pts.length; my /= pts.length;
      if (caps.some(k => inside(k.pts, mx, my) && inside(k.pts, pts[0].x, pts[0].y))) continue; // an inner layer
      const faces = []; let tri = []; try { tri = THREE.ShapeUtils.triangulateShape(pts, []); } catch (e) { tri = []; }
      for (const [a, b, c] of tri) { const s = (pts[b].x - pts[a].x) * (pts[c].y - pts[a].y) - (pts[c].x - pts[a].x) * (pts[b].y - pts[a].y); if (Math.abs(s) < 1e-10) continue; faces.push(s > 0 ? [a, b, c] : [a, c, b]); } // counter-clockwise faces against the plane normal
      if (!faces.length) continue; slRelax(pts, faces);
      // body region and how its axes lie in the cut plane
      const tally = new Map(); for (const e of keep) { const nd = pr.dom(rimSrc(pr, rim, e)); tally.set(nd, (tally.get(nd) || 0) + 1); }
      let nd = q.c.node, bn = 0; for (const [k, v] of tally) if (v > bn) { bn = v; nd = k; }
      const cw = new V3(); for (const e of keep) cw.add(_sv.set(ex[e], ey[e], ez[e])); cw.divideScalar(keep.length);
      const cb = this.nodeToBind(nd, cw, new V3()); let rg = slRegion(nd.base);
      if ((nd.base === 'head' && cb.y < h.def.neckY + 0.012 && cb.z < h.avatar.rig.headB.z + 0.06) || (nd.base === 'chest' && cb.y > h.def.neckJ.y - 0.045 && Math.abs(cb.x) < 0.07 && q.area < 0.02)) rg = 'neck';
      const spread = Math.sqrt(q.area / PI); if (rg === 'hand' && spread < 0.0125) rg = 'finger';
      const bq = nd.body.quaternion, qn = _sq.set(bq.x, bq.y, bq.z, bq.w), inPl = v => { v.applyQuaternion(qn); return { x: v.dot(pl.x), y: v.dot(pl.y) }; };
      const fz = inPl(new V3(0, 0, 1)), fx = inPl(new V3(1, 0, 0)), fy = inPl(new V3(0, 1, 0)), ln = v => Math.hypot(v.x, v.y), long = ln(fy) > 0.8 && rg !== 'finger';
      const fw0 = long ? fy : ln(fz) > 0.25 ? fz : fy, l0 = ln(fw0) || 1, fw = { x: fw0.x / l0, y: fw0.y / l0 }, ref = long ? (ln(fz) > ln(fx) ? fz : fx) : fx, sg = -fw.y * ref.x + fw.x * ref.y >= 0 ? 1 : -1, lf = { x: -fw.y * sg, y: fw.x * sg };
      // the bone: where the line between this part's joints crosses the plane
      let ax = { x: mx, y: my }; const r = h.avatar.rig, sd = /L(~|$)/.test(nd.key) ? 'L' : 'R', seg = { upperArm: ['shoulder', 'elbow'], foreArm: ['elbow', 'wrist'], thigh: ['hip', 'knee'], shin: ['knee', 'ankle'] }[rg];
      if (seg) {
        const a = this.nodeToWorld(nd, r[seg[0] + sd], new V3()), b = this.nodeToWorld(nd, r[seg[1] + sd], new V3()), da = a.clone().sub(pl.p).dot(pl.n), db = b.clone().sub(pl.p).dot(pl.n);
        if (Math.abs(da - db) > 1e-4 && !long) { const w = a.lerp(b, clamp(da / (da - db), -0.2, 1.2)).sub(pl.p), X = w.dot(pl.x), Y = w.dot(pl.y); if (inside(pts, X, Y)) ax = { x: lerp(mx, X, 0.75), y: lerp(my, Y, 0.75) }; }
      }
      const art = slPaintSection({ poly: pts, cloth: cl, region: rg, long, side: /L(~|$)/.test(nd.key) ? 1 : /R(~|$)/.test(nd.key) ? -1 : 1, fw, lf, ax, female: h.P.female });
      const mat = Gore.capMat.clone(); mat.userData.rg = rg; mat.map = art.tex; mat.bumpMap = art.tex; mat.bumpScale = pl.torn ? 2.6 : 0.9; if (pl.torn) mat.color.setRGB(0.82, 0.62, 0.6); mat.side = THREE.FrontSide; mat.customProgramCacheKey = () => 'kl-slice-cap';
      caps.push({ ax, loop: keep, pts, faces, uv: (() => { const u = pts.map(art.uv); let a = 1, b = 0, c = 1, d = 0; for (const q of u) { a = Math.min(a, q[0]); b = Math.max(b, q[0]); c = Math.min(c, q[1]); d = Math.max(d, q[1]); } mat.userData.uvb = [a, b, c, d]; return u; })(), mat, art, rg, nd, cw, area: q.area, spread, cloth: cl.filter(Boolean).length > cl.length / 2 });
    }
    return caps;
    function rimSrc(pr2, rm, e) { const s = pr2.eSrc || (pr2.eSrc = new Map()); let v = s.get(e); if (v === undefined) { for (const c of pr2.clusters) for (const q of c.segs) { if (!s.has(q.e1)) s.set(q.e1, q.M); if (!s.has(q.e2)) s.set(q.e2, q.N); } v = s.get(e); } return v; }
  },

  // ------------------------------------------------------------ bodies
  makeFrag(h, S, nd, box, mass) {
    const c = box.getCenter(new V3()), s = box.getSize(new V3()), b0 = nd.body, key = nd.base + '~' + (++S.seq);
    const b = new CANNON.Body({ mass, material: Phys.mats.human, collisionFilterGroup: GROUP.HUMAN, collisionFilterMask: GROUP.STATIC | GROUP.PROP | GROUP.PLAYER, linearDamping: 0.05, angularDamping: 0.3, allowSleep: false });
    this.boxShape(b, s, new CV3(0, 0, 0));
    const w = this.nodeToWorld(nd, c, new V3()); b.position.set(w.x, w.y, w.z); b.quaternion.copy(b0.quaternion);
    const rel = new CV3(w.x - b0.position.x, w.y - b0.position.y, w.z - b0.position.z), av = b0.angularVelocity.cross(rel);
    b.velocity.set(b0.velocity.x + av.x, b0.velocity.y + av.y, b0.velocity.z + av.z); b.angularVelocity.copy(b0.angularVelocity);
    b.ud = { type: 'human', human: h, part: key }; b.addEventListener('collide', e => h.onCollide(key, b, e)); Phys.add(b, true); b.solidT = G.time + 0.45;
    const bone = new THREE.Bone(); bone.position.copy(w); h.vis.root.add(bone);
    const f = { key, base: nd.base, body: b, bind: c, bi: S.bones.length, bone }; f.part = { name: key, body: b, def: { pos: c, mass }, bi: f.bi };
    h.parts[key] = f.part; S.frags.push(f); S.bones.push(f);
    return f;
  },
  boxShape(b, s, off) {
    const m = 0.0065; b.addShape(new CANNON.Box(new CV3(Math.max(m, s.x * 0.43), Math.max(m, s.y * 0.46), Math.max(m, s.z * 0.43))), off);
  },
  // the side that keeps the original body: drop the shapes beyond the cut
  trimBody(S, nd, box, mass, p, n, keep) {
    const b = nd.body;
    if (!nd.bone && !S.saved.has(b)) S.saved.set(b, { sh: b.shapes.slice(), of: b.shapeOffsets.map(v => v.clone()), or: b.shapeOrientations.map(q => q.clone()), mass: b.mass, boost: nd.part.def.boost });
    const c = box.getCenter(new V3()).sub(nd.bind), s = box.getSize(new V3()), keepS = [];
    b.shapes.forEach((sh, i) => { if (!(sh instanceof CANNON.Sphere)) return; const w = b.pointToWorldFrame(b.shapeOffsets[i]), q = (w.x - p.x) * n.x + (w.y - p.y) * n.y + (w.z - p.z) * n.z; if ((q > 0 ? 1 : 0) === keep && Math.abs(q) > sh.radius * 0.4) keepS.push([sh, b.shapeOffsets[i].clone()]); });
    b.shapes.length = b.shapeOffsets.length = b.shapeOrientations.length = 0;
    if (keepS.length) for (const [sh, o] of keepS) b.addShape(sh, o); else this.boxShape(b, s, new CV3(c.x, c.y, c.z));
    goreSetMass(b, mass, nd.part.def.boost || 1); b.updateBoundingRadius(); b.aabbNeedsUpdate = true;
  },
  bindSkeleton(h, S) {
    const mesh = h.vis.mesh, bones = S.skel0.bones.concat(S.frags.map(f => f.bone)), inv = S.skel0.boneInverses.concat(S.frags.map(f => new THREE.Matrix4().makeTranslation(-f.bind.x, -f.bind.y, -f.bind.z)));
    if (h.vis.skeleton !== S.skel0) h.vis.skeleton.dispose();
    const sk = new THREE.Skeleton(bones, inv); mesh.bind(sk, mesh.bindMatrix); h.vis.skeleton = sk;
    if (h.vis.stump) h.vis.stump.bind(sk, mesh.bindMatrix);
  },

  // ------------------------------------------------------------ what it does to the subject
  // a sliver of collar and shoulder that came off with the head still counts as the neck
  collar(h, S, q) { return q.base === 'chest' && q.key !== 'chest' && q.g === S.nodes[BI.head].g && q.body.mass < 0.25 * h.def.parts.chest.mass; },
  consequences(h, S, caps, pl, T, made, resolve) {
    const core = S.nodes[BI.chest].g, wasDead = !!(h.slain || h.headless), lostBefore = new Set(S.lost), slash = pl.push || pl.y, force = pl.force || 1;
    const vital = ['head', 'abdomen', 'pelvis', 'chest'], splitVital = vital.filter(v => S.frags.some(f => f.base === v && !this.collar(h, S, f))), off = vital.filter(v => S.nodes[BI[v]].g !== core);
    S.lost = new Set(); for (const nd of S.nodes.concat(S.frags)) if (nd.g !== core) S.lost.add(nd.key);
    for (const nd of S.nodes) if (S.lost.has(nd.key)) h.cond[nd.key] = 0; else if (S.frags.some(f => f.base === nd.key)) h.cond[nd.key] = Math.min(h.cond[nd.key], slRegion(nd.key) === 'hand' ? 45 : 20);
    h.noLeg = ['L', 'R'].some(q => ['thigh', 'shin', 'foot'].some(b => S.lost.has(b + q) || S.frags.some(f => f.base === b + q)));
    for (const j of h.joints) j.limp = !j.cut && S.lost.has(j.def.child);
    // detached pieces: free to collide with people again once they are clear, and given a push by the blade
    const freed = new Set(); for (const nd of S.nodes.concat(S.frags)) if (nd.g !== core && (!lostBefore.has(nd.key) || made.includes(nd))) freed.add(nd);
    for (const nd of freed) {
      const b = nd.body, m = b.mass, q = _sv.set(b.position.x, b.position.y, b.position.z).sub(pl.p).dot(pl.n) > 0 ? 1 : -1, k = clamp(1.9 - m * 0.12, 0.35, 1.9) * force;
      b.collisionFilterMask &= ~GROUP.HUMAN; b.solidT = G.time + 0.45;
      b.velocity.x += slash.x * k + pl.n.x * q * 0.5 * k; b.velocity.y += Math.max(0, slash.y * k) + pl.n.y * q * 0.5 * k + 0.35 * k; b.velocity.z += slash.z * k + pl.n.z * q * 0.5 * k;
      if (m < 7) { const w = 5 * Math.min(k, 3); b.angularVelocity.x += rand(-w, w); b.angularVelocity.y += rand(-w, w); b.angularVelocity.z += rand(-w, w); }
    }
    // ---- bleeding from both cut surfaces
    let shock = 0, big = false;
    for (const c of caps) {
      const rate = SL_BLEED[c.rg] || 10, name = pl.torn ? 'Torn off' : c.rg === 'neck' ? 'Decapitated' : /chest|abdomen|pelvis/.test(c.rg) ? 'Cut in half' : c.rg === 'finger' ? 'Finger severed' : c.rg === 'head' ? 'Head cut open' : 'Severed';
      big = big || rate > 20; shock = Math.max(shock, c.rg === 'finger' ? 8 : c.rg === 'hand' || c.rg === 'foot' ? 30 : 55);
      for (const s of [1, 0]) {
        // the piece this cap belongs to: the node carrying most of its rim
        const tally = new Map(), si = h.vis.mesh.geometry.attributes.skinIndex.array, o = c.off + c.base[s];
        for (let i = 0; i < c.loop.length; i++) { const nd = S.bones[si[(o + i) * 4]]; tally.set(nd, (tally.get(nd) || 0) + 1); }
        const nd = [...tally].sort((a, b) => b[1] - a[1])[0][0], out = pl.n.clone().multiplyScalar(s ? -1 : 1), nB = this.dirToBind(nd, out, new V3()), bind = this.nodeToBind(nd, c.cw, new V3()), alive = nd.g === core;
        if (alive) {
          const w = { part: nd.key, region: c.rg === 'neck' ? 'neck' : slRegion(nd.key), kind: 0, bind, nBind: nB, rate0: rate, age: 0, tau: /neck|chest|abdomen|pelvis|head/.test(c.rg) ? 22 : 85, vol: 0, sev: 1.6, core: 0, R: Math.min(0.05, c.spread * 0.9),
            seed: rand(0, 100), down: new V3(0, -1, 0), drip: 0, poolT: 0.1, wet: 1, tan: new V3(1, 0, 0), keep: true, label: name };
          Blood.pushWound(h, w);
        } else S.stumps.push({ part: nd.key, bind, nBind: nB, rate: rate * 0.5, tau: /neck|chest|abdomen|pelvis/.test(c.rg) ? 12 : 7, t: 0, acc: 0, tick: rand(0, 0.1), last: null });
        for (const j of c.art.jets) { // arteries: strong pulses on the side the heart feeds, a short gush on the other
          if (j.amp < 0.1) continue;
          const wpt = pl.p.clone().addScaledVector(pl.x, j.x).addScaledVector(pl.y, j.y).addScaledVector(out, 0.003);
          Gore.jets.push({ h, part: nd.key, bind: this.nodeToBind(nd, wpt, new V3()), nBind: nB.clone(), t: 0, dur: alive && !wasDead ? rand(6, 10) * (0.5 + 0.5 * j.amp) : 1.4, hr: rand(1.4, 1.9), ph: rand(0, 0.4), acc: 0, floorT: 0, floorY: 0, floorN: new V3(0, 1, 0), amp: j.amp * (alive && !wasDead ? 1 : 0.35), cut: S });
        }
      }
      // blood thrown off along the stroke
      const pw = clamp(0.5 + c.spread * 9, 0.5, 1.5); Blood.spray(c.cw, slash, slash, Math.round(8 + 190 * c.spread), pw, false); Blood.castOff(c.cw, slash, pl.x, Math.round(5 + 60 * c.spread));
    }
    // ---- the living
    const dead = splitVital.length || off.length;
    if (dead) {
      h.slain = off.includes('head') && off.length === 1 && !splitVital.length ? 'Deceased - decapitated' : splitVital.length === 1 && splitVital[0] === 'head' ? 'Deceased - head cut' : 'Deceased - cut in half';
      h.consciousness = -100; h.vitality = 0; h.pain = 0; h.knockOut();
    } else if (!wasDead && freed.size) {
      h.pain = 100; h.consciousness = Math.max(5, h.consciousness - shock * 0.6);
      SFX.scream(h.center(), h.voice, shock > 20);
      { const b = [...S.lost].map(q => q.replace(/~.*$/, '')); if (h.noLeg && !h.saidLeg) { h.saidLeg = true; h.saidT = -99; Talk.say(h, 'lostLeg', { p: 5, part: 'thighL' }); } else if (b.some(q => /^(upperArm|foreArm|hand)/.test(q)) && !h.saidArm) { h.saidArm = true; h.saidT = -99; Talk.say(h, 'lostArm', { p: 5, part: 'foreArmL' }); } }
      if (h.noLeg) h.fall(); else if (h.state === 'active') h.knock(shock > 20 ? 1.9 : 0.8, _sv.copy(slash).setY(0).normalize());
    }
    return { big, at: caps.length ? caps[0].cw : null, dead };
  },

  // ------------------------------------------------------------ per frame
  sync(h, alpha) { for (const f of h.cutS.frags) { interpBody(f.body, alpha, h._p, h._q); f.bone.position.copy(h._p); f.bone.quaternion.copy(h._q); } },
  update(dt) {
    for (const h of G.humans) {
      const S = h.cutS; if (!S) continue;
      for (const b of this.bodies(h)) if (b.solidT && G.time > b.solidT) { b.solidT = 0; b.collisionFilterMask |= GROUP.HUMAN; }
      for (const s of S.stumps) { // severed pieces empty out: pools where they lie, a trail where they roll or are carried
        s.t += dt; const r = s.rate * Math.exp(-s.t / s.tau); if (r < 0.15 || !h.parts[s.part]) continue;
        s.acc += r * dt; s.tick -= dt; if (s.tick > 0) continue; s.tick = 0.09;
        Blood.toWorld(h, s, _sv, null); const v = h.parts[s.part].body.velocity, sp = Math.hypot(v.x, v.y, v.z);
        const f = Phys.raycast(_sv, _sv2.copy(_sv).add({ x: 0, y: -3, z: 0 }), GROUP.STATIC); if (!f) continue;
        if (sp < 0.3) { Blood.feedPool(h, _sv, s.acc); s.acc = 0; } else if (f.distance < 0.16) {
          if (s.last && s.last.distanceTo(f.point) > 0.02 && s.last.distanceTo(f.point) < 0.5) Blood.smear(s.last, f.point, f.normal, clamp(0.02 + s.acc * 0.01, 0.02, 0.07));
          s.last = f.point.clone(); s.acc *= 0.6;
        } else { s.last = null; Blood.drip(_sv, v, f, 1 + Math.round(Math.min(3, s.acc))); s.acc *= 0.5; }
      }
    }
  },
  // a severed piece, or a stump, hits something: wet mark and droplets
  onImpact(h, part, body, e, v) {
    if (!Blood.enabled || e.body.type !== CANNON.Body.STATIC || v < 0.9 || G.time - (body.splatT || 0) < 0.14) return;
    const s = h.cutS.stumps.filter(q => q.part === part).reduce((a, q) => Math.max(a, Math.exp(-q.t / (q.tau * 2.5))), 0); if (s < 0.05) return;
    body.splatT = G.time; const c = e.contact, me = c.bi === body, ri = me ? c.ri : c.rj, k = me ? -1 : 1, nn = new V3(c.ni.x * k, c.ni.y * k, c.ni.z * k);
    const at = new V3(body.position.x + ri.x, body.position.y + ri.y, body.position.z + ri.z), m = body.mass;
    Blood.splat(at, nn, clamp(0.035 + 0.02 * Math.sqrt(m) + v * 0.008, 0.03, 0.16) * (0.5 + 0.5 * s), toT(body.velocity)); SFX.splat(at, clamp(v / 7, 0.2, 1));
  },

  // ------------------------------------------------------------ undoing it
  // a severed head hit by the shotgun: destroyed outright
  burstHead(h, dir, point) {
    const S = h.cutS, g = S.nodes[BI.head].g, all = S.nodes.concat(S.frags), mine = all.filter(q => q.g === g); if (mine.some(q => q.base !== 'head' && !this.collar(h, S, q))) return false;
    const geo = h.vis.mesh.geometry, idx = geo.index.array, SI = geo.attributes.skinIndex.array, ids = new Set(mine.map(q => q.bi)); ids.add(AV_EYE_R); ids.add(AV_EYE_L);
    const ix = [], gr = []; for (const q of geo.groups) { const st = ix.length; for (let t = q.start; t < q.start + q.count; t += 3) if (!ids.has(SI[idx[t] * 4])) ix.push(idx[t], idx[t + 1], idx[t + 2]); if (ix.length > st) gr.push([st, ix.length - st, q.materialIndex]); }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); geo.clearGroups(); for (const q of gr) geo.addGroup(...q);
    Gore.shatter(h, S.nodes[BI.head].body, dir); Gore.burst(toT(S.nodes[BI.head].body.position), dir);
    for (const q of mine) { if (Grabber.active && Grabber.active.body === q.body) Grabber.release(false); Phys.remove(q.body); S.gone.push(q.body); }
    S.stumps = S.stumps.filter(s => !mine.some(q => q.key === s.part)); Gore.jets = Gore.jets.filter(j => !(j.h === h && mine.some(q => q.key === j.part)));
    h.slain = 'Deceased - head destroyed'; SFX.gore(point); return true;
  },
  restore(h) {
    const S = h.cutS; if (!S) return;
    const held = Grabber.active && Grabber.active.body.ud; if (held && held.human === h) Grabber.release(false); // a carried piece goes back to its owner
    this.thaw(h, () => {
      const mesh = h.vis.mesh;
      for (const L of S.links) if (L.c) Phys.removeConstraint(L.c);
      for (const b of S.gone) if (!S.frags.some(f => f.body === b)) { b.removed = false; Phys.add(b, true); }
      for (const f of S.frags) { if (!f.body.removed) Phys.remove(f.body); h.vis.root.remove(f.bone); delete h.parts[f.key]; }
      for (const [b, s] of S.saved) { b.shapes.length = b.shapeOffsets.length = b.shapeOrientations.length = 0; s.sh.forEach((q, i) => b.addShape(q, s.of[i], s.or[i])); goreSetMass(b, s.mass, s.boost); b.updateBoundingRadius(); b.aabbNeedsUpdate = true; }
      for (const p of h.partList) { p.body.solidT = 0; p.body.collisionFilterMask |= p.body.collisionFilterGroup ? GROUP.HUMAN : 0; }
      for (const j of h.joints) { const a = { body: h.parts[j.def.parent].body, bind: h.def.parts[j.def.parent].pos }, b = { body: h.parts[j.def.child].body, bind: h.def.parts[j.def.child].pos }; j.pb = a.body; j.cb = b.body; j.cut = j.limp = false; j.c = h.makeJoint(j.def, a, b, j.def.pos); }
      this.dispose(h); mesh.geometry = S.geo0; mesh.material = S.mat0; mesh.bind(S.skel0, mesh.bindMatrix); h.vis.skeleton = S.skel0; h.blood.byBone = null;
      Gore.jets = Gore.jets.filter(j => j.h !== h); h.cutS = null; h.slain = null; h.noLeg = false; h.saidLeg = h.saidArm = false;
      // whole again, standing where the body lay
      const c = h.parts.pelvis.body.position, f = Phys.raycast(new V3(c.x, c.y + 0.6, c.z), new V3(c.x, c.y - 6, c.z), GROUP.STATIC | GROUP.PROP);
      h.resetAt(new V3(c.x, (f ? f.point.y : c.y - 0.9) + 0.02, c.z), h.heading); h.syncVisual(1);
    });
  },
  dispose(h) {
    const S = h.cutS; if (!S) return;
    if (h.vis.mesh.geometry !== S.geo0) h.vis.mesh.geometry.dispose();
    for (const m of S.dress || []) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
    for (const m of S.caps) { if (m.map) m.map.dispose(); m.dispose(); }
    if (h.vis.skeleton !== S.skel0) h.vis.skeleton.dispose();
  },
  // build the cap shader during loading (the avatar mesh has facial shapes, so it needs its own variant)
  prewarm(h, render) {
    slTiles(); if (this._warm) { const mesh = h.vis.mesh, g0 = mesh.geometry, m0 = mesh.material, g = g0.clone(); g.addGroup(0, 3, 3); const ms = m0.slice(); while (ms.length < 3) ms.push(m0[1]); ms.push(this._warm); mesh.geometry = g; mesh.material = ms; render(); mesh.geometry = g0; mesh.material = m0; g.dispose(); return; }
    const mesh = h.vis.mesh, g0 = mesh.geometry, m0 = mesh.material, g = g0.clone(), tx = slPaintSection({ poly: [{ x: 0, y: 0 }, { x: 0.05, y: 0 }, { x: 0.05, y: 0.05 }, { x: 0, y: 0.05 }], cloth: [false, true, false, true], region: 'upperArm', side: 1, fw: { x: 0, y: 1 }, lf: { x: 1, y: 0 }, ax: { x: 0.025, y: 0.025 } }).tex;
    const mat = Gore.capMat.clone(); mat.map = mat.bumpMap = tx; mat.side = THREE.FrontSide; mat.customProgramCacheKey = () => 'kl-slice-cap';
    g.addGroup(0, 3, 3); const ms = m0.slice(); while (ms.length < 3) ms.push(m0[1]); ms.push(mat); mesh.geometry = g; mesh.material = ms;
    render(); mesh.geometry = g0; mesh.material = m0; g.dispose(); this._warm = mat; // kept, so the compiled program stays
  },
};

// ---------------------------------------------------------------- cut limbs: the bone stands out of the stump
// Cut muscle pulls back, the bone does not: on an arm or leg a short, jagged end of bone sticks out of both
// sides of the cut. It rides on the piece like anything stuck to it and goes away when the person is healed.
const SL_BONE_R = { upperArm: 0.0115, foreArm: 0.0085, thigh: 0.0145, shin: 0.0125 };
let _slBoneMat = null, _slMarrowMat = null;
Slice.boneEnds = function (h, S, caps, pl, n, SI, off) {
  if (!Gore.enabled) return; S.stubs = S.stubs || [];
  if (!_slBoneMat) { _slBoneMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4, side: THREE.DoubleSide }); _slMarrowMat = new THREE.MeshStandardMaterial({ color: 0x6a140d, roughness: 0.55, emissive: 0x1a0302 }); }
  for (const c of caps) {
    const R0 = SL_BONE_R[c.rg]; if (!R0 || c.spread < R0 * 1.8) continue; const R = R0 * (h.P.female ? 0.9 : 1) * clamp(c.spread / 0.05, 0.75, 1.15);
    const at = pl.p.clone().addScaledVector(pl.x, c.ax.x).addScaledVector(pl.y, c.ax.y);
    for (const s of [1, 0]) {
      const k = c.base[s]; if (k === undefined) continue; const nd = S.bones[SI[(off + k) * 4]]; if (!nd || !nd.body) continue;
      const dir = n.clone().multiplyScalar(s ? -1 : 1).normalize(), len = rand(0.012, 0.026), m = slBoneEnd(R, len);
      const q = new Q4().setFromUnitVectors(new V3(0, 1, 0), dir).multiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), rand(0, 6.28)));
      const st = new Sticker('bone', m, nd.body, at.clone().addScaledVector(dir, -0.004), q); S.stubs.push(st);
    }
  }
};
function slBoneEnd(R, len) {
  const g = new THREE.CylinderGeometry(R * 0.95, R * 1.04, len, 14, 3, true); g.translate(0, len / 2, 0); const P = g.attributes.position, col = new Float32Array(P.count * 3), red = new THREE.Color('#9a3a30'), ivory = new THREE.Color('#e4d8bf'), t = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), a = Math.atan2(P.getZ(i), P.getX(i)); if (y > len * 0.99) P.setY(i, len * (0.72 + 0.28 * Math.abs(Math.sin(a * 2.5 + R * 400))) + rand(-0.12, 0.08) * len); // a broken, jagged end
    const k = smoothstep(0.1, 0.65, P.getY(i) / len); t.copy(red).lerp(ivory, k * rand(0.85, 1)); col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const grp = new THREE.Group(), tube = new THREE.Mesh(g, _slBoneMat); tube.castShadow = true; grp.add(tube);
  const mw = new THREE.Mesh(new THREE.CircleGeometry(R * 0.6, 12), _slMarrowMat); mw.rotation.x = -Math.PI / 2; mw.position.y = len * 0.66; grp.add(mw); // marrow, a little way down the shaft
  const wall = new THREE.Mesh(new THREE.RingGeometry(R * 0.6, R * 0.97, 14), _slBoneMat); wall.rotation.x = -Math.PI / 2; wall.position.y = len * 0.68; grp.add(wall); // the hard outer wall seen end-on
  const wc = new Float32Array(wall.geometry.attributes.position.count * 3); for (let i = 0; i < wc.length; i += 3) { wc[i] = 0.88; wc[i + 1] = 0.83; wc[i + 2] = 0.72; } wall.geometry.setAttribute('color', new THREE.BufferAttribute(wc, 3));
  return grp;
}
{ // healed or gone: the bone ends go too. Fresh cuts are wet and glossy and darken as they dry
  const rs = Slice.restore, dp = Slice.dispose, up = Slice.update, drop = h => { if (h.cutS && h.cutS.stubs) { for (const s of h.cutS.stubs) s.remove(); h.cutS.stubs.length = 0; } };
  Slice.restore = function (h) { drop(h); return rs.apply(this, arguments); };
  Slice.dispose = function (h) { drop(h); return dp.apply(this, arguments); };
  Slice.update = function (dt) {
    const r = up.apply(this, arguments); this._dryT = (this._dryT || 0) - dt; if (this._dryT > 0) return r; this._dryT = 0.5;
    for (const h of G.humans) { const S = h.cutS; if (!S || !S.caps) continue; for (const m of S.caps) { const u = m.userData; if (u.t0 === undefined) { u.t0 = G.time; u.c0 = m.color.clone(); } const k = clamp((G.time - u.t0) / 90, 0, 1); m.clearcoat = 0.65 - 0.55 * k; m.clearcoatRoughness = 0.15 + 0.4 * k; m.roughness = 0.36 + 0.3 * k; m.color.copy(u.c0).multiplyScalar(1 - 0.3 * k); } }
    return r;
  };
}