// Постройки столицы на стратегической карте: замок и здания. Только отрисовка, логика в economy.js.
import { ORDER } from './economy.js';

const OUT = '#1b1b1b';
const SHADOW = 'rgba(0,0,0,0.35)';
const H = 22;   // полуразмер обычного здания, в мировых единицах

// Места для построек: внутренний круг (8) и внешний (12). Всего 20, это сумма лимитов всех построек.
export function citySlots(cx, cy) {
  const out = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    out.push([cx + Math.cos(a) * 95, cy + Math.sin(a) * 95]);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.1;
    out.push([cx + Math.cos(a) * 150, cy + Math.sin(a) * 150]);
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
  ctx.fillStyle = fill;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = lw;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
}

function ring(ctx, x, y, r, fill, lw = 2) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = lw;
  ctx.fill();
  ctx.stroke();
}

// двускатная крыша: треугольник над зданием, основание на линии y
function roof(ctx, x, y, w, h, fill) {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x, y - h);
  ctx.lineTo(x + w / 2, y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
}

function tent(ctx, x, y, color) {
  ctx.beginPath();
  ctx.moveTo(x - 12, y + 6);
  ctx.lineTo(x, y - 10);
  ctx.lineTo(x + 12, y + 6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - 5, y + 2);
  ctx.lineTo(x - 1, y - 6);
  ctx.stroke();
}

// замок столицы: ров, стены с зубцами, угловые башни с красной черепицей, донжон, флаг
function drawCastle(ctx, x, y) {
  shadow(ctx, x, y + 6, 48, 46);
  ring(ctx, x, y, 46, '#2f6f9e', 2.5);
  box(ctx, x - 30, y - 30, 60, 60, '#a9a69c', 2.5);
  for (let i = -2; i <= 2; i++) {
    box(ctx, x + i * 12 - 3, y - 36, 6, 7, '#cfcbbf');
    box(ctx, x + i * 12 - 3, y + 29, 6, 7, '#cfcbbf');
  }
  for (const [dx, dy] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) {
    ring(ctx, x + dx, y + dy, 10, '#8f8a7e', 2.5);
    ring(ctx, x + dx, y + dy - 2, 6, '#b5452f', 2);
  }
  box(ctx, x - 12, y - 12, 24, 24, '#c9c4b5');
  box(ctx, x - 4, y + 2, 8, 10, '#4a3320');
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 12);
  ctx.lineTo(x, y - 32);
  ctx.stroke();
  ctx.fillStyle = '#d43f2f';
  ctx.beginPath();
  ctx.moveTo(x, y - 32);
  ctx.lineTo(x + 10, y - 27);
  ctx.lineTo(x, y - 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// ферма: вспаханное поле с бороздами и амбар
function drawFarm(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - H, H * 2, H * 2, '#d2b04a');
  ctx.strokeStyle = '#8f6d1f';
  ctx.lineWidth = 2;
  for (let k = -H + 6; k < H; k += 8) {
    ctx.beginPath();
    ctx.moveTo(x - H, y + k);
    ctx.lineTo(x + H, y + k);
    ctx.stroke();
  }
  box(ctx, x - 9, y - 9, 18, 16, '#b5452f');
  roof(ctx, x, y - 9, 22, 9, '#5a2a1a');
}

// лесопилка: сарай, штабель брёвен и водяное колесо
function drawSawmill(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - 8, 28, 26, '#8a5a32');
  roof(ctx, x - H + 14, y - 8, 32, 12, '#5a3a1e');
  for (let k = 0; k < 3; k++) ring(ctx, x + 4 + k * 9, y + 12, 5, '#c08a4f', 1.5);
  ring(ctx, x + H - 2, y + 2, 9, 'rgba(0,0,0,0)', 2.5);
  ctx.strokeStyle = '#6b7d88';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + H - 2, y + 2, 5, 0, Math.PI * 2);
  ctx.stroke();
}

// кузница: каменный блок, горн с огнём, наковальня
function drawForge(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  box(ctx, x - H, y - H + 6, H * 2, H * 2 - 6, '#77716a');
  const g = ctx.createRadialGradient(x, y + 2, 1, x, y + 2, 14);
  g.addColorStop(0, '#ffd27a');
  g.addColorStop(0.45, '#ff7a1f');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y + 2, 14, 0, Math.PI * 2);
  ctx.fill();
  box(ctx, x - 6, y - 4, 12, 10, '#3d3a36');
  box(ctx, x + 8, y + 4, 10, 4, '#2a2826');
  box(ctx, x - 16, y - H - 2, 6, 14, '#5a5650');
}

// рынок: три полосатых шатра и телега
function drawMarket(ctx, x, y) {
  shadow(ctx, x, y + H, H + 4, 9);
  tent(ctx, x - 12, y - 4, '#b5452f');
  tent(ctx, x + 10, y - 2, '#2f6fb5');
  tent(ctx, x - 2, y + 12, '#d9b23a');
  box(ctx, x + 6, y + 14, 10, 5, '#6b4a2a', 1.5);
}

// казарма: длинное деревянное здание с крышей, воротами и знаменем
function drawBarracks(ctx, x, y) {
  shadow(ctx, x, y + H - 2, H + 4, 8);
  box(ctx, x - H - 4, y - 6, H * 2 + 8, 22, '#7a5232');
  roof(ctx, x, y - 6, H * 2 + 12, 14, '#4a2e18');
  box(ctx, x - 4, y + 4, 8, 12, '#3b2414');
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + H - 2, y - 20);
  ctx.lineTo(x + H - 2, y - 2);
  ctx.stroke();
  box(ctx, x + H - 2, y - 20, 9, 7, '#2f6fb5', 1.5);
}

// конюшня: загон с изгородью, конюшня и лошадь
function drawStable(ctx, x, y) {
  shadow(ctx, x, y + H, H + 2, 7);
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 3;
  ctx.strokeRect(x - H, y + 2, H * 2, H - 2);
  box(ctx, x - H + 4, y - 12, 22, 16, '#8b5e3c');
  roof(ctx, x - H + 15, y - 12, 26, 12, '#4a2e18');
  ctx.fillStyle = '#7a4e2a';
  ctx.beginPath();
  ctx.ellipse(x + 10, y + 9, 7, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 17, y + 6, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

const DRAW = { farm: drawFarm, sawmill: drawSawmill, forge: drawForge, market: drawMarket, barracks: drawBarracks, stable: drawStable };

// рисует замок и все построенные здания: по одному на место, в порядке ORDER
export function drawCityBuildings(ctx, econ, cx, cy) {
  drawCastle(ctx, cx, cy);
  const slots = citySlots(cx, cy);
  let i = 0;
  for (const kind of ORDER) {
    for (let n = 0; n < econ.built[kind] && i < slots.length; n++, i++) {
      const [x, y] = slots[i];
      DRAW[kind](ctx, x, y);
    }
  }
}
