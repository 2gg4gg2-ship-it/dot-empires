// Проверки игры. Запуск: node tests/run.mjs (или npm test). Код выхода 1, если что-то сломано.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = name => import(pathToFileURL(path.join(ROOT, name)).href);

// Заглушка canvas: в Node нет рисования, поэтому любой вызов просто принимается
const Stub = new Proxy(function () {}, {
  get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'measureText' ? () => ({ width: 50 }) : Stub),
  apply: () => Stub,
  set: () => true,
});
globalThis.document = {
  createElement() {
    const c = { width: 0, height: 0 };
    c.getContext = () => Stub;
    return c;
  },
};

const results = [];
const check = (name, fn) => {
  try {
    fn();
    results.push({ ok: true, name });
  } catch (e) {
    results.push({ ok: false, name, msg: e.message });
  }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const map = await load('map.js');
const strategy = await load('strategy.js');
const overlay = await load('overlay.js');
const sim = await load('sim.js');
const sprites = await load('sprites.js');
const battle = await load('battle.js');
const camera = await load('camera.js');
const econ = await load('economy.js');
const city = await load('city.js');
const townMod = await load('town.js');
await load('render.js');

// ---- Мир ----
const worlds = [1, 2, 3].map(s => map.generateMap(s, 512));

check('мир: 256 провинций', () => expect(worlds[0].provinces.length === 256, 'провинций ' + worlds[0].provinces.length));

check('мир: координаты конечны', () => {
  for (const w of worlds) for (const p of w.provinces) expect(Number.isFinite(p.cx) && Number.isFinite(p.cy), 'NaN в провинции ' + p.index);
});

check('мир: один seed — одна карта', () => {
  const a = map.generateMap(5, 256), b = map.generateMap(5, 256);
  expect(a.provinces.every((p, i) => p.cx === b.provinces[i].cx && p.cy === b.provinces[i].cy), 'карта разная при одном seed');
});

check('мир: разные seed — разные карты', () => {
  expect(worlds[0].provinces[10].cx !== worlds[1].provinces[10].cx, 'seed не влияет на карту');
});

check('мир: provinceAt попадает в свою провинцию', () => {
  for (const p of worlds[0].provinces) expect(worlds[0].provinceAt(p.cx, p.cy) === p.index, 'провинция ' + p.index);
});

check('мир: есть лес, брёвна и пни', () => {
  for (const w of worlds) {
    expect(w.terrain.trees.length > 500, 'мало деревьев: ' + w.terrain.trees.length);
    expect(w.terrain.logs.length > 0 && w.terrain.stumps.length > 0, 'нет брёвен или пней');
  }
});


// точка на материке, где можно основать столицу (k — номер по порядку)
const spot = (w, k = 0) => {
  const all = w.provinces.filter(p => w.canSettle(p.cx, p.cy));
  const p = all[(k * 7) % all.length];
  return { x: p.cx, y: p.cy, index: p.index };
};

// ---- Старт и выбор столицы ----

check('старт: фаза выбора, время стоит', () => {
  const st = strategy.createStrategy(1, worlds[0].provinces);
  expect(st.phase === 'pick' && st.speed === 0, 'фаза ' + st.phase + ', скорость ' + st.speed);
  strategy.tick(st, 60);
  expect(st.day === 1, 'время пошло до выбора столицы');
});

check('выбор: на воду нельзя, дважды нельзя', () => {
  const w = worlds[1], st = strategy.createStrategy(2, w.provinces, w.canSettle);
  expect(strategy.pickCapital(st, { x: 10, y: 10 }) === false, 'столица в океане');
  expect(strategy.pickCapital(st, spot(w)) === true, 'первый выбор не прошёл');
  expect(strategy.pickCapital(st, spot(w, 3)) === false, 'второй выбор прошёл');
});

for (const seed of [1, 2, 3, 4, 5]) {
  const w = map.generateMap(seed, 512);
  const st = strategy.createStrategy(seed, w.provinces, w.canSettle);
  const at = spot(w, seed);
  expect(w.terrain.roads.length === 0, 'дороги есть до столицы');
  strategy.pickCapital(st, at);
  map.foundRoads(w, st.countries.map(c => [c.x, c.y]));

  check(`страны (seed ${seed}): игрок в точке клика и 5–7 ботов на суше`, () => {
    const bots = st.countries.length - 1;
    expect(bots >= 5 && bots <= 7, 'ботов ' + bots);
    expect(st.countries[0].player && st.countries[0].x === at.x && st.countries[0].y === at.y, 'игрок не в точке клика');
    expect(st.countries.every(c => w.canSettle(c.x, c.y)), 'столица не на суше');
  });

  check(`столицы (seed ${seed}): не ближе 250 и у своих стран`, () => {
    for (const a of st.countries) {
      expect(st.owner[a.capital] === a.id, 'столица не у своей страны');
      for (const b of st.countries) expect(a === b || Math.hypot(a.x - b.x, a.y - b.y) >= 250, 'столицы рядом');
    }
  });

  check(`дороги (seed ${seed}): связная сеть от центра до центра, MST + 2–3, не по морю и озёрам`, () => {
    const { roads } = w.terrain, n = st.countries.length;
    expect(roads.length >= n + 1 && roads.length <= n + 2, 'дорог ' + roads.length);
    const reach = new Set([0]);
    for (let k = 0; k < n; k++) for (const r of roads) if (reach.has(r.a) || reach.has(r.b)) reach.add(r.a).add(r.b);
    expect(reach.size === n, 'сеть не связна');
    for (const r of roads) {
      for (const [p, c] of [[r.pts[0], st.countries[r.a]], [r.pts[r.pts.length - 1], st.countries[r.b]]]) {
        expect(Math.hypot(p[0] - c.x, p[1] - c.y) < 0.01, 'конец дороги не в столице');
      }
      expect(r.pts.every(p => w.land.dist(p[0], p[1]) < 0), 'дорога в море, мир ' + seed);
      expect(r.w <= 10, 'дорога широкая');
    }
    expect(w.terrain.trees.every(t => roads.every(r => r.pts.every(p => Math.hypot(t.x - p[0], t.y - p[1]) >= r.hw - 1))), 'дерево на дороге');
  });

  check(`время (seed ${seed}): идёт, страны расширяются, пауза работает`, () => {
    const before = strategy.ownedBy(st, 1);
    strategy.tick(st, strategy.DAY_LENGTH * 6 + 0.01);
    expect(st.day >= 7, 'день ' + st.day);
    expect(strategy.ownedBy(st, 1) >= before, 'страна уменьшилась');
    strategy.setSpeed(st, 0);
    const d = st.day;
    strategy.tick(st, 100);
    expect(st.day === d, 'время шло на паузе');
  });
}

check('ИИ-столицы выбираются в разном порядке у разных миров', () => {
  // порядок ИИ случайный: при одинаковом выборе игрока столицы ИИ отличаются
  const a = strategy.createStrategy(11, worlds[0].provinces);
  const b = strategy.createStrategy(12, worlds[0].provinces);
  strategy.pickCapital(a, spot(worlds[0]));
  strategy.pickCapital(b, spot(worlds[0]));
  expect(a.countries.some((c, i) => c.capital !== b.countries[i]?.capital), 'ИИ-столицы одинаковые в разных мирах');
});

// ---- Отрисовка ----

check('слой владений рисуется без ошибок', () => {
  const st = strategy.createStrategy(1, worlds[0].provinces);
  strategy.pickCapital(st, { x: 900, y: 900 });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  overlay.paintOverlay(canvas, st, { x: 900, y: 900 });
  overlay.paintOverlay(canvas, st);
});

check('спрайты всех типов и обеих команд создаются', () => {
  const sp = sprites.makeSprites();
  for (const type of Object.keys(sim.TYPES)) {
    for (const team of [0, 1]) expect(sp.get(type, team), type + ' ' + team);
  }
});

check('камера: зум и границы не выходят за пределы', () => {
  const cam = camera.createCamera(2048, 2048);
  cam.setView(915, 412);
  cam.fit();
  expect(Math.abs(cam.x - 1024) < 1e-6 && Math.abs(cam.y - 1024) < 1e-6, 'в начале не по центру');
  for (let i = 0; i < 40; i++) cam.zoomAt(100, 100, 0.5);
  expect(cam.scale >= 0.2 - 1e-9, 'отдалили ниже минимума: ' + cam.scale);
  for (let i = 0; i < 40; i++) cam.zoomAt(800, 300, 1.5);
  expect(cam.scale <= 2.5 + 1e-9, 'приблизили выше максимума: ' + cam.scale);
});

// ---- Бой и ТД ----

const terrain = worlds[0].terrain;
const bad = s => !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.hp);

check('бой: три сида доходят до конца без NaN', () => {
  for (const seed of [1, 2, 3]) {
    const s = sim.createSim({ seed, mode: 'battle', terrain });
    let n = 0;
    while (!s.over && n < 20000) { sim.step(s, sim.DT); n++; }
    expect(s.over, 'бой ' + seed + ' не закончился');
    expect(!s.squads.some(bad), 'NaN в бою ' + seed);
  }
});

check('бой: приказ движения сдвигает отряды', () => {
  const s = sim.createSim({ seed: 7, mode: 'battle', terrain });
  const mine = s.squads.filter(x => x.team === 0);
  const before = mine.map(x => [x.x, x.y]);
  sim.command(s, { type: 'move', ids: mine.map(x => x.id), x: 1024, y: 1024 });
  for (let i = 0; i < 200; i++) sim.step(s, sim.DT);
  const moved = mine.filter((x, i) => Math.hypot(x.x - before[i][0], x.y - before[i][1]) > 50).length;
  expect(moved >= mine.length - 1, `сдвинулось ${moved} из ${mine.length}`);
});

check('ТД: строительство, волны и база без NaN', () => {
  const s = sim.createSim({ seed: 9, mode: 'td', terrain });
  const r = sim.command(s, { type: 'build', kind: 'gun', x: 1024, y: 1800 });
  expect(r.ok, 'башня не построилась: ' + r.reason);
  expect(sim.command(sim.createSim({ seed: 1, mode: 'battle', terrain }), { type: 'build', kind: 'gun', x: 1000, y: 1000 }).ok === false, 'строить можно в бою');
  let n = 0;
  while (!s.over && n < 40000) { sim.step(s, sim.DT); n++; }
  expect(s.wave > 0, 'волны не шли');
  expect(!s.squads.some(bad) && Number.isFinite(s.base.hp), 'NaN в ТД');
});

// ---- Интерфейс: id в main.js должны быть в index.html ----

check('интерфейс: все id из main.js есть в index.html', () => {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const js = readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  const ids = new Set([...js.matchAll(/\$\(['"]([\w-]+)['"]\)/g)].map(m => m[1]));
  for (const id of ids) expect(html.includes(`id="${id}"`), 'нет элемента id="' + id + '"');
});

check('интерфейс: все модули есть в проекте', () => {
  for (const f of ['index.html', 'main.js', 'map.js', 'water.js', 'strategy.js', 'overlay.js', 'render.js', 'camera.js', 'sim.js', 'battle.js', 'sprites.js', 'package.json', 'README.md']) {
    expect(existsSync(path.join(ROOT, f)), 'нет файла ' + f);
  }
});

// ---- Войска, значки, камера и отрисовка ----

check('войска: спрайты и значки всех типов нужного размера', () => {
  const sp = sprites.makeSprites();
  for (const type of Object.keys(sim.TYPES)) {
    for (const team of [0, 1]) {
      expect(sp.get(type, team).width === sprites.SIZE, 'спрайт ' + type + ' ' + team);
      expect(sp.icon(type, team).width === sprites.ICON_W, 'значок ' + type + ' ' + team);
    }
  }
});

check('палитра: команда 0 синяя, команда 1 красная (доминирующий канал)', () => {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  for (const key of ['main', 'light']) {
    const [r, g, b] = rgb(sprites.ENAMEL[0][key]);
    expect(b > r && b > g, 'команда 0 не синяя: ' + key);
  }
  const [r, g, b] = rgb(sprites.ENAMEL[1].main);
  expect(r > g && r > b && r - Math.max(g, b) > 100, 'команда 1 не красная или с розовым оттенком');
});

check('монеты: диаметр не меньше 18 px при масштабе камеры 0.6', () => {
  for (const type of Object.keys(sim.TYPES)) expect(battle.COIN_R[type] * 2 * 0.6 >= 18, 'мала монета ' + type);
});

const rich = e => { e.res = { food: 99999, wood: 99999, gold: 99999, iron: 99999 }; return e; };

check('экономика: старт — четыре ресурса, один город с замком ур.1 и пустыми площадками', () => {
  const e = econ.createEconomy();
  for (const r of econ.RESOURCES) expect(e.res[r] >= 0, 'отрицательный ресурс ' + r);
  expect(e.cities.length === 1 && e.cities[0].capital && e.cities[0].lv.castle === 1, 'нет столицы');
  expect(econ.ORDER.every(k => e.cities[0].lv[k] === 0), 'постройки уже есть');
});

check('экономика: стартовый доход столицы Еда +5, Дерево +5, Золото +3, Железо +1', () => {
  const inc = econ.dailyIncome(econ.createEconomy());
  expect(inc.food === 5 && inc.wood === 5 && inc.gold === 3 && inc.iron === 1, JSON.stringify(inc));
});

check('экономика: каждый следующий уровень дороже в 1.55 раза', () => {
  const c = econ.createEconomy().cities[0];
  const c0 = econ.upgradeCost(c, 'farm');
  c.lv.farm = 1;
  const c1 = econ.upgradeCost(c, 'farm');
  for (const r of Object.keys(c0)) expect(c1[r] === Math.round(c0[r] * 1.55), 'не 1.55x: ' + r);
});

check('экономика: постройка списывает ресурсы и повышает уровень', () => {
  const e = econ.createEconomy(), c = e.cities[0];
  const before = { ...e.res }, cost = econ.upgradeCost(c, 'farm');
  expect(econ.upgrade(e, c, 'farm').ok, 'ферма не построилась');
  for (const r of Object.keys(cost)) expect(e.res[r] === before[r] - cost[r], 'неверное списание ' + r);
  expect(c.lv.farm === 1, 'уровень не вырос');
});

check('экономика: без ресурсов строить нельзя, ресурсы не уходят в минус', () => {
  const e = econ.createEconomy(), c = e.cities[0];
  e.res.gold = 0;
  const r = econ.upgrade(e, c, 'market');
  expect(!r.ok && r.reason.includes('золото'), 'нет причины про золото: ' + r.reason);
  expect(e.res.gold === 0 && e.res.wood === econ.START_RES.wood, 'ресурсы изменились');
});

check('экономика: уровень площадок ограничен замком, замок открывает следующие', () => {
  const e = rich(econ.createEconomy()), c = e.cities[0];
  expect(econ.upgrade(e, c, 'farm').ok && econ.upgrade(e, c, 'farm').ok, 'до ур.2 не дошли');
  const r = econ.upgrade(e, c, 'farm');
  expect(!r.ok && r.reason.includes('замок'), 'ур.3 фермы без замка: ' + r.reason);
  expect(econ.upgrade(e, c, 'castle').ok, 'замок не улучшился');
  expect(econ.upgrade(e, c, 'farm').ok, 'ур.3 фермы при замке 2 не построилась');
  for (let i = 0; i < 6; i++) econ.upgrade(e, c, 'castle');
  expect(c.lv.castle === econ.CASTLE_MAX, 'замок выше максимума: ' + c.lv.castle);
  for (let i = 0; i < 9; i++) econ.upgrade(e, c, 'farm');
  expect(c.lv.farm === econ.ZONE_MAX, 'ферма выше максимума: ' + c.lv.farm);
});

check('экономика: кузница открывает век 2', () => {
  const e = rich(econ.createEconomy());
  expect(e.age === 1, 'век не 1');
  econ.upgrade(e, e.cities[0], 'forge');
  expect(e.age === 2, 'век не 2');
});

check('экономика: доход в день — выработка минус расход казарм, всё считается по всем городам', () => {
  const e = econ.createEconomy(), c = e.cities[0];
  c.lv.farm = 2; c.lv.market = 1; c.lv.barracks = 1;
  const inc = econ.dailyIncome(e);
  expect(inc.food === 5 + 12 - 3, 'еда ' + inc.food);
  expect(inc.gold === 3 + 5 - 1, 'золото ' + inc.gold);
  const c2 = econ.addCity(e, 'Второй'); c2.lv.sawmill = 2;
  expect(econ.dailyIncome(e).wood === 5 + 10, 'второй город не учтён');
  const before = { ...e.res }; econ.stepDay(e);
  expect(e.res.food === before.food + 14 && e.res.wood === before.wood + 15, 'день не начислил доход');
});

check('экономика: расход может быть отрицательным, а запасы не уходят ниже нуля', () => {
  const e = econ.createEconomy(), c = e.cities[0];
  c.lv.barracks = 5; e.res.food = 2;
  expect(econ.dailyIncome(e).food < 0, 'чистый доход еды не отрицательный');
  econ.stepDay(e);
  expect(e.res.food === 0, 'еда ушла в минус: ' + e.res.food);
});

check('экономика: боты развиваются сами и их города растут за 60 дней', () => {
  const e = econ.createEconomy();
  let a = 5; const rand = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  for (let d = 0; d < 60; d++) econ.botDay(e, rand, 1);
  expect(econ.totalLevel(e.cities[0]) > 4, 'бот почти не вырос: ' + econ.totalLevel(e.cities[0]));
  for (const r of econ.RESOURCES) expect(e.res[r] >= 0, 'бот ушёл в минус по ' + r);
});

check('стратегия: тик дня вызывает колбэк на каждый новый день', () => {
  const m = map.generateMap(7, 256);
  const st = strategy.createStrategy(7, m.provinces);
  st.phase = 'play';
  st.speed = 1;
  let days = 0;
  strategy.tick(st, strategy.DAY_LENGTH * 3, () => { days++; });
  expect(days === 3, 'колбэк вызван ' + days + ' раз вместо 3');
});

check('постройки на карте: мест хватает на все уровни и они не совпадают', () => {
  const slots = city.citySlots(1000, 1000);
  expect(slots.length >= econ.ORDER.length * econ.ZONE_MAX, 'мест ' + slots.length);
  const keys = new Set(slots.map(([x, y]) => Math.round(x) + ',' + Math.round(y)));
  expect(keys.size === slots.length, 'совпадающие места');
});

check('постройки на карте: отрисовка города любого уровня не падает', () => {
  const e = rich(econ.createEconomy());
  city.drawCityMarker(Stub, e.cities[0], 1000, 1000);
  for (const k of econ.ORDER) e.cities[0].lv[k] = econ.ZONE_MAX;
  e.cities[0].lv.castle = econ.CASTLE_MAX;
  city.drawCityMarker(Stub, e.cities[0], 1000, 1000, { castle: false });
});

check('экран города: сцена и спрайты всех площадок на всех уровнях рисуются без ошибок', () => {
  const town = townMod;
  const cv = document.createElement('canvas'); cv.addEventListener = () => {}; cv.style = {};
  const t = town.createTown(cv, () => {});
  const e = rich(econ.createEconomy());
  t.resize(390, 844, 2);
  for (let lv = 0; lv <= 5; lv++) {
    for (const k of econ.ORDER) e.cities[0].lv[k] = lv;
    e.cities[0].lv.castle = Math.max(1, Math.min(4, lv));
    t.setData(e, 0);
    t.draw(1.5 + lv);
  }
});

check('вода: море, реки и озёра не накрывают деревья, брёвна и пни', () => {
  for (const seed of [1, 2, 3, 12345]) {
    const w = map.generateMap(seed, 256);
    const { trees, logs, stumps } = w.terrain;
    for (const t of trees) {
      for (const [dx, dy] of [[0, 0], [t.r, 0], [-t.r, 0], [0, t.r], [0, -t.r], [t.r * 0.7, t.r * 0.7], [-t.r * 0.7, -t.r * 0.7]]) {
        expect(!w.isWater(t.x + dx, t.y + dy), 'дерево в воде, мир ' + seed);
      }
    }
    for (const q of stumps) expect(!w.isWater(q.x, q.y), 'пень в воде, мир ' + seed);
    for (const l of logs) {
      for (const f of [-0.5, 0, 0.5]) expect(!w.isWater(l.x + Math.cos(l.ang) * l.len * f, l.y + Math.sin(l.ang) * l.len * f), 'бревно в воде, мир ' + seed);
    }
  }
});

check('вода: на карте есть озёра и водоёмы занимают заметную часть', () => {
  const w = map.generateMap(12345, 256);
  expect(w.water.lakes.length >= 1, 'нет озёр');
  let wet = 0;
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) if (w.isWater((i + 0.5) * 32, (j + 0.5) * 32)) wet++;
  expect(wet >= 40, 'воды слишком мало: ' + wet + ' из 4096 клеток');
});

check('вода: один и тот же seed даёт ту же воду', () => {
  const a = map.generateMap(5, 256), b = map.generateMap(5, 256);
  expect(JSON.stringify(a.water) === JSON.stringify(b.water), 'вода различается');
});

check('континент: края мира — океан, суша в центре', () => {
  for (const w of worlds) {
    for (let k = 0; k <= 2048; k += 64) {
      for (const [x, y] of [[k, 2], [k, 2046], [2, k], [2046, k]]) expect(w.land.dist(x, y) > 60, 'суша у края мира');
    }
    let land = 0;
    for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) if (w.land.dist(i * 32 + 16, j * 32 + 16) < 0) land++;
    expect(land > 1200 && land < 2600, 'доля суши ' + land);
  }
});

const labels = await load('labels.js');
check('камера: зум держит точку под пальцем и на отдалении', () => {
  const cam = camera.createCamera(2048, 2048);
  cam.setView(390, 844);
  cam.fit();
  const at = () => [cam.x + (250 - 195) / cam.scale, cam.y + (500 - 422) / cam.scale];
  const a = at();
  cam.zoomAt(250, 500, 1.3);
  const b = at();
  expect(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, 'точка уехала');
});

check('названия: от 11 до 22 px на экране', () => {
  expect(labels.labelSize(0.1) === 11 && labels.labelSize(2.5) === 22 && labels.labelSize(1) === 15, 'размер вне границ');
});

check('камера: наводка на ТД видит спавн и базу', () => {
  const cam = camera.createCamera(2048, 2048);
  cam.setView(390, 844);
  cam.focus(1024, 1100, 0.42);
  expect(Math.abs(cam.scale - 0.42) < 1e-9, 'масштаб ' + cam.scale);
  const half = 844 / (2 * cam.scale);
  expect(cam.y - half <= 60 && cam.y + half >= sim.BASE_Y, 'не видно спавн или базу');
  cam.focus(5000, -300, 9);
  expect(cam.scale <= 2.5 + 1e-9, 'масштаб выше максимума');
  expect(cam.x <= 2048 && cam.y >= 0, 'камера ушла за карту');
});

check('бой и ТД: кадр рисуется без ошибок', () => {
  const ctx = document.createElement('canvas').getContext('2d');
  const sp = sprites.makeSprites();
  const cam = camera.createCamera(2048, 2048);
  cam.setView(390, 844);
  cam.focus(400, 900, 0.62);
  const b = sim.createSim({ seed: 3, mode: 'battle', terrain });
  for (let i = 0; i < 100; i++) sim.step(b, sim.DT);
  battle.drawBattle(ctx, cam, 2, b, new Set(b.squads.slice(0, 2).map(s => s.id)), sp);
  const t = sim.createSim({ seed: 4, mode: 'td', terrain });
  sim.command(t, { type: 'build', kind: 'cannon', x: 900, y: 1500 });
  for (let i = 0; i < 300; i++) sim.step(t, sim.DT);
  battle.drawBattle(ctx, cam, 2, t, new Set(), sp);
});

// ---- Итог ----

const failed = results.filter(r => !r.ok);
for (const r of results) console.log((r.ok ? '  ok   ' : '  FAIL ') + r.name + (r.ok ? '' : ' — ' + r.msg));
console.log(`\nПроверок: ${results.length}, провалено: ${failed.length}`);
process.exitCode = failed.length ? 1 : 0;
