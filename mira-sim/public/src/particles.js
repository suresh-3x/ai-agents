// Particle systems: one pool of soft, round point sprites drawn with normal blending (exhaust, tyre smoke, dust, spray, rain splashes)
// and one drawn additively (sparks from the overhead wire, crash sparks), which the bloom picks up. All on the GPU as THREE.Points.
import * as THREE from './three.js';

const VS = `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; varying float vA; varying vec3 vC; uniform float uScale;
void main() { vA = aAlpha; vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(.5, -mv.z); gl_Position = projectionMatrix * mv; }`;
const FS = `varying float vA; varying vec3 vC; uniform float uHot;
void main() { float d = length(gl_PointCoord - .5); float a = vA * smoothstep(.5, uHot > .5 ? .05 : .15, d); if (a < .004) discard; gl_FragColor = vec4(vC * (uHot > .5 ? 3. : 1.), a); }`;

function pool(scene, n, hot) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), col = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: hot ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uScale: { value: 300 }, uHot: { value: hot ? 1 : 0 } } });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
  const P = Array.from({ length: n }, () => ({ life: 0 }));
  return { n, g, pos, size, alpha, col, mat, P, live: 0, next: 0 }; }

let soft, hot;
export function init(scene) { soft = pool(scene, 1400, false); hot = pool(scene, 500, true); }
// The size a sprite of 1 m is drawn at, for this screen height (call on resize).
export function scale(h, fov = 60) { const s = h / (2 * Math.tan(fov * Math.PI / 360)); if (soft) { soft.mat.uniforms.uScale.value = s; hot.mat.uniforms.uScale.value = s; } }

// o: { x, y, z, vx, vy, vz, life, size, grow, alpha, col: [r, g, b], drag, grav }
export function emit(o, isHot = false) { const S = isHot ? hot : soft; if (!S) return; const p = S.P[S.next]; S.next = (S.next + 1) % S.n;
  Object.assign(p, { x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, t: 0, life: o.life || 1, s0: o.size || .4, grow: o.grow || 0, a0: o.alpha ?? .5, c: o.col || [1, 1, 1], drag: o.drag ?? 1.2, grav: o.grav ?? 0 }); }

function step(S, dt) { let k = 0;
  for (const p of S.P) { if (p.life <= 0) continue; p.t += dt; if (p.t >= p.life) { p.life = 0; continue; }
    const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0) { p.y = 0; p.vy *= -.3; }
    const u = p.t / p.life; S.pos[k * 3] = p.x; S.pos[k * 3 + 1] = p.y; S.pos[k * 3 + 2] = p.z; S.size[k] = p.s0 + p.grow * u;
    S.alpha[k] = p.a0 * (u < .15 ? u / .15 : 1 - (u - .15) / .85); S.col[k * 3] = p.c[0]; S.col[k * 3 + 1] = p.c[1]; S.col[k * 3 + 2] = p.c[2]; k++; }
  S.g.setDrawRange(0, k); for (const a of ['position', 'aSize', 'aAlpha', 'aColor']) S.g.attributes[a].needsUpdate = true; }
export function update(dt) { if (!soft) return; step(soft, dt); step(hot, dt); }

const R = (a = 1) => (Math.random() - .5) * 2 * a;
// --- the emitters the game uses
// Exhaust from the back of a vehicle: (x, y, z) the tailpipe, (fx, fz) the way it faces, k how hard the engine works 0..1.
export function exhaust(x, y, z, fx, fz, k, dark = false) { const c = dark ? .28 : .55 + Math.random() * .1;
  emit({ x: x + R(.08), y, z: z + R(.08), vx: -fx * (1 + k * 2) + R(.3), vy: .4 + Math.random() * .4, vz: -fz * (1 + k * 2) + R(.3), life: 1.2 + Math.random() * .8, size: .25, grow: 1.6 + k, alpha: .16 + k * .2, col: [c, c, c * 1.05], drag: 1.6, grav: -.15 }); }
// Tyre smoke from a drift or a wheelie, and dust from a hard stop.
export function smoke(x, z, y = .1, k = 1) { const c = .85;
  emit({ x: x + R(.4), y: y + .1, z: z + R(.4), vx: R(.8), vy: .3 + Math.random() * .5, vz: R(.8), life: 1.6 + Math.random(), size: .6, grow: 3 * k, alpha: .28, col: [c, c, c], drag: 1.4, grav: -.08 }); }
// Spray thrown up when driving through a flooded road.
export function spray(x, z, y, fx, fz, v) { for (const s of [1, -1]) emit({ x: x + fz * s * .9, y: y + .15, z: z - fx * s * .9, vx: fz * s * (1.5 + v * .12) + R(.6), vy: 1.6 + Math.random() * 1.8, vz: -fx * s * (1.5 + v * .12) + R(.6),
  life: .7 + Math.random() * .4, size: .18, grow: .5, alpha: .45, col: [.82, .9, .96], drag: .6, grav: 9 }); }
// A raindrop landing: a small white crown that jumps and vanishes.
export function splash(x, y, z) { emit({ x, y: y + .03, z, vx: R(.4), vy: .9 + Math.random() * .6, vz: R(.4), life: .28, size: .12, grow: .12, alpha: .5, col: [.86, .9, .95], drag: 1, grav: 7 }); }
// Sparks: from the overhead wire as a local runs under it, or from a crash. Additive, so they glow.
export function sparks(x, y, z, n = 8, power = 1) { for (let i = 0; i < n; i++) emit({ x, y, z, vx: R(3 * power), vy: Math.random() * 3 * power, vz: R(3 * power), life: .3 + Math.random() * .45, size: .09, grow: -.05, alpha: 1,
  col: [1, .72 + Math.random() * .2, .35], drag: .4, grav: 9.8 }, true); }
