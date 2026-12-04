// Отрисовка боя и ТД поверх карты: отряды точками, башни, база, полоски здоровья и морали.
import { TYPES, TOWERS, count, foot, BASE_R } from './sim.js';

export function drawBattle(ctx, cam, dpr, sim, selected) {
  const k = cam.scale * dpr;
  ctx.setTransform(k, 0, 0, k, (cam.viewW / 2 - cam.x * cam.scale) * dpr, (cam.viewH / 2 - cam.y * cam.scale) * dpr);
  if (sim.base) drawBase(ctx, sim.base);
  for (const t of sim.towers) drawTower(ctx, t);
  for (const s of sim.squads) drawSquad(ctx, s, selected.has(s.id));
}

// полоска: фон и заполнение
function bar(ctx, x, y, w, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x - w / 2, y, w, 5);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), 5);
}

function drawBase(ctx, b) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.arc(b.x + 4, b.y + 6, BASE_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a6b8a';
  ctx.beginPath();
  ctx.arc(b.x, b.y, BASE_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d2e40';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#e8f1f8';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.max(0, Math.ceil(b.hp))), b.x, b.y);
  bar(ctx, b.x, b.y - BASE_R - 16, 120, b.hp / 200, '#6fd36f');
}

function drawTower(ctx, t) {
  const K = TOWERS[t.kind];
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.arc(t.x + 3, t.y + 4, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c6670';
  ctx.beginPath();
  ctx.arc(t.x, t.y, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = K.slow ? '#8fd8ff' : t.kind === 'cannon' ? '#c9a34a' : '#d9d9d9';
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.kind === 'cannon' ? 11 : 8, 0, Math.PI * 2);
  ctx.fill();
  bar(ctx, t.x, t.y - 30, 40, t.hp / K.hp, '#6fd36f');
}

// Отряд: точки в строю, повёрнутом по направлению взгляда. Красные — игрок, чёрные — враг
function drawSquad(ctx, s, sel) {
  const T = TYPES[s.type];
  const n = count(s);
  const f = foot(s);
  const cols = Math.ceil(Math.sqrt(n * 1.4));
  const rows = Math.ceil(n / cols);
  const sp = T.dot * 2.3;
  const [main, light] = s.team === 0 ? ['#e5484d', '#ffb0b2'] : ['#1d1d24', '#6a6a78'];
  const pos = i => [((i % cols) - (cols - 1) / 2) * sp, (Math.floor(i / cols) - (rows - 1) / 2) * sp];

  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.face);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let i = 0; i < n; i++) {
    const [x, y] = pos(i);
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, T.dot, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < n; i++) {
    const [x, y] = pos(i);
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(x, y, T.dot, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(x - T.dot * 0.3, y - T.dot * 0.3, T.dot * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (sel) {
    ctx.strokeStyle = '#ffd45a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, f + 6, 0, Math.PI * 2);
    ctx.stroke();
    if (s.order) {
      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.order.x, s.order.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const hpFrac = s.hp / s.maxHp;
  bar(ctx, s.x, s.y - f - 14, 46, hpFrac, hpFrac > 0.5 ? '#6fd36f' : hpFrac > 0.25 ? '#e5b84d' : '#e5484d');
  bar(ctx, s.x, s.y + f + 8, 46, s.morale / 100, '#f2d45c');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(T.name + (s.route ? ' · бегство' : ''), s.x, s.y - f - 18);
}
