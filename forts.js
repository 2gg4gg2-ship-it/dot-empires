// Крепости (форты) и каменные стены между ними. Чистая логика, без DOM.
// Форт — обычное здание страны (econ.buildings, kind 'fort'): HP, уровни, ремонт и снос работают как у остальных.
// Стена — econ.walls[]: отрезок между двумя центрами (крепость/город), поделённый на сегменты по 30 px.
import { WORLD_W, WORLD_H } from './map.js';
import { MOUNT_H } from './mountains.js';
import { placeCheck, siteBuilding, gateRoad, TYPES, count } from './world.js';
import { drawBranch, TREE_GAP } from './roads.js';
import { M } from './proportions.js';
import { towerClash, wallBuildingClash, segDist } from './clash.js';
import { ROAD_W } from './scale.js';
export { drawFortStatic, drawFortLive, drawFortRuins, drawWallRun, drawWallTower, drawGateTop, drawWallRubble, wallShadow, WALL_W, TOWER_R, GATE_HALF } from './fortart.js?v=340';
const GATE_CLEAR = 62;                                  // ворота не ближе к башенкам стены (половина ворот 16 + башня 8.5 + зазор)
import { BUILDINGS, ORDER, addBuilding, buildCost, canPay, pay, lacking, REPAIR_STEP } from './economy.js';

export const FORT = { range: 165, dmg: 18, every: 1.5, gap: 85, clear: 36, water: 38, hp: 1200, armor: 25 };
export const WALL = { seg: 44, hp: 1800, armor: 20, gateHp: 2400, maxLen: 520, autoLen: 420, autoMax: 2, w: M.WALL_W, tower: 180, per: 10, rate: { wood: 1.7, iron: 1.1, gold: 0.7 } };   // +40% к прежней цене
// 5 уровней форта: HP, броня, радиус и урон выстрела; cost — цена постройки (ур. 1) или улучшения до этого уровня
export const FORT_LV = [null,
  { hp: 1200, armor: 25, range: 165, dmg: 18, cost: { wood: 90, iron: 60, gold: 75 } },
  { hp: 1600, armor: 30, range: 180, dmg: 24, cost: { wood: 75, iron: 50, gold: 60 } },
  { hp: 2100, armor: 35, range: 195, dmg: 32, cost: { wood: 110, iron: 80, gold: 90 } },
  { hp: 2700, armor: 42, range: 215, dmg: 42, cost: { wood: 150, iron: 120, gold: 130 } },
  { hp: 3500, armor: 50, range: 240, dmg: 55, cost: { wood: 200, iron: 175, gold: 190 } }];
// 5 уровней стены: HP сегмента, броня, доля цены стены за улучшение; HP ворот по уровню 800–3200
export const WALL_LV = [null, { hp: 1800, armor: 20, up: 0 }, { hp: 2700, armor: 26, up: 0.4 }, { hp: 3900, armor: 32, up: 0.6 }, { hp: 5400, armor: 38, up: 0.9 }, { hp: 7500, armor: 45, up: 1.3 }];   // HP ×3 к прежним значениям (осады длятся десятки дней)
export const GATE_HP = [0, 900, 1350, 1950, 2700, 3750];   // ворота HP ×3      // ворота вдвое слабее стены того же уровня (600, 900, 1300, 1800, 2500)
export const GATE_COST = { wood: 40, iron: 30, gold: 25 };  // кнопка «Ворота» в «Стройке»
let capRef = null;                                          // столицы для проверки стен (задаётся в attachForts)
export const fortLv = b => FORT_LV[Math.min(5, Math.max(1, (b && b.lv) || 1))];

// регистрация здания в экономике (economy.js не трогаем)
BUILDINGS.fort = {
  name: 'Крепость', short: 'Крепость (Форт)', cost: { wood: 90, iron: 60, gold: 75 },
  up: lv => ({ ...FORT_LV[Math.min(5, lv + 1)].cost }), prod: {}, mult: 0, hp: FORT.hp, hpLv: 300, armor: FORT.armor, hpAt: lv => FORT_LV[Math.min(5, lv)].hp,
};
if (!ORDER.includes('fort')) ORDER.push('fort');

const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const wallsOf = econ => econ.walls || (econ.walls = []);
export const fortsOf = econs => econs.flatMap(e => e.buildings.filter(b => b.kind === 'fort'));

// ---------- строительство форта ----------
function rockNear(map, x, y, r) {
  for (const k of [0.35, 0.7, 1]) for (let a = 0; a < 16; a++) {
    const q = a * Math.PI / 8;
    if (map.T.heightAt(x + Math.cos(q) * r * k, y + Math.sin(q) * r * k) >= MOUNT_H) return true;
  }
  return map.T.heightAt(x, y) >= MOUNT_H;
}

export function fortCheck(map, st, econs, W, owner, x, y) {
  if (x < 24 || y < 24 || x > WORLD_W - 24 || y > WORLD_H - 24) return { ok: false, reason: 'За краем карты' };
  const nav = map.nav, cell = nav.cellOf(x, y);
  if (!nav.inMain(x, y) || !nav.pass[cell]) return { ok: false, reason: 'Здесь вода' };
  if (st.owner[map.provinceAt(x, y)] !== owner) return { ok: false, reason: 'Строить можно только на своей земле' };
  if (map.geo.water.nearWater(x, y, FORT.water)) return { ok: false, reason: `Рядом вода: нужно ${FORT.water} px` };
  if (rockNear(map, x, y, FORT.clear)) return { ok: false, reason: `Рядом горы: нужно ${FORT.clear} px` };
  const g = FORT.gap, bad = (ax, ay) => dist(ax, ay, x, y) < g;
  if (W.caps.some(c => bad(c.x, c.y)) || econs.some(e => e.cities.some(c => bad(c.x, c.y)) || e.buildings.some(b => bad(b.x, b.y)))) return { ok: false, reason: `Слишком близко к постройке (нужно от ${g} px)` };
  const tc = towerClash(econs, W.caps, x, y);
  if (tc) return { ok: false, reason: tc };
  return { ok: true };
}

export function placeFort(map, st, econs, W, owner, kind, x, y) {
  const chk = fortCheck(map, st, econs, W, owner, x, y);
  if (!chk.ok) return chk;
  const econ = econs[owner], cost = buildCost(econ, 'fort');
  if (!canPay(econ, cost)) return { ok: false, reason: 'Не хватает: ' + lacking(econ, cost).replace('не хватает: ', '') };
  const b = addBuilding(econ, 'fort', x, y);
  b.cd = 0;
  siteBuilding(map, econs, W, b);
  return { ok: true, b };
}

// ---------- обстрел ----------
// Общий выстрел форта: ближайший враг в радиусе, урон dmg раз в every секунд. Используется миром (world) и боевой симуляцией (sim.js).
export function fortFire(f, squads, isFoe, hit, dt, shots) {
  f.cd = (f.cd || 0) - dt;
  if (f.cd > 0) return;
  if (f.hp <= 0) return;                                  // руины не стреляют
  const L = fortLv(f);
  let best = null, bd = L.range;
  for (const s of squads) {
    if (s.dead || s.hp <= 0 || !isFoe(s)) continue;
    const d = dist(f.x, f.y, s.x, s.y);
    if (d < bd) { bd = d; best = s; }
  }
  if (!best) return;
  f.cd = FORT.every;
  hit(best, L.dmg);
  if (shots) shots.push({ x0: f.x, y0: f.y - 14, x1: best.x, y1: best.y, life: 0.35 });
}

// ---------- стены ----------
export const wallPt = (w, u) => [w.ax + (w.bx - w.ax) * u, w.ay + (w.by - w.ay) * u];
export function segPts(w, i) {
  const n = w.segs.length, a = wallPt(w, i / n), b = wallPt(w, (i + 1) / n);
  return [a[0], a[1], b[0], b[1]];
}
const ceil1 = v => Math.ceil(v * 10 - 1e-9) / 10;
export function wallCost(len) {
  const k = len / WALL.per;
  return { wood: ceil1(WALL.rate.wood * k), iron: ceil1(WALL.rate.iron * k), gold: ceil1(WALL.rate.gold * k) };
}

// пересечение отрезков; возвращает [t по первому, u по второму] или null
function cross(x0, y0, x1, y1, x2, y2, x3, y3) {
  const rx = x1 - x0, ry = y1 - y0, sx = x3 - x2, sy = y3 - y2, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((x2 - x0) * sy - (y2 - y0) * sx) / den, u = ((x2 - x0) * ry - (y2 - y0) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
function roadCrosses(map, x0, y0, x1, y1) {
  const lx = Math.min(x0, x1) - 6, hx = Math.max(x0, x1) + 6, ly = Math.min(y0, y1) - 6, hy = Math.max(y0, y1) + 6;
  for (const rd of map.terrain.roads || []) {
    const b = rd.bb;
    if (b && (b[2] < lx || b[0] > hx || b[3] < ly || b[1] > hy)) continue;
    for (let i = 0; i + 1 < rd.pts.length; i++) if (cross(x0, y0, x1, y1, rd.pts[i][0], rd.pts[i][1], rd.pts[i + 1][0], rd.pts[i + 1][1])) return true;
  }
  return false;
}

// Дорога не должна идти вдоль стены: если дорога ближе ROAD_GAP px к линии стены на участке дольше ROAD_RUN px
// (и почти параллельна ей), стену строить нельзя. Пересечение под углом (ворота) разрешено.
export const WALL_ROAD = { gap: 30, run: 40, maxAngle: 20 * Math.PI / 180, step: 5, block: true };   // block: true — запрещать стену вдоль дороги; по умолчанию стена может лечь на дорогу, и там появляются ворота
export function roadAlong(map, a, b) {
  const len = dist(a.x, a.y, b.x, b.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, G = WALL_ROAD;
  const lx = Math.min(a.x, b.x) - G.gap, hx = Math.max(a.x, b.x) + G.gap, ly = Math.min(a.y, b.y) - G.gap, hy = Math.max(a.y, b.y) + G.gap;
  let run = 0;
  for (const rd of [...(map.terrain.roads || []), ...(map.terrain.paths || [])]) {
    const p = rd.pts, bb = rd.bb;
    if (!p || (bb && (bb[2] < lx || bb[0] > hx || bb[3] < ly || bb[1] > hy))) continue;
    for (let i = 0; i + 1 < p.length; i++) {
      const dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], sl = Math.hypot(dx, dy);
      if (sl < 1e-6 || Math.abs(dx * uy - dy * ux) / sl > Math.sin(G.maxAngle)) continue;        // не параллельна
      for (let d = 0; d < sl; d += G.step) {
        const qx = p[i][0] + dx * d / sl - a.x, qy = p[i][1] + dy * d / sl - a.y, al = qx * ux + qy * uy, pe = Math.abs(qx * uy - qy * ux);
        if (al >= 0 && al <= len && pe < G.gap) { run += G.step; if (run > G.run) return true; }
      }
    }
    run = 0;
  }
  return false;
}

// столица и город — не башни: к ним стена не привязывается
const isTown = n => !!n && (n.kind === 'capital' || n.kind === 'city' || n.kind === 'castle' || n.isCapital === true || n.isCity === true);

// Можно ли соединить a и b ({x, y}) стеной: до 480 px, без моря и гор, хватает ресурсов
export function wallPlan(map, econs, owner, a, b) {
  const len = dist(a.x, a.y, b.x, b.y), econ = econs[owner];
  const out = { ok: false, len, cost: wallCost(len), reason: '' };
  if (isTown(a) || isTown(b)) { out.reason = 'Стена соединяет только башни: столицу и города не трогаем'; return out; }
  const clash = wallBuildingClash(econs, capRef ? capRef.caps : [], a, b);
  if (clash) { out.reason = clash; return out; }
  if (len < 110) { out.reason = 'Выбери другую крепость или город'; return out; }
  if (len > WALL.maxLen) { out.reason = `Слишком далеко: до ${WALL.maxLen} px (сейчас ${Math.round(len)})`; return out; }
  const nav = map.nav;
  let badRun = 0;                                            // стена вплотную к воде и горам разрешена; запрет — если линия глубоко в воде (от 20 px подряд) или в центре массива
  for (let d = 0; d <= len; d += 10) {
    const x = a.x + (b.x - a.x) * d / len, y = a.y + (b.y - a.y) * d / len;
    const bad = x < 0 || y < 0 || x > WORLD_W || y > WORLD_H || !nav.inMain(x, y) || !nav.pass[nav.cellOf(x, y)] || map.T.heightAt(x, y) >= MOUNT_H + 0.06;
    badRun = bad ? badRun + 1 : 0;
    if (badRun >= 2) { out.reason = 'Стена не может идти по глубокой воде или через центр гор'; return out; }
  }
  if (WALL_ROAD.block && roadAlong(map, a, b)) { out.reason = 'Стена не может идти вдоль дороги (ближе 30 px)'; return out; }
  if (wallsOf(econ).some(w => (dist(w.ax, w.ay, a.x, a.y) < 2 && dist(w.bx, w.by, b.x, b.y) < 2) || (dist(w.ax, w.ay, b.x, b.y) < 2 && dist(w.bx, w.by, a.x, a.y) < 2))) {
    out.reason = 'Стена здесь уже есть'; return out;
  }
  if (!canPay(econ, out.cost)) { out.reason = 'Не хватает: ' + lacking(econ, out.cost).replace('не хватает: ', ''); return out; }
  out.ok = true;
  return out;
}

export function buildWall(map, econs, owner, a, b) {
  const plan = wallPlan(map, econs, owner, a, b);
  if (!plan.ok) return plan;
  const econ = econs[owner];
  pay(econ, plan.cost);
  const n = Math.ceil(plan.len / WALL.seg);
  const w = { id: (econ.wallId = (econ.wallId || 0) + 1), owner, ax: a.x, ay: a.y, bx: b.x, by: b.y, len: plan.len, level: 1, born: Date.now(), segs: [], fortAId: a.id ?? null, fortBId: b.id ?? null };
  for (let i = 0; i < n; i++) {
    const [x0, y0, x1, y1] = [a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, a.x + (b.x - a.x) * (i + 1) / n, a.y + (b.y - a.y) * (i + 1) / n];
    const gate = false;                                      // ворота ставит игрок кнопкой «Ворота посередине»
    const hp = gate ? WALL.gateHp : WALL.hp;
    w.segs.push({ hp, max: hp, gate });
  }
  wallsOf(econ).push(w);
  return { ok: true, w, gates: w.segs.filter(s => s.gate).length, cost: plan.cost, len: plan.len };
}

// Первая стена любого владельца на пути (без фильтра по войне): нужна для навигации своих отрядов
function wallHitAny(econs, x0, y0, x1, y1) {
  for (const e of econs) {
    for (const w of e.walls || []) {
      if (Math.max(x0, x1) < Math.min(w.ax, w.bx) - 4 || Math.min(x0, x1) > Math.max(w.ax, w.bx) + 4 ||
          Math.max(y0, y1) < Math.min(w.ay, w.by) - 4 || Math.min(y0, y1) > Math.max(w.ay, w.by) + 4) continue;
      const c = cross(x0, y0, x1, y1, w.ax, w.ay, w.bx, w.by);
      if (!c) continue;
      return { w, i: Math.min(w.segs.length - 1, Math.floor(c[1] * w.segs.length)), owner: e.id };
    }
  }
  return null;
}

// Подключение к миру: W.fortStep(dt) — обстрел, W.wallCheck(...) — преграда на шаге отряда. Вызывается из main.js.
export function attachForts(W, econs, map) {
  W.shots = [];
  capRef = W;
  const hostile = (a, b) => (W.hostile ? W.hostile(a, b) : a !== b);
  W.fortStep = dt => {
    for (const sh of W.shots) sh.life -= dt;
    W.shots = W.shots.filter(sh => sh.life > 0);
    for (const e of econs) for (const f of e.buildings) {
      if (f.kind !== 'fort') continue;
      fortFire(f, W.squads, s => hostile(e.id, s.owner), (s, d) => { s.pend += d * (1 - TYPES[s.type].armor); }, dt, W.shots);
    }
  };
  // стена — непроходима для всех; проход только через ворота (своим — всегда, врагам — пока ворота целы)
  W.wallCheck = (s, x0, y0, x1, y1, dt) => {
    const h = wallHitAny(econs, x0, y0, x1, y1);
    if (!h) return false;
    const { w, i, owner } = h, seg = w.segs[i], T = TYPES[s.type];
    const friend = owner === s.owner || !hostile(s.owner, owner);
    if (seg.gate && (friend || seg.hp <= 0)) return false;            // ворота открыты
    // обход: один раз на путь — к воротам этой стены (если есть), иначе к концу стены
    if (s.path && (s.bypW !== w.id || s.bypP !== s.path)) {
      s.bypW = w.id; s.bypP = s.path;
      const G = gateOfWall(w);
      if (G) { s.path.splice(s.pi, 0, G); return true; }
      if (friend) {
        const goal = s.path[s.path.length - 1], ux = (w.bx - w.ax) / w.len, uy = (w.by - w.ay) / w.len;
        const side = Math.sign(ux * (s.y - w.ay) - uy * (s.x - w.ax)) || 1;
        let best = null, bx = Infinity;
        for (const [ex, ey, k] of [[w.ax, w.ay, -1], [w.bx, w.by, 1]]) {
          const wx = ex + ux * 50 * k - uy * 30 * side, wy = ey + uy * 50 * k + ux * 30 * side;
          if (!map.nav.pass[map.nav.cellOf(wx, wy)]) continue;
          const extra = dist(s.x, s.y, wx, wy) + dist(wx, wy, goal[0], goal[1]) - dist(s.x, s.y, goal[0], goal[1]);
          if (extra < bx) { bx = extra; best = [wx, wy]; }
        }
        if (best && bx <= 320) { s.path.splice(s.pi, 0, best); return true; }
      }
    }
    if (friend) return true;                                           // своя глухая стена без обхода: отряд ждёт, ворота нужны
    // штурм сегмента врага
    seg.hp -= T.dps * count(s) * dt * 0.5 * (1 - WALL_LV[Math.min(5, w.level || 1)].armor / 100) * (W.morale ? W.morale[s.owner] : 1);
    if (seg.hp <= 0) seg.hp = 0;
    return true;
  };
}

// ---------- автостена между двумя крепостями и ворота ----------
export const gateIndex = w => Math.floor(w.segs.length / 2);
export function nearestFort(econs, owner, x, y) {
  let best = null, bd = Infinity;
  for (const b of econs[owner].buildings) if (b.kind === 'fort') { const d = dist(b.x, b.y, x, y); if (d < bd) { bd = d; best = b; } }
  return best;
}
// Авто-соединение: до 2 ближайших своих крепостей в радиусе autoLen, между которыми ещё нет стены
export function autoLinks(map, econs, owner, x, y) {
  const near = econs[owner].buildings
    .filter(b => b.kind === 'fort' && Math.hypot(b.x - x, b.y - y) <= WALL.autoLen)
    .sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))
    .slice(0, WALL.autoMax);
  const out = [];
  for (const a of near) { const wp = wallPlan(map, econs, owner, a, { x, y }); if (wp.ok) out.push({ a, wp }); }
  return out;
}
// Предпросмотр крепости: цена = форт + все авто-стены; anchor/wall — первая стена для линии предпросмотра
export function fortPlan(map, st, econs, W, owner, x, y) {
  const econ = econs[owner], fcost = buildCost(econ, 'fort');
  const chk = fortCheck(map, st, econs, W, owner, x, y);
  const links = autoLinks(map, econs, owner, x, y);
  const sum = links.reduce((t, l) => ({ wood: t.wood + l.wp.cost.wood, iron: t.iron + l.wp.cost.iron, gold: t.gold + l.wp.cost.gold }), { wood: 0, iron: 0, gold: 0 });
  const cost = { wood: fcost.wood + sum.wood, iron: fcost.iron + sum.iron, gold: fcost.gold + sum.gold };
  const first = links[0] || null;
  if (!chk.ok) return { ok: false, reason: chk.reason, anchor: first && first.a, wall: first && first.wp, cost, links };
  const reason = canPay(econ, cost) ? '' : 'Не хватает на крепость и стены: ' + lacking(econ, cost).replace('не хватает: ', '');
  return { ok: !reason, reason, anchor: first ? first.a : null, wall: first ? { ...first.wp, ok: !reason, reason: reason || first.wp.reason } : null, cost, links };
}
// Ставит крепость и автоматически стены ко всем подходящим своим крепостям рядом
export function placeFortWall(map, st, econs, W, owner, x, y) {
  const p = fortPlan(map, st, econs, W, owner, x, y);
  if (!p.ok) return p;
  const r = placeFort(map, st, econs, W, owner, 'fort', x, y);
  if (!r.ok) return r;
  let first = null;
  for (const l of p.links) {
    const w = buildWall(map, econs, owner, l.a, r.b);
    if (!w.ok) continue;
    if (!first) first = w.w;                                   // стена глухая: ворота игрок ставит сам
  }
  return { ok: true, b: r.b, wall: first, len: first ? first.len : 0, links: p.links.length };
}
// Каскад: удаляет все стены (вместе с сегментами и воротами), привязанные к башне fid владельца owner
// Снос одной стены вместе с её воротами (ворота — часть стены: сегмент с gate)
export function removeWall(econs, owner, wid) {
  const e = econs[owner];
  if (!e || !e.walls) return false;
  const i = e.walls.findIndex(w => w.id === wid);
  if (i < 0) return false;
  e.walls.splice(i, 1);
  return true;
}
export function removeFortCascade(econs, owner, fid) {
  const e = econs[owner];
  if (!e || !e.walls) return 0;
  const before = e.walls.length;
  e.walls = e.walls.filter(w => w.fortAId !== fid && w.fortBId !== fid);
  return before - e.walls.length;
}
// Ручная стена между двумя своими башнями (режим «Стена» в «Стройке»); ворота — автоматически на дороге
export function manualWall(map, econs, W, owner, a, b) {
  return buildWall(map, econs, owner, a, b);                    // глухая стена; ворота ставятся вручную (placeGate)
}
// Ворота ставятся бесплатно в середину стены; дорога ведёт к ближайшей сети дорог
function stubRoad(map, w, gx, gy, E = null) {
  const len = Math.hypot(w.bx - w.ax, w.by - w.ay) || 1, ux = (w.bx - w.ax) / len, uy = (w.by - w.ay) / len, L = 70;
  const nx = -uy, ny = ux;
  const sides = E ? [Math.sign((E[0] - gx) * nx + (E[1] - gy) * ny) || 1] : [1, -1];   // та же сторона, что у выхода
  for (const s of sides) {
    const ex = gx + nx * s * L, ey = gy + ny * s * L;
    if (!map.nav.pass[map.nav.cellOf(ex, ey)]) continue;
    const pts = E ? [[gx, gy], E, [ex, ey]] : [[gx, gy], [ex, ey]];
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const path = { pts, at: [gx, gy], w: M.ROAD_VILLAGE, bridges: [], bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    map.terrain.paths.push(path);
    map.cutAlong(path.pts, TREE_GAP);
    map.paint([path.bb[0] - 8, path.bb[1] - 8, path.bb[2] + 8, path.bb[3] + 8], c => drawBranch(c, path, map.terrain));
    return path;
  }
  return null;
}
// Точка пересечения оси стены с дорогой: ворота ставятся строго там, чтобы дорога шла под центральной аркой
function roadCrossing(map, w, clear) {
  const L = w.len, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L, wx0 = Math.min(w.ax, w.bx) - 20, wx1 = Math.max(w.ax, w.bx) + 20, wy0 = Math.min(w.ay, w.by) - 20, wy1 = Math.max(w.ay, w.by) + 20;
  let best = null;
  for (const r of [...(map.terrain.roads || []), ...(map.terrain.paths || [])]) {
    const p = r.pts, bb = r.bb;
    if (!p || (bb && (bb[2] < wx0 || bb[0] > wx1 || bb[3] < wy0 || bb[1] > wy1))) continue;
    for (let i = 0; i + 1 < p.length; i++) {
      const ax = p[i][0], ay = p[i][1], d1x = p[i + 1][0] - ax, d1y = p[i + 1][1] - ay, d2x = w.bx - w.ax, d2y = w.by - w.ay;
      const den = d1x * d2y - d1y * d2x;
      if (Math.abs(den) < 1e-9) continue;
      const qx = w.ax - ax, qy = w.ay - ay, t = (qx * d2y - qy * d2x) / den, u = (qx * d1y - qy * d1x) / den;
      if (t < 0 || t > 1 || u <= 0 || u >= 1) continue;
      const d = u * L;
      if (!clear(d)) continue;
      const score = Math.abs(d - L / 2);
      if (!best || score < best.score) best = { d, score, G: [ax + d1x * t, ay + d1y * t], dir: [d1x, d1y] };
    }
  }
  return best;
}
export function openGate(map, econs, W, owner, w) {
  if (w.owner !== owner) return { ok: false, reason: 'Это не ваша стена' };
  if (w.gate || w.segs.some(g => g.gate)) return { ok: false, reason: 'Ворота уже есть' };
  const L = w.len, n = w.segs.length, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
  // башни на концах и каждые 90 px: ворота не ближе GATE_CLEAR к ним
  const towers = [0, L];
  for (let t = WALL.tower; t < L - 20; t += WALL.tower) towers.push(t);
  const clear = t => towers.every(q => Math.abs(q - t) >= GATE_CLEAR);
  const hit = roadCrossing(map, w, clear);                         // 1) строго в точке пересечения стены с дорогой
  let d = hit ? hit.d : null;
  for (let off = 0; off <= L / 2 && d === null; off += 2) {         // 2) иначе ближайшее к середине свободное место
    for (const sg of [1, -1]) { const c = L / 2 + sg * off; if (c > 0 && c < L && clear(c)) { d = c; break; } }
  }
  if (d === null) return { ok: false, reason: 'Здесь не поставить ворота: башни слишком близко' };
  const G = hit ? hit.G : [w.ax + ux * d, w.ay + uy * d], nx = -uy, ny = ux, EXT = 1.05 * ROAD_W + 4;
  let E = null;
  if (!hit) for (const sg of [1, -1]) {                             // выход строго перпендикулярно стене, в проходимую сторону
    const ex = G[0] + nx * sg * EXT, ey = G[1] + ny * sg * EXT;
    if (map.nav.pass[map.nav.cellOf(ex, ey)]) { E = [ex, ey]; break; }
  }
  const gi = Math.min(n - 1, Math.floor(d / L * n));
  const gh = GATE_HP[Math.min(5, w.level || 1)]; w.segs[gi].gate = true; w.segs[gi].max = gh; w.segs[gi].hp = gh;
  w.gate = { d, G, E, onRoad: !!hit };
  if (hit) return { ok: true, path: null, G, E: null };             // дорога уже проходит под аркой
  const path = (E && gateRoad(map, econs, W, E[0], E[1], [G, E])) || stubRoad(map, w, G[0], G[1], E);
  return { ok: true, path, G, E };
}


// Ворота в точке (wx, wy) на своей стене: проём в один сегмент (30 px) с башнями-пилонами; стоимость GATE_COST
export function placeGate(map, econs, W, owner, w, wx, wy) {
  if (!w || w.owner !== owner) return { ok: false, reason: 'Это не ваша стена' };
  if (w.len < 110) return { ok: false, reason: 'Ворота ставятся на стену от 110 px' };
  if (w.gate || w.segs.some(g => g.gate)) return { ok: false, reason: 'На этой стене уже есть ворота' };
  const econ = econs[owner];
  if (!canPay(econ, GATE_COST)) return { ok: false, reason: 'Не хватает на ворота: ' + lacking(econ, GATE_COST).replace('не хватает: ', '') };
  const L = w.len, n = w.segs.length, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L;
  const d = Math.max(0, Math.min(L, (wx - w.ax) * ux + (wy - w.ay) * uy));
  const towers = [0, L];
  for (let t = WALL.tower; t < L - 20; t += WALL.tower) towers.push(t);
  if (towers.some(q => Math.abs(q - d) < GATE_CLEAR)) return { ok: false, reason: `Ворота не ближе ${GATE_CLEAR} px к башне` };
  pay(econ, GATE_COST);
  const gi = Math.min(n - 1, Math.floor(d / L * n)), gh = GATE_HP[Math.min(5, w.level || 1)];
  w.segs[gi].gate = true; w.segs[gi].max = gh; w.segs[gi].hp = gh;
  const G = [w.ax + ux * d, w.ay + uy * d], nx = -uy, ny = ux, EXT = 1.05 * ROAD_W + 4;
  let E = null;
  for (const sg of [1, -1]) {
    const ex = G[0] + nx * sg * EXT, ey = G[1] + ny * sg * EXT;
    if (map.nav.pass[map.nav.cellOf(ex, ey)]) { E = [ex, ey]; break; }
  }
  w.gate = { d, G, E, onRoad: false };
  const path = (E && gateRoad(map, econs, W, E[0], E[1], [G, E])) || stubRoad(map, w, G[0], G[1], E);
  return { ok: true, G, E, path };
}
// точка ворот стены (для навигации отрядов) или null
export function gateOfWall(w) {
  if (w.gate && w.gate.G) return w.gate.G;
  const gi = w.segs.findIndex(g => g.gate);
  if (gi < 0) return null;
  const L = w.len, ux = (w.bx - w.ax) / L, uy = (w.by - w.ay) / L, d = (gi + 0.5) / w.segs.length * L;
  return [w.ax + ux * d, w.ay + uy * d];
}

// ---------- прокачка и ремонт стен ----------
export function wallStats(w) {
  const lv = Math.min(5, w.level || 1);
  let hp = 0, max = 0;
  for (const g of w.segs) { hp += Math.max(0, g.hp); max += g.max; }
  const gi = w.segs.findIndex(g => g.gate);
  return { lv, hp, max, armor: WALL_LV[lv].armor, gate: gi >= 0 ? w.segs[gi] : null, gateMax: GATE_HP[lv] };
}
export function wallUpCost(w) {
  const lv = w.level || 1;
  if (lv >= 5) return null;
  const k = WALL_LV[lv + 1].up, base = wallCost(w.len);
  return { wood: ceil1(base.wood * k), iron: ceil1(base.iron * k), gold: ceil1(base.gold * k) };
}
export function upgradeWall(econ, w) {
  const lv = w.level || 1;
  if (lv >= 5) return { ok: false, reason: 'максимальный уровень' };
  const cost = wallUpCost(w);
  if (!canPay(econ, cost)) return { ok: false, reason: lacking(econ, cost) };
  pay(econ, cost);
  w.level = lv + 1;
  for (const g of w.segs) {                                       // новый запас прочности; разрушенные сегменты остаются руинами до ремонта
    const nm = g.gate ? GATE_HP[w.level] : WALL_LV[w.level].hp;
    if (g.hp > 0) g.hp += nm - g.max;
    g.max = nm;
  }
  return { ok: true, cost };
}
export function wallRepairInfo(econ, w) {
  const st = wallStats(w), missing = Math.max(0, st.max - st.hp), need = Math.ceil(missing / REPAIR_STEP);
  const units = Math.min(need, Math.floor(econ.res.wood), Math.floor(econ.res.gold));
  return { missing, need, units, hp: Math.min(missing, units * REPAIR_STEP) };
}
export function repairWall(econ, w) {
  const r = wallRepairInfo(econ, w);
  if (r.missing <= 0) return { ok: false, reason: 'стена целая' };
  if (r.units <= 0) return { ok: false, reason: 'не хватает: дерево или золото' };
  econ.res.wood -= r.units; econ.res.gold -= r.units;
  let left = r.hp;
  for (const g of w.segs) { if (left <= 0) break; const add = Math.min(left, g.max - Math.max(0, g.hp)); if (add > 0) { g.hp = Math.max(0, g.hp) + add; left -= add; } }
  return { ok: true, hp: r.hp, full: r.units >= r.need };
}
