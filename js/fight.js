// "Ship It": a small twin-stick wave game that runs inside the page.
// A bot plays it until someone presses start.
import * as THREE from 'three';
import { makeHero, animateHero, makeEnemy, makeBoss, toon, glow, box, ball, part, Bursts } from './cast.js';
import { sfx } from './sfx.js';

const HX = 15, HZ = 9.5;
const WALLS = [[-7.5, -3.6, 1.5, 1.5], [7.5, -3.6, 1.5, 1.5], [-7.5, 4, 1.5, 1.5], [7.5, 4, 1.5, 1.5], [0, -6, 3.2, 0.8]]; // x, z, half w, half d
const WAVES = [
  { name: 'Null references', chaser: 9 },
  { name: 'Race conditions', chaser: 9, ranged: 5 },
  { name: 'Memory leaks', chaser: 10, ranged: 5, tank: 3 },
  { name: 'The Frame Drop', boss: true },
];
const UPGRADES = [
  { id: 'pool', name: 'Object pooling', text: '+30% fire rate', apply: (p) => { p.rate *= 1.3; } },
  { id: 'atlas', name: 'Sprite atlas', text: '+1 projectile per shot', rare: true, apply: (p) => { p.shots += 1; } },
  { id: 'lazy', name: 'Lazy loading', text: 'Dash recharges 35% faster', apply: (p) => { p.dashCd *= 0.65; } },
  { id: 'prof', name: 'Profiler pass', text: '+35% damage', apply: (p) => { p.dmg *= 1.35; } },
  { id: 'batch', name: 'Draw call batching', text: 'Bullets pass through +1 enemy', rare: true, apply: (p) => { p.pierce += 1; } },
  { id: 'fix', name: 'Hotfix', text: 'Restore 50 health', apply: (p) => { p.hp = Math.min(100, p.hp + 50); } },
  { id: 'delta', name: 'Delta time', text: '+15% move speed', apply: (p) => { p.speed *= 1.15; } },
];

const clamp = THREE.MathUtils.clamp, rand = (a, b) => a + Math.random() * (b - a);
const $ = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };

export function createFight(stage, { getSkin = () => 'arena', on = {} } = {}) {
  const canvas = stage.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const touch = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = !touch;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0e19); scene.fog = new THREE.Fog(0x0b0e19, 34, 60);
  const cam = new THREE.PerspectiveCamera(38, 1.6, 1, 120);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(8, 18, 6); sun.castShadow = !touch;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16 }); sun.shadow.normalBias = 0.04;
  scene.add(sun, new THREE.HemisphereLight(0xdfe8ff, 0x2a2438, 1.7));

  /* arena */
  const floor = part(scene, box(HX * 2 + 1, 0.6, HZ * 2 + 1, 0.1), toon(0x333a4e), 0, -0.3, 0, 0); floor.receiveShadow = true; floor.castShadow = false;
  const grid = new THREE.GridHelper(HX * 2, 15, 0x465070, 0x3d4560); grid.position.y = 0.01; grid.scale.z = HZ / HX; scene.add(grid);
  [[0, -HZ - 0.8, HX * 2 + 2.6, 1], [0, HZ + 0.8, HX * 2 + 2.6, 1], [-HX - 0.8, 0, 1, HZ * 2 + 0.6], [HX + 0.8, 0, 1, HZ * 2 + 0.6]].forEach(([x, z, w, d]) => part(scene, box(w, 1.3, d, 0.08), toon(0x5b6480), x, 0.35, z, 0.05));
  WALLS.forEach(([x, z, w, d]) => { part(scene, box(w * 2, 1.7, d * 2, 0.08), toon(0x76809c), x, 0.85, z, 0.05).receiveShadow = true; });

  /* pools */
  const hero = makeHero(getSkin()); scene.add(hero.root);
  const mkShot = (color, r, n) => Array.from({ length: n }, () => { const m = part(scene, ball(r), glow(color), 0, 0.9, 0, 0.05); m.castShadow = false; m.visible = false; return { m, on: false, vx: 0, vz: 0, life: 0, dmg: 0, pierce: 0, hit: [] }; });
  const mine = mkShot(0xfff3b0, 0.17, 90), theirs = mkShot(0xff7ad0, 0.24, 110);
  const pools = { chaser: [], ranged: [], tank: [] };
  const spawnEnemy = (type, x, z) => {
    let e = pools[type].pop();
    if (!e) { e = makeEnemy(type); scene.add(e.root); e.maxHp = e.hp; }
    Object.assign(e, { hp: e.maxHp, x, z, kx: 0, kz: 0, flash: 0, cd: rand(0.6, 1.6), born: 0, seed: Math.random() * 9, strafe: Math.random() < 0.5 ? 1 : -1 });
    e.root.visible = true; e.root.scale.setScalar(0.01); e.root.position.set(x, 0, z);
    G.enemies.push(e); return e;
  };
  const boss = makeBoss(); boss.root.visible = false; scene.add(boss.root);
  const bursts = new Bursts(scene, 420);
  const telegraph = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.35, depthWrite: false })); telegraph.visible = false; scene.add(telegraph);

  /* DOM */
  const fx = stage.appendChild($('canvas', 'fight-fx')), g2 = fx.getContext('2d');
  const hud = stage.appendChild($('div', 'fight-hud', `
    <div class="fh-left"><div class="fh-bar hp"><i></i><b>100</b></div><div class="fh-bar dash"><i></i></div></div>
    <div class="fh-mid"><div class="fh-boss" hidden><span>The Frame Drop</span><div class="fh-bar"><i></i></div></div></div>
    <div class="fh-right"><b class="fh-wave">Wave 1</b><span class="fh-score">0</span>
      <button class="fh-btn juice" aria-pressed="true" title="Screen shake, hit-stop, particles and damage numbers">Game feel: on</button><button class="fh-btn quit">Quit</button></div>`));
  const banner = stage.appendChild($('div', 'fight-banner')), panel = stage.appendChild($('div', 'fight-panel'));
  panel.hidden = true;
  const joy = stage.appendChild($('div', 'fight-joy', '<i></i>')), dashBtn = stage.appendChild($('button', 'fight-dash', 'Dash'));
  dashBtn.setAttribute('aria-label', 'Dash');
  const q = (s) => hud.querySelector(s);
  const el = { hp: q('.hp i'), hpN: q('.hp b'), dash: q('.dash i'), boss: q('.fh-boss'), bossBar: q('.fh-boss i'), wave: q('.fh-wave'), score: q('.fh-score'), juice: q('.juice') };

  const G = { mode: 'attract', enemies: [], wave: -1, queue: [], t: 0, stop: 0, shake: 0, score: 0, kills: 0, between: 0, texts: [], boss: null };
  const newPlayer = () => ({ x: 0, z: 2, vx: 0, vz: 0, hp: 100, inv: 0, speed: 7, rate: 8, dmg: 10, shots: 1, pierce: 0, dashCd: 0.9, dashT: 0, dashReady: 0, dx: 0, dz: 1, cd: 0, yaw: 0, air: 0 });
  let P = newPlayer(), juice = true, visible = false, best = +(localStorage.getItem('shipit-best') || 0);
  const keys = new Set(), mouse = { x: 0, y: 0, down: false, used: false }, stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 };

  function clear() {
    G.enemies.splice(0).forEach((e) => { e.root.visible = false; pools[e.type].push(e); });
    [...mine, ...theirs].forEach((b) => { b.on = false; b.m.visible = false; });
    boss.root.visible = false; G.boss = null; telegraph.visible = false; G.texts.length = 0; G.queue.length = 0;
  }
  function reset(mode) {
    clear(); P = newPlayer(); hero.setSkin(getSkin()); hero.root.visible = true;
    Object.assign(G, { mode, wave: -1, score: 0, kills: 0, between: 1.2, shake: 0, stop: 0 });
    panel.hidden = true; el.boss.hidden = true; stage.dataset.mode = mode; hudSync();
  }
  function nextWave() {
    G.wave++;
    const w = WAVES[G.mode === 'attract' ? G.wave % 3 : G.wave];
    if (w.boss) {
      G.boss = { hp: 2100, max: 2100, x: 0, z: -4, vx: 0, vz: 0, cd: 2, add: 6, charge: 0, step: -1, kx: 0 };
      boss.root.visible = true; boss.root.position.set(0, 0, -4); el.boss.hidden = false; G.shake = 1; sfx('hurt');
    }
    for (const type of ['chaser', 'ranged', 'tank']) for (let i = 0; i < (w[type] || 0); i++) G.queue.push({ type, at: G.t + 0.4 + i * (type === 'chaser' ? 0.55 : type === 'ranged' ? 1.3 : 2.4) + (type === 'chaser' ? 0 : 1.2) });
    say(w.boss ? 'Boss: ' + w.name : `Wave ${G.wave + 1}: ${w.name}`);
    el.wave.textContent = w.boss ? 'Boss' : `Wave ${G.wave + 1}`;
  }
  let sayT; const say = (m) => { banner.textContent = m; banner.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => banner.classList.remove('on'), 1900); };

  function hudSync() {
    el.hp.style.transform = `scaleX(${clamp(P.hp / 100, 0, 1)})`; el.hpN.textContent = Math.ceil(Math.max(0, P.hp));
    el.dash.style.transform = `scaleX(${clamp(1 - (P.dashReady - G.t) / P.dashCd, 0, 1)})`;
    el.score.textContent = G.score.toLocaleString();
    if (G.boss) el.bossBar.style.transform = `scaleX(${clamp(G.boss.hp / G.boss.max, 0, 1)})`;
  }

  /* collisions */
  const pushOut = (o, r) => {
    o.x = clamp(o.x, -HX + r, HX - r); o.z = clamp(o.z, -HZ + r, HZ - r);
    for (const [x, z, w, d] of WALLS) {
      const nx = clamp(o.x, x - w, x + w), nz = clamp(o.z, z - d, z + d), dx = o.x - nx, dz = o.z - nz, l = Math.hypot(dx, dz);
      if (l < r) { if (l > 0.001) { o.x = nx + dx / l * r; o.z = nz + dz / l * r; } else if (w - Math.abs(o.x - x) < d - Math.abs(o.z - z)) o.x = x + Math.sign(o.x - x || 1) * (w + r); else o.z = z + Math.sign(o.z - z || 1) * (d + r); }
    }
  };
  const inWall = (x, z) => Math.abs(x) > HX || Math.abs(z) > HZ || WALLS.some(([a, b, w, d]) => Math.abs(x - a) < w && Math.abs(z - b) < d);
  const sees = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.6); for (let i = 1; i < n; i++) if (inWall(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; };

  function fire(pool, x, z, a, speed, dmg, pierce = 0) {
    const b = pool.find((k) => !k.on); if (!b) return;
    Object.assign(b, { on: true, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, life: 2.4, dmg, pierce }); b.hit.length = 0;
    b.m.position.set(x, 0.95, z); b.m.visible = true;
  }
  const text = (x, y, z, s, c = '#ffe9a8', size = 18) => { if (juice) G.texts.push({ x, y, z, s, c, size, t: 0, dx: rand(-0.6, 0.6) }); };
  const v3 = new THREE.Vector3();
  function hurt(d, x, z) {
    if (P.inv > 0 || P.dashT > 0 || G.mode === 'over') return;
    P.inv = 0.45; if (juice) { G.shake = Math.min(1, G.shake + 0.55); G.stop = 0.05; bursts.emit(v3.set(P.x, 1, P.z), 0xffffff, 8, 5, 0.12, 0.05); }
    if (G.mode !== 'play') return;
    P.hp -= d; sfx('hurt'); stage.classList.remove('hurt'); void stage.offsetWidth; stage.classList.add('hurt');
    if (P.hp <= 0) end(false);
  }
  function killEnemy(e) {
    G.enemies.splice(G.enemies.indexOf(e), 1); e.root.visible = false; pools[e.type].push(e);
    if (juice) { bursts.emit(v3.set(e.x, 1, e.z), e.color, e.type === 'tank' ? 34 : 16, 8, 0.24, 0.08); G.shake = Math.min(1, G.shake + (e.type === 'tank' ? 0.45 : 0.16)); if (e.type === 'tank') G.stop = 0.06; }
    G.kills++; G.score += e.score; if (G.mode === 'play') sfx('kill');
  }

  function end(win) {
    G.mode = 'over'; stage.dataset.mode = 'over'; keys.clear(); mouse.down = false;
    if (win) G.score += 500 + Math.ceil(P.hp) * 5;
    const record = G.score > best; if (record) { best = G.score; try { localStorage.setItem('shipit-best', best); } catch {} }
    hudSync(); sfx(win ? 'win' : 'lose');
    if (!win) { hero.root.visible = false; bursts.emit(v3.set(P.x, 1, P.z), 0x1fc7e8, 60, 10, 0.26, 0.08); }
    setTimeout(() => {
      if (G.mode !== 'over') return;
      panel.innerHTML = `<h3>${win ? 'Build shipped' : 'Build failed'}</h3><p>${win ? 'You beat The Frame Drop at a steady 60 fps.' : `Wave ${G.wave + 1} got you. Try dashing through the bullets.`}</p>
        <p class="fp-score"><b>${G.score.toLocaleString()}</b> points, ${G.kills} bugs squashed${record ? '<em>New best</em>' : `<em>Best ${best.toLocaleString()}</em>`}</p>
        <div class="fp-row"><button class="key again">${win ? 'Play again' : 'Try again'}</button><button class="key alt leave">${win ? 'Go to contact' : 'Back to the page'}</button></div>`;
      panel.hidden = false; panel.querySelector('.again').onclick = () => { reset('play'); sfx('click'); stage.focus(); };
      panel.querySelector('.leave').onclick = () => { quit(); if (win) document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }); };
      panel.querySelector('.again').focus({ preventScroll: true });
    }, 800);
    if (win) on.win?.(G.score);
  }

  let choices = [];
  function offerUpgrades() {
    G.mode = 'upgrade'; stage.dataset.mode = 'upgrade'; keys.clear(); mouse.down = false; sfx('unlock');
    const bag = UPGRADES.filter((u) => u.id !== 'fix' || P.hp < 70); choices = [];
    while (choices.length < 3) { const u = bag.splice(Math.random() * bag.length | 0, 1)[0]; if (u.rare && Math.random() < 0.35 && bag.length > 3 - choices.length) { continue; } choices.push(u); }
    panel.innerHTML = '<h3>Choose an upgrade</h3><p>Click a card or press 1, 2 or 3</p><div class="fp-cards"></div>';
    choices.forEach((u, i) => { const b = $('button', 'fp-card' + (u.rare ? ' rare' : ''), `<span>${i + 1}</span><b>${u.name}</b><small>${u.text}</small>${u.rare ? '<em>Rare</em>' : ''}`); b.onclick = () => pick(i); panel.querySelector('.fp-cards').append(b); });
    panel.hidden = false;
  }
  function pick(i) {
    if (G.mode !== 'upgrade' || !choices[i]) return;
    choices[i].apply(P); P.hp = Math.min(100, P.hp + 20); sfx('coin');
    panel.hidden = true; G.mode = 'play'; stage.dataset.mode = 'play'; G.between = 0.6; stage.focus();
  }

  /* pause */
  let resumeMode = 'play';
  function pause() {
    if (G.mode !== 'play') return;
    G.mode = 'pause'; stage.dataset.mode = 'pause'; keys.clear(); mouse.down = false;
    panel.innerHTML = '<h3>Paused</h3><div class="fp-row"><button class="key again">Resume</button><button class="key alt leave">Quit</button></div>'; panel.hidden = false;
    panel.querySelector('.again').onclick = resume; panel.querySelector('.leave').onclick = quit; panel.querySelector('.again').focus({ preventScroll: true });
  }
  function resume() { G.mode = resumeMode; stage.dataset.mode = 'play'; panel.hidden = true; stage.focus(); }

  /* control */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.95), hitP = new THREE.Vector3();
  const nearest = () => { let b = null, bd = 1e9; for (const e of [...G.enemies, ...(G.boss ? [G.boss] : [])]) { const d = Math.hypot(e.x - P.x, e.z - P.z) + (sees(P.x, P.z, e.x, e.z) ? 0 : 14); if (d < bd) { bd = d; b = e; } } return b; };
  let padDash = false;
  function input() {
    const I = { x: 0, z: 0, yaw: P.yaw, fire: false, dash: false };
    if (G.mode === 'attract') {
      const n = nearest(); I.x = Math.cos(G.t * 0.7) * 0.9; I.z = Math.sin(G.t * 1.1) * 0.9;
      if (n) { const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz) || 1, k = d < 5 ? 1.4 : d > 8.5 ? -0.8 : 0; I.x += dx / d * k - dz / d * 0.6; I.z += dz / d * k + dx / d * 0.6; I.yaw = Math.atan2(-dx, -dz); I.fire = d < 13; I.dash = d < 2 && Math.random() < 0.06; }
      I.x -= P.x * 0.09; I.z -= P.z * 0.13; return I;
    }
    if (keys.has('KeyA') || keys.has('ArrowLeft')) I.x--; if (keys.has('KeyD') || keys.has('ArrowRight')) I.x++;
    if (keys.has('KeyW') || keys.has('ArrowUp')) I.z--; if (keys.has('KeyS') || keys.has('ArrowDown')) I.z++;
    if (stick.id !== null) { I.x = stick.x; I.z = stick.y; }
    let aimed = false;
    const pad = navigator.getGamepads?.()[0];
    if (pad) {
      const [lx, ly, rx, ry] = pad.axes;
      if (Math.hypot(lx, ly) > 0.2) { I.x = lx; I.z = ly; }
      if (Math.hypot(rx, ry) > 0.3) { I.yaw = Math.atan2(rx, ry); aimed = true; I.fire = true; }
      if (pad.buttons[7]?.pressed) I.fire = true;
      const d = pad.buttons[0]?.pressed; if (d && !padDash) I.dash = true; padDash = d;
    }
    if (touch || (!mouse.used && !aimed)) { const n = nearest(); if (n) { I.yaw = Math.atan2(n.x - P.x, n.z - P.z); I.fire = I.fire || touch || keys.has('KeyJ'); } }
    else if (!aimed) { ndc.set(mouse.x, mouse.y); ray.setFromCamera(ndc, cam); if (ray.ray.intersectPlane(plane, hitP)) I.yaw = Math.atan2(hitP.x - P.x, hitP.z - P.z); }
    I.fire = I.fire || mouse.down; I.dash = I.dash || keys.has('dash'); keys.delete('dash');
    return I;
  }

  function step(dt) {
    G.t += dt;
    const live = G.mode === 'play' || G.mode === 'attract';
    if (live) {
      /* waves */
      if (!G.boss && !G.enemies.length && !G.queue.length) {
        if (G.between > 0) { G.between -= dt; if (G.between <= 0) nextWave(); }
        else if (G.mode === 'attract') G.between = 1;
        else { offerUpgrades(); return; }
      }
      for (let i = G.queue.length - 1; i >= 0; i--) if (G.queue[i].at < G.t) {
        const { type } = G.queue.splice(i, 1)[0]; let x, z, n = 0;
        do { const side = Math.random() < 0.6; x = side ? (Math.random() < 0.5 ? -1 : 1) * (HX - 1) : rand(-HX + 1, HX - 1); z = side ? rand(-HZ + 1, HZ - 1) : (Math.random() < 0.5 ? -1 : 1) * (HZ - 1); } while (n++ < 12 && (Math.hypot(x - P.x, z - P.z) < 7 || inWall(x, z)));
        spawnEnemy(type, x, z);
      }
      /* player */
      const I = input(), l = Math.hypot(I.x, I.z), k = l > 1 ? 1 / l : 1;
      P.inv -= dt; P.cd -= dt; P.dashT -= dt; P.yaw = I.yaw;
      if (I.dash && G.t >= P.dashReady) {
        const a = l > 0.1 ? [I.x / l, I.z / l] : [Math.sin(P.yaw), Math.cos(P.yaw)]; [P.dx, P.dz] = a; P.dashT = 0.16; P.dashReady = G.t + P.dashCd;
        if (G.mode === 'play') sfx('dash'); if (juice) bursts.emit(v3.set(P.x, 0.6, P.z), 0x9beeff, 10, 4, 0.12, 0.05);
      }
      const tx = I.x * k * P.speed, tz = I.z * k * P.speed, m = 60 * dt;
      if (P.dashT > 0) { P.vx = P.dx * 22; P.vz = P.dz * 22; }
      else { const cap = Math.hypot(P.vx, P.vz) > P.speed * 1.3 ? 400 * dt : m; P.vx += clamp(tx - P.vx, -cap, cap); P.vz += clamp(tz - P.vz, -cap, cap); }
      P.x += P.vx * dt; P.z += P.vz * dt; pushOut(P, 0.45);
      if (I.fire && P.cd <= 0 && P.dashT <= 0) {
        P.cd = 1 / P.rate; hero.recoil = 1;
        for (let i = 0; i < P.shots; i++) { const a = P.yaw + (i - (P.shots - 1) / 2) * 0.14 + rand(-0.035, 0.035); fire(mine, P.x + Math.sin(P.yaw) * 0.9, P.z + Math.cos(P.yaw) * 0.9, a, 26, P.dmg, P.pierce); }
        if (G.mode === 'play') sfx('shoot');
      }
      /* enemies */
      for (const e of G.enemies) {
        e.born += dt; e.flash -= dt; e.cd -= dt;
        let dx = P.x - e.x, dz = P.z - e.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
        let mx = dx, mz = dz, sp = e.speed;
        if (e.type === 'ranged') {
          const los = sees(e.x, e.z, P.x, P.z);
          if (d < 4) { mx = -dx; mz = -dz; } else if (d < 9 && los) { mx = -dz * e.strafe; mz = dx * e.strafe; sp *= 0.45; }
          if (los && d < 11 && e.cd < 0) { e.cd = rand(1.3, 2.1); fire(theirs, e.x, e.z, Math.atan2(dx, dz) + rand(-0.08, 0.08), 9.5, e.dmg); }
        }
        for (const o of G.enemies) if (o !== e) { const ox = e.x - o.x, oz = e.z - o.z, r = e.r + o.r + 0.12, q2 = ox * ox + oz * oz; if (q2 < r * r && q2 > 0) { const s = (r - Math.sqrt(q2)) * 5; mx += ox * s; mz += oz * s; } }
        // steer around the blocks when the straight line is blocked
        if (inWall(e.x + dx * (e.r + 0.7), e.z + dz * (e.r + 0.7))) { mx = -dz * e.strafe * 1.3 + dx * 0.2; mz = dx * e.strafe * 1.3 + dz * 0.2; }
        const go = Math.min(1, e.born * 2);
        e.x += (mx * sp * go + e.kx) * dt; e.z += (mz * sp * go + e.kz) * dt; e.kx *= Math.exp(-9 * dt); e.kz *= Math.exp(-9 * dt);
        pushOut(e, e.r);
        if (d < e.r + 0.55 && e.born > 0.4) hurt(e.dmg);
      }
      /* boss */
      const B = G.boss;
      if (B) {
        B.cd -= dt; B.add -= dt; boss.flash -= dt;
        const rage = B.hp < B.max * 0.45; let dx = P.x - B.x, dz = P.z - B.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
        if (B.charge > 0) {
          B.charge -= dt;
          if (B.charge > 0.55) { B.cx = dx; B.cz = dz; } else { telegraph.visible = false; B.x += B.cx * 24 * dt; B.z += B.cz * 24 * dt; }
          if (B.charge <= 0 && juice) G.shake = 0.8;
        } else {
          B.x += dx * (rage ? 2.6 : 1.8) * dt; B.z += dz * (rage ? 2.6 : 1.8) * dt;
          if (B.cd < 0) {
            if (Math.random() < 0.4 && d > 4) { B.charge = 1.25; B.cx = dx; B.cz = dz; B.cd = 2.6; telegraph.visible = true; }
            else { const n = rage ? 18 : 13, o = Math.random(); for (let i = 0; i < n; i++) fire(theirs, B.x, B.z, o + i / n * Math.PI * 2, rage ? 8.5 : 7, 10); B.cd = rage ? 1.35 : 2; if (juice) G.shake = Math.max(G.shake, 0.3); }
          }
        }
        B.x = clamp(B.x, -HX + 2, HX - 2); B.z = clamp(B.z, -HZ + 2, HZ - 2);
        if (B.add < 0) { B.add = rage ? 6.5 : 8.5; for (let i = 0; i < 3; i++) G.queue.push({ type: rage && i === 0 ? 'ranged' : 'chaser', at: G.t + i * 0.3 }); }
        const f = Math.floor(G.t * 9);
        if (f !== B.step) { B.step = f; boss.root.position.set(B.x, 0, B.z); boss.body.rotation.y = Math.atan2(dx, dz); }  // it really does drop frames
        boss.animate(G.t);
        if (telegraph.visible) { const a = Math.atan2(B.cx, B.cz); telegraph.rotation.set(-Math.PI / 2, a, 0, 'YXZ'); telegraph.scale.set(3.2, 14, 1); telegraph.position.set(B.x + B.cx * 7, 0.04, B.z + B.cz * 7); telegraph.material.opacity = 0.18 + Math.abs(Math.sin(G.t * 16)) * 0.25; }
        if (d < 2.2) hurt(20);
      }
    }
    /* bullets */
    for (const b of mine) {
      if (!b.on) continue;
      const p = b.m.position; p.x += b.vx * dt; p.z += b.vz * dt; b.life -= dt;
      if (b.life < 0 || inWall(p.x, p.z)) { b.on = b.m.visible = false; if (juice) bursts.emit(p, 0xfff3b0, 3, 3, 0.08, 0.05); continue; }
      for (const e of G.enemies) {
        if (b.hit.includes(e) || Math.hypot(e.x - p.x, e.z - p.z) > e.r + 0.24) continue;
        const crit = Math.random() < 0.12, d = Math.round(b.dmg * (crit ? 2 : 1)); e.hp -= d; e.flash = 0.08; b.hit.push(e);
        const w = 30 / Math.max(30, e.maxHp); if (juice) { e.kx += b.vx * 0.28 * w; e.kz += b.vz * 0.28 * w; }
        text(e.x, e.r * 2 + e.l + 0.3, e.z, d, crit ? '#ffb02e' : '#fff', crit ? 26 : 17);
        if (e.hp <= 0) killEnemy(e); else if (G.mode === 'play') sfx('hit');
        if (b.pierce-- <= 0) { b.on = b.m.visible = false; } break;
      }
      const B = G.boss;
      if (b.on && B && Math.hypot(boss.root.position.x - p.x, boss.root.position.z - p.z) < 1.9) {
        const crit = Math.random() < 0.12, d = Math.round(b.dmg * (crit ? 2 : 1)); B.hp -= d; boss.flash = 0.06; b.on = b.m.visible = false; if (G.mode === 'play') sfx('hit');
        text(p.x, 3.4, p.z, d, crit ? '#ffb02e' : '#fff', crit ? 28 : 18);
        if (B.hp <= 0) { G.boss = null; boss.root.visible = false; telegraph.visible = false; el.boss.hidden = true; G.shake = 1; for (let i = 0; i < 6; i++) bursts.emit(v3.set(B.x + rand(-1, 1), 1 + i * 0.5, B.z + rand(-1, 1)), i % 2 ? 0xd42a4c : 0xffd23f, 45, 12, 0.4, 0.1); G.queue.length = 0; [...G.enemies].forEach(killEnemy); theirs.forEach((k) => { k.on = k.m.visible = false; }); end(true); }
      }
    }
    for (const b of theirs) {
      if (!b.on) continue;
      const p = b.m.position; p.x += b.vx * dt; p.z += b.vz * dt; b.life -= dt;
      if (b.life < 0 || inWall(p.x, p.z)) { b.on = b.m.visible = false; continue; }
      if (live && Math.hypot(P.x - p.x, P.z - p.z) < 0.6 && P.dashT <= 0) { hurt(b.dmg); b.on = b.m.visible = false; }
    }
  }

  const camP = new THREE.Vector3(0, 21, 12.5);
  function present(dt) {
    hero.root.position.set(P.x, 0, P.z);
    const sp = Math.hypot(P.vx, P.vz), won = G.mode === 'over';
    hero.root.rotation.y = P.yaw; if (won && !hero.emote && hero.root.visible) hero.play('dance');
    animateHero(hero, dt, G.t, { speed: won ? 0 : clamp(sp / 8, 0, 1), aim: !won });
    hero.body.visible = !(P.inv > 0 && Math.floor(G.t * 24) % 2) || G.mode === 'over';
    for (const e of G.enemies) {
      e.root.position.set(e.x, 0, e.z); e.root.rotation.y = Math.atan2(P.x - e.x, P.z - e.z);
      const b = Math.min(1, e.born * 3.5); e.root.scale.setScalar(Math.max(0.01, b * (1 + (juice && e.flash > 0 ? 0.13 : 0))));
      e.body.position.y = Math.abs(Math.sin(G.t * 8 + e.seed)) * 0.13; e.body.rotation.z = Math.sin(G.t * 8 + e.seed) * 0.09;
      e.mat.emissive.setScalar(juice && e.flash > 0 ? 0.85 : 0);
    }
    boss.mat.emissive.setScalar(juice && boss.flash > 0 ? 0.7 : 0);
    bursts.update(dt);
    G.shake = Math.max(0, G.shake - dt * 1.6);
    const s2 = juice ? G.shake * G.shake : 0, zoom = cam.aspect < 1 ? 1.5 : cam.aspect < 1.5 ? 1.15 : 1;
    const follow = cam.aspect < 1.2 ? 0.85 : 0.3;
    camP.set(P.x * follow, 21 * zoom, P.z * 0.3 + 12.5 * zoom); cam.position.lerp(camP, 1 - Math.exp(-6 * dt));
    cam.rotation.set(-Math.atan2(21, 12), 0, 0);
    cam.position.x += Math.sin(G.t * 71) * s2 * 0.7; cam.position.y += Math.sin(G.t * 83) * s2 * 0.5; cam.rotation.z = Math.sin(G.t * 59) * s2 * 0.035;
    renderer.render(scene, cam);
    /* overlay text */
    g2.clearRect(0, 0, W, H); g2.textAlign = 'center'; g2.lineJoin = 'round';
    for (let i = G.texts.length - 1; i >= 0; i--) {
      const n = G.texts[i]; n.t += dt; if (n.t > 0.7) { G.texts.splice(i, 1); continue; }
      v3.set(n.x + n.dx * n.t * 2, n.y + n.t * 2.4 - n.t * n.t * 2, n.z).project(cam);
      const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H, k = n.t < 0.08 ? 0.6 + n.t * 8 : 1.2 - Math.min(0.2, n.t);
      g2.globalAlpha = Math.min(1, (0.7 - n.t) * 4); g2.font = `${Math.round(n.size * k)}px "Dela Gothic One", Impact, sans-serif`;
      g2.lineWidth = 5; g2.strokeStyle = '#070a14'; g2.strokeText(n.s, x, y); g2.fillStyle = n.c; g2.fillText(n.s, x, y);
    }
    g2.globalAlpha = 1;
    for (const e of G.enemies) if (e.hp < e.maxHp && e.type === 'tank') { v3.set(e.x, 2.9, e.z).project(cam); const x = (v3.x + 1) / 2 * W, y = (1 - v3.y) / 2 * H; g2.fillStyle = '#070a14'; g2.fillRect(x - 23, y - 4, 46, 8); g2.fillStyle = '#f2a20c'; g2.fillRect(x - 21, y - 2, 42 * e.hp / e.maxHp, 4); }
  }

  let W = 1, H = 1;
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight; if (!W || !H) return;
    renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
    const d = Math.min(devicePixelRatio, 2); fx.width = W * d; fx.height = H * d; g2.setTransform(d, 0, 0, d, 0, 0);
  }
  new ResizeObserver(resize).observe(stage);

  let last = 0, hudT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = Math.min((now - last) / 1000, 0.05); last = now;
    if (raw <= 0 || (!visible && !playing) || document.hidden) return;
    if (G.mode === 'pause' || G.mode === 'upgrade') { present(0.0001); return; }
    let dt = raw; if (G.stop > 0) { G.stop -= raw; dt = raw * 0.05; }
    step(dt); present(dt);
    if ((hudT += raw) > 0.05) { hudT = 0; hudSync(); }
  }
  requestAnimationFrame((n) => { last = n; loop(n + 16); });

  /* start and quit: the stage moves to <body> and fills the window */
  let playing = false, home = null;
  function start() {
    if (playing) return;
    playing = true; home = stage.parentNode; document.body.append(stage); stage.classList.add('playing'); document.documentElement.classList.add('locked');
    mouse.used = false; reset('play'); resize(); stage.focus({ preventScroll: true }); sfx('unlock'); on.play?.(true);
  }
  function quit() {
    if (!playing) return;
    playing = false; home.append(stage); stage.classList.remove('playing', 'hurt'); document.documentElement.classList.remove('locked');
    reset('attract'); resize(); on.play?.(false); home.querySelector('.start')?.focus({ preventScroll: true });
  }

  const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyJ'];
  addEventListener('keydown', (e) => {
    if (!playing) return;
    if (e.code === 'Escape') { e.preventDefault(); G.mode === 'pause' ? resume() : pause(); return; }
    if (G.mode === 'upgrade' && /^(Digit|Numpad)[123]$/.test(e.code)) { pick(+e.code.slice(-1) - 1); return; }
    if (G.mode !== 'play') return;
    if (MOVE.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
    if ((e.code === 'Space' || e.code.startsWith('Shift')) && !e.repeat) { keys.add('dash'); e.preventDefault(); }
    else if (e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { if (playing) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) pause(); });

  const track = (e) => { const r = stage.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * 2 - 1; mouse.y = 1 - (e.clientY - r.top) / r.height * 2; };
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (e.pointerId !== stick.id) return;
      let x = (e.clientX - stick.ox) / 46, y = (e.clientY - stick.oy) / 46; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      stick.x = x; stick.y = y; joy.firstChild.style.transform = `translate(${x * 34}px,${y * 34}px)`;
    } else { mouse.used = true; track(e); }
  });
  stage.addEventListener('pointerdown', (e) => {
    if (!playing || e.target.closest('button,.fight-panel')) return;
    if (e.pointerType === 'touch') { if (stick.id === null) { Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 }); joy.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;opacity:1`; stage.setPointerCapture(e.pointerId); } }
    else { mouse.used = true; mouse.down = true; track(e); }
  });
  const up = (e) => { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; joy.style.opacity = 0; joy.firstChild.style.transform = ''; } mouse.down = false; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  stage.addEventListener('contextmenu', (e) => playing && e.preventDefault());
  dashBtn.addEventListener('pointerdown', () => keys.add('dash'));
  hud.querySelector('.quit').onclick = quit;
  el.juice.onclick = () => { juice = !juice; el.juice.setAttribute('aria-pressed', juice); el.juice.textContent = `Game feel: ${juice ? 'on' : 'off'}`; if (playing) stage.focus(); };

  reset('attract'); resize();
  return { start, quit, setVisible: (v) => { visible = v; }, setSkin: (s) => hero.setSkin(s), state: G, player: () => P, isPlaying: () => playing };
}
