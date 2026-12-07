// Живая вода поверх запечённых плиток (холст fx). Рисуется при zoom >= 0.22; ниже ничего не считается.
//  — Прибой: вдоль всех берегов (линия sdf = 0 карты высот) идут 2–3 полупрозрачные пенные волны rgba(220,248,255,0.32);
//    они накатывают на песчаный пляж и растворяются. Фаза по берегу: Math.sin(time * 2.0 - dist * 0.25),
//    где dist — глубина волны от моря вглубь суши (в море < 0, на пляже > 0), поэтому гребни бегут к берегу.
//  — Реки: светло-бирюзовые штрихи и струи rgba(190,240,250,0.35) движутся по течению (от истока к устью), головка штриха ярче хвоста.
//  — Море и озёра: переливающиеся дуги ряби; прозрачность меняется по синусоиде от времени и координат.
//  — Вблизи (zoom >= 3) береговые гальки, камни и осока повторяются чётко, векторами.
import { densify, drawBankItem } from './water.js';

const BANK_ZOOM = 3;       // с этого масштаба берег дорисовывается векторами
export const WATER_ZOOM = 0.22;   // ниже блики не видны и не считаются
const GAP = 26;            // шаг штрихов вдоль реки
const CELL = 64;

const frac = v => v - Math.floor(v);
const hash = n => frac(Math.sin(n * 127.1) * 43758.5453);
const hash2 = (i, j, k) => frac(Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- береговая линия: изолиния sdf = 0 (marching squares) ----------
export function coastLines(T) {
  const { sdf, N, step } = T;
  const pts = new Map(), nb = new Map();
  const hor = (i, j) => (j * N + i) * 2, ver = (i, j) => (j * N + i) * 2 + 1;
  const point = id => {
    let p = pts.get(id);
    if (p) return p;
    const k = id >> 1, i = k % N, j = (k / N) | 0, h = !(id & 1), a = sdf[k], b = h ? sdf[k + 1] : sdf[k + N], t = a / (a - b);
    p = h ? [(i + t) * step, j * step] : [i * step, (j + t) * step];
    pts.set(id, p);
    return p;
  };
  const link = (a, b) => { if (!nb.has(a)) nb.set(a, []); if (!nb.has(b)) nb.set(b, []); nb.get(a).push(b); nb.get(b).push(a); };
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const k = j * N + i, a = sdf[k] > 0, b = sdf[k + 1] > 0, c = sdf[k + N + 1] > 0, d = sdf[k + N] > 0;
    if (a === b && b === c && c === d) continue;
    const e = [];
    if (a !== b) e.push(hor(i, j));
    if (b !== c) e.push(ver(i + 1, j));
    if (d !== c) e.push(hor(i, j + 1));
    if (a !== d) e.push(ver(i, j));
    if (e.length === 2) link(e[0], e[1]);
    else if (e.length === 4) { link(e[0], e[3]); link(e[1], e[2]); }
  }
  const seen = new Set(), out = [];
  const walkFrom = start => {
    const ids = [start];
    seen.add(start);
    for (let cur = start; ;) {
      const nx = nb.get(cur).find(q => !seen.has(q));
      if (nx === undefined) break;
      seen.add(nx); ids.push(nx); cur = nx;
    }
    return ids;
  };
  const chains = [];
  for (const [id, l] of nb) if (l.length === 1 && !seen.has(id)) chains.push(walkFrom(id));
  for (const [id] of nb) if (!seen.has(id)) chains.push(walkFrom(id));
  for (const ids of chains) {
    if (ids.length < 8) continue;
    let line = ids.map(point);
    for (let it = 0; it < 2; it++) {                                           // сглаживание Чайкина и прореживание ~10 ед.
      const s = [line[0]];
      for (let i = 0; i + 1 < line.length; i++) { const p = line[i], q = line[i + 1]; s.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]); }
      s.push(line[line.length - 1]); line = s;
    }
    const keep = [line[0]];
    for (const p of line) { const l = keep[keep.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 10) keep.push(p); }
    if (keep.length < 6) continue;
    const n = keep.length, xs = new Float32Array(n), ys = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    keep.forEach((p, i) => {
      xs[i] = p[0]; ys[i] = p[1];
      const gx = T.dist(p[0] + 6, p[1]) - T.dist(p[0] - 6, p[1]), gy = T.dist(p[0], p[1] + 6) - T.dist(p[0], p[1] - 6), l = Math.hypot(gx, gy) || 1;
      nx[i] = gx / l; ny[i] = gy / l;                                          // нормаль в сторону моря
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    });
    out.push({ n, xs, ys, nx, ny, bb: [x0 - 60, y0 - 60, x1 + 60, y1 + 60], id: out.length });
  }
  return out;
}

export function createWaterFx(map) {
  const T = map.T, lakes = map.water.lakes;
  const rivers = map.water.rivers.map(rv => {
    const R = densify(rv.pts, rv.w), len = [0];
    for (let i = 1; i < R.c.length; i++) len.push(len[i - 1] + Math.hypot(R.c[i][0] - R.c[i - 1][0], R.c[i][1] - R.c[i - 1][1]));
    return { ...R, len, total: len[len.length - 1], bb: rv.bb };
  });
  const coast = coastLines(T);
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
  const stats = { glints: 0, surf: 0, flow: 0, ripples: 0, bank: 0 };

  // три корзины прозрачности: на каждую один Path2D и один stroke
  const bucketSet = () => [new Path2D(), new Path2D(), new Path2D()];
  const pick = (set, a) => set[Math.min(2, Math.floor(a * 3))];
  const strokeSet = (ctx, set, rgb, base, lw) => set.forEach((p, i) => { ctx.strokeStyle = `rgba(${rgb},${(base * (0.4 + 0.3 * i)).toFixed(3)})`; ctx.lineWidth = lw; ctx.stroke(p); });

  function draw(ctx, cam, dpr, t) {
    stats.glints = stats.surf = stats.flow = stats.ripples = stats.bank = 0;
    if (cam.scale < WATER_ZOOM) return;
    const hw = cam.viewW / 2 / cam.scale + 24, hh = cam.viewH / 2 / cam.scale + 24;
    const x0 = cam.x - hw, y0 = cam.y - hh, x1 = cam.x + hw, y1 = cam.y + hh;
    const seen = (x, y) => x > x0 && x < x1 && y > y0 && y < y1;
    const px = 1 / cam.scale;                                                  // один экранный пиксель в единицах мира
    ctx.save();
    const k = cam.scale * dpr;
    ctx.setTransform(k, 0, 0, k, (cam.viewW / 2 - cam.x * cam.scale) * dpr, (cam.viewH / 2 - cam.y * cam.scale) * dpr);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // --- рябь и блики на открытой воде моря и озёр ---
    {
      const L = clamp(Math.ceil(Math.log2(Math.max(1, 30 * px / 36))), 0, 3), cw = 36 * (1 << L);      // клетка 36, 72, 144, 288: плотность на экране примерно постоянна
      const set = bucketSet(), glint = bucketSet();
      const i0 = Math.floor(x0 / cw), i1 = Math.floor(x1 / cw), j0 = Math.floor(y0 / cw), j1 = Math.floor(y1 / cw);
      let budget = 1100;
      for (let j = j0; j <= j1 && budget > 0; j++) for (let i = i0; i <= i1 && budget > 0; i++) {
        for (let q = 0; q < 2; q++) {
          const h = hash2(i, j, q + L * 5), x = (i + hash2(i, j, q + 11)) * cw, y = (j + hash2(i, j, q + 23)) * cw;
          if (h < 0.35 || !seen(x, y) || T.dist(x, y) < 30) continue;
          const a = Math.max(0, Math.sin(t * 1.3 + h * 40 + x * 0.011 + y * 0.017)) * (0.55 + 0.45 * Math.sin(t * 0.5 + x * 0.004 - y * 0.003));
          if (a < 0.12) continue;
          const len = (12 + h * 22) * (1 + L * 0.35), tilt = (h - 0.5) * 0.5, c = Math.cos(tilt), s = Math.sin(tilt), bow = len * 0.16;
          const path = pick(set, a);
          path.moveTo(x - c * len / 2, y - s * len / 2); path.quadraticCurveTo(x - s * bow, y - bow * c, x + c * len / 2, y + s * len / 2);
          if (h > 0.8) { const g = pick(glint, a); g.moveTo(x - len * 0.2, y + len * 0.22); g.lineTo(x + len * 0.12, y + len * 0.22); }
          budget--; stats.ripples++;
        }
      }
      for (const l of lakes) {
        if (l.cx + l.R < x0 || l.cx - l.R > x1 || l.cy + l.R < y0 || l.cy - l.R > y1) continue;
        const n = 8 + Math.floor(l.r * l.r / 700);
        for (let q = 0; q < n; q++) {
          const h = hash(l.cx * 0.13 + q * 3.7), a0 = hash(q * 7.7 + l.cy) * 6.283, d = Math.sqrt(hash(q * 5.3 + l.cx)) * 0.82;
          const x = l.cx + Math.cos(a0) * l.r * 1.12 * d, y = l.cy + Math.sin(a0) * l.r * 0.9 * d;
          if (!seen(x, y)) continue;
          const a = Math.max(0, Math.sin(t * 1.5 + h * 40 + x * 0.03 + y * 0.025));
          if (a < 0.12) continue;
          const len = 7 + h * 12, bow = len * 0.16;
          const path = pick(set, a);
          path.moveTo(x - len / 2, y); path.quadraticCurveTo(x, y - bow, x + len / 2, y);
          stats.ripples++;
        }
      }
      const lw = Math.max(0.9 * px, 0.9);
      strokeSet(ctx, set, '215,242,250', 0.5, lw);
      strokeSet(ctx, glint, '240,252,255', 0.6, lw * 0.8);
    }

    // --- прибой: 2–3 волны накатывают на пляж и растворяются ---
    {
      const waves = cam.scale >= 0.5 ? 3 : 2, lw = Math.max(2.2, 1.5 * px);
      for (let w = 0; w < waves; w++) {
        const u = frac(t * 0.19 + w / waves);                                  // 0 — далеко в море, 1 — на песке
        const off = 46 * (1 - u) - 14 * u;                                     // смещение к морю (+) от линии берега; на конце — на песок
        const dist = -off;                                                     // глубина вглубь суши
        const env = smooth(0, 0.16, u) * (1 - smooth(0.66, 1, u));              // возникает над глубиной, на песке рассеивается
        if (env < 0.02) continue;
        const sets = bucketSet(), under = bucketSet();
        for (const c of coast) {
          if (c.bb[2] < x0 || c.bb[0] > x1 || c.bb[3] < y0 || c.bb[1] > y1) continue;
          let run = 0;
          for (let i = 0; i < c.n - 1; i += 5, run++) {
            const e = Math.min(c.n - 1, i + 5);
            const mx = c.xs[i] + c.nx[i] * off, my = c.ys[i] + c.ny[i] * off;
            if (!seen(mx, my)) continue;
            const m = Math.max(0, Math.sin(t * 2.0 - dist * 0.25 + run * 1.7 + c.id * 2.3));   // фаза по берегу: пена рвётся на языки
            const a = env * (0.3 + 0.7 * m);
            if (a < 0.05) continue;
            const path = pick(sets, a), soft = pick(under, a);
            for (let q = i; q <= e; q++) {
              const X = c.xs[q] + c.nx[q] * off, Y = c.ys[q] + c.ny[q] * off;
              if (q === i) { path.moveTo(X, Y); soft.moveTo(X, Y); } else { path.lineTo(X, Y); soft.lineTo(X, Y); }
            }
            stats.surf++;
          }
        }
        strokeSet(ctx, under, '220,248,255', 0.32 * 0.55, lw * 2.6);
        strokeSet(ctx, sets, '220,248,255', 0.32 / 0.7, lw);                  // верхняя корзина = rgba(220,248,255,0.32)
      }
    }

    // --- реки: штрихи и струи плывут по течению ---
    {
      const tail = bucketSet(), body = bucketSet(), head = bucketSet();
      rivers.forEach((r, n) => {
        if (r.bb[2] < x0 || r.bb[0] > x1 || r.bb[3] < y0 || r.bb[1] > y1) return;
        const count = Math.floor(r.total / GAP);
        for (let g = 0; g < count; g++) {
          const h = hash(n * 311 + g + 1), speed = 14 + h * 10;
          const s = (g * GAP + h * GAP + t * speed) % r.total;
          let lo = 0, hi = r.len.length - 1;
          while (lo < hi) { const m = (lo + hi) >> 1; if (r.len[m] < s) lo = m + 1; else hi = m; }
          if (!seen(r.c[lo][0], r.c[lo][1])) continue;
          const alpha = (0.55 + 0.45 * Math.sin(t * 1.1 + h * 20)) * Math.min(1, s / 40, (r.total - s) / 30);
          if (alpha < 0.12) continue;
          const half = r.hw[lo], L = 12 + h * 18 + half * 0.8, side = (hash(g * 7 + n) - 0.5) * 1.3;
          const pts = [];
          for (let i = lo; i < r.c.length && r.len[i] < s + L; i++) {
            const a = r.c[Math.max(0, i - 1)], b = r.c[Math.min(r.c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            pts.push([r.c[i][0] - (b[1] - a[1]) / l * r.hw[i] * side, r.c[i][1] + (b[0] - a[0]) / l * r.hw[i] * side]);
          }
          if (pts.length < 2) continue;
          const third = Math.max(1, Math.floor(pts.length / 3));
          [[tail, 0, third + 1], [body, third, 2 * third + 1], [head, 2 * third, pts.length]].forEach(([set, a, b]) => {
            const seg = pts.slice(a, b);
            if (seg.length < 2) return;
            const p = pick(set, alpha);
            seg.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
          });
          stats.flow++;
        }
      });
      const lw = Math.max(1.3 * px, 1.3);
      strokeSet(ctx, tail, '190,240,250', 0.35 * 0.55, lw * 0.7);
      strokeSet(ctx, body, '190,240,250', 0.35 * 0.8, lw);
      strokeSet(ctx, head, '190,240,250', 0.35 / 0.7, lw * 1.35);              // голова штриха ярче и толще: видно, куда течёт
    }

    // --- береговая мелочь вблизи ---
    if (cam.scale >= BANK_ZOOM) {
      if (version !== map.bankVersion) rebuild();
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        for (const b of buckets.get(j * 1000 + i) || []) if (seen(b.x, b.y)) { drawBankItem(ctx, b); stats.bank++; }
      }
    }
    stats.glints = stats.surf + stats.flow + stats.ripples;
    ctx.restore();
  }
  return { draw, stats, coast };
}
