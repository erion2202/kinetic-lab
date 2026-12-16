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
const _am1 = new V3(), _am2 = new V3(), _amq = new Q4();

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
    const [a, b] = this.picks; this.cancel(); const bad = this.unfit(a); if (bad) toast(bad, 'warn'); else this.pair(a, b);
    return true;
  },
  unfit(h) {
    if (h.isDummy) return 'Crash dummies are not the romantic type';
    if (!h.avatar || h.headless || h.slain || !h.conscious) return h.name + ' is in no state for that - press R to heal everyone';
    if (h.mate) return h.name + ' is already busy';
    if (h.state !== 'active' || !h.canStand()) return h.name + ' must be standing';
    return null;
  },

  // ------------------------------------------------------------ the couple
  pair(a, b) {
    const P = { a, b, stage: 'walk', t: 0, k: 0, D: 0.62, v: 0, lat: 0, kiss: 0, best: Infinity, stuck: 0, heart: 0.4, ph: rand(0, 6) };
    for (const [h, o] of [[a, b], [b, a]]) { h.mate = o; h.pairing = P; h.mateMode = h.mode; h.mode = 'stay'; h.action = null; h.wander = null; h.turningTo = undefined; }
    this.pairs.push(P); toast(a.name + ' and ' + b.name); return P;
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
    const P = h.pairing, k = smoothstep(0, 1, P.k); if (k <= 0) return;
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
  lean(h) { const P = h.pairing, up = h === P.a ? P.v : -P.v; return smoothstep(0, 1, P.k) * (0.07 + 0.11 * (1 - clamp(Math.abs(up) / 0.35, 0, 1)) + Math.max(0, up) * 0.42); },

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
