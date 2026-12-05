// Живая вода поверх запечённых чанков (холст fx): редкие блики плывут по течению, на берегах озёр и моря
// дышат штрихи прибоя; при сильном приближении видимые гальки, камни и осока повторяются чётко, векторами.
import { densify, drawBankItem } from './water.js';

const BANK_ZOOM = 3;       // с этого масштаба берег дорисовывается векторами
const FLOW_ZOOM = 0.7;     // ниже блики не видны и не считаются
const GAP = 46;            // среднее расстояние между бликами на реке, px мира
const CELL = 64;

const frac = v => v - Math.floor(v);
const hash = n => frac(Math.sin(n * 127.1) * 43758.5453);

export function createWaterFx(map) {
  const rivers = map.water.rivers.map(rv => {
    const R = densify(rv.pts, rv.w), len = [0];
    for (let i = 1; i < R.c.length; i++) len.push(len[i - 1] + Math.hypot(R.c[i][0] - R.c[i - 1][0], R.c[i][1] - R.c[i - 1][1]));
    return { ...R, len, total: len[len.length - 1], bb: rv.bb };
  });
  // точки прибоя: берега озёр и морская кромка (по сетке расстояний), с направлением вдоль берега
  const shore = [];
  for (const l of map.water.lakes) for (let i = 0; i < l.pts.length; i += 3) {
    const p = l.pts[i], q = l.pts[(i + 1) % l.pts.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    shore.push({ x: p[0] + (l.cx - p[0]) * 0.06, y: p[1] + (l.cy - p[1]) * 0.06, a, h: hash(shore.length + 1) });
  }
  const land = map.land, S = 13;
  for (let y = 0; y < 2048; y += S) for (let x = 0; x < 2048; x += S) {
    const d = land.dist(x, y);
    if (d < -S / 2 || d > S) continue;
    const gx = land.dist(x + 4, y) - land.dist(x - 4, y), gy = land.dist(x, y + 4) - land.dist(x, y - 4), g = Math.hypot(gx, gy) || 1;
    const h = hash(shore.length + 1), off = 3 + h * 5 - d;
    shore.push({ x: x + gx / g * off, y: y + gy / g * off, a: Math.atan2(gy, gx) + Math.PI / 2, h });
  }
  const buckets = new Map();
  let version = -1;
  const rebuild = () => {
    buckets.clear();
    for (const b of map.bank) {
      const k = Math.floor(b.y / CELL) * 1000 + Math.floor(b.x / CELL);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(b);
    }
    version = map.bankVersion;
  };
  const stats = { glints: 0, bank: 0 };

  function draw(ctx, cam, dpr, t) {
    stats.glints = stats.bank = 0;
    if (cam.scale < FLOW_ZOOM) return;
    const hw = cam.viewW / 2 / cam.scale + 12, hh = cam.viewH / 2 / cam.scale + 12;
    const x0 = cam.x - hw, y0 = cam.y - hh, x1 = cam.x + hw, y1 = cam.y + hh;
    const seen = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
    ctx.save();
    const k = cam.scale * dpr;
    ctx.setTransform(k, 0, 0, k, (cam.viewW / 2 - cam.x * cam.scale) * dpr, (cam.viewH / 2 - cam.y * cam.scale) * dpr);
    if (cam.scale >= BANK_ZOOM) {
      if (version !== map.bankVersion) rebuild();
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        for (const b of buckets.get(j * 1000 + i) || []) if (seen(b.x, b.y)) { drawBankItem(ctx, b); stats.bank++; }
      }
    }
    // три ступени яркости — три вызова stroke на кадр
    const paths = [new Path2D(), new Path2D(), new Path2D()];
    const bucket = a => paths[Math.min(2, Math.floor(a * 3))];
    rivers.forEach((r, n) => {
      if (r.bb[2] < x0 || r.bb[0] > x1 || r.bb[3] < y0 || r.bb[1] > y1) return;
      const count = Math.floor(r.total / GAP);
      for (let g = 0; g < count; g++) {
        const h = hash(n * 311 + g + 1), s = (g * GAP + h * 20 + t * (7 + h * 4)) % r.total;
        let lo = 0, hi = r.len.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (r.len[m] < s) lo = m + 1; else hi = m; }
        if (!seen(r.c[lo][0], r.c[lo][1])) continue;
        const alpha = Math.max(0, Math.sin(t * 1.4 + h * 20)) * Math.min(1, s / 30, (r.total - s) / 20);
        if (alpha < 0.08) continue;
        const path = bucket(alpha), side = (hash(g * 7 + n) - 0.5) * 1.1;
        for (let i = lo, step = 0; i < r.c.length && r.len[i] < s + 3.5 + h * 4; i++, step++) {
          const a = r.c[Math.max(0, i - 1)], b = r.c[Math.min(r.c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const x = r.c[i][0] - (b[1] - a[1]) / l * r.hw[i] * side, y = r.c[i][1] + (b[0] - a[0]) / l * r.hw[i] * side;
          if (step) path.lineTo(x, y); else path.moveTo(x, y);
        }
        stats.glints++;
      }
    });
    for (const p of shore) {
      if (p.h > 0.55 || !seen(p.x, p.y)) continue;
      const alpha = Math.max(0, Math.sin(t * 1.1 + p.h * 40));
      if (alpha < 0.15) continue;
      const path = bucket(alpha), L = 1.5 + p.h * 4, cx = Math.cos(p.a), cy = Math.sin(p.a), drift = Math.sin(t * 0.8 + p.h * 9) * 1.2;
      const x = p.x - cy * drift, y = p.y + cx * drift;
      path.moveTo(x - cx * L, y - cy * L); path.quadraticCurveTo(x + cy * 0.8, y - cx * 0.8, x + cx * L, y + cy * L);
      stats.glints++;
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.35, 0.9 / cam.scale);
    paths.forEach((p, i) => { ctx.strokeStyle = `rgba(190,228,232,${0.14 + i * 0.13})`; ctx.stroke(p); });
    ctx.restore();
  }
  return { draw, stats };
}
