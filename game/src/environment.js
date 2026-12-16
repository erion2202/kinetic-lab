'use strict';
// ---------------------------------------------------------------------------
// The testing laboratory: building, test areas, machines, lighting
// ---------------------------------------------------------------------------
const ENV = { mats: {}, statics: [] };

function envMaterials() {
  const M = ENV.mats;
  M.floor = new THREE.MeshStandardMaterial({ map: TEX.floor, normalMap: TEX.floorNormal, roughnessMap: TEX.floorRough, roughness: 1, metalness: 0.0, normalScale: new THREE.Vector2(0.6, 0.6) });
  M.wall = new THREE.MeshStandardMaterial({ map: TEX.wall, normalMap: TEX.wallNormal, roughness: 0.75, color: 0xe6eaec });
  M.concrete = new THREE.MeshStandardMaterial({ map: TEX.concrete, normalMap: TEX.concreteNormal, roughness: 0.92, color: 0xc8c4bc });
  M.darkConcrete = new THREE.MeshStandardMaterial({ map: TEX.concrete, normalMap: TEX.concreteNormal, roughness: 0.95, color: 0x7a7670 });
  M.plate = new THREE.MeshStandardMaterial({ map: TEX.plate, normalMap: TEX.plateNormal, roughness: 0.42, metalness: 0.8, color: 0xb8c0c6 });
  M.hazard = new THREE.MeshStandardMaterial({ map: TEX.hazard, roughness: 0.6 });
  M.mat = new THREE.MeshStandardMaterial({ map: TEX.mat, normalMap: TEX.matNormal, roughness: 0.85 });
  M.steel = new THREE.MeshStandardMaterial({ map: TEX.steel, roughness: 0.35, metalness: 0.85, color: 0xc0c6cc });
  M.darkSteel = new THREE.MeshStandardMaterial({ color: 0x454b51, roughness: 0.5, metalness: 0.6, emissive: 0x0b0c0d });
  M.yellow = new THREE.MeshStandardMaterial({ color: 0xf0b51c, roughness: 0.5, metalness: 0.2 });
  M.ceiling = KT.std('corrugated', { color: 0xc4c9cc, roughness: 0.6, metalness: 0.15, emissive: 0x23262a }); // galvanised trapezoidal roof deck
  M.light = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 5.4, 5.0) });
  M.window = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 2.1, 2.6) });
  M.accent = new THREE.MeshStandardMaterial({ color: 0x1fb89f, roughness: 0.5 });
  M.wainscot = new THREE.MeshStandardMaterial({ color: 0x4a5258, roughness: 0.6, metalness: 0.2 });
  M.sand = new THREE.MeshStandardMaterial({ map: TEX.sand, normalMap: TEX.sandNormal, roughness: 1 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, envMapIntensity: 1.5, depthWrite: false });
  M.white = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 });
  M.paint = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1 });
  M.paintWhite = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1 });
  M.redLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.6, 0.3) });
  M.target = new THREE.MeshStandardMaterial({ map: TEX.target, roughness: 0.9 });
  M.belt = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.85 });
}

// static box: center + full sizes
function sBox(x, y, z, sx, sy, sz, mat, o) {
  o = o || {};
  let mesh = null;
  if (mat) {
    mesh = new THREE.Mesh(o.tile ? boxGeoUV(sx, sy, sz, o.tile) : new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    if (o.quat) mesh.quaternion.copy(o.quat);
    mesh.castShadow = o.cast !== false; mesh.receiveShadow = true;
    mesh.userData.static = true;
    G.scene.add(mesh);
  }
  let body = null;
  if (!o.noPhys) {
    body = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: Phys.mats[o.phys || 'static'], collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 });
    body.addShape(new CANNON.Box(new CV3(sx / 2, sy / 2, sz / 2)));
    body.position.set(x, y, z);
    if (o.quat) body.quaternion.set(o.quat.x, o.quat.y, o.quat.z, o.quat.w);
    body.ud = { type: 'static', surface: o.surface || 'concrete' };
    Phys.world.addBody(body);
    ENV.statics.push(body);
  }
  return { mesh, body };
}

function signMesh(tex, w, h, x, y, z, rotY) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 }));
  m.position.set(x, y, z); m.rotation.y = rotY || 0;
  G.scene.add(m);
  return m;
}

function labelTex(text, sub, color) {
  const { c, ctx } = makeCanvas(512, 160);
  ctx.fillStyle = '#151b1f'; ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = color || '#39e0c4'; ctx.fillRect(0, 0, 512, 10);
  ctx.fillStyle = '#fff'; ctx.font = '600 50px Bahnschrift, Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);
  ctx.fillStyle = '#93a4ad'; ctx.font = '30px Bahnschrift, Segoe UI, Arial'; ctx.fillText(sub || 'PRESS [LMB]', 256, 122);
  return texFrom(c, true);
}

// Physical push-button on a pedestal
function makeButton(x, z, rotY, label, sub, action, color) {
  const g = new THREE.Group();
  g.position.set(x, 0, z); g.rotation.y = rotY;
  const ped = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.4), ENV.mats.darkSteel); ped.position.y = 0.5; ped.castShadow = true; ped.receiveShadow = true;
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.5), ENV.mats.yellow); top.position.y = 1.03;
  const btnMat = new THREE.MeshStandardMaterial({ color: color || 0xd02020, roughness: 0.3, emissive: color || 0xd02020, emissiveIntensity: 0.5 });
  const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 24), btnMat); btn.position.y = 1.09;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24), ENV.mats.darkSteel); ring.position.y = 1.07;
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.2), new THREE.MeshStandardMaterial({ map: labelTex(label, sub, '#' + new THREE.Color(color || 0xd02020).getHexString()), emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.6 }));
  lab.material.emissiveMap = lab.material.map;
  lab.position.set(0, 0.8, 0.205);
  g.add(ped, top, btn, ring, lab);
  G.scene.add(g);
  sBox(x, 0.53, z, 0.6, 1.06, 0.5, null, { surface: 'metal' });
  const B = { mesh: btn, group: g, label, action, press: 0, mat: btnMat };
  btn.userData.button = B; ped.userData.button = B; top.userData.button = B;
  G.buttons.push(B);
  return B;
}

function pressButton(B) {
  B.press = 0.25;
  SFX.thunk(B.group.position.clone().setY(1.1));
  B.action();
}

function buildEnvironment(scene) {
  envMaterials();
  const M = ENV.mats;
  const W = 92, D = 72, H = 14;
  G.bounds = { minX: -45, maxX: 45, minZ: -35, maxZ: 35 };

  // ---------------- building shell
  sBox(0, -0.2, 0, W, 0.4, D, M.floor, { tile: 4, cast: false, noPhys: true });
  // the floor collider is an infinite plane: far cheaper contacts than a huge box
  {
    const fb = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 });
    fb.addShape(new CANNON.Plane());
    fb.quaternion.setFromAxisAngle(new CV3(1, 0, 0), -Math.PI / 2);
    fb.ud = { type: 'static', surface: 'concrete' };
    Phys.world.addBody(fb); ENV.statics.push(fb);
  }
  sBox(0, H / 2, -D / 2 - 0.5, W + 2, H, 1, M.wall, { tile: 4 });
  sBox(0, H / 2, D / 2 + 0.5, W + 2, H, 1, M.wall, { tile: 4 });
  sBox(W / 2 + 0.5, H / 2, 0, 1, H, D, M.wall, { tile: 4 });
  sBox(-W / 2 - 0.5, H / 2, 0, 1, H, D, M.wall, { tile: 4 });
  sBox(0, H + 0.25, 0, W + 2, 0.5, D + 2, M.ceiling, { cast: false, tile: 2 });
  // wainscot and accent stripe along walls (visual)
  for (const [x, z, sx, sz] of [[0, -D / 2 + 0.03, W, 0.05], [0, D / 2 - 0.03, W, 0.05], [W / 2 - 0.03, 0, 0.05, D], [-W / 2 + 0.03, 0, 0.05, D]]) {
    sBox(x, 0.6, z, sx, 1.2, sz, M.wainscot, { noPhys: true, cast: false });
    sBox(x, 1.32, z, sx === 0.05 ? 0.06 : sx, 0.14, sz === 0.05 ? 0.06 : sz, M.accent, { noPhys: true, cast: false });
  }
  // pilasters
  for (let x = -40; x <= 40; x += 10) { sBox(x, H / 2, -D / 2 + 0.4, 0.8, H, 0.8, M.concrete, { tile: 2 }); sBox(x, H / 2, D / 2 - 0.4, 0.8, H, 0.8, M.concrete, { tile: 2 }); }
  // the roof: steel lattice trusses carrying purlins and a corrugated deck, hanging LED high-bays, ducts and sprinkler pipes
  {
    const nc = { noPhys: true, cast: false }, galv = new THREE.MeshStandardMaterial({ color: 0xb4babf, roughness: 0.36, metalness: 0.85 }), red = new THREE.MeshStandardMaterial({ color: 0xa3201b, roughness: 0.45, metalness: 0.3 }), xq = a => new Q4().setFromAxisAngle(new V3(1, 0, 0), a);
    const top = H - 0.3, bot = H - 1.9, P = 3;
    for (let x = -40; x <= 40; x += 10) {
      sBox(x, top, 0, 0.3, 0.26, D, M.darkSteel, nc); sBox(x, bot, 0, 0.28, 0.22, D, M.darkSteel, nc);
      for (let z = -D / 2, i = 0; z < D / 2 - 0.1; z += P, i++) {
        sBox(x, (top + bot) / 2, z, 0.12, top - bot, 0.12, M.darkSteel, nc);
        const dy = top - bot, len = Math.hypot(P, dy), a = Math.atan2(dy, P) * (i % 2 ? 1 : -1);
        sBox(x, (top + bot) / 2, z + P / 2, 0.1, 0.1, len, M.darkSteel, Object.assign({ quat: xq(a) }, nc));
      }
    }
    for (let z = -D / 2 + 1.5; z < D / 2; z += 3) sBox(0, H - 0.1, z, W, 0.16, 0.08, galv, nc);
    for (let x = -35; x <= 35; x += 10) for (let z = -28; z <= 28; z += 8) {
      const y = H - 2.75; sBox(x, y + 0.08, z, 5.9, 0.12, 0.8, M.darkSteel, nc); sBox(x, y, z, 5.6, 0.05, 0.62, M.light, nc);
      for (const s of [-2.6, 2.6]) sBox(x + s, (y + H - 0.1) / 2, z, 0.014, H - 0.1 - y, 0.014, M.darkSteel, nc);
    }
    for (const z of [-14, 14]) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, W - 6, 28, 1), galv); d.rotation.z = Math.PI / 2; d.position.set(0, H - 3.4, z); d.userData.static = true; d.receiveShadow = true; G.scene.add(d);
      for (let x = -40; x <= 40; x += 4) { sBox(x, H - 3.4, z, 0.06, 1.06, 1.06, M.darkSteel, nc); sBox(x, (H - 2.9 + H) / 2, z, 0.02, 2.9, 0.02, M.darkSteel, nc); }
    }
    for (const z of [-24, -8, 8, 24]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, W - 2, 10, 1), red); p.rotation.z = Math.PI / 2; p.position.set(0, H - 0.6, z); p.userData.static = true; G.scene.add(p); for (let x = -42; x <= 42; x += 3) sBox(x, H - 0.72, z, 0.05, 0.16, 0.05, galv, nc); }
  }
  // clerestory windows
  for (let x = -40; x <= 40; x += 8) { sBox(x, 11.3, -D / 2 + 0.02, 5, 2.2, 0.05, M.window, { noPhys: true, cast: false }); sBox(x, 11.3, D / 2 - 0.02, 5, 2.2, 0.05, M.window, { noPhys: true, cast: false }); }

  // ---------------- A1: main test floor
  {
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshStandardMaterial({ map: TEX.spawnRing, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.003, 0); ring.receiveShadow = true; scene.add(ring);
    signMesh(signTexture('A1', 'MAIN TEST FLOOR', 'Open experimentation area'), 8, 2, 0, 8.5, -D / 2 + 0.05, 0);
    // punching bag frame
    const fx = -7, fz = 5;
    sBox(fx - 1.1, 1.5, fz, 0.15, 3, 0.15, M.darkSteel, { surface: 'metal' });
    sBox(fx + 1.1, 1.5, fz, 0.15, 3, 0.15, M.darkSteel, { surface: 'metal' });
    sBox(fx, 3.05, fz, 2.4, 0.15, 0.15, M.darkSteel, { surface: 'metal' });
    for (const s of [-1, 1]) sBox(fx + s * 1.1, 0.05, fz, 0.6, 0.1, 1.2, M.darkSteel, { surface: 'metal' });
    G.bagAnchor = new V3(fx, 2.97, fz);
    // lab benches along the north-east
    for (const [x, z] of [[10, -10], [-12, -6]]) {
      sBox(x, 0.45, z, 2.4, 0.9, 0.9, M.white, { surface: 'metal' });
      sBox(x, 0.92, z, 2.5, 0.05, 1.0, M.darkSteel, { noPhys: true });
    }
  }

  // ---------------- B2: fall tower, stairs, slide, landing mats
  {
    const top = 6;
    sBox(-5, top - 0.2, -29.5, 22, 0.4, 11, M.plate, { tile: 1, surface: 'metal' });
    for (const x of [-15, -9, -3, 3]) sBox(x, (top - 0.4) / 2, -24.6, 0.6, top - 0.4, 0.6, M.concrete, { tile: 2 });
    // railing along front edge with a gap for the jump board
    const rail = (x0, x1, z) => {
      const len = x1 - x0;
      sBox((x0 + x1) / 2, top + 1.05, z, len, 0.07, 0.07, M.yellow, { noPhys: true });
      sBox((x0 + x1) / 2, top + 0.55, z, len, 1.1, 0.05, null, { surface: 'metal' });
      for (let x = x0; x <= x1 + 0.01; x += 2) sBox(x, top + 0.52, z, 0.06, 1.05, 0.06, M.yellow, { noPhys: true });
      sBox((x0 + x1) / 2, top + 0.55, z, len, 0.04, 0.04, M.yellow, { noPhys: true });
    };
    rail(-16, -11, -24.1); rail(-7, 1.8, -24.1);
    // side rail at x=6 (stairs side)
    sBox(6.05, top + 0.55, -29.5, 0.05, 1.1, 11, null, { surface: 'metal' });
    sBox(6.05, top + 1.05, -29.5, 0.07, 0.07, 11, M.yellow, { noPhys: true });
    // jump board
    sBox(-9, top + 0.06, -22.25, 1.3, 0.12, 3.5, M.hazard, { tile: 1, surface: 'wood' });
    // crash mats and steel landing plate
    sBox(-11, 0.18, -19.5, 10, 0.36, 9, M.mat, { tile: 2, phys: 'mat', surface: 'mat' });
    sBox(-2, 0.01, -19.5, 8, 0.02, 9, M.plate, { tile: 1, noPhys: true, cast: false });
    for (const [x, z, sx, sz] of [[-2, -15, 8, 0.15], [-2, -24, 8, 0.15], [2, -19.5, 0.15, 9], [-6, -19.5, 0.15, 9]]) sBox(x, 0.022, z, sx, 0.004, sz, M.paint, { noPhys: true, cast: false });
    // stairs (24 steps)
    for (let i = 0; i < 24; i++) {
      const y = 0.25 * (i + 1), z0 = -12 - 0.5 * i;
      sBox(4, y / 2, z0 - 0.25, 4, y, 0.5, M.concrete, { tile: 1 });
      sBox(4, y + 0.003, z0 - 0.04, 4, 0.006, 0.08, M.hazard, { noPhys: true, cast: false });
    }
    const sq = new Q4().setFromAxisAngle(new V3(1, 0, 0), 0.4636);
    sBox(6.05, 3.55, -18, 0.05, 1.1, 13.4, null, { quat: sq });
    sBox(6.05, 4.05, -18, 0.07, 0.07, 13.4, M.yellow, { quat: sq, noPhys: true });
    // slide
    const th = Math.atan2(6, 14);
    const q = new Q4().setFromAxisAngle(new V3(0, 0, 1), th);
    sBox(-23 + 0.15 * Math.sin(th), 3 - 0.15 * Math.cos(th), -29.5, 15.5, 0.3, 7, M.steel, { quat: q, phys: 'slick', surface: 'metal' });
    for (const z of [-33.05, -25.95]) sBox(-23, 3.3, z, 15.5, 0.6, 0.1, M.yellow, { quat: q, surface: 'metal' });
    sBox(-33, 0.18, -29.5, 5, 0.36, 7, M.mat, { tile: 2, phys: 'mat', surface: 'mat' });
    signMesh(signTexture('B2', 'FALL TOWER', 'Stairs, 6 m drop, slide', '#ffb347'), 8, 2, -5, 10, -D / 2 + 0.05, 0);
    const fill = new THREE.PointLight(0xcfe3ff, 25, 22, 2); fill.position.set(-5, 3.5, -29); scene.add(fill);
  }

  // ---------------- C3: ballistics range
  {
    sBox(31, 1.5, -7.6, 26, 3, 0.3, M.concrete, { tile: 2 });
    sBox(31, 1.5, 7.6, 26, 3, 0.3, M.concrete, { tile: 2 });
    sBox(44.2, 2.2, 0, 1.6, 4.4, 15, M.sand, { tile: 2, surface: 'sand' });
    sBox(42.6, 0.6, 0, 1.6, 1.2, 15, M.sand, { tile: 2, surface: 'sand' });
    sBox(17, 0.42, 0, 0.9, 0.84, 3, M.darkSteel, { surface: 'metal' });
    sBox(17, 0.86, 0, 1.0, 0.04, 3.1, M.steel, { noPhys: true });
    for (let x = 20; x <= 40; x += 5) sBox(x, 0.003, 0, 0.12, 0.006, 14, M.paintWhite, { noPhys: true, cast: false });
    // paper targets
    for (const z of [-4.5, 0, 4.5]) {
      sBox(28, 0.8, z, 0.08, 1.6, 0.08, M.darkSteel, { surface: 'metal' });
      sBox(28, 1.7, z, 0.04, 0.9, 0.9, M.target, { surface: 'wood' });
    }
    // swinging steel plates
    sBox(38, 2.3, 0, 0.15, 0.15, 8, M.darkSteel, { surface: 'metal' });
    for (const z of [-3.8, 3.8]) sBox(38, 1.15, z, 0.15, 2.3, 0.15, M.darkSteel, { surface: 'metal' });
    G.rangePlates = [];
    for (const z of [-2.4, -0.8, 0.8, 2.4]) {
      const b = makeBody({ mass: 14, position: new V3(38, 1.95, z), angularDamping: 0.3, ud: { type: 'plate', surface: 'metal' }, allowSleep: true });
      b.addShape(new CANNON.Box(new CV3(0.015, 0.25, 0.22)));
      Phys.add(b, true);
      const piv = new V3(38, 2.22, z);
      const hc = new CANNON.HingeConstraint(Phys.anchor, b, { pivotA: new CV3(piv.x - Phys.anchor.position.x, piv.y - Phys.anchor.position.y, piv.z - Phys.anchor.position.z), axisA: new CV3(0, 0, 1), pivotB: new CV3(0, 0.27, 0), axisB: new CV3(0, 0, 1) });
      Phys.addConstraint(hc);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.44), new THREE.MeshStandardMaterial({ color: 0xd8dde0, roughness: 0.4, metalness: 0.7 }));
      m.castShadow = true; scene.add(m);
      const plate = { body: b, mesh: m, _p: new V3(), _q: new Q4() };
      b.addEventListener('collide', (e) => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 0.8) SFX.impact(toT(b.position), clamp(v / 6, 0.2, 1), 'metal'); });
      G.rangePlates.push(plate);
    }
    signMesh(signTexture('C3', 'BALLISTICS RANGE', 'Firearms testing lane', '#ff5a5a'), 8, 2, W / 2 - 0.05, 8.5, -12, -Math.PI / 2);
    const rl = new THREE.PointLight(0xfff1dd, 18, 20, 2); rl.position.set(33, 4, 0); scene.add(rl);
  }

  // ---------------- D4: blast chamber
  {
    const x0 = -42, x1 = -22, z0 = -9, z1 = 9, h = 6.5;
    sBox((x0 + x1) / 2, h / 2, z0 - 0.5, x1 - x0 + 2, h, 1, M.concrete, { tile: 2 });
    sBox((x0 + x1) / 2, h / 2, z1 + 0.5, x1 - x0 + 2, h, 1, M.concrete, { tile: 2 });
    sBox(x0 - 0.5, h / 2, 0, 1, h, z1 - z0, M.concrete, { tile: 2 });
    // east wall with door (z -2.5..2.5) and observation window (z 4.5..8, y 1.2..3)
    sBox(x1 + 0.5, h / 2, (z0 - 2.5) / 2, 1, h, -2.5 - z0, M.concrete, { tile: 2 });
    sBox(x1 + 0.5, (h + 3) / 2, 0, 1, h - 3, 5, M.concrete, { tile: 2 });
    sBox(x1 + 0.5, h / 2, 3.5, 1, h, 2, M.concrete, { tile: 2 });
    sBox(x1 + 0.5, h / 2, 8.5, 1, h, 1, M.concrete, { tile: 2 });
    sBox(x1 + 0.5, 0.6, 6.25, 1, 1.2, 3.5, M.concrete, { tile: 2 });
    sBox(x1 + 0.5, (h + 3) / 2, 6.25, 1, h - 3, 3.5, M.concrete, { tile: 2 });
    const glass = sBox(x1 + 0.5, 2.1, 6.25, 0.08, 1.8, 3.5, M.glass, { surface: 'glass', cast: false });
    glass.mesh.renderOrder = 5;
    sBox((x0 + x1) / 2, h + 0.25, 0, x1 - x0 + 2, 0.5, z1 - z0 + 2, M.concrete, { tile: 2 });
    sBox((x0 + x1) / 2, 0.004, 0, x1 - x0, 0.008, z1 - z0, M.darkConcrete, { tile: 4, noPhys: true, cast: false });
    // hazard frame on door
    sBox(x1 + 1.02, 3.06, 0, 0.04, 0.25, 5.4, M.hazard, { tile: 1, noPhys: true });
    for (const z of [-2.62, 2.62]) sBox(x1 + 1.02, 1.5, z, 0.04, 3, 0.25, M.hazard, { tile: 1, noPhys: true });
    // beacon
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 16), M.redLight);
    beacon.position.set(x1 + 1.15, 3.6, -3.4); scene.add(beacon);
    G.beacon = beacon;
    const il = new THREE.PointLight(0xffd8b0, 40, 26, 2); il.position.set(-32, 5.5, 0); scene.add(il);
    signMesh(signTexture('D4', 'BLAST CHAMBER', 'Explosives testing - reinforced', '#ff5a5a'), 6, 1.5, x1 + 1.06, 4.8, 0, Math.PI / 2);
    makeButton(-19.5, -4.5, -Math.PI / 2 + 0.4, 'DETONATE', 'Chamber explosives', () => {
      let n = 0;
      for (const p of G.props.slice()) {
        const b = p.body.position;
        if (p.explosive && b.x > x0 && b.x < x1 && b.z > z0 && b.z < z1) { p.detonate(0.2 + n * 0.12); n++; }
      }
      for (const s of G.stickers) if (s.kind === 'charge') { const w = s.worldPos(new V3()); if (w.x > x0 && w.x < x1 && w.z > z0 && w.z < z1) { s.detonate(0.2 + n * 0.12); n++; } }
      toast(n ? `Detonating ${n} explosive${n > 1 ? 's' : ''} in the chamber` : 'No explosives inside the chamber');
    }, 0xff3b2f);
  }

  // ---------------- E5: impact zone (launch pad, trampoline, wrecking ball, conveyor, sweeper)
  {
    signMesh(signTexture('E5', 'IMPACT ZONE', 'Launch pad, wrecking ball, conveyor, sweeper', '#39e0c4'), 9, 2.25, 0, 8.5, D / 2 - 0.05, Math.PI);
    // impact wall with sensor
    const disp = makeDisplay(512, 256);
    const drawDisp = (v, peak) => {
      const c = disp.ctx; c.fillStyle = '#061014'; c.fillRect(0, 0, 512, 256);
      c.fillStyle = '#39e0c4'; c.font = '600 34px Bahnschrift, Segoe UI, Arial'; c.textAlign = 'center'; c.fillText('IMPACT SENSOR', 256, 50);
      c.fillStyle = '#fff'; c.font = '700 96px Bahnschrift, Consolas, monospace'; c.fillText(v.toFixed(1), 256, 150);
      c.fillStyle = '#93a4ad'; c.font = '30px Bahnschrift, Segoe UI, Arial'; c.fillText(`m/s   |   peak ${peak.toFixed(1)} m/s`, 256, 212);
      disp.tex.needsUpdate = true;
    };
    drawDisp(0, 0);
    const wall = sBox(-10, 5, 35.7, 10, 10, 0.6, M.plate, { tile: 1, surface: 'metal' });
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshBasicMaterial({ map: disp.tex, color: new THREE.Color(1.6, 1.6, 1.6) }));
    dm.position.set(-10, 10.8, 35.35); dm.rotation.y = Math.PI; scene.add(dm);
    const sensor = { peak: 0, last: 0, draw: drawDisp };
    G.impactSensor = sensor;
    wall.body.addEventListener('collide', (e) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 1) return;
      sensor.last = v; sensor.peak = Math.max(sensor.peak, v); drawDisp(v, sensor.peak);
    });
    // launch pad (kinematic plate)
    const lp = { x: -10, z: 22, t: -1 };
    for (const [x, z, sx, sz] of [[-10, 20.3, 3.6, 0.3], [-10, 23.7, 3.6, 0.3], [-11.65, 22, 0.3, 3.1], [-8.35, 22, 0.3, 3.1]]) sBox(x, 0.1, z, sx, 0.2, sz, M.hazard, { tile: 1, surface: 'metal' });
    const lpBody = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 });
    lpBody.addShape(new CANNON.Box(new CV3(1.5, 0.1, 1.5))); lpBody.position.set(-10, 0.1, 22); lpBody.ud = { type: 'static', surface: 'metal' };
    Phys.world.addBody(lpBody);
    const lpMesh = new THREE.Mesh(boxGeoUV(3, 0.2, 3, 1), M.plate); lpMesh.receiveShadow = true; lpMesh.castShadow = true; scene.add(lpMesh);
    lp.body = lpBody; lp.mesh = lpMesh;
    lp.update = (dt) => {
      if (lp.t >= 0) {
        lp.t += dt;
        const y = lp.t < 0.12 ? lerp(0.1, 0.45, lp.t / 0.12) : lerp(0.45, 0.1, clamp((lp.t - 0.4) / 1.2, 0, 1));
        lpBody.position.y = y;
        if (lp.t > 1.7) { lp.t = -1; lpBody.position.y = 0.1; }
      }
      lpMesh.position.set(lpBody.position.x, lpBody.position.y, lpBody.position.z);
    };
    lp.reset = () => { lp.t = -1; lpBody.position.y = 0.1; };
    G.machines.push(lp);
    makeButton(-14.5, 17.5, Math.PI / 4 + Math.PI, 'LAUNCH', 'Catapult plate', () => {
      if (lp.t >= 0) return;
      lp.t = 0; SFX.machine(new V3(-10, 0.5, 22)); SFX.whoosh(new V3(-10, 1, 22), 0.4, 0.6);
      const launched = new Set();
      for (const b of Phys.world.bodies) {
        if (b.type !== CANNON.Body.DYNAMIC) continue;
        if (Math.abs(b.position.x + 10) < 1.75 && Math.abs(b.position.z - 22) < 1.75 && b.position.y < 2.6) {
          const ud = b.ud || {};
          if (ud.type === 'human') launched.add(ud.human);
          else { b.wakeUp(); b.velocity.set(b.velocity.x * 0.2, 13, 9); b.angularVelocity.set(rand(-3, 3), rand(-3, 3), rand(-3, 3)); }
        }
      }
      for (const h of launched) { h.fall(); for (const p of h.partList) { p.body.velocity.set(rand(-0.4, 0.4), 13 + rand(-0.3, 0.3), 9 + rand(-0.3, 0.3)); p.body.angularVelocity.set(rand(-2, 2), 0, rand(-2, 2)); } }
    }, 0xff7a00);

    // trampoline
    {
      const tx = -24, tz = 23;
      for (const [x, z, sx, sz] of [[tx, tz - 1.9, 4.2, 0.3], [tx, tz + 1.9, 4.2, 0.3], [tx - 1.95, tz, 0.3, 3.5], [tx + 1.95, tz, 0.3, 3.5]]) sBox(x, 0.35, z, sx, 0.7, sz, M.darkSteel, { surface: 'metal' });
      for (const [x, z, sx, sz] of [[tx, tz - 1.9, 4.25, 0.32], [tx, tz + 1.9, 4.25, 0.32], [tx - 1.95, tz, 0.32, 3.5], [tx + 1.95, tz, 0.32, 3.5]]) sBox(x, 0.71, z, sx, 0.03, sz, new THREE.MeshStandardMaterial({ color: 0x2a6fd6, roughness: 0.7 }), { noPhys: true });
      const tr = sBox(tx, 0.5, tz, 3.6, 0.1, 3.5, new THREE.MeshStandardMaterial({ color: 0x111316, roughness: 0.8 }), { phys: 'tramp', surface: 'rubber' });
      tr.body.addEventListener('collide', (e) => {
        const o = e.body, v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (v < 1.2 || o.type !== CANNON.Body.DYNAMIC) return;
        const boost = clamp(v * 1.05, 5.5, 15);
        const ud = o.ud || {};
        if (ud.type === 'human') { if (G.time - (ud.human.lastBounce || 0) < 0.25) return; ud.human.lastBounce = G.time; for (const p of ud.human.partList) p.body.velocity.y = Math.max(p.body.velocity.y, boost); if (ud.human.state === 'active') ud.human.jumping = 1.0; }
        else o.velocity.y = Math.max(o.velocity.y, boost);
        SFX.impact(toT(o.position), 0.6, 'rubber');
      });
    }

    // wrecking ball
    {
      const px = 12, py = 13.3, pz = 24, L = 11.8, R = 0.9;
      sBox(px, py + 0.2, pz, 6, 0.4, 0.6, M.darkSteel, { noPhys: true });
      const ball = makeBody({ mass: 900, position: new V3(px, py - L, pz), linearDamping: 0.01, angularDamping: 0.05, ud: { type: 'machine', surface: 'metal' }, allowSleep: false });
      ball.addShape(new CANNON.Sphere(R));
      Phys.add(ball, true);
      const piv = new CV3(px - Phys.anchor.position.x, py - Phys.anchor.position.y, pz - Phys.anchor.position.z);
      const c = new CANNON.PointToPointConstraint(Phys.anchor, piv, ball, new CV3(0, L, 0), 1e7);
      Phys.addConstraint(c);
      const bm = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.45, metalness: 0.85, map: TEX.steel }));
      bm.castShadow = true; scene.add(bm);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 10, 20), M.darkSteel); hook.position.y = R + 0.12; bm.add(hook);
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 8), M.darkSteel); cable.castShadow = true; scene.add(cable);
      ball.addEventListener('collide', (e) => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 1.5) SFX.impact(toT(ball.position), clamp(v / 8, 0.3, 1), 'metal'); });
      const wb = { pull: -1, ball, mesh: bm, cable, _p: new V3(), _q: new Q4() };
      const setAngle = (phi) => {
        ball.position.set(px + L * Math.sin(phi), py - L * Math.cos(phi), pz);
        ball.quaternion.setFromAxisAngle(new CV3(0, 0, 1), phi);
        ball.velocity.set(0, 0, 0); ball.angularVelocity.set(0, 0, 0);
      };
      wb.update = (dt) => {
        if (wb.pull >= 0) {
          wb.pull += dt;
          const k = smoothstep(0, 2.4, wb.pull);
          setAngle(lerp(wb.phi0, 1.15, k));
          if (wb.pull > 2.6) { wb.pull = -1; ball.type = CANNON.Body.DYNAMIC; ball.velocity.set(0, 0, 0); ball.wakeUp(); SFX.thunk(toT(ball.position)); }
        }
      };
      wb.sync = (alpha) => {
        interpBody(ball, alpha, wb._p, wb._q);
        bm.position.copy(wb._p); bm.quaternion.copy(wb._q);
        const top = new V3(px, py, pz), bt = wb._p.clone().add(new V3(0, R + 0.2, 0).applyQuaternion(wb._q));
        cable.position.copy(top).add(bt).multiplyScalar(0.5);
        cable.scale.set(1, top.distanceTo(bt), 1);
        cable.quaternion.setFromUnitVectors(new V3(0, 1, 0), top.clone().sub(bt).normalize());
      };
      wb.reset = () => { wb.pull = -1; ball.type = CANNON.Body.DYNAMIC; setAngle(0); };
      G.machines.push(wb);
      makeButton(17, 19, Math.PI + 0.5, 'WRECKING BALL', 'Pull back and release', () => {
        if (wb.pull >= 0) return;
        const d = new V3(ball.position.x - px, ball.position.y - py, 0);
        wb.phi0 = Math.atan2(d.x, -d.y);
        ball.type = CANNON.Body.KINEMATIC; wb.pull = 0;
        SFX.machine(toT(ball.position));
        toast('Wrecking ball is being pulled back...');
      }, 0xffb347);
    }

    // conveyor belt
    {
      const cx = 0, z0 = 16, z1 = 31, top = 0.45;
      const beltTex = (() => { const { c, ctx } = makeCanvas(64, 256); ctx.fillStyle = '#26282b'; ctx.fillRect(0, 0, 64, 256); ctx.fillStyle = '#3b3e42'; for (let y = 0; y < 256; y += 32) ctx.fillRect(0, y, 64, 8); return texFrom(c, true); })();
      beltTex.repeat.set(1, (z1 - z0) / 1.2);
      const beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.85 });
      sBox(cx, top / 2, (z0 + z1) / 2, 2.6, top, z1 - z0, beltMat, { surface: 'rubber' });
      for (const s of [-1, 1]) sBox(cx + s * 1.4, top + 0.1, (z0 + z1) / 2, 0.15, 0.4, z1 - z0, M.yellow, { surface: 'metal' });
      const cv = { on: false, speed: 2.4 };
      cv.physicsStep = (h) => {
        if (!cv.on) return;
        for (const b of Phys.world.bodies) {
          if (b.type !== CANNON.Body.DYNAMIC) continue;
          const p = b.position;
          if (Math.abs(p.x - cx) < 1.3 && p.z > z0 && p.z < z1 && p.y > top && p.y < top + 1.2) {
            b.wakeUp(); b.velocity.z += (cv.speed - b.velocity.z) * 0.12; b.velocity.x *= 0.98;
          }
        }
      };
      cv.update = (dt) => { if (cv.on) beltTex.offset.y -= dt * cv.speed / 1.2; };
      cv.reset = () => { cv.on = false; };
      G.machines.push(cv);
      sBox(cx, 0.2, 33.5, 3.2, 0.4, 3, M.mat, { tile: 2, phys: 'mat', surface: 'mat' });
      makeButton(-3.2, 15, Math.PI - 0.3, 'CONVEYOR', 'Toggle belt', () => { cv.on = !cv.on; toast(cv.on ? 'Conveyor belt running' : 'Conveyor belt stopped'); SFX.machine(new V3(0, 0.5, 20)); }, 0x2d9cff);
    }

    // sweeper arm
    {
      const sx = 32, sz = 24;
      sBox(sx, 0.6, sz, 0.8, 1.2, 0.8, M.darkSteel, { surface: 'metal' });
      const arm = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 });
      arm.addShape(new CANNON.Box(new CV3(5, 0.13, 0.13))); arm.position.set(sx, 0.55, sz); arm.ud = { type: 'static', surface: 'metal' };
      Phys.world.addBody(arm);
      const am = new THREE.Mesh(boxGeoUV(10, 0.26, 0.26, 1), M.hazard); am.castShadow = true; scene.add(am);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.2, 24), M.yellow); cap.position.set(sx, 1.25, sz); scene.add(cap);
      const sw = { on: false, w: 0 };
      sw.update = (dt) => {
        sw.w = damp(sw.w, sw.on ? 1.6 : 0, 1.5, dt);
        arm.angularVelocity.set(0, sw.w, 0);
        am.position.set(arm.position.x, arm.position.y, arm.position.z); am.quaternion.set(arm.quaternion.x, arm.quaternion.y, arm.quaternion.z, arm.quaternion.w);
      };
      sw.reset = () => { sw.on = false; sw.w = 0; arm.angularVelocity.set(0, 0, 0); arm.quaternion.set(0, 0, 0, 1); };
      G.machines.push(sw);
      makeButton(25.5, 17, Math.PI + 0.6, 'SWEEPER', 'Toggle rotating arm', () => { sw.on = !sw.on; toast(sw.on ? 'Sweeper arm started' : 'Sweeper arm stopping'); SFX.machine(new V3(sx, 1, sz)); }, 0x9b59ff);
    }
  }

  // ---------------- lighting
  const hemi = new THREE.HemisphereLight(0xdfe9f5, 0x8a857e, 0.6); // the light floor throws light back up at the roof
  scene.add(hemi);
  const sun = G.sun = new THREE.DirectionalLight(0xfff4e6, 2.2);
  sun.castShadow = true;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
  const sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  scene.add(sun); scene.add(sun.target);
  G.sunOffset = new V3(14, 36, 9);
  mergeStaticMeshes(scene);
}

// Bake all static boxes that share a material into one mesh (far fewer draw calls)
function mergeStaticMeshes(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  for (const m of scene.children.slice()) {
    if (!m.isMesh || !m.userData.static || m.material.transparent || m.renderOrder !== 0 || Array.isArray(m.material)) continue;
    const key = m.material.uuid + (m.castShadow ? ':c' : ':n');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    let nv = 0, ni = 0;
    for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    const nm = new THREE.Matrix3(), v = new V3();
    for (const m of list) {
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); pos.set([v.x, v.y, v.z], (vo + i) * 3);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], (vo + i) * 3);
        if (U) uv.set([U.getX(i), U.getY(i)], (vo + i) * 2);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io++] = i + vo;
      vo += P.count;
      scene.remove(m); g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, list[0].material);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }
}

function buildEnvMap(renderer) {
  // A simple room with bright ceiling panels, prefiltered for PBR reflections
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(60, 14, 50), new THREE.MeshBasicMaterial({ color: 0x5c6166, side: THREE.BackSide }));
  room.position.y = 7; s.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 50), new THREE.MeshBasicMaterial({ color: 0x8a8d90 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.01; s.add(floor);
  const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 8.5) });
  for (let x = -24; x <= 24; x += 8) for (let z = -18; z <= 18; z += 9) { const l = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 0.8), lm); l.position.set(x, 13.9, z); s.add(l); }
  const wm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3.0) });
  for (let x = -24; x <= 24; x += 8) { const w = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 0.1), wm); w.position.set(x, 11, -24.9); s.add(w); const w2 = w.clone(); w2.position.z = 24.9; s.add(w2); }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.03, 0.1, 100);
  pm.dispose();
  return rt.texture;
}

function resetMachines() {
  for (const m of G.machines) if (m.reset) m.reset();
  if (World.cur && World.cur.id !== 'lab') return;
  if (G.impactSensor) { G.impactSensor.peak = 0; G.impactSensor.draw(0, 0); }
  for (const p of G.rangePlates || []) { p.body.velocity.set(0, 0, 0); p.body.angularVelocity.set(0, 0, 0); p.body.quaternion.set(0, 0, 0, 1); p.body.position.set(38, 1.95, p.body.position.z); }
}
