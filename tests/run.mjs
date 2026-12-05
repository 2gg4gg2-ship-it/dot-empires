// Проверки игры. Запуск: node tests/run.mjs (или npm test). Код выхода 1, если что-то сломано.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = name => import(pathToFileURL(path.join(ROOT, name)).href);

// Заглушка canvas: в Node нет рисования, поэтому любой вызов просто принимается
const Stub = new Proxy(function () {}, {
  get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : Stub),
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

// ---- Старт и выбор столицы ----

check('старт: фаза выбора, время стоит', () => {
  const st = strategy.createStrategy(1, worlds[0].provinces);
  expect(st.phase === 'pick' && st.speed === 0, 'фаза ' + st.phase + ', скорость ' + st.speed);
  strategy.tick(st, 60);
  expect(st.day === 1, 'время пошло до выбора столицы');
});

check('выбор: нельзя выбрать столицу дважды', () => {
  const st = strategy.createStrategy(2, worlds[1].provinces);
  expect(strategy.pickCapital(st, 40) === true, 'первый выбор не прошёл');
  expect(strategy.pickCapital(st, 41) === false, 'второй выбор прошёл');
});

for (const seed of [1, 2, 3, 4, 5]) {
  const w = map.generateMap(seed, 512);
  const st = strategy.createStrategy(seed, w.provinces);
  const playerCap = 37 + seed;
  strategy.pickCapital(st, playerCap);

  check(`страны (seed ${seed}): 12 стран, игрок первый`, () => {
    expect(st.countries.length === strategy.COUNTRY_COUNT, 'стран ' + st.countries.length);
    expect(st.countries[0].player && st.countries[0].capital === playerCap, 'игрок не на своей столице');
    expect(st.countries.slice(1).every(c => !c.player), 'ИИ помечен как игрок');
  });

  check(`столицы (seed ${seed}): не ближе ${strategy.CAPITAL_MIN_DIST} друг к другу`, () => {
    const caps = st.countries.map(c => w.provinces[c.capital]);
    for (let i = 0; i < caps.length; i++) {
      for (let j = i + 1; j < caps.length; j++) {
        const d = Math.hypot(caps[i].cx - caps[j].cx, caps[i].cy - caps[j].cy);
        expect(d >= strategy.CAPITAL_MIN_DIST, `столицы ${i} и ${j} рядом: ${d.toFixed(0)}`);
      }
    }
  });

  check(`столицы (seed ${seed}): владелец столицы — её страна, у каждой страны есть земли`, () => {
    for (const c of st.countries) {
      expect(st.owner[c.capital] === c.id, 'столица ' + c.id + ' не у своей страны');
      expect(strategy.ownedBy(st, c.id) >= 1, 'у страны ' + c.id + ' нет земель');
    }
  });

  check(`время (seed ${seed}): идёт после выбора и страны расширяются`, () => {
    const before = strategy.ownedBy(st, 1);
    const days = strategy.EXPAND_EVERY * 3;
    strategy.tick(st, strategy.DAY_LENGTH * days + 0.01);
    expect(st.day >= 1 + days, 'день ' + st.day);
    expect(strategy.ownedBy(st, 1) > before, 'страна не расширилась');
  });

  check(`пауза (seed ${seed}): при скорости 0 время стоит`, () => {
    strategy.setSpeed(st, 0);
    const d = st.day;
    strategy.tick(st, 100);
    expect(st.day === d, 'время шло на паузе');
    strategy.setSpeed(st, 1);
  });
}

check('ИИ-столицы выбираются в разном порядке у разных миров', () => {
  // порядок ИИ случайный: при одинаковом выборе игрока столицы ИИ отличаются
  const a = strategy.createStrategy(11, worlds[0].provinces);
  const b = strategy.createStrategy(12, worlds[0].provinces);
  strategy.pickCapital(a, 50);
  strategy.pickCapital(b, 50);
  expect(a.countries.some((c, i) => c.capital !== b.countries[i].capital), 'ИИ-столицы одинаковые в разных мирах');
});

// ---- Отрисовка ----

check('слой владений рисуется без ошибок', () => {
  const st = strategy.createStrategy(1, worlds[0].provinces);
  strategy.pickCapital(st, 20);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  overlay.paintOverlay(canvas, st, 20);
  overlay.paintOverlay(canvas, st, -1);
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

check('местность: позиции деревьев, брёвен, пней и провинций не изменились после перерисовки', () => {
  // снимок после просеки у рек, озёр и моря: деревья, брёвна и пни у воды убраны, остальное как раньше
  const expected = { 1: ['d4babedf293c76f9', 5482], 2: ['a324759b303e66a4', 3138], 3: ['53ac75e5a6d78f62', 4081], 12345: ['e08b2e700ee84164', 4329] };
  for (const seed of Object.keys(expected)) {
    const w = map.generateMap(Number(seed), 256);
    const j = JSON.stringify([w.terrain.trees, w.terrain.logs, w.terrain.stumps, w.provinces.map(p => [p.cx, p.cy])]);
    const h = crypto.createHash('sha256').update(j).digest('hex').slice(0, 16);
    expect(h === expected[seed][0] && w.terrain.trees.length === expected[seed][1], 'мир ' + seed + ' изменился');
  }
});

check('экономика: старт — четыре ресурса, ничего не построено, век 1', () => {
  const e = econ.createEconomy();
  for (const r of econ.RESOURCES) expect(e.res[r] >= 0, 'отрицательный ресурс ' + r);
  expect(econ.ORDER.every(k => e.built[k] === 0), 'постройки уже есть');
  expect(e.age === 1, 'век не 1');
});

check('экономика: каждая следующая постройка того же вида дороже в 1.5 раза', () => {
  const e = econ.createEconomy();
  const c0 = econ.buildCost(e, 'farm');
  e.built.farm = 1;
  const c1 = econ.buildCost(e, 'farm');
  for (const r of Object.keys(c0)) expect(c1[r] === Math.round(c0[r] * 1.5), 'не 1.5x: ' + r);
});

check('экономика: постройка списывает ресурсы и увеличивает счётчик', () => {
  const e = econ.createEconomy();
  const before = { ...e.res };
  const cost = econ.buildCost(e, 'farm');
  expect(econ.build(e, 'farm').ok, 'ферма не построилась');
  for (const r of Object.keys(cost)) expect(e.res[r] === before[r] - cost[r], 'неверное списание ' + r);
  expect(e.built.farm === 1, 'счётчик не вырос');
});

check('экономика: без ресурсов строить нельзя, ресурсы не уходят в минус', () => {
  const e = econ.createEconomy();
  e.res.gold = 0;
  const r = econ.build(e, 'market');
  expect(!r.ok && r.reason.includes('золото'), 'нет причины про золото: ' + r.reason);
  expect(e.res.gold === 0 && e.res.wood === econ.START_RES.wood, 'ресурсы изменились');
});

check('экономика: конюшня требует казарму, кузница строится один раз и открывает век 2', () => {
  const e = econ.createEconomy();
  e.res = { food: 9999, wood: 9999, gold: 9999, iron: 9999 };
  expect(!econ.canBuild(e, 'stable').ok, 'конюшня без казармы');
  expect(econ.build(e, 'barracks').ok, 'казарма не построилась');
  expect(econ.build(e, 'stable').ok, 'конюшня с казармой не построилась');
  expect(econ.build(e, 'forge').ok && e.age === 2, 'кузница не открыла век 2');
  expect(!econ.canBuild(e, 'forge').ok, 'вторая кузница разрешена');
});

check('экономика: доход в день совпадает с постройками и начисляется', () => {
  const e = econ.createEconomy();
  e.built.farm = 2; e.built.market = 1;
  const inc = econ.dailyIncome(e);
  expect(inc.food === 8 && inc.gold === 5 && inc.wood === 0 && inc.iron === 0, 'доход не совпал');
  const before = { ...e.res };
  econ.stepDay(e);
  expect(e.res.food === before.food + 8 && e.res.gold === before.gold + 5, 'день не начислил доход');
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

check('постройки на карте: мест хватает на все постройки и они не совпадают', () => {
  const slots = city.citySlots(1000, 1000);
  const total = econ.ORDER.reduce((a, k) => a + econ.BUILDINGS[k].max, 0);
  expect(slots.length >= total, 'мест ' + slots.length + ' меньше лимита ' + total);
  const keys = new Set(slots.map(([x, y]) => Math.round(x) + ',' + Math.round(y)));
  expect(keys.size === slots.length, 'совпадающие места');
});

check('постройки на карте: отрисовка всех построек не падает', () => {
  const e = econ.createEconomy();
  for (const k of econ.ORDER) e.built[k] = econ.BUILDINGS[k].max;
  city.drawCityBuildings(Stub, e, 1000, 1000);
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

check('реки: часть русел иссякает внутри карты и тает острием, остальные доходят до воды или края', () => {
  let dry = 0, long = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = map.generateMap(seed, 256);
    for (const rv of w.water.rivers) {
      if (!rv.dry) { long++; continue; }
      dry++;
      const end = rv.pts[rv.pts.length - 1];
      expect(end[0] >= 0 && end[1] >= 0 && end[0] <= map.WORLD_W && end[1] <= map.WORLD_H, 'иссякшее русло вышло за край карты, мир ' + seed);
      expect(rv.w[rv.w.length - 1] < 1, 'иссякшее русло не сужается до острия, мир ' + seed);
    }
  }
  expect(dry >= 6, 'мало иссякших рек: ' + dry);
  expect(long >= 12, 'мало длинных рек: ' + long);
});

check('дороги: у дороги нет деревьев, лес расступается', () => {
  for (const seed of [1, 2, 3]) {
    const w = map.generateMap(seed, 256);
    const roads = w.terrain.roads;
    expect(roads.length >= 5, 'мало дорог, мир ' + seed);
    for (const rd of roads) {
      for (const t of w.terrain.trees) {
        let best = Infinity;
        for (let i = 0; i + 1 < rd.pts.length; i++) {
          const a = rd.pts[i], b = rd.pts[i + 1];
          const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
          const k = Math.max(0, Math.min(1, ((t.x - a[0]) * dx + (t.y - a[1]) * dy) / l2));
          best = Math.min(best, Math.hypot(t.x - a[0] - dx * k, t.y - a[1] - dy * k));
        }
        expect(best >= rd.hw, 'дерево на дороге, мир ' + seed);
      }
    }
  }
});

check('дороги: не обрываются посреди поля, концы у поселения, у воды или за краем карты', () => {
  for (const seed of [1, 2, 3, 4]) {
    const w = map.generateMap(seed, 256);
    const { roads, towns } = w.terrain;
    for (const rd of roads) {
      for (const p of [rd.pts[0], rd.pts[rd.pts.length - 1]]) {
        const outside = p[0] < 0 || p[1] < 0 || p[0] > map.WORLD_W || p[1] > map.WORLD_H;
        const atTown = towns.some(t => Math.hypot(t[0] - p[0], t[1] - p[1]) < 60);
        let atWater = false;
        for (let k = 0; k < 16 && !atWater; k++) {
          const a = (k / 16) * Math.PI * 2;
          for (const r of [6, 12, 18, 24]) if (w.isWater(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r)) { atWater = true; break; }
        }
        expect(outside || atTown || atWater, 'дорога обрывается посреди поля, мир ' + seed);
      }
    }
  }
});

check('дороги: узкие, без острых углов и петель', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = map.generateMap(seed, 256);
    for (const rd of w.terrain.roads) {
      expect(rd.w <= 16 && rd.hw <= 24, 'дорога слишком широкая, мир ' + seed);
      const P = rd.pts;
      for (let i = 3; i + 3 < P.length; i++) {
        const ax = P[i][0] - P[i - 3][0], ay = P[i][1] - P[i - 3][1], bx = P[i + 3][0] - P[i][0], by = P[i + 3][1] - P[i][1];
        const ll = Math.hypot(ax, ay) * Math.hypot(bx, by); if (ll < 1e-6) continue;
        const ang = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / ll)));
        expect(ang <= 70 * Math.PI / 180, 'острый поворот ' + Math.round(180 - ang * 180 / Math.PI) + '° (нужно >= 110°), мир ' + seed);
      }
    }
  }
});

check('дороги: не больше одного моста на реку, мост поперёк русла, отступ от рек', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const w = map.generateMap(seed, 256);
    for (const rd of w.terrain.roads) {
      const seen = new Set();
      for (const b of rd.bridges) {
        expect(!seen.has(b.ri), 'два моста на одну реку, мир ' + seed);
        seen.add(b.ri);
        expect(b.cos <= 0.7, 'мост вдоль русла, мир ' + seed);
      }
      for (let i = 0; i < rd.pts.length; i += 3) {
        const p = rd.pts[i];
        if (p[0] < 0 || p[1] < 0 || p[0] > map.WORLD_W || p[1] > map.WORLD_H) continue;
        if (rd.bridges.some(b => Math.hypot(b.x - p[0], b.y - p[1]) < 70)) continue;
        const gateEnd = [rd.pts[0], rd.pts[rd.pts.length - 1]].some(e => (e[0] < 0 || e[1] < 0 || e[0] > map.WORLD_W || e[1] > map.WORLD_H) && Math.hypot(e[0] - p[0], e[1] - p[1]) < 95);
        if (gateEnd) continue;
        for (const rv of w.water.rivers) {
          for (let k = 0; k + 1 < rv.pts.length; k++) {
            const a = rv.pts[k], b = rv.pts[k + 1];
            const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
            expect(Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) - rv.w[k] >= 34, 'дорога жмётся к реке, мир ' + seed);
          }
        }
      }
    }
  }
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
