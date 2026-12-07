// Горы и скалы в стиле настольных батл-карт (вид строго сверху): ступенчатые каменные плато с рваным краем.
// Контуры берутся из карты высот: изолинии h = 0.70 / 0.765 / 0.83 / 0.895 дают основание и 2-3 террасы уменьшающейся площади.
// Ярусы светлеют: #4a4742 -> #6e6a63 -> #8f8b82 (плоская вершина). По юго-восточному краю уступа лежит широкая тень обрыва
// rgba(20,22,24,.55) и тёмный скол #292724, по северо-западному — тонкая фаска #a8a49c. Сверху трещины и зернистость.
// Вокруг подножия — группы округлых валунов с тенью вправо-вниз и тёмные заросли папоротника.
// Геометрия считается один раз на seed; плитки рисуют её без швов (зерно и камни привязаны к мировой сетке).
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const MOUNT_H = 0.79;
// 5 ярусов с шагом 0.04: основание 0.79 и террасы 0.83 / 0.87 / 0.91 / 0.95; верхнее плато (h >= 0.95) занимает ~24% массива
export const LEVELS = [0.79, 0.83, 0.87, 0.91, 0.95];
const FILL = ['#46433e', '#5c5852', '#736f68', '#8a857d', '#a39e95'];
const CLIFF = '#262421', BEVEL = '#b5b0a7', SHADOW = 'rgba(18,20,22,0.55)', CRACK = '#2b2926', SNOW = '#dce2e6', SNOW_H = 0.93;
const LIGHT = [-0.62, -0.78];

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
function chaikin(line) {
  const out = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i], q = line[i + 1];
    out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
  }
  out.push(line[line.length - 1]);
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


const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// сильно изрезанный зубчатый край: шум двух частот + пила по вершинам + редкие острые выступы и сколы
function rough(loop, lvl, seed) {
  const o = area(loop) > 0 ? 1 : -1, n = loop.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = loop[i], a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
    let nx = (b[1] - a[1]) * o, ny = -(b[0] - a[0]) * o; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const amp = (11 - lvl * 1.1) * (vn(p[0] / 34, p[1] / 34, seed + lvl) - 0.5) * 2 + (5 - lvl * 0.4) * (vn(p[0] / 11, p[1] / 11, seed + 9 + lvl) - 0.5) * 2;
    const saw = (i % 2 ? 1 : -1) * (2.2 + 3.2 * hash2(p[0] / 7, p[1] / 7, seed + 21));                  // зубцы
    const h5 = hash2(p[0] / 9, p[1] / 9, seed + 5), notch = h5 < 0.09 ? -8 : h5 > 0.94 ? 7 : 0;             // сколы и острые выступы
    const d = amp + saw + notch;
    out.push([p[0] + nx * d, p[1] + ny * d]);
  }
  return out;
}

export function buildMountains(T, seed = 1, free = () => true) {
  const n = 512, N = n, g = new Float32Array(N * N);
  const st = T.W / (N - 1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * st, y = j * st, h = T.heightAt(x, y); g[j * N + i] = h < 0.7 ? h : h + (vn(x / 60, y / 60, 3) - 0.5) * 0.07 + (vn(x / 24, y / 24, 4) - 0.5) * 0.035; }
  const polys = [], boulders = [], shrubs = [], scree = [], snow = [];
  const R = rngOf(seed * 7919 + 11);
  LEVELS.forEach((lv, li) => {
    for (const raw of contours(g, N, st, lv)) {
      if (Math.abs(area(raw)) < (li ? 500 : 7000)) continue;
      let line = resample(chaikin(raw), 10);
      if (line.length < 8) continue;
      line = rough(line, li, seed % 97);
      const o = area(line) > 0 ? 1 : -1;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const p of line) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const P = { lv: li, pts: line, o, bb: [x0 - 40, y0 - 40, x1 + 40, y1 + 40], cracks: [], ridges: [], id: polys.length };
      // трещины: тонкие ломаные внутри (от края к центру)
      if (true) {
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cnt = Math.min(22, 3 + Math.floor(Math.abs(area(line)) / 3500));
        for (let k = 0; k < cnt; k++) {
          const s = line[Math.floor(R() * line.length)], t = 0.12 + R() * 0.3;
          let x = s[0] + (cx - s[0]) * 0.05, y = s[1] + (cy - s[1]) * 0.05;
          const ang = Math.atan2(cy - s[1], cx - s[0]) + (R() - 0.5) * 1.2, seg = [[x, y]];
          for (let q = 0; q < 3 + Math.floor(R() * 3); q++) { const a2 = ang + (R() - 0.5) * 1.1, d = 8 + R() * 14; x += Math.cos(a2) * d; y += Math.sin(a2) * d; seg.push([x, y]); }
          P.cracks.push(seg); void t;
        }
        // острые гребни вершин: длинные изломы вдоль массива на верхних ярусах
        if (li >= 2) for (let k = 0; k < 2 + li; k++) {
          const a0 = R() * 6.283, d0 = Math.min(x1 - x0, y1 - y0) * 0.22 * R();
          let x = cx + Math.cos(a0) * d0, y = cy + Math.sin(a0) * d0, ang = R() * 6.283;
          const seg = [[x, y]];
          for (let q = 0; q < 4 + Math.floor(R() * 3); q++) { ang += (R() - 0.5) * 1.3; const d = 9 + R() * 14; x += Math.cos(ang) * d; y += Math.sin(ang) * d; seg.push([x, y]); }
          P.ridges.push(seg);
        }
      }
      polys.push(P);
      if (li === 0) {                                          // подножие: валуны и заросли вплотную к камню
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
  for (const raw of contours(g, N, st, SNOW_H)) {                         // снег на самых высоких пиках
    if (Math.abs(area(raw)) < 300) continue;
    const line = rough(resample(chaikin(raw), 8), 3, (seed + 13) % 97);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of line) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    snow.push({ pts: line, bb: [x0 - 10, y0 - 10, x1 + 10, y1 + 10] });
  }
  return { massifs: polys, scree, boulders, shrubs, snow, seed };
}

const polyPath = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
const inBox = (b, box) => !(b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3]);

// плато: тень обрыва на нижнем ярусе, заливка, фаска и скол по краям, трещины и зерно
function drawPlateau(ctx, P, box, detail) {
  const pts = P.pts, off = 7 + P.lv * 1.5;
  ctx.save(); ctx.translate(off, off * 1.25); polyPath(ctx, pts); ctx.fillStyle = SHADOW; ctx.fill(); ctx.restore();
  polyPath(ctx, pts); ctx.fillStyle = FILL[P.lv]; ctx.fill();
  if (!detail) return;
  ctx.save();
  polyPath(ctx, pts); ctx.clip();
  // светлый налёт к северо-западу и тёмный к юго-востоку внутри яруса
  const bb = P.bb, g = ctx.createLinearGradient(bb[0], bb[1], bb[2], bb[3]);
  g.addColorStop(0, 'rgba(200,196,186,0.18)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,10,12,0.26)');
  ctx.fillStyle = g; ctx.fillRect(bb[0], bb[1], bb[2] - bb[0], bb[3] - bb[1]);
  // зернистость камня: клеточные точки по мировой сетке
  const C = 14, x0 = Math.max(bb[0], box[0]), y0 = Math.max(bb[1], box[1]), x1 = Math.min(bb[2], box[2]), y1 = Math.min(bb[3], box[3]);
  for (let cj = Math.floor(y0 / C); cj <= Math.floor(y1 / C); cj++) for (let ci = Math.floor(x0 / C); ci <= Math.floor(x1 / C); ci++) {
    const r1 = hash2(ci, cj, 31 + P.lv), r2 = hash2(ci, cj, 47), r3 = hash2(ci, cj, 59);
    ctx.fillStyle = r1 < 0.5 ? 'rgba(20,20,22,0.20)' : 'rgba(225,222,212,0.16)';
    ctx.fillRect((ci + r2) * C, (cj + r3) * C, 1.6 + r1 * 1.6, 1.6 + r2 * 1.4);
    ctx.fillRect((ci + r1) * C, (cj + r2) * C, 1.2 + r3, 1.2 + r1);
    if (r1 > 0.9) ctx.fillRect((ci + r3) * C, (cj + r1) * C, 3.5, 1.2);
    if (r3 < 0.35) {                                                    // пятна камня светлее и темнее основного тона
      ctx.fillStyle = r2 < 0.5 ? 'rgba(20,20,22,0.10)' : 'rgba(225,222,212,0.09)';
      ctx.beginPath(); ctx.ellipse((ci + r1) * C, (cj + r2) * C, 4 + r2 * 6, 3 + r1 * 4, r3 * 6, 0, 7); ctx.fill();
    }
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const seg of P.cracks) {
    ctx.strokeStyle = CRACK; ctx.lineWidth = 1.7;
    ctx.beginPath(); seg.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    ctx.strokeStyle = 'rgba(200,196,186,0.28)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); seg.forEach((p, i) => (i ? ctx.lineTo(p[0] - 1, p[1] - 1) : ctx.moveTo(p[0] - 1, p[1] - 1))); ctx.stroke();
  }
  for (const seg of P.ridges) {                                          // острые гребни: тёмная грань и светлая фаска
    ctx.strokeStyle = 'rgba(38,36,33,0.85)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); seg.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
    ctx.strokeStyle = 'rgba(181,176,167,0.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); seg.forEach((p, i) => (i ? ctx.lineTo(p[0] - 1.6, p[1] - 1.6) : ctx.moveTo(p[0] - 1.6, p[1] - 1.6))); ctx.stroke();
  }
  ctx.restore();
  // край: юго-восточные участки — тёмный скол, северо-западные — светлая фаска
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const nx = (b[1] - a[1]) * -P.o, ny = -(b[0] - a[0]) * -P.o, l = Math.hypot(nx, ny) || 1;
    const d = (nx * LIGHT[0] + ny * LIGHT[1]) / l;               // > 0 — смотрит на источник света (северо-запад)
    if (d < -0.15) { ctx.strokeStyle = CLIFF; ctx.lineWidth = 3 + (-d) * 2.4; }
    else if (d > 0.25) { ctx.strokeStyle = BEVEL; ctx.lineWidth = 1.8; }
    else { ctx.strokeStyle = 'rgba(41,39,36,0.55)'; ctx.lineWidth = 1.1; }
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
}

// группа округлых валунов, тень вправо-вниз
export function drawScree(ctx, x, y, n, rnd, sc = 1) {
  const rocks = [];
  for (let i = 0; i < n; i++) rocks.push({ x: x + (rnd() - 0.5) * 38 * sc, y: y + (rnd() - 0.5) * 26 * sc, r: (5 + rnd() * 7) * sc });
  rocks.sort((a, b) => a.y - b.y);
  for (const k of rocks) {
    const rx = k.r, ry = k.r * 0.82;
    ctx.fillStyle = 'rgba(14,16,14,0.38)'; ctx.beginPath(); ctx.ellipse(k.x + rx * 0.5, k.y + ry * 0.55, rx * 1.05, ry * 0.95, 0.4, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(k.x - rx * 0.35, k.y - ry * 0.4, rx * 0.1, k.x, k.y, rx * 1.1);
    g.addColorStop(0, '#b4aea2'); g.addColorStop(0.55, '#8f8b82'); g.addColorStop(1, '#5d5a54');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(k.x, k.y, rx, ry, 0.3, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(41,39,36,0.55)'; ctx.lineWidth = 0.7; ctx.stroke();
  }
}

// кустарник/папоротник: тёмно-зелёные лучистые розетки вплотную к камню
function drawShrub(ctx, s) {
  const r = rngOf(s.seed), k = 5 + ((r() * 4) | 0);
  ctx.fillStyle = 'rgba(8,16,8,0.35)'; ctx.beginPath(); ctx.ellipse(s.x + 3, s.y + 4, s.r * 0.8, s.r * 0.55, 0, 0, 7); ctx.fill();
  for (let i = 0; i < k; i++) {
    const cx = s.x + (r() - 0.5) * s.r * 1.1, cy = s.y + (r() - 0.5) * s.r * 0.8, rr = s.r * (0.32 + r() * 0.25);
    ctx.fillStyle = r() < 0.5 ? '#2c4520' : '#35542a'; ctx.beginPath(); ctx.arc(cx, cy, rr * 0.55, 0, 7); ctx.fill();
    ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    for (let f = 0; f < 9; f++) {
      const a = (f / 9) * 6.283 + r() * 0.4, l = rr * (0.7 + r() * 0.6);
      ctx.strokeStyle = f & 1 ? '#3f6a30' : '#233c1a';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a + 0.35) * l * 0.6, cy + Math.sin(a + 0.35) * l * 0.6, cx + Math.cos(a) * l, cy + Math.sin(a) * l); ctx.stroke();
    }
  }
}

// неровные пятна снега на пиках h >= 0.93
function drawSnow(ctx, S, detail) {
  ctx.save();
  polyPath(ctx, S.pts); ctx.globalAlpha = 0.92; ctx.fillStyle = SNOW; ctx.fill(); ctx.globalAlpha = 1;
  if (detail) { ctx.strokeStyle = 'rgba(120,132,142,0.55)'; ctx.lineWidth = 1.4; ctx.stroke(); }
  ctx.restore();
}

// box = [x0, y0, x1, y1]; detail = false — общий вид мира (без зерна, камней и зарослей)
export function drawMountains(ctx, data, box, detail = true) {
  if (detail) for (const s of data.shrubs) if (s.x > box[0] - 40 && s.x < box[2] + 40 && s.y > box[1] - 40 && s.y < box[3] + 40) drawShrub(ctx, s);
  for (let lv = 0; lv < LEVELS.length; lv++) for (const P of data.massifs) if (P.lv === lv && inBox(P.bb, box)) drawPlateau(ctx, P, box, detail);
  for (const S of data.snow || []) if (inBox(S.bb, box)) drawSnow(ctx, S, detail);
  if (!detail) return;
  for (const b of data.boulders) if (b.x > box[0] - 30 && b.x < box[2] + 30 && b.y > box[1] - 30 && b.y < box[3] + 30) drawScree(ctx, b.x, b.y, b.n, rngOf(b.seed));
}
