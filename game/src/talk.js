'use strict';
// ---------------------------------------------------------------------------
// What people say and how they show it.
// - Talk: short lines for what is going on, shown in a bubble over the head and
//   spoken with recorded voices (voice_m.js, voice_f.js, made with ElevenLabs).
//   Without those files the voices of this computer are used.
//   Settings > Audio > People talk.
// - Expr: body language. Hands up when a gun points at them, holding a wound,
//   arms over the head, pointing, shrugging, crossed arms when bored, talking
//   with their hands, backing away. Gestures are given as places for the hands,
//   from which shoulder and elbow are worked out.
// ---------------------------------------------------------------------------
// text|gesture. {part}: the part that was hurt
const LINES = {
  greet: ['Oh, hi there.|wave', 'Hello! Nice day, huh?|wave', 'Hey. You new here?|nod', 'Can I help you?|shrug', 'Do I know you?|chin', 'Good to see a friendly face.|nod', 'Hi! Please keep your hands to yourself.|palms', 'What is up?|nod'],
  lab: ['They said this study was about sleep.|shrug', 'Did you read the contract? I did not.|shrug', 'Why is there a wrecking ball in here?|point', 'I was promised fifty dollars and a sandwich.|hips', 'Is that thing safe?|chin', 'The last guy said it only hurts a little.|shrug', 'So... what happens now?|shrug', 'I have a bad feeling about this place.|look'],
  machines: ['Is that a blender? Who needs a blender that big?|palms', 'I am not going near that crusher.|shake', 'Tell me nobody ever turns these on.|palms', 'It smells like oil and bad decisions.|chin', 'Where is the emergency exit?|look'],
  city: ['Lovely weather today.|look', 'I am late again.|watch', 'The coffee here is great.|nod', 'Traffic is terrible lately.|shrug', 'Did you see that driver?|point', 'I should call my mom.|chin', 'What a nice little street.|look', 'Somebody should fix that road.|hips', 'I love this bakery.|nod'],
  stairs: ['That is a lot of steps.|look', 'Whoever built this hates knees.|hips', 'Do not push me. I mean it.|palms', 'I think I left my phone at the bottom.|chin', 'Nice view, though.|look'],
  clerk: ['Welcome! Have a look around.|wave', 'Let me know if you need anything.|nod', 'Good day! Everything is fresh today.|palms', 'You break it, you buy it.|point', 'We are open until six.|nod'],
  bored: ['So we just stand here?|shrug', 'How long does this take?|watch', 'I could be at home right now.|hips', 'Anyone else hungry?|look'],
  reply: ['Tell me about it.|nod', 'No way!|palms', 'Ha, true.|nod', 'I was thinking the same.|nod', 'Really? I had no idea.|chin', 'If you say so.|shrug', 'Absolutely.|nod', 'Hmm, maybe.|chin'],
  bump: ['Hey! Watch it!|palms', 'Excuse me?|palms', 'Stop pushing!|palms', 'What is your problem?|shrug', 'Personal space, please!|palms', 'Do that again, I dare you.|point'],
  aimed: ['Whoa! Do not shoot!|up', 'Okay, okay! Hands up, see?|up', 'Please, put that down.|up', 'Take my wallet, just do not shoot!|up', 'Easy... easy now.|up', 'I have a family!|up', 'What did I do?|up'],
  relief: ['Phew. Okay. Okay.|chest', 'Do not ever do that again.|point', 'I need to sit down.|head', 'My heart...|chest'],
  shot: ['Aah! My {part}!|hold', 'You shot me! You actually shot me!|hold', 'Ow! Ow! Ow!|hold', 'My {part}! It burns!|hold', 'Why would you do that?!|hold', 'I am hit! I am hit!|hold'],
  hurt: ['Ow! My {part}!|hold', 'That hurt!|hold', 'Argh!|hold', 'I think I broke my {part}.|hold', 'Ow... that will leave a mark.|hold'],
  blade: ['It is so deep...|hold', 'You cut me!|hold', 'Aah! My {part}!|hold', 'Keep that thing away from me!|cover'],
  lostArm: ['My arm! Where is my arm?!|hold', 'Oh no. Oh no no no. My arm!|hold', 'Put it back! Put it back!|hold'],
  lostLeg: ['My leg! It is gone!|hold', 'I cannot feel my leg! Oh. There it is.|hold', 'My leg! Somebody help me!|hold'],
  crawl: ['Get away from me!', 'Please... no more...', 'Somebody help me!', 'I have to get out of here...', 'I cannot feel my legs...', 'Not like this...', 'Just... leave me alone...', 'Help! Anybody!'],
  beg: ['Please! Do not!', 'I will do anything!', 'Please, I do not want to die!', 'Have some mercy!', 'Why are you doing this?'],
  weak: ['I am so cold...', 'It is getting dark...', 'Tell my mom... I tried...', 'I am just... going to rest a bit...', 'So... tired...'],
  grabbed: ['Hey! Put me down!', 'What are you doing?!', 'How are you so strong?!', 'Let go of me!', 'This is not okay!', 'Whoa, whoa, whoa!'],
  held: ['Okay, very funny. Down, please.', 'I am afraid of heights, you know.', 'I can see my house from here.', 'My arms are getting tired.', 'Are we done yet?'],
  thrown: ['Aaaaaah!', 'Nooooo!', 'Not agaaaain!', 'Whoaaaa!', 'Waaaah!'],
  tumble: ['Ow! Ow! Ow! Ow!', 'Not the stairs!', 'Aah! Oof! Ow!', 'Somebody stop meee!', 'Why are there so many?!'],
  frozen: ['I cannot move my {part}!', 'Why is my {part} stuck?!', 'Hey, what did you do to my {part}?', 'This is so weird.'],
  unfrozen: ['Oh, it works again!', 'Thank you. Never do that again.', 'Finally!'],
  healed: ['I feel... great?|look', 'Wow. All better!|palms', 'Was that a dream?|head', 'Thank you! I think.|nod', 'Everything still attached. Good.|look'],
  getup: ['I am okay. I am okay.|chest', 'Ouch. That was not fun.|head', 'Who put the floor there?|hips', 'Nobody saw that, right?|look', 'Give me a second...|chest'],
  flee: ['Run!', 'Aaah! He has a gun!', 'Somebody call the police!', 'Get out of here!', 'Not today! Not today!', 'Help! Help!'],
  duck: ['Everybody get down!', 'What was that?!', 'Oh no, oh no, oh no...'],
  boom: ['What was that?!|cover', 'An explosion!|cover', 'My ears!|head', 'Take cover!|cover'],
  witness: ['Oh my God!|mouth', 'Did you see that?!|point', 'He just... oh no...|head', 'Somebody call an ambulance!|point', 'I am going to be sick.|mouth', 'What is wrong with you?!|palms', 'I did not see anything. I did not see anything.|up'],
  car: ['Watch where you are driving!|point', 'Are you crazy?!|palms', 'That was close!|chest', 'This is a sidewalk!|palms'],
  zero: ['I am flying! I am actually flying!', 'I think I am going to be sick.', 'How do I steer?!', 'Uh... help?'],
  kiss: [],
};
// spoken the way people speak
for (const k in LINES) LINES[k] = LINES[k].map(l => [[/\bdo not\b/g, 'don\'t'], [/\bDo not\b/g, 'Don\'t'], [/\bdid not\b/g, 'didn\'t'], [/\bis not\b/g, 'isn\'t'], [/\bcannot\b/g, 'can\'t'], [/\bI am\b/g, 'I\'m'], [/\bI will\b/g, 'I\'ll'], [/\bWe are\b/g, 'We\'re'], [/\b(It|it|What|That) is(?= \w)/g, '$1\'s']].reduce((s, [a, b]) => s.replace(a, b), l));
const TALK_PART = { head: 'head', neck: 'neck', chest: 'chest', abdomen: 'stomach', pelvis: 'hip', upperArm: 'arm', foreArm: 'arm', hand: 'hand', thigh: 'leg', shin: 'leg', foot: 'foot' };

// ---------------------------------------------------------------- recorded voices
const Voice = {
  clip: { m: {}, f: {} }, live: [], state: 0, pain: { m: [], f: [] },
  // unpack in the background, one recording after the other
  async load() {
    if (this.state || !window.VOICE_DATA || typeof OfflineAudioContext === 'undefined') return; this.state = 1;
    try { const oc = new OfflineAudioContext(1, 1, 22050); for (const g of ['m', 'f']) for (const r of (VOICE_DATA[g] || []).slice().reverse()) {
      const s = atob(r.mp3), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); r.mp3 = ''; const buf = await oc.decodeAudioData(b.buffer); for (const [t, a, e] of r.clips) { const c = { buf, a: Math.max(0, a - 0.05), e: Math.min(buf.duration, e + 0.07) }; this.clip[g][t] = c; if (/^(Aah|Ow)! My /.test(t)) this.pain[g].push(c); } await new Promise(q => setTimeout(q, 30)); } this.state = 2; } catch (e) { console.warn('voices', e); }
  },
  sex(h) { return h.P.female ? 'f' : 'm'; },
  get(h, text) { return this.clip[this.sex(h)][text]; },
  rate(h) { const k = h.P.female ? (h.voice - 195) / 45 : (h.voice - 100) / 35; return clamp(1 + k * 0.085, 0.9, 1.12) * (G.timeScale < 1 ? 0.62 : 1); },
  // sound that comes out of somebody's mouth. len: only the first part of the clip
  play(h, c, gain, len) {
    if (!SFX.ok(true) || Talk.mode !== 'voice') return 0; this.stop(h); const x = SFX.ctx, t = x.currentTime, s = x.createBufferSource(), g = x.createGain(), p = x.createPanner(), w = x.createGain(), rate = this.rate(h), L = Math.min(len || 99, c.e - c.a), T = L / rate, b = h.parts.head.body.position;
    s.buffer = c.buf; s.playbackRate.value = rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.02); g.gain.setValueAtTime(gain, t + Math.max(0.03, T - (len ? 0.12 : 0.05))); g.gain.linearRampToValueAtTime(0, t + T);
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.15; p.maxDistance = 200; p.positionX.value = b.x; p.positionY.value = b.y; p.positionZ.value = b.z; w.gain.value = 0.5; s.connect(g); g.connect(p); p.connect(SFX.master); p.connect(w); w.connect(SFX.reverbSend); s.start(t, c.a, L);
    const v = h.vo = { h, s, g, p, c, t, T, rate, d: c.buf.getChannelData(0), amp: 0 }; this.live.push(v); return T;
  },
  stop(h) { const v = h.vo; if (!v) return; h.vo = null; const i = this.live.indexOf(v); if (i >= 0) this.live.splice(i, 1); try { const t = SFX.ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.025); v.s.stop(t + 0.15); } catch (e) { /* already over */ } },
  // a cry without words; falls back to the old sound when there is no recording
  cry(h, k) { const l = this.pain[this.sex(h)]; if (Talk.mode === 'voice' && l.length && !h.isDummy) { if (h.vo) return; this.play(h, pick(l), 0.55 + k * 0.75, rand(0.42, 0.52)); return; } if (!h.vo) SFX.grunt(h.center(), h.voice, k); },
  frame() {
    if (!SFX.ctx) return; if (!this.state) this.load(); const now = SFX.ctx.currentTime;
    for (const v of this.live.slice()) { const h = v.h; if (now > v.t + v.T) { this.live.splice(this.live.indexOf(v), 1); if (h.vo === v) h.vo = null; continue; } if (h.removed || h.headless || !h.conscious) { this.stop(h); continue; } const b = h.parts.head.body.position; v.p.positionX.value = b.x; v.p.positionY.value = b.y; v.p.positionZ.value = b.z; let i = Math.floor((v.c.a + (now - v.t) * v.rate) * 22050), e = 0; for (let k = 0; k < 440; k += 4) { const q = v.d[i + k] || 0; e += q * q; } v.amp = clamp(Math.sqrt(e / 110) * 4.5, 0, 1); }
  },
  hush() { for (const v of this.live.slice()) this.stop(v.h); },
};

const Talk = {
  on: [], used: {}, busy: 0, busyP: 0, t: 0, voices: null,
  get mode() { return G.settings.talk || 'voice'; },
  // p: how important (0 chat .. 5 screaming). Returns the gesture that goes with the line
  say(h, cat, o) {
    o = o || {}; if (this.mode === 'off' || !h || h.isDummy || h.removed || h.headless || h.slain || !h.conscious || h.consciousness <= 10 || h.mate || !LINES[cat] || !LINES[cat].length) return null;
    const p = o.p || 0, now = G.time, s = h.speech; const cut = s && now < s.until && s.p < p && p >= 2; if (s && now < s.until && !cut) return null; if (!cut && now - (h.saidT === undefined ? -99 : h.saidT) < (p >= 4 ? 0.8 : p >= 2 ? 1.8 : 5)) return null;
    const c = G.camera.position, b = h.parts.head.body.position, d = Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z); if (d > (p >= 3 ? 34 : 18)) return null; if (p < 2 && this.on.filter(q => now < q.speech.until).length >= 2) return null;
    const part = TALK_PART[String(o.part || 'arm').replace(/~.*$/, '').replace(/[LR]$/, '')] || 'arm', full = l => l.split('|')[0].replace('{part}', part);
    const U = this.used[cat] || (this.used[cat] = []); let all = LINES[cat]; if (this.mode === 'voice') { const r = all.filter(l => Voice.get(h, full(l))); if (r.length) all = r; } const free = all.filter(l => !U.includes(l)), line = pick(free.length ? free : all); U.push(line); if (U.length > all.length * 0.6) U.shift();
    const g = line.split('|')[1], text = full(line), c0 = Voice.get(h, text), T = c0 ? Voice.play(h, c0, p >= 4 ? 1.7 : p >= 2 ? 1.5 : 1.25) : 0, dur = T ? Math.max(1.1, T * G.timeScale + 0.35) : 1 + text.length * 0.062;
    h.speech = { text, until: now + dur, t0: now, dur, p, cat }; h.saidT = now + dur; if (!this.on.includes(h)) this.on.push(h); if (!T) this.speak(h, text, p, d, cat); if (h.expr && g) h.expr.gesture(g, dur + 0.6, o); return g || null;
  },
  pickVoices() { if (this.voices || typeof speechSynthesis === 'undefined') return; const l = speechSynthesis.getVoices().filter(v => v.localService && /^en/i.test(v.lang)); if (!l.length) return; const f = l.filter(v => /zira|hazel|susan|jenny|aria|female|samantha|karen|heera|catherine|linda|eva/i.test(v.name)), m = l.filter(v => !f.includes(v)); this.voices = { f: f.length ? f : l, m: m.length ? m : l }; },
  // only for when the recordings are missing: the voices installed on this computer
  speak(h, text, p, d, cat) {
    if (window.VOICE_DATA) { if (p >= 3 && !h.vo) SFX.grunt(h.center(), h.voice, 0.6); return; }
    if (this.mode !== 'voice' || G.settings.volume <= 0.01 || typeof speechSynthesis === 'undefined') { if (p >= 3) SFX.grunt(h.center(), h.voice, 0.7); return; } this.pickVoices(); if (!this.voices) { SFX.grunt(h.center(), h.voice, 0.5); return; }
    const now = performance.now(); if (speechSynthesis.speaking && now < this.busy && p <= this.busyP) return; const v = clamp(1.15 - d / (p >= 3 ? 34 : 17), 0, 1) * G.settings.volume; if (v < 0.06) return;
    try { if (speechSynthesis.speaking) speechSynthesis.cancel(); const fem = !!h.P.female, l = this.voices[fem ? 'f' : 'm'], u = new SpeechSynthesisUtterance(text); u.voice = l[h.id % l.length]; u.lang = u.voice.lang; const k = fem ? (h.voice - 195) / 45 : (h.voice - 100) / 35; u.pitch = clamp((fem ? 1.0 : 0.72) + k * 0.4 + (p >= 3 ? 0.3 : 0), 0.1, 2); u.rate = cat === 'weak' ? 0.75 : p >= 4 ? 1.35 : p >= 2 ? 1.2 : 1.02; u.volume = clamp(v, 0, 1); speechSynthesis.speak(u); this.busy = now + 900 + text.length * 65; this.busyP = p; } catch (e) { /* no speech here */ }
  },
  hush() { Voice.hush(); if (typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking) speechSynthesis.cancel(); this.busy = 0; },
  clear() { this.hush(); for (const h of this.on) { if (h.bubble) { h.bubble.remove(); h.bubble = null; } h.speech = null; } this.on.length = 0; },
  near(p, r, fn) { for (const h of G.humans) { if (h.isDummy || h.removed || !h.conscious) continue; const b = h.pelvis.position, d = Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z); if (d < r) fn(h, d); } },

  // ---------------------------------------------------------------- things that happen
  pain(h, part, n, kind) {
    if (n < 3) return; const x = h.expr; if (x) x.wound = { part: part.replace(/~.*$/, ''), t: G.time }; if (h.state === 'crawl' || h.vitality < 35) return this.say(h, h.vitality < 30 ? 'weak' : 'beg', { p: 3, part }); this.say(h, kind === 'bullet' ? 'shot' : kind === 'blade' ? 'blade' : 'hurt', { p: kind === 'impact' ? 2 : 4, part });
  },
  witness(v, p) { let n = 0; this.near(p, 13, (h, d) => { if (h === v || h.state !== 'active' || h.fleeT > 0 || n > 1 || Math.random() > 0.5 || G.time - (h.witT || -99) < 12) return; h.witT = G.time; h.fear = Math.min(1, (h.fear || 0) + 0.5); if (this.say(h, 'witness', { p: 2, at: toT(v.pelvis.position) }) !== null) n++; }); },
  boom(p) { let n = 0; this.near(p, 40, (h, d) => { h.fear = Math.min(1, (h.fear || 0) + 0.7); if (h.state !== 'active' || n > 2) return; if (h.expr) h.expr.gesture('cover', rand(1.2, 2.4), {}); if (Math.random() < 0.5 && this.say(h, 'boom', { p: 3 }) !== null) n++; }); },

  // ---------------------------------------------------------------- someone with a gun in sight: each person either runs or puts their hands up
  // (decided once per person; they keep reacting while they can see the gun, and calm down a few seconds after it is gone)
  gunSight(h, up, armed, e, dist) {
    if (h.isDummy || h.foe || h.held || !h.conscious) return;
    let sees = false;
    if (up && armed && dist < 18) {
      const hp = h.parts.head.body.position, q = h.parts.chest.body.quaternion, fw = new CV3(0, 0, 1); q.vmult(fw, fw);
      const tx = e.x - hp.x, tz = e.z - hp.z, l = Math.hypot(tx, tz) || 1, facing = (fw.x * tx + fw.z * tz) / l;
      if ((facing > -0.15 || dist < 4) && !Phys.raycast(toT(hp), e, GROUP.STATIC)) sees = true;
    }
    if (sees) {
      h.gunSeen = G.time;
      if (!h.gunMode) { h.gunMode = (Math.sin(h.id * 12.9898 + 4.1) * 43758.5453 % 1 + 1) % 1 < 0.5 ? 'run' : 'up'; h.fear = 1; if (h.gunMode === 'run') this.say(h, 'flee', { p: 3 }); else this.say(h, 'aimed', { p: 2 }); if (h.gunMode === 'run' && G.time - (h.lastGrunt || -9) > 2 && Math.random() < 0.5) { h.lastGrunt = G.time; Voice.cry(h, 0.5); } }
      if (h.gunMode === 'run') { h.fleeX = e.x + rand(-1, 1); h.fleeZ = e.z + rand(-1, 1); h.fleeT = Math.max(h.fleeT || 0, rand(5, 8)); if (h.mode !== 'stroll') { h.modeWasGun = h.mode; h.mode = 'stroll'; } }
      else { h.scared = 2; h.fear = 1; h.expr.gesture('up', 1.2, {}); h.backT = 0.4; } // facing the gun, slowly backing away
    } else if (h.gunMode && G.time - (h.gunSeen || 0) > 3) {
      if (h.gunMode === 'up' && up) this.say(h, 'relief', { p: 1 }); h.gunMode = null;
    }
    if (!(h.fleeT > 0) && h.modeWasGun && !h.gunMode) { h.mode = h.modeWasGun; h.modeWasGun = null; }
  },

  // ---------------------------------------------------------------- what they notice by themselves
  update(dt) {
    this.t -= dt; if (this.t > 0) return; this.t = 0.2; const P = G.player, e = P.eyePos(), T = P.tool, d = G.camera.getWorldDirection(new V3()), armed = !Cars.me && T && (T.muz || T.id === 'crossbow' || T.id === 'rocket') && G.state === 'playing' && !P.noclip;
    let aim = null; if (armed) { const hit = Phys.raycast(e, e.clone().addScaledVector(d, 15), MASK_SOLID); if (hit && hit.body.ud && hit.body.ud.type === 'human') aim = hit.body.ud.human; }
    const calm = []; for (const h of G.humans) {
      if (h.isDummy || h.removed || h.mate) continue; h.fear = Math.max(0, (h.fear || 0) - 0.02); const b = h.pelvis.position, dist = Math.hypot(b.x - e.x, b.z - e.z), up = h.state === 'active', was = h.aimT || 0; h.aimT = aim === h ? Math.min(3, was + 0.2) : Math.max(0, was - 0.1);
      if (up && aim === h && h.aimT > 0.3 && !(h.fleeT > 0) && !h.foe) { h.scared = 2; h.fear = 1; h.expr.gesture('up', 1.2, {}); h.backT = dist < 5 ? 0.5 : 0; this.say(h, 'aimed', { p: 2 }); } else if (h.scared && h.aimT <= 0) { h.scared -= 0.2; if (h.scared <= 0) { h.scared = 0; if (up) this.say(h, 'relief', { p: 1 }); } }
      this.gunSight(h, up, armed, e, dist);
      if (h.state === 'crawl') { if (Math.random() < (dist < 7 ? 0.035 : 0.015)) this.say(h, h.vitality < 35 ? 'weak' : dist < 5 ? 'beg' : 'crawl', { p: 2 }); continue; } if (h.state === 'held') { if (h.stateTime > 4 && Math.random() < 0.03) this.say(h, 'held', { p: 1 }); continue; }
      if (h.state === 'fallen') { if (h.slope && h.stateTime > 0.5 && Math.random() < 0.12) this.say(h, 'tumble', { p: 3 }); else if (!G.gravityOn && Math.random() < 0.02) this.say(h, 'zero', { p: 1 }); else if (h.vitality < 40 && Math.random() < 0.03) this.say(h, 'weak', { p: 2 }); continue; }
      if (!up || h.fleeT > 0 || h.fear > 0.35 || h.scared || h.action) continue; calm.push([h, dist]);
      if (dist < 3.6 && !h.metT && !Cars.me) { const f = toT(b).sub(e).setY(0).normalize(); if (f.x * d.x + f.z * d.z > 0.8) { h.metT = G.time; const clerk = Crowd.shops.some(s => s.who === h); this.say(h, clerk ? 'clerk' : 'greet', { p: 1 }); } } else if (h.metT && G.time - h.metT > 60 && dist > 12) h.metT = 0;
    }
    // small talk: one starts, whoever is close answers
    if (this.later && G.time > this.later.t) { const q = this.later; this.later = null; if (!q.h.removed && q.h.state === 'active' && !(q.h.fleeT > 0)) this.say(q.h, 'reply', { p: 1, at: toT(q.to.pelvis.position) }); }
    if (calm.length && Math.random() < 0.022) { const l = calm.filter(q => q[1] < 13); if (l.length) { const h = pick(l)[0], w = World.cur ? World.cur.id : 'lab', cat = Math.random() < 0.2 ? 'bored' : w === 'machines' ? 'machines' : w === 'city' ? 'city' : w === 'stairs' ? 'stairs' : 'lab'; if (this.say(h, cat, {}) !== null) { const o = l.find(q => q[0] !== h && q[0].pelvis.position.distanceTo(h.pelvis.position) < 4); if (o) { this.later = { h: o[0], to: h, t: h.speech.until + 0.3 }; h.expr.face = o[0]; o[0].expr.face = h; h.expr.faceT = o[0].expr.faceT = 5; } } } }
  },
  // bubbles over the heads
  frame() {
    const now = G.time, box = $('bubbles'), c = G.camera; if (!box) return; const W = innerWidth, H = innerHeight;
    for (const h of this.on.slice()) {
      const s = h.speech; if (!s || now > s.until + 0.25 || h.removed || !h.conscious || G.state !== 'playing' && G.state !== 'paused') { if (h.bubble) { h.bubble.remove(); h.bubble = null; } h.speech = null; this.on.splice(this.on.indexOf(h), 1); continue; }
      const b = h.vis.attach.position, v = _tkv.set(b.x, b.y + 0.3, b.z), d = v.distanceTo(c.position); v.project(c); let el = h.bubble; if (!el) { el = h.bubble = document.createElement('div'); el.className = 'bubble'; box.appendChild(el); h.seeT = 0; } if (el.textContent !== s.text) { el.textContent = s.text; el.className = 'bubble' + (s.p >= 3 ? ' loud' : ''); }
      h.seeT = (h.seeT || 0) - 1; if (h.seeT <= 0) { h.seeT = 12; h.seen = !Phys.raycast(c.position, _tkw.set(b.x, b.y + 0.1, b.z), GROUP.STATIC); } const vis = v.z < 1 && h.seen && d < 36; el.style.opacity = vis ? clamp(Math.min((now - s.t0) * 8, (s.until + 0.25 - now) * 5), 0, 1) * (d > 20 ? 0.6 : 1) : 0; if (vis) el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2 * W).toFixed(1)}px, ${clamp((1 - v.y) / 2 * H, 46, H - 20).toFixed(1)}px) scale(${clamp(5.5 / d, 0.62, 1.08).toFixed(3)})`;
    }
  },
};
const _tkv = new V3(), _tkw = new V3();

// ---------------------------------------------------------------- body language
// where the hands go: [out, up, forward] from the shoulder in arm lengths, and which way the elbow points. R: other hand, when different
const GESTURES = {
  up: { h: [0.5, 0.58, 0.22], e: [1, -0.7, -0.1], neck: 0.05 }, // hands up
  palms: { h: [0.12, -0.12, 0.74], e: [0.5, -1, -0.2], beat: 0.06 },
  plead: { h: [-0.22, -0.02, 0.66], e: [0.5, -1, 0], neck: 0.08 },
  head: { h: [-0.12, 0.5, 0.14], e: [1, 0.25, 0.1], neck: 0.18 }, // hands on the head
  cover: { h: [-0.26, 0.46, 0.34], e: [0.8, -0.2, 0.5], neck: 0.35, spine: 0.3, low: 0.05 },
  cross: { h: [-0.5, -0.46, 0.4], R: [-0.46, -0.36, 0.46], e: [0.9, -0.7, 0.05] },
  hips: { h: [0.1, -0.8, 0.06], e: [1, 0.1, -0.6] },
  chin: { h: [-0.5, -0.44, 0.38], R: [-0.3, 0.14, 0.4], e: [0.5, -1, 0.1], neck: 0.06 },
  shrug: { h: [0.46, -0.36, 0.5], e: [0.2, -1, -0.4], tilt: 0.16 },
  chest: { h: null, R: [-0.36, -0.2, 0.34], e: [0.7, -0.8, 0], neck: 0.12 },
  mouth: { h: null, R: [-0.34, 0.28, 0.36], e: [0.6, -0.8, 0.1], neck: 0.05 },
  watch: { h: [-0.3, -0.2, 0.42], R: null, e: [0.7, -0.9, 0], neck: 0.35 },
  wave: { h: null, R: [0.34, 0.62, 0.26], e: [1, -0.6, 0], wag: 0.16 },
  point: { h: null, at: true, e: [0.5, -1, -0.2] },
  look: { turn: 0.75 }, nod: { nod: 0.16, beat: 0.05 }, shake: { shake: 0.35 },
  hold: { wound: true },
};
const _ex = { s: new V3(), r: new V3(), p: new V3(), e: new V3(), u: new V3(), w: new V3(), f: new V3(), x: new V3(), y: new V3(), z: new V3(), a: new V3(), m: new THREE.Matrix4(), n: new THREE.Matrix4(), q: new Q4(), k: new Q4() };
class Expr {
  constructor(h) {
    this.h = h; const D = h.def, J = {}; D.joints.forEach(j => J[j.name] = j.pos); this.side = {}; for (const L of ['L', 'R']) { const s = J['shoulder' + L], e = J['elbow' + L], w = J['wrist' + L]; this.side[L] = { sx: L === 'L' ? 1 : -1, s: s.clone().sub(D.parts.chest.pos), a: e.clone().sub(s), b: w.clone().sub(e), w: 0, hand: new V3(), pole: new V3(), qa: new Q4(), qb: new Q4(), fresh: true }; }
    this.act = null; this.t = 0; this.dur = 0; this.idleT = rand(3, 9); this.wound = null; this.hand = Math.random() < 0.85 ? 'R' : 'L'; this.neck = 0; this.turn = 0; this.tilt = 0; this.spine = 0; this.ph = rand(0, 6); this.style = Math.random();
  }
  gesture(g, dur, o) { if (!GESTURES[g]) return; if (this.act !== g) this.t = 0; this.act = g; this.dur = dur; this.at = o && o.at ? o.at.clone() : null; }
  arm(L) { const h = this.h; return Math.min(h.cond['upperArm' + L], h.cond['foreArm' + L]) > 12 && !Slice.isLost(h, 'upperArm' + L) && !Slice.isLost(h, 'foreArm' + L); }
  // called once per frame with the pose that walking and standing want; puts gestures on top
  apply(o, dt) {
    const h = this.h, st = h.state, up = st === 'active', busy = !!h.action || !!h.mate || !!h.stumble, T = G.time; this.t += dt; this.dur -= dt; if (this.act && this.dur <= 0) { this.act = null; this.t = 0; }
    let g = this.act ? GESTURES[this.act] : null, idle = false; if (!up && st !== 'fallen') g = null; const speaking = h.speech && T < h.speech.until;
    if (!g && up && !busy) { // without words: hold the wound, protect the head while running, or just stand like people do
      if (this.wound && T - this.wound.t < 14 && h.cond[this.wound.part] < 92) g = GESTURES.hold; else if (h.fleeT > 0 && this.style > 0.6) g = GESTURES.cover; else if (speaking) g = GESTURES.palms; else if (h.speed < 0.2 && !(h.fleeT > 0)) { this.idleT -= dt; if (this.idleT < 0) { const l = h.fear > 0.3 ? ['look', 'look', 'plead'] : ['cross', 'hips', 'look', 'chin', 'watch', 'cross', 'hips']; this.gesture(pick(l), rand(3, 8), {}); this.idleT = rand(6, 16); } }
    }
    if (st === 'fallen' && (!h.conscious || h.slope || h.pinned)) g = null; if (busy) g = null; const k = 1 - Math.exp(-dt * 7);
    // head and back
    const B = Math.sin((T + this.ph) * 5.2), tn = g ? g : {}; this.neck = lerp(this.neck, (tn.neck || 0) + (tn.nod ? tn.nod * (0.5 + 0.5 * Math.sin(this.t * 9)) * (this.t < 1.4 ? 1 : 0) : 0) + (speaking ? 0.05 * B : 0), k); this.turn = lerp(this.turn, (tn.turn ? tn.turn * Math.sin(this.t * 1.1 + this.ph) : 0) + (tn.shake && this.t < 1.6 ? tn.shake * Math.sin(this.t * 10) : 0), tn.shake ? 1 - Math.exp(-dt * 20) : k * 0.6); this.tilt = lerp(this.tilt, (tn.tilt || 0) * (this.style > 0.5 ? 1 : -1) + (speaking ? 0.03 * Math.sin(T * 3.1) : 0), k); this.spine = lerp(this.spine, tn.spine || 0, k);
    if (up) { padd(o, 'neck', this.neck, this.turn, this.tilt); padd(o, 'spine1', this.spine * 0.5); padd(o, 'spine2', this.spine * 0.5, this.turn * 0.15, 0); if (tn.low) h.hTarget -= tn.low * this.h.def.s; }
    for (const L of ['L', 'R']) this.reach(L, g, dt, B, speaking); this.lean(o, g);
  }
  lean(o, g) { const w = this.wound; if (!g || !g.wound || !w || this.h.state !== 'active') return; const low = /^(thigh|shin|foot)/.test(w.part) ? 1 : /^(abdomen|pelvis)/.test(w.part) ? 0.6 : 0; this.lw = damp(this.lw || 0, low, 5, 0.016); padd(o, 'spine1', 0.3 * this.lw); padd(o, 'spine2', 0.22 * this.lw); padd(o, 'neck', -0.15 * this.lw); }
  reach(L, g, dt, B, speaking) {
    const S = this.side[L], h = this.h, len = S.a.length() + S.b.length(), main = L === this.hand; let want = null, pole = null;
    if (g && this.arm(L)) {
      if (g.wound) { const w = this.wound; if (w && h.parts[w.part]) { const ws = w.part.slice(-1), armW = /^(upperArm|foreArm|hand)/.test(w.part); if (!(armW && ws === L) && (!armW || ws !== L) && (armW || main || !/^(thigh|shin|foot|abdomen)/.test(w.part) || ws === L)) { const ch = h.parts.chest.body, t = h.parts[w.part].body.position; _ex.q.set(ch.quaternion.x, ch.quaternion.y, ch.quaternion.z, ch.quaternion.w).invert(); want = _ex.w.set(t.x - ch.position.x, t.y - ch.position.y, t.z - ch.position.z).applyQuaternion(_ex.q); if (/^(chest|abdomen|pelvis)$/.test(w.part)) { want.z += 0.15; want.x += S.sx * 0.03; } else want.z += 0.07; want.sub(S.s); pole = _ex.p.set(S.sx * 0.8, -0.5, -0.3); } } }
      else if (g.at) { if (main) { const ch = h.parts.chest.body, a = this.at || (G.player ? G.player.eyePos() : null); if (a) { _ex.q.set(ch.quaternion.x, ch.quaternion.y, ch.quaternion.z, ch.quaternion.w).invert(); want = _ex.w.set(a.x - ch.position.x, a.y - 0.2 - ch.position.y, a.z - ch.position.z).applyQuaternion(_ex.q).sub(S.s); if (want.z < 0.1) want = null; else want.normalize().multiplyScalar(len * 0.94); pole = _ex.p.set(S.sx * 0.5, -1, -0.2); } } }
      else { let p = g.h; if (g.R !== undefined && main) p = g.R; else if (g.h === null && main) p = g.R; if (p) { const b = (g.beat || 0) * (speaking ? B * (main ? 1 : 0.6) : 0), wag = g.wag && main ? g.wag * Math.sin(this.t * 9) : 0; want = _ex.w.set(S.sx * (p[0] + wag) * len, (p[1] + b) * len, p[2] * len); pole = _ex.p.set(S.sx * g.e[0], g.e[1], g.e[2]); } }
    }
    const on = want ? 1 : 0; S.w = damp(S.w, on, on ? 6.5 : 5, dt); if (!want && S.w < 0.02) { S.w = 0; S.fresh = true; return; } if (want) { if (S.fresh) { S.hand.copy(want); S.pole.copy(pole); S.fresh = false; } else { const k = 1 - Math.exp(-dt * 10); S.hand.lerp(want, k); S.pole.lerp(pole, k); } }
    // shoulder and elbow for that place, in the frame of the chest
    const la = S.a.length(), lb = S.b.length(), r = _ex.r.copy(S.hand), D = clamp(r.length(), len * 0.28, len * 0.985); r.normalize(); const cx = (D * D + la * la - lb * lb) / (2 * D), hh = Math.sqrt(Math.max(0, la * la - cx * cx)), pl = _ex.a.copy(S.pole); pl.addScaledVector(r, -pl.dot(r)).normalize(); const E = _ex.e.copy(r).multiplyScalar(cx).addScaledVector(pl, hh), u = _ex.u.copy(E).divideScalar(la), w = _ex.s.copy(r).multiplyScalar(D).sub(E).divideScalar(lb), f = _ex.f.copy(w).addScaledVector(u, -w.dot(u)); if (f.lengthSq() < 1e-5) f.copy(pl).negate(); f.normalize(); const ax = _ex.x.crossVectors(u, f).negate();
    const frame = (dir, M, X) => { const yy = _ex.y.copy(dir).normalize().negate(); return M.makeBasis(X, yy, _ex.z.crossVectors(X, yy)); }, bind = (b, M) => { const yy = _ex.y.copy(b).normalize().negate(), xx = _ex.p.set(1, 0, 0).addScaledVector(yy, -yy.x).normalize(); return M.makeBasis(xx, yy, _ex.z.crossVectors(xx, yy)); };
    S.qa.setFromRotationMatrix(frame(u, _ex.m, ax).multiply(bind(S.a, _ex.n).transpose())); S.qb.setFromRotationMatrix(frame(w, _ex.m, ax).multiply(bind(S.b, _ex.n).transpose())); _ex.q.copy(S.qa).invert(); S.qb.premultiply(_ex.q);
  }
  // joint target after the gesture (see Human.computeTargets)
  blend(name, q) { const L = name.slice(-1), S = this.side[L]; if (!S || S.w <= 0.01) return; const t = name.startsWith('shoulder') ? S.qa : name.startsWith('elbow') ? S.qb : null; if (!t) return; _ex.k.set(q.x, q.y, q.z, q.w).slerp(t, S.w); q.set(_ex.k.x, _ex.k.y, _ex.k.z, _ex.k.w); }
}
