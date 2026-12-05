// Вода: море по краям, реки от леса до устья, озёра с неровным берегом.
// Геометрия считается один раз для seed. Русла и озёра прорубают просеку: деревья, брёвна и пни у воды
// убирает карта (см. map.js), поэтому река не упирается в лес и не обрывается посреди суши.
// Отрисовка идёт в два холста:
//  — цвет воды (вместе с землёй, в базовой текстуре);
//  — маска воды (белым), по которой шейдер не красит воду цветом стран.
// Всё рисуется в мировых координатах (0..W, 0..H).

const SAMPLES = 257;       // отсчётов береговой линии на сторону
const BEACH = 14;          // ширина пляжа
const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
const SHORE = 'rgba(206,196,132,0.38)';   // тонкая полупрозрачная кромка: переход трава → песок → вода
const THICK = 1.3;        // реки на 30% толще

export function makeWater({ W, H, rand, noise, forestAt }) {
  const STEP = W / (SAMPLES - 1);
  const edgePoint = (e, s, d) => (e === 0 ? [s, d] : e === 1 ? [s, H - d] : e === 2 ? [d, s] : [W - d, s]);
  const edgeCoords = (e, x, y) => (e === 0 ? [x, y] : e === 1 ? [x, H - y] : e === 2 ? [y, x] : [y, W - x]);

  // ---- море: глубина вдоль каждого края, волнистая, но не ближе BEACH к деревьям ----
  const coast = [];
  for (let e = 0; e < 4; e++) {
    const target = new Float64Array(SAMPLES), room = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      const s = i * STEP;
      target[i] = 20 + 85 * clamp01((noise(s / 220 + e * 7.3, 3.1 + e) - 0.3) / 0.4);
      room[i] = 180;   // деревья у моря убирает карта, поэтому глубину лес не ограничивает
    }
    const w = new Float64Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++) {
      let m = Infinity, t = 0, c = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(SAMPLES - 1, i + 2); j++) m = Math.min(m, room[j]);
      for (let j = Math.max(0, i - 3); j <= Math.min(SAMPLES - 1, i + 3); j++) { t += target[j]; c++; }
      w[i] = Math.max(0, Math.min(t / c, m - BEACH - 2));
    }
    for (let i = 1; i < SAMPLES; i++) w[i] = Math.min(w[i], w[i - 1] + 3.5);
    for (let i = SAMPLES - 2; i >= 0; i--) w[i] = Math.min(w[i], w[i + 1] + 3.5);
    coast.push(w);
  }
  const coastDepth = (e, s) => {
    const f = Math.min(SAMPLES - 1.001, Math.max(0, s / STEP));
    const i = Math.floor(f), t = f - i;
    return coast[e][i] * (1 - t) + coast[e][i + 1] * t;
  };
  const isSea = (x, y) => {
    for (let e = 0; e < 4; e++) {
      const [s, d] = edgeCoords(e, x, y);
      if (d >= 0 && s >= 0 && s <= W && d <= coastDepth(e, s)) return true;
    }
    return false;
  };

  // ---- озёра: неровный берег из шума и мелкой дрожи ----
  const lakes = [], rivers = [];
  const makeLake = (cx, cy, r) => {
    const pts = [], ph = rand() * TAU, ph2 = rand() * TAU, N = 64;
    let R = 0;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const nz = noise(cx / 180 + Math.cos(a) * 1.2, cy / 180 + Math.sin(a) * 1.2) - 0.5;
      const rr = r * (1 + nz * 0.6 + 0.07 * Math.sin(3 * a + ph) + 0.05 * Math.sin(7 * a + ph2) + (rand() - 0.5) * 0.12);
      const p = [cx + Math.cos(a) * rr * 1.12, cy + Math.sin(a) * rr * 0.9];
      pts.push(p);
      R = Math.max(R, Math.hypot(p[0] - cx, p[1] - cy));
    }
    return { cx, cy, r, pts, R };
  };
  const inPoly = (x, y, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const segDist = (x, y, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  };

  // ---- реки: [точки, полуширины]; ширина растёт от ручья к устью ----
  const inRiver = (x, y) => {
    for (const rv of rivers) {
      const b = rv.bb;
      if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) continue;
      for (let i = 0; i + 1 < rv.pts.length; i++) {
        if (segDist(x, y, rv.pts[i], rv.pts[i + 1]) <= (rv.w[i] + rv.w[i + 1]) / 2) return true;
      }
    }
    return false;
  };
  const isWater = (x, y) => isSea(x, y) || inRiver(x, y) ||
    lakes.some(l => Math.hypot(x - l.cx, y - l.cy) <= l.R && inPoly(x, y, l.pts));
  // есть ли вода ближе r от точки: русла и озёра проверяются по отрезкам берега, море — по линии берега
  const nearWater = (x, y, r) => {
    if (isWater(x, y)) return true;
    for (const rv of rivers) {
      const b = rv.bb;
      if (x < b[0] - r || y < b[1] - r || x > b[2] + r || y > b[3] + r) continue;
      for (let i = 0; i + 1 < rv.pts.length; i++) {
        if (segDist(x, y, rv.pts[i], rv.pts[i + 1]) <= (rv.w[i] + rv.w[i + 1]) / 2 + r) return true;
      }
    }
    for (const l of lakes) {
      if (Math.hypot(x - l.cx, y - l.cy) > l.R + r) continue;
      for (let i = 0; i < l.pts.length; i++) {
        if (segDist(x, y, l.pts[i], l.pts[(i + 1) % l.pts.length]) <= r) return true;
      }
    }
    for (let e = 0; e < 4; e++) {
      const [s, d] = edgeCoords(e, x, y);
      const c = coastDepth(e, Math.min(W, Math.max(0, s)));
      if (c > 0.5 && d >= -r && d - c <= r) return true;
    }
    return false;
  };

  // полуширина: у истока ~1 px (ширина 2 px), у устья ~4.5 px (ширина 9 px)
  const halfWidth = (i, n) => THICK * (0.55 + 4.0 * Math.pow(Math.min(1, i / Math.max(1, n)), 0.8));
  // иссякающее русло: крепнет от истока, у конца сужается до острия (без устья)
  const dryWidth = (i, n) => {
    const t = i / Math.max(1, n);
    const body = 0.55 + 3.2 * Math.pow(Math.min(1, t / 0.6), 0.8);
    const tail = Math.min(1, (1 - t) / 0.35);
    return THICK * (0.3 + (body - 0.3) * Math.pow(tail, 0.7));
  };

  // течение: курс на цель, плавные извилины и мелкие колебания. Русло идёт до моря, озера, реки или края карты.
  // budget — длина в px: если русло её выработало раньше, оно иссякает на суше (dry = true)
  const LSTEP = 6;
  const growRiver = (x0, y0, ang0, budget = Infinity) => {
    const pts = [[x0, y0]];
    let x = x0, y = y0, ang = ang0, len = 0;
    const phase = rand() * TAU, drift = rand() * 300;
    const target = pickTarget(x, y);
    for (let i = 1; i < 700; i++) {
      const want = Math.atan2(target[1] - y, target[0] - x);
      let da = want - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const nz = noise(x / 150 + drift, y / 150) - 0.5;
      ang += da * 0.06 + nz * 0.34 + Math.sin(i * 0.42 + phase) * 0.12;
      x += Math.cos(ang) * LSTEP;
      y += Math.sin(ang) * LSTEP;
      pts.push([x, y]);
      len += LSTEP;
      if (x < 0 || y < 0 || x > W || y > H) return { pts, dry: false };   // ушла за край карты
      if (i * LSTEP > 60 && isWater(x, y)) {                              // впала в море, озеро или реку
        for (let k = 0; k < 2; k++) {                                      // устье заходит в воду, а не обрывается на берегу
          x += Math.cos(ang) * LSTEP;
          y += Math.sin(ang) * LSTEP;
          pts.push([x, y]);
        }
        return { pts, dry: false };
      }
      if (len >= budget) return { pts, dry: true };                       // иссякла на суше
    }
    return { pts, dry: true };
  };
  // цель: край карты (там море) или уже существующая вода
  const pickTarget = (x, y) => {
    const water = [];
    for (const rv of rivers) for (let k = 0; k < rv.pts.length; k += 6) water.push(rv.pts[k]);
    for (const l of lakes) water.push([l.cx, l.cy]);
    if (water.length && rand() < 0.5) {
      const p = water[(rand() * water.length) | 0];
      if (Math.hypot(p[0] - x, p[1] - y) > 160) return p;
    }
    const e = (rand() * 4) | 0;
    return edgePoint(e, rand() * W, -30);
  };

  // источник: в лесу или у его края, подальше от другой воды
  for (let attempt = 0, made = 0; attempt < 500 && made < 9; attempt++) {
    const x0 = 150 + rand() * (W - 300), y0 = 150 + rand() * (H - 300);
    if (forestAt(x0, y0) < 0.3 || isWater(x0, y0)) continue;
    if (rivers.some(rv => rv.pts.some(p => Math.hypot(p[0] - x0, p[1] - y0) < 110))) continue;
    if (lakes.some(l => Math.hypot(l.cx - x0, l.cy - y0) < l.r + 90)) continue;
    // треть рек вытекает из родникового озера
    let start = [x0, y0], ang = rand() * TAU, src = null;
    if (rand() < 0.35) {
      src = makeLake(x0, y0, 20 + rand() * 12);
      lakes.push(src);
      start = [x0 + Math.cos(ang) * src.r * 0.4, y0 + Math.sin(ang) * src.r * 0.4];
    }
    // примерно 40% рек иссякают на полпути: длина 280–800 px, то есть до середины карты или раньше
    const budget = rand() < 0.4 ? 280 + rand() * 520 : Infinity;
    const res = growRiver(start[0], start[1], ang, budget);
    if (res.pts.length < (res.dry ? 30 : 24)) {
      if (src) lakes.pop();
      continue;
    }
    const n = res.pts.length;
    const rv = {
      pts: res.pts, dry: res.dry,
      w: res.pts.map((_, i) => (res.dry ? dryWidth(i, n - 1) : halfWidth(i, n - 1))),
    };
    const xs = res.pts.map(p => p[0]), ys = res.pts.map(p => p[1]);
    rv.bb = [Math.min(...xs) - 20, Math.min(...ys) - 20, Math.max(...xs) + 20, Math.max(...ys) + 20];
    rivers.push(rv);
    made++;
  }

  // отдельные озёра, куда не попали реки
  for (let attempt = 0; attempt < 1200 && lakes.length < 9; attempt++) {
    const r = 26 + rand() * 34;
    const x = 160 + rand() * (W - 320), y = 160 + rand() * (H - 320);
    if (isWater(x, y)) continue;
    if (lakes.some(l => Math.hypot(l.cx - x, l.cy - y) < l.r + r + 60)) continue;
    if (rivers.some(rv => rv.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < r + 40))) continue;
    lakes.push(makeLake(x, y, r));
  }

  return { W, H, STEP, coast, edgePoint, rivers, lakes, isWater, isSea, nearWater };
}

// ---- отрисовка ----

// сглаженная ломаная: квадратичные кривые через середины звеньев
function smoothPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  const l = pts[pts.length - 1];
  ctx.lineTo(l[0], l[1]);
}
export function strokeLine(ctx, pts, lw, col) {
  smoothPath(ctx, pts);
  ctx.lineWidth = lw;
  ctx.strokeStyle = col;
  ctx.stroke();
}
function lakePath(ctx, pts) {
  const n = pts.length;
  const mid = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(0);
  ctx.beginPath();
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 1; i <= n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i % n][0], pts[i % n][1], m[0], m[1]);
  }
  ctx.closePath();
}

// плотная выборка русла (кубическая интерполяция) с полуширинами
function densify(pts, w) {
  const c = [], hw = [];
  const K = 4;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < K; k++) {
      const t = k / K, t2 = t * t, t3 = t2 * t;
      c.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
      hw.push(w[i] + (w[i + 1] - w[i]) * t);
    }
  }
  c.push(pts[pts.length - 1]);
  hw.push(w[w.length - 1]);
  return { c, hw };
}
// лента русла: левый и правый берег, сдвинутые на полуширину (+grow)
function ribbonPath(ctx, R, grow, k = 1) {
  const { c, hw } = R, n = c.length;
  const L = [], Rr = [];
  for (let i = 0; i < n; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    const nx = -ty, ny = tx, d = Math.max(0.15, hw[i] * k + grow);
    L.push([c[i][0] + nx * d, c[i][1] + ny * d]);
    Rr.push([c[i][0] - nx * d, c[i][1] - ny * d]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(L[i][0], L[i][1]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(Rr[i][0], Rr[i][1]);
  ctx.closePath();
}
function fillPoly(ctx, pts, col) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
}
function scaled(pts, cx, cy, f) {
  return pts.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
}

// участки моря вдоль каждого края: точки берега и номера отсчётов
function seaRuns(water) {
  const { coast, edgePoint, STEP } = water;
  const SAMP = coast[0].length;
  const runs = [];
  for (let e = 0; e < 4; e++) {
    const w = coast[e];
    let i = 0;
    while (i < SAMP) {
      if (w[i] < 1.5) { i++; continue; }
      let j = i;
      while (j + 1 < SAMP && w[j + 1] >= 1.5) j++;
      if (j > i) {
        const run = [];
        for (let q = i; q <= j; q++) run.push(edgePoint(e, q * STEP, w[q]));
        runs.push({ e, i, j, run });
      }
      i = j + 1;
    }
  }
  return runs;
}

// песчаная полоса по берегу моря: влажная кромка, сухой песок, светлая полоска; часть под водой прячется
function sandSea(ctx, runs) {
  for (const r of runs) {
    strokeLine(ctx, r.run, BEACH * 2.7, '#b49a5e');
    strokeLine(ctx, r.run, BEACH * 2.1, '#e0c98a');
    strokeLine(ctx, r.run, BEACH * 0.6, '#f3e6b8');
  }
}

// глубокая вода моря: от кромки к краю карты синева темнеет; у берега бирюзовое мелководье,
// белая пена и два ряда волновых штрихов; маска — вся вода моря
function deepSea(ctx, mctx, runs, water) {
  const { coast, edgePoint, STEP } = water;
  for (const r of runs) {
    const o0 = edgePoint(r.e, r.i * STEP, -40), o1 = edgePoint(r.e, r.j * STEP, -40);
    const poly = [...r.run, o1, o0];
    const near = [], far = [];
    for (let q = r.i; q <= r.j; q++) {
      near.push(edgePoint(r.e, q * STEP, coast[r.e][q] * 0.5 + 6));
      far.push(edgePoint(r.e, q * STEP, coast[r.e][q] * 0.82 + 10));
    }
    fillPoly(ctx, poly, '#1a6cb3');
    fillPoly(mctx, poly, '#fff');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.clip();
    strokeLine(ctx, r.run, 84, '#2b8fd2');                  // глубже: насыщенный синий
    strokeLine(ctx, r.run, 52, '#3fb1dc');
    strokeLine(ctx, r.run, 28, '#63cfe0');                  // мелководье
    strokeLine(ctx, r.run, 12, '#9ae6e2');                  // светлая полоса у кромки
    ctx.setLineDash([14, 20]);
    strokeLine(ctx, far, 1.6, 'rgba(235,252,255,0.38)');     // дальние волновые штрихи
    ctx.setLineDash([9, 16]);
    strokeLine(ctx, near, 1.8, 'rgba(255,255,255,0.55)');    // ближние волновые штрихи
    ctx.setLineDash([]);
    strokeLine(ctx, r.run, 3, '#f2fdff');                    // белая пена у самой кромки
    ctx.restore();
  }
}

// река: кромка, мелководье, тёмная стрежень, блики по течению
function paintRiver(ctx, mctx, rv, idx) {
  const R = densify(rv.pts, rv.w);
  ribbonPath(ctx, R, 2.2); ctx.fillStyle = SHORE; ctx.fill();
  ribbonPath(ctx, R, 1.3); ctx.fillStyle = '#2a5f80'; ctx.fill();    // мягкая кромка берега
  // градиент поперёк русла: у берега светлая бирюза, к стрежню глубокая синь; вниз по течению вода темнее
  const c0 = R.c[0], c1 = R.c[R.c.length - 1];
  const lg = ctx.createLinearGradient(c0[0], c0[1], c1[0], c1[1]);
  lg.addColorStop(0, '#2f9ccc'); lg.addColorStop(1, '#1b5a94');
  const bank = [143, 217, 212], deep = [31, 106, 170];
  const STEPS = 8;
  for (let s2 = 0; s2 < STEPS; s2++) {
    const t = s2 / (STEPS - 1);
    const k = 1 - 0.92 * t;                                           // доля полуширины: от берега к центру
    const e = t * t * (3 - 2 * t);                                    // плавный переход цвета
    const col = bank.map((v, i) => Math.round(v + (deep[i] - v) * e));
    ribbonPath(ctx, R, s2 === 0 ? 0.4 : 0, k);
    ctx.fillStyle = t > 0.6 ? lg : `rgb(${col[0]},${col[1]},${col[2]})`;
    ctx.globalAlpha = t > 0.6 ? 0.55 + 0.45 * ((t - 0.6) / 0.4) : 1;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // светлый блик по центру: узкая светлая линия вдоль стрежня
  strokeLine(ctx, R.c, Math.max(0.6, Math.max(...rv.w) * 0.28), 'rgba(220,248,255,0.5)');
  // блики по течению: пунктир вдоль стрежня
  const hw = Math.max(0.5, Math.max(...rv.w));
  ctx.setLineDash([Math.max(3, hw * 2.2), Math.max(5, hw * 4)]);
  ctx.lineDashOffset = -idx * 9;
  ctx.lineWidth = Math.max(0.7, hw * 0.22);
  ctx.strokeStyle = 'rgba(214,246,252,0.42)';
  ctx.beginPath();
  ctx.moveTo(R.c[0][0], R.c[0][1]);
  for (let i = 1; i < R.c.length; i++) ctx.lineTo(R.c[i][0], R.c[i][1]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  // маска: вода русла
  ribbonPath(mctx, R, 0.5);
  mctx.fillStyle = '#fff';
  mctx.fill();
}

// озеро: кромка, радиальный градиент от глубины к мелководью, кольца волн, блик
function paintLake(ctx, mctx, l) {
  const { cx, cy, r, pts } = l;
  lakePath(ctx, pts); ctx.lineWidth = 9; ctx.strokeStyle = SHORE; ctx.stroke();
  const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 1.25);
  g.addColorStop(0, '#1b5a94');
  g.addColorStop(0.55, '#2a84bd');
  g.addColorStop(0.85, '#4fb3c8');
  g.addColorStop(1, '#8fd9d4');
  lakePath(ctx, pts); ctx.fillStyle = g; ctx.fill();
  ctx.save();
  lakePath(ctx, pts); ctx.clip();
  lakePath(ctx, pts); ctx.lineWidth = Math.max(6, r * 0.42); ctx.strokeStyle = 'rgba(150,230,226,0.45)'; ctx.stroke();
  ctx.setLineDash([12, 14]);
  for (const f of [0.55, 0.78]) {
    lakePath(ctx, scaled(pts, cx, cy, f)); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(230,250,255,0.18)'; ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.35, r * 0.24, r * 0.09, -0.4, 0, TAU); ctx.fill();
  ctx.restore();
  lakePath(mctx, pts); mctx.fillStyle = '#fff'; mctx.fill();
}

// весь рельеф воды: песок моря, реки, глубокое море, озёра. ctx — цвет, mctx — маска (мировые координаты)
export function paintWater(ctx, mctx, water) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const runs = seaRuns(water);
  sandSea(ctx, runs);                                            // 1. песок у моря
  water.rivers.forEach((rv, i) => paintRiver(ctx, mctx, rv, i)); // 2. реки: устья уходят под воду моря
  deepSea(ctx, mctx, runs, water);                               // 3. глубокая вода моря
  for (const l of water.lakes) paintLake(ctx, mctx, l);          // 4. озёра поверх рек: река заканчивается в озере
  ctx.setLineDash([]);
}
