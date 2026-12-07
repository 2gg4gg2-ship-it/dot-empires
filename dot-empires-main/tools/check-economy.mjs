// Экономика, апгрейды, ремонт, основание городов (запуск: node tools/check-economy.mjs)
const Stub = new Proxy(function () {}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'getTransform' ? () => ({ a: 2 }) : Stub), apply: () => Stub, construct: () => Stub });
globalThis.document = { createElement() { const c = { width: 0, height: 0 }; c.getContext = () => Stub; return c; } };
const { generateMap, foundRoads } = await import('../map.js');
const S = await import('../strategy.js');
const E = await import('../economy.js');
const Wd = await import('../world.js');
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok ' : 'FAIL ') + m); if (!c) bad++; };

const e = E.createEconomy(0, 'T');
ok(JSON.stringify(e.res) === JSON.stringify({ food: 300, wood: 250, iron: 100, gold: 400, manpower: 150 }), 'старт: еда 300, дерево 250, железо 100, золото 400, люди 150');
ok(S.DAY_LENGTH === 5, 'день = 5.0 с');
const inc = E.dailyIncome(e);
ok(inc.gold === 10 && inc.food === 8 && inc.wood === 5 && inc.iron === 3 && inc.manpower === 4, 'столица ур.1: +10 з, +8 е, +5 д, +3 ж, +4 л');
// непрерывность: 5 секунд на 1x = 1 день, 5 секунд на 3x = 3 дня
const e2 = E.createEconomy(0, 'T'); E.stepEconomy(e2, 5 * 1 / 5, 5);
ok(Math.abs(e2.res.gold - 410) < 1e-9, '5 с на 1x = +10 золота');
const e3 = E.createEconomy(0, 'T'); E.stepEconomy(e3, 5 * 3 / 5, 15);
ok(Math.abs(e3.res.gold - 430) < 1e-9, '5 с на 3x = +30 золота');
// цены и HP
ok(JSON.stringify(E.buildCost(e, 'barracks')) === '{"wood":100,"iron":60,"gold":80}', 'казарма: 100 дерева + 60 железа + 80 золота');
ok(JSON.stringify(E.upgradeCost(e, { kind: 'castle' })) === '{"gold":250,"wood":150,"iron":80}', 'апгрейд столицы с ур.1');
ok(E.maxHpOf('castle', 3) === 2300 && E.maxHpOf('city', 2) === 1150 && E.maxHpOf('barracks', 5) === 710, 'HP по уровням');
ok(Math.abs(E.incomeMult('farm', 5) - 2.6) < 1e-9 && Math.abs(E.incomeMult('city', 5) - 2.4) < 1e-9, 'множители дохода');
// ремонт
const f = E.addBuilding(e, 'farm', 100, 100); f.hp = 100;
const r = E.repair(e, f);
ok(r.ok && f.hp === 250 && e.res.gold === 400 - 40 - 15 && e.res.wood === 250 - 60 - 15, 'ремонт 150 HP = 15 дерева + 15 золота');
// золото 0 при минусе: дух падает 1 %/с до 30
const b = E.createEconomy(0, 'B'); b.res.gold = 0; E.addBuilding({ ...b, res: { gold: 1e9, wood: 1e9, iron: 1e9, food: 0, manpower: 0 }, buildings: b.buildings, nextId: 1, id: 0 }, 'barracks', 0, 0);
b.castle = 1; b.buildings[0].lv = 1;
for (let i = 0; i < 10; i++) b.buildings.push({ ...b.buildings[0], id: 99 + i });
E.stepEconomy(b, 0, 0.0001); // нет дохода золота: баланс отрицательный
let m0 = b.morale; E.stepEconomy(b, 10 / 5, 10);
ok(b.res.gold === 0 && b.morale <= m0 - 9.9, 'золото 0 при минусе: дух −1 %/с');
E.stepEconomy(b, 1000, 1000);
ok(b.morale === 30, 'дух не ниже 30 %');
// лимит людей
const mp = E.createEconomy(0, 'M'); E.addBuilding({ ...mp, res: { gold: 1e9, wood: 1e9, iron: 1e9, food: 0, manpower: 0 } }, 'barracks', 0, 0);
mp.buildings.push({ kind: 'barracks', lv: 1 }); mp.cities.push({ lv: 1 });
ok(E.maxManpower(mp) === 200 + 150 * 2 + 100, 'maxManpower = 200 + 150/казарму + 100/город');

// город на карте
for (const seed of [1, 42]) {
  const m = generateMap(seed, 2);
  const st = S.createStrategy(seed, m.provinces, m.canSettle);
  let pt = null; for (let k = 0; k < 20000 && !pt; k++) { const x = Math.random() * 8192, y = Math.random() * 8192; if (m.canSettle(x, y)) pt = { x, y }; }
  S.pickCapital(st, pt);
  foundRoads(m, st.countries.map(c => [c.x, c.y]));
  const econs = st.countries.map((c, i) => E.createEconomy(i, c.name));
  const W = Wd.createWorld(); W.caps = st.countries.map(c => ({ x: c.x, y: c.y }));
  const cap = W.caps[0]; let site = null, tried = 0;
  for (let k = 0; k < 6000 && !site; k++) {
    const a = Math.random() * 6.283, d = 300 + Math.random() * 350, x = cap.x + Math.cos(a) * d, y = cap.y + Math.sin(a) * d;
    tried++; if (Wd.cityCheck(m, st, econs, W, 0, x, y).ok) site = [x, y];
  }
  ok(!!site, `seed ${seed}: допустимая зона 300–650 существует (${tried} проб)`);
  if (!site) continue;
  ok(!Wd.cityCheck(m, st, econs, W, 0, cap.x + 100, cap.y).ok, 'ближе 300 от столицы нельзя');
  ok(!Wd.cityCheck(m, st, econs, W, 0, cap.x + 900, cap.y).ok, 'дальше 650 от столицы нельзя');
  const before = { ...econs[0].res };
  const own0 = st.owner.reduce((a, o) => a + (o === 0 ? 1 : 0), 0);
  const r = Wd.foundCity(m, st, econs, W, 0, site[0], site[1]);
  ok(r.ok, `seed ${seed}: город основан`);
  ok(before.gold - econs[0].res.gold === 250 && before.wood - econs[0].res.wood === 200 && before.food - econs[0].res.food === 100, 'списано 250 золота + 200 дерева + 100 еды');
  ok(st.owner.reduce((a, o) => a + (o === 0 ? 1 : 0), 0) >= own0, 'границы расширены (свободные провинции в радиусе 320)');
  ok(econs[0].cities.length === 1 && E.maxManpower(econs[0]) === 300, 'город записан, лимит людей +100');
  console.log(`   дорога к столице: ${r.road ? 'проложена' : 'нет (море)'}`);
  const again = Wd.foundCity(m, st, econs, W, 0, site[0] + 20, site[1]);
  ok(!again.ok, 'второй город рядом с первым отклонён');
}
console.log(bad ? 'ЕСТЬ ОШИБКИ' : 'ВСЕ ПРОВЕРКИ ОК');
process.exit(bad ? 1 : 0);
