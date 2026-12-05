import { makeLand, paintBeach } from './land.js';
import { planRoads, drawRoads, makeNav, TREE_GAP } from './roads.js';
import { makeWater, paintWater, makeBank, dropBank } from './water.js';
// Мир: местность (трава, лес, брёвна, пни) и сетка провинций. Владельцев здесь нет: их задаёт strategy.js.
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 2048;
export const WORLD_H = 2048;
export const MASK_SIZE = 2048;     // размер маски воды, px
export const CHUNK_PX = 1024;      // сторона чанка статичного фона, px
export const OBJ_K = 0.36;         // масштаб природы (деревья, брёвна, камни, кусты): мельче в ~2.8 раза
export const GRID = 16;            // провинций по стороне: 16 x 16 = 256

const SP = WORLD_W / GRID;
const JIT = SP * 0.3;
const TREE_TRIES = 280;   // деревья мелкие, поэтому их вчетверо больше: лес остаётся лесом
const LOG_COUNT = 180;
const STUMP_COUNT = 90;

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
  ['#16301a', '#233f1f', '#35502a', '#52683a'],
  ['#18341c', '#27461f', '#3b5a2c', '#5a7040'],
  ['#142d1e', '#1f4029', '#32553a', '#4e6e4c'],
  ['#1c3418', '#2e4a22', '#44602c', '#647a3e'],
];
const PINE = [['#0f261b', '#1a3d2a', '#2f5a40'], ['#112a1f', '#1e4430', '#34624a']];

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
  g.addColorStop(0, '#5a3c24');
  g.addColorStop(0.35, '#3E2A1C');
  g.addColorStop(1, '#2B1C11');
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
  ctx.fillStyle = '#8a6a42'; ell(ctx, ex, 0, w * 0.25, w * 0.43); ctx.fill();
  ctx.strokeStyle = '#9a6b38'; ctx.lineWidth = 0.8;
  for (const f of [0.75, 0.5, 0.26]) { ell(ctx, ex, 0, w * 0.25 * f, w * 0.43 * f); ctx.stroke(); }
  ctx.restore();
}

function drawStump(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.30)';
  ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4f3118';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a6a42';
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
  g.addColorStop(0, '#686C70'); g.addColorStop(0.5, '#4B4E52'); g.addColorStop(1, '#27292B');
  ctx.fillStyle = g; path(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,32,30,0.5)'; ctx.lineWidth = 1; path(); ctx.stroke();
  for (let k = 0; k < 4; k++) blob(ctx, x - r * 0.2 + (dr() - 0.5) * r, y - r * 0.3 + (dr() - 0.5) * r * 0.6, r * (0.35 + dr() * 0.3), '86,128,44', 0.85);
}

function drawBush(ctx, x, y, r, dr) {
  ctx.fillStyle = 'rgba(20,28,8,0.28)';
  ell(ctx, x + r * 0.5, y + r * 0.6, r * 1.3, r * 0.8, 0.5); ctx.fill();
  for (let i = 0; i < 4; i++) {
    const bx = x + (dr() - 0.5) * r * 1.3, by = y + (dr() - 0.5) * r, br = r * (0.55 + dr() * 0.25);
    ctx.fillStyle = '#1c2f18'; ctx.beginPath(); ctx.arc(bx + 1, by + 1.5, br, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2e4524'; ctx.beginPath(); ctx.arc(bx, by, br * 0.9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a6034'; ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.4, 0, TAU); ctx.fill();
  }
}

// оставляет в массиве только элементы, для которых f истинна (порядок сохраняется)
function keepWhere(arr, f) {
  const out = arr.filter(f);
  arr.length = 0;
  for (const v of out) arr.push(v);
}

// рисует объект в масштабе OBJ_K вокруг точки (x, y)
function small(ctx, x, y, draw) {
  ctx.save(); ctx.translate(x, y); ctx.scale(OBJ_K, OBJ_K); ctx.translate(-x, -y);
  draw(); ctx.restore();
}

// ---- Земля: трава трёх оттенков, поляны, мох, мелкий шум, пучки травы, камешки, цветы ----
function paintGround(ctx, dr, grass, forestAt) {
  ctx.fillStyle = '#374a27';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  for (let i = 0; i < 700; i++) {                          // крупные светлые и тёмные пятна
    const x = dr() * WORLD_W, y = dr() * WORLD_H, r = 60 + dr() * 190;
    const v = grass(x / WORLD_W * 7 + 3, y / WORLD_H * 7 + 3);
    if (v > 0.5) blob(ctx, x, y, r, '69,84,48', 0.22 + (v - 0.5) * 0.6);
    else blob(ctx, x, y, r, '26,38,18', 0.2 + (0.5 - v) * 0.6);
  }
  for (let i = 0; i < 16; i++) {                           // поляны утоптанной земли с мягкими краями
    const x = dr() * WORLD_W, y = dr() * WORLD_H, r = 70 + dr() * 70;
    ctx.save(); ctx.translate(x, y); ctx.rotate(dr() * Math.PI); ctx.scale(1, 0.55 + dr() * 0.3);
    blob(ctx, 0, 0, r, '112,92,60', 0.5); blob(ctx, 0, 0, r * 0.6, '92,74,48', 0.25);
    ctx.restore();
  }
  for (let i = 0; i < 300; i++) {                          // пятна мха
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    for (let k = 0; k < 3; k++) blob(ctx, x + (dr() - 0.5) * 30, y + (dr() - 0.5) * 30, 14 + dr() * 26, '30,52,22', 0.3);
  }
  // мелкий шум: бесшовный тайл из случайных точек, перевороты скрывают повтор
  const T = 128;
  const tc = document.createElement('canvas');
  tc.width = T; tc.height = T;
  const tx = tc.getContext('2d');
  const ti = tx.createImageData(T, T);
  for (let i = 0; i < T * T; i++) {
    const v = dr(), o = i * 4;
    if (v < 0.2) { ti.data[o] = 98; ti.data[o + 1] = 114; ti.data[o + 2] = 66; ti.data[o + 3] = 60; }
    else if (v > 0.78) { ti.data[o] = 18; ti.data[o + 1] = 28; ti.data[o + 2] = 14; ti.data[o + 3] = 80; }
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
  for (const [col, cnt] of [['rgba(98,116,64,0.6)', 7000], ['rgba(18,30,12,0.75)', 7000]]) {
    ctx.strokeStyle = col; ctx.lineWidth = 1.1 * OBJ_K;
    ctx.beginPath();
    for (let i = 0; i < cnt; i++) {
      const x = dr() * WORLD_W, y = dr() * WORLD_H, h = (3.5 + dr() * 4) * OBJ_K;
      for (let b = -1; b <= 1; b++) {
        ctx.moveTo(x + b * 1.6 * OBJ_K, y);
        ctx.quadraticCurveTo(x + b * 2.6 * OBJ_K, y - h * 0.6, x + (b * 4 + (dr() - 0.5) * 2) * OBJ_K, y - h);
      }
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(150,150,140,0.9)';                 // мелкие камешки
  for (let i = 0; i < 2200; i++) {
    const x = dr() * WORLD_W, y = dr() * WORLD_H, rx = (1.5 + dr() * 1.8) * OBJ_K;
    ell(ctx, x, y, rx, rx * 0.7, dr() * 3); ctx.fill();
    ctx.fillStyle = 'rgba(235,235,225,0.7)'; ell(ctx, x - rx * 0.3, y - rx * 0.3, rx * 0.35, rx * 0.25); ctx.fill();
    ctx.fillStyle = 'rgba(150,150,140,0.9)';
  }
  const FL = ['#8a8570', '#8a7a3a', '#7a5a64', '#5a6a8a'];   // редкие цветы
  for (let i = 0, n = 0; i < 3000 && n < 380; i++) {
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    if (forestAt(x, y) > 0.3) continue;
    n++;
    ctx.fillStyle = FL[Math.floor(dr() * FL.length)];
    ctx.beginPath(); ctx.arc(x, y, 1.5 * OBJ_K, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8b830'; ctx.beginPath(); ctx.arc(x, y, 0.55 * OBJ_K, 0, TAU); ctx.fill();
  }
  // живая трава: пятна разных оттенков, кусты и камни вне леса (свой генератор, мир не сдвигается)
  const gr = rng(777);
  const GREENS = ['44,69,32', '61,90,42', '79,107,51', '94,122,60'];
  for (let i = 0; i < 160; i++) {
    const x = gr() * WORLD_W, y = gr() * WORLD_H, r = 40 + gr() * 90;
    blob(ctx, x, y, r, GREENS[(gr() * 4) | 0], 0.16 + gr() * 0.14);
  }
  for (let i = 0, n = 0; i < 4000 && n < 180; i++) {
    const x = gr() * WORLD_W, y = gr() * WORLD_H;
    if (forestAt(x, y) > 0.35) continue;
    n++;
    small(ctx, x, y, () => {
      drawBush(ctx, x, y, 4 + gr() * 4, gr);
      if (gr() < 0.5) drawBoulder(ctx, x + 10 + gr() * 12, y + gr() * 10, 2.5 + gr() * 2.5, gr);
    });
  }
}

function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}

// попадает ли объект радиуса r в полосу дороги
function nearRoad(roads, x, y, r) {
  for (const rd of roads) {
    const b = rd.bb;
    if (x < b[0] - r - rd.hw || y < b[1] - r - rd.hw || x > b[2] + r + rd.hw || y > b[3] + r + rd.hw) continue;
    for (let i = 0; i + 1 < rd.pts.length; i++) if (segDist(x, y, rd.pts[i], rd.pts[i + 1]) <= rd.hw + r * 0.5) return true;
  }
  return false;
}

// атлас крон: ячейки 160 px, последняя занятая — мягкая тень
export const ATLAS = { size: 1024, cell: SPR, cols: 6, crown: CROWN_PX };
function makeAtlas(crowns) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = ATLAS.size;
  const c = cv.getContext('2d');
  const list = [...crowns.leafy, ...crowns.pine];
  list.forEach((img, i) => c.drawImage(img, (i % 6) * SPR, ((i / 6) | 0) * SPR));
  const s = list.length;
  blob(c, (s % 6) * SPR + 80, ((s / 6) | 0) * SPR + 80, 78, '20,30,10', 0.42);
  return { canvas: cv, leafy: crowns.leafy.length, pine: crowns.pine.length, shadow: s };
}

// дороги строятся только после основания столиц: caps — точки [x, y]
export function foundRoads(map, caps) {
  const { terrain, nav, seed } = map;
  nav.road.fill(0);
  const roads = planRoads(nav, caps, map.geo);
  map.paint(null, ctx => drawRoads(ctx, roads, rng(seed + 991)));
  terrain.roads = roads;
  terrain.paths = [];
  terrain.towns = caps;
  dropBank(map, roads, 4);
  const free = (x, y, r) => !nearRoad(roads, x, y, r) && caps.every(c => Math.hypot(c[0] - x, c[1] - y) > 18 + r);
  keepWhere(terrain.trees, t => free(t.x, t.y, t.r) && !nearRoad(roads, t.x, t.y, (TREE_GAP - 2.4) * 2));
  keepWhere(terrain.logs, l => free(l.x, l.y, l.len * 0.3));
  keepWhere(terrain.stumps, q => free(q.x, q.y, q.r));
}

// res — пикселей чанка на единицу мира
export function generateMap(seed = 12345, res = 2) {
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
      if (rand() < forestAt(x, y) * 0.9 + 0.02) trees.push({ x, y, r: (9 + rand() * 6) * OBJ_K });
    }
  }
  // группы тёмных деревьев: по краям карты и в пустых зонах; отдельный генератор, чтобы рельеф не менялся
  const crand = rng(seed + 4242);
  const cluster = (cx, cy, n, rad) => {
    for (let i = 0; i < n; i++) {
      const a = crand() * TAU, d = Math.sqrt(crand()) * rad, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      if (x > 20 && y > 20 && x < WORLD_W - 20 && y < WORLD_H - 20) trees.push({ x, y, r: (10 + crand() * 6) * OBJ_K });
    }
  };
  for (let i = 0; i < 16; i++) {
    const t = crand() * WORLD_W, side = i % 4;
    cluster(side === 2 ? 70 : side === 3 ? WORLD_W - 70 : t, side === 0 ? 70 : side === 1 ? WORLD_H - 70 : t, 30, 50);
  }
  for (let i = 0, n = 0; i < 400 && n < 12; i++) {
    const x = crand() * WORLD_W, y = crand() * WORLD_H;
    if (forestAt(x, y) < 0.3) { n++; cluster(x, y, 26, 55); }
  }
  trees.sort((a, b) => a.y - b.y);

  const logs = [];
  for (let t = 0; t < LOG_COUNT * 20 && logs.length < LOG_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) logs.push({ x, y, len: (40 + rand() * 40) * OBJ_K, w: (12 + rand() * 5) * OBJ_K, ang: rand() * Math.PI });
  }
  const stumps = [];
  for (let t = 0; t < STUMP_COUNT * 20 && stumps.length < STUMP_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) stumps.push({ x, y, r: (9 + rand() * 4) * OBJ_K });
  }

  // 3б. вода: геометрия считается заранее и использует отдельный генератор, чтобы не сдвинуть деревья.
  // Русла и озёра прорубают просеку: деревья, брёвна и пни у воды убираем, так что в воде их не остаётся
  const land = makeLand(WORLD_W, rng((seed * 52361 + 7) >>> 0));
  const water = makeWater({ W: WORLD_W, H: WORLD_H, rand: rng((seed * 104729 + 31) >>> 0), noise: detail, forestAt, land });
  const clear = (x, y, r) => !water.nearWater(x, y, r + 4);
  keepWhere(trees, t => clear(t.x, t.y, t.r));
  keepWhere(stumps, q => clear(q.x, q.y, q.r));
  keepWhere(logs, l => [-0.5, -0.25, 0, 0.25, 0.5].every(f =>
    clear(l.x + Math.cos(l.ang) * l.len * f, l.y + Math.sin(l.ang) * l.len * f, l.w)));
  const dry = (x, y, r) => !water.nearWater(x, y, r);
  const bank = makeBank(water);                         // галька, камни и осока вдоль рек и озёр

  // 4. статичный фон: сетка чанков CHUNK_PX x CHUNK_PX. Каждый чанк рисуется векторами в своём разрешении res;
  // оформление берёт случайные числа из отдельного генератора, который заново запускается для каждого чанка,
  // поэтому соседние чанки сходятся без швов
  const mask = document.createElement('canvas');          // маска воды: белым там, где вода
  mask.width = MASK_SIZE;
  mask.height = MASK_SIZE;
  const mctx = mask.getContext('2d');
  mctx.setTransform(MASK_SIZE / WORLD_W, 0, 0, MASK_SIZE / WORLD_H, 0, 0);
  const noMask = document.createElement('canvas').getContext('2d');

  const paintBase = (ctx, maskCtx) => {
    const dr = rng((seed * 7919 + 17) >>> 0);
    paintGround(ctx, dr, grass, forestAt);
    paintBeach(ctx, land, WORLD_W);
    paintWater(ctx, maskCtx, water, bank);
    for (let i = 0, n = 0; i < 12000 && n < 1600; i++) {      // кусты на опушках и полянах
      const x = dr() * WORLD_W, y = dr() * WORLD_H, f = forestAt(x, y);
      if (f > 0.55 || !dry(x, y, 4)) continue;
      n++;
      small(ctx, x, y, () => drawBush(ctx, x, y, 5 + dr() * 4, dr));
    }
    for (let i = 0, n = 0; i < 4000 && n < 70; i++) {         // валуны с мхом
      const x = dr() * WORLD_W, y = dr() * WORLD_H;
      if (forestAt(x, y) > 0.25 || !dry(x, y, 6)) continue;
      n++;
      small(ctx, x, y, () => drawBoulder(ctx, x, y, 8 + dr() * 5, dr));
    }
    for (const l of logs) small(ctx, l.x, l.y, () => drawLog(ctx, l.x, l.y, l.len / OBJ_K, l.w / OBJ_K, l.ang, dr));
    for (const s of stumps) small(ctx, s.x, s.y, () => drawStump(ctx, s.x, s.y, s.r / OBJ_K, dr));
  };

  const span = CHUNK_PX / res, side = Math.ceil(WORLD_W / span - 1e-6);
  const chunks = [];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const cv = document.createElement('canvas');
      cv.width = cv.height = CHUNK_PX;
      const ctx = cv.getContext('2d');
      ctx.setTransform(res, 0, 0, res, -i * span * res, -j * span * res);
      paintBase(ctx, chunks.length ? noMask : mctx);
      chunks.push({ x: i * span, y: j * span, size: span, canvas: cv, ctx, dirty: true });
    }
  }
  // дорисовать что-то на фоне: box = [x0, y0, x1, y1] в координатах мира или null (весь мир)
  const paint = (box, draw) => {
    for (const c of chunks) {
      if (box && (box[2] < c.x || box[0] > c.x + c.size || box[3] < c.y || box[1] > c.y + c.size)) continue;
      draw(c.ctx);
      c.dirty = true;
    }
  };

  // деревья рисует видеокарта: запекает в чанки и повторяет чётким слоем при сильном приближении
  const ar = rng((seed * 31337 + 5) >>> 0);
  const atlas = makeAtlas(makeCrowns(ar));
  for (const t of trees) {
    const u = ar();
    t.k = u < 0.3 ? atlas.leafy + Math.floor(u / 0.3 * atlas.pine) : Math.floor((u - 0.3) / 0.7 * atlas.leafy);
  }

  // провинция, в которую попадает точка мира (ближайший центр)
  const provinceAt = (x, y) => {
    let best = 0, bd = Infinity;
    for (const p of provinces) {
      const d = (p.cx - x) ** 2 + (p.cy - y) ** 2;
      if (d < bd) { bd = d; best = p.index; }
    }
    return best;
  };

  const nav = makeNav(WORLD_W, land, water);
  return {
    chunks, paint, mask, atlas, land, nav, provinces,
    geo: { land, water, noise: detail, forestAt },
    terrain: { trees, logs, stumps, roads: [], paths: [], towns: [] },
    bank, bankVersion: 0,
    water: { rivers: water.rivers, lakes: water.lakes },
    isWater: water.isWater, canSettle: nav.canSettle, provinceAt, seed,
  };
}
