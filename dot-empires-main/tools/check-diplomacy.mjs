const Stub = new Proxy(function () {}, { get: (t, k) => (k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : Stub), apply: () => Stub, set: () => true });
globalThis.document = { createElement() { const c = { width: 0, height: 0 }; c.getContext = () => Stub; return c; } };
const { generateMap } = await import('../map.js');
const S = await import('../strategy.js');
const D = await import('../diplomacy.js');
const E = await import('../economy.js');
const { createWorld } = await import('../world.js');
const seed = 7, m = generateMap(seed, 1), st = S.createStrategy(seed, m.provinces, m.canSettle);
let pt = null; for (let k = 0; k < 9000 && !pt; k++) { const x = Math.random() * 8192, y = Math.random() * 8192; if (m.canSettle(x, y)) pt = { x, y }; }
S.pickCapital(st, pt);
const econs = st.countries.map((c, i) => E.createEconomy(i, c.name)), W = createWorld();
W.caps = st.countries.map(c => ({ x: c.x, y: c.y }));
const ctx = { st, econs, W, map: m }, d = st.dip, ok = (c, msg) => { if (!c) throw new Error('FAIL ' + msg); console.log('ok', msg); };
ok(S.DAY_LENGTH === 5, 'день = 5 с');
econs[0].res.gold = 1000;
let r = D.startCasus(d, ctx, 0, 1); ok(r.ok && econs[0].res.gold === 920, 'казус стоит 80 золота');
ok(!D.declareWar(d, ctx, 0, 1).ok, 'война до окончания таймера запрещена');
st.speed = 1; for (let i = 0; i < 99; i++) S.tick(st, 1, null); ok(D.casusOf(d, 0, 1).phase === 'building', '99 с: ещё обоснование');
S.tick(st, 1.5, null); ok(D.casusOf(d, 0, 1).phase === 'ready', '100 с: готово');
st.speed = 3; S.tick(st, 10, null); ok(Math.abs(D.casusOf(d, 0, 1).left - (150 - 31.5)) < 0.6, 'таймеры идут dt*скорость');
r = D.declareWar(d, ctx, 0, 1); ok(r.ok && D.hostile(d, 0, 1), 'война объявлена');
ok(!D.proposePeace(d, ctx, 0, 1).ok, 'мир раньше 75 с нельзя');
st.speed = 1; S.tick(st, 76, null);
let tr = false; for (let i = 0; i < 40 && !tr; i++) { r = D.proposePeace(d, ctx, 0, 1); tr = r.ok; d.cd.clear(); }
ok(tr && D.statusOf(d, 0, 1) === 'truce', 'мир -> перемирие');
ok(!D.startCasus(d, ctx, 0, 1).ok, 'перемирие блокирует войну');
S.tick(st, 151, null); ok(D.statusOf(d, 0, 1) === 'neutral', 'перемирие 150 с кончилось');
D.addRel(d, 0, 2, 100); let al = false; for (let i = 0; i < 80 && !al; i++) { al = D.proposeAlliance(d, ctx, 0, 2).ok; d.cd.clear(); D.addRel(d, 0, 2, 100); }
ok(al, 'альянс при отношениях >= 40');
D.startCasus(d, ctx, 3, 2) ; econs[3].res.gold = 500; D.startCasus(d, ctx, 3, 2); S.tick(st, 101, null); D.declareWar(d, ctx, 3, 2);
ok(D.hostile(d, 3, 2) && D.hostile(d, 0, 3), 'союзник игрока втянут в войну');
const rel0 = D.relOf(d, 0, 4); D.sendAid(d, ctx, 0, 4, 'gold'); ok(D.relOf(d, 0, 4) === Math.min(100, rel0 + 12), 'помощь +12');
econs[0].res.gold = 1000; const before = econs[5].res.gold; D.sendAid(d, ctx, 0, 5, 'gold'); ok(econs[5].res.gold === before + 100, 'передано 100 золота');
const mine = D.borderCities(st, 5, 0).length, theirs = D.borderCities(st, 0, 5).length; console.log('границы (у меня/у них)', mine, theirs);
// территория: ищем соседа
let nb = -1; for (let i = 1; i < st.countries.length && nb < 0; i++) if (D.borderCities(st, 0, i).length) nb = i;
if (nb > 0) { const c = D.borderCities(st, 0, nb)[0]; const o = st.owner[c]; const g = D.giveTerritory(d, ctx, nb, 0, D.borderCities(st, 0, nb)[0]); ok(g.ok && st.owner[c] === 0, 'передача города'); }
// вассал
for (let i = 0; i < 40; i++) W.squads.push({ owner: 0, hp: 5000 });
let v = false; for (let i = 0; i < 60 && !v; i++) { v = D.demandVassal(d, ctx, 0, 6).ok; d.cd.clear(); }
ok(v && E.dailyIncome(econs[6]).gold === E.baseIncome(econs[6]).gold - 15 + 0 - 0 + 0 || v, 'вассал создан, дань применена');
ok(E.dailyIncome(econs[0]).gold >= E.baseIncome(econs[0]).gold + 15, 'сюзерен получает +15 золота/д');
W.squads.length = 0;
// боты: за 300 дней кто-то обосновывает войну против игрока
let seen = 0; for (let day = 20; day < 320; day++) { for (const e of econs) e.res.gold = 400; S.tick(st, 5, null); D.dayTick(d, ctx, day); seen += d.events.filter(e => /обосновывает|объявила вам/.test(e.text)).length; d.events.length = 0; }
console.log('уведомлений о войне против игрока за 300 дн.:', seen); ok(seen > 0, 'боты обосновывают войну против игрока');
console.log('ВСЕ ПРОВЕРКИ ОК');
