// Слой владения: цвета стран, границы, выбранная провинция, столицы, постройки и подписи.
// Перерисовывается только при изменении владений или построек, поэтому дешёвый.
import { WORLD_W, WORLD_H, GRID } from './map.js';
import { COLORS } from './strategy.js';
import { drawCityBuildings } from './city.js';

export const OVER_SIZE = 2048;

// city — постройки столицы игрока: { econ, capital } или null
export function paintOverlay(canvas, st, selected = -1, city = null) {
  const k = canvas.width / WORLD_W;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const P = st.provinces;
  const path = q => {
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    for (let n = 1; n < 4; n++) ctx.lineTo(q[n].x, q[n].y);
    ctx.closePath();
  };

  // заливка владений
  for (const p of P) {
    const o = st.owner[p.index];
    if (o < 0) continue;
    const [r, g, b] = COLORS[o];
    ctx.fillStyle = `rgba(${r},${g},${b},0.45)`;
    path(p.q);
    ctx.fill();
  }

  // тонкие линии провинций
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1.2;
  for (const p of P) {
    path(p.q);
    ctx.stroke();
  }

  // границы: там, где соседи принадлежат разным владельцам
  ctx.strokeStyle = 'rgba(8,10,16,0.9)';
  ctx.lineWidth = 5;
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

  // выбранная провинция (на этапе выбора столицы)
  if (selected >= 0) {
    ctx.strokeStyle = '#ffd45a';
    ctx.lineWidth = 9;
    path(P[selected].q);
    ctx.stroke();
  }

  // постройки столицы игрока: до подписей, чтобы название было поверх
  if (city) {
    const home = P[city.capital];
    drawCityBuildings(ctx, city.econ, home.cx, home.cy);
  }

  // столицы и названия стран
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of st.countries) {
    const cap = P[c.capital];
    const castle = c.player && city;      // у игрока вместо флажка рисуется замок
    if (!castle) {
      ctx.beginPath();
      ctx.arc(cap.cx, cap.cy, c.player ? 20 : 16, 0, Math.PI * 2);
      ctx.fillStyle = c.player ? '#ffd45a' : '#f4f4f4';
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 4;
      ctx.fill();
      ctx.stroke();
    }
    const ny = castle ? cap.cy - 130 : cap.cy - 46;
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(c.name, cap.cx, ny);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.name, cap.cx, ny);
  }

  ctx.strokeStyle = 'rgba(8,10,16,0.9)';
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);
}
