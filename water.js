// Вода (море — в land.js и шейдере): реки от леса до устья, озёра с неровным берегом.
// Геометрия считается один раз для seed. Русла и озёра прорубают просеку: деревья, брёвна и пни у воды
// убирает карта (см. map.js), поэтому река не упирается в лес и не обрывается посреди суши.
// Отрисовка идёт в два холста:
//  — цвет воды (вместе с землёй, в базовой текстуре);
//  — маска воды (белым), по которой шейдер не красит воду цветом стран.
// Всё рисуется в мировых координатах (0..W, 0..H).

const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
// палитра воды — как во рвах замков
export const WATER = { base: '#1d4e5f', deep: '#143846', shallow: '#2d6a78' };
const WET = 'rgba(58,48,32,0.55)';       // влажная земля у кромки
const MUD = '#4a3f2c';
const FOAM = 'rgba(182,212,208,0.55)';   // тонкая линия прибоя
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
        for (let k = 0, m = isSea(x, y) ? 2 : 0; k < m; k++) {             // морское устье заходит в воду; приток кончается в реке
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
export function densify(pts, w) {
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

// ---- берег: галька, камни, осока ----
export function makeBank(water) {
  const out = [];
  let a = 90210;
  const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  const add = (x, y, nx, ny) => {
    const u = r(), d = u < 0.5 ? 0.9 + r() * 1.8 : 0.6 + r() * 2.6;
    const px = x + nx * d, py = y + ny * d;
    if (water.isWater(px, py)) return;
    out.push({ x: px, y: py, k: u < 0.5 ? 0 : u < 0.68 ? 1 : 2, s: 0.7 + r() * 0.7, h: r() });   // 0 галька, 1 камень, 2 осока
  };
  for (const rv of water.rivers) {
    const R = densify(rv.pts, rv.w);
    for (let i = 2; i < R.c.length - 2; i += 2) {
      const p = R.c[i], q = R.c[i + 1], o = R.c[i - 1], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
      const nx = -(q[1] - o[1]) / l, ny = (q[0] - o[0]) / l;
      for (const s of [-1, 1]) if (r() < 0.6) add(p[0] + nx * s * R.hw[i] + (r() - 0.5) * 2, p[1] + ny * s * R.hw[i] + (r() - 0.5) * 2, nx * s, ny * s);
    }
  }
  for (const l of water.lakes) {
    for (let i = 0; i < l.pts.length; i++) {
      const p = l.pts[i], q = l.pts[(i + 1) % l.pts.length];
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3);
      for (let k = 0; k < steps; k++) {
        if (r() > 0.65) continue;
        const x = p[0] + (q[0] - p[0]) * k / steps, y = p[1] + (q[1] - p[1]) * k / steps, d = Math.hypot(x - l.cx, y - l.cy) || 1;
        add(x, y, (x - l.cx) / d, (y - l.cy) / d);
      }
    }
  }
  return out;
}

export function drawBankItem(ctx, b) {
  const { x, y, s, h } = b;
  if (b.k === 2) {                                                   // пучок осоки
    ctx.lineCap = 'round'; ctx.lineWidth = 0.32 * s;
    for (let i = 0; i < 5; i++) {
      const dx = (i - 2) * 0.55 * s, hh = (1.7 + ((h * 37 + i * 0.37) % 1) * 1.7) * s, lean = (i - 2) * 0.35 * s;
      ctx.strokeStyle = i % 2 ? '#56703a' : '#33502b';
      ctx.beginPath(); ctx.moveTo(x + dx * 0.5, y); ctx.quadraticCurveTo(x + dx, y - hh * 0.6, x + dx + lean, y - hh); ctx.stroke();
      if (i === 2 && h > 0.55) { ctx.fillStyle = '#6e4a2a'; ctx.beginPath(); ctx.ellipse(x + dx + lean, y - hh, 0.28 * s, 0.62 * s, 0, 0, TAU); ctx.fill(); }
    }
    return;
  }
  const n = b.k === 1 ? 1 : 3;                                       // камень или россыпь гальки
  for (let i = 0; i < n; i++) {
    const px = x + (i ? Math.cos(h * 20 + i * 2.3) * 1.4 * s : 0), py = y + (i ? Math.sin(h * 20 + i * 2.3) * 0.9 * s : 0);
    const rr = (b.k === 1 ? 1.25 : 0.52 - i * 0.08) * s;
    ctx.fillStyle = 'rgba(10,14,12,0.4)'; ctx.beginPath(); ctx.ellipse(px + rr * 0.35, py + rr * 0.45, rr, rr * 0.68, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = ['#6a6c66', '#7b7667', '#575d60'][(i + (h * 9 | 0)) % 3]; ctx.beginPath(); ctx.ellipse(px, py, rr, rr * 0.72, h * 3, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(215,215,195,0.35)'; ctx.beginPath(); ctx.ellipse(px - rr * 0.3, py - rr * 0.28, rr * 0.4, rr * 0.22, h * 3, 0, TAU); ctx.fill();
  }
}

// убирает береговые мелочи из-под дорог и тропинок
export function dropBank(map, lines, r) {
  const keep = map.bank.filter(b => !lines.some(l => {
    if (b.x < l.bb[0] - r || b.y < l.bb[1] - r || b.x > l.bb[2] + r || b.y > l.bb[3] + r) return false;
    return l.pts.some(p => Math.hypot(p[0] - b.x, p[1] - b.y) < r);
  }));
  if (keep.length === map.bank.length) return;
  map.bank.length = 0;
  for (const b of keep) map.bank.push(b);
  map.bankVersion++;
}

// линия вдоль русла, смещённая на долю f полуширины, с мелкой волной
export function flowLine(R, f, phase) {
  return R.c.map((p, i) => {
    const a = R.c[Math.max(0, i - 1)], b = R.c[Math.min(R.c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const d = R.hw[i] * (f + 0.1 * Math.sin(i * 0.55 + phase));
    return [p[0] - (b[1] - a[1]) / l * d, p[1] + (b[0] - a[0]) / l * d];
  });
}

// весь рельеф воды слоями сразу по всем рекам и озёрам, поэтому слияния и устья без швов.
// ctx — цвет, mctx — маска (мировые координаты)
export function paintWater(ctx, mctx, water, bank = []) {
  ctx.lineCap = ctx.lineJoin = 'round';
  const rivers = water.rivers.map(rv => densify(rv.pts, rv.w));
  const fillRivers = (grow, col, k = 1) => { ctx.fillStyle = col; for (const R of rivers) { ribbonPath(ctx, R, grow, k); ctx.fill(); } };
  const strokeLakes = (lw, col) => { ctx.lineWidth = lw; ctx.strokeStyle = col; for (const l of water.lakes) { lakePath(ctx, l.pts); ctx.stroke(); } };
  const fillLakes = col => { ctx.fillStyle = col; for (const l of water.lakes) { lakePath(ctx, l.pts); ctx.fill(); } };
  // 1. берег: мягкий переход травы во влажную землю
  fillRivers(4.2, 'rgba(92,80,52,0.22)'); fillRivers(2.8, WET); fillRivers(1.6, MUD);
  strokeLakes(9, 'rgba(92,80,52,0.22)'); strokeLakes(6, WET); strokeLakes(3.4, MUD);
  // 2. тонкая пена, поверх неё отмель: от пены остаётся только кромка
  fillRivers(0.55, FOAM); strokeLakes(1.1, FOAM);
  fillLakes(WATER.shallow); fillRivers(0, WATER.shallow);
  // 3. глубина русла: плавно от отмели к основе и стрежню
  const mix = (a, b, t) => { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16); return `rgb(${[16, 8, 0].map(s => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t)).join(',')})`; };
  for (let i = 1; i <= 4; i++) fillRivers(0, mix(WATER.shallow, WATER.base, i / 4), 1 - i * 0.11);
  for (let i = 1; i <= 4; i++) fillRivers(0, mix(WATER.base, WATER.deep, i / 4), 0.52 - i * 0.09);
  // 4. озёра: та же палитра, глубина к середине; у края прозрачно, чтобы устья рек сливались
  for (const l of water.lakes) {
    ctx.save(); lakePath(ctx, l.pts); ctx.clip();
    const g = ctx.createRadialGradient(l.cx, l.cy, l.r * 0.05, l.cx, l.cy, l.r * 1.02);
    g.addColorStop(0, WATER.deep); g.addColorStop(0.35, WATER.deep); g.addColorStop(0.62, WATER.base);
    g.addColorStop(0.86, 'rgba(29,78,95,0.45)'); g.addColorStop(1, 'rgba(45,106,120,0)');
    ctx.fillStyle = g; ctx.fillRect(l.cx - l.R, l.cy - l.R, l.R * 2, l.R * 2);
    ctx.lineWidth = 0.45; ctx.strokeStyle = 'rgba(180,225,235,0.18)';
    [0.42, 0.62, 0.8].forEach((f, i) => { ctx.setLineDash([5 + i * 3, 7 + i * 2]); lakePath(ctx, scaled(l.pts, l.cx, l.cy, f)); ctx.stroke(); });
    ctx.setLineDash([]);
    for (let i = 0; i < 5; i++) {                                    // кувшинки на отмели
      const a = (i * 2.4 + l.cx) % TAU, d = l.r * (0.55 + (i % 3) * 0.08), x = l.cx + Math.cos(a) * d, y = l.cy + Math.sin(a) * d * 0.85;
      ctx.fillStyle = '#34542f'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 1.5, a + 0.4, a + TAU - 0.4); ctx.fill();
    }
    ctx.restore();
  }
  // 5. тонкие линии течения, повторяющие изгибы
  rivers.forEach((R, n) => {
    [-0.48, -0.08, 0.38].forEach((f, i) => {
      ctx.setLineDash([9 + i * 4, 6 + ((n + i) % 3) * 4]); ctx.lineDashOffset = n * 7 + i * 11;
      strokeLine(ctx, flowLine(R, f, n + i * 2), 0.42, 'rgba(180,225,235,0.18)');
    });
  });
  ctx.setLineDash([]); ctx.lineDashOffset = 0;
  for (const b of bank) drawBankItem(ctx, b);
  // маска воды
  mctx.fillStyle = '#fff';
  for (const R of rivers) { ribbonPath(mctx, R, 0.5); mctx.fill(); }
  for (const l of water.lakes) { lakePath(mctx, l.pts); mctx.fill(); }
}
