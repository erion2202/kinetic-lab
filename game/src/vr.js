'use strict';
// ---------------------------------------------------------------------------
// VR (WebXR): play with a headset. Your controllers are the character's hands:
// the same hands and sleeves you see on screen, holding the gun or tool in your
// right hand. Aiming, shooting and grabbing come from the hand, not the head.
//   left stick: walk          right stick left/right: turn 30 degrees
//   right trigger: use tool   right grip: grab / let go (throw by swinging)
//   A: jump                   B: next weapon        X: slow motion   Y: next weapon group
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
    // the pointer sits on the right hand's aiming ray
    R.ray.updateMatrixWorld(true); R.ray.matrixWorld.decompose(this.ptr.position, this.ptr.quaternion, this.ptr.scale); this.ptr.scale.set(1, 1, 1); this.ptr.updateMatrixWorld(true);
    this.hold(P.tool, R.grip, L.grip);
    this.input(P, rdt);
  },
  // the tool goes in your right hand, lined up so its grip is where the controller's grip is
  hold(t, rg, lg) {
    if (this.cur !== t) { this.release(); this.cur = t; }
    const vm = t.vm, hasR = !!(t.hands && t.hands.get && t.hands.get('R')), hasL = !!(t.hands && t.hands.get && t.hands.get('L'));
    if (vm.parent !== rg) { rg.add(vm); vm.scale.setScalar(1); const m = this.gripOffset(t); vm.position.copy(m.p); vm.quaternion.copy(m.q); if (hasL) t.hands.get('L').s.visible = false; }
    vm.visible = true;
    const hr = this.hands.R, hl = this.hands.L; if (hr.parent !== rg) rg.add(hr); if (hl.parent !== lg) lg.add(hl);
    hr.visible = !hasR; hl.visible = true;
  },
  gripOffset(t) {
    const h = t.hold && t.hold.R;
    if (!h || !h.at) return { p: new V3(0, -0.01, -0.07), q: new Q4() };
    const s = new THREE.Object3D(); s.position.set(...h.at); if (h.yaw !== undefined) s.rotation.y = h.yaw; else if (h.tilt !== undefined) s.rotation.x = Math.PI / 2 - h.tilt; else s.rotation.z = h.roll || 0; s.updateMatrix();
    const m = s.matrix.clone().invert(), p = new V3(), q = new Q4(), sc = new V3(); m.decompose(p, q, sc); return { p, q };
  },
  release() { const t = this.cur; if (!t) return; G.vmRoot.add(t.vm); t.vm.scale.setScalar(0.78); t.vm.visible = G.player && G.player.tool === t; if (t.hands && t.hands.get && t.hands.get('L')) t.hands.get('L').s.visible = true; this.cur = null; },

  // ------------------------------------------------------------ buttons and sticks
  pad(i) { const s = this.src[i]; return s && s.gamepad; },
  edge(name, down) { const was = !!this.btn[name]; this.btn[name] = down; return down && !was ? 1 : !down && was ? -1 : 0; },
  input(P, rdt) {
    const gl = this.pad(this.side('L')), gr = this.pad(this.side('R')), K = G.input.keys, dz = 0.25;
    const ax = gl ? (gl.axes[2] !== undefined ? gl.axes[2] : gl.axes[0]) : 0, ay = gl ? (gl.axes[3] !== undefined ? gl.axes[3] : gl.axes[1]) : 0;
    K.KeyW = ay < -dz; K.KeyS = ay > dz; K.KeyA = ax < -dz; K.KeyD = ax > dz; K.ShiftLeft = !!(gl && gl.buttons[3] && gl.buttons[3].pressed);
    if (gr) {
      const tx = gr.axes[2] !== undefined ? gr.axes[2] : gr.axes[0]; if (Math.abs(tx) > 0.7 && !this.turnHeld) { this.turnHeld = true; this.yaw -= Math.sign(tx) * Math.PI / 6; } else if (Math.abs(tx) < 0.3) this.turnHeld = false;
      const tr = this.edge('rt', gr.buttons[0] && gr.buttons[0].value > 0.55), gp = this.edge('rg', gr.buttons[1] && gr.buttons[1].pressed), a = this.edge('a', gr.buttons[4] && gr.buttons[4].pressed), bb = this.edge('b', gr.buttons[5] && gr.buttons[5].pressed);
      if (tr === 1 && P.tool.primaryDown) { P.tool.primaryDown(); this.buzz('R', P.tool.muz ? 0.7 : 0.25, P.tool.muz ? 50 : 25); } if (tr === -1 && P.tool.primaryUp) P.tool.primaryUp();
      if (gp === 1) Grabber.start(); if (gp === -1 && Grabber.active) Grabber.release(true);
      K.Space = !!(gr.buttons[4] && gr.buttons[4].pressed); void a;
      if (bb === 1) P.nextTool(1);
    }
    if (gl) {
      const x = this.edge('x', gl.buttons[4] && gl.buttons[4].pressed), y = this.edge('y', gl.buttons[5] && gl.buttons[5].pressed);
      if (x === 1) Game.setSlowmo(G.timeScale >= 1);
      if (y === 1) { const i = TOOL_GROUPS.findIndex(g => g[1].includes(P.tool.id)); P.selectKey(TOOL_GROUPS[(i + 1) % TOOL_GROUPS.length][0]); }
    }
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
