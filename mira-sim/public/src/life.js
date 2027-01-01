// Mira Bhayandar's life around the railway and the creek: commuters crowding the platforms and rushing the doors when a local stops,
// people hanging out of the doors of peak-hour locals, Koli fishing boats bobbing in the creek, the EMU horn, and the station announcements
// (Marathi, Hindi, English, as on the Western line). Everything is instanced; the people and boats move every frame near you.
import * as THREE from './three.js';
import { W } from './world.js';
import { MODELS } from './models.js';
import * as traffic from './traffic.js';
import { sky } from './sky.js';
import { headway } from './transit.js';

const pip = (p, o, x, z) => { let c = false; for (let i = o, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const SHIRTS = ['#d9534f', '#4a7fb5', '#e8e2d0', '#3d8b5f', '#e0a030', '#7d5ba6', '#f08a9b', '#30343b', '#f2f2f2', '#c2185b', '#f4c430', '#1e88a8', '#ffffff', '#8d6e63'];
const dummy = new THREE.Object3D(), col = new THREE.Color(), rnd = (i, k = 0) => { const v = Math.sin(i * 91.17 + k * 37.9) * 43758.5453; return v - Math.floor(v); };

// ---------- people: one instanced pair (shirt + the rest) for the platforms and the door-hangers
function crowdMesh(scene, n) { const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), body = new THREE.InstancedMesh(MODELS.person.body, mat, n), rest = new THREE.InstancedMesh(MODELS.person.rest, mat, n);
  rest.instanceMatrix = body.instanceMatrix; body.frustumCulled = rest.frustumCulled = false; body.count = rest.count = 0; body.castShadow = rest.castShadow = true;
  for (let i = 0; i < n; i++) { body.setColorAt(i, col.set(SHIRTS[i * 7 % SHIRTS.length])); rest.setColorAt(i, col.set('#ffffff')); } scene.add(body, rest); return { body, rest, n, k: 0 }; }
const putP = (C, x, y, z, yaw, roll = 0, s = 1) => { if (C.k >= C.n) return; dummy.position.set(x, y, z); dummy.rotation.set(0, yaw, roll, 'YXZ'); dummy.scale.set(s, s, s); dummy.updateMatrix(); C.body.setMatrixAt(C.k++, dummy.matrix); };
const flush = C => { C.body.count = C.rest.count = C.k; C.body.instanceMatrix.needsUpdate = true; C.k = 0; };

let plats = [], crowd, hang, boats = null, boatList = [], T = 0, ac = null;
// How full the platforms are: the morning and evening rush is a crush, late at night nearly empty.
const busy = h => { if (!headway('upSlow', h) && !headway('dnSlow', h)) return .02; return (h >= 7.5 && h < 11) || (h >= 17.5 && h < 21.5) ? .95 : h >= 22.5 || h < 6 ? .12 : .4; };

export function init(scene) {
  // platform standing spots: every few square metres of each ground-level platform
  for (const p of W.M.plat) { if (p[0] > 3) continue; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, S = 0; for (let i = 1, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); S += p[j] * p[i + 1] - p[i] * p[j + 1]; }
    const want = Math.min(140, Math.abs(S) / 2 / 7), spots = []; for (let t = 0; t < want * 6 && spots.length < want; t++) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (pip(p, 1, x, z)) spots.push({ x, z, hx: x, hz: z, yaw: Math.random() * 6.28, ph: Math.random() * 9, mode: 0, back: 0, c: (Math.random() * 1e3) | 0 }); }
    if (spots.length) plats.push({ y: p[0], cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, x0, x1, z0, z1, spots, out: [] }); }
  crowd = crowdMesh(scene, 900); hang = crowdMesh(scene, 320);
  // the creek and the sea: fishing boats where the water is open, mostly off Bhayandar West and up the creek
  const big = a => { let S = 0; for (let i = 1, j = a.length - 2; i < a.length; j = i, i += 2) S += a[j] * a[i + 1] - a[i] * a[j + 1]; return Math.abs(S) / 2; };
  const water = W.M.area.filter(a => a[0] === 0 && big(a) > 150000), at = [];   // the creek and the sea, not the talaos and ponds
  for (let t = 0; t < 6000 && water.length && at.length < 26; t++) { const a = water[Math.random() * water.length | 0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 1; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 1]); z1 = Math.max(z1, a[i + 1]); }
    const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (Math.hypot(x + 1800, z + 2600) > 3800) continue;
    if ([[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]].every(([dx, dz]) => pip(a, 1, x + dx, z + dz)) && !at.some(b => Math.hypot(b.x - x, b.z - z) < 25)) at.push({ x, z, yaw: Math.random() * 6.28, ph: Math.random() * 9, moor: Math.random() < .6 }); }
  if (at.length) { boats = new THREE.InstancedMesh(boatGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), at.length); boats.castShadow = true; boats.receiveShadow = true;
    at.forEach((b, i) => boats.setColorAt(i, col.set(['#2f6fb5', '#c0392b', '#2e8b57', '#f1c40f', '#1d4e89', '#e67e22'][i % 6]))); boatList = at; scene.add(boats); } }

// A Koli fishing boat: a long hull with a raised prow, a little cabin, a mast with flags. White parts take the boat's own colour.
function boatGeo() { const parts = [], add = (g, c, f) => { if (f) f(g.attributes.position); const n = g.attributes.position.count, cs = new Float32Array(n * 3); const cc = new THREE.Color(c); for (let i = 0; i < n; i++) cs.set([cc.r, cc.g, cc.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); parts.push(g.index ? g.toNonIndexed() : g); };
  add(new THREE.BoxGeometry(2.3, .9, 9, 1, 1, 6), '#ffffff', p => { for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i), t = Math.max(0, (Math.abs(z) - 2.5) / 2); p.setX(i, p.getX(i) * (1 - .75 * Math.min(1, t)) * (y < 0 ? .7 : 1)); if (z > 0) p.setY(i, y + t * t * .5); } });   // tapered, the prow swept up
  add(new THREE.BoxGeometry(2.36, .14, 9.02, 1, 1, 6), '#f4f1e6', p => { for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = Math.max(0, (Math.abs(z) - 2.5) / 2); p.setX(i, p.getX(i) * (1 - .75 * Math.min(1, t))); p.setY(i, p.getY(i) + .38 + (z > 0 ? t * t * .5 : 0)); } });   // the white gunwale stripe
  add(new THREE.BoxGeometry(1.5, 1.1, 2), '#8a5a3a', p => { for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) + 1); p.setZ(i, p.getZ(i) - 1.8); } });
  add(new THREE.CylinderGeometry(.05, .07, 5, 5), '#5b4632', p => { for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) + 2.9); p.setZ(i, p.getZ(i) + 1.2); } });
  for (const [y, c] of [[4.9, '#ff6f00'], [4.4, '#e53935'], [3.9, '#43a047']]) add(new THREE.BoxGeometry(.03, .35, .7), c, p => { for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) + y); p.setZ(i, p.getZ(i) + 1.6); } });
  const pos = [], cl = []; for (const g of parts) { pos.push(...g.attributes.position.array); cl.push(...g.attributes.color.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.computeVertexNormals(); return g; }

// ---------- sound: the EMU horn, and the announcements
export const sound = ctx => { ac = ctx; };
function emuHorn(vol, pan = 0) { if (!ac || vol < .005) return; const g = ac.createGain(), f = ac.createBiquadFilter(), p = ac.createStereoPanner(); f.type = 'lowpass'; f.frequency.value = 1600; p.pan.value = Math.max(-1, Math.min(1, pan));
  const t = ac.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .08); g.gain.setValueAtTime(vol, t + 1.1); g.gain.exponentialRampToValueAtTime(.0001, t + 1.6); g.connect(f).connect(p).connect(ac.destination);
  for (const hz of [311, 370, 466]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(g); o.start(t); o.stop(t + 1.7); } }
const DEV = { Bhayandar: 'भाईंदर', 'Mira Road': 'मीरा रोड', 'Dahisar (East)': 'दहिसर पूर्व', Kashigaon: 'काशीगाव', Miragaon: 'मीरागाव', 'Pandurang Wadi': 'पांडुरंग वाडी', Kandarpada: 'कांदरपाडा', 'Anand Nagar': 'आनंद नगर',
  Virar: 'विरार', Churchgate: 'चर्चगेट', Borivali: 'बोरिवली', Andheri: 'अंधेरी', Dadar: 'दादर', 'Nala Sopara': 'नालासोपारा', 'Vasai Road': 'वसई रोड', 'Dahanu Road': 'डहाणू रोड', Gundavali: 'गुंदवली', 'Andheri (W)': 'अंधेरी पश्चिम' };
const dev = n => DEV[n] || n; let voices = []; const loadVoices = () => { voices = speechSynthesis?.getVoices?.() || []; }; if (typeof speechSynthesis !== 'undefined') { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(lines) { if (typeof speechSynthesis === 'undefined' || !ac) return; speechSynthesis.cancel();
  for (const [lang, text] of lines) { const v = voices.find(v => v.lang.replace('_', '-').toLowerCase().startsWith(lang)); if (!v && lang !== 'en') continue;   // a language with no voice on this device is skipped
    const u = new SpeechSynthesisUtterance(text); u.lang = v?.lang || 'en-IN'; if (v) u.voice = v; else { const en = voices.find(v => /en[-_]IN/i.test(v.lang)); if (en) u.voice = en; } u.rate = .95; u.volume = .9; speechSynthesis.speak(u); } }
// On board: "next station", in the order the Western line uses: Marathi, Hindi, English.
export function nextStation(name, metro) { speak([['mr', `पुढील ${metro ? 'स्थानक' : 'स्टेशन'} ${dev(name)}`], ['hi', `अगला स्टेशन ${dev(name)}`], ['en', `Next station, ${name}.${metro ? ' Doors will open on the left.' : ''}`]]); }
// On the platform: the local is coming in.
export function arriving(train, station) { const m = /^(.*) (Slow|Fast)$/.exec(train), metro = !m, dest = m ? m[1] : train.split('→ ')[1] || train, fast = m && m[2] === 'Fast';
  if (metro) return speak([['hi', `${dev(dest)} की ओर जाने वाली मेट्रो थोड़ी ही देर में आ रही है।`], ['en', `The metro towards ${dest} is arriving at ${station}.`]]);
  speak([['mr', `${dev(dest)} कडे जाणारी ${fast ? 'जलद' : 'धीमी'} लोकल थोड्याच वेळात येत आहे.`], ['hi', `${dev(dest)} की ओर जाने वाली ${fast ? 'तेज़' : 'धीमी'} लोकल थोड़ी ही देर में आ रही है।`], ['en', `The ${dest} ${fast ? 'fast' : 'slow'} local is arriving shortly at ${station}.`]]); }

// ---------- every frame
const honked = new Map(), wasAt = new Map();
export function update(dt, cx, cz, camYaw) { T += dt; const h = sky.hour, b = busy(h), trains = traffic.liveTrains();
  // the platforms
  for (const P of plats) { if (Math.abs(P.cx - cx) > 600 || Math.abs(P.cz - cz) > 600) continue; const want = Math.round(P.spots.length * b);
    const stopped = trains.filter(t => t.line === 'wr' && t.at && Math.abs(t.v) < .5 && (() => { const [x, z] = t.coach((t.cars - 1) / 2 | 0); return x > P.x0 - 40 && x < P.x1 + 40 && z > P.z0 - 300 && z < P.z1 + 300; })());
    for (const t of stopped) if (!wasAt.get(t.id)) { wasAt.set(t.id, 1); for (let i = 0; i < t.cars; i++) { const [x, z] = t.coach(i); for (let k = 0; k < 1 + b * 3; k++) { const side = Math.random() < .5 ? 1 : -1; P.out.push({ x: x + (Math.random() - .5) * 8, z, tx: P.cx + (Math.random() - .5) * (P.x1 - P.x0), tz: P.cz + (Math.random() - .5) * (P.z1 - P.z0) * .6, side, life: 25, c: Math.random() * 1e3 | 0 }); } } }   // the doors open and a crowd pours out
    P.spots.forEach((s, i) => { if (i >= want && s.mode === 0) return; if (s.back > 0) { s.back -= dt; if (s.back <= 0) { s.x = s.hx; s.z = s.hz; s.mode = 0; } return; }
      if (s.mode === 0 && stopped.length && Math.random() < dt * 1.5) { let best = null, bd = 18 * 18; for (const t of stopped) for (let c = 0; c < t.cars; c++) { const [x, z] = t.coach(c), d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < bd) { bd = d; best = [x, z]; } } if (best) { s.mode = 1; s.tx = best[0] + (s.x > best[0] ? 1.4 : -1.4); s.tz = best[1] + (Math.random() - .5) * 14; } }   // the rush for the door
      if (s.mode === 1) { const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz); if (d < .5 || !stopped.length) { s.mode = 2; s.back = 20 + Math.random() * 60; return; } const sp = 2.6 * dt / d; s.x += dx * sp; s.z += dz * sp; s.yaw = Math.atan2(dx, dz);
        putP(crowd, s.x, P.y + .12 + Math.abs(Math.sin(T * 9 + s.ph)) * .06, s.z, s.yaw); }
      else putP(crowd, s.x, P.y + .12, s.z, s.yaw + Math.sin(T * .4 + s.ph) * .25, Math.sin(T * 1.1 + s.ph) * .02); });   // waiting: shifting weight, looking down the line
    P.out = P.out.filter(o => { o.life -= dt; const dx = o.tx - o.x, dz = o.tz - o.z, d = Math.hypot(dx, dz); if (d < .6 || o.life < 0) return false; const sp = 1.7 * dt / d; o.x += dx * sp; o.z += dz * sp; putP(crowd, o.x, P.y + .12 + Math.abs(Math.sin(T * 8 + o.c)) * .06, o.z, Math.atan2(dx, dz)); return true; }); }
  for (const t of trains) if (!t.at) wasAt.delete(t.id);
  flush(crowd);
  // hanging out of the doors: the Mumbai local at rush hour
  for (const t of trains) { if (t.line !== 'wr') continue; const [mx, mz] = t.coach((t.cars - 1) / 2 | 0); if (Math.abs(mx - cx) > 450 || Math.abs(mz - cz) > 450) continue; const full = b > .9 ? .75 : b > .35 ? .25 : 0; if (!full) continue;
    for (let i = 0; i < t.cars; i++) { const [x, z, yaw] = t.coach(i), fx = Math.sin(yaw), fz = Math.cos(yaw);
      for (const [al, sd] of [[-5.4, 1], [5.4, 1], [-5.4, -1], [5.4, -1]]) for (let k = 0; k < 2; k++) { if (rnd(t.id * 31 + i * 8 + (al > 0 ? 2 : 0) + (sd > 0 ? 1 : 0), k) > full) continue;
        const off = 1.72 + k * .18, ax = al + (k ? .55 : -.2), px = x + fx * ax + fz * sd * off, pz = z + fz * ax - fx * sd * off, lean = sd * (.18 + k * .12) + Math.sin(T * 2 + i + k) * .03 * Math.min(1, Math.abs(t.v) / 10);
        putP(hang, px, t.y + 1.18, pz, yaw + (sd > 0 ? -Math.PI / 2 : Math.PI / 2) * .4, lean); } } }
  flush(hang);
  // the horn: a local blows as it runs through
  for (const t of trains) if (t.line === 'wr' && Math.abs(t.v) > 12) { const [x, z] = t.coach(0), d = Math.hypot(x - cx, z - cz); if (d < 380 && T - (honked.get(t.id) || -99) > 45) { honked.set(t.id, T); emuHorn(.11 * (1 - d / 380), -Math.sin(Math.atan2(x - cx, z - cz) - camYaw)); } }
  // the boats, rocking on the creek
  if (boats) { boatList.forEach((o, i) => { const sw = Math.sin(T * 1.15 + o.ph), drift = o.moor ? 0 : Math.sin(T * .012 + o.ph) * 35; dummy.position.set(o.x + Math.sin(o.yaw) * drift, .1 + sw * .1, o.z + Math.cos(o.yaw) * drift);
    dummy.rotation.set(Math.sin(T * .9 + o.ph) * .05, o.yaw + Math.sin(T * .07 + o.ph) * .25, Math.sin(T * 1.05 + o.ph * 1.3) * .08, 'YXZ'); dummy.scale.setScalar(1); dummy.updateMatrix(); boats.setMatrixAt(i, dummy.matrix); }); boats.instanceMatrix.needsUpdate = true; } }
export const boatSpots = () => boatList.map(b => [b.x, b.z]);
