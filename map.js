// Квадратная карта: сетка провинций с неровными линиями, страны — группы провинций.
// Рисуется векторно, поэтому границы остаются чёткими при любом зуме.
// Одинаковый seed даёт одинаковую карту.

export const WORLD_W = 2048;
export const WORLD_H = 2048;
export const TEX_SIZE = 3072;      // размер текстуры карты в пикселях

const GRID = 16;                   // провинций по стороне: 16 x 16 = 256
const SP = WORLD_W / GRID;         // шаг сетки в мировых px
const JIT = SP * 0.3;              // насколько сдвигаются внутренние углы
const COUNTRY_COUNT = 12;
const CITIES_PER_COUNTRY = 3;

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

export function generateMap(seed = 12345, texSize = TEX_SIZE) {
  const rand = rng(seed);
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
    weight: 0.85 + rand() * 0.3,   // разный размер стран
  }));
  for (const p of provinces) {
    let best = 0, bestD = Infinity;
    countries.forEach((c, i) => {
      const d = dist2(p, c.seed) * c.weight;
      if (d < bestD) { bestD = d; best = i; }
    });
    p.country = best;
  }

  // 4. рисование в текстуру: провинции, границы, рамка, подписи, города
  const k = texSize / WORLD_W;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);

  const path = q => {
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    for (let n = 1; n < 4; n++) ctx.lineTo(q[n].x, q[n].y);
    ctx.closePath();
  };

  for (const p of provinces) {
    const [r, g, b] = countries[p.country].color;
    const f = p.shade;
    ctx.fillStyle = `rgb(${Math.min(255, Math.round(r * f))},${Math.min(255, Math.round(g * f))},${Math.min(255, Math.round(b * f))})`;
    path(p.q);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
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

  // подпись страны: провинция, ближайшая к среднему центру её провинций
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

  return { canvas, countries, cities, countryAt };
}
