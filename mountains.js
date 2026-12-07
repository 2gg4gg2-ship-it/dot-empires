// Горы и скалы: вид строго сверху (ортогонально, без перспективы), стиль D&D-батлмап.
// Два типа объектов: крупные плоские скальные плато (h >= 0.79) и узкие предгорные уступы-ленты (0.72 <= h < 0.79).
// Геометрия детерминирована по seed; рисуется в плитки через map.paintTile и запекается в текстуру плитки.
// Контуры берутся из карты высот, поэтому стройка и проходимость совпадают с картинкой.

export const MOUNT_H = 0.79;                      // порог гор: проходимость и стройка считаются по нему
export const LEVELS = [0.79, 0.91, 0.95];         // внешний главный обрыв и два плоских плато сверху
const RIDGE_LEVEL = 0.745;                        // предгорные уступы идут по этой изолинии (зона 0.72–0.79)
const LIGHT = [-0.62, -0.78];                     // свет с северо-запада
const SE = [0.62, 0.78];                          // направление падающей тени: юго-восток
const COL = {
  top: '#8c8478', topLight: '#a39b8e', topDark: '#756e64', crack: '#4a453e', bevel: '#b8b0a3',
  cliffIn: '#3a3630', cliffOut: '#26231f', streak: '#1e1c19', shade: 'rgba(15,18,15,0.5)',
  rockLit: '#999184', rockMid: '#7a7468', rockShade: '#47433c', rockEdge: '#1c1d1f', rockHi: '#b5afa4',
  ridgeTop: '#b8b0a2', ridgeStreak: '#7a7368', ridgeDark: '#524d45', ridgeEdge: '#2e2b26', pebble: '#6a655d',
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
  const polys = [], boulders = [], shrubs = [];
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
      if (li === 0) {                                      // подножие: валуны группами и кусты вплотную к обрыву
        let acc = 0;
        for (let i = 0; i < line.length; i++) {
          const p = line[i], q = line[(i + 1) % line.length];
          acc += Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (acc < 38) continue;
          acc = 0;
          let nx = (q[1] - p[1]) * -o, ny = -(q[0] - p[0]) * -o; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
          const r = R();
          if (r < 0.5) { const d = 12 + R() * 12, x = p[0] + nx * d, y = p[1] + ny * d; if (free(x, y)) boulders.push({ x, y, n: 3 + ((R() * 5) | 0), seed: (R() * 4294967296) >>> 0 }); }
          else if (r < 0.95) { const d = 14 + R() * 12, x = p[0] + nx * d, y = p[1] + ny * d; if (free(x, y)) shrubs.push({ x, y, r: 11 + R() * 9, seed: (R() * 4294967296) >>> 0 }); }
        }
      }
    }
  });
  return { massifs: polys, boulders, shrubs, ribbons: ribbonsOf(g, N, st, seed), seed };
}

// трещины поверхности: ветвятся от случайных точек внутри плато, толщина 2.2 -> 0.5 px
function surfaceOf(P) {
  const R = rngOf(P.id * 977 + P.lv * 131 + 3), pts = P.pts, cracks = [];
  const [x0, y0, x1, y1] = P.bb;
  const grow = (x, y, ang, steps, w, depth) => {
    for (let s = 0; s < steps; s++) {
      ang += (R() - 0.5) * 0.9;
      const L = 9 + R() * 8, nx = x + Math.cos(ang) * L, ny = y + Math.sin(ang) * L;
      if (!inPoly(nx, ny, pts)) break;
      cracks.push({ a: [x, y], b: [nx, ny], w: Math.max(0.5, w * (1 - s / steps) + 0.5) });
      x = nx; y = ny;
      if (depth < 2 && R() < 0.35) grow(x, y, ang + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5), Math.max(2, steps - s - 1), w * 0.6, depth + 1);
    }
  };
  const nC = 2 + Math.floor(R() * 3) + (P.lv === 0 ? 1 : 0);
  for (let c = 0; c < nC; c++) {
    let x = 0, y = 0, t = 0;
    do { x = x0 + 40 + R() * (x1 - x0 - 80); y = y0 + 40 + R() * (y1 - y0 - 80); t++; } while (!inPoly(x, y, pts) && t < 60);
    if (t < 60) grow(x, y, R() * Math.PI * 2, 4 + Math.floor(R() * 3), 2.2, 0);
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
    const G9 = 9;                                                                 // зернистость породы
    for (let cj = Math.floor(y0 / G9); cj <= Math.floor(y1 / G9); cj++) for (let ci = Math.floor(x0 / G9); ci <= Math.floor(x1 / G9); ci++) {
      const r1 = hash2(ci, cj, 71), r2 = hash2(ci, cj, 83);
      if (r1 > 0.6) continue;
      ctx.fillStyle = r1 < 0.3 ? 'rgba(60,56,48,0.35)' : 'rgba(230,224,212,0.3)';
      ctx.fillRect((ci + r2) * G9, (cj + r1) * G9, 1.2 + r1, 1.2);
    }
    ctx.strokeStyle = COL.crack; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const c of G.cracks) { ctx.lineWidth = c.w; ctx.beginPath(); ctx.moveTo(c.a[0], c.a[1]); ctx.lineTo(c.b[0], c.b[1]); ctx.stroke(); }
    ctx.restore();
  }
  for (let i = 0; i < n; i++) {                                                   // штрихи обрыва и кромки
    const a = pts[i], b = pts[(i + 1) % n], [nx, ny] = edgeN(P, a, b);
    const dl = nx * LIGHT[0] + ny * LIGHT[1], ds = nx * SE[0] + ny * SE[1];
    if (ds > 0.2 && detail) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      ctx.strokeStyle = COL.streak; ctx.lineWidth = 0.9; ctx.globalAlpha = 0.55;
      for (let t = 0; t < len; t += 7) {
        const px = a[0] + (b[0] - a[0]) * t / len, py = a[1] + (b[1] - a[1]) * t / len;
        const L2 = cA * (0.55 + 0.45 * hash2(px / 9, py / 9, 5));
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + SE[0] * L2 * 0.9 + SE[1] * 2, py + SE[1] * L2 * 0.9 - SE[0] * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (dl > 0.25) { ctx.strokeStyle = COL.bevel; ctx.lineWidth = 2.6; }
    else if (ds > 0.25) { ctx.strokeStyle = COL.cliffOut; ctx.lineWidth = 1.6; }
    else { ctx.strokeStyle = 'rgba(40,40,36,0.5)'; ctx.lineWidth = 1; }
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
}

// ---------- предгорные уступы: узкие волнистые каменные ленты ----------
function ribbonsOf(g, N, st, seed) {
  const out = [], R = rngOf(seed * 104729 + 5);
  for (const loop of contours(g, N, st, RIDGE_LEVEL)) {
    const line = resample([...loop, loop[0]], 5), cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = cum[cum.length - 1];
    let pos = R() * 60;
    for (let k = 0; pos < total - 90 && k < 6; k++) {
      const len = Math.min(total - pos, 90 + R() * 150), pts = [];
      for (let i = 0; i < line.length; i++) if (cum[i] >= pos && cum[i] <= pos + len) pts.push(line[i]);
      if (pts.length >= 3) out.push(makeRibbon(pts, 16 + R() * 12, R));
      pos += len + 30 + R() * 60;
    }
  }
  return out;
}
function makeRibbon(pts, w, R) {
  const m = Math.floor(pts.length / 2), a = pts[Math.max(0, m - 1)], b = pts[Math.min(pts.length - 1, m + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return { c: pts, w, s: nx * SE[0] + ny * SE[1] > 0 ? 1 : -1, pebbles: R() < 0.4, bb: [x0 - w, y0 - w, x1 + w, y1 + w] };
}
function ribbonEdges(r) {
  const c = r.c, n = c.length, A = [], B = [], W = [];
  for (let i = 0; i < n; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const t = i / (n - 1), w = r.w * 0.5 * (0.12 + 0.88 * Math.pow(Math.sin(Math.PI * t), 0.6));   // сужается к концам
    A.push([c[i][0] + nx * w, c[i][1] + ny * w]); B.push([c[i][0] - nx * w, c[i][1] - ny * w]); W.push(w);
  }
  return { A, B, W };
}
function drawRibbon(ctx, r, detail) {
  const { A, B, W } = ribbonEdges(r), n = A.length, c = r.c;
  const body = () => {
    ctx.beginPath(); A.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(B[i][0], B[i][1]);
    ctx.closePath();
  };
  ctx.save(); ctx.translate(SE[0] * 4, SE[1] * 4); body(); ctx.fillStyle = COL.shade; ctx.fill(); ctx.restore();
  body(); ctx.fillStyle = COL.ridgeTop; ctx.fill();
  if (!detail) return;
  const D = r.s > 0 ? A : B, lit = r.s > 0 ? B : A;
  ctx.save(); body(); ctx.clip();
  const inner = c.map((p, i) => { const w = W[i] || 1, k = Math.max(0, (w - 6) / w); return [p[0] + (D[i][0] - p[0]) * k, p[1] + (D[i][1] - p[1]) * k]; });
  ctx.beginPath(); D.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath(); ctx.fillStyle = COL.ridgeDark; ctx.fill();                       // тёмная полоса обрыва 6 px
  ctx.beginPath(); c.forEach((p, i) => { const q = [p[0] + (lit[i][0] - p[0]) * 0.45, p[1] + (lit[i][1] - p[1]) * 0.45]; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
  ctx.strokeStyle = COL.ridgeStreak; ctx.lineWidth = 0.9; ctx.stroke();                // прожилка вдоль ленты
  ctx.restore();
  body(); ctx.strokeStyle = COL.ridgeEdge; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.stroke();
  if (r.pebbles) {                                                                    // округлые камешки у тёмного края
    for (let k = 0; k < 2; k++) {
      const i = Math.floor(n * (0.3 + k * 0.4)), p = c[i], q = D[i], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      const x = q[0] + dx / l * (3 + k * 2), y = q[1] + dy / l * (3 + k * 2);
      ctx.fillStyle = COL.shade; ctx.beginPath(); ctx.ellipse(x + 2, y + 2, 3, 2.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = COL.pebble; ctx.beginPath(); ctx.ellipse(x, y, 2.8, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    }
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

// box = [x0, y0, x1, y1]; detail = false — общий вид (без трещин, зерна, валунов и кустов)
export function drawMountains(ctx, data, box, detail = true) {
  for (const r of data.ribbons) if (inBox(r.bb, box)) drawRibbon(ctx, r, detail);
  for (let lv = 0; lv < LEVELS.length; lv++) for (const P of data.massifs) if (P.lv === lv && inBox(P.bb, box)) drawPlateau(ctx, P, box, detail);
  if (!detail) return;
  for (const s of data.shrubs) if (s.x > box[0] - 40 && s.x < box[2] + 40 && s.y > box[1] - 40 && s.y < box[3] + 40) drawShrub(ctx, s);
  for (const b of data.boulders) if (b.x > box[0] - 30 && b.x < box[2] + 30 && b.y > box[1] - 30 && b.y < box[3] + 30) drawScree(ctx, b.x, b.y, b.n, rngOf(b.seed));
}
