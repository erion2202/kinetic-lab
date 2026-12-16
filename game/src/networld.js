'use strict';
// ---------------------------------------------------------------------------
// Online, part 2
// - every player is a real person (the character they picked), who walks,
//   crouches, looks where they look and holds the weapon they hold
// - ropes, balloons, things stuck in people and walls (bolts, stars, charges)
//   and bolts and rockets in flight are shared with the other players
// ---------------------------------------------------------------------------

// remember how each of these was made, so the guests can make the same
const NET_MESH = ['boltMesh', 'rocketMesh', 'lanceMesh', 'chargeMesh', 'shurikenMesh'];
for (const n of NET_MESH) { const f = window[n]; if (typeof f === 'function') window[n] = function () { const m = f.apply(this, arguments); m.userData.mk = n; return m; }; }
Rope = class extends Rope { constructor(a, la, b, lb, len, o) { super(a, la, b, lb, len, o); this._net = { a, la: toT(la), b, lb: toT(lb), len, o: Object.assign({}, o || {}) }; if (Net.inBalloon) this._bal = true; } };
Balloon = class extends Balloon { constructor(att, pt) { Net.inBalloon = (Net.inBalloon || 0) + 1; try { super(att, pt); } finally { Net.inBalloon--; } this._net = { att, pt: pt.clone() }; } };
Projectile = class extends Projectile {
  constructor(kind, mesh, pos, vel, g, onHit) {
    super(kind, mesh, pos, vel, g, onHit);
    if (Net.role === 'host' && Net.guests() && mesh.userData.mk) Net.bcast({ t: 'proj', kind, mk: mesh.userData.mk, p: Net.enc(pos), v: Net.enc(vel), g });
  }
};

Object.assign(Net, {
  // ------------------------------------------------------------ host: what exists
  announce() {
    const add = o => { const n = this.nid(o); if (this.known.has(n)) return; this.known.set(n, o); this.bcast(this.addMsg(o)); };
    for (const h of G.humans) add(h); for (const p of G.props) add(p);
    for (const b of G.balloons || []) if (b._net) add(b);
    for (const r of G.ropes) if (r._net && !r._bal && this.enc(r._net.a) && this.enc(r._net.b)) add(r);
    for (const s of G.stickers) if (s.mesh && s.mesh.userData.mk) add(s);
    for (const [n, o] of this.known) if (o.removed || (o instanceof Prop && !o.alive)) { this.known.delete(n); this.bcast({ t: 'del', n }); }
  },
  addMsg(o) {
    if (o instanceof Human) return { t: 'add', k: 'h', n: o.nid, s: o.seed, v: o.variant, m: o.mode, nm: o.name, at: this.enc(toT(o.pelvis.position)), y: o.heading };
    if (o instanceof Prop) return { t: 'add', k: 'p', n: o.nid, s: o.seed, key: o.key, at: this.enc(toT(o.body.position)), q: [o.body.quaternion.x, o.body.quaternion.y, o.body.quaternion.z, o.body.quaternion.w] };
    if (o instanceof Balloon) return { t: 'add', k: 'b', n: o.nid, att: this.enc(o._net.att), pt: this.enc(o._net.pt) };
    if (o instanceof Rope) { const r = o._net; return { t: 'add', k: 'r', n: o.nid, a: this.enc(r.a), la: this.enc(r.la), b: this.enc(r.b), lb: this.enc(r.lb), len: r.len, o: { color: r.o.color, radius: r.o.radius } }; }
    if (o instanceof Sticker) return { t: 'add', k: 's', n: o.nid, kind: o.kind, mk: o.mesh.userData.mk, b: o.body ? this.enc(o.body) : null, p: this.enc(o.mesh.position), q: this.enc(o.mesh.quaternion), lp: o.lp ? [o.lp.x, o.lp.y, o.lp.z] : null, lq: o.lq ? [o.lq.x, o.lq.y, o.lq.z, o.lq.w] : null };
    return { t: 'noop' };
  },
  bodiesOf(o) { return o instanceof Human ? Slice.bodies(o) : (o instanceof Prop || o instanceof Balloon) ? [o.body] : []; },

  // ------------------------------------------------------------ guest: making the same things
  addEnt(d) {
    if (this.ents.has(d.n)) return; let o;
    this.allow++; try {
      if (d.k === 'h') { o = new Human({ position: this.dec(d.at) || new V3(), yaw: d.y || 0, mode: d.m, variant: d.v, seed: d.s }); o.name = d.nm || o.name; }
      else if (d.k === 'p') { if (PROP_DEFS[d.key]) o = new Prop(d.key, toC(this.dec(d.at) || new V3()), new CQ(d.q[0], d.q[1], d.q[2], d.q[3]), { seed: d.s, noUndo: true }); }
      else if (d.k === 'b') { const att = this.dec(d.att); if (att) o = new Balloon(att, this.dec(d.pt)); }
      else if (d.k === 'r') { const a = this.dec(d.a), b = this.dec(d.b); if (a && b) o = new Rope(a, this.dec(d.la), b, this.dec(d.lb), d.len, d.o || {}); }
      else if (d.k === 's') {
        const body = d.b ? this.dec(d.b) : null; if (d.b && !body) return; if (!NET_MESH.includes(d.mk)) return;
        o = new Sticker(d.kind, window[d.mk](), body, this.dec(d.p), this.dec(d.q));
        if (body && d.lp) { o.lp.set(d.lp[0], d.lp[1], d.lp[2]); o.lq.set(d.lq[0], d.lq[1], d.lq[2], d.lq[3]); }
      }
    } finally { this.allow--; }
    if (!o) return; o.nid = d.n; this.ents.set(d.n, o); for (const b of this.bodiesOf(o)) this.kin(b);
  },
  proj(d) {
    if (!NET_MESH.includes(d.mk)) return; this.allow++; try {
      const pr = new Projectile(d.kind, window[d.mk](), this.dec(d.p), this.dec(d.v), d.g, () => {});
      if (d.kind === 'rocket') { const up = pr.update; pr.update = function (dt) { const a = this.pos.clone(); up.call(this, dt); FX.smokeP.emit(a, FX.randDir(null, 0.4, new V3()), rand(0.7, 1.4), 0.1, rand(0.4, 0.7), [0.82, 0.8, 0.78], [0.7, 0.7, 0.7], 0.38, 1.5, -0.12, false); FX.add.emit(this.pos, this.vel.clone().multiplyScalar(0.6), 0.06, 0.3, 0.12, [9, 5, 1.6], [4, 1, 0.2], 1, 0, 0, false); }; }
    } finally { this.allow--; }
  },

  // ------------------------------------------------------------ other players as people
  skins() { return Object.keys(Avatar.tpl).sort(); },
  mySkin() { if (!this.skin) { try { this.skin = localStorage.getItem('kl-skin') || ''; } catch (e) { /* private mode */ } } const l = this.skins(); return l.includes(this.skin) ? this.skin : l[0] || ''; },
  avatar(id, name) {
    let a = this.avatars.get(id); if (a) return a;
    const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = 'bold 34px Segoe UI, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,0.55)'; const w = Math.min(250, x.measureText(name).width + 24); x.fillRect(128 - w / 2, 6, w, 50); x.fillStyle = '#fff'; x.fillText(name, 128, 44);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); sp.scale.set(1.1, 0.275, 1); sp.renderOrder = 10; g.add(sp);
    g.visible = false; G.scene.add(g); a = { id, name, g, sp, pose: null, p: new V3(), last: new V3(), y: 0, seen: false, sk: null, man: null, ph: 0, spd: 0, cr: 0, item: null, tl: null }; this.avatars.set(id, a); return a;
  },
  // the body of a player: the bones of a person, moved by hand (no physics)
  dress(a, key) {
    if (a.man) { G.scene.remove(a.man.vis.root); a.man.vis.mats.forEach(m => m.dispose()); a.man = null; } a.sk = key;
    const tpl = Avatar.tpl[key] || Avatar.first('male'); if (!tpl) return;
    const P = humanParams(tpl.gender), def = avatarDef(tpl, P), vis = Avatar.buildVis(tpl, def); try { Blood.setup({ vis, avatar: tpl, P }); } catch (e) { /* fine without */ }
    vis.mesh.frustumCulled = false; G.scene.add(vis.root); const bind = {}; for (const n of PART_NAMES) bind[n] = def.parts[n].pos.clone();
    a.man = { vis, def, bind, J: def.joints, Wp: {}, Wq: {} }; vis.root.visible = a.g.visible;
  },
  held(a, id) {
    if (a.item) { G.scene.remove(a.item); a.item = null; } a.tl = id; const t = G.player.tools.find(q => q.id === id); if (!t || id === 'hand') return;
    const hands = t.hands && t.hands.l ? t.hands.l : []; hands.forEach(h => { h._v = h.s.visible; h.s.visible = false; }); const was = t.vm.visible; t.vm.visible = true;
    const m = t.vm.clone(true); hands.forEach(h => { h.s.visible = h._v; }); t.vm.visible = was;
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.traverse(o => { if (o.isMesh) { const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (mt && mt.isMeshPhysicalMaterial && mt.side === THREE.DoubleSide && mt.map) o.visible = false; o.castShadow = true; } });
    const holder = new THREE.Group(); holder.add(m); a.item = holder; G.scene.add(holder);
  },
  moveAvatar(a, rdt) {
    const q = a.pose, same = this.role === 'host' ? (this.remotes.get(a.id) || {}).ready : this.ready, show = !!(q && same && (G.state === 'playing' || G.state === 'paused'));
    a.g.visible = show; if (a.man) a.man.vis.root.visible = show; if (a.item) a.item.visible = show; if (!q || !show) return;
    if (a.sk !== (q.sk || this.skins()[a.id % Math.max(1, this.skins().length)])) this.dress(a, q.sk || this.skins()[a.id % Math.max(1, this.skins().length)]);
    if (a.tl !== q.tl) this.held(a, q.tl);
    const k = 1 - Math.exp(-rdt * 14); if (!a.seen) { a.p.set(q.p[0], q.p[1], q.p[2]); a.last.copy(a.p); a.y = q.y; a.seen = true; }
    a.p.x += (q.p[0] - a.p.x) * k; a.p.y += (q.p[1] - a.p.y) * k; a.p.z += (q.p[2] - a.p.z) * k; a.y += angleWrap(q.y - a.y) * k; a.pi = damp(a.pi || 0, q.pi, 14, rdt);
    const sp = Math.hypot(a.p.x - a.last.x, a.p.z - a.last.z) / Math.max(rdt, 1e-3); a.last.copy(a.p); a.spd = damp(a.spd, Math.min(sp, 9), 8, rdt); a.cr = damp(a.cr, q.c ? 1 : 0, 10, rdt);
    if (a.man) this.pose(a, rdt); else { a.g.position.copy(a.p); }
    a.g.position.set(a.p.x, a.p.y - 0.95 + 2.0 - a.cr * 0.45, a.p.z);
    if (q.f && q.tl === 'flamethrower' && this.role !== 'host') { const d = new V3(0, 0, -1).applyEuler(new THREE.Euler(a.pi, a.y, 0, 'YXZ')), from = a.item ? a.item.position.clone().addScaledVector(d, 0.65) : a.p.clone().add(new V3(0, 0.45, 0)).addScaledVector(d, 0.8); Fire.stream(from, d, rdt); }
  },
  pose(a, rdt) {
    const M = a.man, q = a.pose, R = {}, X = (ang) => new Q4().setFromAxisAngle(_nwX, ang), Y = (ang) => new Q4().setFromAxisAngle(_nwY, ang);
    const k = clamp(a.spd / 2.6, 0, 1), run = clamp((a.spd - 3) / 3, 0, 1); a.ph += rdt * a.spd * 2.0; const pi = a.pi, cr = a.cr;
    for (const [L, o] of [['L', 0], ['R', Math.PI]]) {
      const s = Math.sin(a.ph + o), sw = s * (0.5 + 0.25 * run) * k, kn = Math.max(0, -Math.cos(a.ph + o)) * (0.8 + 0.5 * run) * k;
      R['hip' + L] = X(-sw - cr * 1.25); R['knee' + L] = X(kn + cr * 2.0); R['ankle' + L] = X(-cr * 0.7 - kn * 0.25);
      R['shoulder' + L] = X(sw * 0.8); R['elbow' + L] = X(-0.25 - 0.5 * run * k);
    }
    const tl = q.tl, hold = tl && tl !== 'hand', two = ['rifle', 'shotgun', 'smg', 'minigun', 'sniper', 'crossbow', 'rocket', 'flamethrower'].includes(tl), aimA = -(Math.PI / 2 + pi * 0.9);
    if (hold) { R.shoulderR = Y(0.12).multiply(X(aimA)); R.elbowR = X(two ? -0.25 : -0.12); }
    if (two) { R.shoulderL = Y(-0.6).multiply(X(aimA + 0.12)); R.elbowL = X(-0.7); }
    R.spine1 = X(cr * 0.35 + 0.05 * run); R.spine2 = X(-pi * 0.15); R.neck = X(-pi * 0.55);
    if (q.kk) { R.hipR = X(-1.72); R.kneeR = X(0.06); R.ankleR = X(0.32); R.hipL = X(0.1 - cr * 1.25); R.kneeL = X(0.12 + cr * 2.0); R.spine1 = X(-0.12 + cr * 0.35); } // frozen mid-kick, right leg straight out in front
    // forward kinematics from the pelvis out
    const Qy = new Q4().setFromAxisAngle(_nwY, a.y + Math.PI), floor = a.p.y - 0.95, bp = M.bind.pelvis;
    M.Wq.pelvis = Qy.clone(); M.Wp.pelvis = new V3(bp.x, 0, bp.z).applyQuaternion(Qy).add(new V3(a.p.x, floor + bp.y - cr * 0.42, a.p.z));
    const done = new Set(['pelvis']); let guard = 0;
    while (done.size < PART_NAMES.length && guard++ < 20) for (const j of M.J) {
      if (done.has(j.child) || !done.has(j.parent)) continue; const Pq = M.Wq[j.parent], Pp = M.Wp[j.parent];
      const piv = j.pos.clone().sub(M.bind[j.parent]).applyQuaternion(Pq).add(Pp), Cq = Pq.clone().multiply(R[j.name] || _nwI);
      M.Wq[j.child] = Cq; M.Wp[j.child] = M.bind[j.child].clone().sub(j.pos).applyQuaternion(Cq).add(piv); done.add(j.child);
    }
    PART_NAMES.forEach((n, i) => { const b = M.vis.bones[i]; if (M.Wp[n]) { b.position.copy(M.Wp[n]); b.quaternion.copy(M.Wq[n]); } });
    M.vis.attach.position.copy(M.Wp.head); M.vis.attach.quaternion.copy(M.Wq.head);
    if (a.item) { a.item.position.copy(M.Wp.handR || a.p); a.item.quaternion.setFromEuler(new THREE.Euler(pi, a.y, 0, 'YXZ')); }
  },
  dropAvatar(id) { const a = this.avatars.get(id); if (!a) return; G.scene.remove(a.g); if (a.man) { G.scene.remove(a.man.vis.root); a.man.vis.mats.forEach(m => m.dispose()); } if (a.item) G.scene.remove(a.item); a.sp.material.map.dispose(); a.sp.material.dispose(); this.avatars.delete(id); },
});
const _nwX = new V3(1, 0, 0), _nwY = new V3(0, 1, 0), _nwI = new Q4();

{ // small changes to the first part
  const ini = Net.init; Net.init = function () { const r = ini.apply(this, arguments); this.hook(Wounds, 'blowTrunk', 'Wounds.blowTrunk', { bc: true, block: () => false }); this.hook(Wounds, 'destroy', 'Wounds.destroy', { bc: true, block: () => undefined }); return r; };
  const enc = Net.enc, dec = Net.dec; Net.enc = function (x) { if (x && x === Phys.anchor) return { _A: 1 }; return enc.call(this, x); }; Net.dec = function (x) { if (x && x._A) return Phys.anchor; return dec.call(this, x); };
  const rel = Net.relay; Net.relay = function (d, to) { if (d && d.t === 'pose') { d.sk = this.mySkin(); if (Admin.on && Admin.kick) d.kk = 1; } return rel.call(this, d, to); };
  // admin [I]: the leg out in front, drawn after the camera is placed each frame so it follows you exactly
  const uc = Player.prototype.updateCamera; Player.prototype.updateCamera = function (alpha, rdt) { const r = uc.apply(this, arguments); try { Admin.legFrame(rdt || 0.016); } catch (e) { console.warn('leg', e); } return r; };
  const onr = Net.onRelay; Net.onRelay = function (from, d) { if (d && d.t === 'proj' && this.role === 'guest' && this.ready && from === this.hostId()) { this.proj(d); return; } return onr.call(this, from, d); };
  const beg = Net.began; Net.began = function () { if (this.role === 'guest' && this.waiting) { this.allow++; try { for (const s of G.stickers.slice()) s.remove(); for (const p of G.projectiles.slice()) p.dispose(); } finally { this.allow--; } } return beg.call(this); };
  const pan = Net.panel; Net.panel = function (body) {
    pan.call(this, body); const l = this.skins(); if (!l.length) return; const row = document.createElement('div'); row.className = 'net-skin'; row.innerHTML = '<h4>Your character</h4>'; const box = document.createElement('div'); box.className = 'seg'; row.appendChild(box);
    l.forEach((k, i) => { const t = Avatar.tpl[k], b = document.createElement('button'); b.textContent = (t.gender === 'female' ? 'Woman ' : 'Man ') + (l.filter(q => Avatar.tpl[q].gender === t.gender).indexOf(k) + 1); b.className = k === this.mySkin() ? 'on' : ''; b.onclick = () => { this.skin = k; try { localStorage.setItem('kl-skin', k); } catch (e) { /* private mode */ } box.querySelectorAll('button').forEach(x => x.className = ''); b.className = 'on'; }; box.appendChild(b); });
    const top = body.querySelector('.net-top'); top.parentNode.insertBefore(row, top.nextSibling);
  };
}
