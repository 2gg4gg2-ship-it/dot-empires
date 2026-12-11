// Жёсткие коллизии стен, башен и построек (1 px = 1 м). Без импортов из игровой логики, чтобы не было циклов.
import { M } from './proportions.js?v=350';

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
