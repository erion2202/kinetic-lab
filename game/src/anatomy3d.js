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
  Object.assign(AN_MAT, { boneV: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), organV: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2 }), fleshV: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), bone: m(0xe2d5bb, 0.55), lung: m(0xc9707a, 0.6), heart: m(0x7c1612, 0.4, 0x1a0000), liver: m(0x5c1a12, 0.35), stomach: m(0xc8877c, 0.5), gut: m(0xd0948a, 0.45), kidney: m(0x6e2018, 0.4) });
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
    if (h.anat || !h.vis || h.isDummy) return h.anat; const M = anMats(), d = h.def, sig = (h.P && h.P.female ? 'f' : 'm') + PART_NAMES.map(n => d.parts[n].pos.toArray().map(v => Math.round(v * 500)).join(',')).join(';') + '|' + ((h.cutS && h.cutS.geo0) || h.vis.mesh.geometry).uuid + (h.vis.mesh.morphTargetInfluences || []).map(v => v.toFixed(2)).join(',');
    let geo = this.cache.get(sig); if (!geo) { geo = anBuildBody(h); this.cache.set(sig, geo); if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value); } // people of the same build share one set
    const groups = {};
    for (const [part, g] of Object.entries(geo)) { const grp = new THREE.Group(); if (g.bone) grp.add(new THREE.Mesh(g.bone, M.boneV)); if (g.organ) grp.add(new THREE.Mesh(g.organ, M.organV)); if (g.flesh) { const fm = new THREE.Mesh(g.flesh, M.fleshV); fm.userData.flesh = true; fm.visible = false; grp.add(fm); } grp.traverse(o => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 1; o.frustumCulled = false; } }); groups[part] = grp; const b = h.vis.bones[BI[part]]; if (b) b.add(grp); }
    h.anat = { groups, organs: anOrgans(h.def) }; this.show(h, this.xray); return h.anat;
  },  queue: [], cache: new Map(),
  show(h, on) {
    if (!h.vis || h.isDummy) return; if (on && !h.anat) { if (!this.queue.includes(h)) this.queue.push(h); } if (h.anat) for (const g of Object.values(h.anat.groups)) { g.visible = on; for (const c of g.children) if (c.userData.flesh) c.visible = !!h.open; }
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
  // ------------------------------------------------------------ what a bullet does, by where it lands (as in real life)
  // head: through the skull kills at once, the body drops limp; a glancing shot only knocks out. neck: the spine kills at once, the big
  // arteries bleed out within seconds. chest: heart, lungs and spine (above); a plain chest wound often drops people. belly: the liver bleeds
  // hard, the gut hurts. pelvis: broken, nobody stands on it. thigh: broken femur, the inside of the thigh holds the femoral artery. shin:
  // broken. arms: the arm goes limp and hangs. hands, feet: hurt, still used. A glancing hit (bullet nearly along the skin) does far less.
  shotReact(h, part, hit, dir) {
    if (Net.guest || h.isDummy || h.removed || h.slain) return;
    const base = String(part).replace(/~.*$/, ''), n = hit.normal, graze = !!n && -(dir.x * n.x + dir.y * n.y + dir.z * n.z) < 0.28; let bp = null; try { const q = Blood.toBind(h, base, hit.point.clone(), dir.clone()); bp = q && q.p; } catch (e) { bp = null; }
    const region = bp ? Wounds.region(h, base, bp) : base, W = h.blood && h.blood.wounds, last = W && W[W.length - 1], fresh = last && last.age < 0.1 ? last : null;
    const bleed = k => { if (fresh) { fresh.rate0 *= k; fresh.sev = (fresh.sev || 1) * k; } }, down = () => { if (h.state === 'active' || h.state === 'getup' || h.state === 'crawl') h.fall(); }, limp = (l, c) => { for (const x of l) if (h.cond[x] !== undefined) h.cond[x] = Math.min(h.cond[x], c); }, dead = why => { h.slain = why; h._shotSlain = true; h.consciousness = -100; h.vitality = 0; h.pain = 0; h.knockOut(); };
    if (region === 'neck') { if (graze) { bleed(1.5); down(); return; } if (bp && Math.abs(bp.x) < 0.022 && bp.z < 0.01) { dead('Deceased - shot through the spine in the neck'); return; } h.neckT = G.time; h.organNote = 'Shot in the neck - main artery cut'; bleed(3.5); down(); return; }
    if (base === 'head') { if (graze) { h.organNote = 'Grazed on the head - knocked out'; return; } dead('Deceased - gunshot wound to the head'); return; }
    if (base === 'chest') { if (!h.heartT && !h.spineHit && !graze && Math.random() < 0.55) down(); return; }
    if (base === 'abdomen') { if (!graze && bp && bp.x < -0.01) { bleed(2.5); h.liverT = G.time; h.organNote = 'Shot through the liver - bleeding heavily'; } h.pain = 100; if (Math.random() < (graze ? 0.25 : 0.7)) down(); return; }
    if (base === 'pelvis') { if (graze) { down(); return; } limp(['thighL', 'thighR'], 12); bleed(1.8); h.organNote = h.organNote || 'Pelvis broken - cannot stand'; down(); return; }
    if (/^thigh/.test(base)) { if (graze) { limp([base], 30); return; } limp([base], 8); down(); const px = h.def.parts[base].pos.x, inner = bp && (base === 'thighL' ? bp.x < px : bp.x > px); if (inner) { bleed(4); h.organNote = 'Femoral artery hit - bleeding out'; } else h.organNote = h.organNote || 'Thigh bone broken'; return; }
    if (/^shin/.test(base)) { limp([base], graze ? 30 : 10); if (!graze) { down(); h.organNote = h.organNote || 'Shin bone broken'; } return; }
    if (/^(upperArm|foreArm)/.test(base)) { const s = base.slice(-1); limp([base], graze ? 30 : 6); if (!graze) { limp(['hand' + s], 18); h.organNote = h.organNote || (s === 'L' ? 'Left' : 'Right') + ' arm shot - hangs limp'; } return; }
    if (/^hand/.test(base)) { limp([base], 15); return; }
    if (/^foot/.test(base)) { limp([base], 20); return; }
  },
  update(dt) {
    if (Net.guest) return;
    for (const h of G.humans) {
      if (h.isDummy || h.removed) continue;
      if (h.heartT) { const t = G.time - h.heartT; h.consciousness = Math.max(-25, h.consciousness - dt * 22); if (t > 2.5 && h.conscious) h.knockOut(); if (t > 7 && !h.slain) { h.slain = 'Deceased - shot through the heart'; if (h.state !== 'unconscious') h.knockOut(); } }
      if (h.lungT && h.conscious && G.time - (h.coughT || 0) > rand(1.6, 3.2)) { h.coughT = G.time; const hp = toT(h.parts.head.body.position), f = new V3(Math.sin(h.heading), 0.2, Math.cos(h.heading)); for (let i = 0; i < 5 * Blood.amt; i++) Blood.fling(hp.clone().addScaledVector(f, 0.08), FX.randDir(f, 0.5, new V3()).multiplyScalar(rand(1, 2.6)), rand(0.012, 0.03)); if (Math.random() < 0.35) Voice.cry(h, 0.4); h.consciousness = Math.max(-25, h.consciousness - 3); }
      if (h.spineHit) for (const n of ['thighL', 'thighR', 'shinL', 'shinR']) h.cond[n] = Math.min(h.cond[n], 4);
      if (h.liverT && !h.slain) { const t = G.time - h.liverT; h.consciousness = Math.min(h.consciousness, 100 - t * 2.6); if (h.state === 'getup' && t < 90) h.setState('fallen'); if (t > 110) { h.slain = 'Deceased - bled out from the liver'; h._shotSlain = true; if (h.state !== 'unconscious') h.knockOut(); } } // weaker by the second, down for good after about half a minute
      if (h.neckT && !h.slain) { const t = G.time - h.neckT; h.consciousness = Math.max(-25, h.consciousness - dt * 14); if (t > 4 && h.conscious) h.knockOut(); if (t > 14) { h.slain = 'Deceased - bled out from the neck'; h._shotSlain = true; if (h.state !== 'unconscious') h.knockOut(); } }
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
    const ah = window.applyHit; window.applyHit = function (hit, dir, impulse, damage, kind) { const r = ah.apply(this, arguments); const u = hit.body.ud || {}; if (u.type === 'human' && (kind === 'bullet' || kind === 'blade') && /^(chest|abdomen)$/.test(String(u.part))) Anatomy.organHit(u.human, u.part, hit.point, kind, dir); if (u.type === 'human' && kind === 'bullet') Anatomy.shotReact(u.human, u.part, hit, dir); return r; };
    // healing undoes it all; status text says what happened
    const heal = Human.prototype.heal; Human.prototype.heal = function () { this.heartT = 0; this.lungT = 0; this.neckT = 0; this.liverT = 0; this.spineHit = false; if (this._shotSlain) { this.slain = null; this._shotSlain = false; } this.organNote = null; this._spillDone = false; this._spilt = null; if (this.slain === 'Deceased - shot through the heart') this.slain = null; return heal.apply(this, arguments); };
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
// a cut through the trunk keeps a rim of skin, fat and muscle; only the middle (the body cavity) is open
function anCapHole(m) {
  m.userData.hole = true; const b = m.userData.uvb || [0, 1, 0, 1], cav = new THREE.Vector4((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, Math.max(1e-4, (b[1] - b[0]) * 0.3), Math.max(1e-4, (b[3] - b[2]) * 0.28));
  m.onBeforeCompile = sh => { sh.uniforms.uCav = { value: cav }; sh.fragmentShader = 'uniform vec4 uCav;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  { vec2 cq = (vMapUv - uCav.xy) / uCav.zw; if (dot(cq, cq) < 1.0) discard; }'); };
  m.customProgramCacheKey = () => 'kl-slice-cap-hole'; m.needsUpdate = true;
}
class GutChain {
  constructor(h) {
    this.h = h; this.n = 12; this.seg = 0.085; this.k = 5; this.bodies = []; this.cons = []; this.dripT = 0; this.R = 0.017;
    const ab = h.parts.abdomen.body, at = ab.pointToWorldFrame(new CV3(0, -0.03, 0.035));
    for (let i = 0; i < this.n; i++) {
      const b = new CANNON.Body({ mass: 0.08, linearDamping: 0.35, angularDamping: 0.7, collisionFilterGroup: GROUP.PROP, collisionFilterMask: GROUP.STATIC, allowSleep: false });
      b.addShape(new CANNON.Sphere(0.018)); const a = i * 1.9; b.position.set(at.x + Math.sin(a) * 0.035, at.y - i * 0.004, at.z + Math.cos(a) * 0.035 + 0.01);
      b.ud = { type: 'gut', surface: 'mat', gut: this }; Phys.add(b, true); this.bodies.push(b);
    }
    this.anchor = new CANNON.PointToPointConstraint(ab, new CV3(0, -0.03, 0.035), this.bodies[0], new CV3(0, 0, 0), 400); Phys.addConstraint(this.anchor);
    for (let i = 1; i < this.n; i++) { const c = new CANNON.DistanceConstraint(this.bodies[i - 1], this.bodies[i], this.seg, 55); Phys.addConstraint(c); this.cons.push(c); }
    // one tube, reshaped in place every frame (rings along a smooth curve through the pieces)
    const rings = (this.n - 1) * this.k + 1, rad = 9; this.rings = rings; this.rad = rad; this.pos = new Float32Array(rings * rad * 3); this.nor = new Float32Array(rings * rad * 3); const idx = [];
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < rad; j++) { const a = i * rad + j, b = i * rad + (j + 1) % rad, c = a + rad, d = b + rad; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    const col = new Float32Array(rings * rad * 3), c0 = new THREE.Color(0xd9968a), bl = new THREE.Color(0x5a0806); for (let i = 0; i < rings * rad; i++) { const k = Math.max(0, Math.sin(i * 0.37) * Math.sin(i * 0.071 + 1.3)), c = c0.clone().lerp(bl, Math.min(0.85, k * 1.4)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.Mesh(g, GutChain.mat || (GutChain.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0 }))); this.mesh.frustumCulled = false; this.mesh.castShadow = true; G.scene.add(this.mesh);
    this.P = Array.from({ length: this.n }, () => new V3()); this.sync();
  }
  sync() {
    if (this.dead) return; const B = this.bodies, n = this.n, k = this.k, rad = this.rad, P = this.P;
    for (let i = 0; i < n; i++) P[i].set(B[i].position.x, B[i].position.y, B[i].position.z);
    for (let i = 1; i < n; i++) { const c = this.cons[i - 1]; if (!c) continue; if (P[i - 1].distanceTo(P[i]) > this.seg * 3.4) { Phys.removeConstraint(c); this.cons[i - 1] = null; const p = P[i - 1].clone().lerp(P[i], 0.5); if (!Net.guest) { Blood.spray(p, new V3(0, 1, 0), new V3(0, -1, 0), Math.round(8 * Blood.amt), 0.8, false); if (SFX.gore) SFX.gore(p); } } }
    const pt = _gcV[0], tg = _gcV[1], nn = _gcV[2], bb = _gcV[3], prev = _gcV[4];
    let ri = 0;
    for (let i = 0; i < n - 1; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n - 1, i + 2)], broken = !this.cons[i];
      for (let s = 0; s < (i === n - 2 ? k + 1 : k); s++, ri++) {
        const t = s / k, t2 = t * t, t3 = t2 * t;
        pt.set(0, 0, 0).addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t).addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1).addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t).addScaledVector(p3, 0.5 * t3 - 0.5 * t2);
        if (broken) { const a = t < 0.5 ? p1 : p2, o2 = t < 0.5 ? p2 : p1, f = t < 0.5 ? t * 2 : (1 - t) * 2, L = Math.min(a.distanceTo(o2) * 0.5, 0.035); pt.copy(o2).sub(a).normalize().multiplyScalar(L * f).add(a); }
        tg.set(0, 0, 0).addScaledVector(p0, -1.5 * t2 + 2 * t - 0.5).addScaledVector(p1, 4.5 * t2 - 5 * t).addScaledVector(p2, -4.5 * t2 + 4 * t + 0.5).addScaledVector(p3, 1.5 * t2 - t); if (tg.lengthSq() < 1e-10) tg.set(0, 1, 0); tg.normalize();
        if (ri === 0) { nn.set(0, 1, 0); if (Math.abs(tg.y) > 0.9) nn.set(1, 0, 0); } else nn.copy(prev);
        nn.addScaledVector(tg, -nn.dot(tg)).normalize(); prev.copy(nn); bb.crossVectors(tg, nn);
        const r = broken ? this.R * Math.max(0, Math.abs(t - 0.5) * 2 - 0.2) : this.R * (1 + 0.08 * Math.sin(ri * 1.7));
        for (let j = 0; j < rad; j++) { const q = j / rad * Math.PI * 2, c = Math.cos(q), sn = Math.sin(q), o = (ri * rad + j) * 3, nx = nn.x * c + bb.x * sn, ny = nn.y * c + bb.y * sn, nz = nn.z * c + bb.z * sn; this.pos[o] = pt.x + nx * r; this.pos[o + 1] = pt.y + ny * r; this.pos[o + 2] = pt.z + nz * r; this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz; }
      }
    }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    this.dripT -= 0.016; if (this.dripT <= 0 && !Net.guest) { this.dripT = rand(0.3, 0.8); const b = B[Math.floor(Math.random() * n)]; Blood.fling(toT(b.position), new V3(rand(-0.3, 0.3), -0.5, rand(-0.3, 0.3)), rand(0.012, 0.025)); }
  }
  remove() { if (this.dead) return; this.dead = true; Phys.removeConstraint(this.anchor); for (const c of this.cons) if (c) Phys.removeConstraint(c); for (const b of this.bodies) Phys.remove(b); this.mesh.geometry.dispose(); G.scene.remove(this.mesh); }
}
const _gcV = [new V3(), new V3(), new V3(), new V3(), new V3()];Object.assign(Anatomy, {
  // a cut just happened (Slice.apply): did it open the trunk?
  onCut(h, pl) {
    if (h.isDummy || !h.cutS || !Gore.enabled || !h.vis) return; const S = h.cutS, trunk = S.caps.filter(m => AN_TRUNK.includes(m.userData.rg) && !m.userData.hole); if (!trunk.length && !h.open) return;
    if (!h.anat) this.build(h); const P = h.def.parts; h.cutPl = h.cutPl || { chest: [], abdomen: [], pelvis: [] };
    for (const base of AN_TRUNK) { const b = h.parts[base] && h.parts[base].body; if (!b) continue; const lp = b.pointToLocalFrame(toC(pl.p)), q = b.quaternion.inverse(), ln = q.vmult(toC(pl.n)); h.cutPl[base].push({ n: new V3(ln.x, ln.y, ln.z).normalize(), p: new V3(lp.x, lp.y, lp.z).add(P[base].pos) }); }
    for (const m of trunk) anCapHole(m);
    if (!h.open) { h.open = true; const vm = h.vis.mesh, inner = new THREE.SkinnedMesh(vm.geometry, Anatomy.innerMat || (Anatomy.innerMat = new THREE.MeshStandardMaterial({ color: 0x5c0b09, roughness: 0.45, side: THREE.BackSide }))); inner.bind(vm.skeleton, vm.bindMatrix); inner.frustumCulled = false; inner.castShadow = false; h.vis.root.add(inner); h.inner = inner; } // the inside of the skin: one cheap flesh layer, drawn from inside only
    this.holders(h);
    if (!h.gut && !Net.guest && trunk.some(m => m.userData.rg !== 'chest')) h.gut = new GutChain(h); else if (!h.gut && Net.guest && trunk.some(m => m.userData.rg !== 'chest')) h.gut = new GutChain(h);
    if (pl.torn) this.spill(h, toT(h.parts.abdomen.body.position), pl.push ? pl.push.clone() : new V3(0, 0, 1), trunk.some(m => m.userData.rg === 'chest') ? 'chest' : 'belly');
  },
  // every piece of the trunk carries its own skeleton and organs, cut off where it was cut
  holders(h) {
    const S = h.cutS, P = h.def.parts, list = [];
    for (const base of AN_TRUNK) { const g = h.anat.groups[base]; if (g) list.push({ g, c: P[base].pos, base }); }
    for (const f of S.frags) { if (!AN_TRUNK.includes(f.base)) continue; if (!f.anat) { const src = h.anat.groups[f.base]; if (!src) continue; const g = new THREE.Group(); for (const ch of src.children) { const cm = new THREE.Mesh(ch.geometry, ch.material); cm.userData.flesh = !!ch.userData.flesh; cm.frustumCulled = false; g.add(cm); } g.position.copy(P[f.base].pos).sub(f.bind); f.bone.add(g); f.anat = g; } list.push({ g: f.anat, c: f.bind, base: f.base, frag: f }); }
    for (const H of list) {
      const g = H.g; if (!g.userData.own) { g.userData.own = true; for (const m of g.children) { const M = anMats(), bone = m.material === M.boneV || (m.material.userData && m.material.userData.kind === 'bone'), fl = !!m.userData.flesh; m.material = anOpenMat(bone ? M.boneV : fl ? M.fleshV : M.organV, bone ? 'bone' : 'organ'); m.material.userData.kind = bone ? 'bone' : fl ? 'flesh' : 'organ'; m.renderOrder = 1; } }
      for (const m of g.children) m.visible = true;
      const lp = [], wp = []; for (const q of h.cutPl[H.base] || []) { const pl = new THREE.Plane(q.n.clone(), -q.n.dot(q.p.clone().sub(H.c))); if (pl.constant < 0) pl.negate(); lp.push(pl); wp.push(pl.clone()); }
      while (lp.length < 3) { const far = new THREE.Plane(new V3(0, 1, 0), 1e4); lp.push(far); wp.push(far.clone()); } if (lp.length > 3) { lp.length = 3; wp.length = 3; }
      g.userData.lp = lp; g.userData.wp = wp; for (const m of g.children) m.material.clippingPlanes = wp; g.visible = true;
    }
    h.anat.holders = list;
  },
  clipSync(h) {
    const vm = h.vis.mesh, inn = h.inner; if (inn) { if (inn.geometry !== vm.geometry) inn.geometry = vm.geometry; if (inn.skeleton !== vm.skeleton) inn.bind(vm.skeleton, vm.bindMatrix); }
    for (const H of h.anat.holders || []) { const bone = H.g.parent; if (!bone) continue; bone.updateMatrix(); const { lp, wp } = H.g.userData; for (let i = 0; i < lp.length; i++) wp[i].copy(lp[i]).applyMatrix4(bone.matrix); H.g.visible = true; }
    if (h.gut) h.gut.sync();
  },
  close(h) {
    if (h.gut) { h.gut.remove(); h.gut = null; } if (!h.open) return; h.open = false; h.cutPl = null; if (h.inner) { h.vis.root.remove(h.inner); h.inner = null; }
    if (h.anat) { for (const H of h.anat.holders || []) if (H.frag) H.g.parent && H.g.parent.remove(H.g); for (const base of AN_TRUNK) { const g = h.anat.groups[base]; if (!g) continue; g.userData.own = false; for (const m of g.children) { const k = m.material.userData.kind; m.material = k === 'bone' ? anMats().boneV : k === 'flesh' ? anMats().fleshV : anMats().organV; } } h.anat.holders = []; this.show(h, this.xray); }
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
}{ // prepare the shaders of bones, organs and the cut-open versions once, in the background, so the first cut does not stutter
  const ai = Anatomy.init; Anatomy.init = function () {
    ai.apply(this, arguments);
    const go = async () => { try { const sc = new THREE.Group(), g = new THREE.SphereGeometry(0.01, 4, 3), cut = [0, 1, 2].map(() => new THREE.Plane(new V3(0, 1, 0), 1e4)); const mats = [anMats().boneV, anMats().organV, anOpenMat(anMats().boneV, 'bone'), anOpenMat(anMats().organV, 'organ'), GutChain.mat || (GutChain.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0 }))]; mats[2].clippingPlanes = cut; mats[3].clippingPlanes = cut; if (Gore.capMat) { const c = Gore.capMat.clone(); c.side = THREE.FrontSide; anCapHole(c); c.userData.uvb = [0, 0.001, 0, 0.001]; mats.push(c); } for (const m of mats) { const geo = g.clone(); geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3)); sc.add(new THREE.Mesh(geo, m)); } sc.position.set(0, -50, 0); G.scene.add(sc); await Game.warm(null, true); G.scene.remove(sc); } catch (e) { console.warn('anatomy warm', e); } };
    setTimeout(() => (Game.rest ? Game.rest.then(() => setTimeout(go, 1500)) : go()), 200);
  };
}