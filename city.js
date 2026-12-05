// Город на стратегической карте: замок и маленькие постройки вокруг него растут вместе с уровнями.
// Только отрисовка, логика в economy.js.
import { ORDER } from './economy.js';

const OUT = '#1b1b1b';
const SHADOW = 'rgba(0,0,0,0.35)';
const H = 22;   // полуразмер обычного здания, в мировых единицах

// Места для построек: три круга, всего 28 (по одному на каждый уровень площадок, максимум 25)
export function citySlots(cx, cy) {
  const out = [];
  for (const [n, r, a0] of [[8, 92, 0.2], [12, 148, 0.1], [8, 205, 0.5]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + a0;
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return out;
}

function shadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = SHADOW;
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 6, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}
function box(ctx, x, y, w, h, fill, lw = 2) {
  ctx.fillStyle = fill; ctx.strokeStyle = OUT; ctx.lineWidth = lw;
  ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
}
function ring(ctx, x, y, r, fill, lw = 2) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.fill(); ctx.stroke();
}
function roof(ctx, x, y, w, h, fill) {
  ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y - h); ctx.lineTo(x + w / 2, y); ctx.closePath();
  ctx.fillStyle = fill; ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
}
function tent(ctx, x, y, color) {
  ctx.beginPath(); ctx.moveTo(x - 12, y + 6); ctx.lineTo(x, y - 10); ctx.lineTo(x + 12, y + 6); ctx.closePath();
  ctx.fillStyle = color; ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.moveTo(x - 5, y + 2); ctx.lineTo(x - 1, y - 6); ctx.stroke();
}

// замок столицы: ров цвета страны, стены, угловые башни, донжон, флаг. Размер растёт с уровнем замка.
export function drawCastle(ctx, x, y, level = 1, color = '#2f6f9e') {
  const s = 1 + (level - 1) * 0.16;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  shadow(ctx, 0, 6, 48, 46);
  ring(ctx, 0, 0, 46, color, 2.5);
  box(ctx, -30, -30, 60, 60, '#a9a69c', 2.5);
  for (let i = -2; i <= 2; i++) { box(ctx, i * 12 - 3, -36, 6, 7, '#cfcbbf'); box(ctx, i * 12 - 3, 29, 6, 7, '#cfcbbf'); }
  for (const [dx, dy] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) { ring(ctx, dx, dy, 10, '#8f8a7e', 2.5); ring(ctx, dx, dy - 2, 6, '#b5452f', 2); }
  box(ctx, -12, -12, 24, 24, '#c9c4b5');
  box(ctx, -4, 2, 8, 10, '#4a3320');
  ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -32); ctx.stroke();
  ctx.fillStyle = '#d43f2f'; ctx.beginPath(); ctx.moveTo(0, -32); ctx.lineTo(10, -27); ctx.lineTo(0, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawFarm(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - H, H * 2, H * 2, '#d2b04a');
  ctx.strokeStyle = '#8f6d1f'; ctx.lineWidth = 2;
  for (let k = -H + 6; k < H; k += 8) { ctx.beginPath(); ctx.moveTo(x - H, y + k); ctx.lineTo(x + H, y + k); ctx.stroke(); }
}
function drawSawmill(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - 8, 28, 26, '#8a5a32'); roof(ctx, x - H + 14, y - 8, 32, 12, '#5a3a1e');
  for (let k = 0; k < 3; k++) ring(ctx, x + 4 + k * 9, y + 12, 5, '#c08a4f', 1.5);
}
function drawForge(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - H + 6, H * 2, H * 2 - 6, '#77716a');
  const g = ctx.createRadialGradient(x, y + 2, 1, x, y + 2, 14);
  g.addColorStop(0, '#ffd27a'); g.addColorStop(0.45, '#ff7a1f'); g.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + 2, 14, 0, Math.PI * 2); ctx.fill();
  box(ctx, x - 6, y - 4, 12, 10, '#3d3a36'); box(ctx, x - 16, y - H - 2, 6, 14, '#5a5650');
}
function drawMarket(ctx, x, y) {
  shadow(ctx, x, y + H, H + 4, 9);
  tent(ctx, x - 12, y - 4, '#b5452f'); tent(ctx, x + 10, y - 2, '#2f6fb5'); tent(ctx, x - 2, y + 12, '#d9b23a');
}
function drawBarracks(ctx, x, y) {
  shadow(ctx, x, y + H - 2, H + 4, 8);
  box(ctx, x - H - 4, y - 6, H * 2 + 8, 22, '#7a5232'); roof(ctx, x, y - 6, H * 2 + 12, 14, '#4a2e18');
  box(ctx, x - 4, y + 4, 8, 12, '#3b2414');
  ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + H - 2, y - 20); ctx.lineTo(x + H - 2, y - 2); ctx.stroke();
  box(ctx, x + H - 2, y - 20, 9, 7, '#2f6fb5', 1.5);
}
const DRAW = { farm: drawFarm, sawmill: drawSawmill, forge: drawForge, market: drawMarket, barracks: drawBarracks };

// Рисует город: по одному маленькому зданию на каждый уровень площадок. withCastle=false у ботов:
// замок-значок им рисует слой подписей.
export function drawCityMarker(ctx, city, cx, cy, { castle = true, color } = {}) {
  if (castle) drawCastle(ctx, cx, cy, city.lv.castle, color);
  const slots = citySlots(cx, cy);
  let i = 0;
  for (const kind of ORDER) {
    for (let n = 0; n < city.lv[kind] && i < slots.length; n++, i++) DRAW[kind](ctx, slots[i][0], slots[i][1]);
  }
}
