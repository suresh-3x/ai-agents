// The other players in the city: their ride (or themselves on foot) with a name tag over it, smoothed between the server's updates.
import * as THREE from './three.js';
import { MODELS } from './models.js';
import { net } from './net.js';

const DELAY = .15, who = new Map(), NONE = new THREE.BufferGeometry();
let scene = null, lastAt = null;
export function init(s) { scene = s; }
function tag(text) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.font = '600 30px system-ui, sans-serif'; const w = Math.min(248, g.measureText(text).width + 28); g.fillStyle = '#000a'; g.beginPath(); g.roundRect((256 - w) / 2, 8, w, 48, 20); g.fill();
  g.fillStyle = '#ffe08a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.scale.set(4, 1, 1); s.renderOrder = 9; return s; }
function make(p) { const body = new THREE.Mesh(NONE, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .25 })), rest = new THREE.Mesh(NONE, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }));
  body.castShadow = rest.castShadow = true; const root = new THREE.Group(); root.add(body, rest); scene.add(root); const label = tag(p.name); scene.add(label);
  return { root, body, rest, label, name: p.name, look: null, s0: null, s1: null }; }
function dress(r, p) { const look = (p.walk ? 'person' : p.k) + p.col; if (r.look === look) return; r.look = look; const M = MODELS[p.walk ? 'person' : p.k] || MODELS.auto;
  r.body.geometry = M.body || NONE; r.rest.geometry = M.rest || NONE; r.body.material.color.set(p.walk ? '#ff7a3d' : p.col || '#ffffff'); }
export function update() { if (!scene) return;
  if (!net.online) { for (const r of who.values()) drop(r); who.clear(); return; }
  if (net.stateAt !== lastAt) { lastAt = net.stateAt; const here = new Set();
    for (const p of net.players) { if (p.id === net.id) continue; here.add(p.id); let r = who.get(p.id); if (!r) who.set(p.id, r = make(p));
      if (r.name !== p.name) { scene.remove(r.label); r.label = tag(p.name); r.name = p.name; scene.add(r.label); }
      dress(r, p); const s = [lastAt, ...p.p, ...p.q]; r.s0 = r.s1 && Math.hypot(s[1] - r.s1[1], s[3] - r.s1[3]) < 40 ? r.s1 : s; r.s1 = s; r.walk = p.walk; }
    for (const [id, r] of who) if (!here.has(id)) { drop(r); who.delete(id); } }
  const rt = net.serverTime() - DELAY, q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
  for (const r of who.values()) { const a = r.s0, b = r.s1; if (!b) continue; const t = b[0] > a[0] ? Math.max(0, Math.min(1.5, (rt - a[0]) / (b[0] - a[0]))) : 1;
    r.root.position.set(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t);
    q0.set(a[4], a[5], a[6], a[7]); q1.set(b[4], b[5], b[6], b[7]); r.root.quaternion.slerpQuaternions(q0, q1, Math.min(1, t));
    r.label.position.set(r.root.position.x, r.root.position.y + (r.walk ? 2.6 : 3.6), r.root.position.z); } }
function drop(r) { scene.remove(r.root, r.label); r.body.material.dispose(); r.rest.material.dispose(); r.label.material.map.dispose(); r.label.material.dispose(); }
