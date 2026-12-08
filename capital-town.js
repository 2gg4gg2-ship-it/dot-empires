// Столица и города: средневековый город, вид сверху, тёмные контуры #1c1d1f, тени вправо-вниз.
// Геометрия в метрах (1 м = U px). Радиус стены 96 м. Спрайт строится ОДИН раз на страну и уровень
// и кэшируется по ключу «цвет_уровень» (при прокачке сразу берётся спрайт нового уровня); в кадре — один drawImage.
// Уровни: 1 — деревянный частокол, два башенных помоста у донжона; 2 — каменные ворота, четыре башни;
// 3 — восемь башен на стене, знамёна, больше домов; 4 — зубцы по стене; 5 — высокие флаги.
// Город (kk = 0.75): тот же стиль, меньше домов и производственных построек.
const U = 3;                       // пикселей холста на 1 м
const WALL_R = 96;                 // радиус стены, м (диаметр 192 м)
const R = WALL_R + 6;              // радиус холста, м
export const CAPITAL_D = R * 2;    // диаметр холста, м (размер спрайта на карте = CAPITAL_D * масштаб)
const WALL_T = 8;
const TOW = 11;                    // радиус башен, м
const APO = WALL_R * Math.cos(Math.PI / 8);      // апофема восьмиугольника
const WALL_INNER_R = APO - WALL_T / 2;           // внутренняя грань стены
const HOUSE_R = WALL_INNER_R - 10;               // дома: все углы ближе этого радиуса; пристенная улица 10 м
const OUT = '#1c1d1f';
const EARTH = '#4b4938', EARTH_SPECK = '#393d29', EARTH_LIGHT = '#565a40';
const COB = '#6e685c', COB_A = '#7d7669', COB_B = '#59544a', COB_SEAM = '#36332c';
const WALL = '#7d786e', WALL_HI = '#aaa397';
const KEEP = '#9e9a91', KEEP_D = '#8a867d', KEEP_L = '#b3afa6';   // тёсаный камень замка
const SLATE_LIT = '#2b333e', SLATE_DARK = '#1c222b', RIDGE_SL = '#3a4450';
const ARROW = '#232529';
const WOOD_DECK = '#6e4d32', PLANK = '#3d291a';
const CIT_L = '#858075';
const YARD = '#524d44';
const TUFT = '#2b3d1e', MOSS = '#5c5950', BUSH = '#2c421e', BUSH_HI = '#435e2e';
const WOOD = '#6b4a24', WOOD_D = '#4a321c', WOOD_RIB = '#2a1c10', OAK = '#4a321c';
const BLUE = '#2d5594', GOLD = '#d4af37';
const WALLH = '#d8ceb8', WALLH2 = '#c7bca4', BEAM = '#4a3420';         // штукатурка и фахверк
const ROOF_T = '#a64632', ROOF_L = '#b34d37', ROOF_D = '#873524', RIDGE = '#c96a52';
const ROOFS = [ROOF_T, ROOF_T, '#9c4434', '#8a5f2e'];
const TENT = ['#c0392b', '#2e6fb0', '#e8b923'];
const cache = new Map();                         // ключ 'k:'|'c:' + страна -> { lv, cv }

const rnd = seed => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const hashStr = s => String(s).split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
const ol = (c, lw = 0.8) => { c.lineWidth = lw; c.strokeStyle = OUT; c.lineJoin = 'round'; c.stroke(); };
const shadeHex = (h, k) => { const n = parseInt(h.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const shadowRect = (c, x, y, w, h, dx = 1.5, dy = 1.8, a = 0.4) => { c.fillStyle = `rgba(20,24,14,${a})`; c.fillRect(x + dx, y + dy, w, h); };
const rect = (c, x, y, w, h, fill, lw = 0.8) => { c.beginPath(); c.rect(x, y, w, h); c.fillStyle = fill; c.fill(); ol(c, lw); };
const circ = (c, x, y, r, fill, lw = 0.8) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); ol(c, lw); };
const inOct = (x, y, rad) => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (x * Math.cos(a) + y * Math.sin(a) > APO * rad / WALL_R) return false; } return true; };
function mkCanvas(n) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(n, n);
  const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv;
}

// восьмиугольник: вершины под углами 22.5° + 45°·k
function octagon(c, rad) {
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + k * Math.PI / 4;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (k) c.lineTo(x, y); else c.moveTo(x, y);
  }
  c.closePath();
}
const oct = i => { const a = Math.PI / 8 + i * Math.PI / 4; return [Math.cos(a) * WALL_R, Math.sin(a) * WALL_R]; };

// уровни: что появляется на каждой ступени
function feats(lv, city) {
  const L = Math.max(1, Math.min(5, lv | 0));
  return {
    L, city,
    wall: !city || L >= 2,                   // город 1-го уровня без стены
    wallStone: L >= 3,                       // каменная стена (до того деревянный частокол)
    gateStone: L >= 2,                       // каменный барбакан у южных ворот
    towers8: L >= 3 && !city,                // восемь башен на стене
    merlons: L >= 3,                         // зубцы по наружному краю стены
    bastions: L >= 4,                        // контрфорсы, золотые шпили, стяги на всех башнях
    keepTowers: city ? (L >= 3 ? 4 : 2) : (L >= 2 ? 4 : 2),   // башни донжона
    banners: L >= 3,                         // синие знамёна у ворот и замка
    tallFlags: L >= 5,                       // высокие флаги над залом
    houses: city ? 4 + Math.min(L, 2) : [6, 8, 10, 12, 12][L - 1],   // город 5–6, столица 6 / 8 / 10 / 12
    stalls: L >= 3 ? 6 : 4,
    prod: !city,
  };
}

// стена: лента с зубцами (камень) или бревенчатый верх (дерево)
function wallLine(c, a, b, th, col, stone) {
  c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]);
  c.lineWidth = th + 1.6; c.strokeStyle = OUT; c.stroke();
  c.lineWidth = th; c.strokeStyle = col; c.stroke();
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
  c.fillStyle = stone ? WALL_HI : WOOD_RIB;
  for (let t = 1.5; t < L; t += stone ? 4 : 2) c.fillRect(a[0] + ux * t - 0.7, a[1] + uy * t - 0.7, 1.4, 1.4);
}

// кладка тёсаным камнем: блоки разного тона с тёмными швами
function masonry(c, x, y, w, h, r, pal = [KEEP, KEEP_D, KEEP_L]) {
  c.beginPath(); c.rect(x, y, w, h); c.fillStyle = '#4a4740'; c.fill();
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  for (let j = 0, yy = y; yy < y + h; j++, yy += 3.2) {
    for (let xx = x - (j % 2) * 2.4; xx < x + w; xx += 4.8) {
      c.fillStyle = pal[Math.floor(r() * pal.length)];
      c.fillRect(xx + 0.2, yy + 0.2, 4.4, 2.8);
    }
  }
  c.strokeStyle = 'rgba(30,28,24,0.4)'; c.lineWidth = 0.15;
  for (let yy = y; yy <= y + h; yy += 3.2) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke(); }
  c.restore();
}

// вымпел от центра наружу
function pennant(c, x, y, r, fill, size = 3) {
  const ang = Math.atan2(y, x), dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
  const bx = x + dx * r * 0.85, by = y + dy * r * 0.85;
  c.beginPath(); c.moveTo(bx + px * 1, by + py * 1); c.lineTo(bx + dx * size, by + dy * size); c.lineTo(bx - px * 1, by - py * 1); c.closePath();
  c.fillStyle = fill; c.fill(); ol(c, 0.35);
}

// круглая башня: зубцы по кругу, длинная тень вправо-вниз, деревянный дощатый помост внутри
function tower(c, x, y, r, base, merlon) {
  c.beginPath(); c.arc(x + 3, y + 3.5, r, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,0.42)'; c.fill();
  if (merlon) for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2;
    const mx = x + Math.cos(a) * r * 0.98, my = y + Math.sin(a) * r * 0.98;
    c.fillStyle = CIT_L; c.fillRect(mx - 1.1, my - 1.1, 2.2, 2.2);
    c.strokeStyle = OUT; c.lineWidth = 0.25; c.strokeRect(mx - 1.1, my - 1.1, 2.2, 2.2);
  }
  circ(c, x, y, r * 0.92, base, 1);
  c.save(); c.beginPath(); c.arc(x, y, r * 0.62, 0, Math.PI * 2); c.clip();
  c.fillStyle = WOOD_DECK; c.fillRect(x - r, y - r, r * 2, r * 2);
  c.strokeStyle = PLANK; c.lineWidth = 0.4;
  for (let k = -r; k < r; k += 1.7) { c.beginPath(); c.moveTo(x - r, y + k); c.lineTo(x + r, y + k); c.stroke(); }
  c.restore();
  c.beginPath(); c.arc(x, y, r * 0.62, 0, Math.PI * 2); ol(c, 0.5);
}

// знамя с золотой геральдической лилией
function banner(c, x, top, len) {
  c.beginPath(); c.moveTo(x - 1.4, top); c.lineTo(x + 1.4, top); c.lineTo(x + 1.4, top + len); c.lineTo(x, top + len - 1.1); c.lineTo(x - 1.4, top + len); c.closePath();
  c.fillStyle = BLUE; c.fill(); ol(c, 0.35);
  c.fillStyle = GOLD;
  c.beginPath(); c.ellipse(x, top + 2.8, 0.35, 1.2, 0, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(x - 0.7, top + 3.2, 0.26, 0.85, -0.5, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(x + 0.7, top + 3.2, 0.26, 0.85, 0.5, 0, Math.PI * 2); c.fill();
  c.fillRect(x - 0.6, top + 4.4, 1.2, 0.35);
}

function brazier(c, x, y) {
  c.strokeStyle = '#2a2a2e'; c.lineWidth = 0.3;
  c.beginPath(); c.moveTo(x - 0.5, y); c.lineTo(x - 0.8, y + 1.4); c.moveTo(x + 0.5, y); c.lineTo(x + 0.8, y + 1.4); c.stroke();
  const g = c.createRadialGradient(x, y, 0, x, y, 2.6);
  g.addColorStop(0, 'rgba(255,170,70,0.6)'); g.addColorStop(1, 'rgba(255,120,40,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill();
  circ(c, x, y, 0.8, '#2a2a2e', 0.3);
}

function cart(c, x, y) {
  c.fillStyle = 'rgba(20,24,14,0.3)'; c.fillRect(x + 1, y + 1.2, 6, 3.6);
  rect(c, x, y, 6, 3.4, WOOD, 0.4);
  c.strokeStyle = WOOD_D; c.lineWidth = 0.18; c.beginPath(); c.moveTo(x + 3, y); c.lineTo(x + 3, y + 3.4); c.stroke();
  circ(c, x + 0.8, y + 3.8, 1, WOOD_D, 0.3); circ(c, x + 5.2, y + 3.8, 1, WOOD_D, 0.3);
  c.beginPath(); c.moveTo(x + 6, y + 1.7); c.lineTo(x + 9.5, y + 2.5); c.strokeStyle = WOOD_D; c.lineWidth = 0.45; c.stroke();
}
const crate = (c, x, y) => rect(c, x, y, 2, 1.8, '#3e2a1c', 0.3);
const barrel = (c, x, y) => { circ(c, x, y, 1.1, '#523825', 0.35); c.beginPath(); c.arc(x, y, 0.55, 0, Math.PI * 2); c.strokeStyle = '#1a1c1e'; c.lineWidth = 0.15; c.stroke(); };
const bush = (c, x, y, r) => {
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = BUSH; c.fill(); ol(c, 0.3);
  c.beginPath(); c.arc(x - r * 0.35, y - r * 0.35, r * 0.4, 0, Math.PI * 2); c.fillStyle = BUSH_HI; c.fill();
};

// черепичная крыша: светлый и тёмный скаты, ряды волнистой черепицы, конёк
function tileRoof(c, x, y, w, h, base) {
  const long = w >= h, lit = base === ROOF_T ? ROOF_L : shadeHex(base, 0.15), dark = base === ROOF_T ? ROOF_D : shadeHex(base, -0.25);
  c.fillStyle = lit;
  if (long) c.fillRect(x, y, w, h / 2); else c.fillRect(x, y, w / 2, h);
  c.fillStyle = dark;
  if (long) c.fillRect(x, y + h / 2, w, h / 2); else c.fillRect(x + w / 2, y, w / 2, h);
  c.strokeStyle = 'rgba(70,24,12,0.5)'; c.lineWidth = 0.25;
  const rows = 4;
  for (let s = 0; s < 2; s++) {                                           // ряды волнистой черепицы на каждом скате
    const a0 = long ? (s ? y + h / 2 : y) : (s ? x + w / 2 : x), len = long ? h / 2 : w / 2;
    for (let k = 1; k <= rows; k++) {
      const p = a0 + len * k / (rows + 0.5);
      for (let q = (long ? x : y) + 0.9; q < (long ? x + w : y + h) - 0.5; q += 1.8) {
        c.beginPath();
        if (long) c.arc(q, p, 0.9, 0, Math.PI); else c.arc(p, q, 0.9, 0, Math.PI);
        c.stroke();
      }
    }
  }
  c.beginPath();
  if (long) { c.moveTo(x + 0.5, y + h / 2); c.lineTo(x + w - 0.5, y + h / 2); } else { c.moveTo(x + w / 2, y + 0.5); c.lineTo(x + w / 2, y + h - 0.5); }
  c.lineWidth = 0.9; c.strokeStyle = RIDGE; c.stroke();
  c.beginPath(); c.rect(x, y, w, h); ol(c, 0.6);
}

// крупный дом: штукатурный фасад с фахверком снизу, терракотовая черепица, дымоход, пристроенная башенка
function bigHouse(c, x, y, w, h, roof, r, withTower) {
  const face = 3, bw = withTower ? w - 10 : w;
  shadowRect(c, x, y, w, h + face, 2.5, 2.8, 0.42);
  // фасад снизу: штукатурка, тёмные балки фахверка, оконца
  rect(c, x, y + h, bw, face, WALLH2, 0.7);
  c.strokeStyle = BEAM; c.lineWidth = 0.35;
  for (let k = x + 3; k < x + bw; k += 4) { c.beginPath(); c.moveTo(k, y + h); c.lineTo(k, y + h + face); c.stroke(); }
  c.beginPath(); c.moveTo(x, y + h + face / 2); c.lineTo(x + bw, y + h + face / 2); c.stroke();
  c.fillStyle = '#2b3947'; c.fillRect(x + bw * 0.22, y + h + 0.7, 1.8, 1.4); c.fillRect(x + bw * 0.7, y + h + 0.7, 1.8, 1.4);
  // крыша
  tileRoof(c, x, y, bw, h, roof);
  // дымоход
  rect(c, x + bw * 0.72, y + 1, 2.2, 3, KEEP_D, 0.5); c.fillStyle = OUT; c.fillRect(x + bw * 0.72 + 0.5, y + 1, 1.2, 0.6);
  // пристроенная квадратная башенка с шатровой крышей
  if (withTower) {
    const tx = x + bw, ty = y + 1, ts = 10;
    shadowRect(c, tx, ty, ts, ts, 1.5, 1.8, 0.4);
    masonry(c, tx, ty, ts, ts, r, [KEEP, KEEP_D]);
    c.beginPath(); c.rect(tx, ty, ts, ts); ol(c, 0.7);
    rect(c, tx + 1.5, ty + 1.5, 2, 1.2, ARROW, 0.2);
    c.beginPath(); c.moveTo(tx - 0.8, ty - 0.8); c.lineTo(tx + ts / 2, ty + ts / 2); c.lineTo(tx + ts + 0.8, ty - 0.8); c.closePath();
    c.fillStyle = ROOF_T; c.fill(); ol(c, 0.5);
    c.strokeStyle = 'rgba(60,20,10,0.5)'; c.lineWidth = 0.2; c.beginPath(); c.moveTo(tx + ts / 2, ty + ts / 2); c.lineTo(tx - 0.8, ty - 0.8); c.stroke();
  }
}

function onStreet(x, y) {
  return Math.abs(x) < 3.5 || Math.abs(y) < 3.5 || Math.abs(Math.hypot(x, y) - 44) < 3 || (Math.abs(x) < 27 && y > 24 && y < 80);
}

// тень и трава у подножия стены (зелёного круга нет: только тень, пучки травы и мшистые камни)
function groundOutside(c, r) {
  for (const [grow, a] of [[1.8, 0.2], [3, 0.16], [4.2, 0.12]]) {
    c.beginPath(); octagon(c, WALL_R + grow); c.fillStyle = `rgba(0,0,0,${a})`; c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < 320; i++) {
    const a = r() * Math.PI * 2, d = WALL_R + 1.5 + r() * 4;
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (r() < 0.55) {
      c.strokeStyle = TUFT; c.lineWidth = 0.35;
      for (let k = 0; k < 4; k++) {
        const b = (k - 1.5) * 0.5, t = -Math.PI / 2 + (r() - 0.5) * 1.1, l = 1.1 + r() * 1.1;
        c.beginPath(); c.moveTo(x + b, y); c.lineTo(x + b + Math.cos(t) * l, y + Math.sin(t) * l); c.stroke();
      }
    } else if (r() < 0.6) {
      c.beginPath(); c.ellipse(x, y, 0.9 + r() * 0.7, 0.6 + r() * 0.5, r() * 3, 0, Math.PI * 2);
      c.fillStyle = MOSS; c.fill(); ol(c, 0.3);
    }
  }
}

// земляная основа внутри стены
function groundInside(c, r) {
  c.beginPath(); octagon(c, WALL_R); c.fillStyle = EARTH; c.fill();
  c.save(); c.beginPath(); octagon(c, WALL_R); c.clip();
  for (let i = 0; i < 2800; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * WALL_R;
    c.fillStyle = r() < 0.6 ? EARTH_SPECK : EARTH_LIGHT;
    c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 0.6 + r() * 0.6, 0.5 + r() * 0.5);
  }
  c.restore();
}

// брусчатка: радиальные улицы, кольцо, южная площадь, колея от телег
function streets(c, r) {
  c.save(); c.beginPath(); octagon(c, WALL_R - 0.6); c.clip();
  const road = (x, y, w, h) => { c.fillStyle = OUT; c.fillRect(x - 0.4, y - 0.4, w + 0.8, h + 0.8); c.fillStyle = COB; c.fillRect(x, y, w, h); };
  road(-3.5, -WALL_R, 7, 2 * WALL_R);
  road(-WALL_R, -3.5, 2 * WALL_R, 7);
  c.beginPath(); c.arc(0, 0, 44, 0, Math.PI * 2); c.lineWidth = 6.2; c.strokeStyle = OUT; c.stroke();
  c.beginPath(); c.arc(0, 0, 44, 0, Math.PI * 2); c.lineWidth = 5.4; c.strokeStyle = COB; c.stroke();
  c.fillStyle = OUT; c.fillRect(-27.4, 23.6, 54.8, 56.8);
  c.fillStyle = COB; c.fillRect(-27, 24, 54, 56);
  for (let i = 0; i < 2600; i++) {
    const x = (r() * 2 - 1) * WALL_R, y = (r() * 2 - 1) * WALL_R;
    if (!inOct(x, y, WALL_R - 1) || !onStreet(x, y)) continue;
    const rx = 0.7 + r() * 0.6;
    c.beginPath(); c.ellipse(x, y, rx, rx * 0.75, r() * 3, 0, Math.PI * 2);
    c.fillStyle = r() < 0.5 ? COB_A : COB_B; c.fill();
    c.strokeStyle = COB_SEAM; c.lineWidth = 0.14; c.stroke();
  }
  c.strokeStyle = 'rgba(40,34,26,0.5)'; c.lineWidth = 0.4;
  for (const sx of [-1.8, 1.8]) { c.beginPath(); c.moveTo(sx, 26); c.lineTo(sx, WALL_R); c.stroke(); }
  c.restore();
}

// кварталы: крупные дома; все углы каждого дома ближе HOUSE_R к центру (пристенная улица 10 м)
function quarters(c, r, F) {
  const prod = F.prod ? [[-50, -48], [50, -48], [-50, 44], [50, 44]] : [];
  const busy = (x, y, w, h) => Math.abs(x) < 4 + w / 2 || Math.abs(y) < 4 + h / 2 ||
    (Math.abs(x) < 34 && Math.abs(y) < 30) || (Math.abs(x) < 29 && y > 22 && y < 82) ||
    Math.abs(Math.hypot(x, y) - 44) < 5 + Math.max(w, h) / 2 ||
    prod.some(([px, py]) => Math.abs(x - px) < 13 && Math.abs(y - py) < 11);
  const houses = [];
  for (let tries = 0; houses.length < F.houses && tries < 2400; tries++) {
    const a = r() * Math.PI * 2, d = 40 + r() * 36;
    const k = Math.floor(r() * 3);
    const w = [18, 22, 16][k], h = [12, 13, 14][k];
    const x = Math.cos(a) * d - w / 2, y = Math.sin(a) * d - h / 2;
    const corners = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]];
    if (corners.some(([px, py]) => Math.hypot(px, py) > HOUSE_R)) continue;
    if (busy(x + w / 2, y + h / 2, w, h)) continue;
    if (houses.some(o => x < o.x + o.w + 3 && x + w > o.x - 3 && y < o.y + o.h + 3 && y + h > o.y - 3)) continue;
    houses.push({ x, y, w, h, roof: ROOFS[Math.floor(r() * ROOFS.length)], tower: w >= 18 && r() < 0.45 });
  }
  for (const b of houses) bigHouse(c, b.x, b.y, b.w, b.h, b.roof, r, b.tower);
}

// четыре производственные постройки (только столица)
function productionBuildings(c) {
  { const x = -57, y = -54, w = 14, h = 12;                       // кузница: печь, горн, наковальня, корыто
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, KEEP, 0.8);
    rect(c, x + 10, y - 5, 2.6, 6, '#4b4a48', 0.5);
    circ(c, x + 4, y + 6, 2.6, '#4b4a48', 0.6); circ(c, x + 4, y + 6, 1.4, '#e05328', 0.2);
    const g = c.createRadialGradient(x + 4, y + 6, 0, x + 4, y + 6, 4); g.addColorStop(0, 'rgba(255,120,40,0.55)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x + 4, y + 6, 4, 0, Math.PI * 2); c.fill();
    rect(c, x + 8, y + 7.5, 4, 2.6, '#2b2d30', 0.4);
    rect(c, x - 4.5, y + 8, 3.6, 2.2, '#3a6b7a', 0.4); }
  { const x = 43, y = -54, w = 16, h = 12;                        // амбар с соломенной крышей и грядки
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, '#9c8244', 0.8);
    c.strokeStyle = 'rgba(80,60,20,0.55)'; c.lineWidth = 0.25;
    for (let k = 1.6; k < h; k += 1.6) { c.beginPath(); c.moveTo(x, y + k); c.lineTo(x + w, y + k); c.stroke(); }
    for (let i = 0; i < 3; i++) circ(c, x + 3 + i * 5, y + 1.8, 1.1, '#d9b44a', 0.3);
    for (let i = 0; i < 3; i++) rect(c, x - 10, y + i * 4, 7, 2.8, '#5e8a3a', 0.3); }
  { const x = -57, y = 40, w = 16, h = 12;                         // лесопилка: навес, пила, брёвна с торцами
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, WOOD, 0.8);
    for (const [px, py] of [[x + 0.8, y + 0.8], [x + w - 0.8, y + 0.8], [x + 0.8, y + h - 0.8], [x + w - 0.8, y + h - 0.8]]) circ(c, px, py, 0.5, WOOD_D, 0.2);
    circ(c, x + 12, y + 6, 2.4, '#b9c0c6', 0.4);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { circ(c, x + 3.5 + i * 3, y + 3.6 + j * 3.2, 1.3, '#d9a966', 0.3); circ(c, x + 3.5 + i * 3, y + 3.6 + j * 3.2, 0.5, '#8a5a32', 0.1); } }
  { const x = 43, y = 40, w = 14, h = 12;                          // склад: мешки зерна и бочки
    shadowRect(c, x, y, w, h); rect(c, x, y, w, h, '#4c535c', 0.8);
    for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x + 3 + i * 3.6, y + 3.5, 1.5, 1.2, 0, 0, Math.PI * 2); c.fillStyle = '#c4a46a'; c.fill(); ol(c, 0.25); }
    for (let i = 0; i < 4; i++) circ(c, x + 2.5 + i * 2.8, y + 8.5, 1.3, '#7a4c26', 0.3); }
}

// южная площадь: колодец под навесом, палатки, телеги
function southPlaza(c, F) {
  circ(c, 0, 40, 2.8, CIT_L, 0.6);
  circ(c, 0, 40, 5, '#7a372b', 0.9);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(a) * 2.3, 40 + Math.sin(a) * 2.3); c.lineTo(Math.cos(a) * 4.9, 40 + Math.sin(a) * 4.9); c.strokeStyle = 'rgba(30,12,8,0.5)'; c.lineWidth = 0.28; c.stroke(); }
  circ(c, 0, 40, 2.2, '#2a4a5a', 0.4);
  const tents = [[-24, 34], [-24, 52], [24, 34], [24, 52], [-12, 66], [12, 66]].slice(0, F.stalls);
  tents.forEach(([tx, ty], i) => {
    shadowRect(c, tx - 4.5, ty - 3.5, 9, 7, 1.2, 1.5, 0.35);
    for (let s = 0; s < 4; s++) { c.fillStyle = s % 2 ? '#f4f1e8' : TENT[i % 3]; c.fillRect(tx - 4.5 + s * 2.25, ty - 3.5, 2.25, 7); }
    c.fillStyle = 'rgba(0,0,0,0.18)'; for (let s = 1; s < 4; s++) c.fillRect(tx - 4.5 + s * 2.25 - 0.15, ty - 3.5, 0.3, 7);
    c.beginPath(); c.rect(tx - 4.5, ty - 3.5, 9, 7); c.lineWidth = 0.6; c.strokeStyle = OUT; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(tx - 4.5, ty - 3.5, 9, 1);
    for (let k = 0; k < 3; k++) circ(c, tx - 2.7 + k * 2.7, ty + 4.2, 0.7, ['#e8742a', '#7bc043', '#d6402f'][k], 0.2);
  });
  cart(c, -19, 46); cart(c, 13, 46);
}

// центральный замок 38×32 м: тёсаный камень, узкие бойницы, арочные ворота, слановый зал, знамёна
function keep(c, color, r, F) {
  shadowRect(c, -19, -16, 38, 32, 3, 3.4, 0.42);
  masonry(c, -19, -16, 38, 32, r);                                 // каменный корпус
  c.beginPath(); c.rect(-19, -16, 38, 32); ol(c, 1.2);
  // узкие вертикальные бойницы по стенам
  c.fillStyle = ARROW;
  for (let x = -14; x <= 14; x += 7) { c.fillRect(x - 0.3, -15.5, 0.6, 2.4); c.fillRect(x - 0.3, 13, 0.6, 2.4); }
  for (let y = -10; y <= 10; y += 7) { c.fillRect(-18.4, y - 1, 0.6, 2.4); c.fillRect(17.8, y - 1, 0.6, 2.4); }
  // зубцы по периметру корпуса
  for (let x = -18; x < 18; x += 4) { rect(c, x, -17.4, 2.2, 1.6, KEEP_L, 0.3); }
  // тёмно-сланцевая двускатная крыша главного зала
  shadowRect(c, -13, -11, 26, 20, 1.8, 2.2, 0.38);
  c.fillStyle = SLATE_LIT; c.fillRect(-13, -11, 26, 10);
  c.fillStyle = SLATE_DARK; c.fillRect(-13, -1, 26, 10);
  c.strokeStyle = RIDGE_SL; c.lineWidth = 0.35;
  for (let y = -10; y < 9; y += 2.2) { c.beginPath(); c.moveTo(-13, y); c.lineTo(13, y); c.stroke(); }   // продольные рёбра фальцевой кровли
  c.beginPath(); c.moveTo(-13, -1); c.lineTo(13, -1); c.lineWidth = 0.8; c.strokeStyle = '#4a5564'; c.stroke();   // конёк
  c.beginPath(); c.rect(-13, -11, 26, 20); ol(c, 0.7);
  // арочные дубовые ворота по центру южного фасада и знамёна по бокам входа
  c.fillStyle = '#2a1d10'; c.beginPath(); c.moveTo(-3.5, 16); c.lineTo(-3.5, 12.5); c.arc(0, 12.5, 3.5, Math.PI, 0); c.lineTo(3.5, 16); c.closePath(); c.fill(); ol(c, 0.5);
  c.fillStyle = OAK; c.fillRect(-3, 12.6, 2.8, 3.4); c.fillRect(0.2, 12.6, 2.8, 3.4);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.2; c.beginPath(); c.moveTo(0, 12.6); c.lineTo(0, 16); c.stroke();
  if (F.banners) { banner(c, -7.6, 9, 9); banner(c, 6.2, 9, 9); }
  if (F.tallFlags) pennant(c, 0, -13, 4, color, 5);
  // башни донжона по углам: круглые, с зубцами и дощатым помостом
  const corners = [[-19, -16], [19, -16], [-19, 16], [19, 16]];
  const want = F.keepTowers;
  const pick = want === 2 ? [corners[0], corners[3]] : corners;
  for (const [tx, ty] of pick) tower(c, tx, ty, TOW, KEEP, true);
}

// крепостная башня стены: камень или дерево, зубцы, дощатый помост, стяг; на Ур. 4–5 золотой шпиль и стяг страны
function wallTower(c, x, y, base, stone, flag, gold) {
  tower(c, x, y, TOW * 0.9, base, stone);
  const a = Math.atan2(y, x), dx = Math.cos(a), dy = Math.sin(a);
  const px = x + dx * TOW * 0.95, py = y + dy * TOW * 0.95;
  c.beginPath(); c.moveTo(px - dy * 1.2, py + dx * 1.2); c.lineTo(px + dx * 4.5, py + dy * 4.5); c.lineTo(px + dy * 1.2, py - dx * 1.2); c.closePath();
  c.fillStyle = flag; c.fill(); ol(c, 0.3);
  if (gold) { circ(c, x, y, 2.1, GOLD, 0.4); circ(c, x - 0.5, y - 0.5, 0.7, '#f3dc84', 0.1); }
}

// стена: лента, контрфорсы, зубцы, башни, ворота
function cityWall(c, css, F) {
  if (!F.wall) return;
  const col = F.wallStone ? WALL : WOOD_D;
  for (let i = 0; i < 8; i++) wallLine(c, oct(i), oct((i + 1) % 8), WALL_T, col, F.wallStone);
  if (F.bastions) for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    c.save(); c.translate(Math.cos(a) * (APO + 4), Math.sin(a) * (APO + 4)); c.rotate(a);
    rect(c, -1.4, -1.6, 2.8, 3.2, WALL, 0.5);
    c.restore();
  }
  if (F.merlons) for (let i = 0; i < 8; i++) {
    const a = oct(i), b = oct((i + 1) % 8), Lg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / Lg, uy = (b[1] - a[1]) / Lg, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ml = Math.hypot(mx, my);
    const nx = mx / ml, ny = my / ml;
    for (let t = 2, n = 0; t < Lg - 1; t += 4, n++) {
      if (n % 2) continue;
      const px = a[0] + ux * t + nx * (WALL_T / 2 + 0.6), py = a[1] + uy * t + ny * (WALL_T / 2 + 0.6);
      c.fillStyle = WALL_HI; c.fillRect(px - 1.3, py - 1.3, 2.6, 2.6); c.strokeStyle = OUT; c.lineWidth = 0.25; c.strokeRect(px - 1.3, py - 1.3, 2.6, 2.6);
    }
  }
  const wr = (APO - 5.5) / Math.cos(Math.PI / 8);                 // деревянный настил внутри стены
  c.beginPath(); octagon(c, wr); c.strokeStyle = WOOD; c.lineWidth = 1.8; c.stroke();
  c.beginPath(); octagon(c, wr); c.setLineDash([1.3, 1.3]); c.strokeStyle = WOOD_D; c.lineWidth = 0.6; c.stroke(); c.setLineDash([]);
  const idx = F.towers8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
  for (const i of idx) { const [x, y] = oct(i); wallTower(c, x, y, F.wallStone ? KEEP_D : WOOD, F.wallStone, F.bastions ? css : BLUE, F.bastions); }
  // южные ворота: барбакан с двумя башнями, дубовые створки, жаровни, знамёна
  const gy = APO;
  if (F.gateStone) {
    rect(c, -10, gy - 4.5, 20, 9, WALL, 0.9);
    for (const sx of [-11, 11]) tower(c, sx, gy, 4.6, KEEP_D, true);
  } else {
    for (const sx of [-7, 7]) rect(c, sx - 1.2, gy - 4, 2.4, 8, WOOD_D, 0.5);
  }
  c.fillStyle = '#2a1d10'; c.fillRect(-5.2, gy - 3.4, 10.4, 6.8);
  rect(c, -5.2, gy - 3.4, 5, 6.8, OAK, 0.5); rect(c, 0.2, gy - 3.4, 5, 6.8, OAK, 0.5);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.3;
  for (const x of [-2.6, 2.6]) { c.beginPath(); c.moveTo(x, gy - 3.4); c.lineTo(x, gy + 3.4); c.stroke(); }
  for (const y of [-1.5, 1.5]) { c.beginPath(); c.moveTo(-5.2, gy + y); c.lineTo(5.2, gy + y); c.stroke(); }
  if (F.gateStone) { c.fillStyle = WALL_HI; c.fillRect(-6, gy - 4.5, 12, 1.1); brazier(c, -8, gy - 5.6); brazier(c, 8, gy - 5.6); }
  if (F.banners) { banner(c, -17, gy - 5, 9); banner(c, 17, gy - 5, 9); }
}

function build(css, lv, city) {
  const F = feats(lv, city);
  const cv = mkCanvas(CAPITAL_D * U);
  const c = cv.getContext('2d');
  c.scale(U, U); c.translate(R, R);
  const r = rnd(hashStr(css));                                    // один seed на страну: дома не переставляются при росте
  if (F.wall) groundOutside(c, r);
  groundInside(c, r);
  streets(c, r);
  quarters(c, r, F);
  if (F.prod) productionBuildings(c);
  southPlaza(c, F);
  keep(c, css, r, F);
  cityWall(c, css, F);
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
  const css = toCss(color), L = Math.max(1, Math.min(5, lv | 0)), key = `${city ? 'c' : 'k'}:${css}_${L}`;   // ключ: цвет + уровень
  let cv = cache.get(key);
  if (!cv) { cv = build(css, L, city); cache.set(key, cv); }
  return cv;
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
