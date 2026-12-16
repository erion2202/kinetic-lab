'use strict';
// ---------------------------------------------------------------------------
// VR (WebXR): play with a headset. Your controllers are the character's hands:
// the same hands and sleeves you see on screen, holding the gun or tool in your
// right hand. Aiming, shooting and grabbing come from the hand, not the head.
//   left stick: walk          right stick left/right: turn 30 degrees
//   right trigger: use tool   right grip: grab / let go (throw by swinging)
//   A: jump                   B: next weapon
//   X: tool menu on your left arm (spawn, slow motion, freeze time...)   menu button or Y: game menu
//   in a menu: point with the right hand (a laser shows) and pull the trigger
// Needs https (the online version) and a browser with WebXR (Quest browser, Chrome/Edge + SteamVR).
// ---------------------------------------------------------------------------
const VR = {
  on: false, ok: false, yaw: 0, base: null, lastW: null, ctl: [], src: [], hands: {}, ptr: null, cur: null, btn: {}, turnHeld: false,
  async check() {
    try { this.ok = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (e) { this.ok = false; }
    for (const sel of ['#mainMenu .menu-nav', '#pauseMenu .menu-nav']) {
      const nav = document.querySelector(sel); if (!nav) continue; const b = document.createElement('button');
      b.innerHTML = this.ok ? '<span>Play in VR</span><small>Put on your headset: your controllers become your hands</small>' : '<span>Play in VR</span><small>No VR headset found (needs the online version and a VR browser)</small>';
      b.disabled = !this.ok; b.style.opacity = this.ok ? '' : '0.45';
      b.addEventListener('click', () => { SFX.init(); this.enter(); }); const at = nav.querySelector('[data-act="play"], [data-act="resume"]'); nav.insertBefore(b, at ? at.nextSibling : null);
    }
  },

  // ------------------------------------------------------------ in and out
  async enter() {
    if (this.on || !this.ok) return; let s;
    try { s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] }); } catch (e) { toast('Could not start VR: ' + e.message, 'warn'); return; }
    // frames reach the headset first; everything else comes after, so nothing can leave the headset black
    const r = Game.renderer; r.xr.enabled = true; r.xr.setReferenceSpaceType('local-floor');
    try { await r.xr.setSession(s); } catch (e) { r.xr.enabled = false; try { s.end(); } catch (e2) { /* already over */ } toast('Could not start VR: ' + e.message, 'warn'); return; }
    try { r.xr.setFoveation(1); } catch (e) { /* not on every headset */ }
    this.lite(true); this.screenNote(true);
    this.session = s; this.base = r.xr.getReferenceSpace(); this.on = G.vr = true; this.yaw = G.player ? G.player.yaw : 0; this.lastW = null; this.frames = 0; this.err = ''; this.t0 = performance.now();
    s.addEventListener('end', () => this.exit());
    // anything that 'goes back to the screen' (setRenderTarget(null)) must go back to the headset instead, or the picture lands on the hidden page
    if (!r._klSRT) { const srt = r.setRenderTarget.bind(r); r._klSRT = srt; r.setRenderTarget = function (target, a, b) { return srt(target === null && G.vr && VR.on && VR.rt ? VR.rt : target, a, b); }; }
    r.setAnimationLoop((t, f) => this.loop(t, f));
    try {
      if (G.state === 'menu') Game.start('sandbox'); else if (G.state === 'paused') { G.state = 'playing'; UI.show('pauseMenu', false); UI.show('panel', false); }
      this.build();
    } catch (e) { this.fail(e); }
  },
  // a headset draws everything twice, at high frame rates: no 3D grass, smaller sun shadows while in VR
  lite(on) {
    if (on) { this.keep = { grass: G.grassK, sh: G.sun.shadow.mapSize.x }; G.grassK = 0; if (G.sun.shadow.mapSize.x > 1024) { G.sun.shadow.mapSize.set(1024, 1024); if (G.sun.shadow.map) { G.sun.shadow.map.dispose(); G.sun.shadow.map = null; } } }
    else if (this.keep) { G.grassK = this.keep.grass; if (G.sun.shadow.mapSize.x !== this.keep.sh) { G.sun.shadow.mapSize.set(this.keep.sh, this.keep.sh); if (G.sun.shadow.map) { G.sun.shadow.map.dispose(); G.sun.shadow.map = null; } } this.keep = null; }
  },
  // the monitor shows nothing while the headset is on (that is how browser VR works): say so instead of a black page
  screenNote(on) {
    let d = document.getElementById('vrNote');
    if (!d) { d = document.createElement('div'); d.id = 'vrNote'; d.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:10px;background:#0b0f12;color:#e8eef2;font:600 26px Segoe UI,Arial;z-index:99999;text-align:center'; d.innerHTML = 'VR is running<br><span style="font:400 17px Segoe UI,Arial;opacity:.75">Look in your headset. Take it off or press the headset menu button to leave VR.</span>'; document.body.appendChild(d); }
    d.style.display = on ? 'flex' : 'none';
  },
  // the shaders the headset needs (the picture goes straight to it, without the flat-screen effects) are prepared in the background beforehand,
  // so entering VR does not stall on a black screen while hundreds of them are built
  prewarm() {
    if (!this.ok || this.on || !World.cur || this.warmed === World.cur.id || G.state !== 'playing') return; this.warmed = World.cur.id;
    const r = Game.renderer; try { r.setRenderTarget(null); if (r.compileAsync) r.compileAsync(G.scene, G.camera).catch(() => {}); else r.compile(G.scene, G.camera); } catch (e) { /* only a head start */ }
  },
  // one frame in the headset: an error is shown on the panel, and the world is still drawn
  loop(t) {
    this.frames++; this.rt = Game.renderer.getRenderTarget(); // the headset's own target for this frame (three.js sets it before calling us)
    try { Game.frame(t); } catch (e) { this.fail(e); try { const r = Game.renderer; r.setRenderTarget(null); r.render(G.scene, G.camera); } catch (e2) { /* nothing more to do */ } }
    try { this.panel(); } catch (e) { /* the panel is only a helper */ }
  },
  fail(e) { const m = (e && (e.message || String(e))) || 'error'; if (m !== this.err) { this.err = m; console.error('VR', e); this.dirty = true; } },
  // a small sign in front of your eyes: that VR runs (first seconds) and any error, so it can be reported
  panel() {
    const show = !!this.err || performance.now() - this.t0 < 6000; if (!this.sign) { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; this.sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthTest: false, fog: false })); this.sign.renderOrder = 999; this.sign.position.set(0, -0.12, -1.2); this.signC = c; this.dirty = true; }
    if (show && this.sign.parent !== G.camera) G.camera.add(this.sign); if (!show && this.sign.parent) { this.sign.parent.remove(this.sign); return; } if (!G.camera.parent) G.scene.add(G.camera);
    const sec = Math.floor((performance.now() - this.t0) / 1000); if (!this.dirty && sec === this.lastSec) return; this.dirty = false; this.lastSec = sec;
    const x = this.signC.getContext('2d'); x.clearRect(0, 0, 1024, 256); x.fillStyle = this.err ? 'rgba(90,10,10,0.85)' : 'rgba(10,20,26,0.75)'; x.fillRect(0, 0, 1024, 256); x.fillStyle = '#fff'; x.font = 'bold 44px Segoe UI, Arial'; x.fillText(this.err ? 'VR error (please report this):' : 'KINETIC LAB VR running', 28, 70);
    x.font = '34px Segoe UI, Arial'; const msg = this.err || ('frames: ' + this.frames + '   state: ' + G.state + '   hands: ' + (this.hands.R ? 'ok' : 'missing')); for (let i = 0, line = 0; i < msg.length && line < 4; i += 52, line++) x.fillText(msg.slice(i, i + 52), 28, 130 + line * 40);
    this.sign.material.map.needsUpdate = true;
  },
  exit() {
    if (!this.on) return; this.on = G.vr = false; const r = Game.renderer;
    r.setAnimationLoop(null); r.xr.setReferenceSpace(null); r.xr.enabled = false; try { this.release(); } catch (e) { /* tool back to the screen */ } if (this.sign && this.sign.parent) this.sign.parent.remove(this.sign); if (G.camera.parent) G.camera.parent.remove(G.camera);
    if (this.err) setTimeout(() => toast('VR error: ' + this.err, 'warn'), 300); this.lite(false); this.screenNote(false);
    for (const c of this.ctl) { if (c.ray.parent) c.ray.parent.remove(c.ray); if (c.grip.parent) c.grip.parent.remove(c.grip); }
    if (this.wrist) { this.wrist.open = false; this.wrist.mesh.visible = false; } if (this.game && this.game.open) this.toggleGame(false); if (this.laser) this.laser.visible = false;
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) G.input.keys[k] = false;
    Game.last = performance.now(); requestAnimationFrame(t => Game.frame(t));
    if (G.state === 'playing') UI.pause();
  },

  // ------------------------------------------------------------ the controllers and your hands. The VR room is not a group in the scene:
  // its origin is moved to where your character stands (place), so the headset and controllers report world positions like the normal camera
  build() {
    const r = Game.renderer;
    if (!this.ctl.length) {
      for (let i = 0; i < 2; i++) {
        const ray = r.xr.getController(i), grip = r.xr.getControllerGrip(i); this.ctl[i] = { ray, grip };
        ray.addEventListener('connected', e => { this.src[i] = e.data; }); ray.addEventListener('disconnected', () => { this.src[i] = null; });
      }
      // where the hand points: shots, the grabber and the spawn gun all start here
      this.ptr = new THREE.PerspectiveCamera(60, 1, 0.01, 100);
      // your hands: the character's own hands and sleeves, closed round the controller's handle
      const hold = { z: 0.0, a: 0.021, b: 0.026, turn: 0.15, slant: 0.2, back: 0.004, palm: 0.0125, thumbY: 0.15, thumbZ: 0.04 };
      for (const side of ['L', 'R']) { const g = new THREE.Group(); const H = addGripHands(g, { [side]: hold }); g.userData.H = H; g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); this.hands[side] = g; }
    }
    for (const c of this.ctl) G.scene.add(c.ray, c.grip);
  },
  side(s) { for (let i = 0; i < 2; i++) if (this.src[i] && this.src[i].handedness === (s === 'L' ? 'left' : 'right')) return i; return s === 'L' ? 0 : 1; },

  // ------------------------------------------------------------ every frame (instead of placing the flat-screen camera)
  place(P, rdt) {
    const b = P.body.position, fx = b.x, fy = b.y - STAND_H, fz = b.z, L0 = this.lastW;
    if (this.base && (!L0 || Math.abs(L0[0] - fx) + Math.abs(L0[1] - fy) + Math.abs(L0[2] - fz) > 0.002 || L0[3] !== this.yaw)) {
      const T = new XRRigidTransform({ x: fx, y: fy, z: fz }, { x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) });
      Game.renderer.xr.setReferenceSpace(this.base.getOffsetReferenceSpace(T.inverse)); this.lastW = [fx, fy, fz, this.yaw];
    }
    // the head decides where "forward" is for walking; your look direction is shared with other players as usual
    const d = G.camera.getWorldDirection(new V3()); P.yaw = Math.atan2(-d.x, -d.z); P.pitch = Math.asin(clamp(d.y, -1, 1)); P.eye.copy(G.camera.getWorldPosition(new V3()));
    const R = this.ctl[this.side('R')], L = this.ctl[this.side('L')];
    R.ray.updateMatrixWorld(true); R.grip.updateMatrixWorld(true); L.grip.updateMatrixWorld(true);
    this.hold(P.tool, R, L);
    // the pointer: out of the muzzle along the barrel for guns (bullets go where the gun points), otherwise along the hand's aiming ray
    const t = P.tool; if (t.muz && t.mw) { this.ptr.position.copy(t.mw()); this.ptr.quaternion.copy(this.aimQ); } else R.ray.matrixWorld.decompose(this.ptr.position, this.ptr.quaternion, _vrS);
    this.ptr.scale.set(1, 1, 1); this.ptr.updateMatrixWorld(true);
    this.arms(P);
    this.menus(R, L);
    this.input(P, rdt);
  },
  // the tool in your right hand: its grip in your hand, its barrel along the controller's aiming ray (point the controller like a gun)
  hold(t, R, L) {
    if (this.cur !== t) { this.release(); this.cur = t; }
    const vm = t.vm, hasR = !!(t.hands && t.hands.get && t.hands.get('R')), hasL = !!(t.hands && t.hands.get && t.hands.get('L'));
    if (vm.parent !== G.scene) { G.scene.add(vm); vm.scale.setScalar(1); if (hasL) t.hands.get('L').s.visible = false; vm.userData.at = this.gripPoint(t); }
    this.aimQ = this.aimQ || new Q4(); R.ray.matrixWorld.decompose(_vrP, this.aimQ, _vrS); R.grip.matrixWorld.decompose(_vrP, _vrQ, _vrS);
    vm.quaternion.copy(this.aimQ); vm.position.copy(_vrP).sub(_vrV.copy(vm.userData.at).applyQuaternion(this.aimQ)); vm.visible = true; vm.updateMatrixWorld(true);
    const hr = this.hands.R, hl = this.hands.L; if (hr.parent !== R.grip) R.grip.add(hr); if (hl.parent !== L.grip) L.grip.add(hl);
    hr.visible = !hasR; hl.visible = true;
  },
  // the tool goes back to the flat-screen view (weapon switched, or VR left)
  release() { const t = this.cur; if (!t) return; G.vmRoot.add(t.vm); t.vm.position.set(0, 0, 0); t.vm.quaternion.identity(); t.vm.scale.setScalar(0.78); t.vm.visible = G.player && G.player.tool === t; if (t.hands && t.hands.get && t.hands.get('L')) t.hands.get('L').s.visible = true; this.cur = null; },
  gripPoint(t) { const h = t.hold && t.hold.R; return h && h.at ? new V3(h.at[0], h.at[1], h.at[2]) : new V3(0, 0.01, 0.07); },
  // floating arms: each forearm points at an elbow worked out from the head (shoulders below it) and the hand, like a real arm bends
  elbow(side, hand, out) {
    const head = G.camera.getWorldPosition(_vrA), rt = _vrB.set(1, 0, 0).applyQuaternion(G.camera.quaternion); rt.y = 0; if (rt.lengthSq() < 1e-6) rt.set(1, 0, 0); rt.normalize();
    const S = _vrC.copy(head).add(_vrD.set(0, -0.24, 0)).addScaledVector(rt, side === 'R' ? 0.19 : -0.19), d = Math.max(0.05, S.distanceTo(hand)), mid = out.copy(S).add(hand).multiplyScalar(0.5);
    const h = Math.sqrt(Math.max(0, 0.29 * 0.29 - d * d / 4)), ax = _vrD.copy(hand).sub(S).divideScalar(d), dn = _vrE.set(0, -1, 0).addScaledVector(rt, side === 'R' ? 0.45 : -0.45); dn.addScaledVector(ax, -dn.dot(ax)).normalize();
    return out.addScaledVector(dn, h);
  },
  arms(P) {
    const el = { L: new V3(), R: new V3() }, wq = new Q4(), wp = new V3();
    for (const s of ['L', 'R']) { const g = this.hands[s]; g.getWorldPosition(wp); this.elbow(s, wp, el[s]); }
    for (const s of ['L', 'R']) { const g = this.hands[s]; if (!g.visible || !g.userData.H) continue; g.getWorldQuaternion(wq); g.getWorldPosition(wp); g.userData.H.aim(wq, wp, 1, el); }
    const t = P.tool; if (t.hands && t.hands.aim && t.vm.parent === G.scene) t.hands.aim(t.vm.quaternion, t.vm.position, 1, el);
  },

  // ------------------------------------------------------------ the two menus: on your left arm (X) and in front of you (menu button / Y)
  panel(title, w, h, rows) {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthTest: false, fog: false, toneMapped: false })); m.renderOrder = 998; m.visible = false; G.scene.add(m);
    return { title, mesh: m, c, tx, rows, hover: -1, open: false, drawT: 0 };
  },
  draw(p) {
    const x = p.c.getContext('2d'), W = p.c.width, H = p.c.height, rows = p.rows(), top = 64, rh = (H - top - 10) / rows.length; p.top = top; p.rh = rh; p.n = rows.length;
    x.clearRect(0, 0, W, H); x.fillStyle = 'rgba(10,16,22,0.9)'; x.fillRect(0, 0, W, H); x.fillStyle = '#39e0c4'; x.fillRect(0, 0, W, 4);
    x.fillStyle = '#fff'; x.font = 'bold 30px Segoe UI, Arial'; x.fillText(p.title, 18, 44);
    rows.forEach((r, i) => { const y = top + i * rh; if (i === p.hover) { x.fillStyle = 'rgba(57,224,196,0.28)'; x.fillRect(8, y + 2, W - 16, rh - 4); } x.fillStyle = i === p.hover ? '#fff' : '#d7e2e8'; x.font = '24px Segoe UI, Arial'; x.fillText(r.t(), 22, y + rh * 0.64); });
    p.tx.needsUpdate = true;
  },
  menusInit() {
    if (this.wrist) return; const P = () => G.player, props = () => SPAWN_ITEMS.filter(i => i.kind === 'prop');
    const slow = () => G.timeScale >= 1 ? 'off' : G.timeScale > 0.15 ? '25%' : '10%';
    this.item = this.item || 0;
    const freezeAll = (on) => { if (G.physicsFrozen) { toast('Time is frozen - turn freeze time off first'); return; } let n = 0; for (const h of G.humans) if (!h.removed) { for (const t of h.partList) setFrozen(t.body, on); n++; } if (on && Grabber.active && Grabber.active.human) Grabber.release(false); toast(n + (n === 1 ? ' person ' : ' people ') + (on ? 'frozen' : 'unfrozen')); };
    this.wrist = this.panel('Tools', 0.24, 0.42, () => [
      { t: () => 'Freeze everyone', f: () => freezeAll(true) },
      { t: () => 'Unfreeze everyone', f: () => freezeAll(false) },
      { t: () => 'Spawn a person', f: () => Game.spawnHumanAhead() },
      { t: () => 'People across the map', f: () => Game.spawnRandom(5) },
      { t: () => 'Item:  ' + (props()[this.item % props().length] || {}).name + '   (next)', f: () => { this.item = (this.item + 1) % props().length; } },
      { t: () => 'Spawn that item', f: () => Game.spawnAhead(props()[this.item % props().length]) },
      { t: () => 'Slow motion:  ' + slow(), f: () => { if (G.timeScale >= 1) Game.setSlowmo(true); else if (G.timeScale > 0.15) G.timeScale = 0.1; else Game.setSlowmo(false); } },
      { t: () => 'Freeze time:  ' + (G.physicsFrozen ? 'on' : 'off'), f: () => Game.setTimeFrozen(!G.physicsFrozen) },
      { t: () => 'Gravity:  ' + (G.gravityOn ? 'on' : 'off'), f: () => Game.setGravity(!G.gravityOn) },
      { t: () => 'Revive and heal everyone', f: () => Game.reviveAll() },
      { t: () => 'Undo', f: () => Game.undo() },
      { t: () => 'Clear everything', f: () => Game.clearAll() },
      { t: () => 'Weapon:  ' + P().tool.name + '   (next group)', f: () => { const i = TOOL_GROUPS.findIndex(g => g[1].includes(P().tool.id)); P().selectKey(TOOL_GROUPS[(i + 1) % TOOL_GROUPS.length][0]); } },
    ]);
    const W = [['sandbox', 'Laboratory'], ['machines', 'Machine hall'], ['city', 'City'], ['stairway', 'Giant staircase']], wi = () => Math.max(0, W.findIndex(w => w[0] === Game.scenario));
    this.game = this.panel('Game', 0.5, 0.42, () => [
      { t: () => 'Resume', f: () => this.toggleGame(false) },
      { t: () => 'World:  ' + W[wi()][1] + '   (go to next)', f: () => { this.toggleGame(false); Game.start(W[(wi() + 1) % W.length][0]); } },
      { t: () => 'Restart this world', f: () => { this.toggleGame(false); Game.start(Game.scenario); } },
      { t: () => 'Blood and gore:  ' + (G.settings.blood ? 'on' : 'off'), f: () => { G.settings.blood = G.settings.gore = !G.settings.blood; Game.applySettings(); saveSettings(); } },
      { t: () => 'Leave VR', f: () => { this.toggleGame(false); if (this.session) this.session.end(); } },
    ]);
    const g = new THREE.BufferGeometry().setFromPoints([new V3(), new V3(0, 0, -1)]); this.laser = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x39e0c4, transparent: true, opacity: 0.85, depthTest: false, fog: false, toneMapped: false })); this.laser.renderOrder = 999; this.laser.frustumCulled = false; this.laser.visible = false; G.scene.add(this.laser);
  },
  toggleWrist(on) { this.menusInit(); this.wrist.open = on === undefined ? !this.wrist.open : on; this.wrist.mesh.visible = this.wrist.open; this.buzz('L', 0.3, 20); },
  toggleGame(on) {
    this.menusInit(); const p = this.game; p.open = on === undefined ? !p.open : on; p.mesh.visible = p.open;
    if (p.open) { const head = G.camera.getWorldPosition(new V3()), f = G.camera.getWorldDirection(new V3()); f.y = 0; f.normalize(); p.mesh.position.copy(head).addScaledVector(f, 0.9).add(new V3(0, -0.12, 0)); p.mesh.lookAt(head); if (G.state === 'playing') G.state = 'paused'; }
    else if (G.state === 'paused') G.state = 'playing';
    this.buzz('L', 0.3, 20);
  },
  menus(R, L) {
    this.menusInit(); const head = G.camera.getWorldPosition(_vrA), list = [this.wrist, this.game].filter(p => p.open);
    if (this.wrist.open) { L.grip.getWorldPosition(_vrP); this.wrist.mesh.position.copy(_vrP).add(_vrV.set(0, 0.2, 0)).addScaledVector(_vrB.copy(head).sub(_vrP).normalize(), 0.04); this.wrist.mesh.lookAt(head); }
    this.laser.visible = list.length > 0; if (!list.length) return;
    R.ray.matrixWorld.decompose(_vrC, _vrQ, _vrS); const dir = _vrD.set(0, 0, -1).applyQuaternion(_vrQ); this.rc = this.rc || new THREE.Raycaster(); this.rc.set(_vrC, dir);
    let len = 1.5; for (const p of list) { const hit = this.rc.intersectObject(p.mesh, false)[0]; let hv = -1; if (hit && hit.uv && p.n) { const yPix = (1 - hit.uv.y) * p.c.height; hv = Math.floor((yPix - p.top) / p.rh); if (hv < 0 || hv >= p.n) hv = -1; len = Math.min(len, hit.distance); } if (hv !== p.hover) { p.hover = hv; p.drawT = 0; } }
    const pos = this.laser.geometry.attributes.position; pos.setXYZ(0, _vrC.x, _vrC.y, _vrC.z); pos.setXYZ(1, _vrC.x + dir.x * len, _vrC.y + dir.y * len, _vrC.z + dir.z * len); pos.needsUpdate = true;
    const now = performance.now(); for (const p of list) if (now - p.drawT > 250) { p.drawT = now; this.draw(p); }
  },
  click() { for (const p of [this.wrist, this.game]) if (p && p.open && p.hover >= 0) { const r = p.rows()[p.hover]; if (r) { r.f(); p.drawT = 0; this.buzz('R', 0.4, 30); SFX.click(1300); } return true; } return false; },

  // ------------------------------------------------------------ buttons and sticks
  pad(i) { const s = this.src[i]; return s && s.gamepad; },
  edge(name, down) { const was = !!this.btn[name]; this.btn[name] = down; return down && !was ? 1 : !down && was ? -1 : 0; },
  input(P, rdt) {
    const gl = this.pad(this.side('L')), gr = this.pad(this.side('R')), K = G.input.keys, dz = 0.25, paused = G.state !== 'playing';
    const ax = gl ? (gl.axes[2] !== undefined ? gl.axes[2] : gl.axes[0]) : 0, ay = gl ? (gl.axes[3] !== undefined ? gl.axes[3] : gl.axes[1]) : 0;
    K.KeyW = !paused && ay < -dz; K.KeyS = !paused && ay > dz; K.KeyA = !paused && ax < -dz; K.KeyD = !paused && ax > dz; K.ShiftLeft = !!(gl && gl.buttons[3] && gl.buttons[3].pressed);
    // the menu button (where the headset passes it on to the page), else Y: the game menu
    let menu = false; for (const g of [gl, gr]) if (g) for (let i = 7; i < g.buttons.length; i++) if (g.buttons[i] && g.buttons[i].pressed) menu = true;
    if (this.edge('menu', menu) === 1) this.toggleGame();
    if (gr) {
      const tx = gr.axes[2] !== undefined ? gr.axes[2] : gr.axes[0]; if (Math.abs(tx) > 0.7 && !this.turnHeld) { this.turnHeld = true; this.yaw -= Math.sign(tx) * Math.PI / 6; } else if (Math.abs(tx) < 0.3) this.turnHeld = false;
      const tr = this.edge('rt', gr.buttons[0] && gr.buttons[0].value > 0.55), gp = this.edge('rg', gr.buttons[1] && gr.buttons[1].pressed), bb = this.edge('b', gr.buttons[5] && gr.buttons[5].pressed);
      if (tr === 1) { if (this.click()) this.trHeld = false; else if (!paused && Grabber.active) { this.freezeHeld(); this.trHeld = false; } else if (!paused && P.tool.primaryDown) { P.tool.primaryDown(); this.trHeld = true; this.buzz('R', P.tool.muz ? 0.7 : 0.25, P.tool.muz ? 50 : 25); } }
      if (tr === -1 && this.trHeld && P.tool.primaryUp) { P.tool.primaryUp(); this.trHeld = false; }
      if (!paused) {
        if (gp === 1) { Grabber.start(); const A = Grabber.active; if (A && A.human) { let n = 0; for (const t of A.human.partList) if (t.body.frozen) { setFrozen(t.body, false); n++; } if (n) toast(A.human.name + ' unfrozen'); } }
        if (gp === -1 && Grabber.active) Grabber.release(false); // just let go: no throw
      }
      K.Space = !paused && !!(gr.buttons[4] && gr.buttons[4].pressed);
      if (bb === 1 && !paused) P.nextTool(1);
    }
    if (gl) {
      const x = this.edge('x', gl.buttons[4] && gl.buttons[4].pressed), y = this.edge('y', gl.buttons[5] && gl.buttons[5].pressed);
      if (x === 1) this.toggleWrist();
      if (y === 1) this.toggleGame();
    }
  },
  // trigger while holding: the person (or object) stays frozen right where your hand has it
  freezeHeld() {
    const A = Grabber.active; if (!A) return;
    if (A.human) { const H = A.human; Grabber.release(false); for (const t of H.partList) setFrozen(t.body, true); FX.ring(toT(A.body.position), new V3(0, 1, 0), 0.4, 0.3, [0.6, 1.8, 3.4]); SFX.click(1500); toast(H.name + ' frozen in place  (grab to unfreeze)'); }
    else Grabber.freezeHeld();
    this.buzz('R', 0.5, 40);
  },
  buzz(s, k, ms) { try { const g = this.pad(this.side(s)); if (g && g.hapticActuators && g.hapticActuators[0]) g.hapticActuators[0].pulse(k, ms); } catch (e) { /* no rumble */ } },
  // run fn as if your eyes were in your right hand (aiming, holding, throwing)
  hand(fn) { if (!this.on || !this.ptr) return fn(); const c = G.camera, P = G.player, e = P.eyePos; G.camera = this.ptr; P.eyePos = () => this.ptr.getWorldPosition(new V3()); try { return fn(); } finally { G.camera = c; P.eyePos = e; } },
};

{ // hooks
  // the flat-screen camera is not placed in VR: the headset is
  const uc = Player.prototype.updateCamera; Player.prototype.updateCamera = function (alpha, rdt) { if (G.vr && VR.on) { VR.place(this, rdt || 0.016); return; } const r = uc.apply(this, arguments); if (VR.ok) { VR.wT = (VR.wT || 0) + (rdt || 0); if (VR.wT > 3) VR.prewarm(); } return r; };
  // the picture goes straight to the headset (no post effects: they are made for one flat screen)
  const pr = Pipeline.prototype.render; Pipeline.prototype.render = function (scene, camera, vmScene, vmCamera) { if (G.vr && VR.on) { this.r.setRenderTarget(null); this.r.render(scene, camera); return; } return pr.apply(this, arguments); };
  // points on the held weapon: it is in the room now, not in the flat-screen overlay
  const vw = window.vmToWorld; window.vmToWorld = function (obj, x, y, z) { if (G.vr && VR.on) { obj.updateWorldMatrix(true, false); return new V3(x, y, z).applyMatrix4(obj.matrixWorld); } return vw.apply(this, arguments); };
  // tools and the grabber work from the hand
  const wrap = (o, k) => { const f = o[k]; if (typeof f === 'function') o[k] = function () { return VR.hand(() => f.apply(this, arguments)); }; };
  for (const k of ['start', 'physicsStep', 'release']) wrap(Grabber, k);
  const tryInit = () => { if (!G.player) { setTimeout(tryInit, 500); return; } for (const t of G.player.tools) for (const k of ['update', 'primaryDown', 'primaryUp', 'secondary']) wrap(t, k); VR.check(); };
  tryInit();
}
const _vrP = new V3(), _vrV = new V3(), _vrS = new V3(), _vrA = new V3(), _vrB = new V3(), _vrC = new V3(), _vrD = new V3(), _vrE = new V3(), _vrQ = new Q4();
