'use strict';
// ---------------------------------------------------------------------------
// Head destruction and loose remains.
// A close shotgun blast to a test subject's head destroys it. The head breaks
// into fragments of itself (skin, hair and bone, cut from that person's own
// head model) that tumble, leave spatter wherever they land, slide down walls
// and stay on the floor. Blood mist and droplets fly out along the shot,
// surfaces around are sprayed, and a torn neck stump is left behind.
// - The skin shaders (blood.js) cut the head away along a ragged edge in the
//   body's bind-pose space, so the stump follows the ragdoll exactly.
// - The stump is a skinned cap showing a cross-section of the neck: skin, fat,
//   muscle groups, the cervical vertebra with the spinal cord, the windpipe,
//   gullet, thyroid, carotid arteries and jugular veins.
// - The carotids spurt with the last heartbeats; the stump bleeds out into a pool.
// Revive & heal (R) restores the head. Toggle: Settings > Simulation >
// Dismemberment (needs Blood & wounds). Sword cuts are in slice.js.
// ---------------------------------------------------------------------------
const GORE_BINS = 48;
const GORE_RINGS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78, 0.85, 0.91, 0.97];
const GORE_MAX_CHUNKS = 320, GORE_MAX_PIECES = 150; // small bits, head fragments
const GORE_PIECES = 17; // fragments per head

// torn skin edge height above the cut plane (same formula as klRag() in blood.js)
function goreRag(a, s) { return 0.005 + 0.013 * (0.5 + 0.5 * (0.55 * Math.sin(3 * a + s) + 0.3 * Math.sin(7 * a + 2.3 * s) + 0.15 * Math.sin(17 * a + 4.1 * s))); }

// stump surface relief (m) at normalised cross-section coordinates (x: subject's left, y: forward)
function goreBump(x, y, seed) {
  const rho = Math.hypot(x, y), edge = 1 - smoothstep(0.8, 0.97, rho);
  let h = 0.003 * (1 - rho * rho);                                            // retracted muscle, slightly domed
  h += 0.006 * (1 - smoothstep(0.12, 0.24, Math.hypot(x / 1.25, y + 0.12)));   // vertebral body stands proud
  h += 0.004 * (1 - smoothstep(0.08, 0.16, Math.hypot(x, y + 0.39)));         // arch around the spinal cord
  h -= 0.008 * (1 - smoothstep(0.05, 0.11, Math.hypot(x, y - 0.49)));         // open windpipe
  h += 0.0045 * (fbm(x * 3.5 + seed, y * 3.5 - seed, 3, 7, 0) - 0.5) * 2;     // torn, uneven tissue
  h += 0.0018 * (fbm(x * 11 - seed, y * 11 + seed, 2, 13, 0) - 0.5) * 2;
  return h * edge;
}

function goreSetMass(b, m, boost) {
  b.mass = m; b.updateMassProperties();
  if (boost && boost !== 1) { b.inertia.scale(boost, b.inertia); b.invInertia.set(1 / b.inertia.x, 1 / b.inertia.y, 1 / b.inertia.z); b.updateInertiaWorld(true); }
}

const GORE_NECK_COLORS = { skin: '#b9877a', fat: '#c09358', muscle: '#7e1711', muscle2: '#8c2018', fascia: '#a35a50', marrow: '#8a352c', bone: '#d0be9c', vessel: '#2c0303',
  cord: '#d3c1ac', dura: '#b8a18c', grey: '#b08a82', gullet: '#8a3430', dark: '#160202', mucosa: '#94403a', cart: '#c6bcb0', airway: '#0f0202', thyroid: '#62201a',
  artWall: '#b9837a', vein: '#330915', veinWall: '#743a43', nerve: '#cdbda4' };
// cross-section of the neck on the unit disc (x: subject's left, y: forward); X, Y, L map positions and lengths to the canvas.
// bare: only the inner anatomy (the caller paints skin, fat and the muscle ground)
function gorePaintNeck(ctx, X, Y, L, C, bare) {
    const up = Y(1) < Y(0) ? 1 : -1; // arcs are drawn in canvas angles: the back of the neck is down, unless y is not flipped
    const line = (x0, y0, x1, y1, w, col) => { ctx.beginPath(); ctx.moveTo(X(x0), Y(y0)); ctx.lineTo(X(x1), Y(y1)); ctx.strokeStyle = col; ctx.lineWidth = L(w); ctx.lineCap = 'round'; ctx.stroke(); };
    // a wobbly closed outline (torn tissue is never a clean ellipse)
    const blob = (x, y, rx, ry, rot, seed, amp, fill, stroke, lw, alpha) => {
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const a = k / 40 * PI * 2, f = 1 + amp * (fbm(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3 - seed, 2, 29, 0) - 0.5) * 2;
        const ex = Math.cos(a) * rx * f, ey = Math.sin(a) * ry * f, c = Math.cos(rot), s = Math.sin(rot);
        const px = X(x + ex * c - ey * s), py = Y(y + ex * s + ey * c);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.globalAlpha = alpha || 1;
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = L(lw); ctx.stroke(); }
      ctx.globalAlpha = 1;
    };
    if (!bare) {
      ctx.fillStyle = C.muscle; ctx.fillRect(X(-1.2), Math.min(Y(1.2), Y(-1.2)), L(2.4), L(2.4));
      blob(0, 0, 1.08, 1.08, 0, 1, 0.02, C.skin);
      blob(0, 0, 0.972, 0.972, 0, 2, 0.015, C.fat);
      blob(0, 0, 0.935, 0.935, 0, 3, 0.02, C.muscle);
    }
    // muscle groups, faintly separated by fascia
    for (const sx of [-1, 1]) {
      blob(0.56 * sx, 0.2, 0.23, 0.13, -0.55 * sx, 4 + sx, 0.12, C.muscle2, C.fascia, 0.007, 0.8);  // sternocleidomastoid
      blob(0.36 * sx, -0.17, 0.2, 0.15, 0.35 * sx, 6 + sx, 0.15, null, C.fascia, 0.006, 0.45);      // scalene and longus muscles
      blob(0.3 * sx, -0.63, 0.33, 0.17, 0.5 * sx, 8 + sx, 0.12, C.muscle2, C.fascia, 0.007, 0.7);   // deep muscles of the back of the neck
    }
    ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.arc(X(0), Y(0), L(0.8), up > 0 ? PI * 0.12 : -PI * 0.88, up > 0 ? PI * 0.88 : -PI * 0.12); ctx.strokeStyle = C.fascia; ctx.lineWidth = L(0.007); ctx.stroke(); ctx.globalAlpha = 1; // trapezius
    // cervical vertebra (cracked by the blast): body, transverse processes with the vertebral arteries, arch and spinous process
    blob(0, -0.12, 0.21, 0.165, 0, 11, 0.06, C.marrow, C.bone, 0.03);
    for (const sx of [-1, 1]) { line(0.15 * sx, -0.15, 0.33 * sx, -0.21, 0.06, C.bone); blob(0.255 * sx, -0.175, 0.024, 0.024, 0, 12 + sx, 0.1, C.vessel); }
    blob(0, -0.39, 0.115, 0.1, 0, 14, 0.06, null, C.bone, 0.045);
    line(0, -0.49, 0.01, -0.64, 0.055, C.bone);
    line(-0.05, -0.02, 0.07, -0.21, 0.006, C.dark); // fracture line
    // spinal cord in its sheath
    blob(0, -0.39, 0.083, 0.07, 0, 15, 0.05, C.cord, C.dura, 0.01);
    blob(0, -0.39, 0.045, 0.03, 0, 16, 0.15, C.grey, null, 0, 0.6);
    // gullet (collapsed), behind the windpipe
    blob(0, 0.215, 0.13, 0.055, 0, 17, 0.1, C.gullet); blob(0, 0.215, 0.08, 0.01, 0, 18, 0.2, C.dark);
    // thyroid lobes either side of the windpipe
    for (const sx of [-1, 1]) blob(0.2 * sx, 0.5, 0.07, 0.12, 0.35 * sx, 19 + sx, 0.12, C.thyroid);
    // windpipe: mucosa, cartilage ring open at the back, dark airway
    blob(0, 0.49, 0.125, 0.115, 0, 22, 0.06, C.mucosa);
    ctx.beginPath(); ctx.arc(X(0), Y(0.49), L(0.14), up > 0 ? PI * 0.68 : -PI * 0.32, up > 0 ? PI * 2.32 : PI * 1.32); ctx.strokeStyle = C.cart; ctx.lineWidth = L(0.03); ctx.stroke();
    blob(0, 0.49, 0.095, 0.085, 0, 23, 0.08, C.airway);
    // great vessels and the vagus nerves
    for (const sx of [-1, 1]) {
      blob(0.3 * sx, 0.24, 0.056, 0.056, 0, 24 + sx, 0.06, C.artWall); blob(0.3 * sx, 0.24, 0.032, 0.032, 0, 26 + sx, 0.1, C.dark);  // common carotid artery
      blob(0.435 * sx, 0.19, 0.075, 0.042, 0.3 * sx, 28 + sx, 0.15, C.vein, C.veinWall, 0.006);                                     // internal jugular vein (collapsed)
      blob(0.37 * sx, 0.14, 0.016, 0.016, 0, 30 + sx, 0.1, C.nerve);
    }
    // torn muscle: ragged dark fissures running in from the edge
    for (let i = 0; i < 18; i++) {
      const a = rand(0, PI * 2), r0 = rand(0.55, 0.92), r1 = r0 - rand(0.08, 0.3);
      ctx.globalAlpha = rand(0.35, 0.7);
      line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a + rand(-0.15, 0.15)) * r1, Math.sin(a + rand(-0.15, 0.15)) * r1, rand(0.006, 0.016), C.dark);
    }
    ctx.globalAlpha = 1;
}

// the shotgun stump: painted cross-section (colour + bump), front of the neck at the top
function goreStumpTextures() {
  const W = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = W; return c; };
  const X = x => (0.5 + 0.5 * x) * W, Y = y => (0.5 - 0.5 * y) * W, L = r => r * 0.5 * W;
  const paint = (ctx, C) => gorePaintNeck(ctx, X, Y, L, C, false);
  const cm = mk(), cb = mk(), mx = cm.getContext('2d'), bx = cb.getContext('2d');
  const seed0 = Math.floor(Math.random() * 1e6) + 1; // same random layout for both maps
  const rs = Math.random; let rsS = seed0; Math.random = () => ((rsS = (rsS * 16807) % 2147483647) / 2147483647);
  paint(mx, GORE_NECK_COLORS);
  rsS = seed0;
  paint(bx, { skin: '#808080', fat: '#8c8c8c', muscle: '#6c6c6c', muscle2: '#767676', fascia: '#929292', marrow: '#b2b2b2', bone: '#d4d4d4', vessel: '#3c3c3c',
    cord: '#a4a4a4', dura: '#aaaaaa', grey: '#9a9a9a', gullet: '#787878', dark: '#2c2c2c', mucosa: '#606060', cart: '#bcbcbc', airway: '#1c1c1c', thyroid: '#7a7a7a',
    artWall: '#a2a2a2', vein: '#4e4e4e', veinWall: '#808080', nerve: '#949494' });
  Math.random = rs;
  // tissue texture: soft blotches (multiplied) plus fine grain, on both maps
  const n = document.createElement('canvas'); n.width = n.height = 96;
  const nx = n.getContext('2d'), nd = nx.createImageData(96, 96);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    const v = 150 + 105 * fbm(x / 9, y / 9, 3, 91, 0) + 30 * (fbm(x / 1.6, y / 22, 2, 17, 0) - 0.5), o = (y * 96 + x) * 4;
    nd.data[o] = nd.data[o + 1] = nd.data[o + 2] = clamp(v, 0, 255); nd.data[o + 3] = 255;
  }
  nx.putImageData(nd, 0, 0);
  for (const ctx of [mx, bx]) { ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(n, 0, 0, W, W); ctx.globalCompositeOperation = 'source-over'; }
  for (const [ctx, amp] of [[mx, 22], [bx, 40]]) {
    const id = ctx.getImageData(0, 0, W, W), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const g = (Math.random() - 0.5) * amp; d[i] = clamp(d[i] + g, 0, 255); d[i + 1] = clamp(d[i + 1] + g * 0.6, 0, 255); d[i + 2] = clamp(d[i + 2] + g * 0.6, 0, 255); }
    ctx.putImageData(id, 0, 0);
  }
  // blood welling over the cut surface, heaviest round the vessels and at the low edge
  const blot = (x, y, r, a) => {
    const g = mx.createRadialGradient(X(x), Y(y), 0, X(x), Y(y), L(r));
    g.addColorStop(0, `rgba(70,4,4,${a})`); g.addColorStop(0.7, `rgba(60,3,3,${a * 0.6})`); g.addColorStop(1, 'rgba(60,3,3,0)');
    mx.fillStyle = g; mx.fillRect(X(x) - L(r), Y(y) - L(r), L(r) * 2, L(r) * 2);
  };
  for (const sx of [-1, 1]) { blot(0.3 * sx, 0.24, 0.17, 0.6); blot(0.43 * sx, 0.19, 0.16, 0.5); }
  blot(0, -0.2, 0.32, 0.35); blot(0, 0.49, 0.2, 0.3);
  for (let i = 0; i < 40; i++) { const a = rand(0, PI * 2), rr = Math.sqrt(Math.random()) * 0.95; blot(Math.cos(a) * rr, Math.sin(a) * rr, rand(0.05, 0.22), rand(0.25, 0.6)); }
  const map = new THREE.CanvasTexture(cm); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = G.maxAniso || 4;
  const bump = new THREE.CanvasTexture(cb);
  return { map, bump };
}

// irregular lump of soft tissue
function goreLump(k) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, s = k * 1.7 + 0.3;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + 0.28 * Math.sin(x * 3.1 + s) * Math.sin(y * 2.7 + 2 * s) + 0.18 * Math.sin(z * 4.3 + 3 * s) + 0.1 * Math.sin((x + y + z) * 6 + s);
    p.setXYZ(i, x * f * (1 + 0.3 * Math.sin(s)), y * f * 0.62, z * f);
  }
  g.computeVertexNormals();
  return g;
}
// curved fragment of skull bone, bloodied
function goreShard(k) {
  const g = new THREE.SphereGeometry(1, 6, 4, 0, 0.8 + 0.35 * k, 1.1, 0.55 + 0.2 * k);
  g.computeBoundingBox(); const c = g.boundingBox.getCenter(new V3()); g.translate(-c.x, -c.y, -c.z);
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  const bone = new THREE.Color('#ddd1b8'), red = new THREE.Color('#4e0806'), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    t.copy(bone).lerp(red, smoothstep(0.35, 0.75, 0.5 + 0.5 * Math.sin(p.getX(i) * 5 + k) * Math.cos(p.getZ(i) * 4 - k)));
    col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const _gp = new V3(), _gn = new V3(), _gv = new V3(), _gq = new Q4(), _gq2 = new Q4();

const Gore = {
  enabled: true,
  chunks: [], jets: [],
  init(scene) {
    this.scene = scene;
    const tex = goreStumpTextures();
    this.capMat = new THREE.MeshPhysicalMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 1.2, roughness: 0.42, metalness: 0, clearcoat: 0.34,
      clearcoatRoughness: 0.24, specularIntensity: 0.45, envMapIntensity: 0.7, side: THREE.DoubleSide });
    this.capMat.customProgramCacheKey = () => 'kl-gore-cap';
    this.lumps = []; for (let k = 0; k < 6; k++) this.lumps.push(goreLump(k));
    this.shards = []; for (let k = 0; k < 3; k++) this.shards.push(goreShard(k));
    this.tissueMat = [new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.2, 0.011, 0.01), roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(0.34, 0.05, 0.045), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 })];
    this.boneMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.3, side: THREE.DoubleSide });
  },
  // build the stump, fragment and shadow shaders during loading, so the first destroyed head doesn't stall a frame
  // compile: only hand the shaders to the graphics driver, which then works on all of them at once; otherwise draw once with everything
  prewarm(r, scene, camera, compile) {
    const h = G.humans.find(x => x.avatar && x.blood);
    if (!h) return;
    const cap = new THREE.SkinnedMesh(this.capGeo(this.cutFor(h.avatar), 0), this.capMat);
    cap.bind(h.vis.skeleton, h.vis.mesh.bindMatrix); cap.frustumCulled = false; cap.castShadow = true;
    h.vis.root.add(cap);
    this._warmDepth = this._warmDepth || this.depthMat(h.blood.U); // kept: disposing it would release the compiled program
    h.vis.mesh.customDepthMaterial = this._warmDepth;
    const hp = h.parts.head.body.position;
    const ms = [new THREE.Mesh(this.lumps[0], this.tissueMat[0]), new THREE.Mesh(this.lumps[1], this.tissueMat[1]), new THREE.Mesh(this.shards[0], this.boneMat), new THREE.Mesh(this.shards[0], Wounds.fleshMat)];
    for (const k in Avatar.tpl) { const pc = this.pieces(Avatar.tpl[k]); if (k !== h.avatar.key) continue; const f = pc.list.find(q => q.hair) || pc.list[0]; if (f) ms.push(new THREE.Mesh(f.geo, f.hair ? pc.mats : pc.mats[0])); }
    for (const m of ms) { m.position.set(hp.x, hp.y, hp.z); m.scale.setScalar(0.005); m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
    // through the post-processing targets (linear) or straight to the screen (low quality): those are different shaders
    const post = Game.pipe.enabled, rt = post ? new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType }) : null, prev = r.getRenderTarget();
    const go = () => { r.setRenderTarget(rt); if (compile) r.compile(scene, camera); else r.render(scene, camera); r.setRenderTarget(prev); };
    go(); Slice.prewarm(h, go);
    if (rt) rt.dispose();
    for (const m of ms) scene.remove(m);
    h.vis.root.remove(cap); cap.geometry.dispose();
    h.vis.mesh.customDepthMaterial = undefined;
  },
  setEnabled(on) {
    if (this.enabled === on) return;
    this.enabled = on;
    if (!on) { for (const h of G.humans) if (h.cutS) h.heal(); else if (h.headless) this.restore(h); this.clear(); }
  },
  canDestroy(h) {
    if (h.cutS && h.cutS.frags.some(f => f.base === 'head')) return false; // the sword has already opened the head
    return this.enabled && Blood.enabled && !!h.avatar && !h.isDummy && !h.headless && !!h.blood && !h.removed && !h.parts.head.body.removed;
  },

  // called by the shotgun with the pellets that hit this subject's head
  onShotgun(h, pellets, dist, dir, point) {
    if (!this.canDestroy(h)) return false;
    if (pellets >= 3 || (pellets >= 2 && dist < 6)) { if (Slice.isLost(h, 'head')) return Slice.burstHead(h, dir, point); this.destroyHead(h, dir, point); return true; }
    return false;
  },

  // ------------------------------------------------------------ the neck cut for one body template
  cutFor(tpl) {
    if (tpl.cut) return tpl.cut;
    const r = tpl.rig, s = r.s, geo = tpl.geo, nb = GORE_BINS;
    const P = geo.attributes.position, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight, nv = P.count, idx = geo.index.array;
    const ok = new Uint8Array(nv); // skin and clothing, not hair cards
    for (const g of geo.groups) if (g.materialIndex !== 2) for (let k = g.start; k < g.start + g.count; k++) ok[idx[k]] = 1;
    const cl = geo.attributes.aCloth ? geo.attributes.aCloth.array : null; // the outline follows the neck skin, not a collar around it
    const N = r.headB.clone().sub(r.neckB).normalize();
    const T = new V3(1, 0, 0).addScaledVector(N, -N.x).normalize();
    const B = new V3().crossVectors(T, N); // forward
    const C = r.neckB.clone().lerp(r.headB, 0.5); C.x = 0;
    const headW = i => { let w = 0; for (let c = 0; c < 4; c++) { const b = SI.getComponent(i, c); if (b === BI.head || b === AV_EYE_R || b === AV_EYE_L) w += SW.getComponent(i, c); } return w; };
    const q = new V3();
    // geometry carried only by the skull (hair, the face) is not part of the neck outline
    const gone = new Float32Array(nv);
    for (const g of geo.groups) if (g.materialIndex !== 1) for (let k = g.start; k < g.start + g.count; k++) { const i = idx[k]; if (headW(i) > 0.95) gone[i] = 1; }
    // separate pieces of mesh (hair shells, eyes, teeth, earrings...) not joined to the body surface: connected
    // components over vertices welded by position (UV seams split vertices); the largest one is the body
    const weld = new Int32Array(nv), keyOf = new Map();
    for (let i = 0; i < nv; i++) {
      const key = Math.round(P.getX(i) * 1e4) + ',' + Math.round(P.getY(i) * 1e4) + ',' + Math.round(P.getZ(i) * 1e4);
      let w = keyOf.get(key); if (w === undefined) { w = i; keyOf.set(key, i); } weld[i] = w;
    }
    const par = new Int32Array(nv).map((_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (const g of geo.groups) if (g.materialIndex !== 2) for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = find(weld[idx[t]]); par[find(weld[idx[t + 1]])] = a; par[find(weld[idx[t + 2]])] = a;
    }
    const comp = new Int32Array(nv), size = new Map();
    for (let i = 0; i < nv; i++) { comp[i] = find(weld[i]); if (ok[i]) size.set(comp[i], (size.get(comp[i]) || 0) + 1); }
    let main = -1, best = 0; for (const [c, n] of size) if (n > best) { best = n; main = c; }
    const hairy = i => gone[i] > 0.5 || comp[i] !== main;
    // stay below the jaw: the lowest point of the chin and jaw in front of the neck
    let chin = Infinity;
    for (let i = 0; i < nv; i++) {
      if (!ok[i]) continue;
      q.set(P.getX(i) - C.x, P.getY(i) - C.y, P.getZ(i) - C.z);
      const f = q.dot(B), l = q.dot(T), hh = q.dot(N);
      if (f > 0.085 * s && Math.abs(l) < 0.05 * s && hh > -0.08 && headW(i) > 0.5) chin = Math.min(chin, hh);
    }
    const hJoint = r.neck.clone().sub(C).dot(N);
    const hc = Math.max(Math.min(0, chin - 0.014), hJoint - 0.012);
    const Cc = C.clone().addScaledVector(N, hc);
    // neck outline at the cut: where the skin's triangles cross the cut plane (innermost crossing per angular bin;
    // hair and collars lie outside the neck)
    const hv = new Float32Array(nv);
    let rMax, vIdx, vLow, skinOnly = !!cl;
    for (let pass = 0; pass < 3; pass++) {
      rMax = new Float32Array(nb); vIdx = new Int32Array(nb).fill(-1); vLow = new Int32Array(nb).fill(-1);
      for (let i = 0; i < nv; i++) hv[i] = (P.getX(i) - Cc.x) * N.x + (P.getY(i) - Cc.y) * N.y + (P.getZ(i) - Cc.z) * N.z;
      let cx = 0, cy = 0, cn = 0;
      for (const g of geo.groups) {
        if (g.materialIndex === 2) continue;
        for (let t = g.start; t < g.start + g.count; t += 3) {
          const a = idx[t], b = idx[t + 1], c = idx[t + 2];
          if (skinOnly && cl[a] > 0.5 && cl[b] > 0.5 && cl[c] > 0.5) continue; // a collar around the neck is not the neck
          if (hairy(a) + hairy(b) + hairy(c) > 1.5) continue; // nor is hair hanging behind it
          for (const [u, v] of [[a, b], [b, c], [c, a]]) {
            if ((hv[u] > 0) === (hv[v] > 0)) continue;
            const f = hv[u] / (hv[u] - hv[v]);
            q.set(lerp(P.getX(u), P.getX(v), f) - Cc.x, lerp(P.getY(u), P.getY(v), f) - Cc.y, lerp(P.getZ(u), P.getZ(v), f) - Cc.z);
            const x = q.dot(T), y = q.dot(B), rho = Math.hypot(x, y);
            if (rho > 0.11 * s || rho < 0.025 * s) continue;
            cx += x; cy += y; cn++;
            const k = Math.min(nb - 1, Math.floor((Math.atan2(y, x) + PI) / (2 * PI) * nb));
            if (vIdx[k] < 0 || rho < rMax[k]) { rMax[k] = rho; vIdx[k] = Math.abs(hv[u]) < Math.abs(hv[v]) ? u : v; vLow[k] = hv[u] <= 0 ? u : v; }
          }
        }
      }
      if (pass === 0 && skinOnly && vIdx.filter(v => v >= 0).length < nb / 3) { skinOnly = false; pass = -1; continue; } // covered neck: use everything
      if (pass <= 1 && cn) Cc.addScaledVector(T, cx / cn).addScaledVector(B, cy / cn);
    }
    const rad = new Float32Array(nb), wv = new Int32Array(nb);
    for (let k = 0; k < nb; k++) {
      if (vIdx[k] >= 0) { rad[k] = rMax[k]; wv[k] = vIdx[k]; continue; }
      let a = 1, b = 1;
      while (vIdx[(k - a + nb) % nb] < 0 && a < nb) a++;
      while (vIdx[(k + b) % nb] < 0 && b < nb) b++;
      const ka = (k - a + nb) % nb, kb = (k + b) % nb;
      rad[k] = lerp(rMax[ka] || 0.05 * s, rMax[kb] || 0.05 * s, a / (a + b)); wv[k] = a <= b ? vIdx[ka] : vIdx[kb];
    }
    const rs = new Float32Array(nb);
    for (let k = 0; k < nb; k++) rs[k] = Math.max(0.03 * s, (rad[(k + nb - 1) % nb] + 2 * rad[k] + rad[(k + 1) % nb]) / 4);
    // what else leaves with the head: with everything above the cut removed, any piece of the head mesh that is no longer
    // joined to the neck or the body (long hair hanging down the back, even where it grows out of the scalp)
    const low = i => hv[i] <= 0, par2 = new Int32Array(nv).map((_, i) => i), find2 = a => { while (par2[a] !== a) a = par2[a] = par2[par2[a]]; return a; };
    for (const g of geo.groups) if (g.materialIndex !== 2) for (let t = g.start; t < g.start + g.count; t += 3) for (let e = 0; e < 3; e++) {
      const u = idx[t + e], v = idx[t + (e + 1) % 3];
      if (low(u) && low(v)) par2[find2(weld[u])] = find2(weld[v]);
    }
    const keep = new Set(), votes = new Map();
    for (const g of geo.groups) if (g.materialIndex === 1) for (let t = g.start; t < g.start + g.count; t++) if (low(idx[t])) keep.add(find2(weld[idx[t]]));
    for (const v of vLow) if (v >= 0) { const c = find2(weld[v]); votes.set(c, (votes.get(c) || 0) + 1); }
    let neckC = -1, nv0 = 0; for (const [c, n] of votes) if (n > nv0) { nv0 = n; neckC = c; }
    keep.add(neckC);
    const loose = i => low(i) && !keep.has(find2(weld[i])), leaves = new Float32Array(nv), stays = new Uint8Array(nv);
    for (const g of geo.groups) if (g.materialIndex === 0) for (let t = g.start; t < g.start + g.count; t += 3) {
      const tri = [idx[t], idx[t + 1], idx[t + 2]], l = tri.some(loose);
      for (const i of tri) if (l) leaves[i] = 1; else if (tri.some(low)) stays[i] = 1;
    }
    for (let i = 0; i < nv; i++) if (stays[i] && !loose(i)) leaves[i] = 0; // corners shared with the neck stay
    geo.setAttribute('aGone', new THREE.Float32BufferAttribute(leaves, 1));
    geo.setAttribute('aSoak', new THREE.Float32BufferAttribute(new Float32Array(nv), 1)); // blood soaking in from sword cuts
    tpl.weld = weld;
    // skin weights: each bin copies its outline vertex; the centre takes the average
    const si = new Uint16Array(nb * 4), sw = new Float32Array(nb * 4), part = [], acc = {};
    for (let k = 0; k < nb; k++) {
      const i = Math.max(0, wv[k]); let best = 0, bw = -1;
      for (let c = 0; c < 4; c++) {
        const b = SI.getComponent(i, c), w = SW.getComponent(i, c);
        si[k * 4 + c] = b; sw[k * 4 + c] = w; acc[b] = (acc[b] || 0) + w;
        if (w > bw) { bw = w; best = b; }
      }
      part.push(best < PART_NAMES.length ? PART_NAMES[best] : 'head');
    }
    const top = Object.entries(acc).sort((a, b) => b[1] - a[1]).slice(0, 4), ts = top.reduce((a, e) => a + e[1], 0);
    const csi = top.map(e => +e[0]).concat([0, 0, 0, 0]).slice(0, 4), csw = top.map(e => e[1] / ts).concat([0, 0, 0, 0]).slice(0, 4);
    tpl.cut = { C: Cc, N, T, B, r: rs, si, sw, csi, csw, part, s, hc, chin, hJoint };
    return tpl.cut;
  },

  // skinned stump cap: the cut surface plus a short inner wall under the torn skin
  capGeo(cut, seed) {
    const nb = GORE_BINS, R = GORE_RINGS, pos = [], uv = [], si = [], sw = [], ix = [];
    const { C, N, T, B } = cut;
    const put = (x, y, rn, h, k, center, u, v) => {
      const a = -PI + (k + 0.5) / nb * 2 * PI, rr = rn * cut.r[k];
      pos.push(C.x + N.x * h + (T.x * Math.cos(a) + B.x * Math.sin(a)) * rr,
        C.y + N.y * h + (T.y * Math.cos(a) + B.y * Math.sin(a)) * rr,
        C.z + N.z * h + (T.z * Math.cos(a) + B.z * Math.sin(a)) * rr);
      uv.push(u, v);
      if (center) { si.push(...cut.csi); sw.push(...cut.csw); } else { for (let c = 0; c < 4; c++) { si.push(cut.si[k * 4 + c]); sw.push(cut.sw[k * 4 + c]); } }
    };
    // centre vertex
    pos.push(C.x + N.x * goreBump(0, 0, seed), C.y + N.y * goreBump(0, 0, seed), C.z + N.z * goreBump(0, 0, seed)); uv.push(0.5, 0.5);
    si.push(...cut.csi); sw.push(...cut.csw);
    for (let ri = 1; ri < R.length; ri++) for (let k = 0; k < nb; k++) {
      const a = -PI + (k + 0.5) / nb * 2 * PI, rn = R[ri], x = rn * Math.cos(a), y = rn * Math.sin(a);
      put(x, y, rn, goreBump(x, y, seed), k, false, 0.5 + 0.5 * x, 0.5 + 0.5 * y);
    }
    const ring = ri => 1 + (ri - 1) * nb;
    for (let k = 0; k < nb; k++) { const k1 = (k + 1) % nb; ix.push(0, ring(1) + k1, ring(1) + k); }
    for (let ri = 1; ri < R.length - 1; ri++) for (let k = 0; k < nb; k++) {
      const k1 = (k + 1) % nb, a = ring(ri) + k, b = ring(ri) + k1, c = ring(ri + 1) + k, d = ring(ri + 1) + k1;
      ix.push(a, b, d, a, d, c);
    }
    // inner wall: from the cut surface up to just below the torn skin edge
    const w0 = pos.length / 3;
    for (const row of [0, 1, 2]) for (let k = 0; k < nb; k++) {
      const a = -PI + (k + 0.5) / nb * 2 * PI, top = goreRag(a, seed) - 0.0025;
      const h = row === 0 ? 0 : row === 1 ? top * 0.5 : top, rn = 0.97 - row * 0.01, ru = 0.88 + row * 0.035;
      put(0, 0, rn, h, k, false, 0.5 + 0.5 * ru * Math.cos(a), 0.5 + 0.5 * ru * Math.sin(a));
    }
    for (let row = 0; row < 2; row++) for (let k = 0; k < nb; k++) {
      const k1 = (k + 1) % nb, a = w0 + row * nb + k, b = w0 + row * nb + k1, c = w0 + (row + 1) * nb + k, d = w0 + (row + 1) * nb + k1;
      ix.push(a, d, b, a, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  },

  // shadow pass without the destroyed head
  depthMat(U) {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uCutC: U.uCutC, uCutN: U.uCutN, uCutT: U.uCutT });
      sh.vertexShader = 'attribute float aGone;\nvarying float vGone;\nvarying vec3 vBindPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBindPos = position; vGone = aGone;');
      sh.fragmentShader = `uniform vec4 uCutC; uniform vec4 uCutN; uniform vec4 uCutT; varying vec3 vBindPos; varying float vGone;
float klRag(float a, float s) { return 0.005 + 0.013 * (0.5 + 0.5 * (0.55 * sin(3.0 * a + s) + 0.3 * sin(7.0 * a + 2.3 * s) + 0.15 * sin(17.0 * a + 4.1 * s))); }
` + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (uCutC.w > 0.5) {
    if (vGone > 0.5) discard;
    vec3 q = vBindPos - uCutC.xyz; float hgt = dot(q, uCutN.xyz); vec3 lat = q - hgt * uCutN.xyz;
    vec3 bt = cross(uCutT.xyz, uCutN.xyz);
    if (dot(lat, lat) < 0.0625 && hgt > klRag(atan(dot(q, bt), dot(q, uCutT.xyz)), uCutN.w) + 0.0015) discard;
  }`);
    };
    m.customProgramCacheKey = () => 'kl-gore-depth';
    return m;
  },

  // ------------------------------------------------------------ the head broken into fragments (once per person)
  // Each fragment is a patch of the real head surface with thickness: skin and hair outside, bone and tissue inside.
  pieces(tpl) {
    if (tpl.pieces) return tpl.pieces;
    if (tpl.from) { const p = this.pieces(tpl.from), k = tpl.scale; this.cutFor(tpl); return tpl.pieces = { mats: p.mats, list: p.list.map(f => { const g = f.geo.clone().scale(k, k, k); g.computeBoundingSphere(); return Object.assign({}, f, { geo: g, cen: f.cen.clone().multiplyScalar(k), hi: f.hi * k, lo: f.lo * k, sz: f.sz * k }); }) }; } // the same head, taller or shorter
    const cut = this.cutFor(tpl), geo = tpl.geo, r = tpl.rig, s = r.s, A = geo.attributes, P = A.position.array, N = A.normal.array, UV = A.uv.array, SI = A.skinIndex.array, gone = A.aGone.array, idx = geo.index.array, weld = tpl.weld, nv = tpl.nv;
    const c0 = r.headPos, at = i => new V3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), hgt = i => (P[i * 3] - cut.C.x) * cut.N.x + (P[i * 3 + 1] - cut.C.y) * cut.N.y + (P[i * 3 + 2] - cut.C.z) * cut.N.z;
    // joined pieces of mesh: eyeballs, teeth and tongue are left out
    const par = new Int32Array(nv).map((_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, cand = [], hair = [];
    for (const g of geo.groups) for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if (g.materialIndex === 1 || !((hgt(a) > 0 && hgt(b) > 0 && hgt(c) > 0) || gone[a] + gone[b] + gone[c] > 2.5)) continue;
      if (g.materialIndex === 2) { hair.push([a, b, c]); continue; }
      cand.push([a, b, c]); const q = find(weld[a]); par[find(weld[b])] = q; par[find(weld[c])] = q;
    }
    const size = new Map(), rad = new Map();
    for (const tr of cand) for (const i of tr) { const q = find(weld[i]); size.set(q, (size.get(q) || 0) + 1); rad.set(q, (rad.get(q) || 0) + at(i).distanceTo(c0)); }
    let main = -1, mb = 0; for (const [q, n] of size) if (n > mb) { mb = n; main = q; }
    const tris = cand.filter(tr => {
      const q = find(weld[tr[0]]); if (SI[tr[0] * 4] >= PART_NAMES.length) return false; // eyeballs
      if (gone[tr[0]] > 0.5) return true;
      const m = at(tr[0]).add(at(tr[1])).add(at(tr[2])).divideScalar(3).distanceTo(c0);
      return q === main ? m > 0.06 * s : rad.get(q) / size.get(q) > 0.093 * s;
    });
    // irregular cells around points spread over the surface
    const mid = tr => at(tr[0]).add(at(tr[1])).add(at(tr[2])).divideScalar(3), mids = tris.map(mid), near = mids.filter((m, i) => gone[tris[i][0]] < 0.5), seeds = [near[0] || mids[0]];
    while (seeds.length < GORE_PIECES) { let bi = 0, bd = -1; for (let i = 0; i < near.length; i += 3) { let d = Infinity; for (const q of seeds) d = Math.min(d, near[i].distanceToSquared(q)); d *= 0.6 + 0.8 * hash2(i, seeds.length, 5); if (d > bd) { bd = d; bi = i; } } seeds.push(near[bi]); }
    const cell = m => { let b = 0, bd = Infinity; seeds.forEach((q, k) => { const d = m.distanceTo(q) + 0.008 * Math.sin(m.x * 150 + k * 2.1) + 0.007 * Math.sin(m.y * 175 + k * 3.7) + 0.005 * Math.sin(m.z * 210 + k); if (d < bd) { bd = d; b = k; } }); return b; };
    const cells = seeds.map(() => ({ t: [], h: [] }));
    tris.forEach((tr, i) => cells[cell(mids[i])].t.push(tr));
    for (const tr of hair) cells[cell(mid(tr))].h.push(tr);
    const list = [], skin = [1, 1, 1], raw = [0.5, 0.05, 0.04], flesh = [0.2, 0.013, 0.011], pale = [0.5, 0.37, 0.24], mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    for (const ce of cells) {
      if (ce.t.length < 8) continue;
      const pos = [], nor = [], uv = [], col = [], inn = [], ix = [], map = new Map(), edge = new Map(), wn = new Map(), wp = new Map(), cen = new V3();
      let ca = 0; for (const tr of ce.t) { cen.add(mid(tr)); ca++; } cen.divideScalar(ca);
      for (const tr of ce.t) for (let k = 0; k < 3; k++) { const i = tr[k], w = weld[i], u = weld[tr[(k + 1) % 3]]; if (!wn.has(w)) { wn.set(w, new V3()); wp.set(w, i); } wn.get(w).add(new V3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2])); const key = Math.min(w, u) * 4194304 + Math.max(w, u), e = edge.get(key); if (e) e.n++; else edge.set(key, { n: 1, a: i, b: tr[(k + 1) % 3] }); }
      for (const v of wn.values()) v.normalize();
      const rimV = new Set(); for (const e of edge.values()) if (e.n === 1) { rimV.add(weld[e.a]); rimV.add(weld[e.b]); }
      const nb = new Map(), wq = new Map(); for (const e of edge.values()) if (e.n === 1) { const a = weld[e.a], b = weld[e.b]; (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); }
      for (const w of rimV) wq.set(w, at(wp.get(w)));
      for (let k = 0; k < 4; k++) { const nx = new Map(); for (const w of rimV) { const m = new V3(), l = nb.get(w); for (const o of l) m.add(wq.get(o)); nx.set(w, wq.get(w).clone().lerp(m.divideScalar(l.length), 0.5)); } for (const [w, q] of nx) wq.set(w, q); }
      for (const [w, q] of wq) q.addScaledVector(wn.get(w), 0.0022 * s * (hash2(w, 3, 9) - 0.6)); // ragged lip
      const sat = i => wq.has(weld[i]) ? wq.get(weld[i]).clone() : at(i);
      const put = (p, n, u, v, c, i) => { pos.push(p.x - cen.x, p.y - cen.y, p.z - cen.z); nor.push(n.x, n.y, n.z); uv.push(u, v); col.push(c[0], c[1], c[2]); inn.push(i); return pos.length / 3 - 1; };
      for (const tr of ce.t) for (const i of tr) { // outside: skin and scalp, smeared with blood, raw at the torn edge
        let o = map.get(i); if (o === undefined) { const q = sat(i), nz = fbm(q.x * 46 + 9, q.y * 46 + q.z * 31, 3, 23, 0); o = put(q, new V3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), UV[i * 2], UV[i * 2 + 1], rimV.has(weld[i]) ? raw : mix3(skin, [0.5, 0.07, 0.06], smoothstep(0.5, 0.66, nz) * 0.92), 0); map.set(i, o); }
        ix.push(o);
      }
      const inner = new Map(), depth = w => { const i = wp.get(w), q = at(i); return gone[i] > 0.5 ? 0.0016 : (0.0062 + 0.0065 * fbm(q.x * 60, q.y * 60 + q.z * 40, 2, 31, 0)) * s * (q.y < c0.y - 0.03 * s ? 1.35 : 1); };
      const innP = w => sat(wp.get(w)).addScaledVector(wn.get(w), -depth(w) * (rimV.has(w) ? 0.8 : 1));
      const inCol = (w, q) => { const nz = fbm(q.x * 70 + 3, q.y * 70 + q.z * 50, 3, 57, 0), up = smoothstep(c0.y - 0.05 * s, c0.y + 0.02 * s, q.y); return mix3(flesh, pale, up * smoothstep(0.42, 0.62, nz) * 0.9 * (rimV.has(w) ? 0.6 : 1)); }; // inside of the skull: bone under blood; face: tissue
      for (const tr of ce.t) for (const k of [0, 2, 1]) { const w = weld[tr[k]]; let o = inner.get(w); if (o === undefined) { const q = innP(w); o = put(q, wn.get(w).clone().negate(), 0, 0, inCol(w, q), 1); inner.set(w, o); } ix.push(o); }
      for (const e of edge.values()) if (e.n === 1) { // broken edge
        const wa = weld[e.a], wb = weld[e.b], pa = sat(e.a), pb = sat(e.b), qa = innP(wa), qb = innP(wb), nn = new V3().crossVectors(pb.clone().sub(pa), qa.clone().sub(pa)).normalize().negate(), bone = pa.y > c0.y - 0.02 * s;
        const a = put(pa, nn, 0, 0, raw, 1), b = put(pb, nn, 0, 0, raw, 1), ma = put(pa.clone().lerp(qa, 0.45), nn, 0, 0, bone ? pale : flesh, 1), mb2 = put(pb.clone().lerp(qb, 0.45), nn, 0, 0, bone ? pale : flesh, 1), c = put(qa, nn, 0, 0, flesh, 1), d = put(qb, nn, 0, 0, flesh, 1);
        ix.push(a, mb2, b, a, ma, mb2, ma, d, mb2, ma, c, d);
      }
      const solid = ix.length; map.clear();
      for (const tr of ce.h) for (const i of tr) { let o = map.get(i); if (o === undefined) { o = put(at(i), new V3(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), UV[i * 2], UV[i * 2 + 1], [1, 0.82, 0.8], 0); map.set(i, o); } ix.push(o); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aIn', new THREE.Float32BufferAttribute(inn, 1)); g.setIndex(ix); g.computeBoundingSphere();
      if (ix.length > solid) { g.addGroup(0, solid, 0); g.addGroup(solid, ix.length - solid, 1); }
      const ax = new V3(); for (const v of wn.values()) ax.add(v); ax.normalize(); // the way the patch faces
      let hi = 0, lo = 0, sz = 0;
      for (const w of wn.keys()) if (gone[wp.get(w)] < 0.5) for (const q of [at(wp.get(w)), innP(w)]) { q.sub(cen); const k = q.dot(ax); hi = Math.max(hi, k); lo = Math.min(lo, k); sz = Math.max(sz, q.length()); }
      list.push({ geo: g, cen, ax, hi, lo: -lo, sz: Math.min(sz, 0.085), hair: ix.length > solid });
    }
    // outside uses the person's own skin texture, inside only the vertex colours
    const T = tpl.T, m = new THREE.MeshPhysicalMaterial({ map: T.head.map, vertexColors: true, roughness: 0.46, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.22, specularIntensity: 0.6, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float aIn;\nvarying float vIn;\nvarying vec3 vOb;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vIn = aIn; vOb = position;');
      sh.fragmentShader = `varying float vIn;
varying vec3 vOb;
float pcH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pcN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pcH(i), pcH(i + vec3(1,0,0)), f.x), mix(pcH(i + vec3(0,1,0)), pcH(i + vec3(1,1,0)), f.x), f.y), mix(mix(pcH(i + vec3(0,0,1)), pcH(i + vec3(1,0,1)), f.x), mix(pcH(i + vec3(0,1,1)), pcH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float pcF;
` + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  if (vIn > 0.5) diffuseColor.rgb = vec3(1.0);')
        .replace('#include <color_fragment>', `#include <color_fragment>
  { // clotted blood over bone and tissue inside; spots and runs on the skin outside
    float a = pcN(vOb * 95.0), b = pcN(vOb * 260.0 + 7.0), d = pcN(vOb * 720.0);
    pcF = a * 0.5 + b * 0.33 + d * 0.17;
    float w = vIn > 0.5 ? smoothstep(0.40, 0.56, pcF) * 0.94 : smoothstep(0.60, 0.66, a * 0.62 + b * 0.38) * 0.9;
    vec3 wet = mix(vec3(0.115, 0.004, 0.004), vec3(0.24, 0.016, 0.013), d * b);
    if (vIn < 0.5) { float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), mn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)); w = max(w, smoothstep(0.22, 0.34, mn) * (1.0 - smoothstep(0.22, 0.38, (mx - mn) / max(mx, 0.01)))); } // nothing white shows
    diffuseColor.rgb = mix(diffuseColor.rgb * (vIn > 0.5 ? 0.72 + 0.5 * d : 1.0), wet, w);
  }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { // wet relief
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float dt = dot(px, r1), k = vIn > 0.5 ? 0.0034 : 0.0009;
    vec3 gr = sign(dt) * (dFdx(pcF) * r1 + dFdy(pcF) * r2) * k; normal = normalize(abs(dt) * normal - gr);
  }`);
    };
    m.customProgramCacheKey = () => 'kl-piece';
    const mats = [m]; if (T.hair && T.hair.map) mats.push(new THREE.MeshPhysicalMaterial({ map: T.hair.map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.5, clearcoat: 0.2 })); else mats.push(m);
    tpl.pieces = { list, mats };
    return tpl.pieces;
  },

  // throw the fragments of h's head out from where the head is now
  shatter(h, hb, dir) {
    const pc = this.pieces(h.avatar), q0 = new Q4(hb.quaternion.x, hb.quaternion.y, hb.quaternion.z, hb.quaternion.w), c = new V3(hb.position.x, hb.position.y, hb.position.z), bind = h.def.parts.head.pos, bv = new V3(hb.velocity.x, hb.velocity.y, hb.velocity.z).clampLength(0, 1.6); // the pellets have already kicked the head: most of that goes into breaking it
    for (const f of pc.list) {
      const p = f.cen.clone().sub(bind).applyQuaternion(q0).add(c), out = p.clone().sub(c).normalize();
      const v = out.multiplyScalar(rand(0.7, 3)).addScaledVector(dir, 0.3 + 3.6 * Math.pow(Math.random(), 1.4)).add(new V3(bv.x + rand(-0.5, 0.5), Math.max(0, bv.y) + rand(0.3, 2.4), bv.z + rand(-0.5, 0.5)));
      const old = this.chunks.filter(k => k.f); if (old.length >= GORE_MAX_PIECES) this.drop(old[0]);
      const m = new THREE.Mesh(f.geo, f.hair ? pc.mats : pc.mats[0]); m.position.copy(p); m.quaternion.copy(q0); m.castShadow = m.receiveShadow = true; this.scene.add(m);
      this.chunks.push({ m, f, v, w: new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 15)), sz: f.sz, t: 0, rest: false, bounces: 0, wet: 1, trail: rand(0, 0.05) });
    }
  },
  drop(c) { this.scene.remove(c.m); const i = this.chunks.indexOf(c); if (i >= 0) this.chunks.splice(i, 1); },

  // ------------------------------------------------------------ the event
  destroyHead(h, dir, point) {
    const cut = this.cutFor(h.avatar), U = h.blood.U, seed = rand(0, PI * 2), hb = h.parts.head.body;
    const hp = new V3(hb.position.x, hb.position.y, hb.position.z);
    h.headless = true;
    U.uCutC.value.set(cut.C.x, cut.C.y, cut.C.z, 1);
    U.uCutN.value.set(cut.N.x, cut.N.y, cut.N.z, seed);
    U.uCutT.value.set(cut.T.x, cut.T.y, cut.T.z, 0);
    if (h.vis.mats[2]) h.vis.mats[2].visible = false; // hair cards go with the head
    const cap = new THREE.SkinnedMesh(this.capGeo(cut, seed), this.capMat);
    cap.bind(h.vis.skeleton, h.vis.mesh.bindMatrix);
    cap.castShadow = true; cap.receiveShadow = true; cap.frustumCulled = false;
    h.vis.root.add(cap); h.vis.stump = cap;
    h.vis.mesh.customDepthMaterial = this.depthMat(U);
    // the head's collider is gone; a light remnant keeps the neck jointed
    h._headSave = { g: hb.collisionFilterGroup, m: hb.collisionFilterMask, mass: hb.mass };
    hb.collisionFilterGroup = 0; hb.collisionFilterMask = 0;
    goreSetMass(hb, 1.0, 1);
    const ch = h.parts.chest.body;
    ch.applyImpulse(new CV3(dir.x * 28, dir.y * 28 + 3, dir.z * 28), new CV3(0, 0.18, 0));
    // wounds that were on the head itself went with it
    const B = h.blood;
    B.wounds = B.wounds.filter(w => !(w.part === 'head' && w.bind.clone().sub(cut.C).dot(cut.N) > -0.002));
    this.stumpWounds(h, cut);
    this.addJets(h, cut);
    this.shatter(h, hb, dir);
    this.burst(hp, dir);
    h.cond.head = 0; h.consciousness = -100; h.vitality = 0; h.pain = 0;
    h.knockOut();
    SFX.gore(hp);
  },

  stumpWounds(h, cut) {
    const nb = GORE_BINS, bin = a => clamp(Math.floor((angleWrap(a) + PI) / (2 * PI) * nb), 0, nb - 1);
    const spots = [[0.32 * PI, 14, 'Head destroyed'], [0.68 * PI, 14, 'Neck stump'], [-0.5 * PI, 5, 'Neck stump']];
    for (const [a, rate, label] of spots) {
      const k = bin(a), dl = cut.T.clone().multiplyScalar(Math.cos(a)).addScaledVector(cut.B, Math.sin(a));
      const part = cut.part[k];
      const w = { part, region: 'neck', kind: 0, bind: cut.C.clone().addScaledVector(dl, cut.r[k]).addScaledVector(cut.N, -0.003), nBind: dl.clone(),
        rate0: rate, age: 0, tau: 30, vol: 0, sev: 1.6, core: 0, R: 0.03, seed: rand(0, 100), down: Blood.toBind(h, part, _gp.set(0, 0, 0), null).down,
        drip: 0, poolT: rand(0, 0.25), wet: 1, tan: cut.N.clone(), keep: true, label };
      Blood.pushWound(h, w);
    }
  },

  addJets(h, cut) {
    const nb = GORE_BINS;
    for (const sx of [1, -1]) { // common carotid arteries
      const x = 0.3 * sx, y = 0.24, a = Math.atan2(y, x), k = clamp(Math.floor((a + PI) / (2 * PI) * nb), 0, nb - 1);
      const dl = cut.T.clone().multiplyScalar(Math.cos(a)).addScaledVector(cut.B, Math.sin(a));
      const bind = cut.C.clone().addScaledVector(dl, Math.hypot(x, y) * cut.r[k]).addScaledVector(cut.N, 0.002);
      const nBind = cut.N.clone().addScaledVector(dl, 0.22).addScaledVector(cut.B, 0.12).normalize();
      this.jets.push({ h, part: cut.part[k], bind, nBind, t: 0, dur: rand(6, 9), hr: rand(1.3, 1.7), ph: rand(0, 1), acc: 0, floorT: 0, floorY: 0, floorN: new V3(0, 1, 0) });
    }
  },

  burst(p, dir) {
    // fine blood mist hanging in the air
    for (let i = 0; i < 34; i++) {
      const v = FX.randDir(dir, 1.1, new V3()).multiplyScalar(rand(0.3, 3.5));
      FX.smokeP.emit(p.clone().add(new V3(rand(-0.05, 0.05), rand(-0.05, 0.05), rand(-0.05, 0.05))), v, rand(0.6, 1.6), rand(0.05, 0.1), rand(0.3, 0.7),
        [0.3, 0.018, 0.016], [0.17, 0.025, 0.022], rand(0.35, 0.65), 3.2, 0.5, false);
    }
    Blood.spray(p, dir, dir, Math.round(60 * Blood.amt), 2.1, true); // exit spray along the shot
    Wounds.splash(p, dir, 1.4);
    Blood.spray(p, new V3(0, 1, 0), dir, Math.round(30 * Blood.amt), 1.2, false);
    // droplets flung every way, landing on floor and walls; most follow the shot
    for (let i = 0; i < 46; i++) Blood.fling(p, FX.randDir(i < 30 ? dir : new V3(0, 0.5, 0), i < 30 ? 0.55 : 1.1, new V3()).multiplyScalar(rand(2, 9)), rand(0.02, 0.055) * (i % 5 ? 1 : 1.7));
    // the main burst pattern on the surface behind, and on the floor below
    const wall = Phys.raycast(p.clone().addScaledVector(dir, 0.12), p.clone().addScaledVector(dir, 4.2), GROUP.STATIC);
    if (wall) for (let i = 0; i < 3; i++) { const sz = (0.45 + wall.distance * 0.22) * rand(0.6, 1.1); Blood.pending.push({ t: 0.03 + wall.distance / 12, p: wall.point.clone().add(this.tangent(wall.normal, i ? rand(0.08, 0.3) : 0)), n: wall.normal.clone(), sx: sz, sy: sz * rand(0.8, 1), ang: rand(0, PI * 2), type: 'burst' }); }
    const floor = Phys.raycast(p, p.clone().add(new V3(dir.x * 0.5, -3.2, dir.z * 0.5)), GROUP.STATIC);
    if (floor) for (let i = 0; i < 2; i++) { const sz = rand(0.75, 1.15); Blood.pending.push({ t: 0.28 + i * 0.06, p: floor.point.clone().add(this.tangent(floor.normal, i * 0.35)).addScaledVector(new V3(dir.x, 0, dir.z), 0.15 + i * 0.35), n: floor.normal.clone(), sx: sz * 1.25, sy: sz, ang: Math.atan2(-dir.z, dir.x), type: 'burst' }); }
    // small bits of tissue and bone between the fragments
    for (let i = 0; i < 20 * Blood.amt; i++) {
      const v = FX.randDir(dir, 1.05, new V3()).multiplyScalar(0.8 + 5 * Math.pow(Math.random(), 1.5)).add(new V3(0, rand(0.3, 2.4), 0));
      this.spawnChunk(p.clone().add(new V3(rand(-0.04, 0.04), rand(-0.04, 0.04), rand(-0.04, 0.04))), v, i < 9);
    }
  },
  tangent(n, r) { const v = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)); v.addScaledVector(n, -v.dot(n)); return v.lengthSq() > 1e-6 ? v.normalize().multiplyScalar(r) : v.set(0, 0, 0); },

  spawnChunk(p, v, bone, big) {
    const old = this.chunks.filter(k => !k.f); if (old.length >= GORE_MAX_CHUNKS) this.drop(old[0]);
    const c = { m: new THREE.Mesh(bone ? pick(this.shards) : pick(this.lumps), bone ? this.boneMat : pick(this.tissueMat)) };
    const sz = (bone ? rand(0.008, 0.018) : rand(0.005, 0.016)) * (big || 1);
    c.m.receiveShadow = true; this.scene.add(c.m); c.m.scale.setScalar(sz); c.m.position.copy(p);
    c.m.quaternion.set(rand(-1, 1), rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    c.v = v.clone(); c.w = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(8, 25));
    c.sz = sz; c.t = 0; c.rest = false; c.bounces = 0; c.bone = bone; c.wet = bone ? 0.5 : 1; c.trail = rand(0, 0.1);
    this.chunks.push(c);
  },

  // set resting remains moving again
  wake(c, v) { c.rest = false; c.settle = null; c.slide = null; c.on = null; c.t = 0; c.bounces = 0; c.v.copy(v); c.w.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(clamp(v.length() * 3, 2, 14)); c.m.position.y += 0.012; },
  blast(pos, R, power) {
    for (const c of this.chunks) { const d = c.m.position.distanceTo(pos); if (d > R) continue; const f = Math.pow(1 - d / R, 1.2) * power; if (f < 0.05) continue; const v = c.m.position.clone().sub(pos); v.y += 0.4; this.wake(c, v.normalize().multiplyScalar(16 * f)); }
  },
  // a piece hits a surface: wet mark sized by the piece and its speed
  mark(c, hit, vn) {
    if (!Blood.enabled || !hit.body || hit.body.type !== CANNON.Body.STATIC || c.wet < 0.12) return;
    const k = c.f ? clamp(c.sz * 1.15 + vn * 0.011, 0.05, 0.2) : clamp(c.sz * 2.2 + vn * 0.004, 0.014, 0.06);
    Blood.splat(hit.point, hit.normal, k * (0.45 + 0.55 * c.wet), c.v);
    if (c.f || vn > 3) SFX.splat(hit.point, clamp((c.f ? 0.35 : 0.12) + vn * 0.05, 0.1, 0.9));
    c.wet *= c.f ? 0.72 : 0.5;
  },
  // come to rest: fragments lie down flat on whichever face is nearer
  lie(c, hit) {
    c.rest = true; const n = hit.normal; c.on = hit.body && hit.body.type !== CANNON.Body.STATIC ? { b: hit.body, p: hit.body.position.clone() } : null;
    if (!c.f) { c.m.position.copy(hit.point).addScaledVector(n, c.sz * 0.4); return; }
    const a = c.f.ax.clone().applyQuaternion(c.m.quaternion), s = a.dot(n) >= 0 ? 1 : -1, q1 = new Q4().setFromUnitVectors(a.multiplyScalar(s), n).multiply(c.m.quaternion);
    c.settle = { t: 0, q0: c.m.quaternion.clone(), q1, p0: c.m.position.clone(), p1: hit.point.clone().addScaledVector(n, (s > 0 ? c.f.lo : c.f.hi) * 0.94) };
    if (Blood.enabled && !c.on) { Blood.splat(hit.point, n, clamp(c.sz * 1.5, 0.05, 0.13), null); c.pool = { p: hit.point.clone(), ml: rand(5, 16) * c.wet }; }
  },
  // ------------------------------------------------------------ per frame (simulation time)
  update(dt) {
    if (dt <= 0) return;
    const pl = G.player, pb = pl && pl.body, kick = pb && !pl.noclip && G.state === 'playing' ? Math.hypot(pb.velocity.x, pb.velocity.z) : 0;
    for (const c of this.chunks) {
      const at = c.m.position;
      if (c.settle) { const S = c.settle; S.t += dt; const k = smoothstep(0, 0.14, S.t); c.m.quaternion.slerpQuaternions(S.q0, S.q1, k); at.lerpVectors(S.p0, S.p1, k); if (k >= 1) c.settle = null; continue; }
      if (c.slide) { // stuck to a wall, slipping down
        const S = c.slide; S.t -= dt; S.v = Math.min(0.5, S.v + dt * 0.35); at.y -= S.v * dt; S.d += S.v * dt;
        if (S.d > 0.03 && Blood.enabled) { const to = at.clone().addScaledVector(S.n, -S.off); Blood.smear(S.last, to, S.n, clamp(c.sz * 0.9, 0.012, 0.06)); S.last = to; S.d = 0; }
        if (S.t <= 0 || !Phys.raycast(at, _gv.copy(at).addScaledVector(S.n, -S.off - 0.05), GROUP.STATIC)) { c.slide = null; c.v.copy(S.n).multiplyScalar(0.25); c.w.set(rand(-4, 4), rand(-4, 4), rand(-4, 4)); }
        continue;
      }
      if (c.rest) {
        if (c.pool && c.pool.ml > 0 && Blood.enabled) { const q = Math.min(c.pool.ml, dt * 3); c.pool.ml -= q; c.pool.acc = (c.pool.acc || 0) + q; if (c.pool.acc > 2) { Blood.feedPool(null, c.pool.p, c.pool.acc); c.pool.acc = 0; } }
        if (c.on && (c.on.b.removed || Math.hypot(c.on.b.position.x - c.on.p.x, c.on.b.position.y - c.on.p.y, c.on.b.position.z - c.on.p.z) > 0.02)) this.wake(c, _gv.set(0, 0, 0)); // what it lay on has moved
        else if (kick > 1.2 && Math.abs(at.y - (pb.position.y - STAND_H)) < 0.3 && Math.hypot(at.x - pb.position.x, at.z - pb.position.z) < 0.3) this.wake(c, _gv.set(pb.velocity.x * rand(0.35, 0.8), rand(0.4, 1.3), pb.velocity.z * rand(0.35, 0.8))); // kicked along by the player
        continue;
      }
      c.t += dt;
      if (G.gravityOn) c.v.y -= 9.81 * dt; c.v.multiplyScalar(1 - 0.3 * dt);
      if (c.wet > 0.5 && c.t < 0.9 && Blood.enabled && (c.trail -= dt) <= 0) { c.trail = c.f ? rand(0.03, 0.09) : rand(0.1, 0.25); Blood.fling(at, _gp.copy(c.v).multiplyScalar(rand(0.5, 0.85)), rand(0.01, 0.022)); }
      const rad = c.f ? c.sz * 0.3 : 0, sp = c.v.length(), to = _gv.copy(at).addScaledVector(c.v, dt * (1 + (sp > 0.01 ? rad / Math.max(0.01, sp * dt) : 0)));
      const hit = to.distanceToSquared(at) > 1e-10 ? Phys.raycast(at, to, GROUP.STATIC | GROUP.PROP) : null;
      if (hit) {
        const vn = -c.v.dot(hit.normal), flat = hit.normal.y > 0.55;
        this.mark(c, hit, Math.max(0, vn));
        if (flat && (vn < (c.f ? 1.5 : 2.5) || c.bounces >= (c.f ? 3 : 1))) this.lie(c, hit);
        else if (!flat && Math.abs(hit.normal.y) < 0.4 && !c.bone && hit.body.type === CANNON.Body.STATIC && c.bounces === 0 && vn > 2 && Math.random() < 0.6 && G.gravityOn) {
          const off = c.f ? Math.min(c.f.lo, c.f.hi) + 0.004 : c.sz * 0.5; at.copy(hit.point).addScaledVector(hit.normal, off); c.bounces = 1;
          if (c.f) { const a = c.f.ax.clone().applyQuaternion(c.m.quaternion), s = a.dot(hit.normal) >= 0 ? 1 : -1; c.m.quaternion.premultiply(_gq2.setFromUnitVectors(a.multiplyScalar(s), hit.normal)); }
          c.slide = { n: hit.normal.clone(), t: rand(0.5, 2.4), v: rand(0, 0.06), d: 0, off, last: hit.point.clone() };
        } else {
          c.v.addScaledVector(hit.normal, (c.f ? 1.32 : 1.4) * vn).multiplyScalar(c.f ? 0.55 : 0.32); c.w.multiplyScalar(0.55); c.bounces++;
          at.copy(hit.point).addScaledVector(hit.normal, Math.max(c.sz * (c.f ? 0.32 : 1), 0.004));
        }
      } else at.addScaledVector(c.v, dt);
      const wl = c.w.length();
      if (wl > 0) { _gq2.setFromAxisAngle(_gn.copy(c.w).divideScalar(wl), wl * dt); c.m.quaternion.premultiply(_gq2); }
      if (at.y < -1.2) { // slipped through a corner between two solids: put it back on the surface above
        const up = Phys.raycast(_gv.set(at.x, at.y + 7, at.z), new V3(at.x, at.y, at.z), GROUP.STATIC); if (up && up.normal.y > 0.5) { c.v.set(0, 0, 0); this.lie(c, up); } else if (at.y < -8) c.rest = true;
      }
    }    for (const j of this.jets) {
      j.t += dt;
      if (j.t > j.dur || j.h.removed || (j.w ? !j.h.blood.wounds.includes(j.w) : j.cut ? j.h.cutS !== j.cut : !j.h.headless) || !Blood.enabled || !j.h.parts[j.part]) { j.dead = true; continue; }
      const amp = j.amp === undefined ? 1 : j.amp;
      const A = Math.exp(-j.t / 2.6), ph = (j.t * j.hr + j.ph) % 1;
      const k = A * Math.pow(Math.max(0, Math.sin(ph * PI * 2)), 2.5); // systolic spurts, weakening as the pressure falls
      Blood.toWorld(j.h, j, _gp, _gn);
      j.floorT -= dt;
      if (j.floorT <= 0) {
        j.floorT = 0.25;
        const f = Phys.raycast(_gp, _gv.copy(_gp).add(new V3(0, -4, 0)), GROUP.STATIC | GROUP.PROP);
        j.floorY = f ? f.point.y : _gp.y - 4; if (f) j.floorN.copy(f.normal);
      }
      j.acc += dt * (70 * k + 3 * A) * (0.25 + 0.75 * amp) * (0.5 + 0.5 * Blood.amt);
      const bv = j.h.parts[j.part].body.velocity;
      while (j.acc >= 1) {
        j.acc -= 1;
        const sp = 0.35 + 3.6 * k * rand(0.85, 1.1) * (0.35 + 0.65 * amp);
        const v = FX.randDir(_gn, 0.06 + 0.12 * (1 - k), new V3()).multiplyScalar(sp).add(new V3(bv.x, bv.y, bv.z));
        const p = _gp.clone().add(new V3(rand(-0.002, 0.002), rand(-0.002, 0.002), rand(-0.002, 0.002)));
        const h0 = Math.max(0.01, p.y - j.floorY), t = (v.y + Math.sqrt(v.y * v.y + 2 * 9.81 * h0)) / 9.81;
        Blood.parts.emit(p, v, t, rand(0.003, 0.006), rand(0.003, 0.006), [0.2, 0.007, 0.007], [0.15, 0.005, 0.005], 1, 0, 9.81, false);
        if (Math.random() < 0.4) {
          const vh = Math.hypot(v.x, v.z), vyL = Math.abs(v.y - 9.81 * t), elong = clamp(1 + vh / Math.max(0.5, vyL) * 0.8, 1, 3.5);
          Blood.pending.push({ t, p: new V3(p.x + v.x * t, j.floorY, p.z + v.z * t), n: j.floorN.clone(), sx: rand(0.012, 0.028) * elong, sy: rand(0.012, 0.026),
            ang: Math.atan2(v.z, v.x), type: Math.random() < 0.3 ? 'splat' : 'drop' });
        }
      }
    }
    if (this.jets.some(j => j.dead)) this.jets = this.jets.filter(j => !j.dead);
  },

  restore(h) {
    if (!h.headless) return;
    h.headless = false;
    if (h.blood) h.blood.U.uCutC.value.w = 0;
    if (h.vis.mats[2]) h.vis.mats[2].visible = true;
    if (h.vis.stump) { h.vis.root.remove(h.vis.stump); h.vis.stump.geometry.dispose(); h.vis.stump = null; }
    if (h.vis.mesh.customDepthMaterial) { h.vis.mesh.customDepthMaterial.dispose(); h.vis.mesh.customDepthMaterial = undefined; }
    const hb = h.parts.head.body, sv = h._headSave;
    if (sv) { hb.collisionFilterGroup = sv.g; hb.collisionFilterMask = sv.m; goreSetMass(hb, sv.mass, h.def.parts.head.boost); h._headSave = null; }
    this.jets = this.jets.filter(j => j.h !== h);
  },
  clear() {
    for (const c of this.chunks) { this.scene.remove(c.m); }
    this.chunks.length = 0;
    this.jets.length = 0;
  },
};
