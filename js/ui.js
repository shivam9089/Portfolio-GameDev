// Page glue: HUD, achievements, dialogs, skins, sound and the Unity frame.
import { memory, enemyAI, eventBus, prefab, skillTree } from './labs.js';
import { sfx, setSound, setKey } from './sfx.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('srg-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('srg-' + k, JSON.stringify(v)); } catch {} } };

const LEVELS = [
  ['home', 'Spawn point', 'Start here', '#2fd4f2'], ['player', 'Player select', 'About me', '#5ce6b8'], ['campaign', 'The campaign', 'Experience', '#ffd23f'], ['arena', 'Arena', 'Unity game', '#ff5a62'],
  ['forge', 'The tool forge', 'AI and tools', '#ff9a3d'], ['skills', 'Skill tree', 'Skills, education', '#b98cff'], ['boss', 'Boss fight', 'Playable', '#ff5277'], ['contact', 'Join the party', 'Contact', '#ffd23f'],
];
let world = null, fight = null, level = 0, coins = 0, bugsShot = 0;

/* ---------- achievements ---------- */
const TROPHIES = {
  spawn: ['Left the spawn point', 'Reach level 1'], skin: ['Fashion check', 'Change skin'], bugs: ['Pest control', 'Shoot all 7 bugs hiding beside the bridges'],
  coins: ['Pocket money', 'Collect all 35 coins'], memory: ['Perfect recall', 'Finish the memory game'], arena: ['Insert coin', 'Start Arena in the page'],
  ai: ['Mind reader', 'Put the enemy in all three states'], prefab: ['Pipeline green', 'Export a prefab'], boss: ['Solid 60', 'Beat The Frame Drop'],
  end: ['Roll credits', 'Reach the last level'], secret: ['Old school', 'Enter a certain famous code'],
};
const got = new Set(store.get('trophies', []).filter((k) => TROPHIES[k]));
function toast(title, text) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = `<b>${title}</b>${text}`; $('.toasts').append(t);
  setTimeout(() => t.classList.add('bye'), 3600); setTimeout(() => t.remove(), 4000);
}
function drawTrophies() {
  $('#trophyCount').textContent = got.size;
  $('.trophy-list').innerHTML = Object.entries(TROPHIES).map(([k, [n, d]]) => `<li class="${got.has(k) ? 'got' : ''}"><b>${n}${got.has(k) ? '<span class="sr"> (unlocked)</span>' : ''}</b><span>${d}</span></li>`).join('');
  $('.run-stats').textContent = `This run: ${coins} of 35 coins, ${bugsShot} of 7 bugs, ${got.size} of ${Object.keys(TROPHIES).length} achievements.`;
}
function award(k) {
  if (got.has(k)) return;
  const hadGold = goldOpen(); got.add(k); store.set('trophies', [...got]); drawTrophies(); toast('Achievement unlocked', TROPHIES[k][0]); sfx('unlock');
  if ((k === 'boss' || k === 'secret') && !hadGold) { drawSkins(); toast('Gold skin unlocked', 'Put it on in Player select'); }
}
const goldOpen = () => got.has('boss') || got.has('secret');

/* ---------- skins ---------- */
let skin = store.get('skin', 'arena'); if (skin === 'gold' && !goldOpen()) skin = 'arena';
const SKIN_UI = { arena: ['Arena', '#1fc7e8', '#173a63'], ember: ['Ember', '#f0503c', '#4a1a2c'], moss: ['Moss', '#62c462', '#1c4238'], gold: ['Gold', '#ffc42e', '#5b3410'] };
function drawSkins() {
  $('.skins').innerHTML = Object.entries(SKIN_UI).map(([k, [n, a, b]]) => `<button data-skin="${k}" aria-pressed="${k === skin}" ${k === 'gold' && !goldOpen() ? 'aria-disabled="true"' : ''} style="--a:${a};--b:${b}"><i></i>${n}</button>`).join('');
}
$('.skins').addEventListener('click', (e) => {
  const b = e.target.closest('[data-skin]'); if (!b) return;
  if (b.getAttribute('aria-disabled')) { $('.skin-note').textContent = 'Gold is locked. Beat the boss to earn it.'; sfx('bad'); return; }
  const changed = b.dataset.skin !== skin; skin = b.dataset.skin; store.set('skin', skin); drawSkins(); $(`[data-skin=${skin}]`).focus({ preventScroll: true });
  world?.setSkin(skin); fight?.setSkin(skin); sfx('flip'); if (changed) award('skin');
});
$('.emotes').addEventListener('click', (e) => { const b = e.target.closest('[data-emote]'); if (b) { world?.emote(b.dataset.emote); sfx(b.dataset.emote === 'flip' ? 'jump' : 'click'); } });
{ let x = null; const t = $('.turntable'); t.addEventListener('pointerdown', (e) => { x = e.clientX; t.setPointerCapture(e.pointerId); }); t.addEventListener('pointermove', (e) => { if (x !== null) { world?.spin((e.clientX - x) * 0.012); x = e.clientX; } }); ['pointerup', 'pointercancel'].forEach((n) => t.addEventListener(n, () => { x = null; })); }

/* ---------- level HUD ---------- */
$('.pips').innerHTML = LEVELS.map(() => '<i></i>').join('');
$('.level-list').innerHTML = LEVELS.map(([id, n, d, c]) => `<li style="--c:${c}"><a href="#${id}"><i></i>${n}<span>${d}</span></a></li>`).join('');
function setLevel(i) {
  level = i; const [, name, , col] = LEVELS[i];
  $('.level-name').textContent = name; document.documentElement.style.setProperty('--now', col); setKey(i);
  $$('.pips i').forEach((p, k) => { p.className = k === i ? 'here' : k < i ? 'done' : ''; });
  $$('.level-list a').forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  if (i > 0) award('spawn'); if (i === 7) award('end');
}
const goTo = (id) => document.getElementById(id).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
$('#press-start').onclick = () => { sfx('jump'); goTo('player'); };
$('[data-fight]').onclick = (e) => { e.preventDefault(); if (fight) fight.start(); else goTo('boss'); };

/* ---------- dialogs ---------- */
$$('[data-open]').forEach((b) => { b.onclick = () => { drawTrophies(); $('#' + b.dataset.open).showModal(); sfx('click'); }; });
$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close], a')) d.close(); }));
$('#wipe').onclick = () => { got.clear(); store.set('trophies', []); if (skin === 'gold') { skin = 'arena'; store.set('skin', skin); world?.setSkin(skin); fight?.setSkin(skin); } drawSkins(); drawTrophies(); };

/* ---------- sound, copy, tabs ---------- */
$('#sound').onclick = (e) => { const b = e.currentTarget, v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); setSound(v); if (v) sfx('unlock'); };
$('#copy').onclick = async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; sfx('coin'); } catch { b.textContent = b.dataset.copy; } setTimeout(() => { b.textContent = 'Copy address'; }, 2600); };
$('.shot-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $$('.shot-tabs button').forEach((x) => x.setAttribute('aria-pressed', x === b)); const i = $('.shot-view img'); i.src = b.dataset.src; i.alt = b.dataset.alt; sfx('click'); });

/* ---------- numbers count up once ---------- */
if (!reduced) {
  const io = new IntersectionObserver((es) => es.forEach(({ isIntersecting, target: n }) => {
    if (!isIntersecting) return; io.unobserve(n); const end = +n.dataset.count, t0 = performance.now();
    (function tick(t) { const k = Math.min(1, Math.max(0, (t - t0) / 900)); n.textContent = Math.round(end * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(tick); })(t0);
  }), { threshold: 0.8 });
  $$('[data-count]').forEach((n) => io.observe(n));
}

/* ---------- labs ---------- */
memory((moves) => { award('memory'); toast('All pairs found', `${moves} moves`); });
enemyAI(() => award('ai')); eventBus(); prefab(() => award('prefab')); skillTree();

/* ---------- Unity build: loads only on request ---------- */
const cab = $('#cab'), video = $('video', cab), touch = matchMedia('(pointer: coarse)').matches;
let frame = null;
new IntersectionObserver(([e]) => { if (e.isIntersecting && !frame && !reduced) video.play().catch(() => {}); else video.pause(); }, { threshold: 0.2 }).observe(cab);
if (touch) $('#arena-play').textContent = 'Load Arena anyway';
const pauseWorld = () => world?.pause(!!frame || !!fight?.isPlaying());
$('#arena-play').onclick = () => {
  frame = document.createElement('iframe'); frame.src = 'play/index.html'; frame.title = 'Arena, playable Unity build'; frame.allow = 'fullscreen; autoplay; gamepad';
  video.pause(); $('.cab-cover').hidden = true; $('.cab-tools').hidden = false; cab.prepend(frame); video.hidden = true; pauseWorld(); award('arena');
  frame.onload = () => frame?.contentWindow.focus();
};
$('#arena-quit').onclick = () => { frame?.remove(); frame = null; video.hidden = false; $('.cab-cover').hidden = false; $('.cab-tools').hidden = true; pauseWorld(); if (!reduced) video.play().catch(() => {}); $('#arena-play').focus({ preventScroll: true }); };
$('#arena-full').onclick = () => { frame?.requestFullscreen?.(); frame?.contentWindow.focus(); };
// Don't leave the 3D world frozen if someone scrolls on with Arena still open.
new IntersectionObserver(([e]) => { if (frame && !e.isIntersecting) $('#arena-quit').click(); }).observe(cab);

/* ---------- debug view, secret code, shooting ---------- */
const dbg = $('#debug'), dbgRead = $('.debug-read'); let debug = false;
const toggleDebug = () => { debug = !debug; dbg.setAttribute('aria-pressed', debug); dbgRead.hidden = !debug; world?.setDebug(debug); };
dbg.onclick = toggleDebug;
const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA']; let ci = 0;
addEventListener('keydown', (e) => {
  if (fight?.isPlaying() || $('dialog[open]')) return;
  ci = e.code === CODE[ci] ? ci + 1 : e.code === CODE[0] ? 1 : 0;
  if (ci === CODE.length) { ci = 0; award('secret'); drawSkins(); world?.emote('flip'); sfx('win'); }
  if (e.code === 'KeyG' && !e.metaKey && !e.ctrlKey && !e.altKey) toggleDebug();
});
let down = null;
addEventListener('pointerdown', (e) => { down = e.target.closest('a,button,dialog,.panel,.cab,.fight,.fight-home,.turntable,.bar,pre') ? null : [e.clientX, e.clientY]; });
addEventListener('click', (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 9 && !String(getSelection())) { world?.setNdc(e.clientX, e.clientY); world?.shoot(); } down = null; });
addEventListener('pointermove', (e) => { document.body.style.cursor = world?.overBug() && !e.target.closest('a,button') ? 'crosshair' : ''; }, { passive: true });

/* ---------- 3D, loaded last so the page works without it ---------- */
drawSkins(); drawTrophies(); setLevel(0);
try {
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) throw new Error('WebGL 2 unavailable'); gl.getExtension('WEBGL_lose_context')?.loseContext();
  await Promise.race([document.fonts.load('40px "Dela Gothic One"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
  const [{ createWorld }, { createFight }] = await Promise.all([import('./world.js'), import('./fight.js')]);
  world = createWorld($('#world'), { reduced, skin, on: {
    level: setLevel, shoot: () => sfx('shoot'), checkpoint: () => sfx('unlock'),
    coin: (n, all) => { coins = n; $('#coins').textContent = n; const c = $('.coins'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); sfx('coin'); if (n === all) award('coins'); drawTrophies(); },
    bug: (n, all) => { bugsShot = n; sfx('kill'); if (n === all) award('bugs'); else toast('Bug squashed', `${n} of ${all}`); drawTrophies(); },
    stats: (s) => { if (debug) dbgRead.textContent = `fps         ${s.fps}\ndraw calls  ${s.calls}\ntriangles   ${s.tris.toLocaleString()}\ngeometries  ${s.geos}\npath t      ${s.s.toFixed(3)}`; },
  } });
  document.documentElement.classList.add('ready');
  fight = createFight($('#fight'), { getSkin: () => skin, on: { play: pauseWorld, win: () => award('boss') } });
  new IntersectionObserver(([e]) => fight.setVisible(e.isIntersecting && !reduced)).observe($('.fight-home'));
  $('.fight-cover .start').onclick = () => fight.start();
  window.__game = { world, fight };
} catch (err) {
  console.warn('3D is off:', err); document.documentElement.classList.add('no-webgl');
}
