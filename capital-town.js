// Столица и города: средневековый город, вид сверху 90°, тёмные контуры #1c1d1f, тени вправо-вниз.
// Геометрия в метрах (1 м = U px). Спрайт строится ОДИН раз на цвет страны и уровень и кэшируется
// (при смене уровня старый спрайт заменяется); в кадре — один drawImage.
// Уровни: 1 — деревянный частокол, деревянные башни и цитадель, 2 — каменная стена и барбакан,
// 3 — восемь башен, тёмный сланцевый зал и знамёна, 4 — зубцы на стене и больше домов, 5 — высокие флаги.
// Города (kk = 0.75) — та же геометрия и стиль, меньше домов и без производственных построек.
const U = 4;                       // пикселей холста на 1 м
const R = 78;                      // радиус холста, м
export const CAPITAL_D = R * 2;    // диаметр холста, м (размер спрайта на карте = CAPITAL_D * масштаб)
const OUT = '#1c1d1f';
const EARTH = '#4b4938', EARTH_SPECK = '#393d29', EARTH_LIGHT = '#565a40';
const COB = '#6e685c', COB_A = '#7d7669', COB_B = '#59544a', COB_SEAM = '#36332c';
const WALL = '#7d786e', WALL_HI = '#aaa397';
const CIT_D = '#635f56', CIT_M = '#787369', CIT_L = '#858075';
const YARD = '#524d44';
const TUFT = '#2b3d1e', MOSS = '#5c5950', BUSH = '#2c421e', BUSH_HI = '#435e2e';
const WOOD = '#6b4a24', WOOD_D = '#4a321c', WOOD_ROOF = '#5c4028', WOOD_RIB = '#2a1c10', OAK = '#4a321c';
const BLUE = '#2d5594', GOLD = '#d4af37';
const WALLH = '#d8ceb8';                     // светлая штукатурка
const SLATE = '#4c535c', SLATE_HALL = '#3a4048';
const ROOFS = ['#a64632', '#a64632', '#9c4434', '#8a5f2e', '#434852'];   // терракотовая черепица, охра, сланец
const TENT = ['#c0392b', '#2e6fb0', '#e8b923'];
const WALL_R = 70, WALL_T = 7, TOW_R = 8.5, CIT = 21;
const APO = WALL_R * Math.cos(Math.PI / 8);      // апофема: расстояние до середины грани восьмиугольника
const WALL_INNER_R = APO - WALL_T / 2;           // внутренняя грань стены
const HOUSE_R = WALL_INNER_R - 4;                // дома: все четыре угла ближе этого радиуса, пристенная улица не меньше 4 м
const cache = new Map();                         // ключ: 'k:'|'c:' + цвет -> { lv, cv }

const rnd = seed => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const hashStr = s => String(s).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
const ol = (c, lw = 0.8) => { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); };
const shadeHex = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const shadowRect = (c, x, y, w, h, dx = 1.25, dy = 1.5) => { c.fillStyle = 'rgba(20,24,14,0.32)'; c.fillRect(x + dx, y + dy, w, h); };
const shadowCirc = (c, x, y, r, a = 0.32) => { c.beginPath(); c.arc(x + 1.2, y + 1.5, r, 0, Math.PI * 2); c.fillStyle = `rgba(20,24,14,${a})`; c.fill(); };
const rect = (c, x, y, w, h, fill, lw = 0.8) => { c.beginPath(); c.rect(x, y, w, h); c.fillStyle = fill; c.fill(); ol(c, lw); };
const circ = (c, x, y, r, fill, lw = 0.8) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); ol(c, lw); };
const inOct = (x, y, rad) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (x * Math.cos(a) + y * Math.sin(a) > APO * rad / WALL_R) return false; } return true; };
function mkCanvas(n) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(n, n);
  const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv;
}

// восьмиугольник: вершины под углами 22.5° + 45°·k, радиус rad, сдвиг (dx, dy)
function octagon(c, rad, dx = 0, dy = 0) {
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + k * Math.PI / 4;
    const x = dx + Math.cos(a) * rad, y = dy + Math.sin(a) * rad;
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}
const oct = i => { const a = Math.PI / 8 + i * Math.PI / 4; return [Math.cos(a) * WALL_R, Math.sin(a) * WALL_R]; };

// уровни: что появляется на каждой ступени (уровень 1–5)
function feats(lv, city) {
  const L = Math.max(1, Math.min(5, lv | 0));
  return {
    L,
    stone: L >= 2,                           // каменная стена, цитадель и ворота
    towers8: L >= 3,                         // восемь башен вместо четырёх
    merlons: L >= 4,                         // зубцы по наружному краю стены
    citadelCones: L >= 2,                    // конические крыши на башнях цитадели
    hall: L >= 3,                            // тёмный сланцевый зал во дворе цитадели
    banners: L >= 3,                         // синие знамёна у ворот
    tallFlags: L >= 5,                       // высокие флаги на зале
    houses: city ? 5 + L : 12 + L * 2,       // дома: города 6–8, столица до 22
    stalls: L >= 3 ? 6 : 4,                  // торговые палатки на площади
    prod: !city,                             // четыре производственные постройки только в столице
  };
}

// каменная стена или деревянный частокол: лента с зубцами (камень) или бревенчатый верх (дерево)
function wallLine(c, a, b, th, col, stone) {
  c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
  c.lineWidth = th + 1.6; c.strokeStyle = OUT; c.stroke();
  c.lineWidth = th; c.strokeStyle = col; c.stroke();
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  c.fillStyle = stone ? WALL_HI : WOOD_RIB;
  for (let t = 1.2; t < L; t += stone ? 3.2 : 1.6) c.fillRect(a[0] + ux * t - 0.6, a[1] + uy * t - 0.6, 1.2, 1.2);
}

// кладка блоками разного тона с тёмными швами
function masonry(c, x, y, w, h, r) {
  c.beginPath(); c.rect(x, y, w, h); c.fillStyle = '#3f3c35'; c.fill();
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  for (let j = 0, yy = y; yy < y + h; j++, yy += 3.4) {
    for (let xx = x - (j % 2) * 2.1; xx < x + w; xx += 4.2) {
      c.fillStyle = [CIT_D, CIT_M, CIT_L][Math.floor(r() * 3)];
      c.fillRect(xx + 0.15, yy + 0.15, 3.9, 3.1);
    }
  }
  c.strokeStyle = 'rgba(30,28,24,0.45)'; c.lineWidth = 0.15;
  for (let yy = y; yy <= y + h; yy += 3.4) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke(); }
  c.restore();
}

// вымпел от центра наружу
function pennant(c, x, y, r, fill, size = 2.8) {
  const ang = Math.atan2(y, x), dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
  const bx = x + dx * r * 0.85, by = y + dy * r * 0.85;
  c.beginPath(); c.moveTo(bx + px * 0.9, by + py * 0.9); c.lineTo(bx + dx * size, by + dy * size); c.lineTo(bx - px * 0.9, by - py * 0.9); c.closePath();
  c.fillStyle = fill; c.fill(); ol(c, 0.35);
}

// круглая башня под конической крышей: радиальные рёбра, свет с северо-запада, тень вправо-вниз
function towerCone(c, x, y, r, roof, fill) {
  shadowCirc(c, x, y, r, 0.34);
  circ(c, x, y, r, CIT_M, 0.9);
  c.beginPath(); c.arc(x, y, r * 0.78, 0, Math.PI * 2);
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, 0.2, x, y, r * 0.8);
  g.addColorStop(0, shadeHex(roof, 0.22)); g.addColorStop(1, shadeHex(roof, -0.28));
  c.fillStyle = g; c.fill(); ol(c, 0.6);
  c.strokeStyle = 'rgba(15,15,18,0.55)'; c.lineWidth = 0.2;
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); c.stroke(); }
  circ(c, x, y, r * 0.12, '#2b2d30', 0.3);
  if (fill) pennant(c, x, y, r, fill);
}

// деревянная башня стены: основание (камень или дерево), галерея, четырёхскатная крыша, синий вымпел
function towerWood(c, x, y, r, base) {
  shadowCirc(c, x, y, r * 1.02, 0.34);
  circ(c, x, y, r, base, 1);
  c.beginPath(); c.arc(x, y, r * 0.93, 0, Math.PI * 2); c.lineWidth = 1.6; c.strokeStyle = WOOD_ROOF; c.stroke();
  c.setLineDash([0.8, 0.8]); c.strokeStyle = WOOD_RIB; c.lineWidth = 0.5; c.stroke(); c.setLineDash([]);
  const a = r * 0.62;
  const Q = [[-a, -a], [a, -a], [a, a], [-a, a]].map(([px, py]) => [x + px, y + py]);
  const tone = [0.12, -0.2, -0.08, 0.04];
  for (let i = 0; i < 4; i++) {
    const p = Q[i], q = Q[(i + 1) % 4];
    c.beginPath(); c.moveTo(x, y); c.lineTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.closePath();
    c.fillStyle = shadeHex(WOOD_ROOF, tone[i]); c.fill();
  }
  c.beginPath(); Q.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); ol(c, 0.5);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.22;
  for (const [px, py] of Q) { c.beginPath(); c.moveTo(x, y); c.lineTo(px, py); c.stroke(); }
  circ(c, x, y, 0.5, '#2b1d10', 0.2);
  pennant(c, x, y, r, BLUE);
}

// знамя с золотой геральдической лилией
function banner(c, x, top, len) {
  c.beginPath(); c.moveTo(x - 1.1, top); c.lineTo(x + 1.1, top); c.lineTo(x + 1.1, top + len); c.lineTo(x, top + len - 0.9); c.lineTo(x - 1.1, top + len); c.closePath();
  c.fillStyle = BLUE; c.fill(); ol(c, 0.3);
  c.fillStyle = GOLD;
  c.beginPath(); c.ellipse(x, top + 2.3, 0.3, 1.0, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(x - 0.6, top + 2.6, 0.22, 0.7, -0.5, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(x + 0.6, top + 2.6, 0.22, 0.7, 0.5, 0, Math.PI * 2); c.fill();
  c.fillRect(x - 0.5, top + 3.6, 1, 0.3);
}

function brazier(c, x, y) {
  c.strokeStyle = '#2a2a2e'; c.lineWidth = 0.3;
  c.beginPath(); c.moveTo(x - 0.5, y); c.lineTo(x - 0.8, y + 1.4); c.moveTo(x + 0.5, y); c.lineTo(x + 0.8, y + 1.4); c.stroke();
  const g = c.createRadialGradient(x, y, 0, x, y, 2.6);
  g.addColorStop(0, 'rgba(255,170,70,0.6)'); g.addColorStop(1, 'rgba(255,120,40,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill();
  circ(c, x, y, 0.8, '#2a2a2e', 0.3);
  c.fillStyle = '#ff8a3a'; c.beginPath(); c.arc(x, y, 0.4, 0, Math.PI * 2); c.fill();
}

function cart(c, x, y) {
  c.fillStyle = 'rgba(20,24,14,0.3)'; c.fillRect(x + 0.9, y + 1, 5, 3);
  rect(c, x, y, 5, 3, WOOD, 0.4);
  c.strokeStyle = WOOD_D; c.lineWidth = 0.15; c.beginPath(); c.moveTo(x + 2.5, y); c.lineTo(x + 2.5, y + 3); c.stroke();
  circ(c, x + 0.6, y + 3.4, 0.9, WOOD_D, 0.3); circ(c, x + 4.4, y + 3.4, 0.9, WOOD_D, 0.3);
  c.beginPath(); c.moveTo(x + 5, y + 1.5); c.lineTo(x + 8, y + 2.2); c.strokeStyle = WOOD_D; c.lineWidth = 0.4; c.stroke();
}
const crate = (c, x, y) => rect(c, x, y, 1.8, 1.6, '#3e2a1c', 0.3);
const barrel = (c, x, y) => { circ(c, x, y, 0.95, '#523825', 0.35); c.beginPath(); c.arc(x, y, 0.5, 0, Math.PI * 2); c.strokeStyle = '#1a1c1e'; c.lineWidth = 0.15; c.stroke(); };
const bush = (c, x, y, r) => {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = BUSH; c.fill(); ol(c, 0.3);
  c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.4, 0, Math.PI * 2); c.fillStyle = BUSH_HI; c.fill();
};

// крыша: северо-западный скат светлее (+18%), юго-восточный темнее (−22%), ряды черепицы и конёк
function roofBody(c, x, y, w, h, roof) {
  const long = w >= h, lit = shadeHex(roof, 0.18), dark = shadeHex(roof, -0.22);
  c.fillStyle = lit;
  if (long) c.fillRect(x, y, w, h / 2); else c.fillRect(x, y, w / 2, h);
  c.fillStyle = dark;
  if (long) c.fillRect(x, y + h / 2, w, h / 2); else c.fillRect(x + w / 2, y, w / 2, h);
  c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 0.12;
  if (long) { for (let k = x + 1.4; k < x + w; k += 1.5) { c.beginPath(); c.moveTo(k, y); c.lineTo(k, y + h); c.stroke(); } }
  else { for (let k = y + 1.4; k < y + h; k += 1.5) { c.beginPath(); c.moveTo(x, k); c.lineTo(x + w, k); c.stroke(); } }
  c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 0.1;
  if (long) { for (let k = y + h * 0.25; k < y + h; k += h * 0.5) { c.beginPath(); c.moveTo(x, k); c.lineTo(x + w, k); c.stroke(); } }
  else { for (let k = x + w * 0.25; k < x + w; k += w * 0.5) { c.beginPath(); c.moveTo(k, y); c.lineTo(k, y + h); c.stroke(); } }
  c.beginPath();
  if (long) { c.moveTo(x + 0.6, y + h / 2); c.lineTo(x + w - 0.6, y + h / 2); } else { c.moveTo(x + w / 2, y + 0.6); c.lineTo(x + w / 2, y + h - 0.6); }
  c.lineWidth = 0.3; c.strokeStyle = OUT; c.stroke();
  c.beginPath(); c.rect(x, y, w, h); ol(c, 0.6);
}

// дом: Г-образная пристройка, светлая штукатурка, дымоход, слуховое окно, кустик и изгородь
function house(c, x, y, w, h, roof, r) {
  const wing = w >= 10 && r() < 0.4, mw = wing ? w - 4 : w;
  shadowRect(c, x, y, w, h, 2.0, 2.6);
  roofBody(c, x, y, mw, h, roof);
  if (wing) roofBody(c, x + mw, y + h * 0.45, w - mw, h * 0.55, roof);
  c.fillStyle = WALLH; c.fillRect(x + 0.6, y + 0.6, mw - 1.2, 0.9);
  c.fillStyle = 'rgba(60,40,20,0.5)'; c.fillRect(x + 0.6, y + 1.8, mw - 1.2, 0.2);     // деревянный карниз
  if (r() < 0.6) rect(c, x + mw - 2.6, y + 1.1, 1.8, 2.2, '#3a3a3c', 0.4);
  if (r() < 0.35 && h >= 9) rect(c, x + 1.6, y + h * 0.7, 1.4, 1.2, '#3a3a3c', 0.3);
  if (r() < 0.5) bush(c, x - 1.6, y + h + 1.2, 1.5);
  if (r() < 0.4) {
    c.setLineDash([0.8, 0.6]); c.beginPath(); c.moveTo(x - 0.6, y + h + 2.4); c.lineTo(x + w + 0.6, y + h + 2.4);
    c.strokeStyle = WOOD; c.lineWidth = 0.35; c.stroke(); c.setLineDash([]);
  }
}

function onStreet(x, y) {
  return Math.abs(x) < 3.2 || Math.abs(y) < 3.2 || Math.abs(Math.hypot(x, y) - 32) < 2.6 || (Math.abs(x) < 19 && y > 25 && y < 58);
}

// мягкая многослойная тень на траву карты, пучки тёмной травы и мшистые камни у подножия стены
function groundOutside(c, r) {
  for (const [grow, a] of [[1.6, 0.2], [2.6, 0.16], [3.6, 0.12]]) {
    c.beginPath(); octagon(c, WALL_R + grow, 1.25, 1.5); c.fillStyle = `rgba(0,0,0,${a})`; c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, d = WALL_R + 1.5 + r() * 4;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (r() < 0.55) {
      c.strokeStyle = TUFT; c.lineWidth = 0.28;
      for (let k = 0; k < 4; k++) {
        const b = (k - 1.5) * 0.45, t = -Math.PI / 2 + (r() - 0.5) * 1.1, l = 0.9 + r() * 0.9;
        c.beginPath(); c.moveTo(x + b, y); c.lineTo(x + b + Math.cos(t) * l, y + Math.sin(t) * l); c.stroke();
      }
    } else if (r() < 0.6) {
      c.beginPath(); c.ellipse(x, y, 0.7 + r() * 0.6, 0.5 + r() * 0.4, r() * 3, 0, Math.PI * 2);
      c.fillStyle = MOSS; c.fill(); ol(c, 0.25);
    }
  }
}

// земляная основа внутри восьмиугольника с текстурным шумом
function groundInside(c, r) {
  c.beginPath(); octagon(c, WALL_R); c.fillStyle = EARTH; c.fill();
  c.save(); c.beginPath(); octagon(c, WALL_R); c.clip();
  for (let i = 0; i < 1300; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * WALL_R;
    c.fillStyle = r() < 0.6 ? EARTH_SPECK : EARTH_LIGHT;
    c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 0.5 + r() * 0.5, 0.4 + r() * 0.4);
  }
  c.restore();
}

// брусчатка: радиальные улицы, кольцо у цитадели, южная площадь, колея от телег
function streets(c, r) {
  c.save(); c.beginPath(); octagon(c, WALL_R - 0.6); c.clip();
  const road = (x, y, w, h) => { c.fillStyle = OUT; c.fillRect(x - 0.3, y - 0.3, w + 0.6, h + 0.6); c.fillStyle = COB; c.fillRect(x, y, w, h); };
  road(-3, -WALL_R, 6, 2 * WALL_R);
  road(-WALL_R, -3, 2 * WALL_R, 6);
  c.beginPath(); c.arc(0, 0, 32, 0, Math.PI * 2); c.lineWidth = 5.1; c.strokeStyle = OUT; c.stroke();
  c.beginPath(); c.arc(0, 0, 32, 0, Math.PI * 2); c.lineWidth = 4.5; c.strokeStyle = COB; c.stroke();
  c.fillStyle = OUT; c.fillRect(-19.3, 24.7, 38.6, 34.6);
  c.fillStyle = COB; c.fillRect(-19, 25, 38, 34);
  for (let i = 0; i < 1500; i++) {
    const x = (r() * 2 - 1) * WALL_R, y = (r() * 2 - 1) * WALL_R;
    if (!inOct(x, y, WALL_R - 1) || !onStreet(x, y)) continue;
    const rx = 0.55 + r() * 0.5;
    c.beginPath(); c.ellipse(x, y, rx, rx * 0.75, r() * 3, 0, Math.PI * 2);
    c.fillStyle = r() < 0.5 ? COB_A : COB_B; c.fill();
    c.strokeStyle = COB_SEAM; c.lineWidth = 0.12; c.stroke();
  }
  c.strokeStyle = 'rgba(40,34,26,0.5)'; c.lineWidth = 0.3;
  for (const sx of [-1.3, 1.3]) { c.beginPath(); c.moveTo(sx, 22); c.lineTo(sx, WALL_R); c.stroke(); }
  c.restore();
}

// кварталы: дома по кольцу; все четыре угла каждого дома ближе HOUSE_R к центру (пристенная улица)
function quarters(c, r, F) {
  const prod = F.prod ? [[-40, -40], [40, -40], [-42, 38], [42, 38]] : [];
  const busy = (x, y, w, h) => Math.abs(x) < 4 + w / 2 || Math.abs(y) < 4 + h / 2 ||
    (Math.abs(x) < CIT + 5 && Math.abs(y) < CIT + 5) || (Math.abs(x) < 14 && y > 22 && y < 60) ||
    prod.some(([px, py]) => Math.abs(x - px) < 10 && Math.abs(y - py) < 9);
  const houses = [];
  for (let tries = 0; houses.length < F.houses && tries < 1600; tries++) {
    const a = r() * Math.PI * 2, d = 30 + r() * 30;
    const w = [10, 12, 14][Math.floor(r() * 3)], h = [8, 9, 10][Math.floor(r() * 3)];
    const x = Math.cos(a) * d - w / 2, y = Math.sin(a) * d - h / 2;
    const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
    if (corners.some(([px, py]) => Math.hypot(px, py) > HOUSE_R)) continue;
    if (busy(x + w / 2, y + h / 2, w, h)) continue;
    if (houses.some(o => x < o.x + o.w + 2 && x + w > o.x - 2 && y < o.y + o.h + 2 && y + h > o.y - 2)) continue;
    houses.push({ x, y, w, h, roof: ROOFS[Math.floor(r() * ROOFS.length)] });
  }
  for (const b of houses) house(c, b.x, b.y, b.w, b.h, b.roof, r);
}

// четыре производственные постройки (только столица)
function productionBuildings(c) {
  // 1) кузница: каменная печь с дымоходом и красным горном, наковальня, корыто с водой
  { const x = -46, y = -45, w = 12, h = 10;
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, CIT_M, 0.8);
    rect(c, x + 8.6, y - 4.2, 2.2, 5, '#4b4a48', 0.5);
    circ(c, x + 3.4, y + 5, 2.1, '#4b4a48', 0.6);
    circ(c, x + 3.4, y + 5, 1.2, '#e05328', 0.2);
    const g = c.createRadialGradient(x + 3.4, y + 5, 0, x + 3.4, y + 5, 3.2);
    g.addColorStop(0, 'rgba(255,120,40,0.55)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x + 3.4, y + 5, 3.2, 0, Math.PI * 2); c.fill();
    rect(c, x + 6.4, y + 6.2, 3.4, 2.2, '#2b2d30', 0.4);
    rect(c, x - 3.6, y + 6.4, 3, 1.8, '#3a6b7a', 0.4);
    c.fillStyle = 'rgba(120,120,120,0.35)'; c.beginPath(); c.arc(x + 9.5, y - 6.5, 1.2, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + 10.6, y - 8.2, 1.8, 0, Math.PI * 2); c.fill(); }
  // 2) ферма: амбар с соломенной крышей, снопы и грядки
  { const x = 40 - 7, y = -45, w = 14, h = 10;
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, '#9c8244', 0.8);
    c.strokeStyle = 'rgba(80,60,20,0.55)'; c.lineWidth = 0.2;
    for (let k = 1.4; k < h; k += 1.4) { c.beginPath(); c.moveTo(x, y + k); c.lineTo(x + w, y + k); c.stroke(); }
    for (let i = 0; i < 3; i++) circ(c, x + 2.5 + i * 4.5, y + 1.5, 0.9, '#d9b44a', 0.3);
    for (let i = 0; i < 3; i++) { rect(c, x - 9, y + i * 3.4, 6, 2.4, '#5e8a3a', 0.3);
      c.strokeStyle = '#3f5a26'; c.lineWidth = 0.2; c.beginPath(); c.moveTo(x - 8.5, y + i * 3.4 + 0.8); c.lineTo(x - 3.5, y + i * 3.4 + 0.8); c.stroke(); } }
  // 3) лесопилка: открытый навес, пила и штабель брёвен с торцами
  { const x = -42 - 7, y = 38 - 5, w = 14, h = 10;
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, WOOD, 0.8);
    for (const [px, py] of [[x + 0.6, y + 0.6], [x + w - 0.6, y + 0.6], [x + 0.6, y + h - 0.6], [x + w - 0.6, y + h - 0.6]]) circ(c, px, py, 0.4, WOOD_D, 0.2);
    circ(c, x + 10, y + 5, 2, '#b9c0c6', 0.4);
    c.strokeStyle = OUT; c.lineWidth = 0.15; c.beginPath(); c.arc(x + 10, y + 5, 2, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { circ(c, x + 2.8 + i * 2.6, y + 3 + j * 2.6, 1.1, '#d9a966', 0.3); circ(c, x + 2.8 + i * 2.6, y + 3 + j * 2.6, 0.45, '#8a5a32', 0.1); } }
  // 4) склад: навес, мешки зерна и ряды винных бочек
  { const x = 42 - 6, y = 38 - 5, w = 12, h = 10;
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, '#4c535c', 0.8);
    for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x + 2.5 + i * 3, y + 3, 1.3, 1, 0, 0, Math.PI * 2); c.fillStyle = '#c4a46a'; c.fill(); ol(c, 0.25); }
    for (let i = 0; i < 4; i++) circ(c, x + 2 + i * 2.2, y + 7.5, 1.1, '#7a4c26', 0.3); }
}

// южная площадь: колодец под черепичным навесом, полосатые палатки, повозки
function southPlaza(c, F) {
  circ(c, 0, 40, 2.4, CIT_L, 0.6);
  circ(c, 0, 40, 4.4, '#7a372b', 0.9);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(a) * 2, 40 + Math.sin(a) * 2); c.lineTo(Math.cos(a) * 4.3, 40 + Math.sin(a) * 4.3); c.strokeStyle = 'rgba(30,12,8,0.5)'; c.lineWidth = 0.25; c.stroke(); }
  circ(c, 0, 40, 2, '#2a4a5a', 0.4);
  const tents = [[-22, 30], [-22, 46], [22, 30], [22, 46], [-9, 54], [9, 54]].slice(0, F.stalls);
  tents.forEach(([tx, ty], i) => {
    shadowRect(c, tx - 4, ty - 3, 8, 6);
    for (let s = 0; s < 4; s++) { c.fillStyle = s % 2 ? '#f4f1e8' : TENT[i % 3]; c.fillRect(tx - 4 + s * 2, ty - 3, 2, 6); }
    c.fillStyle = 'rgba(0,0,0,0.18)'; for (let s = 1; s < 4; s++) c.fillRect(tx - 4 + s * 2 - 0.15, ty - 3, 0.3, 6);
    c.beginPath(); c.rect(tx - 4, ty - 3, 8, 6); c.lineWidth = 0.6; c.strokeStyle = OUT; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(tx - 4, ty - 3, 8, 1);
    for (let k = 0; k < 3; k++) circ(c, tx - 2.4 + k * 2.4, ty + 3.8, 0.6, ['#e8742a', '#7bc043', '#d6402f'][k], 0.2);
  });
  cart(c, -16.5, 38.5); cart(c, 11.5, 38.5);
}

// цитадель 42×42 м: кладка или дерево, колодец с воротом, зал, лестница и вход со знамёнами
function citadel(c, color, r, F) {
  shadowRect(c, -CIT, -CIT, CIT * 2, CIT * 2, 1.8, 2.2);
  if (F.stone) {
    masonry(c, -CIT, -CIT, CIT * 2, CIT * 2, r);
    c.beginPath(); c.rect(-CIT, -CIT, CIT * 2, CIT * 2); ol(c, 1.2);
    for (let i = -CIT; i < CIT; i += 4) {
      rect(c, i + 0.5, -CIT - 1.2, 2.4, 2, CIT_L, 0.3);
      rect(c, i + 0.5, CIT - 0.8, 2.4, 2, CIT_L, 0.3);
      rect(c, -CIT - 1.2, i + 0.5, 2, 2.4, CIT_L, 0.3);
      rect(c, CIT - 0.8, i + 0.5, 2, 2.4, CIT_L, 0.3);
    }
    c.fillStyle = '#2a2622';                                                         // бойницы
    for (let i = -CIT + 6; i < CIT - 4; i += 7) { c.fillRect(i, -CIT - 0.2, 0.4, 1.2); c.fillRect(i, CIT - 1, 0.4, 1.2); }
  } else {
    rect(c, -CIT, -CIT, CIT * 2, CIT * 2, WOOD, 1.2);                               // деревянная цитадель
    c.strokeStyle = WOOD_D; c.lineWidth = 0.2;
    for (let k = -CIT + 2.5; k < CIT; k += 2.5) { c.beginPath(); c.moveTo(-CIT, k); c.lineTo(CIT, k); c.stroke(); }
  }
  rect(c, -12, -12, 24, 24, YARD, 0.8);
  c.save(); c.beginPath(); c.rect(-12, -12, 24, 24); c.clip();
  for (let i = 0; i < 120; i++) { c.fillStyle = r() < 0.5 ? 'rgba(30,28,24,0.35)' : 'rgba(170,160,140,0.25)'; c.fillRect(-12 + r() * 24, -12 + r() * 24, 0.6 + r() * 0.6, 0.5 + r() * 0.5); }
  c.restore();
  if (F.hall) {                                                                      // тёмный сланцевый зал
    shadowRect(c, -9, -11, 18, 6, 1.2, 1.6);
    rect(c, -9, -11, 18, 6, SLATE_HALL, 0.6);
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 0.15;
    for (let k = -9; k < 9; k += 1.4) { c.beginPath(); c.moveTo(k, -11); c.lineTo(k, -5); c.stroke(); }
    c.beginPath(); c.moveTo(-9, -8); c.lineTo(9, -8); c.lineWidth = 0.3; c.strokeStyle = OUT; c.stroke();
  }
  circ(c, 0, 0, 2.6, CIT_L, 0.6);                                                    // колодец с воротом
  circ(c, 0, 0, 1.5, '#2a4a5a', 0.4);
  c.strokeStyle = WOOD; c.lineWidth = 0.45; c.beginPath(); c.moveTo(-3.2, 1.6); c.lineTo(3.2, 1.6); c.stroke();
  rect(c, -3.6, 0.9, 7.2, 1.2, '#7a372b', 0.3);
  cart(c, -8, 6); cart(c, 5, -2);
  crate(c, 7.6, 5.6); crate(c, 9.4, 5.6); crate(c, 8.5, 4);
  barrel(c, -9, -7.5); barrel(c, -7.6, -6.5);
  // парадный вход на юге: проём, перемычка, каменная лестница, знамёна
  c.fillStyle = '#3b2a18'; c.fillRect(-3, CIT - 2.4, 6, 4.8);
  rect(c, -4.2, CIT - 2.9, 8.4, 1.4, F.stone ? CIT_L : WOOD, 0.5);
  for (let i = 0; i < 3; i++) { const w = 10 + i * 1.6; rect(c, -w / 2, CIT + 2 + i * 1.6, w, 1.6, F.stone ? WALL_HI : WOOD, 0.5); }
  if (F.banners) for (const sx of [-7, 7]) banner(c, sx, CIT - 8, 8);
  if (F.stone && F.citadelCones) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) towerCone(c, sx * CIT, sy * CIT, TOW_R, SLATE, color);
  if (F.tallFlags) pennant(c, 0, -8, 6, color, 6);
}

// восьмиугольная стена: лента (камень или частокол), контрфорсы, зубцы, башни, ворота
function cityWall(c, r, F) {
  const col = F.stone ? WALL : WOOD_D;
  for (let i = 0; i < 8; i++) wallLine(c, oct(i), oct((i + 1) % 8), WALL_T, col, F.stone);
  if (F.stone) for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    c.save(); c.translate(Math.cos(a) * (APO + 3.4), Math.sin(a) * (APO + 3.4)); c.rotate(a);
    rect(c, -1.1, -1.3, 2.2, 2.6, WALL, 0.5);
    c.restore();
  }
  if (F.merlons) for (let i = 0; i < 8; i++) {                                     // зубцы по наружному краю
    const a = oct(i), b = oct((i + 1) % 8), Lg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / Lg, uy = (b[1] - a[1]) / Lg, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ml = Math.hypot(mx, my);
    const nx = mx / ml, ny = my / ml;
    for (let t = 1.5, n = 0; t < Lg - 1; t += 3.2, n++) {
      if (n % 2) continue;
      const px = a[0] + ux * t + nx * (WALL_T / 2 + 0.5), py = a[1] + uy * t + ny * (WALL_T / 2 + 0.5);
      c.fillStyle = WALL_HI; c.fillRect(px - 1.1, py - 1.1, 2.2, 2.2); c.strokeStyle = OUT; c.lineWidth = 0.25; c.strokeRect(px - 1.1, py - 1.1, 2.2, 2.2);
    }
  }
  const wr = (APO - 4.6) / Math.cos(Math.PI / 8);                                  // деревянный настил внутри стены
  c.beginPath(); octagon(c, wr); c.strokeStyle = WOOD; c.lineWidth = 1.5; c.stroke();
  c.beginPath(); octagon(c, wr); c.setLineDash([1.1, 1.1]); c.strokeStyle = WOOD_D; c.lineWidth = 0.5; c.stroke(); c.setLineDash([]);
  const idx = F.towers8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
  for (const i of idx) { const [x, y] = oct(i); towerWood(c, x, y, TOW_R, F.stone ? CIT_M : WOOD); }
  // ворота на юге
  const gy = APO;
  if (F.stone) {
    rect(c, -8, gy - 3.6, 16, 7.2, WALL, 0.9);
    for (const sx of [-9, 9]) { shadowCirc(c, sx, gy, 3.4, 0.3); towerCone(c, sx, gy, 3.4, SLATE, null); }
  } else {
    for (const sx of [-5.5, 5.5]) rect(c, sx - 1, gy - 3.4, 2, 6.8, WOOD_D, 0.5);  // деревянные столбы ворот
  }
  c.fillStyle = '#2a1d10'; c.fillRect(-4.2, gy - 2.8, 8.4, 5.6);
  rect(c, -4.2, gy - 2.8, 4, 5.6, OAK, 0.5); rect(c, 0.2, gy - 2.8, 4, 5.6, OAK, 0.5);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.25;
  for (const x of [-2.2, 2.2]) { c.beginPath(); c.moveTo(x, gy - 2.8); c.lineTo(x, gy + 2.8); c.stroke(); }
  for (const y of [-1.2, 1.2]) { c.beginPath(); c.moveTo(-4.2, gy + y); c.lineTo(4.2, gy + y); c.stroke(); }
  if (F.stone) { c.fillStyle = WALL_HI; c.fillRect(-5, gy - 3.6, 10, 0.9); brazier(c, -6.4, gy - 4.6); brazier(c, 6.4, gy - 4.6); }
  if (F.banners) { banner(c, -14.5, gy - 4.5, 7.6); banner(c, 14.5, gy - 4.5, 7.6); }
}

function build(css, lv, city) {
  const F = feats(lv, city);
  const cv = mkCanvas(CAPITAL_D * U);
  const c = cv.getContext('2d');
  c.scale(U, U); c.translate(R, R);
  const r = rnd(hashStr(css));                                                     // один seed на страну: дома не переставляются при росте
  groundOutside(c, r);
  groundInside(c, r);
  streets(c, r);
  quarters(c, r, F);
  if (F.prod) productionBuildings(c);
  southPlaza(c, F);
  citadel(c, css, r, F);
  cityWall(c, r, F);
  return cv;
}

// цвет страны: массив [r,g,b] или строка; всегда CSS-строка
function toCss(col) {
  if (typeof col === 'string') return col;
  if (col && typeof col.length === 'number' && col.length >= 3) return 'rgb(' + (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0) + ')';
  return '#b03a2e';
}

// спрайт нужного уровня: кэш на страну, при смене уровня заменяется
function spriteFor(color, lv, city) {
  const css = toCss(color), key = (city ? 'c:' : 'k:') + css, L = Math.max(1, Math.min(5, lv | 0));
  let e = cache.get(key);
  if (!e || e.lv !== L) { e = { lv: L, cv: build(css, L, city) }; cache.set(key, e); }
  return e.cv;
}

function drawAt(ctx, cam, x, y, cv, k) {
  const s = cam.scale, size = CAPITAL_D * s * k;
  const sx = (x - cam.x) * s + cam.viewW / 2, sy = (y - cam.y) * s + cam.viewH / 2;
  if (sx < -size || sy < -size || sx > cam.viewW + size || sy > cam.viewH + size) return;
  ctx.drawImage(cv, sx - size / 2, sy - size / 2, size, size);
}

// столица: один drawImage из кэша
export function drawCapitalSprite(ctx, cam, dpr, x, y, color, lv = 1) {
  drawAt(ctx, cam, x, y, spriteFor(color, lv, false), 1);
}
// город: та же стилистика, уменьшение kk
export function drawCitySprite(ctx, cam, dpr, x, y, color, lv = 1, kk = 0.75) {
  drawAt(ctx, cam, x, y, spriteFor(color, lv, true), kk);
}
export const CAPITAL_RADIUS = R;
