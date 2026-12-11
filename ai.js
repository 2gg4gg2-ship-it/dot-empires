// ИИ-ботов: характер (Торговец / Строитель / Завоеватель / Оппортунист), бюджет и гарнизоны,
// приграничные форты, подготовка войны со стягиванием армии, походы только при проверке силы,
// отступление разбитых отрядов. Вызывается раз в день из main.js после botDay.
// Гарнизон при тревоге ставит осада (siege.js); отступление — botRetreat, раз в секунду.
import { orderMove, hireCheck, hireSquad } from './world.js?v=440';
import { holdsOf, gateOut, ALARM_R } from './siege.js?v=440';
import { placeFort } from './forts.js?v=440';
import { barracksLevel, quickRepair, maxHpFor, TROOPS, dailyIncome, upgrade, canUpgrade, maxManpower } from './economy.js?v=440';
import { EARLY_DAYS, FULL_WAR_DAYS, armyPower, defensePower, warsOf } from './diplomacy.js?v=440';
import { initTactics } from './tactics.js?v=440';
import { SHOOTERS } from './weather.js?v=440';

const CAMPAIGN_FROM_DAY = 1800;   // фаза 2 (редкие пограничные стычки): с 1800 дня; раньше бьют только в ответ на войну
const CAMPAIGN_CHANCE = 0.35;     // шанс похода в день, если армия готова
const ROLE_CAMPAIGN = { trader: 0, builder: 0, conqueror: 1.6, opportunist: 0.7 };   // множитель шанса по характеру
const campaignChance = day => (day < FULL_WAR_DAYS ? CAMPAIGN_CHANCE * 0.2 : CAMPAIGN_CHANCE * 1.6);   // фаза 2 — редко; с 3200 дня (полные войны) — походы чаще
const armyMaxOf = day => (day < FULL_WAR_DAYS ? 4 : ARMY_MAX);                                         // с полными войнами ударные группы крупнее
const ARMY_MIN = 3;               // ударная группа: минимум отрядов
const ARMY_MAX = 6;               // и максимум (тараны идут первыми)
const FORT_FROM_DAY = 1800;        // приграничные форты — с фазы 2 (1800 дня)
const FORT_CHANCE = 0.08;         // шанс ставить форт в день
const FORTS_MAX = 2;              // фортов на бота
const RAM_SHARE = 0.2;            // доля таранов в армии, когда открыта казарма 3 уровня
const RESERVE = { food: 20, gold: 10 };   // запас, который не трогаем при найме
const GARRISON_R = 120;           // отряды в этом радиусе от столицы или города — гарнизон
const RETREAT_HP = 0.25;          // отступаем, если осталось не больше 25% HP
const SUPPORT_R = 160;            // «поддержка рядом»: свой отряд в этом радиусе
// состав армии ботов: веса типов (пехота + щитоносцы + лучники/арбалетчики + копейщики + конница)
const ARMY_MIX = { infantry: 3, shieldbearer: 2, spearman: 2, archer: 2, crossbowman: 1, cavalry: 1 };

const idleFree = (W, owner) => W.squads.filter(s => s.owner === owner && !s.path && !s.fight && !s.guard && s.hp > 0);
const roleOf = (dip, owner) => (dip ? dip.role[owner] : null);
const nearOwnHold = (s, holds, owner) => holds.some(h => h.owner === owner && Math.hypot(s.x - h.x, s.y - h.y) < GARRISON_R);
// армия для похода и подготовки: свободные отряды, кроме тех, что держат гарнизон
const freeArmy = (W, owner, holds) => idleFree(W, owner).filter(s => !nearOwnHold(s, holds, owner));

// бюджет: не нанимаем, если еда или золото уходят в минус или запас упадёт ниже резерва
function budgetOk(econ, cost) {
  const inc = dailyIncome(econ);
  if (inc.food < 0 || inc.gold < 0) return false;
  return Object.entries(cost).every(([r, v]) => econ.res[r] - v >= (RESERVE[r] ?? 0));
}

// ремонт: до двух построек в день, с шансом 50%, за 16% базовой стоимости
function botRepair(econs, owner, rand) {
  const me = econs[owner];
  let n = 0;
  for (const b of me.buildings) {
    if (n >= 2) break;
    if (!b.ruined && (b.hp ?? maxHpFor(me, b)) >= maxHpFor(me, b)) continue;
    if (rand() < 0.5 && quickRepair(me, b).ok) n++;
  }
}

// улучшение ключевых построек до Ур. 2–3: раз в день с шансом 50%, только если баланс еды и золота не в минусе
const UPGRADE_KINDS = ['farm', 'market', 'forge', 'barracks'];
function botUpgrade(econs, owner, rand) {
  const me = econs[owner];
  if (rand() > 0.5) return;
  const inc = dailyIncome(me);
  if (inc.food < 0 || inc.gold < 0) return;
  const list = me.buildings.filter(b => UPGRADE_KINDS.includes(b.kind) && !b.ruined && !b.upg).sort((a, b) => a.lv - b.lv);
  for (const b of list) {
    const chk = canUpgrade(me, b);
    if (!chk.ok) continue;
    if (budgetOk(me, chk.cost)) upgrade(me, b);
    return;
  }
}

// приграничный форт: клетка своей земли, у которой соседняя провинция чужая; строитель строит охотнее
function botFort(map, st, econs, W, owner, rand, day, dip) {
  const me = econs[owner];
  const r = roleOf(dip, owner);
  const mult = (r === 'builder' ? 2.5 : r === 'trader' ? 0.5 : 1) * (dip ? 1 + dip.threat[owner] / 50 : 1);
  if (day < FORT_FROM_DAY || rand() > FORT_CHANCE * mult) return;
  if (me.buildings.filter(b => b.kind === 'fort' && !b.ruined).length >= FORTS_MAX) return;
  const G = Math.round(Math.sqrt(st.provinces.length)), cand = [];
  st.provinces.forEach((p, idx) => {
    if (st.owner[idx] !== owner) return;
    const border = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => {
      const i = p.i + di, j = p.j + dj;
      return i >= 0 && j >= 0 && i < G && j < G && st.owner[j * G + i] !== owner;
    });
    if (border) cand.push(p);
  });
  for (let k = cand.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [cand[k], cand[j]] = [cand[j], cand[k]]; }
  for (const p of cand.slice(0, 6)) {
    const r2 = placeFort(map, st, econs, W, owner, 'fort', p.cx, p.cy);
    if (r2 && r2.ok) return;
  }
}

// найм по составу: берём тип, которого не хватает относительно доли в миксе; тараны — при казарме 3 уровня
function botHire(map, econs, W, owner, rand) {
  const me = econs[owner];
  if (barracksLevel(me) < 1 || rand() > 0.7) return;
  const mine = W.squads.filter(s => s.owner === owner && s.hp > 0);
  const have = {};
  for (const s of mine) have[s.type] = (have[s.type] || 0) + 1;
  const total = mine.length + 1;
  const sumW = Object.values(ARMY_MIX).reduce((a, b) => a + b, 0);
  const ram = barracksLevel(me) >= 3 ? RAM_SHARE : 0;
  let best = null, worst = -Infinity;
  const consider = (t, share) => {
    if (!hireCheck(map, econs, W, owner, t).ok || !budgetOk(me, TROOPS[t].cost)) return;
    const deficit = share * total - (have[t] || 0);
    if (deficit > worst) { worst = deficit; best = t; }
  };
  for (const [t, w] of Object.entries(ARMY_MIX)) consider(t, (w / sumW) * (1 - ram));
  if (ram) consider('battering_ram', ram);
  if (best) hireSquad(map, econs, W, owner, best);
}

// гарнизон: свободные отряды встают в столицу и города; нужно 2 до EARLY_DAYS, потом 3; строителю +2
function botGarrison(map, econs, W, owner, holds, day, dip) {
  const need = (day < EARLY_DAYS ? 2 : 3) + (roleOf(dip, owner) === 'builder' ? 2 : 0);
  const free = idleFree(W, owner);
  for (const h of holds) {
    if (h.owner !== owner || !free.length) continue;
    const here = W.squads.filter(s => s.owner === owner && s.hp > 0 && Math.hypot(s.x - h.x, s.y - h.y) < GARRISON_R).length;
    if (here >= need) continue;
    let k = 0;
    free.forEach((s, i) => { if (Math.hypot(s.x - h.x, s.y - h.y) < Math.hypot(free[k].x - h.x, free[k].y - h.y)) k = i; });
    const [s] = free.splice(k, 1);
    orderMove(map, W, [s], h.x, h.y);
  }
}

// подготовка войны: свободная армия стягивается к точке на 70% пути от своей столицы к цели
function botRally(map, st, econs, W, owner, dip, holds) {
  const p = dip && dip.prep.find(q => q.from === owner);
  if (!p) return false;
  const own = holds.find(h => h.owner === owner && h.isCap), tgt = st.countries[p.to];
  if (!own || !tgt) return true;
  const rx = own.x + (tgt.x - own.x) * 0.7, ry = own.y + (tgt.y - own.y) * 0.7;
  const group = freeArmy(W, owner, holds).filter(s => Math.hypot(s.x - rx, s.y - ry) > 60);
  if (group.length) orderMove(map, W, group, rx, ry);
  return true;
}

export function botCampaign(map, st, econs, W, owner, rand, day, dip) {
  const me = econs[owner];
  if (!me || me.out) return;
  const hostile = W.hostile || ((a, b) => a !== b);
  const r = roleOf(dip, owner);
  botRepair(econs, owner, rand);
  botUpgrade(econs, owner, rand);
  botFort(map, st, econs, W, owner, rand, day, dip);
  botHire(map, econs, W, owner, rand);
  const holds = holdsOf(econs, W);

  // 1. защита: враг подошёл к своей столице или городу — свободные отряды идут к воротам
  for (const h of holds) {
    if (h.owner !== owner) continue;
    const threat = W.squads.some(s => s.hp > 0 && hostile(s.owner, owner) && Math.hypot(s.x - h.x, s.y - h.y) < ALARM_R + 60);
    if (!threat) continue;
    const [tx, ty] = h.obj.gateHp > 0 ? gateOut(h) : [h.x, h.y];
    const group = idleFree(W, owner).filter(s => Math.hypot(s.x - h.x, s.y - h.y) < 560);
    if (group.length) orderMove(map, W, group, tx, ty);
  }

  // 2. гарнизоны и подготовка войны (до похода)
  botGarrison(map, econs, W, owner, holds, day, dip);
  if (botRally(map, st, econs, W, owner, dip, holds)) return;

  // 3. поход: ударная группа из 3+ свободных отрядов, только если её сила не меньше защиты цели
  const mult = ROLE_CAMPAIGN[r] ?? 1;
  if (mult === 0 || day < CAMPAIGN_FROM_DAY || rand() > campaignChance(day) * mult) return;
  const army = freeArmy(W, owner, holds);
  if (army.length < ARMY_MIN) return;
  if (!army.some(s => s.type === 'battering_ram') && barracksLevel(me) >= 3 && hireCheck(map, econs, W, owner, 'battering_ram').ok && budgetOk(me, TROOPS.battering_ram.cost)) {
    hireSquad(map, econs, W, owner, 'battering_ram');        // таран строим и ждём его, поход откладываем
    return;
  }
  army.sort((a, b) => (b.type === 'battering_ram') - (a.type === 'battering_ram'));
  const group = army.slice(0, armyMaxOf(day));
  const power = group.reduce((a, s) => a + s.hp, 0), ram = group.some(s => s.type === 'battering_ram');
  const ctx = { econs, W };
  // сила: отряд должен превосходить защиту цели (стены, гарнизон, город, форт); столицу — только с тараном
  const fit = (id, isCap) => power >= defensePower(ctx, id) && (!isCap || ram);
  const ax = group.reduce((a, s) => a + s.x, 0) / group.length, ay = group.reduce((a, s) => a + s.y, 0) / group.length;
  let best = null, bd = Infinity;
  const consider = (x, y) => { const d = Math.hypot(x - ax, y - ay); if (d < bd) { bd = d; best = [x, y]; } };
  for (const h of holds) {                                   // чужие столицы и города
    if (h.owner === owner || !hostile(owner, h.owner) || !fit(h.owner, h.isCap)) continue;
    if (r === 'opportunist' && warsOf(dip, h.owner).length === 0) continue;   // ждёт, пока соседи истощат друг друга
    consider(...(h.obj.gateHp > 0 ? gateOut(h) : [h.x, h.y]));
  }
  for (const e of econs) {                                   // чужие форты
    if (e.id === owner || e.out || !hostile(owner, e.id) || !fit(e.id, false)) continue;
    if (r === 'opportunist' && warsOf(dip, e.id).length === 0) continue;
    for (const b of e.buildings) if (b.kind === 'fort' && !b.ruined) consider(b.x, b.y);
  }
  if (best) orderMove(map, W, group, best[0], best[1]);
}

// отступление: отряд бота с HP ≤ 25% в бою и без своих рядом уходит к ближайшему своему форту или городу
export function botRetreat(map, st, econs, W, dt) {
  W.retreatT = (W.retreatT || 0) + dt;
  if (W.retreatT < 1) return;                                 // проверка раз в секунду игрового времени
  W.retreatT = 0;
  let holds = null;
  for (const s of W.squads) {
    if (s.owner <= 0 || s.hp <= 0) continue;
    if (s.retreat && !s.path) { s.retreat = false; continue; } // дошёл — снова обычный отряд
    if (s.retreat || !s.fight || s.hp > RETREAT_HP * s.maxHp) continue;
    if (W.squads.some(q => q !== s && q.owner === s.owner && q.hp > 0 && Math.hypot(q.x - s.x, q.y - s.y) < SUPPORT_R)) continue;
    holds = holds || holdsOf(econs, W);
    let best = null, bd = Infinity;
    const consider = (x, y) => { const d = Math.hypot(x - s.x, y - s.y); if (d < bd) { bd = d; best = [x, y]; } };
    for (const h of holds) if (h.owner === s.owner) consider(h.x, h.y);
    for (const b of econs[s.owner].buildings) if (b.kind === 'fort' && !b.ruined) consider(b.x, b.y);
    if (!best) continue;
    orderMove(map, W, [s], best[0], best[1]);
    s.retreat = true;
  }
}

// тактика ботов: строй по составу врага рядом, раз в секунду игрового времени
let tacT = 0;
const FRONT_T = new Set(['infantry', 'shieldbearer', 'spearman']);      // авангард
const RANGED_T = new Set(['archer', 'crossbowman']);                     // вторая линия: огонь
// ближайшее укрытие своей страны: форт, стены, столица
function nearestShelter(W, holds, s) {
  let best = null, bd = Infinity;
  for (const h of holds) { if (h.owner !== s.owner) continue; const d = Math.hypot(h.x - s.x, h.y - s.y); if (d < bd) { bd = d; best = [h.x, h.y]; } }
  if (best) return best;
  const c = W.caps && W.caps[s.owner];
  return c ? [c.x, c.y] : null;
}
// тактика ботов раз в секунду игрового времени: эшелоны, фланги конницы, отход стрелков и раненых под защиту
export function botTactics(map, econs, W, dt) {
  tacT += dt;
  if (tacT < 1) return;
  tacT = 0;
  const holds = holdsOf(econs, W);
  for (const s of W.squads) {
    if (s.owner <= 0 || s.hp <= 0 || s.panic || s.retreat) continue;
    initTactics(s);
    s.formLock = Math.max(0, s.formLock - 1);
    let n = 0, ranged = 0, cav = 0, near = null, nd = 360;
    for (const e of W.squads) {
      if (e === s || e.hp <= 0) continue;
      const foe = W.hostile ? W.hostile(s.owner, e.owner) : e.owner !== s.owner;
      if (!foe) continue;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < nd) { nd = d; near = e; }
      if (d > 220) continue;
      n++;
      if (SHOOTERS.has(e.type)) ranged++;
      if (e.type === 'cavalry') cav++;
    }
    // раненый под ударом: к укрытию (форт, стены или столица)
    if (near && nd < 110 && s.hp / s.maxHp < 0.35 && !s.path) {
      const sh = nearestShelter(W, holds, s);
      if (sh) { orderMove(map, W, [s], sh[0], sh[1]); continue; }
    }
    let want = 'line';
    if (n) {
      if (cav / n >= 0.35 || ranged / n >= 0.4) want = 'square';          // обстрел или конница врага: каре
      else if (s.type === 'cavalry' && s.fight) want = 'wedge';          // своя конница в атаке: клин
    }
    if (FRONT_T.has(s.type) && near && nd < 220 && (cav > 0 || ranged > 0)) want = 'square';   // авангард прикрывает стрелков
    if (RANGED_T.has(s.type) && near && nd > 1) {
      const ux = (s.x - near.x) / nd, uy = (s.y - near.y) / nd;
      if (nd < 110) { orderMove(map, W, [s], s.x + ux * 170, s.y + uy * 170); want = 'line'; }                 // пехота врага вплотную: назад
      else if (nd > 260 && !s.path && !s.fight) orderMove(map, W, [s], near.x + ux * 200, near.y + uy * 200);   // вторая линия на 160–220 px
    }
    if (s.type === 'cavalry' && near && RANGED_T.has(near.type) && !s.fight && !s.path && nd > 60) {
      // фланг: обход стрелков сбоку на 130 px относительно их взгляда
      const fx = Math.cos(near.face), fy = Math.sin(near.face), vx = s.x - near.x, vy = s.y - near.y;
      const sg = fx * vy - fy * vx >= 0 ? 1 : -1;
      orderMove(map, W, [s], near.x - fy * sg * 130, near.y + fx * sg * 130);
      want = 'wedge';
    }
    if (want !== s.formation && s.formLock <= 0) { s.formation = want; s.formChange = 2; s.formLock = 4; }
  }
}

// налоги ботов по балансу: золото в минусе — высокие налоги; золото в запасе, а людей мало — низкие (рост населения)
export function botFinance(econs, owner) {
  const me = econs[owner];
  if (!me || me.out) return;
  const inc = dailyIncome(me);
  if (inc.gold < 0) me.tax = 'high';
  else if (inc.gold > 20 && me.res.manpower < maxManpower(me) * 0.5) me.tax = 'low';
  else me.tax = 'mid';
}
