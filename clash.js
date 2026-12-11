// Жёсткие коллизии стен, башен и построек (1 px = 1 м). Без импортов из игровой логики, чтобы не было циклов.
import { M } from './proportions.js?v=440';
import { SpatialGrid } from './spatial.js?v=440';

export const CIVIL_R = 13;                 // радиус ферм, рынков, кузниц, лесопилок, казарм (сторона до 42 м)
export const TOWER_R = 21;           // радиус башни (34 м)
export const CITY_R = 115;                  // радиус города
export const CAP_R = 190;                   // радиус столицы
export const WALL_HALF = M.WALL_W / 2;     // полуширина стены
export const ROAD_HALF = M.ROAD_MAIN / 2;     // полуширина главного тракта: 6 px
export const PATH_HALF = M.ROAD_VILLAGE / 2;  // полуширина тропинки и деревенской улочки: 3 px
export const ROAD_GAP = 4;                  // зазор между зданием и дорогой
export const CLEAR = 2;                    // зазор до стены и башни

// расстояние от точки до отрезка
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Здание радиуса r (центр x,y) не должно быть ближе r + полуширина стены + CLEAR к любой стене.
// Возвращает текст причины или null. Башни учитываются по радиусу.
export function civilWallClash(econs, x, y, r = CIVIL_R) {
  for (const e of econs) for (const w of e.walls || []) {
    if (segDist(x, y, w.ax, w.ay, w.bx, w.by) < r + WALL_HALF + CLEAR) return 'Здесь стена или башня: здание не встанет';
  }
  for (const e of econs) for (const b of e.buildings) {
    if (b.kind === 'fort' && b.hp > 0 && Math.hypot(b.x - x, b.y - y) < r + TOWER_R + CLEAR) return 'Рядом башня: здание не встанет';
  }
  return null;
}

// Башня (центр x,y) не задевает здания, города, столицу и стены, кроме своих концов (exclude: id башен)
export function towerClash(econs, caps, x, y, exclude = []) {
  for (const e of econs) for (const w of e.walls || []) {
    if (segDist(x, y, w.ax, w.ay, w.bx, w.by) < TOWER_R + WALL_HALF + CLEAR) return 'Башня задевает стену';
  }
  for (const c of caps || []) if (c && Math.hypot(c.x - x, c.y - y) < TOWER_R + CAP_R + CLEAR) return 'Башня задевает столицу';
  for (const e of econs) {
    for (const c of e.cities) if (Math.hypot(c.x - x, c.y - y) < TOWER_R + CITY_R + CLEAR) return 'Башня задевает город';
    for (const b of e.buildings) {
      if (exclude.includes(b.id)) continue;
      const r = b.kind === 'fort' ? TOWER_R : CIVIL_R;
      if (Math.hypot(b.x - x, b.y - y) < TOWER_R + r + CLEAR) return 'Башня задевает здание';
    }
  }
  return null;
}

// Стена a–b не задевает здания, башни (кроме своих концов), города и столицу
export function wallBuildingClash(econs, caps, a, b) {
  const ends = [a.id, b.id].filter(v => v != null);
  for (const c of caps || []) if (c && segDist(c.x, c.y, a.x, a.y, b.x, b.y) < CAP_R + WALL_HALF + CLEAR) return 'Стена задевает столицу';
  for (const e of econs) {
    for (const c of e.cities) if (segDist(c.x, c.y, a.x, a.y, b.x, b.y) < CITY_R + WALL_HALF + CLEAR) return 'Стена задевает город';
    for (const bl of e.buildings) {
      if (ends.includes(bl.id) && bl.kind === 'fort') continue;
      const r = bl.kind === 'fort' ? TOWER_R : CIVIL_R;
      if (segDist(bl.x, bl.y, a.x, a.y, b.x, b.y) < r + WALL_HALF + CLEAR) return 'Стена задевает здание';
    }
  }
  return null;
}

// Здание радиуса r (центр x,y) не должно стоять на дороге: расстояние до отрезка меньше r + полуширина дороги + ROAD_GAP.
// list — дороги (pts, w — ширина полотна, bb — рамка); half — полуширина по умолчанию, если у дороги нет w.
export function onRoad(list, x, y, r, half) {
  for (const rd of list || []) {
    const pts = rd.pts;
    if (!pts || pts.length < 2) continue;
    const hw = rd.w ? rd.w / 2 : half, m = r + hw + ROAD_GAP;
    let b = rd.bb;
    if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of pts) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } rd.bb = b; }
    if (x < b[0] - m || y < b[1] - m || x > b[2] + m || y > b[3] + m) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1];
      if (segDist(x, y, p[0], p[1], q[0], q[1]) < m) return true;
    }
  }
  return false;
}


// ---------- живая контактная физика бойцов ----------
// Каждый боец — мягкое тело радиусом BODY_R. Сетка из spatial.js даёт соседей без перебора всех пар;
// тела расталкивают друг друга скоростью (separationVx, separationVy), останавливаются на дистанции оружия,
// поворачиваются лицом к противнику, делают выпад (lunge 1 -> 0 за LUNGE_T) и получают отбрасывание (knockbackVx, knockbackVy).
export const BODY_R = 6.5;                       // радиус корпуса бойца, px
export const LUNGE_T = 0.18;                     // затухание выпада, с
export const HIT_FLASH = 0.12;                   // вспышка получения урона, с
const SEP_SPEED = 70;                            // скорость расталкивания, px/с
const OFF_MAX = 16;                              // насколько боец может уйти от своего места в строю
const FOE_R = 40;                                // радиус поиска противника
export const ATTACK_RANGE = { spearman: 17, pikeman: 17, cavalry: 15, shieldbearer: 10, infantry: 12, scout: 11 };
export const attackRange = type => ATTACK_RANGE[type] || 12;
const SHIELDED = new Set(['infantry', 'shieldbearer', 'spearman']);
export const hasShield = type => SHIELDED.has(type);

export function createBodyField(worldW, worldH) {
  return { grid: new SpatialGrid(worldW, worldH, 32, 1024), buf: [], events: [] };
}

// запуск выпада: боец смотрит на цель и подаётся вперёд на 3.5–4.5 px
export function triggerLunge(b, angle) {
  b.lunge = 1; b.lungeLen = 3.5 + Math.random();
  if (angle != null) b.face = angle;
}

// Шаг тел. Тело: { x, y (место в строю), ox, oy (смещение), owner, type, melee, engage, lunge, hitFlash, kx, ky, atkCd, pendLunge, ... }.
// Возвращает массив событий ударов { type: 'hit' | 'block', x, y, ux, uy } (массив переиспользуется).
export function stepBodies(field, bodies, dt) {
  const grid = field.grid, buf = field.buf, ev = field.events;
  ev.length = 0;
  grid.clear();
  for (const b of bodies) {
    b.ox = b.ox || 0; b.oy = b.oy || 0; b.kx = b.kx || 0; b.ky = b.ky || 0; b.lunge = b.lunge || 0; b.hitFlash = b.hitFlash || 0; b.atkCd = b.atkCd || 0;
    grid.insert(b, b.x + b.ox, b.y + b.oy);
  }
  const R2 = BODY_R * 2;
  for (const b of bodies) {
    b.ox = b.ox || 0; b.oy = b.oy || 0; b.kx = b.kx || 0; b.ky = b.ky || 0; b.lunge = b.lunge || 0; b.hitFlash = b.hitFlash || 0; b.atkCd = b.atkCd || 0;
    const bx = b.x + b.ox, by = b.y + b.oy;
    const n = grid.query(bx - FOE_R, by - FOE_R, bx + FOE_R, by + FOE_R, buf);
    let sx = 0, sy = 0, foe = null, fd = Infinity;
    for (let i = 0; i < n; i++) {
      const o = buf[i];
      if (o === b) continue;
      const dx = bx - (o.x + o.ox), dy = by - (o.y + o.oy), d = Math.hypot(dx, dy) || 0.001;
      const enemy = o.owner !== b.owner;
      if (d < R2) {                                                // мягкое выталкивание: чем глубже вошли, тем сильнее
        const push = (R2 - d) / R2 * (enemy ? 1.4 : 1);
        sx += dx / d * push; sy += dy / d * push;
      }
      if (enemy && d < fd) { fd = d; foe = o; }
    }
    b.separationVx = sx * SEP_SPEED; b.separationVy = sy * SEP_SPEED;
    let vx = b.separationVx + b.kx, vy = b.separationVy + b.ky;
    b.foe = b.engage ? foe : null;
    if (b.foe && b.melee) {                                         // держим дистанцию оружия и смотрим на врага
      const fx = b.foe.x + b.foe.ox - bx, fy = b.foe.y + b.foe.oy - by, ux = fx / fd, uy = fy / fd, rg = attackRange(b.type);
      b.faceWant = Math.atan2(fy, fx);
      if (fd > rg) { vx += ux * 34; vy += uy * 34; }                 // подойти на длину оружия
      else if (fd < rg * 0.8) { vx -= ux * 34; vy -= uy * 34; }     // слишком близко: отступить
      b.atkCd -= dt;
      if (b.pendLunge > 0) { b.pendLunge -= dt; if (b.pendLunge <= 0) triggerLunge(b, b.faceWant); }
      if (b.atkCd <= 0 && fd <= rg * 1.3) {
        b.atkCd = 0.65 + Math.random() * 0.45;
        triggerLunge(b, b.faceWant);
        const blocked = hasShield(b.foe.type) && Math.random() < 0.35;     // щит: глухой отскок и искры
        const kb = blocked ? 14 : 42;
        b.foe.kx += ux * kb; b.foe.ky += uy * kb;
        if (!blocked) b.foe.hitFlash = HIT_FLASH;
        ev.push({ type: blocked ? 'block' : 'hit', x: b.foe.x + b.foe.ox - ux * 3, y: b.foe.y + b.foe.oy - uy * 3, ux, uy });
      }
    } else {
      b.faceWant = null;
      if (b.pendLunge > 0) { b.pendLunge -= dt; if (b.pendLunge <= 0) triggerLunge(b, b.swingAng); }   // штурм: выпад в сторону ворот
      b.atkCd = Math.max(0, b.atkCd - dt);
      const home = Math.min(1, dt * 1.6);                           // вне схватки возвращаемся на своё место в строю
      b.ox -= b.ox * home; b.oy -= b.oy * home;
    }
    b.ox += vx * dt; b.oy += vy * dt;
    const od = Math.hypot(b.ox, b.oy);
    if (od > OFF_MAX) { b.ox *= OFF_MAX / od; b.oy *= OFF_MAX / od; }
    const decay = Math.exp(-dt * 10);                              // отбрасывание быстро затухает
    b.kx *= decay; b.ky *= decay;
    b.lunge = Math.max(0, b.lunge - dt / LUNGE_T);
    b.hitFlash = Math.max(0, b.hitFlash - dt);
  }
  return ev;
}

// смещение корпуса и оружия при выпаде вдоль взгляда
export function lungeOffset(b) {
  const L = (b.lunge || 0) * (b.lungeLen || 4);
  return [Math.cos(b.face) * L, Math.sin(b.face) * L];
}
