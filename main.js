// Точка входа: запуск карты, ввод (мышь, касание, щипок) и цикл отрисовки.
import { generateMap, WORLD_W, WORLD_H, TEX_SIZE } from './map.js';
import { createRenderer } from './render.js';
import { createCamera } from './camera.js';

const canvas = document.getElementById('game');
const hud = document.getElementById('hud');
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
let dirty = true;

function resize() {
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  cam.setView(innerWidth, innerHeight);
  dirty = true;
}
window.addEventListener('resize', resize);
resize();
cam.fit();

// Ввод: один палец или мышь двигают карту, два пальца масштабируют
const pointers = new Map();
let lastDist = 0;
let lastMid = null;

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  lastDist = 0;
  lastMid = null;
});

canvas.addEventListener('pointermove', e => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, cur);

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
  }
  dirty = true;
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  lastDist = 0;
  lastMid = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.001));
  dirty = true;
}, { passive: false });

// Цикл: перерисовываем только когда что-то изменилось
function frame() {
  if (dirty) {
    renderer.draw(cam);
    const c = map.countryAt(cam.x, cam.y);
    hud.textContent = `${c >= 0 ? map.countries[c].name : 'вне карты'} · ×${cam.scale.toFixed(2)}`;
    dirty = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
