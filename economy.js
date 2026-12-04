// Экономика столицы: четыре ресурса, постройки и доход за день. Чистая логика, без DOM и рисования.

export const RESOURCES = ['food', 'wood', 'gold', 'iron'];
export const RES_NAME = { food: 'Еда', wood: 'Дерево', gold: 'Золото', iron: 'Железо' };
export const START_RES = { food: 300, wood: 200, gold: 150, iron: 0 };
export const COST_GROWTH = 1.5;                       // каждая следующая постройка того же вида дороже в 1.5 раза
export const AGE_NAME = { 1: 'Средневековье', 2: 'Порох' };

// Шесть построек первой версии. prod — выработка в день на одну постройку.
// max — сколько можно построить; needs — что должно быть построено раньше; age — век, который открывает постройка.
export const BUILDINGS = {
  farm:     { name: 'Ферма',     cost: { wood: 40, gold: 30 },            prod: { food: 4 }, max: 6 },
  sawmill:  { name: 'Лесопилка', cost: { wood: 30, gold: 50 },            prod: { wood: 3 }, max: 4 },
  forge:    { name: 'Кузница',   cost: { wood: 80, gold: 120 },           prod: { iron: 2 }, max: 1, age: 2 },
  market:   { name: 'Рынок',     cost: { wood: 60, gold: 80 },            prod: { gold: 5 }, max: 4 },
  barracks: { name: 'Казарма',   cost: { wood: 70, gold: 100 },           prod: {},          max: 3 },
  stable:   { name: 'Конюшня',   cost: { wood: 90, gold: 140, iron: 20 }, prod: {},          max: 2, needs: { barracks: 1 } },
};
export const ORDER = ['farm', 'sawmill', 'forge', 'market', 'barracks', 'stable'];

export function createEconomy() {
  return {
    res: { ...START_RES },
    built: Object.fromEntries(ORDER.map(k => [k, 0])),
    age: 1,
  };
}

// Цена следующей постройки этого вида
export function buildCost(econ, kind) {
  const k = Math.pow(COST_GROWTH, econ.built[kind]);
  const out = {};
  for (const [r, v] of Object.entries(BUILDINGS[kind].cost)) out[r] = Math.round(v * k);
  return out;
}

// Можно ли построить. Если нельзя, reason объясняет почему (строка для игрока).
export function canBuild(econ, kind) {
  const b = BUILDINGS[kind];
  if (!b) return { ok: false, reason: 'нет такой постройки' };
  if (econ.built[kind] >= b.max) return { ok: false, reason: 'лимит построек' };
  for (const [need, n] of Object.entries(b.needs || {})) {
    if (econ.built[need] < n) return { ok: false, reason: 'нужна ' + BUILDINGS[need].name.toLowerCase() };
  }
  const cost = buildCost(econ, kind);
  for (const [r, v] of Object.entries(cost)) {
    if (econ.res[r] < v) return { ok: false, reason: 'не хватает: ' + RES_NAME[r].toLowerCase() };
  }
  return { ok: true, cost };
}

// Строит постройку: списывает ресурсы, увеличивает счётчик, открывает век, если у постройки есть age
export function build(econ, kind) {
  const check = canBuild(econ, kind);
  if (!check.ok) return check;
  for (const [r, v] of Object.entries(check.cost)) econ.res[r] -= v;
  econ.built[kind]++;
  if (BUILDINGS[kind].age) econ.age = Math.max(econ.age, BUILDINGS[kind].age);
  return { ok: true, cost: check.cost };
}

// Доход за один игровой день
export function dailyIncome(econ) {
  const inc = { food: 0, wood: 0, gold: 0, iron: 0 };
  for (const kind of ORDER) {
    const n = econ.built[kind];
    if (!n) continue;
    for (const [r, v] of Object.entries(BUILDINGS[kind].prod)) inc[r] += v * n;
  }
  return inc;
}

// Один игровой день: начисляем доход
export function stepDay(econ) {
  const inc = dailyIncome(econ);
  for (const r of RESOURCES) econ.res[r] += inc[r];
  return inc;
}
