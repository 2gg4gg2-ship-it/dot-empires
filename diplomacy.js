// Дипломатия: отношения, статусы, казус белли, перемирия, альянсы, вассалы, передача земель. Без DOM.
// Все таймеры идут в секундах реального времени, умноженных на скорость игры (tick(d, dt * speed)).
// 1 игровой день = DAY_SEC секунд на скорости 1x (см. strategy.js).
import { GRID } from './map.js?v=390';
import { techAdd, techSet } from './tech.js?v=390';

export const DAY_SEC = 3;
export const CASUS_COST = 80;        // золота за обоснование войны
export const CASUS_TIME = 60;       // сек (20 дн.)
export const WAR_WINDOW = 90;       // сек, сколько можно объявить войну после обоснования
export const PEACE_AFTER = 45;       // сек (15 дн.) войны до предложения мира
export const TRUCE_DAYS = [720, 1080];   // перемирие: случайно от 720 до 1080 игровых дней
export const ALLY_MIN_REL = 40;
export const VASSAL_RATIO = 2.5;         // сила, с которой можно требовать дань (до «Вассального права»)
export const TRIBUTE = 15;           // золота в день
export const AID_GOLD = 100, AID_RES = 150, AID_REL = 12, GIVE_REL = 45;
export const COOLDOWN = 18;          // сек между повторными просьбами одного вида
export const OFFER_TIME = 90;
export const TRADE_GOLD = 5, TRADE_REL = 5;     // торговый договор: +5 золота в день каждой стороне, отношения +5
export const PEACE_TRIBUTE = 60;                // контрибуция, если мир просит сильнейший       // сек живёт предложение бота

// ---------- характер ИИ, фазы и опасение экспансии (логика ботов — здесь и в ai.js) ----------
// фаза 1 (мир): до 1800 дня ИИ не объявляет войн, не требует дань и не ставит союзы без угрозы;
// фаза 2 (форты, вассалы, оборонительные союзы, редкие стычки): до 3200 дня; с 3200 — полные войны
export const EARLY_DAYS = 1800;
export const FULL_WAR_DAYS = 3200;
export const PREP_DAYS = [2, 3];         // за сколько дней до объявления войны бот стягивает армии и предупреждает
export const THREAT_LIM = 40;            // опасение экспансии игрока, с которого соседи не воюют друг с другом
export const ROLES = ['trader', 'builder', 'conqueror', 'opportunist'];
export const ROLE_NAME = { trader: 'Торговец', builder: 'Строитель', conqueror: 'Завоеватель', opportunist: 'Оппортунист' };
export const ROLE_DESC = {
  trader: 'Торговые договоры и союзы. Почти не нападает первым, охотно платит за мир.',
  builder: 'Фермы, кузницы, укрепления границ. Сильный гарнизон дома.',
  conqueror: 'После развития строит ударную армию с таранами и расширяется за счёт слабых соседей.',
  opportunist: 'Выжидает, пока соседи истощат друг друга, и бьёт ослабевшего или требует дань.',
};

export const STATUS_NAME = { neutral: 'Нейтралитет', war: 'Война', alliance: 'Альянс', truce: 'Перемирие', vassal: 'Вассал', trade: 'Торговый партнёр' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const fmtTime = s => { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const nm = (ctx, i) => ctx.st.countries[i].name;
const fail = reason => ({ ok: false, reason });
const done = msg => ({ ok: true, msg });

export function createDiplomacy(n, seed = 1) {
  const d = {
    n, t: 0, rand: rng(seed * 131 + 7),
    rel: new Float32Array(n * n), status: new Array(n * n).fill('neutral'), until: new Float32Array(n * n),
    wars: new Map(),                         // пара -> { t0, l0: { a, b } }
    cb: [], ready: [], offers: [], cd: new Map(),
    vassalOf: new Int16Array(n).fill(-1),
    lost: new Array(n).fill(0),              // потерянные отряды (для оценки победы в войне)
    events: [],                              // уведомления игроку: { text, bad, warn }
    role: new Array(n).fill(null),           // характер ИИ-фракции (ROLES), игрок — null
    threat: new Float32Array(n),             // опасение экспансии игрока, 0..100
    prep: [],                                // подготовка войны: { from, to, days }
  };
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const r = Math.round((d.rand() * 2 - 1) * 30); d.rel[a * n + b] = d.rel[b * n + a] = r; }
  const pool = [];                           // роли по кругу, без повторов, пока есть свободные
  for (let a = 1; a < n; a++) {
    if (!pool.length) pool.push(...ROLES);
    d.role[a] = pool.splice(Math.floor(d.rand() * pool.length), 1)[0];
  }
  return d;
}

// ---------- базовые запросы ----------
const pk = (d, a, b) => (a < b ? a * d.n + b : b * d.n + a);
export const relOf = (d, a, b) => d.rel[a * d.n + b];
export function addRel(d, a, b, v) { d.rel[a * d.n + b] = d.rel[b * d.n + a] = clamp(relOf(d, a, b) + v, -100, 100); }
export const statusOf = (d, a, b) => (a === b ? 'self' : d.status[a * d.n + b]);
const setStatus = (d, a, b, s) => { d.status[a * d.n + b] = d.status[b * d.n + a] = s; };
export const hostile = (d, a, b) => a !== b && d.status[a * d.n + b] === 'war';
export const alliesOf = (d, a) => { const o = []; for (let x = 0; x < d.n; x++) if (x !== a && statusOf(d, a, x) === 'alliance') o.push(x); return o; };
export const truceLeft = (d, a, b) => (statusOf(d, a, b) === 'truce' ? Math.max(0, d.until[a * d.n + b] - d.t) : 0);
export const warTime = (d, a, b) => { const w = d.wars.get(pk(d, a, b)); return w ? d.t - w.t0 : 0; };
export const warsOf = (d, a) => { const o = []; for (let x = 0; x < d.n; x++) if (hostile(d, a, x)) o.push(x); return o; };
// проход через чужие ворота: союзники и вассал с сюзереном
export const mayPass = (d, a, b) => a === b || ['alliance', 'vassal'].includes(statusOf(d, a, b));

function say(d, text, bad = false, warn = false) { d.events.push({ text, bad, warn }); }
const involvesPlayer = (...ids) => ids.includes(0);

export function casusOf(d, a, b) {
  const c = d.cb.find(q => q.from === a && q.to === b);
  if (c) return { phase: 'building', left: c.left, total: c.total };
  const r = d.ready.find(q => q.from === a && q.to === b);
  if (r) return { phase: 'ready', left: r.left, total: WAR_WINDOW };
  return { phase: 'none', left: 0, total: 0 };
}

const cdLeft = (d, type, a, b) => Math.max(0, (d.cd.get(type + ':' + a + ':' + b) || 0) - d.t);
export const cooldownLeft = cdLeft;
const setCd = (d, type, a, b, s = COOLDOWN) => d.cd.set(type + ':' + a + ':' + b, d.t + s);

// ---------- сила и шансы ----------
export function strength(ctx, id) {
  const e = ctx.econs[id];
  if (!e) return 1;
  let s = 10 + e.castle * 5 + e.buildings.length * 2;
  if (ctx.W) for (const q of ctx.W.squads) if (q.owner === id) s += q.hp / 10;
  return Math.round(s);
}
const lead = (d, a, b) => {            // на сколько отрядов a выигрывает у b в текущей войне
  const w = d.wars.get(pk(d, a, b));
  return w ? (d.lost[b] - w.l0[b]) - (d.lost[a] - w.l0[a]) : 0;
};
const hasOffer = (d, type, from, to) => d.offers.some(o => o.type === type && o.from === from && o.to === to);

export function chancePeace(d, ctx, a, b) {            // a просит мир у b
  if (hasOffer(d, 'peace', b, a)) return 100;
  const r = strength(ctx, b) / (strength(ctx, a) + 1);
  return Math.round(clamp(55 - (r - 1) * 25 + relOf(d, a, b) * 0.2 - lead(d, b, a) * 6 + lead(d, a, b) * 6 + (d.role[b] === 'trader' ? 15 : 0) + (bothThreat(d, a, b) ? 20 : 0), 3, 95));
}
export function chanceAlliance(d, ctx, a, b) {
  if (hasOffer(d, 'alliance', b, a)) return 100;
  if (relOf(d, a, b) < allyMinRel(d, a, b)) return 0;
  let common = 0;
  for (const x of warsOf(d, a)) if (hostile(d, b, x)) common++;
  return Math.round(clamp(relOf(d, a, b) * 0.9 - 12 + common * 15 + (bothThreat(d, a, b) ? 25 : 0) + techAdd(ctx.econs[a], 'allyChance'), 0, 95));
}
export const ratio = (ctx, a, b) => strength(ctx, a) / (strength(ctx, b) + 1);
// сила, с которой a может требовать дань у b: 2.5, с «Вассальным правом» — 2.0
export const vassalNeed = (ctx, a) => techSet(ctx.econs[a], 'vassalRatio', VASSAL_RATIO);
export function chanceVassal(d, ctx, a, b) {
  const r = ratio(ctx, a, b), need = vassalNeed(ctx, a);
  if (r < need) return 0;
  return Math.round(clamp(55 + (r - need) * 12 - relOf(d, a, b) * 0.1 + (hostile(d, a, b) ? 20 : 0), 5, 95));
}
export function chanceTerritory(d, ctx, a, b) {
  const r = ratio(ctx, a, b), l = lead(d, a, b);
  let c = 5 + relOf(d, a, b) * 0.1;
  if (hostile(d, a, b) && l >= 2) c += 55;          // победа в войне
  if (r >= VASSAL_RATIO) c += 50;                   // подавляющий перевес
  else if (r > 1.3) c += 15;
  return Math.round(clamp(c, 2, 95));
}

// ---------- приграничные города (провинции) ----------
export function borderCities(st, own, other) {      // провинции страны `other`, граничащие с землями `own`
  const out = [], cap = st.countries[other].capital;
  for (const p of st.provinces) {
    if (st.owner[p.index] !== other || p.index === cap) continue;
    let touch = false;
    for (let dj = -1; dj <= 1 && !touch; dj++) for (let di = -1; di <= 1; di++) {
      const i = p.i + di, j = p.j + dj;
      if ((di || dj) && i >= 0 && j >= 0 && i < GRID && j < GRID && st.owner[j * GRID + i] === own) { touch = true; break; }
    }
    if (touch) out.push(p.index);
  }
  return out;
}
export const cityName = (st, idx) => { const p = st.provinces[idx]; return `Город ${p.i + 1}-${p.j + 1}`; };

function transfer(ctx, idx, to) {
  const { st, econs, map } = ctx, from = st.owner[idx];
  st.owner[idx] = to; st.version++;
  if (!map || from < 0) return;
  for (const b of [...econs[from].buildings]) {            // здания переходят вместе с землёй
    if (map.provinceAt(b.x, b.y) !== idx) continue;
    econs[from].buildings.splice(econs[from].buildings.indexOf(b), 1);
    b.owner = to; b.id = econs[to].nextId++;
    econs[to].buildings.push(b);
  }
}

// ---------- войны ----------
function force(d, ctx, x, y) {
  const s = statusOf(d, x, y);
  if (s === 'war' || s === 'alliance' || s === 'vassal') return;
  startWar(d, ctx, x, y, true);
}
function startWar(d, ctx, a, b, joined = false) {
  setStatus(d, a, b, 'war');
  d.wars.set(pk(d, a, b), { t0: d.t, l0: { [a]: d.lost[a], [b]: d.lost[b] },
    hp0: { [a]: armyPower(ctx, a), [b]: armyPower(ctx, b) }, c0: { [a]: ctx.econs[a].cities.length, [b]: ctx.econs[b].cities.length } });
  d.cb = d.cb.filter(c => !((c.from === a && c.to === b) || (c.from === b && c.to === a)));
  d.ready = d.ready.filter(c => !((c.from === a && c.to === b) || (c.from === b && c.to === a)));
  addRel(d, a, b, joined ? -40 : -60);
  if (d.rel[a * d.n + b] > -50) d.rel[a * d.n + b] = d.rel[b * d.n + a] = -50;
  if (joined) return;
  say_war(d, ctx, a, b);
  const ja = alliesOf(d, a).filter(x => x !== b), jb = alliesOf(d, b).filter(x => x !== a);
  for (const x of ja) if (!jb.includes(x)) { force(d, ctx, x, b); if (involvesPlayer(x)) say(d, `Ваш союзник ${nm(ctx, a)} втянул вас в войну с ${nm(ctx, b)}`, true); }
  for (const y of jb) if (!ja.includes(y)) { force(d, ctx, y, a); if (involvesPlayer(y)) say(d, `Ваш союзник ${nm(ctx, b)} втянул вас в войну с ${nm(ctx, a)}`, true); }
}
function say_war(d, ctx, a, b) {
  if (b === 0) say(d, `${nm(ctx, a)} объявила вам войну!`, true);
  else if (a === 0) say(d, `Вы объявили войну: ${nm(ctx, b)}`, false);
  else if (alliesOf(d, 0).some(x => x === a || x === b)) say(d, `${nm(ctx, a)} объявила войну ${nm(ctx, b)} (ваш союзник втянут)`, false);
}
// длина перемирия в секундах: случайно от TRUCE_DAYS[0] до TRUCE_DAYS[1] игровых дней
const truceLen = d => (TRUCE_DAYS[0] + Math.floor(d.rand() * (TRUCE_DAYS[1] - TRUCE_DAYS[0] + 1))) * DAY_SEC;
function makeTruce(d, a, b) {
  setStatus(d, a, b, 'truce');
  const len = truceLen(d);
  d.until[a * d.n + b] = d.until[b * d.n + a] = d.t + len;
  d.wars.delete(pk(d, a, b));
  return len;
}

export function startCasus(d, ctx, a, b) {
  const s = statusOf(d, a, b);
  if (s === 'war') return fail('Война уже идёт');
  if (s === 'truce') return fail('Перемирие: ещё ' + fmtTime(truceLeft(d, a, b)));
  if (s === 'alliance') return fail('Нельзя воевать с союзником');
  if (s === 'vassal') return fail('Вассал и сюзерен не воюют');
  if (d.vassalOf[a] >= 0) return fail('Вассал не может начинать войны');
  if (casusOf(d, a, b).phase !== 'none') return fail('Обоснование уже идёт');
  const e = ctx.econs[a];
  if (e.res.gold < CASUS_COST) return fail('Не хватает: золото');
  e.res.gold -= CASUS_COST;
  d.cb.push({ from: a, to: b, left: CASUS_TIME, total: CASUS_TIME });
  if (b === 0) say(d, `${nm(ctx, a)} обосновывает войну против вас!`, true);
  return done(`Обоснование войны: ${nm(ctx, b)} (${fmtTime(CASUS_TIME)})`);
}
export function declareWar(d, ctx, a, b) {
  if (casusOf(d, a, b).phase !== 'ready') return fail('Сначала обоснуйте войну');
  if (statusOf(d, a, b) !== 'neutral') return fail('Сейчас воевать нельзя');
  startWar(d, ctx, a, b);
  return done(`Война: ${nm(ctx, b)}`);
}

// мир: ИИ соглашается с шансом
export function proposePeace(d, ctx, a, b) {
  if (statusOf(d, a, b) !== 'war') return fail('Нет войны');
  const offered = d.offers.some(o => o.type === 'peace' && o.from === b && o.to === a);   // бот сам просит мир
  if (!offered) {
    const t = PEACE_AFTER - warTime(d, a, b);
    if (t > 0) return fail('Мир можно предложить через ' + fmtTime(t));
    if (cdLeft(d, 'peace', a, b) > 0) return fail('Повторить можно через ' + fmtTime(cdLeft(d, 'peace', a, b)));
  }
  return peaceDeal(d, ctx, a, b);
}
// сделка о мире: a предлагает мир b; контрибуция — от проигравшего или по предложению бота
function peaceDeal(d, ctx, a, b, payerIsA = false) {
  if (d.rand() * 100 < chancePeace(d, ctx, a, b)) {
    const off = d.offers.find(o => o.type === 'peace' && o.from === b && o.to === a && o.tribute);
    if (off) {                                              // бот платит контрибуцию, как и обещал
      const eb = ctx.econs[b], pay = Math.min(Math.floor(eb.res.gold), off.tribute);
      eb.res.gold -= pay; ctx.econs[a].res.gold += pay;
    } else if (payerIsA || strength(ctx, b) > strength(ctx, a)) {   // проигравший или более слабый платит контрибуцию
      const ea = ctx.econs[a];
      if (ea.res.gold < PEACE_TRIBUTE) return fail(`${nm(ctx, b)} просит ${PEACE_TRIBUTE} золота контрибуции: не хватает`);
      ea.res.gold -= PEACE_TRIBUTE; ctx.econs[b].res.gold += PEACE_TRIBUTE;
    }
    const len = makeTruce(d, a, b);
    d.rel[a * d.n + b] = d.rel[b * d.n + a] = Math.max(relOf(d, a, b), -30);
    d.offers = d.offers.filter(o => !(o.type === 'peace' && ((o.from === a && o.to === b) || (o.from === b && o.to === a))));
    return done(`Мир с ${nm(ctx, b)}. Перемирие ${fmtTime(len)}`);
  }
  setCd(d, 'peace', a, b); addRel(d, a, b, -3);
  return fail(`${nm(ctx, b)} отвергла мир`);
}

// ---------- альянс ----------
export function proposeAlliance(d, ctx, a, b) {
  const s = statusOf(d, a, b);
  if (s === 'war') return fail('Сначала закончите войну');
  if (s === 'alliance') return fail('Уже союзники');
  if (s === 'vassal') return fail('Вассал и сюзерен не заключают альянс');
  if (relOf(d, a, b) < allyMinRel(d, a, b)) return fail(`Нужны отношения от +${allyMinRel(d, a, b)}`);   // порог учитывает «Посольский приказ»
  if (cdLeft(d, 'ally', a, b) > 0) return fail('Повторить можно через ' + fmtTime(cdLeft(d, 'ally', a, b)));
  if (d.rand() * 100 < chanceAlliance(d, ctx, a, b)) {
    setStatus(d, a, b, 'alliance'); addRel(d, a, b, 10);
    d.offers = d.offers.filter(o => !(o.type === 'alliance' && ((o.from === a && o.to === b) || (o.from === b && o.to === a))));
    return done(`Альянс с ${nm(ctx, b)}`);
  }
  setCd(d, 'ally', a, b);
  return fail(`${nm(ctx, b)} отказалась от альянса`);
}
export function breakAlliance(d, ctx, a, b) {
  if (statusOf(d, a, b) !== 'alliance') return fail('Нет альянса');
  setStatus(d, a, b, 'neutral'); addRel(d, a, b, -15);
  if (b === 0) say(d, `${nm(ctx, a)} разорвала альянс с вами`, true);
  return done(`Альянс расторгнут: ${nm(ctx, b)}`);
}

// ---------- торговый договор ----------
export const chanceTrade = (d, ctx, a, b) => {
  const s = statusOf(d, a, b);
  if (s === 'trade') return 100;
  if (s !== 'neutral') return 0;
  return Math.round(clamp(45 + relOf(d, a, b) * 0.4, 5, 95));
};
export function proposeTrade(d, ctx, a, b) {
  const s = statusOf(d, a, b);
  if (s === 'trade') return fail('Торговый договор уже действует');
  if (s !== 'neutral') return fail(s === 'war' ? 'Сначала мир' : 'Сейчас торговля невозможна');
  if (cdLeft(d, 'trade', a, b) > 0) return fail('Повторить можно через ' + fmtTime(cdLeft(d, 'trade', a, b)));
  if (d.rand() * 100 < chanceTrade(d, ctx, a, b)) {
    setStatus(d, a, b, 'trade'); addRel(d, a, b, TRADE_REL);
    syncTrade(d, ctx);
    return done(`Торговый договор с ${nm(ctx, b)}: +${TRADE_GOLD} золота в день каждой стороне`);
  }
  setCd(d, 'trade', a, b); addRel(d, a, b, -2);
  return fail(`${nm(ctx, b)} отказалась от торгового договора`);
}
export function breakTrade(d, ctx, a, b) {
  if (statusOf(d, a, b) !== 'trade') return fail('Нет торгового договора');
  setStatus(d, a, b, 'neutral'); addRel(d, a, b, -5); syncTrade(d, ctx);
  return done(`Торговля с ${nm(ctx, b)} прекращена`);
}
// доход торговли каждой стране: пересчитывается раз в день и при смене договора
export function syncTrade(d, ctx) {
  for (const e of ctx.econs) e.trade = 0;
  for (let a = 0; a < d.n; a++) for (let b = a + 1; b < d.n; b++) {
    if (d.status[a * d.n + b] === 'trade') { ctx.econs[a].trade += TRADE_GOLD; ctx.econs[b].trade += TRADE_GOLD; }
  }
}

// ---------- помощь ----------
export function sendAid(d, ctx, a, b, mode) {
  const from = ctx.econs[a], to = ctx.econs[b];
  if (mode === 'gold') {
    if (from.res.gold < AID_GOLD) return fail('Не хватает: золото');
    from.res.gold -= AID_GOLD; to.res.gold += AID_GOLD;
  } else {
    const half = AID_RES / 2;
    if (from.res.food < half || from.res.wood < half) return fail('Не хватает: еда или дерево');
    from.res.food -= half; from.res.wood -= half; to.res.food += half; to.res.wood += half;
  }
  addRel(d, a, b, AID_REL);
  return done(`Помощь для ${nm(ctx, b)}: отношения +${AID_REL}`);
}

// ---------- вассал ----------
export function syncTribute(d, ctx) {
  for (const e of ctx.econs) e.tribute = 0;
  for (let v = 0; v < d.n; v++) if (d.vassalOf[v] >= 0) { ctx.econs[v].tribute -= TRIBUTE; ctx.econs[d.vassalOf[v]].tribute += TRIBUTE; }
}
export function demandVassal(d, ctx, a, b) {
  const s = statusOf(d, a, b);
  if (s === 'alliance') return fail('Союзника нельзя сделать вассалом');
  if (s === 'vassal') return fail('Уже вассал');
  if (d.vassalOf[b] >= 0 || d.vassalOf[a] >= 0) return fail('Эта страна уже связана вассальной клятвой');
  const r = ratio(ctx, a, b), need = vassalNeed(ctx, a);
  if (r < need) return fail(`Нужна армия сильнее в ${need} раза (сейчас ×${r.toFixed(1)})`);
  if (cdLeft(d, 'vassal', a, b) > 0) return fail('Повторить можно через ' + fmtTime(cdLeft(d, 'vassal', a, b)));
  if (d.rand() * 100 < chanceVassal(d, ctx, a, b)) {
    d.wars.delete(pk(d, a, b));
    setStatus(d, a, b, 'vassal'); d.vassalOf[b] = a;
    d.cb = d.cb.filter(c => c.from !== b);                         // вассал не может нападать
    d.ready = d.ready.filter(c => c.from !== b);
    d.rel[a * d.n + b] = d.rel[b * d.n + a] = Math.max(-10, relOf(d, a, b));
    syncTribute(d, ctx);
    if (b === 0) say(d, `${nm(ctx, a)} сделала вас вассалом: дань ${TRIBUTE} золота в день`, true);
    return done(`${nm(ctx, b)} стала вассалом: +${TRIBUTE} золота в день`);
  }
  setCd(d, 'vassal', a, b);
  const eb = ctx.econs[b], bribe = Math.min(200, Math.floor(eb.res.gold * 0.35));
  if (bribe >= 60 && (a === 0 || b !== 0)) {            // слабый откупается золотом, чтобы не воевать (бот не грабит игрока)
    eb.res.gold -= bribe; ctx.econs[a].res.gold += bribe; addRel(d, a, b, -4);
    return done(`${nm(ctx, b)} откупилась: ${bribe} золота, чтобы не воевать`);
  }
  addRel(d, a, b, -15);
  return fail(`${nm(ctx, b)} отвергла требование`);
}

// ---------- территория ----------
export function demandTerritory(d, ctx, a, b, idx) {
  if (statusOf(d, a, b) === 'alliance') return fail('Нельзя требовать земли у союзника');
  if (!borderCities(ctx.st, a, b).includes(idx)) return fail('Этот город не граничит с вами');
  if (cdLeft(d, 'terr', a, b) > 0) return fail('Повторить можно через ' + fmtTime(cdLeft(d, 'terr', a, b)));
  if (d.rand() * 100 < chanceTerritory(d, ctx, a, b)) {
    transfer(ctx, idx, a); addRel(d, a, b, -20);
    return done(`${nm(ctx, b)} уступила: ${cityName(ctx.st, idx)}`);
  }
  setCd(d, 'terr', a, b); addRel(d, a, b, -10);
  return fail(`${nm(ctx, b)} отказалась отдавать ${cityName(ctx.st, idx)}`);
}
export function giveTerritory(d, ctx, a, b, idx) {
  if (!borderCities(ctx.st, b, a).includes(idx)) return fail('Этот город не граничит с получателем');
  transfer(ctx, idx, b);
  addRel(d, a, b, GIVE_REL);
  const s = statusOf(d, a, b);
  let len = 0;                                                  // перемирие: 0 — если союз или вассалитет
  if (s === 'neutral' || s === 'war') len = makeTruce(d, a, b);
  else if (s === 'truce') { len = truceLen(d); d.until[a * d.n + b] = d.until[b * d.n + a] = d.t + len; }
  return done(`${cityName(ctx.st, idx)} передан: отношения +${GIVE_REL}${len ? ', перемирие ' + fmtTime(len) : ''}`);
}

// ---------- время ----------
export function tick(d, dt) {
  d.t += dt;
  for (let a = 0; a < d.n; a++) for (let b = a + 1; b < d.n; b++) {
    if (d.status[a * d.n + b] === 'truce' && d.t >= d.until[a * d.n + b]) setStatus(d, a, b, 'neutral');
  }
  const next = [];
  for (const c of d.cb) {
    c.left -= dt;
    if (c.left > 0) { next.push(c); continue; }
    d.ready.push({ from: c.from, to: c.to, left: WAR_WINDOW });
    if (c.from === 0) say(d, 'Обоснование войны готово: можно объявить войну', false);
  }
  d.cb = next;
  d.ready = d.ready.filter(r => { r.left -= dt; if (r.left > 0) return true; if (r.from === 0) say(d, 'Окно объявления войны закрылось', true); return false; });
  d.offers = d.offers.filter(o => o.until > d.t);
}

// раз в игровой день: отношения, дань, действия ботов
export function dayTick(d, ctx, day) {
  syncTrade(d, ctx);
  d.allyAdj = ctx.econs.map(e => techAdd(e, 'allyRel'));       // поправка порога союза по технологиям (Посольский приказ)
  updateThreat(d, ctx);
  const n = d.n, R = d.rand;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const s = d.status[a * n + b], r = d.rel[a * n + b];
    let v = r;
    if (s === 'war') v -= 1;
    else if (s === 'alliance') v = Math.min(100, v + 0.4);
    else v += Math.sign(-v) * Math.min(Math.abs(v), 0.2);
    d.rel[a * n + b] = d.rel[b * n + a] = clamp(v, -100, 100);
  }
  prepTick(d, ctx);
  for (let a = 1; a < n; a++) bot(d, ctx, a, day);
}


// ---------- сила, опасение, поражение, подготовка войны ----------
// армия = сумма HP всех отрядов фракции; защита = армия + замок + города + форты + стены
export function armyPower(ctx, id) { return ctx.W ? ctx.W.squads.reduce((a, q) => a + (q.owner === id ? q.hp : 0), 0) : 0; }
export function defensePower(ctx, id) {
  const e = ctx.econs[id];
  if (!e) return 0;
  const forts = e.buildings.filter(b => b.kind === 'fort' && !b.ruined).length;
  return Math.round(armyPower(ctx, id) + 200 * e.castle + 150 * e.cities.length + 350 * forts + 60 * (e.walls || []).length);
}
export const hasRam = (ctx, id) => !!ctx.W && ctx.W.squads.some(q => q.owner === id && q.type === 'battering_ram' && q.hp > 0);
// объявлять войну можно, когда армия сильнее защиты цели; таран для столицы проверяет ai.js при походе
export const canStrike = (ctx, a, b) => armyPower(ctx, a) >= defensePower(ctx, b);
export const threatened = (d, a) => d.threat[a] >= THREAT_LIM;
export function bothThreat(d, a, b) { return threatened(d, a) && threatened(d, b); }
// порог отношений для союза: 40 (15 при общей угрозе); «Посольский приказ» у любой из сторон снижает на 10
export function allyMinRel(d, a, b) {
  const adj = x => (d.allyAdj && d.allyAdj[x]) || 0;
  return (bothThreat(d, a, b) ? 15 : ALLY_MIN_REL) + Math.min(adj(a), adj(b));
}

// проиграла: пала столица, потерян город или армия упала ниже 40% от начала войны
export function defeated(d, ctx, a, b) {
  const w = d.wars.get(pk(d, a, b));
  if (!w || !w.hp0 || !w.c0) return false;
  const e = ctx.econs[a];
  if (e.out || e.cities.length < w.c0[a]) return true;
  return armyPower(ctx, a) < 0.4 * w.hp0[a];
}

// опасение растёт, когда игрок берёт города и сильнее соседа; сглаживается по дням
function updateThreat(d, ctx) {
  const total = ctx.econs.reduce((s, e) => s + e.cities.length, 0) || 1;
  const share = ctx.econs[0].cities.length / total;
  for (let a = 1; a < d.n; a++) {
    const r = strength(ctx, 0) / (strength(ctx, a) + 1);
    const target = clamp(share * 180 + clamp((r - 1) * 40, 0, 50) - 10, 0, 100);
    d.threat[a] += (target - d.threat[a]) * 0.15;
  }
}

function startPrep(d, ctx, a, b) {
  d.prep.push({ from: a, to: b, days: PREP_DAYS[0] + Math.floor(d.rand() * (PREP_DAYS[1] - PREP_DAYS[0] + 1)) });
  if (b === 0) say(d, `Разведка доносит: ${nm(ctx, a)} стягивает армии к нашим границам!`, true, true);
  else if (statusOf(d, 0, b) === 'alliance') say(d, `Разведка доносит: ${nm(ctx, a)} стягивает армии к границам вашего союзника ${nm(ctx, b)}!`, true, true);
}
// каждый день: отсчёт подготовки; в конце — объявление, если армия сильнее защиты и есть таран
function prepTick(d, ctx) {
  d.prep = d.prep.filter(p => {
    if (casusOf(d, p.from, p.to).phase !== 'ready' || statusOf(d, p.from, p.to) !== 'neutral') return false;
    if (--p.days > 0) return true;
    if (canStrike(ctx, p.from, p.to)) { declareWar(d, ctx, p.from, p.to); return false; }
    p.days = 1;                                              // армия ещё не готова: ждём следующий день
    return true;
  });
}

// ---------- решения ИИ-фракции (характер влияет на шансы) ----------
function bot(d, ctx, a, day) {
  const R = d.rand, n = d.n, early = day < EARLY_DAYS, role = d.role[a];
  // 1. войны: проигравший просит мир и платит контрибуцию; остальные — мир по шансу
  for (const b of warsOf(d, a)) {
    if (defeated(d, ctx, a, b)) {
      if (b === 0) {
        if (!hasOffer(d, 'peace', a, 0)) {
          d.offers.push({ type: 'peace', from: a, to: 0, until: d.t + OFFER_TIME, tribute: PEACE_TRIBUTE });
          say(d, `${nm(ctx, a)} просит мир и готова заплатить ${PEACE_TRIBUTE} золота контрибуции (откройте дипломатию)`, false);
        }
      } else if (a < b && R() < 0.3 && cdLeft(d, 'peace', a, b) === 0) peaceDeal(d, ctx, a, b, true);
      continue;
    }
    if (warTime(d, a, b) < PEACE_AFTER) continue;
    if (b === 0) {
      if (R() < 0.05 && strength(ctx, a) < strength(ctx, 0) * 1.3 && !hasOffer(d, 'peace', a, 0)) {
        d.offers.push({ type: 'peace', from: a, to: 0, until: d.t + OFFER_TIME });
        say(d, `${nm(ctx, a)} предлагает мир (откройте дипломатию)`, false);
      }
    } else if (a < b && R() < (bothThreat(d, a, b) ? 0.3 : 0.12)) proposePeace(d, ctx, a, b);
  }
  // 2. объявление войны: после первых EARLY_DAYS дней, через подготовку; под угрозой игрока — не с соседями
  if (!early) for (const r of d.ready.filter(q => q.from === a)) {
    if (d.prep.some(p => p.from === a && p.to === r.to)) continue;
    if (r.to !== 0 && threatened(d, a)) continue;
    if (R() < 0.35) startPrep(d, ctx, a, r.to);
  }
  // 3. торговля: торговец и ранняя фаза — охотнее
  if (R() < (early ? 0.12 : 0.03) * (role === 'trader' ? 2.5 : 1)) {
    const b = 1 + Math.floor(R() * (n - 1));
    if (b !== a && statusOf(d, a, b) === 'neutral' && relOf(d, a, b) >= 10) proposeTrade(d, ctx, a, b);
  }
  // 4. альянсы: под угрозой игрока соседи объединяются оборонительно
  if ((!early || threatened(d, a)) && R() < (threatened(d, a) ? 0.06 : 0.02)) {   // в фазе 1 — только под угрозой игрока
    const b = Math.floor(R() * n);
    if (b !== a && statusOf(d, a, b) === 'neutral' && relOf(d, a, b) >= allyMinRel(d, a, b)) {
      if (b === 0) { if (!hasOffer(d, 'alliance', a, 0)) { d.offers.push({ type: 'alliance', from: a, to: 0, until: d.t + OFFER_TIME }); say(d, `${nm(ctx, a)} предлагает альянс`, false); } }
      else proposeAlliance(d, ctx, a, b);
    }
  }
  if (d.vassalOf[a] >= 0) return;
  // 5. вассалитет: оппортунист требует дань только от воюющих
  if (!early && R() < 0.01 && !threatened(d, a)) {                 // дань — с фазы 2
    const b = 1 + Math.floor(R() * (n - 1));
    if (b !== a && ratio(ctx, a, b) >= vassalNeed(ctx, a) && d.vassalOf[b] < 0 && (role !== 'opportunist' || warsOf(d, b).length > 0)) demandVassal(d, ctx, a, b);
  }
  // 6. обоснование войны: только после ранней фазы; шанс зависит от характера
  if (early) return;
  const mine = d.cb.some(c => c.from === a) || d.ready.some(c => c.from === a);
  // в фазе 2 стычки редки (×0.2); с FULL_WAR_DAYS — полные войны
  const chance = ({ trader: 0, builder: 0.02, conqueror: 0.1, opportunist: 0.05 }[role] ?? 0.04) * (day < FULL_WAR_DAYS ? 0.2 : 1);
  if (chance === 0 || mine || warsOf(d, a).length || ctx.econs[a].res.gold < CASUS_COST + 40 || R() > chance) return;
  const cap = ctx.st.countries[a];
  const cand = [];
  for (let b = 0; b < n; b++) {
    if (b === a || statusOf(d, a, b) !== 'neutral' || relOf(d, a, b) >= 30) continue;
    if (threatened(d, a) && b !== 0) continue;                       // под угрозой игрока не воюет с соседями
    if (role === 'opportunist' && warsOf(d, b).length === 0) continue; // оппортунист бьёт только ослабевших в войне
    if (strength(ctx, a) < strength(ctx, b) * (role === 'conqueror' ? 0.8 : 0.6)) continue;
    cand.push({ b, dist: Math.hypot(ctx.st.countries[b].x - cap.x, ctx.st.countries[b].y - cap.y) });
  }
  cand.sort((p, q) => p.dist - q.dist);
  if (!cand.length) return;
  const pl = cand.slice(0, 4).find(c => c.b === 0);
  const pick = pl && R() < 0.6 ? pl : cand[Math.floor(R() * Math.min(3, cand.length))];
  startCasus(d, ctx, a, pick.b);
}
