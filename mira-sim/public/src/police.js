// The police: knock someone over (or crash hard) and Mira-Bhayandar Vasai-Virar police SUVs come after you, lights flashing, siren wailing.
// They follow the trail you drove (a breadcrumb every few metres), so they keep to the roads you used and never cut through buildings.
// Stop near one, or get rammed to a standstill, and you are busted; get far enough away, or vanish into a local train, and they give up.
import * as THREE from './three.js';
import { MODELS } from './models.js';
import * as traffic from './traffic.js';

export const C = { stars: 0, cops: [] };
let scene, toast, F, P, ac = null, siren = null, light, hud, trail = [], bust = 0, lost = 0, train = 0, chaseT = 0, flash = 0, rammed = -9;
const MAXV = 32, any = l => l[Math.random() * l.length | 0];
const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .25, .2), toneMapped: false }), blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(.25, .5, 5), toneMapped: false }), off = new THREE.MeshStandardMaterial({ color: '#333', roughness: .4 });

export function init(sc, say, fun, player) { scene = sc; toast = say; F = fun; P = player;
  light = new THREE.PointLight('#ff2020', 0, 40, 1.6); scene.add(light);   // always in the scene (at 0 when idle), so adding it never recompiles the shaders
  hud = document.createElement('div'); hud.style.cssText = 'position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);font:800 20px system-ui,sans-serif;color:#fff;background:rgba(160,20,20,.82);padding:5px 14px;border-radius:999px;letter-spacing:.06em;display:none;z-index:20;pointer-events:none;text-shadow:0 1px 2px #000';
  document.body.appendChild(hud); }
export const sound = ctx => { ac = ctx; };

function copMesh() { const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .25 }), M = MODELS.suv || MODELS.car, g = new THREE.Group();
  const body = new THREE.Mesh(M.body, mat), rest = new THREE.Mesh(M.rest, mat); body.castShadow = rest.castShadow = true; g.add(body, rest);
  M.body.computeBoundingBox(); M.rest.computeBoundingBox(); const b = M.body.boundingBox.clone().union(M.rest.boundingBox), w = b.max.x - b.min.x, top = b.max.y, zc = (b.min.z + b.max.z) / 2 - .2;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(w * .62, .12, .3), off); bar.position.set(0, top + .02, zc);
  const L = new THREE.Mesh(new THREE.BoxGeometry(w * .28, .16, .32), red), R = new THREE.Mesh(new THREE.BoxGeometry(w * .28, .16, .32), blue); L.position.set(w * .16, top + .1, zc); R.position.set(-w * .16, top + .1, zc);
  g.add(bar, L, R); g.userData = { L, R }; scene.add(g); return g; }

function startSiren() { if (!ac || siren) return; const o = ac.createOscillator(), lfo = ac.createOscillator(), depth = ac.createGain(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
  o.type = 'square'; o.frequency.value = 930; lfo.type = 'triangle'; lfo.frequency.value = .45; depth.gain.value = 330; lfo.connect(depth).connect(o.frequency);   // the up-and-down wail
  f.type = 'lowpass'; f.frequency.value = 1700; g.gain.value = 0; o.connect(f).connect(g).connect(p).connect(ac.destination); o.start(); lfo.start(); siren = { o, lfo, g, p }; }
function stopSiren() { if (!siren) return; const s = siren, t = ac.currentTime; s.g.gain.setTargetAtTime(0, t, .3); setTimeout(() => { try { s.o.stop(); s.lfo.stop(); } catch (e) { } }, 1500); siren = null; }

// A crime: how bad (1 or 2 stars), and what for.
export function report(sev, why) { const was = C.stars; C.stars = Math.min(3, C.stars + sev); lost = bust = 0; if (!was) chaseT = 0;
  while (C.cops.length < C.stars) spawn(); startSiren(); hud.style.display = 'block'; draw();
  toast(was ? `More cops! ${'★'.repeat(C.stars)} — ${why}` : any([`Hit and run! Police are coming — ${why}`, `Someone called 112. Police on the way — ${why}`, `Siren behind you! ${why}. Run or stop and pay`])); }
function spawn() { const back = 45 + C.cops.length * 10, i = Math.max(0, trail.length - 1 - back), s = trail[i] || { x: P.x, z: P.z, y: P.y };   // about 150 m back along the road you came by
  C.cops.push({ i, x: s.x, z: s.z, y: s.y, v: 14, yaw: 0, m: copMesh() }); }
function end(msg) { for (const c of C.cops) { scene.remove(c.m); } C.cops = []; C.stars = 0; stopSiren(); hud.style.display = 'none'; light.intensity = 0; if (msg) toast(msg); }
const draw = () => { hud.textContent = '★'.repeat(C.stars) + '☆'.repeat(3 - C.stars) + '  WANTED'; };

// Every frame: x, z, y where the player is now (on foot or driving), v their speed, onTrain while riding a local.
export function update(dt, x, z, y, v, onTrain, walking) {
  const last = trail[trail.length - 1]; if (!last || (x - last.x) ** 2 + (z - last.z) ** 2 > 9) { if (last && (x - last.x) ** 2 + (z - last.z) ** 2 > 60 * 60) trail = []; trail.push({ x, z, y }); if (trail.length > 500) { trail.shift(); for (const c of C.cops) c.i = Math.max(0, c.i - 1); } }
  if (!C.stars) return; chaseT += dt; flash += dt;
  if (onTrain) { if ((train += dt) > 8) { F.aura += 200; F.S.escapes = (F.S.escapes || 0) + 1; end('You vanished into the local crowd. The police gave up. +200 aura'); } } else train = 0;
  let near = null, nd = 1e9;
  for (const c of C.cops) { // drive along the trail, flat out on the straights, slower into the turns
    const tail = trail.length - 1, d0 = Math.hypot(x - c.x, z - c.z); let tx, tz, ty;
    while (c.i < tail && Math.hypot(trail[c.i].x - c.x, trail[c.i].z - c.z) < 3.5) c.i++;
    if (c.i >= tail - 2 || d0 < 18) { tx = x; tz = z; ty = y; } else { const a = trail[c.i]; tx = a.x; tz = a.z; ty = a.y; }
    const want = Math.atan2(tx - c.x, tz - c.z), turn = Math.abs(((want - c.yaw + 9.42) % 6.283) - 3.14), ahead = trail[Math.min(tail, c.i + 6)], bend = ahead ? Math.abs(((Math.atan2(ahead.x - c.x, ahead.z - c.z) - want + 9.42) % 6.283) - 3.14) : 0;
    let target = Math.min(MAXV, 13 + 22 * Math.max(0, 1 - (turn + bend) * .9)); if (d0 < 12) target = Math.min(target, Math.max(v + 2, 4)); if (d0 < 4.5) target = 0;
    c.v += Math.max(-14 * dt, Math.min(8 * dt, target - c.v)); c.yaw += Math.max(-2.6 * dt, Math.min(2.6 * dt, ((want - c.yaw + 9.42) % 6.283) - 3.14));
    c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt; c.y += (ty - c.y) * Math.min(1, dt * 5);
    for (const o of C.cops) if (o !== c) { const ex = c.x - o.x, ez = c.z - o.z, e = Math.hypot(ex, ez); if (e < 5 && e > .01) { c.x += ex / e * (5 - e) * .5; c.z += ez / e * (5 - e) * .5; } }   // keep apart
    if (Math.random() < dt * 1.2) traffic.honk(c.x, c.z, c.yaw);   // traffic ahead makes way for the siren
    const d = Math.hypot(x - c.x, z - c.z); if (d < 3.4 && Math.abs(c.y - y) < 2 && !walking && chaseT - rammed > 1.5) { rammed = chaseT; P.v *= .45; F.shake = .9; navigator.vibrate?.(120); toast(any(['Rammed by the police!', 'Police bumper in your boot. Pull over!', 'The cops are not asking nicely now'])); }
    if (d < 3.2) { c.x -= Math.sin(c.yaw) * (3.2 - d); c.z -= Math.cos(c.yaw) * (3.2 - d); c.v = Math.min(c.v, v); }
    if (d < nd) { nd = d; near = c; }
    const lean = Math.max(-.08, Math.min(.08, -(((want - c.yaw + 9.42) % 6.283) - 3.14) * c.v * .01)); c.m.position.set(c.x, c.y + .2, c.z); c.m.rotation.set(0, c.yaw, lean, 'YXZ');
    const on = Math.floor(flash * 7) % 2, { L, R } = c.m.userData; L.material = on ? red : off; R.material = on ? off : blue; }
  // the siren comes from where the nearest cop is
  if (siren && near) { const t = ac.currentTime; siren.g.gain.setTargetAtTime(.09 * Math.max(.05, 1 - nd / 300), t, .1); siren.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, (near.x - x) * .02)), t, .1); }
  if (near) { light.position.set(near.x, near.y + 3, near.z); light.color.set(Math.floor(flash * 7) % 2 ? '#ff2020' : '#2050ff'); light.intensity = 30; }
  // busted: a cop right next to you and you not moving
  if (nd < (walking ? 5 : 7) && Math.abs(v) < 3) { if ((bust += dt) > 1.6) { const fine = 2000 * C.stars + (walking ? 500 : 0); P.money -= fine; F.aura -= 150 * C.stars; F.S.busted = (F.S.busted || 0) + 1; P.v = 0;
      end(any([`Busted! "Chalo, thane chalo." Fine and FIR: −₹${fine}`, `Busted! The havaldar writes very slowly. −₹${fine}`, `Caught! "Licence, RC, PUC — sab dikhao." −₹${fine}`])); return; } } else bust = Math.max(0, bust - dt);
  // lost: far enough away for long enough
  if (nd > 230 + 40 * C.stars) { if ((lost += dt) > 6) { F.aura += 120 * C.stars; F.S.escapes = (F.S.escapes || 0) + 1; end(`You lost the police! +${120 * C.stars} aura`); } } else lost = Math.max(0, lost - dt * .5); }
export const chasing = () => C.stars > 0;
export const dots = () => C.cops.map(c => [c.x, c.z]);
