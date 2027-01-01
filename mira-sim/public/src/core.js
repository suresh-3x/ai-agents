// The living city without any drawing: road traffic, people, signals and trains. It has no three.js and no DOM in it,
// so the same code runs on the game server (server/server.js), which owns the one shared city, and in the browser when
// there is no server to talk to (the game then plays alone, as it always did).
// traffic.js draws what this holds; on line it only mirrors what the server sends.
import { W, pickNode, fr } from './graph.js';
import { KINDS, PAINTS } from './kinds.js';
import { SERVICES, headway, departure, trainName, stationName } from './transit.js';

const pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const T = { agents: [], time: 0, honks: [] };   // honks: vehicles that want to sound their horn (g.honkFor says at which player)
export const KIND_LIST = Object.keys(KINDS);
// Every player brings one block of agents: the traffic and the people that live around them. An agent's id says its block and its kind.
export const PER = KIND_LIST.reduce((s, k) => s + KINDS[k].n, 0);
export function staticOf(id) { let j = id % PER; for (const k of KIND_LIST) { if (j < KINDS[k].n) { const p = PAINTS[k]; return { k, i: j, col: p ? p[Math.floor(fr(id, 5) * p.length)] : '#ffffff' }; } j -= KINDS[k].n; } }
export function addBlock(b, home) {
  for (let j = 0; j < PER; j++) { const id = b * PER + j; let g = T.agents[id];
    if (!g || !g.K) { const { k, i, col } = staticOf(id), K = KINDS[k]; g = T.agents[id] = { id, k, K, i, col, live: false, sp: K.v[0] + Math.random() * (K.v[1] - K.v[0]), lane: Math.random() < .5 ? -1 : 1, yaw: 0 }; }
    Object.assign(g, { off: false, home, first: true, live: false, kn: null, hail: false, wait: Math.random() * 1.5 }); }
  for (let id = 0; id < T.agents.length; id++) if (!T.agents[id]) T.agents[id] = { id, off: true, live: false, ...staticOf(id) };   // never leave holes
}
export function dropBlock(b) { for (let j = 0; j < PER; j++) { const g = T.agents[b * PER + j]; if (g) Object.assign(g, { off: true, live: false, kn: null, hail: false }); } }

// ---------- signals: a fixed offset for each signalled junction, the same on every machine, so only the clock needs sharing
const sig = new Map();
export function initSignals() { sig.clear(); for (const [x, z] of W.M.sig) { const i = W.ids.get(x + ',' + z); if (i !== undefined && W.deg[i] > 2) sig.set(i, fr(i, 9) * 36); } return sig; }
// Is the signal at junction b red for someone arriving from a? Opposite arms share a green; 2 s of all-red in between.
export function red(a, b) { const off = sig.get(b); if (off === undefined) return false; const A = W.nodes[a], B = W.nodes[b], grp = Math.round(Math.atan2(B[2] - A[2], B[0] - A[0]) / (Math.PI / 2)) & 1, t = (T.time + off) % 36; return grp ? !(t > 2 && t < 18) : !(t > 20 && t < 36); }

// ---------- road traffic and people
const buckets = new Map();
function setEdge(g, a, e) { const A = W.nodes[a], B = W.nodes[e[0]], dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1; Object.assign(g, { a, b: e[0], w: e[1], flag: e[2], dx: dx / l, dz: dz / l, len: l, ya: A[1], yb: B[1] }); }
function place(g, dt = 1) { const A = W.nodes[g.a], t = Math.min(g.t, g.len), walker = g.k === 'person';   // keep left: (dz, -dx) is the left of the way you face
  const off = walker ? (g.flag ? g.lane * .5 : g.lane * (g.ya > 1 || g.yb > 1 ? g.w / 2 - .6 : g.w / 2 + .9)) :   // on a flyover people keep inside the parapet
    g.flag ? (g.w >= 8 ? g.lane * g.w / 4 : 0) : g.w * (g.k === 'bike' ? .36 : .25);
  g.x = A[0] + g.dx * t + g.dz * off; g.z = A[2] + g.dz * t - g.dx * off; g.y = g.ya + (g.yb - g.ya) * t / g.len; g.slope = Math.atan2(g.ya - g.yb, g.len);
  let d = Math.atan2(g.dx, g.dz) - g.yaw; d -= Math.round(d / 6.2832) * 6.2832; g.yaw += d * Math.min(1, dt * 7); }
function spawn(g, px, pz, rMin, rMax, crowded) { const walker = g.k === 'person', lists = walker ? W.walk : W.adj; let best = -1, bw = -1;
  for (let n = 0; n < 3; n++) { const i = pickNode(px, pz, rMin, rMax, walker); if (i < 0) continue; const w = Math.max(...lists[i].map(e => e[1])); if (w > bw) { bw = w; best = i; } }   // of three tries, the widest road wins
  if (best < 0 || (crowded && crowded(W.nodes[best][0], W.nodes[best][2], walker))) return;
  setEdge(g, best, pick(lists[best])); g.t = Math.random() * g.len; g.v = walker ? g.sp : g.sp * .7; g.yaw = Math.atan2(g.dx, g.dz); g.live = true; g.hail = false; g.kn = null; g.gawk = 0; place(g); }
function next(g) { const list = g.k === 'person' ? W.walk[g.b] : W.adj[g.b]; let o = list.filter(e => e[0] !== g.a); if (!o.length) o = list; if (!o.length) { g.live = false; return; }
  let e = o[0]; if (g.k === 'person') e = pick(o); else { let r = Math.random() * o.reduce((s, q) => s + q[1] * q[1], 0); for (e of o) if ((r -= e[1] * e[1]) <= 0) break; }   // traffic prefers the bigger road
  const over = g.t - g.len; setEdge(g, g.b, e); g.t = Math.min(over, g.len); }

// With more than one player, everyone's traffic shares the streets: a new car or person is only put down where it is not already busy,
// so two friends driving together see one city's worth of traffic, not two. LIMIT: about what one player alone sees around them.
const DENS = 200, dens = new Map(), dkey = (x, z) => (Math.floor(x / DENS) + 2000) * 4096 + Math.floor(z / DENS) + 2000;
export const LIMIT = { car: 250, person: 430 };   // measured: one player alone has about 190-220 vehicles and 375 people in the 600 m square around any of them
function crowdedAt(x, z, walker, f = 1) { let n = 0; for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) { const c = dens.get(dkey(x + gx * DENS, z + gz * DENS)); if (c) n += c[walker ? 1 : 0]; } return n > (walker ? LIMIT.person : LIMIT.car) * f; }
const PC = 100, pgrid = new Map(), pkey = (x, z) => (Math.floor(x / PC) + 2000) * 4096 + Math.floor(z / PC) + 2000;
const countIn = (g, d) => { const k = dkey(g.x, g.z); (dens.get(k) || dens.set(k, [0, 0]).get(k))[g.k === 'person' ? 1 : 0] += d; };

// One step of the city. players: [{ id, x, y, z }], where everyone is now. Traffic only exists near a player; whoever falls
// far behind all of them is put back on a road near the player it belongs to, so the streets around everyone always look busy.
export function step(dt, players) { T.time += dt; buckets.clear();
  const byId = new Map(players.map(p => [p.id, p])), down = [], shared = players.length > 1;
  pgrid.clear(); for (const p of players) for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) { const k = pkey(p.x + cx * PC, p.z + cz * PC); (pgrid.get(k) || pgrid.set(k, []).get(k)).push(p); }   // who is where, so each car need only look at the players next to it
  for (const g of T.agents) if (g.live && g.kn) down.push(g);   // whoever was knocked over or shoved off the lane: the traffic stops for them
  for (const g of T.agents) if (g.live && g.k !== 'person') { const k = g.a << 15 | g.b; (buckets.get(k) || buckets.set(k, []).get(k)).push(g); }
  if (shared) { dens.clear(); for (const g of T.agents) if (g.live) countIn(g, 1); }
  for (const g of T.agents) { if (g.off) continue; const walker = g.k === 'person', home = byId.get(g.home); if (!home) { g.live = false; continue; }
    if (!g.live) { if ((g.wait -= dt) < 0) { g.wait = .4 + Math.random(); spawn(g, home.x, home.z, g.first ? 25 : walker ? 90 : 230, walker ? 250 : 470, shared ? crowdedAt : null); g.first = false; if (g.live && shared) countIn(g, 1); } if (!g.live) continue; }
    const R2 = (walker ? 330 : 580) ** 2; let d2 = (g.x - home.x) ** 2 + (g.z - home.z) ** 2; if (shared && d2 > R2) for (const p of players) d2 = Math.min(d2, (g.x - p.x) ** 2 + (g.z - p.z) ** 2);   // mostly it is near its own player
    if (d2 > R2) { g.live = false; g.kn = null; g.wait = Math.random(); continue; }
    // players who meet bring two lots of traffic to one place: now and then, whatever is over the limit and out of everyone's close view goes
    if (shared && (g.trim = (g.trim ?? Math.random()) - dt) < 0) { g.trim = 1 + Math.random(); if (!g.kn && !g.hail && players.every(p => (g.x - p.x) ** 2 + (g.z - p.z) ** 2 > 150 * 150) && crowdedAt(g.x, g.z, walker, 1.15)) { countIn(g, -1); g.live = false; g.wait = 1 + Math.random() * 2; continue; } }
    if (g.kn) { knocked(g, dt); continue; }
    if (walker) { if (g.gawk > 0) g.gawk -= dt; else if (!g.hail) g.t += g.sp * (g.scare > 0 ? (g.scare -= dt, 2.8) : 1) * dt; }
    else { let target = g.sp * (g.w >= 10 ? 1.35 : g.w < 6 ? .6 : 1), gap = 1e9;
      for (const o of buckets.get(g.a << 15 | g.b) || []) if (o !== g && o.t > g.t && (g.k !== 'bike' || Math.abs(o.t - g.t) < 2)) gap = Math.min(gap, o.t - g.t - (o.K.len + g.K.len) / 2);   // scooters squeeze past
      if (g.push > 0) { g.push -= dt; target *= 1.5; }
      target = Math.min(target, Math.max(0, gap - 1.5) * 1.3);
      const rem = g.len - g.t; if (rem < 12 && rem > 2.5 && red(g.a, g.b)) target = 0;
      for (const p of pgrid.get(pkey(g.x, g.z)) || []) { const ex = p.x - g.x, ez = p.z - g.z, ahead = ex * g.dx + ez * g.dz;   // wait for a player in the way, and honk if it takes long
        if (ahead > 0 && ahead < 5 + g.v * 1.2 && Math.abs(ex * g.dz - ez * g.dx) < 2.2 && Math.abs(p.y - g.y) < 2) { target = 0; if ((g.stuck = (g.stuck || 0) + dt) > 4) { g.stuck = -5 - Math.random() * 6; g.honkFor = p.id; T.honks.push(g); } break; } }
      for (const o of down) { if (o === g) continue; const ex = o.x - g.x, ez = o.z - g.z, ahead = ex * g.dx + ez * g.dz; if (ahead > 0 && ahead < 6 + g.v * 1.3 && Math.abs(ex * g.dz - ez * g.dx) < 2.6 && Math.abs(o.y - g.y) < 2) { target = 0; if ((g.stuck = (g.stuck || 0) + dt) > 3) { g.stuck = -4 - Math.random() * 5; g.honkFor = null; T.honks.push(g); } } }
      g.v += clamp(target - g.v, -11 * dt, 2.6 * dt); g.t += g.v * dt; }
    if (g.t >= g.len) { next(g); if (!g.live) continue; }
    place(g, dt); g.still = !!(g.hail || g.gawk > 0); }
}
// Is anything of ours within r of (x, z) at about height y? Returns it.
export function blocked(x, z, r, y) { for (const g of T.agents) if (g.live && (g.x - x) ** 2 + (g.z - z) ** 2 < (r + g.K.rad) ** 2 && Math.abs(g.y - y) < 2) return g; return null; }
export function nearestVehicle(x, z, y) { let best = null, d = 36; for (const g of T.agents) if (g.live && g.k !== 'person' && Math.abs(g.y - y) < 2) { const e = (g.x - x) ** 2 + (g.z - z) ** 2; if (e < d) { d = e; best = g; } } return best; }
// Someone on the pavement a short way off, to flag the player's auto down.
export function hailer(x, z) { const l = T.agents.filter(g => g.live && g.k === 'person' && !g.flag && !g.hail && Math.hypot(g.x - x, g.z - z) > 25 && Math.hypot(g.x - x, g.z - z) < 110); return l.length ? pick(l) : null; }
// ---------- collisions: the player's ride shoves a vehicle or knocks a person over. The path position stays where it was; the knock is an offset
// from it, flung out, sliding and spinning, that eases back to zero once it has settled, so whoever was hit gets up (or pulls back into the lane) and carries on.
export function hit(g, vx, vz, spin = 0) { const walker = g.k === 'person', sp = Math.hypot(vx, vz), k = g.kn || { ox: 0, oz: 0, oyaw: 0, h: 0, pitch: 0, roll: 0, dir: 1 };
  Object.assign(k, { vx, vz, vy: walker ? (sp > 4 ? Math.min(6.5, sp * .32) : 0) : Math.min(2.2, sp * .09), spin, t: 0, phase: 0, fall: walker && sp > 4 || k.fall && k.phase === 0, tumble: walker ? sp * .9 : 0, dir: Math.random() < .5 ? 1 : -1 });
  if (walker && !k.fall) k.vy = 0; g.kn = k; g.v = 0; g.hitT = T.time + .9; return k; }
// People nearby stop and stare at the accident.
export function gawk(x, z, r = 22) { for (const g of T.agents) if (g.live && g.k === 'person' && !g.kn && (g.x - x) ** 2 + (g.z - z) ** 2 < r * r) { g.gawk = 4 + Math.random() * 5; g.look = Math.atan2(x - g.x, z - g.z); } }
// Knocked over: g.ky, g.kp, g.kr and g.kf say how to draw it (height, pitch, roll, and for a person whether the legs move).
// A mirrored agent in the browser (g.base set) has no path of its own, so it is flung from where it stood when it was hit.
export function knocked(g, dt) { const k = g.kn, walker = g.k === 'person'; k.t += dt; if (g.base) [g.x, g.y, g.z, g.yaw] = g.base; else place(g, dt);
  if (k.phase === 0) { k.ox += k.vx * dt; k.oz += k.vz * dt; k.h += k.vy * dt; k.vy -= 22 * dt;
    if (k.h <= 0) { k.h = 0; if (k.vy < -3.5) k.vy = -k.vy * (walker ? .22 : .3); else k.vy = 0; const f = Math.exp(-(walker ? 6 : 2.2) * dt); k.vx *= f; k.vz *= f; }   // a bounce, then friction on the tarmac
    k.oyaw += k.spin * dt; k.spin *= Math.exp(-(k.h > 0 ? .5 : 2.5) * dt);
    if (walker) { if (k.fall) k.pitch = Math.max(-Math.PI / 2, k.pitch - Math.min(k.tumble, 6) * dt); else k.roll = Math.sin(k.t * 14) * .25 * Math.max(0, 1 - k.t * 2); }   // tumbling through the air; a stagger when only shoved
    else { k.pitch = Math.sin(k.t * 9) * .05 * Math.max(0, 1 - k.t); k.roll += (k.dir * Math.min(.2, Math.hypot(k.vx, k.vz) * .015) - k.roll) * Math.min(1, dt * 6); }
    if (walker && k.fall && k.h === 0) { k.pitch = -Math.PI / 2; k.roll = 0; }   // lying flat on the road
    if (k.t > (walker ? (k.fall ? 3.4 : .6) : 2.4) && Math.hypot(k.vx, k.vz) < .4 && k.h === 0) { k.phase = 1; k.t = 0; } }
  else { const getUp = walker && k.fall && k.t < 1.1, r = Math.min(1, dt * (walker ? 1.4 : .7));   // gets up first, then goes back to the pavement or the lane
    if (walker && k.fall) k.pitch = -Math.PI / 2 * Math.max(0, 1 - k.t / 1.1) ** 2; else { k.pitch *= 1 - r; k.roll *= 1 - r; }
    if (!getUp) { k.ox *= 1 - r; k.oz *= 1 - r; k.oyaw *= 1 - r; } if (!getUp && Math.hypot(k.ox, k.oz) < .15 && Math.abs(k.oyaw) < .03) { g.kn = null; g.base = null; if (walker) g.scare = 1.5; } }
  g.x += k.ox; g.z += k.oz; g.yaw += k.oyaw; g.ky = g.y + k.h + (walker ? .12 + (k.fall ? .16 * Math.min(1, -k.pitch) : 0) : .2); g.kp = k.pitch; g.kr = k.roll; g.kf = k.phase === 1 && !(k.fall && k.t < 1.1); }
// The player's horn: people ahead hurry out of the way, vehicles ahead get a move on.
export function honk(x, z, th) { const fx = Math.sin(th), fz = Math.cos(th); for (const g of T.agents) { if (!g.live) continue; const ex = g.x - x, ez = g.z - z, ahead = ex * fx + ez * fz;
  if (ahead > 0 && ahead < 30 && Math.abs(ex * fz - ez * fx) < 5) { if (g.k === 'person') g.scare = 2; else g.push = 3; } } }
export const dismiss = g => { g.live = false; g.hail = false; g.wait = 2; };

// ---------- trains: the map's track pieces are joined end to end into lines; transit.js says when each service runs and how often.
// Trains move in real time, so their spacing on the tracks is the real one; the game clock picks the timetable (peak, off-peak, none at night).
export const railLine = new Map();   // a map.json rail piece -> 'wr', 'l27' or 'l9', for the map's colours
export const trains = [], svcs = [], POOL = { coach: 0, metro: 0 };   // POOL: how many coaches of each kind all the trains need, for the meshes
function chains(ways) { const ends = new Map(), key = p => p[0] + ',' + p[1], used = new Set(), out = [];
  ways.forEach((w, i) => { for (const p of [w[0], w[w.length - 1]]) (ends.get(key(p)) || ends.set(key(p), []).get(key(p))).push(i); });
  const grow = (path, ids) => { for (;;) { const tail = path[path.length - 1], prev = path[path.length - 2]; let best = -1, bc = .6, rev = false;
    for (const i of ends.get(key(tail)) || []) { if (used.has(i)) continue; const w = ways[i], fwd = key(w[0]) === key(tail), q = fwd ? w[1] : w[w.length - 2];
      const ax = tail[0] - prev[0], az = tail[1] - prev[1], bx = q[0] - tail[0], bz = q[1] - tail[1], c = (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1); if (c > bc) { bc = c; best = i; rev = !fwd; } }   // carry straight on at points
    if (best < 0) return; used.add(best); ids.push(best); path.push(...(rev ? [...ways[best]].reverse() : ways[best]).slice(1)); } };
  ways.forEach((w, i) => { if (used.has(i) || w.length < 2) return; used.add(i); const path = [...w], ids = [i]; grow(path, ids); path.reverse(); grow(path, ids); out.push({ path, ids }); }); return out; }
function linesOf(metro) { const src = W.M.rail.filter(r => r[0] === metro), ways = src.map(r => { const p = []; for (let i = 2; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; });
  return chains(ways).map(({ path: p, ids }) => { const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { p, cum, L: cum[cum.length - 1], rails: ids.map(i => src[i]) }; }).sort((a, b) => b.L - a.L); }
const xAt = (l, z) => { for (let i = 1; i < l.p.length; i++) { const a = l.p[i - 1], b = l.p[i]; if ((a[1] - z) * (b[1] - z) <= 0) return a[0] + (b[0] - a[0]) * (z - a[1]) / ((b[1] - a[1]) || 1); } return 0; };
const sOn = (l, x, z) => { let bi = 0, bd = 1e18; l.p.forEach((q, i) => { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }); return [l.cum[bi], bd]; };
// The stations a line calls at, from the map's station points: [[distance along, board name, x, z]], one per station.
function stopsOn(l, names) { const out = [];
  for (const [x, z, k, nm] of W.M.poi) if (k === 0 && names.includes(nm)) { const [s, d] = sOn(l, x, z); if (d < 90 * 90 && !out.some(o => Math.abs(o[0] - s) < 250)) out.push([s, stationName(nm), x, z]); }
  return out.sort((a, b) => a[0] - b[0]); }
export function along(l, s) { let lo = 0, hi = l.cum.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (l.cum[m] <= s) lo = m; else hi = m; } const a = l.p[lo], b = l.p[hi], t = (s - l.cum[lo]) / ((l.cum[hi] - l.cum[lo]) || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[0] - a[0], b[1] - a[1])]; }
// fill: start the lines as if they had been running all morning (the server and a lone player do; a browser on line waits to be told).
export function initTrains(hour, fill = true) { const rail = linesOf(0).slice(0, 4), metro = linesOf(1).slice(0, 4);
  rail.forEach(l => l.rails.forEach(r => railLine.set(r, 'wr'))); metro.forEach((l, i) => l.rails.forEach(r => railLine.set(r, i < 2 ? 'l27' : 'l9')));
  const pool = (n, kind, cars) => Array.from({ length: n }, () => { const t = { kind, base: POOL[kind], slots: cars, on: false, id: trains.length }; POOL[kind] += cars; trains.push(t); return t; });
  const add = o => { const half = 15 * o.gap / 2; o.from ??= o.dir > 0 ? -half : o.l.L + half; o.to ??= o.dir > 0 ? o.l.L + half : -half; o.due = 5 + Math.random() * 30; o.n = svcs.length; svcs.push(o); return o; };
  // Western Railway, west to east at Mira Road: down slow, up slow, down fast, up fast (slow lines on the west, fast on the east; trains keep left)
  const wr = [...rail].sort((a, b) => xAt(a, 641) - xAt(b, 641));
  ['dnSlow', 'upSlow', 'dnFast', 'upFast'].forEach((key, i) => { const l = wr[i]; if (!l) return; const south = l.p[l.p.length - 1][1] > l.p[0][1] ? 1 : -1;
    add({ key, l, dir: SERVICES[key].up ? south : -south, stops: stopsOn(l, ['Mira Road', 'Bhayandar']), pool: pool(4, 'coach', 15), vmax: SERVICES[key].kind === 'Fast' ? 26 : 22, dwell: 20, gap: 21.6, y: .2 }); });
  // Metro Lines 2A and 7 run through Dahisar (E) as one line: Andheri (W) at one end, Gundavali at the other
  metro.slice(0, 2).forEach((l, i) => { const dir = i ? -1 : 1, a = l.p[0][0], b = l.p[l.p.length - 1][0];
    add({ key: (dir > 0 ? b > a : a > b) ? 'l7' : 'l2a', l, dir, stops: stopsOn(l, ['Kandarpada', 'Anand Nagar', 'Dahisar (East) [Line 2]', 'Dahisar (East) [Line 7]']), pool: pool(5, 'metro', 6), vmax: 22, dwell: 25, gap: 22.6, y: 14.2 }); });
  // Metro Line 9: only Dahisar (E) to Kashigaon is open. Trains come up from Line 7, turn back at Kashigaon and cross over to the other track.
  const [l9s, l9n] = metro.slice(2, 4); if (l9n) { const st = ['Dahisar (East) [Line 9]', 'Penkarpada Gaon', 'Miragaon', 'Kashigaon'], p9 = pool(5, 'metro', 6), kashi = l => stopsOn(l, ['Kashigaon'])[0]?.[0] ?? 0;
    const south = add({ key: 'l9s', l: l9s, dir: 1, stops: stopsOn(l9s, st), pool: p9, vmax: 22, dwell: 25, gap: 22.6, y: 14.2, from: kashi(l9s), sched: false });
    add({ key: 'l9n', l: l9n, dir: -1, stops: stopsOn(l9n, st), pool: p9, vmax: 22, dwell: 25, gap: 22.6, y: 14.2, to: kashi(l9n), then: south }); }
  if (fill) for (const v of svcs) { const m = headway(v.key, hour); if (!m) continue; const gap = m * 60 * 15, end = Math.abs(v.to - v.from);
    for (let d = gap * (.3 + Math.random() * .6); d < end - 200; d += gap) spawnTrain(v, v.from + v.dir * d, hour, 18); } }
function spawnTrain(v, s, hour, speed = 0) { const t = v.pool.find(t => !t.on); if (!t) return null; const d = departure(v.key, hour);
  Object.assign(t, { on: true, svc: v, s, v: speed, wait: 0, done: -1, term: false, cars: Math.min(t.slots, d.cars), name: trainName(v.key, d) }); return t; }
const retire = t => { t.on = false; };
const halfOf = t => t.cars * t.svc.gap / 2;
export function moveTrains(dt, hour) {
  for (const v of svcs) { if (v.sched === false) continue; const m = headway(v.key, hour); if (!m) { v.due = Math.min(v.due, 5 + Math.random() * 20); continue; }
    if ((v.due -= dt) > 0) continue; const clear = !trains.some(t => t.on && t.svc.l === v.l && Math.abs(t.s - v.from) < halfOf(t) + 15 * v.gap / 2 + 150);
    if (clear && spawnTrain(v, v.from, hour)) v.due = m * 60 * (.85 + Math.random() * .3); else v.due = 10; }
  for (const tr of trains) { if (!tr.on) continue; const v = tr.svc, dir = v.dir, half = halfOf(tr);
    if (tr.wait > 0) { if ((tr.wait -= dt) <= 0 && tr.term) { tr.term = false;   // a Line 9 train that has turned back at Kashigaon crosses to the other track
        if (!v.then) { retire(tr); continue; } const [x, z] = along(v.l, tr.s), n = v.then, [s] = sOn(n.l, x, z), d = departure(n.key, hour); Object.assign(tr, { svc: n, s, v: 0, done: n.stops.find(st => Math.abs(st[0] - s) < 60)?.[0] ?? -1, wait: 35, name: trainName(n.key, d) }); } }
    else { let d = 1e9, at = -1; for (const [s] of v.stops) { const e = (s - tr.s) * dir; if (s !== tr.done && e > -1 && e < d) { d = e; at = s; } }   // slow for the next station, stop, wait, go
      let gap = 1e9; for (const o of trains) if (o !== tr && o.on && o.svc.l === v.l && o.svc.dir === dir) { const e = (o.s - tr.s) * dir - half - halfOf(o) - 80; if (e > -40 && e < gap) gap = e; }   // and keep well back from the train ahead
      const aim = Math.min(d, gap);
      if (d <= gap && d < 1.2 && tr.v < 1) { tr.v = 0; tr.done = at; const end = v.to != null && Math.abs(at - v.to) < 60 && v.then; tr.wait = end ? 70 : v.dwell; tr.term = !!end; }
      else tr.v += clamp((aim <= .6 ? 0 : Math.min(v.vmax, Math.sqrt(1.5 * (aim - .6)) + .5)) - tr.v, -2.2 * dt, .7 * dt);
      tr.s += tr.v * dir * dt; if ((tr.s - v.to) * dir > 0) { if (!v.then) { retire(tr); continue; } if (!tr.term) { tr.v = 0; tr.wait = 1; tr.term = true; } } } } }
// A browser on line does not run the timetable: between the server's train updates it only carries each train on at its speed.
export function coastTrains(dt) { for (const tr of trains) { if (!tr.on) continue; if (tr.wait > 0) tr.wait -= dt; else tr.s += tr.v * tr.svc.dir * dt; } }
// What the server sends of the trains, and how the browser takes it in.
export const trainState = () => trains.filter(t => t.on).map(t => [t.id, t.svc.n, +t.s.toFixed(2), +t.v.toFixed(2), +t.wait.toFixed(2), t.done, t.term ? 1 : 0, t.cars, t.name]);
export function applyTrains(list) { const seen = new Set();
  for (const [id, n, s, v, wait, done, term, cars, name] of list) { const t = trains[id]; if (!t) continue; seen.add(id); Object.assign(t, { on: true, svc: svcs[n], s, v, wait, done, term: !!term, cars, name }); }
  for (const t of trains) if (!seen.has(t.id)) t.on = false; }
const live = () => trains.filter(t => t.on);
// For the sound of a passing train: [distance to the nearest one, its speed].
export const trainNear = (x, z) => live().reduce((m, tr) => { const [tx, tz] = along(tr.svc.l, clamp(tr.s, 0, tr.svc.l.L)), d = Math.hypot(tx - x, tz - z); return d < m[0] ? [d, Math.abs(tr.v)] : m; }, [1e9, 0]);
// Riding the local: board() finds a standing coach next to (x, z); seat() says where that coach is now.
export const coachAt = (tr, i) => along(tr.svc.l, clamp(tr.s + (i - (tr.cars - 1) / 2) * tr.svc.gap, 0, tr.svc.l.L));
export function board(x, z) { for (const tr of live()) { if (tr.svc.y > 5 || Math.abs(tr.v) > 1.5) continue; for (let i = 0; i < tr.cars; i++) { const [cx, cz] = coachAt(tr, i); if ((cx - x) ** 2 + (cz - z) ** 2 < 144) return { tr, i }; } } return null; }
const stopAt = (tr, s) => tr.svc.stops.find(st => st[0] === s);
export function seat({ tr, i }) { const [x, z, yaw] = coachAt(tr, i), v = tr.svc, ahead = v.stops.filter(st => st[0] !== tr.done && (st[0] - tr.s) * v.dir > 0).sort((a, b) => (a[0] - b[0]) * v.dir)[0];
  return { x, z, yaw: v.dir > 0 ? yaw : yaw + Math.PI, v: Math.abs(tr.v), at: tr.wait > 0 ? stopAt(tr, tr.done)?.[1] : null, name: tr.name + ' · ' + tr.cars + '-car', next: ahead?.[1] || null, gone: !tr.on }; }
// For the stations' life (life.js): every train on the move, with where its coaches are.
export const liveTrains = () => live().map(tr => ({ id: tr.base + (tr.svc.y > 5 ? 1e4 : 0), line: SERVICES[tr.svc.key].line, cars: tr.cars, v: tr.v, y: tr.svc.y, name: tr.name, at: tr.wait > 0 ? stopAt(tr, tr.done)?.[1] || null : null, coach: i => coachAt(tr, i) }));
// Dots for the maps: [x, z, line].
export const trainDots = () => live().map(tr => { const [x, z] = along(tr.svc.l, clamp(tr.s, 0, tr.svc.l.L)); return [x, z, SERVICES[tr.svc.key].line]; });
// The live departure board of the station nearest (x, z), if one is within reach: { name, rows: [{ name, line, secs, here }] }.
export function arrivals(x, z, reach = 350) { let best = null, bd = reach * reach;
  for (const v of svcs) for (const st of v.stops) { const d = (st[2] - x) ** 2 + (st[3] - z) ** 2; if (d < bd) { bd = d; best = st[1]; } }
  if (!best) return null; const rows = [];
  for (const tr of live()) { const v = tr.svc, st = v.stops.find(s => s[1] === best); if (!st) continue; const ahead = (st[0] - tr.s) * v.dir;
    if (tr.done === st[0] && tr.wait > 0) rows.push({ name: tr.name, line: SERVICES[v.key].line, cars: tr.cars, secs: 0, here: true });
    else if (ahead > -5 && tr.done !== st[0]) { const between = v.stops.filter(s => (s[0] - tr.s) * v.dir > 0 && (st[0] - s[0]) * v.dir > 0).length;
      rows.push({ name: tr.name, line: SERVICES[v.key].line, cars: tr.cars, secs: ahead / Math.max(12, Math.min(v.vmax, Math.abs(tr.v) + 6)) + tr.wait + between * v.dwell, here: false }); } }
  return { name: best, rows: rows.sort((a, b) => a.secs - b.secs).slice(0, 5) }; }

// ---------- the snapshot: what the server sends about the agents near one player, 16 bytes each. Positions are from an origin
// near the player (ox, oz in the header), in 2.5 cm steps, so they fit in 16 bits out to 800 m.
// id u16 · dx i16 · dz i16 · y i16 (cm) · yaw i16 · pitch i16 · roll i16 (all 1/10000 rad) · speed u8 (1/4 m/s) · flags u8 (1 knocked, 2 standing still, 4 legs moving while knocked)
export const REC = 16, Q = 40;
export function pack(list, head, ox, oz) { const buf = new ArrayBuffer(head.byteLength + list.length * REC), dv = new DataView(buf); new Uint8Array(buf).set(new Uint8Array(head.buffer, head.byteOffset, head.byteLength)); let o = head.byteLength;
  const a = r => Math.round(clamp(r, -3.2767, 3.2767) * 1e4), q = v => Math.round(clamp(v * Q, -32767, 32767));
  for (const g of list) { const kn = !!g.kn, y0 = g.gawk > 0 && !kn ? g.look : g.yaw, yaw = Math.atan2(Math.sin(y0), Math.cos(y0));
    dv.setUint16(o, g.id, true); dv.setInt16(o + 2, q(g.x - ox), true); dv.setInt16(o + 4, q(g.z - oz), true); dv.setInt16(o + 6, Math.round(clamp(kn ? g.ky : g.y, -327, 327) * 100), true);
    dv.setInt16(o + 8, a(yaw), true); dv.setInt16(o + 10, a(kn ? g.kp : g.slope || 0), true); dv.setInt16(o + 12, a(kn ? g.kr : 0), true);
    dv.setUint8(o + 14, Math.min(255, Math.round(Math.abs(g.v || 0) * 4))); dv.setUint8(o + 15, (kn ? 1 : 0) | (g.still ? 2 : 0) | (kn && g.kf ? 4 : 0)); o += REC; }
  return buf; }
export function unpack(dv, o, n, ox, oz, each) { for (let j = 0; j < n; j++, o += REC) each(dv.getUint16(o, true), ox + dv.getInt16(o + 2, true) / Q, dv.getInt16(o + 6, true) / 100, oz + dv.getInt16(o + 4, true) / Q,
  dv.getInt16(o + 8, true) / 1e4, dv.getInt16(o + 10, true) / 1e4, dv.getInt16(o + 12, true) / 1e4, dv.getUint8(o + 14) / 4, dv.getUint8(o + 15)); }
