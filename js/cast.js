// The cast: hero, enemies and boss, built from primitives with toon shading.
// Shared by the scroll world (world.js) and the playable fight (fight.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ---------- materials ---------- */
const ramp = new THREE.DataTexture(new Uint8Array([95, 165, 235, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

export const toonMat = (color, extra = {}) =>
  new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });

const shared = new Map();
export const toon = (color) => {
  if (!shared.has(color)) shared.set(color, toonMat(color));
  return shared.get(color);
};
export const glow = (color) => {
  const key = 'g' + color;
  if (!shared.has(key)) shared.set(key, new THREE.MeshBasicMaterial({ color }));
  return shared.get(key);
};

// Inverted-hull outline: draw back faces, pushed out along the normal.
const outlines = new Map();
export function outlineMat(width = 0.035) {
  if (!outlines.has(width)) {
    const m = new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.BackSide });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
        `vec3 transformed = position + normal * ${width.toFixed(4)};`);
    };
    m.customProgramCacheKey = () => 'outline' + width;
    outlines.set(width, m);
  }
  return outlines.get(width);
}

const geos = new Map();
const once = (key, make) => { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); };
export const box = (w, h, d, r = 0.08) =>
  once(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
export const capsule = (r, l) => once(`c${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 14));
export const ball = (r) => once(`s${r}`, () => new THREE.SphereGeometry(r, 18, 14));

// Faceted shapes need rounded normals for the outline, or it splits at the edges.
const hulls = new WeakMap();
function hull(geo) {
  if (!/Icosa|Octa|Cone/.test(geo.type)) return geo;
  if (!hulls.has(geo)) {
    const h = geo.clone(), p = h.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); h.attributes.normal.setXYZ(i, v.x, v.y, v.z); }
    hulls.set(geo, h);
  }
  return hulls.get(geo);
}
export function part(parent, geo, mat, x = 0, y = 0, z = 0, outline = 0.035) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  if (outline) m.add(new THREE.Mesh(hull(geo), outlineMat(outline)));
  return m;
}
const pivot = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

/* ---------- hero ---------- */
export const SKINS = {
  arena: { name: 'Arena', main: 0x1fc7e8, dark: 0x173a63, scarf: 0xff8a3d, eye: 0xf4ffff },
  ember: { name: 'Ember', main: 0xf0503c, dark: 0x4a1a2c, scarf: 0xffd23f, eye: 0xfff3c9 },
  moss:  { name: 'Moss',  main: 0x62c462, dark: 0x1c4238, scarf: 0xf4f1de, eye: 0xf6ffd9 },
  gold:  { name: 'Gold',  main: 0xffc42e, dark: 0x5b3410, scarf: 0xe8425a, eye: 0xffffff },
};

export function makeHero(skinId = 'arena') {
  const main = toonMat(0xffffff), dark = toonMat(0xffffff), scarf = toonMat(0xffffff, { side: THREE.DoubleSide });
  const eye = new THREE.MeshBasicMaterial();
  const root = new THREE.Group();
  const body = pivot(root, 0, 0, 0);

  part(body, box(0.62, 0.62, 0.44, 0.17), main, 0, 0.88, 0);
  part(body, box(0.66, 0.12, 0.48, 0.05), dark, 0, 0.7, 0);
  part(body, box(0.4, 0.42, 0.2, 0.08), dark, 0, 0.95, -0.3);           // backpack

  const head = pivot(body, 0, 1.2, 0);
  part(head, box(0.86, 0.72, 0.74, 0.26), main, 0, 0.36, 0, 0.04);
  part(head, box(0.7, 0.34, 0.12, 0.055), toon(0x0b1020), 0, 0.36, 0.34, 0); // visor
  const eyes = [-0.16, 0.16].map((x) => part(head, capsule(0.055, 0.09), eye, x, 0.37, 0.41, 0));
  part(head, box(0.12, 0.3, 0.3, 0.05), dark, -0.45, 0.36, 0);
  part(head, box(0.12, 0.3, 0.3, 0.05), dark, 0.45, 0.36, 0);
  const antenna = pivot(head, 0.26, 0.7, -0.08);
  part(antenna, capsule(0.025, 0.22), dark, 0, 0.12, 0, 0.02);
  part(antenna, ball(0.075), scarf, 0, 0.3, 0, 0.025);

  part(body, box(0.6, 0.14, 0.5, 0.065), scarf, 0, 1.19, 0, 0.025);
  const tails = [-0.1, 0.12].map((x) => {
    const links = [];
    let p = pivot(body, x, 1.2, -0.24);
    for (let i = 0; i < 6; i++) {
      const w = 0.17 - i * 0.012;
      part(p, box(w, 0.035, 0.19, 0.015), scarf, 0, 0, -0.09, 0.016);
      links.push(p);
      p = pivot(p, 0, 0, -0.17);
    }
    return links;
  });

  const arm = (side) => {
    const a = pivot(body, 0.4 * side, 1.08, 0);
    part(a, capsule(0.095, 0.24), main, 0, -0.18, 0, 0.03);
    part(a, ball(0.125), dark, 0, -0.4, 0, 0.03);
    return a;
  };
  const armL = arm(-1), armR = arm(1);
  const gun = pivot(armR, 0, -0.42, 0.04);
  gun.rotation.x = Math.PI / 2;                                          // barrel along the arm
  part(gun, box(0.13, 0.17, 0.48, 0.04), toon(0x2a3350), 0, 0.03, 0.18, 0.025);
  part(gun, box(0.08, 0.08, 0.16, 0.03), eye, 0, 0.05, 0.46, 0);
  const muzzle = pivot(gun, 0, 0.05, 0.6);

  const leg = (side) => {
    const l = pivot(body, 0.17 * side, 0.6, 0);
    part(l, capsule(0.11, 0.2), dark, 0, -0.2, 0, 0.03);
    part(l, box(0.24, 0.17, 0.36, 0.07), main, 0, -0.5, 0.05, 0.03);
    return l;
  };
  const legL = leg(-1), legR = leg(1);

  const rig = {
    root, body, head, eyes, antenna, tails, armL, armR, legL, legR, gun, muzzle,
    phase: 0, blink: 2, recoil: 0, emote: null, emoteT: 0, run: 0,
    setSkin(id) {
      const s = SKINS[id] || SKINS.arena;
      main.color.set(s.main); dark.color.set(s.dark); scarf.color.set(s.scarf); eye.color.set(s.eye);
      rig.skin = id;
    },
    play(name) { rig.emote = name; rig.emoteT = 0; },
    materials: [main, dark, scarf],
  };
  rig.setSkin(skinId);
  return rig;
}

const damp = THREE.MathUtils.damp;
const EMOTES = { wave: 1.9, dance: 3.6, flip: 0.75 };

/** Procedural animation. speed: 0 idle .. 1 full sprint. aim: raise the blaster. */
export function animateHero(h, dt, t, { speed = 0, aim = false, air = 0, lookX = 0, lookY = 0 } = {}) {
  h.run = damp(h.run, speed, 12, dt);
  h.phase += dt * (5 + 9 * h.run) * (h.run > 0.02 ? 1 : 0);
  const r = h.run, s = Math.sin(h.phase), idle = 1 - Math.min(1, r * 3);
  const breathe = Math.sin(t * 2.4) * 0.018 * idle;
  h.recoil = damp(h.recoil, 0, 14, dt);

  let legL = s * 1.05 * r, legR = -s * 1.05 * r;
  let aL = -s * 1.0 * r, aR = s * 1.0 * r, aLz = -0.16 - 0.1 * idle, aRz = 0.16 + 0.1 * idle;
  let bodyY = Math.abs(Math.cos(h.phase)) * 0.11 * r + breathe, lean = 0.24 * r, spin = 0, twist = 0, roll = 0;

  if (air > 0) { legL = 0.7 * air; legR = -0.5 * air; aLz -= 1.0 * air; aRz += 1.0 * air; }
  if (aim) { aR = -Math.PI / 2 + h.recoil * 0.5; aRz = 0; }

  if (h.emote) {
    h.emoteT += dt;
    const k = h.emoteT / EMOTES[h.emote];
    if (k >= 1) h.emote = null;
    else {
      const env = Math.min(1, k * 7, (1 - k) * 7);
      if (h.emote === 'wave') { aLz = -0.2 - env * (2.35 + Math.sin(h.emoteT * 13) * 0.35); roll = env * 0.08; }
      if (h.emote === 'flip') { bodyY += Math.sin(k * Math.PI) * 0.75; spin = -k * Math.PI * 2; legL = legR = -0.9 * env; }
      if (h.emote === 'dance') {
        const b = h.emoteT * 9;
        bodyY += Math.abs(Math.sin(b)) * 0.14 * env; twist = Math.sin(b / 2) * 0.6 * env; roll = Math.sin(b) * 0.12 * env;
        aLz = -0.3 - env * (1.2 + Math.sin(b)); aRz = 0.3 + env * (1.2 - Math.sin(b));
        legL = Math.max(0, Math.sin(b)) * -0.6 * env; legR = Math.max(0, -Math.sin(b)) * -0.6 * env;
      }
    }
  }

  const k = h.emote ? 40 : 22;
  h.legL.rotation.x = damp(h.legL.rotation.x, legL, k, dt);
  h.legR.rotation.x = damp(h.legR.rotation.x, legR, k, dt);
  h.armL.rotation.x = damp(h.armL.rotation.x, aL, k, dt);
  h.armR.rotation.x = damp(h.armR.rotation.x, aR, k, dt);
  h.armL.rotation.z = damp(h.armL.rotation.z, aLz, k, dt);
  h.armR.rotation.z = damp(h.armR.rotation.z, aRz, k, dt);
  // Flip around the hips rather than the feet.
  h.body.rotation.x = spin || lean;
  h.body.position.y = bodyY + (spin ? 0.85 * (1 - Math.cos(spin)) : 0);
  h.body.position.z = spin ? -0.85 * Math.sin(spin) : 0;
  h.body.rotation.y = damp(h.body.rotation.y, twist, 18, dt);
  h.body.rotation.z = damp(h.body.rotation.z, roll, 18, dt);

  h.head.rotation.y = damp(h.head.rotation.y, lookX * 0.7, 9, dt);
  h.head.rotation.x = damp(h.head.rotation.x, lookY * 0.4 - lean * 0.7, 9, dt);
  h.antenna.rotation.x = -r * 0.5 + Math.sin(t * 5 + h.phase) * 0.09;

  h.blink -= dt;
  if (h.blink < 0) h.blink = 2 + Math.random() * 3;
  const shut = h.blink < 0.12 ? 0.12 : 1;
  h.eyes.forEach((e) => { e.scale.y = shut; });

  h.tails.forEach((links, j) => links.forEach((l, i) => {
    const droop = i === 0 ? -1.05 + r * 1.15 : 0.0;
    l.rotation.x = damp(l.rotation.x, droop + Math.sin(t * (4 + r * 9) - i * 0.8 + j) * (0.08 + 0.16 * r), 12, dt);
    l.rotation.y = Math.sin(t * (3 + r * 5) - i * 0.6 + j * 2) * (0.05 + 0.1 * r);
  }));
}

/* ---------- enemies: the three types from Arena ---------- */
export const ENEMIES = {
  chaser: { color: 0xf0404f, r: 0.42, l: 0.7, hp: 30, speed: 4.3, dmg: 10, score: 10 },
  ranged: { color: 0xb45af2, r: 0.38, l: 0.72, hp: 24, speed: 3.4, dmg: 8, score: 20 },
  tank:   { color: 0xf2a20c, r: 0.68, l: 1.0, hp: 130, speed: 2.0, dmg: 22, score: 50 },
};

export function makeEnemy(type) {
  const c = ENEMIES[type];
  const root = new THREE.Group(), body = pivot(root, 0, 0, 0);
  const mat = toonMat(c.color, { emissive: 0x000000 });
  const h = c.l / 2 + c.r;
  part(body, capsule(c.r, c.l), mat, 0, h, 0, 0.04);
  const ey = h + c.l * 0.32, ez = c.r * 0.86;
  [-1, 1].forEach((s) => {
    part(body, ball(c.r * 0.25), glow(0xffffff), s * c.r * 0.42, ey, ez, 0);
    part(body, ball(c.r * 0.12), glow(0x0b1020), s * c.r * 0.38, ey - 0.01, ez + c.r * 0.2, 0);
    const brow = part(body, box(c.r * 0.72, c.r * 0.2, c.r * 0.24, 0.03), toon(0x151a2c), s * c.r * 0.42, ey + c.r * 0.26, ez + c.r * 0.06, 0);
    brow.rotation.z = s * 0.42;
    // antennae: they are bugs, after all
    const a = part(body, capsule(0.028, c.r * 0.7), toon(0x151a2c), s * c.r * 0.4, h * 2 + c.r * 0.25, 0, 0);
    a.rotation.z = -s * 0.5;
  });
  if (type === 'ranged') part(body, box(0.16, 0.18, 0.62, 0.05), toon(0x2a3350), c.r + 0.06, h - 0.05, 0.3, 0.025);
  return { root, body, mat, type, ...c, flash: 0 };
}

/* ---------- boss: "The Frame Drop" ---------- */
export function makeBoss() {
  const root = new THREE.Group(), body = pivot(root, 0, 2.1, 0);
  const mat = toonMat(0xd42a4c, { emissive: 0x000000 });
  const geo = once('boss', () => new THREE.IcosahedronGeometry(1.7, 1));
  part(body, geo, mat, 0, 0, 0, 0.08);
  const horn = once('horn', () => new THREE.ConeGeometry(0.38, 1.3, 6));
  [-1, 1].forEach((s) => { const h = part(body, horn, toon(0x2b1030), s * 1.1, 1.6, 0, 0.05); h.rotation.z = -s * 0.5; });
  const eye = pivot(body, 0, 0.15, 1.2);
  part(eye, ball(0.72), glow(0xfff1e0), 0, 0, 0, 0.05);
  const pupil = part(eye, ball(0.34), glow(0x12060f), 0, 0, 0.48, 0);
  const lid = part(body, box(1.9, 0.5, 0.7, 0.12), mat, 0, 0.82, 1.35, 0.05);
  lid.rotation.x = 0.25;
  const jaw = pivot(body, 0, -0.85, 1.0);
  for (let i = -2; i <= 2; i++) { const t = part(jaw, once('tooth', () => new THREE.ConeGeometry(0.13, 0.34, 5)), glow(0xfff1e0), i * 0.27, 0, 0.35 - Math.abs(i) * 0.09, 0); t.rotation.x = Math.PI; }
  const shards = [];
  for (let i = 0; i < 10; i++) {
    const m = part(root, box(0.36, 0.36, 0.36, 0.05), i % 2 ? mat : toon(0x2b1030), 0, 0, 0, 0.03);
    m.userData = { a: (i / 10) * Math.PI * 2, y: 1.4 + (i % 3) * 0.7 };
    shards.push(m);
  }
  const boss = { root, body, mat, eye, pupil, shards, flash: 0, r: 1.8 };
  // It moves at about 9 fps on purpose.
  boss.animate = (t) => {
    const q = Math.floor(t * 9) / 9;
    body.position.y = 2.1 + Math.sin(q * 2) * 0.22;
    body.rotation.z = Math.sin(q * 1.4) * 0.09;
    shards.forEach((m) => {
      const a = m.userData.a + q * 0.9;
      m.position.set(Math.cos(a) * 2.7, m.userData.y + Math.sin(q * 2 + a) * 0.3, Math.sin(a) * 2.7);
      m.rotation.set(q + a, q * 1.3, 0);
    });
  };
  return boss;
}

/* ---------- pooled cube particles (one draw call) ---------- */
export class Bursts {
  constructor(scene, max = 260) {
    this.max = max; this.i = 0;
    this.p = Array.from({ length: max }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, floor: 0 }));
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), max);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color(1, 1, 1);
    this.o = new THREE.Object3D(); this.o.scale.setScalar(0); this.o.updateMatrix();
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, this.o.matrix); this.mesh.setColorAt(i, c); }
    this.c = c;
    scene.add(this.mesh);
  }
  emit(pos, color, n = 14, power = 6, size = 0.16, floor = pos.y - 1) {
    this.c.set(color);
    for (let k = 0; k < n; k++) {
      const i = (this.i = (this.i + 1) % this.max), q = this.p[i], a = Math.random() * Math.PI * 2, u = Math.random();
      Object.assign(q, { life: 0.5 + Math.random() * 0.5, x: pos.x, y: pos.y, z: pos.z, floor, s: size * (0.6 + Math.random() * 0.8),
        vx: Math.cos(a) * power * (0.3 + u), vz: Math.sin(a) * power * (0.3 + u), vy: power * (0.3 + Math.random() * 0.9) });
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i];
      if (q.life <= 0) continue;
      q.life -= dt; q.vy -= 18 * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.4; q.vx *= 0.7; q.vz *= 0.7; }
      this.o.position.set(q.x, q.y, q.z);
      this.o.rotation.set(q.x * 2, q.y * 2, q.z);
      this.o.scale.setScalar(q.life > 0 ? q.s * Math.min(1, q.life * 3) : 0);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
