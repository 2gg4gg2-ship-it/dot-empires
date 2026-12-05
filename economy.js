// Экономика: у каждой страны (игрок и боты) общая казна и список городов с уровнями построек.
// Чистая логика, без DOM и рисования.

export const RESOURCES = ['food', 'wood', 'gold', 'iron'];
export const RES_NAME = { food: 'Еда', wood: 'Дерево', gold: 'Золото', iron: 'Железо' };
export const RES_GEN = { food: 'Еды', wood: 'Дерева', gold: 'Золота', iron: 'Железа' };
export const START_RES = { food: 300, wood: 200, gold: 150, iron: 0 };
export const CAPITAL_INCOME = { food: 5, wood: 5, gold: 3, iron: 1 };   // доход самой столицы в день
export const COST_GROWTH = 1.55;                                         // каждый следующий уровень дороже
export const CASTLE_MAX = 4;
export const ZONE_MAX = 5;
export const AGE_NAME = { 1: 'Средневековье', 2: 'Порох' };

// Пять площадок вокруг замка. prod — выработка за один уровень; upkeep — расход за уровень в день.
export const BUILDINGS = {
  farm:     { name: 'Пшеничная ферма', short: 'Ферма',     base: { wood: 40, gold: 30 },             prod: { food: 6 } },
  sawmill:  { name: 'Лесопилка',       short: 'Лесопилка', base: { wood: 30, gold: 50 },             prod: { wood: 5 } },
  forge:    { name: 'Кузница и рудник', short: 'Кузница',  base: { wood: 80, gold: 120 },            prod: { iron: 3 } },
  market:   { name: 'Торговый рынок',  short: 'Рынок',     base: { wood: 60, gold: 80 },             prod: { gold: 5 } },
  barracks: { name: 'Казармы и плац',  short: 'Казармы',   base: { wood: 70, gold: 100 },            prod: {}, upkeep: { food: 3, gold: 1 } },
};
export const ORDER = ['farm', 'sawmill', 'forge', 'market', 'barracks'];
export const CASTLE = { name: 'Замок', base: { wood: 120, gold: 150 } };
export const ARMY_PER_LEVEL = 20;
export const ARMY_BASE = 10;

const mkCity = (name, capital = false) => ({
  name, capital,
  lv: { castle: 1, farm: 0, sawmill: 0, forge: 0, market: 0, barracks: 0 },
});

export function createEconomy(cityName = 'Столица') {
  return { res: { ...START_RES }, cities: [mkCity(cityName, true)], age: 1 };
}

export function addCity(econ, name) {
  const c = mkCity(name);
  econ.cities.push(c);
  return c;
}

// Максимальный уровень площадок зависит от замка: замок ур.1 — площадки до 2, ур.4 — до 5
export const zoneCap = city => Math.min(ZONE_MAX, city.lv.castle + 1);

// Стоимость следующего уровня (kind = 'castle' или площадка)
export function upgradeCost(city, kind) {
  const lv = city.lv[kind];
  const k = Math.pow(COST_GROWTH, lv - (kind === 'castle' ? 1 : 0));
  const base = kind === 'castle' ? CASTLE.base : BUILDINGS[kind].base;
  const out = {};
  for (const [r, v] of Object.entries(base)) out[r] = Math.round(v * k);
  if (kind === 'castle' && lv >= 2) out.iron = 15 * (lv - 1);     // замок ур.3+ требует железа
  if (kind === 'barracks' && lv >= 2) out.iron = 8 * lv;           // сильные казармы тоже
  return out;
}

export function maxLevel(city, kind) { return kind === 'castle' ? CASTLE_MAX : zoneCap(city); }

// Можно ли построить/улучшить. Если нельзя, reason объясняет почему.
export function canUpgrade(econ, city, kind) {
  const lv = city.lv[kind];
  if (lv >= (kind === 'castle' ? CASTLE_MAX : ZONE_MAX)) return { ok: false, reason: 'максимальный уровень' };
  if (kind !== 'castle' && lv >= zoneCap(city)) return { ok: false, reason: 'сначала улучшите замок' };
  const cost = upgradeCost(city, kind);
  for (const [r, v] of Object.entries(cost)) {
    if (econ.res[r] < v) return { ok: false, reason: 'не хватает: ' + RES_NAME[r].toLowerCase(), cost };
  }
  return { ok: true, cost };
}

export function upgrade(econ, city, kind) {
  const chk = canUpgrade(econ, city, kind);
  if (!chk.ok) return chk;
  for (const [r, v] of Object.entries(chk.cost)) econ.res[r] -= v;
  city.lv[kind]++;
  if (kind === 'forge') econ.age = Math.max(econ.age, 2);
  return { ok: true, cost: chk.cost };
}

// Что даёт один уровень в сумме: { food: +6 } — для карточек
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

// Доход со столицы: базовый плюс 1 за каждый уровень замка сверху ко всем ресурсам, кроме железа
export function baseIncome(city) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0 };
  if (!city.capital) return inc;
  for (const r of RESOURCES) inc[r] = CAPITAL_INCOME[r] + (r === 'iron' ? Math.floor((city.lv.castle - 1) / 2) : city.lv.castle - 1);
  return inc;
}

// Чистый доход одного города: выработка минус расходы
export function cityIncome(city) {
  const inc = baseIncome(city);
  for (const kind of ORDER) {
    const lv = city.lv[kind];
    if (!lv) continue;
    for (const [r, v] of Object.entries(zoneOutput(kind, lv))) inc[r] += v;
    for (const [r, v] of Object.entries(zoneUpkeep(kind, lv))) inc[r] -= v;
  }
  return inc;
}

// Чистый доход страны за день (со всех городов)
export function dailyIncome(econ) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0 };
  for (const c of econ.cities) {
    const ci = cityIncome(c);
    for (const r of RESOURCES) inc[r] += ci[r];
  }
  return inc;
}

export const armyCap = city => ARMY_BASE + ARMY_PER_LEVEL * city.lv.barracks;
export const totalLevel = city => city.lv.castle + ORDER.reduce((a, k) => a + city.lv[k], 0);

// Один игровой день: начисляем чистый доход, ресурсы не уходят в минус
export function stepDay(econ) {
  const inc = dailyIncome(econ);
  for (const r of RESOURCES) econ.res[r] = Math.max(0, econ.res[r] + inc[r]);
  return inc;
}

// Бот развивается сам: раз в день с шансом выбирает самое выгодное доступное улучшение.
// rand — функция 0..1. Порядок предпочтений зависит от «характера» бота (bot.style).
const BOT_PLANS = [
  ['farm', 'market', 'sawmill', 'castle', 'barracks', 'forge'],
  ['sawmill', 'farm', 'castle', 'market', 'forge', 'barracks'],
  ['market', 'castle', 'farm', 'barracks', 'sawmill', 'forge'],
];
export function botDay(econ, rand, style = 0) {
  stepDay(econ);
  if (rand() > 0.55) return null;
  const plan = BOT_PLANS[style % BOT_PLANS.length];
  const city = econ.cities[0];
  for (const kind of plan) {
    // не строим казармы, если еда уходит в минус
    if (kind === 'barracks' && dailyIncome(econ).food < 4) continue;
    const r = upgrade(econ, city, kind);
    if (r.ok) return kind;
  }
  return null;
}
