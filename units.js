// Отряды на карте: детализированные бойцы вместо точек. Все фигуры рисуются процедурно один раз в кэш
// (тип, цвет страны, 5 ракурсов + зеркало, кадр позы) и дальше только копируются на холст fx.
// Динамика поверх кэша: штандарт, пыль, дуги ударов, искры, летящие стрелы, павшие бойцы.
import { COLORS } from './strategy.js?v=350';
import { TYPES, count } from './world.js?v=350';

const TAU = Math.PI * 2, INK = '#1a1817';
const C = {
  boot: '#4a3222', pants: '#3b3530', belt: '#5c3c24', buckle: '#b8bec7', brace: '#6b462a', skin: '#e0b18c', hand: '#d9a782',
  sleeve: '#cbbba0', steelHi: '#d4dae3', steel: '#8c95a3', steelLo: '#4c535e', blade: '#cfd6e0', gold: '#c99e42', wood: '#7a4d28',
  shaft: '#6e4726', stock: '#6b4223', limb: '#7b8491', quiver: '#593a22', vest: '#6e5036',
};
const COATS = [['#6e4228', '#2d1a10'], ['#2a292b', '#121113'], ['#cfc9be', '#8d8679']];
const BOX = { cavalry: 56, ram: 84 };                          // сторона кадра спрайта в единицах мира (по умолчанию 40)
const RANGED = new Set(['archer', 'crossbowman', 'sniper']);
import { M as PROP } from './proportions.js?v=350';
const MAX_FIG = 10;
const SF = PROP.SOLDIER / 16;                 // боец 7 м: прежний спрайт (≈16 м) уменьшен до соразмерного воротам 36 м и стене 18 м

// ---------- помощники ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rgb = (c, k = 1) => `rgb(${c.map(v => clamp(Math.round(v * k), 0, 255)).join(',')})`;
function poly(c, pts, fill, lw = 1) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke(); }
}
function ellip(c, x, y, rx, ry, fill, lw = 0, rot = 0) {
  c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw) { c.lineWidth = lw; c.strokeStyle = INK; c.stroke(); }
}
function line(c, x1, y1, x2, y2, col, w) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); }
function inked(c, x1, y1, x2, y2, col, w) { line(c, x1, y1, x2, y2, INK, w + 1.2); line(c, x1, y1, x2, y2, col, w); }

// стальной шлем: купол с градиентом, ободом, заклёпками, ребром; face — видно ли лицо
function helmet(c, hx, hy, S, face, plume) {
  ellip(c, hx, hy + 0.3, 3.1, 3.3, C.skin, 0.9);
  if (face) { ellip(c, hx - 1.2, hy + 0.9, 0.45, 0.45, INK); ellip(c, hx + 1.2, hy + 0.9, 0.45, 0.45, INK); }
  const g = c.createRadialGradient(hx - 1.3, hy - 2.6, 0.4, hx, hy - 1.2, 5);
  g.addColorStop(0, C.steelHi); g.addColorStop(0.5, C.steel); g.addColorStop(1, C.steelLo);
  c.beginPath(); c.arc(hx, hy - 0.4, 4, Math.PI, 0); c.lineTo(hx + 4.2, hy - 0.2); c.lineTo(hx - 4.2, hy - 0.2); c.closePath();
  c.fillStyle = g; c.fill(); c.lineWidth = 1; c.strokeStyle = INK; c.stroke();
  line(c, hx - 4.1, hy - 0.5, hx + 4.1, hy - 0.5, C.steelLo, 1.1);
  line(c, hx, hy - 4.3, hx, hy - 0.7, 'rgba(255,255,255,.35)', 0.8);
  for (const k of [-2.6, 0, 2.6]) ellip(c, hx + k, hy - 0.5, 0.35, 0.35, C.steelHi);
  if (face) line(c, hx, hy - 0.4, hx, hy + 1.8, C.steel, 1);
  if (plume) poly(c, [[hx - 0.8, hy - 4], [hx + 0.8, hy - 4], [hx + 2.4 - S * 2, hy - 8.5], [hx - 1.5, hy - 6.5]], plume, 0.8);
}
// капюшон с рваным краем на плечах
function hood(c, hx, hy, col, face, W) {
  const w = W / 2 + 1.2, y = -11.4;
  poly(c, [[-w, y], [-w - 0.8, y + 2.2], [-w + 1.4, y + 3.2], [-w * 0.55, y + 1.8], [-w * 0.25, y + 3.6], [0, y + 2], [w * 0.25, y + 3.6], [w * 0.55, y + 1.8], [w - 1.4, y + 3.2], [w + 0.8, y + 2.2], [w, y]], col, 1);
  ellip(c, hx, hy - 0.3, 4.3, 4.6, col, 1);
  poly(c, [[hx - 2.4, hy - 3.4], [hx, hy - 6.6], [hx + 2.4, hy - 3.4]], col, 0.9);
  if (face) {
    ellip(c, hx, hy + 0.5, 2.9, 3.1, '#2a1d16');
    ellip(c, hx, hy + 0.7, 2.2, 2.5, C.skin);
    ellip(c, hx - 0.9, hy + 0.6, 0.4, 0.4, INK); ellip(c, hx + 0.9, hy + 0.6, 0.4, 0.4, INK);
  }
  line(c, hx - 2.5, hy - 2, hx - 1.5, hy + 2.5, 'rgba(0,0,0,.3)', 0.6);
}
function kiteShield(c, x, y, col, k = 1) {
  c.save(); c.translate(x, y); c.scale(k, k);
  const pts = [[-5.5, -7], [5.5, -7], [5, 2.5], [0, 7], [-5, 2.5]];
  poly(c, pts, null, 2.6);
  poly(c, pts, C.gold, 0); poly(c, pts.map(([a, b]) => [a * 0.82, b * 0.82]), col, 0);
  line(c, -2.4, -0.5, 2.4, -0.5, C.gold, 1.2); line(c, 0, -4, 0, 3.4, C.gold, 1.2); ellip(c, 0, -0.5, 1, 1, C.gold);
  c.restore();
}
const swordAng = o => {
  const d = Math.PI / 180;
  if (o.pose === 2) { const p = o.pp; return (p < 0.35 ? lerp(-80, -150, p / 0.35) : p < 0.6 ? lerp(-150, 10, (p - 0.35) / 0.25) : lerp(10, -80, (p - 0.6) / 0.4)) * d; }
  return (-75 + (o.pose === 1 ? Math.sin(o.ph * TAU) * 8 : 0)) * d;
};

// ---------- пеший боец ----------
function man(c, o) {
  const { side: S, front: F, team, kind, pose } = o, face = F > 0.15;
  const swing = pose === 1 ? Math.sin(o.ph * TAU) : 0, bob = pose === 1 ? Math.abs(swing) * 0.9 : 0, br = o.br || 0;
  const th = pose === 2 ? Math.sin(clamp(o.pp, 0, 1) * Math.PI) : 0;
  const W = 11.5 - 3.6 * S, fw = [S, 0.45 * F], nn = [-0.45 * F, S];
  c.save(); c.rotate(swing * 0.06 + th * 0.08);
  for (const i of [-1, 1]) {                                                       // ноги: сапоги и штаны, шаг вперёд-назад
    const lx = i * 2.3 * (1 - 0.5 * S), st = swing * i * 2.6, fx = lx + st * S, fy = st * F * 0.5 - Math.abs(st) * 0.12;
    inked(c, lx * 0.8, -6 - bob, fx, fy - 2.2, C.pants, 3.2);
    poly(c, [[fx - 2, fy - 2.6], [fx + 2, fy - 2.6], [fx + 2.2, fy], [fx - 2.2, fy]], C.boot, 0.9);
  }
  if (kind === 'archer') {                                                         // колчан за спиной
    c.save(); c.translate(-2.4 - S * 2.2, -9.5 - bob); c.rotate(-0.35);
    poly(c, [[-1.6, -5], [1.6, -5], [1.9, 4], [-1.9, 4]], C.quiver, 0.9);
    for (const k of [-1, 0, 1]) { line(c, k, -5, k * 1.4, -7.4, '#f1ede2', 0.9); }
    c.restore();
  }
  const ty0 = -11.5 - br - bob, ty1 = -5.4 - bob, tcol = kind === 'scout' ? '#6b4a2f' : kind === 'archer' ? C.vest : rgb(team);
  poly(c, [[-W / 2, ty0 + 0.6], [-W / 2 + 1.2, ty0], [W / 2 - 1.2, ty0], [W / 2, ty0 + 0.6], [W / 2 - 0.6, ty1], [-W / 2 + 0.6, ty1]], tcol, 1.1);
  const g = c.createLinearGradient(-W / 2, 0, W / 2, 0);
  g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.28, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
  c.fillStyle = g; c.fillRect(-W / 2 + 0.4, ty0 + 0.3, W - 0.8, ty1 - ty0 - 0.3);
  for (let k = 1; k < 4; k++) line(c, -W / 2 + W * k / 4, ty0 + 1, -W / 2 + W * k / 4, ty1 - 0.5, 'rgba(0,0,0,.28)', 0.6);   // простёжка
  if (kind === 'archer') line(c, -W / 2 + 0.6, ty0 + 0.8, W / 2 - 0.6, ty1 - 0.6, C.belt, 1.2);                               // ремень через грудь
  poly(c, [[-W / 2 + 0.3, -7.9 - bob], [W / 2 - 0.3, -7.9 - bob], [W / 2 - 0.3, -6.3 - bob], [-W / 2 + 0.3, -6.3 - bob]], C.belt, 0.8);
  if (face) poly(c, [[-1.1, -8], [1.1, -8], [1.1, -6.2 - bob], [-1.1, -6.2 - bob]], C.buckle, 0.7);
  // руки: левая и правая кисти
  let HL = [-W / 2 + 0.1 - swing * 0.4, -5.8 - bob + swing * 1.4], HR = [W / 2 - 0.1 + swing * 0.4, -5.8 - bob - swing * 1.4];
  if (pose === 2) { HR = [HR[0] + S * 4 * th, HR[1] - 3 * th + F * 2 * th]; HL = [HL[0] + S * 2 * th, HL[1] - 1.5 * th]; }
  if (pose === 3) { const dr = clamp(o.pp / 0.7, 0, 1); HL = [S * 4.5, -10.2]; HR = [S * (3 - 4 * dr), -10 + (1 - S) * 0.5]; }
  if (kind === 'crossbowman') { HL = [S * 5 + fw[0] * 2, -8.6]; HR = [S * 1.5, -8.2]; }
  if (kind === 'standard_bearer' || kind === 'crew') { HR = [S * 3 + W / 2 - 1.5, -8.2]; HL = [S * 2 + 1 - (1 - S) * 1, -7.6]; }
  const sl = kind === 'scout' ? '#6b4a2f' : C.sleeve;
  const arm = (sx, sy, hx, hy) => {
    inked(c, sx, sy, hx, hy, sl, 2.6);
    const pm = [lerp(sx, hx, 0.5), lerp(sy, hy, 0.5)]; line(c, pm[0], pm[1], hx, hy, C.brace, 2.7);
    ellip(c, hx, hy, 1.5, 1.5, C.hand, 0.8);
  };
  const sy = ty0 + 1.4;
  if (kind === 'shieldbearer') kiteShield(c, face ? -W / 2 - 1.2 : S * 3.4, -8, rgb(team), 0.85);
  arm(-W / 2 + 0.6, sy, HL[0], HL[1]);
  // оружие
  if (kind === 'infantry' || kind === 'shieldbearer') {
    const a = swordAng(o), dx = Math.cos(a), dy = Math.sin(a), L = 8.6;
    inked(c, HR[0], HR[1], HR[0] + dx * L, HR[1] + dy * L, C.blade, 1.6);
    line(c, HR[0] + dx * 1.5, HR[1] + dy * 1.5, HR[0] + dx * (L - 1), HR[1] + dy * (L - 1), '#8a93a0', 0.5);
    line(c, HR[0] - dy * 1.7 + dx, HR[1] + dx * 1.7 + dy, HR[0] + dy * 1.7 + dx, HR[1] - dx * 1.7 + dy, C.gold, 1.3);
  } else if (kind === 'spearman') {
    const a = (-82 + S * 14 + (pose === 2 ? th * 60 : 0)) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), ox = pose === 2 ? S * 4 * th : 0;
    const bx = HR[0] + ox - dx * 6, by = HR[1] - dy * 6, tx = HR[0] + ox + dx * 21, ty = HR[1] + dy * 21;
    inked(c, bx, by, tx, ty, C.shaft, 1.5);
    poly(c, [[tx + dx * 4, ty + dy * 4], [tx - dy * 1.6, ty + dx * 1.6], [tx + dy * 1.6, ty - dx * 1.6]], '#d0d7e2', 0.8);
    ellip(c, face ? -W / 2 - 1.5 : S * 3, -7.5, 4.2, 4.6, rgb(team), 1); ellip(c, face ? -W / 2 - 1.5 : S * 3, -7.5, 4.2, 4.6, null, 0.5); line(c, face ? -W / 2 - 1.5 : S * 3, -10.5, face ? -W / 2 - 1.5 : S * 3, -4.5, C.gold, 1);
  } else if (kind === 'archer') {
    const dr = pose === 3 ? clamp(o.pp / 0.7, 0, 1) : 0, bx = HL[0] + S * 1.5, by = HL[1];
    c.beginPath(); c.moveTo(bx, by - 8); c.quadraticCurveTo(bx + 6 * (S + 0.4), by, bx, by + 8); c.strokeStyle = INK; c.lineWidth = 2.6; c.stroke();
    c.strokeStyle = C.wood; c.lineWidth = 1.4; c.stroke();
    const mx = lerp(bx, HR[0], dr);
    line(c, bx, by - 8, mx, by, '#d8d2c5', 0.5); line(c, mx, by, bx, by + 8, '#d8d2c5', 0.5);
    if (pose === 3 && o.pp < 0.7) { inked(c, mx, by, bx + 6 * S + 3, by, C.shaft, 0.8); line(c, mx, by, mx + 1.6, by, '#f1ede2', 1.3); }
  } else if (kind === 'crossbowman') {
    const px = S * 4, py = -8.4;
    inked(c, px - fw[0] * 4, py - fw[1] * 4, px + fw[0] * 7, py + fw[1] * 7, C.stock, 2.2);
    inked(c, px + fw[0] * 5.5 - nn[0] * 5.5, py + fw[1] * 5.5 - nn[1] * 5.5, px + fw[0] * 5.5 + nn[0] * 5.5, py + fw[1] * 5.5 + nn[1] * 5.5, C.limb, 1.6);
    if (pose !== 3 || o.pp < 0.8) line(c, px, py, px + fw[0] * 6, py + fw[1] * 6, '#cfd6e0', 0.7);
  } else if (kind === 'scout') {
    const stab = pose === 2 ? th : 0;
    for (const [h, sgn] of [[HR, 1], [[HL[0], HL[1]], -1]]) {
      const a = (sgn > 0 ? -35 : -145) * Math.PI / 180 + (stab ? sgn * 0.5 * (1 - stab) : 0), dx = Math.cos(a), dy = Math.sin(a);
      inked(c, h[0], h[1], h[0] + dx * 5.2, h[1] + dy * 5.2, C.blade, 1.1);
      line(c, h[0] - dy, h[1] + dx, h[0] + dy, h[1] - dx, C.gold, 0.9);
    }
  }
  if (kind !== 'shieldbearer' || !face) arm(W / 2 - 0.6, sy, HR[0], HR[1]);
  if (kind === 'shieldbearer' && face) arm(W / 2 - 0.6, sy, HR[0], HR[1]);
  const hy = -14.8 - br - bob;
  if (kind === 'archer') hood(c, 0, hy, rgb(team), face, W);
  else if (kind === 'scout') hood(c, 0, hy, '#3d5438', face, W);
  else helmet(c, 0, hy, S, face, null);
  c.restore();
}

// ---------- всадник ----------
function rider(c, o) {
  const { side: S, front: F, team, pose } = o, [coat, dark] = COATS[o.variant || 0], face = F > 0.15, swing = pose === 1 ? Math.sin(o.ph * TAU) : 0;
  const th = pose === 2 ? Math.sin(clamp(o.pp, 0, 1) * Math.PI) : 0, bob = pose === 1 ? Math.abs(swing) * 1.2 : 0;
  for (let i = 0; i < 4; i++) {                                                    // ноги коня: галоп
    const lx = [-8.5 * S - 2.4 * (1 - S), -4.5 * S + 2.4 * (1 - S), 4.5 * S - 2.4 * (1 - S), 8.5 * S + 2.4 * (1 - S)][i];
    const ph = o.ph * TAU + i * 1.3, sx = pose === 1 ? Math.sin(ph) * 3.2 * S : 0, lift = pose === 1 ? Math.max(0, Math.cos(ph)) * 2.6 : 0;
    inked(c, lx, -8 - bob, lx + sx, -lift - 1, dark, 2.6); ellip(c, lx + sx, -lift - 0.4, 1.5, 0.9, '#1a1817');
  }
  const rx = 6 + 6.5 * S, ry = 7.6 - 2.3 * S, cy = -10.5 - bob;
  if (F < -0.15) { ellip(c, 0, cy - 8 + S, 2.6, 4.4, dark, 1); }                    // голова коня видна за всадником лишь макушкой
  ellip(c, -S * 1, cy, rx, ry, coat, 1.1);
  const g = c.createLinearGradient(0, cy - ry, 0, cy + ry); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
  c.fillStyle = g; c.beginPath(); c.ellipse(-S, cy, rx - 0.5, ry - 0.5, 0, 0, TAU); c.fill();
  line(c, -S * 13, cy + 1, -S * 15.5, cy + 7 + swing, dark, 2.2);                    // хвост
  const hx = S * 11.5, hy = face ? lerp(-3.5, -17, S) : lerp(-19, -17, S);
  if (face || S > 0.2) {
    poly(c, [[S * 6, cy - 3], [S * 6 + 2, cy + 2], [hx, hy + 3], [hx - 1.4, hy - 3]], coat, 0.9);
    inked(c, S * 5.5, cy - 4, hx - 1, hy - 2, dark, 1.6);                           // грива
    ellip(c, hx + S * 1.4, hy + 1.4, 3, 4.4 - S * 1.2, coat, 1, S * 0.9);
    ellip(c, hx + S * 2.6, hy + 3.6, 1.6, 1.4, dark); ellip(c, hx + S * 0.4, hy - 0.6, 0.5, 0.5, INK);
    poly(c, [[hx - 1.2, hy - 2.4], [hx - 0.4, hy - 5], [hx + 0.6, hy - 2.4]], coat, 0.7);
  }
  ellip(c, 0, cy - 2, 4.4 + 3 * S, 3, rgb(team), 0.9);                              // попона
  const ry0 = -19 - bob, ty1 = -13 - bob, W = 9.5 - 2.5 * S;                        // всадник
  poly(c, [[-W / 2, ry0 + 0.6], [-W / 2 + 1, ry0], [W / 2 - 1, ry0], [W / 2, ry0 + 0.6], [W / 2 - 0.6, ty1], [-W / 2 + 0.6, ty1]], rgb(team), 1.1);
  line(c, -W / 2 + 0.5, ry0 + 4, W / 2 - 0.5, ry0 + 4, C.belt, 1.3);
  const sh = face ? [-W / 2 - 2.5, -15 - bob] : [S * 3 - 1, -15 - bob];
  kiteShield(c, sh[0], sh[1], rgb(team), 0.62);
  const a = (-40 + th * 30) * Math.PI / 180, lx = S * 4 + th * S * 3, ly = -16 - bob;
  inked(c, lx - Math.cos(a) * 5, ly - Math.sin(a) * 5, lx + Math.cos(a) * 18 * Math.max(0.4, S + 0.3), ly + Math.sin(a) * 14, C.shaft, 1.4);
  poly(c, [[lx + Math.cos(a) * 20 * Math.max(0.4, S + 0.3), ly + Math.sin(a) * 15.5], [lx + Math.cos(a) * 17 * Math.max(0.4, S + 0.3) - 1, ly + Math.sin(a) * 13 - 1], [lx + Math.cos(a) * 17 * Math.max(0.4, S + 0.3) + 1, ly + Math.sin(a) * 13 + 1]], '#d0d7e2', 0.7);
  ellip(c, lx, ly, 1.4, 1.4, C.hand, 0.7);
  helmet(c, 0, -23.2 - bob, S, face, rgb(team, 0.9));
}

// ---------- таран ----------
function ram(c, o) {
  const { side: S, front: F, pose } = o, fx = S, fy = 0.55 * F, fl = Math.hypot(fx, fy) || 1, ux = fx / fl, uy = fy / fl, nx = -uy, ny = ux;
  const L = 38 * (0.55 + 0.45 * S), Wd = 9, pp = o.pp;
  const off = pose === 2 ? (pp < 0.5 ? -5 * (pp / 0.5) : lerp(-5, 7, clamp((pp - 0.5) / 0.3, 0, 1))) * (pp > 0.8 ? lerp(1, 0, (pp - 0.8) / 0.2) : 1) : 0;
  const cx = 0 + ux * off, cy = -7 + uy * off;
  const P = (a, b) => [cx + ux * a + nx * b, cy + uy * a + ny * b];
  for (const w of [-1, 1]) for (const a of [-L * 0.28, L * 0.28]) {                    // колёса рамы
    const [wx, wy] = [cx + ux * a * 0.9 + nx * w * 8.5, 0 + uy * a * 0.9 + ny * w * 3 - 0];
    ellip(c, wx, wy - 3, 3.2 * (0.5 + 0.5 * S + 0.5 * Math.abs(F) * 0.3), 3.2, '#3a2a1c', 1);
  }
  poly(c, [P(-L / 2, -Wd / 2), P(L / 2, -Wd / 2), P(L / 2, Wd / 2), P(-L / 2, Wd / 2)], '#6b4527', 1.2);
  for (const k of [-0.36, -0.12, 0.12, 0.36]) poly(c, [P(L * k - 1.4, -Wd / 2 - 0.4), P(L * k + 1.4, -Wd / 2 - 0.4), P(L * k + 1.4, Wd / 2 + 0.4), P(L * k - 1.4, Wd / 2 + 0.4)], '#3b4047', 0.7);   // обручи
  line(c, ...P(-L / 2 + 2, -1.5), ...P(L / 2 - 2, -1.5), 'rgba(255,255,255,.18)', 1);
  poly(c, [P(L / 2, -Wd / 2 - 0.4), P(L / 2 + 7, 0), P(L / 2, Wd / 2 + 0.4)], '#5c636e', 1.1);   // конус-наконечник
  line(c, ...P(L / 2 + 1, 0), ...P(L / 2 + 5, 0), '#8a93a0', 0.8);
  for (const k of [-0.28, 0.28]) { line(c, ...P(L * k, -Wd / 2), ...P(L * k, -Wd / 2 - 3), '#3b4047', 1.2); line(c, ...P(L * k, Wd / 2), ...P(L * k, Wd / 2 + 3), '#3b4047', 1.2); }   // рукояти
}

// ---------- кэш спрайтов ----------
const cache = new Map();
const mkCv = n => { const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv; };
function sprite(kind, owner, d, pose, fr, tier, variant) {
  const key = kind + '|' + owner + '|' + d + '|' + pose + '|' + fr + '|' + tier + '|' + variant;
  let cv = cache.get(key);
  if (cv) return cv;
  if (cache.size > 900) cache.clear();                                             // защита памяти телефона
  const box = BOX[kind] || 40, ang = d * Math.PI / 4;
  cv = mkCv(Math.round(box * tier));
  const c = cv.getContext('2d');
  c.scale(tier, tier); c.translate(box / 2, box * 0.74); c.lineJoin = 'round'; c.lineCap = 'round';
  const o = { kind, team: teamRgb(owner), side: Math.sin(ang), front: Math.cos(ang), pose, ph: fr / 8, pp: fr / 5, br: pose === 0 && fr ? 0.5 : 0, variant };
  ellip(c, 2, 1, kind === 'cavalry' ? 10 : kind === 'ram' ? 16 : 6, kind === 'cavalry' ? 4 : kind === 'ram' ? 5 : 2.6, 'rgba(0,0,0,0.36)');
  (kind === 'cavalry' ? rider : kind === 'ram' ? ram : man)(c, o);
  cache.set(key, cv);
  return cv;
}
const lift = v => Math.round(v + (255 - v) * 0.3);
const teamRgb = o => COLORS[o % COLORS.length].map(lift);
const rgbCss = (o, a = 1) => `rgba(${teamRgb(o).join(',')},${a})`;

// ---------- динамика ----------
const shots = [], corpses = [], lastShot = new Map(), prev = new Map();
function pill(ctx, x, y, text, color, font = 11) {
  ctx.font = `800 ${font}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + 10;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 8, w, 16, 8);
  ctx.fillStyle = 'rgba(20,26,20,.9)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = color; ctx.stroke();
  ctx.fillStyle = '#fff3c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 0.5);
}
function banner(ctx, px, py, k, owner, t, seed) {                                  // шест 28 px, золотое навершие, штандарт 12x16 с волной
  const x0 = px + 3.5 * k, top = py - 28 * k;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2, 2.8 * k); ctx.beginPath(); ctx.moveTo(x0, py - 1 * k); ctx.lineTo(x0, top); ctx.stroke();
  ctx.strokeStyle = C.belt; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.stroke();
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(x0, top - 1 * k, 1.8 * k, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
  const w = 12 * k, h = 16 * k, N = 6, top0 = top + 1.5 * k;
  ctx.beginPath(); ctx.moveTo(x0, top0);
  for (let i = 1; i <= N; i++) ctx.lineTo(x0 + w * i / N, top0 + Math.sin(t * 3 + i * 0.9 + seed) * 1.3 * k * i / N);
  for (let i = N; i >= 0; i--) ctx.lineTo(x0 + w * i / N, top0 + h * (1 - 0.1 * i / N) + Math.sin(t * 3 + i * 0.9 + seed) * 1.3 * k * i / N);
  ctx.closePath(); ctx.fillStyle = rgbCss(owner); ctx.fill(); ctx.lineWidth = Math.max(0.8, 1 * k); ctx.strokeStyle = INK; ctx.stroke();
  const mx = x0 + w * 0.5, my = top0 + h * 0.48;
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(mx, my, 2.2 * k, 0, TAU); ctx.fill();
  ctx.fillRect(mx - 0.6 * k, my - 4.5 * k, 1.2 * k, 9 * k); ctx.fillRect(mx - 3.5 * k, my - 0.6 * k, 7 * k, 1.2 * k);
}

const figCount = s => {
  if (s.type === 'battering_ram') return 1;
  const n = count(s);
  return clamp(Math.round(n / 2), 1, s.type === 'cavalry' ? 8 : MAX_FIG);
};
const radiusWorld = s => 2 * (s.type === 'battering_ram' ? 26 : Math.max(22, Math.ceil(Math.sqrt(figCount(s) * 1.4)) * (s.type === 'cavalry' ? 9 : 6.5) + 7));   // ×2 вместе с бойцами
export const squadRadiusPx = (s, cam) => Math.max(10, radiusWorld(s) * cam.scale);

function layout(s) {                                                               // позиции фигур в мире, строй повёрнут по направлению
  const n = figCount(s), gap = (s.type === 'cavalry' ? 21 : 15) * SF * 1.1, cs = Math.cos(s.face), sn = Math.sin(s.face), out = [];
  if (s.type === 'battering_ram') {
    out.push({ x: s.x, y: s.y, kind: 'ram', i: 0 });
    for (let k = 0; k < 4; k++) {                                                  // расчёт: по 2 с каждого борта
      const side = k < 2 ? -1 : 1, along = (k % 2 ? 1 : -1) * 16, lx = along, ly = side * 22;
      out.push({ x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs, kind: 'crew', i: k + 1 });
    }
    return out;
  }
  const per = Math.max(1, Math.round(Math.sqrt(n * 1.4))), rows = Math.ceil(n / per), bearer = n >= 3 ? Math.floor(n / 2) : -1;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per), col = i % per, inRow = row === rows - 1 ? n - row * per : per;
    const lx = -(row - (rows - 1) / 2) * gap * 0.9, ly = (col - (inRow - 1) / 2) * gap + (row % 2 ? gap * 0.2 : 0);
    out.push({ x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs, kind: i === bearer ? 'standard_bearer' : s.type, i });
  }
  return out;
}
const SPRITE_KIND = { sniper: 'archer', artillery: 'infantry', tank: 'infantry' };    // старые типы из сохранений
const dirOf = face => { const dx = Math.cos(face), dy = Math.sin(face); return { d: Math.round(Math.atan2(Math.abs(dx), dy) / (Math.PI / 4)), mirror: dx < -0.01 }; };
const fract = v => v - Math.floor(v);

function spawnCorpses(s0, n, t) {
  for (let k = 0; k < n && corpses.length < 160; k++) {
    const a = Math.random() * TAU, r = Math.random() * radiusWorld(s0) * 0.7;
    corpses.push({ x: s0.x + Math.cos(a) * r, y: s0.y + Math.sin(a) * r, kind: s0.type === 'battering_ram' ? 'infantry' : (SPRITE_KIND[s0.type] || s0.type), owner: s0.owner, t0: t, rot: (Math.random() < 0.5 ? -1 : 1) * (1.35 + Math.random() * 0.3) });
  }
}

export function drawSquads(ctx, cam, dpr, W, sel, sprites, t) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const k = cam.scale, tier = k * dpr < 1.3 ? 1 : k * dpr < 2.6 ? 2 : 3, far = k < 0.18;
  const S = (x, y) => [(x - cam.x) * k + cam.viewW / 2, (y - cam.y) * k + cam.viewH / 2];
  // падение бойцов: убыль фигур в отряде и гибель отряда
  const now = new Map();
  for (const s of W.squads) now.set(s.id, s);
  for (const [id, p] of prev) {
    const s = now.get(id);
    if (!s) spawnCorpses(p, p.n, t);
    else if (figCount(s) < p.n) spawnCorpses(s, p.n - figCount(s), t);
  }
  prev.clear();
  for (const s of W.squads) prev.set(s.id, { x: s.x, y: s.y, type: s.type, owner: s.owner, n: figCount(s) });
  // павшие: переворот, затем растворение за 6 секунд
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i], u = (t - c.t0) / 6;
    if (u >= 1) { corpses.splice(i, 1); continue; }
    const [x, y] = S(c.x, c.y);
    if (x < -30 || y < -30 || x > cam.viewW + 30 || y > cam.viewH + 30) continue;
    const bk = BOX[c.kind] || 40, fall = Math.min(1, (t - c.t0) / 0.4), sp = sprite(c.kind === 'cavalry' ? 'infantry' : c.kind, c.owner, 0, 0, 0, tier, 0);
    ctx.save(); ctx.globalAlpha = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1;
    ctx.translate(x, y); ctx.rotate(c.rot * fall);
    ctx.drawImage(sp, -20 * k, -29.6 * k, 40 * k, 40 * k);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = (u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1) * 0.8;
    ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(x + 7 * k, y + 2 * k, 2.2 * k, 0, TAU); ctx.fill();    // рядом лежит щит
    ctx.restore(); void bk;
  }
  const list = [...W.squads].sort((a, b) => a.y - b.y);
  for (const s of list) {
    const [sx, sy] = S(s.x, s.y), R = squadRadiusPx(s, cam);
    if (sx < -R - 60 || sy < -R - 80 || sx > cam.viewW + R + 60 || sy > cam.viewH + R + 60) continue;
    const mine = s.owner === 0, kindBase = SPRITE_KIND[s.type] || s.type, ranged = RANGED.has(s.type);
    const moving = !!s.path && !s.fight, fighting = !!s.fight, isSel = sel.has(s.id);
    if (isSel) {
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,20,0,.75)'; ctx.beginPath(); ctx.arc(sx, sy, R + 4, 0, TAU); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = '#ffd45a'; ctx.beginPath(); ctx.arc(sx, sy, R + 4, 0, TAU); ctx.stroke();
      if (s.dest) {
        const [dx, dy] = S(s.dest.x, s.dest.y);
        ctx.save(); ctx.setLineDash([9, 8]); ctx.lineDashOffset = -t * 22; ctx.lineCap = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,230,130,.95)';
        ctx.beginPath(); ctx.moveTo(sx, sy);
        for (let q = s.pi; q < s.path.length; q++) { const [px, py] = S(s.path[q][0], s.path[q][1]); ctx.lineTo(px, py); }
        ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(dx, dy, 6, 0, TAU); ctx.stroke(); ctx.restore();
      }
    }
    let figs = layout(s);
    if (far) figs = figs.slice(0, 3);
    const { d, mirror } = dirOf(s.face), cs = Math.cos(s.face), sn = Math.sin(s.face), spd = s.type === 'cavalry' ? 2.4 : 1.7;
    figs.sort((a, b) => a.y - b.y);
    for (const f of figs) {
      const [px, py] = S(f.x, f.y);
      let pose = 0, fr = Math.floor(fract(t * 0.8 + f.i * 0.37) * 2), kind = f.kind === 'standard_bearer' ? 'standard_bearer' : (f.kind === 'crew' ? 'crew' : SPRITE_KIND[f.kind] || f.kind);
      if (f.kind === 'ram' || f.kind === 'crew') {
        if (fighting) { pose = f.kind === 'ram' ? 2 : 1; fr = Math.floor(fract(t * 1.1) * (pose === 2 ? 6 : 8)); } else if (moving) { pose = 1; fr = Math.floor(fract(t * 1.2 + f.i * 0.05) * 8); }
      } else if (fighting) { pose = ranged ? 3 : 2; fr = Math.floor(fract(t * 1.4 + f.i * 0.19) * 6); }
      else if (moving) { pose = 1; fr = Math.floor(fract(t * spd + f.i * 0.13) * 8); }
      const sk = f.kind === 'ram' ? 'ram' : kind, box = BOX[sk] || 40, variant = sk === 'cavalry' ? f.i % 3 : 0;
      const sp = sprite(sk, s.owner, d, pose, fr, tier, variant), size = box * k;
      if (moving && !far && f.i % 2 === 0) {                                       // пыль из-под ног
        for (let q = 0; q < 2; q++) {
          const u = fract(t * 1.3 + f.i * 0.31 + q * 0.5);
          ctx.fillStyle = `rgba(180,170,150,${0.28 * (1 - u)})`; ctx.beginPath();
          ctx.arc(px - cs * (3 + u * 9) * k + (q ? 3 : -3) * k, py - sn * (3 + u * 9) * k * 0.6 - 1 * k, (1.2 + u * 2.6) * k, 0, TAU); ctx.fill();
        }
      }
      ctx.save(); ctx.translate(px, py);
      if (mirror) ctx.scale(-1, 1);
      const sz = size * (f.kind === 'ram' ? 1.54 : 0.85 * SF * 1.15);                                   // отряд на 15% компактнее
      ctx.drawImage(sp, -sz / 2, -sz * 0.74, sz, sz);
      ctx.restore();
      if (kind === 'standard_bearer') banner(ctx, px, py, k * SF * 1.15, s.owner, t, f.i);
      if (fighting && !far && !ranged && f.i % 2 === 0) {                          // дуга удара и искры
        const u = fract(t * 2 + f.i * 0.23);
        if (u < 0.4) {
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - u / 0.4)})`; ctx.lineWidth = Math.max(1, 1.4 * k); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(px + cs * 7 * k, py - 9 * k + sn * 3 * k, 7 * k, s.face - 0.9, s.face + 0.9); ctx.stroke();
          ctx.fillStyle = `rgba(255,${170 + (f.i * 37) % 60},60,${0.9 - u})`;
          for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(px + cs * (11 + q * 2) * k + (q - 1) * 2 * k, py - 8 * k + sn * 5 * k - q * 1.5 * k, Math.max(0.8, (1.1 - q * 0.2) * k), 0, TAU); ctx.fill(); }
        }
      }
      if (fighting && ranged && f.i % 3 === 0 && t - (lastShot.get(s.id + ':' + f.i) || 0) > 1.1) {   // выстрел: стрела или болт по параболе
        lastShot.set(s.id + ':' + f.i, t - Math.random() * 0.3);
        const tg = W.squads.find(q => q.id === s.fight), tx = tg ? tg.x : f.x + cs * 70, ty = tg ? tg.y : f.y + sn * 70;
        if (shots.length < 120) shots.push({ x0: f.x, y0: f.y, x1: tx + (Math.random() - 0.5) * 24, y1: ty + (Math.random() - 0.5) * 24, t0: t, dur: Math.max(0.35, Math.hypot(tx - f.x, ty - f.y) / 260), bolt: s.type === 'crossbowman' });
      }
    }
    if (!far) {
      const top = sy - R - 6, bk = clamp(0.55 + k * 0.2, 0.6, 1);                  // плашка: значок рода войск и число бойцов
      const icon = sprites.icon(s.type, mine ? 0 : 1), col = rgbCss(s.owner);
      ctx.save(); ctx.translate(sx, top); ctx.scale(bk, bk); ctx.translate(-sx, -top);
      if (icon) { ctx.drawImage(icon, sx - 17, top - 26, 34, 25.5); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.beginPath(); ctx.roundRect(sx - 17, top - 26, 34, 25.5, 6); ctx.stroke(); }
      pill(ctx, sx + 20, top - 7, String(count(s)), col, 10);
      ctx.restore();
      if (s.hp < s.maxHp) {
        const fh = s.hp / s.maxHp, w = 34;
        ctx.fillStyle = 'rgba(8,10,6,.75)'; ctx.fillRect(sx - w / 2, top + 1, w, 4);
        ctx.fillStyle = fh > 0.5 ? '#5fd35f' : fh > 0.25 ? '#f0c443' : '#e5484d'; ctx.fillRect(sx - w / 2 + 0.5, top + 1.5, (w - 1) * fh, 3);
      }
    } else {
      ctx.fillStyle = rgbCss(s.owner); ctx.beginPath(); ctx.arc(sx, sy - 6, 3, 0, TAU); ctx.fill();
    }
    void kindBase;
  }
  for (let i = shots.length - 1; i >= 0; i--) {                                    // летящие стрелы и болты
    const a = shots[i], u = (t - a.t0) / a.dur;
    if (u >= 1) { shots.splice(i, 1); continue; }
    const pos = v => { const wx = lerp(a.x0, a.x1, v), wy = lerp(a.y0, a.y1, v), h = Math.sin(Math.PI * v) * Math.hypot(a.x1 - a.x0, a.y1 - a.y0) * 0.18; const [x, y] = S(wx, wy); return [x, y - h * k - 10 * k]; };
    const [hx, hy] = pos(u), [tx, ty] = pos(Math.max(0, u - 0.06)), L = a.bolt ? 0.7 : 1;
    const dx = hx - tx, dy = hy - ty, dl = Math.hypot(dx, dy) || 1;
    ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, 2 * k); ctx.beginPath(); ctx.moveTo(hx - dx / dl * 7 * k * L, hy - dy / dl * 7 * k * L); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = a.bolt ? '#cfd6e0' : '#f1ede2'; ctx.lineWidth = Math.max(0.8, 1 * k); ctx.stroke();
  }
  ctx.restore();
}

export function squadAtScreen(W, cam, sx, sy, owner = -1) {
  let best = null, bd = Infinity;
  for (const s of W.squads) {
    if (owner >= 0 && s.owner !== owner) continue;
    const px = (s.x - cam.x) * cam.scale + cam.viewW / 2, py = (s.y - cam.y) * cam.scale + cam.viewH / 2;
    const d = Math.hypot(px - sx, py - sy);
    if (d < squadRadiusPx(s, cam) + 10 && d < bd) { bd = d; best = s; }
  }
  return best;
}
void TYPES;
