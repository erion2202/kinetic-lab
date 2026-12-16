'use strict';
// ---------------------------------------------------------------------------
// Building and keeping what you build
// - Toolgun modes WELD, HINGE and WHEEL: join two things solidly, join them on
//   a turning axis, or put a driven wheel on something. [U] runs the wheels
//   forward, backward or stops them.
// - Scenes: save what is in the world (people, things, ropes, balloons, welds,
//   hinges, wheels) into one of four slots and load it again later.
//   Pause menu > Scenes. Kept in this browser (localStorage).
// ---------------------------------------------------------------------------
const Build = {
  joints: [], first: null, drive: 0,

  // the toolgun calls this for the modes weld, hinge and wheel
  use(mode, hit) {
    if (!hit) return;
    const b = this.usable(hit.body); if (!b) { toast('That cannot be built on'); return; }
    if (mode === 'wheel') { this.wheel(b, hit.point, hit.normal); return; }
    if (!this.first || this.first.mode !== mode || this.first.body.removed) {
      this.first = { mode, body: b, point: hit.point.clone(), normal: hit.normal.clone() };
      FX.ring(hit.point, hit.normal, 0.18, 0.35, [0.4, 2.4, 2]); toast(mode === 'weld' ? 'Weld: now click the second thing' : 'Hinge: now click what it turns on (the axis is the first surface)'); return;
    }
    const f = this.first; this.first = null;
    if (f.body === b) { toast('Pick two different things'); return; }
    if (mode === 'weld' && (f.body === Phys.anchor || b === Phys.anchor)) { const o = f.body === Phys.anchor ? b : f.body; setFrozen(o, true); FX.ring(hit.point, hit.normal, 0.25, 0.35, [2.4, 2, 0.6]); toast('Welded to the building'); pushUndo('Weld', () => setFrozen(o, false)); return; }
    if (mode === 'weld') this.make({ k: 'weld', a: f.body, b, pa: this.local(f.body, f.point), pb: this.local(b, f.point) });
    else this.make({ k: 'hinge', a: f.body, b, pa: this.local(f.body, f.point), pb: this.local(b, f.point), xa: this.localDir(f.body, f.normal), xb: this.localDir(b, f.normal) });
    FX.ring(hit.point, hit.normal, 0.25, 0.35, [2.4, 2, 0.6]); SFX.click(1600);
  },
  // the building itself counts as the world anchor
  usable(body) {
    if (!body || body.removed) return null; const ud = body.ud || {};
    if (ud.type === 'prop' || ud.type === 'human' || ud.type === 'balloon') return body;
    if (body.type === CANNON.Body.STATIC || ud.type === 'static' || ud.type === 'env') return Phys.anchor;
    return body.mass > 0 ? body : Phys.anchor;
  },
  local(body, p) { const l = body.pointToLocalFrame(toC(p)); return new V3(l.x, l.y, l.z); },
  localDir(body, d) { const l = body.vectorToLocalFrame(toC(d)); return new V3(l.x, l.y, l.z).normalize(); },
  make(j) {
    let c;
    if (j.k === 'weld') {
      c = new CANNON.LockConstraint(j.a, j.b, { maxForce: 1e6 });
    } else {
      c = new CANNON.HingeConstraint(j.a, j.b, { pivotA: toC(j.pa), pivotB: toC(j.pb), axisA: toC(j.xa), axisB: toC(j.xb), maxForce: 1e6 });
      if (j.k === 'wheel') { c.enableMotor(); c.motorEquation.maxForce = 140; c.setMotorSpeed(0); }
    }
    c.collideConnected = false; Phys.addConstraint(c); j.c = c; this.joints.push(j);
    for (const b of [j.a, j.b]) if (b.wakeUp) b.wakeUp();
    if (!this.loading) pushUndo(j.k === 'weld' ? 'Weld' : j.k === 'hinge' ? 'Hinge' : 'Wheel', () => this.drop(j));
    if (!this.loading) toast(j.k === 'weld' ? 'Welded' : j.k === 'hinge' ? 'Hinged' : 'Wheel on  ·  [U] drive');
    return j;
  },
  drop(j) {
    Phys.removeConstraint(j.c); const i = this.joints.indexOf(j); if (i >= 0) this.joints.splice(i, 1);
    if (j.k === 'wheel' && j.wheel && j.wheel.alive) j.wheel.remove();
  },
  // a tyre on the surface clicked, turning about the surface normal
  wheel(b, p, n) {
    const c = p.clone().addScaledVector(n, 0.13), q = new Q4().setFromUnitVectors(new V3(0, 0, 1), n);
    const w = new Prop('tire', toC(c), new CQ(q.x, q.y, q.z, q.w), { noUndo: true });
    this.make({ k: 'wheel', a: w.body, b, pa: new V3(0, 0, 0), pb: this.local(b, c), xa: new V3(0, 0, 1), xb: this.localDir(b, n), wheel: w });
  },
  // [U]: forward, backward, stop
  toggleDrive() {
    const wheels = this.joints.filter(j => j.k === 'wheel'); if (!wheels.length) { toast('No wheels yet: Toolgun mode WHEEL'); return; }
    this.drive = this.drive === 0 ? 1 : this.drive === 1 ? -1 : 0;
    toast(this.drive === 0 ? 'Wheels stopped' : this.drive > 0 ? 'Wheels forward' : 'Wheels backward'); SFX.click(this.drive ? 1500 : 800);
  },
  update() {
    for (let i = this.joints.length - 1; i >= 0; i--) { const j = this.joints[i]; if (j.a.removed || j.b.removed || Phys.world.constraints.indexOf(j.c) < 0) { this.joints.splice(i, 1); continue; } if (j.k === 'wheel') { j.c.setMotorSpeed(this.drive * 9 * this.side(j)); if (this.drive) { j.a.wakeUp(); j.b.wakeUp(); } } }
  },
  // wheels on opposite sides point their axles opposite ways; this makes them all roll the same way
  side(j) { const x = j.xb; if (!x) return 1; const ax = Math.abs(x.x), ay = Math.abs(x.y), az = Math.abs(x.z); return (ax >= ay && ax >= az ? x.x : ay >= az ? x.y : x.z) < 0 ? -1 : 1; },
  clear() { for (const j of this.joints.slice()) this.drop(j); this.joints.length = 0; this.first = null; this.drive = 0; },
};

const Scenes = {
  slots: 4,
  key(i) { return 'kl-scene-' + i; },
  read(i) { try { return JSON.parse(localStorage.getItem(this.key(i)) || 'null'); } catch (e) { return null; } },

  // ------------------------------------------------------------ saving
  save(i) {
    if (Net.guest) { toast('Only the host can save the shared world', 'warn'); return; }
    const hs = G.humans.filter(h => !h.removed), ps = G.props.filter(p => p.alive && p.key !== 'punchBag' && !Build.joints.some(j => j.wheel === p));
    const ref = body => {
      if (!body) return null; if (body === Phys.anchor) return { A: 1 };
      const ud = body.ud || {};
      if (ud.type === 'prop') { const k = ps.indexOf(ud.prop); return k >= 0 ? { p: k } : null; }
      if (ud.type === 'human') { const k = hs.indexOf(ud.human); return k >= 0 ? { h: k, part: ud.part } : null; }
      return null;
    };
    const v3 = v => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)], q4 = q => [+q.x.toFixed(5), +q.y.toFixed(5), +q.z.toFixed(5), +q.w.toFixed(5)];
    const d = { v: 1, sc: Game.scenario, at: Date.now(), me: { p: v3(G.player.body.position), y: +G.player.yaw.toFixed(3) }, humans: [], props: [], ropes: [], balloons: [], joints: [] };
    for (const h of hs) d.humans.push({ v: h.variant, m: h.mode, s: h.seed, nm: h.name, p: v3(h.pelvis.position), y: +(h.heading || 0).toFixed(3), fr: h.parts && Object.values(h.parts).some(q => q.body && q.body.frozen) ? 1 : 0 });
    for (const p of ps) d.props.push({ k: p.key, s: p.seed, p: v3(p.body.position), q: q4(p.body.quaternion), fr: p.body.frozen ? 1 : 0 });
    for (const r of G.ropes) { const n = r._net; if (!n || r._bal) continue; const a = ref(n.a), b = ref(n.b); if (!a || !b || (a.A && b.p !== undefined && ps[b.p].key === 'punchBag')) continue; d.ropes.push({ a, la: v3(n.la), b, lb: v3(n.lb), len: +n.len.toFixed(3), o: n.o }); }
    for (const bl of G.balloons || []) { const n = bl._net; if (!n) continue; const a = ref(n.att); if (!a) continue; d.balloons.push({ a, pt: v3(n.pt) }); }
    for (const j of Build.joints) {
      if (j.k === 'wheel') { const b = ref(j.b); if (b) d.joints.push({ k: 'wheel', b, p: v3(j.wheel.body.position), q: q4(j.wheel.body.quaternion), pb: v3(j.pb), xb: v3(j.xb) }); continue; }
      const a = ref(j.a), b = ref(j.b); if (!a || !b) continue; d.joints.push({ k: j.k, a, b, pa: v3(j.pa), pb: v3(j.pb), xa: j.xa ? v3(j.xa) : null, xb: j.xb ? v3(j.xb) : null });
    }
    try { localStorage.setItem(this.key(i), JSON.stringify(d)); } catch (e) { toast('Could not save: the browser storage is full', 'warn'); return; }
    toast(`Saved to slot ${i}: ${d.humans.length} people, ${d.props.length} things`); SFX.click(1500);
  },

  // ------------------------------------------------------------ loading
  async load(i) {
    if (Net.guest) { toast('Only the host can load a scene', 'warn'); return; }
    const d = this.read(i); if (!d) { toast('Slot ' + i + ' is empty'); return; }
    if (Game.scenario !== d.sc || G.state === 'menu') { Game.start(d.sc); for (let k = 0; k < 600 && G.state !== 'playing'; k++) await new Promise(r => setTimeout(r, 50)); }
    Game.clearAll(); Build.clear(); Build.loading = true;
    try {
      const hs = d.humans.map(h => { const o = new Human({ position: new V3(h.p[0], h.p[1], h.p[2]), yaw: h.y, mode: h.m, variant: h.v, seed: h.s }); if (h.nm) o.name = h.nm; return o; });
      const ps = d.props.map(p => PROP_DEFS[p.k] ? new Prop(p.k, new CV3(p.p[0], p.p[1], p.p[2]), new CQ(p.q[0], p.q[1], p.q[2], p.q[3]), { seed: p.s, noUndo: true }) : null);
      const body = r => { if (!r) return null; if (r.A) return Phys.anchor; if (r.p !== undefined) return ps[r.p] ? ps[r.p].body : null; if (r.h !== undefined) { const h = hs[r.h]; return h && h.parts[r.part] ? h.parts[r.part].body : null; } return null; };
      const V = a => new V3(a[0], a[1], a[2]);
      d.props.forEach((p, k) => { if (p.fr && ps[k]) setFrozen(ps[k].body, true); });
      d.humans.forEach((h, k) => { if (h.fr && hs[k]) for (const q of Object.values(hs[k].parts)) if (q.body) setFrozen(q.body, true); });
      for (const j of d.joints) {
        if (j.k === 'wheel') { const b = body(j.b); if (!b) continue; const w = new Prop('tire', new CV3(j.p[0], j.p[1], j.p[2]), new CQ(j.q[0], j.q[1], j.q[2], j.q[3]), { noUndo: true }); Build.make({ k: 'wheel', a: w.body, b, pa: new V3(0, 0, 0), pb: V(j.pb), xa: new V3(0, 0, 1), xb: V(j.xb), wheel: w }); continue; }
        const a = body(j.a), b = body(j.b); if (!a || !b) continue;
        Build.make({ k: j.k, a, b, pa: V(j.pa), pb: V(j.pb), xa: j.xa ? V(j.xa) : null, xb: j.xb ? V(j.xb) : null });
      }
      for (const r of d.ropes) { const a = body(r.a), b = body(r.b); if (a && b) new Rope(a, V(r.la), b, V(r.lb), r.len, r.o || {}); }
      for (const bl of d.balloons) { const a = body(bl.a); if (a) new Balloon(a, V(bl.pt)); }
    } finally { Build.loading = false; }
    if (d.me) G.player.spawnAt(new V3(d.me.p[0], d.me.p[1] - 0.95, d.me.p[2]), d.me.y);
    toast(`Loaded slot ${i}: ${d.humans.length} people, ${d.props.length} things`); SFX.whoosh(null, 0.5, 0.4);
  },
  remove(i) { try { localStorage.removeItem(this.key(i)); } catch (e) { /* nothing kept */ } toast('Slot ' + i + ' emptied'); },

  // ------------------------------------------------------------ the panel (pause menu > Scenes)
  panel(body) {
    const row = i => {
      const d = this.read(i), when = d ? new Date(d.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '', w = d ? ((SCENARIOS[d.sc] || {}).name || d.sc) : '';
      return `<div class="scn-row"><div class="scn-info"><b>Slot ${i}</b><small>${d ? `${w}  ·  ${d.humans.length} people, ${d.props.length} things  ·  ${when}` : 'empty'}</small></div><button class="btn" data-s="${i}">Save here</button><button class="btn" data-l="${i}" ${d ? '' : 'disabled'}>Load</button><button class="btn" data-x="${i}" ${d ? '' : 'disabled'}>Delete</button></div>`;
    };
    body.innerHTML = '<div class="scn">' + Array.from({ length: this.slots }, (_, k) => row(k + 1)).join('') + '<p class="net-tip">Saves the people, things, ropes, balloons, welds, hinges and wheels in this world, and where you stand. People come back standing; wounds and cuts are not kept.</p></div>';
    body.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.s; if (this.read(i) && !confirm('Slot ' + i + ' has a scene. Save over it?')) return; this.save(i); this.panel(body); }));
    body.querySelectorAll('[data-l]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.l; UI.resume(); this.load(i); }));
    body.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => { const i = +b.dataset.x; if (!confirm('Delete the scene in slot ' + i + '?')) return; this.remove(i); this.panel(body); }));
  },
};

{ // hooks: the pause menu button, the panel, [U], clearing, and the per-frame motor update
  const nav = document.querySelector('#pauseMenu .menu-nav');
  if (nav) { const b = document.createElement('button'); b.innerHTML = '<span>Scenes</span>'; b.addEventListener('click', () => { SFX.init(); SFX.click(900); UI.openPanel('scenes', 'pause'); }); const at = nav.querySelector('[data-act="resume"]'); nav.insertBefore(b, at ? at.nextSibling : null); }
  const op = UI.openPanel; UI.openPanel = function (kind, from) { if (kind !== 'scenes') return op.apply(this, arguments); this.panelReturn = from; this.show(from === 'menu' ? 'mainMenu' : 'pauseMenu', false); $('panelTitle').textContent = 'Scenes'; Scenes.panel($('panelBody')); this.show('panel'); };
  window.addEventListener('keydown', e => { if (e.code === 'KeyU' && !e.repeat && G.state === 'playing' && !UI.overlay) Build.toggleDrive(); });
  const ca = Game.clearAll; Game.clearAll = function () { Build.clear(); return ca.apply(this, arguments); };
  const fr = Game.frame; Game.frame = function (now) { if (G.state === 'playing' || G.state === 'paused') Build.update(); return fr.apply(this, arguments); };
}
