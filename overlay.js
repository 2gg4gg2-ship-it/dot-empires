// Слой владения: полупрозрачная заливка цветами стран (только суша, воду шейдер не красит).
// Перерисовывается только при изменении владений. Границы рисует render.js, выбор столицы — main.js.
import { WORLD_W, GRID } from './map.js?v=420';
import { COLORS } from './strategy.js?v=420';

export const OVER_SIZE = 2048;

// очистка холста с масштабом под мировые координаты
function prepare(canvas) {
  const k = canvas.width / WORLD_W;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  return ctx;
}

// отрезки границ между разными владельцами: [x1, y1, x2, y2, ...]
export function borderSegments(st) {
  const out = [], P = st.provinces;
  for (const p of P) {
    const o = st.owner[p.index];
    if (p.i + 1 < GRID && st.owner[p.index + 1] !== o) out.push(p.q[1].x, p.q[1].y, p.q[2].x, p.q[2].y);
    if (p.j + 1 < GRID && st.owner[p.index + GRID] !== o) out.push(p.q[3].x, p.q[3].y, p.q[2].x, p.q[2].y);
  }
  return out;
}

export const borderWidth = zoom => Math.max(0.35, 2.2 / zoom);   // в пикселях мира

export function paintOverlay(fillCv, st) {
  const fctx = prepare(fillCv);
  const P = st.provinces;
  // заливка владений: одна заливка на страну (все её провинции одним контуром), поэтому швов между клетками нет
  const owned = new Map();
  for (const p of P) {
    const o = st.owner[p.index];
    if (o < 0) continue;
    if (!owned.has(o)) owned.set(o, []);
    owned.get(o).push(p);
  }
  for (const [o, list] of owned) {
    const [r, g, b] = COLORS[o];
    fctx.beginPath();
    for (const p of list) {
      fctx.moveTo(p.q[0].x, p.q[0].y);
      for (let n = 1; n < 4; n++) fctx.lineTo(p.q[n].x, p.q[n].y);
      fctx.closePath();
    }
    fctx.fillStyle = `rgba(${r},${g},${b},0.20)`;
    fctx.fill();
  }
}
