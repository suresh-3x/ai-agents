// Time of day: the sky's colours, the sun and moon, the haze, and how dark it is.
import * as THREE from './three.js';

// hour, sky top, sky at the horizon, sunlight colour, sunlight strength, sky-light strength
const KEYS = [[0, '#03050c', '#161a2a', '#8fa6ff', .5, .42], [5, '#0a0f24', '#34304a', '#8fa6ff', .45, .42], [6.3, '#3f6aa8', '#f0b890', '#ffb070', 1.1, .7], [8, '#4f8fd0', '#d6e0e4', '#fff0d8', 2.4, 1.3],
  [12.5, '#4a8ad4', '#d9e2e2', '#fff6e6', 2.8, 1.5], [17, '#4f86c6', '#e8d8c0', '#ffe0b0', 2.2, 1.3], [18.6, '#37508a', '#f09a5a', '#ff9050', .9, .7], [19.5, '#0d1430', '#3e3348', '#8fa6ff', .45, .42], [24, '#03050c', '#161a2a', '#8fa6ff', .5, .42]];
export const sky = { hour: 9, night: 0, dir: new THREE.Vector3(), speed: 60, gloom: 0, flash: 0 };   // gloom: 0 clear .. 1 monsoon cloud; flash: lightning   // speed: game seconds per real second
let scene, hemi, sun, ctx, bg, stars, last = '', hdr = null, photoSun = 0;   // hdr: a photo of a real sky, used for the backdrop and for the light it throws
const a = new THREE.Color(), b = new THREE.Color(), SPIN = 1;
const mix = (i, t, k) => a.set(KEYS[i][k]).lerp(b.set(KEYS[i + 1][k]), t).getStyle();

export const shade = on => { sun.castShadow = on; };   // slow machines go without shadows
export function init(sc) { scene = sc; const c = document.createElement('canvas'); c.width = 4; c.height = 256; ctx = c.getContext('2d'); bg = new THREE.CanvasTexture(c); bg.colorSpace = THREE.SRGBColorSpace; scene.background = bg;
  // aerial perspective: Mumbai's haze thickens with distance (exponential fog, tinted warm by day)
  scene.fog = new THREE.FogExp2('#d9e2e2', .001); hemi = new THREE.HemisphereLight('#cfe3ff', '#8a7a60', 1.4); sun = new THREE.DirectionalLight('#fff', 2.5);
  sun.castShadow = true; const big = !matchMedia('(pointer: coarse)').matches; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.bias = -.0004; sun.shadow.normalBias = .6; Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 1, far: 900 });
  const p = []; for (let i = 0; i < 700; i++) { const u = Math.random() * 6.283, v = Math.random() * .9 + .08; p.push(Math.cos(u) * Math.cos(v) * 2300, Math.sin(v) * 2300, Math.sin(u) * Math.cos(v) * 2300); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); stars.frustumCulled = false;
  scene.add(hemi, sun, sun.target, stars);
  import('three/addons/loaders/RGBELoader.js').then(({ RGBELoader }) => new RGBELoader().setDataType(THREE.FloatType).load('assets/sky.hdr', t => { t.mapping = THREE.EquirectangularReflectionMapping;
    const d = t.image.data, w = t.image.width; let top = 0; for (let i = 0; i < d.length; i += 16) { const v = d[i] + d[i + 1] + d[i + 2]; if (v > top) { top = v; photoSun = (i / 4 % w / w - .5) * 2 * Math.PI; } }   // where the sun is in the photo
    scene.background = scene.environment = hdr = t; })).catch(() => {}); }
// fx, fz: what the light and its shadows should centre on.
export function update(dt, fx, fz, renderer) { sky.hour = (sky.hour + dt * sky.speed / 3600) % 24; const h = sky.hour; let i = 0; while (KEYS[i + 1][0] < h) i++; const t = (h - KEYS[i][0]) / (KEYS[i + 1][0] - KEYS[i][0]);
  const G = sky.gloom, cloud = c => G > .01 ? a.set(c).lerp(b.set('#6f7880').multiplyScalar(.2 + .8 * (1 - sky.night)), G * .85).getStyle() : c;
  const top = cloud(mix(i, t, 1)), low = cloud(mix(i, t, 2)), key = top + low; scene.fog.density = .00075 + .00022 * (1 - sky.night) + .0022 * G;
  if (key !== last) { last = key; const l = ctx.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, top); l.addColorStop(.6, low); l.addColorStop(1, low); ctx.fillStyle = l; ctx.fillRect(0, 0, 4, 256); bg.needsUpdate = true; scene.fog.color.set(low).lerp(a.set('#cdc3b2'), .12 * (1 - sky.night) * (1 - G)); }   // a warm dusty tint by day
  const ph = (h - 6.3) / 12.3 * Math.PI, up = Math.sin(ph), day = up > 0;                                    // the sun rises in the east (+x), passes to the south, sets in the west
  if (day) sky.dir.set(Math.cos(ph) * .85, Math.max(.12, up), .38).normalize(); else sky.dir.set(-.45, .75, -.35).normalize();   // by night the moon lights the city
  sky.night = Math.max(0, Math.min(1, (.12 - up) / .3)); sun.color.set(mix(i, t, 3)); sun.intensity = KEYS[i][4] + (KEYS[i + 1][4] - KEYS[i][4]) * t; hemi.intensity = KEYS[i][5] + (KEYS[i + 1][5] - KEYS[i][5]) * t;
  sun.target.position.set(fx, 0, fz); sun.position.set(fx, 0, fz).addScaledVector(sky.dir, 420); stars.position.set(fx, 0, fz); stars.material.opacity = sky.night * .9 * (1 - G); 
  if (hdr) { const L = Math.min(1, sun.intensity / 2.6) ** 1.5, turn = SPIN * (photoSun - Math.atan2(sky.dir.z, sky.dir.x));   // the photo sky dims with the hour and turns so its sun sits where ours is
    scene.backgroundIntensity = Math.max(.025, L) * (1 - .5 * G); scene.environmentIntensity = Math.max(.04, L) * (1 - .4 * G) * .5; scene.backgroundBlurriness = G * .45; scene.backgroundRotation.y = scene.environmentRotation.y = turn; hemi.intensity *= .3 + .7 * sky.night; }
  sun.intensity *= 1 - .65 * G; hemi.intensity += sky.flash * 6; renderer.toneMappingExposure = (hdr ? .82 : 1) + sky.night * .25; }
export const clock = () => { const h = Math.floor(sky.hour), m = Math.floor(sky.hour % 1 * 60); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
