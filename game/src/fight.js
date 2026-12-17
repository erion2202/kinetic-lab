'use strict';
// ---------------------------------------------------------------------------
// People who fight back, and the player's health.
// About one person in four is brave: hurt them and they come for you, punching
// and kicking, until they are badly hurt, you get away, or they give up.
// Your health: a red bar when hurt; at zero you black out and wake up again.
// ---------------------------------------------------------------------------
LINES.fight = ["Do that again, I dare you.|point", "What's your problem?|shrug", 'Hey! Watch it!|palms', 'Get out of here!', 'Stop pushing!|palms'];
const Fight = {
  brave(h) { return !h.isDummy && ((h.seed >>> 3) % 100) < 25; },
  // somebody hurt h: a brave person goes for them
  provoke(h, who) {
    if (Net.guest || !who || !this.brave(h) || h.removed || !h.conscious || h.mate || h.held || h.slain || h.headless) return;
    if (h.vitality < 45 || !h.canStand() || (h.state !== 'active' && h.state !== 'getup' && h.state !== 'fallen')) return;
    if (!h.foe) { h.saidT = -99; Talk.say(h, 'fight', { p: 3 }); }
    h.foe = who; h.fightT = 20; h.fleeT = 0; h.scared = 0; h.fear = 0; if (!h.modeWasF) h.modeWasF = h.mode;
  },
  stop(h) { h.foe = null; h.fightT = 0; if (h.modeWasF) { h.mode = h.modeWasF; h.modeWasF = null; } h.wander = null; },
  foePos(h) { const f = h.foe; return f && f.body ? f.body.position : null; },
  // ------------------------------------------------------------ hitting a player
  // p: a player in this world (yours, or a guest's on the host); k: how hard it throws them (m/s); by: who did it
  hitPlayer(p, n, dir, k, by) {
    if (p === this.me()) { this.hurtMe(n, dir, k, by); return; }
    for (const r of Net.remotes.values()) if (r.player === p) { Net.relay({ t: 'phurt', n, d: [dir.x, dir.y, dir.z], k, by }, r.id); return; }
  },
  hp: 100, lastHurt: -99, outT: 0,
  hurtMe(n, dir, k, by) {
    if (this.outT > 0 || G.player.noclip) return; const P = G.player, kk = k === undefined || k === null ? 4.5 : k; this.hp = Math.max(0, this.hp - n); this.lastHurt = G.realTime;
    FX.flashColor.setRGB(1, 0.05, 0.03); FX.flash = Math.max(FX.flash, 0.35 + n / 60); FX.addShake(0.25 + n / 50); P.body.velocity.x += dir.x * kk; P.body.velocity.z += dir.z * kk; P.body.velocity.y += 1.6 + Math.max(0, dir.y) * kk;
    SFX.impact(P.eyePos(), 0.7, 'mat'); if (SFX.grunt) SFX.grunt(P.eyePos(), 120, 0.5); this.bar();
    if (this.hp <= 0) { this.outT = 3; toast('You were knocked out' + (by ? ' by ' + by : '')); } else if (by && n >= 8) toast(by + ' hit you');
  },

  // ------------------------------------------------------------ other players get hurt like everyone else (online, worked out on the host)
  me() { return Net.ctx && Net.p0 ? Net.p0 : G.player; },
  mp() { return Net.role === 'host' && Net.remotes.size > 0; },
  everyone() { const l = [this.me()]; for (const r of Net.remotes.values()) if (r.ready) l.push(r.player); return l; },
  byName() { return Net.ctx ? Net.ctx.name : Net.name; },
  // the first player a shot from o along d meets before maxT (a capsule round each player body), not counting the shooter
  rayPlayers(o, d, maxT, shooter) {
    let best = null;
    for (const p of this.everyone()) {
      if (p === shooter || p.noclip) continue; const b = p.body.position, ax = b.x, ay = b.y - 0.62, az = b.z, sy = 1.36;
      const wx = o.x - ax, wy = o.y - ay, wz = o.z - az, B = d.y * sy, C = sy * sy, D = d.x * wx + d.y * wy + d.z * wz, E = sy * wy, den = C - B * B;
      let t = den > 1e-6 ? (B * E - C * D) / den : -D, s = clamp((E + B * t) / C, 0, 1); t = clamp(-(D - B * s), 0, maxT); s = clamp((E + B * t) / C, 0, 1);
      const px = o.x + d.x * t - ax, py = o.y + d.y * t - (ay + sy * s), pz = o.z + d.z * t - az, gap = Math.hypot(px, py, pz);
      if (gap < 0.32 && t < maxT && (!best || t < best.t)) best = { p, t: Math.max(0, t - Math.sqrt(Math.max(0, 0.1 - gap * gap))), head: s > 0.83 };
    }
    return best;
  },
  shot(hit, dmg, d, o) {
    const n = Math.min(250, dmg * 0.9 * (hit.head ? 1.8 : 1)), at = o.clone().addScaledVector(d, hit.t);
    this.hitPlayer(hit.p, n, d, 2 + Math.min(10, dmg * 0.06), this.byName());
    if (Blood.enabled) Blood.spray(at, d.clone().negate(), d, 3, 0.35, false); FX.sparks(at, d.clone().negate(), 4, 2, [2.5, 0.2, 0.15]);
    if (Net.ctx) Net.relay({ t: 'hit' }, Net.ctx.id); else UI.hitmarker();
  },
  blast(pos, R, power) {
    for (const p of this.everyone()) {
      const b = p.body.position, dx = b.x - pos.x, dy = b.y - pos.y, dz = b.z - pos.z, d = Math.hypot(dx, dy, dz); if (d >= R) continue;
      let f = Math.pow(1 - d / R, 1.3) * power; if (d > 0.6) { const h = Phys.raycast(pos, toT(b), GROUP.STATIC); if (h && h.distance < d - 0.3) f *= 0.25; }
      const n = Math.min(250, 85 * f); if (n < 2) continue; const dir = new V3(dx, dy, dz); if (d < 1e-3) dir.set(0, 1, 0); dir.normalize(); dir.y += 0.4; dir.normalize();
      this.hitPlayer(p, n, dir, p === this.me() ? 0 : 10 * Math.min(f, 1.8)); // your own body is already thrown by explode()
    }
  },
  bar() {
    let el = $('hpBar'); if (!el) { el = document.createElement('div'); el.id = 'hpBar'; el.innerHTML = '<i></i>'; $('hud').appendChild(el); }
    el.style.opacity = this.hp < 100 ? 1 : 0; el.firstChild.style.width = this.hp + '%'; el.firstChild.style.background = this.hp > 50 ? '#39e0c4' : this.hp > 25 ? '#ffb347' : '#ff5a5a';
  },
  frame(rdt) {
    if (this.outT > 0) { this.outT -= rdt; FX.flashColor.setRGB(0, 0, 0); FX.flash = Math.max(FX.flash, Math.min(1, this.outT)); if (this.outT <= 0) { const P = G.player, h = P.home || toT(P.body.position).setY(0); P.spawnAt(h, P.yaw); this.hp = 100; this.bar(); FX.flash = 0; toast('You woke up'); } return; }
    if (FX.flash < 0.02) FX.flashColor.setRGB(1, 0.85, 0.6);
    if (this.hp < 100 && G.realTime - this.lastHurt > 4) { this.hp = Math.min(100, this.hp + rdt * 8); this.bar(); }
  },
  // ------------------------------------------------------------ the fight itself (runs inside Human.think)
  think(h, dt, orig) {
    const fp = this.foePos(h); h.fightT -= dt;
    if (!fp || h.fightT <= 0 || h.vitality < 35 || !h.conscious || h.held || h.slain || (h.foe === G.player && Fight.outT > 0)) { const scared = h.vitality < 35 && h.conscious; this.stop(h); if (scared) { h.fear = 1; h.fleeT = 6; } return orig.call(h, dt); }
    if (h.state !== 'active') return orig.call(h, dt);
    const pel = h.parts.pelvis.body.position, dx = fp.x - pel.x, dz = fp.z - pel.z, d = Math.hypot(dx, dz); if (d > 28) { this.stop(h); return orig.call(h, dt); }
    h.fleeT = 0; h.backT = 0; h.scared = 0; h.mode = 'wander'; h.idleT = 0; h.wander = d > 0.95 ? { x: fp.x - dx / d * 0.75, z: fp.z - dz / d * 0.75, t: 1 } : null;
    orig.call(h, dt);
    if (d > 2.2) h.vDes.multiplyScalar(2.3); // run at them
    if (d < 1.15) { h.vDes.set(0, 0, 0); const want = Math.atan2(dx, dz); h.heading = angleWrap(h.heading + clamp(angleWrap(want - h.heading), -6 * dt, 6 * dt)); h.atkT = (h.atkT || 0) - dt;
      if (!h.action && h.atkT <= 0 && Math.abs(angleWrap(want - h.heading)) < 0.5) { h.doAction(d < 0.9 || Math.random() < 0.65 ? 'punch' : 'kick'); h.atkT = rand(0.7, 1.4); if (Math.random() < 0.25) { h.saidT = -99; Talk.say(h, 'fight', { p: 2 }); } } }
  },
  init() {
    const th = Human.prototype.think; Human.prototype.think = function (dt) { if (this.foe && !Net.guest) return Fight.think(this, dt, th); return th.apply(this, arguments); };
    // a punch or kick that lands
    const ra = Human.prototype.runAction; Human.prototype.runAction = function (dt) {
      const A = this.action, r = ra.apply(this, arguments);
      if (A && this.foe && (A.name === 'punch' || A.name === 'kick') && !A.hit && A.t > A.dur * 0.42) { A.hit = true; const fp = Fight.foePos(this), pel = this.parts.pelvis.body.position; if (fp) { const dx = fp.x - pel.x, dz = fp.z - pel.z, d = Math.hypot(dx, dz) || 1, f = (dx * Math.sin(this.heading) + dz * Math.cos(this.heading)) / d; if (d < (A.name === 'kick' ? 1.35 : 1.2) && f > 0.45) Fight.hitPlayer(this.foe, A.name === 'kick' ? rand(14, 20) : rand(8, 13), new V3(dx / d, 0, dz / d)); } }
      return r;
    };
    // whoever hurt them (the player, or a guest acting through the host)
    const hit = Human.prototype.hit; Human.prototype.hit = function (part, amount, dir, impulse, kind) { const r = hit.apply(this, arguments); if (!Net.guest && amount > 2 && G.player && kind !== 'blast') Fight.provoke(this, G.player); return r; };
    const heal = Human.prototype.heal; Human.prototype.heal = function () { Fight.stop(this); return heal.apply(this, arguments); };
    const onr = Net.onRelay; Net.onRelay = function (from, d) { if (d && d.t === 'phurt' && this.role === 'guest') { Fight.hurtMe(+d.n || 0, new V3(d.d[0], d.d[1], d.d[2]), typeof d.k === 'number' ? d.k : undefined, typeof d.by === 'string' ? d.by.slice(0, 24) : null); return; } return onr.call(this, from, d); };
  },
};
