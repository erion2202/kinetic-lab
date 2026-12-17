'use strict';
// ---------------------------------------------------------------------------
// Online play. The lobby server (server/) only passes messages around.
// - host: runs the world as usual. Guests are extra players in it: their
//   tools run here, with the camera set to where they look.
// - guest: shows a copy of the host's world. People and objects follow the
//   host's positions; blood, cuts and sounds are replayed from the host.
// ---------------------------------------------------------------------------
const NET_URL = 'wss://kinetic-lab-b3za.onrender.com/ws';
const NET_HZ = 15, NET_LOCAL = ['flamethrower', 'blade', 'fists', 'bat', 'sledge', 'sword', 'longsword', 'axe'];

// a stand-in for the server inside this browser, for testing (?mock)
class MockSock {
  constructor() { this.key = Math.random().toString(36).slice(2); this.ch = new BroadcastChannel('kl-mock'); this.readyState = 0; this.ch.onmessage = e => { const m = e.data; if (m.to !== this.key) return; if (m.open) { this.readyState = 1; this.onopen && this.onopen(); } else if (m.text) this.onmessage && this.onmessage({ data: m.text }); }; this.ch.postMessage({ to: 'server', from: this.key, open: true }); }
  send(t) { this.ch.postMessage({ to: 'server', from: this.key, text: t }); }
  close() { this.ch.postMessage({ to: 'server', from: this.key, close: true }); this.readyState = 3; this.onclose && this.onclose(); }
}

const Net = {
  role: '', sock: null, id: 0, name: '', players: [], room: null, status: 'Offline',
  remotes: new Map(), avatars: new Map(), ents: new Map(), known: new Map(), moving: new Set(),
  allow: 0, depth: 0, ctx: null, nidC: 0, ready: false, t: 0, statT: 0, poseT: 0, rot: null,
  get guest() { return this.role === 'guest'; },
  hostId() { return this.room ? this.room.host : 0; },
  url() { const q = new URLSearchParams(location.search); if (q.has('mock')) return 'mock'; if (q.get('server')) return q.get('server'); if (/^https?:$/.test(location.protocol) && /onrender\.com$/.test(location.hostname)) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; return NET_URL; },

  // ------------------------------------------------------------ connection
  connect(name) {
    this.name = String(name || '').trim().slice(0, 20); try { localStorage.setItem('kl-name', this.name); } catch (e) { /* private mode */ }
    if (this.sock && this.sock.readyState <= 1) { this.send({ t: 'hello', name: this.name }); return; }
    this.status = 'Connecting... (the free server can take a minute to wake up)'; this.render();
    let s; try { const u = this.url(); s = this.sock = u === 'mock' ? new MockSock() : new WebSocket(u); } catch (e) { this.status = 'Could not connect: ' + e.message; this.render(); return; }
    s.onopen = () => this.send({ t: 'hello', name: this.name });
    s.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } try { this.onMsg(m); } catch (x) { console.error('net', x); } };
    s.onclose = () => { if (this.sock !== s) return; this.sock = null; this.id = 0; this.players = []; if (this.role) { this.endRole(); netToast('Lost the connection to the server'); } this.status = 'Offline'; this.render(); };
    s.onerror = () => { this.status = 'Could not reach the server'; this.render(); };
  },
  disconnect() { const s = this.sock; this.endRole(); this.sock = null; if (s) s.close(); this.id = 0; this.players = []; this.status = 'Offline'; this.render(); },
  send(m) { if (this.sock && this.sock.readyState === 1) this.sock.send(JSON.stringify(m)); },
  relay(d, to) { this.send({ t: 'relay', to: to || 0, d }); },
  bcast(d, except) { if (!except) { this.relay(d); return; } for (const r of this.remotes.values()) if (r !== except) this.relay(d, r.id); },
  guests() { for (const r of this.remotes.values()) if (r.ready) return true; return false; },

  onMsg(m) {
    switch (m.t) {
      case 'welcome': this.id = m.id; this.name = m.name; this.status = 'Online as ' + m.name; this.render(); break;
      case 'list': this.players = m.players; this.render(); break;
      case 'note': netToast(m.text); break;
      case 'invited': this.popup(m.from, m.name); break;
      case 'room': this.onRoom(m); break;
      case 'closed': netToast(m.reason || 'The shared world was closed'); this.endRole(); this.render(); break;
      case 'gone': this.dropRemote(m.id); this.dropAvatar(m.id); break;
      case 'relay': this.onRelay(m.from, m.d); break;
    }
  },
  onRoom(m) {
    if (!m.id) { this.endRole(); this.render(); return; }
    const was = this.role; this.room = m; this.role = m.host === this.id ? 'host' : 'guest';
    const ids = new Set(m.members.map(x => x.id));
    for (const id of [...this.avatars.keys()]) if (!ids.has(id)) this.dropAvatar(id);
    for (const x of m.members) if (x.id !== this.id) this.avatar(x.id, x.name);
    if (this.role === 'host') {
      for (const id of [...this.remotes.keys()]) if (!ids.has(id)) this.dropRemote(id);
      for (const x of m.members) if (x.id !== this.id && !this.remotes.has(x.id)) { this.makeRemote(x.id, x.name); if (G.state === 'playing' || G.state === 'paused') this.relay({ t: 'world', sc: Game.scenario }, x.id); netToast(x.name + ' joined your world'); }
      if (G.state === 'menu') { this.allow++; try { UI.show('panel', false); Game.start('sandbox'); } finally { this.allow--; } }
    } else if (was !== 'guest') { this.ready = false; netToast('Joining ' + (m.members.find(x => x.id === m.host) || {}).name + "'s world..."); }
    this.render(); this.hud();
  },
  // back to playing alone
  endRole() {
    const was = this.role; this.role = ''; this.room = null; this.ready = false;
    for (const id of [...this.remotes.keys()]) this.dropRemote(id); for (const id of [...this.avatars.keys()]) this.dropAvatar(id);
    if (Grabber.active && Grabber.active.remote) Grabber.active = null; this.ents.clear(); this.known.clear(); this.moving.clear();
    if (was === 'guest' && (G.state === 'playing' || G.state === 'paused')) { this.allow++; try { G.timeScale = 1; Game.start(Game.scenario || 'sandbox'); } finally { this.allow--; } }
    this.hud();
  },
  leave() { if (!this.role) return; this.send({ t: 'leave' }); this.endRole(); this.render(); },
  invite(id) { this.send({ t: 'invite', to: id }); },

  onRelay(from, d) {
    if (!d || typeof d.t !== 'string') return;
    if (d.t === 'pose') { const a = this.avatars.get(from); if (a) a.pose = d; const r = this.remotes.get(from); if (r) r.pose = d; return; }
    if (this.role === 'host') { const r = this.remotes.get(from); if (!r) return; if (d.t === 'ev') this.onEv(r, d); else if (d.t === 'ready') { r.ready = true; this.sendFull(r); } return; }
    if (this.role !== 'guest' || from !== this.hostId()) return;
    if (d.t === 'world') { this.loadWorld(d.sc); return; }
    if (!this.ready) return;
    switch (d.t) {
      case 'add': this.addEnt(d); break;
      case 'del': { const e = this.ents.get(d.n); if (e) { this.allow++; try { e.remove(); } finally { this.allow--; } this.ents.delete(d.n); } break; }
      case 'snap': this.applySnap(d); break;
      case 'stat': this.applyStat(d); break;
      case 'rpc': this.replay(d); break;
      case 'say': { const h = this.ents.get(d.h); if (h && !h.removed) { this.allow++; try { netSay(h, d.x, d.p, d.g); } finally { this.allow--; } } break; }
      case 'btn': { const B = G.buttons[d.i]; if (B) { this.allow++; try { pressButton(B); } finally { this.allow--; } } break; }
      case 'grabbed': { const A = Grabber.active; if (!A || !A.remote) break; if (!d.ok) { Grabber.active = null; break; } const b = this.dec(d.b); if (b) { A.body = b; A.human = b.ud && b.ud.type === 'human' ? b.ud.human : null; } break; }
      case 'fired': { const t = G.player.tools.find(q => q.id === d.tool); if (t && t === G.player.tool && !t.muz) break; break; }
      case 'toast': netToast(d.m); break;
      case 'hit': UI.hitmarker(); break;
    }
  },

  // ------------------------------------------------------------ host: the guests' players
  makeRemote(id, name) {
    const P0 = G.player, p = new Player(); G.player = P0; for (const t of p.tools) t.vm.visible = false; this.kin(p.body);
    const r = { id, name, player: p, grab: null, pose: null, ready: false, input: { keys: {}, dx: 0, dy: 0, locked: true } };
    p.body.position.copy(P0.body.position); p.yaw = P0.yaw;
    for (const t of p.tools) if (t.fire) { const f = t.fire; t.fire = function () { const ok = f.apply(this, arguments); if (ok) Net.relay({ t: 'fired', tool: t.id }, id); return ok; }; }
    this.remotes.set(id, r); return r;
  },
  dropRemote(id) {
    const r = this.remotes.get(id); if (!r) return; this.remotes.delete(id);
    if (r.grab) this.as(r, () => Grabber.release(false));
    Phys.remove(r.player.body); for (const t of r.player.tools) { if (t.cancel) try { this.as(r, () => t.cancel()); } catch (e) { /* gone */ } G.vmRoot.remove(t.vm); }
    for (const [n, h] of this.known) if (h instanceof Human && h.held && !Grabber.active) { /* left over hold */ }
  },
  // run fn as if the guest were the player: their camera, their tools, their hold
  as(r, fn) {
    const P0 = G.player, cam = G.camera, cp = cam.position.clone(), cq = cam.quaternion.clone(), A0 = Grabber.active, I0 = G.input, X0 = this.ctx, p = r.player;
    const Pz = this.p0; this.p0 = X0 ? Pz : P0; // p0: your own player, while a guest's turn is being played
    G.player = p; Grabber.active = r.grab; G.input = r.input; this.ctx = r;
    p.eyePos(cam.position); cam.quaternion.setFromEuler(new THREE.Euler(p.pitch, p.yaw, 0, 'YXZ')); cam.updateMatrixWorld();
    try { return fn(); } finally { r.grab = Grabber.active; G.player = P0; Grabber.active = A0; G.input = I0; cam.position.copy(cp); cam.quaternion.copy(cq); cam.updateMatrixWorld(); this.ctx = X0; this.p0 = Pz; }
  },
  posed(r, q, snap) {
    const p = r.player, b = p.body; p.yaw = q.y; p.pitch = q.pi; p.crouch = q.c ? 1 : 0; r.input.keys.KeyR = !!q.r;
    const dx = q.p[0] - b.position.x, dy = q.p[1] - b.position.y, dz = q.p[2] - b.position.z;
    if (snap || dx * dx + dy * dy + dz * dz > 9) { b.position.set(q.p[0], q.p[1], q.p[2]); b.velocity.set(0, 0, 0); if (b.prevP) b.prevP.copy(b.position); } else b.velocity.set(dx * 10, dy * 10, dz * 10);
    const i = p.tools.findIndex(t => t.id === q.tl);
    if (i >= 0 && i !== p.cur) this.as(r, () => { if (Grabber.active) Grabber.release(false); const o = p.tool; if (o.cancel) o.cancel(); else if (o.primaryUp) o.primaryUp(); p.cur = i; });
    if (p.tool.muz) p.tool.aimOn = !!q.a;
  },
  onEv(r, d) {
    if (d.pz) this.posed(r, d.pz, true);
    const ok = () => this.relay({ t: 'grabbed', ok: !!r.grab, b: r.grab ? this.enc(r.grab.body) : null }, r.id);
    this.as(r, () => {
      const t = r.player.tool;
      switch (d.k) {
        case 'down': if (t.primaryDown) t.primaryDown(); break;
        case 'up': if (t.primaryUp) t.primaryUp(); break;
        case 'sec': if (t.secondary) t.secondary(); break;
        case 'grab': Grabber.start(); break;
        case 'rel': Grabber.release(!!d.th); break;
        case 'fh': Grabber.freezeHeld(); break;
        case 'sc': Grabber.scroll(+d.dy || 0); break;
        case 'rot': Grabber.rotate(+d.dx || 0, +d.dy || 0, +d.roll || 0); break;
        case 'frz': { const b = this.dec(d.b); if (b) freezeAim(b, !!d.all); break; }
        case 'spawn': { const it = this.dec(d.it); if (it && it.kind) spawnSelected(this.dec(d.pos), this.dec(d.n), SPAWN_ITEMS.find(s => s.kind === it.kind && s.key === it.key && s.variant === it.variant) || it); break; }
        case 'revive': Game.reviveAll(); break;
        case 'clear': Game.clearAll(); break;
        case 'clearP': Game.clearProps(); break;
        case 'undo': Game.undo(); break;
        case 'slow': Game.setSlowmo(!!d.on); break;
        case 'grav': Game.setGravity(!!d.on); break;
        case 'time': Game.setTimeFrozen(!!d.on); break;
        case 'btn': { const B = G.buttons[d.i]; if (B) pressButton(B); break; }
      }
    });
    if (/^(grab|rel|fh)$/.test(d.k)) ok();
  },
  substep(h) {
    if (this.role !== 'host') return;
    for (const r of this.remotes.values()) if (r.grab) { this.as(r, () => Grabber.physicsStep(h)); if (!r.grab) this.relay({ t: 'grabbed', ok: false }, r.id); }
  },

  // ------------------------------------------------------------ host: what the guests see
  nid(o) { return o.nid || (o.nid = ++this.nidC); },
  announce() {
    for (const h of G.humans) { const n = this.nid(h); if (this.known.has(n)) continue; this.known.set(n, h); this.bcast(this.addMsg(h)); }
    for (const p of G.props) { const n = this.nid(p); if (this.known.has(n)) continue; this.known.set(n, p); this.bcast(this.addMsg(p)); }
    for (const [n, o] of this.known) if (o.removed || (o instanceof Prop && !o.alive)) { this.known.delete(n); this.bcast({ t: 'del', n }); }
  },
  addMsg(o) {
    if (o instanceof Human) return { t: 'add', k: 'h', n: o.nid, s: o.seed, v: o.variant, m: o.mode, nm: o.name, at: this.enc(toT(o.pelvis.position)), y: o.heading };
    return { t: 'add', k: 'p', n: o.nid, s: o.seed, key: o.key, at: this.enc(toT(o.body.position)), q: [o.body.quaternion.x, o.body.quaternion.y, o.body.quaternion.z, o.body.quaternion.w] };
  },
  bodiesOf(o) { return o instanceof Human ? Slice.bodies(o) : [o.body]; },
  snap(full) {
    const H = [], P = [], q = b => { const p = b.position, r = b.quaternion; return [Math.round(p.x * 1000), Math.round(p.y * 1000), Math.round(p.z * 1000), Math.round(r.x * 10000), Math.round(r.y * 10000), Math.round(r.z * 10000), Math.round(r.w * 10000)]; };
    for (const [n, o] of this.known) {
      const l = this.bodiesOf(o), out = [n]; let moved = full;
      for (const b of l) { const v = q(b); if (!moved && (!b._ns || v.some((x, i) => Math.abs(x - b._ns[i]) > 2))) moved = true; out.push(...v); }
      if (!moved) continue; if (!full) for (const b of l) b._ns = q(b);
      (o instanceof Human ? H : P).push(out);
    }
    return { t: 'snap', H, P, f: [G.gravityOn ? 1 : 0, G.timeScale, G.physicsFrozen ? 1 : 0] };
  },
  stat() { const S = []; for (const h of G.humans) if (h.nid && this.known.has(h.nid)) S.push([h.nid, h.state, Math.round(h.vitality), Math.round(h.consciousness), Math.round(h.pain), h.statusText(), PART_NAMES.map(n => Math.round(h.cond[n])), h.fire ? +h.fire.k.toFixed(2) : 0, +(h.char || 0).toFixed(3)]); return { t: 'stat', S }; },
  sendFull(r) { this.announce(); for (const o of this.known.values()) this.relay(this.addMsg(o), r.id); this.relay(this.snap(true), r.id); this.relay(this.stat(), r.id); },

  // ------------------------------------------------------------ guest: the copy of the host's world
  loadWorld(sc) { this.ready = false; this.ents.clear(); this.moving.clear(); this.waiting = true; if (Grabber.active) Grabber.active = null; this.allow++; try { UI.closeOverlay(true); Game.start(sc); } finally { this.allow--; } },
  // the world is built: take away what the scenario made, the host's things come instead
  began() {
    if (this.role === 'host') { this.known.clear(); for (const r of this.remotes.values()) { r.ready = false; if (Phys.world.bodies.indexOf(r.player.body) < 0) Phys.add(r.player.body, true); this.relay({ t: 'world', sc: Game.scenario }, r.id); } this.hud(); return; }
    if (this.role !== 'guest' || !this.waiting) return; this.waiting = false;
    this.allow++; try { Crowd.stop(); Crowd.clear(); Admin.clear(); for (const h of G.humans.slice()) h.remove(); for (const p of G.props.slice()) p.remove(); for (const b of (G.balloons || []).slice()) b.remove(); for (const r of G.ropes.slice()) r.remove(); G.undo.length = 0; } finally { this.allow--; }
    this.ready = true; this.relay({ t: 'ready' }, this.hostId()); this.hud();
  },
  addEnt(d) {
    if (this.ents.has(d.n)) return; const at = this.dec(d.at) || new V3(); let o;
    this.allow++; try {
      if (d.k === 'h') { o = new Human({ position: at, yaw: d.y || 0, mode: d.m, variant: d.v, seed: d.s }); o.name = d.nm || o.name; }
      else if (PROP_DEFS[d.key]) o = new Prop(d.key, toC(at), new CQ(d.q[0], d.q[1], d.q[2], d.q[3]), { seed: d.s, noUndo: true });
    } finally { this.allow--; }
    if (!o) return; o.nid = d.n; this.ents.set(d.n, o); for (const b of this.bodiesOf(o)) this.kin(b);
  },
  kin(b) {
    if (b.type === CANNON.Body.KINEMATIC) return; b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.invMass = 0; b.invInertia.set(0, 0, 0); if (b.invInertiaWorld) b.invInertiaWorld.setZero(); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.allowSleep = false; if (b.wakeUp) b.wakeUp(); b.aabbNeedsUpdate = true;
  },
  applySnap(d) {
    const dt = 1.25 / NET_HZ, k = 1 / (dt * Math.max(0.05, G.timeScale)), now = G.realTime;
    const put = (b, v, i) => {
      this.kin(b); const t = b._nt || (b._nt = { p: new CV3(), q: new CQ(), e: new CV3() }); t.p.set(v[i] / 1000, v[i + 1] / 1000, v[i + 2] / 1000); t.q.set(v[i + 3] / 10000, v[i + 4] / 10000, v[i + 5] / 10000, v[i + 6] / 10000).normalize(); t.until = now + dt;
      const p = b.position, dx = t.p.x - p.x, dy = t.p.y - p.y, dz = t.p.z - p.z;
      if (dx * dx + dy * dy + dz * dz > 4 || !b._seen) { b._seen = true; p.copy(t.p); b.quaternion.copy(t.q); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); if (b.prevP) { b.prevP.copy(p); b.prevQ.copy(b.quaternion); } this.moving.delete(b); return; }
      b.velocity.set(dx * k, dy * k, dz * k); quatError(t.q, b.quaternion, t.e); b.angularVelocity.set(t.e.x * k, t.e.y * k, t.e.z * k); this.moving.add(b);
    };
    for (const l of [d.H, d.P]) for (const e of l) { const o = this.ents.get(e[0]); if (!o || o.removed) continue; const bl = this.bodiesOf(o), n = Math.min(bl.length, (e.length - 1) / 7); for (let i = 0; i < n; i++) put(bl[i], e, 1 + i * 7); }
    const f = d.f; this.allow++; try { if (!!f[0] !== G.gravityOn) Game.setGravity(!!f[0], true); if (f[1] !== G.timeScale) Game.setSlowmo(f[1] < 1, true); } finally { this.allow--; }
  },
  applyStat(d) { for (const s of d.S) { const h = this.ents.get(s[0]); if (!h || h.removed) continue; h.state = s[1]; h.vitality = s[2]; h.consciousness = s[3]; h.pain = s[4]; h.netStatus = s[5]; PART_NAMES.forEach((n, i) => { h.cond[n] = s[6][i]; }); h.fire = s[7] ? { k: s[7], t: 9 } : null; h.char = s[8] || 0; } },

  // ------------------------------------------------------------ every frame
  frame(dt, rdt) {
    this.t += rdt;
    if (this.sock && this.room && G.state === 'playing' && this.t - this.poseT > 1 / NET_HZ) {
      this.poseT = this.t; const P = G.player, b = P.body.position; const q = { t: 'pose', p: [+b.x.toFixed(3), +b.y.toFixed(3), +b.z.toFixed(3)], y: +P.yaw.toFixed(3), pi: +P.pitch.toFixed(3), c: P.crouch > 0.5 ? 1 : 0, tl: P.tool.id, r: G.input.keys.KeyR ? 1 : 0, a: P.tool.aimOn ? 1 : 0, f: P.tool.trigger ? 1 : 0 };
      this.relay(q); if (this.rot) { this.ev('rot', this.rot); this.rot = null; }
    }
    if (this.role === 'host') {
      for (const r of this.remotes.values()) { if (r.pose) { this.posed(r, r.pose); r.pose = null; } if (dt > 0) this.as(r, () => { for (const t of r.player.tools) if (t === r.player.tool) t.update(dt); else t.cool -= dt; }); }
      if (this.guests() && this.t - (this.snapT || 0) > 1 / NET_HZ) { this.snapT = this.t; this.announce(); this.bcast(this.snap(false)); if (this.t - this.statT > 0.25) { this.statT = this.t; this.bcast(this.stat()); } }
    }
    if (this.role === 'guest') for (const b of this.moving) { const t = b._nt; if (!t || G.realTime >= t.until) { if (t) { b.position.copy(t.p); b.quaternion.copy(t.q); } b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); this.moving.delete(b); } }
    for (const a of this.avatars.values()) this.moveAvatar(a, rdt);
  },
  ev(k, o) { const P = G.player, b = P.body.position; this.relay(Object.assign({ t: 'ev', k, pz: { p: [b.x, b.y, b.z], y: P.yaw, pi: P.pitch, c: P.crouch > 0.5 ? 1 : 0, tl: P.tool.id, r: G.input.keys.KeyR ? 1 : 0, a: P.tool.aimOn ? 1 : 0 } }, o || {}), this.hostId()); },

  // ------------------------------------------------------------ other players, as figures
  avatar(id, name) {
    let a = this.avatars.get(id); if (a) return a;
    const col = new THREE.Color().setHSL((id * 0.37) % 1, 0.55, 0.52), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }), g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.86, 4, 12), m); body.position.y = -0.27; const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), m); head.position.y = 0.6;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2, metalness: 0.5 })); visor.position.set(0, 0.62, -0.12);
    for (const o of [body, head, visor]) { o.castShadow = true; g.add(o); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.font = 'bold 34px Segoe UI, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,0.55)'; const w = Math.min(250, x.measureText(name).width + 24); x.fillRect(128 - w / 2, 6, w, 50); x.fillStyle = '#fff'; x.fillText(name, 128, 44);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); sp.scale.set(1.1, 0.275, 1); sp.position.y = 1.0; sp.renderOrder = 10; g.add(sp);
    g.visible = false; G.scene.add(g); a = { id, name, g, pose: null, p: new V3(), y: 0, seen: false }; this.avatars.set(id, a); return a;
  },
  moveAvatar(a, rdt) {
    const q = a.pose, same = this.role === 'host' ? (this.remotes.get(a.id) || {}).ready : this.ready; a.g.visible = !!(q && same && (G.state === 'playing' || G.state === 'paused'));
    if (!q) return; const k = 1 - Math.exp(-rdt * 14); if (!a.seen) { a.p.set(q.p[0], q.p[1], q.p[2]); a.y = q.y; a.seen = true; }
    a.p.x += (q.p[0] - a.p.x) * k; a.p.y += (q.p[1] - a.p.y) * k; a.p.z += (q.p[2] - a.p.z) * k; a.y += angleWrap(q.y - a.y) * k; a.g.position.copy(a.p); a.g.position.y -= q.c ? 0.3 : 0; a.g.rotation.y = a.y;
    if (q.f && q.tl === 'flamethrower' && a.g.visible && this.role !== 'host') { const d = new V3(0, 0, -1).applyEuler(new THREE.Euler(q.pi, a.y, 0, 'YXZ')); Fire.stream(a.p.clone().add(new V3(0, 0.45, 0)).addScaledVector(d, 0.8), d, rdt); }
  },
  dropAvatar(id) { const a = this.avatars.get(id); if (!a) return; G.scene.remove(a.g); a.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.avatars.delete(id); },

  // ------------------------------------------------------------ sending things that happen
  enc(x) {
    if (x === null || x === undefined) return null; const t = typeof x; if (t === 'number') return Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : 0; if (t !== 'object') return t === 'function' ? null : x;
    if (x instanceof Human) return { _h: this.nid(x) }; if (x instanceof Prop) return { _p: this.nid(x) };
    if (x instanceof CANNON.Body) { const u = x.ud || {}; if (u.type === 'human') return { _b: [this.nid(u.human), u.part] }; if (u.type === 'prop') return { _b: [this.nid(u.prop)] }; return null; }
    if (x.isVector3 || x instanceof CV3) return { _v: [this.enc(x.x), this.enc(x.y), this.enc(x.z)] };
    if (x.isQuaternion || x instanceof CQ) return { _q: [x.x, x.y, x.z, x.w] };
    if (Array.isArray(x)) return x.map(v => this.enc(v));
    if (x.constructor === Object) { const o = {}; for (const k in x) o[k] = this.enc(x[k]); return o; }
    return null;
  },
  ent(n) { return this.role === 'host' ? this.known.get(n) : this.ents.get(n); },
  dec(x) {
    if (x === null || typeof x !== 'object') return x; if (Array.isArray(x)) return x.map(v => this.dec(v));
    if (x._v) return new V3(x._v[0], x._v[1], x._v[2]); if (x._q) return new Q4(x._q[0], x._q[1], x._q[2], x._q[3]);
    if (x._h) return this.ent(x._h) || null; if (x._p) return this.ent(x._p) || null;
    if (x._b) { const o = this.ent(x._b[0]); if (!o) return null; if (o instanceof Prop) return o.body; return this.bodiesOf(o).find(b => b.ud && b.ud.part === x._b[1]) || null; }
    const o = {}; for (const k in x) o[k] = this.dec(x[k]); return o;
  },
  F: {},
  // wrap a function: guests do not let it change the world by itself, the host sends it to the guests
  hook(obj, name, key, o) {
    const orig = obj[name]; if (typeof orig !== 'function') return; o = o || {}; const N = this, proto = !!o.proto;
    const w = function (...a) {
      if (N.role === 'guest') { if (!N.allow && o.block) return o.block.apply(this, a); return orig.apply(this, a); }
      if (N.role === 'host' && o.bc && N.depth === 0 && N.guests()) {
        const m = { t: 'rpc', f: key, a: N.enc(a) }; if (proto) m.s = N.enc(this); if (o.wounds && Wounds.cur) m.w = [Wounds.cur.id, Wounds.cur.range];
        N.depth++; let r; try { r = orig.apply(this, a); } finally { N.depth--; } N.bcast(m, o.own ? N.ctx : null); return r;
      }
      return orig.apply(this, a);
    };
    obj[name] = w; this.F[key] = { obj, name, o };
  },
  replay(d) {
    const f = this.F[d.f]; if (!f) return; const a = this.dec(d.a) || [], self = d.s ? this.dec(d.s) : f.obj;
    if (d.s && !self) return; if (a.some((v, i) => v === null && d.a[i] && typeof d.a[i] === 'object')) return; // somebody we do not have
    this.allow++; try { if (d.w) { Wounds.begin(d.w[0]); Wounds.cur.range = d.w[1]; } f.obj[f.name].apply(self, a); if (d.w) Wounds.end(); } catch (e) { console.warn('replay ' + d.f, e); } finally { this.allow--; }
  },

  // ------------------------------------------------------------ set up once
  init() {
    const N = this, G1 = { block: () => undefined }, bc = { bc: true }, bcOwn = { bc: true, own: true };
    // pictures and sounds of hits
    for (const n of ['tracer', 'muzzle']) this.hook(FX, n, 'FX.' + n, bcOwn);
    for (const n of ['puff', 'sparks', 'dust', 'decal']) this.hook(FX, n, 'FX.' + n, bc);
    for (const n of ['shot', 'whoosh', 'slice', 'blade']) this.hook(SFX, n, 'SFX.' + n, bcOwn);
    for (const n of ['impact', 'grunt', 'beep']) this.hook(SFX, n, 'SFX.' + n, bc);
    // what changes bodies: only the host decides, the guests replay it
    this.hook(window, 'explode', 'explode', { bc: true, block: () => undefined });
    this.hook(window, 'applyHit', 'applyHit', { block: () => 'other' });
    this.hook(Blood, 'onHit', 'Blood.onHit', { bc: true, wounds: true, block: () => undefined });
    this.hook(Blood, 'onBlast', 'Blood.onBlast', G1); this.hook(Blood, 'onImpact', 'Blood.onImpact', G1);
    this.hook(Gore, 'destroyHead', 'Gore.destroyHead', { bc: true, block: () => undefined });
    this.hook(Gore, 'onShotgun', 'Gore.onShotgun', { bc: true, block: () => undefined });
    this.hook(Wounds, 'blow', 'Wounds.blow', { bc: true, block: () => undefined });
    this.hook(Slice, 'swing', 'Slice.swing', { bc: true, block: () => ({ cut: false }) });
    this.hook(Human.prototype, 'heal', 'Human.heal', { bc: true, proto: true, block: () => undefined });
    this.hook(Human.prototype, 'onCollide', 'Human.onCollide', G1); this.hook(Prop.prototype, 'onCollide', 'Prop.onCollide', G1);
    for (const n of ['ignite', 'spot', 'splash']) this.hook(Fire, n, 'Fire.' + n, { bc: true, block: () => undefined });
    this.hook(Voice, 'cry', 'Voice.cry', { bc: true, block: () => undefined });
    const st = Human.prototype.statusText; Human.prototype.statusText = function () { return N.guest && this.netStatus ? this.netStatus : st.call(this); };
    // speech
    const say = Talk.say; Talk.say = function (h, cat, o) {
      if (N.guest && !N.allow) return null; const s0 = h && h.speech, r = say.call(this, h, cat, o);
      if (N.role === 'host' && h && h.speech && h.speech !== s0 && N.guests()) N.bcast({ t: 'say', h: N.nid(h), x: h.speech.text, p: h.speech.p, g: r }); return r;
    };
    const press = window.pressButton; window.pressButton = function (B) { if (N.guest && !N.allow) { N.ev('btn', { i: G.buttons.indexOf(B) }); return; } const r = press.apply(this, arguments); if (N.role === 'host' && N.guests()) N.bcast({ t: 'btn', i: G.buttons.indexOf(B) }, N.ctx); return r; };
    // what a guest does goes to the host
    const toast0 = window.toast; window.toast = function (m, k) { if (N.ctx) { N.relay({ t: 'toast', m }, N.ctx.id); return; } return toast0.apply(this, arguments); }; netToast = m => toast0(m);
    const hm = UI.hitmarker; UI.hitmarker = function () { if (N.ctx) { N.relay({ t: 'hit' }, N.ctx.id); return; } return hm.apply(this, arguments); };
    for (const t of G.player.tools) for (const [fn, k] of [['primaryDown', 'down'], ['primaryUp', 'up'], ['secondary', 'sec']]) {
      const f = t[fn]; if (typeof f !== 'function') continue; const local = !!t.muz || NET_LOCAL.includes(t.id);
      t[fn] = function () { if (N.guest && N.ready && G.player.tools.includes(this)) { N.ev(k); if (!local) return; } return f.apply(this, arguments); };
    }
    const GB = Grabber, gs = GB.start, gr = GB.release, gf = GB.freezeHeld, gsc = GB.scroll, gro = GB.rotate, gp = GB.physicsStep;
    GB.start = function () { if (N.guest && !N.ctx) { if (this.active || !N.ready) return; N.ev('grab'); this.active = { remote: true, body: { ud: {}, frozen: false }, human: null }; return; } return gs.apply(this, arguments); };
    GB.release = function (th) { if (this.active && this.active.remote) { this.active = null; N.ev('rel', { th: th ? 1 : 0 }); return; } return gr.apply(this, arguments); };
    GB.freezeHeld = function () { if (this.active && this.active.remote) { this.active = null; N.ev('fh'); return; } return gf.apply(this, arguments); };
    GB.scroll = function (dy) { if (this.active && this.active.remote) { if (this.turning()) { N.rot = N.rot || { dx: 0, dy: 0, roll: 0 }; N.rot.roll += dy * 0.0016; } else N.ev('sc', { dy }); return; } return gsc.apply(this, arguments); };
    GB.rotate = function (dx, dy, roll) { if (this.active && this.active.remote) { const q = N.rot = N.rot || { dx: 0, dy: 0, roll: 0 }; q.dx += dx; q.dy += dy; q.roll += roll || 0; return; } return gro.apply(this, arguments); };
    GB.physicsStep = function (h) { if (this.active && this.active.remote) return; return gp.apply(this, arguments); };
    const fa = window.freezeAim; window.freezeAim = function (b, all) { if (N.guest && !N.allow) { const e = b && N.enc(b); if (e) N.ev('frz', { b: e, all: all ? 1 : 0 }); else netToast('Aim at a person or an object'); return; } return fa.apply(this, arguments); };
    const ss = window.spawnSelected; window.spawnSelected = function (pos, n, item) { if (N.guest && !N.allow) { N.ev('spawn', { pos: N.enc(pos), n: N.enc(n), it: N.enc(Object.assign({}, item, { make: undefined, icon: undefined })) }); return; } return ss.apply(this, arguments); };
    for (const [fn, k] of [['reviveAll', 'revive'], ['clearAll', 'clear'], ['clearProps', 'clearP'], ['undo', 'undo']]) { const f = Game[fn]; Game[fn] = function () { if (N.guest && !N.allow) { N.ev(k); return; } return f.apply(this, arguments); }; }
    for (const [fn, k] of [['setSlowmo', 'slow'], ['setGravity', 'grav'], ['setTimeFrozen', 'time']]) { const f = Game[fn]; Game[fn] = function (on, silent) { if (N.guest && !N.allow && !silent) { N.ev(k, { on: on ? 1 : 0 }); return; } return f.apply(this, arguments); }; }
    const gst = Game.start; Game.start = function (id) { if (N.guest && !N.allow) { netToast('Only the host can change the world'); UI.resume(); return; } return gst.apply(this, arguments); };
    const gb = Game.begin; Game.begin = function () { const r = gb.apply(this, arguments); N.began(); return r; };
    const gm = Game.toMenu; Game.toMenu = function () { if (N.role) N.leave(); return gm.apply(this, arguments); };
    const ak = Admin.key, ap = Admin.pick; Admin.key = function (c) { return N.guest ? false : ak.apply(this, arguments); }; Admin.pick = function () { return N.guest ? false : ap.apply(this, arguments); };
    const ce = Cars.enter; Cars.enter = function () { if (N.role) { netToast('Driving is not available online yet'); return; } return ce.apply(this, arguments); };
    const oc = UI.openCtx; UI.openCtx = function () { if (N.guest) { netToast('Only the host can use the action menu'); return; } return oc.apply(this, arguments); };
    // menu: single player or online
    const first = document.querySelector('#mainMenu [data-act="play"]'); if (first) first.innerHTML = '<span>Single Player</span><small>Play alone in the open laboratory</small>';
    const add = (sel, html) => { const nav = document.querySelector(sel); if (!nav) return; const b = document.createElement('button'); b.innerHTML = html; b.addEventListener('click', () => { SFX.init(); SFX.click(900); UI.openPanel('online', sel.startsWith('#main') ? 'menu' : 'pause'); }); const at = nav.querySelector('[data-act="play"], [data-act="resume"]'); nav.insertBefore(b, at ? at.nextSibling : null); };
    add('#mainMenu .menu-nav', '<span>Play Online</span><small>See who is online, invite them and play together</small>'); add('#pauseMenu .menu-nav', '<span>Online</span>');
    const op = UI.openPanel; UI.openPanel = function (kind, from) { if (kind !== 'online') return op.apply(this, arguments); this.panelReturn = from; this.show(from === 'menu' ? 'mainMenu' : 'pauseMenu', false); $('panelTitle').textContent = 'Play Online'; N.panel($('panelBody')); this.show('panel'); };
    const pop = document.createElement('div'); pop.id = 'netPop'; document.body.appendChild(pop);
    const hud = document.createElement('div'); hud.id = 'netHud'; $('hud').appendChild(hud);
  },

  // ------------------------------------------------------------ screens
  panel(body) {
    let nm = ''; try { nm = localStorage.getItem('kl-name') || ''; } catch (e) { /* private mode */ }
    body.innerHTML = '<div class="net"><div class="net-top"><label>Your name <input id="netName" maxlength="20" placeholder="Pick a name"></label><button class="btn" id="netGo"></button></div><div id="netStatus" class="net-status"></div><h4>Your world</h4><div id="netRoom"></div><h4>Players online</h4><div id="netList"></div><p class="net-tip">Invite someone and they get a message to join. The one who invites is the host: their computer runs the world, so the host should have the faster computer. Up to 4 players in one world.</p></div>';
    const inp = $('netName'); inp.value = this.name || nm; inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('netGo').click(); });
    $('netGo').addEventListener('click', () => { if (this.id && this.sock) { this.disconnect(); return; } const v = inp.value.trim(); if (!v) { inp.focus(); netToast('Type a name first'); return; } this.connect(v); });
    this.render();
  },
  render() {
    const st = $('netStatus'); if (!st) return; st.textContent = this.status; const go = $('netGo'); if (go) go.textContent = this.id && this.sock ? 'Go offline' : 'Go online';
    const rm = $('netRoom'), ls = $('netList'), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    if (!this.room) rm.innerHTML = '<div class="net-empty">' + (this.id ? 'Just you. Invite someone below.' : 'Go online to play with others.') + '</div>';
    else { rm.innerHTML = this.room.members.map(m => '<div class="net-p"><b>' + esc(m.name) + '</b>' + (m.id === this.room.host ? ' <i>host</i>' : '') + (m.id === this.id ? ' <i>you</i>' : '') + '</div>').join('') + '<button class="btn" id="netLeave">Leave this world</button>'; $('netLeave').onclick = () => this.leave(); }
    const others = this.players.filter(p => p.id !== this.id);
    ls.innerHTML = !this.id ? '' : others.length ? '' : '<div class="net-empty">Nobody else is online right now.</div>';
    for (const p of others) {
      const row = document.createElement('div'), mine = this.room && this.room.members.some(m => m.id === p.id); row.className = 'net-p';
      row.innerHTML = '<b>' + esc(p.name) + '</b> <span>' + (mine ? 'in your world' : p.room ? (p.host ? 'hosting a world (' + p.n + ')' : 'playing with others') : 'free') + '</span>';
      if (!mine && this.role !== 'guest') { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Invite'; b.onclick = () => { this.invite(p.id); b.disabled = true; b.textContent = 'Invited'; }; row.appendChild(b); }
      ls.appendChild(row);
    }
  },
  popup(from, name) {
    const el = $('netPop'), esc = String(name).replace(/[&<>"]/g, ''); el.innerHTML = '<div><b>' + esc + '</b> invites you to play together</div><button class="btn" data-a="1">Join</button><button class="btn" data-a="0">No thanks</button>'; el.classList.add('show');
    const wasLocked = G.input.locked; if (wasLocked) UI.unlock(); clearTimeout(this._popT);
    const done = yes => { el.classList.remove('show'); clearTimeout(this._popT); this.send({ t: yes ? 'accept' : 'decline', from }); if (G.state === 'playing' && !UI.overlay && (wasLocked || yes)) UI.lock(); };
    el.querySelector('[data-a="1"]').onclick = () => done(true); el.querySelector('[data-a="0"]').onclick = () => done(false); this._popT = setTimeout(() => done(false), 30000);
  },
  hud() { const el = $('netHud'); if (!el) return; if (!this.room) { el.textContent = ''; return; } const n = this.room.members.length; el.textContent = this.role === 'host' ? 'ONLINE · you are the host · ' + n + ' players' : 'ONLINE · in ' + ((this.room.members.find(m => m.id === this.room.host) || {}).name || '?') + "'s world"; },
};

// a guest hears and sees what somebody says in the host's world
function netSay(h, text, p, g) {
  const now = G.time, c0 = Voice.get(h, text), T = c0 ? Voice.play(h, c0, p >= 4 ? 1.7 : p >= 2 ? 1.5 : 1.25) : 0, dur = T ? Math.max(1.1, T * G.timeScale + 0.35) : 1 + text.length * 0.062;
  h.speech = { text, until: now + dur, t0: now, dur, p, cat: '' }; h.saidT = now + dur; if (!Talk.on.includes(h)) Talk.on.push(h); if (h.expr && g) h.expr.gesture(g, dur + 0.6, {});
}
let netToast = (m) => toast(m);
