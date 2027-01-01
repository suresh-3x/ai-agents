// Mira Bhayandar Simulator: the player, the camera, the controls, the screen furniture, and the loop that runs it all.
import * as THREE from './three.js';
import { W, load, updateTiles, heightAt, inside, nearestNode, address, photo, roadAt, parkedAt } from './world.js';
import { MODELS, KINDS, loadModels } from './models.js';
import * as traffic from './traffic.js';
import * as heaven from './sky.js';
import * as feel from './feel.js';
import * as fun from './fun.js';
import * as transit from './transit.js';
import * as particles from './particles.js';
import * as life from './life.js';
import * as police from './police.js';
import * as sim from './sim.js';
import { net } from './net.js';
const F = fun.F;

const $ = id => document.getElementById(id), sky = heaven.sky, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const say = t => { $('msg').querySelector('span').textContent = t; return new Promise(r => setTimeout(r, 20)); };
let toastT; const toast = t => { $('toast').textContent = t; $('toast').style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').style.opacity = 0; }, t.length > 60 ? 4200 : 2600); };
try {
const TOUCH = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; if (TOUCH) document.body.classList.add('touch');
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 1, 2600);
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); particles.scale(renderer.domElement.height, camera.fov); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();
await load(scene, say); await say('Bringing in the vehicles and people…'); await loadModels().catch(e => console.warn('box models', e)); heaven.init(scene); traffic.init(scene); feel.init(scene); particles.init(scene); particles.scale(renderer.domElement.height, camera.fov); life.init(scene); fun.init(scene, t => toast(t));
// Post-processing: render, bloom (HDR, so lamps, windows and sparks over 1.0 glow), tone map to sRGB, then colour-grade by the time of day.
// This needs three.js's extra passes; without them the game just draws plainly.
let composer = null, bloom, grade, ao = null;
const GRADE = { uniforms: { tDiffuse: { value: null }, uSat: { value: 1.08 }, uCon: { value: 1.06 }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uVig: { value: .35 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uT; uniform vec3 uLift, uGain; varying vec2 vUv;
  void main() { vec4 c = texture2D(tDiffuse, vUv); vec3 col = (c.rgb - .5) * uCon + .5; float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, uSat);
    col = col * uGain + uLift * (1. - col); vec2 d = vUv - .5; col *= 1. - uVig * dot(d, d) * 1.6;
    col += (fract(sin(dot(vUv * 913.7 + uT, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .01; gl_FragColor = vec4(clamp(col, 0., 1.), c.a); }` };
try { const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { GTAOPass }] = await Promise.all(['EffectComposer', 'RenderPass', 'UnrealBloomPass', 'OutputPass', 'ShaderPass', 'GTAOPass'].map(n => import('three/addons/postprocessing/' + n + '.js')));
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: TOUCH || devicePixelRatio >= 1.5 ? 0 : 4 })); composer.addPass(new RenderPass(scene, camera));
  if (!TOUCH && devicePixelRatio < 1.5) { ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.5, scale: 1, samples: 12 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 }); ao.blendIntensity = .85; composer.addPass(ao); }   // ambient occlusion: soft contact shadows where things meet
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .6, .5, 1.05); const full = bloom.setSize.bind(bloom); /* glow is blurry anyway: a quarter of the pixels */ bloom.setSize = (w, h) => full(w / 2, h / 2); composer.addPass(bloom); composer.addPass(new OutputPass()); grade = new ShaderPass(GRADE); composer.addPass(grade); composer.setSize(innerWidth, innerHeight);
  addEventListener('resize', () => composer.setSize(innerWidth, innerHeight)); } catch (e) { composer = null; console.warn('no bloom', e); }
const gold = h => Math.exp(-((h - 6.9) ** 2) / 1.1) + Math.exp(-((h - 18.2) ** 2) / 1.1), mixv = (a, b, t) => a + (b - a) * t;
function colourGrade(dt) { const n = sky.night, g = Math.min(1, gold(sky.hour)) * (1 - n), w = sky.gloom, u = grade.uniforms; u.uT.value = (u.uT.value + dt) % 100;
  u.uSat.value = mixv(mixv(1.1, .96, n) + g * .08, .82, w); u.uCon.value = mixv(1.06, 1.12, n) - w * .04; u.uVig.value = .3 + n * .25;
  u.uGain.value.set(mixv(1.02, .98, n) + g * .05 - w * .04, mixv(1, .98, n) - g * .01, mixv(.97, 1.02, n) - g * .07 + w * .04);   // warm haze by day, golden at dawn and dusk, cool in the rain
  u.uLift.value.set(mixv(.012, -.004, n), mixv(.004, .012, n) + w * .01, mixv(-.006, .035, n) + w * .015);                       // and teal shadows by night
  bloom.strength = .14 + n * .42 + sky.flash * .6 + g * .1; bloom.threshold = n > .3 ? .95 : 1.05; }

// ---------- the player: in a vehicle (x, y, z, th) or on foot (wx, wy, wz, wth)
const P = { x: 0, y: 0, z: 0, th: 0, v: 0, k: 'auto', col: '#ffffff', walking: false, wx: 0, wy: 0, wz: 0, wth: 0, money: 0 };
const NONE = new THREE.BufferGeometry(), rideRest = new THREE.Mesh(NONE, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .25 }));
const ride = new THREE.Mesh(MODELS.auto.body, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, metalness: .25, clearcoat: .3, clearcoatRoughness: .25 })), rideLamps = new THREE.Mesh(MODELS.auto.lamps, new THREE.MeshBasicMaterial({ vertexColors: true }));
const me = new THREE.Mesh(MODELS.person.body, new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ff7a3d' })), beam = new THREE.SpotLight('#fff1c8', 0, 80, .6, .7, 1.3);
ride.add(rideLamps, rideRest); rideRest.castShadow = true; me.add(new THREE.Mesh(MODELS.person.rest, new THREE.MeshStandardMaterial({ vertexColors: true }))); ride.castShadow = me.castShadow = true; me.visible = false; scene.add(ride, me, beam, beam.target);
const setRide = (k, col) => { P.k = k; P.col = col; ride.geometry = MODELS[k].body; rideRest.geometry = MODELS[k].rest || NONE; rideLamps.geometry = MODELS[k].lamps; ride.material.color.set(col); ride.material.roughness = k === 'sedan' ? .16 : .42; ride.material.metalness = k === 'sedan' ? .65 : .25; ride.material.clearcoat = k === 'sedan' ? 1 : k === 'bike' || k === 'auto' ? .5 : .2; };
const goTo = i => { const [x, y, z] = W.nodes[i], b = W.nodes[W.adj[i][0][0]]; Object.assign(P, { x, y, z, th: Math.atan2(b[0] - x, b[2] - z), v: 0, walking: false }); me.visible = false; };
{ const st = W.M.poi.find(p => p[3] === 'Mira Road') || W.M.poi[0]; goTo(nearestNode(st[0] + 120, st[1] + 40)); }
let saved = window.claude?.hot?.data; try { saved = saved?.x != null ? saved : JSON.parse(localStorage.getItem('mbs1')); } catch {}
police.init(scene, t => toast(t), F, P);
if (saved?.x != null && KINDS[saved.k]?.max) { Object.assign(P, saved); sky.hour = saved.hour ?? 9; }   // carry on where you left off
sim.init(scene, P, F, t => toast(t));
setRide(P.k, P.col); me.visible = P.walking;
net.avatar = () => ({ k: P.k, col: P.col, walk: P.walking, pos: (P.walking ? me : ride).position, q: (P.walking ? me : ride).quaternion });   // what the other players see of us
net.onToast = t => toast(t);
const keep = () => ({ ...P, hour: sky.hour }); window.claude?.hot?.snapshot?.(keep);
setInterval(() => { try { localStorage.setItem('mbs1', JSON.stringify(keep())); } catch {} }, 5000);

// ---------- controls: keys, a thumb stick on phones, drag to look around
const keys = {}, stick = { x: 0, y: 0 }, look = { yaw: 0, pitch: 0, drag: null, zoom: 1 }; let camMode = location.hash === '#drone' ? 3 : 0, mapOpen = false, riding = null;   // riding: the train coach you are on
function getInOut() {
  if (!P.walking) { if (Math.abs(P.v) > 3) return toast('Stop first'); Object.assign(P, { walking: true, v: 0, wx: P.x + Math.cos(P.th) * (KINDS[P.k].rad + .8), wz: P.z - Math.sin(P.th) * (KINDS[P.k].rad + .8), wy: P.y, wth: P.th }); }
  else if (riding) { const s = traffic.seat(riding); if (s.v > 1) return toast('Wait for the train to stop'); const sx = Math.cos(s.yaw) * 3.8, sz = -Math.sin(s.yaw) * 3.8, k = roadAt(s.x + sx, s.z + sz) ? -1 : 1; P.wx = s.x + sx * k; P.wz = s.z + sz * k; P.wy = 0; riding = null; toast('You got off the train'); }
  else if ((P.wx - P.x) ** 2 + (P.wz - P.z) ** 2 < 25 && Math.abs(P.wy - P.y) < 2) P.walking = false;
  else { const t = traffic.take(P.wx, P.wz, P.wy); if (!t && (riding = traffic.board(P.wx, P.wz))) { const s = traffic.seat(riding); return toast('You are on the ' + s.name + (s.next ? ' · next: ' + s.next : '') + '. Thoda adjust karo. F to get off when it stops'); }
    if (!t) return toast('Nothing close enough to get into'); sim.fresh(t.k, 'street'); setRide(t.k, t.col); Object.assign(P, { x: t.x, z: t.z, y: P.wy, th: t.yaw, v: 0, walking: false }); toast('You are driving a ' + KINDS[t.k].name); }
  me.visible = P.walking; $('bF').textContent = P.walking ? 'Get in' : 'Get out'; }
const skipTime = () => { if (net.online) return net.send({ t: 'skip' });   // on line the clock is everyone's: the server moves it and tells the city
  sky.hour = sky.hour > 6.5 && sky.hour < 18.5 ? 20.5 : 8.5; };
const nextCam = () => { camMode = (camMode + 1) % 4; look.yaw = look.pitch = 0; camera.near = camMode === 2 ? .3 : 1; camera.updateProjectionMatrix(); toast(['Close view', 'Far view', 'Driver\'s seat', 'Drone'][camMode]); };
const rain = () => { if (net.online) return net.send({ t: 'rain' });
  feel.weather.on = !feel.weather.on; feel.weather.next = 240; toast(feel.weather.on ? 'Mumbai rains incoming. The roads will be rivers shortly' : 'The rain is easing off'); };
let audio, engine, engineGain;
function sound() { if (audio) return; try { audio = new AudioContext(); engine = audio.createOscillator(); engine.type = 'sawtooth'; const f = audio.createBiquadFilter(); f.frequency.value = 320; engineGain = audio.createGain(); engineGain.gain.value = 0; engine.connect(f).connect(engineGain).connect(audio.destination); engine.start(); feel.sound(audio); fun.sound(audio); life.sound(audio); police.sound(audio); } catch {} }
let horns = 0;
function horn() { if (!audio || P.walking) return; traffic.honk(P.x, P.z, P.th); fun.honk(P); if (++horns % 8 === 0) toast('Horn OK Please. ' + horns + ' horns so far'); for (const hz of [420, 520]) { const o = audio.createOscillator(), g = audio.createGain(); o.type = 'square'; o.frequency.value = hz; g.gain.value = .05; o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + .35); } }
addEventListener('keydown', e => { sound(); if (e.repeat) return; keys[e.code] = 1; if (e.code === 'KeyF') getInOut(); if (e.code === 'KeyN') skipTime(); if (e.code === 'KeyV') nextCam(); if (e.code === 'KeyM') showMap(!mapOpen); if (e.code === 'Escape') { showMap(false); showTT(false); } if (e.code === 'KeyH') horn(); if (e.code === 'KeyR') rain(); if (e.code === 'KeyG') $('pick').style.display = 'grid'; if (e.code === 'KeyP') snap = true; if (e.code === 'KeyT') showTT($('tt').style.display !== 'grid'); if (e.code === 'KeyB') sim.rescue(); if (e.code === 'KeyL') sim.showDay();
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = 0; });
$('bF').onclick = getInOut; $('bN').onclick = skipTime; $('bV').onclick = nextCam; $('bM').onclick = () => showMap(!mapOpen); $('bR').onclick = rain; $('bH').onclick = () => { $('help').style.display = 'grid'; }; $('helpX').onclick = () => { $('help').style.display = 'none'; }; $('bG').onclick = () => { $('pick').style.display = 'grid'; }; $('bP').onclick = () => { snap = true; }; $('newsX').onclick = () => { $('news').style.display = 'none'; }; $('bT').onclick = () => showTT(true); $('bB').onclick = () => sim.rescue(); $('bL').onclick = () => sim.showDay(); $('ttX').onclick = () => showTT(false);
for (const b of document.querySelectorAll('#tt [data-tab]')) b.onclick = () => { ttTab = b.dataset.tab; showTT(true); };
// today's newspaper: a photo of where you are under a headline about what you have been up to, to save and share
let snap = false;
function paper(url) { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const g = c.getContext('2d'), [head, sub, more] = fun.headline(P.walking ? 'pedestrian' : KINDS[P.k].name);
  const wrap = (t, y, w, lh) => { let line = ''; for (const word of t.split(' ')) { if (line && g.measureText(line + ' ' + word).width > w) { g.fillText(line, 540, y); y += lh; line = word; } else line += (line ? ' ' : '') + word; } g.fillText(line, 540, y); return y + lh; };
  g.fillStyle = '#f3eedf'; g.fillRect(0, 0, 1080, 1350); g.fillStyle = '#16130f'; g.textAlign = 'center'; g.font = '900 80px Georgia, serif'; g.fillText('MIRA BHAYANDAR TIMES', 540, 112, 1000); g.fillRect(40, 136, 1000, 6); g.fillRect(40, 192, 1000, 2);
  g.font = '24px Georgia, serif'; g.fillText(heaven.clock() + ' edition · ' + address(P.walking ? P.wx : P.x, P.walking ? P.wz : P.z) + ' · Price: 1 vada pav', 540, 174, 1000);
  g.font = '700 60px Georgia, serif'; let y = wrap(head, 268, 990, 68) - 30; const ph = 560, s = Math.max(1000 / img.width, ph / img.height), sw = 1000 / s, sh = ph / s; g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 40, y, 1000, ph);
  g.font = 'italic 34px Georgia, serif'; y = wrap(sub, y + ph + 58, 960, 46); g.fillRect(340, y - 14, 400, 2); g.font = '700 22px Georgia, serif'; g.fillText('ALSO TODAY', 540, y + 28); y += 72; g.font = '30px Georgia, serif'; for (const m of more) if (y < 1230) y = wrap(m, y, 940, 38) + 12;
  g.fillRect(40, 1262, 1000, 2); g.font = '26px Georgia, serif';
  g.fillText(Math.round(F.aura) + ' aura (' + fun.rank() + ') · ₹' + P.money + ' · ' + F.holes + ' potholes · ' + F.S.cows + ' cows · ' + F.S.fines + ' challans · ' + F.S.knocked + ' knocked over · ' + F.S.dents + ' dents', 540, 1304, 1000);
  $('newsImg').src = $('newsSave').href = c.toDataURL('image/jpeg', .9); $('news').style.display = 'grid'; }; img.src = url; }
// the garage: pick a scooter, the sedan, an auto, or go on foot, at the start and any time after
function choose(k) { $('pick').style.display = 'none'; sound(); riding = null;
  if (k === 'walk') { if (!P.walking) { P.v = 0; getInOut(); } return; }
  if (P.walking) { goTo(nearestNode(P.wx, P.wz)); first = true; }
  sim.fresh(k); setRide(k, { bike: '#1565c0', sedan: '#b3001b', auto: '#ffffff' }[k]); P.v = 0; $('bF').textContent = 'Get out'; toast(k === 'bus' ? 'MBMT bus it is. Head for the nearest route' : k === 'sedan' ? 'Sedan it is. Mind the potholes' : k === 'bike' ? 'Scooter it is. Mind the dogs' : 'Auto it is. Meter down'); }
for (const b of $('pick').querySelectorAll('button')) b.onclick = () => choose(b.dataset.k);
const st = $('stick'), knob = st.firstElementChild, setStick = e => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - 58) / 58, y = (e.clientY - r.top - 58) / 58; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
st.onpointerdown = e => { sound(); st.setPointerCapture(e.pointerId); setStick(e); }; st.onpointermove = e => { if (st.hasPointerCapture(e.pointerId)) setStick(e); };
st.onpointerup = st.onpointercancel = () => { stick.x = stick.y = 0; knob.style.transform = ''; };
const cv = $('c'); cv.onpointerdown = e => { sound(); look.drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); }; cv.onpointerup = cv.onpointercancel = () => { look.drag = null; };
cv.onpointermove = e => { if (!look.drag) return; look.yaw -= (e.clientX - look.drag[0]) * .006; look.pitch = clamp(look.pitch + (e.clientY - look.drag[1]) * .004, -.28, 1.1); look.drag = [e.clientX, e.clientY]; };
cv.onwheel = e => { look.zoom = clamp(look.zoom * (e.deltaY > 0 ? 1.1 : .9), .5, 3); };

// ---------- the maps: the whole city drawn once at 3 m a pixel; the round minimap and the full map both show pieces of it
const MX = 5700, MZ = 4600, city = document.createElement('canvas'); city.width = MX * 2 / 3; city.height = MZ * 2 / 3;
{ const g = city.getContext('2d'), M = W.M, X = v => (v + MX) / 3, Z = v => (v + MZ) / 3, poly = (p, o, f) => { g.beginPath(); for (let i = o; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); g.closePath(); g.fillStyle = f; g.fill(); };
  g.fillStyle = '#2a3140'; g.fillRect(0, 0, city.width, city.height); const tint = ['#2f5f7a', '#3f6b4a', '#35593f', '#3c5a48', '#6e6a58', '#59636a', '#4c5a3c'];
  for (const k of [4, 6, 3, 5, 1, 2, 0]) for (const a of M.area) if (a[0] === k) poly(a, 1, tint[k]);
  g.lineCap = g.lineJoin = 'round'; const line = (p, o, step, w, c) => { g.beginPath(); for (let i = o; i < p.length; i += step) g.lineTo(X(p[i]), Z(p[i + step - 1])); g.lineWidth = w; g.strokeStyle = c; g.stroke(); };
  for (const a of M.ww) line(a, 1, 2, a[0] / 3, tint[0]); for (const b of M.b) poly(b, 3, '#4b5568');
  for (const pass of [0, 1]) for (const w of W.ways) if ((w.w >= 8) === !!pass) line(w.p, 0, 3, Math.max(.8, w.w / 3), w.foot ? '#737b8c' : w.w >= 8 ? '#f4f6fa' : '#c3c9d4');
  for (const r of M.rail) line(r, 2, 2, r[0] ? 1.6 : 1.3, transit.LINES[traffic.railLine.get(r)]?.colour || (r[0] ? '#e5484d' : '#b7a7ff')); }
const mg = $('map').getContext('2d'), big = $('big'), bg = big.getContext('2d'); let fit = 1, ox = 0, oz = 0;
const arrowAt = (g, x, y, th, s, c) => { g.save(); g.translate(x, y); g.rotate(-th); g.fillStyle = c; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 9 * s); g.lineTo(6 * s, -7 * s); g.lineTo(0, -3 * s); g.lineTo(-6 * s, -7 * s); g.closePath(); g.fill(); g.stroke(); g.restore(); };
function drawMini(x, z, th) { const dot = (wx, wz, c, r = 4) => { const dx = (wx - x) / 3 * 170 / 150, dz = (wz - z) / 3 * 170 / 150, l = Math.hypot(dx, dz), k = l > 78 ? 78 / l : 1; mg.fillStyle = c; mg.beginPath(); mg.arc(85 + dx * k, 85 + dz * k, r, 0, 7); mg.fill(); };
  mg.save(); mg.beginPath(); mg.arc(85, 85, 85, 0, 7); mg.clip(); mg.fillStyle = '#2a3140'; mg.fillRect(0, 0, 170, 170); mg.drawImage(city, (x + MX) / 3 - 75, (z + MZ) / 3 - 75, 150, 150, 0, 0, 170, 170);
  for (const [cx, cz] of police.dots()) if (Math.abs(cx - x) < 220 && Math.abs(cz - z) < 220) dot(cx, cz, Math.floor(performance.now() / 250) % 2 ? '#ff3030' : '#3060ff', 4);
  for (const p of sim.pumpDots()) if (Math.abs(p.x - x) < 220 && Math.abs(p.z - z) < 220) dot(p.x, p.z, '#ff9f1c', 4);
  for (const [tx, tz, l] of traffic.trainDots()) if (Math.abs(tx - x) < 220 && Math.abs(tz - z) < 220) dot(tx, tz, transit.LINES[l].colour, 3);
  if (job.state === 1) dot(job.who.x, job.who.z, '#ffd23f'); if (job.state === 2) dot(job.dest.x, job.dest.z, '#39e67b', 5); if (P.walking) dot(P.x, P.z, '#6cb6ff');
  arrowAt(mg, 85, 85, th, 1, '#ff5a36'); mg.restore(); }
function drawBig() { big.width = innerWidth; big.height = innerHeight; fit = Math.min(big.width / city.width, big.height / city.height) * .96; ox = (big.width - city.width * fit) / 2; oz = (big.height - city.height * fit) / 2;
  const X = v => ox + (v + MX) / 3 * fit, Z = v => oz + (v + MZ) / 3 * fit; bg.drawImage(city, ox, oz, city.width * fit, city.height * fit); bg.textAlign = 'center'; bg.lineWidth = 3; bg.strokeStyle = '#000b';
  for (const [x, z, k, name] of W.M.poi) if (k < 2) { bg.font = (k ? '600 12px' : '700 12px') + ' system-ui'; bg.fillStyle = k ? '#fff' : '#ffd23f'; bg.strokeText(name, X(x), Z(z)); bg.fillText(name, X(x), Z(z)); }
  bg.font = '700 12px system-ui'; for (const p of sim.pumpDots()) { bg.fillStyle = '#ff9f1c'; bg.beginPath(); bg.arc(X(p.x), Z(p.z), 5, 0, 7); bg.fill(); bg.strokeText('⛽ ' + p.name, X(p.x), Z(p.z) - 9); bg.fillText('⛽ ' + p.name, X(p.x), Z(p.z) - 9); }
  for (const [cx, cz] of police.dots()) { bg.fillStyle = Math.floor(performance.now() / 250) % 2 ? '#ff3030' : '#3060ff'; bg.beginPath(); bg.arc(X(cx), Z(cz), 6, 0, 7); bg.fill(); }
  for (const [tx, tz, l] of traffic.trainDots()) { bg.fillStyle = transit.LINES[l].colour; bg.strokeStyle = '#000c'; bg.lineWidth = 2; bg.beginPath(); bg.arc(X(tx), Z(tz), 5, 0, 7); bg.stroke(); bg.fill(); }
  if (job.route) { const r = job.route; bg.setLineDash([6, 5]); bg.strokeStyle = '#ff8a3d'; bg.lineWidth = 3; bg.beginPath(); for (const s of r.at) bg.lineTo(X(s.x), Z(s.z)); bg.stroke(); bg.setLineDash([]);
    r.at.forEach((s, i) => { bg.fillStyle = i === job.i ? '#39e67b' : '#ff8a3d'; bg.beginPath(); bg.arc(X(s.x), Z(s.z), i === job.i ? 7 : 5, 0, 7); bg.fill(); }); bg.font = '700 13px system-ui'; bg.fillStyle = '#ff8a3d'; bg.fillText('Bus ' + r.no, X(r.at[0].x), Z(r.at[0].z) - 12); }
  bg.textAlign = 'left'; bg.font = '600 13px system-ui'; Object.values(transit.LINES).forEach((l, i) => { bg.fillStyle = l.colour; bg.fillRect(16, 16 + i * 22, 22, 6); bg.fillStyle = '#fff'; bg.fillText(l.name, 46, 23 + i * 22); }); bg.textAlign = 'center'; bg.lineWidth = 3; bg.strokeStyle = '#000b';
  if (job.state === 2) { bg.fillStyle = '#39e67b'; bg.beginPath(); bg.arc(X(job.dest.x), Z(job.dest.z), 7, 0, 7); bg.fill(); }
  arrowAt(bg, X(P.walking ? P.wx : P.x), Z(P.walking ? P.wz : P.z), P.walking ? P.wth : P.th, 1.3, '#ff5a36'); bg.font = '600 14px system-ui'; bg.fillStyle = '#fff'; bg.fillText('Click anywhere to go there · M or Esc to close', big.width / 2, big.height - 16); }
function showMap(on) { mapOpen = on; big.style.display = on ? 'block' : 'none'; if (on) drawBig(); }
big.onclick = e => { const i = nearestNode((e.clientX - ox) / fit * 3 - MX, (e.clientY - oz) / fit * 3 - MZ); if (i >= 0) { goTo(i); P.y = W.nodes[i][1]; $('bF').textContent = 'Get out'; first = true; } showMap(false); };

// ---------- name boards that float over named places close by
const boards = Array.from({ length: 10 }, () => { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); s.material.map.colorSpace = THREE.SRGBColorSpace; s.visible = false; scene.add(s); return { s, c, name: '' }; });
function placeBoards(x, z) { const near = W.places.map(p => [(p.x - x) ** 2 + (p.z - z) ** 2, p]).filter(a => a[0] < (a[1].kind === 0 ? 700 : 300) ** 2).sort((a, b) => a[0] - b[0]).slice(0, boards.length);
  boards.forEach((b, i) => { const p = near[i]?.[1]; b.s.visible = !!p; if (!p) return; b.s.position.set(p.x, p.y + (p.kind === 0 ? 14 : 5), p.z); const big = p.kind === 0; b.s.scale.set(big ? 44 : 20, big ? 8.25 : 3.75, 1); if (b.name === p.name) return; b.name = p.name;
    const g = b.c.getContext('2d'); g.clearRect(0, 0, 512, 96); g.fillStyle = big ? '#f5c518' : '#101826d8'; g.beginPath(); g.roundRect(4, 14, 504, 68, 14); g.fill(); g.fillStyle = big ? '#111' : '#fff'; g.font = '700 38px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(big ? p.name.toUpperCase() : p.name, 256, 50, 480); b.s.material.map.needsUpdate = true; }); }

// ---------- timetables: T or the Timetable button. Times follow the game clock; the trains you see run at their real spacing.
let ttTab = 'rail'; const dotOf = l => `<i class="ln" style="background:${transit.LINES[l].colour}"></i>`;
const deps = (st, keys, n = 6) => { const l = transit.next(st, sky.hour, n, keys); return l.length ? '<table>' + l.map(d => `<tr><td>${d.at}</td><td>${dotOf(transit.SERVICES[d.key].line)}${transit.trainName(d.key, d)}${transit.SERVICES[d.key].line === 'wr' ? ' <small>' + d.cars + '-car</small>' : ''}</td><td>${d.mins < 1 ? 'now' : d.mins + ' min'}</td></tr>`).join('') + '</table>' : '<p class="dim">No more trains tonight.</p>'; };
const firstLast = (key, st) => { const [a, b] = transit.span(key, st); return `${a} – ${b}`; };
function showTT(on) { const el = $('tt'); el.style.display = on ? 'grid' : 'none'; if (!on) return; const h = sky.hour, S = transit.SERVICES, L = transit.LINES; let html = '';
  if (ttTab === 'rail') html = `<p>${L.wr.note}</p>
    <p><b>Up (to Churchgate)</b> slow: ${transit.status('upSlow', h)} · fast: ${transit.status('upFast', h)}<br><b>Down (to Virar)</b> slow: ${transit.status('dnSlow', h)} · fast: ${transit.status('dnFast', h)}</p>
    <div class="cols"><div><h3>Bhayandar → Churchgate</h3>${deps('Bhayandar', ['upSlow', 'upFast'])}</div><div><h3>Bhayandar → Virar</h3>${deps('Bhayandar', ['dnSlow', 'dnFast'])}</div>
    <div><h3>Mira Road → Churchgate</h3>${deps('Mira Road', ['upSlow', 'upFast'])}</div><div><h3>Mira Road → Virar</h3>${deps('Mira Road', ['dnSlow', 'dnFast'])}</div></div>
    <p class="dim">First and last at Bhayandar · up slow ${firstLast('upSlow', 'Bhayandar')} · up fast ${firstLast('upFast', 'Bhayandar')} · down slow ${firstLast('dnSlow', 'Bhayandar')} · down fast ${firstLast('dnFast', 'Bhayandar')}. No locals from about 2 to 4 am.</p>`;
  else if (ttTab === 'metro') html = `<p>${dotOf('l9')}<b>${L.l9.name}</b> · ${transit.status('l9n', h)} · ${firstLast('l9n', 'Dahisar (East)')}<br>${L.l9.note}</p>
    <p>Open: ${L.l9.open.join(' — ')}<br><span class="dim">Not open yet: ${L.l9.soon.join(' — ')}</span></p>
    <div class="cols"><div><h3>Kashigaon → Dahisar (E), Gundavali</h3>${deps('Kashigaon', ['l9s'])}</div><div><h3>Miragaon → Kashigaon</h3>${deps('Miragaon', ['l9n'])}</div></div>
    <p>${dotOf('l27')}<b>${L.l27.name}</b> · ${transit.status('l7', h)} · ${firstLast('l7', 'Dahisar (East)')}<br>${L.l27.note}</p>
    <div class="cols"><div><h3>Dahisar (E) → Gundavali (Line 7)</h3>${deps('Dahisar (East)', ['l7'], 4)}</div><div><h3>Dahisar (E) → Andheri W (Line 2A)</h3>${deps('Dahisar (East)', ['l2a'], 4)}</div></div>
    <p class="dim">Change between Line 9 and Lines 2A/7 at Dahisar (E). Metro trains are 6 cars and run on the viaducts above the roads.</p>`;
  else html = `<p>MBMT (Mira-Bhayandar Municipal Transport) runs the city's buses. BEST has no regular routes inside Mira-Bhayandar now; its buses stop at Dahisar Check Naka and Borivali. Pick the MBMT bus in the Garage to drive one of these routes.</p>` +
    ROUTES.map(r => { const n = transit.nextBus(r, h); return `<div class="bus"><b class="no">${r.no}</b><div><b>${r.from} → ${r.to}</b> <span class="dim">via ${r.via}</span><br>Every ${r.every} min · ${transit.fmt(r.first)} – ${transit.fmt(r.last)} · ${n ? 'next from ' + r.from + ': ' + n[0] + (n[1] ? ' (' + n[1] + ' min)' : ' (now)') : 'no more buses today'}<br><small class="dim">${r.at.map(s => s.name).join(' · ')}</small></div></div>`; }).join('');
  for (const b of el.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === ttTab);
  $('ttClock').textContent = heaven.clock(); $('ttBody').innerHTML = html + '<p class="dim">Timetables are approximate, from Western Railway, MMRDA and MBMT figures for late 2026. Check the official apps before you travel.</p>'; }
// The live departure board at the station you are standing near (trains on the move in the game, so times are in real seconds)
const announced = new Map();
function stationBoard(x, z) { const el = $('board'), a = (P.walking || Math.abs(P.v) < 8) ? traffic.arrivals(x, z) : null; if (!a) { el.style.display = 'none'; return; }
  const when = r => r.here ? '<b class="go">at platform</b>' : r.secs < 40 ? '<b class="go">arriving</b>' : r.secs < 90 ? Math.round(r.secs / 10) * 10 + ' s' : Math.round(r.secs / 60) + ' min';
  for (const r of a.rows) if (!r.here && r.secs < 45 && r.secs > 4 && (announced.get(a.name + r.name) || -1e9) < performance.now() - 150000) { announced.set(a.name + r.name, performance.now()); life.arriving(r.name, a.name); break; }
  let rows = a.rows.map(r => `<tr><td>${dotOf(r.line)}${r.name}${r.line === 'wr' ? ' <small>' + r.cars + '-car</small>' : ''}</td><td>${when(r)}</td></tr>`).join('');
  if (!rows) { const nx = transit.next(a.name, sky.hour, 2); rows = nx.length ? nx.map(d => `<tr><td>${dotOf(transit.SERVICES[d.key].line)}${transit.trainName(d.key, d)}</td><td>${d.at}</td></tr>`).join('') : '<tr><td class="dim">No trains now</td></tr>'; }
  el.innerHTML = `<b>${a.name.toUpperCase()}</b><table>${rows}</table><small class="dim">T: timetable</small>`; el.style.display = 'block'; }

// ---------- the bus driver's job: the real MBMT routes, stop by stop, and back again from the terminus
const busStop = name => { const l = W.M.loc.find(l => l[2] === name); if (!l) return null; let b = null, bd = 60 * 60; for (const s of W.M.bus) { const d = (s[0] - l[0]) ** 2 + (s[1] - l[1]) ** 2; if (d < bd) { bd = d; b = s; } } const q = b || l; return { x: q[0], z: q[1], name }; };
const ROUTES = transit.BUSES.map(r => ({ ...r, at: r.stops.map(busStop).filter(Boolean) })).filter(r => r.at.length > 1);
const towards = () => job.back ? job.route.from : job.route.to;
function busTarget() { if (!job.route) { let best = null, bd = 2500 ** 2; for (const r of ROUTES) r.at.forEach((s, i) => { const d = (s.x - P.x) ** 2 + (s.z - P.z) ** 2; if (d < bd) { bd = d; best = [r, i]; } }); if (!best) return null;
    const [r, i] = best; Object.assign(job, { route: r, i, back: i > (r.at.length - 1) / 2 }); toast('MBMT route ' + r.no + ' towards ' + towards() + ' (every ' + r.every + ' min). First stop: ' + r.at[i].name); }
  const s = job.route.at[job.i]; return spot(s.x, s.z, s.name); }
function busArrive() { const r = job.route, n = r.at.length, end = job.back ? job.i === 0 : job.i === n - 1, off = end ? 'Everyone' : 1 + (Math.random() * 6 | 0), on = end ? 0 : 1 + (Math.random() * 9 | 0), fare = (end ? 6 : on) * (10 + (Math.random() * 3 | 0) * 5);
  P.money += fare; F.aura += 20; const stop = r.at[job.i].name; if (end) job.back = !job.back; job.i += job.back ? -1 : 1;
  toast((end ? 'Terminus, ' + stop + '. ' + off + ' got off · ₹' + fare + '. Route ' + r.no + ' heads back to ' + towards() : stop + ': ' + off + ' off, ' + on + ' on · ₹' + fare) + ' · next: ' + r.at[job.i].name); }

// ---------- the auto driver's job: someone flags you down, you take them where they ask, they pay by distance
const job = { state: 0, who: null, dest: null, wait: 5, from: null };
const flag = new THREE.Mesh(new THREE.OctahedronGeometry(.7), new THREE.MeshBasicMaterial({ color: '#ffd23f' })), pillar = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 90, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#39e67b', transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false, fog: false }));
flag.visible = pillar.visible = false; scene.add(flag, pillar);
// What you do depends on what you drive: auto or car = passengers, scooter = food orders, truck = goods, bus = the stops.
const ROLE = { auto: 0, car: 0, suv: 0, sedan: 0, bike: 1, truck: 2, bus: 3 }, PAY = [[23, 15.3, 1.5], [30, 12, 0], [150, 45, 0]], ASK = ['A passenger is waving. Stop next to them', 'Pick up the order at ', 'Load the goods at ', 'Next bus stop'];
const spot = (x, z, name) => { const n = W.nodes[nearestNode(x, z)]; return { x: n[0], y: n[1], z: n[2], name, live: true, spot: true }; }, anyOf = l => l[Math.random() * l.length | 0];
const placesNear = (lo, hi, ok = () => true) => W.places.filter(p => { const e = Math.hypot(p.x - P.x, p.z - P.z); return e > lo && e < hi && ok(p); });
function work(dt) { const role = P.walking ? -1 : ROLE[P.k], can = role >= 0, panel = $('job');
  if (job.state && job.role !== role) { if (job.who) job.who.hail = false; job.state = 0; } if (role !== 3) job.route = null;                                  // you changed vehicle: the job is off
  if (job.state === 0) { if (can && (job.wait -= dt) < 0) { job.wait = 4; job.role = role; let w = null;
      if (role === 0) { w = traffic.hailer(P.x, P.z); if (w) w.hail = true; }
      else if (role === 3) { w = busTarget(); if (!w && !job.told) { job.told = 1; toast('No MBMT route near here. Head for Bhayandar or Mira Road station'); } }
      else { const p = anyOf(placesNear(120, 900, p => role === 2 || p.kind === 7 || p.kind === 8)) || anyOf(placesNear(120, 900)); if (p) w = spot(p.x, p.z, p.name); }
      if (w) { job.who = w; job.state = 1; } } }
  else if (job.state === 1) { const g = job.who, d = Math.hypot(g.x - P.x, g.z - P.z);
    if (!g.live || d > (g.spot ? 5000 : 200)) { g.hail = false; job.state = 0; }
    else if (d < (g.spot ? 15 : 6.5) && Math.abs(P.v) < 1.5) {
      if (role === 3) { busArrive(); job.state = 0; job.wait = 2; }
      else { if (!g.spot) traffic.dismiss(g); const p = anyOf(placesNear(500, 2600)) || W.places[0]; job.dest = spot(p.x, p.z, p.name); job.from = [P.x, P.z]; job.state = 2; toast(role ? 'Loaded. Take it to ' + p.name : '“' + p.name + ', please.”'); } }
    else if (g.spot) pillar.position.set(g.x, g.y + 45, g.z); else { flag.position.set(g.x, g.y + 2.6 + Math.sin(traffic.T.time * 4) * .15, g.z); flag.rotation.y += dt * 2; } }
  else { const d = Math.hypot(job.dest.x - P.x, job.dest.z - P.z); pillar.position.set(job.dest.x, job.dest.y + 45, job.dest.z);
    if (d < 16 && Math.abs(P.v) < 2) { const km = Math.hypot(job.dest.x - job.from[0], job.dest.z - job.from[1]) * 1.3 / 1000, [base, per, free] = PAY[role], fare = Math.round(base + per * Math.max(0, km - free)); P.money += fare; F.aura += 50; job.state = 0; job.wait = 6; toast((role ? 'Delivered: ₹' + fare : 'Fare paid: ₹' + fare + '. “Chhutta nahi hai, bhaiya”') + ' · +50 aura'); } }
  flag.visible = job.state === 1 && !job.who.spot; pillar.visible = job.state === 2 || (job.state === 1 && !!job.who.spot); panel.style.display = job.state ? 'flex' : 'none';
  if (job.state) { const t = job.state === 1 ? job.who : job.dest, d = Math.hypot(t.x - P.x, t.z - P.z), rel = Math.atan2(t.x - P.x, t.z - P.z) - (P.th + look.yaw);
    $('arrow').style.transform = `rotate(${-rel}rad)`; $('jobText').textContent = role === 3 && job.route ? 'Bus ' + job.route.no + ' → ' + towards() + ' · next stop: ' + t.name + ' · ' + (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km') : (job.state === 1 ? ASK[role] + (role === 1 || role === 2 ? t.name : '') : (role ? 'Deliver to ' : 'Drop at ') + job.dest.name) + ' · ' + (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'); } }

// ---------- particles and the water's clock, each frame
let exT = 0, rainT = 0, dustT = 0;
function effects(dt, go) { W.water.value += dt; const fx = Math.sin(P.th), fz = Math.cos(P.th);
  if (!P.walking) { const K = KINDS[P.k], back = K.len / 2 + .1, rx = P.x - fx * back, rz = P.z - fz * back, work = Math.min(1, Math.abs(go) + Math.abs(P.v) / 30);
    exT += dt * ({ bus: 14, truck: 16, auto: 10, bike: 6 }[P.k] || 5) * (.4 + work); for (; exT > 1; exT--) particles.exhaust(rx + fz * .4, P.y + .4, rz - fx * .4, fx, fz, work, P.k === 'truck' || P.k === 'bus');
    if (Math.abs(F.slide) > .25 || F.wheel > .5 || (keys.Space && Math.abs(P.v) > 10)) for (const s of [1, -1]) particles.smoke(rx + fz * s * .8, rz - fx * s * .8, P.y, 1 + Math.abs(F.slide));
    if (F.flood > .12 && P.y < 1 && Math.abs(P.v) > 3 && Math.random() < .8) particles.spray(P.x, P.z, P.y, fx, fz, Math.abs(P.v)); }
  if (feel.weather.rain > .15) for (rainT += dt * feel.weather.rain * 220; rainT > 1; rainT--) { const a = Math.random() * 6.283, r = 3 + Math.random() * 30; particles.splash(camera.position.x + Math.cos(a) * r, .05, camera.position.z + Math.sin(a) * r); }
  for (const [tx, tz, l] of traffic.trainDots()) if (l === 'wr' && Math.random() < dt * .9 && (tx - camera.position.x) ** 2 + (tz - camera.position.z) ** 2 < 220 ** 2) particles.sparks(tx + (Math.random() - .5) * 40, 5.7, tz + (Math.random() - .5) * 40, 6, .6);   // the overhead wire crackles
  if (sky.night < .3 && sky.gloom < .5) for (dustT += dt * 6; dustT > 1; dustT--) particles.emit({ x: camera.position.x + (Math.random() - .5) * 24, y: camera.position.y + (Math.random() - .5) * 8, z: camera.position.z + (Math.random() - .5) * 24,
    vx: (Math.random() - .5) * .3, vy: (Math.random() - .3) * .15, vz: (Math.random() - .5) * .3, life: 6, size: .045, alpha: .35, col: [1, .93, .8], drag: .2 });   // dust hanging in the sunlight
  flock(dt); life.update(dt, camera.position.x, camera.position.z, P.walking ? P.wth : P.th); particles.update(dt); }
// ---------- birds: a procedural, instanced flock of crows and pigeons circling the neighbourhood by day; wings flap in the vertex shader
const BIRDS = 28, bird = (() => { const g = new THREE.BufferGeometry(), v = [0, 0, .25, .05, 0, -.2, -.05, 0, -.2, 0, 0, .05, .55, .02, -.08, .05, 0, -.12, 0, 0, .05, -.05, 0, -.12, -.55, .02, -.08];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); const m = new THREE.MeshBasicMaterial({ color: '#23252a', side: THREE.DoubleSide });
  m.onBeforeCompile = sh => { sh.uniforms.uT = W.water; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n float ph = 0.;\n#ifdef USE_INSTANCING\n ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;\n#endif\n transformed.y += sin(uT * 11. + ph) * abs(transformed.x) * .9;'); };
  const im = new THREE.InstancedMesh(g, m, BIRDS); im.frustumCulled = false; scene.add(im); return im; })();
const flockS = { cx: 0, cz: 0, set: false, t: Math.random() * 100 }, bd = new THREE.Object3D(), bAt = Array.from({ length: BIRDS }, (_, i) => ({ r: 18 + Math.random() * 30, a: Math.random() * 6.28, h: 26 + Math.random() * 22, sp: .35 + Math.random() * .2, w: Math.random() * 6 }));
function flock(dt) { bird.visible = sky.night < .4 && sky.gloom < .7; if (!bird.visible) return; const px = camera.position.x, pz = camera.position.z; flockS.t += dt;
  if (!flockS.set || Math.hypot(flockS.cx - px, flockS.cz - pz) > 320) { flockS.cx = px + (Math.random() - .5) * 200; flockS.cz = pz + (Math.random() - .5) * 200; flockS.set = true; }
  flockS.cx += Math.sin(flockS.t * .05) * dt * 4; flockS.cz += Math.cos(flockS.t * .043) * dt * 4;
  bAt.forEach((b, i) => { b.a += b.sp * dt; const r = b.r + Math.sin(flockS.t * .3 + b.w) * 6, x = flockS.cx + Math.cos(b.a) * r, z = flockS.cz + Math.sin(b.a) * r, y = b.h + Math.sin(flockS.t * .7 + b.w) * 3;
    bd.position.set(x, y, z); bd.rotation.set(0, -b.a, Math.sin(flockS.t + b.w) * .2); bd.scale.setScalar(1.4); bd.updateMatrix(); bird.setMatrixAt(i, bd.matrix); }); bird.instanceMatrix.needsUpdate = true; }

// ---------- touch controls: a floating stick anywhere on the left, pedals and buttons on the right, the rest of the buttons in a menu
const pedal = { gas: 0, brake: 0 };
{ const zone = $('padL'), st = $('stick'), knob = st.firstElementChild; let id = null, o = [0, 0];
  const move = e => { let x = (e.clientX - o[0]) / 58, y = (e.clientY - o[1]) / 58; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = Math.abs(x) < .1 ? 0 : x; stick.y = Math.abs(y) < .1 ? 0 : y; knob.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
  zone.onpointerdown = e => { if (id !== null) return; e.preventDefault(); sound(); id = e.pointerId; zone.setPointerCapture(id); o = [e.clientX, e.clientY]; st.style.left = e.clientX - 58 + 'px'; st.style.top = e.clientY - 58 + 'px'; st.classList.add('live'); move(e); };
  zone.onpointermove = e => { if (e.pointerId === id) move(e); };
  zone.onpointerup = zone.onpointercancel = e => { if (e.pointerId !== id) return; id = null; stick.x = stick.y = 0; knob.style.transform = ''; st.classList.remove('live'); st.style.left = st.style.top = ''; };
  const hold = (b, on, off) => { b = $(b); b.onpointerdown = e => { e.preventDefault(); sound(); b.setPointerCapture(e.pointerId); b.classList.add('down'); navigator.vibrate?.(8); on(); };
    b.onpointerup = b.onpointercancel = () => { b.classList.remove('down'); off(); }; b.oncontextmenu = e => e.preventDefault(); };
  hold('tGas', () => { pedal.gas = 1; }, () => { pedal.gas = 0; }); hold('tBrake', () => { pedal.brake = 1; }, () => { pedal.brake = 0; });
  hold('tStunt', () => { if (P.walking) { keys.ShiftLeft = keys.ShiftLeft ? 0 : 1; $('tStunt').classList.toggle('on', !!keys.ShiftLeft); } else keys[P.k === 'bike' ? 'ShiftLeft' : 'Space'] = 1; },
    () => { if (!P.walking) keys.ShiftLeft = keys.Space = 0; });
  hold('tHorn', () => horn(), () => {}); $('tAct').onclick = () => { sound(); keys.ShiftLeft = 0; $('tStunt').classList.remove('on'); getInOut(); navigator.vibrate?.(12); };
  $('tMenu').onclick = () => document.body.classList.toggle('menu'); $('btns').addEventListener('click', () => document.body.classList.remove('menu'));
  $('tCam').onclick = () => nextCam(); }
// full screen and sideways on phones: asked for on the first touch (browsers only allow it from a tap), with a "turn your phone" card in portrait
const fsOK = !!document.documentElement.requestFullscreen, isFull = () => !!document.fullscreenElement;
async function goFull() { if (!TOUCH) return; try { if (fsOK && !isFull()) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch {} }
if (TOUCH) { addEventListener('pointerdown', () => { if (!isFull()) goFull(); }, { once: true, capture: true });
  $('tFull').onclick = () => { if (isFull()) document.exitFullscreen?.(); else goFull(); };
  const turn = () => { const port = innerHeight > innerWidth * 1.1; $('rotate').style.display = port && !$('rotate').dataset.skip ? 'grid' : 'none'; }; addEventListener('resize', turn); screen.orientation?.addEventListener?.('change', turn); turn();
  $('rotNo').onclick = () => { $('rotate').dataset.skip = 1; turn(); }; $('rotFull').onclick = () => goFull();
  if (!fsOK) $('rotTip').textContent = 'On iPhone: tap Share, then Add to Home Screen, and open it from there for full screen.'; }
const touchUI = () => { if (!TOUCH) return; document.body.classList.toggle('walking', P.walking); $('tAct').textContent = riding ? 'Get off' : $('bF').textContent; $('tStunt').textContent = P.walking ? 'Run' : P.k === 'bike' ? 'Wheelie' : 'Drift'; };

// ---------- every frame
const clock = new THREE.Clock(), cam = new THREE.Vector3(), want = new THREE.Vector3(); let accP = 0, lastV = 0, first = true, tick = 0, steer = 0, slow = 0, px = Math.min(devicePixelRatio, 1.5); const facing = new THREE.Vector3();
const solid = (x, z, y, ny) => (y < 1.5 && ny < 1.5 && inside(x, z)) || (y > 1.6 && ny < y - 2.3);   // a building, or the edge of a flyover
function drive(dt, go, turn) { const K = KINDS[P.k], wheelie = P.k === 'bike' && keys.ShiftLeft && P.v > 6, drift = P.k !== 'bike' && keys.Space && Math.abs(turn) > .5 && P.v > 12;   // stunts: both earn aura
  if (wheelie || drift) { const k = wheelie ? 'wheel' : 'drift'; if (!F.S[k]) toast(wheelie ? 'Wheelie! Aura is flowing' : 'Drift! The tyres are filing a complaint'); F.S[k] += dt; F.aura += dt * 10; }
  F.wheel += ((wheelie ? 1 : 0) - F.wheel) * Math.min(1, dt * 6); F.slide += ((drift ? turn : 0) - F.slide) * Math.min(1, dt * 5);
  P.v += go * (go * P.v < 0 ? 24 : K.acc) * dt; P.v -= P.v * (keys.Space ? (drift ? 1 : 3.5) : .35) * dt; P.v = clamp(P.v, -6, K.max); const lim = K.max * sim.cap(); if (P.v > lim) P.v -= (P.v - lim) * Math.min(1, dt * 1.5);   // low fuel, damage or a flat
  P.th += (turn + sim.S.pull * clamp(P.v / 10, 0, 1)) * K.turn * (drift ? 1.7 : wheelie ? .5 : 1) * dt * clamp(P.v / 6, -1, 1) / (1 + Math.abs(P.v) / 45); const fx = Math.sin(P.th), fz = Math.cos(P.th), nx = P.x + fx * P.v * dt, nz = P.z + fz * P.v * dt, nose = K.len / 2 * Math.sign(P.v), ny = heightAt(nx, nz, P.y);
  const wall = P.v && (solid(nx + fx * nose, nz + fz * nose, P.y, ny) || fun.bump(nx + fx * nose, nz + fz * nose) || (P.y < 1.5 && parkedAt(nx + fx * nose, nz + fz * nose, K.rad * .5))), other = P.v && !wall ? traffic.blocked(nx + fx * nose, nz + fz * nose, K.rad * .7, P.y) : null;
  if (other && !crash(other, fx, fz, K)) { P.x = nx; P.z = nz; P.y += (ny - P.y) * Math.min(1, dt * 14); }   // ran someone over: carry on through
  else if (other) { if (Math.abs(P.v) < .6) P.v = 0; }
  else if (wall) { if (Math.abs(P.v) > 6) sim.damage(Math.abs(P.v) * .7); if (Math.abs(P.v) > 9) { crashSound(Math.min(1, Math.abs(P.v) / 25), true); F.shake = Math.min(1.4, Math.abs(P.v) * .05); }  if (Math.abs(P.v) > 7) { particles.sparks(nx + fx * nose, P.y + .6, nz + fz * nose, 10 + Math.abs(P.v) | 0, 1.2); navigator.vibrate?.(40); } P.v *= -.25; if (Math.abs(P.v) < .6) P.v = 0; }   // a wall does not move: bounce back
  else { P.x = nx; P.z = nz; P.y += (ny - P.y) * Math.min(1, dt * 14); } }
// ---------- collisions with the traffic. Momentum by weight: a scooter bounces off a bus, a sedan shoves an auto aside and keeps going.
const MASS = { bike: 1, auto: 2.2, sedan: 4, car: 4, bus: 12, truck: 14 }, OOPS = ['Arre bhai, dekh ke chala!', 'Aye! Andha hai kya?', 'Arre baba, mera pair!', 'Police bulaun kya?', 'Thoda dheere, boss!', 'Aai ga! Kai kartos?'], DENT = ['Dent! The other driver is already filming', 'Thuk gaya! Insurance wale ko phone lagao', 'Bumper to bumper. Literally', 'Scratch on the paint, scratch on your soul', 'Ab settlement hoga, side mein lo'];
function crashSound(power, metal) { if (!audio) return; const t = audio.currentTime, len = .2 + power * .45, b = audio.createBuffer(1, audio.sampleRate * len | 0, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); s.buffer = b;
  f.type = metal ? 'bandpass' : 'lowpass'; f.frequency.value = metal ? 1500 + Math.random() * 900 : 450; f.Q.value = metal ? 1.6 : .7; g.gain.value = Math.min(.55, .12 + power * .5); s.connect(f).connect(g).connect(audio.destination); s.start(t);
  const o = audio.createOscillator(), og = audio.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + .3); og.gain.setValueAtTime(Math.min(.5, .1 + power * .6), t); og.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(og).connect(audio.destination); o.start(t); o.stop(t + .4); }
// Returns true when the player is stopped by it, false when the ride carries on.
function crash(g, fx, fz, K) { const v = P.v, sp = Math.abs(v), fresh = !(g.hitT > traffic.T.time); let ex = g.x - P.x, ez = g.z - P.z; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l;
  if (g.k === 'person') { if (!fresh) { P.v *= .6; return true; }
    if (sp < 3) { traffic.hit(g, ex * 2 + fx * v * .4, ez * 2 + fz * v * .4); P.v *= .2; return true; }   // a nudge: they stagger out of the way
    traffic.hit(g, fx * v * .85 + ex * 2.5, fz * v * .85 + ez * 2.5, (Math.random() - .5) * 5); traffic.gawk(g.x, g.z); crashSound(Math.min(.8, sp / 25), false); navigator.vibrate?.(90);
    P.v *= P.k === 'bike' ? .4 : .7; F.shake = Math.min(1.1, .3 + sp * .04); const fine = 500 + Math.round(sp * 0.6) * 100; P.money -= fine; F.aura -= 60 + sp * 6 | 0; F.S.knocked++;
    toast(`"${OOPS[Math.random() * OOPS.length | 0]}" Medical kharcha −₹${fine}`); setTimeout(() => police.report(sp > 9 ? 2 : 1, sp > 9 ? 'knocked someone flying' : 'knocked someone over'), 1800); return false; }
  if (!fresh) { P.v *= .5; return true; }
  const me = MASS[P.k] || 4, them = MASS[g.k] || 4, closing = Math.max(0, v * (fx * ex + fz * ez)), lat = ex * fz - ez * fx, j = 2 * closing * me / (me + them);
  traffic.hit(g, ex * j * .8 + fx * j * .3, ez * j * .8 + fz * j * .3, lat * closing * .35 * me / them); P.v = v * Math.max(-.3, Math.min(.6, (me - them) / (me + them)));
  const power = Math.min(1, closing * them / me / 30); particles.sparks(P.x + fx * K.len / 2, P.y + .6, P.z + fz * K.len / 2, 8 + closing * 1.5 | 0, 1.2); crashSound(Math.max(.15, power), true); navigator.vibrate?.(closing > 8 ? 120 : 40); F.shake = Math.min(1.5, .15 + power * 1.4);
  if (P.k === 'bike' && closing > 11) { F.vy = 4; F.hop = .01; }   // thrown up off the scooter seat
  if (closing > 6) { const bill = Math.round(closing * them * 25 / 50) * 50; P.money -= bill; F.aura -= 20 + closing * 2 | 0; F.S.dents++; traffic.gawk(g.x, g.z, 15); if (closing > 13 && Math.random() < .6) setTimeout(() => police.report(1, 'reckless driving'), 1500); toast(`${DENT[Math.random() * DENT.length | 0]}. Repairs −₹${bill}`); }
  return true; }
let shoveT = 0;
function walk(dt, go, turn) { P.wth += turn * 2.8 * dt; const s = go * (keys.ShiftLeft ? 5.5 : 2.2) * (F.boost > 0 ? 1.7 : 1) * dt, nx = P.wx + Math.sin(P.wth) * s, nz = P.wz + Math.cos(P.wth) * s, ok = (x, z) => { if (solid(x, z, P.wy, heightAt(x, z, P.wy)) || (P.wy < 1.5 && parkedAt(x, z, .2))) return false; const g = traffic.blocked(x, z, .3, P.wy); if (!g) return true; if (g.k !== 'person') return false;
    if (!(g.hitT > traffic.T.time)) { const run = keys.ShiftLeft || F.boost > 0, ex = g.x - P.wx, ez = g.z - P.wz, l = Math.hypot(ex, ez) || 1; traffic.hit(g, ex / l * (run ? 3.5 : 1.4), ez / l * (run ? 3.5 : 1.4)); if (run && (shoveT -= 1) < 0) { shoveT = 3; toast(['Dhakka mat maar!', 'Line mein aao, bhai', 'Local pakadni hai kya itni jaldi?'][Math.random() * 3 | 0]); } } return true; };   // people get shoved aside, vehicles are solid
  if (ok(nx, nz)) { P.wx = nx; P.wz = nz; } else if (ok(nx, P.wz)) P.wx = nx; else if (ok(P.wx, nz)) P.wz = nz;   // slide along walls
  P.wy += (heightAt(P.wx, P.wz, P.wy) - P.wy) * Math.min(1, dt * 14); }
function frame() { requestAnimationFrame(frame); const dt = Math.min(clock.getDelta(), .05); if (mapOpen) return;
  // if the machine cannot keep up, draw fewer pixels rather than stutter
  renderer.shadowMap.needsUpdate = tick % 2 === 0;   // shadows are redrawn every other frame
  slow = dt > 1 / 45 ? slow + dt : Math.max(0, slow - dt * .5); if (slow > 1.2 && (px > .6 || ao?.enabled)) { slow = 0; if (ao?.enabled) ao.enabled = false; else { px = Math.max(.6, px - .25); renderer.setPixelRatio(px); composer?.setPixelRatio(px); if (px < 1) heaven.shade(false); } particles.scale(renderer.domElement.height, camera.fov); }
  const go = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - stick.y + pedal.gas - pedal.brake, -1, 1), turn = clamp((keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) - Math.sign(stick.x) * Math.abs(stick.x) ** 1.4, -1, 1);
  steer += (turn - steer) * Math.min(1, dt * 7);   // the wheel takes a moment to come round
  if (riding && !P.walking) riding = null;   // jumped somewhere by the map
  let seat = null; if (riding) { seat = traffic.seat(riding); P.wx = seat.x; P.wz = seat.z; P.wth = seat.yaw; P.wy = .2; if (seat.next && seat.next !== riding.ann && seat.v > 8) { riding.ann = seat.next; life.nextStation(seat.next, riding.tr.svc.y > 5); } if (seat.at && seat.at !== riding.at) toast(seat.name + ' · ' + seat.at + (seat.next ? ' · next: ' + seat.next : ' · last stop on the map')); riding.at = seat.at; if (seat.gone) riding = null; }
  else if (P.walking) walk(dt, go, turn); else drive(dt, go, steer);
  fun.update(dt, P);
  const K = KINDS[P.k], fx = Math.sin(P.th), fz = Math.cos(P.th), hf = heightAt(P.x + fx * K.len / 2, P.z + fz * K.len / 2, P.y), hb = heightAt(P.x - fx * K.len / 2, P.z - fz * K.len / 2, P.y);
  ride.position.set(P.x, P.y + .2 + F.hop + F.wheel * .35 + (P.y < 1 ? F.flood * (.5 + Math.sin(clock.elapsedTime * 2.2) * .12) : 0), P.z); accP += (clamp((P.v - lastV) / Math.max(dt, .001), -12, 12) - accP) * Math.min(1, dt * 6); lastV = P.v; ride.rotation.set(Math.atan2(hb - hf, K.len) - F.wheel * .7 - F.vy * .02 - accP * (P.k === 'bike' ? .004 : .007) + Math.sin(clock.elapsedTime * (8 + Math.abs(P.v) * .4)) * .004 * Math.min(1, Math.abs(P.v) / 5), P.th + F.slide * .5, P.k === 'bike' && !P.walking ? steer * clamp(P.v / 12, -1, 1) * .35 : -steer * clamp(P.v / 25, -1, 1) * (P.k === 'auto' ? .13 : .06), 'YXZ'); me.position.set(P.wx, P.wy + .2 + (F.dance ? Math.abs(Math.sin(clock.elapsedTime * 7)) * .3 : 0), P.wz); me.rotation.y = F.dance ? clock.elapsedTime * 6 : P.wth;
  const x = P.walking ? P.wx : P.x, y = P.walking ? P.wy : P.y, z = P.walking ? P.wz : P.z, th = P.walking ? P.wth : P.th;
  police.update(dt, x, z, y, P.walking ? (keys.ShiftLeft ? 4 : 1.5) * Math.abs(go) : P.v, !!riding, P.walking);
  updateTiles(scene, x, z); traffic.update(dt, x, y, z, sky.night, camera.position, camera.getWorldDirection(facing)); heaven.update(dt, x, z, renderer); W.setNight(sky.night); work(dt); sim.update(dt, go, !!riding, sky.hour, sky.night);
  rideLamps.visible = sky.night > .35; beam.intensity = P.walking ? 0 : sky.night * 260; beam.position.set(P.x + fx * K.len / 2, P.y + 1, P.z + fz * K.len / 2); beam.target.position.set(P.x + fx * 30, P.y, P.z + fz * 30);
  // the camera follows from behind; dragging swings it round, and it drifts back while you drive
  if (!look.drag && !P.walking && Math.abs(P.v) > 1) look.yaw *= 1 - Math.min(1, dt * 2);
  if (MODELS.person.frames) { const f = MODELS.person.frames[P.walking && (go || F.dance) && !riding ? Math.floor(clock.elapsedTime * 7) % 6 : 0]; me.geometry = f.body; me.children[0].geometry = f.rest; }   // your own legs move too
  const fp = camMode === 2, d = [P.walking ? 5.5 : 6 + K.len, P.walking ? 12 : 22, 1, 280][camMode] * look.zoom, a = th + look.yaw, pitch = camMode === 3 ? .6 : .3 + look.pitch;
  ride.visible = !(fp && !P.walking); me.visible = P.walking && !fp && !riding; $('dash').style.display = fp && !P.walking ? 'block' : 'none';
  if (fp) { const ey = y + (P.walking ? (riding ? 2.7 : 1.9) : ({ bus: 2.3, truck: 2.4, bike: 1.6 }[P.k] || 1.45)); camera.position.set(x + Math.sin(th) * .3, ey, z + Math.cos(th) * .3); cam.copy(camera.position);   // from the driver's seat
    camera.lookAt(camera.position.x + Math.sin(a) * 10, ey - look.pitch * 10, camera.position.z + Math.cos(a) * 10); $('wheel').style.transform = `rotate(${-turn * 80}deg)`; }
  else { for (let k = 1; k > .25; k -= .15) { want.set(x - Math.sin(a) * d * k * Math.cos(pitch), y + 1.7 + d * k * Math.sin(pitch), z - Math.cos(a) * d * k * Math.cos(pitch)); const b = camMode < 3 && inside(want.x, want.z); if (!b || want.y > b[0] + 1) break; }
  if (!P.walking && P.y > 3 && camMode < 2) want.y = Math.min(want.y, y + 5);   // on a flyover, stay under whatever runs overhead (the metro, on the double-decker)   // don't let a building hide the player
  if (first) { cam.copy(want); first = false; } else cam.lerp(want, 1 - Math.exp(-dt * 7)); camera.position.copy(cam); camera.lookAt(x, y + 1.7, z); }
  if (F.shake > .01) { camera.position.y += (Math.random() - .5) * F.shake; camera.rotation.z += (Math.random() - .5) * F.shake * .06; }
  const fov = 60 + (P.walking ? 0 : Math.min(16, Math.abs(P.v) * .4)); if (Math.abs(fov - camera.fov) > .1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }   // speed widens the view
  feel.update(dt, camera, x, z, th);
  if (engineGain) { engine.frequency.value = 50 + Math.abs(P.v) * 5; engineGain.gain.value = P.walking ? 0 : .012 + Math.abs(go) * .02; }
  if (tick++ % 20 === 0) { $('road').textContent = address(x, z); $('credit').style.display = photo.got ? 'block' : 'none'; $('clock').textContent = heaven.clock(); $('money').textContent = '₹' + P.money.toLocaleString('en-IN'); $('aura').textContent = Math.round(F.aura) + ' aura · ' + fun.rank(); $('bN').textContent = sky.night > .5 ? 'Day' : 'Night'; placeBoards(x, z); stationBoard(x, z); touchUI(); if ($('tt').style.display === 'grid' && tick % 200 === 1) showTT(true); }
  $('speed').textContent = Math.round(Math.abs(seat ? seat.v : P.walking ? go * (keys.ShiftLeft ? 5.5 : 2.2) : P.v) * 3.6);
  effects(dt, go); drawMini(x, z, th); if (composer) { colourGrade(dt); composer.render(); } else renderer.render(scene, camera);
  if (snap) { snap = false; paper(renderer.domElement.toDataURL('image/jpeg', .9)); } }
{ const x = P.walking ? P.wx : P.x, z = P.walking ? P.wz : P.z; let left; while ((left = updateTiles(scene, x, z, 800)) > 0) await say('Building the streets around you… ' + left); }
if (location.hash === '#night') sky.hour = 21;
$('bF').textContent = P.walking ? 'Get in' : 'Get out'; $('msg').remove(); $('pick').style.display = 'grid'; frame();
window.game = { P, sky, W, traffic, life, police, sim, goTo, renderer, scene, fun, choose, camera };   // for poking at from the browser console
} catch (e) { $('msg').querySelector('span').textContent = 'Could not start: ' + e.message; console.error(e); }
