'use strict';
// ---------------------------------------------------------------------------
// Realistic test subjects from the Microsoft Rocketbox avatar library
// (MIT License, Copyright (c) 2020 Microsoft), packed in assets/avatar_*.js.
// - On load each avatar is re-posed from its A-pose to the ragdoll's standing
//   rest pose (arms hanging, legs straight, feet forward).
// - The ragdoll is built from the avatar's own joint positions, so the physics
//   body matches the visible body.
// - Its 80 bones are folded onto the 16 ragdoll parts plus two eye bones;
//   facial shapes give blinking, pained expressions and a slack jaw.
// The crash dummy keeps the procedural body (humanMesh.js).
// ---------------------------------------------------------------------------
const AV_EYE_R = 16, AV_EYE_L = 17, AV_TOE_L = 18, AV_TOE_R = 19, AV_AUX = 20; // extra bones after the 16 body parts
// where each A-pose limb segment points once the subject stands at rest (left side; x mirrored for right)
// legs ('sag'): only the sideways splay is removed, so the forward/back lean of the model's stance (and its balance) is kept
const AV_TARGET = { UpperArm: [0.15, -0.988, 0.02], Forearm: [0.05, -0.993, 0.1], Hand: [0.01, -0.995, 0.1], Thigh: ['sag', 0.015], Calf: ['sag', 0], Foot: 'flat' };
const AV_NEXT = { UpperArm: 'Forearm', Forearm: 'Hand', Hand: 'Finger2', Thigh: 'Calf', Calf: 'Foot', Foot: 'Toe0' };

function avPartOf(name) {
  if (name === 'Bip01 REye') return AV_EYE_R;
  if (name === 'Bip01 LEye') return AV_EYE_L;
  const m = /^Bip01 ([LR]) (\w+)$/.exec(name);
  if (m) {
    const s = m[1], seg = m[2];
    if (seg === 'Clavicle') return BI.chest;
    if (seg === 'UpperArm') return BI['upperArm' + s];
    if (seg === 'Forearm') return BI['foreArm' + s];
    if (seg === 'Hand' || /^Finger/.test(seg)) return BI['hand' + s];
    if (seg === 'Thigh') return BI['thigh' + s];
    if (seg === 'Calf') return BI['shin' + s];
    if (/^Toe/.test(seg)) return s === 'L' ? AV_TOE_L : AV_TOE_R;
    if (seg === 'Foot') return BI['foot' + s];
  }
  if (/^Bip01 (Pelvis|Spine\d?)$/.test(name)) return 'torso';
  if (name === 'Bip01 Neck') return 'neck';
  return BI.head; // head and all face bones
}

function avDecode(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}
function avBuf(buf, meta, name) {
  const e = meta.buffers[name]; if (!e) return null;
  const [off, n, fmt] = e;
  return fmt === 'f' ? new Float32Array(buf, off, n) : fmt === 'B' ? new Uint8Array(buf, off, n) : fmt === 'H' ? new Uint16Array(buf, off, n) : new Uint32Array(buf, off, n);
}
function avImage(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image failed')); im.src = src; });
}

// Pictures are unpacked in the background, all at the same time, while the rest of the game is being prepared.
// three.js flips pictures itself, but not ready-made bitmaps, so those are flipped here.
const avPics = new Map();
function avPicture(src) {
  let p = avPics.get(src); if (p) return p;
  p = avImage(src).then(async im => { let bmp = null; try { bmp = await createImageBitmap(im, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch (e) { /* use the picture itself */ } return { im, bmp }; });
  avPics.set(src, p); return p;
}

async function prepareAvatar(key, data) {
  const meta = data.meta, buf = avDecode(data.bin), nv = meta.vertexCount;
  const P0 = avBuf(buf, meta, 'position'), N0 = avBuf(buf, meta, 'normal'), UV = avBuf(buf, meta, 'uv');
  const SI = avBuf(buf, meta, 'skinIndex'), SW = avBuf(buf, meta, 'skinWeight'), IDX = avBuf(buf, meta, 'index');
  // ---- bones, in parent-first order
  const B = meta.bones.map(b => ({ name: b.name, parent: b.parent, head: new V3(b.head[0], b.head[1], b.head[2]) }));
  const bi = {}; B.forEach((b, i) => bi[b.name] = i);
  const depth = b => b.parent ? 1 + depth(B[bi[b.parent]]) : 0;
  const order = B.map((b, i) => i).sort((a, b) => depth(B[a]) - depth(B[b]));
  const Q = [], M = [];
  for (const i of order) {
    const b = B[i], p = b.parent ? bi[b.parent] : -1;
    const Qp = p >= 0 ? Q[p] : new Q4(), Mp = p >= 0 ? M[p] : new THREE.Matrix4();
    const q = Qp.clone();
    const m = /^Bip01 ([LR]) (\w+)$/.exec(b.name);
    if (m && AV_TARGET[m[2]]) {
      const nb = B[bi['Bip01 ' + m[1] + ' ' + AV_NEXT[m[2]]]];
      const cur = nb.head.clone().sub(b.head).applyQuaternion(Qp).normalize();
      const t = AV_TARGET[m[2]], sx = m[1] === 'L' ? 1 : -1;
      const tg = t === 'flat' ? new V3(0, cur.y, Math.hypot(cur.x, cur.z)).normalize()
        : t[0] === 'sag' ? new V3(t[1] * sx, cur.y, cur.z).normalize() : new V3(t[0] * sx, t[1], t[2]).normalize();
      q.premultiply(new Q4().setFromUnitVectors(cur, tg));
    }
    b.rest = b.head.clone().applyMatrix4(Mp);
    Q[i] = q;
    M[i] = new THREE.Matrix4().makeTranslation(b.rest.x, b.rest.y, b.rest.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-b.head.x, -b.head.y, -b.head.z));
  }
  // ---- re-pose vertices, normals and facial shapes (linear blend skinning with the original weights)
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  const v = new V3(), t = new V3(), acc = new V3(), nacc = new V3();
  for (let i = 0; i < nv; i++) {
    acc.set(0, 0, 0); nacc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = SW[i * 4 + k]; if (w <= 0) continue;
      const bix = SI[i * 4 + k];
      acc.addScaledVector(t.fromArray(P0, i * 3).applyMatrix4(M[bix]), w);
      nacc.addScaledVector(t.fromArray(N0, i * 3).applyQuaternion(Q[bix]), w);
    }
    acc.toArray(pos, i * 3); nacc.normalize().toArray(nor, i * 3);
  }
  const rotDelta = (i, d) => { acc.set(0, 0, 0); for (let k = 0; k < 4; k++) { const w = SW[i * 4 + k]; if (w > 0) acc.addScaledVector(t.copy(d).applyQuaternion(Q[SI[i * 4 + k]]), w); } return acc; };
  const restOf = n => B[bi[n]].rest.clone();
  // ---- rig (rest-pose joints) and torso split heights
  let top = -1e9; for (let i = 0; i < nv; i++) top = Math.max(top, pos[i * 3 + 1]);
  const s = top / 1.8;
  const r = { s, top };
  for (const L of ['L', 'R']) {
    r['hip' + L] = restOf(`Bip01 ${L} Thigh`); r['knee' + L] = restOf(`Bip01 ${L} Calf`); r['ankle' + L] = restOf(`Bip01 ${L} Foot`); r['toe' + L] = restOf(`Bip01 ${L} Toe0`);
    r['shoulder' + L] = restOf(`Bip01 ${L} UpperArm`); r['elbow' + L] = restOf(`Bip01 ${L} Forearm`); r['wrist' + L] = restOf(`Bip01 ${L} Hand`);
  }
  const neckB = restOf('Bip01 Neck'), headB = restOf('Bip01 Head');
  r.neck = neckB.clone().lerp(headB, 0.35); r.neck.x = 0;
  r.chinY = headB.y - 0.005; r.neckB = neckB.clone(); r.headB = headB.clone();
  const d0 = buildHumanDef({ s, sw: 1, hw: 1 });
  const J0 = {}; d0.joints.forEach(j => J0[j.name] = j.pos);
  r.hip0 = J0.hipL.y; r.neck0 = J0.neck.y; r.hipY = (r.hipL.y + r.hipR.y) / 2;
  r.mapY = y => r.hipY + (y - r.hip0) / (r.neck0 - r.hip0) * (r.neck.y - r.hipY);
  const sp1 = r.mapY(J0.spine1.y), sp2 = r.mapY(J0.spine2.y);
  // ---- fold the 80 bones onto ragdoll parts (+2 eye bones)
  const partOf = B.map(b => avPartOf(b.name));
  const sIdx = new Uint16Array(nv * 4), sWt = new Float32Array(nv * 4), dom = new Uint8Array(nv);
  const accW = new Float32Array(AV_AUX);
  for (let i = 0; i < nv; i++) {
    accW.fill(0);
    const y = pos[i * 3 + 1];
    for (let k = 0; k < 4; k++) {
      const w = SW[i * 4 + k]; if (w <= 0) continue;
      const p = partOf[SI[i * 4 + k]];
      if (p === 'torso') {
        const wp = 1 - smoothstep(sp1 - 0.04, sp1 + 0.04, y), wc = smoothstep(sp2 - 0.05, sp2 + 0.05, y);
        accW[BI.pelvis] += w * wp; accW[BI.chest] += w * wc; accW[BI.abdomen] += w * Math.max(0, 1 - wp - wc);
      } else if (p === 'neck') {
        const wh = smoothstep(r.neck.y - 0.03, r.neck.y + 0.05, y);
        accW[BI.head] += w * wh; accW[BI.chest] += w * (1 - wh);
      } else accW[p] += w;
    }
    const top4 = Array.from(accW, (w, j) => [w, j]).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const sum = top4.reduce((a, e) => a + e[0], 0) || 1;
    top4.forEach((e, k) => { sIdx[i * 4 + k] = e[1]; sWt[i * 4 + k] = e[0] / sum; });
    dom[i] = top4[0][1] === AV_TOE_L ? BI.footL : top4[0][1] === AV_TOE_R ? BI.footR : top4[0][1];
  }
  // ---- bounds of hands, feet and head from the re-posed mesh
  const box = j => { const b = new THREE.Box3(); for (let i = 0; i < nv; i++) if (dom[i] === j) b.expandByPoint(t.fromArray(pos, i * 3)); return b; };
  for (const L of ['L', 'R']) { r['hand' + L] = box(BI['hand' + L]); r['foot' + L] = box(BI['foot' + L]); }
  const eyeR = restOf('Bip01 REye'), eyeL = restOf('Bip01 LEye');
  // cranium centre sits about 8.5 cm behind the eyes (hair such as a ponytail would skew a bounds-based estimate)
  r.headPos = new V3(0, top - 0.13 * s, (eyeR.z + eyeL.z) / 2 - 0.085 * s - 0.012 * s);
  // ---- textures
  const tex = {}, pics = {}, files = data.tex;
  const mk = async (name, srgb) => {
    if (!files[name]) return null;
    const { im, bmp } = await avPicture(files[name]); avPics.delete(files[name]);
    const tx = new THREE.Texture(bmp || im); tx.flipY = !bmp; pics[name] = im; tx.needsUpdate = true; tx.anisotropy = G.maxAniso || 4;
    if (srgb) tx.colorSpace = THREE.SRGBColorSpace;
    tex[name] = tx; return tx;
  };
  const mt = meta.matTex, matNames = meta.materials;
  const T = {};
  for (let mi = 0; mi < matNames.length; mi++) {
    const list = mt[matNames[mi]] || [], base = f => f.replace(/\.tga$/i, '');
    const col = list.find(f => /_color\.tga$/i.test(f)), nrm = list.find(f => /_normal\.tga$/i.test(f)), spc = list.find(f => /_specular\.tga$/i.test(f));
    const kind = /opacity/i.test(matNames[mi]) ? 'hair' : /head/i.test(matNames[mi]) ? 'head' : 'body';
    T[kind] = {
      map: col ? await mk(base(col) + (kind === 'hair' ? '.png' : '.jpg'), true) : null,
      normalMap: nrm ? await mk(base(nrm) + '.jpg', false) : null,
      roughnessMap: spc ? await mk(base(spc) + '_rough.jpg', false) : null,
    };
    T[kind].image = col ? pics[base(col) + (kind === 'hair' ? '.png' : '.jpg')] : null;
  }
  // ---- per-vertex cloth mask for the body material, from the colour texture (skin tones vs fabric)
  const cloth = new Float32Array(nv);
  const bodyGroup = meta.groups.find(g => /body/i.test(matNames[g[2]])), headGroup = meta.groups.find(g => /head/i.test(matNames[g[2]]));
  const W = 512;
  const readPx = (img) => {
    const c = document.createElement('canvas'); c.width = c.height = W;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, W, W);
    return ctx.getImageData(0, 0, W, W).data;
  };
  let px = null, hpx = null;
  if (bodyGroup && T.body && T.body.image) {
    try { px = readPx(T.body.image); if (headGroup && T.head && T.head.image) hpx = readPx(T.head.image); }
    catch (e) { // pixels unreadable here: treat the whole body material as clothing
      px = null; for (let k = bodyGroup[0]; k < bodyGroup[0] + bodyGroup[1]; k++) cloth[IDX[k]] = 1;
    }
  }
  if (px) {
    const sample = (P, u, vv, out) => {
      let rr = 0, gg = 0, bb = 0, n = 0;
      const x0 = Math.round(u * (W - 1)), y0 = Math.round((1 - vv) * (W - 1));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = clamp(x0 + dx, 0, W - 1), y = clamp(y0 + dy, 0, W - 1), o = (y * W + x) * 4;
        rr += P[o]; gg += P[o + 1]; bb += P[o + 2]; n++;
      }
      out[0] = rr / (n * 255); out[1] = gg / (n * 255); out[2] = bb / (n * 255); return out;
    };
    // broad skin-tone test: red > green > blue, green clearly above blue (pink/salmon fabric has green <= blue,
    // khaki a large green-blue gap) and not strongly saturated (red fabric)
    const toneOk = (c) => c[0] > 0.12 && c[0] > c[1] && (c[1] - c[2]) > 0.01 && (c[0] - c[1]) > 1.25 * (c[1] - c[2]) && (c[0] - c[1]) > 0.09 * c[0] && c[1] > 0.45 * c[0];
    // this person's own skin colour, from the face texture
    const ref = [0, 0, 0], tmp = [0, 0, 0]; let rn = 0;
    if (hpx) for (let k = headGroup[0]; k < headGroup[0] + headGroup[1]; k++) {
      const i = IDX[k]; sample(hpx, UV[i * 2], UV[i * 2 + 1], tmp);
      if (toneOk(tmp)) { ref[0] += tmp[0]; ref[1] += tmp[1]; ref[2] += tmp[2]; rn++; }
    }
    const hasRef = rn > 50;
    if (hasRef) { ref[0] /= rn; ref[1] /= rn; ref[2] /= rn; }
    const refS = ref[0] + ref[1] + ref[2], refL = 0.3 * ref[0] + 0.59 * ref[1] + 0.11 * ref[2];
    const isSkin = (u, vv) => {
      const c = sample(px, u, vv, tmp);
      if (!toneOk(c)) return false;
      if (!hasRef) return true;
      const s = c[0] + c[1] + c[2] || 1, L = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
      const dr = c[0] / s - ref[0] / refS, dg = c[1] / s - ref[1] / refS;
      return Math.hypot(dr, dg) < 0.05 && L > refL * 0.55 && L < refL * 1.7; // close in hue and brightness (brown leather, khaki fail)
    };
    const inBody = new Uint8Array(nv);
    for (let k = bodyGroup[0]; k < bodyGroup[0] + bodyGroup[1]; k++) inBody[IDX[k]] = 1;
    for (let i = 0; i < nv; i++) if (inBody[i]) cloth[i] = isSkin(UV[i * 2], UV[i * 2 + 1]) ? 0 : 1;
    // UV islands (connected pieces) are usually all fabric or all skin: a clear majority decides the whole island,
    // which removes stray patches such as dark shirt stripes read as skin
    const par = new Int32Array(nv).map((_, i) => i);
    const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (let k = bodyGroup[0]; k < bodyGroup[0] + bodyGroup[1]; k += 3) {
      const a = find(IDX[k]), b = find(IDX[k + 1]), c2 = find(IDX[k + 2]); par[b] = a; par[find(c2)] = a;
    }
    const isl = new Map();
    for (let i = 0; i < nv; i++) if (inBody[i]) { const r0 = find(i), e = isl.get(r0) || [0, 0]; e[0] += cloth[i]; e[1]++; isl.set(r0, e); }
    for (let i = 0; i < nv; i++) if (inBody[i]) { const e = isl.get(find(i)), f = e[0] / e[1]; if (f > 0.7) cloth[i] = 1; else if (f < 0.3) cloth[i] = 0; }
  }
  // ---- facial shapes: 0 blink, 1 pain, 2 jaw open
  const morph = (names) => {
    const out = new Float32Array(nv * 3);
    for (const [nm, k] of names) {
      const ii = avBuf(buf, meta, 'm:' + nm + ':i'), dd = avBuf(buf, meta, 'm:' + nm + ':d'); if (!ii) continue;
      for (let j = 0; j < ii.length; j++) {
        const d = rotDelta(ii[j], v.set(dd[j * 3], dd[j * 3 + 1], dd[j * 3 + 2]));
        out[ii[j] * 3] += d.x * k; out[ii[j] * 3 + 1] += d.y * k; out[ii[j] * 3 + 2] += d.z * k;
      }
    }
    return new THREE.Float32BufferAttribute(out, 3);
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(UV), 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWt, 4));
  geo.setAttribute('aCloth', new THREE.Float32BufferAttribute(cloth, 1));
  geo.setIndex(new THREE.BufferAttribute(IDX instanceof Uint32Array ? new Uint32Array(IDX) : new Uint16Array(IDX), 1));
  // material order used by the game: 0 head (skin), 1 body (skin + clothing), 2 hair
  const slot = n => /opacity/i.test(n) ? 2 : /head/i.test(n) ? 0 : 1;
  for (const g of meta.groups) geo.addGroup(g[0], g[1], slot(matNames[g[2]]));
  geo.morphAttributes.position = [
    morph([['AK_09_EyeBlinkLeft', 1], ['AK_10_EyeBlinkRight', 1]]),
    morph([['AK_01_BrowDownLeft', 0.55], ['AK_02_BrowDownRight', 0.55], ['AK_03_BrowInnerUp', 0.6], ['AK_19_EyeSquintLeft', 0.7], ['AK_20_EyeSquintRight', 0.7],
      ['AK_50_NoseSneerLeft', 0.45], ['AK_51_NoseSneerRight', 0.45], ['AK_46_MouthStretchLeft', 0.45], ['AK_47_MouthStretchRight', 0.45],
      ['AK_48_MouthUpperUpLeft', 0.35], ['AK_49_MouthUpperUpRight', 0.35], ['AK_30_MouthFrownLeft', 0.3], ['AK_31_MouthFrownRight', 0.3]]),
    morph([['AK_25_JawOpen', 1]]),
  ];
  geo.morphTargetsRelative = true;
  geo.computeBoundingSphere();
  const raw = key === HAND_MODEL && bodyGroup ? { B, bi, P0, N0, UV, SI, SW, IDX, cloth, group: bodyGroup } : null; // kept for the player's own hands
  return { key, gender: key.replace(/\d+$/, ''), geo, T, rig: r, eyes: [eyeR, eyeL], top, nv, raw };
}

// skin shading for avatar materials: wrapped per-channel diffuse (subsurface look), faded out on clothing
function avSkinPatch(m, mode) {
  m.onBeforeCompile = (sh) => {
    const fade = mode === 'v' ? '(1.0 - vCloth)' : mode === 'cloth' ? '0.0' : '1.0';
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
      `float sNL = dot( geometryNormal, directLight.direction );
	vec3 sW = vec3( 0.5, 0.21, 0.13 ) * ${fade};
	vec3 sIrr = clamp( ( vec3( sNL ) + sW ) / ( 1.0 + sW ), 0.0, 1.0 );
	sIrr = mix( sIrr, sIrr * sIrr * ( 3.0 - 2.0 * sIrr ), 0.4 );
	reflectedLight.directDiffuse += sIrr * directLight.color * BRDF_Lambert( material.diffuseColor );`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', chunk);
    // close up: pores in the skin, the weave of the cloth (faded out with distance, so nothing shimmers far away)
    const cw = mode === 'v' ? 'vCloth' : mode === 'cloth' ? '1.0' : '0.0';
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  #ifdef USE_NORMALMAP
  { float nearK = clamp(1.7 - length(vViewPosition) / 1.1, 0.0, 1.0);
    if (nearK > 0.0) {
      float cwk = ${cw};
      vec2 q = vNormalMapUv * mix(1300.0, 1800.0, cwk), iq = floor(q), fq = fract(q);
      float hs = fract(sin(dot(iq, vec2(127.1, 311.7))) * 43758.5453), pore = smoothstep(0.72, 0.98, hs) * smoothstep(0.5, 0.1, length(fq - 0.5));
      float fineS = fract(sin(dot(floor(q * 0.37), vec2(41.3, 289.1))) * 15731.743);
      float weave = (sin(q.x * 3.14159) * 0.5 + 0.5) * (sin(q.y * 3.14159 + step(0.5, fract(q.x * 0.5)) * 3.14159) * 0.5 + 0.5);
      float hh = mix(-pore * 0.8 + fineS * 0.25, weave, cwk);
      vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
      vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
      vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
      float aa = 1.0 - smoothstep(0.18, 0.45, length(fwidth(q)));
      normal = normalize(abs(det) * normal - grad * mix(0.00018, 0.00028, cwk) * nearK * aa);
    } }
  #endif`);
    if (mode === 'v') {
      sh.vertexShader = 'attribute float aCloth;\nvarying float vCloth;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCloth = aCloth;');
      sh.fragmentShader = '#define KL_VCLOTH\nvarying float vCloth;\n' + sh.fragmentShader;
    }
  };
}

function avatarMaterials(tpl) {
  const T = tpl.T;
  const head = new THREE.MeshPhysicalMaterial({
    map: T.head.map, normalMap: T.head.normalMap, roughnessMap: T.head.roughnessMap, roughness: 0.92, metalness: 0, ior: 1.4, specularIntensity: 0.6,
    sheen: 0.15, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.86, 0.72, 0.66),
  });
  head.userData.klKey = 'kl-av-head'; avSkinPatch(head, 'skin');
  const body = new THREE.MeshPhysicalMaterial({
    map: T.body.map, normalMap: T.body.normalMap, roughnessMap: T.body.roughnessMap, roughness: 0.95, metalness: 0, ior: 1.4, specularIntensity: 0.45,
  });
  body.userData.klKey = 'kl-av-body'; avSkinPatch(body, 'v');
  const mats = [head, body];
  if (T.hair && T.hair.map) { // hair cards (some avatars have their hair in the head texture only)
    const hair = new THREE.MeshPhysicalMaterial({
      map: T.hair.map, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, specularIntensity: 0.5,
      sheen: 0.5, sheenRoughness: 0.4, sheenColor: new THREE.Color(0.45, 0.4, 0.35),
    });
    hair.userData.klKey = 'kl-av-hair';
    mats.push(hair);
  }
  for (const m of mats) { const k = m.userData.klKey; m.customProgramCacheKey = () => k; }
  return mats;
}

// ---------------------------------------------------------------- heights and builds
// [height, build, clothing tint]. Build: -1 slim .. 1 heavy. The same list for everyone.
const AV_LOOKS = [[1, 0, [1, 1, 1]], [0.94, 0.35, [0.62, 0.74, 1]], [1.05, -0.55, [1, 0.74, 0.64]], [1.01, 1, [0.66, 0.68, 0.7]], [0.965, -0.7, [0.74, 0.95, 0.74]], [1.075, 0.5, [1, 0.9, 0.66]], [0.92, 0, [0.86, 0.74, 1]], [0.985, 0.7, [1, 1, 1]]];
// how much thicker each part gets: mostly belly, arms and legs [heavy, slim]
const AV_GIRTH = { abdomen: [0.24, 0.07], pelvis: [0.07, 0.04], chest: [0.06, 0.045], upperArm: [0.17, 0.11], foreArm: [0.1, 0.08], thigh: [0.12, 0.09], shin: [0.09, 0.07] };
const avGirth = (n, b) => { const g = AV_GIRTH[n.replace(/[LR]$/, '')]; return g ? (b > 0 ? g[0] * b : g[1] * b) : 0; };
function avVariant(t, look) {
  const [k, b, tint] = AV_LOOKS[look], r = t.rig, A = t.geo.attributes, P = A.position.array, SI = A.skinIndex.array, SW = A.skinWeight.array, nv = t.nv, pos = new Float32Array(P.length);
  // thicken around the axis of each part, blended with the skin weights so there are no seams
  const ends = {}; for (const L of ['L', 'R']) Object.assign(ends, { ['upperArm' + L]: [r['shoulder' + L], r['elbow' + L]], ['foreArm' + L]: [r['elbow' + L], r['wrist' + L]], ['thigh' + L]: [r['hip' + L], r['knee' + L]], ['shin' + L]: [r['knee' + L], r['ankle' + L]] });
  const mz = { n: 0, z: 0 }; for (let i = 0; i < nv; i++) if (SI[i * 4] === BI.abdomen && SW[i * 4] > 0.6) { mz.n++; mz.z += P[i * 3 + 2]; } const cz = mz.n ? mz.z / mz.n : 0, info = PART_NAMES.map(n => { const g = avGirth(n, b), e = ends[n]; return g ? { g, a: e ? e[0] : null, d: e ? e[1].clone().sub(e[0]).normalize() : null } : null; });
  const p = new V3(), q = new V3();
  for (let i = 0; i < nv; i++) {
    p.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let x = p.x, y = p.y, z = p.z;
    for (let c = 0; c < 4; c++) { const w = SW[i * 4 + c], f = w > 0 ? info[SI[i * 4 + c]] : null; if (!f) continue; if (f.a) { q.copy(p).sub(f.a); q.addScaledVector(f.d, -q.dot(f.d)); } else q.set(p.x, 0, p.z - cz); x += q.x * f.g * w; y += q.y * f.g * w; z += q.z * f.g * w; }
    pos[i * 3] = x * k; pos[i * 3 + 1] = y * k; pos[i * 3 + 2] = z * k;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); for (const n of ['normal', 'uv', 'skinIndex', 'skinWeight', 'aCloth']) geo.setAttribute(n, A[n]); geo.setIndex(t.geo.index); for (const g of t.geo.groups) geo.addGroup(g.start, g.count, g.materialIndex);
  geo.morphAttributes.position = t.geo.morphAttributes.position.map(m => new THREE.BufferAttribute(m.array.map(v => v * k), 3)); geo.morphTargetsRelative = true; geo.computeBoundingSphere();
  const rig = {}; for (const n in r) { const v = r[n]; rig[n] = v && v.isVector3 ? v.clone().multiplyScalar(k) : v && v.isBox3 ? new THREE.Box3(v.min.clone().multiplyScalar(k), v.max.clone().multiplyScalar(k)) : typeof v === 'number' ? v * k : v; } rig.mapY = y => k * r.mapY(y / k);
  const n = { key: t.key, gender: t.gender, geo, T: t.T, rig, eyes: t.eyes.map(e => e.clone().multiplyScalar(k)), top: t.top * k, nv, raw: null, from: t, scale: k, build: b, tint }; if (typeof Gore !== 'undefined') Gore.cutFor(n); return n;
}

// physics definition from the avatar's own joints (same structure as buildHumanDef)
function avatarDef(tpl, P) {
  const r = tpl.rig, s = r.s;
  const d = buildHumanDef(Object.assign({}, P, { s, sw: 1, hw: 1 }));
  const J = {}; d.joints.forEach(j => J[j.name] = j);
  const J0 = {}; d.joints.forEach(j => J0[j.name] = j.pos.clone());
  const kT = (r.neck.y - r.hipY) / (r.neck0 - r.hip0);
  for (const n of ['pelvis', 'abdomen', 'chest']) {
    const p = d.parts[n]; p.pos.set(0, r.mapY(p.pos.y), 0);
    for (const sh of p.shapes) { if (sh.h) sh.h[1] *= kT; sh.o[1] *= kT; }
  }
  J.spine1.pos.set(0, r.mapY(J0.spine1.y), 0); J.spine2.pos.set(0, r.mapY(J0.spine2.y), 0);
  J.neck.pos.copy(r.neck);
  d.parts.head.pos.copy(r.headPos);
  const seg = (part, a, b, a0, b0) => {
    const p = d.parts[part], L0 = a0.distanceTo(b0), dir = b.clone().sub(a), L = dir.length(); dir.normalize();
    p.pos.copy(a).add(b).multiplyScalar(0.5);
    const k = L / L0;
    for (const sh of p.shapes) { const tt = -sh.o[1] * k; sh.o = [dir.x * tt + sh.o[0], dir.y * tt, dir.z * tt + sh.o[2]]; }
  };
  const boxPart = (part, bx, sx, sy, sz_) => {
    const p = d.parts[part], c = bx.getCenter(new V3()), sz = bx.getSize(new V3());
    p.pos.copy(c);
    p.shapes = [{ t: 'box', h: [Math.max(0.012, sz.x * 0.5 * sx), Math.max(0.02, sz.y * 0.5 * sy), Math.max(0.02, sz.z * 0.5 * sz_)], o: [0, 0, 0] }];
  };
  for (const L of ['L', 'R']) {
    seg('upperArm' + L, r['shoulder' + L], r['elbow' + L], J0['shoulder' + L], J0['elbow' + L]);
    seg('foreArm' + L, r['elbow' + L], r['wrist' + L], J0['elbow' + L], J0['wrist' + L]);
    seg('thigh' + L, r['hip' + L], r['knee' + L], J0['hip' + L], J0['knee' + L]);
    seg('shin' + L, r['knee' + L], r['ankle' + L], J0['knee' + L], J0['ankle' + L]);
    boxPart('hand' + L, r['hand' + L], 0.85, 0.85, 0.85);
    boxPart('foot' + L, r['foot' + L], 0.9, 1, 0.95);
    { // solid from heel to ball; the toes are a small raised ball, so the foot can roll over them
      const p = d.parts['foot' + L], bx = r['foot' + L], z0 = bx.min.z + 0.006, z1 = r['toe' + L].z + 0.012, hx = p.shapes[0].h[0], hy = p.shapes[0].h[1], tr = Math.min(0.03, hx * 0.7);
      p.shapes = [{ t: 'box', h: [hx, hy, (z1 - z0) / 2], o: [0, 0, (z0 + z1) / 2 - p.pos.z] }, { t: 'sphere', r: tr, o: [0, bx.min.y + 0.026 + tr - p.pos.y, z1 + tr * 0.2 - p.pos.z] }];
    }
    J['shoulder' + L].pos.copy(r['shoulder' + L]); J['elbow' + L].pos.copy(r['elbow' + L]); J['wrist' + L].pos.copy(r['wrist' + L]);
    J['hip' + L].pos.copy(r['hip' + L]); J['knee' + L].pos.copy(r['knee' + L]); J['ankle' + L].pos.copy(r['ankle' + L]);
  }
  if (tpl.build) { // heavier or slimmer: shapes, weight and the strength to carry it
    const w = 1 + (tpl.build > 0 ? 0.3 : 0.14) * tpl.build; for (const n in d.parts) { const p = d.parts[n], g = 1 + avGirth(n, tpl.build); p.mass *= w; for (const sh of p.shapes) { if (sh.r) sh.r *= g; if (sh.h) { sh.h[0] *= g; sh.h[2] *= g; } } }
    for (const j of d.joints) j.torque *= w; d.massTotal *= w;
  }
  d.standHeight = d.parts.pelvis.pos.y;
  d.neckY = r.chinY; d.neckJ = r.neck.clone(); d.avatar = tpl.key;
  return d;
}

const Avatar = {
  tpl: {},
  preload() { for (const a of Object.values(window.KL_AVATARS || {})) for (const k in a.tex) avPicture(a.tex[k]).catch(() => {}); },
  async load() {
    const all = window.KL_AVATARS || {};
    for (const k of Object.keys(all)) {
      try {
        this.tpl[k] = await prepareAvatar(k, all[k]);
        if (typeof Gore !== 'undefined') Gore.cutFor(this.tpl[k]); // neck cut data and the aGone attribute, before any shader is built
      } catch (e) { console.warn('Avatar ' + k + ' failed to load; using the procedural body', e); }
    }
  },
  // a body for a new subject: the person of that gender who is least present in the lab right now (ties at random)
  get(variant) {
    const list = Object.values(this.tpl).filter(t => t.gender === variant);
    if (!list.length) return null;
    const used = {}; for (const h of (G.humans || [])) if (h.avatar) used[h.avatar.key] = (used[h.avatar.key] || 0) + 1;
    const least = Math.min(...list.map(t => used[t.key] || 0));
    return pick(list.filter(t => (used[t.key] || 0) === least));
  },
  // one of the heights and builds, made the first time it is needed
  vary(t) {
    if (!t) return t; const l = t.looks || (t.looks = [t]), used = AV_LOOKS.map((_, i) => G.humans.filter(h => h.look3 === i && h.avatar && h.avatar.key === t.key).length), least = Math.min(...used), i = pick(used.map((n, k) => n === least ? k : -1).filter(k => k >= 0));
    this.last = i; return l[i] || (l[i] = avVariant(t, i));
  },
  // the standard look for a gender (spawn-menu picture)
  first(variant) { return this.tpl[variant] || Object.values(this.tpl).find(t => t.gender === variant) || null; },
  buildVis(tpl, def) {
    const root = new THREE.Group();
    const bones = PART_NAMES.map(n => { const b = new THREE.Bone(); b.position.copy(def.parts[n].pos); root.add(b); return b; });
    const eyes = tpl.eyes.map(p => { const e = new THREE.Bone(); e.position.copy(p).sub(def.parts.head.pos); bones[BI.head].add(e); return e; });
    const toes = ['L', 'R'].map(L => { const e = new THREE.Bone(); e.position.copy(tpl.rig['toe' + L]).sub(def.parts['foot' + L].pos); bones[BI['foot' + L]].add(e); return e; });
    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones.concat(eyes, toes));
    const mats = avatarMaterials(tpl);
    const mesh = new THREE.SkinnedMesh(tpl.geo, mats);
    mesh.bind(skeleton);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    root.add(mesh);
    const attach = new THREE.Group(); root.add(attach);
    return { root, mesh, bones, skeleton, attach, eyes, toes, lids: [mesh], mats, face: true, shared: true, clothModes: [false, 'v', true].slice(0, mats.length), headInfo: null };
  },
};
