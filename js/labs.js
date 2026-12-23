// Small interactive demos: memory cards, enemy AI, event bus, prefab export, skill tree.
import { sfx } from './sfx.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- memory cards ---------- */
const ICONS = {
  Gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4l.6 4a2 2 0 0 1-3.6 1.2L16 15H8l-2 2.2A2 2 0 0 1 2.4 16L3 12a4 4 0 0 1 4-4zM7.5 10.5v3M6 12h3M15.5 11h.01M17.5 13h.01"/>',
  Trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 5 4 5M17 6h3.5c0 3-1.5 5-4 5M12 14v4M8 20h8"/>',
  Heart: '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1.5A4 4 0 0 1 20 9c0 6-8 11-8 11z"/>',
  Sword: '<path d="M20 4l-9 9M20 4h-4l-7 7 2 2 2 2 7-7zM6 12l6 6M4 20l4-4"/>',
  Bug: '<path d="M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM12 9v10M8 11H4M8 15H4M16 11h4M16 15h4M9 5L7.5 3M15 5l1.5-2"/>',
  Star: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>',
};
export function memory(onWin) {
  const grid = $('.mem-grid'); let open = [], moves = 0, pairs = 0, lock = false;
  function deal() {
    open = []; moves = pairs = 0; lock = false; stat();
    const deck = Object.keys(ICONS).flatMap((k) => [k, k]);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [deck[i], deck[j]] = [deck[j], deck[i]]; }
    grid.innerHTML = '';
    deck.forEach((name, i) => {
      const b = document.createElement('button'); b.className = 'card'; b.setAttribute('aria-label', `Card ${i + 1}, face down`);
      b.innerHTML = `<span class="back">?</span><span class="front"><svg viewBox="0 0 24 24">${ICONS[name]}</svg></span>`;
      b.onclick = () => flip(b, name, i); grid.append(b);
    });
  }
  const stat = () => { $('#memMoves').textContent = moves; $('#memPairs').textContent = pairs; };
  function flip(b, name, i) {
    if (lock || b.classList.contains('up')) return;
    b.classList.add('up'); b.setAttribute('aria-label', `Card ${i + 1}, ${name}`); sfx('flip'); open.push([b, name, i]);
    if (open.length < 2) return;
    moves++; const [x, y] = open; open = [];
    if (x[1] === y[1]) { pairs++; setTimeout(() => { x[0].classList.add('done'); y[0].classList.add('done'); sfx('coin'); }, 260); if (pairs === 6) setTimeout(() => { sfx('win'); onWin(moves); }, 600); }
    else { lock = true; setTimeout(() => { x[0].classList.add('no'); y[0].classList.add('no'); sfx('bad'); }, 420); setTimeout(() => { [x, y].forEach((c) => { c[0].classList.remove('up', 'no'); c[0].setAttribute('aria-label', `Card ${c[2] + 1}, face down`); }); lock = false; }, 950); }
    stat();
  }
  $('#memReset').onclick = () => { deal(); sfx('click'); };
  deal();
}

/* ---------- enemy AI: numbers and rules from Enemy.cs ---------- */
export function enemyAI(onAll) {
  const cv = $('#ai'), c = cv.getContext('2d'), read = $('.ai-read'), items = $$('.states li');
  const ATTACK = 9, RETREAT = 4, HYST = 1.15, SPEED = 3.5, TURN = 540 * Math.PI / 180, MW = 28;
  const COL = { Chase: '#ffd23f', Attack: '#ff5a62', Retreat: '#5ce6b8' };
  let W, H, S, MH = 19, visible = false, state = 'Chase', cd = 0, last = 0, shownT = 0; const seen = new Set();
  const p = { x: 7, z: 14 }, e = { x: 20, z: 5, a: 0 }, wall = { x: 12.2, z: 6, w: 1.4, d: 7 }, shots = [];
  const fit = () => { const d = Math.min(devicePixelRatio, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; S = W / MW; MH = H / S; c.setTransform(d, 0, 0, d, 0, 0); };
  new ResizeObserver(fit).observe(cv); fit();
  const inBox = (x, z, m = 0) => x > wall.x - m && x < wall.x + wall.w + m && z > wall.z - m && z < wall.z + wall.d + m;
  const los = () => { for (let i = 1; i < 60; i++) if (inBox(e.x + (p.x - e.x) * i / 60, e.z + (p.z - e.z) * i / 60)) return false; return true; };
  const keep = (o, r) => {
    o.x = Math.max(r, Math.min(MW - r, o.x)); o.z = Math.max(r, Math.min(MH - r, o.z));
    if (inBox(o.x, o.z, r)) { const d = [[o.x - (wall.x - r), -1, 0], [wall.x + wall.w + r - o.x, 1, 0], [o.z - (wall.z - r), 0, -1], [wall.z + wall.d + r - o.z, 0, 1]].sort((a, b) => a[0] - b[0])[0]; o.x += d[0] * d[1]; o.z += d[0] * d[2]; }
  };
  let drag = false;
  const move = (ev) => { const r = cv.getBoundingClientRect(); p.x = (ev.clientX - r.left) / S; p.z = (ev.clientY - r.top) / S; keep(p, 0.7); };
  cv.addEventListener('pointerdown', (ev) => { drag = true; cv.setPointerCapture(ev.pointerId); move(ev); }); cv.addEventListener('pointermove', (ev) => drag && move(ev));
  ['pointerup', 'pointercancel'].forEach((n) => cv.addEventListener(n, () => { drag = false; }));
  cv.addEventListener('keydown', (ev) => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (k) { ev.preventDefault(); p.x += k[0] * 0.6; p.z += k[1] * 0.6; keep(p, 0.7); } });
  new IntersectionObserver(([x]) => { visible = x.isIntersecting; }).observe(cv);

  function step(dt) {
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 0.01, clear = los();
    const range = state === 'Attack' ? ATTACK * HYST : ATTACK, next = d < RETREAT ? 'Retreat' : d <= range && clear ? 'Attack' : 'Chase';
    if (next !== state) { state = next; shownT = 1; }
    if (!seen.has(state) && drag) { seen.add(state); if (seen.size === 3) onAll(); }
    let want = Math.atan2(dz, dx), mx = 0, mz = 0;
    if (state === 'Retreat') { mx = -dx / d; mz = -dz / d; }
    if (state === 'Chase') {
      let tx = p.x, tz = p.z;                             // walk around the wall's nearest useful corner
      if (!clear) { const m = 1.2, cs = [wall.z - m, wall.z + wall.d + m].flatMap((z) => [[wall.x - m, z], [wall.x + wall.w + m, z]]).filter(([, z]) => z > 0.6 && z < MH - 0.6);
        const free = (ax, az, bx, bz) => { for (let i = 1; i < 40; i++) if (inBox(ax + (bx - ax) * i / 40, az + (bz - az) * i / 40, 0.5)) return false; return true; };
        const best = cs.filter(([x, z]) => free(e.x, e.z, x, z) && Math.hypot(x - e.x, z - e.z) > 0.25).map(([x, z]) => [Math.hypot(x - e.x, z - e.z) + Math.hypot(x - p.x, z - p.z) + (free(x, z, p.x, p.z) ? 0 : 3), x, z]).sort((a, b) => a[0] - b[0])[0]; if (best) { tx = best[1]; tz = best[2]; } }
      const l = Math.hypot(tx - e.x, tz - e.z) || 1; mx = (tx - e.x) / l; mz = (tz - e.z) / l; want = Math.atan2(mz, mx);
    }
    e.x += mx * SPEED * dt; e.z += mz * SPEED * dt; keep(e, 0.62);
    const diff = Math.atan2(Math.sin(want - e.a), Math.cos(want - e.a)); e.a += Math.max(-TURN * dt, Math.min(TURN * dt, diff));
    cd -= dt; if (state === 'Attack' && Math.abs(diff) < 10 * Math.PI / 180 && cd < 0) { cd = 0.8; shots.push({ x: e.x + Math.cos(e.a), z: e.z + Math.sin(e.a), a: e.a, t: 0 }); }
    for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.x += Math.cos(s.a) * 12 * dt; s.z += Math.sin(s.a) * 12 * dt; if ((s.t += dt) > 2 || inBox(s.x, s.z) || Math.hypot(s.x - p.x, s.z - p.z) < 0.7) shots.splice(i, 1); }
    items.forEach((li) => li.classList.toggle('on', li.dataset.s === state));
    read.textContent = `Distance ${d.toFixed(1)} m, line of sight ${clear ? 'clear' : 'blocked'}`;
    return { clear };
  }
  const circle = (x, z, r, fill, stroke, w = 2, dash = []) => { c.beginPath(); c.arc(x * S, z * S, r * S, 0, 7); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = w; c.setLineDash(dash); c.stroke(); c.setLineDash([]); } };
  function draw({ clear }) {
    c.fillStyle = '#333a4e'; c.fillRect(0, 0, W, H); c.strokeStyle = '#3f4760'; c.lineWidth = 1;
    for (let i = 2; i < MW; i += 2) { c.beginPath(); c.moveTo(i * S, 0); c.lineTo(i * S, H); if (i < MH) { c.moveTo(0, i * S); c.lineTo(W, i * S); } c.stroke(); }
    circle(e.x, e.z, state === 'Attack' ? ATTACK * HYST : ATTACK, COL[state] + '18', COL.Attack, 2, [7, 6]); circle(e.x, e.z, RETREAT, null, COL.Retreat, 2, [4, 5]);
    c.beginPath(); c.moveTo(e.x * S, e.z * S); c.lineTo(p.x * S, p.z * S); c.strokeStyle = clear ? '#ffffff' : '#ff5a62'; c.lineWidth = 2; c.setLineDash(clear ? [] : [4, 6]); c.globalAlpha = 0.65; c.stroke(); c.globalAlpha = 1; c.setLineDash([]);
    c.fillStyle = '#11162a'; c.fillRect(wall.x * S - 3, wall.z * S - 3, wall.w * S + 6, wall.d * S + 6); c.fillStyle = '#76809c'; c.fillRect(wall.x * S, wall.z * S, wall.w * S, wall.d * S);
    shots.forEach((s) => circle(s.x, s.z, 0.25, '#ff9ae0', '#070a14'));
    c.save(); c.translate(e.x * S, e.z * S); c.rotate(e.a); c.fillStyle = '#070a14'; c.fillRect(0.2 * S, -0.2 * S, 1.05 * S, 0.4 * S); c.restore(); circle(e.x, e.z, 0.66, '#b45af2', '#070a14', 3);
    circle(p.x, p.z, 0.7, '#1fc7e8', '#070a14', 3); circle(p.x, p.z, 1.05 + Math.sin(last / 300) * 0.08, null, '#1fc7e8', 2);
    c.font = `700 ${Math.max(14, S * 0.75)}px Onest, sans-serif`; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = '#070a14'; c.fillStyle = COL[state]; const y = Math.max(20, (e.z - 1.2) * S); c.lineJoin = 'round'; c.strokeText(state, e.x * S, y); c.fillText(state, e.x * S, y);
  }
  requestAnimationFrame(function loop(n) { requestAnimationFrame(loop); const dt = Math.min((n - last) / 1000, 0.05); last = n; if (visible && dt > 0) draw(step(dt)); });
}

/* ---------- event bus: real events and subscribers from the project ---------- */
const SUBS = ['GameAudio', 'GameFeel', 'DamageNumbers', 'GameSession', 'GameHud', 'UpgradeSystem'];
const EVENTS = [
  ['Enemy hit', 'Health.AnyDamaged?.Invoke(this, applied);', { GameAudio: 'Plays the hit sound', GameFeel: 'Flash, shake, particles', DamageNumbers: 'Pops up the number' }, 'hit'],
  ['Enemy killed', 'Enemy.Killed?.Invoke(this);', { GameSession: 'Counts the kill', GameAudio: 'Plays the death sound', GameFeel: 'Particle burst' }, 'kill'],
  ['Wave cleared', 'WaveCompleted?.Invoke(number);', { UpgradeSystem: 'Rolls three upgrades' }, 'unlock'],
  ['Shot fired', 'AnyFired?.Invoke(this);', { GameAudio: 'Plays the shot sound' }, 'shoot'],
  ['Game over', 'GameOver?.Invoke();', { GameAudio: 'Plays the ending sound', GameHud: 'Shows the results screen' }, 'lose'],
];
export function eventBus() {
  const btns = $('.bus-btns'), code = $('.bus-code'), list = $('.bus-subs');
  list.innerHTML = SUBS.map((s) => `<li data-s="${s}"><b>${s}</b><span></span></li>`).join('');
  EVENTS.forEach(([name, line, subs, sound]) => {
    const b = document.createElement('button'); b.className = 'key small alt'; b.textContent = name;
    b.onclick = () => {
      code.textContent = line; sfx(sound); $$('li', list).forEach((li) => { li.classList.remove('on'); $('span', li).textContent = ''; }); void list.offsetWidth;
      Object.entries(subs).forEach(([s, t], i) => setTimeout(() => { const li = $(`[data-s=${s}]`, list); if (code.textContent !== line) return; li.classList.add('on'); $('span', li).textContent = t; }, 90 + i * 110));
    };
    btns.append(b);
  });
}

/* ---------- figma to prefab ---------- */
export function prefab(onExport) {
  const FW = 480, FH = 270, box = $('#figma'), out = $('#prefab');
  const L = [['Title', 140, 20, 200, 44, '#fff7e0'], ['Hero', 60, 120, 76, 96, '#1fc7e8'], ['Coin', 330, 96, 48, 48, '#ffc42e'], ['PlayButton', 180, 200, 120, 46, '#ff9a3d']].map(([name, x, y, w, h, c]) => ({ name, x, y, w, h, c }));
  let moved = null, exported = false;
  const place = (l) => { l.el.style.cssText = `left:${l.x / FW * 100}%;top:${l.y / FH * 100}%;width:${l.w / FW * 100}%;height:${l.h / FH * 100}%;background:${l.c}`; };
  const shift = (l, x, y) => { l.x = Math.round(Math.max(0, Math.min(FW - l.w, x))); l.y = Math.round(Math.max(0, Math.min(FH - l.h, y))); place(l); moved = l; $$('button', box).forEach((b) => b.classList.toggle('sel', b === l.el)); if (exported) render(false); };
  function render(anim) {
    // Figma measures from the top left; a centred Cocos node measures from the middle with y pointing up.
    const lines = ['{ "name": "GameScreen",', '  "children": ['];
    L.forEach((l, i) => { const x = l.x + l.w / 2 - FW / 2, y = FH / 2 - (l.y + l.h / 2), m = moved === l ? ['<mark>', '</mark>'] : ['', '']; lines.push(`    { "name": "${l.name}",`, `      "position": ${m[0]}[${x}, ${y}, 0]${m[1]},`, `      "contentSize": [${l.w}, ${l.h}] }${i < 3 ? ',' : ''}`); });
    lines.push('  ]', '}'); out.innerHTML = lines.map((s, i) => `<span class="${anim ? 'line' : ''}" style="animation-delay:${i * 35}ms">${s}</span>`).join('\n');
  }
  L.forEach((l) => {
    const b = l.el = document.createElement('button'); b.textContent = l.name === 'PlayButton' ? 'Play' : l.name; b.setAttribute('aria-label', `${l.name} layer. Drag, or use arrow keys to move.`); box.append(b); place(l);
    let o = null;
    b.addEventListener('pointerdown', (e) => { o = [e.clientX, e.clientY, l.x, l.y]; b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointermove', (e) => { if (!o) return; const k = FW / box.clientWidth; shift(l, o[2] + (e.clientX - o[0]) * k, o[3] + (e.clientY - o[1]) * k); });
    ['pointerup', 'pointercancel'].forEach((n) => b.addEventListener(n, () => { o = null; }));
    b.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (k) { e.preventDefault(); shift(l, l.x + k[0], l.y + k[1]); } });
  });
  out.textContent = 'Nothing exported yet.';
  $('#export').onclick = () => { exported = true; render(true); sfx('unlock'); onExport(); };
}

/* ---------- skill tree ---------- */
const TREE = [
  ['Engines', '#2fd4f2', [['Cocos Creator', 'My main engine at SplashLearn: 15 Grammar templates and Flip-N-Find, shipped to web, iOS and Android.'], ['Cocos2d-JS', 'Production learning games, and the older codebases that had to stay backward compatible.'], ['Unity 6', 'Arena: URP, NavMesh, Input System, UI Toolkit, ScriptableObjects and the Unity Test Framework.'], ['Three.js', 'This site: the world you’re running through and the boss fight.']]],
  ['Code', '#ffd23f', [['TypeScript', 'Gameplay code in Cocos Creator, plus editor extensions.'], ['JavaScript', 'Cocos2d-JS games, and everything on this page.'], ['C#', 'All of Arena’s gameplay, AI, saving, UI and build tooling.'], ['HLSL', 'Arena’s custom toon shader for URP.'], ['C and C++', 'Where I learned data structures: 1500+ problems solved.']]],
  ['Craft', '#ff5a62', [['Multiplayer', 'Features for real-time, multi-player games at SplashLearn.'], ['Spine animation', 'Character and UI animation in SplashLearn games.'], ['Physics, SFX, VFX', 'Game feel at SplashLearn, and screen shake, knockback and synthesised sound in Arena.'], ['Performance', 'Object pooling, spritesheets, scale-9 sprites, compressed assets and lazy loading. Arena runs with zero garbage per frame in combat.'], ['Responsive layouts', 'One game that fits iPhone, iPad and desktop.']]],
  ['Ship and learn', '#5ce6b8', [['A/B testing', 'Raised completion rates by 20–40% across two game categories.'], ['Mixpanel', 'Tracked gameplay, completion rates and errors in live games.'], ['AI agents', 'Built agents and agentic workflows that take over repetitive game development tasks.'], ['Claude Code', 'Speeds up feature work, from Figma layouts to generated prefabs.'], ['Git, Jenkins, Jira', 'Daily tools for reviews, builds and releases across stages.']]],
];
export function skillTree() {
  const root = $('.branches'), info = $('.skill-info');
  TREE.forEach(([name, col, nodes], bi) => {
    const d = document.createElement('div'); d.className = 'branch'; d.style.setProperty('--c', col); d.innerHTML = `<h3>${name}</h3><ul></ul>`;
    nodes.forEach(([n, t], i) => {
      const li = document.createElement('li'), b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', 'false');
      const pick = () => { $$('button', root).forEach((x) => x.setAttribute('aria-pressed', x === b)); info.innerHTML = `<b>${n}</b><br>${t}`; };
      b.onclick = () => { pick(); sfx('click'); }; li.append(b); $('ul', d).append(li); if (!bi && !i) pick();
    });
    root.append(d);
  });
}
