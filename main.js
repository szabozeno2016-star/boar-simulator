// Boot, input, camera and the frame loop.
import * as THREE from 'three';
import { G, rand, pick, clamp, lerp, damp, angDiff, V, on, emit, after, runTimers, store, smooth } from './core.js';
import { fetchJSON, setPacks, wind } from './models.js';
import { initPhysics, stepPhysics, syncPhysics, cast, props, addProp, removeProp } from './physics.js';
import { buildWorld, HALL } from './world.js';
import { Particles, SUN } from './effects.js';
import { Boar } from './player.js';
import { NPCs } from './npc.js';
import { initMissions, updateMissions, loadProgress, cycle, state, wipe } from './missions.js';
import { initEvents, updateEvents, trigger, resetEvents, wipeTruffles } from './events.js';
import { initToys, updateToys, resetToys, wipeToys } from './toys.js';
import { initRewards, updateRewards, resetRewards, wipeRewards } from './rewards.js';
import { updateVans } from './vehicles.js';
import { initAudio, music, volumes, radioNext } from './audio.js';
import * as UI from './ui.js';

const $ = i => document.getElementById(i), canvas = $('view'), BYTES = { models: 3603917, terrain: 532066 };
const DEFAULTS = { ...G.settings }; Object.assign(G.settings, store.get('settings', {}));
const Q = { low: { px: .8, sh: 0, grass: 0, fur: 6, far: 26 }, medium: { px: 1, sh: 1024, grass: 15000, fur: 10, far: 38 }, high: { px: 1.6, sh: 2048, grass: 32000, fur: 16, far: 50 } };
const keys = {}, cam = { yaw: Math.PI / 2, pitch: .2, d: 5.4, look: 9, trauma: 0, roll: 0, t: V(), fov: 60 }, stick = { sx: 0, sy: 0 }; let quiet = 0, locked = false, everLocked = false, noLock = false, scale = 1, slow = 0, frames = 0;
G.camDir = V(0, 0, 1); G.lights = []; G.cones = []; G.ropes = []; G.farmFence = []; G.truffleSpots = []; G.fires = []; G.shops = []; G.snacks = []; G.hats = []; G.hoops = []; G.view = cam;
G.shake = k => { if (G.settings.shake) cam.trauma = Math.min(1, Math.max(cam.trauma, k)); };

async function boot() {
  try {
    G.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch { return UI.loading(0, 'This browser has 3D graphics switched off, so the boar cannot appear. Try another browser, or turn on hardware acceleration.'); }
  const gl = G.renderer.getContext(), gpu = String(gl.getExtension('WEBGL_debug_renderer_info') ? gl.getParameter(0x9246) : gl.getParameter(gl.RENDERER)); DEFAULTS.quality = /swiftshader|llvmpipe|basic render/i.test(gpu) ? 'low' : /intel|mali|adreno|powervr/i.test(gpu) ? 'medium' : 'high'; if (!store.get('settings')) G.settings.quality = DEFAULTS.quality;      // first visit: guess from the graphics chip
  const R = G.renderer; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = .92; R.shadowMap.type = THREE.PCFShadowMap; G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(60, 1, .12, 1400);
  let a = 0, b = 0; const bar = () => UI.loading((a + b) / (BYTES.models + BYTES.terrain) * .8); const [mods, terr] = await Promise.all([fetchJSON('models.json.gz', n => { a = n; bar(); }), fetchJSON('terrain.json', n => { b = n; bar(); }), initPhysics()]);
  setPacks(mods); UI.loading(.84, 'Building an island to ruin'); await tick(); buildWorld(terr); UI.loading(.92, 'Teaching the boar to bite'); await tick();
  G.fx = new Particles(); G.player = new Boar(); G.npcs = new NPCs(); loadProgress(); initMissions(); initEvents(); hooks(); initToys(); initRewards(); UI.initUI(); quality(); resize(); spawn(); UI.loading(.97, 'Polishing the tusks'); await tick();
  for (let i = 0; i < 40; i++) { G.t += 1 / 60; stepPhysics(1 / 60); } syncPhysics(0); R.compile(G.scene, G.camera); window.BOAR = { G, trigger, cam, step, keys, props };        // for the curious, and for testing
  UI.screen('home'); requestAnimationFrame(t => { last = t; frame(t); });
}
const tick = () => new Promise(r => setTimeout(r, 30));
function spawn() { G.underground = false; G.player.place(V(G.spawn.x, 5, G.spawn.z), -Math.PI / 2); cam.yaw = -Math.PI / 2; cam.pitch = .2; cam.look = 9; }
function quality() { const q = Q[G.settings.quality] || Q.high, R = G.renderer; scale = 1; R.setPixelRatio(Math.min(devicePixelRatio, q.px)); if (R.shadowMap.enabled !== !!q.sh) { R.shadowMap.enabled = !!q.sh; G.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } if (q.sh) { G.sun.shadow.mapSize.set(q.sh, q.sh); G.sun.shadow.map?.dispose(); G.sun.shadow.map = null; } G.grass(q.grass); G.trees.setFar(q.far); G.player.fur.geometry.instanceCount = q.fur; G.player.fur.material.userData.u.uN.value = q.fur; resize(); }
function resize() { const w = innerWidth, h = innerHeight; G.renderer.setSize(w, h, false); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); }

/* ---------- menus and input ------------------------------------------------ */
function play() { quiet = performance.now() + 250; initAudio(); emit('ui'); G.playing = true; G.paused = false; volumes(); UI.screen(''); UI.showHUD(true); canvas.focus(); grab(); G.player.idle = 0; if (!G.moved) after(1, () => emit('event', 'You Are a Boar', 'The farm is boring. Leave through a fence.')); }
function pause() { if (!G.playing || G.paused) return; G.paused = true; volumes(); for (const k in keys) keys[k] = false; charge(false); if (document.pointerLockElement) document.exitPointerLock(); UI.screen('pause'); }
/** M: the big map. Opening it pauses everything. */
function showMap() { if (!G.playing || G.paused) return; pause(); UI.screen('atlas'); emit('ui'); }
/** Boar Mail: get posted to a place, from quite high up. */
function travel(x, z) { if (z < -90 && !state.done.has('peak')) { [x, z] = G.terrain.spiral[0]; after(1.2, () => emit('event', 'Postage Due', 'Summit delivery costs extra. Climb from here.')); } G.posted = true; const P = G.player, y = Math.max(G.ground(x, z), G.waterAt(x, z, 1)); if (P.ride) P.leave(false, null, true); G.underground = false; P.place(V(x, y + 34, z)); P.scream = 1.5; emit('posted'); G.fx.burst(x, y + 34, z, 'confetti', 40); resume(); }
/** Put wrecked things within r of a spot back, so a Rampage always starts with a tidy town. */
G.restock = (x, z, r) => { for (const e of layout) { const p = e.p; if (e.busy || (e[1] - x) ** 2 + (e[3] - z) ** 2 > r * r || G.player.held?.o === p) continue; if (p && !p.dead) { const t = p.body.translation(); if (!p.down && (t.x - e[1]) ** 2 + (t.z - e[3]) ** 2 < 2) continue; removeProp(p); } const old = G.lights.indexOf(p); e.p = addProp(e[0], e[1], e[2], e[3], e[4], { color: e[5] }); if (old >= 0) G.lights[old] = e.p; } };
function resume() { emit('ui'); G.paused = false; volumes(); UI.screen(''); canvas.focus(); grab(); }
const restart = () => { reset(); resume(); };
/** Put the whole island back the way it was. */
function reset() { G.score = G.chaos = 0; G.combo = null; state.p = {}; for (const id of state.done) state.p[id] = 99; resetEvents(); G.player.mega = 0; if (G.player.hat && !G.player.hat.keep) G.player.hat.until = 0; G.player.bulk = G.player.coffee = G.player.chilli = 0; G.way = null; if (G.player.ride) G.player.leave(false, null, true); for (const p of [...props]) { if (p.fixed) continue; removeProp(p); } for (const e of layout) e.p = addProp(e[0], e[1], e[2], e[3], e[4], { color: e[5] }); G.lights = [...props].filter(p => p.type === 'trafficlight'); for (const n of G.npcs.people) if (n.shown && n.role !== 'cop') { n.warp(n.home.x, n.y ?? G.ground(n.home.x, n.home.z) + .05, n.home.z); } for (const e of layout) e.busy = false; resetToys(); resetRewards(); for (const s of G.shops) s.seen = false; for (const a of G.npcs.animals) a.pal = false; spawn(); G.moved = false; }
/** Forget everything but the settings: goals, achievements, truffles, hat, records and the mess outside. */
function forget() { wipe(); wipeTruffles(); wipeToys(); wipeRewards(); reset(); store.wipe(); quit(); }
function defaults() { Object.assign(G.settings, DEFAULTS); store.set('settings', G.settings); volumes(); quality(); }
function quit() { emit('ui'); G.playing = false; G.paused = false; UI.showHUD(false); volumes(); spawn(); UI.screen('home'); }
let layout = [];
/** Council workers: anything wrecked is quietly put back once the boar is far away. */
let tidyT = 0; function tidy(dt) { if ((tidyT -= dt) > 0) return; tidyT = .5; const e = pick(layout), P = G.player.pos, far = t => (t.x - P.x) ** 2 + (t.z - P.z) ** 2 > 4900 || Math.abs((t.y ?? 5) - P.y) > 40; if (!e || e.busy || !far({ x: e[1], y: e[2], z: e[3] })) return; const p = e.p; if (p && !p.dead) { const t = p.body.translation(); if (!p.down && (t.x - e[1]) ** 2 + (t.z - e[3]) ** 2 < 9 || !far(t) || G.player.held?.o === p) return; removeProp(p); } const old = G.lights.indexOf(p); e.p = addProp(e[0], e[1], e[2], e[3], e[4], { color: e[5] }); if (old >= 0) G.lights[old] = e.p; }
function grab() { if (noLock || document.body.classList.contains('touch')) return; try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => { if (!everLocked) noLock = true; }); if (!canvas.requestPointerLock) noLock = true; } catch { noLock = true; } }
const charge = d => { G.player.holdCharge = d; if (d && G.playing && !G.paused) { G.player.startCharge(); G.moved = true; } };
function hooks() {
  layout = G.layout = [...props].filter(p => !p.fixed && !p.own).map(p => Object.assign([p.type, ...p.home, p.color], { p })); Object.assign(UI.bindings, { play, resume, restart, quit, forget, defaults, quality, map: showMap, travel }); addEventListener('resize', resize); addEventListener('blur', () => { for (const k in keys) keys[k] = false; charge(false); }); document.addEventListener('visibilitychange', () => document.hidden && pause());
  addEventListener('keydown', e => { if (!G.playing) return; const k = e.code; if (k === 'KeyM' && !e.repeat) { G.paused ? $('menu').dataset.screen === 'atlas' && resume() : showMap(); e.preventDefault(); return; } if (k === 'Escape' || k === 'KeyP') { G.paused ? resume() : pause(); e.preventDefault(); return; } if (G.paused) return; if (/^(Space|Arrow|Tab)/.test(k)) e.preventDefault(); if (e.repeat) return; keys[k] = true; if (k === 'Space') G.player.jump(); else if (k === 'KeyE') G.player.lick(); else if (k === 'KeyR') G.player.reset(); else if (k === 'KeyQ') cycle(); else if (k === 'KeyH') UI.toggleHints(); else if (k === 'KeyT') { const s = G.player.ride && radioNext(); if (s) emit('region', s); } else if (k === 'KeyF') charge(true); G.moved = true; }); addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyF') charge(false); });
  canvas.addEventListener('mousedown', e => { if (!G.playing || G.paused || document.body.classList.contains('touch')) return; if (!locked && !noLock) grab(); if (e.button === 0) charge(true); }); addEventListener('mouseup', e => { if (e.button === 0) charge(false); }); canvas.addEventListener('contextmenu', e => e.preventDefault()); canvas.addEventListener('wheel', e => { cam.d = clamp(cam.d + Math.sign(e.deltaY) * .5, 3.2, 10); }, { passive: true });
  const turn = (x, y) => { const s = .0024 * G.settings.sens; cam.yaw -= x * s; cam.pitch = clamp(cam.pitch + y * s * (G.settings.invert ? -1 : 1), -.55, 1.25); cam.look = 0; }; addEventListener('mousemove', e => { if (G.playing && !G.paused && performance.now() > quiet && (e.movementX || e.movementY)) turn(clamp(e.movementX, -150, 150), clamp(e.movementY, -150, 150)); });
  document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; everLocked ||= locked; quiet = performance.now() + 120; if (was && !locked && G.playing && !G.paused) pause(); }); document.addEventListener('pointerlockerror', () => { if (!everLocked) noLock = true; });
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) { UI.touch(stick, { jump: d => { stick.hold = d; if (d) { G.player.jump(); G.moved = true; } }, lick: () => G.player.lick(), charge, pause, map: showMap }); let id = null, lx, ly; canvas.addEventListener('pointerdown', e => { id = e.pointerId; lx = e.clientX; ly = e.clientY; }); canvas.addEventListener('pointermove', e => { if (e.pointerId === id && G.playing) { turn((e.clientX - lx) * 2.4, (e.clientY - ly) * 2.4); lx = e.clientX; ly = e.clientY; } }); }
  // camera drama
  on('glitch', () => { cam.roll = pick([-1, 1]) * .5; }); on('launched', (w, s) => { if (s > 13) { slow = .55; cam.roll = rand(-.35, .35); } }); on('mission', () => { G.fx.burst(G.player.pos.x, G.player.pos.y + 1, G.player.pos.z, 'confetti', 50); }); on('hall', () => emit('event', 'The Hall of Boar', 'They have been waiting for you'));
}
function readInput() { const I = G.player.input, f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.sy, r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.sx, l = Math.max(1, Math.hypot(f, r)), s = Math.sin(cam.yaw), c = Math.cos(cam.yaw); I.x = (s * f - c * r) / l; I.z = (c * f + s * r) / l; I.f = clamp(f, -1, 1); I.r = clamp(r, -1, 1); I.jump = !!(keys.Space || stick.hold); I.run = keys.ShiftLeft || keys.ShiftRight || stick.srun; if (f || r) { G.moved = true; I.back = f < 0; } if (!G.playing) { I.x = I.z = I.f = I.r = 0; I.jump = false; } }

/* ---------- camera ---------------------------------------------------------- */
const dir = V(), right = V(), UP = V(0, 1, 0);
function camera(dt) {
  const C = G.camera, P = G.player, p = P.mesh.position; if (P.snapCam) { cam.t.copy(P.pos); P.snapCam = false; }
  if (!G.playing) { const a = P.yaw + .72 + Math.sin(G.t * .22) * .16; dir.set(Math.sin(a), 0, Math.cos(a)); right.set(-dir.z, 0, dir.x); const wide = clamp(C.aspect - .75, 0, 1); C.position.copy(P.pos).addScaledVector(dir, 4.3 + (1 - wide) * 1.4).add(V(0, 1.12 + Math.sin(G.t * .3) * .1, 0)); C.lookAt(P.pos.x + right.x * .8 * wide, P.pos.y + .74 - (1 - wide) * .5, P.pos.z + right.z * .8 * wide); C.fov = 40; C.updateProjectionMatrix(); G.camDir.copy(dir).negate(); return; }
  const D = P.ride; if (D) { if (D.fly) { cam.yaw -= P.input.r * 1.25 * dt; if (cam.look > 1.6 && !P.input.jump) cam.pitch = damp(cam.pitch, .16, 1.2, dt); } else if (cam.look > .7 && D.speed > 1.5) { cam.yaw += angDiff(cam.yaw, Math.atan2(D.pv.x, D.pv.z) + (D.vf < -1 ? Math.PI : 0)) * (1 - Math.exp(-dt * 3.2)); if (cam.look > 2.5) cam.pitch = damp(cam.pitch, .26, 1, dt); } }
  cam.look += dt; if (!D && !P.cannon && cam.look > 1.4 && P.speed > 2 && !P.rag && !P.input.back) cam.yaw += angDiff(cam.yaw, P.yaw) * (1 - Math.exp(-dt * Math.min(2.6, P.speed * .2))); if (!D && !P.cannon && cam.look > 3) cam.pitch = damp(cam.pitch, .2 + clamp(-P.vel.y * .012, -.12, .3), .8, dt);
  const k = P.rag ? 9 : 15; cam.t.x = damp(cam.t.x, P.pos.x, k, dt); cam.t.z = damp(cam.t.z, P.pos.z, k, dt); cam.t.y = damp(cam.t.y, P.pos.y, P.grounded ? 10 : 14, dt); if (D) { const l = 1 - Math.exp(-dt * 26); cam.t.lerp(D.pos, l); } const far = (D ? D.spec.cam + cam.d - 5.4 : P.cannon ? 7 : cam.d) * (P.rag ? 1.35 : 1) + clamp(P.speed * .06, 0, 1.6) + (P.air > 1 ? 1.5 : 0) + (G.perk('giant') && !D ? 2.6 : P.mega > 0 ? 1 : 0), cp = Math.cos(cam.pitch); dir.set(Math.sin(cam.yaw) * cp, -Math.sin(cam.pitch), Math.cos(cam.yaw) * cp); const ox = cam.t.x, oy = cam.t.y + (D ? 1.7 : P.cannon ? .8 : 1.05), oz = cam.t.z; const h = cast(ox, oy, oz, -dir.x, -dir.y, -dir.z, far + .3, D ? D.body : P.body, c => { const u = c.parent()?.userData; return (!c.parent()?.isDynamic() || G.inShop && u?.def?.m >= 38) && u?.kind !== 'tree' && u?.kind !== 'button' && u?.kind !== 'traffic' && u?.kind !== 'mill'; }); const want = h ? Math.max(.9, h.d - .3) : far; cam.now = want < (cam.now ?? far) ? damp(cam.now ?? far, want, 22, dt) : damp(cam.now ?? far, want, 4, dt);
  C.position.set(ox - dir.x * cam.now, oy - dir.y * cam.now, oz - dir.z * cam.now); const sh = G.inShop; cam.in = damp(cam.in || 0, sh ? 1 : 0, 9, dt); if (sh) cam.shop = sh; if (cam.in > .01 && cam.shop) { const s = cam.shop, q = C.position; q.x = lerp(q.x, clamp(q.x, s.x - s.hx + .5, s.x + s.hx - .5), cam.in); q.z = lerp(q.z, clamp(q.z, s.z - s.hz + .5, s.z + s.hz - .5), cam.in); q.y = lerp(q.y, clamp(q.y, 5.5, 9.3), cam.in); }
  if (!G.underground) C.position.y = Math.max(C.position.y, G.ground(C.position.x, C.position.z) + .35); C.lookAt(ox + dir.x * 2, oy + .25, oz + dir.z * 2); cam.trauma = Math.max(0, cam.trauma - dt * 1.5); cam.roll = damp(cam.roll, 0, 2.4, dt); const s = cam.trauma ** 2, n = i => Math.sin(G.t * 47 + i * 13) * .6 + Math.sin(G.t * 71 + i * 29) * .4; C.rotateX(n(1) * s * .055); C.rotateY(n(2) * s * .055); C.rotateZ(n(3) * s * .07 + cam.roll * (G.settings.shake ? .6 : 0));
  cam.fov = damp(cam.fov, 60 + clamp(P.speed * .75, 0, 22) + (P.charge > 0 ? 7 : 0), 5, dt); C.fov = cam.fov; C.updateProjectionMatrix(); C.getWorldDirection(G.camDir);
}
const LR = V(), LU = V(); let amb = 0;
function light(dt) {
  LR.crossVectors(UP, SUN).normalize(); LU.crossVectors(SUN, LR); const p = G.player.pos, tx = 104 / (G.sun.shadow.mapSize.x || 2048), a = Math.round(p.dot(LR) / tx) * tx, b = Math.round(p.dot(LU) / tx) * tx, c = p.dot(SUN); G.sun.target.position.set(0, 0, 0).addScaledVector(LR, a).addScaledVector(LU, b).addScaledVector(SUN, c); G.sun.position.copy(G.sun.target.position).addScaledVector(SUN, 130); G.sky.position.copy(G.camera.position); G.sky.material.uniforms.uT.value = G.t; wind.value = G.t;
  const u = G.underground ? 1 : 0, sp = u ? 1 : smooth(75, 150, p.y); amb = u ? 1 : damp(amb, u, 6, dt); G.sun.intensity = 3.6 * (1 - amb); G.hemi.intensity = lerp(.75, .12, amb); G.scene.environmentIntensity = lerp(.55, .06, amb); G.sky.material.uniforms.uSpace.value = sp; G.scene.fog.color.setHex(u ? 0x0d0716 : 0xbfd2dc); G.scene.fog.density = u ? .012 : .0036; G.water.sea.visible = !u;
}
const bulb = V(), BC = [0xff3020, 0xffb020, 0x30e060].map(c => new THREE.Color(c)), dim = new THREE.Color(.05, .05, .05); let bulbs;
function trafficLights() { import('./models.js').then(({ Batch }) => { bulbs = Batch.of('lightbulb', { cap: 16, tint: true, cast: false }); for (let i = 0; i < 12; i++) bulbs.add(dim); }); }
function lights() { if (!bulbs) return; const c = G.t % 16, st = c < 7 ? 0 : c < 13 ? 2 : 1; G.redLight = st === 0; const q = new THREE.Quaternion(), M = new THREE.Matrix4(), one = V(1, 1, 1); G.lights.forEach((l, i) => { for (let k = 0; k < 3; k++) { const j = i * 3 + k; if (l.dead) { bulbs.hide(j); continue; } const t = l.body.translation(), r = l.body.rotation(); q.set(r.x, r.y, r.z, r.w); bulb.set(0, 4.2 - k * .3, .3).applyQuaternion(q).add(t); bulbs.set(j, M.compose(bulb, q, one)); const on = l.down ? Math.sin(G.t * 25 + k * 2) > .3 : k === st; bulbs.mesh.setColorAt(j, on ? BC[k] : dim); } }); bulbs.mesh.instanceColor.needsUpdate = true; }

/* ---------- the loop ------------------------------------------------------- */
let last = 0, acc = 0, cnt = 0;
/** Advance the whole game by dt seconds. */
function step(real) {
  let ts = 1; if (G.hitstop > 0) { G.hitstop -= real; ts = .06; } if (slow > 0) { slow -= real; ts = Math.min(ts, .38); } const dt = real * ts; G.dt = dt; G.t += dt; runTimers(); readInput();
  const n = Math.max(1, Math.ceil(dt / .018)), h = dt / n; for (const f of G.updaters) f(dt); for (let i = 0; i < n; i++) { G.player.control(h); for (const c of G.npcs.cars) c.update(h); for (const r of G.vans) r.control(h); stepPhysics(h); G.player.ride?.after(h); for (const r of G.vans) r.after(h); }
  syncPhysics(dt); G.player.animate(dt); G.npcs.update(dt); if (G.player.ride) G.player.ride.draw(dt); for (const c of G.npcs.cars) c.sync(); for (const r of G.ropes) r.update(Math.max(dt, .008)); if (G.playing) { updateEvents(dt); updateToys(dt); updateMissions(dt); updateRewards(dt); updateVans(dt); tidy(dt); } else menuBoar(dt); G.fx.update(dt); lights(); if (G.party && G.player.grounded && G.player.speed < 3 && !G.player.rag) { G.party = false; G.player.dance = G.player.danceLen = 2.6; }
}
let face = 2; function menuBoar(dt) { const P = G.player; P.idle = Math.min(P.idle, 5); face -= dt; if (face < 0) { face = rand(2, 4.5); pick([() => P.wink = 1.1, () => P.blep = 3, () => P.talk = .8, () => P.scratch = 2, () => P.scream = .6, () => { P.blep = 3; P.wink = 2; }])(); } }
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (document.hidden) return; const real = clamp(raw, .001, .05); if (!G.paused) { step(real); camera(real); light(real); } UI.updateUI(real); music(); G.renderer.render(G.scene, G.camera);
  if (raw < 1) { acc += raw; if (++cnt >= 90 || acc > 5) { if (acc / cnt > .026 && frames++ < 10) { const q = G.settings.quality; if (scale > .75 || q === 'low' && scale > .55) { scale *= .86; G.renderer.setPixelRatio(Math.min(devicePixelRatio, Q[q].px) * scale); resize(); } else if (q !== 'low') { G.settings.quality = $('s-quality').value = q === 'high' ? 'medium' : 'low'; quality(); } } acc = cnt = 0; } }                                  // slow machine: trade sharpness, then detail, for speed
}
G.cam = dt => { camera(dt); light(dt); }; G.render = (dt = .016) => { camera(dt); light(dt); UI.updateUI(dt); G.renderer.render(G.scene, G.camera); };
trafficLights.ready = boot().then(trafficLights).catch(e => { console.error(e); UI.loading(0, 'The boar escaped before loading finished. Reload the page to try again.'); });
