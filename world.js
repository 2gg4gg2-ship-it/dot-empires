// Мир на общей карте: здания в любой точке своих земель, отряды точек, поиск пути по суше и дорогам,
// бой отрядов и поведение ботов. Чистая логика + правка местности под фундаментом (деревья, земля).
import { WORLD_W, WORLD_H, addCityRoad } from './map.js?v=450';
import { claimAround } from './strategy.js?v=450';
import { MOUNT_H } from './mountains.js?v=450';
import { planBranch, drawBranch, BUILD_ZONE, TREE_GAP } from './roads.js?v=450';
import { planSpurs } from './spur.js?v=450';
import { CITY_RATIO } from './proportions.js?v=450';
import { BUILDING_SCALE, K3, BUILD_WATER, BUILD_GAP, BOT_GAP, BUILD_RING } from './scale.js?v=450';
import { dropBank } from './water.js?v=450';
import { civilWallClash, onRoad, CIVIL_R, ROAD_HALF, PATH_HALF } from './clash.js?v=450';
import { weatherOf, shooterReach, speedWeather, detectMult } from './weather.js?v=450';
import { FORMS, CHARGE_T, PANIC_AT, PANIC_END, initTactics, terrainOf, strike, sideOf, updateMorale } from './tactics.js?v=450';
import {
  BUILDINGS, ORDER, TROOPS, TROOP_ORDER, addBuilding, buildCost, canPay, pay, lacking, countKind, canUpgrade, upgrade,
  barracksLevel, armyCap, dailyIncome, levelCap, addCity, cityCost, CITY, troopLock, supplied,
} from './economy.js?v=450';

const TAU = Math.PI * 2;
export const BUILD_SPACING = BUILD_GAP;       // минимальное расстояние между зданиями города: 40 (допустимо 36–45)
export const CAPITAL_CLEAR = 260;         // и до замка столицы: 78
export const WATER_CLEAR = BUILD_WATER;       // отступ центра здания от реки, озера и моря: 52 (48–55)
export const ROAD_CLEAR = 26; // зазор до стены: как было
export const PATH_CLEAR = 10 * K3;   // новое здание не встаёт поверх чужой тропинки
export const BOT_SPACING = BOT_GAP;  // бот ставит свои здания не ближе друг к другу: 45 (36–45)
export const BOT_RING = BUILD_RING;  // кольцо деревни вокруг замка: 95–220
export const CITY_K = CITY_RATIO;                 // малый замок города: 62 м при столице 84 м (0.74)
export const CITY_RING = [400, 800];       // новый город: от 300 до 800 px от своих городов
export const CITY_FOE_GAP = 300;           // и не ближе 300 px к чужим
export const CITY_WATER = 90;              // отступ от воды
export const CITY_ROCK = 120;               // отступ от гор
export const CITY_CLAIM = 320;             // границы расширяются на этот радиус
export const BOT_MAX_BUILDINGS = 7;  // и не больше стольких зданий на страну
const BOT_BUILD_EVERY = [6, 8];      // бот строит не чаще раза в 6–8 игровых дней

// n — точек в отряде, hp — прочность одной точки, dps — урон точки в секунду, dot — радиус точки
export const TYPES = {
  infantry:  { name: 'Пехота',     n: 20, hp: 10,  dps: 2.2, range: 70,  speed: 45, armor: 0,   dot: 7 },
  sniper:    { name: 'Снайперы',   n: 6,  hp: 6,   dps: 4.5, range: 200, speed: 32, armor: 0,   dot: 5.5 },
  cavalry:   { name: 'Конница',    n: 8,  hp: 14,  dps: 3.2, range: 36,  speed: 105, armor: 0,  dot: 8 },
  artillery: { name: 'Артиллерия', n: 3,  hp: 30,  dps: 9,   range: 260, speed: 22, armor: 0.1, dot: 10 },
  tank:      { name: 'Танк',       n: 2,  hp: 120, dps: 10,  range: 110, speed: 38, armor: 0.5, dot: 13 },
  // новые типы: параметры пехоты (временно)
  shieldbearer:  { name: 'Щитоносцы',     n: 20, hp: 10, dps: 2.2, range: 70, speed: 45, armor: 0, dot: 7 },
  archer:        { name: 'Лучники',       n: 20, hp: 10, dps: 2.2, range: 70, speed: 45, armor: 0, dot: 7 },
  crossbowman:   { name: 'Арбалетчики',   n: 20, hp: 10, dps: 2.2, range: 70, speed: 45, armor: 0, dot: 7 },
  spearman:      { name: 'Копейщики',     n: 20, hp: 10, dps: 2.2, range: 70, speed: 45, armor: 0, dot: 7 },
  scout:         { name: 'Разведчики',    n: 20, hp: 10, dps: 2.2, range: 70, speed: 45, armor: 0, dot: 7 },
  battering_ram: { name: 'Осадный таран', n: 2, hp: 60, dps: 2.5, range: 30, speed: 30, armor: 0.2, dot: 12 },
};
export const count = s => (s.hp > 0 ? Math.max(1, Math.ceil(s.hp / TYPES[s.type].hp)) : 0);
const SPEED_K = 1.5;   // карта большая: отряды идут быстрее, чем в тестовом бою

export function createWorld() {
  return { squads: [], nextSquad: 1, caps: [], treeBoxes: [], morale: null, hostile: null, onLost: null };   // hostile(a, b): воюют ли страны (diplomacy.js)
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
  if (onRoad(map.terrain.roads, x, y, CIVIL_R, ROAD_HALF)) return { ok: false, reason: 'Здание не может стоять на дороге' };
  for (const e of econs) for (const w of e.walls || []) if (segDist(x, y, [w.ax, w.ay], [w.bx, w.by]) < ROAD_CLEAR) return { ok: false, reason: 'Рядом стена' };
  const wc = civilWallClash(econs, x, y);
  if (wc) return { ok: false, reason: wc };
  if (onRoad(map.terrain.paths, x, y, CIVIL_R, PATH_HALF)) return { ok: false, reason: 'Здесь проходит тропинка' };
  if (st.owner[map.provinceAt(x, y)] !== owner) return { ok: false, reason: 'Строить можно только на своей земле' };
  for (const c of W.caps) {
    if (Math.hypot(c.x - x, c.y - y) < CAPITAL_CLEAR) return { ok: false, reason: 'Слишком близко к столице' };
    if (Math.abs(x - c.x) < 14 * K3 && y > c.y && y < c.y + 38 * K3) return { ok: false, reason: 'Здесь выход из замка' };   // мост и прямой участок дороги
  }
  for (const e of econs) for (const c of e.cities) {
    if (Math.hypot(c.x - x, c.y - y) < CAPITAL_CLEAR * CITY_K) return { ok: false, reason: 'Слишком близко к городу' };
    if (Math.abs(x - c.x) < 70 * CITY_K && y > c.y && y < c.y + 12 * K3 + 140) return { ok: false, reason: 'Здесь выход из замка' };
  }
  for (const e of econs) for (const b of e.buildings) if (Math.hypot(b.x - x, b.y - y) < BUILD_SPACING) return { ok: false, reason: 'Место занято другим зданием' };
  return { ok: true };
}

// Под фундаментом убираем деревья; земляного пятна нет: здание стоит прямо на траве
function clearGround(map, W, x, y) {
  const box = [x - 20 * K3, y - 20 * K3, x + 20 * K3, y + 20 * K3];
  map.cutTrees(box, t => Math.hypot(t.x - x, t.y - y) < 10 * K3 + (t.r || 4) * 0.5);
  W.treeBoxes.push(box);
}

export function placeBuilding(map, st, econs, W, owner, kind, x, y) {
  const chk = placeCheck(map, st, econs, W, owner, x, y);
  if (!chk.ok) return chk;                                  // запрещённое место: ресурсы не списываются
  const econ = econs[owner], cost = buildCost(econ, kind);
  if (!canPay(econ, cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, cost).replace('не хватает: ', '') };
  const b = addBuilding(econ, kind, x, y);
  siteBuilding(map, econs, W, b);
  return { ok: true, b };
}

// Двор и тропинка здания: вызывается при постройке и при загрузке сохранения
export function siteBuilding(map, econs, W, b) {
  const x = b.x, y = b.y;
  clearGround(map, W, x, y);
  if (b.kind === 'fort') return;                                       // крепость без дороги: её соединяет стена
  const others = allBuildings(econs).filter(o => o !== b).map(o => [o.x, o.y]);
  const hubs = W.caps.map(c => [c.x, c.y]).concat(econs.flatMap(e => e.cities.map(c => [c.x, c.y])));
  // дороги к обычным зданиям не прокладываются: тракты ведут только к столице и городам
}

// Дорога от ворот стены к ближайшей существующей дороге или тропинке (любой: не только к столице). Без сети рядом — null.
export function gateRoad(map, econs, W, x, y, lead = null) {
  const others = allBuildings(econs).map(o => [o.x, o.y]);
  const hubs = W.caps.map(c => [c.x, c.y]).concat(econs.flatMap(e => e.cities.map(c => [c.x, c.y])));
  const path = planBranch(map.terrain, [x, y], hubs, others, map.geo);
  if (!path) return null;
  if (lead) path.pts = [...lead, ...path.pts];                     // сначала прямой выход перпендикулярно стене
  const xs = path.pts.map(p => p[0]), ys = path.pts.map(p => p[1]);
  path.bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  map.terrain.paths.push(path);
  map.cutAlong(path.pts, TREE_GAP);
  W.treeBoxes.push([path.bb[0] - 20, path.bb[1] - 20, path.bb[2] + 20, path.bb[3] + 20]);
  map.paint([path.bb[0] - 8, path.bb[1] - 8, path.bb[2] + 8, path.bb[3] + 8], c => drawBranch(c, path, map.terrain));
  return path;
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
  const lock = troopLock(econ, type);                                           // казарма и кузница для этого типа
  if (lock) return { ok: false, reason: lock };
  if (!supplied(econ)) return { ok: false, reason: 'Нет снабжения: нужны еда и золото' };
  if (squadCount(W, owner) >= armyCap(econ)) return { ok: false, reason: 'Лимит отрядов: улучшайте казармы' };
  if (econ.res.manpower < T.man) return { ok: false, reason: 'Не хватает людей: нужно ' + T.man };
  if (!canPay(econ, T.cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, T.cost).replace('не хватает: ', '') };
  return { ok: true };
}

export function hireSquad(map, econs, W, owner, type, hubId = 0) {
  const chk = hireCheck(map, econs, W, owner, type);
  if (!chk.ok) return chk;
  const econ = econs[owner], T = TROOPS[type], cap = W.caps[owner];
  const hubs = econ.buildings.filter(b => b.kind === 'barracks' && b.lv >= T.need);
  const hub = hubs.find(b => b.id === hubId) || hubs.sort((a, b) => Math.hypot(a.x - cap.x, a.y - cap.y) - Math.hypot(b.x - cap.x, b.y - cap.y))[0];
  pay(econ, { ...T.cost, manpower: T.man });
  const nav = map.nav, seed = W.nextSquad * 97;
  let x = hub.x, y = hub.y + 12 * K3;
  for (let k = 0; k < 16; k++) {
    const a = seed + k * 2.4, r = (12 + (k % 4) * 3) * K3;
    const px = hub.x + Math.cos(a) * r, py = hub.y + Math.sin(a) * r;
    if (passableAt(nav, px, py)) { x = px; y = py; break; }
  }
  const D = TYPES[type];
  const s = { id: W.nextSquad++, owner, type, hp: D.n * D.hp, maxHp: D.n * D.hp, x, y, path: null, pi: 0, face: owner === 0 ? 0 : Math.PI, fight: 0, pend: 0, chase: 0, dest: null };
  if (owner === 0 && type !== 'battering_ram') initFreeSoldiers(s);              // свои бойцы по умолчанию «По одному»
  W.squads.push(s);
  return { ok: true, s };
}
// свободный режим: каждый боец сам по себе (как в Iron Kings), строй включается вручную
function initFreeSoldiers(s) {
  const n = Math.max(1, Math.min(s.type === 'cavalry' ? 8 : 10, Math.round(count(s) / 2))), per = Math.max(1, Math.ceil(Math.sqrt(n * 1.4))), gap = s.type === 'cavalry' ? 21 : 15;
  s.soldiers = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per), col = i % per, inRow = row === Math.ceil(n / per) - 1 ? n - row * per : per;
    s.soldiers.push({ x: s.x + (row - (Math.ceil(n / per) - 1) / 2) * gap * 0.9, y: s.y + (col - (inRow - 1) / 2) * gap, tx: s.x, ty: s.y, soloTarget: null, hold: false });
  }
  s.scattered = true; s.soldierMode = 'scatter'; s.selSoldiers = null; s.groupAnchor = null; s.useGroupFormation = false;
}

export function orderMove(map, W, squads, x, y) {
  let ok = 0;
  squads.forEach((s, i) => {
    const ring = i ? 10 * Math.sqrt(i) : 0, a = i * 2.4;
    const tx = x + Math.cos(a) * ring, ty = y + Math.sin(a) * ring;
    if (s.scattered && s.soldiers) {                                              // рассыпан: приказ получает только выбранный боец
      const idx = s.selSoldiers && s.selSoldiers.length ? s.selSoldiers : s.soldiers.map((_, k) => k), per = Math.max(1, Math.ceil(Math.sqrt(idx.length)));
      idx.forEach((i, j) => { const p = s.soldiers[i]; if (p) { p.soloTarget = { x: tx + (j % per - (per - 1) / 2) * 14, y: ty + (Math.floor(j / per) - (Math.ceil(idx.length / per) - 1) / 2) * 14 }; p.hold = false; } });
      ok++; return;
    }
    if (s.groupAnchor) {                                                          // общая формация: якорь идёт к точке, строй сохраняется; фронт — по ходу движения
      const A = s.groupAnchor; A.dest = { x, y };
      if (Math.hypot(x - A.x, y - A.y) > 25) A.aim = Math.atan2(y - A.y, x - A.x);
      for (const p of s.soldiers) p.hold = false;
      ok++; return;
    }
    if (s.soldiers) { moveGroup(s, tx, ty); ok++; return; }
    const p = findPath(map.nav, s.x, s.y, tx, ty);
    if (p) { s.path = p; s.pi = 0; s.dest = { x: p[p.length - 1][0], y: p[p.length - 1][1] }; ok++; }
  });
  return ok;
}

const HUB_R = 60;                 // у своего города, форта или столицы: отряд отдыхает и восстанавливает дух
const reachOf = (s, wx) => Math.max(24, Math.min(TYPES[s.type].range * 0.8, 110)) * shooterReach(wx.kind, s.type);
// скорость: строй, лес и брод, погода
function speedMult(s, wx) {
  let m = speedWeather(wx.kind, s.type) * (FORMS[s.formation] ? FORMS[s.formation].speed : 1);
  if (s.terr.forest && s.type === 'cavalry') m *= 0.65;      // конница в лесу −35%
  if (s.terr.ford) m *= 0.6;                                 // брод: −40%
  return m;
}
// свои точки отдыха (столица, города, форты) для каждой страны; обновляет main.js раз в кадр
export function refreshHubs(W, econs) {
  W.hubs = econs.map((e, i) => {
    const out = [];
    const cap = W.caps[i];
    if (cap) out.push({ x: cap.x, y: cap.y });
    for (const c of e.cities || []) out.push({ x: c.x, y: c.y });
    for (const b of e.buildings) if (b.kind === 'fort' && !b.ruined) out.push({ x: b.x, y: b.y });
    return out;
  });
}
const hubNear = (W, s) => ((W.hubs && W.hubs[s.owner]) || []).some(h => Math.hypot(h.x - s.x, h.y - s.y) <= HUB_R);
// паника: бегство к ближайшей своей точке отдыха; у неё отряд стоит и восстанавливает дух
function startPanic(map, W, s) {
  s.panic = true;
  const hubs = (W.hubs && W.hubs[s.owner]) || [];
  let best = null, bd = Infinity;
  for (const h of hubs) { const d = Math.hypot(h.x - s.x, h.y - s.y); if (d < bd) { bd = d; best = h; } }
  if (best && bd > HUB_R) { orderMove(map, W, [s], best.x, best.y); s.retreat = true; }
  else { s.path = null; s.dest = null; }
}
function endPanic(s) { s.panic = false; s.retreat = false; s.path = null; s.dest = null; }

// Один шаг мира: строй, натиск, фланги и тыл, контр-пики, лес и брод, боевой дух, паника. Возвращает id погибших.
export function stepWorld(map, W, dt) {
  const sq = W.squads, nav = map.nav;
  const hostile = W.hostile || ((a, b) => a !== b);
  const wx = weatherOf(W);
  W.frame = (W.frame || 0) + 1;
  for (const s of sq) if (s.soldiers) stepSoldiers(s, dt, sq, hostile, W.frame);
  for (const s of sq) {
    initTactics(s);
    s.pend = 0; s.pendMor = 0;
    s.terrT -= dt;
    if (s.terrT <= 0) { s.terr = terrainOf(map, s.x, s.y); s.terrT = 0.3; }
    if (s.chargeT > 0) s.chargeT = Math.max(0, s.chargeT - dt);
    if (s.formChange > 0) s.formChange = Math.max(0, s.formChange - dt);
    if (s.terr.forest && s.type === 'cavalry') s.chargeT = 0;      // конница в лесу не разгоняется
  }
  for (const s of sq) {
    const T = TYPES[s.type];
    let best = null, bd = Infinity;
    for (const e of sq) {
      if (!hostile(s.owner, e.owner)) continue;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (best && bd <= reachOf(s, wx) && !s.retreat && !s.panic) {
      if (!s.fight) s.chargeT = CHARGE_T;                          // начало столкновения: натиск
      s.fight = best.id;
      const side = sideOf(Math.atan2(s.y - best.y, s.x - best.x), best.face || 0);
      const base = T.dps * count(s) * dt * 0.5 * (1 - TYPES[best.type].armor) * (W.morale ? W.morale[s.owner] : 1);
      const hit = strike(s, best, dt, base, wx, side);
      best.pend += hit.dmg;
      best.pendMor += hit.drop;
      s.face = Math.atan2(best.y - s.y, best.x - s.x);
      continue;
    }
    s.fight = 0;
    s.chase -= dt;
    if (!s.path && best && bd <= 150 * detectMult(wx.kind) && s.chase <= 0 && !s.retreat && !s.panic && !s.soldiers) {   // туман сужает обзор
      s.chase = 1.2;
      const p = findPath(nav, s.x, s.y, best.x, best.y);
      if (p) { s.path = p; s.pi = 0; s.dest = null; }
    }
    if (!s.path) continue;
    const tgt = s.path[s.pi];
    const dx = tgt[0] - s.x, dy = tgt[1] - s.y, d = Math.hypot(dx, dy);
    const onRoad = nav.road[nav.cellOf(s.x, s.y)];
    const step = T.speed * SPEED_K * (onRoad ? 1.4 : 1) * speedMult(s, wx) * (W.supply && W.supply[s.owner] === false ? 0.85 : 1) * dt;
    const arrive = d <= step, nx = arrive ? tgt[0] : s.x + (dx / d) * step, ny = arrive ? tgt[1] : s.y + (dy / d) * step;
    if (W.wallCheck && W.wallCheck(s, s.x, s.y, nx, ny, dt)) { s.face = Math.atan2(dy, dx); continue; }   // вражеская стена (forts.js)
    s.x = nx; s.y = ny;
    if (arrive) { if (++s.pi >= s.path.length) { s.path = null; s.dest = null; } } else s.face = Math.atan2(dy, dx);
  }
  if (W.fortStep) W.fortStep(dt);                           // обстрел фортов (forts.js)
  for (const s of sq) {                                            // отдельный боец возвращается в свой отряд и вливается в него
    if (!s.solo || s.fight || s.hp <= 0) continue;
    const p = sq.find(q => q.id === s.solo && q.owner === s.owner && q.hp > 0);
    if (!p) { s.solo = null; continue; }
    if (Math.hypot(p.x - s.x, p.y - s.y) < 16) { p.hp = Math.min(p.maxHp + s.maxHp, p.hp + s.hp); p.maxHp += s.maxHp; s.hp = 0; }
  }
  const dead = [];
  for (const s of sq) {
    s.morale -= s.pendMor;
    if (!s.bannerDown && s.hp - s.pend <= s.maxHp * 0.5) { s.bannerDown = true; s.morale -= 12; }   // знаменосец пал
    s.hp -= s.pend;
    if (s.hp <= 0) dead.push(s.id);
  }
  if (dead.length) { if (W.onLost) for (const s of sq) if (s.hp <= 0) W.onLost(s.owner); W.squads = sq.filter(s => s.hp > 0); }
  for (const s of W.squads) {
    updateMorale(s, dt, hubNear(W, s));
    if (!s.panic && s.morale <= PANIC_AT) startPanic(map, W, s);
    else if (s.panic && s.morale >= PANIC_END) endPanic(s);
  }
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
  if (econs[owner].out) return;
  const econ = econs[owner];             // доход идёт непрерывно (stepEconomy в кадре), здесь только решения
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
    if (!acted) upgrade(econ, { kind: 'castle' }, W.caps[owner]);
  }
}

// ---------- основание городов ----------

// свои центры (столица и города) и чужие
const centers = (W, econs, owner) => {
  const mine = [{ x: W.caps[owner].x, y: W.caps[owner].y }, ...econs[owner].cities], foes = [];
  econs.forEach((e, i) => { if (i !== owner) { foes.push(W.caps[i], ...e.cities); } });
  return { mine, foes };
};

// нет ли гор ближе r: кольца точек вокруг (h >= порога гор)
function rockNear(map, x, y, r) {
  for (const k of [0.35, 0.7, 1]) for (let a = 0; a < 16; a++) {
    const q = a * Math.PI / 8;
    if (map.T.heightAt(x + Math.cos(q) * r * k, y + Math.sin(q) * r * k) >= MOUNT_H) return true;
  }
  return map.T.heightAt(x, y) >= MOUNT_H;
}

// Можно ли основать город в точке: 300–650 px от своих, не ближе 300 до чужих, равнина, 90 px от воды, 85 от гор
export function cityCheck(map, st, econs, W, owner, x, y) {
  if (x < 120 || y < 120 || x > WORLD_W - 120 || y > WORLD_H - 120) return { ok: false, reason: 'Слишком близко к краю карты' };
  const { mine, foes } = centers(W, econs, owner);
  let nearest = Infinity;
  for (const c of mine) nearest = Math.min(nearest, Math.hypot(c.x - x, c.y - y));
  if (nearest < CITY_RING[0]) return { ok: false, reason: 'Слишком близко к своему городу (нужно от 400 px)' };
  if (nearest > CITY_RING[1]) return { ok: false, reason: 'Слишком далеко от своих городов (до 800 px)' };
  for (const c of foes) if (Math.hypot(c.x - x, c.y - y) < CITY_FOE_GAP) return { ok: false, reason: 'Слишком близко к чужому городу' };
  const nav = map.nav;
  if (!nav.inMain(x, y) || !map.geo.buildable(x, y)) return { ok: false, reason: 'Города стоят только на равнине' };
  if (nav.river[nav.cellOf(x, y)] || map.geo.water.nearWater(x, y, CITY_WATER)) return { ok: false, reason: 'Рядом вода: нужно 90 px' };
  if (rockNear(map, x, y, CITY_ROCK)) return { ok: false, reason: 'Рядом горы: нужно 120 px' };
  if (nearRoad(map, x, y, 60) || nearRoad(map, x, y, 40, map.terrain.paths)) return { ok: false, reason: 'Здесь проходит дорога' };
  const o = st.owner[map.provinceAt(x, y)];
  if (o !== -1 && o !== owner) return { ok: false, reason: 'Это земля другой страны' };
  for (const e of econs) for (const b of e.buildings) if (Math.hypot(b.x - x, b.y - y) < CAPITAL_CLEAR * CITY_K + 20) return { ok: false, reason: 'Место занято зданием' };
  return { ok: true };
}

// Дорога от города к ближайшему своему центру по суше (по морю не строится)
function roadFrom(map, W, econs, owner, x, y, skip) {
  const { mine } = centers(W, econs, owner);
  let best = null, bd = Infinity;
  for (const c of mine) { if (c === skip) continue; const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } }
  return addCityRoad(map, [x, y], best ? [best.x, best.y] : null);
}

export function foundCity(map, st, econs, W, owner, x, y) {
  const chk = cityCheck(map, st, econs, W, owner, x, y);
  if (!chk.ok) return chk;
  const econ = econs[owner], cost = cityCost();
  if (!canPay(econ, cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, cost).replace('не хватает: ', '') };
  const c = addCity(econ, x, y);
  claimAround(st, owner, x, y, CITY_CLAIM);
  const roads = roadFrom(map, W, econs, owner, x, y, c);
  return { ok: true, city: c, road: roads > 0 };
}

// загрузка сохранения: двор и тропинки зданий, дороги городов
export function restoreSites(map, econs, W) {
  econs.forEach((e, i) => {
    for (const c of e.cities) roadFrom(map, W, econs, i, c.x, c.y, c);
    for (const b of e.buildings) siteBuilding(map, econs, W, b);
    for (const w of e.walls || []) {                                  // ворота восстанавливаем их дорогами
      if (w.gate && w.gate.E) { gateRoad(map, econs, W, w.gate.E[0], w.gate.E[1], [w.gate.G, w.gate.E]); continue; }
      const i = Math.floor(w.segs.length / 2), n = w.segs.length;
      if (w.segs[i] && w.segs[i].gate) gateRoad(map, econs, W, w.ax + (w.bx - w.ax) * (i + 0.5) / n, w.ay + (w.by - w.ay) * (i + 0.5) / n);
    }
  });
}

// Микроконтроль: отделить одного бойца от отряда (он становится отдельным отрядом из 1 бойца)
export function detachFigure(W, parent, fx, fy) {
  if (parent.type === 'battering_ram' || count(parent) <= 1) return null;
  const per = TYPES[parent.type].hp;
  parent.hp -= per; parent.maxHp = Math.max(per, parent.maxHp - per);
  const s = { id: W.nextSquad++, owner: parent.owner, type: parent.type, hp: per, maxHp: per, x: fx, y: fy, path: null, pi: 0, face: parent.face, fight: 0, pend: 0, chase: 0, dest: null, solo: parent.id };
  W.squads.push(s);
  return s;
}
// «В строй»: одиночный боец идёт обратно к своему отряду (слияние — в stepWorld)
export function recallSolo(map, W, s) {
  const p = W.squads.find(q => q.id === s.solo);
  if (!p) { s.solo = null; return false; }
  return orderMove(map, W, [s], p.x, p.y) > 0;
}

// ---------- бойцы отряда: роспуск, сбор, общая формация ----------
// движение группы бойцов: цели сдвигаются вместе с центром отряда
function moveGroup(s, x, y) {
  const cx = s.x, cy = s.y;
  for (const p of s.soldiers) { p.tx = x + (p.x - cx); p.ty = y + (p.y - cy); p.hold = false; }
  if (Math.hypot(x - cx, y - cy) > 20) s.face = Math.atan2(y - cy, x - cx);
  s.x = x; s.y = y;
}
// шаг бойцов: каждый идёт к своей цели; формация держит центр по среднему положению
const STOP = (T, ranged) => ranged ? Math.max(14, Math.min((T.range || 0) * 0.6, 90)) : 13;
function stepSoldiers(s, dt, sq, hostile, frame) {
  const T = TYPES[s.type], sp = T.speed * SPEED_K * dt;
  const A = s.groupAnchor;
  if (A && s.useGroupFormation) {                                                // общая формация: якорь идёт к цели, каждый держит своё место
    if (A.frame !== frame) {
      A.frame = frame;
      if (A.dest) { const dx = A.dest.x - A.x, dy = A.dest.y - A.y, d = Math.hypot(dx, dy); if (d > 1) { const st = Math.min(d, (A.spd || sp / dt) * dt); A.x += dx / d * st; A.y += dy / d * st; } else A.dest = null; }
      if (A.aim !== undefined) { let da = A.aim - A.angle; da = Math.atan2(Math.sin(da), Math.cos(da)); A.angle += da * Math.min(1, dt * 3); }
    }
    s.face = A.angle;
    const c = Math.cos(A.angle), sn = Math.sin(A.angle);
    for (const p of s.soldiers) if (p.groupOffset) { const lx = p.groupOffset.lx, ly = p.groupOffset.ly; p.tx = A.x + lx * c - ly * sn; p.ty = A.y + lx * sn + ly * c; }
  }
  const moveTo = (p, x, y, v) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d > 0.3) { const st = Math.min(d, v); p.x += dx / d * st; p.y += dy / d * st; return d - st; } return 0; };
  if (s.soldierMode === 'scatter') {                                             // свободный режим: каждый сам — по приказу, иначе сам идёт на врага рядом
    let mx = 0, my = 0, mn = 0;
    const ranged = (T.range || 0) > 60 && s.type !== 'cavalry';
    for (const p of s.soldiers) {
      const ox = p.x, oy = p.y;
      if (p.soloTarget) { if (moveTo(p, p.soloTarget.x, p.soloTarget.y, sp) <= 0.3) p.soloTarget = null; }
      else if (!p.hold && !s.panic) {
        p.chaseT = (p.chaseT || 0) - dt;
        if (p.chaseT <= 0) {
          p.chaseT = 0.35 + Math.random() * 0.15; p.engage = null;
          let bd = 100 * 100;
          for (const e of sq) {
            if (e === s || e.hp <= 0 || !hostile(s.owner, e.owner)) continue;
            if (e.soldiers) { for (const q of e.soldiers) { const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < bd) { bd = d; p.engage = q; } } }
            else { const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2; if (d < bd) { bd = d; p.engage = e; } }
          }
        }
        if (p.engage && Math.hypot(p.engage.x - p.x, p.engage.y - p.y) > STOP(T, ranged)) moveTo(p, p.engage.x, p.engage.y, sp * 0.9);
      }
      const mdx = p.x - ox, mdy = p.y - oy;
      if (mdx || mdy) { mx += mdx; my += mdy; mn++; }
    }
    if (mn && Math.hypot(mx, my) > 0.01) s.face = Math.atan2(my, mx);
  } else {
    const v = s.soldierMode === 'gather' ? sp * 1.25 : sp * 1.15;                // все перестраиваются одновременно
    for (const p of s.soldiers) moveTo(p, p.tx, p.ty, v);
  }
  const want = Math.max(1, Math.ceil(count(s) / 2));
  if (s.soldiers.length > want) s.soldiers.length = want;                        // погибшие бойцы уходят из строя
  if (s.selSoldiers) s.selSoldiers = s.selSoldiers.filter(i => i < s.soldiers.length);
  if (s.soldierMode === 'formation' || s.soldierMode === 'scatter') {
    let sx = 0, sy = 0;
    for (const p of s.soldiers) { sx += p.x; sy += p.y; }
    s.x = sx / s.soldiers.length; s.y = sy / s.soldiers.length;
  }
  if (s.soldierMode === 'gather' && s.soldiers.every(p => Math.hypot(p.tx - p.x, p.ty - p.y) < 0.6)) {
    s.soldiers = null; s.soldierMode = null; s.selSoldiers = null; s.groupAnchor = null; s.useGroupFormation = false;
  }
}
// Роспуск «По одному»: бойцы остаются в отряде на своих местах, сам отряд не пересоздаётся
export function scatterSquad(W, s, slots) {
  if (s.type === 'battering_ram' || s.soldiers || !slots.length) return 0;
  s.soldiers = slots.map(p => ({ x: p.x, y: p.y, tx: p.x, ty: p.y, soloTarget: null, hold: false }));
  s.scattered = true; s.soldierMode = 'scatter'; s.path = null; s.dest = null;
  s.selSoldiers = null; s.groupAnchor = null; s.useGroupFormation = false;
  return s.soldiers.length;
}
// Расформировать: группа (в т.ч. большая) распадается на независимых бойцов на их текущих местах, без гибели и респауна
export function disbandSquad(W, s, slots) {
  if (s.type === 'battering_ram') return 0;
  if (!s.soldiers) return scatterSquad(W, s, slots || []);
  for (const p of s.soldiers) { p.soloTarget = null; p.groupOffset = null; p.tx = p.x; p.ty = p.y; p.hold = false; p.engage = null; }
  s.scattered = true; s.soldierMode = 'scatter'; s.groupAnchor = null; s.useGroupFormation = false; s.selSoldiers = null; s.path = null; s.dest = null;
  return s.soldiers.length;
}
// Собрать в строй: бойцы бегут на строевые места вокруг командира и возвращаются в общий строй
export function gatherSquad(map, W, s, slots) {
  s.scattered = false; s.groupAnchor = null; s.useGroupFormation = false; s.selSoldiers = null;
  if (!s.soldiers) return 0;
  s.soldierMode = 'gather';
  s.soldiers.forEach((p, i) => { p.soloTarget = null; p.groupOffset = null; const q = slots[i] || slots[slots.length - 1] || p; p.tx = q.x; p.ty = q.y; });
  return s.soldiers.length;
}
// слоты общей формации для группы из N бойцов (локальные координаты: lx вперёд, ly поперёк)
function formSlots(kind, N, gap) {
  const out = [];
  if (kind === 'wedge') {                                                          // клин: остриё вперёд
    let r = 0;
    while (out.length < N) { for (let c = 0; c <= r && out.length < N; c++) out.push([-r * gap * 0.9, (c - r / 2) * gap]); r++; }
    return out;
  }
  if (kind === 'square') {                                                         // каре: плотный квадрат
    const per = Math.ceil(Math.sqrt(N)), rows = Math.ceil(N / per);
    for (let i = 0; i < N; i++) { const row = Math.floor(i / per), col = i % per, inRow = row === rows - 1 ? N - row * per : per; out.push([(row - (rows - 1) / 2) * gap * 0.85, (col - (inRow - 1) / 2) * gap * 0.85]); }
    return out;
  }
  const rows = N > 24 ? 3 : 2, cols = Math.ceil(N / rows);                          // шеренга: длинная линия в 2–3 ряда
  for (let i = 0; i < N; i++) { const row = Math.floor(i / cols), col = i % cols, inRow = row === rows - 1 ? N - row * cols : cols; out.push([(row - (rows - 1) / 2) * gap * 0.9, (col - (inRow - 1) / 2) * gap * 1.1]); }
  return out;
}
// Общая формация: бойцы всех выделенных отрядов собираются в ОДИН строй с фиксированными слотами
export function formGroup(W, squads, kind, posOf) {
  const live = squads.filter(s => s.owner === 0 && s.hp > 0 && s.type !== 'battering_ram');
  const all = [];
  for (const s of live) for (const p of posOf(s)) all.push({ s, x: p.x, y: p.y });
  if (!all.length) return 0;
  const cx = all.reduce((a, b) => a + b.x, 0) / all.length, cy = all.reduce((a, b) => a + b.y, 0) / all.length;
  let fx = 0, fy = 0;
  for (const s of live) { fx += Math.cos(s.face); fy += Math.sin(s.face); }
  const angle = Math.hypot(fx, fy) > 0.3 ? Math.atan2(fy, fx) : (live[0].face || 0), cs = Math.cos(angle), sn = Math.sin(angle), gap = 15;
  const anchor = { x: cx, y: cy, angle, dest: null, spd: Math.min(...live.map(q => TYPES[q.type].speed)) * SPEED_K };                                        // один якорь на всю группу
  const slots = formSlots(kind, all.length, gap);                                // [lx вперёд, ly поперёк]
  const mine = all.map(a => { const dx = a.x - cx, dy = a.y - cy; return { a, lx: dx * cs + dy * sn, ly: -dx * sn + dy * cs }; });
  mine.sort((p, q) => (p.lx - q.lx) || (p.ly - q.ly));
  const order = slots.map(([lx, ly]) => ({ lx, ly })).sort((p, q) => (p.lx - q.lx) || (p.ly - q.ly));
  for (const s of live) s.soldiers = [];
  mine.forEach((pm, i) => {
    const sl = order[i] || order[order.length - 1], s = pm.a.s;
    const tx = anchor.x + sl.lx * cs - sl.ly * sn, ty = anchor.y + sl.lx * sn + sl.ly * cs;
    s.soldiers.push({ x: pm.a.x, y: pm.a.y, tx, ty, groupOffset: { lx: sl.lx, ly: sl.ly }, soloTarget: null });
  });
  for (const s of live) {
    if (!s.soldiers.length) { s.soldiers = null; continue; }
    s.scattered = false; s.soldierMode = 'formation'; s.formation = kind; s.formChange = 2;
    s.path = null; s.dest = null; s.selSoldiers = null;
    s.useGroupFormation = true; s.groupAnchor = anchor; s.face = angle;
  }
  return all.length;
}
