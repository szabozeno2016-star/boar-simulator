// The island of Tuskwood: terrain, roads, town, farm, park, forest, mountain, lake, beach and the not-a-secret hall below.
import * as THREE from 'three';
import { G, rand, pick, clamp, lerp, smooth, rng, emit, on, after, V, hash } from './core.js';
import { Batch, mesh, packs, geometry, wind } from './models.js';
import { RAPIER, addProp, addStatic, colliderOf, Rope, vec, kick, props, removeProp, DEFS } from './physics.js';
import { noiseTexture, buildSky, buildWater, buildGrass, SUN } from './effects.js';

export const LAKE = { x: 30, z: 113, rx: 46, rz: 38, y: 3.7 }, HALL = { x: 0, y: -60, z: 0 };
const FARM = { x0: 82, x1: 142, z0: -38, z1: 34 }, Y = 5;
let T, H;                                                    // terrain header and height grid
const R = rng(77), C = h => new THREE.Color(h);

/** Terrain height; matches the physics triangles exactly. */
export function ground(x, z) {
  const n = T.n, f = (x / T.size + .5) * (n - 1), g = (z / T.size + .5) * (n - 1), i = clamp(Math.floor(f), 0, n - 2), j = clamp(Math.floor(g), 0, n - 2), u = clamp(f - i), v = clamp(g - j), a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export const waterAt = (x, z, y = 0) => { if (y < -30) return -999; let w = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) < 1 ? LAKE.y : x * x + z * z > 145 * 145 ? 0 : -999; return G.flood ? Math.max(w, G.flood) : w; };
export const region = (x, z, y = 0) => y < -30 ? 'The Hall of Boar' : x > 80 && x < 146 && z > -42 && z < 38 ? 'Mudbrook Farm' : Math.hypot(x + 92, z - 60) < 30 ? 'Prudence Park' : x > 62 && x < 110 && z > 42 && z < 86 ? 'The Ham Fair' : x > 64 && x < 80 && z < -7 && z > -68 ? 'Pigs Might Fly Airstrip' : Math.hypot((x - 30) / 50, (z - 113) / 42) < 1 ? 'Lake Snout' : Math.hypot(x - 25, z + 122) < 62 ? (y > 40 ? 'Mount Hamhock summit' : 'Mount Hamhock') : x < -62 && z < 34 ? 'Truffle Forest' : Math.abs(x) < 62 && Math.abs(z) < 58 ? 'Tuskwood Town' : Math.hypot(x, z) > 160 ? 'The Beach' : 'The Bits Between';

export function buildWorld(terrain) {
  T = terrain; const raw = new Uint16Array(Uint8Array.from(atob(T.h), c => c.charCodeAt(0)).buffer), mask = Uint8Array.from(atob(T.mask), c => c.charCodeAt(0)), n = T.n;
  H = new Float32Array(raw.length); for (let i = 0; i < raw.length; i++) H[i] = T.lo + raw[i] / 65535 * (T.hi - T.lo);
  G.woods = (x, z) => mask[(clamp(Math.round((z / T.size + .5) * (n - 1)), 0, n - 1) * n + clamp(Math.round((x / T.size + .5) * (n - 1)), 0, n - 1)) * 4 + 1] / 255; G.ground = ground; G.waterAt = waterAt; G.region = region; G.peak = V(T.peak[0], ground(...T.peak), T.peak[1]); G.terrain = T;
  const col = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) col[j + i * n] = H[j * n + i];      // Rapier wants columns first
  G.world.createCollider(RAPIER.ColliderDesc.heightfield(n - 1, n - 1, col, vec(T.size, 1, T.size)).setFriction(.8), G.staticBody);

  const noise = G.noise = noiseTexture(), half = new Uint16Array(n * n); for (let i = 0; i < H.length; i++) half[i] = THREE.DataUtils.toHalfFloat(H[i]);
  const tH = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType); tH.magFilter = tH.minFilter = THREE.LinearFilter; tH.needsUpdate = true;
  const tM = new THREE.DataTexture(mask, n, n); tM.magFilter = tM.minFilter = THREE.LinearFilter; tM.needsUpdate = true;
  // ---- light & air
  const S = G.scene; S.fog = new THREE.FogExp2(0xbfd2dc, .0036); G.sky = buildSky(noise); S.add(G.sky);
  G.sun = new THREE.DirectionalLight(0xffe2b8, 3.6); G.sun.castShadow = true; Object.assign(G.sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 10, far: 260 }); G.sun.shadow.mapSize.set(2048, 2048); G.sun.shadow.bias = -.0006; G.sun.shadow.normalBias = .05; S.add(G.sun, G.sun.target);
  G.hemi = new THREE.HemisphereLight(0xbcd8f5, 0x6d6a45, .75); S.add(G.hemi);
  const pm = new THREE.PMREMGenerator(G.renderer), es = new THREE.Scene(); es.add(G.sky.clone()); G.env = S.environment = pm.fromScene(es, .02).texture; S.environmentIntensity = .55; pm.dispose();
  buildTerrain(mask, noise, tM); G.water = buildWater(noise, tH, T.size, T.lo, T.hi);

  roads(); town(); farm(); park(); mountain(); lake(); beach(); fair(); stunts(); forest(mask); hall(); portals();
  G.grass = q => { G.grassMesh && (G.scene.remove(G.grassMesh), G.grassMesh.geometry.dispose()); G.grassMesh = q ? buildGrass(noise, tH, tM, paved(), T.size, q) : null; };
}

function buildTerrain(mask, noise) {
  const n = T.n, g = new THREE.BufferGeometry(), p = new Float32Array(n * n * 3), ix = new Uint32Array((n - 1) * (n - 1) * 6), c = T.size / (n - 1); let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 3; p[o] = i * c - T.size / 2; p[o + 1] = H[j * n + i]; p[o + 2] = j * c - T.size / 2; }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, d = a + n, e = d + 1; ix[k++] = a; ix[k++] = d; ix[k++] = b; ix[k++] = d; ix[k++] = e; ix[k++] = b; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.BufferAttribute(mask, 4, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: .95, envMapIntensity: .5 });
  m.onBeforeCompile = s => {
    s.uniforms.tN = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aK; varying vec4 vK; varying vec3 vP, vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aK; vP = position; vN0 = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tN; varying vec4 vK; varying vec3 vP, vN0; float rk;')
      .replace('#include <color_fragment>', `vec2 q = vP.xz; vec4 n1 = texture2D(tN, q * .11), n2 = texture2D(tN, q * .017), n3 = texture2D(tN, q * .63), n4 = texture2D(tN, q * 2.9 + n1.rg * .3); float near = smoothstep(26., 4., length(vP - cameraPosition)); float up = normalize(vN0).y;
        vec3 gr = mix(vec3(.062,.115,.022), vec3(.20,.25,.055), n1.r * .55 + n2.g * .55) * (.78 + n3.b * .42);
        vec3 fo = mix(vec3(.075,.055,.028), vec3(.12,.135,.038), smoothstep(.3, .7, n1.g)) * (.65 + n3.b * .7); fo = mix(fo, vec3(.26,.15,.05), smoothstep(.72, .8, n3.g) * .7);
        vec3 c = mix(gr, fo, smoothstep(.4, .75, vK.g + (n1.r - .5) * .5));
        vec3 di = mix(vec3(.20,.125,.065), vec3(.33,.23,.13), n1.b * .5 + n3.b * .5) * (.8 + n3.g * .4); di = mix(di, vec3(.34,.30,.25), smoothstep(.74, .8, n3.b) * .8);
        float pd = vK.r * 8. + (n1.b - .5) * 1.4 + (n3.g - .5) * .7; c = mix(di, c, smoothstep(1.4, 2.5, pd));
        float fw = .5 + .5 * sin(vP.x * 4.2); c = mix(c, mix(vec3(.11,.065,.035), vec3(.25,.155,.085), fw) * (.8 + n3.b * .4), smoothstep(.3, .7, vK.b));
        float sd = smoothstep(3.1, 1.9, vP.y + (n1.r - .5) * 1.6); c = mix(c, mix(vec3(.60,.47,.29), vec3(.74,.61,.41), n1.b) * (.86 + n3.b * .22) * mix(.5, 1., smoothstep(-.6, .7, vP.y)), sd);
        float st = texture2D(tN, vec2(vP.x + vP.z, vP.y * 2.6) * .05).a; rk = smoothstep(.86, .70, up + (n1.g - .5) * .16); rk = max(rk, smoothstep(27., 38., vP.y + n1.r * 9.) * smoothstep(1.2, 2.6, pd) * .9); c = mix(c, mix(vec3(.13,.115,.105), vec3(.36,.335,.30), st * .75 + n3.b * .35), rk);
        float sn = smoothstep(43., 49., vP.y + (n1.r - .5) * 9.) * smoothstep(.55, .74, up + (n3.b - .5) * .12); c = mix(c, vec3(.83,.88,.95) * (.9 + n3.b * .14), sn); rk *= 1. - sn;
        c *= 1. + near * ((n4.b - .5) * .55 + (n4.a - .5) * .4) * (1. - sn * .7); diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', `vec2 uq = vP.xz * .23; float e0 = texture2D(tN, uq).b, e1 = texture2D(tN, uq + vec2(.006, 0.)).b, e2 = texture2D(tN, uq + vec2(0., .006)).b; normal = normalize(normal + (viewMatrix * vec4((e0 - e1) * (1.3 + rk * 3.), 0., (e0 - e2) * (1.3 + rk * 3.), 0.)).xyz);`);
  };
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; G.scene.add(o);
}

/* ---------- paving --------------------------------------------------------- */
const rects = [], strips = [];
const pave = (x0, z0, x1, z1) => rects.push([x0, z0, x1, z1]);
export function drawPlan(g, s, soft) { g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = 'round'; for (const [a, b, c, d] of rects) g.fillRect((a + 200) * s, (b + 200) * s, (c - a) * s, (d - b) * s); for (const [pts, w, closed] of strips) { g.lineWidth = w * s; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + 200) * s, (p[1] + 200) * s)); if (closed) g.closePath(); g.stroke(); } }
function paved() { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); drawPlan(g, 1024 / 400); const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; }
function canvasTex(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
const speck = (g, w, h, base, sp, n) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${pick(sp)},${rand(.05, .3)})`; g.fillRect(rand(w), rand(h), rand(1, 3), rand(1, 3)); } };
function ribbon(pts, w, y, tex, vScale, closed) {
  const P = [], U = [], I = [], n = pts.length; let L = 0;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) { const p = pts[i % n], a = closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)], b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)]; let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l; if (i) { const q = pts[(i - 1) % n]; L += Math.hypot(p[0] - q[0], p[1] - q[1]); } for (const s of [-1, 1]) { const x = p[0] - dz * s * w / 2, z = p[1] + dx * s * w / 2; P.push(x, ground(x, z) + y, z); U.push(s * .5 + .5, L / vScale); } if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, tex); m.receiveShadow = true; G.scene.add(m);
}
const quad = (x0, z0, x1, z1, y, mat, rep = 4) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * (x1 - x0) / rep, u.getY(i) * (z1 - z0) / rep); const m = new THREE.Mesh(g, mat); m.position.set((x0 + x1) / 2, Y + y, (z0 + z1) / 2); m.receiveShadow = true; G.scene.add(m); };
const matOf = (map, i) => new THREE.MeshStandardMaterial({ map, roughness: .92, envMapIntensity: .4, polygonOffset: true, polygonOffsetFactor: -i, polygonOffsetUnits: -i });
const inset = (r, hx, hz, k = 7) => { const o = []; for (const [cx, cz, a0] of [[hx - r, hz - r, 0], [-hx + r, hz - r, 1], [-hx + r, -hz + r, 2], [hx - r, -hz + r, 3]]) for (let i = 0; i <= k; i++) { const a = (a0 + i / k) * Math.PI / 2; o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } const f = []; o.forEach((p, i) => { const q = o[(i + 1) % o.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(d / 4)); for (let j = 0; j < n; j++) f.push([lerp(p[0], q[0], j / n), lerp(p[1], q[1], j / n)]); }); return f; };
export const RING = inset(9, 40, 34);
function roads() {
  const asp = canvasTex(256, 512, (g, w, h) => { speck(g, w, h, '#55575a', ['20,20,22', '150,150,150', '90,90,92'], 9000); g.strokeStyle = 'rgba(30,30,32,.35)'; for (let i = 0; i < 5; i++) { g.beginPath(); let x = rand(w), y = rand(h); g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x += rand(-22, 22), y += rand(8, 30)); g.stroke(); } g.fillStyle = '#e3b23a'; g.fillRect(w / 2 - 8, 0, 5, h); g.fillRect(w / 2 + 3, 0, 5, h); g.fillStyle = 'rgba(235,232,222,.85)'; g.fillRect(9, 0, 5, h); g.fillRect(w - 14, 0, 5, h); });
  const plain = canvasTex(256, 256, (g, w, h) => speck(g, w, h, '#55575a', ['20,20,22', '150,150,150', '90,90,92'], 5000)), lot = canvasTex(256, 256, (g, w, h) => { speck(g, w, h, '#4e5053', ['20,20,22', '140,140,140'], 5000); g.fillStyle = 'rgba(240,238,228,.9)'; g.fillRect(0, 0, 6, h * .82); });
  const walk = canvasTex(256, 256, (g, w, h) => { speck(g, w, h, '#b3aca0', ['90,85,78', '220,215,205'], 4000); g.strokeStyle = 'rgba(80,74,66,.65)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h); }), plaza = canvasTex(256, 256, (g, w, h) => { speck(g, w, h, '#a89a86', ['80,70,60', '215,205,190'], 3000); for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) { g.fillStyle = `hsla(${rand(18, 36)},${rand(14, 30)}%,${rand(50, 66)}%,.55)`; const X = (x + (y % 2) / 2) * w / 4 - w / 8, H2 = h / 8; g.fillRect(X + 2, y * H2 + 2, w / 4 - 4, H2 - 4); } });
  const zebra = canvasTex(128, 128, (g, w, h) => { speck(g, w, h, '#55575a', ['20,20,22', '150,150,150'], 1200); g.fillStyle = 'rgba(240,238,230,.92)'; g.fillRect(0, h * .1, w, h * .42); });
  const A = matOf(asp, 3), W = matOf(walk, 2), PZ = matOf(plaza, 1), PL = matOf(plain, 5), ZB = matOf(zebra, 6), LT = matOf(lot, 2);
  const main = [], farmRoad = []; for (let x = -40; x <= 84; x += 4) main.push([x, 0]);
  ribbon(inset(12.6, 44.8, 38.8), 2.6, .03, W, 2.6, 1); ribbon(inset(5, 35.2, 29.2), 2.6, .03, W, 2.6, 1); for (const z of [-4.8, 4.8]) { const l = []; for (let x = -36; x <= 36; x += 4) l.push([x, z]); ribbon(l, 2.6, .03, W, 2.6); }
  ribbon(RING, 7, .045, A, 14, 1); ribbon(main, 7, .05, A, 14); for (const x of [-40, 40]) quad(x - 3.6, -3.6, x + 3.6, 3.6, .062, PL);
  for (const x of [-40, 40]) for (const z of [-5.4, 5.4]) quad(x - 3.2, z - 1.3, x + 3.2, z + 1.3, .07, ZB, .9); for (const x of [-34.4, 34.4, -10]) { const g = new THREE.PlaneGeometry(6.4, 2.6).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 2.9, u.getX(i) * 7.1); const m = new THREE.Mesh(g, ZB); m.position.set(x, Y + .07, 0); m.receiveShadow = true; G.scene.add(m); for (let i = 0; i < u.count; i++) { const a = u.getX(i); u.setXY(i, 0, u.getY(i)); } }
  quad(-34, -28, 34, -6, .012, PZ, 3); quad(0, 6, 34, 28, .012, PZ, 3); quad(-34, 6, 0, 16, .014, LT, 3); quad(-34, 16, 0, 28, .012, PZ, 3); pave(-46.5, -40.5, 46.5, 40.5); pave(44, -4, 85, 4); pave(100, -34, 122, -14);
}

/* ---------- placing things ------------------------------------------------ */
const st = (name, x, z, yaw = 0, { color, y = ground(x, z), s = 1, owner, col = true, cap = 8, foliage } = {}) => { Batch.of(name, { cap, tint: !!color, foliage }).put(Batch.of(name).add(color && C(color)), x, y, z, yaw, s); if (col) return addStatic(name, x, y, z, yaw, owner, s); };
const pr = (type, x, z, yaw = 0, o = {}) => addProp(type, x, (o.y ?? ground(x, z)) + .01, z, yaw, o);
const PI = Math.PI, CARS = ['#c8402f', '#2f6f9f', '#e0b030', '#4f8a5a', '#e8e4da', '#7a4f8f', '#d8782f'];
function town() {
  const B = (...a) => st(...a);
  B('townhall', 0, -20, 0, { owner: { kind: 'roof', n: 'Town Hall' } }); B('china', -22, -16.5, 0, { owner: { kind: 'roof', n: 'Fine China' } }); G.shops.push({ n: 'Fine China', x: -22, z: -16.5, hx: 6, hz: 4.5 }); shops();
  const houses = [['house1', -30, -49, 0, '#e9d9b0'], ['house2', -11, -49, 0, '#a9c3c9'], ['house1', 26, -49, 0, '#b7c4a0'], ['house2', 45, -49, 0, '#e3b7a0'], ['house2', -55, -20, PI / 2, '#d9c2d6'], ['house1', -55, 19, PI / 2, '#9fb8cf'], ['house1', -22, 49, PI, '#d8a78a'], ['house2', 27, 50, PI, '#e6dfc4'], ['house1', 56, -21, -PI / 2, '#c9d6b4'], ['house2', 56, 21, -PI / 2, '#efc98a']];
  houses.forEach(([n, x, z, yaw, c], i) => {
    B(n, x, z, yaw, { color: c, owner: { kind: 'roof', n: 'a perfectly nice house' } }); const f = (a, b) => [x + Math.cos(yaw) * a + Math.sin(yaw) * b, z - Math.sin(yaw) * a + Math.cos(yaw) * b], w = n === 'house1' ? 5 : 4.5;
    pave(x - 6, z - 5, x + 6, z + 5); const P = (t, a, b, r = 0, o) => { const q = f(a, b); return pr(t, q[0], q[1], yaw + r, o); };
    P('gnome', -w + 1, 6, .4); P('mailbox', 1.6, 8.2, 0); P('trashcan', w + (n === 'house2' ? 5.6 : 1.2), 4.4); P('flowerpot', -2.9, 5.7 - (n === 'house1' ? 0 : .5)); P('flowerpot', 2.1, 4.6);
    for (const k of [-4.4, -2]) P('picket', k - .6, 8.4); for (const k of [3.6, 6]) P('picket', k, 8.4); if (i % 2) P(i % 4 === 1 ? 'pickup' : 'car', 6.6, 6.6, i % 3 ? PI : 0, { color: C(CARS[i % 7]) }); if (i % 3 === 0) P('barrow', -5.6, 3.5, 1); if (i % 4 === 2) P('chair', -3, 7), P('cafetable', -1.7, 7.2); st('bush', ...f(-4.3, 4.6), i, { col: false, foliage: true, cap: 64 }); st('bush', ...f(4.2, 4.4), i * 2, { col: false, foliage: true });
  });
  // street furniture
  for (const [x, z] of [[-30, 5.6], [-18, 5.6], [-2, 5.6], [14, 5.6], [28, 5.6], [-30, -5.6], [-14, -5.6], [12, -5.6], [28, -5.6]]) pr('lamp', x, z);
  for (const [x, z, r] of [[-24, 5.4, 0], [8, 5.4, 0], [22, 5.4, 0], [-8, -6.4, PI], [8, -6.4, PI], [31, -9, -PI / 2]]) pr('bench', x, z, r + PI);
  for (const [x, z] of [[-21, 5.5], [5, 5.5], [25.5, 5.5], [-11, -5.7], [11, -7], [33.6, 12], [-33.6, 18], [-33.6, -12], [44.4, -14], [-44.4, 14], [15, 37.6], [-12, -37.6]]) pr('trashcan', x, z);
  for (const [x, z, r] of [[-35.4, 5.4, PI], [35.4, -5.4, 0], [35.4, 5.4, PI / 2], [-35.4, -5.4, -PI / 2]]) G.lights.push(pr('trafficlight', x, z, r));
  pr('sign_stop', -44.5, 5, -PI / 2); pr('sign_stop', 44.5, -5, PI / 2); pr('sign_boar', 62, -4.6, PI / 2); pr('sign_boar', 74, 4.6, -PI / 2); pr('sign_boar', 9, -39.6, 0); pr('sign_boar', -47, 5.2, -PI / 2); pr('sign_town', 60, 6.5, PI / 2); pr('sign_town', -49, -4.5, -PI / 2);
  for (const [x, z] of [[6.5, 5.6], [-34, -6.5], [34, 14], [44.6, 12], [-6, 37.8]]) pr('hydrant', x, z);
  // road works: twelve cones guarding nothing at all
  for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; G.cones.push(pr('cone', 17 + Math.cos(a) * 3.2 * (1 + (i % 2) * .16), -.1 + Math.sin(a) * 2.3)); } pr('barrow', 17, 0, .7); pr('anvil', 16, -.8, .4);
  // car park, trolleys and gas bottles
  for (let i = 0; i < 9; i++) pr('cart', -9.4 + (i % 3) * .8, 14.4 - (i / 3 | 0) * 1.25, PI + rand(-.1, .1)); pr('cart', -20, 9, 1); pr('cart', -15, 7.8, 2.2); pr('cart', -27, 13.6, .5);
  for (const [i, x] of [[0, -31], [1, -28], [2, -22], [3, -13]]) pr(i === 2 ? 'pickup' : 'car', x + .1, 9.6, i % 2 ? PI : 0, { color: C(CARS[i + 1]) }); for (let i = 0; i < 4; i++) pr('propane', -29.6 + i * .55, 17.2); for (let i = 0; i < 6; i++) pr('crate', -31.6 + (i % 3) * .95, 19 + (i / 3 | 0) * .02, 0, { y: Y + (i / 3 | 0) * .83 }); for (let i = 0; i < 8; i++) pr('melon', -8.2 + (i % 4) * .62, 16.2 - (i / 4 | 0) * .55);
  // café terrace
  for (const [x, z] of [[6, 11], [10.5, 9.6], [15, 11.2], [20, 9.8], [25, 11.4]]) { pr('cafetable', x, z); pr('parasol', x + .75, z + .75); for (const a of [0, PI]) pr('chair', x + Math.sin(a) * 1.05, z + Math.cos(a) * 1.05, a); } pr('loo', 31.5, 25.6, PI); pr('loo', 29.9, 25.6, PI);
  // bakery corner & plaza
  st('bigbutton', 6.5, -7.2, 0, { owner: { kind: 'button', n: 'Button' } }); st('statue', -11.6, -10, 0, { owner: { kind: 'statue', n: 'Mayor Prudence' } }); for (const [x, z] of [[14.8, -11.6], [27.4, -11.6], [-14, -11.4], [-30, -11.4], [11, -12]]) pr('flowerpot', x, z); for (let i = 0; i < 3; i++) pr('barrel', 29.5 + (i % 2) * .75, -16 - i * .72); st('trampoline', 30, -23.5, 0, { owner: { kind: 'tramp' } }); G.truffleSpots.push([0, Y + 17.4, -20.3], [30, Y + 8.5, -23.5]);
  // the china shop, tastefully overstocked
  const cx = -22, cz = -16.5, fy = Y + .13; for (const x of [-3.4, 3.4]) for (const k of [-1.1, 1.1]) pr('pane', cx + x + k, cz + 4.5, 0, { y: Y + .56 });
  for (const x of [-5, -3.2, -1.4, .4]) { pr('shelf', cx + x, cz - 4, 0, { y: fy }); for (const h of [.14, .7, 1.26, 1.82]) for (const k of [-.45, 0, .45]) pr(pick(['plates', 'vase1', 'vase2', 'plates']), cx + x + k, cz - 3.98, rand(6), { y: fy + h }); }
  for (const [x, z] of [[-3.6, 0], [0, .6], [3.4, .4], [-3.4, 2.6]]) { pr('cafetable', cx + x, cz + z, 0, { y: fy }); pr(pick(['vase1', 'vase2']), cx + x + .18, cz + z, 0, { y: fy + .8 }); pr('plates', cx + x - .18, cz + z + .1, 0, { y: fy + .8 }); } pr('sofa', cx + 4.6, cz + 2.6, -PI / 2, { y: fy }); pr('floorlamp', cx + 5.4, cz + .8, 0, { y: fy }); pr('floorlamp', cx - 5.4, cz + 3.6, 0, { y: fy }); for (const x of [2.6, 3.5, 4.4]) pr(pick(['vase1', 'vase2', 'plates']), cx + x, cz - 2.9, 0, { y: Y + 1.21 }); st('rug', cx + 1, cz + 1.6, 0, { y: fy, col: false }); G.truffleSpots.push([cx + 5.2, fy + .5, cz - 3.9]);
  // bunting across the plaza, washing between two houses
  const fl = ['#e8483a', '#f6c52e', '#3f9fd6', '#f7f1e2', '#4fa860']; for (const [a, b] of [[[-14, -5.6], [12, -5.6]], [[-2, 5.6], [14, 5.6]]]) G.ropes.push(new Rope(V(a[0], Y + 3.3, a[1]), V(b[0], Y + 3.3, b[1]), 22, fl, 1.09)); G.ropes.push(new Rope(V(-20, Y + 2.3, -47), V(-17, Y + 2.3, -55), 9, ['#f7f1e2', '#d9e6ef', '#efc9c9'], 1.06, true));
  for (let i = 0; i < 7; i++) st('powerpole', 48 + i * 15, 8.2, PI / 2, { cap: 16 }); wires();
}
/** Fill the four hollow shops. Local coordinates: a runs along the shop front, b towards the street. */
const FY = Y + .13, ITEMS = ['plates', 'vase1', 'vase2'];
function shop(name, n, x, z, yaw, w, d, fill) {
  st(name, x, z, yaw, { owner: { kind: 'roof', n } }); G.shops.push({ n, x, z, hx: w / 2, hz: d / 2 }); const c = Math.cos(yaw), s = Math.sin(yaw), at = (a, b) => [x + c * a + s * b, z - s * a + c * b], k = Math.floor((w / 2 - 1.6) / 2.2), mid = (1.15 + w / 2 - .25) / 2;
  for (const q of [-1, 1]) for (let i = 0; i < k; i++) pr('pane', ...at(q * (mid - k * 1.1 + 2.2 * i + 1.1), d / 2 - .125), yaw, { y: Y + .56 });
  fill((t, a, b, r = 0, y = 0, o) => pr(t, ...at(a, b), yaw + r, { y: FY + y, ...o }), (t, a, b, r = 0, y = 0) => st(t, ...at(a, b), yaw + r, { y: FY + y, owner: { kind: 'shelf' } }), (t, a, b, y = 0) => { const q = at(a, b); G.snacks.push([t, q[0], FY + y, q[1]]); }, (a, b, y = 0) => { const q = at(a, b); return V(q[0], FY + y, q[1]); }, yaw);
}
function shops() {
  shop('market', 'Trotter Mart', -18, 22, PI, 17, 12, (P, S, eat, at) => {
    for (const b of [-.4, -3]) for (const a of [-5.6, -2.8, 0]) P('gondola', a, b); S('freezer', -4.6, -5.3); S('freezer', -1, -5.3); S('checkout', 4.6, 2.2); S('checkout', 4.6, -.4); S('melonstand', 6.6, -3.9, PI / 2); for (let i = 0; i < 6; i++) P('melon', 6.35 + (i % 2) * .55, -4.6 + (i / 2 | 0) * .7, 0, .58);
    for (const [k, b] of [[-6.2, 3.3], [2.2, 3.6]]) for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - r; i++) P('tin', k + (i + r / 2) * .34, b, 0, r * .365); for (let i = 0; i < 6; i++) P('cereal', -2.4 + (i % 3) * .5, 4, 0, (i / 3 | 0) * .63); P('cart', 7.4, 4.4, .4); eat('chilli', 4.4, -.4, 1.02); eat('bun', 5.0, 2.2, 1.02); eat('chilli', 2.6, -5.2); });
  shop('bakery', 'Buns of Steel', 21, -17, 0, 11, 9, (P, S, eat) => {
    S('counter', -.6, -1.4); S('oven', -3.6, -3.7); S('melonstand', 3.7, -1.2, PI / 2); P('cake', 3.7, -1.2, 0, .58); P('shelf', 1.6, -4.1); P('shelf', 3.6, -4.1); for (let i = 0; i < 6; i++) P('loaf', 1.15 + (i % 3) * .45 + (i / 3 | 0) * 2, -4.05, 0, .72); for (let i = 0; i < 3; i++) P('loaf', -1.9 + i * .5, -1.4, .3, 1.08); for (let i = 0; i < 6; i++) P('dumbbell', -4.3 + (i % 2) * .8, .4 + (i / 2 | 0) * .7); P('bench', -4.6, 2.9, PI / 2); eat('bun', -.4, -1.3, 1.08); eat('bun', .1, -1.3, 1.08); eat('bun', .6, -1.3, 1.08); });
  shop('cafe', 'Café Oink', 11, 19, PI, 11, 9, (P, S, eat, at, yaw) => {
    S('counter', -2.4, -2.6); S('espresso', -3.2, -2.6, 0, 1.07); S('jukebox', 3.9, -3.7); G.jukebox = at(3.9, -3.7); for (const [a, b] of [[-3.6, 1.8], [2.6, 1.6], [3.4, -.9]]) { P('cafetable', a, b); P('chair', a, b - 1, 0); P('chair', a, b + 1, PI); P('plates', a + .1, b, 0, .8); } P('sofa', -4.4, .2, PI / 2); P('floorlamp', -4.8, -1.2); eat('mug', -1.9, -2.5, 1.08); eat('mug', -1.4, -2.5, 1.08); eat('mug', 2.7, 1.7, .82); });
  shop('hats', 'Hats & Gravel', 24.5, 19, PI, 9.5, 9, (P, S, eat, at, yaw) => {
    ['p_straw', 'p_tophat', 'p_cap', 'p_bucket', 'crown'].forEach((h, i) => { const a = -3.4 + i * 1.7; S('hatstand', a, -3.3); G.hats.push({ model: h, pos: at(a, -3.3, 1.02), yaw }); }); S('gravel', -2.4, 1.2, 0, -.06); S('gravel', 2.9, 2.2, 1, -.2); S('counter', 1.9, -.6); for (let i = 0; i < 3; i++) P('barrel', -4 + i * .75, -1.2); P('barrow', -.4, 1.6, .5); });
}
function wires() { const p = []; for (let i = 0; i < 6; i++) for (const k of [-1.1, 1.1]) for (let j = 0; j < 10; j++) for (const u of [j / 10, (j + 1) / 10]) p.push(48 + (i + u) * 15, Y + 8.6 - Math.sin(u * PI) * .9, 8.2 + k); G.scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), new THREE.LineBasicMaterial({ color: 0x25221f }))); }

function farm() {
  const F = FARM, line = (x0, z0, x1, z1, gap) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 2.42), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const k = (i + .5) / n, x = lerp(x0, x1, k), z = lerp(z0, z1, k); if (gap && Math.hypot(x - gap[0], z - gap[1]) < gap[2]) continue; G.farmFence.push(pr('fence', x, z, yaw)); } };
  line(F.x0, F.z0, F.x1, F.z0); line(F.x1, F.z0, F.x1, F.z1); line(F.x1, F.z1, F.x0, F.z1, [112, 34, 3]); line(F.x0, F.z1, F.x0, 4.5); line(F.x0, -4.5, F.x0, F.z0); for (const z of [-2.4, 0, 2.4]) G.farmFence.push(pr('fence', F.x0, z * .98, PI / 2));
  // the pen where our hero has been "resting"
  line(90, 12, 102, 12); line(90, 24, 102, 24); line(90, 12, 90, 24); line(102, 12, 102, 24); pr('trough', 93, 22.6, 0); pr('hay', 100, 22.4, .3); G.spawn = V(96, 0, 18);
  st('barn', 112, -24, 0, { owner: { kind: 'roof', n: 'the barn' } }); st('silo', 124.5, -28, 0, { owner: { kind: 'roof', n: 'the silo' } }); st('house2', 92, -27, 0, { color: '#f0e2b6', owner: { kind: 'roof', n: 'the farmhouse' } }); pave(86, -32, 102, -21); st('coop', 90, -9, PI / 2, { owner: { kind: 'roof', n: 'the coop' } }); st('windmill', 135, -4, -PI / 2, { owner: { kind: 'static' } });
  const wb = mesh('blades'); wb.position.set(135 - 2.7, Y + 8.8, -4); G.scene.add(wb); const b = G.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(wb.position.x, wb.position.y, wb.position.z)); b.userData = { kind: 'mill' }; for (const [k, h, p, r] of packs.blades.col) G.world.createCollider(colliderOf([k, [h[0], h[1], .8], p, r]).setRestitution(.6), b);
  const qa = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -PI / 2), qb = new THREE.Quaternion(); let ang = 0; G.mill = { speed: .9 }; G.updaters.push(dt => { ang += dt * G.mill.speed; wb.quaternion.copy(qa).multiply(qb.setFromAxisAngle(V(0, 0, 1), ang)); b.setNextKinematicRotation(wb.quaternion); });
  st('trampoline', 131.1, -4, 0, { owner: { kind: 'tramp' } }); pr('tractor', 104, -8, .5); pr('pickup', 88, 1, PI / 2 + .1, { color: C('#5f8fa8') });
  for (const [x, z, y, r] of [[107.3, -26, 0, 0], [108.6, -26, 0, 0], [107.9, -26, .57, .1], [116.5, -20, 0, PI / 2], [116.5, -21.5, 0, PI / 2], [116.5, -20.7, .57, PI / 2], [102, -14, 0, .4], [120.5, -13, 0, 1], [121.7, -13.6, 0, .8], [121, -13.3, .57, 1.1], [108.4, -29, 3.1, 0], [108.4, -22, 3.1, 0]]) pr('hay', x, z, r, { y: Y + y + .01 });
  for (const [x, z] of [[126, 4], [129, 6.5], [127.4, 8.6], [84.6, 30]]) pr('roundbale', x, z, rand(3)); for (let i = 0; i < 6; i++) pr('churn', 98.4 + (i % 3) * .6, -18.8 + (i / 3 | 0) * .6); for (let i = 0; i < 10; i++) pr('pumpkin', 86 + (i % 5) * 1.3, 27 + (i / 5 | 0) * 1.6 - 1.4); pr('barrow', 104, 6, 2); pr('trough', 122, -6, .2); pr('trough', 128, -19, PI / 2); for (let i = 0; i < 4; i++) pr('barrel', 118.8 + (i % 2) * .8, -16.2 - (i / 2 | 0) * .8); for (let i = 0; i < 5; i++) pr('crate', 105 + (i % 3) * .9, -15.6, 0, { y: Y + (i / 3 | 0) * .83 }); pr('propane', 97.6, -21.6); pr('propane', 98.2, -21.7); pr('scarecrow', 122, 22, .3); pr('scarecrow', 110, 27, -.4); pr('anvil', 106.5, -14.4);
  for (let x = 106; x < 139; x += 2.3) for (let z = 14.5; z < 32; z += 2.6) if (Math.hypot(x - 122, z - 22) > 2 && Math.hypot(x - 110, z - 27) > 2) st('corn', x + rand(-.3, .3), z + rand(-.3, .3), rand(6), { col: false, foliage: true, cap: 128 });
  G.truffleSpots.push([108.6, Y + 4.1, -25.5]);
}
function park() {
  const c = [-92, 60]; st('fountain', ...c, 0, { owner: { kind: 'fountain' } }); G.updaters.push(() => { if (G.player.pos.distanceToSquared(V(c[0], Y, c[1])) < 3600) for (let i = 0; i < 2; i++) { const a = rand(6.28); G.fx.add(c[0], Y + 2.3, c[1] + .55, Math.cos(a) * rand(.5, 1.1), rand(3, 4.4), Math.sin(a) * rand(.5, 1.1), { life: 1, size: rand(.08, .17), c: [.8, .93, .98], a: .75, g: 9, drag: .2 }); } });
  for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI + .5; pr('bench', c[0] + Math.sin(a) * 5.6, c[1] + Math.cos(a) * 5.6, a + PI); } st('gazebo', -108, 70, 0, { owner: { kind: 'roof', n: 'the gazebo' } }); G.truffleSpots.push([-108, Y + 5.4, 70]);
  st('trampoline', -103, 64.6, 0, { owner: { kind: 'tramp' } }); st('trampoline', -80, 73, 0, { owner: { kind: 'tramp' } }); st('slide', -78, 52, .4, { owner: { kind: 'slide' } }); st('swingframe', -84, 44, .2); swings(-84, 44, .2); seesaw(-94, 43, 1.2); roundabout(-104, 50);
  for (const [x, z, r] of [[-86, 76, .3], [-94, 79, -.2], [-76, 62, 1.4], [-112, 58, 1]]) { pr('picnic', x, z, r); pr('melon', x + .2, z, 0, { y: Y + .8 }); pr('plates', x - .4, z + .1, 0, { y: Y + .8 }); } for (const [x, z] of [[-83, 62], [-100, 74], [-88, 48], [-99, 57]]) pr('trashcan', x, z); pr('beachball', -90, 70, 0, { y: Y + 1 }); for (const [x, z] of [[-85, 57], [-98.6, 66], [-96, 53]]) pr('gnome', x, z, rand(6)); pr('barrow', -81, 57, 1); for (const [x, z] of [[-80, 48], [-97, 82], [-114, 63], [-72, 56]]) pr('lamp', x, z);
  for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = 8 + R() * 17; st('flowers', c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, a, { col: false, foliage: true, cap: 96 }); }
}
function swings(x, z, yaw) { for (const k of [-.95, .95]) { const w = pr('swing', x + Math.cos(yaw) * k, z - Math.sin(yaw) * k, yaw, { y: Y + 2.6 }); const j = RAPIER.JointData.revolute(vec(x + Math.cos(yaw) * k, Y + 2.58, z - Math.sin(yaw) * k), vec(0, 0, 0), vec(Math.cos(yaw), 0, -Math.sin(yaw))); G.world.createImpulseJoint(j, G.staticBody, w.body, true); w.fixed = true; } }
function seesaw(x, z, yaw) {
  st('seesawbase', x, z, yaw); const m = mesh('seesaw'); G.scene.add(m); const b = G.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, Y + .72, z).setRotation(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw)).setAngularDamping(.6)); b.userData = { kind: 'seesaw' }; G.world.createCollider(RAPIER.ColliderDesc.cuboid(.2, .045, 2.3).setMass(30).setFriction(.9), b); const ax = vec(Math.cos(yaw), 0, -Math.sin(yaw)); G.world.createImpulseJoint(RAPIER.JointData.revoluteWithAxes(vec(x, Y + .72, z), vec(0, 0, 0), ax, vec(1, 0, 0)), G.staticBody, b, true);
  G.updaters.push(() => { const t = b.translation(), r = b.rotation(); m.position.set(t.x, t.y, t.z); m.quaternion.set(r.x, r.y, r.z, r.w); });
}
function roundabout(x, z) {
  const m = mesh('roundabout'); m.position.set(x, Y, z); G.scene.add(m); const b = G.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, Y, z)); b.userData = { kind: 'spinner' }; G.world.createCollider(RAPIER.ColliderDesc.cylinder(.08, 1.7).setTranslation(0, .3, 0).setFriction(1.4), b); let a = 0; G.spinner = { pos: V(x, Y, z), w: .5 };
  G.updaters.push(dt => { const s = G.spinner; s.w = lerp(s.w, .5, dt * .12); a += s.w * dt; m.quaternion.setFromAxisAngle(V(0, 1, 0), a); b.setNextKinematicRotation(m.quaternion); });
}
function mountain() {
  const [px, pz] = T.peak, y = ground(px, pz); st('ramp', px, pz - .5, 0, { owner: { kind: 'ramp' } }); st('cabin', px - 5.6, pz + 1.5, PI / 2, { s: .8, owner: { kind: 'roof', n: 'the summit hut' } }); for (const [x, z] of [[6, 3], [6.6, -.6], [4.4, 5.8]]) pr('boulder', px + x, pz + z, 0, { y: y + 1.45 }); pr('bench', px + 4, pz - 5, .6); pr('gnome', px + 2.8, pz + 1, .3); G.truffleSpots.push([px + 6.6, y + .8, pz - 4.4]);
  const sp = T.spiral; for (let i = 4; i < 54; i += 3) { const [x, z] = sp[i], a = i * 2.4; const ox = x + Math.cos(a) * 9, oz = z + Math.sin(a) * 9; st('rock' + i % 3, ox, oz, a, { s: .7 + hash(i) * .7, y: ground(ox, oz) - .2, cap: 64 }); } for (const i of [12, 24, 36]) { const [x, z] = sp[i]; pr('crate', x + 1, z); pr('barrel', x - 1, z + .6); } pr('sign_boar', sp[2][0] + 3, sp[2][1] + 1, .3);
}
function lake() {
  const d = [21, 78]; st('dock', d[0], d[1], 0, { y: 4.35 }); for (const [x, z, r] of [[25.5, 84, 1], [16, 86, 2.4], [48, 100, .5]]) pr('boat', x, z, r, { y: 3.6 }); for (let i = 0; i < 7; i++) pr('duck', 34 + Math.cos(i * 2) * 14, 104 + Math.sin(i * 2) * 13, i, { y: 3.8 }); G.fishSpot = V(21, 4.42, 91.4); pr('barrel', 20.2, 80, 0, { y: 4.42 }); pr('crate', 21.9, 82, 0, { y: 4.42 });
  for (let i = 0; i < 46; i++) { const a = R() * 6.28, x = LAKE.x + Math.cos(a) * 44, z = LAKE.z + Math.sin(a) * 35.5, y = ground(x, z); if (y < 4.4 && y > 2.6 && Math.hypot(x - 21, z - 80) > 6) st('reed', x, z, a, { col: false, foliage: true, cap: 64 }); } st('palm', 32.5, 117, 1, { foliage: true, col: false, cap: 16 }); pr('gnome', 35.5, 114.6, -1); G.truffleSpots.push([33.5, 6, 116]); st('rock0', 37, 118, 0, { s: .6 });
}
function beach() {
  for (const [x, z] of [[124, 98], [134, 92], [116, 110], [140, 80], [108, 118], [-70, 138], [-40, 152], [150, 40]]) { const y = ground(x, z); if (y > .6) { st('palm', x, z, x, { foliage: true, col: false, cap: 16 }); } } for (const [x, z] of [[128, 100], [132, 96], [122, 106]]) { pr('parasol', x, z); pr('chair', x + 1, z + .4, 2); } addProp('beachball', 126, ground(126, 103) + 1.1, 103); addProp('beachball', 137, ground(137, 88) + 1.1, 88); pr('boat', 136, 101, .6, { y: Math.max(.2, ground(136, 101)) }); pr('loo', 118, 100, -1); G.truffleSpots.push([139, Math.max(ground(139, 90), 0) + .8, 90]);
}

/* ---------- the Ham Fair, airstrip and stunt ramps ------------------------ */
const FAIR = { lane: [70, 62], pitch: [85.4, 53.5], keys: [80, 78.4] };
function fair() {
  st('fairsign', 84.5, 44, PI, { owner: { kind: 'sign' } }); st('lane', ...FAIR.lane, 0, { owner: { kind: 'lane' } }); G.pinSpot = []; for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) G.pinSpot.push([FAIR.lane[0] + (k - r / 2) * .72, Y + .05, FAIR.lane[1] + 4.6 + r * .85]);
  const [px, pz] = FAIR.pitch; quad(px - 10, pz - 6, px + 10, pz + 6, .02, new THREE.MeshStandardMaterial({ color: 0x4f8a3c, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), 4); for (const [a, b, c, d] of [[-10, -6, 10, -5.8], [-10, 5.8, 10, 6], [-10, -6, -9.8, 6], [9.8, -6, 10, 6], [-.1, -6, .1, 6]]) quad(px + a, pz + b, px + c, pz + d, .035, new THREE.MeshStandardMaterial({ color: 0xf3efe6, polygonOffset: true, polygonOffsetFactor: -4 }), 4); st('goal', px - 9.6, pz, PI / 2, { owner: { kind: 'goal' } }); st('goal', px + 9.6, pz, -PI / 2, { owner: { kind: 'goal' } }); G.goals = [[px - 9.6, pz, -1], [px + 9.6, pz, 1]]; G.pitch = V(px, Y, pz);
  pave(px - 10, pz - 6, px + 10, pz + 6); pave(67, 52, 73, 72); pave(74.5, 76.4, 85.5, 80.4); G.pianoKeys = []; ['#d8432f', '#e2812a', '#f2c12f', '#6fb044', '#3fa7a0', '#3f7fbf', '#7a5fc0', '#d95f9a'].forEach((c, i) => { const x = 75.4 + i * 1.34; st('pianokey', x, FAIR.keys[1], 0, { color: c, cap: 8, owner: { kind: 'pianokey', i } }); G.pianoKeys.push(x); });
  for (const [x, z, r] of [[80, 65, 0], [87, 65, 0]]) { st('stall', x, z, r, { owner: { kind: 'roof', n: 'a hot dog stand' } }); G.snacks.push(['bun', x - .6, Y + 1.08, z + .95], [x < 84 ? 'chilli' : 'mug', x + .6, Y + 1.08, z + .95]); pr('barrel', x + 2.3, z + .4); } for (const [x, z] of [[77, 70], [91, 69], [83.5, 60.6]]) { pr('picnic', x, z, x); } for (const [x, z] of [[76, 46], [94, 46], [75, 73], [92, 78]]) pr('trashcan', x, z); for (const [x, z] of [[80, 45], [89, 45], [74, 65], [92, 61], [88, 80]]) pr('lamp', x, z);
  G.ropes.push(new Rope(V(80, Y + 3.3, 45), V(74, Y + 3.3, 65), 22, ['#e8483a', '#f6c52e', '#3f9fd6', '#f7f1e2', '#4fa860'], 1.05)); G.cannons = [[63.5, 77, -1.2], [G.peak.x - 1, G.peak.z - 8.2, 0], [-46, 146, 2.6]].map(([x, z, yaw]) => { const y = ground(x, z); st('cannonbase', x, z, yaw, { y, cap: 4, owner: { kind: 'static' } }); const m = mesh('cannonbarrel'); m.position.set(x, y + 1.45, z); m.rotation.order = 'YXZ'; m.rotation.set(-.6, yaw, 0); G.scene.add(m); return { pos: V(x, y, z), m }; });
  // the big wheel: eight cars you can stand in (or fall out of)
  const wx = 100, wz = 70, hub = Y + 11.7; st('ferrisframe', wx, wz, 0, { owner: { kind: 'roof', n: 'the big wheel' } }); const w = mesh('ferriswheel'); w.position.set(wx, hub, wz); G.scene.add(w); const B = Batch.of('gondcar', { cap: 8, tint: true }), cars = ['#d8432f', '#f2c12f', '#3f7fbf', '#6fb044', '#f08fa8', '#7a5fc0', '#3fa7a0', '#e2812a'].map((c, i) => { const b = G.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(wx, hub, wz)); b.userData = { kind: 'roof', n: 'a big wheel car' }; for (const k of packs.gondcar.col) G.world.createCollider(colliderOf(k).setFriction(1), b); return { b, i: B.add(C(c)) }; }); G.wheel = { a: 0, w: .13, x: wx, z: wz, hub };
  G.updaters.push(dt => { const q = G.wheel; q.w = lerp(q.w, .13, dt * .1); q.a += q.w * dt; w.rotation.x = q.a; cars.forEach((c, i) => { const a = q.a + i * PI / 4, y = hub + Math.cos(a) * 9.2, z = wz + Math.sin(a) * 9.2; c.b.setNextKinematicTranslation(vec(wx, y, z)); B.put(c.i, wx, y, z, 0); }); });
}
function stunts() {
  st('gate', 50, 0, PI / 2, { owner: { kind: 'sign' } }); const strip = canvasTex(128, 512, (g, w, h) => { speck(g, w, h, '#5b5d60', ['20,20,22', '150,150,150'], 6000); g.fillStyle = 'rgba(240,238,228,.9)'; g.fillRect(w / 2 - 4, 30, 8, 190); g.fillRect(w / 2 - 4, 290, 8, 190); g.fillRect(4, 0, 4, h); g.fillRect(w - 8, 0, 4, h); }), l = []; for (let z = -10; z >= -64; z -= 3) l.push([72, z]); ribbon(l, 8, .04, matOf(strip, 2), 16); pave(67, -66, 77, -8); G.plane0 = pr('plane', 72, -13, PI); st('windsock', 78.4, -14, 0, { cap: 2 }); pr('crate', 79, -18); pr('barrel', 79, -20); pr('van', 97, 45.6, PI / 2 + .1); pr('propane', 79.8, -19);
  // ramp, then a flaming hoop: [x, z, heading, distance to hoop]
  G.hoops = [[57, 0, PI / 2, 13.5], [106, 57, 0, 13], [11, 73, .15, 12], [-65, 4, -PI / 2, 12.5], [124.6, 87, .28, 13], [86, 20, 0, 12]].map(([x, z, r, d], i) => { const y = ground(x, z); st('kicker', x, z, r, { y: y - .02, cap: 8, owner: { kind: 'ramp' } }); const hx = x + Math.sin(r) * (4.6 + d - 4.6), hz = z + Math.cos(r) * d, hy = Math.max(ground(hx, hz), waterAt(hx, hz, 1) - .4) + (i === 4 ? 1.7 : 0); st('hoop', hx, hz, r, { y: hy, cap: 8, owner: { kind: 'static' } }); return { p: V(hx, hy + 3.4, hz), n: V(Math.sin(r), 0, Math.cos(r)), side: 0 }; });
  G.updaters.push(() => { for (const h of G.hoops) if (h.p.distanceToSquared(G.player.pos) < 2500) for (let k = 0; k < 2; k++) { const a = rand(6.283); G.fx.add(h.p.x + Math.cos(a) * 2.1 * h.n.z, h.p.y + Math.sin(a) * 2.1, h.p.z - Math.cos(a) * 2.1 * h.n.x, rand(-.2, .2), rand(.5, 1.6), rand(-.2, .2), { life: rand(.3, .6), size: rand(.35, .7), c: pick([[1, .55, .12], [1, .8, .3], [1, .35, .08]]), a: .8, g: -3 }); } });
  // rings in the sky for anything that flies
  const gm = new THREE.MeshStandardMaterial({ color: 0xffca2e, emissive: 0xffa010, emissiveIntensity: .7, metalness: .6, roughness: .3 }), geo = new THREE.TorusGeometry(5, .42, 8, 32); G.rings = [[72, 24, -92], [58, 46, -150], [-20, 62, -140], [-96, 50, -96], [-140, 38, -20], [-92, 26, 60], [-20, 40, 120], [60, 30, 130], [120, 24, 60], [112, 30, -20]].map(([x, y, z], i, a) => { const n = a[(i + 1) % a.length], m = new THREE.Mesh(geo, gm); m.position.set(x, y, z); m.lookAt(n[0], n[1], n[2]); G.scene.add(m); return { m, p: V(x, y, z), t: 0 }; });
}
// the Pork Prix route: gate, then round the houses, the park and the fair
export const TRACK = [[50, 0], [22, 3], [-8, 0], [-36, 0], [-58, 2], [-67, 20], [-60, 41], [-42, 31], [-18, 34.6], [2, 40], [6, 58], [30, 63], [52, 50], [67, 38], [67, 12], [50, 0]];
/* ---------- forest with two levels of detail ------------------------------- */
function forest(mask) {
  const list = [], n = T.n, near = (x, z, a, b, r) => Math.hypot(x - a, z - b) < r, kinds = ['pine0', 'pine1', 'oak0', 'oak1', 'birch'], clear = (x, z) => near(x, z, -122, -70, 11) || near(x, z, -128, -14, 7) || near(x, z, -88, -90, 9) || near(x, z, -90, 12, 9) || near(x, z, 25, -122, 15) || Math.hypot((x - 30) / 50, (z - 113) / 42) < 1 || x > 78 && x < 146 && z > -42 && z < 38 || x > -64 && x < 64 && z > -60 && z < 58 || near(x, z, -92, 60, 24) || near(x, z, 21, 76, 8) || x > 60 && x < 111 && z > 40 && z < 87 || x > 62 && x < 82 && z < -6 && z > -88 || G.hoops.some(h => Math.hypot(x - h.p.x + h.n.x * 7, z - h.p.z + h.n.z * 7) < 13) || near(x, z, -46, 146, 7) || TRACK.some((p, i) => { const q = TRACK[i + 1]; if (!q) return false; const dx = q[0] - p[0], dz = q[1] - p[1], t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < 5; });
  const at = (x, z, k) => mask[(clamp(Math.round((z / T.size + .5) * (n - 1)), 0, n - 1) * n + clamp(Math.round((x / T.size + .5) * (n - 1)), 0, n - 1)) * 4 + k] / 255;
  const grid = new Map(), ok = (x, z, r) => { const i = Math.floor(x / 5), j = Math.floor(z / 5); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of grid.get((i + a) + ',' + (j + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < r) return false; const k = i + ',' + j; grid.set(k, [...(grid.get(k) || []), [x, z]]); return true; };
  const add = (type, x, z, s) => { const y = ground(x, z), t = { type, x, y, z, s, yaw: R() * 6.28, sh: 0 }; t.body = G.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)); t.body.userData = { kind: 'tree', ref: t }; G.world.createCollider(RAPIER.ColliderDesc.cylinder(2.2, (type[0] === 'o' ? .36 : .22) * s).setTranslation(0, 2, 0), t.body); list.push(t); };
  for (let i = 0; i < 9000 && list.length < 390; i++) { const x = -172 + R() * 340, z = -170 + R() * 335, y = ground(x, z), f = at(x, z, 1), dense = x < -62 && z < 40; if (y < 3.2 || y > 36 || clear(x, z) || at(x, z, 0) * 8 < 4) continue; if (!dense && (R() > .1 || list.length > 380)) continue; const sl = Math.abs(ground(x + 1, z) - y) + Math.abs(ground(x, z + 1) - y); if (sl > 1.1 || !ok(x, z, dense ? 4.1 : 6)) continue; add(dense ? kinds[R() < .62 ? R() * 2 | 0 : 2 + (R() * 3 | 0)] : y > 12 ? kinds[R() * 2 | 0] : kinds[2 + (R() * 3 | 0)], x, z, .8 + R() * .55); }
  for (const [x, z, k] of [[-31.6, -20, 'birch'], [-31.4, -26, 'oak1'], [32, -12, 'oak1'], [-46, 32, 'oak0'], [14, 50, 'birch'], [-38, 46, 'oak1'], [-20, -56, 'oak0'], [37, -56, 'birch'], [-59, 0, 'oak0'], [-82, 80, 'oak0'], [-104, 82, 'oak1'], [-116, 52, 'oak0'], [-74, 68, 'birch'], [-88, 38, 'oak1'], [-70, 46, 'oak0'], [84.5, -14, 'oak0'], [98, 6, 'oak1'], [126, 14, 'birch']]) add(k, x, z, 1 + R() * .2);
  // undergrowth, logs, mushrooms, camp
  let q = 0; for (let i = 0; i < 2600 && q < 260; i++) { const x = -168 + R() * 108, z = -118 + R() * 146, y = ground(x, z); if (y < 3.2 || at(x, z, 0) * 8 < 2.4 || clear(x, z)) continue; q++; const u = R(); st(u < .55 ? 'fern' : u < .74 ? 'bush' : u < .82 ? 'berrybush' : u < .93 ? 'mushroom' : 'stump', x, z, R() * 6, { s: .7 + R() * .7, col: false, foliage: u < .82, cap: 128 }); }
  for (let i = 0; i < 26; i++) { const x = -160 + R() * 95, z = -110 + R() * 130; if (ground(x, z) > 3.5 && at(x, z, 0) * 8 > 4 && !clear(x, z)) st('rock' + (R() * 3 | 0), x, z, R() * 6, { s: .5 + R() * .7, y: ground(x, z) - .15, cap: 64 }); }
  for (const [x, z, r] of [[-101, -1, .4], [-112, -26, 1.2], [-108, -58, 2], [-96, 18, .8], [-125, -46, .2]]) pr('log', x, z, r, { y: Math.max(ground(x + Math.cos(r), z - Math.sin(r)), ground(x - Math.cos(r), z + Math.sin(r)), ground(x, z)) + .05 }); st('bigshroom', -114, -74, 0, { cap: 12, owner: { kind: 'tramp', soft: 1 } }); st('bigshroom', -133, -20, 1, { owner: { kind: 'tramp', soft: 1 } });
  pr('tent', -92, 15, .5); pr('tent', -86, 14, -.6); st('campfire', -90, 10, 0); pr('log', -90, 7.4, .1); pr('log', -87, 10, 1.6); pr('crate', -94.6, 10); pr('propane', -94, 8.8); const fy = ground(-90, 10); G.updaters.push(() => { if (Math.random() < .5 && G.player.pos.distanceToSquared(V(-90, fy, 10)) < 3000) G.fx.add(-90 + rand(-.2, .2), fy + .3, 10 + rand(-.2, .2), rand(-.3, .3), rand(.6, 1.6), rand(-.3, .3), { life: rand(.4, .8), size: rand(.25, .5), c: pick([[1, .6, .15], [1, .82, .35]]), a: .7, g: -2 }); }); G.fires.push(V(-90, fy, 10));
  st('cabin', -88, -90, .6, { owner: { kind: 'roof', n: 'the forest cabin' } }); pr('barrel', -84, -86); pr('barrow', -92, -84, 1); pr('gnome', -86.5, -84.4, .6); G.truffleSpots.push([-93.6, ground(-93.6, -94) + .8, -94]); st('totem', -122, -70, .5, { owner: { kind: 'totem' } }); G.totem = V(-122, ground(-122, -70), -70); st('burrow', -128, -14, 1.2, { owner: { kind: 'burrow' } });

  const hi = {}, lo = {}; for (const k of kinds) { hi[k] = new Batch(k, { foliage: true, cap: 90 }); lo[k] = new Batch(k === 'oak1' ? 'oak1_lo' : k + '_lo', { foliage: true, cap: 260, cast: false }); DEFS['t_' + k] = { model: k, leaf: 1, m: 160, snd: 'wood', pts: 120, n: 'entire tree', cb: [.28, 3, .28], stand: 1 }; }
  const last = V(1e9), M = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e = new THREE.Euler(), p = V(), s = V(); let far = 46;
  const mat = t => { const k = t.sh > 0 ? Math.sin(t.sh * 34) * t.sh * .07 : 0; return M.compose(p.set(t.x, t.y, t.z), q4.setFromEuler(e.set(k, t.yaw, k * .7)), s.setScalar(t.s)); };
  G.trees = { list, setFar(d) { far = d; last.x = 1e9; }, shake(t, s = 1) { t.sh = Math.max(t.sh, s); G.fx.burst(t.x, t.y + 4 * t.s, t.z, 'leaf', 16); },
    fell(t, dir) { const i = list.indexOf(t); if (i < 0) return; list.splice(i, 1); G.world.removeRigidBody(t.body); last.x = 1e9; const pr2 = addProp('t_' + t.type, t.x, t.y + .1, t.z, t.yaw, { awake: true }); pr2.agit = G.t + 6; pr2.by = 'boar'; pr2.body.applyImpulseAtPoint(vec(dir.x * 900, 120, dir.z * 900), vec(t.x, t.y + 4, t.z), true); emit('sound', 'timber', t); emit('felled', t); } };
  G.updaters.push(dt => {
    const c = G.camera.position; let any = false; for (const t of list) if (t.sh > 0) { t.sh -= dt * .8; any = true; }
    if (!any && last.distanceToSquared(c) < 30) return; last.copy(c); for (const k of kinds) hi[k].mesh.count = lo[k].mesh.count = 0;
    for (const t of list) { const d = Math.hypot(t.x - c.x, t.z - c.z), b = d < far ? hi[t.type] : lo[t.type]; if (b.mesh.count >= b.cap) b.grow(); b.set(b.mesh.count++, mat(t)); }
  });
}

/* ---------- the hall under the hill, and the holes in space --------------- */
function hall() {
  const { x, y, z } = HALL, W = 13, box = (sx, sy, sz, px, py, pz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x + px, y + py, z + pz); o.receiveShadow = true; G.scene.add(o); G.world.createCollider(RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(x + px, y + py, z + pz).setFriction(.8), G.staticBody); };
  const dirt = canvasTex(256, 256, (g, w, h) => speck(g, w, h, '#5a4230', ['30,20,14', '140,105,75', '90,66,46'], 7000)), chk = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3a2350'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0a53a'; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2); }); chk.repeat.set(7, 7); dirt.repeat.set(4, 2); const D = new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }), K = new THREE.MeshStandardMaterial({ map: chk, roughness: .35 });
  box(W * 2, 1, W * 2, 0, -.5, 0, K); box(W * 2, 1, W * 2, 0, 8.5, 0, D); for (const [a, b, c, d] of [[W * 2, 1, 0, -W], [W * 2, 1, 0, W], [1, W * 2, -W, 0], [1, W * 2, W, 0]]) box(a, 9, b, c, 4, d, D);
  const o = (n, px, pz, r = 0, k = {}) => st(n, x + px, z + pz, r, { y: y + (k.y || 0), cap: 12, ...k, ...(k.y ? { y: y + k.y } : {}) }); o('throne', 0, -9.5); for (const [a, b] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) o('bigshroom', a, b, a, { owner: { kind: 'tramp', soft: 1 } }); o('totem', -7.5, -2, PI / 2); o('totem', 7.5, -2, -PI / 2);
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28, r = 12.4; st('rock' + i % 3, x + clamp(Math.cos(a) * r * 1.3, -12, 12), z + clamp(Math.sin(a) * r * 1.3, -12, 12), a * 3, { y: y - .4, s: .6 + hash(i) * .5, col: false }); } pr('sofa', x - 4.5, z + 9, PI, { y: y + .02 }); pr('sofa', x + 4.5, z + 9, PI, { y: y + .02 }); for (let i = 0; i < 5; i++) pr('barrel', x + 9.5, z + 1 + i * .8, 0, { y: y + .02 }); for (let i = 0; i < 4; i++) pr('plates', x - 9.5, z + 2 + i * .5, 0, { y: y + .02 }); G.truffleSpots.push([x, y + 3.2, z - 8.6]);
  const ball = mesh('discoball', { cast: false }); ball.position.set(x, y + 6.2, z); G.scene.add(ball); G.hallLights = [0xff4fa0, 0x4fc0ff, 0xffc040].map(c => { const l = new THREE.PointLight(c, 0, 26, 1.5); l.position.set(x, y + 5.5, z); G.scene.add(l); return l; });
  G.updaters.push(dt => { const on = G.underground; G.hallLights.forEach((l, i) => { l.intensity = on ? 95 + 60 * Math.max(0, Math.sin(G.t * 7.4 + i * 2.1)) : 0; const a = G.t * 1.1 + i * 2.1; l.position.set(x + Math.cos(a) * 7, y + 5.2, z + Math.sin(a) * 7); }); if (on) { ball.rotation.y += dt * 1.4; if (Math.random() < .3) G.fx.add(x + rand(-9, 9), y + rand(1, 6), z + rand(-9, 9), 0, .2, 0, { life: 1, size: .14, c: pick([[1, .8, .3], [1, .5, .8], [.5, .8, 1]]), k: 'star', g: 0, spin: 3 }); } });
}
const PORTAL = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; uniform float uT; void main(){ float r = length(u), a = atan(u.y, u.x); float s = sin(a * 3. + r * 11. - uT * 4.) * .5 + .5, q = sin(a * 5. - r * 17. + uT * 6.) * .5 + .5; vec3 c = mix(vec3(.10,.03,.32), vec3(.55,.28,1.), s); c = mix(c, vec3(.85,.75,1.), q * s * (1. - r)); c += vec3(.7,.5,1.) * smoothstep(.8, 1., r); gl_FragColor = vec4(c, 1.); }' });
function portals() {
  const swirl = PORTAL(); G.updaters.push(() => { swirl.uniforms.uT.value = G.t; }); G.portals = [];
  const add = (x, z, yaw, to, y = ground(x, z)) => { st('portal', x, z, yaw, { y, cap: 4 }); const m = new THREE.Mesh(new THREE.CircleGeometry(1.52, 30), swirl); m.position.set(x, y + 2, z); m.rotation.y = yaw; G.scene.add(m); G.portals.push({ pos: V(x, y + 1.6, z), r: 1.5, to }); };
  const [px, pz] = T.peak, py = ground(px, pz); add(px - 5, pz - 6, .7, { p: V(30, 88, 100), v: V(0, 2, 0), n: 'sky' }); add(HALL.x, HALL.z + 11, PI, { p: V(px + 1, py + 2.5, pz - 4), v: V(0, 6, 0), n: 'peak' }, HALL.y); add(-117, -78, .9, { p: V(0, 32, -19), v: V(3, 4, 5), n: 'clock' });
  const bx = -128 + Math.sin(1.2) * 2.4, bz = -14 + Math.cos(1.2) * 2.4; G.portals.push({ pos: V(bx, ground(bx, bz) + .6, bz), r: 1.35, to: { p: V(HALL.x, HALL.y + 4, HALL.z + 4), v: V(0, 0, -2), n: 'hall' } });
}
