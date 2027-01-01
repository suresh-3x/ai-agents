// The silly side of the city: cows standing in the road, potholes, street dogs that chase scooters, snack carts,
// parked vehicles, what people mutter as you pass, red-light fines, and your aura.
import * as THREE from './three.js';
import { W, fr, inside, nearestNode, pickNode, NECK } from './world.js';
import { weather } from './feel.js';
import { MODELS, PAINTS } from './models.js';
import * as traffic from './traffic.js';

export const F = { aura: 0, holes: 0, shake: 0, boost: 0, flood: 0, hop: 0, vy: 0, wheel: 0, slide: 0, dance: false,
  S: { cows: 0, fines: 0, knocked: 0, dents: 0, caught: 0, escaped: 0, danced: 0, air: 0, wheel: 0, drift: 0, floated: false } };   // S: what you got up to, for the newspaper
const any = l => l[Math.random() * l.length | 0], dummy = new THREE.Object3D(), colour = new THREE.Color();
const SAY = ['Bhai, signal dekh le!', 'Ek cutting chai dena', 'Virar fast pakadni hai', 'Rent kitna hai idhar?', 'Arey, side de na!', 'Kal se gym pakka', 'Network nahi aa raha', 'Yeh road phir khod diya?', 'Mira Road best hai, boss', 'Aaj paani aaya kya?', 'Auto! Auto! Koi nahi rukta', 'Monday phir aa gaya', 'Bas 5 minute mein pahunchta hoon', 'Itna traffic? Shaadi hai kya?'];
const HOLE = ['Free suspension test.', 'This road has been under repair since 2009.', 'Moon surface, Mira Road edition.', 'Your spine has left the chat.', 'The contractor says hello.'];
const RANK = [[-300, 'NPC'], [200, 'New in town'], [800, 'Local legend'], [2000, 'Bhai of Bhayandar'], [1e9, 'Sigma of Mira Road']];
export const rank = () => RANK.find(r => F.aura < r[0])[1];

// What stands at each mid-road point, decided once from the point's number so the city stays the same on every visit.
// [name, chance up to, metres from the centre line for a road w wide, how wide it blocks, narrowest road it goes on]
const TYPES = [['cow', .03, w => w * .2, 2, 6], ['hole', .11, w => w * .22, 0, 0], ['cart', .16, w => w / 2 + 1.4, 1.3, 0], ['pbike', .27, w => w / 2 + .5, .6, 0], ['pcar', .36, w => w / 2 + .9, 1.3, 7], ['dog', .41, w => w / 2 + 1.7, 0, 0], ['hump', .46, () => 0, 0, 6]];
const seen = new Map(), near = [], pools = {}, bubbles = [];
function prop(i) { if (seen.has(i)) return seen.get(i); let p = null; const n = W.nodes[i], l = W.adj[i];
  if (l.length === 2 && n[1] < .5) { const r = fr(i, 21), t = TYPES.find(t => r < t[1]), [b, w] = l[0];
    if (t && w >= t[4]) { const B = W.nodes[b], dx = B[0] - n[0], dz = B[2] - n[2], d = Math.hypot(dx, dz) || 1, side = fr(i, 22) < .5 ? -1 : 1, off = t[2](w), nx = dz / d * side, nz = -dx / d * side, x = n[0] + nx * off, z = n[2] + nz * off;
      if (off < w / 2 || !inside(x, z)) p = { i, t: t[0], x, y: n[1], z, w, nx, nz, ux: dx / d, uz: dz / d, off, r: t[3], honks: 0, yaw: t[0] === 'cow' ? fr(i, 23) * 6.28 : t[0] === 'cart' ? Math.atan2(-nx, -nz) : Math.atan2(dx, dz) + (side < 0 ? Math.PI : 0) }; } }
  seen.set(i, p); return p; }
function refill(px, pz) { near.length = 0; for (const k in pools) pools[k].n = 0;
  W.nodes.forEach((n, i) => { if ((n[0] - px) ** 2 + (n[2] - pz) ** 2 > 260 * 260) return; const p = prop(i), pool = p && pools[p.t]; if (!pool || pool.n >= pool.cap || (chase && chase.p === p)) return; near.push(p);
    dummy.position.set(p.x, p.y + (p.t === 'hole' ? .215 : .2), p.z); dummy.rotation.set(0, p.yaw, 0); dummy.scale.set(p.t === 'hole' ? .8 + fr(i, 24) : p.t === 'hump' ? p.w : 1, 1, p.t === 'hole' ? .7 + fr(i, 25) * .6 : 1); dummy.updateMatrix();
    for (const m of pool.m) m.setMatrixAt(pool.n, dummy.matrix); if (pool.tint) pool.m[0].setColorAt(pool.n, colour.set(pool.tint[fr(i, 26) * pool.tint.length | 0])); pool.n++; });
  for (const k in pools) for (const m of pools[k].m) { m.count = pools[k].n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }

// ---------- sounds: a moo, a bark, a thud
let ac; export const sound = ctx => { ac = ctx; };
function sfx(type, f1, f2, len, vol = .08) { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + len); f.frequency.value = 900;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(f).connect(g).connect(ac.destination); o.start(); o.stop(t + len); }
const moo = () => sfx('sawtooth', 150, 95, 1.1, .12), bark = () => { sfx('square', 620, 300, .11); setTimeout(() => sfx('square', 560, 280, .12), 170); }, thud = () => sfx('sine', 110, 40, .25, .3);

let neckT = 0, toast, runner, water, dancers = [], groom, bar = null, barT = 25, beat = 0, wetSaid = false, chase = null, tick = 0, chat = 0, calm = 0, fed = 0, fined = 0, cowT = 0, nd = -1, from = -1;
export function init(scene, say) { toast = say;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .1 }), hard = { hole: new THREE.MeshStandardMaterial({ color: '#191817', roughness: .5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), hump: new THREE.MeshStandardMaterial({ color: '#e0a800', roughness: .8 }) }, pool = (k, cap, geos, tint) => { if (geos.some(g => !g)) return;
    pools[k] = { cap, n: 0, tint, m: geos.map((g, j) => { const m = new THREE.InstancedMesh(g, hard[k] || mat, cap); m.frustumCulled = false; m.castShadow = k !== 'hole'; m.receiveShadow = k === 'hole'; m.count = 0; scene.add(m); return m; }) }; };
  pool('cow', 12, [MODELS.cow?.Idle[0]]); pool('hole', 40, [new THREE.CircleGeometry(1.15, 9).rotateX(-Math.PI / 2)]); pool('cart', 16, [MODELS.cart?.Idle[0]]); pool('dog', 16, [MODELS.dog?.Idle[0]]);
  pool('hump', 14, [new THREE.BoxGeometry(1, .16, .9).translate(0, .06, 0)]);
  pool('pbike', 40, [MODELS.bike.body, MODELS.bike.bare || MODELS.bike.rest], PAINTS.bike); pool('pcar', 30, [MODELS.car.body, MODELS.car.rest], PAINTS.car);
  if (MODELS.dog) { runner = new THREE.Mesh(MODELS.dog.Gallop[0], mat); runner.visible = false; runner.castShadow = true; scene.add(runner); }
  // the flood: brown water that rises over the roads when it has rained hard for a while
  water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6f6048', roughness: .06, metalness: .35, transparent: true, opacity: .86, depthWrite: false })); water.visible = false; water.renderOrder = 2; scene.add(water);
  // the baraat: a wedding party dancing down the road, the groom riding in on a cow (the horse cancelled)
  const pf = MODELS.person.frames?.[0] || MODELS.person; for (const g of [pf.body, pf.rest]) { const m = new THREE.InstancedMesh(g, mat, 14); m.frustumCulled = false; m.count = 0; scene.add(m); dancers.push(m); }
  for (let j = 0; j < 14; j++) dancers[0].setColorAt(j, colour.set(['#ff2e63', '#ffd23f', '#08d9d6', '#ff9a00', '#b56cff', '#f4f4f2'][j % 6]));
  groom = new THREE.Group(); if (MODELS.cow) groom.add(new THREE.Mesh(MODELS.cow.Idle[0], mat)); for (const g of [pf.body, pf.rest]) { const m = new THREE.Mesh(g, mat); m.position.y = MODELS.cow ? 1.2 : 0; groom.add(m); } groom.visible = false; scene.add(groom);
  for (let i = 0; i < 3; i++) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.material.map.colorSpace = THREE.SRGBColorSpace; s.scale.set(3.6, .9, 1); s.visible = false; scene.add(s); bubbles.push({ s, c, g: null }); } }
function speak(b, text) { const g = b.c.getContext('2d'); g.clearRect(0, 0, 512, 128); g.font = '700 40px system-ui, sans-serif'; const w = Math.min(490, g.measureText(text).width + 44); g.fillStyle = '#fffffff0'; g.beginPath(); g.roundRect(256 - w / 2, 8, w, 84, 26); g.fill();
  g.beginPath(); g.moveTo(236, 90); g.lineTo(256, 122); g.lineTo(276, 90); g.fill(); g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 52, w - 30); b.s.material.map.needsUpdate = true; }

// Is the way ahead blocked by a cow, a cart or a parked vehicle? Running into a cow costs you.
export function bump(x, z) { if (bar && (bar.x - bar.ux * 5 - x) ** 2 + (bar.z - bar.uz * 5 - z) ** 2 < 49) return true;
  for (const p of near) if (p.r && (p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) { if (p.t === 'cow' && cowT <= 0) { cowT = 4; F.aura -= 100; F.S.cows++; moo(); toast(any(['Gau mata has right of way. −100 aura', 'You vs a cow. The cow won. −100 aura'])); } return true; } return false; }
// Horn at a cow: it thinks about it, and on the third horn it moves over.
export function honk(P) { for (const p of near) if (p.t === 'cow' && p.off < p.w / 2 && (p.x - P.x) ** 2 + (p.z - P.z) ** 2 < 18 * 18) { moo();
  if (++p.honks < 3) return toast(p.honks === 1 ? 'The cow has heard better horns.' : 'Horn 2 of 3. The cow is thinking about it.');
  const d = p.w / 2 + 1.3 - p.off; p.x += p.nx * d; p.z += p.nz * d; p.off = p.w / 2 + 1.3; F.aura += 50; tick = 0; return toast('The cow has adjusted. +50 aura'); } }

function party(dt, P, x, z) { const t = traffic.T.time;
  if (!bar && (barT -= dt) < 0) { barT = 2; const i = pickNode(x, z, 90, 170), n = W.nodes[i]; if (i >= 0 && n[1] < .5 && W.adj[i].length === 2 && W.adj[i][0][1] >= 6) { const b = W.nodes[W.adj[i][0][0]], d = Math.hypot(b[0] - n[0], b[2] - n[2]) || 1; bar = { x: n[0], y: n[1], z: n[2], ux: (b[0] - n[0]) / d, uz: (b[2] - n[2]) / d, t: 80 }; barT = 110; } }
  F.dance = false; F.bar = bar; if (!bar) return; const d = Math.hypot(bar.x - x, bar.z - z); bar.t -= dt; bar.x += bar.ux * .5 * dt; bar.z += bar.uz * .5 * dt;
  if (bar.t < 0 || d > 330) { bar = null; groom.visible = false; for (const m of dancers) m.count = 0; return; }
  const fr6 = MODELS.person.frames; if (fr6) { const f = fr6[Math.floor(t * 9) % fr6.length]; dancers[0].geometry = f.body; dancers[1].geometry = f.rest; }
  for (let j = 0; j < 14; j++) { const lx = (j % 3 - 1) * 1.7, lz = -2.5 - (j / 3 | 0) * 1.8; dummy.position.set(bar.x + bar.ux * lz + bar.uz * lx, bar.y + .2 + Math.abs(Math.sin(t * 7 + j)) * .3, bar.z + bar.uz * lz - bar.ux * lx); dummy.rotation.set(0, t * 3 * (j % 2 ? 1 : -1) + j, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); for (const m of dancers) m.setMatrixAt(j, dummy.matrix); }
  for (const m of dancers) { m.count = 14; m.instanceMatrix.needsUpdate = true; } dancers[0].instanceColor.needsUpdate = true;
  groom.visible = true; groom.position.set(bar.x, bar.y + .2, bar.z); groom.rotation.y = Math.atan2(bar.ux, bar.uz);
  if (d < 110 && (beat -= dt) < 0) { beat = .26; const k = Math.round(t / .26) % 4; sfx('sine', k % 2 ? 190 : 120, 50, .13, .35 * (1 - d / 110)); }   // the dhol
  if (P.walking && d < 9) { F.dance = true; F.aura += dt * 12; F.S.danced += dt; if (!bar.joined) { bar.joined = true; toast('You joined the baraat. Nobody knows whose wedding it is. Aura rising'); } }
  else if (d < 45 && !bar.said) { bar.said = true; toast('Baraat ahead. The road is closed for dancing. Get out and join in'); } }
// The front page: the biggest thing you did today becomes the headline.
export function headline(ride) { const S = F.S, n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
  const all = [[F.holes * 2, 'Local ' + ride + ' hits ' + n(F.holes, 'pothole') + ' in one day; municipality calls them “features”', 'Engineers confirm the road is “99% complete” for the sixteenth year running.'],
    [S.cows * 6, 'Cow wins standoff with ' + ride + '; traffic applauds', 'The cow declined to comment and carried on standing there.'],
    [S.fines * 7, 'Driver collects ' + n(S.fines, 'e-challan') + ', says the red signal was “mood lighting”', 'Traffic police thank the citizen for a generous donation of ₹' + S.fines * 500 + '.'],
    [S.caught * 8, 'Street dog catches scooter, demands apology', 'Witnesses say the dog was “not even running at full speed”.'],
    [S.escaped * 6, 'Scooter outruns street dog; dog blames poor sleep', 'A rematch is expected tonight near the same garbage bin.'],
    [S.floated ? 12 : 0, 'Mira Road declared the Venice of the North', 'A ' + ride + ' was last seen floating towards Bhayandar creek.'],
    [S.danced > 3 ? 12 + S.danced / 4 : 0, 'Uninvited guest dances at stranger’s baraat for ' + Math.round(S.danced) + ' seconds', 'The groom, who arrived on a cow, said “the more the merrier”.'],
    [S.wheel > 2 ? S.wheel * 1.5 : 0, 'Scooter spends more time on one wheel than two', 'The front tyre has asked to be let go.'],
    [S.drift > 2 ? S.drift * 1.5 : 0, 'Sedan seen travelling sideways near the signal', 'Its tyres have filed a formal complaint.'],
    [S.air * 4, ride[0].toUpperCase() + ride.slice(1) + ' achieves flight over unmarked speed breaker', 'Air traffic control was not informed.'],
    [1, 'Resident completes commute without incident; scientists baffled', 'Experts call it “statistically impossible” for Mira Bhayandar.']].sort((a, b) => b[0] - a[0]);
  const more = all.slice(1).filter(a => a[0] > 1).map(a => a[1]).concat('Weather: 100% chance of potholes, with scattered cows', 'To let: 1BHK, five minutes from the station (by helicopter)', 'Lost: one street dog’s dignity, near the garbage bin').slice(0, 3);
  return [all[0][1], all[0][2], more]; }

export function update(dt, P) { const x = P.walking ? P.wx : P.x, z = P.walking ? P.wz : P.z, v = P.walking ? 0 : Math.abs(P.v);
  F.shake *= Math.exp(-dt * 6); F.boost -= dt; calm -= dt; fed -= dt; fined -= dt; cowT -= dt; if (v > 30) F.aura += dt * 4;
  if ((tick -= dt) < 0) { tick = 1; refill(x, z); }
  // air time after a speed breaker
  if (F.hop > 0) { F.hop += F.vy * dt; F.vy -= 22 * dt; if (F.hop <= 0) { F.hop = F.vy = 0; F.shake = .6; thud(); } }
  // the flood
  F.flood = Math.max(0, Math.min(.6, F.flood + (weather.rain > .9 ? .02 : -.05) * dt)); water.visible = F.flood > .02; water.position.set(x, .14 + F.flood, z);
  if (!P.walking && P.y < 1 && F.flood > .05) P.v -= P.v * F.flood * 2.5 * dt; if (F.flood < .1) wetSaid = false;
  if (F.flood > .4 && !wetSaid) { wetSaid = F.S.floated = true; F.aura += 100; toast('Mira Road is now Venice. Whatever you are driving is officially a boat. +100 aura'); }
  party(dt, P, x, z);
  if (NECK.on && !P.walking && P.y > 3 && (neckT -= dt) < 0 && (x - NECK.x) ** 2 + (z - NECK.z) ** 2 < 900) { neckT = 60; F.aura += 20; toast('Four lanes are now two. “Not a design flaw,” says the authority. +20 aura for surviving'); }
  for (const p of near) { const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (p.t === 'hump' && v > 3 && F.hop <= 0 && d < (p.w / 2 + 1) ** 2 && Math.abs((x - p.x) * p.ux + (z - p.z) * p.uz) < 1.2 && !(p.hit > traffic.T.time)) { p.hit = traffic.T.time + 2;
      if (v > 9) { F.vy = Math.min(9, v * .3); F.hop = .01; F.S.air++; F.aura += 15; toast(any(['Unmarked speed breaker. You are now airborne. +15 aura', 'Speed breaker: 1, suspension: 0. +15 aura', 'Lift-off. Air traffic control was not informed. +15 aura'])); } else F.shake = .25; }
    if (p.t === 'hole' && v > 5 && d < 4.5 && !(p.hit > traffic.T.time)) { p.hit = traffic.T.time + 4; P.v *= P.k === 'sedan' ? .4 : .55; F.shake = P.k === 'sedan' ? 1 : .6; F.aura -= 5; thud(); toast('Pothole #' + ++F.holes + '. ' + any(HOLE)); }
    if (p.t === 'cart' && d < 30 && v < 1 && fed < 0) { fed = 40; F.boost = 45; const cash = P.money >= 25; if (cash) P.money -= 25; toast(cash ? 'Vada pav + cutting chai: ₹25. Walking speed boost on' : 'No cash? Udhaar chalega. Boost on'); }
    if (p.t === 'dog' && runner && !chase && calm < 0 && P.k === 'bike' && v > 3 && d < 120 && (p.x - x) * Math.sin(P.th) + (p.z - z) * Math.cos(P.th) < 0) { chase = { p, x: p.x, z: p.z, t: 7 }; tick = 0; bark(); toast('A street dog has entered the chat. RUN'); } }
  if (chase) { const dx = x - chase.x, dz = z - chase.z, d = Math.hypot(dx, dz) || 1; chase.x += dx / d * 9.5 * dt; chase.z += dz / d * 9.5 * dt; chase.t -= dt;
    runner.visible = true; runner.geometry = MODELS.dog.Gallop[Math.floor(traffic.T.time * 12) % 4]; runner.position.set(chase.x, chase.p.y + .2, chase.z); runner.rotation.y = Math.atan2(dx, dz); if (Math.random() < dt * 1.5) bark();
    const got = d < 1.7 && !P.walking; if (got || chase.t < 0 || d > 45 || P.walking) { if (got) { F.S.caught++; P.v *= .2; F.shake = .5; F.aura -= 150; toast('The dog caught you. It only wanted to say hi. −150 aura'); } else if (!P.walking) { F.S.escaped++; F.aura += 100; toast('You outran the dog. +100 aura'); }
      chase = null; calm = 25; tick = 0; runner.visible = false; } }
  // jumping a red signal: checked as you leave the junction
  if (!P.walking) { const i = nearestNode(P.x, P.z); if (i !== nd) { if (nd >= 0 && from >= 0 && v > 5 && fined < 0 && traffic.redAt(from, nd)) { fined = 12; F.S.fines++; P.money -= 500; F.aura -= 50; toast('Red signal jumped. ₹500 e-challan. Smile for the camera'); } from = nd; nd = i; } }
  // what people are saying as you pass
  if ((chat -= dt) < 0) { chat = 4; const l = traffic.T.agents.filter(g => g.live && g.k === 'person' && (g.x - x) ** 2 + (g.z - z) ** 2 < 22 * 22); for (const b of bubbles) { b.g = l.length && Math.random() < .7 ? l.splice(Math.random() * l.length | 0, 1)[0] : null; if (b.g) speak(b, any(SAY)); } }
  for (const b of bubbles) { b.s.visible = !!(b.g && b.g.live); if (b.s.visible) b.s.position.set(b.g.x, b.g.y + 2.5, b.g.z); } }
