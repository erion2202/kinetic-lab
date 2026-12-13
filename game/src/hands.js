'use strict';
// ---------------------------------------------------------------------------
// First-person hands and forearms holding a grip.
// The hands come from one of the realistic body models: the skin around hand,
// fingers and forearm is taken out, each finger is bent joint by joint until it
// touches the grip, and the thumb is fitted over the other side. The forearm
// stays hinged at the wrist so it can follow the arm while the hand keeps hold.
// Grip space: the handle runs along Z (the blade points to -Z), top of the
// handle is +Y, its cross-section is an ellipse with half-axes a (X) and b (Y).
// ---------------------------------------------------------------------------
const HAND_MODEL = 'male3'; // whose hands and sleeves the player has

// hold: { z, a, b, turn, slant, back, palm } - where on the handle, its size, how far the palm sits over the top,
// how diagonally the handle crosses the palm, and where it rests in the hand
function gripHand(raw, side, hold) {
  const sx = side === 'R' ? 1 : -1, head = n => raw.B[raw.bi[`Bip01 ${side} ${n}`]].head.clone();
  const W = head('Hand'), E = head('Forearm'), mcp = [1, 2, 3, 4].map(i => head('Finger' + i)), mid = mcp.reduce((a, p) => a.add(p), new V3()).multiplyScalar(0.25);
  const F = mid.clone().sub(W).normalize(), A = mcp[0].clone().sub(mcp[3]); A.addScaledVector(F, -A.dot(F)).normalize();
  const N = new V3().crossVectors(A, F).multiplyScalar(sx); // out of the palm
  // hand frame -> grip frame
  const cb = Math.cos(hold.slant), sb = Math.sin(hold.slant), ct = Math.cos(hold.turn), st = Math.sin(hold.turn);
  const along = A.clone().multiplyScalar(cb).addScaledVector(F, sb), across = F.clone().multiplyScalar(cb).addScaledVector(A, -sb);
  const Mh = new THREE.Matrix4().makeBasis(along, across, N), Mg = new THREE.Matrix4().makeBasis(new V3(0, 0, -1), new V3(sx * st, -ct, 0), new V3(-sx * ct, -st, 0));
  const X = Mg.multiply(Mh.transpose()), q = new Q4().setFromRotationMatrix(X);
  const rr = 1 / Math.hypot(ct / hold.a, st / hold.b), K = mid.clone().addScaledVector(N, rr + hold.palm).addScaledVector(F, -hold.back);
  const off = new V3(0, 0, hold.z).sub(K.applyQuaternion(q)), toG = p => p.applyQuaternion(q).add(off);
  const sd = p => (Math.hypot(p.x / hold.a, p.y / hold.b) - 1) * Math.min(hold.a, hold.b); // rough distance to the handle surface
  const palmN = N.clone().applyQuaternion(q), M = {}; // bone -> matrix in grip space
  const about = (p, rot) => new THREE.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(rot)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  const v = new V3(), v2 = new V3();
  // ---- fingers: bend each joint until that part of the finger meets the handle
  for (let f = 1; f <= 4; f++) {
    const J = [toG(head('Finger' + f)), toG(head('Finger' + f + '1')), toG(head('Finger' + f + '2'))]; J.push(J[2].clone().addScaledVector(v.subVectors(J[2], J[1]), 0.9));
    const ax = new V3().subVectors(J[1], J[0]).cross(palmN).normalize(), t = [0.0092, 0.0089, 0.0082, 0.007][f - 1], lim = [1.5, 1.85, 1.2], least = [0, 1.2, 0.65], soft = [0, 0.0035, 0.0045]; let m = new THREE.Matrix4();
    for (let s = 0; s < 3; s++) {
      if (f === 1 && hold.trigger) { m = m.clone().multiply(about(J[s], new Q4().setFromAxisAngle(ax, hold.trigger[s]))); M['Finger' + f + (s || '')] = m; continue; } // forefinger along the gun, curled into the trigger guard
      let th = 0, mm = null;
      for (; th < lim[s]; th += 0.02) {
        mm = m.clone().multiply(about(J[s], new Q4().setFromAxisAngle(ax, th))); let near = 9;
        for (const k of [0.55, 0.8, 1]) near = Math.min(near, sd(v.lerpVectors(J[s], J[s + 1], k).applyMatrix4(mm)) - t * (s === 2 ? 0.92 : 1));
        if (near <= 0 && (th >= least[s] || near <= -soft[s])) break; // skin and silk give a little
      }
      m = mm; M[`Finger${f}${s || ''}`] = m;
    }
  }
  // ---- thumb: over the top and down the other side, fitted by trying small changes
  {
    const J = [toG(head('Finger0')), toG(head('Finger01')), toG(head('Finger02'))]; J.push(J[2].clone().addScaledVector(v.subVectors(J[2], J[1]), 0.95));
    const d0 = new V3().subVectors(J[1], J[0]).normalize(), t = 0.0112, goal = new V3(-sx * (hold.a + t) * 0.98, hold.b * hold.thumbY, hold.z - hold.thumbZ);
    const ax = new V3().subVectors(J[2], J[1]).cross(v.set(-J[1].x, -J[1].y, 0).normalize()).normalize();
    const fk = p => { const r = new Q4().setFromAxisAngle(v2.set(p[0], p[1], p[2]).normalize(), Math.hypot(p[0], p[1], p[2])), a = about(J[0], r), b = a.clone().multiply(about(J[1], new Q4().setFromAxisAngle(ax, p[3]))), c = b.clone().multiply(about(J[2], new Q4().setFromAxisAngle(ax, p[4]))); return [a, b, c]; };
    const cost = p => {
      const [a, b, c] = fk(p); let e = 0; const pen = (pt, r, w) => { const d = sd(pt) - r; return w * d * d * (d < 0 ? 6 : 1); };
      e += pen(v.copy(J[1]).applyMatrix4(a), t + 0.003, 0.6); e += pen(v.copy(J[2]).applyMatrix4(b), t, 1.4); e += pen(v.lerpVectors(J[1], J[2], 0.5).applyMatrix4(b), t, 0.8); e += pen(v.copy(J[3]).applyMatrix4(c), t * 0.8, 1.4);
      e += v.copy(J[3]).applyMatrix4(c).distanceToSquared(goal) * 0.5;
      return e + 1e-6 * (p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) * 25 + 1e-6 * ((p[3] - 0.3) ** 2 + (p[4] - 0.45) ** 2) * 20 + (p[3] < -0.1 || p[4] < -0.15 || p[3] > 1 || p[4] > 1.3 ? 1 : 0);
    };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    let best = [0, 0, 0, 0.2, 0.3], c0 = cost(best); for (let i = 0; i < 1400; i++) { const s = 0.9 * Math.pow(0.0035, i / 1400), p = best.map(x => x + rnd() * s * 1.6), c = cost(p); if (c < c0) { c0 = c; best = p; } }
    const [a, b, c] = fk(best); M.Finger0 = a; M.Finger01 = b; M.Finger02 = c;
  }
  // ---- skin of hand and forearm in grip space
  const nv = raw.P0.length / 3, kind = raw.B.map(b => { const m = new RegExp(`^Bip01 ${side} (\\w+)$`).exec(b.name); return !m ? 0 : m[1] === 'Hand' ? 1 : /^Finger/.test(m[1]) ? 2 : /^Fore/.test(m[1]) ? 3 : /^UpperArm/.test(m[1]) ? 4 : 0; }), mat = raw.B.map((b, i) => kind[i] === 2 ? M[b.name.replace(/^Bip01 [LR] /, '')] || null : null);
  const hw = new Float32Array(nv), fw = new Float32Array(nv); for (let i = 0; i < nv; i++) for (let k = 0; k < 4; k++) { const w = raw.SW[i * 4 + k], c = kind[raw.SI[i * 4 + k]]; if (c === 1 || c === 2) hw[i] += w; else if (c >= 3) fw[i] += w * (c === 3 ? 1 : 0.5); }
  const map = new Map(), ix = [], pos = [], nor = [], uv = [], si = [], sw = [], cl = [], acc = new V3(), nac = new V3();
  const add = i => {
    if (map.has(i)) return map.get(i); const p = toG(v.fromArray(raw.P0, i * 3)).clone(), n = v.fromArray(raw.N0, i * 3).applyQuaternion(q).clone(); acc.set(0, 0, 0); nac.set(0, 0, 0); let sum = 0;
    for (let k = 0; k < 4; k++) { const w = raw.SW[i * 4 + k]; if (w <= 0) continue; const m = mat[raw.SI[i * 4 + k]]; sum += w; if (m) { acc.addScaledVector(v.copy(p).applyMatrix4(m), w); nac.addScaledVector(v.copy(n).transformDirection(m), w); } else { acc.addScaledVector(p, w); nac.addScaledVector(n, w); } }
    acc.multiplyScalar(1 / sum); nac.normalize(); const id = pos.length / 3; map.set(i, id); pos.push(acc.x, acc.y, acc.z); nor.push(nac.x, nac.y, nac.z); uv.push(raw.UV[i * 2], raw.UV[i * 2 + 1]); cl.push(raw.cloth[i]);
    const h = hw[i] / Math.max(1e-6, hw[i] + fw[i]); si.push(0, 1, 0, 0); sw.push(h, 1 - h, 0, 0); return id;
  };
  for (let k = raw.group[0]; k < raw.group[0] + raw.group[1]; k += 3) { const t = [raw.IDX[k], raw.IDX[k + 1], raw.IDX[k + 2]]; if (t.every(i => hw[i] + fw[i] > 0.45)) ix.push(...t.map(add)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCloth', new THREE.Float32BufferAttribute(cl, 1)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(ix);
  return { geo: g, wrist: toG(W), elbow: toG(E), side };
}

// Both hands on a handle, as children of group g. Returns { aim(quat, pos, scale, elbows) } to point the forearms at the elbows.
function addGripHands(g, holds) {
  const tpl = Avatar.tpl[HAND_MODEL]; if (!tpl || !tpl.raw) return null;
  const T = tpl.T.body, mat = new THREE.MeshPhysicalMaterial({ map: T.map, normalMap: T.normalMap, roughnessMap: T.roughnessMap, roughness: 0.95, metalness: 0, ior: 1.4, specularIntensity: 0.45, side: THREE.DoubleSide });
  avSkinPatch(mat, 'v'); mat.customProgramCacheKey = () => 'kl-vm-hand';
  const arms = {}, dir = new V3(), w = new V3(), iq = new Q4(), one = new Q4();
  for (const side of Object.keys(holds)) {
    const H = gripHand(tpl.raw, side, holds[side]), hand = new THREE.Bone(), fore = new THREE.Bone(); fore.position.copy(H.wrist); g.add(hand, fore);
    const mesh = new THREE.SkinnedMesh(H.geo, mat); mesh.frustumCulled = false; g.add(mesh); mesh.bind(new THREE.Skeleton([hand, fore], [new THREE.Matrix4(), new THREE.Matrix4().makeTranslation(-H.wrist.x, -H.wrist.y, -H.wrist.z)]), new THREE.Matrix4());
    arms[side] = { fore, wrist: H.wrist, rest: H.elbow.clone().sub(H.wrist).normalize(), mesh };
  }
  return {
    arms,
    aim(quat, pos, scale, elbows) {
      iq.copy(quat).invert();
      for (const side in arms) {
        const a = arms[side]; w.copy(a.wrist).multiplyScalar(scale).applyQuaternion(quat).add(pos); dir.copy(elbows[side]).sub(w).normalize().applyQuaternion(iq);
        a.fore.quaternion.setFromUnitVectors(a.rest, dir); const ang = 2 * Math.acos(clamp(Math.abs(a.fore.quaternion.w), 0, 1)), lim = 1.15; if (ang > lim) a.fore.quaternion.slerp(one, 1 - lim / ang); // a wrist only bends so far
      }
    },
  };
}
