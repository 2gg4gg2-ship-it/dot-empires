// Экономика: у каждой страны общая казна и список зданий, стоящих на карте в любых точках.
// Чистая логика, без DOM и рисования.

export const RESOURCES = ['food', 'wood', 'gold', 'iron'];
export const RES_NAME = { food: 'Еда', wood: 'Дерево', gold: 'Золото', iron: 'Железо' };
export const RES_GEN = { food: 'Еды', wood: 'Дерева', gold: 'Золота', iron: 'Железа' };
export const START_RES = { food: 300, wood: 200, gold: 150, iron: 0 };
export const CAPITAL_INCOME = { food: 5, wood: 5, gold: 3, iron: 1 };   // доход самой столицы в день
export const COST_GROWTH = 1.55;       // каждый следующий уровень дороже
export const SAME_KIND_GROWTH = 0.18;  // каждое следующее здание того же вида дороже на 18 %
export const CASTLE_MAX = 4;
export const MAX_LV = 5;

// prod — выработка за один уровень в день; upkeep — расход за уровень в день
export const BUILDINGS = {
  farm:     { name: 'Ферма',          short: 'Ферма',     base: { wood: 40, gold: 30 },  prod: { food: 6 } },
  sawmill:  { name: 'Лесопилка',      short: 'Лесопилка', base: { wood: 30, gold: 50 },  prod: { wood: 5 } },
  forge:    { name: 'Кузница / Печь', short: 'Кузница',   base: { wood: 80, gold: 120 }, prod: { iron: 3 } },
  market:   { name: 'Рынок',          short: 'Рынок',     base: { wood: 60, gold: 80 },  prod: { gold: 5 } },
  barracks: { name: 'Казарма',        short: 'Казарма',   base: { wood: 70, gold: 100 }, prod: {}, upkeep: { food: 3, gold: 1 } },
};
export const ORDER = ['farm', 'sawmill', 'forge', 'market', 'barracks'];
export const CASTLE = { name: 'Замок', base: { wood: 120, gold: 150 } };

// Войска: need — уровень казармы, cost — цена отряда
export const TROOPS = {
  infantry:  { name: 'Пехота',     need: 1, cost: { food: 30, gold: 20 } },
  sniper:    { name: 'Снайперы',   need: 2, cost: { food: 25, gold: 45, iron: 4 } },
  cavalry:   { name: 'Конница',    need: 3, cost: { food: 40, gold: 55, wood: 20 } },
  artillery: { name: 'Артиллерия', need: 4, cost: { wood: 60, gold: 80, iron: 20 } },
  tank:      { name: 'Танк',       need: 5, cost: { gold: 160, iron: 80 } },
};
export const TROOP_ORDER = ['infantry', 'sniper', 'cavalry', 'artillery', 'tank'];

export function createEconomy(id, name) {
  return { id, name, res: { ...START_RES }, castle: 1, buildings: [], nextId: 1, age: 1 };
}

// Максимальный уровень зданий зависит от замка: замок 1 — до 2 уровня, замок 4 — до 5
export const levelCap = econ => Math.min(MAX_LV, econ.castle + 1);

const scaleCost = (base, k) => { const o = {}; for (const [r, v] of Object.entries(base)) o[r] = Math.round(v * k); return o; };
export const countKind = (econ, kind) => econ.buildings.reduce((a, b) => a + (b.kind === kind ? 1 : 0), 0);

export function buildCost(econ, kind) {
  return scaleCost(BUILDINGS[kind].base, 1 + SAME_KIND_GROWTH * countKind(econ, kind));
}
export function upgradeCost(econ, b) {
  const cost = scaleCost(BUILDINGS[b.kind].base, Math.pow(COST_GROWTH, b.lv));
  if (b.kind === 'barracks') cost.iron = 8 * (b.lv + 1);
  return cost;
}
export function castleCost(econ) {
  const lv = econ.castle, cost = scaleCost(CASTLE.base, Math.pow(COST_GROWTH, lv - 1));
  if (lv >= 2) cost.iron = 15 * (lv - 1);
  return cost;
}

export const canPay = (econ, cost) => Object.entries(cost).every(([r, v]) => econ.res[r] >= v);
export const pay = (econ, cost) => { for (const [r, v] of Object.entries(cost)) econ.res[r] -= v; };
export function lacking(econ, cost) {
  const r = Object.keys(cost).find(k => econ.res[k] < cost[k]);
  return r ? 'не хватает: ' + RES_NAME[r].toLowerCase() : '';
}

// Можно ли улучшить здание (kind = 'castle' — улучшение замка столицы)
export function canUpgrade(econ, b) {
  if (b.kind === 'castle') {
    if (econ.castle >= CASTLE_MAX) return { ok: false, reason: 'максимальный уровень' };
    const cost = castleCost(econ);
    return canPay(econ, cost) ? { ok: true, cost } : { ok: false, reason: lacking(econ, cost), cost };
  }
  if (b.lv >= MAX_LV) return { ok: false, reason: 'максимальный уровень' };
  if (b.lv >= levelCap(econ)) return { ok: false, reason: 'сначала улучшите замок' };
  const cost = upgradeCost(econ, b);
  return canPay(econ, cost) ? { ok: true, cost } : { ok: false, reason: lacking(econ, cost), cost };
}

export function upgrade(econ, b) {
  const chk = canUpgrade(econ, b);
  if (!chk.ok) return chk;
  pay(econ, chk.cost);
  if (b.kind === 'castle') econ.castle++;
  else { b.lv++; for (const [r, v] of Object.entries(chk.cost)) b.spent[r] = (b.spent[r] || 0) + v; }
  return chk;
}

// Новое здание в точке. Проверку места делает world.js. Возвращает здание или null.
export function addBuilding(econ, kind, x, y) {
  const cost = buildCost(econ, kind);
  if (!canPay(econ, cost)) return null;
  pay(econ, cost);
  const b = { id: econ.nextId++, owner: econ.id, kind, lv: 1, x, y, spent: { ...cost } };
  econ.buildings.push(b);
  if (kind === 'forge') econ.age = Math.max(econ.age, 2);
  return b;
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

export function zoneOutput(kind, lv) {
  const out = {};
  for (const [r, v] of Object.entries(BUILDINGS[kind].prod)) out[r] = v * lv;
  return out;
}
export function zoneUpkeep(kind, lv) {
  const out = {};
  for (const [r, v] of Object.entries(BUILDINGS[kind].upkeep || {})) out[r] = v * lv;
  return out;
}

// Доход самой столицы: базовый плюс 1 за каждый уровень замка сверху (железо — через уровень)
export function baseIncome(econ) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0 };
  for (const r of RESOURCES) inc[r] = CAPITAL_INCOME[r] + (r === 'iron' ? Math.floor((econ.castle - 1) / 2) : econ.castle - 1);
  return inc;
}

// Чистый доход страны за день: столица + здания − расходы
export function dailyIncome(econ) {
  const inc = baseIncome(econ);
  for (const b of econ.buildings) {
    for (const [r, v] of Object.entries(zoneOutput(b.kind, b.lv))) inc[r] += v;
    for (const [r, v] of Object.entries(zoneUpkeep(b.kind, b.lv))) inc[r] -= v;
  }
  inc.gold += econ.tribute || 0;           // дань вассала (−) или сюзерену (+), см. diplomacy.js
  return inc;
}

export const barracksLevel = econ => econ.buildings.reduce((a, b) => (b.kind === 'barracks' ? Math.max(a, b.lv) : a), 0);
export const armyCap = econ => 3 + 3 * econ.buildings.reduce((a, b) => a + (b.kind === 'barracks' ? b.lv : 0), 0);   // отрядов

// Один игровой день: начисляем чистый доход, запасы не уходят в минус
export function stepDay(econ) {
  const inc = dailyIncome(econ);
  for (const r of RESOURCES) econ.res[r] = Math.max(0, econ.res[r] + inc[r]);
  return inc;
}
