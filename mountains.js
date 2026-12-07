// Горы и скалы: вид строго сверху (ортогонально, без перспективы), стиль D&D-батлмап.
// Объекты: крупные плоские скальные плато (h >= 0.79) и россыпи валунов и кустов, которые сшивают их в единые гряды.
// Геометрия детерминирована по seed; рисуется в плитки через map.paintTile и запекается в текстуру плитки.
// Контуры берутся из карты высот, поэтому стройка и проходимость совпадают с картинкой.

export const MOUNT_H = 0.79;                      // порог гор: проходимость и стройка считаются по нему
export const LEVELS = [0.79, 0.91, 0.95];         // внешний главный обрыв и два плоских плато сверху
const LIGHT = [-0.62, -0.78];                     // свет с северо-запада
const SE = [0.62, 0.78];                          // направление падающей тени: юго-восток
const COL = {
  top: '#8c8478', topLight: '#9e968a', topDark: '#787167', crack: '#3b3731', bevel: '#b8b0a3', chip: '#2b2824',
  cliffIn: '#3a3630', cliffOut: '#26231f', streak: '#1e1c19', shade: 'rgba(15,18,15,0.5)',
  rockLit: '#999184', rockMid: '#7a7468', rockShade: '#47433c', rockEdge: '#1c1d1f', rockHi: '#b5afa4',
  pebble: '#6a655d',
};

function rngOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (x, y, k) => {
  let h = Math.imul((x | 0) * 73856093 ^ (y | 0) * 19349663 ^ k * 83492791, 2246822519);
  h ^= h >>> 13; h = Math.imul(h, 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const vn = (x, y, k) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, k), b = hash2(xi + 1, yi, k), c = hash2(xi, yi + 1, k), d = hash2(xi + 1, yi + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

// замкнутые изолинии поля h >= level (marching squares); открытые у края сетки отбрасываются
function contours(g, n, step, level) {
  const pts = new Map(), nb = new Map();
  const hor = (i, j) => (j * n + i) * 2, ver = (i, j) => (j * n + i) * 2 + 1;
  const point = id => {
    let p = pts.get(id);
    if (p) return p;
    const k = id >> 1, i = k % n, j = (k / n) | 0, horiz = !(id & 1);
    const a = g[k] - level, b = (horiz ? g[k + 1] : g[k + n]) - level, t = a / (a - b);
    p = horiz ? [(i + t) * step, j * step] : [i * step, (j + t) * step];
    pts.set(id, p);
    return p;
  };
  const link = (a, b) => { (nb.get(a) || nb.set(a, []).get(a)).push(b); (nb.get(b) || nb.set(b, []).get(b)).push(a); };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const k = j * n + i, a = g[k] >= level, b = g[k + 1] >= level, c = g[k + n + 1] >= level, d = g[k + n] >= level;
    if (a === b && b === c && c === d) continue;
    const e = [];
    if (a !== b) e.push(hor(i, j));
    if (b !== c) e.push(ver(i + 1, j));
    if (d !== c) e.push(hor(i, j + 1));
    if (a !== d) e.push(ver(i, j));
    if (e.length === 2) link(e[0], e[1]);
    else { link(e[0], e[1]); link(e[2], e[3]); }
  }
  const seen = new Set(), loops = [];
  for (const [start] of nb) {
    if (seen.has(start)) continue;
    const ids = [start]; seen.add(start);
    let cur = start, closed = false;
    for (;;) {
      const nx = nb.get(cur).find(q => !seen.has(q));
      if (nx === undefined) { closed = nb.get(cur).includes(start) && ids.length > 3; break; }
      seen.add(nx); ids.push(nx); cur = nx;
    }
    if (closed) loops.push(ids.map(point));
  }
  return loops;
}
// сглаживание Чайкина по замкнутому контуру (без шва у стыка)
function chaikinLoop(loop) {
  const out = [], n = loop.length;
  for (let i = 0; i < n; i++) {
    const p = loop[i], q = loop[(i + 1) % n];
    out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
  }
  return out;
}
function resample(pts, gap) {
  const out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = gap - acc;
    while (t <= l) { out.push([a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l]); t += gap; }
    acc = l - (t - gap);
  }
  return out;
}
// равномерная выборка замкнутого контура: последняя точка не дублирует первую
function resampleLoop(pts, gap) {
  const r = resample([...pts, pts[0]], gap);
  if (r.length > 3 && Math.hypot(r[r.length - 1][0] - r[0][0], r[r.length - 1][1] - r[0][1]) < gap * 0.5) r.pop();
  return r;
}
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function polyPath(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
const inBox = (b, box) => !(b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3]);
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// контур плато: мысы и бухты (низкая частота, 110 px), выступы (38 px) и редкие разломы; без мелкой пилы
function rough(loop, lvl, seed) {
  const o = area(loop) > 0 ? 1 : -1, n = loop.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = loop[i], a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
    let nx = (b[1] - a[1]) * o, ny = -(b[0] - a[0]) * o; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const cape = (vn(p[0] / 110, p[1] / 110, seed + lvl) - 0.5) * 2 * (16 - lvl * 4);
    const lip = (vn(p[0] / 38, p[1] / 38, seed + 9 + lvl) - 0.5) * 2 * 5;
    const h5 = hash2(p[0] / 30, p[1] / 30, seed + 5), brk = h5 < 0.05 ? -9 : 0;
    const d = cape + lip + brk;
    out.push([p[0] + nx * d, p[1] + ny * d]);
  }
  return out;
}

export function buildMountains(T, seed = 1, free = () => true) {
  const N = 512, g = new Float32Array(N * N), st = (T.W || 5000) / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * st, y = j * st, h = T.heightAt(x, y);
    g[j * N + i] = h < 0.7 ? h : h + (vn(x / 60, y / 60, 3) - 0.5) * 0.07 + (vn(x / 24, y / 24, 4) - 0.5) * 0.035;
  }
  const polys = [];
  const R = rngOf(seed * 7919 + 11);
  LEVELS.forEach((lv, li) => {
    for (const raw of contours(g, N, st, lv)) {
      if (Math.abs(area(raw)) < (li ? 500 : 7000)) continue;
      let line = resampleLoop(chaikinLoop(raw), 26);
      if (line.length < 5) continue;
      line = rough(line, li, seed % 97);
      const o = area(line) > 0 ? 1 : -1;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of line) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      polys.push({ lv: li, pts: line, o, area: Math.abs(area(line)), bb: [x0 - 40, y0 - 40, x1 + 40, y1 + 40], id: polys.length });
    }
  });
  const base = polys.filter(p => p.lv === 0);
  const scatter = scatterOf(base, R, free);
  const grid = new Map();                                // россыпи по ячейкам 128 px: в плитке берутся только свои
  for (const it of scatter) { const key = Math.floor(it.y / 128) * 4096 + Math.floor(it.x / 128); (grid.get(key) || grid.set(key, []).get(key)).push(it); }
  return { massifs: polys, scatter, grid, seed };
}

// ---------- россыпи: валуны и кусты вокруг подножий и в зазорах между плато ----------
const inAny = (base, x, y) => {                          // точка на камне или на его обрыве (юго-восточном клине)
  for (const P of base) {
    if (x < P.bb[0] || x > P.bb[2] || y < P.bb[1] || y > P.bb[3]) continue;
    if (inPoly(x, y, P.pts) || inPoly(x - SE[0] * 18, y - SE[1] * 18, P.pts)) return true;
  }
  return false;
};
function scatterOf(base, R, free) {
  const out = [];
  const put = (x, y, dense) => {
    if (!free(x, y) || inAny(base, x, y)) return;
    const c = vn(x / 70, y / 70, 61);                    // кучами: в пятнах густо, между ними реже
    if (R() > (dense ? 1.0 : 0.6) + c * (dense ? 0.4 : 0.7)) return;
    if (R() < 0.58) out.push({ k: 0, x, y, r: 4 + Math.pow(R(), 1.6) * 8.7, s: R() });          // валун 8–28 px в поперечнике
    else out.push({ k: 1, x, y, r: 10 + R() * 10, seed: (R() * 4294967296) >>> 0 });           // куст
  };
  for (const P of base) {                                // вокруг подножия; на стороне обрыва начинаем за его клином
    const pts = P.pts, n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], [nx, ny] = edgeN(P, p, q), ds = Math.max(0, nx * SE[0] + ny * SE[1]);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let t = 0; t < len; t += 8) {
        const f = t / len;
        for (let j = 2 + ((R() * 3) | 0); j > 0; j--) {
          const d = 4 + ds * 24 + Math.pow(R(), 1.3) * 34;
          put(p[0] + (q[0] - p[0]) * f + nx * d, p[1] + (q[1] - p[1]) * f + ny * d, false);
        }
      }
    }
  }
  const cells = new Map(), cellKey = (x, y) => Math.floor(y / 64) * 4096 + Math.floor(x / 64);
  for (const P of base) for (const p of P.pts) { const k = cellKey(p[0], p[1]); (cells.get(k) || cells.set(k, []).get(k)).push({ p, id: P.id }); }
  const done = new Set();
  for (const P of base) {                                // зазоры: от вершины к ближайшей вершине соседнего плато
    for (let i = 0; i < P.pts.length; i += 2) {
      const p = P.pts[i];
      let best = null, bd = 190;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        for (const e of cells.get(cellKey(p[0] + di * 64, p[1] + dj * 64)) || []) {
          const d = Math.hypot(e.p[0] - p[0], e.p[1] - p[1]);
          if (e.id !== P.id && d < bd) { bd = d; best = e; }
        }
      }
      if (!best) continue;
      const key = P.id + '>' + best.id + ':' + Math.floor(p[0] / 48) + ',' + Math.floor(p[1] / 48);
      if (done.has(key)) continue;
      done.add(key);
      const q = best.p, steps = Math.max(2, Math.round(bd / 9)), px = -(q[1] - p[1]) / bd, py = (q[0] - p[0]) / bd;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        for (let j = 0; j < 3; j++) { const w = (R() - 0.5) * 24; put(p[0] + (q[0] - p[0]) * t + px * w, p[1] + (q[1] - p[1]) * t + py * w, true); }
      }
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

// плавный переход от камня к траве: мох и мелкий щебень россыпью, редеющей от подножия; считается один раз на плато
function apronOf(P) {
  const R = rngOf(P.id * 313 + 7), out = [], pts = P.pts, n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], [nx, ny] = edgeN(P, p, q), ds = Math.max(0, nx * SE[0] + ny * SE[1]);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let t = 0; t < len; t += 5) {
      const f = t / len;
      for (let j = 0; j < 3; j++) {
        const d = 6 + ds * 20 + Math.pow(R(), 1.4) * 48, fade = Math.max(0, 1 - (d - 6) / 70);
        const x = p[0] + (q[0] - p[0]) * f + nx * d + (R() - 0.5) * 6, y = p[1] + (q[1] - p[1]) * f + ny * d + (R() - 0.5) * 6;
        if (R() < 0.35) out.push({ x, y, r: 4 + R() * 6, k: 0, a: 0.18 + fade * 0.3 });        // пятно мха
        else out.push({ x, y, r: 0.7 + R() * 1.5, k: R() < 0.6 ? 1 : 2, a: 0.35 + fade * 0.5 }); // щебень светлый и тёмный
      }
    }
  }
  return out;
}
const APRON_BANDS = [[100, 'rgba(52,76,36,0.10)'], [76, 'rgba(70,84,50,0.12)'], [54, 'rgba(118,110,98,0.15)'], [34, 'rgba(98,92,82,0.20)']];
function drawApron(ctx, P, box) {
  ctx.lineJoin = 'round';
  for (const [w, col] of APRON_BANDS) { polyPath(ctx, P.pts); ctx.lineWidth = w; ctx.strokeStyle = col; ctx.stroke(); }   // ступени: трава -> мох -> щебень
  const A = P.apron || (P.apron = apronOf(P));
  for (const a of A) {
    if (a.x < box[0] - 12 || a.x > box[2] + 12 || a.y < box[1] - 12 || a.y > box[3] + 12) continue;
    if (a.k === 0) { ctx.fillStyle = `rgba(44,66,32,${a.a})`; ctx.beginPath(); ctx.ellipse(a.x, a.y, a.r, a.r * 0.75, a.r, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.fillStyle = a.k === 1 ? `rgba(132,124,112,${a.a})` : `rgba(66,60,52,${a.a})`; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill(); }
  }
}

// округлый валун: тень вправо-вниз, три тона по свету с северо-запада, блик, тёмный контур
function drawRound(ctx, b) {
  const r = b.r, x = b.x, y = b.y, rx = r * (1 + b.s * 0.1), ry = r * 0.92, rot = b.s * 3, E = (cx, cy, kx, ky) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx * kx, ry * ky, rot, 0, Math.PI * 2); };
  ctx.fillStyle = 'rgba(12,14,12,0.42)'; E(x + r * 0.35, y + r * 0.4, 1.02, 0.95); ctx.fill();
  ctx.fillStyle = COL.rockShade; E(x, y, 1, 1); ctx.fill();
  ctx.fillStyle = COL.rockMid; E(x - r * 0.1, y - r * 0.12, 0.9, 0.9); ctx.fill();
  ctx.fillStyle = COL.rockLit; E(x - r * 0.28, y - r * 0.3, 0.55, 0.55); ctx.fill();
  ctx.globalAlpha = 0.6; ctx.fillStyle = COL.rockHi; E(x - r * 0.38, y - r * 0.4, 0.2, 0.2); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = COL.rockEdge; ctx.lineWidth = r > 8 ? 1.3 : 0.9; E(x, y, 1, 1); ctx.stroke();
  if (r > 8) { ctx.strokeStyle = COL.crack; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x - r * 0.1, y - r * 0.3); ctx.lineTo(x + r * 0.15, y); ctx.lineTo(x + r * 0.05, y + r * 0.35); ctx.stroke(); }
}

// трещины поверхности: ветвятся от случайных точек внутри плато, толщина 2.2 -> 0.5 px
function surfaceOf(P) {
  const R = rngOf(P.id * 977 + P.lv * 131 + 3), pts = P.pts, cracks = [];
  const [x0, y0, x1, y1] = P.bb;
  const grow = (x, y, ang, steps, w, depth) => {
    for (let s = 0; s < steps; s++) {
      ang += (R() - 0.5) * 1.0;
      const L = 8 + R() * 8, nx = x + Math.cos(ang) * L, ny = y + Math.sin(ang) * L;
      if (!inPoly(nx, ny, pts)) break;
      cracks.push({ a: [x, y], b: [nx, ny], w: Math.max(0.45, w * (1 - s / steps) + 0.4) });
      x = nx; y = ny;
      if (depth < 3 && R() < 0.5) grow(x, y, ang + (R() < 0.5 ? -1 : 1) * (0.4 + R() * 0.7), Math.max(2, steps - s - 1), w * 0.6, depth + 1);
    }
  };
  const nC = Math.max(3, Math.min(26, Math.round(P.area / 5000)));               // чем больше плато, тем больше трещин
  for (let c = 0; c < nC; c++) {
    let x = 0, y = 0, t = 0;
    do { x = x0 + 40 + R() * (x1 - x0 - 80); y = y0 + 40 + R() * (y1 - y0 - 80); t++; } while (!inPoly(x, y, pts) && t < 60);
    if (t < 60) grow(x, y, R() * Math.PI * 2, 5 + Math.floor(R() * 5), 1.9, 0);
  }
  return { cracks };
}

function edgeN(P, a, b) {                                  // внешняя нормаль ребра контура
  const nx = (b[1] - a[1]) * -P.o, ny = -(b[0] - a[0]) * -P.o, l = Math.hypot(nx, ny) || 1;
  return [nx / l, ny / l];
}
function translated(ctx, pts, dx, dy, fill) {
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + dx, p[1] + dy) : ctx.moveTo(p[0] + dx, p[1] + dy))); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}

// плоское плато сверху: обрыв к юго-востоку (тёмный двухцветный клин), светлая фаска на северо-западе
function drawPlateau(ctx, P, box, detail) {
  const pts = P.pts, k = P.lv === 0 ? 1 : 0.7, cA = 22 * k, cB = 14 * k, n = pts.length;
  translated(ctx, pts, SE[0] * (cA + 9), SE[1] * (cA + 9), COL.shade);          // падающая тень на траву
  translated(ctx, pts, SE[0] * cA, SE[1] * cA, COL.cliffOut);                   // дальняя часть обрыва — темнее
  translated(ctx, pts, SE[0] * cB, SE[1] * cB, COL.cliffIn);                    // ближняя — светлее
  polyPath(ctx, pts); ctx.fillStyle = COL.top; ctx.fill();
  if (detail) {
    const G = P.geo || (P.geo = surfaceOf(P)), bb = P.bb;
    const x0 = Math.max(bb[0], box[0]), y0 = Math.max(bb[1], box[1]), x1 = Math.min(bb[2], box[2]), y1 = Math.min(bb[3], box[3]);
    ctx.save(); polyPath(ctx, pts); ctx.clip();
    const CELL = 60;                                                              // пятна выветривания на мировой сетке
    for (let cj = Math.floor(y0 / CELL); cj <= Math.floor(y1 / CELL); cj++) for (let ci = Math.floor(x0 / CELL); ci <= Math.floor(x1 / CELL); ci++) {
      const r1 = hash2(ci, cj, 11 + P.lv), r2 = hash2(ci, cj, 23), r3 = hash2(ci, cj, 37);
      if (r1 < 0.45) continue;
      ctx.globalAlpha = 0.3 + r3 * 0.12;
      ctx.fillStyle = r2 < 0.5 ? COL.topLight : COL.topDark;
      ctx.beginPath(); ctx.ellipse((ci + r2) * CELL, (cj + r3) * CELL, 14 + r1 * 16, 10 + r2 * 12, r3 * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const G6 = 5;                                                                 // зернистость: перепады тона #787167 / #8c8478 / #9e968a
    for (let cj = Math.floor(y0 / G6); cj <= Math.floor(y1 / G6); cj++) for (let ci = Math.floor(x0 / G6); ci <= Math.floor(x1 / G6); ci++) {
      const r1 = hash2(ci, cj, 71), r2 = hash2(ci, cj, 83), r3 = hash2(ci, cj, 97);
      if (r1 > 0.55) continue;
      ctx.globalAlpha = 0.35 + r3 * 0.3;
      ctx.fillStyle = r2 < 0.34 ? COL.topDark : r2 < 0.67 ? COL.top : COL.topLight;
      ctx.fillRect((ci + r3) * G6, (cj + r1) * G6, 1.4 + r2 * 1.8, 1.2 + r3 * 1.4);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = COL.crack; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const c of G.cracks) {
      if (Math.max(c.a[0], c.b[0]) < x0 - 4 || Math.min(c.a[0], c.b[0]) > x1 + 4 || Math.max(c.a[1], c.b[1]) < y0 - 4 || Math.min(c.a[1], c.b[1]) > y1 + 4) continue;
      ctx.lineWidth = c.w; ctx.beginPath(); ctx.moveTo(c.a[0], c.a[1]); ctx.lineTo(c.b[0], c.b[1]); ctx.stroke();
    }
    for (let i = 0; i < n; i++) {                                                 // редкие пятна тёмного мха по краям обрыва
      const p = pts[i], q = pts[(i + 1) % n];
      if (p[0] < x0 - 12 || p[0] > x1 + 12 || p[1] < y0 - 12 || p[1] > y1 + 12) continue;
      const h = hash2(p[0] / 7, p[1] / 7, 131);
      if (h > 0.14) continue;
      const [nx, ny] = edgeN(P, p, q), d = 3 + h * 40, mx = p[0] - nx * d, my = p[1] - ny * d, r = 4 + h * 40;
      ctx.fillStyle = 'rgba(38,54,32,0.5)'; ctx.beginPath(); ctx.ellipse(mx, my, r * 1.3, r, h * 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(26,40,22,0.55)'; ctx.beginPath(); ctx.ellipse(mx - 1, my - 1, r * 0.6, r * 0.45, h * 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(70,92,50,0.45)'; ctx.beginPath(); ctx.arc(mx + r * 0.5, my + r * 0.3, 1.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  for (let i = 0; i < n; i++) {                                                   // штрихи обрыва и кромки
    const a = pts[i], b = pts[(i + 1) % n], [nx, ny] = edgeN(P, a, b);
    const dl = nx * LIGHT[0] + ny * LIGHT[1], ds = nx * SE[0] + ny * SE[1];
    if (ds > 0.2 && detail) {                                                     // частые вертикальные сколы на стенке обрыва
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      ctx.strokeStyle = COL.chip; ctx.lineCap = 'butt';
      for (let t = 0; t < len; t += 2.6) {
        const px = a[0] + (b[0] - a[0]) * t / len, py = a[1] + (b[1] - a[1]) * t / len;
        if (px < box[0] - 4 || px > box[2] + 4 || py < box[1] - 4 || py > box[3] + 24) continue;
        const h = hash2(px * 3, py * 3, 5), h2 = hash2(px * 3, py * 3, 6);
        ctx.globalAlpha = 0.45 + h2 * 0.35; ctx.lineWidth = 0.7 + h * 0.8;
        ctx.beginPath(); ctx.moveTo(px, py + 1); ctx.lineTo(px + (h2 - 0.5) * 1.4, py + cA * SE[1] * (0.4 + 0.6 * h)); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (dl > 0.25) { ctx.strokeStyle = COL.bevel; ctx.lineWidth = 2.6; }
    else if (ds > 0.25) { ctx.strokeStyle = COL.cliffOut; ctx.lineWidth = 1.6; }
    else { ctx.strokeStyle = 'rgba(40,40,36,0.5)'; ctx.lineWidth = 1; }
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
}

// ---------- валуны и кусты ----------
export function drawScree(ctx, x, y, n, rnd, sc = 1) {                  // группа валунов 10–34 px
  const rocks = [];
  for (let i = 0; i < n; i++) rocks.push({ x: x + (rnd() - 0.5) * 38 * sc, y: y + (rnd() - 0.5) * 26 * sc, r: (5 + rnd() * 12) * sc, s: rnd() });
  rocks.sort((a, b) => a.y - b.y);
  for (const k of rocks) drawRock(ctx, k);
}
// угловатый камень: 6–9 углов, три грани по освещению, чёрный контур, тень вправо-вниз
function drawRock(ctx, k) {
  const m = 6 + Math.floor(k.s * 4), pts = [];
  for (let i = 0; i < m; i++) {
    const a = i * Math.PI * 2 / m + (Math.sin(k.s * 91 + i * 7.1) * 0.5) * 0.25;
    const rr = k.r * (0.7 + 0.3 * (Math.sin(k.s * 53 + i * 3.7) + 1) / 2);
    pts.push([k.x + Math.cos(a) * rr * 1.05, k.y + Math.sin(a) * rr * 0.85]);
  }
  ctx.fillStyle = 'rgba(15,18,20,0.45)';
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0] + k.r * 0.4, p[1] + k.r * 0.35) : ctx.moveTo(p[0] + k.r * 0.4, p[1] + k.r * 0.35))); ctx.closePath(); ctx.fill();
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % m], mx = (a[0] + b[0]) / 2 - k.x, my = (a[1] + b[1]) / 2 - k.y, l = Math.hypot(mx, my) || 1;
    const f = (mx * LIGHT[0] + my * LIGHT[1]) / l;
    ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath();
    ctx.fillStyle = f > 0.2 ? COL.rockLit : f < -0.2 ? COL.rockShade : COL.rockMid; ctx.fill();
    if (f > 0.4) { ctx.strokeStyle = COL.rockHi; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  }
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
  ctx.strokeStyle = COL.rockEdge; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.lineWidth = 0.8;
  for (let c = 0; c < 2; c++) {                                                        // одна-две трещинки
    const sx = k.x + Math.sin(k.s * 17 + c * 3) * k.r * 0.4, sy = k.y + Math.cos(k.s * 23 + c) * k.r * 0.3;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + k.r * 0.35, sy + k.r * 0.2); ctx.lineTo(sx + k.r * 0.5, sy - k.r * 0.1); ctx.stroke();
  }
  ctx.fillStyle = COL.pebble;                                                           // крошка у основания
  for (let c = 0; c < 4; c++) {
    const a = c * 1.57 + k.s * 6, d = k.r * (1.15 + (c % 2) * 0.2);
    ctx.beginPath(); ctx.arc(k.x + Math.cos(a) * d, k.y + Math.sin(a) * d * 0.8, 1 + (c % 2) * 0.6, 0, Math.PI * 2); ctx.fill();
  }
}

// кустарник: тёмно-зелёные лучистые розетки вплотную к камню
function drawShrub(ctx, s) {
  const r = rngOf(s.seed), k = 5 + ((r() * 4) | 0);
  ctx.fillStyle = 'rgba(8,16,8,0.35)'; ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 4, s.r * 0.8, s.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < k; i++) {
    const cx = s.x + (r() - 0.5) * s.r * 1.1, cy = s.y + (r() - 0.5) * s.r * 0.8, rr = s.r * (0.32 + r() * 0.25);
    ctx.fillStyle = r() < 0.5 ? '#283d1e' : '#354f27'; ctx.beginPath(); ctx.arc(cx, cy, rr * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    for (let f = 0; f < 9; f++) {
      const a = (f / 9) * Math.PI * 2 + r() * 0.4, l = rr * (0.7 + r() * 0.6);
      ctx.strokeStyle = f & 1 ? '#354f27' : '#1f3216';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a + 0.35) * l * 0.6, cy + Math.sin(a + 0.35) * l * 0.6, cx + Math.cos(a) * l, cy + Math.sin(a) * l); ctx.stroke();
    }
  }
}

// есть ли скала (h >= lvl) ближе r: проверка по кольцам вокруг точки; для стройки и столиц
export function rockNear(T, x, y, r, lvl = 0.72) {
  for (const k of [0.4, 0.7, 1]) for (let a = 0; a < 16; a++) {
    const q = a * Math.PI / 8;
    if (T.heightAt(x + Math.cos(q) * r * k, y + Math.sin(q) * r * k) >= lvl) return true;
  }
  return false;
}

// box = [x0, y0, x1, y1]; detail = false — общий вид (без трещин, зерна, подножий, валунов и кустов)
export function drawMountains(ctx, data, box, detail = true) {
  if (detail) for (const P of data.massifs) if (P.lv === 0 && inBox(P.bb, box)) drawApron(ctx, P, box);
  for (let lv = 0; lv < LEVELS.length; lv++) for (const P of data.massifs) if (P.lv === lv && inBox(P.bb, box)) drawPlateau(ctx, P, box, detail);
  if (!detail) return;
  const near = [];                                       // россыпи из ячеек плитки; в порядке y, чтобы нижние перекрывали верхние
  for (let j = Math.floor((box[1] - 40) / 128); j <= Math.floor((box[3] + 40) / 128); j++) for (let i = Math.floor((box[0] - 40) / 128); i <= Math.floor((box[2] + 40) / 128); i++) {
    for (const it of data.grid.get(j * 4096 + i) || []) near.push(it);
  }
  near.sort((a, b) => a.y - b.y);
  for (const it of near) (it.k ? drawShrub : drawRound)(ctx, it);
}
