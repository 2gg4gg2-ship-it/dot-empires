// Мир на общей карте: здания в любой точке своих земель, отряды точек, поиск пути по суше и дорогам,
// бой отрядов и поведение ботов. Чистая логика + правка местности под фундаментом (деревья, земля).
import { WORLD_W, WORLD_H } from './map.js';
import { planBranch, drawBranch, BUILD_ZONE, TREE_GAP } from './roads.js';
import { BUILDING_SCALE, K3, BUILD_WATER, BUILD_GAP, BOT_GAP, BUILD_RING, START_BUILDINGS, BUILD_MOUNT, BUILD_ROAD, BUILD_TREE, CASTLE_CLEAR } from './scale.js';
import { dropBank } from './water.js';
import { rockNear } from './mountains.js';
import {
  BUILDINGS, ORDER, TROOPS, TROOP_ORDER, addBuilding, buildCost, canPay, pay, lacking, countKind, canUpgrade, upgrade,
  barracksLevel, armyCap, dailyIncome, stepDay, levelCap,
} from './economy.js';

const TAU = Math.PI * 2;
export const BUILD_SPACING = BUILD_GAP;       // минимальное расстояние между зданиями города: 40 (допустимо 36–45)
export const CAPITAL_CLEAR = CASTLE_CLEAR;             // и до замка столицы: частокол 61 + площадка 26 + запас
export const WATER_CLEAR = BUILD_WATER;       // отступ центра здания от реки, озера и моря: 52 (48–55)
export const ROAD_CLEAR = BUILD_ROAD;  // осевая линия главного тракта дальше 65 px от постройки
export const PATH_CLEAR = 10 * K3;   // новое здание не встаёт поверх чужой тропинки
export const BOT_SPACING = BOT_GAP;  // бот ставит свои здания не ближе друг к другу: 45 (36–45)
export const BOT_RING = BUILD_RING;  // кольцо деревни вокруг замка: 95–220
export const BOT_MAX_BUILDINGS = 9;  // и не больше стольких зданий на страну
const BOT_BUILD_EVERY = [6, 8];      // бот строит не чаще раза в 6–8 игровых дней

// n — точек в отряде, hp — прочность одной точки, dps — урон точки в секунду, dot — радиус точки
export const TYPES = {
  infantry:  { name: 'Пехота',     n: 20, hp: 10,  dps: 2.2, range: 70,  speed: 45, armor: 0,   dot: 7 },
  sniper:    { name: 'Снайперы',   n: 6,  hp: 6,   dps: 4.5, range: 200, speed: 32, armor: 0,   dot: 5.5 },
  cavalry:   { name: 'Конница',    n: 8,  hp: 14,  dps: 3.2, range: 36,  speed: 105, armor: 0,  dot: 8 },
  artillery: { name: 'Артиллерия', n: 3,  hp: 30,  dps: 9,   range: 260, speed: 22, armor: 0.1, dot: 10 },
  tank:      { name: 'Танк',       n: 2,  hp: 120, dps: 10,  range: 110, speed: 38, armor: 0.5, dot: 13 },
};
export const count = s => (s.hp > 0 ? Math.max(1, Math.ceil(s.hp / TYPES[s.type].hp)) : 0);
const SPEED_K = 1.5;   // карта большая: отряды идут быстрее, чем в тестовом бою

export function createWorld() {
  return { squads: [], nextSquad: 1, caps: [], treeBoxes: [] };
}

// ---------- стройка ----------

const segDist = (x, y, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
};

// есть ли дорога (а значит и мост: мосты стоят на дорогах) ближе r от точки
export function nearRoad(map, x, y, r, list = map.terrain.roads) {
  for (const rd of list || []) {
    const b = rd.bb;
    if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) continue;
    for (let i = 0; i + 1 < rd.pts.length; i++) if (segDist(x, y, rd.pts[i], rd.pts[i + 1]) <= r) return true;
  }
  return false;
}

// Можно ли поставить здание в точку (x, y) стране owner. Ресурсы здесь не трогаются.
export function placeCheck(map, st, econs, W, owner, x, y) {
  if (x < 24 || y < 24 || x > WORLD_W - 24 || y > WORLD_H - 24) return { ok: false, reason: 'За краем карты' };
  const nav = map.nav, cell = nav.cellOf(x, y);
  if (!nav.inMain(x, y)) return { ok: false, reason: 'Здесь вода или берег' };
  if (!map.geo.buildable(x, y)) return { ok: false, reason: 'Строить можно только на равнине' };
  if (nav.river[cell] || map.geo.water.nearWater(x, y, WATER_CLEAR)) return { ok: false, reason: 'Рядом вода: строить нельзя' };
  if (nearRoad(map, x, y, ROAD_CLEAR)) return { ok: false, reason: 'Рядом дорога или мост' };
  if (rockNear(map.T, x, y, BUILD_MOUNT, 0.79) || rockNear(map.T, x, y, 40, 0.72)) return { ok: false, reason: 'Слишком близко к горам или скалам' };
  if (nearRoad(map, x, y, PATH_CLEAR, map.terrain.paths)) return { ok: false, reason: 'Здесь проходит тропинка' };
  if (st.owner[map.provinceAt(x, y)] !== owner) return { ok: false, reason: 'Строить можно только на своей земле' };
  for (const c of W.caps) {
    if (Math.hypot(c.x - x, c.y - y) < CAPITAL_CLEAR) return { ok: false, reason: 'Слишком близко к столице' };
    if (Math.abs(x - c.x) < 45 && y > c.y && y < c.y + 150) return { ok: false, reason: 'Здесь выход из замка' };   // мост и прямой участок дороги
  }
  for (const e of econs) for (const b of e.buildings) if (Math.hypot(b.x - x, b.y - y) < BUILD_SPACING) return { ok: false, reason: 'Место занято другим зданием' };
  return { ok: true };
}

// Под фундаментом убираем деревья и кладём утоптанную землю (брёвна и камни закрываются пятном)
function clearGround(map, W, x, y) {
  const box = [x - BUILD_TREE, y - BUILD_TREE, x + BUILD_TREE, y + BUILD_TREE];
  map.cutTrees(box, t => Math.hypot(t.x - x, t.y - y) < BUILD_TREE);
  W.treeBoxes.push(box);
  map.paint([x - 80, y - 80, x + 80, y + 80], c => {
    c.save(); c.translate(x, y); c.scale(BUILDING_SCALE * 2, BUILDING_SCALE * 2);
    const g = c.createRadialGradient(0, 0, 8, 0, 0, 54);
    g.addColorStop(0, 'rgba(150,122,74,0.96)');
    g.addColorStop(0.62, 'rgba(136,114,66,0.86)');
    g.addColorStop(1, 'rgba(126,128,64,0)');
    c.fillStyle = g;
    c.beginPath(); c.ellipse(0, 0, 56, 50, 0, 0, TAU); c.fill();
    let a = (Math.round(x * 31 + y * 17) >>> 0) || 1;
    const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
    for (let i = 0; i < 46; i++) {
      const ang = r() * TAU, d = Math.sqrt(r()) * 44;
      c.fillStyle = r() > 0.5 ? 'rgba(104,82,46,0.45)' : 'rgba(196,170,114,0.4)';
      c.beginPath(); c.arc(Math.cos(ang) * d, Math.sin(ang) * d * 0.9, 0.8 + r() * 1.6, 0, TAU); c.fill();
    }
    c.restore();
  });
}

export function placeBuilding(map, st, econs, W, owner, kind, x, y) {
  const chk = placeCheck(map, st, econs, W, owner, x, y);
  if (!chk.ok) return chk;                                  // запрещённое место: ресурсы не списываются
  const econ = econs[owner], cost = buildCost(econ, kind);
  if (!canPay(econ, cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, cost).replace('не хватает: ', '') };
  const b = addBuilding(econ, kind, x, y);
  settle(map, econs, W, b);
  return { ok: true, b };
}

// площадка, тропинка к ближайшей дороге и вырубка вокруг только что поставленного здания
function settle(map, econs, W, b) {
  const { x, y } = b;
  clearGround(map, W, x, y);
  const others = allBuildings(econs).filter(o => o !== b).map(o => [o.x, o.y]);
  const path = planBranch(map.terrain, [x, y], W.caps.map(c => [c.x, c.y]), others, map.geo);
  if (path) {
    map.terrain.paths.push(path);
    map.cutAlong(path.pts, TREE_GAP);                                                  // тропинка не прячется под кронами
    W.treeBoxes.push([path.bb[0] - 20, path.bb[1] - 20, path.bb[2] + 20, path.bb[3] + 20]);
    map.paint([path.bb[0] - 8, path.bb[1] - 8, path.bb[2] + 8, path.bb[3] + 8], c => drawBranch(c, path, map.terrain));
    dropBank(map, [path], 2.5);
  }
}

// Стартовая деревня: 4–5 построек (мельница, лесопилка, рынок, казарма, кузница) в кольце 140–290 px вокруг замка,
// равномерно по сектору. Бесплатно; все проверки placeCheck (вода 55, дороги, соседи 70) соблюдаются.
export function spawnVillage(map, st, econs, W, owner, rand) {
  const econ = econs[owner], cap = W.caps[owner], kinds = ['farm', 'sawmill', 'market', 'barracks', 'forge'];
  const want = START_BUILDINGS[0] + (rand() < 0.5 ? 0 : START_BUILDINGS[1] - START_BUILDINGS[0]);
  const base = rand() * TAU, placed = [];
  for (let k = 0; k < want; k++) {
    let spot = null;
    for (let t = 0; t < 400 && !spot; t++) {
      const a = t < 200 ? base + (k + (rand() - 0.5) * 0.7) * TAU / want : rand() * TAU;
      const r = BUILD_RING[0] + rand() * (BUILD_RING[1] - BUILD_RING[0]) * (t < 200 ? 1 : 1.5);   // запасной круг шире, если тесно
      const x = cap.x + Math.cos(a) * r, y = cap.y + Math.sin(a) * r;
      if (placed.some(p => Math.hypot(p[0] - x, p[1] - y) < BUILD_SPACING)) continue;
      if (placeCheck(map, st, econs, W, owner, x, y).ok) spot = [x, y];
    }
    if (!spot) continue;
    const b = { id: econ.nextId++, owner: econ.id, kind: kinds[k], lv: 1, x: spot[0], y: spot[1], spent: {} };
    if (b.kind === 'forge') econ.age = Math.max(econ.age, 2);
    econ.buildings.push(b);
    placed.push(spot);
    settle(map, econs, W, b);
  }
  return placed.length;
}

export function allBuildings(econs) { return econs.flatMap(e => e.buildings); }

// ---------- поиск пути: суша и дороги, реки только по мостам ----------

function findPath(nav, x0, y0, x1, y1) {
  const n = nav.n, C = WORLD_W / n, N = n * n;
  const okc = q => nav.pass[q] && (!nav.river[q] || nav.road[q]);
  const noCut = (x, y, a, b) => a && b && !(okc(y * n + x + a) && okc((y + b) * n + x));   // по диагонали мимо реки не проскочить
  const cellAt = (x, y) => Math.min(n - 1, Math.max(0, (y / C) | 0)) * n + Math.min(n - 1, Math.max(0, (x / C) | 0));
  const snap = c => {                       // ближайшая проходимая клетка (кольцами)
    if (okc(c)) return c;
    const cx = c % n, cy = (c / n) | 0;
    for (let r = 1; r <= 16; r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const x = cx + i, y = cy + j;
        if (x >= 0 && y >= 0 && x < n && y < n && okc(y * n + x)) return y * n + x;
      }
    }
    return -1;
  };
  const from = snap(cellAt(x0, y0)), to = snap(cellAt(x1, y1));
  if (from < 0 || to < 0) return null;
  if (nav.comp && nav.comp[from] !== nav.comp[to]) return null;   // разные материки: сушей не дойти
  const g = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const heap = [];
  const push = e => {
    let i = heap.push(e) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0], e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= e[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = e;
    }
    return top;
  };
  const tx = to % n, ty = (to / n) | 0;
  g[from] = 0; push([0, from]);
  while (heap.length) {
    const c = pop()[1];
    if (c === to) break;
    if (done[c]) continue;
    done[c] = 1;
    const x = c % n, y = (c / n) | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const i = x + a, j = y + b;
      if ((!a && !b) || i < 0 || j < 0 || i >= n || j >= n) continue;
      const q = j * n + i;
      if (!okc(q) || noCut(x, y, a, b)) continue;
      const v = g[c] + Math.hypot(a, b) * (nav.road[q] ? 0.55 : 1);
      if (v < g[q]) { g[q] = v; prev[q] = c; push([v + Math.hypot(i - tx, j - ty) * 0.55, q]); }
    }
  }
  if (!Number.isFinite(g[to])) return null;
  const cells = [to];
  while (cells[0] !== from) cells.unshift(prev[cells[0]]);
  const pts = [];
  for (let k = 1; k < cells.length; k += 3) pts.push([((cells[k] % n) + 0.5) * C, (((cells[k] / n) | 0) + 0.5) * C]);
  const last = cells[cells.length - 1];
  const end = [((last % n) + 0.5) * C, (((last / n) | 0) + 0.5) * C];
  if (!pts.length || pts[pts.length - 1][0] !== end[0] || pts[pts.length - 1][1] !== end[1]) pts.push(end);
  return pts;
}

// ---------- отряды ----------

const passableAt = (nav, x, y) => { const q = nav.cellOf(x, y); return nav.pass[q] && !nav.river[q]; };

export function squadCount(W, owner) { return W.squads.reduce((a, s) => a + (s.owner === owner ? 1 : 0), 0); }

export function hireCheck(map, econs, W, owner, type) {
  const econ = econs[owner], T = TROOPS[type];
  if (barracksLevel(econ) < T.need) return { ok: false, reason: `Нужна казарма ур. ${T.need}` };
  if (squadCount(W, owner) >= armyCap(econ)) return { ok: false, reason: 'Лимит отрядов: улучшайте казармы' };
  if (!canPay(econ, T.cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, T.cost).replace('не хватает: ', '') };
  return { ok: true };
}

export function hireSquad(map, econs, W, owner, type, hubId = 0) {
  const chk = hireCheck(map, econs, W, owner, type);
  if (!chk.ok) return chk;
  const econ = econs[owner], T = TROOPS[type], cap = W.caps[owner];
  const hubs = econ.buildings.filter(b => b.kind === 'barracks' && b.lv >= T.need);
  const hub = hubs.find(b => b.id === hubId) || hubs.sort((a, b) => Math.hypot(a.x - cap.x, a.y - cap.y) - Math.hypot(b.x - cap.x, b.y - cap.y))[0];
  pay(econ, T.cost);
  const nav = map.nav, seed = W.nextSquad * 97;
  let x = hub.x, y = hub.y + 12 * K3;
  for (let k = 0; k < 16; k++) {
    const a = seed + k * 2.4, r = (12 + (k % 4) * 3) * K3;
    const px = hub.x + Math.cos(a) * r, py = hub.y + Math.sin(a) * r;
    if (passableAt(nav, px, py)) { x = px; y = py; break; }
  }
  const D = TYPES[type];
  const s = { id: W.nextSquad++, owner, type, hp: D.n * D.hp, maxHp: D.n * D.hp, x, y, path: null, pi: 0, face: owner === 0 ? 0 : Math.PI, fight: 0, pend: 0, chase: 0, dest: null };
  W.squads.push(s);
  return { ok: true, s };
}

export function orderMove(map, W, squads, x, y) {
  let ok = 0;
  squads.forEach((s, i) => {
    const ring = i ? 10 * Math.sqrt(i) : 0, a = i * 2.4;
    const tx = x + Math.cos(a) * ring, ty = y + Math.sin(a) * ring;
    const p = findPath(map.nav, s.x, s.y, tx, ty);
    if (p) { s.path = p; s.pi = 0; s.dest = { x: p[p.length - 1][0], y: p[p.length - 1][1] }; ok++; }
  });
  return ok;
}

const reachOf = s => Math.max(36, Math.min(TYPES[s.type].range * 0.8, 110));

// Один шаг мира: движение, бой. Возвращает id погибших отрядов.
export function stepWorld(map, W, dt) {
  const sq = W.squads, nav = map.nav;
  for (const s of sq) s.pend = 0;
  for (const s of sq) {
    const T = TYPES[s.type];
    let best = null, bd = Infinity;
    for (const e of sq) {
      if (e.owner === s.owner) continue;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best && bd <= reachOf(s)) {
      s.fight = best.id;
      s.face = Math.atan2(best.y - s.y, best.x - s.x);
      best.pend += T.dps * count(s) * dt * 0.5 * (1 - TYPES[best.type].armor);
      continue;
    }
    s.fight = 0;
    s.chase -= dt;
    if (!s.path && best && bd <= 150 && s.chase <= 0) {      // свободный отряд сам идёт на врага рядом
      s.chase = 1.2;
      const p = findPath(nav, s.x, s.y, best.x, best.y);
      if (p) { s.path = p; s.pi = 0; s.dest = null; }
    }
    if (!s.path) continue;
    const tgt = s.path[s.pi];
    const dx = tgt[0] - s.x, dy = tgt[1] - s.y, d = Math.hypot(dx, dy);
    const onRoad = nav.road[nav.cellOf(s.x, s.y)];
    const step = T.speed * SPEED_K * (onRoad ? 1.4 : 1) * dt;
    if (d <= step) {
      s.x = tgt[0]; s.y = tgt[1];
      if (++s.pi >= s.path.length) { s.path = null; s.dest = null; }
    } else {
      s.x += (dx / d) * step; s.y += (dy / d) * step;
      s.face = Math.atan2(dy, dx);
    }
  }
  const dead = [];
  for (const s of sq) { s.hp -= s.pend; if (s.hp <= 0) dead.push(s.id); }
  if (dead.length) W.squads = sq.filter(s => s.hp > 0);
  return dead;
}

// ---------- боты ----------

const BOT_PLANS = [
  ['farm', 'market', 'sawmill', 'barracks', 'forge'],
  ['sawmill', 'farm', 'barracks', 'market', 'forge'],
  ['market', 'farm', 'barracks', 'sawmill', 'forge'],
];
const wantOf = (kind, day) => ({ farm: 1 + (day > 6) + (day > 18), sawmill: 1 + (day > 12), market: 1 + (day > 9) + (day > 24), forge: day > 8 ? 1 : 0, barracks: day > 4 ? 1 + (day > 20) : 0 })[kind];

export function botBuildSpot(map, st, econs, W, owner, rand) {
  const cap = W.caps[owner], mine = econs[owner].buildings;
  for (let t = 0; t < 70; t++) {
    const a = rand() * TAU, r = BOT_RING[0] + rand() * (BOT_RING[1] - BOT_RING[0]);
    const x = cap.x + Math.cos(a) * r, y = cap.y + Math.sin(a) * r;
    if (mine.some(b => Math.hypot(b.x - x, b.y - y) < BOT_SPACING)) continue;      // свои здания не вплотную
    if (placeCheck(map, st, econs, W, owner, x, y).ok) return [x, y];
  }
  return null;
}

// Один день бота: доход, строительство (редко и с лимитом) или улучшение, найм, изредка поход на соседа
export function botDay(map, st, econs, W, owner, rand, day) {
  const econ = econs[owner];
  stepDay(econ);
  if (rand() < 0.4) return;
  const plan = BOT_PLANS[owner % BOT_PLANS.length];
  let acted = false;
  const mayBuild = day >= (econ.nextBuild || 0) && econ.buildings.length < BOT_MAX_BUILDINGS;
  if (mayBuild) for (const kind of plan) {
    if (kind === 'barracks' && dailyIncome(econ).food < 4) continue;
    if (countKind(econ, kind) < wantOf(kind, day) && canPay(econ, buildCost(econ, kind))) {
      const spot = botBuildSpot(map, st, econs, W, owner, rand);
      if (spot && placeBuilding(map, st, econs, W, owner, kind, spot[0], spot[1]).ok) {
        acted = true;
        econ.nextBuild = day + BOT_BUILD_EVERY[0] + Math.floor(rand() * (BOT_BUILD_EVERY[1] - BOT_BUILD_EVERY[0] + 1));
        break;
      }
    }
  }
  if (!acted) {
    const list = econ.buildings.filter(b => b.lv < levelCap(econ)).sort((a, b) => a.lv - b.lv);
    for (const b of list) if (upgrade(econ, b).ok) { acted = true; break; }
    if (!acted) upgrade(econ, { kind: 'castle' });
  }
  if (barracksLevel(econ) >= 1 && rand() < 0.7) {
    const opts = TROOP_ORDER.filter(t => hireCheck(map, econs, W, owner, t).ok);
    if (opts.length) hireSquad(map, econs, W, owner, rand() < 0.55 ? opts[0] : opts[Math.floor(rand() * opts.length)]);
  }
  const idle = W.squads.filter(s => s.owner === owner && !s.path && !s.fight);
  if (day >= 14 && idle.length >= 2 && rand() < 0.16) {
    const me = W.caps[owner];
    let best = -1, bd = Infinity;
    W.caps.forEach((c, i) => { const d = Math.hypot(c.x - me.x, c.y - me.y); if (i !== owner && d < bd) { bd = d; best = i; } });
    if (best >= 0) orderMove(map, W, idle, W.caps[best].x, W.caps[best].y);
  }
}
