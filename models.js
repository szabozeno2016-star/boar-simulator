// Loads the Blender-made model pack and turns it into instanced, single-material batches.
import * as THREE from 'three';
import { G } from './core.js';
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const packs = {};
const geos = {};

export async function fetchJSON(url, onBytes) {           // streams so the loading bar shows real progress
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes?.(n); }
  let b = new Blob(parts); if (parts[0][0] === 0x1f && parts[0][1] === 0x8b) b = await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob();       // .gz, unless the server already unpacked it
  return JSON.parse(await b.text());
}
export function setPacks(o) { Object.assign(packs, o); }
export const positions = name => { const p = packs[name]; if (p.pos) return p.pos; const q = new Uint16Array(bytes(p.p).buffer), a = new Float32Array(q.length); for (let i = 0; i < q.length; i++) a[i] = q[i] / 65535 * p.s + p.o[i % 3]; return p.pos = a; };

export function geometry(name) {
  if (geos[name]) return geos[name];
  const p = packs[name]; if (!p) throw new Error('no model ' + name);
  const g = new THREE.BufferGeometry(), c8 = bytes(p.c), c = new Uint16Array(c8.length);
  for (let i = 0; i < c8.length; i++) { const x = c8[i] / 255; c[i] = Math.round((x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4) * 65535); }
  g.setAttribute('position', new THREE.BufferAttribute(positions(name), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(p.r).buffer), 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(bytes(p.m), 4, true));
  const ib = bytes(p.i); g.setIndex(new THREE.BufferAttribute(p.wide ? new Uint32Array(ib.buffer) : new Uint16Array(ib.buffer), 1));
  if (p.skin) { g.setAttribute('skinIndex', new THREE.BufferAttribute(bytes(p.skin[0]), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(bytes(p.skin[1]), 4, true)); }
  g.computeBoundingBox(); g.computeBoundingSphere();
  return geos[name] = g;
}

// One physically based material for the whole kit. aMat = roughness, metalness, glow (or wind sway for foliage), tint mask.
export const wind = { value: 0 }, glow = { value: 1 };
export function kitMaterial({ foliage = false, skinned = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: foliage ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: foliage ? .45 : .8 });
  m.onBeforeCompile = s => {
    s.uniforms.uWind = wind; s.uniforms.uGlow = glow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec4 vMat; varying vec3 vObj; uniform float uWind;')
      .replace('#include <color_vertex>', `vColor = vec4(color, 1.);\n#ifdef USE_INSTANCING_COLOR\n vColor.rgb *= mix(vec3(1.), instanceColor.rgb, aMat.w);\n#endif\n vMat = aMat; vObj = position;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${foliage ? `#ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; float ph = ip.x * .13 + ip.z * .17; float sw = aMat.z * (sin(uWind * 1.3 + ph + position.y * .4) * .09 + sin(uWind * 3.7 + ph * 3. + position.x * 2.) * .035);
        transformed.x += sw; transformed.z += sw * .6;\n#endif` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMat; varying vec3 vObj; uniform float uGlow;\nfloat h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }')
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;\n${foliage || skinned ? '' : 'float grain = vn(vObj * 9.) * .6 + vn(vObj * 31.) * .4; diffuseColor.rgb *= mix(1., .82 + grain * .36, vMat.x);'}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vMat.x, .05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', foliage ? 'totalEmissiveRadiance += diffuseColor.rgb * .05;' : 'totalEmissiveRadiance += diffuseColor.rgb * vMat.z * uGlow;');
    if (foliage) s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vViewPosition.z < 2.2 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.99, 78.23))) * 43758.5) > smoothstep(.7, 2.2, vViewPosition.z)) discard;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => 'kit' + foliage + skinned;
  return m;
}
export const mats = { get kit() { return this._k ||= kitMaterial(); }, get leaf() { return this._l ||= kitMaterial({ foliage: true }); }, get skin() { return this._s ||= kitMaterial({ skinned: true }); } };

const HIDE = new THREE.Matrix4().makeScale(0, 0, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), WHITE = new THREE.Color(1, 1, 1);
/** Many copies of one model in a single draw call. Slots are recycled. */
export class Batch {
  static all = {};
  static of(name, opts) { return Batch.all[name] ||= new Batch(name, opts); }
  constructor(name, { cap = 48, foliage = false, tint = false, cast = true, receive = true } = {}) {
    this.name = name; this.cap = cap; this.free = []; this.tint = tint;
    this.mesh = new THREE.InstancedMesh(geometry(name), foliage ? mats.leaf : mats.kit, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = cast; this.mesh.receiveShadow = receive; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tint) { this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); }
    G.scene.add(this.mesh);
  }
  add(color) {
    let i = this.free.pop() ?? this.mesh.count;
    if (i >= this.cap) this.grow();
    if (i >= this.mesh.count) this.mesh.count = i + 1;
    if (this.tint) { this.mesh.setColorAt(i, color || WHITE); this.mesh.instanceColor.needsUpdate = true; }
    return i;
  }
  grow() {                                                  // double the slots in place
    const old = this.mesh, cap = this.cap * 2, m = new THREE.InstancedMesh(old.geometry, old.material, cap);
    m.instanceMatrix.array.set(old.instanceMatrix.array); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = old.count; m.frustumCulled = false; m.castShadow = old.castShadow; m.receiveShadow = old.receiveShadow;
    if (this.tint) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.instanceColor.array.set(old.instanceColor.array); }
    G.scene.remove(old); old.dispose(); G.scene.add(m); this.mesh = m; this.cap = cap;
  }
  set(i, m) { this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true; }
  put(i, x, y, z, yaw = 0, s = 1) { this.set(i, M.compose(P.set(x, y, z), Q.setFromAxisAngle(S.set(0, 1, 0), yaw), S.set(s, s, s))); return i; }
  hide(i) { this.set(i, HIDE); }
  remove(i) { this.hide(i); this.free.push(i); }
}
/** A stand-alone mesh (moving machinery, debris). */
export function mesh(name, { cast = true } = {}) { const m = new THREE.Mesh(geometry(name), mats.kit); m.castShadow = cast; m.receiveShadow = true; return m; }
