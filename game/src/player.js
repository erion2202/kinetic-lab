'use strict';
// ---------------------------------------------------------------------------
// First-person player: floating capsule controller, mouse look, noclip,
// tool handling and viewmodel animation.
// ---------------------------------------------------------------------------
const STAND_H = 0.95;   // body center height above the floor
const EYE_OFF = 0.68;   // eye height above the body center

const _plGround = { ignore: b => b.type === CANNON.Body.DYNAMIC && b.mass > 0 && b.mass < 15 };
class Player {
  constructor() {
    const b = this.body = new CANNON.Body({
      mass: 80, material: Phys.mats.player, fixedRotation: true, linearDamping: 0, allowSleep: false,
      collisionFilterGroup: GROUP.PLAYER, collisionFilterMask: GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.BALLOON,
    });
    b.addShape(new CANNON.Sphere(0.3), new CV3(0, -0.3, 0));
    b.addShape(new CANNON.Sphere(0.3), new CV3(0, 0.42, 0));
    b.updateMassProperties();
    b.ud = { type: 'player' };
    Phys.add(b, true);
    this.yaw = 0; this.pitch = 0;
    this.grounded = false; this.noSpring = 0; this.jumpT = 0; this.lastSetVy = 0;
    this.crouch = 0; this.noclip = false;
    this.recoilP = 0; this.recoilV = 0;
    this.bobT = 0; this.bob = 0; this.stepSign = 0; this.landKick = 0;
    this.sway = new V3(); this.mouseD = { x: 0, y: 0 };
    this.tools = buildTools();
    this.cur = 0; this.switchT = 0;
    this.tools[0].vm.visible = true;
    for (const t of this.tools) { t.vmBase = t.vm.position.clone(); t.vmRot = t.vm.rotation.clone(); }
    this._p = new V3(); this._q = new Q4();
    this.eye = new V3();
    G.player = this;
  }

  get tool() { return this.tools[this.cur]; }

  spawnAt(pos, yaw) {
    if (Cars.me) Cars.exit(true);
    const b = this.body;
    b.position.set(pos.x, pos.y + STAND_H + 0.05, pos.z);
    b.velocity.set(0, 0, 0);
    if (b.prevP) b.prevP.copy(b.position);
    this.yaw = yaw || 0; this.pitch = 0;
    this.eye.set(pos.x, pos.y + STAND_H + EYE_OFF, pos.z);
  }

  eyePos(out) {
    out = out || new V3();
    const b = this.body.position;
    return out.set(b.x, b.y + EYE_OFF - this.crouch * 0.45, b.z);
  }

  selectTool(i) {
    if (i === this.cur || !this.tools[i]) return;
    if (Grabber.active) Grabber.release(false);
    const old = this.tool;
    if (old.cancel) old.cancel(); else if (old.primaryUp) old.primaryUp();
    old.vm.visible = false;
    this.cur = i; this.switchT = 0.25; (this.lastOf = this.lastOf || {})[this.tool.key] = this.tool.id;
    this.tool.vm.visible = true;
    SFX.click(500);
    UI.refreshToolbar();
  }

  // a number key: the weapon last used on that key, and the next one when it is already in hand
  selectKey(k) {
    let g = (TOOL_GROUPS.find(q => q[0] === k) || [])[1]; if (!g) return; g = g.filter(id => this.has(id)); const at = g.indexOf(this.tool.id), last = (this.lastOf || {})[k];
    this.selectId(at >= 0 ? g[(at + 1) % g.length] : last || g[0]);
  }
  selectId(id) { this.selectTool(this.tools.findIndex(t => t.id === id)); }
  // weapons that are only had once taken from the spawn menu
  has(id) { const t = this.tools.find(q => q.id === id); return !!t && (!t.locked || (this.unlocked && this.unlocked.has(id))); }
  unlock(id) { (this.unlocked = this.unlocked || new Set()).add(id); UI.refreshToolbar(); }
  // through all weapons in the order of the keys
  nextTool(d) { const l = TOOL_GROUPS.flatMap(g => g[1]).filter(id => this.has(id)); this.selectId(l[(l.indexOf(this.tool.id) + d + l.length) % l.length]); }
  // how much the sights magnify right now
  zoom() { const t = this.tool; return t.aim > 0.001 ? lerp(1, t.zoom || 1, t.aim * t.aim) : 1; }

  recoil(a) { this.recoilV += a * 14; FX.addShake(a * 0.6); }

  // ---------------------------------------------------------------- physics substep
  physicsStep(h) {
    if (Cars.me) { this.grounded = true; this.fallV = 0; return; } // sitting in a car (car.js)
    const b = this.body, inp = G.input;
    // slow motion slows the world, not you: everything about your own movement runs k times faster in world time, and you weigh k times less so you do not bulldoze it
    const k = G.timeScale > 0 && G.timeScale < 0.999 ? 1 / G.timeScale : 1, k2 = k * k;
    if (this._k !== k) { this._k = k; b.mass = 80 / k; b.updateMassProperties(); }
    const sprint = inp.keys.ShiftLeft || inp.keys.ShiftRight;
    const fwd = (inp.keys.KeyW ? 1 : 0) - (inp.keys.KeyS ? 1 : 0);
    const str = (inp.keys.KeyD ? 1 : 0) - (inp.keys.KeyA ? 1 : 0);
    const active = G.state === 'playing' && !UI.overlayOpen();
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // forward vector of a camera with this yaw is (-sin, 0, -cos)
    let wx = 0, wz = 0;
    if (active) { wx = -sy * fwd + cy * str; wz = -cy * fwd - sy * str; }
    const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }

    if (this.noclip) {
      const sp = (sprint ? 24 : 9) * k;
      const cp = Math.cos(this.pitch), spch = Math.sin(this.pitch);
      let vx = 0, vy = 0, vz = 0;
      if (active) {
        vx = (-sy * cp * fwd + cy * str) * sp; vz = (-cy * cp * fwd - sy * str) * sp; vy = spch * fwd * sp;
        if (inp.keys.Space) vy += sp * 0.7;
        if (inp.keys.KeyC) vy -= sp * 0.7;
      }
      b.velocity.set(vx, vy, vz);
      if (G.gravityOn) b.force.y += b.mass * 9.81;
      return;
    }
    if (!G.gravityOn) b.force.y -= b.mass * 9.81; // magnetic boots in zero-g
    else if (k > 1) b.force.y -= b.mass * 9.81 * (k2 - 1); // you fall at your own (normal) speed

    // detect external upward kicks (launch pad, trampoline, explosions)
    if (b.velocity.y > this.lastSetVy + 2.5 * k) this.noSpring = 0.35;
    this.noSpring = Math.max(0, this.noSpring - h * k);
    this.jumpT = Math.max(0, this.jumpT - h * k);

    // ground probe: five rays
    const p = b.position;
    let gy = -1e9, hitAny = false;
    const reach = STAND_H + 0.35;
    for (const [ox, oz] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
      const from = new V3(p.x + ox, p.y, p.z + oz);
      const hit = Phys.raycast(from, new V3(from.x, from.y - reach, from.z), GROUP.STATIC | GROUP.PROP, _plGround); // small loose things are not stood on: they are pushed aside (standing on wobbling debris shook the view without end)
      if (hit && hit.normal.y > 0.55) { hitAny = true; if (hit.point.y > gy) { gy = hit.point.y; this.groundBody = hit.body; } }
    }
    const ride = STAND_H;
    const wasGrounded = this.grounded;
    this.grounded = hitAny && this.noSpring <= 0 && this.jumpT <= 0 && p.y - gy < ride + 0.18 && b.velocity.y < 4 * k;
    if (this.grounded && !wasGrounded && this.fallV < -4) { this.landKick = Math.min(0.12, -this.fallV * 0.01); SFX.footstep(toT(p), true); }
    this.fallV = b.velocity.y / k;

    // horizontal movement
    const speed = (sprint ? 6.4 : (this.crouch > 0.5 ? 1.9 : 3.6)) * k;
    const tx = wx * speed, tz = wz * speed;
    let vx = b.velocity.x, vz = b.velocity.z;
    if (this.grounded) {
      let gvx = 0, gvz = 0;
      if (this.groundBody && this.groundBody.type === CANNON.Body.KINEMATIC) { gvx = this.groundBody.velocity.x; gvz = this.groundBody.velocity.z; }
      const dx = tx + gvx - vx, dz = tz + gvz - vz, dl = Math.hypot(dx, dz);
      const acc = (wl > 0.01 ? 55 : 40) * h * k2;
      if (dl > acc) { vx += dx / dl * acc; vz += dz / dl * acc; } else { vx += dx; vz += dz; }
      // spring to ride height
      const target = gy + ride;
      b.velocity.y = clamp((target - p.y) * 14 * k, -6 * k, 6 * k);
      if (active && inp.keys.Space && this.crouch < 0.5) { b.velocity.y = 5.0 * k; this.jumpT = 0.25; this.grounded = false; }
    } else {
      // air control: only accelerate towards wish direction
      const ac = 9 * h * k2;
      if (wl > 0.01) {
        const cur = vx * wx + vz * wz;
        const add = clamp(speed - cur, 0, ac);
        vx += wx * add; vz += wz * add;
      }
    }
    b.velocity.x = vx; b.velocity.z = vz;
    this.lastSetVy = b.velocity.y;
    // stay inside the building
    if (p.y < -10) { const s = this.home || new V3(0, 0, 8); this.spawnAt(s, this.yaw); }
  }

  // ---------------------------------------------------------------- per frame
  update(dt, rdt) {
    const inp = G.input;
    // mouse look
    if (inp.locked && Grabber.turning()) { Grabber.rotate(inp.dx, inp.dy); }
    else if (inp.locked) {
      const s = 0.0022 * G.settings.sens / this.zoom();
      this.yaw -= inp.dx * s;
      this.pitch -= inp.dy * s * (G.settings.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -1.55, 1.55);
      this.mouseD.x = damp(this.mouseD.x, inp.dx, 18, rdt); this.mouseD.y = damp(this.mouseD.y, inp.dy, 18, rdt);
    } else { this.mouseD.x = damp(this.mouseD.x, 0, 10, rdt); this.mouseD.y = damp(this.mouseD.y, 0, 10, rdt); }
    inp.dx = 0; inp.dy = 0;
    // crouch
    const wantCrouch = inp.keys.KeyC && !this.noclip && G.state === 'playing' && !UI.overlayOpen();
    this.crouch = damp(this.crouch, wantCrouch ? 1 : 0, 12, rdt);
    // lower the head sphere while crouched so the player fits under things
    const off = this.body.shapeOffsets[1], ty = lerp(0.42, 0.0, this.crouch);
    if (Math.abs(off.y - ty) > 0.005) { off.y = ty; this.body.updateBoundingRadius(); this.body.aabbNeedsUpdate = true; }
    // recoil spring
    this.recoilV += (-this.recoilP * 160 - this.recoilV * 18) * rdt;
    this.recoilP += this.recoilV * rdt;
    // tools
    const tdt = dt > 0 ? rdt : 0; // your tools work at normal speed in slow motion too
    for (const t of this.tools) if (t === this.tool) t.update(tdt); else t.cool -= tdt;
    this.switchT = Math.max(0, this.switchT - rdt);
  }

  // camera placement (called after physics sync)
  updateCamera(alpha, rdt) {
    const cam = G.camera, b = this.body; if (Cars.me && Cars.camera(cam, rdt)) return;
    interpBody(b, alpha, this._p, this._q);
    const hs = Math.hypot(b.velocity.x, b.velocity.z);
    const moving = this.grounded && hs > 0.5 && !this.noclip;
    if (moving) {
      this.bobT += rdt * hs * 1.9;
      const sg = Math.sign(Math.sin(this.bobT));
      if (sg !== this.stepSign) { this.stepSign = sg; SFX.footstep(toT(b.position).setY(b.position.y - STAND_H), hs > 5); }
    }
    this.bob = damp(this.bob, moving ? Math.min(1, hs / 5) : 0, 8, rdt);
    this.landKick = damp(this.landKick, 0, 9, rdt);
    const bobY = Math.abs(Math.sin(this.bobT)) * 0.045 * this.bob, bobX = Math.cos(this.bobT) * 0.03 * this.bob;
    const eyeH = EYE_OFF - this.crouch * 0.45 - this.landKick;
    // shake
    if (!(FX.shake >= 0)) FX.shake = 0; const sh = FX.shake; FX.shake = Math.max(0, FX.shake - rdt * (1.8 + FX.shake * 1.6)); // strong shake fades out faster
    const t = performance.now() * 0.001;
    const shx = (valueNoise(t * 22, 0.5, 3) - 0.5) * sh * 0.08, shy = (valueNoise(t * 22, 7.5, 5) - 0.5) * sh * 0.08;
    // small bumps of the body while standing (steps, a prop under the feet) are smoothed; jumps and falls pass straight through
    const by = this._p.y; this._cy = this.grounded && this._cy !== undefined && Math.abs(by - this._cy) < 0.3 ? damp(this._cy, by, 16, rdt) : by;
    cam.position.set(this._p.x, this._cy + eyeH + bobY, this._p.z);
    cam.rotation.set(this.pitch + this.recoilP + shy, this.yaw + shx, (valueNoise(t * 15, 3.1, 9) - 0.5) * sh * 0.05 + (this.tool.roll || 0), 'YXZ');
    cam.position.x += Math.cos(this.yaw) * bobX; cam.position.z -= Math.sin(this.yaw) * bobX;
    cam.updateMatrixWorld();
    this.eye.copy(cam.position);
    // viewmodel
    const tool = this.tool, vm = tool.vm;
    const sw = this.switchT / 0.25;
    let kx = 0, ky = 0, kz = 0, rx = 0;
    if (tool.anim > 0) {
      if (tool.id === 'blade') { const k = Math.sin((1 - tool.anim / 0.3) * Math.PI); kz = -0.32 * k; ky = 0.06 * k; kx = -0.08 * k; rx = -0.6 * k; }
      else if (tool.id === 'grenade' || tool.id === 'charge') { const k = Math.sin((1 - tool.anim / 0.3) * Math.PI); kz = -0.25 * k; ky = 0.1 * k; rx = -0.8 * k; }
      else { const k = tool.anim / 0.12; kz = 0.07 * k; rx = 0.18 * k; }
    }
    vm.position.set(
      tool.vmBase.x - this.mouseD.x * 0.0006 + bobX * 0.6 + kx,
      tool.vmBase.y + this.mouseD.y * 0.0006 - bobY * 0.5 - sw * 0.35 + ky - this.landKick * 0.6,
      tool.vmBase.z + kz);
    if (tool.pose) tool.pose(vm, -this.mouseD.x * 0.0006 + bobX * 0.6, this.mouseD.y * 0.0006 - bobY * 0.5 - sw * 0.35 - this.landKick * 0.6);
    else vm.rotation.set(tool.vmRot.x + rx + this.recoilP * 1.5, tool.vmRot.y - this.mouseD.x * 0.001, tool.vmRot.z);
    // FOV
    this.fovB = damp(this.fovB || G.settings.fov, G.settings.fov + (this.noclip ? 0 : Math.min(6, Math.max(0, hs - 4) * 2)), 8, rdt);
    const fov = 2 * Math.atan(Math.tan(this.fovB * Math.PI / 360) / this.zoom()) * 180 / Math.PI;
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  setNoclip(on) {
    if (Cars.me) { toast('Get out of the car first (F)'); return; }
    this.noclip = on;
    this.body.collisionFilterMask = on ? 0 : GROUP.STATIC | GROUP.PROP | GROUP.HUMAN | GROUP.BALLOON;
    this.body.velocity.set(0, 0, 0);
    toast(on ? 'Noclip ON - fly with WASD, Space up / C down' : 'Noclip OFF');
  }
}
