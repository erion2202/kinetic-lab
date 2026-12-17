'use strict';
// ---------------------------------------------------------------------------
// Worlds: laboratory (environment.js), machine world, city and the giant
// staircase. A world is built the first time it is visited; its objects, solid
// bodies, machines and buttons are swapped in and out as one set.
// Every world has one hemisphere light and three point lights, so materials
// never need new shaders for a different number of lights.
// ---------------------------------------------------------------------------
const World = {
  cur: null, all: {},
  DEF: {
    lab: { name: 'Laboratory' },
    machines: { name: 'Machine World', build: () => buildFactory() },
    city: { name: 'City', build: () => buildCity() },
    stairs: { name: 'Giant Staircase', build: () => buildStairs() },
  },
  // everything fn adds to the scene and the physics becomes one set
  capture(id, fn) {
    const s = G.scene, w = Phys.world, A = new Set(s.children), B = new Set(w.bodies), C = new Set(w.constraints), T = new Set(G.tracked), m0 = G.machines, b0 = G.buttons; G.machines = []; G.buttons = []; const cfg = fn() || {}, sun = [G.sun, G.sun && G.sun.target];
    const W = this.all[id] = Object.assign({ id, machines: G.machines, buttons: G.buttons, objs: s.children.filter(o => !A.has(o) && !sun.includes(o)), bodies: w.bodies.filter(b => !B.has(b)), cons: w.constraints.filter(c => !C.has(c)), tracked: G.tracked.filter(b => !T.has(b)) }, cfg); void m0; void b0;
    this.cur = W; return W;
  },
  detach() {
    const W = this.cur; if (!W) return; this.cur = null; for (const m of W.machines) if (m.reset) m.reset(); Motor.hush(); for (const o of W.objs) G.scene.remove(o); for (const c of W.cons) Phys.world.removeConstraint(c); for (const b of W.bodies) Phys.world.removeBody(b); for (const b of W.tracked) { const i = G.tracked.indexOf(b); if (i >= 0) G.tracked.splice(i, 1); } G.machines = []; G.buttons = [];
  },
  attach(W) {
    this.cur = W; for (const o of W.objs) G.scene.add(o); for (const b of W.bodies) Phys.world.addBody(b); for (const c of W.cons) Phys.world.addConstraint(c); G.tracked.push(...W.tracked); G.machines = W.machines; G.buttons = W.buttons;
  },
  ready(id) { return !!this.all[id]; },
  use(id) {
    if (!this.DEF[id]) id = 'lab'; if (!this.cur || this.cur.id !== id) { this.detach(); if (this.all[id]) this.attach(this.all[id]); else this.capture(id, this.DEF[id].build); this.apply(); } return this.cur;
  },
  // sky, light and reflections of the current world
  apply() {
    const W = this.cur, s = G.scene, L = this.lab; s.environment = W.env || L.env; if (G.vmScene) G.vmScene.environment = s.environment; s.background = W.bg || L.bg; const sun = G.sun, u = W.sun || L.sun; sun.color.set(u.color); sun.intensity = u.k; G.sunOffset = u.off; G.sunR = u.r || 26; const c = sun.shadow.camera; c.left = c.bottom = -G.sunR; c.right = c.top = G.sunR; c.far = 150; c.updateProjectionMatrix(); sun.shadow.normalBias = 0.025 * G.sunR / 26; G.sunFollowY = !!W.sun; G.bounds = W.bounds || L.bounds; if (Game.pipe) Game.pipe.compMat.uniforms.uExposure.value = W.exposure || 1;
  },
  initLab() { this.lab = { env: G.scene.environment, bg: G.scene.background, sun: { color: 0xfff4e6, k: 2.2, off: G.sunOffset, r: 26 }, bounds: G.bounds }; },
};

function wFloor(surface) { const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, material: Phys.mats.static, collisionFilterGroup: GROUP.STATIC, collisionFilterMask: -1 }); b.addShape(new CANNON.Plane()); b.quaternion.setFromAxisAngle(new CV3(1, 0, 0), -Math.PI / 2); b.ud = { type: 'static', surface: surface || 'concrete' }; Phys.world.addBody(b); }
function wPlane(w, d, m, x, z, tile, y) { const g = new THREE.PlaneGeometry(w, d), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / tile + x / tile, u.getY(i) * d / tile - z / tile); const o = kMesh(g, m, x, y || 0, z, -Math.PI / 2); o.receiveShadow = true; G.scene.add(o); return o; }
function wLights(hemi, pts) { G.scene.add(new THREE.HemisphereLight(hemi[0], hemi[1], hemi[2])); for (let i = 0; i < 3; i++) { const p = pts[i] || [0, -50, 0, 0xffffff, 0, 1], l = new THREE.PointLight(p[3], p[4], p[5], 2); l.position.set(p[0], p[1], p[2]); G.scene.add(l); } }
// many copies of one baked model
function wCopies(key, build, list, cast) { const b = _kCache.get(key) || kBake(build()), ims = []; _kCache.set(key, b); b.geo.groups.forEach((g, i) => { const geo = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) geo.setAttribute(n, b.geo.attributes[n]); geo.setIndex(new THREE.BufferAttribute(b.geo.index.array.slice(g.start, g.start + g.count), 1)); const im = new THREE.InstancedMesh(geo, b.mats[i], list.length), M = new THREE.Matrix4(); list.forEach((p, k) => im.setMatrixAt(k, M.compose(new V3(p[0], p[1], p[2]), new Q4().setFromAxisAngle(new V3(0, 1, 0), p[3] || 0), new V3(p[4] || 1, p[4] || 1, p[4] || 1)))); im.castShadow = cast !== false && !b.mats[i].isMeshBasicMaterial; im.receiveShadow = true; im.frustumCulled = false; G.scene.add(im); ims.push(im); }); return { list, ims, M: ims[0].instanceMatrix.array.slice() }; }
// show only the copies within r metres of (x, z)
function wNear(c, x, z, r) { let n = 0; const A = c.ims[0].instanceMatrix.array; for (let i = 0; i < c.list.length; i++) { const p = c.list[i], dx = p[0] - x, dz = p[2] - z; if (dx * dx + dz * dz > r * r) continue; for (let k = 0; k < 16; k++) A[n * 16 + k] = c.M[i * 16 + k]; n++; } c.ims.forEach((im, j) => { im.visible = n > 0; im.count = n; if (j) im.instanceMatrix = c.ims[0].instanceMatrix; }); c.ims[0].instanceMatrix.needsUpdate = true; }

// ---------------------------------------------------------------- sky
function makeSky(o) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uTop: { value: new THREE.Color(...o.top) }, uHor: { value: new THREE.Color(...o.hor) }, uGnd: { value: new THREE.Color(...o.gnd) }, uSunC: { value: new THREE.Color(...o.sunC) }, uSun: { value: o.dir.clone().normalize() }, uCl: { value: o.clouds }, uHill: { value: o.hills || 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 uTop, uHor, uGnd, uSunC, uSun; uniform float uCl, uHill; varying vec3 vD;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
      void main(){ vec3 d = normalize(vD); float y = d.y, sd = max(0.0, dot(d, uSun)); vec3 c = mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.48));
        c += uSunC * (pow(sd, 6.0) * 0.1 + pow(sd, 48.0) * 0.28) ; c += uSunC * smoothstep(0.99955, 0.9998, sd) * 26.0;
        if (y > 0.015 && uCl > 0.0) { vec2 p = d.xz / (y + 0.16) * 1.25; float f = fb(p), g = fb(p + uSun.xz * 0.16), k = smoothstep(0.62 - uCl * 0.3, 0.9 - uCl * 0.2, f) * smoothstep(0.015, 0.16, y); float lit = clamp(0.62 + (f - g) * 2.6, 0.15, 1.2); c = mix(c, mix(uHor * 0.62 + uTop * 0.2, uSunC * 0.52 + uHor * 0.5, lit), k * 0.88); }
        if (uHill > 0.0) { float a = atan(d.x, d.z); for (int i = 0; i < 3; i++) { float q = float(i), hh = uHill * (0.5 - q * 0.13) * (0.35 + fb(vec2(a * (2.2 + q * 1.7) + 40.0 + q * 13.0, q * 5.0)) * 1.3); float e = smoothstep(0.004, 0.0, y - hh); c = mix(c, mix(uHor, uGnd * 0.55, 0.22 + q * 0.26), e); } }
        c = mix(c, uGnd, smoothstep(0.0, -0.03, y)); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}
// light and reflections from the sky: less blue than the sky itself, or every shadow turns blue
function skyEnv(sky, extra) { const s = new THREE.Scene(), k = new THREE.Mesh(sky.geometry, sky.material.clone()); k.frustumCulled = false; k.material.uniforms.uSunC.value.multiplyScalar(0.35); for (const n of ['uTop', 'uHor']) { const c = k.material.uniforms[n].value, l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1; c.lerp(new THREE.Color(l * 1.08, l * 1.06, l), 0.6); } s.add(k); if (extra) extra(s); const pm = new THREE.PMREMGenerator(Game.renderer), rt = pm.fromScene(s, 0, 0.1, 400); pm.dispose(); k.material.dispose(); return rt.texture; }

// ================================================================ machine world
function buildFactory() {
  const M = ENV.mats, W = 200, D = 120, H = 18, brick = KT.std('brick', { color: 0xffffff }), conc = KT.std('asphalt', { color: 0xffffff }), rust = KT.std('rust', { roughness: 0.8, metalness: 0.35 }), grey = KT.std('metal', { color: 0x59626b, roughness: 0.5, metalness: 0.6 }), green = KT.std('plaster', { color: 0x6f8a80, roughness: 0.75 }), slab = KT.std('plaster', { color: 0x85827c, roughness: 0.6 });
  void conc; wFloor(); wPlane(W, D, slab, 0, 0, 4);
  // floor markings: walkways and bays
  const mark = (x, z, w, d, m) => sBox(x, 0.004, z, w, 0.008, d, m || M.paint, { noPhys: true, cast: false });
  for (const z of [-6.2, 6.4]) mark(0, z, W - 8, 0.12); for (const x of [-16.6, -1.4, 13.6]) mark(x, -14, 0.12, 15.6); mark(-14.5, 15, 0.12, 17); mark(15, 15, 0.12, 17); for (const x of [-38, 38, -68, 68]) mark(x, 0, 0.12, D - 8); for (const z of [-30, 30]) mark(0, z, W - 8, 0.12); for (const [x, z, w, d] of [[-52, -16, 18, 8], [-52, 20, 8, 8], [54, -16, 28, 5]]) { mark(x, z - d / 2, w, 0.1, M.yellow); mark(x, z + d / 2, w, 0.1, M.yellow); mark(x - w / 2, z, 0.1, d, M.yellow); mark(x + w / 2, z, 0.1, d, M.yellow); } for (const [x, z] of [[-24, 13]]) void x, z;
  // shell: brick below, painted above, big windows
  for (const s of [-1, 1]) {
    sBox(0, H / 2, s * (D / 2 + 0.3), W + 1.2, H, 0.6, brick, { tile: 2 }); sBox(s * (W / 2 + 0.3), H / 2, 0, 0.6, H, D, brick, { tile: 2 });
    sBox(0, 1.1, s * (D / 2 - 0.02), W, 2.2, 0.08, green, { tile: 2, noPhys: true, cast: false }); sBox(s * (W / 2 - 0.02), 1.1, 0, 0.08, 2.2, D, green, { tile: 2, noPhys: true, cast: false });
    for (let x = -(W / 2 - 6.25); x <= W / 2 - 6.2; x += 8.5) { // steel windows with many panes
      sBox(x, 8.2, s * (D / 2 - 0.01), 6, 4.6, 0.04, M.window, { noPhys: true, cast: false }); for (let i = 0; i <= 6; i++) sBox(x - 3 + i, 8.2, s * (D / 2 - 0.06), 0.07, 4.6, 0.08, M.darkSteel, { noPhys: true, cast: false }); for (let j = 0; j <= 5; j++) sBox(x, 5.9 + j * 0.92, s * (D / 2 - 0.06), 6.05, 0.07, 0.08, M.darkSteel, { noPhys: true, cast: false });
    }
  }
  sBox(0, H + 0.2, 0, W + 2, 0.4, D + 2, KT.std('corrugated', { color: 0xb3b8bc, roughness: 0.65, metalness: 0.15, emissive: 0x1d1f21 }), { tile: 2, cast: false });
  // riveted steel columns and roof trusses
  const colm = () => { const g = new THREE.Group(); g.add(kBox(0.5, H - 1.2, 0.05, 0.01, grey, 0, (H - 1.2) / 2, 0.22), kBox(0.5, H - 1.2, 0.05, 0.01, grey, 0, (H - 1.2) / 2, -0.22), kBox(0.05, H - 1.2, 0.42, 0.01, grey, 0, (H - 1.2) / 2, 0), kBox(0.8, 0.08, 0.8, 0.01, grey, 0, 0.04, 0), kBox(0.54, 1.5, 0.54, 0.01, M.hazard, 0, 0.83, 0)); for (let y = 1.8; y < H - 1.4; y += 0.45) for (const s of [-1, 1]) for (const q of [-1, 1]) g.add(kMesh(new THREE.SphereGeometry(0.022, 8, 6), grey, s * 0.19, y, q * 0.246)); return g; }, cols = []; for (let x = -93.5; x <= 93.5; x += 17) for (const z of [-D / 2 + 2.4, D / 2 - 2.4]) { cols.push([x, 0, z]); sBox(x, 3, z, 0.54, 6, 0.54, null, { surface: 'metal' }); } wCopies('w:col', colm, cols);
  const truss = () => { const g = new THREE.Group(), L = D; g.add(kBox(0.16, 0.14, L, 0.01, grey, 0, 0, 0), kBox(0.16, 0.14, L, 0.01, grey, 0, 1.3, 0)); for (let i = 0; i < 40; i++) { const z = -L / 2 + (i + 0.5) * L / 40; g.add(kBox(0.07, 1.9, 0.07, 0.008, grey, 0, 0.65, z, (i % 2 ? 1 : -1) * 0.82)); } return g; }; { const tl = []; for (let x = -W / 2 + 2; x <= W / 2 - 2; x += 8.5) tl.push([x, H - 1.55, 0]); wCopies('w:truss3', truss, tl); }
  // hanging lamps
  const lamps = []; for (let x = -89.7; x <= 90; x += 17) for (let z = -42; z <= 42; z += 14) lamps.push([x, H - 6.4, z]); wCopies('w:lamp', () => kGroup(kLathe([[0.05, 0.42], [0.12, 0.4], [0.16, 0.3], [0.52, 0.02], [0.54, 0], [0.5, 0.0], [0.14, 0.27], [0, 0.28]], KT.std('metal', { color: 0x2d5f4f, roughness: 0.45, metalness: 0.3 }), 28), kMesh(new THREE.SphereGeometry(0.17, 18, 12), M.light, 0, 0.12, 0), kCyl(0.012, 0.012, 4.2, M.darkSteel, 0, 2.5, 0, 0, 0, 0, 6)), lamps);
  // pipes, ducts and cables along the walls
  for (const [y, r, m] of [[4.4, 0.16, rust], [4.85, 0.1, grey], [5.15, 0.07, M.yellow]]) { const c = kCyl(r, r, W - 1, m, 0, y, -D / 2 + 0.35, 0, 0, Math.PI / 2, 16); c.userData.static = true; c.receiveShadow = true; G.scene.add(c); } for (let x = -W / 2 + 2; x < W / 2 - 1; x += 4) sBox(x, 4.75, -D / 2 + 0.22, 0.08, 1.1, 0.4, M.darkSteel, { noPhys: true, cast: false });
  { const d = KT.std('metal', { color: 0xb9c1c7, roughness: 0.35, metalness: 0.8 }); for (const z of [9.5]) { const c = kCyl(0.55, 0.55, W - 2, d, 0, H - 4, z, 0, 0, Math.PI / 2, 28); c.receiveShadow = true; G.scene.add(c); const rg = []; for (let x = -W / 2 + 2; x < W / 2 - 1; x += 2) rg.push([x, H - 4, z]); wCopies('w:duct', () => kGroup(kTorus(0.56, 0.03, d, 0, 0, 0, 0, Math.PI / 2, 0, 8, 28)), rg); } }
  // machines along the back wall
  // every machine gets its control cabinet, beacon and cable cover (mcDress)
  const dress = (name, x, zz, fn) => { const n0 = G.buttons.length, m = fn(); mcDress(m, G.buttons.slice(n0), name, x, zz); return m; }, z = -14;
  dress('CRUSHER', -25, z, () => makeCrusher(-25, z)); dress('BLENDER', -9, z, () => makeBlender(-9, z)); dress('SHREDDER', 6, z, () => makeShredder(6, z)); dress('SAW LINE', 23, z, () => makeSawLine(15.2, 31, z));
  dress('CENTRIFUGE', -25, 14, () => makeCentrifuge(-25, 14)); dress('WIND FAN', 30, 4, () => makeFan(35.6, 4, 21)); dress('CANNON', -7, 19, () => makeCannon(-7, 19, 33));
  // the new wings: west and east
  dress('WRECKER', -52, -16, () => makeWrecker(-52, -16)); dress('DROP TOWER', -52, 20, () => makeDropTower(-52, 20)); dress('STEAMROLLER', 54, -16, () => makeRoller(42, 66, -16));
  // the outer ring: launcher, sweeper, piston wall, tumble drum, furnace belt, boulder ramp
  dress('LAUNCHER', -82, 30, () => makeLauncher(-82, 30)); dress('SWEEPER', -40, 41, () => makeSweeper(-40, 41)); dress('PISTONS', 12, 44, () => makePistons(-2, 26, 44)); dress('TUMBLER', 48, 40, () => makeTumbler(48, 40)); dress('FURNACE', -30, -43, () => makeFurnace(-44, -22, -43)); dress('BOULDERS', 85, -40, () => makeBoulderRamp(94, 76, -40));
  factoryExtras(W, D, H, grey, rust, M);
  // walkway behind the machines, level with the open tops
  { const y = 3.55, zz = -18.6, x0 = -14, x1 = 12.6, w = 1.9, mid = (x0 + x1) / 2; sBox(mid, y - 0.06, zz, x1 - x0, 0.12, w, M.plate, { tile: 1, surface: 'metal' }); for (let x = x0 + 0.1; x <= x1; x += 3.8) { sBox(x, y / 2 - 0.06, zz - w / 2 + 0.1, 0.12, y - 0.12, 0.12, grey, { surface: 'metal' }); } for (const x of [-14, -12.2, -5.8, 2.2, 9.8, 12.6]) sBox(x, y / 2 - 0.06, zz + w / 2 - 0.1, 0.12, y - 0.12, 0.12, grey, { surface: 'metal' });
    const rail = (a, b, zr) => { sBox((a + b) / 2, y + 1.05, zr, b - a, 0.05, 0.05, M.yellow, { noPhys: true }); sBox((a + b) / 2, y + 0.55, zr, b - a, 0.035, 0.035, M.yellow, { noPhys: true }); sBox((a + b) / 2, y + 0.55, zr, b - a, 1.1, 0.05, null, { surface: 'metal' }); for (let x = a; x <= b + 0.01; x += (b - a) / Math.max(1, Math.round((b - a) / 1.6))) sBox(x, y + 0.52, zr, 0.045, 1.05, 0.045, M.yellow, { noPhys: true }); }; rail(x0, x1, zz - w / 2); rail(x0, -10.9, zz + w / 2); rail(-7.1, 4, zz + w / 2); rail(8, x1, zz + w / 2); sBox(x0, y + 0.55, zz, 0.05, 1.1, w, null, { surface: 'metal' }); sBox(x0, y + 1.05, zz, 0.05, 0.05, w, M.yellow, { noPhys: true });
    // bridges out to the hopper and the jar
    sBox(-9, y - 0.06, -17.05, 3.4, 0.12, 1.3, M.hazard, { tile: 1, surface: 'metal' }); sBox(6, y - 0.06, -17.05, 3.4, 0.12, 1.3, M.hazard, { tile: 1, surface: 'metal' });
    for (let i = 0; i < 17; i++) { const yy = y - (i + 1) * y / 18, x = x1 + 0.15 + i * 0.3; sBox(x, yy - 0.03, zz, 0.32, 0.06, w - 0.2, M.plate, { tile: 1, surface: 'metal' }); } const a = Math.atan2(y, 5.4), q = new Q4().setFromAxisAngle(new V3(0, 0, 1), -a), L = Math.hypot(y, 5.4); for (const s of [-1, 1]) { sBox(x1 + 2.6, y / 2 - 0.12, zz + s * (w / 2 - 0.06), L, 0.22, 0.06, M.yellow, { quat: q, surface: 'metal' }); sBox(x1 + 2.6, y / 2 + 0.95, zz + s * (w / 2 - 0.06), L, 0.05, 0.05, M.yellow, { quat: q, noPhys: true }); } }
  // workshop clutter that never moves
  sBox(22, 0.5, D / 2 - 2.8, 8, 1, 1.2, KT.std('wood', { color: 0x9a7f63 }), { tile: 1, surface: 'wood' }); sBox(22, 2.3, D / 2 - 0.3, 8, 2.2, 0.06, KT.std('wood', { color: 0x7d6a55 }), { tile: 1, noPhys: true });
  { const g = new THREE.Group(); for (let i = 0; i < 15; i++) { const x = 18.6 + i * 0.5, l = 0.25 + hash2(i, 3, 5) * 0.4; g.add(kBox(0.045, l, 0.02, 0.005, M.steel, x, 2.9 - l / 2, D / 2 - 0.35), kBox(i % 3 ? 0.06 : 0.22, 0.09, 0.03, 0.008, i % 2 ? grey : rust, x, 2.9 - l, D / 2 - 0.36)); } MC.show(kModel('w:tools', () => g)); }
  signMesh(signTexture('M', 'MACHINE WORLD', 'Keep hands, feet and everything else away', '#ffb020'), 10, 2.5, 0, 9, D / 2 - 0.12, Math.PI);
  wLights([0xe8ebee, 0x8a7d70, 1.6], [[-60, 10, 0, 0xffd9a8, 380, 80], [0, 10.5, 0, 0xffe2bd, 300, 70], [60, 10, 0, 0xffd9a8, 380, 80]]); if (typeof Real !== 'undefined' && Real.wearScene) Real.wearScene(G.scene, [M.yellow, M.hazard, M.plate, M.steel, M.darkSteel]); mergeStaticMeshes(G.scene);
  return { bg: new THREE.Color(0x0e1013), sun: { color: 0xffe9cc, k: 1.9, off: new V3(-11, 34, 13), r: 30 }, bounds: { minX: -W / 2 + 2, maxX: W / 2 - 2, minZ: -D / 2 + 3, maxZ: D / 2 - 3 }, exposure: 1.08 };
}

// ================================================================ city
const CAR_PAINT = [0x9c1c22, 0x1d3d6e, 0xd9dcdf, 0x23262a, 0x7b858d, 0x2b5c46, 0xc97f1a];
// a four-door car, 4.4 m long, nose towards -Z, origin on the road under the middle
function carModel(color, taxi, noWheels) {
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, userData: { paint: true } }), glass = new THREE.MeshPhysicalMaterial({ color: 0x10161a, roughness: 0.05, clearcoat: 1 }), blk = OM.get('cw:b', () => new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 })), chrome = OM.get('cw:c', () => new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.14, metalness: 1 })), lampW = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xcfdcff, emissiveIntensity: 0.9, roughness: 0.1 }), lampR = new THREE.MeshStandardMaterial({ color: 0xa00d10, emissive: 0xd01010, emissiveIntensity: 0.6, roughness: 0.2 }), g = new THREE.Group(), add = (o, x, y, z, rx, ry, rz) => { if (x !== undefined) o.position.set(x, y, z); if (rx || ry || rz) o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
  const arch = (c, r) => { const p = []; for (let i = 0; i <= 10; i++) { const a = Math.PI - i / 10 * Math.PI; p.push([c - Math.cos(Math.PI - a) * -r * -1, 0.3 + Math.sin(a) * r]); } return p; }, A = (c, r) => { const p = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; p.push([c + Math.cos(a) * r, 0.28 + Math.sin(a) * r]); } return p; }; void arch;
  // body: front is +forward
  add(kProf([[2.08, 0.26], [2.2, 0.42, 2.19, 0.3], [2.17, 0.62, 2.22, 0.52], [1.98, 0.74, 2.12, 0.71], [0.98, 0.92, 1.5, 0.86], [-1.5, 0.96], [-2.1, 0.93, -1.95, 0.97], [-2.18, 0.7, -2.18, 0.9], [-2.16, 0.36], [-2.05, 0.26], ...A(-1.34, 0.37).reverse().map(p => p), [-0.9, 0.22], [0.9, 0.22], ...A(1.36, 0.37).reverse()], 1.74, paint, 0.07, [], 4));
  add(kBox(1.6, 0.3, 3.9, 0.03, blk, 0, 0.42, 0)); // dark inside of the arches and floor
  add(kProf([[1.0, 0.88], [0.22, 1.36, 0.62, 1.2], [-0.2, 1.41, 0.06, 1.41], [-0.95, 1.38, -0.6, 1.42], [-1.75, 0.92, -1.36, 1.2]], 1.44, glass, 0.05, [], 3));
  const pil = [[1.05, 0.88], [0.24, 1.4, 0.64, 1.23], [-0.2, 1.455, 0.08, 1.455], [-0.98, 1.42, -0.62, 1.46], [-1.82, 0.92, -1.4, 1.23]], h1 = [[0.82, 0.94], [0.2, 1.33, 0.5, 1.19], [-0.26, 1.37, 0.0, 1.37], [-0.26, 0.94]], h2 = [[-0.35, 0.94], [-0.35, 1.37], [-0.9, 1.34, -0.64, 1.37], [-1.38, 1.04, -1.16, 1.2], [-1.4, 0.94]];
  for (const s of [-1, 1]) { const p = kProf(pil, 0.035, paint, 0.008, [h1, h2]); p.position.x = s * 0.725; p.rotation.z = s * 0.06; g.add(p); } add(kProf([[0.26, 1.385], [-0.2, 1.435, 0.04, 1.435], [-0.98, 1.4, -0.6, 1.445], [-0.98, 1.37], [0.26, 1.35]], 1.44, paint, 0.02));
  for (const s of [-1, 1]) { const x = s * 0.872; for (const z of [0.98, -0.06, -1.06]) add(kBox(0.006, 0.6, 0.012, 0.002, blk, x, 0.6, -z * -1 * -1)); add(kBox(0.012, 0.05, 2.3, 0.004, blk, x, 0.42, 0.02)); for (const z of [0.2, 1.18]) add(kBox(0.03, 0.03, 0.17, 0.01, chrome, x + s * 0.008, 0.8, z)); add(kBox(0.2, 0.13, 0.1, 0.035, paint, s * 0.98, 0.98, -0.72)); add(kBox(0.16, 0.1, 0.008, 0.003, chrome, s * 0.98, 0.98, -0.667)); add(kBox(0.36, 0.13, 0.12, 0.04, lampW, s * 0.64, 0.64, -2.13, 0, -s * 0.22)); add(kBox(0.34, 0.14, 0.08, 0.03, lampR, s * 0.68, 0.78, 2.155)); add(kBox(0.2, 0.06, 0.03, 0.01, lampW, s * 0.68, 0.38, -2.19)); }
  add(kBox(0.72, 0.16, 0.05, 0.02, blk, 0, 0.58, -2.185)); for (let i = 0; i < 4; i++) add(kBox(0.7, 0.012, 0.02, 0.004, chrome, 0, 0.53 + i * 0.035, -2.212)); add(kBox(1.3, 0.1, 0.05, 0.02, blk, 0, 0.34, -2.175), undefined); add(kBox(1.3, 0.14, 0.05, 0.02, blk, 0, 0.36, 2.15)); add(kBox(0.52, 0.11, 0.012, 0.004, MAT.white, 0, 0.36, -2.21)); add(kBox(0.52, 0.11, 0.012, 0.004, MAT.white, 0, 0.6, 2.185)); for (const s of [-1, 1]) add(kCyl(0.03, 0.03, 0.12, chrome, s * 0.5, 0.25, 2.14, Math.PI / 2));
  if (!noWheels) for (const s of [-1, 1]) for (const z of [-1.36, 1.34]) { const w = carWheel(s); w.position.set(s * 0.77, 0.33, z); g.add(w); }
  if (taxi) { const tm = (() => { const { c, ctx } = makeCanvas(256, 64); ctx.fillStyle = '#ffe9a0'; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = '#111'; ctx.font = '700 52px Bahnschrift, Arial'; ctx.textAlign = 'center'; ctx.fillText('TAXI', 128, 50); return new THREE.MeshStandardMaterial({ map: texFrom(c, true), emissiveMap: texFrom(c, true), emissive: 0xffffff, emissiveIntensity: 0.6 }); })(); add(kMesh(new THREE.BoxGeometry(0.6, 0.15, 0.14), tm, 0, 1.53, 0.2)); for (const s of [-1, 1]) for (let i = 0; i < 18; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) add(kMesh(new THREE.BoxGeometry(0.004, 0.05, 0.1), blk, s * 0.878, 0.68 + j * 0.05, -0.95 + i * 0.1 + 0.05)); }
  return g;
}
// one wheel, hub in the middle; s: which side of the car it is on
function carWheel(s) {
  const blk = OM.get('cw:b', () => new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 })), chrome = OM.get('cw:c', () => new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.14, metalness: 1 })), tyre = KT.std('tread', { color: 0xb8b8b8, roughness: 0.92 }), w = new THREE.Group();
  w.add(kLathe([[0.2, -0.1], [0.29, -0.11], [0.325, -0.085], [0.33, 0], [0.325, 0.085], [0.29, 0.11], [0.2, 0.1]], tyre, 32), kCyl(0.205, 0.205, 0.16, blk, 0, 0, 0, 0, 0, 0, 28), kTorus(0.2, 0.014, chrome, 0, 0.098, 0, Math.PI / 2, 0, 0, 8, 32), kCyl(0.05, 0.055, 0.05, chrome, 0, 0.085, 0)); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; w.add(kBox(0.055, 0.025, 0.17, 0.008, chrome, Math.sin(a) * 0.115, 0.088, Math.cos(a) * 0.115, 0, a, 0)); } w.rotation.z = -s * Math.PI / 2;
  return kGroup(w);
}
// the same car from afar: shape, colour, windows, lamps and wheels, without the small parts
function carFar(paint, glass) {
  const blk = OM.get('cw:b', () => new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 })), lw = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xcfdcff, emissiveIntensity: 0.9 }), lr = new THREE.MeshStandardMaterial({ color: 0xa00d10, emissive: 0xd01010, emissiveIntensity: 0.6 }), g = new THREE.Group(), flat = (pts, w, m) => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); s.closePath(); const q = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); q.translate(0, 0, -w / 2); q.rotateY(Math.PI / 2); return new THREE.Mesh(q, m); };
  g.add(flat([[2.12, 0.28], [2.18, 0.6], [1.98, 0.74], [0.98, 0.91], [-1.5, 0.96], [-2.1, 0.93], [-2.18, 0.7], [-2.12, 0.28]], 1.72, paint), flat([[1.02, 0.9], [0.24, 1.36], [-0.2, 1.42], [-0.96, 1.39], [-1.78, 0.93]], 1.42, glass), flat([[0.28, 1.38], [-0.2, 1.44], [-0.98, 1.41], [-0.98, 1.36], [0.28, 1.34]], 1.45, paint));
  for (const s of [-1, 1]) { g.add(kMesh(new THREE.BoxGeometry(0.34, 0.12, 0.05), lw, s * 0.64, 0.64, -2.15), kMesh(new THREE.BoxGeometry(0.32, 0.13, 0.05), lr, s * 0.68, 0.78, 2.16)); for (const z of [-1.36, 1.34]) g.add(kMesh(new THREE.CylinderGeometry(0.33, 0.33, 0.21, 14), blk, s * 0.78, 0.33, z, 0, 0, Math.PI / 2)); } return g;
}
function carMesh(i) { const taxi = i === 'taxi'; return kModel('car' + i, () => carModel(taxi ? 0xf2b51a : CAR_PAINT[i], taxi)); }

function awningMat(col) { const k = 'awn' + col; if (KT._[k]) return KT._[k]; const { c, ctx } = makeCanvas(256, 32); for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? '#efe7d6' : '#' + new THREE.Color(col).getHexString(); ctx.fillRect(i * 16, 0, 16, 32); } return KT._[k] = new THREE.MeshStandardMaterial({ map: texFrom(c, true), roughness: 0.9, side: THREE.DoubleSide }); }

// ================================================================ giant staircase
const STAIR = { n: 220, rise: 0.2, run: 0.34, w: 10, x0: 6 }; STAIR.h = STAIR.n * STAIR.rise; STAIR.x1 = STAIR.x0 + STAIR.n * STAIR.run;
function buildStairs() {
  const M = ENV.mats, S = STAIR, st = KT.std('stone', { roughness: 0.85 }), dark = KT.std('stone', { color: 0xb9ab98, roughness: 0.9 }), grass = KT.std('grass', { roughness: 1 }), pave = KT.std('paving', { color: 0xf0e2cc, roughness: 0.9 }), gold = new THREE.MeshStandardMaterial({ color: 0xc99a45, roughness: 0.28, metalness: 1 }), a = Math.atan2(S.rise, S.run), L = Math.hypot(S.h, S.x1 - S.x0), mx = (S.x0 + S.x1) / 2, q = new Q4().setFromAxisAngle(new V3(0, 0, 1), a), SL = 7.4; // SL: centre line of the slide
  wFloor(); wPlane(520, 520, grass, 60, 0, 6); sBox(-9, 0.02, 0, 32, 0.04, 34, pave, { tile: 2, noPhys: true, cast: false });
  // steps: one solid each, drawn as one mesh with worn edges
  for (let i = 0; i < S.n; i++) { const y = (i + 1) * S.rise, x = S.x0 + (i + 0.5) * S.run; sBox(x, y - 0.4, 0, S.run, 0.8, S.w, null); sBox(x, y - S.rise / 2 - 0.02, 0, S.run, S.rise - 0.04, S.w, st, { tile: 2, noPhys: true }); sBox(x - 0.02, y - 0.02, 0, S.run + 0.04, 0.04, S.w, i % 10 === 9 ? dark : st, { tile: 2, noPhys: true }); }
  // solid body below, with tall arches
  { const nrm = new V3(-Math.sin(a), Math.cos(a), 0), c = new V3(mx, S.h / 2, 0).addScaledVector(nrm, -0.75); sBox(c.x, c.y, 0, L + 1, 1.1, S.w + 1.4, dark, { quat: q, tile: 2 }); }
  for (let x = S.x0 + 9; x < S.x1 + 12; x += 9) { const h = Math.min(S.h, (x - S.x0) / S.run * S.rise) - 1.1; for (const z of [-S.w / 2 + 0.4, S.w / 2 - 0.4]) { sBox(x, h / 2, z, 1.6, h, 1.5, dark, { tile: 2 }); sBox(x, 0.4, z, 2.1, 0.8, 2.0, st, { tile: 2 }); sBox(x, h - 0.4, z, 2.1, 0.5, 2.0, st, { tile: 2 }); } if (h > 7) sBox(x, h - 1.1, 0, 1.3, 0.8, S.w - 1, st, { tile: 2 }); }
  // balustrades
  for (const s of [-1, 1]) { const z = s * (S.w / 2 + 0.3); const k = new V3(-Math.sin(a), Math.cos(a), 0), p = new V3(mx, S.h / 2, z); const b = p.clone().addScaledVector(k, 0.42), t = p.clone().addScaledVector(k, 1.02); sBox(b.x, b.y, z, L, 1.0, 0.34, st, { quat: q, tile: 2 }); sBox(t.x, t.y, z, L + 0.3, 0.18, 0.56, dark, { quat: q, tile: 2 }); }
  const urn = [], PO = []; for (let i = 0; i <= S.n; i += 22) for (const s of [-1, 1]) { const x = S.x0 + i * S.run, y = i * S.rise, z = s * (S.w / 2 + 0.3); PO.push([x, y, z]); urn.push([x, y + 1.95, z]); sBox(x, y + 0.6, z, 0.85, 2.5, 0.85, null); } wCopies('w:post', () => kGroup(kMesh(boxGeoUV(0.8, 2.6, 0.8, 2), st, 0, 0.55, 0), kMesh(boxGeoUV(1.0, 0.16, 1.0, 2), dark, 0, 1.86, 0)), PO); wCopies('w:urn', () => kGroup(kLathe([[0, 0], [0.26, 0], [0.27, 0.06], [0.1, 0.14], [0.12, 0.26], [0.36, 0.5], [0.42, 0.72], [0.48, 0.78], [0.4, 0.78], [0.1, 0.6], [0, 0.6]], gold, 28), kMesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 3.4, 0.9) }), 0, 0.82, 0)), urn);
  const fire = { e: 0, update(dt) { fire.e += dt * 60; const cp = G.camera.position; while (fire.e > 1) { fire.e--; const u = pick(urn); if (Math.hypot(u[0] - cp.x, u[1] - cp.y) > 40) continue; const p = new V3(u[0] + rand(-0.16, 0.16), u[1] + 0.8, u[2] + rand(-0.16, 0.16)); FX.add.emit(p, new V3(rand(-0.15, 0.15), rand(0.9, 1.8), rand(-0.15, 0.15)), rand(0.35, 0.7), rand(0.22, 0.36), 0.05, [5, 2.1, 0.45], [1.6, 0.25, 0.03], 0.75, 0.6, -0.6, false); } } }; G.machines.push(fire);
  // polished slide beside the steps
  { const nrm = new V3(-Math.sin(a), Math.cos(a), 0), p = new V3(mx, S.h / 2, SL).addScaledVector(nrm, -0.15), steel = KT.std('metal', { color: 0xd8dde2, roughness: 0.16, metalness: 0.95 }); sBox(p.x, p.y, SL, L, 0.3, 2.8, steel, { quat: q, tile: 2, phys: 'slick', surface: 'metal' }); for (const s of [-1, 1]) { const b = new V3(mx, S.h / 2, SL + s * 1.5).addScaledVector(nrm, 0.3); if (s > 0) sBox(b.x, b.y, b.z, L, 1.1, 0.16, M.yellow, { quat: q, phys: 'slick', surface: 'metal' }); } for (let x = S.x0 + 9; x < S.x1; x += 9) { const h = (x - S.x0) / S.run * S.rise - 0.4; sBox(x, h / 2, SL + 0.4, 0.5, h, 0.5, dark, { tile: 2 }); }
    sBox(S.x0 - 6, 0.25, SL, 11, 0.5, 4.6, M.mat, { tile: 2, phys: 'mat', surface: 'mat' }); }
  // summit
  const tx = S.x1 + 7, ty = S.h; sBox(tx, ty - 0.5, 1, 14, 1, 18, st, { tile: 2 }); sBox(tx, ty - 1.4, 1, 13, 0.9, 17, dark, { tile: 2 }); for (const [x, z] of [[-5, -6.4], [-5, 8.6], [5, -6.4], [5, 8.6]]) { sBox(tx + x, (ty - 1.8) / 2, z, 2, ty - 1.8, 2, dark, { tile: 2 }); }
  for (const [x, z, w, d] of [[tx, -7.8, 14, 0.4], [tx, 9.8, 14, 0.4], [tx + 6.8, 1, 0.4, 18]]) { sBox(x, ty + 0.5, z, w, 1, d, st, { tile: 2 }); sBox(x, ty + 1.06, z, w + 0.15, 0.14, d + 0.2, dark, { tile: 2 }); }
  { const cs = []; for (const [x, z] of [[-3, -6], [4.6, -6], [4.6, 8], [-3, 8]]) { cs.push([tx + x, ty, z]); sBox(tx + x, ty + 3, z, 0.9, 6, 0.9, null); } wCopies('w:pillar', () => { const pts = [[0.62, 0], [0.62, 0.18], [0.5, 0.3], [0.44, 0.42], [0.42, 2.5], [0.37, 5.3], [0.36, 5.4], [0.5, 5.6], [0.55, 5.7]], c = kLathe(pts, st, 40), p = c.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i), z = p.getZ(i), g = y > 0.41 && y < 5.41 ? 1 - 0.07 * Math.abs(Math.sin(Math.atan2(z, x) * 10)) : 1; p.setX(i, x * g); p.setZ(i, z * g); } c.geometry.computeVertexNormals(); return kGroup(c, kMesh(boxGeoUV(1.2, 0.3, 1.2, 2), st, 0, 5.85, 0)); }, cs); sBox(tx + 0.8, ty + 6.4, 1, 10, 0.8, 16.4, st, { tile: 2 }); sBox(tx + 0.8, ty + 6.95, 1, 10.8, 0.3, 17.2, dark, { tile: 2 }); const dome = kMesh(new THREE.SphereGeometry(4.2, 48, 20, 0, 6.2832, 0, Math.PI / 2), gold, tx + 0.8, ty + 7.1, 1); dome.castShadow = dome.receiveShadow = true; G.scene.add(dome); G.scene.add(kMesh(new THREE.SphereGeometry(0.4, 20, 14), gold, tx + 0.8, ty + 11.5, 1)); }
  // the pusher: a bar that sweeps everyone over the edge
  { const b = MC.kin([new CANNON.Box(new CV3(0.2, 0.6, S.w / 2 - 0.3))], S.x1 + 3.2, ty + 0.75, 0), m = { t: -1 }, g = kGroup(kMesh(boxGeoUV(0.4, 1.2, S.w - 0.6, 1), M.hazard), kBox(0.5, 0.1, S.w - 0.5, 0.02, M.steel, 0, 0.62, 0)), r = MC.show(g), rod = [-3, 3].map(z => MC.show(kCyl(0.07, 0.07, 1, M.steel, 0, 0, z, 0, 0, Math.PI / 2))), hx = S.x1 + 3.2, snd = new Motor(new V3(hx, ty + 1, 0), { f: 60, lp: 500, gain: 0.35 });
    for (const z of [-3, 3]) sBox(hx + 1.1, ty + 0.5, z, 1.4, 1, 0.8, KT.std('metal', { color: 0x454c54, roughness: 0.45, metalness: 0.7 }), { surface: 'metal' });
    m.physicsStep = h => { let v = 0; if (m.t >= 0) { m.t += h; const x = hx - b.position.x; if (m.t < 5) v = x < 3.15 ? -(m.t < 0.4 ? m.t * 6 : 2.4) : 0; else { v = x > 0.02 ? 1.4 : 0; if (!v) { m.t = -1; b.position.x = hx; } } if (m.t > 1.2 && m.t < 5 && !v) m.t = 5; } b.velocity.set(v, 0, 0); }; m.update = () => { MC.mat(b, r); snd.set(Math.abs(b.velocity.x) > 0.1 ? 0.8 : 0, 0); rod.forEach((o, i) => { const a0 = b.position.x + 0.2, a1 = hx + 0.5; o.position.set((a0 + a1) / 2, ty + 0.6, i ? 3 : -3); o.scale.y = Math.max(0.05, a1 - a0); }); }; m.reset = () => { m.t = -1; b.position.x = hx; b.velocity.set(0, 0, 0); snd.stop(); }; G.machines.push(m);
    makeButton(S.x1 + 6, -4.6, -Math.PI / 2, 'PUSH', 'Everyone over the edge', () => { if (m.t < 0) { m.t = 0; SFX.machine(new V3(hx, ty + 1, 0)); } }, 0xff3b2f); makeButton(S.x1 + 6, -3.2, -Math.PI / 2, 'BOULDER', 'One tonne, straight down', () => { const p = spawnProp('boulder', new V3(S.x1 - 0.6, ty + 1.6, rand(-2.5, 2.5)), 0); p.body.velocity.set(-3.2, 0, rand(-0.4, 0.4)); p.body.angularVelocity.set(0, 0, 3); SFX.impact(new V3(S.x1, ty + 1, 0), 1, 'concrete'); }, 0x8a8a8a); makeButton(S.x1 + 6, -1.8, -Math.PI / 2, 'PEOPLE', 'Three at the edge', () => { for (let i = 0; i < 3; i++) { if (G.humans.length >= G.settings.maxHumans) { toast('Subject limit reached - change it in Settings', 'warn'); break; } const h = new Human({ variant: i % 2 ? 'female' : 'male', position: new V3(S.x1 + 1.0, ty + 0.02, -2.4 + i * 2.4), yaw: -Math.PI / 2, mode: 'stay' }); pushUndo(h.name, () => h.remove()); } }, 0x2d9cff); makeButton(S.x1 + 6, 5.4, -Math.PI / 2, 'GO DOWN', 'Back to the bottom', () => { G.player.spawnAt(new V3(-5, 0, 0), -Math.PI / 2); SFX.whoosh(null, 0.6, 0.5); }, 0x39c06a); for (const o of G.scene.children.slice()) void o; }
  makeButton(-1.5, -5.4, -Math.PI / 2 + Math.PI * 1.0 - 0.4 - Math.PI, 'GO UP', 'Take me to the top', () => { G.player.spawnAt(new V3(S.x1 + 4.6, ty, 3), Math.PI / 2); SFX.whoosh(null, 0.6, 0.5); }, 0x39c06a);
  for (const b of G.buttons) if (b.group.position.x > S.x1) { b.group.position.y = ty; } // raised to the summit, like their solid parts
  for (const b of ENV.statics.slice(-40)) if (Math.abs(b.position.x - (S.x1 + 6)) < 0.05 && Math.abs(b.position.y - 0.53) < 0.01) b.position.y += ty;
  { const lm = new THREE.MeshStandardMaterial({ map: KT.get('leaves').map, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.8, color: 0x9fb088 }), cyp = () => { const g = new THREE.Group(); g.add(kCyl(0.14, 0.2, 1.4, KT.std('bark'), 0, 0.7, 0, 0, 0, 0, 10)); { const core = kLathe([[0, 1.1], [0.4, 1.5], [0.62, 3], [0.58, 5], [0.34, 7], [0.02, 8.8]], new THREE.MeshStandardMaterial({ color: 0x1c2a14, roughness: 1 }), 14); g.add(core); } for (let i = 0; i < 110; i++) { const t = i / 110, r = 0.95 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)), 0.8), a1 = i * 2.4, s = 1.5 - t * 0.6, p = kMesh(new THREE.PlaneGeometry(s, s * 1.5), lm, Math.cos(a1) * r * 0.62, 1.4 + t * 7.2, Math.sin(a1) * r * 0.62, rand(-0.3, 0.3), Math.PI / 2 - a1 + rand(-0.7, 0.7), rand(-0.3, 0.3)); const n = p.geometry.attributes.normal; p.updateMatrix(); const o = new V3(Math.cos(a1), 0.35, Math.sin(a1)).normalize().transformDirection(new THREE.Matrix4().copy(p.matrix).invert()); for (let k = 0; k < n.count; k++) n.setXYZ(k, o.x, o.y, o.z); g.add(p); } return g; }, l = []; for (let i = 0; i < 7; i++) for (const s of [-1, 1]) l.push([-22 + i * 4.6, 0, s * 15, i * 1.7, 0.9 + hash2(i, s + 2, 3) * 0.25]); for (let i = 0; i < 26; i++) { const x = rand(8, 110), z = pick([-1, 1]) * rand(20, 70); l.push([x, 0, z, rand(0, 6), rand(0.8, 1.5)]); } wCopies('w:cyp', cyp, l); for (const p of l) sBox(p[0], 2, p[2], 0.8, 4, 0.8, null, { surface: 'wood' }); }
  mergeStaticMeshes(G.scene); const dir = new V3(-0.72, 0.36, 0.5), sky = makeSky({ top: [0.12, 0.2, 0.46], hor: [1.15, 0.66, 0.4], gnd: [0.24, 0.2, 0.14], sunC: [3.4, 1.9, 0.95], dir, clouds: 0.5, hills: 0.2 }); G.scene.add(sky);
  wLights([0xc9bfe0, 0x8a6c4a, 0.65], [[S.x0 + 2, 5, 0, 0xffa050, 60, 24], [tx, ty + 4.5, 1, 0xffb060, 70, 20], [mx, S.h / 2 + 5, 0, 0xffa050, 60, 24]]); return { bg: new THREE.Color(0xd89a70), env: skyEnv(sky), sun: { color: 0xffc48a, k: 3.4, off: dir.clone().normalize().multiplyScalar(60), r: 30 }, bounds: { minX: -20, maxX: 4, minZ: -12, maxZ: 12 }, exposure: 0.95 };
}

// ================================================================ scenarios in the new worlds
function worldScenarios() {
  const S = STAIR, top = S.h; Object.assign(SCENARIOS, {
    machines: { world: 'machines', name: 'Machine World', tag: 'New world', desc: 'A factory hall full of machines: crusher, blender, shredder, saw line, centrifuge, wind fan and a human cannon. LOAD puts a person in, the red button starts it.', player: [-3, 4, 0.1],
      setup() { human(-9, -5, 0, 'idle', 'male'); human(-22, -4, 0, 'idle', 'female'); human(4, -4, 0, 'wander', 'male'); human(-19, 12, -1.5, 'idle', 'dummy'); prop('car', -14, 0.57, 21, 0.4); prop('drum', 12, 0.44, -5); prop('drum', 12.7, 0.44, -4.4); prop('crate', -16.4, 0.4, -5); prop('crate', -16.3, 1.2, -5.1, 0.3); prop('melon', -2, 0.3, -4.8); prop('melon', -1.5, 0.3, -5.1); prop('fridge', 12.6, 0.9, 10, 2.4); prop('tv', 18, 1.4, 24.1, 3.1); prop('sofa', 4, 0.4, 12, 2.8); prop('anvil', 24, 1.2, 24.1); prop('pallet', -17, 0.08, 9); prop('propane', 20, 0.4, -5.5); prop('toilet', 8, 0.4, 11); } },
    crushcar: { world: 'machines', name: 'Crush Test', tag: 'Machine World', desc: 'A car, a fridge and a sofa waiting for the press, with a dummy in the way. Turn on AUTO and feed it.', player: [-21, -4.5, 0.6],
      setup() { prop('fridge', -25.5, 1.05, -14.2, 0.3); human(-24.3, -13.5, 0, 'stay', 'dummy', 0.16); prop('car', -20, 0.57, 2, 1.2); prop('sofa', -27, 0.4, -5.4); prop('drum', -21, 0.44, -8.4); prop('metalCrate', -29, 0.5, -7); prop('melon', -23.3, 0.35, -8.6); human(-18.5, -3, -1, 'idle', 'male'); } },
    city: { world: 'city', name: 'City', tag: 'New world', desc: 'Nine street crossings with traffic lights, shops you can walk into, a park, a car park with ramps and people going about their day. Press F at any car to drive it.', player: [-10, 7.4, -0.8],
      setup() { citySet(); }, after() { G.traffic.on = true; Crowd.fill(7); Crowd.start(); } },
    traffic: { world: 'city', name: 'Rush Hour', tag: 'City', desc: 'Cars come through at 45 km/h and nobody looked before crossing.', player: [-10.5, 8, -0.95],
      setup() { human(-3, 2.5, 0, 'stay', 'male'); human(-5, -2.4, 1, 'stay', 'female'); human(2, 2.4, 2, 'stay', 'dummy'); human(8, -2.5, 0, 'wander', 'male'); citySet(); }, after() { G.traffic.on = true; Crowd.fill(4); Crowd.start(); } },
    rooftop: { world: 'city', name: 'Rooftop', tag: 'City', desc: 'Three people on a roof 11 m above the street, with a plank out over the edge.', player: [-16.1, 18, 0], playerY: 10.85,
      setup() { human(-16.1, 9.6, Math.PI, 'stay', 'male', 12.02); human(-13, 13, 0, 'idle', 'female', 10.85); human(-19, 14, 0, 'idle', 'dummy', 10.85); prop('trash', -20, 11.3, 17); prop('chair', -12, 11.35, 17); citySet(); }, after() { G.traffic.on = true; Crowd.start(); } },
    stairway: { world: 'stairs', name: 'Giant Staircase', tag: 'New world', desc: `${S.n} steps, ${Math.round(S.h)} metres high, with a polished slide beside them. Push people over the edge, or roll a one-tonne boulder after them.`, player: [S.x1 + 4.4, 0.8, Math.PI / 2], playerY: top,
      setup() { for (let i = 0; i < 3; i++) human(S.x1 + 0.9, -2.6 + i * 2.2, -Math.PI / 2, 'stay', i % 2 ? 'female' : 'male', top); human(S.x1 + 1.4, 3.8, -Math.PI / 2, 'stay', 'dummy', top); prop('melon', S.x1 + 2.2, top + 0.3, 4.6); prop('cart', S.x1 + 4, top + 0.6, 6.6, 1.5); prop('barrelWood', S.x1 + 6, top + 0.6, 7.6); } },
    avalanche: { world: 'stairs', name: 'Avalanche', tag: 'Giant Staircase', desc: 'Six people are climbing when the boulders come. You are standing at the bottom.', player: [-7, 3, -Math.PI / 2 - 0.1],
      setup() { for (let i = 0; i < 6; i++) { const k = 6 + i * 4; human(S.x0 + (k + 0.5) * S.run, -3.4 + (i * 2.7) % 7, -Math.PI / 2, 'stay', i % 2 ? 'female' : 'male', (k + 1) * S.rise); } for (let i = 0; i < 4; i++) { const k = 70 + i * 22, p = prop('boulder', S.x0 + k * S.run, (k + 1) * S.rise + 1.2, -3 + i * 2); p.body.velocity.set(-4, 0, 0); } } },
  });
}
