// Отрисовка боя и ТД: отряды точками из спрайтов, башни, база, полоски здоровья и морали.
import { TYPES, TOWERS, count, foot, BASE_R } from './sim.js?v=380';
import { SPRITE_SPAN } from './sprites.js?v=380';

// радиус монеты в мире по роду войск: диаметр не меньше 30, то есть 18 px при масштабе 0.6
export const COIN_R = { infantry: 15, sniper: 15, cavalry: 16, artillery: 18, tank: 20 };

export function drawBattle(ctx, cam, dpr, sim, selected, sprites) {
  const k = cam.scale * dpr;
  ctx.setTransform(k, 0, 0, k, (cam.viewW / 2 - cam.x * cam.scale) * dpr, (cam.viewH / 2 - cam.y * cam.scale) * dpr);
  if (sim.base) drawBase(ctx, sim.base);
  for (const t of sim.towers) drawTower(ctx, t);
  for (const s of sim.squads) drawSquad(ctx, s, selected.has(s.id), sprites);
}

// полоска с закруглением и тонкой рамкой
function bar(ctx, x, y, w, frac, color, h = 6) {
  const r = h / 2, f = Math.max(0, Math.min(1, frac));
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y, w, h, r);
  ctx.fillStyle = 'rgba(8,10,6,0.72)';
  ctx.fill();
  if (f > 0) {
    ctx.beginPath();
    ctx.roundRect(x - w / 2 + 1, y + 1, Math.max(h - 2, (w - 2) * f), h - 2, r - 1);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y, w, h, r);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(235,225,190,0.75)';
  ctx.stroke();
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

// Отряд: монеты внахлёст, ряды по 4–6 со смещением, передние перекрывают задние.
// Монеты рисуются без поворота (свет всегда сверху слева), поворачивается только расклад.
function drawSquad(ctx, s, sel, sprites) {
  const T = TYPES[s.type];
  const n = count(s);
  const f = foot(s);
  const R = COIN_R[s.type];
  const W = R * 1.5;            // интервал по ряду
  const sp = R * 1.3;           // шаг между рядами
  const rows = Math.ceil(n / 6);
  const per = Math.ceil(n / rows);
  const coin = sprites.get(s.type, s.team);
  const side = R * SPRITE_SPAN;
  const cs = Math.cos(s.face), sn = Math.sin(s.face);

  const items = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per), col = i % per;
    const inRow = row === rows - 1 ? n - row * per : per;
    const lx = -(row - (rows - 1) / 2) * sp;           // первый ряд впереди (по взгляду)
    const ly = (col - (inRow - 1) / 2) * W + (row % 2 ? W * 0.18 : 0);
    items.push({ lx, x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs });
  }
  items.sort((a, b) => a.lx - b.lx);                   // задние первыми, передние сверху

  ctx.fillStyle = 'rgba(0,0,0,0.16)';                  // мягкая общая тень строя
  for (const it of items) {
    ctx.beginPath();
    ctx.arc(it.x + R * 0.28, it.y + R * 0.38, R * 1.05, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const it of items) ctx.drawImage(coin, it.x - side / 2, it.y - side / 2, side, side);

  const ext = Math.max(f, R * (rows + 1));
  if (sel) {
    const rad = ext + 10;
    ctx.lineWidth = 7;                                  // тёмная подложка и золотая рамка поверх
    ctx.strokeStyle = 'rgba(30,20,0,0.75)';
    ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd45a';
    ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, Math.PI * 2); ctx.stroke();
    const goal = s.target && !s.target.dead ? s.target : s.order;
    if (goal) {
      ctx.setLineDash([12, 10]);
      ctx.lineCap = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,224,120,0.95)';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(goal.x, goal.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(goal.x, goal.y, 8, 0, Math.PI * 2);
      ctx.lineWidth = 3; ctx.stroke();
    }
  }

  const hpFrac = s.hp / s.maxHp;
  bar(ctx, s.x, s.y - ext - 14, 48, hpFrac, hpFrac > 0.5 ? '#5fd35f' : hpFrac > 0.25 ? '#f0c443' : '#e5484d');
  bar(ctx, s.x, s.y + ext + 8, 48, s.morale / 100, '#f2d45c');
  // плашка команды со значком и название с тёмной обводкой
  const label = T.name + (s.route ? ' · бегство' : '');
  ctx.drawImage(sprites.icon(s.type, s.team), s.x - 18, s.y - ext - 62, 36, 27);
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(12,16,8,0.92)';
  ctx.strokeText(label, s.x, s.y - ext - 18);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, s.x, s.y - ext - 18);
}
