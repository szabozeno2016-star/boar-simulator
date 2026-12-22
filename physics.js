// Rapier world, the smashable-prop system, debris, explosions, ragdolls, buoyancy and flag ropes.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { G, rand, pick, clamp, emit, after, V } from './core.js';
import { packs, positions, geometry, Batch, mesh, mats } from './models.js';
export { RAPIER };
let world, queue; const vec = (x, y, z) => ({ x, y, z });
const _v = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = V(1, 1, 1), _u = V(), _e = new THREE.Euler();

export async function initPhysics() {
  await RAPIER.init();
  world = G.world = new RAPIER.World(vec(0, G.gravity, 0)); queue = new RAPIER.EventQueue(true); world.mapNewSoftBodies = () => { };      // Rapier re-lists every body each step for soft bodies; there are none here
  G.staticBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()); G.staticBody.userData = { kind: 'static' };
}
/* ---------- what the boar can knock about --------------------------------
   m mass · f friction · r bounciness · b break speed · snd material · pts score · n what the score feed calls it */
export const DEFS = {
  trashcan: { m: 14, f: .5, r: .3, snd: 'metal', pts: 25, n: 'bin', shape: 'cyl', stand: 1 }, bench: { m: 45, b: 11, snd: 'wood', pts: 60, n: 'bench' }, picnic: { m: 70, b: 11, snd: 'wood', pts: 80, n: 'picnic table' },
  cafetable: { m: 18, b: 10, snd: 'wood', pts: 40, n: 'café table', stand: 1 }, chair: { m: 8, b: 11, snd: 'wood', pts: 25, n: 'chair', stand: 1 }, parasol: { m: 10, snd: 'soft', pts: 35, n: 'parasol', stand: 1, cb: [.3, 1.25, .3] },
  cart: { ride: 1, m: 22, f: .06, r: .35, snd: 'metal', pts: 35, n: 'shopping cart' }, cone: { m: 4, r: .55, snd: 'plastic', pts: 20, n: 'traffic cone', stand: 1, shape: 'cone' }, barrel: { m: 28, b: 13, snd: 'wood', pts: 45, n: 'barrel', shape: 'cyl', stand: 1 },
  crate: { m: 24, b: 9, snd: 'wood', pts: 45, n: 'crate' }, hay: { m: 16, b: 15, r: .1, snd: 'soft', pts: 25, n: 'hay bale' }, roundbale: { m: 90, snd: 'soft', pts: 50, n: 'round bale', shape: 'cylx' },
  sign_stop: { m: 16, snd: 'metal', pts: 40, n: 'stop sign', stand: 1, cb: [.16, 1.2, .1] }, sign_boar: { m: 16, snd: 'metal', pts: 75, n: 'boar warning sign', stand: 1, cb: [.16, 1.15, .1] }, sign_town: { m: 60, b: 16, snd: 'wood', pts: 120, n: 'town sign', stand: 1 },
  trafficlight: { m: 90, snd: 'metal', pts: 150, n: 'traffic light', stand: 1, cb: [.17, 2.2, .17] }, lamp: { m: 55, snd: 'metal', pts: 70, n: 'lamp post', stand: 1, cb: [.17, 1.9, .17] }, mailbox: { m: 40, snd: 'metal', pts: 60, n: 'postbox', stand: 1 },
  hydrant: { m: 45, snd: 'metal', pts: 90, n: 'hydrant', shape: 'cyl', stand: 1 }, fence: { m: 26, b: 6.5, snd: 'wood', pts: 25, n: 'farm fence' }, picket: { m: 16, b: 5.5, snd: 'wood', pts: 20, n: 'picket fence' },
  trough: { m: 60, b: 12, snd: 'wood', pts: 60, n: 'water trough' }, churn: { m: 20, r: .4, snd: 'metal', pts: 30, n: 'milk churn', shape: 'cyl', stand: 1 }, pumpkin: { m: 7, b: 8, r: .3, snd: 'soft', pts: 25, n: 'pumpkin', shape: 'ball' }, melon: { m: 6, b: 6, snd: 'soft', pts: 25, n: 'melon', shape: 'ball' },
  flowerpot: { m: 9, b: 7, snd: 'glass', pts: 25, n: 'flowerpot', shape: 'cyl' }, barrow: { m: 24, snd: 'metal', pts: 45, n: 'wheelbarrow' }, scarecrow: { m: 14, b: 9, snd: 'soft', pts: 100, n: 'scarecrow', stand: 1, cb: [.35, 1.05, .15] },
  gnome: { m: 6, b: 9, snd: 'glass', pts: 80, n: 'gnome', shape: 'cyl', stand: 1 }, plates: { m: 4, b: 3.4, snd: 'glass', pts: 30, n: 'stack of plates', shape: 'cyl', china: 1 }, vase1: { m: 3, b: 3.4, snd: 'glass', pts: 35, n: 'priceless vase', shape: 'cyl', china: 1 }, vase2: { m: 3, b: 3.4, snd: 'glass', pts: 35, n: 'cursed vase', shape: 'cyl', china: 1 },
  shelf: { m: 38, b: 13, snd: 'wood', pts: 60, n: 'shelf', stand: 1 }, pane: { m: 45, b: 3.5, snd: 'glass', pts: 80, n: 'shop window', china: 1 }, propane: { m: 16, snd: 'metal', pts: 100, n: 'gas bottle', shape: 'cyl', boom: 9 }, loo: { m: 75, b: 17, snd: 'plastic', pts: 150, n: 'occupied loo', stand: 1 },
  beachball: { m: 3, r: .92, f: .3, snd: 'boing', pts: 15, n: 'beach ball', shape: 'ball' }, log: { m: 55, b: 16, snd: 'wood', pts: 35, n: 'log', shape: 'cylx' }, boat: { ride: 1, m: 60, snd: 'wood', pts: 50, n: 'rowing boat', float: 1.5 }, duck: { m: 2, r: .5, snd: 'squeak', pts: 40, n: 'rubber duck', shape: 'ball', float: 2 },
  sofa: { m: 50, b: 14, snd: 'soft', pts: 60, n: 'sofa' }, floorlamp: { m: 6, snd: 'metal', pts: 30, n: 'floor lamp', stand: 1, cb: [.17, .82, .17] }, tent: { m: 20, snd: 'soft', pts: 60, n: 'tent' }, anvil: { m: 160, snd: 'metal', pts: 60, n: 'anvil', r: .05 }, boulder: { m: 420, r: .25, snd: 'thud', pts: 60, n: 'boulder', shape: 'ball', ld: .02 },
  gondola: { m: 60, b: 12, snd: 'plastic', pts: 90, n: 'grocery aisle', stand: 1 }, tin: { m: 2.5, r: .35, snd: 'metal', pts: 10, n: 'tin of beans', shape: 'cyl' }, cereal: { m: 1.5, b: 9, snd: 'soft', pts: 10, n: 'box of Oinks', stand: 1 }, cake: { m: 18, b: 4, snd: 'soft', pts: 200, n: 'wedding cake', shape: 'cyl' }, loaf: { m: 1.2, r: .4, snd: 'wood', pts: 10, n: 'very hard loaf' }, dumbbell: { m: 25, snd: 'metal', pts: 15, n: 'dumbbell' },
  pin: { m: 5, r: .35, f: .35, snd: 'wood', pts: 15, n: 'bowling pin', shape: 'cyl', stand: 1, ad: .2 }, hogball: { m: 7, r: .78, f: .4, snd: 'boing', pts: 5, n: 'hogball', shape: 'ball', ld: .25 },
  van: { m: 520, f: .35, r: .25, snd: 'car', pts: 140, n: 'ice-cream van', ride: 1 }, control: { m: 520, f: .35, r: .25, snd: 'car', pts: 250, n: 'Boar Control van', ride: 1 }, plane: { m: 300, f: .4, snd: 'car', pts: 150, n: 'aeroplane', ride: 1 },
  car: { ride: 1, m: 420, f: .35, r: .25, snd: 'car', pts: 120, n: 'parked car', tint: 1 }, pickup: { ride: 1, m: 480, f: .35, r: .25, snd: 'car', pts: 130, n: 'pickup truck', tint: 1 }, tractor: { ride: 1, m: 560, f: .45, snd: 'car', pts: 150, n: 'tractor' }, swing: { m: 12, snd: 'metal', pts: 20, n: 'swing' }, giantbale: { model: 'roundbale', scale: 3, m: 500, snd: 'soft', pts: 200, n: 'GIANT BALE', shape: 'cylx', ld: .01 },
};
export const props = new Set();
const MAXDEBRIS = 90, debris = [], hulls = {};

function shapeFor(def, model, s = 1) {
  const p = packs[model], lo = p.o, hi = p.hi, h = [0, 1, 2].map(i => Math.max(.02, (hi[i] - lo[i]) / 2 * s)), c = [0, 1, 2].map(i => (hi[i] + lo[i]) / 2 * s), R = RAPIER.ColliderDesc; let d;
  if (def.cb) d = R.cuboid(...def.cb), c[0] = c[2] = 0, c[1] = def.cb[1];
  else if (def.shape === 'ball') d = R.ball((h[0] + h[1] + h[2]) / 3);
  else if (def.shape === 'cyl') d = R.roundCylinder(h[1] - .03, Math.max(h[0], h[2]) * .92 - .03, .03);
  else if (def.shape === 'cylx') d = R.cylinder(h[0], h[1]).setRotation(_q.setFromAxisAngle(_u.set(0, 0, 1), Math.PI / 2));
  else if (def.shape === 'cone') d = R.convexHull(positions(model)) || R.cuboid(...h);
  else d = R.cuboid(h[0] * .97, h[1] * .98, h[2] * .97);
  return d.setTranslation(...c);
}
/** Place a dynamic prop. It sleeps until something ridiculous happens to it. */
export function addProp(type, x, y, z, yaw = 0, { color, awake = false, vel, tag, own, q } = {}) {
  const def = DEFS[type], model = def.model || type, s = def.scale || 1;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q || _q.setFromAxisAngle(_u.set(0, 1, 0), yaw)).setLinearDamping(def.ld ?? .12).setAngularDamping(def.ad ?? (def.shape === 'ball' || def.shape === 'cylx' ? .12 : .45)).setSleeping(!awake));
  const col = world.createCollider(shapeFor(def, model, s).setMass(def.m).setFriction(def.f ?? .6).setRestitution(def.r ?? .2).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
  const b = Batch.of(model, { tint: !!def.tint, foliage: !!def.leaf }), p = { kind: 'prop', type, def, batch: b, i: b.add(color), body, col, s, wob: 0, wt: 0, agit: 0, home: [x, y, z, yaw], pv: vec(0, 0, 0), color, tag, own, born: G.t };
  body.userData = p; props.add(p); if (vel) body.setLinvel(vel, true); syncProp(p); return p;
}
export function syncProp(p) {
  const t = p.body.translation(), r = p.body.rotation(); let sx = p.s, sy = p.s;
  if (p.wob > .004) { const k = Math.sin(p.wt * 26) * p.wob; sy = p.s * (1 + k); sx = p.s * (1 - k * .6); }     // the jelly glitch: squash and stretch the drawn copy only
  p.batch.set(p.i, _m.compose(_v.set(t.x, t.y, t.z), _q.set(r.x, r.y, r.z, r.w), _s.set(sx, sy, sx)));
}
export function removeProp(p) { if (p.dead) return; p.dead = true; props.delete(p); p.batch.remove(p.i); world.removeRigidBody(p.body); }

/** Swap a prop for its Voronoi pieces (cut in Blender). */
export function breakProp(p, by, from) {
  if (p.dead || !packs[p.type].pieces) return; const t = p.body.translation(), r = p.body.rotation(), v = p.pv; removeProp(p);
  const q = new THREE.Quaternion(r.x, r.y, r.z, r.w), n = packs[p.type].pieces, silly = Math.random() < .12 * G.settings.chaos ? 2.2 : 1;
  for (let k = 0; k < n; k++) spawnDebris(p.type + '#' + k, t, q, v, from, silly);
  G.fx?.burst(t.x, t.y + .5, t.z, p.def.snd === 'glass' ? 'glass' : p.def.snd === 'soft' ? 'straw' : 'wood', 14); emit('smash', p, by, t);
}
function spawnDebris(name, t, q, v, from, silly) {
  if (debris.length >= MAXDEBRIS) killDebris(debris[0]);
  const h = hulls[name] ||= (() => { const a = positions(name), c = [0, 0, 0], n = a.length / 3; for (let i = 0; i < a.length; i++) c[i % 3] += a[i] / n; const o = a.map((x, i) => x - c[i % 3]), g = geometry(name).clone(); g.setAttribute('position', new THREE.BufferAttribute(o, 3)); return { c, o, g }; })();
  _v.set(...h.c).applyQuaternion(q); const x = t.x + _v.x, y = t.y + _v.y, z = t.z + _v.z, d = from ? _u.set(x - from.x, .3, z - from.z).normalize() : _u.set(rand(-1, 1), .5, rand(-1, 1));
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y + .03, z).setRotation(q).setLinvel(v.x * .5 + d.x * rand(2, 6) * silly, Math.abs(v.y) * .3 + rand(1.5, 5) * silly, v.z * .5 + d.z * rand(2, 6) * silly).setAngvel(vec(rand(-9, 9), rand(-9, 9), rand(-9, 9))).setLinearDamping(.1));
  world.createCollider((RAPIER.ColliderDesc.convexHull(h.o) || RAPIER.ColliderDesc.ball(.12)).setDensity(60).setFriction(.7).setRestitution(.35), body);
  const m = new THREE.Mesh(h.g, mats.kit); m.castShadow = true; m.scale.setScalar(silly > 1 ? 1.5 : 1); G.scene.add(m); const D = { kind: 'debris', body, m, die: G.t + rand(6, 10), pv: vec(0, 0, 0) }; body.userData = D; debris.push(D);
}
function killDebris(d) { const i = debris.indexOf(d); if (i >= 0) debris.splice(i, 1); G.scene.remove(d.m); world.removeRigidBody(d.body); }

/** Everything nearby gets an outward shove. */
export function explode(x, y, z, r = 9, power = 16, by = 'boom') {
  G.fx?.boom(x, y, z, r); emit('sound', 'boom', { x, y, z }, 1); G.shake?.(clamp(1.4 - G.player.pos.distanceTo(_v.set(x, y, z)) / 40, .1, 1));
  for (const p of [...props]) { const t = p.body.translation(), dx = t.x - x, dy = t.y + .5 - y, dz = t.z - z, d = Math.hypot(dx, dy, dz); if (d > r) continue; const k = 1 - d / r * .7; p.agit = G.t + 4; p.by = 'boar'; if (p.def.boom && d > .1) { after(rand(.12, .35), () => p.dead || detonate(p)); continue; } if (p.def.b && k * power > p.def.b * 1.1 && packs[p.type].pieces) breakProp(p, 'boar', vec(x, y, z)); else kick(p.body, dx / d * power * k, (dy / d * .5 + .7) * power * k, dz / d * power * k, 6); }
  G.npcs?.blast(x, y, z, r, power); const d = G.player.pos.distanceTo(_v.set(x, y, z)); if (d < r && by !== 'butt') G.player.launch((G.player.pos.x - x) / (d + .3) * power, power * (1.2 - d / r), (G.player.pos.z - z) / (d + .3) * power, 'explosion');
}
export function detonate(p) { const t = p.body.translation(); removeProp(p); emit('propane', t); explode(t.x, t.y + .4, t.z, 9.5, 19); }
/** Velocity change with some spin. */
export function kick(body, x, y, z, spin = 4) { const m = body.mass(); body.applyImpulse(vec(x * m, y * m, z * m), true); if (spin) { const a = body.angvel(); body.setAngvel(vec(a.x + rand(-spin, spin), a.y + rand(-spin, spin), a.z + rand(-spin, spin)), true); } }

/** Solid scenery from the colliders recorded in Blender. */
export function addStatic(name, x, y, z, yaw = 0, owner, s = 1) {
  const q = new THREE.Quaternion().setFromAxisAngle(_u.set(0, 1, 0), yaw); let b = G.staticBody;
  if (owner) { b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()); b.userData = owner; }
  for (const c of packs[name].col || []) world.createCollider(colliderOf(c, s, vec(x, y, z), q).setFriction(.6), b);
  return b;
}
export function colliderOf([k, h, p, r], s = 1, at = vec(0, 0, 0), q = new THREE.Quaternion()) {
  const R = RAPIER.ColliderDesc, d = k === 'b' ? R.cuboid(...h.map(a => Math.max(.02, a * s))) : k === 'c' ? R.cylinder(h[1] * s, h[0] * s) : R.ball(h[0] * s);
  _v.set(...p).multiplyScalar(s).applyQuaternion(q); return d.setTranslation(_v.x + at.x, _v.y + at.y, _v.z + at.z).setRotation(q.clone().multiply(_q.set(...r)));
}
const ray = { origin: vec(0, 0, 0), dir: vec(0, -1, 0) };
export function cast(ox, oy, oz, dx, dy, dz, max, exclude, pred) { ray.origin.x = ox; ray.origin.y = oy; ray.origin.z = oz; ray.dir.x = dx; ray.dir.y = dy; ray.dir.z = dz; const h = world.castRayAndGetNormal(ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, exclude, pred); return h && { d: h.timeOfImpact, n: h.normal, body: h.collider.parent(), col: h.collider }; }

/* ---------- ragdolls: a torso with floppy bits hung on ball joints ------- */
export class Ragdoll {
  /** parts: [{ n, m, hx, hy, hz, r?, p:Vector3, q:Quaternion, a:[anchor on torso], b:[anchor on part] }], first one is the torso (or pass an existing body) */
  constructor(parts, vel, owner, root) {
    this.b = {}; this.own = !root; this.j = [];
    parts.forEach((o, k) => {
      let body = k === 0 && root;
      if (!body) {
        body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.p.x, o.p.y, o.p.z).setRotation(o.q).setLinvel(vel.x, vel.y, vel.z).setAngvel(vec(rand(-6, 6), rand(-4, 4), rand(-6, 6))).setLinearDamping(.12).setAngularDamping(1.2));
        // the boar's limbs never touch his own body (group 4): its fast-motion check ignores joints and would freeze him in mid-air
        const c = (o.r ? RAPIER.ColliderDesc.ball(o.r) : RAPIER.ColliderDesc.capsule(o.hy, o.hx)).setTranslation(...(o.c || [0, 0, 0])).setMass(o.m).setFriction(.8).setRestitution(.25); if (k === 0) c.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS); if (root) c.setCollisionGroups(0x0002fffb); world.createCollider(c, body); body.userData = { kind: 'limb', ref: owner, pv: vec(0, 0, 0) };
      }
      this.b[o.n] = body;
      if (k) { const j = world.createImpulseJoint(RAPIER.JointData.spherical(vec(...o.a), vec(...o.b)), this.b[parts[0].n], body, true); j.setContactsEnabled(false); this.j.push(j); }
    });
    this.root = this.b[parts[0].n];
  }
  remove() { for (const k in this.b) if (this.own || this.b[k] !== this.root) world.removeRigidBody(this.b[k]); this.b = {}; }
}

/* ---------- flag ropes: cheap verlet strings that snag on the boar ------- */
export class Rope {
  constructor(a, b, n = 14, colors, slack = 1.06, sheet = false) {
    this.n = n; this.p = []; this.o = []; this.pin = [a, b]; this.len = a.distanceTo(b) * slack / (n - 1); this.stuck = -1; this.sheet = sheet;
    for (let i = 0; i < n; i++) { const v = a.clone().lerp(b, i / (n - 1)); this.p.push(v); this.o.push(v.clone()); }
    this.line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.LineBasicMaterial({ color: 0x3a2f28 })); this.line.frustumCulled = false; G.scene.add(this.line);
    const B = this.b = Batch.of('flag', { cap: 128, tint: true }); this.f = []; for (let i = 1; i < n - 1; i++) this.f.push(B.add(new THREE.Color(colors[i % colors.length])));
    this.awake = 60;
  }
  update(dt) {
    const P = G.player, near = P.pos.distanceToSquared(this.p[this.n >> 1]) < 500; if (!near && this.stuck < 0 && this.awake-- < 0) return; if (near) this.awake = 30;
    const g = G.world.gravity.y * dt * dt, w = Math.sin(G.t * 2 + this.p[0].x) * .4 * dt * dt;
    for (let i = 0; i < this.n; i++) { const p = this.p[i], o = this.o[i], x = (p.x - o.x) * .985, y = (p.y - o.y) * .985, z = (p.z - o.z) * .985; o.copy(p); p.x += x + w; p.y += y + g; p.z += z + w; const h = G.ground(p.x, p.z) + .03; if (p.y < h) { p.y = h; o.x = p.x; o.z = p.z; } }
    if (this.stuck < 0 && G.t > (this.cool || 0)) for (let i = 1; i < this.n - 1; i++) if (this.p[i].distanceToSquared(P.pos) < .75) { this.stuck = i; this.until = G.t + 14; P.tangle = this; emit('tangled'); break; }
    if (this.stuck >= 0) { _v.set(0, .45, .1).applyQuaternion(P.mesh.quaternion).add(P.pos); this.p[this.stuck].copy(_v); if (G.t > this.until || P.untangle) { this.stuck = -1; this.cool = G.t + 4; P.tangle = null; P.untangle = false; } }
    for (let k = 0; k < 6; k++) {
      if (this.pin[0]) this.p[0].copy(this.pin[0]); if (this.pin[1]) this.p[this.n - 1].copy(this.pin[1]); if (this.stuck >= 0) this.p[this.stuck].copy(_v);
      for (let i = 0; i < this.n - 1; i++) { const a = this.p[i], b = this.p[i + 1], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-3, c = (d - this.len) / d * .5; a.x += dx * c; a.y += dy * c; a.z += dz * c; b.x -= dx * c; b.y -= dy * c; b.z -= dz * c; }
    }
    if (this.stuck >= 0) for (const e of [0, 1]) if (this.pin[e] && _v.distanceTo(this.pin[e]) > this.len * (e ? this.n - 1 - this.stuck : this.stuck) * 1.25 + .5) { this.pin[e] = null; emit('sound', 'snap', _v); emit('score', 60, 'FESTIVE THEFT'); }
    const a = this.line.geometry.attributes.position; this.p.forEach((p, i) => a.setXYZ(i, p.x, p.y, p.z)); a.needsUpdate = true;
    this.f.forEach((f, i) => { const p = this.p[i + 1], q = this.p[i + 2]; _e.set(Math.sin(G.t * 5 + i) * .35 + (p.x - this.o[i + 1].x) * 4, Math.atan2(-(q.z - p.z), q.x - p.x), 0); this.b.set(f, _m.compose(p, _q.setFromEuler(_e), _s.setScalar(this.sheet ? 2.6 : 1))); });
  }
}

/* ---------- one simulation step ----------------------------------------- */
const speedBetween = (a, b) => Math.hypot((a?.x || 0) - (b?.x || 0), (a?.y || 0) - (b?.y || 0), (a?.z || 0) - (b?.z || 0));
export function stepPhysics(dt) {
  world.timestep = dt; world.gravity.y = G.gravity;
  world.forEachActiveRigidBody(b => {
    const u = b.userData; if (!u?.pv) return; const v = b.linvel(); u.pv.x = v.x; u.pv.y = v.y; u.pv.z = v.z;       // remember the speed before impact
    if (!b.isDynamic() || u.spec?.water) return; const t = b.translation(), lvl = G.waterAt(t.x, t.z, t.y);                          // things float, more or less
    if (t.y < lvl - .05) { const m = b.mass(), f = u.def?.float || (u.def ? clamp(1.15 - u.def.m / 900, .5, 1.2) : 1.05), k = clamp((lvl - t.y) * 1.8, 0, 1.6) * f; b.applyImpulse(vec(-v.x * m * 1.4 * dt, (-G.gravity * k - v.y * 2.2) * m * dt, -v.z * m * 1.4 * dt), true); if (!u.wet || G.t - u.wet > 2) { if (v.y < -4) { G.fx.splash(t.x, lvl, t.z, clamp(-v.y / 12, .3, 1.5)); emit('sound', 'splash', t, clamp(-v.y / 12, .2, 1)); } } u.wet = G.t; const a = b.angvel(); b.setAngvel(vec(a.x * (1 - dt), a.y * (1 - dt), a.z * (1 - dt)), false); }
    if (t.y > -40 && t.y < -12 && G.ground(t.x, t.z) > 0) b.setTranslation(vec(t.x, G.ground(t.x, t.z) + 1, t.z), true); if (t.y < -90 || (t.y < -25 && !G.underground && Math.abs(t.x) > 40)) b.setTranslation(vec(t.x * .9, 30, t.z * .9), true);
  });
  world.step(queue);
  queue.drainCollisionEvents((h1, h2, start) => {
    if (!start) return; const c1 = world.getCollider(h1), c2 = world.getCollider(h2); if (!c1 || !c2) return; const b1 = c1.parent(), b2 = c2.parent(); if (!b1 || !b2) return;
    const a = b1.userData, b = b2.userData; if (!a || !b || a.dead || b.dead) return; const s = speedBetween(a.pv, b.pv); contact(a, b, s); if (!a.dead && !b.dead) contact(b, a, s);
  });
}
/** a touched b at speed s. Called both ways round. */
const boarish = u => u.kind === 'player' || u.kind === 'ride';
function contact(a, b, s) {
  if (a.kind === 'prop') {
    if (s > 1.6) emit('thump', a, s, b);
    if (a.def.boom && s > a.def.boom) return detonate(a);
    if (boarish(b)) { a.agit = G.t + 5; a.chain ||= { n: 0 }; a.chain.n ||= 1; a.by = 'boar'; if (s > 2.5) emit('ram', a, s); }
    else if (b.kind === 'prop' && a.agit > G.t && b.agit < G.t && s > 1.1) { b.agit = G.t + 4; b.by = 'boar'; b.chain = a.chain || { n: 1 }; b.chain.n++; emit('chain', b.chain.n, b); }
    if (a.def.b && s > a.def.b && packs[a.type].pieces) { const boar = boarish(b) || a.agit > G.t; if (b.kind !== 'debris') { breakProp(a, boar ? 'boar' : null, b.body?.translation?.()); return; } }
    if (Math.random() < .03 * G.settings.chaos && s > 5 && G.t - a.born > 3) emit('glitchbounce', a);
    if (s > 3 && a.wob < .02) { a.wob = clamp(s * .012, 0, .14); a.wt = 0; }
    if (b.kind === 'npc' || b.kind === 'animal') { if (s > 4.5 && a.def.m * s > 24) b.hit?.(a.pv, s, a); }
  } else if (a.kind === 'player') emit('playerhit', b, s);
  else if (a.kind === 'ride') { if ((b.kind === 'npc' || b.kind === 'animal') && s > 3.5) b.hit(vec(a.pv.x * .8, 5 + s * .22, a.pv.z * .8), s, a.ai ? a : G.player); else if (b.kind === 'tree' && s > 9) emit('ridetree', b.ref, a, s); else if (b.kind === 'prop' && s > 5 && b.def.m < 130 && !b.fixed && G.t > (b.flung || 0)) { b.flung = G.t + .5; kick(b.body, a.pv.x * .45, 2.5 + s * .16, a.pv.z * .45, 8); } }
  else if (a.kind === 'traffic' && b.kind !== 'static') emit('traffic', a, b, s);
}
export function syncPhysics(dt) {
  for (const p of props) {
    if (p.wob > .004) { p.wt += dt; p.wob *= Math.exp(-dt * (p.jelly ? .5 : 2.6)); }
    else if (p.body.isSleeping()) { if (p.slept) continue; p.slept = true; } else p.slept = false;
    if (p.body.isSleeping() && p.wob <= .004 && p.slept === 2) continue;
    syncProp(p);
    if (p.def.stand && !p.down) { const r = p.body.rotation(); if (1 - 2 * (r.x * r.x + r.z * r.z) < .55) { p.down = true; emit('topple', p, p.by === 'boar' || p.agit > G.t); } }
  }
  for (let i = debris.length; i--;) { const d = debris[i], t = d.body.translation(), r = d.body.rotation(), left = d.die - G.t; d.m.position.set(t.x, t.y, t.z); d.m.quaternion.set(r.x, r.y, r.z, r.w); if (left < .6) d.m.scale.setScalar(Math.max(.001, left / .6)); if (left < 0) killDebris(d); }
}
export { vec };
