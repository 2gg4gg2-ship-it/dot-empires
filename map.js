// Квадратная карта: трава, леса, брёвна и пни, сетка провинций и страны.
// Всё рисуется в текстуру векторно, поэтому деревья и границы чёткие при зуме.
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 2048;
export const WORLD_H = 2048;
export const TEX_SIZE = 3072;      // размер текстуры карты в пикселях

const GRID = 16;                   // провинций по стороне: 16 x 16 = 256
const SP = WORLD_W / GRID;         // шаг сетки в мировых px
const JIT = SP * 0.3;              // насколько сдвигаются внутренние углы
const COUNTRY_COUNT = 12;
const CITIES_PER_COUNTRY = 3;
const TREE_TRIES = 70;             // попыток посадить дерево на провинцию
const LOG_COUNT = 90;
const STUMP_COUNT = 45;

const NAMES = ['Велдания', 'Тарсия', 'Кардония', 'Орвения', 'Лиссар', 'Макрена',
  'Дравия', 'Сельмор', 'Ирвинд', 'Гальтен', 'Ордана', 'Ферания'];
const COLORS = [[178, 96, 84], [92, 140, 96], [84, 118, 178], [192, 160, 84],
  [150, 98, 160], [80, 160, 160], [172, 122, 90], [122, 152, 72],
  [160, 90, 122], [96, 112, 142], [200, 140, 110], [110, 160, 132]];

const clamp01 = v => Math.min(1, Math.max(0, v));

// Генератор случайных чисел (mulberry32): одинаковый seed, одинаковая последовательность
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Сглаженный шум (value noise), значения 0..1
function makeNoise(rand) {
  const N = 256;
  const table = Float64Array.from({ length: N * N }, () => rand());
  const fade = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = fade(x - xi), v = fade(y - yi);
    const x0 = xi & 255, y0 = yi & 255;
    const x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
    const a = table[y0 * N + x0], b = table[y0 * N + x1];
    const c = table[y1 * N + x0], d = table[y1 * N + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// Прямоугольник со скруглёнными углами (без ctx.roundRect, он есть не везде)
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Дерево сверху: тень, несколько перекрывающихся крон, блик
function drawTree(ctx, x, y, r, rand) {
  ctx.fillStyle = 'rgba(25,35,12,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.3, y + r * 0.4, r * 1.05, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  const s = 0.85 + rand() * 0.3;
  for (let n = 0; n < 4; n++) {
    const a = rand() * Math.PI * 2, d = rand() * r * 0.4;
    ctx.fillStyle = `rgb(${Math.round(34 * s)},${Math.round(88 * s)},${Math.round(36 * s)})`;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.62 + rand() * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(190,240,140,0.35)';
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

// Бревно: тень, тело, светлая полоса сверху
function drawLog(ctx, x, y, len, w, ang) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(25,35,12,0.3)';
  rr(ctx, -len / 2 + 3, -w / 2 + 4, len, w, w / 2);
  ctx.fill();
  ctx.fillStyle = '#7b4f2c';
  rr(ctx, -len / 2, -w / 2, len, w, w / 2);
  ctx.fill();
  ctx.fillStyle = '#b07a44';
  rr(ctx, -len / 2 + 3, -w / 2 + 2, len - 6, w * 0.35, w * 0.17);
  ctx.fill();
  ctx.restore();
}

// Пень: тень, срез с кольцами
function drawStump(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(25,35,12,0.3)';
  ctx.beginPath();
  ctx.arc(x + 3, y + 4, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7b4f2c';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b07a44';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4e3018';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.35, 0, Math.PI * 2);
  ctx.stroke();
}

export function generateMap(seed = 12345, texSize = TEX_SIZE) {
  const rand = rng(seed);
  const noise = makeNoise(rand);     // крупный шум: где лес
  const detail = makeNoise(rand);    // мелкий шум: неровные края леса
  const grass = makeNoise(rand);     // шум травы
  const W = GRID + 1;
  const dist2 = (a, b) => (a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2;

  // 1. углы сетки: внутренние сдвигаются, края и углы остаются прямыми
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
        q,
        cx: (q[0].x + q[1].x + q[2].x + q[3].x) / 4,
        cy: (q[0].y + q[1].y + q[2].y + q[3].y) / 4,
        shade: 0.94 + rand() * 0.12,
        country: 0,
      });
    }
  }

  // 3. страны: стартовые провинции как можно дальше друг от друга
  const seeds = [provinces[Math.floor(rand() * provinces.length)]];
  while (seeds.length < COUNTRY_COUNT) {
    let best = null, bestD = -1;
    for (const p of provinces) {
      const d = Math.min(...seeds.map(s => dist2(p, s)));
      if (d > bestD) { bestD = d; best = p; }
    }
    seeds.push(best);
  }
  const countries = seeds.map((s, i) => ({
    id: i, name: NAMES[i], color: COLORS[i], seed: s, label: null,
    weight: 0.85 + rand() * 0.3,
  }));
  for (const p of provinces) {
    let best = 0, bestD = Infinity;
    countries.forEach((c, i) => {
      const d = dist2(p, c.seed) * c.weight;
      if (d < bestD) { bestD = d; best = i; }
    });
    p.country = best;
  }

  // 4. лес: плотность 0..1 в любой точке карты
  const forestAt = (x, y) => {
    const big = noise(x / WORLD_W * 4, y / WORLD_H * 4);
    const fine = detail(x / WORLD_W * 12, y / WORLD_H * 12);
    return clamp01((0.7 * big + 0.3 * fine - 0.5) / 0.2);
  };

  // деревья: случайные точки внутри провинций, шанс зависит от густоты леса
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
  trees.sort((a, b) => a.y - b.y); // сверху вниз, чтобы нижние деревья перекрывали верхние

  // брёвна и пни ставятся на открытых местах
  const logs = [];
  for (let t = 0; t < LOG_COUNT * 20 && logs.length < LOG_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) {
      logs.push({ x, y, len: 40 + rand() * 40, w: 12 + rand() * 5, ang: rand() * Math.PI });
    }
  }
  const stumps = [];
  for (let t = 0; t < STUMP_COUNT * 20 && stumps.length < STUMP_COUNT; t++) {
    const x = rand() * WORLD_W, y = rand() * WORLD_H;
    if (forestAt(x, y) < 0.3) stumps.push({ x, y, r: 9 + rand() * 4 });
  }

  // 5. трава: маленькая текстура с шумом, растягивается на весь мир
  const TILE = 256;
  const gc = document.createElement('canvas');
  gc.width = TILE;
  gc.height = TILE;
  const gctx = gc.getContext('2d');
  const gi = gctx.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const v = 0.6 * grass(x / TILE * 6, y / TILE * 6) + 0.4 * grass(x / TILE * 24 + 9, y / TILE * 24 + 9);
      const t = clamp01((v - 0.3) / 0.4);
      const o = (y * TILE + x) * 4;
      gi.data[o] = 140 + 40 * t;
      gi.data[o + 1] = 140 + 42 * t;
      gi.data[o + 2] = 48 + 22 * t;
      gi.data[o + 3] = 255;
    }
  }
  gctx.putImageData(gi, 0, 0);

  // 6. рисование в текстуру
  const k = texSize / WORLD_W;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingEnabled = true;

  ctx.drawImage(gc, 0, 0, WORLD_W, WORLD_H);

  for (const l of logs) drawLog(ctx, l.x, l.y, l.len, l.w, l.ang);
  for (const s of stumps) drawStump(ctx, s.x, s.y, s.r);
  for (const t of trees) drawTree(ctx, t.x, t.y, t.r, rand);

  const path = q => {
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    for (let n = 1; n < 4; n++) ctx.lineTo(q[n].x, q[n].y);
    ctx.closePath();
  };

  // подкраска стран поверх местности
  ctx.globalAlpha = 0.22;
  for (const p of provinces) {
    const [r, g, b] = countries[p.country].color;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    path(p.q);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // тонкие линии провинций
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 1.2;
  for (const p of provinces) {
    path(p.q);
    ctx.stroke();
  }

  // границы стран: общие стороны соседних провинций из разных стран
  ctx.strokeStyle = 'rgba(10,10,18,0.9)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  const edge = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const p = provinces[j * GRID + i];
      if (i + 1 < GRID && provinces[j * GRID + i + 1].country !== p.country) {
        edge(p.q[1], p.q[2]);
      }
      if (j + 1 < GRID && provinces[(j + 1) * GRID + i].country !== p.country) {
        edge(p.q[3], p.q[2]);
      }
    }
  }

  // рамка всей карты
  ctx.lineWidth = 10;
  ctx.strokeRect(0, 0, WORLD_W, WORLD_H);

  // подписи стран: провинция, ближайшая к среднему центру её провинций
  countries.forEach((c, ci) => {
    const mine = provinces.filter(p => p.country === ci);
    if (!mine.length) return;
    const mx = mine.reduce((s, p) => s + p.cx, 0) / mine.length;
    const my = mine.reduce((s, p) => s + p.cy, 0) / mine.length;
    let best = mine[0], bestD = Infinity;
    for (const p of mine) {
      const d = (p.cx - mx) ** 2 + (p.cy - my) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    c.label = { x: best.cx, y: best.cy };
  });

  // города: столица в начальной провинции страны, остальные случайные
  const cities = [];
  countries.forEach((c, ci) => {
    cities.push({ x: c.seed.cx, y: c.seed.cy, country: ci, capital: true });
    const others = provinces.filter(p => p.country === ci && p !== c.seed);
    for (let n = 0; n < CITIES_PER_COUNTRY && others.length; n++) {
      const [p] = others.splice(Math.floor(rand() * others.length), 1);
      cities.push({ x: p.cx, y: p.cy, country: ci, capital: false });
    }
  });

  for (const city of cities) {
    ctx.beginPath();
    ctx.arc(city.x, city.y, city.capital ? 16 : 10, 0, Math.PI * 2);
    ctx.fillStyle = city.capital ? '#ffd45a' : '#f2f2f2';
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.fillStyle = '#ffffff';
  for (const c of countries) {
    if (!c.label) continue;
    ctx.strokeText(c.name, c.label.x, c.label.y);
    ctx.fillText(c.name, c.label.x, c.label.y);
  }

  // страна под точкой мира (-1 = вне карты): ближайшая провинция
  const countryAt = (wx, wy) => {
    if (wx < 0 || wy < 0 || wx > WORLD_W || wy > WORLD_H) return -1;
    let best = provinces[0], bestD = Infinity;
    for (const p of provinces) {
      const d = (p.cx - wx) ** 2 + (p.cy - wy) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best.country;
  };

  const stats = { trees: trees.length, logs: logs.length, stumps: stumps.length };
  return { canvas, countries, cities, countryAt, stats, terrain: { trees, logs, stumps } };
}
