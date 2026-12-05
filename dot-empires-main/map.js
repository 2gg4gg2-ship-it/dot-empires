// Мир: местность (трава, лес, брёвна, пни) и сетка провинций. Владельцев здесь нет: их задаёт strategy.js.
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 2048;
export const WORLD_H = 2048;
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

// ---- Вода: море по краю мира, реки и озёра. Вода обходит деревья, брёвна и пни, поэтому их позиции не меняются ----
const BEACH = 16;          // ширина пляжа
const RIVER_HW = 13;       // полуширина реки
const SAMPLES = 257;       // отсчётов береговой линии на сторону
const STEP = WORLD_W / (SAMPLES - 1);

// e: 0 верх, 1 низ, 2 лево, 3 право; s — вдоль края, d — вглубь карты
function edgePoint(e, s, d) {
  if (e === 0) return [s, d];
  if (e === 1) return [s, WORLD_H - d];
  if (e === 2) return [d, s];
  return [WORLD_W - d, s];
}
function edgeCoords(e, x, y) {
  if (e === 0) return [x, y];
  if (e === 1) return [x, WORLD_H - y];
  if (e === 2) return [y, x];
  return [y, WORLD_W - x];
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

// глубина моря вдоль каждого края: волнистая, но не ближе чем BEACH до ближайшего дерева
function makeCoast(detail, gap) {
  const out = [];
  for (let e = 0; e < 4; e++) {
    const target = new Float64Array(SAMPLES), room = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const s = i * STEP;
      target[i] = 20 + 85 * clamp01((detail(s / 220 + e * 7.3, 3.1 + e) - 0.3) / 0.4);
      let a = 0;
      for (let d = 0; d <= 180; d += 6) {
        const [x, y] = edgePoint(e, s, d);
        if (gap(x, y, 40) < 4) break;
        a = d;
      }
      room[i] = a;
    }
    const w = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      let m = Infinity, t = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(SAMPLES - 1, i + 2); j++) m = Math.min(m, room[j]);
      for (let j = Math.max(0, i - 3); j <= Math.min(SAMPLES - 1, i + 3); j++) { t += target[j]; c++; }
      const v = Math.min(t / c, m - BEACH - 2);
      w[i] = Math.max(0, v);
    }
    // плавные заливы: глубина меняется не быстрее 3.5 ед. на шаг (только уменьшаем, поэтому деревья по-прежнему не задеты)
    for (let i = 1; i < SAMPLES; i++) w[i] = Math.min(w[i], w[i - 1] + 3.5);
    for (let i = SAMPLES - 2; i >= 0; i--) w[i] = Math.min(w[i], w[i + 1] + 3.5);
    out.push(w);
  }
  return out;
}

function coastDepth(coast, e, s) {
  const f = Math.min(SAMPLES - 1.001, Math.max(0, s / STEP));
  const i = Math.floor(f), t = f - i;
  return coast[e][i] * (1 - t) + coast[e][i + 1] * t;
}

function segDist(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function makeLake(wr, cx, cy, r) {
  const pts = [], ph = wr() * TAU, ph2 = wr() * TAU;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    const rr = r * (0.8 + 0.12 * Math.sin(3 * a + ph) + 0.1 * Math.sin(5 * a + ph2) + 0.1 * wr());
    pts.push([cx + Math.cos(a) * rr * 1.12, cy + Math.sin(a) * rr * 0.9]);
  }
  return { cx, cy, r, pts };
}

// озеро можно ставить, если вокруг нет деревьев, брёвен и пней
function lakeFits(gap, cx, cy, r) {
  return gap(cx, cy, r * 1.3 + 40) >= r * 1.3 + 14;
}

// реки идут от моря или от озера-родника, огибают деревья и заканчиваются озером
function makeRivers(wr, noise, coast, gap, lakes) {
  const rivers = [];
  const startAng = [Math.PI / 2, -Math.PI / 2, 0, Math.PI];
  const near = (x, y) => rivers.some(rv => rv.pts.some((p, i) => i > 4 && Math.hypot(p[0] - x, p[1] - y) < 45));
  const lakeNear = (x, y, r) => lakes.some(l => Math.hypot(l.cx - x, l.cy - y) < l.r + r + 40);
  for (let attempt = 0; attempt < 400 && rivers.length < 5; attempt++) {
    let x, y, ang, startLake = null;
    if (attempt % 2 === 0) {
      const e = Math.floor(wr() * 4);
      const s = 200 + wr() * (WORLD_W - 400);
      const w = coastDepth(coast, e, s);
      if (w < 24) continue;
      [x, y] = edgePoint(e, s, w * 0.5);
      ang = startAng[e];
    } else {
      x = 160 + wr() * (WORLD_W - 320);
      y = 160 + wr() * (WORLD_H - 320);
      if (gap(x, y, 90) < 60 || lakeNear(x, y, 30)) continue;
      ang = wr() * TAU;
      startLake = makeLake(wr, x, y, 34);
    }
    const pts = [[x, y]];
    for (let i = 0; i < 120; i++) {
      const target = ang + (noise(x / 170 + attempt * 3.1, y / 170) - 0.5) * 0.9;
      let moved = false;
      for (const dev of [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95]) {
        const a = target + dev;
        const nx = x + Math.cos(a) * 12, ny = y + Math.sin(a) * 12;
        if (nx < 60 || ny < 60 || nx > WORLD_W - 60 || ny > WORLD_H - 60) continue;
        if (gap(nx, ny, 60) < RIVER_HW + 10 || near(nx, ny)) continue;
        x = nx; y = ny; ang = ang * 0.6 + a * 0.4;
        pts.push([x, y]);
        moved = true;
        break;
      }
      if (!moved) break;
    }
    const disp = Math.hypot(x - pts[0][0], y - pts[0][1]);
    if (pts.length < 16 || disp < 120 || disp < 0.55 * (pts.length - 1) * 12) continue;
    if (startLake) lakes.push(startLake);
    for (const r of [42, 34, 26]) {
      if (lakeFits(gap, x, y, r) && !lakeNear(x, y, r)) { lakes.push(makeLake(wr, x, y, r)); break; }
    }
    rivers.push({ pts, hw: RIVER_HW });
  }
  return rivers;
}

function makeWater(wr, noise, gap) {
  const coast = makeCoast(noise, gap);
  const lakes = [];
  const rivers = makeRivers(wr, noise, coast, gap, lakes);
  for (let attempt = 0; attempt < 1500 && lakes.length < 12; attempt++) {
    const r = 30 + wr() * 40;
    const x = 200 + wr() * (WORLD_W - 400), y = 200 + wr() * (WORLD_H - 400);
    if (!lakeFits(gap, x, y, r)) continue;
    if (lakes.some(l => Math.hypot(l.cx - x, l.cy - y) < l.r + r + 60)) continue;
    if (rivers.some(rv => rv.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < r + 60))) continue;
    lakes.push(makeLake(wr, x, y, r));
  }
  const isWater = (x, y) => {
    for (let e = 0; e < 4; e++) {
      const [s, d] = edgeCoords(e, x, y);
      if (d >= 0 && s >= 0 && s <= WORLD_W && d <= coastDepth(coast, e, s)) return true;
    }
    for (const rv of rivers) {
      for (let i = 0; i + 1 < rv.pts.length; i++) if (segDist(x, y, rv.pts[i], rv.pts[i + 1]) <= rv.hw) return true;
    }
    for (const l of lakes) if (inPoly(x, y, l.pts)) return true;
    return false;
  };
  return { coast, rivers, lakes, isWater };
}

// сглаженная ломаная: квадратичные кривые через середины звеньев
function smoothPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}
function strokeLine(ctx, pts, lw, col) {
  smoothPath(ctx, pts);
  ctx.lineWidth = lw;
  ctx.strokeStyle = col;
  ctx.stroke();
}
function lakePath(ctx, pts) {
  const n = pts.length;
  const mid = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(0);
  ctx.beginPath();
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 1; i <= n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i % n][0], pts[i % n][1], m[0], m[1]);
  }
  ctx.closePath();
}

// река: песчаный берег, тёмный контур, вода, светлая стрежень, расширение у устья, блики
function paintRiver(ctx, rv) {
  const hw = rv.hw, p = rv.pts, n = p.length;
  const mouth = p.slice(Math.floor(n * 0.7));
  if (mouth.length > 2) strokeLine(ctx, mouth, hw * 2 + 44, 'rgba(230,213,156,0.6)');
  strokeLine(ctx, p, hw * 2 + 22, '#e6d59c');
  strokeLine(ctx, p, hw * 2 + 14, '#b59f66');
  strokeLine(ctx, p, hw * 2 + 6, '#16405a');
  strokeLine(ctx, p, hw * 2, '#2a7fb0');
  strokeLine(ctx, p, hw * 1.2, '#4ea6d2');
  strokeLine(ctx, p, hw * 0.6, 'rgba(126,208,228,0.75)');
  if (mouth.length > 2) strokeLine(ctx, mouth, hw * 2 - 4, 'rgba(46,128,176,0.45)');
  ctx.setLineDash([10, 18]);
  strokeLine(ctx, p, 1.8, 'rgba(255,255,255,0.55)');
  ctx.setLineDash([]);
}

// озеро: песок, влажная кромка, мелководье по краю, глубокий центр, блики и пена у берега
function paintLake(ctx, l) {
  const { cx, cy, r, pts } = l;
  lakePath(ctx, pts); ctx.lineWidth = 32; ctx.strokeStyle = '#e6d59c'; ctx.stroke();
  lakePath(ctx, pts); ctx.lineWidth = 22; ctx.strokeStyle = 'rgba(150,130,80,0.45)'; ctx.stroke();
  const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.35);
  g.addColorStop(0, '#1c5d92'); g.addColorStop(0.6, '#2a82b8'); g.addColorStop(1, '#5cc6cc');
  lakePath(ctx, pts); ctx.fillStyle = g; ctx.fill();
  ctx.save();
  lakePath(ctx, pts); ctx.clip();
  lakePath(ctx, pts); ctx.lineWidth = 24; ctx.strokeStyle = 'rgba(140,226,226,0.55)'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.35, r * 0.28, r * 0.12, -0.4, 0, 6.3); ctx.fill();
  ctx.restore();
  lakePath(ctx, pts); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
  lakePath(ctx, pts); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(16,58,88,0.75)'; ctx.stroke();
}

function paintWater(ctx, water) {
  const { coast, rivers, lakes } = water;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // участки моря вдоль каждого края
  const runs = [];
  for (let e = 0; e < 4; e++) {
    const w = coast[e];
    let i = 0;
    while (i < SAMPLES) {
      if (w[i] < 1.5) { i++; continue; }
      let j = i;
      while (j + 1 < SAMPLES && w[j + 1] >= 1.5) j++;
      if (j > i) {
        const run = [], inner = [];
        for (let q = i; q <= j; q++) {
          run.push(edgePoint(e, q * STEP, w[q]));
          inner.push(edgePoint(e, q * STEP, Math.max(0, w[q] - 12)));
        }
        runs.push({ e, i, j, run, inner });
      }
      i = j + 1;
    }
  }
  // 1. песчаный пляж моря
  for (const r of runs) {
    strokeLine(ctx, r.run, BEACH * 2 + 8, '#eadba6');
    strokeLine(ctx, r.run, BEACH * 2 - 4, '#d6c288');
  }
  // 2. реки и 3. озёра
  for (const rv of rivers) paintRiver(ctx, rv);
  for (const l of lakes) paintLake(ctx, l);
  // 4. вода моря: глубина, линии волн и пена прибоя; накрывает устья рек
  for (const r of runs) {
    const o0 = edgePoint(r.e, r.i * STEP, -40), o1 = edgePoint(r.e, r.j * STEP, -40);
    smoothPath(ctx, r.run);
    ctx.lineTo(o1[0], o1[1]);
    ctx.lineTo(o0[0], o0[1]);
    ctx.closePath();
    ctx.fillStyle = '#1b5a8a';
    ctx.fill();
    ctx.save();
    ctx.clip();
    strokeLine(ctx, r.run, 120, 'rgba(46,128,176,0.55)');
    strokeLine(ctx, r.run, 66, 'rgba(72,164,204,0.55)');
    strokeLine(ctx, r.run, 30, 'rgba(126,208,228,0.6)');
    ctx.setLineDash([18, 14]);
    strokeLine(ctx, r.inner, 1.8, 'rgba(255,255,255,0.4)');
    ctx.setLineDash([]);
    ctx.restore();
    strokeLine(ctx, r.run, 7, 'rgba(16,58,88,0.85)');
    strokeLine(ctx, r.run, 3.6, 'rgba(255,255,255,0.92)');
  }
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

// ---- Дороги: грунтовые, между поселениями; широкие, с мягкими краями, колеями и камешками ----
function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] - dy / l * d, p[1] + dx / l * d];
  });
}

function paintRoads(ctx, dr, grass, forestAt, isWater, gap) {
  const towns = [];
  for (let i = 0; i < 600 && towns.length < 10; i++) {
    const x = 160 + dr() * (WORLD_W - 320), y = 160 + dr() * (WORLD_H - 320);
    if (forestAt(x, y) > 0.3 || isWater(x, y) || gap(x, y, 60) < 30) continue;
    if (towns.some(t => Math.hypot(t[0] - x, t[1] - y) < 320)) continue;
    towns.push([x, y]);
  }
  for (const [x, y] of towns) {                            // площадка у поселения
    blob(ctx, x, y, 80, '205,172,104', 0.8);
    blob(ctx, x, y, 46, '222,194,130', 0.5);
  }
  const links = [];                                        // каждая новая дорога идёт к ближайшему уже соединённому
  const joined = [0];
  while (joined.length < towns.length) {
    let best = null;
    for (const a of joined) {
      for (let b = 0; b < towns.length; b++) {
        if (joined.includes(b)) continue;
        const d = Math.hypot(towns[a][0] - towns[b][0], towns[a][1] - towns[b][1]);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
    links.push(best);
    joined.push(best.b);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const { a, b, d } of links) {
    const A = towns[a], B = towns[b];
    const n = Math.max(4, Math.round(d / 22));
    const nx = -(B[1] - A[1]) / d, ny = (B[0] - A[0]) / d;
    const amp = 55 * (0.5 + dr()), ph = dr() * 100;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const off = (grass(t * 5 + ph, ph * 0.3) - 0.5) * 2 * amp * Math.sin(Math.PI * t);
      pts.push([A[0] + (B[0] - A[0]) * t + nx * off, A[1] + (B[1] - A[1]) * t + ny * off]);
    }
    const w = 26 + dr() * 8;
    strokeLine(ctx, pts, w + 18, 'rgba(120,92,48,0.28)');       // мягкий край
    strokeLine(ctx, pts, w + 8, 'rgba(150,118,64,0.55)');
    strokeLine(ctx, pts, w + 2.5, 'rgba(78,56,28,0.6)');        // тёмная кромка
    strokeLine(ctx, pts, w, '#c9a96b');
    strokeLine(ctx, pts, w * 0.55, 'rgba(230,208,152,0.7)');    // светлая середина
    ctx.setLineDash([34, 8]);
    strokeLine(ctx, offsetLine(pts, w * 0.22), 2, 'rgba(110,80,40,0.65)');   // колеи
    strokeLine(ctx, offsetLine(pts, -w * 0.22), 2, 'rgba(110,80,40,0.65)');
    ctx.setLineDash([]);
    for (let i = 1; i < pts.length - 1; i++) {                  // камешки и комья у обочины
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

  // 3б. вода: геометрия считается заранее и использует отдельный генератор, чтобы не сдвинуть деревья
  const water = makeWater(rng((seed * 104729 + 31) >>> 0), detail, makeGap(trees, logs, stumps));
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
  paintRoads(ctx, dr, grass, forestAt, water.isWater, gap);
  paintWater(ctx, water);

  for (let i = 0, n = 0; i < 6000 && n < 700; i++) {      // кусты на опушках и полянах
    const x = dr() * WORLD_W, y = dr() * WORLD_H, f = forestAt(x, y);
    if (f > 0.55 || !dry(x, y, 8)) continue;
    n++;
    drawBush(ctx, x, y, 5 + dr() * 4, dr);
  }
  for (let i = 0, n = 0; i < 2000 && n < 24; i++) {       // валуны с мхом
    const x = dr() * WORLD_W, y = dr() * WORLD_H;
    if (forestAt(x, y) > 0.25 || !dry(x, y, 14)) continue;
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

  return { canvas, provinces, terrain: { trees, logs, stumps }, water: { coast: water.coast, rivers: water.rivers, lakes: water.lakes }, isWater: water.isWater, provinceAt, seed };
}
