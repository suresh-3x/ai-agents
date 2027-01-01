// Running a vehicle for a living: fuel at the city's real petrol pumps, wear and tear, punctures, breakdowns, the roadside mechanic,
// and a day book of what you earned and spent, with three targets for each game day and a report when the day ends.
import * as THREE from './three.js';
import { W, heightAt, inside } from './world.js';
import { KINDS } from './models.js';
import * as particles from './particles.js';

// Fuel by vehicle: what it burns, tank size, and use per km. Use is a few times the real figure so that a tank lasts a long session, not a week.
// Prices are rough Mumbai pump prices for late 2026.
const FUEL = { petrol: ['Petrol', 'L', 103.5], diesel: ['Diesel', 'L', 90], cng: ['CNG', 'kg', 77] };
const TANK = { auto: ['cng', 4.5, .085], bike: ['petrol', 5, .05], car: ['petrol', 32, .17], suv: ['diesel', 45, .2], sedan: ['petrol', 40, .24], bus: ['diesel', 140, .9], truck: ['diesel', 120, .8] };
const MASS = { bike: 1, auto: 2.2, sedan: 4, car: 4, suv: 4.5, bus: 12, truck: 14 };
export const S = { pumps: [], at: null, fill: 0, help: null, said: {}, pull: 0 };
let P, F, toast, el, dayEl, lastMoney = null, lastHoles = 0, lastDents = 0, lastFines = 0, lastKnock = 0, lastX = null, lastZ = 0, lastHour = null, smokeT = 0;
const STORE = 'mbs-sim1', fmt = n => '₹' + Math.round(n).toLocaleString('en-IN');
const book = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || null; } catch { return null; } })() || { day: 1, streak: 0, best: 0, today: null };
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(book)); } catch {} };

// ---------- the day book
const TARGETS = [
  ['profit', n => 'Take home ' + fmt(n) + ' after costs', d => d.earned - d.spent, [600, 900, 1200, 1500]],
  ['jobs', n => 'Finish ' + n + ' jobs', d => d.jobs, [4, 6, 8, 10]],
  ['km', n => 'Drive ' + n + ' km', d => d.km, [8, 12, 18, 25]],
  ['clean', () => 'No challans, no one knocked over', d => d.fines + d.knocked === 0 ? 1 : 0, [1]],
  ['careful', () => 'End the day with the vehicle above 70%', d => P.hp >= 70 ? 1 : 0, [1]],
  ['train', () => 'Ride a local or metro train', d => d.train ? 1 : 0, [1]],
];
const newDay = () => { const seed = book.day * 7919, pick = []; for (let i = 0; pick.length < 3 && i < 40; i++) { const t = TARGETS[(seed + i * 13 + (i * i * 5)) % TARGETS.length]; if (!pick.some(p => p.k === t[0])) { const n = t[3][(seed >> 3 + i) % t[3].length]; pick.push({ k: t[0], n, done: false }); } }
  book.today = { earned: 0, spent: 0, fuel: 0, repair: 0, jobs: 0, km: 0, fines: 0, knocked: 0, train: false, aura: F.aura, goals: pick }; save(); };
const T = k => TARGETS.find(t => t[0] === k);
const goalText = g => { const t = T(g.k), v = t[2](book.today); return (g.done ? '✅ ' : '◻️ ') + t[1](g.n) + (t[3].length > 1 && !g.done ? ` <span style="opacity:.7">(${g.k === 'profit' ? fmt(Math.max(0, v)) : g.k === 'km' ? v.toFixed(1) : v} / ${g.k === 'profit' ? fmt(g.n) : g.n})</span>` : ''); };
function goals(final) { for (const g of book.today.goals) if (!g.done) { const t = T(g.k), v = t[2](book.today), end = g.k === 'clean' || g.k === 'careful';
    if ((end ? final : true) && v >= g.n) { g.done = true; F.aura += 100; if (!final) toast('Target done: ' + t[1](g.n) + ' · +100 aura'); } } }
function report(final) { const d = book.today, net = d.earned - d.spent, done = d.goals.filter(g => g.done).length;
  const say = net > 1500 ? 'A seth in the making. Tomorrow you buy a second auto.' : net > 600 ? 'A good day. Ghar pe biryani banegi.' : net > 0 ? 'You broke even and then some. Chai is on you.' : 'The city won today. Kal phir se.';
  dayEl.innerHTML = `<div style="background:#1b2230;border:1px solid #fff3;border-radius:14px;padding:16px 22px;max-width:min(420px,90vw);text-align:left">
    <h2 style="margin:0 0 2px;font-size:19px">${final ? 'Day ' + book.day + ' is over' : 'Day ' + book.day + ' so far'}</h2><div style="opacity:.7;margin-bottom:10px">${final ? say : 'The day ends at midnight. Targets give +100 aura each.'}</div>
    <table style="width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums">
    <tr><td>Earned (${d.jobs} jobs)</td><td style="text-align:right;color:#39e67b">${fmt(d.earned)}</td></tr>
    <tr><td>Fuel</td><td style="text-align:right;color:#ff8a7a">−${fmt(d.fuel)}</td></tr>
    <tr><td>Repairs and mechanic</td><td style="text-align:right;color:#ff8a7a">−${fmt(d.repair)}</td></tr>
    <tr><td>Fines, bills, snacks</td><td style="text-align:right;color:#ff8a7a">−${fmt(d.spent - d.fuel - d.repair)}</td></tr>
    <tr style="border-top:1px solid #fff4;font-weight:700"><td>Take home</td><td style="text-align:right;color:${net >= 0 ? '#ffe08a' : '#ff8a7a'}">${net < 0 ? '−' : ''}${fmt(Math.abs(net))}</td></tr>
    <tr><td style="opacity:.7">Driven</td><td style="text-align:right;opacity:.7">${d.km.toFixed(1)} km</td></tr></table>
    <h3 style="margin:12px 0 4px;font-size:13px;color:#ffe08a">Today's targets</h3><div style="line-height:1.7">${d.goals.map(goalText).join('<br>')}</div>
    <div style="opacity:.7;margin-top:10px">${final ? (done === 3 ? 'All three: streak ' + book.streak + ' day' + (book.streak === 1 ? '' : 's') + '.' : 'Streak reset.') + ' ' : 'Streak: ' + book.streak + ' · '}Best take home: ${fmt(book.best)}</div>
    <div style="margin-top:12px;text-align:right"><button id="dayX">${final ? 'Start day ' + (book.day + 1) : 'Close'}</button></div></div>`;
  dayEl.style.display = 'grid'; dayEl.querySelector('#dayX').onclick = () => { dayEl.style.display = 'none'; }; }
export function showDay(on = dayEl.style.display !== 'grid') { if (on) { goals(false); report(false); } else dayEl.style.display = 'none'; }
function endDay() { const d = book.today; if (d.km < .3 && d.jobs === 0 && d.earned === 0) { book.day++; newDay(); return; }   // nothing happened: no report
  goals(true); const net = d.earned - d.spent, all = d.goals.every(g => g.done); book.streak = all ? book.streak + 1 : 0; book.best = Math.max(book.best, net); report(true); book.day++; newDay(); }

// ---------- the pumps: canopies over the real ones in the map, facing the road they stand on
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: .6 });
function priceBoard() { const c = document.createElement('canvas'); c.width = 256; c.height = 384; const g = c.getContext('2d'); g.fillStyle = '#16304f'; g.fillRect(0, 0, 256, 384); g.fillStyle = '#fff'; g.font = '800 34px system-ui'; g.textAlign = 'center'; g.fillText('FUEL', 128, 52);
  ['petrol', 'diesel', 'cng'].forEach((k, i) => { const [n, u, p] = FUEL[k]; g.fillStyle = '#0b1a2c'; g.fillRect(14, 82 + i * 96, 228, 80); g.fillStyle = '#9fc2ff'; g.font = '700 24px system-ui'; g.fillText(n.toUpperCase() + ' /' + u, 128, 112 + i * 96); g.fillStyle = '#ff5d3a'; g.font = '800 38px ui-monospace, monospace'; g.fillText(p.toFixed(2), 128, 152 + i * 96); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const under = new THREE.MeshStandardMaterial({ color: '#f4f6f8', roughness: .5, emissive: '#fff6e0', emissiveIntensity: 0 });
export function init(scene, p, f, say) { P = p; F = f; toast = say;
  el = document.createElement('div'); el.style.cssText = 'font-size:12px;margin-top:3px;font-variant-numeric:tabular-nums'; document.getElementById('info').appendChild(el);
  dayEl = document.createElement('div'); dayEl.style.cssText = 'position:fixed;inset:0;display:none;place-items:center;background:#10141cc8;z-index:6'; document.body.appendChild(dayEl);
  if (!book.today) newDay();
  const top = mat('#f4f6f8'), band = mat('#1f5fa8'), red = mat('#d63a2a'), grey = mat('#9aa1a8'), board = new THREE.MeshBasicMaterial({ map: priceBoard() });
  for (const [x, z, k, name] of W.M.poi) { if (k !== 6) continue;
    let best = null, bd = 1e18; for (const w of W.ways) { if (w.foot || w.w < 6) continue; const q = w.p; for (let i = 0; i + 5 < q.length; i += 3) { const ax = q[i], az = q[i + 2], bx = q[i + 3], bz = q[i + 5], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), cx = ax + dx * t, cz = az + dz * t, d = (x - cx) ** 2 + (z - cz) ** 2; if (d < bd) { bd = d; best = { cx, cz, dx, dz, w: w.w }; } } }
    if (!best) continue; const l = Math.hypot(best.dx, best.dz), ux = best.dx / l, uz = best.dz / l; let nx = -uz, nz = ux; if ((x - best.cx) * nx + (z - best.cz) * nz < 0) { nx = -nx; nz = -nz; }
    // slide it along the road until the canopy is clear of the buildings (the pump's own shop is often mapped as one)
    const off = best.w / 2 + 7.5, free = (cx, cz) => ![[0, 0], [5.5, 9], [-5.5, 9], [5.5, -9], [-5.5, -9]].some(([a, b]) => inside(cx + nx * a + ux * b, cz + nz * a + uz * b));
    let px = best.cx + nx * off, pz = best.cz + nz * off; for (const k of [0, 10, -10, 20, -20, 30, -30]) { const cx = best.cx + nx * off + ux * k, cz = best.cz + nz * off + uz * k; if (free(cx, cz)) { px = cx; pz = cz; best.cx += ux * k; best.cz += uz * k; break; } }
    const y = heightAt(px, pz, 0), g = new THREE.Group(); g.position.set(px, y, pz); g.rotation.y = Math.atan2(ux, uz);
    const box = (w, h, d, m, x0, y0, z0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x0, y0, z0); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
    box(11, .25, 18, under, 0, 5.3, 0); box(11.2, .9, 18.2, top, 0, 5.85, 0); box(11.3, .45, 18.3, band, 0, 5.55, 0); box(11.32, .12, 18.32, red, 0, 6.05, 0);
    for (const sx of [-3.2, 3.2]) for (const sz of [-6, 6]) box(.45, 5.2, .45, top, sx, 2.6, sz);
    for (const sz of [-6, 0, 6]) { box(1.1, .25, 3.2, grey, 0, .12, sz); const d = box(.7, 1.7, .9, top, 0, 1.05, sz); box(.72, .3, .92, band, 0, 1.75, sz); box(.74, .5, .5, red, 0, 1.2, sz - .1); }
    box(.25, 7, .25, grey, 6.8, 3.5, -10.5); const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), board); sign.position.set(6.8, 7.6, -10.5); sign.rotation.y = Math.PI / 2; g.add(sign); const back = sign.clone(); back.rotation.y = -Math.PI / 2; g.add(back);
    scene.add(g); S.pumps.push({ x: px, z: pz, name, rx: best.cx + nx * (best.w / 2 + 2), rz: best.cz + nz * (best.w / 2 + 2) }); }
  if (P.fuel == null) { P.own = true; P.tanks = {}; fresh(P.k, .35); } }

// a vehicle you have just got into: your own from the garage keeps its tank, one taken off the street comes as it is
export function fresh(k, level) { const t = TANK[k] || TANK.car; P.tanks ||= {};
  if (P.own && P.fuel != null && TANK[P.k]) P.tanks[P.k] = [P.fuel, P.hp, P.flat || 0];
  const kept = level == null && P.tanks[k]; if (level === 'street') { P.own = false; level = .25 + Math.random() * .55; } else P.own = true;
  [P.fuel, P.hp, P.flat] = kept || [t[1] * (level ?? .7), 100, 0]; P.fuel = Math.min(P.fuel, t[1]); S.said = {}; }
export const tank = () => TANK[P.k] || TANK.car;
export const level = () => P.fuel / tank()[1];
// how much of its top speed the vehicle has left
export function cap() { if (P.walking) return 1; if (P.fuel <= 0) return .08; if (P.hp <= 0) return .06; return (P.flat ? .42 : 1) * (.55 + .45 * Math.min(1, P.hp / 60)) * (P.fuel < tank()[1] * .02 ? .6 : 1); }
export function damage(n) { if (P.walking || n <= 0) return; const was = P.hp; P.hp = Math.max(0, P.hp - n);
  if (P.hp <= 0 && was > 0) toast('The engine has given up. B: call a mechanic, or get out and walk');
  else if (P.hp < 35 && was >= 35) toast('Smoke from the engine. Get it seen at a petrol pump, or B for a mechanic'); }
export const pumpDots = () => S.pumps;
export const nearestPump = (x, z) => { let b = null, bd = 1e18; for (const p of S.pumps) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = p; } } return b && { ...b, d: Math.sqrt(bd) }; };
const far = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km';

// B: the roadside mechanic comes to you on a scooter, with a bottle of fuel if you need one. Dearer than the pump.
export function rescue() { if (P.walking) return toast('Get in your vehicle first'); if (S.help) return toast('The mechanic is on the way. Stay put');
  const [f] = tank(), needFuel = level() < .15, needFix = P.hp < 60 || P.flat; if (!needFuel && !needFix) return toast('Nothing wrong with it. The mechanic hung up on you');
  S.help = { t: 14 + Math.random() * 8, fuel: needFuel, fix: needFix }; toast('Mechanic called. "Pandrah minute mein aata hoon, boss." Stay where you are'); }
function arrive() { const h = S.help, [f, cap0] = tank(), [n, u, price] = FUEL[f]; let bill = 150, what = [];
  if (h.fuel) { const add = Math.min(cap0 * .2, cap0 - P.fuel); P.fuel += add; bill += add * price * 1.3; book.today.fuel += add * price * 1.3; what.push(add.toFixed(1) + ' ' + u + ' ' + n); }
  if (h.fix) { const fix = Math.max(0, 60 - P.hp), cost = fix * 6 * (MASS[P.k] || 4) + (P.flat ? 120 : 0); P.hp = Math.max(P.hp, 60); if (P.flat) what.push('puncture'); P.flat = 0; bill += cost; book.today.repair += cost; what.push('a temporary fix'); }
  book.today.repair += 150; bill = Math.round(bill); P.money -= bill; S.help = null; toast('Mechanic: ' + what.join(', ') + '. ' + fmt(bill) + ' with the call-out. "Pump pe proper service karwa lena"'); }

// ---------- each frame
export function update(dt, go, riding, hour, night) { const d = book.today; under.emissiveIntensity = night * .75;
  // a new day when the clock wraps past midnight
  if (lastHour != null && hour < lastHour - 6) endDay(); lastHour = hour;
  // the day book watches the wallet: money in is a job paid, money out is a cost
  if (lastMoney == null) lastMoney = P.money; const dm = P.money - lastMoney; lastMoney = P.money;
  if (dm > 0) { d.earned += dm; if (dm >= 20) d.jobs++; } else if (dm < 0) d.spent -= dm;
  if (F.S.fines > lastFines) d.fines += F.S.fines - lastFines; if (F.S.knocked > lastKnock) d.knocked += F.S.knocked - lastKnock; lastFines = F.S.fines; lastKnock = F.S.knocked; if (riding) d.train = true;
  // wear and tear from the potholes and the dents
  if (F.holes > lastHoles) { if (!P.walking) { damage(3 + Math.random() * 4); if (!P.flat && Math.random() < (P.k === 'bike' ? .3 : .18) && TANK[P.k]) { P.flat = 1; S.pull = (Math.random() < .5 ? -1 : 1) * .16; toast('Puncture! It pulls to one side. Any petrol pump fixes it, or B'); } } lastHoles = F.holes; }
  if (F.S.dents > lastDents) { damage(8 + Math.random() * 10); lastDents = F.S.dents; }
  const x = P.walking ? P.wx : P.x, z = P.walking ? P.wz : P.z;
  if (!P.walking && TANK[P.k]) {
    // fuel: by the distance driven, more when the throttle is down; a little when idling
    if (lastX != null) { const m = Math.hypot(P.x - lastX, P.z - lastZ); if (m < 60) { d.km += m / 1000; P.fuel = Math.max(0, P.fuel - tank()[2] * m / 1000 * (.65 + .55 * Math.abs(go)) - tank()[2] * dt * .0004); } }
    const lv = level(); if (lv < .12 && !S.said.low) { S.said.low = 1; const p = nearestPump(P.x, P.z); toast('Fuel on reserve. ' + (p ? 'Nearest pump: ' + p.name + ', ' + far(p.d) + ' (orange on the map)' : 'B for a fuel delivery')); }
    if (P.fuel <= 0 && !S.said.empty) { S.said.empty = 1; toast('Out of fuel. You are pushing it now. B: someone brings a bottle'); } if (lv > .2) S.said.low = S.said.empty = 0;
    // engine smoke when it is in a bad way
    if (P.hp < 35) for (smokeT += dt * (P.hp <= 0 ? 10 : 5); smokeT > 1; smokeT--) { const fx = Math.sin(P.th), fz = Math.cos(P.th), K = KINDS[P.k], fr = P.k === 'bus' || P.k === 'truck' ? .4 : .1; particles.exhaust(P.x + fx * K.len * fr, P.y + 1.1, P.z + fz * K.len * fr, 0, 0, .3, true); }
    // at a pump: stop under the canopy and it fills, then they fix what is broken
    const p = nearestPump(P.x, P.z), here = p && p.d < 17 && Math.abs(P.v) < 1;
    if (here) { const [f, cap0] = tank(), [n, u, price] = FUEL[f];
      if (S.at !== p) { S.at = p; S.fill = 0; S.bill = 0; if (P.fuel < cap0 * .97 || P.hp < 100 || P.flat) toast('“Kitne ka daalu? Full?” ' + n + ' at ' + fmt(price) + '/' + u); }
      if (P.fuel < cap0 * .999) { const add = Math.min(cap0 - P.fuel, cap0 * dt / 7); P.fuel += add; const c = add * price; S.bill += c; d.fuel += c; P.money -= c; S.fill += add; }
      else if (P.flat || P.hp < 99.5) { const fix = Math.min(100 - P.hp, dt * 18), c = fix * 3 * (MASS[P.k] || 4) + (P.flat ? 80 : 0); if (P.flat) S.said.fixed = 1; P.flat = 0; P.hp += fix; S.bill += c; d.repair += c; P.money -= c; S.fixd = 1; }
      else if (S.bill > 0) { toast((S.fill > 0 ? 'Filled ' + S.fill.toFixed(1) + ' ' + u + ' of ' + n : '') + (S.fixd ? (S.fill > 0 ? ', serviced' : 'Serviced and patched up') : '') + '. Total ' + fmt(S.bill) + '. “UPI chalega, sir”'); S.bill = 0; S.fill = 0; S.fixd = 0; } }
    else if (S.at && (!p || p.d > 25)) { if (S.bill > 0) toast('Paid ' + fmt(S.bill) + ' at the pump'); S.at = null; S.bill = 0; }
    if (S.help) { if (Math.abs(P.v) > 2) { S.help = null; toast('You drove off. The mechanic turned back'); } else if ((S.help.t -= dt) < 0) arrive(); } }
  else S.help = null;
  S.pull = P.flat && !P.walking ? (S.pull || .16) : 0;
  lastX = P.walking ? null : P.x; lastZ = P.z;
  // the gauges
  if ((smokeT2 -= dt) < 0) { smokeT2 = .25; if (P.walking || !TANK[P.k]) el.innerHTML = ''; else { const lv = Math.max(0, level()), [f] = tank(), bar = (v, c) => `<span style="display:inline-block;width:46px;height:6px;border-radius:3px;background:#fff3;vertical-align:1px;margin:0 4px"><span style="display:block;height:100%;width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;border-radius:3px;background:${c}"></span></span>`;
      el.innerHTML = `${FUEL[f][0]}${bar(lv, lv < .12 ? '#ff5a4a' : lv < .3 ? '#ffb02e' : '#39e67b')}${Math.round(lv * 100)}% · Health${bar(P.hp / 100, P.hp < 35 ? '#ff5a4a' : P.hp < 70 ? '#ffb02e' : '#6cb6ff')}${Math.round(P.hp)}%${P.flat ? ' · <b style="color:#ff8a3d">FLAT</b>' : ''}${S.help ? ' · mechanic ' + Math.ceil(S.help.t) + ' s' : ''}<br><span style="opacity:.75">Today: ${(d.earned - d.spent) < 0 ? '−' : ''}${fmt(Math.abs(d.earned - d.spent))} · ${d.goals.filter(g => g.done).length}/3 targets (L)</span>`; } }
  if ((goalT -= dt) < 0) { goalT = 2; goals(false); save(); } }
let smokeT2 = 0, goalT = 2;
