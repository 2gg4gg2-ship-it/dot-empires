// Столица и города: средневековый город, вид сверху, тёмные контуры #1c1d1f, тени вправо-вниз.
// Геометрия в метрах (1 м = U px). Радиус стены 96 м. Спрайт строится ОДИН раз на страну и уровень
// и кэшируется по ключу «цвет_уровень» (при прокачке сразу берётся спрайт нового уровня); в кадре — один drawImage.
// Уровни: 1 — частокол, две башни; 2 — каменные ворота, четыре башни; 3 — каменная стена с зубцами, 8 башен, рынок;
// 4 — барбакан, богатые дома, фонтан, стяги на башнях; 5 — башня-цитадель с золотым шпилем, бастионы, фонари, мозаика.
// Город (kk = 0.75): тот же стиль, меньше домов и производственных построек.
import { drawForgeOnly } from './town.js';

const U = 3;                       // пикселей холста на 1 м
const WALL_R = 96;                 // радиус стены в метрах модели
const K = 135 / WALL_R;            // масштаб мира: радиус стены 135 px (диаметр 270 px)
const R = WALL_R + 6;              // радиус холста, м
export const CAPITAL_D = R * 2 * K; // диаметр спрайта, px мира (на карте = CAPITAL_D * масштаб)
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
    gateStone: L >= 2,                       // каменные ворота
    towers8: L >= 3 && !city,                // восемь башен на стене
    merlons: L >= 3,                         // зубцы по наружному краю стены
    flags: L >= 4,                           // стяги страны на всех башнях
    barbican: L >= 4,                        // выступающий барбакан у южных ворот
    fountain: L >= 4,                        // каменный фонтан на рынке
    rich: L >= 4,                            // два богатых дома с зелёно-синей черепицей
    citadel: L >= 5,                         // башня-цитадель с золотым шпилем и королевским стягом
    bastions: L >= 5,                        // внешние контрфорсы и бастионы
    lanterns: L >= 5, mosaic: L >= 5,        // золочёные фонари и мозаика площади
    keepTowers: city ? (L >= 3 ? 4 : 2) : (L >= 2 ? 4 : 2),
    banners: L >= 3,
    houses: city ? 4 + Math.min(L, 2) : (L >= 4 ? 12 : [6, 8, 10][L - 1]),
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

const hv = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };   // детерминированный «шум»

// круглая башня: объёмный градиент (свет с северо-запада), кладка кольцом, зубцы с внутренней тенью,
// многослойная тень вправо-вниз (+5 px), дощатый помост с зазорами, гвоздями, люком и лестницей
function tower(c, x, y, r, base, stone) {
  for (const [d, a] of [[5, 0.13], [3.6, 0.17], [2.2, 0.2]]) {
    c.beginPath(); c.arc(x + d, y + d, r, 0, Math.PI * 2); c.fillStyle = `rgba(0,0,0,${a})`; c.fill();
  }
  const lit = stone ? '#b8b2a6' : shadeHex(base, 0.3), drk = stone ? '#59544b' : shadeHex(base, -0.45);
  const nM = Math.max(9, Math.round(r * 1.25));
  for (let i = 0; i < nM; i++) {                                   // зубцы (камень) или торцы брёвен (дерево)
    const a = i / nM * Math.PI * 2, nw = Math.cos(a) + Math.sin(a) < 0;
    c.save(); c.translate(x + Math.cos(a) * r * 0.97, y + Math.sin(a) * r * 0.97); c.rotate(a);
    if (stone) {
      const sw = r * 0.3, sh = Math.max(1.7, r * 0.2);
      c.fillStyle = nw ? lit : drk; c.fillRect(-sh * 0.5, -sw / 2, sh, sw);
      c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(-sh * 0.5 - 0.7, -sw / 2, 0.7, sw);      // тень на внутренней стороне зубца
      c.strokeStyle = OUT; c.lineWidth = 0.25; c.strokeRect(-sh * 0.5, -sw / 2, sh, sw);
    } else { c.beginPath(); c.arc(0, 0, Math.max(0.9, r * 0.1), 0, Math.PI * 2); c.fillStyle = nw ? lit : base; c.fill(); ol(c, 0.25); }
    c.restore();
  }
  const g = c.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r * 1.05);
  g.addColorStop(0, lit); g.addColorStop(0.55, base); g.addColorStop(1, drk);
  c.beginPath(); c.arc(x, y, r * 0.92, 0, Math.PI * 2); c.fillStyle = g; c.fill(); ol(c, 1);
  // тёсаные блоки в кольце между зубцами и помостом
  c.save(); c.beginPath(); c.arc(x, y, r * 0.92, 0, Math.PI * 2); c.arc(x, y, r * 0.62, 0, Math.PI * 2, true); c.clip();
  for (let k = 0; k < 3; k++) {
    const r0 = r * (0.62 + 0.1 * k), r1 = r0 + r * 0.1, nb = Math.max(8, Math.round(r1 * 2.3));
    for (let i = 0; i < nb; i++) {
      const a0 = (i + (k % 2) * 0.5) / nb * Math.PI * 2, a1 = a0 + Math.PI * 2 / nb, tn = hv(i + k * 31, r);
      c.beginPath(); c.arc(x, y, r1, a0, a1); c.arc(x, y, r0, a1, a0, true); c.closePath();
      c.fillStyle = tn > 0.6 ? 'rgba(255,250,235,0.12)' : tn < 0.25 ? 'rgba(0,0,0,0.14)' : 'rgba(0,0,0,0)'; c.fill();
      c.strokeStyle = 'rgba(30,28,24,0.42)'; c.lineWidth = 0.2; c.stroke();
    }
  }
  c.restore();
  // помост: доски с зазорами, стыки, гвозди по краю, люк и лестница
  const dr = r * 0.62;
  c.save(); c.beginPath(); c.arc(x, y, dr, 0, Math.PI * 2); c.clip();
  c.fillStyle = PLANK; c.fillRect(x - dr, y - dr, dr * 2, dr * 2);
  for (let k = -dr, i = 0; k < dr; k += 1.7, i++) {
    c.fillStyle = hv(i, x) > 0.5 ? WOOD_DECK : '#7a563a'; c.fillRect(x - dr, y + k + 0.18, dr * 2, 1.34);
    c.fillStyle = 'rgba(255,230,190,0.14)'; c.fillRect(x - dr, y + k + 0.2, dr * 2, 0.3);
    c.fillStyle = PLANK; c.fillRect(x - dr + hv(i, y) * dr * 2, y + k + 0.18, 0.25, 1.34);
  }
  const hs = Math.max(2.2, dr * 0.5), hx = x + dr * 0.12, hy = y - dr * 0.28;
  c.fillStyle = '#4e351f'; c.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
  c.strokeStyle = PLANK; c.lineWidth = 0.25;
  c.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
  c.beginPath(); c.moveTo(hx - hs / 2, hy - hs / 2); c.lineTo(hx + hs / 2, hy + hs / 2); c.moveTo(hx + hs / 2, hy - hs / 2); c.lineTo(hx - hs / 2, hy + hs / 2); c.stroke();
  c.beginPath(); c.arc(hx, hy, 0.4, 0, Math.PI * 2); c.strokeStyle = '#b9c0c6'; c.lineWidth = 0.2; c.stroke();
  const lx = hx - hs / 2 - 1.6, ly = hy - hs / 2;                 // лестница, лежащая у люка
  c.strokeStyle = '#3a2716'; c.lineWidth = 0.3;
  c.beginPath(); c.moveTo(lx - 0.5, ly); c.lineTo(lx - 0.5, ly + hs + 1.2); c.moveTo(lx + 0.5, ly); c.lineTo(lx + 0.5, ly + hs + 1.2); c.stroke();
  for (let q = ly + 0.5; q < ly + hs + 1; q += 0.9) { c.beginPath(); c.moveTo(lx - 0.5, q); c.lineTo(lx + 0.5, q); c.stroke(); }
  c.beginPath(); c.arc(x, y, dr, 0, Math.PI * 2); c.lineWidth = 2.4; c.strokeStyle = 'rgba(0,0,0,0.28)'; c.stroke();   // тень от зубцов
  c.fillStyle = '#9ea4ab';
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.beginPath(); c.arc(x + Math.cos(a) * dr * 0.86, y + Math.sin(a) * dr * 0.86, 0.26, 0, Math.PI * 2); c.fill(); }
  c.restore();
  c.beginPath(); c.arc(x, y, dr, 0, Math.PI * 2); ol(c, 0.5);
}

// золотой конический шпиль: клинья со светотенью, блик, навершие
function goldSpire(c, x, y, rs) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, m = (a0 + a1) / 2, k = -(Math.cos(m) + Math.sin(m)) / Math.SQRT2;   // k>0 — освещённый клин (северо-запад)
    c.beginPath(); c.moveTo(x, y); c.arc(x, y, rs, a0, a1); c.closePath();
    c.fillStyle = shadeHex(GOLD, k > 0 ? 0.25 * k + (i % 2 ? 0 : 0.06) : 0.45 * k - (i % 2 ? 0.08 : 0)); c.fill();
    c.strokeStyle = 'rgba(70,45,5,0.55)'; c.lineWidth = 0.25; c.stroke();
  }
  c.beginPath(); c.arc(x, y, rs, 0, Math.PI * 2); ol(c, 0.5);
  circ(c, x, y, rs * 0.16, '#f6e29a', 0.25);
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

const roofCols = base => base === ROOF_T ? [ROOF_L, ROOF_D] : [shadeHex(base, 0.15), shadeHex(base, -0.25)];

// черепичная крыша: два ската, ряды чешуйчатой черепицы с разбросом оттенка, конёк
function tileRoof(c, x, y, w, h, base) {
  const long = w >= h, [lit, dark] = roofCols(base), rows = 5;
  for (let s = 0; s < 2; s++) {
    const col = s ? dark : lit;
    const ax = long ? x : (s ? x + w / 2 : x), ay = long ? (s ? y + h / 2 : y) : y;
    const sw = long ? w : w / 2, sh = long ? h / 2 : h;
    c.save(); c.beginPath(); c.rect(ax, ay, sw, sh); c.clip();
    c.fillStyle = col; c.fillRect(ax, ay, sw, sh);
    const tw = 1.8, th = (long ? sh : sw) / rows;
    for (let k = 0; k < rows; k++) {
      const p0 = (long ? ay : ax) + k * th, q0 = (long ? ax : ay) + (k % 2) * tw / 2 - tw / 2, qn = long ? sw : sh;
      for (let q = q0; q < q0 + qn + tw; q += tw) {
        const t = hv(q * 3.1 + x, k + s * 7 + y);
        c.beginPath();
        if (long) c.arc(q + tw / 2, p0, tw / 2, 0, Math.PI); else c.arc(p0, q + tw / 2, tw / 2, -Math.PI / 2, Math.PI / 2);
        c.fillStyle = t > 0.72 ? shadeHex(base, s ? -0.1 : 0.22) : t < 0.2 ? shadeHex(base, -0.3) : col; c.fill();
        c.strokeStyle = 'rgba(60,20,10,0.6)'; c.lineWidth = 0.22; c.stroke();
      }
    }
    c.restore();
  }
  c.beginPath();
  if (long) { c.moveTo(x + 0.5, y + h / 2); c.lineTo(x + w - 0.5, y + h / 2); } else { c.moveTo(x + w / 2, y + 0.5); c.lineTo(x + w / 2, y + h - 0.5); }
  c.lineCap = 'round'; c.lineWidth = 1.1; c.strokeStyle = RIDGE; c.stroke();
  c.beginPath();
  if (long) { c.moveTo(x + 0.5, y + h / 2 + 0.7); c.lineTo(x + w - 0.5, y + h / 2 + 0.7); } else { c.moveTo(x + w / 2 + 0.7, y + 0.5); c.lineTo(x + w / 2 + 0.7, y + h - 0.5); }
  c.lineWidth = 0.35; c.strokeStyle = 'rgba(40,12,6,0.45)'; c.stroke(); c.lineCap = 'butt';
  c.beginPath(); c.rect(x, y, w, h); ol(c, 0.6);
}

// фасад: штукатурка, фахверк с перекрестиями, окна со ставнями, дверь
function facade(c, x, y, w, hh) {
  const g = c.createLinearGradient(x, y, x, y + hh); g.addColorStop(0, WALLH); g.addColorStop(1, WALLH2);
  c.beginPath(); c.rect(x, y, w, hh); c.fillStyle = g; c.fill(); ol(c, 0.6);
  const n = Math.max(2, Math.round(w / 4.2)), pw = w / n;
  c.strokeStyle = BEAM; c.lineWidth = 0.4;
  for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(x + i * pw, y); c.lineTo(x + i * pw, y + hh); c.stroke(); }
  c.beginPath(); c.moveTo(x, y + hh * 0.5); c.lineTo(x + w, y + hh * 0.5); c.stroke();
  c.lineWidth = 0.22;
  for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(x + i * pw, y); c.lineTo(x + (i + 1) * pw, y + hh * 0.5); c.moveTo(x + (i + 1) * pw, y); c.lineTo(x + i * pw, y + hh * 0.5); c.stroke(); }
  const door = Math.floor(n / 2);
  for (let i = 0; i < n; i++) {
    const cx = x + (i + 0.5) * pw, wy = y + hh * 0.58;
    if (i === door) { rect(c, cx - 0.9, y + hh * 0.4, 1.8, hh * 0.6, '#4a2f1a', 0.3); continue; }
    rect(c, cx - 0.7, wy, 1.4, 1.1, '#2b3947', 0.25);
    c.fillStyle = hv(i, y + x) > 0.5 ? '#2f5d50' : '#6b3a22';
    c.fillRect(cx - 1.6, wy, 0.8, 1.1); c.fillRect(cx + 0.8, wy, 0.8, 1.1);
  }
}

// каменный дымоход с кирпичной кладкой и дымком
function chimney(c, x, y, smoke) {
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x + 0.8, y + 0.9, 2.4, 2.8);
  rect(c, x, y, 2.4, 2.6, '#8a867d', 0.4);
  c.strokeStyle = 'rgba(30,28,24,0.6)'; c.lineWidth = 0.14;
  for (const k of [0.85, 1.7]) { c.beginPath(); c.moveTo(x, y + k); c.lineTo(x + 2.4, y + k); c.stroke(); }
  c.beginPath(); c.moveTo(x + 0.8, y); c.lineTo(x + 0.8, y + 0.85); c.moveTo(x + 1.6, y + 0.85); c.lineTo(x + 1.6, y + 1.7); c.moveTo(x + 0.8, y + 1.7); c.lineTo(x + 0.8, y + 2.6); c.stroke();
  rect(c, x - 0.3, y - 0.5, 3, 0.8, '#5a564e', 0.3);
  if (smoke) for (const [dx, dy, rr, a] of [[1.8, -1.6, 0.9, 0.34], [2.9, -3.3, 1.3, 0.26], [4.5, -5.2, 1.7, 0.18]]) {
    c.beginPath(); c.arc(x + dx, y + dy, rr, 0, Math.PI * 2); c.fillStyle = `rgba(228,228,232,${a})`; c.fill();
  }
}

// шатровая крыша башенки: четыре грани со светотенью и рядами черепицы
function hipRoof(c, x, y, s, base) {
  const [lit, dark] = roofCols(base), cx = x + s / 2, cy = y + s / 2;
  const faces = [[[x, y], [x + s, y], lit], [[x, y], [x, y + s], base], [[x + s, y], [x + s, y + s], dark], [[x, y + s], [x + s, y + s], shadeHex(base, -0.4)]];
  for (const [p, q, col] of faces) {
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.lineTo(cx, cy); c.closePath(); c.fillStyle = col; c.fill();
    c.strokeStyle = 'rgba(60,20,10,0.5)'; c.lineWidth = 0.2;
    for (const f of [0.35, 0.65]) { c.beginPath(); c.moveTo(p[0] + (cx - p[0]) * f, p[1] + (cy - p[1]) * f); c.lineTo(q[0] + (cx - q[0]) * f, q[1] + (cy - q[1]) * f); c.stroke(); }
  }
  c.strokeStyle = RIDGE; c.lineWidth = 0.5;
  for (const [px, py] of [[x, y], [x + s, y], [x, y + s], [x + s, y + s]]) { c.beginPath(); c.moveTo(px, py); c.lineTo(cx, cy); c.stroke(); }
  c.beginPath(); c.rect(x, y, s, s); ol(c, 0.6);
  circ(c, cx, cy, 0.6, GOLD, 0.2);
}

// круглая башенка с коническим кровом
function roundRoof(c, cx, cy, rr, base) {
  const [lit, dark] = roofCols(base), n = 10;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, m = (a0 + a1) / 2, k = -(Math.cos(m) + Math.sin(m)) / Math.SQRT2;
    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, rr, a0, a1); c.closePath();
    c.fillStyle = k > 0.2 ? lit : k < -0.3 ? dark : base; c.fill();
    c.strokeStyle = 'rgba(60,20,10,0.5)'; c.lineWidth = 0.2; c.stroke();
  }
  for (const f of [0.4, 0.7]) { c.beginPath(); c.arc(cx, cy, rr * f, 0, Math.PI * 2); c.strokeStyle = 'rgba(60,20,10,0.4)'; c.lineWidth = 0.2; c.stroke(); }
  c.beginPath(); c.arc(cx, cy, rr, 0, Math.PI * 2); ol(c, 0.6);
  circ(c, cx, cy, 0.55, GOLD, 0.2);
}

// дом: фасад с фахверком, свес крыши с тенью, чешуйчатая черепица, дымоход, Г-образное крыло или башенка (квадратная / круглая)
// o = { tower: 0|1|2, wing: 0|1|2, smoke }
function bigHouse(c, x, y, w, h, roof, r, o) {
  const face = 3.5, tw = o.tower ? 10 : 0, bw = w - tw;
  const wing = !o.tower && o.wing, ww = 9, wl = 11, wx = o.wing === 2 ? x : x + bw - ww;
  shadowRect(c, x, y, bw, h + face, 2.5, 2.8, 0.42);
  if (wing) shadowRect(c, wx, y + h - 1, ww, wl + face + 1, 2.5, 2.8, 0.42);
  facade(c, x, y + h, bw, face);
  c.fillStyle = 'rgba(25,18,12,0.4)'; c.fillRect(x, y + h, bw, 1.2);                 // тень от свеса крыши на стене
  tileRoof(c, x, y, bw, h, roof);
  if (wing) {
    facade(c, wx, y + h + wl, ww, face);
    c.fillStyle = 'rgba(25,18,12,0.4)'; c.fillRect(wx, y + h + wl, ww, 1.2);
    tileRoof(c, wx, y + h - 1, ww, wl + 1, roof);
  }
  chimney(c, x + (o.wing === 2 && wing ? bw * 0.5 : bw * 0.7), y + 1, o.smoke);
  if (o.tower === 1) {
    const tx = x + bw;
    masonry(c, tx, y + h, tw, face, r, [KEEP, KEEP_D]); c.beginPath(); c.rect(tx, y + h, tw, face); ol(c, 0.6);
    rect(c, tx + tw / 2 - 0.4, y + h + 0.5, 0.8, 2, ARROW, 0.15);
    shadowRect(c, tx, y + h - tw, tw, tw, 1.8, 2, 0.35);
    hipRoof(c, tx, y + h - tw, tw, ROOF_T);
  } else if (o.tower === 2) {
    const tx = x + bw, cx = tx + tw / 2, cy = y + h - tw / 2;
    masonry(c, tx, y + h, tw, face, r, [KEEP, KEEP_D]); c.beginPath(); c.rect(tx, y + h, tw, face); ol(c, 0.6);
    rect(c, cx - 0.4, y + h + 0.5, 0.8, 2, ARROW, 0.15);
    c.beginPath(); c.arc(cx + 1.6, cy + 1.9, tw / 2, 0, Math.PI * 2); c.fillStyle = 'rgba(20,24,14,0.35)'; c.fill();
    roundRoof(c, cx, cy, tw / 2, ROOF_T);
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

const TEAL = ['#2f6b66', '#2c5a7a'];                // «богатые» дома Ур. 4+: зелёно-синяя черепица
const PROD = [[-50, -48], [50, -48], [-50, 44], [50, 44]];

// зарезервированные места: улицы, кольцо, площадь, замок, производственные постройки
function reserved(F) {
  const prod = F.prod ? PROD : [];
  return (x, y, w, h) => Math.abs(x) < 4 + w / 2 || Math.abs(y) < 4 + h / 2 ||
    (Math.abs(x) < 34 && Math.abs(y) < 30) || (Math.abs(x) < 29 && y > 22 && y < 82) ||
    Math.abs(Math.hypot(x, y) - 44) < 5 + Math.max(w, h) / 2 ||
    prod.some(([px, py]) => Math.abs(x - px) < 13 + w / 2 && Math.abs(y - py) < 11 + h / 2);
}

// кварталы: крупные дома (в т.ч. Г-образные и с башенками); все углы каждого дома ближе HOUSE_R (пристенная улица 10 м)
function quarters(c, r, F, busy) {
  const houses = [];
  for (let tries = 0; houses.length < F.houses && tries < 3600; tries++) {
    const a = r() * Math.PI * 2, d = 40 + r() * 36;
    const k = Math.floor(r() * 3);
    const w = [18, 22, 16][k], h = [12, 13, 14][k];
    const tower = w >= 18 && r() < 0.45 ? (r() < 0.5 ? 1 : 2) : 0;
    const wing = !tower && r() < 0.4 ? (r() < 0.5 ? 1 : 2) : 0;
    const fh = h + 3.5 + (wing ? 11 : 0);
    const x = Math.cos(a) * d - w / 2, y = Math.sin(a) * d - fh / 2;
    const corners = [[x, y], [x + w, y], [x, y + fh], [x + w, y + fh]];
    if (corners.some(([px, py]) => Math.hypot(px, py) > HOUSE_R)) continue;
    if (busy(x + w / 2, y + fh / 2, w, fh)) continue;
    if (houses.some(o => x < o.x + o.w + 3 && x + w > o.x - 3 && y < o.y + o.fh + 3 && y + fh > o.y - 3)) continue;
    const n = houses.length, rich = F.rich && n >= 10;
    houses.push({ x, y, w, h, fh, roof: rich ? TEAL[n % 2] : ROOFS[Math.floor(r() * ROOFS.length)], tower, wing, smoke: r() < 0.5 });
  }
  for (const b of houses) bigHouse(c, b.x, b.y, b.w, b.h, b.roof, r, b);
  return houses;
}

// садовое дерево: тень, тёмные кроны, светлые блики
function gardenTree(c, x, y, rad) {
  c.beginPath(); c.ellipse(x + rad * 0.55, y + rad * 0.65, rad * 1.05, rad * 0.85, 0, 0, Math.PI * 2); c.fillStyle = 'rgba(15,20,10,0.38)'; c.fill();
  for (const [bx, by, k] of [[0, 0, 1], [-0.5, -0.2, 0.68], [0.5, -0.15, 0.7], [0.05, 0.5, 0.68], [-0.3, 0.4, 0.55]]) circ(c, x + bx * rad, y + by * rad, rad * k, '#2f4720', 0.4);
  for (const [bx, by, k] of [[-0.3, -0.35, 0.5], [0.3, -0.3, 0.38], [-0.45, 0.05, 0.3], [0.05, 0.1, 0.3]]) { c.beginPath(); c.arc(x + bx * rad, y + by * rad, rad * k, 0, Math.PI * 2); c.fillStyle = k > 0.4 ? '#476630' : '#3b5a28'; c.fill(); }
  c.fillStyle = 'rgba(160,190,100,0.35)'; c.beginPath(); c.arc(x - rad * 0.4, y - rad * 0.45, rad * 0.18, 0, Math.PI * 2); c.fill();
}

// дворы: сады, кусты, каменные ограды, дровницы, бочки, повозки между домами
function yards(c, r, houses, busy, F) {
  const occ = houses.map(b => [b.x - 1.5, b.y - 1.5, b.w + 3, b.fh + 3]);
  const free = (x, y, w, h) => {
    if ([[x, y], [x + w, y], [x, y + h], [x + w, y + h]].some(([px, py]) => Math.hypot(px, py) > HOUSE_R + 3)) return false;
    if (busy(x + w / 2, y + h / 2, w, h)) return false;
    return !occ.some(o => x < o[0] + o[2] && x + w > o[0] && y < o[1] + o[3] && y + h > o[1]);
  };
  const put = (w, h, draw, tries = 90) => {
    for (let t = 0; t < tries; t++) {
      const a = r() * Math.PI * 2, d = 18 + r() * 60, x = Math.cos(a) * d - w / 2, y = Math.sin(a) * d - h / 2;
      if (free(x, y, w, h)) { occ.push([x, y, w, h]); draw(x, y); return true; }
    }
    return false;
  };
  const m = F.city ? 0.55 : 1, n = v => Math.round(v * m);
  const fence = (x, y, w, h) => {
    c.fillStyle = 'rgba(20,24,14,0.3)'; c.fillRect(x + 0.6, y + 0.7, w, h);
    rect(c, x, y, w, h, '#8b867a', 0.35);
    c.strokeStyle = 'rgba(30,28,24,0.55)'; c.lineWidth = 0.14;
    if (w > h) for (let t = 1.6; t < w; t += 1.6) { c.beginPath(); c.moveTo(x + t, y); c.lineTo(x + t, y + h); c.stroke(); }
    else for (let t = 1.6; t < h; t += 1.6) { c.beginPath(); c.moveTo(x, y + t); c.lineTo(x + w, y + t); c.stroke(); }
  };
  for (let i = 0; i < n(5); i++) put(11, 1.3, (x, y) => fence(x, y, 11, 1.3));
  for (let i = 0; i < n(3); i++) put(1.3, 8, (x, y) => fence(x, y, 1.3, 8));
  for (let i = 0; i < n(4); i++) put(6, 3.4, (x, y) => {                       // дровница: торцы поленьев
    c.fillStyle = 'rgba(20,24,14,0.32)'; c.fillRect(x + 0.7, y + 0.8, 6, 3.4);
    rect(c, x, y, 6, 3.4, '#3c2a1a', 0.35);
    for (let row = 0; row < 2; row++) for (let q = 0; q < 4; q++) { circ(c, x + 0.85 + q * 1.45, y + 0.9 + row * 1.55, 0.7, '#c99a5e', 0.18); circ(c, x + 0.85 + q * 1.45, y + 0.9 + row * 1.55, 0.3, '#8a5a32', 0.1); }
  });
  for (let i = 0; i < n(5); i++) put(5, 4.4, (x, y) => {                       // стопка бочек
    c.fillStyle = 'rgba(20,24,14,0.3)'; c.beginPath(); c.ellipse(x + 3, y + 3.4, 3.2, 1.8, 0, 0, Math.PI * 2); c.fill();
    for (const [bx, by] of [[1.3, 3.0], [3.7, 3.0], [2.5, 1.3]]) { circ(c, x + bx, y + by, 1.25, '#6a4a2c', 0.35); c.beginPath(); c.arc(x + bx, y + by, 0.8, 0, Math.PI * 2); c.strokeStyle = '#2a1c10'; c.lineWidth = 0.18; c.stroke(); circ(c, x + bx, y + by, 0.2, '#2a1c10', 0.1); }
  });
  for (let i = 0; i < n(3); i++) put(11, 5.5, (x, y) => cart(c, x + 0.5, y + 0.8));
  for (let i = 0; i < n(16); i++) put(5, 5, (x, y) => bush(c, x + 2.5, y + 2.5, 1.4 + r() * 0.9));
  for (let i = 0; i < n(15); i++) put(10, 10, (x, y) => gardenTree(c, x + 5, y + 5, 3.6 + r() * 1.6));
}

// клубы дыма
function smokePuffs(c, x, y) {
  for (const [dx, dy, rr, a] of [[1.2, -1.6, 1, 0.38], [2.4, -3.4, 1.4, 0.28], [4, -5.4, 1.9, 0.2], [6, -7.4, 2.3, 0.12]]) {
    c.beginPath(); c.arc(x + dx, y + dy, rr, 0, Math.PI * 2); c.fillStyle = `rgba(215,215,222,${a})`; c.fill();
  }
}

// кузница: круглая каменная печь с горном и ореолом, кирпичная труба, навес, наковальня, уголь и слитки
function forge(c, r) {
  const x = -58, y = -55, fx = x + 5.5, fy = y + 7;
  c.fillStyle = 'rgba(30,26,20,0.55)'; c.beginPath(); c.ellipse(x + 8, y + 7.5, 10.5, 8.2, 0, 0, Math.PI * 2); c.fill();
  const halo = c.createRadialGradient(fx, fy, 0, fx, fy, 11); halo.addColorStop(0, 'rgba(255,106,43,0.5)'); halo.addColorStop(1, 'rgba(255,106,43,0)');
  c.fillStyle = halo; c.beginPath(); c.arc(fx, fy, 11, 0, Math.PI * 2); c.fill();
  // навес справа: стойки и дощатая кровля
  const ax = x + 10, ay = y + 1, aw = 7, ah = 6;
  shadowRect(c, ax, ay, aw, ah, 2, 2.4, 0.4);
  rect(c, ax, ay, aw, ah, '#5a3d27', 0.5);
  c.fillStyle = '#7a5535'; c.fillRect(ax, ay, aw, ah / 2);
  c.strokeStyle = PLANK; c.lineWidth = 0.22;
  for (let q = 1; q < aw; q += 1.4) { c.beginPath(); c.moveTo(ax + q, ay); c.lineTo(ax + q, ay + ah); c.stroke(); }
  c.beginPath(); c.moveTo(ax, ay + ah / 2); c.lineTo(ax + aw, ay + ah / 2); c.lineWidth = 0.7; c.strokeStyle = '#3d291a'; c.stroke();
  for (const [px, py] of [[ax + 0.3, ay + ah], [ax + aw - 0.3, ay + ah]]) circ(c, px, py, 0.5, WOOD_D, 0.2);
  // печь
  for (const [d, a] of [[3.6, 0.2], [2.4, 0.24]]) { c.beginPath(); c.arc(fx + d, fy + d, 4.4, 0, Math.PI * 2); c.fillStyle = `rgba(0,0,0,${a})`; c.fill(); }
  const g = c.createRadialGradient(fx - 1.6, fy - 1.6, 0.4, fx, fy, 4.8); g.addColorStop(0, '#b8b2a6'); g.addColorStop(0.6, '#7d786e'); g.addColorStop(1, '#4a463e');
  c.beginPath(); c.arc(fx, fy, 4.4, 0, Math.PI * 2); c.fillStyle = g; c.fill(); ol(c, 0.7);
  c.strokeStyle = 'rgba(25,22,18,0.55)'; c.lineWidth = 0.18;
  for (const rr of [3.2, 3.9]) { c.beginPath(); c.arc(fx, fy, rr, 0, Math.PI * 2); c.stroke(); }
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; c.beginPath(); c.moveTo(fx + Math.cos(a) * 2.6, fy + Math.sin(a) * 2.6); c.lineTo(fx + Math.cos(a) * 4.3, fy + Math.sin(a) * 4.3); c.stroke(); }
  const gl = c.createRadialGradient(fx, fy, 0, fx, fy, 2.4); gl.addColorStop(0, '#ffe9a8'); gl.addColorStop(0.4, '#ff6a2b'); gl.addColorStop(1, '#6a1e0c');
  c.beginPath(); c.arc(fx, fy, 2.4, 0, Math.PI * 2); c.fillStyle = gl; c.fill(); ol(c, 0.4);
  c.fillStyle = '#ffd27a'; for (const [sx, sy] of [[-3, -4.6], [4.2, -2.6], [-4.8, 1.2], [2.6, 5]]) c.fillRect(fx + sx, fy + sy, 0.35, 0.35);
  // кирпичная труба
  const kx = fx + 1.6, ky = fy - 8.4;
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(kx + 1, ky + 1, 3.2, 3.6);
  rect(c, kx, ky, 3.2, 3.6, '#a0523a', 0.5);
  c.strokeStyle = 'rgba(40,16,10,0.6)'; c.lineWidth = 0.14;
  for (let q = 0.9; q < 3.6; q += 0.9) { c.beginPath(); c.moveTo(kx, ky + q); c.lineTo(kx + 3.2, ky + q); c.stroke(); }
  rect(c, kx - 0.3, ky - 0.5, 3.8, 0.9, '#5a564e', 0.3);
  smokePuffs(c, kx + 1.6, ky);
  // наковальня на пне, горка угля, слитки
  circ(c, x + 11.5, y + 10.5, 1.6, '#5a3d27', 0.4); circ(c, x + 11.5, y + 10.5, 0.7, '#7a5535', 0.1);
  c.beginPath(); c.moveTo(x + 9.4, y + 10); c.lineTo(x + 13.4, y + 9.6); c.lineTo(x + 14.6, y + 10.2); c.lineTo(x + 13.4, y + 10.9); c.lineTo(x + 10.2, y + 11.3); c.closePath();
  c.fillStyle = '#2b2d30'; c.fill(); ol(c, 0.35);
  c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x + 10, y + 9.8, 2.6, 0.3);
  for (let i = 0; i < 26; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 2.8; circ(c, x + 3.2 + Math.cos(a) * d, y + 13 + Math.sin(a) * d * 0.6, 0.35 + r() * 0.4, r() < 0.7 ? '#17181a' : '#2a2c30', 0.1); }
  for (let i = 0; i < 3; i++) for (let j = 0; j <= 2 - i; j++) rect(c, x + 14.2 + j * 1.5 + i * 0.75, y + 12.2 - i * 0.9, 1.4, 0.8, i % 2 ? '#a6b0ba' : '#8a949e', 0.2);
}

// ферма: фахверковый амбар с соломенной крышей, водяное колесо, снопы, грядки
function farm(c, r) {
  const x = 44, y = -56, w = 16, hr = 9, face = 3;
  shadowRect(c, x, y, w, hr + face, 2.5, 2.8, 0.42);
  // фасад: двойные ворота и перекрестия
  facade(c, x, y + hr, w, face);
  rect(c, x + w / 2 - 1.8, y + hr + 0.6, 3.6, face - 0.6, '#4a2f1a', 0.3);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.2; c.beginPath(); c.moveTo(x + w / 2, y + hr + 0.6); c.lineTo(x + w / 2, y + hr + face); c.stroke();
  c.fillStyle = 'rgba(25,18,12,0.4)'; c.fillRect(x, y + hr, w, 1.2);
  // соломенная крыша: пучки соломы, конёк из снопов, рваная кромка
  c.fillStyle = '#c4a65a'; c.fillRect(x, y, w, hr / 2);
  c.fillStyle = '#8f7539'; c.fillRect(x, y + hr / 2, w, hr / 2);
  c.save(); c.beginPath(); c.rect(x, y, w, hr); c.clip();
  for (let i = 0; i < 260; i++) {
    const px = x + hv(i, 1.7) * w, py = y + hv(i, 4.3) * hr, up = py < y + hr / 2;
    c.strokeStyle = hv(i, 9) > 0.5 ? (up ? '#d8bc6c' : '#a38a46') : (up ? '#a88b45' : '#6f5a2a'); c.lineWidth = 0.2;
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + (hv(i, 2) - 0.5) * 0.6, py + 1.3); c.stroke();
  }
  c.restore();
  c.strokeStyle = 'rgba(80,60,20,0.55)'; c.lineWidth = 0.25;
  for (const k of [hr * 0.25, hr * 0.75]) { c.beginPath(); c.moveTo(x, y + k); c.lineTo(x + w, y + k); c.stroke(); }
  for (let q = 0.8; q < w; q += 1.6) { c.beginPath(); c.ellipse(x + q, y + hr / 2, 0.85, 0.55, 0, 0, Math.PI * 2); c.fillStyle = hv(q, 3) > 0.5 ? '#9a8040' : '#b3954c'; c.fill(); }
  c.beginPath(); c.rect(x, y, w, hr); ol(c, 0.6);
  // водяное колесо справа и канал
  const wx = x + w + 2.4, wy = y + 4.6;
  c.fillStyle = '#3a6b7a'; c.fillRect(wx - 1, wy + 3.2, 5, 1.8); c.strokeStyle = OUT; c.lineWidth = 0.3; c.strokeRect(wx - 1, wy + 3.2, 5, 1.8);
  c.beginPath(); c.arc(wx + 0.6, wy + 0.7, 3.6, 0, Math.PI * 2); c.fillStyle = 'rgba(20,24,14,0.35)'; c.fill();
  circ(c, wx, wy, 3.4, '#6b4a24', 0.5); circ(c, wx, wy, 2.4, '#3d2a18', 0.3);
  c.strokeStyle = '#8a6030'; c.lineWidth = 0.35;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + Math.cos(a) * 3.3, wy + Math.sin(a) * 3.3); c.stroke(); circ(c, wx + Math.cos(a) * 3.3, wy + Math.sin(a) * 3.3, 0.5, '#8a6030', 0.15); }
  circ(c, wx, wy, 0.7, '#b9c0c6', 0.2);
  // золотые снопы
  for (const [sx, sy] of [[x + 1.5, y + hr + face + 2], [x + 4.2, y + hr + face + 2.6], [x + 12.5, y + hr + face + 2.2]]) {
    c.beginPath(); c.ellipse(sx, sy, 1, 1.7, 0.3, 0, Math.PI * 2); c.fillStyle = '#d9b44a'; c.fill(); ol(c, 0.3);
    c.fillStyle = '#9c4a2e'; c.fillRect(sx - 0.8, sy - 0.2, 1.6, 0.4);
    c.strokeStyle = '#f0d27a'; c.lineWidth = 0.15; c.beginPath(); c.moveTo(sx - 0.3, sy - 1.5); c.lineTo(sx - 0.2, sy + 1.4); c.moveTo(sx + 0.3, sy - 1.5); c.lineTo(sx + 0.3, sy + 1.4); c.stroke();
  }
  // грядки: рельефные борозды с зеленью
  for (let i = 0; i < 3; i++) {
    const bx = x - 11, by = y - 1 + i * 4.4;
    c.fillStyle = 'rgba(20,24,14,0.3)'; c.fillRect(bx + 0.6, by + 0.7, 8, 3);
    rect(c, bx, by, 8, 3, '#4a3320', 0.4);
    for (let q = 0; q < 8; q += 1) { c.fillStyle = '#2f4720'; c.fillRect(bx + q + 0.15, by + 0.3, 0.7, 2.4); c.fillStyle = (q + i) % 3 ? '#5e8a3a' : '#7bc043'; c.fillRect(bx + q + 0.3, by + 0.4, 0.4, 1.4); }
  }
}

// лесопилка: навес на столбах, козлы с брёвнами и пилой, опилки, штабель круглых брёвен с годовыми кольцами
function sawmill(c, r) {
  const x = -58, y = 39;
  for (let i = 0; i < 70; i++) { c.fillStyle = hv(i, 5) > 0.5 ? '#c9a06a' : '#a98458'; c.fillRect(x + 8 + hv(i, 2) * 14, y + 1 + hv(i, 8) * 14, 0.45, 0.35); }   // опилки
  const sx = x, sy = y, sw = 11, sh = 8;
  shadowRect(c, sx, sy, sw, sh, 2.2, 2.6, 0.4);
  rect(c, sx, sy, sw, sh, '#5a3d27', 0.6);
  c.fillStyle = '#7a5535'; c.fillRect(sx, sy, sw, sh / 2);
  c.strokeStyle = PLANK; c.lineWidth = 0.22;
  for (let q = 1.2; q < sw; q += 1.5) { c.beginPath(); c.moveTo(sx + q, sy); c.lineTo(sx + q, sy + sh); c.stroke(); }
  c.beginPath(); c.moveTo(sx, sy + sh / 2); c.lineTo(sx + sw, sy + sh / 2); c.lineWidth = 0.8; c.strokeStyle = '#3d291a'; c.stroke();
  for (const [px, py] of [[sx + 0.4, sy + sh + 0.2], [sx + sw - 0.4, sy + sh + 0.2], [sx + sw / 2, sy + sh + 0.2]]) circ(c, px, py, 0.55, WOOD_D, 0.25);
  // козлы и бревно под пилой
  const tx = x + 12.5, ty = y + 4;
  c.strokeStyle = '#3a2716'; c.lineWidth = 0.6;
  for (const px of [tx + 1.4, tx + 7.2]) { c.beginPath(); c.moveTo(px - 1, ty + 6); c.lineTo(px + 1, ty + 1.2); c.moveTo(px + 1, ty + 6); c.lineTo(px - 1, ty + 1.2); c.stroke(); }
  rect(c, tx, ty + 1.2, 8.6, 2.6, '#8a5a32', 0.4);
  c.strokeStyle = 'rgba(40,24,12,0.5)'; c.lineWidth = 0.15;
  for (let q = ty + 1.9; q < ty + 3.8; q += 0.7) { c.beginPath(); c.moveTo(tx, q); c.lineTo(tx + 8.6, q); c.stroke(); }
  circ(c, tx, ty + 2.5, 1.3, '#d9a966', 0.3); circ(c, tx, ty + 2.5, 0.8, '#8a5a32', 0.12); circ(c, tx, ty + 2.5, 0.3, '#6a3f20', 0.08);
  rect(c, tx + 3.6, ty - 1.2, 0.5, 6.4, '#b9c0c6', 0.25);                                     // полотно пилы
  for (let q = ty - 1; q < ty + 5; q += 0.55) { c.fillStyle = '#7d848b'; c.fillRect(tx + 4.1, q, 0.35, 0.25); }
  rect(c, tx + 3, ty - 1.8, 1.7, 0.7, '#5a3d27', 0.25);
  // штабель круглых брёвен с годовыми кольцами на торцах
  for (const [row, n, ox] of [[0, 5, 0], [1, 4, 1.4], [2, 3, 2.8], [3, 2, 4.2]]) for (let i = 0; i < n; i++) {
    const lx = x + 1.6 + ox + i * 2.8, ly = y + 15.6 - row * 2.3;
    c.beginPath(); c.arc(lx + 0.5, ly + 0.6, 1.5, 0, Math.PI * 2); c.fillStyle = 'rgba(20,24,14,0.3)'; c.fill();
    circ(c, lx, ly, 1.5, '#d9a966', 0.4);
    for (const rr of [1.05, 0.6]) { c.beginPath(); c.arc(lx, ly, rr, 0, Math.PI * 2); c.strokeStyle = '#8a5a32'; c.lineWidth = 0.16; c.stroke(); }
    circ(c, lx, ly, 0.2, '#6a3f20', 0.05);
  }
}

// склад: каменные стены под черепицей, мешки зерна и бочки
function storehouse(c, r) {
  const x = 43, y = 40, w = 14, h = 9;
  shadowRect(c, x, y, w, h + 3, 2.4, 2.7, 0.42);
  masonry(c, x, y + h, w, 3, r, [KEEP, KEEP_D]); c.beginPath(); c.rect(x, y + h, w, 3); ol(c, 0.6);
  rect(c, x + w / 2 - 1.3, y + h + 0.5, 2.6, 2.5, '#4a2f1a', 0.25);
  c.fillStyle = 'rgba(25,18,12,0.4)'; c.fillRect(x, y + h, w, 1.1);
  tileRoof(c, x, y, w, h, '#8a5f2e');
  chimney(c, x + 9.5, y + 1, false);
  for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(x + 2.5 + i * 2.6, y + h + 5, 1.3, 1, 0, 0, Math.PI * 2); c.fillStyle = '#c4a46a'; c.fill(); ol(c, 0.25); c.fillStyle = '#7a6238'; c.fillRect(x + 1.9 + i * 2.6, y + h + 4.5, 1.2, 0.25); }
  for (let i = 0; i < 3; i++) { circ(c, x + 10 + i * 2.6, y + h + 5, 1.15, '#7a4c26', 0.3); c.beginPath(); c.arc(x + 10 + i * 2.6, y + h + 5, 0.7, 0, Math.PI * 2); c.strokeStyle = '#2a1c10'; c.lineWidth = 0.16; c.stroke(); }
}

function forgeTown(c) {                                   // детальная кузница 34×26 м, вид сверху; центр (-44, -44)
  const x0 = -61, y0 = -57, T = Math.PI * 2;
  // навес: двускатная кровля на 4 столбах (справа), тень +3,+3
  const ax = x0 + 15, ay = y0 + 1, aw = 18, ah = 14;
  c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(ax + 3, ay + 3, aw, ah);
  // земля под навесом и тёплый отблеск перед топкой
  const fx = x0 + 9, fy = y0 + 13;
  const glow = c.createRadialGradient(fx, fy + 6, 0, fx, fy + 6, 12); glow.addColorStop(0, 'rgba(255,120,40,0.55)'); glow.addColorStop(1, 'rgba(255,120,40,0)');
  c.fillStyle = glow; c.beginPath(); c.arc(fx, fy + 6, 12, 0, T); c.fill();
  // каменная печь: восьмиугольник #6b665e, отдельные камни и швы #24221f
  c.fillStyle = 'rgba(0,0,0,0.38)'; c.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; c.lineTo(fx + 3 + Math.cos(a) * 9, fy + 3 + Math.sin(a) * 9); } c.closePath(); c.fill();
  c.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; c.lineTo(fx + Math.cos(a) * 9, fy + Math.sin(a) * 9); } c.closePath(); c.fillStyle = '#6b665e'; c.fill(); ol(c, 0.9);
  c.strokeStyle = '#24221f'; c.lineWidth = 0.35;
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; c.beginPath(); c.moveTo(fx + Math.cos(a) * 5.5, fy + Math.sin(a) * 5.5); c.lineTo(fx + Math.cos(a) * 9, fy + Math.sin(a) * 9); c.stroke(); }
  for (const rr of [5.5, 7.3]) { c.beginPath(); c.arc(fx, fy, rr, 0, T); c.stroke(); }
  // кирпичная дымовая труба
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(fx - 3 + 2, fy - 8 + 2, 6, 6);
  rect(c, fx - 3, fy - 8, 6, 6, '#8a4a34', 0.8);
  c.strokeStyle = '#4a2418'; c.lineWidth = 0.3; for (let q = 1; q < 6; q += 1.5) { c.beginPath(); c.moveTo(fx - 3, fy - 8 + q); c.lineTo(fx + 3, fy - 8 + q); c.stroke(); }
  rect(c, fx - 1.6, fy - 6.6, 3.2, 3.2, '#241b18', 0.5);
  // открытая топка с огнём #ff5e1a -> #ffbe3b
  const fg = c.createRadialGradient(fx, fy + 1.5, 0, fx, fy + 1.5, 4); fg.addColorStop(0, '#ffbe3b'); fg.addColorStop(1, '#ff5e1a');
  c.fillStyle = '#1a1210'; c.beginPath(); c.arc(fx, fy + 1.5, 4.2, 0, T); c.fill();
  c.fillStyle = fg; c.beginPath(); c.moveTo(fx - 3, fy + 3.5); c.quadraticCurveTo(fx - 3, fy, fx - 0.6, fy - 1.8); c.quadraticCurveTo(fx, fy + 0.4, fx + 1.4, fy - 0.8); c.quadraticCurveTo(fx + 3.2, fy + 0.6, fx + 3, fy + 3.5); c.closePath(); c.fill();
  // навес: доски, рёбра балок, столбы
  rect(c, ax, ay, aw, ah, '#69472b', 0.8);
  c.fillStyle = '#7b5636'; c.fillRect(ax, ay, aw, ah / 2);
  c.strokeStyle = '#3d291a'; c.lineWidth = 0.3; for (let q = 1.5; q < aw; q += 1.8) { c.beginPath(); c.moveTo(ax + q, ay); c.lineTo(ax + q, ay + ah); c.stroke(); }
  c.lineWidth = 0.9; c.beginPath(); c.moveTo(ax, ay + ah / 2); c.lineTo(ax + aw, ay + ah / 2); c.stroke();
  for (const [px, py] of [[ax + 0.6, ay + 0.6], [ax + aw - 0.6, ay + 0.6], [ax + 0.6, ay + ah - 0.6], [ax + aw - 0.6, ay + ah - 0.6]]) circ(c, px, py, 0.8, '#4a321c', 0.3);
  // колода + двурогая наковальня #4a5059, блик #b8c2cf
  const nx = x0 + 17, ny = y0 + 19;
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.arc(nx + 2, ny + 2, 3.6, 0, T); c.fill();
  circ(c, nx, ny, 3.6, '#5e3e24', 0.7); c.strokeStyle = '#3d291a'; c.lineWidth = 0.25; c.beginPath(); c.arc(nx, ny, 2.2, 0, T); c.stroke();
  c.beginPath(); c.moveTo(nx - 4.4, ny - 0.4); c.lineTo(nx - 2.2, ny - 1.6); c.lineTo(nx + 1.8, ny - 1.6); c.lineTo(nx + 4.4, ny - 0.2); c.lineTo(nx + 1.8, ny + 0.4); c.lineTo(nx + 1.4, ny + 1.6); c.lineTo(nx - 1.8, ny + 1.6); c.lineTo(nx - 2.2, ny + 0.4); c.closePath(); c.fillStyle = '#4a5059'; c.fill(); ol(c, 0.5);
  c.strokeStyle = '#b8c2cf'; c.lineWidth = 0.5; c.beginPath(); c.moveTo(nx - 2, ny - 1); c.lineTo(nx + 1.6, ny - 1); c.stroke();
  // кадка с водой #365f82
  const wx = x0 + 4, wy = y0 + 23;
  circ(c, wx, wy, 2.6, '#6b4a24', 0.6); circ(c, wx, wy, 1.9, '#365f82', 0.3);
  c.strokeStyle = '#8fb4d0'; c.lineWidth = 0.3; c.beginPath(); c.arc(wx - 0.4, wy - 0.4, 1, 3.6, 5.2); c.stroke();
  // куча угля #232426
  for (const [dx, dy, r] of [[0, 0, 1.6], [2, 0.8, 1.3], [-1.6, 1, 1.2], [0.8, 2, 1.2], [3.2, 2, 0.9]]) circ(c, x0 + 8 + dx, y0 + 5 + dy - 2.5 + 20 - 14, r, '#232426', 0.3);
  // штабель железных слитков
  for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) { const bx = x0 + 22 + j * 3.4 - i * 1.7, by = y0 + 21 + i * 1.6; rect(c, bx, by, 3, 1.4, '#9aa3ad', 0.3); c.fillStyle = '#e1e7ee'; c.fillRect(bx + 0.2, by + 0.2, 2.6, 0.4); }
  // оружейная стойка с мечами и щитами
  const rx = x0 + 26, ry = y0 + 4;
  rect(c, rx, ry + 15, 8, 1.4, '#4a321c', 0.4);
  for (let i = 0; i < 3; i++) { c.fillStyle = '#c3cad2'; c.fillRect(rx + 1 + i * 2.4, ry + 6, 0.8, 9.5); c.fillStyle = '#4a321c'; c.fillRect(rx + 0.2 + i * 2.4, ry + 14, 2.4, 0.8); }
  circ(c, rx + 6.4, ry + 3.4, 2.2, '#2d5594', 0.4); circ(c, rx + 6.4, ry + 3.4, 0.7, '#b8c2cf', 0.2);
}
function productionBuildings(c, r) { forgeTown(c); farm(c, r); sawmill(c, r); storehouse(c, r); }

// фонтан: восьмиугольная каменная чаша, вода, центральная колонна и струи (Ур. 4+)
function fountain(c, x, y) {
  for (const [d, a] of [[3.4, 0.2], [2.2, 0.24]]) { c.beginPath(); c.arc(x + d, y + d, 5.4, 0, Math.PI * 2); c.fillStyle = `rgba(0,0,0,${a})`; c.fill(); }
  c.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; c.lineTo(x + Math.cos(a) * 5.6, y + Math.sin(a) * 5.6); } c.closePath();
  c.fillStyle = '#a8a296'; c.fill(); ol(c, 0.7);
  c.beginPath(); for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + k * Math.PI / 4; c.lineTo(x + Math.cos(a) * 4.3, y + Math.sin(a) * 4.3); } c.closePath();
  c.fillStyle = '#6a6459'; c.fill(); ol(c, 0.4);
  const wg = c.createRadialGradient(x - 1, y - 1, 0.3, x, y, 3.8); wg.addColorStop(0, '#6fb2c8'); wg.addColorStop(1, '#2a5f78');
  c.beginPath(); c.arc(x, y, 3.6, 0, Math.PI * 2); c.fillStyle = wg; c.fill(); ol(c, 0.3);
  c.strokeStyle = 'rgba(220,240,250,0.55)'; c.lineWidth = 0.18;
  for (const rr of [2.4, 3.1]) { c.beginPath(); c.arc(x, y, rr, 0.4, 2.6); c.stroke(); }
  circ(c, x, y, 1.1, '#b8b2a6', 0.4); circ(c, x, y, 0.55, '#e8f6ff', 0.15);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4); c.strokeStyle = 'rgba(235,248,255,0.7)'; c.lineWidth = 0.22; c.stroke(); }
}

// парадная мозаика на главной площади (Ур. 5): кольца цветного камня и розетка
function mosaic(c, x, y) {
  const cols = ['#a89a78', '#6a7c8c', '#8b4a3a', '#c9b98a'];
  for (let ring = 0; ring < 3; ring++) {
    const r0 = 7 + ring * 2.2, r1 = r0 + 2.2, nb = 20 + ring * 6;
    for (let i = 0; i < nb; i++) {
      const a0 = i / nb * Math.PI * 2, a1 = (i + 1) / nb * Math.PI * 2;
      c.beginPath(); c.arc(x, y, r1, a0, a1); c.arc(x, y, r0, a1, a0, true); c.closePath();
      c.fillStyle = cols[(i + ring) % 4]; c.fill(); c.strokeStyle = 'rgba(40,34,26,0.6)'; c.lineWidth = 0.18; c.stroke();
    }
  }
  c.beginPath(); c.arc(x, y, 13.6, 0, Math.PI * 2); c.strokeStyle = GOLD; c.lineWidth = 0.5; c.stroke();
  c.beginPath(); c.arc(x, y, 6.9, 0, Math.PI * 2); c.strokeStyle = GOLD; c.lineWidth = 0.4; c.stroke();
  c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, rr = i % 2 ? 3.2 : 6.2; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath(); c.fillStyle = 'rgba(201,185,138,0.45)'; c.fill(); c.strokeStyle = 'rgba(40,34,26,0.6)'; c.lineWidth = 0.2; c.stroke();
}

// золочёный фонарь: столб, светящийся ореол и золотой огонь
function lantern(c, x, y) {
  const g = c.createRadialGradient(x, y, 0, x, y, 4.2); g.addColorStop(0, 'rgba(255,214,110,0.55)'); g.addColorStop(1, 'rgba(255,200,90,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 4.2, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(x + 0.5, y + 0.6, 0.9, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
  circ(c, x, y, 0.85, GOLD, 0.25); circ(c, x - 0.2, y - 0.2, 0.3, '#fff3c0', 0.05);
}

// южная площадь: колодец или фонтан, мозаика, палатки рынка, телеги, золочёные фонари
function southPlaza(c, F) {
  if (F.mosaic) mosaic(c, 0, 40);
  if (F.fountain) fountain(c, 0, 40);
  else {
    circ(c, 0, 40, 2.8, CIT_L, 0.6);
    circ(c, 0, 40, 5, '#7a372b', 0.9);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(a) * 2.3, 40 + Math.sin(a) * 2.3); c.lineTo(Math.cos(a) * 4.9, 40 + Math.sin(a) * 4.9); c.strokeStyle = 'rgba(30,12,8,0.5)'; c.lineWidth = 0.28; c.stroke(); }
    circ(c, 0, 40, 2.2, '#2a4a5a', 0.4);
  }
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
  if (F.lanterns) {
    for (const [lx, ly] of [[-8, 28], [8, 28], [-8, 76], [8, 76], [-24, 44], [24, 44], [-5.5, -30], [5.5, -30], [-5.5, -62], [5.5, -62], [-30, -5.5], [30, -5.5], [-62, 5.5], [62, 5.5], [-5.5, 12.5], [5.5, 12.5]]) lantern(c, lx, ly);
    for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; lantern(c, Math.cos(a) * 44, Math.sin(a) * 44); }
  }
}

// высокая башня-цитадель с золотым шпилем и королевским стягом (Ур. 5)
function citadel(c, color) {
  const x = 0, y = -2, r = 9;
  for (const [d, a] of [[14, 0.08], [11, 0.1], [8, 0.12], [5, 0.14]]) { c.beginPath(); c.arc(x + d, y + d, r, 0, Math.PI * 2); c.fillStyle = `rgba(0,0,0,${a})`; c.fill(); }
  tower(c, x, y, r, KEEP, true);
  goldSpire(c, x, y, r * 0.66);
  // стяг: древко от навершия и полотнище в цвете страны с золотой каймой и короной
  c.beginPath(); c.moveTo(x, y); c.lineTo(x + 6.2, y + 6.2); c.strokeStyle = '#3a2a14'; c.lineWidth = 0.5; c.stroke();
  c.beginPath(); c.moveTo(x + 2.2, y + 2.2); c.lineTo(x + 9.2, y + 2.8); c.lineTo(x + 8.4, y + 5.8); c.lineTo(x + 5.2, y + 5.2); c.closePath();
  c.fillStyle = color; c.fill(); c.strokeStyle = GOLD; c.lineWidth = 0.5; c.stroke(); ol(c, 0.2);
  c.fillStyle = GOLD; c.beginPath(); c.moveTo(x + 5.4, y + 4.8); c.lineTo(x + 5.8, y + 3.6); c.lineTo(x + 6.5, y + 4.4); c.lineTo(x + 7.2, y + 3.6); c.lineTo(x + 7.6, y + 4.9); c.closePath(); c.fill();
}

// слуховое окошко на сланцевой крыше
function dormer(c, x, y) {
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - 1.6, y - 0.6, 4.4, 3.2);
  rect(c, x - 2.2, y - 1.6, 4.4, 3.2, SLATE_LIT, 0.35);
  c.fillStyle = SLATE_DARK; c.fillRect(x, y - 1.6, 2.2, 3.2);
  c.fillStyle = '#c9d6e2'; c.fillRect(x - 0.8, y + 0.4, 1.6, 0.9);
  c.strokeStyle = '#4a5564'; c.lineWidth = 0.3; c.beginPath(); c.moveTo(x, y - 1.6); c.lineTo(x, y + 1.6); c.stroke();
}

// центральный замок 38×32 м: объёмная кладка со светотенью, зубцы, бойницы, арочные ворота,
// многоскатная сланцевая крыша со слуховыми окнами, знамёна, угловые башни; на Ур. 5 — башня-цитадель
function keep(c, color, r, F) {
  const KK = 84 / (38 * K);                                  // донжон 84×84 px
  c.save(); c.scale(KK, KK);
  for (const [d, a] of [[5.5, 0.14], [4, 0.17], [2.6, 0.2]]) shadowRect(c, -19, -16, 38, 32, d, d, a);
  masonry(c, -19, -16, 38, 32, r);
  const lg = c.createLinearGradient(-19, -16, 19, 16);
  lg.addColorStop(0, 'rgba(255,250,235,0.3)'); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(10,8,6,0.46)');
  c.fillStyle = lg; c.fillRect(-19, -16, 38, 32);
  c.beginPath(); c.rect(-19, -16, 38, 32); ol(c, 1.2);
  c.fillStyle = ARROW;
  for (let x = -14; x <= 14; x += 7) { c.fillRect(x - 0.3, -15.5, 0.6, 2.4); c.fillRect(x - 0.3, 13, 0.6, 2.4); }
  for (let y = -10; y <= 10; y += 7) { c.fillRect(-18.4, y - 1, 0.6, 2.4); c.fillRect(17.8, y - 1, 0.6, 2.4); }
  // зубцы по периметру с тенью на внутренней стороне
  for (let x = -18; x < 18; x += 4) { rect(c, x, -17.4, 2.2, 1.6, x < 0 ? KEEP_L : KEEP_D, 0.3); }
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-19, -15.8, 38, 0.8);
  for (let x = -18; x < 18; x += 4) { rect(c, x, 15.6, 2.2, 1.6, x < 0 ? KEEP_L : KEEP_D, 0.3); }
  // многоскатная сланцевая крыша: основной двускат, поперечные щипцы с севера и юга, слуховые окошки
  shadowRect(c, -13, -11, 26, 20, 2.4, 2.8, 0.38);
  const slate = (x, y, w, h, vertical) => {
    c.fillStyle = SLATE_LIT; c.fillRect(x, y, vertical ? w / 2 : w, vertical ? h : h / 2);
    c.fillStyle = SLATE_DARK; if (vertical) c.fillRect(x + w / 2, y, w / 2, h); else c.fillRect(x, y + h / 2, w, h / 2);
    c.strokeStyle = RIDGE_SL; c.lineWidth = 0.3;
    if (vertical) { for (let q = x + 1.6; q < x + w; q += 1.6) { c.beginPath(); c.moveTo(q, y); c.lineTo(q, y + h); c.stroke(); } for (let q = y + 1.8; q < y + h; q += 2.2) { c.beginPath(); c.moveTo(x, q); c.lineTo(x + w, q); c.globalAlpha = 0.5; c.stroke(); c.globalAlpha = 1; } }
    else { for (let q = y + 1.8; q < y + h; q += 2.2) { c.beginPath(); c.moveTo(x, q); c.lineTo(x + w, q); c.stroke(); } for (let q = x + 2.4; q < x + w; q += 3.2) { c.beginPath(); c.moveTo(q, y); c.lineTo(q, y + h); c.globalAlpha = 0.5; c.stroke(); c.globalAlpha = 1; } }
    c.beginPath(); c.rect(x, y, w, h); ol(c, 0.7);
  };
  slate(-13, -11, 26, 20, false);
  c.beginPath(); c.moveTo(-13, -1); c.lineTo(13, -1); c.lineCap = 'round'; c.lineWidth = 1.1; c.strokeStyle = '#4a5564'; c.stroke(); c.lineCap = 'butt';
  circ(c, -13, -1, 0.8, GOLD, 0.2); circ(c, 13, -1, 0.8, GOLD, 0.2);
  shadowRect(c, -6.5, -13.5, 13, 12.5, 1.6, 1.8, 0.35);
  slate(-6.5, -13.5, 13, 12.5, true);                                   // северный фронтон
  c.beginPath(); c.moveTo(0, -13.3); c.lineTo(0, -1); c.lineWidth = 1; c.strokeStyle = '#4a5564'; c.stroke();
  shadowRect(c, -5, 0, 10, 11.5, 1.6, 1.8, 0.35);
  slate(-5, 0, 10, 11.5, true);                                         // южный фронтон над входом
  c.beginPath(); c.moveTo(0, 0.2); c.lineTo(0, 11.3); c.lineWidth = 1; c.strokeStyle = '#4a5564'; c.stroke();
  dormer(c, -9.5, -6.5); dormer(c, 9.5, -6.5); dormer(c, -9.5, 5); dormer(c, 9.5, 5);
  // арочные дубовые ворота по центру южного фасада и знамёна по бокам входа
  c.fillStyle = '#2a1d10'; c.beginPath(); c.moveTo(-3.5, 16); c.lineTo(-3.5, 12.5); c.arc(0, 12.5, 3.5, Math.PI, 0); c.lineTo(3.5, 16); c.closePath(); c.fill(); ol(c, 0.5);
  c.fillStyle = OAK; c.fillRect(-3, 12.6, 2.8, 3.4); c.fillRect(0.2, 12.6, 2.8, 3.4);
  c.strokeStyle = WOOD_RIB; c.lineWidth = 0.2; c.beginPath(); c.moveTo(0, 12.6); c.lineTo(0, 16); c.stroke();
  if (F.banners) { banner(c, -7.6, 9, 9); banner(c, 6.2, 9, 9); }
  if (F.citadel) citadel(c, color);
  c.restore();
  const TR = 16 / K;                                          // угловые башни радиусом 16 px
  const corners = [[-19, -16], [19, -16], [-19, 16], [19, 16]];
  const pick = F.keepTowers === 2 ? [corners[0], corners[3]] : corners;
  for (const [tx, ty] of pick) { tower(c, tx * KK, ty * KK, TR, KEEP, true); if (F.flags) pennant(c, tx * KK, ty * KK, TR, color, 5 / K); }
}

// крепостная башня стены: камень или дерево; на Ур. 4+ стяг страны, на Ур. 5 золотой шпиль
function wallTower(c, x, y, base, stone, flag, gold) {
  tower(c, x, y, TOW * 0.9, base, stone);
  if (gold) goldSpire(c, x, y, TOW * 0.9 * 0.46);
  if (flag) {
    const a = Math.atan2(y, x), dx = Math.cos(a), dy = Math.sin(a);
    const px = x + dx * TOW * 0.95, py = y + dy * TOW * 0.95;
    c.beginPath(); c.moveTo(px - dy * 1.2, py + dx * 1.2); c.lineTo(px + dx * 4.5, py + dy * 4.5); c.lineTo(px + dy * 1.2, py - dx * 1.2); c.closePath();
    c.fillStyle = flag; c.fill(); ol(c, 0.3);
  }
}

// каменный барбакан (Ур. 4+): выступающее предмостное укрепление с двумя башнями, решёткой и жаровнями
function barbican(c, gy, F) {
  const rr = rnd(77), by0 = gy - 4.5, by1 = gy + 9.5;
  shadowRect(c, -12, by0, 24, by1 - by0, 4, 4, 0.3);
  masonry(c, -12, by0, 24, by1 - by0, rr, [KEEP_D, WALL, KEEP]);
  c.beginPath(); c.rect(-12, by0, 24, by1 - by0); ol(c, 0.9);
  c.fillStyle = COB; c.fillRect(-4.6, by0, 9.2, by1 - by0); c.strokeStyle = OUT; c.lineWidth = 0.4; c.strokeRect(-4.6, by0, 9.2, by1 - by0);   // проезд
  c.strokeStyle = 'rgba(40,34,26,0.5)'; c.lineWidth = 0.15;
  for (let y = by0 + 1.2; y < by1; y += 1.4) { c.beginPath(); c.moveTo(-4.6, y); c.lineTo(4.6, y); c.stroke(); }
  c.fillStyle = '#16181a'; c.fillRect(-4.6, by1 - 2.2, 9.2, 2.2);                                  // опускная решётка
  c.strokeStyle = '#6b7078'; c.lineWidth = 0.3;
  for (let x = -4; x <= 4; x += 1.3) { c.beginPath(); c.moveTo(x, by1 - 2.2); c.lineTo(x, by1); c.stroke(); }
  for (let x = -11; x < 11; x += 3.4) if (Math.abs(x + 1.1) > 6) rect(c, x, by1 - 1.4, 2, 1.4, WALL_HI, 0.25);
  for (const sx of [-12.5, 12.5]) tower(c, sx, gy + 5, 5.3, KEEP_D, true);
  brazier(c, -6.2, by1 - 3.2); brazier(c, 6.2, by1 - 3.2);
  if (F.flags) for (const sx of [-12.5, 12.5]) pennant(c, sx, gy + 5, 5.3, BLUE, 3.5);
}

// стена: лента, контрфорсы и бастионы, зубцы, башни, ворота
function cityWall(c, css, F) {
  if (!F.wall) return;
  const col = F.wallStone ? WALL : WOOD_D;
  for (let i = 0; i < 8; i++) wallLine(c, oct(i), oct((i + 1) % 8), WALL_T, col, F.wallStone);
  if (F.bastions) for (let k = 0; k < 8; k++) {                   // Ур. 5: наружные контрфорсы и бастионы с зубцами
    const a = k * Math.PI / 4;
    c.save(); c.translate(Math.cos(a) * APO, Math.sin(a) * APO); c.rotate(a);
    for (const s of [-1, 1]) for (const t of [11, 23]) { shadowRect(c, 3.6, s * t - 1.2, 3.6, 2.4, 1.2, 1.4, 0.35); rect(c, 3.6, s * t - 1.2, 3.6, 2.4, WALL, 0.5); c.fillStyle = WALL_HI; c.fillRect(3.6, s * t - 1.2, 3.6, 0.5); }
    if (k !== 2) {
      shadowRect(c, 0, -4.4, 8, 8.8, 2, 2.2, 0.38);
      rect(c, 0, -4.4, 8, 8.8, WALL, 0.7);
      c.fillStyle = WALL_HI; c.fillRect(0, -4.4, 8, 0.7); c.fillRect(0, -4.4, 0.7, 8.8);
      for (let q = -3; q <= 3; q += 3) rect(c, 7.4, q - 0.8, 1.6, 1.6, WALL_HI, 0.25);
    }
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
      c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(px - 1.3 - nx * 0.9, py - 1.3 - ny * 0.9, 0.6, 0.6);
    }
  }
  const wr = (APO - 5.5) / Math.cos(Math.PI / 8);                 // деревянный настил внутри стены
  c.beginPath(); octagon(c, wr); c.strokeStyle = WOOD; c.lineWidth = 1.8; c.stroke();
  c.beginPath(); octagon(c, wr); c.setLineDash([1.3, 1.3]); c.strokeStyle = WOOD_D; c.lineWidth = 0.6; c.stroke(); c.setLineDash([]);
  const idx = F.towers8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
  for (const i of idx) { const [x, y] = oct(i); wallTower(c, x, y, F.wallStone ? KEEP_D : WOOD, F.wallStone, F.flags ? css : BLUE, F.citadel); }
  // южные ворота: барбакан с двумя башнями, дубовые створки, жаровни, знамёна
  const gy = APO;
  if (F.barbican) barbican(c, gy, F);
  else if (F.gateStone) {
    rect(c, -10, gy - 4.5, 20, 9, WALL, 0.9);
    for (const sx of [-11, 11]) tower(c, sx, gy, 4.6, KEEP_D, true);
  } else {
    for (const sx of [-7, 7]) rect(c, sx - 1.2, gy - 4, 2.4, 8, WOOD_D, 0.5);
  }
  if (!F.barbican) {
    c.fillStyle = '#2a1d10'; c.fillRect(-5.2, gy - 3.4, 10.4, 6.8);
    rect(c, -5.2, gy - 3.4, 5, 6.8, OAK, 0.5); rect(c, 0.2, gy - 3.4, 5, 6.8, OAK, 0.5);
    c.strokeStyle = WOOD_RIB; c.lineWidth = 0.3;
    for (const x of [-2.6, 2.6]) { c.beginPath(); c.moveTo(x, gy - 3.4); c.lineTo(x, gy + 3.4); c.stroke(); }
    for (const y of [-1.5, 1.5]) { c.beginPath(); c.moveTo(-5.2, gy + y); c.lineTo(5.2, gy + y); c.stroke(); }
    if (F.gateStone) { c.fillStyle = WALL_HI; c.fillRect(-6, gy - 4.5, 12, 1.1); brazier(c, -8, gy - 5.6); brazier(c, 8, gy - 5.6); }
  }
  if (F.banners) { banner(c, -17, gy - 5, 9); banner(c, 17, gy - 5, 9); }
}

function build(css, lv, city) {
  const F = feats(lv, city);
  const cv = mkCanvas(CAPITAL_D * U);
  const c = cv.getContext('2d');
  c.scale(U * K, U * K); c.translate(R, R);
  const r = rnd(hashStr(css));                                    // один seed на страну: дома не переставляются при росте
  const busy = reserved(F);
  if (F.wall) groundOutside(c, r);
  groundInside(c, r);
  streets(c, r);
  const houses = quarters(c, r, F, busy);
  yards(c, rnd(hashStr(css) + 11), houses, busy, F);
  if (F.prod) productionBuildings(c, rnd(hashStr(css) + 5));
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
  drawAt(ctx, cam, x, y, spriteFor(color, lv, true), 120 / CAPITAL_D);   // город: диаметр 120 px
}
export const CAPITAL_RADIUS = R * K;

