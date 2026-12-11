// Экономика: у каждой страны общая казна, столица, города и здания на карте. Время непрерывное:
// доход и расход начисляются каждый тик (ratePerDay / DAY_SECONDS * dt * gameSpeed). Чистая логика, без DOM.
import { TECHS, hasTech, techMod, techAdd, tickResearch } from './tech.js?v=410';

export const RESOURCES = ['food', 'wood', 'gold', 'iron', 'manpower'];
export const RES_NAME = { food: 'Еда', wood: 'Дерево', gold: 'Золото', iron: 'Железо', manpower: 'Люди' };
export const RES_GEN = { food: 'Еды', wood: 'Дерева', gold: 'Золота', iron: 'Железа', manpower: 'Людей' };
export const START_RES = { food: 114, wood: 93, iron: 36, gold: 150, manpower: 95 };   // −40% к прежнему запасу (эпическая кампания)   // стартовая казна −38%: ранняя армия дорожает
export const DAY_SECONDS = 3.0;          // один игровой день на скорости 1x: 3 секунды (1.5 на 2x, 1 на ×3)
export const MAX_LV = 5;
export const BUILD_MAX = 3;              // потолок уровня ферм, лесопилок, кузниц, рынков и казарм
export const CITY_MAX = 4;               // потолок уровня столицы и городов
export const UPG_DAYS = { 1: 30, 2: 45 };   // улучшение здания: Ур. 1→2 — 30 дней, Ур. 2→3 — 45 дней
export const CITY_UPG_DAYS = { 1: 60, 2: 90, 3: 105, 4: 120 };   // столица и города: Ур. 1→4 — 60–120 дней
export const BUILD_DAYS = { farm: 20, sawmill: 20, market: 20, forge: 20, barracks: 20 };   // стройка нового здания: 20 дней (1 мин на 1×)
export const UPG_TECH = { 1: 'trefield', 2: 'guilds' };   // улучшение постройки требует технологию: Ур.1→2 — Трёхполье, Ур.2→3 — Гильдии
export const UP_K = 2.5;      // улучшения дороже в 2.5 раза (здания, столица, города)
export const PROD_K = 1 / 3.5;   // базовый прирост с построек и городов ÷3.5
export const POP_K = 1 / 12;     // естественный рост населения ÷3 относительно прежнего (было ÷4)
export const UPKEEP_K = 3.2;     // содержание армии (золото, еда) и зданий ÷3.2 (фикс баланса)
export const REPAIR_DAYS = { ruin: 10, damage: 6 };   // ремонт: разрушенного — 10 дней, повреждённого — 6 дней  // улучшение постройки: с 1 на 2 — 3 дня, с 2 на 3 — 5 дней
export const ELITE_K = 1.4;              // цены улучшений столицы, городов, кузницы и казармы +40%
export const LAND_R = 260;               // «своя земля»: постройки в этом радиусе от столицы или города
export const LAND_NEED = { 2: 3, 3: 6, 4: 9 };   // построек на земле, чтобы поднять столицу или город до Ур. 2 / 3 / 4
export const TAX = { low: { gold: 0.75, growth: 1.35 }, mid: { gold: 1, growth: 1 }, high: { gold: 1.35, growth: 0.7 } };
export const TAX_NAME = { low: 'Низкие', mid: 'Средние', high: 'Высокие' };
export const INVEST = {   // инвестиции в развитие: быстрее растёт население и золото, стоят золота в день
  none:   { name: 'Нет',      cost: 0,  growth: 1,    gold: 1 },
  normal: { name: 'Умеренно', cost: 6,  growth: 1.25, gold: 1.1 },
  big:    { name: 'Щедро',    cost: 14, growth: 1.5,  gold: 1.2 },
};
export const CASTLE_MAX = 5;
export const MANPOWER_BASE = 200;        // лимит людей: 200 + 150 за каждую казарму + 100 за каждый город
export const MANPOWER_PER_BARRACKS = 150;
export const MANPOWER_PER_CITY = 100;
export const MORALE_MIN = 30;            // без золота при минусе боевой дух падает на 1 % в секунду, но не ниже 30 %
export const MORALE_DROP = 1;
export const MORALE_REGEN = 0.5;
export const REPAIR_STEP = 5;     // ремонт вдвое дороже: 1 дерево + 1 золото за каждые 5 HP           // 1 дерево + 1 золото за каждые 10 HP

// kind -> параметры. prod — доход за день на ур. 1, mult — прирост за каждый следующий уровень,
// upkeep — расход за день (не растёт с уровнем), hp — прочность на ур. 1, hpLv — прибавка за уровень,
// cost — цена постройки, up(lv) — цена улучшения с уровня lv на lv+1
const lin = (o, k = 1) => lv => { const r = {}; for (const [key, v] of Object.entries(o)) r[key] = Math.ceil(v * lv * k * UP_K); return r; };
export const BUILDINGS = {
  farm:     { name: 'Ферма',     short: 'Ферма',     cost: { wood: 60, gold: 40 },            up: lin({ wood: 50, gold: 35 }),            prod: { food: 12 },    mult: 0.5, hp: 250, hpLv: 60 },
  sawmill:  { name: 'Лесопилка', short: 'Лесопилка', cost: { wood: 50, gold: 50 },            up: lin({ wood: 45, gold: 40 }),            prod: { wood: 10 },    mult: 0.5, hp: 250, hpLv: 60 },
  forge:    { name: 'Кузница',   short: 'Кузница',   cost: { wood: 80, gold: 70 },            up: lin({ wood: 70, gold: 60 }, ELITE_K),            prod: { iron: 6 },     mult: 0.5, hp: 300, hpLv: 75, upkeep: { wood: 2 } },
  market:   { name: 'Рынок',     short: 'Рынок',     cost: { wood: 90, gold: 60 },            up: lin({ wood: 80, gold: 50 }),            prod: { gold: 10 },    mult: 0.5, hp: 250, hpLv: 60 },
  barracks: { name: 'Казарма',   short: 'Казарма',   cost: { wood: 100, iron: 60, gold: 80 }, up: lin({ wood: 80, iron: 50, gold: 70 }, ELITE_K), prod: { manpower: 8 }, mult: 0.5, hp: 350, hpLv: 90, upkeep: { gold: 3 } },
};
export const ORDER = ['farm', 'sawmill', 'forge', 'market', 'barracks'];
export const CASTLE = {   // столица
  name: 'Столица', short: 'Столица', up: lin({ gold: 250, wood: 150, iron: 80 }, ELITE_K),
  prod: { gold: 10, food: 8, wood: 5, iron: 3, manpower: 4 }, mult: 0.35, hp: 11250, hpLv: 3000,   // прочность столицы ×2.5
};
export const CITY = {     // город: основание — отдельная кнопка в нижнем меню
  name: 'Город', short: 'Город', cost: { gold: 250, wood: 200, food: 100 }, up: lin({ gold: 180, wood: 120 }, ELITE_K),
  prod: { gold: 6, food: 5, wood: 3, manpower: 2 }, mult: 0.35, hp: 900, hpLv: 250,
};
export const CITY_SCALE = 0.75;   // малый замок города: 0.75 размера столицы
export const specOf = kind => (kind === 'castle' ? CASTLE : kind === 'city' ? CITY : BUILDINGS[kind]);

// Войска: need — уровень казармы, cost — цена отряда
export const TROOPS = {
  infantry:  { name: 'Пехота',     need: 1, cost: { food: 30, gold: 20 } },
  sniper:    { name: 'Снайперы',   need: 2, cost: { food: 25, gold: 45, iron: 4 } },
  cavalry:   { name: 'Конница',    need: 3, forge: 2, tech: 'heavy_cav', cost: { food: 40, gold: 55, wood: 20 } },
  artillery: { name: 'Артиллерия', need: 4, cost: { wood: 60, gold: 80, iron: 20 } },
  tank:      { name: 'Танк',       need: 5, cost: { gold: 160, iron: 80 } },
  // новые типы: пока цена и требования как у пехоты
  shieldbearer:  { name: 'Щитоносцы',    need: 2, forge: 1, cost: { food: 30, gold: 20 } },
  archer:        { name: 'Лучники',      need: 1, cost: { food: 30, gold: 20 } },
  crossbowman:   { name: 'Арбалетчики',  need: 2, forge: 1, cost: { food: 30, gold: 20 } },
  spearman:      { name: 'Копейщики',    need: 1, cost: { food: 30, gold: 20 } },
  scout:         { name: 'Разведчики',   need: 1, cost: { food: 30, gold: 20 } },
  battering_ram: { name: 'Осадный таран', need: 3, forge: 2, cost: { wood: 120, gold: 80, iron: 60 } },
};
// людские ресурсы на отряд: восполнение потерь в 3 раза медленнее (базово 2 × 3 = 6; элитные — 12)
for (const k of Object.keys(TROOPS)) TROOPS[k].man = TROOPS[k].man || (k === 'cavalry' || k === 'battering_ram' ? 12 : 6);
export const TROOP_ORDER = ['infantry', 'shieldbearer', 'archer', 'crossbowman', 'spearman', 'cavalry', 'scout', 'battering_ram'];

// Казарма и кузница: требования найма (need — казарма, forge — кузница, если нужна)
export const forgeLevel = econ => econ.buildings.reduce((a, b) => (b.kind === 'forge' && !b.ruined && !b.build ? Math.max(a, b.lv) : a), 0);
export function troopLock(econ, type) {
  const T = TROOPS[type];
  if (barracksLevel(econ) < T.need) return `Нужна казарма Ур. ${T.need}`;
  if (T.forge && forgeLevel(econ) < T.forge) return `Нужна Кузница Ур. ${T.forge}`;
  if (T.tech && !hasTech(econ, T.tech)) return `Нужна технология: ${TECHS[T.tech].name}`;
  return '';
}

// Содержание отрядов за день, за каждый отряд: считает main.js по отрядам страны → econ.armyUpkeep
export const ARMY_UPKEEP = {
  infantry: { food: 1, gold: 1 }, spearman: { food: 1, gold: 1 }, archer: { food: 1, gold: 1 }, scout: { food: 1, gold: 1 },
  crossbowman: { food: 1, gold: 2 }, shieldbearer: { food: 1, gold: 2 }, cavalry: { food: 2, gold: 4 }, battering_ram: { wood: 1, gold: 3 },
};
export function armyUpkeep(squads) {
  const out = { food: 0, wood: 0, gold: 0, iron: 0, manpower: 0 };
  for (const s of squads) for (const [r, v] of Object.entries(ARMY_UPKEEP[s.type] || {})) out[r] += (r === 'food' || r === 'gold') ? v / UPKEEP_K : v;
  return out;
}

export function createEconomy(id, name) {
  return { id, name, res: { ...START_RES }, castle: 1, capHp: CASTLE.hp, buildings: [], cities: [], nextId: 1, age: 1, morale: 100, tax: 'mid', invest: 'none', tech: { done: [], cur: null } };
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
  for (const [r, v] of Object.entries(specOf(kind).prod || {})) out[r] = v * m * (r === 'manpower' ? POP_K : PROD_K);
  return out;
}
export function zoneUpkeep(kind) {
  const out = {};
  for (const [r, v] of Object.entries(specOf(kind).upkeep || {})) out[r] = v / UPKEEP_K;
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

// максимальный уровень: столица и города — до CITY_MAX, постройки — до BUILD_MAX
export const maxLevelOf = kind => (kind === 'castle' || kind === 'city' ? CITY_MAX : BUILD_MAX);
// постройки в радиусе LAND_R от точки — «своя земля» для столицы и городов
export const landCount = (econ, x, y) => econ.buildings.filter(b => !b.ruined && !b.build && Math.hypot(b.x - x, b.y - y) < LAND_R).length;

// Можно ли улучшить здание (kind: 'castle' — столица, 'city' — город). pos — точка столицы для проверки земли
export function canUpgrade(econ, b, pos) {
  const lv = levelOf(econ, b);
  if (lv >= maxLevelOf(b.kind)) return { ok: false, reason: 'максимальный уровень' };
  const needTech = b.kind === 'castle' || b.kind === 'city' ? 'trefield' : UPG_TECH[lv];   // столица и города: Трёхполье
  if (needTech && !hasTech(econ, needTech)) return { ok: false, reason: `нужна технология: ${TECHS[needTech].name}` };
  if (b.fix) return { ok: false, reason: `ремонт идёт: ещё ${Math.ceil(b.fix.left)} д.` };
  if (b.build) return { ok: false, reason: `стройка идёт: ещё ${Math.ceil(b.build.left)} д.` };
  const up = b.kind === 'castle' ? econ.castleUpg : b.upg;
  if (up) return { ok: false, reason: `улучшение идёт: ещё ${Math.ceil(up.left)} д.` };
  const cost = upgradeCost(econ, b);
  if (b.kind === 'castle' || b.kind === 'city') {
    const p = pos || (b.kind === 'city' ? b : null);       // город знает свою точку; у столицы точку передаёт вызывающий
    if (p) {
      const need = LAND_NEED[lv + 1], have = landCount(econ, p.x, p.y);
      if (have < need) return { ok: false, reason: `нужно построек на земле: ${have} из ${need}`, cost };
    }
  }
  return canPay(econ, cost) ? { ok: true, cost } : { ok: false, reason: lacking(econ, cost), cost };
}

// Улучшение: столица и города — сразу; постройки — за UPG_DAYS дней (прогресс в b.upg, см. stepEconomy)
export function upgrade(econ, b, pos) {
  const chk = canUpgrade(econ, b, pos);
  if (!chk.ok) return chk;
  pay(econ, chk.cost);
  const lv0 = levelOf(econ, b), days = (b.kind === 'castle' || b.kind === 'city') ? CITY_UPG_DAYS[lv0] : UPG_DAYS[lv0];
  const up = { left: days, total: days };
  if (b.kind === 'castle') econ.castleUpg = up;               // столица: таймер хранится у страны
  else { b.upg = up; for (const [r, v] of Object.entries(chk.cost)) b.spent[r] = (b.spent[r] || 0) + v; }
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
  if (b.fix) return { ok: false, reason: `ремонт идёт: ещё ${Math.ceil(b.fix.left)} д.` };
  const r = repairInfo(econ, b);
  if (r.missing <= 0) return { ok: false, reason: 'здание целое' };
  if (r.units <= 0) return { ok: false, reason: 'не хватает: дерево или золото' };
  econ.res.wood -= r.units; econ.res.gold -= r.units;
  if (b.kind === 'castle') { econ.capHp = Math.min(maxHpFor(econ, b), econ.capHp + r.hp); return { ok: true, hp: r.hp, units: r.units, full: r.units >= r.need }; }
  const d = REPAIR_DAYS.damage;
  b.fix = { left: d, total: d, mode: 'part', add: r.hp };       // частичный ремонт тоже занимает время
  return { ok: true, hp: r.hp, days: d, units: r.units, full: r.units >= r.need };
}

// Новое здание в точке. Проверку места делает world.js. Возвращает здание или null.
export function addBuilding(econ, kind, x, y) {
  const cost = buildCost(econ, kind);
  if (!canPay(econ, cost)) return null;
  pay(econ, cost);
  const b = { id: econ.nextId++, owner: econ.id, kind, lv: 1, x, y, hp: BUILDINGS[kind].hp, spent: { ...cost }, build: { left: BUILD_DAYS[kind] || 20, total: BUILD_DAYS[kind] || 20 } };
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
export const maxManpower = econ => MANPOWER_BASE + techAdd(econ, 'manpower') + MANPOWER_PER_BARRACKS * countKind(econ, 'barracks') + MANPOWER_PER_CITY * econ.cities.length + CAPTURED_POP * econ.cities.filter(c => c.captured).length;

// Разбивка дохода страны за день: налоги, производство, торговля и дань, расходы (здания, армия, инвестиции)
export function incomeBreakdown(econ) {
  const T = TAX[econ.tax] || TAX.mid, INV = INVEST[econ.invest] || INVEST.none;
  const zero = () => ({ food: 0, wood: 0, gold: 0, iron: 0, manpower: 0 });
  const tax = zero(), prod = zero(), upkeep = zero();
  const add = (kind, lv) => {
    const city = kind === 'castle' || kind === 'city';
    for (const [r, v] of Object.entries(zoneOutput(kind, lv))) {
      if (r === 'gold' && city) tax.gold += v * T.gold * INV.gold;             // налоги со столицы и городов
      else if (r === 'manpower') prod.manpower += v * T.growth * INV.growth;    // рост населения и пополнение отрядов
      else prod[r] += v * (r === 'gold' ? INV.gold : 1);
    }
    for (const [r, v] of Object.entries(zoneUpkeep(kind))) upkeep[r] += v;
  };
  add('castle', econ.castle);
  for (const c of econ.cities) add('city', c.lv);
  for (const b of econ.buildings) if (!b.ruined && !b.build) add(b.kind, b.lv);   // строящиеся не дают дохода и не платят содержания
  for (const c of econ.cities) if (c.captured) { prod.gold += CAPTURED_GOLD; prod.food += CAPTURED_FOOD; }   // бывшая столица победителя
  for (const r of RESOURCES) {                                                  // технологии: множители по ресурсу и общий (дороги)
    const m = techMod(econ, r) * techMod(econ, 'income');
    prod[r] *= m; tax[r] *= m;
  }
  const army = econ.armyUpkeep || zero();                                       // содержание армии (считает main.js по отрядам)
  const trade = (econ.trade || 0) * techMod(econ, 'trade') + (econ.tribute || 0);   // торговые договоры (×технологии) и дань вассала (±)
  const invest = INV.cost;
  const net = zero();
  for (const r of RESOURCES) net[r] = tax[r] + prod[r] - upkeep[r] - (army[r] || 0);
  net.gold += trade - invest;
  return { tax, prod, upkeep, army, trade, invest, net };
}
// Чистый доход страны за день: то, что видно в верхней панели и у ботов
export function dailyIncome(econ) { return incomeBreakdown(econ).net; }

export const barracksLevel = econ => econ.buildings.reduce((a, b) => (b.kind === 'barracks' && !b.ruined && !b.build ? Math.max(a, b.lv) : a), 0);
export const armyCap = econ => 3 + techAdd(econ, 'army') + 3 * econ.buildings.reduce((a, b) => a + (b.kind === 'barracks' && !b.ruined && !b.build ? b.lv : 0), 0);   // отрядов

// прогресс улучшений построек: по дням; по окончании уровень +1 и прибавка HP
function tickUpgrades(econ, days) {
  for (const b of econ.buildings) {
    if (b.fix) {                                              // ремонт: быстрый — полное восстановление, частичный — +HP
      b.fix.left -= days;
      if (b.fix.left <= 0) {
        if (b.fix.mode === 'quick') { b.hp = maxHpFor(econ, b); b.ruined = false; }
        else b.hp = Math.min(maxHpFor(econ, b), (b.hp ?? 0) + b.fix.add);
        b.fix = null;
      }
      continue;
    }
    if (b.build) { b.build.left -= days; if (b.build.left <= 0) b.build = null; continue; }
    if (!b.upg) continue;
    b.upg.left -= days;
    if (b.upg.left > 0) continue;
    const lv0 = b.lv;
    b.hp += maxHpOf(b.kind, lv0 + 1) - maxHpOf(b.kind, lv0);
    b.lv = lv0 + 1;
    b.upg = null;
  }
  for (const c of econ.cities) {
    if (!c.upg) continue;
    c.upg.left -= days;
    if (c.upg.left > 0) continue;
    const lv0 = c.lv;
    c.hp += maxHpOf('city', lv0 + 1) - maxHpOf('city', lv0);
    c.lv = lv0 + 1;
    c.upg = null;
  }
  if (econ.castleUpg) {
    econ.castleUpg.left -= days;
    if (econ.castleUpg.left <= 0) {
      const lv0 = econ.castle;
      econ.capHp += maxHpOf('castle', lv0 + 1) - maxHpOf('castle', lv0);
      econ.castle = lv0 + 1;
      econ.castleUpg = null;
    }
  }
}
// снабжение: есть еда и золото. Без них отряды не пополняются (hireCheck) и теряют боевой дух
export const supplied = econ => econ.res.food > 0 && econ.res.gold > 0;
// Непрерывный шаг: days — игровых дней за тик (dt * скорость / DAY_SECONDS), secs — игровых секунд (dt * скорость)
export function stepEconomy(econ, days, secs = days * DAY_SECONDS) {
  if (days <= 0) return;
  const inc = dailyIncome(econ);
  for (const r of RESOURCES) econ.res[r] = Math.max(0, econ.res[r] + inc[r] * days);
  econ.res.manpower = Math.min(econ.res.manpower, maxManpower(econ));
  tickUpgrades(econ, days);
  tickResearch(econ, days);
  if (!supplied(econ)) econ.morale = Math.max(MORALE_MIN, econ.morale - MORALE_DROP * secs);
  else if (econ.morale < 100) econ.morale = Math.min(100, econ.morale + MORALE_REGEN * techMod(econ, 'morale') * secs);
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
export const CAPTURED_GOLD = 15 * PROD_K, CAPTURED_FOOD = 10 * PROD_K, CAPTURED_POP = 80;

// ---------- быстрый ремонт построек (после разрушений в бою) ----------
export const QUICK_PCT = 0.32;   // быстрый ремонт вдвое дороже (было 16%)                       // полное восстановление за 16% базовой стоимости постройки
export function quickRepairCost(b) {
  const base = (specOf(b.kind) || {}).cost || { wood: 60, gold: 40 };
  return { wood: Math.max(3, Math.round((base.wood || 0) * QUICK_PCT)), gold: Math.max(3, Math.round((base.gold || 0) * QUICK_PCT)) };
}
export function quickRepairInfo(econ, b) {
  const need = !b.fix && (!!b.ruined || (b.hp ?? maxHpFor(econ, b)) < maxHpFor(econ, b));
  const cost = quickRepairCost(b);
  return { need, ok: need && canPay(econ, cost), cost, pct: Math.round(QUICK_PCT * 100), days: b.ruined ? REPAIR_DAYS.ruin : REPAIR_DAYS.damage };
}
export function quickRepair(econ, b) {
  if (b.fix) return { ok: false, reason: `ремонт идёт: ещё ${Math.ceil(b.fix.left)} д.` };
  const q = quickRepairInfo(econ, b);
  if (!q.need) return { ok: false, reason: 'здание цело' };
  if (!canPay(econ, q.cost)) return { ok: false, reason: 'не хватает дерева или золота' };
  pay(econ, q.cost);
  b.fix = { left: q.days, total: q.days, mode: 'quick' };     // полное восстановление по окончании срока
  return { ok: true, cost: q.cost, days: q.days };
}

