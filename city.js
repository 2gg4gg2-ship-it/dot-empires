// Город на стратегической карте: замок и маленькие постройки вокруг него растут вместе с уровнями.
// Только отрисовка, логика в economy.js.

const OUT = '#1b1b1b';
const SHADOW = 'rgba(0,0,0,0.35)';
const H = 22;   // полуразмер обычного здания, в мировых единицах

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
