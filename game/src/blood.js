'use strict';
// ---------------------------------------------------------------------------
// Blood and wounds.
// - Wounds are drawn inside the subjects' skin and clothing shaders, in the
//   body's bind-pose space, so marks hug the surface and move with it: gunshot
//   entry marks, cuts, bruises, grazes, and blood that spreads through fabric
//   and runs down the skin as the subject bleeds.
// - Bleeding drains blood volume (about 5 L); heavy loss lowers vitality and
//   consciousness. Wounds clot over time. Revive & heal (R) stops all bleeding.
// - Blood leaves spatter, drip trails and pools on lab surfaces; it dries
//   from bright red to dark brown.
// - A close shotgun blast to the head destroys it (gore.js): the skin shaders
//   cut the head away along a torn edge, leaving a neck stump.
// Toggles: Settings > Simulation > Blood & wounds, and Head destruction.
// ---------------------------------------------------------------------------
const BLOOD_MAXW = 24;
// Gunshot bleed rates (ml/s) by region before clotting; blades x0.75, grazes much less
const BLEED_RATE = { head: 2.6, neck: 11, chest: 4.5, abdomen: 5.5, pelvis: 5, upperArm: 3, foreArm: 2.2, hand: 1.2, thigh: 7, shin: 2.4, foot: 0.8 };
// wound kinds: 0 bullet entry, 1 cut, 2 bruise, 3 graze, 4 torn crater (exit wound, close shotgun blast), 5 blood spattered on from outside
const WOUND_LABEL = ['Gunshot wound', 'Laceration', 'Bruise', 'Graze', 'Exit wound', 'Blood spatter'];
const BLOOD_FRESH = new THREE.Color().setRGB(0.15, 0.0045, 0.005), BLOOD_DRY = new THREE.Color().setRGB(0.04, 0.009, 0.006);

const BLOOD_FRAG_HEAD = `
#define KL_MAXW ${BLOOD_MAXW}
uniform vec4 uWa[KL_MAXW];
uniform vec4 uWb[KL_MAXW];
uniform vec4 uWc[KL_MAXW];
uniform vec4 uWd[KL_MAXW]; // tangent, w = how close the muzzle was (0..1)
uniform vec4 uWe[KL_MAXW]; // outward surface normal, w = depth of the wound (m)
uniform int uWn;
uniform float uCloth;
uniform vec4 uCutC; // destroyed head: cut centre (bind space), w = on
uniform vec4 uCutN; // cut normal, w = ragged-edge seed
uniform vec4 uCutT; // cut tangent (subject's left)
varying vec3 vBindPos;
varying float vSuit; // striped bathing suit (costume.js): < 0.5 suit, > 0.5 bare skin, 3 = untouched
uniform float uSuit;
uniform vec3 uSuitSkin;
uniform vec3 uTint; // clothing colour of this person
uniform float uBurn; // 0 .. 1 charred by fire (fire.js)
uniform vec4 uSw[6]; // swollen lumps from slaps (admin.js): bind-space centre, w = how far the skin is pushed out (m)
uniform float uOpen; // 1: the body has been cut open, the inside of the skin is flesh (anatomy3d.js)
float klSuit = 0.0; // 1 suit, 2 bare arm or leg
varying float vGone; // carried only by the skull (removed with the head)
varying float vSoak; // 1 at an edge cut by the sword, 0 from 7 cm away
float klCl;
float klCutE = 1.0; // distance below the torn edge (m)
float klHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
// value noise; the eight corners of the cell are hashed (klHash) four at a time, which compiles and runs much faster than one by one
float klNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  vec3 a = fract(i * 0.3183099 + 0.1) * 17.0, b = fract((i + 1.0) * 0.3183099 + 0.1) * 17.0;
  vec4 X = vec4(a.x, b.x, a.x, b.x), Y = vec4(a.y, a.y, b.y, b.y), P = X * Y, S = X + Y, h = fract(P * a.z * (S + a.z)), k = fract(P * b.z * (S + b.z));
  vec4 m = mix(vec4(h.xz, k.xz), vec4(h.yw, k.yw), f.x); vec2 n = mix(m.xz, m.yw, f.y);
  return mix(n.x, n.y, f.z);
}
// scattered round dots, at most one per cell of the grid; keep = share of cells that have one
float klDots(vec3 x, float keep) {
  vec3 i = floor(x), f = x - i; float h = klHash(i), r = 0.1 + 0.24 * fract(h * 57.3);
  vec3 c = vec3(0.36) + 0.28 * vec3(fract(h * 13.7), fract(h * 91.3), fract(h * 37.9));
  return step(1.0 - keep, h) * (1.0 - smoothstep(r * 0.7, r, length(f - c)));
}
// torn skin edge height above the cut plane by angle around the neck (same formula as goreRag() in gore.js)
float klRag(float a, float s) { return 0.005 + 0.013 * (0.5 + 0.5 * (0.55 * sin(3.0 * a + s) + 0.3 * sin(7.0 * a + 2.3 * s) + 0.15 * sin(17.0 * a + 4.1 * s))); }
void klCut() {
  if (uCutC.w < 0.5) return;
  if (vGone > 0.5) discard;
  vec3 q = vBindPos - uCutC.xyz;
  float hgt = dot(q, uCutN.xyz);
  vec3 lat = q - hgt * uCutN.xyz;
  if (dot(lat, lat) > 0.0625) return;
  vec3 bt = cross(uCutT.xyz, uCutN.xyz);
  float rag = klRag(atan(dot(q, bt), dot(q, uCutT.xyz)), uCutN.w) + klNoise(vBindPos * 380.0) * 0.003;
  if (hgt > rag) discard;
  klCutE = rag - hgt;
}
float klBlood, klWet, klCore, klBruise, klThick;
vec3 klPar = vec3(0.0); // how far the line of sight moves sideways (bind space) per metre it goes in under the surface
float klPx = 0.001;     // size of a pixel on the body (m)
float klH = 0.0;        // relief (m): torn rims, swelling, thickness of the blood
float klCav = 0.0, klCavZ = 0.0, klRed = 0.0, klScrape = 0.0, klSoot = 0.0;
vec3 klCavC = vec3(0.0);
// open wound: follow the line of sight down into the hole until it meets the wall or the bottom
void klOpen(vec3 q0, float mouth, float depth, float seed, float torn, float cover) {
  float z = depth; vec3 q = q0 + klPar * depth;
  int steps = uWn > 0 ? 6 : 5; // always 6 here; not a constant, or the shader compiler writes every combination of both loops out in full, which takes 10 s
  for (int s = 1; s <= steps; s++) {
    float f = float(s) / 6.0, zz = depth * f * f; vec3 p = q0 + klPar * zz;
    float lim = mouth * (1.0 - (torn > 0.5 ? 0.62 : 0.3) * f) * (0.82 + 0.36 * klNoise(p * (torn > 0.5 ? 420.0 : 800.0) + seed + zz * 500.0));
    if (length(p) > lim) { z = zz; q = p; break; }
  }
  vec3 w = q * 1.0 + vec3(seed) + z * 0.7;
  float a = klNoise(w * 330.0), b = klNoise(w * 900.0), fib = klNoise(vec3(w.x * 260.0, w.y * 1300.0, w.z * 260.0));
  vec3 dermis = vec3(0.42, 0.085, 0.065), fat = vec3(0.36, 0.155, 0.06), meat = mix(vec3(0.16, 0.009, 0.008), vec3(0.34, 0.035, 0.026), fib * 0.7 + b * 0.3);
  vec3 c = mix(dermis, fat, smoothstep(0.0009, 0.0018, z + (a - 0.5) * 0.0012) * torn * smoothstep(0.35, 0.6, b));
  c = mix(c, meat, smoothstep(0.0022, 0.0045, z + (b - 0.5) * 0.002));
  if (torn > 0.5 && depth > 0.019) c = mix(c, vec3(0.55, 0.43, 0.29), smoothstep(0.66, 0.74, a * 0.7 + klNoise(w * 130.0) * 0.45) * smoothstep(0.005, 0.009, z)); // splintered bone
  c = mix(c, vec3(0.1, 0.002, 0.003), smoothstep(0.36, 0.56, klNoise(w * 210.0 + 9.0) * 0.6 + b * 0.4) * 0.85); // blood pooled in it
  c *= exp(-z * (torn > 0.5 ? 62.0 : 190.0)) * 0.97 + 0.03;
  if (cover > klCav) { klCav = cover; klCavC = c; klCavZ = z / max(depth, 1e-4); }
  klH -= cover * min(z, 0.004) * 0.35;
  klH += cover * (a * 0.5 + b * 0.5) * 0.0011 * torn;
}
void klWounds() {
  klBlood = 0.0; klWet = 0.0; klCore = 0.0; klBruise = 0.0; klThick = 0.0;
  for (int i = 0; i < uWn; i++) {
    vec4 A = uWa[i], Bw = uWb[i], Cw = uWc[i];
    vec3 d = vBindPos - A.xyz;
    float R = klCl > 0.5 ? A.w * 1.45 : min(A.w, 0.006 + A.w * 0.34); // fabric drinks blood and spreads it, skin lets it run
    float reach = max(R * 1.4 + Cw.w * 2.3 + 0.012, Bw.z < 0.5 || Bw.z > 3.5 ? max(Bw.x * 6.0, uWd[i].w * 0.07) : 0.0);
    if (dot(d, d) > reach * reach) continue;
    float n = klNoise(vBindPos * 150.0 + Bw.w) * 0.65 + klNoise(vBindPos * 430.0 + Bw.w * 1.7) * 0.35;
    if (Bw.z > 1.5 && Bw.z < 2.5) { // bruise: skin discolouration only
      float r = length(d) / max(A.w, 1e-4);
      klBruise = max(klBruise, (1.0 - smoothstep(0.3, 1.0, r + (n - 0.5) * 0.45)) * Bw.y);
      continue;
    }
    if (Bw.z > 4.5) { // spattered on from outside: fine drops, denser in the middle
      float r = length(d) / max(A.w, 1e-4), kp = 0.75 * (1.0 - smoothstep(0.15, 1.0, r)); if (r > 1.0) continue;
      float s = max(klDots(vBindPos * 85.0 + Bw.w, kp * 0.5), max(klDots(vBindPos * 190.0 + Bw.w * 1.3, kp * 0.8), klDots(vBindPos * 420.0 + Bw.w * 2.1, kp)));
      s = max(s, smoothstep(0.0, 0.06, n - 0.3 - r * 1.6)); // solid in the middle
      klBlood = max(klBlood, s); klWet = max(klWet, s * Bw.y); klThick = max(klThick, s * 0.75);
      continue;
    }
    float along = dot(d, Cw.xyz);
    vec3 perp = d - along * Cw.xyz;
    float lane0 = klCl > 0.5 ? 0.25 + 1.5 * klNoise(perp * 62.0 + Bw.w + Cw.xyz * along * 7.0) : 1.0; // fabric: runs down in uneven fingers
    float st = along > 0.0 ? along / (1.0 + lane0 * Cw.w / max(R, 1e-4)) : along * 1.15;
    float dist = sqrt(dot(perp, perp) + st * st);
    float edge = klCl > 0.5 ? R * (0.42 + 0.85 * klNoise(vBindPos * 34.0 + Bw.w) + 0.28 * n) : R * (0.8 + 0.4 * n);
    float m = 1.0 - smoothstep(edge * (klCl > 0.5 ? 0.8 : 0.7), edge, dist);
    // film thickness: thick and dark near the wound, thin (skin showing through) towards the edges
    float th = m * (1.0 - smoothstep(0.0, edge, dist) * 0.75) * (0.55 + 0.45 * n);
    if (klCl < 0.5 && along > 0.0 && Cw.w > 0.0) { // rivulets trickling down the skin
      float runL = R + Cw.w * 2.2, tl = clamp(along / runL, 0.0, 1.0), wide = max(R, Bw.x * 1.2 + 0.004);
      float lane = klNoise(perp * 220.0 + Bw.w + vec3(0.0, 0.0, along * 14.0));
      float thr = 0.5 + 0.14 * tl; // rivulets narrow as they run out
      float run = smoothstep(thr, thr + 0.1, lane) * (1.0 - smoothstep(0.55, 1.0, tl)) * (1.0 - smoothstep(wide * 0.6, wide * 1.1, length(perp)));
      m = max(m, run);
      th = max(th, run * 0.55);
    }
    klThick = max(klThick, th);
    float core = 0.0, ring = 0.0, dl = length(d);
    if ((Bw.z < 0.5 || Bw.z > 3.5) && Bw.x > 0.0) { // bullet hole (entry) or torn crater (exit wound, shotgun at close range)
      float torn = Bw.z > 3.5 ? 1.0 : 0.0, r0 = Bw.x, far = uWd[i].w; vec3 N = uWe[i].xyz, t = uWd[i].xyz, bt = cross(N, t);
      float al = dot(d, N); vec3 q0 = d - al * N;
      if (al > -max(r0 * 1.6, 0.012)) { // this side of the limb only
        float an = atan(dot(q0, bt), dot(q0, t)), rr = length(q0), fine = klNoise(vBindPos * 780.0 + Bw.w), mouth;
        if (torn > 0.5) { float k = 3.0 + floor(fract(Bw.w * 1.7) * 3.0), sp = 0.5 + 0.5 * cos(an * k + Bw.w + 1.1 * sin(an + Bw.w)); mouth = r0 * (0.56 + 0.46 * sp * sp * sp + 0.34 * (n - 0.5) + 0.16 * (fine - 0.5)); }
        else mouth = r0 * (0.92 + 0.22 * (n - 0.5) + 0.12 * (fine - 0.5));
        if (klCl > 0.5) mouth *= torn > 0.5 ? 0.9 + 0.5 * (klNoise(vec3(q0.x * 1400.0, q0.y * 300.0, q0.z * 1400.0) + Bw.w) - 0.5) : 0.85 + 0.5 * (fine - 0.5); // frayed threads
        float w = klPx * 0.7 + 0.00012, cover = 1.0 - smoothstep(mouth - w, mouth + w, rr);
        if (cover > 0.001) klOpen(q0, mouth, uWe[i].w, Bw.w, torn, cover);
        float off = rr - mouth;
        if (klCl < 0.5) {
          float sw = r0 * (torn > 0.5 ? 0.5 : 0.75);
          klScrape = max(klScrape, (1.0 - smoothstep(sw * 0.35, sw, off + (fine - 0.5) * sw * 0.6)) * (torn > 0.5 ? 0.7 : 1.0)); // skin scraped and stretched by the bullet
          klRed = max(klRed, (1.0 - smoothstep(r0, r0 * (torn > 0.5 ? 3.0 : 5.0), dl + (n - 0.5) * r0 * 1.5)) * 0.75); // swelling
          klH += (1.0 - smoothstep(0.0, sw * 1.6, abs(off - sw * 0.5))) * r0 * (torn > 0.5 ? 0.16 : 0.07);
        } else klH += (1.0 - smoothstep(0.0, r0 * 0.5, max(off, 0.0))) * r0 * 0.1 * fine;
        ring = (1.0 - smoothstep(0.0, r0 * (torn > 0.5 ? 1.1 : 0.35), off)) * (torn > 0.5 ? 1.0 : 0.55) * smoothstep(0.3, 0.6, n);
        if (far > 0.01) { // muzzle close by: soot, and unburnt powder peppered into the skin
          klSoot = max(klSoot, far * (1.0 - smoothstep(r0, 0.012 + 0.02 * far, dl + (n - 0.5) * 0.008)) * 0.85);
          klSoot = max(klSoot, max(klDots(vBindPos * 560.0 + Bw.w, 0.8 * (1.0 - smoothstep(0.01, 0.05, dl))), klDots(vBindPos * 330.0 + Bw.w, 0.45 * (1.0 - smoothstep(0.01, 0.06, dl)))) * smoothstep(0.1, 0.4, far) * 0.75);
        }
      }
    } else if (Bw.z < 1.5 && Bw.z > 0.5) { // cut: narrow slit
      vec3 t = uWd[i].xyz;
      float a = dot(d, t); float b = length(d - a * t);
      core = 1.0 - smoothstep(0.7, 1.0, length(vec2(a / (Bw.x * 3.0), b / (Bw.x * 0.42))));
    }
    klBlood = max(klBlood, max(m, ring * 0.8));
    klWet = max(klWet, m * Bw.y);
    klCore = max(klCore, core);
  }
}
`;
const BLOOD_FRAG_COLOR = `
#ifdef KL_VCLOTH
  klCl = vCloth;
#else
  klCl = uCloth;
#endif
#ifdef KL_VCLOTH
  diffuseColor.rgb *= mix(vec3(1.0), uTint, vCloth);
  if (uOpen > 0.5 && !gl_FrontFacing) { float ko = fract(sin(dot(floor(vBindPos * 90.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453); diffuseColor.rgb = vec3(0.3, 0.028, 0.024) * (0.6 + 0.6 * ko) + vec3(0.12, 0.09, 0.05) * step(0.9, ko); }
  if (uBurn > 0.001) { float kn = fract(sin(dot(floor(vBindPos * 55.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453), kb = clamp(uBurn * 1.25 - kn * 0.35, 0.0, 0.94); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.032, 0.026) * (0.7 + 0.6 * kn) + vec3(0.25, 0.05, 0.02) * step(0.93, kn) * step(uBurn, 0.75), kb); }
  if (uSuit > 0.5 && vSuit < 2.4) {
    float fine = klNoise(vBindPos * 900.0), soft = klNoise(vBindPos * 45.0);
    if (vSuit < 0.5) {
      float y = vBindPos.y + 0.003 * (soft - 0.5), st = abs(fract(y / 0.086) - 0.5) * 2.0, e = fwidth(y) / 0.043 + 0.02;
      vec3 c = mix(vec3(0.52, 0.022, 0.026), vec3(0.8, 0.77, 0.69), smoothstep(0.5 - e, 0.5 + e, st));
      if (vSuit > 0.26) c = vec3(0.5, 0.02, 0.024); // red trim at the hems
      diffuseColor.rgb = c * (0.82 + 0.16 * fine + 0.14 * soft); klSuit = 1.0; klCl = 1.0;
    } else if (vCloth > 0.5) { diffuseColor.rgb = uSuitSkin * (0.9 + 0.12 * soft + 0.08 * fine); klSuit = 2.0; klCl = 0.0; }
  }
#endif
  klBlood = klWet = klCore = klBruise = klThick = 0.0;
  if (uWn > 0) { // line of sight in the body's own space, so holes have real depth
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), bx = dFdx(vBindPos), by = dFdy(vBindPos), V = normalize(-vViewPosition), gn = normalize(cross(px, py));
    float nv = dot(gn, V), xx = dot(px, px), xy = dot(px, py), yy = dot(py, py), det = max(xx * yy - xy * xy, 1e-20);
    vec3 T = V - gn * nv; float tx = dot(T, px), ty = dot(T, py);
    klPar = ((tx * yy - ty * xy) * bx + (ty * xx - tx * xy) * by) / det / max(abs(nv), 0.22);
    klPx = sqrt(max(dot(bx, bx), dot(by, by)));
    klWounds();
  }
  if (uCutC.w > 0.5 && klCutE < 0.08) { // skin around the torn edge: soaked, with blood running from the rim
    float nn = klNoise(vBindPos * 210.0), bl = 1.0 - smoothstep(0.006, 0.022 + 0.05 * nn, klCutE);
    klBlood = max(klBlood, bl); klWet = max(klWet, bl); klThick = max(klThick, bl * (0.5 + 0.5 * nn));
  }
  if (vSoak > 0.001) { // blood soaking away from a clean cut
    float sd = (1.0 - vSoak) * 0.07, nn = klNoise(vBindPos * 190.0) * 0.6 + klNoise(vBindPos * 520.0) * 0.4;
    float bl = 1.0 - smoothstep(0.002, (klCl > 0.5 ? 0.014 : 0.008) + 0.046 * nn * nn * 1.6, sd);
    klBlood = max(klBlood, bl); klWet = max(klWet, bl * 0.95); klThick = max(klThick, bl * (0.35 + 0.65 * nn));
  }
  if (klCl < 0.5) {
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.47, 0.6), klBruise) * mix(vec3(1.0), vec3(0.8, 0.46, 0.46), klRed);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.14, 0.1) + vec3(0.035, 0.004, 0.003), klScrape * 0.9);
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.016, 0.016), klSoot);
  // thick blood is a deep crimson (darkening to brown as it dries); a thin film tints the skin beneath it
  vec3 klC = mix(vec3(0.045, 0.01, 0.007), vec3(0.135, 0.004, 0.005), klWet);
  klC = mix(diffuseColor.rgb * vec3(0.55, 0.07, 0.06) * mix(0.6, 1.0, klWet), klC, smoothstep(0.12, 0.6, klThick));
  if (klCl > 0.5) klC = mix(min(diffuseColor.rgb, vec3(0.4)) * vec3(0.32, 0.05, 0.045), mix(vec3(0.045, 0.01, 0.007), vec3(0.15, 0.005, 0.006), klWet) * 0.55, 0.42 + 0.42 * smoothstep(0.1, 0.55, klThick));
  diffuseColor.rgb = mix(diffuseColor.rgb, klC, klBlood * 0.94);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.025, 0.004, 0.004), klCore);
  diffuseColor.rgb = mix(diffuseColor.rgb, klCavC, klCav);
  klH += klBlood * klThick * 0.0005;
  if (uCutC.w > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, klCl < 0.5 ? vec3(0.2, 0.025, 0.022) : vec3(0.05, 0.008, 0.006), 1.0 - smoothstep(0.0012, 0.0035, klCutE)); // raw dermis (or soaked fabric) at the rim
`;
// wet, raised relief of wounds and blood; fades out where a pixel is larger than the detail
const BLOOD_FRAG_NORMAL = `
  if (klSuit > 0.5) normal = normalize(mix(klN0, normal, klSuit > 1.5 ? 0.0 : 0.6)); // the old clothes' seams and folds
  if (uWn > 0) { vec3 kx = dFdx(-vViewPosition), ky = dFdy(-vViewPosition), r1 = cross(ky, normal), r2 = cross(normal, kx); float kd = dot(kx, r1);
    vec3 kg = sign(kd) * (dFdx(klH) * r1 + dFdy(klH) * r2); float kl = length(kg);
    if (kl > 1e-12) normal = normalize(abs(kd) * normal - kg * min(1.0, 1.3 * abs(kd) / kl) * (1.0 - smoothstep(0.0008, 0.003, klPx))); }
`;
const BLOOD_FRAG_ROUGH = `
  if (klSuit > 1.5) roughnessFactor = 0.56; else if (klSuit > 0.5) roughnessFactor = 0.86;
  roughnessFactor = mix(roughnessFactor, klCl > 0.5 ? 0.5 : 0.13, klWet * klBlood);
  roughnessFactor = mix(roughnessFactor, mix(0.22, 0.95, klCavZ), klCav);
`;

function bloodPatchMaterial(mat, U, cloth) {
  const prev = mat.onBeforeCompile;
  // cloth: true (fabric), false (skin) or 'v' (per-vertex aCloth attribute, set up by the material's own patch)
  const key = (mat.userData.klKey || 'std') + (cloth === 'v' ? '-bloodv' : cloth ? '-bloodc' : '-bloods');
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, { uWa: U.uWa, uWb: U.uWb, uWc: U.uWc, uWd: U.uWd, uWe: U.uWe, uWn: U.uWn, uCloth: { value: cloth === true ? 1 : 0 },
      uCutC: U.uCutC, uCutN: U.uCutN, uCutT: U.uCutT, uSuit: U.uSuit, uSuitSkin: U.uSuitSkin, uTint: U.uTint, uBurn: U.uBurn, uOpen: U.uOpen, uSw: U.uSw });
    sh.vertexShader = 'attribute vec4 aSuit;\nuniform float uSuit;\nuniform vec4 uSw[6];\nvarying float vSuit;\nattribute float aGone;\nattribute float aSoak;\nvarying float vGone;\nvarying float vSoak;\nvarying vec3 vBindPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBindPos = position; vGone = aGone; vSoak = aSoak; vSuit = aSuit.w; transformed += aSuit.xyz * uSuit;\n  for (int i = 0; i < 6; i++) { if (uSw[i].w > 0.0) { vec3 sd = position - uSw[i].xyz; transformed += normal * uSw[i].w * exp(-dot(sd, sd) * 560.0); } }');
    sh.fragmentShader = BLOOD_FRAG_HEAD + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  klCut();')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + BLOOD_FRAG_COLOR + '\n  { float sw = 0.0; for (int i = 0; i < 6; i++) { if (uSw[i].w > 0.0) { vec3 sd = vBindPos - uSw[i].xyz; sw += uSw[i].w * exp(-dot(sd, sd) * 640.0); } } sw = clamp(sw * 34.0, 0.0, 1.0); diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.95, 0.5, 0.48), vec3(0.6, 0.32, 0.45), smoothstep(0.5, 1.0, sw)), sw * 0.9); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  if (uOpen > 0.5 && !gl_FrontFacing) roughnessFactor = 0.85;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + BLOOD_FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', '  vec3 klN0 = normal;\n#include <normal_fragment_maps>\n' + BLOOD_FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_SHEEN\n  material.sheenColor *= 1.0 - max(klBlood, klCav) * 0.9;\n#endif\n  material.specularColor *= 1.0 - klCav * klCavZ * 0.9;');
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
}

// --------------------------------------------------------------- textures
function bloodTextures() {
  const lobed = (ctx, cx, cy, R, lobes, amp, seed) => {
    ctx.beginPath();
    for (let k = 0; k <= 96; k++) {
      const a = k / 96 * PI * 2;
      let r = R * (1 + amp * (fbm(Math.cos(a) * 1.6 + seed, Math.sin(a) * 1.6 + seed, 3, 41 + seed, 0) - 0.5) * 2);
      for (const L of lobes) r += L[1] * Math.pow(Math.max(0, Math.cos(a - L[0])), L[2]);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  const finish = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = G.maxAniso || 4; return t; };
  const T = {};
  // uneven thickness: thin film lets light through (bright), thick blood is dark, the drying rim a little darker
  const noiseTile = (lo, hi, s1, s2) => { const N = 192, { c, ctx } = makeCanvas(N), im = ctx.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = smoothstep(0.3, 0.7, fbm(x / N * s1, y / N * s1, 4, 17, 0)) * 0.75 + fbm(x / N * s2, y / N * s2, 2, 53, 0) * 0.25, g = lerp(lo, hi, v), i = (y * N + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = g; im.data[i + 3] = 255; } ctx.putImageData(im, 0, 0); return c; };
  const thick = noiseTile(138, 255, 5, 26);
  const mottle = (c, ctx) => { const { c: k, ctx: q } = makeCanvas(c.width); q.clearRect(0, 0, c.width, c.width); q.drawImage(c, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(thick, 0, 0, c.width, c.width); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(k, 0, 0); ctx.globalCompositeOperation = 'source-over'; };  const spatter = (N, R0, spines, sats, reach) => { // impact spatter: ragged centre, radial spines, teardrop satellites pointing outwards
    const { c, ctx } = makeCanvas(N), m = N / 2, k = N / 256;
    ctx.clearRect(0, 0, N, N); ctx.fillStyle = '#fff'; ctx.lineCap = 'round';
    const lobes = []; for (let i = 0; i < 6; i++) lobes.push([rand(0, PI * 2), rand(-R0 * 0.2, R0 * 0.38) * k, rand(3, 14)]);
    for (let i = 0; i < 34; i++) lobes.push([rand(0, PI * 2), Math.pow(Math.random(), 1.8) * R0 * 0.3 * k, rand(50, 320)]); // scalloped crown
    if (R0 > 0) { lobed(ctx, m, m, R0 * 0.94 * k, lobes, 0.3, randInt(1, 60)); ctx.fill(); ctx.globalCompositeOperation = 'source-atop'; for (const w of [9, 5, 2.4]) { ctx.strokeStyle = 'rgba(70,70,70,0.17)'; ctx.lineWidth = w * k; ctx.stroke(); } ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#fff'; }
    for (let i = 0; i < spines; i++) { // spines taper to a point and often end in a bead
      const a = rand(0, PI * 2), r0 = R0 * 0.8 * k, l = (R0 * 0.3 + Math.pow(Math.random(), 1.8) * reach * 0.5) * k, w = rand(1.4, 4.6) * k, dx = Math.cos(a), dy = Math.sin(a);
      ctx.beginPath(); ctx.moveTo(m + dx * r0 - dy * w, m + dy * r0 + dx * w); ctx.quadraticCurveTo(m + dx * (r0 + l * 0.5) - dy * w * 0.25, m + dy * (r0 + l * 0.5) + dx * w * 0.25, m + dx * (r0 + l), m + dy * (r0 + l)); ctx.quadraticCurveTo(m + dx * (r0 + l * 0.5) + dy * w * 0.25, m + dy * (r0 + l * 0.5) - dx * w * 0.25, m + dx * r0 + dy * w, m + dy * r0 - dx * w); ctx.fill();
      if (Math.random() < 0.55) { ctx.beginPath(); ctx.ellipse(m + dx * (r0 + l + w), m + dy * (r0 + l + w), w * rand(0.7, 1.3), w * rand(0.4, 0.7), a, 0, PI * 2); ctx.fill(); }
    }
    for (let i = 0; i < sats; i++) {
      const a = rand(0, PI * 2), f = Math.pow(Math.random(), 0.8), dd = (R0 * 1.05 + f * (reach - R0)) * k, r = Math.max(0.7, rand(0.8, 6.5) * (1 - f * 0.75) * Math.pow(Math.random(), 1.2) * 1.3) * k;
      if (dd + r * 3 > m) continue;
      ctx.beginPath(); ctx.ellipse(m + Math.cos(a) * dd, m + Math.sin(a) * dd, r * (1 + f * rand(0.3, 2.2)), r * 0.8, a, 0, PI * 2); ctx.fill();
    }
    mottle(c, ctx);
    return finish(c);
  };
  T.splats = [spatter(512, 31, 16, 90, 124), spatter(512, 24, 26, 120, 125), spatter(512, 37, 11, 70, 122)];
  T.splat = T.splats[0];
  T.burst = spatter(1024, 15, 46, 620, 126); // wide pattern of a head coming apart
  { // smear: wet drag mark along +x, streaky, fading at the far end
    const { c, ctx } = makeCanvas(256); ctx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) {
      const y = 128 + (rand(-1, 1) + rand(-1, 1)) * 52, l = rand(50, 225), x = rand(8, 60); ctx.strokeStyle = `rgba(${randInt(170, 255)},${randInt(170, 255)},${randInt(170, 255)},${rand(0.08, 0.5)})`.replace(/rgba\((\d+),\d+,\d+/, 'rgba($1,$1,$1'); ctx.lineWidth = rand(0.8, 7); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + l * 0.3, y + rand(-7, 7), x + l * 0.6, y + rand(-7, 7), Math.min(246, x + l), y + rand(-9, 9)); ctx.stroke();
    }
    mottle(c, ctx); T.smear = finish(c);
  }
  { // single drop with a fine crown
    const N = 64, { c, ctx } = makeCanvas(N);
    ctx.clearRect(0, 0, N, N); ctx.fillStyle = '#fff';
    const lobes = []; for (let i = 0; i < 8; i++) lobes.push([i / 8 * PI * 2 + rand(-0.2, 0.2), rand(1, 3.5), 40]);
    lobed(ctx, 32, 32, 13, lobes, 0.06, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(160,160,160,0.9)'; ctx.lineWidth = 1.5; ctx.stroke();
    for (let i = 0; i < 5; i++) { const a = rand(0, PI * 2), d = rand(17, 27); ctx.beginPath(); ctx.arc(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, rand(0.8, 2), 0, PI * 2); ctx.fill(); }
    T.drop = finish(c);
  }
  T.pools = [0, 1, 2].map(v => { // pools: irregular outline with fingers and bays; the thin rim lets a little light through
    const N = 512, { c, ctx } = makeCanvas(N); ctx.clearRect(0, 0, N, N);
    const lobes = []; for (let i = 0; i < 9; i++) lobes.push([rand(0, PI * 2), rand(-26, 34), rand(4, 22)]);
    const sd = 11 + v * 7; ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; lobed(ctx, 256, 256, 196, lobes, 0.16, sd); ctx.fill();
    for (let i = 5; i > 0; i--) { ctx.strokeStyle = `rgba(255,255,255,${0.16 + (5 - i) * 0.09})`; ctx.lineWidth = i * 1.6; ctx.stroke(); }
    ctx.fillStyle = '#fff'; lobed(ctx, 256, 256, 192, lobes, 0.16, sd); ctx.fill(); // full depth inside the rim
    for (let i = 0; i < 12; i++) { const a = rand(0, PI * 2), d = rand(205, 244); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, rand(1.5, 7), rand(1.5, 5), a, 0, PI * 2); ctx.fill(); }
    return finish(c);
  });
  { // airborne droplet sprite
    const N = 32, { c, ctx } = makeCanvas(N);
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,1)'); g.addColorStop(0.75, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
    T.sprite = new THREE.CanvasTexture(c);
  }
  return T;
}

class BloodParticles extends Particles {
  update(dt) { super.update(dt); for (let i = 0; i < this.n; i++) this.alpha[i] = this.a0[i]; }
}

// Instanced surface decals with per-instance age (they dry over time)
class BloodDecals {
  constructor(scene, tex, max, factor, fresh, union) {
    this.fresh = fresh || BLOOD_FRESH;
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: factor, polygonOffsetUnits: factor,
      roughness: 0.38, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.08, specularIntensity: 0.6 });
    if (union) { // overlapping pools become one surface: the darker value wins instead of stacking up
      mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.MinEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor;
      mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (gl_FragColor.a < 0.02) discard;\n  gl_FragColor = vec4(mix(vec3(1.4), gl_FragColor.rgb, gl_FragColor.a), 1.0);'); };
      mat.customProgramCacheKey = () => 'kl-pool';
    }
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = union ? 1.5 : 1;
    this.max = max; this.i = 0; this.born = new Float32Array(max).fill(-1e9); this.dry = new Float32Array(max).fill(1);
    this.pos = []; this.q = []; this.s = [];
    this.clear();
    scene.add(this.mesh);
  }
  clear() {
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) { this.mesh.setMatrixAt(i, z); this.mesh.setColorAt(i, this.fresh); this.born[i] = -1e9; }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  add(p, n, sx, sy, ang, dryTime) {
    const i = this.i++ % this.max;
    const q = new Q4().setFromUnitVectors(new V3(0, 0, 1), n).multiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), ang));
    const pp = p.clone().addScaledVector(n, 0.0025 + (i % 7) * 0.00025);
    this.pos[i] = pp; this.q[i] = q; this.s[i] = new V3(sx, sy, 1);
    this.mesh.setMatrixAt(i, _bm.compose(pp, q, this.s[i]));
    this.mesh.setColorAt(i, this.fresh);
    this.born[i] = G.time; this.dry[i] = dryTime || 90;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
    return i;
  }
  resize(i, sx, sy) { this.s[i].set(sx, sy, 1); this.mesh.setMatrixAt(i, _bm.compose(this.pos[i], this.q[i], this.s[i])); this.mesh.instanceMatrix.needsUpdate = true; }
  age(now) {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      const a = now - this.born[i];
      if (a < 0 || a > this.dry[i] * 1.2 + 2) continue;
      this.mesh.setColorAt(i, _bc.copy(this.fresh).lerp(BLOOD_DRY, smoothstep(this.dry[i] * 0.08, this.dry[i], a)));
      any = true;
    }
    if (any) this.mesh.instanceColor.needsUpdate = true;
  }
}
const _bm = new THREE.Matrix4(), _bc = new THREE.Color(), _bq = new Q4(), _bv = new V3(), _bv2 = new V3();

const Blood = {
  enabled: true,
  amt: 2, // how much blood there is to see (Settings > Gore amount); blood loss itself is not affected
  init(scene) {
    this.tex = bloodTextures();
    const sp = this.tex.splats.map(tx => new BloodDecals(scene, tx, 260, -3, new THREE.Color().setRGB(0.145, 0.0042, 0.0046)));
    this.splats = { n: 0, add: (...a) => sp[this.splats.n++ % sp.length].add(...a), clear: () => sp.forEach(s => s.clear()), age: now => sp.forEach(s => s.age(now)) }; // three patterns in turn
    this.bursts = new BloodDecals(scene, this.tex.burst, 48, -2, new THREE.Color().setRGB(0.14, 0.004, 0.0045));
    this.smears = new BloodDecals(scene, this.tex.smear, 320, -2, new THREE.Color().setRGB(0.12, 0.0035, 0.004));
    this.drops = new BloodDecals(scene, this.tex.drop, 600, -3, new THREE.Color().setRGB(0.14, 0.004, 0.005));
    const ps = this.tex.pools.map(tx => new BloodDecals(scene, tx, 24, -4, new THREE.Color().setRGB(0.075, 0.0018, 0.0025), true));
    this.pools = { n: 0, max: 72, add: (...a) => { const d = ps[this.pools.n++ % ps.length]; return { d, i: d.add(...a) }; }, clear: () => ps.forEach(s => s.clear()), age: now => ps.forEach(s => s.age(now)) };
    this.poolList = [];
    this.pending = [];
    this.parts = new BloodParticles(2000, this.tex.sprite, false);
    scene.add(this.parts.points);
    this.ageT = 0;
    if (typeof Gore !== 'undefined') Gore.init(scene);
    Wounds.init(scene);
  },
  setEnabled(on) {
    this.enabled = on;
    if (!on) { this.clear(); for (const h of G.humans) if (h.cutS) h.heal(); else this.heal(h); }
  },
  clear() {
    if (!this.splats) return;
    this.splats.clear(); this.drops.clear(); this.pools.clear(); this.bursts.clear(); this.smears.clear();
    this.poolList.length = 0; this.pending.length = 0; this.parts.clear();
    if (typeof Gore !== 'undefined') Gore.clear();
    Wounds.clear();
  },

  // ------------------------------------------------------------ subjects
  setup(h) {
    const U = { uWa: { value: [] }, uWb: { value: [] }, uWc: { value: [] }, uWd: { value: [] }, uWe: { value: [] }, uWn: { value: 0 }, uTint: { value: new THREE.Color(...((h.avatar && h.avatar.tint) || [1, 1, 1])) }, uSuit: { value: 0 }, uSuitSkin: { value: new THREE.Color(0.5, 0.3, 0.2) }, uBurn: { value: 0 }, uOpen: { value: 0 }, uSw: { value: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4(0, 0, 0, 0)) },
      uCutC: { value: new THREE.Vector4(0, 0, 0, 0) }, uCutN /* w = 0: head intact (an empty Vector4 has w = 1) */: { value: new THREE.Vector4(0, 1, 0, 0) }, uCutT: { value: new THREE.Vector4(1, 0, 0, 0) } };
    for (let i = 0; i < BLOOD_MAXW; i++) { U.uWa.value.push(new THREE.Vector4()); U.uWb.value.push(new THREE.Vector4()); U.uWc.value.push(new THREE.Vector4(0, -1, 0, 0)); U.uWd.value.push(new THREE.Vector4(1, 0, 0, 0)); U.uWe.value.push(new THREE.Vector4(0, 0, 1, 0.01)); }
    const cm = h.vis.clothModes;
    h.vis.mats.forEach((m, i) => { if (i === 0 && !m.userData.klKey) m.userData.klKey = 'kl-skin'; bloodPatchMaterial(m, U, cm ? cm[i] : i !== 0); });
    h.blood = { U, wounds: [], loss: 0, vol: h.P.female ? 4300 : 5000, byBone: null };
  },
  heal(h) {
    if (!h.blood) return;
    if (h.blood.U.uSw) for (const u of h.blood.U.uSw.value) u.w = 0; h.slapN = 0; // slapped-up face back to normal
    if (h.headless && typeof Gore !== 'undefined') Gore.restore(h);
    h._tear = h._cough = null;
    h.blood.wounds.length = 0; h.blood.loss = 0; h.blood.U.uWn.value = 0;
  },
  // nearest point on the visible mesh (bind space) for a hit on the part's collider
  surfacePoint(h, part, bindPt, dirB) {
    const B = h.blood, geo = h.vis.mesh.geometry;
    if (!B.byBone) {
      const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, n = si.count;
      B.byBone = PART_NAMES.map(() => []);
      for (let i = 0; i < n; i++) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
        (B.byBone[best === AV_TOE_L ? BI.footL : best === AV_TOE_R ? BI.footR : best >= PART_NAMES.length && best <= AV_EYE_L ? BI.head : best] || (B.byBone[best] = [])).push(i); // eye bones count as head; severed pieces have bones of their own
      }
    }
    const P = geo.attributes.position, N = geo.attributes.normal, list = B.byBone[h.parts[part].bi === undefined ? BI[part] : h.parts[part].bi] || [];
    let bi = -1, bs = Infinity;
    for (const i of list) {
      const dx = P.getX(i) - bindPt.x, dy = P.getY(i) - bindPt.y, dz = P.getZ(i) - bindPt.z;
      const al = dx * dirB.x + dy * dirB.y + dz * dirB.z;
      const s = dx * dx + dy * dy + dz * dz - al * al * 0.8 + (al > 0.015 ? al * al * 4 : 0);
      if (s < bs) { bs = s; bi = i; }
    }
    if (bi < 0) return { p: bindPt.clone(), n: dirB.clone().negate() };
    return { p: new V3(P.getX(bi), P.getY(bi), P.getZ(bi)), n: new V3(N.getX(bi), N.getY(bi), N.getZ(bi)).normalize() };
  },
  toBind(h, part, world, dir) {
    const b = h.parts[part].body, pb = h.parts[part].def.pos;
    _bq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
    const p = new V3(world.x - b.position.x, world.y - b.position.y, world.z - b.position.z).applyQuaternion(_bq).add(pb);
    const d = dir ? dir.clone().applyQuaternion(_bq).normalize() : null;
    return { p, d, down: new V3(0, -1, 0).applyQuaternion(_bq) };
  },
  toWorld(h, w, outP, outN) {
    const b = h.parts[w.part].body, pb = h.parts[w.part].def.pos;
    _bq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    outP.copy(w.bind).sub(pb).applyQuaternion(_bq).add(_bv2.set(b.position.x, b.position.y, b.position.z));
    if (outN) outN.copy(w.nBind).applyQuaternion(_bq);
    return outP;
  },
  addWound(h, part, world, dir, kind, sev) {
    const B = h.blood; if (!B) return null;
    const tb = this.toBind(h, part, world, dir || new V3(0, 0, -1));
    const sp = kind === 2 ? { p: tb.p, n: tb.d.clone().negate() } : this.surfacePoint(h, part, tb.p, tb.d);
    let region = slRegion(part);
    if (h.def.neckY !== undefined) { // avatar: below the jaw, or the upper neck carried by the chest
      if ((part === 'head' && sp.p.y < h.def.neckY) || (part === 'chest' && sp.p.y > h.def.neckJ.y - 0.035 && Math.abs(sp.p.x) < 0.065 && sp.p.z > -0.06)) region = 'neck';
    } else if (part === 'head' && sp.p.y < ANAT.O.y * h.P.s - 0.075 * h.P.s) region = 'neck';
    const base = BLEED_RATE[region] || 2;
    const rate = kind === 0 ? base * sev : kind === 1 ? base * 0.75 * sev : kind === 3 ? base * 0.06 * sev : 0;
    // merge with a nearby wound of the same kind
    for (const w of B.wounds) if (w.kind === kind && w.part === part && w.bind.distanceTo(sp.p) < 0.022) {
      w.rate0 = Math.max(w.rate0 * Math.exp(-w.age / w.tau), 0) + rate; w.age = 0; w.sev = Math.max(w.sev, sev);
      if (kind === 2) w.R = Math.min(0.055, w.R + 0.006);
      return w;
    }
    const w = { part, region, kind, bind: sp.p, nBind: sp.n, rate0: rate, age: 0, tau: region === 'neck' ? 90 : kind === 3 ? 25 : 50, vol: 0, sev,
      core: kind === 0 ? 0.0032 + 0.0012 * Math.min(1, sev) : kind === 1 ? 0.0042 : 0,
      R: kind === 2 ? rand(0.018, 0.03) * (0.7 + 0.5 * Math.min(sev, 1.5)) : kind === 3 ? rand(0.008, 0.014) : kind === 1 ? 0.007 : 0.005,
      seed: rand(0, 100), down: tb.down.clone(), drip: 0, poolT: rand(0, 0.25), wet: 1 };
    { // cut direction: across the stab, in the skin's tangent plane
      const n = sp.n, r = new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).add(tb.d.clone().multiplyScalar(0.5));
      w.tan = r.addScaledVector(n, -r.dot(n)); if (w.tan.lengthSq() < 1e-6) w.tan.set(1, 0, 0).addScaledVector(n, -n.x);
      w.tan.normalize();
    }
    return this.pushWound(h, w);
  },
  pushWound(h, w) {
    const B = h.blood;
    if (B.wounds.length >= BLOOD_MAXW) { // replace the least important wound
      let wi = 0, ws = Infinity;
      B.wounds.forEach((o, i) => { const s = o.rate0 * Math.exp(-o.age / o.tau) * 10 + o.vol * 0.01 + (o.kind === 2 ? -5 : o.kind === 5 ? -8 : 0) + (o.core > 0.01 ? 4 : 0) + (o.keep ? 1e6 : 0); if (s < ws) { ws = s; wi = i; } });
      B.wounds.splice(wi, 1);
    }
    B.wounds.push(w);
    return w;
  },

  // ------------------------------------------------------------ events
  onHit(h, part, point, normal, dir, kind, dmg) {
    if (!this.enabled || !h.blood) return;
    if (kind === 'bullet') { Wounds.shot(h, part, point, normal, dir, dmg); return; }
    if (kind === 'blade') {
      const sev = clamp(dmg / 26, 0.35, 1.6);
      this.addWound(h, part, point, dir, 1, sev);
      this.spray(point, normal, dir, Math.round(6 * this.amt), 0.55, false);
    } else if (kind === 'blunt' && dmg > 6) {
      this.addWound(h, part, point, dir, 2, clamp(dmg / 20, 0.5, 1.5));
    }
  },
  onImpact(h, part, body, e, v, soft) {
    if (!this.enabled || !h.blood || soft || v < 9 || /^foot/.test(part)) return; // shoes take landing impacts
    const c = e.contact, ri = c.bi === body ? c.ri : c.rj;
    const p = new V3(body.position.x + ri.x, body.position.y + ri.y, body.position.z + ri.z);
    const d = new V3(-ri.x, -ri.y, -ri.z).normalize();
    this.addWound(h, part, p, d, 2, clamp((v - 8) / 6, 0.5, 1.5));
    if (v > 13 && (part === 'head' || Math.random() < 0.35)) { // hard hits split skin (scalp cuts bleed freely)
      this.addWound(h, part, p, d, part === 'head' ? 1 : 3, part === 'head' ? 0.45 : 1);
      this.spray(p, d.clone().negate(), d, 4, 0.35, false);
    }
  },
  onBlast(h, f, dir) {
    if (!this.enabled || !h.blood || f < 0.12) return;
    const n = Math.min(6, 1 + Math.floor(f * 6));
    const facing = dir.clone().negate();
    for (let k = 0; k < n; k++) {
      const part = pick(PART_NAMES.filter(p => !/hand|foot/.test(p) || Math.random() < 0.3));
      const b = h.parts[part].body;
      const p = new V3(b.position.x, b.position.y, b.position.z).addScaledVector(facing, 0.12);
      const kind = f > 0.55 && Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? 3 : 2;
      const w = this.addWound(h, part, p, dir, kind, kind === 0 ? rand(0.3, 0.6) : rand(0.6, 1.4));
      if (w && kind === 0) Object.assign(w, { label: 'Shrapnel wound', kind: 4, core: rand(0.005, 0.012), deep: 0.018 });
      if (kind !== 2) this.spray(p, facing, dir, Math.round(4 * this.amt), 0.6, false);
    }
    Wounds.blast(h, f, dir);
  },

  // airborne droplets that land as spatter; bullets also leave a fine mist and exit spatter on walls behind
  spray(point, normal, dir, count, power, bullet) {
    const back = normal ? normal.clone() : dir.clone().negate();
    const floor = Phys.raycast(point, point.clone().add(new V3(0, -8, 0)), GROUP.STATIC);
    const fy = floor ? floor.point.y : 0, fn = floor ? floor.normal.clone() : new V3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const forward = bullet && Math.random() < 0.45;
      const base = forward ? dir : back;
      const v = FX.randDir(base, 0.55, new V3()).multiplyScalar(rand(0.6, 3.2) * power);
      v.y += rand(-0.2, 0.9) * power;
      const h0 = Math.max(0.01, point.y - fy), g = 9.81;
      const t = (v.y + Math.sqrt(v.y * v.y + 2 * g * h0)) / g;
      const land = new V3(point.x + v.x * t, fy, point.z + v.z * t);
      const vyL = v.y - g * t, vh = Math.hypot(v.x, v.z);
      this.parts.emit(point, v, t, rand(0.004, 0.009), rand(0.003, 0.007), [0.21, 0.008, 0.008], [0.16, 0.006, 0.006], 1, 0, g, false);
      const elong = clamp(1 + vh / Math.max(0.5, Math.abs(vyL)) * 0.8, 1, 3.5);
      this.pending.push({ t, p: land, n: fn, sx: rand(0.012, 0.03) * elong, sy: rand(0.012, 0.03), ang: Math.atan2(v.z, v.x), type: Math.random() < 0.35 ? 'splat' : 'drop' });
    }
    if (bullet) {
      for (let i = 0; i < 4; i++) {
        FX.randDir(back, 0.7, FX._d).multiplyScalar(rand(0.2, 0.9));
        FX.smokeP.emit(point, FX._d, rand(0.15, 0.3), 0.03, rand(0.09, 0.16), [0.22, 0.02, 0.02], [0.14, 0.03, 0.03], rand(0.25, 0.4), 6, 0.4, false);
      }
      const wall = Phys.raycast(point.clone().addScaledVector(dir, 0.35), point.clone().addScaledVector(dir, 3.2), GROUP.STATIC);
      if (wall) {
        const dist = wall.distance + 0.35, spread = 0.04 + 0.07 * dist;
        const tn = new V3(0, 1, 0).cross(wall.normal); if (tn.lengthSq() < 1e-4) tn.set(1, 0, 0); tn.normalize();
        const bn = wall.normal.clone().cross(tn);
        for (let i = 0; i < 3 + Math.floor(power * 4); i++) {
          const p = wall.point.clone().addScaledVector(tn, rand(-1, 1) * spread).addScaledVector(bn, rand(-1, 1) * spread);
          this.pending.push({ t: dist / 14 + rand(0, 0.02), p, n: wall.normal.clone(), sx: rand(0.015, 0.05), sy: rand(0.012, 0.035), ang: rand(0, PI * 2), type: Math.random() < 0.5 ? 'splat' : 'drop' });
        }
      }
    }
  },

  // ------------------------------------------------------------ marks left by things that hit, drip and drag
  surfAng(n, v) { _bq.setFromUnitVectors(_bv2.set(0, 0, 1), n); const x = new V3(1, 0, 0).applyQuaternion(_bq), y = new V3(0, 1, 0).applyQuaternion(_bq); return Math.atan2(v.dot(y), v.dot(x)); },
  // something wet hits a surface at p with velocity v: spatter stretched along the motion, with droplets thrown ahead of it
  splat(p, n, size, v) {
    if (!this.enabled) return;
    const t = v ? v.clone().addScaledVector(n, -v.dot(n)) : new V3(), sp = t.length(), ang = sp > 0.3 ? this.surfAng(n, t) : rand(0, PI * 2), el = 1 + Math.min(1.3, sp * 0.16);
    this.splats.add(p, n, size * 3.3 * el, size * 3.3, ang, 85);
    const k = Math.min(9, Math.round(2 + size * 55));
    for (let i = 0; i < k; i++) {
      const a = ang + (sp > 0.8 ? rand(-0.8, 0.8) : rand(-PI, PI)), r = size * rand(1.3, 3.6) * (sp > 0.8 ? el : 1), q = rand(0.008, 0.02) * (0.6 + size * 5);
      _bq.setFromUnitVectors(_bv2.set(0, 0, 1), n); const o = new V3(Math.cos(a), Math.sin(a), 0).applyQuaternion(_bq);
      this.drops.add(_bv.copy(p).addScaledVector(o, r), n, q * rand(1, 2.4), q, a, 60);
    }
  },
  // streak from a to b on a surface
  smear(a, b, n, w) {
    if (!this.enabled) return; const d = b.clone().sub(a), l = d.length(); if (l < 1e-3) return;
    const side = new V3().crossVectors(n, d).normalize().multiplyScalar(w * rand(-0.22, 0.22));
    this.smears.add(a.clone().lerp(b, 0.5).add(side), n, l * 1.9 + w, w * rand(1, 2.5), this.surfAng(n, d) + rand(-0.06, 0.06), 70);
  },
  // one droplet thrown from p at velocity v; it marks the wall or floor it reaches first
  fling(p, v, size) {
    const g = G.gravityOn ? 9.81 : 0, sp = v.length(); if (sp < 0.05) return;
    const dir = _bv.copy(v).divideScalar(sp).clone(), wall = Phys.raycast(p, p.clone().addScaledVector(dir, 6), GROUP.STATIC);
    let t = 2, at = null, n = null;
    const f = Phys.raycast(p, p.clone().add(new V3(0, -9, 0)), GROUP.STATIC);
    if (f && g) { const h0 = Math.max(0.005, p.y - f.point.y); t = (v.y + Math.sqrt(v.y * v.y + 2 * g * h0)) / g; at = new V3(p.x + v.x * t, f.point.y, p.z + v.z * t); n = f.normal; }
    if (wall && Math.abs(wall.normal.y) < 0.6) { const tw = wall.distance / sp, y = wall.point.y - 0.5 * g * tw * tw; if (tw < t && (!f || y > f.point.y + 0.01)) { t = tw; at = new V3(wall.point.x, y, wall.point.z); n = wall.normal; } }
    this.parts.emit(p, v, Math.min(t, 3), rand(0.004, 0.009), rand(0.003, 0.007), [0.21, 0.008, 0.008], [0.16, 0.006, 0.006], 1, 0, g, false);
    if (!at || t > 3) return;
    const ve = new V3(v.x, v.y - g * t, v.z), vn = Math.abs(ve.dot(n)), tg = ve.clone().addScaledVector(n, -ve.dot(n)), el = clamp(1 + tg.length() / Math.max(0.6, vn) * 0.8, 1, 4.5);
    this.pending.push({ t, p: at, n: n.clone(), sx: size * el, sy: size, ang: this.surfAng(n, tg), type: Math.random() < 0.4 ? 'splat' : 'drop' });
  },
  // blood flung off a blade: a line of droplets following the stroke
  castOff(p, slash, view, count) { for (let i = 0; i < count; i++) { const k = i / Math.max(1, count - 1); this.fling(p, new V3().copy(slash).multiplyScalar(lerp(2.2, 6.5, k) * rand(0.92, 1.08)).addScaledVector(view, lerp(1.4, -0.6, k)).add(new V3(rand(-0.15, 0.15), lerp(0.4, 1.9, k) + rand(-0.15, 0.15), rand(-0.15, 0.15))), rand(0.014, 0.03)); } },
  drip(p, v, floor, count) { for (let i = 0; i < count; i++) { const h0 = Math.max(0.005, floor.distance), vy = Math.min(1.5, v.y), t = (vy + Math.sqrt(vy * vy + 19.62 * h0)) / 9.81; this.parts.emit(p, new V3(v.x, vy, v.z), t, 0.006, 0.005, [0.2, 0.007, 0.007], [0.18, 0.006, 0.006], 1, 0, 9.81, false); this.pending.push({ t, p: new V3(p.x + v.x * t + rand(-0.02, 0.02), floor.point.y, p.z + v.z * t + rand(-0.02, 0.02)), n: floor.normal.clone(), sx: rand(0.016, 0.034) * (1 + Math.hypot(v.x, v.z) * 0.5), sy: rand(0.015, 0.03), ang: Math.atan2(-v.z, v.x), type: Math.random() < 0.25 ? 'splat' : 'drop' }); } },

  // ------------------------------------------------------------ per frame
  update(dt) {
    if (!this.splats) return;
    this.parts.update(dt);
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i]; s.t -= dt;
      if (s.t > 0) continue;
      this.pending.splice(i, 1);
      if (Math.abs(s.n.y) < 0.3 && s.type !== 'drop' && s.sy > 0.035) Wounds.wallRuns(s.p, s.n, s.sy * (s.type === 'burst' ? 0.3 : 0.8));
      if (s.type === 'burst') { this.bursts.add(s.p, s.n, s.sx, s.sy, s.ang, 110); continue; }
      (s.type === 'splat' ? this.splats : this.drops).add(s.p, s.n, s.sx * (s.type === 'splat' ? 2.2 : 1), s.sy * (s.type === 'splat' ? 2.2 : 1), s.ang, 70);
    }
    if (typeof Gore !== 'undefined') { Gore.update(dt); Slice.update(dt); }
    if (!this.enabled) return;
    for (const h of G.humans) if (h.blood && h.blood.wounds.length) this.updateHuman(h, dt);
    for (const pl of this.poolList) {
      if (pl.r < pl.rT) { pl.r = Math.min(pl.rT, pl.r + dt * 0.03); pl.i.d.resize(pl.i.i, pl.r * 2, pl.r * 2 * pl.k); }
    }
    this.ageT -= dt;
    if (this.ageT <= 0) { this.ageT = 0.5; this.splats.age(G.time); this.drops.age(G.time); this.pools.age(G.time); this.bursts.age(G.time); this.smears.age(G.time); Wounds.age(G.time); }
    Wounds.update(dt);
  },
  updateHuman(h, dt) {
    const B = h.blood, U = B.U, lying = h.state !== 'active' && h.state !== 'getup';
    const pv = h.parts.pelvis.body.velocity, still = Math.hypot(pv.x, pv.y, pv.z) < 0.35;
    const wp = _bv, wn = new V3();
    B.wounds.forEach((w, i) => {
      w.age += dt;
      const rate = w.rate0 * Math.exp(-w.age / w.tau);
      const flow = rate * dt;
      w.vol += flow; if (!h.cutS || !h.cutS.lost.has(w.part)) B.loss = Math.min(B.vol, B.loss + flow);
      w.wet = Math.max(clamp(rate / 0.25, 0, 1), w.wet * Math.exp(-dt / 100), 0.12);
      // runs follow gravity in the body's frame, slowly
      const b = h.parts[w.part].body;
      _bq.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).invert();
      const down = _bv2.set(0, -1, 0).applyQuaternion(_bq);
      w.down.lerp(down, Math.min(1, dt * 0.35)).normalize();
      const R = w.kind === 2 ? w.R : w.kind === 5 ? w.R : Math.min(0.13, w.R + 0.0028 * Math.sqrt(w.vol * this.amt));
      const streak = w.kind === 2 || w.kind === 5 || lying ? 0 : Math.min(0.21, 0.0015 * w.vol * this.amt);
      w.streak = Math.max(w.streak || 0, streak);
      U.uWa.value[i].set(w.bind.x, w.bind.y, w.bind.z, R);
      U.uWb.value[i].set(w.core, w.kind === 2 ? Math.min(1, w.age / 2.5) * 0.85 : w.wet, w.kind, w.seed);
      U.uWc.value[i].set(w.down.x, w.down.y, w.down.z, w.streak);
      U.uWd.value[i].set(w.tan.x, w.tan.y, w.tan.z, w.near || 0);
      U.uWe.value[i].set(w.nBind.x, w.nBind.y, w.nBind.z, w.deep || 0.012);
      if (rate < 0.12) return;
      // blood leaving the body: drips while upright, pools while lying still
      this.toWorld(h, w, wp, wn);
      // the volume itself collects where it lands: under the body when lying, at the feet or along a trail when upright
      w.poolT -= dt; w.poolAcc = (w.poolAcc || 0) + flow * this.amt * (lying && wn.y > 0.5 ? 0.6 : 1);
      if (lying && !still) Wounds.drag(h, w, wp, b, dt);
      if (w.poolT <= 0 && (still || !lying)) {
        w.poolT = 0.3;
        if (still) this.feedPool(h, wp, w.poolAcc);
        w.poolAcc = 0;
      }
      if (!lying) { // visible drops falling from the wound
        w.drip += dt * Math.min(3 * this.amt, rate / 0.4 * this.amt);
        while (w.drip >= 1) {
          w.drip -= 1;
          const p = wp.clone().addScaledVector(wn, 0.004);
          const floor = Phys.raycast(p, p.clone().add(new V3(0, -3, 0)), GROUP.STATIC);
          if (!floor) continue;
          const v = new V3(b.velocity.x, Math.min(0, b.velocity.y) - 0.2, b.velocity.z), h0 = p.y - floor.point.y;
          const t = (v.y + Math.sqrt(v.y * v.y + 2 * 9.81 * h0)) / 9.81;
          this.parts.emit(p, v, t, 0.005, 0.005, [0.2, 0.007, 0.007], [0.2, 0.007, 0.007], 1, 0, 9.81, false);
          const land = new V3(p.x + v.x * t, floor.point.y, p.z + v.z * t), vh = Math.hypot(v.x, v.z);
          this.pending.push({ t, p: land, n: floor.normal.clone(), sx: rand(0.018, 0.03) * (1 + vh * 0.6), sy: rand(0.018, 0.028), ang: Math.atan2(v.z, v.x), type: 'drop' });
        }
      }
    });
    U.uWn.value = B.wounds.length;
  },
  feedPool(h, at, ml) {
    if (ml <= 0) return;
    const floor = Phys.raycast(at.clone().add(new V3(0, 0.05, 0)), at.clone().add(new V3(0, -2.5, 0)), GROUP.STATIC);
    if (!floor || floor.normal.y < 0.7) return;
    let pl = null;
    for (const o of this.poolList) if (o.c.distanceTo(floor.point) < Math.max(0.2, o.rT * 0.8)) { pl = o; break; }
    if (!pl) {
      if (this.poolList.length >= this.pools.max) this.poolList.shift();
      pl = { c: floor.point.clone(), vol: 0, r: 0.02, rT: 0.02, k: rand(0.75, 1), i: this.pools.add(floor.point, floor.normal, 0.04, 0.04, rand(0, PI * 2), 240) };
      this.poolList.push(pl);
    }
    pl.vol += ml;
    pl.rT = Math.min(0.75 + 0.2 * this.amt, Math.sqrt(pl.vol * 1e-6 / (PI * 0.0018))) / 0.78; // texture blob fills 78% of the quad
    pl.i.d.born[pl.i.i] = G.time;
  },

  // ------------------------------------------------------------ read-outs
  status(h) {
    if (!h.blood) return null;
    const B = h.blood;
    let rate = 0; for (const w of B.wounds) rate += w.rate0 * Math.exp(-w.age / w.tau);
    const lossPct = B.loss / B.vol;
    const lines = B.wounds.filter(w => w.kind !== 5 && (w.kind !== 2 || w.age < 600) && !(h.cutS && h.cutS.lost.has(w.part))).sort((a, b) => (a.keep ? 1 : 0) - (b.keep ? 1 : 0)).slice(-3).reverse().map(w => {
      const r = w.rate0 * Math.exp(-w.age / w.tau);
      const where = w.region === 'neck' ? 'Neck' : PART_LABEL[w.part.replace(/~.*$/, '')];
      const st = w.kind === 2 ? '' : r > 3 ? ' · heavy bleeding' : r > 1 ? ' · bleeding' : r > 0.12 ? ' · light bleeding' : ' · clotted';
      return `${w.label || WOUND_LABEL[w.kind]} - ${where}${st}`;
    });
    return { rate, loss: B.loss, lossPct, remain: 1 - lossPct, lines };
  },
};
