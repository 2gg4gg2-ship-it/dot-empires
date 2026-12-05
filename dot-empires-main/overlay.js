// Слой владения делится на два холста:
//  fill — цвета стран (полупрозрачная заливка). Рисуется поверх местности, но под водой: шейдер не красит воду;
//  top  — линии провинций, границы, выбранная провинция, постройки, столицы и названия. Рисуется поверх воды.
// Перерисовывается только при изменении владений или построек, поэтому дешёвый.
import { WORLD_W, WORLD_H, GRID } from './map.js';
import { COLORS } from './strategy.js';
import { drawCityBuildings } from './city.js';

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

const path = (ctx, q) => {
  ctx.beginPath();
  ctx.moveTo(q[0].x, q[0].y);
  for (let n = 1; n < 4; n++) ctx.lineTo(q[n].x, q[n].y);
  ctx.closePath();
};

// столица: серая башня с зубцами и воротами (центр — точка столицы)
function drawTower(ctx, x, y) {
  const w = 30, body = 18, top = y - 14;
  ctx.lineJoin = 'miter';
  ctx.fillStyle = '#c4cad3';
  ctx.strokeStyle = '#0a0c12';
  ctx.lineWidth = 4;
  ctx.fillRect(x - w / 2, top + 6, w, body);
  ctx.strokeRect(x - w / 2, top + 6, w, body);
  for (const k of [0, 1, 2]) {                       // три зубца сверху
    const mx = x - w / 2 + 2 + k * (w / 3);
    ctx.fillRect(mx, top, w / 3 - 4, 8);
    ctx.strokeRect(mx, top, w / 3 - 4, 8);
  }
  ctx.fillStyle = '#4a515c';                         // ворота
  ctx.fillRect(x - 3.5, y, 7, 10);
}

// city — постройки столицы игрока: { econ, capital } или null
// topCv — необязательный отдельный холст для верхнего слоя; без него всё рисуется на fillCv
export function paintOverlay(fillCv, st, selected = -1, city = null, topCv = fillCv) {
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

  const ctx = tctx;
  // 2. линии провинций по умолчанию не рисуются: карта сплошная, видны только границы стран

  // 3. границы: там, где соседи принадлежат разным владельцам
  ctx.strokeStyle = '#0a0c12';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  const edge = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  for (const p of P) {
    const o = st.owner[p.index];
    if (p.i + 1 < GRID && st.owner[p.index + 1] !== o) edge(p.q[1], p.q[2]);
    if (p.j + 1 < GRID && st.owner[p.index + GRID] !== o) edge(p.q[3], p.q[2]);
  }

  // 4. выбранная провинция (на этапе выбора столицы): обводка только у неё
  if (selected >= 0) {
    ctx.strokeStyle = '#ffd45a';
    ctx.lineWidth = 9;
    path(ctx, P[selected].q);
    ctx.stroke();
  }

  // 5. постройки столицы игрока: до подписей, чтобы название было поверх
  if (city) {
    const home = P[city.capital];
    drawCityBuildings(ctx, city.econ, home.cx, home.cy);
  }

  // 6. столицы и названия стран
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of st.countries) {
    const cap = P[c.capital];
    const castle = c.player && city;      // у игрока вместо флажка рисуется замок
    if (!castle) {
      if (c.player) {
        ctx.beginPath();
        ctx.arc(cap.cx, cap.cy, 20, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd45a';
        ctx.strokeStyle = '#0a0c12';
        ctx.lineWidth = 4;
        ctx.fill();
        ctx.stroke();
      } else {
        drawTower(ctx, cap.cx, cap.cy);
      }
    }
    const ny = castle ? cap.cy - 130 : cap.cy - 52;
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0a0c12';
    ctx.strokeText(c.name, cap.cx, ny);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.name, cap.cx, ny);
  }

  // 7. рамка карты
  ctx.strokeStyle = 'rgba(8,10,16,0.9)';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);
}
