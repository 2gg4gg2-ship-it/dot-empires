// Живая вода поверх запечённых плиток (холст fx). Рисуется при zoom >= 0.22; ниже ничего не считается.
//  — Прибой: вдоль всех берегов (линия sdf = 0 карты высот) идут 2–3 полупрозрачные пенные волны rgba(220,248,255,0.32);
//    они накатывают на песчаный пляж и растворяются. Фаза по берегу: sin(time * 2.0 - dist * 0.25),
//    где dist — глубина волны от моря вглубь суши (в море < 0, на пляже > 0), поэтому гребни бегут к берегу.
//  — Реки: светло-бирюзовые штрихи и струи rgba(190,240,250,0.35) движутся по течению (от истока к устью), головка штриха ярче хвоста.
//  — Море и озёра: переливающиеся дуги ряби; прозрачность меняется по синусоиде от времени и координат.
//  — Вблизи (zoom >= 3) береговые гальки, камни и осока повторяются чётко, векторами.
//
// Оптимизация (Zero-GC):
//  — LOD: при zoom < FINE_ZOOM (0.38) мелкая рябь моря и озёр и микроблики отключены; остаются волны прибоя
//    и блики только на главных (длинных) реках.
//  — Ни Path2D, ни массивов точек, ни градиентов, ни строк цвета в кадре: линии пишутся в переиспользуемые Float32Array
//    (Batch) и сводятся в ОДИН beginPath() ... stroke() на каждый уровень прозрачности и тип линии;
//    цвета заготовлены строками при старте; sin/cos берутся из таблицы на 1024 значения (lut.js);
//    параметры каждой речной струи и ряби озёр считаются один раз при создании.
import { densify, drawBankItem } from './water.js?v=430';
import { lsin, lcos } from './lut.js?v=430';

const BANK_ZOOM = 3;       // с этого масштаба берег дорисовывается векторами
export const WATER_ZOOM = 0.22;   // ниже блики не видны и не считаются
export const FINE_ZOOM = 0.38;    // ниже: только прибой и главные реки, без мелкой ряби и микробликов
const MAIN_RIVER = 1000;   // река длиннее этого (ед. мира) — главная: её блики остаются на дальнем плане
const GAP = 26;            // шаг штрихов вдоль реки
const CELL = 64;
const EMPTY = Object.freeze([]);

const frac = v => v - Math.floor(v);
const hash = n => frac(Math.sin(n * 127.1) * 43758.5453);        // только при создании (предрасчёт)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// целочисленный хэш для ряби моря: дешевле Math.sin и без потери точности на больших координатах
const ih = (a, b, c) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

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


// три корзины прозрачности на тип линии: стили заготовлены один раз, в кадре строки не строятся
const mk = (rgb, base) => [0, 1, 2].map(i => `rgba(${rgb},${(base * (0.4 + 0.3 * i)).toFixed(3)})`);
const STYLE = {
  ripple: mk('215,242,250', 0.5), glint: mk('240,252,255', 0.6),
  surfUnder: mk('220,248,255', 0.32 * 0.55), surfTop: mk('220,248,255', 0.32 / 0.7),
  tail: mk('190,240,250', 0.35 * 0.55), body: mk('190,240,250', 0.35 * 0.8), head: mk('190,240,250', 0.35 / 0.7),
};
const bucketOf = a => { const k = (a * 3) | 0; return k > 2 ? 2 : k; };

// Пакет линий: операции лежат в Float32Array (код, 4 числа), путь строится прямо на холсте и закрывается ОДНИМ stroke().
class Batch {
  constructor(cap = 1024) { this.o = new Float32Array(cap * 5); this.n = 0; }
  reset() { this.n = 0; }
  _op(code, a, b, c, d) {
    if ((this.n + 1) * 5 > this.o.length) { const g = new Float32Array(this.o.length * 2); g.set(this.o); this.o = g; }
    const o = this.o, k = this.n++ * 5;
    o[k] = code; o[k + 1] = a; o[k + 2] = b; o[k + 3] = c; o[k + 4] = d;
  }
  move(x, y) { this._op(0, x, y, 0, 0); }
  line(x, y) { this._op(1, x, y, 0, 0); }
  quad(cx, cy, x, y) { this._op(2, cx, cy, x, y); }
  stroke(ctx, style, lw) {
    if (!this.n) return;
    ctx.strokeStyle = style; ctx.lineWidth = lw;
    ctx.beginPath();
    const o = this.o, n = this.n * 5;
    for (let k = 0; k < n; k += 5) {
      const c = o[k];
      if (c === 0) ctx.moveTo(o[k + 1], o[k + 2]); else if (c === 1) ctx.lineTo(o[k + 1], o[k + 2]); else ctx.quadraticCurveTo(o[k + 1], o[k + 2], o[k + 3], o[k + 4]);
    }
    ctx.stroke();
  }
}
const batches = () => [new Batch(), new Batch(), new Batch()];
const resetAll = set => { set[0].reset(); set[1].reset(); set[2].reset(); };

export function createWaterFx(map) {
  const T = map.T, lakes = map.water.lakes;

  // реки: всё, что не зависит от времени, считается один раз (координаты, ширина, нормали, параметры каждой струи)
  const rivers = map.water.rivers.map((rv, n) => {
    const R = densify(rv.pts, rv.w), m = R.c.length;
    const x = new Float32Array(m), y = new Float32Array(m), hw = new Float32Array(m), len = new Float32Array(m), tx = new Float32Array(m), ty = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      x[i] = R.c[i][0]; y[i] = R.c[i][1]; hw[i] = R.hw[i];
      if (i) len[i] = len[i - 1] + Math.hypot(R.c[i][0] - R.c[i - 1][0], R.c[i][1] - R.c[i - 1][1]);
      const a = R.c[Math.max(0, i - 1)], b = R.c[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      tx[i] = (b[0] - a[0]) / l; ty[i] = (b[1] - a[1]) / l;
    }
    const total = len[m - 1], count = Math.floor(total / GAP);
    const sh = new Float32Array(count), sspd = new Float32Array(count), sside = new Float32Array(count), sbase = new Float32Array(count);
    for (let g = 0; g < count; g++) {
      const h = hash(n * 311 + g + 1);
      sh[g] = h; sspd[g] = 14 + h * 10; sbase[g] = g * GAP + h * GAP; sside[g] = (hash(g * 7 + n) - 0.5) * 1.3;
    }
    return { m, x, y, hw, len, tx, ty, total, count, sh, sspd, sside, sbase, bb: rv.bb, main: total >= MAIN_RIVER };
  });

  // рябь озёр: положение и фаза каждой дуги не меняются, считаем заранее
  const lakeRip = lakes.map(l => {
    const n = 8 + Math.floor(l.r * l.r / 700), d = new Float32Array(n * 4);
    for (let q = 0; q < n; q++) {
      const h = hash(l.cx * 0.13 + q * 3.7), a0 = hash(q * 7.7 + l.cy) * 6.283, dd = Math.sqrt(hash(q * 5.3 + l.cx)) * 0.82;
      const x = l.cx + Math.cos(a0) * l.r * 1.12 * dd, y = l.cy + Math.sin(a0) * l.r * 0.9 * dd;
      d[q * 4] = x; d[q * 4 + 1] = y; d[q * 4 + 2] = 7 + h * 12; d[q * 4 + 3] = h * 40 + x * 0.03 + y * 0.025;
    }
    return { cx: l.cx, cy: l.cy, R: l.R, n, d };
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

  // пакеты линий живут всё время
  const rip = batches(), glint = batches(), surf = batches(), tail = batches(), body = batches(), head = batches();
  let vx0 = 0, vy0 = 0, vx1 = 0, vy1 = 0;                                       // видимая рамка кадра (с запасом)
  const inView = (x, y) => x > vx0 && x < vx1 && y > vy0 && y < vy1;

  // отрезок струи: точки i = lo + a ... lo + b - 1, смещённые поперёк русла
  function writeSeg(B, r, lo, a, b, side) {
    if (b - a < 2) return;
    for (let k = a; k < b; k++) {
      const i = lo + k, w = r.hw[i] * side, px = r.x[i] - r.ty[i] * w, py = r.y[i] + r.tx[i] * w;
      if (k === a) B.move(px, py); else B.line(px, py);
    }
  }

  function draw(ctx, cam, dpr, t) {
    stats.glints = stats.surf = stats.flow = stats.ripples = stats.bank = 0;
    if (cam.scale < WATER_ZOOM) return;
    const fine = cam.scale >= FINE_ZOOM;                                       // мелкая рябь и микроблики только вблизи
    const hw = cam.viewW / 2 / cam.scale + 24, hh = cam.viewH / 2 / cam.scale + 24;
    const x0 = vx0 = cam.x - hw, y0 = vy0 = cam.y - hh, x1 = vx1 = cam.x + hw, y1 = vy1 = cam.y + hh;
    const px = 1 / cam.scale;                                                  // один экранный пиксель в единицах мира
    ctx.save();
    const k = cam.scale * dpr;
    ctx.setTransform(k, 0, 0, k, (cam.viewW / 2 - cam.x * cam.scale) * dpr, (cam.viewH / 2 - cam.y * cam.scale) * dpr);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // --- рябь и блики на открытой воде моря и озёр ---
    if (fine) {
      const L = clamp(Math.ceil(Math.log2(Math.max(1, 30 * px / 36))), 0, 3), cw = 36 * (1 << L);      // клетка 36, 72, 144, 288: плотность на экране примерно постоянна
      resetAll(rip); resetAll(glint);
      const i0 = Math.floor(x0 / cw), i1 = Math.floor(x1 / cw), j0 = Math.floor(y0 / cw), j1 = Math.floor(y1 / cw);
      let budget = 1100;
      for (let j = j0; j <= j1 && budget > 0; j++) for (let i = i0; i <= i1 && budget > 0; i++) {
        for (let q = 0; q < 2; q++) {
          const h = ih(i, j, q + L * 5), x = (i + ih(i, j, q + 11)) * cw, y = (j + ih(i, j, q + 23)) * cw;
          if (h < 0.35 || !inView(x, y) || T.dist(x, y) < 30) continue;
          const a = Math.max(0, lsin(t * 1.3 + h * 40 + x * 0.011 + y * 0.017)) * (0.55 + 0.45 * lsin(t * 0.5 + x * 0.004 - y * 0.003));
          if (a < 0.12) continue;
          const len = (12 + h * 22) * (1 + L * 0.35), tilt = (h - 0.5) * 0.5, c = lcos(tilt), s = lsin(tilt), bow = len * 0.16, bk = bucketOf(a);
          const B = rip[bk];
          B.move(x - c * len / 2, y - s * len / 2); B.quad(x - s * bow, y - bow * c, x + c * len / 2, y + s * len / 2);
          if (h > 0.8) { const G = glint[bk]; G.move(x - len * 0.2, y + len * 0.22); G.line(x + len * 0.12, y + len * 0.22); }
          budget--; stats.ripples++;
        }
      }
      for (let li = 0; li < lakeRip.length; li++) {
        const l = lakeRip[li];
        if (l.cx + l.R < x0 || l.cx - l.R > x1 || l.cy + l.R < y0 || l.cy - l.R > y1) continue;
        for (let q = 0; q < l.n; q++) {
          const x = l.d[q * 4], y = l.d[q * 4 + 1];
          if (!inView(x, y)) continue;
          const a = Math.max(0, lsin(t * 1.5 + l.d[q * 4 + 3]));
          if (a < 0.12) continue;
          const len = l.d[q * 4 + 2], bow = len * 0.16;
          const B = rip[bucketOf(a)];
          B.move(x - len / 2, y); B.quad(x, y - bow, x + len / 2, y);
          stats.ripples++;
        }
      }
      const lw = Math.max(0.9 * px, 0.9);
      for (let b = 0; b < 3; b++) rip[b].stroke(ctx, STYLE.ripple[b], lw);
      for (let b = 0; b < 3; b++) glint[b].stroke(ctx, STYLE.glint[b], lw * 0.8);
    }

    // --- прибой: 2–3 волны накатывают на пляж и растворяются (все волны собираются в общие пакеты) ---
    {
      const waves = cam.scale >= 0.5 ? 3 : 2, lw = Math.max(2.2, 1.5 * px);
      resetAll(surf);
      for (let w = 0; w < waves; w++) {
        const u = frac(t * 0.19 + w / waves);                                  // 0 — далеко в море, 1 — на песке
        const off = 46 * (1 - u) - 14 * u;                                     // смещение к морю (+) от линии берега; на конце — на песок
        const dist = -off;                                                     // глубина вглубь суши
        const env = smooth(0, 0.16, u) * (1 - smooth(0.66, 1, u));              // возникает над глубиной, на песке рассеивается
        if (env < 0.02) continue;
        for (let ci = 0; ci < coast.length; ci++) {
          const c = coast[ci];
          if (c.bb[2] < x0 || c.bb[0] > x1 || c.bb[3] < y0 || c.bb[1] > y1) continue;
          let run = 0;
          for (let i = 0; i < c.n - 1; i += 5, run++) {
            const e = Math.min(c.n - 1, i + 5);
            const mx = c.xs[i] + c.nx[i] * off, my = c.ys[i] + c.ny[i] * off;
            if (!inView(mx, my)) continue;
            const m = Math.max(0, lsin(t * 2.0 - dist * 0.25 + run * 1.7 + c.id * 2.3));   // фаза по берегу: пена рвётся на языки
            const a = env * (0.3 + 0.7 * m);
            if (a < 0.05) continue;
            const B = surf[bucketOf(a)];
            for (let q = i; q <= e; q++) {
              const X = c.xs[q] + c.nx[q] * off, Y = c.ys[q] + c.ny[q] * off;
              if (q === i) B.move(X, Y); else B.line(X, Y);
            }
            stats.surf++;
          }
        }
      }
      for (let b = 0; b < 3; b++) surf[b].stroke(ctx, STYLE.surfUnder[b], lw * 2.6);
      for (let b = 0; b < 3; b++) surf[b].stroke(ctx, STYLE.surfTop[b], lw);      // верхняя корзина = rgba(220,248,255,0.32)
    }

    // --- реки: штрихи и струи плывут по течению (вдали — только главные реки) ---
    {
      resetAll(tail); resetAll(body); resetAll(head);
      for (let ri = 0; ri < rivers.length; ri++) {
        const r = rivers[ri];
        if ((!fine && !r.main) || r.bb[2] < x0 || r.bb[0] > x1 || r.bb[3] < y0 || r.bb[1] > y1) continue;
        const total = r.total;
        for (let g = 0; g < r.count; g++) {
          const h = r.sh[g], s = (r.sbase[g] + t * r.sspd[g]) % total;
          let lo = 0, hi = r.m - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (r.len[mid] < s) lo = mid + 1; else hi = mid; }
          if (!inView(r.x[lo], r.y[lo])) continue;
          const alpha = (0.55 + 0.45 * lsin(t * 1.1 + h * 20)) * Math.min(1, s / 40, (total - s) / 30);
          if (alpha < 0.12) continue;
          const L = 12 + h * 18 + r.hw[lo] * 0.8, end = s + L;
          let m = 0;
          for (let i = lo; i < r.m && r.len[i] < end; i++) m++;
          if (m < 2) continue;
          const third = Math.max(1, Math.floor(m / 3)), bk = bucketOf(alpha), side = r.sside[g];
          writeSeg(tail[bk], r, lo, 0, Math.min(m, third + 1), side);
          writeSeg(body[bk], r, lo, third, Math.min(m, 2 * third + 1), side);
          writeSeg(head[bk], r, lo, 2 * third, m, side);
          stats.flow++;
        }
      }
      const lw = Math.max(1.3 * px, 1.3);
      for (let b = 0; b < 3; b++) tail[b].stroke(ctx, STYLE.tail[b], lw * 0.7);
      for (let b = 0; b < 3; b++) body[b].stroke(ctx, STYLE.body[b], lw);
      for (let b = 0; b < 3; b++) head[b].stroke(ctx, STYLE.head[b], lw * 1.35);   // голова штриха ярче и толще: видно, куда течёт
    }

    // --- береговая мелочь вблизи ---
    if (cam.scale >= BANK_ZOOM) {
      if (version !== map.bankVersion) rebuild();
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
        const list = buckets.get(j * 1000 + i) || EMPTY;
        for (let q = 0; q < list.length; q++) { const b = list[q]; if (inView(b.x, b.y)) { drawBankItem(ctx, b); stats.bank++; } }
      }
    }
    stats.glints = stats.surf + stats.flow + stats.ripples;
    ctx.restore();
  }
  return { draw, stats, coast };
}
