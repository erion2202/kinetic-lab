'use strict';
// ---------------------------------------------------------------------------
// Skeleton and organs inside every person (built from their own body sizes)
// - [J] X-ray: the skin goes see-through and the bones and organs show
// - torn or cut through the trunk: the organs come out as loose objects
// - where a bullet goes in the chest or belly matters: heart, lungs, spine
// ---------------------------------------------------------------------------
const AN_MAT = {};
function anMats() {
  if (AN_MAT.bone) return AN_MAT; const m = (c, r, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: e || 0x000000 });
  Object.assign(AN_MAT, { boneV: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), organV: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.85, clearcoatRoughness: 0.18, sheen: 0.3, sheenColor: new THREE.Color(0.9, 0.5, 0.5) }), bone: m(0xe2d5bb, 0.55), lung: m(0xc9707a, 0.6), heart: m(0x7c1612, 0.4, 0x1a0000), liver: m(0x5c1a12, 0.35), stomach: m(0xc8877c, 0.5), gut: m(0xd0948a, 0.45), kidney: m(0x6e2018, 0.4) });
  return AN_MAT;
}
// organs in the space of their body part (person faces +Z, left is +X); r: half sizes, for hits too
function anOrgans(def) {
  const c = def.parts.chest.shapes[0].h, a = def.parts.abdomen.shapes[0].h;
  return {
    chest: [{ k: 'lung', at: [c[0] * 0.42, 0.015, -0.01], r: [c[0] * 0.33, c[1] * 0.68, c[2] * 0.58] }, { k: 'lung', at: [-c[0] * 0.42, 0.015, -0.01], r: [c[0] * 0.33, c[1] * 0.68, c[2] * 0.58] }, { k: 'heart', at: [c[0] * 0.12, -c[1] * 0.25, c[2] * 0.28], r: [0.045, 0.055, 0.042] }],
    abdomen: [{ k: 'liver', at: [-a[0] * 0.35, a[1] * 0.55, a[2] * 0.15], r: [a[0] * 0.55, a[1] * 0.42, a[2] * 0.6] }, { k: 'stomach', at: [a[0] * 0.38, a[1] * 0.45, a[2] * 0.25], r: [a[0] * 0.32, a[1] * 0.4, a[2] * 0.4] }, { k: 'gut', at: [0, -a[1] * 0.35, a[2] * 0.25], r: [a[0] * 0.7, a[1] * 0.55, a[2] * 0.55] }, { k: 'kidney', at: [a[0] * 0.45, a[1] * 0.15, -a[2] * 0.6], r: [0.025, 0.04, 0.02] }, { k: 'kidney', at: [-a[0] * 0.45, a[1] * 0.15, -a[2] * 0.6], r: [0.025, 0.04, 0.02] }],
  };
}
const _anUp = new V3(0, 1, 0);
const Anatomy = {
  xray: false,
  // ------------------------------------------------------------ the 3D bones and organs, hung on the body's bones
  build(h) {
    if (h.anat || !h.vis || h.isDummy) return h.anat; const M = anMats(), geo = anBuildBody(h), groups = {};
    for (const [part, g] of Object.entries(geo)) { const grp = new THREE.Group(); if (g.bone) grp.add(new THREE.Mesh(g.bone, M.boneV)); if (g.organ) grp.add(new THREE.Mesh(g.organ, M.organV)); grp.traverse(o => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 1; o.frustumCulled = false; } }); groups[part] = grp; const b = h.vis.bones[BI[part]]; if (b) b.add(grp); }
    h.anat = { groups, organs: anOrgans(h.def) }; this.show(h, this.xray); return h.anat;
  },  queue: [],
  show(h, on) {
    if (!h.vis || h.isDummy) return; if (on && !h.anat) { if (!this.queue.includes(h)) this.queue.push(h); } if (h.anat) for (const g of Object.values(h.anat.groups)) g.visible = on;
    for (const m of h.vis.mats || []) { if (on) { if (!m.userData.xr) m.userData.xr = { t: m.transparent, o: m.opacity, d: m.depthWrite }; m.transparent = true; m.opacity = 0.16; m.depthWrite = false; } else if (m.userData.xr) { const x = m.userData.xr; m.transparent = x.t; m.opacity = x.o; m.depthWrite = x.d; m.userData.xr = null; } m.needsUpdate = true; }
    h.vis.mesh.renderOrder = on ? 2 : 0;
  },
  toggle() { this.xray = !this.xray; for (const h of G.humans) this.show(h, this.xray); toast(this.xray ? 'X-ray on: bones and organs [J]' : 'X-ray off'); SFX.click(this.xray ? 1200 : 700); },

  // ------------------------------------------------------------ organs that fall out
  spill(h, at, dir, which) {
    if (Net.guest || !Gore.enabled || h.isDummy) return; const n = (h._spilt = h._spilt || {}); const keys = which === 'chest' ? ['organLung', 'organLung', 'organHeart'] : ['organLiver', 'organStomach'];
    for (const k of keys) { if (n[k] >= (k === 'organGut' || k === 'organLung' ? 2 : 1)) continue; n[k] = (n[k] || 0) + 1; const p = spawnProp(k, at.clone().add(new V3(rand(-0.08, 0.08), rand(-0.05, 0.08), rand(-0.08, 0.08))), rand(0, 6.28), { noUndo: true }); const v = FX.randDir(new V3(dir.x, 0.5, dir.z), 0.8, new V3()).multiplyScalar(rand(0.5, 2.5)); p.body.velocity.set(v.x, v.y, v.z); p.body.angularVelocity.set(rand(-4, 4), rand(-4, 4), rand(-4, 4)); }
    Blood.spray(at, new V3(0, 1, 0), dir, Math.round(20 * Blood.amt), 1.2, false);
  },

  // ------------------------------------------------------------ which organ a shot went through
  // follow the bullet's path into the body: the first organ (or the spine) on the way
  organAt(h, part, point, dir) {
    const O = (h.anat && h.anat.organs) || anOrgans(h.def), l = O[part]; if (!l) return null; const b = h.parts[part] && h.parts[part].body; if (!b) return null; const sh = h.def.parts[part].shapes[0].h, d = dir || new V3();
    for (let t = 0; t < 0.32; t += 0.012) {
      const q = b.pointToLocalFrame(toC(point.clone().addScaledVector(d, t))); if (t > 0.03 && (Math.abs(q.x) > sh[0] * 1.1 || Math.abs(q.y) > sh[1] * 1.2 || Math.abs(q.z) > sh[2] * 1.15)) break;
      if (Math.abs(q.x) < 0.035 && q.z < -sh[2] * 0.4 && q.z > -sh[2] * 1.1) return 'spine';
      for (const o of l) { const dx = (q.x - o.at[0]) / o.r[0], dy = (q.y - o.at[1]) / o.r[1], dz = (q.z - o.at[2]) / o.r[2]; if (dx * dx + dy * dy + dz * dz < 1) return o.k; }
    }
    return null;
  },
  organHit(h, part, point, kind, dir) {
    if (Net.guest || h.isDummy || !h.blood) return; const k = this.organAt(h, part, point, dir); if (!k) return; const now = G.time;
    if (k === 'heart' && !h.heartT) { h.heartT = now; h.organNote = 'Shot through the heart'; }
    else if (k === 'lung' && !h.lungT) { h.lungT = now; h.organNote = h.organNote || 'Lung punctured - coughing blood'; }
    else if (k === 'spine' && !h.spineHit) { h.spineHit = true; h.organNote = 'Spine hit - legs paralysed'; for (const n of ['thighL', 'thighR', 'shinL', 'shinR']) h.cond[n] = Math.min(h.cond[n], 4); if (h.state === 'active' || h.state === 'getup') h.fall(); }
    else if (k === 'liver') h.damage('abdomen', 12, kind);
  },
  update(dt) {
    if (Net.guest) return;
    for (const h of G.humans) {
      if (h.isDummy || h.removed) continue;
      if (h.heartT) { const t = G.time - h.heartT; h.consciousness = Math.max(-25, h.consciousness - dt * 22); if (t > 2.5 && h.conscious) h.knockOut(); if (t > 7 && !h.slain) { h.slain = 'Deceased - shot through the heart'; if (h.state !== 'unconscious') h.knockOut(); } }
      if (h.lungT && h.conscious && G.time - (h.coughT || 0) > rand(1.6, 3.2)) { h.coughT = G.time; const hp = toT(h.parts.head.body.position), f = new V3(Math.sin(h.heading), 0.2, Math.cos(h.heading)); for (let i = 0; i < 5 * Blood.amt; i++) Blood.fling(hp.clone().addScaledVector(f, 0.08), FX.randDir(f, 0.5, new V3()).multiplyScalar(rand(1, 2.6)), rand(0.012, 0.03)); if (Math.random() < 0.35) Voice.cry(h, 0.4); h.consciousness = Math.max(-25, h.consciousness - 3); }
      if (h.spineHit) for (const n of ['thighL', 'thighR', 'shinL', 'shinR']) h.cond[n] = Math.min(h.cond[n], 4);
      // the trunk was torn or cut through: what was inside comes out (once)
      const S = null; if (S && !h._spillDone) { const l = [...S.lost].map(x => x.replace(/~.*$/, '')); if (l.some(x => x === 'abdomen' || x === 'pelvis')) { h._spillDone = true; const b = h.parts.abdomen.body; this.spill(h, toT(b.position), new V3(Math.sin(h.heading), 0, Math.cos(h.heading)), 'belly'); } else if (l.includes('chest') && Gore.enabled) { h._spillDone = true; const b = h.parts.chest.body; this.spill(h, toT(b.position), new V3(Math.sin(h.heading), 0, Math.cos(h.heading)), 'chest'); } }
    }
  },
  init() {
    // organs as loose objects
    const M = anMats(), organ = (name, mass, make) => ({ name, cat: 'Organs', desc: 'Human organ', mass, hh: 0.05, sound: 'mat', fuel: 0, hidden: true, damping: 0.25, make });
    const real = (kind, r) => () => ({ shapes: [{ shape: new CANNON.Sphere(r) }], mesh: anOrganMesh(kind) });
    PROP_DEFS.organGut = organ('Intestines', 0.9, real('gut', 0.055)); PROP_DEFS.organLiver = organ('Liver', 1.5, real('liver', 0.05)); PROP_DEFS.organStomach = organ('Stomach', 0.5, real('stomach', 0.04));
    PROP_DEFS.organLung = organ('Lung', 0.6, real('lung', 0.055)); PROP_DEFS.organHeart = organ('Heart', 0.3, real('heart', 0.045));
    // bullets and blades: which organ was hit
    const ah = window.applyHit; window.applyHit = function (hit, dir, impulse, damage, kind) { const r = ah.apply(this, arguments); const u = hit.body.ud || {}; if (u.type === 'human' && (kind === 'bullet' || kind === 'blade') && /^(chest|abdomen)$/.test(String(u.part))) Anatomy.organHit(u.human, u.part, hit.point, kind, dir); return r; };
    // healing undoes it all; status text says what happened
    const heal = Human.prototype.heal; Human.prototype.heal = function () { this.heartT = 0; this.lungT = 0; this.spineHit = false; this.organNote = null; this._spillDone = false; this._spilt = null; if (this.slain === 'Deceased - shot through the heart') this.slain = null; return heal.apply(this, arguments); };
    const st = Human.prototype.statusText; Human.prototype.statusText = function () { const s = st.call(this); return this.organNote && !this.slain && (this.state !== 'active' || this.organNote.startsWith('Lung')) ? this.organNote : s; };
    // new people while X-ray is on
    const sv = Human.prototype.syncVisual; Human.prototype.syncVisual = function (a) { if (Anatomy.queue.length && Anatomy._qT !== G.realTime) { Anatomy._qT = G.realTime; while (Anatomy.queue.length) { const q = Anatomy.queue.shift(); if (q.removed || q.anat) continue; Anatomy.build(q); break; } } if (Anatomy.xray && !this.anat && !this.isDummy && !Anatomy.queue.includes(this)) Anatomy.show(this, true); return sv.call(this, a); };
    window.addEventListener('keydown', e => { if (e.code === 'KeyJ' && !e.repeat && G.state === 'playing' && !UI.overlay) Anatomy.toggle(); });
  },
};

// ---------------------------------------------------------------------------
// Cut open: a cut through the trunk shows the inside instead of a painted
// surface. The skin is flesh on the inside, the ribs, spine and organs are
// there, and everything the cut went through is cut through (each piece keeps
// its own half). The small bowel spills out of an opened belly as a chain that
// stays attached inside and can be grabbed, dragged, stretched and torn.
// ---------------------------------------------------------------------------
const AN_TRUNK = ['chest', 'abdomen', 'pelvis'];
function anOpenMat(base, kind) {
  const m = base.clone(); m.side = THREE.DoubleSide; m.clippingPlanes = []; m.clipShadows = false;
  const inside = kind === 'bone' ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.07, 0.05), 0.85);' : 'diffuseColor.rgb = diffuseColor.rgb * vec3(0.55, 0.2, 0.18) + vec3(0.04, 0.0, 0.0);';
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  if (!gl_FrontFacing) { ' + inside + ' }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  if (!gl_FrontFacing) roughnessFactor = 0.8;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  #ifdef USE_CLEARCOAT\n  if (!gl_FrontFacing) material.clearcoat = 0.0;\n  #endif'); };
  m.customProgramCacheKey = () => 'kl-open-' + kind; return m;
}
class GutChain {
  constructor(h) {
    this.h = h; this.n = 22; this.seg = 0.05; this.bodies = []; this.cons = []; this.dripT = 0;
    const ab = h.parts.abdomen.body, at = ab.pointToWorldFrame(new CV3(0, -0.03, 0.035));
    for (let i = 0; i < this.n; i++) {
      const b = new CANNON.Body({ mass: 0.06, linearDamping: 0.35, angularDamping: 0.7, collisionFilterGroup: GROUP.PROP, collisionFilterMask: GROUP.STATIC | GROUP.PROP | GROUP.PLAYER, allowSleep: false });
      b.addShape(new CANNON.Sphere(0.017)); const a = i * 1.9; b.position.set(at.x + Math.sin(a) * 0.035, at.y - i * 0.003, at.z + Math.cos(a) * 0.035 + 0.01);
      b.ud = { type: 'gut', surface: 'mat', gut: this }; Phys.add(b, true); this.bodies.push(b);
    }
    this.anchor = new CANNON.PointToPointConstraint(ab, new CV3(0, -0.03, 0.035), this.bodies[0], new CV3(0, 0, 0), 400); Phys.addConstraint(this.anchor);
    for (let i = 1; i < this.n; i++) { const c = new CANNON.DistanceConstraint(this.bodies[i - 1], this.bodies[i], this.seg, 55); Phys.addConstraint(c); this.cons.push(c); }
    this.mat = new THREE.MeshPhysicalMaterial({ color: 0xd99a8c, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.15 }); this.group = new THREE.Group(); G.scene.add(this.group); this.sync();
  }
  sync() {
    if (this.dead) return; const B = this.bodies;
    for (let i = 1; i < this.n; i++) { const c = this.cons[i - 1]; if (!c) continue; const a = B[i - 1].position, b = B[i].position, d = a.distanceTo(b); if (d > this.seg * 3.6) { Phys.removeConstraint(c); this.cons[i - 1] = null; const p = toT(a).lerp(toT(b), 0.5); if (!Net.guest) { Blood.spray(p, new V3(0, 1, 0), new V3(0, -1, 0), Math.round(8 * Blood.amt), 0.8, false); SFX.gore && SFX.gore(p); } } }
    for (const m of this.group.children) m.geometry.dispose(); this.group.clear();
    let run = [toT(B[0].position)]; const flush = () => { if (run.length > 1) { const pts = run.length === 2 ? [run[0], run[0].clone().lerp(run[1], 0.5), run[1]] : run; const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, 0.016, 8), this.mat); m.castShadow = true; m.frustumCulled = false; this.group.add(m); } };
    for (let i = 1; i < this.n; i++) { if (!this.cons[i - 1]) { flush(); run = []; } run.push(toT(B[i].position)); } flush();
    this.dripT -= 0.016; if (this.dripT <= 0 && !Net.guest) { this.dripT = rand(0.3, 0.8); const b = B[Math.floor(Math.random() * this.n)]; Blood.fling(toT(b.position), new V3(rand(-0.3, 0.3), -0.5, rand(-0.3, 0.3)), rand(0.012, 0.025)); }
  }
  remove() { if (this.dead) return; this.dead = true; Phys.removeConstraint(this.anchor); for (const c of this.cons) if (c) Phys.removeConstraint(c); for (const b of this.bodies) Phys.remove(b); for (const m of this.group.children) m.geometry.dispose(); G.scene.remove(this.group); }
}
Object.assign(Anatomy, {
  // a cut just happened (Slice.apply): did it open the trunk?
  onCut(h, pl) {
    if (h.isDummy || !h.cutS || !Gore.enabled || !h.vis) return; const S = h.cutS, trunk = S.caps.filter(m => AN_TRUNK.includes(m.userData.rg) && m.visible !== false); if (!trunk.length && !h.open) return;
    if (!h.anat) this.build(h); const P = h.def.parts; h.cutPl = h.cutPl || { chest: [], abdomen: [], pelvis: [] };
    for (const base of AN_TRUNK) { const b = h.parts[base] && h.parts[base].body; if (!b) continue; const lp = b.pointToLocalFrame(toC(pl.p)), q = b.quaternion.inverse(), ln = q.vmult(toC(pl.n)); h.cutPl[base].push({ n: new V3(ln.x, ln.y, ln.z).normalize(), p: new V3(lp.x, lp.y, lp.z).add(P[base].pos) }); }
    for (const m of trunk) m.visible = false;
    if (!h.open) { h.open = true; for (const m of h.vis.mats) { m.side = THREE.DoubleSide; m.needsUpdate = true; } if (h.blood) h.blood.U.uOpen.value = 1; }
    this.holders(h);
    if (!h.gut && !Net.guest && trunk.some(m => m.userData.rg !== 'chest')) h.gut = new GutChain(h); else if (!h.gut && Net.guest && trunk.some(m => m.userData.rg !== 'chest')) h.gut = new GutChain(h);
    if (pl.torn) this.spill(h, toT(h.parts.abdomen.body.position), pl.push ? pl.push.clone() : new V3(0, 0, 1), trunk.some(m => m.userData.rg === 'chest') ? 'chest' : 'belly');
  },
  // every piece of the trunk carries its own skeleton and organs, cut off where it was cut
  holders(h) {
    const S = h.cutS, P = h.def.parts, list = [];
    for (const base of AN_TRUNK) { const g = h.anat.groups[base]; if (g) list.push({ g, c: P[base].pos, base }); }
    for (const f of S.frags) { if (!AN_TRUNK.includes(f.base)) continue; if (!f.anat) { const src = h.anat.groups[f.base]; if (!src) continue; const g = new THREE.Group(); for (const ch of src.children) g.add(new THREE.Mesh(ch.geometry, ch.material)); g.position.copy(P[f.base].pos).sub(f.bind); f.bone.add(g); f.anat = g; } list.push({ g: f.anat, c: f.bind, base: f.base, frag: f }); }
    for (const H of list) {
      const g = H.g; if (!g.userData.own) { g.userData.own = true; for (const m of g.children) { const bone = m.material === anMats().boneV || (m.material.userData && m.material.userData.kind === 'bone'); m.material = anOpenMat(bone ? anMats().boneV : anMats().organV, bone ? 'bone' : 'organ'); m.material.userData.kind = bone ? 'bone' : 'organ'; m.renderOrder = 1; } }
      const lp = [], wp = []; for (const q of h.cutPl[H.base] || []) { const pl = new THREE.Plane(q.n.clone(), -q.n.dot(q.p.clone().sub(H.c))); if (pl.constant < 0) pl.negate(); lp.push(pl); wp.push(pl.clone()); }
      g.userData.lp = lp; g.userData.wp = wp; for (const m of g.children) m.material.clippingPlanes = wp; g.visible = true;
    }
    h.anat.holders = list;
  },
  clipSync(h) {
    for (const H of h.anat.holders || []) { const bone = H.g.parent; if (!bone) continue; bone.updateMatrix(); const { lp, wp } = H.g.userData; for (let i = 0; i < lp.length; i++) wp[i].copy(lp[i]).applyMatrix4(bone.matrix); H.g.visible = true; }
    if (h.gut) h.gut.sync();
  },
  close(h) {
    if (h.gut) { h.gut.remove(); h.gut = null; } if (!h.open) return; h.open = false; h.cutPl = null; for (const m of h.vis.mats) { m.side = THREE.FrontSide; m.needsUpdate = true; } if (h.blood) h.blood.U.uOpen.value = 0;
    if (h.anat) { for (const H of h.anat.holders || []) if (H.frag) H.g.parent && H.g.parent.remove(H.g); for (const base of AN_TRUNK) { const g = h.anat.groups[base]; if (!g) continue; g.userData.own = false; for (const m of g.children) { m.material = m.material.userData.kind === 'bone' ? anMats().boneV : anMats().organV; } } h.anat.holders = []; this.show(h, this.xray); }
  },
});
{ // hooks
  const ai = Anatomy.init; Anatomy.init = function () {
    ai.apply(this, arguments); if (Game.renderer) Game.renderer.localClippingEnabled = true;
    const sa = Slice.apply; Slice.apply = function (pr, sel, pl) { const r = sa.apply(this, arguments); try { if (r && pr && pr.h) Anatomy.onCut(pr.h, pl); } catch (e) { console.warn('open', e); } return r; };
    const sv = Human.prototype.syncVisual; Human.prototype.syncVisual = function (a) { const r = sv.call(this, a); if (this.open && this.anat) Anatomy.clipSync(this); return r; };
    const sh = Anatomy.show; Anatomy.show = function (h, on) { const r = sh.call(this, h, on); if (h.open && h.anat) for (const H of h.anat.holders || []) H.g.visible = true; return r; };
    const heal = Human.prototype.heal; Human.prototype.heal = function () { Anatomy.close(this); return heal.apply(this, arguments); };
    const rm = Human.prototype.remove; Human.prototype.remove = function () { if (this.gut) { this.gut.remove(); this.gut = null; } return rm.apply(this, arguments); };
  };
  // organs that fell out keep dripping for a while
  const up = Anatomy.update; Anatomy.update = function (dt) { const r = up.apply(this, arguments); if (Net.guest) return r; for (const p of G.props) { if (!/^organ/.test(p.key)) continue; p.dripT = (p.dripT === undefined ? 40 : p.dripT) - dt; if (p.dripT > 0 && Math.random() < dt * 2.5) Blood.fling(toT(p.body.position), new V3(rand(-0.2, 0.2), -0.3, rand(-0.2, 0.2)), rand(0.01, 0.022)); } return r; };
}