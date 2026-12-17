'use strict';
// ---------------------------------------------------------------------------
// Interactive props: crates, barrels, balls, furniture, explosives, balloons
// ---------------------------------------------------------------------------
const MAT = {};
function buildPropMaterials() {
  MAT.crate = new THREE.MeshStandardMaterial({ map: TEX.crate, normalMap: TEX.crateNormal, roughness: 0.8 });
  MAT.cardboard = new THREE.MeshStandardMaterial({ map: TEX.cardboard, roughness: 0.95 });
  MAT.metalCrate = new THREE.MeshStandardMaterial({ map: TEX.plate, normalMap: TEX.plateNormal, color: 0x8fa3b0, roughness: 0.45, metalness: 0.75 });
  MAT.steel = new THREE.MeshStandardMaterial({ map: TEX.steel, color: 0xb8bec4, roughness: 0.35, metalness: 0.85 });
  MAT.darkSteel = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.5, metalness: 0.7 });
  MAT.drumCap = new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.5, metalness: 0.6 });
  MAT.barrelRed = new THREE.MeshStandardMaterial({ map: TEX.barrelRed, roughness: 0.5, metalness: 0.3 });
  MAT.barrelBlue = new THREE.MeshStandardMaterial({ map: TEX.barrelBlue, roughness: 0.5, metalness: 0.3 });
  MAT.concrete = new THREE.MeshStandardMaterial({ map: TEX.concrete, normalMap: TEX.concreteNormal, color: 0xb0aaa0, roughness: 0.95 });
  MAT.wood = new THREE.MeshStandardMaterial({ color: 0xa87a4c, roughness: 0.75 });
  MAT.rubber = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  MAT.cone = new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.6 });
  MAT.white = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.5 });
  MAT.mattress = new THREE.MeshStandardMaterial({ map: TEX.mat, normalMap: TEX.matNormal, color: 0xbfd0e8, roughness: 0.9 });
  MAT.bowling = new THREE.MeshPhysicalMaterial({ color: 0x3b1a5c, roughness: 0.12, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.05 });
  MAT.mine = new THREE.MeshStandardMaterial({ color: 0x3e4a32, roughness: 0.7, metalness: 0.3 });
  MAT.ledRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.3, 0.2) });
  MAT.ledGreen = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 5, 0.6) });
  MAT.grenade = new THREE.MeshStandardMaterial({ color: 0x4b5a3a, roughness: 0.6, metalness: 0.3 });
  // beach ball and basketball textures
  {
    const { c, ctx } = makeCanvas(512, 256);
    const cols = ['#e33', '#fff', '#2a7de1', '#fff', '#f3c623', '#fff'];
    cols.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(i * 512 / 6, 0, 512 / 6 + 1, 256); });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 512, 18); ctx.fillRect(0, 238, 512, 18);
    MAT.beach = new THREE.MeshStandardMaterial({ map: texFrom(c, true), roughness: 0.35 });
  }
  {
    const c = pixelCanvas(512, 256, (x, y, col) => { const n = hash2(x >> 1, y >> 1, 4); col[0] = 205 + n * 20; col[1] = 92 + n * 12; col[2] = 30; });
    const ctx = c.getContext('2d'); ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 128); ctx.lineTo(512, 128); ctx.stroke();
    for (const x of [128, 384]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
    for (const x of [0, 256, 512]) { ctx.beginPath(); ctx.ellipse(x, 128, 60, 128, 0, 0, Math.PI * 2); ctx.stroke(); }
    MAT.basket = new THREE.MeshStandardMaterial({ map: texFrom(c, true), roughness: 0.75 });
  }
  {
    const { c, ctx } = makeCanvas(64, 256);
    ctx.fillStyle = '#ff6a10'; ctx.fillRect(0, 0, 64, 256); ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 70, 64, 40); ctx.fillRect(0, 140, 64, 30);
    MAT.cone = new THREE.MeshStandardMaterial({ map: texFrom(c, true), roughness: 0.6 });
  }
}

function boxGeoUV(sx, sy, sz, tile) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (!tile) return g;
  const uv = g.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile);
  }
  return g;
}

// Each def: name, cat, desc, mass, hh (half height for placement), make(): {shapes:[{shape, offset, quat}], mesh}
const PROP_DEFS = {
  crate: { name: 'Wooden Crate', cat: 'Props', desc: '25 kg', mass: 25, hh: 0.4, sound: 'wood',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.4, 0.4, 0.4)) }], mesh: new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), MAT.crate) }; } },
  smallCrate: { name: 'Small Crate', cat: 'Props', desc: '9 kg', mass: 9, hh: 0.25, sound: 'wood',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.25, 0.25, 0.25)) }], mesh: new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), MAT.crate) }; } },
  metalCrate: { name: 'Steel Crate', cat: 'Props', desc: '140 kg', mass: 140, hh: 0.5, sound: 'metal',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.5, 0.5, 0.5)) }], mesh: new THREE.Mesh(boxGeoUV(1, 1, 1, 1), MAT.metalCrate) }; } },
  cardboard: { name: 'Cardboard Box', cat: 'Props', desc: '2 kg', mass: 2, hh: 0.21, sound: 'cardboard',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.28, 0.21, 0.21)) }], mesh: new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.42), MAT.cardboard) }; } },
  drum: { name: 'Oil Drum', cat: 'Props', desc: '30 kg, rolls', mass: 30, hh: 0.44, sound: 'metal',
    make() { return { shapes: [{ shape: new CANNON.Cylinder(0.29, 0.29, 0.88, 14) }], mesh: new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 28), [MAT.barrelBlue, MAT.drumCap, MAT.drumCap]) }; } },
  cinder: { name: 'Cinder Block', cat: 'Props', desc: '14 kg', mass: 14, hh: 0.1, sound: 'concrete',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.2, 0.1, 0.1)) }], mesh: new THREE.Mesh(boxGeoUV(0.4, 0.2, 0.2, 1), MAT.concrete) }; } },
  plank: { name: 'Wooden Plank', cat: 'Props', desc: '2.4 m, 9 kg', mass: 9, hh: 0.025, sound: 'wood',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(1.2, 0.025, 0.125)) }], mesh: new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.05, 0.25), MAT.wood) }; } },
  beam: { name: 'Steel I-Beam', cat: 'Props', desc: '3 m, 160 kg', mass: 160, hh: 0.15, sound: 'metal',
    make() {
      const g = new THREE.Group();
      const a = new THREE.Mesh(new THREE.BoxGeometry(3, 0.03, 0.2), MAT.darkSteel); a.position.y = 0.135;
      const b = a.clone(); b.position.y = -0.135;
      const c = new THREE.Mesh(new THREE.BoxGeometry(3, 0.24, 0.025), MAT.darkSteel);
      g.add(a, b, c);
      return { shapes: [{ shape: new CANNON.Box(new CV3(1.5, 0.15, 0.1)) }], mesh: g };
    } },
  chair: { name: 'Chair', cat: 'Props', desc: '6 kg', mass: 6, hh: 0.45, sound: 'wood',
    make() {
      const g = new THREE.Group(), shapes = [];
      const add = (sx, sy, sz, x, y, z, m) => { const mm = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m || MAT.wood); mm.position.set(x, y, z); g.add(mm); shapes.push({ shape: new CANNON.Box(new CV3(sx / 2, sy / 2, sz / 2)), offset: new CV3(x, y, z) }); };
      add(0.46, 0.05, 0.46, 0, 0.0, 0);
      for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) add(0.04, 0.43, 0.04, x, -0.235, z, MAT.darkSteel);
      add(0.46, 0.46, 0.04, 0, 0.255, -0.21);
      return { shapes, mesh: g };
    } },
  table: { name: 'Lab Table', cat: 'Props', desc: '30 kg', mass: 30, hh: 0.37, sound: 'wood',
    make() {
      const g = new THREE.Group(), shapes = [];
      const add = (sx, sy, sz, x, y, z, m) => { const mm = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); mm.position.set(x, y, z); g.add(mm); shapes.push({ shape: new CANNON.Box(new CV3(sx / 2, sy / 2, sz / 2)), offset: new CV3(x, y, z) }); };
      add(1.6, 0.05, 0.8, 0, 0.345, 0, MAT.white);
      for (const [x, z] of [[-0.74, -0.34], [0.74, -0.34], [-0.74, 0.34], [0.74, 0.34]]) add(0.05, 0.69, 0.05, x, -0.025, z, MAT.steel);
      return { shapes, mesh: g };
    } },
  cone: { name: 'Traffic Cone', cat: 'Props', desc: '2 kg', mass: 2, hh: 0.31, sound: 'rubber',
    make() {
      const g = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.16, 0.58, 24, 1, true), MAT.cone); c.position.y = 0.02;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.38), MAT.rubber); b.position.y = -0.285;
      g.add(c, b);
      return { shapes: [{ shape: new CANNON.Cylinder(0.04, 0.17, 0.58, 10), offset: new CV3(0, 0.02, 0) }, { shape: new CANNON.Box(new CV3(0.19, 0.015, 0.19)), offset: new CV3(0, -0.285, 0) }], mesh: g };
    } },
  tire: { name: 'Tire', cat: 'Props', desc: '10 kg, rolls', mass: 10, hh: 0.35, sound: 'rubber',
    make() {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.1, 14, 30), MAT.rubber);
      const q = new CQ().setFromAxisAngle(new CV3(1, 0, 0), Math.PI / 2);
      return { shapes: [{ shape: new CANNON.Cylinder(0.35, 0.35, 0.22, 14), quat: q }], mesh: m };
    } },
  mattress: { name: 'Crash Mattress', cat: 'Props', desc: 'Soft landing, 12 kg', mass: 12, hh: 0.09, sound: 'cardboard', material: 'mat',
    make() { return { shapes: [{ shape: new CANNON.Box(new CV3(0.95, 0.09, 0.45)) }], mesh: new THREE.Mesh(boxGeoUV(1.9, 0.18, 0.9, 2), MAT.mattress) }; } },
  ramp: { name: 'Wedge Ramp', cat: 'Props', desc: '80 kg', mass: 80, hh: 0.3, sound: 'wood',
    make() {
      const L = 0.8, W = 0.5, H = 0.3;
      const verts = [new CV3(-L, -H, -W), new CV3(L, -H, -W), new CV3(L, -H, W), new CV3(-L, -H, W), new CV3(L, H, -W), new CV3(L, H, W)];
      const faces = [[0, 1, 2, 3], [0, 4, 1], [3, 2, 5], [1, 4, 5, 2], [0, 3, 5, 4]];
      const shape = new CANNON.ConvexPolyhedron({ vertices: verts, faces });
      const g = new THREE.BufferGeometry();
      const P = [], tri = (a, b, c) => { for (const v of [a, b, c]) P.push(verts[v].x, verts[v].y, verts[v].z); };
      tri(0, 1, 2); tri(0, 2, 3); tri(0, 4, 1); tri(3, 2, 5); tri(1, 4, 5); tri(1, 5, 2); tri(0, 3, 5); tri(0, 5, 4);
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
      const uv = []; for (let i = 0; i < P.length; i += 3) uv.push(P[i] + P[i + 2], P[i + 1] + P[i + 2]);
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      return { shapes: [{ shape }], mesh: new THREE.Mesh(g, MAT.crate) };
    } },
  beachBall: { name: 'Beach Ball', cat: 'Toys', desc: 'Light and bouncy', mass: 0.4, hh: 0.32, sound: 'rubber', material: 'bouncy', damping: 0.25,
    make() { return { shapes: [{ shape: new CANNON.Sphere(0.32) }], mesh: new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 20), MAT.beach) }; } },
  basketball: { name: 'Basketball', cat: 'Toys', desc: '0.6 kg', mass: 0.6, hh: 0.12, sound: 'rubber', material: 'bouncy',
    make() { return { shapes: [{ shape: new CANNON.Sphere(0.12) }], mesh: new THREE.Mesh(new THREE.SphereGeometry(0.12, 28, 18), MAT.basket) }; } },
  bowling: { name: 'Bowling Ball', cat: 'Toys', desc: '7 kg', mass: 7, hh: 0.11, sound: 'concrete',
    make() { return { shapes: [{ shape: new CANNON.Sphere(0.11) }], mesh: new THREE.Mesh(new THREE.SphereGeometry(0.11, 28, 18), MAT.bowling) }; } },
  wreckBall: { name: 'Steel Ball', cat: 'Toys', desc: '200 kg sphere', mass: 200, hh: 0.4, sound: 'metal',
    make() { return { shapes: [{ shape: new CANNON.Sphere(0.4) }], mesh: new THREE.Mesh(new THREE.SphereGeometry(0.4, 32, 22), MAT.steel) }; } },
  explosiveBarrel: { name: 'Explosive Barrel', cat: 'Explosives', desc: 'Detonates on hit', mass: 35, hh: 0.44, sound: 'metal', explosive: 1.2,
    make() { return { shapes: [{ shape: new CANNON.Cylinder(0.29, 0.29, 0.88, 14) }], mesh: new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 28), [MAT.barrelRed, MAT.drumCap, MAT.drumCap]) }; } },
  mine: { name: 'Pressure Mine', cat: 'Explosives', desc: 'Arms after 1.5 s', mass: 2, hh: 0.03, sound: 'metal', explosive: 1.0, mine: true,
    make() {
      const g = new THREE.Group();
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.05, 24), MAT.mine);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 16), MAT.darkSteel); b.position.y = 0.032;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), MAT.ledGreen); led.position.set(0.1, 0.03, 0);
      g.add(a, b, led); g.userData.led = led;
      return { shapes: [{ shape: new CANNON.Cylinder(0.15, 0.16, 0.05, 12) }], mesh: g };
    } },
  punchBag: { name: 'Punching Bag', cat: 'Toys', desc: 'Hangs from the A1 frame', mass: 32, hh: 0.55, sound: 'cardboard', material: 'mat', hidden: true, damping: 0.05,
    make() {
      const g = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: 0x8e1b1b, roughness: 0.45, normalMap: TEX.fabricNormal });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.1, 28), m);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.08, 28), MAT.rubber); cap.position.y = 0.52;
      const cap2 = cap.clone(); cap2.position.y = -0.52;
      g.add(body, cap, cap2);
      return { shapes: [{ shape: new CANNON.Cylinder(0.22, 0.22, 1.1, 14) }], mesh: g };
    } },
  // a fat old aerial bomb: goes off when it hits something hard (dropped, slammed into the floor or a wall, thrown), with a gigantic blast
  bigBomb: { name: 'Impact Bomb', cat: 'Explosives', desc: 'Drop it or slam it: enormous blast', mass: 55, hh: 0.32, sound: 'metal', explosive: 7, impact: 4.2, mega: true, damping: 0.04,
    make() { return bombModel(2, PROP_DEFS.bigBomb._m || (PROP_DEFS.bigBomb._m = { shell: new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.55, metalness: 0.45 }), band: new THREE.MeshStandardMaterial({ color: 0xd8b21c, roughness: 0.5, metalness: 0.3 }), steel: new THREE.MeshStandardMaterial({ color: 0x6b7075, roughness: 0.35, metalness: 0.85 }) }), false); } },
  // the nuclear bomb: five times the impact bomb (10 m long), same trigger, a city-sized blast
  nuke: { name: 'Nuclear Bomb', cat: 'Explosives', desc: '10 m long. Drop it: city-sized blast', mass: 420, hh: 1.6, sound: 'metal', explosive: 30, impact: 4.2, nuke: true, damping: 0.03,
    make() { return bombModel(10, PROP_DEFS.nuke._m || (PROP_DEFS.nuke._m = { shell: new THREE.MeshStandardMaterial({ color: 0xc9ccc4, roughness: 0.42, metalness: 0.55 }), band: new THREE.MeshStandardMaterial({ color: 0xe8c21a, roughness: 0.45, metalness: 0.2 }), steel: new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.32, metalness: 0.9 }) }), true); } },
  grenade: { name: 'Live Grenade', cat: 'Explosives', desc: '3 s fuse', mass: 0.45, hh: 0.05, sound: 'metal', explosive: 0.9, fuse: 3.0, hidden: false, damping: 0.1,
    make() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.045, 18, 12), MAT.grenade); body.scale.set(1, 1.25, 1);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.03, 12), MAT.darkSteel); top.position.y = 0.06;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), MAT.ledRed); led.position.set(0.02, 0.06, 0);
      g.add(body, top, led); g.userData.led = led;
      return { shapes: [{ shape: new CANNON.Sphere(0.05) }], mesh: g };
    } },
};

// the impact bomb and the nuclear bomb: built standing up at half size (S scales it), lying along x
function bombModel(S, M, nuke) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); body.rotation.z = -Math.PI / 2; body.scale.setScalar(S);
  const prof = (nuke ? [[0, -0.46], [0.07, -0.45], [0.12, -0.41], [0.15, -0.33], [0.165, -0.2], [0.17, -0.05], [0.17, 0.12], [0.16, 0.22], [0.13, 0.3], [0.09, 0.36], [0.07, 0.38]] : [[0, -0.46], [0.05, -0.45], [0.1, -0.41], [0.135, -0.33], [0.155, -0.2], [0.16, -0.05], [0.16, 0.12], [0.15, 0.22], [0.12, 0.3], [0.085, 0.36], [0.07, 0.38]]).map(a => new THREE.Vector2(a[0], a[1]));
  const R = nuke ? 0.17 : 0.16;
  body.add(new THREE.Mesh(new THREE.LatheGeometry(prof, nuke ? 48 : 32), M.shell));
  for (const y of [-0.27, 0.05]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.035, 48, 1, true), M.band); b.position.y = y; body.add(b); }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.16, 16), M.steel); tail.position.y = 0.45; body.add(tail);
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.2, 0.13), M.shell); f.position.y = 0.44; const piv = new THREE.Group(); piv.rotation.y = i * Math.PI / 2 + Math.PI / 4; f.position.z = 0.1; piv.add(f); body.add(piv); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 32), M.steel); ring.rotation.x = Math.PI / 2; ring.position.y = 0.52; body.add(ring);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 0.05, 12), M.steel); nose.position.y = -0.47; body.add(nose);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), MAT.ledRed); led.position.set(0, 0.12, R - 0.005); body.add(led); g.userData.led = led;
  if (nuke) { // radiation signs on both sides
    if (!M.sign) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#f2cc1c'; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill(); x.fillStyle = '#151515'; x.beginPath(); x.arc(128, 128, 20, 0, 7); x.fill(); for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 3; x.beginPath(); x.moveTo(128, 128); x.arc(128, 128, 104, a - Math.PI / 6, a + Math.PI / 6); x.closePath(); x.fill(); } x.fillStyle = '#f2cc1c'; x.beginPath(); x.arc(128, 128, 30, 0, 7); x.fill(); x.fillStyle = '#151515'; x.beginPath(); x.arc(128, 128, 20, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; M.sign = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }); }
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), M.sign); p.position.set(0, -0.11, s * (R + 0.003)); if (s < 0) p.rotation.y = Math.PI; body.add(p); }
  }
  const r0 = nuke ? 0.165 : 0.155;
  return { shapes: [-0.3, -0.1, 0.1].map(x => ({ shape: new CANNON.Sphere(r0 * S), offset: new CV3(x * S, 0, 0) })).concat([{ shape: new CANNON.Sphere(0.09 * S), offset: new CV3(0.33 * S, 0, 0) }, { shape: new CANNON.Sphere(0.15 * S), offset: new CV3(0.46 * S, 0, 0) }]), mesh: g };
}


class Prop {
  constructor(key, pos, quat, opts) { this.seed = opts && opts.seed !== undefined ? opts.seed : (Math.random() * 4294967296) >>> 0; withSeed(this.seed, () => this.init(key, pos, quat, opts)); }
  init(key, pos, quat, opts) {
    const def = this.def = PROP_DEFS[key];
    this.key = key; opts = opts || {};
    const built = def.make();
    this.mesh = built.mesh;
    this.mesh.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const b = this.body = makeBody({ mass: def.mass, material: Phys.mats[def.material || 'prop'], position: pos, quaternion: quat, linearDamping: def.damping || 0.02, angularDamping: 0.06, ud: { type: 'prop', prop: this } });
    for (const s of built.shapes) b.addShape(s.shape, s.offset, s.quat);
    Phys.add(b, true);
    this.explosive = def.explosive || 0;
    this.fuse = opts.fuse !== undefined ? opts.fuse : def.fuse;
    this.armT = def.mine ? 1.5 : 0; this.bornT = G.time;
    this.lastSound = 0; this.dmg = 0;
    this.alive = true;
    b.addEventListener('collide', (e) => this.onCollide(e));
    G.scene.add(this.mesh);
    G.props.push(this);
    this._p = new V3(); this._q = new Q4();
    this.sync(1);
  }
  onCollide(e) {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v > 1.2 && G.time - this.lastSound > 0.07) { this.lastSound = G.time; SFX.impact(toT(this.body.position), clamp(v / 10, 0.05, 1) * Math.min(1, 0.3 + this.def.mass / 20), this.def.sound); }
    if (this.explosive && !this.def.mine && !this.fuse && v > (this.def.impact || 12) && G.time - this.bornT > 0.6 && !(this.def.impact && e.body.ud && e.body.ud.type === 'player')) this.detonate(0.02); // walking into the impact bomb does not set it off
    this.impactBreak(v);
    if (this.def.mine && this.armT <= 0 && !this.armedToExplode) {
      const o = e.body.ud || {};
      if (o.type === 'human' || o.type === 'player' || (o.type === 'prop' && e.body.mass > 3) || v > 4) this.detonate(0.12);
    }
  }
  detonate(delay) {
    if (this.armedToExplode || !this.alive) return;
    this.armedToExplode = true; this.boomT = delay || 0.01;
  }
  update(dt) {
    if (!this.alive) return;
    if (this.breakT) { this.shatter(this.breakT.dir); return; }
    if (this.def.wreck) this.burnTick(dt);
    if (this.armT > 0) { this.armT -= dt; if (this.armT <= 0 && this.mesh.userData.led) { this.mesh.userData.led.material = MAT.ledRed; SFX.beep(toT(this.body.position), 2400, 0.05); } }
    if (this.fuse !== undefined && this.fuse !== null) {
      this.fuse -= dt;
      const led = this.mesh.userData.led;
      if (led) led.visible = (this.fuse % 0.4) > 0.2 || this.fuse < 0.6;
      if (Math.floor((this.fuse + dt) * 2.5) !== Math.floor(this.fuse * 2.5)) SFX.beep(toT(this.body.position), this.fuse < 1 ? 2600 : 1900, 0.04);
      if (this.fuse <= 0) this.detonate(0.001);
    }
    if (this.armedToExplode) {
      this.boomT -= dt;
      if (this.boomT <= 0) {
        const p = toT(this.body.position);
        this.remove();
        if (this.def.nuke) nukeExplode(p); else if (this.def.mega) megaExplode(p); else explode(p, this.explosive, 7);
      }
    }
  }
  sync(alpha) { interpBody(this.body, alpha, this._p, this._q); this.mesh.position.copy(this._p); this.mesh.quaternion.copy(this._q); }
  remove() {
    if (!this.alive) return;
    this.alive = false;
    // drop anything stuck to it
    for (const s of G.stickers.slice()) if (s.body === this.body) s.remove();
    for (const r of G.ropes.slice()) if (r.c.bodyA === this.body || r.c.bodyB === this.body) r.remove();
    Phys.remove(this.body);
    G.scene.remove(this.mesh); if (this.ownGeo) this.mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    const i = G.props.indexOf(this); if (i >= 0) G.props.splice(i, 1);
  }
}

function spawnProp(key, pos, yaw, opts) {
  const q = new CQ().setFromAxisAngle(new CV3(0, 1, 0), yaw || 0);
  const p = new Prop(key, pos, q, opts);
  if (!opts || !opts.noUndo) pushUndo(p.def.name, () => p.remove());
  return p;
}

// ---------------------------------------------------------------- balloons
class Balloon {
  constructor(attachBody, worldPoint) {
    const col = new THREE.Color().setHSL(Math.random(), 0.75, 0.5);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.15, clearcoat: 0.8, transmission: 0.0 }));
    this.mesh.scale.set(1, 1.2, 1); this.mesh.castShadow = true;
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.06, 8), this.mesh.material); knot.position.y = -0.37; knot.rotation.x = Math.PI; this.mesh.add(knot);
    const pos = new V3(worldPoint.x, worldPoint.y + 1.6, worldPoint.z);
    const b = this.body = makeBody({ mass: 1.2, position: pos, linearDamping: 0.5, angularDamping: 0.6, group: GROUP.BALLOON, ud: { type: 'balloon', balloon: this } });
    b.addShape(new CANNON.Sphere(0.32));
    Phys.add(b, true);
    this.rope = new Rope(b, new V3(0, -0.36, 0), attachBody, attachBody.pointToLocalFrame(toC(worldPoint)), 1.6, { color: 0xeeeeee, radius: 0.006 });
    G.scene.add(this.mesh);
    G.balloons = G.balloons || []; G.balloons.push(this);
    this._p = new V3(); this._q = new Q4();
    this.lift = 230;
  }
  physicsStep() {
    const b = this.body;
    if (G.gravityOn) b.force.y += b.mass * 9.81 + this.lift;
    b.force.x -= b.velocity.x * 6; b.force.y -= b.velocity.y * 6; b.force.z -= b.velocity.z * 6;
  }
  sync(alpha) { interpBody(this.body, alpha, this._p, this._q); this.mesh.position.copy(this._p); this.mesh.quaternion.copy(this._q); }
  pop() {
    SFX.pop(toT(this.body.position));
    FX.sparks(toT(this.body.position), null, 10, 3, [3, 3, 3]);
    this.remove();
  }
  remove() {
    if (this.removed) return;
    this.removed = true;
    this.rope.remove();
    Phys.remove(this.body); G.scene.remove(this.mesh);
    const i = G.balloons.indexOf(this); if (i >= 0) G.balloons.splice(i, 1);
  }
}

// ---------------------------------------------------------------- ropes
class Rope {
  constructor(bodyA, localA, bodyB, localB, length, opts) {
    opts = opts || {};
    this.c = new RopeConstraint(bodyA, toC(localA), bodyB, toC(localB), length, 2e4);
    Phys.addConstraint(this.c);
    this.segs = 14; this.rad = opts.radius || 0.012; this.radial = 6;
    const g = this.geo = new THREE.BufferGeometry();
    const n = (this.segs + 1) * this.radial;
    this.pos = new Float32Array(n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < this.segs; i++) for (let j = 0; j < this.radial; j++) {
      const a = i * this.radial + j, b = i * this.radial + (j + 1) % this.radial, c = a + this.radial, d = b + this.radial;
      idx.push(a, c, b, b, c, d);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: opts.color || 0xc9b27a, roughness: 0.9 }));
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    G.scene.add(this.mesh);
    G.ropes.push(this);
    this._a = new V3(); this._b = new V3();
  }
  sync() {
    const a = this.c.worldA(this._a), b = this.c.worldB(this._b);
    const d = a.distanceTo(b), L = this.c.length;
    const sag = d < L ? Math.sqrt(Math.max(0, L * L - d * d)) * 0.5 : 0;
    const dir = new V3().subVectors(b, a);
    const side = new V3(0, 1, 0).cross(dir); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize();
    const up = new V3().crossVectors(dir, side).normalize();
    let k = 0;
    const p = new V3(), t = new V3(), nn = new V3(), bb = new V3();
    for (let i = 0; i <= this.segs; i++) {
      const s = i / this.segs;
      p.lerpVectors(a, b, s); p.y -= sag * 4 * s * (1 - s);
      t.subVectors(b, a); t.y += sag * 4 * (2 * s - 1); t.normalize();
      nn.crossVectors(t, up); if (nn.lengthSq() < 1e-6) nn.set(1, 0, 0); nn.normalize();
      bb.crossVectors(t, nn).normalize();
      for (let j = 0; j < this.radial; j++) {
        const th = j / this.radial * Math.PI * 2;
        this.pos[k++] = p.x + (nn.x * Math.cos(th) + bb.x * Math.sin(th)) * this.rad;
        this.pos[k++] = p.y + (nn.y * Math.cos(th) + bb.y * Math.sin(th)) * this.rad;
        this.pos[k++] = p.z + (nn.z * Math.cos(th) + bb.z * Math.sin(th)) * this.rad;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  remove() {
    if (this.removed) return;
    this.removed = true;
    Phys.removeConstraint(this.c);
    G.scene.remove(this.mesh); this.geo.dispose();
    const i = G.ropes.indexOf(this); if (i >= 0) G.ropes.splice(i, 1);
  }
}
