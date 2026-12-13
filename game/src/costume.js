'use strict';
// ---------------------------------------------------------------------------
// A baggy red-and-white striped bathing suit from the 1920s: short sleeves,
// legs to the knee, the same for everyone (admin mode, key O).
// The suit is painted by the clothing shader in blood.js. Every vertex knows
// which side of the sleeve and trouser hems it is on (aSuit.w: below 0.5 suit,
// above it bare skin, 3 = leave as it is, for hands and shoes), and how far the
// loose cloth of long sleeves and trousers has to come in to leave an arm or
// a shin (aSuit.xyz).
// ---------------------------------------------------------------------------
const Costume = {
  // once per body
  prepare(tpl) {
    if (tpl.suit) return tpl.suit;
    const geo = tpl.geo, r = tpl.rig, s = r.s, P = geo.attributes.position.array, SI = geo.attributes.skinIndex.array, SW = geo.attributes.skinWeight.array, UV = geo.attributes.uv.array, cl = geo.attributes.aCloth.array, ix = geo.index.array, nv = P.length / 3;
    const out = new Float32Array(nv * 4); for (let i = 0; i < nv; i++) out[i * 4 + 3] = 3;
    const dom = i => { let b = 0, w = -1; for (let k = i * 4; k < i * 4 + 4; k++) if (SW[k] > w) { w = SW[k]; b = SI[k]; } return b === AV_TOE_L ? BI.footL : b === AV_TOE_R ? BI.footR : b; };
    const par = Int32Array.from({ length: nv }, (_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, inB = new Uint8Array(nv), tris = new Map();
    for (const g of geo.groups) if (g.materialIndex === 1) for (let t = g.start; t < g.start + g.count; t += 3) { const a = find(ix[t]); par[find(ix[t + 1])] = a; par[find(ix[t + 2])] = a; inB[ix[t]] = inB[ix[t + 1]] = inB[ix[t + 2]] = 1; }
    for (const g of geo.groups) if (g.materialIndex === 1) for (let t = g.start; t < g.start + g.count; t += 3) { const a = find(ix[t]); tris.set(a, (tris.get(a) || 0) + 1); }
    const C = new Map(); // connected pieces of the clothing mesh and what they cover
    for (let i = 0; i < nv; i++) if (inB[i]) { const k = find(i); let c = C.get(k); if (!c) C.set(k, c = { n: 0, arm: 0, leg: 0, body: 0, y1: -9, t: tris.get(k) || 0 }); const d = PART_NAMES[dom(i)] || ''; c.n++; if (/^upperArm/.test(d)) c.arm++; else if (/^thigh/.test(d)) c.leg++; else if (/^(chest|abdomen|pelvis)/.test(d)) c.body++; c.y1 = Math.max(c.y1, P[i * 3 + 1]); }
    // shirts with short sleeves keep their own sleeve length; long ones are cut off above the elbow
    let low = 9; for (let i = 0; i < nv; i++) if (inB[i] && cl[i] > 0.5 && /^(upperArm|foreArm|hand)/.test(PART_NAMES[dom(i)] || '')) { const c = C.get(find(i)); if (c.arm > 5 || c.body > 20) low = Math.min(low, P[i * 3 + 1]); }
    const sleeve = low < 5 && low > r.elbowL.y - 0.05 * s ? low - 0.015 : lerp(r.shoulderL.y, r.elbowL.y, 0.62), hem = r.kneeL.y + 0.03 * s, neck = r.shoulderL.y - 0.03 * s, q = new V3(), a = new V3(), d = new V3();
    for (let i = 0; i < nv; i++) {
      if (!inB[i]) continue; const c = C.get(find(i)), n = PART_NAMES[dom(i)] || '', L = n.slice(-1), y = P[i * 3 + 1], o = i * 4; q.set(P[i * 3], y, P[i * 3 + 2]);
      const armV = /^(upperArm|foreArm|hand)/.test(n), legV = /^(thigh|shin|foot)/.test(n), loop = c.n === 20 && c.t === 18 && c.y1 < 1.05 * s; // loop: the inside of a cuff or trouser hem
      const pull = (A, B, rad) => { d.copy(B).sub(A); const len = d.length(); d.divideScalar(len); const t = q.clone().sub(A).dot(d); a.copy(A).addScaledVector(d, t); const v = q.clone().sub(a), l = v.length(), want = rad(t / len, v.z / (l || 1)); if (l > want) { v.multiplyScalar(want / l - 1); out[o] = v.x; out[o + 1] = v.y; out[o + 2] = v.z; } };
      if (loop) { out[o + 3] = 2; if (armV) pull(r['elbow' + L], r['wrist' + L], () => 0.004); else if (legV) pull(r['knee' + L], r['ankle' + L], () => 0.004); continue; }
      if (armV && (c.arm > 5 || c.body > 20)) {
        out[o + 3] = Math.min(2, 0.5 + (sleeve - y) * 12);
        if (cl[i] > 0.5 && y < sleeve + 0.005) pull(r['elbow' + L], r['wrist' + L], t => s * (t < 0 ? lerp(0.043, 0.05, clamp(-t * 2, 0, 1)) : lerp(0.043, 0.028, clamp(t, 0, 1.1))));
      } else if (legV && (c.leg > 5 || c.body > 20)) {
        out[o + 3] = Math.min(2, 0.5 + (hem - y) * 12);
        if (cl[i] > 0.5 && y < hem + 0.005) pull(r['knee' + L], r['ankle' + L], (t, z) => s * (t < 0 ? 0.058 : lerp(0.054, 0.036, clamp(t, 0, 1)) + 0.014 * Math.exp(-((t - 0.3) ** 2) / 0.04) * clamp(0.4 - z, 0, 1)));
      } else if (c.body || c.arm > 5 || c.leg > 5) out[o + 3] = cl[i] < 0.5 && y > neck ? 3 : -1;
      else if (!/^(hand|foreArm|foot|shin)/.test(n)) out[o + 3] = -1;
    }
    geo.setAttribute('aSuit', new THREE.Float32BufferAttribute(out, 4));
    return tpl.suit = { skin: this.skinTone(tpl, UV, ix, geo, SI, SW) };
  },
  // this person's own skin colour, from the back of the hands
  skinTone(tpl, UV, ix, geo, SI, SW) {
    const c = new THREE.Color(); try {
      const W = 256, { ctx } = makeCanvas(W); ctx.drawImage(tpl.T.body.image, 0, 0, W, W); const px = ctx.getImageData(0, 0, W, W).data; const l = [];
      for (const g of geo.groups) if (g.materialIndex === 1) for (let k = g.start; k < g.start + g.count; k++) { const i = ix[k], b = SI[i * 4]; if ((b !== BI.handL && b !== BI.handR) || SW[i * 4] < 0.9) continue; const x = clamp(Math.round(UV[i * 2] * (W - 1)), 0, W - 1), y = clamp(Math.round((1 - UV[i * 2 + 1]) * (W - 1)), 0, W - 1), o = (y * W + x) * 4; l.push([px[o] + px[o + 1] + px[o + 2], px[o], px[o + 1], px[o + 2]]); }
      l.sort((p, q) => p[0] - q[0]); const m = l.slice(Math.floor(l.length * 0.45), Math.ceil(l.length * 0.8)), av = k => m.reduce((p, e) => p + e[k], 0) / m.length / 255; if (m.length) return c.setRGB(av(1), av(2) * 0.93, av(3) * 0.86, THREE.SRGBColorSpace); // fabric has no light glowing through it as skin does: a little warmer
    } catch (e) { /* pixels unreadable: use a neutral tone */ }
    return c.setRGB(0.72, 0.53, 0.43, THREE.SRGBColorSpace);
  },
  can(h) { return !h.isDummy && !!h.avatar && !!h.blood && !h.removed && (!h.cutS || !!h.vis.mesh.geometry.attributes.aSuit); },
  toggle(h) {
    const u = h.blood.U, on = u.uSuit.value < 0.5;
    if (on) u.uSuitSkin.value.copy(this.prepare(h.avatar).skin);
    u.uSuit.value = on ? 1 : 0; return on;
  },
};
