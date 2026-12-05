// Вода (море — в land.js и шейдере): реки от леса до устья, озёра с неровным берегом.
// Геометрия считается один раз для seed. Русла и озёра прорубают просеку: деревья, брёвна и пни у воды
// убирает карта (см. map.js), поэтому река не упирается в лес и не обрывается посреди суши.
// Отрисовка идёт в два холста:
//  — цвет воды (вместе с землёй, в базовой текстуре);
//  — маска воды (белым), по которой шейдер не красит воду цветом стран.
// Всё рисуется в мировых координатах (0..W, 0..H).

const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
const SHORE = 'rgba(90,84,60,0.45)';   // тонкая полупрозрачная кромка: переход трава → песок → вода
const THICK = 1.3 * 1.4;    // реки на 40% толще (к прежним 30%): вся длина, от истока к устью расширение сохраняется

export function makeWater({ W, H, rand, noise, forestAt, land }) {

  const isSea = (x, y) => land.dist(x, y) > 0;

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
    if (land.dist(x, y) > -r) return true;
    return false;
  };

  const nearLake = (x, y, r) => lakes.some(l => Math.hypot(x - l.cx, y - l.cy) <= l.R + r &&
    (inPoly(x, y, l.pts) || l.pts.some((p, i) => segDist(x, y, p, l.pts[(i + 1) % l.pts.length]) <= r)));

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
    const e = (rand() * 4) | 0, k = rand() * W;
    return [[k, -30], [k, H + 30], [-30, k], [W + 30, k]][e];
  };

  // источник: в лесу или у его края, подальше от другой воды
  for (let attempt = 0, made = 0; attempt < 2500 && made < 9; attempt++) {
    const x0 = 150 + rand() * (W - 300), y0 = 150 + rand() * (H - 300);
    if (forestAt(x0, y0) < 0.3 || isWater(x0, y0) || land.dist(x0, y0) > -90) continue;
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
    if (isWater(x, y) || land.dist(x, y) > -r - 60) continue;
    if (lakes.some(l => Math.hypot(l.cx - x, l.cy - y) < l.r + r + 60)) continue;
    if (rivers.some(rv => rv.pts.some(p => Math.hypot(p[0] - x, p[1] - y) < r + 40))) continue;
    lakes.push(makeLake(x, y, r));
  }

  return { rivers, lakes, isWater, isSea, nearWater, nearLake };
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

// река: кромка, мелководье, тёмная стрежень, блики по течению
function paintRiver(ctx, mctx, rv, idx) {
  const R = densify(rv.pts, rv.w);
  ribbonPath(ctx, R, 2.2); ctx.fillStyle = SHORE; ctx.fill();
  ribbonPath(ctx, R, 1.3); ctx.fillStyle = '#16242c'; ctx.fill();    // мягкая кромка берега
  // градиент поперёк русла: у берега светлая бирюза, к стрежню глубокая синь; вниз по течению вода темнее
  const c0 = R.c[0], c1 = R.c[R.c.length - 1];
  const lg = ctx.createLinearGradient(c0[0], c0[1], c1[0], c1[1]);
  lg.addColorStop(0, '#1f3d4e'); lg.addColorStop(1, '#192E3B');
  const bank = [143, 217, 212].map(v => v * 0.95), deep = [31, 106, 170].map(v => v * 0.95);   // на 5% темнее: глубже, насыщеннее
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
  strokeLine(ctx, R.c, Math.max(0.6, Math.max(...rv.w) * 0.28), 'rgba(195,210,215,0.22)');
  // блики по течению: пунктир вдоль стрежня
  const hw = Math.max(0.5, Math.max(...rv.w));
  ctx.setLineDash([Math.max(3, hw * 2.2), Math.max(5, hw * 4)]);
  ctx.lineDashOffset = -idx * 9;
  ctx.lineWidth = Math.max(0.7, hw * 0.22);
  ctx.strokeStyle = 'rgba(195,210,215,0.2)';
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

// озеро: светящаяся кромка, песчаный берег, глубина от тёмно-синего к бирюзе, кольца волн, блики, кувшинки и камыш
function paintLake(ctx, mctx, l) {
  const { cx, cy, r, pts } = l;
  const hash = i => { const s = Math.sin(i * 127.1 + cx * 0.37 + cy * 0.71) * 43758.5453; return s - Math.floor(s); };
  // 1. мягкое белое свечение вокруг и песчаная кромка
  lakePath(ctx, pts); ctx.lineWidth = 26; ctx.strokeStyle = 'rgba(195,210,215,0.10)'; ctx.stroke();
  lakePath(ctx, pts); ctx.lineWidth = 17; ctx.strokeStyle = 'rgba(195,210,215,0.18)'; ctx.stroke();
  lakePath(ctx, pts); ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(80,70,52,0.55)'; ctx.stroke();
  // 2. вода: глубокий центр, яркое мелководье у берега
  const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r * 1.25);
  g.addColorStop(0, '#0F1E28');
  g.addColorStop(0.45, '#142832');
  g.addColorStop(0.8, '#192E3B');
  g.addColorStop(1, '#2a4552');
  lakePath(ctx, pts); ctx.fillStyle = g; ctx.fill();
  ctx.save();
  lakePath(ctx, pts); ctx.clip();
  lakePath(ctx, pts); ctx.lineWidth = Math.max(8, r * 0.55); ctx.strokeStyle = 'rgba(120,150,160,0.25)'; ctx.stroke();
  lakePath(ctx, pts); ctx.lineWidth = Math.max(3, r * 0.16); ctx.strokeStyle = 'rgba(195,210,215,0.3)'; ctx.stroke();
  ctx.setLineDash([12, 14]);
  for (const f of [0.5, 0.72, 0.9]) {
    lakePath(ctx, scaled(pts, cx, cy, f)); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(236,252,255,0.2)'; ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath(); ctx.ellipse(cx - r * 0.3, cy - r * 0.35, r * 0.26, r * 0.09, -0.4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.ellipse(cx + r * 0.22, cy + r * 0.12, r * 0.14, r * 0.05, -0.4, 0, TAU); ctx.fill();
  // кувшинки на мелководье
  const nLily = Math.min(7, 2 + Math.round(r / 12));
  for (let i = 0; i < nLily; i++) {
    const a = hash(i + 1) * TAU, d = r * (0.38 + hash(i + 40) * 0.34), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.85, s = 3.2 + hash(i + 80) * 2.4;
    const notch = hash(i + 7) * TAU;
    ctx.fillStyle = '#2a4a28'; ctx.strokeStyle = '#12281a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, s, notch + 0.35, notch + TAU - 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (i % 3 === 0) { ctx.fillStyle = '#6a5a60'; ctx.beginPath(); ctx.arc(x + 0.4, y - 0.4, s * 0.32, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
  // 3. камыш у берега (снаружи воды)
  const n = pts.length;
  for (let i = 0; i < n; i += 2) {
    if (hash(i + 200) > 0.62) continue;
    const p = pts[i], dx = p[0] - cx, dy = p[1] - cy, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const bx = p[0] + ux * 5, by = p[1] + uy * 5;
    ctx.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const sx = bx + (k - 1.5) * 2.4, h = 7 + hash(i * 5 + k) * 6, lean = (hash(i * 9 + k) - 0.5) * 3;
      ctx.lineWidth = 1.5; ctx.strokeStyle = k % 2 ? '#1f3d22' : '#2e4a26';
      ctx.beginPath(); ctx.moveTo(sx, by); ctx.lineTo(sx + lean, by - h); ctx.stroke();
      if (k === 1 || k === 2) { ctx.fillStyle = '#7a4d26'; ctx.beginPath(); ctx.ellipse(sx + lean, by - h, 1.2, 2.4, 0, 0, TAU); ctx.fill(); }
    }
  }
  lakePath(mctx, pts); mctx.fillStyle = '#fff'; mctx.fill();
}

// весь рельеф воды: песок моря, реки, глубокое море, озёра. ctx — цвет, mctx — маска (мировые координаты)
export function paintWater(ctx, mctx, water) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  water.rivers.forEach((rv, i) => paintRiver(ctx, mctx, rv, i)); // 2. реки: устья уходят под воду моря
  for (const l of water.lakes) paintLake(ctx, mctx, l);          // 4. озёра поверх рек: река заканчивается в озере
  ctx.setLineDash([]);
}
