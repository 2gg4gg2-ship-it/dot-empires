// Стратегический слой: страны, столицы, владельцы провинций, время и расширение. Без DOM.
import { GRID } from './map.js';

export const DAY_LENGTH = 2.5;        // реальных секунд на игровой день при скорости 1
export const EXPAND_EVERY = 2;        // раз в столько дней страны занимают соседние земли
export const CAPITAL_MIN_DIST = 260;  // минимальное расстояние между столицами
export const CLAIM_RADIUS = 330;      // стартовые владения вокруг столицы
export const COUNTRY_COUNT = 12;

export const NAMES = ['Велдания', 'Тарсия', 'Кардония', 'Орвения', 'Лиссар', 'Макрена',
  'Дравия', 'Сельмор', 'Ирвинд', 'Гальтен', 'Ордана', 'Ферания'];
// 0 — игрок (голубой), остальные — ИИ
export const COLORS = [
  [79, 195, 247], [239, 83, 80], [102, 187, 106], [255, 202, 40], [171, 71, 188],
  [38, 198, 218], [255, 138, 101], [156, 204, 101], [236, 64, 122], [92, 107, 192],
  [255, 213, 79], [141, 110, 99],
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cy - b.cy);

export function createStrategy(seed, provinces) {
  return {
    seed,
    provinces,
    rand: rng(seed + 7),
    phase: 'pick',                                   // pick — выбор столицы, время стоит; play — игра
    countries: [],
    owner: new Int16Array(provinces.length).fill(-1), // -1 — ничья земля
    day: 1,
    acc: 0,
    speed: 0,                                        // 0 — пауза, 1..3 — скорость
    version: 0,                                      // растёт при каждом изменении владений
  };
}

// Соседние провинции (8 направлений) по сетке
function neighbors(st, idx) {
  const p = st.provinces[idx];
  const out = [];
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = p.i + di, j = p.j + dj;
      if (i >= 0 && j >= 0 && i < GRID && j < GRID) out.push(j * GRID + i);
    }
  }
  return out;
}

// Случайная провинция, далёкая от занятых; если таких нет, самая далёкая из свободных
function pickFree(st, taken) {
  const cands = [];
  let far = -1, farM = -1;
  for (let c = 0; c < st.provinces.length; c++) {
    if (taken.includes(c)) continue;
    const m = Math.min(...taken.map(k => dist(st.provinces[c], st.provinces[k])));
    if (m >= CAPITAL_MIN_DIST) cands.push(c);
    if (m > farM) { farM = m; far = c; }
  }
  return cands.length ? cands[Math.floor(st.rand() * cands.length)] : far;
}

function assignTerritory(st) {
  st.owner.fill(-1);
  st.provinces.forEach((p, idx) => {
    let best = -1, bd = Infinity;
    for (const c of st.countries) {
      const d = dist(p, st.provinces[c.capital]);
      if (d < bd) { bd = d; best = c.id; }
    }
    if (bd <= CLAIM_RADIUS) st.owner[idx] = best;
  });
  for (const c of st.countries) st.owner[c.capital] = c.id;
  st.version++;
}

// Каждая страна занимает одну свободную соседнюю провинцию, ближайшую к своей столице
function expand(st) {
  const ids = st.countries.map(c => c.id);
  for (let k = ids.length - 1; k > 0; k--) {
    const j = Math.floor(st.rand() * (k + 1));
    [ids[k], ids[j]] = [ids[j], ids[k]];
  }
  for (const id of ids) {
    const cap = st.provinces[st.countries[id].capital];
    let best = -1, bd = Infinity;
    for (let p = 0; p < st.provinces.length; p++) {
      if (st.owner[p] !== -1) continue;
      if (!neighbors(st, p).some(q => st.owner[q] === id)) continue;
      const d = dist(st.provinces[p], cap);
      if (d < bd) { bd = d; best = p; }
    }
    if (best >= 0) st.owner[best] = id;
  }
  st.version++;
}

// Игрок выбирает столицу, ИИ-страны ставят свои столицы в случайном порядке. Потом время идёт.
export function pickCapital(st, idx) {
  if (st.phase !== 'pick') return false;
  const order = [];
  for (let i = 1; i < COUNTRY_COUNT; i++) order.push(i);
  for (let k = order.length - 1; k > 0; k--) {
    const j = Math.floor(st.rand() * (k + 1));
    [order[k], order[j]] = [order[j], order[k]];
  }
  const caps = new Array(COUNTRY_COUNT);
  const taken = [idx];
  caps[0] = idx;
  for (const id of order) {
    const p = pickFree(st, taken);
    taken.push(p);
    caps[id] = p;
  }
  st.countries = caps.map((capital, id) => ({
    id, name: NAMES[id], color: COLORS[id], capital, player: id === 0,
  }));
  assignTerritory(st);
  st.phase = 'play';
  st.speed = 1;
  return true;
}

export function setSpeed(st, speed) {
  if (st.phase === 'play') st.speed = speed;
}

export function tick(st, dt, onDay) {
  if (st.phase !== 'play' || st.speed <= 0) return;
  st.acc += dt * st.speed;
  while (st.acc >= DAY_LENGTH) {
    st.acc -= DAY_LENGTH;
    st.day++;
    if (st.day % EXPAND_EVERY === 0) expand(st);
    if (onDay) onDay(st.day);
  }
}

export function ownedBy(st, id) {
  let n = 0;
  for (const o of st.owner) if (o === id) n++;
  return n;
}

export function countryAt(st, idx) {
  const o = st.owner[idx];
  return o < 0 ? null : st.countries[o];
}
