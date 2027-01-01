// The road network and the other pure data both the browser and the game server need: no three.js, no DOM.
// Split out of world.js so that server/server.js can build the same graph from map.json and run the traffic on it.
export const TILE = 500, CELL = 50, NCELL = 250, VIEW = 1200;   // how far the city is built around you; the haze hides the edge
export const W = { M: null, nodes: [], adj: [], walk: [], names: [], deg: [], ids: new Map(), ways: [], places: [], night: 0 };
export const LAT0 = 19.2875, LON0 = 72.865, KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 110540;   // the same origin tools/bake.py uses
// A repeatable "random" number for thing number i, so a tile looks the same every time it is rebuilt.
export const fr = (i, k = 0) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
export const gkey = (x, z, s) => (Math.floor(x / s) + 2000) * 4096 + Math.floor(z / s) + 2000;
export const bucket = (m, k) => m.get(k) || m.set(k, []).get(k);
// Is (x, z) inside the polygon stored flat in p from index o?
export const pip = (p, o, x, z) => { let c = false; for (let i = o, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };

// ---------- the road network: junctions are points shared by two roads
export const driveGrid = new Map(), walkGrid = new Map(), mainGrid = new Map(), deckGrid = new Map(), bldGrid = new Map(), segGrid = new Map(), tiles = new Map();
// Every stretch of ground-level road and railway, so trees and pillars can keep off them. roadAt gives [the stretch, distance from its centre line] or null.
export const addSeg = (ax, az, bx, bz, hw) => { const s = [ax, az, bx, bz, hw]; for (let gx = Math.floor((Math.min(ax, bx) - hw - 3) / CELL); gx <= Math.floor((Math.max(ax, bx) + hw + 3) / CELL); gx++) for (let gz = Math.floor((Math.min(az, bz) - hw - 3) / CELL); gz <= Math.floor((Math.max(az, bz) + hw + 3) / CELL); gz++) bucket(segGrid, (gx + 2000) * 4096 + gz + 2000).push(s); };
export function roadAt(x, z, pad = 0) { for (const s of segGrid.get(gkey(x, z, CELL)) || []) { const dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(s[0] + dx * t - x, s[1] + dz * t - z); if (d < s[4] + pad) return [s, d]; } return null; }
// A pillar may stand clear of the roads, or on the centre line of a wide one (the median), never in a lane.
export const pillarOk = (x, z) => { const r = roadAt(x, z, 1.2); return !r || (r[0][4] >= 5 && r[1] < 1.3); };
export const tileAt = (x, z) => { const k = gkey(x, z, TILE); return tiles.get(k) || tiles.set(k, { b: [], ways: [], rails: [], plats: [], trees: [], stops: [], group: null, cx: (Math.floor(x / TILE) + .5) * TILE, cz: (Math.floor(z / TILE) + .5) * TILE }).get(k); };
export function node(x, y, z, name) { const k = x + ',' + z; let i = W.ids.get(k);
  if (i === undefined) { i = W.nodes.length; W.ids.set(k, i); W.nodes.push([x, y, z]); W.adj.push([]); W.walk.push([]); W.names.push(name); W.deg.push(0); }
  else if (name && !W.names[i]) W.names[i] = name; return i; }
// The double-decker flyover over Golden Nest Circle as it was really built: two lanes each way from the Deepak Hospital end,
// then only one lane each way beyond the circle towards Bhayandar East, where the outer lanes simply stop.
export const NECK = { x: 0, z: 0, on: false };
export function bottleneck(M) { const ws = M.br.filter(b => !b[1] && b[0] > 8 && !b[3] && b.length > 150 && b.slice(4).some((v, i, p) => i % 3 === 0 && Math.hypot(v + 617, p[i + 2] + 831) < 45)); if (ws.length !== 2) return [];
  const P = ws.map(b => b.slice(4)), out = [], far = (p, i) => p[i * 3] < -652, mate = (p, i, o) => { let bd = 1e9, bx = 0, bz = 0; for (let q = 0; q < o.length; q += 3) { const d = Math.hypot(o[q] - p[i * 3], o[q + 2] - p[i * 3 + 2]); if (d < bd) { bd = d; bx = o[q]; bz = o[q + 2]; } } return [bx, bz, bd || 1]; };
  M.br = M.br.filter(b => !ws.includes(b));
  P.forEach((p, k) => { const o = P[1 - k], n = p.length / 3, idx = [...Array(n).keys()], fs = idx.filter(i => far(p, i)), rev = fs[0] === 0, edge = rev ? fs[fs.length - 1] + 1 : fs[0] - 1, lane = i => far(p, i) ? 3.7 : 8.6;
    // q: each point slid towards the other carriageway where the deck narrows, then the gap left between the two, then the midpoint
    const q = idx.map(i => { const [ox, oz, d] = mate(p, i, o), f = far(p, i) ? Math.min(1, Math.abs(i - edge) / 3, (rev ? i : n - 1 - i) / 2) * Math.max(0, d / 2 - 1.95) : 0; return [p[i * 3] + (ox - p[i * 3]) / d * f, p[i * 3 + 1], p[i * 3 + 2] + (oz - p[i * 3 + 2]) / d * f, d - 2 * f - lane(i), (ox + p[i * 3]) / 2, (oz + p[i * 3 + 2]) / 2]; });
    const pick = l => l.flatMap(i => q[i].slice(0, 3)), i0 = Math.min(edge, n - 2), [ox, oz] = mate(p, i0, o), open = (ox - p[i0 * 3]) * (p[i0 * 3 + 5] - p[i0 * 3 + 2]) - (oz - p[i0 * 3 + 2]) * (p[i0 * 3 + 3] - p[i0 * 3]) > 0 ? 1 : -1;   // open: the side that faces the other carriageway gets no parapet
    out.push({ w: 8.6, p: pick(idx.filter(i => !far(p, i))), open }, { w: 3.7, p: pick(rev ? [...fs, edge] : [edge, ...fs]), open }); NECK.x += p[edge * 3] / 2; NECK.z += p[edge * 3 + 2] / 2; NECK.on = true;
    if (!k) for (let i = 0; i + 1 < n; i++) { const g = (q[i][3] + q[i + 1][3]) / 2; if (g > .3) out.push({ bare: true, w: g + .5, p: [q[i][4], q[i][1], q[i][5], q[i + 1][4], q[i + 1][1], q[i + 1][5]] }); } });   // the median that makes the two carriageways one deck
  return out; }
export const platBox = [];   // station platforms, so that people stand on them and not in them
export function buildGraph(M) { const extra = bottleneck(M); for (const p of M.plat) if (p[0] < 3) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 1; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } platBox.push([p, x0, x1, z0, z1]); }
  const add = (w, foot, one, name, p, lift) => { const n = p.length / 3, idx = new Int32Array(n);
    for (let i = 0; i < n; i++) idx[i] = node(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], name);
    for (let i = 0; i + 1 < n; i++) { const a = idx[i], b = idx[i + 1]; if (a === b) continue; W.walk[a].push([b, w, foot]); W.walk[b].push([a, w, foot]);
      if (!foot && w >= 3.5) { W.adj[a].push([b, w, one]); if (!one) W.adj[b].push([a, w, one]); W.deg[a]++; W.deg[b]++; }
      if (!lift) addSeg(p[i * 3], p[i * 3 + 2], p[i * 3 + 3], p[i * 3 + 5], w / 2);
      if (lift) { const s = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], p[i * 3 + 3], p[i * 3 + 4], p[i * 3 + 5], w / 2];
        for (let gx = Math.floor((Math.min(s[0], s[3]) - w) / CELL); gx <= Math.floor((Math.max(s[0], s[3]) + w) / CELL); gx++) for (let gz = Math.floor((Math.min(s[2], s[5]) - w) / CELL); gz <= Math.floor((Math.max(s[2], s[5]) + w) / CELL); gz++) bucket(deckGrid, (gx + 2000) * 4096 + gz + 2000).push(s); } }
    const way = { w, foot, one, name, p, idx, lift, id: W.ways.length }, m = Math.floor(n / 2) * 3; W.ways.push(way); tileAt(p[m], p[m + 2]).ways.push(way); };
  for (const [w, foot, one, name, ...p] of M.r) { const q = new Array(p.length / 2 * 3); for (let i = 0, j = 0; i < p.length; i += 2) { q[j++] = p[i]; q[j++] = 0; q[j++] = p[i + 1]; } add(w, foot, one, name, q, false); }
  for (const [w, foot, one, name, ...p] of M.br) add(w, foot, one, name, p, true);
  for (const e of extra) if (e.bare) tileAt(e.p[0], e.p[2]).ways.push({ ...e, foot: true, lift: true, idx: [], id: 0 }); else { add(e.w, 0, 1, 'Mira Bhayandar Flyover (the 4-to-2 one)', e.p, true); W.ways[W.ways.length - 1].open = e.open; }
  W.nodes.forEach(([x, , z], i) => { if (W.adj[i].length) { bucket(driveGrid, gkey(x, z, NCELL)).push(i); if (W.adj[i].some(e => e[1] >= 6)) bucket(mainGrid, gkey(x, z, 30)).push(i); } if (W.walk[i].length) bucket(walkGrid, gkey(x, z, NCELL)).push(i); });
}
// The nearest junction to a point (on the roads, or on anything walkable).
export function nearestNode(x, z, walk = false) { const g = walk ? walkGrid : driveGrid; let best = -1, d = 1e18;
  for (let r = 1; r < 40 && best < 0; r += 2) for (let gx = -r; gx <= r; gx++) for (let gz = -r; gz <= r; gz++) for (const i of g.get(gkey(x + gx * NCELL, z + gz * NCELL, NCELL)) || []) { const e = (W.nodes[i][0] - x) ** 2 + (W.nodes[i][2] - z) ** 2; if (e < d) { d = e; best = i; } }
  return best; }
// A random junction between rMin and rMax metres from a point, or -1.
export function pickNode(x, z, rMin, rMax, walk = false) { const a = Math.random() * 6.283, r = rMin + Math.random() * (rMax - rMin), l = (walk ? walkGrid : driveGrid).get(gkey(x + Math.cos(a) * r, z + Math.sin(a) * r, NCELL));
  if (!l) return -1; const i = l[Math.random() * l.length | 0], d = Math.hypot(W.nodes[i][0] - x, W.nodes[i][2] - z); return d >= rMin && d <= rMax + NCELL ? i : -1; }
// How high the ground is at a point for something now at height y: a flyover deck if you are on it, else 0.
export function heightAt(x, z, y) { let best = 0;
  for (const s of deckGrid.get(gkey(x, z, CELL)) || []) { const dx = s[3] - s[0], dz = s[5] - s[2], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[2]) * dz) / (dx * dx + dz * dz || 1)));
    if ((s[0] + dx * t - x) ** 2 + (s[2] + dz * t - z) ** 2 > (s[6] + .5) ** 2) continue; const h = s[1] + (s[4] - s[1]) * t; if (Math.abs(h - y) < 2.4 && h > best) best = h; }
  if (y < 3 && best < 1) for (const [p, x0, x1, z0, z1] of platBox) if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && pip(p, 1, x, z)) return p[0];
  return best; }
export const inside = (x, z) => { for (const b of bldGrid.get(gkey(x, z, CELL)) || []) if (pip(b, 3, x, z)) return b; return null; };
