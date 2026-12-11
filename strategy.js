// Стратегический слой: страны, столицы, владельцы провинций, время и расширение. Без DOM.
import { GRID } from './map.js?v=400';
import { createDiplomacy, tick as tickDiplomacy, DAY_SEC } from './diplomacy.js?v=400';

export const DAY_LENGTH = DAY_SEC;    // реальных секунд на игровой день при скорости 1 (3.0; 1.5 на 2x, 0.3 на ×10)
export const EXPAND_EVERY = 2;        // раз в столько дней страны занимают соседние земли
export const CAPITAL_MIN_DIST = 1500; // столицы не ближе друг к другу
export const CAPITAL_MAX_DIST = 2400; // пробуем сначала такую дистанцию, затем уменьшаем до минимума
export const CLAIM_RADIUS = 330;      // стартовые владения вокруг столицы
export const MIN_BOTS = 9;            // вместе с игроком 10–14 государств
export const MAX_BOTS = 13;

export const NAMES = ['Велдания', 'Тарсия', 'Кардония', 'Орвения', 'Лиссар', 'Макрена',
  'Дравия', 'Сельмор', 'Ирвинд', 'Гальтен', 'Ордана', 'Ферания', 'Нордрин', 'Азмирия'];
export const COLORS = [   // приглушённые геральдические цвета; 0 — игрок (тёмный индиго)
  [34, 58, 94], [122, 32, 32], [140, 98, 35], [35, 75, 52], [90, 38, 66],
  [46, 90, 94], [122, 65, 32], [90, 90, 38], [62, 58, 94], [90, 74, 58],
  [110, 48, 54], [74, 85, 96], [96, 52, 100], [58, 96, 70],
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

export function createStrategy(seed, provinces, canSettle = () => true) {
  return {
    canSettle,
    seed,
    provinces,
    rand: rng(seed + 7),
    phase: 'pick',                                   // pick — выбор столицы, время стоит; play — игра
    countries: [],
    owner: new Int16Array(provinces.length).fill(-1), // -1 — ничья земля
    day: 1,
    acc: 0,
    speed: 0,
    version: 0,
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

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Столицы ботов: случайные точки пригодной суши (любой материк и обитаемый остров). Начинаем с дистанции
// CAPITAL_MAX_DIST и уменьшаем до CAPITAL_MIN_DIST, пока не наберётся нужное число; берём лучший набор.
export function placeBots(st, first, want) {
  const span = Math.sqrt(st.provinces.length) * 128;
  let best = [first];
  for (let R = CAPITAL_MAX_DIST; R >= CAPITAL_MIN_DIST && best.length <= want; R -= 100) {
    for (let attempt = 0; attempt < 6 && best.length <= want; attempt++) {
      const list = [first];
      for (let t = 0; t < 6000 && list.length <= want; t++) {
        const p = { x: st.rand() * span, y: st.rand() * span };
        if (st.canSettle(p.x, p.y) && list.every(q => gap(p, q) >= R)) list.push(p);
      }
      if (list.length > best.length) best = list;
    }
  }
  return best;
}

function assignTerritory(st) {
  st.owner.fill(-1);
  st.provinces.forEach((p, idx) => {
    if (!p.land) return;                             // море не владение
    let best = -1, bd = Infinity;
    for (const c of st.countries) {
      const d = Math.hypot(p.cx - c.x, p.cy - c.y);
      if (d < bd) { bd = d; best = c.id; }
    }
    if (bd <= CLAIM_RADIUS) st.owner[idx] = best;
  });
  for (const c of st.countries) st.owner[c.capital] = c.id;
  st.version++;
}

// Каждая страна занимает одну свободную соседнюю провинцию суши, ближайшую к своей столице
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
      if (st.owner[p] !== -1 || !st.provinces[p].land) continue;
      if (!neighbors(st, p).some(q => st.owner[q] === id)) continue;
      const d = dist(st.provinces[p], cap);
      if (d < bd) { bd = d; best = p; }
    }
    if (best >= 0) st.owner[best] = id;
  }
  st.version++;
}

// Игрок основывает столицу в точке клика, одновременно появляются столицы ботов. Потом время идёт.
export function pickCapital(st, point) {
  if (st.phase !== 'pick' || !point || !st.canSettle(point.x, point.y)) return false;
  const want = MIN_BOTS + Math.floor(st.rand() * (MAX_BOTS - MIN_BOTS + 1));
  const at = (x, y) => st.provinces.reduce((b, p) => (Math.hypot(p.cx - x, p.cy - y) < Math.hypot(b.cx - x, b.cy - y) ? p : b)).index;
  st.countries = placeBots(st, { x: point.x, y: point.y }, want).map((p, id) => ({
    id, name: NAMES[id], color: COLORS[id], x: p.x, y: p.y, capital: at(p.x, p.y), player: id === 0,
  }));
  assignTerritory(st);
  st.dip = createDiplomacy(st.countries.length, st.seed);
  st.phase = 'play';
  st.speed = 1;
  return true;
}

export function setSpeed(st, speed) {
  if (st.phase === 'play') st.speed = speed;               // 0 — пауза, 1x, 2x, 3x
}

// Расширение границ вокруг нового города: свободные провинции в радиусе r отходят стране id
export function claimAround(st, id, x, y, r) {
  let n = 0;
  st.provinces.forEach((p, idx) => {
    if (!p.land || st.owner[idx] !== -1) return;
    if (Math.hypot(p.cx - x, p.cy - y) <= r) { st.owner[idx] = id; n++; }
  });
  if (n) st.version++;
  return n;
}

export function tick(st, dt, onDay) {
  if (st.phase !== 'play' || st.speed <= 0) return;
  st.acc += dt * st.speed;
  if (st.dip) tickDiplomacy(st.dip, dt * st.speed);   // таймеры дипломатии: реальное время * скорость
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
