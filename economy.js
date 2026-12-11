// Экономика: у каждой страны общая казна, столица, города и здания на карте. Время непрерывное:
// доход и расход начисляются каждый тик (ratePerDay / DAY_SECONDS * dt * gameSpeed). Чистая логика, без DOM.

export const RESOURCES = ['food', 'wood', 'gold', 'iron', 'manpower'];
export const RES_NAME = { food: 'Еда', wood: 'Дерево', gold: 'Золото', iron: 'Железо', manpower: 'Люди' };
export const RES_GEN = { food: 'Еды', wood: 'Дерева', gold: 'Золота', iron: 'Железа', manpower: 'Людей' };
export const START_RES = { food: 300, wood: 250, iron: 100, gold: 400, manpower: 150 };
export const DAY_SECONDS = 5.0;          // один игровой день на скорости 1x: 5 секунд (2.5 на 2x, 1.67 на 3x)
export const MAX_LV = 5;
export const CASTLE_MAX = 5;
export const MANPOWER_BASE = 200;        // лимит людей: 200 + 150 за каждую казарму + 100 за каждый город
export const MANPOWER_PER_BARRACKS = 150;
export const MANPOWER_PER_CITY = 100;
export const MORALE_MIN = 30;            // без золота при минусе боевой дух падает на 1 % в секунду, но не ниже 30 %
export const MORALE_DROP = 1;
export const MORALE_REGEN = 0.5;
export const REPAIR_STEP = 10;           // 1 дерево + 1 золото за каждые 10 HP

// kind -> параметры. prod — доход за день на ур. 1, mult — прирост за каждый следующий уровень,
// upkeep — расход за день (не растёт с уровнем), hp — прочность на ур. 1, hpLv — прибавка за уровень,
// cost — цена постройки, up(lv) — цена улучшения с уровня lv на lv+1
const lin = o => lv => { const r = {}; for (const [k, v] of Object.entries(o)) r[k] = v * lv; return r; };
export const BUILDINGS = {
  farm:     { name: 'Ферма',     short: 'Ферма',     cost: { wood: 60, gold: 40 },            up: lin({ wood: 50, gold: 35 }),            prod: { food: 12 },    mult: 0.40, hp: 250, hpLv: 60 },
  sawmill:  { name: 'Лесопилка', short: 'Лесопилка', cost: { wood: 50, gold: 50 },            up: lin({ wood: 45, gold: 40 }),            prod: { wood: 10 },    mult: 0.40, hp: 250, hpLv: 60 },
  forge:    { name: 'Кузница',   short: 'Кузница',   cost: { wood: 80, gold: 70 },            up: lin({ wood: 70, gold: 60 }),            prod: { iron: 6 },     mult: 0.40, hp: 300, hpLv: 75, upkeep: { wood: 2 } },
  market:   { name: 'Рынок',     short: 'Рынок',     cost: { wood: 90, gold: 60 },            up: lin({ wood: 80, gold: 50 }),            prod: { gold: 10 },    mult: 0.40, hp: 250, hpLv: 60 },
  barracks: { name: 'Казарма',   short: 'Казарма',   cost: { wood: 100, iron: 60, gold: 80 }, up: lin({ wood: 80, iron: 50, gold: 70 }), prod: { manpower: 8 }, mult: 0.35, hp: 350, hpLv: 90, upkeep: { gold: 3 } },
};
export const ORDER = ['farm', 'sawmill', 'forge', 'market', 'barracks'];
export const CASTLE = {   // столица
  name: 'Столица', short: 'Столица', up: lin({ gold: 250, wood: 150, iron: 80 }),
  prod: { gold: 10, food: 8, wood: 5, iron: 3, manpower: 4 }, mult: 0.35, hp: 1500, hpLv: 400,
};
export const CITY = {     // город: основание — отдельная кнопка в нижнем меню
  name: 'Город', short: 'Город', cost: { gold: 250, wood: 200, food: 100 }, up: lin({ gold: 180, wood: 120 }),
  prod: { gold: 6, food: 5, wood: 3, manpower: 2 }, mult: 0.35, hp: 900, hpLv: 250,
};
export const CITY_SCALE = 0.75;   // малый замок города: 0.75 размера столицы
export const specOf = kind => (kind === 'castle' ? CASTLE : kind === 'city' ? CITY : BUILDINGS[kind]);

// Войска: need — уровень казармы, cost — цена отряда
export const TROOPS = {
  infantry:  { name: 'Пехота',     need: 1, cost: { food: 30, gold: 20 } },
  sniper:    { name: 'Снайперы',   need: 2, cost: { food: 25, gold: 45, iron: 4 } },
  cavalry:   { name: 'Конница',    need: 3, cost: { food: 40, gold: 55, wood: 20 } },
  artillery: { name: 'Артиллерия', need: 4, cost: { wood: 60, gold: 80, iron: 20 } },
  tank:      { name: 'Танк',       need: 5, cost: { gold: 160, iron: 80 } },
  // новые типы: пока цена и требования как у пехоты
  shieldbearer:  { name: 'Щитоносцы',    need: 1, cost: { food: 30, gold: 20 } },
  archer:        { name: 'Лучники',      need: 1, cost: { food: 30, gold: 20 } },
  crossbowman:   { name: 'Арбалетчики',  need: 1, cost: { food: 30, gold: 20 } },
  spearman:      { name: 'Копейщики',    need: 1, cost: { food: 30, gold: 20 } },
  scout:         { name: 'Разведчики',   need: 1, cost: { food: 30, gold: 20 } },
  battering_ram: { name: 'Осадный таран', need: 3, cost: { wood: 120, gold: 80, iron: 60 } },
};
export const TROOP_ORDER = ['infantry', 'shieldbearer', 'archer', 'crossbowman', 'spearman', 'cavalry', 'scout', 'battering_ram'];

export function createEconomy(id, name) {
  return { id, name, res: { ...START_RES }, castle: 1, capHp: CASTLE.hp, buildings: [], cities: [], nextId: 1, age: 1, morale: 100 };
}

// ---------- уровни, HP, множители ----------
export const levelCap = () => MAX_LV;
export const incomeMult = (kind, lv) => 1 + (Math.max(1, lv) - 1) * specOf(kind).mult;
export const maxHpOf = (kind, lv) => { const s = specOf(kind); return s.hpAt ? s.hpAt(Math.max(1, lv)) : s.hp + s.hpLv * (Math.max(1, lv) - 1); };
export const levelOf = (econ, b) => (b.kind === 'castle' ? econ.castle : b.lv);
export const hpOf = (econ, b) => (b.kind === 'castle' ? econ.capHp : b.hp);
export const maxHpFor = (econ, b) => maxHpOf(b.kind, levelOf(econ, b));
export const countKind = (econ, kind) => (kind === 'city' ? econ.cities.length : econ.buildings.reduce((a, b) => a + (b.kind === kind ? 1 : 0), 0));

export function zoneOutput(kind, lv) {
  const out = {}, m = incomeMult(kind, lv);
  for (const [r, v] of Object.entries(specOf(kind).prod || {})) out[r] = v * m;
  return out;
}
export function zoneUpkeep(kind) {
  const out = {};
  for (const [r, v] of Object.entries(specOf(kind).upkeep || {})) out[r] = v;
  return out;
}

// ---------- цены ----------
export const buildCost = (econ, kind) => ({ ...BUILDINGS[kind].cost });
export const cityCost = () => ({ ...CITY.cost });
export const upgradeCost = (econ, b) => specOf(b.kind).up(levelOf(econ, b));
export const castleCost = econ => CASTLE.up(econ.castle);

export const canPay = (econ, cost) => Object.entries(cost).every(([r, v]) => econ.res[r] >= v);
export const pay = (econ, cost) => { for (const [r, v] of Object.entries(cost)) econ.res[r] -= v; };
export function lacking(econ, cost) {
  const r = Object.keys(cost).find(k => econ.res[k] < cost[k]);
  return r ? 'не хватает: ' + RES_NAME[r].toLowerCase() : '';
}

// Можно ли улучшить здание (kind: 'castle' — столица, 'city' — город)
export function canUpgrade(econ, b) {
  const lv = levelOf(econ, b);
  if (lv >= MAX_LV) return { ok: false, reason: 'максимальный уровень' };
  const cost = upgradeCost(econ, b);
  return canPay(econ, cost) ? { ok: true, cost } : { ok: false, reason: lacking(econ, cost), cost };
}

export function upgrade(econ, b) {
  const chk = canUpgrade(econ, b);
  if (!chk.ok) return chk;
  pay(econ, chk.cost);
  const sp = specOf(b.kind), lv0 = levelOf(econ, b), add = sp.hpAt ? sp.hpAt(lv0 + 1) - sp.hpAt(lv0) : sp.hpLv;
  if (b.kind === 'castle') { econ.castle++; econ.capHp += add; }
  else { b.lv++; b.hp += add; for (const [r, v] of Object.entries(chk.cost)) b.spent[r] = (b.spent[r] || 0) + v; }
  return chk;
}

// ---------- ремонт: 1 дерево + 1 золото за каждые 10 HP (пропорционально, сколько хватает ресурсов) ----------
export function repairInfo(econ, b) {
  const missing = Math.max(0, maxHpFor(econ, b) - hpOf(econ, b));
  const need = Math.ceil(missing / REPAIR_STEP);
  const units = Math.min(need, Math.floor(econ.res.wood), Math.floor(econ.res.gold));
  return { missing, need, units, cost: { wood: need, gold: need }, hp: Math.min(missing, units * REPAIR_STEP) };
}
export function repair(econ, b) {
  const r = repairInfo(econ, b);
  if (r.missing <= 0) return { ok: false, reason: 'здание целое' };
  if (r.units <= 0) return { ok: false, reason: 'не хватает: дерево или золото' };
  econ.res.wood -= r.units; econ.res.gold -= r.units;
  const add = r.hp;
  if (b.kind === 'castle') econ.capHp = Math.min(maxHpFor(econ, b), econ.capHp + add); else b.hp = Math.min(maxHpFor(econ, b), b.hp + add);
  return { ok: true, hp: add, units: r.units, full: r.units >= r.need };
}

// Новое здание в точке. Проверку места делает world.js. Возвращает здание или null.
export function addBuilding(econ, kind, x, y) {
  const cost = buildCost(econ, kind);
  if (!canPay(econ, cost)) return null;
  pay(econ, cost);
  const b = { id: econ.nextId++, owner: econ.id, kind, lv: 1, x, y, hp: BUILDINGS[kind].hp, spent: { ...cost } };
  econ.buildings.push(b);
  if (kind === 'forge') econ.age = Math.max(econ.age, 2);
  return b;
}

// Основание города: списывает 250 золота, 200 дерева и 100 еды
export function addCity(econ, x, y) {
  const cost = cityCost();
  if (!canPay(econ, cost)) return null;
  pay(econ, cost);
  const c = { id: econ.nextId++, owner: econ.id, kind: 'city', lv: 1, x, y, hp: CITY.hp, spent: { ...cost } };
  econ.cities.push(c);
  return c;
}

// Снос: возвращаем половину потраченного
export function demolish(econ, b) {
  const i = econ.buildings.indexOf(b);
  if (i < 0) return null;
  econ.buildings.splice(i, 1);
  const back = {};
  for (const [r, v] of Object.entries(b.spent)) { back[r] = Math.floor(v / 2); econ.res[r] += back[r]; }
  return back;
}

// ---------- доходы ----------
export const maxManpower = econ => MANPOWER_BASE + MANPOWER_PER_BARRACKS * countKind(econ, 'barracks') + MANPOWER_PER_CITY * econ.cities.length + CAPTURED_POP * econ.cities.filter(c => c.captured).length;

// Чистый доход страны за день: столица + города + здания − расходы
export function dailyIncome(econ) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0, manpower: 0 };
  const add = (kind, lv) => {
    for (const [r, v] of Object.entries(zoneOutput(kind, lv))) inc[r] += v;
    for (const [r, v] of Object.entries(zoneUpkeep(kind))) inc[r] -= v;
  };
  add('castle', econ.castle);
  for (const c of econ.cities) add('city', c.lv);
  for (const b of econ.buildings) if (!b.ruined) add(b.kind, b.lv);
  for (const c of econ.cities) if (c.captured) { inc.gold += CAPTURED_GOLD; inc.food += CAPTURED_FOOD; }   // бывшая столица победителя
  inc.gold += econ.tribute || 0;
  inc.gold += econ.trade || 0;            // торговые договоры: +5 в день каждому партнёру           // дань вассала (−) или сюзерену (+), см. diplomacy.js
  return inc;
}

export const barracksLevel = econ => econ.buildings.reduce((a, b) => (b.kind === 'barracks' && !b.ruined ? Math.max(a, b.lv) : a), 0);
export const armyCap = econ => 3 + 3 * econ.buildings.reduce((a, b) => a + (b.kind === 'barracks' && !b.ruined ? b.lv : 0), 0);   // отрядов

// Непрерывный шаг: days — игровых дней за тик (dt * скорость / DAY_SECONDS), secs — игровых секунд (dt * скорость)
export function stepEconomy(econ, days, secs = days * DAY_SECONDS) {
  if (days <= 0) return;
  const inc = dailyIncome(econ);
  for (const r of RESOURCES) econ.res[r] = Math.max(0, econ.res[r] + inc[r] * days);
  econ.res.manpower = Math.min(econ.res.manpower, maxManpower(econ));
  if (econ.res.gold <= 0 && inc.gold < 0) econ.morale = Math.max(MORALE_MIN, econ.morale - MORALE_DROP * secs);
  else if (econ.morale < 100) econ.morale = Math.min(100, econ.morale + MORALE_REGEN * secs);
}
// Один целый день (для тестов и ботов)
export const stepDay = econ => stepEconomy(econ, 1, DAY_SECONDS);

export const totalLevel = econ => econ.castle + econ.buildings.reduce((a, b) => a + b.lv, 0) + econ.cities.reduce((a, c) => a + c.lv, 0);

// Доход столицы и городов без зданий и без дани (для дипломатии)
export function baseIncome(econ) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0, manpower: 0 };
  for (const [r, v] of Object.entries(zoneOutput('castle', econ.castle))) inc[r] += v;
  for (const c of econ.cities) for (const [r, v] of Object.entries(zoneOutput('city', c.lv))) inc[r] += v;
  return inc;
}

// бонусы бывшей столицы у победителя (захваченный город с сохранённым восьмиугольником)
export const CAPTURED_GOLD = 15, CAPTURED_FOOD = 10, CAPTURED_POP = 80;

// ---------- быстрый ремонт построек (после разрушений в бою) ----------
export const QUICK_PCT = 0.16;                       // полное восстановление за 16% базовой стоимости постройки
export function quickRepairCost(b) {
  const base = (specOf(b.kind) || {}).cost || { wood: 60, gold: 40 };
  return { wood: Math.max(3, Math.round((base.wood || 0) * QUICK_PCT)), gold: Math.max(3, Math.round((base.gold || 0) * QUICK_PCT)) };
}
export function quickRepairInfo(econ, b) {
  const need = !!b.ruined || (b.hp ?? maxHpFor(econ, b)) < maxHpFor(econ, b);
  const cost = quickRepairCost(b);
  return { need, ok: need && canPay(econ, cost), cost, pct: Math.round(QUICK_PCT * 100) };
}
export function quickRepair(econ, b) {
  const q = quickRepairInfo(econ, b);
  if (!q.need) return { ok: false, reason: 'здание цело' };
  if (!canPay(econ, q.cost)) return { ok: false, reason: 'не хватает дерева или золота' };
  pay(econ, q.cost);
  b.hp = maxHpFor(econ, b); b.ruined = false;
  return { ok: true, cost: q.cost };
}

