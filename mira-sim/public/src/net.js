// The line to the game server. The server owns the shared city: the clock, the weather, the signals, the trains and all the
// traffic and people around every player. We tell it where we are ten times a second and what we do to the traffic; it sends
// back a snapshot of what is near us. If there is no server (the game opened as a plain page, or the server is down),
// net.online stays false and the game plays alone, as before. It keeps trying to connect in the background.
import { sky } from './sky.js';
import { weather } from './feel.js';

const NAME_KEY = 'mbs-name', pickName = () => 'Rider ' + (1000 + Math.random() * 9000 | 0);
let name = new URLSearchParams(location.search).get('name'); try { name = name || localStorage.getItem(NAME_KEY); if (!name) localStorage.setItem(NAME_KEY, name = pickName()); } catch { name = name || pickName(); }
name = String(name).slice(0, 20);

export const net = { online: false, id: null, name, players: [], count: 0,
  onMode: null, onSnapshot: null, onTrains: null, onToast: null, avatar: null,
  send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); },
  serverTime() { return performance.now() / 1000 + off; },
  tick, rename };

// Off line when the page was not served by the game server: opened from a file, or as a Claude artifact.
const SOLO = location.protocol === 'file:' || /claude\.ai$|claudeusercontent\.com$|claude\.site$/.test(location.hostname) || new URLSearchParams(location.search).has('solo');
let ws = null, off = 0, synced = false, retry = 1, sendT = 0, hud = null;

function setOnline(on) { if (net.online === on) return; net.online = on; synced = false; net.onMode?.(on);
  if (on) weather.next = 1e9; else { weather.next = 60 + Math.random() * 120; net.players = []; } show(); }
function connect() { if (SOLO) return;
  try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch { return later(); }
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { retry = 1; net.send({ t: 'hello', name }); };
  ws.onclose = () => { ws = null; setOnline(false); later(); };
  ws.onerror = () => {};
  ws.onmessage = e => { if (typeof e.data !== 'string') return binary(new DataView(e.data)); let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.time != null) clock(m.time);
    if (m.t === 'welcome') { net.id = m.id; setOnline(true); }
    if (m.hour != null) { sky.hour = m.hour; weather.on = !!m.rain; synced = true; }   // the clock and the weather are the server's
    if (m.t === 'state') { net.players = m.players; net.count = m.count; net.stateAt = m.time; show(); }
    if (m.t === 'trains') net.onTrains?.(m.list);
    if (m.t === 'toast') net.onToast?.(m.text); }; }
const later = () => { setTimeout(connect, retry * 1000); retry = Math.min(retry * 2, 20); };
// The server's clock, from its messages: the offset only ever moves a little, so one late packet does not make everything jump.
function clock(ts) { const o = ts - performance.now() / 1000; if (!synced && Math.abs(o - off) > 1) off = o; else off += (o - off) * (o > off ? .3 : .03); }
// A snapshot: [u8 1 = everything near us, 2 = only the nearest part][f64 server time][u16 agents][u16 honks][f32 ox][f32 oz][u16 honking ids][agents]
function binary(dv) { const kind = dv.getUint8(0); if (kind !== 1 && kind !== 2) return; const ts = dv.getFloat64(1, true), n = dv.getUint16(9, true), nh = dv.getUint16(11, true), ox = dv.getFloat32(13, true), oz = dv.getFloat32(17, true), honks = [];
  for (let i = 0; i < nh; i++) honks.push(dv.getUint16(21 + i * 2, true)); clock(ts); net.onSnapshot?.(ts, dv, 21 + nh * 2, n, honks, ox, oz, kind === 1); }

// Where we are, ten times a second.
function tick(dt, x, y, z) { if (!net.online || (sendT -= dt) > 0) return; sendT = .1; const a = net.avatar?.(); if (!a) return;
  const r = v => Math.round(v * 100) / 100, q = a.q; net.send({ t: 'me', x: r(x), y: r(y), z: r(z), p: [r(a.pos.x), r(a.pos.y), r(a.pos.z)], q: [q.x, q.y, q.z, q.w].map(v => Math.round(v * 1e4) / 1e4), k: a.k, col: a.col, walk: a.walk }); }
function rename(n) { n = String(n || '').trim().slice(0, 20); if (!n) return; net.name = name = n; try { localStorage.setItem(NAME_KEY, n); } catch {} net.send({ t: 'name', name: n }); }

// A small line under the title: on line or not, and who else is in the city.
function show() { if (!hud) { const top = document.getElementById('top'); if (!top) return; hud = document.createElement('span'); hud.style.cssText = 'margin-left:10px;font-size:11px;pointer-events:auto;cursor:pointer';
    hud.title = 'Click to change your name'; hud.onclick = () => { const n = prompt('Your name in the city', net.name); if (n) rename(n); }; top.appendChild(hud); }
  hud.textContent = net.online ? `● Online · ${net.count || 1} in the city · you are ${net.name}` : SOLO ? '' : '○ Playing alone (server not reachable)';
  hud.style.color = net.online ? '#9ff0b8' : '#fffa'; }
if (!SOLO) { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', show); else show(); connect(); }
window.mbs = { net, sky };   // for checking from the console
