// The scroll world: eight floating islands on one path. Scrolling moves the hero along it.
import * as THREE from 'three';
import { makeHero, animateHero, makeEnemy, makeBoss, toon, toonMat, glow, outlineMat, box, ball, capsule, part, Bursts } from './cast.js';

const LEVELS = [
  { top: 0x0a1233, hor: 0x23579c, accent: 0x2fd4f2, ground: 0x2f4f86, light: 0xcfe6ff },   // spawn
  { top: 0x06202f, hor: 0x14808a, accent: 0x5ce6b8, ground: 0x23645f, light: 0xd2fff2 },   // player
  { top: 0x33205e, hor: 0xd96a86, accent: 0xffd23f, ground: 0x5b9a53, light: 0xffe0c8 },   // campaign
  { top: 0x090c17, hor: 0x35415f, accent: 0xff5a62, ground: 0x363c4c, light: 0xe6ecff },   // arena
  { top: 0x1c0c12, hor: 0xb04c1f, accent: 0xff9a3d, ground: 0x4a3236, light: 0xffd2a8 },   // forge
  { top: 0x120a30, hor: 0x5f3cc0, accent: 0xb98cff, ground: 0x3c3170, light: 0xe2d6ff },   // skills
  { top: 0x10040b, hor: 0x861735, accent: 0xff5277, ground: 0x3c1c2b, light: 0xffc2cc },   // boss
  { top: 0x1f3f80, hor: 0xf2a55e, accent: 0xffd23f, ground: 0x57995a, light: 0xffe8c4 },   // finish
];
const N = LEVELS.length, GAP = 36;
const HEIGHTS = [0, 1.2, 3, 0.6, -1.2, 2, 0.2, 3.4];

// Camera at each island. az 0 = in front of the hero, PI = behind. sx/sy shift the hero on screen.
const VIEWS = [
  { az: 0.42, el: 0.10, dist: 5.6, sx: 0.23, sy: -0.02 },
  { az: 0.30, el: 0.12, dist: 5.4, sx: 0.02, sy: 0.0 },
  { az: 0.55, el: 0.30, dist: 10, sx: 0.26, sy: 0.0 },
  { az: 0.50, el: 0.42, dist: 12, sx: 0.24, sy: 0.0 },
  { az: 0.55, el: 0.28, dist: 9.5, sx: 0.26, sy: 0.0 },
  { az: 0.45, el: 0.18, dist: 9, sx: 0.26, sy: 0.02 },
  { az: 0.38, el: 0.13, dist: 9.5, sx: 0.24, sy: 0.04 },
  { az: 0.35, el: 0.08, dist: 6.4, sx: 0.24, sy: 0.0 },
];
const GATE_VIEW = { az: 2.45, el: 0.30, dist: 8.2, sx: 0, sy: 0.12 };

const lerp = THREE.MathUtils.lerp, damp = THREE.MathUtils.damp, clamp = THREE.MathUtils.clamp;
const smooth = (x) => x * x * (3 - 2 * x);

export function createWorld(canvas, { reduced = false, skin = 'arena', on = {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const small = matchMedia('(max-width: 820px)').matches || matchMedia('(pointer: coarse)').matches;
  let dpr = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = !small;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x23579c, 22, 105);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x223, 1.5);
  const sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.castShadow = !small;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  /* sky */
  const skyU = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uTime: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec3 vD; uniform vec3 uTop, uHor, uSun; uniform float uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.98,78.23,37.71)))*43758.5453); }
      void main(){
        vec3 d = normalize(vD);
        float y = max(d.y, 0.);
        vec3 c = mix(uHor, uTop, smoothstep(0., .62, y));
        // two suns so there is one in view both ways along the path
        float a = max(dot(d, normalize(vec3(.35,.30,-1.))), dot(d, normalize(vec3(-.45,.26,1.))));
        c = mix(c, mix(uHor, uSun, .35), smoothstep(.930,.932,a)*.5);
        c = mix(c, mix(uHor, uSun, .8), smoothstep(.962,.964,a));
        vec3 g = d*95.; vec3 id = floor(g);
        float s = step(.9965, h(id)) * smoothstep(.45,.0,length(fract(g)-.5));
        c += s * smoothstep(.12,.5,y) * (.6+.4*sin(uTime*2.+h(id+3.)*40.)) * (1.-step(.93,a));
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = -1;
  scene.add(sky);

  /* path */
  const curve = new THREE.CatmullRomCurve3(LEVELS.map((_, i) => new THREE.Vector3(Math.sin(i * 1.35) * 7, HEIGHTS[i], -i * GAP)));
  const at = (s, out = new THREE.Vector3()) => curve.getPoint(clamp(s / (N - 1), 0, 1), out);
  const dirAt = (s, out = new THREE.Vector3()) => { curve.getTangent(clamp(s / (N - 1), 0, 1), out); out.y = 0; return out.normalize(); };

  /* islands */
  const anim = [];
  const islands = LEVELS.map((L, i) => {
    const g = new THREE.Group();
    g.position.copy(at(i));
    const d = dirAt(i);
    g.rotation.y = Math.atan2(d.x, d.z);                 // local +z = direction of travel
    scene.add(g);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(8, 7.7, 0.7, 40), toon(L.ground));
    top.position.y = -0.35; top.receiveShadow = true; g.add(top);
    top.add(new THREE.Mesh(top.geometry, outlineMat(0.07)));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(7.96, 0.09, 6, 60), glow(L.accent));
    lip.rotation.x = Math.PI / 2; g.add(lip);
    const under = new THREE.Mesh(new THREE.ConeGeometry(7.3, 8, 11, 3), toonMat(new THREE.Color(L.ground).multiplyScalar(0.55)));
    under.rotation.x = Math.PI; under.position.y = -4.7;
    const pos = under.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) if (pos.getY(k) < 3.9) { const r = 1 + Math.sin(k * 12.9 + i) * 0.13; pos.setX(k, pos.getX(k) * r); pos.setZ(k, pos.getZ(k) * r); }
    under.geometry.computeVertexNormals();
    g.add(under);
    return g;
  });
  const P = (i, geo, mat, x, y, z, o = 0.05) => { const m = part(islands[i], geo, mat, x, y, z, o); m.receiveShadow = true; return m; };

  /* checkpoint arches */
  const arches = LEVELS.map((L, i) => {
    if (!i) return null;
    const m = toonMat(0x56607c, { emissive: 0x000000 });
    const s = 1.75, z = -6.6;
    P(i, box(0.42, 3.4, 0.42, 0.08), m, -s, 1.7, z); P(i, box(0.42, 3.4, 0.42, 0.08), m, s, 1.7, z);
    P(i, box(4.6, 0.5, 0.56, 0.1), m, 0, 3.5, z);
    const gem = P(i, new THREE.OctahedronGeometry(0.42), m, 0, 4.25, z);
    anim.push([i, (t) => { gem.rotation.y = t * 1.5; gem.position.y = 4.3 + Math.sin(t * 2) * 0.1; }]);
    return { m, lit: false };
  });
  const lightArch = (i, silent) => {
    const a = arches[i];
    if (!a || a.lit) return;
    a.lit = true; a.m.color.set(LEVELS[i].accent); a.m.emissive.set(LEVELS[i].accent).multiplyScalar(0.25);
    if (!silent) { bursts.emit(at(i - 0.18).add(new THREE.Vector3(0, 2.4, 0)), LEVELS[i].accent, 26, 6, 0.18); on.checkpoint?.(i); }
  };

  /* --- props --- */
  const tree = (i, x, z, s = 1, leaf = 0x3fae6a) => {
    P(i, new THREE.CylinderGeometry(0.13 * s, 0.2 * s, 1.2 * s, 7), toon(0x6b4630), x, 0.6 * s, z);
    [[0, 1.5, 0.95], [0.1, 2.25, 0.72], [0, 2.85, 0.45]].forEach(([dx, y, r]) => P(i, new THREE.IcosahedronGeometry(r * s, 1), toon(leaf), x + dx, y * s, z));
  };
  const crystal = (i, x, z, h, c) => { const m = P(i, new THREE.ConeGeometry(h * 0.22, h, 5), toon(c), x, h / 2 - 0.05, z); m.rotation.z = Math.sin(x * 3 + z) * 0.25; };
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };

  // 0 spawn: a giant arcade stick and buttons
  {
    P(0, box(4.4, 1.0, 3.0, 0.3), toon(0x24345f), -3.9, 0.5, -3.6, 0.06);
    const stick = new THREE.Group(); stick.position.set(-5.0, 1, -3.6); islands[0].add(stick);
    part(stick, new THREE.CylinderGeometry(0.14, 0.14, 1.5, 12), toon(0xaab6d6), 0, 0.7, 0); part(stick, ball(0.52), toon(0xf0404f), 0, 1.6, 0, 0.05);
    anim.push([0, (t) => { stick.rotation.set(Math.sin(t * 1.7) * 0.3, 0, Math.cos(t * 1.3) * 0.35); }]);
    [[0xffd23f, -3.6, -4.1], [0x2fd4f2, -2.7, -3.5], [0x62c462, -3.5, -2.95]].forEach(([c, x, z], k) => {
      const b = P(0, new THREE.CylinderGeometry(0.32, 0.36, 0.3, 20), toon(c), x, 1.1, z, 0.04);
      anim.push([0, (t) => { b.position.y = 1.12 - Math.max(0, Math.sin(t * 2.4 + k * 2.1) - 0.6) * 0.4; }]);
    });
    [[5, -4, 1.9, 0x2fd4f2], [5.8, -2.8, 1.1, 0x5c8cff], [4.1, -5.3, 1.3, 0x5c8cff], [-6.4, 1.5, 1.4, 0x2fd4f2], [6.3, 2.2, 1.6, 0x2fd4f2]].forEach((c) => crystal(0, ...c));
    const pad = P(0, new THREE.TorusGeometry(1.25, 0.06, 8, 48), glow(0x2fd4f2), 0, 0.05, 0, 0); pad.rotation.x = Math.PI / 2;
    anim.push([0, (t) => { pad.scale.setScalar(1 + Math.sin(t * 2) * 0.05); }]);
  }
  // 1 player: turntable and loot crates
  {
    const ring = P(1, new THREE.CylinderGeometry(1.7, 1.8, 0.12, 40), toon(0x174b52), 0, 0.0, 0);
    ring.receiveShadow = true;
    const r2 = P(1, new THREE.TorusGeometry(1.72, 0.05, 8, 60), glow(0x5ce6b8), 0, 0.07, 0, 0); r2.rotation.x = Math.PI / 2;
    [[-4, -3.4, 1.3], [-5.1, -2.2, 1.0], [4.2, -3.8, 1.2]].forEach(([x, z, s]) => {
      P(1, box(1.2 * s, 0.9 * s, 0.9 * s, 0.1), toon(0x8a5a34), x, 0.45 * s, z).rotation.y = x;
      P(1, box(1.24 * s, 0.16 * s, 0.94 * s, 0.05), toon(0xffc42e), x, 0.62 * s, z).rotation.y = x;
    });
    tree(1, -6, 2.6, 0.9, 0x36b98f); tree(1, 5.7, 2.2, 1.1, 0x2a9c86); tree(1, 5.9, -1.4, 0.8, 0x36b98f);
  }
  // 2 campaign: letter blocks and flip cards
  {
    const letter = (ch, bg) => canvasTex(256, 256, (c, w) => {
      c.fillStyle = bg; c.fillRect(0, 0, w, w); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 14; c.strokeRect(22, 22, w - 44, w - 44);
      c.fillStyle = '#fff'; c.font = '150px "Dela Gothic One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, w / 2, w / 2 + 8);
    });
    [['A', '#e8425a', -4.2, 0.75, -3.6, 0.3], ['B', '#2b9fd8', -2.6, 0.75, -4.4, -0.2], ['C', '#f0a020', -3.5, 2.25, -4.0, 0.5]].forEach(([ch, bg, x, y, z, r]) => {
      const m = new THREE.MeshToonMaterial({ map: letter(ch, bg), gradientMap: toon(0xffffff).gradientMap });
      P(2, new THREE.BoxGeometry(1.5, 1.5, 1.5), m, x, y, z, 0.05).rotation.y = r;
    });
    ['?', '★', '?'].forEach((ch, k) => {
      const tex = canvasTex(256, 340, (c, w, h) => { c.fillStyle = ['#3b55c9', '#ffd23f', '#d9486e'][k]; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 12; c.strokeRect(20, 20, w - 40, h - 40); c.fillStyle = k === 1 ? '#7a4b00' : '#fff'; c.font = '150px "Dela Gothic One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, w / 2, h / 2 + 8); });
      const card = P(2, new THREE.BoxGeometry(1.35, 1.8, 0.1), new THREE.MeshToonMaterial({ map: tex, gradientMap: toon(0xffffff).gradientMap }), 2.4 + k * 1.7, 2.4, -4.4 + k * 1.1, 0.05);
      anim.push([2, (t) => { const q = (t * 0.45 + k * 0.33) % 1; card.rotation.y = 0.4 + smooth(clamp(q * 3, 0, 1)) * Math.PI * 2; card.position.y = 2.3 + Math.sin(t * 1.6 + k) * 0.2; }]);
    });
    tree(2, -6.3, 0.5, 1.2, 0x7ccf5f); tree(2, 6.3, 1.4, 1.0, 0xf08aa4); tree(2, -5.6, 3.6, 0.8, 0xf08aa4);
  }
  // 3 arena: the grey-box level from the real game, with its enemies
  {
    [[-4.6, -3.8, 3.2, 1.2, 0.9], [4.8, -3.0, 1.4, 1.8, 1.4], [-6, 1.5, 1.3, 1.5, 1.3], [5.8, 2, 1.2, 1.2, 2.6]].forEach(([x, z, w, h, d]) => P(3, box(w, h, d, 0.04), toon(0x6d768e), x, h / 2, z));
    [['chaser', -2.6, -2.6], ['tank', 3.0, -4.6], ['ranged', 2.4, -1.6], ['chaser', -3.4, 0.6]].forEach(([ty, x, z], k) => {
      const e = makeEnemy(ty); e.root.position.set(x, 0, z); islands[3].add(e.root);
      anim.push([3, (t) => { e.root.lookAt(hero.root.position.x, e.root.getWorldPosition(tmp).y, hero.root.position.z); e.body.position.y = Math.abs(Math.sin(t * 5 + k)) * 0.16; e.body.rotation.z = Math.sin(t * 5 + k) * 0.07; }]);
    });
  }
  // 4 forge: wireframes go in, finished blocks come out
  {
    P(4, box(8.4, 0.5, 1.5, 0.1), toon(0x2b2f42), 0.2, 0.45, -4.2);
    P(4, box(0.5, 3.1, 2.3, 0.1), toon(0x5a3a3a), 0.2, 1.55, -5.1); 
    P(4, box(0.6, 0.45, 2.6, 0.1), toon(0xff9a3d), 0.2, 3.1, -4.4);
    const beam = P(4, new THREE.BoxGeometry(0.05, 2.2, 1.5), new THREE.MeshBasicMaterial({ color: 0xffc27a, transparent: true, opacity: 0.45, depthWrite: false }), 0.2, 1.8, -4.2, 0);
    beam.castShadow = false;
    const wire = new THREE.MeshBasicMaterial({ color: 0xffd9b0, wireframe: true });
    const cols = [0xff9a3d, 0x2fd4f2, 0xffd23f, 0xf0404f];
    for (let k = 0; k < 4; k++) {
      const geo = [new THREE.BoxGeometry(0.9, 0.9, 0.9, 2, 2, 2), new THREE.IcosahedronGeometry(0.58, 1), new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10), new THREE.TorusGeometry(0.42, 0.17, 8, 16)][k];
      const a = P(4, geo, wire, 0, 1.25, -4.2, 0), b = P(4, geo, toon(cols[k]), 0, 1.25, -4.2, 0.04); a.castShadow = false;
      anim.push([4, (t) => { const x = ((t * 0.9 + k * 2.1) % 8.4) - 4; a.position.x = b.position.x = x; a.visible = x < 0.2; b.visible = !a.visible; a.rotation.y = b.rotation.y = t + k; }]);
    }
    [[5.4, 0.2], [-5.6, 0.8]].forEach(([x, z], k) => {
      const gear = P(4, new THREE.TorusGeometry(0.95, 0.26, 8, 24), toon(0x8a6a5c), x, 1.3, z); gear.rotation.y = 0.5;
      for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4, th = part(gear, box(0.36, 0.36, 0.36, 0.05), toon(0x8a6a5c), Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0); th.rotation.z = a; }
      anim.push([4, (t) => { gear.rotation.z = t * (k ? -0.8 : 0.8); }]);
    });
  }
  // 5 skills: a tree with glowing nodes
  {
    const trunk = (x, y, z, l, rz, r) => { const m = P(5, new THREE.CylinderGeometry(r * 0.7, r, l, 8), toon(0x6a4a9c), x, y, z); m.rotation.z = rz; };
    trunk(-1.6, 1.7, -4.4, 3.6, 0.03, 0.42); trunk(-3.0, 4.0, -4.4, 3.0, 0.85, 0.24); trunk(-0.2, 4.0, -4.4, 3.0, -0.85, 0.24); trunk(-1.6, 4.6, -4.4, 2.6, 0, 0.24);
    [[-4.2, 5.1, 0xffd23f], [-1.6, 6.2, 0x2fd4f2], [1.0, 5.1, 0xff5a62], [-2.9, 4.0, 0x5ce6b8], [-0.3, 3.9, 0xff9a3d], [-3.0, 6.1, 0xb98cff], [-0.2, 6.2, 0xb98cff]].forEach(([x, y, c], k) => {
      const m = P(5, new THREE.CylinderGeometry(0.55, 0.55, 0.22, 6), toon(c), x, y, -4.2 + (k % 2) * 0.4); m.rotation.x = Math.PI / 2;
      anim.push([5, (t) => { m.rotation.y = Math.sin(t + k) * 0.5; m.scale.setScalar(1 + Math.sin(t * 2 + k * 1.3) * 0.08); }]);
    });
    [[4.8, -3.4, 2.2, 0xb98cff], [5.7, -2.2, 1.3, 0x7f5cff], [-6.3, 1, 1.7, 0x7f5cff], [5.9, 2.4, 1.5, 0xb98cff]].forEach((c) => crystal(5, ...c));
  }
  // 6 boss
  const boss = makeBoss();
  {
    boss.root.position.set(-3.6, 0, -4.6); boss.root.scale.setScalar(1.15); islands[6].add(boss.root);
    anim.push([6, (t) => { boss.animate(t); boss.body.rotation.y = 0.55; boss.pupil.position.x = clamp(mouse.x * 0.3, -0.3, 0.3); boss.pupil.position.y = clamp(mouse.y * 0.25, -0.25, 0.25); }]);
    for (let k = 0; k < 11; k++) { const a = k * 0.571 + 0.4, x = Math.cos(a) * 7, z = Math.sin(a) * 7; if (Math.abs(x) > 2.6) crystal(6, x, z, 1 + (k % 3) * 0.6, 0x7a1f3a); }
  }
  // 7 finish
  {
    P(7, new THREE.CylinderGeometry(0.09, 0.09, 5.4, 10), toon(0xf4f1de), -3.2, 2.7, -3.4);
    P(7, ball(0.24), toon(0xffd23f), -3.2, 5.5, -3.4);
    const tex = canvasTex(256, 160, (c, w, h) => { for (let x = 0; x < 8; x++) for (let y = 0; y < 5; y++) { c.fillStyle = (x + y) % 2 ? '#10162b' : '#fff'; c.fillRect(x * 32, y * 32, 32, 32); } });
    const geo = new THREE.PlaneGeometry(2.6, 1.6, 14, 4), base = geo.attributes.position.array.slice();
    const flag = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ map: tex, side: THREE.DoubleSide, gradientMap: toon(0xffffff).gradientMap }));
    flag.position.set(-1.85, 4.4, -3.4); flag.castShadow = true; islands[7].add(flag);
    anim.push([7, (t) => { const p = geo.attributes.position; for (let k = 0; k < p.count; k++) { const x = base[k * 3] + 1.3; p.setZ(k, Math.sin(x * 2.6 - t * 5) * 0.13 * x); } p.needsUpdate = true; geo.computeVertexNormals(); }]);
    [[0, 1.5, 0xffd23f], [-1.6, 1.0, 0xc9d2e6], [1.6, 0.7, 0xd98b4a]].forEach(([x, h, c]) => P(7, box(1.5, h, 1.4, 0.08), toon(c), 3.9 + x, h / 2, -4));
    tree(7, -6.2, -0.4, 1.2, 0x86cf5f); tree(7, 6.4, 0.6, 1.1, 0xf2b04e); tree(7, -5.4, 3.4, 0.9, 0xf08aa4);
  }

  /* stepping stones: rise up as the hero approaches */
  const stones = [];
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < 15; k++) stones.push(i + 0.225 + k * (0.55 / 14));
  const stoneMesh = new THREE.InstancedMesh(box(2.3, 0.3, 1.05, 0.1), toonMat(0xffffff), stones.length);
  const stoneLine = new THREE.InstancedMesh(box(2.3, 0.3, 1.05, 0.1), outlineMat(0.05), stones.length);
  stoneMesh.receiveShadow = true; stoneMesh.frustumCulled = stoneLine.frustumCulled = false;
  const dummy = new THREE.Object3D(), col = new THREE.Color(), col2 = new THREE.Color();
  stones.forEach((s, k) => { const i = Math.floor(s); col.set(LEVELS[i].ground).lerp(col2.set(LEVELS[i + 1].ground), s - i).lerp(col2.set(0xffffff), 0.3); stoneMesh.setColorAt(k, col); });
  scene.add(stoneMesh, stoneLine);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), tmpD = new THREE.Vector3();
  function layStones(s, t) {
    stones.forEach((q, k) => {
      const rise = smooth(clamp(1 - (Math.abs(q - s) - 0.24) / 0.2, 0, 1));
      at(q, dummy.position); dirAt(q, tmpD);
      dummy.position.y += -0.17 - (1 - rise) * 7 + Math.sin(t * 1.6 + k) * 0.03;
      dummy.rotation.set(0, Math.atan2(tmpD.x, tmpD.z), (1 - rise) * (k % 2 ? 1.4 : -1.4));
      dummy.scale.setScalar(0.001 + rise);
      dummy.updateMatrix();
      stoneMesh.setMatrixAt(k, dummy.matrix); stoneLine.setMatrixAt(k, dummy.matrix);
    });
    stoneMesh.instanceMatrix.needsUpdate = stoneLine.instanceMatrix.needsUpdate = true;
  }

  /* drifting rocks for depth */
  {
    const M = 110, m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), toonMat(0xffffff), M);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < M; k++) {
      const s = rnd() * (N - 1), i = Math.round(s), side = rnd() < 0.5 ? -1 : 1;
      at(s, dummy.position); dirAt(s, tmpD);
      const off = 12 + rnd() * 38;
      dummy.position.x += tmpD.z * off * side; dummy.position.z -= tmpD.x * off * side; dummy.position.y += -9 + rnd() * 20;
      dummy.rotation.set(rnd() * 6, rnd() * 6, 0); dummy.scale.set(0.5 + rnd() * 2.2, 0.4 + rnd() * 1.4, 0.5 + rnd() * 2.2);
      dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix); m.setColorAt(k, col.set(LEVELS[i].ground).lerp(col2.set(LEVELS[i].hor), 0.35));
    }
    m.frustumCulled = false; scene.add(m);
  }

  /* coins and hidden bugs, both on the bridges */
  const bursts = new Bursts(scene);
  const coins = [], coinGeo = new THREE.OctahedronGeometry(0.27);
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < 5; k++) {
    const s = i + 0.3 + k * 0.1, m = part(scene, coinGeo, toon(0xffc42e), 0, 0, 0, 0.035);
    at(s, m.position); m.position.y += 1.0 + Math.sin((k / 4) * Math.PI) * 0.9; m.scale.y = 1.35;
    coins.push({ s, m, got: false });
  }
  const bugs = [];
  for (let i = 0; i < N - 1; i++) {
    const s = i + 0.56, e = makeEnemy(['chaser', 'ranged', 'tank'][i % 3]), side = i % 2 ? 1 : -1;
    const g = new THREE.Group(); at(s, g.position); dirAt(s, tmpD);
    const off = 3.7; g.position.x += tmpD.z * off * side; g.position.z -= tmpD.x * off * side; g.position.y += 0.4;
    const rock = part(g, new THREE.IcosahedronGeometry(0.95, 0), toon(0x4a5470), 0, -0.75, 0, 0.05); rock.scale.y = 0.75;
    e.root.scale.setScalar(i % 3 === 2 ? 0.75 : 1); g.add(e.root);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.45), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 0.9; g.add(hit);
    scene.add(g);
    bugs.push({ i, s, g, e, hit, alive: true });
  }

  /* hero */
  const hero = makeHero(skin);
  scene.add(hero.root);
  const shots = Array.from({ length: 6 }, () => { const m = part(scene, ball(0.13), glow(0xfff6c8), 0, 0, 0, 0.05); m.castShadow = false; m.visible = false; return { m, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, bug: null }; });
  let shotI = 0, aimT = 0; const aimAt = new THREE.Vector3();

  /* scroll -> path position */
  let anchors = [[0, 0]];
  function measure() {
    anchors = [];
    const vh = innerHeight, y0 = scrollY;
    document.querySelectorAll('[data-station]').forEach((el) => {
      const i = +el.dataset.station, r = el.getBoundingClientRect(), top = r.top + y0, end = r.bottom + y0 - vh;
      const a = Math.max(0, top - vh * 0.25), b = Math.max(a + 1, end + vh * 0.2);
      if (i) anchors.push([a, i - 0.04]);
      anchors.push([Math.min(b, a + vh * 0.2), i], [Math.max(b - vh * 0.1, a + vh * 0.2 + 1), i]);
      if (i < N - 1) anchors.push([b, i + 0.05]);
    });
  }
  const sFromScroll = (y) => {
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let k = 1; k < anchors.length; k++) if (y <= anchors[k][0]) { const [a, sa] = anchors[k - 1], [b, sb] = anchors[k]; return sa + (sb - sa) * ((y - a) / Math.max(1, b - a)); }
    return anchors[anchors.length - 1][1];
  };

  const mouse = { x: 0, y: 0 }, ndc = new THREE.Vector2(9, 9), ray = new THREE.Raycaster();
  let W = 1, H = 1, narrow = false;
  function resize() {
    W = innerWidth; H = innerHeight; narrow = W < 900;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.fov = narrow ? 52 : 42;
    measure();
  }

  let s = 0, yaw = 0, t = 0, level = -1, paused = false, hoverBug = null, fireworks = 0, turn = 0;
  const heroPos = new THREE.Vector3(), camV = new THREE.Vector3(), look = new THREE.Vector3(), cTop = new THREE.Color(), cHor = new THREE.Color(), cSun = new THREE.Color(), cLight = new THREE.Color();
  const view = {};

  function update(dt) {
    const target = sFromScroll(scrollY), prev = s;
    s = reduced ? target : damp(s, target, 7, dt);
    if (Math.abs(s - target) < 0.0004) s = target;
    const v = (s - prev) * GAP / Math.max(dt, 0.001), speed = reduced ? 0 : clamp(Math.abs(v) / 8, 0, 1);
    const i0 = clamp(Math.floor(s), 0, N - 2), f = clamp(s - i0, 0, 1), near = Math.round(s);

    /* mood */
    const mix = smooth(clamp((f - 0.25) / 0.5, 0, 1)), A = LEVELS[i0], B = LEVELS[i0 + 1];
    cTop.set(A.top).lerp(col.set(B.top), mix); cHor.set(A.hor).lerp(col.set(B.hor), mix);
    cSun.set(A.accent).lerp(col.set(B.accent), mix); cLight.set(A.light).lerp(col.set(B.light), mix);
    skyU.uTop.value.copy(cTop); skyU.uHor.value.copy(cHor); skyU.uSun.value.copy(cSun); skyU.uTime.value = t;
    scene.fog.color.copy(cHor); sun.color.copy(cLight); hemi.color.copy(cLight); hemi.groundColor.copy(cHor).multiplyScalar(0.7);

    /* hero */
    at(s, heroPos); dirAt(s, tmpD);
    const travel = Math.atan2(tmpD.x, tmpD.z);
    const hop = f > 0.24 && f < 0.76 ? Math.max(0, Math.sin((f - 0.24) / 0.52 * Math.PI * 5)) ** 0.8 * 0.55 * speed : 0;
    hero.root.position.copy(heroPos); hero.root.position.y += hop + (near === 1 && Math.abs(s - 1) < 0.045 ? 0.06 : 0);

    /* camera */
    const st = 1 - smooth(clamp((Math.abs(s - near) - 0.03) / 0.27, 0, 1)), V = VIEWS[near];
    for (const k in GATE_VIEW) view[k] = lerp(reduced && k === 'az' ? V.az : GATE_VIEW[k], V[k], st);
    if (narrow) { view.sx *= 0; view.sy = lerp(0.1, near === 0 || near === 7 ? 0.24 : 0.05, st); view.dist *= near === 0 ? 1.15 : 1.1; }
    const az = travel + view.az + mouse.x * 0.07, el = view.el - mouse.y * 0.03;
    camV.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(view.dist);
    look.copy(heroPos).addScaledVector(tmpD, (1 - st) * 2.5); look.y += lerp(1.6, near === 6 ? 1.7 : 1.15, st);
    camera.position.copy(heroPos).add(camV); camera.position.y += 0.9;
    camera.lookAt(look);
    camera.setViewOffset(W, H, -view.sx * W, view.sy * H, W, H);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    sun.position.copy(heroPos).add(tmp.set(7, 14, 5)); sun.target.position.copy(heroPos);

    /* facing */
    aimT = Math.max(0, aimT - dt);
    let want = travel;
    if (aimT > 0) want = Math.atan2(aimAt.x - heroPos.x, aimAt.z - heroPos.z);
    else if (Math.abs(v) > 0.6) want = v > 0 ? travel : travel + Math.PI;
    else if (st > 0.5) want = az - 0.12 + turn;
    const diff = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
    yaw += diff * (1 - Math.exp(-(aimT > 0 ? 20 : 9) * dt));
    hero.root.rotation.y = yaw;
    animateHero(hero, dt, t, { speed, aim: aimT > 0, air: hop > 0.12 ? Math.min(1, hop * 2) : 0, lookX: st > 0.5 ? mouse.x : 0, lookY: st > 0.5 ? -mouse.y : 0 });

    /* world */
    islands.forEach((g, i) => { g.visible = Math.abs(i - s) < 1.55; });
    if (!reduced) anim.forEach(([i, fn]) => { if (Math.abs(i - s) < 1.3) fn(t); });
    layStones(s, t);
    // Level-select jumps move too fast to collect anything.
    coins.forEach((c, k) => {
      if (c.got) return;
      c.m.visible = Math.abs(c.s - s) < 1.1; c.m.rotation.y = t * 2.5 + k;
      if (Math.abs(s - prev) < 0.035 && (Math.abs(c.s - s) < 0.02 || (c.s - prev) * (c.s - s) < 0)) { c.got = true; c.m.visible = false; bursts.emit(c.m.position, 0xffc42e, 7, 3.5, 0.1); on.coin?.(coins.filter((q) => q.got).length, coins.length); }
    });
    bugs.forEach((b) => {
      b.g.visible = b.alive && Math.abs(b.s - s) < 0.9; if (!b.g.visible) return;
      b.g.rotation.y = Math.atan2(camera.position.x - b.g.position.x, camera.position.z - b.g.position.z);
      b.e.body.position.y = Math.abs(Math.sin(t * 6 + b.i)) * 0.25; b.e.body.rotation.z = Math.sin(t * 6 + b.i) * 0.14;
      const k = b === hoverBug ? 1.18 : 1; b.e.root.scale.setScalar(damp(b.e.root.scale.x, k * (b.i % 3 === 2 ? 0.75 : 1), 14, dt));
    });
    shots.forEach((q) => {
      if (q.t >= 1) return;
      q.t += dt * 6; q.m.position.lerpVectors(q.from, q.to, Math.min(1, q.t));
      if (q.t >= 1) {
        q.m.visible = false;
        if (q.bug?.alive) { q.bug.alive = false; q.bug.g.visible = false; bursts.emit(q.to, q.bug.e.color, 30, 7, 0.22, q.to.y - 1); on.bug?.(bugs.filter((b) => !b.alive).length, bugs.length); }
        else bursts.emit(q.to, 0xfff6c8, 5, 3, 0.09);
      }
    });
    if (near === 7 && st > 0.6 && !reduced && (fireworks -= dt) < 0) {
      fireworks = 0.7 + Math.random() * 0.7;
      tmp.set((Math.random() - 0.5) * 12, 5 + Math.random() * 3, -5 - Math.random() * 5); islands[7].localToWorld(tmp);
      bursts.emit(tmp, [0xffd23f, 0xff5a62, 0x2fd4f2, 0x5ce6b8, 0xb98cff][Math.random() * 5 | 0], 26, 5, 0.18, tmp.y - 9);
    }
    bursts.update(dt);

    if (near !== level) { level = near; on.level?.(level); }
    for (let i = 1; i <= Math.floor(s + 0.2); i++) lightArch(i, i < near);

    /* hover */
    ray.setFromCamera(ndc, camera);
    hoverBug = st < 0.98 ? bugs.find((b) => b.g.visible && ray.intersectObject(b.hit).length) || null : null;
  }

  function shoot() {
    if (paused) return;
    ray.setFromCamera(ndc, camera);
    const bug = bugs.find((b) => b.g.visible && ray.intersectObject(b.hit).length);
    if (bug) bug.hit.getWorldPosition(aimAt);
    else { const y = (heroPos.y + 0.1 - ray.ray.origin.y) / ray.ray.direction.y; ray.ray.at(y > 0 && y < 30 ? y : 18, aimAt); }
    aimT = 0.55; hero.recoil = 1; hero.emote = null;
    const q = shots[shotI = (shotI + 1) % shots.length];
    q.from.copy(hero.root.position).add(tmp.set(0, 1.05, 0)).addScaledVector(tmp2.copy(aimAt).sub(hero.root.position).setY(0).normalize(), 0.8);
    q.to.copy(aimAt); q.bug = bug || null; q.t = 0; q.m.visible = true; q.m.position.copy(q.from);
    on.shoot?.();
  }

  /* debug view */
  let debug = false; const gizmos = new THREE.Group(); gizmos.visible = false; scene.add(gizmos);
  gizmos.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(260)), new THREE.LineBasicMaterial({ color: 0x00ff88, depthTest: false, fog: false })));
  bugs.forEach((b) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe600, wireframe: true, fog: false })); b.hit.getWorldPosition(m.position); gizmos.add(m); });
  function setDebug(v) {
    debug = v; gizmos.visible = v;
    scene.traverse((o) => { if (!o.material || o === sky || gizmos === o.parent) return; const m = o.material; if (m.side === THREE.BackSide) m.visible = !v; else if (m.type === 'MeshToonMaterial') m.wireframe = v; });
  }

  /* loop */
  let last = 0, raf = 0, slow = 0, frames = 0, acc = 0, fps = 60;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const raw = (now - last) / 1000; last = now;
    if (paused || raw <= 0) return;
    const dt = Math.min(raw, 0.05);
    if (!reduced) t += dt;
    update(dt);
    renderer.render(scene, camera);
    acc += raw; frames++;
    if (acc >= 0.5) {
      fps = Math.round(frames / acc); acc = frames = 0;
      on.stats?.({ fps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, s });
      slow = fps < 40 ? slow + 1 : 0;                    // step quality down on slow GPUs
      if (slow >= 4) { slow = 0; if (dpr > 1) { dpr = Math.max(1, dpr - 0.4); renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); } else if (sun.castShadow) sun.castShadow = false; }
    }
  }

  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => { mouse.x = (e.clientX / innerWidth) * 2 - 1; mouse.y = 1 - (e.clientY / innerHeight) * 2; ndc.set(mouse.x, mouse.y); }, { passive: true });
  new ResizeObserver(measure).observe(document.body);
  document.fonts?.ready.then(measure);
  resize(); s = sFromScroll(scrollY);
  raf = requestAnimationFrame((n) => { last = n; frame(n + 16); });

  return {
    shoot, setDebug, resize, hero,
    setNdc: (x, y) => ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2),
    emote: (n) => { aimT = 0; hero.play(n); },
    setSkin: (id) => { hero.setSkin(id); bursts.emit(tmp.copy(hero.root.position).setY(hero.root.position.y + 1), hero.materials[0].color.getHex(), 26, 5, 0.16); },
    spin: (r) => { turn += r; },
    pause: (v) => { paused = v; },
    overBug: () => !!hoverBug,
  };
}
