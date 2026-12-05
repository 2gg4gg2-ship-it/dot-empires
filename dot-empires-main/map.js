import { makeWater, paintWater, strokeLine } from './water.js';
// Мир: местность (трава, лес, брёвна, пни) и сетка провинций. Владельцев здесь нет: их задаёт strategy.js.
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 2048;
export const WORLD_H = 2048;
export const MASK_SIZE = 2048;     // размер маски воды, px
export const TEX_SIZE = 3072;      // размер текстуры местности, px
export const GRID = 16;            // провинций по стороне: 16 x 16 = 256

const SP = WORLD_W / GRID;
const JIT = SP * 0.3;
const TREE_TRIES = 70;
const LOG_COUNT = 90;
const STUMP_COUNT = 45;

const clamp01 = v => Math.min(1, Math.max(0, v));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Сглаженный шум (value noise), 0..1
function makeNoise(rand) {
  const N = 256;
  const table = Float64Array.from({ length: N * N }, () => rand());
  const fade = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = fade(x - xi), v = fade(y - yi);
    const x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
    const a = table[y0 * N + x0], b = table[y0 * N + x1];
    const c = table[y1 * N + x0], d = table[y1 * N + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const TAU = Math.PI * 2;

// мягкое пятно: радиальный градиент от цвета к прозрачному
function blob(ctx, x, y, r, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function ell(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}

// ---- Кроны: несколько вариантов рисуются один раз в маленькие холсты и кешируются ----
const SPR = 160;          // сторона спрайта кроны, px
const CROWN_PX = 58;      // радиус кроны в спрайте, px
const LEAF = [            // тёмный, средний, светлый, блик
  ['#1f4d22', '#37802f', '#69b23f', '#a4d95c'],
  ['#24552a', '#3f8a35', '#74b845', '#b0df68'],
  ['#1d4b2c', '#2f7a3c', '#5fae55', '#9fd77a'],
  ['#2a5524', '#4a8c32', '#82b840', '#bde26a'],
];
const PINE = [['#1d4a35', '#2f7550', '#5ea872'], ['#21503d', '#367c58', '#6cb283']];

// лиственное дерево сверху: 6–10 лопастей, свет сверху слева, тень снизу справа, листья внутри
function leafyCrown(dr, pal, hollow) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SPR;
  const c = cv.getContext('2d');
  const m = SPR / 2;
  if (hollow) {                                  // в просветах виден ствол и ветви
    c.strokeStyle = '#5b3d22';
    c.lineCap = 'round';
    c.lineWidth = 3.4;
    for (let b = 0; b < 5; b++) {
      const a = dr() * TAU;
      c.beginPath(); c.moveTo(m + 3, m + 3); c.lineTo(m + 3 + Math.cos(a) * 34, m + 3 + Math.sin(a) * 34); c.stroke();
    }
    c.fillStyle = '#46301a';
    c.beginPath(); c.arc(m + 3, m + 3, 7.5, 0, TAU); c.fill();
  }
  const n = 6 + Math.floor(dr() * 5);
  const lobes = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + dr() * 0.5;
    const d = hollow ? 24 + dr() * 7 : 10 + dr() * 20;
    lobes.push({ x: m + Math.cos(a) * d, y: m + Math.sin(a) * d, r: 21 + dr() * 8 });
  }
  if (!hollow) lobes.push({ x: m - 2, y: m - 2, r: 29 });
  lobes.sort((p, q) => p.y - q.y);
  for (const l of lobes) {
    c.fillStyle = '#122a16'; c.beginPath(); c.arc(l.x + 2, l.y + 3, l.r + 3.2, 0, TAU); c.fill();   // тёмная обводка лопасти
    c.fillStyle = pal[0]; c.beginPath(); c.arc(l.x + 2, l.y + 3, l.r, 0, TAU); c.fill();
    c.fillStyle = pal[1]; c.beginPath(); c.arc(l.x, l.y, l.r * 0.93, 0, TAU); c.fill();
    c.fillStyle = pal[2]; c.beginPath(); c.arc(l.x - l.r * 0.18, l.y - l.r * 0.2, l.r * 0.66, 0, TAU); c.fill();
    c.globalAlpha = 0.55;
    c.fillStyle = pal[3]; c.beginPath(); c.arc(l.x - l.r * 0.32, l.y - l.r * 0.34, l.r * 0.3, 0, TAU); c.fill();
    c.globalAlpha = 0.9;
    for (let k = 0; k < 9; k++) {                // отдельные листья внутри лопасти
      const la = dr() * TAU, ld = dr() * l.r * 0.8;
      c.fillStyle = dr() < 0.5 ? pal[2] : pal[0];
      ell(c, l.x + Math.cos(la) * ld, l.y + Math.sin(la) * ld, 4.6, 2.7, dr() * Math.PI);
      c.fill();
    }
    c.globalAlpha = 1;
  }
  return cv;
}

// хвойное: звезда из ярусов остроконечных лап
function pineCrown(dr, pal) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SPR;
  const c = cv.getContext('2d');
  const m = SPR / 2;
  const layers = [[11, 54, 0], [9, 41, 0.3], [7, 27, 0.6]];
  layers.forEach(([petals, R, off], li) => {
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * TAU + off + dr() * 0.15;
      const lit = Math.cos(a + Math.PI * 0.75) > 0.35;
      c.fillStyle = lit ? pal[Math.min(2, li + 1)] : pal[li];
      c.beginPath();
      c.moveTo(m, m);
      c.quadraticCurveTo(m + Math.cos(a - 0.34) * R * 0.7, m + Math.sin(a - 0.34) * R * 0.7, m + Math.cos(a) * R, m + Math.sin(a) * R);
      c.quadraticCurveTo(m + Math.cos(a + 0.34) * R * 0.7, m + Math.sin(a + 0.34) * R * 0.7, m, m);
      c.fill();
      c.strokeStyle = '#122a16'; c.lineWidth = 3; c.stroke();
    }
  });
  c.fillStyle = pal[2];
  c.beginPath(); c.arc(m - 3, m - 3, 7, 0, TAU); c.fill();
  return cv;
}

function makeCrowns(dr) {
  const leafy = [];
  LEAF.forEach(p => { leafy.push(leafyCrown(dr, p, false), leafyCrown(dr, p, true)); });
  return { leafy, pine: PINE.map(p => pineCrown(dr, p)) };
}

function drawLog(ctx, x, y, len, w, ang, dr) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(20,28,8,0.30)';
  rr(ctx, -len / 2 + 4, -w / 2 + 5, len, w, w * 0.45);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
  g.addColorStop(0, '#a9774a');
  g.addColorStop(0.35, '#8a5a32');
  g.addColorStop(1, '#5a3a1e');
  ctx.fillStyle = g;
  rr(ctx, -len / 2, -w / 2, len, w, w * 0.45);
  ctx.fill();
  ctx.strokeStyle = 'rgba(50,30,14,0.55)';         // кора
  ctx.lineWidth = 0.9;
  for (let k = 0; k < 4; k++) {
    const yy = -w / 2 + w * (0.2 + k * 0.2);
    ctx.beginPath();
    ctx.moveTo(-len / 2 + w * 0.5 + dr() * 3, yy);
    ctx.lineTo(len / 2 - w * 0.6 - dr() * 4, yy + (dr() - 0.5));
    ctx.stroke();
  }
  if (dr() < 0.6) {                                // мох сверху
    ctx.fillStyle = 'rgba(88,128,44,0.8)';
    for (let k = 0; k < 3; k++) { ell(ctx, -len / 2 + w + dr() * (len - 2 * w), -w * 0.22, 5 + dr() * 7, 2.4 + dr() * 2); ctx.fill(); }
  }
  const ex = len / 2 - w * 0.12;                   // торец с годовыми кольцами
  ctx.fillStyle = '#4f3118'; ell(ctx, ex, 0, w * 0.31, w * 0.5); ctx.fill();
  ctx.fillStyle = '#d8a866'; ell(ctx, ex, 0, w * 0.25, w * 0.43); ctx.fill();
  ctx.strokeStyle = '#9a6b38'; ctx.lineWidth = 0.8;
  for (const f of [0.75, 0.5, 0.26]) { ell(ctx, ex, 0, w * 0.25 * f, w * 0.43 * f); ctx.stroke(); }
  ctx.restore();
}

function drawStump(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.30)';
  ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4f3118';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#d9aa67';
  ctx.beginPath(); ctx.arc(x - 0.5, y - 0.5, r * 0.8, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#a47440';
  ctx.lineWidth = 0.9;
  for (const f of [0.62, 0.45, 0.3, 0.16]) { ctx.beginPath(); ctx.arc(x, y, r * f, 0, TAU); ctx.stroke(); }
  const a = dr() * TAU;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7); ctx.stroke();
  ctx.fillStyle = 'rgba(88,128,44,0.8)';
  ell(ctx, x + r * 0.55, y + r * 0.6, r * 0.45, r * 0.26, 0.7); ctx.fill();
}

// валун с мхом (оформление: на столкновения не влияет)
function drawBoulder(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.32)';
  ell(ctx, x + r * 0.5, y + r * 0.6, r * 1.15, r * 0.8, 0.5); ctx.fill();
  const pts = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; const d = r * (0.85 + dr() * 0.3); pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
  const path = () => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); };
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  g.addColorStop(0, '#b4b6b0'); g.addColorStop(0.5, '#868985'); g.addColorStop(1, '#55585a');
  ctx.fillStyle = g; path(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,32,30,0.5)'; ctx.lineWidth = 1; path(); ctx.stroke();
  for (let k = 0; k < 4; k++) blob(ctx, x - r * 0.2 + (dr() - 0.5) * r, y - r * 0.3 + (dr() - 0.5) * r * 0.6, r * (0.35 + dr() * 0.3), '86,128,44', 0.85);
}

function drawBush(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.28)';
  ell(ctx, x + r * 0.5, y + r * 0.6, r * 1.3, r * 0.8, 0.5); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const bx = x + (dr() - 0.5) * r * 1.3, by = y + (dr() - 0.5) * r, br = r * (0.55 + dr() * 0.25);
    ctx.fillStyle = '#35602a'; ctx.beginPath(); ctx.arc(bx + 1, by + 1.5, br, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a8a3c'; ctx.beginPath(); ctx.arc(bx, by, br * 0.9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#9cc462'; ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.4, 0, TAU); ctx.fill();
  }
}

// оставляет в массиве только элементы, для которых f истинна (порядок сохраняется)
function keepWhere(arr, f) {
  const out = arr.filter(f);
  arr.length = 0;
  for (const v of out) arr.push(v);
}

// расстояние от точки до ближайшего объекта (дерево, пень, бревно) за вычетом его радиуса
function makeGap(trees, logs, stumps) {
  const CS = 64, N = Math.ceil(WORLD_W / CS) + 1;
  const cells = Array.from({ length: N * N }, () => []);
  const add = (x, y, r) => {
    const i = Math.floor(x / CS), j = Math.floor(y / CS);
    if (i >= 0 && j >= 0 && i < N && j < N) cells[j * N + i].push(x, y, r);
  };
  for (const t of trees) add(t.x, t.y, t.r);
  for (const q of stumps) add(q.x, q.y, q.r);
  for (const l of logs) {
    const n = Math.max(2, Math.round(l.len / (l.w * 0.6)));
    for (let i = 0; i < n; i++) {
      const f = (i / (n - 1) - 0.5) * (l.len - l.w);
      add(l.x + Math.cos(l.ang) * f, l.y + Math.sin(l.ang) * f, l.w * 0.6 + 2);
    }
  }
  return (x, y, reach = 60) => {
    const i0 = Math.max(0, Math.floor((x - reach) / CS)), i1 = Math.min(N - 1, Math.floor((x + reach) / CS));
    const j0 = Math.max(0, Math.floor((y - reach) / CS)), j1 = Math.min(N - 1, Math.floor((y + reach) / CS));
    let best = Infinity;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const a = cells[j * N + i];
        for (let q = 0; q < a.length; q += 3) {
          const d = Math.hypot(a[q] - x, a[q + 1] - y) - a[q + 2];
          if (d < best) best = d;
        }
      }
    }
    return best;
  };
}

// ---- Земля: трава трёх оттенков, поляны, мох, мелкий шум, пучки травы, камешки, цветы ----
function paintGround(ctx, dr, grass, forestAt) {
  ctx.fillStyle = '#5d8233';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let i = 0; i < 700; i++) {                          // крупные светлые и тёмные пятна
    const x = dr() * WORLD_W, y = dr() * WORLD_H, r = 60 + dr() * 190;
    const v = grass(x / WORLD_W * 7 + 3, y / WORLD_H * 7 + 3);
    if (v > 0.5) blob(ctx, x, y, r, '124,166,70', 0.22 + (v - 0.5) * 0.6);
    else blob(ctx, x, y, r, '63,98,36', 0.2 + (0.5 - v) * 0.6);
  }
  for (let i = 0; i < 16; i++) {                           // поляны утоптанной земли с мягкими краями
    const x = dr() * WORLD_W, y = dr() * WORLD_H, r = 70 + dr() * 70;
    ctx.save(); ctx.translate(x, y); ctx.rotate(dr() * Math.PI); ctx.scale(1, 0.55 + dr() * 0.3);
    blob(ctx, 0, 0, r, '205,175,110', 0.5); blob(ctx, 0, 0, r * 0.6, '186,152,88', 0.25);
    ctx.restore();
  }
  for (let i = 0; i < 300; i++) {                          // пятна мха
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    for (let k = 0; k < 3; k++) blob(ctx, x + (dr() - 0.5) * 30, y + (dr() - 0.5) * 30, 14 + dr() * 26, '58,104,40', 0.3);
  }
  // мелкий шум: бесшовный тайл из случайных точек, перевороты скрывают повтор
  const T = 128;
  const tc = document.createElement('canvas');
  tc.width = T; tc.height = T;
  const tx = tc.getContext('2d');
  const ti = tx.createImageData(T, T);
  for (let i = 0; i < T * T; i++) {
    const v = dr(), o = i * 4;
    if (v < 0.2) { ti.data[o] = 175; ti.data[o + 1] = 205; ti.data[o + 2] = 100; ti.data[o + 3] = 60; }
    else if (v > 0.78) { ti.data[o] = 40; ti.data[o + 1] = 70; ti.data[o + 2] = 28; ti.data[o + 3] = 80; }
  }
  tx.putImageData(ti, 0, 0);
  const TW = 86;
  for (let y = 0; y < WORLD_H; y += TW) {
    for (let x = 0; x < WORLD_W; x += TW) {
      ctx.save();
      ctx.translate(x + TW / 2, y + TW / 2);
      ctx.scale(dr() < 0.5 ? -1 : 1, dr() < 0.5 ? -1 : 1);
      ctx.drawImage(tc, -TW / 2, -TW / 2, TW, TW);
      ctx.restore();
    }
  }
  // пучки травы из трёх травинок: светлые и тёмные, по одному пути на цвет
  ctx.lineCap = 'round';
  for (const [col, cnt] of [['rgba(190,216,110,0.7)', 2600], ['rgba(40,72,26,0.75)', 2600]]) {
    ctx.strokeStyle = col; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < cnt; i++) {
      const x = dr() * WORLD_W, y = dr() * WORLD_H, h = 3.5 + dr() * 4;
      for (let b = -1; b <= 1; b++) {
        ctx.moveTo(x + b * 1.6, y);
        ctx.quadraticCurveTo(x + b * 2.6, y - h * 0.6, x + b * 4 + (dr() - 0.5) * 2, y - h);
      }
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,150,140,0.9)';                 // мелкие камешки
  for (let i = 0; i < 900; i++) {
    const x = dr() * WORLD_W, y = dr() * WORLD_H, rx = 1.5 + dr() * 1.8;
    ell(ctx, x, y, rx, rx * 0.7, dr() * 3); ctx.fill();
    ctx.fillStyle = 'rgba(235,235,225,0.7)'; ell(ctx, x - rx * 0.3, y - rx * 0.3, rx * 0.35, rx * 0.25); ctx.fill();
    ctx.fillStyle = 'rgba(150,150,140,0.9)';
  }
  const FL = ['#f3f0e0', '#f6d24a', '#ec7a9c', '#9ab6ff'];   // редкие цветы
  for (let i = 0, n = 0; i < 3000 && n < 380; i++) {
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    if (forestAt(x, y) > 0.3) continue;
    n++;
    ctx.fillStyle = FL[Math.floor(dr() * FL.length)];
    ctx.beginPath(); ctx.arc(x, y, 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8b830'; ctx.beginPath(); ctx.arc(x, y, 0.55, 0, TAU); ctx.fill();
  }
}

function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - dy / l * d, p[1] + dx / l * d];
  });
}

// ---- Дороги: единая сеть ----
// Узлы сети: города и ворота, точки за краем карты, куда уходят дороги. Звенья — кубические кривые Безье,
// связь остовом (минимальное дерево) плюс петли между соседними городами, поэтому дороги сходятся на развязках.
// Дорога не обрывается в поле или лесу: она доходит до моря или озера (обрыв у берега) либо уходит за край карты.
// Рисуется поверх воды: через реку выходит мост. Стиль прежний.
const GATE_OUT = 70;     // ворота: на этом расстоянии за краем карты дорога уходит с карты

// расстояние от точки до отрезка
function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}

// точка внутри многоугольника (чёт-нечёт)
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// попадает ли объект радиуса r в полосу дороги (грунт с контуром и мягким краем)
function nearRoad(roads, x, y, r) {
  for (const rd of roads) {
    const b = rd.bb;
    if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) continue;
    const p = rd.pts;
    for (let i = 0; i + 1 < p.length; i++) {
      if (segDist(x, y, p[i], p[i + 1]) <= rd.hw + r * 0.5) return true;
    }
  }
  return false;
}

// планирование сети: города, ворота, звенья и куски, которые доходят до воды или уходят с карты
function planRoads(dr, forestAt, isWater, gap, water) {
  // 1. города: не в лесу, не в воде и не вплотную к деревьям
  const towns = [];
  for (let i = 0; i < 800 && towns.length < 10; i++) {
    const x = 160 + dr() * (WORLD_W - 320), y = 160 + dr() * (WORLD_H - 320);
    if (forestAt(x, y) > 0.3 || isWater(x, y) || gap(x, y, 60) < 30) continue;
    if (towns.some(t => Math.hypot(t[0] - x, t[1] - y) < 320)) continue;
    towns.push([x, y]);
  }
  if (towns.length === 0) return { towns, roads: [] };

  // 2. ворота: 4–8 точек за краем карты
  const gates = [];
  for (let e = 0; e < 4; e++) {
    const count = dr() < 0.5 ? 1 : 2;
    const along = [];                                       // позиции ворот на этом краю
    for (let k = 0; k < count; k++) {
      let s = WORLD_W * (0.15 + 0.7 * dr());
      for (let tries = 0; tries < 8 && along.some(v => Math.abs(v - s) < 320); tries++) {
        s = WORLD_W * (0.15 + 0.7 * dr());                  // ворота на одном краю не сливаются в одну дорогу
      }
      if (along.some(v => Math.abs(v - s) < 320)) continue;
      along.push(s);
      gates.push(e === 0 ? [s, -GATE_OUT] : e === 1 ? [s, WORLD_H + GATE_OUT]
        : e === 2 ? [-GATE_OUT, s] : [WORLD_W + GATE_OUT, s]);
    }
  }

  const nodes = [...towns, ...gates];
  const T = towns.length;
  const isGate = i => i >= T;
  const dist = (a, b) => Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]);
  const has = (a, b) => links.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const links = [];

  // 3. остов: каждый узел соединяется с ближайшим уже связанным; ворота соединяются только с городами
  const inTree = new Array(nodes.length).fill(false);
  inTree[0] = true;
  for (let added = 1; added < nodes.length; added++) {
    let best = null;
    for (let a = 0; a < nodes.length; a++) {
      if (!inTree[a]) continue;
      for (let b = 0; b < nodes.length; b++) {
        if (inTree[b] || (isGate(a) && isGate(b))) continue;
        const d = dist(a, b);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    if (!best) break;
    links.push([best.a, best.b]);
    inTree[best.b] = true;
  }

  // 4. петли и развязки: город соединяется ещё с двумя соседними городами, если они недалеко
  for (let a = 0; a < T; a++) {
    const near = [];
    for (let b = 0; b < T; b++) if (b !== a) near.push([dist(a, b), b]);
    near.sort((p, q) => p[0] - q[0]);
    for (const [d, b] of near.slice(0, 2)) {
      if (d < 560 && !has(a, b) && dr() < 0.55) links.push([a, b]);
    }
  }
  for (let g = T; g < nodes.length; g++) {               // ворота иногда получают вторую связь с городом
    const near = [];
    for (let b = 0; b < T; b++) near.push([dist(g, b), b]);
    near.sort((p, q) => p[0] - q[0]);
    if (near.length > 1 && near[1][0] < 700 && dr() < 0.4 && !has(g, near[1][1])) links.push([g, near[1][1]]);
  }

  // у города не должно быть одиночного конца: если связь одна, добавляем вторую к ближайшему городу
  for (let a = 0; a < T; a++) {
    if (links.filter(([x, y]) => x === a || y === a).length !== 1) continue;
    const near = [];
    for (let b = 0; b < T; b++) if (b !== a) near.push([dist(a, b), b]);
    near.sort((p, q) => p[0] - q[0]);
    const pick = near.find(([, b]) => !has(a, b));
    if (pick) links.push([a, pick[1]]);
  }

  // блокируют дорогу море и озёра; реки не блокируют (дорога идёт по мосту)
  const blocked = (x, y) => water.isSea(x, y) ||
    water.lakes.some(l => Math.hypot(x - l.cx, y - l.cy) <= l.R && inPoly(x, y, l.pts));

  // 5. звенья: кривая Безье с плавным изгибом, затем обрезка по воде
  const roads = [];
  for (const [a, b] of links) {
    const A = nodes[a], B = nodes[b];
    const d = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const nx = -(B[1] - A[1]) / d, ny = (B[0] - A[0]) / d;
    const o1 = (dr() * 2 - 1) * d * 0.18, o2 = (dr() * 2 - 1) * d * 0.18;
    const P1 = [A[0] + (B[0] - A[0]) * 0.33 + nx * o1, A[1] + (B[1] - A[1]) * 0.33 + ny * o1];
    const P2 = [A[0] + (B[0] - A[0]) * 0.66 + nx * o2, A[1] + (B[1] - A[1]) * 0.66 + ny * o2];
    const n = Math.max(8, Math.round(d / 14));
    const curve = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      curve.push([
        u * u * u * A[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * B[0],
        u * u * u * A[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * B[1],
      ]);
    }
    const w = 26 + dr() * 8;                               // полуширина грунта, как и раньше
    let cur = [];
    const pieces = [];
    for (const p of curve) {
      if (blocked(p[0], p[1])) { if (cur.length > 1) pieces.push(cur); cur = []; }
      else cur.push(p);
    }
    if (cur.length > 1) pieces.push(cur);
    for (const pts of pieces) {
      const hw = w + 6;
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      roads.push({
        pts, w, hw,
        bb: [Math.min(...xs) - hw, Math.min(...ys) - hw, Math.max(...xs) + hw, Math.max(...ys) + hw],
      });
    }
  }
  return { towns, roads };
}

// рисование дорог: сначала площадки у городов, затем полотно (стиль прежний)
function drawRoads(ctx, dr, plan) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [x, y] of plan.towns) {                        // площадка у поселения
    blob(ctx, x, y, 80, '205,172,104', 0.8);
    blob(ctx, x, y, 46, '222,194,130', 0.5);
  }
  for (const { pts, w } of plan.roads) {
    strokeLine(ctx, pts, w + 18, 'rgba(120,92,48,0.28)');   // мягкий край
    strokeLine(ctx, pts, w + 8, 'rgba(150,118,64,0.55)');
    strokeLine(ctx, pts, w + 2.5, 'rgba(78,56,28,0.6)');    // тёмная кромка
    strokeLine(ctx, pts, w, '#c9a96b');
    strokeLine(ctx, pts, w * 0.55, 'rgba(230,208,152,0.7)'); // светлая середина
    ctx.setLineDash([34, 8]);
    strokeLine(ctx, offsetLine(pts, w * 0.22), 2, 'rgba(110,80,40,0.65)');   // колеи
    strokeLine(ctx, offsetLine(pts, -w * 0.22), 2, 'rgba(110,80,40,0.65)');
    ctx.setLineDash([]);
    for (let i = 1; i < pts.length - 1; i++) {              // камешки и комья у обочины
      if (dr() < 0.55) {
        const side = dr() < 0.5 ? 1 : -1;
        const o = offsetLine(pts, side * (w / 2 + 2 + dr() * 5))[i];
        ctx.fillStyle = dr() < 0.5 ? '#8a7a5a' : '#a49272';
        ell(ctx, o[0], o[1], 1.6 + dr() * 1.6, 1.2 + dr()); ctx.fill();
      }
    }
  }
}

export function generateMap(seed = 12345, texSize = TEX_SIZE) {
  const rand = rng(seed);
  const noise = makeNoise(rand);
  const detail = makeNoise(rand);
  const grass = makeNoise(rand);
  const W = GRID + 1;

  // 1. углы сетки: внутренние сдвигаются, края остаются прямыми
  const corners = [];
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      let x = i * SP, y = j * SP;
      if (i > 0 && i < GRID) x += (rand() * 2 - 1) * JIT;
      if (j > 0 && j < GRID) y += (rand() * 2 - 1) * JIT;
      corners[j * W + i] = { x, y };
    }
  }

  // 2. провинции: четырёхугольники между углами сетки
  const provinces = [];
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const q = [corners[j * W + i], corners[j * W + i + 1],
                 corners[(j + 1) * W + i + 1], corners[(j + 1) * W + i]];
      provinces.push({
        index: j * GRID + i, i, j, q,
        cx: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
        cy: (q[0].y + q[1].y + q[2].y + q[3].y) / 4,
      });
    }
  }

  // 3. лес: плотность 0..1 в любой точке карты
  const forestAt = (x, y) => {
    const big = noise(x / WORLD_W * 4, y / WORLD_H * 4);
    const fine = detail(x / WORLD_W * 12, y / WORLD_H * 12);
    return clamp01((0.7 * big + 0.3 * fine - 0.5) / 0.2);
  };
  const trees = [];
  for (const p of provinces) {
    const [q0, q1, q2, q3] = p.q;
    for (let t = 0; t < TREE_TRIES; t++) {
      const u = rand(), v = rand();
      const x = (1 - u) * (1 - v) * q0.x + u * (1 - v) * q1.x + u * v * q2.x + (1 - u) * v * q3.x;
      const y = (1 - u) * (1 - v) * q0.y + u * (1 - v) * q1.y + u * v * q2.y + (1 - u) * v * q3.y;
      if (rand() < forestAt(x, y) * 0.9 + 0.02) trees.push({ x, y, r: 9 + rand() * 6 });
    }
  }
  trees.sort((a, b) => a.y - b.y);

  const logs = [];
  for (let t = 0; t < LOG_COUNT * 20 && logs.length < LOG_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) logs.push({ x, y, len: 40 + rand() * 40, w: 12 + rand() * 5, ang: rand() * Math.PI });
  }
  const stumps = [];
  for (let t = 0; t < STUMP_COUNT * 20 && stumps.length < STUMP_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) stumps.push({ x, y, r: 9 + rand() * 4 });
  }

  // 3б. вода: геометрия считается заранее и использует отдельный генератор, чтобы не сдвинуть деревья.
  // Русла и озёра прорубают просеку: деревья, брёвна и пни у воды убираем, так что в воде их не остаётся
  const water = makeWater({ W: WORLD_W, H: WORLD_H, rand: rng((seed * 104729 + 31) >>> 0), noise: detail, forestAt });
  const clear = (x, y, r) => !water.nearWater(x, y, r + 4);
  keepWhere(trees, t => clear(t.x, t.y, t.r));
  keepWhere(stumps, q => clear(q.x, q.y, q.r));
  keepWhere(logs, l => [-0.5, -0.25, 0, 0.25, 0.5].every(f =>
    clear(l.x + Math.cos(l.ang) * l.len * f, l.y + Math.sin(l.ang) * l.len * f, l.w)));
  const gap = makeGap(trees, logs, stumps);
  const dry = (x, y, r) => !water.isWater(x, y) && !water.isWater(x + r, y) && !water.isWater(x - r, y) && !water.isWater(x, y + r) && !water.isWater(x, y - r);

  // 4. текстура местности: всё рисуется один раз; оформление берёт случайные числа из отдельного генератора,
  // поэтому позиции деревьев, брёвен и пней от него не зависят
  const dr = rng((seed * 7919 + 17) >>> 0);
  const k = texSize / WORLD_W;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingEnabled = true;
  paintGround(ctx, dr, grass, forestAt);
  const plan = planRoads(dr, forestAt, water.isWater, gap, water);
  const mask = document.createElement('canvas');          // маска воды: белым там, где вода
  mask.width = MASK_SIZE;
  mask.height = MASK_SIZE;
  const mctx = mask.getContext('2d');
  mctx.setTransform(MASK_SIZE / WORLD_W, 0, 0, MASK_SIZE / WORLD_H, 0, 0);
  paintWater(ctx, mctx, water);
  drawRoads(ctx, dr, plan);                               // поверх воды: через реку мост, у моря и озера дорога обрывается у берега
  // декорации не ложатся на полотно дороги: лес расступается, брёвна и пни с неё убираются
  keepWhere(trees, t => !nearRoad(plan.roads, t.x, t.y, t.r));
  keepWhere(logs, l => !nearRoad(plan.roads, l.x, l.y, l.len * 0.3));
  keepWhere(stumps, q => !nearRoad(plan.roads, q.x, q.y, q.r));

  for (let i = 0, n = 0; i < 6000 && n < 700; i++) {      // кусты на опушках и полянах
    const x = dr() * WORLD_W, y = dr() * WORLD_H, f = forestAt(x, y);
    if (f > 0.55 || !dry(x, y, 8) || nearRoad(plan.roads, x, y, 8)) continue;
    n++;
    drawBush(ctx, x, y, 5 + dr() * 4, dr);
  }
  for (let i = 0, n = 0; i < 2000 && n < 24; i++) {       // валуны с мхом
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    if (forestAt(x, y) > 0.25 || !dry(x, y, 14) || nearRoad(plan.roads, x, y, 14)) continue;
    n++;
    drawBoulder(ctx, x, y, 8 + dr() * 5, dr);
  }
  for (const l of logs) drawLog(ctx, l.x, l.y, l.len, l.w, l.ang, dr);
  for (const s of stumps) drawStump(ctx, s.x, s.y, s.r, dr);

  // деревья: сначала длинные мягкие тени, затем кроны сверху вниз
  const crowns = makeCrowns(dr);
  const kind = trees.map(() => dr());
  for (const t of trees) {
    ctx.fillStyle = 'rgba(20,30,10,0.16)';
    ell(ctx, t.x + t.r * 1.1, t.y + t.r * 0.95, t.r * 2.1, t.r * 1.05, 0.62); ctx.fill();
    ctx.fillStyle = 'rgba(20,30,10,0.14)';
    ell(ctx, t.x + t.r * 0.8, t.y + t.r * 0.7, t.r * 1.5, t.r * 0.9, 0.62); ctx.fill();
  }
  trees.forEach((t, i) => {
    const u = kind[i];
    const img = u < 0.3 ? crowns.pine[Math.floor(u / 0.3 * crowns.pine.length)]
      : crowns.leafy[Math.floor((u - 0.3) / 0.7 * crowns.leafy.length)];
    const side = SPR * (t.r * 1.05) / CROWN_PX;
    ctx.drawImage(img, t.x - side / 2, t.y - side / 2, side, side);
  });

  // провинция, в которую попадает точка мира (ближайший центр)
  const provinceAt = (x, y) => {
    let best = 0, bd = Infinity;
    for (const p of provinces) {
      const d = (p.cx - x) ** 2 + (p.cy - y) ** 2;
      if (d < bd) { bd = d; best = p.index; }
    }
    return best;
  };

  return { canvas, mask, provinces, terrain: { trees, logs, stumps, roads: plan.roads, towns: plan.towns }, water: { coast: water.coast, rivers: water.rivers, lakes: water.lakes }, isWater: water.isWater, provinceAt, seed };
}
