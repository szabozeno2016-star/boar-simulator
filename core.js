// Shared state and small helpers. Every module reads and writes the one `G` object.
import * as THREE from 'three';
export const G = {
  t: 0, dt: 0, playing: false, paused: false, timeScale: 1, gravity: -22,
  settings: { quality: 'high', music: .5, sfx: .8, sens: 1, invert: false, shake: true, chaos: 1 },
  interact: [],   // things that answer to E:  { pos, r, label, use() }
  updaters: [],   // per-frame callbacks (fountain, windmill, traffic lights ...)
};
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));     // frame-rate independent smoothing
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export function rng(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// tiny event bus: systems announce things ("smash", "ragdoll"), missions / sound / UI listen
const bus = {};
export const on = (e, f) => (bus[e] ||= []).push(f);
export const emit = (e, ...a) => bus[e]?.forEach(f => f(...a));
// delayed callbacks that respect pause
const later = [];
export const after = (s, f) => later.push({ t: G.t + s, f });
export function runTimers() { for (let i = later.length; i--;) if (later[i].t <= G.t) later.splice(i, 1)[0].f(); }
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('boar.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('boar.' + k, JSON.stringify(v)); } catch { /* private window: play on without saving */ } },
  /** Everything except the settings. */
  wipe() { try { for (const k of Object.keys(localStorage)) if (k.startsWith('boar.') && k !== 'boar.settings') localStorage.removeItem(k); } catch { /* nothing was saved anyway */ } },
};
