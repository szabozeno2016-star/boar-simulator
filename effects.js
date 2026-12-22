// Sky, water, grass, particles and the tongue: everything that is drawn but never bumped into.
import * as THREE from 'three';
import { G, rand, pick, clamp, V } from './core.js';

/** One tileable RGBA noise texture feeds the terrain, clouds, water and grass. */
export function noiseTexture(n = 256) {
  const d = new Uint8Array(n * n * 4), hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
  const layer = (c, base, oct) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0, a = .5, t = 0, f = base; for (let o = 0; o < oct; o++) { const u = x / n * f, v = y / n * f, i = u | 0, j = v | 0, p = u - i, q = v - j, P = p * p * (3 - 2 * p), Q = q * q * (3 - 2 * q), H = (a, b) => hash(a % f, b % f, c * 7 + o); s += a * ((H(i, j) * (1 - P) + H(i + 1, j) * P) * (1 - Q) + (H(i, j + 1) * (1 - P) + H(i + 1, j + 1) * P) * Q); t += a; a *= .5; f *= 2; } d[(y * n + x) * 4 + c] = clamp((s / t - .5) * 1.5 + .5) * 255; } };
  layer(0, 4, 5); layer(1, 7, 5); layer(2, 32, 3); layer(3, 5, 6);
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const SUN = V(-.55, .62, .56).normalize();
export function buildSky(noise) {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: SUN }, tN: { value: noise }, uT: { value: 0 }, uSpace: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 uSun; uniform sampler2D tN; uniform float uT, uSpace;
      void main(){ vec3 v = normalize(d); float h = max(v.y, 0.); float s = max(dot(v, uSun), 0.);
        vec3 c = mix(vec3(.74,.83,.90), vec3(.16,.38,.74), pow(h, .5)); c = mix(c, vec3(1.,.82,.58), pow(1. - h, 6.) * (.25 + .75 * pow(s, 3.)) * .8); c += vec3(1.,.85,.6) * (pow(s, 900.) * 9. + pow(s, 24.) * .22);
        if (v.y > .015) { vec2 p = v.xz / (v.y + .14) * .11; float n = texture2D(tN, p + uT * .0012).r * .62 + texture2D(tN, p * 2.7 - uT * .002).a * .38; float k = smoothstep(.52, .74, n) * smoothstep(.015, .16, v.y); float l = smoothstep(.5, .95, texture2D(tN, p + uSun.xz * .035 + uT * .0012).r); c = mix(c, mix(vec3(1.,.97,.92), vec3(.62,.68,.78), l * .8), k * .88); }
        vec3 sp = vec3(.015,.012,.04) + vec3(.16,.06,.26) * texture2D(tN, v.xy * .4).r * texture2D(tN, v.zy * .7).g * 1.6; sp += step(.985, fract(sin(dot(floor(v * 190.), vec3(12.99, 78.23, 37.7))) * 43758.5)) * vec3(.9); c = mix(c, sp, uSpace);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}
export function buildWater(noise, tHeight, size, lo, hi) {
  const make = (geo, level, deep, shallow, amp) => {
    const m = new THREE.ShaderMaterial({ transparent: true, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uSun: { value: SUN }, uLvl: { value: level }, uDeep: { value: new THREE.Color(deep) }, uShal: { value: new THREE.Color(shallow) }, uAmp: { value: amp }, uSize: { value: size } }]),
      vertexShader: '#include <fog_pars_vertex>\nvarying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; vec4 mvPosition = viewMatrix * p; gl_Position = projectionMatrix * mvPosition; \n#include <fog_vertex>\n }',
      fragmentShader: `#include <fog_pars_fragment>
        varying vec3 w; uniform sampler2D tN, tH; uniform float uT, uLvl, uAmp, uSize; uniform vec3 uSun, uDeep, uShal;
        float hgt(vec2 p){ return texture2D(tN, p * .031 + uT * vec2(.011,.007)).b + texture2D(tN, p * .012 - uT * vec2(.006,.009)).r * 1.6; }
        void main(){ vec2 p = w.xz; float e = .35; float a = hgt(p); vec3 n = normalize(vec3((a - hgt(p + vec2(e, 0.))) * uAmp, 1., (a - hgt(p + vec2(0., e))) * uAmp)); vec3 v = normalize(cameraPosition - w);
          vec2 uv = p / uSize + .5; float gh = abs(uv.x - .5) < .5 && abs(uv.y - .5) < .5 ? texture2D(tH, uv).r : -9.; float dep = clamp((uLvl - gh) / 4.5, 0., 1.);
          float f = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n); vec3 sky = mix(vec3(.74,.83,.9), vec3(.2,.42,.76), pow(max(r.y, 0.), .5));
          vec3 c = mix(uShal, uDeep, smoothstep(0., 1., dep)); c = mix(c, sky, f * .85); c += vec3(1.,.9,.7) * pow(max(dot(r, uSun), 0.), 260.) * 2.2;
          float foam = smoothstep(.16, .0, dep + (texture2D(tN, p * .09 + uT * .02).g - .5) * .16 + sin(uT * 1.1 + a * 5.) * .02); c = mix(c, vec3(.95,.97,.96), foam * .8);
          gl_FragColor = vec4(c, mix(.62, .97, max(dep, f)) + foam * .3);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    m.uniforms.tN = { value: noise }; m.uniforms.tH = { value: tHeight }; const o = new THREE.Mesh(geo, m); o.rotation.x = -Math.PI / 2; o.position.y = level; o.renderOrder = 2; return o;
  };
  const sea = make(new THREE.CircleGeometry(1100, 64), 0, 0x04324a, 0x2f9ba0, .5), lake = make(new THREE.CircleGeometry(1, 48).scale(47, 39, 1), 3.7, 0x0c3b44, 0x4f9a8a, .32); lake.position.set(30, 3.7, 113);
  G.updaters.push(() => { sea.material.uniforms.uT.value = lake.material.uniforms.uT.value = G.t; }); G.scene.add(sea, lake); return { sea, lake };
}

/** Grass clumps live on the GPU and wrap round the camera, so a small patch covers the island. */
export function buildGrass(noise, tHeight, tMask, tPaved, size, count) {
  const R = 58, g = new THREE.InstancedBufferGeometry(), v = [], h = [];
  for (let b = 0; b < 6; b++) { const a = b * 1.05 + .3, r = .16 + b * .11, x = Math.cos(a) * r, z = Math.sin(a) * r, dx = Math.sin(a * 2.3) * .034, dz = Math.cos(a * 2.3) * .034, H = .75 + (b % 3) * .2; v.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.cos(a) * .12, H, z + Math.sin(a) * .12); h.push(0, 0, 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  const o = new Float32Array(count * 4); for (let i = 0; i < count; i++) { o[i * 4] = Math.random() * R * 2; o[i * 4 + 1] = Math.random() * R * 2; o[i * 4 + 2] = Math.random() * 6.28; o[i * 4 + 3] = Math.random(); }
  g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); g.instanceCount = count;
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, envMapIntensity: .5 }), U = { uC: { value: V() }, uT: { value: 0 }, tH: { value: tHeight }, tM: { value: tMask }, tP: { value: tPaved }, tN: { value: noise }, uB: { value: V() } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aO; attribute float aH; uniform vec3 uC, uB; uniform float uT; uniform sampler2D tH, tM, tP, tN; varying vec3 vG;`)
      .replace('#include <begin_vertex>', `vec2 q = aO.xy + floor((uC.xz - aO.xy) / ${(R * 2).toFixed(1)} + .5) * ${(R * 2).toFixed(1)}; vec2 uv2 = q / ${size.toFixed(1)} + .5; float y0 = texture2D(tH, uv2).r; vec4 mk = texture2D(tM, uv2); vec4 n1 = texture2D(tN, q * .11), n2 = texture2D(tN, q * .017);
        float slope = abs(texture2D(tH, uv2 + vec2(.006, 0.)).r - y0) + abs(texture2D(tH, uv2 + vec2(0., .006)).r - y0);
        float k = smoothstep(.22, .36, mk.r) * (1. - smoothstep(.45, .9, mk.g) * .75) * (1. - step(.3, mk.b)) * smoothstep(2.4, 3.4, y0) * (1. - smoothstep(30., 38., y0)) * (1. - smoothstep(1.5, 2.6, slope)) * (1. - step(.4, texture2D(tP, uv2).r)); if (y0 < 4.1 && length((q - vec2(30., 113.)) / vec2(46., 38.)) < 1.) k = 0.;
        k *= step(aO.w * .55, n1.r * .8 + .15); float dist = length(q - uC.xz); k *= 1. - smoothstep(${(R * .7).toFixed(1)}, ${(R * .98).toFixed(1)}, dist);
        float sc = k * (.17 + aO.w * .2 + n2.r * .13); float ca = cos(aO.z), sa = sin(aO.z); vec3 transformed = position * vec3(1.5, 1., 1.5) * sc; transformed.xz = mat2(ca, -sa, sa, ca) * transformed.xz;
        float sway = sin(uT * 1.7 + q.x * .25 + q.y * .18) * .5 + sin(uT * 4.1 + q.x) * .18; transformed.x += sway * aH * sc * .3; vec2 bd = q - uB.xz; float push = smoothstep(1.3, .2, length(bd)) * step(abs(uB.y - y0), 1.4); transformed.xz += normalize(bd + .001) * push * aH * .5; transformed.y *= 1. - push * .7;
        transformed += vec3(q.x, y0 - .02, q.y); if (k < .05) transformed = vec3(0., -900., 0.);
        vG = mix(vec3(.062,.115,.022), vec3(.20,.25,.055), n1.r * .55 + n2.g * .55) * mix(.62, 1.5, aH); vG = mix(vG, vec3(.32,.27,.09) * mix(.6, 1.3, aH), step(.86, aO.w));`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb = vG;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const o3 = new THREE.Mesh(g, m); o3.frustumCulled = false; o3.receiveShadow = true; o3.renderOrder = 1; G.scene.add(o3);
  G.updaters.push(() => { U.uC.value.copy(G.camera.position).addScaledVector(G.camDir, 30); U.uT.value = G.t; U.uB.value.copy(G.player.pos); }); return o3;
}

/* ---------- particles: one Points object, shapes drawn in the shader ----- */
const N = 1400, KIND = { soft: 0, chip: 1, star: 2, heart: 3, ring: 4 };
export class Particles {
  constructor() {
    this.p = new Float32Array(N * 3); this.c = new Float32Array(N * 4); this.s = new Float32Array(N * 3); this.d = Array.from({ length: N }, () => ({ life: 0 })); this.k = 0; this.rings = [];
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('aS', new THREE.BufferAttribute(this.s, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } }, vertexShader: 'attribute vec4 aC; attribute vec3 aS; varying vec4 c; varying vec2 s; uniform float uH; void main(){ c = aC; s = aS.yz; vec4 p = modelViewMatrix * vec4(position, 1.); c.a *= smoothstep(.6, 2.4, -p.z); gl_Position = projectionMatrix * p; gl_PointSize = min(aS.x * uH / max(-p.z, .2), 400.); }',
      fragmentShader: `varying vec4 c; varying vec2 s; void main(){ vec2 p = gl_PointCoord * 2. - 1.; p.y = -p.y; float a = s.y; p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p; float k; int t = int(s.x + .5);
        if (t == 0) k = smoothstep(1., .1, length(p)); else if (t == 1) k = step(abs(p.x), .75) * step(abs(p.y), .32); else if (t == 2) { float an = atan(p.x, p.y), r = length(p); k = step(r, mix(.42, .95, pow(abs(cos(an * 2.5)), 3.))); } else if (t == 3) { p *= 1.15; p.y -= .1; float q = p.x * p.x + p.y * p.y - .5; k = step(q * q * q - p.x * p.x * p.y * p.y * p.y * 1.2, 0.); } else { float r = length(p); k = smoothstep(.75, .88, r) * smoothstep(1., .92, r); }
        if (k * c.a < .02) discard; gl_FragColor = vec4(c.rgb, c.a * k); }` });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 5; G.scene.add(this.pts); this.mat = m;
    this.flash = new THREE.PointLight(0xffa040, 0, 40, 1.6); G.scene.add(this.flash);
  }
  add(x, y, z, vx, vy, vz, o) { const i = this.k = (this.k + 1) % N, d = this.d[i]; Object.assign(d, { vx, vy, vz, life: o.life, max: o.life, g: o.g ?? 9, drag: o.drag ?? 1, size: o.size, grow: o.grow ?? 0, r: rand(6.28), vr: o.spin ? rand(-o.spin, o.spin) : 0, a: o.a ?? 1 }); this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; const c = o.c; this.c[i * 4] = c[0]; this.c[i * 4 + 1] = c[1]; this.c[i * 4 + 2] = c[2]; this.s[i * 3 + 1] = KIND[o.k || 'soft']; }
  spray(n, x, y, z, sp, up, f) { for (let i = 0; i < n; i++) { const a = rand(6.283), r = Math.sqrt(Math.random()) * sp; this.add(x + rand(-.2, .2), y + rand(-.1, .2), z + rand(-.2, .2), Math.cos(a) * r, rand(up * .3, up), Math.sin(a) * r, f(i)); } }
  burst(x, y, z, kind, n = 12) {
    const P = { wood: () => ({ life: rand(.6, 1.1), size: rand(.07, .16), c: pick([[.62, .42, .22], [.45, .3, .16], [.78, .58, .34]]), k: 'chip', spin: 12 }), straw: () => ({ life: rand(.9, 1.7), size: rand(.08, .18), c: pick([[.92, .76, .34], [.8, .62, .24]]), k: 'chip', spin: 8, g: 4, drag: 2 }), glass: () => ({ life: rand(.5, 1), size: rand(.06, .15), c: pick([[.85, .97, 1], [.7, .9, .98]]), k: 'star', spin: 9 }),
      dust: () => ({ life: rand(.5, 1), size: rand(.3, .6), grow: 1.2, c: [.68, .6, .48], a: .42, g: -.6, drag: 3 }), star: () => ({ life: rand(.5, .9), size: rand(.22, .4), c: pick([[1, .86, .25], [1, .95, .6]]), k: 'star', spin: 7, g: 2, drag: 2 }), feather: () => ({ life: rand(1.4, 2.8), size: rand(.1, .2), c: [1, .98, .92], k: 'chip', spin: 4, g: 1.1, drag: 3 }), heart: () => ({ life: rand(.9, 1.6), size: rand(.2, .36), c: pick([[1, .35, .5], [1, .55, .65]]), k: 'heart', g: -2, drag: 2 }),
      confetti: () => ({ life: rand(1.4, 2.8), size: rand(.09, .17), c: pick([[.95, .3, .35], [.98, .8, .2], [.3, .75, .95], [.5, .85, .4], [1, .6, .8]]), k: 'chip', spin: 10, g: 4, drag: 1.6 }), smoke: () => ({ life: rand(1, 2.2), size: rand(.6, 1.2), grow: 1.8, c: Array(3).fill(rand(.18, .4)), a: .5, g: -1.5, drag: 1.6 }), fire: () => ({ life: rand(.25, .6), size: rand(.5, 1.2), c: pick([[1, .55, .12], [1, .8, .3], [1, .35, .08]]), a: .85, g: -4, drag: 2 }), leaf: () => ({ life: rand(1.2, 2.6), size: rand(.12, .22), c: pick([[.35, .5, .16], [.55, .6, .2], [.7, .55, .2]]), k: 'chip', spin: 6, g: 2.2, drag: 2.4 }), purple: () => ({ life: rand(.5, 1.1), size: rand(.12, .3), c: pick([[.72, .45, 1], [.5, .3, .95]]), k: 'soft', g: -1 }), gold: () => ({ life: rand(.7, 1.4), size: rand(.14, .3), c: pick([[1, .82, .25], [1, .93, .6]]), k: 'star', spin: 6, g: 1 }), snow: () => ({ life: rand(.6, 1.1), size: rand(.2, .5), c: [.95, .97, 1], a: .7, g: 3, drag: 2 }) }[kind];
    const sp = { dust: 2.5, smoke: 3, feather: 3, heart: 1.5, confetti: 5, gold: 3 }[kind] ?? 5; this.spray(n, x, y, z, sp, { confetti: 9, dust: 1.5, heart: 3 }[kind] ?? 6, P);
  }
  boom(x, y, z, r) { this.burst(x, y, z, 'fire', 34); this.burst(x, y, z, 'smoke', 22); this.burst(x, y, z, 'star', 14); this.flash.position.set(x, y + 1.5, z); this.flash.intensity = 900; this.add(x, y + .3, z, 0, 0, 0, { life: .45, size: 1, grow: r * 5, c: [1, .9, .7], a: .7, k: 'ring', g: 0 }); }
  splash(x, y, z, s = 1) { this.spray(16 * s + 6 | 0, x, y, z, 3 * s + 1, 8 * s + 1.5, () => ({ life: rand(.5, 1), size: rand(.12, .3) * (.6 + s * .5), c: [.82, .93, .97], a: .85, g: 14 })); this.add(x, y + .06, z, 0, 0, 0, { life: .8, size: .6, grow: 4 * s, c: [.9, .97, 1], a: .5, k: 'ring', g: 0 }); }
  update(dt) {
    this.flash.intensity *= Math.exp(-dt * 7); this.mat.uniforms.uH.value = G.renderer.domElement.height * .9;
    for (let i = 0; i < N; i++) { const d = this.d[i]; if (d.life <= 0) { if (this.s[i * 3]) this.s[i * 3] = 0; continue; } d.life -= dt; const k = Math.exp(-d.drag * dt); d.vx *= k; d.vz *= k; d.vy = d.vy * k - d.g * dt; const j = i * 3; this.p[j] += d.vx * dt; this.p[j + 1] += d.vy * dt; this.p[j + 2] += d.vz * dt; d.r += d.vr * dt; const f = d.life / d.max; this.s[j] = Math.max(0, d.size + d.grow * (1 - f)); this.s[j + 2] = d.r; this.c[i * 4 + 3] = d.a * Math.min(1, f * 2.2); if (d.life <= 0) this.s[j] = 0; }
    this.g.attributes.position.needsUpdate = this.g.attributes.aC.needsUpdate = this.g.attributes.aS.needsUpdate = true;
  }
}

/** A stretchy, wobbly tongue drawn between two points. */
export class Tongue {
  constructor() { this.S = 18; this.K = 7; const n = (this.S + 1) * this.K, ix = []; for (let i = 0; i < this.S; i++) for (let k = 0; k < this.K; k++) { const a = i * this.K + k, b = i * this.K + (k + 1) % this.K; ix.push(a, b, a + this.K, b, b + this.K, a + this.K); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setIndex(ix); this.m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xe0526a, roughness: .22, side: THREE.DoubleSide })); this.m.frustumCulled = false; this.m.castShadow = true; this.m.visible = false; G.scene.add(this.m); this.a = V(); this.b = V(); this.q = V(); this.u = V(); this.w = V(); this.d = V(); }
  set(from, to, sag = .3, wob = .05, fat = .055) {
    this.m.visible = true; const P = this.g.attributes.position, Nn = this.g.attributes.normal, L = from.distanceTo(to);
    this.d.subVectors(to, from).normalize(); this.u.set(-this.d.z, 0, this.d.x).normalize(); this.w.crossVectors(this.u, this.d);
    for (let i = 0; i <= this.S; i++) { const t = i / this.S, e = Math.sin(t * Math.PI), w = fat * (i === this.S ? .35 : t > .8 ? 1.5 : 1 - .25 * e * Math.min(1, L * .2)); this.q.lerpVectors(from, to, t); this.q.y -= e * sag; this.q.addScaledVector(this.u, Math.sin(t * 9 - G.t * 17) * wob * e); this.q.addScaledVector(this.w, Math.cos(t * 7 - G.t * 13) * wob * e);
      for (let k = 0; k < this.K; k++) { const a = k / this.K * 6.283, c = Math.cos(a), s = Math.sin(a) * .5, j = i * this.K + k, nx = this.u.x * c + this.w.x * s, ny = this.u.y * c + this.w.y * s, nz = this.u.z * c + this.w.z * s; P.setXYZ(j, this.q.x + nx * w, this.q.y + ny * w, this.q.z + nz * w); Nn.setXYZ(j, nx, ny, nz); } }
    P.needsUpdate = Nn.needsUpdate = true;
  }
  hide() { this.m.visible = false; }
}

/** Shell fur: the boar's skin drawn again and again, each layer a little further out and full of holes. */
export function furMesh(skinned, layers) {
  const src = skinned.geometry, g = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  const mt = src.attributes.aMat, ix = src.index.array, keep = []; for (let i = 0; i < ix.length; i += 3) if (mt.getW(ix[i]) + mt.getW(ix[i + 1]) + mt.getW(ix[i + 2]) > .12) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  g.setIndex(keep); g.instanceCount = layers; g.boundingSphere = src.boundingSphere;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, envMapIntensity: .7 }), U = m.userData.u = { uN: { value: layers }, uSway: { value: V() }, uLen: { value: .085 }, uWet: { value: 0 }, uGold: { value: 0 } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; varying vec3 vB; varying float vS, vL; uniform float uN, uLen; uniform vec3 uSway;')
      .replace('#include <begin_vertex>', `vS = (float(gl_InstanceID) + 1.) / uN; vL = aMat.w; vB = position; vec3 comb = vec3(0., -.35, -.95) + uSway; comb -= normal * dot(comb, normal) * .7;\nvec3 transformed = position + (normal * vS + comb * vS * vS * .85) * uLen * aMat.w;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying float vS, vL; uniform float uWet, uGold;\nfloat hh(vec3 p){ p = fract(p * .3183099 + vec3(.1,.17,.13)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }')
      .replace('#include <color_fragment>', `if (vL < .03) discard; vec3 q = vB * 105.; q.z *= .55; vec3 c = floor(q); float r = hh(c); vec3 f = fract(q) - .5; float clump = hh(floor(vB * 21.)); if (vS > r * .85 + .22 + clump * .1 || dot(f, f) > .5 * (1.12 - vS * .8)) discard;
        diffuseColor.rgb *= mix(vColor.rgb, vec3(1., .56, .06), uGold) * mix(.5, 1.75, vS) * (.75 + r * .5) * mix(1., .55, uWet);`);
  };
  const o = new THREE.SkinnedMesh(g, m); o.frustumCulled = false; o.receiveShadow = true; return o;
}
