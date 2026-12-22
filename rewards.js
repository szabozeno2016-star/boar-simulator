// Rewards: powers that unlock, records with medals, the 60 second Rampage and the bullseyes painted on the island.
import * as THREE from 'three';
import { G, on, emit, store, V, after, rand } from './core.js';
import { props, kick } from './physics.js';
import { score, state, MISSIONS, progress } from './missions.js';

/* ---- powers: one every few objectives, each with an on/off switch ---- */
export const PERKS = [
  { id: 'cart', n: 2, t: 'Rocket Trolley', d: 'Every shopping trolley now has engines. Hold Shift.' },
  { id: 'jump', n: 5, t: 'Third Jump', d: 'One more jump in mid-air. Physics has been told.' },
  { id: 'mega', n: 9, t: 'Mega Butt', d: 'Every headbutt is an unreasonable headbutt' },
  { id: 'jets', n: 13, t: 'Chilli Belly', d: 'Hold Space in the air to fly. Refills on the ground.' },
  { id: 'gold', n: 17, t: 'Golden Boar', d: 'Solid gold. All points doubled.' },
  { id: 'giant', n: 21, t: 'Giant Boar', d: 'Twice the boar. The ground will notice.' },
  { id: 'moon', n: 25, t: 'Moon Hooves', d: 'Gravity is now more of a suggestion' },
  { id: 'boom', n: 29, t: 'Explosive Butt', d: 'Headbutts go off. Stand clear of yourself.' },
];
let off = new Set(store.get('off', []));
export const has = p => state.done.size >= p.n;
G.perk = id => state.done.size >= NEED[id] && !off.has(id); const NEED = Object.fromEntries(PERKS.map(p => [p.id, p.n]));
export function togglePerk(id) { off.has(id) ? off.delete(id) : off.add(id); store.set('off', [...off]); }
export const nextPerk = () => PERKS.find(p => !has(p));

/* ---- records: m bronze, silver, gold · low: smaller is better ---- */
export const RECORDS = {
  rampage: { t: '60-second Rampage', u: ' points', m: [25000, 75000, 150000], h: 'Press the red button in town' }, race: { t: 'Pork Prix', u: ' s', low: 1, m: [32, 27, 24], h: 'Start at the arch, any vehicle' },
  cannon: { t: 'Longest cannon shot', u: ' m', m: [130, 160, 200], h: 'Three cannons are hidden on the map' }, bounce: { t: 'Trampoline flips in a row', u: '', m: [5, 12, 25], h: 'Press Space for a flip on every bounce' },
  rings: { t: 'All ten sky rings', u: ' s', low: 1, m: [90, 70, 55], h: 'Take the plane from the airstrip' }, bomb: { t: 'Melon bullseyes in one flight', u: '', m: [1, 3, 5], h: 'Click to drop, aim for the red rings' },
  dive: { t: 'Best bullseye dive', u: ' m drop', m: [15, 40, 80], h: 'Fall onto a bullseye' }, glide: { t: 'Chicken glide', u: ' m', m: [60, 120, 200], h: 'Lick a hen, jump off something' },
  stunt: { t: 'Longest car jump', u: ' s', m: [1.2, 2, 3], h: 'Ramps are orange on the map' }, combo: { t: 'Biggest combo', u: ' hits', m: [50, 120, 250], h: 'Keep hitting things' },
};
const best = store.get('records', {}), TIER = ['', 'Bronze', 'Silver', 'Gold'];
export const tier = (id, v = best[id]) => v === undefined ? 0 : RECORDS[id].m.filter(x => RECORDS[id].low ? v <= x : v >= x).length;
export const bestOf = id => best[id];
/** Offer a result. Pays out when it earns a better medal than before. */
export function record(id, v) {
  const R = RECORDS[id], old = best[id]; v = +v.toFixed(R.u === ' s' ? 1 : 0); if (old !== undefined && (R.low ? v >= old : v <= old)) return false; const t0 = tier(id), t1 = tier(id, v); best[id] = v; store.set('records', best);
  if (t1 > t0) { emit('medal', R.t, t1); emit('toast', `${TIER[t1]} medal`, `${R.t}: ${v.toLocaleString('en')}${R.u}`, 'm' + t1); score([0, 300, 700, 1500][t1], `${TIER[t1].toUpperCase()} MEDAL`, 0, true); G.party = true; } else if (t0) emit('toast', 'New best', `${R.t}: ${v.toLocaleString('en')}${R.u}`, 'm' + t1);
  return true;
}
export function resetRewards() { stop(); lap.clear(); }
export function wipeRewards() { off = new Set(); for (const k in best) delete best[k]; }

/* ---- Rampage: one minute, one town, no manners ---- */
const RED = V(6.5, 0, -7.2); let ramp = 0, from = 0;
function start() { ramp = 60; from = G.score; G.rampaging = true; G.restock(0, 0, 62); G.player.coffee = Math.max(G.player.coffee, 12); emit('rampage', 'start'); emit('event', 'Rampage!', 'One minute. Break everything. Go!'); }
function stop() { ramp = 0; G.rampaging = false; }
function updateRampage(dt) {
  if (!ramp) return; const a = Math.ceil(ramp); ramp -= dt; if (Math.ceil(ramp) !== a && ramp < 5 && ramp > 0) emit('rampage', 'tick', Math.ceil(ramp)); if (ramp > 0) return;
  const pts = G.score - from; stop(); emit('rampage', 'done', pts); record('rampage', pts); if (pts >= 40000) progress('rampage'); const R = RECORDS.rampage.m, t = R.find(x => x > pts); emit('event', `Rampage Over: ${Math.round(pts).toLocaleString('en')}`, t ? `${(t - Math.round(pts)).toLocaleString('en')} more for ${TIER[R.indexOf(t) + 1].toLowerCase()}. The button is still there.` : 'The town has asked you to stop'); G.fx.burst(G.player.pos.x, G.player.pos.y + 1.5, G.player.pos.z, 'confetti', 70);
}
/* ---- ring lap ---- */
const lap = new Set(); let lapT = 0;
function ring(r) { if (!G.player.ride?.fly) return; if (!lap.size) lapT = G.t; lap.add(r); if (lap.size === G.rings.length) { record('rings', G.t - lapT); emit('event', 'All Ten Rings', `${(G.t - lapT).toFixed(1)} seconds`); lap.clear(); for (const q of G.rings) q.t = 0; } }

/** The big clock at the top of the screen, whichever thing is being timed. */
export const clock = () => ramp ? `${Math.ceil(ramp)}  ·  ${Math.round(G.score - from).toLocaleString('en')}` : lap.size ? `Ring ${lap.size} / ${G.rings.length}  ·  ${(G.t - lapT).toFixed(1)}` : '';

/* ---- bullseyes ---- */
const SPOTS = [[0, 0], [81, 94], [72, -58], [-78, 78], [126, -16], [118, 104], [-70, 4], [28, 72]], R = 4.6;
function paint(x, z) {                                                   // three rings draped over the ground
  const g = new THREE.BufferGeometry(), p = [], c = [], N = 40, cols = ['#d8332b', '#fff4dc', '#d8332b', '#fff4dc'].map(k => new THREE.Color(k)); const at = (r, i) => { const a = i / N * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; p.push(X, G.ground(X, Z) + .07, Z); };
  for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) { const a = R * k / 4, b = R * (k + 1) / 4; at(a, i); at(a, i + 1); at(b, i); at(a, i + 1); at(b, i + 1); at(b, i); for (let j = 0; j < 6; j++) c.push(cols[k].r, cols[k].g, cols[k].b); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; G.scene.add(m);
}
/** Something landed at x, z. Returns the points if it was on a target. */
function hit(x, y, z) { for (const s of SPOTS) { const d = Math.hypot(x - s[0], z - s[1]); if (d < R && Math.abs(y - G.ground(x, z)) < 2.5) { const pts = d < R / 4 ? 800 : d < R / 2 ? 400 : 200; emit('bullseye', pts); G.fx.burst(x, y + .5, z, 'star', 24); return pts; } } return 0; }

export function initRewards() {
  for (const s of SPOTS) paint(...s); G.targets = SPOTS; const y = G.ground(RED.x, RED.z); RED.y = y; G.redButton = RED;
  G.interact.push({ pos: RED, r: 3.6, label: 'Press the red button', ok: () => !ramp && !G.player.ride, use: start });
  on('mission', () => { const p = PERKS.find(p => p.n === state.done.size); if (p) after(2.2, () => { off.delete(p.id); emit('unlock', p.t); emit('toast', 'New power: ' + p.t, p.d, 'pw'); G.fx.burst(G.player.pos.x, G.player.pos.y + 1, G.player.pos.z, 'gold', 60); }); });
  on('step', stomp); on('ring', ring); on('ride', (r, inn) => { if (!inn) lap.clear(); if (inn) r.hits = 0; }); on('comboend', n => record('combo', n)); on('ridelanded', (r, a) => record('stunt', a)); on('shot', d => record('cannon', d)); on('bounceend', n => record('bounce', n)); on('glideend', m => record('glide', m));
  const dive = h => { const P = G.player; if (h < 3) return; const pts = hit(P.pos.x, P.pos.y, P.pos.z); if (pts) { score(pts, `BULLSEYE FROM ${h.toFixed(0)} M`, 2); progress('bullseye'); record('dive', h); } }; on('land', (a, h) => dive(h)); on('splat', (v, h) => dive(h || 0));
  on('smash', (p, by, t) => { if (!p.bomb) return; const pts = hit(t.x, t.y, t.z), q = G.player.ride; if (pts) { score(pts, 'FRUIT ON TARGET', 2); if (q) record('bomb', q.hits = (q.hits || 0) + 1); } });
}
/** Giant hooves: every step rattles whatever is standing nearby. */
function stomp() { const P = G.player; if (!(P.size > 1.6) || P.speed < 3 || !P.grounded) return; G.shake(.13); for (const p of props) { if (p.fixed || p.def.m > 500) continue; const t = p.body.translation(); if (Math.abs(t.y - P.pos.y) < 3 && (t.x - P.pos.x) ** 2 + (t.z - P.pos.z) ** 2 < 22) kick(p.body, 0, rand(1.6, 3.2), 0, 2.5); } }
export function updateRewards(dt) { updateRampage(dt); if (lap.size && G.t - lapT > 150) lap.clear(); }
