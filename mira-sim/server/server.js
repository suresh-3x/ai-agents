// The Mira Bhayandar Simulator game server: one shared city for everyone who is playing.
// It serves the game's files and, over a WebSocket at /ws, runs the city itself: the clock, the weather, the signals,
// the local trains and the metro, and all the traffic and people around every player (public/src/core.js, the same code
// the browser runs when it plays alone). Each player's own driving stays in their browser so that it answers at once;
// the server hears where everyone is ten times a second and sends each of them what is near them.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { W, buildGraph } from '../public/src/graph.js';
import * as core from '../public/src/core.js';

const PORT = +process.env.PORT || 8080, MAX_PLAYERS = +process.env.MAX_PLAYERS || 20;
const TICK = 1 / 20, SEND_EVERY = 2, TRAINS_EVERY = 10;   // the city moves 20 times a second; snapshots go out 10 times a second, trains twice
const SPEED = 60;   // game seconds per real second, as sky.js has it
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');

// ---------- the city
const t0 = Date.now();
W.M = JSON.parse(fs.readFileSync(path.join(ROOT, 'map.json'), 'utf8')); buildGraph(W.M); core.initSignals();
const city = { hour: +process.env.START_HOUR || 9, rain: false, nextRain: 90 + Math.random() * 240, skipAt: -1e9, rainAt: -1e9 };
core.initTrains(city.hour, true);
console.log(`city ready: ${W.nodes.length} junctions, ${core.svcs.length} train services, ${core.PER} agents per player, in ${Date.now() - t0} ms`);

// ---------- the files, gzipped once and kept in memory
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png', '.hdr': 'application/octet-stream' };
const cache = new Map();
function file(rel) { if (cache.has(rel)) return cache.get(rel); const full = path.join(ROOT, rel); if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  const body = fs.readFileSync(full), ext = path.extname(full), type = TYPES[ext] || 'application/octet-stream', zip = /^(text|application\/(json|manifest))/.test(type) ? zlib.gzipSync(body, { level: 9 }) : null;
  const f = { body, zip, type, long: rel.startsWith('assets/') || rel === 'map.json' }; cache.set(rel, f); return f; }
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); if (!rel) rel = 'index.html';
  if (rel === 'health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, players: players.size, tickMs: +stats.avg.toFixed(2), hour: +city.hour.toFixed(2) })); }
  const f = file(rel); if (!f) { res.writeHead(404); return res.end('not found'); }
  const gz = f.zip && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), h = { 'content-type': f.type, 'cache-control': f.long ? 'public, max-age=86400' : 'no-cache', vary: 'accept-encoding' };
  if (gz) h['content-encoding'] = 'gzip'; res.writeHead(200, h); res.end(gz ? f.zip : f.body); });

// ---------- the players
const players = new Map(); let nextId = 1;
const blocks = new Set(), freeBlock = () => { let b = 0; while (blocks.has(b)) b++; blocks.add(b); return b; };
const num = (v, lim = 1e5) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < lim;
const KINDS_OK = new Set(['auto', 'bike', 'car', 'sedan', 'suv', 'bus', 'truck']);
const near = (p, g, r) => g && p.x != null && (g.x - p.x) ** 2 + (g.z - p.z) ** 2 < r * r;
function toastAll(text) { const m = JSON.stringify({ t: 'toast', text }); for (const p of players.values()) if (p.ws.readyState === 1) p.ws.send(m); }

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', ws => {
  if (players.size >= MAX_PLAYERS) { ws.send(JSON.stringify({ t: 'full' })); return ws.close(1013, 'the city is full'); }
  const p = { id: nextId++, ws, name: 'Rider', block: freeBlock(), x: null, y: 0, z: 0, pos: [0, 0, 0], q: [0, 0, 0, 1], k: 'auto', col: '#ffffff', walk: false, budget: 60, hello: false };
  players.set(p.id, p); core.addBlock(p.block, p.id);
  ws.on('message', (data, isBinary) => { if (isBinary || (p.budget -= 1) < 0) return; let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object') return; act(p, m); });
  ws.on('close', () => { core.dropBlock(p.block); blocks.delete(p.block); players.delete(p.id); if (p.hello) console.log(`${p.name} left (${players.size} playing)`); });
  ws.on('error', () => {});
});
function act(p, m) { const g = Number.isInteger(m.id) ? core.T.agents[m.id] : null;
  switch (m.t) {
    case 'hello': case 'name': { const n = String(m.name || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 20); if (n) p.name = n;
      if (m.t === 'hello' && !p.hello) { p.hello = true; p.ws.send(JSON.stringify({ t: 'welcome', id: p.id, time: core.T.time, hour: city.hour, rain: city.rain })); console.log(`${p.name} joined (${players.size} playing)`); } break; }
    case 'me': if (!num(m.x) || !num(m.y, 1e3) || !num(m.z) || !Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(v => num(v)) || !Array.isArray(m.q) || m.q.length !== 4 || !m.q.every(v => num(v, 2))) break;
      Object.assign(p, { x: m.x, y: m.y, z: m.z, pos: m.p, q: m.q, walk: !!m.walk, k: KINDS_OK.has(m.k) ? m.k : 'auto', col: /^#[0-9a-f]{6}$/i.test(m.col) ? m.col : '#ffffff' }); break;
    // what a player does to the traffic: only to what is near them
    case 'take': if (g?.live && g.k !== 'person' && near(p, g, 20)) { g.live = false; g.wait = 3; g.kn = null; } break;
    case 'hit': if (g?.live && near(p, g, 25) && num(m.vx, 80) && num(m.vz, 80) && num(m.spin || 0, 20)) core.hit(g, m.vx, m.vz, m.spin || 0); break;
    case 'hail': if (g?.live && g.k === 'person' && near(p, g, 400)) g.hail = !!m.on; break;
    case 'dismiss': if (g?.live && near(p, g, 400)) core.dismiss(g); break;
    case 'gawk': if (num(m.x) && num(m.z) && num(m.r, 60) && p.x != null && Math.hypot(m.x - p.x, m.z - p.z) < 60) core.gawk(m.x, m.z, m.r); break;
    case 'honk': if (num(m.x) && num(m.z) && num(m.th, 100) && p.x != null && Math.hypot(m.x - p.x, m.z - p.z) < 60) core.honk(m.x, m.z, m.th); break;
    // the clock and the weather are everyone's: anyone may change them, not too often, and everyone is told
    case 'skip': if (core.T.time - city.skipAt < 20) { p.ws.send(JSON.stringify({ t: 'toast', text: 'The clock was only just moved. Give it a moment' })); break; } { city.skipAt = core.T.time; city.hour = city.hour > 6.5 && city.hour < 18.5 ? 20.5 : 8.5; toastAll(`${p.name} moved the clock on to ${city.hour > 12 ? 'the evening' : 'the morning'}`); } break;
    case 'rain': if (core.T.time - city.rainAt < 10) { p.ws.send(JSON.stringify({ t: 'toast', text: 'The weather was only just changed. Give it a moment' })); break; } { city.rainAt = core.T.time; city.rain = !city.rain; city.nextRain = 240; toastAll(city.rain ? `${p.name} called the rain. The roads will be rivers shortly` : `${p.name} sent the rain away`); } break;
  } }

// ---------- the loop
const stats = { avg: 0, max: 0, n: 0, bytes: 0 };
let ticks = 0, last = performance.now(), acc = 0;
const head = new DataView(new ArrayBuffer(21 + 2 * 64));
// What each player is sent: vehicles out to 500 m (the haze hides the rest), people out to 200 m (past 170 m they are not drawn).
// What is within NEAR goes in every snapshot; the rest in every other one, smoothed over in the browser just the same.
const R_CAR = 500, R_PERSON = 200, NEAR = 150, CELL = 250, grid = new Map(), ckey = (x, z) => (Math.floor(x / CELL) + 2000) * 4096 + Math.floor(z / CELL) + 2000;
function frame() { const now = performance.now(); acc = Math.min(acc + (now - last) / 1000, .5); last = now;
  while (acc >= TICK) { acc -= TICK; const s = performance.now(); step(); const ms = performance.now() - s; stats.avg += (ms - stats.avg) * .02; stats.max = Math.max(stats.max, ms); } }
function step() { ticks++;
  city.hour = (city.hour + TICK * SPEED / 3600) % 24;
  if ((city.nextRain -= TICK) < 0) { city.nextRain = 90 + Math.random() * 240; if (city.rain || Math.random() < .35) city.rain = !city.rain; }   // showers come and go, as feel.js has them
  const here = [...players.values()].filter(p => p.x != null);
  core.step(TICK, here); core.moveTrains(TICK, city.hour);
  for (const p of players.values()) p.budget = Math.min(60, p.budget + 3);   // about 60 messages a second at most
  if (ticks % SEND_EVERY) return;
  const honks = new Map(); for (const g of core.T.honks.splice(0)) if (g.honkFor != null) (honks.get(g.honkFor) || honks.set(g.honkFor, []).get(g.honkFor)).push(g.id);
  const list = here.map(p => ({ id: p.id, name: p.name, k: p.k, col: p.col, walk: p.walk, p: p.pos, q: p.q }));
  const state = JSON.stringify({ t: 'state', time: core.T.time, hour: city.hour, rain: city.rain, count: players.size, players: list });
  const trains = ticks % TRAINS_EVERY ? null : JSON.stringify({ t: 'trains', time: core.T.time, list: core.trainState() });
  const full = ticks % (SEND_EVERY * 2) === 0; grid.clear();
  for (const g of core.T.agents) if (g.live) { const k = ckey(g.x, g.z); (grid.get(k) || grid.set(k, []).get(k)).push(g); }
  for (const p of players.values()) { if (p.ws.readyState !== 1 || !p.hello) continue;
    if (p.ws.bufferedAmount > 512 * 1024) continue;   // a slow line: skip this snapshot rather than queue it up
    p.ws.send(state); if (trains) p.ws.send(trains); if (p.x == null) continue;
    const mine = [], ox = Math.round(p.x), oz = Math.round(p.z), rc = full ? R_CAR : NEAR, rp = full ? R_PERSON : NEAR;
    for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) for (const g of grid.get(ckey(p.x + gx * CELL, p.z + gz * CELL)) || []) { const r = g.k === 'person' ? rp : rc; if ((g.x - p.x) ** 2 + (g.z - p.z) ** 2 < r * r) mine.push(g); }
    const h = (honks.get(p.id) || []).slice(0, 64); head.setUint8(0, full ? 1 : 2); head.setFloat64(1, core.T.time, true); head.setUint16(9, mine.length, true); head.setUint16(11, h.length, true);
    head.setFloat32(13, ox, true); head.setFloat32(17, oz, true); h.forEach((id, i) => head.setUint16(21 + i * 2, id, true));
    const buf = core.pack(mine, new DataView(head.buffer, 0, 21 + h.length * 2), ox, oz); stats.bytes += buf.byteLength + state.length; p.ws.send(buf); } }
setInterval(frame, 10);
setInterval(() => { if (players.size) console.log(`${players.size} playing · ${core.T.agents.filter(g => g.live).length} agents live · tick ${stats.avg.toFixed(2)} ms avg, ${stats.max.toFixed(1)} ms max · ${(stats.bytes / 60 / 1024).toFixed(0)} KB/s out`); stats.max = 0; stats.bytes = 0; }, 60000);
server.listen(PORT, () => console.log(`Mira Bhayandar Simulator server on port ${PORT}`));
