// Слой владения делится на два холста:
//  fill — цвета стран (полупрозрачная заливка). Рисуется поверх местности, но под водой: шейдер не красит воду;
//  top  — линии провинций, границы, выбранная провинция, постройки, столицы и названия. Рисуется поверх воды.
// Перерисовывается только при изменении владений или построек, поэтому дешёвый.
import { WORLD_W, GRID } from './map.js';
import { COLORS } from './strategy.js';
import { drawCityMarker } from './city.js';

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

export const borderWidth = zoom => Math.max(1.2, 2.2 / zoom);   // в пикселях мира

// cities — города на карте: [{ city, x, y, player, color }] или null
// topCv — необязательный отдельный холст для верхнего слоя; без него всё рисуется на fillCv
export function paintOverlay(fillCv, st, selected = null, cities = null, topCv = fillCv) {
  const fctx = prepare(fillCv);
  const tctx = topCv === fillCv ? fctx : prepare(topCv);
  const P = st.provinces;

  // 1. заливка владений: одна заливка на страну (все её провинции одним контуром), поэтому швов между клетками нет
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
    fctx.fillStyle = `rgba(${r},${g},${b},0.5)`;
    fctx.fill();
  }

  // 2. линии провинций не рисуются; границы стран и названия рисуются отдельно, с учётом зума
  let ctx;

  ctx = tctx;
  // 4. место будущей столицы: кольцо в точке касания
  if (selected && selected.x !== undefined) {
    for (const [w, col] of [[12, '#0a0c12'], [6, '#ffd45a']]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.arc(selected.x, selected.y, 28, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // 5. города стран: замок и постройки по уровням. Игрок получает свой замок, у ботов замок-значок рисуют подписи
  if (cities) for (const e of cities) drawCityMarker(ctx, e.city, e.x, e.y, { castle: e.player, color: e.color });

}
