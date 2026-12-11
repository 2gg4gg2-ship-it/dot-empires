// ИИ-ботов в осаде: защита своих столиц и городов и ударные походы на вражеские ворота, форты и столицы.
// Вызывается раз в день из main.js после botDay. Гарнизон при тревоге ставит сама осада (siege.js).
import { orderMove } from './world.js';
import { holdsOf, gateOut, ALARM_R } from './siege.js';

const CAMPAIGN_FROM_DAY = 6;      // первые походы — не раньше этого дня
const CAMPAIGN_CHANCE = 0.35;     // шанс похода в день, если армия готова
const ARMY_MIN = 3;               // отрядов в ударной группе минимум
const ARMY_MAX = 12;              // и максимум

const idleFree = (W, owner) => W.squads.filter(s => s.owner === owner && !s.path && !s.fight && !s.guard && s.hp > 0);

export function botCampaign(map, st, econs, W, owner, rand, day) {
  const me = econs[owner];
  if (!me || me.out) return;
  const hostile = W.hostile || ((a, b) => a !== b);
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

  // 2. нападение: группа из нескольких свободных отрядов раз в несколько дней идёт на ближайшую вражескую цель
  if (day < CAMPAIGN_FROM_DAY || rand() > CAMPAIGN_CHANCE) return;
  const army = idleFree(W, owner);
  if (army.length < ARMY_MIN) return;
  const ax = army.reduce((a, s) => a + s.x, 0) / army.length, ay = army.reduce((a, s) => a + s.y, 0) / army.length;
  let best = null, bd = Infinity;
  const consider = (x, y) => { const d = Math.hypot(x - ax, y - ay); if (d < bd) { bd = d; best = [x, y]; } };
  for (const h of holds) {                                   // чужие столицы и города
    if (h.owner === owner || !hostile(owner, h.owner)) continue;
    consider(...(h.obj.gateHp > 0 ? gateOut(h) : [h.x, h.y]));
  }
  for (const e of econs) {                                   // чужие форты
    if (e.id === owner || e.out || !hostile(owner, e.id)) continue;
    for (const b of e.buildings) if (b.kind === 'fort' && b.hp > 0) consider(b.x, b.y);
  }
  if (best) orderMove(map, W, army.slice(0, ARMY_MAX), best[0], best[1]);
}
