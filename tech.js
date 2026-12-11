// Древо технологий: 4 ветки по 4 технологии. В ветке каждая открывается после предыдущей.
// Исследование идёт в игровых днях и оплачивается казной. Чистая логика: без импортов и DOM.
// mul — множитель эффекта, add — прибавка, set — подмена значения, unlock — открывает возможность.

export const TECHS = {
  trefield:       { name: 'Трёхполье',              branch: 'economy',   days: 75, cost: { gold: 120, food: 80 },             mul: { food: 1.10 },                     desc: '+10% еды; улучшение построек до Ур. 2' },
  guilds:         { name: 'Гильдии ремесленников',  branch: 'economy',   days: 80, cost: { gold: 200, wood: 120 },            mul: { gold: 1.10 },                     desc: '+10% золота; улучшение построек до Ур. 3' },
  stone_roads:    { name: 'Каменные дороги',        branch: 'economy',   days: 85, cost: { gold: 260, wood: 200 },            mul: { income: 1.08 },                   desc: '+8% ко всему производству и налогам' },
  mint:           { name: 'Монетный двор',          branch: 'economy',   days: 90, cost: { gold: 340, iron: 120 },            mul: { gold: 1.15 },                     desc: '+15% золота' },
  standing:       { name: 'Постоянное войско',      branch: 'military',  days: 75, cost: { gold: 120, iron: 60 },             add: { army: 2 },                        desc: '+2 отряда в армии' },
  offense_doc:    { name: 'Наступательная доктрина', branch: 'military', days: 80, req: ['standing'], excl: 'defense_doc', cost: { gold: 150, iron: 60 }, mul: { siege: 1.10 }, desc: '+10% осадного урона; взаимоисключает «Глубокую оборону»' },
  defense_doc:    { name: 'Глубокая оборона',        branch: 'military', days: 80, req: ['standing'], excl: 'offense_doc', cost: { gold: 150, iron: 60 }, mul: { gate: 1.15 }, desc: '+15% прочности ворот; взаимоисключает «Наступательную доктрину»' },
  chainmail:      { req: ['standing'], name: 'Кольчужный доспех',      branch: 'military',  days: 80, cost: { gold: 200, iron: 120 },            mul: { morale: 1.5 },                    desc: 'боевой дух восстанавливается в 1.5 раза быстрее' },
  heavy_cav:      { name: 'Тяжёлая кавалерия',      branch: 'military',  days: 85, cost: { gold: 260, iron: 180 },            desc: 'открывает найм конницы' },
  prof_army:      { name: 'Профессиональная армия', branch: 'military',  days: 90, cost: { gold: 360, iron: 240 },            add: { army: 2, manpower: 100 },         desc: '+2 отряда и +100 к лимиту людей' },
  earthworks:     { name: 'Земляные валы',          branch: 'siege',     days: 75, cost: { gold: 120, wood: 120 },            mul: { gate: 1.15 },                     desc: 'прочность ворот +15%' },
  siege_eng:      { name: 'Осадные инженеры',       branch: 'siege',     days: 80, cost: { gold: 200, wood: 160, iron: 60 },  mul: { siege: 1.15 },                    desc: 'осадный урон +15%' },
  bastions:       { name: 'Каменные бастионы',      branch: 'siege',     days: 85, cost: { gold: 260, wood: 200, iron: 120 }, mul: { gate: 1.30, keep: 1.20 },         desc: 'ворота +30%, донжон столицы +20%' },
  heavy_rams:     { name: 'Тяжёлые тараны',         branch: 'siege',     days: 90, cost: { gold: 360, iron: 240, wood: 160 }, mul: { ram: 1.30 },                      desc: 'урон тарана +30%' },
  embassy:        { name: 'Посольский приказ',      branch: 'diplomacy', days: 75, cost: { gold: 120, food: 80 },            add: { allyRel: -10 },                   desc: 'союз доступен при отношениях на 10 ниже' },
  trade_charters: { name: 'Торговые хартии',        branch: 'diplomacy', days: 80, cost: { gold: 200, food: 120 },           mul: { trade: 1.5 },                     desc: 'торговые договоры дают ×1.5 золота' },
  vassal_law:     { name: 'Вассальное право',       branch: 'diplomacy', days: 85, cost: { gold: 260, food: 160 },           set: { vassalRatio: 2.0 },               desc: 'дань требует силу ×2.0 вместо ×2.5' },
  coalitions:     { name: 'Военные коалиции',       branch: 'diplomacy', days: 90, cost: { gold: 360, food: 200, iron: 120 }, add: { allyChance: 15 },                 desc: 'шанс союза +15' },
};
for (const [id, t] of Object.entries(TECHS)) t.id = id;

export const BRANCHES = [
  { id: 'economy',   name: 'Экономика',     techs: ['trefield', 'guilds', 'stone_roads', 'mint'] },
  { id: 'military',  name: 'Армия',         techs: ['standing', 'offense_doc', 'defense_doc', 'chainmail', 'heavy_cav', 'prof_army'] },
  { id: 'siege',     name: 'Осада и фортификация', techs: ['earthworks', 'siege_eng', 'bastions', 'heavy_rams'] },
  { id: 'diplomacy', name: 'Дипломатия',    techs: ['embassy', 'trade_charters', 'vassal_law', 'coalitions'] },
];

const RES_GEN_NAME = { food: 'еды', wood: 'дерева', gold: 'золота', iron: 'железа' };

export function ensureTech(econ) {
  if (!econ.tech) econ.tech = { done: [], cur: null };
  return econ.tech;
}
const doneList = econ => (econ && econ.tech && econ.tech.done) || [];
export const hasTech = (econ, id) => doneList(econ).includes(id);

// произведение множителей по ключу (1, если эффектов нет)
export function techMod(econ, key) {
  let m = 1;
  for (const id of doneList(econ)) { const v = TECHS[id].mul && TECHS[id].mul[key]; if (v) m *= v; }
  return m;
}
// сумма прибавок по ключу
export function techAdd(econ, key) {
  let s = 0;
  for (const id of doneList(econ)) { const v = TECHS[id].add && TECHS[id].add[key]; if (v) s += v; }
  return s;
}
// подмена значения (последняя изученная технология побеждает)
export function techSet(econ, key, base) {
  let v = base;
  for (const id of doneList(econ)) { const s = TECHS[id].set; if (s && s[key] !== undefined) v = s[key]; }
  return v;
}
export function prevOf(id) {
  const b = BRANCHES.find(x => x.techs.includes(id));
  const i = b ? b.techs.indexOf(id) : -1;
  return i > 0 ? b.techs[i - 1] : null;
}
// Пререквизиты: явный список req или предыдущая технология в ветке
export function reqOf(id) {
  const x = TECHS[id];
  if (x && x.req) return x.req;
  const p = prevOf(id);
  return p ? [p] : [];
}
export function techState(econ, id) {
  if (hasTech(econ, id)) return 'done';
  const cur = econ.tech && econ.tech.cur ? econ.tech.cur.id : null;
  if (cur === id) return 'cur';
  const ex = TECHS[id].excl;
  if (ex && (hasTech(econ, ex) || cur === ex)) return 'excl';
  if (reqOf(id).some(p => !hasTech(econ, p))) return 'locked';
  return 'open';
}
export function affordable(econ, id) {
  const t = TECHS[id];
  return Object.entries(t.cost).every(([r, v]) => econ.res[r] >= v);
}

// Начать исследование: оплата сразу, срок — в игровых днях (см. tickResearch)
export function startResearch(econ, id) {
  const t = TECHS[id];
  if (!t) return { ok: false, reason: 'нет такой технологии' };
  const st = techState(econ, id);
  if (st === 'done') return { ok: false, reason: 'уже изучено' };
  if (st === 'cur') return { ok: false, reason: 'уже исследуется' };
  if (st === 'locked') return { ok: false, reason: 'сначала: ' + reqOf(id).map(p => TECHS[p].name).join(', ') };
  if (st === 'excl') return { ok: false, reason: 'альтернатива уже выбрана' };
  const tech = ensureTech(econ);
  if (tech.cur) return { ok: false, reason: 'сначала закончите текущее исследование' };
  const lack = Object.keys(t.cost).find(r => econ.res[r] < t.cost[r]);
  if (lack) return { ok: false, reason: 'не хватает ' + RES_GEN_NAME[lack] };
  for (const [r, v] of Object.entries(t.cost)) econ.res[r] -= v;
  tech.cur = { id, left: t.days, total: t.days };
  return { ok: true };
}

// Прогресс исследования за игровые дни; возвращает id завершённой технологии или null
export function tickResearch(econ, days) {
  const tech = econ.tech;
  if (!tech || !tech.cur || days <= 0) return null;
  tech.cur.left -= days;
  if (tech.cur.left > 0) return null;
  const id = tech.cur.id;
  tech.done.push(id);
  tech.cur = null;
  tech.fresh = id;          // игрок увидит уведомление (main.js снимает флаг)
  return id;
}

// Бот выбирает случайную доступную технологию, на которую хватает казны
export function botResearch(econ, rand) {
  const tech = ensureTech(econ);
  if (tech.cur) return;
  const open = Object.keys(TECHS).filter(id => techState(econ, id) === 'open' && affordable(econ, id));
  if (!open.length) return;
  startResearch(econ, open[Math.floor(rand() * open.length)]);
}

// Ярусы ветки для древа: ярус = глубина по пререквизитам; узлы одного яруса идут в одну строку
export function tierRows(bid) {
  const b = BRANCHES.find(x => x.id === bid);
  if (!b) return [];
  const depth = {};
  const dep = id => {
    if (depth[id] !== undefined) return depth[id];
    const r = reqOf(id).filter(p => b.techs.includes(p));
    depth[id] = r.length ? Math.max(...r.map(dep)) + 1 : 0;
    return depth[id];
  };
  b.techs.forEach(dep);
  const rows = [];
  b.techs.forEach(id => { const d = depth[id]; if (!rows[d]) rows[d] = []; rows[d].push(id); });
  return rows.filter(Boolean);
}
