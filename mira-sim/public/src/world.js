// The city itself: reads map.json (made by tools/bake.py from OpenStreetMap) and builds roads, buildings, water and parks.
// x is east, z is south, y is up; 1 unit = 1 metre. The city is cut into 500 m tiles that are built as you come near
// and thrown away as you leave, so the whole of Mira Bhayandar never sits in memory at once.
import * as THREE from './three.js';
import { MODELS } from './models.js';

import { CELL, KX, KZ, LAT0, LON0, NCELL, NECK, TILE, VIEW, W, addSeg, bldGrid, bottleneck, bucket, buildGraph, deckGrid, driveGrid, fr, gkey, heightAt, inside, mainGrid, nearestNode, node, pickNode, pillarOk, pip, platBox, roadAt, segGrid, tileAt, tiles, walkGrid } from './graph.js';
export { TILE, CELL, NCELL, VIEW, W, fr, roadAt, NECK, nearestNode, pickNode, heightAt, inside } from './graph.js';
const rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---------- textures, painted once on canvases
const seeded = s => () => (s = s * 16807 % 2147483647) / 2147483647;
const tex = (w, h, draw, repeat = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const N = 8; // a facade texture is 8 x 8 "bays", each one window wide and one floor high
// style: 0 newer flats with balconies, 1 older flats, 2 glass offices, 3 sheds and godowns. lit: the night-time glow of the same wall.
function facade(style, lit) { const S = lit ? 64 : 128, k = S / 128, r = seeded(11 + style);
  return tex(S * N, S * N, g => { g.scale(k, k); g.fillStyle = lit ? '#000' : style === 2 ? '#a9bccb' : '#fff'; g.fillRect(0, 0, 128 * N, 128 * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = i * 128, y = j * 128, q = r(), on = r() < [.4, .34, .5, .06][style], warm = ['#ffd58a', '#ffe2a8', '#e9f0ff', '#ffc978'][r() * 4 | 0];
      if (style === 2) { for (let p = 0; p < 2; p++) { const px = x + p * 64, hot = lit && r() < .45; if (lit) { if (hot) { g.fillStyle = '#dfe9ff'; g.fillRect(px + 4, y + 4, 56, 96); } continue; }
          const gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, ['#6f93b0', '#5d82a0', '#7a9ab4'][r() * 3 | 0]); gr.addColorStop(1, '#3f5d78'); g.fillStyle = gr; g.fillRect(px + 3, y + 3, 58, 100); }
        if (!lit) { g.fillStyle = '#31475a'; g.fillRect(x, y + 104, 128, 24); g.strokeStyle = '#dfe3e6'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, 125, 125); } continue; }
      if (style === 3) { if (lit) { if (q < .08) { g.fillStyle = warm; g.fillRect(x + 40, y + 22, 48, 26); } continue; }
        g.fillStyle = '#0000001c'; for (let v = 0; v < 128; v += 8) g.fillRect(x + v, y, 2, 128); if (q < .2) { g.fillStyle = '#2f3a44'; g.fillRect(x + 40, y + 22, 48, 26); } g.fillStyle = '#00000022'; g.fillRect(x, y + 112, 128, 16); continue; }
      const balcony = style === 0 && i % 2 === 1, [wx, wy, ww, wh] = balcony ? [14, 26, 100, 84] : style === 0 ? [26, 26, 76, 62] : [36, 32, 56, 52];
      if (lit) { if (on) { g.fillStyle = warm; g.fillRect(x + wx, y + wy, ww, balcony ? 50 : wh); } continue; }
      g.fillStyle = '#d9d9d9'; g.fillRect(x, y + 118, 128, 10); g.fillStyle = '#0000002a'; g.fillRect(x, y + 116, 128, 2);                              // the floor slab and its shadow
      if (!balcony) { const st = g.createLinearGradient(0, y + wy + wh, 0, y + 118); st.addColorStop(0, style ? '#00000038' : '#00000020'); st.addColorStop(1, '#0000'); g.fillStyle = st; g.fillRect(x + wx + 4, y + wy + wh, ww - 8, 118 - wy - wh); } // rain streaks
      g.fillStyle = ['#33414f', '#3d4a57', '#2c3844', '#4a5560', '#6f7873'][r() * 5 | 0]; g.fillRect(x + wx, y + wy, ww, wh);
      if (balcony) { g.fillStyle = '#c4c4c4'; g.fillRect(x + wx - 4, y + 76, ww + 8, 38); g.fillStyle = '#8f8f8f'; for (let v = 0; v < ww; v += 9) g.fillRect(x + wx + v, y + 80, 2, 30);
        if (q < .4) for (let v = 0; v < 4; v++) { g.fillStyle = ['#c0392b', '#2e86c1', '#f1c40f', '#ecf0f1', '#27ae60'][r() * 5 | 0]; g.fillRect(x + wx + 8 + v * 22, y + 52, 16, 22); } }   // washing hung out to dry
      else { g.strokeStyle = style ? '#6b5a44' : '#c2c2c2'; g.lineWidth = style ? 5 : 3; g.strokeRect(x + wx, y + wy, ww, wh); g.beginPath(); g.moveTo(x + wx + ww / 2, y + wy); g.lineTo(x + wx + ww / 2, y + wy + wh); g.stroke();
        g.fillStyle = '#9a9a9a66'; for (let v = 8; v < wh; v += 9) g.fillRect(x + wx, y + wy + v, ww, 1.5); g.fillStyle = '#cfcfcf'; g.fillRect(x + wx - 5, y + wy + wh, ww + 10, 5); }                   // grill and sill
      if (q > .72) { g.fillStyle = '#b5b8b8'; g.fillRect(x + 4, y + 70, 20, 17); g.fillStyle = '#7d8080'; for (let v = 0; v < 4; v++) g.fillRect(x + 6, y + 73 + v * 4, 16, 1.5); }                       // an AC unit
      if (i === 3) { g.fillStyle = '#8c8c8c'; g.fillRect(x + 122, y, 4, 128); }                                                                                                            // a drain pipe
      if (style === 1 && q < .5) { g.fillStyle = '#0000001a'; g.fillRect(x + r() * 100, y, 10 + r() * 20, 128); } }
    if (!lit && style < 2) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = i * 128, y = j * 128;   // monsoon weathering: grime streaks from every ledge, and damp black-green patches
      for (let n = 0; n < 3; n++) if (r() < .7) { const sx = x + r() * 124, sw = 2 + r() * 7, st = g.createLinearGradient(0, y, 0, y + 60 + r() * 68); st.addColorStop(0, `rgba(40,38,30,${.08 + r() * .16})`); st.addColorStop(1, 'rgba(40,38,30,0)'); g.fillStyle = st; g.fillRect(sx, y, sw, 128); }
      if (r() < .16) { const bx = x + r() * 100, by = y + 60 + r() * 50, gr = g.createRadialGradient(bx, by, 2, bx, by, 18 + r() * 22); gr.addColorStop(0, 'rgba(38,48,30,.32)'); gr.addColorStop(1, 'rgba(38,48,30,0)'); g.fillStyle = gr; g.fillRect(bx - 40, by - 40, 80, 80); } } }); }
// Ground-floor shops: 8 across, 2 rows; each is 4 m wide and 3.6 m tall.
const SHOPS = ['मेडिकल', 'ફરસાણ SWEETS', 'MOBILE REPAIR', 'किराणा स्टोअर', 'जय अंबे TAILOR', 'चाय नाश्ता', 'DAIRY & DOODH', 'HARDWARE', 'SALON', 'वडा पाव', 'શ્રી STATIONERY', 'FRUITS & VEG', 'શ્રીજી JEWELLERS', 'XEROX • PRINT', 'BAKERY', 'JAIN GENERAL STORE'];   // Marathi, Hindi, Gujarati and English, as on any Mira Road street
function shops(lit) { const r = seeded(5), SIGN = [['#c62828', '#fff'], ['#1565c0', '#fff'], ['#2e7d32', '#fff'], ['#f9a825', '#111'], ['#f5f5f5', '#b71c1c'], ['#ef6c00', '#fff'], ['#6a1b9a', '#fff'], ['#00838f', '#fff']];
  return tex(2048, 512, g => { g.fillStyle = lit ? '#000' : '#d8d2c4'; g.fillRect(0, 0, 2048, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let n = 0; n < 16; n++) { const x = n % 8 * 256, y = (n / 8 | 0) * 256, [bg, fg] = SIGN[r() * 8 | 0], kind = [1, 1, 0, 1, 2, 1, 3, 1][r() * 8 | 0];
      g.globalAlpha = lit ? .75 : 1; g.fillStyle = bg; g.fillRect(x + 6, y + 8, 244, 60); g.fillStyle = fg; g.font = '700 30px system-ui, sans-serif'; g.fillText(SHOPS[n], x + 128, y + 40, 230); g.globalAlpha = 1;
      if (kind === 0) { if (lit) continue; g.fillStyle = '#9aa0a4'; g.fillRect(x + 14, y + 78, 228, 170); g.fillStyle = '#7b8185'; for (let v = 0; v < 170; v += 10) g.fillRect(x + 14, y + 78 + v, 228, 2); }          // shutter down
      else if (kind === 1) { g.fillStyle = lit ? '#ffcf8a' : '#2b2521'; g.fillRect(x + 14, y + 78, 228, 170);                                                                                              // open shop with stocked shelves
        for (let s = 0; s < 3; s++) for (let v = 0; v < 12; v++) { g.fillStyle = (lit ? ['#d98c3f', '#c9a35a', '#e0b070'] : ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#ecf0f1', '#e67e22'])[r() * (lit ? 3 : 6) | 0]; g.fillRect(x + 20 + v * 18, y + 86 + s * 34, 14, 24); }
        g.fillStyle = lit ? '#a8702f' : '#6b4a2e'; g.fillRect(x + 14, y + 196, 228, 52); }
      else if (kind === 2) { g.fillStyle = lit ? '#dfeaff' : '#5d7f99'; g.fillRect(x + 14, y + 78, 228, 170); if (!lit) { g.strokeStyle = '#e4e7ea'; g.lineWidth = 4; g.strokeRect(x + 16, y + 80, 224, 166); g.strokeRect(x + 96, y + 80, 64, 166); } } // glass front
      else if (!lit) { g.fillStyle = '#c9c1b0'; g.fillRect(x + 6, y + 70, 244, 186); g.fillStyle = '#5a4634'; g.fillRect(x + 96, y + 110, 64, 138); }                                                      // a plain wall and a door
      if (!lit) { g.fillStyle = '#8d877b'; g.fillRect(x, y + 246, 256, 10); } } }, true); }
// PBR plaster: a height field of grit and trowel marks turned into a normal map, and a roughness map to go with it (one bay, repeated)
const plaster = (() => { const n = 256, r = seeded(91), h = new Float32Array(n * n), at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
  for (let k = 0; k < 900; k++) { const cx = r() * n, cy = r() * n, rad = 2 + r() * (k < 60 ? 26 : 6), a = (r() - .5) * (k < 60 ? .6 : 1);
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) { const d = Math.hypot(x, y) / rad; if (d < 1) h[((Math.floor(cy + y) + n) % n) * n + (Math.floor(cx + x) + n) % n] += a * (1 - d * d); } }
  for (let i = 0; i < n * n; i++) h[i] += (r() - .5) * .35;
  const nc = document.createElement('canvas'), rc = document.createElement('canvas'); nc.width = nc.height = rc.width = rc.height = n; const ni = nc.getContext('2d').createImageData(n, n), ri = rc.getContext('2d').createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * 1.6, dy = (at(x, y + 1) - at(x, y - 1)) * 1.6, l = Math.hypot(dx, dy, 1), o = (y * n + x) * 4;
    ni.data[o] = (-dx / l * .5 + .5) * 255; ni.data[o + 1] = (dy / l * .5 + .5) * 255; ni.data[o + 2] = (1 / l * .5 + .5) * 255; ni.data[o + 3] = 255;
    const v = 200 + at(x, y) * 40; ri.data[o] = ri.data[o + 1] = ri.data[o + 2] = Math.max(120, Math.min(255, v)); ri.data[o + 3] = 255; }
  nc.getContext('2d').putImageData(ni, 0, 0); rc.getContext('2d').putImageData(ri, 0, 0);
  const T = c => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(N, N); t.anisotropy = 4; return t; }; return { nor: T(nc), rough: T(rc) }; })();
const walls = [0, 1, 2, 3].map(s => new THREE.MeshStandardMaterial({ map: facade(s, false), emissiveMap: facade(s, true), emissive: '#fff', emissiveIntensity: 0, vertexColors: true, roughness: s === 2 ? .35 : .95, metalness: s === 2 ? .3 : 0,
  ...(s === 2 ? {} : { normalMap: plaster.nor, normalScale: new THREE.Vector2(.55, .55), roughnessMap: plaster.rough }) }));
const shopMat = new THREE.MeshStandardMaterial({ map: shops(false), emissiveMap: shops(true), emissive: '#fff', emissiveIntensity: 0, vertexColors: true, roughness: .9 });
// Hoardings: eight made-up local ads in one picture, lit at night like the shop signs.
const ADS = [['#c62828', '#fff', 'SHREE SAI HEIGHTS', '1 & 2 BHK · READY POSSESSION', 'Near Mira Road Station (E)'], ['#ff8f00', '#1a1a1a', 'गणेशोत्सवाच्या हार्दिक शुभेच्छा', 'गणपती बाप्पा मोरया!', 'Mira Bhayandar Sarvajanik Mandal'],
  ['#2e7d32', '#fff', 'ગુજરાતી થાળી', 'UNLIMITED ₹180', 'Shree Krishna Bhojanalay · Station Road'], ['#0d47a1', '#fff', 'CREEK VIEW RESIDENCY', 'Luxurious 2 & 3 BHK', 'Bhayandar (W) · Site visit open'],
  ['#f5f5f5', '#b71c1c', 'MONSOON SALE', 'UPTO 50% OFF', 'Bhayandar Saree Emporium'], ['#4a148c', '#fff', 'IIT-JEE · NEET · MHT-CET', 'Toppers Academy', 'Shanti Nagar, Mira Road'],
  ['#00695c', '#fff', 'स्वच्छ मीरा भाईंदर', 'Keep our city clean', 'कचरा कचराकुंडीतच टाका'], ['#ffd600', '#111', 'KASHIMIRA KA FAMOUS', 'VADA PAV · ₹15', 'Since 1989 · Highway Naka']];
const adTex = tex(2048, 1024, g => { ADS.forEach(([bg, fg, a, b, c], k) => { const x = (k % 4) * 512, y = (k >> 2) * 512; g.fillStyle = bg; g.fillRect(x, y, 512, 512); g.fillStyle = fg; g.textAlign = 'center';
  g.font = '800 54px system-ui, sans-serif'; g.fillText(a, x + 256, y + 170, 480); g.font = '700 46px system-ui, sans-serif'; g.fillText(b, x + 256, y + 270, 480); g.font = '500 30px system-ui, sans-serif'; g.globalAlpha = .85; g.fillText(c, x + 256, y + 370, 470); g.globalAlpha = 1;
  g.strokeStyle = fg; g.globalAlpha = .35; g.lineWidth = 10; g.strokeRect(x + 14, y + 14, 484, 484); g.globalAlpha = 1; }); }, false);
const adMat = new THREE.MeshStandardMaterial({ map: adTex, emissiveMap: adTex, emissive: '#fff', emissiveIntensity: 0, roughness: .6, side: THREE.DoubleSide });
const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), parkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .15 });
// Grain, patches and cracks, so roads and pavements are not flat colour. It repeats every 12 m.
const grain = tex(512, 512, g => { const r = seeded(77); g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 190 + r() * 65 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); }
  for (let i = 0; i < 14; i++) { g.fillStyle = r() < .5 ? '#0000000f' : '#ffffff12'; g.beginPath(); g.ellipse(r() * 512, r() * 512, 20 + r() * 70, 12 + r() * 40, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = '#00000030'; g.lineWidth = 1; for (let i = 0; i < 10; i++) { let x = r() * 512, y = r() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x += (r() - .5) * 60, y += (r() - .5) * 60); g.stroke(); } });
const roadTex = (f, n) => { const t = new THREE.TextureLoader().load('assets/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(n, n); t.anisotropy = 8; return t; };   // real asphalt, photographed (Poly Haven)
const groundMat = new THREE.MeshStandardMaterial({ map: grain, normalMap: roadTex('road_nor.jpg', 4), roughnessMap: roadTex('road_rough.jpg', 4), vertexColors: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const glowMat = new THREE.MeshBasicMaterial({ map: tex(128, 128, g => { const l = g.createRadialGradient(64, 64, 0, 64, 64, 64); l.addColorStop(0, '#ffe2ae'); l.addColorStop(.25, '#8a6a3a'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, 128, 128); }, false),
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
const trunkMat = new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 1 }), crownMat = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, flatShading: true });
// A trunk that forks into three or four boughs reaching up into the crown, its bark a little patchy. Centred like the old 3 m cylinder (y from -1.5).
function limb(geos, ax, ay, az, bx, by, bz, r0, r1, seg = 7) { const g = new THREE.CylinderGeometry(r1, r0, 1, seg, 3, true), d = new THREE.Vector3(bx - ax, by - ay, bz - az), l = d.length();
  g.translate(0, .5, 0); g.scale(1, l, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(ax, ay, az); geos.push(g); }
function trunkOf(seed, spread) { const r = seeded(seed), geos = []; limb(geos, 0, -1.6, 0, .05, .7, .02, .27, .19, 9);
  const n = 3 + (r() * 2 | 0); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * .8, out = spread * (.7 + r() * .5), mx = Math.sin(a) * out * .45, mz = Math.cos(a) * out * .45;
    limb(geos, .05, .5, .02, mx, 1.6 + r() * .3, mz, .15, .1); limb(geos, mx, 1.6, mz, Math.sin(a) * out, 2.7 + r() * .5, Math.cos(a) * out, .1, .04, 5); }
  const P = [], N = [], Cl = []; for (const g0 of geos) { const g = g0.toNonIndexed(); P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); }   // keep the cylinders' smooth normals
  for (let i = 0; i < P.length; i += 3) { const b = .78 + .22 * Math.sin(P[i + 1] * 13 + P[i] * 7) * Math.sin(P[i + 2] * 11 + seed) - (P[i + 1] < -1.2 ? .12 : 0); Cl.push(b, b * .97, b * .92); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cl, 3)); return g; }
// The leaves: a picture of a spray of small leaves, cut out by its alpha, near white so that each tree's own colour tints it.
const leafTex = tex(512, 512, g => { const r = seeded(77); g.clearRect(0, 0, 512, 512);
  for (let i = 0; i < 520; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 215, x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, L = 22 + r() * 20, ang = a + (r() - .5) * 1.6, v = 150 + r() * 105 | 0;
    g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = `rgb(${v * .86 | 0},${v},${v * .62 | 0})`; g.beginPath(); g.ellipse(0, 0, L, L * .38, 0, 0, 6.283); g.fill();
    g.strokeStyle = `rgba(255,255,230,.25)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-L * .9, 0); g.lineTo(L * .9, 0); g.stroke(); g.restore(); } }, false);
leafTex.generateMipmaps = true;
// A crown of leaf cards: crossed pairs scattered through each lobe, with normals bent out from the lobe's centre (so light wraps round the crown
// like a ball, not like flat cards), darker deep inside and underneath.
function crownCards(lobes, seed, size = 1.5) { const r = seeded(seed), pos = [], nor = [], col = [], uv = [], q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(); let lo = 1e9, hi = -1e9;
  for (const [x, y, z, sc, sy] of lobes) { lo = Math.min(lo, y - sc * sy); hi = Math.max(hi, y + sc * sy); }
  for (const [x, y, z, sc, sy] of lobes) { const n = Math.round(sc * sc * 16);
    for (let i = 0; i < n; i++) { const th = r() * 6.283, ph = Math.acos(2 * r() - 1), rad = .45 + .55 * Math.cbrt(r()), cx = x + Math.sin(ph) * Math.cos(th) * sc * rad, cy = y + Math.cos(ph) * sc * sy * rad, cz = z + Math.sin(ph) * Math.sin(th) * sc * rad;
      const S = size * (.75 + r() * .5); e.set(r() * 6.283, r() * 6.283, r() * 6.283); q.setFromEuler(e);
      for (const turn of [0, Math.PI / 2]) { const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { v.set(a * S / 2, b * S / 2, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), turn).applyQuaternion(q); return [cx + v.x, cy + v.y, cz + v.z, (a + 1) / 2, (b + 1) / 2]; });
        for (const k of [0, 1, 2, 0, 2, 3]) { const [px, py, pz, u, w] = corners[k]; pos.push(px, py, pz); uv.push(u, w);
          v.set(px - x, (py - y) / Math.max(sy, .4) + .35 * sc, pz - z).normalize(); nor.push(v.x, v.y, v.z);
          const t = (py - lo) / (hi - lo || 1), deep = Math.min(1, Math.hypot(px - x, (py - y) / sy, pz - z) / sc), b = 1.25 * (.5 + .5 * t * t * (3 - 2 * t)) * (.68 + .32 * deep); col.push(b * .95, b, b * .88); } } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; }
const trunkGeo = new THREE.CylinderGeometry(.16, .24, 3, 5);
// Procedural trees, three kinds seen all over Mira Bhayandar: the broad rain tree, the round neem, and the coconut palm.
// Crowns are clusters of noisy lobes, darker underneath (a cheap ambient occlusion baked into vertex colour); all sway in the wind on the GPU.
function lump(geos) { const pos = [], nor = [], col = []; for (const g0 of geos) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); col.push(...(g.attributes.color ? g.attributes.color.array : new Float32Array(g.attributes.position.count * 3).fill(1))); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return out; }
function crownOf(lobes, seed) { const r = seeded(seed), geos = [];
  for (const [x, y, z, sc, sy] of lobes) { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, c = [], tint = .9 + r() * .2;
    for (let i = 0; i < p.count; i++) { const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), k = 1 + .22 * Math.sin(vx * 5.1 + seed) * Math.sin(vz * 4.3 + vy * 3.7) + .1 * (r() - .5);
      const wy = y + vy * sc * sy * k; p.setXYZ(i, x + vx * sc * k, wy, z + vz * sc * k); }
    geos.push(g); }
  const all = lump(geos), p = all.attributes.position, cl = all.attributes.color; let lo = 1e9, hi = -1e9; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); }
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - lo) / (hi - lo || 1), v = .42 + .58 * t * t * (3 - 2 * t); cl.setXYZ(i, v * .95, v, v * .9); } return all; }
function palmFronds() { const pos = [], col = [], uv = [], F = 13, L = 3.8, S = 10;
  for (let f = 0; f < F; f++) { const a = f / F * 6.283 + (f % 2) * .2, lift = .5 + (f % 3) * .18, ca = Math.cos(a), sa = Math.sin(a);
    for (let k = 0; k < S; k++) { const u0 = k / S, u1 = (k + 1) / S, at = u => { const d = u * L; return [d, lift * d - .32 * d * d]; }, [d0, y0] = at(u0), [d1, y1] = at(u1), w0 = .55 * Math.sin(Math.PI * Math.min(1, u0 + .08)), w1 = .55 * Math.sin(Math.PI * Math.min(1, u1 + .08));
      const P = (d, y, w) => [ca * d - sa * w, y - Math.abs(w) * .35, sa * d + ca * w], q = [P(d0, y0, -w0), P(d1, y1, -w1), P(d1, y1, w1), P(d0, y0, w0), P(d0, y0 + .02, 0), P(d1, y1 + .02, 0)];
      const U = [[u0, 0], [u1, 0], [u1, 1], [u0, 1], [u0, .5], [u1, .5]];
      for (const [A, B, C] of [[0, 1, 5], [0, 5, 4], [4, 5, 2], [4, 2, 3]]) { pos.push(...q[A], ...q[B], ...q[C]); uv.push(...U[A], ...U[B], ...U[C]); const v = .55 + .45 * u0 - (f % 4 === 0 ? .18 : 0); for (let n = 0; n < 3; n++) col.push(v * .9, v, v * .75); } } }   // one frond in four older and browner
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; }
// A frond: the midrib, and leaflets slanting off it on both sides with gaps between them.
const frondTex = tex(512, 128, g => { g.clearRect(0, 0, 512, 128); const r = seeded(31); for (let i = 0; i < 64; i++) { const x = 8 + i * 7.8, v = 170 + r() * 80 | 0; g.fillStyle = `rgb(${v * .85 | 0},${v},${v * .6 | 0})`;
  for (const sd of [-1, 1]) { const len = 58 * Math.sin(Math.PI * Math.min(1, (i + 3) / 64)) + 4; g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 3, 64); g.lineTo(x + 16, 64 + sd * len); g.lineTo(x + 12, 64 + sd * len); g.closePath(); g.fill(); } }
  g.fillStyle = '#b8a878'; g.fillRect(0, 61, 512, 6); }, false);
function palmTrunk() { const g = new THREE.CylinderGeometry(.13, .22, 8, 7, 16, true); g.translate(0, 4, 0); const p = g.attributes.position, c = [];
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + .006 * y * y); const ring = .82 + .18 * (Math.sin(y * 9) > .2 ? 1 : 0); c.push(.56 * ring, .5 * ring, .42 * ring); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g; }
const sway = m => { m.onBeforeCompile = sh => { sh.uniforms.uT = W.water; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
  float ph = 0.; \n#ifdef USE_INSTANCING\n ph = instanceMatrix[3].x * .07 + instanceMatrix[3].z * .05;\n#endif
  float bend = max(0., transformed.y + 1.5) * .035; transformed.x += bend * (sin(uT * 1.3 + ph) + .35 * sin(uT * 3.1 + ph * 2.)); transformed.z += bend * .6 * cos(uT * 1.1 + ph * 1.3);`); }; return m; };
const leafMat = sway(new THREE.MeshStandardMaterial({ vertexColors: true, map: leafTex, alphaTest: .42, side: THREE.DoubleSide, roughness: .78 })), barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#6a5440', roughness: .95 });
const TREES = {
  rain: { trunk: trunkOf(5, 1.5), trunkMat: barkMat, crown: crownCards([[0, .2, 0, 1.5, .55], [1.7, 0, .4, 1.3, .5], [-1.6, .1, -.3, 1.35, .5], [.4, .1, 1.7, 1.25, .5], [-.5, 0, -1.7, 1.3, .5], [1.1, -.2, -1.2, 1.1, .45], [-1.1, -.15, 1.2, 1.1, .45], [0, .7, 0, 1.2, .5]], 7, 1.5), crownMat: leafMat },   // rain tree: a wide umbrella
  neem: { trunk: trunkOf(9, .8), trunkMat: barkMat, crown: crownCards([[0, 0, 0, 1.6, .9], [.9, .3, .3, 1.2, .9], [-.8, .4, -.4, 1.2, .9], [.2, 1.1, -.2, 1.1, .9], [-.3, -.4, .9, 1.1, .8]], 13, 1.2), crownMat: leafMat },
  palm: { trunk: palmTrunk(), trunkMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), crown: palmFronds(), crownMat: sway(new THREE.MeshStandardMaterial({ vertexColors: true, map: frondTex, alphaTest: .4, roughness: .7, side: THREE.DoubleSide })) } };
const treeKind = (id, street) => { const v = fr(id, 3); return v < (street ? .3 : .16) ? 'palm' : v < .58 ? 'rain' : 'neem'; };
// Street lights and lit windows come on as night falls (f: 0 day .. 1 night).
W.setWet = f => { groundMat.roughness = 1 - .72 * f; groundMat.color.setScalar(1 - .38 * f); walls.forEach((m, s) => { if (s !== 2) { m.roughness = .95 - .45 * f; m.color.setScalar(1 - .22 * f); } }); };   // rain darkens the roads and walls and makes them shine   // rain darkens the roads and makes them shine
W.setNight = f => { W.night = f; walls.forEach((m, s) => { m.emissiveIntensity = Math.min(1, Math.max(0, (f - s * .12) / .5)) * (s === 2 ? 1 : 1.5); });   // the four wall styles light up one after another as dusk falls
   shopMat.emissiveIntensity = f * 1.3; adMat.emissiveIntensity = f * .9; glowMat.opacity = f; glowMat.visible = f > .02; };

// ---------- geometry helpers: everything of one kind in a tile is merged into one mesh
const A = () => ({ position: [], color: [] });
const tri = (o, c, ...v) => { o.position.push(...v); o.color.push(c[0], c[1], c[2], c[0], c[1], c[2], c[0], c[1], c[2]); };
function strip(o, ax, ay, az, bx, by, bz, hw, col, off = 0) { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l, x0 = ax + nx * off, z0 = az + nz * off, x1 = bx + nx * off, z1 = bz + nz * off;
  tri(o, col, x0 - nx * hw, ay, z0 - nz * hw, x1 - nx * hw, by, z1 - nz * hw, x1 + nx * hw, by, z1 + nz * hw); tri(o, col, x0 - nx * hw, ay, z0 - nz * hw, x1 + nx * hw, by, z1 + nz * hw, x0 + nx * hw, ay, z0 + nz * hw); }
// An upright wall from a to b, between heights lo and hi above each end.
function fence(o, ax, ay, az, bx, by, bz, lo, hi, col, off = 0) { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = dz / l * off, nz = -dx / l * off;
  tri(o, col, ax + nx, ay + lo, az + nz, bx + nx, by + lo, bz + nz, bx + nx, by + hi, bz + nz); tri(o, col, ax + nx, ay + lo, az + nz, bx + nx, by + hi, bz + nz, ax + nx, ay + hi, az + nz); }
function disc(o, x, y, z, r, col) { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, b = a + Math.PI / 4; tri(o, col, x, y, z, x + Math.cos(a) * r, y, z + Math.sin(a) * r, x + Math.cos(b) * r, y, z + Math.sin(b) * r); } }
// A ledge along a wall: a concrete band (or a chajja over the windows) standing d out from it, its top and its front face.
function ledge(o, ax, az, bx, bz, nx, nz, y, d, t, col) { const A = [ax, y, az], B = [bx, y, bz], A2 = [ax + nx * d, y, az + nz * d], B2 = [bx + nx * d, y, bz + nz * d], sh = col.map(v => v * .8);
  tri(o, col, ...A, ...B, ...B2); tri(o, col, ...A, ...B2, ...A2); tri(o, sh, ...A2, ...B2, B2[0], y - t, B2[2]); tri(o, sh, ...A2, B2[0], y - t, B2[2], A2[0], y - t, A2[2]); }
const LITE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;   // phones get a lighter city
const TARP = ['#1d5fb4', '#1d5fb4', '#2a6fc9', '#e65100', '#2e7d32', '#c62828', '#f9a825', '#ececec'].map(rgb), JUNK = [[.07, .07, .08], [.07, .07, .08], [.8, .8, .76], [.22, .36, .62], [.55, .42, .28], [.6, .15, .12]];
function box(o, cx, y0, cz, w, h, l, col, yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw), P = (sx, sy, sz) => [cx + sx * w / 2 * c + sz * l / 2 * s, y0 + (sy > 0 ? h : 0), cz - sx * w / 2 * s + sz * l / 2 * c];
  const v = [P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
  for (const [a, b, d, e] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7]]) { tri(o, col, ...v[a], ...v[b], ...v[d]); tri(o, col, ...v[a], ...v[d], ...v[e]); } }
function flat(o, p, off, y, col) { const c = []; for (let i = off; i < p.length; i += 2) c.push(new THREE.Vector2(p[i], p[i + 1])); if (c.length < 3) return;
  for (const t of THREE.ShapeUtils.triangulateShape(c, [])) tri(o, col, c[t[0]].x, y, c[t[0]].y, c[t[1]].x, y, c[t[1]].y, c[t[2]].x, y, c[t[2]].y); }
function mesh(a, mat, cast = false) { if (!a.position.length) return null; const g = new THREE.BufferGeometry();
  if (mat === groundMat) { a.uv = []; for (let i = 0; i < a.position.length; i += 3) a.uv.push(a.position[i] / 12, a.position[i + 2] / 12); }
  for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], k === 'uv' ? 2 : 3)); if (!a.normal) g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m; }

// ---------- buildings
const PAINT = [['#e8dcc0', '#d9c9a8', '#e6c9a0', '#cfd8dc', '#e3b7a0', '#c9d6c0', '#f0e6d2', '#d4b896', '#e7d3d8', '#e0d0b0', '#f2e2b8', '#d8e2c8'],   // newer flats
  ['#d6c7a6', '#c9b993', '#cdbfae', '#b9c2c2', '#d9b9a0', '#c7c0a8', '#bfae96'], ['#eef2f5', '#dfe7ee', '#e9eef0'], ['#b8c4cc', '#c9b29a', '#d8d2c0', '#a9b7b0', '#c4a58c']].map(l => l.map(rgb));
function prepBuildings(M) { M.b.forEach((b, i) => { const n = (b.length - 3) / 2; let area = 0, cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let j = 0; j < n; j++) { const ax = b[3 + j * 2], az = b[4 + j * 2], bx = b[3 + (j + 1) % n * 2], bz = b[4 + (j + 1) % n * 2]; area += ax * bz - bx * az; cx += ax; cz += az; x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); z0 = Math.min(z0, az); z1 = Math.max(z1, az); }
  const S = Math.abs(area / 2), kind = b[1]; cx /= n; cz /= n;
  if (!b[0]) b[0] = kind === 3 ? 3.4 + fr(i) * 3 : kind === 2 ? 5 + fr(i) * 4 : 3.6 + (S > 260 ? 4 + (fr(i) * 5 | 0) : 1 + (fr(i) * 3 | 0)) * 3.1;   // the map had no height: guess by kind and size
  tileAt(cx, cz).b.push({ b, i, n, S, cx, cz, out: area > 0 }); if (b[2]) W.places.push({ x: cx, z: cz, y: b[0], name: b[2], kind: 10 });
  for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) bucket(bldGrid, (gx + 2000) * 4096 + gz + 2000).push(b); }); }
const onMainRoad = (x, z, reach) => { for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) for (const i of mainGrid.get(gkey(x + gx * 30, z + gz * 30, 30)) || []) if ((W.nodes[i][0] - x) ** 2 + (W.nodes[i][2] - z) ** 2 < reach * reach) return true; return false; };
function addBuilding(o, { b, i, n, S, cx, cz, out }) { const h = b[0], kind = b[1];
  const style = kind === 2 ? 3 : kind === 1 ? (h > 12 ? 2 : 0) : kind === 3 || kind === 4 ? 1 : fr(i, 1) < .6 ? 0 : 1, dull = .8 + fr(i, 2) * .2;
  const col = (kind === 4 ? rgb(fr(i, 3) < .5 ? '#f3ead8' : '#f0b060') : PAINT[style][fr(i, 3) * PAINT[style].length | 0]).map(v => v * dull);
  const shop = kind !== 2 && kind !== 4 && h > 3.2 && onMainRoad(cx, cz, 24 + Math.sqrt(S) / 2), g = shop ? Math.min(3.6, h) : 0, row = fr(i, 4) < .5 ? 0 : .5, wall = o.wall[style];
  let u = Math.floor(fr(i, 5) * N) / N, us = Math.floor(fr(i, 6) * 8) / 8;
  const quad = (t, c, pts, nx, nz) => { for (const k of out ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { t.position.push(pts[k][0], pts[k][1], pts[k][2]); t.uv.push(pts[k][3], pts[k][4]); t.normal.push(nx, 0, nz); t.color.push(c[0], c[1], c[2]); } };
  for (let j = 0; j < n; j++) { const ax = b[3 + j * 2], az = b[4 + j * 2], bx = b[3 + (j + 1) % n * 2], bz = b[4 + (j + 1) % n * 2], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (!l) continue;
    const s = out ? 1 : -1, nx = s * dz / l, nz = -s * dx / l, u2 = u + l / 3.2 / N, us2 = us + l / 4 / 8, v = (h - g) / 3.1 / N;
    if (h > g) quad(wall, col, [[ax, g, az, u, 0], [bx, g, bz, u2, 0], [bx, h, bz, u2, v], [ax, h, az, u, v]], nx, nz);
    if (g && l > 1.5) for (let a0 = 0, k = 0; a0 < l - .3; k++) { const piece = Math.min(l - a0, 2.6 + fr(i * 5 + j * 3 + k, 18) * 2.5), c = TARP[fr(i + j * 7 + k * 3, 19) * TARP.length | 0], ux = dx / l, uz = dz / l, top = g + .05 + fr(i + k, 20) * .25, out2 = 1.2 + fr(i * 3 + k, 21) * .6, drop = .45 + fr(j + k * 5, 22) * .3;   // tarps and canopies over the shops
      const p0 = [ax + ux * a0 + nx * .02, top, az + uz * a0 + nz * .02], p1 = [ax + ux * (a0 + piece) + nx * .02, top, az + uz * (a0 + piece) + nz * .02], p2 = [p1[0] + nx * out2, top - drop, p1[2] + nz * out2], p3 = [p0[0] + nx * out2, top - drop, p0[2] + nz * out2];
      tri(o.roof, c, ...p0, ...p1, ...p2); tri(o.roof, c, ...p0, ...p2, ...p3); a0 += piece + (fr(i + k, 23) < .25 ? 1.5 : 0); }
    if (g) { const ua = out ? us2 : us, ub = out ? us : us2; quad(o.shop, [.97, .97, .97], [[ax, 0, az, ua, row], [bx, 0, bz, ub, row], [bx, g, bz, ub, row + .5 * g / 3.6], [ax, g, az, ua, row + .5 * g / 3.6]], nx, nz); }   // so the signs read the right way round
    u = u2; us = us2; }
  const top = col.map(v => v * .5 + .12); flat(o.top, b, 3, h, top);
  if (h > 9 && S > 140) { box(o.roof, cx + 1.6, h, cz, 1.6, 1.5, 1.6, [.1, .1, .11]); box(o.roof, cx - 1.6, h, cz - .8, 3, 2.6, 3.4, col, fr(i, 7) * 3); }
  // procedural roof and wall clutter: a parapet round the roof, more black Sintex tanks, a dish, and window AC units on the walls
  if (h > 5.5 && n <= 14 && kind !== 2) { const pc = col.map(v => v * .86), win = [[.82, .83, .84], [.62, .64, .66]]; let ac = 0;
    for (let j = 0; j < n; j++) { const ax = b[3 + j * 2], az = b[4 + j * 2], bx = b[3 + (j + 1) % n * 2], bz = b[4 + (j + 1) % n * 2], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 1) continue;
      box(o.roof, (ax + bx) / 2, h, (az + bz) / 2, .22, .85, l, pc, Math.atan2(dx, dz));
      const sgn = out ? 1 : -1, nx = sgn * dz / l, nz = -sgn * dx / l;
      if (kind !== 1 && l > 5 && ac < 4) for (let f = 1; f * 3.1 + 1.6 < h - g && ac < 4; f++) if (fr(i * 31 + j * 7 + f, 11) < .22) { const t = .2 + .6 * fr(i + j + f, 12); ac++;
        box(o.roof, ax + dx * t + nx * .32, g + f * 3.1 - 1.2, az + dz * t + nz * .32, .78, .52, .55, win[f & 1], Math.atan2(dx, dz)); }
      if (kind !== 1 && style < 2 && l > 4) for (let f = 1; f * 3.1 + 1.6 < h - g; f++) if (fr(i * 17 + j * 5 + f, 13) < .13) { const t0 = .1 + .5 * fr(i + j * 3 + f, 14), span = Math.min(3.4, l * .45), ux = dx / l, uz = dz / l, y = g + f * 3.1 - .3, ox = ax + dx * t0 + nx * .42, oz = az + dz * t0 + nz * .42;   // washing hung out of the window
        box(o.roof, ox + ux * span / 2, y, oz + uz * span / 2, .025, .025, span, [.25, .25, .25], Math.atan2(dx, dz));
        for (let s = .08, k = 0; s < span - .3; k++) { const q = fr(i * 7 + j * 13 + f * 3 + k, 15), cw = .3 + q * .35, ch = .4 + fr(i + k * 11 + f, 16) * .75, c = CLOTH[fr(i * 3 + k * 7 + j, 17) * CLOTH.length | 0], x0 = ox + ux * s, z0 = oz + uz * s, x1 = x0 + ux * cw, z1 = z0 + uz * cw, sw = (q - .5) * .12;
          tri(o.roof, c, x0, y, z0, x1, y, z1, x1 + nx * sw, y - ch, z1 + nz * sw); tri(o.roof, c, x0, y, z0, x1 + nx * sw, y - ch, z1 + nz * sw, x0 + nx * sw, y - ch, z0 + nz * sw); s += cw + .08 + q * .15; } }
      if (style < 2 && l > 2.5) { const lc = col.map(v => Math.min(1, v * 1.04 + .03)); for (let f = 1; g + f * 3.1 < h - .6; f += LITE ? 2 : 1) ledge(o.roof, ax, az, bx, bz, nx, nz, g + f * 3.1 + .02, .32, .14, lc);   // a band at every floor, as on most Mira Road buildings
        if (kind !== 1 && l > 6 && fr(i * 13 + j, 24) < (LITE ? .2 : .35)) { const span = Math.min(4, l * .42), t = .15 + .5 * fr(i + j, 25), ux = dx / l, uz = dz / l, ex = ax + dx * t, ez = az + dz * t, yaw = Math.atan2(dx, dz), grill = [.16, .17, .18];   // balconies, one stack per wall
          for (let f = 1; g + f * 3.1 < h - .6; f++) { const y = g + f * 3.1 - 3.1 + .05, mx = ex + ux * span / 2, mz = ez + uz * span / 2;
            box(o.roof, mx + nx * .6, y, mz + nz * .6, 1.2, .14, span, lc, yaw); box(o.roof, mx + nx * 1.17, y + .14, mz + nz * 1.17, .07, .5, span, col, yaw); box(o.roof, mx + nx * 1.17, y + .95, mz + nz * 1.17, .05, .05, span, grill, yaw);
            for (let b = 0; b <= span; b += span / Math.max(2, Math.round(span / .55))) box(o.roof, ex + ux * b + nx * 1.17, y + .64, ez + uz * b + nz * 1.17, .03, .32, .03, grill, yaw); } } } }
    if (S > 90) { const extra = 1 + (fr(i, 13) * 3 | 0); for (let k = 0; k < extra; k++) box(o.roof, cx + (fr(i, 14 + k) - .5) * Math.min(8, Math.sqrt(S) * .5), h, cz + (fr(i, 18 + k) - .5) * Math.min(8, Math.sqrt(S) * .5), 1.3, 1.25, 1.3, [.08, .08, .09], fr(i, 20 + k)); }
    if (fr(i, 24) < .18) { box(o.roof, cx + 2.4, h, cz + 2.4, .12, 1.3, .12, [.5, .5, .52]); box(o.roof, cx + 2.4, h + 1.3, cz + 2.4, 1.1, .08, 1.1, [.86, .86, .84], fr(i, 25) * 3); } }
  // a hoarding on the roof, facing the main road: builders, thalis, coaching classes and festival greetings
  if (kind !== 2 && h > 9 && S > 120 && fr(i, 30) < .16 && onMainRoad(cx, cz, 30 + Math.sqrt(S) / 2)) { const nd = W.nodes[nearestNode(cx, cz)]; let dx = nd[0] - cx, dz = nd[2] - cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const off = Math.min(Math.sqrt(S) / 2 - 1.5, 6), px = cx + dx * off, pz = cz + dz * off, y0 = h + 1.4, y1 = y0 + 4.4, wx = -dz * 4.6, wz = dx * 4.6, k = fr(i, 31) * 8 | 0, u0 = (k % 4) / 4, u1 = u0 + .25, v1 = 1 - (k >> 2) / 2, v0 = v1 - .5;
    for (const s of [-1, 1]) box(o.roof, px + wx * .7 * s - dx * .3, h, pz + wz * .7 * s - dz * .3, .2, y1 - h, .2, [.24, .25, .27]); box(o.roof, px - dx * .18, y0 - .1, pz - dz * .18, 9.4, 4.6, .14, [.2, .21, .23], Math.atan2(-dx, -dz));
    const P = [[px - wx, y0, pz - wz, u0, v0], [px + wx, y0, pz + wz, u1, v0], [px + wx, y1, pz + wz, u1, v1], [px - wx, y1, pz - wz, u0, v1]], ord = (dx * (wz) - dz * (wx)) > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const q of ord) { o.ad.position.push(P[q][0], P[q][1], P[q][2]); o.ad.uv.push(P[q][3], P[q][4]); o.ad.normal.push(dx, 0, dz); o.ad.color.push(1, 1, 1); } } }                      // a water tank and the stair room

// ---------- roads, flyovers, rails
// A sagging cable: a cross of two thin ribbons, so it reads from the side and from below.
function wire(o, a, b, sag, col) { const N = 8, r = .022; let p0 = a;
  for (let k = 1; k <= N; k++) { const t = k / N, p1 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], dx = p1[0] - p0[0], dz = p1[2] - p0[2], l = Math.hypot(dx, dz) || 1, ox = -dz / l * r, oz = dx / l * r;
    tri(o, col, p0[0], p0[1] - r, p0[2], p1[0], p1[1] - r, p1[2], p1[0], p1[1] + r, p1[2]); tri(o, col, p0[0], p0[1] - r, p0[2], p1[0], p1[1] + r, p1[2], p0[0], p0[1] + r, p0[2]);
    tri(o, col, p0[0] - ox, p0[1], p0[2] - oz, p1[0] - ox, p1[1], p1[2] - oz, p1[0] + ox, p1[1], p1[2] + oz); tri(o, col, p0[0] - ox, p0[1], p0[2] - oz, p1[0] + ox, p1[1], p1[2] + oz, p0[0] + ox, p0[1], p0[2] + oz); p0 = p1; } }
const POLE = rgb('#8d8a84'), WIRES = [rgb('#151515'), rgb('#222'), rgb('#2b2b2b'), rgb('#3a3025')], CLOTH = ['#c62828', '#f9a825', '#1565c0', '#ad1457', '#f5f5f5', '#2e7d32', '#ff7043', '#6a1b9a', '#00838f', '#fbe9e7'].map(rgb);
const PARK_PAINT = ['#f4f4f4', '#c0c0c0', '#202020', '#8b0000', '#1f3a93', '#e8e0d0', '#5a5a5a', '#b71c1c'];
// Parked scooters and cars where a tile is built: what the player bumps into.
export function parkedAt(x, z, r = .3) { const t = tiles.get(gkey(x, z, TILE)); if (!t || !t.group || !t.park) return null;
  for (const p of t.park) { const dx = x - p[1], dz = z - p[3]; if (p[0] === 'bike') { if (dx * dx + dz * dz < (r + .5) ** 2) return p; continue; }
    const fx = Math.sin(p[4]), fz = Math.cos(p[4]); if (Math.abs(dx * fx + dz * fz) < 2.15 + r && Math.abs(dx * fz - dz * fx) < .92 + r) return p; } return null; }
const ASPHALT = rgb('#39393d'), PATH = rgb('#9d968a'), LINE = rgb('#e6e2d6'), KERB = rgb('#a69f92'), CONCRETE = rgb('#b3aea4'), STEEL = rgb('#3c3f44'), BALLAST = rgb('#6e6558'), RAIL = rgb('#26262a');
function lamp(o, x, y, z, yaw) { box(o.roof, x, y, z, .16, 8, .16, STEEL); const hx = x + Math.sin(yaw) * 1.7, hz = z + Math.cos(yaw) * 1.7; box(o.roof, (x + hx) / 2, y + 7.85, (z + hz) / 2, .1, .1, 1.8, STEEL, yaw);
  const before = o.glow.position.length; box(o.glow, hx, y + 7.7, hz, .5, .14, .7, [1, 1, 1], yaw); for (let k = before; k < o.glow.position.length; k += 3) o.glow.uv.push(.5, .5);
  const r = 11, gy = y + .27; o.glow.position.push(hx - r, gy, hz - r, hx + r, gy, hz - r, hx + r, gy, hz + r, hx - r, gy, hz - r, hx + r, gy, hz + r, hx - r, gy, hz + r); o.glow.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); for (let k = 0; k < 18; k++) o.glow.color.push(1); }
// G: flat things, which take shadows; U: upright things, which also cast them
function addWay(o, { w, foot, p, idx, lift, id, open, bare }) { const n = p.length / 3, col = foot ? PATH : ASPHALT, up = foot ? .3 : .2, G = o.ground, U = o.roof; let run = fr(id) * 9, lit = fr(id, 1) * 40, pil = 13, side = 1, pole = fr(id, 4) * 28, prev = null, wear = fr(id, 8) * 15; const pside = fr(id, 5) < .5 ? 1 : -1;
  for (let i = 0; i < n; i++) { const ax = p[i * 3], ay = p[i * 3 + 1] + up, az = p[i * 3 + 2]; disc(G, ax, ay, az, w / 2, col); if (i + 1 === n) break;
    const bx = p[i * 3 + 3], by = p[i * 3 + 4] + up, bz = p[i * 3 + 5], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (!l) continue; const ux = dx / l, uz = dz / l, yaw = Math.atan2(dx, dz), at = s => [ax + ux * s, ay + (by - ay) * s / l, az + uz * s];
    strip(G, ax, ay, az, bx, by, bz, w / 2, col);
    if (!foot && w >= 8) { for (; run + 3 < l; run += 9) if (run >= 0) strip(G, ...at(run), ...at(run + 3), .08, LINE); run -= l;                                              // dashed centre line
      strip(G, ax, ay + .03, az, bx, by + .03, bz, .06, LINE, w / 2 - .35); strip(G, ax, ay + .03, az, bx, by + .03, bz, .06, LINE, -(w / 2 - .35)); }                     // edge lines
    if (!foot && !lift && w >= 6.5) { const cut = k => W.deg[k] > 2 ? Math.min(l / 2, W.adj[k].reduce((m, e) => Math.max(m, e[1]), w) / 2 + 2.6) : 0, t0 = cut(idx[i]), t1 = l - cut(idx[i + 1]);                         // footpaths, kept clear of junctions
      if (t1 - t0 > 1) { const a = at(t0), b = at(t1); a[1] += .12; b[1] += .12; for (const s of [1, -1]) strip(G, ...a, ...b, .9, KERB, s * (w / 2 + .9)); }
      if (t1 - t0 > 8) for (const s of [1, -1]) for (let d = t0 + 2 + fr(id + i, s > 0 ? 6 : 7) * 12; d < t1 - 4; d += 12 + fr(id, d * 13 | 0) * 22) { const what = fr(id, d * 7 | 0);   // parked on the footpath, Mumbai style
        if (what < .5) { const n = 3 + (fr(id, d * 3 | 0) * 6 | 0); for (let k = 0; k < n && d + k * .8 < t1 - 2; k++) { const e = at(d + k * .8); o.park.push(['bike', e[0] + uz * s * (w / 2 + 1), e[1] + .12, e[2] - ux * s * (w / 2 + 1), yaw + s * .95 + (fr(id, d + k) - .5) * .3, PARK_PAINT[fr(id, k * 5 + d | 0) * 8 | 0]]); } d += n * .8; }
        else if (what > .9 && d > t1 - 20) { const e = at(d), gx = e[0] + uz * s * (w / 2 + 1.1), gz = e[2] - ux * s * (w / 2 + 1.1), gy = e[1] + .12; box(o.roof, gx, gy, gz, .75, 1.05, 1.1, [.13, .42, .22], yaw);   // a municipal bin, and the heap beside it
          for (let k = 0; k < 9; k++) { const a = fr(id, d + k * 3) * 6.28, rr = .5 + fr(id, d * 2 + k) * 1.1, sz = .3 + fr(id, d + k * 7) * .35; box(o.roof, gx + Math.cos(a) * rr + ux * 1.2, gy, gz + Math.sin(a) * rr + uz * 1.2, sz, sz * .8, sz * 1.1, JUNK[k % JUNK.length], a); } d += 3; }
        else if (what < .72) { const e = at(d + 2.2); o.park.push(['car', e[0] + uz * s * (w / 2 + .25), e[1] + .06, e[2] - ux * s * (w / 2 + .25), yaw + (fr(id, d * 5 | 0) < .5 ? Math.PI : 0), PARK_PAINT[fr(id, d * 11 | 0) * 8 | 0], s]); d += 4.6; } }   // cars half up on the kerb
      if (w >= 8 && t1 - t0 > 9) for (const [k, c] of [[idx[i], t0 + .5], [idx[i + 1], t1 - 3.5]]) if (W.deg[k] > 2) { const a = at(c), b = at(c + 3); for (let s = -w / 2 + .8; s < w / 2 - .5; s += 1.1) strip(G, a[0], a[1] + .04, a[2], b[0], b[1] + .04, b[2], .28, LINE, s); } }   // zebra crossings
    if (lift) { const rail = foot ? 1.1 : .85; strip(U, ax, ay - .6, az, bx, by - .6, bz, w / 2, CONCRETE); for (const s of [1, -1]) if (s !== open && !bare) fence(U, ax, ay, az, bx, by, bz, -1, rail, CONCRETE, s * w / 2);                                       // deck sides and parapets
      for (; pil < l; pil += 26) { const q = at(pil); if (!bare && q[1] > 3.4 && pillarOk(q[0], q[2])) box(U, q[0], 0, q[2], foot ? .5 : 1.5, q[1] - 1, foot ? .5 : 1.5, CONCRETE, yaw); } pil -= l; }
    if (!foot && w >= 5) { if (w >= 7) for (const s of [1, -1]) strip(G, ax, ay + .012, az, bx, by + .012, bz, .55, [ASPHALT[0] * .82, ASPHALT[1] * .82, ASPHALT[2] * .84], s * w * .25);   // the wheel tracks, darker
      for (; wear < l; wear += 12 + fr(id, wear * 3 | 0) * 22) { const q = at(wear), r = fr(id, wear * 7 | 0), lat = (fr(id, wear * 11 | 0) - .5) * (w - 2), off = Math.abs(lat) < .6 ? lat + (lat < 0 ? -.8 : .8) : lat, px = q[0] + uz * off, pz = q[2] - ux * off;
        if (r < .3) { disc(G, px, q[1] + .02, pz, .38, [.16, .16, .17]); disc(G, px, q[1] + .025, pz, .3, [.24, .23, .22]); }   // a manhole cover
        else if (r < .75) { const pl = 1.5 + fr(id, wear | 0) * 3.5, e = at(Math.min(l, wear + pl)), sh = r < .55 ? .78 : 1.22; strip(G, q[0], q[1] + .016, q[2], e[0], e[1] + .016, e[2], .5 + fr(id, wear * 5 | 0) * .9, ASPHALT.map(v => v * sh), off); } } wear -= l; }   // repair patches, new (dark) and old (grey)
    if (!foot && !lift && w >= 6.5 && w < 18) { for (; pole < l; pole += 27 + fr(id, pole | 0) * 8) { const q = at(pole), off = w / 2 + 1.55, px = q[0] + uz * pside * off, pz = q[2] - ux * pside * off, py = q[1] - up;   // electricity and cable poles, and the tangle between them
        box(U, px, py, pz, .2, 8.6, .2, POLE, yaw); box(U, px, py + 8.05, pz, .1, .1, 1.5, POLE, yaw); if (fr(id, pole * 3 | 0) < .18) box(U, px - uz * pside * .3, py + 5.2, pz + ux * pside * .3, .55, .8, .4, [.36, .38, .37], yaw);
        const top = [px, py + 7.7, pz]; if (prev && Math.hypot(prev[0] - px, prev[2] - pz) < 45) for (let k = 0; k < 4; k++) wire(U, [prev[0] + ux * (k - 1.5) * .4, prev[1] + k * .2, prev[2] + uz * (k - 1.5) * .4], [px + ux * (k - 1.5) * .4, py + 7.7 + k * .2, pz + uz * (k - 1.5) * .4], .45 + k * .3 + fr(id, k + pole | 0) * .4, WIRES[k]);
        if (fr(id, pole * 5 | 0) < .4) wire(U, top, [px + uz * pside * 7.5, py + 5.2 + fr(id, pole | 0) * 2, pz - ux * pside * 7.5], .35, WIRES[0]);   // a line down to the building
        if (fr(id, pole * 7 | 0) < .3) wire(U, top, [px - uz * pside * (w + 3.1), py + 7.2, pz + ux * pside * (w + 3.1)], .9, WIRES[1]);   // and one across the road
        prev = [px, py + 7.7, pz]; } pole -= l; }
    if (!foot && w >= 8) { for (; lit < l; lit += 40) { const q = at(lit); side = -side; lamp(o, q[0] + uz * side * (w / 2 + .5), q[1] - up, q[2] - ux * side * (w / 2 + .5), yaw - side * Math.PI / 2); } lit -= l; } } }
function addRail(o, r, id) { const metro = r[0], y = r[1], G = o.ground, U = o.roof; let mast = fr(id, 2) * 50;
  for (let i = 2; i + 3 < r.length; i += 2) { const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (!l) continue; const yaw = Math.atan2(dx, dz);
    if (metro) { strip(G, ax, y, az, bx, y, bz, 2.3, CONCRETE); strip(U, ax, y - 1.7, az, bx, y - 1.7, bz, 2.3, CONCRETE); for (const s of [1, -1]) fence(U, ax, y, az, bx, y, bz, -1.7, .7, CONCRETE, s * 2.3); }                        // the viaduct's trough
    else strip(G, ax, .16, az, bx, .16, bz, 1.7, BALLAST);
    for (const s of [.84, -.84]) strip(G, ax, y + .36, az, bx, y + .36, bz, .07, RAIL, s);
    for (; mast < l; mast += metro ? 30 : 55) { const x = ax + dx * mast / l, z = az + dz * mast / l;
      if (metro) { if (pillarOk(x, z)) { box(U, x, 0, z, 1.8, y - 1.7, 1.8, CONCRETE, yaw); box(U, x, y - 2.9, z, 5, 1.2, 2, CONCRETE, yaw); } }
      else { box(U, x + dz / l * 2.6, 0, z - dx / l * 2.6, .2, 6.8, .2, STEEL); box(U, x + dz / l * 1.2, 6.2, z - dx / l * 1.2, 3, .14, .14, STEEL, yaw); } } mast -= l;
    if (!metro) strip(G, ax, 5.7, az, bx, 5.7, bz, .03, RAIL); } }                                                                                                                    // the overhead wire
function addPlatform(o, p) { const y = p[0], n = (p.length - 1) / 2; flat(o.ground, p, 1, y, CONCRETE); for (let j = 0; j < n; j++) { const a = 1 + j * 2, b = 1 + (j + 1) % n * 2; fence(o.roof, p[a], y, p[a + 1], p[b], y, p[b + 1], -1.1, 0, KERB); } }

// ---------- tiles
// A bus stop: a small shelter with a bench, facing the nearest road.
function addStop(o, [x, z]) { const n = W.nodes[nearestNode(x, z)], yaw = Math.atan2(n[0] - x, n[2] - z), U = o.roof, c = Math.cos(yaw), s = Math.sin(yaw);
  for (const k of [-1.6, 1.6]) box(U, x + c * k, 0, z - s * k, .1, 2.4, .1, STEEL); box(U, x, 2.4, z, 3.8, .12, 1.6, rgb('#c0392b'), yaw); box(U, x - s * .5, .45, z - c * .5, 3, .08, .45, STEEL, yaw); box(U, x - s * .75, 0, z - c * .75, 3.4, 2.3, .06, rgb('#dfe6ea'), yaw); }

// ---------- the real ground: a satellite photo for each tile (Esri World Imagery), fetched as you come near and laid on the ground and the roofs.
// Without it (offline, or the address ends in #plain) the game runs on plain colours.
const ZOOM = 18, PX = 1024, SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + ZOOM + '/', planeGeo = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);
export const photo = { on: location.hash !== '#plain', got: false, loading: 0, first: null };
function loadPhoto(t) { t.sat = 'wait'; photo.loading++; const x0 = t.cx - TILE / 2, z0 = t.cz - TILE / 2, n = 2 ** ZOOM, k = PX / TILE, jobs = []; let ok = 0;
  const tx = x => Math.floor((x / KX + LON0 + 180) / 360 * n), ty = z => Math.floor((1 - Math.asinh(Math.tan((LAT0 - z / KZ) * Math.PI / 180)) / Math.PI) / 2 * n);   // which web-map picture covers a point
  const X = i => (i / n * 360 - 180 - LON0) * KX, Z = j => -(Math.atan(Math.sinh(Math.PI * (1 - 2 * j / n))) * 180 / Math.PI - LAT0) * KZ;                              // and where that picture's corner is, in metres
  const c = document.createElement('canvas'); c.width = c.height = PX; const g = c.getContext('2d', { willReadFrequently: true });
  for (let i = tx(x0); i <= tx(x0 + TILE); i++) for (let j = ty(z0); j <= ty(z0 + TILE); j++) jobs.push(new Promise(done => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onerror = done;
    im.onload = () => { g.drawImage(im, (X(i) - x0) * k, (Z(j) - z0) * k, (X(i + 1) - X(i)) * k + .6, (Z(j + 1) - Z(j)) * k + .6); ok++; done(); }; im.src = SAT + j + '/' + i; }));
  Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 12000))]).then(() => { photo.loading--;
    if (ok < jobs.length * .7) { t.sat = 'none'; if (!photo.got) photo.on = false; return; }                                                                               // offline or blocked: plain colours
    if (!t.green) { t.green = []; const d = g.getImageData(0, 0, PX, PX).data;                                                                                         // a tree wherever the photo shows dark green
      for (let s = 0, id = t.cx * 7 + t.cz * 13; s < 1500 && t.green.length < 260; s++) { const x = x0 + fr(++id) * TILE, z = z0 + fr(id, 1) * TILE, p = (((z - z0) * k | 0) * PX + ((x - x0) * k | 0)) * 4, r = d[p], gr = d[p + 1], bl = d[p + 2];
        if (gr > r + 8 && gr > bl + 12 && gr < 135 && !inside(x, z) && !roadAt(x, z, 1.5)) t.green.push([x, z, .55 + fr(id, 2) * .7, false, id, [r, gr, bl]]); } }
    t.tex = new THREE.CanvasTexture(c); t.tex.colorSpace = THREE.SRGBColorSpace; t.tex.anisotropy = 8; t.mat = new THREE.MeshStandardMaterial({ map: t.tex, roughness: 1, side: THREE.DoubleSide }); t.sat = 'ok';
    if (!photo.got) { photo.got = true; photo.first?.(); } }); }

function buildTile(t) { const o = { top: A(), wall: [0, 1, 2, 3].map(() => ({ position: [], normal: [], color: [], uv: [] })), shop: { position: [], normal: [], color: [], uv: [] }, ad: { position: [], normal: [], color: [], uv: [] }, roof: A(), ground: A(), glow: { position: [], uv: [], color: [] }, park: [] };
  t.b.forEach(b => addBuilding(o, b)); t.ways.forEach(w => addWay(o, w)); t.rails.forEach(([r, id]) => addRail(o, r, id)); t.plats.forEach(p => addPlatform(o, p)); t.stops.forEach(s => addStop(o, s));
  const g = t.group = new THREE.Group(), add = m => m && g.add(m);
  o.wall.forEach((a, s) => add(mesh(a, walls[s], true))); add(mesh(o.shop, shopMat, true)); add(mesh(o.ad, adMat)); add(mesh(o.roof, roofMat, true)); add(mesh(o.ground, groundMat));
  if (t.mat) { const x0 = t.cx - TILE / 2, z0 = t.cz - TILE / 2; o.top.uv = []; for (let i = 0; i < o.top.position.length; i += 3) o.top.uv.push((o.top.position[i] - x0) / TILE, 1 - (o.top.position[i + 2] - z0) / TILE);   // the photo on the roofs too
    const gm = new THREE.Mesh(planeGeo, t.mat); gm.position.set(t.cx, .13, t.cz); gm.receiveShadow = true; g.add(gm); }
  // Parked vehicles: there are about a thousand a tile, so only those within PARK_NEAR m of you are the real model; the rest are three boxes each. parkLOD() swaps them as you move.
  t.park = o.park; t.lod = []; for (const k of ['bike', 'car']) { const L = o.park.filter(p => p[0] === k), M = MODELS[k === 'car' ? 'suv' : k] && Math.random() < .5 && k === 'car' ? MODELS.suv : MODELS[k]; if (!L.length || !M?.body) continue;
    const n = L.length, cap = Math.min(n, 120), far = new THREE.InstancedMesh(proxy(k), parkMat, n), body = new THREE.InstancedMesh(M.body, parkMat, cap), rest = M.rest ? new THREE.InstancedMesh(M.rest, parkMat, cap) : null, d = new THREE.Object3D(), c = new THREE.Color(), mats = new Float32Array(n * 16), cols = new Float32Array(n * 3);
    L.forEach((p, i) => { d.position.set(p[1], p[2], p[3]); d.rotation.set(0, p[4], k === 'car' ? -p[6] * .07 : .12 * (i % 2 ? 1 : -1), 'YXZ'); d.updateMatrix(); d.matrix.toArray(mats, i * 16); c.set(p[5]).toArray(cols, i * 3); far.setMatrixAt(i, d.matrix); far.setColorAt(i, c); });
    body.setColorAt(0, c); far.computeBoundingSphere(); body.boundingSphere = far.boundingSphere; body.count = 0; body.castShadow = true; body.receiveShadow = true; add(far); add(body);
    if (rest) { rest.instanceMatrix = body.instanceMatrix; rest.boundingSphere = far.boundingSphere; rest.count = 0; rest.castShadow = true; add(rest); }
    t.lod.push({ L, n, cap, far, body, rest, mats, cols, near: 0 }); } lodAt = null;
  add(mesh(o.top, t.mat || roofMat, true)); const trees = t.mat ? t.trees.concat(t.green) : t.trees;
  const glow = mesh(o.glow, glowMat); if (glow) { glow.receiveShadow = false; glow.renderOrder = 2; g.add(glow); }
  if (trees.length) { const by = { rain: [], neem: [], palm: [] }; for (const t of trees) by[t[3] ? 'neem' : treeKind(t[4], !t[5])].push(t);
    for (const k in by) { const L = by[k]; if (!L.length) continue; const T = TREES[k], palm = k === 'palm', trunk = new THREE.InstancedMesh(T.trunk, T.trunkMat, L.length), crown = new THREE.InstancedMesh(T.crown, T.crownMat, L.length), d = new THREE.Object3D(), c = new THREE.Color();
      L.forEach(([x, z, s, bush, id, rgb8], i) => { const lean = .006 * 64 * s; d.rotation.set(0, id, 0);
        if (palm) { d.scale.setScalar(s); d.position.set(x, 0, z); } else { d.scale.set(k === 'rain' ? s * 1.3 : s, s, k === 'rain' ? s * 1.3 : s); if (bush) d.scale.setScalar(.01); d.position.set(x, 1.5 * s, z); } d.updateMatrix(); trunk.setMatrixAt(i, d.matrix);
        if (palm) { d.scale.setScalar(s); d.position.set(x + Math.cos(id) * lean, 8 * s, z - Math.sin(id) * lean); } else { d.scale.set(s, bush ? s * .55 : s, s); d.position.set(x, bush ? 1.1 * s : (k === 'rain' ? 4.4 : 4.3) * s, z); }
        d.updateMatrix(); crown.setMatrixAt(i, d.matrix);
        crown.setColorAt(i, rgb8 && !palm ? c.setRGB(rgb8[0] / 255, rgb8[1] / 255, rgb8[2] / 255, THREE.SRGBColorSpace).multiplyScalar(1.3) : c.setHSL((palm ? .2 : .25) + fr(id) * .08, bush ? .32 : palm ? .5 : .45, (bush ? .2 : palm ? .3 : .26) + fr(id, 1) * .12)); });
      trunk.castShadow = crown.castShadow = true; crown.receiveShadow = true; g.add(trunk, crown); } }
  return g; }
const PARK_NEAR = 60, proxies = {}; let lodAt = null;
function proxy(k) { if (proxies[k]) return proxies[k]; const o = { position: [], color: [] }, W8 = [1, 1, 1], DARK = [.12, .12, .13];   // ponytail: boxes, not a simplified model; nobody can tell at 60 m
  if (k === 'bike') { box(o, 0, 0, 0, .14, .5, 1.75, DARK); box(o, 0, .35, -.3, .4, .45, 1, W8); box(o, 0, .35, .6, .42, .75, .14, W8); }
  else { box(o, 0, .28, 0, 1.75, .62, 4.2, W8); box(o, 0, .9, -.2, 1.55, .55, 2.2, DARK); box(o, 0, 0, 0, 1.6, .3, 3.2, DARK); }
  return proxies[k] = mesh(o, parkMat).geometry; }
// Moves each parked vehicle between its tile's detailed mesh (near you) and its box mesh (everything else). Cheap: it only copies ready-made numbers, and only after you have moved 5 m.
function parkLOD(x, z) { if (lodAt && (lodAt[0] - x) ** 2 + (lodAt[1] - z) ** 2 < 25) return; lodAt = [x, z];
  for (const t of tiles.values()) { if (!t.group || !t.lod) continue; const out = Math.abs(t.cx - x) > TILE / 2 + PARK_NEAR || Math.abs(t.cz - z) > TILE / 2 + PARK_NEAR;
    for (const e of t.lod) { if (out && !e.near) continue; const fm = e.far.instanceMatrix.array, fc = e.far.instanceColor.array, bm = e.body.instanceMatrix.array, bc = e.body.instanceColor.array; let a = 0, b = 0;
      e.L.forEach((p, i) => { const near = !out && b < e.cap && (p[1] - x) ** 2 + (p[3] - z) ** 2 < PARK_NEAR ** 2, m = e.mats.subarray(i * 16, i * 16 + 16), c = e.cols.subarray(i * 3, i * 3 + 3); if (near) { bm.set(m, b * 16); bc.set(c, b++ * 3); } else { fm.set(m, a * 16); fc.set(c, a++ * 3); } });
      e.near = b; e.far.count = a; e.body.count = b; if (e.rest) e.rest.count = b; for (const m of [e.far, e.body]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } } } }
// Call every frame: builds at most one missing tile near (x, z) and drops far ones. Returns how many are still to build.
export function updateTiles(scene, x, z, reach = VIEW) { let todo = 0, best = null, bd = 1e18, need = null, nd = 1e18;
  if (photo.on) for (let a = -reach; a <= reach; a += TILE) for (let b = -reach; b <= reach; b += TILE) tileAt(x + a, z + b);   // the photo covers open ground too, so every tile near you exists
  for (const t of tiles.values()) { const d = Math.hypot(t.cx - x, t.cz - z);
    if (!t.group && d < reach) { todo++; if (photo.on && !t.sat) { if (d < nd) { nd = d; need = t; } } else if (t.sat !== 'wait' && d < bd) { bd = d; best = t; } }
    else if (t.group && d > reach + 400) { t.group.traverse(m => m.geometry?.dispose()); scene.remove(t.group); t.group = null; t.mat?.dispose(); t.tex?.dispose(); t.mat = t.tex = null; t.sat = undefined; } }
  if (need && photo.loading < 4) loadPhoto(need);
  if (best) scene.add(buildTile(best)); parkLOD(x, z); return todo; }

// ---------- the water shader: the creek, the sea and the lakes move. Four Gerstner-like sine trains bend the normal (so the HDR sky and sun glint off it),
// the colour deepens in the troughs, and foam-ish flecks ride the crests. W.water.value is the clock.
W.water = { value: 0 };
function waterMat() { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .07, metalness: .12, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = sh => { sh.uniforms.uT = W.water;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWP; uniform float uT;
vec3 waves(vec2 p, float t) { vec3 r = vec3(0.);   // xy: slope, z: height
  vec2 d[4]; d[0] = normalize(vec2(1., .3)); d[1] = normalize(vec2(-.4, 1.)); d[2] = normalize(vec2(.7, -.8)); d[3] = normalize(vec2(-.9, -.2));
  vec4 f = vec4(.35, .55, 1.3, 2.7), a = vec4(.12, .07, .03, .012), s = vec4(1.1, 1.6, 2.3, 3.1);
  for (int i = 0; i < 4; i++) { float ph = dot(d[i], p) * f[i] + t * s[i]; r.xy += d[i] * f[i] * a[i] * cos(ph); r.z += a[i] * sin(ph); }
  return r; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec3 wv = waves(vWP.xz, uT); float patchy = smoothstep(.2, .9, sin(vWP.x * .043 + uT * .21) * sin(vWP.z * .051 - uT * .17) * .5 + sin((vWP.x + vWP.z) * .019) * .5 + .3); float crest = patchy * smoothstep(.17, .23, wv.z + .03 * sin(vWP.x * 1.37 + vWP.z * .61 + uT * 2.3));
  float deep = .5 + .5 * sin(vWP.x * .0061 + 1.3) * sin(vWP.z * .0047 + .7); diffuseColor.rgb *= mix(vec3(1.), vec3(.62, .78, .8), deep);   // murky creek water, deeper in places
  diffuseColor.rgb = mix(diffuseColor.rgb * .62, diffuseColor.rgb * 1.15 + vec3(.02, .05, .05), smoothstep(-.18, .18, wv.z)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .84, .84), crest * .16);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(normal + (viewMatrix * vec4(-wv.x, 0., -wv.y, 0.)).xyz);`); }; return m; }

// ---------- land, water, parks (one mesh each for the whole city) and where the trees go
const LAND = [0, '#6f9a55', '#4f7a42', '#4e6b45', '#cdbf99', '#aab4b0', '#8e9a5c'].map(c => c && rgb(c)), LAND_Y = [.11, .08, .08, .05, .02, .08, .03];
function buildAreas(scene, M) { const land = A(), water = A(), WATER = rgb('#3d6978'); let id = 0;
  for (const a of M.area) { const k = a[0]; flat(k ? land : water, a, 1, LAND_Y[k], k ? LAND[k] : WATER);
    if (k < 1 || k > 3) continue; let S = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;                                             // trees in parks and woods, bushes in the mangroves
    for (let i = 1, j = a.length - 2; i < a.length; j = i, i += 2) { S += a[j] * a[i + 1] - a[i] * a[j + 1]; x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 1]); z1 = Math.max(z1, a[i + 1]); }
    S = Math.abs(S / 2); for (let want = Math.min(k === 1 ? 40 : k === 2 ? 600 : 250, S / (k === 1 ? 260 : k === 2 ? 380 : 700)), tries = want * 4; want > 0 && tries > 0; tries--) { const x = x0 + fr(++id) * (x1 - x0), z = z0 + fr(id, 1) * (z1 - z0);
      if (pip(a, 1, x, z) && !inside(x, z)) { tileAt(x, z).trees.push([x, z, .7 + fr(id, 2) * .8, k === 3, id]); want--; } } }
  for (const [w, ...p] of M.ww) for (let i = 0; i + 3 < p.length; i += 2) strip(water, p[i], .11, p[i + 1], p[i + 2], .11, p[i + 3], w / 2, WATER);
  W.nodes.forEach(([x, y, z], i) => { if (!W.adj[i].length || y > .5 || fr(i, 9) > .09) return; const [b, w] = W.adj[i][0], dx = W.nodes[b][0] - x, dz = W.nodes[b][2] - z, l = Math.hypot(dx, dz) || 1, tx = x + dz / l * (w / 2 + 2.4), tz = z - dx / l * (w / 2 + 2.4);
    if (!inside(tx, tz)) tileAt(tx, tz).trees.push([tx, tz, .7 + fr(i, 2) * .6, false, i]); });                                    // street trees
  const lm = mesh(land, groundMat), wm = mesh(water, waterMat());
  const base = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: '#948d7c', roughness: 1 })); base.rotation.x = -Math.PI / 2; base.receiveShadow = true;
  scene.add(base, lm, wm); photo.first = () => { for (const m of [base, lm]) m.position.y -= .5; if (wm) wm.position.y += .06; }; }   // the water stays on top of the photo, so its shader shows   // once the photo is in, the painted land sinks out of its way

// ---------- the address line: "road · neighbourhood, suburb"
let railX = null;
export function address(x, z) {
  if (!railX) { railX = new Map(); for (const r of W.M.rail) if (!r[0]) for (let i = 2; i < r.length; i += 2) bucket(railX, Math.round(r[i + 1] / 200)).push(r[i]); for (const [k, v] of railX) railX.set(k, v.reduce((a, b) => a + b) / v.length); }
  let k = Math.round(z / 200); while (!railX.has(k) && k < 40) k++; const west = x < (railX.get(k) ?? -1e9), lat = LAT0 - z / KZ;
  let hood = null, hd = 450, town = null, td = 900;
  for (const [lx, lz, name, rank] of W.M.loc) { const d = Math.hypot(lx - x, lz - z); if (rank && d < hd) { hd = d; hood = name; } if (!rank && d < td && !/Bhayand|^Mira$/.test(name)) { td = d; town = name; } }
  town = town || (lat < 19.258 ? (west ? 'Dahisar West' : 'Dahisar East') : lat > 19.2925 ? (west ? 'Bhayandar West' : 'Bhayandar East') : west ? 'Mira Road West' : 'Mira Road East');
  return [W.names[nearestNode(x, z, true)], hood && hood !== town ? hood + ', ' + town : town].filter(Boolean).join(' · '); }

export async function load(scene, say) {
  await say('Downloading the map…'); const M = W.M = await (await fetch('map.json')).json();
  await say('Laying out the roads…'); buildGraph(M);
  M.rail.forEach((r, id) => tileAt(r[2 + (r.length - 2 >> 2) * 2], r[3 + (r.length - 2 >> 2) * 2]).rails.push([r, id])); M.plat.forEach(p => tileAt(p[1], p[2]).plats.push(p)); M.bus.forEach(s => tileAt(s[0], s[1]).stops.push(s));
  for (const r of M.rail) if (!r[0]) for (let i = 2; i + 3 < r.length; i += 2) addSeg(r[i], r[i + 1], r[i + 2], r[i + 3], 2.2);
  await say('Placing ' + M.b.length.toLocaleString() + ' buildings…'); prepBuildings(M);
  for (const [x, z, kind, name] of M.poi) W.places.push({ x, z, y: 6, name, kind });
  await say('Water, parks and trees…'); buildAreas(scene, M);
}
