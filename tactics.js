// Тактика боя: строи, натиск, фланги и тыл, контр-пики, боевой дух, лес и брод, белые флаги паники.
// Без импортов из world.js (нет циклов): world.js и ai.js вызывают эти функции сами.
import { SHOOTERS, strikeWeather } from './weather.js?v=450';

export const FORMS = {
  line:   { name: 'Шеренга', dps: 1.1, speed: 1,   hint: 'фронт: больше бойцов в бою' },
  wedge:  { name: 'Клин',    dps: 1,   speed: 1,   hint: 'натиск +25% в первые секунды' },
  square: { name: 'Каре',    dps: 0.9, speed: 0.7, hint: 'защита +40% от стрел и конницы, без штрафа флангов' },
};
export const FORM_KEYS = ['line', 'wedge', 'square'];
// свободный боец (режим «По одному») или управляемая группа: отряд в группе, пока scattered ложно
export const isFree = s => !!s.scattered;
export const isManaged = s => !s.scattered;
export const CHARGE_T = 4;          // секунд натиска после начала столкновения
export const PANIC_AT = 15;         // дух не выше этого: паническое бегство
export const PANIC_END = 40;        // дух не ниже этого: снова в строю
const RANGED_LIGHT = new Set(['archer', 'crossbowman']);
const SIDE_MULT = [1, 1.45, 1.85];  // фронт, фланг, тыл

export const angDiff = (a, b) => { const d = Math.abs(a - b) % (Math.PI * 2); return d > Math.PI ? Math.PI * 2 - d : d; };

// сторона удара от фасинга цели: 0 — фронт (<60°), 1 — фланг (60°–135°), 2 — тыл (>135°)
export function sideOf(bearingFromTarget, tgtFace) {
  const d = angDiff(bearingFromTarget, tgtFace);
  return d < Math.PI / 3 ? 0 : d <= 3 * Math.PI / 4 ? 1 : 2;
}

// поля тактики по умолчанию (отряды, созданные вне hireSquad, например гарнизоны осады)
export function initTactics(s) {
  if (s.morale === undefined) s.morale = 100;
  if (!s.formation) s.formation = 'line';
  if (s.panic === undefined) s.panic = false;
  if (s.chargeT === undefined) s.chargeT = 0;
  if (s.formChange === undefined) s.formChange = 0;
  if (s.bannerDown === undefined) s.bannerDown = false;
  if (s.pendMor === undefined) s.pendMor = 0;
  if (!s.terr) s.terr = { forest: false, ford: false };
  if (s.terrT === undefined) s.terrT = 0;
  if (s.formLock === undefined) s.formLock = 0;
  if (s.scattered === undefined) s.scattered = false;
}

// лес (густота по карте) и брод (река без моста)
export function terrainOf(map, x, y) {
  const q = map.nav.cellOf(x, y);
  return { forest: map.geo.forestAt(x, y) > 0.35, ford: !!map.nav.river[q] && !map.nav.road[q] };
}

// удар отряда s по цели t за шаг dt; base — базовый урон. Возвращает { dmg, drop }: урон и падение духа цели
export function strike(s, t, dt, base, wx, side) {
  const F = FORMS[s.formation] || FORMS.line;
  let m = F.dps;
  if (s.formChange > 0) m *= 0.7;                                          // перестроение: строй расстроен
  if (s.chargeT > 0) {                                                     // натиск в первые секунды
    if (s.formation === 'wedge') m *= 1.25;
    if (s.type === 'cavalry') m *= RANGED_LIGHT.has(t.type) ? 1.5 : 1.2;   // конница по лучникам +50%
  }
  if (s.type === 'spearman' && t.type === 'cavalry') { m *= 1.6; t.chargeT = 0; }   // копейщики: +60% и гасят натиск
  if (side === 0 && t.type === 'shieldbearer' && SHOOTERS.has(s.type)) m *= 0.4;   // щит спереди: −60% стрел и болтов
  if (t.formation === 'square' && (SHOOTERS.has(s.type) || s.type === 'cavalry')) m *= 0.6;   // каре: +40% защиты
  if (side > 0 && t.formation !== 'square') m *= SIDE_MULT[side];          // фланг и тыл; каре не боится флангов
  if (t.terr.forest && SHOOTERS.has(s.type)) m *= 0.7;                    // лес: +30% уклонения от стрел
  if (t.terr.ford) m *= 1.25;                                             // брод: защита −25%
  m *= strikeWeather(wx.kind, s.type);                                    // дождь: лучники −35%
  m *= 0.6 + 0.4 * (s.morale / 100);                                      // боевой дух атакующего
  const dmg = base * m;
  const drop = dmg / t.maxHp * 75 + (side > 0 && t.formation !== 'square' ? 2 * side * dt : 0);
  return { dmg, drop };
}

// дух: восстановление вне боя (быстрее у своих городов и фортов) и в бегстве у своих
export function updateMorale(s, dt, hubNear) {
  if (s.hp <= 0) return;
  if (s.panic) s.morale += (hubNear ? 5 : 1) * dt;
  else if (!s.fight && !s.retreat) s.morale += (hubNear ? 3 : 1.2) * dt;
  s.morale = Math.max(0, Math.min(100, s.morale));
}

// белый флаг паники над отрядом и название строя под выбранным
export function drawTacticsFx(ctx, cam, dpr, W, sel, t) {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const s of W.squads) {
    if (s.hp <= 0) continue;
    const mine = s.owner === 0 && sel.has(s.id);
    if (!s.panic && !mine) continue;
    const sx = (s.x - cam.x) * cam.scale + cam.viewW / 2, sy = (s.y - cam.y) * cam.scale + cam.viewH / 2;
    if (sx < -80 || sy < -80 || sx > cam.viewW + 80 || sy > cam.viewH + 80) continue;
    if (s.panic) {
      const wv = Math.sin(t * 9 + s.id) * 2.5;
      ctx.beginPath(); ctx.moveTo(sx + 26, sy - 40); ctx.lineTo(sx + 26, sy - 74);
      ctx.lineWidth = 2; ctx.strokeStyle = '#2a1d10'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx + 26, sy - 74);
      ctx.quadraticCurveTo(sx + 36, sy - 77 + wv, sx + 46, sy - 71 + wv);
      ctx.lineTo(sx + 46, sy - 58 + wv * 0.6);
      ctx.quadraticCurveTo(sx + 36, sy - 62 + wv * 0.4, sx + 26, sy - 58);
      ctx.closePath(); ctx.fillStyle = '#f4efe0'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#1a1817'; ctx.stroke();
    }
    if (mine) {
      const txt = FORMS[s.formation].name + (s.panic ? ' · бегство' : '');
      ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(txt).width + 12;
      ctx.beginPath(); ctx.roundRect(sx - w / 2, sy + 44, w, 16, 8);
      ctx.fillStyle = 'rgba(20,26,20,.9)'; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#ffd45a'; ctx.stroke();
      ctx.fillStyle = '#fff3c4'; ctx.fillText(txt, sx, sy + 52.5);
    }
  }
  ctx.restore();
}
