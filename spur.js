// Подъездные тропы от здания (1 px = 1 м, ширина тропы 6 м — деревенская улочка).
// Первая тропа ведёт к ближайшей дороге/тропе (до 260 px) или к соседнему зданию (до 80 px).
// Если в радиусе 150 px есть другое здание или участок дороги под углом больше 70° к первой тропе,
// проводится вторая тропа с противоположной стороны: дорога проходит мимо здания сквозным проездом.
import { M } from './proportions.js?v=350';
const SPUR_MAX = 260;      // до дороги не дальше
const BLD_NEAR = 80;       // соседнее здание, если ближе дороги
const SPUR_W = M.ROAD_VILLAGE;
const START = 6;           // отступ от центра здания
const THRU_R = 150;        // радиус поиска второй точки сквозного проезда
const THRU_ANG = 70 * Math.PI / 180;
const MOUNT_H = 0.72;      // горы: тропа не идёт выше этой высоты
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// ближайшая точка на любом отрезке дороги в радиусе r (или null)
function nearestRoad(map, bx, by, r) {
  let best = null;
  for (const rd of [...(map.terrain.roads || []), ...(map.terrain.paths || [])]) {
    for (let i = 0; i + 1 < rd.pts.length; i++) {
      const a = rd.pts[i], b = rd.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const t = clamp(((bx - a[0]) * dx + (by - a[1]) * dy) / l2, 0, 1);
      const px = a[0] + dx * t, py = a[1] + dy * t, d = Math.hypot(px - bx, py - by);
      if (d <= r && (!best || d < best.d)) best = { x: px, y: py, d };
    }
  }
  return best;
}

// тропа от здания (bx,by) к точке (tx,ty) с лёгким изгибом; null, если по пути вода или горы
export function buildSpur(map, bx, by, tx, ty) {
  const T = map.T;
  const L = Math.hypot(tx - bx, ty - by) || 1, ux = (tx - bx) / L, uy = (ty - by) / L;
  const sx = bx + ux * START, sy = by + uy * START, ex = tx, ey = ty;
  const h = Math.abs(Math.sin(bx * 12.9898 + by * 78.233)) % 1;   // детерминированный изгиб ±8 px
  const bend = (h * 2 - 1) * 8;
  const cx = (sx + ex) / 2 - uy * bend, cy = (sy + ey) / 2 + ux * bend;
  const pts = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8, u = 1 - t;
    const x = u * u * sx + 2 * u * t * cx + t * t * ex, y = u * u * sy + 2 * u * t * cy + t * t * ey;
    if (T.dist(x, y) > -2 || T.heightAt(x, y) >= MOUNT_H) return null;   // вода или горы на пути
    pts.push([x, y]);
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { pts, at: [bx, by], w: SPUR_W, bridges: [], bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}

// одна тропа (совместимость): ближайшая дорога или соседнее здание
export function planSpur(map, bx, by, others = []) {
  const paths = planSpurs(map, bx, by, others);
  return paths[0] || null;
}

// до двух троп: первая — к дороге или соседу, вторая — сквозной проезд с противоположной стороны
export function planSpurs(map, bx, by, others = []) {
  let near = null, nd = BLD_NEAR;                              // соседнее здание ближе 80 px перебивает дорогу, если оно ближе неё
  for (const o of others) { const d = Math.hypot(o[0] - bx, o[1] - by); if (d < nd) { nd = d; near = o; } }
  const road = nearestRoad(map, bx, by, SPUR_MAX);
  let tx, ty;
  if (near && (!road || nd < road.d)) { tx = near[0]; ty = near[1]; }
  else if (road) { tx = road.x; ty = road.y; }
  else return [];
  const first = buildSpur(map, bx, by, tx, ty);
  if (!first) return [];
  const out = [first];
  // вторая точка: другое здание или участок дороги в 150 px, направление под углом больше 70° к первой тропе
  const fa = Math.atan2(ty - by, tx - bx);
  let best = null, bd = Infinity;
  const consider = (px, py) => {
    const d = Math.hypot(px - bx, py - by);
    if (d < 20 || d > THRU_R || d >= bd) return;
    if (Math.abs(wrap(Math.atan2(py - by, px - bx) - fa)) <= THRU_ANG) return;
    bd = d; best = [px, py];
  };
  for (const o of others) consider(o[0], o[1]);
  for (const rd of [...(map.terrain.roads || []), ...(map.terrain.paths || [])]) for (const p of rd.pts) consider(p[0], p[1]);
  if (best) {
    const second = buildSpur(map, bx, by, best[0], best[1]);
    if (second) out.push(second);
  }
  return out;
}
