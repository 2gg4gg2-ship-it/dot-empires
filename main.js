// Точка входа: карта, бой и ТД. Перетаскивание и щипок двигают камеру, короткое касание — приказ.
import { generateMap, WORLD_W, WORLD_H, TEX_SIZE } from './map.js';
import { createRenderer } from './render.js';
import { createCamera } from './camera.js';
import { createSim, step, command, DT, TOWERS, TOTAL_WAVES, foot } from './sim.js';
import { drawBattle } from './battle.js';

const canvas = document.getElementById('game');
const fx = document.getElementById('fx');
const fxc = fx.getContext('2d');
const hud = document.getElementById('hud');
const bar = document.getElementById('bar');
const seed = Number(new URLSearchParams(location.search).get('seed')) || 12345;
const dpr = Math.min(window.devicePixelRatio || 1, 2);

let renderer, map;
try {
  renderer = createRenderer(canvas, WORLD_W, WORLD_H);
  map = generateMap(seed, Math.min(TEX_SIZE, renderer.maxTexture));
  renderer.uploadMap(map.canvas);
} catch (err) {
  hud.textContent = 'Ошибка: ' + err.message;
  throw err;
}

const cam = createCamera(WORLD_W, WORLD_H);
let mode = 'map';
let sim = null;
let selected = new Set();
let buildKind = 'gun';
let note = '', noteT = 0;

function resize() {
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  fx.width = canvas.width;
  fx.height = canvas.height;
  cam.setView(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);
resize();
cam.fit();

function setMode(m) {
  mode = m;
  selected = new Set();
  sim = m === 'map' ? null : createSim({ seed, mode: m === 'td' ? 'td' : 'battle', terrain: map.terrain });
  renderBar();
}

function renderBar() {
  bar.innerHTML = '';
  const add = (text, on, fn) => {
    const b = document.createElement('button');
    b.textContent = text;
    if (on) b.className = 'on';
    b.onclick = fn;
    bar.appendChild(b);
  };
  add('Карта', mode === 'map', () => setMode('map'));
  add('Бой', mode === 'battle', () => setMode('battle'));
  add('ТД', mode === 'td', () => setMode('td'));
  if (mode === 'td') {
    for (const k of Object.keys(TOWERS)) {
      add(`${TOWERS[k].name} ${TOWERS[k].cost}`, buildKind === k, () => { buildKind = k; renderBar(); });
    }
  }
}
renderBar();

// Ввод: пальцем или мышью — камера, короткое касание — приказ
const pointers = new Map();
let lastDist = 0, lastMid = null, tap = null;

fx.addEventListener('pointerdown', e => {
  fx.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  tap = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: false } : null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, cur);
  if (tap && Math.hypot(cur.x - tap.x, cur.y - tap.y) > 10) tap.moved = true;
  if (pointers.size === 1) {
    cam.pan(cur.x - prev.x, cur.y - prev.y);
  } else {
    const [a, b] = pointers.values();
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (lastDist > 0) {
      cam.zoomAt(mid.x, mid.y, dist / lastDist);
      cam.pan(mid.x - lastMid.x, mid.y - lastMid.y);
    }
    lastDist = dist;
    lastMid = mid;
    tap = null;
  }
});

fx.addEventListener('pointerup', e => {
  const single = pointers.size === 1;
  pointers.delete(e.pointerId);
  if (single && tap && !tap.moved && performance.now() - tap.t < 400) onTap(e.clientX, e.clientY);
  tap = null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('pointercancel', e => {
  pointers.delete(e.pointerId);
  tap = null;
  lastDist = 0;
  lastMid = null;
});

fx.addEventListener('wheel', e => {
  e.preventDefault();
  cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.001));
}, { passive: false });

function squadAt(x, y) {
  let best = null, bd = Infinity;
  for (const s of sim.squads) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < foot(s) + 14 && d < bd) { bd = d; best = s; }
  }
  return best;
}

function flash(text) {
  note = text;
  noteT = 2.5;
}

function onTap(sx, sy) {
  if (!sim) return;
  const wx = cam.x + (sx - cam.viewW / 2) / cam.scale;
  const wy = cam.y + (sy - cam.viewH / 2) / cam.scale;
  if (mode === 'td') {
    const r = command(sim, { type: 'build', kind: buildKind, x: wx, y: wy });
    if (!r.ok) flash(r.reason);
    return;
  }
  const hit = squadAt(wx, wy);
  if (hit && hit.team === 0) {
    selected = selected.has(hit.id) ? new Set() : new Set([hit.id]);
    return;
  }
  const ids = [...selected].filter(id => sim.squads.some(s => s.id === id));
  if (!ids.length) return;
  if (hit) command(sim, { type: 'attack', ids, target: hit.id });
  else command(sim, { type: 'move', ids, x: wx, y: wy });
}

const RESULT = { player: 'Победа', enemy: 'Поражение', draw: 'Ничья', timeout: 'Время вышло', win: 'Победа!', lose: 'База разрушена' };

function hudText() {
  let t;
  if (mode === 'map') {
    const c = map.countryAt(cam.x, cam.y);
    t = `${c >= 0 ? map.countries[c].name : 'вне карты'} · ×${cam.scale.toFixed(2)}`;
  } else if (mode === 'battle') {
    const mine = sim.squads.filter(s => s.team === 0).length;
    const theirs = sim.squads.filter(s => s.team === 1).length;
    t = `Бой · ваши ${mine} · их ${theirs}` + (selected.size ? ' · выбран' : '');
    if (sim.over) t += ' · ' + RESULT[sim.over];
  } else {
    t = `ТД · волна ${sim.wave}/${TOTAL_WAVES} · золото ${Math.floor(sim.gold)} · база ${Math.max(0, Math.ceil(sim.base.hp))}`;
    if (sim.over) t += ' · ' + RESULT[sim.over];
  }
  if (noteT > 0) t += ' · ' + note;
  return t;
}

let last = performance.now(), acc = 0;
function frame(now) {
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (noteT > 0) noteT -= real;
  if (sim && !sim.over) {
    acc += real;
    while (acc >= DT) { step(sim, DT); acc -= DT; }
  }
  renderer.draw(cam);
  fxc.setTransform(1, 0, 0, 1, 0, 0);
  fxc.clearRect(0, 0, fx.width, fx.height);
  if (sim) drawBattle(fxc, cam, dpr, sim, selected);
  hud.textContent = hudText();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
