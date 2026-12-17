'use strict';
// ---------------------------------------------------------------------------
// Boot, game loop, scenarios, settings
// ---------------------------------------------------------------------------
const DEFAULT_SETTINGS = { quality: 'low', gfxV: 2, fov: 80, showFps: true, shake: true, sens: 1, invertY: false, volume: 0.8, physicsRate: 120, maxHumans: 14, blood: true, goreLevel: 2, gore: true, talk: 'voice' };
const QUALITY = {
  low: { pr: 0.75, shadow: 1024, post: false, bloom: false, samples: 0, ao: false, grass: 0 },
  medium: { pr: 1, shadow: 2048, post: true, bloom: true, samples: 0, ao: false, grass: 0.45 },
  high: { pr: 1, shadow: 2048, post: true, bloom: true, samples: 4, ao: true, grass: 1 },
  ultra: { pr: 2, shadow: 4096, post: true, bloom: true, samples: 4, ao: true, grass: 1.6 },
};

function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('kineticlab.settings') || '{}') || {}; } catch (e) { s = {}; }
  // everyone starts on the lowest graphics (once, also those who played before); what they pick afterwards is kept
  if (s.gfxV !== 2) { s.quality = 'low'; s.gfxV = 2; }
  return Object.assign({}, DEFAULT_SETTINGS, s);
}
function saveSettings() { try { localStorage.setItem('kineticlab.settings', JSON.stringify(G.settings)); } catch (e) { /* storage unavailable */ } }

// ---------------------------------------------------------------- scenarios
function groundAt(x, z, fromY) {
  const h = Phys.raycast(new V3(x, fromY === undefined ? 12 : fromY, z), new V3(x, -2, z), GROUP.STATIC);
  return h ? h.point.y : 0;
}
function human(x, z, yaw, mode, variant, y) {
  const gy = y !== undefined ? y : groundAt(x, z);
  return new Human({ position: new V3(x, gy + 0.02, z), yaw: yaw || 0, mode: mode || 'idle', variant: variant || (Math.random() < 0.5 ? 'male' : 'female') });
}
function prop(key, x, y, z, yaw) { return spawnProp(key, new V3(x, y, z), yaw || 0, { noUndo: true }); }
function punchingBag() {
  const a = G.bagAnchor;
  const bag = prop('punchBag', a.x, a.y - 1.35 - 0.55, a.z);
  new Rope(Phys.anchor, toT(Phys.anchor.pointToLocalFrame(toC(a))), bag.body, new V3(0, 0.55, 0), 1.3, { color: 0x333333, radius: 0.015 });
}

const SCENARIOS = {
  sandbox: {
    name: 'Open Sandbox', tag: 'Free play', desc: 'The full laboratory with one test subject on the main floor. Every area, machine and tool is available.',
    player: [0, 12, 0],
    setup() {
      human(0, 3.5, 0, 'idle', 'male');
      prop('crate', 4, 0.4, 2); prop('crate', 4.1, 1.2, 2.1, 0.3); prop('smallCrate', 5, 0.25, 3);
      prop('ramp', -4, 0.3, 9, Math.PI / 2); prop('beachBall', 2, 0.4, 7); prop('drum', 6.5, 0.44, -1);
      prop('table', -3, 0.37, -3); prop('chair', -3, 0.45, -2, Math.PI); prop('cone', 1.5, 0.31, -4); prop('cone', 2.4, 0.31, -4.4);
      prop('mattress', 7.5, 0.09, 5);
    },
  },
  stairs: {
    name: 'Stair Tumble', tag: 'Fall tower B2', desc: 'Two subjects wait at the top of the 6 m fall tower. Push them down the stairs, off the diving board or onto the steel slide.',
    player: [4, -27.2, Math.PI], playerY: 6,
    setup() {
      human(4, -24.6, 0, 'stay', 'male', 6);
      human(-9, -23.2, 0, 'stay', 'female', 6.12);
      human(-20, -29.5, -Math.PI / 2, 'stay', 'dummy', groundAt(-20, -29.5, 9));
      prop('crate', 0, 6.4, -30); prop('smallCrate', -2, 6.25, -31); prop('drum', 2, 6.44, -32);
    },
  },
  blast: {
    name: 'Blast Chamber', tag: 'Explosives D4', desc: 'A reinforced chamber with explosive barrels, two crash dummies and a subject. Press DETONATE outside the door, or use your own charges.',
    player: [-16.5, 3, Math.PI / 2 + 0.25],
    setup() {
      human(-31, 0.5, -Math.PI / 2, 'stay', 'dummy'); human(-35, -3, Math.PI / 2, 'stay', 'dummy');
      human(-33, 4, Math.PI / 2, 'stay', 'male');
      prop('explosiveBarrel', -32, 0.44, -1.5); prop('explosiveBarrel', -36, 0.44, 2); prop('explosiveBarrel', -29, 0.44, 4);
      prop('crate', -38, 0.4, -5); prop('crate', -38, 1.2, -5); prop('cinder', -28, 0.1, -6); prop('cinder', -28.4, 0.1, -6.2);
      prop('mine', -26.5, 0.05, -1);
    },
  },
  range: {
    name: 'Ballistics Range', tag: 'Firearms C3', desc: 'A firing lane with paper targets, swinging steel plates and two subjects standing down-range. Starts with the assault rifle.',
    player: [15.4, 0, -Math.PI / 2], tool: 2,
    setup() {
      human(33, -2.2, -Math.PI / 2, 'stay', 'male'); human(33, 2.2, -Math.PI / 2, 'stay', 'dummy');
      prop('explosiveBarrel', 35, 0.44, -5.5); prop('metalCrate', 31, 0.5, 5.6); prop('cardboard', 25, 0.21, -2); prop('cardboard', 25, 0.63, -2);
    },
  },
  impact: {
    name: 'Impact Zone', tag: 'Machines E5', desc: 'Launch pad, trampoline, wrecking ball, conveyor belt and sweeper arm, each with a subject in place. Press the yellow pedestal buttons.',
    player: [-4, 12.5, Math.PI + 0.15],
    setup() {
      human(-10, 22, Math.PI, 'stay', 'male');
      human(8.6, 24, Math.PI / 2, 'stay', 'female');
      human(0, 17.2, 0, 'stay', 'dummy', 0.47);
      human(32, 21, 0, 'stay', 'male');
      human(-24, 23, 0, 'stay', 'dummy', 0.56);
    },
  },
  crowd: {
    name: 'Crowd', tag: 'Behaviour', desc: 'Six subjects wandering the main floor. Watch them react to pushes, collisions and each other.',
    player: [0, 13, 0],
    setup() {
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; human(Math.cos(a) * 4, Math.sin(a) * 4, rand(-3, 3), 'wander'); }
      prop('beachBall', 0, 0.4, 7); prop('basketball', 1, 0.2, 6);
    },
  },
  zerog: {
    name: 'Zero-G Lab', tag: 'Gravity off', desc: 'Gravity is disabled. Subjects and objects float freely. Your magnetic boots keep you on the floor; press G to bring gravity back.',
    player: [0, 12, 0],
    setup() {
      for (let i = 0; i < 3; i++) human(-3 + i * 3, 2, rand(-1, 1), 'idle');
      const keys = ['crate', 'smallCrate', 'beachBall', 'basketball', 'bowling', 'drum', 'tire', 'cardboard', 'cone', 'chair', 'plank'];
      for (let i = 0; i < 16; i++) { const p = prop(pick(keys), rand(-8, 8), rand(1, 5), rand(-6, 6), rand(0, 6)); p.body.angularVelocity.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); }
    },
    after() {
      Game.setGravity(false, true);
      for (const h of G.humans) for (const p of h.partList) { p.body.velocity.set(rand(-0.3, 0.3), rand(0.4, 1.2), rand(-0.3, 0.3)); }
    },
  },
};

worldScenarios();

// ---------------------------------------------------------------- game
const Game = {
  scenario: 'sandbox', acc: 0, last: 0,

  async init() {
    G.settings = loadSettings();
    G.input = { keys: {}, dx: 0, dy: 0, locked: false };
    const bar = $('loadbar'), txt = $('loadtext');
    const step = async (pct, msg) => { bar.style.width = pct + '%'; txt.textContent = msg; await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); };

    Avatar.preload();
    await step(4, 'Starting renderer');
    const canvas = $('gl');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.debug.checkShaderErrors = false; // asking for errors waits for each shader in turn
    G.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());

    await step(10, 'Generating textures');
    buildTextures();
    await step(38, 'Building materials');
    buildPropMaterials(); makePoses();
    await step(42, 'Preparing test subjects');
    await Avatar.load();

    await step(46, 'Starting physics');
    Phys.init(G.settings.physicsRate);
    const scene = G.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1216);
    FX.init(scene);
    Blood.init(scene);

    await step(52, 'Building laboratory');
    World.capture('lab', () => buildEnvironment(scene));
    await step(70, 'Lighting');
    scene.environment = buildEnvMap(r);
    World.initLab();

    G.camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.1, 260); // near 0.1 (was 0.05): twice the depth precision, so thin markings on floors stop flickering
    G.camera.rotation.order = 'YXZ';
    G.vmScene = new THREE.Scene();
    G.vmScene.environment = scene.environment;
    // everything held in the hands turns with the view, so metal reflects the part of the lab the player is facing
    G.vmRoot = new THREE.Group(); G.vmScene.add(G.vmRoot);
    G.vmScene.add(new THREE.HemisphereLight(0xe6eef5, 0x3a3530, 0.7));
    const vl = new THREE.DirectionalLight(0xfff2e0, 1.6); vl.position.set(0.4, 1, 0.6); G.vmRoot.add(vl);
    G.vmCamera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.01, 10);

    await step(78, 'Preparing tools');
    this.pipe = new Pipeline(r);
    new Player();
    UI.init(); Fire.init(); Anatomy.init(); Fight.init(); Net.init();

    await step(84, 'Compiling shaders');
    this.applySettings(true);
    window.addEventListener('resize', () => this.resize());
    this.loadScenario('crowd', true);
    G.player.spawnAt(new V3(40, 0, 30), 0);
    await this.warm((n, all) => { bar.style.width = 84 + 15 * n / all + '%'; }, true);
    // wounds, cut surfaces and weapons are not needed for the menu: their shaders are prepared behind it
    this.rest = (async () => { Gore.prewarm(r, scene, G.camera, true); await this.warm(); Gore.prewarm(r, scene, G.camera); this.ready = true; })().catch(e => { console.error(e); this.ready = true; });

    await step(100, 'Ready');
    UI.show('loading', false);
    G.state = 'menu';
    UI.show('mainMenu');
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  },

  // prepare the shaders of everything in the world and wait for them without blocking
  async warm(progress, worldOnly) {
    const r = this.renderer; r.setRenderTarget(this.pipe.enabled ? this.pipe.rt : null); r.compile(G.scene, G.camera); if (!worldOnly) r.compile(G.vmScene, G.vmCamera); r.setRenderTarget(null);
    const l = r.info.programs.slice(), t = performance.now(); for (;;) { const n = l.filter(p => p.isReady()).length; if (progress) progress(n, l.length); if (n === l.length || performance.now() - t > 120000) return; await new Promise(f => setTimeout(f, 15)); }
  },

  // ------------------------------------------------------------ settings
  applySettings(first) {
    const s = G.settings, q = QUALITY[s.quality] || QUALITY.high, r = this.renderer;
    const pr = Math.min(window.devicePixelRatio || 1, q.pr);
    r.setPixelRatio(q.pr <= 0.75 ? 0.75 * Math.min(1, window.devicePixelRatio || 1) : pr);
    if (first || this.pipe.enabled === q.post) this.pipe.enabled = q.post;
    else if (!this.switching) { // the other way of drawing has its own shaders: switch when they are ready
      this.switching = true; const old = this.pipe.enabled; this.pipe.enabled = q.post; const w = this.warm(); this.pipe.enabled = old;
      w.then(() => { this.switching = false; this.pipe.enabled = (QUALITY[G.settings.quality] || QUALITY.high).post; });
    }
    this.pipe.bloomOn = q.bloom; this.pipe.aoOn = !!q.ao; G.grassK = q.grass || 0;
    const sampChanged = this.pipe.samples !== q.samples; this.pipe.samples = q.samples;
    if (G.sun.shadow.mapSize.x !== q.shadow) {
      G.sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (G.sun.shadow.map) { G.sun.shadow.map.dispose(); G.sun.shadow.map = null; }
    }
    SFX.setVolume(s.volume);
    if (Blood.enabled !== (s.blood !== false)) Blood.setEnabled(s.blood !== false);
    Gore.setEnabled(s.gore !== false);
    Blood.amt = +s.goreLevel || 2;
    if (Math.abs(1 / Phys.h - s.physicsRate) > 0.5) Phys.setRate(s.physicsRate);
    $('fps').textContent = '';
    this.resize(first || sampChanged);
    if (!first) saveSettings();
  },
  resize() {
    const w = innerWidth, h = innerHeight, r = this.renderer;
    r.setSize(w, h, false);
    const pr = r.getPixelRatio();
    this.pipe.setSize(Math.floor(w * pr), Math.floor(h * pr));
    G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
    G.vmCamera.aspect = w / h; G.vmCamera.updateProjectionMatrix();
    FX.scaleUpdate(G.camera, h * pr);
  },

  // ------------------------------------------------------------ scenarios
  clearWorld() {
    if (Grabber.active) Grabber.release(false); Cars.clear(); Talk.clear();
    this.setTimeFrozen(false, true);
    this.setGravity(true, true);
    this.setSlowmo(false, true);
    Admin.clear();
    for (const h of G.humans.slice()) h.remove();
    for (const p of G.props.slice()) p.remove();
    for (const b of (G.balloons || []).slice()) b.remove();
    for (const r of G.ropes.slice()) r.remove();
    for (const s of G.stickers.slice()) s.remove();
    for (const p of G.projectiles.slice()) p.dispose();
    const tether = G.player.tools[8]; tether.first = null; tether.marker.visible = false; tether.ropes.length = 0;
    G.undo.length = 0;
    Human.count = 0;
    resetMachines(); Debris.clear();
    FX.clear();
    Blood.clear();
    this.acc = 0;
  },
  loadScenario(id, background) {
    const S = SCENARIOS[id] || SCENARIOS.sandbox;
    this.scenario = SCENARIOS[id] ? id : 'sandbox';
    this.clearWorld();
    World.use(S.world || 'lab');
    if (World.cur.id === 'lab') punchingBag();
    S.setup();
    if (S.after) S.after();
    const [px, pz, yaw] = S.player;
    const py = S.playerY !== undefined ? S.playerY : groundAt(px, pz);
    G.player.spawnAt(new V3(px, py, pz), yaw); G.player.home = new V3(px, py, pz);
    if (G.player.noclip) G.player.setNoclip(false);
    if (!background) G.player.selectTool(S.tool !== undefined ? S.tool : 0);
  },
  // a world that has not been built yet takes a few seconds: say so first
  start(id) {
    const w = (SCENARIOS[id] || SCENARIOS.sandbox).world || 'lab';
    if (World.ready(w) && this.ready) { this.begin(id); return; }
    UI.hideScreens(); UI.closeOverlay(true); G.state = 'loading'; $('hud').classList.remove('show'); $('loadbar').style.width = '55%'; $('loadtext').style.color = ''; $('loadtext').textContent = World.ready(w) ? 'Preparing (only the first time)' : 'Building ' + World.DEF[w].name + ' (only the first time)'; UI.show('loading'); UI.unlock();
    setTimeout(async () => { try { await this.rest; this.loadScenario(id); await this.warm((n, all) => { $('loadbar').style.width = 55 + 43 * n / all + '%'; }); this.begin(id, true); this.last = performance.now(); } catch (e) { console.error(e); $('loadtext').textContent = 'Could not build this world: ' + e.message; G.state = 'menu'; setTimeout(() => { UI.show('loading', false); this.toMenu(); }, 2500); } }, 60);
  },
  begin(id, loaded) {
    UI.hideScreens();
    UI.closeOverlay(true);
    if (!loaded) this.loadScenario(id);
    G.state = 'playing';
    $('hud').classList.add('show');
    UI.refreshToolbar();
    if (!this.helpShown) { this.helpShown = true; $('help').classList.remove('hidden'); setTimeout(() => $('help').classList.add('hidden'), 20000); }
    toast(SCENARIOS[this.scenario].name);
    SFX.init();
    UI.lock();
  },
  toMenu() {
    UI.hideScreens();
    UI.closeOverlay(true);
    $('hud').classList.remove('show');
    G.state = 'menu';
    this.loadScenario('crowd', true);
    G.player.spawnAt(new V3(40, 0, 30), 0);
    UI.show('mainMenu');
  },
  quit() {
    G.state = 'quit';
    UI.unlock();
    try { window.close(); } catch (e) { /* not allowed */ }
    setTimeout(() => { UI.hideScreens(); $('hud').classList.remove('show'); UI.show('quitScreen'); }, 150);
  },

  // ------------------------------------------------------------ global actions
  undo() {
    while (G.undo.length) {
      const u = G.undo.pop();
      try { u.fn(); toast('Undo: ' + u.label); return; } catch (e) { /* already gone */ }
    }
    toast('Nothing to undo');
  },
  reviveAll() {
    if (!G.humans.length) { toast('No subjects in the lab'); return; }
    for (const h of G.humans) {
      h.heal();
      if ((h.state === 'fallen' || h.state === 'crawl') && h.canStand() && G.gravityOn) h.setState('getup');
    }
    FX.flash = 0; toast('All subjects revived and healed');
  },
  spawnAhead(sel) {
    const P = G.player, o = P.eyePos();
    const d = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
    const dist = sel.kind === 'human' ? 2.6 : 2.2;
    const wall = Phys.raycast(o, o.clone().addScaledVector(d, dist + 0.6), GROUP.STATIC);
    const p = o.clone().addScaledVector(d, wall ? Math.max(0.6, wall.distance - 0.7) : dist);
    const floor = Phys.raycast(p, p.clone().add(new V3(0, -30, 0)), GROUP.STATIC | GROUP.PROP);
    if (floor) p.y = floor.point.y + 0.03;
    if (sel.kind === 'human') spawnSelected(p.clone().add(new V3(0, 0.3, 0)), null, sel);
    else spawnSelected(p, new V3(0, 1, 0), sel);
  },
  // [L]: a few people turn up in random free spots around the map (on the ground, not inside anything, not on roofs)
  spawnRandom(n) {
    if (Net.guest) { toast('Only the host can add people', 'warn'); return; }
    const B = G.bounds || { minX: -40, maxX: 40, minZ: -30, maxZ: 30 }, P = G.player.body.position; let made = 0;
    for (let t = 0; t < n * 16 && made < n; t++) {
      if (G.humans.length >= G.settings.maxHumans) { toast(`Subject limit reached (${G.settings.maxHumans}) - change it in Settings`); break; }
      const x = rand(B.minX + 2, B.maxX - 2), z = rand(B.minZ + 2, B.maxZ - 2); if (Math.hypot(x - P.x, z - P.z) < 3) continue;
      const indoor = World.cur && (World.cur.id === 'lab' || World.cur.id === 'machines'), top = Phys.raycast(new V3(x, indoor ? 2.6 : 60, z), new V3(x, -3, z), GROUP.STATIC | GROUP.PROP); // halls have a roof: look from below it if (!top || top.normal.y < 0.85 || top.point.y > 1.5 || (top.body.ud && top.body.ud.type === 'prop')) continue;
      const y = top.point.y; let free = true;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Phys.raycast(new V3(x, y + 1, z), new V3(x + dx * 0.45, y + 1, z + dz * 0.45), GROUP.STATIC | GROUP.PROP)) { free = false; break; }
      if (!free) continue;
      const h = new Human({ variant: Math.random() < 0.5 ? 'male' : 'female', position: new V3(x, y + 0.02, z), yaw: rand(0, 6.283), mode: 'wander' });
      pushUndo(h.name, () => h.remove()); made++;
    }
    if (made) { toast(made === 1 ? 'Someone turned up somewhere on the map' : `${made} people turned up around the map`); SFX.click(1100); } else if (G.humans.length < G.settings.maxHumans) toast('No free spot found - try again');
  },
  spawnHumanAhead() {
    this._nv = ((this._nv || 0) + 1) % 2;
    this.spawnAhead(SPAWN_ITEMS[this._nv]);
  },
  // everything that was added: people, things, ropes, blood. The building and its machines stay
  clearAll() {
    if (Grabber.active) Grabber.release(false); if (Cars.me) Cars.exit(); Cars.clear(); Talk.clear(); Admin.clear(); Crowd.stop(); Crowd.clear(); const n = G.humans.length, m = G.props.length;
    for (const h of G.humans.slice()) h.remove(); for (const p of G.props.slice()) p.remove(); for (const b of (G.balloons || []).slice()) b.remove(); for (const r of G.ropes.slice()) r.remove(); for (const s of G.stickers.slice()) s.remove(); for (const p of G.projectiles.slice()) p.dispose();
    const tether = G.player.tools[8]; tether.first = null; tether.marker.visible = false; tether.ropes.length = 0; G.undo.length = 0; Human.count = 0; Debris.clear(); FX.clear(); Blood.clear(); if (G.traffic && World.cur.id === 'city') { const on = G.traffic.on; G.traffic.place(); G.traffic.on = on; } if (World.cur.id === 'lab') punchingBag();
    toast(`Cleared everything: ${n} ${n === 1 ? 'person' : 'people'}, ${m} object${m === 1 ? '' : 's'}`); SFX.whoosh(null, 0.6, 0.5);
  },
  clearProps() {
    if (Grabber.active) Grabber.release(false);
    const n = G.props.length;
    for (const p of G.props.slice()) p.remove();
    for (const b of (G.balloons || []).slice()) b.remove();
    for (const r of G.ropes.slice()) r.remove();
    for (const s of G.stickers.slice()) s.remove();
    Blood.clear();
    if (World.cur.id === 'lab') punchingBag();
    toast(`Cleared ${n} object${n === 1 ? '' : 's'}, ropes, charges and blood`);
  },
  setSlowmo(on, silent) {
    G.timeScale = on ? 0.25 : 1;
    if (!silent) { toast(on ? 'Slow motion 25%  ·  [T] again: 10%' : 'Slow motion OFF'); SFX.whoosh(null, 0.4, 0.3); }
  },
  setGravity(on, silent) {
    G.gravityOn = on;
    Phys.world.gravity.set(0, on ? -9.81 : 0, 0);
    for (const b of Phys.world.bodies) if (b.type === CANNON.Body.DYNAMIC) b.wakeUp();
    if (!on) {
      for (const h of G.humans) h.fall();
      for (const b of G.tracked) if (b !== G.player.body && b.type === CANNON.Body.DYNAMIC && Math.abs(b.velocity.y) < 0.2) b.velocity.y += rand(0.2, 0.6);
    }
    if (!silent) toast(on ? 'Gravity restored' : 'Zero gravity - your magnetic boots keep you grounded');
  },
  setTimeFrozen(on, silent) {
    if (on === G.physicsFrozen) return;
    if (on && Grabber.active) Grabber.release(false);
    G.physicsFrozen = on;
    for (const b of Phys.world.bodies) {
      if (b === G.player.body || (b.ud && (b.ud.type === 'handle' || b.ud.type === 'anchor'))) continue;
      if (on) {
        if (b.type === CANNON.Body.DYNAMIC) { setFrozen(b, true); b._timeFrozen = true; }
        else if (b.type === CANNON.Body.KINEMATIC) { b._tv = [b.velocity.clone(), b.angularVelocity.clone()]; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); }
      } else {
        if (b._timeFrozen) { setFrozen(b, false); b._timeFrozen = false; }
        else if (b._tv) { b.velocity.copy(b._tv[0]); b.angularVelocity.copy(b._tv[1]); b._tv = null; }
      }
    }
    if (!silent) { toast(on ? 'Time frozen - you can still move' : 'Time resumed'); SFX.whoosh(null, 0.5, 0.35); }
  },

  // ------------------------------------------------------------ loop
  substep(h) {
    for (const b of G.tracked) { b.prevP.copy(b.position); b.prevQ.copy(b.quaternion); }
    if (!G.physicsFrozen) {
      if (!Net.guest) for (const hm of G.humans) hm.physicsStep(h);
      for (const bl of G.balloons || []) bl.physicsStep(h);
      for (const m of G.machines) if (m.physicsStep) m.physicsStep(h);
    }
    Grabber.physicsStep(h); Net.substep(h);
    if (!G.physicsFrozen) Cars.step(h);
    G.player.physicsStep(h);
    Phys.world.step(h);
    G.time += h;
  },

  frame(now) {
    if (!G.vr) requestAnimationFrame((t) => this.frame(t)); // in VR the headset asks for each frame (vr.js)
    let rdt = (now - this.last) / 1000; this.last = now;
    if (!(rdt > 0)) rdt = 0.016;
    rdt = Math.min(rdt, 0.1);
    G.realTime += rdt;
    if (G.state === 'quit' || G.state === 'loading') return;
    const running = G.state === 'playing' || G.state === 'menu' || (G.state === 'paused' && Net.role === 'host');
    const dt = running ? rdt * G.timeScale : 0;
    const simDt = G.physicsFrozen ? 0 : dt;

    if (G.state === 'playing') G.player.update(dt, rdt);
    else { G.input.dx = 0; G.input.dy = 0; }

    // fixed-step physics
    if (running) {
      const h = Phys.h;
      this.acc += dt;
      let n = 0;
      const maxSteps = Math.ceil(0.05 / h);
      while (this.acc >= h && n < maxSteps) { this.substep(h); this.acc -= h; n++; }
      if (n >= maxSteps) this.acc = Math.min(this.acc, h);
    }
    const alpha = G.alpha = clamp(this.acc / Phys.h, 0, 1);

    // simulation updates
    if (simDt > 0) {
      if (!Net.guest) { for (const hm of G.humans.slice()) hm.update(simDt); for (const p of G.props.slice()) p.update(simDt); }
      for (const s of G.stickers.slice()) s.update(simDt);
      for (const pr of G.projectiles.slice()) pr.update(simDt);
      for (const m of G.machines) if (m.update) m.update(simDt);
      Debris.update(simDt);
      if (!Net.guest) { Admin.update(simDt); Crowd.update(simDt); Talk.update(simDt); } Cars.update(simDt);
      Blood.update(simDt); Fire.update(simDt); Anatomy.update(simDt);
    }
    if (simDt <= 0) Motor.hush();
    Net.frame(dt, rdt); if (G.state === 'playing') Fight.frame(rdt);
    // visuals
    for (const hm of G.humans) { hm.syncVisual(alpha); hm.frameVisual(rdt); }
    for (const p of G.props) p.sync(alpha);
    for (const b of G.balloons || []) b.sync(alpha);
    for (const r of G.ropes) r.sync();
    for (const s of G.stickers.slice()) s.sync(alpha);
    if (World.cur && World.cur.id === 'lab') for (const p of G.rangePlates || []) { interpBody(p.body, alpha, p._p, p._q); p.mesh.position.copy(p._p); p.mesh.quaternion.copy(p._q); }
    for (const m of G.machines) if (m.sync) m.sync(alpha);
    for (const B of G.buttons) { if (B.press > 0) B.press = Math.max(0, B.press - rdt); B.mesh.position.y = 1.09 - (B.press > 0 ? 0.035 : 0); B.mat.emissiveIntensity = B.press > 0 ? 2.5 : 0.5 + 0.15 * Math.sin(G.realTime * 3); }
    if (G.beacon) G.beacon.material.color.setRGB(8 * (0.55 + 0.45 * Math.sin(G.realTime * 6)), 0.6, 0.3);

    // camera
    if (G.state === 'menu') this.menuCamera(rdt);
    else if (G.state !== 'quit') G.player.updateCamera(alpha, rdt);
    if (!G.settings.shake) FX.shake = 0;

    // sun follows the camera (snapped to the shadow texel grid)
    const cp = G.camera.position, sun = G.sun;
    // snapped in the light's own view (not world x/z), so shadow edges stay still while you walk instead of shimmering
    const texel = 2 * G.sunR / sun.shadow.mapSize.x, gy = G.sunFollowY ? Math.round(clamp(cp.y - 3, 0, 60)) : 0, sd = _sunD.copy(G.sunOffset).normalize(), sr = _sunR.set(0, 1, 0).cross(sd).normalize(), su = _sunU.copy(sd).cross(sr).normalize();
    const la = Math.round((cp.x * sr.x + cp.z * sr.z) / texel) * texel, lb = Math.round((cp.x * su.x + gy * su.y + cp.z * su.z) / texel) * texel, lc = cp.x * sd.x + gy * sd.y + cp.z * sd.z;
    sun.target.position.set(0, 0, 0).addScaledVector(sr, la).addScaledVector(su, lb).addScaledVector(sd, lc); sun.position.copy(sun.target.position).add(G.sunOffset);

    FX.update(dt); Talk.frame(); Voice.frame(); if (G.state !== 'playing' && this._talkS === 'playing') Talk.hush(); this._talkS = G.state;
    SFX.updateListener(G.camera);
    UI.frame(rdt);

    // post uniforms
    const P = this.pipe;
    P.flash.set(FX.flashColor.r, FX.flashColor.g, FX.flashColor.b, FX.flash);
    P.compMat.uniforms.uDesat.value = damp(P.compMat.uniforms.uDesat.value, G.physicsFrozen ? 0.6 : G.timeScale < 1 ? 0.3 : 0, 6, rdt);
    P.compMat.uniforms.uVignette.value = 0.35 + (G.timeScale < 1 ? 0.25 : 0);
    const showVm = (G.state === 'playing' || G.state === 'paused') && !Cars.me;
    G.vmRoot.quaternion.copy(G.camera.quaternion); G.vmCamera.quaternion.copy(G.camera.quaternion);
    P.render(G.scene, G.camera, showVm ? G.vmScene : null, G.vmCamera);
  },

  menuCamera(rdt) {
    this.orbit = (this.orbit || 0) + rdt * 0.06;
    const a = this.orbit, cam = G.camera;
    cam.position.set(Math.sin(a) * 11, 2.6 + Math.sin(a * 0.7) * 0.4, Math.cos(a) * 11);
    cam.lookAt(0, 1.1, 0);
    if (Math.abs(cam.fov - 55) > 0.01) { cam.fov = 55; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  },
};

window.addEventListener('error', (e) => {
  const t = $('loadtext');
  if (G.state === 'loading' && t) { t.textContent = 'Error: ' + (e.message || e); t.style.color = '#ff6a4d'; }
});
Game.init().catch((err) => {
  console.error(err);
  const t = $('loadtext'); if (t) { t.textContent = 'Failed to start: ' + err.message; t.style.color = '#ff6a4d'; }
});
const _sunD = new V3(), _sunR = new V3(), _sunU = new V3();
