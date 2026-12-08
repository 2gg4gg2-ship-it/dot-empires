// Подъездная тропа от здания к ближайшему отрезку дороги (или к соседнему зданию в 80 px).
// Не трогает roads.js: рисуется через drawBranch, а здесь только геометрия.
const SPUR_MAX = 260;      // до дороги не дальше
const BLD_NEAR = 80;       // соседнее здание, если ближе дороги
const SPUR_W = 5;          // ширина тропы
const START = 6;           // отступ от центра здания
const MOUNT_H = 0.72;      // горы: тропа не идёт выше этой высоты
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function planSpur(map, bx, by, others = []) {
  const T = map.T, roads = [...(map.terrain.roads || []), ...(map.terrain.paths || [])];
  let best = null;                                           // ближайшая точка на любом отрезке дороги
  for (const rd of roads) {
    for (let i = 0; i + 1 < rd.pts.length; i++) {
      const a = rd.pts[i], b = rd.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const t = clamp(((bx - a[0]) * dx + (by - a[1]) * dy) / l2, 0, 1);
      const px = a[0] + dx * t, py = a[1] + dy * t, d = Math.hypot(px - bx, py - by);
      if (d <= SPUR_MAX && (!best || d < best.d)) best = { x: px, y: py, d };
    }
  }
  let near = null, nd = BLD_NEAR;                             // соседнее здание ближе 80 px перебивает дорогу, если оно ближе неё
  for (const o of others) { const d = Math.hypot(o[0] - bx, o[1] - by); if (d < nd) { nd = d; near = o; } }
  let tx, ty;
  if (near && (!best || nd < best.d)) { tx = near[0]; ty = near[1]; }
  else if (best) { tx = best.x; ty = best.y; }
  else return null;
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
