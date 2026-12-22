// Things to play with: snacks, hats, jukebox, cannons, bowling, hogball, the Pork Prix, flaming hoops, sky rings and a floor piano.
import * as THREE from 'three';
import { G, rand, pick, clamp, damp, V, emit, on, after, store } from './core.js';
import { Batch } from './models.js';
import { addProp, removeProp, vec } from './physics.js';
import { score, progress, feat } from './missions.js';
import { record, bestOf } from './rewards.js';
import { TRACK } from './world.js';

const e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), M = new THREE.Matrix4(), v = V(), one = V(1, 1, 1), say = (t, d) => emit('event', t, d);
let snacks = [], pins = [], bowl = null, ball, goalT = 0, keyDown = -1, eaten = 0, marks = []; const keysHit = new Set();
export const race = { on: false, t: 0, k: 0, count: 0 };

/* ---- food with consequences ---- */
const FOOD = {
  bun: { go: P => { P.bulk = Math.min(.75, P.bulk + .16); P.jelly = .8; }, n: 'BUN INHALED', d: 'You are now slightly more boar' }, mug: { go: P => { P.coffee = Math.min(24, P.coffee + 13); P.blink = .1; }, n: 'ESPRESSO', d: 'You can hear colours. Run!' }, chilli: { go: P => { P.chilli = Math.min(26, P.chilli + 14); P.scream = 1; }, n: 'CHILLI', d: 'Hold Space in the air. Trust the process.' },
};
const LOOSE = [['bun', -76, 62, .95], ['bun', -86, 76, .95], ['mug', 130, 100, .6], ['chilli', 97, -17, .5], ['bun', 100, 5, .5], ['chilli', -90, 8.6, .9], ['mug', -88.6, 11, .5], ['bun', 26, 110, .6], ['chilli', 68, -10, .6], ['mug', 15, 10.4, .95], ['bun', 38, 118, .6], ['chilli', -20, 143, .7], ['mug', 28.6, -110, .7]];
function updateSnacks() {
  const P = G.player, s = v.set(P.pos.x + Math.sin(P.yaw) * .95, P.pos.y + .6, P.pos.z + Math.cos(P.yaw) * .95);
  for (const f of snacks) { const B = Batch.of(f.k); if (!f.on) { if (G.t > f.back) { f.on = true; } else continue; } if (f.p.distanceToSquared(P.pos) > 4900) { if (f.shown) { B.hide(f.i); f.shown = false; } continue; } f.shown = true; B.put(f.i, f.p.x, f.p.y + .1 + Math.sin(G.t * 2.4 + f.i) * .05, f.p.z, G.t * 1.4, 1.35); if (P.ride || P.cannon) continue; if (Math.hypot(s.x - f.p.x, s.z - f.p.z) < 1.05 && Math.abs(s.y - f.p.y) < 1.15) { f.on = f.shown = false; f.back = G.t + 45; B.hide(f.i); P.chew = .9; const F = FOOD[f.k]; F.go(P); score(40, F.n, 0); say(F.n === 'BUN INHALED' ? 'Bun' : F.n === 'CHILLI' ? 'Chilli!' : 'Espresso', F.d); progress('eat'); emit('eat', f.k); if (++eaten === 6) feat('snack'); G.fx.burst(f.p.x, f.p.y, f.p.z, f.k === 'chilli' ? 'fire' : 'straw', 8); } }
}
/* ---- bowling ---- */
const rack = () => { for (const p of pins) p.dead || removeProp(p); pins = G.pinSpot.map(([x, y, z]) => addProp('pin', x, y, z, 0, { own: true })); bowl = null; };
function updateBowl() {
  if (!bowl) { if (pins.some(p => p.down || p.dead)) { bowl = { t: G.t + 3.2 }; } return; }
  if (!bowl.done && G.t > bowl.t) { bowl.done = true; const n = pins.filter(p => p.dead || p.down).length; if (n === 10) { score(600, 'STRIKE!', 5, true); say('Strike!', 'The pins had families'); emit('strike', 10); progress('strike'); G.party = true; G.fx.burst(70, 7, 68, 'confetti', 60); } else if (n) { score(n * 25, `${n} PIN${n > 1 ? 'S' : ''}`, 1); emit('strike', n); } bowl.t = G.t + 2.5; } else if (bowl.done && G.t > bowl.t && G.player.pos.distanceTo(v.set(70, 5, 68)) > 5) { rack(); G.fx.burst(70, 5.6, 68, 'dust', 16); }
}
/* ---- hogball ---- */
const newBall = () => { ball && !ball.dead && removeProp(ball); ball = addProp('hogball', G.pitch.x, G.pitch.y + 3, G.pitch.z, 0, { own: true, awake: true }); };
function updateBall() {
  if (ball.dead) return newBall(); const t = ball.body.translation(); if (goalT) { if (G.t > goalT) { goalT = 0; newBall(); } return; }
  for (const [x, z, s] of G.goals) { const d = (t.x - x) * s; if (d > .35 && d < 1.9 && Math.abs(t.z - z) < 2.8 && t.y < 7.7) { goalT = G.t + 3; score(300, 'GOOOAL!', 4); say('Goal!', pick(['The crowd goes mild', 'Offside? He is a boar', 'And the net is delicious'])); emit('goal'); progress('goal'); G.fx.burst(x, 7, z, 'confetti', 60); G.party = true; } }
  if (Math.hypot(t.x - G.pitch.x, t.z - G.pitch.z) > 40 || t.y < 0) newBall();
}
/* ---- cannons ---- */
function aim(c, dt) { const C = G.view; e.set(-clamp(.75 - C.pitch * 1.1, .12, 1.35), C.yaw, 0); c.m.rotation.y = e.y; c.m.rotation.x = damp(c.m.rotation.x, e.x, 9, dt); }
function load(c) { const P = G.player; P.release(); P.cannon = { c, pos: c.m.position.clone(), seat(m) { c.m.updateMatrixWorld(); m.position.set(0, -.42, 1.35).applyMatrix4(c.m.matrixWorld); m.quaternion.copy(c.m.quaternion); } }; P.body.setEnabled(false); P.charge = 0; P.dance = 0; G.view.pitch = .1; emit('loadcannon'); }
function unload() { const P = G.player, c = P.cannon.c; P.cannon = null; P.body.setEnabled(true); P.place(v.set(c.pos.x + Math.cos(G.view.yaw) * 2.4, c.pos.y + .3, c.pos.z - Math.sin(G.view.yaw) * 2.4)); }
function fire() { const P = G.player, c = P.cannon.c; P.cannon = null; P.body.setEnabled(true); v.set(0, 0, 1).applyQuaternion(c.m.quaternion); const m = c.m.position, d = v.clone(); P.place(v.set(m.x + d.x * 3.4, m.y + d.y * 3.4 - .4, m.z + d.z * 3.4), Math.atan2(d.x, d.z)); P.body.setLinvel(vec(d.x * 54, d.y * 54, d.z * 54), true); P.lock = .4; P.grounded = false; P.scream = 2.2; P.startRag(7); P.shot = m.clone(); G.fx.burst(m.x + d.x * 3, m.y + d.y * 3, m.z + d.z * 3, 'smoke', 26); G.fx.burst(m.x + d.x * 3, m.y + d.y * 3, m.z + d.z * 3, 'fire', 20); G.shake(.9); emit('cannon'); score(100, 'HAM SHOT', 4); }
/* ---- hats ---- */
const HATY = { p_straw: [-.26, .95], p_cap: [-.2, 1.05], p_tophat: [-.26, 1.05], p_bucket: [-.23, 1.05], crown: [.02, 1.05] };
export function wearHat(model) { const P = G.player; if (P.hat) { if (!P.hat.keep) return; Batch.of(P.hat.model).remove(P.hat.i); P.hat = null; } if (!model) { store.set('hat', null); return; } const B = Batch.of(model, model === 'p_cap' ? { cap: 40, tint: true } : { cap: 40 }); P.hat = { keep: true, model, batch: B, i: B.add(model === 'p_cap' ? new THREE.Color('#d8432f') : undefined), m: new THREE.Matrix4(), s: HATY[model][1] * 1.12, y: HATY[model][0], until: Infinity, done() { } }; store.set('hat', model); }
/* ---- race ---- */
function startRace() { race.on = true; race.t = 0; race.k = 1; race.count = 3.6; race.lost = 0; emit('race', 'ready'); say('Pork Prix', 'Follow the gold rings. Any vehicle. Or none.'); }
export function endRace(quit) { race.on = false; marks.forEach(m => m.visible = false); if (quit) emit('race', 'quit'); }
function updateRace(dt) {
  if (!race.on) return; const P = G.player; if (race.count > 0) { const a = Math.ceil(race.count); race.count -= dt; if (Math.ceil(race.count) !== a) emit('race', 'beep', Math.ceil(race.count)); return; } race.t += dt; const c = TRACK[race.k], d = Math.hypot(P.pos.x - c[0], P.pos.z - c[1]); marks.forEach((m, i) => { const n = TRACK[race.k + i]; m.visible = !!n; if (n) { const p = TRACK[race.k + i - 1]; m.position.set(n[0], G.ground(...n) + 2.6, n[1]); m.lookAt(p[0], m.position.y, p[1]); m.scale.setScalar(i ? .75 : 1 + Math.sin(G.t * 6) * .05); } });
  if (d < 5.6) { race.k++; emit('race', 'gate'); score(15, 'GATE', 0); if (race.k >= TRACK.length) { const t = race.t, best = record('race', t); endRace(); score(Math.max(100, Math.round((60 - t) * 40)), 'FINISHED THE PORK PRIX', 0, true); say(t < 24 ? 'You Won the Pork Prix' : 'You Finished!', `${t.toFixed(1)} seconds${best ? ', your best yet' : `. Best is ${bestOf('race')}`}${t < 24 ? '' : '. Beat 24 to win'}`); emit('race', 'done', t); if (t < 24) progress('race'); G.party = true; G.fx.burst(50, 8, 0, 'confetti', 80); } } race.lost = d > 75 ? race.lost + dt : 0; if (race.t > 200 || race.lost > 5) { endRace(true); say('Pork Prix Abandoned', 'The marshals went home'); }
}

export function initToys() {
  snacks = [...G.snacks, ...LOOSE.map(([k, x, z, h]) => [k, x, G.ground(x, z) + h, z])].map(([k, x, y, z]) => ({ k, p: V(x, y, z), i: Batch.of(k, { cap: 24 }).add(), on: true })); rack(); newBall();
  const mm = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .85, depthWrite: false }), mg = new THREE.TorusGeometry(3.6, .22, 8, 36); marks = [0, 1].map(() => { const m = new THREE.Mesh(mg, mm); m.visible = false; m.renderOrder = 4; G.scene.add(m); return m; });
  for (const c of G.cannons) G.interact.push({ pos: c.pos, r: 2.9, label: 'Climb into the cannon', ok: () => !G.player.cannon, use: () => load(c) }); G.interact.push({ pos: V(50, G.ground(50, 0), 0), r: 5, label: 'Start the Pork Prix', ok: () => !race.on, use: startRace }, { pos: V(50, G.ground(50, 0), 0), r: 5, label: 'Quit the race', ok: () => race.on, use: () => endRace(true) });
  G.interact.push({ pos: G.jukebox, r: 2.6, label: 'Kick the jukebox', use: () => { G.partyT = G.t + 22; G.partyAt = G.jukebox.clone(); G.player.dance = G.player.danceLen = 4; emit('jukebox'); const n = G.npcs.people.filter(p => p.shown && !p.rag && p.role !== 'cop' && p.pos.distanceTo(G.jukebox) < 30).length; say('Dance Emergency', `${n} people have lost control of their legs`); score(20 * n + 40, 'DANCE PARTY', 0, true); progress('dj'); } });
  for (const h of G.hats) { const B = Batch.of(h.model, h.model === 'p_cap' ? { cap: 40, tint: true } : { cap: 40 }), i = B.add(h.model === 'p_cap' ? new THREE.Color('#d8432f') : undefined); B.set(i, M.compose(v.set(h.pos.x, h.pos.y + (h.model === 'crown' ? .14 : -.14), h.pos.z), q.setFromAxisAngle(V(0, 1, 0), h.yaw), one)); G.interact.push({ pos: h.pos, r: 1.9, label: 'Wear this', ok: () => !G.player.hat || G.player.hat.keep, use: () => { const same = G.player.hat?.model === h.model; wearHat(same ? null : h.model); emit('sound', 'pop', G.player.pos); if (!same) { G.player.wink = .8; score(60, 'NEW HAT', 0); feat('hat'); if (G.wanted > 1) { G.chaos = 0; say('A Flawless Disguise', 'Boar Control is looking for a boar WITHOUT a hat'); } } } }); }
  const hat = store.get('hat', null); if (HATY[hat]) wearHat(hat);
  on('firecannon', fire); on('leavecannon', unload);
  on('land', () => shotLands()); on('splat', () => shotLands()); on('seafall', () => shotLands());
}
function shotLands() { const P = G.player; if (!P.shot) return; const d = Math.hypot(P.pos.x - P.shot.x, P.pos.z - P.shot.z); P.shot = null; emit('shot', d); score(Math.round(d * 4), `CANNONBOAR: ${d.toFixed(0)} METRES`, 2, true); if (d >= 100) progress('cannon'); }
export function wipeToys() { wearHat(null); }
export function resetToys() { rack(); newBall(); endRace(); for (const f of snacks) f.on = true; G.partyT = 0; }
export function updateToys(dt) {
  const P = G.player, p = P.ride?.pos || P.pos; updateSnacks(); updateBowl(); updateBall(); updateRace(dt); if (P.cannon) aim(P.cannon.c, dt); if (P.shot && P.swim) shotLands();
  for (const h of G.hoops) { const a = (p.x - h.p.x) * h.n.x + (p.z - h.p.z) * h.n.z, near = Math.abs(a) < 3; if (near && h.side && Math.sign(a) !== h.side && Math.hypot(p.y + .7 - h.p.y, (p.x - h.p.x) * h.n.z - (p.z - h.p.z) * h.n.x) < 2.3 && G.t > (h.cool || 0)) { h.cool = G.t + 3; score(200, 'THROUGH THE FIRE', 3); progress('hoops'); emit('hoop'); G.fx.burst(h.p.x, h.p.y, h.p.z, 'fire', 24); G.fx.burst(h.p.x, h.p.y, h.p.z, 'star', 12); } h.side = near ? Math.sign(a) || 1 : 0; }
  for (const r of G.rings) { if (G.t < r.t) { r.m.scale.setScalar(.01); continue; } r.m.scale.setScalar(damp(r.m.scale.x, 1, 5, dt)); if (p.distanceTo(r.p) < 5) { r.t = G.t + 60; score(150, 'SKY RING', 0); progress('rings'); emit('ring', r); G.fx.burst(r.p.x, r.p.y, r.p.z, 'gold', 40); } }
  let k = -1; if (P.grounded && P.floor?.kind === 'pianokey') k = P.floor.i; if (k >= 0 && k !== keyDown) { emit('pianokey', k); score(5, 'PLINK', 0); G.fx.burst(p.x, p.y + .4, p.z, 'heart', 1); keysHit.add(k); if (keysHit.size === 8) feat('maestro'); } keyDown = k;
}
