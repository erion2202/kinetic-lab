# KINETIC LAB - Human Physics Simulator

A standalone 3D sandbox for testing physically simulated human bodies in a
laboratory. No install, no internet connection and no account needed.

## How to play

Double-click **Play.cmd**. The game opens in its own window. It uses Microsoft
Edge in app mode with a separate profile under `%LOCALAPPDATA%\KineticLab`, so
your normal browser data is not touched. If Edge is missing it tries Chrome,
then your default browser. You can also open `game/index.html` directly in a
Chromium-based browser.

Click **Play** (or pick a scenario), then click inside the window to capture
the mouse. Press **Esc** to pause and release the mouse.

## Controls

| Action | Key |
|---|---|
| Move / look | W A S D / mouse |
| Jump / sprint / crouch | Space / Shift / C |
| Use tool, press machine buttons | Left mouse |
| Grab and carry (hold) | Right mouse; wheel changes distance, left mouse throws |
| Turn what you hold / roll it | R + mouse / R + wheel |
| Freeze or unfreeze a body part or object / the whole person | P / Shift + P |
| Tool alternate action / freeze grabbed object | E |
| Select tool | 1-0, B or mouse wheel; the same key again takes the next weapon on it |
| Guns: aim down the sights or scope | E |
| Melee: strike / full-power swing / overhead | Left mouse / hold left mouse / E |
| Worlds | M |
| Get in or out of a car | F (aim at it) |
| Driving | W A S D, Space handbrake, left mouse horn, mouse looks around |
| Clear everything (people, things, blood) | K |
| Spawn menu / subject actions menu | Q / F |
| Spawn a subject in front of you | N |
| Undo last spawn | Z |
| Revive and heal all subjects | R |
| Slow motion / gravity / freeze time | T / G / X |
| Noclip flight (Space up, C down) | V |
| Clear props, ropes, charges and blood | Delete |
| Help overlay / pause menu | H / Esc |

| Key | Tools |
|---|---|
| 1 | Manipulator |
| 2 | Pistol, revolver |
| 3 | Assault rifle, submachine gun, minigun |
| 4 | Shotgun, sniper rifle, crossbow (bolts pin people to walls) |
| 5 | Photon blade (stab, or E to throw a lance that pins) |
| 6 | Boxing gloves, baseball bat, sledgehammer |
| 7 | Grenade |
| 8 | Remote charges, rocket launcher |
| 9 / 0 | Tether / toolgun |
| B | Katana, longsword, battle axe |

## Worlds

- **Laboratory**: fall tower with stairs and a slide, blast chamber, ballistics
  range, launch pad, trampoline, wrecking ball, conveyor and sweeper arm.
- **Machine World**: a factory hall with a crusher, blender, shredder, saw line,
  centrifuge, wind fan and human cannon. LOAD puts a person into the machine.
- **City**: nine crossings with working traffic lights, shops you can walk into
  (or through the window), a park, a car park with ramps and a roof you can climb.
  People turn up by themselves, stroll, wait for the light, look into shops and
  run from gunfire. Every car can be driven, dented, rolled over and wrecked.
- **Giant Staircase**: a very long staircase with a slide beside it, and boulders.

A world is built the first time you open it, which takes a few seconds.

## What is simulated

- **Bodies**: 16-part articulated ragdolls with joint limits, muscle motors,
  balance and stepping, walking, falling, protective reactions and getting
  back up. Subjects avoid each other, react to pushes and lose consciousness
  from head trauma or heavy blood loss.
- **Walking and running**: every step is planned. A foot lands on the heel,
  stays where it landed, rolls over the ball and pushes off from the toes,
  while the hips dip, sway and turn and the arms swing opposite the legs.
  People climb stairs, step sideways or backwards to catch a push, limp on an
  injured leg, trip over obstacles and walk around each other. Pace, stride
  and posture differ from person to person.
- **Realistic people**: test subjects are professionally made, fully textured
  3D people from the Microsoft Rocketbox avatar library (MIT License): three
  men and three women with different looks and clothing. Each new subject is
  the person of that gender who is least present in the lab at that moment. The ragdoll is built from each body's own joint positions,
  so the physics matches what you see. Their eyes blink and follow you when
  you are close. Faces tense up in pain, eyes close and the jaw goes slack
  when a subject is knocked out. Skin has subsurface-style lighting. The crash
  dummy keeps its own procedural body.
- **Gunshot wounds**: each bullet is traced through the body. It leaves a small
  round hole with a scraped rim (and soot and powder marks if the muzzle was
  close), and a larger torn exit wound on the far side when it gets through.
  Shotgun pellets that land together make one ragged crater. Blood and tissue
  fly out of the exit, spatter people and surfaces behind, and run down walls.
  Hit arteries spurt, and subjects shot in the chest cough blood.
- **Blood**: cuts leave a slit. Blood soaks outward through clothing and runs down bare skin. Heavy
  impacts cause bruises and explosions cause grazes. Wounds bleed at rates
  that depend on where they are (neck and thigh wounds bleed fastest) and clot
  over time. Blood loss drains vitality: subjects weaken past about 15% loss
  and collapse near 35-40%. Blood spatters onto floors and walls, drips, pools
  under the wounded and dries from red to brown. A dragged body smears the
  floor, and shoes carry blood out of a pool. The inspector panel lists each
  subject's wounds and blood loss. Turn it all off under **Settings >
  Simulation > Blood & wounds**.
- **Head destruction (graphic)**: a close shotgun blast to a subject's head
  (3 or more pellets, or 2 within 6 m) breaks it into pieces of that person's
  own head. The pieces tumble, leave a splash wherever they touch the floor or a
  wall, slide down walls and stay where they come to rest. You can kick them or
  blow them away. The neck is left as a torn stump that spurts and bleeds out.
- **Limbs torn off (graphic)**: a close shotgun blast, an explosion or enough
  bullets in the same place tears a limb off, leaving shredded flesh and broken
  bone.
- **Sword (graphic)**: a katana with a ridged, grooved and tempered blade, held in
  both hands. Steel reflects the lab around you, the blade drags where it bites,
  and blood runs down it and drips off. It cuts exactly where its blade passes: head,
  hands, single fingers, arms, legs or the whole body, at any angle, and cut
  pieces can be cut again. Each cut surface shows tissue that fits that body
  region, blood soaks into the cloth and skin around it, and severed parts are
  physical objects you can pick up and throw. A subject who loses a hand or arm
  survives and bleeds; without a leg they cannot stand.
- Reviving (R) makes everyone whole again. Crash dummies are never cut. Turn all
  of this off under **Settings > Simulation > Dismemberment**, or change how much
  blood there is with **Gore amount** (Realistic, Heavy or Extreme).
- **People differ** in height, build and the colour of their clothes.
- **Fire**: the Molotov (key 7) and the Flamethrower (key 8). People on fire run
  screaming or drop and roll, their skin and clothes char, and a long burn kills.
  Wood, cardboard and cloth catch fire and spread it; explosives cook off.
- **Online play**: Main menu > Play Online. Type a name, go online, and invite
  anyone in the list. The one who invites hosts the world on their computer; up to
  4 players. Runs through the small server in `server/` (see "Online server").
- **Talking and body language**: people greet you, chat, complain, beg and shout
  about what is happening, in speech bubbles and with recorded voices (made with
  ElevenLabs, saved in the game, so they work offline). They put their hands up when you aim at them, hold their wounds, point,
  shrug and cover their heads. Change it under **Settings > Audio > People talk**.
- **Crawling**: someone who is awake but has lost a leg, or whose legs are too
  badly hurt, rolls onto their front and drags themselves away from you.
- **Stairs**: someone who loses their footing on stairs or a steep slope tumbles
  all the way down, collecting bruises.
- **Objects**: crates, furniture, bottles and melons break into pieces, cars can
  burn and explode, and the crusher flattens what it can.

## Settings

Graphics quality (Low to Ultra), field of view, FPS counter, camera shake,
mouse sensitivity, invert Y, volume, physics rate, maximum subjects,
blood & wounds, gore amount, and dismemberment. Settings are saved automatically.

If the game runs slowly, lower **Graphics quality** or **Max test subjects**.
Physics is the main cost when many subjects are moving at once.

## Files

- `Play.cmd` - launcher
- `game/index.html` - the game (open this directly if you prefer)
- `game/src` - game code; `game/lib` - three.js and cannon-es
- `game/assets` - the six Rocketbox test-subject bodies, packed for offline use
- `THIRD_PARTY_NOTICES.txt` - library and asset licences

## Online server

The folder `server/` holds a small Node.js program: it serves the game and runs the lobby
(who is online, invites, shared worlds). On Render: a Web Service with Build Command
`npm install` and Start Command `npm start`. The game connects to
`wss://kinetic-lab-b3za.onrender.com/ws` (`NET_URL` in `game/src/net.js`).
