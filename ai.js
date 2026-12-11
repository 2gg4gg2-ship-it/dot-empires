// ИИ-ботов: развитие (ремонт, приграничные форты), сбалансированная армия (таран перед походом),
// защита своих владений и ударные походы на вражеские ворота, форты и столицы.
// Вызывается раз в день из main.js после botDay. Гарнизон при тревоге ставит осада (siege.js).
import { orderMove, hireCheck, hireSquad } from './world.js';
import { holdsOf, gateOut, ALARM_R } from './siege.js';
import { placeFort } from './forts.js';
import { barracksLevel, quickRepair, maxHpFor } from './economy.js';

const CAMPAIGN_FROM_DAY = 6;      // первые походы — не раньше этого дня
const CAMPAIGN_CHANCE = 0.35;     // шанс похода в день, если армия готова
const ARMY_MIN = 3;               // ударная группа: минимум отрядов
const ARMY_MAX = 6;               // и максимум (тараны идут первыми)
const FORT_FROM_DAY = 10;         // приграничные форты — с этого дня
const FORT_CHANCE = 0.08;         // шанс ставить форт в день
const FORTS_MAX = 2;              // фортов на бота
const RAM_SHARE = 0.2;            // доля таранов в армии, когда открыта казарма 3 уровня
// состав армии ботов: веса типов (пехота + щитоносцы + лучники/арбалетчики + копейщики + конница)
const ARMY_MIX = { infantry: 3, shieldbearer: 2, spearman: 2, archer: 2, crossbowman: 1, cavalry: 1 };

const idleFree = (W, owner) => W.squads.filter(s => s.owner === owner && !s.path && !s.fight && !s.guard && s.hp > 0);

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

// приграничный форт: клетка своей земли, у которой соседняя провинция чужая
function botFort(map, st, econs, W, owner, rand, day) {
  const me = econs[owner];
  if (day < FORT_FROM_DAY || rand() > FORT_CHANCE) return;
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
    const r = placeFort(map, st, econs, W, owner, 'fort', p.cx, p.cy);
    if (r && r.ok) return;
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
    if (!hireCheck(map, econs, W, owner, t).ok) return;
    const deficit = share * total - (have[t] || 0);
    if (deficit > worst) { worst = deficit; best = t; }
  };
  for (const [t, w] of Object.entries(ARMY_MIX)) consider(t, (w / sumW) * (1 - ram));
  if (ram) consider('battering_ram', ram);
  if (best) hireSquad(map, econs, W, owner, best);
}

export function botCampaign(map, st, econs, W, owner, rand, day) {
  const me = econs[owner];
  if (!me || me.out) return;
  const hostile = W.hostile || ((a, b) => a !== b);
  botRepair(econs, owner, rand);
  botFort(map, st, econs, W, owner, rand, day);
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

  // 2. поход: ударная группа из 3+ свободных отрядов; без тарана не идём, если казарма его уже позволяет
  if (day < CAMPAIGN_FROM_DAY || rand() > CAMPAIGN_CHANCE) return;
  const army = idleFree(W, owner);
  if (army.length < ARMY_MIN) return;
  if (!army.some(s => s.type === 'battering_ram') && barracksLevel(me) >= 3 && hireCheck(map, econs, W, owner, 'battering_ram').ok) {
    hireSquad(map, econs, W, owner, 'battering_ram');        // таран строим и ждём его, поход откладываем
    return;
  }
  army.sort((a, b) => (b.type === 'battering_ram') - (a.type === 'battering_ram'));
  const ax = army.reduce((a, s) => a + s.x, 0) / army.length, ay = army.reduce((a, s) => a + s.y, 0) / army.length;
  let best = null, bd = Infinity;
  const consider = (x, y) => { const d = Math.hypot(x - ax, y - ay); if (d < bd) { bd = d; best = [x, y]; } };
  for (const h of holds) {                                   // чужие столицы и города
    if (h.owner === owner || !hostile(owner, h.owner)) continue;
    consider(...(h.obj.gateHp > 0 ? gateOut(h) : [h.x, h.y]));
  }
  for (const e of econs) {                                   // чужие форты
    if (e.id === owner || e.out || !hostile(owner, e.id)) continue;
    for (const b of e.buildings) if (b.kind === 'fort' && !b.ruined) consider(b.x, b.y);
  }
  if (best) orderMove(map, W, army.slice(0, ARMY_MAX), best[0], best[1]);
}
