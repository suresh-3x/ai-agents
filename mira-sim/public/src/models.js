// Small models put together from boxes and wheels. They face +z and sit on y = 0.
// White parts take the colour given to each copy (a car's paint, a person's shirt).
import * as THREE from './three.js';

// part: ['box', width, height, length, x, y (bottom), z, colour, taperX, taperZ]  or  ['wheel', width, radius, 0, x, y (centre), z]
//   or  ['prof', width, [[z, y], ...] (the outline seen from the side), 0, 0, 0, 0, colour]
function build(parts) { const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [shape, w, h, l, x, y, z, colour = '#141414', tx = 1, tz = 1] of parts) {
    const prof = shape === 'prof';
    let g = prof ? new THREE.ExtrudeGeometry(new THREE.Shape(h.map(p => new THREE.Vector2(p[0], p[1]))), { depth: w - .12, bevelEnabled: true, bevelThickness: .06, bevelSize: .05, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(w / 2 - .06, 0, 0) : shape === 'wheel' ? new THREE.CylinderGeometry(h, h, w, 10).rotateZ(Math.PI / 2) : new THREE.BoxGeometry(w, h, l);
    if (tx !== 1 || tz !== 1) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * tx, p.getY(i), p.getZ(i) * tz); g.computeVertexNormals(); }
    if (g.index) g = g.toNonIndexed(); g.translate(x, prof || shape === 'wheel' ? y : y + h / 2, z); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    c.set(colour); for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; }
const GLASS = '#1d2a33', HEAD = '#fff3c4', TAIL = '#ff2a1a', SKIN = '#9c6b4a';
const wheels = (r, w, x, zs) => zs.flatMap(z => [['wheel', w, r, 0, x, r, z], ['wheel', w, r, 0, -x, r, z]]);
const lamps = (x, y, zf, zb, w = .32) => build([['box', w, .14, .08, x, y, zf, HEAD], ['box', w, .14, .08, -x, y, zf, HEAD], ['box', w, .14, .08, x, y, zb, TAIL], ['box', w, .14, .08, -x, y, zb, TAIL]]);

export const MODELS = {
  car: { body: build([['prof', 1.72, [[-2.0, .32], [2.0, .32], [2.05, .6], [1.9, .84], [.95, .97], [-1.85, 1.0], [-2.05, .75]], 0, 0, 0, 0, '#fff'], ['prof', 1.5, [[-1.6, .98], [.95, .98], [.3, 1.44], [-1.15, 1.46]], 0, 0, 0, 0, GLASS], ['box', 1.3, .06, 1.42, 0, 1.47, -.43, '#fff'],
    ['box', 1.5, .5, .06, 0, .96, -.43, '#fff'], ['box', 1.76, .14, .16, 0, .3, 2.02, '#222'], ['box', 1.76, .14, .16, 0, .3, -2.02, '#222'], ...wheels(.32, .22, .78, [1.3, -1.3])]), lamps: lamps(.6, .62, 2.06, -2.06) },
  // black body, yellow hood, open sides you can see the seats through
  auto: { body: build([['prof', 1.3, [[-1.25, .3], [.95, .3], [1.42, .42], [1.5, .68], [1.05, .86], [-1.25, .86]], 0, 0, 0, 0, '#151515'], ['prof', 1.32, [[-1.32, 1.42], [-1.1, 1.7], [.55, 1.74], [.95, 1.58], [.9, 1.5], [-1.2, 1.36]], 0, 0, 0, 0, '#f2c21a'],
    ['box', 1.26, .6, .08, 0, .86, -1.22, '#f2c21a'], ['box', 1.3, .08, 2.1, 0, .76, -.2, '#2e9e4f'], ['box', 1.1, .64, .05, 0, .9, .84, GLASS], ['box', .07, .66, .07, .6, .86, .84, '#151515'], ['box', .07, .66, .07, -.6, .86, .84, '#151515'],
    ['box', 1.1, .34, .5, 0, .86, -.85, '#4a3428'], ['box', .5, .3, .4, 0, .86, .15, '#4a3428'], ['wheel', .14, .26, 0, 0, .26, 1.15], ...wheels(.26, .16, .58, [-.8])]), lamps: build([['box', .2, .16, .08, 0, .62, 1.52, HEAD], ['box', .16, .12, .08, .5, .5, -1.27, TAIL], ['box', .16, .12, .08, -.5, .5, -1.27, TAIL]]) },
  bike: { body: build([['box', .3, .34, 1.25, 0, .32, 0, '#fff'], ['box', .34, .1, .7, 0, .72, -.25, '#1a1a1a'], ['box', .1, .55, .1, 0, .5, .58, '#333'], ['box', .62, .06, .06, 0, 1.02, .55, '#333'], ['wheel', .12, .29, 0, 0, .29, .66], ['wheel', .12, .29, 0, 0, .29, -.62],
    ['box', .2, .5, .5, .13, .45, -.1, '#2b2f3a'], ['box', .2, .5, .5, -.13, .45, -.1, '#2b2f3a'], ['box', .42, .55, .26, 0, .9, -.22, '#3d5a80'], ['box', .1, .1, .5, .24, 1.12, .1, '#3d5a80'], ['box', .1, .1, .5, -.24, 1.12, .1, '#3d5a80'], ['box', .25, .25, .27, 0, 1.47, -.2, '#20242b']]),
    lamps: build([['box', .16, .14, .08, 0, .9, .64, HEAD], ['box', .14, .1, .08, 0, .62, -.66, TAIL]]) },
  bus: { body: build([['box', 2.5, 1.15, 10.8, 0, .45, 0, '#c9271d'], ['box', 2.52, .95, 10.4, 0, 1.6, 0, GLASS], ['box', 2.5, .35, 10.8, 0, 2.55, 0, '#f1ece0'], ['box', 2.3, .9, .08, 0, 1.55, 5.38, GLASS], ...wheels(.5, .3, 1.12, [3.6, -3.2])]), lamps: lamps(.9, .8, 5.42, -5.42, .4) },
  truck: { body: build([['box', 2.2, 1.6, 1.9, 0, .6, 2.5, '#e2a23a', .94, .9], ['box', 2.0, .6, .06, 0, 1.45, 3.42, GLASS], ['box', 2.3, 2.1, 5, 0, .8, -1.1, '#fff'], ['box', 2.0, .3, 6.6, 0, .5, -.3, '#222'], ...wheels(.48, .3, 1.02, [2.4, -1.4, -2.6])]), lamps: lamps(.8, .85, 3.47, -3.62, .36) },
  // body: the shirt, which takes each person's colour; rest: legs, arms, head and hair, which don't
  person: { body: build([['box', .42, .6, .24, 0, .82, 0, '#fff']]), rest: build([['box', .15, .82, .2, .1, 0, 0, '#2b2f3a'], ['box', .15, .82, .2, -.1, 0, 0, '#2b2f3a'], ['box', .1, .56, .14, .27, .84, 0, SKIN], ['box', .1, .56, .14, -.27, .84, 0, SKIN], ['box', .22, .24, .22, 0, 1.44, 0, SKIN], ['box', .23, .08, .23, 0, 1.66, 0, '#15110f']]) },
  coach: { body: build([['box', 3.3, 2.9, 20.6, 0, .95, 0, '#eae6da'], ['box', 3.34, .5, 20.6, 0, 1.45, 0, '#5b3a8c'], ['box', 3.34, .85, 19.2, 0, 2.35, 0, GLASS], ['box', 3.3, .28, 20.6, 0, 3.85, 0, '#8d8a84'], ['box', 2.7, .7, 19, 0, .25, 0, '#222']]),
    lamps: build([['box', 3.4, .62, 18.8, 0, 2.47, 0, '#ffd9a0'], ['box', .5, .3, .1, .9, 1.25, 10.33, '#ffffff'], ['box', .5, .3, .1, -.9, 1.25, 10.33, '#ffffff'], ['box', .5, .3, .1, .9, 1.25, -10.33, '#ff3b2a'], ['box', .5, .3, .1, -.9, 1.25, -10.33, '#ff3b2a']]) },
  metro: { body: build([['box', 3.1, 2.9, 21.6, 0, .9, 0, '#dfe3e6'], ['box', 3.14, .3, 21.6, 0, 1.3, 0, '#00a0a0'], ['box', 3.14, 1.0, 20.2, 0, 2.2, 0, GLASS], ['box', 3.0, .3, 21.6, 0, 3.8, 0, '#9aa0a4'], ['box', 2.6, .65, 20, 0, .25, 0, '#222']]),
    lamps: build([['box', 3.2, .72, 19.8, 0, 2.34, 0, '#dcecff'], ['box', 3.18, .08, 21.4, 0, 1.6, 0, '#00e0d0'], ['box', .45, .28, .1, .85, 1.3, 10.83, '#ffffff'], ['box', .45, .28, .1, -.85, 1.3, 10.83, '#ffffff']]) },
};
MODELS.suv = MODELS.sedan = MODELS.car;

// ---------- real models (free ones; the README says who made them) take the place of the box shapes when they load
const px = new Map(), ALL = () => true;
function texel(img, u, v, c) { let d = px.get(img); if (!d) { const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); px.set(img, d = g.getImageData(0, 0, cv.width, cv.height)); }
  const x = Math.min(d.width - 1, (u - Math.floor(u)) * d.width | 0), y = Math.min(d.height - 1, (v - Math.floor(v)) * d.height | 0), i = (y * d.width + x) * 4; return c.setRGB(d.data[i] / 255, d.data[i + 1] / 255, d.data[i + 2] / 255, THREE.SRGBColorSpace); }
// Every triangle of a loaded model as flat lists, in whatever pose it is in now. want(material name) picks the parts; white: paint them white so each copy can take its own colour.
function soup(root, want, white) { const pos = [], col = [], nor = [], v = new THREE.Vector3(), c = new THREE.Color(); let smooth = true;
  root.updateMatrixWorld(true); root.traverse(m => { if (!m.isMesh || !want(m.material.name)) return; if (m.isSkinnedMesh) { m.skeleton.update(); smooth = false; } const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = g.index ? g.index.count : P.count;
    for (let k = 0; k < n; k++) { const i = g.index ? g.index.getX(k) : k; if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(P, i); v.applyMatrix4(m.matrixWorld); pos.push(v.x, v.y, v.z);
      if (N) { v.fromBufferAttribute(N, i).transformDirection(m.matrixWorld); nor.push(v.x, v.y, v.z); } else smooth = false;
      if (white) c.setRGB(1, 1, 1); else if (m.material.map && U) texel(m.material.map.image, U.getX(i), U.getY(i), c); else c.copy(m.material.color); col.push(c.r, c.g, c.b); } }); return { pos, col, nor: smooth ? nor : null }; }
// The move that turns a soup to face +z, scales it to 'size' metres long (or tall), centres it and stands it on y = 0.
function moveFor(s, size, turn, tall) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.rotateY(turn); g.computeBoundingBox(); const b = g.boundingBox, k = size / (tall ? b.max.y - b.min.y : b.max.z - b.min.z);
  return new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)).multiply(new THREE.Matrix4().makeRotationY(turn)); }
function shape(s, move) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3)); if (s.nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3)); g.applyMatrix4(move); if (!s.nor) g.computeVertexNormals(); return g; }
const join = (a, b) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'color', 'normal']) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], 3)); return g; };
// kind: [file, length in metres, turn to face forwards, the material that takes each copy's paint]
const REAL = { sedan: ['sedan', 4.5, 0, 'White'], car: ['car1', 4.2, 0, 'Blue'], suv: ['car4', 4.3, 0, 'White'], truck: ['truck', 7, 0, null], bus: ['bus', 10.8, 0, null], bike: ['scooter', 1.85, 0, 'Material.001'] }, SEAT = [0, .32, -.22];   // SEAT: where the rider sits on the scooter
export async function loadModels() { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), L = new GLTFLoader(), get = f => L.loadAsync('assets/' + f + '.glb').catch(() => null);
  const man = await get('man'); let rider = null;
  if (man) { const mixer = new THREE.AnimationMixer(man.scene), clip = n => man.animations.find(a => a.name.endsWith(n)), walk = mixer.clipAction(clip('Man_Walk')), F = 6; walk.play(); mixer.setTime(0);   // the walk, frozen at six moments
    const move = moveFor(soup(man.scene, ALL), 1.72, 0, true);
    MODELS.person.frames = Array.from({ length: F }, (_, f) => { mixer.setTime(walk.getClip().duration * f / F); return { body: shape(soup(man.scene, n => n === 'Shirt', true), move), rest: shape(soup(man.scene, n => n !== 'Shirt'), move) }; });
    Object.assign(MODELS.person, MODELS.person.frames[0]);
    walk.stop(); mixer.clipAction(clip('Man_Sitting')).play(); mixer.setTime(.5); rider = shape(soup(man.scene, ALL), new THREE.Matrix4().makeTranslation(...SEAT).multiply(move)); }
  await Promise.all(Object.entries(REAL).map(async ([k, [file, size, turn, paint]]) => { const g = await get(file); if (!g) return; const move = moveFor(soup(g.scene, ALL), size, turn);
    let body = shape(soup(g.scene, n => !paint || n === paint, !!paint), move), rest = paint ? shape(soup(g.scene, n => n !== paint), move) : undefined;
    const bare = rest; if (k === 'bike' && rider) rest = join(rest, rider);
    MODELS[k] = { ...MODELS[k], body, rest, bare }; }));
  // animals and the cart: each named move frozen at a few moments, as plain shapes
  const pose = async (file, size, clips) => { const g = await get(file); if (!g) return null; const mixer = new THREE.AnimationMixer(g.scene), out = {}; let move;
    for (const [name, n] of clips) { const c = g.animations.find(a => a.name.endsWith(name)); mixer.stopAllAction(); if (c) mixer.clipAction(c).play();
      out[name] = Array.from({ length: n }, (_, f) => { mixer.setTime(c ? c.duration * f / n : 0); move ||= moveFor(soup(g.scene, ALL), size, 0); return shape(soup(g.scene, ALL), move); }); } return out; };
  [MODELS.cow, MODELS.dog, MODELS.cart] = await Promise.all([pose('cow', 2.3, [['Idle', 1]]), pose('dog', 1, [['Idle', 1], ['Gallop', 4]]), pose('cart', 2.4, [['Idle', 1]])]); }

export { KINDS, PAINTS } from './kinds.js';
