'use strict';
// ---------------------------------------------------------------------------
// Hidden admin mode: type 9 0 0 9 in the lab to switch it on or off.
// In admin mode O puts the person under the crosshair in a striped 1920s
// bathing suit (costume.js), and back. L starts picking: click two people and they walk up to each
// other, put their arms around each other and kiss, then step back and carry
// on with what they were doing. Anything that knocks one of them over ends it.
// The meeting of the lips is steered by feedback from the real body poses, so
// it works for people of different height.
// ---------------------------------------------------------------------------
const ADMIN_CODE = '9009', KISS_TIME = 9;
const _am1 = new V3(), _am2 = new V3(), _amq = new Q4(), _sl1 = new V3(), _sl2 = new V3(), _sl3 = new V3(), _sl4 = new V3(), _sl5 = new V3();

const Admin = {
  on: false, typed: '', typedAt: 0, tool0: 0, picking: false, picks: [], pairs: [], ghosts: [], rings: [], hearts: [],

  // ------------------------------------------------------------ input; returns true when the key is used up
  key(code) {
    const m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    if (m) {
      const now = performance.now(); if (now - this.typedAt > 2500) this.typed = '';
      if (!this.typed) this.tool0 = G.player.tools.indexOf(G.player.tool);
      this.typedAt = now; this.typed = (this.typed + m[1]).slice(-ADMIN_CODE.length);
      if (this.typed !== ADMIN_CODE) return false;
      this.typed = ''; this.toggle(); if (this.tool0 >= 0) G.player.selectTool(this.tool0); return true; // keep the tool that was in hand before the code
    }
    this.typed = '';
    if (code === 'KeyI' && this.on) { this.kick = !this.kick; toast(this.kick ? 'Leg out: frozen mid-kick [I]' : 'Leg back down'); SFX.whoosh(null, 0.2, 0.4); return true; }
    if (code === 'KeyO' && this.on) {
      const h = UI.aimHuman; if (!h) toast('Aim at a person and press O'); else if (!Costume.can(h)) toast(h.isDummy ? 'Crash dummies have nothing to wear' : 'Heal them first (R)', 'warn');
      else { toast(Costume.toggle(h) ? h.name + ' is ready for the beach, 1920s style' : h.name + ' has their own clothes back'); SFX.whoosh(h.center(), 0.25, 0.35); }
      return true;
    }
    if (code !== 'KeyY' || !this.on) return false; // (L is for people across the map, so picking two people is on Y)
    if (this.picking) { this.cancel(); toast('Picking cancelled'); } else { this.picking = true; this.picks.length = 0; toast('Click the first person'); SFX.click(900); }
    return true;
  },
  toggle() {
    this.on = !this.on; this.cancel(); if (!this.on) this.kick = false; SFX.beep(null, this.on ? 1320 : 660, 0.12);
    toast(this.on ? 'ADMIN MODE ON  ·  Y: pick two people  ·  O: bathing suit  ·  I: leg out' : 'Admin mode off');
  },
  cancel() { this.picking = false; this.picks.length = 0; },
  // a click while picking
  pick(h) {
    if (!this.picking) return false;
    this.picks = this.picks.filter(p => !p.removed);
    if (!h) { toast('Aim at a person and click'); return true; }
    const why = this.unfit(h); if (why) { toast(why, 'warn'); return true; }
    if (this.picks.includes(h)) { this.picks.length = 0; toast('Unselected  ·  click the first person'); return true; }
    this.picks.push(h); SFX.click(1200);
    if (this.picks.length < 2) { toast(h.name + ' picked  ·  now click the second person'); return true; }
    const kind = this.picking === 'slap' ? 'slap' : 'kiss', [a, b] = this.picks; this.cancel(); const bad = this.unfit(a); if (bad) toast(bad, 'warn'); else this.pair(a, b, kind);
    return true;
  },
  // slap battle (anyone can start one, from the person menu): h is the first fighter, a click on the second starts it
  slapStart(h) {
    if (typeof Net !== 'undefined' && Net.guest) { toast('Only the host can start a slap battle'); return; }
    this.picking = 'slap'; const why = this.unfit(h); if (why) { this.cancel(); toast(why, 'warn'); return; }
    this.picks = [h]; SFX.click(1200); toast(h.name + ' is ready to slap  ·  aim at the opponent and click');
  },
  unfit(h) {
    if (h.isDummy) return this.picking === 'slap' ? 'Crash dummies have no face to slap' : 'Crash dummies are not the romantic type';
    if (!h.avatar || h.headless || h.slain || !h.conscious) return h.name + ' is in no state for that - press R to heal everyone';
    if (h.mate) return h.name + ' is already busy';
    if (h.state !== 'active' || !h.canStand()) return h.name + ' must be standing';
    return null;
  },

  // ------------------------------------------------------------ the couple
  pair(a, b, kind) {
    const P = { kind: kind || 'kiss', a, b, stage: 'walk', t: 0, k: 0, D: kind === 'slap' ? 0.63 : 0.62, v: 0, lat: 0, kiss: 0, best: Infinity, stuck: 0, heart: 0.4, ph: rand(0, 6) };
    for (const [h, o] of [[a, b], [b, a]]) { h.mate = o; h.pairing = P; h.mateMode = h.mode; h.mode = 'stay'; h.action = null; h.wander = null; h.turningTo = undefined; }
    this.pairs.push(P); toast(kind === 'slap' ? 'SLAP BATTLE: ' + a.name + ' vs ' + b.name : a.name + ' and ' + b.name); return P;
  },
  end(P, msg) {
    const i = this.pairs.indexOf(P); if (i < 0) return; this.pairs.splice(i, 1);
    for (const h of [P.a, P.b]) { h.mate = h.pairing = null; h.mode = h.mateMode || 'idle'; h.idleT = rand(1, 2.5); h.smooch = 0; }
    if (P.a.ghost) this.ghosts.push({ a: P.a, b: P.b, t: 5 }); // they may still overlap: collide again once they are apart
    if (msg) toast(msg, 'warn');
  },
  clear() { for (const P of this.pairs.slice()) this.end(P); for (const g of this.ghosts) g.a.ghost = g.b.ghost = null; this.ghosts.length = 0; this.cancel(); for (const s of this.hearts) G.scene.remove(s); this.hearts.length = 0; this.mark(); },

  // the middle of the lips, in the world
  mouth(h, out) {
    const T = h.avatar; if (!T.mouth) { const c = h.def.parts.head.pos, q = Wounds.meshRay(h, 'head', new V3(0, h.def.neckY + 0.04 * h.P.s, c.z + 0.25), new V3(0, 0, -1)).in; T.mouth = q ? q.p.clone().sub(c) : new V3(0, -0.06, 0.1); }
    const b = h.parts.head.body; return out.copy(T.mouth).applyQuaternion(_amq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)).add(_am2.set(b.position.x, b.position.y, b.position.z));
  },
  // called by think(): where h wants to go, and which way to face
  steer(h, want) {
    const P = h.pairing, p = h.pelvis.position, q = h.mate.pelvis.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3, ux = dx / d, uz = dz / d;
    if (P.stage === 'walk') { want.set(ux, 0, uz).multiplyScalar(1.1 * clamp(d - 0.55, 0.3, 1)); return; }
    const g = h === P.a ? 1 : -1, s = g * (P.fit ? clamp((P.gap - P.aim) * 1.7, -0.2, 0.2) : clamp((d - P.D) * 2.2, -0.45, 0.45)), l = g * P.lat; // along and across the line the couple stands on
    want.set(P.ux * s + P.sx * l, 0, P.uz * s + P.sz * l);
  },
  yaw(h) { const P = h.pairing; if (P.stage !== 'walk') return Math.atan2(P.ux, P.uz) + (h === P.a ? 0 : PI); const p = h.pelvis.position, q = h.mate.pelvis.position; return Math.atan2(q.x - p.x, q.z - p.z); },

  // arms, neck and back on top of the standing pose
  pose(h, o) {
    const P = h.pairing; if (P.kind === 'slap') { if (P.stage === 'fight' && !(h.action && h.action.name === 'slap')) { pj(o, 'shoulderL', 0.5, 0, 0.14); pj(o, 'shoulderR', 0.5, 0, -0.14); pj(o, 'elbowL', -1.15); pj(o, 'elbowR', -1.15); pj(o, 'wristL', 0, 0, 0); pj(o, 'wristR', 0, 0, 0); } return; } // waiting for it: hands behind the back, chin up
    const k = smoothstep(0, 1, P.k); if (k <= 0) return;
    const up = h === P.a ? P.v : -P.v, tall = P.tall === h, T = G.time + P.ph, sway = P.kiss > 0 ? 1 : 0, add = (n, x, y, z) => { const e = o[JI[n]]; e[0] = lerp(e[0], x, k); e[1] = lerp(e[1], y, k); e[2] = lerp(e[2], z, k); };
    // heads tilt to opposite sides, the shorter one looks up
    add('neck', 0.02 - h.lean * 0.35 + (up > 0 ? up * 0.25 : up * 0.75) + sway * 0.035 * Math.sin(T * 1.7 + (tall ? 0 : 1.3)), sway * 0.05 * Math.sin(T * 1.1), 0.34 + sway * 0.06 * Math.sin(T * 0.9));
    // the taller one holds the other round the back, the shorter one puts both arms round the neck
    for (const [s, sg] of [['L', 1], ['R', -1]]) {
      const w = 0.04 * Math.sin(T * 0.8 + sg);
      if (tall) { const hi = sg > 0; add('shoulder' + s, (hi ? -0.82 : -0.6) + w, (hi ? -1.3 : -0.98) * sg, (hi ? 0.42 : 0.55) * sg); add('elbow' + s, -1.1 - w, 0, 0); add('wrist' + s, 0.2, 0, 0.28 * sg); }
      else { add('shoulder' + s, -1.42 + w + (sg > 0 ? 0.1 : -0.06), -1.0 * sg, 0.24 * sg); add('elbow' + s, -1.0 + w, 0, 0); add('wrist' + s, -0.2, 0, 0); }
    }
  },

  // ------------------------------------------------------------ per frame (simulation time)
  update(dt) {
    for (const P of this.pairs.slice()) this.updatePair(P, dt);
    for (const g of this.ghosts.slice()) {
      const p = g.a.parts.chest.body.position, q = g.b.parts.chest.body.position; g.t -= dt;
      if (g.t <= 0 || g.a.removed || g.b.removed || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 0.62) { if (g.a.ghost === g.b && !g.a.mate) g.a.ghost = null; if (g.b.ghost === g.a && !g.b.mate) g.b.ghost = null; this.ghosts.splice(this.ghosts.indexOf(g), 1); }
    }
    for (const s of this.hearts.slice()) { s.t += dt; s.position.y += dt * 0.22; s.position.x += Math.sin(s.t * 3 + s.ph) * dt * 0.05; s.material.opacity = smoothstep(0, 0.25, s.t) * (1 - smoothstep(1.1, 1.9, s.t)) * 0.9; if (s.t > 1.9) { G.scene.remove(s); s.material.dispose(); this.hearts.splice(this.hearts.indexOf(s), 1); } }
    this.mark();
  },
  updatePair(P, dt) {
    if (P.kind === 'slap') return this.updateSlap(P, dt);
    const { a, b } = P; P.t += dt;
    for (const h of [a, b]) if (h.removed || h.headless || h.state !== 'active' || h.stumble || h.action || h.held || h.pain > 25) { this.end(P); return; }
    const p = a.pelvis.position, q = b.pelvis.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3;
    if (P.stage === 'walk') {
      if (d < P.best - 0.05) { P.best = d; P.stuck = 0; } else if ((P.stuck += dt) > 5) { this.end(P, 'They cannot reach each other - something is in the way'); return; }
      if (d < 0.8 && Math.abs(p.y - q.y) < 0.35) {
        P.stage = 'close'; P.t = 0; a.ghost = b; b.ghost = a; P.ux = dx / d; P.uz = dz / d; P.sx = -P.uz; P.sz = P.ux; // they stand on this line until it is over
        const m = this.mouth(a, _am1).y, n = this.mouth(b, new V3()).y; P.tall = Math.abs(m - n) < 0.03 ? (a.P.female && !b.P.female ? b : a) : m > n ? a : b;
      }
      return;
    }
    const ux = P.ux, uz = P.uz;
    const A = this.mouth(a, new V3()), B = this.mouth(b, new V3()), gap = (B.x - A.x) * ux + (B.z - A.z) * uz, side = (B.x - A.x) * P.sx + (B.z - A.z) * P.sz, dy = A.y - B.y;
    if (P.stage === 'close') {
      P.k = Math.min(1, P.k + dt / 1.5);
      const fit = P.fit = P.k > 0.75 && (P.fit || gap < 0.14), aim = P.aim = P.kiss > 0 ? 0.002 + 0.004 * Math.sin((G.time + P.ph) * 1.9) : 0.004;
      if (!fit) P.D = Math.max(0.3, P.D - dt * 0.2); else P.D = d;
      P.v = clamp(P.v + clamp(dy, -0.08, 0.08) * 5 * dt * P.k, -0.95, 0.95); P.lat = clamp(side * 1.3, -0.15, 0.15);
      if (!P.kiss && fit && ((Math.abs(gap) < 0.016 && Math.abs(dy) < 0.016 && Math.abs(side) < 0.02) || P.t > 7)) P.kiss = dt;
      if (P.kiss) { P.kiss += dt; if ((P.heart -= dt) <= 0) { P.heart = rand(0.7, 1.3); this.heart(A.lerp(B, 0.5)); } if (P.kiss > KISS_TIME) { P.stage = 'part'; P.t = 0; } }
    } else { P.fit = false; P.k = Math.max(0, P.k - dt / 1.1); P.lat = 0; P.D = Math.min(1.0, P.D + dt * (P.t > 0.5 ? 0.45 : 0.05)); if (P.t > 2.4) { this.end(P); return; } }
    P.gap = gap; P.dy = dy; P.side = side;
    for (const h of [a, b]) { h.smooch = damp(h.smooch || 0, P.stage === 'close' && P.k > 0.6 ? 1 : 0, 5, dt); }
  },
  // equally tall: both lean in a little, so there is room between them
  // ------------------------------------------------------------ slap battle: they take turns; every slap swells and bruises the face more
  updateSlap(P, dt) {
    const { a, b } = P; P.t += dt;
    for (const h of [a, b]) if (h.removed || h.headless || h.held) { this.end(P); return; }
    const down = [a, b].filter(h => h.state !== 'active');
    if (down.length) { if (P.stage === 'fight' && down.length === 1) { const w = down[0] === a ? b : a; toast(w.name + ' WINS the slap battle!  ' + (w.slapsGiven || 0) + ' slaps'); SFX.beep(null, 1320, 0.15); } this.end(P); return; }
    const p = a.pelvis.position, q = b.pelvis.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3;
    if (P.stage === 'walk') {
      if (d < P.best - 0.05) { P.best = d; P.stuck = 0; } else if ((P.stuck += dt) > 5) { this.end(P, 'They cannot reach each other - something is in the way'); return; }
      if (d < 1.05 && Math.abs(p.y - q.y) < 0.35) { P.stage = 'fight'; P.t = 0; a.ghost = b; b.ghost = a; P.ux = dx / d; P.uz = dz / d; P.sx = -P.uz; P.sz = P.ux; P.turn = Math.random() < 0.5 ? a : b; P.next = 1.1; P.round = 0; }
      return;
    }
    P.k = Math.min(1, P.k + dt);
    const atk = P.turn, vic = atk === a ? b : a, A = atk.action;
    if (P.swing) {
      if (A && A.name === 'slap') this.guide(P, atk, vic, A);
      else { if (!P.swing.hit) SFX.whoosh(atk.center(), 0.3, 0.5); P.swing = null; P.turn = vic; P.next = rand(1.0, 1.8); }
    } else if ((P.next -= dt) <= 0 && !atk.action && !atk.stumble && !vic.stumble && Math.abs(d - P.D) < 0.3) { if (atk.doAction('slap')) { P.swing = { hit: false }; P.round++; } }
  },
  // the slapping hand is steered along a real swing: out beside the head, then a flat arc through the other one's cheek. It counts only when it gets there.
  guide(P, atk, vic, A) {
    const hand = atk.parts.handR && atk.parts.handR.body; if (!hand) return;
    const T = A.t / A.dur, H = atk.parts.head.body.position, ap = atk.pelvis.position, vp = vic.pelvis.position;
    const f = _sl1.set(vp.x - ap.x, 0, vp.z - ap.z).normalize(), l = _sl2.set(f.z, 0, -f.x), ck = this.cheek(vic, _sl3), hp = hand.position;
    let tgt = null, gain = 10, cap = 6;
    if (T < 0.4) tgt = _sl4.set(H.x, H.y - 0.06, H.z).addScaledVector(l, -0.5).addScaledVector(f, -0.12); // wind up: hand out beside the head
    else if (T < 0.64 && !P.swing.hit) { const k = smoothstep(0.4, 0.58, T), W = _sl5.set(H.x, H.y - 0.06, H.z).addScaledVector(l, -0.5).addScaledVector(f, -0.12);
      if (k < 0.7) for (const n of ['chest', 'abdomen']) { const o = atk.parts[n] && atk.parts[n].body; if (o) { o.velocity.x += f.x * 0.09; o.velocity.z += f.z * 0.09; } } // leans into it
      tgt = _sl4.copy(W).lerp(_am2.copy(ck).addScaledVector(l, 0.22), k).addScaledVector(f, Math.sin(k * PI) * 0.1); gain = 24; cap = 12; } // the swing
    if (tgt) { const v = hand.velocity, vx = clamp((tgt.x - hp.x) * gain, -cap, cap), vy = clamp((tgt.y - hp.y) * gain, -cap, cap), vz = clamp((tgt.z - hp.z) * gain, -cap, cap); v.x += (vx - v.x) * 0.6; v.y += (vy - v.y) * 0.6; v.z += (vz - v.z) * 0.6; }
    if (!P.swing.hit && T > 0.38 && Math.hypot(hp.x - ck.x, hp.y - ck.y, hp.z - ck.z) < 0.19) { P.swing.hit = true; const sp = Math.hypot(hand.velocity.x, hand.velocity.y, hand.velocity.z); this.slapHit(vic, atk, l, clamp(sp / 8, 0.6, 1.3)); hand.velocity.x *= 0.35; hand.velocity.y *= 0.35; hand.velocity.z *= 0.35; } // hand meets the face
  },
  // the slapped cheek (left side of the face) in the world, from the head's position and turn
  cheek(v, out) {
    if (!v._cheek) { const c = v.def.parts.head.pos, my = v.def.neckY + 0.04 * v.P.s, r = Wounds.meshRay(v, 'head', new V3(c.x + 0.3, my + 0.035, c.z + 0.12), new V3(-1, 0, -0.32).normalize()).in; v._cheek = r ? r.p.clone() : new V3(c.x + 0.06, my + 0.035, c.z + 0.07); }
    const b = v.parts.head.body; return out.copy(v._cheek).sub(v.def.parts.head.pos).applyQuaternion(_amq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)).add(_am1.set(b.position.x, b.position.y, b.position.z));
  },
  slapHit(v, a, dirL, power) {
    v.slapN = (v.slapN || 0) + 1; a.slapsGiven = (a.slapsGiven || 0) + 1; power = power || 1;
    const hd = a.heading, push = dirL ? dirL.clone() : new V3(Math.cos(hd), 0, -Math.sin(hd)), fv = new V3(Math.sin(v.heading), 0, Math.cos(v.heading)), s = rand(2.6, 3.6) * (1 + Math.min(0.6, v.slapN * 0.04)) * power;
    const hb = v.parts.head.body, w = new V3().crossVectors(fv, push).normalize().multiplyScalar(rand(5, 8));
    hb.velocity.x += push.x * s; hb.velocity.y += 0.4; hb.velocity.z += push.z * s; hb.angularVelocity.x += w.x; hb.angularVelocity.y += w.y; hb.angularVelocity.z += w.z;
    const nb = v.parts.neck && v.parts.neck.body; if (nb) { nb.velocity.x += push.x * s * 0.3; nb.velocity.z += push.z * s * 0.3; }
    v.pain = Math.min(100, (v.pain || 0) + 12); v.consciousness -= rand(3, 7) + v.slapN * 0.9;
    const hp = toT(hb.position); this.slapSound(hp, Math.min(1.4, 0.8 + v.slapN * 0.05));
    if (v.slapN > 5 && Blood.enabled && Math.random() < 0.4) Blood.spray(hp.clone().addScaledVector(fv, 0.08).add(_am1.set(0, -0.05, 0)), push, push, 2, 0.25, false); // a split lip
    this.swell(v);
    if (v.slapN >= 6 && Math.random() < 0.11 * (v.slapN - 5)) { v.knockOut(); for (const t of v.partList) { t.body.velocity.x += push.x * 1.2; t.body.velocity.z += push.z * 1.2; } return; } // the slap that ends it
    for (const n of ['chest', 'abdomen']) { const o = v.parts[n] && v.parts[n].body; if (o) { o.velocity.x += push.x * 0.45 * power; o.velocity.z += push.z * 0.45 * power; } } // the whole body rocks with it
    toast(a.name + ' SLAPS ' + v.name + '!   ' + v.name + ': ' + v.slapN + (v.slapN === 1 ? ' slap' : ' slaps'));
    if (v.state === 'active' && v.consciousness > 0 && !v.action) v.doAction('flinch');
  },
  slapSound(p, k) {
    try { if (!SFX.ok(true)) return; const d = SFX.out(p, 1.1 * k, 0.6); SFX.burst({ dest: d, type: 'bandpass', freq: rand(1900, 2600), Q: 0.7, dur: 0.07, gain: 1.3, attack: 0.001 }); SFX.burst({ dest: d, type: 'highpass', freq: 3500, dur: 0.035, gain: 0.7, attack: 0.001 }); SFX.burst({ dest: d, type: 'lowpass', freq: 500, dur: 0.06, gain: 0.7, attack: 0.002 }); } catch (e) { /* no sound */ }
  },
  // the face swells where it was hit: cheek first, then round the eye, the jaw and the lips (bind-space lumps, see uSw in blood.js)
  swell(v) {
    const U = v.blood && v.blood.U.uSw; if (!U) return;
    if (!v._cheek) { const c = v.def.parts.head.pos, my = v.def.neckY + 0.04 * v.P.s, r = Wounds.meshRay(v, 'head', new V3(c.x + 0.3, my + 0.035, c.z + 0.12), new V3(-1, 0, -0.32).normalize()).in; v._cheek = r ? r.p.clone() : new V3(c.x + 0.06, my + 0.035, c.z + 0.07); }
    const n = v.slapN, off = n <= 3 ? [0, 0, 0] : n <= 5 ? [-0.005, 0.034, -0.004] : n <= 7 ? [-0.002, -0.032, 0.004] : n <= 9 ? [-0.028, -0.022, 0.02] : [rand(-0.03, 0), rand(-0.035, 0.035), rand(0, 0.015)];
    const at = v._cheek.clone().add(_am1.set(off[0] + rand(-0.006, 0.006), off[1] + rand(-0.006, 0.006), off[2])); let best = null, bd = 0.022;
    for (const u of U.value) if (u.w > 0) { const dd = Math.hypot(u.x - at.x, u.y - at.y, u.z - at.z); if (dd < bd) { bd = dd; best = u; } }
    if (!best) { best = U.value.find(u => u.w <= 0) || U.value.reduce((m, u) => (u.w < m.w ? u : m)); best.set(at.x, at.y, at.z, 0); }
    best.w = Math.min(0.034, best.w + rand(0.006, 0.009));
  },
  lean(h) { const P = h.pairing; if (P.kind === 'slap') return 0; const up = h === P.a ? P.v : -P.v; return smoothstep(0, 1, P.k) * (0.07 + 0.11 * (1 - clamp(Math.abs(up) / 0.35, 0, 1)) + Math.max(0, up) * 0.42); },

  // ------------------------------------------------------------ markers
  heart(p) {
    if (!this.heartTex) { const { c, ctx } = makeCanvas(64); ctx.clearRect(0, 0, 64, 64); ctx.fillStyle = '#ff4f7b'; ctx.beginPath(); ctx.moveTo(32, 54); ctx.bezierCurveTo(4, 34, 6, 10, 21, 10); ctx.bezierCurveTo(28, 10, 32, 16, 32, 20); ctx.bezierCurveTo(32, 16, 36, 10, 43, 10); ctx.bezierCurveTo(58, 10, 60, 34, 32, 54); ctx.fill(); this.heartTex = new THREE.CanvasTexture(c); this.heartTex.colorSpace = THREE.SRGBColorSpace; }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.heartTex, transparent: true, depthWrite: false, opacity: 0 })); s.scale.setScalar(rand(0.045, 0.075)); s.position.copy(p).add(_am1.set(rand(-0.12, 0.12), 0.2, rand(-0.12, 0.12))); s.t = 0; s.ph = rand(0, 6); G.scene.add(s); this.hearts.push(s);
  },
  // a ring on the floor round whoever is picked
  mark() {
    if (!this.rings.length) { if (!this.picks.length) return; const g = new THREE.RingGeometry(0.34, 0.39, 40).rotateX(-PI / 2); for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff4f7b, transparent: true, opacity: 0.9, depthWrite: false })); m.visible = false; G.scene.add(m); this.rings.push(m); } }
    this.rings.forEach((r, i) => { const h = this.picks[i]; r.visible = !!h && !h.removed; if (r.visible) r.position.set(h.pelvis.position.x, h.groundY + 0.012, h.pelvis.position.z); });
  },

  // ------------------------------------------------------------ [I] your own leg, frozen out in front as if mid-kick
  // your online body (same skin) posed like the other players see you; only the right leg is drawn, the rest is folded away
  legFrame(rdt) {
    const P = G.player, want = this.on && this.kick && G.state === 'playing' && !Cars.me && !P.noclip;
    if (!want) { if (this.leg && this.leg.man) this.leg.man.vis.root.visible = false; return; }
    const sk = Net.mySkin(); if (!this.leg) this.leg = { g: { visible: true }, sk: null, man: null, ph: 0, spd: 0, cr: 0, pi: 0, p: new V3(), y: 0 };
    const a = this.leg; if (!a.man || a.sk !== sk) { Net.dress(a, sk); if (!a.man) return; a.man.vis.mesh.castShadow = true; }
    a.pose = { tl: 'hand', kk: 1 }; a.p.set(P.body.position.x, P.body.position.y, P.body.position.z); a.y = P.yaw; a.pi = 0; a.spd = 0; a.cr = clamp(P.crouch, 0, 1);
    Net.pose(a, rdt); a.man.vis.root.visible = true;
    PART_NAMES.forEach((n, i) => a.man.vis.bones[i].scale.setScalar(AD_LEG.has(n) ? 1 : 1e-4));
  },
};
const AD_LEG = new Set(['thighR', 'shinR', 'footR']);
