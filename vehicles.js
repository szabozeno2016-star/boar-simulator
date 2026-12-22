// Everything the boar should not be allowed to drive: cars, van, tractor, trolley, boat and plane.
import * as THREE from 'three';
import { G, rand, clamp, lerp, damp, angDiff, V, emit, on, after } from './core.js';
import { Batch } from './models.js';
import { RAPIER, addProp, removeProp, props, cast, vec, explode, kick } from './physics.js';

/* m mass · top speed (m/s) · acc · turn rate · grip sideways hold · seat where the boar stands · cam distance · w wheels [model, radius, half track, front z, rear z] */
export const SPEC = {
  car: { model: 'ride_car', n: 'Drive the car', m: 900, top: 27, acc: 15, turn: 2.5, grip: 5.2, seat: [0, .62, .1], cam: 8, w: ['w_car', .34, .78, 1.25, -1.25], box: [[.86, .42, 2.0], [0, .78, 0]] },
  pickup: { model: 'ride_pickup', n: 'Borrow the pickup', m: 1100, top: 25, acc: 14, turn: 2.2, grip: 4.6, seat: [0, .85, .1], cam: 9, w: ['w_pickup', .42, .82, 1.45, -1.4], box: [[.9, .45, 2.3], [0, .95, 0]] },
  van: { model: 'ride_van', n: 'Steal the ice-cream van', m: 1200, top: 23, acc: 11, turn: 2.1, grip: 4, seat: [0, 1.5, 1.15], cam: 10, w: ['w_van', .36, .8, 1.35, -1.4], box: [[.94, .78, 2.15], [0, 1.25, 0]] },
  control: { model: 'ride_control', n: 'Commandeer the Boar Control van', m: 1300, top: 28, acc: 19, turn: 2.8, grip: 5.6, seat: [0, 1.5, 1.15], cam: 10, w: ['w_pickup', .36, .8, 1.35, -1.4], box: [[.94, .78, 2.15], [0, 1.25, 0]] },
  tractor: { model: 'ride_tractor', n: 'Take the tractor', m: 1900, top: 14, acc: 10, turn: 1.9, grip: 8, seat: [0, .95, -.55], cam: 9, w: ['w_front', .45, .6, 1.35, -.85, 'w_rear', .8, .78], box: [[.55, .5, 1.5], [0, 1.1, .1]] },
  cart: { model: 'cart', n: 'Ride the trolley', m: 60, top: 17, acc: 9, turn: 3.2, grip: 1.3, seat: [0, .55, -.05], cam: 6, box: [[.3, .38, .48], [0, .62, 0]], pts: .2 },
  boat: { model: 'boat', n: 'Captain the boat', m: 260, top: 17, acc: 7, turn: 1.7, grip: 1.6, seat: [0, .3, -.4], cam: 8, water: 1, box: [[.6, .28, 1.45], [0, .32, 0]] },
  plane: { model: 'ride_plane', n: 'Fly the plane', m: 700, top: 27, acc: 9, turn: 1.25, grip: 4, seat: [0, 1.12, .15], cam: 12, air: 1, w: ['w_car', .32, .85, 1.35, 1.35], box: [[.5, .55, 2.6], [0, 1.4, -.2]] },
};
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e0 = new THREE.Euler(0, 0, 0, 'YXZ'), M = new THREE.Matrix4(), one = V(1, 1, 1), up = V(), fw = V(), rt = V(), v0 = V(), v1 = V(), w0 = V();

export class Ride {
  constructor(type, t, q, color, entry, vel) {
    const S = this.spec = SPEC[type]; Object.assign(this, { kind: 'ride', type, color, entry, pv: vec(0, 0, 0), steer: 0, hop: 0, flipT: 0, air: 0, fly: 0, dunk: 0, dist: 0, spin: 0, q: new THREE.Quaternion(q.x, q.y, q.z, q.w), pos: V(t.x, t.y, t.z), speed: 0, contacts: 0, wy: [0, 0, 0, 0], age: 0 });
    const b = this.body = G.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.x, t.y + .12, t.z).setRotation(q).setLinearDamping(.04).setAngularDamping(1).setCcdEnabled(true).setCanSleep(false)); b.userData = this; if (vel) b.setLinvel(vel, true);
    const [h, c] = S.box; G.world.createCollider(RAPIER.ColliderDesc.roundCuboid(h[0] - .08, h[1] - .08, h[2] - .08, .08).setTranslation(...c).setMass(S.m).setFriction(.25).setRestitution(.2).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), b);
    const tint = ['car', 'pickup'].includes(type); this.batch = Batch.of(S.model, { tint, cap: 6 }); this.i = this.batch.add(color); this.wh = [];
    if (S.w) { const [m, r, tr, zf, zr, m2, r2, tr2] = S.w; for (const [z, k] of [[zf, 0], [zr, 1]]) for (const x of [1, -1]) { if (S.air && k) continue; const b2 = Batch.of(k && m2 || m, { cap: 12 }); this.wh.push({ b: b2, i: b2.add(), x: x * (k && tr2 || tr), z, r: k && r2 || r, front: !k }); } }
    this.pts = S.air ? [[.85, 1.35], [-.85, 1.35], [0, -2.9]] : S.w ? this.wh.map(w => [w.x, w.z]) : [[.24, .4], [-.24, .4], [.24, -.4], [-.24, -.4]]; if (S.air) { this.prop = Batch.of('propeller', { cap: 4 }); this.pi = this.prop.add(); }
  }
  axes() { const r = this.body.rotation(); this.q.set(r.x, r.y, r.z, r.w); up.set(0, 1, 0).applyQuaternion(this.q); fw.set(0, 0, 1).applyQuaternion(this.q); rt.set(1, 0, 0).applyQuaternion(this.q); }
  control(dt) {
    const S = this.spec, b = this.body, I = this.ai ? think(this, dt) : G.player.input, t = b.translation(), v = b.linvel(), m = b.mass(), f = I.f, turbo = I.run; this.age += dt; this.axes(); this.steer = damp(this.steer, -I.r, 7, dt); this.throttle = f; this.boost = turbo && f > 0; const lvl = G.waterAt(t.x, t.z, t.y);
    if (S.air && (this.fly || (this.contacts > 1 && this.speed > 15 && f > 0))) return this.pilot(dt, f, turbo, t, v);
    // springy legs: one ray per wheel
    let n = 0, ny = 0; const L = 1.0, afloat = S.water && t.y < lvl + .12 && G.ground(t.x, t.z) < lvl - .12; if (!G.underground && t.y < G.ground(t.x, t.z) - .8 && t.y > -40) b.setTranslation(vec(t.x, G.ground(t.x, t.z) + .4, t.z), true);
    if (afloat) { n = 4; const d = lvl - .24 - t.y + Math.sin(G.t * 1.7 + t.x * .2) * .05; b.applyImpulse(vec(0, (d * 34 - v.y * 5 - G.gravity) * m * dt, 0), true); q1.setFromUnitVectors(up, v0.set(Math.sin(G.t * 1.3) * .04, 1, Math.cos(G.t * 1.1) * .04).normalize()); w0.set(q1.x, q1.y, q1.z).multiplyScalar(16); const w = b.angvel(); b.setAngvel(vec(damp(w.x, w0.x, 5, dt), w.y, damp(w.z, w0.z, 5, dt)), true); }
    else this.pts.forEach(([x, z], i) => { v0.set(x, .78, z).applyQuaternion(this.q); const ox = t.x + v0.x, oy = t.y + v0.y, oz = t.z + v0.z, h = cast(ox, oy, oz, -up.x, -up.y, -up.z, L + .1, b, c => { const u = c.parent()?.userData; return !(u?.kind === 'prop' && u.def.m < 200) && u?.kind !== 'limb' && u?.kind !== 'npc' && u?.kind !== 'animal' && u?.kind !== 'debris'; }); if (h && h.d < L + .1) { this.wy[i] = .78 - h.d; if (h.d < L) { n++; ny += h.n.y; const w = b.angvel(), vy = v.y + (w.z * v0.x - w.x * v0.z), k = clamp(-G.gravity / this.pts.length / (L - .78) * (L - h.d) - vy * 13 / this.pts.length, 0, 60 / this.pts.length * 4) * m * dt; b.applyImpulseAtPoint(vec(h.n.x * k * .5, k, h.n.z * k * .5), vec(ox, oy, oz), true); } } else this.wy[i] = damp(this.wy[i], -.24, 10, dt); });
    this.contacts = n; if (n) { if (this.air > .7) { emit('ridelanded', this, this.air, this.spin); G.shake(.3); } this.air = this.spin = 0; } else this.air += dt; this.hop -= dt;
    const V2 = b.linvel(), vf = V2.x * fw.x + V2.y * fw.y + V2.z * fw.z, vl = V2.x * rt.x + V2.z * rt.z; this.speed = Math.hypot(V2.x, V2.z); this.vf = vf;
    if (n >= 2) {
      const land = S.water && !afloat ? .18 : 1, rocket = this.type === 'cart' && turbo && !this.ai && G.perk('cart'), top = S.top * land * (rocket ? 2.4 : turbo ? 1.45 : 1), want = f > 0 ? top : f < 0 ? -S.top * .4 * land : 0, rate = f === 0 ? 3.5 : f * vf < 0 ? 30 : S.acc * (rocket ? 3.4 : turbo ? 1.6 : 1) * (1 - .6 * clamp(Math.abs(vf) / top)) + 2, dv = clamp(want - vf, -rate * dt, rate * dt) * m, slip = S.grip * (turbo ? .5 : 1), dl = -vl * (1 - Math.exp(-slip * dt)) * m;
      b.applyImpulse(vec(fw.x * dv + rt.x * dl, fw.y * dv, fw.z * dv + rt.z * dl), true); const w = b.angvel(), wu = w.x * up.x + w.y * up.y + w.z * up.z, k = (this.steer * S.turn * clamp(vf / 7, -1, 1) * (1 - .4 * clamp(Math.abs(vf) / S.top)) - wu) * (1 - Math.exp(-9 * dt)); b.setAngvel(vec(w.x + up.x * k, w.y + up.y * k, w.z + up.z * k), true); this.drift = Math.abs(vl) > 4 && this.speed > 9;
      if (this.drift && Math.random() < .5) { const p = this.wh[2] || { x: 0, z: -1 }; v0.set(rand(-1, 1) * Math.abs(p.x), .1, p.z).applyQuaternion(this.q); afloat ? G.fx.splash(t.x + v0.x, lvl, t.z + v0.z, .25) : G.fx.burst(t.x + v0.x, t.y + v0.y, t.z + v0.z, 'dust', 2); }
    } else { const w = b.angvel(), k = 1 - Math.exp(-3.2 * dt), a = f * 2.6, y = this.steer * 2.6; b.setAngvel(vec(lerp(w.x, rt.x * a + up.x * y, k), lerp(w.y, rt.y * a + up.y * y, k), lerp(w.z, rt.z * a + up.z * y, k)), true); this.spin += Math.hypot(w.x, w.z) * dt; }
    this.flipT = up.y < .25 && this.speed < 4 ? this.flipT + dt : 0; if (this.flipT > 1.1) this.right(); if (!S.water) { this.dunk = t.y + .9 < lvl ? this.dunk + dt : 0; if (this.dunk > 1.1) { if (this.ai) { this.sunk = true; return; } emit('glug'); return G.player.leave(true); } }
    if (this.boost && n) for (let i = this.type === 'cart' && G.perk('cart') ? 2 : 1; i--;) this.flames(t); if (afloat && this.speed > 5 && Math.random() < .5) { v0.set(rand(-.5, .5), 0, -1.6).applyQuaternion(this.q); G.fx.spray(2, t.x + v0.x, lvl + .1, t.z + v0.z, 1.6, 3, () => ({ life: rand(.4, .8), size: rand(.15, .35), c: [.85, .95, .98], a: .7, g: 12 })); }
  }
  flames(t) { if (Math.random() < .7) { v0.set(rand(-.4, .4), .45, -(this.spec.box[0][2] + .1)).applyQuaternion(this.q); G.fx.burst(t.x + v0.x, t.y + v0.y, t.z + v0.z, 'fire', 1); } }
  /** Arcade flying: the plane goes where the camera looks. */
  pilot(dt, f, turbo, t, v) {
    if (!this.fly) { emit('takeoff', this); this.climb = 1.4; } this.fly += dt; this.climb -= dt; const b = this.body, I = G.player.input, S = this.spec, C = G.view, home = Math.hypot(t.x, t.z) > 250 || t.y > 190;
    if (I.jump) C.pitch = Math.max(-.7, C.pitch - 1.1 * dt); let pitch = clamp((.16 - C.pitch) * 1.35, -.95, .85); if (this.climb > 0) pitch = Math.max(pitch, .3); if (home) { const a = Math.atan2(-t.x, -t.z); C.yaw += angDiff(C.yaw, a) * dt * 2; if (t.y > 190) pitch = Math.min(pitch, -.25); if (!this.told) { this.told = 1; emit('event', 'Air Traffic Control Says No', 'Turning you round, sir'); } } else this.told = 0;
    e0.setFromQuaternion(this.q, 'YXZ'); this.yaw = e0.y; const st = clamp(angDiff(e0.y, C.yaw) * 2.4, -1, 1), spd = this.speed = damp(this.speed, S.top * (turbo ? 1.6 : f < 0 ? .62 : 1) - Math.sin(-e0.x) * 6, 1.2, dt), g = G.ground(t.x, t.z), h = cast(t.x, t.y + .8, t.z, 0, -1, 0, 6, b), low = h ? h.d - .8 : 9; if (low < 1.6 && pitch <= 0) pitch = .06;
    const y = e0.y + st * S.turn * dt * (turbo ? .75 : 1), px = damp(e0.x, -pitch, 2.6, dt), r = damp(e0.z, -st * .85, 4, dt); q0.setFromEuler(e0.set(px, y, r)); b.setRotation(q0, true); b.setAngvel(vec(0, 0, 0), true); fw.set(0, 0, 1).applyQuaternion(q0); b.setLinvel(vec(fw.x * spd, fw.y * spd + clamp((1.5 - low) * 5, 0, 7), fw.z * spd), true); this.contacts = 0; this.air = 0; this.wy.fill(0);
    const c = cast(t.x, t.y + 1.3, t.z, fw.x, fw.y, fw.z, 3.4 + spd * dt, b, k => { const p = k.parent(); return !p?.isDynamic(); }); if (c && -(c.n.x * fw.x + c.n.y * fw.y + c.n.z * fw.z) > .42) return this.crash(t); if (t.y < G.waterAt(t.x, t.z, t.y) + .1) return this.crash(t); if (turbo) this.flames(t);
    if (low < 1.75 && f < 0 && this.climb < 0 && this.speed < 18) { this.fly = 0; emit('landed', this); }                    // S near the ground: a landing, of sorts
  }
  crash(t) { G.fx.burst(t.x, t.y + 1, t.z, 'wood', 30); const p = vec(t.x, t.y + 1, t.z); this.wrecked = true; G.player.leave(true); emit('crash', this, 30); emit('planecrash'); explode(p.x, p.y, p.z, 9, 15, 'plane'); }
  right() { const b = this.body, t = b.translation(); b.setTranslation(vec(t.x, t.y + 1.2, t.z), true); b.setRotation(q0.setFromAxisAngle(v0.set(0, 1, 0), Math.atan2(fw.x, fw.z)), true); b.setAngvel(vec(0, 0, 0), true); this.flipT = 0; emit('sound', 'boing', t, .7); }
  /** Space: hydraulics. */
  jump() { if (this.fly) return; if (this.contacts && this.hop <= 0) { this.hop = .7; const v = this.body.linvel(); this.body.setLinvel(vec(v.x, v.y + 7.6, v.z), true); emit('sound', 'boing', this.pos, .8); } }
  /** Click: horn, or a melon if airborne. */
  act() { if (this.fly) { if (G.t < (this.reload || 0)) return; this.reload = G.t + .28; const t = this.body.translation(), v = this.body.linvel(), p = addProp('melon', t.x, t.y - .4, t.z, 0, { awake: true, vel: vec(v.x, v.y - 3, v.z), own: true }); p.bomb = true; p.by = 'boar'; p.agit = G.t + 12; after(12, () => p.dead || removeProp(p)); emit('bomb'); } else { emit('horn', this); for (const n of G.npcs.people) if (n.shown && n.st === 'job' && n.role !== 'cult' && n.pos.distanceTo(this.pos) < 14) { n.st = 'flee'; n.t = 3; n.scare = 2; } } }
  /** After the step: notice crashes, then draw. */
  after(dt) {
    const b = this.body, t = b.translation(), v = b.linvel(), dv = Math.hypot(v.x - this.pv.x, v.z - this.pv.z); this.axes(); this.pos.set(t.x, t.y, t.z); if (!this.fly) this.dist += Math.hypot(v.x, v.z) * dt;
    if (this.ai) { if (dv > 9 && this.age > 1) { emit('sound', 'crash', this.pos); G.fx.burst(t.x + fw.x * 2, t.y + .7, t.z + fw.z * 2, 'star', 8); } } else if (dv > 7 && this.age > .4 && !this.fly) { emit('crash', this, dv); G.shake(clamp(dv / 24, .2, .9)); G.fx.burst(t.x + fw.x * 2, t.y + .7, t.z + fw.z * 2, 'star', 8); if (dv > 21 && Math.random() < .55) { G.player.leave(true, vec(fw.x * dv * .8, 11, fw.z * dv * .8)); emit('windscreen'); } }
  }
  draw(dt) { const t = this.pos; M.compose(t, this.q, one); this.batch.set(this.i, M); if (this.type === 'cart' && G.perk('cart')) { this.rk ??= Batch.of('rockets', { cap: 2 }).add(); Batch.of('rockets').set(this.rk, M); } this.roll = (this.roll || 0) + (this.vf || this.speed) * dt; this.wh.forEach((w, i) => { v0.set(w.x, (this.fly ? 0 : this.wy[i]) + w.r, w.z).applyQuaternion(this.q).add(t); q0.copy(this.q); if (w.front && !this.spec.air) q0.multiply(q1.setFromAxisAngle(v1.set(0, 1, 0), this.steer * .5)); q0.multiply(q1.setFromAxisAngle(v1.set(1, 0, 0), this.roll / w.r)); w.b.set(w.i, M.compose(v0, q0, one)); }); if (this.prop) { this.pr = (this.pr || 0) + (8 + this.speed * 1.6) * dt; v0.set(0, 1.35, 2.62).applyQuaternion(this.q).add(t); this.prop.set(this.pi, M.compose(v0, q0.copy(this.q).multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), this.pr)), one)); } }
  /** Turn back into an ordinary parked prop. */
  park() { this.batch.remove(this.i); for (const w of this.wh) w.b.remove(w.i); if (this.prop) this.prop.remove(this.pi); if (this.rk !== undefined) Batch.of('rockets').remove(this.rk); const t = this.body.translation(), q = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel(); G.world.removeRigidBody(this.body); if (this.entry) this.entry.busy = false; if (this.wrecked) return; const p = addProp(this.type, t.x, t.y, t.z, 0, { color: this.color, awake: true, vel: v, q: { x: q.x, y: q.y, z: q.z, w: q.w }, own: !this.entry }); p.body.setAngvel(w, true); p.agit = G.t + 4; p.by = 'boar'; if (this.entry) this.entry.p = p; else { strays.push(p); if (strays.length > 4) { const o = strays.shift(); o.dead || removeProp(o); } } return p; }
}
const strays = [];
/** The nearest thing with a steering wheel (or a handle, or a wing). */
export function nearestRide(p, reach = 2.4) {
  let b = null, m = reach; for (const o of props) if (o.def.ride && !o.dead) { const t = o.body.translation(), r = o.body.rotation(), h = SPEC[o.type].box[0]; v0.set(p.x - t.x, p.y - t.y, p.z - t.z).applyQuaternion(q0.set(r.x, r.y, r.z, r.w).invert()); const d = Math.hypot(Math.max(0, Math.abs(v0.x) - h[0]), Math.max(0, Math.abs(v0.y) - h[1] - .6), Math.max(0, Math.abs(v0.z) - h[2])) + (o.type === 'cart' ? .8 : 0); if (d < m) { m = d; b = o; } }
  for (const c of G.vans) { const d = c.pos.distanceTo(p) - 1.6; if (d < m) { m = d; b = c; } } for (const c of G.npcs.cars) if (c.on) { const t = c.body.translation(), d = Math.hypot(t.x - p.x, t.z - p.z) - 1.6; if (d < m) { m = d; b = c; } } return b;
}
export function board(o) {
  if (o.ai) { o.ai = null; G.vans.splice(G.vans.indexOf(o), 1); o.age = 0; G.chaos = Math.min(G.chaos, 30); G.player.netFree = G.t + 10; emit('jacked'); emit('van', 'commandeer', o); emit('event', 'Career Change', 'You are Boar Control now. They have called off the search'); return o; }
  let t, q, v; const b = o.body; t = { ...b.translation() }; q = { ...b.rotation() }; v = { ...b.linvel() }; const e = o.kind === 'prop' ? G.layout.find(e => e.p === o) : null; if (o.kind === 'traffic') { o.steal(); emit('jacked'); } else { if (e) e.busy = true; removeProp(o); }
  return new Ride(o.type, t, q, o.color, e, v);
}

/* ---- Boar Control on wheels ---- */
G.vans = []; const AI = { x: 0, z: 0, f: 0, r: 0, run: false, jump: false };
/** Chase the boar: aim for where he is going to be, back up when stuck, mind the water. */
function think(r, dt) {
  const P = G.player, t = r.body.translation(), a = r.ai, lead = clamp(r.pos.distanceTo(P.pos) / 22, .15, 1.6), dx = P.pos.x + P.vel.x * lead - t.x, dz = P.pos.z + P.vel.z * lead - t.z, d = Math.hypot(dx, dz), yaw = Math.atan2(fw.x, fw.z), da = angDiff(yaw, Math.atan2(dx, dz)), calm = G.inShop || G.underground;
  const vmax = Math.abs(da) < .3 ? 99 : Math.abs(da) < .9 ? 15 : 9; AI.run = false; AI.f = calm ? 0 : r.vf > vmax ? -1 : 1; AI.r = -clamp(da * 2.2, -1, 1); a.stuck = r.speed < 1.5 && !calm ? a.stuck + dt : 0; if (a.stuck > 1.2) { a.back = G.t + 1.1; a.stuck = 0; } if (G.t < a.back) { AI.f = -1; AI.r *= -1; }
  // three feelers: when a wall is coming up, turn towards whichever side is open
  const feel = k => { const s = Math.sin(yaw + k), c = Math.cos(yaw + k), h = cast(t.x, t.y + 1, t.z, s, 0, c, 13, r.body, q => { const u = q.parent(); return !u?.isDynamic() && u?.userData?.kind !== 'player'; }); return h && h.n.y < .5 ? h.d : 13; }, ahead = feel(0); if (AI.f > 0 && ahead < Math.min(12, d)) { const l = feel(.55), g = feel(-.55); AI.r = l > g ? -1 : 1; if (ahead < 6 && r.vf > 9) AI.f = -1; }
  a.lost = d > 45 || r.speed < 2 && !calm ? a.lost + dt : 0; const x = t.x + fw.x * 7, z = t.z + fw.z * 7; if (G.ground(x, z) < Math.max(1.2, G.waterAt(x, z, 1) + .2)) { AI.f = -1; } return AI;
}
/** Find open ground 34 to 60 m from the boar, ahead of him if he is running, and drive in from there. */
export function sendVan() {
  const p = G.player.pos, w = G.player.vel, on2 = Math.hypot(w.x, w.z) > 4; for (let i = 0; i < 24; i++) { const a = on2 && i < 12 ? Math.atan2(w.x, w.z) + rand(-1, 1) : rand(6.28), l = rand(34, 60), x = p.x + Math.sin(a) * l, z = p.z + Math.cos(a) * l, g = G.ground(x, z); if (g < 2.5 || Math.hypot(x, z) > 160 || Math.abs(G.ground(x + 3, z) - g) + Math.abs(G.ground(x, z + 3) - g) > 1.4) continue; const h = cast(x, g + 30, z, 0, -1, 0, 40); if (!h || Math.abs(30 - h.d) > .5) continue;
    const s = Math.atan2(p.x - x, p.z - z), r = new Ride('control', vec(x, g + .3, z), { x: 0, y: Math.sin(s / 2), z: 0, w: Math.cos(s / 2) }); r.ai = { stuck: 0, back: 0, lost: 0 }; r.axes(); G.vans.push(r); emit('van', 'spawn', r); return r; }
}
export function dropVan(r) { G.vans.splice(G.vans.indexOf(r), 1); G.fx.burst(r.pos.x, r.pos.y + 1, r.pos.z, 'smoke', 22); r.batch.remove(r.i); for (const w of r.wh) w.b.remove(w.i); G.world.removeRigidBody(r.body); emit('van', 'gone', r); }
let vanT = 0;
export function updateVans(dt) {
  const n = G.wanted >= 5 ? 2 : G.wanted >= 3 ? 1 : 0; vanT -= dt; if (G.vans.length < n && vanT < 0 && !G.underground) { vanT = 3; if (sendVan()) vanT = 7; }
  for (const r of [...G.vans]) { r.draw(dt); if (r.sunk || r.pos.y < -10 || G.wanted < 2 || r.ai.lost > 4) { dropVan(r); vanT = Math.min(vanT, .5); } }
}
