'use strict';
// ---------------------------------------------------------------------------
// Procedural textures (no image files needed)
// ---------------------------------------------------------------------------
const TEX = {};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h || w;
  return { c, ctx: c.getContext('2d') };
}

function texFrom(canvas, srgb, repeatX, repeatY) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = G.maxAniso || 4;
  if (repeatX) t.repeat.set(repeatX, repeatY || repeatX);
  t.needsUpdate = true;
  return t;
}

// height: Float32Array (0..1), returns canvas with tangent-space normal map
function heightToNormal(height, w, h, strength) {
  const { c, ctx } = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xl = height[y * w + ((x - 1 + w) % w)], xr = height[y * w + ((x + 1) % w)];
      const yu = height[((y - 1 + h) % h) * w + x], yd = height[((y + 1) % h) * w + x];
      let nx = (xl - xr) * strength, ny = (yd - yu) * strength, nz = 1;
      const l = Math.sqrt(nx * nx + ny * ny + 1); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function pixelCanvas(w, h, fn) {
  const { c, ctx } = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const col = [0, 0, 0, 255];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    col[3] = 255; fn(x, y, col);
    const i = (y * w + x) * 4;
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = col[3];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildTextures() {
  // ---------- Floor tiles: 1024px = 4 m (16 tiles of 1 m) ----------
  {
    const N = 1024, tiles = 4, ts = N / tiles, grout = 5;
    const h = new Float32Array(N * N);
    const tileShade = [];
    const tileHue = [];
    for (let i = 0; i < 16; i++) { tileShade.push(rand(-13, 11)); tileHue.push(rand(-0.025, 0.025)); }
    const wear = new Float32Array(N * N); // polished by feet (smooth) vs. untouched (matte)
    const color = pixelCanvas(N, N, (x, y, c) => {
      const tx = Math.floor(x / ts), ty = Math.floor(y / ts);
      const lx = x - tx * ts, ly = y - ty * ts;
      const edge = Math.min(lx, ly, ts - 1 - lx, ts - 1 - ly);
      const n = fbm(x / 64, y / 64, 4, 3, 16), fine = fbm(x / 7, y / 7, 3, 13, 0);
      const sp = hash2(x, y, 9);
      let v;
      if (edge < grout) { v = 70 + n * 22 + fine * 14; h[y * N + x] = edge / grout * 0.35; }
      else {
        // a little darker towards the grout where dirt collects, chipped corners, specks in the vinyl
        const near = Math.max(0, 1 - (edge - grout) / 16), corner = Math.min(lx, ts - 1 - lx) < 10 && Math.min(ly, ts - 1 - ly) < 10 && hash2(tx, ty, 31) > 0.7;
        v = 178 + tileShade[ty * 4 + tx] + (n - 0.5) * 20 + (fine - 0.5) * 7 + (sp > 0.985 ? -26 : 0) + (sp < 0.008 ? 12 : 0) - near * near * 22 - (corner ? 38 : 0);
        h[y * N + x] = corner ? 0.3 : 0.4 + Math.min(1, (edge - grout) / 4) * 0.6 - (sp > 0.985 ? 0.05 : 0);
      }
      const grime = fbm(x / 180, y / 180, 3, 11, 0);
      v -= Math.max(0, grime - 0.52) * 75;
      wear[y * N + x] = fbm(x / 260, y / 90, 3, 17, 0);
      const k = tileHue[ty * 4 + tx];
      c[0] = v * (0.965 + k); c[1] = v * 0.985; c[2] = v * (1.0 - k * 0.6);
    });
    const { ctx } = { ctx: color.getContext('2d') };
    // rubber scuffs from shoes and trolley wheels: dark, short, curved
    for (let i = 0; i < 150; i++) {
      ctx.strokeStyle = `rgba(${rand(18, 40) | 0},${rand(18, 36) | 0},${rand(18, 34) | 0},${rand(0.05, 0.2)})`;
      ctx.lineWidth = rand(0.8, 3.5); ctx.lineCap = 'round';
      ctx.beginPath();
      const x = rand(0, N), y = rand(0, N), a = rand(0, 6.28), l = rand(6, 60);
      ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rand(-8, 8), y + Math.sin(a) * l * 0.5 + rand(-8, 8), x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    // long wheel tracks
    for (let i = 0; i < 6; i++) { const y = rand(0, N), a = rand(-0.08, 0.08); ctx.strokeStyle = `rgba(30,30,32,${rand(0.03, 0.07)})`; ctx.lineWidth = rand(3, 6); ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(N * 0.33, y + N * a, N * 0.66, y - N * a, N, y); ctx.stroke(); }
    // stains: dried spills, a ring from a bucket
    for (let i = 0; i < 9; i++) { const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1), t = rand(0.04, 0.1); g.addColorStop(0, `rgba(90,82,66,${t})`); g.addColorStop(0.75, `rgba(80,72,58,${t * 0.8})`); g.addColorStop(1, 'rgba(80,72,58,0)'); ctx.save(); ctx.translate(rand(0, N), rand(0, N)); ctx.rotate(rand(0, 3)); ctx.scale(rand(14, 46), rand(10, 30)); ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore(); }
    { ctx.strokeStyle = 'rgba(70,66,58,0.09)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(rand(100, N - 100), rand(100, N - 100), 22, 0, 6.283); ctx.stroke(); }
    const rough = pixelCanvas(N, N, (x, y, c) => {
      const hv = h[y * N + x];
      const n = fbm(x / 90, y / 90, 3, 5, 0), w = wear[y * N + x];
      const r = hv < 0.4 ? 240 : 70 + n * 60 + (1 - w) * 70;
      c[0] = r; c[1] = r; c[2] = r;
    });
    TEX.floor = texFrom(color, true);
    TEX.floorRough = texFrom(rough, false);
    TEX.floorNormal = texFrom(heightToNormal(h, N, N, 3), false);
  }

  // ---------- Concrete 512px = 4 m ----------
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const n = fbm(x / 40, y / 40, 5, 21, 12.8);
      const m = fbm(x / 8, y / 8, 2, 33, 64);
      const pore = hash2(x, y, 77) > 0.992 ? -35 : 0;
      h[y * N + x] = n * 0.7 + m * 0.3 + (pore ? -0.3 : 0);
      const v = 128 + (n - 0.5) * 50 + (m - 0.5) * 16 + pore;
      c[0] = v; c[1] = v * 0.99; c[2] = v * 0.96;
    });
    TEX.concrete = texFrom(color, true);
    TEX.concreteNormal = texFrom(heightToNormal(h, N, N, 2.5), false);
  }

  // ---------- Wall panels 1024px = 4 m x 4 m (panels 2 m x 1 m) ----------
  {
    const N = 1024, pw = N / 2, ph = N / 4;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const lx = x % pw, ly = y % ph;
      const e = Math.min(lx, ly, pw - 1 - lx, ph - 1 - ly);
      const n = fbm(x / 120, y / 120, 3, 41, 8.53);
      let v = 214 + (n - 0.5) * 14 - (ly / ph) * 6;
      let hv = 1;
      if (e < 3) { v = 120; hv = 0; } else if (e < 6) { v -= 14; hv = 0.6; }
      // screws
      const sx = Math.min(lx, pw - lx), sy = Math.min(ly, ph - ly);
      if (Math.hypot(sx - 16, sy - 16) < 5) { v = 160; hv = 1.2; }
      h[y * N + x] = hv;
      c[0] = v * 0.98; c[1] = v * 0.995; c[2] = v;
    });
    TEX.wall = texFrom(color, true);
    TEX.wallNormal = texFrom(heightToNormal(h, N, N, 2), false);
  }

  // ---------- Diamond steel plate 512px = 1 m ----------
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const cell = 64;
      const u = (x % cell) / cell - 0.5, v = (y % cell) / cell - 0.5;
      const row = Math.floor(y / cell) % 2;
      // elongated diamonds alternating
      let du = row ? v : u, dv = row ? u : v;
      const d = Math.abs(du) * 3.2 + Math.abs(dv) * 0.9;
      const bump = d < 0.42 ? 1 - d / 0.42 : 0;
      h[y * N + x] = Math.min(1, bump * 2.2);
      const n = fbm(x / 30, y / 60, 3, 51, 0);
      const vv = 120 + n * 40 + bump * 25;
      c[0] = vv; c[1] = vv * 1.01; c[2] = vv * 1.04;
    });
    TEX.plate = texFrom(color, true);
    TEX.plateNormal = texFrom(heightToNormal(h, N, N, 4), false);
  }

  // ---------- Hazard stripes 256px = 1 m ----------
  {
    const N = 256;
    const color = pixelCanvas(N, N, (x, y, c) => {
      const s = Math.floor((x + y) / 32) % 2;
      const wear = fbm(x / 10, y / 10, 3, 61, 25.6);
      if (s === 0 && wear > 0.32) { c[0] = 236; c[1] = 182; c[2] = 22; }
      else { const v = 28 + wear * 20; c[0] = v; c[1] = v; c[2] = v; }
    });
    TEX.hazard = texFrom(color, true);
  }

  // ---------- Wooden crate 512 ----------
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const border = 46;
      const inFrame = x < border || y < border || x > N - border || y > N - border;
      const diag = Math.abs((x - y)) < border * 0.7 && !inFrame;
      const plank = Math.floor(y / (N / 5));
      const ly = y % (N / 5);
      const grain = Math.sin((x * 0.05 + fbm(x / 60, y / 12, 3, 71 + plank, 0) * 8)) * 0.5 + 0.5;
      let base = [150, 104, 58];
      let k = 0.82 + grain * 0.22 + (hash2(plank, 1, 5) - 0.5) * 0.15;
      let hv = 1;
      if (inFrame || diag) { k = 0.75 + grain * 0.2; hv = 1.3; }
      if (!inFrame && !diag && ly < 4) { k = 0.35; hv = 0.2; }
      const nail = inFrame && (Math.hypot((x % (N - border)) - border / 2, (y % (N - border)) - border / 2) < 6);
      if (nail) { base = [90, 90, 95]; k = 1; hv = 1.6; }
      h[y * N + x] = hv;
      c[0] = base[0] * k; c[1] = base[1] * k; c[2] = base[2] * k;
    });
    TEX.crate = texFrom(color, true);
    TEX.crateNormal = texFrom(heightToNormal(h, N, N, 2), false);
  }

  // ---------- Cardboard 256 ----------
  {
    const N = 256;
    const color = pixelCanvas(N, N, (x, y, c) => {
      const n = fbm(x / 20, y / 20, 3, 81, 12.8);
      let r = 176 + n * 26, g = 136 + n * 20, b = 88 + n * 12;
      if (Math.abs(y - N / 2) < 20) { r = 196; g = 170; b = 120; }
      c[0] = r; c[1] = g; c[2] = b;
    });
    TEX.cardboard = texFrom(color, true);
  }

  // ---------- Crash mat (blue vinyl) 512 = 2 m ----------
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const n = fbm(x / 25, y / 25, 4, 91, 20.48);
      const seam = (x % 256) < 4 || (y % 256) < 4;
      const stitch = ((x % 256) === 8 || (y % 256) === 8) && ((x + y) % 6 < 3);
      h[y * N + x] = seam ? 0 : 0.6 + n * 0.4;
      let v = 0.85 + n * 0.25;
      if (seam) v = 0.55;
      if (stitch) v = 1.3;
      c[0] = 30 * v; c[1] = 74 * v; c[2] = 150 * v;
    });
    TEX.mat = texFrom(color, true);
    TEX.matNormal = texFrom(heightToNormal(h, N, N, 3), false);
  }

  // ---------- Fabric weave normal 256 ----------
  {
    const N = 256;
    const h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = Math.sin(x * Math.PI / 2) * 0.5 + 0.5, b = Math.sin(y * Math.PI / 2) * 0.5 + 0.5;
      const over = (Math.floor(x / 4) + Math.floor(y / 4)) % 2;
      h[y * N + x] = (over ? a : b) * 0.7 + fbm(x / 6, y / 6, 2, 101, 42.67) * 0.3;
    }
    TEX.fabricNormal = texFrom(heightToNormal(h, N, N, 1.2), false);
    TEX.fabricNormal.repeat.set(6, 6);
  }

  // ---------- Barrels (side label) ----------
  function barrelTex(baseRGB, label) {
    const W = 512, H = 256;
    const c = pixelCanvas(W, H, (x, y, col) => {
      const n = fbm(x / 30, y / 30, 3, 111, 0);
      const rib = Math.abs(((y / H) * 3) % 1 - 0.5) < 0.02;
      let k = 0.85 + n * 0.25 - (rib ? 0.25 : 0);
      const scratch = hash2(x >> 1, y, 3) > 0.997;
      col[0] = baseRGB[0] * k + (scratch ? 60 : 0); col[1] = baseRGB[1] * k + (scratch ? 60 : 0); col[2] = baseRGB[2] * k + (scratch ? 60 : 0);
    });
    if (label) {
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#f2c01a'; ctx.fillRect(0, 98, W, 64);
      ctx.fillStyle = '#111';
      ctx.font = 'bold 38px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const cx of [128, 384]) {
        ctx.fillText(label, cx + 20, 131);
        ctx.beginPath(); ctx.moveTo(cx - 92, 148); ctx.lineTo(cx - 72, 112); ctx.lineTo(cx - 52, 148); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f2c01a'; ctx.fillRect(cx - 74, 122, 4, 14); ctx.fillRect(cx - 74, 139, 4, 4); ctx.fillStyle = '#111';
      }
    }
    return texFrom(c, true);
  }
  TEX.barrelRed = barrelTex([170, 30, 26], 'EXPLOSIVE');
  TEX.barrelBlue = barrelTex([30, 70, 150], null);
  TEX.barrelGreen = barrelTex([60, 110, 60], null);

  // ---------- Target face ----------
  {
    const { c, ctx } = makeCanvas(256);
    ctx.fillStyle = '#efe9dc'; ctx.fillRect(0, 0, 256, 256);
    for (let r = 120; r > 0; r -= 15) {
      ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.fillStyle = (r / 15) % 2 ? '#1b1b1b' : '#efe9dc'; ctx.fill();
    }
    ctx.beginPath(); ctx.arc(128, 128, 12, 0, Math.PI * 2); ctx.fillStyle = '#d33'; ctx.fill();
    TEX.target = texFrom(c, true);
  }

  // ---------- Decals ----------
  {
    const { c, ctx } = makeCanvas(128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    g.addColorStop(0, 'rgba(10,10,10,1)'); g.addColorStop(0.18, 'rgba(25,25,25,0.95)'); g.addColorStop(0.3, 'rgba(60,60,60,0.5)'); g.addColorStop(1, 'rgba(60,60,60,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(30,30,30,0.6)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      const a = rand(0, 6.28); ctx.beginPath(); ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * rand(20, 40), 64 + Math.sin(a) * rand(20, 40)); ctx.stroke();
    }
    TEX.bulletHole = texFrom(c, true);
    TEX.bulletHole.wrapS = TEX.bulletHole.wrapT = THREE.ClampToEdgeWrapping;
  }
  {
    const N = 256;
    const c = pixelCanvas(N, N, (x, y, col) => {
      const dx = x / N - 0.5, dy = y / N - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const n = fbm(x / 18, y / 18, 4, 131, 0);
      const a = clamp(1 - r * (0.9 + n * 0.6), 0, 1);
      col[0] = 14; col[1] = 12; col[2] = 10; col[3] = Math.pow(a, 0.7) * 235;
    });
    TEX.scorch = texFrom(c, true);
    TEX.scorch.wrapS = TEX.scorch.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ---------- Particles ----------
  {
    const { c, ctx } = makeCanvas(64);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    TEX.soft = new THREE.CanvasTexture(c);
  }
  {
    const N = 128;
    const c = pixelCanvas(N, N, (x, y, col) => {
      const dx = x / N - 0.5, dy = y / N - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const n = fbm(x / 14, y / 14, 4, 141, 0);
      const a = clamp((1 - r) * 1.4 - (1 - n) * 0.6, 0, 1);
      col[0] = 255; col[1] = 255; col[2] = 255; col[3] = a * 255;
    });
    TEX.smoke = new THREE.CanvasTexture(c);
  }

  // ---------- Sand / backstop ----------
  {
    const N = 512;
    const h = new Float32Array(N * N);
    const color = pixelCanvas(N, N, (x, y, c) => {
      const n = fbm(x / 16, y / 16, 5, 151, 32);
      const g = hash2(x, y, 7);
      h[y * N + x] = n + g * 0.15;
      c[0] = 150 + n * 50 + g * 15; c[1] = 126 + n * 40 + g * 12; c[2] = 86 + n * 25;
    });
    TEX.sand = texFrom(color, true);
    TEX.sandNormal = texFrom(heightToNormal(h, N, N, 3), false);
  }

  // ---------- Brushed steel ----------
  {
    const N = 256;
    const c = pixelCanvas(N, N, (x, y, col) => {
      const n = valueNoise(x / 0.7, y / 40, 161, 0) * 0.6 + valueNoise(x / 3, y / 90, 162, 0) * 0.4;
      const v = 150 + n * 50;
      col[0] = v; col[1] = v; col[2] = v * 1.03;
    });
    TEX.steel = texFrom(c, true);
  }

  // ---------- Spawn ring floor marking ----------
  {
    const { c, ctx } = makeCanvas(1024);
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.strokeStyle = 'rgba(57,224,196,0.85)';
    ctx.lineWidth = 18; ctx.beginPath(); ctx.arc(512, 512, 470, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 6; ctx.setLineDash([30, 20]); ctx.beginPath(); ctx.arc(512, 512, 420, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(57,224,196,0.85)'; ctx.font = 'bold 64px Bahnschrift, Segoe UI, Arial'; ctx.textAlign = 'center';
    ctx.fillText('SUBJECT', 512, 300); ctx.fillText('SPAWN', 512, 790);
    for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(512, 512); ctx.rotate(i * Math.PI / 2); ctx.fillRect(-6, -470, 12, 80); ctx.restore(); }
    TEX.spawnRing = texFrom(c, true);
    TEX.spawnRing.wrapS = TEX.spawnRing.wrapT = THREE.ClampToEdgeWrapping;
  }
}

// Area sign texture
function signTexture(code, title, sub, color) {
  const { c, ctx } = makeCanvas(1024, 256);
  ctx.fillStyle = '#1a2328'; ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = color || '#39e0c4'; ctx.fillRect(0, 0, 220, 256);
  ctx.fillStyle = '#0c1214'; ctx.font = 'bold 120px Bahnschrift, Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(code, 110, 134);
  ctx.textAlign = 'left'; ctx.fillStyle = '#f2f6f7'; ctx.font = '600 78px Bahnschrift, Segoe UI, Arial';
  ctx.fillText(title, 256, 108);
  ctx.fillStyle = '#8fa3ab'; ctx.font = '40px Bahnschrift, Segoe UI, Arial';
  ctx.fillText(sub, 258, 190);
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 1018, 250);
  return texFrom(c, true);
}

// Dynamic text display texture (impact sensor etc.)
function makeDisplay(w, h) {
  const { c, ctx } = makeCanvas(w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { c, ctx, tex };
}
