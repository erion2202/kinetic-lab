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
  Object.assign(AN_MAT, { bone: m(0xe2d5bb, 0.55), lung: m(0xc9707a, 0.6), heart: m(0x7c1612, 0.4, 0x1a0000), liver: m(0x5c1a12, 0.35), stomach: m(0xc8877c, 0.5), gut: m(0xd0948a, 0.45), kidney: m(0x6e2018, 0.4) });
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
    if (h.anat || !h.vis || h.isDummy) return h.anat; const M = anMats(), def = h.def, P = def.parts, J = {}; def.joints.forEach(j => J[j.name] = j.pos);
    const groups = {}, put = (part, mesh, at) => { const g = groups[part] || (groups[part] = new THREE.Group()); mesh.position.copy(at).sub(P[part].pos); g.add(mesh); return mesh; };
    const rod = (part, a, b, r, mat) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, d.length(), 10), mat); m.quaternion.setFromUnitVectors(_anUp, d.clone().normalize()); return put(part, m, a.clone().add(b).multiplyScalar(0.5)); };
    const blob = (part, at, r, mat) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat); m.scale.set(r[0], r[1], r[2]); return put(part, m, at); };
    // skull and jaw (the head is a closed shape: nothing inside it is drawn)
    const hs = P.head.shapes[0], hc = P.head.pos.clone().add(new V3(hs.o[0], hs.o[1], hs.o[2])); blob('head', hc, [hs.r * 0.9, hs.r * 1.0, hs.r * 1.02], M.bone);
    const jaw = new THREE.Mesh(new THREE.TorusGeometry(hs.r * 0.55, 0.009, 6, 16, Math.PI), M.bone); jaw.rotation.set(Math.PI / 2, 0, 0); put('head', jaw, hc.clone().add(new V3(0, -hs.r * 0.62, hs.r * 0.25)));
    // the spine, from the tailbone to the skull
    const back = (n) => -P[n].shapes[0].h[2] * 0.55, y0 = P.pelvis.pos.y - 0.06, y1 = J.neck.y + 0.03;
    for (let y = y0; y < y1; y += 0.026) { const part = y < J.spine1.y ? 'pelvis' : y < J.spine2.y ? 'abdomen' : y < J.neck.y ? 'chest' : 'head', z = part === 'head' ? -0.02 : back(part === 'head' ? 'chest' : part); const v = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.019, 10), M.bone); put(part, v, new V3(0, y, z)); const sp = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.02), M.bone); put(part, sp, new V3(0, y, z - 0.02)); }
    // ribs and breastbone
    const ch = P.chest.shapes[0].h, cp = P.chest.pos;
    for (let i = 0; i < 10; i++) { const y = cp.y + ch[1] * 0.75 - i * ch[1] * 0.15, k = 1 - Math.abs(i - 4) * 0.05, rib = new THREE.Mesh(new THREE.TorusGeometry(ch[0] * 0.86 * k, 0.0055, 5, 22, Math.PI * 1.72), M.bone); rib.scale.set(1, ch[2] / ch[0] * 1.05, 1); rib.rotation.set(Math.PI / 2, 0, Math.PI / 2 + Math.PI * 0.14); put('chest', rib, new V3(0, y - (i > 6 ? (i - 6) * 0.004 : 0), -0.005)); }
    put('chest', new THREE.Mesh(new THREE.BoxGeometry(0.03, ch[1] * 1.3, 0.012), M.bone), new V3(0, cp.y + ch[1] * 0.1, cp.z + ch[2] * 0.82));
    for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R', sh = J['shoulder' + L]; rod('chest', new V3(0.02 * s, sh.y - 0.01, ch[2] * 0.75), sh.clone().add(new V3(-0.01 * s, 0, 0.02)), 0.007, M.bone); const sb = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.01), M.bone); sb.rotation.y = 0.35 * s; put('chest', sb, new V3(sh.x * 0.55, sh.y - 0.07, -ch[2] * 0.85)); }
    // pelvis
    const pp = P.pelvis.pos, ph = P.pelvis.shapes[0].h; for (const s of [1, -1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.11), M.bone); w.rotation.set(0.25, 0.5 * s, 0.35 * s); put('pelvis', w, new V3(ph[0] * 0.62 * s, pp.y + 0.03, -0.01)); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ph[0] * 0.5, 0.01, 6, 18), M.bone); ring.rotation.x = Math.PI / 2 - 0.4; put('pelvis', ring, new V3(0, pp.y - 0.04, 0.01));
    // arms and legs
    for (const L of ['L', 'R']) {
      const s = L === 'L' ? 1 : -1;
      rod('upperArm' + L, J['shoulder' + L], J['elbow' + L], 0.0115, M.bone);
      rod('foreArm' + L, J['elbow' + L].clone().add(new V3(0.008 * s, 0, 0)), J['wrist' + L].clone().add(new V3(0.01 * s, 0, 0)), 0.0075, M.bone); rod('foreArm' + L, J['elbow' + L].clone().add(new V3(-0.006 * s, 0, 0)), J['wrist' + L].clone().add(new V3(-0.008 * s, 0, 0)), 0.006, M.bone);
      const hp = P['hand' + L].pos; for (let f = 0; f < 4; f++) rod('hand' + L, new V3(hp.x, hp.y + 0.04, hp.z - 0.025 + f * 0.017), new V3(hp.x, hp.y - 0.07, hp.z - 0.025 + f * 0.017), 0.0045, M.bone);
      rod('thigh' + L, J['hip' + L].clone().add(new V3(0.025 * s, 0, 0)), J['knee' + L], 0.015, M.bone);
      rod('shin' + L, J['knee' + L], J['ankle' + L], 0.012, M.bone); rod('shin' + L, J['knee' + L].clone().add(new V3(0.022 * s, -0.03, -0.01)), J['ankle' + L].clone().add(new V3(0.02 * s, 0.01, -0.01)), 0.006, M.bone);
      const fp = P['foot' + L].pos; for (let t = 0; t < 4; t++) rod('foot' + L, new V3(fp.x - 0.03 + t * 0.02, fp.y + 0.01, fp.z - 0.08), new V3(fp.x - 0.03 + t * 0.02, fp.y - 0.01, fp.z + 0.11), 0.005, M.bone);
    }
    // organs
    const O = anOrgans(def);
    for (const part of ['chest', 'abdomen']) for (const o of O[part]) {
      const at = P[part].pos.clone().add(new V3(...o.at));
      if (o.k === 'gut') { // coils of intestine
        const pts = []; for (let i = 0; i < 90; i++) { const t = i / 89, a = t * Math.PI * 9; pts.push(new V3(Math.cos(a) * o.r[0] * (0.55 + 0.35 * Math.sin(t * 7)), (t - 0.5) * o.r[1] * 1.6, Math.sin(a) * o.r[2] * 0.7)); }
        const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.013, 8), M.gut); put(part, m, at);
      } else blob(part, at, o.r, M[o.k]);
    }
    for (const g of Object.values(groups)) g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.renderOrder = 1; } });
    // hang them on the body's bones (bind space = bone space at rest)
    for (const [part, g] of Object.entries(groups)) { const b = h.vis.bones[BI[part]]; if (b) b.add(g); }
    h.anat = { groups, organs: O }; this.show(h, this.xray); return h.anat;
  },
  show(h, on) {
    if (!h.vis || h.isDummy) return; if (on) this.build(h); if (h.anat) for (const g of Object.values(h.anat.groups)) g.visible = on;
    for (const m of h.vis.mats || []) { if (on) { if (!m.userData.xr) m.userData.xr = { t: m.transparent, o: m.opacity, d: m.depthWrite }; m.transparent = true; m.opacity = 0.16; m.depthWrite = false; } else if (m.userData.xr) { const x = m.userData.xr; m.transparent = x.t; m.opacity = x.o; m.depthWrite = x.d; m.userData.xr = null; } m.needsUpdate = true; }
    h.vis.mesh.renderOrder = on ? 2 : 0;
  },
  toggle() { this.xray = !this.xray; for (const h of G.humans) this.show(h, this.xray); toast(this.xray ? 'X-ray on: bones and organs [J]' : 'X-ray off'); SFX.click(this.xray ? 1200 : 700); },

  // ------------------------------------------------------------ organs that fall out
  spill(h, at, dir, which) {
    if (Net.guest || !Gore.enabled || h.isDummy) return; const n = (h._spilt = h._spilt || {}); const keys = which === 'chest' ? ['organLung', 'organLung', 'organHeart'] : ['organGut', 'organGut', 'organLiver', 'organStomach'];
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
      const S = h.cutS; if (S && !h._spillDone) { const l = [...S.lost].map(x => x.replace(/~.*$/, '')); if (l.some(x => x === 'abdomen' || x === 'pelvis')) { h._spillDone = true; const b = h.parts.abdomen.body; this.spill(h, toT(b.position), new V3(Math.sin(h.heading), 0, Math.cos(h.heading)), 'belly'); } else if (l.includes('chest') && Gore.enabled) { h._spillDone = true; const b = h.parts.chest.body; this.spill(h, toT(b.position), new V3(Math.sin(h.heading), 0, Math.cos(h.heading)), 'chest'); } }
    }
  },
  init() {
    // organs as loose objects
    const M = anMats(), organ = (name, mass, make) => ({ name, cat: 'Organs', desc: 'Human organ', mass, hh: 0.05, sound: 'mat', fuel: 0, hidden: true, damping: 0.25, make });
    PROP_DEFS.organGut = organ('Intestines', 0.9, () => { const pts = []; for (let i = 0; i < 40; i++) { const t = i / 39, a = t * Math.PI * 5; pts.push(new V3(Math.cos(a) * 0.07 * (1 - t * 0.4), Math.sin(t * 9) * 0.02, Math.sin(a) * 0.06)); } const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 100, 0.014, 8), M.gut); m.castShadow = true; return { shapes: [{ shape: new CANNON.Sphere(0.06) }], mesh: m }; });
    const egg = (mat, r) => () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat); m.scale.set(r[0], r[1], r[2]); m.castShadow = true; return { shapes: [{ shape: new CANNON.Sphere(Math.min(r[0], r[1], r[2]) * 1.1) }], mesh: m }; };
    PROP_DEFS.organLiver = organ('Liver', 1.5, egg(M.liver, [0.1, 0.045, 0.07])); PROP_DEFS.organStomach = organ('Stomach', 0.5, egg(M.stomach, [0.07, 0.045, 0.05]));
    PROP_DEFS.organLung = organ('Lung', 0.6, egg(M.lung, [0.06, 0.1, 0.055])); PROP_DEFS.organHeart = organ('Heart', 0.3, egg(M.heart, [0.045, 0.055, 0.042]));
    // bullets and blades: which organ was hit
    const ah = window.applyHit; window.applyHit = function (hit, dir, impulse, damage, kind) { const r = ah.apply(this, arguments); const u = hit.body.ud || {}; if (u.type === 'human' && (kind === 'bullet' || kind === 'blade') && /^(chest|abdomen)$/.test(String(u.part))) Anatomy.organHit(u.human, u.part, hit.point, kind, dir); return r; };
    // healing undoes it all; status text says what happened
    const heal = Human.prototype.heal; Human.prototype.heal = function () { this.heartT = 0; this.lungT = 0; this.spineHit = false; this.organNote = null; this._spillDone = false; this._spilt = null; if (this.slain === 'Deceased - shot through the heart') this.slain = null; return heal.apply(this, arguments); };
    const st = Human.prototype.statusText; Human.prototype.statusText = function () { const s = st.call(this); return this.organNote && !this.slain && (this.state !== 'active' || this.organNote.startsWith('Lung')) ? this.organNote : s; };
    // new people while X-ray is on
    const sv = Human.prototype.syncVisual; Human.prototype.syncVisual = function (a) { if (Anatomy.xray && !this.anat && !this.isDummy) Anatomy.show(this, true); return sv.call(this, a); };
    window.addEventListener('keydown', e => { if (e.code === 'KeyJ' && !e.repeat && G.state === 'playing' && !UI.overlay) Anatomy.toggle(); });
  },
};
