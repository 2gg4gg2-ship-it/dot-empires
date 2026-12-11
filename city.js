import { drawCapitalSprite, drawCitySprite, CAPITAL_D } from './capital-town.js?v=380';
// Замок столицы в стиле сурового средневековья: 2.5D-спрайт на OffscreenCanvas (координаты 256x256, буфер x2, кэш по цвету страны).
// Ров с тёмной водой и подъёмным мостом, частокол на земляном валу, каменная кладка с зубцами и деревянными галереями,
// 4 башни с черепичными крышами цвета страны, герса, двор с фахверковыми домиками, донжон с контрфорсами и дымящей трубой.
// Флаг и дым живые: рисуются поверх спрайта каждый кадр, только вблизи. Только отрисовка.
import { drawStoneMasonry, drawAgedWood, applyWeatheringAndMoss, drawMuddyGround, seeded, shade } from './texture.js?v=380';

import { CASTLE_W as CASTLE_WIDTH } from './scale.js?v=380';
export const CASTLE_W = CASTLE_WIDTH;   // ширина замка в мировых единицах: 150 * BUILDING_SCALE (0.6) = 90
// верхний край замка вместе со штандартом и нижний край рва, в долях размера спрайта: от них считаются подписи и радиус тапа
export const CASTLE_TOP = 140 / 256, CASTLE_BOTTOM = 116 / 256;
const MIN_PX = 12;                  // при отдалении замок не мельче этого
const SP = 256;                     // логический размер рисунка
const TIERS = [64, 128, 256, 512, 768, 1024];   // замок перерисовывается векторами под размер на экране
const tierOf = px => TIERS.find(t => t >= px) || TIERS[TIERS.length - 1];
const CX = 128, CY = 138;           // точка столицы внутри спрайта
export const FLAG = { x: CX, y: 24 };
export const SMOKE = { x: CX + 17, y: CY - 70 };
const OUT = '#0c0d0f';
const cache = new Map();
const shCache = new Map();

export const castleScale = lv => 1 + (Math.max(1, lv) - 1) * 0.06;
export const castleSizePx = (cam, lv = 1, kk = 1) => Math.max(MIN_PX * kk, CASTLE_W * cam.scale * castleScale(lv) * kk);

const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
function mkCanvas(n) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(n, n);
  const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv;
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); }
function ink(c, lw = 1.4) { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); }

// кладка-грань: текстурированный прямоугольник с обводкой
function stoneRect(c, x, y, w, h, base, seed) { drawStoneMasonry(c, x, y, w, h, base, seed); c.beginPath(); c.rect(x, y, w, h); ink(c, 1.4); }
// брус 2.5D: верх (светлее) и передняя стенка
function stoneBlock(c, x, y, w, d, h, topBase, frontBase, seed) {
  stoneRect(c, x, y - h + d, w, h, frontBase, seed);
  stoneRect(c, x, y - h, w, d, topBase, seed + 3);
}
function merlons(c, x, y, w, n) {                                              // зубцы с бликом на ребре
  const s = w / (n * 2 - 1);
  for (let i = 0; i < n; i++) {
    c.beginPath(); c.rect(x + i * 2 * s, y - 5, s, 5); c.fillStyle = '#4B4E52'; c.fill(); ink(c, 1);
    c.fillStyle = '#686C70'; c.fillRect(x + i * 2 * s, y - 5, s, 1);
  }
}
function slit(c, x, y, h = 8) { c.fillStyle = '#050506'; c.fillRect(x - 1.1, y, 2.2, h); }
function shadowPoly(c, pts, dx, dy) {                                          // тень под 45°
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy))); c.closePath();
  c.fillStyle = 'rgba(5,8,12,.55)'; c.fill();
}

function roofCone(c, x, y, r, h, col) {                                        // черепичный конус цвета страны, тень справа
  const base = hex(col);
  c.save();
  c.beginPath(); c.moveTo(x - r, y); c.lineTo(x, y - h); c.lineTo(x + r, y); c.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI); c.closePath();
  const rg = c.createLinearGradient(x - r, y - h, x + r, y); rg.addColorStop(0, shade(base, 0.18)); rg.addColorStop(1, shade(base, -0.22));
  c.fillStyle = rg; c.fill(); c.clip();
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 0.8;
  for (let j = 0; j < 7; j++) {                                                // ряды черепицы
    const ty = y - h + (j + 1) * (h + r * 0.45) / 7, hw = r * (ty - (y - h)) / h;
    for (let i = -4; i <= 4; i++) { c.beginPath(); c.arc(x + i * hw / 3.2, ty, hw / 6.4 + 1, 0, Math.PI); c.stroke(); }
  }
  const g = c.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, 'rgba(255,255,255,.14)'); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
  c.fillStyle = g; c.fillRect(x - r, y - h, r * 2, h + r);
  c.restore();
  c.beginPath(); c.moveTo(x - r, y); c.lineTo(x, y - h); c.lineTo(x + r, y); c.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI); c.closePath(); ink(c, 1.5);
}
function tower(c, x, y, r, h, col, seed) {
  c.save();
  c.beginPath(); c.moveTo(x - r, y - h); c.lineTo(x - r, y); c.ellipse(x, y, r, r * 0.45, 0, Math.PI, 0, true); c.lineTo(x + r, y - h); c.closePath();
  c.clip();
  drawStoneMasonry(c, x - r, y - h, r * 2, h + r * 0.5, '#383B3E', seed);
  const g = c.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, 'rgba(104,108,112,.28)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)');
  c.fillStyle = g; c.fillRect(x - r, y - h, r * 2, h + r);
  c.restore();
  c.beginPath(); c.moveTo(x - r, y - h); c.lineTo(x - r, y); c.ellipse(x, y, r, r * 0.45, 0, Math.PI, 0, true); c.lineTo(x + r, y - h); c.closePath(); ink(c, 1.5);
  slit(c, x - 4, y - h * 0.6, 7); slit(c, x + 4, y - h * 0.35, 7);
  c.beginPath(); c.ellipse(x, y - h, r + 2, (r + 2) * 0.45, 0, 0, 6.3); c.fillStyle = '#27292B'; c.fill(); ink(c, 1.2);
  roofCone(c, x, y - h, r + 1.5, r * 1.5, col);
}
function timberHouse(c, x, y, w, d, roofCol, seed) {                           // приземистый фахверковый домик
  c.fillStyle = 'rgba(5,8,12,.5)'; c.beginPath(); c.moveTo(x + 2, y + d); c.lineTo(x + w + 10, y + d + 8); c.lineTo(x + w + 10, y - 4); c.lineTo(x + w, y - 8); c.closePath(); c.fill();
  c.beginPath(); c.rect(x, y - 2, w, d + 2); c.fillStyle = '#6b6252'; c.fill(); ink(c, 1.2);              // штукатурка
  c.strokeStyle = '#2B1C11'; c.lineWidth = 1.5;                                                               // каркас
  for (const f of [0, 0.5, 1]) { c.beginPath(); c.moveTo(x + w * f, y - 2); c.lineTo(x + w * f, y + d); c.stroke(); }
  c.beginPath(); c.moveTo(x, y + d * 0.4); c.lineTo(x + w, y + d * 0.4); c.moveTo(x, y - 2); c.lineTo(x + w * 0.5, y + d * 0.4); c.moveTo(x + w, y - 2); c.lineTo(x + w * 0.5, y + d * 0.4); c.stroke();
  c.fillStyle = '#1b130c'; c.fillRect(x + w * 0.5 - 3, y + d - 6, 6, 6);                                    // дверь
  drawAgedWood(c, x - 3, y - 12, w + 6, 10, roofCol, false, seed);                                            // скат крыши (тёмный тёс)
  c.beginPath(); c.rect(x - 3, y - 12, w + 6, 10); ink(c, 1.2);
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(x - 3, y - 6, w + 6, 4);
}
function barrel(c, x, y) {
  c.beginPath(); c.ellipse(x, y, 3.4, 4, 0, 0, 6.3); c.fillStyle = '#523825'; c.fill(); ink(c, 0.9);
  c.strokeStyle = '#1a1c1e'; c.lineWidth = 0.9; c.beginPath(); c.ellipse(x, y, 3.4, 1.6, 0, 0, 6.3); c.stroke();
}
function crate(c, x, y) { c.beginPath(); c.rect(x, y, 6, 5); c.fillStyle = '#3E2A1C'; c.fill(); ink(c, 0.9); c.strokeStyle = '#1a100a'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 6, y + 5); c.stroke(); }
function log(c, x, y, h, rnd) {                                                // заострённое потемневшее бревно
  const hh = h + (rnd() - 0.5) * 6, g = c.createLinearGradient(x - 3.4, 0, x + 3.4, 0);
  g.addColorStop(0, '#4a3220'); g.addColorStop(0.55, '#362315'); g.addColorStop(1, '#1f130b');
  c.beginPath(); c.moveTo(x - 3.4, y); c.lineTo(x - 3.4, y - hh + 4); c.lineTo(x, y - hh - 2); c.lineTo(x + 3.4, y - hh + 4); c.lineTo(x + 3.4, y); c.closePath();
  c.fillStyle = g; c.fill(); ink(c, 0.9);
}

// ---- посад и рынок: дома по кварталам, дворы, шатры, колодец и жаровни (только отрисовка) ----
const HOUSE_ROOFS = ['#7a372b', '#8a5f2e', '#434852', '#593f28'];   // приглушённая терракота, охра, сланец, тёсовая дранка
const TIMBER = '#b8ad98';                                           // светлый фахверк

// двускатная крыша: конёк вдоль длинной стороны, СЗ скат +18%, ЮВ скат -22%, поперечные швы черепицы
function houseRoof(c, x, y, w, d, col) {
  c.fillStyle = shade(col, 0.18); c.fillRect(x, y, w, d / 2);
  c.fillStyle = shade(col, -0.22); c.fillRect(x, y + d / 2, w, d / 2);
  c.strokeStyle = 'rgba(0,0,0,.42)'; c.lineWidth = 0.7;
  for (let i = 1; i < 4; i++) { const xx = x + w * i / 4; c.beginPath(); c.moveTo(xx, y); c.lineTo(xx, y + d); c.stroke(); }
  c.strokeStyle = '#1c1d1f'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y + d / 2); c.lineTo(x + w, y + d / 2); c.stroke();
}
// один корпус дома: фахверковый карниз, крыша, каменная труба со тёмным отверстием
function houseBlock(c, x, y, w, d, col, chimney) {
  c.fillStyle = TIMBER; c.fillRect(x, y, w, d); ink(c, 1);
  c.strokeStyle = '#4a3a24'; c.lineWidth = 0.9;
  for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(x + w * i / 3, y); c.lineTo(x + w * i / 3, y + d); c.stroke(); }
  c.beginPath(); c.moveTo(x, y + d * 0.5); c.lineTo(x + w, y + d * 0.5); c.stroke();
  houseRoof(c, x + 2, y + 2, w - 4, d - 4, col);
  if (chimney) {
    const cx = x + w * 0.72, cy = y + 1.5;
    c.fillStyle = '#5a5a52'; c.fillRect(cx - 1.5, cy - 2, 3, 3); ink(c, 0.7);
    c.fillStyle = '#050506'; c.fillRect(cx - 0.6, cy - 2, 1.2, 0.9);
  }
}
// дом: прямоугольный или Г-образный (пристройка в углу), тень вправо-вниз
function gableHouse(c, x, y, w, d, col, L, chimney) {
  const ww = Math.round(w * 0.46), wd = Math.round(d * 0.6);
  c.fillStyle = 'rgba(5,8,12,.42)';
  c.fillRect(x + 2.5, y + 3, w, d);
  if (L) c.fillRect(x + w - ww + 2.5, y + d + 3, ww, wd);
  houseBlock(c, x, y, w, d, col, chimney);
  if (L) houseBlock(c, x + w - ww, y + d, ww, wd, col, false);
}
// шатёр: восемь полос ткани, складки, тёмная кромка, столб; прилавок и ящики под ним
function marketTent(c, x, y, r, a, b, counter) {
  c.fillStyle = 'rgba(5,8,12,.4)'; c.beginPath(); c.ellipse(x + 2.5, y + 3, r, r * 0.7, 0, 0, 6.3); c.fill();
  for (let k = 0; k < 8; k++) {
    c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, k / 8 * 6.283, (k + 1) / 8 * 6.283); c.closePath();
    c.fillStyle = k % 2 ? a : b; c.fill();
  }
  c.strokeStyle = 'rgba(0,0,0,.32)'; c.lineWidth = 0.7;
  for (let k = 0; k < 8; k++) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(k / 8 * 6.283) * r, y + Math.sin(k / 8 * 6.283) * r); c.stroke(); }
  c.beginPath(); c.arc(x, y, r, 0, 6.3); ink(c, 1.1);
  c.fillStyle = '#2b1d12'; c.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
  if (counter) {
    const cy = y + r + 3;
    c.fillStyle = '#5c4027'; c.fillRect(x - r * 0.8, cy, r * 1.6, 4); ink(c, 0.8);
    c.fillStyle = '#c0392b'; c.fillRect(x - r * 0.6, cy - 2, 2.2, 2);
    c.fillStyle = '#d4af37'; c.fillRect(x - 1, cy - 2, 2.2, 2);
    c.fillStyle = '#7a8a3a'; c.fillRect(x + r * 0.3, cy - 2, 2.2, 2);
    c.fillStyle = '#3E2A1C'; c.fillRect(x + r * 0.8, cy, 4, 4); ink(c, 0.7);
  }
}
// навес над колодцем: четыре столба и черепичная крыша
function wellCanopy(c, x, y) {
  c.strokeStyle = '#3E2A1C'; c.lineWidth = 1.4;
  for (const sx of [-8, 8]) { c.beginPath(); c.moveTo(x + sx, y - 2); c.lineTo(x + sx, y - 13); c.stroke(); }
  c.beginPath(); c.moveTo(x - 12, y - 13); c.lineTo(x, y - 20); c.lineTo(x + 12, y - 13); c.closePath();
  c.fillStyle = '#593f28'; c.fill(); ink(c, 0.9);
  c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 0.6;
  for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(x + i * 4, y - 19); c.lineTo(x + i * 4, y - 13); c.stroke(); }
}
// жаровня: чаша на ножке, тёплое свечение, пламя
function brazier(c, x, y) {
  const g = c.createRadialGradient(x, y - 3, 0, x, y - 3, 11);
  g.addColorStop(0, 'rgba(255,170,60,.42)'); g.addColorStop(1, 'rgba(255,120,30,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y - 3, 11, 0, 6.3); c.fill();
  c.strokeStyle = '#1c1d1f'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 1.5, y + 3); c.lineTo(x - 2.5, y + 9); c.moveTo(x + 1.5, y + 3); c.lineTo(x + 2.5, y + 9); c.stroke();
  c.beginPath(); c.ellipse(x, y + 2, 4, 2.4, 0, 0, 6.3); c.fillStyle = '#2b2d30'; c.fill(); ink(c, 0.9);
  c.beginPath(); c.moveTo(x - 2.6, y); c.quadraticCurveTo(x - 1, y - 6, x, y - 9); c.quadraticCurveTo(x + 1, y - 6, x + 2.6, y); c.closePath();
  c.fillStyle = '#ffb347'; c.fill();
  c.beginPath(); c.moveTo(x - 1.2, y); c.quadraticCurveTo(x, y - 4, x + 1.2, y); c.closePath(); c.fillStyle = '#fff1b8'; c.fill();
}
// тележка во дворе: короб и два колеса
function cart(c, x, y) {
  c.fillStyle = '#6b4a2a'; c.fillRect(x, y, 12, 6); ink(c, 0.9);
  c.fillStyle = '#2a1d12'; c.beginPath(); c.ellipse(x + 2, y + 7, 2.2, 2.2, 0, 0, 6.3); c.fill(); c.beginPath(); c.ellipse(x + 10, y + 7, 2.2, 2.2, 0, 0, 6.3); c.fill();
}
// куст садовый: тёмно-зелёный с бликом
function gardenBush(c, x, y, r) {
  c.fillStyle = 'rgba(5,8,12,.35)'; c.beginPath(); c.ellipse(x + 1.8, y + 2.2, r, r * 0.7, 0, 0, 6.3); c.fill();
  c.fillStyle = '#2c421e'; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); ink(c, 0.8);
  c.fillStyle = '#435e2e'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, 6.3); c.fill();
}
const clash = (r, b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1];
// кварталы: 18–20 домов на свободных местах двора; улица, колодец, рынок, донжон и ворота не занимаем
function quarterHouses(c, rnd) {
  const ex = [
    [CX - 38, CY - 90, CX + 38, CY + 26],   // донжон
    [CX - 14, CY - 70, CX + 14, CY + 70],   // главная улица к воротам
    [CX - 66, CY + 26, CX - 16, CY + 66],   // рынок
    [CX - 66, CY - 40, CX - 36, CY - 18], [CX + 36, CY - 40, CX + 66, CY - 20],   // существующие домики
    [CX + 36, CY + 24, CX + 66, CY + 50], [CX + 10, CY + 34, CX + 38, CY + 56],   // бочки, ящики, копья
    [CX - 30, CY + 62, CX + 30, CY + 92]    // ворота и жаровни
  ];
  const placed = [...ex];
  const cands = [];
  for (let y = CY - 62; y <= CY + 50; y += 12) for (let x = CX - 62; x <= CX + 50; x += 14) cands.push([x, y]);
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  let n = 0;
  for (const [x, y] of cands) {
    if (n >= 20) break;
    const w = 15 + Math.floor(rnd() * 6), d = 11 + Math.floor(rnd() * 4), L = rnd() < 0.4;
    const bw = L ? w + Math.round(w * 0.46) : w, bd = L ? d + Math.round(d * 0.6) : d;
    const box = [x, y, x + bw + 3, y + bd + 3];
    if (x < CX - 62 || y < CY - 62 || x + bw > CX + 62 || y + bd > CY + 60) continue;
    if (placed.some(p => clash(box, p))) continue;
    gableHouse(c, x, y, w, d, HOUSE_ROOFS[n % HOUSE_ROOFS.length], L, rnd() < 0.7);
    placed.push(box); n++;
  }
  // дворы: кусты, бочки, ящики, тележки в свободных местах
  const free = (x, y, r) => ![...placed].some(p => clash([x - r, y - r, x + r, y + r], p));
  for (let i = 0, k = 0; i < 200 && k < 14; i++) {
    const x = CX - 58 + rnd() * 110, y = CY - 58 + rnd() * 110, t = rnd();
    if (!free(x, y, 6)) continue;
    if (t < 0.45) gardenBush(c, x, y, 3 + rnd() * 2);
    else if (t < 0.75) { c.fillStyle = '#4a3320'; c.beginPath(); c.arc(x, y, 2.6, 0, 6.3); c.fill(); ink(c, 0.8); c.fillStyle = '#6b4a2a'; c.beginPath(); c.arc(x - 0.5, y - 0.5, 1.4, 0, 6.3); c.fill(); }
    else if (t < 0.9) cart(c, x, y);
    else { c.fillStyle = '#3E2A1C'; c.fillRect(x, y, 6, 5); ink(c, 0.9); c.fillStyle = '#5b3f25'; c.fillRect(x + 1, y + 1, 4, 1); }
    placed.push([x - 6, y - 6, x + 6, y + 6]); k++;
  }
}
// южная рыночная площадь: колодец с навесом, пять шатров с прилавками, две жаровни у ворот
function marketSquare(c) {
  const tents = [[CX - 58, CY + 36, 9, '#c0392b', '#f0e6c8'], [CX - 42, CY + 28, 8, '#2f5d8f', '#f0e6c8'], [CX - 25, CY + 37, 8, '#8a6a3a', '#c0392b'], [CX - 60, CY + 57, 8, '#4f6b3a', '#f0e6c8'], [CX - 30, CY + 56, 8, '#d4af37', '#2f5d8f']];
  for (const [x, y, r, a, b] of tents) marketTent(c, x, y, r, a, b, true);
  wellCanopy(c, CX - 38, CY + 50);
  c.fillStyle = '#4a3320'; c.fillRect(CX - 46, CY + 60, 5, 4); ink(c, 0.7); c.fillRect(CX - 36, CY + 61, 4, 3);   // ящики
  brazier(c, CX - 20, CY + 72);
  brazier(c, CX + 20, CY + 72);
}

function paint(c, col, res) {
  const rnd = seeded(col[0] * 3 + col[1] * 7 + col[2] * 13);
  const P = 108, M = 96, W = 80;

  // --- длинная тень от стен и башен под 45° ---
  c.save(); c.filter = `blur(${5 * res / 2}px)`;
  shadowPoly(c, [[CX - P, CY - P], [CX + P, CY - P], [CX + P, CY + P], [CX - P, CY + P]], 12, 10);
  c.restore();

  // --- земляной вал и вытоптанная земля ---
  rr(c, CX - P - 4, CY - P - 4, (P + 4) * 2, (P + 4) * 2, 16); c.fillStyle = '#2f2418'; c.fill();
  drawMuddyGround(c, CX, CY, P + 8, P + 6, 11);

  // --- частокол (задние и боковые брёвна), жерди ---
  const logs = [];
  for (const [x0, y0, x1, y1] of [[-P, -P, P, -P], [P, -P, P, P], [-P, P, P, P], [-P, -P, -P, P]]) {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 6);
    for (let i = 0; i <= n; i++) {
      const x = CX + x0 + (x1 - x0) * i / n, y = CY + y0 + (y1 - y0) * i / n;
      if (y0 === P && y1 === P && Math.abs(x - CX) < 20) continue;
      logs.push([x, y]);
    }
  }
  logs.sort((a, b) => a[1] - b[1]);
  const back = logs.filter(l => l[1] < CY + P - 1), front = logs.filter(l => l[1] >= CY + P - 1);
  for (const [x, y] of back) log(c, x, y, 18, rnd);
  c.strokeStyle = '#1f130b'; c.lineWidth = 2;                                                                  // горизонтальные жерди
  for (const k of [-9, -4]) for (const [a, b, d, e] of [[-P, -P, P, -P], [P, -P, P, P], [-P, -P, -P, P]]) { c.beginPath(); c.moveTo(CX + a, CY + b + k); c.lineTo(CX + d, CY + e + k); c.stroke(); }

  // --- ров: тёмная вода, тина, каменный откос ---
  rr(c, CX - M, CY - M, M * 2, M * 2, 12); c.fillStyle = '#27292B'; c.fill(); ink(c, 1.4);                    // каменный откос
  const wg = c.createLinearGradient(0, CY - M, 0, CY + M); wg.addColorStop(0, '#182D38'); wg.addColorStop(1, '#0F1E28');
  rr(c, CX - M + 5, CY - M + 5, (M - 5) * 2, (M - 5) * 2, 10); c.fillStyle = wg; c.fill();
  c.strokeStyle = 'rgba(42,68,30,.5)'; c.lineWidth = 3;                                                        // тина у краёв
  rr(c, CX - M + 6, CY - M + 6, (M - 6) * 2, (M - 6) * 2, 9); c.stroke();
  c.strokeStyle = 'rgba(150,175,185,.13)'; c.lineWidth = 1; c.setLineDash([9, 12]);
  rr(c, CX - M + 11, CY - M + 11, (M - 11) * 2, (M - 11) * 2, 8); c.stroke(); c.setLineDash([]);

  // --- стена: верхняя площадка, двор, булыжник ---
  stoneRect(c, CX - W, CY - W, W * 2, W * 2, '#4B4E52', 21);
  const yx = CX - W + 12, yy = CY - W + 12, yw = (W - 12) * 2;
  c.fillStyle = '#4b4938'; c.fillRect(yx, yy, yw, yw);
  for (let i = 0; i < 420; i++) { c.fillStyle = rnd() < 0.6 ? '#393d29' : '#5a5a45'; c.fillRect(yx + rnd() * yw, yy + rnd() * yw, 1.2, 1.2); }   // микрошум земли и травы
  for (let i = 0; i < 300; i++) {                                                                       // брусчатка: овалы двух оттенков, тонкие швы
    const px = yx + rnd() * yw, py = yy + rnd() * yw, s = 2 + rnd() * 2.4;
    c.beginPath(); c.ellipse(px, py, s, s * 0.7, rnd() * 3, 0, 6.3); c.fillStyle = rnd() < 0.55 ? '#7d7669' : '#59544a'; c.fill();
    c.strokeStyle = '#36332c'; c.lineWidth = 0.5; c.stroke();
  }
  c.fillStyle = '#6e685c'; c.fillRect(CX - 8, yy, 16, yw); c.strokeStyle = '#36332c'; c.lineWidth = 1; c.strokeRect(CX - 8, yy, 16, yw);   // главная улица
  c.strokeStyle = 'rgba(54,51,44,.7)'; c.lineWidth = 1.2; for (const sx of [-4, 4]) { c.beginPath(); c.moveTo(CX + sx, yy); c.lineTo(CX + sx, yy + yw); c.stroke(); }   // колея телег

  drawMuddyGround(c, CX, CY + 30, 56, 28, 17);
  c.strokeStyle = '#12100E'; c.lineWidth = 1.5; c.strokeRect(yx, yy, yw, yw);
  // передняя стенка южной стены + ворота
  stoneRect(c, CX - W, CY + W, W * 2, 12, '#383B3E', 31);
  merlons(c, CX - W, CY - W, W * 2, 11);
  for (const sx of [-W, W - 4]) for (let i = 1; i < 9; i++) { c.beginPath(); c.rect(CX + sx, CY - W + i * 18 - 2, 4, 6); c.fillStyle = '#4B4E52'; c.fill(); ink(c, 0.9); }
  for (let i = 0; i < 6; i++) slit(c, CX - W + 16 + i * 25, CY + W + 3, 6);
  drawAgedWood(c, CX - W + 8, CY + W + 12, W * 2 - 16, 5, '#3E2A1C', false, 41);                             // навесная боевая галерея
  c.beginPath(); c.rect(CX - W + 8, CY + W + 12, W * 2 - 16, 5); ink(c, 1);
  merlons(c, CX - W, CY + W + 5, W * 2, 11);
  // ворота: каменная арка и чёрная герса
  c.beginPath(); c.moveTo(CX - 14, CY + W + 17); c.lineTo(CX - 14, CY + W + 4); c.arc(CX, CY + W + 4, 14, Math.PI, 0); c.lineTo(CX + 14, CY + W + 17); c.closePath();
  c.fillStyle = '#686C70'; c.fill(); ink(c, 1.4);
  c.beginPath(); c.moveTo(CX - 10, CY + W + 17); c.lineTo(CX - 10, CY + W + 5); c.arc(CX, CY + W + 5, 10, Math.PI, 0); c.lineTo(CX + 10, CY + W + 17); c.closePath();
  c.fillStyle = '#050506'; c.fill();
  c.strokeStyle = '#2b2d30'; c.lineWidth = 1.2;
  for (let i = -8; i <= 8; i += 4) { c.beginPath(); c.moveTo(CX + i, CY + W - 4); c.lineTo(CX + i, CY + W + 17); c.stroke(); }
  for (const k of [2, 8, 14]) { c.beginPath(); c.moveTo(CX - 10, CY + W + k); c.lineTo(CX + 10, CY + W + k); c.stroke(); }
  // парадное знамя над воротами: синее полотно с золотой лилией
  c.strokeStyle = '#1b130c'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(CX + 22, CY + W + 18); c.lineTo(CX + 22, CY + W - 14); c.stroke();
  c.beginPath(); c.moveTo(CX + 22, CY + W - 14); c.lineTo(CX + 30, CY + W - 12); c.lineTo(CX + 30, CY + W + 6); c.lineTo(CX + 22, CY + W + 8); c.closePath();
  c.fillStyle = '#2d5594'; c.fill(); ink(c, 0.9);
  c.fillStyle = '#d4af37'; c.beginPath(); c.moveTo(CX + 26, CY + W - 9); c.quadraticCurveTo(CX + 23.5, CY + W - 4, CX + 26, CY + W + 1); c.quadraticCurveTo(CX + 28.5, CY + W - 4, CX + 26, CY + W - 9); c.fill();

  // --- двор: домики, бочки, ящики, колодец, стойки с копьями ---
  timberHouse(c, CX - 66, CY - 36, 26, 14, '#2B1C11', 51);
  timberHouse(c, CX + 40, CY - 36, 26, 14, '#3E2A1C', 52);
  timberHouse(c, CX - 62, CY + 32, 22, 12, '#2B1C11', 53);
  barrel(c, CX + 46, CY + 36); barrel(c, CX + 54, CY + 40); barrel(c, CX + 50, CY + 46); crate(c, CX + 38, CY + 42); crate(c, CX + 62, CY + 30);
  c.beginPath(); c.ellipse(CX - 38, CY + 50, 7, 4, 0, 0, 6.3); c.fillStyle = '#383B3E'; c.fill(); ink(c, 1);                // колодец
  c.beginPath(); c.ellipse(CX - 38, CY + 50, 4.4, 2.4, 0, 0, 6.3); c.fillStyle = '#0F1E28'; c.fill();
  c.strokeStyle = '#3E2A1C'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(CX - 44, CY + 50); c.lineTo(CX - 44, CY + 40); c.moveTo(CX - 32, CY + 50); c.lineTo(CX - 32, CY + 40); c.moveTo(CX - 44, CY + 40); c.lineTo(CX - 32, CY + 40); c.stroke();
  c.strokeStyle = '#6b6f73'; c.lineWidth = 0.9;                                                                           // копья
  for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(CX + 18 + i * 3, CY + 52); c.lineTo(CX + 21 + i * 3, CY + 38); c.stroke(); }
  c.strokeStyle = '#3E2A1C'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(CX + 14, CY + 52); c.lineTo(CX + 34, CY + 52); c.stroke();

  quarterHouses(c, rnd);
  marketSquare(c);

  // --- донжон: три яруса, контрфорсы, труба ---
  stoneBlock(c, CX - 32, CY - 14, 64, 34, 26, '#787369', '#635f56', 61);
  for (const bx of [-34, 30]) stoneRect(c, CX + bx, CY - 8, 6, 26, '#858075', 62);                                         // контрфорсы
  merlons(c, CX - 32, CY - 40, 64, 7);
  for (let i = 0; i < 3; i++) slit(c, CX - 18 + i * 16, CY - 6, 8);
  c.beginPath(); c.moveTo(CX - 7, CY + 20); c.lineTo(CX - 7, CY + 9); c.arc(CX, CY + 9, 7, Math.PI, 0); c.lineTo(CX + 7, CY + 20); c.closePath(); c.fillStyle = '#050506'; c.fill(); ink(c, 1.3);
  stoneBlock(c, CX - 21, CY - 44, 42, 24, 22, '#787369', '#635f56', 63);
  merlons(c, CX - 21, CY - 66, 42, 5);
  for (let i = 0; i < 2; i++) slit(c, CX - 9 + i * 16, CY - 58, 8);
  stoneBlock(c, CX - 12, CY - 70, 24, 14, 16, '#686C70', '#4B4E52', 64);
  stoneRect(c, CX + 12, CY - 86, 9, 18, '#27292B', 65);                                                                  // труба
  c.fillStyle = '#050506'; c.fillRect(CX + 14, CY - 86, 5, 2);
  roofCone(c, CX - 3, CY - 78, 14, 24, col);

  // --- 4 угловые башни ---
  for (const [dx, dy, s] of [[-W, -W, 71], [W, -W, 72], [-W, W, 73], [W, W, 74]]) tower(c, CX + dx, CY + dy, 15, 18, col, s);

  // --- подъёмный мост на цепях ---
  const by = CY + M - 14;
  // ширина моста = ширина ворот (20) = ширина тёмной кромки главного тракта (1.18 * ROAD_W = 7.08 при ширине 7.03)
  drawAgedWood(c, CX - 10, by, 20, 34, '#3A2618', false, 81);
  c.beginPath(); c.rect(CX - 10, by, 20, 34); ink(c, 1.4);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(CX - 10, by, 20, 3);
  c.strokeStyle = '#2b2d30'; c.lineWidth = 1.3; c.setLineDash([2.2, 1.6]);                                              // железные цепи
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(CX + s * 9, by + 34); c.lineTo(CX + s * 10, CY + W + 5); c.stroke(); }
  c.setLineDash([]);

  // --- передний ряд частокола ---
  for (const [x, y] of front) log(c, x, y, 18, rnd);
  c.strokeStyle = '#1f130b'; c.lineWidth = 2;
  for (const k of [-9, -4]) for (const [a, b] of [[-P, -20], [20, P]]) { c.beginPath(); c.moveTo(CX + a, CY + P + k); c.lineTo(CX + b, CY + P + k); c.stroke(); }

  applyWeatheringAndMoss(c, SP, SP, col[0] + col[1] + 9);
}

// тень замка: силуэт спрайта, размытый, rgba(0,0,0,0.35), сдвиг вправо-вниз; сам спрайт не меняется
function castleShadow(color) {
  const key = color.join(',');
  let cv = shCache.get(key);
  if (!cv) {
    cv = mkCanvas(256);
    const q = cv.getContext('2d');
    q.filter = 'blur(2.5px)'; q.drawImage(castleSprite(color, 256), 0, 0, 256, 256); q.filter = 'none';
    q.globalCompositeOperation = 'source-in'; q.fillStyle = 'rgba(0,0,0,0.35)'; q.fillRect(0, 0, 256, 256);
    shCache.set(key, cv);
  }
  return cv;
}

// px — нужный размер в пикселях устройства: растр никогда не растягивается крупнее своего разрешения
export function castleSprite(color, px = 512) {
  const size = tierOf(px), key = color.join(',') + ':' + size;
  let cv = cache.get(key);
  if (!cv) {
    cv = mkCanvas(size);
    const c = cv.getContext('2d');
    c.scale(size / SP, size / SP);
    paint(c, color, size / SP);
    cache.set(key, cv);
  }
  return cv;
}

// Все столицы на холсте fx: спрайт по цвету страны, длинный рваный штандарт и дым из трубы (только вблизи).
export function drawCastles(ctx, cam, dpr, st, levels, t) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const c of st.countries) if (!c.out) drawOne(ctx, cam, dpr, c, (levels && levels[c.id]) || 1, t, 1);
  ctx.restore();
}

// Города: малые замки 0.75 размера столицы, цвет страны, подпись и плашка уровня над крышей
export function drawCities(ctx, cam, dpr, st, econs, t, kk = 0.75) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const e of econs) {
    if (e.out) continue;
    const col = st.countries[e.id].color;
    e.cities.forEach((city, i) => {
      drawOne(ctx, cam, dpr, { x: city.x, y: city.y, color: col, id: e.id + i + 1 }, city.lv, t, city.captured ? 1 : kk);
      const S = 120 * cam.scale, sx = (city.x - cam.x) * cam.scale + cam.viewW / 2, sy = (city.y - cam.y) * cam.scale + cam.viewH / 2;
      if (S < 20 || sx < -S || sy < -S || sx > cam.viewW + S || sy > cam.viewH + S) return;
      const f = Math.max(9, Math.min(13, S / 8)), top = sy - S * CASTLE_TOP - Math.max(3, S * 0.03);
      ctx.font = `700 ${f}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const name = city.captured ? 'Бывшая столица' : `Город ${i + 1}`, tw = ctx.measureText(name).width;
      ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#0a0c12'; ctx.strokeText(name, sx, top - f * 1.6);
      ctx.fillStyle = '#fff'; ctx.fillText(name, sx, top - f * 1.6);
      const ph = f + 3, pw = ctx.measureText('Ур. ' + city.lv).width + 10, py = top - f * 0.4;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(sx - pw / 2, py - ph / 2, pw, ph, ph / 2); else ctx.rect(sx - pw / 2, py - ph / 2, pw, ph);
      ctx.fillStyle = 'rgba(20,26,20,.88)'; ctx.fill(); ctx.lineWidth = city.lv >= 2 ? 1.8 : 1.1; ctx.strokeStyle = '#e8c970'; ctx.stroke();
      ctx.font = `700 ${Math.max(8, f - 2)}px system-ui, sans-serif`; ctx.fillStyle = '#fff3c4'; ctx.fillText('Ур. ' + city.lv, sx, py + 0.5);
      void tw;
    });
  }
  ctx.restore();
}

// ---------- посад: дома, площадь, колодец (вид сверху 90°, мировые единицы; рисуется под спрайтом замка) ----------
// Столица: 10–14 домов 10×8, 12×9, 14×10 м; город: 6–8 домов. Раскладка детерминированная и кэшируется по координатам.
const SETTLE = {
  cap: { R0: 42, R1: 56, n: [10, 14], sizes: [[10, 8], [12, 9], [14, 10]], roofs: ['#9e4736', '#b57d3e', '#5c636b', '#9e4736'], plaza: 9, fence: false },
  city: { R0: 30, R1: 40, n: [6, 8], sizes: [[9, 7], [10, 8], [11, 8]], roofs: ['#9e4736', '#b57d3e', '#5c636b', '#b89c58'], plaza: 7, fence: true },
};
const settleCache = new Map();
function settleLayout(x, y, cfg) {
  const key = `${x | 0},${y | 0},${cfg === SETTLE.cap ? 'c' : 'y'}`;
  let L = settleCache.get(key);
  if (L) return L;
  const r = seeded((x * 7 + y * 13) | 0), houses = [];
  const N = cfg.n[0] + Math.floor(r() * (cfg.n[1] - cfg.n[0] + 1));
  const px = 0, py = (cfg.R0 + cfg.R1) / 2 + 4, pr = cfg.plaza;           // площадь: к югу от замка, колодец в центре
  for (let tries = 0; houses.length < N && tries < 500; tries++) {
    const a = r() * Math.PI * 2, d = cfg.R0 + r() * (cfg.R1 - cfg.R0);
    const sz = cfg.sizes[Math.floor(r() * cfg.sizes.length)], w = sz[0], h = sz[1];
    const cx = Math.cos(a) * d, cy = Math.sin(a) * d;
    if (Math.hypot(cx - px, cy - py) < pr + Math.max(w, h) / 2 + 3) continue;            // не на площади
    const b = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
    if (houses.some(o => b[0] < o.b[2] + 2 && b[2] > o.b[0] - 2 && b[1] < o.b[3] + 2 && b[3] > o.b[1] - 2)) continue;  // улочка 2 м
    houses.push({ b, w, h, roof: cfg.roofs[Math.floor(r() * cfg.roofs.length)], chim: r() < 0.6 });
  }
  L = { houses, px, py, pr };
  settleCache.set(key, L);
  return L;
}
function drawSettlement(ctx, cam, dpr, x, y, cfg) {
  const L = settleLayout(x, y, cfg), s = cam.scale;
  ctx.save();
  // координаты: начало в центре замка, 1 единица = 1 м
  const ox = (x - cam.x) * s + cam.viewW / 2, oy = (y - cam.y) * s + cam.viewH / 2;
  ctx.setTransform(dpr * s, 0, 0, dpr * s, ox * dpr, oy * dpr);
  // площадь и колодец
  ctx.beginPath(); ctx.arc(L.px, L.py, L.pr, 0, Math.PI * 2); ctx.fillStyle = '#c9bfa6'; ctx.fill(); ctx.lineWidth = 0.9; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.beginPath(); ctx.arc(L.px, L.py, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#5d6168'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
  ctx.beginPath(); ctx.arc(L.px, L.py, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#2a4a5a'; ctx.fill();
  // навесы рынка по сторонам площади
  for (const sg of [-1, 1]) { ctx.fillStyle = sg < 0 ? '#c0392b' : '#2e6fb0'; ctx.fillRect(L.px + sg * (L.pr - 4) - 2.5, L.py - 1.5, 5, 3); }
  // дома: тень, крыша с коньком, дымоходы
  for (const h of L.houses) {
    ctx.fillStyle = 'rgba(15,25,10,0.28)'; ctx.fillRect(h.b[0] + 1.2, h.b[1] + 1.6, h.w, h.h);
    ctx.fillStyle = h.roof; ctx.fillRect(h.b[0], h.b[1], h.w, h.h);
    ctx.lineWidth = 0.7; ctx.strokeStyle = OUT; ctx.strokeRect(h.b[0], h.b[1], h.w, h.h);
    ctx.beginPath();
    if (h.w >= h.h) { ctx.moveTo(h.b[0] + 1, (h.b[1] + h.b[3]) / 2); ctx.lineTo(h.b[2] - 1, (h.b[1] + h.b[3]) / 2); }
    else { ctx.moveTo((h.b[0] + h.b[2]) / 2, h.b[1] + 1); ctx.lineTo((h.b[0] + h.b[2]) / 2, h.b[3] - 1); }
    ctx.lineWidth = 0.6; ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.stroke();
    if (h.chim) { ctx.fillStyle = '#3a3a3c'; ctx.fillRect(h.b[2] - 2.6, h.b[1] + 1, 1.6, 1.6); }
  }
  // ограда по краю города (дерево и камень)
  if (cfg.fence) {
    ctx.beginPath(); ctx.arc(0, 0, SETTLE.city.R1 + 4, 0, Math.PI * 2);
    ctx.setLineDash([3, 1.5]); ctx.lineWidth = 1.2; ctx.strokeStyle = '#6b4a24'; ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}

let capFail = false;   // если новая столица не нарисовалась, дальше рисуем прежний замок
function drawOne(ctx, cam, dpr, c, lv, t, kk) {
  if (!capFail) { try { if (kk >= 1) drawCapitalSprite(ctx, cam, dpr, c.x, c.y, c.color, lv); else drawCitySprite(ctx, cam, dpr, c.x, c.y, c.color, lv, kk); return; } catch (e) { capFail = true; console.error('town sprite', e); } }   // столица: средневековый город из capital-art.js
  {
    const S = castleSizePx(cam, lv, kk), k = S / SP;
    const sx = (c.x - cam.x) * cam.scale + cam.viewW / 2, sy = (c.y - cam.y) * cam.scale + cam.viewH / 2;
    if (sx < -S || sy < -S || sx > cam.viewW + S || sy > cam.viewH + S) return;
    drawSettlement(ctx, cam, dpr, c.x, c.y, kk >= 1 ? SETTLE.cap : SETTLE.city);   // посад под спрайтом замка
    ctx.drawImage(castleShadow(c.color), sx - CX * k + S * 0.05, sy - CY * k + S * 0.06, S, S);
    ctx.drawImage(castleSprite(c.color, S * dpr), sx - CX * k, sy - CY * k, S, S);
    if (S < 24) return;
    const px = sx + (SMOKE.x - CX) * k, py = sy + (SMOKE.y - CY) * k;                                                   // дым
    for (let i = 0; i < 5; i++) {
      const f = ((t * 0.28 + i / 5) % 1), a = (1 - f) * 0.4;
      ctx.fillStyle = `rgba(58,60,62,${a})`;
      ctx.beginPath(); ctx.arc(px + Math.sin(t + i * 2) * 3 * k + f * 14 * k, py - f * 34 * k, (2 + f * 6) * k, 0, 6.3); ctx.fill();
    }
    const fx = sx + (FLAG.x - CX) * k, base = sy + (FLAG.y - CY) * k + 2 * k, top = base - 6 * k, len = 44 * k, hh = 14 * k;   // штандарт
    ctx.lineWidth = Math.max(1.2, 1.8 * k); ctx.strokeStyle = '#1b130c';
    ctx.beginPath(); ctx.moveTo(fx, base + 4 * k); ctx.lineTo(fx, top - 22 * k); ctx.stroke();
    const y0 = top - 22 * k, fl = hex(c.color);
    ctx.beginPath(); ctx.moveTo(fx, y0);
    const N = 10;
    for (let i = 1; i <= N; i++) { const u = i / N; ctx.lineTo(fx + len * u, y0 + Math.sin(t * 3.2 + c.id + u * 5) * 3.2 * k * u + hh * 0.5 * u * 0.6); }
    for (let i = N; i >= 0; i--) {                                                                                       // рваный нижний край
      const u = i / N, jag = i % 2 ? 0.28 : 0, w = hh * (1 - 0.35 * u) + (u > 0.55 ? hh * jag : 0) * (u - 0.4);
      ctx.lineTo(fx + len * u, y0 + w + Math.sin(t * 3.2 + c.id + u * 5) * 3.2 * k * u);
    }
    ctx.closePath(); ctx.fillStyle = fl; ctx.fill(); ctx.lineWidth = Math.max(1, 1.1 * k); ctx.strokeStyle = '#0c0d0f'; ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fill();
  }
}
