// Drawing everything that moves by itself: cars, autos, scooters, buses, trucks, people, signals and trains.
// What they do is worked out in core.js. On line, the game server runs core.js for the one shared city and this file only
// mirrors it, smoothing between the server's snapshots; with no server to reach, core.js runs right here, as it always did.
import * as THREE from './three.js';
import { W } from './world.js';
import { MODELS, KINDS } from './models.js';
import * as core from './core.js';
import { net } from './net.js';
import * as remote from './remote.js';
import { sky } from './sky.js';

const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .25 }), lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const dummy = new THREE.Object3D(), colour = new THREE.Color(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const T = core.T, railLine = core.railLine;
const CAP = 3;   // room in the meshes for up to three players' traffic in view at once
const meshes = {}, lamps = [], approaches = [], steps = [];   // steps: the people, once for each moment of the walk
// Only what the camera can see is drawn, about a third of what is nearby. ponytail: a 66 degree cone stands in for the real view frustum; people past 170 m are a few pixels tall and are left out.
let camP = null, camD = null;
const seen = g => { if (!camP) return true; const dx = g.x - camP.x, dy = g.y - camP.y, dz = g.z - camP.z, d = Math.hypot(dx, dy, dz); return d < 30 || (dx * camD.x + dy * camD.y + dz * camD.z > d * .4 && (g.k !== 'person' || d < 170)); };
const colOf = g => g.c || (g.c = new THREE.Color(g.col));
const slot = (m, g) => { if (m.count >= m.instanceMatrix.count) return -1; const j = m.count++; m.setColorAt(j, colOf(g)); return j; };
let sigLamps, sigTick = 0, scene0 = null;
const trainMeshes = {};
const put = (m, i, x, y, z, yaw = 0, pitch = 0, roll = 0) => { if (i < 0) return; dummy.position.set(x, y, z); dummy.rotation.set(pitch, yaw, roll, 'YXZ'); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); };
const many = (scene, geo, n, mat = paint) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = mat === paint; m.frustumCulled = false; for (let i = 0; i < n; i++) put(m, i, 0, -1000, 0); scene.add(m); return m; };

export function init(scene) { scene0 = scene;
  const twin = (m, geo, n) => { const r = new THREE.InstancedMesh(geo, paint, n); r.instanceMatrix = m.instanceMatrix; r.frustumCulled = false; r.castShadow = true; scene.add(r); return r; };   // the parts that keep their own colour
  for (const [k, K] of Object.entries(KINDS)) { const n = K.n * CAP, fr = k === 'person' && MODELS[k].frames, m = meshes[k] = many(scene, fr ? fr[0].body : MODELS[k].body, n);
    if (fr) fr.forEach((f, j) => { const s = j ? many(scene, f.body, n) : m; s.castShadow = false; s.twin = twin(s, f.rest, n); s.twin.castShadow = false; steps.push(s); }); else if (MODELS[k].rest) m.twin = twin(m, MODELS[k].rest, n);   // ponytail: the detailed people cast no shadow, to keep the frame rate
    if (MODELS[k].lamps) { const l = new THREE.InstancedMesh(MODELS[k].lamps, lampMat, n); l.instanceMatrix = m.instanceMatrix; l.frustumCulled = false; l.visible = false; scene.add(l); lamps.push(m.lamp = l); } }
  // signals: one lamp post for each road arriving at a signalled junction
  const sig = core.initSignals();
  W.adj.forEach((l, a) => l.forEach(([b, w]) => { if (!sig.has(b)) return; const A = W.nodes[a], B = W.nodes[b], dx = B[0] - A[0], dz = B[2] - A[2], d = Math.hypot(dx, dz) || 1; approaches.push({ a, b, x: B[0] - dx / d * 7 + dz / d * (w / 2 + .7), y: B[1], z: B[2] - dz / d * 7 - dx / d * (w / 2 + .7), yaw: Math.atan2(dx, dz) }); }));
  const poles = many(scene, new THREE.BoxGeometry(.18, 5, .18), approaches.length, new THREE.MeshStandardMaterial({ color: '#3c3f44' })); sigLamps = many(scene, new THREE.BoxGeometry(.45, .45, .2), approaches.length, new THREE.MeshBasicMaterial());
  approaches.forEach((s, i) => { put(poles, i, s.x, s.y + 2.5, s.z); put(sigLamps, i, s.x, s.y + 5.1, s.z, s.yaw); });
  // trains: the timetable is built the same way everywhere, so the server need only say where each train is
  core.initTrains(sky.hour, true);
  trainMeshes.coach = many(scene, MODELS.coach.body, core.POOL.coach); trainMeshes.metro = many(scene, MODELS.metro.body, core.POOL.metro);
  // emissive: the window bands and head and tail lamps glow at night (HDR colour above 1, so the bloom catches them)
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.4, 2.4, 2.4), toneMapped: true });
  for (const k in trainMeshes) if (MODELS[k].lamps) { const m = trainMeshes[k], l = new THREE.InstancedMesh(MODELS[k].lamps, glow, m.count); l.instanceMatrix = m.instanceMatrix; l.frustumCulled = false; l.visible = false; scene.add(l); lamps.push(l); }
  remote.init(scene);
  net.onMode = online => { T.agents.length = 0; T.honks.length = 0; if (!online) core.addBlock(0, 'me'); };   // on line the city is the server's; off line it is ours again
  net.onSnapshot = snapshot; net.onTrains = core.applyTrains;
  if (!net.online) core.addBlock(0, 'me');
}
export const redAt = (a, b) => core.red(a, b);

// ---------- mirroring the server. Each agent keeps the last two samples it was sent and is drawn a little behind the newest one.
const DELAY = .12;
function mirror(id) { while (T.agents.length <= id) { const i = T.agents.length, s = core.staticOf(i), g = { id: i, ...s, K: KINDS[s.k], live: false, yaw: 0, _hail: false, sp: 1.3 };
    Object.defineProperty(g, 'hail', { get() { return this._hail; }, set(v) { v = !!v; if (v !== this._hail) { this._hail = v; net.send({ t: 'hail', id: this.id, on: v }); } } });   // flagging an auto down stops that person on the server too
    T.agents.push(g); } return T.agents[id]; }
// full: everything near us was sent; otherwise only what is close (the far traffic comes every other time), so only the close ones can be missing.
export const NEAR = 150;
function snapshot(ts, dv, o, n, honks, ox, oz, full) { const stamp = ++snapshot.n;
  core.unpack(dv, o, n, ox, oz, (id, x, y, z, yaw, pitch, roll, v, flags) => { const g = mirror(id); if (g.hold > ts) return; g.stamp = stamp;
    const s = [ts, x, y, z, yaw, pitch, roll]; if (!g.live || !g.s1 || Math.hypot(x - g.s1[1], z - g.s1[3]) > 30) g.s0 = s; else g.s0 = g.s1; g.s1 = s;   // a fresh spawn (or a big jump) is put straight there
    g.v = v; if (g.k === 'person' && v > .2) g.sp = v; g.still = !!(flags & 2); g.live = true;
    if (g.base) return;   // we knocked this one over ourselves and are still playing it out
    if (flags & 1) { g.kn = g.kn || {}; g.kf = !!(flags & 4); } else g.kn = null; });
  for (const g of T.agents) if (g.live && g.stamp !== stamp && !g.base && (full || (g.x - ox) ** 2 + (g.z - oz) ** 2 < (NEAR - 10) ** 2)) g.live = false;   // not sent: out of our reach, gone or taken
  for (const id of honks) { const g = T.agents[id]; if (g) T.honks.push(g); } }
snapshot.n = 0;
const lerpA = (a, b, t) => { let d = b - a; d -= Math.round(d / 6.2832) * 6.2832; return a + d * t; };
function follow(dt) { const rt = net.serverTime() - DELAY; T.time = net.serverTime();
  for (const g of T.agents) { if (!g.live) continue;
    if (g.base && g.kn) { core.knocked(g, dt); continue; } if (g.base) g.base = null;
    const a = g.s0, b = g.s1; if (!b) continue; const t = b[0] > a[0] ? clamp((rt - a[0]) / (b[0] - a[0]), 0, 1.6) : 1;
    g.x = a[1] + (b[1] - a[1]) * t; g.y = a[2] + (b[2] - a[2]) * t; g.z = a[3] + (b[3] - a[3]) * t; g.yaw = lerpA(a[4], b[4], t); const p = a[5] + (b[5] - a[5]) * t, r = a[6] + (b[6] - a[6]) * t;
    if (g.kn) { g.ky = g.y; g.kp = p; g.kr = r; } else g.slope = p; } }

// ---------- the frame
export function update(dt, px, py, pz, night, cam, look) { camP = cam; camD = look; for (const s of steps) s.count = 0; for (const k in meshes) meshes[k].count = 0; lamps.forEach(l => { l.visible = night > .35; });
  if (net.online) { follow(dt); core.coastTrains(dt); } else { core.step(dt, [{ id: 'me', x: px, y: py, z: pz }]); core.moveTrains(dt, sky.hour); }
  net.tick(dt, px, py, pz);
  for (const g of T.agents) { if (!g.live) continue; const walker = g.k === 'person', m = meshes[g.k];
    if (!seen(g)) continue;
    if (g.kn) { if (walker && steps.length) { const s = steps[g.kf ? Math.floor(T.time * 7) % steps.length : 0]; put(s, slot(s, g), g.x, g.ky, g.z, g.yaw, g.kp, g.kr); } else put(m, slot(m, g), g.x, g.ky, g.z, g.yaw, g.kp, g.kr); continue; }
    if (walker && steps.length) { const s = steps[g.still ? 0 : Math.floor(T.time * 5.5 * g.sp / 1.3 + g.i * .7) % steps.length]; put(s, slot(s, g), g.x, g.y + .12, g.z, g.yaw); continue; }   // only the people in view are drawn
    if (walker) put(m, slot(m, g), g.x, g.y + .12 + Math.abs(Math.sin(T.time * 7 + g.i)) * .04, g.z, g.yaw);
    else { const yr = ((g.yaw - (g.py ?? g.yaw) + 9.42) % 6.283 - 3.14) / Math.max(dt, .001), soft = g.k === 'auto' ? 2.2 : g.k === 'bus' || g.k === 'truck' ? 1.4 : 1;   // body roll in the turns, a bounce on the bad roads, a dip when braking
      g.py = g.yaw; g.roll = (g.roll || 0) + ((clamp(-yr * g.v * .006 * soft, -.12, .12)) - (g.roll || 0)) * Math.min(1, dt * 5); g.pv ??= g.v; g.dip = (g.dip || 0) + (clamp((g.pv - g.v) / Math.max(dt, .001) * .006, -.04, .06) - (g.dip || 0)) * Math.min(1, dt * 4); g.pv = g.v;
      const bob = Math.sin(T.time * (7 + g.v * .5) + g.i * 1.7) * .012 * soft * Math.min(1, g.v / 4);
      put(m, slot(m, g), g.x, g.y + .2 + bob, g.z, g.yaw, (g.slope || 0) + g.dip, g.roll + bob * .6); } }
  for (const k in meshes) { const m = meshes[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; if (m.twin) m.twin.count = m.count; if (m.lamp) m.lamp.count = m.count; } for (const s of steps) { s.instanceMatrix.needsUpdate = true; s.twin.count = s.count; if (s.instanceColor) s.instanceColor.needsUpdate = true; }
  if ((sigTick -= dt) < 0) { sigTick = .4; approaches.forEach((s, i) => sigLamps.setColorAt(i, colour.set(core.red(s.a, s.b) ? '#ff2a1a' : '#2aff5a'))); if (sigLamps.instanceColor) sigLamps.instanceColor.needsUpdate = true; }
  drawTrains(); remote.update(dt, night);
}
function drawTrains() {
  for (const tr of core.trains) { const m = trainMeshes[tr.kind];
    for (let i = 0; i < tr.slots; i++) { if (!tr.on || i >= tr.cars) { put(m, tr.base + i, 0, -1000, 0); continue; } const v = tr.svc, s = tr.s + (i - (tr.cars - 1) / 2) * v.gap;
      if (s < 0 || s > v.l.L) { put(m, tr.base + i, 0, -1000, 0); continue; } const [x, z, yaw] = core.along(v.l, s); put(m, tr.base + i, x, v.y, z, yaw); } }
  for (const k in trainMeshes) trainMeshes[k].instanceMatrix.needsUpdate = true; }

// ---------- what the player does to the traffic. On line each of these is also told to the server, which owns the city.
export const blocked = core.blocked;
// The player gets into the nearest vehicle: it leaves the traffic and its details are handed over.
export function take(x, z, y) { const best = core.nearestVehicle(x, z, y); if (!best) return null; best.live = false; best.wait = 3;
  if (net.online) { best.hold = net.serverTime() + 2; net.send({ t: 'take', id: best.id }); } return { k: best.k, col: best.col, x: best.x, z: best.z, yaw: best.yaw }; }
export const hailer = core.hailer;
export function hit(g, vx, vz, spin = 0) { if (net.online) { g.base = [g.x, g.y, g.z, g.yaw]; net.send({ t: 'hit', id: g.id, vx, vz, spin }); } return core.hit(g, vx, vz, spin); }
export function gawk(x, z, r = 22) { if (net.online) net.send({ t: 'gawk', x, z, r }); else core.gawk(x, z, r); }
export function honk(x, z, th) { if (net.online) net.send({ t: 'honk', x, z, th }); else core.honk(x, z, th); }
export function dismiss(g) { if (net.online) { g.hold = net.serverTime() + 2; net.send({ t: 'dismiss', id: g.id }); } core.dismiss(g); }

// ---------- trains, for riding, the boards and the maps
export const trainNear = core.trainNear, board = core.board, seat = core.seat, liveTrains = core.liveTrains, trainDots = core.trainDots, arrivals = core.arrivals;
