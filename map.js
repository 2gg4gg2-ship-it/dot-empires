// Генерация мира: суша, провинции, страны и города. Всё считается из seed,
// поэтому одинаковый seed даёт одинаковую карту (это понадобится для сети).

export const WORLD_W = 4096;
export const WORLD_H = 2560;

const GRID_W = 512;
const GRID_H = 320;
const CELL = WORLD_W / GRID_W;       // мировых px на одну клетку сетки
const PROVINCE_COUNT = 240;
const COUNTRY_COUNT = 12;
const CITIES_PER_COUNTRY = 3;
const SEA_LEVEL = 0.55;              // порог суши, подобран тестом (~45% суши)

const NAMES = ['Велдания', 'Тарсия', 'Кардония', 'Орвения', 'Лиссар', 'Макрена',
  'Дравия', 'Сельмор', 'Ирвинд', 'Гальтен', 'Ордана', 'Ферания'];
const COLORS = [[178, 96, 84], [92, 140, 96], [84, 118, 178], [192, 160, 84],
  [150, 98, 160], [80, 160, 160], [172, 122, 90], [122, 152, 72],
  [160, 90, 122], [96, 112, 142], [200, 140, 110], [110, 160, 132]];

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

export function generateMap(texW = WORLD_W, seed = 12345) {
  const rand = rng(seed);
  const noise = makeNoise(rand);
  const warpX = makeNoise(rand);
  const warpY = makeNoise(rand);
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  // 1. высота и суша
  const height = new Float32Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const nx = (x * 5) / GRID_W, ny = (y * 5) / GRID_W;
      height[y * GRID_W + x] =
        0.5 * noise(nx, ny) +
        0.3 * noise(nx * 2 + 17, ny * 2 + 17) +
        0.2 * noise(nx * 4 + 53, ny * 4 + 53);
    }
  }
  const H = (x, y) =>
    height[Math.min(GRID_H - 1, Math.max(0, y)) * GRID_W + Math.min(GRID_W - 1, Math.max(0, x))];

  const landCells = [];
  for (let i = 0; i < height.length; i++) if (height[i] > SEA_LEVEL) landCells.push(i);

  // 2. провинции: случайные точки на суше
  const provinces = [];
  for (let i = 0; i < PROVINCE_COUNT; i++) {
    const c = landCells[Math.floor(rand() * landCells.length)];
    provinces.push({
      x: ((c % GRID_W) + 0.5) * CELL,
      y: (Math.floor(c / GRID_W) + 0.5) * CELL,
      weight: 0.8 + rand() * 0.5,    // разный размер провинций
      shade: 0.92 + rand() * 0.16,   // оттенок, чтобы провинции различались
      country: 0,
    });
  }

  // 3. страны: стартовые точки разносятся как можно дальше друг от друга
  const seeds = [provinces[Math.floor(rand() * PROVINCE_COUNT)]];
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
  }));
  for (const p of provinces) {
    let best = 0, bestD = Infinity;
    countries.forEach((c, i) => {
      const d = dist2(p, c.seed);
      if (d < bestD) { bestD = d; best = i; }
    });
    p.country = best;
  }

  // 4. клетки: суша относится к ближайшей провинции, границы искажены шумом
  const cellProv = new Int16Array(GRID_W * GRID_H).fill(-1);
  const cellCountry = new Int8Array(GRID_W * GRID_H).fill(-1);
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x;
      if (height[i] <= SEA_LEVEL) continue;
      const px = (x + 0.5) * CELL + (warpX(x * 0.05, y * 0.05) - 0.5) * 120;
      const py = (y + 0.5) * CELL + (warpY(x * 0.05, y * 0.05) - 0.5) * 120;
      let best = 0, bestD = Infinity;
      for (let p = 0; p < PROVINCE_COUNT; p++) {
        const pr = provinces[p];
        const dx = px - pr.x, dy = py - pr.y;
        const d = (dx * dx + dy * dy) * pr.weight;
        if (d < bestD) { bestD = d; best = p; }
      }
      cellProv[i] = best;
      cellCountry[i] = provinces[best].country;
    }
  }

  // 5. базовый цвет: вода по глубине, суша с освещением с северо-запада
  const grid = document.createElement('canvas');
  grid.width = GRID_W;
  grid.height = GRID_H;
  const gctx = grid.getContext('2d');
  const img = gctx.createImageData(GRID_W, GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x, o = i * 4, h = height[i];
      let r, g, b;
      if (cellProv[i] < 0) {
        const t = Math.min(1, (SEA_LEVEL - h) * 5); // 0 у берега, 1 на глубине
        r = 90 - 70 * t; g = 150 - 100 * t; b = 170 - 80 * t;
      } else {
        const pr = provinces[cellProv[i]];
        const [cr, cg, cb] = COLORS[pr.country];
        const shade = Math.min(1.2, Math.max(0.75, 1 + 6 * (H(x + 1, y + 1) - H(x - 1, y - 1))));
        const lift = Math.max(0, (h - SEA_LEVEL) * 60); // высокие места светлее
        r = cr * shade * pr.shade + lift;
        g = cg * shade * pr.shade + lift;
        b = cb * shade * pr.shade + lift;
      }
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  gctx.putImageData(img, 0, 0);

  // 6. итоговая текстура: растянутая база, границы, подписи, города
  const k = texW / WORLD_W;
  const canvas = document.createElement('canvas');
  canvas.width = texW;
  canvas.height = Math.round(WORLD_H * k);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(grid, 0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0); // дальше рисуем в мировых координатах

  // тонкие границы провинций
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x, p = cellProv[i];
      if (p < 0) continue;
      if (x + 1 < GRID_W && cellProv[i + 1] >= 0 && cellProv[i + 1] !== p)
        ctx.fillRect((x + 1) * CELL - 0.5, y * CELL, 1, CELL);
      if (y + 1 < GRID_H && cellProv[i + GRID_W] >= 0 && cellProv[i + GRID_W] !== p)
        ctx.fillRect(x * CELL, (y + 1) * CELL - 0.5, CELL, 1);
    }
  }

  // толстые границы стран
  ctx.fillStyle = 'rgba(12,12,20,0.85)';
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x, c = cellCountry[i];
      if (c < 0) continue;
      if (x + 1 < GRID_W && cellCountry[i + 1] >= 0 && cellCountry[i + 1] !== c)
        ctx.fillRect((x + 1) * CELL - 2.5, y * CELL, 5, CELL);
      if (y + 1 < GRID_H && cellCountry[i + GRID_W] >= 0 && cellCountry[i + GRID_W] !== c)
        ctx.fillRect(x * CELL, (y + 1) * CELL - 2.5, CELL, 5);
    }
  }

  // центр страны: ближайшая к среднему её клетка (чтобы подпись лежала на суше)
  const sums = countries.map(() => ({ x: 0, y: 0, n: 0 }));
  for (let i = 0; i < cellCountry.length; i++) {
    const c = cellCountry[i];
    if (c < 0) continue;
    sums[c].x += i % GRID_W;
    sums[c].y += Math.floor(i / GRID_W);
    sums[c].n++;
  }
  countries.forEach((c, ci) => {
    const s = sums[ci];
    if (!s.n) return;
    const mx = s.x / s.n, my = s.y / s.n;
    let best = null, bestD = Infinity;
    for (let i = 0; i < cellCountry.length; i++) {
      if (cellCountry[i] !== ci) continue;
      const x = i % GRID_W, y = Math.floor(i / GRID_W);
      const d = (x - mx) ** 2 + (y - my) ** 2;
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
    c.label = { x: (best.x + 0.5) * CELL, y: (best.y + 0.5) * CELL };
  });

  // города: столица в начальной точке страны, остальные случайные провинции
  const cities = [];
  countries.forEach((c, ci) => {
    cities.push({ x: c.seed.x, y: c.seed.y, country: ci, capital: true });
    const others = provinces.filter(p => p.country === ci && p !== c.seed);
    for (let n = 0; n < CITIES_PER_COUNTRY && others.length; n++) {
      const [p] = others.splice(Math.floor(rand() * others.length), 1);
      cities.push({ x: p.x, y: p.y, country: ci, capital: false });
    }
  });

  for (const city of cities) {
    ctx.beginPath();
    ctx.arc(city.x, city.y, city.capital ? 14 : 9, 0, Math.PI * 2);
    ctx.fillStyle = city.capital ? '#ffd45a' : '#f2f2f2';
    ctx.strokeStyle = '#1b1b1b';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = 'bold 100px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.fillStyle = '#ffffff';
  for (const c of countries) {
    if (!c.label) continue;
    ctx.strokeText(c.name, c.label.x, c.label.y);
    ctx.fillText(c.name, c.label.x, c.label.y);
  }

  // страна под точкой мира (-1 = море)
  const countryAt = (wx, wy) => {
    const x = Math.floor(wx / CELL), y = Math.floor(wy / CELL);
    if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return -1;
    return cellCountry[y * GRID_W + x];
  };

  return { canvas, countries, cities, countryAt };
}
