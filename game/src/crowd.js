'use strict';
// ---------------------------------------------------------------------------
// People who belong to the city: they turn up by themselves out of sight, walk
// along the pavements, wait for the light before they cross, look into shops,
// and run when something bad happens. Whoever is far away and unhurt leaves
// again, so there is always a handful around the player and never too many.
// ---------------------------------------------------------------------------
const Crowd = {
  on: false, net: null, l: [], t: 0, want: 8, shops: [],
  // net: { nodes: [{ x, z, e: [{ to, cross }] }] }; shops: [{ out: [x, z], in: [x, z], spots: [[x, z]], clerk: [x, z, yaw] }]
  setup(net, shops) { this.net = net; this.shops = shops; this.l.length = 0; this.on = false; },
  start() { this.on = true; this.t = 0; },
  stop() { this.on = false; },
  clear() { this.l.length = 0; for (const s of this.shops) s.who = null; },
  seen(x, z) { const c = G.camera, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz); if (d < 12) return true; const f = c.getWorldDirection(new V3()), l = Math.hypot(f.x, f.z) || 1; if ((dx * f.x + dz * f.z) / (d * l) < 0.35) return false; return !Phys.raycast(c.position, new V3(x, 1.3, z), GROUP.STATIC); },
  fill(n) { for (let i = 0; i < n; i++) this.arrive(8, 48, true); },

  update(dt) {
    if (!this.net || !World.cur || World.cur.id !== 'city') return; this.t -= dt; if (this.t > 0) return; this.t = 0.45; const p = G.player.body.position;
    for (const h of this.l.slice()) {
      if (h.removed) { this.l.splice(this.l.indexOf(h), 1); continue; } const b = h.pelvis.position, d = Math.hypot(b.x - p.x, b.z - p.z), hurt = h.state !== 'active' || h.vitality < 70;
      if (d > (hurt ? 85 : 62) && !this.seen(b.x, b.z)) { h.remove(); this.l.splice(this.l.indexOf(h), 1); }
    }
    if (!this.on) return;
    for (const s of this.shops) if (s.who && (s.who.removed || (s.who.state === 'active' && Math.hypot(s.clerk[0] - p.x, s.clerk[1] - p.z) > 24 && !this.seen(s.clerk[0], s.clerk[1])))) { if (!s.who.removed) s.who.remove(); s.who = null; }
    for (const s of this.shops) { const d = Math.hypot(s.clerk[0] - p.x, s.clerk[1] - p.z); if (!s.who && d < 17 && d > 6 && this.shops.filter(q => q.who).length < 2 && G.humans.length < G.settings.maxHumans && !s.robbed) { s.who = new Human({ variant: Math.random() < 0.5 ? 'male' : 'female', position: new V3(s.clerk[0], s.y, s.clerk[1]), yaw: s.clerk[2], mode: 'stay' }); this.l.push(s.who); return; } }
    if (this.l.filter(h => h.route).length < this.want && G.humans.length < G.settings.maxHumans - 2) this.arrive(24, 58, false);
  },
  // someone new on a pavement between near and far metres away, where nobody is looking
  arrive(near, far, first) {
    const p = G.player.body.position, N = this.net.nodes;
    for (let k = 0; k < 14; k++) {
      const a = pick(N), e = pick(a.e.filter(q => !q.cross)); if (!e) continue; const b = N[e.to], t = rand(0.1, 0.9), x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), d = Math.hypot(x - p.x, z - p.z); if (d < near || d > far) continue;
      if (!first && this.seen(x, z)) continue; if (G.humans.some(h => Math.hypot(h.pelvis.position.x - x, h.pelvis.position.z - z) < 1.5)) continue;
      const h = new Human({ variant: Math.random() < 0.5 ? 'male' : 'female', position: new V3(x, groundAt(x, z, 3) + 0.02, z), yaw: Math.atan2(b.x - a.x, b.z - a.z), mode: 'stroll' }); h.route = { from: a, to: b, cross: null, off: rand(-0.75, 0.75), q: [], wait: 0, still: 0, px: x, pz: z }; this.l.push(h); return h;
    }
    return null;
  },

  // ---------------------------------------------------------------- where to next (called from Human.think)
  steer(h, want, dt) {
    const p = h.pelvis.position;
    if (h.fleeT > 0) { // away from the danger, along whatever way is open
      h.fleeT -= dt; h.flN = (h.flN || 0) - dt; if (h.flN <= 0) { h.flN = 0.35; let best = null, bs = -9; const ax = p.x - h.fleeX, az = p.z - h.fleeZ, l = Math.hypot(ax, az) || 1; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + h.id, dx = Math.sin(a), dz = Math.cos(a); if (Phys.raycast(new V3(p.x, p.y + 0.1, p.z), new V3(p.x + dx * 3, p.y + 0.1, p.z + dz * 3), GROUP.STATIC)) continue; const s = (dx * ax + dz * az) / l + (h.flD ? (dx * h.flD.x + dz * h.flD.z) * 0.35 : 0); if (s > bs) { bs = s; best = { x: dx, z: dz }; } } h.flD = best; }
      if (h.flD) want.set(h.flD.x, 0, h.flD.z).multiplyScalar(3.1); if (h.fleeT <= 0) { h.flD = null; this.resume(h); } return;
    }
    const r = h.route; if (!r) return; if (r.wait > 0) { r.wait -= dt; return; }
    let tx, tz; if (r.q.length) { tx = r.q[0][0]; tz = r.q[0][1]; } else { const dx = r.to.x - r.from.x, dz = r.to.z - r.from.z, l = Math.hypot(dx, dz) || 1; tx = r.to.x + dz / l * r.off; tz = r.to.z - dx / l * r.off; }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.75) { if (r.q.length) { const q = r.q.shift(); r.wait = q[2] || 0; r.still = 0; return; } this.next(h); return; }
    if (r.cross && !r.going) { if (Signal.walk(r.cross) > 8 || !G.traffic || !G.traffic.on) r.going = true; else return; } // wait at the kerb
    want.set(dx / d, 0, dz / d).multiplyScalar((r.cross ? 1.4 : 1.15) * h.gait.st.speed * clamp(d / 0.9, 0.55, 1));
    r.still += dt; if (r.still > 2.2) { if (Math.hypot(p.x - r.px, p.z - r.pz) < 0.35) { if (r.q.length) { r.q.shift(); } else if (r.stuck) { r.stuck = 0; const t = r.from; r.from = r.to; r.to = t; } else { r.stuck = 1; r.off = -Math.sign(r.off || 1) * rand(0.5, 1.1); } } else r.stuck = 0; r.still = 0; r.px = p.x; r.pz = p.z; }
    if (!r.cross && !r.q.length) { r.look = (r.look || rand(0.5, 2)) - dt; if (r.look <= 0) { r.look = 1.2; const s = this.shops.find(s => Math.hypot(s.out[0] - p.x, s.out[1] - p.z) < 3.2); if (s && r.last !== s) { r.last = s; if (Math.random() < 0.35) { const spot = pick(s.spots); r.q = [[s.out[0], s.out[1]], [s.in[0], s.in[1]], [spot[0], spot[1], rand(5, 14)], [s.in[0], s.in[1]], [s.out[0], s.out[1]]]; } } } }
  },
  next(h) { const r = h.route, N = this.net.nodes, l = r.to.e.filter(e => N[e.to] !== r.from), e = pick(l.length ? l : r.to.e); r.from = r.to; r.to = N[e.to]; r.cross = e.cross || null; r.going = false; r.still = 0; if (r.cross) r.off = clamp(r.off, -0.6, 0.6); },
  resume(h) { if (!this.net || !this.net.nodes || !h.route) return; const p = h.pelvis.position, N = this.net.nodes; let b = N[0], bd = 1e9; for (const n of N) { const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; b = n; } } if (h.route) { h.route.q = []; h.route.from = h.route.to; h.route.to = b; h.route.cross = null; h.route.still = 0; } },

  // gunfire, explosions, someone run over: people nearby run, a few duck
  scare(p, r) {
    for (const h of this.l) { if (h.removed || (h.state !== 'active' && h.state !== 'crawl') || h.mate) continue; const b = h.pelvis.position, d = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z); if (d > r) continue; h.fleeX = p.x + rand(-1, 1); h.fleeZ = p.z + rand(-1, 1); if (!(h.fleeT > 0) && h.state === 'active') { h.flN = rand(0, 0.35); if (Math.random() < 0.18 && d > 5) { h.doAction('cower'); Talk.say(h, 'duck', { p: 2 }); } else if (Math.random() < 0.6) Talk.say(h, 'flee', { p: 3 }); h.fear = 1; if (G.time - h.lastGrunt > 2 && Math.random() < 0.6) { h.lastGrunt = G.time; Voice.cry(h, 0.6); } } h.fleeT = rand(5, 9); if (!h.route && h.mode === 'stay') h.mode = 'stroll'; }
  },
};
