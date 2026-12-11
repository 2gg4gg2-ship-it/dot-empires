// Вода (море — в terrain.js и шейдере): реки от леса до устья, озёра с неровным берегом.
// Геометрия считается один раз для seed. Русла и озёра прорубают просеку: деревья, брёвна и пни у воды
// убирает карта (см. map.js), поэтому река не упирается в лес и не обрывается посреди суши.
// Отрисовка идёт в два холста:
//  — цвет воды (вместе с землёй, в базовой текстуре);
//  — маска воды (белым), по которой шейдер не красит воду цветом стран.
// Всё рисуется в мировых координатах (0..W, 0..H).

import { chamfer } from './terrain.js?v=420';
const TAU = Math.PI * 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
// палитра воды — как во рвах замков
export const WATER = { base: '#4a899c', deep: '#386e80', shallow: '#6aa8ba' };
const WET = 'rgba(58,48,32,0.55)';       // влажная земля у кромки
const MUD = '#4a3f2c';
const FOAM = 'rgba(182,212,208,0.55)';   // тонкая линия прибоя
const THICK = 1.3 * 1.4 * 1.8 * 1.4;    // полуширина русла: от ~2 ед. у истока до ~16 у устья

export const RIVER_K = 1.8;                       // реки в 1.8 раза шире прежних: рядом с дорогой 6 px они не выглядят ручьями
const WN = 1024;                                  // растр расстояний до воды: клетка 8 ед.

// Реки текут от подножия гор к морю: по склону вниз (градиент высоты) и на ближайший берег (градиент расстояния до моря).
// Озёра: родниковые в предгорьях (из них вытекает часть рек) и отдельные на равнинах.
export function makeWater({ W, H, rand, noise, T }) {
  const land = { dist: T.dist };
  const isSea = (x, y) => T.dist(x, y) > 0;
  const lakes = [], rivers = [];
  const TAU2 = Math.PI * 2;
  let field = null;                               // расстояние до ближайшей воды (реки, озёра), ед.; null пока не построено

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
  const fieldAt = (x, y) => field[Math.min(WN - 1, Math.max(0, (y / 8) | 0)) * WN + Math.min(WN - 1, Math.max(0, (x / 8) | 0))];

  const inRiver = (x, y) => {
    if (field && fieldAt(x, y) > 12) return false;
    for (const rv of rivers) {
      const b = rv.bb;
      if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) continue;
      for (let i = 0; i + 1 < rv.pts.length; i++) {
        if (segDist(x, y, rv.pts[i], rv.pts[i + 1]) <= (rv.w[i] + rv.w[i + 1]) / 2) return true;
      }
    }
    return false;
  };
  const inLake = (x, y) => lakes.some(l => Math.hypot(x - l.cx, y - l.cy) <= l.R && inPoly(x, y, l.pts));
  const isWater = (x, y) => isSea(x, y) || inRiver(x, y) || inLake(x, y);
  // есть ли вода ближе r: море — по линии берега, реки и озёра — по растру расстояний (погрешность до 4 ед.)
  const nearWater = (x, y, r) => {
    if (land.dist(x, y) > -r) return true;
    return field ? fieldAt(x, y) < r : isWater(x, y);
  };
  const nearLake = (x, y, r) => lakes.some(l => Math.hypot(x - l.cx, y - l.cy) <= l.R + r &&
    (inPoly(x, y, l.pts) || l.pts.some((p, i) => segDist(x, y, p, l.pts[(i + 1) % l.pts.length]) <= r)));

  const halfWidth = (i, n) => THICK * (0.9 + 3.65 * Math.pow(Math.min(1, i / Math.max(1, n)), 0.8));   // исток ≈9 px, устье ≈42 px
  const LSTEP = 6;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const grad = (f, x, y, e) => [(f(x + e, y) - f(x - e, y)) / (2 * e), (f(x, y + e) - f(x, y - e)) / (2 * e)];
  const unit = ([x, y]) => { const l = Math.hypot(x, y); return l > 1e-9 ? [x / l, y / l] : [0, 0]; };

  // русло от (x0, y0): вниз по склону и к берегу; заканчивается в море (устье), в уже существующей реке или озере
  const growRiver = (x0, y0) => {
    const pts = [[x0, y0]], phase = rand() * TAU, drift = rand() * 300;
    let [dx, dy] = unit(grad(T.heightAt, x0, y0, 12)); dx = -dx; dy = -dy;
    let ang = dx || dy ? Math.atan2(dy, dx) : rand() * TAU, x = x0, y = y0, joined = null;
    for (let i = 1; i < 2600; i++) {
      const dh = unit(grad(T.heightAt, x, y, 12)), ds = unit(grad(T.dist, x, y, 12));
      const sea = Math.min(0.85, 0.42 + i * 0.0006);                        // чем длиннее путь, тем настойчивее к морю
      const want = Math.atan2(-dh[1] * (1 - sea) + ds[1] * sea, -dh[0] * (1 - sea) + ds[0] * sea);
      ang += wrap(want - ang) * 0.1 + (noise(x / 170 + drift, y / 170) - 0.5) * 0.3 + Math.sin(i * 0.21 + phase) * 0.06;
      x += Math.cos(ang) * LSTEP; y += Math.sin(ang) * LSTEP;
      pts.push([x, y]);
      if (x < 0 || y < 0 || x > W || y > H) return { pts, ok: false };
      if (isSea(x, y)) {
        for (let k = 0; k < 3; k++) { x += Math.cos(ang) * LSTEP; y += Math.sin(ang) * LSTEP; pts.push([x, y]); }
        return { pts, ok: true };
      }
      if (i > 12 && (inLake(x, y) || inRiver(x, y))) return { pts, ok: true, joined: true };
    }
    return { pts, ok: false };
  };

  const finish = rv => {
    const xs = rv.pts.map(p => p[0]), ys = rv.pts.map(p => p[1]);
    rv.bb = [Math.min(...xs) - 40, Math.min(...ys) - 40, Math.max(...xs) + 40, Math.max(...ys) + 40];
    return rv;
  };
  const touch = (x, y, r) => rivers.some(rv => x > rv.bb[0] - r && x < rv.bb[2] + r && y > rv.bb[1] - r && y < rv.bb[3] + r &&
    rv.pts.some((p, k) => k % 3 === 0 && Math.hypot(p[0] - x, p[1] - y) < r));

  // источники: предгорья (h 0.67–0.72), в глубине суши
  const springs = [];
  for (let y = 40; y < H - 40; y += 24) for (let x = 40; x < W - 40; x += 24) {
    const h = T.heightAt(x, y);
    if (h > 0.67 && h < 0.72 && T.dist(x, y) < -160) springs.push([x, y]);
  }
  for (let k = springs.length - 1; k > 0; k--) { const j = (rand() * (k + 1)) | 0; [springs[k], springs[j]] = [springs[j], springs[k]]; }
  const WANT = 14;
  for (const [x0, y0] of springs) {
    if (rivers.length >= WANT) break;
    if (touch(x0, y0, 330) || lakes.some(l => Math.hypot(l.cx - x0, l.cy - y0) < l.r + 330)) continue;
    // исток: без круглого озера на склоне — река выходит из скального грота (см. drawSpring)
    const res = growRiver(x0, y0);
    if (!res.ok || res.pts.length < 60) continue;
    const n = res.pts.length, rv = { pts: res.pts, dry: false, w: res.pts.map((_, i) => halfWidth(i, n - 1)) };
    if (res.joined) {                                                       // приток тоньше реки, в которую впадает
      const e = res.pts[n - 1];
      let best = 1e9, hw = 0;
      for (const o of rivers) for (let i = 0; i + 1 < o.pts.length; i++) { const d = segDist(e[0], e[1], o.pts[i], o.pts[i + 1]); if (d < best) { best = d; hw = o.w[i]; } }
      const k = best < 40 && hw ? Math.min(1, 0.75 * hw / rv.w[n - 1]) : 1;
      rv.w = rv.w.map((v, i) => Math.max(THICK * 0.55, v * (k < 1 ? 1 - (1 - k) * Math.pow(i / (n - 1), 1.5) : 1)));
    }
    rivers.push(finish(rv));
  }
  // отдельные озёра на равнинах
  for (let attempt = 0; attempt < 2500 && lakes.length < rivers.length * 0.3 + 7; attempt++) {
    const r = 40 + rand() * 55, x = 200 + rand() * (W - 400), y = 200 + rand() * (H - 400), h = T.heightAt(x, y);
    if (h < 0.44 || h > 0.64 || T.dist(x, y) > -r - 150) continue;
    if (lakes.some(l => Math.hypot(l.cx - x, l.cy - y) < l.r + r + 200) || touch(x, y, r + 140)) continue;
    lakes.push(makeLake(x, y, r));
  }

  // растр расстояний до воды (для nearWater и быстрого отсева)
  const seed = new Uint8Array(WN * WN);
  const stamp = (x, y, r) => {
    for (let j = Math.max(0, ((y - r) / 8) | 0); j <= Math.min(WN - 1, ((y + r) / 8) | 0); j++) for (let i = Math.max(0, ((x - r) / 8) | 0); i <= Math.min(WN - 1, ((x + r) / 8) | 0); i++) {
      if (Math.hypot((i + 0.5) * 8 - x, (j + 0.5) * 8 - y) <= r) seed[j * WN + i] = 1;
    }
  };
  for (const rv of rivers) { const R = densify(rv.pts, rv.w); R.c.forEach((p, i) => stamp(p[0], p[1], R.hw[i] + 1)); }
  for (const l of lakes) for (let j = Math.max(0, ((l.cy - l.R) / 8) | 0); j <= Math.min(WN - 1, ((l.cy + l.R) / 8) | 0); j++) for (let i = Math.max(0, ((l.cx - l.R) / 8) | 0); i <= Math.min(WN - 1, ((l.cx + l.R) / 8) | 0); i++) {
    if (inPoly((i + 0.5) * 8, (j + 0.5) * 8, l.pts)) seed[j * WN + i] = 1;
  }
  const dd = chamfer(seed, 1, WN);
  field = new Float32Array(WN * WN);
  for (let i = 0; i < field.length; i++) field[i] = dd[i] * 8;

  return { rivers, lakes, isWater, isSea, nearWater, nearLake, inRiver, inLake, field, FN: WN, wdist: fieldAt };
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
    out.push({ x: px, y: py, k: u < 0.5 ? 0 : u < 0.68 ? 1 : 2, s: (0.7 + r() * 0.7) * 1.6, h: r() });   // 0 галька, 1 камень, 2 осока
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
  const G = 1.6;                                                    // реки шире прежних: береговые полосы и штрихи растут вместе с ними
  ctx.lineCap = ctx.lineJoin = 'round';
  const rivers = water.rivers.map(rv => densify(rv.pts, rv.w));
  const fillRivers = (grow, col, k = 1) => { ctx.fillStyle = col; for (const R of rivers) { ribbonPath(ctx, R, grow, k); ctx.fill(); } };
  const strokeLakes = (lw, col) => { ctx.lineWidth = lw; ctx.strokeStyle = col; for (const l of water.lakes) { lakePath(ctx, l.pts); ctx.stroke(); } };
  const fillLakes = col => { ctx.fillStyle = col; for (const l of water.lakes) { lakePath(ctx, l.pts); ctx.fill(); } };
  // 1. берег: мягкий переход травы во влажную землю
  // песочная кромка (пиксельная): внешняя полоса поверх травы, затем влажная земля и ил
  fillRivers(7.5 * G, '#cbb87e'); fillRivers(6.2 * G, '#b09d66');
  strokeLakes(12 * G, '#cbb87e'); strokeLakes(9.5 * G, '#b09d66');
  fillRivers(7 * G, '#ab955c'); fillRivers(5.2 * G, '#c9b377');                 // песчаная полоса вдоль русла: 4–6 px
  fillRivers(4.2 * G, 'rgba(92,80,52,0.22)'); fillRivers(2.8 * G, WET); fillRivers(1.6 * G, MUD);
  strokeLakes(9 * G, 'rgba(92,80,52,0.22)'); strokeLakes(6 * G, WET); strokeLakes(3.4 * G, MUD);
  // 2. тонкая пена, поверх неё отмель: от пены остаётся только кромка
  fillRivers(0.55 * G, FOAM); strokeLakes(1.1 * G, FOAM);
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
    ctx.lineWidth = 0.45 * G; ctx.strokeStyle = 'rgba(180,225,235,0.18)';
    [0.42, 0.62, 0.8].forEach((f, i) => { ctx.setLineDash([(5 + i * 3) * G, (7 + i * 2) * G]); lakePath(ctx, scaled(l.pts, l.cx, l.cy, f)); ctx.stroke(); });
    ctx.setLineDash([]);
    for (let i = 0; i < 5; i++) {                                    // кувшинки на отмели
      const a = (i * 2.4 + l.cx) % TAU, d = l.r * (0.55 + (i % 3) * 0.08), x = l.cx + Math.cos(a) * d, y = l.cy + Math.sin(a) * d * 0.85;
      ctx.fillStyle = '#34542f'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 2.6, a + 0.4, a + TAU - 0.4); ctx.fill();
    }
    ctx.restore();
  }
  // 4b. исток: скальный грот и пороги с пеной поверх начала русла
  for (const R of water.rivers) drawSpring(ctx, R);
  // 5. тонкие линии течения, повторяющие изгибы
  rivers.forEach((R, n) => {
    [-0.48, -0.08, 0.38].forEach((f, i) => {
      ctx.setLineDash([(9 + i * 4) * G, (6 + ((n + i) % 3) * 4) * G]); ctx.lineDashOffset = n * 7 + i * 11;
      strokeLine(ctx, flowLine(R, f, n + i * 2), 0.42 * G, 'rgba(180,225,235,0.18)');
    });
  });
  ctx.setLineDash([]); ctx.lineDashOffset = 0;
  // береговые «бусы» (галька, камни, осока) не рисуем: берег — сплошная песочная полоса выше
  if (mctx) paintMask(mctx, water);
}
// грот у истока: два скальных уступа, арка над тёмным проёмом, из которого вытекает вода; пороги с пеной
function drawSpring(ctx, rv) {
  const p = rv.pts;
  if (!p || p.length < 4) return;
  const x0 = p[0][0], y0 = p[0][1];
  let dx = p[2][0] - x0, dy = p[2][1] - y0; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  const nx = -dy, ny = dx, hw = rv.w[0] || 4.1, rot = Math.atan2(ny, nx);
  // пороги: белая пена на первых ~30 ед. течения
  let acc = 0; const seg = [p[0]];
  for (let i = 1; i < p.length && acc < 30; i++) { acc += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); seg.push(p[i]); }
  ctx.lineCap = ctx.lineJoin = 'round';
  strokeLine(ctx, seg, 3.2, 'rgba(235, 248, 255, 0.65)');
  strokeLine(ctx, seg.map(([x, y]) => [x + nx * 2.4, y + ny * 2.4]), 1.2, 'rgba(235, 248, 255, 0.5)');
  // скальные уступы по бокам проёма (с тенью вправо-вниз)
  const cx = x0 - dx * 3, cy = y0 - dy * 3, sides = [-1, 1];
  for (const sd of sides) {
    const ox = cx + nx * sd * (hw + 8), oy = cy + ny * sd * (hw + 8);
    ctx.beginPath(); ctx.ellipse(ox + 2, oy + 2.5, 10, 7, rot, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(ox, oy, 10, 7, rot, 0, TAU); ctx.fillStyle = '#5e5a52'; ctx.fill();
    ctx.strokeStyle = '#2a2722'; ctx.lineWidth = 0.9; ctx.stroke();
  }
  // арка над проёмом
  const ax = cx - dx * 4, ay = cy - dy * 4;
  ctx.beginPath(); ctx.ellipse(ax + 2, ay + 2.5, hw + 9, 6.5, rot, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(ax, ay, hw + 9, 6.5, rot, 0, TAU); ctx.fillStyle = '#6f6a60'; ctx.fill();
  ctx.strokeStyle = '#2a2722'; ctx.lineWidth = 0.9; ctx.stroke();
  // тёмный грот, откуда вырывается вода
  ctx.beginPath(); ctx.ellipse(cx, cy, hw + 1.5, 4.2, rot, 0, TAU); ctx.fillStyle = '#1a1d21'; ctx.fill();
}
// маска воды (белым)
export function paintMask(mctx, water, grow = 0.5) {
  mctx.fillStyle = '#fff';
  for (const rv of water.rivers) { ribbonPath(mctx, densify(rv.pts, rv.w), grow); mctx.fill(); }
  for (const l of water.lakes) { lakePath(mctx, l.pts); mctx.fill(); }
}
