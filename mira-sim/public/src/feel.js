// What makes the city feel alive: rain and thunder, and the sound of the streets (all made in the browser, no sound files).
import * as THREE from './three.js';
import { W } from './world.js';
import * as traffic from './traffic.js';
import { sky } from './sky.js';

export const weather = { rain: 0, on: location.hash === '#rain', next: 90 + Math.random() * 200 };
const N = 2600, pos = new Float32Array(N * 6), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
for (let i = 0; i < N; i++) { const x = (Math.random() - .5) * 70, z = (Math.random() - .5) * 70, y = Math.random() * 30; pos.set([x, y, z, x + .2, y + 1.1, z], i * 6); }
const drops = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#b8c6d4', transparent: true, opacity: 0, depthWrite: false }));
drops.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); drops.frustumCulled = false;
export const init = scene => scene.add(drops);

let ac, hum, wet, rumble, boom, bolt = 5, hornT = 3;
// Hiss through a filter: the base of the traffic hum, the rain, a passing train and thunder.
function noise(freq, type = 'lowpass') { const s = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  s.buffer = b; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; const g = ac.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(ac.destination); s.start(); return g; }
export function sound(ctx) { ac = ctx; hum = noise(260); wet = noise(2400, 'highpass'); rumble = noise(90); boom = noise(140); }
// A horn, by kind of vehicle. pan: -1 left .. 1 right.
export function beep(kind, vol, pan = 0) { if (!ac || vol <= 0) return; const [f1, f2, len] = kind === 'bus' || kind === 'truck' ? [185, 233, .5] : kind === 'bike' ? [520, 0, .18] : [400, 500, .3];
  const g = ac.createGain(), p = ac.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.gain.value = vol; g.connect(p).connect(ac.destination);
  for (const f of [f1, f2]) if (f) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(); o.stop(ac.currentTime + len); } }

export function update(dt, camera, x, z, yaw) {
  if ((weather.next -= dt) < 0) { weather.next = 90 + Math.random() * 240; if (weather.on || Math.random() < .35) weather.on = !weather.on; }   // showers come and go by themselves
  const r = weather.rain = clamp(weather.rain + clamp((weather.on ? 1 : 0) - weather.rain, -dt / 6, dt / 6), 0, 1); sky.gloom = r; W.setWet(r);
  drops.visible = r > .02; drops.material.opacity = r * .5;
  if (drops.visible) { drops.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
    for (let i = 0; i < N; i++) { let y = pos[i * 6 + 1] - 26 * dt; if (y < 0) y += 30; pos[i * 6 + 1] = y; pos[i * 6 + 4] = y + 1.1; } drops.geometry.attributes.position.needsUpdate = true; }
  sky.flash = Math.max(0, sky.flash - dt * 5);
  if (r > .8 && (bolt -= dt) < 0) { bolt = 8 + Math.random() * 25; sky.flash = 1; if (ac) { const t = ac.currentTime + .4 + Math.random(); boom.gain.cancelScheduledValues(t); boom.gain.setValueAtTime(.45, t); boom.gain.exponentialRampToValueAtTime(.001, t + 3); } }
  if (!ac) return;
  const cars = traffic.T.agents.filter(g => g.live && g.k !== 'person' && (g.x - x) ** 2 + (g.z - z) ** 2 < 8100);
  hum.gain.value += (Math.min(.05, .008 + cars.length * .003) * (1 - sky.night * .5) - hum.gain.value) * Math.min(1, dt); wet.gain.value = r * .05;
  const [td, tv] = traffic.trainNear(x, z); rumble.gain.value = td < 300 ? Math.min(.35, tv / 23 * .35 * (1 - td / 300)) : 0;
  if ((hornT -= dt) < 0 && cars.length) { hornT = (1.5 + Math.random() * 5) * (1 + sky.night); const g = cars[Math.random() * cars.length | 0];   // somebody nearby leans on the horn
    beep(g.k, .035 * (1 - Math.hypot(g.x - x, g.z - z) / 90), -Math.sin(Math.atan2(g.x - x, g.z - z) - yaw)); }
  for (const g of traffic.T.honks.splice(0)) beep(g.k, .06);                                                                                  // the one stuck behind you
}
