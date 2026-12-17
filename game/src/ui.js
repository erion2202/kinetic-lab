'use strict';
// ---------------------------------------------------------------------------
// Menus, HUD, inspector, spawn menu, subject context menu, toasts, input
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function toast(msg, kind) {
  const box = $('toasts'); if (!box) return;
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = msg;
  if (kind === 'warn') d.style.borderLeftColor = 'var(--acc2)';
  box.appendChild(d);
  while (box.children.length > 5) box.removeChild(box.firstChild);
  setTimeout(() => d.classList.add('out'), 2600);
  setTimeout(() => d.remove(), 3100);
}

const SPAWN_ITEMS = [
  { kind: 'human', key: 'male', name: 'Test Subject (M)', desc: 'Active ragdoll, 75 kg', cat: 'Subjects' },
  { kind: 'human', key: 'female', name: 'Test Subject (F)', desc: 'Active ragdoll, 62 kg', cat: 'Subjects' },
  { kind: 'human', key: 'dummy', name: 'Crash Dummy', desc: 'Passive ragdoll', cat: 'Subjects' },
];
for (const k in PROP_DEFS) { const d = PROP_DEFS[k]; if (!d.hidden) SPAWN_ITEMS.push({ kind: 'prop', key: k, name: d.name, desc: d.desc, cat: d.cat }); }
SPAWN_ITEMS.push({ kind: 'tool', key: 'blastgun', name: 'Blast Shotgun', desc: 'Monstrously powerful: one hit tears a subject apart', cat: 'Weapons' });
const SPAWN_CATS = ['Subjects', 'Props', 'Furniture', 'Heavy', 'Toys', 'Explosives', 'Weapons'];
// the four worlds: [scenario, title, text, picture]
const WORLD_CARDS = [
  ['sandbox', 'Laboratory', 'The test lab: fall tower, blast chamber, shooting range, launch pad and wrecking ball.', '<rect width="300" height="110" fill="#1b2a33"/><path d="M0 82h300v28H0z" fill="#8e979c"/><path d="M0 82l60-14h180l60 14z" fill="#aab3b7"/><path d="M18 82V22h44v60M240 82V30h42v52" stroke="#e0a21b" stroke-width="4" fill="none"/><path d="M62 76l8-8 8-8 8-8 8-8h22" stroke="#5c6a72" stroke-width="5" fill="none"/><path d="M196 8v34" stroke="#ccc" stroke-width="2"/><circle cx="196" cy="52" r="11" fill="#39424a"/><circle cx="150" cy="52" r="5" fill="#e8c3a0"/><path d="M150 57v16M150 61l-8 8M150 61l8 8M150 73l-6 14M150 73l6 14" stroke="#39e0c4" stroke-width="4" stroke-linecap="round"/>'],
  ['machines', 'Machine World', 'Crusher, blender, shredder, saw line, centrifuge, wind fan and a human cannon in one factory hall.', '<rect width="300" height="110" fill="#4b2a20"/><path d="M0 60h300v50H0z" fill="#2c4a40"/><path d="M0 88h300v22H0z" fill="#9b958b"/><path d="M24 92V18h10v74M84 92V18h10v74" fill="#e5a413"/><path d="M30 34h58v20H30z" fill="#2a2f34"/><path d="M52 18h14v18H52z" fill="#b9c2c8"/><path d="M24 90h70v6H24z" fill="#1d2226"/><path d="M126 30h40l-6 48h-28z" fill="#9fc7d0" opacity=".75"/><path d="M128 56h36l-4 22h-26z" fill="#a3121a"/><path d="M130 78h32v14h-32z" fill="#333a40"/><circle cx="232" cy="58" r="26" fill="#c9d0d4" stroke="#8a9298" stroke-width="5" stroke-dasharray="6 4"/><circle cx="232" cy="58" r="5" fill="#2a2f34"/><path d="M190 86h92v8h-92z" fill="#1f5fa8"/>'],
  ['city', 'City', 'Nine crossings, shops you can walk into, a park, ramps, traffic, people everywhere, and cars you can drive.', '<rect width="300" height="110" fill="#8fb9dc"/><path d="M0 84V24h62v60zM72 84V8h54v76zM188 84V30h52v54zM246 84V14h54v70z" fill="#c9b79c"/><path d="M72 8h54v76H72zM246 14h54v70h-54z" fill="#a4674f"/><path d="M10 34h10v12H10zm18 0h10v12H28zm18 0h10v12H46zM10 56h10v12H10zm18 0h10v12H28zm18 0h10v12H46zM80 18h9v12h-9zm16 0h9v12h-9zm16 0h8v12h-8zM80 42h9v12h-9zm16 0h9v12h-9zm16 0h8v12h-8zM196 40h10v12h-10zm20 0h10v12h-10zM254 26h10v12h-10zm20 0h10v12h-10zM254 50h10v12h-10zm20 0h10v12h-10z" fill="#2c3a46"/><path d="M0 84h300v26H0z" fill="#44474b"/><path d="M6 97h24m18 0h24m18 0h24m18 0h24m18 0h24m18 0h24m18 0h24" stroke="#e8e8e8" stroke-width="3"/><circle cx="157" cy="58" r="18" fill="#4f7a33"/><path d="M155 70h4v16h-4z" fill="#5d4632"/><path d="M196 94v-9l12-9h24l12 9h8v9z" fill="#c7372c"/><circle cx="206" cy="95" r="5" fill="#17191b"/><circle cx="240" cy="95" r="5" fill="#17191b"/>'],
  ['stairway', 'Giant Staircase', 'A very long stone staircase with a slide beside it. Push people down, or send a boulder after them.', '<rect width="300" height="110" fill="#9cc4e2"/><path d="M0 110V98h20V90h20V82h20V74h20V66h20V58h20V50h20V42h20V34h20V26h20V18h100v92z" fill="#d8cfbb"/><path d="M0 98h20V90h20V82h20V74h20V66h20V58h20V50h20V42h20V34h20V26h20V18h100" stroke="#8f8672" stroke-width="2" fill="none"/><circle cx="166" cy="22" r="11" fill="#77726a"/><circle cx="98" cy="46" r="4" fill="#e8c3a0"/><path d="M100 50l10 8M104 53l-2 9M110 58l9-1M110 58l4 8" stroke="#39506b" stroke-width="3.5" stroke-linecap="round"/>'],
];

const SETTINGS_SCHEMA = [
  { h: 'Graphics' },
  { k: 'quality', label: 'Graphics quality', type: 'seg', opts: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']] },
  { k: 'fov', label: 'Field of view', type: 'range', min: 60, max: 110, step: 1, fmt: v => v + '°' },
  { k: 'showFps', label: 'Show FPS counter', type: 'toggle' },
  { k: 'shake', label: 'Camera shake', type: 'toggle' },
  { h: 'Controls' },
  { k: 'sens', label: 'Mouse sensitivity', type: 'range', min: 0.2, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
  { k: 'invertY', label: 'Invert mouse Y', type: 'toggle' },
  { h: 'Audio' },
  { k: 'volume', label: 'Master volume', type: 'range', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
  { k: 'talk', label: 'People talk', type: 'seg', opts: [['off', 'Off'], ['text', 'Text'], ['voice', 'Text + voice']] },
  { h: 'Simulation' },
  { k: 'physicsRate', label: 'Physics rate', type: 'seg', opts: [[60, '60 Hz'], [90, '90 Hz'], [120, '120 Hz'], [180, '180 Hz']] },
  { k: 'maxHumans', label: 'Max test subjects', type: 'range', min: 2, max: 24, step: 1, fmt: v => String(v) },
  { k: 'blood', label: 'Blood & wounds', type: 'toggle' },
  { k: 'goreLevel', label: 'Gore amount', type: 'seg', opts: [[1, 'Realistic'], [2, 'Heavy'], [3.2, 'Extreme']] },
  { k: 'gore', label: 'Dismemberment (guns, explosions, sword)', type: 'toggle' },
];

const KEY_HELP = [
  ['Movement', [['Move', 'W A S D'], ['Look', 'Mouse'], ['Jump', 'Space'], ['Sprint', 'Shift'], ['Crouch', 'C'], ['Noclip fly', 'V']]],
  ['Cars', [['Get in / get out', 'F'], ['Drive', 'W A S D'], ['Handbrake', 'Space'], ['Horn', 'LMB'], ['Look around', 'Mouse']]],
  ['Interaction', [['Use tool / press button', 'LMB'], ['Grab object or subject', 'RMB (hold)'], ['Throw grabbed', 'LMB while grabbing, or swing the mouse and let go of RMB'], ['Grab distance', 'Wheel while grabbing'], ['Tool alt action', 'E'], ['Turn what you hold', 'R + mouse'], ['Roll what you hold', 'R + wheel'], ['Freeze / unfreeze a body part or object', 'P'], ['Freeze / unfreeze the whole person', 'Shift + P'], ['Subject actions menu', 'F'], ['Spawn menu', 'Q']]],
  ['Tools (press the key again for the next weapon on it)', [['Manipulator', '1'], ['Pistol, revolver', '2'], ['Assault rifle, submachine gun, minigun', '3'], ['Shotgun, sniper rifle, crossbow', '4'], ['Photon blade', '5'], ['Boxing gloves, baseball bat, sledgehammer', '6'], ['Grenade', '7'], ['Remote charges, rocket launcher', '8'], ['Tether', '9'], ['Toolgun', '0'], ['Katana, longsword, battle axe', 'B'], ['Guns: aim down the sights / scope', 'E'], ['Melee: full-power swing', 'LMB (hold)'], ['Melee: overhead strike', 'E'], ['Next / previous tool', 'Wheel']]],
  ['Simulation', [['Worlds', 'M'], ['Undo last spawn', 'Z'], ['Revive & heal all subjects', 'R'], ['Spawn subject', 'N'], ['Slow motion', 'T'], ['Toggle gravity', 'G'], ['Freeze time', 'X'], ['Clear props', 'Delete'], ['Clear everything', 'K'], ['Toggle help', 'H'], ['Pause menu', 'Esc']]],
];

const UI = {
  overlay: null, panelReturn: 'menu', expectUnlock: false, lastAim: null, inspT: 0, inspHuman: null,
  fpsAcc: 0, fpsN: 0, fpsShown: 0, spawnTab: 'Subjects', thumbsDone: false,

  init() {
    this.canvas = $('gl');
    // menu buttons
    document.querySelectorAll('#mainMenu [data-act], #pauseMenu [data-act]').forEach(b => b.addEventListener('click', () => { SFX.init(); SFX.click(900); this.act(b.dataset.act, b.closest('#pauseMenu') ? 'pause' : 'menu'); }));
    $('panelClose').addEventListener('click', () => this.closePanel());
    $('clickResume').addEventListener('click', () => this.lock());
    this.canvas.addEventListener('click', () => { if (G.state === 'playing' && !G.input.locked && !this.overlay) this.lock(); });
    document.addEventListener('pointerlockchange', () => this.onLockChange());
    document.addEventListener('pointerlockerror', () => { if (G.state === 'playing' && !this.overlay) this.show('clickResume', true); });
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('mousemove', (e) => { if (G.input.locked) { G.input.dx += clamp(e.movementX, -300, 300); G.input.dy += clamp(e.movementY, -300, 300); } });
    window.addEventListener('mousedown', (e) => this.onMouse(e, true));
    window.addEventListener('mouseup', (e) => this.onMouse(e, false));
    window.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => { G.input.keys = {}; if (G.player && G.player.tool.primaryUp) G.player.tool.primaryUp(); if (Grabber.active) Grabber.release(false); });
    this.buildToolbar();
    this.buildInspector();
    this.buildHelp();
    this.buildSpawnTabs();
  },

  // ------------------------------------------------------------ screens
  show(id, on) { const el = $(id); if (el) el.classList.toggle('show', on !== false); },
  hideScreens() { for (const id of ['mainMenu', 'panel', 'pauseMenu', 'spawnMenu', 'ctxMenu', 'clickResume', 'loading']) this.show(id, false); },
  overlayOpen() { return !!this.overlay; },

  act(a, from) {
    switch (a) {
      case 'play': Game.start('sandbox'); break;
      case 'resume': this.resume(); break;
      case 'restart': Game.start(Game.scenario); break;
      case 'worlds': this.openPanel('worlds', from); break;
      case 'clear': Game.clearAll(); this.resume(); break;
      case 'scenarios': this.openPanel('scenarios', from); break;
      case 'settings': this.openPanel('settings', from); break;
      case 'controls': this.openPanel('controls', from); break;
      case 'menu': Game.toMenu(); break;
      case 'quit': Game.quit(); break;
    }
  },

  lock() {
    this.show('clickResume', false);
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => { if (G.state === 'playing' && !this.overlay) this.show('clickResume', true); });
    } catch (e) { this.show('clickResume', true); }
  },
  unlock() { this.expectUnlock = true; if (document.pointerLockElement) document.exitPointerLock(); },
  onLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    G.input.locked = locked;
    if (locked) { this.show('clickResume', false); this.expectUnlock = false; return; }
    if (G.player && G.player.tool.primaryUp) G.player.tool.primaryUp();
    if (Grabber.active) Grabber.release(false);
    if (this.expectUnlock) { this.expectUnlock = false; return; }
    if (G.state === 'playing' && !this.overlay) this.pause();
  },

  pause() {
    if (G.state !== 'playing') return;
    this.closeOverlay(true);
    G.state = 'paused';
    this.unlock();
    this.show('pauseMenu');
    this.show('clickResume', false);
  },
  resume() {
    this.show('pauseMenu', false); this.show('panel', false);
    G.state = 'playing';
    this.lock();
  },

  // ------------------------------------------------------------ panels
  openPanel(kind, from) {
    this.panelReturn = from;
    if (from === 'menu') this.show('mainMenu', false); else this.show('pauseMenu', false);
    const body = $('panelBody'), title = $('panelTitle');
    body.innerHTML = '';
    if (kind === 'worlds') { title.textContent = 'Worlds'; this.fillWorlds(body); }
    if (kind === 'scenarios') { title.textContent = 'Scenarios'; this.fillScenarios(body); }
    if (kind === 'settings') { title.textContent = 'Settings'; this.fillSettings(body); }
    if (kind === 'controls') { title.textContent = 'Controls'; this.fillControls(body); }
    this.show('panel');
  },
  closePanel() {
    this.show('panel', false);
    if (this.panelReturn === 'menu') this.show('mainMenu'); else this.show('pauseMenu');
  },
  fillWorlds(body) {
    const wrap = document.createElement('div'); wrap.className = 'cards worlds';
    for (const [id, name, text, pic] of WORLD_CARDS) {
      const c = document.createElement('button'), here = G.state !== 'menu' && World.cur && World.cur.id === (SCENARIOS[id].world || 'lab'); c.className = 'card';
      c.innerHTML = '<svg viewBox="0 0 300 110" preserveAspectRatio="xMidYMid slice">' + pic + '</svg><h3>' + name + (here ? ' <span class="here">you are here</span>' : '') + '</h3><p>' + text + '</p>';
      c.addEventListener('click', () => { SFX.init(); SFX.click(900); this.show('panel', false); Game.start(id); }); wrap.appendChild(c);
    }
    body.appendChild(wrap);
  },
  fillScenarios(body) {
    const wrap = document.createElement('div'); wrap.className = 'cards';
    for (const id in SCENARIOS) {
      const s = SCENARIOS[id];
      const c = document.createElement('button'); c.className = 'card';
      c.innerHTML = `<div class="tag">${s.tag}</div><h3>${s.name}</h3><p>${s.desc}</p>`;
      c.addEventListener('click', () => { SFX.init(); SFX.click(900); this.show('panel', false); Game.start(id); });
      wrap.appendChild(c);
    }
    body.appendChild(wrap);
  },
  fillSettings(body) {
    const S = G.settings;
    const wrap = document.createElement('div'); wrap.className = 'settings';
    for (const it of SETTINGS_SCHEMA) {
      if (it.h) { const h = document.createElement('h4'); h.textContent = it.h; wrap.appendChild(h); continue; }
      const row = document.createElement('div'); row.className = 'row';
      const lab = document.createElement('span'); lab.textContent = it.label; row.appendChild(lab);
      if (it.type === 'seg') {
        const seg = document.createElement('div'); seg.className = 'seg';
        for (const [v, t] of it.opts) {
          const b = document.createElement('button'); b.textContent = t; if (S[it.k] === v) b.className = 'on';
          b.addEventListener('click', () => { S[it.k] = v; seg.querySelectorAll('button').forEach(x => x.className = ''); b.className = 'on'; Game.applySettings(); SFX.click(1100); });
          seg.appendChild(b);
        }
        row.appendChild(seg);
      } else if (it.type === 'toggle') {
        const b = document.createElement('button'); b.className = 'toggle' + (S[it.k] ? ' on' : '');
        b.addEventListener('click', () => { S[it.k] = !S[it.k]; b.classList.toggle('on', S[it.k]); Game.applySettings(); SFX.click(1100); });
        row.appendChild(b);
      } else if (it.type === 'range') {
        const box = document.createElement('div'); box.style.display = 'flex'; box.style.alignItems = 'center'; box.style.gap = '8px';
        const r = document.createElement('input'); r.type = 'range'; r.min = it.min; r.max = it.max; r.step = it.step; r.value = S[it.k];
        const val = document.createElement('span'); val.className = 'val'; val.textContent = it.fmt(S[it.k]);
        r.addEventListener('input', () => { S[it.k] = parseFloat(r.value); val.textContent = it.fmt(S[it.k]); Game.applySettings(); });
        box.appendChild(r); box.appendChild(val); row.appendChild(box);
      }
      wrap.appendChild(row);
    }
    const br = document.createElement('div'); br.className = 'btnrow';
    const reset = document.createElement('button'); reset.className = 'btn'; reset.textContent = 'Reset to defaults';
    reset.addEventListener('click', () => { G.settings = Object.assign({}, DEFAULT_SETTINGS); Game.applySettings(); body.innerHTML = ''; this.fillSettings(body); toast('Settings reset'); });
    const done = document.createElement('button'); done.className = 'btn'; done.textContent = 'Done';
    done.addEventListener('click', () => this.closePanel());
    br.appendChild(reset); br.appendChild(done); wrap.appendChild(br);
    body.appendChild(wrap);
  },
  fillControls(body) {
    const wrap = document.createElement('div'); wrap.className = 'keys';
    for (const [sec, rows] of KEY_HELP) {
      const h = document.createElement('h4'); h.textContent = sec; wrap.appendChild(h);
      for (const [what, key] of rows) {
        const d = document.createElement('div');
        d.innerHTML = `<span>${what}</span><span>${key.split(' / ').map(k => `<kbd>${k}</kbd>`).join(' ')}</span>`;
        wrap.appendChild(d);
      }
    }
    body.appendChild(wrap);
    const p = document.createElement('p'); p.style.color = 'var(--dim)'; p.style.fontSize = '13px'; p.style.marginTop = '18px';
    p.textContent = 'Walk up to a pedestal and left-click its button to run machines. Subjects bleed from gunshot wounds and cuts, bruise from heavy impacts, and lose consciousness after heavy blood loss; the inspector lists their injuries. Bullets leave a small entry hole and a torn exit wound. A close shotgun blast destroys a head or takes a limb off, explosions tear limbs away, and swords and the axe cut through whatever the blade passes: heads, hands, fingers, limbs or the whole body. In the machine world the LOAD buttons put a person into the machine beside them. Crates, furniture and cars can be broken, crushed or set on fire. Press R to heal everyone (this makes them whole again), Delete to clean up blood and remains, or change Gore amount, Blood & wounds or Dismemberment in Settings.';
    body.appendChild(p);
  },

  // ------------------------------------------------------------ HUD
  buildToolbar() {
    const bar = $('toolbar'); bar.innerHTML = '';
    if (!G.player) return;
    this.slots = TOOL_GROUPS.map(([k, ids]) => { const d = document.createElement('div'); d.className = 'slot'; d.innerHTML = `<span class="k">${k}</span><svg viewBox="0 0 24 24"></svg><div class="n"></div>` + (ids.length > 1 ? `<span class="dots">${ids.map(() => '<i></i>').join('')}</span>` : ''); bar.appendChild(d); return d; });
    this.refreshToolbar();
  },
  // one slot per key, showing the weapon last used on it
  refreshToolbar() {
    if (!this.slots) return; const P = G.player, SHORT = { rifle: 'Rifle', charge: 'Charges', fists: 'Gloves', smg: 'SMG', sniper: 'Sniper', rocket: 'Rocket', sledge: 'Sledge', bat: 'Bat', axe: 'Axe' };
    TOOL_GROUPS.forEach(([k, ids], i) => {
      const s = this.slots[i], on = ids.includes(P.tool.id), id = on ? P.tool.id : (P.lastOf || {})[k] || ids[0], t = P.tools.find(q => q.id === id); s.classList.toggle('on', on);
      if (s.dataset.id !== id) { s.dataset.id = id; s.querySelector('svg').innerHTML = t.icon; s.querySelector('.n').textContent = SHORT[id] || t.short || t.name; s.querySelectorAll('.dots i').forEach((e, j) => e.classList.toggle('on', ids[j] === id)); }
      s.querySelectorAll('.dots i').forEach((e, j) => { e.style.display = P.has(ids[j]) ? '' : 'none'; });
    });
    this.refreshHint();
  },
  refreshHint() {
    const t = G.player.tool, g = t.group || [], nx = g.length > 1 ? G.player.tools.find(q => q.id === g[(g.indexOf(t.id) + 1) % g.length]) : null;
    $('toolHint').innerHTML = '<b>' + t.name + '</b><br>' + t.hint + (nx ? '  ·  [' + t.key + '] again: ' + nx.name : '');
  },

  hitmarker() { const h = $('hitmarker'); h.classList.add('on'); clearTimeout(this._hm); this._hm = setTimeout(() => h.classList.remove('on'), 80); },

  buildHelp() {
    $('help').innerHTML = [
      '<b>WASD</b> move &nbsp; <b>Space</b> jump &nbsp; <b>Shift</b> sprint &nbsp; <b>C</b> crouch',
      '<b>LMB</b> use tool / press buttons &nbsp; <b>RMB</b> grab &nbsp; <b>P</b> freeze a body part &nbsp; <b>E</b> alt action',
      '<b>1-0</b>, <b>B</b> weapons, same key again for the next one &nbsp; <b>E</b> aims guns',
      '<b>M</b> worlds &nbsp; <b>Q</b> spawn menu &nbsp; <b>F</b> subject actions / drive a car',
      '<b>N</b> spawn subject &nbsp; <b>L</b> people across the map &nbsp; <b>R</b> revive all &nbsp; <b>Z</b> undo &nbsp; <b>Del</b> clear props &nbsp; <b>K</b> clear everything',
      '<b>T</b> slow-mo 25% / 10% &nbsp; <b>G</b> gravity &nbsp; <b>X</b> freeze time &nbsp; <b>V</b> noclip',
      '<b>U</b> wheels forward / back / stop &nbsp; Toolgun [0]: weld, hinge, wheel &nbsp; Esc &gt; Scenes: save / load',
      '<b>H</b> hide this help &nbsp; <b>Esc</b> pause',
    ].join('<br>');
  },

  buildInspector() {
    const svg = $('inspBody');
    const shapes = {
      head: ['ellipse', { cx: 60, cy: 22, rx: 13, ry: 16 }],
      chest: ['rect', { x: 43, y: 43, width: 34, height: 33, rx: 7 }],
      abdomen: ['rect', { x: 45, y: 78, width: 30, height: 21, rx: 4 }],
      pelvis: ['rect', { x: 44, y: 101, width: 32, height: 18, rx: 5 }],
      upperArmL: ['rect', { x: 79, y: 45, width: 11, height: 33, rx: 5 }], foreArmL: ['rect', { x: 81, y: 80, width: 10, height: 30, rx: 5 }], handL: ['ellipse', { cx: 86, cy: 119, rx: 6, ry: 8 }],
      upperArmR: ['rect', { x: 30, y: 45, width: 11, height: 33, rx: 5 }], foreArmR: ['rect', { x: 29, y: 80, width: 10, height: 30, rx: 5 }], handR: ['ellipse', { cx: 34, cy: 119, rx: 6, ry: 8 }],
      thighL: ['rect', { x: 61, y: 121, width: 14, height: 44, rx: 6 }], shinL: ['rect', { x: 62, y: 167, width: 12, height: 42, rx: 5 }], footL: ['rect', { x: 61, y: 211, width: 17, height: 9, rx: 3 }],
      thighR: ['rect', { x: 45, y: 121, width: 14, height: 44, rx: 6 }], shinR: ['rect', { x: 46, y: 167, width: 12, height: 42, rx: 5 }], footR: ['rect', { x: 42, y: 211, width: 17, height: 9, rx: 3 }],
    };
    this.inspParts = {};
    for (const n of PART_NAMES) {
      const [tag, at] = shapes[n];
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const k in at) el.setAttribute(k, at[k]);
      el.setAttribute('class', 'part');
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'title'); t.textContent = PART_LABEL[n] || n; el.appendChild(t);
      svg.appendChild(el); this.inspParts[n] = el;
    }
  },
  condColor(v) {
    if (v <= 0) return '#555c61';
    if (v > 70) return '#39e0c4';
    if (v > 40) return '#e5d34a';
    if (v > 15) return '#ff9a3c';
    return '#ff4d4d';
  },
  updateInspector(h) {
    const el = $('inspector');
    if (!h || h.removed) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    $('inspName').textContent = h.name;
    $('inspState').textContent = h.statusText() + (h.mode !== 'idle' && h.state === 'active' ? ' · ' + h.mode : '');
    for (const n of PART_NAMES) this.inspParts[n].setAttribute('fill', this.condColor(h.cond[n]));
    const c = h.isDummy ? 0 : clamp(h.consciousness, 0, 100);
    $('inspCons').style.width = c + '%';
    $('inspCons').style.background = c > 50 ? 'var(--acc)' : c > 25 ? '#e5d34a' : '#ff6a4d';
    const v = clamp(h.vitality, 0, 100);
    $('inspHealth').style.width = v + '%';
    $('inspHealth').style.background = v > 60 ? 'var(--acc)' : v > 30 ? '#e5d34a' : '#ff6a4d';
    const bs = Blood.enabled ? Blood.status(h) : null;
    $('inspBloodRow').classList.toggle('hidden', !bs);
    if (bs) {
      const r = clamp(bs.remain * 100, 0, 100);
      $('inspBlood').style.width = r + '%';
      $('inspBlood').style.background = r > 85 ? '#c23a3a' : r > 70 ? '#e5d34a' : '#ff6a4d';
      $('inspBloodTxt').textContent = bs.loss > 1 ? `${Math.round(bs.loss)} ml lost (${Math.round(bs.lossPct * 100)}%)` : 'No blood loss';
      const html = bs.lines.join('<br>');
      if (this._woundsHtml !== html) { this._woundsHtml = html; $('inspWounds').innerHTML = html; }
    } else if (this._woundsHtml) { this._woundsHtml = ''; $('inspWounds').innerHTML = ''; }
  },

  // per frame HUD update
  frame(rdt) {
    if (G.state !== 'playing' && G.state !== 'paused') return;
    // aim test
    const cam = G.camera;
    const o = cam.getWorldPosition(new V3()), d = cam.getWorldDirection(new V3());
    const hit = Phys.raycast(o, o.clone().addScaledVector(d, 60), MASK_SOLID);
    let cls = '';
    let human = null; this.aimCar = null; this.aimBody = hit ? hit.body : null;
    if (hit) {
      const ud = hit.body.ud || {}; this.aimCar = hit.distance < 4.2 && isCar(hit.body) ? hit.body : null;
      if (ud.type === 'human') { cls = 'human'; human = ud.human; }
      else if (hit.body.type === CANNON.Body.DYNAMIC && hit.distance < 25) cls = 'target';
    }
    const btn = this.aimButton();
    if (btn) cls = 'button';
    this.aimHuman = human; if (Cars.me) { human = null; this.aimCar = null; }
    const pr = Cars.me ? Math.round(Math.abs(Cars.me.v) * 3.6) + ' km/h' : this.aimCar ? '[F] Drive' : Grabber.active ? 'Wheel: distance   R + mouse: turn   P: freeze ' + partName(Grabber.active.body).toLowerCase() + '   Click: throw' : human && hit.distance < 12 ? partName(hit.body) + (hit.body.frozen ? ' (frozen)   P: unfreeze' : '   P: freeze') : ''; FreezeMarks.show(Cars.me ? null : Grabber.active ? Grabber.active.human : human); if (this._pr !== pr) { this._pr = pr; $('prompt').textContent = pr; $('prompt').className = Cars.me ? 'speed' : this.aimCar ? '' : 'small'; }
    const ch = $('crosshair');
    const tid = G.player.tool.id, tl = G.player.tool, want = cls + (tl.aim > 0.6 ? ' aiming' : tid === 'shotgun' || tid === 'minigun' ? ' spread' : tl.melee ? ' slash' : '');
    if (ch.className !== want) ch.className = want;
    // inspector (sticky for a moment)
    if (human) { this.inspHuman = human; this.inspT = 2.0; }
    else this.inspT -= rdt;
    if (this.inspT <= 0) this.inspHuman = null;
    this.updateInspector(this.inspHuman);
    // info
    this._infoT = (this._infoT || 0) - rdt;
    if (this._infoT <= 0) {
      this._infoT = 0.25;
      const flags = [];
      if (G.physicsFrozen) flags.push('<span class="warn">TIME FROZEN</span>');
      if (!G.gravityOn) flags.push('<span class="warn">ZERO GRAVITY</span>');
      if (G.timeScale < 1) flags.push('<span class="warn">SLOW MOTION</span>');
      if (Admin.picking === 'slap') flags.push('<span class="warn">SLAP BATTLE: AIM AT THE OPPONENT AND CLICK</span>'); else if (Admin.on) flags.push('<span class="warn">' + (Admin.picking ? 'ADMIN: PICK ' + (Admin.picks.length ? 'SECOND' : 'FIRST') + ' PERSON' : 'ADMIN') + '</span>');
      if (G.player.noclip) flags.push('<span class="warn">NOCLIP</span>');
      const btxt = btn ? `<br><b>[LMB]</b> press ${btn.label}` : '';
      $('info').innerHTML = `<b>${SCENARIOS[Game.scenario].name}</b><br>Subjects ${G.humans.length} &middot; Objects ${G.props.length}${flags.length ? '<br>' + flags.join(' &middot; ') : ''}${btxt}`;
    }
    // fps
    this.fpsAcc += rdt; this.fpsN++;
    if (this.fpsAcc > 0.5) { this.fpsShown = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; $('fps').textContent = G.settings.showFps ? this.fpsShown + ' FPS' : ''; }
    $('slowmo').classList.toggle('hidden', !(G.timeScale < 1 || G.physicsFrozen));
    $('slowmo').textContent = G.physicsFrozen ? 'TIME FROZEN' : 'SLOW MOTION';
  },

  aimButton() {
    if (!G.buttons.length) return null;
    const rc = this._rc || (this._rc = new THREE.Raycaster());
    rc.setFromCamera(new THREE.Vector2(0, 0), G.camera);
    rc.far = 3.5;
    const hits = rc.intersectObjects(G.buttons.map(b => b.group), true);
    for (const h of hits) { let o = h.object; while (o && !o.userData.button) o = o.parent; if (o) return o.userData.button; }
    return null;
  },

  // ------------------------------------------------------------ input
  onKey(e, down) {
    const code = e.code;
    if (down && ['Space', 'Tab', 'Backspace', 'F1', 'ArrowUp', 'ArrowDown'].includes(code)) e.preventDefault();
    if (!down) { G.input.keys[code] = false; return; }
    if (e.repeat) { G.input.keys[code] = true; return; }
    G.input.keys[code] = true;
    SFX.init();
    if (G.state === 'paused') {
      if (code === 'Escape') { if ($('panel').classList.contains('show')) this.closePanel(); else this.resume(); }
      return;
    }
    if (G.state === 'menu') {
      if (code === 'Escape' && $('panel').classList.contains('show')) this.closePanel();
      return;
    }
    if (G.state !== 'playing') return;
    if (this.overlay === 'spawn') { if (code === 'KeyQ' || code === 'Escape') this.closeOverlay(); return; }
    if (this.overlay === 'ctx') { if (code === 'KeyF' || code === 'Escape') this.closeOverlay(); return; }
    const P = G.player;
    if (code === 'Escape') { this.pause(); return; }
    if (Cars.me && !['KeyF', 'KeyT', 'KeyG', 'KeyX', 'KeyK', 'KeyM', 'KeyH', 'KeyN'].includes(code)) return;
    if (Admin.key(code)) return;
    if (/^Digit[0-9]$/.test(code)) { P.selectKey(code[5]); return; }
    switch (code) {
      case 'KeyQ': this.openSpawn(); break;
      case 'KeyK': Game.clearAll(); break;
      case 'KeyF': if (Cars.me) Cars.exit(); else if (this.aimCar) { const b = this.aimCar, p = carFrom(b); if (p) Cars.enter(p); } else if (this.aimHuman) this.openCtx(this.aimHuman); else toast('Aim at a person for actions, or at a car to drive it'); break;
      case 'KeyE': if (Grabber.active) Grabber.freezeHeld(); else if (P.tool.secondary) P.tool.secondary(); break;
      case 'KeyZ': Game.undo(); break;
      case 'KeyR': if (!Grabber.active) Game.reviveAll(); break; // while holding: turn it (see Grabber.turning)
      case 'KeyP': freezeAim(Grabber.active ? Grabber.active.body : this.aimBody, G.input.keys.ShiftLeft || G.input.keys.ShiftRight); break;
      case 'KeyN': Game.spawnHumanAhead(); break;
      case 'KeyL': Game.spawnRandom(5); break;
      case 'KeyT': if (G.timeScale >= 1) Game.setSlowmo(true); else if (G.timeScale > 0.15) { G.timeScale = 0.1; toast('Slow motion 10%'); SFX.whoosh(null, 0.4, 0.2); } else Game.setSlowmo(false); break; // 25% > 10% > normal
      case 'KeyG': Game.setGravity(!G.gravityOn); break;
      case 'KeyX': Game.setTimeFrozen(!G.physicsFrozen); break;
      case 'Delete': case 'Backspace': Game.clearProps(); break;
      case 'KeyV': P.setNoclip(!P.noclip); break;
      case 'KeyB': P.selectKey('B'); break;
      case 'KeyM': this.pause(); this.openPanel('worlds', 'pause'); break;
      case 'KeyH': $('help').classList.toggle('hidden'); break;
    }
  },
  onMouse(e, down) {
    if (G.state !== 'playing' || this.overlay) return;
    if (!G.input.locked) return;
    if (Cars.me) { if (down && e.button === 0) { carHorn(null, 0.45); Crowd.scare(G.player.eyePos(), 5); } return; }
    const P = G.player, t = P.tool;
    if (e.button === 0) {
      if (down) {
        if (Grabber.active) { Grabber.release(true); return; }
        if (Admin.pick(this.aimHuman)) return;
        const btn = this.aimButton();
        if (btn) { pressButton(btn); return; }
        if (t.primaryDown) t.primaryDown();
      } else if (t.primaryUp) t.primaryUp();
    } else if (e.button === 2) {
      if (down) Grabber.start(); else Grabber.release('flick');
    }
  },
  onWheel(e) {
    if (G.state !== 'playing' || this.overlay || !G.input.locked || Cars.me) return;
    e.preventDefault();
    if (Grabber.active) { Grabber.scroll(e.deltaY); return; }
    const now = performance.now();
    if (now - (this._wheelT || 0) < 70) return;
    this._wheelT = now;
    G.player.nextTool(e.deltaY > 0 ? 1 : -1);
  },

  // ------------------------------------------------------------ overlays
  closeOverlay(silent) {
    if (!this.overlay) return;
    this.show(this.overlay === 'spawn' ? 'spawnMenu' : 'ctxMenu', false);
    this.overlay = null;
    if (!silent && G.state === 'playing') this.lock();
  },
  openSpawn() {
    this.overlay = 'spawn';
    this.unlock();
    this.show('spawnMenu');
    if (!this.thumbsDone) this.makeThumbs();
    this.fillSpawnGrid();
  },
  buildSpawnTabs() {
    const tabs = $('spawnTabs'); tabs.innerHTML = '';
    for (const c of SPAWN_CATS) {
      const b = document.createElement('button'); b.textContent = c; b.dataset.cat = c;
      b.addEventListener('click', () => { this.spawnTab = c; SFX.click(1200); this.fillSpawnGrid(); });
      tabs.appendChild(b);
    }
  },
  fillSpawnGrid() {
    $('spawnTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.cat === this.spawnTab));
    const grid = $('spawnGrid'); grid.innerHTML = '';
    for (const it of SPAWN_ITEMS.filter(i => i.cat === this.spawnTab)) {
      const d = document.createElement('div'); d.className = 'item' + (G.spawnSel === it ? ' sel' : '');
      const cv = document.createElement('canvas'); cv.width = 192; cv.height = 128;
      if (it.thumb) cv.getContext('2d').drawImage(it.thumb, 0, 0);
      d.appendChild(cv);
      d.insertAdjacentHTML('beforeend', `<div class="nm">${it.name}</div><div class="ds">${it.desc}</div>`);
      d.addEventListener('click', () => {
        if (it.kind === 'tool') { G.player.unlock(it.key); G.player.selectId(it.key); SFX.click(1300); this.closeOverlay(); toast(it.name + ' in hand  ·  key ' + (G.player.tool.key || '')); return; }
        G.spawnSel = it;
        G.player.tools[9].drawScreen();
        SFX.click(1300);
        this.closeOverlay();
        Game.spawnAhead(it);
      });
      grid.appendChild(d);
    }
  },
  makeThumbs() {
    this.thumbsDone = true;
    const r = Game.renderer, pr = r.getPixelRatio();
    const W = 192, H = 128;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11181d);
    scene.environment = G.scene.environment;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 0.6));
    const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(3, 5, 4); scene.add(dl);
    const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 50);
    const full = new THREE.Vector4(); r.getViewport(full);
    r.setRenderTarget(null);
    r.setScissorTest(true);
    r.setViewport(0, 0, W, H); r.setScissor(0, 0, W, H);
    const cnv = r.domElement;
    for (const it of SPAWN_ITEMS) {
      let obj;
      try {
        if (it.kind === 'human') {
          const P = humanParams(it.key), tpl = Avatar.first(it.key);
          const def = tpl ? avatarDef(tpl, P) : buildHumanDef(P), vis = tpl ? Avatar.buildVis(tpl, def) : buildHumanMesh(def, P, humanLook(it.key));
          vis.attach.position.copy(def.parts.head.pos);
          obj = vis.root; obj.rotation.y = 0.45;
        } else if (it.kind === 'tool') {
          const gun = new THREE.Group(); GUNS[it.key].build.call({}, gun, {}); obj = new THREE.Group(); obj.add(gun); gun.rotation.set(0, Math.PI / 2, 0.12);
        } else {
          obj = PROP_DEFS[it.key].make().mesh;
          obj.rotation.set(0.15, 0.7, 0);
        }
        scene.add(obj);
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj, true);
        const c = box.getCenter(new V3()), s = box.getSize(new V3());
        const rad = Math.max(s.x, s.y, s.z) * 0.62 + 0.02;
        const dist = rad / Math.tan(THREE.MathUtils.degToRad(15)) * (it.kind === 'human' ? 0.95 : 1.05);
        cam.position.set(c.x + dist * 0.35, c.y + dist * 0.25, c.z + dist * 0.9);
        cam.lookAt(c);
        r.render(scene, cam);
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        cv.getContext('2d').drawImage(cnv, 0, cnv.height - H * pr, W * pr, H * pr, 0, 0, W, H);
        it.thumb = cv;
        scene.remove(obj);
      } catch (err) { console.warn('thumbnail failed', it.key, err); }
    }
    r.setScissorTest(false);
    r.setViewport(full.x / pr, full.y / pr, full.z / pr, full.w / pr);
  },

  openCtx(h) {
    this.ctxHuman = h;
    this.overlay = 'ctx';
    this.unlock();
    $('ctxTitle').textContent = h.name;
    const g = $('ctxGrid'); g.innerHTML = '';
    const sec = (t) => { const d = document.createElement('div'); d.className = 'sec'; d.textContent = t; g.appendChild(d); };
    const btn = (t, fn, cls) => { const b = document.createElement('button'); b.textContent = t; if (cls) b.className = cls; b.addEventListener('click', () => { SFX.click(1000); fn(); this.closeOverlay(); }); g.appendChild(b); };
    const needActive = (name) => () => { if (h.isDummy) { toast('Crash dummies are passive'); return; } if (h.state !== 'active') { toast(h.name + ' must be standing to do that'); return; } h.doAction(name); };
    sec('State');
    btn('Stand up', () => {
      if (h.isDummy) { toast('Crash dummies cannot stand'); return; }
      if (h.state === 'unconscious') { toast('Subject is unconscious - use Revive & heal'); return; }
      if (!h.canStand()) { toast('Subject is too injured to stand - use Revive & heal'); return; }
      if (h.state === 'fallen') h.setState('getup');
    });
    btn('Go limp', () => { if (h.state === 'active' || h.state === 'getup') h.fall(); else if (h.state === 'crawl') h.setState('fallen'); else if (h.isDummy) toast('Already limp'); });
    btn('Revive & heal', () => { h.heal(); toast(h.name + ' revived'); });
    sec('Behaviour');
    btn('Follow me', () => { h.mode = 'follow'; toast(h.name + ' is following you'); });
    btn('Wander', () => { h.mode = 'wander'; h.home.copy(toT(h.pelvis.position)); h.home.y = 0; toast(h.name + ' is wandering'); });
    btn('Stay here', () => { h.mode = 'stay'; toast(h.name + ' will stay put'); });
    sec('Actions');
    btn('Wave', needActive('wave')); btn('Punch', needActive('punch')); btn('Kick', needActive('kick'));
    btn('Jump', needActive('jump')); btn('Cower', needActive('cower'));
    btn('Slap battle...', () => Admin.slapStart(h));
    btn('Bring to me', () => {
      const P = G.player, d = new V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
      const p = toT(P.body.position).addScaledVector(d, 2.2); p.y = 0;
      const gh = Phys.raycast(p.clone().setY(P.body.position.y + 1), p.clone().setY(-1), GROUP.STATIC);
      if (gh) p.y = gh.point.y + 0.02;
      for (const pt of h.partList) if (pt.body.frozen) setFrozen(pt.body, false);
      h.resetAt(p, Math.atan2(P.body.position.x - p.x, P.body.position.z - p.z));
    });
    sec('Lab');
    btn('Freeze / unfreeze', () => { const on = !h.pelvis.frozen; for (const pt of h.partList) setFrozen(pt.body, on); toast(on ? 'Subject frozen in place' : 'Subject unfrozen'); });
    btn('Delete subject', () => { h.remove(); toast('Subject removed'); }, 'danger');
    this.show('ctxMenu');
  },
};
