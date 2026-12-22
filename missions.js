// Score, combos, chaos, wanted level, objectives and achievements. Listens to the event bus; never touches physics directly.
import * as THREE from 'three';
import { G, rand, pick, clamp, on, emit, store, after, V } from './core.js';
import { props, vec } from './physics.js';

/* each objective: n goal count · at where the arrow points · hint shown under the title */
export const MISSIONS = [
  { id: 'escape', t: 'Bacon Break', d: 'Escape from the farm', n: 1, pts: 500, at: () => V(77, 5, 0) },
  { id: 'farmer', t: 'Ruin the Farmer\'s Afternoon', d: 'Smash or topple 10 farm things', n: 10, pts: 800, at: () => V(110, 5, -10) },
  { id: 'cans', t: 'Bin There, Rammed That', d: 'Knock over 10 bins', n: 10, pts: 800, at: () => nearest(p => p.type === 'trashcan' && !p.down) },
  { id: 'cart', t: 'Trolley Dolly', d: 'Send a shopping cart flying 14 metres', n: 1, pts: 700, at: () => nearest(p => p.type === 'cart') },
  { id: 'chain', t: 'Domino Theory', d: 'Cause a chain reaction with 5 objects', n: 5, pts: 900, best: true },
  { id: 'cones', t: 'Cone With the Wind', d: 'Knock over every traffic cone', n: 12, pts: 900, at: () => nearest(p => p.type === 'cone' && !p.down) },
  { id: 'china', t: 'Boar in a China Shop', d: 'Break 25 very expensive things', n: 25, pts: 1200, at: () => V(-22, 5, -14) },
  { id: 'roof', t: 'Up on the Hoof', d: 'Launch yourself onto a rooftop', n: 1, pts: 900, at: () => V(30, 5, -23.5) },
  { id: 'statue', t: 'Never Say Never Rammed', d: 'Headbutt the mayor\'s statue', n: 1, pts: 600, at: () => V(-11.6, 5, -10) },
  { id: 'lick', t: 'Tongue Tied', d: 'Lick a person and drag them 20 metres', n: 1, pts: 900 },
  { id: 'boom', t: 'Pressure Cooker', d: 'Set off 4 gas bottles', n: 4, pts: 900, at: () => nearest(p => p.type === 'propane') },
  { id: 'posse', t: 'Pig Posse', d: 'Lick 3 pigs and they will follow you anywhere', n: 3, pts: 700, at: () => { const a = G.npcs.animals.find(a => a.type === 'pig' && !a.pal); return a && a.pos; } },
  { id: 'peak', t: 'Peak Pork', d: 'Reach the top of Mount Hamhock', n: 1, pts: 1200, at: () => G.peak },
  { id: 'air', t: 'When Boars Fly', d: 'Stay in the air for 5 seconds', n: 1, pts: 1300, at: () => G.peak },
  { id: 'swim', t: 'Hamphibious', d: 'Swim to the island in Lake Snout', n: 1, pts: 800, at: () => V(34, 5, 116) },
  { id: 'cult', t: 'You Are the Chosen One', d: 'Someone in the forest believes in you', n: 1, pts: 1000, at: () => G.totem },
  { id: 'hall', t: 'Definitely Not a Secret', d: 'Find the room under the forest', n: 1, pts: 1500, at: () => V(-126, 5, -13) },
  { id: 'wanted', t: 'Public Enemy Number Ham', d: 'Reach 5 tusks: most wanted boar in town', n: 5, pts: 2000, best: true },
  { id: 'drive', t: 'Unlicensed', d: 'Drive anything for 400 metres', n: 400, pts: 700, at: () => nearest(p => p.def.ride && p.type !== 'cart') },
  { id: 'shops', t: 'Retail Therapy', d: 'Visit all 5 shops', n: 5, pts: 800, at: () => { const s = G.shops.find(s => !s.seen); return s && V(s.x, 5, s.z); } },
  { id: 'eat', t: 'All You Can Eat', d: 'Eat 12 snacks: buns, coffee, chillies', n: 12, pts: 800, at: () => V(20.6, 5, -14) },
  { id: 'race', t: 'Pork Prix Champion', d: 'Finish the race in under 24 seconds', n: 1, pts: 1500, at: () => V(50, 5, 0) },
  { id: 'hoops', t: 'Through Fire and Flames', d: 'Go through 4 flaming hoops. Bring a car, or a double jump', n: 4, pts: 1200, at: () => { const h = [...G.hoops].sort((a, b) => a.p.distanceToSquared(G.player.pos) - b.p.distanceToSquared(G.player.pos)).find(h => G.t > (h.cool || 0)); return h && h.p; } },
  { id: 'rampage', t: 'Sixty Seconds of Ham', d: 'Score 40,000 points in one Rampage', n: 1, pts: 1500, at: () => G.redButton },
  { id: 'bullseye', t: 'Precision Pork', d: 'Fall onto a bullseye', n: 1, pts: 900, at: () => { const p = G.player.pos, t = [...G.targets].sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z))[0]; return V(t[0], 5, t[1]); } },
  { id: 'strike', t: 'Boar-ling Champion', d: 'Knock down all 10 pins in one go', n: 1, pts: 900, at: () => V(70, 5, 62) },
  { id: 'goal', t: 'Hogball Legend', d: 'Score 3 goals', n: 3, pts: 900, at: () => G.pitch },
  { id: 'cannon', t: 'Ham Shot', d: 'Fly 100 metres from a cannon', n: 1, pts: 1200, at: () => G.cannons[0].pos },
  { id: 'rings', t: 'Pigs Might Fly', d: 'Fly through 5 sky rings', n: 5, pts: 1800, at: () => G.player.ride?.fly ? [...G.rings].filter(r => G.t > r.t).sort((a, b) => a.p.distanceToSquared(G.player.pos) - b.p.distanceToSquared(G.player.pos))[0]?.p : V(72, 5, -13) },
  { id: 'glide', t: 'Fowl Flight', d: 'Lick a chicken, jump off something high, glide 60 metres', n: 1, pts: 1200, at: () => { const a = G.npcs.animals.find(a => a.type === 'hen'); return a && a.pos; } },
  { id: 'dj', t: 'Dance Emergency', d: 'Kick the jukebox in Café Oink', n: 1, pts: 500, at: () => G.jukebox },
  { id: 'truffle', t: 'Truffle Shuffle', d: 'Find all 10 golden truffles', n: 10, pts: 3000 },
];
/* achievements: hidden until earned */
export const FEATS = {
  sneeze: ['Bless You', 'Defeated by your own nose'], car: ['Right of Way', 'Lost an argument with a hatchback'], mill: ['Free-Range', 'Used the windmill as an airline'], idle: ['Productivity Expert', 'Did nothing. It went badly.'], orbit: ['Swine-nik', 'Climbed above 90 metres'], loo: ['Occupied!', 'Interrupted someone\'s quiet time'], sea: ['Return to Sender', 'The ocean declined your visit'], gravy: ['Sauce Boss', 'Survived the gravy'], bale: ['Hay Fever', 'Flattened by the giant bale'], hat: ['Fashion Week', 'Wore municipal property'], jack: ['Grand Theft Hog', 'Evicted a commuter'], mega: ['Chosen Snout', 'Received unreasonable power'], tangle: ['Party Animal', 'Became the decorations'], fountain: ['Spa Day', 'Bathed in public'], tramp: ['Bounce Pass', 'Ten bounces in a row'], net: ['Catch of the Day', 'Got netted by Boar Control'], flip: ['Pork Flip', 'Three flips in one jump'], mayor: ['Civil Disobedience', 'Rammed the actual mayor'], tree: ['Deforestation Lite', 'Felled an entire tree with your face'], watcher: ['Being Watched', 'Caught the hooded stranger'], sign: ['Read the Signs', 'Rammed a sign warning about you'], hen: ['Fowl Play', 'Upset 10 chickens'], boulder: ['Rolling Stone', 'Introduced a boulder to gravity'], snack: ['Second Breakfast', 'Ate six things without chewing'], maestro: ['Hamadeus', 'Played every key with your feet'], stick: ['Nailed It', 'Stuck a landing nobody asked for'], shield: ['No Seatbelt', 'Left through the windscreen'], plane: ['Any Landing You Walk Away From', 'Returned the plane in pieces'], bomb: ['Fruit From Above', 'Delivered a melon at altitude'], end: ['Boar of the Year', 'Finished every objective'],
};
const S = { p: {}, done: new Set(), feats: new Set(), cur: 0 };
let combo = 0, comboT = 0, comboPts = 0;
G.score = 0; G.chaos = 0; G.wanted = 0;
const nearest = f => { let b = null, m = 1e9; const P = G.player.pos; for (const p of props) if (f(p)) { const t = p.body.translation(), d = (t.x - P.x) ** 2 + (t.z - P.z) ** 2; if (d < m) { m = d; b = t; } } return b; };

/** flat: rewards and accidents. They pay as written and never feed the combo. */
export function score(pts, label, chaos = pts / 22, flat) {
  if (G.perk('gold')) pts *= 2; if (flat) { G.score += pts; G.chaos = clamp(G.chaos + chaos * .72, 0, 100); return emit('feed', label, pts, 1); }
  comboT = 3.2; combo++; const m = 1 + Math.min(9, Math.floor(combo / 4)), got = Math.round(pts * m / 5) * 5; G.score += got; comboPts += got; G.combo = { n: combo, m, pts: comboPts, t: comboT }; G.chaos = clamp(G.chaos + chaos * .72, 0, 100); emit('feed', label, got, m);
  if (G.score > store.get('best', 0)) store.set('best', G.score);
}
export function progress(id, v = 1, set) {
  const M = MISSIONS.find(m => m.id === id); if (!M || S.done.has(id)) return; const old = S.p[id] || 0, nv = set ? Math.max(old, v) : old + v; if (nv === old) return; S.p[id] = Math.min(nv, M.n);
  if (S.p[id] >= M.n) { S.done.add(id); store.set('done', [...S.done]); score(M.pts, M.t.toUpperCase(), 0, true); emit('mission', M); G.party = true; after(.8, () => { if (S.done.has(MISSIONS[S.cur].id)) { S.pin = false; S.cur = closest(); } emit('objective'); }); if (S.done.size === MISSIONS.length) after(3, () => { feat('end'); emit('finale'); }); }
  else emit('objective');
}
/** The nearest unfinished objective that has somewhere to go, easier ones first. */
function closest() { const p = G.player.pos; let b = -1, d = 1e9; MISSIONS.forEach((m, i) => { if (S.done.has(m.id)) return; const t = m.at?.(), e = (t ? Math.hypot(t.x - p.x, t.z - p.z) : 5e3) + i * 4; if (e < d) { d = e; b = i; } }); return b < 0 ? 0 : b; }
export function feat(id) { if (S.feats.has(id)) return; S.feats.add(id); store.set('feats', [...S.feats]); emit('achievement', ...FEATS[id]); G.score += 250; }
export const state = S, current = () => { const m = MISSIONS[S.cur] || MISSIONS[0]; return { ...m, p: S.p[m.id] || 0, done: S.done.has(m.id), left: MISSIONS.length - S.done.size }; };
export function cycle(d = 1) { for (let i = 0; i < MISSIONS.length; i++) { S.cur = (S.cur + d + MISSIONS.length) % MISSIONS.length; if (!S.done.has(MISSIONS[S.cur].id)) break; } S.pin = true; emit('objective'); }
export function choose(id) { S.cur = MISSIONS.findIndex(m => m.id === id); S.pin = true; emit('objective'); }
export function loadProgress() { S.done = new Set(store.get('done', []).filter(d => MISSIONS.some(m => m.id === d))); S.feats = new Set(store.get('feats', []).filter(f => FEATS[f])); for (const d of S.done) S.p[d] = MISSIONS.find(m => m.id === d).n; const i = MISSIONS.findIndex(m => !S.done.has(m.id)); S.cur = Math.max(0, i); }
export function wipe() { S.pin = false; S.done.clear(); S.feats.clear(); S.p = {}; S.cur = 0; }

const isFarm = p => p.home[0] > 81 && p.home[0] < 143 && p.home[2] > -39 && p.home[2] < 35, U = s => s.toUpperCase();
export function initMissions() {
  let streak = 0, flips = 0, tramp = null, hens = 0; const endFlips = () => { if (flips > 2) emit('bounceend', flips); flips = 0; }, endBounce = () => { endFlips(); streak = 0; tramp = null; };
  beam = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 1, 20, 1, true).translate(0, .5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color('#f6c21c') }, uA: { value: 0 } }, vertexShader: 'varying vec2 u; varying float e; void main(){ u = uv; e = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; varying float e; uniform vec3 uC; uniform float uA; void main(){ gl_FragColor = vec4(uC, uA * e * e * pow(1. - u.y, 1.6)); }' })); beam.renderOrder = 5; beam.frustumCulled = false; beam.visible = false; G.scene.add(beam);
  const W = { bin: 'BIN BASHED', cone: 'CONE DETHRONED' };
  on('topple', (p, boar) => { if (!boar) return; score(p.def.pts, W[p.def.n] || U(p.def.n) + ' DOWN'); if (p.type === 'trashcan') progress('cans'); if (p.type === 'cone') progress('cones'); if (p.type === 'sign_boar') feat('sign'); if (isFarm(p)) progress('farmer'); if (p.type === 'loo') feat('loo'); });
  on('smash', (p, by) => { if (by !== 'boar') return; score(p.def.pts, U(p.def.n) + ' DESTROYED'); if (p.def.china) progress('china'); if (isFarm(p)) progress('farmer'); if (p.type === 'cone') progress('cones'); if (p.type === 'loo') feat('loo'); });
  on('butt', p => { if (p.type === 'cart') p.launched = [...Object.values(p.body.translation())]; if (p.type === 'boulder') feat('boulder'); if (p.def && !p.def.stand && !p.def.b) score(p.def.pts, U(p.def.n) + ' RELOCATED'); }); on('ram', (p, s) => { if (p.type === 'cart') p.launched ||= [...Object.values(p.body.translation())]; });
  on('chain', n => { if (n >= 2) score(10 * n, `CHAIN ×${n}`, 1.2); progress('chain', n, true); }); on('propane', () => { score(100, 'PRESSURE RELEASED', 9); progress('boom'); }); on('npchit', (n, s, boar, src) => { if (!boar) return; if (src?.bomb) { score(150, 'DIRECT FRUIT', 4); feat('bomb'); } score(60, n.role === 'cop' ? 'ASSAULTED AN OFFICER' : pick(['PEDESTRIAN PUNTED', 'BYSTANDER BOWLED', 'HUMAN TILTED', 'CITIZEN AIRBORNE']), 6); if (n.mayor) feat('mayor'); if (n.role === 'farmer') progress('farmer', 2); }); on('trip', () => score(30, 'TRIPPED FROM PURE FEAR', 2)); on('scared', () => score(10, 'SPOOKED', .8));
  on('animalhit', (a, boar) => { if (!boar) return; score(35, { hen: 'CHICKEN YEETED', pig: 'FRIENDLY FIRE', cow: 'COW TIPPED', sheep: 'WOOL BE BACK' }[a.type], 2); if (a.type === 'hen' && ++hens === 10) feat('hen'); if (isFarm({ home: [a.home.x, 0, a.home.z] })) progress('farmer'); }); on('bonk', u => { score(10, 'BONK', .5); if (u?.kind === 'statue') { progress('statue'); score(150, 'RAMMED THE MAYOR(\'S STATUE)', 10); } });
  on('land', (a, h, d, f, k) => { if (a > 5) progress('air'); if (k === 'tramp') return; if (a > 1.1) score(Math.round(a * 30 + h * 6), a > 3 ? 'FREQUENT FLYER' : 'AIRTIME', .6); if (d > 25 && !G.player.shot) score(Math.round(d * 4), `LONG JUMP ${d.toFixed(0)} M`, 2); if (f > 0) score(40 * f, f > 1 ? `${f}× PORK FLIP` : 'PORK FLIP', .5); if (f >= 3) feat('flip'); const u = G.player.floor || G.landed; }); on('bounce', (k, b, n, f) => { if (b !== tramp) endBounce(); tramp = b; streak++; if (f) flips += f; else endFlips(); score(flips ? 25 * flips : 10, flips ? `FLIP ×${flips}` : 'BOING', .2, true); if (streak >= 10) feat('tramp'); }); on('step', endBounce); on('ride', endBounce); on('splat', endBounce);
  on('launched', (why) => { score(45, { car: 'HIT AND RUN', mill: 'WINDMILLED', sneeze: 'SNEEZE PROPULSION', explosion: 'RAPID UNSCHEDULED FLIGHT', wall: 'WALL SAID NO', sea: 'OCEAN REFUND', gravy: 'HOT HOT HOT', bale: 'BALED OUT', seesaw: 'SEE. SAW.', control: 'RUN OVER BY THE LAW', net: 'NETTED' }[why] || 'LAUNCHED', 2, true); const f = { car: 'car', mill: 'mill', sneeze: 'sneeze', sea: 'sea', bale: 'bale' }[why]; if (f) feat(f); }); on('licked', o => score(15, o.kind === 'npc' ? 'LICKED A STRANGER' : o.kind === 'animal' ? 'LICKED LIVESTOCK' : 'LICKED ' + U(o.def.n), 1)); on('dragged', o => { if (o.kind === 'npc') progress('lick'); score(120, 'TAKEN FOR A WALK', 5); });
  on('carjack', () => { score(200, 'COMMUTER EJECTED', 12); feat('jack'); }); on('pigpal', () => { score(50, 'PIG RECRUITED', 0); progress('posse'); }); on('tangled', () => { score(40, 'FESTIVELY TANGLED', 1); feat('tangle'); }); on('felled', () => { score(150, 'TIMBERRR', 6); feat('tree'); }); on('netted', () => feat('net')); on('stalker', () => { score(200, 'STRANGER SPOTTED', 0); feat('watcher'); }); on('score', score); on('hat', () => { score(80, 'NEW HAT', 0); feat('hat'); }); on('seesaw', () => score(40, 'SEE. SAW.', 1));
  on('hall', () => progress('hall')); on('stuck', () => { score(150, 'STUCK THE LANDING', 0); feat('stick'); }); on('splat', v => { if (v > 9) score(Math.round(v * 4), v > 22 ? 'TERMINAL HAM' : 'BELLY FLOP', 1, true); }); on('wallsplat', () => score(25, 'FACE PLANT', 1, true)); on('hotfoot', () => score(5, 'HOT HOOVES', 0, true)); on('ridelanded', (r, a, spin) => { score(Math.round(a * 60), 'VEHICULAR AIRTIME', 1); if (spin > 5.2) score(300, 'CAR FLIP', 2); }); on('crash', (r, v) => score(Math.round(v * 3), v > 20 ? 'TOTAL WRITE-OFF' : 'FENDER BENDER', 2)); on('windscreen', () => feat('shield')); on('planecrash', () => feat('plane')); on('trafficcrash', () => score(200, 'TRAFFIC INCIDENT', 8)); on('jacked', () => { score(200, 'CAR BORROWED', 9); feat('jack'); }); on('glided', () => { progress('glide'); score(200, 'FOWL FLIGHT', 0); });
  on('ridetree', (t, r, s) => { if (s > 15) G.trees.fell(t, { x: r.pv.x / s, z: r.pv.z / s }); else G.trees.shake(t, .8); }); on('glug', () => score(60, 'CAR DROWNED', 3)); on('takeoff', () => score(100, 'CLEARED FOR TAKE-OFF', 0)); on('truffle', n => { score(200, `GOLDEN TRUFFLE ${n}/10`, 0, true); progress('truffle', n, true); });
}
let regT = 0, roofT = 0, lastWant = 0, beam;
/** A column of light over whatever is being followed. */
export function shine(t, mine) { const p = G.player.pos, d = t ? Math.hypot(t.x - p.x, t.z - p.z) : 0; beam.visible = !!t && d > 9 && !G.underground; if (!beam.visible) return; const g = Math.max(G.ground(t.x, t.z), G.waterAt(t.x, t.z, 1)), w = clamp(d / 60, 1, 3.2); beam.position.set(t.x, g, t.z); beam.scale.set(w, 75, w); beam.material.uniforms.uC.value.set(mine ? '#f6c21c' : '#ff8f86'); beam.material.uniforms.uA.value = clamp((d - 9) / 20, 0, 1) * (.5 + Math.sin(G.t * 2.5) * .08); }
export function updateMissions(dt) {
  comboT -= dt; if (comboT <= 0 && combo) { emit('comboend', combo); if (combo >= 8) emit('combo', combo, comboPts); combo = comboPts = 0; G.combo = null; } else if (G.combo) G.combo.t = comboT;
  const P = G.player, p = P.pos; G.chaos = Math.max(0, G.chaos - dt * (G.chaos > 60 ? .85 : .6)); const w = G.chaos >= 96 ? 5 : Math.floor(G.chaos / 20); G.wanted = w; if (w !== lastWant) { if (w > lastWant) emit('wanted', w); lastWant = w; G.npcs.police(w < 2 ? 0 : [0, 0, 1, 2, 4, 6][w]); } progress('wanted', w, true);
  if (!S.done.has('escape') && G.moved && (p.x < 80 || p.x > 144 || p.z < -40 || p.z > 36) && p.y > -20) progress('escape');
  if (P.grounded && P.floor?.kind === 'roof' && p.y > G.ground(p.x, p.z) + 1.8) { roofT += dt; if (roofT > .25 && !G.roofed) { G.roofed = true; score(120, 'ON TOP OF ' + U(P.floor.n), 2); progress('roof'); } } else if (P.grounded) { roofT = 0; G.roofed = false; }
  if (P.grounded && P.floor?.kind === 'fountain' && Math.hypot(p.x + 92, p.z - 60) < 2.4) feat('fountain'); if (p.y < 25) G.posted = false; if (p.distanceTo(G.peak) < 9 && !G.posted) progress('peak'); if (Math.hypot(p.x - 34, p.z - 116) < 5.5 && P.grounded && p.y > 3.4) progress('swim'); if (p.y > 90) feat('orbit');
  if (p.distanceTo(G.totem) < 7) { G.worship = (G.worship || 0) + dt; if (G.worship > 1.6) { progress('cult'); if (!P.mega && G.t > (G.blessed || 0)) { G.blessed = G.t + 60; P.mega = 25; feat('mega'); emit('blessed'); } } } else G.worship = 0;
  for (const c of props) if (c.type === 'cart' && c.launched) { const t = c.body.translation(), d = Math.hypot(t.x - c.launched[0], t.z - c.launched[2]); if (d > 14) { progress('cart'); score(100, `TROLLEY: ${d.toFixed(0)} METRES`, 3); c.launched = null; } else if (c.body.isSleeping()) c.launched = null; }
  if (P.ride && !P.ride.fly) { const m = P.ride.dist - (P.ride.told2 || 0); if (m > 5) { progress('drive', Math.round(m)); P.ride.told2 = P.ride.dist; } }
  const shop = G.inShop = G.shops.find(s => Math.abs(p.x - s.x) < s.hx - .2 && Math.abs(p.z - s.z) < s.hz - .2 && p.y < 8); if (shop && !shop.seen) { shop.seen = true; progress('shops'); score(50, 'NOW SHOPPING: ' + shop.n.toUpperCase(), 0); }
  const r = shop ? shop.n : G.region(p.x, p.z, p.y); if (r !== G.reg && (regT += dt) > .7) { G.reg = r; regT = 0; emit('region', r); } else if (r === G.reg) regT = 0;
}
