// Отряды на карте: детализированные бойцы вместо точек. Все фигуры рисуются процедурно один раз в кэш
// (тип, цвет страны, 5 ракурсов + зеркало, кадр позы) и дальше только копируются на холст fx.
// Динамика поверх кэша: штандарт, пыль, дуги ударов, искры, летящие стрелы, павшие бойцы.
import { COLORS } from './strategy.js?v=440';
import { TYPES, count } from './world.js?v=440';
import { createBodyField, stepBodies, triggerLunge, attackRange, hasShield } from './clash.js?v=440';

const TAU = Math.PI * 2, INK = '#1a1817';
const C = {
  boot: '#4a3222', pants: '#3b3530', belt: '#5c3c24', buckle: '#b8bec7', brace: '#6b462a', skin: '#e0b18c', hand: '#d9a782',
  sleeve: '#cbbba0', steelHi: '#d4dae3', steel: '#8c95a3', steelLo: '#4c535e', blade: '#cfd6e0', gold: '#c99e42', wood: '#7a4d28',
  shaft: '#6e4726', stock: '#6b4223', limb: '#7b8491', quiver: '#593a22', vest: '#6e5036',
};
const COATS = [['#6e4228', '#2d1a10'], ['#2a292b', '#121113'], ['#cfc9be', '#8d8679']];
const BOX = { cavalry: 56, ram: 84 };                          // сторона кадра спрайта в единицах мира (по умолчанию 40)
const RANGED = new Set(['archer', 'crossbowman', 'sniper']);
import { M as PROP } from './proportions.js?v=440';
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
function topHelmet(c, x, y, r) {                                  // круглый стальной шлем-капеллина сверху: обод, ребро, 4 заклёпки
  c.beginPath(); c.arc(x, y, r + 0.9, 0, TAU); c.fillStyle = C.steelLo; c.fill();
  const g = c.createRadialGradient(x - 1, y - 1.2, 0.3, x, y, r);
  g.addColorStop(0, C.steelHi); g.addColorStop(0.6, C.steel); g.addColorStop(1, C.steelLo);
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = g; c.fill(); c.lineWidth = 1; c.strokeStyle = INK; c.stroke();
  line(c, x - r + 0.8, y, x + r - 0.8, y, C.steelLo, 0.9);
  for (const [dx, dy] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) ellip(c, x + dx, y + dy, 0.45, 0.45, '#2b2f36');
}
function glove(c, x, y) { ellip(c, x, y, 1.7, 1.55, '#6b462a', 0.9); ellip(c, x + 0.3, y - 0.3, 0.6, 0.5, 'rgba(255,255,255,.12)'); }   // кожаная рукавица на рукояти
function topShield(c, team, SW, th = 0) {                                // ростовой щит перед левым плечом под ~25°: цветное поле, кант, белая полоса, умбон
  c.save(); c.translate(4.6 + th * 2.2, -SW * 0.45 - 0.6); c.rotate(0.45);
  const big = SW > 8, rx = big ? 8.4 : 6.2, ry = big ? 5.4 : 4.2;
  c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, TAU); c.fillStyle = rgb(team); c.fill(); c.lineWidth = 1.4; c.strokeStyle = INK; c.stroke();
  c.beginPath(); c.ellipse(0, 0, rx - 1.3, ry - 1.3, 0, 0, TAU); c.lineWidth = 1; c.strokeStyle = C.gold; c.stroke();
  line(c, -rx + 2, 0, rx - 2, 0, '#f3efe2', 1.2);
  c.beginPath(); c.arc(0, 0, 1.6, 0, TAU); c.fillStyle = '#8f98a6'; c.fill(); c.lineWidth = 0.9; c.strokeStyle = INK; c.stroke();
  c.restore();
}
// пеший боец сверху (90°): фигура смотрит вдоль +x, поворот по взгляду делает drawSquads
function man(c, o) {
  const { kind, team, pose, ph, pp } = o;
  const sw = pose === 1 ? Math.sin(ph * TAU) : 0, th = pose === 2 ? Math.sin(clamp(pp, 0, 1) * Math.PI) : 0, dr = pose === 3 ? clamp(pp / 0.7, 0, 1) : 0;
  const heavy = kind === 'shieldbearer', light = kind === 'archer' || kind === 'scout', SW = heavy ? 8.6 : 7.6;
  const bodyCol = light ? C.vest : rgb(team), armCol = light ? C.sleeve : rgb(team);
  c.save(); c.rotate(sw * 0.07 + th * 0.05);
  if (pose === 0 || pose === 1) {                                                // ступни: попеременно выдвигаются вперёд-назад
    const stp = pose === 1 ? sw : 0;
    ellip(c, 3.2 + stp * 3.0, -SW * 0.35, 2.2, 1.4, C.boot, 0.9);
    ellip(c, 3.2 - stp * 3.0, SW * 0.35, 2.2, 1.4, C.boot, 0.9);
  }                     // покачивание плеч в такт шагу
  if (kind === 'infantry' || kind === 'shieldbearer' || kind === 'spearman') topShield(c, team, SW, th);
  ellip(c, 0, 0, 4.9, SW, bodyCol, 1.2);                          // плечи: овал поперёк взгляда
  if (heavy) for (const s of [-1, 1]) line(c, -4, s * SW * 0.45, 4, s * SW * 0.45, 'rgba(0,0,0,.35)', 0.7);   // пластины наплечников
  else for (let k = -2; k <= 2; k++) line(c, -3.6, k * SW * 0.3, 3.6, k * SW * 0.3, 'rgba(0,0,0,.22)', 0.5);  // стёжка
  if (light) line(c, -4.4, 0, 4.4, 0, C.belt, 1.1);
  let HR = [5.8 + th * 4.2, SW * 0.62], HL = [3.8, -SW * 0.62];
  if (kind === 'archer') { HL = [7.2, 0]; HR = [lerp(2.8, 5.4, dr), SW * 0.22]; }
  if (kind === 'spearman') { HR = [2.6, 0.9]; HL = [9.2, -0.4]; }
  if (kind === 'crossbowman') { HL = [5.2, -0.6]; HR = [7.6, 0.6]; }
  inked(c, 1.5, -SW * 0.85, HL[0], HL[1], armCol, 2.3);
  inked(c, 1.5, SW * 0.85, HR[0], HR[1], armCol, 2.3);
  if (kind === 'infantry') {                                      // меч: рукоять, навершие, гарда, клинок с долом
    const L = 9.8, hy = HR[1] - 0.3 * th, hx = HR[0];
    inked(c, hx - 2.4, hy, hx, hy, '#4a2f1c', 1.6);
    ellip(c, hx - 2.8, hy, 0.9, 0.9, C.gold, 0.6);
    line(c, hx + 0.6, hy - 2.2, hx + 0.6, hy + 2.2, C.gold, 1.4);
    inked(c, hx + 1.2, hy, hx + L, hy, C.blade, 1.5);
    line(c, hx + 1.8, hy, hx + L - 1, hy, '#8a93a0', 0.5);
  } else if (kind === 'shieldbearer') {                           // шестопёр: 6 лепестков на головке
    const hx = HR[0] + 4.5 + th * 2, hy = HR[1];
    inked(c, HR[0], HR[1], hx, hy, C.shaft, 1.5);
    for (let p = 0; p < 6; p++) { const a = p / 6 * TAU; ellip(c, hx + Math.cos(a) * 1.8, hy + Math.sin(a) * 1.8, 1.1, 1.1, '#7b838f', 0.6); }
    ellip(c, hx, hy, 1.7, 1.7, '#8f98a6', 0.8);
  } else if (kind === 'spearman') {                               // древко от правой руки у пояса вперёд, левая держит середину, стальной лист
    const tx = 18.5;
    inked(c, 1.8, 0, tx, 0, C.shaft, 1.5);
    poly(c, [[tx + 3.4, 0], [tx - 0.6, -2], [tx - 0.6, 2]], '#d0d7e2', 0.9);
    line(c, tx - 0.2, -0.5, tx + 2.4, -0.2, '#ffffff', 0.5);
    line(c, tx - 1.2, 0, tx - 2.8, 0, '#c9a24a', 0.9);
  } else if (kind === 'archer') {                                 // лук перед грудью: левая рука на середине, правая оттягивает тетиву
    const bx = HL[0] - 3.2;
    c.beginPath(); c.moveTo(bx, -8); c.quadraticCurveTo(HL[0] + 3.4, 0, bx, 8); c.strokeStyle = INK; c.lineWidth = 2.6; c.stroke();
    c.strokeStyle = C.wood; c.lineWidth = 1.4; c.stroke();
    line(c, bx, -8, HR[0], HR[1], '#d8d2c5', 0.5); line(c, HR[0], HR[1], bx, 8, '#d8d2c5', 0.5);
    inked(c, HR[0], HR[1], HL[0] + 6, 0, C.shaft, 0.8);
    poly(c, [[-4.6, -2.6], [-2.6, -2.6], [-2.6, 2.6], [-4.6, 2.6]], C.quiver, 0.9);
    for (const k of [-1.6, 0, 1.6]) line(c, -3.6, k, -6.2, k - 1.2, '#f1ede2', 0.6);   // колчан за спиной со стрелами
  } else if (kind === 'crossbowman') {                            // ложе в обеих руках, поперечная дуга, стремя, болт в желобе
    inked(c, -1, 0, 11, 0, C.stock, 2.4);
    inked(c, 10, -7, 10, 7, C.limb, 1.6);
    line(c, 10, -7, 4, 0, '#d8d2c5', 0.5); line(c, 4, 0, 10, 7, '#d8d2c5', 0.5);
    c.beginPath(); c.arc(12.8, 0, 1.4, 0, TAU); c.strokeStyle = C.gold; c.lineWidth = 0.9; c.stroke();
    inked(c, 4, 0, 15, 0, '#cfd6e0', 1.1);
    poly(c, [[17, 0], [14.4, -1.3], [14.4, 1.3]], '#d0d7e2', 0.8);
  } else if (kind === 'scout') {                                  // два кинжала по бокам
    for (const [h, sg] of [[HR, 1], [HL, -1]]) inked(c, h[0], h[1], h[0] + 4.8, h[1] + sg * 3, C.blade, 1.1);
  }
  glove(c, HL[0], HL[1]); glove(c, HR[0], HR[1]);                  // рукавицы поверх оружия: хват
  if (light) {                                                    // капюшон в цвет страны с рваным краем
    const hc = kind === 'scout' ? '#3d5438' : rgb(team);
    c.beginPath(); c.arc(1.2, 0, 4.1, 0, TAU); c.fillStyle = hc; c.fill(); c.lineWidth = 1; c.strokeStyle = INK; c.stroke();
    for (let q = 0; q < 4; q++) { const a = q / 4 * TAU + 0.4; poly(c, [[1.2 + Math.cos(a) * 3.6, Math.sin(a) * 3.6], [1.2 + Math.cos(a) * 5.2, Math.sin(a) * 5.2], [1.2 + Math.cos(a + 0.4) * 3.6, Math.sin(a + 0.4) * 3.6]], hc, 0.8); }
  } else topHelmet(c, 1.2, 0, 3.3);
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
  { const ex = lx + Math.cos(a) * 16 * Math.max(0.4, S + 0.3), ey = ly + Math.sin(a) * 12; poly(c, [[ex, ey], [ex + 5, ey - 1.6], [ex + 5, ey + 1.6]], rgb(team), 0.8); }   // флажок на копье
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
  c.imageSmoothingEnabled = false;
  c.scale(tier, tier); c.translate(box / 2, box * 0.74); c.lineJoin = 'round'; c.lineCap = 'round';
  const o = { kind, team: teamRgb(owner), side: Math.sin(ang), front: Math.cos(ang), pose, ph: fr / 8, pp: fr / 5, br: pose === 0 && fr ? 0.5 : 0, variant };
  if (kind === 'cavalry' || kind === 'ram') ellip(c, 2, 1, kind === 'cavalry' ? 10 : 16, kind === 'cavalry' ? 4 : 5, 'rgba(0,0,0,0.36)');
  (kind === 'cavalry' ? rider : kind === 'ram' ? ram : man)(c, o);
  cache.set(key, cv);
  return cv;
}
const lift = v => Math.round(v + (255 - v) * 0.3);
const teamRgb = o => COLORS[o % COLORS.length].map(lift);
const rgbCss = (o, a = 1) => `rgba(${teamRgb(o).join(',')},${a})`;

// ---------- динамика ----------
const shots = [], corpses = [], lastShot = new Map(), prev = new Map(), drops = [], dust = [], impacts = [];
const fxp = [], swingSeen = new Map(), swingTime = new Map(), bodyField = createBodyField(8192, 8192);   // частицы ударов, учёт размахов штурма, сетка тел
let curT = 0;
const figSt = new Map();                                                         // состояние каждого бойца: положение, угол, фаза шага
let lastT = 0;
// боец: фактическая скорость по пройденному пути; шаг и поворот следуют за ней, без таймера
function figState(s, f, dt, byId) {
  const key = s.id + ':' + f.i;
  let st = figSt.get(key);
  if (!st) { st = { x: f.x, y: f.y, face: s.face, phase: Math.random(), walk: 0, speed: 0, ox: 0, oy: 0, kx: 0, ky: 0, lunge: 0, lungeLen: 4, hitFlash: 0, atkCd: Math.random() * 0.6 }; figSt.set(key, st); }
  if (st.frameT === curT) return st;                                             // за кадр состояние считается один раз
  st.frameT = curT;
  st.owner = s.owner; st.type = s.type; st.engage = !!s.fight; st.swingTtl = Math.max(0, (st.swingTtl || 0) - dt);
  st.melee = !RANGED.has(SPRITE_KIND[s.type] || s.type) && f.kind !== 'standard_bearer' && f.kind !== 'ram' && f.kind !== 'crew';
  const dx = f.x - st.x, dy = f.y - st.y, sp = dt > 0 ? Math.hypot(dx, dy) / dt : 0;
  st.x = f.x; st.y = f.y; st.speed = sp;
  if (sp > 0.5) st.phase += sp * dt * 0.09;                                      // шаг привязан к пройденному пути
  st.walkPhase = st.phase;
  if (sp > 2) st.moveAngle = Math.atan2(dy, dx);                                 // при перестроении боец всегда смотрит туда, куда идёт
  st.flashT = Math.max(0, (st.flashT || 0) - dt);                                // след удара: вспышка тает ~1 с
  if (st.hitFlash > 0.08) st.flashT = 1;
  st.walk += ((sp > 2 ? 1 : 0) - st.walk) * Math.min(1, dt * 6);                 // шаг плавно включается и гаснет
  let want = s.face;                                                             // дошёл до места — плавно поворачивается к общему фронту группы
  const tg = s.fight ? byId.get(s.fight) : null;
  if (sp > 2) want = st.moveAngle;                                               // на ходу — строго по вектору движения (никакой ходьбы задом или боком)
  else if (st.swingTtl > 0) want = st.swingAng;                                  // штурм: лицом к воротам или зданию
  else if (st.foe && st.engage) want = Math.atan2(st.foe.y + st.foe.oy - (f.y + st.oy), st.foe.x + st.foe.ox - (f.x + st.ox));   // схватка: лицом к своему противнику
  else if (tg) want = Math.atan2(tg.y - f.y, tg.x - f.x);                        // в бою — на врага
  let da = want - st.face; da = Math.atan2(Math.sin(da), Math.cos(da));
  st.face += da * Math.min(1, dt * (sp > 2 ? 12 : 5));                           // на ходу поворот быстрый, у места — плавный
  return st;
}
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

// бойцы отряда: при роспуске и в общей формации — свои координаты (soldiers), иначе строй по formation
function figsOf(s) {
  if (s.soldiers) return s.soldiers.map((p, i) => ({ x: p.x, y: p.y, kind: s.soldiers.length >= 3 && i === Math.floor(s.soldiers.length / 2) ? 'standard_bearer' : s.type, i }));
  return layout(s);
}
function layout(s) {                                                               // позиции фигур: строй по s.formation (шеренга / клин / каре)
  const n = figCount(s), gap = s.type === 'cavalry' ? 21 : 15, cs = Math.cos(s.face), sn = Math.sin(s.face), out = [];
  if (s.type === 'battering_ram') {
    out.push({ x: s.x, y: s.y, kind: 'ram', i: 0 });
    for (let k = 0; k < 4; k++) {                                                  // расчёт: по 2 с каждого борта
      const side = k < 2 ? -1 : 1, along = (k % 2 ? 1 : -1) * 8, lx = along, ly = side * 11;
      out.push({ x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs, kind: 'crew', i: k + 1 });
    }
    return out;
  }
  const bearer = n >= 3 ? Math.floor(n / 2) : -1, slots = [];                    // [lx вперёд по взгляду, ly поперёк]
  if (s.formation === 'wedge') {                                                 // клин: остриё вперёд, ряды шире назад
    let r = 0;
    while (slots.length < n) { for (let c = 0; c <= r && slots.length < n; c++) slots.push([-r * gap * 0.9, (c - r / 2) * gap]); r++; }
  } else if (s.formation === 'square') {                                         // каре: плотный квадрат
    const per = Math.max(1, Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / per);
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), col = i % per, inRow = row === rows - 1 ? n - row * per : per; slots.push([(row - (rows - 1) / 2) * gap * 0.85, (col - (inRow - 1) / 2) * gap * 0.85]); }
  } else if (s.formation === 'line') {                                           // шеренга: два ряда по фронту
    const cols = Math.max(1, Math.ceil(n / 2));
    for (let i = 0; i < n; i++) { const row = i < cols ? 0 : 1, col = row ? i - cols : i, inRow = row ? n - cols : cols; slots.push([row ? -gap * 0.8 : gap * 0.5, (col - (inRow - 1) / 2) * gap * 1.1]); }
  } else {                                                                       // без приказа строя: прежняя колонна
    const per = Math.max(1, Math.round(Math.sqrt(n * 1.4))), rows = Math.ceil(n / per);
    for (let i = 0; i < n; i++) { const row = Math.floor(i / per), col = i % per, inRow = row === rows - 1 ? n - row * per : per; slots.push([-(row - (rows - 1) / 2) * gap * 0.9, (col - (inRow - 1) / 2) * gap + (row % 2 ? gap * 0.2 : 0)]); }
  }
  for (let i = 0; i < n; i++) {
    const [lx, ly] = slots[i] || [0, 0];
    out.push({ x: s.x + lx * cs - ly * sn, y: s.y + lx * sn + ly * cs, kind: i === bearer ? 'standard_bearer' : s.type, i });
  }
  return out;
}
const SPRITE_KIND = { sniper: 'archer', artillery: 'infantry', tank: 'infantry' };    // старые типы из сохранений
const dirOf = face => { const dx = Math.cos(face), dy = Math.sin(face); return { d: Math.round(Math.atan2(Math.abs(dx), dy) / (Math.PI / 4)), mirror: dx < -0.01 }; };
const fract = v => v - Math.floor(v);

// щепки, камень и пыль от удара по воротам, стене или зданию; летят от атакующего
function spawnChips(at, ax, ay, t) {
  const stone = at.kind === 'keep', base = Math.atan2(at.y - ay, at.x - ax);
  for (let q = 0; q < 7 && fxp.length < 300; q++) {
    const a = base + (Math.random() - 0.5) * 2.4, v = 30 + Math.random() * 55;
    fxp.push({ x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, g: 150, t0: t, life: 0.45 + Math.random() * 0.3, col: stone ? '142,140,134' : q % 2 ? '154,106,58' : '110,71,38', r: 1.3 + Math.random() * 0.9 });
  }
  for (let q = 0; q < 2 && fxp.length < 300; q++) fxp.push({ x: at.x + (Math.random() - 0.5) * 8, y: at.y + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 14, vy: -12 - Math.random() * 10, g: 0, t0: t, life: 0.7, col: '185,178,162', r: 3, grow: 5 });
}

function spawnCorpses(s0, n, t) {
  for (let k = 0; k < n && corpses.length < 160; k++) {
    const a = Math.random() * TAU, r = Math.random() * radiusWorld(s0) * 0.7;
    corpses.push({ x: s0.x + Math.cos(a) * r, y: s0.y + Math.sin(a) * r, kind: s0.type === 'battering_ram' ? 'infantry' : (SPRITE_KIND[s0.type] || s0.type), owner: s0.owner, t0: t, rot: (Math.random() < 0.5 ? -1 : 1) * (1.35 + Math.random() * 0.3) });
  }
}

export function drawSquads(ctx, cam, dpr, W, sel, sprites, t) {
  const dtF = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
  const byId = new Map(W.squads.map(q => [q.id, q]));
  if (figSt.size > 3000) figSt.clear();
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
  for (let i = drops.length - 1; i >= 0; i--) {                                    // капли крови гаснут за 8 с
    const d0 = drops[i], u = (t - d0.t0) / 8;
    if (u >= 1) { drops.splice(i, 1); continue; }
    const [bx, by] = S(d0.x, d0.y);
    ctx.fillStyle = `rgba(140,20,20,${0.85 * (1 - u)})`; ctx.beginPath(); ctx.ellipse(bx, by, 1.6 * k + 0.4, 1.1 * k + 0.3, 0, 0, TAU); ctx.fill();
  }
  curT = t;
  // подготовка бойцов: состояния, штурмовые размахи, физика тел (расталкивание, дистанция оружия, выпады, отбрасывание)
  const prep = new Map(), bodies = [];
  for (const s of W.squads) {
    const sw = s.swing || 0, fresh = sw > 0 && swingSeen.get(s.id) !== sw;
    if (fresh) { swingSeen.set(s.id, sw); swingTime.set(s.id, t); }
    const [sx, sy] = S(s.x, s.y), R = squadRadiusPx(s, cam);
    if (far || sx < -R - 60 || sy < -R - 80 || sx > cam.viewW + R + 60 || sy > cam.viewH + R + 60) continue;
    const figs = figsOf(s);
    prep.set(s.id, figs);
    const at = s.swingAt;
    if (fresh && at) spawnChips(at, s.x, s.y, t);
    for (const f of figs) {
      const st = figState(s, f, dtF, byId);
      if (fresh && at && st.melee) { st.swingAng = Math.atan2(at.y - f.y, at.x - f.x); st.swingTtl = 0.8; st.pendLunge = (f.i % 5) * 0.06 + 0.001; }
      bodies.push(st);
    }
  }
  for (const e of stepBodies(bodyField, bodies, dtF)) {
    if (e.type === 'block') for (let q = 0; q < 5 && fxp.length < 300; q++) { const a = Math.atan2(e.uy, e.ux) + Math.PI + (Math.random() - 0.5) * 2.2; fxp.push({ x: e.x, y: e.y, vx: Math.cos(a) * (40 + Math.random() * 40), vy: Math.sin(a) * (40 + Math.random() * 40), g: 0, t0: t, life: 0.25 + Math.random() * 0.15, col: '255,224,120', r: 1.2 }); }
    else if (drops.length < 220) drops.push({ x: e.x + (Math.random() - 0.5) * 4, y: e.y + (Math.random() - 0.5) * 4, t0: t });
  }
  const list = [...W.squads].sort((a, b) => a.y - b.y);
  for (const s of list) {
    const [sx, sy] = S(s.x, s.y), R = squadRadiusPx(s, cam);
    if (sx < -R - 60 || sy < -R - 80 || sx > cam.viewW + R + 60 || sy > cam.viewH + R + 60) continue;
    const mine = s.owner === 0, kindBase = SPRITE_KIND[s.type] || s.type, ranged = RANGED.has(s.type);
    const moving = !!s.path && !s.fight, fighting = !!s.fight || t - (swingTime.get(s.id) || -9) < 1.2, isSel = sel.has(s.id);
    if (isSel) {
      if (s.scattered && s.soldiers) {                                              // рассыпанный отряд: кольцо под каждым бойцом, без общего круга
        for (const i of (s.selSoldiers && s.selSoldiers.length ? s.selSoldiers : s.soldiers.map((_, q) => q))) { const p = s.soldiers[i]; if (!p) continue; const [px, py] = S(p.x, p.y); ctx.lineWidth = 2; ctx.strokeStyle = '#ffd45a'; ctx.beginPath(); ctx.arc(px, py, 7 * k + 3, 0, TAU); ctx.stroke(); }
      } else {
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,20,0,.75)'; ctx.beginPath(); ctx.arc(sx, sy, R + 4, 0, TAU); ctx.stroke();
        ctx.lineWidth = 3; ctx.strokeStyle = '#ffd45a'; ctx.beginPath(); ctx.arc(sx, sy, R + 4, 0, TAU); ctx.stroke();
      }
      if (s.dest) {
        const [dx, dy] = S(s.dest.x, s.dest.y);
        ctx.save(); ctx.setLineDash([9, 8]); ctx.lineDashOffset = -t * 22; ctx.lineCap = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,230,130,.95)';
        ctx.beginPath(); ctx.moveTo(sx, sy);
        for (let q = s.pi; q < s.path.length; q++) { const [px, py] = S(s.path[q][0], s.path[q][1]); ctx.lineTo(px, py); }
        ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(dx, dy, 6, 0, TAU); ctx.stroke(); ctx.restore();
      }
    }
    let figs = prep.get(s.id) || figsOf(s);
    if (far) figs = figs.slice(0, 3);
    const { d, mirror } = dirOf(s.face), cs = Math.cos(s.face), sn = Math.sin(s.face), spd = s.type === 'cavalry' ? 2.4 : 1.7;
    figs.sort((a, b) => a.y - b.y);
    for (const f of figs) {
      const fa = figState(s, f, dtF, byId);
      const [px0, py0] = S(f.x + fa.ox, f.y + fa.oy);
      let pose = 0, fr = Math.floor(fract(t * 0.8 + f.i * 0.37) * 2), kind = f.kind === 'standard_bearer' ? 'standard_bearer' : (f.kind === 'crew' ? 'crew' : SPRITE_KIND[f.kind] || f.kind);
      if (f.kind === 'ram' || f.kind === 'crew') {
        if (fighting) { pose = f.kind === 'ram' ? 2 : 1; fr = Math.floor(fract(t * 1.1) * (pose === 2 ? 6 : 8)); }
        else if (fa.walk > 0.15) { pose = 1; fr = Math.floor(fract(fa.phase) * 8); }
      } else if (fighting) { pose = ranged ? 3 : 2; fr = Math.floor(fract(t * 1.4 + f.i * 0.19) * 6); }
      else if (fa.walk > 0.15) { pose = 1; fr = Math.floor(fract(fa.phase) * 8); }
      const sk = f.kind === 'ram' ? 'ram' : kind, box = BOX[sk] || 40, variant = sk === 'cavalry' ? f.i % 3 : 0;
      const sp = sprite(sk, s.owner, sk === 'cavalry' || sk === 'ram' ? d : 0, pose, fr, tier, variant), size = box * k;
      const meleeFig = !far && (fighting || fa.lunge > 0.02) && !ranged && f.kind !== 'standard_bearer' && f.kind !== 'ram' && f.kind !== 'crew';
      const lunge = meleeFig ? fa.lunge * fa.lungeLen * 2.2 * SF * 1.6 : 0;                             // резкий выпад вдоль взгляда: корпус и оружие подаются вперёд
      const px = px0 + Math.cos(fa.face) * lunge * k, py = py0 + Math.sin(fa.face) * lunge * k;
      if (!far && fa.speed > 22 && (sk === 'cavalry' || s.formation === 'wedge') && f.i % 2 === 0 && Math.random() < 0.35 && dust.length < 220) {
        dust.push({ x: f.x - Math.cos(fa.face) * 5 + (Math.random() - 0.5) * 3, y: f.y - Math.sin(fa.face) * 5 + (Math.random() - 0.5) * 3, t0: t });   // пыль из-под копыт и ног
      }
      const topDown = sk !== 'cavalry' && sk !== 'ram';
      const sz = size * (f.kind === 'ram' ? 1.54 : 0.85 * SF * 1.15);                                   // отряд на 15% компактнее
      if (topDown) {                                                                                     // пехота: вид сверху, фигура поворачивается по взгляду
        ctx.fillStyle = 'rgba(0,0,0,0.34)'; ctx.beginPath(); ctx.ellipse(px + 2.5 * k, py + 2.5 * k, 5.2 * k * SF, 3.2 * k * SF, 0, 0, TAU); ctx.fill();
        ctx.save(); ctx.translate(px, py); ctx.rotate(fa.face);
        const stretch = meleeFig ? 1 + fa.lunge * 0.28 : 1;                                             // оружие вытягивается вперёд в выпаде
        ctx.scale(stretch, 1);
        ctx.drawImage(sp, -sz / 2, -sz * 0.74, sz, sz);
        if (fa.flashT > 0) {                                                                            // получил урон: белая вспышка, затем красный отсвет ~1 с
          const u = fa.flashT;
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, Math.max(0, u - 0.85) / 0.15) * 0.85; ctx.drawImage(sp, -sz / 2, -sz * 0.74, sz, sz);
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = u * 0.45; ctx.fillStyle = '#e5242a';
          ctx.beginPath(); ctx.arc(0, 0, sz * 0.2, 0, TAU); ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.save(); ctx.translate(px, py);
        if (mirror) ctx.scale(-1, 1);
        ctx.drawImage(sp, -sz / 2, -sz * 0.74, sz, sz);
        if (fa.flashT > 0) {
          ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, Math.max(0, fa.flashT - 0.85) / 0.15) * 0.85; ctx.drawImage(sp, -sz / 2, -sz * 0.74, sz, sz);
          ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = fa.flashT * 0.45; ctx.fillStyle = '#e5242a';
          ctx.beginPath(); ctx.arc(0, -sz * 0.2, sz * 0.2, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      if (kind === 'standard_bearer') banner(ctx, px, py, k * SF * 1.15, s.owner, t, f.i);
      if (!far && !ranged && meleeFig && fa.lunge > 0.05) {                         // дуга удара и искры: только в момент выпада
        const u = (1 - fa.lunge) * 0.4;
        {
          ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - u / 0.4)})`; ctx.lineWidth = Math.max(1, 1.4 * k); ctx.lineCap = 'round';
          const fcs = Math.cos(fa.face), fsn = Math.sin(fa.face);
          ctx.beginPath(); ctx.arc(px + fcs * 7 * k, py - 9 * k + fsn * 3 * k, 7 * k, fa.face - 0.9, fa.face + 0.9); ctx.stroke();
          ctx.fillStyle = `rgba(255,${236 + (f.i * 37) % 19},${150 + (f.i * 23) % 60},${0.95 - u})`;
          for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.arc(px + cs * (11 + q * 2) * k + (q - 1) * 2 * k, py - 8 * k + sn * 5 * k - q * 1.5 * k, Math.max(0.8, (1.1 - q * 0.2) * k), 0, TAU); ctx.fill(); }
        }
      }
      if (fighting && !far && !ranged && f.i % 3 === 0 && Math.random() < 0.05 && drops.length < 220) drops.push({ x: f.x + cs * 11 + (Math.random() - 0.5) * 6, y: f.y + sn * 11 + (Math.random() - 0.5) * 6, t0: t });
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
  for (let i = shots.length - 1; i >= 0; i--) {                                    // стрелы и болты по параболе
    const a = shots[i], u = (t - a.t0) / a.dur;
    if (u >= 1) { shots.splice(i, 1); impacts.push({ x: a.x1, y: a.y1, t0: t }); continue; }
    const pos = v => { const wx = lerp(a.x0, a.x1, v), wy = lerp(a.y0, a.y1, v), h = Math.sin(Math.PI * v) * Math.hypot(a.x1 - a.x0, a.y1 - a.y0) * 0.18; const [x, y] = S(wx, wy); return [x, y - h * k - 10 * k]; };
    const [hx, hy] = pos(u), [tx, ty] = pos(Math.max(0, u - 0.06)), L = a.bolt ? 0.7 : 1;
    const dx = hx - tx, dy = hy - ty, dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
    const tailx = hx - ux * 7 * k * L, taily = hy - uy * 7 * k * L;
    ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, 2 * k); ctx.beginPath(); ctx.moveTo(tailx, taily); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.strokeStyle = a.bolt ? '#cfd6e0' : '#f1ede2'; ctx.lineWidth = Math.max(0.8, 1 * k); ctx.stroke();
    if (!a.bolt) {                                                                 // оперение: тонкий красный «уголок» на хвосте
      ctx.strokeStyle = '#c24b3a'; ctx.lineWidth = Math.max(0.8, 1.1 * k); ctx.beginPath();
      ctx.moveTo(tailx + uy * 2 * k, taily - ux * 2 * k); ctx.lineTo(tailx + ux * 2.2 * k, taily + uy * 2.2 * k); ctx.lineTo(tailx - uy * 2 * k, taily + ux * 2 * k); ctx.stroke();
    }
  }
  for (let i = impacts.length - 1; i >= 0; i--) {                                 // короткая вспышка попадания
    const im = impacts[i], u = (t - im.t0) / 0.18;
    if (u >= 1) { impacts.splice(i, 1); continue; }
    const [x, y] = S(im.x, im.y);
    ctx.strokeStyle = `rgba(255,246,200,${0.9 * (1 - u)})`; ctx.lineWidth = Math.max(1, 1.5 * k); ctx.beginPath(); ctx.arc(x, y, (3 + u * 6) * k, 0, TAU); ctx.stroke();
  }
  for (let i = fxp.length - 1; i >= 0; i--) {                                      // щепки, искры, пыль ударов
    const q = fxp[i], a = t - q.t0, u = a / q.life;
    if (u >= 1) { fxp.splice(i, 1); continue; }
    const [qx, qy] = S(q.x + q.vx * a, q.y + q.vy * a + 0.5 * q.g * a * a);
    ctx.fillStyle = `rgba(${q.col},${(q.grow ? 0.5 : 1) * (1 - u)})`;
    ctx.beginPath(); ctx.arc(qx, qy, Math.max(0.7, (q.r + (q.grow || 0) * u) * k), 0, TAU); ctx.fill();
  }
  for (let i = dust.length - 1; i >= 0; i--) {                                    // пыль: растворяется за 0.5 с, пиксельными квадратами
    const d0 = dust[i], u = (t - d0.t0) / 0.5;
    if (u >= 1) { dust.splice(i, 1); continue; }
    const [x, y] = S(d0.x, d0.y), ps = (u < 0.5 ? 2 : 3) * Math.max(1, Math.round(k));
    ctx.fillStyle = `rgba(190,176,150,${0.32 * (1 - u)})`; ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, ps, ps);
  }
  ctx.restore();
}

export function squadAtScreen(W, cam, sx, sy, owner = -1) {
  let best = null, bd = Infinity;
  for (const s of W.squads) {
    if (owner >= 0 && s.owner !== owner) continue;
    const px = (s.x - cam.x) * cam.scale + cam.viewW / 2, py = (s.y - cam.y) * cam.scale + cam.viewH / 2;
    const d = Math.hypot(px - sx, py - sy);
    let dd = d;
    if (s.soldiers) for (const p of s.soldiers) { const qx = (p.x - cam.x) * cam.scale + cam.viewW / 2, qy = (p.y - cam.y) * cam.scale + cam.viewH / 2; dd = Math.min(dd, Math.hypot(qx - sx, qy - sy) - 12); }
    if (dd < squadRadiusPx(s, cam) + 10 && dd < bd) { bd = dd; best = s; }
  }
  return best;
}
void TYPES;

// позиции бойцов отряда в мире (для микроконтроля)
export function figurePositions(s) { return figsOf(s).map(f => ({ x: f.x, y: f.y })); }
// строевые места бойцов (без учёта рассыпания): для сбора в строй
export function slotPositions(s) { return layout(s).map(f => ({ x: f.x, y: f.y })); }
// боец под точкой экрана (ближе 14 px) среди своих отрядов
export function figureAt(W, cam, sx, sy, owner = 0) {
  let best = null, bd = 14;
  for (const s of W.squads) {
    if (s.owner !== owner) continue;
    figsOf(s).forEach((f, i) => {
      const px = (f.x - cam.x) * cam.scale + cam.viewW / 2, py = (f.y - cam.y) * cam.scale + cam.viewH / 2;
      const d = Math.hypot(px - sx, py - sy);
      if (d < bd) { bd = d; best = { s, x: f.x, y: f.y, i }; }
    });
  }
  return best;
}
// рассыпанный боец под точкой экрана (ближе 12 px): только у отрядов в режиме «По одному»
export function soldierAt(W, cam, sx, sy, owner = 0) {
  for (const s of W.squads) {
    if (s.owner !== owner || !s.scattered || !s.soldiers) continue;
    for (let i = 0; i < s.soldiers.length; i++) {
      const p = s.soldiers[i], px = (p.x - cam.x) * cam.scale + cam.viewW / 2, py = (p.y - cam.y) * cam.scale + cam.viewH / 2;
      if (Math.hypot(px - sx, py - sy) < 12) return { s, i };
    }
  }
  return null;
}

// Отмена приказа: маршрут и цель атаки сбрасываются, бойцы бросают погоню и встают в оборону там, где стоят
export function cancelOrder(W, squads) {
  let n = 0;
  for (const s of squads) {
    if (!s || s.owner !== 0) continue;
    s.path = null; s.dest = null; s.target = null; s.attackTarget = null; s.chase = 0; s.retreat = false;
    if (s.soldiers) {
      const idx = s.scattered && s.selSoldiers && s.selSoldiers.length ? new Set(s.selSoldiers) : null;
      s.soldiers.forEach((p, i) => {
        if (idx && !idx.has(i)) return;
        p.soloTarget = null; p.target = null; p.attackTarget = null; p.engage = null; p.hold = true;
        if (s.soldierMode !== 'gather') { p.tx = p.x; p.ty = p.y; }
      });
      if (s.groupAnchor) { s.groupAnchor.dest = null; s.groupAnchor.aim = undefined; }
    }
    n++;
  }
  return n;
}
